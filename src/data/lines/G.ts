import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/G.ts';
import type { SurgeEvent } from '../events.ts';
import { defineLine, SOURCE, type Level, type LineSpec } from '../line.ts';
import { G_FACTS, G_LINKS, G_STATIONS, G_UNDER } from '../stations/G.ts';

const M = 60;
const LAST = 18;
const templates: LineSpec['templates'] = {
  full: { name: '全程車', color: '#008659', from: 0, to: LAST, skip: [], departs: perHour(6), auto: true },
  short: { name: '區間車', color: '#F8B61C', from: 0, to: 11, skip: [], departs: perHour(4), auto: true },
  express: { name: '快車', color: '#F47CB4', from: 0, to: LAST, skip: [1, 2, 6, 8, 11, 13, 14], departs: perHour(2), auto: true },
};
/**
 * 考題：一組車載不完，兩組怎麼排在人最多的前後？小巨蛋離起點松山只有兩站，車一派就到，早到就載不滿。
 * 人潮依 2026 年 11 月小巨蛋散場的形狀放大。
 */
const event: SurgeEvent = {
  id: 'arena', name: '小巨蛋散場', place: 2, hour: 22,
  story: '小巨蛋的演唱會散場，人潮湧進車站往市區去。平常的車剛從松山開來，車上還很空，預備車也停在松山。',
  tip: '一組載不完。兩組要排在一起，還是一前一後拉開？',
  cue: ['看著月台慢慢變滿。第一組要在最擠之前到，還是之後？', '月台有沒有變少？下一組要接在什麼時候？'],
  waves: [{ i: 2, people: 27000, from: 4 * M, peak: 16 * M, to: 38 * M }],
  dirs: [1], park: { t0: 3 },
  end: 56 * M, limit: 5000, grace: 180, dwell: 75, background: 1, perDot: 100, best: 2, good: 3,
};
const level: Level = {
  start: { services: [{ id: 'full', ...templates.full, departs: perHour(8) }], hardware: { points: { 0: 'x', 3: 'siding', 4: 'x', 8: 'x', 11: 'siding', 13: 'x', 15: 'siding', 17: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [16] }, times: { noon: { full: 8, short: 4 }, night: { full: 8, short: 4 } } },
  fleet: 24,
  goals: [
    { peak: 130, trust: 2, teach: '先把班次加上去' },
    { peak: 100, trust: 3, teach: '車不夠全部開到新店，讓一部分車提早折返' },
    { peak: 96, reserve: 3, trust: 2, teach: '找出最擠的那一段，再想區間車要在哪裡折返' },
  ],
  extras: [{ id: 'far', name: '新店到西門 20 分內', who: '新店的旅客', teach: '少停幾站，遠的人就早到', far: 20 }],
  far: { label: '新店到西門', from: [LAST], to: [7] },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 40 },
};
export const G = defineLine({
  id: 'G', base: { id: 'trtc-g', code: 'G', name: '松山新店線', name2: 'Songshan-Xindian Line', peakDir: -1, stations: G_STATIONS.slice(0, LAST + 1), under: G_UNDER.filter((i) => i <= LAST) },
  color: '#008659', ink: '#fff', flows: FLOWS, source: SOURCE, dirs: { am: -1, noon: -1, pm: 1, night: 1 },
  question: '人都集中在北半段。車要在哪裡折返？', opening: 193, ways: ['往新店', '往松山'],
  level, evening: { goals: [{ peak: 100, far: 22, reserve: 8, trust: 2, teach: '回新店的人不能多等，該少開哪一種車？' }], far: { label: '西門到新店', from: [7], to: [LAST] }, local: level.local },
  templates, extraColors: ['#9B59B6', '#F47CB4', '#00A0A0'], surges: [event], links: G_LINKS, facts: G_FACTS,
});
