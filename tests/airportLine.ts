import { perHour } from '../src/core/timetable.ts';
import type { SurgeEvent } from '../src/data/events.ts';
import { FLOWS } from '../src/data/flow/HA.ts';
import { defineLine, type Level, type LineId, type LineSpec } from '../src/data/line.ts';
import { stations } from '../src/data/stations/stations.ts';
import type { Run, Way } from './ways.ts';

/**
 * 併進京急本線以前的空港線：以機場為起點，兩個方向的車在京急蒲田分開。遊戲裡已經沒有這條路線，
 * 留在這裡測試「開進支線要換方向」的計算，横浜往羽田的直達車會再用到。
 */
/** 分岔站是京急蒲田；往横浜的第一站接在後面 */
const HA_FORK = 6, HA_BRANCH = 10;
/**
 * 空港線，以及開往品川、横浜的一段本線。機場當起點，兩個方向的車才會都在前方分開。
 * 站名、英文、里程（公里）：依維基百科整理。兩座航廈的站名省略「ターミナル」。本線只列空港線的快車會停的站。[站號, 站名, 英文, 與前站距離]
 */
const HA_STATIONS = stations([
  ['17', '羽田空港第1・第2', 'Haneda Airport Terminal 1・2', 0],
  ['16', '羽田空港第3', 'Haneda Airport Terminal 3', 2],
  ['15', '天空橋', 'Tenkubashi', 1.2],
  ['14', '穴守稲荷', 'Anamori-inari', 0.7],
  ['13', '大鳥居', 'Otorii', 0.7],
  ['12', '糀谷', 'Kojiya', 1],
  ['11', '京急蒲田', 'Keikyu Kamata', 0.9],
  ['08', '平和島', 'Heiwajima', 2.3],
  ['04', '青物横丁', 'Aomono-yokocho', 3.5],
  ['01', '品川', 'Shinagawa', 2.2],
  ['20', '京急川崎', 'Keikyu Kawasaki', 3.8],
  ['29', '京急鶴見', 'Keikyu Tsurumi', 3.5],
  ['34', '神奈川新町', 'Kanagawa-shimmachi', 4.7],
  ['35', '京急東神奈川', 'Keikyu Higashi-kanagawa', 0.5],
  ['37', '横浜', 'Yokohama', 1.7],
], { [HA_BRANCH]: HA_FORK });
const M = 60, T3 = 1, KAMATA = HA_FORK, SHINAGAWA = 9, SHIMMACHI = 12, YOKOHAMA = 14;
/** 停車站依維基百科「京急空港線」（2026-12-29 查閱）。「蒲田接續車」是遊戲的稱呼：現實中這段由京急本線的車載 */
const templates: LineSpec['templates'] = {
  full: { name: '特急', color: '#EA0104', from: 0, to: SHINAGAWA, skip: [], departs: perHour(6), auto: true, cars: 8 },
  short: { name: '空港線普通', color: '#999999', from: 0, to: KAMATA, skip: [], departs: perHour(4), auto: true, cars: 6 },
  express: { name: 'エアポート快特', color: '#FA9715', from: 0, to: SHINAGAWA, skip: [2, 3, 4, 5, KAMATA, 7, 8], departs: perHour(3), auto: true, cars: 8 },
  'express-k': { name: '快特', color: '#379412', from: 0, to: SHINAGAWA, skip: [2, 3, 4, 5, 7, 8], departs: perHour(3), auto: true, cars: 8 },
  'express-y': { name: '急行（往横浜）', color: '#0D83C3', from: 0, to: YOKOHAMA, skip: [], departs: perHour(6), auto: true, cars: 8 },
  'express-m': { name: '蒲田接續車', color: '#0D83C3', pattern: 'stripe', from: KAMATA, to: YOKOHAMA, skip: [], departs: perHour(6), auto: true, cars: 8 },
};
/** 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts */
const level: Level = {
  start: { services: [{ id: 'full', ...templates.full, departs: perHour(5) }, { id: 'express-y', ...templates['express-y'], departs: perHour(3) }], hardware: { points: { 0: 'x', 8: 'x', 13: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [KAMATA, SHIMMACHI] } },
  fleet: 128,
  goals: [
    { peak: 150, trust: 2, teach: '品川和横浜兩邊的車，都擠進同一條空港線。哪一邊的人比較多？' },
    { peak: 130, trust: 2, teach: '横浜來的車在京急蒲田換方向，會佔住月台兩分多鐘，後面的車都要等。換車的話，月台馬上空出來，但品川來的車要載更多人' },
    { peak: 130, far: 22.5, trust: 2, teach: '每站都停的車多，後面的車就快不起來。停得少的快特，只載去航廈的人' },
    { peak: 130, far: 22.5, reserve: 32, trust: 2, teach: '直通車要開到横浜再回來，很佔車廂。在蒲田換車可以少開幾班，也可以用短一點的車' },
  ],
  // 不蓋設施做不到：建設額度的用途
  extras: [{ id: 'far', name: '105% 以下，到航廈 20.5 分', who: '趕飛機的人', teach: '換方向的車擋在京急蒲田，後面的快特就過不去。那一站要怎麼改建？', peak: 105, far: 20.5 }],
  far: { label: '品川、横浜到第1・第2航廈', from: [SHINAGAWA, YOKOHAMA], to: [0] },
  local: { label: '各站旅客', from: Array.from({ length: YOKOHAMA + 1 }, (_, i) => i), max: 30 },
};
/** 考題：散場站是終點，兩個方向的車都從這裡開。人數與時間是假設值 */
const late: SurgeEvent = {
  id: 'late-flights', name: '班機晚到', place: 0, hour: 21,
  story: '下午的雷雨讓許多班機晚到，分成兩批，擠在晚上降落。拿到行李的人，一起走進第1・第2航廈的車站。',
  tip: '車站後面停得下幾組，馬上就能開。其他的車從京急蒲田來，要先開到機場再掉頭。',
  waves: [{ i: 0, people: 7700, from: 3 * M, peak: 11 * M, to: 22 * M }, { i: 0, people: 8800, from: 27 * M, peak: 37 * M, to: 50 * M }],
  dirs: [1], park: { t0: 1 },
  end: 66 * M, limit: 2500, grace: 180, dwell: 60, rest: 100, background: 1, perDot: 50, best: 2, good: 3,
  shift: { from: -4, to: 4, over: 60000 },
};
export const HA = defineLine({
  id: 'HA' as LineId, base: { id: 'keikyu-ha', code: 'KK', name: '京急空港線', name2: 'Keikyu Airport Line', peakDir: -1, stations: HA_STATIONS, under: [0, T3, 2, 3, 4], parent: HA_STATIONS.map((_, i) => (i === HA_BRANCH ? HA_FORK : i - 1)),
    // 【掉頭多停幾秒】換駕駛室要走過整列車，120 秒是推估的
    flip: { at: KAMATA, to: HA_BRANCH, time: 120 }, cars: { base: 8, sizes: [4, 6, 8], spare: 8, couple: [], add: 4, time: 60, platforms: HA_STATIONS.map(() => 8) } },
  color: '#0E8F8A', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: -1, pm: 1, night: 1 },
  source: '客流是推估的：依京急公布的 2025 年度各站一天平均上下車人數。從品川、横浜兩邊來的人各佔幾成、早上最擠的一小時有多少人，都沒有找到公開數字。',
  params: { capacity: 976, speedKmh: 90, stopLoss: 24, dwell: 20, doorRate: 45, headway: 90, platformClear: 30 },
  train: { cars: 8, doors: 3 },
  question: '横浜來的車要在京急蒲田換方向，才進得了機場。直接開進去，還是請旅客換車？', note: '客流是推估的。', opening: 180, ways: ['往品川、横浜', '往羽田空港'],
  level, evening: { goals: [{ peak: 150, far: 24, reserve: 54, trust: 2, teach: '傍晚離開機場的人分得比較散。哪一種車可以少開？' }], far: { label: '第1・第2航廈到品川、横浜', from: [0], to: [SHINAGAWA, YOKOHAMA] }, local: level.local },
  templates, extraColors: ['#7F1083', '#00A0A0', '#C74A10'], surges: [late], links: {}, facts: {},
  fiction: '軌道設備的位置是示意，京急蒲田沒有車庫，畫成車庫是代表可以在那裡折返。本線只列出空港線列車會停的站，其他小站的人算在京急蒲田換車。京急各線的標誌都是淺藍色，這條線的顏色是遊戲用來分辨的。',
  terms: { 特急: '開往品川，每一站都停', 快特: '開往品川，空港線只停兩座航廈與京急蒲田', エアポート快特: '開往品川，航廈以外一站都不停，連京急蒲田也不停', '急行（往横浜）': '在京急蒲田換方向，直接開到横浜', 蒲田接續車: '只在京急蒲田和横浜之間跑，去機場的人要換車', 空港線普通: '每站都停，只開到京急蒲田' },
});
export const HA_WAYS: Way[][] = (() => {
  const of = (...run: Run[]) => (pm?: Record<string, number>): Way => ({ run, pm });
  /** 横浜來的車直接開進機場 */
  const direct = of(['full', 4], ['express-k', 4], ['express-y', 4]), dense = of(['full', 10], ['express-y', 5]);
  /** 在京急蒲田換車 */
  const change = of(['full', 5], ['express-k', 3], ['express-m', 5], ['short', 6]), fast = of(['full', 8], ['express-k', 4], ['express-m', 4]);
  return [
    [of(['full', 6], ['express-y', 4])(), of(['full', 4], ['express-k', 6], ['express-m', 4], ['short', 4])(), of(['full', 6], ['express-k', 4], ['express-m', 4])()],
    [direct(), dense(), change(), fast()],
    [direct(), dense(), change(), fast()],
    [direct(), dense(), change(), fast()],
    [direct({ full: 2 }), dense({ full: 6, 'express-y': 4 }), change({ full: 2, 'express-m': 4, short: 5 }), fast({ full: 4, 'express-m': 3 })],
  ];
})();
