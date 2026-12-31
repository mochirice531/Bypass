import type { Conflict, Dir, Line, Plan, Service, Stop, Train } from './types.ts';
import { HOUR, type Params } from './params.ts';
import { dwellAt, runTime } from './schedule.ts';
import { rotate } from './rotation.ts';
import { dirIndex, evenGap } from './timetable.ts';
import { stopsAt } from './route.ts';
import { waitOf } from './goals.ts';

/**
 * 單線：兩站之間只有一股軌道，兩個方向輪流走。只有寫了 line.single 的路線才用這一份，其他路線不經過這裡。
 * 1. 兩站之間同一時間只能有一班車，不論方向。
 * 2. 車站有幾股軌道，就只能同時停幾列。兩股以上的站才能交會。
 * 3. 先到的車在有兩股軌道的站等對向的車。端點的車要等到開走，軌道才空出來。
 */
const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR;
/** 兩段時間每小時重複，重疊幾秒 */
export const lap = (a: number, b: number, c: number, d: number) => { const x = mod(c - a), y = mod(a - c); return Math.max(0, Math.min(b - a - x, d - c), Math.min(d - c - y, b - a)); };

interface Hold { k: number; from: number; to: number; train: number }
/** 每一班佔用各區間的時間；到站後過【p.platformClear】秒才算空出來 */
const holds = (t: Train, train: number, p: Params): Hold[] => t.run.slice(1).map((r, n) => ({ k: Math.min(r.i, t.run[n].i), from: t.run[n].dep, to: r.arr + p.platformClear, train }));

/** 一班車照時刻開出，區間裡有車就在有兩股軌道的站等。等太久或不能等時照樣開，由檢查標出來 */
function place(line: Line, s: Service, service: number, dir: Dir, start: number, used: Hold[], p: Params): { train: Train; bad: number; wait: number } {
  const path = Array.from({ length: s.to - s.from + 1 }, (_, n) => (dir > 0 ? s.from + n : s.to - n)), run: Stop[] = [];
  let t = start, bad = 0, wait = 0;
  path.forEach((i, n) => {
    const stops = stopsAt(s, i, line), arr = t, last = n === path.length - 1;
    let dep = arr + (n && !last && stops ? dwellAt(s, i, p) : 0);
    if (!last) {
      const go = runTime(line, s, i, path[n + 1], p), k = Math.min(i, path[n + 1]), busy = (d: number) => used.filter((u) => u.k === k).find((u) => lap(d, d + go + p.platformClear, u.from, u.to) > 0);
      let more = 0;
      for (let u = busy(dep); u; u = busy(dep + more)) {
        const next = more + (mod(u.to - dep - more) || HOUR);
        if (!n || line.single![i] < 2 || !stops || next > p.maxHold) { bad++; more = 0; break; }
        more = next;
      }
      dep += more; wait += more; t = dep + go;
    }
    run.push({ i, arr: n ? arr : dep, dep: last ? arr : dep, stops });
  });
  return { train: { service, dir, run }, bad, wait };
}

const FLEX = [0, 15, -15, 30, -30, 45, -45, 60, -60]; // 【個別班次可挪動的秒數】
const STEP = 15, TURNS = 8; // 【整組移動一次幾秒】【第一個方向最多換幾種起點】
/**
 * 自動排班：一個方向先排，另一個方向整組移動，找撞線最少、等交會最短的時刻。
 * fit：時刻由系統決定的時段（白天與傍晚改了班距時），在排得開的時刻裡挑轉乘等最短的。
 */
export function buildSingle(line: Line, plan: Plan, p: Params, fit = !!line.fit): Train[] {
  const lead = line.first ?? line.peakDir;
  let best: { trains: Train[]; score: number } | null = null;
  const order = (first: Dir) => ([first, -first] as Dir[]).flatMap((dir) => plan.services.map((s, k) => ({ s, k, dir })).sort((a, b) => b.s.to - b.s.from - (a.s.to - a.s.from)));
  const score = (l: Train[], bad: number, wait: number) => bad * 1e6 + (fit && line.meets && !bad ? waitOf(line, { trains: l }) * 600 : 0) + wait;
  for (const first of [lead, -lead] as Dir[]) {
    const groups = order(first).filter(({ s, dir }) => s.departs[dirIndex(dir)].length), h0 = groups.length ? evenGap(groups[0].s.departs[dirIndex(groups[0].dir)]) : 0, free = groups[0]?.s.auto && h0;
    const starts = !free ? [0] : fit ? Array.from({ length: Math.ceil(h0 / 30) }, (_, n) => n * 30) : Array.from({ length: TURNS }, (_, n) => Math.round((n * h0) / TURNS / STEP) * STEP);
    for (const o0 of starts) {
      const all: Train[] = [], used: Hold[] = [];
      let waits = 0;
      groups.forEach(({ s, k, dir }, g) => {
        const times = s.departs[dirIndex(dir)], h = evenGap(times), offs = !g ? [o0] : !s.auto ? [0] : h ? Array.from({ length: Math.ceil(h / STEP) }, (_, n) => n * STEP) : [0];
        let pick: { l: Train[]; score: number; wait: number } | null = null;
        for (const flex of s.auto && g ? [[0], FLEX] : [[0]]) {
          if (pick && (pick as { score: number }).score < 1e6) break;
          for (const o of offs) {
            const l: Train[] = [], mine: Hold[] = [];
            let bad = 0, wait = 0;
            for (const t of times) {
              let b: ReturnType<typeof place> | null = null;
              for (const v of flex) { const x = place(line, s, k, dir, t + o + v, [...used, ...mine], p); if (!b || x.bad < b.bad) b = x; if (!b.bad) break; }
              l.push(b!.train); mine.push(...holds(b!.train, 0, p)); bad += b!.bad; wait += b!.wait;
            }
            const now = [...all, ...l], end = g === groups.length - 1, c = score(now, bad + full(line, plan, now, p, end).length, wait);
            if (!pick || c < pick.score) pick = { l, score: c, wait };
            if (!fit && c === 0) break;
          }
        }
        all.push(...pick!.l); for (const t of pick!.l) used.push(...holds(t, 0, p)); waits += pick!.wait;
      });
      const c = score(all, checkSingle(line, plan, all, p).length, waits);
      if (!best || c < best.score) best = { trains: all, score: c };
      if (!fit && best.score < 1e6) return best.trains;
    }
  }
  return best!.trains;
}

