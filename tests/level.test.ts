import { describe, expect, it } from 'vitest';
import { advise } from '../src/core/evaluate.ts';
import { extrasMet } from '../src/core/goals.ts';
import { earned, price, spentOn } from '../src/core/trust.ts';
import type { Plan } from '../src/core/types.ts';
import { newTools, toolsAt, UNLOCKS } from '../src/core/unlock.ts';
import { PARAMS } from '../src/core/params.ts';
import { level } from '../src/data/level.ts';
import { tamsuiXinyi as line } from '../src/data/tamsuiXinyi.ts';
import { only, svc, plan, run } from './helpers.ts';

describe('關卡', () => {
  it('開局爆滿，沒有達成任何目標', () => {
    const { r, v } = run(level.start);
    expect(r.peak!.value).toBeGreaterThan(200);
    expect(v).toMatchObject({ achieved: 0, blocked: null });
  });
  it('第一步加開區間車就達成第一級', () => {
    const { r, v } = run(plan([svc('short'), svc('full')]));
    expect(v.achieved).toBe(1);
    expect(r.peak!.value).toBeGreaterThan(150);
  });
  it('加密區間車達成第二級；超過車輛上限則不成立', () => {
    expect(run(plan([svc('short', { perHour: 6 }), svc('full')])).v.achieved).toBe(2);
    expect(run(plan([svc('full', { perHour: 15 })])).v.blocked).toBe('fleet');
  });
  it('不開快車時，遠程時間到不了第三級', () => {
    for (const [f, s] of [[8, 6], [8, 8], [10, 5], [10, 6], [12, 3]]) expect(run(plan([svc('short', { perHour: s }), svc('full', { perHour: f })])).v.achieved).toBeLessThan(3);
  });
  it('照建議加待避線，快車就能達成第三級，而且當時的額度夠用', () => {
    let p = plan([svc('short', { perHour: 6 }), svc('full'), svc('express')]), hint: number[] = [], left = earned(level, 2, [], 0);
    expect(run(p).v.blocked).toBe('conflict');
    for (let k = 0; k < 3 && run(p).v.blocked; k++) {
      const a = advise(line, level, p, run(p).r, PARAMS, left, hint)!, i = a.stations[0];
      hint = a.stations.slice(1); left -= price(line, 'passing', i).total;
      p = { ...p, hardware: { ...p.hardware, passing: [...p.hardware.passing, i].sort((x, y) => x - y) } };
    }
    expect(left).toBeGreaterThanOrEqual(0);
    expect(run(p).v.achieved).toBe(3);
  }, 30000);
  it('第一次撞線時給至少兩個候選站，每站蓋下去都能達成第三級，但費用或效果不同', () => {
    const p = plan([svc('short', { perHour: 6 }), svc('full'), svc('express')]), l = advise(line, level, p, run(p).r, PARAMS, earned(level, 2, [], 0))!.sites.filter((s) => !s.left);
    expect(l.length).toBeGreaterThanOrEqual(2);
    for (const s of l) {
      const { r, v } = run({ ...p, hardware: { ...p.hardware, passing: [s.i] } });
      expect(v.achieved, line.stations[s.i].name).toBe(3);
      expect(r.peak!.value).toBeCloseTo(s.peak);
      expect(r.farMin).toBeCloseTo(s.far);
    }
    expect(new Set(l.map((s) => `${s.cost} ${Math.round(s.peak)} ${s.far.toFixed(1)}`)).size).toBe(l.length);
  }, 30000);
  it('第五級的提示可靠：留一處，另一處移到北投以北就能達成', () => {
    for (const keep of [13, 14, 16]) expect([22, 23, 24].filter((i) => run(plan([svc('short', { perHour: 4 }), svc('full'), svc('express')], [keep, i])).v.achieved === 5).length, line.stations[keep].name).toBeGreaterThanOrEqual(2);
  }, 30000);
  const A = only(0, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 21, 27), exp = (perHour: number, skip?: number[]) => svc('express', { perHour, ...(skip && { skip }) });
  const five = (short: number, full: number, fast: number, passing: number[], skip?: number[]) => plan([svc('short', { perHour: short }), svc('full', { perHour: full }), exp(fast, skip)], passing);
  const cost = (p: Plan) => spentOn(line, level.start.hardware, p.hardware);
  it('只用當時的額度，第三、四、五級都有至少三種解法', () => {
    const ways: [number, Plan[]][] = [
      [3, [five(6, 8, 2, [14]), five(6, 8, 2, [16], only(0, 2, 4, 7, 8, 9, 10, 11, 12, 15, 21, 27)), five(6, 8, 2, [13, 17], A)]],
      [4, [five(5, 8, 2, [13, 16]), five(5, 8, 2, [16, 19]), five(5, 8, 2, [13, 17], A)]],
      [5, [five(4, 8, 2, [13, 22]), five(4, 8, 2, [13, 23]), five(4, 6, 4, [13, 20], A), five(4, 8, 2, [13, 17], A)]],
    ];
    for (const [goal, l] of ways) for (const p of l) {
      expect(run(p).v.achieved, `${goal}：${p.hardware.passing}`).toBeGreaterThanOrEqual(goal);
      expect(cost(p)).toBeLessThanOrEqual(earned(level, goal - 1, [], 0));
    }
  }, 30000);
  it('三項進階要求各要不同的手段，拿到的額度都夠用', () => {
    const met = (p: Plan) => { const { r, v } = run(p); return extrasMet(level, v, r); }, long = (p: Plan): Plan => ({ ...p, hardware: { ...p.hardware, long: true } }), quad = (p: Plan, ...q: number[]): Plan => ({ ...p, hardware: { ...p.hardware, quad: q } });
    const far = five(3, 6, 6, [13, 17]), peak = long(five(6, 8, 2, [17, 24])), local = quad(five(3, 10, 2, [], A), 19, 20), both = long(five(3, 10, 2, [13, 17], A));
    expect(met(far)).toEqual(['far']);
    expect(met(peak)).toEqual(['peak']);
    expect(met(local)).toEqual(['local']);
    expect(met(both)).toEqual(['peak', 'local']); // 最後的挑戰
    for (const p of [far, peak, local, both]) expect(cost(p)).toBeLessThanOrEqual(earned(level, 5, [], 0));
  }, 30000);
  it('工具依達成的目標與疏運開放，一次只給一批', () => {
    expect([...toolsAt(0, false)]).toEqual([]);
    expect([...toolsAt(2, false)]).toEqual(['stops', 'express']);
    expect([...toolsAt(4, false)]).toEqual(['stops', 'express', 'times', 'surge']);
    expect(toolsAt(4, false, 1).has('gear')).toBe(true);
    expect(toolsAt(4, false, 1).has('platform')).toBe(false);
    expect(newTools({ best: 4, surges: 1 }, { best: 4, surges: 2 }).map((u) => u.tool)).toEqual(['platform']);
    expect(toolsAt(0, true).size).toBe(UNLOCKS.length);
  });
  it('相同輸入得到相同結果', () => {
    const p = plan([svc('full'), svc('short'), svc('express')], [15]);
    expect(run(p).r).toEqual(run(p).r);
  });
});
