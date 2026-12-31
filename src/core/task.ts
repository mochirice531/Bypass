import type { LineDef, LineId } from '../data/line.ts';
import { periodOf, type PeriodId } from '../data/periods.ts';
import type { Draft } from '../data/own.ts';
import { runsAt } from '../data/lines/JO.ts';
import { said, show, tuned, unitText, type Pin, type Tune } from './box.ts';
import { crowdOf } from './day.ts';
import { judge, waitOf } from './goals.ts';
import { figuresOf } from './ringGoals.ts';
import { spentOn, works } from './trust.ts';
import type { Plan, Result } from './types.ts';

/** 題目：一條路線、一份開局、幾條限制與要求。內建的路線只寫代號，自製的帶著精簡的輸入 */
export const TASK = {
  text: 40, // 【題目最多幾個字】
  title: 16, // 【題目的名稱最多幾個字】
  needs: 3, // 【最多幾項要求】
  clue: 3, // 【交卷幾次沒過，可以看出題者用了多少】
  answer: 5, // 【交卷幾次沒過，可以看完整解法】
};
export type NeedKind = Exclude<Pin, 'fund'>;
export interface Need { kind: NeedKind; max: number }
export interface Limits { /** 比開局多用幾億；null 是不限 */ fund: number | null; /** 不能新蓋待避線與增建軌道 */ passing: boolean; /** 不能加新的車種 */ services: boolean }
export interface Task {
  id: string; title: string; text: string; author: string;
  line: LineId; draft?: Draft; /** 有支線要接的路線：這一題用接進來以後的。沒有寫就是只有本線 */ joined?: true;
  /** 人數與車輛上限 */ tune: Tune; start: Plan;
  /** 看哪個時段的成績 */ period: PeriodId;
  limits: Limits; needs: Need[];
  /** 出題者過關時的班表。還沒過關就沒有，也不能匯出 */ answer?: Plan;
}

/** 違反限制的地方，寫成一句話；沒有就是 null */
export function breaks(def: LineDef, t: Pick<Task, 'start' | 'limits'>, p: Plan): string | null {
  const { limits, start } = t, more = (k: 'passing' | 'platform' | 'quad') => p.hardware[k].some((i) => !start.hardware[k].includes(i));
  if (limits.passing && (more('passing') || more('platform') || more('quad'))) return '這一題不能新蓋待避線與增建軌道。';
  if (limits.services && p.services.some((s) => !start.services.some((o) => o.id === s.id))) return '這一題不能加新的車種，只能改原本的。';
  const spent = spentOn(def.line, start.hardware, p.hardware);
  if (limits.fund !== null && spent > limits.fund) return limits.fund ? `這一題最多用 ${limits.fund} 億，這樣要 ${spent} 億。` : '這一題不能蓋任何設施。';
  return null;
}
export const NEEDS: Record<NeedKind, string> = { crowd: '最擠', far: '遠程旅客', wait: '轉乘平均等', fleet: '車輛', change: '要換車', thrown: '被甩出去', small: '三個小站', cross: '等對向車' };
/** 名稱看不出意思的數字，再寫一句說明 */
export const ABOUT: Partial<Record<NeedKind, string>> = { cross: '開進單線的車，平均每班在車站多停幾分，等對向的車離開。0 分是都不必等' };
/** 環狀線與其他路線各看哪些數字 */
export const kindsOf = (def: LineDef): NeedKind[] => (def.line.ring ? ['change', 'crowd', 'thrown', 'small', 'far', 'fleet'] : [def.meets ? 'wait' : 'crowd', ...(def.line.bare ? ['cross' as const] : []), 'far', 'fleet']);
export const needName = (def: LineDef, period: PeriodId, kind: NeedKind) => (kind === 'far' ? def.levelOf(period).far.label : NEEDS[kind]);
/** 環狀線的班表，早上與晚上才分得出來 */
export const RING_PERIODS: PeriodId[] = ['am', 'pm'];
/** def 是套用條件後的路線 */
export function valueOf(def: LineDef, period: PeriodId, kind: NeedKind, r: Result): number {
  if (def.line.ring) { const f = figuresOf(def.lineOf(period), def.levelOf(period), r); return kind === 'fleet' ? r.fleet : kind === 'crowd' ? f.peak : kind === 'wait' || kind === 'cross' ? 0 : f[kind]; }
  return kind === 'crowd' ? crowdOf(r) : kind === 'far' ? r.farMin : kind === 'wait' ? waitOf(def.lineOf(period), r) : kind === 'cross' ? r.cross ?? 0 : r.fleet;
}
/** 和畫面上看到的數字比，不看四捨五入前的小數 */
export const met = (n: Need, v: number) => +show(n.kind, v) <= n.max;
export const needText = (n: Need, def: LineDef, period: PeriodId) => `${needName(def, period, n.kind)} ${said(n.kind, n.max)}${unitText(n.kind, def.line)}以下`;

export interface Marked { /** 班表不能開，或違反限制 */ blocked: string | null; values: { need: Need; value: number; ok: boolean }[]; passed: boolean }
export function mark(def: LineDef, t: Task, plan: Plan, e: { plan: Plan; result: Result }): Marked {
  const v = judge(def.lineOf(t.period), def.levelOf(t.period), e.plan, e.result), values = t.needs.map((need) => { const value = valueOf(def, t.period, need.kind, e.result); return { need, value, ok: met(need, value) }; });
  const blocked = breaks(def, t, plan) ?? (v.blocked ? `${periodOf(t.period).name}：${v.message}` : null);
  return { blocked, values, passed: !blocked && values.every((x) => x.ok) };
}
/** 出題者用了多少，給解不開的人看 */
export const clueOf = (def: LineDef, t: Task, r: Result) => ({ fleet: r.fleet, works: works(def.line, t.start.hardware, t.answer!.hardware), services: runsAt(t.answer!, t.period).services.length });
/** 不能改建的路線，以前出的題目如果可以蓋設施，照題目的 */
export const looseFor = (base: LineDef, t: Pick<Task, 'limits'>): LineDef => (base.level.fixed && t.limits.fund !== 0 ? { ...base, level: { ...base.level, fixed: undefined } } : base);
export const taskLine = (base: LineDef, t: Pick<Task, 'tune'>) => tuned(base, t.tune);
