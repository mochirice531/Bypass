import { carsAt, ratioAt } from './cars.ts';
import type { Dir, Line, Plan, Result, Service, Stop, Train } from './types.ts';
import { HOUR, PARAMS, paramsOf, type Params, tuned } from './params.ts';
import { enters, leaves, turnAt, turnTime } from './hardware.ts';
import { thinOf } from './mono.ts';
import { dwellAt, insertTrain } from './schedule.ts';
import { above, ahead, forksOf, hops, linked, sectionOf } from './route.ts';

/**
 * 畫面上的人潮：依班表計算每班車載了多少人、月台還剩多少人。
 * 人數取自旅客分配的結果，這裡只多考慮「車廂滿了就上不去」。
 */
export const CROWD = {
  limit: 2.2, // 【擠到上不了車】定員的倍數
  stay: 0.75, // 【上不了車後繼續等的比例】其餘的人放棄，改用其他方式
  perDot: 15, // 【每個圓點代表人數】
  idle: 8, // 【還沒有班表時，月台上有幾分鐘份的人在等】
};
/** 掉頭動畫的時間分配（遊戲秒） */
export const TURN = {
  wait: 25, // 【到站後開始移動前的停留】
  board: 8, // 【從袋狀軌開到月台後，發車前的停留】
  out: 50, // 【月台與袋狀軌之間的行駛時間】
  spin: 70, // 【箭頭轉半圈的時間】
  fade: 25, // 【淡入淡出】
  longest: 1500, // 【在端點站掉頭後最多再等多久】超過就不接續；側線要等到有車班為止
};

const di = (dir: Dir) => (dir > 0 ? 0 : 1);
const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR;

/** 到終點後在哪裡掉頭；end 是路線端點站，cross 表示進站前先換到對向軌道 */
export interface TurnSpot { kind: 'siding' | 'loop' | 'end' | 'depot'; section: number; cross: boolean; /** 掉頭要幾秒 */ secs: number }
/** aside：在哪些站開進待避線等快車 */
export interface Ride { service: Service; dir: Dir; run: Stop[]; on: number[]; keep: number[]; turn: TurnSpot | null; /** 起點在哪裡掉頭 */ start?: TurnSpot | null; aside: number[]; /** 單線雙向：這兩站之間走對向的正線 */ wrong?: [number, number]; /** 單線：各站幾股軌道 */ single?: number[]; /** 哪幾個區間是單線 */ mono?: number[]; /** 哪幾站也只有一股軌道 */ thin?: number[]; /** 第幾組預備車 */ tag?: number; /** 離開各站時的定員是標準長度的幾倍；沒有寫就是 1 */ seat?: number[]; /** 離開各站時有幾節 */ cars?: number[]; /** 掉頭後改以哪個系統行駛 */ into?: Service; /** 回送：不載客，開回機廠 */ empty?: boolean; /** 走增建的軌道 */ fast?: boolean; outer?: number[]; /** 直通車坐著跨過去的人：從另一條線坐進來，或坐到另一條線 */ stay?: number }
/** 一份班表的人流；calls 是各方向各站的到站時刻與上車人數 */
export interface Flow {
  full: number; // 每班車最多載幾人
  quad: number[]; // 增建軌道的區間
  rides: Ride[]; calls: { at: number; on: number }[][][];
  /** 停在 i 的車從時刻 t 起開回機廠；urgent 表示後車馬上要進來，不能等空檔 */
  home: (i: number, t: number, urgent: boolean) => { ride: Ride; offset: number } | null;
  /** 這班車的起點離機廠比較近，由機廠供車 */
  near: (r: Ride) => boolean;
  params: Params;
  /** 有支線時各站的上游，畫位置用 */
  parent?: number[];
  /** 還沒有班表時，[方向][站] 等車的人 */
  idle?: number[][];
}
export const EMPTY: Service = { id: 'empty', name: '回送車', color: '#8A8378', from: 0, to: 0, skip: [], departs: [[], []], auto: false };

