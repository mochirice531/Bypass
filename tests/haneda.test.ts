import { describe, expect, it } from 'vitest';
import { overlong } from '../src/core/cars.ts';
import { evaluatePeriod } from '../src/core/day.ts';
import { withStops } from '../src/core/edit.ts';
import { judge } from '../src/core/goals.ts';
import { flips } from '../src/core/route.ts';
import type { Plan } from '../src/core/types.ts';
import { LINES } from '../src/data/lines/index.ts';
import { HA, HA_WAYS } from './airportLine.ts';
import { make, type Way } from './ways.ts';

const H = HA, D = LINES.DS!, KAMATA = 6, YOKOHAMA = 14, of = (...run: Way['run']) => make(H, { run });
const am = (p: Plan) => { const r = evaluatePeriod(H, p, 'am'); return { r, v: judge(H.line, H.level, p, r) }; };

describe('在京急蒲田換方向', () => {
  it('只有從空港線開進横浜那一側的車要換方向', () => {
    const t = H.templates, yes = Object.entries(t).filter(([, s]) => flips(H.line, s)).map(([k]) => k);
    expect(yes).toEqual(['express-y']);
    for (const d of Object.values(LINES)) expect(d!.line.flip, d!.id).toBeUndefined();
  });
  it('換方向的車在那一站多停兩分鐘以上，去品川的車不用', () => {
    const p = of(['full', 6], ['express-y', 4]), { r } = am(p), stay = (id: string) => r.trains.filter((x) => p.services[x.service].id === id).map((x) => { const c = x.run.find((q) => q.i === KAMATA)!; return c.dep - c.arr; });
    expect(Math.min(...stay('express-y'))).toBeGreaterThanOrEqual(H.line.flip!.time); expect(Math.min(...stay('full'))).toBeLessThan(H.line.flip!.time);
  });
  it('往横浜的車不停京急蒲田就不能開，並說明原因', () => {
    const p = of(['full', 6], ['express-y', 4]), bad: Plan = { ...p, services: p.services.map((s) => (s.id === 'express-y' ? withStops(s, [0, 1, 2, 3, 4, 5, 10, 11, 12, 13, YOKOHAMA], H.line) : s)) }, { v } = am(bad);
    expect(v.blocked).toBe('stops'); expect(v.message).toContain('掉頭');
  });
  it('直通與在蒲田換車，兩種都做得完早上的全部目標', () => {
    const last = HA_WAYS[H.level.goals.length - 1], direct = last.filter((w) => w.run.some(([t]) => t === 'express-y')), change = last.filter((w) => !w.run.some(([t]) => t === 'express-y'));
    expect(direct.length).toBeGreaterThanOrEqual(2); expect(change.length).toBeGreaterThanOrEqual(2);
    for (const w of [...direct, ...change]) expect(am(make(H, w)).v.achieved, JSON.stringify(w.run)).toBe(H.level.goals.length);
  }, 30000);
  it('同樣的班次，直通要用比較多車廂，換車時品川來的車比較擠', () => {
    const a = am(of(['full', 6], ['express-y', 5])).r, b = am(of(['full', 6], ['express-m', 5])).r;
    expect(a.fleet).toBeGreaterThan(b.fleet); expect(a.peak!.value).toBeLessThan(b.peak!.value);
  });
});

describe('大師線的短月台', () => {
  it('開 6 節就停不下，每一站都是', () => {
    const p = make(D, { run: [['full', 8, { cars: 6 }]] });
    expect(overlong(D.line, p)).toHaveLength(D.line.stations.length); expect(judge(D.line, D.level, p, evaluatePeriod(D, p, 'am')).blocked).toBe('stops');
  });
  it('一條支線的月台長度，不影響開往另一條支線的車', () => {
    const line = { ...H.line, cars: { ...H.line.cars!, platforms: H.line.stations.map((_, i) => (i > KAMATA && i < 10 ? 4 : 8)) } };
    expect(overlong(line, of(['express-y', 4]))).toEqual([]); expect(overlong(line, of(['full', 4])).length).toBe(3);
  });
});
