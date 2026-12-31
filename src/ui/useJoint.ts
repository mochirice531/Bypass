import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SKIM } from '../core/brief.ts';
import { eventPeriod } from '../core/day.ts';
import { aim, bothIdle, bounds, breaksAt, cancel, change, clear, combine, costOf, firstSplit, jointOutcome, lacking, move, partOf, poolOf, remake, rescue, resize, send, shareOf, sideHalt, sideOf, sidePlan, step, store, type Change, type Pair, type Part, type Side } from '../core/joint.ts';
import { SurgeScene } from '../core/scene.ts';
import { crowdest, reapply, type Dispatch, type Outcome, type Parking } from '../core/surge.ts';
import type { Result } from '../core/types.ts';
import type { JointEvent } from '../data/joint.ts';
import { LINES } from '../data/lines/index.ts';
import { calm, current, pauseFor, playingNow, seek, setPlaying, setScene, setSkim, subscribe, swapScene } from './clock.ts';
import { cityNow } from './save.ts';
import { crowd, play } from './sound.ts';
import { eventClock } from './Surge.tsx';
import { AHEAD, type Surge, type SurgeActs } from './useSurge.ts';

type Say = { text: string; t: number } | null;
/**
 * 城市事件的狀態。兩邊共用一個時鐘；畫面上播放的是 at 這一邊，另一邊從算好的結果讀出同一時刻的人數。
 * desk 是開始前的分車頁。warned、sel、note、ghost 兩邊各一份，切換後還在。
 */
export interface Joint {
  sides: Pair<Side>; parts: Pair<Part>; pool: number;
  at: 0 | 1; desk: boolean; phase: 'plan' | 'run' | 'done';
  round: number; tries: number; helped: boolean; steady: boolean;
  /** 下一組開往哪一條支線（系統代號）；沒有分岔的那一邊不用 */ bound: Pair<string | undefined>;
  warned: Pair<boolean>; sel: Pair<number | null>; note: Pair<Say>; ghost: Pair<Outcome | null>;
}
export interface JointActs extends SurgeActs {
  /** 換看哪一邊；'desk' 是分車頁，只有開始前能看 */ look(to: 0 | 1 | 'desk'): void;
  /** 第一條線多分 by 組，另一條線少分 */ split(by: 1 | -1): void;
  /** 下一組開往哪一條支線 */ head(as: string): void;
  /** 照建議排兩邊 */ advised(refs: Refs): void;
}
export type Refs = Pair<{ parking: Parking; xs: Dispatch[] }>;
/** 沒有建議的原因，見 lacking */
export type Lack = Exclude<ReturnType<typeof lacking>, null>;
const both = <T,>(v: T): Pair<T> => [v, v];
const put1 = <T,>(p: Pair<T>, k: 0 | 1, v: T): Pair<T> => (k ? [p[0], v] : [v, p[1]]);
export const otherOf = (k: 0 | 1): 0 | 1 => (k ? 0 : 1);
export const nameOf = (s: Pick<Side, 'id'>) => LINES[s.id]!.line.name;
/** 這一邊換成單一疏運的樣子，月台與時間軸沿用同一套元件 */
export const viewOf = (j: Joint, k: 0 | 1): Surge => ({
  ...j.parts[k], phase: j.phase, round: j.round, tries: j.tries, helped: j.helped, note: j.note[k], sel: j.sel[k], ghost: j.ghost[k], steady: j.steady, warned: j.warned[k], mode: 'hard', playing: false,
});
const sceneOf = (p: Part, t: number) => new SurgeScene(p.base, p.out, p.parking, p.xs, t);

/** 離開後記住的安排，下次進來接著用；重新整理網頁就清空 */
const kept = new Map<string, Pair<Part>>();
type Found = { sides: Pair<Side> } | { halt: string } | null;

