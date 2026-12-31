import { setRate } from '../src/core/day.ts';
import { HOUR } from '../src/core/params.ts';
import { every, perHour } from '../src/core/timetable.ts';
import type { Hardware, Plan, Service } from '../src/core/types.ts';
import type { LineDef, LineId, Template } from '../src/data/line.ts';

/** 車種、每小時幾班、起訖站、兩個方向的第一班在幾分（有寫就不自動錯開） */
export type Run = [Template, number, Partial<Service>?, [number, number]?];
export interface Way { run: Run[]; hw?: Partial<Hardware>; pm?: Record<string, number> }
export const make = (def: LineDef, { run, hw, pm }: Way): Plan => {
  const old = def.level.start.hardware, p: Plan = { services: run.map(([t, n, o, at], k) => ({ ...def.templates[t], id: `${t}${run.slice(0, k).filter((r) => r[0] === t).length || ''}`, ...o, departs: at ? at.map((m) => every(HOUR / n, m * 60)) as Service['departs'] : perHour(n), ...(at && { auto: false }) })), hardware: { ...old, ...hw, points: { ...old.points, ...hw?.points } }, /* 日間與夜間的班次照開局 */ ...(def.level.start.times && { times: def.level.start.times }) };
  return Object.entries(pm ?? {}).reduce((q, [id, n]) => setRate(q, 'pm', id, n), p);
};
/** 空港線接進來以前，只有京急本線的解法 */
export const KK_MAIN: Way[][] = (() => {
  const of = (...run: Run[]) => (pm?: Record<string, number>): Way => ({ run, pm });
  /** 接長到 12 節、只在横浜那一側掛 12 節、兩種快車都開。車廂不夠特急全程掛 12 節又維持普通的班次 */
  const long: Partial<Service> = { cars: 12 }, join: Partial<Service> = { couple: { at: 21, cars: 4, side: 'to' } }, far: Partial<Service> = { couple: { at: 13, cars: 4, side: 'to' } };
  const part = of(['express', 10, join], ['full', 6]), fast = of(['express-k', 8, long], ['full', 8]), two = of(['express', 6, join], ['express-k', 4], ['full', 6]), hook = of(['express-k', 8, far], ['full', 8]), mix = of(['express', 4], ['express-k', 6, far], ['full', 6]);
  return [
    [of(['express', 8, long], ['full', 8])(), of(['express', 8, join], ['full', 8])(), of(['express', 6, long], ['express-r', 4], ['full', 8])()],
    [part(), fast(), two(), hook()],
    [fast(), two(), hook(), mix()],
    [fast(), two(), hook(), mix()],
    [fast({ 'express-k': 6 }), two({ express: 4 }), hook({ 'express-k': 6 })],
  ];
})();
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
  TZ: (() => {
    const of = (...run: Run[]) => (pm?: Record<string, number>): Way => ({ run, pm });
    const even = of(['express', 8], ['express-c', 8], ['short', 8]), four = of(['express', 8], ['express-c', 4], ['full', 4], ['short', 4]), ten = of(['express-k', 10], ['express-t', 2], ['short', 6]), eight = of(['express-k', 8], ['express', 2], ['short', 8]);
    return [
      [of(['express-j', 12], ['short', 4])(), of(['express', 8], ['full', 4], ['short', 12])(), ten(), even()],
      [even(), four(), ten(), eight()],
      [even(), four(), ten(), eight()],
      [four(), ten(), eight()],
      [four({ 'express-c': 0, full: 0 }), ten({ 'express-k': 8, 'express-t': 0, short: 4 }), eight({ express: 0, short: 4 })],
    ];
  })(),
  A: (() => {
    const of = (...run: Run[]) => (pm?: Record<string, number>): Way => ({ run, pm });
    /** 維持直達、加開區間車；直達車多停幾站；開到環北；兩種直達車都開 */
    const fast = of(['express', 3], ['full', 4], ['short', 3]), many = of(['express-m', 6], ['full', 4]), far = of(['express-h', 3], ['full', 2], ['short', 5]), both = of(['express', 2], ['express-m', 4], ['full', 5]);
    return [
      [of(['express', 3], ['full', 5])(), of(['express-m', 3], ['full', 4], ['short', 3])(), of(['express', 3], ['full', 4], ['short', 2])()],
      [fast(), many(), far(), of(['express-m', 5], ['full', 5])()],
      [fast(), many(), far(), both()],
      [fast(), many(), far()],
      [fast({ short: 2 }), many({ 'express-m': 4 }), fast({ short: 2, full: 3 })],
    ];
  })(),
  KK: (() => {
    const of = (...run: Run[]) => (...air: Run[]) => (pm?: Record<string, number>): Way => ({ run: [...run, ...air], pm });
    const long: Partial<Service> = { cars: 12 }, join: Partial<Service> = { couple: { at: 21, cars: 4, side: 'to' } }, far: Partial<Service> = { couple: { at: 13, cars: 4, side: 'to' } };
    const fast = of(['express-k', 8, long], ['full', 8]), two = of(['express', 6, join], ['express-k', 4], ['full', 6]), hook = of(['express-k', 8, far], ['full', 8]), mix = of(['express', 4], ['express-k', 6, far], ['full', 6]);
    /** 往機場：全部從品川直達、直達與接駁各半、多半在京急蒲田換車 */
    const direct: Run[] = [['express-h', 8]], half: Run[] = [['express-h', 6], ['express-s', 4]], change: Run[] = [['express-h', 4], ['express-s', 8]];
    return [
      ...KK_MAIN.slice(0, 2),
      [fast(...direct)(), hook(...half)(), two(...change)(), mix(...direct)()],
      [fast(...direct)(), hook(...half)(), two(...change)(), mix(...direct)()],
      [fast(...change)(), hook(...half)(), two(...half)(), mix(...direct)()],
      [fast(...change)({ 'express-k': 6, full: 6, 'express-s': 5 }), hook(...change)({ 'express-k': 6, 'express-s': 5 }), two(...change)({ express: 4, 'express-s': 5 }), hook(...half)({ 'express-k': 6, full: 6 })],
    ];
  })(),
  KS: (() => {
    const of = (...run: Run[]) => (pm?: Record<string, number>): Way => ({ run, pm });
    /** 加掛 4 節的地方：到堀ノ内，或到京急久里浜（中間兩站的月台不夠長，要通過） */
    const join: Partial<Service> = { couple: { at: 9, cars: 4, side: 'from' } }, half: Partial<Service> = { ...join, to: 12 };
    const ltd = of(['express', 10], ['full', 6]), fast = of(['express-k', 8, join], ['full', 6]), ten = of(['express-k', 10], ['full', 6]), long = of(['express-l', 3], ['express', 6], ['full', 8]), part = of(['express-k', 8, half], ['express', 4], ['full', 6]), local = of(['express', 8], ['short', 4], ['full', 6]);
    const nine = of(['express-k', 9, join], ['full', 6]), most = of(['express-k', 10, join], ['full', 6]), mixed = of(['express-k', 8, join], ['short', 4], ['full', 6]);
    return [
      [of(['express', 8], ['full', 6])(), of(['express-l', 4], ['express-k', 4, join], ['full', 6])(), fast()],
      [ltd(), fast(), long(), part(), local()],
      [fast(), ten(), nine(), local()],
      [nine(), most(), mixed(), of(['express-k', 10], ['short', 4], ['full', 6])()],
      [nine({ 'express-k': 6 }), most({ 'express-k': 6 }), mixed({ 'express-k': 5, full: 4 })],
    ];
  })(),
  DS: (() => {
    const of = (...run: Run[]) => (pm?: Record<string, number>): Way => ({ run, pm, ...(run.some(([t]) => t === 'short') && { hw: { points: { 4: 'siding' } } }) });
    const a = of(['full', 6], ['express', 5]), b = of(['full', 8], ['express', 3]), c = of(['full', 4], ['short', 3], ['express', 5]), d = of(['full', 6], ['express', 6]);
    return [
      [of(['full', 8])(), of(['full', 4], ['express', 5])(), a()],
      [of(['full', 10])(), a(), b()],
      [a(), b(), c(), d()],
      [a(), b(), c(), d()],
      [a({ express: 3 }), b({ full: 5 }), c({ full: 2 }), d({ full: 4 })],
    ];
  })(),
  KT: (() => {
    const of = (...run: Run[]) => (pm?: Record<string, number>): Way => ({ run, pm });
    const plain = of(['express', 8], ['full', 6], ['express-n', 8]), semi = of(['express', 8], ['express-j', 4], ['short', 4], ['express-n', 8]), stop = of(['express-s', 8], ['full', 6], ['express-n', 8]), both = of(['express-s', 8], ['express-j', 4], ['short', 4], ['express-n', 8]);
    return [
      [of(['express', 5], ['full', 10], ['express-n', 8])(), plain(), of(['express-s', 4], ['express-j', 4], ['short', 8], ['express-n', 8])()],
      [plain(), semi(), of(['express-s', 4], ['express-j', 4], ['short', 8], ['express-n', 8])()],
      [plain(), semi(), stop(), both()],
      [plain(), semi(), stop(), both()],
      [plain({ express: 5, 'express-n': 6 }), semi({ express: 5, 'express-j': 3, 'express-n': 6 }), stop({ 'express-s': 5, 'express-n': 6 }), both({ 'express-j': 2, 'express-n': 6 })],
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
  ML: (() => {
    /** Uxbridge、Watford、Amersham、Chesham 每小時各幾班；慢：每站停，南：Harrow 以南走快車軌，北：以北走快車軌，快：都走快車軌 */
    const S = [11, 12], N = [14, 15, 16, 17], SKIP: Record<string, number[]> = { 慢: [], 南: S, 北: N, 快: [...S, ...N] };
    const at = (n: number[], how: string, pm?: number[]): Way => { const ids = ['full', 'express-w', 'express-a', 'express-c'] as const; return { run: ids.map((t, k): Run => [t, n[k], { skip: SKIP[how[k]].filter((i) => k > 0 || i < 13) }]), ...(pm && { pm: Object.fromEntries(ids.map((t, k) => [t, pm[k]])) }) }; };
    const a = (pm?: number[]) => at([9, 7, 4, 2], '快慢快快', pm), b = (pm?: number[]) => at([8, 6, 4, 4], '慢南快快', pm), c = (pm?: number[]) => at([10, 6, 3, 3], '快慢快北', pm), d = at([10, 6, 4, 4], '快快慢慢');
    return [
      [at([9, 7, 3, 3], '慢慢慢慢'), at([12, 6, 4, 2], '慢慢慢慢'), a(), d],
      [at([9, 6, 3, 3], '慢慢北北'), at([12, 6, 3, 3], '慢慢北北'), a(), b(), d],
      [a(), b(), c(), d],
      [a(), b(), c()],
      [a([8, 6, 2, 2]), b([8, 4, 4, 2]), c([6, 6, 3, 2]), c([8, 4, 4, 2])],
    ];
  })(),
  TB: (() => {
    /** 黃、紅、藍、綠每小時各幾班；short 是黃線只開到 Concord 的車 */
    const at = (y: number, r: number, b: number, g: number, short = 0, pm?: Record<string, number>): Way => ({ run: [['full', y], ['express-r', r], ['express-b', b], ['express-g', g], ...(short ? [['short', short, { to: 18 }] as Run] : [])], pm });
    const light = { full: 6, 'express-r': 4, 'express-b': 4, 'express-g': 4 }, few = { ...light, 'express-b': 3 };
    return [
      [at(6, 6, 6, 6), at(8, 4, 4, 6), at(8, 8, 2, 6)],
      [at(6, 6, 6, 6), at(8, 4, 6, 6), at(12, 4, 4, 4), at(6, 8, 6, 4)],
      [at(8, 6, 4, 6), at(8, 5, 5, 6), at(4, 6, 4, 6, 4)],
      [at(4, 6, 4, 6, 4), at(6, 6, 4, 6, 2), { run: [['full', 4], ['express-r', 6], ['express-b', 4], ['express-g', 6, { from: 3 }], ['short', 4, { to: 18 }]] }],
      [at(4, 6, 4, 6, 4, { ...light, short: 0 }), at(6, 6, 4, 6, 2, { ...few, short: 0 }), at(6, 6, 4, 6, 2, { ...few, full: 5, short: 0 })],
    ];
  })(),
  KY: (() => {
    /** 普通兩個方向第一班各在幾分；s 是區間車每小時幾班 */
    const at = (n: number, on: [number, number], s = 0, pm?: Record<string, number>): Way => ({ run: [['full', n, undefined, on], ...(s ? [['short', s] as Run] : [])], pm });
    return [
      [{ run: [['full', 5]] }, { run: [['full', 8]] }, { run: [['full', 4], ['short', 2]] }],
      [at(8, [1, 0]), at(4, [9, 2], 4), at(4, [9, 2], 2)],
      // 要接上每 7.5 分一班的神戸線，只有同樣一小時 8 班做得到，不同的是幾分開
      [at(8, [1, 2]), at(8, [2, 0]), at(8, [3, 1])],
      [at(8, [1, 2], 0, { full: 6 }), at(8, [2, 0], 0, { full: 6 }), at(8, [3, 1], 0, { full: 6 })],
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
