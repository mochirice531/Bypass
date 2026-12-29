import type { LineDef, LineId } from '../data/line.ts';
import type { JointEvent } from '../data/joint.ts';
import { idle } from './brief.ts';
import { evaluatePeriod, eventLine, eventPeriod, eventPlan, planAt } from './day.ts';
import { evaluate } from './evaluate.ts';
import { judge } from './goals.ts';
import { paramsOf } from './params.ts';
import { above, ahead, hops, isFork, leavesOf, stopsAt } from './route.ts';
import {
  arriveAt, BOARD, callOf, crowdest, fit, fullOf, gone, jam, most, nudge, openAt, orderOf, park, places, prepare, reapply, remaining, simulate, soonest, usual,
  type Dispatch, type Order, type Outcome, type Parking, type SurgeBase, type Yard,
} from './surge.ts';
import type { Plan, Result } from './types.ts';

/**
 * 城市事件的規則：兩條線的疏運各自計算，只有預備車合在一起。
 * 1. 其他車站也有人潮，所以兩條線平常省下的車合起來，每【幾組抽一組】只能抽一組來分。平常省得越多，這一晚能分的越多。
 * 2. 開始前就分好；分到別條線的車，當成已經停在那條線的機廠。
 * 3. 任何一邊失敗就是失敗；兩邊都載完才算完成，用幾組看合計。
 */

/** 兩條線都達成全部基本目標後才出現 */
export const jointReady = (city: { lines: Partial<Record<LineId, { best: number }>> }, e: Pick<JointEvent, 'lines'>, goals: (id: LineId) => number | undefined) =>
  e.lines.every((id) => { const need = goals(id); return need !== undefined && (city.lines[id]?.best ?? 0) >= need; });

/** 【停放處的範圍】離散場站幾站以內的停放處才列出來 */
const REACH = 6;
/** 一邊準備好的內容。base.reserve 是這一邊分到幾組 */
export interface Side { id: LineId; base: SurgeBase; /** 這條線平常省下幾組 */ saved: number; /** 不派車時的結果，用在預告 */ alone: Outcome }

/** 這條線在事件當時的班表：快車每站都停。這樣會撞線時，照平常的停靠站 */
export const sidePlan = (def: LineDef, e: JointEvent, plan: Plan) => eventPlan(plan, e.sides[def.id]!);
/** 平常的夜間班表能不能開；不能開時回傳原因 */
export function sideHalt(def: LineDef, e: JointEvent, plan: Plan, own: Result): string | null {
  const id = eventPeriod(e.sides[def.id]!), v = judge(def.lineOf(id), def.levelOf(id), planAt(plan, id), own);
  return v.blocked ? v.message : null;
}
/** own 是平常夜間班表的結果，all 是快車每站都停的結果 */
export function sideOf(def: LineDef, e: JointEvent, plan: Plan, own: Result, all: Result): Side {
  const event = e.sides[def.id]!, bad = all.conflicts.length > 0 || all.noTurn.length > 0 || all.fleet > def.level.fleet, used = bad ? own : all;
  const made = prepare(eventLine(def.lineAt(event.hour), event), event, bad ? planAt(plan, eventPeriod(event)) : sidePlan(def, e, plan), used, def.level.fleet);
  const saved = Math.max(0, def.level.fleet - own.fleet);
  /** 停在這裡的車最快幾點到散場站；排不進去是 Infinity */
  const reach = (b: SurgeBase, y: Yard) => { const x = y.busy ? null : soonest(b, { [y.id]: 1 }, [], usual(b, y.id), BOARD); return x ? callOf(b, x).arr : Infinity; };
  // 最快能到的機廠排第一，分到的車才會停在那裡。看時間不看站數：散場站後方的機廠再近，也要先繞去掉頭
  const spare = { ...made, reserve: 0 }, depot = made.yards.filter((y) => y.kind === 'depot').map((y) => ({ y, t: reach(spare, y) })).sort((a, b) => (a.t === b.t ? 0 : a.t - b.t) || hops(made.line, a.y.at, event.place) - hops(made.line, b.y.at, event.place))[0]?.y;
  const base = { ...made, reserve: 0, yards: depot ? [depot, ...made.yards.filter((y) => y !== depot)] : made.yards }, last = Math.max(...event.waves.map((w) => w.to));
  // 太遠，或開到時人都走光的停放處，不列出來
  const yards = base.yards.filter((y) => y === depot || !!event.park[y.id] || (hops(base.line, y.at, event.place) <= REACH && reach(base, y) < last)), final = { ...base, yards };
  return { id: def.id, base: final, saved, alone: simulate(final, []) };
}
/** 一次算完一邊；畫面上改由背景程序分段計算 */
export function makeSide(def: LineDef, e: JointEvent, plan: Plan): Side {
  const id = eventPeriod(e.sides[def.id]!), line = def.lineOf(id), am = evaluatePeriod(def, plan, 'am'), own = id === 'am' ? am : evaluatePeriod(def, plan, id, am);
  return sideOf(def, e, plan, own, evaluate(line, def.levelOf(id), sidePlan(def, e, plan), paramsOf(line)));
}

