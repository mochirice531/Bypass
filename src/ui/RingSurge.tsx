import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { at, crowdOf, idle, prepareRing, runRing, send, type RingBase, type RingEvent, type Sent, type Way } from '../core/ringSurge.ts';
import type { Line, Plan, Result } from '../core/types.ts';
import { NextIcon, Say, Stars } from './icons.tsx';
import { Info } from './Info.tsx';
import type { Record1 } from './Surge.tsx';
import { play } from './sound.ts';
import { fmt } from './text.ts';
import { OSAKA } from '../data/lines/JO.ts';
import { RingBound } from './ring.tsx';

// 環狀線的疏運：樂園打烊。預備車開進環，或只到分岔站就回來
export const PACE = 40; // 【疏運時的播放倍率】現實 1 秒等於遊戲 40 秒
const LOOK = 200; // 【每幾毫秒更新一次人數】
const near10 = (v: number) => fmt(Math.round(v / 10) * 10), min = (s: number) => Math.max(0, Math.round(s / 60));
export const clockOf = (e: Pick<RingEvent, 'hour'>, t: number) => `${e.hour}:${String(Math.floor(t / 60)).padStart(2, '0')}`;

export interface RingShow { base: RingBase; phase: 'plan' | 'run' | 'done'; sent: Sent[]; t: number; run: ReturnType<typeof runRing>; clock: MutableRefObject<number>; playing: boolean; /** 加上派出去的車，給路線圖畫 */ plan: Plan; result: Result }
export function useRingSurge(onClear: (e: RingEvent, r: Record1) => void) {
  const [base, setBase] = useState<{ b: RingBase; result: Result } | null>(null), [phase, setPhase] = useState<RingShow['phase']>('plan'), [sent, setSent] = useState<Sent[]>([]), [t, setT] = useState(0), [playing, setPlaying] = useState(false), clock = useRef(0), told = useRef(onClear); told.current = onClear;
  const run = useMemo(() => base && runRing(base.b, sent), [base, sent]), end = run ? (run.fail ? run.fail.t : run.clear! + 30) : 0;
  useEffect(() => { if (phase !== 'run' || !run || !base) return; const id = setInterval(() => { if (clock.current < end) { setT(clock.current); return; } clock.current = end; setT(end); setPhase('done'); setPlaying(false); if (run.fail) play('alarm'); else { play('goal'); told.current(base.b.event, { grade: run.grade, used: run.used }); } }, LOOK); return () => clearInterval(id); }, [phase, run, end, base]);
  const reset = () => { clock.current = 0; setT(0); setSent([]); setPhase('plan'); setPlaying(false); };
  const map = useMemo(() => base && { plan: { ...base.b.plan, services: [...base.b.plan.services, base.b.services.in, base.b.services.back] }, result: { ...base.result, ring: undefined, /* 不寫被甩出去幾人，免得和月台人數混在一起 */ trains: [...base.b.trains, ...sent.flatMap((s) => s.trains)] } }, [base, sent]);
  return {
    show: base && run && map ? { base: base.b, phase, sent, t, run, clock, playing, ...map } satisfies RingShow : null,
    open: (line: Line, e: RingEvent, plan: Plan, r: Result, fleet: number) => { reset(); setBase({ b: prepareRing(line, e, plan, r, fleet), result: r }); play('tap'); },
    begin: () => { play('train'); setPhase('run'); setPlaying(true); }, toggle: () => setPlaying((v) => !v), again: () => { play('tap'); reset(); }, close: () => { reset(); setBase(null); },
    dispatch: (way: Way) => { if (!base || phase !== 'run') return; const x = send(base.b, sent, { t: clock.current, way }); if (x) { play('more'); setSent([...sent, x]); } else play('tap'); },
  };
}
export type RingActs = Omit<ReturnType<typeof useRingSurge>, 'show'>;

