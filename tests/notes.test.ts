import { expect, it } from 'vitest';
import { conflictNote, placeNotes } from '../src/core/notes.ts';
import { clusters } from '../src/core/clusters.ts';
import { tamsuiXinyi as line } from '../src/data/tamsuiXinyi.ts';
import { buildTrains, checkTrains } from '../src/core/schedule.ts';
import { PARAMS } from '../src/core/params.ts';
import type { Result } from '../src/core/types.ts';
import { plan, svc } from './helpers.ts';

const MINGDE = line.stations.findIndex((s) => s.name === '明德');
/** 快車在全程車之後 t 秒發車。只排班與檢查，不算客流 */
const pair = (t: number, passing = [MINGDE]) => {
  const p = plan([svc('express', { departs: [[t], []], auto: false }), svc('full', { departs: [[0], []], auto: false })], passing), trains = buildTrains(line, p, PARAMS);
  const c = checkTrains(line, p, trains, PARAMS).filter((c) => ['overtake', 'close', 'platform'].includes(c.kind));
  return { p, r: { trains } as Result, c };
};
/** 找出全程車比快車早 gap 秒進明德的班表 */
const at = (gap: number) => {
  for (let t = 300; t < 800; t++) {
    const x = pair(t), arr = (k: number) => x.r.trains.find((v) => v.service === k)!.run.find((q) => q.i === MINGDE)!.arr;
    if (arr(0) - arr(1) === gap) return x;
  }
  throw new Error('找不到');
};

it('慢車在待避站太晚進站：註記說明是進站的問題，差幾秒', () => {
  const { p, r, c } = at(85);
  expect(c).toHaveLength(1);
  expect(conflictNote(line, p, r, c[0])).toEqual({ text: '全程車太晚進站，差 5 秒', late: true });
});
it('進站差滿 90 秒就不算撞線', () => { expect(at(90).c).toHaveLength(0); });
it('沒有待避線時，註記不會說成進站太晚', () => {
  const { p, r, c } = pair(485, []);
  expect(c.length).toBeGreaterThan(0);
  for (const x of c) expect(conflictNote(line, p, r, x).late).toBe(false);
  // 同樣的時刻，只是那一站沒有待避線
  const y = at(85);
  expect(conflictNote(line, plan(y.p.services), y.r, y.c[0])).toEqual({ text: '太近，差 5 秒', late: false });
});

const box = { x0: 0, x1: 1000, y0: 0, y1: 800 };
it('小字優先放右邊，靠右緣時改放左邊', () => {
  const [a, b] = placeNotes([{ x: 100, y: 100, lines: ['太近，差 5 秒'] }, { x: 980, y: 300, lines: ['太近，差 5 秒'] }], box);
  expect(a!.anchor).toBe('start'); expect(b!.anchor).toBe('end');
});
it('小字不蓋住別的圓；四周都放不下時不顯示', () => {
  expect(placeNotes([{ x: 100, y: 100, lines: ['太近，差 5 秒'] }, { x: 150, y: 100, lines: [] }, { x: 50, y: 100, lines: [] }], box)[0]!.anchor).toBe('middle');
  expect(placeNotes([{ x: 20, y: 20, lines: ['太近，差 5 秒'] }], { x0: 0, x1: 40, y0: 0, y1: 40 })[0]).toBeNull();
});
it('合併的紅圈保留不重複的註記', () => {
  expect(clusters([{ x: 0, y: 0, note: '甲' }, { x: 5, y: 0, note: '甲' }, { x: 5, y: 0, note: '乙' }])[0].notes).toEqual(['甲', '乙']);
});
