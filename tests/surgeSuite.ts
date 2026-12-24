import { beforeAll, describe, expect, it } from 'vitest';
import { EVENTS } from '../src/data/events.ts';
import { level } from '../src/data/level.ts';
import { tamsuiXinyi as line } from '../src/data/tamsuiXinyi.ts';
import { arrived, BOARD, callOf, fit, homes, jam, park, people, places, prepare, remaining, simulate, suggest, TIGHT, usual, type Dispatch, type Parking, type SurgeBase } from '../src/core/surge.ts';
import { SurgeScene } from '../src/core/scene.ts';
import { trackPoses, TRACK } from '../src/core/pose.ts';
import { checkTrains } from '../src/core/schedule.ts';
import { PARAMS } from '../src/core/params.ts';
import { CROWD } from '../src/core/live.ts';
import { only, plan, run, svc } from './helpers.ts';

/** 第 5 級的示範班表：留下 3 組預備車 */
const demo = () => plan([svc('short', { perHour: 4 }), svc('full'), svc('express')], [17, 24]);
/** 第 2 級就能做到、沒有快車的班表：留下 4 組預備車 */
const other = () => plan([svc('short', { perHour: 6 }), svc('full')]);
/** 快車多、全程車少 */
export const fast = () => plan([svc('short', { perHour: 4 }), svc('full', { perHour: 6 }), svc('express', { perHour: 4, skip: only(0, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 21, 27) })], [13, 20]);
export const setup = (e: (typeof EVENTS)[number], p = demo()) => prepare(line, e, p, run(p).r, level.fleet);