/** 月台上幾個人、離上限多遠 */
function Gauge({ name, v, cap }: { name: string; v: number; cap: number }) {
  const over = v > cap;
  return <div className={`gauge5 ${over ? 'over' : ''}`}><span>{name}</span><b>{near10(v)}<small> / {fmt(cap)} 人</small></b><i aria-hidden="true"><em style={{ width: `${Math.min(100, (v / cap) * 100)}%` }} /></i></div>;
}
export function RingPanel({ show, acts }: { show: RingShow; acts: RingActs }) {
  const { base: b, phase, sent, t, run } = show, e = b.event, name = (i: number) => b.line.stations[i].name, free = idle(b, sent, t), beat = Math.floor(t / 30);
  /** 現在按下去，各要多久才到樂園站 */
  const next = useMemo(() => ({ in: send(b, sent, { t: beat * 30, way: 'in' }), back: send(b, sent, { t: beat * 30, way: 'back' }) }), [b, sent, beat]);
  const Go = ({ way, title, more }: { way: Way; title: string; more: string }) => { const x = next[way], off = phase !== 'run' || !x; return <button className="go5" disabled={off} onClick={() => acts.dispatch(way)}><b>{title}</b><small>{more}</small><span>{!free ? '沒有車了' : x ? `${min(x.call - t)} 分後到${way === 'back' ? `，${min(x.again! - t)} 分後能再派` : ''}` : '前後都有車，現在開不進去'}</span></button>; };
  return <div className="closing">
    <div className="gauges"><Gauge name={name(e.from)} v={at(run.gate, t)} cap={e.limit} /><Gauge name={`${name(e.fork)}，等著換車`} v={at(run.hub, t)} cap={e.hub} /></div>
    <Go way="in" title="開進環" more={`往${name(OSAKA)}的人不必換車。這次不會再回來`} /><Go way="back" title={`只到${name(e.fork)}`} more="掉頭回來再載。所有人都要換車" />
    <div className="yard5"><h3>預備車</h3><ul>{Array.from({ length: b.reserve }, (_, k) => k < free ? <li key={k} className="on">待命</li> : (() => { const out = sent.filter((s) => s.again === null || s.again > t)[k - free]; return <li key={k}>{!out ? '' : out.again === null ? '在環上' : `${min(out.again - t)} 分後回來`}</li>; })())}</ul></div>
  </div>;
}
export function RingStatus({ show, acts, got }: { show: RingShow; acts: RingActs; got?: Record1 }) {
  const { base: b, phase, t, run, sent } = show, e = b.event, name = (i: number) => b.line.stations[i].name;
  useEffect(() => { if (phase === 'done') return; const key = (k: KeyboardEvent) => { if (k.key !== ' ' || k.repeat || (k.target as Element).closest?.('button,select,input,[role=button]')) return; k.preventDefault(); if (phase === 'plan') acts.begin(); else acts.toggle(); }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); });
  if (phase === 'done') return <div className={`status win ${run.fail ? 'fail' : ''}`} role="status">
    <strong>{run.fail ? '沒能載完' : <>大家都回家了 <Stars n={run.grade} /></>}</strong>
    <span><span>{run.fail ? run.fail.kind === 'platform' ? `${clockOf(e, run.fail.t)}，${name(run.fail.i)}的月台擠了 ${near10(run.fail.people)} 人，超過上限太久。` : `到了 ${clockOf(e, e.end)}，還有 ${near10(run.fail.people)} 人沒上車。` : `${clockOf(e, run.clear!)} 載完，同時最多出動 ${run.used} 列。`}</span>
      <span><b>{run.fail ? !sent.length ? '平常的班次載不完，要派預備車。' : run.fail.i === e.fork ? '換車的人太多。派一列開進環裡，那些人就不必下車。' : sent.every((s) => s.way === 'in') ? '開進環的車不會回來。人潮有兩波，要留車，或派會回來的。' : '早一點派，車到的時候人才剛擠滿。' : run.grade < 3 ? `同時在外面的車不超過 ${e.best} 列，就有 3 顆星。` : '派幾列、派去哪裡，都剛剛好。'}</b></span></span>
    {run.fail ? <><button className="txt" onClick={acts.close}>回平常班表</button><button className="txt pulse fwd" onClick={acts.again}>調整後再試<NextIcon /></button></>
      : <><button className="txt" onClick={acts.again}>再試一次</button><button className="txt on fwd" onClick={acts.close}>回平常班表<NextIcon /></button></>}</div>;
  const soon = e.waves.find((w) => w.from > t), hub = at(run.hub, t) > e.hub, gate = at(run.gate, t) > e.limit;
  const text = phase === 'plan' ? e.story : gate ? `${name(e.from)}的月台超過上限了，快派車。` : hub ? `${name(e.fork)}擠滿等著換車的人，再送人過去會更擠。` : soon ? `${clockOf(e, soon.from)} ${soon === e.waves[0] ? '開始有人走出來。先派一列過去等。' : '還有第二波，記得留車。'}` : '最後一波了，把人都送走。';
  return <div className="status" role="status"><span><Say text={text} /></span>{got && phase === 'plan' && <Stars n={got.grade} />}{phase === 'plan' ? <><button className="txt" onClick={acts.close}>先不要</button><button className="txt fwd pulse" disabled={b.reserve < 1} onClick={acts.begin}>開始<NextIcon /></button></> : <><button className="txt" onClick={acts.again}>重來</button></>}</div>;
}
export function RingFoot({ show, onSlot }: { show: RingShow; onSlot: (el: HTMLElement | null) => void }) {
  const { base: b, t } = show, e = b.event;
  return <footer>
    <RingBound diagram={false} dir={1} onFlip={() => {}} onSlot={onSlot} />
    <div className="closing-name"><b>{e.name}</b><span>{fmt(crowdOf(e))} 人　{clockOf(e, 0)} 到 {clockOf(e, e.end)} <Info>人數、時間、車站的上限與預備車的數量都是假設值。{e.tip}</Info></span></div>
    <dl style={{ marginLeft: 'auto' }}><div className="big"><dt>時間</dt><dd>{clockOf(e, t)}</dd></div><div className="big"><dt>預備車</dt><dd className={b.reserve ? '' : 'over'}>{idle(b, show.sent, t)}<small> / {b.reserve} 列</small></dd></div></dl>
  </footer>;
}
