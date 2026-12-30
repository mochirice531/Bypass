import { perHour } from '../../core/timetable.ts';
import type { Hardware } from '../../core/types.ts';
import type { SurgeEvent } from '../events.ts';
import { FLOWS } from '../flow/ML.ts';
import { defineLine, type Level, type LineDef, type LineSpec } from '../line.ts';
import { ML_FACTS, ML_FORKS, ML_LINKS, ML_SLOW, ML_STATIONS } from '../stations/ML.ts';

const M = 60;
/**
 * 道岔與折返線照使用者提供的大都會線軌道圖截圖（2026-12-30 收到，圖上沒有註明出處）。
 * 圖上有的：Aldgate 兩股終點線與交叉道岔、Liverpool Street 西側單股、Moorgate 西側接兩股終點線、Baker Street 東側單股與西側四股、
 * Harrow 往 Uxbridge 那一側的折返線、Rickmansworth 東側、Rayners Lane 東側單股與西側折返線、Watford 終點。
 * 單股都是列車開過以後才倒退通過的方向；靠左行駛時畫出來是「／」，存的是「\\」。
 * Wembley Park 與 Harrow 東側的道岔只在同方向的快慢車軌之間切換，不能掉頭，所以不放。
 * 17（Moor Park）、21、22、32 不在圖上，是示意。
 */
const POINTS: Hardware['points'] = { 0: 'x', 1: '\\', 2: 'x', 7: '\\', 8: 'x', 17: 'x', 18: 'x', 21: 'x', 22: 'x', 24: 'x', 25: 'siding', 26: '\\', 27: 'siding', 32: 'x' };
/** 0.34 以前的開局，讀舊進度時用來分辨哪些不是玩家自己蓋的 */
const OLD: Hardware['points'] = { 0: 'x', 7: 'x', 9: 'x', 12: 'x', 17: 'x', 18: 'x', 21: 'x', 22: 'x', 24: 'x', 26: 'x', 32: 'x' };
/** 四個終點 */
const MOORGATE = 2, AMERSHAM = 22, CHESHAM = 23, WATFORD = 25, UXBRIDGE = 33, BAKER = 8, WEMBLEY = 10, PINNER = 15;
/** 只有慢車軌有月台的站：Harrow 以南、以北 */
const [SOUTH, NORTH] = ML_SLOW;
const templates: LineSpec['templates'] = {
  full: { name: 'Uxbridge', color: '#9B0056', from: 0, to: UXBRIDGE, skip: [], departs: perHour(6), auto: true },
  short: { name: '區間車', color: '#6F6A64', from: 0, to: 27, skip: [], departs: perHour(4), auto: true },
  express: { name: 'Uxbridge 快', color: '#D65A9B', from: 0, to: UXBRIDGE, skip: [...SOUTH], departs: perHour(4), auto: true },
  'express-w': { name: 'Watford', color: '#1F6FA8', from: 0, to: WATFORD, skip: [], departs: perHour(4), auto: true },
  'express-a': { name: 'Amersham', color: '#2E7D4F', from: 0, to: AMERSHAM, skip: [], departs: perHour(4), auto: true },
  'express-c': { name: 'Chesham', color: '#B7791F', from: 0, to: CHESHAM, skip: [], departs: perHour(2), auto: true },
};
/**
 * 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts。
 * 六站的上限 29 分擋住「幾乎全部走快車軌」：每小時只留 4 班慢車時是 31 分。
 * 第 2 級的 39.5 分：每站都停時，四種車的班次怎麼配最快都是 39.8 分，一定要有車走快車軌。
 * Pinner 的 26 分：不蓋月台時找到最快的是 26.6 分，蓋了可以到 24.7 分。
 */
