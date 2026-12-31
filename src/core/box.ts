import type { LineDef } from '../data/line.ts';
import type { SurgeEvent } from '../data/events.ts';
import { leavesOf } from './route.ts';
import type { Dir, Line } from './types.ts';
import { unitName } from './cars.ts';

/** 沙盒：計算和主線共用同一份，只換掉路線的人數與車輛上限，也沒有任何要求 */
export const BOX = {
  fleet: 2, // 【車輛上限】主線的幾倍
  people: { min: 0.5, max: 2, step: 0.05 }, // 【全線人數】幾倍
  station: { min: 0.25, max: 4, step: 0.25 }, // 【單站人數】幾倍
  crowd: { min: 1000, max: 40000, step: 1000 }, // 【湧入的人數】
  minutes: { min: 10, max: 40, step: 5 }, // 【湧入多久】分
  lead: 10, // 【開場後幾分鐘人潮才到】分
  after: 30, // 【人潮到齊後幾分鐘內要載完】分
  undo: 50, // 【復原幾步】
};
/** 玩家調整的條件：全線人數幾倍、各站人數幾倍（沒有列出就是 1）、車輛上限 */
export interface Tune { people: number; stations: Record<number, number>; fleet: number }
/** 玩家放的一場人潮 */
export interface BoxEvent { i: number; people: number; hour: number; /** 幾分鐘內湧入 */ minutes: number }

export const plainTune = (def: LineDef): Tune => ({ people: 1, stations: {}, fleet: def.level.fleet });
/** 最少要幾組車：車輛分成幾批時，每批至少一組；以節計算時，至少一列最短的車 */
export const fleetRange = ({ line, level }: LineDef) => ({ min: line.cars ? Math.min(...line.cars.sizes) : line.pools?.length ?? 1, max: level.fleet * BOX.fleet, step: line.cars ? 2 : 1 });
/** 條件相同時代號就相同，用來沿用算過的結果 */
export const tuneKey = (t?: Tune) => (t ? `${t.people}/${t.fleet}/${Object.entries(t.stations).filter(([, v]) => v !== 1).map(([i, v]) => `${i}:${v}`).join()}` : '');

/** 起點與終點都調整過時，只算變動比較大的那一個，兩個 4 倍的站之間才不會變成 16 倍；一多一少時相乘 */
const both = (a: number, b: number) => (a >= 1 && b >= 1 ? Math.max(a, b) : a <= 1 && b <= 1 ? Math.min(a, b) : a * b);
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
/** 施工要多少額度看原本的人數，不跟著變，換了條件還能比較 */
function crowded(line: Line, t: Tune, tag: string): Line {
  const at = (i: number) => t.stations[i] ?? 1, was = line.od!, od = was.map((r, i) => r.map((v, q) => v * t.people * both(at(i), at(q)))), turn = line.stations.map((_, i) => i);
  const into = turn.map((i) => { const a = sum(was[i]); return a ? sum(od[i]) / a : t.people * at(i); }), out = turn.map((i) => { const a = sum(was.map((r) => r[i])); return a ? sum(od.map((r) => r[i])) / a : t.people * at(i); });
  return {
    ...line, id: `${line.id}~${tag}`, od, stations: line.stations.map((s, i) => ({ ...s, inn: Math.round(s.inn * into[i]), out: Math.round(s.out * out[i]), transfer: s.transfer === null ? null : Math.round((s.transfer * (into[i] + out[i])) / 2) })),
    ...(line.homes && { homes: { live: line.homes.live.map((v, i) => v * at(i)), work: line.homes.work.map((v, i) => v * at(i)) } }),
    ...(line.meets && { meets: line.meets.map((m) => ({ ...m, people: m.people * (m.out ? out : into)[m.i] })) }),
  };
}
/** 車分成幾批時，照原本的比例分配，加起來等於新的上限 */
function split(pools: NonNullable<Line['pools']>, fleet: number) {
  const all = sum(pools.map((p) => p.fleet)), own = pools.map((p) => Math.max(1, Math.round((p.fleet / all) * fleet))), last = own.length - 1;
  own[last] = Math.max(1, fleet - sum(own.slice(0, last)));
  return pools.map((p, k) => ({ ...p, fleet: own[k] }));
}

