import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/core/evaluate.ts';
import { forecast } from '../src/core/forecast.ts';
import { judge } from '../src/core/goals.ts';
import { figuresOf, ringExtras } from '../src/core/ringGoals.ts';
import type { Line } from '../src/core/types.ts';
import { PARENT, ROWS } from '../tools/forecast/JO.rows.ts';
import { canon, gapsOf, isSlots, JO, KINDS, planFrom, planOf, readSlots, ROUND, ROUTES, runsAt, type Kind } from '../src/data/lines/JO.ts';
import { LINES } from '../src/data/lines/index.ts';
import { openTask } from '../src/data/taskFile.ts';
import { TASKS } from '../src/data/tasks.ts';
import { newLine, parseBox } from '../src/ui/box.ts';
import { onRoute } from '../src/core/route.ts';

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
/** 某個時段的一輪：判定、數字與進階要求 */
const run = (slots: string, id: 'am' | 'pm' = 'am', stop = false, od?: number[][]) => {
  const line: Line = od ? { ...JO.lineOf(id), od } : JO.lineOf(id), level = JO.levelOf(id), plan = planOf(readSlots(slots), stop), r = evaluate(line, level, plan, line.params!);
  return { r, v: judge(line, level, plan, r), f: figuresOf(line, level, r), extra: ringExtras(line, level, r) };
};
const reach = (slots: string, n: number, id: 'am' | 'pm' = 'am') => { const { v, f } = run(slots, id); expect(v.blocked, `${slots} ${v.message}`).toBeNull(); expect(v.achieved, `${slots} ${JSON.stringify(f)}`).toBe(n); };

describe('五格換成班表', () => {
  it('從哪一格開始寫都是同一輪', () => { for (const s of ['LLNWL', 'NWLLL', 'WLLLN']) expect(canon(readSlots(s)).join('')).toBe('LLLNW'); expect(planOf(readSlots('NWLLL'))).toEqual(planOf(readSlots('LLLNW'))); });
  it('一輪剛好 15 分鐘；快車跟在慢車後面要隔最久', () => {
    for (const s of ['LLLLL', 'LLLNW', 'LNLWL', 'LLW']) for (const stop of [false, true]) expect(sum(gapsOf([...s] as never, stop))).toBeCloseTo(ROUND, 6);
    const g = gapsOf(['L', 'L', 'L', 'N', 'W'], false); expect(Math.max(...g)).toBe(g[3]); expect(new Set(gapsOf(['L', 'L', 'L', 'N', 'W'], true).map(Math.round)).size).toBeLessThanOrEqual(2);
  });
  it('不管怎麼放，四個端點每 15 分鐘都至少有一班車', () => {
    for (const s of ['LLLLL', 'LLLNW', 'LSAXX', 'LANWS']) { const { services } = planOf(readSlots(s)); for (const c of ['A', 'W', 'N', 'S']) expect(sum(services.filter((x) => x.id.toUpperCase() === c).map((x) => x.departs[0].length)), `${s} ${c}`).toBeGreaterThanOrEqual(4); }
  });
  it('去郊外的車排在一起，都不撞線', () => { for (const s of ['LLLWN', 'LLLNW', 'LLLAN', 'LLLNA', 'LLLAW', 'LLLWA', 'LLNNW', 'ANWLL']) expect(run(s).r.conflicts, s).toEqual([]); });
  it('每班車甩掉的人加起來，就是畫面上的總數；一直繞的車不甩人', () => { const { r } = run('LLLWN'), { by, thrown } = r.ring!; expect(sum(by)).toBeCloseTo(thrown[0] + thrown[1], 6); r.trains.forEach((t, k) => { if (t.run[0].i === 0 && t.run.at(-1)!.i === 19) expect(by[k]).toBe(0); }); });
  it('存檔裡的五格要有環的車，也不能有別的字', () => { expect(['LLLLL', 'LXXWN'].every(isSlots)).toBe(true); expect(['LLLL', 'WWWWW', 'LLLLZ', 5, null].some(isSlots)).toBe(false); expect(planFrom({ am: 'LLLNW', pm: 'LLWXX' }).services.map((s) => s.id)).toContain('N'); });
});