export type Pair<T> = [T, T];
/** 兩條線合起來能分幾份 */
export const poolOf = (e: JointEvent, s: Pair<Pick<Side, 'saved'>>) => Math.floor((s[0].saved + s[1].saved) / e.per);
/** 每一邊的一組預備車算幾份；只有車能拆能接的事件不同 */
export const costOf = (e: Pick<JointEvent, 'split'>): Pair<number> => e.split?.cost ?? [1, 1];
/** 幾份車的說法：「5 組」，或車能拆能接時的「20 節」 */
export const amount = (e: Pick<JointEvent, 'split'>, n: number) => (e.split ? n * e.split.size : n);
export const wordOf = (e: Pick<JointEvent, 'split'>) => (e.split ? '節' : '組');
/** 第一條線分到 a 組時，剩下的夠另一條線幾組 */
export const shareOf = (e: Pick<JointEvent, 'split'>, pool: number, a: number): Pair<number> => { const [x, y] = costOf(e); return [a, Math.floor((pool - a * x) / y)]; };
/** 兩邊各幾組，合起來算幾份 */
export const unitsOf = (e: Pick<JointEvent, 'split'>, [a, b]: Pair<number>) => { const [x, y] = costOf(e); return a * x + b * y; };
/** 還沒分之前先平分，單數時第一條線多一組。這只是起點，不是建議 */
export const firstSplit = (e: JointEvent, s: Pair<Pick<Side, 'saved'>>): Pair<number> => { const n = poolOf(e, s), [x] = costOf(e); return shareOf(e, n, Math.min(Math.ceil(n / 2 / x), Math.floor(n / x))); };

/** 一邊的安排 */
export interface Part { base: SurgeBase; parking: Parking; xs: Dispatch[]; out: Outcome }
const made = (base: SurgeBase, parking: Parking, xs: Dispatch[]): Part => ({ base, parking, xs, out: simulate(base, xs) });
export const partOf = (s: Pick<Side, 'base'>, n: number): Part => { const base = { ...s.base, reserve: n }; return made(base, park(base), []); };
/** 改分幾組：排好的車盡量留著，新來的車停到預設的位置。lost 是因為車不夠拿掉幾組 */
export function resize(p: Part, n: number): Part & { lost: number } {
  const base = { ...p.base, reserve: n }, want = { ...p.parking }, more = n > p.base.reserve;
  // 拿走的車先從沒有排班的停放處拿
  if (!more) for (const y of base.yards.slice(1)) while ((want[y.id] ?? 0) > 0 && remaining(want, p.xs, y.id) > 0 && Object.values(want).reduce((a, v) => a + v, 0) > n && remaining(want, p.xs, base.yards[0].id) <= 0) want[y.id]--;
  if (more) for (const [id, v] of Object.entries(base.event.park)) want[id] = Math.max(want[id] ?? 0, v);
  const r = reapply(base, p.base, want, p.xs);
  return { ...made(base, r.parking, r.xs), lost: r.lost };
}
/** 重新安排：換上新的停放位置與派車 */
export const remake = (p: Part, parking: Parking, xs: Dispatch[]) => made(p.base, parking, xs);

