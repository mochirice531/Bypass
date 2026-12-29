import { describe, expect, it } from 'vitest';
import { busiest } from '../src/core/demand.ts';
import { getOD } from '../src/core/evaluate.ts';
import { paramsOf } from '../src/core/params.ts';
import { lessonStep, type Course } from '../src/data/hints.ts';
import { lineOf, TEMPLATES } from './R.ts';
import { follow } from './lesson.ts';

describe('新手教學照著聚光提示走', () => {
  it('從開局一路到第一件疏運，依序用到區間車、快車與待避線', () => {
    const { best, steps } = follow(6, 0, 0);
    expect(best, steps.join(' ')).toBeGreaterThanOrEqual(1);
    expect(steps.at(-1)).toBe('mark');
    expect(steps.filter((x) => ['add-short', 'add-express', 'mode-hard', 'build-passing'].includes(x))).toEqual(['add-short', 'add-express', 'mode-hard', 'build-passing']);
    expect(steps.length).toBeLessThan(10);
  }, 60000);
  it.each([[8, 4, 2, [19], 3], [8, 4, 2, [14], 3], [8, 4, 2, [17], 3], [6, 6, 3, [19], 3]] as [number, number, number, number[], number][])('自己選了別的站：全程 %i、區間 %i、快車 %i', (f, s, e, h, b) => {
    const { best, steps } = follow(f, s, e, h, b);
    expect([best >= 1, steps.at(-1)], steps.join(' ')).toEqual([true, 'mark']);
  }, 60000);
});

describe('區間車改到人少的地方', () => {
  const n: Course = { best: 1, mode: 'system', full: 6, short: 4, express: 0, blocked: null, site: null, loops: 0, open: null, built: false, names: { site: '', fleet: '', busy: '雙連到民權西路' } };
  it('先請玩家把起訖站改回來，不叫他加班次；沒有區間車時照常教加開', () => {
    expect(lessonStep({ ...n, astray: true })!.target).toBe('ends-short');
    expect(lessonStep(n)!.target).toBe('add-express');
    expect(lessonStep({ ...n, best: 0 })!.target).toBe('more-full');
    expect(lessonStep({ ...n, short: 0, astray: true })!.target).toBe('add-short');
  });
  it('預設的區間車有經過早上最擠的那一段', () => {
    const l = lineOf('am'), k = busiest(getOD(l, paramsOf(l)), l.peakDir, l), s = TEMPLATES.short!;
    expect([s.from <= k, s.to > k]).toEqual([true, true]);
  });
});
