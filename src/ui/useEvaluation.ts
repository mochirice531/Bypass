import { useEffect, useMemo, useRef, useState } from 'react';
import type { Advice } from '../core/evaluate.ts';
import { planAt, slotKey, slotOf, type Slot } from '../core/day.ts';
import type { Staggered } from '../core/stagger.ts';
import type { Dispatch, Parking, SurgeBase } from '../core/surge.ts';
import type { Turns } from '../core/turns.ts';
import type { Plan, Result, Service } from '../core/types.ts';
import type { LineDef, LineId } from '../data/line.ts';
import { HOURS, periodAt, type PeriodId } from '../data/periods.ts';
import { tuneKey, type Tune } from '../core/box.ts';
import { linkedKey, withThrough, type LinkJob, type LinkStat } from '../core/through.ts';
import { JUNCTIONS, sideOfLine } from '../data/junctions.ts';
import { useLine } from './line.ts';
import { runsAt } from '../data/lines/JO.ts';

/** src 是玩家編輯的班表；plan 另外填入系統自動設定的停車秒數，供顯示與檢查使用 */
export interface Evaluated { src: Plan; plan: Plan; result: Result; /** 有直通車時，另一條線的結果與直通車的成效 */ twin?: Evaluated; stat?: LinkStat }
const evaluated = (src: Plan, result: Result): Evaluated => ({ src, plan: { ...src, services: src.services.map((s, k): Service => ({ ...s, dwell: result.dwell[k] })) }, result });
/** 一起算出來的另一條線 */
const mates = new WeakMap<Result, { twin: Result; stat: LinkStat }>();
/** 這條線與另一條線加上直通車後的班表 */
const pairOf = (line: LineId, plan: Plan, link: LinkJob) => { const j = JUNCTIONS.find((x) => x.id === link.junction)!, side = sideOfLine(j, line); return { own: withThrough(j, side, plan, link.through), far: withThrough(j, (1 - side) as 0 | 1, link.other, link.through) }; };
/** 只有名稱不同，不必重算 */
const onlyNames = (a: Plan, b: Plan) => a.hardware === b.hardware && a.services.length === b.services.length && a.services.every((s, k) => { const t = b.services[k]; return s === t || (Object.keys({ ...s, ...t }) as (keyof Service)[]).every((x) => x === 'name' || s[x] === t[x]); });
const open = () => new Worker(new URL('../core/worker.ts', import.meta.url), { type: 'module' });

const STALE = 150; // 【過期的計算最多再等幾毫秒】連續蓋設施時，舊的那份還沒算完就放棄。短的工作等它做完，比重開背景程序快
const BATCH = 400; // 【其他時段的結果，合併幾毫秒才更新畫面】正在看的時段馬上更新。一整天有十幾格，每一格都重畫整個畫面會卡
const KEEP = 160; // 【保留幾格算過的結果】復原上一步時不必重算
/** 早尖峰先算，其他時段才能沿用它的時刻；接著是正在看的時段、晚尖峰，最後補齊一整天 */
const order = (hour: number): Slot[] => [...new Set<Slot>(['am', periodAt(hour).id, 'pm', slotOf(hour), 'noon', 'night', ...HOURS.map(slotOf)])];

export interface Day {
  /** 實際行駛的班表：路線自己的，加上直通車 */ plan: Plan;
  /** 目前這份班表的結果；還沒算好是 null */
  fresh(slot: Slot): Evaluated | null;
  /** 還沒算好時，先用上一版的結果 */
  view(slot: Slot): Evaluated | null;
  error: boolean;
}
/** 每條路線算過的結果。換到別條再回來時直接沿用，不必重算 */
const stores = new Map<string, { results: Map<string, Result>; shown: WeakMap<Result, Evaluated>; last: Map<Slot, Evaluated>; plans: WeakMap<Plan, Map<string, Plan>>; keys: WeakMap<Plan, Map<string, string>> }>();
const storeOf = (id: string) => { let s = stores.get(id); if (!s) for (const k of stores.keys()) if (k.startsWith('u-') && k.slice(0, 10) !== id.slice(0, 10)) stores.delete(k); if (!s) stores.set(id, s = { results: new Map(), shown: new WeakMap(), last: new Map(), plans: new WeakMap(), keys: new WeakMap() }); return s; };