/** 改動的結果：成功時是新的安排與選取的車，否則說明原因 */
export type Change = { part: Part; sel: number | null; text?: string } | { text: string };
const FULL = '前後的車太密，排不進去。換個時刻試試。';
const kept = (p: Part, parking: Parking, xs: Dispatch[], sel: number | null): Change => {
  const bad = jam(p.base, parking, xs);
  return bad ? { text: `第 ${xs.indexOf(bad) + 1} 組要在那條袋狀軌掉頭，先改那一組。` } : { part: made(p.base, parking, xs), sel };
};
const none = (p: Part) => (p.xs.length < most(p.base) ? '' : p.base.reserve ? '分到的預備車都排好了。拖動標記可以改時刻。' : '這一邊沒有分到預備車。');
/** 散場站是分岔站時，能開往哪幾條支線：終點，以及照哪個系統行駛。不是分岔站就是空的 */
export function bounds(b: SurgeBase): { to: number; as: string }[] {
  const i = b.event.place, on = b.services.filter((s) => places(b.event).every((q) => stopsAt(s, q, b.line)));
  if (!isFork(b.line, i) || !b.event.dirs.includes(1)) return [];
  return leavesOf(b.line).filter((v) => ahead(b.line, i, v, 1)).flatMap((to) => { const s = on.filter((q) => q.to === to).sort((p, q) => p.skip.length - q.skip.length || p.from - q.from)[0]; return s ? [{ to, as: s.id }] : []; });
}
const order = (b: SurgeBase, yard: string, as?: string): Order => { const o = usual(b, yard); return as && o.dir > 0 ? { ...o, as } : o; };
/** 從這個停放處派一組，越快越好。as 是開往哪一條支線 */
export function send(p: Part, yard: string, now: number, as?: string): Change {
  const b = p.base, no = none(p);
  if (no) return { text: no };
  const x = remaining(p.parking, p.xs, yard) > 0 ? soonest(b, p.parking, p.xs, order(b, yard, as), openAt(b.event, now)) : null;
  return x ? kept(p, p.parking, [...p.xs, x], p.xs.length) : { text: FULL };
}
/** 排一組車，盡量在這個時刻到散場站；選能準時到、又最近的停放處 */
export function aim(p: Part, arrival: number, now: number, as?: string): Change {
  const b = p.base, no = none(p), first = openAt(b.event, now);
  if (no) return { text: no };
  let low = Infinity, pick: Dispatch | null = null;
  for (const y of b.yards) {
    if (remaining(p.parking, p.xs, y.id) <= 0) continue;
    const o = order(b, y.id, as), probe = soonest(b, p.parking, p.xs, o, first);
    if (!probe) continue;
    const x = arriveAt(b, p.parking, p.xs, o, arrival, callOf(b, probe).arr - probe.t, first) ?? probe, c = callOf(b, x).arr, score = Math.max(0, Math.abs(c - arrival) - 60) * 100 + (c - x.t);
    if (score < low) { low = score; pick = x; }
  }
  return pick ? kept(p, p.parking, [...p.xs, pick], p.xs.length) : { text: FULL };
}
/** 改一組還沒出發的車 */
function swap(p: Part, k: number, now: number, find: (x: Dispatch, others: Dispatch[], first: number) => Dispatch | null): Change | null {
  const x = p.xs[k];
  if (!x || gone(x, now)) return null;
  const y = find(x, p.xs.filter((_, i) => i !== k), openAt(p.base.event, now));
  return y ? kept(p, p.parking, p.xs.map((z, i) => (i === k ? y : z)), k) : { text: FULL };
}
export const move = (p: Part, k: number, arrival: number, now: number) => swap(p, k, now, (x, others, first) => arriveAt(p.base, p.parking, others, orderOf(x), arrival, callOf(p.base, x).arr - x.t, first));
export const change = (p: Part, k: number, patch: Partial<Order>, now: number) => swap(p, k, now, (x, others, first) => fit(p.base, p.parking, others, { ...orderOf(x), ...patch }, x.t, first, true));
export function step(p: Part, k: number, by: 1 | -1, now: number): Change | null {
  const c = swap(p, k, now, (x, others, first) => nudge(p.base, p.parking, others, x, x.t, by, first));
  return c && 'part' in c && Math.abs(c.part.xs[k].t - p.xs[k].t) > 15 ? { ...c, text: `中間有別的車，第 ${k + 1} 組移到${by > 0 ? '下' : '上'}一個空檔。` } : c;
}
export const cancel = (p: Part, k: number, now: number): Change | null => (p.xs[k] && !gone(p.xs[k], now) ? kept(p, p.parking, p.xs.filter((_, i) => i !== k), null) : null);
export const clear = (p: Part, now: number): Change => kept(p, p.parking, p.xs.filter((x) => gone(x, now)), null);
/** 開始前，在機廠與其他停放處之間移一列車 */
export function store(p: Part, id: string, by: 1 | -1): Change | null {
  const [depot] = p.base.yards, y = p.base.yards.find((q) => q.id === id);
  if (!y || y === depot || y.busy) return null;
  const [from, to] = by > 0 ? [depot, y] : [y, depot];
  if (remaining(p.parking, p.xs, from.id) <= 0 || (p.parking[to.id] ?? 0) >= to.cap) return null;
  return kept(p, { ...p.parking, [from.id]: p.parking[from.id] - 1, [to.id]: (p.parking[to.id] ?? 0) + 1 }, p.xs, null);
}

