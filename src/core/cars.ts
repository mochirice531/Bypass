import { stopsAt } from './route.ts';
import type { Dir, Line, Plan, Service } from './types.ts';

/**
 * 每種車可以有不同的長度，也能在途中加掛或切離幾節。只有寫了 line.cars 的路線才有；其他路線每列車一樣長，結果和原本完全相同。
 * 這種路線的車輛以「節」計算：車輛上限、用車與預備車都是。
 */
export const unitOf = (line: Pick<Line, 'cars'>) => (line.cars ? '節' : '組');
/** 畫面上的寫法：環狀線一列一列派車，寫「列」 */
export const unitName = (line: Pick<Line, 'cars' | 'ring'>) => (line.ring ? '列' : unitOf(line));
/** 加掛以外的長度 */
export const carsOf = (line: Pick<Line, 'cars'>, s: Pick<Service, 'cars'>) => s.cars ?? line.cars!.base;
/** 加掛的那幾節掛著開的範圍 */
export const joinedOf = (s: Pick<Service, 'from' | 'to' | 'couple'>): [number, number] | null => (!s.couple ? null : s.couple.side === 'to' ? [s.couple.at, s.to] : [s.from, s.couple.at]);
/** 從 i 站往 dir 開出時有幾節 */
export function carsAt(line: Pick<Line, 'cars'>, s: Service, i: number, dir: Dir) {
  const own = carsOf(line, s), j = joinedOf(s);
  return j && s.couple && (dir > 0 ? i >= j[0] && i < j[1] : i > j[0] && i <= j[1]) ? own + s.couple.cars : own;
}
/** 停在 i 站時最長有幾節，加掛的那一站算長的 */
export function longestAt(line: Pick<Line, 'cars'>, s: Service, i: number) { const j = joinedOf(s); return carsOf(line, s) + (j && i >= j[0] && i <= j[1] ? s.couple!.cars : 0); }
/** 整趟最長幾節 */
export const longest = (line: Pick<Line, 'cars'>, s: Service) => carsOf(line, s) + (s.couple?.cars ?? 0);
/** 載客量是標準長度的幾倍 */
export const ratioAt = (line: Pick<Line, 'cars'>, s: Service, i: number, dir: Dir) => (line.cars ? carsAt(line, s, i, dir) / line.cars.base : 1);
/** 可以加掛或切離的站：設備有，又在行駛範圍中間，而且會停 */
export const coupleSpots = (line: Pick<Line, 'cars'>, s: Service) => (line.cars?.couple ?? []).filter((i) => i > s.from && i < s.to && !s.skip.includes(i));
/** 停靠站的月台不夠長的地方 */
export function overlong(line: Line, plan: Plan): { service: number; station: number; cars: number; max: number }[] {
  const max = line.cars?.platforms;
  return !max ? [] : plan.services.flatMap((s, service) => max.flatMap((m, i) => (stopsAt(s, i, line) && longestAt(line, s, i) > m ? [{ service, station: i, cars: longestAt(line, s, i), max: m }] : [])));
}
/** 停靠站或起訖站改了以後，不能再加掛的就拿掉；讓路站也只留行駛範圍內的 */
export function tidy(line: Pick<Line, 'cars'>, s: Service): Service {
  if (!line.cars) return s;
  const { couple, yields, ...rest } = s, ok = couple && coupleSpots(line, s).includes(couple.at), l = yields?.filter((i) => i > s.from && i < s.to && !s.skip.includes(i));
  return (couple && !ok) || (yields && l!.length !== yields.length) ? { ...rest, ...(ok && { couple }), ...(l?.length && { yields: l }) } : s;
}
