import type { Wave } from './events.ts';
import type { LineId } from './line.ts';

/**
 * 車站關閉：列車過站不停，原本要進這一站的人改走到附近的車站，也可以是別條線的車站。
 * 人數不會憑空多出或消失：原本多少人，就照比例分到各站，走得越遠越晚到。
 */
export interface Closing {
  line: LineId; i: number;
  /** 寫在任務卡上的站名 */ name: string;
  /** 改去哪裡：[路線, 站, 佔幾成, 走幾分鐘]，合計 1 */ to: [LineId, number, number, number][];
}
/** 一批同時散場的人：share 是 [站, 佔幾成, 晚幾分鐘] */
export interface Crowd { line: LineId; people: number; time: [number, number, number]; share: [number, number, number][] }

const M = 60;
/** 這條線各站實際湧入的人潮。同一批人走到同一站的合成一波，時間取平均 */
export function wavesOf(id: LineId, crowds: Crowd[], shut?: Closing): Wave[] {
  return crowds.flatMap(({ line, people, time: [from, peak, to], share }) => {
    const sum = new Map<number, { part: number; late: number }>();
    const add = (i: number, part: number, late: number) => { const old = sum.get(i) ?? { part: 0, late: 0 }; sum.set(i, { part: old.part + part, late: old.late + part * late }); };
    for (const [i, part, late] of share) {
      if (shut && line === shut.line && i === shut.i) { for (const [l, k, v, walk] of shut.to) if (l === id) add(k, part * v, late + walk); }
      else if (line === id) add(i, part, late);
    }
    return [...sum].map(([i, { part, late }]) => { const by = Math.round((late / part) * 2) / 2; return { i, people: Math.round(people * part), from: (from + by) * M, peak: (peak + by) * M, to: (to + by) * M }; });
  });
}
/** 關閉的站在這條線上時，平常的旅客也改到同一條線的鄰站：[站, 佔幾成] */
export const nearOf = (id: LineId, { line, i, to }: Closing) => {
  const own = to.filter(([l]) => l === id && line === id), all = own.reduce((a, [, , v]) => a + v, 0);
  return own.length ? { i, near: own.map(([, k, v]): [number, number] => [k, v / all]) } : null;
};
