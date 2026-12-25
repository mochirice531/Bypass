import type { Level, LineDef, LineId } from '../data/line.ts';
import { PAIRS as CKS } from '../data/flow/cks.ts';
import { JUNCTIONS, sideOfLine, type Junction } from '../data/junctions.ts';
import { LINES } from '../data/lines/index.ts';
import { DAY, periodAt, periodOf, type PeriodId } from '../data/periods.ts';
import { assignLinked, crossTimes, type CrossResult, type Side } from './assign.ts';
import { differs, evaluateHour, evaluatePeriod, planAt, slotKey, type Slot } from './day.ts';
import { stopsOf } from './edit.ts';
import { atStations, getOD, inspect, orderOf, restore, sorted, tally } from './evaluate.ts';
import type { DayVerdict } from './goals.ts';
import { enters, leaves } from './hardware.ts';
import { HOUR, paramsOf, seats, type Params } from './params.ts';
import { buildTrains, checkTrains, type Pin } from './schedule.ts';
import { perHour } from './timetable.ts';
import type { Dir, Line, Plan, Result, Service, Train } from './types.ts';

/** 直通車在班表裡的代號。兩條線各有一半，代號相同 */
export const THRU = 'thru';
/** 玩家設定的直通車。索引 0、1 依 Junction.lines */
export interface Through {
  name: string; color: string; pattern?: 'stripe' | 'dot';
  /** 在各線開到哪一站 */ ends: [number, number];
  /** 在各線通過哪些站 */ skips: [number[], number[]];
  /** 早尖峰每小時幾班 */ rate: number;
  /** 其他時段每小時幾班；沒有寫就沿用早尖峰，0 是停開 */ times?: Partial<Record<Exclude<PeriodId, 'am'>, number>>;
}
/** 跟著計算工作一起送出：另一條線自己的班表（不含直通車）與直通車 */
export interface LinkJob { junction: string; other: Plan; through: Through }
/** 直通車的成效，每小時人數 */
export interface LinkStat {
  /** 聯合要求的旅客平均幾分到 */ min: number;
  /** 坐直通車、不必在這站換車的人 */ direct: number;
  /** 路線適合直通，但仍然在這站換車的人 */ change: number;
}
/** result 是要求計算的那條線，twin 是另一條線 */
export interface Linked { result: Result; twin: Result; stat: LinkStat }

export const newThrough = (j: Junction): Through => ({ name: j.service.name, color: j.service.color, ...(j.service.pattern && { pattern: j.service.pattern }), ends: [...j.ends], skips: [[], []], rate: j.service.rate });
/** 直通車在一條線上的一半 */
export const halfOf = (j: Junction, side: 0 | 1, t: Through): Service => ({ id: THRU, name: t.name, color: t.color, ...(t.pattern && { pattern: t.pattern }), from: j.at[side], to: t.ends[side], skip: t.skips[side], departs: perHour(t.rate), auto: true, link: true });
/** 這條線自己的班表加上直通車。through 是 null 時原封不動傳回同一個物件 */
export function withThrough(j: Junction, side: 0 | 1, own: Plan, t: Through | null): Plan {
  if (!t) return own;
  const times = { ...own.times };
  for (const [id, n] of Object.entries(t.times ?? {}) as [Exclude<PeriodId, 'am'>, number][]) times[id] = { ...times[id], [THRU]: n };
  return { ...own, services: [...own.services, halfOf(j, side, t)], ...(Object.keys(times).length && { times }) };
}
export const linkedKey = (line: LineId, plan: Plan, slot: Slot, { junction, other, through: { name: _, color: __, pattern: ___, ...t } }: LinkJob) =>
  [junction, line, slotKey(plan, slot), slotKey(other, slot), JSON.stringify(t)].join('|');

