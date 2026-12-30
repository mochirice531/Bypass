import type { Assignment, Dir, Line, Plan, Stop, Train } from './types.ts';
import { HOUR, type Params } from './params.ts';
import { ratioAt } from './cars.ts';
import { ahead, forksOf, linked, meetOf, parentOf, pathOf, stopsAt } from './route.ts';
import { circles, reroute } from './ring.ts';
import { rotate } from './rotation.ts';
import { mateLinks } from './mates.ts';

const SAMPLE = 150; // 每 2.5 分鐘一批旅客
const KEEP = 9; // 每批旅客最多比較幾種走法
const CROSS = 16; // 跨兩條線的旅客，最多比較幾種走法。只留 8 種會少算一成多坐直通車的人，16 種和 60 種差 3% 以內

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
  if (!line.ring) return assignTree(line, od, plan, trains, p, iters);
  // 環狀線：先把起訖改寫成剪開之後的編號，算完再寫回原本的起訖
  const { flat, over, trips, twice } = reroute(line, od), r = assignTree(line, flat, plan, trains, p, iters, over), [a, b] = r, of = (o: number, q: number) => a.time[o][q] || b.time[o][q];
  const time = trips.map(({ o, q, trip: { legs, over } }) => { const l = over ? [of(o, q)] : legs.map(([f, t]) => of(f, t)); return l.every((v) => v > 0) ? l.reduce((x, y) => x + p.transferTime + y) : 0; });
  trips.forEach(({ o, q }, k) => { a.time[o][q] = b.time[o][q] = time[k]; });
  b.riders -= twice;
  return r;
}
/** over 是環狀線上繞過剪開處的人，見 ring.ts */
function assignTree(line: Line, od: number[][], plan: Plan, trains: Train[], p: Params, iters?: number, over?: [number[][], number[][]]): [Assignment, Assignment] {
  const both = (inn: number[][], out: number[][]) => ([line.peakDir, -line.peakDir] as Dir[]).map((dir, k) => assign(line, dir > 0 ? out : inn, plan, trains, dir, p, k ? 8 : iters, over?.[dir > 0 ? 0 : 1])) as [Assignment, Assignment];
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
  // 有車從一條支線直接開到另一條：在那一站換方向的人，兩段放在一起分配，才能坐在車上不下來
  const links = mateLinks(plan, trains), hub = links.length ? plan.services.find((s) => s.mate)!.from : -1, pairs = od.map((r) => r.map(() => 0));
  for (const [o, h, q] of split) if (h === hub) pairs[o][q] = od[o][q];
  const near = hub >= 0 && split.some(([, h]) => h === hub) ? { line, plan, trains, p, at: hub, k: 1 } : null, t = near && assignLinked({ ...near, od: inn }, { ...near, od: out }, pairs, links)(iters);
  if (t) { t.a.stay = t.stay[0]; t.b.stay = t.stay[1]; t.a.across = { direct: t.cross.direct, change: t.cross.change }; }
  const r: [Assignment, Assignment] = !t ? both(inn, out) : line.peakDir > 0 ? [t.b, t.a] : [t.a, t.b], [a, b] = line.peakDir > 0 ? [r[1], r[0]] : r;
  a.stranded += lost; b.riders -= twice;
  if (t) for (const [o, h, q] of split) if (h === hub && t.cross.time[o][q]) a.time[o][q] = b.time[o][q] = t.cross.time[o][q];
  for (const [o, h, q] of split) if (!a.time[o][q]) a.time[o][q] = b.time[o][q] = a.time[o][h] + p.transferTime + b.time[h][q];
  return r;
}

/** 一條線往一個方向的列車，用來找走法 */
interface Net {
  /** 每班車離開各站時的定員，索引和 load 相同 */ cap: Float64Array;
  line: Line; plan: Plan; dir: Dir; p: Params; n: number; tr: Train[]; at: (Stop | undefined)[][];
  /** 往 dir 的車經過 a 之後會不會到 b；每班車在各站的下一站，索引和 load 相同 */ fwd: Uint8Array; after: Int32Array;
  /** 從 o 到 q 的走法，t0 是走到月台的時刻。l 是兩段車的 [第幾班, 上車站, 下車站]，沒有第二段時是 -1 */ routes: (o: number, q: number, t0: number) => Way[];
  /** 已經坐在第 k 班車上，dep 是這班車離開 o 的時刻，接下來怎麼到 q */ onward: (k: number, o: number, q: number, dep: number) => Way[];
  /** 環狀線：繞過剪開處的走法。坐在一直繞的車上不必下車 */ around?: (o: number, q: number, t0: number) => Way[];
}
/** 加上旅客，準備好就可以反覆分配 */
interface Part extends Net {
  od: number[][]; gO: number[]; gQ: number[]; gW: number[]; gS: number[]; cTime: number[]; legs: Int32Array; fix: Float64Array; stranded: number;
}
interface Way { arr: number; fix: number; l: number[] }

