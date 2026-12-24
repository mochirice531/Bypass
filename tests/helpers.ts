import type { Plan, Points, Service } from '../src/core/types.ts';
import { evaluate } from '../src/core/evaluate.ts';
import { judge } from '../src/core/goals.ts';
import { PARAMS } from '../src/core/params.ts';
import { perHour } from '../src/core/timetable.ts';
import { TEMPLATES } from '../src/data/level.ts';
import { level, packed as line } from './packed.ts';

export const n = line.stations.length;
export const only = (...stops: number[]) => Array.from({ length: n }, (_, i) => i).filter((i) => !stops.includes(i));
export const svc = (t: keyof typeof TEMPLATES, { perHour: n, ...patch }: Partial<Service> & { perHour?: number } = {}): Service => ({ id: t, ...TEMPLATES[t], departs: perHour(n ?? { full: 8, short: 4, express: 2 }[t]), ...patch });
export const plan = (services: Service[], passing: number[] = []): Plan => ({ services, hardware: { ...level.start.hardware, passing } });
export const gear = (p: Plan, points: Record<number, Points>, depot = p.hardware.depot): Plan => ({ ...p, hardware: { ...p.hardware, points: { ...p.hardware.points, ...points }, depot } });
export const run = (p: Plan) => { const r = evaluate(line, level, p, PARAMS); return { r, v: judge(line, level, p, r) }; };
