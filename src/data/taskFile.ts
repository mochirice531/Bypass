import { BOX, fleetRange, type Tune } from '../core/box.ts';
import { checks, object, whole } from '../core/check.ts';
import { awake } from '../core/day.ts';
import { breaks, kindsOf, RING_PERIODS, TASK, type Limits, type Need, type Task } from '../core/task.ts';
import type { Plan } from '../core/types.ts';
import { LIMITS, openDraft } from './file.ts';
import type { LineDef, LineId } from './line.ts';
import { baseOf, LINES } from './lines/index.ts';
import { fromSlots } from './lines/JO.ts';
import { isOwn, type OwnId } from './network.ts';
import { ownLine, revOf, SHOP, type Draft } from './own.ts';
import { PERIODS, type PeriodId } from './periods.ts';

/** 題目檔（也是 .bypass.json）。內建路線的題目可以縮成一段連結 */
export const TASK_FILE = { kind: 'bypass-task', v: 1 } as const;
export const packTask = (t: Task) => JSON.stringify({ ...TASK_FILE, task: t });
/** 題目裡的自製路線：代號由內容決定，不會和玩家自己正在編輯的那一條混在一起 */
export const taskDraft = (d: Draft): Draft => { const x = { ...d, id: 'u-task' as OwnId }; return { ...x, id: `u-t${revOf(x)}`.slice(0, 13) as OwnId }; };

/** 只放玩家打的字、有限的數字；計算會用到的都檢查範圍 */
export function openTask(x: unknown): { task: Task; def: LineDef } | { error: string } {
  const no = (at: string) => ({ error: `題目的「${at}」不對，沒有打開。` }), words = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most;
  if (!object(x) || !words(x.id, 40) || !/^[\w-]+$/.test(x.id)) return no('id');
  if (!words(x.title, TASK.title) || !words(x.text, TASK.text) || !words(x.author, SHOP.name)) return no('文字');
  let def: LineDef, draft: Draft | undefined;
  if (object(x.draft)) { const r = openDraft(x.draft); if ('error' in r) return r; draft = taskDraft(r.draft!); def = ownLine(draft); }
  else { if (typeof x.line !== 'string' || isOwn(x.line) || !Object.hasOwn(LINES, x.line)) return { error: '這一題用的路線，這個版本還沒有。請重新整理頁面再試。' }; def = baseOf(x.line as LineId, x.joined === true); }
  const { ring } = def.line, /** 環狀線的班表由五格重新排 */ read = (p: unknown): Plan | null => (!checks(def).plan(p) ? null : ring ? fromSlots(p as Plan) : awake(p as Plan)), { tune: t, limits: l, needs } = x, n = def.line.stations.length, inside = (v: unknown, r: { min: number; max: number }): v is number => typeof v === 'number' && v >= r.min && v <= r.max;
  if (!object(t) || !inside(t.people, BOX.people) || !whole(t.fleet, fleetRange(def).min, fleetRange(def).max) || !object(t.stations) || !Object.entries(t.stations).every(([i, v]) => whole(+i, 0, n - 1) && inside(v, BOX.station))) return no('條件');
  if (!object(l) || !(l.fund === null || whole(l.fund, 0, 999)) || typeof l.passing !== 'boolean' || typeof l.services !== 'boolean') return no('限制');
  const kinds: string[] = [...kindsOf(def), 'crowd'];
  if (!Array.isArray(needs) || !needs.length || needs.length > TASK.needs || new Set(needs.map((v) => object(v) && v.kind)).size !== needs.length || !needs.every((v) => object(v) && kinds.includes(v.kind as string) && inside(v.max, { min: 0, max: v.kind === 'change' || v.kind === 'thrown' ? 99999 : 999 }))) return no('要求');
  if (!PERIODS.some((p) => p.id === x.period) || (ring && !RING_PERIODS.includes(x.period as PeriodId))) return no('時段');
  const start = read(x.start); if (!start) return no('開局');
  const task: Task = {
    id: x.id, title: x.title, text: x.text, author: x.author as string, line: def.id, ...(draft && { draft }), ...(def.early && { joined: true as const }), tune: { people: t.people, fleet: t.fleet, stations: t.stations as Tune['stations'] }, start, period: x.period as PeriodId,
    limits: { fund: l.fund as Limits['fund'], passing: l.passing, services: l.services }, needs: needs.map((v: Need) => ({ kind: v.kind, max: v.max })),
  };
  if (x.answer !== undefined) { const answer = read(x.answer); if (!answer || breaks(def, task, answer)) return no('解法'); task.answer = answer; }
  return { task, def };
}
export function readTaskFile(text: string): ReturnType<typeof openTask> {
  if (text.length > LIMITS.bytes) return { error: '檔案太大。' };
  let x: unknown; try { x = JSON.parse(text); } catch { return { error: '這個檔案不是題目，或內容已經損壞。' }; }
  if (!object(x) || x.kind !== TASK_FILE.kind) return { error: '這個檔案不是題目。' };
  if (!whole(x.v, 1, TASK_FILE.v)) return { error: '這一題是新版做的，請重新整理頁面再試。' };
  const r = openTask(x.task);
  return 'error' in r || r.task.answer ? r : { error: '這一題還沒有解法，沒有打開。' };
}

// ---- 縮成一段連結：先壓縮，再換成網址能用的字 ----
const PRE = '#t=';
async function pipe(data: BlobPart, through: CompressionStream | DecompressionStream, most: number): Promise<Uint8Array | null> {
  const out: Uint8Array[] = []; let size = 0; const r = new Blob([data]).stream().pipeThrough(through as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  for (;;) { const { done, value } = await r.read(); if (done) break; size += value.length; if (size > most) { void r.cancel(); return null; } out.push(value); }
  const all = new Uint8Array(size); let at = 0; for (const b of out) { all.set(b, at); at += b.length; } return all;
}
/** 自製路線的題目太長，只能用檔案傳 */
export async function linkOf(t: Task): Promise<string | null> {
  if (t.draft) return null;
  const b = (await pipe(packTask(t), new CompressionStream('deflate-raw'), LIMITS.bytes))!;
  return PRE + btoa(Array.from(b, (v) => String.fromCharCode(v)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const isTaskLink = (hash: string) => hash.startsWith(PRE);
export async function readLink(hash: string): Promise<ReturnType<typeof openTask>> {
  const bad = { error: '這個連結不完整。請朋友重新複製一次，或改傳檔案。' };
  try {
    const raw = atob(hash.slice(PRE.length).replace(/-/g, '+').replace(/_/g, '/')), b = await pipe(Uint8Array.from(raw, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'), LIMITS.bytes);
    return b ? readTaskFile(new TextDecoder().decode(b)) : bad;
  } catch { return bad; }
}
