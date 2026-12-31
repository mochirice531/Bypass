import { Info } from './ui/Info.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dir, Plan, Service } from './core/types.ts';
import { judge } from './core/goals.ts';
import { figuresOf, lacking, ringExtras, ringPeak, type Figures } from './core/ringGoals.ts';
import type { Goal, LineId } from './data/line.ts';
import { GAP_AT, isSlots, KINDS, OPEN, OSAKA, planFrom, planOf, readSlots, ROUTES, STOP_AT, type Kind, type Slot } from './data/lines/JO.ts';
import { Board, PICT } from './ui/Board.tsx';
import { PauseButton, Popover, useClash, useSwing } from './ui/Chrome.tsx';
import { opens, sumOf } from './ui/city.ts';
import { boxOpen } from './ui/box.ts';
import { calm } from './ui/clock.ts';
import { conflictSummary, Diagram } from './ui/Diagram.tsx';
import { ArrowIcon, Check, NextIcon, Say } from './ui/icons.tsx';
import { useLine, useTheme } from './ui/line.ts';
import { LineList } from './ui/LineList.tsx';
import { Clashes, DiagramButton, Logo, MenuButton, paintOf, saveItems, useAmbient, useGaze, useKeys, useSoundItem } from './ui/desk.tsx';
import { Poster } from './ui/Poster.tsx';
import { Spotlight } from './ui/Spotlight.tsx';
import type { Hint } from './data/hints.ts';
import { RingView } from './ui/RingView.tsx';
import { cityNow, keepLine, saw, type Progress } from './ui/save.ts';
import { ServicePanel } from './ui/Services.tsx';
import { play } from './ui/sound.ts';
import { CellMenu, Cells, Ends, fmt1, nth, RingBound, StopCard, tipOf } from './ui/ring.tsx';
import { fmt, num } from './ui/text.ts';
import { fullAt } from './core/ringSurge.ts';
import { PACE, RingFoot, RingPanel, RingStatus, useRingSurge } from './ui/RingSurge.tsx';
import { at } from './core/ringSurge.ts';
import { useEvaluation } from './ui/useEvaluation.ts';
import type { Tool } from './core/unlock.ts';

type When = 'am' | 'pm';
/** 玩家排的內容：早晚各五格。tuned 是細調過的班表，有它就不看格子 */
interface Set5 { am: string; pm: string; stop: boolean; tuned: Partial<Record<When, Service[]>> }
type Pop = { rect: DOMRect } & ({ kind: 'menu' | 'goals' | 'lines' } | { kind: 'cell' | 'station'; i: number });
interface Win { from: number; to: number; extra: string[]; gains: string[]; opened: string[] }

const START: Set5 = { am: 'LLLLL', pm: 'LLLLL', stop: false, tuned: {} };
const TUNE = new Set<Tool>(['stops', 'times']), CLOSE = 4000; // 【換車幾人以下，提示只差一點】
const TOUR_ID = 'osaka-tour';
/** 開場的四則說明：問題在哪、目標是什麼、手上有什麼、第一步按哪裡 */
const tourOf = (change: string, goal: string): Hint[] => ([
  ['[data-i="0"]', '大家擠在天王寺換車', `每小時約 ${change} 人從郊外來，全部要在這裡換車`],
  ['goals5', '讓換車的人變少', `第一級：降到 ${goal} 人以下`],
  ['cells5', '你能排的是這五班車', '每 15 分鐘一輪。現在五班都一直繞圈，沒有一班開去郊外'],
  ['cell5-4', '先換掉這一班', '改成開去和歌山，那邊的人就能直接坐進市區'],
] as const).map(([target, title, more], k) => ({ id: `ring${k}`, target, title, more, ready: () => true, ...(k < 3 ? { look: true as const } : { act: '換這一班' }) }));
/** 讀存檔。格子的寫法不對時從頭開始，成績留著 */
const reading = (p: Progress | undefined): Set5 => { const s = p?.plan.slots; return !s || !isSlots(s.am) || s.am.includes('X') || !isSlots(s.pm) ? START : { am: s.am, pm: s.pm, stop: s.stop === true, tuned: { ...(p!.temps.am && { am: p!.temps.am }), ...(p!.temps.pm && { pm: p!.temps.pm }) } }; };

