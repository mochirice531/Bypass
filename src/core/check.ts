import { PERIODS } from '../data/periods.ts';
import type { LineDef } from '../data/line.ts';
import { MAX_SERVICES } from './edit.ts';
import { kindsIn, paired } from './mates.ts';
import { linked } from './route.ts';
import { THRU } from './through.ts';
import type { Service } from './types.ts';

// 檢查從檔案或瀏覽器讀回來的內容。主線、沙盒與路線檔共用
export const whole = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
export const list = (x: unknown, ok: (v: unknown) => boolean): boolean => Array.isArray(x) && x.every(ok);
export const object = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const second = (x: unknown) => typeof x === 'number' && x >= 0 && x < 3600;

/** 【環狀線最多幾種車】五格，加上系統補開的車 */
const RING_SERVICES = 12;
/** 班表與設備要符合這條路線：站數、機廠位置 */
export function checks({ line, level, templates, params }: LineDef) {
  const n = line.stations.length, station = (x: unknown) => whole(x, 0, n - 1), section = (x: unknown) => whole(x, 0, n - 2);
  /** 列車長度、加掛的站與讓路的站，只有車輛以「節」計算的路線才有 */
  const lengths = (x: Record<string, unknown>) => (x.cars === undefined || !!line.cars?.sizes.includes(x.cars as number)) && (x.yields === undefined || (!!line.cars && list(x.yields, station)))
    && (x.couple === undefined || (!!line.cars && object(x.couple) && line.cars.couple.includes(x.couple.at as number) && x.couple.cars === line.cars.add && (x.couple.side === 'from' || x.couple.side === 'to')));
  const service = (x: unknown): boolean => object(x) && typeof x.id === 'string' && x.id !== THRU && x.link === undefined && x.id.length < 40 && typeof x.name === 'string' && x.name.length < 40 && typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color) && (x.pattern === undefined || x.pattern === 'stripe' || x.pattern === 'dot')
    && station(x.from) && station(x.to) && (x.from as number) < (x.to as number) && linked(line, x.from as number, x.to as number) && list(x.skip, station) && Array.isArray(x.departs) && x.departs.length === 2 && x.departs.every((l) => list(l, second) && l.length <= 40)
    && typeof x.auto === 'boolean' && (x.dwell === undefined || (object(x.dwell) && Object.entries(x.dwell).every(([k, v]) => station(+k) && whole(v, 0, 600))))
    && lengths(x) && (x.mate === undefined || (typeof x.mate === 'string' && !!line.parent));
  const services = (x: unknown): boolean => list(x, service) && (x as unknown[]).length > 0 && kindsIn(x as Service[]) <= (line.ring ? RING_SERVICES : MAX_SERVICES) && (x as Service[]).every((s) => !s.mate || paired(line, x as Service[], s)) && new Set((x as Service[]).map((s) => s.id)).size === (x as unknown[]).length;
  /** 各時段的班次：時段與車種都要存在。開局班表會替還沒加開的車種先留班次，所以預設的車種也算 */
  const times = (x: unknown, ids: string[]): boolean => object(x) && Object.entries(x).every(([id, own]) => PERIODS.some((p) => p.id === id && id !== 'am') && object(own)
    && Object.entries(own).every(([k, v]) => (ids.includes(k) || k in templates) && whole(v, 0, 40)));
  const plan = (x: unknown): boolean => {
    if (!object(x) || !services(x.services) || !object(x.hardware)) return false;
    if (x.times !== undefined && !times(x.times, (x.services as Service[]).map((s) => s.id))) return false;
    if (x.slots !== undefined && !(line.ring && object(x.slots) && typeof x.slots.am === 'string' && typeof x.slots.pm === 'string')) return false;
    const h = x.hardware;
    return list(h.passing, station) && list(h.platform, station) && list(h.quad, section) && list(h.depot, station) && (h.depot as unknown[]).join() === level.start.hardware.depot.join() && typeof h.long === 'boolean' && (h.signal === undefined || (h.signal === true && !!params?.quick))
      && object(h.points) && Object.entries(h.points).every(([k, v]) => section(+k) && ['/', '\\', 'x', 'siding'].includes(v as string));
  };
  return { services, plan };
}