/** 在背景計算一整天。一次送一格，途中改了班表就放棄舊的、改算新的；算過的結果會留著。link 是直通車與另一條線的班表，沒有直通車時不給 */
export function useDay(own: Plan, hour: number, link?: LinkJob): Day {
  // 沙盒算過的結果另外放，才不會和主線混在一起
  const { id: line, box, own: own1, part } = useLine(), { results, shown, last, plans, keys } = storeOf(line + (part ? '~part' : '') + (own1?.rev ?? '') + (box ? '~box' : '')), tag = tuneKey(box);
  const [, bump] = useState(0), [error, setError] = useState(false);
  const worker = useRef<Worker | null>(null), busy = useRef<string | null>(null), pair = useMemo(() => (link ? pairOf(line, own, link) : null), [line, own, link]), plan = pair?.own ?? own, want = useRef({ plan, hour, own, link, box, tag });
  want.current = { plan, hour, own, link, box, tag };
  // 背景程序回報時用的是第一次的函式，所以從 want 拿目前的設定
  const keyOf = (p: Plan, slot: Slot) => { const { own, link, tag } = want.current, at = `${tag}|${slot}`; let m = keys.get(p); if (!m) keys.set(p, m = new Map()); let k = m.get(at); if (!k) m.set(at, k = link ? linkedKey(line, own, slot, link) : tag + slotKey(p, slot)); return k; };
  const partOf = (p: Plan, id: PeriodId) => { let m = plans.get(p); if (!m) plans.set(p, m = new Map()); let v = m.get(id); if (!v) m.set(id, v = planAt(p, id)); return v; };
  const next = () => {
    if (busy.current || !worker.current) return;
    const { plan: p, hour: h, own: o, link: l, box: b } = want.current, slot = order(h).find((x) => !results.has(keyOf(p, x)));
    if (slot === undefined) return;
    busy.current = keyOf(p, slot); heavy.current = !!l; since.current = performance.now();
    worker.current.postMessage({ id: 0, line, plan: o, slot, ...(l && { link: l }), ...(b && { box: b }), ...(own1 && { own: own1 }), ...(part && { part }) });
  };
  /** 正在算的是兩條線一起的工作，比較久，過期了就不等 */ const heavy = useRef(false), /** 這一格什麼時候開始算 */ since = useRef(0);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null), redraw = () => { if (wait.current) clearTimeout(wait.current); wait.current = null; bump((v) => v + 1); };
  const begin = () => {
    const w = open();
    worker.current = w;
    w.onmessage = (e: MessageEvent<{ result: Result; twin?: Result; stat?: LinkStat }>) => {
      const all = results, { twin, stat } = e.data;
      if (twin && stat) mates.set(e.data.result, { twin, stat });
      all.set(busy.current!, e.data.result);
      const { plan: p, hour: h } = want.current, seen = [...new Set<Slot>(['am', periodAt(h).id, slotOf(h)])].some((x) => keyOf(p, x) === busy.current);
      busy.current = null;
      if (all.size > KEEP) all.delete(all.keys().next().value!);
      setError(false); next();
      if (seen || !busy.current) redraw(); else wait.current ??= setTimeout(redraw, BATCH);
    };
    w.onerror = () => { busy.current = null; setError(true); };
    next();
  };
  const end = () => { worker.current?.terminate(); worker.current = null; busy.current = null; if (wait.current) clearTimeout(wait.current); wait.current = null; };
  useEffect(() => { begin(); return end; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const old = busy.current;
    if (!old || order(hour).some((x) => keyOf(plan, x) === old)) { next(); return; }
    const stop = () => { if (busy.current === old) { end(); begin(); } }, left = heavy.current ? 0 : since.current + STALE - performance.now();
    if (left <= 0) { stop(); return; }
    const t = setTimeout(stop, left);
    return () => clearTimeout(t);
  }, [plan, hour, tag]); // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = (slot: Slot): Evaluated | null => {
    const key = keyOf(plan, slot), all = results, r = all.get(key);
    if (!r) return null;
    all.delete(key); all.set(key, r); // 最近用過的排到最後，不會先被清掉
    const id = typeof slot === 'string' ? slot : periodAt(slot).id, src = partOf(plan, id), old = shown.get(r), mate = pair && mates.get(r), e: Evaluated = old?.src === src ? old : { ...evaluated(src, r), ...(mate && { twin: evaluated(planAt(pair.far, id), mate.twin), stat: mate.stat }) };
    if (e !== old) shown.set(r, e);
    last.set(slot, e);
    return e;
  };
  return { plan, fresh, view: (slot) => fresh(slot) ?? last.get(slot) ?? null, error };
}

/** 在背景算一個時段，不經過畫面。算不出來時不回報 */
export function evaluateOnce(line: LineId, plan: Plan, link: LinkJob | undefined, done: (e: Evaluated) => void, period: PeriodId = 'am') {
  const w = open(), pair = link && pairOf(line, plan, link);
  w.onmessage = (e: MessageEvent<{ result: Result; twin?: Result; stat?: LinkStat }>) => { const { result, twin, stat } = e.data; w.terminate(); done({ ...evaluated(planAt(pair?.own ?? plan, period), result), ...(pair && twin && stat && { twin: evaluated(planAt(pair.far, period), twin), stat }) }); };
  w.onerror = () => w.terminate();
  w.postMessage({ id: 0, line, plan, slot: period, ...(link && { link }) });
  return () => w.terminate();
}

