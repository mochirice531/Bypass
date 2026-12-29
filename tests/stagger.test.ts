import { describe, expect, it } from 'vitest';
import { extrasMet, judge } from '../src/core/goals.ts';
import { evaluatePeriod } from '../src/core/day.ts';
import { paramsOf } from '../src/core/params.ts';
import { STAGGER, stagger, uneven } from '../src/core/stagger.ts';
import type { LineId, Template } from '../src/data/line.ts';
import { LINES } from '../src/data/lines/index.ts';
import { make } from './ways.ts';

const run = (id: LineId, ...l: [Template, number][]) => { const def = LINES[id]!, p = make(def, { run: l }), r = evaluatePeriod(def, p, 'am'); return { def, p, r, v: stagger(def.lineOf('am'), def.levelOf('am'), p, r, paramsOf(def.line), 30000) }; };
describe('自動錯開', () => {
  it('一組裡後面的班次提早，班次數量不變', () => {
    expect(uneven(6, 2, 120)).toEqual([0, 480, 1200, 1680, 2400, 2880]);
    expect(uneven(6, 3, 120)).toEqual([0, 540, 1080, 1800, 2340, 2880]);
    expect(STAGGER.budget).toBeLessThanOrEqual(5000);
  });
  it('京急本線特急 12 班、普通 8 班：撞線全部消失，重新計算也一樣', () => {
    const { def, p, r, v } = run('KK', ['express', 12], ['full', 8]);
    expect(r.conflicts.length).toBeGreaterThan(0);
    expect(v?.left).toBe(0);
    const next = { ...p, services: v!.services };
    expect(evaluatePeriod(def, next, 'am').conflicts).toEqual([]);
    expect(next.services.map((s) => s.departs[0].length)).toEqual(p.services.map((s) => s.departs[0].length));
    expect([next.hardware, next.services.map((s) => s.skip)]).toEqual([p.hardware, p.services.map((s) => s.skip)]);
  }, 60000);
  it.each([['A', [['express', 6], ['full', 6]]], ['LG', [['full', 12], ['express', 12]]]] as [LineId, [Template, number][]][])('%s：只靠自動錯開做不到進階要求，還是要蓋設施', (id, l) => {
    const { def, p, v } = run(id, ...l), next = { ...p, services: v?.services ?? p.services }, r = evaluatePeriod(def, next, 'am');
    expect(extrasMet(def.level, judge(def.line, def.level, next, r), r)).toEqual([]);
  }, 60000);
  it('錯不開時不硬改', () => { const { r, v } = run('KB', ['express', 12], ['full', 10]); expect(v === null || v.left < r.conflicts.length).toBe(true); }, 60000);
});
