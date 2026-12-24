import { beforeAll, describe, expect, it } from 'vitest';
import { EVENTS } from '../src/data/events.ts';
import { clusters } from '../src/core/clusters.ts';
import { arriveAt, BOARD, callOf, fit, gone, jam, nudge, park, route, simulate, TAIL, usual, type Dispatch, type SurgeBase } from '../src/core/surge.ts';
import { SurgeScene } from '../src/core/scene.ts';
import { trackPoses } from '../src/core/pose.ts';
import type { Plan } from '../src/core/types.ts';
import { mix, surge } from './day.ts';
import { gear } from './helpers.ts';

it('平常班表會影響疏運：全程車多的班表，跨年散場載得比較輕鬆', () => {
  const e = EVENTS.find((x) => x.id === 'new-year')!, worst = (p: Plan) => simulate(surge(e, p), []).worst.people;
  expect(worst(mix(10, 0, 2, [14]))).toBeLessThan(worst(mix(6, 6, 2, [16])) - 500);
}, 30000);
it('運行圖把同一處的撞線合併成一個圓', () => {
  expect(clusters([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 200, y: 0 }])).toEqual([{ x: 5, y: 0, count: 2 }, { x: 200, y: 0, count: 1 }]);
});

describe('預備車的停放', () => {
  // 圓山與劍潭之間（13.5）的袋狀軌沒有區間車使用
  let b: SurgeBase;
  beforeAll(() => { b = surge(EVENTS[2], gear(mix(8, 5, 0), { 11: 'siding' })); }, 30000);
  it('袋狀軌只能停一列，機廠不限，尾軌有上限；沒指定的都在機廠', () => {
    expect(b.reserve).toBe(5);
    expect(park(b, { s11: 4 })).toEqual({ s11: 1, d22: 4 });
    expect(park(b, { t0: 9 })).toEqual({ t0: TAIL, d22: 2 });
    expect(park(b, {})).toEqual({ d22: 5 });
  });
  it('區間車在那裡掉頭的袋狀軌不能停放', () => {
    const busy = b.yards.filter((y) => y.busy).map((y) => y.id);
    expect(busy.length).toBeGreaterThan(0);
    for (const id of busy) expect(park(b, { [id]: 1 })).toEqual({ d22: 5 });
  });
  it('袋狀軌停著車時，別的車不能進去掉頭；那列車先開走就可以', () => {
    const o = { yard: 'd22', from: 13, dir: 1 as const }, empty = { d22: 4 }, full = { s11: 1, d22: 3 };
    const x = [...Array(40).keys()].map((k) => route(b, empty, [], o, 600 + k * 15)).find((v) => v?.turn?.at === 11.5) as Dispatch;
    expect(x).toBeTruthy();
    expect(jam(b, full, [x])).toBe(x);
    expect(route(b, full, [], o, x.t)?.turn?.at).not.toBe(11.5);
    const own = fit(b, full, [], usual(b, 's11'), BOARD, BOARD)!;
    expect(own.t).toBeLessThan(x.turn!.start);
    expect(jam(b, full, [own, x])).toBeUndefined();
    // 已經有車要進去掉頭，停在裡面的就不能拖到那之後才出發
    expect(route(b, full, [x], usual(b, 's11'), x.turn!.start + 600)).toBeNull();
    // 掉頭時停在袋狀軌中央，箭頭轉半圈後接著開出去
    const s = new SurgeScene(b, simulate(b, [x]), empty, [x], (x.turn!.start + x.turn!.end) / 2), p = trackPoses(s, 48).filter((v) => v.id.startsWith('extra'));
    expect(p).toHaveLength(1);
    expect([p[0].x, p[0].lane]).toEqual([11.5, 0]);
    s.time = x.turn!.end + 1;
    expect(trackPoses(s, 48).filter((v) => v.id.startsWith('extra'))).toMatchObject([{ dir: 1, alpha: 1 }]);
  });
  it('指定到站時刻時，選出誤差最小的班次', () => {
    const p = park(b), o = usual(b, 'd22');
    for (const want of [1500, 1800, 2400]) {
      const x = arriveAt(b, p, [], o, want, 900, BOARD)!, off = (d: Dispatch | null) => (d ? Math.abs(callOf(b, d).arr - want) : Infinity);
      const best = Math.min(...Array.from({ length: 64 }, (_, k) => off(route(b, p, [], o, want - 900 - 480 + k * 15 >= BOARD ? want - 900 - 480 + k * 15 : BOARD))));
      expect(off(x)).toBeLessThanOrEqual(Math.max(15, best));
    }
  });
  it('微調以 15 秒為單位，往指定的方向移動；出庫後鎖定', () => {
    const p = park(b), x = fit(b, p, [], usual(b, 'd22'), 600, 600)!, later = nudge(b, p, [], x, x.t, 1, 60)!, back = nudge(b, p, [], later, later.t, -1, 60)!;
    expect(later.t).toBeGreaterThan(x.t);
    expect((later.t - x.t) % 15).toBe(0);
    expect(back.t).toBe(x.t);
    expect(nudge(b, p, [], x, x.t, -1, x.t)).toBeNull();
    expect(gone(x, x.t - BOARD)).toBe(false);
    expect(gone(x, x.t - BOARD + 1)).toBe(true);
  });
});
