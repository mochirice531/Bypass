import { describe, expect, it } from 'vitest';
import { evaluateHour, evaluatePeriod, planAt } from '../src/core/day.ts';
import { judge, judgeDay } from '../src/core/goals.ts';
import { crosses, Live, makeFlow } from '../src/core/live.ts';
import { HOUR } from '../src/core/params.ts';
import { linePoses, trackPoses } from '../src/core/pose.ts';
import { rotate } from '../src/core/rotation.ts';
import { perHour } from '../src/core/timetable.ts';
import { apartStat, evaluateLinked, judgeLink, linkedKey, newThrough, pairTrains, THRU, WAIT, withThrough, type Linked, type Through } from '../src/core/through.ts';
import type { Plan, Result, Train } from '../src/core/types.ts';
import { JUNCTIONS } from '../src/data/junctions.ts';
import { G } from '../src/data/lines/G.ts';
import { R } from '../src/data/lines/R.ts';
import { PARAMS } from '../src/core/params.ts';
import { mix } from './day.ts';

const j = JUNCTIONS[0], [AT_R, AT_G] = j.at;
const own = { R: mix(8, 4, 0), G: { hardware: G.level.start.hardware, services: [{ id: 'full', ...G.templates.full, departs: perHour(8) }, { id: 'short', ...G.templates.short, departs: perHour(8) }] } as Plan };
const thru = (more: Partial<Through> = {}): Through => ({ ...newThrough(j), ...more }), job = (through: Through) => ({ junction: j.id, other: own.G, through });
const go = (t: Through, slot: Parameters<typeof evaluateLinked>[2] = 'am', base?: Linked) => evaluateLinked('R', own.R, slot, job(t), base);
const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR, sum = (l: number[]) => l.reduce((a, b) => a + b, 0), total = (od: number[][]) => sum(od.map(sum));
const apart = [evaluatePeriod(R, own.R, 'am'), evaluatePeriod(G, own.G, 'am')] as [Result, Result], am = go(thru()), both = (l: Linked) => [l.result, l.twin] as [Result, Result];

describe('沒有直通車', () => {
  it('班表是同一個物件，加了再拆掉和原本完全相同', () => {
    expect(withThrough(j, 0, own.R, null)).toBe(own.R);
    const half = withThrough(j, 0, own.R, thru({ times: { pm: 2 } })), back: Plan = { hardware: half.hardware, services: half.services.filter((s) => s.id !== THRU) };
    expect(own.R.services.some((s) => s.id === THRU)).toBe(false);
    expect(evaluatePeriod(R, back, 'am')).toEqual(apart[0]);
  });
  it('停開的時段與原本相同，仍然算得出要多久', () => {
    const t = thru({ times: { night: 0 } }), l = go(t, 'night', am);
    const r = evaluatePeriod(R, own.R, 'night', apart[0]), g = evaluatePeriod(G, own.G, 'night', apart[1]);
    expect(l.result).toEqual(r); expect(l.twin).toEqual(g);
    expect(l.stat.direct).toBe(0); expect(l.stat.min).toBeGreaterThan(15); expect(l.stat).toEqual(apartStat(j, 'night', [own.R, own.G], [r, g]));
    expect(go(t, 22, l).result).toEqual(evaluateHour(R, own.R, 22, r));
  });
  it('名稱與顏色不影響代號，班次會', () => {
    const key = (t: Through) => linkedKey('R', own.R, 'am', job(t));
    expect(key(thru({ name: '新淡線', color: '#000', pattern: 'dot' }))).toBe(key(thru()));
    expect(key(thru({ rate: 6 }))).not.toBe(key(thru()));
  });
});

