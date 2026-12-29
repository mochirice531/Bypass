import { describe, expect, it } from 'vitest';
import { follow } from './lesson.ts';

describe('新手教學中自己先試過別的班次', () => {
  // 自己先試過別的班次，也不會卡住
  it.each([[6, 5, 0, [], 0], [12, 4, 0, [], 1], [10, 4, 2, [], 2]] as [number, number, number, number[], number][])('全程 %i、區間 %i、快車 %i 開始', (f, s, e, h, b) => {
    const { best, steps } = follow(f, s, e, h, b);
    expect([best >= 1, steps.at(-1)], steps.join(' ')).toEqual([true, 'mark']);
  }, 60000);
});
