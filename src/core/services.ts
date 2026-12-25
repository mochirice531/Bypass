import type { Plan } from './types.ts';
import { freeName } from './edit.ts';
import type { LineSpec, Template } from '../data/line.ts';

/** 加一種車：名稱與顏色不重複 */
export function withService({ templates, extraColors }: Pick<LineSpec, 'templates' | 'extraColors'>, p: Plan, type: Template): { plan: Plan; id: string } {
  const t = templates[type], color = p.services.some((s) => s.color === t.color) ? extraColors.find((c) => !p.services.some((s) => s.color === c)) ?? t.color : t.color;
  let k = p.services.filter((s) => s.id.startsWith(type)).length; while (p.services.some((s) => s.id === (k ? `${type}${k}` : type))) k++;
  const id = k ? `${type}${k}` : type, one = { ...t, id, name: freeName(t.name, p.services.map((s) => s.name)), color };
  return { id, plan: { ...p, services: type === 'short' ? [one, ...p.services] : [...p.services, one] } };
}
