import { beforeAll, describe, expect, it } from 'vitest';
import { EVENTS as REAL } from '../src/data/events.ts';
import { lineAt } from '../src/data/day.ts';
import { EVENTS, level, packed as line } from './packed.ts';
import type { Plan } from '../src/core/types.ts';
import { addedBy, arriveAt, BOARD, callOf, EXTRA_COLOR, fit, HOLD, jam, orderOf, park, places, prepare, reapply, remaining, route, simulate, TIGHT, usual, type Dispatch, type SurgeBase } from '../src/core/surge.ts';
import { SurgeScene } from '../src/core/scene.ts';
import { trackPoses } from '../src/core/pose.ts';
import { PARAMS } from '../src/core/params.ts';
import { checkTrains, meetings } from '../src/core/schedule.ts';
import { gear, plan, run, svc } from './helpers.ts';
import { mix, surge } from './day.ts';

const daily = plan([svc('short', { perHour: 4 }), svc('full'), svc('express')], [17, 24]);
const result = (p: Plan) => ({ plan: p, result: run(p).r });

describe('臨時班表', () => {
  let day: ReturnType<typeof result>;
  const temp = (p: Plan, k = 0) => prepare(line, EVENTS[k], p, run(p).r, level.fleet, day);
  beforeAll(() => { day = result(daily); }, 30000);
  it('和平常相同時不算多開；少開的車變成預備車，但不能抵銷別的車種多開', () => {
    const same = temp(daily), less = temp({ ...daily, services: daily.services.slice(1) }), swap = { ...daily, services: [svc('full', { perHour: 10 }), svc('express')] };
    expect(same.added).toBe(0);
    expect(less.added).toBe(0);
    expect(less.reserve).toBeGreaterThan(same.reserve + 2);
    const r = run(swap).r;
    expect(addedBy(line, swap, r, day)).toBeGreaterThanOrEqual(3);
    expect(r.fleet).toBeLessThanOrEqual(level.fleet);
  }, 30000);
  it('多開的車算進出動組數，所以只改班距拿不到 2 顆星以上', () => {
    const usual = mix(8, 2, 2, [16]);
    for (const [f, h] of [[6, 2], [8, 4], [8, 6], [10, 0], [10, 2], [12, 0]]) for (const e of REAL) {
      const b = surge(e, usual, mix(f, h, 2, [16])), o = simulate(b, []);
      if (checkTrains(lineAt(e.hour), { ...b.plan, services: b.services }, b.trains, PARAMS).length) continue;
      expect(o.used).toBe(b.added); expect(o.grade, `${e.name} 全程車 ${f} 區間車 ${h}`).toBeLessThan(2);
    }
  }, 60000);
  it('換班表時，排好的車盡量維持原來的到站時刻，而且不撞線', () => {
    const a = temp(daily), pa = park(a), xs: Dispatch[] = [];
    for (const t of [900, 1500]) { const x = fit(a, pa, xs, usual(a, a.yards.find((y) => remaining(pa, xs, y.id) > 0)!.id), t, BOARD, true)!; xs.push(x); }
    const b = temp({ ...daily, services: [svc('short', { perHour: 2 }), svc('full'), svc('express')] }), got = reapply(b, a, pa, xs);
    expect(got.xs.length + got.lost).toBe(xs.length);
    expect(got.xs.length).toBeGreaterThan(0);
    got.xs.forEach((x) => expect(Math.min(...xs.map((o) => Math.abs(callOf(a, o).arr - callOf(b, x).arr)))).toBeLessThan(300));
    expect(jam(b, got.parking, got.xs)).toBeUndefined();
    const extra = got.xs.flatMap((x) => x.legs.map((l) => l.train));
    extra.forEach((t) => { const all = [...b.trains, ...extra].filter((v) => v.dir === t.dir); expect(checkTrains(line, { ...b.plan, services: b.services }, all, TIGHT, all.indexOf(t))).toEqual([]); });
    expect(reapply(a, a, pa, xs).xs.map((x) => callOf(a, x).arr)).toEqual(xs.map((x) => callOf(a, x).arr));
  }, 30000);
});

