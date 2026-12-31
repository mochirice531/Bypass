import { describe, expect, it } from 'vitest';
import { eventPeriod, eventPlan, evaluatePeriod } from '../src/core/day.ts';
import { laneParts, setLane } from '../src/core/edit.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { judge } from '../src/core/goals.ts';
import { paramsOf } from '../src/core/params.ts';
import { prepare, simulate, suggest } from '../src/core/surge.ts';
import { turnAt } from '../src/core/hardware.ts';
import { looseFor } from '../src/core/task.ts';
import { earned, mostTrust, spentOn } from '../src/core/trust.ts';
import type { Service } from '../src/core/types.ts';
import { LINES } from '../src/data/lines/index.ts';
import { refit } from '../src/core/join.ts';
import { readLine } from '../src/ui/save.ts';
import { turnSpots } from '../src/core/hardware.ts';
import { make, WAYS, type Way } from './ways.ts';

const D = LINES.ML!, S = [11, 12], N = [14, 15, 16, 17], ALL = [...S, ...N];
const am = (w: Way) => { const p = make(D, w), r = evaluatePeriod(D, p, 'am'); return { p, r, v: judge(D.line, D.level, p, r) }; };
const run = (w: number[], a: number[] = ALL): Way['run'] => [['full', 10, { skip: S }], ['express-w', 6, { skip: w }], ['express-a', 4, { skip: a }], ['express-c', 4, { skip: a }]];
describe('快車軌', () => {
  it('走哪一股由停靠站決定，兩段分開算；停了任何一站就留在慢車軌', () => {
    const { r } = am({ run: [['full', 4], ['express-w', 4, { skip: S }], ['express-a', 4, { skip: ALL }], ['express-c', 4, { skip: [...S, 14, 15, 16] }]] });
    const outer = [0, 1, 2, 3].map((k) => r.trains.find((t) => t.service === k)!.outer);
    expect(outer).toEqual([[], [10, 11, 12], [10, 11, 12, 13, 14, 15, 16, 17], [10, 11, 12]].map((l, k) => (r.trains.find((t) => t.service === k)!.dir > 0 ? l : [...l].reverse())));
  }, 30000);
  it('快車在四股的區間超過慢車，不算撞線；都走同一股就追上', () => {
    const { r } = am(WAYS.ML![2][0]), pass = r.trains.some((a) => r.trains.some((b) => {
      const at = (t: typeof a, i: number) => t.run.find((x) => x.i === i), [a0, a1, b0, b1] = [at(a, 18), at(a, 10), at(b, 18), at(b, 10)];
      return a.dir < 0 && b.dir < 0 && a0 && a1 && b0 && b1 && a0.dep > b0.dep && a1.arr < b1.arr;
    }));
    expect(r.conflicts).toEqual([]); expect(pass).toBe(true);
  }, 30000);
  it('在 Harrow 換到同一股時，還是要保持間隔', () => {
    const { r } = am(WAYS.ML![2][1]), gap = paramsOf(D.line).headway;
    const slow = r.trains.filter((t) => t.dir < 0 && !t.outer!.includes(9)).map((t) => t.run.find((x) => x.i === 10)!.dep % 3600).sort((a, b) => a - b);
    expect(r.conflicts).toEqual([]); slow.forEach((v, k) => expect((slow[(k + 1) % slow.length] - v + 3600) % 3600).toBeGreaterThanOrEqual(gap));
  }, 30000);
  it('全部走快車軌時那六站沒有車；只留 4 班慢車也不行，等太久', () => {
    expect(am({ run: run(ALL) }).v).toMatchObject({ achieved: 0, blocked: 'stops' });
    expect(am({ run: [['full', 10, { skip: S }], ['express-w', 4, { skip: ALL }], ['express-w', 4, { skip: [] }], ['express-a', 4, { skip: ALL }], ['express-c', 2, { skip: ALL }]] }).v).toMatchObject({ achieved: 0, blocked: 'local' });
  }, 30000);
  // 試算過 584 種班次，最快的就是第一組的 39.8 分
  it('全部走慢車軌，遠方的人到不了第 2 級', () => { for (const n of [[10, 5, 5, 3], [10, 7, 5, 3], [8, 6, 5, 4], [12, 6, 4, 2]]) expect(am({ run: [['full', n[0]], ['express-w', n[1]], ['express-a', n[2]], ['express-c', n[3]]] }).v, String(n)).toMatchObject({ blocked: null, achieved: 1 }); }, 60000);
  it('在 Pinner 替快車軌加蓋月台：快車停那一站仍走快車軌，那裡的人快得多', () => {
    const w = (skip: number[], platform: number[]): Way => ({ run: [['full', 8], ['express-w', 6, { skip }], ['express-a', 6, { skip }], ['express-c', 4, { skip: S }]], hw: { platform } }), stop = ALL.filter((i) => i !== 15);
    const a = am(w(ALL, [])), b = am(w(stop, [15])), c = am(w(stop, [])), of = (x: typeof a) => x.r.trains.find((t) => t.service === 2 && t.dir < 0)!;
    expect([of(a), of(b), of(c)].map((t) => t.outer!.length)).toEqual([8, 8, 3]);
    expect(b.v.blocked).toBeNull(); expect(b.r.spotMin![15]).toBeLessThan(26); expect(a.r.spotMin![15]).toBeGreaterThan(27);
    expect(spentOn(D.line, D.level.start.hardware, b.p.hardware)).toBe(2);
  }, 30000);
  it('每站都停的車，月台蓋再多還是走慢車軌', () => { const { r } = am({ run: [['full', 10], ['express-w', 6], ['express-a', 4], ['express-c', 2]], hw: { platform: ALL } }); expect(r.trains.every((t) => !t.outer!.length)).toBe(true); }, 30000);
  it('快車軌加蓋的月台不能掉頭', () => { const h = { ...D.level.start.hardware, platform: ALL }; for (const i of ALL) for (const side of ['from', 'to'] as const) expect(turnAt(D.line, h, i, side)).toEqual(turnAt(D.line, D.level.start.hardware, i, side)); });
  it('按鈕一次切換整段；端點在段裡的車沒有那一段可選', () => {
    const w = { id: 'express-w', ...D.templates['express-w'] } as Service, parts = laneParts(w, D.line, []);
    expect(parts.map((x) => [x.from, x.to, x.fast])).toEqual([[10, 13, false], [13, 18, false]]);
    const fast = setLane(w, N, true, D.line, []); expect(fast.skip).toEqual(N); expect(laneParts(fast, D.line, []).map((x) => x.fast)).toEqual([false, true]);
    expect(setLane(fast, N, false, D.line, []).skip).toEqual([]);
    expect(laneParts({ ...w, to: 15 }, D.line, []).map((x) => x.from)).toEqual([10]);
    expect(laneParts({ id: 'full', ...D.templates.full } as Service, D.line, [])).toHaveLength(1);
    // 快車軌有月台的站留著停；全部都有時就全部不停
    expect(setLane(w, N, true, D.line, [15]).skip).toEqual([14, 16, 17]); expect(laneParts(setLane(w, N, true, D.line, [15]), D.line, [15])[1].fast).toBe(true); expect(setLane(w, N, true, D.line, N).skip).toEqual(N);
  });
  it('別的路線沒有這條規則', () => { for (const d of Object.values(LINES)) if (d.id !== 'ML') expect(d.line.slowOnly, d.id).toBeUndefined(); });
});
describe('照真實軌道圖的道岔', () => {
  const hw = D.level.start.hardware, turn = (i: number, side: 'from' | 'to') => turnAt(D.line, hw, i, side)?.kind;
  it('開局就能在 Moorgate、Baker Street、Harrow、Rayners Lane 折返；Wembley Park 靠旁邊的機廠', () => {
    expect([turn(2, 'from'), turn(8, 'from'), turn(13, 'to'), turn(27, 'to')]).toEqual(['loop', 'loop', 'siding', 'siding']); expect(turnSpots(D.line, hw, 'from')).toEqual(expect.arrayContaining([2, 8, 10])); expect(turnSpots(D.line, hw, 'to')).toEqual(expect.arrayContaining([10, 13, 19, 27]));
    for (const i of [1, 3, 5, 9, 11]) expect([turn(i, 'from'), turn(i, 'to')], D.line.stations[i].name).toEqual([undefined, undefined]);
  });
  it('只開到 Rayners Lane 的區間車，不蓋東西就能開', () => { const { v } = am({ run: [['full', 6], ['short', 4], ['express-w', 4], ['express-a', 4], ['express-c', 2]] }); expect(v.blocked).not.toBe('turn'); }, 30000);
  it('全部目標都不必蓋東西', () => { for (const l of WAYS.ML!) for (const w of l) expect(w.hw).toBeUndefined(); });
  it('不能改建：舊進度蓋過的設施換回現成的軌道，班表不動；已經相同就不變，也沒有額度', () => {
    const old = { ...D.level.start, hardware: { ...hw, points: { ...hw.points, 5: 'siding' as const }, passing: [4], platform: [15] } }, p = refit(D, old);
    expect(p.hardware).toEqual(hw); expect(p.services).toBe(old.services); expect(refit(D, p)).toBe(p);
    expect(earned(D.course, D.course.goals.length, [3], 2)).toBe(0); expect(mostTrust(D.course, 1)).toBe(0);
    for (const d of Object.values(LINES)) if (d.id !== 'ML' && d.id !== 'KY' && d.id !== 'KS') { // 甲陽線與京急南段有單線，也不能改建
      expect(d.level.fixed, d.id).toBeUndefined(); const q = { ...d.level.start, hardware: { ...d.level.start.hardware, passing: [1] } }; expect(refit(d, q)).toBe(q); }
  });
  it('讀舊進度：星星與目標保留，說明一次軌道換過；原本的「Pinner 26 分」不再列出', () => {
    const x = { plan: { ...D.level.start, hardware: { ...hw, platform: [2, 8, 15] } }, best: 4, extra: ['comfy', 'pinner'], told: [], records: { wembley: { grade: 3, used: 2 } }, temps: {}, duo: false };
    expect(readLine(D, x)).toMatchObject({ best: 4, extra: ['comfy'], news: 'fixed', records: { wembley: { grade: 3 } }, plan: { hardware: hw } }); expect(readLine(D, { ...x, plan: D.level.start })!.news).toBeUndefined();
  });
  it('以前出的題目可以蓋設施的，照題目；新的題目不行', () => {
    const of = (fund: number | null) => looseFor(D, { limits: { fund, passing: false, services: false } }).level.fixed; expect([of(null), of(3)]).toEqual([undefined, undefined]); expect(of(0)).toBe(D.level.fixed);
  });
});
describe('球場散場', () => {
  const e = D.events[0], t = eventPeriod(e), l = D.lineOf(t);
  it.each(WAYS.ML!.at(-1)!.map((w, k) => [k, w] as const))('第 %i 種班表：不派車會失敗，派得好有 3 顆星', (_, w) => {
    const p = eventPlan(make(D, w), e), b = prepare(D.lineAt(e.hour), e, p, evaluate(l, D.levelOf(t), p, paramsOf(l)), D.level.fleet);
    expect(simulate(b, []).fail?.kind).toBe('platform'); const o = simulate(b, suggest(b).xs); expect(o.fail).toBeNull(); expect(o.grade).toBe(3);
  }, 60000);
});
