import type { Assignment, Line, Plan, Result, Service, Train } from './types.ts';
import { tuned, type Params } from './params.ts';
import { assignBoth } from './assign.ts';
import { stopsOf } from './edit.ts';
import { buildOD } from './demand.ts';
import { buildTrains, checkTrains, fleetSize } from './schedule.ts';
import { flips, hops, isEnd, slowOnly, stopsAt, within } from './route.ts';
import { ratioAt } from './cars.ts';
import { missingTurns } from './hardware.ts';
import { ringResult } from './ring.ts';
import { loose } from './mates.ts';
import { crossWait } from './mono.ts';
import { price } from './trust.ts';
import type { Level } from '../data/line.ts';

const cache = new Map<string, number[][]>();
export function getOD(line: Line, p: Params) {
  if (line.od) return line.od;
  const key = `${line.id}:${p.demand}:${p.gravityKm}`;
  if (!cache.has(key)) cache.set(key, buildOD(line, p));
  return cache.get(key)!;
}

/** 依人數加權的平均旅行時間（分） */
function meanMinutes(od: number[][], time: number[][], from: number[], to: number[] | null) {
  let s = 0, w = 0;
  for (const o of from) for (let q = 0; q < od.length; q++) if ((!to || to.includes(q)) && time[o][q] > 0) { s += od[o][q] * time[o][q]; w += od[o][q]; }
  return w ? s / w / 60 : 0;
}

/** 色帶順序只影響畫面。計算時一律依 id 排序，避免重新排序後班表跟著變。from 是沿用的班表各車種的停車秒數：夠用就照同一份時刻行駛，不夠的站才延長 */
export function evaluate(line: Line, level: Level, plan: Plan, q: Params, from?: Result['dwell']): Result {
  const p = tuned(plan.hardware, q), order = orderOf(plan); plan = loose(line, plan);
  return restore(order, settle(line, level, sorted(plan, order), p, from && order.map((k) => from[k])));
}
/** 依 id 排序時，第幾個是原本的第幾種車 */
export const orderOf = (plan: Plan) => plan.services.map((_, k) => k).sort((a, b) => (plan.services[a].id < plan.services[b].id ? -1 : 1));
export const sorted = (plan: Plan, order: number[]): Plan => ({ ...plan, services: order.map((k) => plan.services[k]) });
/** 結果換回玩家排的順序 */
export function restore(order: number[], r: Result): Result {
  const back = <T,>(c: T[]) => order.map((_, k) => c[order.indexOf(k)]);
  return {
    ...r,
    trains: r.trains.map((t) => ({ ...t, service: order[t.service] })),
    noTurn: r.noTurn.map((x) => ({ ...x, service: order[x.service] })),
    up: { ...r.up, crowd: back(r.up.crowd), exchange: back(r.up.exchange) }, down: { ...r.down, crowd: back(r.down.crowd), exchange: back(r.down.exchange) },
    need: back(r.need), dwell: back(r.dwell),
    peak: r.peak && { ...r.peak, service: order[r.peak.service] },
  };
}

/** 停車時間取 5 秒一格；沒有手動指定的站，不夠就延長再算一次 */
function settle(line: Line, level: Level, plan: Plan, p: Params, from?: Result['dwell']): Result {
  const dwell = plan.services.map((s, k) => Object.fromEntries(stopsOf(s, line).map((i) => [i, s.dwell?.[i] ?? from?.[k][i] ?? p.dwell])) as Record<number, number>);
  for (let round = 0; ; round++) {
    const r = run(line, level, { ...plan, services: plan.services.map((s, k) => ({ ...s, dwell: dwell[k] })) }, p);
    let short = false;
    r.need.forEach((row, k) => row.forEach((need, i) => {
      if (need === null || need <= dwell[k][i] || plan.services[k].dwell?.[i] !== undefined) return;
      dwell[k][i] = Math.ceil((need + 1) / 5) * 5;
      short = true;
    }));
    if (!short || round === 6) return { ...r, dwell: r.dwell };
  }
}

