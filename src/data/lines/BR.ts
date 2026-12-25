import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/BR.ts';
import type { SurgeEvent } from '../events.ts';
import { defineLine, SOURCE, type Level, type LineSpec } from '../line.ts';
import { BR_FACTS, BR_LINKS, BR_STATIONS, BR_UNDER } from '../stations/BR.ts';

const M = 60;
const LAST = 23;
const templates: LineSpec['templates'] = {
  full: { name: '全程車', color: '#C48C31', from: 0, to: LAST, skip: [], departs: perHour(10), auto: true },
  short: { name: '區間車', color: '#0070BD', from: 0, to: 11, skip: [], departs: perHour(6), auto: true },
  express: { name: '快車', color: '#F47CB4', from: 0, to: LAST, skip: [1, 2, 4, 5, 6, 13, 14, 17, 18, 19, 21], departs: perHour(2), auto: true },
};
/**
 * 考題：空車要從哪一站開始載？往市區的車先到港墘再到西湖，在港墘載滿，西湖的人就上不去。
 * 人潮依 2018 年 7 月 10 日颱風提早下班的真實人數縮減，兩站的人潮重疊，全部從港墘開始載就很難剛好。車小，月台上限也低。
 */
const event: SurgeEvent = {
  id: 'typhoon', name: '颱風提早下班', place: 15, hour: 15,
  story: '颱風接近，下午提早下班。內科的人同時湧向港墘和西湖，都要往市區。車很小，在港墘載滿，下一站西湖的人就上不去。',
  tip: '不必每組都從港墘開始載。空車直接開到西湖，誰要等？',
  cue: ['兩站一起滿起來。第一組要從哪一站開始載？', '現在哪一站比較難消化？下一組要從哪裡開始載？'],
  waves: [{ i: 16, people: 6700, from: 4 * M, peak: 16 * M, to: 38 * M }, { i: 15, people: 6700, from: 6 * M, peak: 20 * M, to: 40 * M }],
  dirs: [-1], park: { d23: 40 },
  end: 64 * M, limit: 1800, grace: 180, dwell: 45, background: 1, perDot: 30, best: 2, good: 3, shift: { from: -4, to: 4, over: 5000 },
};
const level: Level = {
  start: { services: [{ id: 'full', ...templates.full, departs: perHour(15) }], hardware: { points: { 4: 'x', 9: 'x', 11: 'siding', 13: 'x', 14: 'x', 16: 'siding', 20: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [0, LAST] }, times: { noon: { full: 15, short: 4 }, night: { full: 10, short: 6 } } },
  fleet: 40,
  goals: [
    { peak: 150, trust: 2, teach: '先把班次加上去' },
    { peak: 120, trust: 3, teach: '全程車再密也不夠，加開只跑一段的區間車' },
    { peak: 110, reserve: 3, trust: 2, teach: '班距到底了，改從折返的地方想' },
  ],
  extras: [],
  far: { label: '動物園到南京復興', from: [0], to: [10] },
  local: { label: '各站旅客', from: Array.from({ length: LAST + 1 }, (_, i) => i), max: 40 },
};
export const BR = defineLine({
  id: 'BR', base: { id: 'trtc-br', code: 'BR', name: '文湖線', name2: 'Wenhu Line', peakDir: 1, stations: BR_STATIONS, under: BR_UNDER },
  color: '#C48C31', ink: '#fff', flows: FLOWS, source: SOURCE, dirs: { am: 1, noon: 1, pm: -1, night: -1 },
  // 中運量：車小、班距密、開得慢，在月台後方折返所以掉頭快
  params: { capacity: 440, headway: 80, speedKmh: 60, stopLoss: 22, dwell: 20, platformClear: 25, doorRate: 16, turnback: 180 },
  question: '車很小，只能靠班距。班距到底之後，還能怎麼做？', opening: 199, ways: ['往南港', '往動物園'],
  level, evening: { goals: [{ peak: 120, reserve: 6, trust: 2, teach: '傍晚兩個方向都有人' }], far: { label: '南京復興到動物園', from: [10], to: [0] }, local: level.local },
  templates, extraColors: ['#9B59B6', '#F47CB4', '#00A0A0'], surges: [event], links: BR_LINKS, facts: BR_FACTS,
});
