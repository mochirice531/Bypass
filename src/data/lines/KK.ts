import { perHour } from '../../core/timetable.ts';
import type { SurgeEvent } from '../events.ts';
import { FLOWS as JOINED } from '../flow/KH.ts';
import { FLOWS } from '../flow/KK.ts';
import { defineLine, type LineDef, type Level, type LineSpec } from '../line.ts';
import { KK_ALL, KK_BRANCH, KK_FACTS, KK_FORK, KK_KANA, KK_LINKS, KK_STATIONS } from '../stations/KK.ts';

const M = 60, LAST = 36, KAMATA = KK_FORK, KAWASAKI = 13, SHIMMACHI = 21, KAMIOOKA = 31, ROKUGO = 12;
/** 停靠站以外、中途不停的站 */
const only = (to: number, ...stops: number[]) => Array.from({ length: to }, (_, i) => i).filter((i) => i && !stops.includes(i));
const LTD = [3, 7, KAMATA, KAWASAKI, SHIMMACHI, 24, KAMIOOKA], EXP = [...LTD, 5, 16, 22, 26, 29, 30, 33, 35];
/** 停車站依維基百科「京急本線」（2026-12-27 查閱）。短程普通對應實際開到神奈川新町的普通；エアポート快特實際上開進空港線，空港線接進來以前先畫到京急蒲田 */
const templates: LineSpec['templates'] = {
  full: { name: '普通', color: '#999999', from: 0, to: LAST, skip: [], departs: perHour(6), auto: true, cars: 6 },
  short: { name: '短程普通', color: '#999999', pattern: 'stripe', from: 0, to: SHIMMACHI, skip: [], departs: perHour(4), auto: true, cars: 6 },
  express: { name: '特急', color: '#EA0104', from: 0, to: LAST, skip: only(LAST, ...LTD), departs: perHour(6), auto: true, cars: 8 },
  'express-r': { name: '急行', color: '#0D83C3', from: 0, to: LAST, skip: only(LAST, ...EXP), departs: perHour(4), auto: true, cars: 8 },
  'express-k': { name: '快特', color: '#379412', from: 0, to: LAST, skip: only(LAST, KAMATA, KAWASAKI, 24, KAMIOOKA), departs: perHour(6), auto: true, cars: 8 },
  'express-a': { name: 'エアポート快特', color: '#FA9715', from: 0, to: KAMATA, skip: only(KAMATA), departs: perHour(3), auto: true, cars: 8 },
};
/** 【各站月台停得下幾節】依停車的種別推估：停特急、快特的站 12 節，停急行的站 8 節，其餘 6 節 */
const PLATFORMS = Array.from({ length: LAST + 1 }, (_, i) => (i === 0 || i === LAST || LTD.includes(i) ? 12 : EXP.includes(i) ? 8 : 6));
/** 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts */
const level: Level = {
  start: { services: [{ id: 'express', ...templates.express, departs: perHour(10) }, { id: 'full', ...templates.full, departs: perHour(8) }], hardware: { points: { 0: 'x', 9: 'x', 10: 'x', 12: 'x', 13: 'x', 35: 'x' }, passing: [4, 7, KAMATA, KAWASAKI, 16, 18, 20, SHIMMACHI, 28, KAMIOOKA, 34], platform: [7, KAMATA, KAWASAKI, SHIMMACHI, KAMIOOKA], quad: [], long: false, depot: [SHIMMACHI, LAST] } },
  fleet: 246, // 【車廂上限】特急全程掛 12 節要 258 節，刻意不夠：要選哪一段掛長車，或少開別種車
  goals: [
    { peak: 205, trust: 2, teach: '特急載不下，但車廂不夠全程都掛 12 節。哪一段才需要長車？' },
    { peak: 190, reserve: 24, trust: 3, teach: '車廂很缺。普通的月台只停得下 6 節，不能接長，還要開這麼多班嗎？' },
    { peak: 190, joined: true, trust: 3, teach: '直達機場的車要和本線的車搶品川到京急蒲田的軌道。只在京急蒲田和機場之間來回的車不搶，但是乘客要換車' },
    { peak: 190, far: 33.4, joined: true, trust: 2, teach: '加掛要多停 60 秒，坐最遠的人會變慢。停站更少的快特可以補上' },
    { peak: 190, far: 33.4, reserve: 36, joined: true, trust: 2, teach: '哪一種車載不滿？開到機場的車，要全部從品川開嗎？' },
  ],
  extras: [{ id: 'far', name: '金沢文庫到品川 29.5 分', who: '搭最遠的人', teach: '停站最少的快特開得更密，就會追上普通車。普通車要在哪裡等？', far: 29.5 }],
  far: { label: '金沢文庫到品川', from: [LAST], to: [0] },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 25 },
};
/** 【人數與時間】是假設值。煙火散場時建議旅客多走一站到雑色，是真實的做法 */
const fireworks: SurgeEvent = {
  id: 'fireworks', name: '河邊煙火', place: ROKUGO, hour: 20,
  story: '多摩川邊的煙火放完了。看煙火的人都走到六郷土手，這一站只有普通停。',
  tip: '特急有 8 節或 12 節，停不進這裡的 6 節月台。預備車是 6 節的普通。',
  waves: [{ i: ROKUGO, people: 7500, from: 4 * M, peak: 14 * M, to: 34 * M }],
  dirs: [1, -1], park: {}, keep: true,
  end: 60 * M, limit: 2600, grace: 240, dwell: 45, rest: 60, background: 1, perDot: 40, best: 2, good: 3,
  shift: { from: -4, to: 4, over: 40000 },
};
/** 考題：品川那一側不通，從羽田來的人全部要往横浜。京急蒲田能這樣折返，是真實的；原因、人數與時間是假設值 */
const outage: SurgeEvent & { after: number } = {
  id: 'outage', name: '品川側不通', place: KAMATA, hour: 18, after: 1,
  story: '平和島附近的號誌故障，品川到京急蒲田沒有車。從羽田空港來的人，全都改往横浜。',
  tip: '列車改在京急蒲田掉頭，只開普通，班次變少。預備車從神奈川新町開來。',
  waves: [{ i: KAMATA, people: 6000, from: 3 * M, peak: 10 * M, to: 20 * M }, { i: KAMATA, people: 7000, from: 24 * M, peak: 33 * M, to: 44 * M }],
  dirs: [1], park: {},
  cut: { i: KAMATA, why: '號誌故障，品川到京急蒲田沒有車', services: [{ id: 'full', ...templates.full, from: KAMATA, departs: perHour(8) }] },
  end: 66 * M, limit: 3800, grace: 180, dwell: 45, rest: 100, background: 0.5, perDot: 60, best: 2, good: 3,
};
const main: LineSpec = {
  id: 'KK', base: { id: 'keikyu-kk', code: 'KK', name: '京急本線', name2: 'Keikyu Main Line', peakDir: -1, stations: KK_STATIONS, under: [], oneway: { 16: -1, 18: 1, 34: -1 }, cars: { base: 8, sizes: [4, 6, 8, 12], spare: 6, couple: [KAWASAKI, SHIMMACHI], add: 4, time: 60, platforms: PLATFORMS } },
  color: '#1C7FB6', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: 1, pm: 1, night: 1 },
  // 定員依最擠的一小時 24 班、共 27,000 人推算，每節約 122 人
  params: { capacity: 976, speedKmh: 100, stopLoss: 24, dwell: 15, doorRate: 60, headway: 55, platformClear: 15 },
  train: { cars: 8, doors: 3 },
  question: '車太擠時，要多開一班，還是把車接長？', opening: 231, ways: ['往金沢文庫', '往品川'],
  level, evening: { goals: [{ peak: 165, far: 35, reserve: 86, joined: true, trust: 2, teach: '傍晚的人比早上少，長的車也很佔車廂。哪一種可以少開？' }], far: { label: '品川到金沢文庫', from: [0], to: [LAST] }, local: level.local },
  templates, extraColors: ['#7F1083', '#00A0A0', '#C74A10'], surges: [fireworks], emergency: outage, links: KK_LINKS, facts: KK_FACTS, kana: KK_KANA,
  fiction: '各站月台長度是示意，只有單方向能讓路的鶴見、生麦、富岡沒有畫出來。',
  terms: {
    快特: '停站最少，比特急還快', 特急: '快特再加停青物横丁、平和島、神奈川新町', 急行: '停主要的站，比特急多停八站', 普通: '每一站都停', 短程普通: '每站都停，只開到神奈川新町', エアポート快特: '去羽田空港的車，從品川開出後不停。空港線接進來以前，先開到京急蒲田',
  },
};