/** 兩邊一班對一班：在跨線的站停夠久，也不超過最長等待 */
function matched(l: Linked, rate: number) {
  const trains = both(l).map((r) => r.trains) as [Train[], Train[]], pairs = pairTrains(trains);
  expect(pairs).toHaveLength(2 * rate);
  for (const side of [0, 1] as const) {
    const mine = pairs.filter((p) => p.side === side), plan = [own.R, own.G][side];
    expect(new Set(mine.map((p) => p.arrive)).size).toBe(rate); expect(new Set(mine.map((p) => p.leave)).size).toBe(rate);
    for (const p of mine) {
      const a = trains[side][p.arrive], b = trains[1 - side][p.leave], stay = both(l)[side].dwell[plan.services.length][j.at[side]];
      expect([a.dir, b.dir, a.run.at(-1)!.i, b.run[0].i]).toEqual([-1, 1, j.at[side], j.at[1 - side]]);
      expect(mod(a.run.at(-1)!.arr + p.wait - b.run[0].dep)).toBe(0);
      expect(p.wait).toBeGreaterThanOrEqual(stay); expect(p.wait).toBeLessThanOrEqual(stay + WAIT);
    }
  }
}

describe('直通車', () => {
  it('兩條線的列車一班對一班，時刻相接', () => {
    matched(am, 4);
    for (const t of [thru({ rate: 6 }), thru({ rate: 2, ends: [21, 15] }), thru({ skips: [[13, 16, 17], [12, 14]] })]) matched(go(t), t.rate);
  }, 60000);
  it('從哪一條線要求都一樣；沿用早尖峰的時段是同一份時刻', () => {
    const l = evaluateLinked('G', own.G, 'am', { junction: j.id, other: own.R, through: thru() });
    expect(l.result).toEqual(am.twin); expect(l.twin).toEqual(am.result);
    const noon = go(thru(), 'noon', am);
    both(noon).forEach((r, k) => expect(r.trains).toEqual(both(am)[k].trains));
    const pm = go(thru({ times: { pm: 6 } }), 'pm', am);
    matched(pm, 6);
  }, 60000);
  it('這份班表兩條線都沒有撞線；在中正紀念堂不掉頭，也不和本線的車接在一起', () => {
    both(am).forEach((r, side) => {
      const def = [R, G][side], p = withThrough(j, side as 0 | 1, [own.R, own.G][side], thru()), links = rotate(def.line, p, r.trains, PARAMS);
      expect(r.conflicts).toEqual([]); expect(r.noTurn).toEqual([]);
      r.trains.forEach((t, k) => { if (t.link && t.dir < 0) expect(links[k].next).toBeNull(); if (t.link && t.dir > 0) expect(links.some((l) => l.next === k)).toBe(false); });
      expect(judge(def.line, def.level, p, r).blocked).not.toBe('turn');
    });
  });
  it('人數守恆：兩條線的人次不變，跨過去的人兩邊相同，都有上車也有下車', () => {
    for (const slot of ['am', 'pm', 7] as const) {
      const l = slot === 'am' ? am : go(thru(), slot, am), hour = slot === 7 ? 7 : slot === 'am' ? 8 : 18;
      both(l).forEach((r, side) => {
        const line = [R, G][side].lineAt(hour), all = total(line.od!);
        expect(r.up.riders + r.down.riders + r.up.stranded + r.down.stranded).toBeCloseTo(all, 0);
        r.riders.forEach((v) => { expect(sum(v.on)).toBeCloseTo(sum(v.off), 3); expect(Math.min(...v.on, ...v.off)).toBeGreaterThanOrEqual(0); });
      });
      const k = slot === 'pm' ? R.scale!.pm! : 1, stays = both(l).map((r) => sum(r.riders.map((v) => v.stay ?? 0)));
      expect(stays[0]).toBeCloseTo(l.stat.direct * k, 0); expect(stays[1]).toBeCloseTo(l.stat.direct, 0);
      for (const p of pairTrains(both(l).map((r) => r.trains) as [Train[], Train[]])) { const a = both(l)[p.side].riders[p.arrive].stay!, b = both(l)[1 - p.side].riders[p.leave].stay!; expect(p.side ? a * k : a).toBeCloseTo(p.side ? b : b * k, 0); }
    }
  }, 60000);
  it('班次越多，要換車的人越少；新店到台北車站變快', () => {
    const before = apartStat(j, 'am', [own.R, own.G], apart), more = go(thru({ rate: 6 }));
    expect(before.direct).toBe(0);
    expect(am.stat.change).toBeLessThan(before.change); expect(more.stat.change).toBeLessThan(am.stat.change * 1.1);
    expect(am.stat.direct + am.stat.change).toBeCloseTo(before.change, 0);
    expect(am.stat.min).toBeLessThan(before.min); expect(more.stat.min).toBeLessThan(am.stat.min);
  }, 60000);
  it('坐著跨過去的人算在車上，不算在月台上下車的秒數', () => {
    const r = am.result, k = own.R.services.length, i = AT_R + 1;
    expect(r.up.crowd[k].slice(0, AT_R).every((v) => v === null)).toBe(true);
    expect(r.down.crowd[k][AT_R]!).toBeGreaterThan(0);
    const away = r.riders.filter((_, n) => r.trains[n].link && r.trains[n].dir > 0);
    expect(r.down.exchange[k][AT_R]).toBeCloseTo(sum(away.map((v) => v.on[AT_R] - v.stay!)) / away.length, 3);
    expect(r.need[k][AT_R]).toBeLessThanOrEqual(r.dwell[k][AT_R]); expect(r.need[k][i]).not.toBeNull();
    expect(am.twin.need[own.G.services.length][AT_G]).toBeLessThanOrEqual(am.twin.dwell[own.G.services.length][AT_G]);
  });
});