/** 背景計算兩條線平常的夜間班表 */
function usePrepared(e: JointEvent): Found {
  const [found, setFound] = useState<Found>(null);
  useEffect(() => {
    const sides: (Side | undefined)[] = [], workers = e.lines.map((id, k) => {
      const w = new Worker(new URL('../core/worker.ts', import.meta.url), { type: 'module' }), def = LINES[id]!, plan = cityNow().lines[id]?.plan ?? def.level.start, period = eventPeriod(e.sides[id]!), got: Result[] = [];
      w.onmessage = (m: MessageEvent<{ id: number; result: Result }>) => {
        got[m.data.id] = m.data.result;
        if (!got[0] || !got[1]) return;
        const no = sideHalt(def, e, plan, got[0]);
        if (no) { setFound({ halt: `${def.line.name}的夜間班表還不能開。${no}` }); return; }
        sides[k] = sideOf(def, e, plan, got[0], got[1]);
        if (sides[0] && sides[1]) setFound({ sides: sides as Pair<Side> });
      };
      w.onerror = () => setFound({ halt: '計算發生錯誤，請離開後再試一次。' });
      w.postMessage({ id: 0, line: id, plan, slot: period });
      w.postMessage({ id: 1, line: id, plan: sidePlan(def, e, plan), period });
      return w;
    });
    return () => workers.forEach((w) => w.terminate());
  }, [e]);
  return found;
}

