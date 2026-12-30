import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/core/evaluate.ts';
import { checkTrains } from '../src/core/schedule.ts';
import { crowdOf, idle, prepareRing, runRing, send, sendAll, type Sent, type Way } from '../src/core/ringSurge.ts';
import { CLOSING as E, JO, planOf, readSlots } from '../src/data/lines/JO.ts';

const M = 60, line = JO.lineOf('pm'), baseOf = (slots: string) => { const plan = planOf(readSlots(slots)), r = evaluate(line, JO.levelOf('pm'), plan, line.params!); return prepareRing(line, E, plan, r, JO.level.fleet); };
/** 晚上常見的五種排法 */
const all = ['LLWXX', 'LXLWX', 'LLNWX', 'LASXX', 'LLLLX'].map((s) => [s, baseOf(s)] as const);
/** 有車就按，一直按到結束 */
const mash = (b: (typeof all)[number][1], way: Way) => { let l: Sent[] = []; for (let t = 0; t < E.end; t += 30) { const x = send(b, l, { t, way }); if (x) l = [...l, x]; } return l; };
const go = (b: (typeof all)[number][1], text: string) => { const xs = sendAll(b, text.split(' ').map((x) => ({ way: x[0] === '進' ? 'in' : 'back', t: +x.slice(1) * M }))); return { xs, o: runRing(b, xs) }; };

describe('樂園打烊', () => {
  it.each(all)('%s：不派車、只按開進環、只按來回，都載不完', (_, b) => {
    expect(b.reserve).toBe(E.trains); expect(runRing(b, []).grade).toBe(0);
    for (const way of ['in', 'back'] as const) { const l = mash(b, way); expect(l.length).toBeGreaterThan(3); expect(runRing(b, l).grade, way).toBe(0); }
  });
  it.each([['LLWXX', '進7 進26', '回5 進25'], ['LXLWX', '回4 進31', '進9 進34'], ['LLNWX', '回5 進25', '回3 回21 進26'], ['LASXX', '進2 回30', '回5 回19 回30']])('%s：至少兩種派法拿 3 顆星', (s, ...ways) => {
    const b = all.find(([k]) => k === s)![1];
    for (const w of ways) expect(go(b, w).o, w).toMatchObject({ grade: 3, fail: null });
  });
  it('派出去的車不和別人撞線；來回的車會回來再用，開進環的不會', () => {
    const b = all[0][1], { xs } = go(b, '回2 進6 回24 進28'), plan = { ...b.plan, services: [...b.plan.services, b.services.in, b.services.back] };
    expect(xs).toHaveLength(4);
    expect(checkTrains(line, plan, [...b.trains, ...xs.flatMap((x) => x.trains)], { ...line.params!, headway: E.near, platformClear: 30 })).toEqual([]);
    for (const x of xs) { expect(x.call).toBeGreaterThan(x.t); expect(x.hub).toBeGreaterThan(x.go); expect(x.again === null).toBe(x.way === 'in'); }
    expect(idle(b, xs.slice(0, 1), xs[0].again! - 1)).toBe(3); expect(idle(b, xs.slice(0, 1), xs[0].again!)).toBe(4); expect(idle(b, xs.slice(1, 2), E.end)).toBe(3);
  });
  it('人數對得起來：載走的不會比走出來的多，載完時月台沒有人', () => {
    const { o } = go(all[0][1], '回5 進25'); expect(o.carried.reduce((a, v) => a + v, 0)).toBeLessThanOrEqual(crowdOf(E));
    expect(o.gate[o.clear! / 5]).toBeLessThan(40); expect(Math.min(...o.gate, ...o.hub)).toBeGreaterThanOrEqual(0);
  });
});
