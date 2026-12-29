import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/LG.ts';
import type { SurgeEvent } from '../events.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { LG_FACTS, LG_LINKS, LG_STATIONS, LG_UNDER } from '../stations/LG.ts';

const M = 60;
const LAST = 8;
const templates: LineSpec['templates'] = {
  full: { name: '全程車', color: '#7DB95B', from: 0, to: LAST, skip: [], departs: perHour(12), auto: true },
  short: { name: '區間車', color: '#0070BD', from: 0, to: 6, skip: [], departs: perHour(6), auto: true },
  express: { name: '快車', color: '#F47CB4', from: 0, to: LAST, skip: [2, 3, 6], departs: perHour(5), auto: true },
};
/**
 * 考題：兩端輪流變滿，一端先、一端後，各有兩波。車太早開走，後面的人還是會積滿。
 * 平常的車越密越好過，所以由 shift 微調開放的時刻，讓各種班表的難度接近。
 * 人數是示意值，形狀參考三鶯線與環狀線通車首日的報導。
 */
const event: SurgeEvent = {
  id: 'opening', name: '通車首日', place: 0, hour: 14,
  story: '萬大線第一天載客，大家都想搶先搭。莒光的人先到，中正紀念堂的人晚一點才來，而且比較多。兩端都會再來一波。',
  tip: '兩端都要有車，但不會同時擠滿。太早派，車開走後人還是會積滿。',
  cue: ['看著兩端的月台。人夠多了，再派第一組。', '另一端也在變擠。下一組什麼時候派？'],
  waves: [
    { i: 8, people: 4500, from: 2 * M, peak: 8 * M, to: 20 * M }, { i: 0, people: 2000, from: 4 * M, peak: 12 * M, to: 20 * M },
    { i: 0, people: 5000, from: 12 * M, peak: 18 * M, to: 34 * M }, { i: 8, people: 1500, from: 16 * M, peak: 22 * M, to: 30 * M },
  ],
  dirs: [1, -1], park: { t0: 2 },
  end: 52 * M, limit: 1800, grace: 180, dwell: 60, background: 1, perDot: 30, best: 3, good: 4, shift: { from: 0, to: 14, over: 4000 },
};
const level: Level = {
  start: { services: [], hardware: { points: { 0: 'x', 2: 'siding', 3: 'x', 6: 'siding', 7: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [LAST] }, times: { noon: { full: 8, short: 4, express: 0 }, night: { full: 8, short: 4, express: 0 } } },
  fleet: 19,
  goals: [
    { peak: 150, trust: 2, teach: '全程車多開幾班，看要多密才載得下' },
    { peak: 150, reserve: 8, trust: 3, teach: '不用每班都開到莒光，省下來的車留著備用' },
    { peak: 150, reserve: 8, far: 17.5, trust: 2, teach: '從莒光進城太久了，看看哪些站不必每班都停' },
  ],
  // 不蓋設施做不到：建設額度的用途
  extras: [{ id: 'far', name: '120% 以下，莒光到中正紀念堂 14.5 分', who: '坐到底站的人', teach: '快車一直追上前面的車。讓它等，還是讓前面的車等？', peak: 120, far: 14.5 }],
  far: { label: '莒光到中正紀念堂', from: [LAST], to: [0] },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 40 },
};
export const LG = defineLine({
  id: 'LG', base: { id: 'trtc-lg', code: 'LG', name: '萬大線', name2: 'Wanda Line', peakDir: -1, stations: LG_STATIONS, under: LG_UNDER },
  color: '#A1D884', ink: '#111', flows: FLOWS, source: '萬大線還沒通車，客流是推估的：依官方預估每日 24.7 萬人次與規劃報告的各站比例。', dirs: { am: -1, noon: -1, pm: 1, night: 1 },
  // 無人駕駛的中運量：車小、班距可以很密
  params: { capacity: 700, headway: 90, speedKmh: 70, dwell: 25, platformClear: 25, doorRate: 24, turnback: 180 },
  question: '新線要通車了，車不多。怎麼用最少的車載完？', note: '還沒通車，客流是推估的。', opening: 0, ways: ['往莒光', '往中正'],
  level, evening: { goals: [{ peak: 115, reserve: 6, trust: 2, teach: '傍晚坐到遠處的人變多，幾種車的比例要重新想' }], far: { label: '中正紀念堂到莒光', from: [0], to: [LAST] }, local: level.local },
  templates, extraColors: ['#9B59B6', '#F47CB4', '#00A0A0'], surges: [event], links: LG_LINKS, facts: LG_FACTS,
});
