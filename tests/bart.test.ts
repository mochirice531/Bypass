import { describe, expect, it } from 'vitest';
import { eventPeriod, eventPlan, evaluatePeriod } from '../src/core/day.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { checks } from '../src/core/check.ts';
import { paramsOf, tuned } from '../src/core/params.ts';
import { prepare, simulate, suggest } from '../src/core/surge.ts';
import { spentOn } from '../src/core/trust.ts';
import { LINES } from '../src/data/lines/index.ts';
import { readLine } from '../src/ui/save.ts';
import { make, WAYS, type Way } from './ways.ts';

const T = LINES.TB!, at = (y: number, r: number, b: number, g: number, hw?: Way['hw']) => make(T, { run: [['full', y], ['express-r', r], ['express-b', b], ['express-g', g]], hw });
const am = (p: ReturnType<typeof at>) => evaluatePeriod(T, p, 'am');
describe('海底隧道', () => {
  it('總共 24 班，只是分法不同，最擠就差很多；平均分不是最好，全給人多的也不是', () => {
    const [even, best, greedy] = [at(6, 6, 6, 6), at(8, 6, 4, 6), at(12, 6, 3, 3)].map((p) => am(p));
    for (const r of [even, best, greedy]) expect(r.conflicts).toEqual([]);
    expect(even.peak!.value - best.peak!.value).toBeGreaterThan(20); expect(greedy.peak!.value - best.peak!.value).toBeGreaterThan(60);
  }, 30000);
  it('隧道裡每班車至少隔 140 秒；多於 24 班就撞線，更新號誌後 28 班也過得去', () => {
    const r = am(at(8, 6, 4, 6)), l = r.trains.filter((t) => t.dir < 0).map((t) => t.run.find((s) => s.i === 8)!.arr % 3600).sort((a, b) => a - b);
    expect(l).toHaveLength(24); l.forEach((v, k) => expect(((l[(k + 1) % 24] - v) + 3600) % 3600).toBeGreaterThanOrEqual(140));
    expect(am(at(10, 6, 6, 6)).conflicts.length).toBeGreaterThan(0); expect(am(at(10, 6, 6, 6, { signal: true })).conflicts).toEqual([]);
  }, 30000);
  it('更新號誌要額度，只有這條線能更新，存檔讀得回來', () => {
    const p = at(6, 6, 6, 6, { signal: true }); expect(spentOn(T.line, T.level.start.hardware, p.hardware)).toBe(6); expect(checks(T).plan(p)).toBe(true);
    expect(readLine(T, { plan: p, best: 0, extra: [], told: [], records: {}, temps: {} })?.plan.hardware.signal).toBe(true);
    for (const d of Object.values(LINES)) if (d.id !== 'TB') { expect(d.signal, d.id).toBeUndefined(); expect(checks(d).plan({ ...d.level.start, services: d.level.start.services, hardware: { ...d.level.start.hardware, signal: true } }), d.id).toBe(false); expect(tuned({ long: false, signal: true }, paramsOf(d.line)).headway).toBe(paramsOf(d.line).headway); }
  });
});
describe('體育館散場', () => {
  const e = T.events[0], t = eventPeriod(e), l = T.lineOf(t);
  it.each(WAYS.TB!.at(-1)!.map((w, k) => [k, w] as const))('第 %i 種班表：不派車會失敗，派得好有 3 顆星', (_, w) => {
    const p = eventPlan(make(T, w), e), b = prepare(T.lineAt(e.hour), e, p, evaluate(l, T.levelOf(t), p, paramsOf(l)), T.level.fleet);
    expect(simulate(b, []).fail?.kind).toBe('platform'); const o = simulate(b, suggest(b).xs); expect(o.fail).toBeNull(); expect(o.grade).toBe(3);
  }, 60000);
});
