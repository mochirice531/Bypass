import { useEffect, useRef, useState } from 'react';
import type { Figures } from '../core/ringGoals.ts';
import { circles } from '../core/ring.ts';
import { onRoute, parentOf, stopsAt } from '../core/route.ts';
import type { Dir, Line, Plan, Result, Service } from '../core/types.ts';
import { AIRPORT, KINDS, NARA, OPEN, RING, SAKURAJIMA, WAKAYAMA, type Kind, type Slot } from '../data/lines/JO.ts';
import { trackDrag } from './drag.ts';
import { useLine } from './line.ts';
import { Bound } from './desk.tsx';
import { ARMS, dueAt, lapOf } from './ringShape.ts';
import { fmt } from './text.ts';

// 大阪環狀線的五格與車站說明。主線與沙盒共用

/** 支線：站號的字母、顏色、站名牌上的字色與路線名稱。顏色和開去那裡的車相同 */
export const ARM: Record<string, { color: string; ink: string; name?: string }> = { R: { color: KINDS.W.color, ink: '#111', name: '阪和線' }, S: { color: KINDS.A.color, ink: '#111' }, Q: { color: KINDS.N.color, ink: '#fff', name: '大和路線' }, P: { color: KINDS.S.color, ink: '#fff', name: 'ゆめ咲線' } };
const BEAT = 500; // 【字卡上的班車多久更新一次】毫秒
const HOLD = 6; // 【按住移動幾像素算拖動】
const ENDS: [Kind, number, string][] = [['A', AIRPORT, '天王寺'], ['W', WAKAYAMA, '天王寺'], ['N', NARA, '天王寺'], ['S', SAKURAJIMA, '西九条']];
const WHAT: Record<Kind, string> = { L: '不離開，一圈又一圈', S: '從天王寺繞到西九条，再開去桜島', A: '繞一圈後，從天王寺開去機場', W: '繞一圈後，從天王寺開去和歌山', N: '繞一圈後，從天王寺開去奈良' };
const every = (n: number) => { const v = 60 / n; return `${Number.isInteger(v) ? '' : '約 '}${Math.round(v)} 分一班`; };
/** 第幾級 */
export const nth = (n: number) => '零一二三四五'[n];
/** 整數寫千分位，小數寫一位 */
export const fmt1 = (v: number) => (Number.isInteger(v) ? fmt(v) : v.toFixed(1));
/** 路線圖上，這種車繞到哪裡 */
export const tipOf = (s: Service) => (s.from !== 0 ? '' : s.to === RING[1] ? '，一直繞' : `，到${s.to === SAKURAJIMA ? '西九条' : '天王寺'}就離開環`);

