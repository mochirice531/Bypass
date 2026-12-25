import { level, packed as line } from './packed.ts';
import { describe, expect, it } from 'vitest';
import type { Service } from '../src/core/types.ts';
import { buildOD, sectionFlow } from '../src/core/demand.ts';
import { move, setEnd, stopsOf, toggleStop } from '../src/core/edit.ts';
import { PARAMS } from '../src/core/params.ts';
import { checkTrains } from '../src/core/schedule.ts';
import { add, describe as say, every, evenGap, remove, shift, widest } from '../src/core/timetable.ts';
import { n, only, svc, plan, run } from './helpers.ts';

describe('客流', () => {
  const od = buildOD(line, PARAMS);
  it('起訖合計等於各站進出人數', () => {
    const total = line.stations.reduce((a, s) => a + s.inn, 0), out = line.stations.reduce((a, s) => a + s.out, 0);
    line.stations.forEach((s, i) => {
      expect(od[i].reduce((a, b) => a + b, 0)).toBeCloseTo(s.inn * PARAMS.demand, -1);
      expect(od.reduce((a, r) => a + r[i], 0)).toBeCloseTo((s.out * total * PARAMS.demand) / out, -1);
    });
  });
  it('早尖峰主要方向的人明顯較多', () => {
    const max = (d: 1 | -1) => Math.max(...Array.from({ length: n - 1 }, (_, i) => sectionFlow(od, i, d).total));
    expect(max(line.peakDir)).toBeGreaterThan(max(-line.peakDir as 1 | -1) * 1.5);
  });
});

describe('排班與檢查', () => {
  it('只有全程車時沒有撞線，且同一班車時刻遞增', () => {
    const { r } = run(plan([svc('full', { perHour: 12 })]));
    expect(r.conflicts).toHaveLength(0);
    for (const t of r.trains) for (let k = 1; k < t.run.length; k++) expect(t.run[k].arr).toBeGreaterThan(t.run[k - 1].dep);
  });
  it('時刻都是整數秒', () => {
    const { r } = run(plan([svc('full'), svc('express'), svc('short')], [9, 15, 24]));
    expect(r.trains.every((t) => t.run.every((s) => Number.isInteger(s.arr) && Number.isInteger(s.dep)))).toBe(true);
  });
  it('快車沒有待避線會撞線，蓋了待避線就能解開', () => {
    const s = [svc('short', { perHour: 6 }), svc('full'), svc('express')];
    expect(run(plan(s)).r.conflicts.length).toBeGreaterThan(0);
    expect(run(plan(s, [19])).r.conflicts).toHaveLength(0);
  });
  it('班距不能整除時，挪動個別班次就能錯開，班數不變', () => {
    for (const [f, s] of [[8, 5], [8, 6]]) {
      const { r } = run(plan([svc('short', { perHour: s }), svc('full', { perHour: f })]));
      expect(r.conflicts).toHaveLength(0);
      expect(r.trains).toHaveLength(2 * (f + s));
    }
  });
  it('區間車班次比袋狀軌容得下的還多時，如實回報撞線', () => {
    const { r } = run(plan([svc('short', { perHour: 10 }), svc('full', { perHour: 6 })]));
    expect(r.conflicts.length).toBeGreaterThan(0);
    expect(r.conflicts.every((c) => ['siding', 'stay', 'empty'].includes(c.kind))).toBe(true);
  });
  it('增建軌道後，快車不必等就能超過慢車，慢車也不必停下來等', () => {
    const s = [svc('short', { perHour: 6 }), svc('full'), svc('express', { skip: only(0, 2, 4, 7, 8, 9, 10, 11, 12, 15, 21, 27) })], p = plan(s), q = { ...p, hardware: { ...p.hardware, quad: [16, 17] } }, { r } = run(q);
    const wait = r.trains.filter((t) => !t.fast).reduce((a, t) => a + t.run.slice(1, -1).reduce((b, x) => b + Math.max(0, x.dep - x.arr - (r.dwell[t.service][x.i] ?? 0)), 0), 0);
    expect(run(p).r.conflicts.length).toBeGreaterThan(0);
    expect(r.conflicts).toHaveLength(0);
    expect(wait).toBeLessThan(run({ ...p, hardware: { ...p.hardware, passing: [16] } }).r.trains.reduce((a, t) => a + t.run.slice(1, -1).reduce((b, x) => b + Math.max(0, x.dep - x.arr - 40), 0), 0));
    expect(r.localMin).toBeLessThan(24.6);
  });
  it('加長後每班多載三分之一，混雜率跟著下降，班次不變', () => {
    const p = plan([svc('short', { perHour: 6 }), svc('full')]), a = run(p).r, b = run({ ...p, hardware: { ...p.hardware, long: true } }).r;
    expect(b.capacity / a.capacity).toBeCloseTo(4 / 3);
    expect(b.peak!.value).toBeLessThan(a.peak!.value * 0.85);
    expect(b.fleet).toBe(a.fleet);
  });
  it('檢查抓得到人為製造的追撞', () => {
    const p = plan([svc('full')]), { r } = run(p);
    const t = structuredClone(r.trains);
    const same = t.filter((x) => x.dir === t[0].dir);
    same[1].run = same[0].run.map((s) => ({ ...s, arr: s.arr + 20, dep: s.dep + 20 }));
    expect(checkTrains(line, p, t, PARAMS).length).toBeGreaterThan(0);
  });
});

