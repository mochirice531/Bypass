import { list, object } from '../core/check.ts';
import type { LineDef, LineSpec } from '../data/line.ts';
import { openDraft, openLine, packDraft, packLine, type Read } from '../data/file.ts';
import { LINES } from '../data/lines/index.ts';
import { isOwn, type OwnId } from '../data/network.ts';
import { freshId, ownDef, ownLine, revOf, type Draft } from '../data/own.ts';
import { LINE_INFO } from './NetMap.tsx';
import { saving } from './save.ts';

/** 自製路線的存檔：工坊做的只存精簡的輸入；別人給的完整路線檔存整條 */
export type OwnItem = { id: OwnId; draft: Draft; line?: undefined } | { id: OwnId; draft?: undefined; line: LineSpec };
const KEY = 'bypass-own';
/** 登錄之後，沙盒、題目與路線標才找得到它 */
export function register(id: OwnId, def: LineDef) {
  const { line } = def;
  LINES[id] = def; LINE_INFO[id] = { code: line.code, name: line.name, color: def.color, ink: def.ink };
}
const install = (x: OwnItem) => register(x.id, x.draft ? ownLine(x.draft) : ownDef(x.line, x.id, revOf(x.line)));
let items: OwnItem[] | null = null;
/** 壞掉的略過，其他照常讀進來 */
function read(text: string | null): OwnItem[] {
  let x: unknown;
  try { x = text && JSON.parse(text); } catch { return []; }
  if (!object(x) || x.kind !== KEY || !list(x.lines, object)) return [];
  return (x.lines as Record<string, unknown>[]).flatMap((v): OwnItem[] => {
    const id = String(v.id); if (!isOwn(id)) return [];
    const r = object(v.draft) ? openDraft(v.draft) : object(v.line) ? openLine(v.line) : null;
    return !r || 'error' in r ? [] : [r.draft ? { id, draft: r.draft } : { id, line: r.spec }];
  });
}
export function owns(): OwnItem[] {
  if (!items) { let t: string | null = null; try { if (saving) t = localStorage.getItem(KEY); } catch { /* 讀不到就從頭開始 */ } items = read(t); items.forEach(install); }
  return items;
}
export const ownItem = (id: string) => owns().find((x) => x.id === id);
/** 存不進去時回傳 false，這時要提醒匯出 */
function save(l: OwnItem[]): boolean {
  items = l;
  if (!saving) return true;
  try { localStorage.setItem(KEY, JSON.stringify({ kind: KEY, v: 1, lines: l })); return true; } catch { return false; }
}
/** 新的放最前面，改過的留在原位 */
export function keepOwn(x: OwnItem): boolean { const l = owns(), old = l.some((o) => o.id === x.id); install(x); return save(old ? l.map((o) => (o.id === x.id ? x : o)) : [x, ...l]); }
export function dropOwn(id: OwnId) { delete LINES[id]; delete LINE_INFO[id]; save(owns().filter((x) => x.id !== id)); }
/** 別人的檔案。同一條、內容也相同時直接用現在這條；代號相同但內容不同時，另外存一條，不蓋掉原本的 */
export function adoptOwn(r: Exclude<Read, { error: string }>): { id: OwnId; saved: boolean } {
  const old = owns().find((x) => (r.draft ? x.draft && revOf(x.draft) === revOf(r.draft) : x.line && revOf(x.line) === revOf(r.spec)));
  if (old) return { id: old.id, saved: true };
  const id = r.draft && !ownItem(r.draft.id) ? r.draft.id : freshId();
  return { id, saved: keepOwn(r.draft ? { id, draft: { ...r.draft, id } } : { id, line: r.spec }) };
}

export function giveFile(text: string, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = `${name.replace(/[\\/:*?"<>|]/g, '')}.bypass.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** 標成真實路線的，匯出前提醒一次 */
export function exportOwn(x: OwnItem) {
  if (x.draft?.real && !confirm('這條路線標成「照真實的路線做的」。請確認沒有寫進官方標誌或受保護的內容，資料來源也自己核對過。要匯出嗎？')) return;
  giveFile(x.draft ? packDraft(x.draft) : packLine(x.line), LINE_INFO[x.id].name);
}
/** 選一個檔案，讀成文字。太大的不讀 */
export function askFile(most: number, done: (text: string | null) => void) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.json,application/json';
  i.onchange = async () => { const f = i.files?.[0]; if (f) done(f.size <= most ? await f.text() : null); };
  i.click();
}
