import type { Assignment, Line, Plan } from '../core/types.ts';
import { parentOf } from '../core/route.ts';

/**
 * 路線圖的排法。所有位置都用「沿著路線」與「離開路線」兩個方向表示，橫排時是 x、y，直排時是 y、x。
 * 一段是連續編號的車站：主線一段，每條支線一段。
 */
export interface Piece { /** 第一站與最後一站 */ a: number; z: number; /** 從哪一站分出來，主線是 -1 */ fork: number }

/** 照排列的順序：先主線，再由末端往起點的支線，支線的支線緊接在後。這樣畫支線時不會跨過另一條支線 */
export function piecesOf(line: Pick<Line, 'parent' | 'stations'>): Piece[] {
  const n = line.stations.length, starts = line.parent ? line.stations.map((_, i) => i).filter((i) => i > 0 && parentOf(line, i) !== i - 1) : [];
  const all = [0, ...starts].map((a, k): Piece => ({ a, z: (starts[k] ?? n) - 1, fork: k ? parentOf(line, a) : -1 })), out: Piece[] = [];
  const put = (p: Piece) => { out.push(p); all.filter((q) => q.fork >= p.a && q.fork <= p.z).sort((x, y) => y.fork - x.fork || x.a - y.a).forEach(put); };
  put(all[0]);
  return out;
}

export const NARROW = 700; // 【畫面比這窄時，路線圖改成直的】

interface Room {
  start: number; step: number;
  /** 支線佔多寬 */ wide: (p: Piece) => number;
  /** 分岔站之後先空多少才轉彎，以及除了支線的寬度外還要多空多少 */ lead: number; spare: number;
  /** 直排：各段接續往後排，每段之前空多少。不給時支線和主線並排 */ head?: number;
  /** 某一站之前多空一點 */ extra?: { i: number; by: number };
}
/** 每一站沿著路線的位置，以及每條支線轉彎的中心 */
export function spread(line: Pick<Line, 'parent' | 'stations'>, pieces: Piece[], { start, step, wide, lead, spare, head, extra }: Room) {
  const at: number[] = [], turn = new Map<number, number>();
  const gap = (f: number) => { const l = pieces.filter((p) => p.fork === f); return l.length ? Math.max(0, lead + spare + l.reduce((v, p) => v + wide(p), 0)) : 0; };
  let end = start;
  for (const p of pieces) for (let i = p.a; i <= p.z; i++) {
    const up = parentOf(line, i), from = head !== undefined && i === p.a && i ? end + head : i ? at[up] + gap(up) : start;
    at[i] = i ? from + step + (extra?.i === i ? extra.by : 0) : start;
    end = at[i];
  }
  // 同一站分出好幾條時，排得越遠的越早轉彎，才不會互相跨過
  for (const f of new Set(pieces.map((p) => p.fork))) { if (f < 0) continue; let v = at[f] + lead; for (const p of pieces.filter((x) => x.fork === f).reverse()) { turn.set(p.a, v + wide(p) / 2); v += wide(p); } }
  return { at, turn };
}

/** 橫排時每一段放在第幾列。放得下的短支線共用一列；tail 是站名超出最後一站多少 */
export function rowsOf(pieces: Piece[], at: number[], turn: Map<number, number>, wide: (p: Piece) => number, tail: (p: Piece) => number): Map<number, number> {
  const row = new Map<number, number>([[pieces[0].a, 0]]), used: [number, number][][] = [[]], free = (r: number, a: number, z: number) => (used[r] ??= []).every(([x, y]) => z <= x || a >= y);
  for (const p of pieces.slice(1)) {
    const up = row.get(pieces.find((q) => p.fork >= q.a && p.fork <= q.z)!.a)!, c = turn.get(p.a)!, w = wide(p) / 2 + 4;
    let r = up + 1;
    while (!free(r, c - w, at[p.z] + tail(p))) r++;
    for (let k = up + 1; k < r; k++) used[k].push([c - w, c + w]);
    used[r].push([c - w, at[p.z] + tail(p)]); row.set(p.a, r);
  }
  return row;
}

