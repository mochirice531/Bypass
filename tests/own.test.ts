import { describe, expect, it } from 'vitest';
import { evaluateHour, evaluatePeriod } from '../src/core/day.ts';
import { judge } from '../src/core/goals.ts';
import { withService } from '../src/core/services.ts';
import { SAMPLES } from '../src/data/drafts.ts';
import { packDraft, readLineFile } from '../src/data/file.ts';
import { LINES } from '../src/data/lines/index.ts';
import { addBranch, addStop, canBranch, moveStop, ownLine, pasteOd, pasteStops, readDraft, removeStop, runsOf, SHOP, type Draft } from '../src/data/own.ts';

const draft = (k: number): Draft => ({ ...SAMPLES[k].draft, id: `u-test${k}` }), total = (d: Draft, a = 0, z = d.stops.length - 1) => +d.stops.slice(a + 1, z + 1).reduce((s, x) => s + x.gap, 0).toFixed(1);
/** 編輯後的路線都要算得出來，檔案也讀得回來 */
const sound = (d: Draft) => { expect(readDraft(JSON.parse(JSON.stringify(d)))).toEqual(d); const def = ownLine(d), r = evaluatePeriod(def, def.level.start, 'am'); expect(r.noTurn).toEqual([]); expect(r.up.stranded + r.down.stranded).toBeLessThan(1); return def; };

