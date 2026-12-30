import type { Plan } from './types.ts';
import { freeName } from './edit.ts';
import type { LineSpec, Template } from '../data/line.ts';

/** 車種多的路線，停得越少的排在越上面，區間車在最下面 */
const rank = (s: { id: string; skip: number[] }) => (s.id.startsWith('short') ? -1 : s.skip.length);
/** 加一種車：名稱與顏色不重複；花紋不同就算不同 */
export function withService({ templates, extraColors }: Pick<LineSpec, 'templates' | 'extraColors'>, p: Plan, type: Template): { plan: Plan; id: string } {
  const t = templates[type];
  // 兩半一起加，彼此接著排
  if (t.mate && !p.services.some((s) => s.id === t.mate || s.id === type)) {
    const both = ([type, t.mate] as Template[]).map((id) => ({ ...templates[id], id, name: freeName(templates[id].name, p.services.map((s) => s.name)) })), at = p.services.findIndex((s) => rank(s) < rank(both[0]));
    return { id: type, plan: { ...p, services: at < 0 ? [...p.services, ...both] : [...p.services.slice(0, at), ...both, ...p.services.slice(at)] } };
  }
  const color = p.services.some((s) => s.color === t.color && s.pattern === t.pattern) ? extraColors.find((c) => !p.services.some((s) => s.color === c)) ?? t.color : t.color;
  let k = p.services.filter((s) => s.id.replace(/\d+$/, '') === type).length; while (p.services.some((s) => s.id === (k ? `${type}${k}` : type))) k++;
  const id = k ? `${type}${k}` : type, one = { ...t, id, name: freeName(t.name, p.services.map((s) => s.name)), color }, at = p.services.findIndex((s) => rank(s) < rank(one));
  if (Object.keys(templates).length > 3) return { id, plan: { ...p, services: at < 0 ? [...p.services, one] : [...p.services.slice(0, at), one, ...p.services.slice(at)] } };
  return { id, plan: { ...p, services: type === 'short' ? [one, ...p.services] : [...p.services, one] } };
}
