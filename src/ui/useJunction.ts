import { useEffect, useMemo, useRef, useState } from 'react';
import { judge } from '../core/goals.ts';
import { linkedKey, newThrough, type LinkJob, type LinkStat, type Through } from '../core/through.ts';
import type { Plan } from '../core/types.ts';
import { sideOfLine, type Junction } from '../data/junctions.ts';
import type { LineDef, LineId } from '../data/line.ts';
import { LINES } from '../data/lines/index.ts';
import { junctions, junctionReady, sumOf } from './city.ts';
import { cityNow, keepLink, keepSum, type LinkSave } from './save.ts';
import { evaluateOnce } from './useEvaluation.ts';

const NONE: LinkSave = { built: false, through: null, done: false };
/** 直通車停開後，一條線的現況改回只看它自己的班表 */
export function resettle(id: LineId) {
  const def = LINES[id]!, plan = cityNow().lines[id]?.plan, still = () => !junctions().some((j) => j.lines.includes(id) && cityNow().links[j.id]?.through);
  if (plan && still()) evaluateOnce(id, plan, undefined, (e) => { if (still() && cityNow().lines[id]?.plan === plan) keepSum(id, sumOf(def, e, judge(def.lineOf('am'), def.levelOf('am'), e.plan, e.result).blocked)); });
}

export interface Cross {
  j: Junction; side: 0 | 1;
  /** 兩條線，依 j.lines 的順序 */ defs: [LineDef, LineDef];
  /** 另一條線自己的班表 */ other: Plan;
  link: LinkSave; through: Through | null;
  /** 兩條線都達成全部基本目標 */ ready: boolean;
  /** 和計算工作一起送出；沒有直通車時沒有 */ job?: LinkJob;
  build(): void; remove(): void; run(): void; stop(): void;
  change(fn: (t: Through) => Through): void;
  /** 復原上一步用：直接換回之前的設定 */ restore(t: Through | null): void;
  finish(): void;
}
/** 這條線上的跨線橫渡線。直通車存在整座城市的進度裡，不放進路線自己的班表。done：這條線的目標都達成了；free：全部開放；onChange 在改動前收到舊的設定；onGone 在拆掉時呼叫 */
export function useJunction(def: LineDef, done: boolean, free: boolean, onChange: (old: Through | null) => void, onGone: () => void): Cross | null {
  const [fixed] = useState(() => {
    const j = junctions().find((x) => x.lines.includes(def.id));
    if (!j) return null;
    const side = sideOfLine(j, def.id), far = LINES[j.lines[1 - side]]!;
    return { j, side, far, defs: j.lines.map((id) => LINES[id]!) as [LineDef, LineDef], other: cityNow().lines[far.id]?.plan ?? far.level.start };
  });
  const [link, setLink] = useState<LinkSave>(() => (fixed && cityNow().links[fixed.j.id]) ?? NONE), now = useRef(link), { through } = link;
  const job = useMemo((): LinkJob | undefined => (fixed && through ? { junction: fixed.j.id, other: fixed.other, through } : undefined), [fixed, through]);
  if (!fixed) return null;
  const { j, side, defs, other, far } = fixed; // 停開後兩條線都重算：可能在這條線算完之前就離開
  const put = (patch: Partial<LinkSave>) => { const old = now.current; now.current = { ...old, ...patch }; setLink(now.current); keepLink(j.id, now.current); if (old.through && !now.current.through) j.lines.forEach(resettle); };
  const swap = (t: Through | null) => { const old = now.current.through; if (t !== old && now.current.built) { onChange(old); put({ through: t }); } };
  return {
    j, side, defs, other, link, through, job, ready: free || (done && junctionReady({ ...j, lines: [far.id, far.id] })),
    build: () => put({ built: true }), remove: () => { put({ built: false, through: null }); onGone(); },
    run: () => swap(newThrough(j)), stop: () => swap(null), change: (fn) => { if (now.current.through) swap(fn(now.current.through)); },
    restore: (t) => { if (now.current.built) put({ through: t }); }, finish: () => put({ done: true }),
  };
}

/** 沒有直通車時的成效，用來比較。同一對班表只算一次 */
const known = new Map<string, LinkStat>();
export function useBefore(line: LineId, own: Plan, cross: Cross | null, wanted: boolean): LinkStat | null {
  const [, bump] = useState(0), job = wanted && cross ? { junction: cross.j.id, other: cross.other, through: { ...newThrough(cross.j), rate: 0 } } : null, key = job ? linkedKey(line, own, 'am', job) : '', old = known.get(key) ?? null;
  useEffect(() => {
    if (!job || old) return;
    return evaluateOnce(line, own, job, ({ stat }) => { if (stat) { known.set(key, stat); bump((v) => v + 1); } });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return old;
}
