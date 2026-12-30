import { perHour } from '../../core/timetable.ts';
import { FLOWS } from '../flow/KY.ts';
import { defineLine, type Level, type LineSpec } from '../line.ts';
import { KY_FACTS, KY_KANA, KY_LINKS, KY_STATIONS } from '../stations/KY.ts';

const LAST = 2;
/** 平常只有普通。「區間車」與「快車」是遊戲加的，現實中沒有 */
const templates: LineSpec['templates'] = {
  full: { name: '普通', color: '#0068B7', from: 0, to: LAST, skip: [], departs: perHour(4), auto: true },
  short: { name: '區間車', color: '#717071', from: 0, to: 1, skip: [], departs: perHour(2), auto: true },
  express: { name: '快車', color: '#EA5504', from: 0, to: LAST, skip: [1], departs: perHour(2), auto: true },
};
/**
 * 神戸線在夙川幾分開。早上每 7.5 分、白天以後每 10 分，和現實中甲陽線的班距相同；幾點幾分是示意。
 * 換車的人兩個方向都有：從神戸線來的人，在夙川等甲陽線；往市區的人，下車後等神戸線。
 */
const meets: LineSpec['meets'] = (() => { const slow = { every: 600, at: 0 }, when = { noon: slow, pm: slow, night: slow }; return [{ i: 0, from: '神戸線', every: 450, at: 0, walk: 60, when }, { i: 0, from: '神戸線', every: 450, at: 0, walk: 60, out: true as const, when }]; })();
/** 【目標】數字由試算訂出，每一級至少三種解法，見 tests/ways.ts */
const level: Level = {
  start: { services: [{ id: 'full', ...templates.full }], hardware: { points: {}, passing: [], platform: [], quad: [], long: false, depot: [] } },
  fleet: 3, fixed: '兩站之間只有一股軌道，兩個方向輪流走，旁邊沒有地方加蓋。',
  goals: [
    { peak: 115, trust: 0, teach: '車太擠了。多開幾班，或加開只到苦楽園口的區間車' },
    { peak: 115, wait: 2.5, trust: 0, teach: '神戸線早上每 7.5 分一班。看圓點幾分到，整批移動時刻，讓車接得上' },
    { peak: 115, wait: 1.5, trust: 0, teach: '往甲陽園和往夙川都要接上。班次和神戸線一樣多，才有可能' },
  ],
  extras: [],
  far: { label: '甲陽園到夙川', from: [LAST], to: [0] },
  local: { label: '各站旅客', from: [0, 1, 2], max: 30 },
};
export const KY = defineLine({
  id: 'KY', base: { id: 'hankyu-ky', code: 'HK', name: '甲陽線', name2: 'Koyo Line', peakDir: -1, stations: KY_STATIONS, single: [1, 2, 1] },
  color: '#0068B7', ink: '#fff', flows: FLOWS, dirs: { am: -1, noon: 1, pm: 1, night: 1 },
  // 3 節車廂；定員與車門的速度照神戸線一節的數字換算
  params: { capacity: 387, speedKmh: 60, stopLoss: 30, dwell: 25, doorRate: 15, headway: 100, platformClear: 20, turnback: 100, maxHold: 240 },
  train: { cars: 3, doors: 3 },
  question: '只有一股軌道。要多開一班，還是班班接上神戸線？', opening: 5.3, ways: ['往甲陽園', '往夙川'],
  meets, level, evening: { goals: [{ peak: 115, wait: 1.8, trust: 0, teach: '傍晚神戸線改成每 10 分一班，早上的班次就接不上了。換成多久一班？' }], far: { label: '夙川到甲陽園', from: [0], to: [LAST] }, local: level.local },
  templates, extraColors: ['#C74A10', '#00794F', '#6A2233'], surges: [], links: KY_LINKS, facts: KY_FACTS, kana: KY_KANA,
  fiction: '現實中甲陽線只有普通，「區間車」是遊戲加的。神戸線幾點幾分到、有多少人換車，都是假設的。',
  terms: { 普通: '每一站都停', 區間車: '只在夙川和苦楽園口之間來回，現實中沒有這種車', 快車: '不停苦楽園口，現實中沒有這種車' },
});
