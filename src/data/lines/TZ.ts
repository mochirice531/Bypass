import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/TZ.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { TZ_FACTS, TZ_KANA, TZ_LINKS, TZ_STATIONS } from '../stations/TZ.ts';

const LAST = 18;
/** 停靠站以外、中途不停的站 */
const only = (to: number, ...stops: number[]) => Array.from({ length: to }, (_, i) => i).filter((i) => i && !stops.includes(i));
const WEST = [13, 14, 15, 16, 17];
/** 停車站依阪急電鐵的停車案內（2025 年）。短程普通是遊戲的稱呼，對應實際開到雲雀丘花屋敷的普通 */
const templates: LineSpec['templates'] = {
  full: { name: '普通', color: '#111111', from: 0, to: LAST, skip: [], departs: perHour(10), auto: true },
  short: { name: '短程普通', color: '#717071', from: 0, to: 13, skip: [], departs: perHour(6), auto: true },
  express: { name: '急行', color: '#F7AB00', from: 0, to: LAST, skip: only(LAST, 2, 8, 9, 10, 11, 12, ...WEST), departs: perHour(6), auto: true },
  'express-t': { name: '特急', color: '#EA5504', from: 0, to: 12, skip: only(12, 2, 10, 11), departs: perHour(4), auto: true },
  'express-c': { name: '通勤特急', color: '#EA5504', pattern: 'stripe', from: 0, to: 12, skip: only(12, 2, 8, 10, 11), departs: perHour(4), auto: true },
  'express-k': { name: '通勤急行', color: '#F7AB00', pattern: 'stripe', from: 0, to: LAST, skip: only(LAST, 2, 6, 7, 8, 9, 10, 11, 12, ...WEST), departs: perHour(6), auto: true },
  'express-j': { name: '準急', color: '#009D6B', from: 0, to: LAST, skip: only(LAST, 1, 2, 6, 7, 8, 9, 10, 11, 12, ...WEST), departs: perHour(6), auto: true },
};
/**
 * 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts。
 * 站很密，急行一下就追上普通。普通要在庄内、曽根或雲雀丘花屋敷讓路，讓得越久，沿線的人越慢。
 */
const level: Level = {
  start: { services: [{ id: 'express', ...templates.express, departs: perHour(8) }, { id: 'full', ...templates.full, departs: perHour(8) }], hardware: { points: { 0: 'x', 5: 'x', 11: 'x', 17: 'x' }, passing: [4, 6, 12, 13], platform: [6, 12, 13], quad: [], long: false, depot: [13] } },
  fleet: 34,
  goals: [
    { peak: 195, trust: 2, teach: '急行載不下。多停曽根、岡町的車，能不能分走一些人' },
    { peak: 182, trust: 3, teach: '再加一種快車，和急行停不同的站。班數要湊得整齊，普通才讓得過來' },
    { peak: 182, far: 35.7, trust: 2, teach: '從宝塚來的人要早點到。多停站的車太多，他們就慢了' },
    { peak: 182, far: 35.7, reserve: 8, trust: 2, teach: '雲雀丘花屋敷有車庫，普通不必每班都開到宝塚' },
  ],
  // 不蓋設施做不到：建設額度的用途
  extras: [{ id: 'far', name: '宝塚到大阪梅田 34 分', who: '從宝塚通勤的人', teach: '急行開到每 5 分鐘一班時，誰來不及讓路？在哪裡讓？', far: 34 }],
  far: { label: '宝塚到大阪梅田', from: [LAST], to: [0] },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 40 },
};
export const TZ = defineLine({
  id: 'TZ', base: { id: 'hankyu-tz', code: 'HK', name: '宝塚線', name2: 'Takarazuka Line', peakDir: -1, stations: TZ_STATIONS, under: [] },
  color: '#C74A10', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: 1, pm: 1, night: 1 },
  source: '客流是推估的：依阪急電鐵公布的 2025 年各站平日人數，以及早上最擠的一小時三国到十三 29,800 人。',
  // 8 節車廂，定員沿用神戸線；彎道多，跑得比神戸線慢
  params: { capacity: 1032, speedKmh: 80, stopLoss: 40, dwell: 25, doorRate: 40, headway: 85, platformClear: 30 },
  train: { cars: 8, doors: 3 },
  question: '站很密，快車一下就追上普通車。讓普通車在哪裡等？', note: '客流是推估的。', opening: 213, ways: ['往宝塚', '往大阪梅田'],
  level, evening: { goals: [{ peak: 160, far: 37, reserve: 18, trust: 2, teach: '傍晚的人比早上少，兩種快車還需要都開嗎？' }], far: { label: '大阪梅田到宝塚', from: [0], to: [LAST] }, local: level.local },
  templates, extraColors: ['#008CD6', '#7F1083', '#00A0A0'], surges: [], links: TZ_LINKS, facts: TZ_FACTS, kana: TZ_KANA,
  fiction: '軌道設備的位置是示意。現實中，特急由能勢電鐵的日生中央開來；特急、通勤特急與準急只在早上往大阪梅田，通勤急行只在傍晚往宝塚。「短程普通」是遊戲裡的稱呼。',
  terms: {
    特急: '停站最少，只開到川西能勢口', 通勤特急: '特急再加停豊中，開到川西能勢口', 急行: '豊中以南開得快，以北每站都停', 通勤急行: '急行再加停曽根、岡町', 準急: '通勤急行再加停中津', 普通: '每一站都停', 短程普通: '每站都停，只開到雲雀丘花屋敷',
  },
});
