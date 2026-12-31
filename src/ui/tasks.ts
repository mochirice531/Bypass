import { checks, object, whole } from '../core/check.ts';
import type { Task } from '../core/task.ts';
import type { Plan } from '../core/types.ts';
import type { LineDef, LineId } from '../data/line.ts';
import { baseOf, LINES } from '../data/lines/index.ts';
import { fromSlots } from '../data/lines/JO.ts';
import { isOwn, systemOf } from '../data/network.ts';
import { ownLine } from '../data/own.ts';
import { openTask, packTask } from '../data/taskFile.ts';
import { TASKS } from '../data/tasks.ts';
import { SLOTS } from './box.ts';
import { giveFile, register } from './own.ts';
import { learned, saveOf, saving } from './save.ts';

/** 一題的進度。官方挑戰只存進度，題目用程式裡的 */
export interface Quest {
  task: Task; slots: (Plan | null)[]; at: number;
  /** 交卷幾次沒過 */ tries: number; /** 看過出題者的提示：1 是用了多少，2 是完整解法 */ seen: 0 | 1 | 2;
  won: { plan: Plan; fleet: number } | null;
  /** 自己出的 */ mine: boolean; /** 遊戲更新後，出題者的解法過不了 */ cold: boolean;
}
const KEY = 'bypass-tasks', begin = (task: Task, mine = false): Quest => ({ task, slots: [task.start, null, null], at: 0, tries: 0, seen: 0, won: null, mine, cold: false });
let list: Quest[] | null = null;
/** 題目裡的自製路線只登錄，不放進「我的路線」 */
export const lineFor = (t: Task): LineDef => { if (t.draft && !LINES[t.line]) register(t.line as `u-${string}`, ownLine(t.draft)); return baseOf(t.line, t.joined); };
function progress(task: Task, x: Record<string, unknown>): Quest {
  const def = lineFor(task), { plan } = checks(def), /** 環狀線由五格重新排 */ read = (p: unknown): Plan | null => (!plan(p) ? null : def.line.ring ? fromSlots(p as Plan) : (p as Plan)), first = begin(task, x.mine === true), slots = Array.isArray(x.slots) ? SLOTS.map((_, k) => read((x.slots as unknown[])[k])) : first.slots, w = object(x.won) ? x.won : {}, won = read(w.plan);
  if (!slots.some(Boolean)) slots[0] = task.start;
  return { ...first, slots, at: whole(x.at, 0, 2) && slots[x.at] ? x.at : slots.findIndex(Boolean), tries: whole(x.tries, 0, 9999) ? x.tries : 0, seen: x.seen === 1 || x.seen === 2 ? x.seen : 0, won: won && whole(w.fleet, 0, 9999) ? { plan: won, fleet: w.fleet } : null, cold: x.cold === true };
}
/** 壞掉的略過，其他照常讀進來 */
function read(text: string | null): Quest[] {
  let x: unknown; try { x = text && JSON.parse(text); } catch { x = null; }
  const l = object(x) && x.kind === KEY && Array.isArray(x.tasks) ? x.tasks.filter(object) : [];
  const own = l.flatMap((v) => { if (!object(v.task)) return []; const r = openTask(v.task); return 'error' in r ? [] : [progress(r.task, v)]; });
  return [...own, ...TASKS.map((t) => { const v = l.find((o) => o.id === t.id); return v ? progress(t, v) : begin(t); })];
}
export function quests(): Quest[] { if (!list) { let t: string | null = null; try { if (saving) t = localStorage.getItem(KEY); } catch { /* 讀不到就從頭開始 */ } list = read(t); } return list; }
/** 小實驗：不在清單裡，也不存進度。只能用網址打開 */
let trial: Quest | null = null;
export function openTrial(def: LineDef, task: Task): string { register(def.id as `u-${string}`, def); trial = begin(task); return task.id; }
export const quest = (id: string) => (trial?.task.id === id ? trial : quests().find((q) => q.task.id === id));
export const official = (id: string) => TASKS.some((t) => t.id === id);
function save(l: Quest[]): boolean {
  list = l; if (!saving) return true;
  const tasks = l.flatMap(({ task, ...q }): object[] => (official(task.id) ? (q.tries || q.won || q.slots.some((p, k) => p && (k || p !== task.start)) ? [{ id: task.id, ...q }] : []) : [{ task, ...q }]));
  try { localStorage.setItem(KEY, JSON.stringify({ kind: KEY, v: 1, tasks })); return true; } catch { return false; }
}
export const keepQuest = (id: string, patch: Partial<Quest>) => trial?.task.id === id ? !!(trial = { ...trial, ...patch }) : save(quests().map((q) => (q.task.id === id ? { ...q, ...patch } : q)));
/** 收到的題目：已經有同一題就沿用進度 */
export function addTask(task: Task, mine: boolean): boolean { lineFor(task); return quest(task.id) ? true : save([begin(task, mine), ...quests()]); }
export const dropTask = (id: string) => save(quests().filter((q) => q.task.id !== id));
/** 【第一題】學完新手教學就能玩，其他的完成那條線的基本目標後開放 */
export const FIRST = 'o-r1';
export const opened = (t: Task) => !official(t.id) || cleared(t.line) || (t.id === FIRST && learned());
/** 有沒有完成那條線的基本目標 */
export const cleared = (id: LineId) => { if (isOwn(id)) return true; const p = saveOf(systemOf(id)).lines[id]; return !!p && (p.all || p.best >= LINES[id]!.course.goals.length); };
export const exportTask = (t: Task) => giveFile(packTask(t), `題目-${t.title}`);

/** 印章：還沒解開的只有虛線的框；看過解法的換成空心 */
export function stamp(title: string, fleet: number | null, seen: number, unit = '組'): string {
  const done = fleet !== null, open = !done || seen > 0, c = done ? '#B3261E' : '#8C877E', ink = open ? c : '#fff';
  /* 六個字以上分成兩行，才不會超出圓圈 */
  const w = [...title], lines = w.length > 5 ? [w.slice(0, Math.ceil(w.length / 2)), w.slice(Math.ceil(w.length / 2))] : [w], size = Math.min(15, 66 / Math.max(1, ...lines.map((l) => l.length))), esc = (l: string[]) => l.map((c) => c.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`)).join('');
  return `<g transform="rotate(-9 52 52)" font-family='"Noto Sans TC Variable","Noto Sans TC","Microsoft JhengHei",sans-serif' text-anchor="middle"><circle cx="52" cy="52" r="47" fill="${open ? '#fff' : c}" stroke="${c}" stroke-width="3.500"${done ? '' : ' stroke-dasharray="6 5"'}/><circle cx="52" cy="52" r="40.500" fill="none" stroke="${ink}" stroke-width="1.200"/>${lines.map((l, k) => `<text x="52" y="${lines.length > 1 ? 36 + k * 16 : 46}" font-size="${size.toFixed(1)}" font-weight="800" fill="${ink}">${esc(l)}</text>`).join('')}<text x="52" y="${lines.length > 1 ? 73 : 69}" font-size="${done ? 19 : 12}" font-weight="800" fill="${ink}">${done ? `${fleet} ${unit}` : '還沒解開'}</text></g>`;
}
