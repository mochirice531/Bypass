import { beforeAll, describe, expect, it } from 'vitest';
import { setRate } from '../src/core/day.ts';
import { aim, breaksAt, cancel, combine, firstSplit, jointOutcome, jointReady, makeSide, move, overtime, partOf, poolOf, resize, send, type Pair, type Part, type Side } from '../src/core/joint.ts';
import { callOf, suggest, type Dispatch } from '../src/core/surge.ts';
import type { Plan } from '../src/core/types.ts';
import { JOINTS_EVENTS } from '../src/data/joint.ts';
import { LINES } from '../src/data/lines/index.ts';
import { mix } from './day.ts';
import { make } from './ways.ts';

const e = JOINTS_EVENTS[0], BL = LINES.BL!, M = 60;
const night = (p: Plan, rates: Record<string, number>) => Object.entries(rates).reduce((q, [id, n]) => setRate(q, 'night', id, n), p);
const bl = (full: number, short: number, from: number, rates = { full: 8, short: 4 }) => night(make(BL, { run: [['short', short, { from, to: 20 }], ['full', full]], hw: { long: true } }), rates);
/** 兩條線都做完基本目標的平常班表。淡水信義線沒動過夜間時照早上；板南線一開始就另外設了夜間班次 */
const PLANS: Record<'R' | 'BL', Record<string, Plan>> = {
  R: { '6/3/3': mix(6, 3, 3, [16]), '8/2/2': mix(8, 2, 2, [19], { many: true }), '6/5/2': mix(6, 5, 2, [13, 17]), '6/5/2 夜間只留全程車 10 班': night(mix(6, 5, 2, [13, 17]), { full: 10, short: 0, express: 0 }) },
  BL: { '12/6': bl(12, 6, 4), '8/10': bl(8, 10, 0), '12/6 夜間 8/8': bl(12, 6, 4, { full: 8, short: 8 }), '12/6 夜間 10/0': bl(12, 6, 4, { full: 10, short: 0 }) },
};

/** 看過上一次黑線的玩家：每次在月台快滿的幾分鐘前補一組，直到過關或車用完。off 是沒有算準的分鐘 */
function player(s: Side, n: number, off: number): Part | null {
  let p = partOf(s, n);
  while (p.out.fail) {
    const f = p.out.fail, at = (f.kind === 'late' ? p.base.event.end - 8 * M : f.t - p.base.event.grace) + off * M, next = [2.5, 5, 0].map((k) => aim(p, at - k * M, 0)).find((c) => 'part' in c);
    if (!next || !('part' in next)) return null;
    p = next.part;
  }
  return p;
}
const OFF = [-1.5, 0, 1.5], MAX = 7;