/** 大阪環狀線：每 15 分鐘五格，決定每一格的車要一直繞，還是飛出去 */
export function RingGame({ onHome, onCity, onSwitch, onRestart, onBox }: { /** 把目前的班表複製進沙盒 */ onBox: (plan: Plan) => void; onHome: () => void; onCity: () => void; onSwitch: (id: LineId) => void; onRestart: () => void }) {
  const def = useLine(), theme = useTheme(), { line, level, evening, course } = def, MORNING = level.goals.length, ALL = course.goals.length;
  const [saved] = useState(() => cityNow().lines[def.id]), [past, setPast] = useState<Set5[]>(() => [reading(saved)]), now = past.at(-1)!;
  const [best, setBest] = useState(saved?.best ?? 0), [extra, setExtra] = useState<string[]>(saved?.extra ?? []), [duo, setDuo] = useState(saved?.duo ?? false), [win, setWin] = useState<Win | null>(null), [records, setRecords] = useState(saved?.records ?? {});
  /** 樂園打烊：五級都做到後開放 */
  const { show: ev, ...acts } = useRingSurge((e, r) => setRecords((l) => { const o = l[e.id]; return !o || r.grade > o.grade || (r.grade === o.grade && r.used < o.used) ? { ...l, [e.id]: r } : l; })), event = def.closing!;
  const [when, setWhen] = useState<When>('am'), [pop, setPop] = useState<Pop | null>(null), [note, setNote] = useState(''), [tuning, setTuning] = useState(false), [diagram, setDiagram] = useState(false), [dir, setDir] = useState<Dir>(1), [poster, setPoster] = useState(false);
  const [running, setRunning] = useState(!calm), soundItem = useSoundItem(), [ambient, ambientItem] = useAmbient(), [timing, setTiming] = useState<string | null>(null), [selected, setSelected] = useState(''), [look, setLook] = useState({ i: 0, n: 0 }), [chase, setChase] = useState<{ id: string; n: number }>();
  /** 頁尾放小圓環的位置；路線圖上的時刻 */
  const [slot, setSlot] = useState<HTMLElement | null>(null), clock = useRef(8 * 3600);
  /** 開場說明看到第幾則，看完是 -1。只在第一次進來時出現，選單可以重看 */
  const [tour, setTour] = useState(() => (!saved?.best && !cityNow().seen.includes(TOUR_ID) ? 0 : -1)), endTour = () => { setTour(-1); saw(TOUR_ID); }, /** 路線圖排好位置了，才照得到天王寺 */ [ready, setReady] = useState(false);
  const main = useRef<HTMLElement>(null), [width, setWidth] = useState(1000), swapped = useRef(false), wanted = useRef<Kind | null>(null);

  const planAm = useMemo((): Plan => { const p = planFrom({ am: now.am, pm: now.pm, ...(now.stop && { stop: true as const }) }); return now.tuned.am ? { ...p, services: now.tuned.am } : p; }, [now]);
  const planPm = useMemo((): Plan => { const p = planOf(readSlots(now.pm), now.stop); return now.tuned.pm ? { ...p, services: now.tuned.pm } : p; }, [now]);
  const am = useEvaluation(planAm, 'am'), pm = useEvaluation(best >= MORNING ? planPm : null, 'pm'), here = when === 'am' ? am : pm, shown = here.current, plan = when === 'am' ? planAm : planPm, pending = here.pending, error = am.error || pm.error;
  const judged = (id: When, e: typeof shown, wait: boolean) => { if (!e || wait) return null; const l = def.lineOf(id), v = def.levelOf(id); return { v: judge(l, v, e.plan, e.result), f: figuresOf(l, v, e.result) }; };
  const amV = useMemo(() => judged('am', am.current, am.pending), [am.current, am.pending]), pmV = useMemo(() => judged('pm', pm.current, pm.pending), [pm.current, pm.pending]), verdict = when === 'am' ? amV : pmV; // eslint-disable-line react-hooks/exhaustive-deps
  const f = shown && figuresOf(def.lineOf(when), def.levelOf(when), shown.result), shape = def.lineOf(when);

  const edit = useCallback((fn: (s: Set5) => Set5) => { setWin(null); setNote(''); setPast((l) => { const next = fn(l.at(-1)!); return next === l.at(-1) ? l : [...l.slice(-60), next]; }); }, []);
  /** 換掉一個時段的五格；細調過的班表跟著取消 */
  const setCells = (next: Slot[]) => { const text = next.join(''); if (text === now[when] && !now.tuned[when]) return; play('tap'); edit((s) => { const { [when]: _, ...tuned } = s.tuned; return { ...s, [when]: text, tuned }; }); };
  const undo = useCallback(() => { setPast((l) => (l.length > 1 ? l.slice(0, -1) : l)); setWin(null); }, []);
  const cells = readSlots(now[when]), gaps = when === 'pm' && best >= GAP_AT, tuned = now.tuned[when];
  const put = (i: number, k: Slot) => { if (k !== 'L' && k !== 'X' && k !== cells[i]) wanted.current = k; setCells(cells.map((x, j) => (j === i ? k : x))); setPop(null); };
  const shift = (from: number, to: number) => { const l = [...cells], [x] = l.splice(from, 1); l.splice(to, 0, x); setCells(l); };
  const turn = (id: When) => { setWhen(id); setPop(null); setWin(null); setTiming(null); };

  useEffect(() => { const el = main.current!, fit = () => setWidth(el.clientWidth), o = new ResizeObserver(fit); fit(); o.observe(el); return () => o.disconnect(); }, []);
  // 剛放進去的車：新班表一上路，就跟著它到離開環為止
  useEffect(() => { if (!pending && shown && wanted.current) { const id = wanted.current; wanted.current = null; setRunning(true); setChase((c) => ({ id, n: (c?.n ?? 0) + 1 })); } }, [shown, pending]);

  // 判定。早上的四級先成立，晚上才算
  const old = useRef<Partial<Record<When, Figures>>>({});
  useEffect(() => {
    if (!amV) return;
    const night = best >= MORNING && pmV && !pmV.v.blocked ? pmV.v.achieved : 0, to = amV.v.blocked ? 0 : amV.v.achieved < MORNING ? amV.v.achieved : MORNING + night;
    const did = best >= ALL && !amV.v.blocked && am.current ? ringExtras(def.lineOf('am'), level, am.current.result) : [], fresh = did.filter((x) => !extra.includes(x)), both = did.length > 1 && !duo;
    if (to > best || fresh.length || both) {
      /* 進階要求看早上的班表；正在看晚上時要寫明，才不會當成晚上的人數 */
      const id: When = to > best && to > MORNING ? 'pm' : 'am', day = id === when ? '' : id === 'am' ? '早上' : '晚上', a = old.current[id], b = (id === 'am' ? amV : pmV!).f, gains = a && a.change !== b.change ? [`${day}要換車的人：${fmt(a.change)} → ${fmt(b.change)}。`] : [];
      if (a && b.thrown > a.thrown) gains.push(`${day}車離開環，被甩出去的人：${fmt(a.thrown)} → ${fmt(b.thrown)}。`); else if (a && b.thrown < a.thrown) gains.push(`${day}被甩出去的人：${fmt(a.thrown)} → ${fmt(b.thrown)}。`);
      const top = Math.max(best, to), opened = top >= ALL && best < ALL ? opens(def.id, course.goals.slice(best, top).reduce((x, g) => x + g.trust, 0), true) : [];
      setWin({ from: best, to: top, extra: fresh, gains, opened }); setBest(top); if (fresh.length) setExtra([...extra, ...fresh]); if (both) setDuo(true);
      setPop(null); play('goal');
    }
    old.current.am = amV.f; if (pmV) old.current.pm = pmV.f;
  }, [amV, pmV]); // eslint-disable-line react-hooks/exhaustive-deps

  const progress = useMemo((): Progress => ({ plan: planFrom({ am: now.am, pm: now.pm, ...(now.stop && { stop: true as const }) }), best, lean: null, fewest: null, extra, duo, records, temps: now.tuned as Record<string, Service[]>, told: [], guide: true, all: false, ...(amV && am.current ? { sum: sumOf(def, am.current, amV.v.blocked) } : saved?.sum && { sum: saved.sum }) }), [now, best, extra, duo, records, amV]); // eslint-disable-line react-hooks/exhaustive-deps
  const [full, setFull] = useState(false);
  useEffect(() => { if (swapped.current || (past.length === 1 && best === (saved?.best ?? 0) && !saved)) return; if (!keepLine(def.id, progress) && !full) { setFull(true); setNote('瀏覽器存不了進度。離開前請用選單匯出進度。'); } }, [progress]); // eslint-disable-line react-hooks/exhaustive-deps
  const hide = useCallback(() => setPop(null), []);
  const evening9 = () => { if (best < ALL || !pm.current || pm.pending || pmV?.v.blocked) { setNote(best < ALL ? '五級都做到之後才有人從樂園回來。' : '先把晚上的班表排到能開，再來送樂園的人。'); return; } setPop(null); setWin(null); setNote(''); setDiagram(false); setTuning(false); setWhen('pm'); setLook((l) => ({ i: event.fork, n: l.n + 1 })); acts.open(def.lineOf('pm'), event, pm.current.plan, pm.current.result, level.fleet); };
  useKeys(() => { if (!ev) undo(); }, hide, hide);
  /** 看哪一條線：只是照亮，五格照舊 */
  const { gaze, route, watch } = useGaze({ line, routes: ROUTES }, plan, false, setSelected, hide), step = useRef<(by: 1 | -1) => void>(() => {});
  step.current = (by) => { const l = [null, ...ROUTES.map((r) => r.end)], next = l[l.indexOf(gaze) + by]; if (next !== undefined) watch(next); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.('input,select,textarea,.grip,[role=slider],.pop,.rmap')) return; if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step.current(e.key === 'ArrowUp' ? -1 : 1); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const show = (p: { kind: 'menu' | 'goals' | 'lines' } | { kind: 'cell' | 'station'; i: number }, el: Element) => setPop((o) => (o?.kind === p.kind && (!('i' in p) || ('i' in o && o.i === p.i)) ? null : { ...p, rect: el.getBoundingClientRect() } as Pop));

  const goalText = (g: Goal) => [g.change !== undefined && `換車 ${fmt(g.change)} 人以下`, (g.peak ?? 999) < 900 && `最擠 ${g.peak}%`, g.far !== undefined && `${level.far.label} ${g.far} 分`, g.small !== undefined && `三個小站 ${g.small} 分`, g.thrown !== undefined && `被甩出去 ${fmt(g.thrown)} 人以下`, g.reserve !== undefined && `留 ${g.reserve} 列車`].filter(Boolean).join('、');
  const goalName = (k: number) => { const g = course.goals[k], p = course.goals[k - 1]; return k >= MORNING ? '晚上' : g.far !== p?.far ? `空港 ${g.far} 分` : g.thrown !== p?.thrown ? `甩出 ${fmt(g.thrown!)}` : `換車 ${fmt(g.change!)}`; };
  const goal = when === 'pm' ? evening.goals[0] : level.goals[Math.min(best, MORNING - 1)], unlocked = (from: number, to: number) => [...OPEN.filter(([, at]) => at > from && at <= to).map(([k]) => KINDS[k].name).join('與')].join('');
  const lacks = f ? lacking(f, goal) : [], over = (k: keyof Figures) => (lacks.includes(k as never) ? 'over' : '');

  /** 這一級的每一項現在做到沒有 */
  const items = f ? ([['change', '要換車', ' 人'], ['peak', '最擠', '%'], ['far', def.levelOf(when).far.label, ' 分'], ['small', '野田、芦原橋、今宮', ' 分'], ['thrown', '被甩出去', ' 人'], ['reserve', '留下的列車', ' 列']] as const).filter(([k]) => goal[k] !== undefined && goal[k] !== 999) : [], tally = items.length > 1 && (when === 'pm') === (best >= MORNING) ? `做到 ${items.length - lacks.length} / ${items.length} 項` : '';
  /** 快車分成幾批：從慢車後面開始的算一批 */
  const groups = cells.filter((k, i) => k !== 'L' && k !== 'S' && k !== 'X' && ['L', 'S'].includes(cells.filter((x, j) => x !== 'X' && j < i).at(-1) ?? cells.filter((x) => x !== 'X').at(-1)!)).length;
  /** 撞線每 15 分鐘重複、兩個方向各算一次，總數很嚇人；其實只是哪幾格放錯位置 */
  const chasers = shown ? [...new Set(shown.result.conflicts.flatMap((c) => [c.a, c.b].map((k) => shown.plan.services[shown.result.trains[k]?.service]).filter((s) => s?.skip.length && s.from === 0).map((s) => s.name)))].join('、') : '';
  useEffect(() => { if (!shown || ready) return; const id = setTimeout(() => setReady(true), 600); return () => clearTimeout(id); }, [!!shown, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const untouched = best === 0 && past.length === 1 && now.am === START.am;
  const guide = ((): { text: string; label?: string; act?: () => void; pulse?: boolean } => {
    if (error) return { text: '計算發生錯誤，請用選單復原上一步。' };
    if (untouched) return { text: '現在五班車都一直繞。從郊外來的人，全部要在天王寺換車。點一格，換成開去和歌山的車。' };
    if (!verdict) return { text: '正在計算班表。' };
    if (verdict.v.blocked === 'conflict' && !now.stop && !tuned) return { text: `${chasers ? `現在還不能開：${chasers}的車不停三個小站，會追上前面的車。` : verdict.v.message}${lacks.length ? '' : '數字都達標了，只差這個。'}${groups > 1 ? '把去和歌山、奈良、空港的車排在一起。' : '換一下這幾班的順序。'}`, ...(diagram ? {} : { label: '看哪裡撞線', act: () => setDiagram(true) }) };
    if (verdict.v.blocked === 'stops' && !tuned && !cells.includes('L')) return { text: '有人搭不到車。至少留一格一直繞。' };
    if (verdict.v.blocked) return { text: verdict.v.message };
    // 五級都過了就不再催等級：進階要求的排法本來就不到第四級
    if (when === 'am' && best < ALL && amV!.v.achieved < Math.min(best, MORNING)) return { text: `目標是第${nth(Math.min(best, MORNING - 1) + 1)}級，現在的五格${amV!.v.achieved ? `只做到第${nth(amV!.v.achieved)}級` : '一級都還沒做到'}。${verdict.v.message}` };
    if (when === 'am' && best >= MORNING && best < ALL) return { text: '早上完成了。晚上的人反過來，從環裡回郊外。', label: '看晚上', act: () => turn('pm'), pulse: true };
    if (when === 'pm' && best < ALL && amV && amV.v.achieved < MORNING) return { text: '早上的四級也要同時成立。', label: '看早上', act: () => turn('am') };
    if (best >= ALL && when === 'am') { const x = level.extras.find((v) => !extra.includes(v.id)); return x ? { text: `${x.who}還有要求：${x.name}。${x.teach}。`, label: '看全部要求', act: () => setPop({ kind: 'goals', rect: document.querySelector('.goals')!.getBoundingClientRect() }) } : duo ? { text: '全部要求都做到了。' } : { text: `最後的挑戰：同一份班表同時做到兩項要求。${now.stop && amV && amV.f.change < CLOSE ? '只差一點了，換一下快車的順序。' : now.stop ? '再多放一格快車。' : '讓快車每站都停，再多放幾格快車。'}` }; }
    if (best >= ALL && when === 'pm' && !records[event.id]) return { text: '晚上也做到了。9 點樂園打烊，人會一口氣湧進來。', label: event.name, act: evening9, pulse: true };
    return { text: best >= ALL ? '晚上也做到了。' : `${verdict.v.message}${goal.teach}。` };
  })();

  useClash(`${def.id}${when}`, shown && !pending ? shown.result.conflicts.map((c) => c.at) : null);
  // 換車的人和混雜率都要變少：【一百人換車】當成一個百分點
  useSwing(`${def.id}${when}`, f && !pending ? (shown!.result.peak?.value ?? 0) + f.change / 100 : null);
  /** 完成整條線的獎勵：自己排出來的停車案內圖 */
  const [trophy, setTrophy] = useState(false), finished = !!win && win.to >= ALL && win.from < ALL;
  useEffect(() => { if (!finished) return; const id = setTimeout(() => setTrophy(true), 2200); return () => clearTimeout(id); }, [finished]);
  /** 頁尾平常的四個數字裡沒有、這一級卻要看的：先寫沒做到的那一項 */
  const pin = items.filter(([k]) => k === 'far' || k === 'small').sort(([a], [b]) => +lacks.includes(b) - +lacks.includes(a))[0], narrow = width < 700;
  const problems = shown && diagram ? conflictSummary(shape, shown.plan, shown.result, dir) : [], hits = shown?.result.conflicts.filter((c) => c.dir === dir).length ?? 0;
  const pick = pop?.kind === 'station' ? pop.i : null, name = (i: number) => line.stations[i].name, peak = shown && ringPeak(shape, shown.result);

  return <div className={`app ringed ${ev ? 'night5' : ''} ${win ? 'won' : ''} ${best ? 'going' : ''}`} data-period={when} {...paintOf(def, theme)}>
    <header>
      <button className="badge" data-pop aria-label={`${route?.name ?? line.name}，選擇看哪一條線`} title="選擇看哪一條線" aria-expanded={pop?.kind === 'lines'} onClick={(e) => show({ kind: 'lines' }, e.currentTarget)}><Logo route={route} /><span className="names"><h1>{route?.name ?? line.name}</h1><small>{line.name2}</small></span></button>
      <div className="sign" role="group" aria-label="時段">{([['am', '早上', 'Morning'], ['pm', '晚上', 'Evening']] as const).map(([id, text, en]) => <button key={id} aria-label={text} aria-pressed={when === id} disabled={!!ev || (id === 'pm' && best < MORNING)} title={id === 'pm' && best < MORNING ? `達成早上${num(MORNING)}級後開放` : undefined} onClick={() => turn(id)}><span>{text}<small>{en}</small></span><ArrowIcon /></button>)}</div>
      <div className="tools">
        {!ev && <><DiagramButton on={diagram} onToggle={() => { setDiagram(!diagram); setPop(null); }} />
        <PauseButton playing={running} onToggle={() => setRunning(!running)} /></>}
        {ev?.phase === 'run' && <PauseButton playing={ev.playing} urge onToggle={acts.toggle} />}
        <MenuButton on={pop?.kind === 'menu'} onOpen={(el) => show({ kind: 'menu' }, el)} />
      </div>
    </header>
    <div className="deck">
      <main ref={main} style={diagram ? undefined : { display: 'flex', overflow: 'hidden', scrollbarGutter: 'auto' }}>
        {ev ? <RingView key="closing" turn={slot} full={(k, hour, i) => fullAt(ev.base, ev.run, ev.sent, k, hour, i, OSAKA)} line={ev.base.line} plan={ev.plan} result={ev.result} clock={ev.clock} pace={PACE} playing={ev.playing} look={look} ambient={ambient} hold pick={null} onPick={() => {}} crowds={{ [event.from]: { n: at(ev.run.gate, ev.t), over: at(ev.run.gate, ev.t) > event.limit }, [event.fork]: { n: at(ev.run.hub, ev.t), over: at(ev.run.hub, ev.t) > event.hub } }} /> : shown && (diagram ? <div className="stage top" style={{ '--w': `${width}px` } as React.CSSProperties}>
          <Clashes shown={shown} here={hits} problems={problems} onFlip={() => setDir(-dir as Dir)}><button className="txt" onClick={() => setDiagram(false)}>回到環</button><Info label="怎麼看這張圖">紅線的兩條都是天王寺。車從一條離開，再從另一條接著開，號碼相同的是同一班。</Info></Clashes>
          <Diagram line={shape} shown={shown} dir={dir} width={width} focus={gaze} />
        </div> : <RingView turn={slot} now={clock} focus={gaze} line={shape} plan={shown.plan} result={shown.result} look={look} chase={chase} playing={running} ambient={ambient} hold={tour >= 0} pick={pick} tip={tipOf} onPick={(i) => { const el = main.current!.querySelector(`[data-i="${i}"]`); if (el) show({ kind: 'station', i }, el); }} />)}
      </main>
      {!diagram && <section className="dock">{ev ? <RingPanel show={ev} acts={acts} /> : tuning ? <div className="panel system">
        <div className="cells-top"><b>細調{when === 'am' ? '早上' : '晚上'}的班表</b><Info>改這裡之後，再換格子就會回到自動排好的時刻。</Info><span className="acts">{tuned && <button className="txt quiet" onClick={() => setCells(cells)}>改回自動</button>}<button className="txt on" onClick={() => { setTuning(false); setTiming(null); }}>回到五格</button></span></div>
        <ServicePanel line={shape} plan={plan} shown={shown} tools={TUNE} focus={gaze} edit={(fn) => { const next = fn(plan); if (next !== plan) edit((s) => ({ ...s, tuned: { ...s.tuned, [when]: next.services } })); }} selected={selected} onSelect={setSelected} timing={timing} onTiming={setTiming} />
      </div> : <div className="cells">
        <div>
          <div className="cells-top"><b>每 15 分鐘開這五班</b><span className="mute">{tuned ? '班表細調過了' : '點一格換車，拖動換順序'}</span><Info>{tuned ? '換格子會回到自動排好的時刻。' : '五格排完，再從頭輪。'}</Info><span className="acts">{best >= STOP_AT && <button className="txt" aria-pressed={now.stop} onClick={() => { play('tap'); edit((s) => ({ ...s, stop: !s.stop, tuned: {} })); }}>快車：{now.stop ? '每站都停' : '跳過三站'}</button>}{best > 0 && <button className="txt quiet" onClick={() => { setPop(null); setTuning(true); }}>細調班表</button>}</span></div>
          <Cells {...{ cells, gaze }} open={pop?.kind === 'cell' ? pop.i : null} hint={untouched} onOpen={(i, el) => show({ kind: 'cell', i }, el)} onShift={shift} onHide={hide} />
        </div>
        <Ends plan={plan} />
      </div>}</section>}
    </div>

    {ev ? <RingStatus show={ev} acts={acts} got={records[event.id]} /> : win ? <div className="status win" role="status">
      <strong>{win.to >= ALL && win.from < ALL ? `${line.name}完成！` : win.to > win.from ? `第${nth(win.to)}級達成` : win.extra.length ? `${win.extra.map((id) => level.extras.find((x) => x.id === id)!.name).join('、')}，做到了` : '兩項同時做到'}</strong>
      <span>{win.gains.map((x) => <span key={x}>{x}</span>)}{unlocked(win.from, win.to) && <span><b>新的去向：{unlocked(win.from, win.to)}。</b></span>}{win.from < MORNING && win.to >= MORNING && win.to < ALL && <span><b>晚上開放了，五格可以空著。</b></span>}{win.from < STOP_AT && win.to >= STOP_AT && <span><b>快車可以改成每站都停。</b></span>}{win.opened.map((x) => <span key={x}><b>{x}</b></span>)}{win.to < ALL && win.to > win.from && <span><b>下一級：{goalText(course.goals[win.to])}。</b></span>}</span>
      {win.to >= ALL && win.from < ALL && <button className="txt" onClick={() => setPoster(true)}>存停車案內圖</button>}
      <button className="txt on fwd" onClick={() => { setWin(null); if (win.from < MORNING && win.to >= MORNING && best < ALL) turn('pm'); }}>{win.from < MORNING && win.to >= MORNING && win.to < ALL ? '看晚上' : '繼續'}<NextIcon /></button>
    </div> : <div className={`status ${!note && !pending && verdict?.v.blocked ? 'blocked' : ''}`} role="status"><span className={!note && guide.text.startsWith('正在計算') ? 'late' : undefined}><Say text={note || guide.text} /></span>{note ? <button className="txt" onClick={() => setNote('')}>知道了</button> : guide.act && <button className={`txt ${guide.pulse ? 'pulse' : ''}`} onClick={guide.act}>{guide.label}</button>}</div>}

    {ev ? <RingFoot show={ev} onSlot={setSlot} /> : <footer className={pending ? 'pending' : ''}>
      <RingBound {...{ diagram, dir }} onFlip={() => { play('tap'); setDir(-dir as Dir); }} onSlot={setSlot} />
      <button className={`goals ${best >= ALL ? 'free' : ''}`} data-pop aria-label="目標" onClick={(e) => show({ kind: 'goals' }, e.currentTarget)}>{best >= ALL ? <><span className="done"><i><Check /></i>{num(ALL)}級目標</span>{level.extras.map((x) => <span key={x.id} className={extra.includes(x.id) ? 'done' : ''}><i>{extra.includes(x.id) && <Check />}</i>{x.local ? `小站 ${x.local} 分` : `換車 ${fmt(x.change!)}`}</span>)}<span className={duo ? 'done' : ''}><i>{duo && <Check />}</i>兩項同時</span></> : course.goals.map((g, k) => <span key={k} data-hint={k ? undefined : 'goals5'} title={`${goalText(g)}：${g.teach}`} className={k < best ? 'done' : k === best ? 'next' : ''}><i>{k < best && <Check />}</i>{goalName(k)}{k === best && tally && <small>{tally}</small>}</span>)}</button>
      <dl>
        <div title={when === 'am' ? '從郊外來、要去環上的人，一小時有多少人得在天王寺換車' : '從環上回郊外的人，一小時有多少人得在天王寺換車'}><dt>要換車</dt><dd className={over('change')}>{f ? fmt(f.change) : '—'}<small> 人</small></dd></div>
        <div title="想繼續繞，搭的車卻離開了環，一小時有多少人"><dt>被甩出去</dt><dd className={over('thrown')}>{f ? fmt(f.thrown) : '—'}<small> 人</small></dd></div>
        <div><dt>最擠</dt><dd className={over('peak')}><button title={peak ? `${name(peak.section)}到${name(peak.section + 1)}，按一下轉過去` : undefined} onClick={() => { if (peak) { setDiagram(false); setLook((l) => ({ i: peak.section, n: l.n + 1 })); } }}>{f ? f.peak : '—'}%</button></dd></div>
        {pin && f && <div title={pin[1]}><dt>{pin[0] === 'far' ? '空港到大阪' : '三個小站'}</dt><dd className={over(pin[0])}>{fmt1(f[pin[0]])}<small> / {fmt1(goal[pin[0]]!)} 分</small></dd></div>}
        {!(narrow && pin && !lacks.includes('reserve')) && <div><dt>列車</dt><dd className={over('reserve')}>{shown?.result.fleet ?? '—'}<small> / {level.fleet}</small></dd></div>}
      </dl>
    </footer>}

    {(poster || trophy) && <Poster plan={planAm} won={trophy} onClose={() => { setPoster(false); setTrophy(false); }} />}
    {tour >= 0 && !ev && ready && shown && !pop && !win && !diagram && !tuning && (() => { const l = tourOf(fmt(Math.round((f?.change ?? 0) / 100) * 100), fmt(course.goals[0].change!)); return <Spotlight key={tour} hint={l[tour]} step={[tour + 1, l.length]} onSkip={endTour} onClose={() => (tour + 1 < l.length ? setTour(tour + 1) : endTour())} />; })()}
    {pop && <Popover rect={pop.rect} onClose={() => setPop(null)} board={pop.kind === 'menu'} label={{ menu: '選單', goals: '目標', lines: '看哪一條線', cell: '換一格', station: '車站' }[pop.kind]}>
      {pop.kind === 'lines' && <LineList now={def.id} onPick={(id) => { setPop(null); if (id !== def.id) onSwitch(id); }} onCity={onCity} look={{ focus: gaze, onFocus: watch, plan, result: shown?.result, routes: ROUTES }} />}
      {pop.kind === 'cell' && <CellMenu {...{ cells, best, gaps }} i={pop.i} stop={now.stop} onPut={put} onShift={(a, b) => { shift(a, b); setPop(null); }} />}
      {pop.kind === 'station' && shown && f && <StopCard i={pop.i} {...{ shape, f }} home={when === 'pm'} plan={shown.plan} result={shown.result} now={clock} />}
      {pop.kind === 'goals' && <><h2>目標 <Info>時間含等車。達成過的目標會保留。</Info></h2>
        {f && best < ALL && (when === 'pm' || best < MORNING) && <><h3>{when === 'pm' ? '晚上' : `早上第${nth(best + 1)}級`}<small>要同時做到</small></h3><ul className="aims">{items.map(([k, t, u]) => { const no = lacks.includes(k); return <li key={k} className={no ? 'unmet' : 'done'}><i>{!no && <Check />}</i><span>{t} {fmt1(goal[k]!)}{u}{k === 'reserve' ? '以上' : '以下'}</span><em>現在 {fmt1(f[k])}{u}</em></li>; })}</ul></>}
        {([['早上', 0, MORNING], ['晚上', MORNING, ALL]] as const).map(([title, from, to]) => !(to - from === 1 && from === best && f && when === 'pm') && <div key={title}><h3>{title}</h3><ul className="aims">{course.goals.slice(from, to).map((g, i) => from + i === best && f && (when === 'pm') === (best >= MORNING) ? null : <li key={i} className={from + i < best ? 'done' : ''}><i>{from + i < best && <Check />}</i><span>{goalText(g)}</span>{from + i === best && <em>目前</em>}</li>)}</ul></div>)}
        {best >= ALL && <><h3>進階要求<small>早上，順序不限</small></h3><ul className="aims">{level.extras.map((x) => { const on = extra.includes(x.id); return <li key={x.id} className={on ? 'done' : ''}><i>{on && <Check />}</i><span><b>{x.name}</b>{!on && <small>{x.who}：{x.teach}。最擠 {x.peak}%{x.local && `、換車 ${fmt(x.change!)} 人`}以下</small>}</span></li>; })}<li className={duo ? 'done' : ''}><i>{duo && <Check />}</i><span><b>同一份班表同時做到兩項</b>{!duo && <small>最後的挑戰</small>}</span></li></ul></>}</>}
      {pop.kind === 'menu' && <Board onClose={() => setPop(null)} groups={[
        { name: '進度', en: 'Progress', items: [
          { icon: PICT.home, name: '回到主選單', en: 'Main Menu', act: onHome }, { icon: PICT.city, name: '選擇路線', en: 'Choose Line', act: onCity },
          { icon: PICT.undo, name: '復原上一步', en: 'Undo', act: undo, disabled: !!ev || past.length < 2 },
          ...saveItems({ keep: () => keepLine(def.id, progress), say: setNote, hide, before: () => { swapped.current = true; } }),
          { icon: PICT.restart, name: '這條線重來', en: 'Restart Line', act: () => { if (!best || confirm(`要把${line.name}從頭開始嗎？這條線的進度會清空，其他路線不變。`)) { swapped.current = true; onRestart(); } } },
        ] },
        { name: '服務', en: 'Information', items: [
          { icon: PICT.folk, name: `${event.name}`, en: 'Park Closing', act: () => { setPop(null); evening9(); }, disabled: !!ev || best < ALL }, { icon: PICT.goal, name: '目標', en: 'Goals', disabled: !!ev, act: () => setPop({ kind: 'goals', rect: pop.rect }) }, { icon: PICT.hint, name: '開場說明', en: 'Guide', disabled: !untouched, act: () => { setPop(null); setDiagram(false); setTuning(false); setLook((l) => ({ i: 0, n: l.n + 1 })); setTour(0); } }, ...(boxOpen() ? [{ icon: PICT.calm, name: '拿到沙盒試', en: 'Try in Sandbox', act: () => onBox(progress.plan) }] : []), { icon: PICT.poster, name: '停車案內圖', en: 'Stopping Guide', act: () => { setPop(null); setPoster(true); } },
          soundItem, ambientItem,
        ] },
      ]} />}
    </Popover>}
  </div>;
}
