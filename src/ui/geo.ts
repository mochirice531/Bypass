import { parentOf, sectionPath, type NetLine } from '../data/network.ts';

const ROUND = 12; // 【轉彎從轉折點前多遠開始】路網圖的單位

// ───── 幾何：沿著路線走多遠（s）、離路線多遠（o），換算成座標 ─────

/** 路線上的一點。往旁邊移 o 就是加上 o 倍的 (nx,ny)；o 為正是行進方向的右側（畫面 y 向下） */
export interface Vertex {
  x: number; y: number; s: number; nx: number; ny: number;
  /** 圓弧上的點：往內側移超過半徑時，全部收到尖角上，線才不會自己打結 */
  arc?: { side: 1 | -1; r: number; qx: number; qy: number; mx: number; my: number };
}
export interface Spot { run: number; s: number }
/** runs 是連續的線段，支線自成一段；secs 是各區間，at 是各站的位置 */
export interface Geo { runs: Vertex[][]; secs: { run: number; a: number; z: number }[]; at: Spot[] }

/** 前 count 個車站的路線形狀 */
export function geoOf(l: NetLine, count = l.stations.length): Geo {
  type P = { x: number; y: number; /** 停在這一點的車站 */ st?: number };
  const lists: P[][] = [];
  for (let k = 0; k < count - 1; k++) {
    const p: P[] = sectionPath(l, k).map(([x, y]) => ({ x, y }));
    p[p.length - 1].st = k + 1;
    if (k && parentOf(l, k + 1) === k) lists[lists.length - 1].push(...p.slice(1));
    else { if (!k) p[0].st = 0; else p[0].st = -1; lists.push(p); }
  }
  const geo: Geo = { runs: [], secs: [], at: [] };
  lists.forEach((p, run) => {
    const d = p.slice(1).map((q, i) => { const len = Math.hypot(q.x - p[i].x, q.y - p[i].y); return { x: (q.x - p[i].x) / len, y: (q.y - p[i].y) / len, len }; });
    const bend = (i: number) => i > 0 && i < d.length && p[i].st === undefined && Math.abs(d[i - 1].x * d[i].y - d[i - 1].y * d[i].x) > 1e-6;
    const out: Vertex[] = [];
    let s = 0, from = 0;
    p.forEach((q, i) => {
      const a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i)], dot = a.x * b.x + a.y * b.y;
      const mx = (-a.y - b.y) / (1 + dot), my = (a.x + b.x) / (1 + dot); // 斜接
      if (i) s += d[i - 1].len;
      if (bend(i)) {
        const room = (j: number, len: number) => len * (bend(j) ? 0.5 : 0.9), t = Math.min(ROUND, room(i - 1, a.len), room(i + 1, b.len));
        const side = a.x * b.y - a.y * b.x > 0 ? 1 : -1, turn = Math.acos(Math.min(1, Math.max(-1, dot))), r = t / Math.tan(turn / 2);
        const cx = q.x - a.x * t - a.y * side * r, cy = q.y - a.y * t + a.x * side * r;
        for (let m = 0; m <= 6; m++) {
          const f = (turn * m) / 6, tx = a.x * Math.cos(f) - a.y * side * Math.sin(f), ty = a.y * Math.cos(f) + a.x * side * Math.sin(f);
          out.push({ x: cx + ty * side * r, y: cy - tx * side * r, s: s - t + r * f, nx: -ty, ny: tx, arc: { side, r, qx: q.x, qy: q.y, mx, my } });
        }
        s += r * turn - 2 * t; // 走圓弧比走尖角短
      } else out.push({ x: q.x, y: q.y, s, nx: mx, ny: my });
      if (q.st === undefined) return;
      if (q.st >= 0) geo.at[q.st] = { run, s };
      if (q.st > 0) geo.secs[q.st - 1] = { run, a: from, z: s };
      from = s;
    });
    geo.runs.push(out);
  });
  return geo;
}
const move = (v: Vertex, o: number) => v.arc && o * v.arc.side > v.arc.r ? { x: v.arc.qx + o * v.arc.mx, y: v.arc.qy + o * v.arc.my } : { x: v.x + o * v.nx, y: v.y + o * v.ny };
/** 沿著路線走 s、往旁邊移 o 的座標；超出兩端就照端點的方向延伸 */
export function pointOf(run: Vertex[], s: number, o = 0) {
  let i = 1;
  while (i < run.length - 1 && run[i].s < s) i++;
  const a = run[i - 1], b = run[i], f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0, p = move(a, o), q = move(b, o);
  if (f < 0 || f > 1) { // 延伸段不受內側縮短的影響
    const e = f < 0 ? a : b, w = f < 0 ? p : q, len = b.s - a.s, over = s - e.s;
    return { x: w.x + ((b.x - a.x) / len) * over, y: w.y + ((b.y - a.y) / len) * over };
  }
  return { x: p.x + f * (q.x - p.x), y: p.y + f * (q.y - p.y) };
}
/** 車站（整數）或兩站之間（小數）在路線上的哪裡；第 i 與 i+1 之間是區間 i */
export function spotAt(g: Geo, p: number): Spot {
  const k = Math.floor(p), f = p - k;
  if (f < 1e-9 || k >= g.secs.length) return g.at[Math.max(0, Math.min(g.at.length - 1, k))];
  const c = g.secs[Math.max(0, k)];
  return { run: c.run, s: c.a + (p < 0 ? 0 : f) * (c.z - c.a) };
}
/** 列車的位置與角度。角度取前後 half 遠兩點的連線，過彎時會慢慢轉 */
export function posAt(g: Geo, p: number, o = 0, half = 4, along = 0) {
  const { run, s } = spotAt(g, p), r = g.runs[run], c = pointOf(r, s + along, o), a = pointOf(r, s + along - half, o), b = pointOf(r, s + along + half, o);
  return { ...c, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}
/** 依序經過 [s, o] 各點的線；o 相同的兩點之間與路線平行，不同時斜著過去 */
export function traceOf(run: Vertex[], points: [number, number][]) {
  const out = [pointOf(run, ...points[0])];
  for (let i = 1; i < points.length; i++) {
    const [a, u] = points[i - 1], [b, v] = points[i], mid = run.filter((q) => q.s > Math.min(a, b) + 1e-6 && q.s < Math.max(a, b) - 1e-6);
    for (const q of a > b ? mid.reverse() : mid) out.push(move(q, u + ((q.s - a) / (b - a)) * (v - u)));
    out.push(pointOf(run, b, v));
  }
  return out;
}
export const N = (v: number) => +v.toFixed(2);
export const trace = (run: Vertex[], points: [number, number][]) => 'M' + traceOf(run, points).map((p) => `${N(p.x)} ${N(p.y)}`).join('L');
/** 從 from 站到 to 站經過路線的哪幾段；同一條線段上的相鄰區間合併 */
export function rangeOf(g: Geo, from: number, to: number, /** 有支線時，經過的區間 */ secs = g.secs.slice(from, to)) {
  const out: { run: number; a: number; z: number }[] = [];
  for (const c of secs) { const l = out.at(-1); if (l && l.run === c.run && Math.abs(l.z - c.a) < 1e-6) l.z = c.z; else out.push({ ...c }); }
  return out;
}