describe('城市事件：跨年散場', () => {
  const sides: Record<'R' | 'BL', Record<string, Side>> = { R: {}, BL: {} }, /** 分到幾組時，幾成的玩法過得了 */ odds: Record<'R' | 'BL', Record<string, number[]>> = { R: {}, BL: {} };
  beforeAll(() => {
    for (const id of ['R', 'BL'] as const) for (const [name, p] of Object.entries(PLANS[id])) {
      const s = (sides[id][name] = makeSide(LINES[id]!, e, p));
      odds[id][name] = Array.from({ length: MAX + 1 }, (_, n) => OFF.filter((o) => player(s, n, o)).length / OFF.length);
    }
  }, 60000);
  /** 每一對班表：各種分法的過關率 */
  const pairs = () => Object.keys(PLANS.R).flatMap((r) => Object.keys(PLANS.BL).map((b) => {
    const pair: Pair<Side> = [sides.R[r], sides.BL[b]], pool = Math.min(MAX, poolOf(e, pair)), row = Array.from({ length: pool + 1 }, (_, k) => odds.R[r][k] * odds.BL[b][pool - k]);
    return { name: `${r} 配 ${b}`, pair, pool, row, ok: row.flatMap((v, k) => (v >= 0.5 ? [k] : [])) };
  }));

  it('資料完整：兩邊都有人潮、同時結束，人數是整數', () => {
    for (const j of JOINTS_EVENTS) {
      const [a, b] = j.lines.map((id) => j.sides[id]!);
      expect([a.end, a.hour, a.limit]).toEqual([b.end, b.hour, b.limit]); expect(a.hour).toBe(j.hour);
      for (const s of [a, b]) { expect(s.shift).toBeUndefined(); for (const w of s.waves) { expect(Number.isInteger(w.people)).toBe(true); expect(w.from < w.peak && w.peak < w.to && w.to < s.end).toBe(true); } }
    }
  });
  it('兩條線都達成全部基本目標才開放', () => {
    const goals = (id: string) => ({ R: 5, BL: 3 })[id];
    expect(jointReady({ lines: {} }, e, goals)).toBe(false);
    expect(jointReady({ lines: { R: { best: 5 } } }, e, goals)).toBe(false);
    expect(jointReady({ lines: { R: { best: 5 }, BL: { best: 2 } } }, e, goals)).toBe(false);
    expect(jointReady({ lines: { R: { best: 5 }, BL: { best: 3 } } }, e, goals)).toBe(true);
    expect(jointReady({ lines: { R: { best: 5 }, BL: { best: 3 } } }, e, () => undefined)).toBe(false);
  });
  it('平常省得越多，這一晚能分的越多；一開始平分', () => {
    expect(poolOf(e, [{ saved: 5 }, { saved: 17 }])).toBe(5); expect(poolOf(e, [{ saved: 11 }, { saved: 17 }])).toBe(7); expect(poolOf(e, [{ saved: 0 }, { saved: 3 }])).toBe(0);
    expect(firstSplit(e, [{ saved: 5 }, { saved: 17 }])).toEqual([3, 2]);
  });
  it('不派車一定失敗', () => { for (const p of pairs()) expect(p.pair.some((s) => s.alone.fail), p.name).toBe(true); });
  it('最好的分法跟著平常班表變：有時多給淡水信義線，有時多給板南線，平分有時過不了', () => {
    const list = pairs(), best = list.filter((p) => p.ok.length).map((p) => { const k = p.ok[p.ok.length >> 1]; return `${k}:${p.pool - k}`; });
    expect(best.length).toBeGreaterThanOrEqual(list.length * 0.8);
    expect(new Set(best).size).toBeGreaterThanOrEqual(3);
    const lead = best.map((b) => { const [r, l] = b.split(':').map(Number); return Math.sign(r - l); });
    expect(lead).toContain(1); expect(lead).toContain(-1);
    expect(list.filter((p) => p.ok.length && !p.ok.includes(Math.ceil(p.pool / 2)) && !p.ok.includes(Math.floor(p.pool / 2))).length).toBeGreaterThanOrEqual(2);
    // 沒有一種固定的分法適合每一對班表
    for (let q = 0; q <= 10; q++) expect(list.every((p) => p.ok.includes(Math.round((p.pool * q) / 10))), `固定 ${q * 10}%`).toBe(false);
    for (const p of list) expect(p.row[0] * p.row[p.pool], p.name).toBe(0);
  });
  it('照提示分車，大多過得了', () => {
    const list = pairs().filter((p) => p.ok.length), hit = list.filter((p) => { const [a, b] = [overtime(p.pair[0]), overtime(p.pair[1]) * 2]; return p.ok.includes(Math.round((p.pool * a) / (a + b))); });
    expect(hit.length).toBeGreaterThanOrEqual(list.length * 0.85);
  });
  it('把平常的夜間班次排好，這一晚就比較好過', () => {
    const of = (r: string) => pairs().find((p) => p.name === `${r} 配 8/10`)!, before = of('6/5/2'), after = of('6/5/2 夜間只留全程車 10 班');
    expect(after.pool).toBeGreaterThan(before.pool); expect(after.ok.length).toBeGreaterThan(before.ok.length);
  });
  it('過關的派法移動 1 分鐘，大多還是過關', () => {
    let all = 0, ok = 0;
    for (const [s, n] of [[sides.R['6/3/3'], 3], [sides.BL['12/6'], 3], [sides.BL['12/6 夜間 10/0'], 5]] as [Side, number][]) for (const o of OFF) {
      const p = player(s, n, o);
      p?.xs.forEach((x, k) => { for (const by of [-M, M]) { const c = move(p, k, callOf(p.base, x).arr + by, 0); if (c && 'part' in c) { all++; if (!c.part.out.fail) ok++; } } });
    }
    expect(all).toBeGreaterThan(10); expect(ok / all).toBeGreaterThanOrEqual(0.75);
  });
  it('建議的派法兩邊都過關，不超過能分的組數', () => {
    const pair: Pair<Side> = [sides.R['6/3/3'], sides.BL['8/10']], refs = pair.map((s) => suggest({ ...s.base, reserve: poolOf(e, pair) })) as Pair<ReturnType<typeof suggest>>, c = combine(e, pair, refs)!, o = jointOutcome(e, c.parts);
    expect(o.fail).toBeNull(); expect(o.used).toBeLessThanOrEqual(c.split[0] + c.split[1]); expect(o.grade).toBeGreaterThanOrEqual(2);
    expect(combine(e, [{ ...pair[0], saved: 0 }, { ...pair[1], saved: 0 }], refs)).toBeNull();
  }, 60000);
  it('任何一邊失敗就失敗；星星看兩邊合計', () => {
    const out = (used: number, fail: number | null) => ({ base: { event: e.sides.R! }, out: { used, fail: fail === null ? null : { kind: 'platform', i: 2, t: fail, people: 1 }, clear: fail === null ? 3000 : null } }) as unknown as Part, of = (a: Part, b: Part) => jointOutcome(e, [a, b]);
    expect(of(out(1, null), out(2, null))).toMatchObject({ fail: null, used: 3, grade: 3, end: 3060 });
    expect(of(out(2, null), out(3, null)).grade).toBe(2); expect(of(out(4, null), out(3, null)).grade).toBe(1);
    expect(of(out(1, null), out(0, 900))).toMatchObject({ fail: 1, end: 900, grade: 0 }); expect(of(out(1, 800), out(0, 900))).toMatchObject({ fail: 0, end: 800 });
    expect(breaksAt(out(0, 900))).toBe(900 - e.sides.R!.grace);
  });
  it('改分組數時，排好的車盡量留著；車不夠才拿掉', () => {
    const p = player(sides.BL['12/6 夜間 10/0'], 5, 0)!, more = resize(p, p.base.reserve + 1), n = p.xs.length, less = resize(p, n - 1), times = (xs: Dispatch[]) => xs.map((x) => x.t);
    expect(times(more.xs)).toEqual(times(p.xs)); expect(more.lost).toBe(0);
    expect(less.lost).toBe(1); expect(less.xs.length).toBe(n - 1);
    expect(send(partOf(sides.R['6/3/3'], 0), 't0', 0)).toMatchObject({ text: expect.stringContaining('沒有分到') });
    const q = cancel(p, 0, 0)!; expect('part' in q && q.part.xs.length).toBe(n - 1);
    expect(cancel(p, 0, p.xs[0].t + 60)).toBeNull();
  });
});
