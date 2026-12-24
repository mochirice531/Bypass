import type { Dir, Hardware, Line, Plan, Train } from './types.ts';
import type { Params } from './params.ts';
import { HOUR } from './params.ts';
import { dwellAt } from './schedule.ts';

/**
 * 正線規則：
 * 1. 每股正線的行駛方向固定，載客列車不逆向行駛，也不在正線上掉頭。
 * 2. 掉頭只能在正線以外的軌道：袋狀軌、多月台、機廠，或路線的端點站。
 * 3. 在多月台掉頭要換到對向正線，靠進站側的橫渡線短暫穿越正線。比袋狀軌快，但會擋到別的車。
 *    單純的待避線只用來讓車，不能掉頭。
 * 其他限制都由這幾條推導，不另外規定哪些站可以掉頭。
 */
export type Turn =
  | { kind: 'free' } // 機廠或端點站
  | { kind: 'siding'; section: number } // 過站後駛入袋狀軌
  | { kind: 'loop'; cross: 'opp' | 'same' }; // 多月台的外側軌道；進站時穿越對向，或離站時穿越原方向

/** 上方軌道往站號遞減方向，下方往遞增方向 */
export function turnAt(line: Line, hw: Hardware, station: number, side: 'from' | 'to'): Turn | null {
  if (hw.depot.includes(station)) return { kind: 'free' };
  const beyondAt = side === 'to' ? station : station - 1, approach = hw.points[side === 'to' ? station - 1 : station];
  const crossover = approach === '/' || approach === '\\' || approach === 'x';
  if (station === (side === 'to' ? line.stations.length - 1 : 0)) return crossover ? { kind: 'free' } : null;
  // 兩種都有時用多月台：掉頭較快，袋狀軌也空出來停車
  // 「/」在進站前切到對向的外側軌道；「\」停進自己的外側軌道，離站時才切過去；「x」兩種都行，先選不擋尖峰方向的，排班時再逐班換成空著的那股（Train.alt）
  const dir = side === 'to' ? 1 : -1;
  if (hw.platform.includes(station) && crossover) return { kind: 'loop', cross: approach === '\\' || (approach === 'x' && dir !== (line.first ?? line.peakDir)) ? 'same' : 'opp' };
  if (hw.points[beyondAt] === 'siding') return { kind: 'siding', section: beyondAt };
  return null;
}

/** 這班車到終點後怎麼掉頭 */
export function turnOf(line: Line, hw: Hardware, t: Train): Turn | null {
  const turn = turnAt(line, hw, t.run.at(-1)!.i, t.dir > 0 ? 'to' : 'from');
  return turn?.kind === 'loop' && t.alt ? { kind: 'loop', cross: turn.cross === 'opp' ? 'same' : 'opp' } : turn;
}
/** 在交叉橫渡線旁的多月台掉頭，兩種走法都行 */
export const flexible = (line: Line, hw: Hardware, t: Train) => { const i = t.run.at(-1)!.i; return hw.points[t.dir > 0 ? i - 1 : i] === 'x' && turnAt(line, hw, i, t.dir > 0 ? 'to' : 'from')?.kind === 'loop'; };
/** 這班車可以選的走法，預設的排第一 */
export const ways = (line: Line, hw: Hardware, t: Train): Train[] => (flexible(line, hw, t) ? [t, { ...t, alt: !t.alt }] : [t]);

/** 掉頭要幾秒：在多月台直接換方向，比開進袋狀軌快 */
export const turnTime = (kind: string | undefined, p: Params) => (kind === 'loop' ? Math.min(p.turnback, p.quickTurn) : p.turnback);
/** 往 dir 的車到了這一站，掉頭要幾秒 */
export const backAt = (line: Line, hw: Hardware, station: number, dir: Dir, p: Params) => turnTime(turnAt(line, hw, station, dir > 0 ? 'to' : 'from')?.kind, p);

/** 中途哪些站能當終點（to）或起點（from）；不含路線兩端 */
export const turnSpots = (line: Line, hw: Hardware, side: 'from' | 'to') => line.stations.map((_, i) => i).slice(1, -1).filter((i) => turnAt(line, hw, i, side));

/** 起訖站無法掉頭的車種 */
export const missingTurns = (line: Line, plan: Plan) => plan.services.flatMap((s, service) =>
  (['from', 'to'] as const).filter((e) => !turnAt(line, plan.hardware, s[e], e)).map((e) => ({ service, station: s[e] })));

/** siding、loop：佔用側線；cross：穿越正線，dir 是被擋住的方向 */
export interface Use { train: number; kind: 'siding' | 'loop' | 'cross'; at: number; start: number; end: number; dir: Dir; turn: boolean }

/** wait：到終點後幾秒開下一班；側線要佔用到那時候。還不知道接哪一班時，用最短的折返時間 */
export function usesOf(line: Line, plan: Plan, t: Train, train: number, p: Params, wait = backAt(line, plan.hardware, t.run.at(-1)!.i, t.dir, p)): Use[] {
  const out: Use[] = [], s = plan.services[t.service], last = t.run.at(-1)!;
  t.run.forEach((r, k) => {
    if (!Number.isInteger(r.i)) { if (r.dep > r.arr) out.push({ train, kind: 'siding', at: r.i, start: r.arr, end: r.dep, dir: t.dir, turn: false }); }
    else if (k > 0 && r !== last && r.stops && plan.hardware.passing.includes(r.i) && r.dep - r.arr > dwellAt(s, r.i, p)) out.push({ train, kind: 'loop', at: r.i, start: r.arr, end: r.dep, dir: t.dir, turn: false });
  });
  const turn = turnOf(line, plan.hardware, t), end = last.arr + wait, other = -t.dir as Dir;
  if (turn?.kind === 'siding') out.push({ train, kind: 'siding', at: turn.section + 0.5, start: last.arr, end: end - p.sidingClear, dir: t.dir, turn: true });
  if (turn?.kind === 'loop') {
    const opp = turn.cross === 'opp';
    out.push({ train, kind: 'loop', at: last.i, start: last.arr, end, dir: opp ? other : t.dir, turn: true });
    out.push({ train, kind: 'cross', at: last.i, start: opp ? last.arr : end - p.crossTime, end: opp ? last.arr + p.crossTime : end, dir: opp ? other : t.dir, turn: true });
  }
  return out;
}

const gap = (d: number) => { const r = ((d % HOUR) + HOUR) % HOUR; return r > HOUR / 2 ? r - HOUR : r; };

/** 兩班車使用同一股側線的時間重疊幾秒；沒有重疊為 0 */
export function overlap(a: Use, b: Use) {
  if (a.kind === 'cross' || a.kind !== b.kind || a.at !== b.at) return 0;
  if (a.kind === 'loop' && (a.dir !== b.dir || !(a.turn || b.turn))) return 0;
  const d = gap(b.start - a.start);
  return Math.max(0, d >= 0 ? a.end - a.start - d : b.end - b.start + d);
}

/** 穿越正線的列車 u 擋到列車 t 幾秒；沒有擋到為 0 */
export function blocks(u: Use, t: Train, p: Params) {
  if (u.kind !== 'cross' || t.dir !== u.dir) return 0;
  const k = t.run.findIndex((r) => r.i === u.at);
  if (k < 1) return 0; // 不經過，或由這站開出
  const d = gap(t.run[k].arr - u.start), len = u.end - u.start;
  return d > -p.headway && d < len ? Math.min(len - d, d + p.headway) : 0;
}
