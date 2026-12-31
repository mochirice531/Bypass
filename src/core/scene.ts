import type { Car, Live, Turning, TurnSpot } from './live.ts';
import { backOf, CROWD, EMPTY, rollOut, spotOf, TURN, type Flow } from './live.ts';
import type { Dir, Service, Train } from './types.ts';
import { dwellAt, insertTrain } from './schedule.ts';
import { above, isEnd, linked } from './route.ts';
import { sectionOf } from './turns.ts';
import { HOUR, paramsOf, seats } from './params.ts';
import { carsAt, ratioAt } from './cars.ts';
import { BOARD, EXTRA_COLOR, fullOf, tight, type Dispatch, type Outcome, type Parking, type SurgeBase, type Trip, type Yard } from './surge.ts';

export interface Stored { yard: Yard; n: number; color: string; tag?: number }

/** 路線圖上播放的內容：平常營運（Live）或疏運（SurgeScene） */
export interface Scene {
  time: number;
  cars: Car[];
  turning: Turning[];
  advance(dt: number): void;
  /** 正常等下一班車的人；stuck 是上不了前一班車的人 */
  waiting(dir: Dir, i: number): number;
  stuck(dir: Dir, i: number): number;
  /** 停放中的預備車；color 與 tag 是下一班要以哪個系統開出、是第幾組 */
  stored?: Stored[];
}

