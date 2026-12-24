import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/core/evaluate.ts';
import { extrasMet, judge } from '../src/core/goals.ts';
import { makeFlow, nextTrains } from '../src/core/live.ts';
import { PARAMS } from '../src/core/params.ts';
import { earned, spentOn } from '../src/core/trust.ts';
import type { Plan } from '../src/core/types.ts';
import { SCENARIOS } from '../src/data/scenarios.ts';
import { only, plan, svc } from './helpers.ts';

const MANY = only(0, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 21, 27);
/** 全程車、區間車、快車每小時幾班；many：快車多停幾站 */
const p = (full: number, short: number, fast: number, passing: number[] = [], o: { many?: boolean; long?: boolean; quad?: number[] } = {}): Plan => {
  const v = plan([...(short ? [svc('short', { perHour: short })] : []), svc('full', { perHour: full }), ...(fast ? [svc('express', { perHour: fast, ...(o.many && { skip: MANY }) })] : [])], passing);
  return { ...v, hardware: { ...v.hardware, long: !!o.long, quad: o.quad ?? [] } };
};
const M = { many: true }, L = { long: true }, ML = { many: true, long: true };
type Way = [number, Plan[]];
const CASES: { id: 'am' | 'pm'; ways: Way[]; extras: Record<string, Plan[]> }[] = [
  { id: 'am',
    ways: [[1, [p(8, 4, 0), p(10, 3, 0), p(8, 5, 0)]], [2, [p(8, 5, 0), p(10, 4, 0), p(10, 5, 0), p(12, 2, 0)]], [3, [p(8, 6, 2, [14]), p(8, 4, 2, [13, 17]), p(8, 4, 2, [13, 20], M)]], [4, [p(8, 4, 2, [13, 23]), p(8, 4, 2, [13, 17]), p(8, 4, 2, [13, 20], M)]], [5, [p(8, 3, 2, [14]), p(6, 4, 4, [13, 23]), p(6, 6, 2, [14]), p(8, 4, 2, [13, 17], M)]]],
    extras: { far: [p(6, 4, 6, [13, 17], M)], peak: [p(8, 6, 2, [14], L), p(8, 6, 2, [13, 17], ML)], local: [p(10, 3, 2, [16, 19], M)] } },
  { id: 'pm',
    ways: [[1, [p(8, 4, 0), p(10, 3, 0), p(8, 5, 0)]], [2, [p(8, 5, 0), p(10, 4, 0), p(10, 5, 0), p(12, 2, 0)]], [3, [p(8, 4, 2, [14]), p(8, 3, 2, [14]), p(6, 6, 2, [16, 24])]], [4, [p(8, 4, 2, [14]), p(8, 4, 2, [13, 23]), p(8, 4, 2, [16, 24])]], [5, [p(8, 3, 2, [14]), p(8, 4, 2, [16, 19]), p(6, 4, 4, [16, 24]), p(8, 4, 2, [13, 17], M)]]],
    extras: { far: [p(6, 4, 6, [13, 17], M)], peak: [p(8, 6, 2, [13, 17], L), p(10, 3, 2, [13, 17], ML)], local: [p(10, 3, 2, [16, 19], M)] } },
];

describe.each(CASES)('真實客流 $id', ({ id, ways, extras }) => {
  const { line, level, real } = SCENARIOS[id], n = line.stations.length;
  const run = (x: Plan) => { const r = evaluate(line, level, x, PARAMS); return { r, v: judge(line, level, x, r), cost: spentOn(line, level.start.hardware, x.hardware) }; };
  it('進站、轉入與上車人數對得起來，出站也是；只有轉乘站有轉乘人數', () => {
    expect(real!.od).toHaveLength(n);
    line.stations.forEach((s, i) => {
      expect(real!.od[i]).toHaveLength(n);
      expect(real!.od[i][i]).toBe(0);
      const on = real!.od[i].reduce((a, b) => a + b, 0), off = real!.od.reduce((a, r) => a + r[i], 0);
      // 每一格都取整數，合計可能差幾十人
      expect(Math.abs(s.inn + real!.tin[i] - on)).toBeLessThan(20);
      expect(Math.abs(s.out + real!.tout[i] - off)).toBeLessThan(20);
    });
    expect(line.stations.filter((s) => s.transfer).map((s) => s.name)).toEqual(['大安', '東門', '中正紀念堂', '台北車站', '中山', '民權西路', '北投']);
  });
  it('開局比第一級擠，而且班表成立', () => { const { r, v } = run(level.start); expect(v).toMatchObject({ achieved: 0, blocked: null }); expect(r.peak!.value).toBeLessThan(200); });
  it.each(ways)('第 %i 級至少三種解法，當時的額度都夠用', (goal, l) => {
    for (const x of l) { const { r, v, cost } = run(x); expect(v.achieved, `${x.services.map((s) => s.departs[0].length)} ${x.hardware.passing}：${Math.round(r.peak!.value)}% ${r.farMin.toFixed(1)} 分 ${v.message}`).toBeGreaterThanOrEqual(goal); expect(cost).toBeLessThanOrEqual(earned(level, goal - 1, [], 0)); }
  }, 30000);
  it('不開快車到不了第三級', () => { for (const [f, s] of [[8, 6], [8, 8], [10, 5], [12, 3]]) expect(run(p(f, s, 0)).v.achieved).toBeLessThan(3); }, 30000);
  it('三項進階要求都做得到，而且五級的班表不會順便達成', () => {
    for (const [k, l] of Object.entries(extras)) for (const x of l) { const { r, v, cost } = run(x); expect(extrasMet(level, v, r), `${k} ${Math.round(r.peak!.value)}% ${r.farMin.toFixed(1)} ${r.localMin.toFixed(1)}`).toContain(k); expect(cost).toBeLessThanOrEqual(earned(level, 5, [], 0)); }
    for (const x of ways[4][1]) { const { r, v } = run(x); expect(extrasMet(level, v, r)).toEqual([]); }
  }, 30000);
});

describe('接下來的班車', () => {
  const { line, level } = SCENARIOS.packed, r = evaluate(line, level, level.start, PARAMS), flow = makeFlow(line, level.start, r);
  it('依到站先後列出兩班，停站中的車算已到站，終點站不列', () => {
    const x = r.trains.find((t) => t.dir === -1)!.run.find((v) => v.i === 9)!;
    expect(nextTrains(flow, -1, 9, x.arr - 60)[0].wait).toBeCloseTo(60);
    expect(nextTrains(flow, -1, 9, x.dep - 1)[0].wait).toBe(0);
    for (let t = 0; t < 3600; t += 97) { const l = nextTrains(flow, -1, 9, t + 7200); expect(l).toHaveLength(2); expect(l[0].wait).toBeLessThanOrEqual(l[1].wait); expect(l[0].wait).toBeLessThan(600); expect(l[0].to).toBe(0); }
    expect(nextTrains(flow, -1, 0, 0)).toEqual([]);
  });
  it('每小時只有一班時，也列出下一小時的那班', () => {
    const one = { ...flow, rides: [flow.rides.find((v) => v.dir === -1)!] }, l = nextTrains(one, -1, 9, 100);
    expect(l[1].wait - l[0].wait).toBeCloseTo(3600);
  });
});
