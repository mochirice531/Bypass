import { describe, expect, it } from 'vitest';
import { evaluatePeriod, planAt } from '../src/core/day.ts';
import { breaks, mark, TASK, taskLine, type Task } from '../src/core/task.ts';
import type { Plan } from '../src/core/types.ts';
import { SAMPLES } from '../src/data/drafts.ts';
import { baseOf, LINES } from '../src/data/lines/index.ts';
import { ownLine } from '../src/data/own.ts';
import { isTaskLink, linkOf, openTask, packTask, readLink, readTaskFile, taskDraft } from '../src/data/taskFile.ts';
import { TASKS } from '../src/data/tasks.ts';
import { mix } from './day.ts';
import { KK_MAIN, make, WAYS } from './ways.ts';

const run = (t: Task, p: Plan, base = baseOf(t.line, t.joined)) => { const def = taskLine(base, t), am = evaluatePeriod(def, p, 'am'), r = t.period === 'am' ? am : evaluatePeriod(def, p, t.period, am); return mark(def, t, p, { plan: planAt(p, t.period), result: r }); };
describe('官方挑戰', () => {
  it.each(TASKS.map((t) => [t.title, t] as const))('%s：解法過得了，開局過不了，主線的解法也過不了', (_, t) => {
    expect([...t.text].length).toBeLessThanOrEqual(TASK.text); expect([...t.title].length).toBeLessThanOrEqual(TASK.title); expect('error' in openTask(JSON.parse(JSON.stringify(t)))).toBe(false);
    const a = run(t, t.answer!); expect(a.passed, JSON.stringify([a.blocked, a.values])).toBe(true);
    const s = run(t, t.start); expect(s.passed).toBe(false); expect(s.blocked).toBeNull();
    const def = baseOf(t.line, t.joined), ways = def.part ? KK_MAIN : WAYS[t.line]; if (ways) for (const w of ways.at(-1)!) expect(run(t, make(def, w)).passed, JSON.stringify(w)).toBe(false);
  }, 60000);
  /* R 的主線解法寫在 level.test.ts，不在 WAYS。拿掉蓋好的設施再試一次，才不是只因為多蓋而被擋 */
  it('淡水信義線主線最後一級的解法，過不了兩題', () => {
    const l = [mix(6, 3, 3, [16]), mix(6, 3, 3, [17]), mix(6, 5, 2, [13, 17]), mix(6, 2, 4, [16, 19], { many: true }), mix(8, 2, 2, [19], { many: true })];
    for (const t of TASKS.filter((x) => x.line === 'R')) for (const p of l) for (const q of [p, { ...p, hardware: t.start.hardware }]) expect(run(t, q).passed, `${t.title} ${JSON.stringify(q.hardware)}`).toBe(false);
  }, 60000);
});
describe('題目檔', () => {
  const own: Task = (() => { const draft = taskDraft({ ...SAMPLES[1].draft, id: 'u-abcd' }), def = ownLine(draft), { start } = def.level; return { id: 't-x', title: '試', text: '試試看', author: '', line: draft.id, draft, tune: { people: 1, fleet: def.level.fleet, stations: {} }, start, period: 'am', limits: { fund: 0, passing: true, services: true }, needs: [{ kind: 'crowd', max: 160 }], answer: start }; })();
  it('存檔再讀回，內容與成績相同；自製路線跟著走', () => {
    const r = readTaskFile(packTask(own)); if ('error' in r) throw new Error(r.error);
    expect(r.task).toEqual(own); expect(r.def.id).toBe(own.line); expect(run(r.task, r.task.start, r.def)).toEqual(run(own, own.start, ownLine(own.draft!)));
  });
  it('內建路線的題目縮成一段連結，讀回來相同；自製路線不行', async () => {
    for (const t of TASKS) { const l = (await linkOf(t))!; expect(isTaskLink(l)).toBe(true); expect(l.length).toBeLessThan(2000); const r = await readLink(l); expect('task' in r && r.task).toEqual(t); }
    expect(await linkOf(own)).toBeNull(); expect(await readLink('#t=xx')).toHaveProperty('error'); expect(await readLink('#t=%%%')).toHaveProperty('error');
  });
  it('太大的壓縮檔不會展開', async () => {
    const b = new Uint8Array(await new Response(new Blob(['0'.repeat(3e6)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    expect(await readLink('#t=' + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_'))).toHaveProperty('error');
  });
  it('違反限制就擋下來', () => {
    const def = LINES.R!, t = TASKS[0], hw = t.start.hardware;
    expect(breaks(def, t, t.answer!)).toBeNull(); expect(breaks(def, t, { ...t.start, hardware: { ...hw, passing: [5] } })).toContain('待避線'); expect(breaks(def, t, { ...t.start, hardware: { ...hw, long: true } })).toContain('不能蓋');
    expect(breaks(def, { ...t, limits: { fund: 1, passing: false, services: true } }, { ...t.start, hardware: { ...hw, long: true } })).toContain('最多用 1 億'); expect(breaks(def, { ...t, limits: { ...t.limits, services: true } }, t.answer!)).toContain('車種');
  });
  it('弄壞的題目不打開', () => {
    const bad = (fn: (t: any) => void, from: Task = TASKS[0]) => { const f = JSON.parse(packTask(from)); fn(f.task); const r = readTaskFile(JSON.stringify(f)); return 'error' in r ? r.error : null; };
    expect(bad(() => {})).toBeNull();
    for (const fn of [(t: any) => { t.line = 'toString'; }, (t: any) => { t.line = 'u-abcd'; }, (t: any) => { t.needs = []; }, (t: any) => { t.needs[0].kind = 'constructor'; }, (t: any) => { t.needs[0].max = null; }, (t: any) => { t.needs.push(t.needs[0]); }, (t: any) => { t.tune.fleet = 1e6; }, (t: any) => { t.tune.stations = { 99: 2 }; }, (t: any) => { t.text = 'x'.repeat(41); }, (t: any) => { t.start.services[0].to = 99; }, (t: any) => { delete t.answer; }, (t: any) => { t.answer.hardware.passing = [5]; }, (t: any) => { t.period = 'x'; }, (t: any) => { t.limits = null; }, (t: any) => { t.id = '<b>'; }]) expect(bad(fn), String(fn)).not.toBeNull();
    expect(bad((t) => { t.draft.color = 'x'; }, own)).toContain('color');
  });
});