/** 兩邊合起來的結果 */
export interface JointOutcome { /** 先失敗的那一邊；都成功是 null */ fail: 0 | 1 | null; /** 什麼時候結束 */ end: number; /** 合計用了幾組 */ used: number; grade: 0 | 1 | 2 | 3 }
export function jointOutcome(e: JointEvent, p: Pair<Pick<Part, 'base' | 'out'>>): JointOutcome {
  const [a, b] = p.map((v) => v.out.fail?.t ?? Infinity), fail = a === Infinity && b === Infinity ? null : a <= b ? 0 : 1, used = unitsOf(e, [p[0].out.used, p[1].out.used]);
  if (fail !== null) return { fail, end: Math.min(a, b), used, grade: 0 };
  return { fail, end: Math.min(p[0].base.event.end, Math.max(...p.map((v) => v.out.clear!)) + 60), used, grade: used <= e.best ? 3 : used <= e.good ? 2 : 1 };
}
/** 照目前的安排，月台什麼時候開始超過上限而且撐不過去；不會失敗是 null */
export const breaksAt = (p: Pick<Part, 'base' | 'out'>) => (p.out.fail?.kind === 'platform' ? p.out.fail.t - p.base.event.grace : null);
/** 兩邊都沒有事要做時才快轉 */
export const bothIdle = (p: Pair<Part>, t: number) => p.every((v) => idle(v.base, v.parking, v.xs, v.out, t));

