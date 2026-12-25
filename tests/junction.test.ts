import { describe, expect, it } from 'vitest';
import { evaluatePeriod, planAt } from '../src/core/day.ts';
import { judge, judgeDay } from '../src/core/goals.ts';
import { apartStat, evaluateLinked, judgeLink, newThrough, THRU, withThrough, type Through } from '../src/core/through.ts';
import { spentOn, earned, price } from '../src/core/trust.ts';
import type { Plan, Result } from '../src/core/types.ts';
import { JUNCTIONS } from '../src/data/junctions.ts';
import { G } from '../src/data/lines/G.ts';
import { R } from '../src/data/lines/R.ts';
import { mix } from './day.ts';
import { make, WAYS, type Way } from './ways.ts';

const j = JUNCTIONS[0], D = [R, G] as const, SIDES = [0, 1] as const;
type Two<T> = [T, T];
/** 兩條線一整天：早晚尖峰各自判定，再看聯合要求。t 是 null 時分開營運 */
function day(own: Two<Plan>, t: Through | null) {
  let am: Two<Result>, pm: Two<Result>, stat;
  if (t) {
    const job = { junction: j.id, other: own[1], through: t }, a = evaluateLinked('R', own[0], 'am', job), b = evaluateLinked('R', own[0], 'pm', job, a);
    am = [a.result, a.twin]; pm = [b.result, b.twin]; stat = a.stat;
  } else {
    am = SIDES.map((s) => evaluatePeriod(D[s], own[s], 'am')) as Two<Result>; pm = SIDES.map((s) => evaluatePeriod(D[s], own[s], 'pm', am[s])) as Two<Result>;
    stat = apartStat(j, 'am', own, am);
  }
  const full = SIDES.map((s) => withThrough(j, s, own[s], t)), at = (id: 'am' | 'pm', s: 0 | 1, r: Result) => judge(D[s].lineOf(id), D[s].levelOf(id), planAt(full[s], id), r);
  const v = SIDES.map((s) => judgeDay(at('am', s, am[s]), at('pm', s, pm[s]), D[s].level)) as Two<ReturnType<typeof judgeDay>>;
  return { am, pm, stat, v, link: judgeLink(j, v, stat), done: SIDES.every((s) => !v[s].blocked && v[s].achieved === D[s].course.goals.length) };
}
const peak = (r: Result) => Math.round(r.peak!.value), cost = (own: Two<Plan>) => SIDES.map((s) => spentOn(D[s].line, D[s].level.start.hardware, own[s].hardware));
const thru = (o: Partial<Through>): Through => ({ ...newThrough(j), ...o });

/** 淡水信義線：全程車、區間車（廣慈/奉天宮到北投）、快車每小時幾班，待避線蓋在哪裡 */
const red = (full: number, short: number, express: number, passing: number[], pm: Record<string, number>): Way => ({ run: [['short', short, { from: 0, to: 21 }], ['full', full], ['express', express]], hw: { passing }, pm });
/** 松山新店線：區間車開到西門後掉頭 */
const green = (full: number, short: number, to: number, express: number, pm: Record<string, number>): Way => ({ run: [['short', short, { to }], ['full', full], ...(express ? [['express', express] as Way['run'][number]] : [])], hw: { points: { [to]: 'siding' } }, pm });
/** 聯合要求的解法。車數都和分開營運時一樣多，直通車少停幾站，取代一部分全程車 */
const PACTS: { name: string; r: Way; g: Way; t: Partial<Through> }[] = [
  { name: '傍晚直通車減成每小時 2 班', r: red(4, 3, 2, [17], { full: 6, short: 3, express: 2 }), g: green(10, 8, 7, 0, { full: 10, short: 3 }), t: { rate: 4, skips: [[13, 14, 16, 17, 19, 20], [11, 12, 13, 14, 16, 17]], times: { pm: 2 } } },
  { name: '松山新店線也開快車', r: red(3, 4, 2, [17], { full: 6, short: 3, express: 2 }), g: green(5, 8, 7, 5, { full: 5, short: 6, express: 3 }), t: { rate: 4, skips: [[17, 19, 20, 23, 24], [11, 13, 14, 16, 17]], times: { pm: 2 } } },
  { name: '傍晚停開直通車', r: red(3, 4, 2, [13, 17], { full: 6, short: 4, express: 3 }), g: green(10, 8, 7, 0, { full: 10, short: 5 }), t: { rate: 4, skips: [[16, 17, 19, 20], [12, 13, 14, 15, 16, 17]], times: { pm: 0 } } },
];
const plans = (p: (typeof PACTS)[number]): Two<Plan> => [make(R, p.r), make(G, p.g)];
/** 分開營運時，兩條線各自做到全部目標的班表 */
const RS = [mix(6, 3, 3, [17], { pm: { full: 8, express: 2 } }), mix(8, 2, 2, [19], { many: true, pm: { short: 3 } }), mix(6, 2, 4, [16, 19], { many: true, pm: { short: 3 } })], GS = WAYS.G!.at(-1)!.map((w) => make(G, w));
const apart = day([RS[0], GS[1]], null), won = PACTS.map((p) => day(plans(p), thru(p.t)));