/** 五格。點一格換車，拖動換順序 */
export function Cells({ cells, gaze, open, hint, onOpen, onShift, onHide }: { cells: Slot[]; /** 只看哪一條線 */ gaze: number | null; /** 正在換哪一格 */ open: number | null; /** 第五格閃一下，教第一步 */ hint?: boolean; onOpen: (i: number, el: Element) => void; onShift: (from: number, to: number) => void; onHide: () => void }) {
  const { line } = useLine(), [held, setHeld] = useState<{ i: number; dx: number; to: number } | null>(null), list = useRef<HTMLOListElement>(null), dragged = useRef(false);
  /** 沒有移動就當成點選 */
  const grab = (e: React.PointerEvent, i: number) => {
    if (e.button) return;
    dragged.current = false;
    const x0 = e.clientX, id = e.pointerId, spots = [...list.current!.children].map((c) => { const b = c.getBoundingClientRect(); return b.left + b.width / 2; });
    let to = i;
    trackDrag((v) => { const dx = v.clientX - x0; if (!dragged.current && Math.abs(dx) < HOLD) return; dragged.current = true; onHide(); const at = spots[i] + dx; to = spots.reduce((m, x, k) => (Math.abs(x - at) < Math.abs(spots[m] - at) ? k : m), i); setHeld({ i, dx, to }); }, (v) => { setHeld(null); if (v.type === 'pointerup' && dragged.current && to !== i) onShift(i, to); }, id);
  };
  /** 別的格子讓出位置 */
  const slide = (i: number) => { if (!held) return undefined; if (i === held.i) return `translateX(${held.dx}px)`; const s = held.to > held.i && i > held.i && i <= held.to ? -1 : held.to < held.i && i < held.i && i >= held.to ? 1 : 0; return s ? `translateX(calc(${s * 100}% + ${s * 6}px))` : undefined; };
  return <ol ref={list} data-hint="cells5">{cells.map((k, i) => <li key={i}><button data-pop data-hint={`cell5-${i}`} className={`cell5 ${k === 'X' ? 'gap' : ''} ${gaze !== null && (k === 'X' || !onRoute(line, KINDS[k], gaze)) ? 'pale' : ''} ${held?.i === i ? 'held' : ''} ${hint && i === 4 ? 'hint5' : ''}`} style={{ '--c': k === 'X' ? '#fff' : KINDS[k].color, transform: slide(i), transition: held && held.i !== i ? 'transform .15s' : undefined } as React.CSSProperties} aria-label={`第${i + 1}格，${k === 'X' ? '空著' : `${KINDS[k].name}，${KINDS[k].end}`}`} aria-expanded={open === i} onPointerDown={(e) => grab(e, i)} onClick={(e) => { if (dragged.current) { dragged.current = false; return; } onOpen(i, e.currentTarget); }}><b>{k === 'X' ? '空著' : KINDS[k].name}</b><small>{k === 'X' ? '不開車' : KINDS[k].end}</small><span className="no">{i + 1}</span></button></li>)}</ol>;
}
/** 換一格要開哪種車。best：主線達成幾級，沙盒給 Infinity */
export const CellMenu = ({ cells, i, best, gaps, stop, onPut, onShift }: { cells: Slot[]; i: number; best: number; /** 能不能空著 */ gaps: boolean; stop: boolean; onPut: (i: number, k: Slot) => void; onShift: (from: number, to: number) => void }) => <><h2>第 {i + 1} 格要開哪種車</h2>
  <div className="kinds">{OPEN.map(([k, at]) => { const lock = best < at; return <button key={k} className="opt" style={{ '--c': KINDS[k].color } as React.CSSProperties} disabled={lock} aria-pressed={cells[i] === k} onClick={() => onPut(i, k)}><i /><b>{KINDS[k].name}</b><small>{lock ? `達成第${nth(at)}級後開放` : WHAT[k]}{!lock && KINDS[k].skip.length > 0 && !stop && '。不停野田、芦原橋、今宮'}</small></button>; })}
    {gaps && <button className="opt" style={{ '--c': '#C9CED3' } as React.CSSProperties} disabled={cells[i] !== 'X' && cells.filter((x) => x !== 'X').length < 2} aria-pressed={cells[i] === 'X'} onClick={() => onPut(i, 'X')}><i /><b>空著</b><small>這一格不開車，省下列車</small></button>}</div>
  <div className="moves"><button className="txt quiet" disabled={!i} onClick={() => onShift(i, i - 1)}>往前移一格</button><button className="txt quiet" disabled={i > 3} onClick={() => onShift(i, i + 1)}>往後移一格</button></div></>;
