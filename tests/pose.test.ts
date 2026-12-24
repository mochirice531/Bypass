import { packed as line } from './packed.ts';
import { describe, expect, it } from 'vitest';
import type { Plan } from '../src/core/types.ts';
import { Live, makeFlow } from '../src/core/live.ts';
import { trackPoses, TRACK, type Pose } from '../src/core/pose.ts';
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
  it('在多月台掉頭時停在外側軌道上，機廠掉頭時開進機廠', () => {
    const p0 = plan([svc('short', { perHour: 4, to: 15 })], [15]), loop = gear({ ...p0, hardware: { ...p0.hardware, platform: [15] } }, { 14: '/' }), depot = plan([svc('short', { perHour: 4, to: 22 })]);
    let aside = 0, inside = 0;
    hour(start(loop), (now) => now.forEach((p) => { if (p.x === 15 && p.spin > 0 && p.lane < -1.5) aside++; }));
    hour(start(depot), (now) => now.forEach((p) => { if (p.x === 22 && p.lane > 2.5) inside++; }));
    expect(aside).toBeGreaterThan(0);
    expect(inside).toBeGreaterThan(0);
  });
  it('多月台加交叉橫渡線：掉頭的車經橫渡線換到對向，不瞬移', () => {
    const p0 = plan([svc('short', { to: 19 }), svc('full'), svc('express')], [16, 19]), p = gear({ ...p0, hardware: { ...p0.hardware, platform: [19] } }, { 18: 'x' });
    let turned = 0;
    expect(run(p).r).toMatchObject({ noTurn: [], conflicts: [] });
    hour(start(p), (now, before) => {
      for (const q of now.filter((v) => v.id === 'short' && v.alpha > 0.9)) {
        expect(Math.min(...before.map((b) => Math.hypot(px(b)[0] - px(q)[0], px(b)[1] - px(q)[1])))).toBeLessThan(6);
        if (q.x === 19 && q.spin > 0.05 && q.spin < 0.95) { turned++; expect(Math.abs(q.lane)).toBeGreaterThan(1.5); }
      }
    });
    expect(turned).toBeGreaterThan(0);
  }, 30000);
  for (const [name, ends] of [['由南邊來', { to: 22 }], ['由北邊來', { from: 22, to: 27 }]] as const) it(`機廠掉頭（${name}）：沿出入線進出，不瞬移，也不會在月台憑空出現`, () => {
    const p = plan([svc('short', { perHour: 4, ...ends }), svc('full')]);
    let leads = 0;
    expect(run(p).r).toMatchObject({ noTurn: [], conflicts: [] });
    hour(start(p), (now, before) => {
      for (const q of now.filter((v) => v.id === 'short' && v.alpha > 0.9)) {
        expect(Math.min(...before.map((b) => Math.hypot(px(b)[0] - px(q)[0], px(b)[1] - px(q)[1])))).toBeLessThan(6);
        // 不在正線上時，一定在出入線或機廠裡
        if (q.x === 22 && Math.abs(q.lane) < 0.9) { leads++; expect(q.dx).toBeCloseTo(TRACK.depot.x); }
      }
    });
    expect(leads).toBeGreaterThan(0);
  }, 30000);
  it('換班表後，掉頭中的列車仍會接續或離開，不會越積越多', () => {
    const v = start(plan([svc('full', { perHour: 8 })]));
    const { r } = run(base);
    v.change(makeFlow(line, base, r));
    hour(v, () => expect(v.turning.length).toBeLessThan(12));
  });
});
