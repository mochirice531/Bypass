import { perHour } from '../../core/timetable.ts';
import type { SurgeEvent } from '../events.ts';
import { FLOWS } from '../flow/A.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { A_FACTS, A_LINKS, A_STATIONS } from '../stations/A.ts';

const M = 60, LAST = 21, T2 = 12;
/** 停靠站以外、中途不停的站 */
const only = (to: number, ...stops: number[]) => Array.from({ length: to }, (_, i) => i).filter((i) => i && !stops.includes(i));
/** 直達車停車站：新北產業園區、長庚醫院、機場第一航廈、機場第二航廈；環北直達車再停高鐵桃園站。「加停」的直達車是遊戲的設計 */
const templates: LineSpec['templates'] = {
  full: { name: '普通車', color: '#2B6CB4', from: 0, to: LAST, skip: [], departs: perHour(4), auto: true },
  short: { name: '區間車', color: '#00A0A0', from: 0, to: 9, skip: [], departs: perHour(4), auto: true },
  express: { name: '直達車', color: '#7B3F98', from: 0, to: T2, skip: only(T2, 2, 7, 11), departs: perHour(4), auto: true },
  'express-h': { name: '環北直達車', color: '#938874', from: 0, to: 20, skip: only(20, 2, 7, 11, T2, 17), departs: perHour(2), auto: true },
  'express-m': { name: '加停直達車', color: '#7B3F98', pattern: 'stripe', from: 0, to: T2, skip: only(T2, 1, 2, 5, 7, 8, 11), departs: perHour(4), auto: true },
};
/** 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts */
const level: Level = {
  start: { services: [{ id: 'express', ...templates.express }, { id: 'full', ...templates.full }], hardware: { points: { 0: 'x', 1: 'x', 9: 'siding', 12: 'siding', 19: 'x', 20: 'x' }, passing: [2, 7, 8, 20], platform: [2, 7, 20], quad: [], long: false, depot: [10, 16] } },
  fleet: 31,
  goals: [
    { peak: 110, trust: 2, teach: '往台北車站的人，大多從林口、體育大學一帶上車。區間車只跑到山鼻，省車又載得多' },
    { peak: 95, trust: 3, teach: '兩條路：直達車多停幾站，分走上班的人；或維持直達，讓區間車多開幾班' },
    { peak: 95, far: 48.5, trust: 2, teach: '趕飛機的人坐在往機場的車上。直達車停得越多，就要開得越密' },
    { peak: 95, far: 48.5, reserve: 8, trust: 2, teach: '兩種車不能互相代替，看哪一種還有剩' },
  ],
  extras: [{ id: 'far', name: '台北車站到機場 45.5 分', who: '趕飛機的人', teach: '直達車不多停、又要開得密。上班的人就交給普通車', far: 45.5 }],
  far: { label: '台北車站到機場', from: [0], to: [11, 12], back: true },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 60 },
};
/** 緊急事件：往台北的車停在泰山貴和後面，新北產業園區的人卻照樣從環狀線轉過來。人數與時間是假設值 */
const breakdown: SurgeEvent & { after: number } = {
  id: 'breakdown', name: '泰山貴和列車故障', place: 2, hour: 8, after: 0,
  story: '上班時間，一列車在泰山貴和動不了。往台北車站的車都停在後面，新北產業園區的人卻一直從環狀線轉進來。',
  tip: '故障地點前方只剩台北車站後面的預備車。空車開到新北產業園區掉頭，要十幾分鐘。只有普通車能當預備車。',
  cue: ['車從台北車站開來要十幾分鐘，現在就要想好。', '下一組什麼時候到，剛好接住下一批人？'],
  waves: [{ i: 2, people: 4600, from: 4 * M, peak: 18 * M, to: 40 * M }],
  to: 'work', block: { i: 5, dir: -1, from: 8 * M, to: 23 * M }, orders: 4,
  dirs: [-1], park: { t0: 3 },
  end: 62 * M, limit: 1600, grace: 180, dwell: 60, rest: 150, background: 1, perDot: 40, best: 2, good: 3,
  shift: { from: -4, to: 6, over: 3000 },
};
export const A = defineLine({
  id: 'A', base: { id: 'taoyuan-a', code: 'A', name: '機場捷運', name2: 'Airport MRT', peakDir: -1, stations: A_STATIONS, under: [0, 6, 11, 12, 20], pools: [{ name: '直達車', of: 'express', fleet: 11 }, { name: '普通車', fleet: 20 }] },
  color: '#7B3F98', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: 1, pm: 1, night: 1 },
  source: '客流是推估的：依桃園捷運公司公布的 115 年 11 月各站平均日運量，機場旅客的比例與來處是假設值。',
  // 直達車約 39 分、普通車約 52 分到機場。普通車 4 節、直達車 5 節，其中 1 節放行李。帶行李的人佔空間，定員用較小的推估值
  params: { capacity: 650, speedKmh: 66, stopLoss: 75, dwell: 35, doorRate: 26, headway: 90, platformClear: 30 },
  train: { cars: 4, doors: 3 },
  question: '直達車多停幾站，上班的人就不擠；趕飛機的人卻會變慢。怎麼排？', note: '直達車與普通車是不同的車，不能互相代替。客流是推估的。', opening: 121, ways: ['往機場、老街溪', '往台北車站'],
  level, evening: { goals: [{ peak: 88, far: 50.5, reserve: 9, trust: 2, teach: '下班的人和趕飛機的人走同一個方向。早上的班次，傍晚不必全部照開' }], far: { label: '台北車站到機場', from: [0], to: [11, 12] }, local: level.local },
  templates, extraColors: ['#C74A10', '#008659', '#E0A800'], surges: [], emergency: breakdown, links: A_LINKS, facts: A_FACTS,
  fiction: '軌道設備的位置是示意。「加停直達車」是遊戲的設計，現實中沒有。直達車的 11 組、普通車的 20 組是目前已經交車的數量。',
  terms: { 普通車: '每一站都停，4 節車廂', 區間車: '每站都停，只開到山鼻', 直達車: '停站少，有放行李的車廂，到機場第二航廈', 環北直達車: '直達車再開到環北', 加停直達車: '遊戲的設計：再加停三重、泰山貴和、林口' },
});
