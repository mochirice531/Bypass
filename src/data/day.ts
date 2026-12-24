import type { Dir, Line } from '../core/types.ts';
import { FLOWS, MONTH } from './realFlow.ts';
import { tamsuiXinyi } from './tamsuiXinyi.ts';

/** 一天分成四個時段。停靠站、起訖站與軌道全天共用，各時段只能改多久一班 */
export type PeriodId = 'am' | 'noon' | 'pm' | 'night';
export interface Period {
  id: PeriodId; name: string; en: string;
  /** 從幾點到幾點（不含） */ from: number; to: number;
  /** 代表的一小時：編排班表時看這一小時 */ hour: number;
  /** 【時段倍率】真實人數乘上幾倍，只能在 0.85 到 1.15 之間 */ scale: number;
  /** 人比較多的方向 */ dir: Dir;
}
export const PERIODS: Period[] = [
  { id: 'am', name: '早尖峰', en: 'Morning Peak', from: 6, to: 10, hour: 8, scale: 1, dir: -1 },
  { id: 'noon', name: '日間', en: 'Daytime', from: 10, to: 16, hour: 15, scale: 1, dir: 1 },
  { id: 'pm', name: '晚尖峰', en: 'Evening Peak', from: 16, to: 20, hour: 18, scale: 1.05, dir: 1 },
  { id: 'night', name: '夜間', en: 'Night', from: 20, to: 24, hour: 21, scale: 1, dir: 1 },
];
export const DAY = { from: PERIODS[0].from, to: PERIODS.at(-1)!.to };
export const HOURS = Array.from({ length: DAY.to - DAY.from }, (_, k) => DAY.from + k);
/** 半夜（收班後的加班車）算夜間 */
export const periodAt = (hour: number) => PERIODS.find((p) => hour >= p.from && hour < p.to) ?? PERIODS.at(-1)!;
export const periodOf = (id: PeriodId) => PERIODS.find((p) => p.id === id)!;
export const isPeriod = (x: unknown): x is PeriodId => PERIODS.some((p) => p.id === x);
export const SOURCE = `客流取自臺北捷運 ${MONTH}平日平均（政府資料開放授權條款第 1 版），依真實客流微調，在哪一站轉乘是推估的。`;

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
const off = (od: number[][], i: number) => sum(od.map((r) => r[i]));
/** 各站一整天上下車的人數，決定施工要佔多少額度。不隨時段改變 */
const busy = tamsuiXinyi.stations.map((_, i) => sum(FLOWS.map((f) => sum(f.od[i]) + off(f.od, i))));
/** 早上從各站上車、下車的人數：住在附近與在附近上班的人。疏運散場的人依它決定往哪裡去 */
const dawn = FLOWS.find((f) => f.hour === PERIODS[0].hour)!.od;
const homes = { live: dawn.map(sum), work: dawn.map((_, i) => off(dawn, i)) };

/** 某一小時的路線與客流；半夜沒有資料，用最後一小時的。進出站只算在這一站進出閘門的人；從別線轉來或要轉走的另外列 */
const lines = new Map<number, Line>();
export function lineAt(hour: number): Line {
  const h = hour < DAY.from || hour >= DAY.to ? DAY.to - 1 : hour, old = lines.get(h);
  if (old) return old;
  const f = FLOWS.find((x) => x.hour === h)!, { scale: k, dir } = periodAt(h), od = k === 1 ? f.od : f.od.map((r) => r.map((v) => v * k));
  const line: Line = {
    ...tamsuiXinyi, id: `${tamsuiXinyi.id}-${h}`, peakDir: dir, first: PERIODS[0].dir, od, busy, homes,
    stations: tamsuiXinyi.stations.map((s, i) => { const by = (f.tin[i] + f.tout[i]) * k; return { ...s, inn: Math.round(Math.max(0, sum(od[i]) - f.tin[i] * k)), out: Math.round(Math.max(0, off(od, i) - f.tout[i] * k)), transfer: Math.round(by) || null }; }),
  };
  lines.set(h, line);
  return line;
}
export const lineOf = (id: PeriodId) => lineAt(periodOf(id).hour);
/** 早尖峰的路線，也用來查站名、距離與施工額度 */
export const line = lineOf('am');