export function spotOf(line: Line, plan: Plan, station: number, dir: Dir, /** 走交叉橫渡線的另一種走法 */ alt = false, /** 車從哪裡來 */ far?: number): TurnSpot | null {
  const t = turnAt(line, plan.hardware, station, dir > 0 ? 'to' : 'from', far);
  if (!t) return null;
  const secs = turnTime(t.kind, paramsOf(line));
  if (t.kind === 'siding') return { kind: 'siding', section: t.section, cross: false, secs };
  if (t.kind === 'loop') return { kind: 'loop', section: station, cross: (t.cross === 'opp') !== alt, secs };
  return { kind: plan.hardware.depot.includes(station) ? 'depot' : 'end', section: station, cross: false, secs };
}

export function makeFlow(line: Line, plan: Plan, r: Result): Flow {
  const n = line.stations.length, base = paramsOf(line), p = { ...base, headway: tuned(plan.hardware, base).headway };
  const calls = [0, 1].map(() => Array.from({ length: n }, () => [] as { at: number; on: number }[]));
  const rides = r.trains.map((t, k) => {
    const { on, off, stay = 0 } = r.riders[k], keep: number[] = [], out = leaves(t), into = enters(t);
    let load = 0;
    for (const x of t.run) {
      if (!Number.isInteger(x.i)) continue;
      keep[x.i] = load > 0 ? Math.max(0, 1 - off[x.i] / load) : 0; // 到站後仍留在車上的比例
      load = Math.max(0, load - off[x.i]) + on[x.i];
      // 坐著跨過來的人不在月台上
      if (x.stops) calls[di(t.dir)][x.i].push({ at: mod(x.arr), on: into && x === t.run[0] ? on[x.i] - stay : on[x.i] });
    }
    const service = plan.services[t.service], end = t.run.length - 1;
    const aside = t.run.filter((x, j) => j > 0 && j < end && x.stops && plan.hardware.passing.includes(x.i) && !line.bare?.includes(x.i) && x.dep - x.arr > dwellAt(service, x.i, p)).map((x) => x.i);
    return { service, dir: t.dir, run: t.run, fast: t.fast, ...(t.outer && { outer: t.outer }), on, keep, turn: out ? null : spotOf(line, plan, t.run[end].i, t.dir, t.alt, t.run[0].i), start: into ? null : spotOf(line, plan, t.run[0].i, -t.dir as Dir, false, t.run[end].i), aside, ...(line.single && { single: line.single }), ...(line.mono && { mono: line.mono, thin: thinOf(line, plan.hardware.passing) }), ...(line.cars && { seat: line.stations.map((_, i) => ratioAt(line, service, i, t.dir)), cars: line.stations.map((_, i) => carsAt(line, service, i, t.dir)) }), ...(t.link && { stay }) };
  });
  calls.forEach((d) => d.forEach((l) => l.sort((a, b) => a.at - b.at)));
  const depots = plan.hardware.depot, skip = line.stations.map((_, i) => i);
  const home: Flow['home'] = (i, t, urgent) => {
    const depot = depots.find((d) => linked(line, i, d)); // 空車不在分岔站折返，只回得了同一條路上的機廠
    if (depot === undefined || depot === i) return null;
    const dir: Dir = above(line, i, depot) ? 1 : -1, s: Service = { ...EMPTY, from: Math.min(i, depot), to: Math.max(i, depot), skip }, start = Math.ceil(t);
    let train: Train | null = null;
    for (let k = 0; k <= (urgent ? 4 : 40) && !train; k++) train = insertTrain(line, plan, s, plan.services.length, dir, start + k * 15, r.trains, p);
    train ??= insertTrain(line, plan, s, plan.services.length, dir, start, [], p)!;
    return { ride: { service: EMPTY, dir, run: train.run, on: [], keep: line.stations.map(() => 0), turn: spotOf(line, plan, depot, dir, false, i), aside: [], empty: true }, offset: 0 };
  };
  const far = (i: number) => Math.min(...(forksOf(line).length ? depots : depots.slice(0, 1)).map((d) => hops(line, i, d)));
  const near: Flow['near'] = ({ service: { from, to }, dir }) => { const [a, b] = dir > 0 ? [from, to] : [to, from]; return !depots.length || far(a) <= far(b); };
  return { full: CROWD.limit * r.capacity, quad: plan.hardware.quad, params: p, rides, calls, home, near, ...(line.parent && { parent: line.parent }), ...(!plan.services.length && { idle: ([1, -1] as Dir[]).map((dir) => line.stations.map((_, i) => ((line.od?.[i] ?? []).reduce((a, v, q) => a + (ahead(line, i, q, dir) ? v : 0), 0) * CROWD.idle) / 60)) }) };
}