/** 疏運的結果已經算好，依時刻重現，所以可以跳到任何一刻 */
export class SurgeScene implements Scene {
  private t = 0;
  cars: Car[] = [];
  turning: Turning[] = [];
  stored: Stored[] = [];
  private all: { trip: Trip; car: Car; /** 在袋狀軌掉頭後，幾點開出 */ next: number | null; /** 平常的車接著開哪一班 */ then?: { leave: number; into: Service }; /** 從機廠開出 */ out?: TurnSpot | null }[];
  readonly base: SurgeBase;
  readonly out: Outcome;
  private parking: Parking;
  private xs: Dispatch[];
  constructor(base: SurgeBase, out: Outcome, parking: Parking, xs: Dispatch[], time = 0) {
    this.base = base; this.out = out; this.parking = parking; this.xs = xs;
    const passing = base.plan.hardware.passing;
    const { trains, links, line, plan } = base, spots = trains.map((t) => spotOf(line, plan, t.run.at(-1)!.i, t.dir, t.alt, t.run[0].i));
    /** 端點站的車等到下一班前，後面的車還沒進站，就留在月台上 */
    const stays = trains.map((t, k) => {
      if (links[k].next === null) return false;
      if (spots[k]?.kind !== 'end') return true;
      const at = t.run.at(-1)!;
      return !trains.some((o, j) => j !== k && o.dir === t.dir && o.run.at(-1)!.i === at.i && (base.spread ? o.run.at(-1)!.arr >= at.arr && o.run.at(-1)!.arr - at.arr < links[k].wait : (((o.run.at(-1)!.arr - at.arr) % HOUR) + HOUR) % HOUR < links[k].wait));
    });
    const flow = { full: line.cars ? CROWD.limit * seats(plan.hardware, paramsOf(line)) : fullOf(base), quad: plan.hardware.quad, ...(line.parent && { parent: line.parent }) } as Flow;
    /** 輪流放行時，不通那個方向的車要借對向的正線 */
    const block = base.event.block, sect = block && base.turns ? sectionOf(line, plan, block.i) : null;
    const wrong = (t: Train): { wrong?: [number, number] } => { const c = sect && t.dir === block!.dir ? t.run.find((x, j) => x.i === (t.dir > 0 ? sect.a : sect.z) && j < t.run.length - 1) : undefined; return c && c.dep >= block!.from && c.dep < block!.to ? { wrong: [sect!.a!, sect!.z!] } : {}; };
    const source = new Map(links.map((l, k) => [l.next, k]));
    this.all = out.trips.map((trip) => {
      const { run } = trip.train, end = run.length - 1, k = trip.of ? -1 : trains.indexOf(trip.train), from = source.get(k), kind = from === undefined ? undefined : spots[from]?.kind, fed = !trip.of && from !== undefined && stays[from];
      const aside = run.filter((x, j) => j > 0 && j < end && x.stops && passing.includes(x.i) && x.dep - x.arr > (trip.extra ? base.event.dwell : dwellAt(trip.service, x.i, paramsOf(base.line)))).map((x) => x.i);
      const x = trip.of?.x, tag = x && xs.indexOf(x) + 1, ride = { service: trip.service, dir: trip.dir, run, fast: trip.train.fast, ...(trip.train.outer && { outer: trip.train.outer }), on: [], keep: [], turn: trip.of ? spotOf(line, plan, run[end].i, trip.dir, trip.train.alt, run[0].i) : spots[k], aside, tag, ...wrong(trip.train), into: x && trip.of!.leg < x.legs.length - 1 ? x.legs[1].service : undefined, ...(line.cars && { seat: line.stations.map((_, i) => ratioAt(line, trip.service, i, trip.dir)), cars: line.stations.map((_, i) => carsAt(line, trip.service, i, trip.dir)) }) };
      // 去掉頭的空車在機廠或袋狀軌轉向，同一組車再開出來載客
      const inYard = !!x?.legs[1] && !isEnd(line, x.legs[1].train.run[0].i), turned = inYard && trip.of!.leg === 1, out = !turned && !fed && plan.hardware.depot.includes(run[0].i) ? spotOf(line, plan, run[0].i, -trip.dir as Dir, false, run[end].i) : null, at0 = turned ? spotOf(line, plan, run[0].i, -trip.dir as Dir, x!.legs[0].train.alt, x!.legs[0].train.run[0].i) : null, fast = at0?.kind === 'loop' ? at0 : null, fresh = Number.isInteger(run[0].i); // 從袋狀軌開出的車本來就看得到
      return { trip, then: k >= 0 && stays[k] ? { leave: run[end].arr + links[k].wait, into: base.services[trains[links[k].next!].service] } : undefined, next: inYard && trip.of!.leg === 0 ? x!.turn?.end ?? x!.legs[1].train.run[0].dep : null, out, car: { flow, ride, offset: trip.offset, next: 0, load: 0, from: fast ? { wrong: !fast.cross, loop: true, fresh: false, early: 0 } : { wrong: fed && (kind === 'end' || (kind === 'loop' && !spots[from!]!.cross)), loop: fed && kind === 'loop', fresh: fresh && !fed && !turned && !out, early: fed || turned || out ? 0 : BOARD }, cross: !!ride.turn?.cross } };
    });
    // 在側線結束行程、又沒有班次可接的車，掉頭後開回機廠
    const depots = plan.hardware.depot, every = line.stations.map((_, i) => i), busy = [...trains, ...xs.flatMap((x) => x.legs.map((l) => l.train))];
    if (depots.length) for (const x of [...this.all]) {
      const { ride, offset } = x.car, kind = ride.turn?.kind, end = ride.run.at(-1)!;
      if (x.next !== null || x.then || (kind !== 'siding' && kind !== 'loop')) continue;
      const at = kind === 'siding' ? ride.turn!.section + 0.5 : end.i, depot = depots.find((d) => linked(line, at, d));
      if (depot === undefined || at === depot) continue;
      const dir: Dir = above(line, at, depot) ? 1 : -1, s: Service = { ...EMPTY, from: Math.min(at, depot), to: Math.max(at, depot), skip: every };
      const ready = end.arr + offset + backOf({ ride });
      let train: Train | null = null;
      for (let k = 0; k <= 20 && !train; k++) train = insertTrain(line, plan, s, base.services.length, dir, ready + k * 15, busy, tight(line));
      train ??= insertTrain(line, plan, s, base.services.length, dir, ready, [], tight(line))!;
      busy.push(train);
      x.next = train.run[0].dep - offset;
      const home = { ...x.trip, service: EMPTY, dir, train, offset: 0, loads: line.stations.map(() => 0), on: line.stations.map(() => 0), of: undefined };
      this.all.push({ trip: home, next: null, car: { flow, ride: { service: EMPTY, dir, run: train.run, on: [], keep: [], turn: spotOf(line, plan, depot, dir, false, at), aside: [], empty: true, tag: ride.tag }, offset: 0, next: 0, load: 0, from: { wrong: kind === 'loop' && (dir === ride.dir ? x.car.cross : !x.car.cross), loop: kind === 'loop', fresh: false }, cross: false } });
    }
    this.time = time;
  }
  get time() { return this.t; }
  /** 全部的班次，包含開回機廠的空車；tag 是第幾組預備車 */
  get trips() { return this.all.map(({ trip, car }) => ({ trip, tag: car.ride.tag })); }
  set time(v: number) {
    this.t = v;
    this.cars = []; this.turning = [];
    this.stored = this.base.yards.map((yard) => {
      const mine = this.xs.filter((x) => x.yard === yard.id), next = mine.filter((x) => v <= x.t - BOARD).sort((a, b) => a.t - b.t)[0];
      return { yard, n: (this.parking[yard.id] ?? 0) - mine.filter((x) => v > x.t - BOARD).length, color: next?.legs[0].service.color ?? EXTRA_COLOR, tag: next && this.xs.indexOf(next) + 1 };
    });
    for (const { trip, car, next, then, out } of this.all) {
      const { run } = car.ride, u = v - trip.offset, end = run.at(-1)!.arr;
      if (out && u <= run[0].dep && u > run[0].dep - TURN.out - TURN.board) { this.turning.push(rollOut(car.ride, out, run[0].dep + trip.offset)); continue; }
      if (u <= run[0].dep - (car.from.early ?? 0) || u > (next ?? then?.leave ?? end + 200)) continue;
      if (u > end && next !== null) { this.turning.push({ ride: car.ride, at: end + trip.offset, cross: car.cross, leave: next + trip.offset, gone: null, early: null }); continue; }
      if (u > end && then) { this.turning.push({ ride: car.ride, at: end + trip.offset, cross: car.cross, leave: then.leave + trip.offset, gone: null, early: null, into: then.into }); continue; }
      if (u > end) { this.turning.push({ ride: car.ride, at: end + trip.offset, cross: car.cross, leave: null, gone: end + trip.offset + 2 * TURN.wait + TURN.spin, early: null }); continue; }
      let k = 0;
      while (k + 1 < run.length && run[k + 1].arr <= u) k++;
      car.next = k + 1;
      const last = run.slice(0, k + 1).findLast((x) => Number.isInteger(x.i) && x.dep <= u);
      car.load = last ? trip.loads[last.i] : 0;
      this.cars.push(car);
    }
  }
  advance(dt: number) { this.time = Math.min(this.base.event.end, this.t + dt); }
  waiting(dir: Dir, i: number) { const w = this.out.waiting(dir, i, this.t); return w.all - w.stuck; }
  stuck(dir: Dir, i: number) { return this.out.waiting(dir, i, this.t).stuck; }
}

/** 畫面需要的最少資訊 */
export type Stage = Pick<Live, 'time' | 'cars' | 'turning'>;
