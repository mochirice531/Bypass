import { useEffect, useRef } from 'react';
import type { Assignment, Line, Plan } from '../core/types.ts';
import { calm } from './clock.ts';
import { busiest, hidden, lookTo, touched } from './shape.ts';

/** 改班次或加開車之後，那種車最擠的一段不在畫面上時，把路線圖移過去；畫面上看得到就不動 */
export function useFollow({ main, line, plan, shown, side, on }: { main: React.RefObject<HTMLElement | null>; line: Line; /** 玩家正在改的班表 */ plan: Plan; /** 算好的班表；還在算時是 null */ shown: Plan | null; side: Assignment | null; on: boolean }) {
  const last = useRef(plan);
  useEffect(() => {
    if (!shown || !side) return;
    const id = touched(last.current, plan), el = main.current;
    last.current = plan;
    const at = on && id && el ? busiest(line, shown, side, id) : null;
    if (at !== null && hidden(el!, at)) lookTo(el!, at, { center: true, smooth: !calm });
  }, [plan, shown, side, on]); // eslint-disable-line react-hooks/exhaustive-deps
}