/** 只在這一站加待避線的試算：還剩幾處撞線、最擠多少、遠程旅客幾分到、要幾點 */
export interface Site { i: number; left: number; peak: number; far: number; cost: number }
/** 建議蓋在哪些站；cost 是全部要多少額度，超過手上的時只用來說明還差多少。sites 是給玩家比較的候選站 */
export interface Advice { stations: number[]; left: number; cost: number; sites: Site[] }

/** 提示要照亮的候選站：剩最少撞線的，一樣時挑最便宜的，再一樣挑最不擠的 */
export const bestSite = (sites: Site[]): Site | undefined => [...sites].sort((a, b) => a.left - b.left || a.cost - b.cost || a.peak - b.peak)[0];

const BUDGET = 4500, DEPTH = 3, WIDE = 6, SITES = 3, ALIKE = { peak: 5, far: 1 }; // ALIKE：同價的站，最擠差不到幾 %、時間差不到幾分，就不必再列；BUDGET：最多找幾毫秒；DEPTH：最多一次建議幾站；WIDE：每一輪留下幾組繼續加站；SITES：給玩家比較幾站
/**
 * 追撞時建議加在哪些站的待避線：先快速估計每種組合剩幾處撞線，再把前幾名完整算過，挑能解開又最不擠的。
 * 蓋了之後旅客會換車，停車秒數跟著變，所以估計只用來排順序。
 * points 是還能用的建設額度，買得起的組合優先。stations 依加了之後效果大小排序。
 */
