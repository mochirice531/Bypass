import type { SurgeEvent } from '../data/events.ts';
import type { Dir, Line, Plan, Result, Service, Train } from './types.ts';
import { getOD } from './evaluate.ts';
import { CROWD } from './live.ts';
import { HOUR, paramsOf, seats, type Params } from './params.ts';
import { backAt, blocks, overlap, turnAt, usesOf, ways, type Use } from './hardware.ts';
import { delayed } from './delay.ts';
import { buildTrains, checkTrains, fleetBy, insertTrain } from './schedule.ts';
import { above, ahead, farEnd, flips, heading, hops, isFork, isLeaf, kidsOf, leavesOf, linked, meetOf, pathOf, stopsAt } from './route.ts';
import { poolUse } from './pools.ts';
import { ratioAt } from './cars.ts';
import { rotate, type Link } from './rotation.ts';
import { norm } from './timetable.ts';
import { sectionOf, takeTurns, WAYS, type Turns } from './turns.ts';

/**
 * 疏運：散場人潮依時刻湧入，逐班計算誰上得了車。
 * 平常班表（或只用在這次的臨時班表）照常行駛。預備車停在實際的軌道上，由玩家決定何時開出、從哪一站開始載客，每組跑一趟。
 * 沒有隨機，所以同樣的派車一定得到同樣的結果。
 *
 * 停放規則：
 * 1. 列車只能從停放處開出，空車開到載客站也要花時間，並佔用正線。
 * 2. 袋狀軌只能停一列；區間車在那裡掉頭時不能停放。
 * 3. 機廠能停多列；端點站的尾軌停【尾軌容量】列。
 * 4. 要反方向載客時，先開到載客站外側的袋狀軌、機廠或端點站掉頭；載客站本身是有橫渡線的多月台時，可以當場掉頭。
 */
/** 【出庫時間】按下派車到開出停放處的秒數，也是在起點站的上車時間 */
export const BOARD = 60;
/** 【搶修時的調度】照平常的間隔消化不完延誤時，依序改用更緊的折返與間隔 */
export const HURRY: Partial<Params>[] = [{}, { turnback: 180 }, { turnback: 180, headway: 75, platformClear: 25 }];
export const TAIL = 3; // 【尾軌容量】端點站後方可停幾列
export const EXTRA_COLOR = '#0070BD';
/** 【疏運的行車間隔】預備車可以跟得比平常近，否則按下後要等很久才有空檔 */
export const tight = (line: Line): Params => { const p = paramsOf(line); return { ...p, headway: p.headway / 2, platformClear: 10 }; };
/** 每組預備車最多載幾人 */
export const fullOf = (b: { line: Line; plan: Plan }) => CROWD.limit * seats(b.plan.hardware, paramsOf(b.line)) * (b.line.cars ? b.line.cars.spare / b.line.cars.base : 1);
const START = -HOUR; // 提前一小時開始算，讓車上先有平常的旅客
const DIRS: Dir[] = [1, -1];
const di = (dir: Dir) => (dir > 0 ? 0 : 1);

/** 停放處；at 是站索引，.5 表示袋狀軌。cap 為 Infinity 表示不限 */
export interface Yard { id: string; kind: 'depot' | 'tail' | 'siding'; at: number; cap: number; /** 平常的列車正在使用，不能停放 */ busy: boolean }
/** 要派哪裡的車、從哪站開始載客、往哪個方向。as 是照哪個系統的停靠站與終點行駛，沒有就是每站停到底；hold 是在多月台多停幾秒等人 */
export interface Order { yard: string; from: number; dir: Dir; as?: string; hold?: number }
export const orderOf = ({ yard, from, dir, as, hold }: Order): Order => ({ yard, from, dir, as, hold });
/** 【最多等人】在多月台最多多停幾秒 */
export const HOLD = { max: 240, step: 30 };
/** 排好的一次派車；t 是開出停放處的時刻。行駛時刻在排定時就固定，之後不受其他派車影響 */
export interface Dispatch extends Order {
  t: number;
  legs: { service: Service; train: Train }[]; // 兩段時，第一段是去掉頭的空車
  /** 使用袋狀軌掉頭的時段 */
  turn: { at: number; start: number; end: number } | null;
  rest: Use[]; // 到終點後掉頭，或在多月台當場掉頭，佔用的軌道
}
/** 準備疏運時固定不變的部分 */
export interface SurgeBase {
  event: SurgeEvent; line: Line; plan: Plan;
  reserve: number; // 可用的預備車
  added: number; // 臨時班表比平常多用的車，算進出動組數
  services: Service[]; // 這次的班表，散場站的停車時間已放長
  trains: Train[];
  links: Link[]; // 每班車到終點後接哪一班
  yards: Yard[];
  uses: Use[]; // 平常的列車使用側線的時段，每小時重複
  /** 逐班展開的班表（event.single）：trains 是好幾個小時的每一班，不再每小時重複 */ spread?: true;
  /** 單線雙向一次放幾班；null 是不輪流。算不出來時 stuck 是 true，照不輪流處理 */ turns?: Turns; stuck?: true;
  /** 換放法時重算用的平常結果 */ from?: { r: Result; fleet: number };
}
export const places = (e: SurgeEvent) => [...new Set(e.waves.map((w) => w.i))];
export const people = (e: SurgeEvent, i?: number) => e.waves.reduce((a, w) => a + (i === undefined || w.i === i ? w.people : 0), 0);
/** 散場站放長後的停車時間；不會比平常短 */
const longer = (e: SurgeEvent, daily: Record<number, number>, sec: number) => Object.fromEntries(places(e).filter((i) => i in daily).map((i) => [i, Math.max(sec, daily[i])]));

