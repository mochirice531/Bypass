import { evaluatePeriod, eventPeriod, eventPlan, planAt, setRate } from '../src/core/day.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { prepare, timed } from '../src/core/surge.ts';
import { judge, judgeDay } from '../src/core/goals.ts';
import { PARAMS } from '../src/core/params.ts';
import { spentOn } from '../src/core/trust.ts';
import type { Plan, Result } from '../src/core/types.ts';
import { line, lineAt, lineOf, type PeriodId } from '../src/data/day.ts';
import type { SurgeEvent } from '../src/data/events.ts';
import { level, levelOf } from '../src/data/level.ts';
import { only, plan, svc } from './helpers.ts';

/** 遊戲裡實際的客流。算一份班表的某個時段，傍晚先算早上 */
export const at = (p: Plan, id: PeriodId, am?: Result) => { const r = evaluatePeriod(levelOf(id), p, id, PARAMS, id === 'am' ? undefined : am ?? evaluatePeriod(level, p, 'am', PARAMS)), v = judge(lineOf(id), levelOf(id), planAt(p, id), r); return { r, v }; };
/** 早晚兩個尖峰一起判定，與畫面上相同 */
export const day = (p: Plan) => { const am = at(p, 'am'), pm = at(p, 'pm', am.r); return { am, pm, v: judgeDay(am.v, pm.v, level), cost: cost(p) }; };
export const cost = (p: Plan) => spentOn(line, level.start.hardware, p.hardware);
/** 快車多停幾站 */
export const MANY = only(0, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 21, 27);
export interface Extra { many?: boolean; long?: boolean; quad?: number[]; /** 傍晚另外設定的班次 */ pm?: Record<string, number> }
/** 全程車、區間車、快車每小時幾班 */
export const mix = (full: number, short: number, fast: number, passing: number[] = [], o: Extra = {}): Plan => {
  const v = plan([...(short ? [svc('short', { perHour: short })] : []), svc('full', { perHour: full }), ...(fast ? [svc('express', { perHour: fast, ...(o.many && { skip: MANY }) })] : [])], passing);
  return Object.entries(o.pm ?? {}).reduce((p, [id, n]) => setRate(p, 'pm', id, n), { ...v, hardware: { ...v.hardware, long: !!o.long, quad: o.quad ?? [] } } as Plan);
};
/** 疏運的準備：temp 是臨時班表，沒有時用預設的 */
export function surge(e: SurgeEvent, p: Plan, temp?: Plan) {
  const id = eventPeriod(e), usual = eventPlan(p, e), plan = temp ?? usual, r = evaluate(lineOf(id), levelOf(id), plan, PARAMS);
  if (temp) return prepare(lineAt(e.hour), timed(prepare(lineAt(e.hour), e, usual, evaluate(lineOf(id), levelOf(id), usual, PARAMS), level.fleet)), plan, r, level.fleet, { plan: usual });
  const b = prepare(lineAt(e.hour), e, plan, r, level.fleet);
  return { ...b, event: timed(b) };
}