/** 旅客在旅行時間與擁擠之間取捨，反覆調整到分布穩定。只處理往 dir 直接到得了的起訖 */
export const assign = (line: Line, od: number[][], plan: Plan, trains: Train[], dir: Dir, p: Params, iters = 24, over?: number[][]): Assignment => { const part = board(netOf(line, plan, trains, dir, p), over ? od.map((r, o) => r.map((v, q) => (over[o][q] || (ahead(line, o, q, dir) ? v : 0)))) : od); return report(part, spread([part], null, iters)[0]); };

function netOf(line: Line, plan: Plan, trains: Train[], dir: Dir, p: Params): Net {
  const n = line.stations.length, tr = trains.filter((t) => t.dir === dir), S = plan.services.length;
  const at: (Stop | undefined)[][] = tr.map((t) => { const a: (Stop | undefined)[] = []; t.run.forEach((r) => (a[r.i] = r)); return a; });
  const same = new Set(plan.hardware.platform); // 走到對面就能換車的站
  const fwd = Uint8Array.from({ length: n * n }, (_, x) => Number(ahead(line, Math.floor(x / n), x % n, dir))), after = new Int32Array(tr.length * n);
  tr.forEach((t, k) => t.run.forEach((r, x) => { if (x) after[k * n + t.run[x - 1].i] = k * n + r.i; }));
  const cap = Float64Array.from({ length: tr.length * n }, (_, x) => p.capacity * ratioAt(line, plan.services[tr[Math.floor(x / n)].service], x % n, dir));
  const halt = plan.services.map((s) => line.stations.map((_, i) => stopsAt(s, i, line)));
  // 各車種、各站的發車表
  const table: { dep: number; k: number }[][][] = plan.services.map((_, s) => Array.from({ length: n }, (_, i) =>
    tr.flatMap((t, k) => (t.service === s && at[k][i]?.stops ? [{ dep: ((at[k][i]!.dep % HOUR) + HOUR) % HOUR, k }] : [])).sort((a, b) => a.dep - b.dep)));
  /** t 之後第 skip 班：回傳列車與實際發車時刻 */
  const next = (s: number, i: number, t: number, skip = 0) => {
    const l = table[s][i];
    if (!l.length) return null;
    const base = Math.floor(t / HOUR), m = t - base * HOUR;
    let x = 0;
    while (x < l.length && l[x].dep < m) x++;
    x += skip;
    return { k: l[x % l.length].k, dep: (base + Math.floor(x / l.length)) * HOUR + l[x % l.length].dep };
  };
  const hubs = hubsOf(line, plan);

  /** 坐 s 從 o 到 q，可以在哪一站換哪一種車。同一對起訖會連續問很多次，記住上一次的 */
  const swaps = plan.services.map(() => ({ at: -1, l: [] as number[] }));
  const swapsOf = (s: number, o: number, q: number) => {
    const m = swaps[s];
    if (m.at !== o * n + q) { m.at = o * n + q; m.l = []; for (let y = 0; y < S; y++) if (halt[y][q]) for (const h of hubs[s][y]) if (fwd[o * n + h] && fwd[h * n + q]) m.l.push(y, h); }
    return m.l;
  };
  /** 坐第 k 班車從 o 出發，a 是離開的時刻、wait 是等了幾秒：直接到 q，或在中途換一次車 */
  const from = (c: Way[], s: number, k: number, o: number, q: number, a: number, wait: number) => {
    const A = at[k], dO = A[o]!.dep;
    if (A[q]?.stops) c.push({ arr: a + A[q]!.arr - dO, fix: wait, l: [k, o, q, -1, 0, 0] });
    const l = swapsOf(s, o, q);
    for (let x = 0; x < l.length; x += 2) {
      const y = l[x], h = l[x + 1];
      const arr = a + A[h]!.arr - dO, b = next(y, h, arr + (same.has(h) ? p.sameTime : p.transferTime));
      if (!b) continue;
      c.push({ arr: b.dep + at[b.k][q]!.arr - at[b.k][h]!.dep, fix: wait + b.dep - arr + (same.has(h) ? p.samePenalty : p.transferPenalty), l: [k, o, h, b.k, h, q] });
    }
  };
  const routes: Net['routes'] = (o, q, t0) => {
    const c: Way[] = [];
    for (let s = 0; s < S; s++) for (let u = 0; u < 2; u++) {
      const a = next(s, o, t0, u);
      if (!a) break;
      from(c, s, a.k, o, q, a.dep, a.dep - t0);
    }
    return c;
  };
  const onward: Net['onward'] = (k, o, q, dep) => { const c: Way[] = []; from(c, tr[k].service, k, o, q, dep, 0); return c; };
  if (!line.ring) return { cap, line, plan, dir, p, n, tr, at, fwd, after, routes, onward };
  const [end, start] = dir > 0 ? [line.ring[1], line.ring[0]] : line.ring, links = rotate(line, plan, tr, p);
  const around: Net['around'] = (o, q, t0) => {
    const c: Way[] = [];
    for (let s = 0; s < S; s++) for (let u = 0; u < 2; u++) {
      const a = next(s, o, t0, u);
      if (!a) break;
      const A = at[a.k], ride = A[end], { next: on, wait } = links[a.k];
      if (!ride?.stops) break;
      const arr = a.dep + ride.arr - A[o]!.dep, fix = a.dep - t0, go = (k: number, dep: number, cost: number) => c.push({ arr: dep + at[k][q]!.arr - at[k][start]!.dep, fix: fix + dep - arr + cost, l: [a.k, o, end, k, start, q] });
      if (circles(line, tr[a.k]) && on !== null && at[on][q]?.stops) go(on, arr + wait, 0);
      for (let y = 0; y < S; y++) if (halt[y][start] && halt[y][q]) { const b = next(y, start, arr + p.transferTime); if (b && b.k !== on) go(b.k, b.dep, p.transferPenalty); }
    }
    return c;
  };
  return { cap, line, plan, dir, p, n, tr, at, fwd, after, routes, onward, around };
}