export const suite = (e: (typeof EVENTS)[number], smart = demo) => describe(e.name, () => {
  let b: SurgeBase, best: Dispatch[], parking: Parking;
  beforeAll(() => { b = setup(e, smart()); ({ parking, xs: best } = suggest(b)); }, 60000);

  it('人潮依時刻湧入，總數不變', () => {
    expect(arrived(e, Math.min(...e.waves.map((w) => w.from)))).toBe(0);
    expect(arrived(e, e.end)).toBeCloseTo(people(e));
    expect(homes(line, e).reduce((a, v) => a + v, 0)).toBeCloseTo(1);
    for (let t = 0; t < e.end; t += 60) expect(arrived(e, t + 60)).toBeGreaterThanOrEqual(arrived(e, t));
  });
  it('不派車會失敗；派得好可以拿 3 顆星', () => {
    expect(b.reserve).toBe(3);
    expect(simulate(b, []).fail?.kind).toBe('platform');
    const o = simulate(b, best);
    expect(o.fail).toBeNull();
    expect(o.grade).toBe(3);
  });
  it('可行的派法有容錯：每組早一分鐘或晚一分鐘，多半仍載得完', () => {
    let ok = 0, all = 0;
    best.forEach((x, k) => { for (const d of [-60, 60]) { const rest = best.filter((_, i) => i !== k), y = fit(b, parking, rest, x, Math.max(BOARD, x.t + d), BOARD, true); all++; if (y && !simulate(b, [...rest, y]).fail) ok++; } });
    expect(ok / all).toBeGreaterThanOrEqual(0.75);
  });
  it('不動腦的派法很難拿到 3 顆星：一開始全派、固定間隔、輪流用不同的停放處', () => {
    let lucky = 0, all = 0;
    for (const base of [setup(e), setup(e, other())]) {
      const p = park(base);
      for (let n = 1; n <= base.reserve; n++) for (const gap of [0, 5, 10, 15]) for (const way of [() => 0, (_: number, m: number) => m - 1, (i: number, m: number) => i % m]) {
        const xs: Dispatch[] = [];
        for (let i = 0; i < n; i++) { const ys = base.yards.filter((y) => remaining(p, xs, y.id) > 0), t = (i * gap + 1) * 60, x = ys.length ? fit(base, p, xs, usual(base, ys[way(i, ys.length)].id), t, t) : null; if (x) xs.push(x); }
        const { grade } = simulate(base, xs);
        all++; if (grade === 3) lucky++;
        if (n === base.reserve && !gap) expect(grade, `一開始全派 ${n} 組`).toBeLessThan(3);
      }
    }
    expect(lucky / all).toBeLessThan(0.15);
  }, 60000);
  it('預備車一定從停放處開出，空車行駛也佔用正線，不和任何車撞線', () => {
    const before = JSON.stringify(b), extra = best.flatMap((x) => x.legs.map((l) => l.train));
    simulate(b, best);
    expect(JSON.stringify(b)).toBe(before);
    for (const x of best) {
      expect(x.legs[0].train.run[0].i).toBe(b.yards.find((y) => y.id === x.yard)!.at);
      expect(x.legs[0].train.run[0].dep).toBe(x.t);
      expect(x.t).toBeGreaterThanOrEqual(BOARD);
      if (x.legs[1]) { expect(x.legs[1].train.run[0].i).toBe(x.legs[0].train.run.at(-1)!.i); expect(x.legs[1].train.run[0].dep).toBeGreaterThanOrEqual(x.legs[0].train.run.at(-1)!.arr + PARAMS.turnback); }
    }
    const services = [...b.services, best[0].legs[0].service];
    extra.forEach((t) => { const all = [...b.trains, ...extra].filter((v) => v.dir === t.dir); expect(checkTrains(line, { ...b.plan, services }, all, TIGHT, all.indexOf(t))).toEqual([]); });
    expect(jam(b, parking, best)).toBeUndefined();
  });
  it('派車只影響之後：到出庫為止的月台人數完全相同，已排好的車也不會被移動', () => {
    const y = b.yards.find((v) => remaining(parking, best.slice(0, 1), v.id) > 0)!, first = best.slice(0, 1), x = fit(b, parking, first, usual(b, y.id), 780, 780)!;
    const a = simulate(b, first), z = simulate(b, [...first, x]);
    for (let t = 0; t <= 720; t += 30) for (const i of places(e)) expect(z.platform(i, t)).toBeCloseTo(a.platform(i, t));
    expect(z.trips.filter((t) => t.of?.x === first[0]).map((t) => t.train.run)).toEqual(first[0].legs.map((l) => l.train.run));
  });
  it('列車不超載，月台人數不為負，散場的人全部載完', () => {
    const o = simulate(b, best);
    for (const t of o.trips) for (const v of t.loads) expect(v).toBeLessThanOrEqual(CROWD.limit * PARAMS.capacity + 1e-6);
    for (let t = 0; t < e.end; t += 20) for (const i of places(e)) for (const d of [1, -1] as const) expect(o.waiting(d, i, t).all).toBeGreaterThanOrEqual(0);
    expect(o.trips.reduce((a, t) => a + t.carried, 0)).toBeGreaterThan(people(e) * 0.99);
  });
  it('月台人數連續變化', () => {
    const o = simulate(b, best);
    for (const i of places(e)) for (let t = 0; t < e.end; t += 1) expect(Math.abs(o.platform(i, t + 1) - o.platform(i, t))).toBeLessThan(250);
  });
  it('跳到任何時刻重看，車輛位置與從頭播放相同；停放的車數隨出發減少', () => {
    const o = simulate(b, best), slow = new SurgeScene(b, o, parking, best), jump = new SurgeScene(b, o, parking, best, 1200), left = (s: SurgeScene) => s.stored.reduce((a, v) => a + v.n, 0);
    expect(left(slow)).toBe(b.reserve);
    for (let k = 0; k < 1200; k++) slow.advance(1);
    expect(slow.cars.map((c) => [c.offset, c.next, c.load])).toEqual(jump.cars.map((c) => [c.offset, c.next, c.load]));
    expect(jump.cars.length).toBeGreaterThan(5);
    jump.time = e.end;
    expect(left(jump)).toBe(b.reserve - best.length);
    expect(callOf(b, best[0]).stops).toBe(true);
  });
  it('預備車在畫面上連續移動，不瞬移', () => {
    const s = new SurgeScene(b, simulate(b, best), parking, best), px = () => trackPoses(s, 48).filter((p) => p.id.startsWith('extra') && p.alpha > 0.9).map((p) => [p.x * 48 + p.dx, p.lane * TRACK.main]);
    let before = px();
    for (let k = 0; k < e.end; k++) { s.advance(1); const now = px(); if (before.length >= now.length) for (const p of now) expect(Math.min(...before.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])))).toBeLessThan(6); before = now; }
  });
});
