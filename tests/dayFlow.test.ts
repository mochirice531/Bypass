import { describe, expect, it } from 'vitest';
import { crowdOf, differs, evaluateHour, planAt, setRate, withoutService } from '../src/core/day.ts';
import { makeFlow, nextTrains } from '../src/core/live.ts';
import { DAY, HOURS, PERIODS, periodAt } from '../src/data/periods.ts';
import { lineAt, R } from './R.ts';
import { level } from './R.ts';
import { FLOWS } from '../src/data/realFlow.ts';
import { at, mix } from './day.ts';

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
describe('一整天的客流', () => {
  it('每小時一張，時段接得起來；倍率只在 0.85 到 1.15 之間', () => {
    expect(FLOWS.map((f) => f.hour)).toEqual(HOURS);
    PERIODS.forEach((p, k) => { expect(p.from).toBe(k ? PERIODS[k - 1].to : DAY.from); expect(p.hour).toBeGreaterThanOrEqual(p.from); expect(p.hour).toBeLessThan(p.to); const v = R.scale?.[p.id] ?? 1; expect(v).toBeGreaterThanOrEqual(0.85); expect(v).toBeLessThanOrEqual(1.15); });
  });
  it('倍率不改變各站之間的比例；進站、轉入與上車人數對得起來', () => {
    for (const h of HOURS) {
      const f = FLOWS.find((x) => x.hour === h)!, l = lineAt(h), k = R.scale?.[periodAt(h).id] ?? 1;
      l.stations.forEach((s, i) => {
        expect(f.od[i][i]).toBe(0);
        l.od![i].forEach((v, j) => expect(v).toBeCloseTo(f.od[i][j] * k));
        // 每一格都取整數，合計可能差幾十人
        expect(Math.abs(s.inn + f.tin[i] * k - sum(l.od![i]))).toBeLessThan(20);
      });
    }
    expect(lineAt(8).stations.filter((s) => s.transfer).map((s) => s.name)).toEqual(['大安', '東門', '中正紀念堂', '台北車站', '中山', '民權西路', '北投']);
  });
  it('早上往市區、傍晚往淡水比較擠；代表的小時是尖峰時段裡最擠的', () => {
    const p = mix(8, 5, 0), top = (h: number, r = at(p, periodAt(h).id).r) => { const v = evaluateHour(R, p, h, r), m = (l: (number | null)[][]) => Math.max(...l.flat().map((x) => x ?? 0)), d = lineAt(h).peakDir; return { all: crowdOf(v), out: m(d > 0 ? v.up.crowd : v.down.crowd), into: m(d > 0 ? v.down.crowd : v.up.crowd) }; };
    const am = top(8), pm = top(18);
    expect(am.into).toBeGreaterThan(am.out * 1.2);
    expect(pm.out).toBeGreaterThan(pm.into * 1.1);
    for (const h of [7, 9]) expect(top(h).all).toBeLessThan(am.all);
    for (const h of [16, 17, 19]) expect(top(h).all).toBeLessThan(pm.all);
    expect(top(14).all).toBeLessThan(am.all / 2);
  }, 30000);
});

describe('各時段的班距', () => {
  const p = mix(8, 4, 2, [16]);
  it('沒有設定就沿用早尖峰，早尖峰一改就跟著變；設定過的不變', () => {
    expect(planAt(p, 'pm').services).toBe(p.services);
    const q = setRate(p, 'pm', 'short', 6), more = { ...q, services: q.services.map((s) => ({ ...s, departs: mix(10, 3, 3).services.find((x) => x.id === s.id)!.departs })) };
    const n = (x: typeof p, id: 'am' | 'pm') => planAt(x, id).services.map((s) => s.departs[0].length);
    expect([n(q, 'am'), n(q, 'pm')]).toEqual([[4, 8, 2], [6, 8, 2]]);
    expect([n(more, 'am'), n(more, 'pm')]).toEqual([[3, 10, 3], [6, 10, 3]]);
    expect([differs(q, 'pm'), differs(q, 'night')]).toEqual([true, false]);
  });
  it('可以停開，但至少留一種車；改回沿用後和原來一樣', () => {
    const q = setRate(p, 'night', 'express', 0);
    expect(planAt(q, 'night').services.map((s) => s.id)).toEqual(['short', 'full']);
    const last = setRate(setRate(q, 'night', 'short', 0), 'night', 'full', 0);
    expect(planAt(last, 'night').services.map((s) => s.id)).toEqual(['full']);
    expect(setRate(q, 'night', 'express', null)).toEqual(p);
  });
  it('刪掉車種時，各時段的設定一起拿掉', () => {
    const q = withoutService(setRate(setRate(p, 'pm', 'short', 6), 'noon', 'full', 4), 'short');
    expect(q.times).toEqual({ noon: { full: 4 } });
    expect(q.services.map((s) => s.id)).toEqual(['full', 'express']);
  });
  it('刪掉車種後，全部停開的時段改回沿用早尖峰', () => {
    const q = withoutService(withoutService(setRate(setRate(p, 'night', 'short', 0), 'night', 'full', 4), 'full'), 'express');
    expect(q.services.map((s) => s.id)).toEqual(['short']);
    expect(q.times).toBeUndefined();
  });
});

describe('接下來的班車', () => {
  const { r } = at(level.start, 'am'), flow = makeFlow(lineAt(8), level.start, r);
  it('依到站先後列出兩班，停站中的車算已到站，終點站不列', () => {
    const x = r.trains.find((t) => t.dir === -1)!.run.find((v) => v.i === 9)!;
    expect(nextTrains(flow, -1, 9, x.arr - 60)[0].wait).toBeCloseTo(60);
    expect(nextTrains(flow, -1, 9, x.dep - 1)[0].wait).toBe(0);
    for (let t = 0; t < 3600; t += 97) { const l = nextTrains(flow, -1, 9, t + 7200); expect(l).toHaveLength(2); expect(l[0].wait).toBeLessThanOrEqual(l[1].wait); expect(l[0].wait).toBeLessThan(720); expect(l[0].to).toBe(0); }
    expect(nextTrains(flow, -1, 0, 0)).toEqual([]);
  });
  it('每小時只有一班時，也列出下一小時的那班', () => {
    const one = { ...flow, rides: [flow.rides.find((v) => v.dir === -1)!] }, l = nextTrains(one, -1, 9, 100);
    expect(l[1].wait - l[0].wait).toBeCloseTo(3600);
  });
});
