import type { Assignment, Dir, Line, Plan, Stop, Train } from './types.ts';
import { HOUR, type Params } from './params.ts';
import { ahead, forksOf, linked, meetOf, parentOf, pathOf, stopsAt } from './route.ts';

const SAMPLE = 150; // 每 2.5 分鐘一批旅客
const KEEP = 9; // 每批旅客最多比較幾種走法

/** 值得換車的站，[車種][車種]：其中一種車不停全部車站時的共同停靠站，或任一種車的起訖站；開往不同支線時，再加上分開前最後一個共同停靠站 */
const hubsOf = (line: Line, plan: Plan) => plan.services.map((a, x) => plan.services.map((b, y) => {
  if (x === y) return [];
  const both = line.stations.map((_, i) => i).filter((i) => stopsAt(a, i, line) && stopsAt(b, i, line)), last = line.parent && ![a.to, b.to].includes(meetOf(line, a.to, b.to)) ? both.at(-1) : undefined;
  return both.filter((i) => a.skip.length > 0 || b.skip.length > 0 || i === last || [a.from, a.to, b.from, b.to].includes(i));
}));

/**
 * 兩個方向的旅客，依序是主要方向、反方向。
 * 起訖在不同支線的人先搭到分岔站（沒有車停時是再往前的站），再換反方向的車：兩段各算一次上下車，人次與搭不到車的人只記在往站號遞減方向的那一邊，time 兩邊都有。
 */
export function assignBoth(line: Line, od: number[][], plan: Plan, trains: Train[], p: Params, iters?: number): [Assignment, Assignment] {
  const both = (inn: number[][], out: number[][]) => ([line.peakDir, -line.peakDir] as Dir[]).map((dir, k) => assign(line, dir > 0 ? out : inn, plan, trains, dir, p, k ? 8 : iters)) as [Assignment, Assignment];
  if (!forksOf(line).length) return both(od, od);
  const S = plan.services, hubs = hubsOf(line, plan), runs = ([1, -1] as Dir[]).map((dir) => S.map((_, s) => trains.some((t) => t.dir === dir && t.service === s)));
  /** 有沒有車能從 o 搭到 q，最多換一次 */
  const can = (o: number, q: number, dir: Dir) => { const go = runs[dir > 0 ? 0 : 1]; return S.some((a, x) => go[x] && stopsAt(a, o, line) && (stopsAt(a, q, line) || S.some((b, y) => go[y] && stopsAt(b, q, line) && hubs[x][y].some((h) => ahead(line, o, h, dir) && ahead(line, h, q, dir))))); };
  const inn = od.map((r) => [...r]), out = od.map((r) => [...r]), split: [number, number, number][] = [];
  let twice = 0, lost = 0;
  od.forEach((r, o) => r.forEach((v, q) => {
    if (v <= 0 || linked(line, o, q)) return;
    const h = pathOf(line, meetOf(line, o, q), 0).find((h) => can(o, h, -1) && can(h, q, 1));
    if (h === undefined) { lost += v; return; }
    inn[o][h] += v; out[h][q] += v; twice += v; split.push([o, h, q]);
  }));
  const r = both(inn, out), [a, b] = line.peakDir > 0 ? [r[1], r[0]] : r;
  a.stranded += lost; b.riders -= twice;
  for (const [o, h, q] of split) a.time[o][q] = b.time[o][q] = a.time[o][h] + p.transferTime + b.time[h][q];
  return r;
}

