import type { Goal, Level } from '../data/line.ts';
import type { Dir, Line, Meet, Plan, Result } from './types.ts';
import { HOUR } from './params.ts';
import { overlong, ratioAt, unitOf } from './cars.ts';
import { poolUse } from './pools.ts';
import { norm } from './timetable.ts';
import { figuresOf, goalMet, ringGap } from './ringGoals.ts';
import { above, ahead, flips, hops, leavesOf, parentOf, stopsAt } from './route.ts';
import { turnSpots } from './hardware.ts';

/** why：班表不成立的原因，畫面依此提供對應的按鈕 */
export type Why = 'stops' | 'turn' | 'conflict' | 'dwell' | 'fleet' | 'local';
export interface Verdict { achieved: number; blocked: Why | null; message: string }

/** 手動指定的停車時間不夠上下車的站，差最多的排前面 */
export function shortDwells(plan: Plan, r: Result) {
  return r.need.flatMap((row, service) => row.flatMap((need, station) => {
    const set = r.dwell[service][station];
    return need !== null && need > set && plan.services[service] ? [{ service, station, set, need }] : [];
  })).sort((a, b) => b.need - b.set - (a.need - a.set));
}

/** 一個轉乘站、一個方向：走到月台後平均等幾分。waits 是每一批人走到的時刻與等到的車 */
export interface MeetWait { m: Meet; dir: Dir; people: number; min: number; waits: { at: number; dep: number }[] }
/** 從別線轉來的人平均等多久。只看得到目的地的車，所以停靠站與起訖站也有影響 */
export function meetWaits(line: Line, r: Pick<Result, 'trains'>): MeetWait[] {
  return (line.meets ?? []).flatMap((m) => ([1, -1] as Dir[]).flatMap((dir) => {
    if (m.out) return outWait(line, r, m, dir);
    const row = line.od![m.i], all = row.reduce((a, b) => a + b, 0), to = row.flatMap((v, q) => (v > 0 && ahead(line, m.i, q, dir) ? [{ q, v }] : [])), here = to.reduce((a, x) => a + x.v, 0);
    if (!here || !all) return [];
    const calls = r.trains.flatMap((t) => { const c = t.dir === dir ? t.run.find((x) => x.i === m.i && x.stops) : undefined; return c ? [{ dep: norm(c.dep), ends: new Set(t.run.filter((x) => x.stops).map((x) => x.i)) }] : []; }).sort((a, b) => a.dep - b.dep);
    const next = (t: number, q?: number) => { const l = q === undefined ? calls : calls.filter((c) => c.ends.has(q)); if (!l.length) return t + HOUR; const x = norm(t), c = l.find((v) => v.dep >= x); return t - x + (c ? c.dep : l[0].dep + HOUR); };
    const at = Array.from({ length: Math.round(HOUR / m.every) }, (_, k) => m.at + k * m.every + m.walk);
    const sum = to.reduce((a, { q, v }) => a + v * at.reduce((b, t) => b + next(t, q) - t, 0), 0);
    return [{ m, dir, people: Math.round((m.people * here) / all), min: sum / here / at.length / 60, waits: at.map((t) => ({ at: t, dep: next(t) })) }];
  }));
}
/** 下車後走過去等別線的車。班次隔得越久，那一班坐的人越多 */
function outWait(line: Line, r: Pick<Result, 'trains'>, m: Meet, dir: Dir): MeetWait[] {
  const from = line.od!.map((row, o) => (ahead(line, o, m.i, dir) ? row[m.i] : 0)), all = line.od!.reduce((a, row) => a + row[m.i], 0), here = from.reduce((a, b) => a + b, 0);
  if (!here || !all) return [];
  const calls = r.trains.flatMap((t) => { const c = t.dir === dir ? t.run.find((x) => x.i === m.i && x.stops) : undefined; return c && t.run[0].i !== m.i ? [{ arr: norm(c.arr), t }] : []; }).sort((a, b) => a.arr - b.arr), got = calls.map(() => 0);
  from.forEach((v, o) => { if (!v) return; const own = calls.flatMap((c, k) => (c.t.run.some((x) => x.i === o && x.stops) ? [k] : [])); own.forEach((k, n) => { got[k] += (v * (own.length > 1 ? norm(calls[k].arr - calls[own[(n + own.length - 1) % own.length]].arr) : HOUR)) / HOUR; }); });
  const waits = calls.map(({ arr }) => { const at = arr + m.walk, w = (((m.at - at) % m.every) + m.every) % m.every; return { at, dep: at + w }; }), sum = got.reduce((a, b) => a + b, 0);
  return [{ m, dir, people: Math.round((m.people * here) / all), min: sum ? waits.reduce((a, w, k) => a + got[k] * (w.dep - w.at), 0) / sum / 60 : HOUR / 60, waits }];
}
/** 全部轉乘旅客平均等幾分 */
export function waitOf(line: Line, r: Pick<Result, 'trains'>): number {
  const l = meetWaits(line, r), all = l.reduce((a, w) => a + w.people, 0);
  return all ? l.reduce((a, w) => a + w.people * w.min, 0) / all : 0;
}
/** 只有以轉乘時間為目標時才算；四捨五入到小數一位，和畫面上相同 */
const waited = (line: Line, level: Level, r: Result) => (level.goals.some((g) => g.wait) ? Math.round(waitOf(line, r) * 10) / 10 : 0);

