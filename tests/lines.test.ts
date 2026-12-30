import { describe, expect, it } from 'vitest';
import { crowdOf, evaluatePeriod, planAt } from '../src/core/day.ts';
import { extrasMet, judge, judgeDay, waitOf } from '../src/core/goals.ts';
import { earned, spentOn } from '../src/core/trust.ts';
import type { Plan } from '../src/core/types.ts';
import type { LineDef, LineId } from '../src/data/line.ts';
import { LINES, ORDER } from '../src/data/lines/index.ts';
import { NETWORK } from '../src/data/network.ts';
import { make, WAYS, type Way } from './ways.ts';

/** 一整天：早晚一起判定，日間與夜間也要能開 */
const day = (def: LineDef, p: Plan) => {
  const am = evaluatePeriod(def, p, 'am'), of = (id: 'am' | 'noon' | 'pm' | 'night') => { const r = id === 'am' ? am : evaluatePeriod(def, p, id, am); return { r, v: judge(def.lineOf(id), def.levelOf(id), planAt(p, id), r) }; };
  const a = of('am'), b = of('pm');
  return { am: a, pm: b, v: judgeDay(a.v, b.v, def.level), cost: spentOn(def.line, def.level.start.hardware, p.hardware), rest: [of('noon').v.blocked, of('night').v.blocked] };
};
/** 進階要求的解法 */
const EXTRAS: Partial<Record<LineId, Way[]>> = {
  A: [{ run: [['express', 6], ['full', 6]], hw: { passing: [2, 3, 7, 8, 20] } }, { run: [['express', 6], ['full', 6]], hw: { passing: [2, 4, 7, 8, 20] } }],
  BL: [{ run: [['short', 10, { from: 0, to: 20 }], ['full', 12]], hw: { long: true } }, { run: [['short', 12, { from: 0, to: 20 }], ['full', 10]], hw: { long: true } }, { run: [['full', 20]], hw: { long: true } }],
  G: [{ run: [['short', 3, { to: 7 }], ['full', 12], ['express', 4]], hw: { points: { 7: 'siding' } } }, { run: [['short', 4, { to: 5 }], ['full', 12], ['express', 4]], hw: { points: { 5: 'siding' } } }, { run: [['short', 4, { to: 7 }], ['full', 10], ['express', 5]], hw: { points: { 7: 'siding' } } }],
  KK: [{ run: [['express-k', 12, { cars: 12 }], ['full', 6], ['express-h', 4], ['express-s', 8]], hw: { passing: [2, 4, 7, 10, 13, 16, 18, 20, 21, 25, 28, 31, 34] } }, { run: [['express-k', 12, { cars: 12 }], ['full', 6], ['express-h', 6], ['express-s', 4]], hw: { passing: [4, 5, 7, 10, 13, 16, 18, 20, 21, 23, 28, 31, 34] } }],
  KB: [{ run: [['express', 10], ['express-r', 6], ['short', 8]], hw: { passing: [1, 4, 5, 6, 7, 12] } }, { run: [['express', 10], ['express-q', 6], ['full', 4], ['short', 4]], hw: { passing: [3, 4, 5, 6, 7, 12] } }],
  KT: [{ run: [['express', 8], ['full', 4], ['short', 4], ['express-n', 10]], hw: { passing: [3, 4, 6, 7, 10, 13, 18, 22] } }, { run: [['express', 8], ['full', 4], ['short', 4], ['express-n', 12]], hw: { passing: [3, 4, 6, 7, 10, 13, 18, 22] } }],
  LG: [{ run: [['short', 4], ['full', 8], ['express', 12]], hw: { passing: [3] } }, { run: [['full', 12], ['express', 12]], hw: { passing: [3] } }],
  TZ: [{ run: [['express', 12], ['full', 4], ['short', 4]], hw: { passing: [1, 4, 6, 12, 13] } }, { run: [['express', 12], ['full', 10]], hw: { passing: [1, 4, 6, 12, 13] } }],
  ML: [{ run: [['full', 10], ['express-w', 6, { skip: [11, 12] }], ['express-a', 4, { skip: [11, 12, 14, 16, 17] }], ['express-c', 4, { skip: [11, 12, 14, 16, 17] }]], hw: { platform: [15] } }, { run: [['full', 10, { skip: [11, 12] }], ['express-w', 5, { skip: [14, 16, 17] }], ['express-a', 5, { skip: [11, 12] }], ['express-c', 5, { skip: [11, 12] }]], hw: { platform: [15] } }],
  TB: [{ run: [['full', 10], ['express-r', 6], ['express-b', 6], ['express-g', 6]], hw: { signal: true } }, { run: [['full', 8], ['express-r', 6], ['express-b', 6], ['express-g', 6]], hw: { signal: true } }],
  O: [{ run: [['short', 8, { from: 7, to: 20 }], ['full', 4], ['full', 12, { to: 25 }]], hw: { points: { 6: 'siding' } } }, { run: [['short', 10, { from: 7, to: 25 }], ['full', 12], ['full', 2, { to: 25 }]], hw: { points: { 6: 'siding' } } }],
};
const say = (w: Way) => JSON.stringify(w);