describe('以不同系統發車', () => {
  let b: SurgeBase;
  beforeAll(() => { const p = gear(plan([svc('short', { perHour: 6 }), svc('full'), svc('express')], [16, 24]), { 11: 'siding' }); b = prepare(line, EVENTS[2], p, run(p).r, level.fleet); }, 30000);
  const first = (o: Parameters<typeof route>[3], parking = { d22: 1, s11: 1 }) => Array.from({ length: 160 }, (_, k) => route(b, parking, [], o, BOARD + k * 15)).find(Boolean) as Dispatch;
  it('照那個系統的停靠站與終點行駛，顏色也相同；載客站一定停', () => {
    for (const s of b.services) {
      const o = { ...usual(b, 'd22'), as: s.id }, x = first(o);
      if (!x) continue;
      const leg = x.legs.at(-1)!, end = o.dir > 0 ? s.to : s.from;
      expect(leg.service.color).toBe(s.color);
      expect(leg.train.run.at(-1)!.i).toBe(end);
      for (const c of leg.train.run) if (Number.isInteger(c.i) && (c.i - o.from) * o.dir > 0) expect(c.stops).toBe(c.i >= s.from && c.i <= s.to && !s.skip.includes(c.i));
      expect(callOf(b, x).i).toBe(o.from);
    }
    // 沒有指定時，載客的那一段是每站停的全程車；空車開過去的那一段是預備車的藍色
    const x = first(usual(b, 'd22'));
    expect(x.legs.map((l) => l.service.color)).toEqual([...(x.legs.length > 1 ? [EXTRA_COLOR] : []), b.services.find((s) => s.id === 'full')!.color]);
  }, 30000);
  it('到不了那個方向的系統不能選', () => {
    expect(route(b, park(b), [], { yard: 'd22', from: 13, dir: 1, as: 'none' }, 600)?.as ?? 'none').toBe('none');
    expect(first({ yard: 't0', from: 27, dir: 1 }, { t0: 1 } as never)).toBeFalsy();
  });
  it('停在袋狀軌的車顯示下一班的顏色與編號；掉頭後換成新系統的顏色', () => {
    const own = first({ ...usual(b, 's11'), as: 'express' });
    expect(own).toBeTruthy();
    const s = new SurgeScene(b, simulate(b, [own]), { d22: 1, s11: 1 }, [own]);
    expect(s.stored.find((v) => v.yard.id === 's11')).toMatchObject({ n: 1, tag: 1, color: own.legs[0].service.color });
    const x = [...Array(160).keys()].map((k) => route(b, { d22: 2 }, [], { yard: 'd22', from: 13, dir: 1, as: 'express' }, BOARD + k * 15)).find((v) => v?.turn) as Dispatch;
    expect(x).toBeTruthy();
    const scene = new SurgeScene(b, simulate(b, [x]), { d22: 2 }, [x]), colors = [x.turn!.start + 5, x.turn!.end - 5].map((t) => { scene.time = t; return trackPoses(scene, 48).find((p) => p.tag === 1)!.color; });
    expect(colors).toEqual([EXTRA_COLOR, b.services.find((v) => v.id === 'express')!.color]);
  }, 30000);
});

describe('多月台', () => {
  const at = (platform: number[]): Plan => { const p = plan([svc('short', { perHour: 4 }), svc('full'), svc('express')], [13, 15, 24]); return { ...p, hardware: { ...p.hardware, platform } }; };
  it('快慢車都停的站，要改建成多月台才能超車，而且兩班同時開門', () => {
    const A = Array.from({ length: line.stations.length }, (_, i) => i).filter((i) => ![0, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 21, 27].includes(i));
    const p = plan([svc('short', { perHour: 6 }), svc('full'), svc('express', { skip: A })], [12]), z = run({ ...p, hardware: { ...p.hardware, platform: [12] } });
    expect(run(p).v.blocked).toBe('conflict');
    expect(z.v.blocked).toBeNull();
    expect(meetings(z.r.trains, 12, PARAMS).length).toBeGreaterThan(0);
  }, 30000);
  it('疏運時可以停車等人，有上限；沒有多月台的站不行', () => {
    for (const platform of [[13], []]) {
      const p = at(platform), b = prepare(line, EVENTS[2], p, run(p).r, level.fleet), o = { yard: 'd22', from: 13, dir: -1 as const }, stay = (hold: number) => { const x = Array.from({ length: 120 }, (_, k) => route(b, park(b), [], { ...o, hold }, 600 + k * 15)).find(Boolean)!, c = callOf(b, x); return c.dep - c.arr; };
      const base = stay(0);
      expect(base).toBeGreaterThanOrEqual(b.event.dwell);
      if (platform.length) { expect(stay(120)).toBeGreaterThanOrEqual(b.event.dwell + 120); expect(stay(9999)).toBeLessThan(b.event.dwell + HOLD.max + 420); } else expect(stay(120)).toBe(base);
      expect(places(b.event)).toContain(callOf(b, arriveAt(b, park(b), [], orderOf({ ...o, hold: 60 }), 1800, 900, BOARD)!).i);
    }
  }, 60000);
});