/** 一級目標裡的一個條件：要求、現在的值、有沒有達成。數值已和畫面一樣四捨五入 */
export interface GoalPart { kind: 'joined' | 'peak' | 'far' | 'wait' | 'reserve'; want: number; now: number; ok: boolean }
/** 把一級目標拆成一個個條件，計分與目標字卡都用這一份。環狀線的目標另外算，見 ringGoals.ts */
export function partsOf(line: Line, level: Level, r: Result, g: Goal): GoalPart[] {
  const peak = Math.round(r.peak?.value ?? 0), far = Math.round(r.farMin * 10) / 10, reserve = level.fleet - r.fleet, out: GoalPart[] = [];
  if (g.joined) out.push({ kind: 'joined', want: 1, now: line.parent ? 1 : 0, ok: !!line.parent });
  out.push({ kind: 'peak', want: g.peak, now: peak, ok: peak <= g.peak });
  if (g.far) out.push({ kind: 'far', want: g.far, now: far, ok: far <= g.far });
  if (g.wait) { const wait = waited(line, level, r); out.push({ kind: 'wait', want: g.wait, now: wait, ok: wait <= g.wait }); }
  if (g.reserve) out.push({ kind: 'reserve', want: g.reserve, now: reserve, ok: reserve >= g.reserve });
  return out;
}

/** 目標依序達成；班表不成立時，這一版不算，已達成的紀錄由畫面保留 */
export function judge(line: Line, level: Level, plan: Plan, r: Result): Verdict {
  const no = (blocked: Why, message: string): Verdict => ({ achieved: 0, blocked, message });
  const name = (i: number) => line.stations[i].name;
  if (!plan.services.length) return no('stops', '還沒有班表。先加開一種車。');
  const empty = line.stations.flatMap((s, i) => (plan.services.some((v) => stopsAt(v, i, line)) ? [] : [s.name]));
  if (empty.length) return no('stops', `${empty.slice(0, 3).join('、')}${empty.length > 3 ? `等 ${empty.length} 站` : ''}沒有車停，請增加停靠。`);
  if (r.up.stranded + r.down.stranded > 0.5) return no('stops', '有些旅客搭不到目的地，請讓不同車種有共同的停靠站。');
  if (r.noTurn.length) {
    const x = r.noTurn[0], s = plan.services[x.service], side = x.station === s.to ? 'to' : 'from';
    // 離現在的終點最近、又能掉頭的站
    const near = [...turnSpots(line, plan.hardware, side), ...(side === 'to' ? leavesOf(line) : [0])].filter((i) => (side === 'to' ? i !== s.from && above(line, s.from, i) : i !== s.to && above(line, i, s.to))).sort((a, b) => hops(line, a, x.station) - hops(line, b, x.station))[0];
    return no('turn', `${s.name}在${name(x.station)}無法掉頭，正線上不能折返。${near === undefined ? '請改用其他端點' : `最近能掉頭的是${name(near)}${plan.hardware.depot.includes(near) ? '（機廠）' : ''}，請改到那裡`}，或增設掉頭設備。`);
  }
  const past = line.flip && plan.services.find((s) => flips(line, s) && !stopsAt(s, line.flip!.at, line));
  if (past) return no('stops', `${past.name}開往${name(past.to)}，要先在${name(line.flip!.at)}掉頭，不能通過那一站。請讓它停${name(line.flip!.at)}。`);
  const long = overlong(line, plan)[0];
  if (long) return no('stops', `${name(long.station)}的月台只停得下 ${long.max} 節，${plan.services[long.service].name}有 ${long.cars} 節。把車改短，或不要停這一站。`);
  // 車不夠時蓋什麼都沒用，所以先於撞線提醒
  if (r.fleet > level.fleet) return no('fleet', `車輛超過上限 ${r.fleet - level.fleet} ${unitOf(line)}，先少開幾班${line.cars ? '、把車改短，' : ''}或縮短行駛區間${r.conflicts.length ? '，再處理撞線' : ''}。`);
  const lack = poolUse(line, plan, r).find((x) => x.used > x.all);
  if (lack) return no('fleet', `${lack.name}只有 ${lack.all} 組，這份班表要 ${lack.used} 組。少開幾班${lack.name}，別種車不能代替。`);
  if (r.conflicts.length) return no('conflict', `還有 ${r.conflicts.length} 處撞線。`);
  const tight = shortDwells(plan, r);
  if (tight.length) {
    const x = tight[0];
    return no('dwell', `${plan.services[x.service].name}在${name(x.station)}停 ${x.set} 秒，來不及上下車，需要 ${x.need} 秒${tight.length > 1 ? `。共 ${tight.length} 站不足` : ''}。`);
  }
  // 和畫面上一樣取到小數一位，才不會寫著 29.0 分卻說超過 29 分
  const local = Math.round(r.localMin * 10) / 10;
  if (local > level.local.max) return no('local', `${level.local.label}平均要 ${local.toFixed(1)} 分，比上限 ${level.local.max} 分多 ${(local - level.local.max).toFixed(1)} 分。`);
  if (line.ring) {
    const f = figuresOf(line, level, r), first = level.goals.findIndex((g) => !goalMet(f, g)), achieved = first < 0 ? level.goals.length : first;
    return { achieved, blocked: null, message: first < 0 ? '全部目標達成。' : ringGap(line, level, plan, r, level.goals[first]) };
  }
  const reserve = level.fleet - r.fleet, first = level.goals.findIndex((g) => partsOf(line, level, r, g).some((p) => !p.ok)), achieved = first < 0 ? level.goals.length : first;
  const next = level.goals[achieved];
  return { achieved, blocked: null, message: next ? gapText(line, level, plan, r, next) : `全部目標達成，留下 ${reserve} ${unitOf(line)}預備車。還能再省嗎？` };
}
/** 離目標 g 還差什麼 */
export function gapText(line: Line, level: Level, plan: Plan, r: Result, g: Goal): string {
  const peak = Math.round(r.peak?.value ?? 0), far = Math.round(r.farMin * 10) / 10, reserve = level.fleet - r.fleet, wait = waited(line, level, r);
  if (g.joined && !line.parent) return '這一段排好了，支線可以接進來了。';
  if (peak > g.peak && r.peak) {
    const s = r.peak.section, u = parentOf(line, s + 1), [a, b] = line.peakDir > 0 !== !!line.against?.includes(s) ? [u, s + 1] : [s + 1, u];
    return `最擠的是${plan.services[r.peak.service].name}，${line.stations[a].name}到${line.stations[b].name}。要降到 ${g.peak}% 以下。`;
  }
  if (g.far && far > g.far) return `不擠了，但${level.far.label}平均要 ${far.toFixed(1)} 分，目標是 ${g.far} 分。`;
  if (g.wait && wait > g.wait) return `從別線轉來的人平均等 ${wait.toFixed(1)} 分，目標是 ${g.wait} 分。`;
  if (!g.reserve || reserve >= g.reserve) return '';
  const most = r.up.crowd.map((row) => Math.max(0, ...row.map((x) => x ?? 0))), k = most.indexOf(Math.min(...most));
  // 只有新手教學指出哪一種車比較空。其他路線要自己比較，直接說出來就沒有題目了
  const idle = level.spot && plan.services.length > 1 && most[k] < g.peak * 0.85 ? `有一種車最擠也只有 ${Math.round(most[k])}%，找出它，少開幾班。` : '';
  return `現在剩 ${reserve} ${unitOf(line)}預備車，目標是留下 ${g.reserve} ${unitOf(line)}。${idle}`;
}

