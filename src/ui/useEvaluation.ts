import { useEffect, useRef, useState } from 'react';
import type { Advice } from '../core/evaluate.ts';
import { planAt, slotKey, slotOf, type Slot } from '../core/day.ts';
import type { Dispatch, Parking, SurgeBase } from '../core/surge.ts';
import type { Plan, Result, Service } from '../core/types.ts';
import type { LineId } from '../data/line.ts';
import { HOURS, periodAt, type PeriodId } from '../data/periods.ts';
import { useLine } from './line.ts';

/** src 是玩家編輯的班表；plan 另外填入系統自動設定的停車秒數，供顯示與檢查使用 */
export interface Evaluated { src: Plan; plan: Plan; result: Result }
const evaluated = (src: Plan, result: Result): Evaluated => ({ src, plan: { ...src, services: src.services.map((s, k): Service => ({ ...s, dwell: result.dwell[k] })) }, result });
/** 只有名稱不同，不必重算 */
const onlyNames = (a: Plan, b: Plan) => a.hardware === b.hardware && a.services.length === b.services.length && a.services.every((s, k) => { const t = b.services[k]; return s === t || (Object.keys({ ...s, ...t }) as (keyof Service)[]).every((x) => x === 'name' || s[x] === t[x]); });
const open = () => new Worker(new URL('../core/worker.ts', import.meta.url), { type: 'module' });

const KEEP = 160; // 【保留幾格算過的結果】復原上一步時不必重算
/** 早尖峰先算，其他時段才能沿用它的時刻；接著是正在看的時段、晚尖峰，最後補齊一整天 */
const order = (hour: number): Slot[] => [...new Set<Slot>(['am', periodAt(hour).id, 'pm', slotOf(hour), 'noon', 'night', ...HOURS.map(slotOf)])];

export interface Day {
  /** 目前這份班表的結果；還沒算好是 null */
  fresh(slot: Slot): Evaluated | null;
  /** 還沒算好時，先用上一版的結果 */
  view(slot: Slot): Evaluated | null;
  error: boolean;
}
/** 每條路線算過的結果。換到別條再回來時直接沿用，不必重算 */
const stores = new Map<LineId, { results: Map<string, Result>; shown: WeakMap<Result, Evaluated>; last: Map<Slot, Evaluated>; plans: WeakMap<Plan, Map<string, Plan>>; keys: WeakMap<Plan, Map<Slot, string>> }>();
const storeOf = (id: LineId) => { let s = stores.get(id); if (!s) stores.set(id, s = { results: new Map(), shown: new WeakMap(), last: new Map(), plans: new WeakMap(), keys: new WeakMap() }); return s; };