/** 在分岔站等車的人，各要去哪一條支線。不是分岔站就是空的 */
export const branches = (b: SurgeBase, o: Pick<Outcome, 'split'>, t: number) => { const w = o.split(b.event.place, t); return bounds(b).map((v) => ({ ...v, /** 平常每小時幾班開往這條支線 */ freq: b.trains.filter((x) => x.dir > 0 && x.run.at(-1)!.i === v.to && x.run.some((c) => c.i === b.event.place && c.stops)).length, people: w.find((q) => q.kid === v.to || above(b.line, q.kid, v.to))?.people ?? 0 })); };
/** 平常的車每小時幾班停散場站，照這件疏運的方向 */
export const regular = (b: SurgeBase) => b.trains.filter((t) => b.event.dirs.includes(t.dir) && t.run.some((c) => c.i === b.event.place && c.stops)).length;
/** 不派車時，最擠的月台會超過上限幾分鐘。用來比較哪一邊比較急 */
export function overtime({ base: b, alone }: Pick<Side, 'base' | 'alone'>) { let n = 0; for (let t = 0; t <= b.event.end; t += 30) if (crowdest(b, alone, t).v > b.event.limit) n++; return Math.round(n / 2); }
/** 每班平常的車最多載幾人、一小時共幾人 */
export const carries = (b: SurgeBase) => regular(b) * fullOf(b);

/** 【先到幾分鐘】找參考解時，試著在月台快滿之前這幾分鐘到站 */
const LEAD = [1, 2.5, 4, 6, 9];
/**
 * 分岔站的參考解：每次補一組，兩條支線都試，留下最有用的一組，直到過關。
 * suggest 只會開往同一條支線。這裡每試一次就交出控制權，畫面才不會停住。
 */
export function* rescue(b: SurgeBase): Generator<void, { parking: Parking; xs: Dispatch[] }> {
  const ways = [...bounds(b).map((v) => v.as), undefined].slice(0, Math.max(1, bounds(b).length));
  let p = partOf({ base: b }, b.reserve);
  while (p.out.fail && p.xs.length < most(b)) {
    const f = p.out.fail, at = f.kind === 'platform' ? f.t - b.event.grace : b.event.end - 8 * 60;
    let low = Infinity, best: Part | null = null;
    for (const as of ways) for (const lead of LEAD) {
      const c = aim(p, at - lead * 60, 0, as);
      yield;
      if (!('part' in c)) continue;
      const o = c.part.out, score = (o.fail ? 1e9 - (o.fail.t - f.t) * 1e3 : 0) + o.excess;
      if (score < low) { low = score; best = c.part; }
    }
    if (!best) break;
    p = best;
  }
  return { parking: p.parking, xs: p.xs };
}

/** 參考解行不行得通：null 是可以，'short' 是車不夠兩邊都救，0 或 1 是那一邊給再多車也救不了 */
export const lacking = (e: JointEvent, s: Pair<Side>, refs: Pair<{ xs: Dispatch[] }>): 'short' | 0 | 1 | null => { const k = refs.findIndex((r, i) => simulate(s[i].base, r.xs).fail); return k >= 0 ? (k as 0 | 1) : unitsOf(e, [refs[0].xs.length, refs[1].xs.length]) > poolOf(e, s) ? 'short' : null; };
/** 兩邊各自的參考解合起來；車不夠兩邊都救時回傳 null */
export function combine(e: JointEvent, s: Pair<Side>, refs: Pair<{ parking: Parking; xs: Dispatch[] }>): { split: Pair<number>; parts: Pair<Part> } | null {
  const pool = poolOf(e, s), need = refs.map((r) => r.xs.length) as Pair<number>;
  if (lacking(e, s, refs) !== null) return null;
  // 多的車分給第二條線，不影響結果
  const split = shareOf(e, pool, need[0]);
  const parts = s.map((v, k) => { const base = { ...v.base, reserve: split[k] }, count = refs[k].xs.reduce<Parking>((a, x) => ({ ...a, [x.yard]: (a[x.yard] ?? 0) + 1 }), {}), [depot] = base.yards; count[depot.id] = (count[depot.id] ?? 0) + split[k] - need[k]; return made(base, count, refs[k].xs); }) as Pair<Part>;
  return { split, parts };
}
