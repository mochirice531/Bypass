import { perHour } from '../../core/timetable.ts';
import type { SurgeEvent } from '../events.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { FLOWS } from '../realFlow.ts';
import { R_FACTS, R_LINKS, R_STATIONS, R_UNDER } from '../stations/R.ts';

const LAST = 27;
const EXPRESS_STOPS = [0, 2, 4, 7, 8, 9, 10, 11, 12, 15, 18, 21, LAST];

const templates: LineSpec['templates'] = {
  full: { name: '全程車', color: '#E3002C', from: 0, to: LAST, skip: [], departs: perHour(6), auto: true },
  express: { name: '快車', color: '#F47CB4', from: 0, to: LAST, skip: Array.from({ length: LAST + 1 }, (_, i) => i).filter((i) => !EXPRESS_STOPS.includes(i)), departs: perHour(2), auto: true },
  short: { name: '區間車', color: '#7AC142', from: 4, to: 21, skip: [], departs: perHour(4), auto: true },
};
/** 住在這些小站的人不搭快車，快車開太多時會等很久 */
const SMALL = [16, 17, 19, 20, 22, 23, 24, 25, 26];

/** 【早尖峰的目標】開局每 10 分一班。數字由試算訂出：每一級至少三種解法，見 tests/level.test.ts */
const level: Level = {
  start: { services: [{ id: 'full', ...templates.full }], hardware: { points: { 0: 'x', 3: 'siding', 21: 'siding', 26: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [22] } },
  fleet: 26, spot: true,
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
const evening: LineSpec['evening'] = {
  goals: [
    { peak: 125, trust: 1, teach: '同一份班表，傍晚也要撐得住' },
    { peak: 118, far: 36, reserve: 3, trust: 1, teach: '只改傍晚的班距，照樣留下預備車' },
  ],
  // 傍晚是回家的方向：從市區各站回到小站
  far: { label: '台北車站到淡水', from: [9], to: [LAST] },
  local: { label: '回小站的旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), to: SMALL, max: 25 },
};

const M = 60;
/** 依出現順序：先看著月台應變，再學會留車，最後要提早排好 */
const surges: SurgeEvent[] = [
  {
    id: 'fireworks', name: '淡水煙火', place: 27, hour: 21,
    story: '漁人碼頭的煙火結束，人潮湧向淡水站，下一站紅樹林也有人在等。預備車就停在淡水後面，隨時能出發。',
    tip: '等的人越多，一趟載走越多；但等太久，月台會滿。',
    cue: ['人還少就派，車會空著走；等太久，月台會滿。什麼時候派？', '看著月台，決定要不要再派一組。'],
    waves: [{ i: 27, people: 14400, from: 8.5 * M, peak: 15.5 * M, to: 30.5 * M }, { i: 26, people: 4600, from: 12.5 * M, peak: 22.5 * M, to: 36.5 * M }],
    dirs: [-1], park: { t27: 2 },
    end: 60 * M, limit: 5000, grace: 180, dwell: 75, background: 1, perDot: 100, best: 1, good: 2,
  },
  {
    id: 'new-year', name: '跨年散場', place: 2, hour: 0,
    story: '煙火剛結束，第一波人潮湧向捷運站。半小時後，跨年晚會也會散場。',
    tip: '人潮分兩波，而且第二波更多。留一組車給第二波。',
    cue: ['第一波來了。派一組疏通，再留一組給第二波。', '看著月台，決定要不要再派一組。'],
    waves: [
      { i: 1, people: 2950, from: 3 * M, peak: 10 * M, to: 22.5 * M }, { i: 2, people: 10750, from: 3 * M, peak: 11.5 * M, to: 24 * M }, { i: 3, people: 3000, from: 3 * M, peak: 11.5 * M, to: 24 * M },
      { i: 1, people: 2650, from: 31 * M, peak: 39.5 * M, to: 50.5 * M }, { i: 2, people: 12050, from: 31 * M, peak: 39.5 * M, to: 52 * M }, { i: 3, people: 3350, from: 31 * M, peak: 41 * M, to: 52 * M },
    ],
    dirs: [1], park: { t0: 3 },
    end: 68 * M, limit: 5000, grace: 240, dwell: 75, background: 1, perDot: 100, best: 2, good: 3, shift: { from: 0, to: 14, over: 20000 },
  },
  {
    id: 'concert', name: '圓山音樂節', place: 13, hour: 22,
    story: '音樂節散場，一半往北、一半往南，兩邊擠在同一座月台。預備車停得遠，要提早決定往哪邊派。',
    tip: '車停得遠，看到人多才派就來不及。先在時間軸上，把到站時刻排在人最多的時候。',
    cue: ['車開到圓山要十幾分鐘，現在就要派。看灰色的預告，人最多時要剛好到站。', '對照灰色的預告，看下一組該幾點到。'],
    waves: [{ i: 13, people: 23500, from: 24 * M, peak: 35 * M, to: 53 * M }, { i: 14, people: 4450, from: 26 * M, peak: 38 * M, to: 53 * M }],
    dirs: [1, -1], park: { t0: 1 },
    end: 73 * M, limit: 5000, grace: 180, dwell: 75, background: 1, perDot: 100, best: 2, good: 3, shift: { from: -7, to: 7, over: 15000 },
  },
];

/** 緊急事件：單側不通，後面的車依序被擋。完成 after 件疏運後出現 */
const emergency: SurgeEvent & { after: number } = {
  id: 'breakdown', name: '民權西路列車故障', place: 9, hour: 8, after: 2,
  story: '尖峰時間，一列車在民權西路動不了。往市區的車全部停在後面，台北車站的人卻越來越多。',
  tip: '故障後，只有停在前方袋狀軌的預備車趕得到。太早派，車開走後人還是會積滿。',
  waves: [{ i: 9, people: 9000, from: 4 * M, peak: 18 * M, to: 32 * M }, { i: 10, people: 2700, from: 4 * M, peak: 18 * M, to: 32 * M }],
  to: 'work', block: { i: 12, dir: -1, from: 8 * M, to: 23 * M }, orders: 3,
  dirs: [-1], park: {},
  end: 60 * M, limit: 4500, grace: 120, dwell: 45, background: 1, perDot: 60, best: 1, good: 2,
};

/** 單線雙向（M24）：不通 40 分鐘，兩個方向輪流走剩下的一股。人數、門檻與放行間隔都是推估，見 tests/turns.test.ts */
const outage: SurgeEvent & { after: number } = {
  id: 'one-track', name: '圓山到劍潭單側不通', place: 14, hour: 18, after: 4,
  story: '傍晚，圓山往劍潭的軌道壞了，要修 40 分鐘。平常不能逆向行駛，這段時間由行控中心特別允許：兩個方向輪流走剩下的一股。',
  tip: '一次放越多班，載得越多，但是對面的人等越久。',
  waves: [{ i: 14, people: 5000, from: 4 * M, peak: 14 * M, to: 46 * M }, { i: 15, people: 3000, from: 4 * M, peak: 14 * M, to: 46 * M }, { i: 12, people: 5000, from: 4 * M, peak: 36 * M, to: 46 * M }],
  block: { i: 13, dir: 1, from: 8 * M, to: 48 * M }, single: true, orders: 3,
  dirs: [1, -1], park: {},
  end: 80 * M, limit: 4000, grace: 180, dwell: 45, background: 1, perDot: 60, best: 0, good: 1,
};

export const R = defineLine({
  id: 'R', base: { id: 'trtc-r', code: 'R', name: '淡水信義線', name2: 'Tamsui-Xinyi Line', peakDir: -1, under: R_UNDER, stations: R_STATIONS },
  color: '#E3002C', ink: '#fff', flows: FLOWS,
  dirs: { am: -1, noon: 1, pm: 1, night: 1 }, scale: { pm: 1.05 },
  question: '早上往市區的車擠不上去。', opening: 248, ways: ['往淡水', '往市區'],
  level, evening, templates, extraColors: ['#F39800', '#0070BD', '#8A5FA8'],
  surges, emergency, outage, tutorial: true, links: R_LINKS, facts: R_FACTS,
  longer: '全線月台與車輛由 6 節加長為 8 節，每班多載三分之一',
});
