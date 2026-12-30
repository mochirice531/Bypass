import { useEffect, useMemo, useRef } from 'react';
import { systemFor } from '../data/systems.ts';
import { NETWORK, parentOf, pointAt, type LineId, type NetLine } from '../data/network.ts';
import { calm } from './clock.ts';
import { LINE_INFO, PACK } from './NetMap.tsx';
import { LINES } from '../data/lines/index.ts';

const GAP = 150; // 【同方向的兩班車相隔多遠】路網圖的單位
const SPEED = 26; // 【列車移動的速度】每秒幾個單位

/** 從起站到每個終點各一條路徑，由區間組成 */
export function pathsOf(l: NetLine): number[][] {
  const has = new Set(l.stations.map((_, i) => parentOf(l, i)));
  return l.stations.flatMap((_, i) => { if (has.has(i)) return []; const out: number[] = []; for (let v = i; v > 0; v = parentOf(l, v)) out.push(v - 1); return [out.reverse()]; });
}
const lengthOf = (l: NetLine, k: number) => { const a = l.stations[parentOf(l, k + 1)], b = l.stations[k + 1], p: [number, number][] = [[a.x, a.y], ...(l.bends[k] ?? []), [b.x, b.y]]; return p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0); };

/** 路網圖上慢慢移動的列車。只是讓城市動起來，不是真正的班表 */
export function NetTrains({ lines }: { lines: LineId[] }) {
  const box = useRef<SVGGElement>(null), key = lines.join();
  const cars = useMemo(() => lines.flatMap((id) => pathsOf(NETWORK[id]).flatMap((path) => {
    const l = NETWORK[id], long = path.map((k) => lengthOf(l, k)), total = long.reduce((a, b) => a + b, 0), n = Math.max(1, Math.round(total / GAP));
    /** 共用軌道的線：走在自己的顏色上 */ const routes = LINES[id]?.routes, own = routes?.findIndex((r) => r.end === path.at(-1)! + 1) ?? -1, color = own < 0 ? LINE_INFO[id].color : routes![own].color, off = own < 0 ? null : (own - (routes!.length - 1) / 2) * PACK.apart;
    return [1, -1].flatMap((dir) => Array.from({ length: n }, (_, k) => ({ color, off, l, path, long, total, dir, side: systemFor(id).theme.keep === 'left' ? -dir : dir, at: ((k + (dir > 0 ? 0.25 : 0.7)) / n) * total })));
  })), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const g = box.current!, t0 = performance.now();
    let id = 0, last = -1e9;
    const draw = (now: number) => {
      if (!calm) id = requestAnimationFrame(draw);
      if (now - last < 30) return;
      last = now;
      cars.forEach((c, k) => {
        let d = (((c.at + ((now - t0) / 1000) * SPEED) % c.total) + c.total) % c.total;
        if (c.dir < 0) d = c.total - d;
        let s = 0;
        while (s < c.path.length - 1 && d > c.long[s]) d -= c.long[s++];
        const p = pointAt(c.l, c.path[s], Math.min(1, d / c.long[s])), a = ((p.angle + 90) * Math.PI) / 180;
        // 兩個方向靠各自的一側，不疊在一起
        const o = c.off ?? 4.5 * c.side;
        g.children[k].setAttribute('transform', `translate(${(p.x + Math.cos(a) * o).toFixed(1)},${(p.y + Math.sin(a) * o).toFixed(1)}) rotate(${p.angle.toFixed(0)})`);
      });
    };
    draw(t0);
    return () => cancelAnimationFrame(id);
  }, [cars]);
  return <g ref={box} className="net-cars" aria-hidden="true">{cars.map((c, k) => <rect key={k} x={-7} y={-3.5} width={14} height={7} rx={2.5} fill="#fff" stroke={c.color} strokeWidth={2} />)}</g>;
}
