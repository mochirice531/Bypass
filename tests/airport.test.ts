import { describe, expect, it } from 'vitest';
import { evaluatePeriod, eventPeriod, eventPlan } from '../src/core/day.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { judge } from '../src/core/goals.ts';
import { poolOf, poolUse } from '../src/core/pools.ts';
import { rotate } from '../src/core/rotation.ts';
import { prepare, simulate, soonest, park, suggest, timed, usual, openAt } from '../src/core/surge.ts';
import type { Plan } from '../src/core/types.ts';
import { LINES } from '../src/data/lines/index.ts';
import { make, WAYS, type Way } from './ways.ts';

const A = LINES.A!, of = (...run: Way['run']) => make(A, { run }), am = (p: Plan) => { const r = evaluatePeriod(A, p, 'am'); return { r, v: judge(A.line, A.level, p, r) }; };
const FAST = of(['express', 3], ['full', 4], ['short', 3]), MANY = of(['express-m', 6], ['full', 4]);

describe('直達車與普通車分開算', () => {
  it('兩批加起來就是車輛上限；各自用了幾組加起來就是總數', () => {
    expect(A.line.pools!.reduce((a, p) => a + p.fleet, 0)).toBe(A.level.fleet);
    for (const p of [A.level.start, FAST, MANY]) { const { r } = am(p); expect(poolUse(A.line, p, r).reduce((a, x) => a + x.used, 0)).toBe(r.fleet); }
  });
  it('總數沒超過、其中一種不夠時也不能開，並說出是哪一種', () => {
    const { r, v } = am(of(['full', 8]));
    expect(r.fleet).toBeLessThanOrEqual(A.level.fleet); expect(v.blocked).toBe('fleet'); expect(v.message).toContain('普通車只有 20 組');
  });
  it('掉頭後只接同一種車', () => {
    for (const p of [FAST, MANY]) { const { r } = am(p); rotate(A.line, p, r.trains, A.line.params!).forEach((l, k) => { if (l.next !== null) expect(poolOf(A.line, p.services[r.trains[l.next].service])).toBe(poolOf(A.line, p.services[r.trains[k].service])); }); }
  });
  it('別的路線沒有分批', () => { for (const d of Object.values(LINES)) if (d!.id !== 'A') expect(d!.line.pools, d!.id).toBeUndefined(); });
});

describe('兩種旅客', () => {
  it('同樣多的車：維持直達時趕飛機的人比較快，多停時上班的人比較不久等', () => {
    const a = am(FAST), b = am(MANY);
    expect(a.r.fleet).toBe(b.r.fleet); expect(a.v.achieved).toBe(4); expect(b.v.achieved).toBe(4);
    expect(a.r.farMin).toBeLessThan(b.r.farMin); expect(b.r.localMin).toBeLessThan(a.r.localMin);
  });
  it('把直達車全部改成站站停，不是最好的解法', () => {
    for (const n of [4, 5, 6]) { const p = of(['express', n], ['full', 4]), all = { ...p, services: p.services.map((s) => ({ ...s, skip: [] })) }; expect(am(all).v.achieved, `${n}`).toBeLessThan(3); }
  });
});

describe('泰山貴和列車故障', () => {
  const e = A.emergency!, plans = [A.level.start, ...WAYS.A!.slice(1).flat().map((w) => make(A, w))];
  const bases = plans.map((p) => { const t = eventPeriod(e), pl = eventPlan(p, e), line = A.lineOf(t), b = prepare(A.lineAt(e.hour), e, pl, evaluate(line, A.levelOf(t), pl, line.params!), A.level.fleet); return { ...b, event: timed(b) }; });
  it('只有普通車能當預備車，每份班表都派得出 2 組以上；不派車會失敗', () => {
    for (const b of bases) { expect(b.reserve).toBeGreaterThanOrEqual(2); expect(b.reserve).toBeLessThanOrEqual(20); expect(simulate(b, []).fail).not.toBeNull(); }
  });
  it('每份班表都有解；一發生就派最快的那一組，有時會失敗', () => {
    let quick = 0;
    for (const b of bases) { expect(simulate(b, suggest(b).xs).fail).toBeNull(); const y = b.yards.find((x) => park(b)[x.id])!, x = soonest(b, park(b), [], usual(b, y.id), openAt(b.event, 0)); if (x && !simulate(b, [x]).fail) quick++; }
    expect(quick / bases.length).toBeLessThan(0.75);
  }, 60000);
});
