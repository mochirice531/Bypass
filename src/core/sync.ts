import type { LineDef } from '../data/line.ts';
import { SYNC_WALK, type SyncTask } from '../data/sync.ts';
import { ahead } from './route.ts';
import { norm } from './timetable.ts';
import type { Result } from './types.ts';

/** 一條線在交會站的車與旅客 */
export interface SyncSide {
  /** 往起點方向到站的車：到站時刻，與下車要換線的人 */ ins: { at: number; people: number }[];
  /** 往郊外開出的車：開出時刻，與到各站要幾秒 */ outs: { at: number; ride: Map<number, number> }[];
  /** 換到這條線往郊外的人，各要去哪一站 */ to: { q: number; people: number }[];
  fleet: number;
}
export function sideOf(def: LineDef, task: SyncTask, r: Result): SyncSide {
  const line = def.lineOf(task.period), i = task.at[task.lines.indexOf(def.id)], f = def.flows.find((x) => x.hour === Number(line.id.split('-').at(-1)))!, all = f.od.reduce((a, row) => a + row[i], 0), share = all ? f.tout[i] / all : 0, from = f.od[i].reduce((a, b) => a + b, 0), back = from ? f.tin[i] / from : 0;
  const calls = r.trains.flatMap((t, k) => { const c = t.run.find((x) => x.i === i && x.stops); return c ? [{ t, k, c }] : []; });
  return {
    ins: calls.filter((x) => x.t.dir < 0).map(({ k, c }) => ({ at: norm(c.arr), people: r.riders[k].off[i] * share })),
    outs: calls.filter((x) => x.t.dir > 0).map(({ t, c }) => ({ at: norm(c.dep), ride: new Map(t.run.filter((x) => x.stops && ahead(line, i, x.i, 1)).map((x) => [x.i, x.arr - c.dep])) })),
    to: f.od[i].flatMap((v, q) => (v && ahead(line, i, q, 1) ? [{ q, people: v * back }] : [])),
    fleet: r.fleet,
  };
}

/**
 * [第 a 條線][第 b 條線][b 比 a 多移幾分]：從 a 換到 b 的人平均多等幾分。
 * 等待是「比一到月台就有最快的車」晚幾分鐘到目的地，所以坐上慢車也算在內。
 */
export interface SyncTable { min: number[][][]; people: number[][]; fleet: number }
export function syncTable(sides: SyncSide[]): SyncTable {
  const n = sides.length, min: number[][][] = [], people: number[][] = [];
  const total = (s: SyncSide) => s.to.reduce((a, x) => a + x.people, 0);
  for (let a = 0; a < n; a++) {
    min.push([]); people.push([]);
    for (let b = 0; b < n; b++) {
      const A = sides[a], B = sides[b], rest = sides.reduce((v, s, k) => v + (k === a ? 0 : total(s)), 0), off = A.ins.reduce((v, x) => v + x.people, 0), row = new Array<number>(60).fill(0);
      if (a !== b && rest && off) {
        const goals = B.to.flatMap(({ q, people: w }) => { const l = B.outs.filter((o) => o.ride.has(q)).map((o) => ({ at: o.at, ride: o.ride.get(q)! })); return l.length ? [{ w, l, best: Math.min(...l.map((o) => o.ride)) }] : []; }), all = goals.reduce((v, g) => v + g.w, 0);
        for (let d = 0; d < 60; d++) for (const x of A.ins) for (const g of goals) row[d] += (x.people / off) * (g.w / all) * (Math.min(...g.l.map((o) => norm(o.at + d * 60 - x.at - SYNC_WALK) + o.ride)) - g.best) / 60;
      }
      min[a].push(row); people[a].push(a === b || !rest ? 0 : (off * total(B)) / rest);
    }
  }
  return { min, people, fleet: sides.reduce((v, s) => v + s.fleet, 0) };
}
const mod = (v: number) => ((v % 60) + 60) % 60;
/** 移動之後，全部換車的人平均等幾分 */
export function syncWait(t: SyncTable, shift: number[]): number {
  let s = 0, w = 0;
  t.min.forEach((r, a) => r.forEach((l, b) => { s += t.people[a][b] * l[mod(shift[b] - shift[a])]; w += t.people[a][b]; }));
  return w ? s / w : 0;
}
/** 全部移法裡最好與最差的平均等待，用來說明這份班表對時有沒有用 */
export function syncRange(t: SyncTable): { best: number; worst: number; shift: number[] } {
  let best = Infinity, worst = 0, shift = t.min.map(() => 0);
  const rec = (l: number[]) => {
    if (l.length === t.min.length) { const v = syncWait(t, l); if (v < best - 1e-9) { best = v; shift = l; } worst = Math.max(worst, v); return; }
    for (let m = 0; m < 60; m++) rec([...l, m]);
  };
  rec([0]);
  return { best, worst, shift };
}
/** 四捨五入到小數一位，和畫面上相同 */
export const syncMet = (task: SyncTask, t: SyncTable, shift: number[]) => t.fleet <= task.fleet && Math.round(syncWait(t, shift) * 10) / 10 <= task.wait;
