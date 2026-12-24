import type { Plan, Result } from './types.ts';
import { advise, evaluate } from './evaluate.ts';
import { evaluateHour, evaluatePeriod, slotKey, type Slot } from './day.ts';
import { suggest, type SurgeBase } from './surge.ts';
import { PARAMS } from './params.ts';
import { lineOf, periodAt, type PeriodId } from '../data/day.ts';
import { levelOf } from '../data/level.ts';

/**
 * 計算班表與尋找建議用同一份程式，各開一個背景程序，互不等待。
 * slot：一整天的班表算其中一格；沒有 slot 時單獨算一份班表，例如疏運的臨時班表。
 */
export type Job = { id: number; plan: Plan; slot: Slot } | { id: number; plan: Plan; period: PeriodId } | { id: number; plan: Plan; period: PeriodId; advise: Result; points: number; hint: number[] } | { id: number; surge: SurgeBase };

/** 其他時段要從早尖峰的結果接著算，所以留著最近幾份 */
const kept = new Map<string, Result>();
function period(p: Plan, id: PeriodId): Result {
  const key = slotKey(p, id), old = kept.get(key);
  if (old) return old;
  const r = evaluatePeriod(levelOf(id), p, id, PARAMS, id === 'am' ? undefined : period(p, 'am'));
  kept.set(key, r);
  if (kept.size > 12) kept.delete(kept.keys().next().value!);
  return r;
}

self.onmessage = (e: MessageEvent<Job>) => {
  const m = e.data;
  if ('surge' in m) self.postMessage({ id: m.id, found: suggest(m.surge) });
  else if ('slot' in m) {
    const { slot, plan } = m;
    if (typeof slot === 'string') self.postMessage({ id: m.id, result: period(plan, slot) });
    else { const id = periodAt(slot).id; self.postMessage({ id: m.id, result: evaluateHour(levelOf(id), plan, slot, period(plan, id), PARAMS) }); }
  } else {
    const line = lineOf(m.period), level = levelOf(m.period);
    if ('advise' in m) self.postMessage({ id: m.id, advice: advise({ ...line, first: m.advise.first ?? line.first }, level, m.plan, m.advise, PARAMS, m.points, m.hint) });
    else self.postMessage({ id: m.id, result: evaluate(line, level, m.plan, PARAMS) });
  }
};
