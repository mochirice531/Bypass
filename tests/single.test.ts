import { describe, expect, it } from 'vitest';
import { evaluatePeriod } from '../src/core/day.ts';
import { waitOf } from '../src/core/goals.ts';
import { HOUR } from '../src/core/params.ts';
import { checkSingle, passes } from '../src/core/single.ts';
import type { Plan, Result, Train } from '../src/core/types.ts';
import { paramsOf } from '../src/core/params.ts';
import { LINES } from '../src/data/lines/index.ts';
import { KY } from '../src/data/lines/KY.ts';
import { make, WAYS, type Way } from './ways.ts';

const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR, am = (w: Way) => evaluatePeriod(KY, make(KY, w), 'am');
/** 每 5 秒看一次，兩站之間同時有幾班車 */
const most = (l: Train[], k: number) => Math.max(...Array.from({ length: HOUR / 5 }, (_, n) => l.filter((t) => t.run.slice(1).some((r, m) => Math.min(r.i, t.run[m].i) === k && mod(n * 5 - t.run[m].dep) < r.arr - t.run[m].dep)).length));
const best = (n: number, period: 'am' | 'pm' = 'am') => { const h = HOUR / n / 60; let w = Infinity; for (let u = 0; u < h; u++) for (let d = 0; d < h; d++) { const p = make(KY, { run: [['full', n, undefined, [u, d]]] }), r = evaluatePeriod(KY, p, period); if (!r.conflicts.length && r.fleet <= KY.level.fleet) w = Math.min(w, waitOf(KY.lineOf(period), r)); } return w; };

describe('單線', () => {
  it('只有甲陽線是單線，其他路線不經過這一套計算', () => {
    expect(Object.values(LINES).filter((d) => d.line.single).map((d) => d.id)).toEqual(['KY']);
  });
  it('每一種解法，兩站之間同時最多一班車', () => {
    for (const w of WAYS.KY!.flat()) { const r = am(w); expect(r.conflicts, JSON.stringify(w)).toEqual([]); for (const k of [0, 1]) expect(most(r.trains, k), JSON.stringify(w)).toBe(1); }
  });
  it('交會只發生在有兩股軌道的苦楽園口', () => {
    const r = am({ run: [['full', 8]] }), l = passes(KY.line, r.trains);
    expect(l.length).toBe(8); expect(new Set(l.map((x) => x.i))).toEqual(new Set([1]));
  });
  it('對向的車同時開進同一段，會標成撞線', () => {
    const run = (dir: 1 | -1, i: number[]): Train => ({ service: 0, dir, run: i.map((x, n) => ({ i: x, arr: n * 100, dep: n * 100 + (n && n < 2 ? 25 : 0), stops: true })) });
    const l = checkSingle(KY.line, KY.level.start, [run(1, [0, 1]), run(-1, [1, 0])], paramsOf(KY.line));
    expect(l.some((c) => c.kind === 'single' && c.at === 0)).toBe(true);
  });
  it('班次太多時，不是撞線就是車不夠', () => {
    const r: Result = am({ run: [['full', 12]] });
    expect(r.conflicts.length > 0 || r.fleet > KY.level.fleet).toBe(true);
  }, 30000);
  it('早上和神戸線一樣一小時 8 班最好接；多開一班反而更差', () => {
    const [w8, w9, w6] = [best(8), best(9), best(6)];
    expect(w8).toBeLessThan(1); expect(w9).toBeGreaterThan(w8 + 1); expect(w6).toBeGreaterThan(w8 + 1);
  }, 60000);
  it('傍晚神戸線改成每 10 分，換成一小時 6 班才接得上', () => {
    const pm = (n: number) => { const p: Plan = make(KY, { run: [['full', 8, undefined, [1, 2]]], pm: { full: n } }); return waitOf(KY.lineOf('pm'), evaluatePeriod(KY, p, 'pm')); };
    expect(pm(6)).toBeLessThanOrEqual(1.8); for (const n of [5, 7, 8]) expect(pm(n), `${n} 班`).toBeGreaterThan(3);
  }, 30000);
});
