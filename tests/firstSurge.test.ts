import { describe, expect, it } from 'vitest';
import { EVENTS } from '../src/data/events.ts';
import { places, prepare, park, remaining, simulate, soonest, callOf, usual, type Dispatch, type SurgeBase } from '../src/core/surge.ts';
import { level } from '../src/data/level.ts';
import { tamsuiXinyi as line } from '../src/data/tamsuiXinyi.ts';
import type { Plan } from '../src/core/types.ts';
import { only, plan, run, svc } from './helpers.ts';

const A = only(0, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 21, 27);
const five = (short: number, passing: number[], skip?: number[]) => plan([svc('short', { perHour: short }), svc('full'), svc('express', skip && { skip })], passing);
/** 玩家達成第 4、5 級後，實際會帶進疏運的班表 */
const PLANS: [string, Plan][] = [['唭哩岸＋芝山', five(5, [16, 19])], ['圓山＋芝山', five(5, [13, 16])], ['快車多停幾站', five(5, [13, 17], A)], ['留下三組', five(4, [17, 24])]];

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
  const { r, v } = run(p), [fire, year, music] = EVENTS.map((e) => prepare(line, e, p, r, level.fleet));
  it('班表是走得到的', () => expect(v.achieved).toBeGreaterThanOrEqual(4));
  it('淡水煙火：看著月台派就能過關；放著不管，或只有兩組時一開始全派會失敗', () => {
    for (const at of [0.3, 0.5]) expect(follow(fire, at).fail, `${at}`).toBeNull();
    expect(simulate(fire, []).fail).not.toBeNull();
    if (fire.reserve === 2) expect(early(fire).fail).not.toBeNull();
  }, 30000);
  it('跨年散場：留一組給第二波就能過關，只顧第一波會失敗', () => {
    for (const at of [0.3, 0.5]) expect(follow(year, at, 1).fail, `${at}`).toBeNull();
    if (year.reserve === 2) expect(follow(year, 0.5).fail).not.toBeNull();
  }, 30000);
  it('圓山音樂節與跨年散場：一開始全派會失敗', () => { for (const b of [year, music]) expect(early(b).fail, b.event.name).not.toBeNull(); }, 30000);
});
