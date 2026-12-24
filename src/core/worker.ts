import type { Plan, Result } from './types.ts';
import { advise, evaluate } from './evaluate.ts';
import { suggest, type SurgeBase } from './surge.ts';
import { PARAMS } from './params.ts';
import { SCENARIOS, type FlowId } from '../data/scenarios.ts';

/** 計算班表與尋找建議用同一份程式，各開一個背景程序，互不等待 */
export type Job = { id: number; flow: FlowId; plan: Plan } | { id: number; flow: FlowId; plan: Plan; advise: Result; points: number; hint: number[] } | { id: number; surge: SurgeBase };

self.onmessage = (e: MessageEvent<Job>) => {
  const m = e.data;
  if ('surge' in m) self.postMessage({ id: m.id, found: suggest(m.surge) });
  else {
    const { line, level } = SCENARIOS[m.flow];
    if ('advise' in m) self.postMessage({ id: m.id, advice: advise(line, level, m.plan, m.advise, PARAMS, m.points, m.hint) });
    else self.postMessage({ id: m.id, result: evaluate(line, level, m.plan, PARAMS) });
  }
};