type Two<T> = [T, T];
const SIDES = [0, 1] as const;
const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR;
/** 【最長等待】為了錯開別的車，直通車在跨線的站最多多停幾秒 */
export const WAIT = 120;
/** 【旅客反覆調整幾輪】 */
const ROUNDS = 16;
/** 【排不開時試幾種相對時刻】兩個方向的直通車錯開多少，試一圈 */
const SHIFTS = 12;

/** 一班直通車：side 是先跑哪條線；arrive 是在那條線的第幾班（trains 的索引），leave 是在另一條線的第幾班，wait 是在跨線的站停幾秒 */
export interface Pair { side: 0 | 1; arrive: number; leave: number; wait: number }
/** 兩條線的列車一班對一班。trains 依 Junction.lines 的順序 */
export const pairTrains = (trains: Two<Train[]>): Pair[] => SIDES.flatMap((side) => trains[side].flatMap((t, arrive): Pair[] => {
  if (!leaves(t)) return [];
  const { arr, dep } = t.run.at(-1)!, leave = trains[1 - side].findIndex((o) => enters(o) && mod(o.run[0].dep - dep) === 0);
  return leave < 0 ? [] : [{ side, arrive, leave, wait: dep - arr }];
}));

/** 各處跨線的旅客。to0 是從第二條線往第一條線，to1 相反；都不含跨線的站本身 */
const FLOW: Record<string, { hour: number; to0: number[][]; to1: number[][] }[]> = { cks: CKS };
/** 往第 side 條線的旅客，[另一條線的站][這條線的站]，原始人數 */
function pairsTo(j: Junction, side: 0 | 1, hour: number): number[][] {
  const h = hour < DAY.from || hour >= DAY.to ? DAY.to - 1 : hour, f = FLOW[j.id].find((x) => x.hour === h)!, raw = side ? f.to1 : f.to0, far = 1 - side, count = (s: number) => LINES[j.lines[s]]!.base.stations.length;
  return Array.from({ length: count(far) }, (_, o) => Array.from({ length: count(side) }, (_, q) => raw[o - j.at[far] - 1]?.[q - j.at[side] - 1] ?? 0));
}

/** 這一格的兩條線，依 Junction.lines 的順序 */
interface World { j: Junction; id: PeriodId; hour: number; lines: Two<Line>; levels: Two<Level>; k: Two<number>; to: Two<number[][]> }
function world(j: Junction, slot: Slot): World {
  const hour = typeof slot === 'string' ? periodOf(slot).hour : slot, { id } = periodAt(hour), defs = j.lines.map((l) => LINES[l]!) as Two<LineDef>, each = <T,>(f: (d: LineDef) => T) => defs.map(f) as Two<T>;
  return { j, id, hour, lines: each((d) => d.lineAt(hour)), levels: each((d) => d.levelOf(id)), k: each((d) => d.scale?.[id] ?? 1), to: [pairsTo(j, 0, hour), pairsTo(j, 1, hour)] };
}
const paramsFor = (w: World, plans: Two<Plan>) => SIDES.map((s) => { const q = paramsOf(w.lines[s]); return { ...q, capacity: seats(plans[s].hardware, q) }; }) as Two<Params>;
const statOf = ({ ask }: Junction, to: Two<CrossResult>): LinkStat => {
  let sum = 0, all = 0;
  for (const o of ask.from) for (const q of ask.to) { const v = to[0].people[o][q]; sum += v * to[0].time[o][q]; all += v; }
  return { min: all ? sum / all / 60 : 0, direct: to[0].direct + to[1].direct, change: to[0].change + to[1].change };
};

/** 停車秒數改變後重排時，排法從上次成功的那一種試起，沒有變的路線直接沿用 */
interface Memo { made: Map<string, Train[]>; way: number; /** 上次剩幾處撞線 */ bad: number }
/**
 * 對時：直通車在兩條線上是同一列車，所以時刻要接得上。依序試下面幾種排法，取兩條線撞線總和最少的；沒有撞線就不再試。
 * 1. 先排一條線，另一條線的直通車照它的時刻走，本線的車再配合；先排哪一條線都試。
 * 2. 同上，但直通車在另一條線照平常的順序找空隙，可以在跨線的站多停一下。
 * 3. 兩條線都先固定直通車，兩個方向錯開的時間換一輪。
 * 全部先粗排一次，再把最好的四種仔細排過。
 */
