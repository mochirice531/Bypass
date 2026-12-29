import { perHour } from '../../core/timetable.ts';
import type { SurgeEvent } from '../events.ts';
import { FLOWS } from '../flow/KB.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { KB_FACTS, KB_KANA, KB_LINKS, KB_STATIONS } from '../stations/KB.ts';

const M = 60;
const LAST = 15;
/** 停靠站以外、中途不停的站 */
const only = (...stops: number[]) => Array.from({ length: LAST + 1 }, (_, i) => i).filter((i) => i && i !== LAST && !stops.includes(i));
/** 停車站依阪急電鐵 2025 年的停車案內。短程普通是遊戲的稱呼，對應實際開到西宮北口的普通 */
const templates: LineSpec['templates'] = {
  full: { name: '普通', color: '#111111', from: 0, to: LAST, skip: [], departs: perHour(10), auto: true },
  short: { name: '短程普通', color: '#717071', from: 0, to: 7, skip: [], departs: perHour(6), auto: true },
  express: { name: '特急', color: '#EA5504', from: 0, to: LAST, skip: only(2, 7, 8, 10), departs: perHour(6), auto: true },
  'express-c': { name: '通勤特急', color: '#EA5504', pattern: 'stripe', from: 0, to: LAST, skip: only(2, 5, 7, 8, 10), departs: perHour(6), auto: true },
  'express-s': { name: '準特急', color: '#EA5504', pattern: 'dot', from: 0, to: LAST, skip: only(2, 5, 7, 8, 10, 12), departs: perHour(6), auto: true },
  'express-q': { name: '急行', color: '#F7AB00', from: 0, to: LAST, skip: only(2, 5, 7, 8, 9, 10, 11, 12, 13, 14), departs: perHour(6), auto: true },
  'express-r': { name: '快速', color: '#008CD6', from: 0, to: LAST, skip: only(2, 6, 7, 8, 9, 10, 11, 12, 13, 14), departs: perHour(6), auto: true },
};
/**
 * 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts。
 * 全部開普通最不擠，但太慢；特急開得越多，人越往特急擠。要讓一部分快車多停幾站，把人分開。
 */
const level: Level = {
  start: { services: [{ id: 'express', ...templates.express, departs: perHour(10) }, { id: 'full', ...templates.full, departs: perHour(10) }], hardware: { points: { 0: 'x', 4: 'x', 7: 'x', 14: 'x' }, passing: [4, 7, 12], platform: [4, 7], quad: [], long: false, depot: [7] } },
  fleet: 34,
  goals: [
    { peak: 200, trust: 2, teach: '再加特急，人還是擠特急。換一種多停幾站的快車試試' },
    { peak: 180, trust: 3, teach: '讓兩種快車停不同的站，把人分開' },
    { peak: 180, far: 29, trust: 2, teach: '從神戸三宮出發的人不能等太久，停站最少的車還是要有幾班' },
    { peak: 180, far: 29, reserve: 8, trust: 2, teach: '西宮北口有車庫，普通車不必每班都開到神戸三宮' },
  ],
  // 不蓋設施做不到：建設額度的用途
  extras: [{ id: 'far', name: '神戸三宮到大阪梅田 27 分', who: '從神戸通勤的人', teach: '特急再密一點，慢車就擋在前面。額度夠蓋幾處待避線，該分在哪幾站？', far: 27 }],
  far: { label: '神戸三宮到大阪梅田', from: [LAST], to: [0] },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 40 },
};
/**
 * 考題：接駁車一批一批送人到園田，要在下一批來之前把上一批載走。預備車從西宮北口開來，在園田當場掉頭。
 * 神崎川的防潮閘門關閉時列車在園田折返，是真實的做法；人數與時間是假設值。
 */
const typhoon: SurgeEvent = {
  id: 'typhoon', name: '颱風關閘門', place: 4, hour: 18,
  story: '颱風接近，神崎川的防潮閘門關上了，大阪梅田到園田之間沒有車。往神戸回家的人搭接駁車到園田，一批接著一批。',
  tip: '列車改在園田掉頭，班次變少。接駁車分兩批到，留一組車給第二批。',
  cue: ['第一批人到了。預備車從西宮北口開來要幾分鐘，現在派嗎？', '下一批接駁車快到了。月台還站得下嗎？'],
  waves: [{ i: 4, people: 8500, from: 3 * M, peak: 9 * M, to: 18 * M }, { i: 4, people: 9500, from: 24 * M, peak: 32 * M, to: 42 * M }],
  dirs: [1], park: {},
  cut: { i: 4, why: '閘門關著，大阪梅田到園田沒有車', services: [{ id: 'full', ...templates.full, from: 4, departs: perHour(8) }] },
  end: 64 * M, limit: 4500, grace: 180, dwell: 60, background: 0.5, perDot: 60, best: 2, good: 3,
};
export const KB = defineLine({
  id: 'KB', base: { id: 'hankyu-kb', code: 'HK', name: '神戸線', name2: 'Kobe Line', peakDir: -1, stations: KB_STATIONS, under: [] },
  color: '#0068B7', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: 1, pm: 1, night: 1 },
  source: '客流是推估的：依阪急電鐵公布的 2025 年各站平日人數，以及早上最擠的一小時神崎川到十三 35,800 人。',
  // 8 節車廂；定員依官方公布的最擠一小時 24 班、共 24,768 人
  params: { capacity: 1032, speedKmh: 105, stopLoss: 40, dwell: 25, doorRate: 40, headway: 85, platformClear: 30 },
  train: { cars: 8, doors: 3 },
  question: '所有人都想搭特急。怎麼讓他們願意搭別班？', note: '客流是推估的。', opening: 212, ways: ['往神戸三宮', '往大阪梅田'],
  level, evening: { goals: [{ peak: 155, far: 30, reserve: 15, trust: 2, teach: '傍晚的人比早上少，哪一種車可以少開？' }], far: { label: '大阪梅田到神戸三宮', from: [0], to: [LAST] }, local: level.local },
  templates, extraColors: ['#009D6B', '#7F1083', '#008CD6'], surges: [typhoon], links: KB_LINKS, facts: KB_FACTS, kana: KB_KANA,
  fiction: '軌道設備的位置是示意。現實中，通勤特急、準特急、快速等車種各有行駛的時段；「短程普通」是遊戲裡的稱呼。',
  terms: {
    特急: '停站最少的快車，全天都有', 通勤特急: '特急再加停塚口', 準特急: '通勤特急再加停六甲', 急行: '大阪這一段開得快，西宮北口以西每站都停', 快速: '比急行多停武庫之荘，少停塚口', 普通: '每一站都停', 短程普通: '每站都停，只開到西宮北口',
  },
});
