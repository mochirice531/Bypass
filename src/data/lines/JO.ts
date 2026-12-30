import { tripTime } from '../../core/schedule.ts';
import { HOUR, PARAMS } from '../../core/params.ts';
import { perHour } from '../../core/timetable.ts';
import type { Departs, Hardware, Line, Plan, Service } from '../../core/types.ts';
import { FLOWS } from '../flow/JO.ts';
import type { Level } from '../line.ts';
import { JO_FORKS, JO_STATIONS } from '../stations/JO.ts';

/** 大阪環狀線，M31 的試作：還沒放進選單，只有 ?ring 的試作頁與測試用到。M32 再改成正式的路線 */
export const RING: [number, number] = [0, 19];
export const OSAKA = 10, NISHI = 13, HINENO = 24, WAKAYAMA = 25, AIRPORT = 26, NARA = 29, SAKURAJIMA = 31;
/** 快車不停的三個小站：野田、芦原橋、今宮 */
export const SMALL = [12, 16, 17];
const params = { ...PARAMS, capacity: 1180, speedKmh: 90, headway: 120, doorRate: 45 };
const total = (l: number[]) => l.reduce((a, b) => a + b, 0);

export const lineAt = (hour: number): Line => {
  const f = FLOWS.find((x) => x.hour === hour)!;
  return { id: `osaka-loop-${hour}`, code: 'O', name: '大阪環狀線', name2: '大阪環状線', ring: RING, bay: [NISHI, RING[1]], peakDir: 1, first: 1, under: [], params, od: f.od, parent: JO_STATIONS.map((_, i) => JO_FORKS[i] ?? i - 1), stations: JO_STATIONS.map((s, i) => ({ ...s, inn: total(f.od[i]), out: total(f.od.map((r) => r[i])) })) };
};

/** 環上的一格可以放哪種車 */
export type Kind = 'L' | 'S' | 'A' | 'W' | 'N';
export const KINDS: Record<Kind, { name: string; end: string; color: string; to: number; skip: number[] }> = {
  L: { name: '環', end: '一直繞', color: '#E5402B', to: RING[1], skip: [] },
  S: { name: '桜島', end: '從西九条離開', color: '#2B63B8', to: SAKURAJIMA, skip: [] },
  A: { name: '関西空港', end: '從天王寺離開', color: '#0A8FC4', to: AIRPORT, skip: SMALL },
  W: { name: '和歌山', end: '從天王寺離開', color: '#E08A00', to: WAKAYAMA, skip: SMALL },
  N: { name: '奈良', end: '從天王寺離開', color: '#2E8B57', to: NARA, skip: SMALL },
};
/** 【一輪幾秒】【一輪幾格】現實以 15 分鐘為一個循環 */
export const ROUND = 900, SLOTS = 5;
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
export function planOf(slots: Kind[], line: Line): Plan {
  const wide = slots.map((k, i) => (fast(k) && !fast(slots[(i + slots.length - 1) % slots.length]) ? AFTER : 0)), rest = Math.floor((ROUND - total(wide)) / slots.length);
  const at = {} as Record<Kind, number[]>, hour = (l: number[], by: number) => [0, 1, 2, 3].flatMap((q) => l.map((t) => (((t + by + q * ROUND) % HOUR) + HOUR) % HOUR)).sort((a, b) => a - b);
  let t = 0;
  slots.forEach((k, i) => { t += wide[i]; (at[k] ??= []).push(t); t += rest; });
  const make = (id: string, name: string, color: string, from: number, to: number, skip: number[], departs: Departs, auto: boolean): Service => ({ id, name, color, from, to, skip, departs, auto });
  const ride = (from: number, to: number) => tripTime(line, make('', '', '', from, to, [], [[], []], false), params) + JOIN;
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

const ring = Array.from({ length: RING[1] }, (_, i) => i);
/**
 * 【門檻】要換車的人、環上最擠 %、三小站平均幾分、內圈被甩出去的人。
 * 規劃時訂的是 6,500、130、10、4,000。那時把繞過天王寺的人拆成兩趟，平均時間偏短，本來就在天王寺下車的人也算成被甩；
 * 現在兩項都算準了，三小站與被甩的人照同樣的鬆緊換算成下面的數字。原本的門檻與算法在 tests/ring.test.ts 仍然檢查。
 */
export const LIMITS = { change: 6500, peak: 130, small: 11.3, thrown: 2000 };
export const level: Level = {
  start: { services: [], hardware }, fleet: 99, goals: [], extras: [],
  far: { label: '郊外到大阪', from: [20, 21, 22, 23, HINENO, WAKAYAMA, AIRPORT, 27, 28, NARA], to: [OSAKA] },
  local: { label: '野田、芦原橋、今宮', from: SMALL, to: ring, max: LIMITS.small },
};