describe('大阪的目標', () => {
  it('開局：不擠、沒有撞線，但換車的人和選單上寫的一樣多', () => { const { r, v, f } = run('LLLLL'); expect(v).toMatchObject({ achieved: 0, blocked: null }); expect(f.peak).toBeLessThan(100); expect(Math.round(r.ring!.change / 100) * 100).toBe(JO.change); });
  it('第一級：只要飛一格和歌山', () => reach('LLLLW', 1));
  it('第二級：和歌山與奈良的三種排法', () => { for (const s of ['LLLWN', 'LLNNW', 'LLLNN']) reach(s, 2); });
  it('第三級要有空港，至少三種組合；其中有桜島的會甩掉太多人', () => { for (const s of ['ANLSL', 'ALSLW', 'AWLSL']) reach(s, 3); });
  it('第四級至少三種順序', () => { for (const s of ['ALLLN', 'ANLLL', 'ALLLW', 'AWLLL']) reach(s, 4); });
  it('全部不飛、全部飛出去都不行；快車分成兩批會撞線', () => {
    expect(run('LLLLL').v.achieved).toBe(0); expect(run('ASNNW').v.blocked).toBe('stops'); expect(run('LANWN').v.achieved).toBeLessThan(3);
    for (const s of ['LNLLW', 'ALLWL']) expect(run(s).v.blocked, s).toBe('conflict');
    for (const s of ['LNLLW', 'ALLWL']) expect(run(s, 'am', true).r.conflicts, s).toEqual([]);
  });
  it('快車每站都停不是萬用解：關西空港變慢，過不了第三級', () => { for (const s of ['ALLLN', 'ANLLL', 'ALLNL']) { const { v, f } = run(s, 'am', true); expect(v.blocked).toBeNull(); expect(v.achieved, s).toBeLessThan(3); expect(f.far).toBeGreaterThan(57); expect(f.small).toBeLessThan(10); } });
  it('進階要求做得到，過關的排法還做不到；同時做到要飛三格又每站都停', () => {
    for (const s of ['ALLLN', 'AWLLL']) expect(run(s).extra, s).toEqual([]);
    expect(run('ALLLN', 'am', true).extra).toEqual(['small']); expect(run('AWLLN').extra).toEqual(['direct']); expect(run('ANWLL', 'am', true).extra).toEqual(['small', 'direct']);
  });
  it('晚上空兩格，只飛一格的三種排法過關；早上的答案照搬不行', () => { for (const s of ['LLWXX', 'LLNXX', 'ALLXX']) reach(s, 1, 'pm'); for (const s of ['ALLLN', 'AWLLL', 'AWLXX', 'LLLXX']) reach(s, 0, 'pm'); });
});

describe.each([12, 30])('旅行距離改成 %i 公里', (far) => {
  const { stations, parent } = JO.line, day = JO.flows[0].od.length, ends = (i: number) => (i < 20 ? 0 : i < 27 ? 1 : i < 30 ? 2 : 3);
  it('四級與晚上都還有解', () => {
    expect(ROWS.length).toBe(day); expect(parent![27]).toBe(19); expect(stations[27].name).toBe('久宝寺');
    const { hours } = forecast({ rows: ROWS, parent: PARENT, ring: [0, 19], far, section: { from: 4, people: 22323, way: 1 }, omit: (i, j) => !!ends(i) && !!ends(j) && ends(i) !== ends(j) }), at = (h: number) => hours.find((x) => x.hour === h)!.od;
    for (const [s, n] of [['LLLLW', 1], ['LLLNN', 2], ['ALLLN', 4], ['ALLLW', 4], ['ANLLL', 4]] as const) { const { v, f } = run(s, 'am', false, at(8)); expect(v.blocked).toBeNull(); expect(v.achieved, `${s} ${JSON.stringify(f)}`).toBeGreaterThanOrEqual(n); }
    for (const s of ['LLWXX', 'LLNXX', 'ALLXX']) { const { v, f } = run(s, 'pm', false, at(18)); expect(v.achieved, `${s} ${JSON.stringify(f)}`).toBe(1); }
  }, 60000);
});
describe('大阪的沙盒與題目', () => {
  const { slots: _, ...none } = JO.level.start, box = (p: unknown) => parseBox(JSON.stringify({ kind: 'bypass-sandbox', v: 1, lines: { JO: { ...newLine(JO), slots: [p, null, null] } } })).lines.JO!.slots[0];
  it('沙盒存檔只看五格，時刻重新排；格子寫壞的換成開局', () => {
    const p = planFrom({ am: 'WWWWW', pm: 'LXXNX', stop: true });
    expect(box({ ...p, services: JO.level.start.services })).toEqual(p);
    for (const bad of [none, { ...p, slots: { am: 'LLLLZ', pm: 'LLLLL' } }, { ...p, slots: { am: 'XXXXX', pm: 'LLLLL' } }]) expect(box(bad)).toEqual(JO.level.start);
    expect(newLine(JO).pin).toBe('change');
  });
  it('早上與晚上各跑自己的五格', () => { const p = planFrom({ am: 'LLLLW', pm: 'LLNXX' }), am = runsAt(p, 'am'), pm = runsAt(p, 'pm'); expect(am.services.some((s) => s.id === 'W')).toBe(true); expect(pm.services.some((s) => s.id === 'N')).toBe(true); expect(pm.services.some((s) => s.id === 'W')).toBe(false); expect(runsAt(LINES.R!.level.start, 'am')).toEqual(LINES.R!.level.start); });
  it('題目只收早上與晚上，也只收環狀線的要求', () => {
    const t = JSON.parse(JSON.stringify(TASKS.find((x) => x.line === 'JO')!)), r = openTask({ ...t, start: { ...t.start, services: t.answer.services } }); if ('error' in r) throw new Error(r.error);
    expect(r.task.start).toEqual(JO.level.start);
    for (const x of [{ period: 'noon' }, { needs: [{ kind: 'wait', max: 3 }] }, { start: none }]) expect(openTask({ ...t, ...x })).toHaveProperty('error');
    expect(openTask({ ...JSON.parse(JSON.stringify(TASKS[0])), needs: [{ kind: 'change', max: 3 }] })).toHaveProperty('error');
  });
  it('看哪一條線：一直繞的車只算環，開去郊外的車只算那一條', () => { const on = (k: Kind) => ROUTES.filter((r) => onRoute(JO.line, KINDS[k], r.end)).map((r) => r.code).join(''); expect(on('L')).toBe('O'); expect(on('W')).toBe('R'); expect(on('N')).toBe('Q'); expect(on('S')).toBe('P'); });
});
