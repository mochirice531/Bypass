import type { LineDef, LineId } from '../data/line.ts';
import { jointReady } from '../core/joint.ts';
import { JOINTS_EVENTS, type JointEvent } from '../data/joint.ts';
import { LINES, UNLOCK } from '../data/lines/index.ts';
import { SYNCS, type SyncTask } from '../data/sync.ts';
import { JUNCTIONS, type Junction } from '../data/junctions.ts';
import { mostTrust, spentOn } from '../core/trust.ts';
import { waitOf } from '../core/goals.ts';
import { figuresOf } from '../core/ringGoals.ts';
import { fmt } from './text.ts';
import type { Plan, Result } from '../core/types.ts';
import { cityNow, defOf, fundOf, othersTrust, systemNow, type CitySave, type Summary } from './save.ts';

/** 這個系統做好的路線，由上到下 */
export const built = () => systemNow().order.filter((id) => LINES[id]);
/** 這個系統的城市事件 */
export const joints = () => JOINTS_EVENTS.filter((e) => e.lines.every((id) => built().includes(id)));

/** 這個系統的同時發車 */
export const syncs = () => SYNCS.filter((t) => t.lines.every((id) => built().includes(id)));
export const syncOpen = (t: SyncTask) => t.lines.every(lineDone);

/** 還差幾億才能玩；0 表示已經開放 */
export const lacks = (id: LineId) => Math.max(0, (UNLOCK[id] ?? 0) - (UNLOCK[id] ? othersTrust(id) : 0));
/** 現在能玩的路線，由上到下 */
export const playable = () => built().filter((id) => !lacks(id));

/** 一條線有幾級基本目標、做到幾級 */
export const goalsOf = (id: LineId) => ({ best: cityNow().lines[id]?.best ?? 0, all: LINES[id]!.course.goals.length });
export const lineDone = (id: LineId) => { const g = goalsOf(id); return g.best >= g.all; };
/** 兩條線都達成全部基本目標，城市事件才開放 */
export const jointOpen = (e: JointEvent) => jointReady(cityNow(), e, (id) => LINES[id]?.course.goals.length);
/** 這個系統的跨線橫渡線 */
export const junctions = () => JUNCTIONS.filter((j) => j.lines.every((id) => built().includes(id)));
/** 兩條線都達成全部基本目標，才能蓋跨線橫渡線 */
export const junctionReady = (j: Junction, save = cityNow()) => j.lines.every((id) => (save.lines[id]?.best ?? 0) >= LINES[id]!.course.goals.length);
/** 一條線還能用幾億，已扣掉跨線橫渡線佔的。free：全部開放時給滿 */
export function roomOf(id: LineId, free = false, save: CitySave = cityNow()): number {
  const def = defOf(id, save), p = save.lines[id], dues = JUNCTIONS.reduce((a, j) => a + (j.lines.includes(id) && save.links[j.id]?.built ? j.cost[j.lines.indexOf(id)] : 0), 0);
  return (free || p?.all ? mostTrust(def.course, def.events.length) : fundOf(def, save)) - (p ? spentOn(def.line, def.level.start.hardware, p.plan.hardware) : 0) - dues;
}
/** 開局的路線與城市事件都完成，就是完成這個系統 */
export const opening = () => built().filter((id) => !UNLOCK[id]);
export const jointsDone = () => joints().filter((e) => cityNow().joint[e.id]).length + syncs().filter((t) => cityNow().sync?.[t.id]?.done).length;
export const cityDone = () => opening().every(lineDone) && jointsDone() >= systemNow().finale;

/** 早尖峰的結果整理成現況 */
export const sumOf = (def: LineDef, { result }: { plan: Plan; result: Result }, blocked: unknown): Summary => ({ peak: Math.round(result.peak?.value ?? 0), reserve: Math.max(0, def.level.fleet - result.fleet), ok: !blocked, ...(def.meets && { wait: Math.round(waitOf(def.line, result) * 10) / 10 }), ...(result.ring && { peak: figuresOf(def.line, def.level, result).peak, change: Math.round(result.ring.change) }) });
/** 一條線現在的狀況：多數路線看最擠多少，人少的路線看轉乘要等多久 */
export function stateOf(def: LineDef, sum?: Summary): { name: string; value: string; bad: boolean } {
  if (sum && !sum.ok) return { name: '', value: '班表待修', bad: true };
  if (!sum && !def.level.start.services.length) return { name: '', value: '還沒有班表', bad: false };
  if (def.meets) return { name: '轉乘等', value: `${(sum?.wait ?? def.opening).toFixed(1)} 分`, bad: false };
  if (def.change) return { name: '要換車', value: `${fmt(sum?.change ?? def.change)} 人`, bad: false };
  const peak = sum?.peak ?? def.opening;
  return { name: '最擠', value: `${peak}%`, bad: peak > 150 };
}
const now = (id: LineId) => { const s = stateOf(defOf(id), cityNow().lines[id]?.sum); return s.name ? `現在${s.name} ${s.value}` : s.value; };
/** 這條線增加 pay 億、又（done）剛完成全部目標後，會多開放什麼。要在存檔之前呼叫 */
export function opens(id: LineId, pay: number, done: boolean): string[] {
  const lines = built().filter((x) => x !== id && lacks(x) > 0 && lacks(x) <= pay).map((x) => `新路線：${LINES[x]!.line.name}開放了。`);
  const events = done ? joints().filter((e) => e.lines.includes(id) && !cityNow().joint[e.id] && e.lines.every((x) => x === id || lineDone(x))) : [];
  const sync = done ? syncs().filter((t) => t.lines.includes(id) && !cityNow().sync?.[t.id]?.done && t.lines.every((x) => x === id || lineDone(x))) : [];
  const links = done ? junctions().filter((j) => j.lines.includes(id) && !cityNow().links[j.id]?.built && j.lines.every((x) => x === id || lineDone(x))) : [];
  return [...lines, ...events.map((e) => `城市事件：${e.name}可以挑戰了。`), ...sync.map((t) => `城市任務：${t.station}的${t.name}可以排了。`), ...links.map((j) => `跨線橫渡線：${j.name}可以蓋了。`)];
}
/** 只推薦一條線，並說明理由：第一次玩、離城市事件最近的、還沒玩過的、最擠的 */
export function recommend(): { id: LineId; why: string } | null {
  const { lines } = cityNow(), open = playable(), left = open.filter((id) => (lines[id]?.best ?? 0) < LINES[id]!.course.goals.length), peak = (id: LineId) => LINES[id]!.meets ? 0 : lines[id]?.sum?.peak ?? defOf(id).opening;
  const { first, tutorial } = systemNow();
  if (tutorial && !Object.keys(lines).length && open.includes(first)) return { id: first, why: '第一次玩，從這條開始。' };
  const near = joints().filter((e) => !cityNow().joint[e.id]).flatMap((e) => e.lines.filter((id) => left.includes(id) && e.lines.every((x) => x === id || lineDone(x))).map((id) => ({ id, why: `再完成這條，就能挑戰城市事件「${e.name}」。` })))[0];
  if (near) return near;
  const fresh = left.filter((id) => !lines[id]).sort((a, b) => peak(b) - peak(a))[0];
  if (fresh) return { id: fresh, why: `還沒玩過，${now(fresh)}。` };
  const worst = [...left].sort((a, b) => peak(b) - peak(a))[0];
  return worst ? { id: worst, why: `還有 ${LINES[worst]!.course.goals.length - lines[worst]!.best} 級目標沒完成，${now(worst)}。` } : null;
}
