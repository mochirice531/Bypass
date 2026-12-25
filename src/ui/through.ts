import { rename, setEnd, stopsOf, toggleStop } from '../core/edit.ts';
import { turnAt } from '../core/hardware.ts';
import { linked } from '../core/route.ts';
import { halfOf, type Through } from '../core/through.ts';
import type { Plan, Service } from '../core/types.ts';
import type { Junction } from '../data/junctions.ts';
import type { LineDef } from '../data/line.ts';
import type { PeriodId } from '../data/periods.ts';
import { THRU_MAX } from './save.ts';

type Side = 0 | 1;
/** 跨線站固定，只有外側的一端和停靠站能改；超出範圍時不動 */
function put(j: Junction, side: Side, t: Through, old: Service, next: Service): Through {
  if (next === old || (next.to === old.to && next.skip.join() === old.skip.join()) || next.from !== j.at[side] || next.to <= j.at[side] || next.to > j.ends[side]) return t;
  const two = <T,>(l: [T, T], v: T) => (side ? [l[0], v] : [v, l[1]]) as [T, T];
  return { ...t, ends: two(t.ends, next.to), skips: two(t.skips, next.skip) };
}
/** 點車站：加入或取消停靠 */
export function toggleThru(j: Junction, side: Side, t: Through, line: LineDef['line'], i: number): Through {
  if (i <= j.at[side] || i > j.ends[side]) return t;
  const s = halfOf(j, side, t);
  return put(j, side, t, s, toggleStop(s, i, line));
}
export const endThru = (j: Junction, side: Side, t: Through, line: LineDef['line'], i: number): Through => { const s = halfOf(j, side, t); return put(j, side, t, s, setEnd(s, 'to', i, line)); };
/** 這一側能當終點的站：開得到，也能掉頭 */
export const endsOf = (j: Junction, side: Side, t: Through, { line }: LineDef, { hardware }: Plan) => line.stations.map((_, i) => i).filter((i) => i > j.at[side] && i <= j.ends[side] && (i === t.ends[side] || (linked(line, j.at[side], i) && !!turnAt(line, hardware, i, 'to', j.at[side]))));
/** 某個時段每小時幾班；沒有另外設定時沿用早尖峰 */
export const rateOf = (t: Through, id: PeriodId) => (id === 'am' ? t.rate : t.times?.[id] ?? t.rate);
/** n 是 null 時改回沿用早尖峰。早尖峰不能停開，要停開就整個停開 */
export function rateThru(t: Through, id: PeriodId, n: number | null): Through {
  if (n !== null && (n < 0 || n > THRU_MAX)) return t;
  if (id === 'am') return !n || n === t.rate ? t : { ...t, rate: n };
  if ((t.times?.[id] ?? null) === n) return t;
  const { times, ...rest } = t, { [id]: _, ...others } = times ?? {}, own = n === null ? others : { ...others, [id]: n };
  return Object.keys(own).length ? { ...rest, times: own } : rest;
}
/** 改名，不和這條線的車種同名 */
export function nameThru(j: Junction, side: Side, t: Through, own: Service[], text: string): Through {
  const s = halfOf(j, side, t), name = rename([...own, s], s.id, text).at(-1)!.name;
  return name === t.name ? t : { ...t, name };
}
/** 直通車從頭到尾停幾站，跨線站只算一次 */
export const callsOf = (j: Junction, t: Through, defs: [LineDef, LineDef]) => stopsOf(halfOf(j, 0, t), defs[0].line).length + stopsOf(halfOf(j, 1, t), defs[1].line).length - 1;