/** 這一站接下來開往這個方向的幾班車：終點與幾秒後到站（停站中是 0）。以這站為終點的車不載客，不列 */
export function nextTrains(flow: Flow, dir: Dir, i: number, time: number, count = 2): { ride: Ride; to: number; wait: number }[] {
  return flow.rides.filter((r) => r.dir === dir && !r.empty && r.run.at(-1)!.i !== i).flatMap((ride) => {
    const x = ride.run.find((v) => v.i === i && v.stops);
    if (!x) return [];
    const leave = mod(x.dep - time), stay = x.dep - x.arr; // 用離站時刻算，停站中的車才不會被當成一小時後
    return [leave, leave + HOUR].map((v) => ({ ride, to: ride.run.at(-1)!.i, wait: Math.max(0, v - stay) }));
  }).sort((a, b) => a.wait - b.wait).slice(0, count);
}

/** 行駛中的一班車；offset 是班表時刻換成累計時刻要加的秒數 */
export interface Car {
  flow: Flow; ride: Ride; offset: number; next: number; load: number;
  /** 從哪股軌道開出；fresh 表示沒有接續的車，直接出現在月台；early 是提早幾秒出現，讓旅客上車 */
  from: { wrong: boolean; loop: boolean; fresh: boolean; early?: number };
  /** 進終點前換到對向軌道 */
  cross: boolean;
}
/** 到達終點、正在掉頭或等著開下一班的列車。時刻都是累計時刻 */
export interface Turning { ride: Ride; at: number; cross: boolean; leave: number | null; gone: number | null; /** 後車要用袋狀軌，提早開到對向月台 */ early: number | null; /** 接著開哪個系統，掉頭後換成它的顏色 */ into?: Service; /** 換班表時已經要開出：照舊班表開這一班 */ keep?: { flow: Flow; ride: Ride }; /** 由機廠供車時，幾點出現在側線 */ born?: number }

export class Live {
  time = 24 * 60;
  cars: Car[] = [];
  turning: Turning[] = [];
  /** [方向][站]，上不了車而留在月台的人 */
  left: number[][];
  flow: Flow | null = null;
  /** 各站目前適用的班表：新班表的第一班車到站後才換 */
  private at: (Flow | null)[][];
  /** 每次有人上不了車時呼叫 */
  onLeft: ((dir: Dir, i: number, people: number) => void) | null = null;
  onArrive: ((dir: Dir, i: number) => void) | null = null;

  constructor(n: number) {
    this.left = [0, 1].map(() => new Array<number>(n).fill(0));
    this.at = [0, 1].map(() => new Array<Flow | null>(n).fill(null));
  }

