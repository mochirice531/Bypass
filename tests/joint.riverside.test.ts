import { beforeAll, describe, expect, it } from 'vitest';
import { setRate } from '../src/core/day.ts';
import { aim, bounds, branches, change, combine, jointOutcome, lacking, makeSide, move, overtime, partOf, poolOf, rescue, send, type Pair, type Part, type Side } from '../src/core/joint.ts';
import { hops } from '../src/core/route.ts';
import { callOf, simulate } from '../src/core/surge.ts';
import type { Plan } from '../src/core/types.ts';
import { JOINTS_EVENTS } from '../src/data/joint.ts';
import { LINES } from '../src/data/lines/index.ts';
import { make } from './ways.ts';

const e = JOINTS_EVENTS.find((v) => v.id === 'riverside-city')!, G = LINES.G!, O = LINES.O!, M = 60, HUILONG = 20, LUZHOU = 25;
const night = (p: Plan, rates: Record<string, number>) => Object.entries(rates).reduce((q, [id, n]) => setRate(q, 'night', id, n), p);
const g = (to: number, full: number, short: number, rates = {}) => night(make(G, { run: [['short', short, { to }], ['full', full]], hw: { points: { [to]: 'siding' } } }), rates);
/** 迴龍車、蘆洲車、區間車（從 from 到其中一條支線的終點） */
const o = (full: number, full1: number, short: number, to: number, rates = {}, from = 8) => night(make(O, { run: [['short', short, { from, to }], ['full', full], ['full', full1, { to: LUZHOU }]], hw: { points: { [from - 1]: 'siding' } } }), rates);
/** 兩條線都做完基本目標的平常班表。沒寫夜間的照開局：松山新店線 8/4，中和新蘆線兩條支線各 6 班 */
const PLANS: Record<'G' | 'O', Record<string, Plan>> = {
  G: { 西門折返: g(7, 12, 8), 中山折返: g(5, 12, 12), '西門折返 夜間 8/8': g(7, 12, 8, { short: 8 }), '西門折返 夜間 8/0': g(7, 12, 8, { short: 0 }), '西門折返 夜間 12/8': g(7, 12, 8, { full: 12, short: 8 }) },
  O: { 區間車到蘆洲: o(10, 5, 6, LUZHOU), 區間車到迴龍: o(6, 10, 5, HUILONG), '夜間沒有區間車': o(10, 5, 6, LUZHOU, { short: 0 }), '夜間偏迴龍 8/4': o(10, 5, 6, LUZHOU, { full: 8, full1: 4, short: 0 }), '夜間偏蘆洲 4/8': o(6, 10, 5, HUILONG, { full: 4, full1: 8, short: 0 }) },
};
/** 選哪一條支線：人多的、人少的 */
type Pick = 'more' | 'less';
/** 看過上一次黑線的玩家：每次在月台快滿的幾分鐘前補一組，開往當時人多的支線，直到過關或車用完。off 是沒有算準的分鐘 */
function player(s: Side, n: number, off: number, pick: Pick = 'more'): Part | null {
  let p = partOf(s, n);
  while (p.out.fail) {
    const f = p.out.fail, at = f.kind === 'late' ? p.base.event.end - 8 * M : f.t - p.base.event.grace, w = branches(p.base, p.out, at + M).sort((a, b) => b.people - a.people), as = w.at(pick === 'more' ? 0 : -1)?.as;
    const next = [2.5, 5, 0].map((k) => aim(p, at + (off - k) * M, 0, as)).find((c) => 'part' in c);
    if (!next || !('part' in next)) return null;
    p = next.part;
  }
  return p;
}
const solve = (s: Side) => { const r = rescue({ ...s.base, reserve: 6 }); let v = r.next(); while (!v.done) v = r.next(); return v.value; };
const OFF = [-1.5, 0, 1.5], MAX = 7;

