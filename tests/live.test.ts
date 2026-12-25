import { level, packed as line } from './packed.ts';
import { describe, expect, it } from 'vitest';
import type { Plan } from '../src/core/types.ts';
import { packed } from '../src/core/goals.ts';
import { LINES } from '../src/data/lines/index.ts';
import { CROWD, leftBehind, Live, makeFlow } from '../src/core/live.ts';
import { PARAMS } from '../src/core/params.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { perHour } from '../src/core/timetable.ts';
import { n, svc, plan, run } from './helpers.ts';

describe('月台人潮', () => {
  const flow = (p: Plan) => makeFlow(line, p, run(p).r), sum = (l: number[]) => l.reduce((a, b) => a + b, 0), more = plan([svc('short'), svc('full')]);
  it('各班車的上車與下車人數相等，合計等於搭乘人次', () => {
    const { r } = run(more);
    for (const x of r.riders) expect(sum(x.on)).toBeCloseTo(sum(x.off), 3);
    expect(sum(r.riders.map((x) => sum(x.on)))).toBeGreaterThanOrEqual(r.up.riders + r.down.riders - 1); // 換車會多算一次
  });
  it('開局有人上不了車，加開區間車後歸零', () => {
    expect(sum(leftBehind(n, flow(level.start), line.peakDir))).toBeGreaterThan(5000);
    expect(sum(leftBehind(n, flow(more), line.peakDir))).toBe(0);
    expect(packed(line, run(more).r, 180)).toBeLessThan(packed(line, run(level.start).r, 180));
  });
  it('車上人數不超過上限，也不會是負數', () => {
    const v = new Live(n); v.settle(flow(level.start));
    for (let k = 0; k < 400; k++) { v.advance(9); for (const c of v.cars) { expect(c.load).toBeGreaterThanOrEqual(0); expect(c.load).toBeLessThanOrEqual(CROWD.limit * PARAMS.capacity + 0.01); } }
  });
  it('換班表後人潮從上游開始散去，已在路上的車不會消失', () => {
    const v = new Live(n); v.settle(flow(level.start));
    const cars = v.cars.length, clear: Record<number, number> = {};
    expect([15, 12].every((i) => v.stuck(line.peakDir, i) > 0)).toBe(true);
    v.change(flow(more));
    expect(v.cars).toHaveLength(cars);
    for (let k = 0; k < 720; k++) { v.advance(10); for (const i of [15, 12]) if (v.stuck(line.peakDir, i) === 0) clear[i] ??= k; else delete clear[i]; }
    expect(clear[15]).toBeLessThan(clear[12]);
  });
  it('月台等車人數持平循環，每小時相同', () => {
    const f = flow(more), a = new Live(n), b = new Live(n);
    a.settle(f, 1000); b.settle(f, 1000 + 3600);
    for (let i = 0; i < n; i++) expect(a.waiting(-1, i)).toBeCloseTo(b.waiting(-1, i), 5);
  });
});

it('還沒有班表時，月台上有人在等；第一班車來了就載走', () => {
  const { line, templates } = LINES.LG!, hw = LINES.LG!.level.start.hardware, go = (p: Plan) => makeFlow(line, p, evaluate(line, LINES.LG!.level, p, line.params ?? PARAMS)), v = new Live(line.stations.length);
  const sum = () => v.left.flat().reduce((a, b) => a + b, 0);
  v.settle(go({ services: [], hardware: hw }));
  const before = sum();
  expect(before).toBeGreaterThan(1000);
  v.advance(600);
  expect(sum()).toBe(before);
  v.change(go({ services: [{ id: 'full', ...templates.full, departs: perHour(20) }], hardware: hw }));
  for (let k = 0; k < 120; k++) v.advance(30);
  expect(sum()).toBeLessThan(before / 2);
});