/** 四個郊外的端點，有沒有車從環上直達 */
export const Ends = ({ plan }: { plan: Plan }) => <div className="away"><h3>從環上直達郊外</h3>{ENDS.map(([k, to, hub]) => {
  const runs = plan.services.filter((s) => s.to === to), n = runs.filter((s) => s.from === 0).reduce((a, s) => a + s.departs[0].length, 0), all = runs.reduce((a, s) => a + s.departs[0].length, 0);
  return <div key={k} className={n ? 'on' : ''} style={{ '--c': KINDS[k].color } as React.CSSProperties}><i /><b>{KINDS[k].name}</b><strong>{n ? '直達' : '要換車'}</strong><span>{n ? every(n) : `在${hub}換，${every(all)}`}</span></div>;
})}</div>;
/** 頁尾左側：看環的時候是小圓環與箭頭（由 RingView 畫進來），看運行圖時切換內圈與外圈 */
export const RingBound = ({ diagram, dir, onFlip, onSlot }: { diagram: boolean; dir: Dir; onFlip: () => void; onSlot: (el: HTMLElement | null) => void }) => (diagram ? <Bound dir={dir} onFlip={onFlip} /> : <div ref={onSlot} className="turn5" role="group" aria-label="轉動環" />);
/** 接下來的班車，兩個方向各一班；時刻以路線圖上的時間計算 */
function Due({ i, line, plan, result, now, ways }: { i: number; line: Line; plan: Plan; result: Pick<Result, 'trains'>; now: { current: number }; ways: [string, string] }) {
  const [, beat] = useState(0);
  useEffect(() => { const id = setInterval(() => beat((n) => n + 1), BEAT); return () => clearInterval(id); }, []);
  return <div className="led" aria-label="接下來的班車">{([1, -1] as Dir[]).map((dir, k) => { const x = dueAt(line, result, dir, i, now.current); return <div key={dir}>{x ? <><i style={{ background: plan.services[result.trains[x.k].service].color }} /><span>{circles(line, result.trains[x.k]) ? '一直繞' : `往${line.stations[x.to].name}`}<small>{ways[k]}</small></span><b>{x.wait < 30 ? '進站' : `${Math.ceil(x.wait / 60)} 分`}</b></> : <span>{ways[k]}：終點站</span>}</div>; })}</div>;
}
/** 點車站：仿月台站名牌，橫帶是這一站所屬路線的顏色；下面是接下來的車、這個小時的人數與停哪些車 */
export function StopCard({ i, shape, f, home, plan, result, now }: { result: Pick<Result, 'trains'>; /** 路線圖上的時刻 */ now: { current: number }; i: number; /** 這個時段的路線 */ shape: Line; f: Figures; /** 晚上，人往郊外回去 */ home: boolean; plan: Plan }) {
  const def = useLine(), { line, kana } = def, lap = lapOf(line), s = line.stations[i], arm = i < lap ? null : ARM[s.code[0]], by = plan.services.filter((v) => stopsAt(v, i, line) || (i === 0 && stopsAt(v, RING[1], line)));
  // 左右和路線圖相同：環是外圈在左、內圈在右；支線看它往哪一邊伸
  const all = line.stations.map((_, k) => k), sides: [string, number[]][] = arm ? [['往環上', [parentOf(line, i)]], ['往郊外', all.filter((k) => k > lap && parentOf(line, k) === i)]] : [['外圈', [(i || lap) - 1]], ['內圈', [i + 1]]], ways: [string, string] = arm ? ['往郊外', '往環上'] : ['內圈', '外圈'];
  if (arm && ARMS.wide[i][0] < 0) sides.reverse();
  const side = ([way, l]: [string, number[]]) => <div>{l.length ? <><small>{way}</small><b lang="ja">{l.map((v) => line.stations[v].name).join('・')}</b>{l.length < 2 && <small>{line.stations[l[0]].en}</small>}</> : <small>終點站</small>}</div>;
  return <div className="plate" style={arm ? { '--line': arm.color, '--on-line': arm.ink } as React.CSSProperties : undefined}>
    <div className="plate-name"><h2 lang="ja" className={s.name.length > 5 ? 'long' : ''}>{kana?.[s.name] && <small>{kana[s.name]}</small>}{s.name}<small>{s.en}</small></h2></div>
    <div className="plate-way">{side(sides[0])}<svg viewBox="0 0 60 16" aria-hidden="true"><path d={sides.every(([, l]) => l.length) ? 'M4 8H56M11 1L4 8l7 7M49 1l7 7l-7 7' : sides[0][1].length ? 'M58 8H4M11 1L4 8l7 7' : 'M2 8H56M49 1l7 7l-7 7'} /></svg>{side(sides[1])}</div>
    <Due {...{ i, line, plan, result, now, ways }} />
    <div className="row"><span>這個小時上車</span><b>{fmt(shape.od![i].reduce((a, b) => a + b, 0))} 人</b></div>
    {i === 0 && <><div className="row"><span>{home ? '要回郊外，在這裡換車' : '從郊外來，在這裡換車'}</span><b>{fmt(f.change)} 人</b></div><div className="row"><span>想繼續繞，車卻離開環</span><b>{fmt(f.thrown)} 人</b></div></>}
    <hr />{by.map((v) => <div key={v.id} className="row"><span>{v.name}</span><b>每小時 {v.departs[0].length} 班</b></div>)}
    {def.facts[s.name] && <p className="fact">{def.facts[s.name]}</p>}</div>;
}
