import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/Y.ts';
import { wavesOf, type Closing } from '../closing.ts';
import type { SurgeEvent } from '../events.ts';
import { defineLine, SOURCE, type Level, type LineSpec } from '../line.ts';
import { Y_FACTS, Y_LINKS, Y_STATIONS, Y_UNDER } from '../stations/Y.ts';

const LAST = 13;
const templates: LineSpec['templates'] = {
  full: { name: '全程車', color: '#C9A800', from: 0, to: LAST, skip: [], departs: perHour(8), auto: true },
  // 秀朗橋旁有袋狀軌，加開後馬上就能跑
  short: { name: '區間車', color: '#0070BD', from: 2, to: LAST, skip: [], departs: perHour(4), auto: true },
  express: { name: '快車', color: '#F47CB4', from: 0, to: LAST, skip: [1, 2, 3, 6, 7, 8, 12], departs: perHour(2), auto: true },
};
/**
 * 別線的車幾點到。班距取自平日尖峰的概數，幾點幾分到是示意。
 * 每 5 分與每 10 分一批，所以每 10 分一班的車合得上拍子，每 7.5 分一班反而合不上。
 * 往產業園區的景安和板橋差 2 分：早上兩站的人差不多，傍晚多半在板南線。
 */
const meets: LineSpec['meets'] = [
  { i: 4, from: '中和新蘆線', every: 300, at: 210, walk: 90 },
  { i: 9, from: '板南線', every: 300, at: 270, walk: 150 },
  { i: 10, from: '板南線', every: 300, at: 0, walk: 240 },
  { i: 11, from: '中和新蘆線', every: 600, at: 570, walk: 120 },
];
const M = 60;
/** 板南線的板橋站關閉後，人往四個地方走：環狀線的兩站，與板南線的前後兩站 */
const shut: Closing = { line: 'BL', i: 6, name: '板南線板橋站', to: [['Y', 9, 0.35, 5], ['Y', 10, 0.15, 15], ['BL', 5, 0.2, 12], ['BL', 7, 0.3, 12]] };
/**
 * 考題：平常人很少的線突然要接手。人分兩站到，走得遠的晚到；列車又小，一組載不完。
 * 預備車從產業園區開來，先經過新埔民生：從那裡開始載，到板橋就沒有空位。
 * 新北歡樂耶誕城每年在板橋舉行。關閉車站是遊戲的設定，沒有查到官方這樣管制；人數與走過去的時間是假設值。
 */
const event: SurgeEvent = {
  id: 'xmas', name: '歡樂耶誕城', place: 9, hour: 21,
  story: '新北歡樂耶誕城的演唱會散場了。板南線的板橋站人太多，暫時關閉，列車過站不停。一半的人改搭環狀線。',
  tip: '環狀線的車小，一組載不完。走到新埔民生的人比較晚到，別太早把車用完。',
  cue: ['預備車停在新北產業園區，開到板橋要幾分鐘？', '新埔民生的人到了嗎？看著兩站的月台，決定要不要再派一組。'],
  waves: wavesOf('Y', [{ line: 'BL', people: 24000, time: [6, 18, 34], share: [[6, 1, 0]] }, { line: 'Y', people: 4000, time: [6, 18, 34], share: [[9, 1, 0]] }], shut),
  shut: { name: shut.name, moves: '一半的人改到環狀線的板橋與新埔民生，另一半走到板南線的府中與新埔' },
  dirs: [-1], park: { t13: 3 },
  end: 64 * M, limit: 3000, grace: 180, dwell: 60, background: 1, perDot: 60, best: 2, good: 3,
};
const level: Level = {
  start: { services: [{ id: 'full', ...templates.full, departs: perHour(8) }], hardware: { points: { 0: 'x', 1: 'siding', 4: 'x', 12: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [1] } },
  fleet: 17,
  goals: [
    { peak: 100, wait: 4, reserve: 8, trust: 2, teach: '別線的人一批一批來，班距要合得上這個拍子' },
    { peak: 100, wait: 2.3, reserve: 8, trust: 3, teach: '看圓點幾分走到，讓車剛好在那之後開，兩個方向都要對' },
    { peak: 100, wait: 1.9, reserve: 8, trust: 2, teach: '對準了還是有人要等下一班，加一小段車補在中間' },
  ],
  extras: [],
  far: { label: '大坪林到新北產業園區', from: [0], to: [LAST] },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 60 },
};
export const Y = defineLine({
  id: 'Y', base: { id: 'trtc-y', code: 'Y', name: '環狀線', name2: 'Circular Line', peakDir: -1, stations: Y_STATIONS, under: Y_UNDER },
  color: '#FFDB00', ink: '#111', flows: FLOWS, source: SOURCE, dirs: { am: -1, noon: 1, pm: 1, night: 1 },
  params: { capacity: 650, headway: 150, speedKmh: 65, stopLoss: 26, dwell: 25, platformClear: 30, doorRate: 20, turnback: 240 },
  question: '人不多，大多從別線轉來。多久一班才接得上？', opening: 4.8, ways: ['往產業園區', '往大坪林'],
  meets, level, evening: { goals: [{ peak: 100, wait: 1.7, reserve: 5, trust: 2, teach: '時刻全天共用，傍晚就改區間車的班距，要和全程車合拍' }], far: { label: '新北產業園區到大坪林', from: [LAST], to: [0] }, local: level.local },
  templates, extraColors: ['#9B59B6', '#F47CB4', '#00A0A0'], surges: [event], links: Y_LINKS, facts: Y_FACTS,
});
