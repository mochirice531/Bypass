import { describe, expect, it } from 'vitest';
import { makeFlow } from '../src/core/live.ts';
import { overtakeAt } from '../src/core/overtake.ts';
import { lineOf } from './R.ts';
import { at, mix } from './day.ts';

describe('播給玩家看的超車', () => {
  it.each([17, 19, 22])('待避線蓋在第 %i 站：快車在慢車停著的時候先走', (i) => {
    const p = mix(6, 4, 2, [i]), { r } = at(p, 'am'), o = overtakeAt(makeFlow(lineOf('am'), p, r), i, -1)!;
    expect(o).not.toBeNull();
    const s = o.slow.run.find((x) => x.i === i)!, f = o.fast.run.find((x) => x.i === i)!, mod = (t: number) => ((t % 3600) + 3600) % 3600;
    expect(o.slow.dir).toBe(o.fast.dir); expect(o.fast.service.id).toBe('express');
    expect(mod(f.arr - s.arr)).toBeGreaterThan(0); expect(mod(f.dep - s.arr)).toBeLessThan(s.dep - s.arr);
  });
  it('沒有待避的站不會有超車', () => {
    const p = mix(6, 4, 0), { r } = at(p, 'am');
    expect(overtakeAt(makeFlow(lineOf('am'), p, r), 17, -1)).toBeNull();
  });
});
