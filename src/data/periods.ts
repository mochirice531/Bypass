/** 一天分成四個時段。停靠站、起訖站與軌道全天共用，各時段只能改多久一班。所有路線的時段相同 */
export type PeriodId = 'am' | 'noon' | 'pm' | 'night';
export interface Period {
  id: PeriodId; name: string; en: string;
  /** 從幾點到幾點（不含） */ from: number; to: number;
  /** 代表的一小時：編排班表時看這一小時 */ hour: number;
}
export const PERIODS: Period[] = [
  { id: 'am', name: '早尖峰', en: 'Morning Peak', from: 6, to: 10, hour: 8 },
  { id: 'noon', name: '日間', en: 'Daytime', from: 10, to: 16, hour: 15 },
  { id: 'pm', name: '晚尖峰', en: 'Evening Peak', from: 16, to: 20, hour: 18 },
  { id: 'night', name: '夜間', en: 'Night', from: 20, to: 24, hour: 21 },
];
export const DAY = { from: PERIODS[0].from, to: PERIODS.at(-1)!.to };
export const HOURS = Array.from({ length: DAY.to - DAY.from }, (_, k) => DAY.from + k);
/** 半夜（收班後的加班車）算夜間 */
export const periodAt = (hour: number) => PERIODS.find((p) => hour >= p.from && hour < p.to) ?? PERIODS.at(-1)!;
export const periodOf = (id: PeriodId) => PERIODS.find((p) => p.id === id)!;
export const isPeriod = (x: unknown): x is PeriodId => PERIODS.some((p) => p.id === x);