  /** 換新班表：已在路上的車照舊跑完，之後發車的才是新班表 */
  change(flow: Flow) {
    const before = this.flow;
    this.flow = flow;
    for (const t of this.turning) {
      if (t.keep || crosses(t.ride)) continue;
      const old = t.leave, ride = old === null ? undefined : before?.rides.find((r) => r.service.id === t.into?.id && r.dir !== t.ride.dir && r.run[0].i === t.ride.run.at(-1)!.i && mod(r.run[0].dep) === mod(old));
      // 已經從側線開出來的車，照舊班表發車
      if (ride && before && this.time > old! - TURN.out - TURN.board) { t.keep = { flow: before, ride }; continue; }
      t.leave = null;
      this.match(t);
    }
    this.at.forEach((row, d) => row.forEach((_, i) => { if (!flow.calls[d][i].length) row[i] = flow; }));
  }

  /** 直接進入這份班表已穩定行駛的狀態 */
  settle(flow = this.flow, time = this.time) {
    if (!flow) return;
    this.cars = []; this.turning = []; this.flow = flow;
    this.left.forEach((r) => r.fill(0)); this.at.forEach((r) => r.fill(flow));
    const [a, b] = [this.onLeft, this.onArrive];
    this.onLeft = this.onArrive = null;
    this.time = time - 3 * HOUR;
    for (let k = 0; k < 3 * 240; k++) this.advance(HOUR / 240);
    this.time = time; this.onLeft = a; this.onArrive = b;
    if (flow.idle) this.left = flow.idle.map((r) => [...r]);
  }

  advance(dt: number) {
    const from = this.time, to = from + dt;
    this.time = to;
    for (const ride of this.flow?.rides ?? []) {
      const dep = ride.run[0].dep;
      const spot = ride.start, side = spot && (spot.kind === 'siding' || spot.kind === 'loop');
      // 從機廠開出的班次：裡面沒有掉完頭的車可以接，就另外開一組出來
      if (spot?.kind === 'depot') for (let k = Math.floor((from + READY - dep) / HOUR) + 1; dep + k * HOUR <= to + READY; k++) {
        const leave = dep + k * HOUR;
        if (!this.turning.some((t) => t.leave === leave && t.into?.id === ride.service.id && t.ride.dir !== ride.dir && t.ride.run.at(-1)!.i === ride.run[0].i)) this.turning.push(rollOut(ride, spot, leave, to));
      }
      // 由機廠供車的班次，先在袋狀軌裡準備好
      if (spot?.kind === 'siding' && this.flow!.near(ride)) for (let k = Math.floor((from + READY - dep) / HOUR) + 1; dep + k * HOUR <= to + READY; k++) {
        const leave = dep + k * HOUR;
        if (this.turning.some((t) => t.ride.turn?.kind === 'siding' && t.ride.turn.section === spot.section)) continue;
        this.turning.push(rollOut(ride, spot, leave, to));
      }
      for (let k = Math.floor((from - dep) / HOUR) + 1; dep + k * HOUR <= to; k++) {
        const start = this.takeOver(ride, dep + k * HOUR);
        if (side && start.fresh && !this.flow!.near(ride)) continue; // 側線裡沒有車，不能憑空發車
        this.cars.push({ flow: this.flow!, ride, offset: k * HOUR, next: 0, load: 0, from: start, cross: false });
      }
    }
    for (const t of [...this.turning]) if (t.keep && t.leave! <= to) {
      const kind = t.ride.turn?.kind, { flow, ride } = t.keep;
      this.turning.splice(this.turning.indexOf(t), 1);
      this.cars.push({ flow, ride, offset: t.leave! - ride.run[0].dep, next: 0, load: 0, from: { wrong: (kind === 'loop' || kind === 'end') && !t.cross, loop: kind === 'loop', fresh: false }, cross: false });
    }
    // 側線裡沒有班次可接的車，掉完頭就回送
    for (const t of [...this.turning]) if (t.leave === null && t.gone === null && onSide(t) && to >= t.at + backOf(t)) this.sendHome(t, to, false);
    for (const c of this.cars) for (; c.next < c.ride.run.length; c.next++) {
      const x = c.ride.run[c.next];
      if ((c.next ? x.arr : x.dep) + c.offset > to) break;
      if (Number.isInteger(x.i)) this.call(c, x);
      if (c.next === c.ride.run.length - 2) c.cross = this.crossing(c);
    }
    this.cars = this.cars.filter((c) => {
      const at = c.ride.run.at(-1)!.arr + c.offset;
      if (at > to) return true;
      this.park(c, at);
      return false;
    });
    this.turning = this.turning.filter((t) => to <= (t.leave ?? (t.gone ?? t.at + backOf(t)) + TURN.out));
  }