function board(net: Net, od: number[][], step = SAMPLE): Part {
  const { n, fwd, routes, around } = net;
  const gO: number[] = [], gQ: number[] = [], gW: number[] = [], gS: number[] = [0];
  const cFix: number[] = [], cTime: number[] = [], leg: number[] = []; // leg：k1,a1,b1,k2,a2,b2
  const top: Way[] = [];
  let stranded = 0;
  for (let o = 0; o < n; o++) for (let q = 0; q < n; q++) {
    if ((!fwd[o * n + q] && !around) || od[o][q] <= 0) continue;
    for (let t0 = jitter(o, q); t0 < HOUR; t0 += step) {
      const c = fwd[o * n + q] ? routes(o, q, t0) : around!(o, q, t0);
      if (!c.length) { stranded += (od[o][q] * step) / HOUR; continue; }
      // 只要最早到的前幾種，不必整批排序。一樣好的，先找到的排前面
      let m = 0;
      for (const x of c) {
        let k = m;
        while (k && (x.arr < top[k - 1].arr || (x.arr === top[k - 1].arr && x.fix < top[k - 1].fix))) k--;
        if (k === KEEP) continue;
        if (m < KEEP) m++;
        for (let z = m - 1; z > k; z--) top[z] = top[z - 1];
        top[k] = x;
      }
      for (let k = 0; k < m; k++) { const { fix, arr, l } = top[k]; cFix.push(fix); cTime.push(arr - t0); leg.push(l[0], l[1], l[2], l[3], l[4], l[5]); }
      gO.push(o); gQ.push(q); gW.push((od[o][q] * step) / HOUR); gS.push(cFix.length);
    }
  }
  return { ...net, od, gO, gQ, gW, gS, cTime, legs: Int32Array.from(leg), fix: Float64Array.from(cFix), stranded };
}
const jitter = (o: number, q: number) => ((o * 7 + q * 13) % 15) * 10;

