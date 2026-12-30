import type { Line, Plan, Result, Service, Train } from './types.ts';
import { CROWD } from './live.ts';
import { HOUR, paramsOf } from './params.ts';
import { insertTrain } from './schedule.ts';

/**
 * 樂園打烊：人從支線上的車站湧出來，要到環上去。預備車可以直接開進環，也可以只開到分岔站就回來。
 * 一般路線的疏運（surge.ts）假設線有兩頭，算不了繞圈的車，所以環另外寫一份。只看兩個月台：樂園站與分岔站。
 * 沒有隨機，同樣的派車一定得到同樣的結果。
 */
export interface RingEvent {
  id: string; name: string; story: string; tip: string; hour: number;
  /** 人從哪一站出來、在哪一站進環、預備車停在哪一站 */ from: number; fork: number; yard: number;
  waves: { people: number; from: number; peak: number; to: number }[];
  /** 【往大阪那一側的比例】其餘的人到分岔站都要換車 */ north: number;
  end: number; /** 【兩個月台的人數上限】 */ limit: number; hub: number; /** 【超過上限後，樂園站與分岔站各能撐幾秒】 */ grace: number; hubGrace: number;
  /** 【最多幾列預備車】 */ trains: number; /** 【平常的旅客是傍晚尖峰的幾倍】 */ background: number;
  /** 【預備車跟前後的車最少隔幾秒】 */ near: number; /** 【在分岔站，一班車停下來最多擠得上幾人】 */ rush: number; /** 【在樂園站停幾秒】 */ dwell: number; /** 【在分岔站中間的月台掉頭幾秒】 */ turn: number;
  /** 出動幾列以內是 3 顆星、2 顆星 */ best: number; good: number;
}
/** in：直接開進環；back：只到分岔站，掉頭回來再載 */
export type Way = 'in' | 'back';
export interface Send { t: number; way: Way }
export interface Sent extends Send { trains: Train[]; /** 幾秒到樂園站、離開、到分岔站 */ call: number; go: number; hub: number; /** 幾秒之後又能再派；不回來是 null */ again: number | null }
export interface RingBase { event: RingEvent; line: Line; plan: Plan; trains: Train[]; /** 各班車在每一站開走後，車上本來就有幾人 */ load: number[][]; services: Record<Way, Service>; /** 有幾列預備車 */ reserve: number }
export interface RingRun {
  fail: { kind: 'platform' | 'late'; i: number; t: number; people: number } | null;
  clear: number | null; used: number; grade: 0 | 1 | 2 | 3;
  /** 每【TICK】秒，樂園站與分岔站各有幾人在等 */ gate: number[]; hub: number[]; worst: { gate: number; hub: number };
  /** 每次派車載走幾人 */ carried: number[];
  /** 每班車載到的散場人潮：[離開樂園站, 離開分岔站] 時各幾人。平常的車是「第幾班:第幾個小時」，預備車是「s第幾次」 */ aboard: Record<string, [number, number]>;
}
const TICK = 5, SNAP = 15, REST = 40; // 【每幾秒看一次】【找空檔時每次往後幾秒】【剩幾人以下算載完】
const COLOR = '#0070BD';

export function prepareRing(line: Line, event: RingEvent, plan: Plan, r: Result, fleet: number): RingBase {
  const load = r.trains.map((t, k) => { const out: number[] = []; let v = 0; for (const c of t.run) if (Number.isInteger(c.i)) { v = Math.max(0, v - (r.riders[k].off[c.i] ?? 0)) + (r.riders[k].on[c.i] ?? 0); out[c.i] = v * event.background; } return out; });
  const service = (id: string, name: string, from: number): Service => ({ id, name, color: COLOR, from, to: event.yard, skip: [], departs: [[], []], auto: false, dwell: { [event.from]: event.dwell } });
  return { event, line, plan, trains: r.trains, load, reserve: Math.max(0, Math.min(event.trains, fleet - r.fleet)), services: { in: service('gate-in', '預備車（進環）', 0), back: service('gate-back', `預備車（到${line.stations[event.fork].name}）`, event.fork) } };
}

