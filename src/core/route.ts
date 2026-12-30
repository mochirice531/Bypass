import type { Dir, Line, Service } from './types.ts';

/**
 * 有支線的路線是一棵樹：0 是根，每一站只有一個上游（往 0 的前一站），支線接在主線後面編號，所以下游的編號一定比較大。
 * 區間 k 是「第 k+1 站的上游」到第 k+1 站，袋狀軌的位置寫成 k + 0.5，列車在區間 k 裡的位置是 k 到 k+1 之間的小數。
 * 沒有支線的路線直接用編號加減，不查表。
 */
export type Tree = Pick<Line, 'parent' | 'stations'>;
interface Table { kids: number[][]; depth: number[]; /** 各站的上游，含自己 */ up: Set<number>[]; paths: Map<number, number[]> }
const tables = new WeakMap<number[], Table>();
function table(line: Tree): Table {
  const old = tables.get(line.parent!);
  if (old) return old;
  const kids: number[][] = line.stations.map(() => []), depth = [0], up = [new Set([0])];
  for (let i = 1; i < kids.length; i++) { const p = parentOf(line, i); kids[p].push(i); depth[i] = depth[p] + 1; up[i] = new Set(up[p]).add(i); }
  const t = { kids, depth, up, paths: new Map() };
  tables.set(line.parent!, t);
  return t;
}
const whole = Number.isInteger;

/** 上游那一站；起點是 -1 */
export const parentOf = (line: Pick<Line, 'parent'>, i: number) => line.parent?.[i] ?? i - 1;
/** 下游的站：分岔站有兩個以上，端點沒有 */
export const kidsOf = (line: Tree, i: number): number[] => (line.parent ? table(line).kids[i] : i + 1 < line.stations.length ? [i + 1] : []);
/** 站號遞增方向的端點 */
export const isLeaf = (line: Tree, i: number) => (line.parent ? !table(line).kids[i]?.length : i === line.stations.length - 1);
/** 路線的端點，包含 0 */
export const isEnd = (line: Tree, i: number) => i === 0 || isLeaf(line, i);
export const leavesOf = (line: Tree) => (line.parent ? line.stations.map((_, i) => i).filter((i) => isLeaf(line, i)) : [line.stations.length - 1]);
/** 分岔站 */
export const forksOf = (line: Tree) => (line.parent ? line.stations.map((_, i) => i).filter((i) => table(line).kids[i].length > 1) : []);
export const isFork = (line: Tree, i: number) => !!line.parent && table(line).kids[i]?.length > 1;

/** 增建軌道原本沒有月台的站 */
export const slowOnly = (line: Pick<Line, 'slowOnly'>, i: number) => !!line.slowOnly?.some((l) => l.includes(i));

/** 位置 v 兩側的車站，先上游後下游；v 是車站時兩個相同 */
export const sidesOf = (line: Pick<Line, 'parent'>, v: number): [number, number] => (whole(v) ? [v, v] : [parentOf(line, Math.ceil(v)), Math.ceil(v)]);
/** 相鄰兩點之間是哪個區間 */
export const sectionOf = (a: number, b: number) => Math.ceil(Math.max(a, b)) - 1;
/** 位置 v 離起點幾公里 */
export function kmAt(line: Tree, v: number) {
  const [a, b] = sidesOf(line, v), f = v - Math.floor(v);
  return a === b ? line.stations[a].km : line.stations[a].km * (1 - f) + line.stations[b].km * f;
}

