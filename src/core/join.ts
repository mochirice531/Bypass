import type { LineDef, Template } from '../data/line.ts';
import { MAX_SERVICES } from './edit.ts';
import type { Plan, Service } from './types.ts';

/** 第幾級做完以後，支線可以接進來；沒有分成兩份的路線是 null */
export const joinAt = (def: LineDef): number | null => { const k = def.course.goals.findIndex((g) => g.joined); return k < 0 ? null : k; };
/** 支線的端點：只有本線時沒有這一站 */
const endsOf = (def: LineDef) => (def.early ? def.routes?.map((r) => r.end).filter((i) => i >= def.early!.base.stations.length) ?? [] : []);
/** 班表裡有沒有車開進支線 */
export const reaches = (def: LineDef, p: Plan) => p.services.some((s) => s.to >= (def.early?.base.stations.length ?? 0));

/**
 * 支線接進來：玩家的班表照舊，加上支線原有的設施與一種開往支線的車。def 是接進來以後的路線。
 * 原本只能先開到分岔站的車種，改成開到底。車種已經滿了就不加，由玩家自己換。已經接過的不變。
 */
export function joinPlan(def: LineDef, p: Plan): Plan {
  if (!def.early || reaches(def, p)) return p;
  const old = def.early.templates as Record<string, Omit<Service, 'id'>>, own = def.level.start, fresh = own.services.filter((s) => endsOf(def).includes(s.to) && !p.services.some((v) => v.id === s.id));
  const longer = p.services.map((s) => { const k = s.id.replace(/\d+$/, '') as Template, t = def.templates[k as keyof LineDef['templates']]; return t && old[k] && t.to !== old[k].to && s.to === old[k].to ? { ...s, to: t.to, skip: t.skip } : s; });
  return { ...p, services: [...longer, ...(longer.some((s) => endsOf(def).includes(s.to)) ? [] : fresh.slice(0, Math.max(0, MAX_SERVICES - longer.length)))], hardware: { ...p.hardware, points: { ...own.hardware.points, ...p.hardware.points } } };
}

/** 開局的軌道改過以後，舊進度也換成新的：玩家自己蓋的留著，原本就有的照新的開局。已經換過的不變 */
export function refit(def: LineDef, p: Plan): Plan {
  const now = def.level.start.hardware, hw = p.hardware, both = (a: number[], b: number[]) => [...new Set([...a, ...b])].sort((x, y) => x - y);
  if (!def.was || now.platform.every((i) => hw.platform.includes(i))) return p;
  const own = Object.fromEntries(Object.entries(hw.points).filter(([k, v]) => def.was![+k] !== v));
  return { ...p, hardware: { ...hw, points: { ...now.points, ...own }, passing: both(hw.passing, now.passing), platform: both(hw.platform, now.platform) } };
}
