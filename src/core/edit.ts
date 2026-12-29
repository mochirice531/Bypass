import type { Line, Service } from './types.ts';
import { tidy } from './cars.ts';
import { linked, routeOf, stopsAt, type Tree } from './route.ts';
import { outside } from './schedule.ts';

// 有支線的路線，下面幾個函式一定要給 line
export const stopsOf = (s: Service, line?: Tree) => routeOf(s, line).filter((i) => stopsAt(s, i, line));

/** 由停靠站決定行駛範圍：最外側的停靠站就是起訖站，中間沒選的站通過。不在往訖站路上的站不算 */
export function withStops(s: Service, stops: number[], line?: Tree): Service {
  const all = [...new Set(stops)].sort((a, b) => a - b), l = line?.parent ? all.filter((i) => linked(line, i, all.at(-1)!)) : all;
  if (l.length < 2) return s; // 至少要有起站與訖站
  const from = l[0], to = l.at(-1)!;
  return tidy((line ?? {}) as Pick<Line, 'cars'>, { ...s, from, to, skip: routeOf({ ...s, from, to }, line).filter((i) => !l.includes(i)) });
}

/** 點車站：加入或取消停靠。範圍外的站會延長路線，取消起訖站會縮短；點另一條支線的站會改走那條支線 */
export function toggleStop(s: Service, i: number, line?: Tree): Service {
  const l = stopsOf(s, line);
  return withStops(s, l.includes(i) ? l.filter((x) => x !== i) : [...along(l, i, line), i], line);
}

/** 只有慢車軌有月台的站，依大站分段：這種車會經過的每一段，和現在是不是走快車軌。起訖站在段裡的不算。platform 是快車軌也有月台的站 */
export const laneParts = (s: Service, line: Line, platform: number[]) => (line.slowOnly ?? []).flatMap((l) => { const path = routeOf(s, line), a = path.indexOf(l[0]) - 1, b = path.indexOf(l.at(-1)!) + 1; return a >= 0 && b > 0 && b < path.length ? [{ stations: l, from: path[a], to: path[b], fast: outside(l, (i) => !s.skip.includes(i), (i) => platform.includes(i)) }] : []; });
/** 一整段改走快車軌（只停快車軌也有月台的站；全部都有時就全部不停）或慢車軌（每站停） */
export const setLane = (s: Service, stations: number[], fast: boolean, line: Line, platform: number[]): Service => { const keep = stations.filter((i) => platform.includes(i)); return withStops(s, [...stopsOf(s, line).filter((i) => !stations.includes(i)), ...(!fast ? stations : keep.length < stations.length ? keep : [])], line); };

/** 用選單指定端點。每站都停的車種延長後仍然每站停；本來就有通過站的，延長的部分通過。縮短時取消範圍外的站 */
export function setEnd(s: Service, side: 'from' | 'to', i: number, line?: Tree): Service {
  const next = withStops(s, [...along(stopsOf(s, line), i, line).filter((x) => (side === 'to' ? x < i : x > i)), i], line);
  return s.skip.length ? next : { ...next, skip: [] };
}
/** 能和 i 開在同一班車上的站 */
const along = (l: number[], i: number, line?: Tree) => (line?.parent ? l.filter((x) => linked(line, x, i)) : l);

export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

/** 【運行系統名稱最長幾個字】 */
export const NAME_MAX = 8;
/** 停車時間可以設定的範圍，秒 */
export const DWELL_RANGE = { min: 10, max: 180, step: 5 };
/** 最多幾種車 */
export const MAX_SERVICES = 5;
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