function timetable(w: World, plans: Two<Plan>, ps: Two<Params>, memo: Memo, rough: boolean): Two<Train[]> {
  const thru = plans.map((p) => p.services.findIndex((s) => s.link)), stay = SIDES.map((s) => plans[s].services[thru[s]].dwell![w.j.at[s]]), keys = plans.map((p) => JSON.stringify(p.services.map((s) => s.dwell)));
  const make = (s: 0 | 1, pin?: Pin) => { const key = `${s}${keys[s]}${JSON.stringify(pin)}`, old = memo.made.get(key); if (old) return old; const l = buildTrains(w.lines[s], plans[s], ps[s], [], pin); memo.made.set(key, l); return l; };
  let best: { trains: Two<Train[]>; bad: number } | null = null;
  /** 把兩條線接起來：到站的車停到另一條線開出的時刻。第幾班對第幾班，兩邊的順序相同。接不上時不算數 */
  const consider = (made: Two<Train[]>, way: number): number => {
    const trains = made.map((l) => [...l]) as Two<Train[]>;
    for (const s of SIDES) {
      const next = made[1 - s].filter(enters), mine = trains[s].flatMap((t, k) => (leaves(t) ? [k] : []));
      for (const [n, k] of mine.entries()) {
        const { run } = trains[s][k], end = run.at(-1)!, wait = mod(next[n].run[0].dep - end.arr);
        if (wait < stay[s] || wait > stay[s] + WAIT) return Infinity;
        trains[s][k] = { ...trains[s][k], run: [...run.slice(0, -1), { ...end, dep: end.arr + wait }] };
      }
    }
    const bad = SIDES.reduce<number>((a, s) => a + checkTrains(w.lines[s], plans[s], trains[s], ps[s]).length, 0);
    if (!best || bad < best.bad) { best = { trains, bad }; memo.way = way; }
    return bad;
  };
  const times = plans[0].services[thru[0]].departs[0], h = HOUR / times.length;
  const go = (way: number, quick?: true): number => {
    const more = quick && { quick };
    if (way < 4) {
      const s = (way % 2) as 0 | 1, o = (1 - s) as 0 | 1, own = make(s), other = make(o, { leave: own.filter(leaves).map((t) => t.run.at(-1)!.dep), come: own.filter(enters).map((t) => t.run[0].dep - stay[o]), slack: WAIT, first: way < 2, ...more });
      return consider(s ? [other, own] : [own, other], way);
    }
    // 開進第一條線的時刻固定，開進第二條線的時刻晚幾份
    const into = [times, times.map((t) => t + Math.round(((way - 4) * h) / SHIFTS))];
    return consider(SIDES.map((s) => make(s, { leave: into[s], come: into[1 - s].map((t) => t - stay[s]), slack: 0, first: true, ...more })) as Two<Train[]>, way);
  };
  // 只是要估停車秒數時，粗排一次就好
  const now = go(memo.way, rough || undefined);
  // 上一輪試過各種排法仍剩很多處，是班表本身排不開，停車秒數改變後不必再試一次
  if (now <= memo.bad || (rough && now < Infinity) || memo.bad > 20) return best!.trains;
  const tried: { way: number; bad: number }[] = [];
  for (let way = 0; way < 4 + SHIFTS; way++) { const bad = go(way, true); if (!bad) { memo.bad = 0; return best!.trains; } tried.push({ way, bad }); }
  tried.sort((x, y) => x.bad - y.bad);
  // 剩很多處時，通常是玩家的班表本身排不開，不必細找
  for (const { way } of tried.slice(0, tried[0].bad > 4 ? 1 : 4)) if (!go(way)) break;
  memo.bad = best!.bad;
  return best!.trains;
}