  /** 端點站有兩股月台：原方向那股還有車時，進站前換到另一股 */
  private crossing(c: Car) {
    const { turn, run, dir } = c.ride, at = run.at(-1)!.arr + c.offset, { headway } = c.flow.params;
    if (turn?.kind !== 'end') return !!turn?.cross;
    const last = run.at(-1)!.i, here = (r: Ride) => r.turn?.kind === 'end' && r.dir === dir && r.run.at(-1)!.i === last;
    const stay = (cross: boolean) => this.turning.filter((t) => t.gone === null && here(t.ride) && t.cross === cross && (t.leave ?? t.at + backOf(t)) > at - headway);
    const coming = (cross: boolean) => this.cars.some((o) => o !== c && here(o.ride) && o.cross === cross && o.next >= o.ride.run.length - 1 && o.ride.run.at(-1)!.arr + o.offset < at);
    // 換到對向那股時，不能迎面遇上正要開出的車
    const near = (v: number) => v > at - headway && v < at + TURN.wait;
    const facing = this.turning.some((t) => t.leave !== null && here(t.ride) && near(t.leave)) || this.cars.some((o) => o.ride.dir !== dir && o.ride.run[0].i === last && near(o.ride.run[0].dep + o.offset));
    const cost = (cross: boolean) => (coming(cross) ? 4 : 0) + (cross && facing ? 2 : 0) + (stay(cross).length ? 1 : 0);
    const pick = cost(true) < cost(false);
    // 只剩有車的那股可用：讓那班車先離開畫面
    for (const t of stay(pick)) t.gone = Math.max(this.time, at - TURN.out - TURN.fade);
    return pick;
  }
  private park(c: Car, at: number) {
    // 直通車不掉頭：停到開進另一條線的時刻，就離開畫面
    if (crosses(c.ride)) { this.turning.push({ ride: c.ride, at, cross: false, leave: null, gone: at + c.ride.run.at(-1)!.dep - c.ride.run.at(-1)!.arr, early: null }); return; }
    const t: Turning = { ride: c.ride, at, cross: c.cross, leave: null, gone: null, early: null };
    // 同一股軌道只停一班。袋狀軌裡的前一班先開到對向月台；月台等一下有別的車要用，就離開畫面
    if (spotKey(t)) for (const o of this.turning) if (spotKey(o) === spotKey(t) && o.gone === null && o.early === null) {
      if (o.ride.turn!.kind !== 'siding') { o.gone = at; continue; }
      if (o.leave !== null && o.leave - TURN.board - TURN.out <= at + TURN.wait) continue; // 本來就要開出了
      if (!this.sendHome(o, at, true)) o.gone = at;
    }
    if (!c.ride.empty) this.match(t);
    this.turning.push(t);
  }
  /** 側線裡的車改成回送，開回機廠 */
  private sendHome(t: Turning, now: number, urgent: boolean) {
    const at = t.ride.turn!.kind === 'siding' ? t.ride.turn!.section + 0.5 : t.ride.run.at(-1)!.i, go = this.flow?.home(at, now, urgent);
    if (!go) { t.gone ??= now; return false; }
    this.turning.splice(this.turning.indexOf(t), 1);
    const loop = t.ride.turn!.kind === 'loop';
    this.cars.push({ flow: this.flow!, ride: go.ride, offset: go.offset, next: 0, load: 0, from: { wrong: loop && (go.ride.dir === t.ride.dir ? t.cross : !t.cross), loop, fresh: false }, cross: false });
    return true;
  }
  /** 掉頭後接哪一班：反方向、還沒有車的最近一班，不限同一種車 */
  private match(t: Turning) {
    const ready = t.at + backOf(t), station = t.ride.run.at(-1)!.i;
    let best: number | null = null, into: Service | undefined;
    for (const r of this.flow?.rides ?? []) {
      if (r.dir === t.ride.dir || r.run[0].i !== station || joins(r)) continue;
      const dep = r.run[0].dep;
      for (let k = Math.ceil((ready - dep) / HOUR); dep + k * HOUR <= ready + (onSide(t) || t.ride.turn?.kind === 'depot' ? HOUR : TURN.longest); k++) {
        const v = dep + k * HOUR;
        if (v > this.time && (best === null || v < best) && !this.turning.some((o) => o !== t && !o.keep && o.leave === v && o.into?.id === r.service.id && o.ride.dir === t.ride.dir && o.ride.run.at(-1)!.i === station)) { best = v; into = r.service; }
      }
    }
    t.leave = best; t.into = into;
  }
  private takeOver(ride: Ride, dep: number): Car['from'] {
    if (joins(ride)) return { wrong: false, loop: false, fresh: true }; // 直通車從另一條線開進來，不接這條線的車
    const same = (t: Turning) => !t.keep && !t.ride.empty && t.ride.dir !== ride.dir && t.ride.run.at(-1)!.i === ride.run[0].i && !crosses(t.ride);
    const k = this.turning.findIndex((t) => t.leave === dep && t.into?.id === ride.service.id && same(t));
    let [t] = k < 0 ? [] : this.turning.splice(k, 1);
    if (!t || (t.gone !== null && t.gone < dep)) {
      // 原本要接的車已經離開畫面：改由停在端點站、已經掉完頭的同車種接手
      const j = this.turning.findIndex((o) => same(o) && o.gone === null && o.ride.turn?.kind === 'end' && o.at + 2 * TURN.wait + TURN.spin <= dep);
      t = j < 0 ? undefined! : this.turning.splice(j, 1)[0];
    }
    const kind = t?.ride.turn?.kind;
    if (t) return { wrong: (kind === 'loop' || kind === 'end') && !t.cross, loop: kind === 'loop', fresh: false };
    // 沒有接續的車：端點站從空著的那股開出
    const used = (cross: boolean) => this.turning.some((o) => o.ride.turn?.kind === 'end' && o.ride.dir !== ride.dir && o.ride.run.at(-1)!.i === ride.run[0].i && o.cross === cross && (o.gone === null || o.gone + TURN.fade > dep));
    return { wrong: used(true) && !used(false), loop: false, fresh: true };
  }

