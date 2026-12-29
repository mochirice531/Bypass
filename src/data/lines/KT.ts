import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/KT.ts';
import type { SurgeEvent } from '../events.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { KT_BRANCH, KT_FACTS, KT_FORK, KT_KANA, KT_LINKS, KT_STATIONS } from '../stations/KT.ts';

const M = 60;
const LAST = 27, SENRI = 35;
/** 停靠站以外、中途不停的站 */
const only = (...stops: number[]) => Array.from({ length: LAST }, (_, i) => i).filter((i) => i && !stops.includes(i));
/** 停車站依阪急電鐵的停車案內（2025 年）。短程普通、千里線是遊戲的稱呼，對應開到高槻市與北千里的普通 */
const templates: LineSpec['templates'] = {
  full: { name: '普通', color: '#111111', from: 0, to: LAST, skip: [], departs: perHour(6), auto: true },
  short: { name: '短程普通', color: '#717071', from: 0, to: 13, skip: [], departs: perHour(6), auto: true },
  'express-n': { name: '千里線', color: '#0068B7', from: 0, to: SENRI, skip: [], departs: perHour(6), auto: true },
  express: { name: '特急', color: '#EA5504', from: 0, to: LAST, skip: only(1, 4, 10, 13, 18, 22, 26), departs: perHour(6), auto: true },
  'express-c': { name: '通勤特急', color: '#EA5504', pattern: 'stripe', from: 0, to: LAST, skip: only(1, 10, 13, 18, 22, 24, 25, 26), departs: perHour(6), auto: true },
  'express-s': { name: '準特急', color: '#EA5504', pattern: 'dot', from: 0, to: LAST, skip: only(1, 4, 10, 13, 18, 22, 24, 25, 26), departs: perHour(6), auto: true },
  'express-q': { name: '急行', color: '#F7AB00', from: 0, to: LAST, skip: only(1, 4, 5, 10, 13, 18, 22, 23, 24, 25, 26), departs: perHour(6), auto: true },
  'express-j': { name: '準急', color: '#009D6B', from: 0, to: LAST, skip: only(1, 2, 4, 5, 9, 10, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26), departs: perHour(6), auto: true },
};
/**
 * 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts。
 * 京都線與千里線的車在淡路匯成一條。班數互相整除時才輪得過來，所以加一種車，常常要讓另一種少開。
 */
const level: Level = {
  start: { services: [{ id: 'express', ...templates.express, departs: perHour(6) }, { id: 'full', ...templates.full, departs: perHour(10) }, { id: 'express-n', ...templates['express-n'], departs: perHour(8) }], hardware: { points: { 0: 'x', 6: 'x', 12: 'x', 21: 'x', 26: 'x', 34: 'x' }, passing: [4, 6, 7, 10, 13, 18, 22], platform: [4, 10, 13, 18, 22], quad: [], long: false, depot: [7, 22] } },
  fleet: 46,
  goals: [
    { peak: 190, trust: 2, teach: '人都擠在特急。特急要多幾班，別的車就得讓出淡路的空檔' },
    { peak: 182, trust: 3, teach: '三種車的班數一樣，或剛好是一半，在淡路才能輪流通過' },
    { peak: 182, far: 46, trust: 2, teach: '從京都來的人要早點到，停得少的車不能太少' },
    { peak: 182, far: 46, reserve: 8, trust: 2, teach: '開到京都的車很長，一班要用很多車。普通不必都開到底' },
  ],
  // 不蓋設施做不到：建設額度的用途
  extras: [{ id: 'far', name: '165% 以下，京都到大阪 43 分', who: '從京都通勤的人', teach: '普通車少開一點，特急就跑得順，只是千里線來的車會擋在淡路前面。在哪裡讓？', peak: 165, far: 43 }],
  far: { label: '京都河原町到大阪梅田', from: [LAST], to: [0] },
  local: { label: '各站旅客', from: Array.from({ length: SENRI + 1 }, (_, i) => i), max: 40 },
};
/**
 * 考題：京都線的車借不到別條線的，只能靠自己省下來的。梅田的尾軌近，但只停得下三組；正雀的車庫遠，要先開過十三再回頭。
 * 十三離煙火會場近是真的；人數與時間是假設值。神戸線與宝塚線的同一場煙火是城市事件，見 joint.ts。
 */
const fireworks: SurgeEvent = {
  id: 'yodogawa', name: '淀川煙火', place: 1, hour: 20,
  story: '淀川的煙火放完了，看煙火的人走進十三。往京都和千里回家的人，都等在同一個月台。',
  tip: '梅田站後面的車幾分鐘就到，但只停得下 3 組。正雀的車要先開到梅田再掉頭，要早一點派。',
  cue: ['人越來越多了。梅田的車很快就到，太早派會載不滿。', '下一組要從哪裡開？正雀的車要比較久才到。'],
  waves: [{ i: 1, people: 36000, from: 3 * M, peak: 20 * M, to: 52 * M }],
  dirs: [1], park: { t0: 2 },
  end: 75 * M, limit: 5000, grace: 270, dwell: 75, rest: 400, background: 1, perDot: 100, best: 2, good: 3,
  shift: { from: -4, to: 4, over: 60000 },
};
export const KT = defineLine({
  id: 'KT', base: { id: 'hankyu-kt', code: 'HK', name: '京都線', name2: 'Kyoto Line', peakDir: -1, stations: KT_STATIONS, under: [], parent: KT_STATIONS.map((_, i) => (i === KT_BRANCH ? KT_FORK : i - 1)) },
  color: '#00794F', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: 1, pm: 1, night: 1 },
  source: '客流是推估的：依阪急電鐵公布的 2025 年各站平日人數，以及早上最擠的一小時上新庄到淡路 25,600 人。',
  // 8 節車廂，定員沿用神戸線
  params: { capacity: 1032, speedKmh: 95, stopLoss: 40, dwell: 25, doorRate: 40, headway: 85, platformClear: 30 },
  train: { cars: 8, doors: 3 },
  question: '千里線的車也要擠進淡路這個路口。每種車各留幾個空檔？', note: '客流是推估的，含千里線。', opening: 199, ways: ['往京都、北千里', '往大阪梅田'],
  level, evening: { goals: [{ peak: 160, far: 47, reserve: 16, trust: 2, teach: '傍晚的人比早上少，千里線和京都線可以一起少開' }], far: { label: '大阪梅田到京都河原町', from: [0], to: [LAST] }, local: level.local },
  templates, extraColors: ['#008CD6', '#7F1083', '#00A0A0'], surges: [fireworks], links: KT_LINKS, facts: KT_FACTS, kana: KT_KANA,
  fiction: '軌道設備的位置是示意。現實中，許多車由淡路開進地下鐵堺筋線，遊戲裡算成在淡路換車；千里線的車多數也往堺筋線。「短程普通」「千里線」是遊戲裡的車種稱呼。',
  terms: {
    特急: '停站最少的快車，全天都有', 通勤特急: '不停淡路，加停西院、大宮', 準特急: '特急再加停西院、大宮', 急行: '準特急再加停上新庄、西京極', 準急: '淡路到高槻市停得少，其他大多每站停', 普通: '每一站都停', 短程普通: '每站都停，只開到高槻市', 千里線: '每站都停，由淡路轉往北千里',
  },
});
