import { describe, expect, it } from 'vitest';
import { BOX, boxEvent, firstEvent, fleetRange, gap, plainTune, tuned, tuneKey } from '../src/core/box.ts';
import { evaluatePeriod, planAt } from '../src/core/day.ts';
import { judge } from '../src/core/goals.ts';
import { park, prepare, simulate, soonest, usual } from '../src/core/surge.ts';
import { withService } from '../src/core/services.ts';
import { spentOn } from '../src/core/trust.ts';
import { LINES } from '../src/data/lines/index.ts';
import type { LineDef } from '../src/data/line.ts';
import { newLine, parseBox, SLOTS } from '../src/ui/box.ts';

const all = Object.values(LINES).map((d) => [d.id, d] as const), plan = (def: LineDef) => (def.level.start.services.length ? def.level.start : withService(def, def.level.start, 'full').plan);
const sum = (od: number[][]) => od.flat().reduce((a, b) => a + b, 0);
describe('沙盒的條件', () => {
  it.each(all)('%s 條件都沒改時，計算結果和主線完全相同', (_, def) => {
    const box = tuned(def, plainTune(def)), p = plan(def), am = evaluatePeriod(def, p, 'am');
    expect(evaluatePeriod(box, p, 'am')).toEqual(am);
    expect(evaluatePeriod(box, p, 'night', am)).toEqual(evaluatePeriod(def, p, 'night', am));
  });
  it.each(all)('%s 人數照倍數變動，主線的資料不變，施工額度也不變', (_, def) => {
    const before = JSON.stringify(def.line), i = firstEvent(def).i, box = tuned(def, { people: 1.5, stations: { [i]: 4 }, fleet: fleetRange(def).max }), a = def.line, b = box.line;
    expect(sum(b.od!)).toBeGreaterThan(1.5 * sum(a.od!));
    expect(b.od![i].reduce((x, v) => x + v, 0) / a.od![i].reduce((x, v) => x + v, 0)).toBeCloseTo(6);
    const hw = { ...def.level.start.hardware, passing: a.stations.map((_, k) => k).slice(1, -1) };
    expect(spentOn(b, def.level.start.hardware, hw)).toBe(spentOn(a, def.level.start.hardware, hw));
    if (b.pools) expect(b.pools.reduce((x, p) => x + p.fleet, 0)).toBe(box.level.fleet);
    expect(JSON.stringify(def.line)).toBe(before);
  });
  it('沒有任何要求：班表只看能不能開；車輛上限照玩家設定', () => {
    const def = LINES.BL!, p = plan(def), r = evaluatePeriod(def, p, 'am'), few = tuned(def, { ...plainTune(def), fleet: 3 }), free = tuned(def, plainTune(def));
    expect(judge(few.line, few.level, p, r).blocked).toBe('fleet');
    expect(judge(free.line, free.level, p, r)).toMatchObject({ blocked: null, achieved: 0 });
    expect(free.course.goals).toEqual([]);
  });
  it('代號只在條件不同時不同；主線沒有代號', () => {
    expect(tuneKey()).toBe('');
    expect(tuneKey({ people: 1, stations: { 3: 1 }, fleet: 5 })).toBe(tuneKey({ people: 1, stations: {}, fleet: 5 }));
    expect(tuneKey({ people: 1, stations: { 3: 2 }, fleet: 5 })).not.toBe(tuneKey({ people: 1, stations: {}, fleet: 5 }));
  });
});
describe('沙盒的人潮', () => {
  // 沿線取四站：兩端、第二站與中間
  // 單線（甲陽線）沒有這一項：兩端只有一股軌道，沒有地方停預備車，畫面上也不提供
  it.each(all.filter(([, d]) => !d.line.single))('%s 任何一站都能放人潮，也派得出預備車', (_, def) => {
    const box = tuned(def, { ...plainTune(def), fleet: fleetRange(def).max }), p = planAt(plan(def), 'night'), r = evaluatePeriod(box, plan(def), 'night', evaluatePeriod(box, plan(def), 'am')), last = box.line.stations.length - 1;
    for (const i of new Set([0, 1, Math.floor(last / 2), last])) {
      const e = boxEvent(box, { i, people: BOX.crowd.max, hour: 23, minutes: 20 }), b = prepare(box.lineAt(23), e, p, r, box.level.fleet);
      expect(b.reserve).toBeGreaterThan(0);
      const yard = b.yards.find((y) => y.kind === 'depot')!.id, x = soonest(b, park(b), [], usual(b, yard), 0);
      if (x) expect(simulate(b, [x]).used).toBe(1);
    }
  });
});
describe('釘選的數字', () => {
  it('用畫面上的數字比較，都是越小越好', () => {
    expect(gap('crowd', 171.4, 150.2, '%')).toEqual({ good: true, text: '好了 12%' });
    expect(gap('far', 25, 27, ' 分')).toEqual({ good: false, text: '差了 8%' });
    expect(gap('crowd', 150.2, 149.9, '%')).toEqual({ good: null, text: '一樣' });
    expect(gap('fund', 0, 3, ' 億')).toEqual({ good: false, text: '多 3 億' });
  });
});
describe('沙盒的存檔', () => {
  const text = (lines: object, more: object = {}) => JSON.stringify({ kind: 'bypass-sandbox', v: 1, last: 'BL', ideas: false, lines, ...more });
  it.each(all)('%s 三格班表、條件與人潮讀回來都一樣', (id, def) => {
    const one = { ...newLine(def), slots: [plan(def), null, plan(def)], at: 2, tune: { people: 1.5, fleet: fleetRange(def).max, stations: { 1: 2 } }, pin: 'far', event: firstEvent(def) };
    expect(JSON.parse(JSON.stringify(parseBox(text({ [id]: one }, { last: id }))))).toEqual(JSON.parse(text({ [id]: one }, { last: id })));
  });
  it('壞掉的一格變成空的，其他格照常；目前這一格壞掉就換到有班表的那一格', () => {
    const def = LINES.BL!, one = { ...newLine(def), slots: [{ services: [{ id: 1 }] }, plan(def), 'x'], at: 0 }, got = parseBox(text({ BL: one })).lines.BL!;
    expect(got.slots.map((p) => !!p)).toEqual([false, true, false]);
    expect(got.at).toBe(1);
    const none = parseBox(text({ BL: { ...one, slots: [null, 3, {}] } })).lines.BL!;
    expect(none.slots).toEqual([def.level.start, null, null]);
    expect(none.slots).toHaveLength(SLOTS.length);
  });
  it.each([[{ people: 99, fleet: 20, stations: {} }], [{ people: 1, fleet: 0, stations: {} }], [{ people: 1, fleet: 20, stations: { 999: 2 } }], [{ people: 1, fleet: 20, stations: { 1: 50 } }], [null]])('超出範圍的條件改回原本：%j', (tune) => {
    const def = LINES.BL!;
    expect(parseBox(text({ BL: { ...newLine(def), tune } })).lines.BL!.tune).toEqual(plainTune(def));
  });
  it('不認得的人潮、釘選與路線都不收；整份壞掉就從頭開始', () => {
    const def = LINES.BL!, got = parseBox(text({ BL: { ...newLine(def), event: { i: 99, people: 5000, hour: 9, minutes: 20 }, pin: 'wait' }, constructor: {}, ZZ: newLine(def) }, { last: 'ZZ' }));
    expect(got.lines.BL).toMatchObject({ event: null, pin: 'crowd' });
    expect(Object.keys(got.lines)).toEqual(['BL']);
    expect(got.last).toBeNull();
    for (const t of [null, '', '{', '[]', '{"kind":"bypass-city","v":1,"lines":{}}']) expect(parseBox(t).lines).toEqual({});
  });
});
