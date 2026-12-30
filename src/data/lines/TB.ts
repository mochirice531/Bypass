import { perHour } from '../../core/timetable.ts';
import type { SurgeEvent } from '../events.ts';
import { FLOWS } from '../flow/TB.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { TB_FACTS, TB_FORKS, TB_LINKS, TB_STATIONS } from '../stations/TB.ts';

const M = 60;
/** 四條支線的終點：黃、紅、藍、綠 */
const YELLOW = 20, RED = 26, BLUE = 34, GREEN = 41, COLISEUM = 29;
const templates: LineSpec['templates'] = {
  full: { name: '黃線', color: '#F2C200', from: 0, to: YELLOW, skip: [], departs: perHour(6), auto: true },
  short: { name: '區間車', color: '#7A5BA8', from: 0, to: 18, skip: [], departs: perHour(4), auto: true },
  express: { name: '快車', color: '#111111', from: 0, to: YELLOW, skip: [1, 2, 4, 10, 13, 14, 19], departs: perHour(2), auto: true },
  'express-r': { name: '紅線', color: '#E0242B', from: 0, to: RED, skip: [], departs: perHour(6), auto: true },
  'express-b': { name: '藍線', color: '#0095D9', from: 0, to: BLUE, skip: [], departs: perHour(6), auto: true },
  'express-g': { name: '綠線', color: '#3F9C35', from: 0, to: GREEN, skip: [], departs: perHour(6), auto: true },
};
/**
 * 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts。
 * 隧道每小時 24 班寫成最小行車間隔 140 秒：平均分配是 150 秒一班，再多就排不進去。
 */
const level: Level = {
  start: {
    services: [{ id: 'full', ...templates.full, departs: perHour(4) }, { id: 'express-r', ...templates['express-r'], departs: perHour(4) }, { id: 'express-b', ...templates['express-b'], departs: perHour(4) }, { id: 'express-g', ...templates['express-g'], departs: perHour(4) }],
    hardware: { points: { 0: 'x', 2: 'siding', 8: 'x', 11: 'x', 17: 'siding', 19: 'x', 25: 'x', 28: 'x', 30: 'x', 33: 'x', 37: 'x', 40: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [0, 18, 26, 34, 35, 41] },
  },
  fleet: 62,
  goals: [
    { peak: 155, trust: 2, teach: '一小時最多 24 班過得了隧道。加到 24 班，每一班都很寶貴' },
    { peak: 150, far: 48, trust: 2, teach: '每條支線都有人在等。只給人多的那條，別條就要等很久' },
    { peak: 128, far: 48, trust: 2, teach: '四條一樣多不是最好。看哪一條最擠，再想從哪一條拿' },
    { peak: 128, far: 48, reserve: 11, trust: 2, teach: '黃線過了 Concord 人就少了，不必每班都開到底' },
  ],
  // 號誌更新後才做得到：建設額度的用途
  extras: [{ id: 'signal', name: '最擠 116% 以下', who: '擠在隧道裡的人', teach: '24 班怎麼分都不夠。更新號誌，隧道就能多過 6 班', peak: 116 }],
  far: { label: '四條支線的終點到 Embarcadero', from: [YELLOW, RED, BLUE, GREEN], to: [8] },
  local: { label: '各站旅客', from: Array.from({ length: GREEN + 1 }, (_, i) => i), max: 60 },
};
/** 考題：平常往舊金山的車也擠進同一條隧道，預備車要插進空檔。體育館在車站旁是真的；人數與時間是假設值 */
const game: SurgeEvent = {
  id: 'coliseum', name: '體育館散場', place: COLISEUM, hour: 21,
  story: '球賽結束，看球的人走進 Coliseum 車站。有人要過海回舊金山，有人往都柏林，也有人往聖荷西。',
  tip: '往舊金山的人最多。Dublin 和 Hayward 的車庫都在體育館後面，預備車要先開進站，再載客過海。',
  cue: ['過海的人越來越多。Hayward 比較近，Dublin 的車要早點出發。', '第一組載不完。下一組緊跟著，還是等平常的車走了再補？'],
  waves: [{ i: COLISEUM, people: 24000, from: 5 * M, peak: 18 * M, to: 45 * M }],
  dirs: [-1, 1], park: { d35: 1 },
  end: 85 * M, limit: 5000, grace: 300, dwell: 75, background: 1, perDot: 100, best: 2, good: 3,
  shift: { from: -5, to: 5, over: 6500 },
};
export const TB = defineLine({
  id: 'TB', base: { id: 'bart-tb', code: 'TB', name: '跨灣線', name2: 'Transbay Lines', peakDir: -1, stations: TB_STATIONS, under: [], parent: TB_STATIONS.map((_, i) => TB_FORKS[i] ?? i - 1) },
  color: '#0E7FB8', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: -1, pm: 1, night: 1 },
  source: '客流是推估的：依英文維基百科所列的各站一天平均人數（2026 年 8 月），以及海底隧道最擠的一小時 28,000 人（2016 年）。',
  params: { capacity: 1100, speedKmh: 110, stopLoss: 40, dwell: 25, doorRate: 45, headway: 140, quick: 112, platformClear: 40, turnback: 300 },
  gate: { i: 8, name: '海底隧道', max: 24, quick: 30 },
  signal: '全線改用新的號誌，海底隧道每小時能過的班次由 24 班變成 30 班',
  train: { cars: 10, doors: 3 },
  routes: [
    { end: YELLOW, code: 'Y', name: '黃線', color: '#F2C200', ink: '#111' },
    { end: RED, code: 'R', name: '紅線', color: '#E0242B', ink: '#fff' },
    { end: BLUE, code: 'B', name: '藍線', color: '#0095D9', ink: '#111' },
    { end: GREEN, code: 'G', name: '綠線', color: '#3F9C35', ink: '#111' },
  ],
  question: '四條支線擠進一條海底隧道。一小時只過得了 24 班，要給誰？', note: '客流是推估的，隧道的人數是 2016 年。', opening: 218, ways: ['往東灣四條支線', '往舊金山'],
  level, evening: { goals: [{ peak: 125, far: 49, reserve: 22, trust: 2, teach: '傍晚比早上鬆，藍線可以開得最少' }], far: { label: 'Embarcadero 到四條支線的終點', from: [8], to: [YELLOW, RED, BLUE, GREEN] }, local: level.local },
  templates, extraColors: ['#8E6BB0', '#00A0A0', '#7A756C'], surges: [game], links: TB_LINKS, facts: TB_FACTS,
  terms: { 黃線: '往 Pittsburg/Bay Point', 紅線: '在 MacArthur 分開，往 Richmond', 藍線: '在 Bay Fair 分開，往 Dublin/Pleasanton', 綠線: '在 Bay Fair 分開，往 Berryessa', 區間車: '黃線只開一半，到 Concord 掉頭', 快車: '遊戲才有的車種，跳過人少的站' },
  fiction: '站距與軌道設備的位置是示意，中文站名是一般譯名。現實中黃線與紅線還會往南到機場與 Millbrae，另外有不走隧道的橘線，這裡都沒有做；從一條支線到另一條支線的人也沒有算。每班固定 10 節。現在的班次比 24 班少，24 班是用兩班最近隔 2.5 分鐘算的。',
});
