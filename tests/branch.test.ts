import { describe, expect, it } from 'vitest';
import type { Dir, Line, Plan } from '../src/core/types.ts';
import { HOUR, PARAMS } from '../src/core/params.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { carPos, Live, makeFlow } from '../src/core/live.ts';
import { linePoses, trackPoses } from '../src/core/pose.ts';
import { SurgeScene } from '../src/core/scene.ts';
import { delayed } from '../src/core/delay.ts';
import { sectionFlow } from '../src/core/demand.ts';
import { setEnd, stopsOf, toggleStop } from '../src/core/edit.ts';
import { judge } from '../src/core/goals.ts';
import { turnAt } from '../src/core/hardware.ts';
import { checkTrains, tripTime } from '../src/core/schedule.ts';
import { park, prepare, route, simulate, soonest, usual } from '../src/core/surge.ts';
import { ahead, distance, farEnd, forksOf, hops, kmAt, leavesOf, linked, parentOf, pathOf, stopsAt } from '../src/core/route.ts';
import type { SurgeEvent } from '../src/data/events.ts';
import { both, ENDS, G, gear, levelOf, O, Rx, svc } from './branchLines.ts';
import { level, line as R } from './R.ts';
import { plan, svc as svcR } from './helpers.ts';

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0), all = (od: number[][]) => sum(od.map(sum)), mod = (t: number) => ((t % HOUR) + HOUR) % HOUR;
const run = (line: Line, p: Plan, from = [0], to = [5]) => evaluate(line, levelOf(line, from, to), p, PARAMS);
/** 真實客流沒有列出兩條支線之間的旅客，每一對加上 40 人 */
const CROSS = 40, X: Line = { ...O, od: O.od!.map((r, o) => r.map((v, q) => (linked(O, o, q) ? v : CROSS))) }, pairs = 2 * 9 * 5;
const at = (r: ReturnType<typeof run>, dir: Dir, i: number) => r.trains.filter((t) => t.dir === dir).flatMap((t) => { const c = t.run.find((x) => x.i === i); return c ? [{ t: mod(c.arr), s: t.service }] : []; }).sort((a, b) => a.t - b.t);
const gaps = (l: { t: number }[]) => l.map((x, k) => (k + 1 < l.length ? l[k + 1].t : l[0].t + HOUR) - x.t);

describe('路線是一棵樹', () => {
  it('路徑、距離、端點與分岔', () => {
    expect(parentOf(O, 21)).toBe(11);
    expect(pathOf(O, 10, 22)).toEqual([10, 11, 21, 22]);
    expect(pathOf(O, 23, 13)).toEqual([23, 22, 21, 11, 12, 13]);
    expect([leavesOf(O), forksOf(O), leavesOf(G), forksOf(G)]).toEqual([[20, 25], [11], [18, 19], [16]]);
    expect([hops(O, 12, 21), hops(O, 20.5, 25), hops(O, 20.5, 10), farEnd(O, 5, 1), farEnd(O, 22, 1)]).toEqual([2, 4.5, 1.5, 20, 25]);
    expect(distance(O, 12, 21)).toBeCloseTo(1.33 + 1.88, 5);
    expect(kmAt(O, 20.5)).toBeCloseTo(12.4 + 0.94, 5);
    expect([linked(O, 15, 22), linked(O, 20.5, 25), linked(O, 20.5, 12), ahead(O, 25, 11, -1), ahead(O, 25, 12, -1)]).toEqual([false, true, false, true, false]);
    const lu = svc('lu', 0, 25, 6);
    expect([11, 12, 20, 21, 25].map((i) => stopsAt(lu, i, O))).toEqual([true, false, false, true, true]);
  });
  it('點另一條支線的站會改走那條支線', () => {
    const s = toggleStop(svc('hui', 0, 20, 6), 22, O);
    expect([s.from, s.to, s.skip]).toEqual([0, 22, [21]]);
    expect(stopsOf(s, O)).toEqual([...Array.from({ length: 12 }, (_, i) => i), 22]);
    expect(setEnd(svc('hui', 0, 20, 6), 'to', 25, O)).toMatchObject({ to: 25, skip: [] });
  });
  it('支線區間的人數：下游的人都要經過', () => {
    const f = sectionFlow(X.od!, 20, 1, X); // 大橋頭到三重國小
    expect(f.total).toBeCloseTo(sum(X.od!.flatMap((r, o) => (o < 21 ? r.slice(21) : []))), 5);
  });
});