describe('聯合要求', () => {
  it.each(PACTS.map((p, k) => [p.name, k] as const))('做得到：%s', (_, k) => {
    const d = won[k];
    // 第一種在松山新店線的傍晚差 2%，少一級；聯合要求只看早尖峰，不受影響
    expect(d.v.map((v) => v.achieved), d.link.message).toEqual([7, k ? 4 : 3]);
    expect(d.link.ok, d.link.message).toBe(true);
    // 橫渡線的額度也付得起，只靠路線目標就夠
    cost(plans(PACTS[k])).forEach((c, s) => expect(c + j.cost[s]).toBeLessThanOrEqual(earned(D[s].course, D[s].course.goals.length, [], 0)));
  }, 60000);
  it('分開營運時，兩條線做到全部目標的班表都還差 1 分以上', () => {
    expect(apart.done).toBe(true); expect(apart.link.ok).toBe(false);
    const rs = RS.map((p) => evaluatePeriod(R, p, 'am')), gs = GS.map((p) => evaluatePeriod(G, p, 'am'));
    for (const [a, r] of rs.entries()) for (const [b, g] of gs.entries()) expect(apartStat(j, 'am', [RS[a], GS[b]], [r, g]).min).toBeGreaterThan(j.ask.min + 1);
  }, 60000);
  it('本線的班表不動，直接加上直通車會失敗', () => {
    for (const [r, t] of [[0, {}], [1, {}], [1, { rate: 2 }]] as [number, Partial<Through>][]) { const d = day([RS[r], GS[1]], thru(t)); expect(d.done).toBe(false); expect(d.link.ok).toBe(false); }
  }, 60000);
  it('班表排好了，直通車站站停還是太慢', () => {
    const p = PACTS[0], own = plans(p), { stat } = evaluateLinked('R', own[0], 'am', { junction: j.id, other: own[1], through: thru({ rate: 4 }) });
    expect(stat.min).toBeGreaterThan(j.ask.min); expect(stat.min).toBeLessThan(apart.stat.min);
  }, 60000);
});

describe('聯合要求不是猜答案', () => {
  const [a, b] = PACTS, near: [string, Way, Way, Partial<Through>][] = [
    ['松山新店線多開全程車', a.r, green(12, 8, 7, 0, { full: 10, short: 3 }), a.t],
    ['淡水信義線多開全程車', red(4, 4, 2, [17], { full: 6, short: 3, express: 2 }), b.g, b.t],
    ['淡水信義線多開區間車', red(3, 5, 2, [17], { full: 6, short: 3, express: 2 }), b.g, b.t],
    ['傍晚停開直通車', b.r, b.g, { ...b.t, times: { pm: 0 } }],
  ];
  it.each(near)('改一個地方仍然過關：%s', (_, r, g, t) => { const d = day([make(R, r), make(G, g)], thru(t)); expect(d.done).toBe(false); expect(d.link.ok, d.link.message).toBe(true); }, 60000);
});

describe('直通和分開各有好壞', () => {
  it('用一樣多的車，直通時換車的人少兩成以上，新店到台北車站快 3 分以上', () => {
    for (const d of won) {
      SIDES.forEach((s) => expect(d.am[s].fleet).toBeLessThanOrEqual(apart.am[s].fleet));
      expect(d.stat.change).toBeLessThan(apart.stat.change * 0.8); expect(d.stat.min).toBeLessThan(apart.stat.min - 3);
    }
  });
  it('代價：新店到西門變慢，中途小站的人等更久', () => {
    expect(won[0].am[1].farMin).toBeGreaterThan(apart.am[1].farMin + 1);
    for (const d of won) expect(d.am[1].localMin).toBeGreaterThan(apart.am[1].localMin + 0.5);
  });
  it('換得不好會更差：少開淡水信義線的全程車，車變多、更擠', () => {
    const own: Two<Plan> = [mix(4, 3, 3, [16]), GS[1]], l = evaluateLinked('R', own[0], 'am', { junction: j.id, other: own[1], through: thru({ rate: 3 }) });
    expect(l.result.fleet).toBeGreaterThan(apart.am[0].fleet); expect(l.twin.fleet).toBeGreaterThan(apart.am[1].fleet);
    expect(peak(l.result)).toBeGreaterThan(peak(apart.am[0]) + 10);
  }, 60000);
});

describe('費用', () => {
  it('做完兩條線就蓋得起，但不是白送：比一般的橫渡線貴，也不能什麼都蓋', () => {
    const left = SIDES.map((s) => earned(D[s].course, D[s].course.goals.length, [], 0) - j.cost[s]);
    GS.forEach((p) => expect(spentOn(G.line, G.level.start.hardware, p.hardware)).toBeLessThanOrEqual(left[1]));
    RS.forEach((p) => expect(spentOn(R.line, R.level.start.hardware, p.hardware)).toBeLessThanOrEqual(left[0]));
    expect(price(R.line, 'long', 0).total).toBeGreaterThan(left[0]);
    expect(j.cost[0] + j.cost[1]).toBeGreaterThan(Math.max(price(R.line, 'crossover', j.at[0]).total, price(G.line, 'crossover', j.at[1]).total));
  });
});

describe('拆掉橫渡線', () => {
  it('兩條線的班表與結果和蓋之前完全相同', () => {
    const own: Two<Plan> = [RS[0], GS[1]], copy = structuredClone(own);
    evaluateLinked('G', own[1], 'am', { junction: j.id, other: own[0], through: thru({}) });
    expect(own).toEqual(copy);
    SIDES.forEach((s) => {
      expect(withThrough(j, s, own[s], null)).toBe(own[s]); expect(own[s].services.some((v) => v.id === THRU)).toBe(false);
      const am = evaluatePeriod(D[s], own[s], 'am');
      expect(am).toEqual(apart.am[s]); expect(evaluatePeriod(D[s], own[s], 'pm', am)).toEqual(apart.pm[s]);
    });
  }, 60000);
});