const level: Level = {
  start: {
    services: [{ id: 'full', ...templates.full }, { id: 'express-w', ...templates['express-w'] }, { id: 'express-a', ...templates['express-a'] }, { id: 'express-c', ...templates['express-c'] }],
    hardware: { points: POINTS, /* 這兩站各有四股：兩股通往下一站，兩股到站為止 */ passing: [MOORGATE, BAKER], platform: [MOORGATE, BAKER], quad: [10, 11, 12, 13, 14, 15, 16, 17], long: false, depot: [WEMBLEY, 19, WATFORD, UXBRIDGE] },
  },
  fleet: 48,
  goals: [
    { peak: 130, trust: 2, teach: '先把班次加夠。每站停的車越多，後面的車越容易追上' },
    { peak: 130, far: 39.5, trust: 2, teach: '點路線圖上的「慢」，讓遠方的車改走快車軌，不必跟在慢車後面' },
    { peak: 125, far: 38, trust: 2, teach: '快車軌上沒有月台。有人快，就有人要留在慢車軌停那六站' },
    { peak: 125, far: 38, reserve: 9, trust: 2, teach: '走得快，車就更早回來，同樣的班次可以少用幾組車' },
  ],
  extras: [{ id: 'comfy', name: '最擠 110% 以下', who: '往市區的人', teach: '要很多班次，又要有人願意走慢車軌', peak: 110 },
    { id: 'pinner', name: 'Pinner 平均 26 分以下', who: 'Pinner 的居民', teach: '在軌道檢視點 Pinner，替快車軌加蓋月台，快車就停得下來', spot: { i: PINNER, max: 26 } }],
  far: { label: '四個終點到 Baker Street', from: [AMERSHAM, CHESHAM, WATFORD, UXBRIDGE], to: [BAKER] },
  local: { label: '只有慢車軌的六站', from: [...SOUTH, ...NORTH], max: 29 },
};
/** 考題：預備車就在旁邊，難在什麼時候放出去。球場在車站旁是真的；人數與時間是假設值 */
const match: SurgeEvent = {
  id: 'wembley', name: '球場散場', place: WEMBLEY, hour: 21,
  story: '足球賽結束，看球的人走進 Wembley Park。多數人往市區，也有人回 Harrow 和更遠的地方。',
  tip: '球場旁就停著預備車，但是組數不多。太早全派出去，後面的人潮就沒有車了。',
  cue: ['往市區的月台快滿了。第一組現在就要進站。', '人潮還沒散。第二組留到平常的車走了再補。'],
  waves: [{ i: WEMBLEY, people: 42000, from: 10 * M, peak: 26 * M, to: 54 * M }],
  dirs: [-1, 1], park: { t0: 3 },
  end: 85 * M, limit: 6000, grace: 300, dwell: 75, background: 1, perDot: 100, best: 2, good: 3,
  shift: { from: -5, to: 5, over: 6500 },
};
export const ML: LineDef = { was: OLD, ...defineLine({
  id: 'ML', base: { id: 'london-ml', code: 'ML', name: '大都會線', name2: 'Metropolitan Line', peakDir: -1, stations: ML_STATIONS, under: [], parent: ML_STATIONS.map((_, i) => ML_FORKS[i] ?? i - 1), slowOnly: ML_SLOW },
  color: '#9B0056', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: -1, pm: 1, night: 1 },
  source: '客流是推估的：依英文維基百科所列的各站 2024 年進出站人數；市區取多少、尖峰一小時多少人進城是假設值。',
  params: { capacity: 1000, speedKmh: 90, stopLoss: 35, dwell: 25, doorRate: 45, headway: 120, platformClear: 35, turnback: 300 },
  train: { cars: 8, doors: 3 },
  question: '快車軌是現成的，中間六站卻沒有月台。誰可以走快車軌，誰要留下來停？', note: '客流是推估的，尖峰人數是假設值。', opening: 169, ways: ['往郊區四個終點', '往市區'],
  level, evening: { goals: [{ peak: 110, far: 39, reserve: 16, trust: 2, teach: '傍晚人往郊區走。班次少一點，還是要顧到那六站' }], far: { label: 'Baker Street 到四個終點', from: [BAKER], to: [AMERSHAM, CHESHAM, WATFORD, UXBRIDGE] }, local: level.local },
  templates, extraColors: ['#8E6BB0', '#00A0A0', '#7A756C'], surges: [match], links: ML_LINKS, facts: ML_FACTS,
  terms: { Uxbridge: '在 Harrow 分開，往 Uxbridge', 'Uxbridge 快': '不停 Harrow 以南的兩站', Watford: '在 Moor Park 分開，往 Watford', Amersham: '最遠的主線，往 Amersham', Chesham: '在 Chalfont & Latimer 分開，往 Chesham', 區間車: '往 Uxbridge 的車只開到 Rayners Lane，在車站西邊的折返線掉頭' },
  // 照月台上的路線圖登記：和別的線共用軌道的小站沒有畫圈
  hubs: [0, 1, 2, 4, 5, 8, 9, 10, 13, 21, 22, 27],
  fiction: '站距是示意，中文站名是一般譯名。道岔、折返線與終點月台照真實的軌道圖，但 Moor Park、Amersham、Chesham、Uxbridge 旁的道岔是示意。Wembley Park 到 Moor Park 的四股軌道是真的，哪兩股在外側照遊戲的畫法。替快車軌加蓋月台是虛構的。現實中 Baker Street 以東、Rayners Lane 以西和別的地鐵共用軌道，Harrow 以北的快車軌和國鐵共用，往 Chesham 只有一股軌道，尖峰也只有一部分班次開到 Aldgate，這些都沒有做。',
}) };