describe('沒有支線的路線結果不變', () => {
  const tree: Line = { ...R, parent: R.stations.map((_, i) => i - 1) };
  for (const [name, p] of [['快慢車與待避線', plan([svcR('short'), svcR('full'), svcR('express')], [16])], ['開局', level.start]] as const) it(name, () => {
    const [a, b] = [R, tree].map((l) => evaluate(l, level, p, PARAMS));
    expect(b).toEqual(a);
    const [x, y] = [R, tree].map((l, k) => { const v = new Live(l.stations.length); v.settle(makeFlow(l, p, [a, b][k])); v.advance(700); return { left: v.left, poses: trackPoses(v, 48) }; });
    expect(y).toEqual(x);
  });
});

describe('旅客', () => {
  const r = run(X, both(), [12, 15, 20], [21, 25]);
  it('上下車人數相等，人次等於全部起訖', () => {
    for (const x of r.riders) expect(sum(x.on)).toBeCloseTo(sum(x.off), 3);
    expect(r.up.stranded + r.down.stranded).toBe(0);
    expect(r.up.riders + r.down.riders).toBeCloseTo(all(X.od!), 3);
  });
  it('支線之間的人只算一次人次，兩段都搭', () => {
    const plain = run(O, both()), ons = (v: typeof r) => sum(v.riders.map((x) => sum(x.on)));
    expect(all(X.od!) - all(O.od!)).toBeCloseTo(pairs * CROSS, 5);
    expect(ons(plain)).toBeCloseTo(all(O.od!), 2);
    expect(ons(r)).toBeCloseTo(all(X.od!) + pairs * CROSS, 2);
    expect(r.up.time[15][24]).toBeCloseTo(r.up.time[15][11] + PARAMS.transferTime + r.down.time[11][24], 5);
    expect(r.farMin).toBeGreaterThan(15); expect(r.farMin).toBeLessThan(35);
  });
  it('每個區間車上的人等於要經過的人', () => {
    for (const [a, dir] of [[r.up, -1], [r.down, 1]] as const) for (const k of [10, 11, 15, 20, 23]) {
      const carried = sum(a.crowd.map((row) => ((row[k] ?? 0) / 100) * PARAMS.capacity * 10));
      expect(Math.abs(carried / sectionFlow(X.od!, k, dir, X).total - 1)).toBeLessThan(0.02);
    }
    expect([r.up.crowd[0][20], r.up.crowd[1][11]]).toEqual([null, null]); // 不走那條支線
  });
  it('沒有車到的支線，旅客搭不到', () => {
    const p = { ...both(), services: [svc('hui', 0, 20, 10)] }, q = run(X, p), lost = sum(X.od!.flatMap((row, o) => row.filter((_, i) => i !== o && (o > 20 || i > 20))));
    expect(q.up.stranded + q.down.stranded).toBeCloseTo(lost, 3);
    expect(q.up.riders + q.down.riders).toBeCloseTo(all(X.od!) - lost, 3);
    expect(judge(X, levelOf(X, [0], [5]), p, q).message).toContain('三重國小');
  });
});

