import type { Dir, Service } from './types.ts';
import { kidsOf, slowOnly } from './route.ts';
import { BOARD, type SurgeBase, type Trip } from './surge.ts';

/**
 * 月台畫面：一座站的每班車何時進站、停在哪股軌道、上下車多少人。
 * 全部取自疏運的計算結果，所以畫面上的人數與成績一致。
 */
/** 一班車經過這一站 */
export interface Visit {
  dir: Dir; service: Service; arr: number; dep: number; stops: boolean;
  outer: boolean; // 走外側軌道
  before: number; // 進站時車上的人
  off: number; // 下車人數
  after: number; // 離站時車上的人
  tag?: number; // 第幾組預備車
}
export const GLIDE = 48; // 【進站與離站的動畫長度】遊戲秒
const LEAVE = 40; // 【終點站下車後多久開走】
const CLEAR = 20; // 【後車進站前幾秒要開走】

/** 有沒有外側軌道：待避線，或前後兩段都增建了軌道 */
export const hasOuter = (b: SurgeBase, i: number) => { const h = b.plan.hardware; return h.passing.includes(i) || ((!slowOnly(b.line, i) || h.platform.includes(i)) && h.quad.includes(i - 1) && kidsOf(b.line, i).some((c) => h.quad.includes(c - 1))); };

/** 依進站順序列出一個方向的每班車 */
export function visits(b: SurgeBase, trips: { trip: Trip; tag?: number }[], i: number, dir: Dir): Visit[] {
  const out: Visit[] = [], more = hasOuter(b, i);
  for (const { trip, tag } of trips) {
    if (trip.dir !== dir) continue;
    const { run } = trip.train, r = run.findIndex((x) => x.i === i);
    if (r < 0) continue;
    const x = run[r], end = r === run.length - 1, arr = (r ? x.arr : x.arr - BOARD) + trip.offset, prev = run.slice(0, r).findLast((y) => Number.isInteger(y.i));
    const before = prev ? trip.loads[prev.i] : 0, after = end ? 0 : trip.loads[i];
    out.push({ dir, service: trip.service, arr, dep: end ? arr + LEAVE : x.dep + trip.offset, stops: x.stops || end || !r, outer: false, before, off: Math.max(0, before + (trip.on[i] ?? 0) - after), after, tag });
  }
  out.sort((p, q) => p.arr - q.arr || p.dep - q.dep);
  // 靠月台的軌道先到先用；不停的車與晚到的車走外側
  let last: Visit | null = null;
  out.forEach((v, k) => {
    if (more && !v.stops) { v.outer = true; return; }
    const busy = last && last.dep > v.arr;
    if (busy && more) { v.outer = true; return; }
    // 起點站可能有兩列車接連上客，等前車開走才進站；終點站的車提早讓出月台
    if (busy) { const first = last!; if (first.dep < v.dep - CLEAR) v.arr = first.dep + Math.min(CLEAR, (v.dep - first.dep) / 2); else first.dep = Math.max(first.arr, v.arr - CLEAR); }
    const next = out[k + 1];
    if (next && v.after === 0 && next.arr > v.arr && next.arr - v.dep < CLEAR && v.dep - v.arr === LEAVE) v.dep = Math.max(v.arr, next.arr - CLEAR);
    last = v;
  });
  return out;
}

/** 各班車在畫面上的位置：0 是停妥，負數還沒到，正數已離開。單位是像素；span 是完全離開畫面的距離，room 是前後車至少隔多遠 */
export function placed(list: Visit[], t: number, span: number, room: number): { v: Visit; at: number }[] {
  const out: { v: Visit; at: number }[] = [];
  for (const lane of [false, true]) {
    const l = list.filter((v) => v.outer === lane);
    let lead = Infinity;
    l.forEach((v, k) => {
      if (t < v.arr - GLIDE || t > v.dep + GLIDE) return;
      let at: number;
      if (!v.stops) at = ((t - v.arr) / (GLIDE / 2)) * span;
      else if (t < v.arr) at = -span * ((v.arr - t) / GLIDE) ** 2;
      else if (t <= v.dep) at = 0;
      else {
        // 後車跟得緊時離站快一點，後車才有位置停
        const gap = l[k + 1] ? l[k + 1].arr - v.dep : Infinity, long = Math.max(1, Math.min(GLIDE, gap * Math.sqrt(span / room)));
        at = span * ((t - v.dep) / long) ** 2;
      }
      at = Math.min(at, lead - room);
      lead = at;
      if (Math.abs(at) < span) out.push({ v, at });
    });
  }
  return out;
}

/** 車上的人：停車的前四成時間先下車，同時開始上車 */
export function aboard(v: Visit, t: number) {
  if (t <= v.arr || !v.stops) return v.before;
  if (t >= v.dep) return v.after;
  const f = (t - v.arr) / (v.dep - v.arr), on = v.after - (v.before - v.off);
  return v.before - v.off * Math.min(1, f / 0.4) + on * f;
}
/** 已經下車的人 */
export const alighted = (v: Visit, t: number) => (v.stops && t > v.arr ? v.off * Math.min(1, (t - v.arr) / Math.max(1, (v.dep - v.arr) * 0.4)) : 0);
