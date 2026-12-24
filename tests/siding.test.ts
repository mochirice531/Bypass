import { level, packed as line } from './packed.ts';
import { describe, expect, it } from 'vitest';
import { Live, makeFlow } from '../src/core/live.ts';
import { trackPoses } from '../src/core/pose.ts';
import { PARAMS } from '../src/core/params.ts';
import { SurgeScene } from '../src/core/scene.ts';
import { checkTrains } from '../src/core/schedule.ts';
import { fit, park, places, prepare, remaining, simulate, type Dispatch } from '../src/core/surge.ts';
import type { Plan } from '../src/core/types.ts';
import { EVENTS } from '../src/data/events.ts';
import { gear, plan, run, svc } from './helpers.ts';

/** 播放一小時，逐秒檢查袋狀軌 */
function watch(p: Plan) {
  const { r } = run(p), v = new Live(line.stations.length);
  expect(r.conflicts).toHaveLength(0);
  v.settle(makeFlow(line, p, r));
  let two = 0, gone = 0, tint = 0;
  const seen = new Set<string>();
  for (let k = 0; k < 3600; k++) {
    v.advance(1);
    const at = new Map<number, number>();
    for (const q of trackPoses(v, 48)) if (p.hardware.points[Math.floor(q.x)] === 'siding' && q.alpha > 0.15 && Math.abs(q.lane) < 0.35 && Math.abs((q.x % 1) - 0.5) < 0.35) at.set(Math.floor(q.x), (at.get(Math.floor(q.x)) ?? 0) + 1);
    if ([...at.values()].some((c) => c > 1)) two++;
    for (const t of v.turning) {
      const key = `${t.ride.service.id}${t.ride.dir}${t.at}`;
      if (t.ride.turn?.kind === 'siding' && t.gone !== null) gone++;
      if (t.into && t.into.id !== t.ride.service.id && !seen.has(key)) { seen.add(key); tint++; }
    }
  }
  return { two, gone, tint };
}