for (const id of Object.values(ORDER).flat()) {
  const def = LINES[id], ways = WAYS[id];
  if (!def) continue;
  /** 有支線要接的路線：開局與前幾級只有本線 */ const first = def.early ?? def, at = (goal: number) => (def.course.goals[goal - 1].joined ? def : first);
  describe(def.line.name, () => {
    it('開局班表能開，但還沒達成任何目標；選擇路線頁寫的擁擠程度是真的', () => {
      if (!def.level.start.services.length) { // 從空白開始的路線
        expect(judge(def.line, def.level, def.level.start, evaluatePeriod(def, def.level.start, 'am'))).toMatchObject({ achieved: 0, blocked: 'stops' });
        expect(def.opening).toBe(0);
        return;
      }
      const d = day(first, first.level.start);
      expect(d.am.v).toMatchObject({ achieved: 0, blocked: null });
      expect(d.rest).toEqual([null, null]); expect(d.pm.v.blocked).toBeNull();
      expect(def.meets ? Math.round(waitOf(def.line, d.am.r) * 10) / 10 : Math.round(d.am.r.peak!.value)).toBe(def.opening);
      if (def !== first) { const j = day(def, def.level.start); expect([j.am.v.blocked, j.pm.v.blocked, ...j.rest], '接進來以後的起始班表').toEqual([null, null, null, null]); }
    }, 30000);
    it('車站的順序與路網圖相同', () => {
      expect(def.line.stations.map((s) => s.name)).toEqual(NETWORK[id].names.slice(0, def.line.stations.length));
    });
    it('主要方向是人比較多的那一邊', () => {
      const check = (def: LineDef, p: Plan) => { const am = evaluatePeriod(def, p, 'am'); for (const t of ['am', 'pm'] as const) { const r = evaluatePeriod(def, p, t, am), /** 環狀線只看環：支線上的人早上一定往環裡走，和環的方向無關。有支線反方向的路線只看主線，支線見 join.test.ts */ on = (a: typeof r.up) => (def.line.ring ? { ...a, crowd: a.crowd.map((c) => c.slice(0, def.line.ring![1])) } : def.line.against ? { ...a, crowd: a.crowd.map((c) => c.filter((_, s) => !def.line.against!.includes(s))) } : a), most = (a: typeof r.up) => crowdOf({ up: on(a), down: on(a) }); expect(most(r.up), t).toBeGreaterThan(most(r.down)); } };
      check(first, first.level.start.services.length ? first.level.start : make(first, { run: [['full', 12]] }));
      if (def !== first) check(def, make(def, ways!.at(-1)![0])); // 剛接上時開往機場的車還太少，看排好以後的
    }, 30000);
    if (!ways) return;
    it.each(ways.map((l, k) => [k + 1, l] as const))('第 %i 級至少三種解法，當時的額度都夠用', (goal, l) => {
      expect(l.length).toBeGreaterThanOrEqual(3);
      for (const w of l) {
        const d = day(at(goal), make(at(goal), w));
        expect(d.v.achieved, `${say(w)} ${d.am.v.message} ${d.pm.v.message} ${Math.round(d.am.r.peak!.value)}% ${d.am.r.fleet}`).toBeGreaterThanOrEqual(goal);
        expect(d.rest, say(w)).toEqual([null, null]);
        expect(d.cost, say(w)).toBeLessThanOrEqual(earned(def.course, goal - 1, [], 0));
      }
    }, 60000);
    const hard = EXTRAS[id];
    if (def.level.extras.length && id !== 'R') it('進階要求做得到，但一般的解法還做不到', () => {
      const met = (w: Way) => { const d = day(def, make(def, w)); return { ids: extrasMet(def.level, d.am.v, d.am.r), ...d }; };
      for (const w of hard!) { const d = met(w); expect(d.ids, `${say(w)} ${Math.round(d.am.r.peak?.value ?? 0)}%`).toEqual(def.level.extras.map((x) => x.id)); expect(d.cost).toBeLessThanOrEqual(earned(def.course, def.course.goals.length, [1], 0)); }
      expect(ways.at(-1)!.filter((w) => met(w).ids.length).length).toBeLessThan(ways.at(-1)!.length);
    }, 60000);
    // 建設額度要有用途：同樣的班次，不蓋設施就開不了
    if (hard && ['LG', 'KB', 'TZ', 'KT', 'A', 'KK'].includes(id)) it('進階要求要蓋設施才做得到，同樣的班次不蓋就撞線', () => {
      for (const { hw: _, ...w } of hard) expect(day(def, make(def, w)).am.v.blocked, say(w)).toBe('conflict');
    }, 60000);
    // 看轉乘時間的路線早晚用同一份時刻，沒有另外的班距要排
    if (!def.meets) it('早尖峰做完後，不改傍晚的班距還差一級', () => {
      for (const { pm: _, ...w } of ways[def.level.goals.length]) expect(day(def, make(def, w)).v, say(w)).toMatchObject({ achieved: def.level.goals.length, at: 'pm' });
    }, 60000);
  });
}
