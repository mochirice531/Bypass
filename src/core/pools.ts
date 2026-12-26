import type { Line, Plan, Result, Service } from './types.ts';
import { paramsOf } from './params.ts';
import { fleetBy } from './schedule.ts';

/**
 * 車分成幾批，不能互相代替：桃園機場線的直達車與普通車是不同的列車。
 * 沒有 line.pools 的路線只有一批，結果和原本完全相同。
 */
/** 這種車用第幾批：代號以 fast 開頭的那一批，其餘是另一批 */
export const poolOf = (line: Pick<Line, 'pools'>, s: Pick<Service, 'id'>) => Math.max(0, line.pools?.findIndex((p) => (p.of ? s.id.startsWith(p.of) : true)) ?? 0);
export interface PoolUse { name: string; used: number; all: number }
/** 各批用了幾組 */
export function poolUse(line: Line, plan: Plan, r: Pick<Result, 'trains'>): PoolUse[] {
  if (!line.pools) return [];
  const by = fleetBy(line, plan, r.trains, paramsOf(line));
  return line.pools.map((p, k) => ({ name: p.name, all: p.fleet, used: plan.services.reduce((a, s, n) => a + (poolOf(line, s) === k ? by[n] : 0), 0) }));
}
