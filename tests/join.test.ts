import { describe, expect, it } from 'vitest';
import { crowdOf, evaluatePeriod, planAt } from '../src/core/day.ts';
import { checks } from '../src/core/check.ts';
import { judge } from '../src/core/goals.ts';
import { joinAt, joinPlan, reaches } from '../src/core/join.ts';
import { spentOn } from '../src/core/trust.ts';
import type { Plan } from '../src/core/types.ts';
import { LINES } from '../src/data/lines/index.ts';
import { openTask } from '../src/data/taskFile.ts';
import { TASKS } from '../src/data/tasks.ts';
import { defOf, parse, type CitySave } from '../src/ui/save.ts';
import { KK_MAIN, make, type Run } from './ways.ts';

const K = LINES.KK!, E = K.early!, AT = joinAt(K)!, END = K.line.stations.length - 1, FORK = K.line.parent!.findIndex((p, i) => i > 0 && p !== i - 1);
const am = (def: typeof K, p: Plan) => { const r = evaluatePeriod(def, p, 'am'); return { r, v: judge(def.lineOf('am'), def.level, planAt(p, 'am'), r) }; };

describe('空港線接進京急本線', () => {
  it('兩份路線的站號、起始設施與目標相通，前兩級只排本線', () => {
    expect(AT).toBe(2); expect(E.course.goals).toEqual(K.course.goals); expect(E.line.stations.map((s) => s.name)).toEqual(K.line.stations.slice(0, FORK).map((s) => s.name));
    expect(E.line.parent).toBeUndefined(); expect(K.level.start.hardware.passing).toEqual(E.level.start.hardware.passing);
  });
  it('本線再怎麼排，也停在接支線的前一級', () => { for (const w of KK_MAIN.at(-1)!) expect(am(E, make(E, w)).v).toMatchObject({ achieved: AT, blocked: null }); });
  it('接進來時班表照舊，只多一種開往機場的車；再接一次不變，額度也不變', () => {
    for (const w of KK_MAIN[1]) {
      const p = make(E, w), q = joinPlan(K, p);
      expect(q.services.slice(0, p.services.length)).toEqual(p.services); expect(q.services.at(-1)).toMatchObject({ id: 'express-h', to: END }); expect(q.services).toHaveLength(p.services.length + 1);
      expect(checks(K).plan(q)).toBe(true); expect(reaches(K, q)).toBe(true); expect(joinPlan(K, q)).toBe(q); expect(spentOn(K.line, K.level.start.hardware, q.hardware)).toBe(spentOn(E.line, E.level.start.hardware, p.hardware));
      expect(['fleet', 'conflict', null]).toContain(am(K, q).v.blocked);
    }
  });
  it('只能先開到京急蒲田的エアポート快特，改成開到機場；車種滿了就不加', () => {
    const p = make(E, { run: [['express', 6], ['express-a', 3], ['full', 6]] }), q = joinPlan(K, p);
    expect(q.services.map((s) => [s.id, s.to])).toEqual([['express', 36], ['express-a', END], ['full', 36]]);
    const five = make(E, { run: [['express', 2], ['full', 4], ['short', 2], ['express-k', 2], ['express-r', 2]] }); expect(joinPlan(K, five).services).toHaveLength(5);
  });
  it('直達機場的車佔用本線的軌道，只在空港線來回的車不佔', () => {
    const main: Run[] = [['express-k', 8, { cars: 12 }], ['full', 8]], hit = (...air: Run[]) => am(K, make(K, { run: [...main, ...air] })).r.conflicts.filter((c) => c.at < 10).length;
    expect(hit(['express-s', 12])).toBe(0); expect(hit(['express-h', 12])).toBeGreaterThan(0);
  });
  it('早上的空港線看去機場的方向，本線看去品川的方向', () => {
    const { r } = am(K, K.level.start), out = (a: typeof r.up, on: (s: number) => boolean) => ({ ...a, crowd: a.crowd.map((c) => c.map((v, s) => (on(s) ? v : 0))) }), most = (a: typeof r.up, on: (s: number) => boolean) => crowdOf({ up: out(a, on), down: out(a, on) });
    const air = (s: number) => s >= FORK - 1, main = (s: number) => s < FORK - 1;
    expect(most(r.down, air)).toBeGreaterThan(most(r.up, air)); expect(most(r.up, main)).toBeGreaterThan(most(r.down, main)); expect(Math.round(r.peak!.value)).toBe(Math.round(Math.max(most(r.down, air), most(r.up, main))));
  });
});

describe('0.34 以前的京急進度', () => {
  const p0 = { plan: make(E, KK_MAIN[1][0]), best: 0, lean: null, fewest: null, extra: [], duo: false, records: {}, temps: {}, told: [], guide: false, all: false };
  const read = (lines: Record<string, unknown>, last = 'KK') => parse(JSON.stringify({ v: 3, city: 'keikyu', last, lines, joint: { 'sunrise-city': { grade: 2, used: 5 } }, links: {}, seen: [] }))!, star = { grade: 3, used: 1 }, on = (s: CitySave) => defOf('KK', s);
  it('本線還在前兩級：班表與目標照舊，還沒接上', () => { const s = read({ KK: { ...p0, best: 2 } }); expect(s.lines.KK).toMatchObject({ best: 2, plan: p0.plan }); expect(s.lines.KK!.open).toBeUndefined(); expect(on(s)).toBe(E); expect(s.lines.KK!.news).toBeUndefined(); });
  it('本線做到後面：已經接上，級數往後順一級，換成新的起始班表，星星留著', () => {
    for (const [was, now] of [[3, 4], [5, 6]]) { const s = read({ KK: { ...p0, best: was, extra: ['far'], records: { fireworks: star } } }), k = s.lines.KK!; expect(k).toMatchObject({ best: now, open: true, news: 'merged', extra: ['far'], records: { fireworks: star } }); expect(k.plan).toEqual(K.level.start); expect(on(s)).toBe(K); expect(s.joint['sunrise-city'].grade).toBe(2); }
  });
  it('空港線的星星併進來，上次玩空港線就改成本線', () => {
    const air = { ...p0, best: 5, records: { 'late-flights': star }, plan: { services: [], hardware: {} } }, s = read({ HA: air }, 'HA');
    expect(s.last).toBe('KK'); expect(s.lines).not.toHaveProperty('HA'); expect(s.lines.KK).toMatchObject({ best: 2, news: 'merged', records: { 'late-flights': star } }); expect(on(s)).toBe(E);
    expect(read({ KK: { ...p0, best: 5, records: { fireworks: star } }, HA: air }).lines.KK).toMatchObject({ best: 6, open: true, records: { fireworks: star, 'late-flights': star } });
  });
  it('轉換過的進度存起來再讀，內容不變', () => { const s = read({ KK: { ...p0, best: 4 } }); expect(parse(JSON.stringify(s))).toEqual(s); });
  it('官方題目只有本線；標明接上的題目用完整的路線', () => {
    const t = TASKS.find((x) => x.line === 'KK')!, a = openTask(JSON.parse(JSON.stringify(t))), b = openTask({ ...JSON.parse(JSON.stringify(t)), joined: true, start: K.level.start, answer: undefined });
    if ('error' in a || 'error' in b) throw new Error(JSON.stringify([a, b])); expect(a.def).toBe(E); expect(a.task.joined).toBeUndefined(); expect(b.def).toBe(K); expect(b.task.joined).toBe(true);
  });
});
