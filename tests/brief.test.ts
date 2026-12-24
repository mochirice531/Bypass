import { beforeAll, describe, expect, it } from 'vitest';
import { EMERGENCY, EVENTS } from '../src/data/events.ts';
import { idle, news } from '../src/core/brief.ts';
import { crowdest, park, simulate, suggest, type SurgeBase } from '../src/core/surge.ts';
import { mix, surge } from './day.ts';
import { gear } from './helpers.ts';

describe('派車後的回報', () => {
  for (const e of EVENTS) it(`${e.name}：每組車離開時說載了幾人，每站清空時都會說一次`, () => {
    const b = surge(e, mix(6, 3, 3, [16])), { xs } = suggest(b), o = simulate(b, xs), l = news(b, xs, o), all = l.map((n) => n.text + n.more).join();
    xs.forEach((x, k) => {
      const trip = o.trips.find((t) => t.of?.x === x && t.of.leg === x.legs.length - 1)!;
      expect(l.filter((n) => n.text === `第 ${k + 1} 組載走 ${(Math.round(trip.carried / 10) * 10).toLocaleString('en-US')} 人`)).toHaveLength(1);
    });
    expect(o.clears.length).toBeGreaterThan(0);
    for (const q of o.clears) { expect(all.split(b.line.stations[q.i].name).length).toBeGreaterThan(1); expect(o.platform(q.i, q.t + 1)).toBeLessThan(b.event.limit * 0.1); }
    expect(Math.max(...o.clears.map((q) => q.t))).toBe(o.clear);
    expect(l.map((n) => n.t)).toEqual(l.map((n) => n.t).sort((p, q) => p - q));
  }, 30000);
});

describe('自動快轉', () => {
  let b: SurgeBase, p: ReturnType<typeof park>, xs: ReturnType<typeof suggest>['xs'];
  beforeAll(() => { b = surge(EVENTS[0], mix(6, 3, 3, [16])); ({ parking: p, xs } = suggest(b)); }, 30000);
  it('月台接近危險、或預備車正在載客時，恢復原速', () => {
    const o = simulate(b, xs), c = xs[0].legs.at(-1)!.train.run.find((q) => q.stops && q.i === 27)!;
    expect(idle(b, p, xs, o, c.arr)).toBe(false);
    for (let t = 0; t < b.event.end; t += 30) if (idle(b, p, xs, o, t)) for (let k = 0; k <= 180; k += 30) expect(crowdest(b, o, Math.min(b.event.end, t + k)).v).toBeLessThanOrEqual(b.event.limit * 0.6);
  });
  it('人潮來之前與載完之後會快轉，省下至少一成的時間', () => {
    const o = simulate(b, xs), n = Array.from({ length: Math.floor(o.clear! / 10) }, (_, k) => idle(b, p, xs, o, k * 10));
    expect(n[0]).toBe(true);
    expect(n.filter(Boolean).length / n.length).toBeGreaterThan(0.15);
  });
  it('預備車停得遠又還沒排夠時，不替玩家快轉掉決定的時間', () => {
    const m = surge(EVENTS[2], mix(6, 3, 3, [16]));
    expect(idle(m, park(m), [], simulate(m, []), 60)).toBe(false);
  }, 30000);
  it('緊急事件通車前都照原速', () => {
    const e = surge(EMERGENCY, gear(mix(6, 3, 3, [16]), { 10: 'siding' })), o = simulate(e, []);
    for (let t = 0; t < EMERGENCY.block!.to; t += 60) expect(idle(e, park(e), [], o, t)).toBe(false);
  }, 30000);
});
