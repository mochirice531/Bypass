import type { Dir, Line, Plan, Service, Train } from './types.ts';
import { HOUR } from './params.ts';
import { ahead, distance, linked, type Tree } from './route.ts';

/**
 * 環狀線：把環從一站剪開，當成一條普通的線來排班。剪開的那一站出現兩次，是 line.ring 的 [起點, 終點]，算同一站；起點固定是 0。
 * 往站號遞增方向繞的車到了終點，下一刻從起點繼續開，不掉頭。
 * 旅客的起訖一律寫起點那個編號，終點那一列是 0；要走哪一邊由這裡決定。沒有 line.ring 的路線不會用到這個檔案的規則。
 */
export type Loop = Tree & Pick<Line, 'ring'>;
/** 【換車的彎路】要多換一次車的走法，當成多走幾公里 */
const DETOUR = 1;

/** 一直繞的車種 */
export const loops = (line: Pick<Line, 'ring'>, s: Pick<Service, 'from' | 'to'>) => !!line.ring && s.from === line.ring[0] && s.to === line.ring[1];
/** 一直繞的車：到了剪開的地方不掉頭 */
export const circles = (line: Pick<Line, 'ring'>, t: Pick<Train, 'run'>) => { const { ring } = line, a = t.run[0].i, b = t.run.at(-1)!.i; return !!ring && Math.min(a, b) === ring[0] && Math.max(a, b) === ring[1]; };
/** 剪開的那一站，兩個編號都寫成起點 */
export const plain = (line: Pick<Line, 'ring'>, i: number) => (line.ring && i === line.ring[1] ? line.ring[0] : i);

/** 一個人怎麼走。legs 是要分開搭的幾段；over 表示同一個方向繞過剪開的地方，搭一直繞的車就不必下車 */
export interface Trip { legs: [number, number][]; over?: Dir; km: number }
/** 挑比較近的一邊 */
export function tripOf(line: Loop, o: number, q: number): Trip {
  const [a, z] = line.ring!, ends = (i: number) => (plain(line, i) === a ? [a, z] : [i]), out: Trip[] = [];
  for (const f of ends(o)) for (const t of ends(q)) if (f !== t) out.push({ legs: [[f, t]], km: distance(line, f, t) + (linked(line, f, t) ? 0 : DETOUR) });
  if (ends(o).length + ends(q).length === 2) for (const [x, y, dir] of [[z, a, 1], [a, z, -1]] as [number, number, Dir][]) {
    const one = o < z && q < z, extra = [[o, x], [y, q]].filter(([f, t]) => !linked(line, f, t)).length;
    out.push({ legs: [[o, x], [y, q]], km: distance(line, o, x) + distance(line, y, q) + (one ? 0 : DETOUR * (1 + extra)), ...(one && { over: dir }) });
  }
  return out.reduce((m, t) => (t.km < m.km ? t : m));
}

/** 起訖改寫成剪開之後的編號。over 是 [往站號遞增, 遞減] 方向繞過剪開處的人，仍用原本的起訖 */
export function reroute(line: Loop, od: number[][]) {
  const none = () => od.map((r) => r.map(() => 0)), flat = none(), over: [number[][], number[][]] = [none(), none()], trips: { o: number; q: number; v: number; trip: Trip }[] = [];
  let twice = 0;
  od.forEach((r, o) => r.forEach((v, q) => {
    if (!(v > 0) || plain(line, o) === plain(line, q)) return;
    const trip = tripOf(line, o, q);
    trips.push({ o, q, v, trip });
    if (trip.over) over[trip.over > 0 ? 0 : 1][o][q] += v;
    else { for (const [f, t] of trip.legs) flat[f][t] += v; twice += v * (trip.legs.length - 1); }
  }));
  return { flat, over, trips, /** 分成兩段、會被算兩次的人 */ twice };
}
/** 每一段都攤開，用來數各區間經過多少人 */
export function flatten(line: Loop, od: number[][]) {
  const { flat, over } = reroute(line, od), [a, z] = line.ring!;
  over.forEach((m, k) => m.forEach((r, o) => r.forEach((v, q) => { if (v) { flat[o][k ? a : z] += v; flat[k ? z : a][q] += v; } })));
  return flat;
}

/** 環狀線要看的兩個數字，都是一小時的人數 */
export interface RingResult {
  /** 坐得到，卻要在剪開的那一站換車的郊外旅客，只算往環裡走的 */ change: number;
  /** 同上，從環裡回郊外的人。晚上這個方向的人比較多 */ away: number;
  /** 想繼續繞，來的第一班車卻會先離開環或收班：[往站號遞增, 遞減] */ thrown: [number, number];
  /** 每班車各把幾個人留在月台上，順序和 trains 相同 */ by: number[];
}
/** off 是往站號遞減方向各班車在各站的下車人數，on 是往遞增方向的上車人數，順序和 trains 裡同方向的車相同 */
export function ringResult(line: Line, plan: Plan, trains: Train[], od: number[][], off: number[][], on: number[][]): RingResult {
  const [, z] = line.ring!, { flat, trips } = reroute(line, od), beyond = (i: number) => ahead(line, z, i, 1), sum = (l: number[]) => l.reduce((x, y) => x + y, 0);
  // 本來就要在這裡下車的人：到這一站的、要換到另一邊的、要換到另一條支線的
  const here = sum(flat.flatMap((r, o) => (beyond(o) ? [r[z] + sum(r.filter((_, q) => beyond(q) && !linked(line, o, q)))] : [])));
  const change = Math.max(0, sum(trains.filter((t) => t.dir < 0).map((t, k) => (beyond(t.run[0].i) ? off[k][z] ?? 0 : 0))) - here);
  // 從這一站上車的人裡，本來就要在這裡上車的：起點就在這裡、從另一邊或另一條支線換來的
  const away = Math.max(0, sum(trains.filter((t) => t.dir > 0).map((t, k) => (t.run[0].i === z && beyond(t.run.at(-1)!.i) ? on[k][z] ?? 0 : 0))) - sum(flat[z].filter((_, q) => beyond(q))));
  const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR, thrown: [number, number] = [0, 0], by = new Map<Train, number>();
  /** 從 o 站往 dir 繼續走在環上的車：離開的時刻、和前一班隔幾秒 */
  const seen = new Map<string, { t: Train; gap: number }[]>(), at = (o: number, dir: Dir) => {
    const key = `${o}:${dir}`, old = seen.get(key);
    if (old) return old;
    const l = trains.flatMap((t) => { const k = t.dir === dir ? t.run.findIndex((r) => r.i === o && r.stops) : -1, n = k < 0 ? undefined : t.run[k + 1]; return n && n.i <= z ? [{ t, dep: mod(t.run[k].dep) }] : []; }).sort((x, y) => x.dep - y.dep);
    const gaps = l.map((x, k) => ({ t: x.t, gap: k ? x.dep - l[k - 1].dep : x.dep + HOUR - l.at(-1)!.dep }));
    seen.set(key, gaps);
    return gaps;
  };
  for (const { v, trip: { legs: [[o, q]], over, legs } } of trips) {
    if ((legs.length > 1 && !over) || o > z || q > z || !linked(line, o, q)) continue;
    const dir: Dir = over ?? (q > o ? 1 : -1);
    for (const { t, gap } of at(o, dir)) if (over ? !circles(line, t) : !t.run.some((r) => r.i === q)) { const n = (v * gap) / HOUR; thrown[dir > 0 ? 0 : 1] += n; by.set(t, (by.get(t) ?? 0) + n); }
  }
  return { change, away, thrown, by: trains.map((t) => by.get(t) ?? 0) };
}