/**
 * 臨時班表比平常多開的班次，換算成幾組車。逐車種比較，某種車少開不能抵銷另一種多開，否則不必派預備車就能過關。
 * 只看班次：少開別的車時，剩下的車會因為變擠而多停幾秒，那不算多開。
 */
export function addedBy(line: Line, plan: Plan, r: Result, daily: { plan: Plan }) {
  const fleet = fleetBy(line, plan, r.trains, paramsOf(line)), count = (s?: Service) => (s ? Math.max(s.departs[0].length, s.departs[1].length) : 0);
  return plan.services.reduce((a, s, k) => { const n = count(s), unit = line.cars?.spare ?? 1, more = n - count(daily.plan.services.find((x) => x.id === s.id)); return a + (more > 0 ? Math.ceil((fleet[k] * more) / n / unit - 1e-9) : 0); }, 0);
}

/** 車分成幾批時，只有最後一批（普通車）能當預備車 */
const spareOf = (line: Line, plan: Plan, r: Result) => { const p = poolUse(line, plan, r).at(-1)!; return p.all - p.used; };
/** 班表原封不動；散場的方向在散場站停久一點，由系統重新錯開。plan 是臨時班表時，daily 是平常班表 */
export function prepare(line: Line, event: SurgeEvent, plan: Plan, r: Result, fleet: number, daily?: { plan: Plan }, turns: Turns = null): SurgeBase {
  const p = paramsOf(line), dirs = event.dirs;
  const at = (k: number, d: Dir) => (dirs.includes(d) ? r.trains.filter((t) => t.service === k && t.dir === d).map((t) => norm(t.run[0].dep)).sort((a, b) => a - b) : []);
  const same = r.trains.filter((t) => !dirs.includes(t.dir));
  const make = (sec: number) => {
    const services = plan.services.map((s, k): Service => ({ ...s, departs: [at(k, 1), at(k, -1)], auto: true, dwell: { ...r.dwell[k], ...longer(event, r.dwell[k], sec) } }));
    return { services, trains: [...buildTrains(line, { ...plan, services }, p, same), ...same] };
  };
  // 停太久會讓後面的車排不開，就少停幾秒；怎麼縮短都不行時，照平常的班表行駛
  let made = make(event.dwell), pace = p, wide: ReturnType<typeof takeTurns> = null, stuck = false;
  if (event.block && event.single) {
    const services = plan.services.map((s, k): Service => ({ ...s, dwell: { ...r.dwell[k] } })), own = { ...plan, services }, links = rotate(line, own, r.trains, p);
    made = { services, trains: r.trains };
    for (const way of turns ? [turns, null] : [null]) { for (const q of HURRY) { wide = takeTurns(line, own, r.trains, links, event.block, way, { ...p, ...q }); if (wide) { pace = { ...p, ...q }; break; } } if (wide) break; stuck = !!way; }
    if (wide) made.trains = wide.trains;
  } else if (event.block) {
    // 緊急事件：平常的班表照開，只是被擋住的車依序晚點
    const services = plan.services.map((s, k): Service => ({ ...s, dwell: { ...r.dwell[k] } }));
    made = { services, trains: r.trains };
    for (const q of HURRY) { const trains = delayed(line, { ...plan, services }, r.trains, event.block, { ...p, ...q }); if (trains) { made = { services, trains }; pace = { ...p, ...q }; break; } }
  } else
  for (let sec = event.dwell - 5; checkTrains(line, { ...plan, services: made.services }, made.trains, p).length; sec -= 5) {
    if (sec <= p.dwell) { made = { services: plan.services.map((s, k) => ({ ...s, departs: [at(k, 1), at(k, -1)], auto: true, dwell: { ...r.dwell[k] } })), trains: r.trains }; break; }
    made = make(sec);
  }
  const { services, trains } = made, links = wide?.links ?? rotate(line, { ...plan, services }, trains, pace);
  const uses = trains.flatMap((t, k) => usesOf(line, { ...plan, services }, t, k, p, links[k].next === null ? undefined : links[k].wait));
  const yards = ([
    { id: 't0', kind: 'tail', at: 0, cap: TAIL, busy: false },
    ...plan.hardware.depot.map((i): Yard => ({ id: `d${i}`, kind: 'depot', at: i, cap: event.cap?.[`d${i}`] ?? Infinity, busy: false })),
    ...leavesOf(line).map((i): Yard => ({ id: `t${i}`, kind: 'tail', at: i, cap: TAIL, busy: false })),
    ...Object.entries(plan.hardware.points).filter(([, v]) => v === 'siding').map(([k]): Yard => ({ id: `s${k}`, kind: 'siding', at: Number(k) + 0.5, cap: 1, busy: uses.some((u) => u.at === Number(k) + 0.5) })),
  ] as Yard[]).filter((y) => y.at >= (event.cut?.i ?? 0));
  return { event, line, plan, reserve: Math.max(0, line.pools ? spareOf(line, plan, r) : line.cars ? Math.floor((fleet - r.fleet) / line.cars.spare) : fleet - r.fleet), added: daily ? addedBy(line, plan, r, daily) : 0, services, trains, links, yards, uses, ...(wide && { spread: true as const, turns: stuck ? null : turns, from: { r, fleet }, ...(stuck && { stuck: true as const }) }) };
}

/** 換一種放行的方式。故障前的時刻都一樣，所以故障發生的那一刻還能換 */
export const retake = (b: SurgeBase, turns: Turns): SurgeBase => (b.from ? prepare(b.line, b.event, b.plan, b.from.r, b.from.fleet, undefined, turns) : b);

