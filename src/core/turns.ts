import type { Link } from './rotation.ts';
import type { Dir, Line, Plan, Service, Train } from './types.ts';
import { delayed, type Gate } from './delay.ts';
import { HOUR, type Params } from './params.ts';

/**
 * 單線雙向：一側不通時，兩個方向輪流走剩下的一股軌道。只用在緊急事件，結束後就收回。
 * 平常的班表每小時重複，這裡展開成【SPAN】小時逐班計算，所以不通四十分鐘、晚超過半小時也算得出來。
 * 對向的車由系統擋在區段外，玩家只決定一次放幾班。
 */
/** 不通的一段：站 i 到 i + 1 之間，往 dir 的那一股。from 到 to 是秒 */
export interface Closure { i: number; dir: Dir; from: number; to: number }
/** 一次放幾班：[往 dir, 反方向]。null 是不輪流，往 dir 的車等到通車 */
export type Turns = [number, number] | null;
/** 展開後的班表 */
export interface Spread { trains: Train[]; links: Link[]; period: number }

/** 【可以選的放法】平均放、往不通的方向多放、往另一邊多放 */
export const WAYS: [number, number][] = [[3, 3], [3, 1], [1, 3]];
export const sameTurns = (a: Turns | undefined, b: Turns | undefined) => String(a ?? '') === String(b ?? '');
/** 這一刻輪到哪個方向走單線；沒有車在裡面是 0 */
export function holder(trains: Train[], a: number, z: number, t: number): Dir | 0 {
  return trains.find((v) => v.run.some((c, r) => { const n = v.run[r + 1]; return n && Math.min(c.i, n.i) >= a && Math.max(c.i, n.i) <= z && c.dep <= t && t < n.dep; }))?.dir ?? 0;
}

const SPAN = 5, BEFORE = 2; // 【展開幾小時】其中幾小時在事件之前
export const CLEAR = 60; // 【換方向】前一個方向的車全部離開後，再等幾秒
export const REACH = 7; // 【區段最長幾站】兩端的設備離得更遠時，輪一次太久，不開放

/** 兩端最近、能換到對向正線的地方：橫渡線、袋狀軌或機廠。回傳區段兩端的站；缺的一端是 null */
export function sectionOf(line: Line, plan: Plan, i: number): { a: number | null; z: number | null; ok: boolean } {
  const { points, depot } = plan.hardware, at = Object.keys(points).map(Number), n = line.stations.length;
  const south = [...at.filter((k) => k < i), ...depot.filter((d) => d <= i)], north = [...at.filter((k) => k > i).map((k) => k + 1), ...depot.filter((d) => d > i)].filter((k) => k < n);
  const a = south.length ? Math.max(...south) : null, z = north.length ? Math.min(...north) : null;
  return { a, z, ok: a !== null && z !== null && z - a <= REACH };
}

/** 展開成好幾個小時，每班車的時刻是實際的秒數，不再重複 */
function spread(trains: Train[], links: Link[]): Spread {
  const at = new Map<string, number>(), out: Train[] = [], from: { k: number; h: number }[] = [];
  trains.forEach((t, k) => { const first = Math.floor(t.run[0].dep / HOUR); for (let h = -BEFORE; h < SPAN - BEFORE; h++) { const by = (h - first) * HOUR; at.set(`${k}:${h}`, out.length); from.push({ k, h }); out.push({ ...t, run: t.run.map((c) => ({ ...c, arr: c.arr + by, dep: c.dep + by })) }); } });
  const wrap = (h: number) => ((h + BEFORE) % SPAN + SPAN) % SPAN - BEFORE;
  return { trains: out, period: SPAN * HOUR, links: from.map(({ k }, x) => { const { next, wait } = links[k]; return next === null ? links[k] : { next: at.get(`${next}:${wrap(Math.floor((out[x].run.at(-1)!.arr + wait + 0.5) / HOUR))}`)!, wait }; }) };
}

