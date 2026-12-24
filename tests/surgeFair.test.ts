import { describe, expect, it } from 'vitest';
import { EVENTS } from '../src/data/events.ts';
import { eventPeriod, eventPlan } from '../src/core/day.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { judge } from '../src/core/goals.ts';
import { PARAMS } from '../src/core/params.ts';
import { arriveAt, callOf, park, places, plain, remaining, simulate, soonest, usual, type Dispatch, type SurgeBase } from '../src/core/surge.ts';
import type { Dir, Plan } from '../src/core/types.ts';
import { lineOf } from '../src/data/day.ts';
import { levelOf } from '../src/data/level.ts';
import { mix, surge } from './day.ts';

const M = 60;
const PLANS: [string, () => Plan][] = [
  ['8／2／2', () => mix(8, 2, 2, [16])], ['6／3／3', () => mix(6, 3, 3, [16])], ['10／0／2', () => mix(10, 0, 2, [14], { many: true })],
  ['6／2／4', () => mix(6, 2, 4, [16, 19], { many: true })], ['6／5／2', () => mix(6, 5, 2, [13, 17])], ['8／3／2', () => mix(8, 3, 2, [16])],
];
/** 在想要的時刻各排一組，由最準時的停放處開出 */
function plan(b: SurgeBase, wants: [number, Dir?][]) {
  const p = park(b), at = places(b.event);
  let xs: Dispatch[] = [];
  for (const [t, dir] of wants) {
    const l = b.yards.filter((y) => remaining(p, xs, y.id) > 0).flatMap((y) => {
      const u = usual(b, y.id), o = dir && dir !== u.dir ? { yard: y.id, dir, from: dir > 0 ? Math.min(...at) : Math.max(...at), as: plain(b, dir) } : u, s = soonest(b, p, xs, o, M);
      return s ? [arriveAt(b, p, xs, o, t, callOf(b, s).arr - s.t, M) ?? s] : [];
    }).sort((x, y) => Math.abs(callOf(b, x).arr - t) - Math.abs(callOf(b, y).arr - t));
    if (!l.length) return null;
    xs = [...xs, l[0]];
  }
  return xs;
}
const by = (b: SurgeBase, k: number) => (b.event.waves[0].from - EVENTS[k].waves[0].from) / M;

describe('難度少受平常班表影響：懂了這件疏運的道理，大致照做就多半能過', () => {
  for (const [name, p] of PLANS) {
    it(`跨年散場，每波各派一組：${name}`, () => {
      const b = surge(EVENTS[1], p()), d = by(b, 1), l = [9, 12, 15, 17].flatMap((x) => [37, 39, 41, 43].map((y) => plan(b, [[(x + d) * M], [(y + d) * M]])));
      expect(simulate(b, []).fail).not.toBeNull();
      expect(l.filter((xs) => xs && !simulate(b, xs).fail).length / l.length).toBeGreaterThanOrEqual(0.5);
    }, 60000);
    it(`圓山音樂節，兩個方向各排一組：${name}`, () => {
      const b = surge(EVENTS[2], p()), d = by(b, 2), l = [33, 35, 37, 39].flatMap((x) => [33, 35, 37, 39].map((y) => plan(b, [[(x + d) * M, -1], [(y + d) * M, 1]])));
      expect(simulate(b, []).fail).not.toBeNull();
      expect(l.filter((xs) => xs && !simulate(b, xs).fail).length / l.length).toBeGreaterThanOrEqual(0.5);
    }, 60000);
  }
  it('散場時刻只依平常班表決定，改臨時班表不會跟著動', () => {
    const p = mix(8, 2, 2, [16]);
    for (const e of EVENTS.slice(1)) expect(surge(e, p, mix(8, 0, 2, [16])).event.waves).toEqual(surge(e, p).event.waves);
  }, 60000);
});

describe('臨時班表沒有一招通吃', () => {
  // 完整的試算（783 份）見規劃書 3.2，這裡挑會改變結果的一部分
  for (const [name, p] of PLANS.slice(0, 5)) it(`平常 ${name}：不多開車也不派車就能過關的很少，而且沒有一份能通過三件`, () => {
    const daily = p(), won = new Map<string, number>();
    let free = 0, all = 0;
    for (const e of EVENTS) for (const f of [6, 8]) for (const s of [0, 2, 4]) for (const x of [2, 4]) {
      const t = { ...mix(f, s, x, daily.hardware.passing, { many: true }), hardware: daily.hardware }, id = eventPeriod(e), v = judge(lineOf(id), levelOf(id), t, evaluate(lineOf(id), levelOf(id), t, PARAMS));
      if (v.blocked && v.blocked !== 'local') continue;
      const b = surge(e, daily, t), o = simulate(b, []), key = `${f}/${s}/${x}`;
      all++;
      if (!o.fail && o.used === 0) { free++; won.set(key, (won.get(key) ?? 0) + 1); }
      expect(eventPlan(daily, e).hardware).toBe(daily.hardware);
    }
    expect(all).toBeGreaterThan(6);
    expect(Math.max(0, ...won.values())).toBeLessThan(EVENTS.length);
    expect(free / all).toBeLessThan(0.15);
  }, 60000);
});
