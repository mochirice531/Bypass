import { checks, list, object, whole } from '../core/check.ts';
import { defineLine, type LineDef, type LineSpec } from './line.ts';
import { ownLine, readDraft, type Draft } from './own.ts';
import { DAY, HOURS, PERIODS } from './periods.ts';

/**
 * 路線檔（.bypass.json）：一個檔案一條路線，只有資料，沒有程式。
 * line 是完整的 LineSpec，內建的路線都能存成這個格式再讀回來，計算結果相同（tests/file.test.ts）。
 * draft 是路線工坊的精簡輸入，讀進來再算出完整的路線；匯出自製路線都用它，檔案小，也看得懂。
 * kind 與 v 放在最外層；格式改變時 v 加一，舊的要繼續讀得進來。第 1 版只有 line。
 */
export const FILE = { kind: 'bypass-line', v: 2 } as const;
export interface LineFile { kind: typeof FILE.kind; v: number; line?: LineSpec; draft?: Draft }
/** 【檔案上限】檔案多大、最多幾站、一段文字多長、一格最大的數字、最多幾層、一張清單最長 */
export const LIMITS = { bytes: 1e6, stations: 45, text: 600, number: 1e7, depth: 8, items: 200 };

/** 檔案裡有哪些欄位；true 是一定要有。LineSpec 加了欄位，這裡沒加就編譯不過 */
const FIELDS: { [K in keyof Required<LineSpec>]: boolean } = {
  id: true, base: true, color: true, ink: true, flows: true, source: false, dirs: true, question: true, opening: true, ways: true, level: true, evening: true, templates: true, extraColors: true, surges: true, links: true, facts: true,
  scale: false, params: false, note: false, emergency: false, outage: false, tutorial: false, kana: false, terms: false, fiction: false, meets: false, longer: false, signal: false, gate: false, routes: false, hubs: false, change: false, train: false, closing: false,
};
const KEYS = Object.keys(FIELDS) as (keyof LineSpec)[];

/** 只留下路線的資料，去掉算出來的部分 */
export const specOf = (def: LineSpec): LineSpec => Object.fromEntries(KEYS.flatMap((k) => (def[k] === undefined ? [] : [[k, def[k]]]))) as unknown as LineSpec;
export const packLine = (def: LineSpec): string => JSON.stringify({ ...FILE, line: specOf(def) } satisfies LineFile);
export const packDraft = (draft: Draft): string => JSON.stringify({ ...FILE, draft } satisfies LineFile);

/** 只收純文字、有限的數字、是非、空值、清單與欄位；回傳第一個不合的欄位 */
function plain(x: unknown, at: string, depth = 0): string | null {
  if (depth > LIMITS.depth) return at;
  if (typeof x === 'string') return x.length <= LIMITS.text ? null : at;
  if (typeof x === 'number') return Number.isFinite(x) && Math.abs(x) <= LIMITS.number ? null : at;
  if (typeof x === 'boolean' || x === null) return null;
  if (Array.isArray(x)) { if (x.length > LIMITS.items) return at; for (const v of x) { const bad = plain(v, at, depth + 1); if (bad) return bad; } return null; }
  if (!object(x) || Object.keys(x).length > LIMITS.items || '__proto__' in x && Object.hasOwn(x, '__proto__')) return at;
  for (const [k, v] of Object.entries(x)) { const bad = k.length > 60 ? at : plain(v, depth < 3 ? `${at}.${k}` : at, depth + 1); if (bad) return bad; }
  return null;
}
const text = (x: unknown): x is string => typeof x === 'string', colour = (x: unknown) => text(x) && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(x), dir = (x: unknown) => x === 1 || x === -1, count = (x: unknown) => typeof x === 'number' && x >= 0;