export function advise(line: Line, level: Level, plan: Plan, r: Result, p: Params, points: number, hint: number[] = []): Advice | null {
  // 慢車借用袋狀軌等快車時，也會和掉頭的車搶位置，同樣可用待避線解決
  if (!r.conflicts.some((c) => c.kind !== 'turn') || !plan.services.some((x) => x.skip.length)) return null;
  plan = loose(line, plan);
  const hw = plan.hardware, until = Date.now() + BUDGET, q = tuned(hw, p);
  const services = [...plan.services].sort((a, b) => (a.id < b.id ? -1 : 1)), timed = services.map((s) => ({ ...s, dwell: r.dwell[plan.services.indexOf(s)] }));
  const cost = (add: number[]) => add.reduce((a, i) => a + price(line, 'passing', i).total, 0);
  const built = (add: number[]) => ({ ...hw, passing: [...hw.passing, ...add].sort((a, b) => a - b) }), key = (add: number[]) => [...add].sort((a, b) => a - b).join();
  const guess = new Map<string, number>(), real = new Map<string, { left: number; peak: number; far: number }>();
  const count = (add: number[]) => { const k = key(add); if (!guess.has(k)) { const x = { services: timed, hardware: built(add) }; guess.set(k, checkTrains(line, x, buildTrains(line, x, q), q).length); } return guess.get(k)!; };
  const exact = (add: number[]) => { const k = key(add); if (!real.has(k)) { const v = settle(line, level, { services, hardware: built(add) }, q); real.set(k, { left: v.conflicts.length, peak: v.peak?.value ?? Infinity, far: v.farMin }); } return real.get(k)!; };
  // 待避線只讓通過的車超車，所以要找快車通過、慢車停靠的站
  const inside = (s: Service, i: number) => i > s.from && i < s.to && within(s, i, line);
  const sites = line.stations.map((_, i) => i).filter((i) => !isEnd(line, i) && !slowOnly(line, i) && !hw.passing.includes(i) && services.some((s) => inside(s, i) && !stopsAt(s, i, line)) && services.some((s) => inside(s, i) && stopsAt(s, i, line)));
  const search = (room: number): Omit<Advice, 'sites'> | null => {
    let beam: number[][] = [[]], best: (Omit<Advice, 'sites'> & { peak: number }) | null = null;
    /** 能解開的優先，再來是撞線少的，再來是不擠的 */
    const consider = (add: number[]) => {
      const { left, peak } = exact(add);
      if (left < r.conflicts.length && (!best || left < best.left || (left === best.left && peak < best.peak - 0.5))) best = { stations: add, left, cost: cost(add), peak };
      return left;
    };
    if (hint.length && cost(hint) <= room && hint.every((i) => sites.includes(i))) consider(hint);
    // 蓋得越少越好，找到能解開的組合就不再加站
    for (let depth = 0; depth < DEPTH && Date.now() < until; depth++) {
      const next = new Map<string, number[]>();
      for (const b of beam) for (const i of sites) if (!b.includes(i) && cost([...b, i]) <= room) next.set(key([...b, i]), [...b, i]);
      const l: { add: number[]; left: number }[] = [], solved = () => !!best && (best as { left: number }).left === 0;
      for (const add of next.values()) if (!depth || Date.now() < until - BUDGET / 4) {
        l.push({ add, left: count(add) });
        // 兩站以上的組合很多，估計能解開就馬上確認，成功就不再找
        if (depth && !l.at(-1)!.left && consider(add) === 0) break;
      }
      if (solved()) break;
      l.sort((x, y) => x.left - y.left);
      // 一站就能解開時多算幾處，玩家才有得比較；否則把時間留給兩站的組合
      let good = 0;
      for (const x of l.slice(0, l[0]?.left ? 2 : WIDE + 4)) if ((Date.now() < until || !best) && good <= SITES) good += consider(x.add) ? 0 : 1;
      // 前面算過的都比較貴時，再找便宜的：剛好過關的省額度，寬鬆的之後能少開車，才有得選
      const paid = () => Math.min(...[...real].filter(([k, v]) => k && !k.includes(',') && !v.left).map(([k]) => cost([+k])));
      if (solved() && !depth) for (const x of l.filter((v) => !v.left && !real.has(key(v.add)) && cost(v.add) < paid()).slice(0, 3)) if (Date.now() < until && !exact(x.add).left) break;
      if (solved()) break;
      beam = l.slice(0, WIDE).map((x) => x.add);
    }
    return best;
  };
  /** 候選站：能解開的優先，再來是撞線少的。相鄰的站效果差不多，只留一個；不夠時才放寬 */
  const compare = (must: number[]): Site[] => {
    must.forEach((i) => exact([i]));
    const all = [...real].filter(([k]) => k && !k.includes(',')).map(([k, v]): Site => ({ i: +k, ...v, cost: cost([+k]) })).filter((s) => s.cost <= points && (s.left < r.conflicts.length || must.includes(s.i)))
      .sort((a, b) => a.left - b.left || a.peak - b.peak);
    const picked = all.filter((s) => must.includes(s.i));
    const far = (s: Site, apart: number) => picked.every((x) => hops(line, x.i, s.i) >= apart), alike = (a: Site, b: Site) => a.cost === b.cost && a.left === b.left && Math.abs(a.peak - b.peak) < ALIKE.peak && Math.abs(a.far - b.far) < ALIKE.far;
    const top = all.find((s) => !s.left), cheap = top && all.filter((s) => !s.left && s.cost < Math.min(top.cost, ...picked.map((x) => x.cost)));
    if (top && !picked.includes(top) && far(top, 2)) picked.push(top);
    const low = cheap?.find((s) => far(s, 2)) ?? cheap?.find((s) => far(s, 1));
    if (low && picked.length < SITES) picked.push(low);
    for (const apart of [2, 1]) for (const s of all) if (picked.length < SITES && far(s, apart) && !picked.some((x) => alike(x, s))) picked.push(s);
    return picked.sort((a, b) => a.i - b.i);
  };
  const tidy = (a: Omit<Advice, 'sites'>): Advice => { const stations = [...a.stations].sort((x, y) => count([x]) - count([y])); return { stations, left: a.left, cost: a.cost, sites: compare(a.left ? stations.filter((i) => exact([i]).left < r.conflicts.length) : stations) }; };
  const cheap = search(points);
  if (cheap?.left === 0) return tidy(cheap);
  const dear = search(Infinity); // 額度不夠：說明還差多少
  const pick = dear?.left === 0 || !cheap ? dear : cheap;
  return pick && tidy(pick);
}