/** a 在 b 的上游，或就是 b。可以是袋狀軌 */
export function above(line: Tree, a: number, b: number): boolean {
  if (!line.parent) return a <= b;
  if (a === b) return true;
  const { up } = table(line);
  return up[sidesOf(line, b)[0]].has(sidesOf(line, a)[1]);
}
/** 往 dir 開的車，經過 a 之後會不會到 b */
export const ahead = (line: Tree, a: number, b: number, dir: Dir) => a !== b && (dir > 0 ? above(line, a, b) : above(line, b, a));
/** a、b 之間不必在分岔站折返 */
export const linked = (line: Tree, a: number, b: number) => above(line, a, b) || above(line, b, a);
/** 從 o 到 q 先往哪個方向搭 */
export const heading = (line: Tree, o: number, q: number): Dir => (above(line, o, q) ? 1 : -1);
/** a、b 共同的上游中離 0 最遠的一站：在不同支線上時是分岔站 */
export function meetOf(line: Tree, a: number, b: number) {
  if (above(line, a, b)) return a;
  if (above(line, b, a)) return b;
  let c = sidesOf(line, a)[0];
  while (!above(line, c, b)) c = parentOf(line, c);
  return c;
}

/** 從 a 站到 b 站依序經過的車站，含兩端；在不同支線上時先回到分岔站。結果共用，不要修改 */
export function pathOf(line: Tree, a: number, b: number): number[] {
  if (!line.parent) return Array.from({ length: Math.abs(b - a) + 1 }, (_, k) => (b > a ? a + k : a - k));
  const { paths } = table(line), key = a * line.stations.length + b, old = paths.get(key);
  if (old) return old;
  const c = meetOf(line, a, b), out: number[] = [], down: number[] = [];
  for (let i = a; i !== c; i = parentOf(line, i)) out.push(i);
  for (let i = b; i !== c; i = parentOf(line, i)) down.push(i);
  const path = [...out, c, ...down.reverse()];
  paths.set(key, path);
  return path;
}
/** 隔幾站；袋狀軌算半站 */
export function hops(line: Tree, a: number, b: number) {
  if (!line.parent) return Math.abs(a - b);
  const { depth } = table(line), at = (v: number) => (whole(v) ? depth[v] : depth[Math.ceil(v)] - 0.5);
  return at(a) + at(b) - 2 * at(meetOf(line, a, b));
}
/** 兩站沿路線相距幾公里 */
export const distance = (line: Tree, a: number, b: number) => {
  const { stations: s } = line;
  return !line.parent || linked(line, a, b) ? Math.abs(s[a].km - s[b].km) : s[a].km + s[b].km - 2 * s[meetOf(line, a, b)].km;
};
/** 從 i 往 dir 開到底是哪個端點；前方有分岔時走編號較小的主線 */
export function farEnd(line: Tree, i: number, dir: Dir) {
  if (dir < 0) return 0;
  if (!line.parent) return line.stations.length - 1;
  let v = Math.ceil(i);
  while (!isLeaf(line, v)) v = kidsOf(line, v)[0];
  return v;
}

/** i 站在不在這種車的行駛範圍；另一條支線的站不算 */
export const within = (s: Service, i: number, line?: Tree) => i >= s.from && i <= s.to && (!line?.parent || above(line, i, s.to));
/** 這種車停不停 i 站。有支線的路線一定要給 line */
export const stopsAt = (s: Service, i: number, line?: Tree) => within(s, i, line) && !s.skip.includes(i);
/** 這種車算不算開往 end 那條線的車：開到底或半路掉頭都算。只在共用的路段來回的車，每一條線都算 */
export const onRoute = (line: Tree & Pick<Line, 'ring'>, s: Pick<Service, 'to'>, end: number) => (line.ring && s.to <= line.ring[1] ? end <= line.ring[1] : above(line, s.to, end)); // 不離開環的車，只算環這條線的
/** 這種車途中要不要在分岔站掉頭，才開得進支線 */
export const flips = (line: Tree & Pick<Line, 'flip'>, s: Pick<Service, 'from' | 'to'>) => !!line.flip && above(line, s.from, line.flip.at) && s.from !== line.flip.at && above(line, line.flip.to, s.to);
/** 這種車的行駛路線，由 from 到 to */
export const routeOf = (s: Service, line?: Tree) => (line?.parent ? pathOf(line, s.from, s.to) : Array.from({ length: s.to - s.from + 1 }, (_, k) => s.from + k));
