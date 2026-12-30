import { describe, expect, it } from 'vitest';
import { carsAt, coupleSpots, joinedOf, longestAt, overlong, ratioAt, tidy, unitOf } from '../src/core/cars.ts';
import { prepareCut } from '../src/core/cut.ts';
import { eventPeriod, eventPlan, evaluatePeriod } from '../src/core/day.ts';
import { withStops } from '../src/core/edit.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { judge } from '../src/core/goals.ts';
import { rotate } from '../src/core/rotation.ts';
import { dwellAt } from '../src/core/schedule.ts';
import { withService } from '../src/core/services.ts';
import { park, prepare, simulate, suggest, timed } from '../src/core/surge.ts';
import { perHour } from '../src/core/timetable.ts';
import type { Plan, Service } from '../src/core/types.ts';
import type { Template } from '../src/data/line.ts';
import { LINES, ORDER } from '../src/data/lines/index.ts';
import { readLine } from '../src/ui/save.ts';
import { KK_MAIN, make, type Way } from './ways.ts';

/** 空港線接進來以前，只有本線的那一份 */
const K = LINES.KK!.early!, P = K.line.params!, KAWASAKI = 13, SHIMMACHI = 21, LAST = 36;
const of = (...run: Way['run']) => make(K, { run }), at = (p: Plan, t: 'am' | 'pm' = 'am') => evaluate(K.lineOf(t), K.levelOf(t), p, P), am = (p: Plan) => { const r = at(p); return { r, v: judge(K.line, K.level, p, r) }; };
const join: Partial<Service> = { couple: { at: SHIMMACHI, cars: 4, side: 'to' } };
const whole = of(['express', 10, { cars: 12 }], ['full', 6]), part = of(['express', 10, join], ['full', 6]), plain = of(['express', 10], ['full', 6]);

describe('列車長度', () => {
  it('只有京急的車輛以節計算', () => {
    for (const d of Object.values(LINES)) { const own = ORDER.keikyu.includes(d!.id); expect(unitOf(d!.line), d!.id).toBe(own ? '節' : '組'); if (!own) expect(d!.line.cars, d!.id).toBeUndefined(); if (d!.id !== 'KK') expect(d!.line.oneway, d!.id).toBeUndefined(); }
  });
  it('加掛的四節只在神奈川新町到金沢文庫之間掛著', () => {
    const s = part.services.find((v) => v.couple)!;
    expect(joinedOf(s)).toEqual([SHIMMACHI, LAST]);
    expect([20, 21, 22].map((i) => carsAt(K.line, s, i, 1))).toEqual([8, 12, 12]); expect([20, 21, 22].map((i) => carsAt(K.line, s, i, -1))).toEqual([8, 8, 12]);
    expect([20, 21].map((i) => longestAt(K.line, s, i))).toEqual([8, 12]); expect(ratioAt(K.line, s, 30, -1)).toBe(1.5);
    const p = plain.services.find((v) => v.id === s.id)!;
    expect(dwellAt(s, SHIMMACHI, P)).toBeGreaterThanOrEqual(dwellAt(p, SHIMMACHI, P));
  });
  it('加掛比全程接長省車，但是比較擠；比不加掛寬鬆，但是多花時間', () => {
    const w = am(whole).r, c = am(part).r, n = am(plain).r;
    expect(c.fleet).toBeLessThan(w.fleet); expect(c.fleet).toBeGreaterThan(n.fleet);
    expect(c.peak!.value).toBeGreaterThan(w.peak!.value); expect(c.peak!.value).toBeLessThan(n.peak!.value);
    expect(c.farMin!).toBeGreaterThan(n.farMin!);
  });
  it('普通接長到 8 節，小站的月台停不下，不能開', () => {
    const p = of(['express', 10], ['full', 6, { cars: 8 }]);
    expect(overlong(K.line, p).length).toBeGreaterThan(0); expect(am(p).v.blocked).not.toBeNull(); expect(am(p).v.achieved).toBe(0);
    for (const w of KK_MAIN.flat()) expect(overlong(K.line, make(K, w))).toEqual([]);
  });
  it('改掉停靠站後，不再停的站不能加掛，也不能讓路', () => {
    const s = part.services.find((v) => v.couple)!, cut = withStops(s, [0, 7, 10, 13, 24, 31, 36], K.line);
    expect(coupleSpots(K.line, s)).toEqual([KAWASAKI, SHIMMACHI]); expect(tidy(K.line, { ...s, skip: [...s.skip, SHIMMACHI] }).couple).toBeUndefined();
    expect(cut.skip).toContain(SHIMMACHI); expect(tidy(K.line, { ...cut, yields: [7, SHIMMACHI] }).yields).toEqual([7]);
  });
  it('掉頭後只接同樣長度的車', () => {
    for (const p of [part, whole, of(['express', 6, { cars: 12 }], ['express-k', 4], ['full', 6])]) {
      const { r } = am(p), end = (k: number, first: boolean) => { const t = r.trains[k], s = p.services[t.service]; return first ? carsAt(K.line, s, t.run[0].i, t.dir) : carsAt(K.line, s, t.run.at(-2)!.i, t.dir); };
      let n = 0; rotate(K.line, p, r.trains, P).forEach((l, k) => { if (l.next !== null) { n++; expect(end(l.next, true)).toBe(end(k, false)); } });
      expect(n).toBeGreaterThan(0);
    }
  });
});

