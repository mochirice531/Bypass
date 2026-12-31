import type { Conflict, Line, Train } from './types.ts';
import { HOUR, type Params } from './params.ts';
import { sectionOf } from './route.ts';
import { lap } from './single.ts';

/**
 * 一部分單線：大部分區間有兩股軌道，只有 line.mono 列出的區間是一股，兩個方向輪流走。
 * 同方向的前後車照一般的間隔；對向的車要等前一班完全離開，才開得進去。
 * 等對向車的地方，是這班車有停的站。月台放不下的長車停不了，也就不能在那裡等，所以列車長度會影響能在哪裡交會。
 * 單線上的小站可能也只有一股軌道（line.bare）。這種站不能交會，前後的區間連成同一段；蓋了交會側線才分成兩段。
 * 全線都是單線的甲陽線用 single.ts，不經過這裡。
 */
/** 還沒有交會側線、只有一股軌道的站 */
export const thinOf = (line: Pick<Line, 'bare'>, passing: number[]): number[] => (line.bare ?? []).filter((i) => !passing.includes(i));
/** 各區間屬於哪一段單線，以那一段的第一個區間為代號；不是單線的是 -1 */
export function blocksOf(line: Line, passing: number[] = []): number[] {
  const thin = thinOf(line, passing), out: number[] = [];
  for (let k = 0; k < line.stations.length - 1; k++) { const up = line.parent?.[k + 1] ?? k; out.push(!line.mono?.includes(k) ? -1 : up > 0 && thin.includes(up) && out[up - 1] >= 0 ? out[up - 1] : k); }
  return out;
}

/** k：哪一段單線；legs：這段裡每個區間各佔用多久，用來找出在哪裡遇到 */
export interface Rail { k: number; from: number; to: number; train: number; legs?: { k: number; from: number; to: number }[] }
/** 這班車佔用各段單線的時間；離開後過【p.platformClear】秒才輪到對向 */
export function railsOf(line: Line, t: Pick<Train, 'run'>, train: number, p: Params, blocks = blocksOf(line)): Rail[] {
  const out: (Rail & { legs: NonNullable<Rail['legs']> })[] = []; let last = -1;
  if (line.mono) t.run.slice(1).forEach((r, n) => {
    const s = sectionOf(t.run[n].i, r.i), k = blocks[s], leg = { k: s, from: t.run[n].dep, to: r.arr + p.platformClear };
    if (k >= 0 && k === last) { const x = out.at(-1)!; x.to = leg.to; x.legs.push(leg); } else if (k >= 0) out.push({ ...leg, k, train, legs: [leg] });
    last = k;
  });
  return out;
}

/** 在 dep 開進單線、next 到站：要再等幾秒，對向的車才離開。0 是可以開 */
export function railWait(rails: Rail[], k: number, dep: number, next: number, p: Params): number {
  let more = 0;
  for (let round = 0; round < rails.length + 1; round++) {
    const u = rails.find((r) => r.k === k && lap(dep + more, next + more + p.platformClear, r.from, r.to) > 0);
    if (!u) return more;
    more += (((u.to - dep - more) % HOUR) + HOUR) % HOUR || HOUR;
  }
  return HOUR;
}

/** 對向的車同時在同一段單線裡 */
export function checkMono(line: Line, trains: Train[], p: Params, blocks = blocksOf(line)): Conflict[] {
  const l = trains.flatMap((t, k) => railsOf(line, t, k, p, blocks)), out: Conflict[] = [];
  l.forEach((a, n) => l.slice(n + 1).forEach((b) => {
    const v = a.k === b.k && trains[a.train].dir !== trains[b.train].dir ? lap(a.from, a.to, b.from, b.to) : 0;
    if (!v) return;
    const late = (((b.from - a.from) % HOUR) + HOUR) % HOUR < a.to - a.from ? b : a, other = late === a ? b : a;
    // 一段有好幾個區間時，寫出兩班車真的遇到的那個區間；剛好在站上遇到時，寫晚進來的車開進的區間
    const { k } = late.legs!.map((x) => ({ k: x.k, v: Math.max(0, ...other.legs!.filter((y) => y.k === x.k).map((y) => lap(x.from, x.to, y.from, y.to))) })).reduce((m, x) => (x.v > m.v ? x : m), { k: late.legs![0].k, v: 0 }), up = line.parent?.[k + 1] ?? k;
    out.push({ kind: 'single', dir: trains[late.train].dir, a: late.train, b: other.train, time: ((late.from % HOUR) + HOUR) % HOUR, km: (line.stations[up].km + line.stations[k + 1].km) / 2, at: up, to: k + 1, short: Math.round(v) });
  }));
  return out;
}

/**
 * 交會等候：開進單線的車，平均每班多停幾分，等對向的車離開。
 * 只算在單線前一站停完該停的時間以後，因為對向的車還在裡面而多停的部分；等前面同方向的車不算。
 * 起點站也不算：還沒發車的車不算在等。
 */
export function crossWait(line: Line, trains: Train[], dwell: Record<number, number>[], p: Params, passing: number[]): number {
  const blocks = blocksOf(line, passing), all = trains.map((t, k) => railsOf(line, t, k, p, blocks)); let sum = 0, count = 0;
  trains.forEach((t, x) => {
    if (!all[x].length) return;
    count++;
    const facing = all.flatMap((l, y) => (trains[y].dir === t.dir ? [] : l));
    for (const r of all[x]) {
      const n = t.run.findIndex((v) => v.dep === r.from), s = t.run[n], ready = s.arr + (dwell[t.service][s.i] ?? p.dwell);
      if (n > 0 && s.dep > ready) sum += Math.min(s.dep - ready, railWait(facing, r.k, ready, ready + r.to - p.platformClear - s.dep, p));
    }
  });
  return count ? sum / count / 60 : 0;
}

/** 在單線兩端的站，兩個方向的車同時停著：第幾秒、在哪一站 */
export interface Cross { i: number; time: number; a: number; b: number }
export function crossings(line: Line, trains: Train[], passing: number[] = []): Cross[] {
  if (!line.mono) return [];
  const thin = thinOf(line, passing), ends = new Set(line.mono.flatMap((k) => [line.parent?.[k + 1] ?? k, k + 1]).filter((i) => !thin.includes(i))), at = trains.flatMap((t, k) => t.run.slice(1, -1).filter((r) => ends.has(r.i) && r.stops).map((r) => ({ k, r, dir: t.dir })));
  return at.flatMap((x) => (x.dir < 0 ? [] : at.flatMap((y) => { if (y.dir > 0 || y.r.i !== x.r.i || !lap(x.r.arr, x.r.dep, y.r.arr, y.r.dep)) return []; const d = (((y.r.arr - x.r.arr) % HOUR) + HOUR) % HOUR; return [{ i: x.r.i, time: (((d < x.r.dep - x.r.arr ? y.r.arr : x.r.arr) % HOUR) + HOUR) % HOUR, a: x.k, b: y.k }]; })));
}
