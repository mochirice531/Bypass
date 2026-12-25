import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/BL.ts';
import type { SurgeEvent } from '../events.ts';
import { defineLine, SOURCE, type Level, type LineSpec } from '../line.ts';
import { BL_FACTS, BL_LINKS, BL_STATIONS, BL_UNDER } from '../stations/BL.ts';

const M = 60;
const LAST = 22;
const templates: LineSpec['templates'] = {
  full: { name: '全程車', color: '#0070BD', from: 0, to: LAST, skip: [], departs: perHour(6), auto: true },
  short: { name: '區間車', color: '#7AC142', from: 4, to: 20, skip: [], departs: perHour(4), auto: true },
  express: { name: '快車', color: '#F47CB4', from: 0, to: LAST, skip: [1, 2, 3, 5, 8, 12, 15, 16, 18, 19, 20], departs: perHour(2), auto: true },
};
/**
 * 考題：預備車先停到哪裡，又要忍到什麼時候才派？散場的人幾乎都往市區去，亞東醫院機廠遠，忠孝復興旁的袋狀軌最近卻朝向不對，都要先開過頭再掉頭。
 * 一開場就派的車太早到，載不滿就開走了，所以停對地方以後還要選時刻。
 * 人潮依 2026 年 11 月大巨蛋散場的形狀放大。
 */
const event: SurgeEvent = {
  id: 'dome', name: '大巨蛋散場', place: 16, hour: 23,
  story: '大巨蛋的演唱會散場，人潮湧進國父紀念館站，幾乎都往市區去。預備車全停在另一頭的亞東醫院機廠。',
  tip: '車要停在人潮的後方，才能順著開進站載客。離得近，不一定到得快。',
  cue: ['車從停的地方開來要多久？第一組幾分到才載得滿？', '這組載走了多少人？最擠的時候過了嗎？'],
  waves: [{ i: 16, people: 30000, from: 10 * M, peak: 23 * M, to: 42 * M }],
  dirs: [-1], park: {}, cap: { d20: 2 },
  end: 64 * M, limit: 5000, grace: 180, dwell: 75, background: 1, perDot: 100, best: 2, good: 3, shift: { from: -4, to: 6, over: 15000 },
};
const level: Level = {
  start: { services: [{ id: 'short', ...templates.short, departs: perHour(6) }, { id: 'full', ...templates.full, departs: perHour(8) }], hardware: { points: { 0: 'x', 1: 'x', 3: 'siding', 8: 'x', 9: 'x', 12: 'x', 14: 'siding', 17: 'x', 19: 'x', 20: 'x', 21: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [4, 20] }, times: { noon: { full: 8, short: 4 }, night: { full: 12, short: 0 } } },
  fleet: 36,
  goals: [
    { peak: 145, trust: 3, teach: '先把班次加上去' },
    { peak: 115, trust: 3, teach: '車不夠全部開全程，中段多開區間車' },
    { peak: 105, reserve: 7, trust: 2, teach: '讓一趟載更多人，再重新想區間車要開到哪裡' },
  ],
  extras: [{ id: 'far', name: '頂埔到台北車站 25 分內', who: '頂埔的旅客', teach: '這次不用省車，讓頂埔的人少等一點', far: 25 }],
  far: { label: '頂埔到台北車站', from: [0], to: [11] },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 40 },
};
export const BL = defineLine({
  id: 'BL', base: { id: 'trtc-bl', code: 'BL', name: '板南線', name2: 'Bannan Line', peakDir: 1, stations: BL_STATIONS, under: BL_UNDER },
  color: '#0070BD', ink: '#fff', flows: FLOWS, source: SOURCE, dirs: { am: 1, noon: 1, pm: -1, night: -1 },
  params: { headway: 110 }, // 【最小行車間隔】這條線最密約 2 分一班
  question: '全系統人最多。車全部開出去也不夠，還能怎麼辦？', opening: 181, ways: ['往南港', '往板橋'],
  level, evening: { goals: [{ peak: 105, far: 27.5, reserve: 10, trust: 2, teach: '傍晚人比較少，別讓車空著跑' }], far: { label: '台北車站到頂埔', from: [11], to: [0] }, local: level.local },
  longer: '全線月台與車輛由 6 節加長為 8 節，每班多載三分之一',
  templates, extraColors: ['#9B59B6', '#F47CB4', '#00A0A0'], surges: [event], links: BL_LINKS, facts: BL_FACTS,
});
