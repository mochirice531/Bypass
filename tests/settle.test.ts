import { expect, it } from 'vitest';
import { evaluateLinked, newThrough } from '../src/core/through.ts';
import { JUNCTIONS } from '../src/data/junctions.ts';
import { G } from '../src/data/lines/G.ts';
import { R } from '../src/data/lines/R.ts';
import { make, type Way } from './ways.ts';

// 停車秒數由系統決定時一定要估到夠用，否則玩家會看到自己改不了的「來不及上下車」
it.each<[string, Way['run'], Way['run'], number, number[]]>([
  ['每小時 3 班', [['full', 3], ['full', 3]], [['full', 6], ['short', 6]], 3, [10, 11, 17]],
  ['班次較多', [['full', 4], ['full', 4]], [['full', 5], ['short', 8]], 3, [10, 16]],
])('有直通車時，自動停車秒數都夠上下車：%s', (_, r, g, rate, skip) => {
  const { result, twin } = evaluateLinked('R', make(R, { run: r }), 'am', { junction: 'cks', other: make(G, { run: g }), through: { ...newThrough(JUNCTIONS[0]), rate, skips: [[], skip] } });
  for (const x of [result, twin]) x.need.forEach((row, k) => row.forEach((n, i) => { if (n !== null) expect(n, `${k}:${i}`).toBeLessThanOrEqual(x.dwell[k][i]); }));
}, 60000);
