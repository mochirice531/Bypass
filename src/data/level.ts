import { perHour } from '../core/timetable.ts';
import type { Plan, Service } from '../core/types.ts';

/** far：遠程旅客平均幾分內到達；reserve：要留下幾組預備車 */
export interface Goal { peak: number; far?: number; reserve?: number; teach: string; /** 達成後增加多少額度（億） */ trust: number }
/** 達成全部目標後的進階要求；順序不限，各給 1 億。都要先符合最後一級的混雜率與遠程時間，不要求預備車 */
export interface Extra { id: string; name: string; who: string; teach: string; peak?: number; far?: number; local?: number }
export interface Level {
  start: Plan;
  fleet: number; // 車輛上限
  /** 一開始就有的額度（億） */
  base?: number;
  goals: Goal[]; // 由易到難
  extras: Extra[];
  far: { label: string; from: number[]; to: number[] };
  local: { label: string; from: number[]; /** 沒有寫就是任何一站 */ to?: number[]; max: number };
}

const LAST = 27;
const EXPRESS_STOPS = [0, 2, 4, 7, 8, 9, 10, 11, 12, 15, 18, 21, LAST];

export const DWELL_RANGE = { min: 10, max: 180, step: 5 };

export const TEMPLATES: Record<'full' | 'express' | 'short', Omit<Service, 'id'>> = {
  full: { name: '全程車', color: '#E3002C', from: 0, to: LAST, skip: [], departs: perHour(8), auto: true },
  express: { name: '快車', color: '#F47CB4', from: 0, to: LAST, skip: Array.from({ length: LAST + 1 }, (_, i) => i).filter((i) => !EXPRESS_STOPS.includes(i)), departs: perHour(2), auto: true },
  short: { name: '區間車', color: '#7AC142', from: 4, to: 21, skip: [], departs: perHour(4), auto: true },
};
export const EXTRA_COLORS = ['#F39800', '#0070BD', '#8A5FA8'];
export const MAX_SERVICES = 5;

export const level: Level = {
  start: { services: [{ id: 'full', ...TEMPLATES.full }], hardware: { points: { 0: 'x', 3: 'siding', 21: 'siding', 26: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [22] } },
  fleet: 26,
  goals: [
    { peak: 180, trust: 1, teach: '加車就會變鬆' },
    { peak: 150, trust: 1, teach: '把車放在最擠的地方' },
    { peak: 150, far: 36, trust: 2, teach: '快車讓遠程旅客早到' },
    { peak: 150, far: 36, reserve: 2, trust: 2, teach: '從最空的車省起' },
    { peak: 150, far: 36, reserve: 3, trust: 2, teach: '用更少的車做到同樣的事' },
  ],
  extras: [
    { id: 'far', name: '淡水到台北車站 30 分內', who: '遠程旅客', teach: '快車越密，等車越短', far: 30 },
    { id: 'peak', name: '最擠 110% 以下', who: '市區旅客', teach: '班次加滿了，還能把車加長', peak: 110 },
    { id: 'local', name: '小站平均 24.5 分內', who: '小站旅客', teach: '慢車不必停下來等快車', local: 24.5 },
  ],
  far: { label: '淡水到台北車站', from: [LAST], to: [9] },
  local: { label: '小站旅客', from: [16, 17, 19, 20, 22, 23, 24, 25, 26], max: 27 },
};
