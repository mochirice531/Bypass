import type { Level } from '../data/level.ts';
import type { Line, Plan, Result } from './types.ts';
import { stopsAt } from './schedule.ts';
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

/** 目標依序達成；班表不成立時，這一版不算，已達成的紀錄由畫面保留 */
export function judge(line: Line, level: Level, plan: Plan, r: Result): Verdict {
  const no = (blocked: Why, message: string): Verdict => ({ achieved: 0, blocked, message });
  const name = (i: number) => line.stations[i].name;
  const empty = line.stations.flatMap((s, i) => (plan.services.some((v) => stopsAt(v, i)) ? [] : [s.name]));
  if (empty.length) return no('stops', `${empty.slice(0, 3).join('、')}${empty.length > 3 ? `等 ${empty.length} 站` : ''}沒有車停，請增加停靠。`);
  if (r.up.stranded + r.down.stranded > 0.5) return no('stops', '有些旅客搭不到目的地，請讓不同車種有共同的停靠站。');
  if (r.noTurn.length) {
    const x = r.noTurn[0], s = plan.services[x.service], last = line.stations.length - 1, side = x.station === s.to ? 'to' : 'from';
    // 離現在的終點最近、又能掉頭的站
    const near = [...turnSpots(line, plan.hardware, side), side === 'to' ? last : 0].filter((i) => (side === 'to' ? i > s.from : i < s.to)).sort((a, b) => Math.abs(a - x.station) - Math.abs(b - x.station))[0];
    return no('turn', `${s.name}在${name(x.station)}無法掉頭，正線上不能折返。${near === undefined ? '請改用其他端點' : `最近能掉頭的是${name(near)}${plan.hardware.depot.includes(near) ? '（機廠）' : ''}，請改到那裡`}，或增設掉頭設備。`);
  }
  // 車不夠時蓋什麼都沒用，所以先於撞線提醒
  if (r.fleet > level.fleet) return no('fleet', `車輛超過上限 ${r.fleet - level.fleet} 組，先少開幾班或縮短行駛區間${r.conflicts.length ? '，再處理撞線' : ''}。`);
  if (r.conflicts.length) return no('conflict', `還有 ${r.conflicts.length} 處撞線。`);
  const tight = shortDwells(plan, r);
  if (tight.length) {
    const x = tight[0];
    return no('dwell', `${plan.services[x.service].name}在${name(x.station)}停 ${x.set} 秒，來不及上下車，需要 ${x.need} 秒${tight.length > 1 ? `。共 ${tight.length} 站不足` : ''}。`);
  }
  if (r.localMin > level.local.max) return no('local', `${level.local.label}平均要 ${r.localMin.toFixed(1)} 分，超過 ${level.local.max} 分的上限。`);
  const peak = Math.round(r.peak?.value ?? 0), far = Math.round(r.farMin * 10) / 10, reserve = level.fleet - r.fleet;
  let achieved = 0;
  for (const g of level.goals) {
    if (peak > g.peak || (g.far && far > g.far) || (g.reserve && reserve < g.reserve)) break;
    achieved++;
  }
  const next = level.goals[achieved];
  if (!next) return { achieved, blocked: null, message: `全部目標達成，留下 ${reserve} 組預備車。還能再省嗎？` };
  if (peak > next.peak && r.peak) {
    const s = r.peak.section, [a, b] = line.peakDir > 0 ? [s, s + 1] : [s + 1, s];
    return { achieved, blocked: null, message: `最擠的是${plan.services[r.peak.service].name}，${name(a)}到${name(b)} ${peak}%。目標是 ${next.peak}%。` };
  }
  if (next.far && far > next.far) return { achieved, blocked: null, message: `不擠了，但${level.far.label}平均要 ${far.toFixed(1)} 分，目標是 ${next.far} 分。` };
  const most = r.up.crowd.map((row) => Math.max(0, ...row.map((x) => x ?? 0))), k = most.indexOf(Math.min(...most));
  const idle = plan.services.length > 1 && most[k] < next.peak * 0.85 ? `有一種車最擠也只有 ${Math.round(most[k])}%，找出它，少開幾班。` : '';
  return { achieved, blocked: null, message: `現在剩 ${reserve} 組預備車，目標是留下 ${next.reserve} 組。${idle}` };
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
  if (v.blocked || peak > base.peak || far > base.far!) return [];
  return level.extras.filter((x) => peak <= (x.peak ?? Infinity) && far <= (x.far ?? Infinity) && local <= (x.local ?? Infinity)).map((x) => x.id);
}

/** 主要方向上，每小時有多少人搭乘的車會擠到 pct% 以上 */
export function packed(line: Line, r: Result, pct: number) {
  const max = (pct / 100) * r.capacity;
  return r.trains.reduce((sum, t, k) => {
    if (t.dir !== line.peakDir) return sum;
    let load = 0, top = 0;
    for (const x of t.run) if (Number.isInteger(x.i)) { load += r.riders[k].on[x.i] - r.riders[k].off[x.i]; top = Math.max(top, load); }
    return sum + (top > max ? top : 0);
  }, 0);
}