describe('城市事件：大稻埕煙火大會', () => {
  const sides: Record<'G' | 'O', Record<string, Side>> = { G: {}, O: {} }, odds: Record<'G' | 'O', Record<string, number[]>> = { G: {}, O: {} };
  beforeAll(() => {
    for (const id of ['G', 'O'] as const) for (const [name, p] of Object.entries(PLANS[id])) {
      const s = (sides[id][name] = makeSide(LINES[id]!, e, p));
      odds[id][name] = Array.from({ length: MAX + 1 }, (_, n) => OFF.filter((v) => player(s, n, v)).length / OFF.length);
    }
  }, 60000);
  /** 每一對班表：哪些分法兩邊都有一半以上的玩法過得了 */
  const pairs = () => Object.keys(PLANS.G).flatMap((a) => Object.keys(PLANS.O).map((b) => {
    const pair: Pair<Side> = [sides.G[a], sides.O[b]], pool = Math.min(MAX, poolOf(e, pair)), row = Array.from({ length: pool + 1 }, (_, k) => Math.min(odds.G[a][k], odds.O[b][pool - k]));
    return { name: `${a} 配 ${b}`, pair, pool, row, ok: row.flatMap((v, k) => (v >= 0.5 ? [k] : [])) };
  }));

  it('停放處的遠近沿著軌道算，不同支線的車站不會看成相鄰', () => {
    const { base } = sides.O['區間車到蘆洲'];
    expect(hops(base.line, LUZHOU, 11)).toBe(5); expect(hops(base.line, HUILONG, 11)).toBe(9);
    // 南勢角離大橋頭 11 站，只因為是預定的停放處才列出來；迴龍那一端太遠，不列
    expect(base.yards.map((y) => y.id)).toContain('t0'); expect(base.yards.some((y) => y.at === HUILONG)).toBe(false);
  });
  it('兩條支線都能選，人數分開算；沒有分岔的那一邊不用選', () => {
    const s = sides.O['夜間偏迴龍 8/4'], w = branches(s.base, s.alone, s.alone.worst.t);
    expect(bounds(s.base).map((v) => v.to)).toEqual([HUILONG, LUZHOU]); expect(bounds(sides.G['西門折返'].base)).toEqual([]);
    expect(w.map((v) => v.freq)).toEqual([8, 4]); expect(w[1].people).toBeGreaterThan(w[0].people);
    const p = partOf(s, 2), end = (c: ReturnType<typeof send>) => ('part' in c ? c.part.xs.at(-1)!.legs.at(-1)!.train.run.at(-1)!.i : null);
    for (const v of bounds(s.base)) { expect(end(send(p, p.base.yards.find((y) => p.parking[y.id])!.id, 0, v.as))).toBe(v.to); expect(end(aim(p, 35 * M, 0, v.as))).toBe(v.to); }
  });
  it('不派車一定失敗', () => { for (const p of pairs()) expect(p.pair.some((s) => s.alone.fail), p.name).toBe(true); });
  it('最好的分法跟著平常班表變，沒有一種固定的分法適合每一對', () => {
    const list = pairs(), can = list.filter((p) => p.ok.length), lead = can.map((p) => Math.sign(p.ok[p.ok.length >> 1] * 2 - p.pool));
    expect(can.length).toBeGreaterThanOrEqual(list.length * 0.85);
    expect(lead).toContain(1); expect(lead).toContain(-1);
    const even = can.filter((p) => !p.ok.includes(Math.ceil(p.pool / 2))).length;
    expect(even).toBeGreaterThanOrEqual(can.length * 0.15);
    for (let q = 0; q <= 20; q++) expect(can.filter((p) => p.ok.includes(Math.round((p.pool * q) / 20))).length, `固定 ${q * 5}%`).toBeLessThan(can.length * 0.9);
    for (let n = 0; n <= MAX; n++) for (const k of [0, 1]) expect(can.filter((p) => p.ok.includes(k ? Math.max(0, p.pool - n) : Math.min(p.pool, n))).length, `固定給 ${n} 組`).toBeLessThan(can.length * 0.9);
  });
  it('開錯支線救不了：平常班次偏向一邊時，載人少的那一邊沒有用', () => {
    for (const name of ['夜間偏迴龍 8/4', '夜間偏蘆洲 4/8']) { expect(odds.O[name][5], name).toBe(1); expect(player(sides.O[name], 5, 0, 'less'), name).toBeNull(); }
    const p = player(sides.O['夜間偏迴龍 8/4'], 3, 0)!, wrong = bounds(p.base)[0];
    expect(p.xs.some((_, k) => { const c = change(p, k, { as: wrong.as }, 0); return c && 'part' in c && c.part.out.fail; })).toBe(true);
  });
  it('照提示分車，大多過得了：北門每超過 12 分鐘算 1 組，剩下的給大橋頭', () => {
    const can = pairs().filter((p) => p.ok.length), hit = can.filter((p) => p.ok.includes(Math.min(p.pool, Math.ceil(overtime(p.pair[0]) / 12))));
    expect(hit.length).toBeGreaterThanOrEqual(can.length * 0.85);
  });
  it('過關的派法移動 1 分鐘，大多還是過關', () => {
    let all = 0, ok = 0;
    for (const [s, n] of [[sides.G['西門折返'], 2], [sides.G['中山折返'], 4], [sides.O['夜間偏迴龍 8/4'], 3], [sides.O['夜間偏蘆洲 4/8'], 4]] as [Side, number][]) for (const v of OFF) {
      const p = player(s, n, v);
      p?.xs.forEach((x, k) => { for (const by of [-M, M]) { const c = move(p, k, callOf(p.base, x).arr + by, 0); if (c && 'part' in c) { all++; if (!c.part.out.fail) ok++; } } });
    }
    expect(all).toBeGreaterThan(20); expect(ok / all).toBeGreaterThanOrEqual(0.75);
  });
  it('建議會用到兩條支線，兩邊都過關；車不夠和救不了分得出來', () => {
    const pair: Pair<Side> = [sides.G['西門折返'], sides.O['夜間偏蘆洲 4/8']], refs = pair.map(solve) as Pair<ReturnType<typeof solve>>, c = combine(e, pair, refs)!, out = jointOutcome(e, c.parts);
    expect(out.fail).toBeNull(); expect(out.used).toBeLessThanOrEqual(c.split[0] + c.split[1]); expect(new Set(refs[1].xs.map((x) => x.as)).size).toBe(2);
    expect(lacking(e, pair, refs)).toBeNull(); expect(lacking(e, [{ ...pair[0], saved: 0 }, { ...pair[1], saved: 0 }], refs)).toBe('short');
    // 兩條支線每小時各只有 5 班：給再多車也不夠
    const thin = makeSide(O, e, o(6, 10, 5, HUILONG, { full: 5, full1: 5, short: 0 })), r = solve(thin);
    expect(simulate(thin.base, r.xs).fail).not.toBeNull(); expect(lacking(e, [pair[0], thin], [refs[0], r])).toBe(1); expect(combine(e, [pair[0], thin], [refs[0], r])).toBeNull();
  }, 60000);
});