/** 在背景單獨計算一份班表；連續修改時只採用最後一次的結果。plan 是 null 時不計算 */
export function useEvaluation(plan: Plan | null, period: PeriodId) {
  const [state, setState] = useState<(Evaluated & { period: PeriodId; tag: string }) | null>(null);
  const [error, setError] = useState(false);
  type Want = { plan: Plan; period: PeriodId; box?: Tune };
  const { id: line, box, own, part } = useLine(), tag = tuneKey(box), worker = useRef<Worker | null>(null), busy = useRef(false), queued = useRef<Want | null>(null), sent = useRef<Want | null>(null);
  const send = (v: Want) => { worker.current ??= start(); busy.current = true; sent.current = v; worker.current.postMessage({ id: 0, line, ...v, ...(own && { own }), ...(part && { part }) }); };
  const start = () => {
    const w = open();
    w.onmessage = (e: MessageEvent<{ result: Result }>) => {
      busy.current = false;
      if (queued.current) { const v = queued.current; queued.current = null; send(v); return; }
      setError(false);
      setState({ ...evaluated(sent.current!.plan, e.data.result), period: sent.current!.period, tag: tuneKey(sent.current!.box) });
    };
    w.onerror = () => { busy.current = false; setError(true); };
    return w;
  };
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; busy.current = false; }, []);
  useEffect(() => {
    if (busy.current) queued.current = plan && { plan, period, box };
    else if (plan && state && state.period === period && state.tag === tag && state.src !== plan && onlyNames(state.src, plan)) setState({ ...evaluated(plan, state.result), period, tag });
    else if (plan && (state?.src !== plan || state.period !== period || state.tag !== tag)) send({ plan, period, box });
  }, [plan, period, tag]); // eslint-disable-line react-hooks/exhaustive-deps
  const right = !!plan && state?.src === plan && state.period === period && state.tag === tag;
  return { current: state, pending: !!plan && !right, error };
}

/** 有追撞時，在另一個背景程序找適合加待避線的站。回傳 undefined 表示還在找 */
export function useAdvice(shown: Evaluated | null, period: PeriodId, wanted: boolean, points: number): Advice | null | undefined {
  const { id: line, box, own, part } = useLine(), [found, setFound] = useState<{ for: Result; advice: Advice | null } | null>(null), hint = useRef<number[]>([]), result = shown?.result;
  useEffect(() => {
    if (!shown || !wanted) return;
    const w = open();
    w.onmessage = (e: MessageEvent<{ advice: Advice | null }>) => { hint.current = e.data.advice?.stations.slice(1) ?? []; setFound({ for: shown.result, advice: e.data.advice }); w.terminate(); };
    w.onerror = () => { setFound({ for: shown.result, advice: null }); w.terminate(); };
    w.postMessage({ id: 0, line, plan: shown.src, period, advise: shown.result, points, hint: hint.current, box, own, part });
    return () => w.terminate();
  }, [result, wanted, points]); // eslint-disable-line react-hooks/exhaustive-deps
  return !wanted ? null : found && found.for === result ? found.advice : undefined;
}

/** 自動錯開：按下後在背景找，找到就交給 done；null 表示錯不開。找到一半改了班表就作廢 */
export function useStagger(shown: Evaluated | null, period: PeriodId, done: (v: Staggered | null) => void): { busy: boolean; start: () => void } {
  const { id: line, box, own, part } = useLine(), [wanted, setWanted] = useState<Plan | null>(null), src = shown?.src ?? null, latest = useRef(done), busy = !!wanted && wanted === src;
  latest.current = done;
  useEffect(() => {
    if (!busy || !shown) return;
    const w = open(), end = (v: Staggered | null) => { w.terminate(); setWanted(null); latest.current(v); };
    w.onmessage = (e: MessageEvent<{ staggered: Staggered | null }>) => end(e.data.staggered);
    w.onerror = () => end(null);
    w.postMessage({ id: 0, line, plan: shown.src, period, stagger: shown.result, box, own, part });
    return () => w.terminate();
  }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  return { busy, start: () => setWanted(src) };
}

export interface Reference { parking: Parking; xs: Dispatch[]; /** 輪流放行的方式 */ turns?: Turns }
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

/** 在背景算一條路線的一個時段，用來檢查別人的檔案、題目的解法與工坊的即時混雜率。超過時間就停止，回報 null */
export function tryLine(def: LineDef, plan: Plan, limit: number, done: (e: Evaluated | null) => void, period: PeriodId = 'am') {
  const w = open(), own = runsAt(plan, period), end = (e: Evaluated | null) => { clearTimeout(t); w.terminate(); done(e); }, t = setTimeout(() => end(null), limit);
  w.onmessage = (e: MessageEvent<{ result: Result }>) => end(evaluated(own, e.data.result));
  w.onerror = () => end(null);
  // 環狀線早晚各排一次，不沿用早上的停車時間
  w.postMessage({ id: 0, line: def.id, ...(def.line.ring ? { plan: own, period } : { plan, slot: period }), ...(def.own && { own: def.own }), ...(def.box && { box: def.box }), ...(def.part && { part: def.part }) });
  return () => { clearTimeout(t); w.terminate(); };
}
