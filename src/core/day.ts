import type { LineDef } from '../data/line.ts';
import { periodAt, PERIODS, type PeriodId } from '../data/periods.ts';
import type { SurgeEvent } from '../data/events.ts';
import { evaluate, reload } from './evaluate.ts';
import { paramsOf } from './params.ts';
import { perHour } from './timetable.ts';
import type { Dir, Line, Plan, Result, Service } from './types.ts';

/** 某個車種在這個時段每小時幾班；沒有另外設定時是 undefined，表示沿用早尖峰 */
export const ownRate = (p: Plan, id: PeriodId, service: string): number | undefined => (id === 'am' ? undefined : p.times?.[id]?.[service]);

/** 這個時段實際行駛的班表：停開的車種拿掉，另外設定班距的改成等間隔。沒有改過的時段和早尖峰是同一批列車 */
export function planAt(p: Plan, id: PeriodId): Plan {
  const own = id === 'am' ? undefined : p.times?.[id];
  if (!own) return p.times ? { services: p.services, hardware: p.hardware } : p;
  return { hardware: p.hardware, services: p.services.flatMap((s): Service[] => { const n = own[s.id]; return n === undefined ? [s] : n ? [{ ...s, departs: perHour(n), auto: true }] : []; }) };
}
/** 有沒有任何車種和早尖峰不同 */
export const differs = (p: Plan, id: PeriodId) => id !== 'am' && p.services.some((s) => ownRate(p, id, s.id) !== undefined);

/** 設定某個時段的班次。n 是 null 時改回沿用早尖峰；至少要留一種車 */
export function setRate(p: Plan, id: PeriodId, service: string, n: number | null): Plan {
  if (id === 'am' || !p.services.some((s) => s.id === service)) return p;
  const { [service]: old, ...rest } = p.times?.[id] ?? {}, own = n === null ? rest : { ...rest, [service]: n };
  if (old === (n ?? undefined)) return p;
  if (p.services.every((s) => own[s.id] === 0)) return p;
  const { [id]: _, ...others } = p.times ?? {}, times = Object.keys(own).length ? { ...others, [id]: own } : others;
  const { times: __, ...plain } = p;
  return Object.keys(times).length ? { ...plain, times } : plain;
}
/** 某個時段的車種全部停開時，拿掉那個時段的設定，改回沿用早尖峰 */
export function awake(p: Plan): Plan {
  if (!p.times) return p;
  const { times, ...plain } = p, left = Object.entries(times).filter(([, own]) => !p.services.every((s) => own[s.id] === 0));
  return left.length === Object.keys(times).length ? p : left.length ? { ...plain, times: Object.fromEntries(left) } : plain;
}
/** 車種刪掉後，各時段對它的設定一起拿掉，之後同名的新車種才不會沿用 */
export function withoutService(p: Plan, service: string): Plan {
  const q = PERIODS.reduce((x, t) => setRate(x, t.id, service, null), p);
  return awake({ ...q, services: q.services.filter((s) => s.id !== service) });
}

/** 算一個時段的代表小時。沿用早尖峰的時段要先有早尖峰的結果，才能照同一份時刻行駛 */
export function evaluatePeriod(def: LineDef, p: Plan, id: PeriodId, am?: Result): Result {
  const line = def.lineOf(id), level = def.levelOf(id), q = paramsOf(line), plan = planAt(p, id);
  if (!differs(p, id)) return evaluate(line, level, plan, q, id === 'am' ? undefined : am?.dwell);
  // 班距和早尖峰不同，時刻要重排。先排哪個方向都可以，取撞線最少的
  const dwell = am && plan.services.map((s) => am.dwell[p.services.findIndex((x) => x.id === s.id)]);
  let best: Result | null = null;
  for (const [first, from] of [[line.peakDir, undefined], [-line.peakDir as Dir, undefined], [line.peakDir, dwell], [-line.peakDir as Dir, dwell]] as const) {
    const r = evaluate({ ...line, first, ...(line.single && { fit: true as const }) }, level, plan, q, from);
    if (!best || r.conflicts.length < best.conflicts.length) best = { ...r, first };
    if (!best.conflicts.length || r.fleet > level.fleet) break;
  }
  return best!;
}
/** 時段裡其他小時：列車相同，只換旅客 */
export function evaluateHour(def: LineDef, p: Plan, hour: number, period: Result): Result {
  const line = def.lineAt(hour), { id } = periodAt(hour);
  return reload(line, def.levelOf(id), planAt(p, id), period, paramsOf(line));
}
/** 兩個方向中最擠的混雜率 */
export const crowdOf = (r: Pick<Result, 'up' | 'down'>) => Math.max(0, ...[r.up, r.down].flatMap((a) => a.crowd.flat().map((v) => v ?? 0)));