/** 車站的軌道不夠停：每一次多出來的那一班。ends 是 false 時還沒排完，先不看端點與折返 */
function full(line: Line, plan: Plan, trains: Train[], p: Params, ends = true): { i: number; a: number; b: number; at: number; short: number }[] {
  const links = ends ? rotate(line, plan, trains, p) : [], stays = trains.flatMap((t, k) => t.run.flatMap((r, n) => {
    if (n && n < t.run.length - 1) return [{ i: r.i, k, from: r.arr, to: r.dep }];
    if (!ends) return [];
    // 到終點的車停到下一班開走；沒有班次可接的車就一直佔著
    if (n) return [{ i: r.i, k, from: r.arr, to: r.arr + (links[k].next === null ? HOUR - 1 : links[k].wait) }];
    return links.some((l) => l.next === k) ? [] : [{ i: r.i, k, from: r.dep - p.turnback, to: r.dep }];
  }));
  return stays.flatMap((x, n) => {
    // 這班車進站時，站裡已經有幾列
    const here = stays.filter((y, m) => m !== n && y.i === x.i && mod(x.from - y.from) < y.to - y.from && (mod(x.from - y.from) > 0 || m < n)), extra = x.to - x.from > HOUR - 2 && x.k >= 0 && links[x.k]?.next === null;
    return here.length >= line.single![x.i] ? [{ i: x.i, a: x.k, b: here[0].k, at: x.from, short: Math.round(Math.min(...here.map((y) => y.to - y.from - mod(x.from - y.from)))) }] : extra && line.single![x.i] < 2 ? [{ i: x.i, a: x.k, b: x.k, at: x.from, short: 0 }] : [];
  });
}

/** 單線的撞線：兩站之間同時有兩班車（single），車站沒有空的軌道（full） */
export function checkSingle(line: Line, plan: Plan, trains: Train[], p: Params): Conflict[] {
  const l = trains.flatMap((t, k) => holds(t, k, p)), out: Conflict[] = [];
  l.forEach((a, n) => l.slice(n + 1).forEach((b) => {
    const v = a.k === b.k && a.train !== b.train ? lap(a.from, a.to, b.from, b.to) : 0;
    if (!v) return;
    const late = mod(b.from - a.from) < a.to - a.from ? b : a, dir = trains[a.train].dir;
    out.push({ kind: 'single', dir, a: a.train, b: b.train, time: mod(late.from), km: (line.stations[a.k].km + line.stations[a.k + 1].km) / 2, at: a.k, to: a.k + 1, short: Math.round(v) });
  }));
  for (const f of full(line, plan, trains, p)) out.push({ kind: 'full', dir: trains[f.a].dir, a: f.a, b: f.b, time: mod(f.at), km: line.stations[f.i].km, at: f.i, to: f.i, short: f.short });
  return out;
}

/** 在哪一站交會、多等了幾秒：給畫面與說明用 */
export interface Pass { i: number; time: number; a: number; b: number }
export function passes(line: Line, trains: Train[]): Pass[] {
  return trains.flatMap((t, a) => (t.dir < 0 ? [] : t.run.slice(1, -1).flatMap((r) => trains.flatMap((u, b) => { const v = u.dir < 0 && u.run.slice(1, -1).find((x) => x.i === r.i); return v && lap(r.arr, Math.max(r.dep, r.arr + 1), v.arr, Math.max(v.dep, v.arr + 1)) > 0 && line.single![r.i] > 1 ? [{ i: r.i, time: mod(Math.max(r.arr, r.arr + mod(v.arr - r.arr) < r.dep ? r.arr + mod(v.arr - r.arr) : r.arr)), a, b }] : []; }))));
}
