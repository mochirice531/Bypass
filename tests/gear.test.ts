import { level, packed as line } from './packed.ts';
import { describe, expect, it } from 'vitest';
import type { Plan, Points } from '../src/core/types.ts';
import { turnAt, turnSpots } from '../src/core/hardware.ts';
import { shortDwells } from '../src/core/goals.ts';
import { PARAMS } from '../src/core/params.ts';
import { n, only, svc, plan, gear, run } from './helpers.ts';

describe('橫渡線、袋狀軌與機廠', () => {
  const hw = (points: Record<number, Points>, wide: number[] = [], depot: number[] = []) => ({ points, passing: wide, platform: wide, quad: [], long: false, depot });
  it('正線上不能掉頭，只有橫渡線也不行', () => {
    for (const side of ['to', 'from'] as const) {
      expect(turnAt(line, hw({}), 10, side)).toBeNull();
      expect(turnAt(line, hw({ 9: 'x', 10: 'x' }), 10, side)).toBeNull();
      expect(turnAt(line, hw({}, [10]), 10, side)).toBeNull(); // 多月台沒有橫渡線就回不到對向
      expect(turnAt(line, { ...hw({ 9: 'x', 10: 'x' }, [10]), platform: [] }, 10, side)).toBeNull(); // 只有待避線，加上橫渡線也不行
    }
  });
  it('側線、機廠與端點站可以掉頭', () => {
    expect(turnAt(line, hw({ 10: 'siding' }), 10, 'to')).toEqual({ kind: 'siding', section: 10 });
    expect(turnAt(line, hw({ 9: 'siding' }), 10, 'from')).toEqual({ kind: 'siding', section: 9 });
    expect(turnAt(line, hw({ 9: 'siding' }), 10, 'to')).toBeNull(); // 袋狀軌要在過站之後
    expect(turnAt(line, hw({}, [], [10]), 10, 'to')).toEqual({ kind: 'free' });
    expect(turnAt(line, hw({ [n - 2]: 'x' }), n - 1, 'to')).toEqual({ kind: 'free' });
    expect(turnAt(line, hw({}), n - 1, 'to')).toBeNull();
  });
  it('橫渡線方向決定穿越哪一股正線', () => {
    const cross = (p: Points, side: 'to' | 'from') => { const t = turnAt(line, hw({ [side === 'to' ? 9 : 10]: p }, [10]), 10, side); return t?.kind === 'loop' ? t.cross : null; };
    for (const side of ['to', 'from'] as const) { expect(cross('/', side)).toBe('opp'); expect(cross('\\', side)).toBe('same'); }
    const blocked = (side: 'to' | 'from') => (side === 'to' ? 1 : -1) * (cross('x', side) === 'same' ? 1 : -1);
    expect(blocked('to')).toBe(-line.peakDir);
    expect(blocked('from')).toBe(-line.peakDir);
  });
  it('兩個方向的車都能以機廠為終點，班次密也不會搶位子；車站沒有機廠時就不行', () => {
    for (const ends of [{ to: 22 }, { from: 22, to: 27 }]) {
      const p = plan([svc('short', { perHour: 6, ...ends }), svc('full')]), { r } = run(p);
      expect(r.noTurn).toEqual([]);
      expect(r.conflicts).toEqual([]);
    }
    // 袋狀軌只停一列，機廠能停多列
    const at22 = (p: Plan) => run(p).r.conflicts.filter((c) => c.kind === 'siding' && c.at > 20);
    expect(at22(plan([svc('short', { to: 22, perHour: 15 })]))).toEqual([]);
    expect(at22(plan([svc('short', { perHour: 15 })])).length).toBeGreaterThan(0);
    expect(run(gear(plan([svc('short', { to: 22 }), svc('full')]), { 21: 'x' }, [])).v.blocked).toBe('turn');
  });
  it('不能掉頭時，指出最近能掉頭的站', () => {
    expect(run(plan([svc('full'), svc('short', { to: 24 })])).v.message).toContain('復興崗（機廠）');
    expect(turnSpots(line, level.start.hardware, 'to')).toEqual([3, 21, 22]);
    expect(turnSpots(line, level.start.hardware, 'from')).toEqual([4, 22]);
  });
  it('端點不能掉頭時不算達成', () => {
    const p = plan([svc('full'), svc('short', { to: 24 })]);
    expect(run(p).r.noTurn).toEqual([{ service: 1, station: 24 }]);
    expect(run(p).v.blocked).toBe('turn');
    expect(run(gear(p, { 24: 'siding' })).r.noTurn).toHaveLength(0);
  });
  const wide = (p: Plan, ...at: number[]): Plan => ({ ...p, hardware: { ...p.hardware, passing: [...new Set([...p.hardware.passing, ...at])], platform: at } });
  it('在多月台掉頭會穿越正線擋到車，改用袋狀軌就沒有', () => {
    const s = [svc('full', { perHour: 24, auto: false }), svc('short', { perHour: 4, to: 15, auto: false })]; // 固定時刻，不讓系統避開
    expect(run(gear(wide(plan(s), 15), { 14: '/' })).r.conflicts.some((c) => c.kind === 'turn')).toBe(true);
    expect(run(gear(plan(s), { 15: 'siding' })).r.conflicts.some((c) => c.kind === 'turn')).toBe(false);
  });
  it('在多月台掉頭比袋狀軌快：同一站折返可以少用一組車；兩種都有時用多月台，袋狀軌空出來', () => {
    const s = [svc('full'), svc('short', { to: 19 }), svc('express')], base = plan(s, [16]);
    const slow = run(gear(base, { 19: 'siding' })).r, quick = run(gear(wide(base, 19), { 18: 'x' })).r;
    for (const r of [slow, quick]) { expect(r.noTurn).toEqual([]); expect(r.conflicts).toEqual([]); }
    expect(quick.fleet).toBe(slow.fleet - 1);
    expect(turnAt(line, hw({ 9: '/', 10: 'siding' }, [10]), 10, 'to')?.kind).toBe('loop');
    const mine = quick.trains.filter((t) => t.service === 1 && t.dir > 0).map((t) => t.run.at(-1)!.arr), back = quick.trains.filter((t) => t.service === 1 && t.dir < 0).map((t) => t.run[0].dep);
    for (const a of mine) expect(Math.min(...back.map((d) => (((d - a) % 3600) + 3600) % 3600).filter((v) => v >= PARAMS.quickTurn))).toBeLessThan(3600);
  });
  it('交叉橫渡線每班車各選空著的那股，比單向的更排得開', () => {
    const p = wide(plan([svc('full'), svc('short', { to: 19 }), svc('express')], [16]), 19), n = (k: Points) => run(gear(p, { 18: k })).r.conflicts.length;
    expect(n('x')).toBe(0);
    expect(Math.min(n('/'), n('\\'))).toBeGreaterThan(0);
  });
  it('袋狀軌可供慢車避讓，人數仍守恆', () => {
    const e = svc('express', { perHour: 2, skip: only(0, 2, 4, 7, 8, 9, 10, 11, 12, 15, 18, 21, 27) });
    const base = plan([svc('full'), e]), p = { ...base, hardware: { ...base.hardware, points: { 0: 'x', 26: 'x' } as Record<number, Points> } }, { r } = run(gear(p, { 9: 'siding', 15: 'siding', 23: 'siding' }));
    expect(run(p).r.conflicts.length).toBeGreaterThan(0);
    expect(r.conflicts).toHaveLength(0);
    expect(r.trains.some((t) => t.run.some((s) => !Number.isInteger(s.i) && s.dep > s.arr))).toBe(true);
    expect(r.up.riders + r.down.riders).toBeCloseTo(run(p).r.up.riders + run(p).r.down.riders, -1);
  });
  it('同一條袋狀軌不能同時停兩班車', () => {
    const p = gear(plan([svc('short', { perHour: 15 })]), { 21: 'siding' });
    expect(run(p).r.conflicts.some((c) => c.kind === 'siding')).toBe(true);
  });
});

