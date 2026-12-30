import { describe, expect, it } from 'vitest';
import { checks } from '../src/core/check.ts';
import { evaluatePeriod, setRate, withoutService } from '../src/core/day.ts';
import { setEnd } from '../src/core/edit.ts';
import { judge } from '../src/core/goals.ts';
import { makeFlow } from '../src/core/live.ts';
import { FLIP, keepMates, kindsIn, mateLinks, SLACK } from '../src/core/mates.ts';
import { withService } from '../src/core/services.ts';
import { perHour } from '../src/core/timetable.ts';
import type { Plan } from '../src/core/types.ts';
import { KK } from '../src/data/lines/KK.ts';
import { KK_FORK } from '../src/data/stations/KK.ts';
import { make } from './ways.ts';

const join = { couple: { at: 21, cars: 4, side: 'to' as const } }, hw = { passing: [2, 4, 7, 8, 10, 13, 16, 18, 20, 21, 25, 28, 31, 34] }, YOKOHAMA = 24, AIRPORT = 42;
const plan = make(KK, { run: [['express', 8, join], ['full', 6], ['express-h', 6], ['express-y', 4], ['express-w', 4]], hw }), r = evaluatePeriod(KK, plan, 'am');
const L = KK.line, half = (p: Plan, id: string) => p.services.find((s) => s.id === id)!;

describe('横浜和羽田之間的直達車', () => {
  it('每一班開進京急蒲田的車，換方向後都接得上另一半，不撞線，過得了第 3 級', () => {
    const l = mateLinks(plan, r.trains);
    expect(l).toHaveLength(8); expect(new Set(l.map((x) => x.leave)).size).toBe(8);
    for (const x of l) { expect(x.wait).toBeGreaterThanOrEqual(FLIP); expect(x.wait).toBeLessThanOrEqual(FLIP + SLACK); const end = r.trains[x.arrive].run.at(-1)!; expect(end.dep - end.arr).toBe(x.wait); }
    expect(judge(L, KK.level, plan, r)).toMatchObject({ achieved: 3, blocked: null });
  });
  it('有人坐到底不換車，花的時間和換車差不多；一般的班表沒有這個數字', () => {
    const old = evaluatePeriod(KK, make(KK, { run: [['express', 8, join], ['full', 6], ['express-h', 6]], hw }), 'am');
    expect(r.across!.direct).toBeGreaterThan(3000); expect(old.across).toBeUndefined();
    expect(Math.abs(r.up.time[YOKOHAMA][AIRPORT] - old.up.time[YOKOHAMA][AIRPORT])).toBeLessThan(60);
    // 沒有人憑空消失：坐到底加上換車的人，班次改變時總數不變
    const few = evaluatePeriod(KK, make(KK, { run: [['express', 8, join], ['full', 6], ['express-h', 6], ['express-y', 2], ['express-w', 2]], hw }), 'am');
    expect(few.across!.direct + few.across!.change).toBeCloseTo(r.across!.direct + r.across!.change, 0);
    expect(few.across!.direct).toBeLessThan(r.across!.direct);
  });
  it('畫面上的車：到站的人留在車上，接續那一班載著他們開走', () => {
    const f = makeFlow(L, plan, r), all = f.rides.filter((x) => x.stay !== undefined), sum = (d: number) => all.filter((x) => x.dir === d).reduce((a, x) => a + x.stay!, 0);
    expect(all).toHaveLength(16); expect(sum(-1)).toBeCloseTo(sum(1), 3); expect(sum(1)).toBeCloseTo(r.across!.direct, 0);
  });
  it('一次加兩半、算一種車；改班次、長度、停開與刪除都一起變', () => {
    const p = withService(KK, KK.level.start, 'express-y').plan, set = (id: string, patch: object) => keepMates(L, p, { ...p, services: p.services.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
    expect(p.services).toHaveLength(KK.level.start.services.length + 2); expect(kindsIn(p.services)).toBe(KK.level.start.services.length + 1);
    for (const [a, b] of [['express-y', 'express-w'], ['express-w', 'express-y']]) {
      expect(half(set(a, { departs: perHour(5) }), b).departs[0]).toHaveLength(5); expect(half(set(a, { cars: 6 }), b).cars).toBe(6);
      const night = keepMates(L, p, setRate(p, 'night', a, 0)); expect(night.times!.night).toMatchObject({ [a]: 0, [b]: 0 });
      expect(keepMates(L, night, setRate(night, 'night', b, null)).times?.night?.[a]).toBeUndefined();
      expect(kindsIn(keepMates(L, p, withoutService(p, a)).services)).toBe(KK.level.start.services.length); expect(keepMates(L, p, withoutService(p, a)).services.some((s) => s.mate)).toBe(false);
    }
  });
  it('訖站可以改，但兩半不能開進同一條支線，起站也離不開京急蒲田', () => {
    const p = withService(KK, KK.level.start, 'express-y').plan, end = (id: string, side: 'from' | 'to', i: number) => half(keepMates(L, p, { ...p, services: p.services.map((s) => (s.id === id ? setEnd(s, side, i, L) : s)) }), id);
    expect(end('express-y', 'to', 21).to).toBe(21); expect(end('express-y', 'to', AIRPORT).to).toBe(36); expect(end('express-y', 'from', 0).from).toBe(KK_FORK);
  });
  it('存檔讀得回來；只剩一半、班次不同的不收，計算時當成普通的車', () => {
    const c = checks(KK), y = half(plan, 'express-y'), odd = { ...plan, services: plan.services.map((s) => (s === y ? { ...s, departs: perHour(3) } : s)) };
    expect(c.plan(plan)).toBe(true); expect(c.plan(odd)).toBe(false); expect(c.plan({ ...plan, services: plan.services.filter((s) => s !== y) })).toBe(false);
    expect(evaluatePeriod(KK, odd, 'am').across).toBeUndefined();
  });
});
