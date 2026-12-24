import type { Service } from './types.ts';

export const stopsOf = (s: Service) => Array.from({ length: s.to - s.from + 1 }, (_, k) => s.from + k).filter((i) => !s.skip.includes(i));

/** 由停靠站決定行駛範圍：最外側的停靠站就是起訖站，中間沒選的站通過 */
export function withStops(s: Service, stops: number[]): Service {
  const l = [...new Set(stops)].sort((a, b) => a - b);
  if (l.length < 2) return s; // 至少要有起站與訖站
  const from = l[0], to = l.at(-1)!;
  return { ...s, from, to, skip: Array.from({ length: to - from + 1 }, (_, k) => from + k).filter((i) => !l.includes(i)) };
}

/** 點車站：加入或取消停靠。範圍外的站會延長路線，取消起訖站會縮短 */
export function toggleStop(s: Service, i: number): Service {
  const l = stopsOf(s);
  return withStops(s, l.includes(i) ? l.filter((x) => x !== i) : [...l, i]);
}

/** 用選單指定端點：延長時中間站通過，縮短時取消範圍外的站 */
export function setEnd(s: Service, side: 'from' | 'to', i: number): Service {
  return withStops(s, [...stopsOf(s).filter((x) => (side === 'to' ? x < i : x > i)), i]);
}

export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

/** 【運行系統名稱最長幾個字】 */
export const NAME_MAX = 8;
/** 不和別的車種同名：重複時在後面加數字 */
export function freeName(want: string, taken: string[]): string {
  if (!taken.includes(want)) return want;
  for (let k = 2; ; k++) if (!taken.includes(`${want}${k}`)) return `${want}${k}`;
}
/** 改名。空白或沒有改變時傳回原本的清單 */
export function rename(services: Service[], id: string, text: string): Service[] {
  const want = [...text.trim().replace(/\s+/g, ' ')].slice(0, NAME_MAX).join(''), now = services.find((s) => s.id === id);
  if (!now || !want || want === now.name) return services;
  const name = freeName(want, services.filter((s) => s.id !== id).map((s) => s.name));
  return name === now.name ? services : services.map((s) => (s.id === id ? { ...s, name } : s));
}