/** 跨兩條線的旅客：在第一條線坐到跨線的站，再到第二條線。legs 是四段車，前兩段在第一條線 */
interface Cross {
  at: [number, number]; /** 兩條線各自的客流倍率 */ k: [number, number]; G: number; gO: Int32Array; gQ: Int32Array; gW: Float64Array; gS: Int32Array; fix: Float64Array; legs: Int32Array;
  /** 在第一條線、第二條線各花幾秒 */ secs: Float64Array;
  /** 坐第幾班直通車跨過去（第二條線的編號），換車的是 -1 */ stay: Int32Array;
}
interface Spread { load: Float64Array; on: Float64Array; off: Float64Array; time: number[][]; /** 每班車上跨過去的人 */ stay: Float64Array; cross?: CrossSums }
/** [第一條線的站][第二條線的站] 的人數與總秒數 */
interface CrossSums { near: number[][]; far: number[][]; people: number[][]; direct: number }

const cumOf = ({ tr, n, p, cap }: Part, load: Float64Array, cum: Float64Array) => {
  for (let k = 0; k < tr.length; k++) {
    let v = 0;
    const run = tr[k].run;
    cum[k * n + run[0].i] = 0;
    for (let r = 0; r < run.length - 1; r++) {
      const ratio = load[k * n + run[r].i] / cap[k * n + run[r].i];
      v += (run[r + 1].arr - run[r].dep + run[r].dep - (r ? run[r].arr : run[r].dep)) * (1 + p.crowdWeight * Math.max(0, ratio - p.crowdStart));
      cum[k * n + run[r + 1].i] = v;
    }
  }
};
/** 感受到的時間最短的走法 */
function bestCross(x: Cross, g: number, [m0, m1]: Float64Array[], [n0, n1]: number[]) {
  let best = -1, bc = Infinity;
  for (let c = x.gS[g]; c < x.gS[g + 1]; c++) {
    let v = x.fix[c];
    for (let l = c * 12; l < c * 12 + 6; l += 3) if (x.legs[l] >= 0) v += m0[x.legs[l] * n0 + x.legs[l + 2]] - m0[x.legs[l] * n0 + x.legs[l + 1]];
    for (let l = c * 12 + 6; l < c * 12 + 12; l += 3) if (x.legs[l] >= 0) v += m1[x.legs[l] * n1 + x.legs[l + 2]] - m1[x.legs[l] * n1 + x.legs[l + 1]];
    if (v < bc) { bc = v; best = c; }
  }
  return best;
}
interface Far extends Way { stay: number }
const zeros = (a: number, b: number) => Array.from({ length: a }, () => new Array<number>(b).fill(0));

