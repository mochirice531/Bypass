import { describe, expect, it } from 'vitest';
import type { Plan } from '../src/core/types.ts';
import { Live, makeFlow } from '../src/core/live.ts';
import { trackPoses, TRACK, type Pose } from '../src/core/pose.ts';
import { tamsuiXinyi as line } from '../src/data/tamsuiXinyi.ts';
import { gear, n, plan, run, svc } from './helpers.ts';

const STEP = 48, px = (p: Pose) => [p.x * STEP + p.dx, p.lane * TRACK.main] as const;
const start = (p: Plan) => { const { r } = run(p), v = new Live(n); v.settle(makeFlow(line, { ...p, services: p.services.map((s, k) => ({ ...s, dwell: r.dwell[k] })) }, r)); return v; };
/** 每秒前進一次，跑完一小時 */
const hour = (v: Live, see: (now: Pose[], before: Pose[]) => void) => { let before = trackPoses(v, STEP); for (let k = 0; k < 3600; k++) { v.advance(1); const now = trackPoses(v, STEP); see(now, before); before = now; } };

describe('列車行駛與掉頭畫面', () => {
  const base = plan([svc('short', { perHour: 4 }), svc('full', { perHour: 8 })]);
  it('列車連續移動不瞬移，也不會和別的車重疊', () => {
    hour(start(base), (now, before) => {
      const seen = now.filter((p) => p.alpha > 0.9);
      for (const p of seen) expect(Math.min(...before.filter((b) => b.id === p.id).map((b) => Math.hypot(px(b)[0] - px(p)[0], px(b)[1] - px(p)[1])))).toBeLessThan(6);
      seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => expect(Math.abs(px(a)[0] - px(b)[0]) < 20 && Math.abs(px(a)[1] - px(b)[1]) < 8).toBe(false)));
    });
  });
  it('區間車開進袋狀軌，在裡面轉向，再由對向正線開出', () => {
    const v = start(base);
    let turned = 0, out = 0;
    hour(v, (now) => {
      for (const t of now) {
        if (t.id === 'short' && t.spin > 0.05 && t.spin < 0.95) { turned++; expect(t.lane).toBeCloseTo(0, 5); expect([3.5, 21.5]).toContain(t.x); }
        if (t.id === 'short' && t.spin === 1 && t.lane * t.dir < -0.99) out++;
      }
    });
    expect(turned).toBeGreaterThan(0);
    expect(out).toBeGreaterThan(0);
    expect(v.cars.filter((c) => c.ride.service.id === 'short').every((c) => !c.from.fresh)).toBe(true);
  });
  it('在待避線掉頭時停在待避線上，機廠掉頭時開進機廠', () => {
    const loop = gear(plan([svc('short', { perHour: 4, to: 15 })], [15]), { 14: '/' }), depot = plan([svc('short', { perHour: 4, to: 22 })]);
    let aside = 0, inside = 0;
    hour(start(loop), (now) => now.forEach((p) => { if (p.x === 15 && p.spin > 0 && p.lane < -1.5) aside++; }));
    hour(start(depot), (now) => now.forEach((p) => { if (p.x === 22 && p.lane > 2.5) inside++; }));
    expect(aside).toBeGreaterThan(0);
    expect(inside).toBeGreaterThan(0);
  });
  it('換班表後，掉頭中的列車仍會接續或離開，不會越積越多', () => {
    const v = start(plan([svc('full', { perHour: 8 })]));
    const { r } = run(base);
    v.change(makeFlow(line, base, r));
    hour(v, () => expect(v.turning.length).toBeLessThan(12));
  });
});