/** 兩條線的旅客一起分配，整理成兩份結果。直通車在跨線的站停幾秒才夠上下車，記在到達的那條線 */
function serve(w: World, plans: Two<Plan>, trains: Two<Train[]>, ps: Two<Params>, /** 只抽少數旅客 */ rough = false): (iters?: number) => { parts: Two<ReturnType<typeof tally>>; stat: LinkStat } {
  const { j, lines, levels } = w, ods = SIDES.map((s) => getOD(lines[s], ps[s])), calls = trains.map(atStations), pairs = pairTrains(trains);
  const side = (s: 0 | 1): Side => ({ line: lines[s], od: ods[s], plan: plans[s], trains: calls[s], p: ps[s], at: j.at[s], k: w.k[s] });
  /** go[s]：往第 s 條線的旅客，從另一條線過來 */
  const ready = SIDES.map((s) => { const o = (1 - s) as 0 | 1; return assignLinked(side(o), side(s), w.to[s], pairs.filter((x) => x.side === o), rough); });
  return (iters) => {
    const go = ready.map((f) => f(iters));
    const parts = SIDES.map((s) => {
      const inn = go[1 - s], out = go[s], up = lines[s].peakDir > 0, r = tally(lines[s], levels[s], plans[s], trains[s], ps[s], ods[s], up ? [out.b, inn.a] : [inn.a, out.b]), nth = { 1: 0, [-1]: 0 } as Record<1 | -1, number>, k = plans[s].services.findIndex((x) => x.link), i = j.at[s];
      // 到站下車的，加上在這裡上車、要坐進另一條線的
      const people = inn.a.exchange[k][i] + inn.b.exchange[plans[1 - s].services.findIndex((x) => x.link)][j.at[1 - s]];
      return { ...r, riders: r.riders.map((v, n) => { const t = trains[s][n], m = nth[t.dir]++; return t.link ? { ...v, stay: (t.dir < 0 ? inn.stay[0] : out.stay[1])[m] } : v; }), need: r.need.map((row, n) => (n === k ? row.map((v, q) => (q === i ? Math.ceil(ps[s].doorBase + people / ps[s].doorRate) : v)) : row)) };
    }) as Two<ReturnType<typeof tally>>;
    return { parts, stat: statOf(j, [go[0].cross, go[1].cross]) };
  };
}

const LAST = 12; // 【停車秒數最多延長幾輪】粗估最多用掉 4 輪；太少會把自動決定的停車時間誤判成不夠
/** 兩條線一起算。停車秒數不夠就延長再算一次，和 evaluate 相同。from 是沿用的停車秒數，same 是沿用的列車：停車秒數夠用就照同一份時刻行駛 */
function solve(w: World, own: Two<Plan>, from?: Two<Result['dwell'] | undefined>, same?: Two<Train[]>): Both {
  const ps = paramsFor(w, own), orders = own.map(orderOf), plans = SIDES.map((s) => sorted(own[s], orders[s]));
  const dwell = SIDES.map((s) => plans[s].services.map((v, k) => Object.fromEntries(stopsOf(v, w.lines[s]).map((i) => [i, v.dwell?.[i] ?? from?.[s]?.[orders[s][k]]?.[i] ?? ps[s].dwell])) as Record<number, number>));
  const memo: Memo = { made: new Map(), way: 0, bad: 0 };
  /** 先粗略估停車秒數，估到夠用再仔細排、仔細算 */
  let rough = !from;
  for (let round = 0; ; round++) {
    const timed = SIDES.map((s) => ({ ...plans[s], services: plans[s].services.map((v, k) => ({ ...v, dwell: dwell[s][k] })) })) as Two<Plan>;
    const trains = same && !round ? (same.map((l, s) => l.map((t) => ({ ...t, service: orders[s].indexOf(t.service) }))) as Two<Train[]>) : timetable(w, timed, ps, memo, rough), assign = serve(w, timed, trains, ps, rough);
    let short = false, { parts, stat } = assign(8);
    const widen = () => { for (const s of SIDES) parts[s].need.forEach((row, k) => row.forEach((need, i) => {
      if (need === null || need <= dwell[s][k][i] || plans[s].services[k].dwell?.[i] !== undefined) return;
      dwell[s][k][i] = Math.ceil((need + (rough ? 2 : 1)) / 5) * 5; // 粗算時多留 1 秒，之後少重排幾次
      short = true;
    })); };
    // 先粗算，停車秒數夠了才仔細算
    widen();
    if (rough) { rough = short && round < 3; continue; }
    if (!short || round === LAST) { ({ parts, stat } = assign(ROUNDS)); if (round < LAST) widen(); }
    if (!short || round === LAST) return { r: SIDES.map((s) => restore(orders[s], { ...inspect(w.lines[s], timed[s], trains[s], ps[s]), ...parts[s] })) as Two<Result>, stat };
  }
}
interface Both { r: Two<Result>; stat: LinkStat }