// 空港線接進來以後：同一份班表、同一次計算。支線從京急蒲田分出去，編號接在金沢文庫後面
const AIRPORT = KK_ALL.length - 1, T3 = AIRPORT - 1, SKIP = only(KAMATA), AIR = Array.from({ length: AIRPORT - LAST }, (_, k) => KK_BRANCH + k);
/** 停車站依維基百科「京急空港線」（2026-12-29 查閱）。横浜和羽田之間的急行在京急蒲田換方向，拆成兩半來寫，見 core/mates.ts */
const airport = {
  'express-h': { name: '特急（羽田）', color: '#EA0104', pattern: 'stripe', from: 0, to: AIRPORT, skip: only(KAMATA + 1, 3, 7, KAMATA), departs: perHour(6), auto: true, cars: 8 },
  'express-j': { name: '快特（羽田）', color: '#379412', pattern: 'stripe', from: 0, to: AIRPORT, skip: [...SKIP, ...AIR.filter((i) => i < T3)], departs: perHour(3), auto: true, cars: 8 },
  'express-a': { ...templates['express-a'], to: AIRPORT, skip: [...SKIP, KAMATA, ...AIR.filter((i) => i < T3)] },
  'express-s': { name: '空港線普通', color: '#999999', pattern: 'dot', from: KAMATA, to: AIRPORT, skip: [], departs: perHour(4), auto: true, cars: 6 },
  'express-y': { name: '急行（横浜側）', color: '#0D83C3', pattern: 'stripe', from: KAMATA, to: LAST, skip: only(LAST, ...EXP).filter((i) => i > KAMATA), departs: perHour(3), auto: true, cars: 8, mate: 'express-w' },
  'express-w': { name: '急行（羽田側）', color: '#0D83C3', pattern: 'stripe', from: KAMATA, to: AIRPORT, skip: [], departs: perHour(3), auto: true, cars: 8, mate: 'express-y' },
} satisfies Partial<LineSpec['templates']>;
/** 散場站是支線的終點。人數與時間是假設值 */
const late: SurgeEvent = {
  id: 'late-flights', name: '班機晚到', place: AIRPORT, hour: 21,
  story: '下午的雷雨讓許多班機晚到，分成兩批，擠在晚上降落。拿到行李的人，一起走進第1・第2航廈的車站。',
  tip: '車站後面停得下幾組，馬上就能開。其他的車從神奈川新町來，要先開到京急蒲田，再進機場掉頭。',
  waves: [{ i: AIRPORT, people: 6200, from: 3 * M, peak: 11 * M, to: 22 * M }, { i: AIRPORT, people: 7000, from: 27 * M, peak: 37 * M, to: 50 * M }],
  dirs: [-1], park: { [`t${AIRPORT}`]: 1 }, keep: true,
  end: 66 * M, limit: 2700, grace: 180, dwell: 60, rest: 100, background: 1, perDot: 50, best: 2, good: 3,
  shift: { from: -4, to: 4, over: 60000 },
};
const joined: LineSpec = {
  ...main,
  base: { ...main.base, id: 'keikyu-kh', stations: KK_ALL, parent: KK_ALL.map((_, i) => (i === KK_BRANCH ? KAMATA : i - 1)), under: AIR.slice(1), /** 早上是去機場的人多，和往品川的人反方向 */ against: AIR.map((i) => i - 1), cars: { ...main.base.cars!, platforms: [...PLATFORMS, ...AIR.map(() => 8)] } },
  flows: JOINED, templates: { ...templates, ...airport },
  level: { ...level, fleet: 300, // 【車廂上限】比只有本線時多 54 節，不夠每班機場的車都從品川開
    start: { services: [{ ...level.start.services[0], departs: perHour(8), couple: { at: SHIMMACHI, cars: 4, side: 'to' } }, level.start.services[1], { id: 'express-h', ...airport['express-h'] }], hardware: { ...level.start.hardware, points: { ...level.start.hardware.points, [KK_BRANCH - 1]: 'x', [AIRPORT - 1]: 'x' } } } },
  /** 接上以後煙火的人多一成：人數照舊時，有一種班表不派車也過得了 */
  surges: [{ ...fireworks, waves: fireworks.waves.map((w) => ({ ...w, people: 8400 })) }, late], emergency: { ...outage, cut: { ...outage.cut!, services: [...outage.cut!.services, { id: 'express-s', ...airport['express-s'] }] } },
  fiction: `${main.fiction}横浜和羽田之間的直達車，在京急蒲田換方向至少停 3 分鐘，這個時間是推估的。京急各線的標誌都是淺藍色，空港線的顏色是遊戲用來分辨的。`,
  terms: { ...main.terms, 'エアポート快特': '從品川直達羽田空港的兩座航廈，中間都不停', '特急（羽田）': '停法和特急一樣，過了京急蒲田每一站都停', '快特（羽田）': '只停京急蒲田和兩座航廈', 空港線普通: '每一站都停，只在京急蒲田和羽田空港之間來回', '急行（横浜側）': '横浜和羽田直達車的一半：從京急蒲田往金沢文庫，停法和急行一樣', '急行（羽田側）': '横浜和羽田直達車的另一半：在京急蒲田換方向，接著開往羽田空港，每一站都停' },
  routes: [{ end: LAST, code: '本', name: '京急本線', color: '#1C7FB6', ink: '#fff' }, { end: AIRPORT, code: '空', name: '京急空港線', color: '#0E8F8A', ink: '#fff' }],
};
/** 前幾級只排本線；接進來以後換成有支線的這一份。兩份共用進度與目標 */
const branch = '空港線';
export const KK: LineDef = { ...defineLine(joined), branch, heads: ['往金沢文庫、羽田', '往品川'], aim: '本線往品川，空港線往機場', early: { ...defineLine(main), branch, part: true } };