/** 計算會用到的欄位，數量與範圍要對得上；回傳第一個不合的欄位 */
function shape(x: Record<string, unknown>): string | null {
  const { base, flows, dirs, scale, level, evening, templates } = x;
  if (!text(x.id) || !colour(x.color) || !colour(x.ink) || !list(x.extraColors, colour)) return 'color';
  if (!object(base) || !Array.isArray(base.stations) || base.stations.length < 2 || base.stations.length > LIMITS.stations || !text(base.name) || !text(base.code)) return 'base';
  const n = base.stations.length, station = (v: unknown) => whole(v, 0, n - 1), row = (v: unknown) => list(v, count) && (v as unknown[]).length === n;
  if (!list(base.stations, (s) => object(s) && text(s.name) && text(s.en) && text(s.code) && count(s.km)) || !dir(base.peakDir)) return 'base.stations';
  // 支線接在主線後面編號，所以前一站的號碼一定比較小
  if (base.parent !== undefined && !(Array.isArray(base.parent) && base.parent.length === n && base.parent.every((p, i) => whole(p, i ? 0 : -1, i - 1)))) return 'base.parent';
  if (!Array.isArray(flows) || flows.length !== HOURS.length || !HOURS.every((h) => flows.some((f) => object(f) && f.hour === h)) || !flows.every((f) => row(f.tin) && row(f.tout) && list(f.od, row) && f.od.length === n)) return 'flows';
  if (!object(dirs) || !PERIODS.every((p) => dir(dirs[p.id])) || (scale !== undefined && !(object(scale) && Object.values(scale).every(count)))) return 'dirs';
  const trip = (v: unknown, all: boolean) => object(v) && text(v.label) && list(v.from, station) && (all || v.to !== undefined) && (v.to === undefined || list(v.to, station));
  const goals = (v: unknown) => list(v, (g) => object(g) && count(g.peak) && count(g.trust) && text(g.teach));
  if (!object(level) || !whole(level.fleet, 1, 9999) || !goals(level.goals) || !Array.isArray(level.extras) || !trip(level.far, false) || !trip(level.local, true) || !object(level.start)) return 'level';
  if (!object(evening) || !goals(evening.goals) || !trip(evening.far, false) || !trip(evening.local, true)) return 'evening';
  if (!object(templates) || !(['full', 'express', 'short'] as const).every((k) => object(templates[k])) || !Object.keys(templates).every((k) => /^(full|short|express(-[\w-]+)?)$/.test(k))) return 'templates';
  if (!list(x.surges, (e) => object(e) && text(e.id) && station(e.place) && whole(e.hour, 0, 23) && list(e.waves, (w) => object(w) && station(w.i)))) return 'surges';
  if (x.routes !== undefined && !(list(x.routes, (r) => object(r) && station(r.end) && text(r.code) && r.code.length <= 2 && text(r.name) && colour(r.color) && colour(r.ink)) && (x.routes as unknown[]).length)) return 'routes';
  if (x.hubs !== undefined && !list(x.hubs, station)) return 'hubs';
  if (x.meets !== undefined && !list(x.meets, (m) => object(m) && station(m.i) && count(m.at) && typeof m.every === 'number' && m.every >= 60)) return 'meets';
  return null;
}

export type Read = { spec: LineSpec; def: LineDef; /** 工坊做的才有，可以繼續編輯 */ draft?: Draft } | { error: string };
/** 檔案可能來自別人，格式不對就說明是哪一欄，不打開 */
export function readLineFile(source: string): Read {
  if (source.length > LIMITS.bytes) return { error: '檔案太大。' };
  let x: unknown;
  try { x = JSON.parse(source); } catch { return { error: '這個檔案不是路線檔，或內容已經損壞。' }; }
  if (!object(x) || x.kind !== FILE.kind) return { error: '這個檔案不是路線檔。' };
  if (!whole(x.v, 1, FILE.v)) return { error: '這個檔案是新版做的，請重新整理頁面再試。' };
  return object(x.draft) ? openDraft(x.draft) : object(x.line) ? openLine(x.line) : { error: '這個檔案不是路線檔。' };
}
/** 精簡的輸入 */
export function openDraft(x: unknown): Read {
  const draft = readDraft(x), bad = 'error' in draft ? draft.error : plain(draft, 'draft');
  if ('error' in draft || bad) return { error: `檔案的「${bad}」不對，沒有打開。` };
  try { const def = ownLine(draft); return { spec: def.own!.spec, def, draft }; } catch { return { error: '這條路線算不出來，沒有打開。' }; }
}
/** 完整的路線 */
export function openLine(line: Record<string, unknown>): Read {
  const no = (at: string) => ({ error: `檔案的「${at}」不對，沒有打開。` });
  for (const k of KEYS) if (FIELDS[k] && line[k] === undefined) return no(k);
  const own = specOf(line as unknown as LineSpec), bad = plain(own, 'line') ?? shape(own as unknown as Record<string, unknown>);
  if (bad) return no(bad);
  try {
    // 沒有開局班表的路線，從零開始排
    const def = defineLine(own), { plan } = checks(def), { start } = own.level;
    if (!object(start.hardware) || !Array.isArray(start.services) || !(start.services.length ? plan(start) : plan({ ...start, services: [{ id: 'full', ...own.templates.full }] }))) return no('level.start');
    def.lineAt(DAY.from);
    return { spec: own, def };
  } catch { return no('line'); }
}