describe('旅客', () => {
  it('所有人都有車搭，人數守恆', () => {
    const { r } = run(level.start), total = line.stations.reduce((a, s) => a + s.inn, 0) * PARAMS.demand;
    expect(r.up.stranded + r.down.stranded).toBeCloseTo(0);
    expect(r.up.riders + r.down.riders).toBeCloseTo(total, -1);
  });
  it('區間通過人數等於各車次載客總和', () => {
    const p = plan([svc('full'), svc('short', { perHour: 8 })]), { r } = run(p), od = buildOD(line, PARAMS);
    for (let i = 0; i < n - 1; i++) {
      const carried = p.services.reduce((a, s, k) => a + ((r.up.crowd[k][i] ?? 0) / 100) * PARAMS.capacity * s.departs[1].length, 0);
      expect(Math.abs(carried / sectionFlow(od, i, line.peakDir).total - 1)).toBeLessThan(0.02);
    }
  });
  it('沒有車停的站會被回報', () => {
    const { r, v } = run(plan([svc('full', { skip: [10] })]));
    expect(r.up.stranded).toBeGreaterThan(0);
    expect(v.blocked).toBe('stops');
  });
  it('加密班次會降低混雜率', () => {
    expect(run(plan([svc('full', { perHour: 12 })])).r.peak!.value).toBeLessThan(run(level.start).r.peak!.value);
  });
});

describe('編輯', () => {
  it('點淡水只多停淡水，中間站通過；再點一次退回北投', () => {
    const s = svc('short'), a = toggleStop(s, 27);
    expect([a.from, a.to]).toEqual([4, 27]);
    expect(a.skip).toEqual([22, 23, 24, 25, 26]);
    const b = toggleStop(a, 27);
    expect([b.from, b.to, b.skip]).toEqual([4, 21, []]);
    expect(stopsOf(toggleStop(a, 24))).toContain(24);
  });
  it('取消起訖站會縮短，全程車也一樣', () => {
    const a = toggleStop(svc('full'), 27);
    expect([a.from, a.to]).toEqual([0, 26]);
    // 內側是通過站時，縮到下一個停靠站
    expect(toggleStop(svc('express'), 27).to).toBe(21);
    const two = svc('short', { from: 4, to: 6, skip: [5] });
    expect(toggleStop(two, 6)).toBe(two);
  });
  it('用選單改端點，規則相同', () => {
    // 每站都停的車種，延長後仍然每站停；快車延長的部分通過
    expect(setEnd(svc('short'), 'to', 27).skip).toEqual([]);
    expect(setEnd(svc('express', { to: 21, skip: [5] }), 'to', 27).skip).toEqual([5, 22, 23, 24, 25, 26]);
    const a = setEnd(svc('full'), 'from', 4);
    expect([a.from, a.to, a.skip]).toEqual([4, 27, []]);
  });
  it('排序色帶不改變班表結果', () => {
    const s = [svc('short'), svc('full'), svc('express')], a = run(plan(s, [15])).r, b = run(plan(move(s, 2, 0), [15])).r;
    expect(b.fleet).toBe(a.fleet);
    expect(b.peak!.value).toBe(a.peak!.value);
    expect(b.up.crowd[0]).toEqual(a.up.crowd[2]);
    expect(b.trains.map((t) => t.run)).toEqual(a.trains.map((t) => t.run));
  });
});

describe('設定班表', () => {
  it('快速添加、插入、移動與刪除', () => {
    expect(every(900)).toEqual([0, 900, 1800, 2700]);
    expect(every(900, 300)).toEqual([300, 1200, 2100, 3000]);
    expect(add([0, 900], [900, 1500])).toEqual([0, 900, 1500]);
    expect(widest([0, 600, 1200])).toBe(2400);
    expect(shift([0, 900], 0, -60)).toEqual([900, 3540]);
    expect(shift([0, 60], 0, 60)).toEqual([0, 60]);
    expect(remove([0, 900], 0)).toEqual([900]);
    expect(evenGap(every(240))).toBe(240);
    expect(evenGap([0, 100, 900])).toBeNull();
    expect([say(svc('full')), say(svc('full', { departs: [[0, 60], [0]] }))]).toEqual(['每 7.5 分', '每小時 2／1 班']);
  });
  it('關閉自動錯開時，列車準時依設定的時刻發車', () => {
    const departs: Service['departs'] = [[30, 700, 1500, 2600], [100, 600, 900, 3000]];
    const { r } = run(plan([svc('full'), svc('short', { departs, auto: false })]));
    for (const d of [1, -1]) expect(r.trains.filter((t) => t.service === 1 && t.dir === d).map((t) => t.run[0].dep)).toEqual(departs[d > 0 ? 0 : 1]);
  });
  it('兩班發車太近會被指出，自動錯開不等間隔班表可減少撞線', () => {
    expect(run(plan([svc('full', { departs: [[0, 30], [0]], auto: false })])).r.conflicts.length).toBeGreaterThan(0);
    const departs: Service['departs'] = [[0, 500, 1300, 2300], [0, 500, 1300, 2300]], full = svc('full', { auto: false });
    const off = run(plan([full, svc('short', { departs, auto: false })])).r.conflicts.length, on = run(plan([full, svc('short', { departs })])).r.conflicts.length;
    expect(on).toBeLessThanOrEqual(off);
  });
  it('只開單一方向仍可計算，空車回送也算車輛', () => {
    const one = run(plan([svc('full'), svc('short', { departs: [[], every(900)] })])).r, two = run(plan([svc('full'), svc('short')])).r;
    expect(one.fleet).toBe(two.fleet);
    expect(one.trains.filter((t) => t.service === 1 && t.dir === 1)).toHaveLength(0);
    expect(Number.isFinite(one.farMin)).toBe(true);
  });
});
