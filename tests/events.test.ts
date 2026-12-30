import { beforeAll, describe, expect, it } from 'vitest';
import { eventPeriod, eventPlan } from '../src/core/day.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { PARAMS } from '../src/core/params.ts';
import { BOARD, fit, park, people, places, prepare, remaining, simulate, suggest, timed, usual, type Dispatch, type SurgeBase } from '../src/core/surge.ts';
import type { Plan } from '../src/core/types.ts';
import type { LineDef } from '../src/data/line.ts';
import type { SurgeEvent } from '../src/data/events.ts';
import { evaluatePeriod } from '../src/core/day.ts';
import { prepareCut } from '../src/core/cut.ts';
import { LINES, ORDER } from '../src/data/lines/index.ts';
import { runText } from '../src/ui/runText.ts';
import { make, WAYS } from './ways.ts';

/** 事件發生在哪個時段，就用那個時段的班表 */
const surge = (def: LineDef, e: SurgeEvent, p: Plan): SurgeBase => {
  if (e.cut) { const { base, halt } = prepareCut(def, e, p, evaluatePeriod(def, p, eventPeriod(e), evaluatePeriod(def, p, 'am'))); expect(halt).toBeNull(); return base!; }
  const t = eventPeriod(e), plan = eventPlan(p, e), line = def.lineOf(t), r = evaluate(line, def.levelOf(t), plan, line.params ?? PARAMS);
  const b = prepare(def.lineAt(e.hour), e, plan, r, def.level.fleet);
  return { ...b, event: timed(b) };
};

// 淡水信義線的事件另外有更仔細的測試（surge.*.test.ts）
// 半路接上支線的路線（京急）有兩份：接上以前配只有本線的班表，接上以後配有支線的班表，和遊戲裡一樣。from 是那一份從第幾級的解法開始用
const cases = Object.values(ORDER).flat().filter((x) => x !== 'R').flatMap((id) => {
  const def = LINES[id], ways = WAYS[id]!, joined = def?.level.goals.findIndex((g) => g.joined) ?? -1;
  if (!def) return [];
  return def.early ? [{ def: def.early, ways: ways.slice(0, joined), from: 1, tag: '（接上支線前）' }, { def, ways, from: joined, tag: '' }] : [{ def, ways, from: 1, tag: '' }];
});
for (const { def, ways, from, tag } of cases) for (const event of def.surges ?? []) {
  describe(`${def.line.name}：${event.name}${tag}`, () => {
    /** 開局、第 2 級（或剛接上支線那一級）的每一種、最後一級的班表 */
    const plans = [def.level.start.services.length ? def.level.start : make(def, ways[0][1]), ...ways[from].map((w) => make(def, w)), make(def, ways.at(-1)![0])];
    let bases: SurgeBase[], tips: ReturnType<typeof suggest>[], late: SurgeBase[];
    beforeAll(() => { bases = plans.map((p) => surge(def, event, p)); tips = bases.map((b) => suggest(b)); late = ways.slice(from + 1).flat().map((w) => surge(def, event, make(def, w))); }, 60000);

    it('人潮全部發生在事件時間內，車站與時段都在路線上', () => {
      expect(people(event)).toBeGreaterThan(1000);
      for (const i of places(event)) expect(i).toBeLessThan(def.line.stations.length);
    });
    it('不派車會失敗，而且派得出預備車', () => [...bases, ...late].forEach((b, k) => { expect(b.reserve).toBeGreaterThanOrEqual(2); expect(simulate(b, []).fail, `第 ${k} 份`).not.toBeNull(); }));
    it('每份班表都找得到載得完的派法，多半能拿 2 顆星以上', () => {
      const grades = bases.map((b, k) => { const o = simulate(b, tips[k].xs); return o.fail ? 0 : o.grade; });
      expect(Math.min(...grades), String(grades)).toBeGreaterThanOrEqual(1);
      expect(grades.filter((g) => g >= 2).length, String(grades)).toBeGreaterThanOrEqual(3);
    });
    it('不用想的派法很難拿到 3 顆星：只派一組到最高點，或一開場連按派車', () => {
      let one = 0, rush = 0;
      const all = [...bases, ...late], top = event.waves.reduce((a, w) => (w.people > a.people ? w : a));
      for (const b of all) {
        const p = park(b), win = (xs: Dispatch[]) => { if (!xs.length) return false; const o = simulate(b, xs); return !o.fail && o.grade === 3; };
        const y = b.yards.find((q) => remaining(p, [], q.id) > 0)!;
        if ([-2, 0, 2].some((d) => { const x = fit(b, p, [], usual(b, y.id), Math.max(BOARD, top.peak + d * 60), BOARD, true); return x && win([x]); })) one++;
        if ([1, 2, 3].some((n) => { const xs: Dispatch[] = []; for (let i = 0; i < n; i++) { const q = b.yards.find((v) => remaining(p, xs, v.id) > 0), x = q ? fit(b, p, xs, usual(b, q.id), BOARD, BOARD) : null; if (x) xs.push(x); } return win(xs); })) rush++;
      }
      expect([one, rush].map((v) => v / all.length <= 0.34), `一組 ${one}、連按 ${rush}，共 ${all.length} 份`).toEqual([true, true]);
    });
    it('差一分鐘多半仍載得完', () => {
      let ok = 0, all = 0;
      bases.forEach((b, n) => tips[n].xs.forEach((x, k) => { for (const d of [-60, 60]) { const rest = tips[n].xs.filter((_, i) => i !== k), y = fit(b, tips[n].parking, rest, x, Math.max(BOARD, x.t + d), BOARD, true); if (!y) continue; all++; if (!simulate(b, [...rest, y]).fail) ok++; } }));
      expect(ok / all, `${ok}/${all}`).toBeGreaterThanOrEqual(0.6);
    });
    it('開始前到結束後，每一刻都有一句話可以說', () => {
      const b = bases[0], xs = tips[0].xs;
      for (const list of [[], xs]) for (const phase of ['plan', 'run'] as const) for (let t = 0; t <= b.event.end; t += 300) {
        const { text } = runText({ base: b, out: simulate(b, list), xs: list, note: null, phase, warned: false }, t);
        expect(text.length).toBeGreaterThan(5); expect(text).not.toMatch(/undefined|NaN/);
        if (phase === 'plan') break;
      }
    });
    it('照預設停放、固定間隔亂派，很難拿到 3 顆星', () => {
      let lucky = 0, all = 0;
      for (const b of bases) {
        const p = park(b);
        for (let n = 1; n <= Math.min(6, b.reserve); n++) for (const gap of [0, 5, 10]) {
          const xs: Dispatch[] = [];
          for (let i = 0; i < n; i++) { const y = b.yards.find((q) => remaining(p, xs, q.id) > 0), t = (i * gap + 1) * 60, x = y ? fit(b, p, xs, usual(b, y.id), t, t) : null; if (x) xs.push(x); }
          all++; const o = simulate(b, xs); if (!o.fail && o.grade === 3) lucky++;
        }
      }
      expect(lucky / all, `${lucky}/${all}`).toBeLessThan(0.2);
    });
  });
}
