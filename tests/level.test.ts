import { describe, expect, it } from 'vitest';
import { advise, bestSite } from '../src/core/evaluate.ts';
import { extrasMet, judge, partsOf } from '../src/core/goals.ts';
import { earned } from '../src/core/trust.ts';
import type { Plan } from '../src/core/types.ts';
import { newTools, toolsAt, UNLOCKS } from '../src/core/unlock.ts';
import { PARAMS } from '../src/core/params.ts';
import { lineOf } from './R.ts';
import { course, level } from './R.ts';
import { at, cost, day, mix } from './day.ts';

const M = { many: true }, L = { long: true };
const say = (p: Plan) => `${p.services.map((s) => `${s.id}${s.departs[0].length}`)} ${p.hardware.passing}`;
const morning = (p: Plan) => at(p, 'am').v;

describe('早尖峰的目標', () => {
  it('開局爆滿，沒有達成任何目標；第一步加開區間車就達成第一級', () => {
    const { r, v } = at(level.start, 'am');
    expect(r.peak!.value).toBeGreaterThan(230);
    expect(v).toMatchObject({ achieved: 0, blocked: null });
    expect(morning(mix(6, 4, 0)).achieved).toBe(1);
  });
  it('只加全程車，車輛會不夠；不開快車到不了第三級', () => {
    expect(morning(mix(15, 0, 0)).blocked).toBe('fleet');
    for (const [f, s] of [[8, 6], [8, 8], [10, 5], [12, 2]]) expect(morning(mix(f, s, 0)).achieved).toBeLessThan(3);
  }, 30000);
  const ways: [number, Plan[]][] = [
    [1, [mix(6, 3, 0), mix(6, 4, 0), mix(8, 2, 0), mix(8, 3, 0)]],
    [2, [mix(8, 4, 0), mix(8, 5, 0), mix(10, 3, 0), mix(10, 4, 0)]],
    [3, [mix(8, 4, 2, [16]), mix(8, 4, 2, [17]), mix(8, 4, 2, [19]), mix(8, 6, 2, [14])]],
    [4, [mix(8, 2, 2, [16]), mix(8, 2, 2, [19]), mix(6, 6, 2, [16]), mix(10, 0, 2, [14], M), mix(6, 4, 3, [17], M)]],
    [5, [mix(6, 3, 3, [16]), mix(6, 3, 3, [17]), mix(6, 5, 2, [13, 17]), mix(6, 2, 4, [16, 19], M), mix(8, 2, 2, [19], M)]],
  ];
  it.each(ways)('第 %i 級至少三種解法，當時的額度都夠用', (goal, l) => {
    expect(l.length).toBeGreaterThanOrEqual(3);
    for (const p of l) { expect(morning(p).achieved, say(p)).toBeGreaterThanOrEqual(goal); expect(cost(p)).toBeLessThanOrEqual(earned(course, goal - 1, [], 0)); }
  }, 30000);
});

describe('晚尖峰的目標', () => {
  it('同一份班表照同一份時刻行駛：沿用時不會因為換了時段而撞線', () => {
    for (const p of [mix(6, 4, 4, [13, 23]), mix(8, 4, 2, [13, 17]), mix(8, 3, 2, [16])]) for (const id of ['noon', 'pm', 'night'] as const) expect(at(p, id).v.blocked, `${say(p)} ${id}`).toBeNull();
  }, 30000);
  it('早上的五級解法，直接沿用有的過得去、有的過不去', () => {
    const l = [mix(6, 3, 3, [16]), mix(6, 3, 3, [17]), mix(6, 5, 2, [13, 17]), mix(6, 2, 4, [16, 19], M), mix(8, 2, 2, [19], M), mix(6, 3, 3, [16], M)].map((p) => day(p).v);
    expect(l.every((v) => v.achieved >= 5)).toBe(true);
    const bad = l.filter((v) => v.achieved === 5);
    expect(bad.length).toBeGreaterThanOrEqual(2); expect(bad.length).toBeLessThanOrEqual(3);
    for (const v of bad) expect(v).toMatchObject({ at: 'pm', blocked: null });
  }, 30000);
  it('過不去的，只改傍晚的班距就能達成', () => {
    for (const p of [mix(6, 3, 3, [16], { pm: { short: 4, express: 2 } }), mix(8, 2, 2, [19], { ...M, pm: { short: 3 } })]) expect(day(p).v.achieved, say(p)).toBeGreaterThanOrEqual(6);
  }, 30000);
  it('最後一級至少三種解法，早尖峰的成績不受影響', () => {
    for (const p of [mix(6, 3, 3, [16], { pm: { full: 8, express: 2 } }), mix(6, 3, 3, [17], { pm: { full: 8, express: 2 } }), mix(6, 5, 2, [13, 17], { pm: { express: 3 } }), mix(8, 2, 2, [19], { ...M, pm: { short: 3 } }), mix(6, 2, 4, [16, 19], { ...M, pm: { short: 3 } })]) {
      const { am, v, cost: c } = day(p);
      expect(v.achieved, say(p)).toBe(7);
      expect(am.v.achieved).toBe(5);
      expect(c).toBeLessThanOrEqual(earned(course, 6, [], 0));
    }
  }, 30000);
});

