import { describe, expect, it } from 'vitest';
import { evaluatePeriod } from '../src/core/day.ts';
import { overlong } from '../src/core/cars.ts';
import { HOUR, paramsOf } from '../src/core/params.ts';
import { checkMono, crossings, railWait } from '../src/core/mono.ts';
import { refit } from '../src/core/join.ts';
import { sectionOf } from '../src/core/route.ts';
import { mostTrust } from '../src/core/trust.ts';
import type { Dir, Train } from '../src/core/types.ts';
import { LINES } from '../src/data/lines/index.ts';
import { KS } from '../src/data/lines/KS.ts';
import { make, WAYS, type Run, type Way } from './ways.ts';

const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR, am = (w: Way) => evaluatePeriod(KS, make(KS, w), 'am'), of = (...run: Run[]) => am({ run });
const NOBI = 13, MIURA = 16, mono = KS.line.mono!, p = paramsOf(KS.line);
/** 每 5 秒看一次，這一段裡同時有沒有兩個方向的車 */
const both = (l: Train[], k: number) => Array.from({ length: HOUR / 5 }, (_, n) => new Set(l.filter((t) => t.run.slice(1).some((r, m) => sectionOf(r.i, t.run[m].i) === k && mod(n * 5 - t.run[m].dep) < r.arr - t.run[m].dep)).map((t) => t.dir)).size).some((v) => v > 1);

describe('一部分單線：京急南段', () => {
  it('只有京急久里浜到京急長沢、三浦海岸到三崎口是單線；其他路線沒有這種區段', () => {
    expect(mono.map((k) => `${KS.line.stations[k].name}─${KS.line.stations[k + 1].name}`)).toEqual(['京急久里浜─YRP野比', 'YRP野比─京急長沢', '三浦海岸─三崎口']);
    expect(Object.values(LINES).filter((d) => d.line.mono).map((d) => d.id)).toEqual(['KS']);
  });
  it('每一種解法，單線裡都不會同時有兩個方向的車', () => {
    for (const w of WAYS.KS!.flat()) { const r = am(w); expect(r.conflicts, JSON.stringify(w)).toEqual([]); for (const k of mono) expect(both(r.trains, k), JSON.stringify(w)).toBe(false); }
  }, 60000);
  it('8 節的車一小時能開 10 班到三崎口，12 節的不行：YRP野比的月台放不下，不能在那裡等', () => {
    const short = of(['express-k', 10], ['full', 6]), long = of(['express-l', 10], ['full', 6]);
    expect(short.conflicts).toEqual([]);
    expect(crossings(KS.line, short.trains).some((c) => c.i === NOBI)).toBe(true);
    expect(long.conflicts.some((c) => c.kind === 'single' && c.at < NOBI + 1)).toBe(true);
    expect(crossings(KS.line, long.trains).some((c) => c.i === NOBI)).toBe(false);
  }, 30000);
  it('12 節的車要停 YRP野比，會說月台不夠長；三浦海岸停得下', () => {
    const l = overlong(KS.line, make(KS, { run: [['express-k', 4, { cars: 12 }]] })).map((x) => x.station);
    expect(l).toContain(NOBI); expect(l).not.toContain(MIURA);
  });
  it('一小時 12 班開到三崎口，單線排不下', () => { expect(of(['express', 12], ['full', 6]).conflicts.some((c) => c.kind === 'single')).toBe(true); }, 30000);
  it('軌道不能改建：存檔裡多蓋的設施換回現成的，也沒有建設額度', () => {
    const { start } = KS.level, old = { ...start, hardware: { ...start.hardware, passing: [2] } };
    expect(refit(KS, old).hardware).toEqual(start.hardware); expect(mostTrust(KS.course, 1)).toBe(0);
  });
  it('對向的車同時開進同一段會標成撞線；前後同方向的不算', () => {
    const run = (dir: Dir, i: number[], t: number): Train => ({ service: 0, dir, run: i.map((x, n) => ({ i: x, arr: t + n * 100, dep: t + n * 100, stops: true })) });
    expect(checkMono(KS.line, [run(1, [12, 13], 0), run(-1, [13, 12], 50)], p)).toMatchObject([{ kind: 'single', at: 12, to: 13 }]);
    expect(checkMono(KS.line, [run(1, [12, 13], 0), run(1, [12, 13], 50)], p)).toEqual([]);
    expect(checkMono(KS.line, [run(1, [14, 15], 0), run(-1, [15, 14], 50)], p)).toEqual([]);
  });
  it('要等幾秒：對向的車離開，再過月台清空的時間；連續兩班都在前面就一起等', () => {
    expect(railWait([{ k: 12, from: 0, to: 100, train: 0 }], 12, 40, 140, p)).toBe(60);
    expect(railWait([{ k: 12, from: 0, to: 100, train: 0 }, { k: 12, from: 150, to: 250, train: 1 }], 12, 40, 140, p)).toBe(210);
    expect(railWait([{ k: 13, from: 0, to: 100, train: 0 }], 12, 40, 140, p)).toBe(0);
  });
});
