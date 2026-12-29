import { useEffect, useMemo, useRef, type PointerEvent } from 'react';
import type { Result } from '../core/types.ts';
import { runsOf, upOf, type Draft } from '../data/own.ts';
import { calm } from './clock.ts';
import { trainPos } from './LineView.tsx';

const LEAST = 34, ROW = 118, TOP = 112, LEFT = 46, RIGHT = 96; // 【工坊的路線圖】兩站最少幾 px、支線的列距、上方留給站名、左右留白
const FAST = 45; // 【工坊裡列車跑幾倍速】
export interface Place { x: number; y: number }
/** 主線一列，支線各一列，依距離拉開；太近的站留最小距離 */
export function placesOf(d: Pick<Draft, 'stops' | 'branches'>, width: number) {
  const runs = runsOf(d), km: number[] = []; d.stops.forEach((s, i) => { km[i] = i ? km[upOf(d, i)] + s.gap : 0; });
  const scale = Math.max(8, (width - LEFT - RIGHT) / Math.max(...km)), at: Place[] = [];
  runs.forEach((r, k) => { for (let i = r.a; i <= r.z; i++) at[i] = { x: i ? at[upOf(d, i)].x + Math.max(LEAST, d.stops[i].gap * scale) : LEFT, y: TOP + k * ROW }; });
  return { at, scale, runs, w: Math.max(...at.map((p) => p.x)) + RIGHT, h: TOP + (runs.length - 1) * ROW + 82 };
}
/** 支線先往下，再往右 */
const pathTo = (a: Place, b: Place) => (a.y === b.y ? `M${a.x} ${a.y}H${b.x}` : `M${a.x} ${a.y}V${b.y - 12}Q${a.x} ${b.y} ${a.x + 12} ${b.y}H${b.x}`);
/** 走到 a、b 之間的 f 處 */
const between = (a: Place, b: Place, f: number): Place => { const v = Math.abs(b.y - a.y), h = b.x - a.x, s = f * (v + h); return s < v ? { x: a.x, y: a.y + s * Math.sign(b.y - a.y) } : { x: a.x + s - v, y: b.y }; };

/** 範本的小圖 */
export function MiniMap({ d }: { d: Omit<Draft, 'id'> }) {
  const p = placesOf(d, 640);
  return <svg viewBox={`20 ${TOP - 34} ${p.w - 80} ${p.h - TOP + 4}`} preserveAspectRatio="xMinYMid meet" aria-hidden="true">{d.stops.map((_, i) => i > 0 && <path key={i} d={pathTo(p.at[upOf(d, i)], p.at[i])} fill="none" stroke={d.color} strokeWidth={13} />)}{p.at.map((q, i) => <circle key={i} cx={q.x} cy={q.y} r={6 + d.stops[i].size * 4.500} fill="#fff" stroke="#111" strokeWidth={4} />)}</svg>;
}