/** 從故障開始逐班計算，直到恢復正常；消化不完時回傳 null */
export function takeTurns(line: Line, plan: Plan & { services: Service[] }, trains: Train[], links: Link[], c: Closure, turns: Turns, p: Params): Spread | null {
  const s = spread(trains, links), sect = sectionOf(line, plan, c.i), dirs: Dir[] = [c.dir, -c.dir as Dir];
  if (turns && !sect.ok) return null;
  const a = turns ? sect.a! : c.i, z = turns ? sect.z! : c.i + 1;
  /** 各方向經過這一段的車：在第 r 站開進去，到第 q 站離開 */
  const lists = dirs.map((d) => s.trains.flatMap((t, k) => {
    if (t.dir !== d) return [];
    const here = t.run.flatMap((x, n) => (n < t.run.length - 1 && Math.min(x.i, t.run[n + 1].i) >= a && Math.max(x.i, t.run[n + 1].i) <= z ? [n] : []));
    return here.length ? [{ k, r: here[0], q: here.at(-1)! + 1 }] : [];
  }).sort((x, y) => s.trains[x.k].run[x.r].dep - s.trains[y.k].run[y.r].dep));
  /** 已經排定的順序；d 是哪個方向，after 是要等對向的哪一班離開 */
  const order: { k: number; r: number; q: number; d: number }[] = [], next = [0, 0];
  let now = 0, sent = 0;
  const gate: Gate = (late) => {
    const enter = (x: { k: number; r: number }) => s.trains[x.k].run[x.r].dep + late[x.k][x.r], leave = (x: { k: number; q: number }) => s.trains[x.k].run[x.q].arr + late[x.k][x.q - 1];
    const push = (x: { k: number; r: number }, t: number) => { const by = t - enter(x); if (by <= 0.01) return false; late[x.k][x.r] += by; return true; };
    if (!turns) { let moved = false; for (const x of lists[0]) if (enter(x) >= c.from && enter(x) < c.to - 0.5) moved = push(x, c.to) || moved; return moved; }
    // 先確認排好的順序仍然成立
    for (let n = 1; n < order.length; n++) for (let m = n - 1; m >= 0; m--) if (order[m].d !== order[n].d) { if (enter(order[n]) >= c.from && enter(order[n]) < c.to && push(order[n], Math.min(c.to, leave(order[m]) + CLEAR))) return true; break; }
    for (;;) {
      const head = [0, 1].map((d) => { const x = lists[d][next[d]]; return x && enter(x) < c.to ? { ...x, d } : null; });
      if (!head[0] && !head[1]) return false;
      const early = head.filter((x) => x && enter(x) < c.from).sort((x, y) => enter(x!) - enter(y!))[0];
      let pick = early;
      if (!pick) {
        /** 最早能開進去的時刻：對向最後一班離開後 */
        const free = (d: number) => { const last = order.findLast((x) => x.d !== d); return last ? leave(last) + CLEAR : -Infinity; };
        const at = head.map((x) => (x ? Math.max(enter(x), free(x.d)) : Infinity)), other = 1 - now;
        const swap = at[other] < Infinity && (at[now] === Infinity || (sent >= turns[now] ? at[other] <= at[now] + (order.length ? Math.max(0, leave(order.at(-1)!) + CLEAR - at[now]) : 0) : at[other] < at[now]));
        if (swap) { now = other; sent = 0; } else if (sent >= turns[now]) sent = 0;
        pick = head[now]!; sent++;
      }
      order.push(pick!); next[pick!.d]++;
      if (!early) { const last = order.slice(0, -1).findLast((x) => x.d !== pick!.d); if (last && push(pick!, Math.min(c.to, leave(last) + CLEAR))) return true; }
    }
  };
  const l = delayed(line, plan, s.trains, null, p, { period: s.period, links: s.links, gate });
  return l && { ...s, trains: l, links: s.links.map((x, k) => (x.next === null ? x : { next: x.next, wait: (((l[x.next].run[0].dep - l[k].run.at(-1)!.arr) % s.period) + s.period) % s.period })) };
}
