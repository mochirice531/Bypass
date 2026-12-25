import type { Plan, Result } from './types.ts';
import { advise, evaluate } from './evaluate.ts';
import { evaluateHour, evaluatePeriod, slotKey, type Slot } from './day.ts';
import { suggest, type SurgeBase } from './surge.ts';
import { paramsOf } from './params.ts';
import { periodAt, type PeriodId } from '../data/periods.ts';
import type { LineDef, LineId } from '../data/line.ts';
import { LINES } from '../data/lines/index.ts';

/**
 * 計算班表與尋找建議用同一份程式，各開一個背景程序，互不等待。
 * line 是哪一條路線。slot：一整天的班表算其中一格；沒有 slot 時單獨算一份班表，例如疏運的臨時班表。
 */
export type Job = { id: number; line: LineId; plan: Plan } & ({ slot: Slot } | { period: PeriodId } | { period: PeriodId; advise: Result; points: number; hint: number[] }) | { id: number; surge: SurgeBase };

/** 其他時段要從早尖峰的結果接著算，所以留著最近幾份 */
const kept = new Map<string, Result>();
function period(def: LineDef, p: Plan, id: PeriodId): Result {
  const key = def.id + slotKey(p, id), old = kept.get(key);
  if (old) return old;
  const r = evaluatePeriod(def, p, id, id === 'am' ? undefined : period(def, p, 'am'));
  kept.set(key, r);
  if (kept.size > 12) kept.delete(kept.keys().next().value!);
  return r;
}

self.onmessage = (e: MessageEvent<Job>) => {
  const m = e.data;
  if ('surge' in m) { self.postMessage({ id: m.id, found: suggest(m.surge) }); return; }
  const def = LINES[m.line]!;
  if ('slot' in m) {
    const { slot, plan } = m;
    self.postMessage({ id: m.id, result: typeof slot === 'string' ? period(def, plan, slot) : evaluateHour(def, plan, slot, period(def, plan, periodAt(slot).id)) });
  } else {
    const line = def.lineOf(m.period), level = def.levelOf(m.period), p = paramsOf(line);
    if ('advise' in m) self.postMessage({ id: m.id, advice: advise({ ...line, first: m.advise.first ?? line.first }, level, m.plan, m.advise, p, m.points, m.hint) });
    else self.postMessage({ id: m.id, result: evaluate(line, level, m.plan, p) });
  }
};