describe('匯合', () => {
  const p = both(6), base = run(O, p), timed = { ...p, services: p.services.map((s, k) => ({ ...s, dwell: base.dwell[k] })) };
  /** 蘆洲開來的車整批移動 by 秒之後的撞線 */
  const moved = (by: number) => { const trains = base.trains.map((t) => (t.dir < 0 && t.service === 1 ? { ...t, run: t.run.map((c) => ({ ...c, arr: c.arr + by, dep: c.dep + by })) } : t)); return { trains, found: checkTrains(O, timed, trains, PARAMS).filter((c) => ['close', 'platform', 'overtake'].includes(c.kind)) }; };
  it('兩條支線的車太接近時，撞線都算在分岔站，不多也不少', () => {
    let hit = 0;
    for (let by = 0; by < 600; by += 10) {
      const { trains, found } = moved(by), l = trains.flatMap((t, k) => { const c = t.dir < 0 && t.run.find((x) => x.i === 11); return c ? [{ k, s: t.service, c }] : []; });
      const want = l.flatMap((a) => l.filter((b) => a.s === 0 && b.s === 1 && (Math.min(mod(a.c.arr - b.c.arr), mod(b.c.arr - a.c.arr)) < PARAMS.headway || [[a, b], [b, a]].some(([f, g]) => mod(g.c.arr - f.c.arr) < f.c.dep - f.c.arr + PARAMS.platformClear))).map((b) => [a.k, b.k].sort((x, y) => x - y).join()));
      expect(found.map((c) => [c.a, c.b].sort((x, y) => x - y).join()).sort()).toEqual(want.sort());
      for (const c of found) expect([c.dir, c.to, [12, 21].includes(c.at)]).toEqual([-1, 11, true]);
      hit += want.length;
    }
    expect(hit).toBeGreaterThan(100);
  });
  it('固定時刻、同時到分岔站時，後面的車在前一站等', () => {
    const [a, b] = p.services, lead = base.trains.filter((t) => t.dir < 0), go = (s: number) => { const t = lead.find((x) => x.service === s)!; return t.run.find((x) => x.i === 11)!.arr - t.run[0].dep; };
    const fix = (d: number) => [0, 1, 2].map((k) => mod(k * 1200 + d)).sort((x, y) => x - y);
    const r = run(O, { ...p, services: [{ ...a, auto: false, departs: [[], fix(0)] }, { ...b, auto: false, departs: [[], fix(go(0) - go(1))] }] });
    expect(r.conflicts.filter((c) => c.kind === 'close')).toEqual([]);
    expect(Math.min(...gaps(at(r, -1, 11)))).toBe(PARAMS.headway);
  });
  it('不同支線上的車互不影響', () => {
    const p = { services: [svc('a', 12, 20, 12, { auto: false }), svc('b', 21, 25, 12, { auto: false })], hardware: gear({ ...ENDS.O }, { depot: [12, 21] }) };
    expect(run(O, p).conflicts).toEqual([]);
  });
  for (const n of [10, 12]) it(`每 ${60 / n} 分一班的兩種車，在幹線上平均錯開`, () => {
    const r = run(O, both(n));
    expect(r.conflicts).toEqual([]);
    for (const dir of [1, -1] as const) {
      const l = at(r, dir, 11);
      expect(l).toHaveLength(2 * n);
      l.forEach((x, k) => expect(x.s).not.toBe(l[(k + 1) % l.length].s));
      for (const g of gaps(l)) expect(Math.abs(g - HOUR / n / 2)).toBeLessThanOrEqual(15);
    }
  });
  it('車輛數接近一趟來回的時間除以班距', () => {
    const p = both(), r = run(O, p), need = p.services.map((s, k) => (2 * tripTime(O, { ...s, dwell: r.dwell[k] }, PARAMS) + 2 * PARAMS.turnback) / 360);
    expect(Math.abs(r.fleet - need.reduce((a, v) => a + Math.ceil(v), 0))).toBeLessThanOrEqual(1);
  });
});

describe('在分岔站掉頭', () => {
  const short = (points = {}, more = {}) => ({ services: [...both().services, svc('short', 0, 11, 5)], hardware: gear({ ...ENDS.O, ...points }, more) });
  it('沒有設備不能掉頭，分岔後任一邊的袋狀軌都行', () => {
    expect(run(O, short()).noTurn).toEqual([{ service: 2, station: 11 }]);
    for (const k of [11, 20]) { const r = run(O, short({ [k]: 'siding' })); expect([r.noTurn, r.conflicts]).toEqual([[], []]); expect(turnAt(O, short({ [k]: 'siding' }).hardware, 11, 'to')).toEqual({ kind: 'siding', section: k }); }
  });
  it('支線區間車要用自己那條支線的橫渡線', () => {
    const p = (k: number) => ({ services: [svc('hui', 0, 20, 10), svc('lu', 11, 25, 10)], hardware: gear({ ...ENDS.O, [k]: 'x' }, { passing: [11], platform: [11] }) });
    expect(run(O, p(11)).noTurn).toEqual([{ service: 1, station: 11 }]);
    const r = run(O, p(20));
    expect([r.noTurn, r.conflicts]).toEqual([[], []]);
  });
  it('小碧潭與新北投：支線與主線共用一站', () => {
    for (const [line, p] of [
      [G, { services: [svc('main', 0, 18, 10), svc('xb', 16, 19, 4)], hardware: gear({ ...ENDS.G, 15: 'siding' }, { depot: [19] }) }],
      [G, { services: [svc('main', 0, 18, 8), svc('xb', 0, 19, 4)], hardware: gear(ENDS.G, { depot: [19] }) }],
      [Rx, { services: [svc('main', 0, 27, 10), svc('xb', 21, 28, 6)], hardware: gear({ ...ENDS.R, 20: 'siding' }, { depot: [22] }) }],
    ] as [Line, Plan][]) {
      const r = run(line, p);
      expect([r.noTurn, r.conflicts]).toEqual([[], []]);
      expect(r.up.stranded + r.down.stranded).toBe(0);
      expect(r.up.riders + r.down.riders).toBeCloseTo(all(line.od!), 2);
    }
  });
});

