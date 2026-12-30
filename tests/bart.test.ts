import { describe, expect, it } from 'vitest';
import { eventPeriod, eventPlan, evaluatePeriod } from '../src/core/day.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { checks } from '../src/core/check.ts';
import { paramsOf, tuned } from '../src/core/params.ts';
import { prepare, simulate, suggest } from '../src/core/surge.ts';
import { spentOn } from '../src/core/trust.ts';
import { hops, isLeaf, meetOf, onRoute } from '../src/core/route.ts';
import { packLine, readLineFile } from '../src/data/file.ts';
import { LINES } from '../src/data/lines/index.ts';
import { loadOf } from '../src/ui/LineList.tsx';
import { readLine } from '../src/ui/save.ts';
import { make, WAYS, type Way } from './ways.ts';

const T = LINES.TB!, at = (y: number, r: number, b: number, g: number, hw?: Way['hw']) => make(T, { run: [['full', y], ['express-r', r], ['express-b', b], ['express-g', g]], hw });
const am = (p: ReturnType<typeof at>) => evaluatePeriod(T, p, 'am');
describe('海底隧道', () => {
  it('總共 24 班，只是分法不同，最擠就差很多；平均分不是最好，全給人多的也不是', () => {
    const [even, best, greedy] = [at(6, 6, 6, 6), at(8, 6, 4, 6), at(12, 6, 3, 3)].map((p) => am(p));
    for (const r of [even, best, greedy]) expect(r.conflicts).toEqual([]);
    expect(even.peak!.value - best.peak!.value).toBeGreaterThan(20); expect(greedy.peak!.value - best.peak!.value).toBeGreaterThan(60);
  }, 30000);
  it('隧道裡每班車至少隔 140 秒；多於 24 班就撞線，更新號誌後 28 班也過得去', () => {
    const r = am(at(8, 6, 4, 6)), l = r.trains.filter((t) => t.dir < 0).map((t) => t.run.find((s) => s.i === 8)!.arr % 3600).sort((a, b) => a - b);
    expect(l).toHaveLength(24); l.forEach((v, k) => expect(((l[(k + 1) % 24] - v) + 3600) % 3600).toBeGreaterThanOrEqual(140));
    expect(am(at(10, 6, 6, 6)).conflicts.length).toBeGreaterThan(0); expect(am(at(10, 6, 6, 6, { signal: true })).conflicts).toEqual([]);
  }, 30000);
  it('更新號誌要額度，只有這條線能更新，存檔讀得回來', () => {
    const p = at(6, 6, 6, 6, { signal: true }); expect(spentOn(T.line, T.level.start.hardware, p.hardware)).toBe(6); expect(checks(T).plan(p)).toBe(true);
    expect(readLine(T, { plan: p, best: 0, extra: [], told: [], records: {}, temps: {} })?.plan.hardware.signal).toBe(true);
    for (const d of Object.values(LINES)) if (d.id !== 'TB') { expect(d.signal, d.id).toBeUndefined(); expect(checks(d).plan({ ...d.level.start, services: d.level.start.services, hardware: { ...d.level.start.hardware, signal: true } }), d.id).toBe(false); expect(tuned({ long: false, signal: true }, paramsOf(d.line)).headway).toBe(paramsOf(d.line).headway); }
  });
});
describe('看哪一條線', () => {
  const R = T.routes!, [Y, RED, B, G] = R.map((r) => r.end), line = T.line;
  it('每條線開到不同的終點；越早分開的排在越後面，並排的顏色才不會互相跨過', () => {
    for (const r of R) expect(isLeaf(line, r.end)).toBe(true);
    expect(new Set(R.map((r) => r.end)).size).toBe(4);
    const leave = R.map((r) => Math.min(...R.filter((o) => o !== r && R.indexOf(o) < R.indexOf(r)).map((o) => hops(line, 0, meetOf(line, r.end, o.end)))));
    expect(leave[1]).toBeGreaterThan(leave[2]);
    // 藍線與綠線一起離開主線，之後才分開，所以要相鄰
    expect(Math.abs(R.findIndex((r) => r.end === B) - R.findIndex((r) => r.end === G))).toBe(1);
  });
  it('開到底與半路掉頭都算那條線的車；只在共用路段來回的車，每條線都算', () => {
    const on = (to: number) => R.filter((r) => onRoute(line, { to }, r.end)).map((r) => r.end);
    expect(on(Y)).toEqual([Y]); expect(on(18)).toEqual([Y]); expect(on(12)).toEqual([Y, RED]); expect(on(31)).toEqual([B, G]); expect(on(9)).toEqual([Y, RED, B, G]);
  });
  it('清單上的班次與混雜率照現在的班表；最高的那條就是整張圖最擠的', () => {
    const p = at(8, 6, 4, 6), r = am(p), l = R.map((x) => loadOf(T, x.end, p, r));
    expect(l.map((x) => x.n)).toEqual([8, 6, 4, 6]); expect(Math.max(...l.map((x) => x.peak!))).toBe(Math.round(r.peak!.value));
    expect(loadOf(T, Y, { ...p, services: p.services.filter((s) => s.to !== Y) }, undefined)).toEqual({ n: 0, peak: null });
  }, 30000);
  it('路線檔讀得回來，寫錯就不打開', () => {
    const x = JSON.parse(packLine(T)), read = (routes: unknown) => readLineFile(JSON.stringify({ ...x, line: { ...x.line, routes } }));
    const ok = read(R); expect('def' in ok && ok.def.routes).toEqual(R);
    for (const bad of [[], [{ ...R[0], end: 99 }], [{ ...R[0], color: 'red' }], [{ ...R[0], code: 'ABC' }], 'x']) expect(read(bad), JSON.stringify(bad)).toHaveProperty('error');
  });
});
describe('體育館散場', () => {
  const e = T.events[0], t = eventPeriod(e), l = T.lineOf(t);
  it.each(WAYS.TB!.at(-1)!.map((w, k) => [k, w] as const))('第 %i 種班表：不派車會失敗，派得好有 3 顆星', (_, w) => {
    const p = eventPlan(make(T, w), e), b = prepare(T.lineAt(e.hour), e, p, evaluate(l, T.levelOf(t), p, paramsOf(l)), T.level.fleet);
    expect(simulate(b, []).fail?.kind).toBe('platform'); const o = simulate(b, suggest(b).xs); expect(o.fail).toBeNull(); expect(o.grade).toBe(3);
  }, 60000);
});