describe('範本', () => {
  it.each(SAMPLES.map((s, k) => [s.draft.name, k] as const))('%s 打開就能跑，擠得出題目，全天都能開', (_, k) => {
    const def = sound(draft(k)), plan = def.level.start, am = evaluatePeriod(def, plan, 'am'), at = (id: 'am' | 'noon' | 'pm' | 'night') => judge(def.lineOf(id), def.levelOf(id), plan, id === 'am' ? am : evaluatePeriod(def, plan, id, am)).blocked;
    expect(['am', 'noon', 'pm', 'night'].map((id) => at(id as 'am'))).toEqual([null, null, null, null]);
    expect(am.peak!.value).toBeGreaterThan(SHOP.crowd[0]);
    expect(am.peak!.value).toBeLessThan(SHOP.crowd[1]);
    expect(def.level.fleet - am.fleet).toBeGreaterThan(2);
  });
});
describe('編輯路線', () => {
  it('加站時，全長不變；加在尾端就延長', () => {
    const d = draft(1), mid = addStop(d, 2), end = addStop(d, 9);
    expect(mid.stops).toHaveLength(15); expect(total(mid, 0, 10)).toBe(total(d, 0, 9)); expect(mid.branches).toEqual({ 11: 5 }); sound(mid);
    expect(total(end, 0, 10)).toBeGreaterThan(total(d, 0, 9)); expect(end.branches).toEqual({ 11: 4 }); sound(end);
    let full = d; for (let i = 0; i < 60; i++) full = addStop(full, 3);
    expect(full.stops).toHaveLength(SHOP.stations); expect(addStop(full, 3)).toBe(full);
  });
  it('接支線：起點與終點不行，最多四條', () => {
    let d = draft(0); expect(canBranch(d, 0)).toBe(false); expect(canBranch(d, 9)).toBe(false);
    for (const i of [2, 4, 6, 7]) { d = addBranch(d, i); sound(d); }
    expect(runsOf(d)).toHaveLength(5); expect(addBranch(d, 3)).toBe(d);
    // 支線上也能再接
    const t = addBranch(draft(1), 11); expect(t.branches).toEqual({ 10: 4, 14: 11 }); sound(t);
  });
  it('拿掉車站：前後的距離接起來，分岔跟著移，不會讓支線變成接在終點', () => {
    const d = draft(1);
    for (let i = 0; i < d.stops.length; i++) { const v = removeStop(d, i); if (v !== d) { expect(v.stops).toHaveLength(13); sound(v); } }
    expect(removeStop(d, 2).branches).toEqual({ 9: 3 }); expect(total(removeStop(d, 2), 0, 8)).toBe(total(d, 0, 9));
    expect(removeStop(d, 4).branches).toEqual({ 9: 3 });
    let gone = d; for (let k = 0; k < 4; k++) gone = removeStop(gone, 10); expect(gone.branches).toEqual({}); sound(gone);
    let least = draft(0); for (let k = 0; k < 20; k++) least = removeStop(least, 1); expect(least.stops).toHaveLength(SHOP.least); sound(least);
  });
  it('移動車站只改前後兩段，不會貼在一起', () => {
    const d = draft(0), v = moveStop(d, 4, 0.5);
    expect([v.stops[4].gap, v.stops[5].gap]).toEqual([1.9, 1.3]); expect(total(v)).toBe(total(d));
    expect(moveStop(d, 4, 99).stops[5].gap).toBe(SHOP.gap.min); expect(moveStop(d, 0, 1)).toBe(d); expect(moveStop(d, 9, 1).stops[9].gap).toBe(3.4);
  });
  it('站數變了，舊的開局班表與人數表就不用', () => {
    const base = draft(0), def = ownLine(base), more = withService(def, def.level.start, 'short').plan, d = { ...base, start: more };
    expect(ownLine(d).level.start).toEqual(more); expect(addStop(d, 1).start).toBeUndefined();
    expect(moveStop(d, 1, 0.1).start).toEqual(more);
  });
  it('貼上表格：一列一站，看得懂千分位與標題，不對就說是哪一列', () => {
    const d = draft(1), v = pasteStops(d, '站名\t距離\t人數\t類型\n甲\t\t"', ); expect(typeof v).toBe('string');
    const ok = pasteStops(d, '站名\t距離\t人數\t類型\n甲站\t0\t52,000\t上班\n乙站\t1.2\t8000\t\n丙站\t2\t12000\t住宅') as Draft;
    expect(ok.stops.map((s) => [s.name, s.gap, s.people, s.kind])).toEqual([['甲站', 0, 52, 'work'], ['乙站', 1.2, 8, 'home'], ['丙站', 2, 12, 'home']]); expect(ok.branches).toEqual({}); sound(ok);
    expect(pasteStops(d, '甲,0\n乙,x\n丙,1')).toContain('第 2 列');
    const od = pasteOd(ok, '0\t100\t200\n5000\t0\t20\n7000\t30\t0') as Draft; expect(od.od).toEqual([[0, 100, 200], [5000, 0, 20], [7000, 30, 0]]);
    const def = sound(od), day = def.flows.reduce((a, f) => a + f.od.flat().reduce((x, y) => x + y, 0), 0); expect(Math.abs(day - 12350)).toBeLessThan(80);
    expect(pasteOd(ok, '1\t2')).toContain('3 列');
  });
});
describe('自製路線的檔案', () => {
  it('匯出再匯入，計算結果完全相同，檔案很小', () => {
    for (const k of SAMPLES.keys()) {
      const d = draft(k), text = packDraft(d), back = readLineFile(text); if ('error' in back) throw new Error(back.error);
      expect(back.draft).toEqual(d); expect(text.length).toBeLessThan(6000);
      const a = ownLine(d), am = evaluatePeriod(a, a.level.start, 'am'), am2 = evaluatePeriod(back.def, back.def.level.start, 'am');
      expect(am2).toEqual(am); expect(evaluateHour(back.def, back.def.level.start, 9, am2)).toEqual(evaluateHour(a, a.level.start, 9, am));
    }
  });
  it('故意弄壞的檔案都不打開，說明是哪一欄，也不影響內建路線', () => {
    const before = Object.keys(LINES).length, bad = (fn: (x: any) => void) => { const f = JSON.parse(packDraft(draft(1))); fn(f.draft); const r = readLineFile(JSON.stringify(f)); return 'error' in r ? r.error : null; };
    expect(bad(() => {})).toBeNull();
    const cases: [string, (d: any) => void][] = [
      ['id', (d) => { d.id = 'R'; }], ['id', (d) => { d.id = 'u-<b>'; }], ['name', (d) => { d.name = { a: 1 }; }], ['name', (d) => { d.name = 'x'.repeat(99); }], ['color', (d) => { d.color = 'red;background:url(x)'; }], ['color', (d) => { d.color = '#fff'; }],
      ['stops', (d) => { d.stops = []; }], ['stops', (d) => { d.stops = Array(80).fill(d.stops[1]); }], ['stops.3', (d) => { d.stops[2].gap = -1; }], ['stops.3', (d) => { d.stops[2].gap = 1e9; }], ['stops.2', (d) => { d.stops[1].kind = 'toString'; }], ['stops.2', (d) => { d.stops[1].size = 1.5; }],
      ['branches', (d) => { d.branches = { 10: 12 }; }], ['branches', (d) => { d.branches = { 10: 9 }; }], ['branches', (d) => { d.branches = { 1: 1 }; }], ['branches', (d) => { d.branches = { 10: 0 }; }], ['headway', (d) => { d.headway = 0; }], ['capacity', (d) => { d.capacity = null; }],
      ['rate', (d) => { d.rate = 7; }], ['fast', (d) => { d.fast = [99]; }], ['od', (d) => { d.od = [[1]]; }], ['start', (d) => { d.start = { services: [], hardware: {} }; }], ['start', (d) => { d.start = 3; }], ['stops', (d) => { delete d.stops; }],
    ];
    for (const [at, fn] of cases) expect(bad(fn), at + fn).toContain(`「${at}`);
    // 沒有列出的欄位直接丟掉
    const f = JSON.parse(packDraft(draft(0))); f.draft.script = '<script>'; f.draft.stops[0].url = 'http://x'; const r = readLineFile(JSON.stringify(f)); expect('draft' in r && r.draft).toEqual(draft(0));
    expect(Object.keys(LINES)).toHaveLength(before);
  });
  it('最大的一條也算得完', () => {
    let d = draft(3); for (const i of [2, 5, 12, 16]) d = addBranch(d, i); while (d.stops.length < SHOP.stations) d = addStop(d, d.stops.length - 1);
    const t = performance.now(), def = sound(d); expect(def.line.stations).toHaveLength(45); expect(performance.now() - t).toBeLessThan(SHOP.wait);
  });
});
