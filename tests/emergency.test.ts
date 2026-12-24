import { describe, expect, it } from 'vitest';
import { trackPoses } from '../src/core/pose.ts';
import { SurgeScene } from '../src/core/scene.ts';
import { checkTrains } from '../src/core/schedule.ts';
import { callOf, fit, most, openAt, HURRY, park, prepare, simulate, TIGHT, type Dispatch, type SurgeBase } from '../src/core/surge.ts';
import type { Plan } from '../src/core/types.ts';
import { EMERGENCY as e } from '../src/data/events.ts';
import { line, lineAt } from '../src/data/day.ts';
import { level } from '../src/data/level.ts';
import { at, mix } from './day.ts';
import { gear } from './helpers.ts';

const k = e.block!, first = openAt(e, 0);
const M = { many: true };
const PLANS: [string, Plan][] = ([[8, 2, 2, [16]], [6, 3, 3, [16]], [6, 5, 2, [13, 17]], [8, 2, 2, [19], M], [6, 2, 4, [16, 19], M], [10, 0, 2, [14], M]] as Parameters<typeof mix>[]).map((x) => [`${x.slice(0, 3).join('/')} [${x[3]}]`, mix(...x)]);
const base = (p: Plan) => prepare(lineAt(e.hour), e, p, at(p, 'am').r, level.fleet);
/** 停在台北車站前方袋狀軌的一組，在 t 秒開出 */
const send = (b: SurgeBase, at: number, t: number): Dispatch | null => { const x = fit(b, park(b, { [`s${at}`]: 1 }), [], { yard: `s${at}`, from: e.place, dir: -1, as: 'full' }, t, first); return x && Math.abs(x.t - t) <= 60 ? x : null; };

describe('緊急事件：民權西路列車故障', () => {
  for (const [name, p] of PLANS) {
    it(`${name}：故障時沒有車開過去，只會晚點不會提早，也不會互相撞上`, () => {
      const b = base(p), old = at(p, 'am').r.trains;
      b.trains.forEach((t, j) => {
        const c = t.dir === k.dir && t.run.at(-1)!.i !== k.i ? t.run.find((q) => q.i === k.i) : undefined, at = c && ((c.dep % 3600) + 3600) % 3600;
        if (at !== undefined) expect(at >= k.from && at < k.to - 1).toBe(false);
        t.run.forEach((q, r) => expect(q.arr).toBeGreaterThanOrEqual(old[j].run[r].arr - 1e-6));
      });
      expect(b.trains.some((t, j) => t.run.at(-1)!.arr > old[j].run.at(-1)!.arr + 60)).toBe(true);
      expect(checkTrains(line, { ...p, services: b.services }, b.trains, { ...TIGHT, ...HURRY[1], headway: 45 }).filter((c) => c.kind !== 'platform')).toEqual([]);
    }, 20000);

    it(`${name}：不派車會失敗，一發生就派也會失敗；蓋好袋狀軌再等一會，一組就夠`, () => {
      expect(simulate(base(p), []).fail?.kind).toBe('platform');
      // 班表可能把袋狀軌拿來等超車，那裡就不能停預備車，要再蓋一處
      const built = [[10], [10, 11]].map((l) => base(gear(p, Object.fromEntries(l.map((i) => [i, 'siding']))))), b = built.find((x) => !x.yards.find((y) => y.id === 's10')!.busy)!, spot = 10;
      expect(b).toBeDefined();
      const early = send(b, spot, first + 60);
      if (early) expect(simulate(b, [early]).fail).not.toBeNull();
      const good = Array.from({ length: 16 }, (_, m) => send(b, spot, first + m * 60)).filter((x) => x && !simulate(b, [x]).fail);
      expect(good.length).toBeGreaterThanOrEqual(3); // 至少有三分鐘的空檔
      expect(simulate(b, [good[0]!]).grade).toBe(3);
    }, 20000);
  }

  it('故障前不能派車；只有機廠的預備車時趕不到；最多派三組', () => {
    const b = base(PLANS[0][1]), x = fit(b, park(b), [], { yard: 'd22', from: e.place, dir: -1 }, first, first, false, 100);
    expect(first).toBeGreaterThan(k.from);
    expect(!x || callOf(b, x).arr > k.to).toBe(true);
    expect(most(b)).toBeLessThanOrEqual(3);
  });

  it('畫面上列車不會憑空消失，側線不會同時停兩列', () => {
    const p = gear(PLANS[1][1], { 10: 'siding' }), b = base(p), x = send(b, 10, 17 * 60)!, s = new SurgeScene(b, simulate(b, [x]), park(b, { s10: 1 }), [x]);
    let two = 0, gone = 0, before: number[] = [];
    for (let t = 0; t < e.end - 1; t++) {
      s.advance(1);
      const now = trackPoses(s, 48), inside = now.filter((q) => p.hardware.points[Math.floor(q.x)] === 'siding' && q.alpha > 0.15 && Math.abs(q.lane) < 0.35 && Math.abs((q.x % 1) - 0.5) < 0.35).map((q) => q.x);
      if (new Set(inside.map(Math.floor)).size < inside.length) two++;
      for (const q of before) if (!now.some((v) => v.alpha > 0.3 && Math.abs(v.x - q) < 0.2)) gone++;
      before = inside;
    }
    expect({ two, gone }).toEqual({ two: 0, gone: 0 });
  }, 30000);
});
