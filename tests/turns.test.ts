import { describe, expect, it } from 'vitest';
import { prepare, retake, simulate, suggest } from '../src/core/surge.ts';
import { sectionOf, WAYS, type Turns } from '../src/core/turns.ts';
import { earned } from '../src/core/trust.ts';
import type { Plan } from '../src/core/types.ts';
import { at, mix } from './day.ts';
import { gear } from './helpers.ts';
import { ALL_EVENTS, course, level, line, lineAt, R } from './R.ts';

const e = R.outage!, k = e.block!, M = { many: true };
const near = (p: Plan, a: number, z: number) => gear(p, { [a]: 'siding', [z]: 'siding' });
const base = (p: Plan, t: Turns = null) => prepare(lineAt(e.hour), e, p, at(p, 'pm').r, level.fleet, undefined, t);
const A = mix(8, 2, 2, [16]), B = mix(6, 3, 3, [16]), C = mix(10, 0, 2, [14], M);

describe('緊急事件：單線雙向', () => {
  it('兩端都有能換軌的設備、又離得夠近才能用；蓋得越近區段越短', () => {
    expect(sectionOf(line, A, k.i).ok).toBe(false);
    expect(sectionOf(line, near(A, 12, 14), k.i)).toEqual({ a: 12, z: 15, ok: true });
    expect(sectionOf(line, near(A, 11, 15), k.i)).toEqual({ a: 11, z: 16, ok: true });
    expect(sectionOf(line, gear(A, { 12: 'siding' }), k.i).ok).toBe(false);
  });

  for (const [name, p] of [['8/2/2', near(A, 12, 14)], ['6/3/3', near(B, 12, 15)]] as const) for (const t of WAYS) it(`${name}，${t.join(' 比 ')}：兩個方向不會同時在單線裡，只晚不早，故障前不受影響，之後晚點逐漸減少`, () => {
    const b = base(p, t), { a, z } = sectionOf(line, p, k.i), old = base(p).from!.r.trains;
    expect(b.stuck).toBeUndefined();
    const inside = b.trains.flatMap((v) => { const l = v.run.flatMap((c, r) => { const n = v.run[r + 1]; return n && Math.min(c.i, n.i) >= a! && Math.max(c.i, n.i) <= z! ? [[c.dep, n.arr]] : []; }); return l.length ? [{ dir: v.dir, from: l[0][0], to: l.at(-1)![1] }] : []; }).filter((x) => x.from >= k.from && x.from < k.to - 1);
    expect(inside.length).toBeGreaterThan(4);
    for (const x of inside) for (const y of inside) if (x.dir !== y.dir) expect(x.to <= y.from || y.to <= x.from).toBe(true);
    // 展開的順序是每一班車連續五個小時，第三個是故障的那一小時
    const late = b.trains.map((v, n) => { const o = old[Math.floor(n / 5)], by = ((n % 5) - 2 - Math.floor(o.run[0].dep / 3600)) * 3600; return Math.max(...v.run.map((c, r) => c.dep - o.run[r].dep - by)) * (v.run.every((c, r) => c.dep - o.run[r].dep - by > -0.01) ? 1 : NaN); });
    expect(late.some(Number.isNaN)).toBe(false);
    const worst = (h: number) => Math.max(...late.filter((_, n) => n % 5 === h));
    expect(worst(0)).toBeLessThan(0.02);
    expect(worst(4)).toBeLessThan(Math.max(worst(2), worst(3)));
  }, 30000);

  it('不輪流時，往不通方向的車一班也過不去', () => {
    const b = base(A);
    expect(b.trains.some((t) => t.dir === k.dir && t.run.some((c, r) => c.i === k.i && r < t.run.length - 1 && c.dep >= k.from && c.dep < k.to - 1))).toBe(false);
  }, 20000);

  it('不派車又不輪流會失敗；只靠預備車最多 1 顆星；放法選對就有 3 顆星', () => {
    for (const p of [near(A, 12, 14), near(B, 12, 14)]) {
      const b = base(p);
      expect(simulate(b, []).fail).not.toBeNull();
      const v = simulate(b, suggest(b, 300).xs);
      expect([v.fail, v.grade]).toEqual([null, 1]);
      expect(Math.max(...WAYS.map((t) => simulate(retake(b, t), []).grade))).toBe(3);
    }
  }, 60000);

  it('三種放法各有一種情況最好：月台最多人的時候，人數最少', () => {
    const best = (p: Plan) => { const b = base(p), l = WAYS.map((t) => simulate(retake(b, t), []).worst.people); return l.indexOf(Math.min(...l)); };
    expect([best(near(A, 12, 14)), best(near(B, 11, 14)), best(near(C, 12, 15))]).toEqual([0, 1, 2]);
  }, 60000);

  it('故障前的時刻和放法無關，所以故障那一刻還能換', () => {
    const p = near(A, 12, 14), l = [null, ...WAYS].map((t) => simulate(base(p, t), []));
    for (const o of l) for (const t of [0, k.from / 2, k.from]) expect(o.platform(e.place, t)).toBeCloseTo(l[0].platform(e.place, t), 3);
  }, 30000);

  it('不增加建設額度，所以額度的總數和以前一樣', () => {
    expect(ALL_EVENTS.map((x) => x.id)).not.toContain(e.id);
    expect(earned(course, course.goals.length, ALL_EVENTS.map(() => 3), course.extras.length)).toBe(19);
  });
});
