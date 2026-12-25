import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/O.ts';
import type { SurgeEvent } from '../events.ts';
import { defineLine, SOURCE, type Level, type LineSpec } from '../line.ts';
import { O_FACTS, O_LINKS, O_STATIONS, O_UNDER } from '../stations/O.ts';

const M = 60;
/** 大橋頭是分岔站；迴龍與蘆洲各是一條支線的終點 */
const FORK = 11, HUILONG = 20, LUZHOU = 25;
const templates: LineSpec['templates'] = {
  full: { name: '迴龍車', color: '#F8B61C', from: 0, to: HUILONG, skip: [], departs: perHour(6), auto: true },
  short: { name: '區間車', color: '#0070BD', from: 8, to: LUZHOU, skip: [], departs: perHour(4), auto: true },
  express: { name: '快車', color: '#F47CB4', from: 0, to: HUILONG, skip: [1, 2, 7, 8, 9, 13, 15, 17], departs: perHour(2), auto: true },
};
/**
 * 考題：這組車開往哪一條支線？夜間區間車開去的支線不缺車，另一條才缺，所以答案跟著玩家的班表變。
 * 預設的方向常常是錯的。派對支線，早一點、晚一點到都來得及，一組就夠；派錯只剩一個剛好的時刻，不然要第二組。
 * 人潮的形狀依 2026 年夏天三場大稻埕煙火，大橋頭在 21 時的進站人數放大。
 */
const event: SurgeEvent = {
  id: 'riverside', name: '大稻埕煙火', place: FORK, hour: 21,
  story: '大稻埕的煙火放完了，人潮走進大橋頭。有人往市區，有人要去迴龍，也有人要去蘆洲。',
  tip: '車從南勢角開來要 20 多分鐘，開始前就要排好。區間車開去的那條支線車比較多，另一條會先塞住。',
  cue: ['預備車要 20 多分鐘才到。到站的時候，哪一條支線的人比較多？', '下一組也要 20 多分鐘才到，想想那時哪一條支線還有人等。'],
  waves: [{ i: FORK, people: 33000, from: 22 * M, peak: 31 * M, to: 52 * M }],
  dirs: [1], park: { t0: 3 },
  end: 85 * M, limit: 6000, grace: 300, dwell: 75, background: 1, perDot: 100, best: 1, good: 2,
  shift: { from: -5, to: 5, over: 6500 },
};
const level: Level = {
  start: {
    services: [{ id: 'full', ...templates.full, departs: perHour(6) }, { id: 'full1', ...templates.full, name: '蘆洲車', color: '#8E4FA8', to: LUZHOU, departs: perHour(6) }],
    hardware: { points: { 0: 'x', 2: 'x', 5: 'x', 9: 'x', 13: 'x', 17: 'x', 19: 'x', 22: 'x', 24: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [0, HUILONG, LUZHOU] },
    // 區間車夜間照開：往哪一條支線，那一條就比較不缺車，所以疏運的答案跟著玩家的班表變。快車夜間停開，不然人潮會自己載完
    times: { noon: { full: 6, full1: 6 }, night: { full: 6, full1: 6, short: 5, express: 0 } },
  },
  fleet: 30,
  goals: [
    { peak: 130, trust: 6, teach: '只加一條支線，另一條還是一樣擠' },
    { peak: 120, reserve: 5, trust: 1, teach: '車不夠兩條支線都開全程，其中一條改用區間車補' },
    { peak: 115, reserve: 6, trust: 1, teach: '哪一條支線改用區間車比較省，換過來比一比' },
  ],
  extras: [{ id: 'peak', name: '最擠 95% 以下', who: '轉乘的旅客', teach: '只加全程車，車不夠用，兩種車要一起重新分', peak: 95 }],
  far: { label: '迴龍到民權西路', from: [HUILONG], to: [10] },
  local: { label: '各站旅客', from: Array.from({ length: LUZHOU + 1 }, (_, i) => i), max: 40 },
};
export const O = defineLine({
  id: 'O', base: { id: 'trtc-o', code: 'O', name: '中和新蘆線', name2: 'Zhonghe-Xinlu Line', peakDir: -1, stations: O_STATIONS, under: O_UNDER, parent: O_STATIONS.map((_, i) => (i === HUILONG + 1 ? FORK : i - 1)) },
  color: '#F8B61C', ink: '#111', flows: FLOWS, source: SOURCE, dirs: { am: -1, noon: -1, pm: 1, night: 1 },
  question: '兩條支線共用一段主線。車要怎麼分給迴龍和蘆洲？', opening: 171, ways: ['往迴龍、蘆洲', '往南勢角'],
  level, evening: { goals: [{ peak: 115, reserve: 10, trust: 2, teach: '傍晚沒有早上擠，三種車各能少開多少' }], far: { label: '民權西路到迴龍', from: [10], to: [HUILONG] }, local: level.local },
  templates, extraColors: ['#00A0A0', '#F47CB4', '#0070BD'], surges: [event], links: O_LINKS, facts: O_FACTS,
});