describe('聯合要求', () => {
  it('兩條線都做到指定的級數，而且夠快才算', () => {
    const v = [R, G].map((d) => ({ achieved: d.course.goals.length, blocked: null, message: '', at: 'pm' as const })) as [ReturnType<typeof judgeDay>, ReturnType<typeof judgeDay>], stat = { min: j.ask.min - 0.5, direct: 1, change: 1 };
    expect(judgeLink(j, v, stat).ok).toBe(true);
    expect(judgeLink(j, v, { ...stat, min: j.ask.min + 1 })).toMatchObject({ ok: false, message: expect.stringContaining('新店到台北車站') });
    expect(judgeLink(j, [v[0], { ...v[1], achieved: j.ask.grade[1] - 1, message: '還差一點。' }], stat)).toMatchObject({ ok: false, message: expect.stringContaining('松山新店線') });
  });
});

describe('路線圖上的播放', () => {
  it('到中正紀念堂就離開，不轉向；反方向從那裡開進來，月台的人數不受坐著的人影響', () => {
    both(am).forEach((r, side) => {
      const def = [R, G][side], p = planAt(withThrough(j, side as 0 | 1, [own.R, own.G][side], thru()), 'am'), f = makeFlow(def.line, p, r), v = new Live(def.line.stations.length), at = j.at[side];
      v.settle(f);
      let gone = 0, came = 0;
      for (let k = 0; k < 360; k++) {
        v.advance(10);
        for (const t of v.turning) { if (crosses(t.ride)) { gone++; expect(t.leave).toBeNull(); expect(t.ride.run.at(-1)!.i).toBe(at); } else if (t.leave !== null && t.into?.link) expect(t.ride.run.at(-1)!.i).not.toBe(at); }
        for (const c of v.cars) if (c.ride.service.link && c.ride.dir > 0 && c.next === 1) { came++; expect(c.load).toBeGreaterThanOrEqual(c.ride.stay! - 1); }
        for (const q of [...trackPoses(v, 48), ...linePoses(v, -1), ...linePoses(v, 1)]) { expect(Number.isFinite(q.x + q.lane + q.alpha)).toBe(true); if (q.id === THRU && q.x === at) expect(q.spin).toBe(0); }
      }
      expect(gone).toBeGreaterThan(0); expect(came).toBeGreaterThan(0);
      const wait = f.calls[0][at].reduce((a, c) => a + c.on, 0), on = sum(r.riders.filter((_, k) => r.trains[k].dir > 0).map((x) => x.on[at] - (x.stay ?? 0)));
      expect(wait).toBeCloseTo(on, 0);
    });
  });
});
