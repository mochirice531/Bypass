import { beforeAll, describe, expect, it } from 'vitest';
import { setRate } from '../src/core/day.ts';
import { aim, combine, firstSplit, jointOutcome, makeSide, move, partOf, poolOf, rescue, shareOf, unitsOf, type Pair, type Part, type Side } from '../src/core/joint.ts';
import { callOf, fullOf, holds, plain } from '../src/core/surge.ts';
import { JOINTS_EVENTS } from '../src/data/joint.ts';
import { LINES } from '../src/data/lines/index.ts';
import { make, WAYS } from './ways.ts';

const e = JOINTS_EVENTS.find((v) => v.id === 'sunrise-city')!, M = 60, OFF = [-1.5, 0, 1.5], MAX = 5;
/** [第幾種做完全部目標的班表, 夜間另外改的班次] */
const PLANS: Record<'KK' | 'DS', [number, Record<string, number>][]> = {
  KK: [[0, {}], [0, { 'express-k': 5 }], [1, {}], [1, { express: 4 }], [2, {}]],
  DS: [[0, {}], [1, {}], [1, { full: 6 }], [2, {}], [3, { full: 4, express: 4 }]],
};
/** 看過上一次黑線的玩家：每次在月台快滿的幾分鐘前補一組，直到過關或車用完。off 是沒有算準的分鐘 */
function player(s: Side, n: number, off: number): Part | null {
  let p = partOf(s, n);
  while (p.out.fail) {
    const f = p.out.fail, at = (f.kind === 'late' ? p.base.event.end - 8 * M : f.t - p.base.event.grace) + off * M, next = [2.5, 5, 0].map((k) => aim(p, at - k * M, 0)).find((c) => 'part' in c);
    if (!next || !('part' in next)) return null;
    p = next.part;
  }
  return p;
}

describe('元旦清晨：車能拆能接', () => {
  const sides: Record<'KK' | 'DS', Side[]> = { KK: [], DS: [] }, odds: Record<'KK' | 'DS', number[][]> = { KK: [], DS: [] };
  beforeAll(() => {
    for (const id of ['KK', 'DS'] as const) PLANS[id].forEach(([w, rates], k) => {
      const def = LINES[id]!, s = (sides[id][k] = makeSide(def, e, Object.entries(rates).reduce((q, [x, n]) => setRate(q, 'night', x, n), make(def, WAYS[id]!.at(-1)![w]))));
      odds[id][k] = Array.from({ length: MAX + 1 }, (_, n) => OFF.filter((v) => player(s, n, v)).length / OFF.length);
    });
  }, 60000);
  const pairs = () => PLANS.KK.flatMap((a, x) => PLANS.DS.map((b, y) => {
    const pair: Pair<Side> = [sides.KK[x], sides.DS[y]], pool = poolOf(e, pair), row = Array.from({ length: Math.min(MAX, Math.floor(pool / 2)) + 1 }, (_, k) => Math.min(odds.KK[x][k], odds.DS[y][Math.min(MAX, shareOf(e, pool, k)[1])]));
    return { name: `本線 ${JSON.stringify(a)} 配大師線 ${JSON.stringify(b)}`, pair, pool, ok: row.flatMap((v, k) => (v >= 0.5 ? [k] : [])) };
  }));
  it('本線一組 8 節，大師線一組 4 節，合計用節算', () => {
    expect(shareOf(e, 7, 2)).toEqual([2, 3]); expect(unitsOf(e, [2, 3])).toBe(7); expect(shareOf({}, 7, 2)).toEqual([2, 5]);
    const s = [{ saved: 36 }, { saved: 18 }] as Pair<{ saved: number }>; expect(poolOf(e, s)).toBe(6); expect(firstSplit(e, s)).toEqual([2, 2]);
    expect(fullOf(sides.KK[0].base)).toBeCloseTo(fullOf(sides.DS[0].base) * 2, 0);
  });
  it('8 節的預備車只照停得下的車種行駛', () => {
    const b = sides.KK[0].base, s = b.services.find((v) => v.id === plain(b, 1))!;
    expect(s).toBeTruthy(); expect(holds(b, s)).toBe(true); expect(holds(b, b.services.find((v) => v.id === 'full')!)).toBe(false);
  });
  it('兩條線站數不同，查到沒有的站不會出錯', () => { expect(sides.DS[0].alone.platform(24, 0)).toBe(0); expect(sides.KK[0].alone.platform(24, 0)).toBeGreaterThan(0); });
  it('不派車一定失敗', () => { for (const p of pairs()) expect(p.pair.some((s) => s.alone.fail), p.name).toBe(true); });
  it('大多數的班表有解；最好的分法跟著夜間班次變', () => {
    const list = pairs(), can = list.filter((p) => p.ok.length);
    expect(can.length, JSON.stringify(list.map((p) => [p.pool, p.ok]))).toBeGreaterThanOrEqual(list.length * 0.8);
    for (let k = 0; k <= MAX; k++) expect(can.filter((p) => p.ok.includes(k)).length, `本線固定 ${k} 組`).toBeLessThan(can.length);
    for (let q = 0; q <= 10; q++) expect(can.filter((p) => p.ok.includes(Math.round((p.pool * q) / 20))).length, `固定 ${q * 10}%`).toBeLessThan(can.length);
  });
  it('照建議排得完，用掉的車不超過能分的', () => {
    const p = pairs()[0], refs = p.pair.map((s) => { const g = rescue({ ...s.base, reserve: 6 }); for (;;) { const r = g.next(); if (r.done) return r.value; } }) as Parameters<typeof combine>[2], c = combine(e, p.pair, refs)!;
    expect(c).not.toBeNull(); const o = jointOutcome(e, c.parts);
    expect(o.fail).toBeNull(); expect(o.used).toBeLessThanOrEqual(p.pool); expect(unitsOf(e, c.split)).toBeLessThanOrEqual(p.pool);
  }, 60000);
  it('過關的派法移動 1 分鐘，大多還是過關', () => {
    let all = 0, ok = 0;
    for (const id of ['KK', 'DS'] as const) for (const s of sides[id]) { const p = player(s, MAX, 0); p?.xs.forEach((x, k) => { for (const by of [-M, M]) { const c = move(p, k, callOf(p.base, x).arr + by, 0); if (c && 'part' in c) { all++; if (!c.part.out.fail) ok++; } } }); }
    expect(all).toBeGreaterThan(10); expect(ok / all).toBeGreaterThanOrEqual(0.75);
  }, 60000);
});