function run(line: Line, level: Level, plan: Plan, p: Params): Result {
  const trains = buildTrains(line, plan, p);
  return { ...inspect(line, plan, trains, p), ...serve(line, level, plan, trains, p) };
}
/** 只看列車：撞線、掉頭、車輛數 */
export const inspect = (line: Line, plan: Plan, trains: Train[], p: Params) => ({ trains, conflicts: checkTrains(line, plan, trains, p), noTurn: missingTurns(line, plan), fleet: fleetSize(line, plan, trains, p), ...(line.bare && { cross: crossWait(line, trains, plan.services.map((s) => s.dwell ?? {}), p, plan.hardware.passing) }), dwell: plan.services.map((s) => ({ ...s.dwell })), capacity: p.capacity });

/** 同一批列車換成另一小時的旅客：時刻與撞線不變，只重算人數。用來畫一整天的擁擠曲線 */
export function reload(line: Line, level: Level, plan: Plan, r: Result, q: Params): Result {
  return { ...r, ...serve(line, level, { ...plan, services: plan.services.map((s, k) => ({ ...s, dwell: r.dwell[k] })) }, r.trains, { ...q, capacity: r.capacity }, 8) };
}

function serve(line: Line, level: Level, plan: Plan, trains: Train[], p: Params, iters?: number) {
  const od = getOD(line, p);
  return tally(line, level, plan, trains, p, od, assignBoth(line, od, plan, atStations(trains), p, iters));
}
/** 旅客只在車站上下車，袋狀軌的停留已算在行駛時間內 */
export const atStations = (trains: Train[]) => trains.map((t) => ({ ...t, run: t.run.filter((x) => Number.isInteger(x.i)) }));

/** 由旅客分配的結果整理出各班車人數、最擠的地方、停車要幾秒與平均時間。兩個方向依序是主要方向、反方向 */
export function tally(line: Line, level: Level, plan: Plan, trains: Train[], p: Params, od: number[][], [up, down]: [Assignment, Assignment]) {
  const n = line.stations.length;
  let peak: Result['peak'] = null;
  up.crowd.forEach((r, service) => r.forEach((w, section) => { const v = line.against?.includes(section) ? down.crowd[service][section] : w; if (v !== null && (!peak || v > peak.value)) peak = { value: v, service, section }; }));
  const nth = { 1: 0, [-1]: 0 } as Record<1 | -1, number>;
  return {
    riders: trains.map((t) => { const a = t.dir === line.peakDir ? up : down, k = nth[t.dir]++; return { on: a.on[k], off: a.off[k], ...(t.link && a.stay && { stay: a.stay[k] }) }; }),
    up, down, peak,
    need: plan.services.map((s, k) => Array.from({ length: n }, (_, i) =>
      i > s.from && i < s.to && stopsAt(s, i, line) ? Math.ceil(p.doorBase + Math.max(up.exchange[k][i], down.exchange[k][i]) / (p.doorRate * (line.cars ? Math.min(ratioAt(line, s, i, 1), ratioAt(line, s, i, -1)) : 1)) + (s.couple?.at === i ? line.cars?.time ?? 0 : 0) + (line.flip?.at === i && flips(line, s) ? line.flip.time : 0)) : null)),
    farMin: meanMinutes(od, (level.far.back ? down : up).time, level.far.from, level.far.to),
    ...(line.ring && { ring: ringResult(line, plan, trains, od, (line.peakDir < 0 ? up : down).off, (line.peakDir < 0 ? down : up).on) }),
    ...((up.across ?? down.across) && { across: up.across ?? down.across }),
    localMin: meanMinutes(od, up.time, level.local.from, level.local.to ?? null),
    ...(line.slowOnly && { spotMin: Object.fromEntries(line.slowOnly.flat().map((i) => [i, meanMinutes(od, up.time, [i], null)])) }),
  };
}
