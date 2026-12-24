import type { Departs, Dir, Service } from './types.ts';
import { HOUR } from './params.ts';

/** departs 的索引：0 往站號遞增方向，1 往站號遞減方向 */
export const dirIndex = (dir: Dir) => (dir > 0 ? 0 : 1);
export const MAX_DEPARTS = 30; // 每方向每小時上限
export const norm = (t: number) => ((Math.round(t) % HOUR) + HOUR) % HOUR;
const tidy = (l: number[]) => [...new Set(l.map(norm))].sort((a, b) => a - b);

/** 每隔 gap 秒一班，排滿一小時 */
export const every = (gap: number, first = 0) => tidy(Array.from({ length: Math.floor(HOUR / gap + 1e-9) }, (_, n) => first + n * gap));
export const perHour = (n: number): Departs => [every(HOUR / n), every(HOUR / n)];

export const add = (l: number[], more: number[]) => tidy([...l, ...more]).slice(0, Math.max(MAX_DEPARTS, l.length));
export const remove = (l: number[], t: number) => l.filter((x) => x !== t);
/** 移動一班；目的時刻已有別班車時不動 */
export function shift(l: number[], t: number, by: number) {
  const to = norm(t + by);
  return l.includes(to) ? l : tidy([...remove(l, t), to]);
}

/** 最長空檔的中間點，用來插入新的一班 */
export function widest(l: number[]) {
  if (!l.length) return 0;
  let best = 0, at = 0;
  l.forEach((t, k) => { const gap = k + 1 < l.length ? l[k + 1] - t : l[0] + HOUR - t; if (gap > best) { best = gap; at = t + gap / 2; } });
  return norm(Math.round(at / 15) * 15);
}

/** 等間隔時回傳間隔秒數，否則為 null */
export function evenGap(l: number[]) {
  if (!l.length) return null;
  const gap = HOUR / l.length;
  return l.every((t, k) => Math.abs((k + 1 < l.length ? l[k + 1] : l[0] + HOUR) - t - gap) <= 1.01) ? gap : null;
}

export function describe(s: Service) {
  const [a, b] = s.departs, g = evenGap(a);
  if (a.length === b.length && g && evenGap(b)) return `每 ${Math.round((g / 60) * 10) / 10} 分`;
  return a.length === b.length ? `每小時 ${a.length} 班` : `每小時 ${a.length}／${b.length} 班`;
}
