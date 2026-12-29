import { HOUR } from './params.ts';
import type { Flow, Ride } from './live.ts';

/** 快車追過慢車的一刻。at 是快車通過這一站的時刻，每小時重複 */
export interface Overtake { i: number; at: number; slow: Ride; fast: Ride }
const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR;

/** 在 i 站待避時被同方向的快車追過；沒有發生是 null。dir 是要先看的方向 */
export function overtakeAt(flow: Flow, i: number, dir: number): Overtake | null {
  const all = flow.rides.filter((r) => r.aside.includes(i)).flatMap((slow) => {
    const s = slow.run.find((x) => x.i === i)!;
    return flow.rides.flatMap((fast): Overtake[] => {
      const f = fast.dir === slow.dir && fast.service !== slow.service ? fast.run.find((x) => x.i === i) : undefined;
      // 慢車先到、後走，快車在中間走掉
      return f && mod(f.arr - s.arr) + (f.dep - f.arr) < s.dep - s.arr && mod(f.arr - s.arr) > 0 ? [{ i, at: mod(f.dep), slow, fast }] : [];
    });
  });
  return all.sort((a, b) => Number(b.slow.dir === dir) - Number(a.slow.dir === dir) || Number(b.fast.run.find((x) => x.i === i)!.stops === false) - Number(a.fast.run.find((x) => x.i === i)!.stops === false) || a.at - b.at)[0] ?? null;
}