const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR;
/** 現在能不能派：回傳還有幾列在等 */
export const idle = (b: RingBase, sent: Sent[], t: number) => b.reserve - sent.filter((s) => s.again === null || s.again > t).length;
/** t 之後最早排得進去的一班。環上沒有空檔時，開進環要等；等到【25】分鐘都沒有就是 null */
export function send(b: RingBase, sent: Sent[], { t, way }: Send): Sent | null {
  const { line, event: e, plan } = b, p = { ...paramsOf(line), headway: e.near, platformClear: Math.min(30, paramsOf(line).platformClear) }, s = b.services[way], all = [...b.trains, ...sent.flatMap((x) => x.trains)], n = plan.services.length;
  if (idle(b, sent, t) <= 0) return null;
  // 分岔站中間的月台：平常在這裡掉頭的車，加上已經派出去的
  const bay = [...b.trains.filter((x) => x.dir < 0 && x.run.at(-1)!.i === e.fork).map((x) => ({ a: mod(x.run.at(-1)!.arr), len: e.turn })), ...sent.filter((x) => x.way === 'back').map((x) => ({ a: mod(x.hub), len: e.turn }))];
  for (let v = Math.ceil(t / SNAP) * SNAP; v <= t + 25 * 60; v += SNAP) {
    const go = insertTrain(line, plan, s, n + (way === 'in' ? 0 : 1), -1, v, all, p);
    if (!go) continue;
    const at = go.run.find((c) => c.i === e.from)!, hub = go.run.find((c) => c.i === e.fork)!, one = { t, way, call: at.arr, go: at.dep, hub: hub.arr };
    if (way === 'in') return { ...one, trains: [go], again: null };
    if (bay.some((u) => mod(hub.arr - u.a) < u.len || mod(u.a - hub.arr) < e.turn)) continue;
    const home = insertTrain(line, plan, { ...s, skip: [e.from] }, n + 1, 1, hub.arr + e.turn, all, p);
    if (home) return { ...one, trains: [go, home], again: home.run.at(-1)!.arr + e.turn };
  }
  return null;
}

/** 到 t 為止走出來幾人：每一波是三角形 */
export const outBy = (e: RingEvent, t: number) => e.waves.reduce((a, { people, from, peak, to }) => a + people * (t <= from ? 0 : t >= to ? 1 : t < peak ? (t - from) ** 2 / ((to - from) * (peak - from)) : 1 - (to - t) ** 2 / ((to - from) * (to - peak))), 0);
export const crowdOf = (e: RingEvent) => e.waves.reduce((a, w) => a + w.people, 0);