  private call(c: Car, x: Stop) {
    const d = di(c.ride.dir), i = x.i;
    c.load *= c.ride.keep[i];
    if (!x.stops) return;
    // 從另一條線坐過來的人已經在車上
    const sat = !c.next && joins(c.ride) ? c.ride.stay ?? 0 : 0;
    c.load += sat;
    const want = c.ride.on[i] - sat + this.left[d][i], took = Math.min(want, Math.max(0, c.flow.full * (c.ride.seat?.[i] ?? 1) - c.load));
    c.load += took;
    const rest = want - took < 1 ? 0 : want - took;
    if (rest) this.onLeft?.(c.ride.dir, i, Math.min(rest, c.ride.on[i] - sat));
    this.left[d][i] = rest * CROWD.stay;
    if (c.flow === this.flow) this.at[d][i] = c.flow;
    this.onArrive?.(c.ride.dir, i);
  }

  /** 正常等下一班車的人，隨時間慢慢增加 */
  waiting(dir: Dir, i: number) {
    const l = this.at[di(dir)][i]?.calls[di(dir)][i];
    if (!l?.length) return 0;
    const t = mod(this.time), k = l.findIndex((x) => x.at > t), next = l[k < 0 ? 0 : k], prev = l[(k < 0 ? 0 : k) - 1] ?? l.at(-1)!;
    const gap = mod(next.at - prev.at) || HOUR;
    return next.on * (mod(t - prev.at) / gap);
  }
  stuck(dir: Dir, i: number) { return this.left[di(dir)][i]; }
}

