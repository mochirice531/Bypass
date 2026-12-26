import { beforeAll, describe, expect, it } from 'vitest';
import { setRate } from '../src/core/day.ts';
import { aim, makeSide, move, partOf, poolOf, type Pair, type Part, type Side } from '../src/core/joint.ts';
import { callOf } from '../src/core/surge.ts';
import { JOINTS_EVENTS } from '../src/data/joint.ts';
import { LINES } from '../src/data/lines/index.ts';
import { make, WAYS } from './ways.ts';

const e = JOINTS_EVENTS.find((v) => v.id === 'yodogawa-city')!, M = 60, OFF = [-1.5, 0, 1.5], MAX = 7;
/** [第幾種做完全部目標的班表, 夜間另外改的班次] */
const PLANS: Record<'KB' | 'TZ', [number, Record<string, number>][]> = {
  KB: [[0, {}], [0, { short: 6 }], [1, { short: 8 }], [2, {}], [2, { short: 4 }]],
  TZ: [[0, {}], [0, { full: 2 }], [1, {}], [1, { short: 3 }], [2, {}], [2, { short: 5 }]],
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

describe('城市事件：淀川煙火', () => {
  const sides: Record<'KB' | 'TZ', Side[]> = { KB: [], TZ: [] }, odds: Record<'KB' | 'TZ', number[][]> = { KB: [], TZ: [] };
  beforeAll(() => {
    for (const id of ['KB', 'TZ'] as const) PLANS[id].forEach(([w, rates], k) => {
      const def = LINES[id]!, s = (sides[id][k] = makeSide(def, e, Object.entries(rates).reduce((q, [x, n]) => setRate(q, 'night', x, n), make(def, WAYS[id]!.at(-1)![w]))));
      odds[id][k] = Array.from({ length: MAX + 1 }, (_, n) => OFF.filter((v) => player(s, n, v)).length / OFF.length);
    });
  }, 60000);
  const pairs = () => PLANS.KB.flatMap((a, x) => PLANS.TZ.map((b, y) => {
    const pair: Pair<Side> = [sides.KB[x], sides.TZ[y]], pool = Math.min(MAX, poolOf(e, pair)), row = Array.from({ length: pool + 1 }, (_, k) => Math.min(odds.KB[x][k], odds.TZ[y][pool - k]));
    return { name: `神戸線 ${JSON.stringify(a)} 配宝塚線 ${JSON.stringify(b)}`, pair, pool, ok: row.flatMap((v, k) => (v >= 0.5 ? [k] : [])) };
  }));
  it('不派車一定失敗', () => { for (const p of pairs()) expect(p.pair.some((s) => s.alone.fail), p.name).toBe(true); });
  it('大多數的班表有解；最好的分法跟著夜間班次變', () => {
    const list = pairs(), can = list.filter((p) => p.ok.length), lead = can.map((p) => Math.sign(p.ok[p.ok.length >> 1] * 2 - p.pool));
    expect(can.length).toBeGreaterThanOrEqual(list.length * 0.8);
    expect(lead).toContain(1); expect(lead).toContain(-1);
    for (let q = 0; q <= 10; q++) expect(can.filter((p) => p.ok.includes(Math.round((p.pool * q) / 10))).length, `固定 ${q * 10}%`).toBeLessThan(can.length);
  });
  it('過關的派法移動 1 分鐘，大多還是過關', () => {
    let all = 0, ok = 0;
    for (const id of ['KB', 'TZ'] as const) for (const s of sides[id]) { const p = player(s, MAX, 0); p?.xs.forEach((x, k) => { for (const by of [-M, M]) { const c = move(p, k, callOf(p.base, x).arr + by, 0); if (c && 'part' in c) { all++; if (!c.part.out.fail) ok++; } } }); }
    expect(all).toBeGreaterThan(20); expect(ok / all).toBeGreaterThanOrEqual(0.75);
  });
});