/** 一整天的判定：早尖峰五級都成立後，才看晚尖峰。pm 是 null 表示傍晚還沒算好 */
export interface DayVerdict extends Verdict { /** message 說的是哪個時段 */ at: 'am' | 'pm' }
export function judgeDay(am: Verdict, pm: Verdict | null, level: Level): DayVerdict {
  if (am.blocked || am.achieved < level.goals.length || !pm) return { ...am, at: 'am' };
  return { achieved: am.achieved + pm.achieved, blocked: null, message: pm.message, at: 'pm' };
}

/** 這份班表做到哪幾項進階要求。班表不成立，或不符合最後一級的混雜率與遠程時間，都不算 */
export function extrasMet(level: Level, v: Verdict, r: Result): string[] {
  const base = level.goals.at(-1)!, peak = Math.round(r.peak?.value ?? 0), far = Math.round(r.farMin * 10) / 10, local = Math.round(r.localMin * 10) / 10;
  if (v.blocked || peak > base.peak || far > (base.far ?? Infinity)) return [];
  return level.extras.filter((x) => peak <= (x.peak ?? Infinity) && far <= (x.far ?? Infinity) && local <= (x.local ?? Infinity) && (!x.spot || Math.round((r.spotMin?.[x.spot.i] ?? Infinity) * 10) / 10 <= x.spot.max)).map((x) => x.id);
}

/** 主要方向上，每小時有多少人搭乘的車會擠到 pct% 以上 */
export function packed(line: Line, r: Result, pct: number, /** 列車長度可以不同的路線才需要 */ plan?: Plan) {
  const max = (pct / 100) * r.capacity, own = (t: Result['trains'][number], i: number) => (line.cars && plan ? ratioAt(line, plan.services[t.service], i, t.dir) : 1);
  return r.trains.reduce((sum, t, k) => {
    if (t.dir !== line.peakDir) return sum;
    let load = 0, top = 0, over = false;
    for (const x of t.run) if (Number.isInteger(x.i)) { load += r.riders[k].on[x.i] - r.riders[k].off[x.i]; top = Math.max(top, load); if (load > max * own(t, x.i)) over = true; }
    return sum + (over ? top : 0);
  }, 0);
}