export type Spot = [number, number];
const BEND = 12; // 【轉彎的半徑】
/** 把折線的轉角磨圓，拆成很多小段。畫線與列車走的是同一份。bend 可以每個轉角不同，並排的色帶才會等距 */
export function smooth(points: Spot[], bend: number | number[] = BEND): Spot[] {
  const l = points, out: Spot[] = [l[0]];
  for (let k = 1; k < l.length - 1; k++) {
    const [p, c, q] = [l[k - 1], l[k], l[k + 1]], u = Math.hypot(p[0] - c[0], p[1] - c[1]), v = Math.hypot(q[0] - c[0], q[1] - c[1]), r = Math.min(typeof bend === 'number' ? bend : bend[k - 1] ?? BEND, u * (k === 1 ? 1 : 0.5), v * (k === l.length - 2 ? 1 : 0.5));
    if (r < 0.5) { out.push(c); continue; }
    const a = [c[0] + ((p[0] - c[0]) * r) / u, c[1] + ((p[1] - c[1]) * r) / u], b = [c[0] + ((q[0] - c[0]) * r) / v, c[1] + ((q[1] - c[1]) * r) / v];
    for (let t = 0; t <= 6; t++) { const s = t / 6, w = 1 - s; out.push([w * w * a[0] + 2 * w * s * c[0] + s * s * b[0], w * w * a[1] + 2 * w * s * c[1] + s * s * b[1]]); }
  }
  if (l.length > 1) out.push(l.at(-1)!);
  return out;
}
export const lengthOf = (l: Spot[]) => l.reduce((v, p, k) => (k ? v + Math.hypot(p[0] - l[k - 1][0], p[1] - l[k - 1][1]) : 0), 0);
/** 沿著折線走 d，回傳位置與方向 */
export function walk(l: Spot[], d: number): { at: Spot; angle: number } {
  for (let k = 1; k < l.length; k++) {
    const [p, q] = [l[k - 1], l[k]], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d <= len || k === l.length - 1) { const f = len ? Math.min(1, Math.max(0, d / len)) : 0; return { at: [p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])], angle: Math.atan2(q[1] - p[1], q[0] - p[0]) }; }
    d -= len;
  }
  return { at: l[0], angle: 0 };
}
export const drawn = (l: Spot[]) => l.map(([x, y], k) => `${k ? 'L' : 'M'}${+x.toFixed(2)} ${+y.toFixed(2)}`).join('');

/** 車站在捲動範圍裡的方框 */
const boxOf = (main: Element, i: number) => main.querySelector(`[data-where="${i}"]`)?.getBoundingClientRect();
/** 捲到第 i 站，已經看得到就不動。center 時沿著路線的方向一律放到正中間 */
export function lookTo(main: Element, i: number, how: { smooth?: boolean; center?: boolean } = {}) {
  const b = boxOf(main, i), v = main.getBoundingClientRect(), M = 60;
  if (!b) return;
  const move = (a: number, z: number, from: number, to: number, along: boolean) => ((how.center && along) || a < from + M || z > to - M ? (a + z) / 2 - (from + to) / 2 : 0);
  main.scrollTo({ left: main.scrollLeft + move(b.left, b.right, v.left, v.right, v.width >= NARROW), top: main.scrollTop + move(b.top, b.bottom, v.top, v.bottom, v.width < NARROW), behavior: how.smooth ? 'smooth' : 'auto' });
}
/** 第 i 站不在看得到的範圍裡 */
export function hidden(main: Element, i: number) {
  const b = boxOf(main, i), v = main.getBoundingClientRect();
  return !!b && (b.right < v.left + 20 || b.left > v.right - 20 || b.bottom < v.top + 20 || b.top > v.bottom - 20);
}

/** 改了哪一種車的班次，或加開了哪一種車；一次改很多種（復原、換班表）時不算 */
export function touched(old: Plan, now: Plan) {
  const list = now.services.filter((s) => { const o = old.services.find((x) => x.id === s.id); return !o || o.departs[0].length !== s.departs[0].length || o.from !== s.from || o.to !== s.to; });
  return list.length === 1 ? list[0].id : null;
}
/** 一種車最擠的那一段，用靠外側的那一站代表；沒有人搭時是起訖站的中間 */
export function busiest(line: Line, plan: Plan, side: Assignment, id: string) {
  const k = plan.services.findIndex((s) => s.id === id), s = plan.services[k];
  if (!s) return null;
  let at = -1, top = 0;
  side.crowd[k]?.forEach((v, i) => { if (v !== null && v > top) { top = v; at = i; } });
  return at < 0 ? s.to : Math.min(at + 1, line.stations.length - 1);
}
