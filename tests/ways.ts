import { setRate } from '../src/core/day.ts';
import { HOUR } from '../src/core/params.ts';
import { every, perHour } from '../src/core/timetable.ts';
import type { Hardware, Plan, Service } from '../src/core/types.ts';
import type { LineDef, LineId, Template } from '../src/data/line.ts';

/** 車種、每小時幾班、起訖站、兩個方向的第一班在幾分（有寫就不自動錯開） */
type Run = [Template, number, Partial<Service>?, [number, number]?];
export interface Way { run: Run[]; hw?: Partial<Hardware>; pm?: Record<string, number> }
export const make = (def: LineDef, { run, hw, pm }: Way): Plan => {
  const old = def.level.start.hardware, p: Plan = { services: run.map(([t, n, o, at], k) => ({ ...def.templates[t], id: `${t}${run.slice(0, k).filter((r) => r[0] === t).length || ''}`, ...o, departs: at ? at.map((m) => every(HOUR / n, m * 60)) as Service['departs'] : perHour(n), ...(at && { auto: false }) })), hardware: { ...old, ...hw, points: { ...old.points, ...hw?.points } }, /* 日間與夜間的班次照開局 */ ...(def.level.start.times && { times: def.level.start.times }) };
  return Object.entries(pm ?? {}).reduce((q, [id, n]) => setRate(q, 'pm', id, n), p);
};
/** 每一級的解法，彼此的車種比例、折返地點或設備不同 */
export const WAYS: Partial<Record<LineId, Way[][]>> = {
  KB: (() => {
    /** 兩種快車加上短程普通，或加上普通。早尖峰全部開普通也不擠，只是太慢 */
    const of = (...run: Run[]) => (pm?: Record<string, number>): Way => ({ run, pm });
    const a = of(['express', 6], ['express-r', 6], ['short', 12]), b = of(['express-s', 8], ['express-q', 8], ['short', 8]), c = of(['express', 6], ['express-q', 6], ['short', 12]), d = of(['express', 6], ['express-q', 6], ['full', 6], ['short', 6]), slow = of(['full', 24]);
    return [
      [of(['express-q', 8], ['full', 4], ['short', 12])(), of(['express-s', 8], ['express-q', 4], ['short', 10])(), slow()],
      [a(), b(), c(), d(), slow()],
      [a(), b(), c(), d()],
      [a(), b(), c()],
      [a({ short: 6 }), c({ 'express-q': 4, short: 8 }), b({ 'express-s': 6, 'express-q': 4 })],
    ];
  })(),
  G: (() => {
    const at = (to: number, f: number, s: number, pm?: Record<string, number>): Way => ({ run: [['short', s, { to }], ['full', f]], hw: to === 11 ? {} : { points: { [to]: 'siding' } }, pm });
    return [
      [at(11, 8, 6), at(11, 10, 4), { run: [['full', 12]] }],
      [at(11, 12, 8), at(11, 15, 4), at(11, 15, 6)],
      [at(7, 12, 8), at(8, 15, 3), at(5, 15, 3), at(10, 15, 2)],
      [at(7, 12, 8, { full: 10, short: 5 }), at(8, 15, 3, { full: 10, short: 4 }), at(5, 15, 3, { full: 10, short: 6 }), at(10, 15, 2, { full: 12, short: 0 })],
    ];
  })(),
  BR: (() => {
    const at = (from: number, f: number, s: number, pm?: Record<string, number>): Way => ({ run: [['short', s, { from, to: 16 }], ['full', f]], hw: from ? { points: { [from - 1]: 'siding' } } : {}, pm });
    return [
      [at(0, 15, 6), at(0, 10, 12), { run: [['full', 20]] }],
      [at(0, 20, 6), at(0, 20, 8), at(0, 15, 12)],
      [at(8, 20, 10), at(9, 20, 12), at(3, 15, 15), at(5, 15, 15)],
      [at(8, 20, 10, { full: 15 }), at(9, 20, 10, { short: 6 }), at(3, 15, 15, { full: 12, short: 12 }), at(5, 15, 15, { full: 12, short: 12 })],
    ];
  })(),
  Y: (() => {
    /** 全程車每小時 6 班，兩個方向的第一班在 a、b 分；區間車從 from 到新北產業園區，由系統錯開 */
    const at = (a: number, b: number, s = 0, from = 2, hw: Partial<Hardware> = {}, pm?: Record<string, number>): Way => ({ run: [['full', 6, {}, [a, b]], ...(s ? [['short', s, { from }] as Run] : [])], hw, pm }), sd = (k: number) => ({ points: { [k]: 'siding' as const } }), loop = { passing: [4], platform: [4] };
    return [
      [{ run: [['full', 6]] }, { run: [['full', 8, {}, [2, 6]]] }, { run: [['full', 5], ['short', 4, { from: 1 }]] }],
      [at(1, 8), at(0, 8, 3, 2), at(0, 8, 3, 1)],
      [at(1, 8, 3, 2), at(3, 8, 3, 8, sd(7)), at(8, 8, 2, 4, loop), at(3, 8, 5, 9, sd(8))],
      [at(1, 8, 3, 2, {}, { short: 6 }), at(3, 8, 3, 8, sd(7), { short: 6 }), at(8, 8, 2, 4, loop, { short: 8 }), at(8, 8, 6, 9, sd(8))],
    ];
  })(),
  O: (() => {
    /** 迴龍車、蘆洲車、區間車（從 from 到其中一條支線的終點）每小時各幾班 */
    const at = (f: number, l: number, s = 0, from = 8, to = 25, pm?: Record<string, number>): Way => ({ run: [...(s ? [['short', s, { from, to }] as Run] : []), ['full', f], ['full', l, { to: 25 }]], hw: s ? { points: { [from - 1]: 'siding' } } : {}, pm });
    return [
      [at(8, 8), at(10, 8), at(8, 10)],
      [at(10, 5, 5), at(5, 10, 5, 8, 20), at(10, 4, 6, 6), at(6, 10, 4, 7, 20)],
      [at(10, 5, 5, 9), at(4, 10, 5, 7, 20), at(10, 2, 8, 7), at(3, 10, 6, 7, 20)],
      [at(10, 5, 5, 9, 25, { full: 6, full1: 6, short: 3 }), at(4, 10, 5, 7, 20, { full: 4, full1: 8, short: 3 }), at(10, 2, 8, 7, 25, { full: 8, full1: 3, short: 5 }), at(3, 10, 6, 7, 20, { full: 2, full1: 8, short: 5 })],
    ];
  })(),
  LG: (() => {
    const at = (to: number, f: number, s: number, point?: 'x' | 'siding', pm?: Record<string, number>): Way => ({ run: [['short', s, { to }], ['full', f]], hw: point ? { points: { [to]: point } } : {}, pm });
    /** 區間車開到連城錦和，再加快車 */
    const fast = (f: number, s: number, e = 5, pm?: Record<string, number>): Way => ({ run: [...(s ? [['short', s] as Run] : []), ['full', f], ['express', e]], pm });
    return [
      [{ run: [['full', 20]] }, at(6, 10, 10), at(6, 15, 8)],
      [at(6, 10, 8), at(6, 8, 10), at(6, 6, 12)],
      [fast(8, 6), fast(6, 8), fast(4, 10), fast(8, 8, 3), fast(15, 0, 3)],
      [fast(8, 6, 5, { short: 8 }), fast(6, 8, 5, { full: 8 }), fast(8, 8, 3, { express: 6 }), fast(6, 8, 5, { express: 8 })],
    ];
  })(),
  BL: (() => {
    const at = (from: number, to: number, f: number, s: number, long = false, pm?: Record<string, number>): Way => ({ run: [['short', s, { from, to }], ['full', f]], hw: { long }, pm });
    return [
      [at(4, 20, 10, 8), at(4, 20, 8, 12), at(4, 22, 6, 12)],
      [at(4, 22, 12, 12), at(4, 22, 15, 8), at(4, 20, 15, 10)],
      [at(4, 22, 12, 6, true), at(0, 20, 12, 6, true), at(0, 20, 10, 8, true), at(0, 20, 8, 10, true)],
      [at(4, 22, 12, 6, true, { full: 10 }), at(0, 20, 12, 6, true, { short: 4 }), at(0, 20, 10, 8, true, { short: 6 }), at(0, 20, 8, 10, true, { full: 10, short: 5 })],
    ];
  })(),
};
