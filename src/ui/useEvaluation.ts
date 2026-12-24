import { useEffect, useRef, useState } from 'react';
import type { Advice } from '../core/evaluate.ts';
import type { Dispatch, Parking, SurgeBase } from '../core/surge.ts';
import type { Plan, Result, Service } from '../core/types.ts';
import { scenario } from '../data/current.ts';

/** src 是玩家編輯的班表；plan 另外填入系統自動設定的停車秒數，供顯示與檢查使用 */
export interface Evaluated { src: Plan; plan: Plan; result: Result }
/** 只有名稱不同，不必重算 */
const onlyNames = (a: Plan, b: Plan) => a.hardware === b.hardware && a.services.length === b.services.length && a.services.every((s, k) => { const t = b.services[k]; return s === t || (Object.keys({ ...s, ...t }) as (keyof Service)[]).every((x) => x === 'name' || s[x] === t[x]); });
const open = () => new Worker(new URL('../core/worker.ts', import.meta.url), { type: 'module' });

/** 在背景計算；連續修改時只採用最後一次的結果。plan 是 null 時不計算 */
export function useEvaluation(plan: Plan | null) {
  const [state, setState] = useState<Evaluated | null>(null);
  const [error, setError] = useState(false);
  const worker = useRef<Worker | null>(null), latest = useRef(0), busy = useRef(false), queued = useRef<Plan | null>(null), sent = useRef<Plan | null>(null);
  const send = (p: Plan) => { busy.current = true; sent.current = p; worker.current!.postMessage({ id: ++latest.current, flow: scenario.id, plan: p }); };
  useEffect(() => {
    const w = open();
    worker.current = w;
    w.onmessage = (e: MessageEvent<{ result: Result }>) => {
      busy.current = false;
      if (queued.current) { const p = queued.current; queued.current = null; send(p); return; }
      setError(false);
      const src = sent.current!, { result } = e.data;
      setState({ src, plan: { ...src, services: src.services.map((s, k): Service => ({ ...s, dwell: result.dwell[k] })) }, result });
    };
    w.onerror = () => { busy.current = false; setError(true); };
    return () => { w.terminate(); worker.current = null; busy.current = false; };
  }, []);
  useEffect(() => {
    if (busy.current) queued.current = plan;
    else if (plan && state && state.src !== plan && onlyNames(state.src, plan)) setState({ ...state, src: plan, plan: { ...state.plan, services: state.plan.services.map((s, k) => ({ ...s, name: plan.services[k].name })) } });
    else if (plan) send(plan);
  }, [plan]); // eslint-disable-line react-hooks/exhaustive-deps
  return { current: state, pending: !!plan && state?.src !== plan, error };
}

/** 有追撞時，在另一個背景程序找適合加待避線的站。回傳 undefined 表示還在找 */
export function useAdvice(shown: Evaluated | null, wanted: boolean, points: number): Advice | null | undefined {
  const [found, setFound] = useState<{ for: Evaluated; advice: Advice | null } | null>(null), hint = useRef<number[]>([]);
  useEffect(() => {
    if (!shown || !wanted) return;
    const w = open();
    w.onmessage = (e: MessageEvent<{ advice: Advice | null }>) => { hint.current = e.data.advice?.stations.slice(1) ?? []; setFound({ for: shown, advice: e.data.advice }); w.terminate(); };
    w.onerror = () => { setFound({ for: shown, advice: null }); w.terminate(); };
    w.postMessage({ id: 0, flow: scenario.id, plan: shown.src, advise: shown.result, points, hint: hint.current });
    return () => w.terminate();
  }, [shown, wanted, points]);
  return !wanted ? null : found?.for === shown ? found!.advice : undefined;
}

export interface Reference { parking: Parking; xs: Dispatch[] }
/** 疏運失敗多次後，在背景找一種可行的派法。null 表示還沒找到 */
export function useReference(base: SurgeBase | null): Reference | null {
  const [found, setFound] = useState<{ for: SurgeBase; ref: Reference } | null>(null);
  useEffect(() => {
    if (!base) return;
    const w = open();
    w.onmessage = (e: MessageEvent<{ found: Reference }>) => { setFound({ for: base, ref: e.data.found }); w.terminate(); };
    w.postMessage({ id: 0, surge: base });
    return () => w.terminate();
  }, [base]);
  return base && found?.for === base ? found.ref : null;
}