/** 照這些派車跑一遍 */
export function runRing(b: RingBase, sent: Sent[]): RingRun {
  const { event: e, line } = b, full = CROWD.limit * paramsOf(line).capacity, last = Math.max(...e.waves.map((w) => w.to)), carried = sent.map(() => 0);
  interface Visit { t: number; k: number; /** 派車的編號，平常的車是 -1 */ x: number; at: 'gate' | 'hub'; dir: 1 | -1; onward: boolean; room: number; /** 平常的車屬於哪一個小時 */ t0: number }
  const visits: Visit[] = [];
  /** 這班車在樂園站載到的 [往大阪, 往另一側] */ const aboard = new Map<string, [number, number]>(), taken: RingRun['aboard'] = {}, nameOf = (v: Visit) => (v.x < 0 ? `${v.k}:${Math.floor(v.t0 / HOUR)}` : `s${v.x}`);
  const look = (t: Train, k: number, x: number, shift: number) => {
    const run = t.run, g = run.findIndex((c) => c.i === e.from && c.stops), h = run.findIndex((c) => c.i === e.fork && c.stops), room = (i: number) => full - (x < 0 ? b.load[k][i] ?? 0 : 0);
    if (t.dir < 0 && g >= 0) visits.push({ t: run[g].dep + shift, k, x, at: 'gate', dir: -1, onward: false, room: room(e.from), t0: shift });
    if (h >= 0 && (t.dir < 0 || (run[h + 1] && run[h + 1].i === e.fork + 1))) visits.push({ t: (h === run.length - 1 ? run[h].arr : run[h].dep) + shift, k, x, at: 'hub', dir: t.dir, onward: h < run.length - 1, room: room(e.fork), t0: shift });
  };
  b.trains.forEach((t, k) => { for (const h of [-1, 0, 1]) look(t, k, -1, h * HOUR); });
  sent.forEach((s, x) => look(s.trains[0], -1, x, 0));
  visits.sort((p, q) => p.t - q.t);
  const gate: number[] = [], hub: number[] = [], wait: [number, number] = [0, 0], over = { gate: 0, hub: 0 }, worst = { gate: 0, hub: 0 };
  let took = 0, n = 0, fail: RingRun['fail'] = null, clear: number | null = null;
  for (let t = 0; t <= e.end; t += TICK) {
    for (; n < visits.length && visits[n].t <= t; n++) {
      const v = visits[n], key = `${v.x}:${v.k}`;
      if (v.t < 0) continue;
      if (v.at === 'gate') {
        const got = Math.min(Math.max(0, outBy(e, v.t) - took), Math.max(0, v.room));
        took += got; if (v.x >= 0) carried[v.x] += got;
        aboard.set(key, [got * e.north, got * (1 - e.north)]); taken[nameOf(v)] = [got, 0];
      } else {
        let [a, c] = v.dir < 0 ? aboard.get(key) ?? [0, 0] : [0, 0];
        aboard.delete(key);
        wait[1] += c; c = 0;
        if (!v.onward) { wait[0] += a; a = 0; continue; }
        const side = v.dir < 0 ? 0 : 1, on = Math.min(wait[side], e.rush, Math.max(0, v.room - a));
        wait[side] -= on; if (v.x >= 0) carried[v.x] += on; (taken[nameOf(v)] ??= [0, 0])[1] = a + on;
      }
    }
    const g = Math.max(0, outBy(e, t) - took), h = wait[0] + wait[1], inside = [...aboard.values()].reduce((a, [x, y]) => a + x + y, 0);
    gate.push(g); hub.push(h); worst.gate = Math.max(worst.gate, g); worst.hub = Math.max(worst.hub, h);
    if (fail) continue;
    over.gate = g > e.limit ? over.gate + TICK : 0; over.hub = h > e.hub ? over.hub + TICK : 0;
    if (over.gate >= e.grace || over.hub >= e.hubGrace) fail = { kind: 'platform', i: over.gate >= e.grace ? e.from : e.fork, t, people: over.gate >= e.grace ? g : h };
    if (clear === null && t >= last && g + h + inside < REST) clear = t;
  }
  if (!fail && clear === null) { const g = gate.at(-1)!, h = hub.at(-1)!; fail = { kind: 'late', i: g > h ? e.from : e.fork, t: e.end, people: g + h }; }
  // 回來再派的同一列只算一次：同時在外面的最多幾列
  const used = Math.max(0, ...sent.map((s) => sent.filter((x) => x.t <= s.t && (x.again === null || x.again > s.t)).length));
  return { fail, clear: fail ? null : clear, used, grade: fail ? 0 : used <= e.best ? 3 : used <= e.good ? 2 : 1, gate, hub, worst, carried, aboard: taken };
}
/** 路線圖上，這班車在第 i 站開走時載了「擠到上不了車」的幾成。hour 是第幾個小時；散場的人往大阪的算到 hub 那一站下車，另一側算坐到天王寺 */
export function fullAt(b: RingBase, run: Pick<RingRun, 'aboard'>, sent: Sent[], k: number, hour: number, i: number, hub: number): number {
  const { event: e, line } = b, more = k - b.trains.length, [x, j] = more < 0 ? [-1, 0] : sent.flatMap((s, n) => s.trains.map((_, m) => [n, m]))[more] ?? [-1, 1], dir = more < 0 ? b.trains[k].dir : j ? 1 : -1;
  const [gate, ring] = run.aboard[more < 0 ? `${k}:${hour}` : j ? '' : `s${x}`] ?? [0, 0], on = dir < 0 ? (i === e.from ? gate : i > hub && i <= e.fork ? ring : 0) : i >= e.fork && i < line.ring![1] ? ring : 0;
  return ((more < 0 ? b.load[k][i] ?? 0 : 0) + on) / (CROWD.limit * paramsOf(line).capacity);
}
export const at = (l: number[], t: number) => l[Math.max(0, Math.min(l.length - 1, Math.floor(t / TICK)))] ?? 0;
/** 依序派車；排不進去的那一次略過 */
export const sendAll = (b: RingBase, l: Send[]) => [...l].sort((p, q) => p.t - q.t).reduce<Sent[]>((a, x) => { const s = send(b, a, x); return s ? [...a, s] : a; }, []);