/** 全部旅客一起反覆調整。只有一條線時 cross 是 null */
function spread(parts: Part[], cross: Cross | null, iters: number, known?: Float64Array[]): Spread[] {
  const N = parts.map((q) => q.n), out: Spread[] = parts.map(({ n, tr: { length: T } }) => ({ load: new Float64Array(T * n), on: new Float64Array(T * n), off: new Float64Array(T * n), time: zeros(n, n), stay: new Float64Array(T) }));
  const cums = parts.map(({ n, tr }) => new Float64Array(tr.length * n)), sums = cross && { near: zeros(N[0], N[1]), far: zeros(N[0], N[1]), people: zeros(N[0], N[1]), direct: 0 };
  // 列車已經載了多少人時，只替跨線的旅客選一次走法
  if (known) out.forEach((v, w) => v.load.set(known[w]));
  for (let it = 0; it < iters; it++) {
    const a = 1 / (it + 1), final = it === iters - 1, news = parts.map(({ n, tr: { length: T } }) => ({ load: new Float64Array(T * n), on: new Float64Array(T * n), off: new Float64Array(T * n), stay: new Float64Array(T) }));
    parts.forEach((part, w) => {
      const { n, legs, fix, gO, gQ, gW, gS, cTime, after } = part, cum = cums[w], { load: fresh, on: freshOn, off: freshOff } = news[w], { time, load } = out[w];
      cumOf(part, load, cum);
      if (!known) for (let g = 0; g < gO.length; g++) {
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
    });
    if (cross && sums) {
      let direct = 0;
      if (final) for (let g = 0; g < cross.G; g++) sums.people[cross.gO[g]][cross.gQ[g]] += cross.gW[g];
      for (const m of [sums.near, sums.far]) for (const r of m) for (let q = 0; q < r.length; q++) r[q] *= 1 - a;
      for (let g = 0; g < cross.G; g++) {
        const best = bestCross(cross, g, cums, N), raw = cross.gW[g], m = cross.stay[best];
        for (let e = 0; e < 4; e++) {
          const l = best * 12 + e * 3, k = cross.legs[l], w = e >> 1;
          if (k < 0) continue;
          const v = raw * cross.k[w], row = k * N[w], end = row + cross.legs[l + 2], f = news[w], { after } = parts[w];
          f.on[row + cross.legs[l + 1]] += v; f.off[end] += v;
          for (let i = row + cross.legs[l + 1]; i !== end; i = after[i]) f.load[i] += v;
          if (m >= 0 && (w ? cross.legs[l + 1] : cross.legs[l + 2]) === cross.at[w]) f.stay[k] += v;
        }
        if (m >= 0) direct += raw;
        sums.near[cross.gO[g]][cross.gQ[g]] += cross.secs[best * 2] * raw * a; sums.far[cross.gO[g]][cross.gQ[g]] += cross.secs[best * 2 + 1] * raw * a;
      }
      sums.direct += (direct - sums.direct) * a;
    }
    out.forEach((v, w) => {
      const f = news[w];
      for (let x = 0; x < v.load.length; x++) { v.load[x] += (f.load[x] - v.load[x]) * a; v.on[x] += (f.on[x] - v.on[x]) * a; v.off[x] += (f.off[x] - v.off[x]) * a; }
      for (let k = 0; k < v.stay.length; k++) v.stay[k] += (f.stay[k] - v.stay[k]) * a;
    });
  }
  if (sums) out[0].cross = sums;
  return out;
}

function report({ line, plan, dir, cap, od, n, tr, at, gW, stranded }: Part, { load, on, off, time, stay }: Spread, /** 跨線的站 */ hub = -1): Assignment {
  // load 以「離開的站」記錄；換成區間 i→i+1（有支線時是 i+1 站的上游→i+1）
  const crowd = plan.services.map((_, s) => Array.from({ length: n - 1 }, (_, sec) => {
    const up = parentOf(line, sec + 1), from = dir > 0 ? up : sec + 1, to = dir > 0 ? sec + 1 : up;
    let sum = 0, cnt = 0, full = 1;
    tr.forEach((t, k) => { if (t.service === s && at[k][from] && at[k][to]) { sum += load[k * n + from]; full = cap[k * n + from]; cnt++; } });
    return cnt ? (sum / cnt / full) * 100 : null;
  }));
  const exchange = plan.services.map((_, s) => {
    const ks = tr.flatMap((t, k) => (t.service === s ? [k] : []));
    return Array.from({ length: n }, (_, i) => ks.reduce((a, k) => a + on[k * n + i] + off[k * n + i] - (i === hub ? stay[k] : 0), 0) / Math.max(1, ks.length));
  });
  let riders = 0;
  for (let g = 0; g < gW.length; g++) riders += gW[g];
  for (let o = 0; o < n; o++) for (let q = 0; q < n; q++) if (time[o][q]) time[o][q] /= od[o][q];
  const row = (v: Float64Array) => tr.map((_, k) => [...v.subarray(k * n, k * n + n)]);
  return { crowd, exchange, on: row(on), off: row(off), riders, stranded, time };
}

/** 【換到另一條線要走幾秒】從這條線的月台走到另一條線的月台 */
export const WALK = 60;
/** 一條線的列車與旅客。at 是跨線的站，k 是這條線的客流倍率（od 已經乘過） */
export interface Side { line: Line; od: number[][]; plan: Plan; trains: Train[]; p: Params; at: number; k: number }
/** 跨線旅客的成效 */
export interface CrossResult { /** [第一條線的站][第二條線的站] 平均幾秒 */ time: number[][]; people: number[][]; direct: number; change: number }

/**
 * 跨線旅客的走法。在第一條線往站號遞減方向坐到跨線的站，再往第二條線站號遞增的方向。
 * 坐在直通車上可以直接過去，link[k] 是第一條線第 k 班接到第二條線的第幾班與停幾秒；其他人走過去換車。
 */
function crossing(a: Net, b: Net, at: [number, number], k: [number, number], pairs: number[][], link: Map<number, { k: number; wait: number }>, step = SAMPLE): Cross {
  let all = 0;
  for (const r of pairs) for (const v of r) if (v > 0) all++;
  const size = all * Math.ceil(HOUR / step), most = size * CROSS, x: Cross = { at, k, G: 0, gO: new Int32Array(size), gQ: new Int32Array(size), gW: new Float64Array(size), gS: new Int32Array(size + 1), fix: new Float64Array(most), legs: new Int32Array(most * 12), secs: new Float64Array(most * 2), stay: new Int32Array(most) };
  const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR, first = new Map<number, Way[]>(), then = new Map<number, Far[]>();
  const sort = <T extends Way>(l: T[]) => l.sort((u, v) => u.arr - v.arr || u.fix - v.fix);
  const last = (w: Way) => (w.l[3] >= 0 ? w.l[3] : w.l[0]);
  const near = (o: number, t0: number) => { const key = o * HOUR + t0; let l = first.get(key); if (!l) first.set(key, (l = sort(a.routes(o, at[0], t0)).filter((w, n) => n < CROSS || link.has(last(w))))); return l; };
  /** 第一條線的第 k 班到站後，怎麼到 q。時刻從這班車到站算起 */
  const far = (k: number, q: number) => {
    const key = k * b.n + q, old = then.get(key);
    if (old) return old;
    const t = mod(a.at[k][at[0]]!.arr), on = link.get(k), l = b.routes(at[1], q, t + WALK).map((w) => ({ ...w, arr: w.arr - t, fix: w.fix + WALK + b.p.transferPenalty, stay: -1 })) as Far[];
    if (on) for (const w of b.onward(on.k, at[1], q, t + on.wait)) l.push({ ...w, arr: w.arr - t, fix: w.fix + on.wait, stay: on.k });
    // 直通車的走法一定留著
    const keep = sort(l).filter((w, n) => n < CROSS || w.stay >= 0);
    then.set(key, keep);
    return keep;
  };
  // 每批旅客只留最早到的幾種走法，照順序插入，不必全部排序。最早到的直通車另外記住，被擠掉時換掉最後一種
  interface Pair { arr: number; fix: number; f: Way; s: Far }
  const cs: Pair[] = [];
  let at0 = 0;
  pairs.forEach((r, o) => r.forEach((v, q) => {
    if (!(v > 0)) return;
    for (let t0 = jitter(o, q); t0 < HOUR; t0 += step) {
      cs.length = 0;
      let ride = null as Pair | null;
      for (const f of near(o, t0)) for (const s of far(last(f), q)) {
        const arr = f.arr + s.arr, fix = f.fix + s.fix;
        if (s.stay >= 0 && (!ride || arr < ride.arr || (arr === ride.arr && fix < ride.fix))) ride = { arr, fix, f, s };
        let z = cs.length;
        while (z && (cs[z - 1].arr > arr || (cs[z - 1].arr === arr && cs[z - 1].fix > fix))) z--;
        if (z >= CROSS) continue;
        cs.splice(z, 0, { arr, fix, f, s });
        if (cs.length > CROSS) cs.pop();
      }
      if (ride && cs.every((c) => c.s.stay < 0)) cs[Math.min(cs.length, CROSS - 1)] = ride;
      for (const { arr, fix, f, s } of cs) {
        x.fix[at0] = fix; x.stay[at0] = s.stay; x.secs[at0 * 2] = f.arr - t0; x.secs[at0 * 2 + 1] = arr - f.arr;
        for (let e = 0; e < 6; e++) { x.legs[at0 * 12 + e] = f.l[e]; x.legs[at0 * 12 + 6 + e] = s.l[e]; }
        at0++;
      }
      x.gO[x.G] = o; x.gQ[x.G] = q; x.gW[x.G++] = (v * step) / HOUR; x.gS[x.G] = at0;
    }
  }));
  return x;
}
/** 兩段都有車可以搭的跨線旅客，照兩條線各自的站號排成表；其餘的留在各自的路線裡，算成搭不到車 */
const usable = (a: Net, b: Net, at: [number, number], pairs: number[][]) => pairs.map((r, o) => (r.some((v) => v > 0) && a.routes(o, at[0], 0).length ? r.map((v, q) => (v > 0 && b.routes(at[1], q, 0).length ? v : 0)) : r.map(() => 0)));
const resultOf = ({ near, far, people, direct }: CrossSums): CrossResult => ({ people, time: people.map((r, o) => r.map((v, q) => (v ? (near[o][q] + far[o][q]) / v : 0))), direct, change: people.flat().reduce((s, v) => s + v, 0) - direct });

/**
 * 有直通車時，把第一條線往跨線站的方向（站號遞減）和第二條線離開跨線站的方向（站號遞增）放在一起分配。
 * pairs[o][q] 是跨線旅客的原始人數，還沒乘上倍率。
 * 跨線的旅客本來就含在兩條線的 od 裡，先拿出來改成一趟，算完再加回去，所以兩條線的人次與沒有直通車時相同。
 */
export function assignLinked(a: Side, b: Side, pairs: number[][], links: { arrive: number; leave: number; wait: number }[], /** 只抽少數旅客，用來估停車秒數 */ rough = false) {
  const step = rough ? 3 * SAMPLE : SAMPLE;
  const at: [number, number] = [a.at, b.at], na = netOf(a.line, a.plan, a.trains, -1, a.p), nb = netOf(b.line, b.plan, b.trains, 1, b.p), go = usable(na, nb, at, pairs), sum = (l: number[]) => l.reduce((s, x) => s + x, 0);
  const outOf = go.map((r) => sum(r) * a.k), into = b.od.map((_, q) => go.reduce((s, r) => s + r[q], 0) * b.k);
  const one = board(na, a.od.map((r, o) => r.map((v, q) => (q === at[0] ? Math.max(0, v - outOf[o]) : v))), step), two = board(nb, b.od.map((r, o) => (o === at[1] ? r.map((v, q) => Math.max(0, v - into[q])) : r)), step);
  // 第幾班改成「這個方向的第幾班」
  const nth = (l: Train[], dir: Dir, k: number) => l.slice(0, k).filter((t) => t.dir === dir).length;
  const cross = crossing(na, nb, at, [a.k, b.k], go, new Map(links.map((l) => [nth(a.trains, -1, l.arrive), { k: nth(b.trains, 1, l.leave), wait: l.wait }])), step);
  /** 準備好之後，可以先粗算幾輪，再仔細算 */
  return (iters = 24): Shared => {
    const [u, v] = spread([one, two], cross, iters), ra = report(one, u, at[0]), rb = report(two, v, at[1]), { near, far } = u.cross!;
    // 加回跨線的旅客：人次，以及在這條線上花的時間
    outOf.forEach((w, o) => { if (w) ra.time[o][at[0]] = (ra.time[o][at[0]] * one.od[o][at[0]] + sum(near[o]) * a.k) / (one.od[o][at[0]] + w); });
    into.forEach((w, q) => { if (w) rb.time[at[1]][q] = (rb.time[at[1]][q] * two.od[at[1]][q] + far.reduce((s, r) => s + r[q], 0) * b.k) / (two.od[at[1]][q] + w); });
    ra.riders += sum(outOf); rb.riders += sum(into);
    return { a: ra, b: rb, stay: [[...u.stay], [...v.stay]], cross: resultOf(u.cross!) };
  };
}
/** stay：兩條線各班車（這個方向的第幾班）坐著跨過去的人 */
export interface Shared { a: Assignment; b: Assignment; stay: [number[], number[]]; cross: CrossResult }

/** 沒有直通車時，跨線的旅客要多久：列車載了多少人已知，只替這些人各選一次走法。load 是各班車離開各站時的人數 */
export function crossTimes(a: Side, b: Side, pairs: number[][], load: [number[][], number[][]]): CrossResult {
  const na = netOf(a.line, a.plan, a.trains, -1, a.p), nb = netOf(b.line, b.plan, b.trains, 1, b.p), at: [number, number] = [a.at, b.at], none = (l: number[][]) => l.map((r) => r.map(() => 0));
  const [u] = spread([board(na, none(a.od)), board(nb, none(b.od))], crossing(na, nb, at, [a.k, b.k], usable(na, nb, at, pairs), new Map()), 1, load.map((l) => Float64Array.from(l.flat())));
  return resultOf(u.cross!);
}