/** 直通車到跨線的站就離開這條線；反方向從那裡開進來 */
export const crosses = (r: Pick<Ride, 'dir' | 'stay'>) => r.stay !== undefined && r.dir < 0;
const joins = (r: Pick<Ride, 'dir' | 'stay'>) => r.stay !== undefined && r.dir > 0;

/** 掉頭要幾秒 */
export const backOf = (t: Pick<Turning, 'ride'>) => t.ride.turn?.secs ?? PARAMS.turnback;
/** 在袋狀軌或多月台掉頭 */
const onSide = (t: Turning) => t.ride.turn?.kind === 'siding' || t.ride.turn?.kind === 'loop';
/** 由機廠供車時，發車前幾秒出現在袋狀軌裡 */
const READY = 120;
/** 停在側線或機廠裡、準備開出這一班的列車 */
export const rollOut = (ride: Ride, turn: TurnSpot, leave: number, born?: number): Turning => ({ ride: { ...ride, dir: -ride.dir as Dir, run: [ride.run[0]], turn, aside: [] }, at: leave - 600, cross: false, leave, gone: null, early: null, into: ride.service, born });
/** 同一個位置一次只停一班車；機廠不限 */
function spotKey(t: Turning) {
  const s = t.ride.turn;
  if (!s || s.kind === 'depot') return '';
  return s.kind === 'siding' ? `siding${s.section}` : `${s.kind}${s.section}:${t.cross ? -t.ride.dir : t.ride.dir}`;
}

/** 車上的人占「擠到上不了車」的比例 */
export const fullness = (c: Car) => Math.min(1, crammed(c));
/** 同上，超過 1 時照實回傳 */
export const crammed = (c: Pick<Car, 'load' | 'flow' | 'ride' | 'next'>) => c.load / (c.flow.full * (c.ride.seat?.[c.ride.run[Math.max(0, c.next - 1)].i] ?? 1));

/**
 * 列車目前的位置。停在車站時是站索引；在區間 k 裡是 k 到 k+1 之間的小數，從 k+1 站的上游（k）往 k+1 站算。
 * 沒有支線時區間 k 的上游就是 k 站，所以等於站索引的內插；支線的第一個區間從 k 開始，不是從分岔站的索引開始。
 */
export function carPos(c: Car, time: number) {
  const t = time - c.offset, run = c.ride.run;
  for (let k = Math.max(0, c.next - 1); k < run.length - 1; k++) {
    if (t <= run[k].dep) return run[k].i;
    if (t < run[k + 1].arr) { const [a, b] = spanOf(run[k].i, run[k + 1].i); return a + ((t - run[k].dep) / (run[k + 1].arr - run[k].dep)) * (b - a); }
  }
  return run.at(-1)!.i;
}

/** 相鄰兩點在所屬區間裡的位置：上游那一站寫成區間的編號 */
function spanOf(a: number, b: number): [number, number] {
  const k = sectionOf(a, b), at = (v: number, o: number) => (v < o && Number.isInteger(v) ? k : v);
  return [at(a, b), at(b, a)];
}

/** 穩定行駛時，某方向每小時各站有多少人上不了車 */
export function leftBehind(n: number, flow: Flow, dir: Dir) {
  const v = new Live(n), out = new Array<number>(n).fill(0);
  v.settle(flow);
  v.onLeft = (d, i, people) => { if (d === dir) out[i] += people; };
  for (let k = 0; k < 240; k++) v.advance(HOUR / 240);
  return out;
}
