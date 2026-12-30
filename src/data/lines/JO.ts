import { planAt } from '../../core/day.ts';
import { tripTime } from '../../core/schedule.ts';
import type { RingEvent } from '../../core/ringSurge.ts';
import { HOUR, PARAMS } from '../../core/params.ts';
import { perHour } from '../../core/timetable.ts';
import type { Departs, Hardware, Line, Plan, Service } from '../../core/types.ts';
import { FLOWS } from '../flow/JO.ts';
import type { PeriodId } from '../periods.ts';
import { defineLine, type Level, type LineSpec, type Route } from '../line.ts';
import { JO_FACTS, JO_FORKS, JO_KANA, JO_STATIONS } from '../stations/JO.ts';

export const RING: [number, number] = [0, 19];
export const OSAKA = 10, NISHI = 13, HINENO = 24, WAKAYAMA = 25, AIRPORT = 26, NARA = 29, SAKURAJIMA = 31;
/** 快車不停的三個小站：野田、芦原橋、今宮 */
export const SMALL = [12, 16, 17];
const own = { capacity: 1180, speedKmh: 90, headway: 120, doorRate: 45 }, params = { ...PARAMS, ...own };
const total = (l: number[]) => l.reduce((a, b) => a + b, 0);
const base: Line = { id: 'osaka-loop', code: 'O', name: '大阪環狀線', name2: 'Osaka Loop Line', ring: RING, bay: [NISHI, RING[1]], peakDir: 1, first: 1, under: [], params, parent: JO_STATIONS.map((_, i) => JO_FORKS[i] ?? i - 1), stations: JO_STATIONS };

/** 環上的一格可以放哪種車 */
export type Kind = 'L' | 'S' | 'A' | 'W' | 'N';
/** 一格的內容；X 是空格，這一格不開車 */
export type Slot = Kind | 'X';
export const KINDS: Record<Kind, { name: string; end: string; color: string; to: number; skip: number[] }> = {
  L: { name: '環', end: '一直繞', color: '#D93A25', to: RING[1], skip: [] },
  S: { name: '桜島', end: '從西九条離開', color: '#2B63B8', to: SAKURAJIMA, skip: [] },
  A: { name: '関西空港', end: '從天王寺離開', color: '#0A8FC4', to: AIRPORT, skip: SMALL },
  W: { name: '和歌山', end: '從天王寺離開', color: '#E08A00', to: WAKAYAMA, skip: SMALL },
  N: { name: '奈良', end: '從天王寺離開', color: '#2E8B57', to: NARA, skip: SMALL },
};
/** 左上角的「看哪一條線」：環，以及離開環的四個方向 */
export const ROUTES: Route[] = ([['L', 'O', '環狀線'], ['W', 'R', '阪和線、和歌山'], ['A', '空', '関西空港'], ['N', 'Q', '大和路線、奈良'], ['S', 'P', 'ゆめ咲線、桜島']] as const).map(([k, code, name]) => ({ end: KINDS[k].to, code, name, color: KINDS[k].color, ink: '#fff' }));
/** 【一輪幾秒】【一輪幾格】現實以 15 分鐘為一個循環 */
export const ROUND = 900, SLOTS = 5;
/** 【最短間隔之外，再多留幾秒】慢車、跟在慢車後面的快車、跟在快車後面的快車。站上人多時會多停一下，快車載的人多，留得比較多 */
const PAD = 15, PAD_FAST = 30, PAD_PAIR = 45;
/** 【兩個方向錯開幾秒】 */
const BACK = 60;
/** 【在分岔站多留幾秒】快車開進環之前 */
const JOIN = 25;
const ORDER: Kind[] = ['L', 'S', 'A', 'W', 'N'];
/** 沒開進環的車，每輪每個端點至少補到幾班：[代號, 補哪一個端點, 開到哪裡, 幾班]。桜島與奈良一輪兩班，另外有一班只到日根野 */
const LANES: { ends: Kind[]; root: number; more: [string, Kind | null, number, number][] }[] = [
  { ends: ['A', 'W'], root: RING[1], more: [['a', 'A', AIRPORT, 1], ['w', 'W', WAKAYAMA, 1], ['d', null, HINENO, 1]] },
  { ends: ['N'], root: RING[1], more: [['n', 'N', NARA, 2]] },
  { ends: ['S'], root: NISHI, more: [['s', 'S', SAKURAJIMA, 2]] },
];
const mod = (v: number, n: number) => ((v % n) + n) % n;
/** 五格轉成同一種寫法：在所有起點裡挑最前面的 */
export const canon = (slots: Slot[]): Slot[] => slots.map((_, i) => [...slots.slice(i), ...slots.slice(0, i)]).reduce((a, b) => (b.join('') < a.join('') ? b : a));