/** 【試到幾組】找參考解時每一邊最多用幾組。比能分的多，才分得出是車不夠，還是給再多也救不了 */
const TRY = 6;
/** 失敗過就先找兩邊的參考解。有分岔的那一邊要兩條支線都試，在畫面空檔分段算；另一邊交給背景程序 */
function useRefs(e: JointEvent, j: Joint | null): Refs | Lack | null {
  const [refs, setRefs] = useState<Refs | Lack | null>(null), sides = j?.sides, on = !!j && j.tries > 0;
  useEffect(() => {
    if (!on || !sides) return;
    const got: Refs[0][] = [], put = (k: number, r: Refs[0]) => { got[k] = r; if (got[0] && got[1]) setRefs(lacking(e, sides, got as Refs) ?? (got as Refs)); };
    const stops = sides.map((s, k) => {
      const base = { ...s.base, reserve: Math.max(TRY, poolOf(e, sides)) };
      if (bounds(base).length) {
        const g = rescue(base);
        let timer = 0;
        const tick = () => { const r = g.next(); if (r.done) put(k, r.value); else timer = window.setTimeout(tick, 16); };
        timer = window.setTimeout(tick, 300);
        return () => clearTimeout(timer);
      }
      const w = new Worker(new URL('../core/worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (m: MessageEvent<{ found: Refs[0] }>) => put(k, m.data.found);
      w.postMessage({ id: k, surge: base });
      return () => w.terminate();
    });
    return () => stops.forEach((stop) => stop());
  }, [on, sides, e]);
  return refs;
}

export function useJoint(e: JointEvent, onDone: (grade: number, used: number) => void) {
  const found = usePrepared(e), [j, setJ] = useState<Joint | null>(null), now = useRef<Joint | null>(null), done = useRef(onDone);
  done.current = onDone;
  const put = useCallback((v: Joint | null) => { now.current = v; setJ(v); }, []);

  useEffect(() => {
    if (!found || 'halt' in found) return;
    const { sides } = found, pool = poolOf(e, sides), old = kept.get(e.id), was = playingNow();
    let split = firstSplit(e, sides);
    if (old) { const [x, y] = costOf(e), m = old[0].base.reserve * x, all = m + old[1].base.reserve * y; split = shareOf(e, pool, Math.min(Math.floor(pool / x), Math.round(((m / (all || 1)) * pool) / x))); }
    // 平常班表可能改過，上次排的車盡量照舊
    const parts = sides.map((s, k) => { const fresh = partOf(s, split[k]); if (!old) return fresh; const r = reapply(fresh.base, old[k].base, old[k].parking, old[k].xs); return remake(fresh, r.parking, r.xs); }) as Pair<Part>;
    put({ sides, parts, pool, at: 0, desk: true, phase: 'plan', round: 0, tries: 0, helped: false, steady: false, bound: sides.map((s) => bounds(s.base)[0]?.as) as Joint['bound'], warned: both(false), sel: both(null), note: both(null), ghost: both(null) });
    setPlaying(false);
    setScene(sceneOf(parts[0], 0), e.hour);
    return () => { const v = now.current; if (v?.helped) kept.delete(e.id); else if (v) kept.set(e.id, v.parts); crowd(0); setScene(); setPlaying(was && !calm); put(null); };
  }, [found, e, put]);

  const acts = useMemo((): JointActs => {
    const time = () => current().time;
    /** 換上新的狀態。看的那一邊有變時，畫面接續目前的時刻 */
    const set = (v: Joint, patch: Partial<Joint>) => {
      const next = { ...v, ...patch };
      if (next.at !== v.at || next.parts[next.at] !== v.parts[v.at]) swapScene(sceneOf(next.parts[next.at], time()));
      put(next);
    };
    const act = (find: (p: Part, t: number) => Change | null) => {
      const v = now.current, t = time();
      if (!v || v.phase === 'done') return;
      const c = find(v.parts[v.at], t);
      if (!c) return;
      const note = put1(v.note, v.at, c.text ? { text: c.text, t } : null);
      if (!('part' in c)) { set(v, { note }); return; }
      play('tap');
      set(v, { parts: put1(v.parts, v.at, c.part), sel: put1(v.sel, v.at, c.sel), note });
    };
    const reset = (v: Joint, parts: Pair<Part>, t: number, patch: Partial<Joint>) => {
      crowd(0);
      const next = { ...v, parts, round: v.round + 1, warned: both(false), sel: both(null), note: both(null), ...patch } as Joint;
      put(next);
      setPlaying(false);
      setScene(sceneOf(parts[next.at], t), e.hour);
    };
    return {
      turn() { /* 城市事件沒有單線雙向 */ },
      look(to) { const v = now.current; if (!v) return; if (to === 'desk') { if (v.phase === 'plan') set(v, { desk: true }); } else set(v, { at: to, desk: false }); },
      split(by) {
        const v = now.current;
        if (!v || v.phase !== 'plan') return;
        const n = v.parts[0].base.reserve + by;
        const share = shareOf(e, v.pool, n);
        if (n < 0 || share[1] < 0) return;
        const parts = v.parts.map((p, k) => resize(p, share[k])) as Pair<Part & { lost: number }>;
        play('tap');
        set(v, { parts, sel: both(null), note: parts.map((p) => (p.lost ? { text: `少分了車，有 ${p.lost} 組已經拿掉。`, t: 0 } : null)) as Pair<Say> });
      },
      head(as) { const v = now.current; if (v) { play('tap'); put({ ...v, bound: put1(v.bound, v.at, as) }); } },
      advised(refs) {
        const v = now.current, c = v && combine(e, v.sides, refs);
        if (v && c) reset(v, c.parts, 0, { phase: 'plan', desk: true, helped: true, ghost: v.parts.map((p) => p.out) as Pair<Outcome> });
      },
      steady() { const v = now.current; setSkim(1); if (v) put({ ...v, steady: true }); },
      begin() { const v = now.current; if (!v || v.phase !== 'plan') return; set(v, { phase: 'run', desk: false, sel: both(null), note: both(null) }); pauseFor(300); setPlaying(true); },
      /** 回到某一刻。分好的組數與排好的車都留著；回到開始前時先看分車頁 */
      again(t = 0) { const v = now.current; if (v) reset(v, v.parts, t, { phase: t > 0 ? 'run' : 'plan', desk: t <= 0, ...(v.phase === 'done' && { ghost: v.parts.map((p) => p.out) as Pair<Outcome> }) }); },
      skip() { const v = now.current; if (v?.phase === 'run') { current().time = jointOutcome(e, v.parts).end; setPlaying(true); } },
      help() { /* 兩邊要一起排，用 advised */ },
      clear: () => act(clear),
      store: (id, by) => act((p) => (now.current!.phase === 'plan' ? store(p, id, by) : null)),
      send: (id) => act((p, t) => send(p, id, t, now.current!.bound[now.current!.at])),
      aim: (at) => act((p, t) => aim(p, at, t, now.current!.bound[now.current!.at])),
      move: (k, at) => act((p, t) => move(p, k, at, t)),
      step: (k, by) => act((p, t) => step(p, k, by, t)),
      change: (k, patch) => act((p, t) => change(p, k, patch, t)),
      cancel: (k) => act((p, t) => cancel(p, k, t)),
      select(k) { const v = now.current; if (v) put({ ...v, sel: put1(v.sel, v.at, k) }); },
    };
  }, [e, put]);

  useEffect(() => {
    if (j?.phase !== 'run') return;
    let before = current().time - 0.001, over = false, hushed = 0, looked = -Infinity;
    const watch = () => {
      const v = now.current;
      if (over || !v) return;
      const { parts } = v, end = jointOutcome(e, parts), t = current().time, tops = parts.map((p) => crowdest(p.base, p.out, t).v / p.base.event.limit), beat = performance.now();
      if (beat - hushed > 120 || t >= end.end) { hushed = beat; crowd(playingNow() ? (0.12 + Math.max(...tops)) / 1.12 : 0); }
      if (t === before) return;
      if (Math.abs(t - looked) >= 10) { looked = t; setSkim(!v.steady && bothIdle(parts, t) ? SKIM.rate : 1); }
      const p = parts[v.at], place = p.base.event.place;
      if (p.out.trips.some((x) => { const c = x.train.run.find((y) => y.i === place && y.stops); return c && c.arr + x.offset > before && c.arr + x.offset <= t; })) play('train');
      if (parts.some((q, k) => tops[k] > 1 && crowdest(q.base, q.out, before).v <= q.base.event.limit)) play('alarm');
      if (parts.some((q) => q.out.clears.some((c) => before < c.t && t >= c.t && t < end.end))) play('clear');
      before = t;
      // 照目前的安排五分鐘內會失敗時，停下來並切到那一邊；每一輪每一邊只停一次
      const soon = ([0, 1] as const).filter((k) => { const b = breaksAt(parts[k]); return b !== null && !v.warned[k] && b - t <= AHEAD; }).sort((a, b) => breaksAt(parts[a])! - breaksAt(parts[b])!)[0];
      if (soon !== undefined && playingNow() && t < end.end) {
        const { base: b, out } = parts[soon], f = out.fail!;
        setPlaying(false);
        play('alarm');
        const next = { ...v, at: soon, warned: put1(v.warned, soon, true), note: put1<Say>(v.note, soon, { text: `${nameOf(v.sides[soon])}要注意。照目前的安排，${eventClock(b.event, f.t - b.event.grace)} ${b.line.stations[f.i].name}月台會超過上限。先暫停，看看能不能加派或提早。`, t }) };
        put(next);
        if (soon !== v.at) swapScene(sceneOf(parts[soon], t));
        return;
      }
      if (t < end.end) return;
      over = true;
      crowd(0);
      if (end.fail !== null) play('alarm'); else { play('goal'); done.current(v.helped ? Math.min(1, end.grade) : end.grade, end.used); }
      seek(end.end);
      const at = end.fail ?? v.at;
      put({ ...v, at, phase: 'done', sel: both(null), tries: v.tries + (end.fail === null ? 0 : 1) });
      if (at !== v.at) swapScene(sceneOf(parts[at], end.end));
    };
    const off = subscribe(watch);
    return () => { off(); crowd(0); };
  }, [j?.phase, j?.round, e]);

  return { j, halt: found && 'halt' in found ? found.halt : null, acts, refs: useRefs(e, j) };
}
