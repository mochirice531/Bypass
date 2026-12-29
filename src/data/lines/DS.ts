import { perHour } from '../../core/timetable.ts';
import type { SurgeEvent } from '../events.ts';
import { FLOWS } from '../flow/DS.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { DS_FACTS, DS_KANA, DS_LINKS, DS_STATIONS } from '../stations/DS.ts';

const M = 60, DAISHI = 3, HIGASHI = 4, LAST = 6;
/** 大師線平常只有普通。「區間車」與「快車」是遊戲加的，現實中沒有 */
const templates: LineSpec['templates'] = {
  full: { name: '普通', color: '#C2185B', from: 0, to: LAST, skip: [], departs: perHour(6), auto: true, cars: 4 },
  short: { name: '區間車', color: '#999999', from: 0, to: HIGASHI, skip: [], departs: perHour(4), auto: true, cars: 4 },
  express: { name: '快車', color: '#EA0104', from: 0, to: LAST, skip: [1, 2, 4, 5], departs: perHour(4), auto: true, cars: 4 },
};
/** 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts */
const level: Level = {
  start: { services: [{ id: 'full', ...templates.full, departs: perHour(6) }], hardware: { points: { 0: 'x', 3: 'x', 5: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [LAST] } },
  fleet: 32,
  goals: [
    { peak: 150, trust: 2, teach: '月台只有 4 節長。車不能接長，還有什麼辦法？' },
    { peak: 125, trust: 1, teach: '班次加倍，等車的時間也少一半。車廂還夠嗎？' },
    { peak: 125, far: 11, trust: 2, teach: '每一站都停，去小島新田的人就慢。少停幾站的車要開幾班？' },
    { peak: 125, far: 11, reserve: 12, trust: 2, teach: '每多一組車，就要多 4 節。哪一種車開到一半就能回頭？' },
  ],
  extras: [],
  far: { label: '京急川崎到小島新田', from: [0], to: [LAST] },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 20 },
};
/** 川崎大師的新年參拜人很多是真的；人數與時間是假設值 */
const newYear: SurgeEvent = {
  id: 'daishi', name: '新年參拜', place: DAISHI, hour: 14,
  story: '新年第一次參拜，川崎大師的參道上都是人。拜完的人都要搭回京急川崎，中午和下午各有一批。',
  tip: '月台只停得下 4 節，一組車載不了多少人。車庫在終點小島新田，每一組要隔開幾分鐘。',
  waves: [{ i: DAISHI, people: 4275, from: 3 * M, peak: 11 * M, to: 22 * M }, { i: DAISHI, people: 4725, from: 27 * M, peak: 37 * M, to: 50 * M }],
  dirs: [-1], park: {}, keep: true, end: 66 * M, limit: 1300, grace: 150, dwell: 45, rest: 60, background: 1, perDot: 30, best: 2, good: 3,
  shift: { from: -4, to: 4, over: 25000 },
};
export const DS = defineLine({
  id: 'DS', base: { id: 'keikyu-ds', code: 'KK', name: '京急大師線', name2: 'Keikyu Daishi Line', peakDir: 1, stations: DS_STATIONS, under: [5], cars: { base: 4, sizes: [4, 6], spare: 4, couple: [], add: 4, time: 60, platforms: DS_STATIONS.map(() => 4) } },
  color: '#C2185B', ink: '#fff', flows: FLOWS, dirs: { am: 1, noon: 1, pm: -1, night: -1 },
  source: '客流是推估的：依京急公布的 2025 年度各站一天平均上下車人數。早上最擠的一小時有多少人，沒有找到公開數字。',
  params: { capacity: 488, speedKmh: 60, stopLoss: 24, dwell: 20, doorRate: 30, headway: 100, platformClear: 30, turnback: 240 },
  train: { cars: 4, doors: 3 },
  question: '月台只停得下 4 節，車不能接長。要怎麼多載一些人？', note: '客流是推估的。', opening: 180, ways: ['往小島新田', '往京急川崎'],
  level, evening: { goals: [{ peak: 120, far: 12.5, reserve: 16, trust: 1, teach: '傍晚換成往京急川崎的車比較擠，人比早上少。車可以少開幾組？' }], far: { label: '小島新田到京急川崎', from: [LAST], to: [0] }, local: level.local },
  templates, extraColors: ['#0D83C3', '#7F1083', '#C74A10'], surges: [newYear], links: DS_LINKS, facts: DS_FACTS, kana: DS_KANA,
  fiction: '軌道設備的位置是示意。現實中大師線只有普通，「區間車」和「快車」是遊戲加的。京急各線的標誌都是淺藍色，這條線的顏色是遊戲用來分辨的。',
  terms: { 普通: '每一站都停', 區間車: '每站都停，只開到東門前', 快車: '只停川崎大師，現實中沒有這種車' },
});