/** 兩個方向各自最擠的混雜率：主要方向、反方向 */
export const crowdBy = (r: Pick<Result, 'up' | 'down'>) => [r.up, r.down].map((a) => Math.max(0, ...a.crowd.flat().map((v) => v ?? 0)));

/** 疏運用哪個時段的班表。疏運時快車預設每站都停：快慢車混跑時，慢速的預備車幾乎排不進去；緊急事件來得突然，照平常的班表 */
export const eventPeriod = (e: SurgeEvent): PeriodId => periodAt(e.hour).id;
export function eventPlan(p: Plan, e: SurgeEvent): Plan {
  if (e.cut) return { hardware: p.hardware, services: e.cut.services };
  const own = planAt(p, eventPeriod(e));
  if (e.shut?.own) { const { i } = e.shut.own; return { ...own, services: own.services.map((s) => ({ ...s, skip: s.from < i && i < s.to ? [i] : [] })) }; }
  return e.block || e.keep || !own.services.some((s) => s.skip.length) ? own : { ...own, services: own.services.map((s) => (s.skip.length ? { ...s, skip: [] } : s)) };
}

/** 事件當時的路線：沒有車的那一段，起點和終點在那裡的旅客都不來搭；關閉的車站，旅客改用鄰站 */
export function eventLine(from: Line, { cut, shut, cars }: SurgeEvent): Line {
  const line = cars && from.cars ? { ...from, cars: { ...from.cars, spare: cars } } : from;
  if (shut?.own) {
    const { i, near } = shut.own, move = (l: number[]) => l.map((v, k) => (k === i ? 0 : v + l[i] * (near.find(([q]) => q === k)?.[1] ?? 0)));
    const od = line.od!.map(move), rows = od.map((r, o) => r.map((v, q) => (o === i || o === q ? 0 : v + od[i][q] * (near.find(([k]) => k === o)?.[1] ?? 0))));
    return { ...line, id: `${line.id}-shut${i}`, od: rows, ...(line.homes && { homes: { live: move(line.homes.live), work: move(line.homes.work) } }) };
  }
  if (!cut) return line;
  const on = (i: number) => +(i >= cut.i), keep = (l: number[]) => l.map((v, i) => v * on(i));
  return { ...line, id: `${line.id}-cut`, od: line.od!.map((r, i) => keep(r).map((v) => v * on(i))), ...(line.homes && { homes: { live: keep(line.homes.live), work: keep(line.homes.work) } }) };
}

/** 一整天要算的一格：時段的代表小時，或時段裡的其他小時 */
export type Slot = PeriodId | number;
export const slotOf = (hour: number): Slot => { const p = periodAt(hour); return p.hour === hour ? p.id : hour; };
/** 影響結果的內容都相同時，代號就相同；名稱與顏色不影響。用來沿用算過的結果 */
export function slotKey(p: Plan, slot: Slot): string {
  const id = typeof slot === 'string' ? slot : periodAt(slot).id, own = id === 'am' ? undefined : p.times?.[id];
  const rates = p.services.map((s) => `${own?.[s.id] ?? ''}`);
  return `${slot}|${rates.some((v) => v) ? rates.join() : ''}|${JSON.stringify([p.hardware, p.services.map(({ name: _, color: __, pattern: ___, ...s }) => s)])}`;
}