describe('接長還是多開', () => {
  it('早上：用的車廂差不多時，接長比多開不擠', () => {
    const long = am(of(['express', 8, { cars: 12 }], ['full', 8])).r, many = am(of(['express', 10], ['full', 10])).r;
    expect(long.fleet).toBeLessThanOrEqual(many.fleet); expect(long.peak!.value).toBeLessThan(many.peak!.value);
  });
  it('傍晚：用一樣多的車廂，短的車開得密，等車比較短', () => {
    const many = at(of(['express', 9], ['full', 6]), 'pm'), long = at(of(['express', 6, { cars: 12 }], ['full', 6]), 'pm');
    expect(Math.abs(many.fleet - long.fleet)).toBeLessThanOrEqual(12); expect(many.farMin!).toBeLessThan(long.farMin!);
  });
});

describe('目標的難度', () => {
  it('開局只做一個動作，最多達成一級；特急全程接長到 12 節，車廂不夠', () => {
    const s0 = K.level.start, set = (id: string, over: Partial<Service>): Plan => ({ ...s0, services: s0.services.map((s) => (s.id === id ? { ...s, ...over } : s)) });
    const tries = s0.services.flatMap((s) => [...K.line.cars!.sizes.map((cars) => set(s.id, { cars })), ...coupleSpots(K.line, s).flatMap((i) => (['to', 'from'] as const).map((side) => set(s.id, { couple: { at: i, cars: 4, side } }))), ...[4, 5, 6, 8, 10, 12, 15].map((n) => set(s.id, { departs: perHour(n) }))]);
    const got = [...tries, ...(Object.keys(K.templates) as Template[]).map((t) => withService(K, s0, t).plan)].map((p) => judge(K.line, K.level, p, evaluatePeriod(K, p, 'am')).achieved);
    expect(Math.max(...got)).toBe(1);
    const p = set('express', { cars: 12 }); expect(judge(K.line, K.level, p, evaluatePeriod(K, p, 'am')).blocked).toBe('fleet');
  }, 60000);
});

describe('讓路與時刻', () => {
  it('指定讓路站後，普通只在那幾站等快車', () => {
    const p = of(['express', 6], ['full', 4, { yields: [KAWASAKI, SHIMMACHI, 31] }]), k = p.services.findIndex((s) => s.id === 'full'), r = at(p);
    // 停得比平常久 60 秒以上，就是在等快車
    const usual = (i: number) => dwellAt(p.services[k], i, P), waits = new Set(r.trains.filter((t) => t.service === k).flatMap((t) => t.run.slice(1, -1).filter((c) => c.dep - c.arr > usual(c.i) + 60).map((c) => c.i)));
    expect(waits.size).toBeGreaterThan(0); expect([...waits].filter((i) => K.level.start.hardware.passing.includes(i) && ![KAWASAKI, SHIMMACHI, 31].includes(i))).toEqual([]);
  });
  it('排得太密時照實說撞線，每一班仍然開完全程', () => {
    const p = of(['express', 3], ['express-k', 10], ['express-a', 7, { cars: 4 }], ['full', 15]), r = at(p);
    for (const t of r.trains) { const s = p.services[t.service]; expect(t.run.length).toBe(s.to - s.from + 1); }
    expect(r.conflicts.length).toBeGreaterThan(0);
  });
});

describe('京急的事件', () => {
  const plans = [K.level.start, ...KK_MAIN.slice(1, 3).flat().map((w) => make(K, w))];
  it('河邊煙火：預備車是 6 節的普通，停得進六郷土手', () => {
    expect(K.line.cars!.spare).toBeLessThanOrEqual(K.line.cars!.platforms[K.events[0].place]);
    const e = K.events.find((v) => v.id === 'fireworks')!, t = eventPeriod(e);
    for (const p of [plans[0], plans[1]]) {
      const pl = eventPlan(p, e), b0 = prepare(K.lineAt(e.hour), e, pl, evaluate(K.lineOf(t), K.levelOf(t), pl, P), K.level.fleet), b = { ...b0, event: timed(b0) };
      expect(b.reserve).toBeLessThanOrEqual(Math.floor(K.level.fleet / K.line.cars!.spare)); expect(Object.keys(park(b)).length).toBeGreaterThan(0);
      expect(simulate(b, []).fail).not.toBeNull(); expect(simulate(b, suggest(b).xs).fail).toBeNull();
    }
  }, 60000);
  it('品川側不通：不派車會失敗，每份班表都有解', () => {
    const e = K.emergency!, t = eventPeriod(e);
    for (const p of plans) {
      const c = prepareCut(K, e, p, evaluatePeriod(K, p, t, evaluatePeriod(K, p, 'am')));
      expect(c.base, String(c.halt)).toBeTruthy(); const b = { ...c.base!, event: timed(c.base!) };
      expect(simulate(b, []).fail).not.toBeNull(); expect(simulate(b, suggest(b).xs).fail).toBeNull();
    }
  }, 60000);
});

describe('存檔', () => {
  const progress = { best: 1, records: {}, extra: [], told: [], temps: {}, plan: part }, tryPlan = (over: Record<string, unknown>) => readLine(K, { ...progress, plan: { ...part, services: part.services.map((s) => (s.couple ? { ...s, ...over } : s)) } });
  it('長度、加掛與讓路站讀得回來，壞資料不收', () => {
    const good = tryPlan({ cars: 8, yields: [7, 10] });
    expect(good).not.toBeNull(); expect(JSON.stringify(good)).toContain('"couple"'); expect(JSON.stringify(good)).toContain('"yields":[7,10]');
    for (const bad of [{ cars: 7 }, { cars: '8' }, { couple: { at: 5, cars: 4, side: 'to' } }, { couple: { at: 21, cars: 6, side: 'to' } }, { couple: { at: 21, cars: 4, side: 'x' } }, { yields: [99] }]) expect(tryPlan(bad), JSON.stringify(bad)).toBeNull();
  });
});
