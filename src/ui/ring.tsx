import { useRef, useState } from 'react';
import type { Figures } from '../core/ringGoals.ts';
import { onRoute, stopsAt } from '../core/route.ts';
import type { Line, Plan, Service } from '../core/types.ts';
import { AIRPORT, KINDS, NARA, OPEN, RING, SAKURAJIMA, WAKAYAMA, type Kind, type Slot } from '../data/lines/JO.ts';
import { trackDrag } from './drag.ts';
import { useLine } from './line.ts';
import { fmt } from './text.ts';

// 大阪環狀線的五格與車站說明。主線與沙盒共用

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
/** 點車站：這個小時的人數與停哪些車 */
export function StopCard({ i, shape, f, home, plan }: { i: number; /** 這個時段的路線 */ shape: Line; f: Figures; /** 晚上，人往郊外回去 */ home: boolean; plan: Plan }) {
  const def = useLine(), { line } = def, s = line.stations[i], by = plan.services.filter((v) => stopsAt(v, i, line) || (i === 0 && stopsAt(v, RING[1], line)));
  return <><h2 lang="ja">{s.name}</h2>
    <div className="row"><span>這個小時上車</span><b>{fmt(shape.od![i].reduce((a, b) => a + b, 0))} 人</b></div>
    {i === 0 && <><div className="row"><span>{home ? '要回郊外，在這裡換車' : '從郊外來，在這裡換車'}</span><b>{fmt(f.change)} 人</b></div><div className="row"><span>想繼續繞，車卻離開環</span><b>{fmt(f.thrown)} 人</b></div></>}
    <hr />{by.map((v) => <div key={v.id} className="row"><span>{v.name}</span><b>每小時 {v.departs[0].length} 班</b></div>)}
    {def.facts[s.name] && <><hr /><p>{def.facts[s.name]}</p></>}</>;
}