describe('玩家會走的路', () => {
  it('加快車後照候選站蓋待避線，就能達成第三級，額度夠用', () => {
    for (const [f, s] of [[8, 4], [8, 6]]) {
      let p = mix(f, s, 2), hint: number[] = [], left = earned(course, 2, [], 0);
      for (let k = 0; k < 3; k++) {
        const { r, v } = at(p, 'am');
        if (v.blocked !== 'conflict') break;
        const a = advise(lineOf('am'), level, p, r, PARAMS, left, hint)!;
        expect(a, say(p)).toBeTruthy();
        hint = a.stations.slice(1);
        const next = mix(f, s, 2, [...p.hardware.passing, a.stations[0]].sort((x, y) => x - y));
        left = earned(course, 2, [], 0) - cost(next); p = next;
      }
      expect(left, say(p)).toBeGreaterThanOrEqual(0);
      expect(morning(p).achieved, `${say(p)} ${morning(p).message}`).toBeGreaterThanOrEqual(3);
    }
  }, 30000);
});

describe('候選站的提示', () => {
  it('照亮蓋了就解得開的站，同樣解得開時挑便宜的；都解不開時挑剩最少的', () => {
    const p = mix(8, 4, 2), { r } = at(p, 'am'), a = advise(lineOf('am'), level, p, r, PARAMS, earned(course, 2, [], 0))!, lit = bestSite(a.sites)!;
    expect(a.sites.some((s) => s.left > 0)).toBe(true); // 真的有蓋了也解不開的候選站
    expect(lit.left).toBe(0);
    expect(lit.cost).toBe(Math.min(...a.sites.filter((s) => !s.left).map((s) => s.cost)));
    expect(bestSite([{ i: 1, left: 3, peak: 9, far: 9, cost: 1 }, { i: 2, left: 2, peak: 9, far: 9, cost: 2 }])!.i).toBe(2);
    expect(bestSite([])).toBeUndefined();
  }, 30000);
});

describe('進階要求與工具', () => {
  it('三項進階要求各有做法，額度夠用；七級的班表不會順便達成', () => {
    const cases: [string, Plan][] = [['far', mix(6, 4, 6, [13, 17], M)], ['peak', mix(8, 6, 2, [14], L)], ['local', mix(10, 3, 2, [16, 19], M)]];
    for (const [id, p] of cases) { const { am, pm, cost: c } = day(p); expect(pm.v.blocked, id).toBeNull(); expect(extrasMet(level, am.v, am.r)).toContain(id); expect(c).toBeLessThanOrEqual(earned(course, 7, [], 0)); }
    for (const p of [mix(6, 3, 3, [16]), mix(8, 2, 2, [19], M)]) { const { r, v } = at(p, 'am'); expect(extrasMet(level, v, r)).toEqual([]); }
  }, 30000);
  it('工具依達成的目標與疏運開放，一次只給一批', () => {
    expect([...toolsAt(0, false)]).toEqual([]);
    expect([...toolsAt(2, false)]).toEqual(['stops', 'express']);
    expect([...toolsAt(4, false)]).toEqual(['stops', 'express', 'times', 'surge']);
    expect([...toolsAt(5, false)]).toEqual(['stops', 'express', 'times', 'surge', 'day']);
    expect(toolsAt(7, false).has('works')).toBe(true);
    expect(toolsAt(4, false, 1).has('gear')).toBe(true);
    expect(newTools({ best: 4, surges: 1 }, { best: 4, surges: 2 }).map((u) => u.tool)).toEqual(['platform']);
    expect(toolsAt(0, true).size).toBe(UNLOCKS.length);
  });
});

describe('目標字卡逐項列出的條件', () => {
  it('和計分一致：做到第幾級，前面各級的條件就全部成立，下一級至少有一項不成立', () => {
    for (const p of [level.start, mix(6, 4, 0), mix(8, 4, 0), mix(8, 4, 2, [16])]) {
      const { r, v } = at(p, 'am'), all = level.goals.map((g) => partsOf(lineOf('am'), level, r, g).every((x) => x.ok));
      expect(v.blocked).toBeNull(); expect(all.slice(0, v.achieved).every(Boolean)).toBe(true); expect(all[v.achieved] ?? false).toBe(false);
    }
  }, 30000);
  it('每個條件分開判斷：預備車夠了，坐車太久的那一項照樣不成立', () => {
    const { r } = at(mix(8, 4, 0), 'am'), g = { peak: 999, far: 1, reserve: 1, trust: 0, teach: '' };
    expect(partsOf(lineOf('am'), level, r, g).map((x) => [x.kind, x.ok])).toEqual([['peak', true], ['far', false], ['reserve', true]]);
    expect(judge(lineOf('am'), { ...level, goals: [g] }, mix(8, 4, 0), r)).toMatchObject({ achieved: 0, blocked: null });
  }, 30000);
});
