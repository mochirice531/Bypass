import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SurgeEvent } from '../data/events.ts';
import { idle, SKIM } from '../core/brief.ts';
import { arriveAt, callOf, crowdest, fit, gone, jam, most, nudge, openAt, orderOf, park, reapply, remaining, retake, simulate, soonest, usual, type Dispatch, type Order, type Outcome, type Parking, type SurgeBase } from '../core/surge.ts';
import { sameTurns, type Turns } from '../core/turns.ts';
import { SurgeScene } from '../core/scene.ts';
import type { Mode } from './LineView.tsx';
import { eventClock, stamp, yardName } from './Surge.tsx';
import { calm, current, pauseFor, playingNow, seek, setPlaying, setScene, setSkim, subscribe, swapScene } from './clock.ts';
import { crowd, play } from './sound.ts';
import type { Reference } from './useEvaluation.ts';

/** 【預告的時間】看得到幾秒後的月台人數 */
export const AHEAD = 300;
/**
 * 疏運分三段：plan 是開始前，時刻停在 0，可以移動預備車並先排好；run 是進行中，還沒出發的車都能改；done 是結算。
 * 開始前可以換臨時班表，換過後由 rebase 把排好的車搬過去。round 每重來一次加一。
 */
export interface Surge {
  base: SurgeBase; parking: Parking; xs: Dispatch[]; out: Outcome; phase: 'plan' | 'run' | 'done';
  round: number; tries: number; helped: boolean; note: { text: string; t: number } | null;
  sel: number | null; // 正在調整第幾組
  ghost: Outcome | null; // 上一次的結果，用來對照
  steady: boolean; // 玩家關掉了這次的自動快轉
  warned: boolean; // 這一輪已經因為快要失敗而暫停過
  mode: Mode; playing: boolean; // 進入疏運前的畫面，離開時還原
}
/** 還能不能換放行的方式 */
export const canTurn = (v: Surge, t: number) => !!v.base.event.single && (v.phase === 'plan' || (v.phase === 'run' && t <= v.base.event.block!.from + 1));
/** 離開後記住的安排，下次進來接著用 */
export interface Kept { base: SurgeBase; parking: Parking; xs: Dispatch[] }
export interface SurgeActs {
  /** 這次不要自動快轉 */
  steady(): void;
  begin(): void; again(t?: number): void; skip(): void; help(r: Reference): void; clear(): void;
  store(yard: string, by: 1 | -1): void;
  send(yard: string): void;
  /** 排一組車，盡量在這個時刻到散場站；自動選能準時到、又最近的停放處 */
  aim(arrival: number): void;
  move(k: number, arrival: number): void; step(k: number, by: 1 | -1): void; change(k: number, patch: Partial<Order>): void; cancel(k: number): void;
  select(k: number | null): void;
  /** 單線雙向：換一種放行的方式。故障發生之後就不能再換 */
  turn(v: Turns): void;
}
/** 【晚多久要說明】點時間軸後，實際到站比點的時刻晚幾秒 */
const LATE = 120;
const FULL = '前後的車太密，排不進去。換個時刻試試。';
export const endOf = (o: Outcome, b: SurgeBase) => (o.fail ? o.fail.t : Math.min(b.event.end, o.clear! + 60));

/** 現在加派或提早，來不來得及在失敗前到站 */
function help({ base: b, parking, xs }: Surge, t: number, fail: number) {
  const first = openAt(b.event, t), rest = xs.filter((x) => gone(x, t));
  return b.yards.some((y) => { if (remaining(parking, rest, y.id) <= 0) return false; const x = soonest(b, parking, rest, usual(b, y.id), first); return !!x && callOf(b, x).arr < fail; });
}

