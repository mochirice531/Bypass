import { describe, expect, it } from 'vitest';
import { follow } from './lesson.ts';

describe('新手教學照著聚光提示走', () => {
  it('從開局一路到第一件疏運，依序用到區間車、快車與待避線', () => {
    const { best, steps } = follow(6, 0, 0);
    expect(best, steps.join(' ')).toBeGreaterThanOrEqual(4);
    expect(steps.at(-1)).toBe('mark');
    expect(steps.filter((x) => ['add-short', 'add-express', 'mode-hard', 'build-passing'].includes(x))).toEqual(['add-short', 'add-express', 'mode-hard', 'build-passing']);
    expect(steps.length).toBeLessThan(20);
  }, 60000);
  it.each([[8, 4, 2, [19], 3], [8, 4, 2, [14], 3], [8, 4, 2, [17], 3], [6, 6, 3, [19], 3]] as [number, number, number, number[], number][])('自己選了別的站：全程 %i、區間 %i、快車 %i', (f, s, e, h, b) => {
    const { best, steps } = follow(f, s, e, h, b);
    expect([best >= 4, steps.at(-1)], steps.join(' ')).toEqual([true, 'mark']);
  }, 60000);
});
