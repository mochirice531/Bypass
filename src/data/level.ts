import { perHour } from '../core/timetable.ts';
import type { Plan, Service } from '../core/types.ts';
import type { PeriodId } from './day.ts';

/** far：遠程旅客平均幾分內到達；reserve：要留下幾組預備車 */
export interface Goal { peak: number; far?: number; reserve?: number; teach: string; /** 達成後增加多少額度（億） */ trust: number }
/** 達成全部目標後的進階要求；順序不限，各給 1 億。都要先符合最後一級的混雜率與遠程時間，不要求預備車 */
export interface Extra { id: string; name: string; who: string; teach: string; peak?: number; far?: number; local?: number }
export interface Level {
  start: Plan;
  fleet: number; // 車輛上限
  goals: Goal[]; // 由易到難
  extras: Extra[];
  far: { label: string; from: number[]; to: number[] };
  local: { label: string; from: number[]; /** 沒有寫就是任何一站 */ to?: number[]; max: number };
}

const LAST = 27;
const EXPRESS_STOPS = [0, 2, 4, 7, 8, 9, 10, 11, 12, 15, 18, 21, LAST];

export const DWELL_RANGE = { min: 10, max: 180, step: 5 };

export const TEMPLATES: Record<'full' | 'express' | 'short', Omit<Service, 'id'>> = {
  full: { name: '全程車', color: '#E3002C', from: 0, to: LAST, skip: [], departs: perHour(6), auto: true },
  express: { name: '快車', color: '#F47CB4', from: 0, to: LAST, skip: Array.from({ length: LAST + 1 }, (_, i) => i).filter((i) => !EXPRESS_STOPS.includes(i)), departs: perHour(2), auto: true },
  short: { name: '區間車', color: '#7AC142', from: 4, to: 21, skip: [], departs: perHour(4), auto: true },
};
export const EXTRA_COLORS = ['#F39800', '#0070BD', '#8A5FA8'];
export const MAX_SERVICES = 5;

/** 住在這些小站的人不搭快車，快車開太多時會等很久 */
const SMALL = [16, 17, 19, 20, 22, 23, 24, 25, 26];

/** 【早尖峰的目標】開局每 10 分一班。數字由試算訂出：每一級至少三種解法，見 tests/level.test.ts */
export const level: Level = {
  start: { services: [{ id: 'full', ...TEMPLATES.full }], hardware: { points: { 0: 'x', 3: 'siding', 21: 'siding', 26: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [22] } },
  fleet: 26,
  goals: [
    { peak: 180, trust: 1, teach: '加車就會變鬆' },
    { peak: 135, trust: 1, teach: '把車放在最擠的地方' },
    { peak: 135, far: 35.5, trust: 2, teach: '快車讓遠程旅客早到' },
    { peak: 135, far: 35.5, reserve: 4, trust: 1, teach: '從最空的車省起' },
    { peak: 135, far: 35.5, reserve: 5, trust: 1, teach: '用更少的車做到同樣的事' },
  ],
  extras: [
    { id: 'far', name: '淡水到台北車站 31.5 分內', who: '遠程旅客', teach: '快車越密，等車越短', far: 31.5 },
    { id: 'peak', name: '最擠 88% 以下', who: '市區旅客', teach: '班次加滿了，還能把車加長', peak: 88 },
    { id: 'local', name: '小站平均 22 分內', who: '小站旅客', teach: '全程車越密，小站越快', local: 22 },
  ],
  far: { label: '淡水到台北車站', from: [LAST], to: [9] },
  local: { label: '小站旅客', from: SMALL, max: 27 },
};
/** 【晚尖峰的目標】接在早尖峰之後。早上的五級都還成立才算；沿用同一份班表就過得去的，直接給成績 */
export const evening: Level = {
  ...level, extras: [],
  goals: [
    { peak: 125, trust: 1, teach: '同一份班表，傍晚也要撐得住' },
    { peak: 118, far: 36, reserve: 3, trust: 1, teach: '只改傍晚的班距，照樣留下預備車' },
  ],
  // 傍晚是回家的方向：從市區各站回到小站
  far: { label: '台北車站到淡水', from: [9], to: [LAST] },
  local: { label: '回小站的旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), to: SMALL, max: 25 },
};
/** 日間與夜間沒有要求，只看班表能不能成立 */
const quiet: Level = { ...evening, goals: [], local: { ...evening.local, max: Infinity } };
export const levelOf = (id: PeriodId): Level => ({ am: level, noon: quiet, pm: evening, night: quiet })[id];
/** 整條路線的全部目標，依達成的順序 */
export const course: Level = { ...level, goals: [...level.goals, ...evening.goals] };