/** 在背景計算一整天。一次送一格，途中改了班表就直接改算新的；算過的結果會留著 */
export function useDay(plan: Plan, hour: number): Day {
  const { id: line } = useLine(), { results, shown, last, plans, keys } = storeOf(line);
  const [, bump] = useState(0), [error, setError] = useState(false);
  const worker = useRef<Worker | null>(null), busy = useRef<string | null>(null), want = useRef({ plan, hour });
  want.current = { plan, hour };
  const keyOf = (p: Plan, slot: Slot) => { let m = keys.get(p); if (!m) keys.set(p, m = new Map()); let k = m.get(slot); if (!k) m.set(slot, k = slotKey(p, slot)); return k; };
  const partOf = (p: Plan, id: PeriodId) => { let m = plans.get(p); if (!m) plans.set(p, m = new Map()); let v = m.get(id); if (!v) m.set(id, v = planAt(p, id)); return v; };
  const next = () => {
    if (busy.current || !worker.current) return;
    const { plan: p, hour: h } = want.current, slot = order(h).find((x) => !results.has(keyOf(p, x)));
    if (slot === undefined) return;
    busy.current = keyOf(p, slot);
    worker.current.postMessage({ id: 0, line, plan: p, slot });
  };
  useEffect(() => {
    const w = open();
    worker.current = w;
    w.onmessage = (e: MessageEvent<{ result: Result }>) => {
      const all = results;
      all.set(busy.current!, e.data.result);
      busy.current = null;
      if (all.size > KEEP) all.delete(all.keys().next().value!);
      setError(false); bump((v) => v + 1); next();
    };
    w.onerror = () => { busy.current = null; setError(true); };
    next();
    return () => { w.terminate(); worker.current = null; busy.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(next, [plan, hour]); // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = (slot: Slot): Evaluated | null => {
    const key = keyOf(plan, slot), all = results, r = all.get(key);
    if (!r) return null;
    all.delete(key); all.set(key, r); // 最近用過的排到最後，不會先被清掉
    const src = partOf(plan, typeof slot === 'string' ? slot : periodAt(slot).id), old = shown.get(r), e = old?.src === src ? old : evaluated(src, r);
    if (e !== old) shown.set(r, e);
    last.set(slot, e);
    return e;
  };
  return { fresh, view: (slot) => fresh(slot) ?? last.get(slot) ?? null, error };
}

/** 在背景單獨計算一份班表；連續修改時只採用最後一次的結果。plan 是 null 時不計算 */
export function useEvaluation(plan: Plan | null, period: PeriodId) {
  const [state, setState] = useState<(Evaluated & { period: PeriodId }) | null>(null);
  const [error, setError] = useState(false);
  type Want = { plan: Plan; period: PeriodId };
  const { id: line } = useLine(), worker = useRef<Worker | null>(null), busy = useRef(false), queued = useRef<Want | null>(null), sent = useRef<Want | null>(null);
  const send = (v: Want) => { worker.current ??= start(); busy.current = true; sent.current = v; worker.current.postMessage({ id: 0, line, ...v }); };
  const start = () => {
    const w = open();
    w.onmessage = (e: MessageEvent<{ result: Result }>) => {
      busy.current = false;
      if (queued.current) { const v = queued.current; queued.current = null; send(v); return; }
      setError(false);
      setState({ ...evaluated(sent.current!.plan, e.data.result), period: sent.current!.period });
    };
    w.onerror = () => { busy.current = false; setError(true); };
    return w;
  };
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; busy.current = false; }, []);
  useEffect(() => {
    if (busy.current) queued.current = plan && { plan, period };
    else if (plan && state && state.period === period && state.src !== plan && onlyNames(state.src, plan)) setState({ ...evaluated(plan, state.result), period });
    else if (plan && (state?.src !== plan || state.period !== period)) send({ plan, period });
  }, [plan, period]); // eslint-disable-line react-hooks/exhaustive-deps
  const right = !!plan && state?.src === plan && state.period === period;
  return { current: state, pending: !!plan && !right, error };
}

/** 有追撞時，在另一個背景程序找適合加待避線的站。回傳 undefined 表示還在找 */
export function useAdvice(shown: Evaluated | null, period: PeriodId, wanted: boolean, points: number): Advice | null | undefined {
  const { id: line } = useLine(), [found, setFound] = useState<{ for: Result; advice: Advice | null } | null>(null), hint = useRef<number[]>([]), result = shown?.result;
  useEffect(() => {
    if (!shown || !wanted) return;
    const w = open();
    w.onmessage = (e: MessageEvent<{ advice: Advice | null }>) => { hint.current = e.data.advice?.stations.slice(1) ?? []; setFound({ for: shown.result, advice: e.data.advice }); w.terminate(); };
    w.onerror = () => { setFound({ for: shown.result, advice: null }); w.terminate(); };
    w.postMessage({ id: 0, line, plan: shown.src, period, advise: shown.result, points, hint: hint.current });
    return () => w.terminate();
  }, [result, wanted, points]); // eslint-disable-line react-hooks/exhaustive-deps
  return !wanted ? null : found && found.for === result ? found.advice : undefined;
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
