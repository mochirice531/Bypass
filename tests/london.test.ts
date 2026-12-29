import { describe, expect, it } from 'vitest';
import { eventPeriod, eventPlan, evaluatePeriod } from '../src/core/day.ts';
import { laneParts, setLane } from '../src/core/edit.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { judge } from '../src/core/goals.ts';
import { paramsOf } from '../src/core/params.ts';
import { prepare, simulate, suggest } from '../src/core/surge.ts';
import type { Service } from '../src/core/types.ts';
import { LINES } from '../src/data/lines/index.ts';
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
  it('全部走慢車軌，遠方的人到不了第 2 級', () => { expect(am({ run: [['full', 12], ['express-w', 6], ['express-a', 4], ['express-c', 2]] }).v.achieved).toBe(1); }, 30000);
  it('按鈕一次切換整段；端點在段裡的車沒有那一段可選', () => {
    const w = { id: 'express-w', ...D.templates['express-w'] } as Service, parts = laneParts(w, D.line);
    expect(parts.map((x) => [x.from, x.to, x.fast])).toEqual([[10, 13, false], [13, 18, false]]);
    const fast = setLane(w, N, true, D.line); expect(fast.skip).toEqual(N); expect(laneParts(fast, D.line).map((x) => x.fast)).toEqual([false, true]);
    expect(setLane(fast, N, false, D.line).skip).toEqual([]);
    expect(laneParts({ ...w, to: 15 }, D.line).map((x) => x.from)).toEqual([10]);
    expect(laneParts({ id: 'full', ...D.templates.full } as Service, D.line)).toHaveLength(1);
  });
  it('別的路線沒有這條規則', () => { for (const d of Object.values(LINES)) if (d.id !== 'ML') expect(d.line.slowOnly, d.id).toBeUndefined(); });
});
describe('球場散場', () => {
  const e = D.events[0], t = eventPeriod(e), l = D.lineOf(t);
  it.each(WAYS.ML!.at(-1)!.map((w, k) => [k, w] as const))('第 %i 種班表：不派車會失敗，派得好有 3 顆星', (_, w) => {
    const p = eventPlan(make(D, w), e), b = prepare(D.lineAt(e.hour), e, p, evaluate(l, D.levelOf(t), p, paramsOf(l)), D.level.fleet);
    expect(simulate(b, []).fail?.kind).toBe('platform'); const o = simulate(b, suggest(b).xs); expect(o.fail).toBeNull(); expect(o.grade).toBe(3);
  }, 60000);
});