const hardware: Hardware = { points: { 0: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [0, NISHI, 19, HINENO, WAKAYAMA, AIRPORT, NARA, SAKURAJIMA] };
const draft = (from: number, to: number, skip: number[]): Service => ({ id: '', name: '', color: '', from, to, skip, departs: [[], []], auto: false });
/**
 * 各格隔幾秒開。同樣快的車隔一個最短間隔就好；快車跳過三個小站，會追上前面的慢車，要多隔出它省下的時間。
 * 剩下的時間補給最短的幾格，盡量平均。快車分成兩批時一輪排不下，照比例縮短，會撞線的地方由核心照實算出來。
 */
export function gapsOf(kinds: Kind[], stop: boolean): number[] {
  const near = params.headway + PAD, ride = (skip: number[]) => tripTime(base, draft(0, RING[1], skip), params), save = ride([]) - ride(SMALL), fast = (k: Kind) => !stop && KINDS[k].skip.length > 0;
  const min = kinds.map((k, i) => !fast(k) ? near : params.headway + (fast(kinds.at(i - 1)!) ? PAD_PAIR : PAD_FAST + save)), need = total(min);
  if (need >= ROUND) return min.map((v) => (v * ROUND) / need);
  let level = near;
  while (total(min.map((v) => Math.max(v, level + 1))) <= ROUND) level++;
  const out = min.map((v) => Math.max(v, level));
  return out.map((v) => v + (ROUND - total(out)) / out.length);
}

/** 五格換成班表。同一種車放好幾格時是同一個車種；沒開進環的端點，系統補上只到天王寺（桜島是西九条）的車。stop：快車每站都停 */
export function planOf(slots: Slot[], stop = false): Plan {
  // 從哪一格開始寫都是同一輪，先轉成同一種寫法，結果才會相同
  const kinds = canon(slots).filter((k): k is Kind => k !== 'X'), gaps = gapsOf(kinds, stop);
  const at = {} as Record<Kind, number[]>, hour = (l: number[], by: number) => [0, 1, 2, 3].flatMap((q) => l.map((t) => mod(Math.round(t + by + q * ROUND), HOUR))).sort((a, b) => a - b);
  let t = 0;
  kinds.forEach((k, i) => { if (i) t += gaps[i]; (at[k] ??= []).push(t); });
  const make = (id: string, name: string, color: string, from: number, to: number, skip: number[], departs: Departs, auto: boolean): Service => ({ id, name, color, from, to, skip, departs, auto });
  const ride = (from: number, to: number) => tripTime(base, draft(from, to, []), params) + JOIN;
  const services = ORDER.filter((k) => at[k]).map((k) => {
    const { name, color, to, skip } = KINDS[k];
    // 往回開的車，要接上別的車留在環上的那一格：從進入環的那一站往回算
    const early = k === 'L' ? 0 : k === 'S' ? ride(NISHI, SAKURAJIMA) - ride(NISHI, RING[1]) + JOIN : ride(RING[1], to);
    return make(k, name, color, 0, to, stop ? [] : skip, [hour(at[k], 0), hour(at[k], BACK - early)], false);
  });
  // 補開的車插在直通車之間最空的地方：同一條支線、同一個方向，盡量平均
  const last = (k: Kind, i: number) => tripTime(base, draft(0, i, stop ? [] : KINDS[k].skip), params), lane = (l: Kind[], i: number, by: (k: Kind) => number) => l.flatMap((k) => (at[k] ?? []).map((v) => mod(v + by(k), ROUND)));
  const middle = (used: number[]) => { const l = [...used].sort((x, y) => x - y); let best = 0, wide = -1; l.forEach((v, i) => { const next = i + 1 < l.length ? l[i + 1] : l[0] + ROUND; if (next - v > wide) { wide = next - v; best = v + wide / 2; } }); return mod(best, ROUND); };
  for (const { ends, root, more } of LANES) {
    const out = lane(ends, root, (k) => last(k, root)), back = lane(ends, root, (k) => BACK + (k === 'S' ? ride(NISHI, RING[1]) : 0));
    for (const [id, k, to, need] of more) {
      const n = need - (k ? at[k]?.length ?? 0 : 0), go: number[] = [], come: number[] = [], trip = ride(root, to);
      for (let i = 0; i < n; i++) { const x = middle(out), y = middle(back); out.push(x); back.push(y); go.push(x); come.push(y); }
      if (n > 0) services.push(make(id, k ? `${KINDS[k].name}（不進環）` : '只到日根野', k ? KINDS[k].color : '#8A8378', root, to, [], [hour(go, 0), hour(come, -trip)], true));
    }
  }
  return { services, hardware };
}

/** 存檔裡的一輪：五格各一個字母 */
export const readSlots = (x: string): Slot[] => [...x] as Slot[];
export const isSlots = (x: unknown): x is string => typeof x === 'string' && x.length === SLOTS && /^[LSAWNX]+$/.test(x) && x.includes('L');
/** 沙盒與題目可以沒有一直繞的車，但至少要有一班車。這樣的班表會寫明不能開 */
const anySlots = (x: unknown): x is string => typeof x === 'string' && x.length === SLOTS && /^[LSAWNX]+$/.test(x) && /[^X]/.test(x);
/** 早上與晚上的五格，換成存檔用的班表 */
export const planFrom = (slots: NonNullable<Plan['slots']>): Plan => ({ ...planOf(readSlots(slots.am), slots.stop), slots });
/** 沙盒與題目的班表只看五格，每一班的時刻重新排，檔案裡寫的時刻不採用。五格的寫法不對時是 null */
export const fromSlots = (p: Plan): Plan | null => { const s = p.slots; return s && anySlots(s.am) && anySlots(s.pm) ? planFrom({ am: s.am, pm: s.pm, ...(s.stop === true && { stop: true as const }) }) : null; };
/** 某個時段實際行駛的班表。環狀線早上與晚上各有五格，其他路線照各時段的班次 */
export const runsAt = (p: Plan, id: PeriodId): Plan => (p.slots ? planOf(readSlots(id === 'am' || id === 'noon' ? p.slots.am : p.slots.pm), p.slots.stop) : planAt(p, id));
/** 達成幾級之後，格子裡能放什麼。空格只在晚上用，見 GAP_AT */
export const OPEN: [Kind, number][] = [['L', 0], ['W', 0], ['N', 1], ['A', 2], ['S', 2]];
/** 【達成幾級後，晚上可以空出格子】【達成幾級後，快車可以每站都停】 */
export const GAP_AT = 4, STOP_AT = 5;

const ring = Array.from({ length: RING[1] }, (_, i) => i), start: Plan = planFrom({ am: 'LLLLL', pm: 'LLLLL' });
/** M31 試算時的門檻，只有 tests/ring.test.ts 用。遊戲的門檻在下面的 level */
export const LIMITS = { change: 6500, peak: 130, small: 11.3, thrown: 2000 };
/**
 * 【目標】由試算訂出：旅行距離用 12、20、30 公里各試一次，三種都有解，見 tests/osaka.test.ts。
 * 關西空港 57 分以內，快車每站都停就做不到；不然每站都停沒有任何壞處。
 */
export const level: Level = {
  start, fleet: 55,
  goals: [
    { peak: 999, change: 9000, trust: 2, teach: '讓車離開環，直接開去郊外，那邊的人就不必換車' },
    { peak: 145, change: 6800, trust: 2, teach: '再放一格奈良。兩班快車要排在一起，分開會追上前面的車' },
    { peak: 140, change: 6800, far: 57, small: 12.5, trust: 2, teach: '趕飛機的人要直達，快車不停的三個小站也有人在等' },
    { peak: 140, change: 6800, far: 57, small: 12.5, thrown: 1500, trust: 2, teach: '越多車離開環，想繼續繞的人就越常被趕下車' },
  ],
  extras: [
    { id: 'small', name: '三個小站 10 分以內', who: '野田、芦原橋、今宮的人', teach: '讓快車每站都停，再看誰變慢了', local: 10, change: 6800, peak: 135 },
    { id: 'direct', name: '換車 3,000 人以下', who: '郊外的人', teach: '飛出去的車要更多，環上的人會付出代價', change: 3000, peak: 135 },
  ],
  far: { label: '関西空港到大阪', from: [AIRPORT], to: [OSAKA], back: true },
  local: { label: '野田、芦原橋、今宮', from: SMALL, to: ring, max: 99 },
};
/** 【人數與時間】是假設值，依試算訂出：不派車、只開進環、只來回，三種連按的打法都過不了，見 tests/parkClosing.test.ts */
export const CLOSING: RingEvent = {
  id: 'park-closing', name: '樂園打烊', hour: 21, from: 30, fork: NISHI, yard: SAKURAJIMA,
  story: '晚上 9 點，樂園打烊了。人分成兩波走進ユニバーサルシティ站，都要到環上去。',
  tip: '往大阪的人占七成，其他人都要在西九条換車。',
  waves: [{ people: 6500, from: 2 * 60, peak: 9 * 60, to: 20 * 60 }, { people: 7000, from: 24 * 60, peak: 32 * 60, to: 44 * 60 }],
  north: 0.7, end: 58 * 60, limit: 2500, hub: 3400, rush: 700, grace: 180, hubGrace: 120, trains: 4, background: 0.6, near: 80, dwell: 60, turn: 180, best: 2, good: 3,
};
const templates: LineSpec['templates'] = {
  full: { name: '環', color: KINDS.L.color, from: 0, to: RING[1], skip: [], departs: perHour(4), auto: true },
  short: { name: '桜島', color: KINDS.S.color, from: NISHI, to: SAKURAJIMA, skip: [], departs: perHour(4), auto: true },
  express: { name: '和歌山', color: KINDS.W.color, from: 0, to: WAKAYAMA, skip: SMALL, departs: perHour(4), auto: true },
};
export const JO = defineLine({
  id: 'JO', base, color: '#D93A25', ink: '#fff', flows: FLOWS, dirs: { am: 1, noon: 1, pm: -1, night: -1 }, params: own,
  question: '環上每 15 分鐘只有五格。每一班都一直繞，郊外來的人就全部要在天王寺換車。', opening: 96, change: 10600, ways: ['內圈', '外圈'],
  level, evening: { home: true, goals: [{ peak: 130, change: 4500, small: 13.5, thrown: 1000, reserve: 10, trust: 2, teach: '晚上人比較少，可以空出格子。空兩格之後，飛出去的車也要跟著變少' }], far: { label: '大阪到関西空港', from: [OSAKA], to: [AIRPORT] }, local: level.local },
  templates, extraColors: ['#8E6BB0', '#7A756C'], surges: [], closing: CLOSING, links: {}, facts: JO_FACTS, kana: JO_KANA, train: { cars: 8, doors: 3 },
  fiction: '每小時 20 班、奈良與桜島每小時 8 班是遊戲的設定。大和路線的車都只開到天王寺，不到 JR 難波；特急與貨車沒有畫，也沒有占用班次。現實中直達車在天王寺到新今宮之間走另外的軌道，遊戲算成一直在環上，會比較擠。紀州路快速都算到和歌山。支線只算有畫出來的車站，沒有畫的站沒有人上車。',
});
export const lineAt = JO.lineAt;
