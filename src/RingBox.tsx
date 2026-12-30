import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOX, plainTune, said, tuned, tuneKey, unitText, type Pin, type Tune } from './core/box.ts';
import { judge } from './core/goals.ts';
import { figuresOf, ringPeak } from './core/ringGoals.ts';
import { breaks, kindsOf, needName, valueOf } from './core/task.ts';
import type { Dir, Plan } from './core/types.ts';
import { fromSlots, planFrom, readSlots, ROUTES, runsAt, type Slot } from './data/lines/JO.ts';
import { LINES, plainOf } from './data/lines/index.ts';
import { Conditions, SETTLE, times, type Props } from './Sandbox.tsx';
import { Board, PICT } from './ui/Board.tsx';
import { boxNow, boxOf, keepBox, mainPlan, SLOTS, type BoxLine } from './ui/box.ts';
import { Popover, useClash, useSwing } from './ui/Chrome.tsx';
import { calm } from './ui/clock.ts';
import { Clashes, DiagramButton, Logo, MenuButton, paintOf, useAmbient, useGaze, useKeys, useSoundItem } from './ui/desk.tsx';
import { conflictSummary, Diagram } from './ui/Diagram.tsx';
import { ArrowIcon, PauseIcon, PlayIcon, Say } from './ui/icons.tsx';
import { Info } from './ui/Info.tsx';
import { Routes } from './ui/LineList.tsx';
import { LineContext, useLine, useTheme } from './ui/line.ts';
import { Poster } from './ui/Poster.tsx';
import { Help, MakeTask, Solved } from './ui/Quest.tsx';
import { CellMenu, Cells, Ends, RingBound, StopCard, tipOf } from './ui/ring.tsx';
import { RingView } from './ui/RingView.tsx';
import { Diff, HandIn, Needs, SlotButtons, useDiff, useQuest, useSlots } from './ui/slots.tsx';
import { play } from './ui/sound.ts';
import { addTask, keepQuest, lineFor, stamp } from './ui/tasks.ts';
import { useEvaluation } from './ui/useEvaluation.ts';
import './ui/box.css';

type When = 'am' | 'pm';
type Pop = { rect: DOMRect } & ({ kind: 'menu' | 'lines' } | { kind: 'cell' | 'station'; i: number });

