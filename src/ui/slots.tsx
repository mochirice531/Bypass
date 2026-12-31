import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { BOX, gap, said, unitText, type Pin } from '../core/box.ts';
import { ABOUT, mark, met, needName, TASK, valueOf, type Marked, type Task } from '../core/task.ts';
import { keepMates } from '../core/mates.ts';
import type { Plan } from '../core/types.ts';
import type { LineDef } from '../data/line.ts';
import { periodOf } from '../data/periods.ts';
import { boxNow, SLOTS, type BoxLine } from './box.ts';
import { play } from './sound.ts';
import { keepQuest, type Quest } from './tasks.ts';
import { Info } from './Info.tsx';
import type { Evaluated } from './useEvaluation.ts';

// 沙盒與挑戰共用：三格班表、釘選數字的比較、交卷。一般路線與大阪環狀線的畫面都用這一份

const push = (l: Plan[], p: Plan, replace = false) => (p === l.at(-1) ? l : [...(replace && l.length > 1 ? l.slice(0, -1) : l.slice(-BOX.undo)), p]);
/** 三格班表，各自記得復原的步驟；空的一格是空清單。從主線帶過來的放進第一個空格，沒有空格就接在目前這一格後面，可以復原 */
export function useSlots(def: LineDef, saved: Pick<BoxLine, 'slots' | 'at'>, { bring, quest, ban, locked, say }: { bring?: Plan; quest: boolean; /** 違反題目限制的原因 */ ban: (p: Plan) => string | null; /** 疏運中不能復原 */ locked?: MutableRefObject<boolean>; say: (text: string) => void }) {
  const [desk, setDesk] = useState<{ hist: Plan[][]; at: number }>(() => {
    const hist = saved.slots.map((p) => (p ? [p] : [])), free = hist.findIndex((h) => !h.length), fresh = !quest && !boxNow().lines[def.id], at = !bring || fresh ? saved.at : free < 0 ? saved.at : free;
    return { hist: bring ? hist.map((h, k) => (k !== at ? h : fresh ? [bring] : [...h, bring])) : hist, at };
  });
  const { hist, at } = desk, jump = useRef(false), was = useRef({ ban, say }); was.current = { ban, say };
  const edit = useCallback((fn: (p: Plan) => Plan, replace = false) => { was.current.say(''); setDesk((d) => { const now = d.hist[d.at].at(-1)!, next = keepMates(def.line, now, fn(now)), no = next !== now && was.current.ban(next); if (no) { queueMicrotask(() => was.current.say(no)); return d; } return { ...d, hist: d.hist.map((h, k) => (k === d.at ? push(h, next, replace) : h)) }; }); }, [def.line]);
  const undo = useCallback(() => { if (!locked?.current) setDesk((d) => ({ ...d, hist: d.hist.map((h, k) => (k === d.at && h.length > 1 ? h.slice(0, -1) : h)) })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    hist, at, plan: hist[at].at(-1)!, /** 剛切換過：列車馬上照那一份跑 */ jump, edit, undo,
    goSlot: (k: number) => {
      if (k === at) return;
      play('tap'); jump.current = true;
      say(hist[k].length ? '' : `${SLOTS[at]}複製到${SLOTS[k]}了。改一改${SLOTS[k]}，再按${SLOTS[at]}切回去比較。`);
      setDesk((d) => ({ at: k, hist: d.hist.map((h, i) => (i === k && !h.length ? [d.hist[d.at].at(-1)!] : h)) }));
    },
    copyTo: (k: number) => { setDesk((d) => ({ ...d, hist: d.hist.map((h, i) => (i === k ? push(h, d.hist[d.at].at(-1)!) : h)) })); say(`${SLOTS[at]}複製到${SLOTS[k]}了。`); },
    /** 出題者的解法放進一格，並切換過去 */
    answer: (p: Plan) => { const k = hist.findIndex((h) => !h.length), to = k < 0 ? (at + 1) % SLOTS.length : k; jump.current = true; setDesk((d) => ({ at: to, hist: d.hist.map((h, i) => (i === to ? push(h, p) : h)) })); say(`出題者的解法放進${SLOTS[to]}了。`); },
  };
}
export const SlotButtons = ({ hist, at, onPick }: { hist: Plan[][]; at: number; onPick: (k: number) => void }) => <div className="slots" role="group" aria-label="三格班表">{SLOTS.map((s, k) => <button key={s} aria-pressed={k === at} className={hist[k].length ? '' : 'empty'} aria-label={hist[k].length ? `班表${s}` : `班表${s}，空的。按一下把${SLOTS[at]}複製過來`} title={hist[k].length ? `切換到班表${s}` : `把${SLOTS[at]}複製到${s}，再各自修改`} onClick={() => onPick(k)}>{s}</button>)}</div>;

/** 釘選一個數字，每次改班表和上一版比。條件、時段或釘選的數字換了（mark 不同）就重新開始比 */
export function useDiff(pin: Pin, mark: string, plan: Plan, at: number, score: number | null, unit: string) {
  const last = useRef<{ mark: string; plan: Plan; at: number; value: number } | null>(null), [diff, setDiff] = useState<{ good: boolean | null; text: string; than: string; from: string } | null>(null);
  useEffect(() => {
    if (score === null) return;
    const old = last.current;
    if (old?.mark === mark && old.plan === plan) return;
    setDiff(old?.mark === mark ? { ...gap(pin, old.value, score, unit), than: old.at === at ? '剛才' : SLOTS[old.at], from: said(pin, old.value) } : null);
    last.current = { mark, plan, at, value: score };
  }, [score, plan, mark, at]); // eslint-disable-line react-hooks/exhaustive-deps
  return diff && score !== null && last.current?.plan === plan && last.current.mark === mark ? diff : null;
}
export const Diff = ({ diff, wait }: { diff: ReturnType<typeof useDiff>; /** 還不能比的原因 */ wait: string }) => <dd className="diff" role="status">{diff ? <span className={diff.good === null ? '' : diff.good ? 'better' : 'worse'}>{diff.good === null ? `和${diff.than}一樣` : `比${diff.than}${diff.text}`}{diff.good !== null && <small>　原本 {diff.from}</small>}</span> : wait}</dd>;

/** 解題的進度與交卷。done 是這一題要看的時段的結果，還沒算好是 null */
export function useQuest(from: Quest | undefined, def: LineDef, plan: Plan, done: Evaluated | null, say: (text: string) => void, onPass: () => void) {
  const t: Task | undefined = from?.task, [q, setQ] = useState(from), [sheet, setSheet] = useState<'make' | 'help' | 'done' | null>(null), keepQ = (patch: Partial<Quest>) => { setQ((o) => o && { ...o, ...patch }); keepQuest(t!.id, patch); };
  const marked: Marked | null = t && done ? mark(def, t, plan, done) : null;
  const hand = () => {
    if (!t || !q) return; if (!marked) { say('正在計算，等一下再交卷。'); return; }
    play('tap');
    if (marked.passed) { play('goal'); if (!q.won || done!.result.fleet <= q.won.fleet) keepQ({ won: { plan, fleet: done!.result.fleet } }); if (q.mine) keepQ({ task: { ...t, answer: plan } }); onPass(); setSheet('done'); return; }
    const tries = q.tries + 1; keepQ({ tries });
    say(`${marked.blocked ? `還不能交卷。${marked.blocked}` : `還差一點。${marked.values.filter((v) => !v.ok).map((v) => `${needName(def, t.period, v.need.kind)}現在 ${said(v.need.kind, v.value)}${unitText(v.need.kind, def.line)}`).join('、')}。`}${!q.mine && tries >= TASK.clue && q.seen === 0 ? '可以看提示了。' : ''}`);
  };
  return { t, q, keepQ, sheet, setSheet, marked, hand, clue: !!q && !q.mine && !!t?.answer && q.tries >= TASK.clue, line: !t || !q ? '' : marked?.passed ? '要求都做到了。按「交卷」。' : q.cold ? `${t.text}遊戲更新過，這一題可能解不開。` : q.mine && !t.answer ? '從開局排到符合要求，再按「交卷」。自己過關後才能匯出。' : t.text };
}
/** 頁尾：這一題的要求做到沒有。seen 沒有班表時是 null */
export const Needs = ({ def, t, seen, blocked }: { def: LineDef; t: Task; seen: Evaluated | null; blocked: boolean }) => <dl className="goals">{t.needs.map((n) => { const v = seen && valueOf(def, t.period, n.kind, seen.result); return <div key={n.kind} className={v !== null && met(n, v) && !blocked ? 'ok' : ''}><dt>{needName(def, t.period, n.kind)}{t.period !== 'am' && `（${periodOf(t.period).name}）`}{ABOUT[n.kind] && <> <Info label={`${needName(def, t.period, n.kind)}的說明`}>{ABOUT[n.kind]}</Info></>}</dt><dd>{v === null ? '—' : said(n.kind, v)}{v !== null && unitText(n.kind, def.line)}<small>要 {said(n.kind, n.max)}{unitText(n.kind, def.line)}以下</small></dd></div>; })}</dl>;
/** 狀態列右邊：看提示與交卷 */
export const HandIn = ({ quest: { clue, marked, hand, setSheet } }: { quest: ReturnType<typeof useQuest> }) => <>{clue && <button className="txt" onClick={() => setSheet('help')}>看提示</button>}<button className={`txt ${marked?.passed ? 'pulse' : 'on'}`} onClick={hand}>交卷</button></>;