/** 旅客在旅行時間與擁擠之間取捨，反覆調整到分布穩定。只處理往 dir 直接到得了的起訖 */
export function assign(line: Line, od: number[][], plan: Plan, trains: Train[], dir: Dir, p: Params, iters = 24): Assignment {
  const n = line.stations.length, tr = trains.filter((t) => t.dir === dir), T = tr.length, S = plan.services.length;
  const at: (Stop | undefined)[][] = tr.map((t) => { const a: (Stop | undefined)[] = []; t.run.forEach((r) => (a[r.i] = r)); return a; });
  const same = new Set(plan.hardware.platform); // 走到對面就能換車的站
  /** 往 dir 的車經過 a 之後會不會到 b；每班車在各站的下一站，索引和 load 相同 */
  const fwd = Uint8Array.from({ length: n * n }, (_, x) => Number(ahead(line, Math.floor(x / n), x % n, dir))), after = new Int32Array(tr.length * n);
  tr.forEach((t, k) => t.run.forEach((r, x) => { if (x) after[k * n + t.run[x - 1].i] = k * n + r.i; }));
  const halt = plan.services.map((s) => line.stations.map((_, i) => stopsAt(s, i, line)));
  // 各車種、各站的發車表
  const table: { dep: number; k: number }[][][] = plan.services.map((_, s) => Array.from({ length: n }, (_, i) =>
    tr.flatMap((t, k) => (t.service === s && at[k][i]?.stops ? [{ dep: ((at[k][i]!.dep % HOUR) + HOUR) % HOUR, k }] : [])).sort((a, b) => a.dep - b.dep)));
  /** t 之後第 skip 班：回傳列車與實際發車時刻 */
  const next = (s: number, i: number, t: number, skip = 0) => {
    const l = table[s][i];
    if (!l.length) return null;
    const base = Math.floor(t / HOUR), m = t - base * HOUR;
    let x = l.findIndex((e) => e.dep >= m);
    if (x < 0) x = l.length;
    x += skip;
    return { k: l[x % l.length].k, dep: (base + Math.floor(x / l.length)) * HOUR + l[x % l.length].dep };
  };
  const hubs = hubsOf(line, plan);

  const gO: number[] = [], gQ: number[] = [], gW: number[] = [], gS: number[] = [0];
  const cFix: number[] = [], cTime: number[] = [], leg: number[] = []; // leg：k1,a1,b1,k2,a2,b2
  let stranded = 0;
  for (let o = 0; o < n; o++) for (let q = 0; q < n; q++) {
    if (!fwd[o * n + q] || od[o][q] <= 0) continue;
    const jitter = ((o * 7 + q * 13) % 15) * 10;
    for (let t0 = jitter; t0 < HOUR; t0 += SAMPLE) {
      const c: { arr: number; fix: number; l: number[] }[] = [];
      for (let s = 0; s < S; s++) for (let u = 0; u < 2; u++) {
        const a = next(s, o, t0, u);
        if (!a) break;
        const A = at[a.k], dO = A[o]!.dep;
        if (A[q]?.stops) c.push({ arr: a.dep + A[q]!.arr - dO, fix: a.dep - t0, l: [a.k, o, q, -1, 0, 0] });
        for (let y = 0; y < S; y++) for (const h of hubs[s][y]) {
          if (!fwd[o * n + h] || !fwd[h * n + q] || !halt[y][q]) continue;
          const arr = a.dep + A[h]!.arr - dO, b = next(y, h, arr + (same.has(h) ? p.sameTime : p.transferTime));
          if (!b) continue;
          c.push({ arr: b.dep + at[b.k][q]!.arr - at[b.k][h]!.dep, fix: a.dep - t0 + b.dep - arr + (same.has(h) ? p.samePenalty : p.transferPenalty), l: [a.k, o, h, b.k, h, q] });
        }
      }
      if (!c.length) { stranded += (od[o][q] * SAMPLE) / HOUR; continue; }
      c.sort((x, y) => x.arr - y.arr || x.fix - y.fix);
      for (const x of c.slice(0, KEEP)) { cFix.push(x.fix); cTime.push(x.arr - t0); leg.push(...x.l); }
      gO.push(o); gQ.push(q); gW.push((od[o][q] * SAMPLE) / HOUR); gS.push(cFix.length);
    }
  }

  const G = gO.length, load = new Float64Array(T * n), cum = new Float64Array(T * n), on = new Float64Array(T * n), off = new Float64Array(T * n);
  const legs = Int32Array.from(leg), fix = Float64Array.from(cFix);
  const time = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let it = 0; it < iters; it++) {
    for (let k = 0; k < T; k++) {
      let v = 0;
      const run = tr[k].run;
      cum[k * n + run[0].i] = 0;
      for (let r = 0; r < run.length - 1; r++) {
        const ratio = load[k * n + run[r].i] / p.capacity;
        v += (run[r + 1].arr - run[r].dep + run[r].dep - (r ? run[r].arr : run[r].dep)) * (1 + p.crowdWeight * Math.max(0, ratio - p.crowdStart));
        cum[k * n + run[r + 1].i] = v;
      }
    }
    const fresh = new Float64Array(T * n), freshOn = new Float64Array(T * n), freshOff = new Float64Array(T * n), final = it === iters - 1;
    for (let g = 0; g < G; g++) {
      let best = -1, bc = Infinity;
      for (let c = gS[g]; c < gS[g + 1]; c++) {
        const l = c * 6, k1 = legs[l] * n, k2 = legs[l + 3];
        let v = fix[c] + cum[k1 + legs[l + 2]] - cum[k1 + legs[l + 1]];
        if (k2 >= 0) v += cum[k2 * n + legs[l + 5]] - cum[k2 * n + legs[l + 4]];
        if (v < bc) { bc = v; best = c; }
      }
      const l = best * 6;
      for (let x = 0; x < 6; x += 3) if (legs[l + x] >= 0) { freshOn[legs[l + x] * n + legs[l + x + 1]] += gW[g]; freshOff[legs[l + x] * n + legs[l + x + 2]] += gW[g]; }
      for (let x = 0; x < 6; x += 3) if (legs[l + x] >= 0) { const row = legs[l + x] * n, end = row + legs[l + x + 2], w = gW[g]; for (let i = row + legs[l + x + 1]; i !== end; i = after[i]) fresh[i] += w; }
      if (final) time[gO[g]][gQ[g]] += cTime[best] * gW[g];
    }
    const a = 1 / (it + 1);
    for (let x = 0; x < load.length; x++) { load[x] += (fresh[x] - load[x]) * a; on[x] += (freshOn[x] - on[x]) * a; off[x] += (freshOff[x] - off[x]) * a; }
  }
  // load 以「離開的站」記錄；換成區間 i→i+1（有支線時是 i+1 站的上游→i+1）
  const crowd = plan.services.map((_, s) => Array.from({ length: n - 1 }, (_, sec) => {
    const up = parentOf(line, sec + 1), from = dir > 0 ? up : sec + 1, to = dir > 0 ? sec + 1 : up;
    let sum = 0, cnt = 0;
    tr.forEach((t, k) => { if (t.service === s && at[k][from] && at[k][to]) { sum += load[k * n + from]; cnt++; } });
    return cnt ? (sum / cnt / p.capacity) * 100 : null;
  }));
  const exchange = plan.services.map((_, s) => {
    const ks = tr.flatMap((t, k) => (t.service === s ? [k] : []));
    return Array.from({ length: n }, (_, i) => ks.reduce((a, k) => a + on[k * n + i] + off[k * n + i], 0) / Math.max(1, ks.length));
  });
  let riders = 0;
  for (let g = 0; g < G; g++) riders += gW[g];
  for (let o = 0; o < n; o++) for (let q = 0; q < n; q++) if (time[o][q]) time[o][q] /= od[o][q];
  const row = (v: Float64Array) => tr.map((_, k) => [...v.subarray(k * n, k * n + n)]);
  return { crowd, exchange, on: row(on), off: row(off), riders, stranded, time };
}