/** 整場人潮提早或延後幾秒 */
const later = (e: SurgeEvent, by: number): SurgeEvent => ({ ...e, shift: undefined, end: e.end + by, waves: e.waves.map((w) => ({ ...w, from: w.from + by, peak: w.peak + by, to: w.to + by })) });
/**
 * 選定散場時刻，讓不同的平常班表遇到差不多的難度。只依平常班表決定，臨時班表沿用同一個時刻，所以改臨時班表的好處不會被抵銷。
 * 回傳的事件不能再調一次。
 */
export function timed(b: SurgeBase): SurgeEvent {
  const s = b.event.shift;
  if (!s) return b.event;
  let low = Infinity, pick = b.event;
  for (let k = s.from; k <= s.to; k++) {
    const event = later(b.event, k * 60), o = simulate({ ...b, event }, []);
    // 不派車就過得去的時刻最不適合；都過得去時，選月台最擠的
    const off = o.fail ? Math.abs((o.excess * 5) / 60 - s.over) + Math.abs(k) : 1e9 - o.worst.people;
    if (off < low) { low = off; pick = event; }
  }
  return pick;
}

/** 各停放處停幾列；沒有指定的都在第一座機廠 */
export type Parking = Record<string, number>;
export function park(b: SurgeBase, want: Parking = b.event.park): Parking {
  const out: Parking = {};
  let left = b.reserve;
  const depot = b.yards.find((y) => y.kind === 'depot');
  for (const y of b.yards) if (y !== depot) { const n = Math.min(want[y.id] ?? 0, y.busy ? 0 : y.cap, left); if (n > 0) { out[y.id] = n; left -= n; } }
  if (depot) out[depot.id] = left;
  return out;
}
export const remaining = (p: Parking, xs: Order[], yard: string) => (p[yard] ?? 0) - xs.filter((x) => x.yard === yard).length;

/** 預備車的長度，停不停得進這種車停的每一站 */
export const holds = (b: Pick<SurgeBase, 'line'>, s: Service) => !b.line.cars || b.line.cars.platforms.every((m, i) => m >= b.line.cars!.spare || !stopsAt(s, i, b.line));
/** 每站都停、開到底的系統：預備車預設照它行駛，顏色也相同 */
export function plain(b: SurgeBase, dir: Dir) {
  // 預備車太長、停不進小站時，改照停站最多、每一站都停得下的快車行駛
  if (b.line.cars && b.line.cars.spare > Math.min(...b.line.cars.platforms)) return b.services.filter((s) => holds(b, s) && (dir > 0 ? isLeaf(b.line, s.to) : s.from === 0) && places(b.event).every((i) => stopsAt(s, i, b.line))).sort((p, q) => p.skip.length - q.skip.length)[0]?.id;
  return b.services.find((s) => s.skip.every((i) => i === b.event.shut?.own?.i) && (dir > 0 ? isLeaf(b.line, s.to) : s.from === 0) && places(b.event).every((i) => stopsAt(s, i, b.line)))?.id;
}
/** 建議的派法：散場站在前方就直接開過去，否則掉頭；從第一個散場站開始載客 */
export function usual(b: SurgeBase, yard: string): Order {
  const y = b.yards.find((v) => v.id === yard)!, at = places(b.event), first = (d: Dir) => (d > 0 ? Math.min(...at) : Math.max(...at));
  const dir = b.event.dirs.find((d) => first(d) === y.at || ahead(b.line, y.at, first(d), d)) ?? b.event.dirs[0];
  // 端點站就在散場站旁時，從端點站開始載
  return { yard, dir, from: first(dir), as: plain(b, dir) };
}

/** 一次派車會停進哪些袋狀軌：途中掉頭與終點 */
const turnsOf = (x: Dispatch): { at: number; start: number; end: number }[] => [...(x.turn ? [x.turn] : []), ...x.rest.filter((u) => u.kind === 'siding')];
/** 兩個時段重疊；平常的列車每小時重複 */
const meets = (a: { start: number; end: number }, z: { start: number; end: number }, repeat = false) =>
  (repeat ? [-1, 0, 1, 2] : [0]).some((h) => a.start < z.end + h * HOUR && z.start + h * HOUR < a.end);

