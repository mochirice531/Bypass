import type { LineDef } from '../data/line.ts';
import { within } from './route.ts';
import type { Plan } from './types.ts';

/** 班次最先卡住的地方：現在一小時有幾班要通過、最多過得了幾班。沒有這種地方的路線是 null */
export function gateOf({ line, gate }: Pick<LineDef, 'line' | 'gate'>, plan: Plan) {
  if (!gate) return null;
  const used = plan.services.filter((s) => within(s, gate.i, line) && within(s, gate.i + 1, line)).reduce((a, s) => a + Math.max(s.departs[0].length, s.departs[1].length), 0);
  return { name: gate.name, used, max: plan.hardware.signal ? gate.quick : gate.max };
}
