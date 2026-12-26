import { beforeAll, describe, expect, it } from 'vitest';
import { evaluatePeriod, setRate } from '../src/core/day.ts';
import { sideOf, syncMet, syncRange, syncTable, syncWait, type SyncTable } from '../src/core/sync.ts';
import { LINES } from '../src/data/lines/index.ts';
import type { LineId } from '../src/data/line.ts';
import { SYNCS } from '../src/data/sync.ts';
import { EMPTY, fundOf, parse, syncTrust, type CitySave } from '../src/ui/save.ts';
import { make, WAYS } from './ways.ts';

const t = SYNCS[0], SIX = { KB: { short: 6 }, TZ: { express: 6, 'express-c': 0, full: 6, short: 0 }, KT: { express: 6, full: 6, 'express-n': 6 } };
/** 三條線都做完全部目標的班表，只改日間的班次 */
const table = (rates: Record<string, Record<string, number>>): SyncTable => syncTable(t.lines.map((id: LineId) => {
  const def = LINES[id]!, p = Object.entries(rates[id]).reduce((q, [s, n]) => setRate(q, 'noon', s, n), make(def, WAYS[id]!.at(-1)![0]));
  return sideOf(def, t, evaluatePeriod(def, p, 'noon', evaluatePeriod(def, p, 'am')));
}));

describe('同時發車', () => {
  let same: SyncTable, odd: SyncTable;
  beforeAll(() => { same = table(SIX); odd = table({ ...SIX, KT: { express: 5, full: 5, 'express-n': 5 } }); }, 60000);
  it('班距一樣時，移動時刻就能達成；不移動達不成', () => {
    const r = syncRange(same);
    expect(same.fleet).toBeLessThanOrEqual(t.fleet);
    expect(syncMet(t, same, [0, 0, 0])).toBe(false); expect(syncMet(t, same, r.shift)).toBe(true);
    expect(r.worst - r.best).toBeGreaterThan(1);
  });
  it('班距合不起來時，怎麼移都達不成，改班次才有用', () => {
    const r = syncRange(odd);
    expect(odd.fleet).toBeLessThanOrEqual(t.fleet); expect(syncMet(t, odd, r.shift)).toBe(false);
    expect(r.worst - r.best).toBeLessThan(syncRange(same).worst - syncRange(same).best);
  });
  it('答案不是只有一種移法；三條線一起移動，等待不變', () => {
    let ok = 0;
    for (let a = 0; a < 60; a++) for (let b = 0; b < 60; b++) if (syncMet(t, same, [0, a, b])) ok++;
    expect(ok).toBeGreaterThanOrEqual(20); expect(ok).toBeLessThan(3600 * 0.2);
    expect(syncWait(same, [7, 12, 3])).toBeCloseTo(syncWait(same, [0, 5, 56]), 6);
  });
  it('多開車可以不必對時，但車數會超過', () => {
    const many = table({ KB: {}, TZ: {}, KT: {} });
    expect(many.fleet).toBeGreaterThan(t.fleet); expect(syncMet(t, many, syncRange(many).shift)).toBe(false);
  });
  it('存檔：格式不對的略過，舊存檔沒有這一欄也讀得進來；完成後三條線各得一份額度', () => {
    const city: CitySave = { ...EMPTY, city: 'hankyu', sync: { juso: { shift: [0, 4, 12], done: true } } }, read = (x: object) => parse(JSON.stringify({ ...city, ...x }));
    expect(read({})).toEqual(city); expect(read({ sync: undefined })!.sync).toBeUndefined();
    for (const bad of [{ shift: [0, 60, 0], done: true }, { shift: [0, 1], done: true }, { shift: [0, 1, 2] }, 3]) expect(read({ sync: { juso: bad } })!.sync).toBeUndefined();
    expect(read({ city: 'taipei' })!.sync).toBeUndefined();
    expect(t.lines.map((id) => syncTrust(id, city))).toEqual([1, 1, 1]); expect(syncTrust('R', city)).toBe(0); expect(fundOf(LINES.KT!, city)).toBe(1);
  });
});