/** 套用條件後的路線。條件都是原本的時，客流與計算結果和主線完全相同 */
export function tuned(def: LineDef, t: Tune): LineDef {
  const tag = tuneKey(t), same = t.people === 1 && Object.values(t.stations).every((v) => v === 1), full = t.fleet === def.level.fleet, lines = new Map<Line, Line>();
  const change = (line: Line): Line => {
    let v = lines.get(line);
    if (!v) { v = same ? line : crowded(line, t, tag); if (line.pools && !full) v = { ...v, id: `${line.id}~${tag}`, pools: split(line.pools, t.fleet) }; lines.set(line, v); }
    return v;
  };
  const free = <T extends LineDef['level']>(l: T): T => ({ ...l, fleet: t.fleet, goals: [], extras: [], local: { ...l.local, max: Infinity } });
  const levels = { am: free(def.level), noon: free(def.levelOf('noon')), pm: free(def.pm), night: free(def.levelOf('night')) };
  return {
    ...def, box: t, get line() { return change(def.line); }, lineAt: (h) => change(def.lineAt(h)), lineOf: (id) => change(def.lineOf(id)),
    level: levels.am, pm: levels.pm, levelOf: (id) => levels[id], course: levels.am, surges: [], emergency: undefined, outage: undefined, events: [], tutorial: undefined,
  };
}

/** 玩家放的人潮，換成疏運的格式。月台大小、停車時間與圓點照這條線原本的疏運 */
export function boxEvent(def: LineDef, e: BoxEvent): SurgeEvent {
  const M = 60, from = def.like ?? { limit: 3000, dwell: 60, perDot: 60 }, { line } = def, end = e.i === 0 ? [1] : leavesOf(line).includes(e.i) ? [-1] : [1, -1];
  const w = { i: e.i, people: e.people, from: BOX.lead * M, peak: Math.round(BOX.lead + e.minutes * 0.4) * M, to: (BOX.lead + e.minutes) * M };
  return {
    id: 'box', name: `${line.stations[e.i].name}湧入人潮`, place: e.i, hour: e.hour, story: '', tip: '先決定預備車停在哪裡，再想什麼時候派。', waves: [w], dirs: end as Dir[], park: {},
    end: w.to + BOX.after * M, limit: from.limit, grace: 180, dwell: from.dwell, ...(from.rest !== undefined && { rest: from.rest }), background: 1, perDot: from.perDot, to: e.hour < 12 ? 'work' : 'home', best: 0, good: 0,
  };
}
/** 沒有放過人潮時的預設：人最多的站，晚上 8 點 */
export const firstEvent = (def: LineDef): BoxEvent => { const { busy } = def.line, i = busy ? busy.indexOf(Math.max(...busy)) : 0; return { i, people: Math.max(BOX.crowd.min, Math.min(BOX.crowd.max, Math.round(((def.like?.limit ?? 3000) * 2) / BOX.crowd.step) * BOX.crowd.step)), hour: 20, minutes: 20 }; };

/** 可以釘選的數字，都是越小越好 */
/** 後三個只有環狀線才有：要換車的人、被甩出去的人、快車跳過的小站要幾分 */
export type Pin = 'crowd' | 'far' | 'wait' | 'fleet' | 'fund' | 'change' | 'thrown' | 'small' | /** 單線上的小站也只有一股軌道的路線才有：等對向車 */ 'cross';
const DIGITS: Record<Pin, number> = { crowd: 0, far: 1, wait: 1, fleet: 0, fund: 0, change: 0, thrown: 0, small: 1, cross: 1 };
export const unitText = (pin: Pin, line: Line) => ({ crowd: '%', far: ' 分', wait: ' 分', fleet: ` ${unitName(line)}`, fund: ' 億', change: ' 人', thrown: ' 人', small: ' 分', cross: ' 分' })[pin];
export const show = (pin: Pin, v: number) => v.toFixed(DIGITS[pin]);
/** 給人看的寫法：人數寫千分位 */
export const said = (pin: Pin, v: number) => (pin === 'change' || pin === 'thrown' ? Math.round(v).toLocaleString('en-US') : show(pin, v));
/** 新舊兩版差多少。用畫面上看到的數字算；good 是 null 表示一樣 */
export function gap(pin: Pin, from: number, to: number, unit: string): { good: boolean | null; text: string } {
  const a = +show(pin, from), b = +show(pin, to);
  if (a === b) return { good: null, text: '一樣' };
  const good = b < a, d = Math.abs(b - a), pct = a ? Math.round((d / a) * 100) : 0;
  // 原本是 0，或差不到 1% 時，改寫差多少
  return { good, text: pct ? `${good ? '好' : '差'}了 ${pct}%` : `${good ? '少' : '多'} ${said(pin, d)}${unit}` };
}