/** 在 t 秒開出，能不能排得進去，又在結束前到得了散場站；others 是已排好的派車，行駛時刻不會改變 */
export function route(b: SurgeBase, p: Parking, others: Dispatch[], o: Order, t: number): Dispatch | null {
  const x = path(b, p, others, o, t), k = b.event.block;
  // 不能在搶修時穿過故障的地方
  if (x && k && x.legs.some(({ train }) => train.dir === k.dir && train.run.some((c, r) => c.i === k.i && r < train.run.length - 1 && c.dep >= k.from && c.dep < k.to))) return null;
  // 輪流放行的區段不讓預備車插進去，兩個方向都一樣
  if (x && k && b.turns) { const { a, z } = sectionOf(b.line, b.plan, k.i); if (x.legs.some(({ train }) => train.run.some((c, r) => { const n = train.run[r + 1]; return n && Math.min(c.i, n.i) >= a! && Math.max(c.i, n.i) <= z! && c.dep < k.to && n.arr > k.from; }))) return null; }
  return x && callOf(b, x).arr < b.event.end ? x : null;
}
function path(b: SurgeBase, p: Parking, others: Dispatch[], o: Order, t: number): Dispatch | null {
  /** 展開的班表只看前後一小時內的車；間隔的計算以一小時為一輪，更遠的車會被誤認成在旁邊 */
  const reach = (from: number, to: number) => !b.spread || (to > t - 300 && from < t + 3000);
  const uses = b.uses.filter((u) => reach(u.start, u.end)), regular = b.trains.filter((v) => reach(v.run[0].dep, v.run.at(-1)!.arr));
  const { line, plan } = b, own = paramsOf(line), close = tight(line), y = b.yards.find((v) => v.id === o.yard)!, all = [...regular, ...others.flatMap((x) => x.legs.map((l) => l.train))];
  // 自己還停在袋狀軌裡時，別的車不能先進去掉頭
  if (y.kind === 'siding' && others.some((x) => turnsOf(x).some((u) => u.at === y.at && u.start < t))) return null;
  const every = line.stations.map((_, i) => i), dwell = Object.fromEntries(places(b.event).map((i) => [i, b.event.dwell])), id = b.services.length;
  /** 要在分岔站掉頭的車，在那裡多停幾秒，空車也一樣 */
  const flip = (s: Service): Service => { const f = line.flip; return f && flips(line, s) ? { ...s, skip: s.skip.filter((i) => i !== f.at), dwell: { ...s.dwell, [f.at]: (s.skip.includes(f.at) ? 0 : s.dwell?.[f.at] ?? 0) + f.time } } : s; };
  const service = (a: number, z: number, skip: number[], name: string): Service => ({ id: name, name: '預備車', color: EXTRA_COLOR, from: Math.min(a, z), to: Math.max(a, z), skip, departs: [[], []], auto: false, dwell, ...(line.cars && { cars: line.cars.spare }) });
  const sys = b.services.find((s) => s.id === o.as), end = sys ? (o.dir > 0 ? sys.to : sys.from) : farEnd(line, o.from, o.dir);
  /** 往 o.dir 開，在 a 時還沒過 z */
  const before = (a: number, z: number) => a === z || ahead(line, a, z, o.dir);
  if (!ahead(line, o.from, end, o.dir)) return null;
  const stay = plan.hardware.platform.includes(o.from) ? Math.min(o.hold ?? 0, HOLD.max) : 0;
  /** 從 a 開到終點，載客站之前都不停 */
  const serve = (a: number): Service => ({
    ...service(a, end, every.filter((i) => ahead(line, i, o.from, o.dir) || i === b.event.shut?.own?.i || (!!sys && i !== o.from && !stopsAt(sys, i, line))), sys ? `extra-${sys.id}` : 'extra'),
    ...(sys && { name: `預備車（${sys.name}）`, color: sys.color }), dwell: { ...dwell, [o.from]: b.event.dwell + stay },
  });
  /** 這段時間能不能停進袋狀軌：裡面沒有預備車，也沒有別的車要用 */
  const vacant = (u: { at: number; start: number; end: number }) => {
    const v = b.yards.find((z) => z.kind === 'siding' && z.at === u.at), own = v && (v.id === o.yard ? { t } : others.find((x) => x.yard === v.id));
    if (v && p[v.id] && (!own || own.t > u.start)) return false;
    return !uses.some((z) => z.at === u.at && meets(u, z, !b.spread)) && !others.some((x) => turnsOf(x).some((z) => z.at === u.at && meets(u, z)));
  };
  /** 到終點後的掉頭不能擋到別的車；擋到時回傳 null */
  const finish = (s: Service, train: Train, wait?: number): Use[] | null => {
    const bad = (u: Use) => (u.kind === 'siding' ? !vacant(u) : [...uses, ...others.flatMap((x) => x.rest)].some((v) => overlap(u, v)) || all.some((v) => blocks(u, v, own)));
    for (const w of ways(line, plan.hardware, train)) {
      const use = usesOf(line, { ...plan, services: [s] }, { ...w, service: 0 }, id, own, wait).filter((u) => u.turn);
      if (!use.some(bad)) { train.alt = w.alt; return use; }
    }
    return null;
  };
  if (before(y.at, o.from)) {
    const s = flip(serve(y.at)), train = insertTrain(line, plan, s, id, o.dir, t, all, close), rest = train && finish(s, train);
    return train && rest && { ...orderOf(o), t, legs: [{ service: s, train }], turn: null, rest };
  }
  const spots = [
    ...b.yards.filter((v) => v.kind !== 'tail' && (v.kind === 'depot' ? before(v.at, o.from) : ahead(line, v.at, o.from, o.dir)) && ahead(line, v.at, y.at, o.dir)).map((v) => ({ at: v.at, siding: v.kind === 'siding' ? v : null })),
    // 有橫渡線的多月台：開到散場站當場掉頭
    ...plan.hardware.platform.filter((i) => before(i, o.from) && ahead(line, i, y.at, o.dir) && turnAt(line, plan.hardware, i, o.dir > 0 ? 'from' : 'to', y.at)?.kind === 'loop').map((i) => ({ at: i, siding: null })),
    // 端點站。預備車只掉頭一次，所以停放處和載客站要在它的同一個方向上
    ...(o.dir > 0 ? [0] : leavesOf(line)).filter((i) => i >= (b.event.cut?.i ?? 0) && before(i, o.from) && before(i, y.at)).map((i) => ({ at: i, siding: null })),
  ].sort((q, z) => hops(line, q.at, y.at) - hops(line, z.at, y.at));
  const away = -o.dir as Dir;
  for (const q of spots) {
    const s1 = flip(service(y.at, q.at, every, 'extra-empty')), first = insertTrain(line, plan, s1, id, away, t, all, close);
    if (!first) continue;
    const arr = first.run.at(-1)!.arr, back = backAt(line, plan.hardware, q.at, away, own, y.at), quick = back < own.turnback;
    for (let wait = 0; wait <= 600; wait += SNAP) {
      const go = arr + back + wait, turn = q.siding && { at: q.at, start: arr, end: go };
      if (turn && !vacant(turn)) break;
      const here = quick ? finish(s1, first, back + wait) : [];
      if (!here) continue;
      const s2 = flip(serve(q.at)), second = insertTrain(line, plan, s2, id, o.dir, go, all, close), rest = second && finish(s2, second);
      if (second && rest) return { ...orderOf(o), t, legs: [{ service: s1, train: first }, { service: s2, train: second }], turn, rest: [...here, ...rest] };
    }
  }
  return null;
}

