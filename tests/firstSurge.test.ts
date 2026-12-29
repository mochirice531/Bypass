import { describe, expect, it } from 'vitest';
import { EVENTS } from './R.ts';
import { places, park, remaining, simulate, soonest, urge, arriveAt, callOf, usual, type Dispatch, type SurgeBase } from '../src/core/surge.ts';
import type { Plan } from '../src/core/types.ts';
import { at, mix, surge } from './day.ts';

/** 玩家達成第 4、5 級後，實際會帶進疏運的班表 */
const PLANS: [string, Plan][] = [['全程車 8 班', mix(8, 2, 2, [16])], ['沒有區間車', mix(10, 0, 2, [14], { many: true })], ['留下五組', mix(6, 3, 3, [16])], ['快車多', mix(6, 2, 4, [16, 19], { many: true })]];

/** 只做畫面上說的事：月台到上限的 at 時，派最快能到的一組。keep：最後一波來之前，至少留幾組 */
function follow(b: SurgeBase, at: number, keep = 0) {
  const e = b.event, p = park(b), last = Math.max(...e.waves.map((w) => w.from));
  let xs: Dispatch[] = [], o = simulate(b, xs), before = -999;
  for (let t = 0; t < e.end && xs.length < b.reserve; t += 30) {
    if (Math.max(...places(e).map((i) => o.platform(i, t))) < at * e.limit || t - before < 240 || (t < last && b.reserve - xs.length <= keep)) continue;
    const x = pick(b, p, xs, t + 60);
    if (x) { xs = [...xs, x]; before = t; o = simulate(b, xs); }
  }
  return o;
}
const pick = (b: SurgeBase, p: Record<string, number>, xs: Dispatch[], t: number) => b.yards.filter((y) => remaining(p, xs, y.id) > 0).map((y) => soonest(b, p, xs, usual(b, y.id), t)).filter((x) => x !== null).sort((x, y) => callOf(b, x).arr - callOf(b, y).arr)[0];
const early = (b: SurgeBase) => { const p = park(b), xs: Dispatch[] = []; for (let i = 0; i < b.reserve; i++) { const x = pick(b, p, xs, 60); if (x) xs.push(x); } return simulate(b, xs); };

for (const [name, p] of PLANS) describe(`照畫面說的做：${name}`, () => {
  const [fire, year, music] = EVENTS.map((e) => surge(e, p));
  it('班表是走得到的，也留得下預備車', () => { expect(at(p, 'am').v.achieved).toBeGreaterThanOrEqual(4); expect(fire.reserve).toBeGreaterThanOrEqual(3); });
  it('淡水煙火：看著月台派就能過關；放著不管會失敗，一開始全派拿不到 2 顆星', () => {
    for (const x of [0.3, 0.5]) expect(follow(fire, x).fail, `${x}`).toBeNull();
    expect(simulate(fire, []).fail).not.toBeNull();
    expect(early(fire).grade).toBeLessThan(2);
  }, 30000);
  // 第一波一開始就看得到人在增加，所以門檻比煙火低
  it('跨年散場：第一波派一組、其餘留給第二波就能過關', () => {
    expect([1, 2, 3].map((k) => follow(year, 0.25, year.reserve - k)).some((o) => !o.fail)).toBe(true);
    expect(simulate(year, []).fail).not.toBeNull();
  }, 30000);
  it('圓山音樂節：一開始全派會失敗', () => { expect(early(music).fail).not.toBeNull(); }, 30000);
});

/** 聚光提示照亮時間軸上的 urge，玩家就點那裡 */
describe('第一件疏運照著聚光提示排', () => {
  it.each([[6, 4, 17], [6, 4, 19], [6, 4, 22], [6, 5, 16], [6, 6, 16], [5, 6, 16], [6, 5, 14], [6, 6, 18]])('全程 %i、區間 %i、待避線 %i：兩班就載完，拿到 2 顆星', (f, s, h) => {
    const b = surge(EVENTS[0], mix(f, s, 2, [h])), p = park(b);
    let xs: Dispatch[] = [], o = simulate(b, xs);
    for (let t = urge(b, o); t !== null && xs.length < 2; t = urge(b, o)) {
      const to = t, x = b.yards.filter((y) => remaining(p, xs, y.id) > 0).flatMap((y) => { const u = usual(b, y.id), q = soonest(b, p, xs, u, 60), z = q && (arriveAt(b, p, xs, u, to, callOf(b, q).arr - q.t, 60) ?? q); return z ? [z] : []; }).sort((m, n) => Math.abs(callOf(b, m).arr - to) - Math.abs(callOf(b, n).arr - to))[0];
      xs = [...xs, x]; o = simulate(b, xs);
    }
    expect([o.fail, xs.length, o.grade]).toEqual([null, 2, 2]);
    expect(urge(b, o)).toBeNull();
  }, 30000);
});