describe('停車時間', () => {
  it('沒有手動指定時，自動停到足夠上下車', () => {
    for (const p of [level.start, plan([svc('full'), svc('short'), svc('express')], [9, 15, 24])]) {
      const { r } = run(p);
      expect(shortDwells(p, r)).toEqual([]);
      expect(r.dwell[0][9]).toBeGreaterThan(PARAMS.dwell);
      expect(Object.values(r.dwell[0]).every((v) => v % 5 === 0)).toBe(true);
    }
  });
  it('手動停太短會被指出，班表不成立', () => {
    const p = plan([svc('full', { dwell: { 9: 20 } })]), { r, v } = run(p);
    expect(shortDwells(p, r)[0]).toMatchObject({ service: 0, station: 9, set: 20 });
    expect(v.blocked).toBe('dwell');
  });
  it('停得久列車變慢，加密班次讓所需時間變短', () => {
    const base = run(plan([svc('full', { perHour: 12 })])).r;
    expect(base.farMin).toBeLessThan(run(plan([svc('full', { perHour: 12, dwell: { 12: 90 } })])).r.farMin);
    expect(base.need[0][9]!).toBeLessThan(run(level.start).r.need[0][9]!);
  });
  it('列車在每站至少停滿設定秒數，起訖站與通過站沒有所需時間', () => {
    const p = plan([svc('express'), svc('full')], [15]), { r } = run(p);
    for (const t of r.trains) for (const x of t.run.slice(1, -1)) if (x.stops) expect(x.dep - x.arr).toBeGreaterThanOrEqual(r.dwell[t.service][x.i]);
    expect([r.need[0][0], r.need[0][1], r.need[0][27]]).toEqual([null, null, null]);
  });
});