/** 大阪環狀線的沙盒與挑戰：所有去向、空格與每站都停一開始就能用，沒有目標 */
export function RingBox({ id, bring, ...rest }: Props) {
  const { quest } = rest, base = useMemo(() => (quest ? lineFor(quest.task) : LINES[id]!), [id, quest?.task]), brought = useMemo(() => (bring && fromSlots(bring)) ?? undefined, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [saved] = useState((): BoxLine => (quest ? { slots: quest.slots, at: quest.at, tune: quest.task.tune, pin: 'change', event: null } : boxOf(base))), [tune, setTune] = useState(saved.tune), [used, setUsed] = useState(saved.tune);
  useEffect(() => { const t = setTimeout(() => setUsed(tune), SETTLE); return () => clearTimeout(t); }, [tune]);
  const def = useMemo(() => tuned(base, used), [base, tuneKey(used)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <LineContext value={def}><Desk {...{ saved, tune, setTune, bring: brought }} {...rest} /></LineContext>;
}

function Desk({ saved, tune, setTune, bring, onHome, onLines, quest: from, onTask }: Omit<Props, 'id' | 'onShop'> & { saved: BoxLine; tune: Tune; setTune: (t: Tune) => void }) {
  const def = useLine(), base = plainOf(def), theme = useTheme(), { line, level } = def, lap = line.ring![1], main = useRef<HTMLElement>(null), [width, setWidth] = useState(1000), t0 = from?.task;
  const [note, setNote] = useState(() => (t0 ? '' : bring ? '主線的班表複製過來了。這裡怎麼改，主線都不會變。' : boxNow().lines[def.id] ? '' : '沙盒沒有目標，每一種車都能放。人數與列車數在「條件」調整，怎麼改都不影響主線。'));
  const { hist, at, plan, edit, undo, goSlot, copyTo, answer } = useSlots(def, saved, { bring, quest: !!t0, ban: (p) => (t0 ? breaks(def, t0, p) : null), say: setNote });
  const [when, setWhen] = useState<When>(t0?.period === 'pm' ? 'pm' : 'am'), [cond, setCond] = useState(false), [pop, setPop] = useState<Pop | null>(null), [pin, setPin] = useState<Pin>(saved.pin), [diagram, setDiagram] = useState(false), [dir, setDir] = useState<Dir>(1), [poster, setPoster] = useState(false);
  const [running, setRunning] = useState(!calm), soundItem = useSoundItem(), [ambient, ambientItem] = useAmbient(), [look, setLook] = useState({ i: 0, n: 0 }), /** 頁尾放小圓環的位置；路線圖上的時刻 */ [slot, setSlot] = useState<HTMLElement | null>(null), clock = useRef(8 * 3600);

  // ---- 早晚各算一次 ----
  const slots = plan.slots!, key = `${slots.am}|${slots.pm}|${!!slots.stop}`, runs = useMemo(() => ({ am: runsAt(plan, 'am'), pm: runsAt(plan, 'pm') }), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const am = useEvaluation(runs.am, 'am'), pm = useEvaluation(runs.pm, 'pm'), { current: shown, pending } = when === 'am' ? am : pm, shape = def.lineOf(when), error = am.error || pm.error;
  const judged = (id: When) => { const e = id === 'am' ? am : pm; return e.current && !e.pending ? judge(def.lineOf(id), def.levelOf(id), e.current.plan, e.current.result) : null; }, v = judged(when), other = judged(when === 'am' ? 'pm' : 'am'), f = shown && figuresOf(shape, def.levelOf(when), shown.result);
  const ready = (id: When) => { const e = id === 'am' ? am : pm; return e.pending ? null : e.current; }, seenAt = t0 && (t0.period === 'pm' ? pm : am).current;
  const quest = useQuest(from, def, plan, t0 ? ready(t0.period === 'pm' ? 'pm' : 'am') : null, setNote, () => setPop(null)), { t, q, keepQ, sheet, setSheet, marked } = quest;

  // ---- 改五格 ----
  const cells = readSlots(slots[when]), put = (next: Slot[]) => { const text = next.join(''); if (text !== slots[when]) { play('tap'); edit((p) => planFrom({ ...p.slots!, [when]: text })); } };
  const shift = (a: number, b: number) => { const l = [...cells], [x] = l.splice(a, 1); l.splice(b, 0, x); put(l); }, turn = (id: When) => { setWhen(id); setCond(false); setPop(null); };
  const full = useRef(false);
  useEffect(() => {
    const l = hist.map((h) => h.at(-1) ?? null);
    if (!(t ? keepQuest(t.id, { slots: l, at }) : keepBox({ last: def.id, lines: { ...boxNow().lines, [def.id]: { slots: l, at, tune, pin, event: null } } })) && !full.current) { full.current = true; setNote('這個瀏覽器不能存檔，關閉後沙盒的內容會消失。'); }
  }, [hist, at, tune, pin, def.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = main.current!, fit = () => setWidth(el.clientWidth), o = new ResizeObserver(fit); fit(); o.observe(el); return () => o.disconnect(); }, []);
  const hide = useCallback(() => setPop(null), []);
  useKeys(undo, hide, hide);
  const { gaze, route, watch } = useGaze({ line, routes: ROUTES }, runs[when], false, () => {}, hide);
  const open = (p: { kind: 'menu' | 'lines' } | { kind: 'cell' | 'station'; i: number }, el: Element) => setPop((o) => (o?.kind === p.kind && (!('i' in p) || ('i' in o && o.i === p.i)) ? null : { ...p, rect: el.getBoundingClientRect() } as Pop));
  useClash(`${def.id}${at}${when}`, shown && !pending ? shown.result.conflicts.map((c) => c.at) : null);
  useSwing(`${def.id}${at}${when}`, f && !pending ? f.peak + f.change / 100 : null);

  // ---- 數字與比較 ----
  const kinds = kindsOf(def), text = (p: Pin) => (shown && p !== 'fund' ? said(p, valueOf(def, when, p, shown.result)) : '—');
  const diff = useDiff(pin, `${pin}|${when}|${tuneKey(def.box)}`, plan, at, v && !v.blocked && shown && !pending && pin !== 'fund' ? valueOf(def, when, pin, shown.result) : null, unitText(pin, line));
  const tweak = (p: Partial<Tune>) => setTune({ ...tune, ...p }), /** 天王寺在環的頭尾各有一個編號，一起調 */ setStation = (i: number, n: number) => { const all = i === 0 || i === lap ? [0, lap] : [i], next = { ...tune.stations }; for (const k of all) if (n === 1) delete next[k]; else next[k] = n; tweak({ stations: next }); }, changed = tuneKey(tune) !== tuneKey(plainTune(base));
  const mine = mainPlan(def.id), peak = shown && ringPeak(shape, shown.result), problems = shown && diagram ? conflictSummary(shape, shown.plan, shown.result, dir) : [], hits = shown?.result.conflicts.filter((c) => c.dir === dir).length ?? 0, back = hist[at].length > 1 ? { label: '復原上一步', act: undo } : {};
  const say = ((): { text: string; label?: string; act?: () => void; blocked?: boolean } | null => {
    if (note) return { text: note, label: '知道了', act: () => setNote('') };
    if (error) return { text: '計算發生錯誤，請復原上一步。', blocked: true, ...back };
    if (v?.blocked) return { text: `${v.message}${v.blocked === 'conflict' ? `${slots.stop ? '換一下順序。' : '去和歌山、奈良、空港的車排在一起，或讓快車每站都停。'}` : v.blocked === 'fleet' && !t ? '也可以在「條件」把列車數調高。' : v.blocked === 'stops' ? '至少留一格一直繞。' : ''}`, blocked: true, ...(v.blocked === 'fleet' && !t ? { label: '看條件', act: () => setCond(true) } : v.blocked === 'conflict' && !diagram ? { label: '看哪裡撞線', act: () => setDiagram(true) } : back) };
    if (other?.blocked && (!t || (t.period === 'am') !== (when === 'am'))) return { text: `${when === 'am' ? '晚上' : '早上'}的五格還不能開。`, label: `看${when === 'am' ? '晚上' : '早上'}`, act: () => turn(when === 'am' ? 'pm' : 'am') };
    return t ? { text: quest.line } : null;
  })();
  const toggle = (id: When | 'cond', name: string, en: string) => { const on = id === 'cond' ? cond : !cond && when === id; return <button key={id} aria-label={name} aria-pressed={on} onClick={() => (id === 'cond' ? (setCond(true), setPop(null)) : turn(id))}><span>{name}<small>{en}</small></span><ArrowIcon /></button>; };

  return <div className="app ringed boxed going" data-period={when} {...paintOf(def, theme)}>
    <header>
      <button className="badge" data-pop aria-label={`${t ? `挑戰：${t.title}` : `沙盒：${line.name}`}，選擇看哪一條線`} title="選擇看哪一條線" aria-expanded={pop?.kind === 'lines'} onClick={(e) => open({ kind: 'lines' }, e.currentTarget)}><Logo route={route} /><span className="names"><h1>{t?.title ?? route?.name ?? line.name}</h1><small><b className="box-tag">{t ? '挑戰' : '沙盒'}</b>{t && <span className="made">{line.name}</span>}</small></span></button>
      <div className="sign" role="group" aria-label="時段與條件">{toggle('am', '早上', 'Morning')}{toggle('pm', '晚上', 'Evening')}{!t && toggle('cond', '條件', 'Conditions')}</div>
      <div className="tools">
        <button className="ico" aria-label="復原上一步" title={`復原上一步，還能退 ${hist[at].length - 1} 步`} disabled={hist[at].length < 2} onClick={undo}><i className="undo">{PICT.undo}</i></button>
        <DiagramButton on={diagram} onToggle={() => { setDiagram(!diagram); setPop(null); }} />
        <button className="ico" aria-label={running ? '暫停列車' : '繼續行駛'} title={running ? '暫停列車' : '繼續行駛'} onClick={() => setRunning(!running)}>{running ? <PauseIcon /> : <PlayIcon />}</button>
        <MenuButton on={pop?.kind === 'menu'} onOpen={(el) => open({ kind: 'menu' }, el)} />
      </div>
    </header>
    <div className="deck">
      <main ref={main} style={diagram ? undefined : { display: 'flex', overflow: 'hidden', scrollbarGutter: 'auto' }}>
        {shown && (diagram ? <div className="stage top" style={{ '--w': `${width}px` } as React.CSSProperties}>
          <Clashes shown={shown} here={hits} problems={problems} onFlip={() => setDir(-dir as Dir)}><button className="txt" onClick={() => setDiagram(false)}>回到環</button><Info label="怎麼看這張圖">紅線的兩條都是天王寺。車從一條離開，再從另一條接著開，號碼相同的是同一班。</Info></Clashes>
          <Diagram line={shape} shown={shown} dir={dir} width={width} focus={gaze} />
        </div> : <RingView turn={slot} now={clock} focus={gaze} line={shape} plan={shown.plan} result={shown.result} look={look} playing={running} ambient={ambient} hold={false} pick={pop?.kind === 'station' ? pop.i : null} tip={tipOf} onPick={(i) => { const el = main.current!.querySelector(`[data-i="${i}"]`); if (el) open({ kind: 'station', i }, el); }} />)}
      </main>
      {!diagram && <section className="dock">{cond ? <Conditions {...{ tune, tweak, setStation, changed }} event={null} setEvent={() => {}} state={null} limit={0} onStart={() => {}} onReset={() => setTune(plainTune(base))} onMake={() => setSheet('make')} /> : <div className="cells">
        <div><div className="cells-top"><b>每 15 分鐘開這五班</b><span className="mute">點一格換車，拖動換順序</span><span className="acts"><button className="txt" aria-pressed={!!slots.stop} onClick={() => { play('tap'); edit((p) => { const { stop, ...s } = p.slots!; return planFrom(stop ? s : { ...s, stop: true }); }); }}>快車：{slots.stop ? '每站都停' : '跳過三站'}</button></span></div>
          <Cells {...{ cells, gaze }} open={pop?.kind === 'cell' ? pop.i : null} onOpen={(i, el) => open({ kind: 'cell', i }, el)} onShift={shift} onHide={hide} /></div>
        <Ends plan={runs[when]} />
      </div>}</section>}
    </div>
    {say && <div className={`status ${say.blocked ? 'blocked' : ''}`} role="status"><span><Say text={say.text} /></span>{say.act && <button className="txt" onClick={say.act}>{say.label}</button>}{t && <HandIn quest={quest} />}</div>}
    <footer className={pending ? 'pending' : ''}>
      <RingBound {...{ diagram, dir }} onFlip={() => { play('tap'); setDir(-dir as Dir); }} onSlot={setSlot} />
      <SlotButtons {...{ hist, at }} onPick={(k) => { setPop(null); goSlot(k); }} />
      {t ? <Needs {...{ def, t }} seen={seenAt ?? null} blocked={!!marked?.blocked} /> : <dl className="pins">
        <div className="big"><dt>{needName(def, when, pin as never)}<small>已釘選</small></dt><dd>{pin === 'crowd' ? <button title={peak ? `${line.stations[peak.section].name}到${line.stations[peak.section + 1].name}，按一下轉過去` : undefined} onClick={() => { if (peak) { setDiagram(false); setLook((l) => ({ i: peak.section, n: l.n + 1 })); } }}>{text(pin)}%</button> : <>{text(pin)}<small>{unitText(pin, line)}</small></>}</dd>
          <Diff diff={v?.blocked ? null : diff} wait={v?.blocked ? '修好才能比' : pending ? '計算中' : '換格子就會比較'} /></div>
        {kinds.filter((p) => p !== pin).map((p) => <div key={p}><dt>{needName(def, when, p)}</dt><dd><button title="釘選這個數字，每次改班表都比較" aria-label={`${needName(def, when, p)} ${text(p)}${unitText(p, line)}，按一下釘選`} onClick={() => { play('tap'); setPin(p); }}>{text(p)}<small>{p === 'fleet' ? ` / ${level.fleet}` : unitText(p, line)}</small></button></dd></div>)}
      </dl>}
    </footer>

    {poster && <Poster plan={plan} stamp={q?.won ? stamp(q.task.title, q.won.fleet, q.seen, '列') : undefined} onClose={() => setPoster(false)} />}
    {sheet === 'make' && <MakeTask {...{ def, at, tune }} base={base} now={when} slots={hist.map((h) => h.at(-1) ?? null)} resultOf={(id) => ready(id === 'pm' ? 'pm' : 'am')?.result ?? null} onMake={(x) => { addTask(x, true); onTask(x.id); }} onClose={() => setSheet(null)} />}
    {sheet === 'help' && q && <Help {...{ def, q }} onSee={(seen) => keepQ({ seen })} onPut={() => { answer(q.task.answer!); setSheet(null); }} onClose={() => setSheet(null)} />}
    {sheet === 'done' && q && t && ready(t.period as When) && <Solved {...{ def, q, plan }} result={ready(t.period as When)!.result} onPoster={() => { setSheet(null); setPoster(true); }} onList={onLines} onClose={() => setSheet(null)} />}
    {pop && <Popover rect={pop.rect} onClose={hide} board={pop.kind === 'menu'} label={{ menu: '選單', lines: '看哪一條線', cell: '換一格', station: '車站' }[pop.kind]}>
      {pop.kind === 'lines' && <div className="lines"><Routes def={{ ...def, routes: ROUTES }} look={{ focus: gaze, onFocus: watch, plan: runs[when], result: shown?.result, routes: ROUTES }} /><button className="txt" onClick={onLines}>{t ? '回挑戰' : '換一條路線'}</button></div>}
      {pop.kind === 'cell' && <CellMenu cells={cells} i={pop.i} best={Infinity} gaps stop={!!slots.stop} onPut={(i, k) => { put(cells.map((x, j) => (j === i ? k : x))); setPop(null); }} onShift={(a, b) => { shift(a, b); setPop(null); }} />}
      {pop.kind === 'station' && shown && f && <><StopCard i={pop.i} {...{ shape, f }} home={when === 'pm'} plan={shown.plan} result={shown.result} now={clock} />
        {!t && <><hr /><label className="row box-row"><span>這一站的人數 <Info>整天進出這一站的人一起變。</Info></span><input type="range" {...BOX.station} value={tune.stations[pop.i] ?? 1} onChange={(e) => setStation(pop.i, +e.target.value)} /><b>{times(tune.stations[pop.i] ?? 1)}</b></label></>}</>}
      {pop.kind === 'menu' && <Board onClose={hide} note={t ? undefined : '沙盒有自己的存檔，不會改到主線的班表與目標。'} groups={[
        { name: '班表', en: 'Timetable', items: [
          { icon: PICT.home, name: '回到主選單', en: 'Main Menu', act: onHome }, { icon: PICT.city, name: t ? '回挑戰' : '換一條路線', en: t ? 'Challenges' : 'Choose Line', act: onLines },
          ...(t ? [] : [{ icon: PICT.open, name: '拿主線的班表', en: 'Copy from Main', disabled: !mine, act: () => { edit(() => mine!); setNote(`主線的班表放進${SLOTS[at]}了。不要的話，按復原。`); hide(); } }, { icon: PICT.goal, name: '做成題目', en: 'Make a Challenge', disabled: !v || !!v.blocked, act: () => { hide(); setSheet('make'); } }]),
          { icon: PICT.poster, name: '停車案內圖', en: 'Stopping Guide', act: () => { setPoster(true); hide(); } },
          ...SLOTS.flatMap((s, k) => (k === at ? [] : [{ icon: PICT.save, name: `${SLOTS[at]}複製到${s}`, en: `Copy to ${'ABC'[k]}`, act: () => { copyTo(k); hide(); } }])),
          { icon: PICT.restart, name: `${SLOTS[at]}從頭開始`, en: 'Start Over', act: () => { edit((): Plan => t?.start ?? base.level.start); setNote(`${SLOTS[at]}換回開局的班表了。不要的話，按復原。`); hide(); } },
        ] },
        { name: '設定', en: 'Settings', items: [...(t ? [] : [{ icon: PICT.flow, name: '條件改回原本', en: 'Reset Conditions', disabled: !changed, act: () => { setTune(plainTune(base)); hide(); } }]), soundItem, ambientItem] },
      ]} />}
    </Popover>}
  </div>;
}