const SNAP = 15;
/** 找離 t 最近的空檔。near 前後都找，否則只往後找；earliest 是最早能開出的時刻。reach 是最多找幾格，找不到時回傳 null */
export function fit(b: SurgeBase, p: Parking, others: Dispatch[], o: Order, t: number, earliest: number, near = false, reach = 40): Dispatch | null {
  const want = Math.max(Math.ceil(earliest / SNAP), Math.round(t / SNAP)) * SNAP;
  for (let k = 0; k <= reach; k++) for (const v of near && k ? [want + k * SNAP, want - k * SNAP] : [want + k * SNAP]) {
    if (v < earliest || v >= b.event.end) continue;
    const x = route(b, p, others, o, v);
    if (x) return x;
  }
  return null;
}
/** 最快能到的派法。機廠離得遠時，要等很久才有空檔，所以找 25 分鐘 */
export const soonest = (b: SurgeBase, p: Parking, others: Dispatch[], o: Order, earliest: number) => fit(b, p, others, o, earliest, earliest, false, 100);
/** 找到站時刻最接近 arrival 的派法。路上會被平常的車擋住，行車時間不固定，所以逐格比較 */
export function arriveAt(b: SurgeBase, p: Parking, others: Dispatch[], o: Order, arrival: number, travel: number, earliest: number): Dispatch | null {
  const mid = Math.max(Math.ceil(earliest / SNAP), Math.round((arrival - travel) / SNAP)) * SNAP;
  let low = Infinity, pick: Dispatch | null = null;
  for (let k = 0; k <= 32 && low > SNAP; k++) for (const t of k ? [mid - k * SNAP, mid + k * SNAP] : [mid]) {
    const x = t >= earliest ? route(b, p, others, o, t) : null, off = x ? Math.abs(callOf(b, x).arr - arrival) : Infinity;
    if (off < low) { low = off; pick = x; }
  }
  return pick;
}
/** 往前或往後找下一個排得進去的時刻，用來微調 */
export function nudge(b: SurgeBase, p: Parking, others: Dispatch[], o: Order, t: number, by: 1 | -1, earliest: number): Dispatch | null {
  for (let k = 1; k <= 40; k++) {
    const v = t + k * by * SNAP;
    if (v < earliest || v >= b.event.end) return null;
    const x = route(b, p, others, o, v);
    if (x) return x;
  }
  return null;
}
/** 班表換過之後，把停放位置與排好的車搬過來：盡量維持原來的到站時刻，排不進去的才拿掉 */
export function reapply(b: SurgeBase, old: SurgeBase, parking: Parking, xs: Dispatch[]): { parking: Parking; xs: Dispatch[]; lost: number } {
  const p = park(b, parking), out: Dispatch[] = [], by = b.event.waves[0].from - old.event.waves[0].from; // 散場時刻變了，跟著移動
  for (const x of xs) {
    const o = { ...orderOf(x), as: b.services.some((s) => s.id === x.as) ? x.as : undefined };
    if (remaining(p, out, o.yard) <= 0) { const y = b.yards.find((v) => remaining(p, out, v.id) > 0); if (!y) continue; o.yard = y.id; }
    const arr = callOf(old, x).arr, y = arriveAt(b, p, out, o, arr + by, arr - x.t, BOARD);
    if (y && !jam(b, p, [...out, y])) out.push(y);
  }
  return { parking: p, xs: out, lost: xs.length - out.length };
}
/** 有列車要在袋狀軌掉頭，裡面卻還停著預備車：回傳那次派車。改停放位置或取消派車前要檢查 */
export const jam = (b: SurgeBase, p: Parking, xs: Dispatch[]): Dispatch | undefined => xs.find((x) => turnsOf(x).some((u) => {
  const y = b.yards.find((v) => v.kind === 'siding' && v.at === u.at), own = y && xs.find((v) => v.yard === y.id);
  return !!y && !!p[y.id] && (!own || own.t > u.start);
}));
/** 列車第一次停在散場站的時刻 */
export function callOf(b: SurgeBase, x: Dispatch) { return x.legs.at(-1)!.train.run.find((c) => c.stops && places(b.event).includes(c.i)) ?? x.legs.at(-1)!.train.run.at(-1)!; }
/** 照目前的安排會失敗，還沒派的車又沒有一組來得及在失敗前到站：要先把車停近一點。緊急事件另外有說明 */
export function tooFar(b: SurgeBase, p: Parking, xs: Dispatch[]) {
  if (b.event.block || b.event.cut || xs.length >= most(b)) return false;
  const last = simulate(b, xs).fail?.t;
  return last !== undefined && !b.yards.some((y) => { const x = remaining(p, xs, y.id) > 0 ? soonest(b, p, xs, usual(b, y.id), BOARD) : null; return !!x && callOf(b, x).arr < last; });
}
/** 已經開出或正在出庫，不能再改 */
export const gone = (x: Dispatch, now: number) => x.t - BOARD < now;
/** 最早能在幾點開出：緊急事件要等發生了才能派車 */
export const openAt = (e: SurgeEvent, now: number) => Math.max(now, e.block?.from ?? 0) + BOARD;
/** 最多能派幾組 */
export const most = (b: SurgeBase) => Math.min(b.reserve, b.event.orders ?? Infinity);