export function useSurge(onClear: (e: SurgeEvent, grade: number, used: number) => void) {
  const [ev, setEv] = useState<Surge | null>(null), now = useRef<Surge | null>(null), done = useRef(onClear);
  done.current = onClear;
  const put = useCallback((v: Surge | null) => { now.current = v; setEv(v); }, []);
  const start = useCallback((base0: SurgeBase, mode: Mode, kept?: Kept) => {
    const base = kept?.base.turns ? retake(base0, kept.base.turns) : base0;
    const { parking, xs } = kept ? reapply(base, kept.base, kept.parking, kept.xs) : { parking: park(base), xs: [] }, out = simulate(base, xs);
    put({ base, parking, xs, out, phase: 'plan', round: 0, tries: 0, helped: false, note: null, sel: null, ghost: null, steady: false, warned: false, mode, playing: playingNow() });
    setScene(new SurgeScene(base, out, parking, xs), base.event.hour); setPlaying(false);
  }, [put]);
  const stop = useCallback(() => { const v = now.current; if (!v) return null; crowd(0); setScene(); setPlaying(v.playing && !calm); put(null); return v; }, [put]);
  /** 開始前換了班表：停放位置與排好的車盡量照舊 */
  const rebase = useCallback((base0: SurgeBase) => {
    const v = now.current;
    if (!v || v.phase !== 'plan') return;
    const base = v.base.turns ? retake(base0, v.base.turns) : base0;
    const { parking, xs, lost } = reapply(base, v.base, v.parking, v.xs), out = simulate(base, xs);
    put({ ...v, base, parking, xs, out, sel: null, note: lost ? { text: `換了班表，有 ${lost} 組排不進去，已經拿掉。`, t: 0 } : null });
    setScene(new SurgeScene(base, out, parking, xs), base.event.hour);
  }, [put]);

  const acts = useMemo((): SurgeActs => {
    /** 目前可以改的狀態；結算後不能改 */
    const live = () => { const v = now.current; return v && v.phase !== 'done' ? { v, t: current().time, first: openAt(v.base.event, current().time) } : null; };
    /** 換上新的安排。過去的時刻不受影響，所以畫面直接接續 */
    const set = (v: Surge, patch: Partial<Surge>) => {
      const next = { ...v, ...patch };
      if (patch.xs || patch.parking) { next.out = simulate(v.base, next.xs); swapScene(new SurgeScene(v.base, next.out, next.parking, next.xs, current().time)); }
      put(next);
    };
    const say = (v: Surge, text: string) => put({ ...v, note: { text, t: current().time } });
    /** 緊急事件發生前還不能派車，之後最多派幾組 */
    const barred = (v: Surge) => {
      const e = v.base.event;
      if (e.block && current().time < e.block.from) return '故障發生後才能派車。現在先決定預備車停在哪裡。';
      return v.xs.length < most(v.base) ? '' : v.xs.length < v.base.reserve ? `這次最多派 ${most(v.base)} 組，都用完了。拖動標記可以改時刻。` : '預備車都排好了。拖動標記可以改時刻。';
    };
    const stuck = (v: Surge, x: Dispatch) => say(v, `第 ${v.xs.indexOf(x) + 1} 組要在那條袋狀軌掉頭，先改那一組。`);
    const add = (v: Surge, x: Dispatch | null, note: Surge['note'] = null) => {
      if (!x) { say(v, FULL); return; }
      play('tap');
      set(v, { xs: [...v.xs, x], sel: v.xs.length, note });
    };
    const swap = (k: number, find: (v: Surge, x: Dispatch, others: Dispatch[], first: number) => Dispatch | null) => {
      const l = live(), x = l?.v.xs[k];
      if (!l || !x || gone(x, l.t)) return;
      const y = find(l.v, x, l.v.xs.filter((_, i) => i !== k), l.first);
      if (!y) { const near = soonest(l.v.base, l.v.parking, l.v.xs.filter((_, i) => i !== k), orderOf(x), l.first); say(l.v, near && x.t - near.t < 45 ? `第 ${k + 1} 組已經是最早開出。要更早到，就停近一點。` : FULL); return; }
      const xs = l.v.xs.map((z, i) => (i === k ? y : z)), bad = jam(l.v.base, l.v.parking, xs);
      if (bad) { stuck({ ...l.v, xs }, bad); return; }
      set(l.v, { xs, sel: k, note: null });
    };
    return {
      steady() { const v = now.current; setSkim(1); if (v) put({ ...v, steady: true }); },
      begin() { const l = live(); if (!l) return; put({ ...l.v, phase: 'run', sel: null, note: null }); pauseFor(300); setPlaying(true); },
      /** 回到某一刻。排好的車都留著，還沒出發的可以再改 */
      again(t = 0) {
        const v = now.current;
        if (!v) return;
        crowd(0);
        put({ ...v, phase: t > 0 ? 'run' : 'plan', round: v.round + 1, note: null, sel: null, warned: false, ghost: v.phase === 'done' ? v.out : v.ghost });
        setPlaying(false);
        setScene(new SurgeScene(v.base, v.out, v.parking, v.xs, t), v.base.event.hour);
      },
      skip() { const l = live(); if (l) { current().time = endOf(l.v.out, l.v.base); setPlaying(true); } },
      help(r) {
        const v = now.current;
        if (!v) return;
        const base = v.base.event.single ? retake(v.base, r.turns ?? null) : v.base, out = simulate(base, r.xs);
        put({ ...v, base, parking: r.parking, xs: r.xs, out, phase: 'plan', helped: true, round: v.round + 1, note: { text: '已照建議排好。按「開始」看看，也可以再調整。', t: 0 }, sel: null, warned: false, ghost: v.out });
        setPlaying(false);
        setScene(new SurgeScene(base, out, r.parking, r.xs), v.base.event.hour);
      },
      clear() { const l = live(); if (l) { const xs = l.v.xs.filter((x) => gone(x, l.t)); play('tap'); set(l.v, { xs, sel: null, note: null }); } },
      store(id, by) {
        const l = live(), y = l?.v.base.yards.find((q) => q.id === id), depot = l?.v.base.yards.find((q) => q.kind === 'depot');
        if (!l || !y || !depot || l.v.phase !== 'plan') return;
        const { v } = l, from = by > 0 ? depot : y, to = by > 0 ? y : depot;
        if (remaining(v.parking, v.xs, from.id) <= 0 || (v.parking[to.id] ?? 0) >= to.cap || to.busy) return;
        const parking = { ...v.parking, [from.id]: v.parking[from.id] - 1, [to.id]: (v.parking[to.id] ?? 0) + 1 }, bad = jam(v.base, parking, v.xs);
        if (bad) { stuck(v, bad); return; }
        play('tap');
        set(v, { parking, note: null });
      },
      send(id) {
        const l = live();
        if (!l || remaining(l.v.parking, l.v.xs, id) <= 0) return;
        const no = barred(l.v);
        if (no) { say(l.v, no); return; }
        const x = soonest(l.v.base, l.v.parking, l.v.xs, usual(l.v.base, id), l.first);
        if (x) add(l.v, x); else say(l.v, `從${yardName(l.v.base, id)}派車趕不到。${l.v.phase === 'plan' ? '先把車停近一點。' : '下次開始前，先把車停近一點。'}`);
      },
      aim(arrival) {
        const l = live();
        if (!l) return;
        const { v, first } = l, b = v.base, no = barred(v);
        if (no) { say(v, no); return; }
        let low = Infinity, pick: Dispatch | null = null;
        for (const y of b.yards) {
          if (remaining(v.parking, v.xs, y.id) <= 0) continue;
          const o = usual(b, y.id), probe = soonest(b, v.parking, v.xs, o, first);
          if (!probe) continue;
          const x = arriveAt(b, v.parking, v.xs, o, arrival, callOf(b, probe).arr - probe.t, first) ?? probe;
          const c = callOf(b, x).arr, score = Math.max(0, Math.abs(c - arrival) - 60) * 100 + (c - x.t);
          if (score < low) { low = score; pick = x; }
        }
        // 剩下的車都停得太遠時會晚很多，要說原因
        const c = pick && callOf(b, pick);
        add(v, pick, c && c.arr - arrival > LATE ? { text: `剩下的預備車在${yardName(b, pick!.yard)}，最快 ${eventClock(b.event, c.arr)} 才到${b.line.stations[c.i].name}。要早一點，就先停到近一點的地方。`, t: current().time } : null);
      },
      move: (k, arrival) => swap(k, (v, x, others, first) => arriveAt(v.base, v.parking, others, orderOf(x), arrival, callOf(v.base, x).arr - x.t, first)),
      step: (k, by) => {
        const old = now.current?.xs[k]?.t ?? 0;
        swap(k, (v, x, others, first) => nudge(v.base, v.parking, others, x, x.t, by, first));
        const v = now.current, x = v?.xs[k];
        if (v && x && !v.note && Math.abs(x.t - old) > 15) say(v, `中間有別的車，第 ${k + 1} 組移到${by > 0 ? '下' : '上'}一個空檔。`);
      },
      change: (k, patch) => swap(k, (v, x, others, first) => fit(v.base, v.parking, others, { ...orderOf(x), ...patch }, x.t, first, true)),
      cancel(k) {
        const l = live(), x = l?.v.xs[k];
        if (!l || !x || gone(x, l.t)) return;
        const xs = l.v.xs.filter((_, i) => i !== k), bad = jam(l.v.base, l.v.parking, xs);
        if (bad) { stuck(l.v, bad); return; }
        play('tap');
        set(l.v, { xs, sel: null, note: null });
      },
      turn(turns) {
        const v = now.current, t = current().time;
        if (!v || !canTurn(v, t) || sameTurns(v.base.turns, turns)) return;
        play('tap');
        const base = retake(v.base, turns), { parking, xs, lost } = reapply(base, v.base, v.parking, v.xs), out = simulate(base, xs), text = base.stuck ? '這樣放，晚點的車消化不完。換一種放法。' : lost ? `換了放法，有 ${lost} 組排不進去，已經拿掉。` : '';
        put({ ...v, base, parking, xs, out, sel: null, note: text ? { text, t } : v.phase === 'run' ? v.note : null });
        if (v.phase === 'plan') setScene(new SurgeScene(base, out, parking, xs), base.event.hour); else swapScene(new SurgeScene(base, out, parking, xs, t));
      },
      select(k) { const v = now.current; if (v) put({ ...v, sel: k }); },
    };
  }, [put]);

  useEffect(() => {
    if (ev?.phase !== 'run') return;
    let before = current().time - 0.001, over = false, hushed = 0, looked = -Infinity;
    const watch = () => {
      const v = now.current;
      if (over || !v) return;
      const { out, base: b } = v, e = b.event, t = current().time, until = endOf(out, b), top = crowdest(b, out, t).v;
      const beat = performance.now();
      if (beat - hushed > 120 || t >= until) { hushed = beat; crowd(playingNow() ? (0.12 + top / e.limit) / 1.12 : 0); }
      if (t === before) return;
      if (Math.abs(t - looked) >= 10) { looked = t; setSkim(!v.steady && idle(b, v.parking, v.xs, out, t) ? SKIM.rate : 1); }
      if (out.trips.some((x) => { const c = x.train.run.find((y) => y.i === e.place && y.stops); return c && c.arr + x.offset > before && c.arr + x.offset <= t; })) play('train');
      if (top > e.limit && crowdest(b, out, before).v <= e.limit) play('alarm');
      if (out.clears.some((q) => before < q.t && t >= q.t && t < until)) play('clear');
      const hit = !!e.block && before < e.block.from && t >= e.block.from;
      before = t;
      if (hit && playingNow()) {
        setPlaying(false);
        play('alarm');
        put({ ...v, note: { text: e.single ? `${b.line.stations[e.block!.i].name}的軌道壞了，${eventClock(e, e.block!.to)} 才修好。這是最後一次換放法的機會，想好再繼續。` : `${b.line.stations[e.block!.i].name}有列車故障，${eventClock(e, e.block!.to)} 才能通車。想好再繼續，最多派 ${most(b)} 組。`, t } });
        return;
      }
      // 照目前的安排五分鐘內會失敗時，先停下來讓玩家補救；每一輪只停一次
      if (!v.warned && out.fail?.kind === 'platform' && playingNow() && t < until && out.fail.t - e.grace - t <= AHEAD) {
        setPlaying(false);
        play('alarm');
        put({ ...v, warned: true, note: { text: `照目前的安排，${eventClock(e, out.fail.t - e.grace)} ${b.line.stations[out.fail.i].name}月台會超過上限。已經暫停，${help(v, t, out.fail.t) ? '看看能不能加派或提早。' : '現在派車已經來不及，按「重來」提早排。'}`, t } });
        return;
      }
      if (t < until) return;
      over = true;
      const grade = v.helped ? Math.min(1, out.grade) : out.grade;
      crowd(0);
      if (out.fail) play('alarm'); else { play('goal'); done.current(e, grade, out.used); }
      seek(until); // 停在最後一刻，再換成結算
      put({ ...v, phase: 'done', sel: null, tries: v.tries + (out.fail ? 1 : 0) });
    };
    const off = subscribe(watch);
    return () => { off(); crowd(0); };
  }, [ev?.phase, ev?.round]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ev, start, stop, rebase, acts };
}

/** 一組車的說明，供讀屏與提示使用 */
export const describe = (b: SurgeBase, x: Dispatch, k: number) => {
  const c = callOf(b, x);
  if (c.arr === x.t) return `第 ${k + 1} 組，${stamp(b.event, x.t)} 從${b.line.stations[c.i].name}發車`;
  return `第 ${k + 1} 組，${stamp(b.event, x.t)} 從${yardName(b, x.yard)}出發，${stamp(b.event, c.arr)} 到${b.line.stations[c.i].name}`;
};
