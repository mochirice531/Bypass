import { perHour } from '../../core/timetable.ts';
import type { SurgeEvent } from '../events.ts';
import { FLOWS } from '../flow/KK.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { KK_FACTS, KK_KANA, KK_LINKS, KK_STATIONS } from '../stations/KK.ts';

const M = 60, LAST = 36, KAMATA = 10, KAWASAKI = 13, SHIMMACHI = 21, KAMIOOKA = 31, ROKUGO = 12;
/** 停靠站以外、中途不停的站 */
const only = (to: number, ...stops: number[]) => Array.from({ length: to }, (_, i) => i).filter((i) => i && !stops.includes(i));
const LTD = [3, 7, KAMATA, KAWASAKI, SHIMMACHI, 24, KAMIOOKA], EXP = [...LTD, 5, 16, 22, 26, 29, 30, 33, 35];
/** 停車站依維基百科「京急本線」（2026-12-27 查閱）。短程普通對應實際開到神奈川新町的普通；エアポート快特實際上開進空港線，這裡先畫到京急蒲田 */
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
  fleet: 270,
  goals: [
    { peak: 205, trust: 2, teach: '特急載不下。點「長度」把它接長，不必多佔一班車的位置' },
    { peak: 190, trust: 3, teach: '普通停的小站，月台只停得下 6 節。快車可以接長，普通只能多開' },
    { peak: 190, far: 33.5, trust: 2, teach: '停得少的車跑得快。普通在哪一站讓路，也會影響快車' },
    { peak: 190, far: 33.5, reserve: 60, trust: 2, teach: '最擠的是横浜以南。在神奈川新町加掛，品川那一側就不必拖著 12 節跑' },
  ],
  extras: [{ id: 'far', name: '金沢文庫到品川 30.5 分', who: '搭最遠的人', teach: '停站最少的快特，又要開得密', far: 30.5 }],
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
export const KK = defineLine({
  id: 'KK', base: { id: 'keikyu-kk', code: 'KK', name: '京急本線', name2: 'Keikyu Main Line', peakDir: -1, stations: KK_STATIONS, under: [], oneway: { 16: -1, 18: 1, 34: -1 }, cars: { base: 8, sizes: [4, 6, 8, 12], spare: 6, couple: [KAWASAKI, SHIMMACHI], add: 4, time: 60, platforms: PLATFORMS } },
  color: '#1C7FB6', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: 1, pm: 1, night: 1 },
  source: '客流是推估的：依 2024 年度各站一天平均上下車人數，以及早上最擠的一小時戸部到横浜 31,317 人。',
  // 定員依最擠的一小時 24 班、共 27,000 人推算，每節約 122 人
  params: { capacity: 976, speedKmh: 100, stopLoss: 24, dwell: 15, doorRate: 60, headway: 55, platformClear: 15 },
  train: { cars: 8, doors: 3 },
  question: '車太擠時，要多開一班，還是把車接長？', note: '客流是推估的。', opening: 231, ways: ['往金沢文庫', '往品川'],
  level, evening: { goals: [{ peak: 160, far: 35, reserve: 90, trust: 2, teach: '傍晚的人比早上少，長的車也很佔車廂。哪一種可以少開？' }], far: { label: '品川到金沢文庫', from: [0], to: [LAST] }, local: level.local },
  templates, extraColors: ['#7F1083', '#00A0A0', '#C74A10'], surges: [fireworks], emergency: outage, links: KK_LINKS, facts: KK_FACTS, kana: KK_KANA,
  fiction: '軌道設備的位置與各站月台長度是示意，只有單方向能讓路的鶴見、生麦、富岡沒有畫出來。',
  terms: {
    快特: '停站最少，比特急還快', 特急: '快特再加停青物横丁、平和島、神奈川新町', 急行: '停主要的站，比特急多停八站', 普通: '每一站都停', 短程普通: '每站都停，只開到神奈川新町', エアポート快特: '去羽田空港的車，從品川開出後不停。這裡先畫到京急蒲田',
  },
});