/** 到 t 為止湧入的比例：三角形分布 */
function ratio(a: number, c: number, z: number, t: number) {
  if (t <= a) return 0;
  if (t >= z) return 1;
  return t < c ? (t - a) ** 2 / ((z - a) * (c - a)) : 1 - (z - t) ** 2 / ((z - a) * (z - c));
}
/** 到 t 為止湧入的人數；不指定車站時是全部 */
export const arrived = (e: SurgeEvent, t: number, i?: number) => e.waves.reduce((a, w) => a + (i === undefined || w.i === i ? w.people * ratio(w.from, w.peak, w.to, t) : 0), 0);

/** 散場的人往哪裡去：依各站早上進站的人數，也就是住在附近的人 */
export function homes(line: Line, e: SurgeEvent) {
  const from = places(e), w = line.stations.map((s, i) => (typeof e.to === 'number' ? Number(i === e.to) : from.includes(i) ? 0 : e.to === 'work' ? line.homes?.work[i] ?? s.out : line.homes?.live[i] ?? s.inn)), sum = w.reduce((a, b) => a + b, 0);
  return w.map((v) => v / sum);
}

/** 實際跑一次的一班車；peak 是人潮開始後最擠的混雜率 */
export interface Trip { service: Service; dir: Dir; extra: boolean; /** 第幾次派車的哪一段 */ of?: { x: Dispatch; leg: number }; dep: number; peak: number; at: number; carried: number; loads: number[]; /** 各站上車人數 */ on: number[]; train: Train; offset: number }
interface Call { arr: number; dep: number; took: number; left: number }
export type Moment = { i: number; t: number; people: number };
export interface Outcome {
  /** 失敗的原因：月台超過上限太久，或時間到了還沒載完 */
  fail: ({ kind: 'platform' | 'late' } & Moment) | null;
  worst: Moment; // 月台最多人的時刻
  clear: number | null; // 載完的時刻
  clears: { i: number; t: number }[]; // 各站月台清空的時刻
  grade: 0 | 1 | 2 | 3;
  trips: Trip[];
  /** 到 t 為止的等車人數，stuck 是其中上不了前一班車的人 */
  waiting: (dir: Dir, i: number, t: number) => { all: number; stuck: number };
  /** 兩個方向合計：月台是共用的 */
  platform: (i: number, t: number) => number;
  /** 在分岔站等車的人，各要去哪一條支線；不是分岔站就是空的 */
  split: (i: number, t: number) => { /** 支線的第一站 */ kid: number; people: number }[];
  used: number; // 載完之前出動了幾組，含臨時班表多用的車
  moved: number; // 預備車載走的散場旅客
  excess: number; // 整段時間超過上限的程度，失敗後也繼續算，用來比較兩種派法
}

/** 照這個安排，下一班車最晚什麼時候要到：月台滿的前一分鐘。不會滿時是 null */
export const urge = (b: SurgeBase, o: Pick<Outcome, 'fail'>) => (o.fail ? Math.max(0, o.fail.kind === 'platform' ? o.fail.t - b.event.grace - 60 : o.fail.t - 900) : null);
/** 目前最擠的散場站 */
export function crowdest(b: SurgeBase, o: Pick<Outcome, 'platform'>, t: number) {
  return places(b.event).map((i) => ({ i, v: o.platform(i, t) })).reduce((p, q) => (q.v > p.v ? q : p));
}

const TICK = 5; // 【每幾秒看一次月台人數】
/** 月台已經超過上限時，再撐幾秒就失敗；取最急的一站。都沒有超過是 null */
export function doom(b: SurgeBase, o: Pick<Outcome, 'platform'>, t: number): { i: number; left: number } | null {
  const { limit, grace } = b.event;
  return places(b.event).reduce<{ i: number; left: number } | null>((best, i) => {
    let over = 0;
    if (o.platform(i, t) <= limit) return best;
    while (over < grace && o.platform(i, t - over - TICK) > limit) over += TICK;
    return !best || grace - over < best.left ? { i, left: grace - over } : best;
  }, null);
}

