import type { Level } from '../data/line.ts';
import type { Line, Plan, Result, Service } from './types.ts';
import { evaluate } from './evaluate.ts';
import { HOUR, type Params } from './params.ts';
import { buildTrains, checkTrains } from './schedule.ts';

/**
 * 自動錯開：把某一種車每兩三班中的後面幾班提早一點，讓出一段比較長的空檔給別的車。
 * 班次數量、停靠站與設施都不變。
 */
export const STAGGER = {
  by: [90, 150, 60, 120, 30], // 【提早幾秒】依序試
  group: [2, 3], // 【幾班一組】
  room: 90, // 【同一種車至少隔幾秒】
  budget: 4000, // 【最多找多久】毫秒
};
export interface Staggered { services: Service[]; /** 動了哪一種車 */ name: string; group: number; by: number; /** 還剩幾處撞線 */ left: number }

/** 每 group 班一組，組內後面的班次平均提早，最後一班提早 by 秒 */
export const uneven = (n: number, group: number, by: number) => Array.from({ length: n }, (_, k) => (Math.round((k * HOUR) / n - ((k % group) * by) / (group - 1)) + HOUR) % HOUR).sort((a, b) => a - b);

/** 找撞線最少的一種錯開；沒有比現在少就回傳 null */
export function stagger(line: Line, level: Level, plan: Plan, r: Result, p: Params, budget = STAGGER.budget): Staggered | null {
  const until = performance.now() + budget, fixed = plan.services.map((s, k) => ({ ...s, dwell: r.dwell[k] })), swap = (l: Service[], k: number, d: number[]) => l.map((s, j) => (j === k ? { ...s, departs: [d, d] as Service['departs'], auto: true } : s));
  // 班次多的車種空檔最碎，先從它試
  const order = plan.services.map((_, k) => k).filter((k) => !plan.services[k].link && !plan.services[k].mate).sort((a, b) => plan.services[b].departs[0].length - plan.services[a].departs[0].length);
  const found: { k: number; group: number; by: number; n: number }[] = [];
  search: for (const by of STAGGER.by) for (const group of STAGGER.group) for (const k of order) {
    const n = plan.services[k].departs[0].length;
    if (!n || n % group || by > HOUR / n - STAGGER.room) continue;
    if (performance.now() > until) break search;
    const x = { ...plan, services: swap(fixed, k, uneven(n, group, by)) }, c = checkTrains(line, x, buildTrains(line, x, p), p).length;
    if (c < r.conflicts.length) found.push({ k, group, by, n: c });
    if (!c) break search;
  }
  // 停車秒數會跟著變，最好的兩種再完整算一次才算數
  let best: Staggered | null = null;
  for (const f of found.sort((a, b) => a.n - b.n).slice(0, 2)) {
    const services = swap(plan.services, f.k, uneven(plan.services[f.k].departs[0].length, f.group, f.by)), left = evaluate(line, level, { ...plan, services }, p).conflicts.length;
    if (left < (best?.left ?? r.conflicts.length)) best = { services, name: plan.services[f.k].name, group: f.group, by: f.by, left };
    if (!left) break;
  }
  return best;
}
