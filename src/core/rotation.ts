import type { Dir, Line, Plan, Train } from './types.ts';
import { backAt, enters, leaves } from './hardware.ts';
import { HOUR, type Params } from './params.ts';
import { isFork } from './route.ts';
import { carsAt } from './cars.ts';
import { poolOf } from './pools.ts';
import { circles } from './ring.ts';

/**
 * 列車接續：到終點的車掉頭後開哪一班。
 * 先到的先開，不限同一種車，所以掉頭後可能換成別的系統。
 * 車分成幾批的路線（line.pools），只在同一批裡接續。
 * 列車長度不同的路線，也只接同樣長的車。
 * 直通車在跨線的站開進另一條線，不和本線的車接續。
 * 環狀線上一直繞的車，從一端離開後由另一端繼續開，方向不變，只接同樣一直繞的車。
 * 班表每小時重複；wait 是到站到發車的秒數，沒有班次可接時 next 為 null。
 */
export interface Link { next: number | null; wait: number }

const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR;

export function rotate(line: Line, plan: Plan, trains: Train[], p: Params): Link[] {
  const out: Link[] = trains.map(() => ({ next: null, wait: 0 }));
  const groups = new Map<string, { a: number[]; d: number[] }>();
  const at = (i: number, dir: Dir, t: Train, lap = circles(line, t)) => { const key = `${lap ? 'lap' : i}:${lap ? t.dir : dir}:${line.pools ? poolOf(line, plan.services[t.service]) : line.cars ? carsAt(line, plan.services[t.service], i, -dir as Dir) : 0}`; if (!groups.has(key)) groups.set(key, { a: [], d: [] }); return groups.get(key)!; };
  trains.forEach((t, k) => {
    if (!leaves(t)) at(t.run.at(-1)!.i, t.dir, t).a.push(k);
    if (!enters(t)) at(t.run[0].i, -t.dir as Dir, t).d.push(k);
  });
  const arr = (k: number) => trains[k].run.at(-1)!.arr, dep = (k: number) => trains[k].run[0].dep;
  for (const { a, d } of groups.values()) {
    if (!a.length || !d.length) continue;
    const turn = (x: number) => { const { run, dir } = trains[x]; if (circles(line, trains[x])) return p.dwell; return backAt(line, plan.hardware, run.at(-1)!.i, dir, p, run[0].i); };
    // 在分岔站掉頭時，從不同支線來的車用的設備可能不同
    const same = turn(a[0]), own = isFork(line, trains[a[0]].run.at(-1)!.i) && new Map(a.map((x) => [x, turn(x)])), back = (x: number) => (own ? own.get(x)! : same);
    a.sort((x, y) => mod(arr(x)) - mod(arr(y))); d.sort((x, y) => mod(dep(x)) - mod(dep(y)));
    const n = d.length, gap = (x: number, j: number) => mod(dep(d[((j % n) + n) % n])) + Math.floor(j / n) * HOUR - mod(arr(x));
    if (a.length === n) {
      // 班數相同：找最小的共同位移，讓每一班都來得及掉頭
      let s = -n;
      while (a.some((x, i) => gap(x, i + s) < back(x))) s++;
      a.forEach((x, i) => (out[x] = { next: d[(((i + s) % n) + n) % n], wait: gap(x, i + s) }));
      continue;
    }
    // 班數不同：等最短的先配，配不到的由畫面以外的回送處理
    const pairs = a.flatMap((x) => d.map((v) => ({ x, v, wait: back(x) + mod(dep(v) - arr(x) - back(x)) }))).sort((q, z) => q.wait - z.wait), used = new Set<number>(), done = new Set<number>();
    for (const q of pairs) if (!done.has(q.x) && !used.has(q.v)) { done.add(q.x); used.add(q.v); out[q.x] = { next: q.v, wait: q.wait }; }
  }
  return out;
}
/** 沒有車可以開的班次 */
export function unfed(trains: Train[], links: Link[]) { const fed = new Set(links.map((l) => l.next)); return trains.map((_, k) => k).filter((k) => !fed.has(k)); }