/** 同一批列車換成另一小時的旅客 */
function reloadLinked(w: World, own: Two<Plan>, base: Two<Result>): Both {
  const ps = SIDES.map((s) => ({ ...paramsOf(w.lines[s]), capacity: base[s].capacity })) as Two<Params>;
  const run = serve(w, own.map((p, s) => ({ ...p, services: p.services.map((v, k) => ({ ...v, dwell: base[s].dwell[k] })) })) as Two<Plan>, SIDES.map((s) => base[s].trains) as Two<Train[]>, ps), { parts, stat } = run(8);
  return { r: SIDES.map((s) => ({ ...base[s], ...parts[s] })) as Two<Result>, stat };
}

/** 沒有直通車時，同樣定義的 min 與 change（direct 是 0），用來比較蓋之前。plans 與 results 依 Junction.lines 的順序，plans 是兩條線自己的班表 */
export function apartStat(j: Junction, slot: Slot, plans: Two<Plan>, results: Two<Result>): LinkStat {
  const w = world(j, slot), now = plans.map((p) => planAt(p, w.id)) as Two<Plan>, calls = SIDES.map((s) => atStations(results[s].trains));
  const side = (s: 0 | 1): Side => ({ line: w.lines[s], od: getOD(w.lines[s], paramsOf(w.lines[s])), plan: now[s], trains: calls[s], p: { ...paramsOf(w.lines[s]), capacity: results[s].capacity }, at: j.at[s], k: w.k[s] });
  /** 各班車離開各站時的人數 */
  const load = (s: 0 | 1, dir: Dir) => calls[s].flatMap((t, k) => { if (t.dir !== dir) return []; let v = 0; const l = w.lines[s].stations.map(() => 0); for (const x of t.run) l[x.i] = v += results[s].riders[k].on[x.i] - results[s].riders[k].off[x.i]; return [l]; });
  return statOf(j, SIDES.map((s) => { const o = (1 - s) as 0 | 1; return crossTimes(side(o), side(s), w.to[s], [load(o, -1), load(s, 1)]); }) as Two<CrossResult>);
}

/** 直通車停開的時段，要用兩條線自己的早尖峰接著算；留著最近幾份 */
const mornings = new Map<string, Result>();
function morning(def: LineDef, own: Plan) {
  const key = def.id + slotKey(own, 'am'), old = mornings.get(key);
  if (old) return old;
  const r = evaluatePeriod(def, own, 'am');
  mornings.set(key, r);
  if (mornings.size > 4) mornings.delete(mornings.keys().next().value!);
  return r;
}