export function simulate(b: SurgeBase, xs: Dispatch[]): Outcome {
  const { event: e, line } = b, n = line.stations.length, od = getOD(line, paramsOf(line)), home = homes(line, e), from = places(e), SEATS = seats(b.plan.hardware, paramsOf(line));
  const stop = e.end + 20 * 60, first = Math.min(...e.waves.map((w) => w.from));
  const trips: Trip[] = [], onboard: Float64Array[] = [], events: { t: number; k: number; r: number }[] = [];
  const put = (service: Service, train: Train, offset: number, of?: Trip['of']) => {
    const k = trips.length;
    trips.push({ service, dir: train.dir, extra: !!of, of, dep: train.run[0].dep + offset, peak: 0, at: 0, carried: 0, loads: new Array<number>(n).fill(0), on: new Array<number>(n).fill(0), train, offset });
    onboard.push(new Float64Array(n * n));
    train.run.forEach((c, r) => { if (Number.isInteger(c.i)) events.push({ t: c.dep + offset, k, r }); });
  };
  for (const train of b.trains) for (let h = b.spread ? 0 : -3; h <= (b.spread ? 0 : 2); h++) { const at = train.run[0].dep + h * HOUR; if (at >= START && at <= stop) put(b.services[train.service], train, h * HOUR); }
  for (const x of xs) x.legs.forEach((l, leg) => put(l.service, l.train, 0, { x, leg }));
  events.sort((p, q) => p.t - q.t);
  // 沒有直達車的起訖，在共同停靠站換車
  const direct = (o: number, q: number) => b.services.some((s) => stopsAt(s, o, line) && stopsAt(s, q, line));
  const via = Array.from({ length: n }, (_, o) => Array.from({ length: n }, (_, q) => {
    if (o === q || direct(o, q)) return q;
    const c = meetOf(line, o, q), between = linked(line, o, q) ? pathOf(line, q, o).slice(1, -1) : pathOf(line, c, 0); // 在不同支線時，回到分岔站或再往前的站換車
    return between.find((h) => direct(o, h) && direct(h, q)) ?? (linked(line, o, q) ? q : c);
  }));
  /** [方向][站]，從這一站先往這個方向搭的目的地，由近到遠 */
  const onward = DIRS.map((d) => line.stations.map((_, i) => { const l = line.stations.map((_, q) => q).filter((q) => q !== i && heading(line, i, q) === d); return d > 0 ? l : l.reverse(); }));
  const halt = new Map([...new Set(trips.map((t) => t.service))].map((s) => [s, line.stations.map((_, i) => stopsAt(s, i, line))]));
  const taken = new Float64Array(n * n), joined = new Float64Array(n * n), calls: Call[][][] = [0, 1].map(() => Array.from({ length: n }, () => []));
  /** 分岔站的每班車離開後，各支線還留下幾人；took 是這班車載走的 */
  const forks = from.filter((i) => isFork(line, i)).map((i) => ({ i, kids: kidsOf(line, i).map((kid) => ({ kid, qs: line.stations.map((_, q) => q).filter((q) => above(line, kid, q) || q === kid) })), rows: [] as { arr: number; dep: number; left: number[]; took: number[] }[] }));
  const come = (o: number, q: number, t: number) => od[o][q] * e.background * ((t - START) / HOUR) + (from.includes(o) ? home[q] * arrived(e, t, o) : 0);
  const queue = (o: number, q: number, t: number) => Math.max(0, come(o, q, t) + joined[o * n + q] - taken[o * n + q]);
  for (const { t, k, r } of events) {
    const trip = trips[k], { i, arr, stops } = trip.train.run[r], on = onboard[k], dir = trip.dir;
    const seat = SEATS * ratioAt(line, trip.service, i, dir), full = CROWD.limit * seat;
    let load = 0;
    if (stops) for (let q = 0; q < n; q++) { const v = on[i * n + q]; if (v) { on[i * n + q] = 0; if (q !== i) joined[i * n + q] += v; } }
    for (let z = 0; z < n * n; z++) load += on[z];
    if (stops && r < trip.train.run.length - 1) {
      const go: [number, number][] = [];
      let want = 0, all = 0;
      const at = halt.get(trip.service)!;
      for (const q of onward[di(dir)][i]) {
        const v = queue(i, q, t);
        all += v;
        if (v > 0 && at[via[i][q]] && ahead(line, i, via[i][q], dir)) { go.push([q, v]); want += v; }
      }
      const f = want > 0 ? Math.min(1, Math.max(0, full - load) / want) : 0;
      for (const [q, v] of go) { taken[i * n + q] += v * f; on[via[i][q] * n + q] += v * f; }
      load += want * f;
      const fork = dir > 0 ? forks.find((x) => x.i === i) : undefined;
      if (fork) {
        const took = fork.kids.map(({ qs }) => go.reduce((a, [q, v]) => a + (qs.includes(q) ? v * f : 0), 0));
        fork.rows.push({ arr: (r ? arr : arr - BOARD) + trip.offset, dep: t, took, left: fork.kids.map(({ qs }) => qs.reduce((a, q) => a + queue(i, q, t), 0)) });
      }
      trip.on[i] = want * f;
      if (from.includes(i) && t >= first) trip.carried += want * f;
      // 起點站可能同時有兩列車上客；人先上前一班，等它開走才上這一班，月台人數才會連續
      const row = calls[di(dir)][i];
      row.push({ arr: Math.min(t, Math.max((r ? arr : arr - BOARD) + trip.offset, row.at(-1)?.dep ?? -Infinity)), dep: t, took: want * f, left: all - want * f });
    }
    trip.loads[i] = load;
    const pct = (load / seat) * 100;
    if (t >= first && pct > trip.peak) { trip.peak = pct; trip.at = i; }
  }
  // 月台人數：車停著的時候逐漸上車。先把沿途各站的比例加總，才不用每次重算
  const sum = (o: number, dir: Dir, w: (q: number) => number) => { let v = 0; for (const q of onward[di(dir)][o]) v += w(q); return v; };
  const base = DIRS.map((d) => Array.from({ length: n }, (_, o) => sum(o, d, (q) => od[o][q]) * e.background)), go = DIRS.map((d) => Array.from({ length: n }, (_, o) => (from.includes(o) ? sum(o, d, (q) => home[q]) : 0)));
  const total = (dir: Dir, i: number, t: number) => base[di(dir)][i] * ((t - START) / HOUR) + go[di(dir)][i] * arrived(e, t, i);
  const waiting = (dir: Dir, i: number, t: number) => {
    const l = calls[di(dir)][i];
    if (!l) return { all: 0, stuck: 0 }; // 城市事件換到另一邊的瞬間，畫面還拿著上一條線的站號
    let k = -1;
    while (k + 1 < l.length && l[k + 1].arr <= t) k++;
    if (k < 0) return { all: Math.max(0, total(dir, i, t)), stuck: 0 };
    const c = l[k], f = c.dep > c.arr ? Math.min(1, (t - c.arr) / (c.dep - c.arr)) : 1;
    if (f >= 1) return { all: Math.max(0, c.left + total(dir, i, t) - total(dir, i, c.dep)), stuck: c.left };
    // 上一班車離開後留下的人，加上之後才到的人
    const past = l[k - 1], before = (past?.left ?? 0) + total(dir, i, t) - (past ? total(dir, i, past.dep) : 0), all = Math.max(0, before - c.took * f);
    return { all, stuck: Math.max(0, Math.min(all, (past?.left ?? 0) * (1 - f) + c.left * f)) };
  };
  const split = (i: number, t: number) => {
    const fork = forks.find((x) => x.i === i);
    if (!fork) return [];
    const past = fork.rows.findLast((x) => x.dep <= t), here = fork.rows.find((x) => x.dep > t && x.arr <= t), f = here ? (t - here.arr) / (here.dep - here.arr) : 0;
    return fork.kids.map(({ kid, qs }, k) => ({ kid, people: Math.max(0, (past?.left[k] ?? 0) + qs.reduce((a, q) => a + come(i, q, t) - (past ? come(i, q, past.dep) : 0), 0) - (here ? here.took[k] * f : 0)) }));
  };
  const platform = (i: number, t: number) => waiting(1, i, t).all + waiting(-1, i, t).all;
  let worst: Moment = { i: e.place, t: first, people: 0 }, over: Moment | null = null, excess = 0;
  const since: Record<number, number> = {};
  for (let t = first; t <= e.end; t += TICK) for (const i of from) {
    const v = platform(i, t);
    excess += Math.max(0, v - e.limit);
    if (over) continue;
    if (v > worst.people) worst = { i, t, people: v };
    if (v <= e.limit) delete since[i];
    else { since[i] ??= t; if (t - since[i] >= e.grace) over = { i, t, people: v }; }
  }
  const emptied = from.flatMap((i) => DIRS.filter((d) => go[di(d)][i] > 0.02).map((d) => ({ i, t: calls[di(d)][i].find((c) => c.dep >= Math.max(...e.waves.filter((w) => w.i === i).map((w) => w.to)) && c.left < (e.rest ?? 30))?.dep ?? Infinity }))), done = emptied.reduce((p, q) => (q.t > p.t ? q : p));
  const clears = from.map((i) => ({ i, t: Math.max(...emptied.filter((q) => q.i === i).map((q) => q.t)) })).filter((q) => Number.isFinite(q.t));
  const fail: Outcome['fail'] = over ? { kind: 'platform', ...over } : done.t > e.end ? { kind: 'late', i: done.i, t: e.end, people: platform(done.i, e.end) } : null;
  const used = b.added + xs.filter((x) => gone(x, Number.isFinite(done.t) ? done.t : e.end)).length;
  return {
    used, fail, worst, excess, clear: Number.isFinite(done.t) ? done.t : null, clears, trips, waiting, platform, split,
    grade: fail ? 0 : e.single && !b.turns ? 1 : used <= e.best ? 3 : used <= e.good ? 2 : 1,
    moved: trips.filter((t) => t.extra).reduce((a, t) => a + t.carried, 0),
  };
}

