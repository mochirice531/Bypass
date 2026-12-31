import { describe, expect, it } from 'vitest';
import { evaluatePeriod } from '../src/core/day.ts';
import { blocksOf, checkMono, crossWait } from '../src/core/mono.ts';
import { paramsOf } from '../src/core/params.ts';
import { ABOUT, mark, needText } from '../src/core/task.ts';
import { perHour } from '../src/core/timetable.ts';
import type { Plan, Train } from '../src/core/types.ts';
import { TRIAL, TRIAL_TASK } from '../src/data/lines/trial.ts';
import { LINES } from '../src/data/lines/index.ts';
import { TASKS } from '../src/data/tasks.ts';

const { line } = TRIAL, start = TRIAL_TASK.start, p = paramsOf(line);
const run = (plan: Plan) => { const result = evaluatePeriod(TRIAL, plan, 'am'); return { result, marked: mark(TRIAL, TRIAL_TASK, plan, { plan, result }) }; };
const often = (n: number): Plan => ({ ...start, services: start.services.map((s) => (s.id === 'full' ? { ...s, departs: perHour(n) } : s)) });
const build = (...passing: number[]): Plan => ({ ...start, hardware: { ...start.hardware, passing } });
/** 每到一站停 stay 秒，兩站之間 100 秒 */
const train = (dir: 1 | -1, path: number[], dep: number, stay = 20): Train => ({ service: 0, dir, fast: false, run: path.map((i, n) => ({ i, arr: dep + n * (100 + stay) - (n ? stay : 0), dep: dep + n * (100 + stay), stops: true })) });

describe('小實驗：等對向車', () => {
  it('沒有交會側線的站，前後的區間連成同一段；蓋了就分開', () => {
    expect(blocksOf(line, [6, 8])).toEqual([-1, -1, -1, -1, 4, 4, 6, 6, 8]);
    expect(blocksOf(line, [5, 6, 7, 8])).toEqual([-1, -1, -1, -1, 4, 5, 6, 7, 8]);
  });
  it('在沒有交會側線的站遇到就是撞線，有側線就可以', () => {
    const two = [train(1, [4, 5, 6], 0, 60), train(-1, [6, 5, 4], 0, 60)];
    expect(checkMono(line, two, p, blocksOf(line, [6, 8]))).toHaveLength(1);
    expect(checkMono(line, [train(1, [4, 5], 0), train(-1, [6, 5], 0)], p, blocksOf(line, [5, 6, 8]))).toEqual([]);
  });
  it('只算因為對向車多停的時間', () => {
    const wait = (stay: number, facing: number) => crossWait(line, [train(1, [5, 6, 7], 0, stay), train(-1, [7, 6], facing)], [{ 5: 20, 6: 20, 7: 20 }], p, [5, 6, 7, 8]);
    // 6 站停到 120 秒就能開，對向 50 秒開進來、150 秒離開，過 30 秒才輪到，要等 60 秒；兩班平均是 0.5 分
    expect(wait(80, 50)).toBeCloseTo(0.5);
    // 停得再久，只算對向還在的部分；沒有對向車時不算
    expect(wait(200, 50)).toBeCloseTo(0.5);
    expect(wait(80, 1000)).toBe(0);
  });
  it('開局開得成，但等太久', () => {
    const { result, marked } = run(start);
    expect(result.conflicts).toEqual([]);
    expect(result.cross!).toBeGreaterThan(3);
    expect(marked).toMatchObject({ blocked: null, passed: false });
  });
  it('兩種做法都行得通：蓋交會側線，或改班表', () => {
    const loop = run(build(5, 6, 8)), table = run(often(4));
    expect(loop.marked.passed).toBe(true);
    expect(table.marked.passed).toBe(true);
    // 各有好壞：蓋側線不必多用車，改班表等得更少
    expect(table.result.fleet).toBeGreaterThan(loop.result.fleet);
    expect(table.result.cross!).toBeLessThan(loop.result.cross!);
    expect(run(TRIAL_TASK.answer!).marked.passed).toBe(true);
  });
  it('蓋錯地方、班次太多或太少都過不了', () => {
    expect(run(build(6, 7, 8)).marked.passed).toBe(false);
    expect(run(often(2)).marked.passed).toBe(false);
    expect(run(often(5)).marked.blocked).toContain('撞線');
  });
  it('數字有說明，也不混進其他路線與選單', () => {
    expect(needText(TRIAL_TASK.needs[0], TRIAL, 'am')).toBe('等對向車 1.5 分以下');
    expect(ABOUT.cross).toContain('對向');
    expect(LINES['u-trial']).toBeUndefined();
    expect(TASKS.some((t) => t.id === TRIAL_TASK.id)).toBe(false);
  });
});