describe('行駛中的列車', () => {
  const p = both(), r = run(X, p), f = makeFlow(X, p, r);
  it('每班車由起點開到終點再掉頭，位置連續，車上的人和旅客分配相同', () => {
    const v = new Live(26), was = new Map<object, number>(), done = new Map<number, number>();
    v.settle(f);
    let checked = 0, inside = 0;
    for (let k = 0; k < 720; k++) {
      v.advance(5);
      for (const c of v.cars) {
        const x = carPos(c, v.time), q = was.get(c), { run: l, dir } = c.ride, s = Number.isInteger(x) ? -1 : Math.floor(x);
        if (s >= 0) expect(l.some((a, j) => j > 0 && Math.max(a.i, l[j - 1].i) === s + 1)).toBe(true); // 在自己路線的區間裡
        if (s === 20) inside++;
        if (q !== undefined && s >= 0 && Math.floor(q) === s && !Number.isInteger(q)) expect((x - q) * dir).toBeGreaterThanOrEqual(0);
        was.set(c, x);
        expect(c.from.fresh).toBe(false);
        const ride = r.riders[f.rides.indexOf(c.ride)], past = l.slice(0, c.next);
        expect(c.load).toBeCloseTo(sum(past.map((a) => ride.on[a.i] - ride.off[a.i])), 3); checked++;
      }
      for (const t of v.turning) if (t.at > v.time - 5) { const e = t.ride.run.at(-1)!.i; done.set(e, (done.get(e) ?? 0) + 1); }
      for (const y of [...trackPoses(v, 48), ...linePoses(v, 1)]) expect([y.x, y.dx, y.lane, y.spin, y.alpha].every(Number.isFinite)).toBe(true);
    }
    expect([done.get(0), done.get(20), done.get(25)]).toEqual([20, 10, 10]);
    expect(checked).toBeGreaterThan(10000); expect(inside).toBeGreaterThan(100);
    expect(sum(v.left.flat())).toBe(0);
  });
});

describe('疏運與故障', () => {
  const p: Plan = { ...both(), hardware: gear({ ...ENDS.O, 11: 'siding' }, { depot: [0, 25] }) }, r = run(O, p), M = 60;
  const event = (place: number, dirs: Dir[]): SurgeEvent => ({ id: 'e', name: '', story: '', tip: '', place, hour: 21, waves: [{ i: place, people: 6000, from: 5 * M, peak: 12 * M, to: 25 * M }], dirs, park: { t20: 1, d25: 2 }, end: HOUR, limit: 1500, grace: 180, dwell: 45, background: 0.4, perDot: 50, best: 2, good: 3 });
  it('兩條支線的端點都能停放，但不能直接開到另一條支線載客', () => {
    const b = prepare(O, event(22, [-1]), p, r, r.fleet + 5), pk = park(b);
    expect(b.yards.map((y) => y.id)).toEqual(['t0', 'd0', 'd25', 't20', 't25', 's11']);
    expect(pk).toEqual({ d25: 2, t20: 1, d0: 2 });
    expect(route(b, pk, [], usual(b, 't20'), 120)).toBeNull();
    const x = soonest(b, pk, [], usual(b, 'd25'), 60)!, o = simulate(b, [x]);
    expect(x.legs.map((l) => l.train.run.map((c) => c.i).filter(Number.isInteger))).toEqual([pathOf(O, 25, 0)]);
    expect(o.moved).toBeGreaterThan(0); expect(o.clear).not.toBeNull();
    const s = new SurgeScene(b, o, pk, [x]);
    for (let t = 0; t < HOUR; t += 30) { s.time = t; for (const y of trackPoses(s, 48)) expect([y.x, y.lane, y.alpha].every(Number.isFinite)).toBe(true); }
  });
  it('分岔站兩個方向都有人時，各支線都載得完', () => {
    const b = prepare(O, event(11, [1, -1]), p, r, r.fleet), o = simulate(b, []);
    expect(o.clear).not.toBeNull();
    // 分岔站寫出各支線還有幾人在等，加起來就是往這個方向等車的人
    for (let t = 0; t < 40 * M; t += 20) {
      const l = o.split(11, t), all = o.waiting(1, 11, t).all;
      expect(l.map((x) => x.kid)).toEqual([12, 21]); expect(Math.min(...l.map((x) => x.people))).toBeGreaterThanOrEqual(0);
      expect(Math.abs(l[0].people + l[1].people - all), `${t}`).toBeLessThan(1);
    }
    expect(o.split(10, 600)).toEqual([]);
    // 開往迴龍的車不載去蘆洲的人
    for (const t of o.trips) for (const [i, v] of t.loads.entries()) if (v > 0) expect(t.train.run.some((c) => c.i === i)).toBe(true);
  });
  it('支線不通後恢復，晚點的車在分岔站仍保持間隔', () => {
    const late = delayed(O, p, r.trains, { i: 22, dir: -1, from: 600, to: 900 }, PARAMS)!;
    expect(late).not.toBeNull();
    expect(late.some((t, k) => t.run.at(-1)!.arr > r.trains[k].run.at(-1)!.arr)).toBe(true);
    expect(checkTrains(O, { ...p, services: p.services.map((s, k) => ({ ...s, dwell: r.dwell[k] })) }, late, PARAMS)).toEqual([]);
  });
});