/** 輪流放行的事件：先看哪種放法用的預備車最少，都一樣時選月台最不擠的 */
export function suggestTurns(b: SurgeBase): { parking: Parking; xs: Dispatch[]; turns?: Turns } {
  if (!b.event.single) return suggest(b);
  const all = (sectionOf(b.line, b.plan, b.event.block!.i).ok ? [...WAYS, null] : [null]).map((turns) => { const base = retake(b, turns), s = simulate(base, []); return { turns, base, s }; }).filter((x) => x.turns === null || !x.base.stuck);
  const free = all.filter((x) => !x.s.fail).sort((p, q) => q.s.grade - p.s.grade || p.s.worst.people - q.s.worst.people)[0];
  if (free) return { parking: park(b), xs: [], turns: free.turns };
  const l = all.map((x) => { const v = suggest(x.base), s = simulate(x.base, v.xs); return { ...v, turns: x.turns, s }; });
  return l.sort((p, q) => Number(!!p.s.fail) - Number(!!q.s.fail) || q.s.grade - p.s.grade || p.s.excess - q.s.excess).map(({ parking, xs, turns }) => ({ parking, xs, turns }))[0];
}

/** 參考解：逐班找最好的停放處、載客站與時刻，用最少的車載完。停放位置不受玩家目前的安排限制 */
export function suggest(b: SurgeBase, step = 240): { parking: Parking; xs: Dispatch[] } {
  const score = (o: Outcome) => (o.fail ? 1e9 : 0) + o.excess + (o.clear ?? HOUR * 2) + o.worst.people;
  const need = (l: Order[]) => l.reduce<Parking>((a, x) => ({ ...a, [x.yard]: (a[x.yard] ?? 0) + 1 }), {});
  const room = (y: Yard) => (y.busy ? 0 : Math.min(y.cap, b.reserve)), at = places(b.event), late = Math.max(50 * 60, ...b.event.waves.map((w) => w.to - 2 * 60)); // 最晚幾點到站還有用
  let xs: Dispatch[] = [], now = simulate(b, xs);
  while (now.fail && xs.length < Math.min(most(b), 5)) {
    let low = Infinity, pick: Dispatch | null = null;
    for (const y of b.yards) {
      if (xs.filter((x) => x.yard === y.id).length >= room(y)) continue;
      for (const dir of b.event.dirs) for (const from of at) {
        if (!b.event.block && y.kind === 'tail' && (dir > 0 ? y.at !== 0 : y.at === 0)) continue; // 從另一端開來太遠
        for (let t = openAt(b.event, 0); t < Math.min(b.event.end, late - 5 * 60); t += step) {
          const o = { yard: y.id, from, dir, as: plain(b, dir) }, p = need([...xs, o]), x = fit(b, p, xs, o, t, t);
          if (!x || callOf(b, x).arr > late || jam(b, p, [...xs, x])) continue;
          const v = score(simulate(b, [...xs, x]));
          if (v < low) { low = v; pick = x; }
        }
      }
    }
    if (!pick) break;
    xs = [...xs, pick].sort((p, q) => p.t - q.t);
    now = simulate(b, xs);
  }
  return { parking: park(b, need(xs)), xs };
}
