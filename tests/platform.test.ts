import { describe, expect, it } from 'vitest';
import { EVENTS } from '../src/data/events.ts';
import { aboard, alighted, hasOuter, placed, visits } from '../src/core/platform.ts';
import { SurgeScene } from '../src/core/scene.ts';
import { park, places, prepare, remaining, simulate, soonest, usual, type Dispatch } from '../src/core/surge.ts';
import { level } from '../src/data/level.ts';
import { tamsuiXinyi as line } from '../src/data/tamsuiXinyi.ts';
import type { Dir } from '../src/core/types.ts';
import { plan, run, svc } from './helpers.ts';

/** 圓山有待避線，煙火與跨年的散場站沒有 */
const p = plan([svc('short', { perHour: 5 }), svc('full'), svc('express')], [13, 16]), { r } = run(p);
const scenes = EVENTS.map((e) => {
  const b = prepare(line, e, p, r, level.fleet), k = park(b), xs: Dispatch[] = [];
  for (let n = 0; n < b.reserve; n++) for (const y of b.yards) { if (remaining(k, xs, y.id) <= 0) continue; const x = soonest(b, k, xs, usual(b, y.id), 60 + n * 600); if (x) { xs.push(x); break; } }
  const o = simulate(b, xs);
  return { b, o, s: new SurgeScene(b, o, k, xs) };
});
const each = (f: (x: (typeof scenes)[number] & { i: number; d: Dir; l: ReturnType<typeof visits> }) => void) => { for (const x of scenes) for (const i of places(x.b.event)) for (const d of [1, -1] as Dir[]) f({ ...x, i, d, l: visits(x.b, x.s.trips, i, d) }); };

describe('月台畫面', () => {
  it('同一股軌道同時只停一班車，沒有外側軌道的站不會用到外側', () => each(({ b, i, l }) => {
    for (const lane of [false, true]) { const v = l.filter((x) => x.outer === lane && x.stops); v.forEach((x, k) => { expect(x.dep).toBeGreaterThanOrEqual(x.arr); if (k) expect(x.arr).toBeGreaterThanOrEqual(v[k - 1].dep); }); }
    if (!hasOuter(b, i)) expect(l.some((x) => x.outer)).toBe(false);
  }));
  it('列車不會重疊，停車的時候一定停在定位', () => each(({ b, l }) => {
    const span = 1290, room = 1100;
    for (let t = 0; t < b.event.end; t += 4) {
      const now = placed(l, t, span, room);
      for (const lane of [false, true]) { const at = now.filter((x) => x.v.outer === lane).map((x) => x.at); at.forEach((v, k) => { if (k) expect(at[k - 1] - v).toBeGreaterThanOrEqual(room - 1e-6); }); }
      for (const { v, at } of now) if (v.stops && t >= v.arr && t <= v.dep) expect(Math.abs(at)).toBeLessThan(1);
    }
  }));
  it('車上的人數從進站連續變到離站，不會是負數', () => each(({ l }) => {
    for (const v of l) {
      expect(aboard(v, v.arr)).toBeCloseTo(v.before); expect(aboard(v, v.dep)).toBeCloseTo(v.after); expect(alighted(v, v.dep)).toBeCloseTo(v.off);
      for (let f = 0; f <= 1; f += 0.1) expect(aboard(v, v.arr + (v.dep - v.arr) * f)).toBeGreaterThanOrEqual(-1e-6);
    }
  }));
  it('上車的總人數等於離開月台的人數', () => {
    const { b, o, s } = scenes[0], i = b.event.place, l = visits(b, s.trips, i, -1), v = l.find((x) => x.stops && x.arr > 1000 && x.after > 500)!;
    expect(v.after - (v.before - v.off)).toBeCloseTo(o.trips.find((t) => t.dir < 0 && Math.abs(t.train.run[0].dep + t.offset - v.dep) < 1)!.on[i]);
  });
});
