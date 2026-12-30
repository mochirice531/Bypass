import { tripTime } from '../src/core/schedule.ts';
import { HOUR } from '../src/core/params.ts';
import { perHour } from '../src/core/timetable.ts';
import type { Departs, Hardware, Line, Plan, Service } from '../src/core/types.ts';
import { AIRPORT, HINENO, KINDS, NARA, NISHI, RING, SAKURAJIMA, WAKAYAMA, type Kind } from '../src/data/lines/JO.ts';

/** M31 試作版把五格換成班表的方法，原樣留著，只給 ring.test.ts 檢查當時的試算結果。遊戲用的是 src/data/lines/JO.ts 的 planOf */
const total = (l: number[]) => l.reduce((a, b) => a + b, 0);
/** 【一輪幾秒】【一輪幾格】現實以 15 分鐘為一個循環 */
const ROUND = 900;
/** 【快車接在慢車後面，多隔幾秒】 */
const AFTER = 120;
/** 【兩個方向錯開幾秒】 */
const BACK = 60;
/** 【在分岔站多留幾秒】快車開進環之前 */
const JOIN = 25;
/** 沒開進環的車，每輪每個端點至少補一班；桜島與奈良一輪兩班，另外有一班只到日根野 */
const LOCAL: Record<Exclude<Kind, 'L'>, number> = { A: 1, W: 1, N: 2, S: 2 };

const hardware: Hardware = { points: { 0: 'x' }, passing: [], platform: [], quad: [], long: false, depot: [0, NISHI, 19, HINENO, WAKAYAMA, AIRPORT, NARA, SAKURAJIMA] };
const fast = (k: Kind) => KINDS[k].skip.length > 0;

/** 五格換成班表。同一種車放好幾格時是同一個車種；沒開進環的端點，系統補上只到天王寺（桜島是西九条）的車 */
export function trialPlan(slots: Kind[], line: Line): Plan {
  const wide = slots.map((k, i) => (fast(k) && !fast(slots[(i + slots.length - 1) % slots.length]) ? AFTER : 0)), rest = Math.floor((ROUND - total(wide)) / slots.length);
  const at = {} as Record<Kind, number[]>, hour = (l: number[], by: number) => [0, 1, 2, 3].flatMap((q) => l.map((t) => (((t + by + q * ROUND) % HOUR) + HOUR) % HOUR)).sort((a, b) => a - b);
  let t = 0;
  slots.forEach((k, i) => { t += wide[i]; (at[k] ??= []).push(t); t += rest; });
  const make = (id: string, name: string, color: string, from: number, to: number, skip: number[], departs: Departs, auto: boolean): Service => ({ id, name, color, from, to, skip, departs, auto });
  const ride = (from: number, to: number) => tripTime(line, make('', '', '', from, to, [], [[], []], false), line.params!) + JOIN;
  const services = (Object.keys(at) as Kind[]).map((k) => {
    const { name, color, to, skip } = KINDS[k];
    // 往回開的車，要接上別的車留在環上的那一格：從進入環的那一站往回算
    const early = k === 'L' ? 0 : k === 'S' ? ride(NISHI, SAKURAJIMA) - ride(NISHI, RING[1]) + JOIN : ride(RING[1], to);
    return make(k, name, color, 0, to, skip, [hour(at[k], 0), hour(at[k], BACK - early)], false);
  });
  const fill = (id: string, k: Kind, from: number, to: number, n: number) => { if (n > 0) services.push(make(id, `${KINDS[k].name}（不進環）`, KINDS[k].color, from, to, [], perHour(4 * n), true)); };
  for (const k of ['A', 'W', 'N', 'S'] as const) fill(k.toLowerCase(), k, k === 'S' ? NISHI : RING[1], KINDS[k].to, LOCAL[k] - (at[k]?.length ?? 0));
  services.push(make('d', '只到日根野', '#8A8378', RING[1], HINENO, [], perHour(4), true));
  return { services, hardware };
}
