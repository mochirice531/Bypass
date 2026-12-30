import { describe, expect, it } from 'vitest';
import { eventPeriod, eventPlan, evaluatePeriod } from '../src/core/day.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { gateOf } from '../src/core/gate.ts';
import { paramsOf } from '../src/core/params.ts';
import { BOARD, fit, park, prepare, simulate, timed, tooFar, usual, type SurgeBase } from '../src/core/surge.ts';
import type { Plan } from '../src/core/types.ts';
import { sudden } from '../src/data/events.ts';
import { LINES } from '../src/data/lines/index.ts';
import { busiest, touched } from '../src/ui/shape.ts';
import { runText } from '../src/ui/runText.ts';
import { make, WAYS } from './ways.ts';

const T = LINES.TB!, at = (y: number, r: number, b: number, g: number, signal?: true) => make(T, { run: [['full', y], ['express-r', r], ['express-b', b], ['express-g', g]], ...(signal && { hw: { signal } }) });
/** 刻意讓玩家自己移車的疏運：預設停的地方來不及，但開始前會說明 */
const LEFT_TO_PLAYER = ['BL dome', 'KK fireworks'];
const jobs = Object.values(LINES).flatMap((d) => d.events.filter((e) => !sudden(e)).map((e) => [d.id, e.id, d, e] as const));
describe('疏運的預備車預設停在哪裡', () => {
  it.each(jobs)('%s %s：照預設停法就趕得到；趕不到的，開始前會提醒', (line, id, d, e) => {
    const late: boolean[] = [];
    const t = eventPeriod(e), l = d.lineOf(t), plans: Plan[] = [d.level.start, ...(WAYS[d.id]?.at(-1) ?? []).map((w) => make(d, w))].filter((p) => p.services.length);
    for (const q of plans) {
      const p = eventPlan(q, e), b = prepare(d.lineAt(e.hour), e, p, evaluate(l, d.levelOf(t), p, paramsOf(l)), d.level.fleet), far = tooFar(b, park(b), []);
      late.push(far);
      const base = { base: b, out: { platform: () => 0 } as never, xs: [], note: null, warned: false, phase: 'plan' as const };
      expect(runText(base, 0, far).text.includes('趕不到')).toBe(far);
    }
    expect(late.some(Boolean)).toBe(LEFT_TO_PLAYER.includes(`${line} ${id}`));
  }, 60000);
});
describe('體育館散場', () => {
  const e = T.events[0], t = eventPeriod(e), l = T.lineOf(t);
  const bases = [T.level.start, ...WAYS.TB!.slice(1).flat().map((w) => make(T, w))].map((q) => { const p = eventPlan(q, e), b = prepare(T.lineAt(e.hour), e, p, evaluate(l, T.levelOf(t), p, paramsOf(l)), T.level.fleet); return { ...b, event: timed(b) }; });
  /** 從 Hayward 派一組，在 t 秒開出 */
  const one = (b: SurgeBase, t: number) => fit(b, park(b), [], usual(b, 'd35'), Math.max(BOARD, t), BOARD, true);
  it('照預設停法，一開場就派或等人最多時派，都很難拿到 3 顆星', () => {
    const star = (t: (b: SurgeBase) => number[]) => bases.filter((b) => t(b).some((v) => { const x = one(b, v); return x && simulate(b, [x]).grade === 3; })).length / bases.length;
    expect(star(() => [BOARD])).toBeLessThanOrEqual(0.34); expect(star((b) => [-2, 0, 2].map((d) => b.event.waves[0].peak + d * 60))).toBeLessThanOrEqual(0.34);
  }, 60000);
  it('派了近的那一組還是載不完時，提醒剩下的車停得太遠', () => {
    const b = bases.find((v) => simulate(v, [one(v, BOARD)!]).fail)!, xs = [one(b, BOARD)!];
    expect(tooFar(b, park(b), xs)).toBe(true); expect(tooFar(b, park(b, { d35: 3 }), xs)).toBe(false);
  }, 60000);
});
describe('海底隧道的班次', () => {
  it('算進每一種要過隧道的車；更新號誌後上限變成 30 班', () => {
    expect(gateOf(T, at(8, 6, 4, 6))).toEqual({ name: '海底隧道', used: 24, max: 24 });
    expect(gateOf(T, at(10, 6, 6, 6, true))).toEqual({ name: '海底隧道', used: 28, max: 30 });
    expect(gateOf(LINES.R!, LINES.R!.level.start)).toBeNull();
  });
});
describe('改班次時路線圖要移到哪裡', () => {
  const old = at(6, 6, 6, 6), now = at(6, 6, 8, 6);
  it('只改一種車才移動', () => { expect(touched(old, now)).toBe(now.services[2].id); expect(touched(old, old)).toBeNull(); expect(touched(old, at(8, 6, 8, 6))).toBeNull(); });
  it('移到那種車最擠的一段', () => {
    const r = evaluatePeriod(T, now, 'am'), k = 2, i = busiest(T.line, now, r.up, now.services[k].id)!, l = r.up.crowd[k].map((v) => v ?? 0);
    expect(l[i - 1]).toBe(Math.max(...l)); expect(busiest(T.line, now, r.up, '沒有這種車')).toBeNull();
  }, 30000);
});
