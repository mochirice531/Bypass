import type { Hardware, Line, Plan, Points, Service } from '../src/core/types.ts';
import type { Level } from '../src/data/line.ts';
import type { RealFlow } from '../src/data/realFlow.ts';
import { PERIODS } from '../src/data/periods.ts';
import { NETWORK, type LineId } from '../src/data/network.ts';
import { tamsuiXinyi } from '../src/data/tamsuiXinyi.ts';
import { perHour } from '../src/core/timetable.ts';
import { FLOWS as flowO } from '../src/data/flow/O.ts';
import { FLOWS as flowG } from '../src/data/flow/Gx.ts';
import { FLOWS as flowR } from '../src/data/flow/Rx.ts';

/** 測試用的分岔路線：真實客流（早尖峰）加上和前站的距離（公里，維基百科） */
function make(id: LineId, gaps: number[], flows: RealFlow[]): Line {
  const net = NETWORK[id], parent = gaps.map((_, i) => net.parent?.[i] ?? i - 1), km: number[] = [];
  gaps.forEach((g, i) => (km[i] = Math.round(((km[parent[i]] ?? 0) + g) * 100) / 100));
  const { od } = flows.find((f) => f.hour === PERIODS[0].hour)!, sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
  return { id: `test-${id}`, code: id, name: id, name2: id, peakDir: -1, od, parent, stations: gaps.map((_, i) => ({ code: `${i}`, name: net.names[i], en: '', km: km[i], inn: sum(od[i]), out: sum(od.map((r) => r[i])), transfer: null })) };
}
/** 南勢角 0 … 大橋頭 11 … 迴龍 20；三重國小 21（接大橋頭）… 蘆洲 25 */
export const O = make('O', [0, 0.81, 1.08, 1.33, 2.14, 1.58, 1.2, 1.14, 0.8, 0.95, 0.71, 0.66, 1.33, 0.99, 0.87, 1.72, 1.27, 1.02, 1.74, 1.37, 1.4, 1.88, 1.23, 0.83, 0.9, 1.17], flowO);
/** 松山 0 … 七張 16、新店 18；小碧潭 19（接七張） */
export const G = make('G', [0, 1.35, 1.2, 0.94, 0.99, 1.3, 1.26, 0.81, 0.82, 0.76, 0.93, 0.88, 0.9, 1.56, 1.06, 1.15, 0.85, 0.9, 1.11, 1.94], flowG);
/** 廣慈/奉天宮 0 … 北投 21 … 淡水 27；新北投 28（接北投） */
export const Rx = make('R', [...tamsuiXinyi.stations.map((s, i, l) => (i ? s.km - l[i - 1].km : 0)), 1.2], flowR);

export const gear = (points: Record<number, Points>, more: Partial<Hardware> = {}): Hardware => ({ points, passing: [], platform: [], quad: [], long: false, depot: [0], ...more });
/** 每個方向每小時 n 班，每站都停 */
export const svc = (id: string, from: number, to: number, n: number, more: Partial<Service> = {}): Service => ({ id, name: id, color: '#000', from, to, skip: [], departs: perHour(n), auto: true, ...more });
/** 端點都有橫渡線 */
export const ENDS: Record<string, Record<number, Points>> = { O: { 0: 'x', 19: 'x', 24: 'x' }, G: { 0: 'x', 17: 'x', 18: 'x' }, R: { 0: 'x', 26: 'x', 27: 'x' } };
export const both = (n = 10): Plan => ({ services: [svc('hui', 0, 20, n), svc('lu', 0, 25, n)], hardware: gear(ENDS.O) });
export const levelOf = (line: Line, from: number[], to: number[]): Level => ({ start: { services: [], hardware: gear({}) }, fleet: 99, goals: [], extras: [], far: { label: '遠程', from, to }, local: { label: '短程', from: line.stations.map((_, i) => i), max: 99 } });