describe('疏運時的側線', () => {
  for (const e of EVENTS) it(`${e.name}：不會同時停兩列，也不會在側線裡消失`, () => {
    const p = plan([svc('short'), svc('full'), svc('express')], [17, 24]), b = prepare(line, e, p, run(p).r, level.fleet), parking = park(b), xs: Dispatch[] = [];
    // 一組照區間車行駛，會在袋狀軌結束行程
    for (const as of ['short', undefined]) for (const from of places(e)) for (const dir of e.dirs) for (const y of b.yards) if (xs.length < 3 && remaining(parking, xs, y.id) > 0) {
      for (let t = 900; t < 3000; t += 60) { const x = fit(b, parking, xs, { yard: y.id, from, dir, as }, t, 900); if (x) { xs.push(x); break; } }
    }
    expect(xs.length).toBeGreaterThan(0);
    const s = new SurgeScene(b, simulate(b, xs), parking, xs);
    let two = 0, gone = 0, before: { id: string; x: number }[] = [];
    for (let k = 0; k < e.end - 1; k++) {
      s.advance(1);
      const at = new Map<number, number>(), now = trackPoses(s, 48), inside = now.filter((q) => b.plan.hardware.points[Math.floor(q.x)] === 'siding' && q.alpha > 0.15 && Math.abs(q.lane) < 0.35 && Math.abs((q.x % 1) - 0.5) < 0.35);
      for (const q of inside) at.set(Math.floor(q.x), (at.get(Math.floor(q.x)) ?? 0) + 1);
      if ([...at.values()].some((c) => c > 1)) two++;
      for (const q of before) if (!now.some((v) => v.alpha > 0.3 && Math.abs(v.x - q.x) < 0.2)) gone++;
      before = inside.map(({ id, x }) => ({ id, x }));
    }
    expect({ two, gone }).toEqual({ two: 0, gone: 0 });
  }, 40000);

  it('預備車在機廠掉頭：同一組開進去再開出來，不會中途消失', () => {
    // 停在劍潭以北的袋狀軌，要從唭哩岸往市區載客，得先往北到機廠掉頭
    const e = { ...EVENTS[2], waves: [{ i: 20, people: 4000, from: 600, peak: 1500, to: 2400 }], place: 20, dirs: [-1 as const] }, p = gear(plan([svc('full')]), { 15: 'siding', 21: 'x' });
    const q = prepare(line, e, p, run(p).r, level.fleet), parking = park(q, { s15: 1 }), y = fit(q, parking, [], { yard: 's15', from: 20, dir: -1 }, 600, 600)!;
    expect(y.legs.map((l) => l.train.run.at(-1)!.i)).toEqual([22, 0]);
    const s = new SurgeScene(q, simulate(q, [y]), parking, [y]), a = y.legs[0].train.run.at(-1)!.arr, z = y.legs[1].train.run[0].dep;
    s.advance(a - 30);
    let hidden = 0, before = trackPoses(s, 48).filter((v) => v.tag === 1);
    for (let t = a - 29; t < z + 60; t++) {
      s.advance(1);
      const now = trackPoses(s, 48).filter((v) => v.tag === 1);
      expect(now.length).toBeLessThanOrEqual(1);
      if (!now.length) hidden++;
      if (now[0] && before[0]) expect(Math.hypot((now[0].x - before[0].x) * 48 + now[0].dx - before[0].dx, (now[0].lane - before[0].lane) * 15)).toBeLessThan(6);
      if (now[0]?.x === 22 && now[0].alpha < 0.9) expect(now[0].lane).toBeGreaterThan(1.5); // 只在機廠裡看不見
      before = now;
    }
    expect(hidden).toBeGreaterThan(0);
  }, 30000);

  it('散場站是有橫渡線的多月台時，機廠的預備車開到那裡當場掉頭，不擋到別的車', () => {
    const wide = (p: Plan): Plan => gear({ ...p, hardware: { ...p.hardware, passing: [16, 13], platform: [13] } }, { 13: 'x' }), base = plan([svc('short', { perHour: 2 }), svc('full'), svc('express')], [16]);
    const trip = (p: Plan) => { const q = prepare(line, EVENTS[2], p, run(p).r, level.fleet), k = park(q, {}), y = fit(q, k, [], { yard: 'd22', from: 13, dir: 1 }, 600, 600, false, 100); return { q, k, y }; };
    const { q, k, y } = trip(wide(base));
    expect(y!.legs.map((l) => l.train.run.at(-1)!.i)).toEqual([13, 27]);
    const a = y!.legs[0].train.run.at(-1)!.arr, z = y!.legs[1].train.run[0].dep, far = trip(base).y;
    expect(z - a).toBeGreaterThanOrEqual(PARAMS.quickTurn);
    if (far) expect(far.legs[1].train.run.find((c) => c.i === 13)!.arr).toBeGreaterThan(z + 900); // 沒有時要繞遠路
    expect(y!.rest.filter((u) => u.at === 13).map((u) => u.kind).sort()).toEqual(['cross', 'loop']);
    const s = new SurgeScene(q, simulate(q, [y!]), k, [y!]);
    s.advance(a - 60);
    let before = trackPoses(s, 48).filter((v) => v.tag === 1);
    for (let t = a - 59; t < z + 120; t++) {
      s.advance(1);
      const now = trackPoses(s, 48).filter((v) => v.tag === 1);
      expect(now).toHaveLength(1);
      expect(Math.hypot((now[0].x - before[0].x) * 48 + now[0].dx - before[0].dx, (now[0].lane - before[0].lane) * 15)).toBeLessThan(6);
      before = now;
    }
  }, 30000);

  it('散場站停久一點排不開時，會縮短停車時間，不讓平常的列車撞在一起', () => {
    for (const p of [plan([svc('short', { perHour: 6 }), svc('full')]), plan([svc('short'), svc('full'), svc('express')], [17, 24])]) for (const e of EVENTS) {
      const b = prepare(line, e, p, run(p).r, level.fleet);
      expect(checkTrains(line, { ...p, services: b.services }, b.trains, PARAMS)).toHaveLength(0);
    }
  }, 40000);
});

describe('袋狀軌', () => {
  const cases: [string, () => Plan][] = [
    ['區間車每 15 分', () => plan([svc('short'), svc('full')])],
    ['區間車每 10 分', () => plan([svc('short', { perHour: 6 }), svc('full')])],
    ['加上快車', () => plan([svc('short', { perHour: 6 }), svc('full'), svc('express')], [19])],
    ['兩種區間車', () => gear(plan([svc('short'), svc('full'), { ...svc('short', { to: 15 }), id: 'short1' }]), { 15: 'siding' })],
  ];
  for (const [name, p] of cases) it(`${name}：不會同時停兩列，也不會憑空消失`, () => { const { two, gone } = watch(p()); expect({ two, gone }).toEqual({ two: 0, gone: 0 }); }, 30000);
  it('接著開另一種車時，掉頭後換成它的顏色', () => { expect(watch(cases[2][1]()).tint).toBeGreaterThan(0); }, 30000);
});