/** 可以編輯的路線圖：拖車站改距離，按「＋」加站。列車照開局班表在跑 */
export function ShopMap({ d, width, picked, result, crowd, onPick, onMove, onAdd, onRemove }: { d: Draft; width: number; picked: number; result: Result | null; crowd: { section: number; value: number } | null; onPick: (i: number) => void; /** 從 from 這一份移動 i 站 km 公里；done 是放開了 */ onMove: (from: Draft, i: number, km: number) => void; onAdd: (i: number) => void; onRemove: (i: number) => void }) {
  const p = useMemo(() => placesOf(d, width), [d, width]), hold = useRef<{ from: Draft; i: number; x: number; scale: number } | null>(null), cars = useRef<SVGGElement>(null), geo = useRef({ p, d });
  geo.current = { p, d };
  useEffect(() => {
    const g = cars.current!, trains = result?.trains ?? [];
    g.replaceChildren(...trains.map((t) => { const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); for (const [k, v] of Object.entries({ width: 18, height: 8, rx: 2.5, fill: '#111', stroke: '#fff', 'stroke-width': 1.5 })) r.setAttribute(k, String(v)); r.dataset.dir = String(t.dir); return r; }));
    let id = 0; const t0 = performance.now(), draw = () => {
      const { p, d } = geo.current, t = calm ? 900 : ((performance.now() - t0) / 1000) * FAST;
      trains.forEach((tr, k) => {
        const el = g.children[k] as SVGRectElement, v = trainPos(tr, t % 3600), hi = v === null ? 0 : Math.ceil(v), b = p.at[hi], a = v === null ? undefined : p.at[Number.isInteger(v) ? hi : upOf(d, hi)];
        if (v === null || !a || !b) { el.setAttribute('visibility', 'hidden'); return; }
        const q = Number.isInteger(v) ? b : between(a, b, v - Math.floor(v)); el.setAttribute('visibility', 'visible'); el.setAttribute('x', String(q.x - 9)); el.setAttribute('y', String(q.y - 4 + (tr.dir > 0 ? 13 : -13)));
      });
      if (!calm) id = requestAnimationFrame(draw);
    };
    draw(); return () => cancelAnimationFrame(id);
  }, [result]);
  const down = (e: PointerEvent, i: number) => { onPick(i); if (!i || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); hold.current = { from: d, i, x: e.clientX, scale: p.scale }; };
  const drag = (e: PointerEvent) => { const h = hold.current; if (h) { const dx = e.clientX - h.x; if (Math.abs(dx) > 3) onMove(h.from, h.i, dx / h.scale); } };
  const c = crowd && p.at[crowd.section + 1] && between(p.at[upOf(d, crowd.section + 1)], p.at[crowd.section + 1], .5);
  return <svg width={Math.max(p.w, width)} height={p.h} role="group" aria-label="路線圖：拖車站改距離">
    {d.stops.map((s, i) => { if (!i) return null; const a = p.at[upOf(d, i)], b = p.at[i], m = between(a, b, .5); return <g key={i}><path d={pathTo(a, b)} fill="none" stroke={d.color} strokeWidth={9} /><text x={m.x} y={m.y + 42} textAnchor="middle" fontSize={12} fill="#5C5C5C">{s.gap}</text></g>; })}
    <text x={LEFT - 10} y={TOP + 42} textAnchor="end" fontSize={12} fill="#5C5C5C">公里</text>
    <g ref={cars} aria-hidden="true" />
    {c && <g aria-hidden="true"><rect x={c.x - 27} y={c.y + 49} width={54} height={22} rx={4} fill="#111" /><text x={c.x} y={c.y + 65} textAnchor="middle" fontSize={14} fontWeight={800} fill="#fff">{crowd!.value}%</text></g>}
    {p.runs.map((r) => Array.from({ length: r.z - r.a + 1 }, (_, k) => r.a + k).map((i) => { const last = i === r.z, a = p.at[i], b = last ? { x: a.x + 44, y: a.y } : between(a, p.at[i + 1], .5), t = last ? `在${d.stops[i].name}後面加一站` : `在${d.stops[i].name}和${d.stops[i + 1].name}中間加一站`;
      return <g key={i} className="plus" role="button" tabIndex={0} aria-label={t} transform={`translate(${b.x} ${b.y})`} onClick={() => onAdd(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAdd(i); } }}><title>{t}</title><circle r={9} /><path d="M-4.500 0H4.500M0 -4.500V4.500" /></g>; }))}
    {d.stops.map((s, i) => { const { x, y } = p.at[i], on = i === picked, r = 8 + s.size * 2.5;
      return <g key={i} className={`stop ${i ? '' : 'first'}`} role="button" tabIndex={0} aria-pressed={on} aria-label={`${s.name}。左右方向鍵改距離，Delete 拿掉`} transform={`translate(${x} ${y})`} onPointerDown={(e) => down(e, i)} onPointerMove={drag} onPointerUp={() => { hold.current = null; }} onPointerCancel={() => { hold.current = null; }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(i); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onPick(i); onMove(d, i, e.key === 'ArrowLeft' ? -.1 : .1); } else if (e.key === 'Delete') onRemove(i); }}>
        <title>{i ? '拖曳改距離' : s.name}</title><circle r={20} fill="transparent" />{on && <circle r={r + 6} fill="none" stroke="#111" strokeWidth={3} />}<circle r={r} fill={s.kind === 'work' ? '#111' : s.kind === 'both' ? '#A9A49B' : '#fff'} stroke="#111" strokeWidth={3} />
        {d.fast.includes(i) && <circle r={3.5} fill="#D4351C" />}<text transform={`translate(4 ${-r - 9}) rotate(-45)`} fontSize={15} fontWeight={on ? 800 : 600} fill="#111">{s.name}</text></g>; })}
  </svg>;
}
