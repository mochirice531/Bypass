import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/KS.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { KS_BRANCH, KS_FACTS, KS_FORK, KS_KANA, KS_LINKS, KS_STATIONS } from '../stations/KS.ts';

const CENTRAL = 7, KURIHAMA = 12, MISAKI = KS_BRANCH - 1, URAGA = KS_STATIONS.length - 1;
/** 停靠站以外、中途不停的站；到堀ノ内以後照 rest */
const only = (to: number, ...stops: number[]) => Array.from({ length: to }, (_, i) => i).filter((i) => i && i < KS_BRANCH && !stops.includes(i));
const SOUTH = Array.from({ length: MISAKI - KS_FORK }, (_, k) => KS_FORK + 1 + k);
/** 停車站依維基百科各站頁面（2026-12-31 查閱）：久里浜線每一站都停特急與快特。直達快特與久里浜普通是遊戲加的 */
const templates: LineSpec['templates'] = {
  full: { name: '普通', color: '#999999', from: 0, to: URAGA, skip: [], departs: perHour(6), auto: true, cars: 6 },
  short: { name: '普通（久里浜）', color: '#999999', pattern: 'stripe', from: 0, to: KURIHAMA, skip: [], departs: perHour(4), auto: true, cars: 6 },
  express: { name: '特急', color: '#EA0104', from: 0, to: MISAKI, skip: only(MISAKI, 1, 2, 6, CENTRAL, KS_FORK, ...SOUTH), departs: perHour(4), auto: true, cars: 8 },
  'express-k': { name: '快特', color: '#379412', from: 0, to: MISAKI, skip: only(MISAKI, 1, CENTRAL, KS_FORK, ...SOUTH), departs: perHour(4), auto: true, cars: 8 },
  'express-l': { name: '直達快特', color: '#7F1083', from: 0, to: MISAKI, skip: only(MISAKI, 1, CENTRAL, KS_FORK, KURIHAMA, MISAKI - 1), departs: perHour(3), auto: true, cars: 12 },
};
/** 【各站月台停得下幾節】金沢文庫與三浦海岸 12 節、津久井浜與浦賀 8 節、田浦、安針塚、逸見、県立大学 6 節是查到的；其餘依停車的種別推估 */
const PLATFORMS = [12, 12, 8, 6, 6, 6, 8, 12, 6, 12, 8, 8, 12, 8, 8, 8, 12, 12, 8, 8, 8];
/** 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts */
const level: Level = {
  start: { services: [{ id: 'express', ...templates.express, departs: perHour(6) }, { id: 'full', ...templates.full, departs: perHour(6) }], hardware: { points: { 0: 'x', [URAGA - 1]: 'x' }, passing: [1, 5, KS_FORK], platform: [1, KS_FORK], quad: [], long: false, depot: [KURIHAMA] } },
  fleet: 160, fixed: '這一段照現在的軌道行駛，不能改建。京急久里浜到京急長沢、三浦海岸到三崎口，兩站之間都只有一股軌道。',
  goals: [
    { peak: 155, trust: 0, teach: '車太擠了。多開幾班，或把車接長，哪一種都行' },
    { peak: 138, trust: 0, teach: '開到三崎口的車，一小時最多大約 10 班。再多就會在單線上遇到。有些車只開到京急久里浜也可以' },
    { peak: 138, far: 29.4, trust: 0, teach: '特急停的站多，坐最遠的人比較慢。換成快特，或讓短程的人改搭只到京急久里浜的車' },
    { peak: 122, far: 29.4, reserve: 12, trust: 0, teach: '開到三崎口的班次到上限了，接下來把車接長，或加開只到京急久里浜的車。12 節停不進 YRP野比，不能在那裡等對向的車，後半段也很空。加掛的 4 節在哪一站切離？' },
  ],
  extras: [],
  far: { label: '三崎口到金沢文庫', from: [MISAKI], to: [0] },
  local: { label: '各站旅客', from: KS_STATIONS.map((_, i) => i), max: 40 },
};
export const KS = defineLine({
  id: 'KS', base: { id: 'keikyu-ks', code: 'KK', name: '京急南段', name2: 'Keikyu South', peakDir: -1, stations: KS_STATIONS, parent: KS_STATIONS.map((_, i) => (i === KS_BRANCH ? KS_FORK : i - 1)), mono: [KURIHAMA, KURIHAMA + 1, MISAKI - 1],
    cars: { base: 8, sizes: [4, 6, 8, 12], spare: 6, couple: [CENTRAL, KS_FORK, KURIHAMA], add: 4, time: 60, platforms: PLATFORMS } },
  color: '#0E8F8A', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: 1, pm: 1, night: 1 },
  // 定員、加減速與間隔照京急本線
  params: { capacity: 976, speedKmh: 90, stopLoss: 24, dwell: 20, doorRate: 60, headway: 70, platformClear: 20 },
  train: { cars: 8, doors: 3 },
  question: '過了京急久里浜只有一股軌道。12 節的長車開到哪裡為止？', opening: 198, ways: ['往三崎口、浦賀', '往金沢文庫'],
  level, evening: { goals: [{ peak: 120, reserve: 48, trust: 0, teach: '傍晚的人比早上少。哪一種車少開幾班，能省下最多車廂？' }], far: { label: '金沢文庫到三崎口', from: [0], to: [MISAKI] }, local: level.local },
  templates, extraColors: ['#0D83C3', '#C74A10', '#00A0A0'], surges: [], links: KS_LINKS, facts: KS_FACTS, kana: KS_KANA,
  fiction: '現實中這一段的車最長 8 節，「直達快特」和「普通（久里浜）」是遊戲加的。金沢文庫往品川的車不在這張圖上。',
  terms: { 特急: '停主要的站，過了堀ノ内每一站都停', 快特: '比特急少停追浜和汐入', 普通: '每一站都停，開往浦賀', '普通（久里浜）': '每一站都停，只開到京急久里浜，現實中沒有這種車', 直達快特: '12 節。過了堀ノ内，只停月台夠長的京急久里浜、三浦海岸與三崎口。現實中沒有這種車' },
});
