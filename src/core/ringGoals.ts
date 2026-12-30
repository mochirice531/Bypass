import type { Extra, Goal, Level } from '../data/line.ts';
import type { Line, Plan, Result } from './types.ts';
import { stopsAt } from './route.ts';

/** 環狀線的目標用到的數字。都和畫面上一樣先取整數或小數一位，才不會寫著 12.5 分卻說超過 */
export interface Figures { /** 要在剪開的那一站換車的郊外旅客，看人多的方向 */ change: number; /** 環上最擠，兩個方向都看 */ peak: number; /** 快車跳過的小站，平均幾分 */ small: number; /** 內圈被甩出去的人 */ thrown: number; /** 遠程旅客幾分 */ far: number; reserve: number }
export function figuresOf(line: Line, level: Level, r: Result): Figures {
  const one = (v: number) => Math.round(v * 10) / 10, { change, away, thrown } = r.ring!;
  return { change: Math.round(level.home ? away : change), peak: Math.round(ringPeak(line, r)?.value ?? 0), small: one(r.localMin), thrown: Math.round(thrown[0]), far: one(r.farMin), reserve: level.fleet - r.fleet };
}
/** 環上最擠的一段：第 section 站到下一站，up 是往站號遞增的方向 */
export function ringPeak(line: Line, r: Result): { value: number; section: number; service: number; up: boolean } | null {
  let top: ReturnType<typeof ringPeak> = null;
  for (const [side, up] of [[r.up, line.peakDir > 0], [r.down, line.peakDir < 0]] as const) side.crowd.forEach((c, service) => c.slice(0, line.ring![1]).forEach((v, section) => { if (v !== null && (!top || v > top.value)) top = { value: v, section, service, up }; }));
  return top;
}

type Need = Partial<Pick<Goal, 'peak' | 'far' | 'reserve' | 'change' | 'small' | 'thrown'>>;
/** 每一項要求還差什麼；由最該先處理的排起 */
const CHECKS: { key: keyof Need & keyof Figures; ok: (v: number, need: number) => boolean }[] = [
  { key: 'change', ok: (v, n) => v <= n }, { key: 'peak', ok: (v, n) => v <= n }, { key: 'far', ok: (v, n) => v <= n }, { key: 'small', ok: (v, n) => v <= n }, { key: 'thrown', ok: (v, n) => v <= n }, { key: 'reserve', ok: (v, n) => v >= n },
];
/** 還沒做到的項目 */
export const lacking = (f: Figures, need: Need) => CHECKS.filter(({ key, ok }) => need[key] !== undefined && !ok(f[key], need[key]!)).map((c) => c.key);
export const goalMet = (f: Figures, g: Goal) => !lacking(f, g).length;

const people = (v: number) => v.toLocaleString('en-US');
export function ringGap(line: Line, level: Level, plan: Plan, r: Result, g: Need): string {
  const f = figuresOf(line, level, r), key = lacking(f, g)[0], z = line.ring![1], hub = line.stations[z].name;
  if (!key) return '';
  if (key === 'change') return `${level.home ? '要回郊外' : '從郊外來'}的人，有 ${people(f.change)} 人在${hub}換車。目標是 ${people(g.change!)} 人以下。`;
  if (key === 'peak') { const p = ringPeak(line, r)!, a = line.stations[p.section].name, b = line.stations[p.section + 1].name; return `最擠的是${plan.services[p.service].name}，${p.up ? `${a}到${b}` : `${b}到${a}`} ${f.peak}%。目標是 ${g.peak}%。`; }
  if (key === 'far') return `${level.far.label}平均要 ${f.far.toFixed(1)} 分，目標是 ${g.far} 分以內。`;
  if (key === 'small') return `${level.local.label}的人平均要 ${f.small.toFixed(1)} 分，目標是 ${g.small} 分。${plan.services.some((s) => s.from === 0 && s.to > z && level.local.from.some((i) => !stopsAt(s, i, line))) ? '快車不停這三站。' : ''}`;
  if (key === 'thrown') return `有 ${people(f.thrown)} 人想繼續繞，車卻離開了環。目標是 ${people(g.thrown!)} 人以下。`;
  return `用了 ${r.fleet} 列車，剩 ${f.reserve} 列。目標是留下 ${g.reserve} 列。`;
}
/** 進階要求：不必同時符合最後一級，只看自己寫的項目 */
export const ringExtras = (line: Line, level: Level, r: Result): string[] => { const f = figuresOf(line, level, r); return level.extras.filter(({ local, ...x }: Extra) => !lacking(f, { ...x, ...(local !== undefined && { small: local }) }).length).map((x) => x.id); };
