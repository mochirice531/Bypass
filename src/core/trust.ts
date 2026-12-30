import type { Level } from '../data/line.ts';
import type { Hardware, Line, Points } from './types.ts';
import { parentOf } from './route.ts';

/**
 * 建設額度：完成目標、疏運與進階要求後，市議會核准你最多能蓋多少。蓋設施佔用額度，拆除就空出來。
 * 總額只會增加，之後解鎖新路線看的是總額（earned），和用掉多少無關。
 * 佔多少依施工影響多少旅客而定：愛用的人越多、越靠近市區，動工越難。
 */
/** 【額度的名稱與單位】畫面上都用這兩個字 */
export const FUND = { name: '建設額度', unit: '億' };
/** 金額的寫法，例如「3 億」 */
export const money = (v: number) => `${v} ${FUND.unit}`;
/** 【疏運幾顆星，累計增加多少額度】索引是星數 */
export const STAR_PAY = [0, 1, 1, 2];
export const COST = {
  passing: 1, // 【待避線的基本費用】
  crossover: 1, // 【橫渡線的基本費用】
  siding: 3, // 【袋狀軌的基本費用】
  platform: 2, // 【待避線改建成多月台再加的費用】
  quad: 2, // 【每一區間增建軌道的基本費用】
  long: 6, // 【加長月台與車輛的費用】全線一起改
  signal: 6, // 【號誌更新的費用】全線一起改
  busy: [0.75, 1.5], // 【人流分界】平均人流的幾倍以上，加 1、再加 1
  under: 1, // 【地下施工的加價】
};

export type Work = 'passing' | 'platform' | 'quad' | 'long' | 'signal' | 'crossover' | 'siding';
export interface Price { total: number; base: number; busy: number; under: number }

const folk = (line: Line, i: number) => line.busy?.[i] ?? line.stations[i].inn + line.stations[i].out;
const mean = (line: Line) => line.stations.reduce((a, _, i) => a + folk(line, i), 0) / line.stations.length;

/** at：車站，或區間（k 站到 k+1 站，有支線時是 k+1 站的上游到 k+1 站） */
export function price(line: Line, work: Work, at: number): Price {
  const base = COST[work];
  if (work === 'long' || work === 'signal' || work === 'platform') return { total: base, base, busy: 0, under: 0 };
  const between = work !== 'passing', v = (between ? (folk(line, parentOf(line, at + 1)) + folk(line, at + 1)) / 2 : folk(line, at)) / mean(line);
  const busy = COST.busy.filter((x) => v >= x).length, under = (between ? [parentOf(line, at + 1), at + 1] : [at]).every((i) => line.under?.includes(i)) ? COST.under : 0;
  return { total: base + busy + under, base, busy, under };
}

const kind = (v: Points): Work => (v === 'siding' ? 'siding' : 'crossover');

/** 比開局多蓋的設備。開局就有的不算錢，拆了再蓋回來也不算 */
export function works(line: Line, start: Hardware, hw: Hardware): { work: Work; at: number; cost: number }[] {
  const out: { work: Work; at: number; cost: number }[] = [], add = (work: Work, at: number) => out.push({ work, at, cost: price(line, work, at).total });
  hw.passing.filter((i) => !start.passing.includes(i)).forEach((i) => add('passing', i));
  hw.platform.filter((i) => !start.platform.includes(i)).forEach((i) => add('platform', i));
  hw.quad.filter((i) => !start.quad.includes(i)).forEach((i) => add('quad', i));
  for (const [k, v] of Object.entries(hw.points)) { const old = start.points[+k]; if (!old || kind(old) !== kind(v)) add(kind(v), +k); }
  if (hw.long && !start.long) add('long', 0);
  if (hw.signal && !start.signal) add('signal', 0);
  return out;
}
export const spentOn = (line: Line, start: Hardware, hw: Hardware) => works(line, start, hw).reduce((a, w) => a + w.cost, 0);

/** 額度總額：目標、疏運（看幾顆星）、進階要求。不能改建的路線用不到額度 */
export const earned = (level: Level, best: number, grades: number[], extra: number) =>
  level.fixed ? 0 : level.goals.slice(0, best).reduce((a, g) => a + g.trust, 0) + grades.reduce((a, g) => a + STAR_PAY[g], 0) + extra;
/** 全部拿滿是多少 */
export const mostTrust = (level: Level, surges: number) => earned(level, level.goals.length, new Array<number>(surges).fill(3), level.extras.length);
