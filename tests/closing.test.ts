import { describe, expect, it } from 'vitest';
import { eventLine, eventPlan } from '../src/core/day.ts';
import { stopsAt } from '../src/core/route.ts';
import { nearOf, wavesOf, type Closing, type Crowd } from '../src/data/closing.ts';
import { JOINTS_EVENTS } from '../src/data/joint.ts';
import { LINES } from '../src/data/lines/index.ts';

const shut: Closing = { line: 'R', i: 2, name: '甲', to: [['R', 1, 0.4, 4], ['R', 3, 0.4, 5], ['BL', 17, 0.2, 9]] };
const crowds: Crowd[] = [{ line: 'R', people: 10000, time: [0, 10, 20], share: [[2, 0.5, 0], [1, 0.5, 0]] }, { line: 'BL', people: 4000, time: [0, 10, 20], share: [[17, 1, 0]] }];
const sum = (l: { people: number }[]) => l.reduce((a, w) => a + w.people, 0), all = (m: number[][]) => m.flat().reduce((a, b) => a + b, 0);

describe('關閉車站', () => {
  it('沒有關閉時，各站照原本的人數', () => {
    expect(wavesOf('R', crowds).map((w) => [w.i, w.people])).toEqual([[2, 5000], [1, 5000]]);
  });
  it('關閉後人數不變，只是換了車站，走路的人比較晚到', () => {
    const r = wavesOf('R', crowds, shut), bl = wavesOf('BL', crowds, shut);
    expect(sum(r) + sum(bl)).toBe(14000);
    expect(r.some((w) => w.i === 2)).toBe(false);
    expect(Object.fromEntries(r.map((w) => [w.i, w.people]))).toEqual({ 1: 7000, 3: 2000 });
    expect(bl.map((w) => [w.i, w.people, w.from / 60])).toEqual([[17, 1000, 9], [17, 4000, 0]]);
  });
  it('平常的旅客只改到同一條線的鄰站，別條線不受影響', () => {
    expect(nearOf('R', shut)).toEqual({ i: 2, near: [[1, 0.5], [3, 0.5]] });
    expect(nearOf('BL', shut)).toBeNull();
  });

  const events = [...Object.values(LINES).flatMap((d) => d!.events.map((e) => ({ d: d!, e }))), ...JOINTS_EVENTS.flatMap((j) => j.lines.map((id) => ({ d: LINES[id]!, e: j.sides[id]! })))].filter(({ e }) => e.shut);
  it('環狀線的耶誕城與跨年的城市事件都關閉了車站', () => { expect(events.map(({ e }) => e.id).sort()).toEqual(['new-year-city-BL', 'new-year-city-R', 'xmas']); });
  it.each(events.filter(({ e }) => e.shut!.own))('$e.name：關閉的站沒有車停、沒有人進出，總人數不變', ({ d, e }) => {
    const { i } = e.shut!.own!, line = eventLine(d.line, e), plan = eventPlan(d.course.start, e);
    expect(e.waves.some((w) => w.i === i)).toBe(false);
    for (const s of plan.services) expect(stopsAt(s, i, line)).toBe(false);
    const was = d.line.od!, now = line.od!;
    expect(now[i].every((v) => !v) && now.every((row) => !row[i])).toBe(true);
    expect(all(now) / all(was)).toBeGreaterThan(0.97); expect(all(now)).toBeLessThanOrEqual(all(was) + 1e-6);
  });
});