/** 兩條線一起算一格。base：時段用早尖峰的結果，其他小時用所屬時段的結果；沒有給就自己先算 */
export function evaluateLinked(line: LineId, own: Plan, slot: Slot, job: LinkJob, base?: Linked): Linked {
  const j = JUNCTIONS.find((x) => x.id === job.junction)!, side = sideOfLine(j, line), turn = <T,>([a, b]: Two<T>): Two<T> => (side ? [b, a] : [a, b]);
  const w = world(j, slot), defs = j.lines.map((l) => LINES[l]!) as Two<LineDef>, plain = turn([own, job.other]), full = SIDES.map((s) => withThrough(j, s, plain[s], job.through)) as Two<Plan>, now = full.map((p) => planAt(p, w.id)) as Two<Plan>;
  const wrap = ({ r, stat }: Both): Linked => { const [result, twin] = turn(r); return { result, twin, stat }; };
  if (typeof slot === 'number') base ??= evaluateLinked(line, own, w.id, job);
  const known = base && turn([base.result, base.twin]);
  // 停開：照兩條線自己的班表算，結果和沒有直通車相同
  if (!now[0].services.some((s) => s.link && s.departs[0].length)) {
    const r = SIDES.map((s) => (typeof slot === 'number' ? evaluateHour(defs[s], plain[s], slot, known![s]) : evaluatePeriod(defs[s], plain[s], slot, slot === 'am' ? undefined : morning(defs[s], plain[s])))) as Two<Result>;
    return wrap({ r, stat: apartStat(j, slot, plain, r) });
  }
  if (typeof slot === 'number') return wrap(reloadLinked(w, now, known!));
  if (slot === 'am') return wrap(solve(w, now));
  const am = known ?? turn((({ result, twin }) => [result, twin] as Two<Result>)(evaluateLinked(line, own, 'am', job)));
  const dwell = SIDES.map((s) => now[s].services.map((v) => am[s].dwell[full[s].services.findIndex((x) => x.id === v.id)])) as Two<Result['dwell']>;
  if (!full.some((p) => differs(p, slot))) return wrap(solve(w, now, dwell, am.map((r) => r.trains) as Two<Train[]>));
  // 班距和早尖峰不同，時刻要重排。排不開時再沿用早尖峰的停車秒數試一次
  const bad = ({ r }: Both) => r[0].conflicts.length + r[1].conflicts.length, a = solve(w, now), b = bad(a) ? solve(w, now, dwell) : a;
  return wrap(bad(b) < bad(a) ? b : a);
}

/** 聯合要求：早尖峰時兩條線各做到指定的級數，而且指定的旅客夠快。v 依 Junction.lines 的順序，stat 是早尖峰的。late：兩條線都行，只差時間 */
export function judgeLink(j: Junction, v: [DayVerdict, DayVerdict], stat: LinkStat): { ok: boolean; message: string; /** 要調整哪一條線、怎麼調整 */ fix?: { side: 0 | 1; text: string } } {
  for (const s of SIDES) {
    const def = LINES[j.lines[s]]!;
    if (v[s].blocked || v[s].achieved < j.ask.grade[s]) return { ok: false, message: `${def.base.name}：${v[s].message}`, fix: { side: s, text: v[s].blocked ? `少開幾班直通車，或調整${def.base.name}自己的班表。` : `調整${def.base.name}自己的班次。` } };
  }
  const min = Math.round(stat.min * 10) / 10;
  // 主要的停站時間在第二條線：少停第一條線的站幾乎不會變快
  const fix = { side: 1 as const, text: `讓直通車在${LINES[j.lines[1]]!.base.name}少停幾站。` };
  if (!min) return { ok: false, fix, message: `${j.ask.label}還沒有人搭得到。` };
  return min <= j.ask.min ? { ok: true, message: `${j.ask.label}平均 ${min.toFixed(1)} 分，要求達成。` } : { ok: false, fix, message: `${j.ask.label}平均要 ${min.toFixed(1)} 分，目標是 ${j.ask.min} 分。` };
}
