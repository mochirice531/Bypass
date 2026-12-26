import type { Plan, Service } from '../core/types.ts';
import { MAX_SERVICES } from '../core/edit.ts';
import { earned, STAR_PAY } from '../core/trust.ts';
import { JOINTS_EVENTS } from '../data/joint.ts';
import type { LineDef, LineId } from '../data/line.ts';
import { LINES, ORDER } from '../data/lines/index.ts';
import { SYNCS } from '../data/sync.ts';
import { systemOf, type SystemId } from '../data/network.ts';
import { SYSTEMS, SYSTEM_IDS } from '../data/systems.ts';
import { PERIODS } from '../data/periods.ts';
import { linked } from '../core/route.ts';
import { JUNCTIONS, type Junction } from '../data/junctions.ts';
import { awake } from '../core/day.ts';
import { THRU, type Through } from '../core/through.ts';
import type { Record1 } from './Surge.tsx';

/** 一條路線的進度 */
export interface Progress {
  plan: Plan;
  best: number; lean: number | null; fewest: number | null; extra: string[]; duo: boolean;
  records: Record<string, Record1>; temps: Record<string, Service[]>;
  told: string[]; guide: boolean; all: boolean;
  /** 給選擇路線的頁面看的現況 */ sum?: Summary;
  /** 從舊版帶過來的進度：只有班表與設施，成績要依新的客流重新判定。不寫進檔案 */ moved?: true;
}
export interface Summary { peak: number; reserve: number; /** 班表能不能成立 */ ok: boolean; /** 轉乘平均等幾分，只有看轉乘時間的路線才有 */ wait?: number }
/** 一處跨線橫渡線。直通車只存在這裡，路線自己的班表不含它 */
export interface LinkSave { built: boolean; /** 停開是 null */ through: Through | null; /** 完成過聯合要求 */ done: boolean }
export interface SyncSave { shift: number[]; done: boolean }
/** 一個鐵路系統一份進度，存在這台電腦的瀏覽器裡，也是匯出檔案的內容 */
export interface CitySave {
  v: 3; city: SystemId;
  /** 上次玩的路線 */ last: LineId | null;
  lines: Partial<Record<LineId, Progress>>;
  /** 城市事件的成績 */ joint: Record<string, Record1>;
  /** 跨線橫渡線，以 Junction.id 為鍵。只有臺北有 */ links: Record<string, LinkSave>;
  /** 同時發車：各線往後移幾分鐘，與有沒有完成過。以 SyncTask.id 為鍵，沒做過就沒有這一欄 */ sync?: Record<string, SyncSave>;
  /** 出現過的一次性提醒 */ seen: string[];
}
/** 臺北沿用原本的位置，舊的進度才接得上 */
const KEY: Record<SystemId, string> = { taipei: 'bypass-city', hankyu: 'bypass-city-hankyu', taoyuan: 'bypass-city-taoyuan', keikyu: 'bypass-city-keikyu' };
const LAST = 'bypass-system'; // 上次在哪個系統
const PLAYED = 'bypass-played'; // 上次玩的路線，不分系統
/** 只有一條路線時的進度（第 2 版），以及更早每種客流各存一份的第 1 版。只讀取，不刪除 */
const OLD = { day: 'kuaiman-day', last: 'kuaiman-flow', of: { packed: 'kuaiman-save', am: 'kuaiman-save-am', pm: 'kuaiman-save-pm' } };

const whole = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
const list = (x: unknown, ok: (v: unknown) => boolean): boolean => Array.isArray(x) && x.every(ok);
const object = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const second = (x: unknown) => typeof x === 'number' && x >= 0 && x < 3600;
const text1 = (v: unknown) => typeof v === 'string';
const record = (r: unknown) => object(r) && whole(r.grade, 0, 3) && whole(r.used, 0, 99);

/** 班表與設備要符合這條路線：站數、機廠位置 */
function checks({ line, level, templates }: LineDef) {
  const n = line.stations.length, station = (x: unknown) => whole(x, 0, n - 1), section = (x: unknown) => whole(x, 0, n - 2);
  /** 列車長度、加掛的站與讓路的站，只有車輛以「節」計算的路線才有 */
  const lengths = (x: Record<string, unknown>) => (x.cars === undefined || !!line.cars?.sizes.includes(x.cars as number)) && (x.yields === undefined || (!!line.cars && list(x.yields, station)))
    && (x.couple === undefined || (!!line.cars && object(x.couple) && line.cars.couple.includes(x.couple.at as number) && x.couple.cars === line.cars.add && (x.couple.side === 'from' || x.couple.side === 'to')));
  const service = (x: unknown): boolean => object(x) && typeof x.id === 'string' && x.id !== THRU && x.link === undefined && x.id.length < 40 && typeof x.name === 'string' && x.name.length < 40 && typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color) && (x.pattern === undefined || x.pattern === 'stripe' || x.pattern === 'dot')
    && station(x.from) && station(x.to) && (x.from as number) < (x.to as number) && linked(line, x.from as number, x.to as number) && list(x.skip, station) && Array.isArray(x.departs) && x.departs.length === 2 && x.departs.every((l) => list(l, second) && l.length <= 40)
    && typeof x.auto === 'boolean' && (x.dwell === undefined || (object(x.dwell) && Object.entries(x.dwell).every(([k, v]) => station(+k) && whole(v, 0, 600))))
    && lengths(x);
  const services = (x: unknown): boolean => list(x, service) && (x as unknown[]).length > 0 && (x as unknown[]).length <= MAX_SERVICES && new Set((x as Service[]).map((s) => s.id)).size === (x as unknown[]).length;
  /** 各時段的班次：時段與車種都要存在。開局班表會替還沒加開的車種先留班次，所以預設的車種也算 */
  const times = (x: unknown, ids: string[]): boolean => object(x) && Object.entries(x).every(([id, own]) => PERIODS.some((p) => p.id === id && id !== 'am') && object(own)
    && Object.entries(own).every(([k, v]) => (ids.includes(k) || k in templates) && whole(v, 0, 40)));
  const plan = (x: unknown): boolean => {
    if (!object(x) || !services(x.services) || !object(x.hardware)) return false;
    if (x.times !== undefined && !times(x.times, (x.services as Service[]).map((s) => s.id))) return false;
    const h = x.hardware;
    return list(h.passing, station) && list(h.platform, station) && list(h.quad, section) && list(h.depot, station) && (h.depot as unknown[]).join() === level.start.hardware.depot.join() && typeof h.long === 'boolean'
      && object(h.points) && Object.entries(h.points).every(([k, v]) => section(+k) && ['/', '\\', 'x', 'siding'].includes(v as string));
  };
  return { services, plan };
}

/** 內容可能來自別的版本或被改過，格式不對就不採用。old 是客流和目標都不同的第 1 版，成績不能直接沿用 */
export function readLine(def: LineDef, x: unknown, old = false): Progress | null {
  const { services, plan } = checks(def);
  if (!object(x) || !plan(x.plan) || !whole(x.best, 0, def.course.goals.length)) return null;
  const count = (v: unknown) => (whole(v, 0, 999) ? v : null);
  if (!list(x.extra, text1) || !list(x.told, text1) || !object(x.records) || !object(x.temps)) return null;
  if (!Object.values(x.records).every(record) || !Object.values(x.temps).every(services)) return null;
  const rest = { plan: awake(x.plan as Plan), temps: x.temps as Progress['temps'], told: x.told as string[], guide: x.guide !== false, all: x.all === true };
  if (old) return { best: 0, lean: null, fewest: null, extra: [], duo: false, records: {}, ...rest, moved: true };
  const s = x.sum, sum = object(s) && typeof s.peak === 'number' && typeof s.reserve === 'number' && typeof s.ok === 'boolean' ? { peak: s.peak, reserve: s.reserve, ok: s.ok, ...(typeof s.wait === 'number' && { wait: s.wait }) } : undefined;
  return {
    best: x.best, lean: count(x.lean), fewest: count(x.fewest), extra: (x.extra as string[]).filter((id) => def.level.extras.some((e) => e.id === id)), duo: x.duo === true,
    records: x.records as Progress['records'], ...rest, ...(sum && { sum }),
  };
}

/** 【直通車每小時最多幾班】 */
export const THRU_MAX = 24;
/** 直通車的設定：每一半都要從跨線站往外開，而且開得到 */
function readThrough(j: Junction, x: unknown): Through | null {
  if (!object(x) || typeof x.name !== 'string' || !x.name || x.name.length >= 40 || typeof x.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(x.color) || !(x.pattern === undefined || x.pattern === 'stripe' || x.pattern === 'dot')) return null;
  const { ends, skips, times } = x, rate = (v: unknown): v is number => whole(v, 0, THRU_MAX);
  if (!Array.isArray(ends) || ends.length !== 2 || !Array.isArray(skips) || skips.length !== 2 || !rate(x.rate)) return null;
  if (!j.lines.every((id, k) => { const line = LINES[id]!.line, on = (v: unknown) => whole(v, j.at[k] + 1, ends[k] - 1) && linked(line, v as number, ends[k]); return whole(ends[k], j.at[k] + 1, j.ends[k]) && linked(line, j.at[k], ends[k]) && list(skips[k], on); })) return null;
  if (times !== undefined && !(object(times) && Object.entries(times).every(([id, v]) => PERIODS.some((p) => p.id === id && id !== 'am') && rate(v)))) return null;
  return { name: x.name, color: x.color, ...(x.pattern && { pattern: x.pattern as Through['pattern'] }), ends: ends as [number, number], skips: skips as [number[], number[]], rate: x.rate, ...(times && Object.keys(times).length ? { times: times as Through['times'] } : {}) };
}
/** 壞掉的略過；只有直通車的設定壞掉時，軌道與成績留著 */
function readLinks(x: unknown): CitySave['links'] {
  if (!object(x)) return {};
  return Object.fromEntries(JUNCTIONS.flatMap((j) => { const v = x[j.id]; return object(v) && typeof v.built === 'boolean' && typeof v.done === 'boolean' ? [[j.id, { built: v.built, through: v.built ? readThrough(j, v.through) : null, done: v.done }]] : []; }));
}

/** 同時發車：格式不對的略過 */
function readSync(x: unknown, sys: SystemId): Pick<CitySave, 'sync'> {
  if (!object(x)) return {};
  const l = SYNCS.flatMap((t) => { const v = x[t.id]; return systemOf(t.lines[0]) === sys && object(v) && typeof v.done === 'boolean' && list(v.shift, (m) => whole(m, 0, 59)) && (v.shift as number[]).length === t.lines.length ? [[t.id, { shift: v.shift as number[], done: v.done }] as const] : []; });
  return l.length ? { sync: Object.fromEntries(l) } : {};
}

export const EMPTY: CitySave = { v: 3, city: 'taipei', last: null, lines: {}, joint: {}, links: {}, seen: [] };
const isSystem = (x: unknown): x is SystemId => SYSTEM_IDS.includes(x as SystemId);
/** 整座城市的檔案，或只有淡水信義線的舊檔。壞掉的路線略過，其他照常讀進來；全部讀不到才回傳 null */
export function parse(text: string): CitySave | null {
  let x: unknown;
  try { x = JSON.parse(text); } catch { return null; }
  if (!object(x)) return null;
  if (x.v === 1 || x.v === 2) { const p = readLine(LINES.R!, x, x.v === 1); return p && { ...EMPTY, last: 'R', lines: { R: p } }; }
  // 別的系統的檔案（可能來自更新的版本）不能當成臺北的讀
  if (x.v !== 3 || !object(x.lines) || (x.city !== undefined && !isSystem(x.city))) return null;
  const sys = x.city ?? 'taipei', own = (id: unknown): id is LineId => typeof id === 'string' && !!LINES[id as LineId] && systemOf(id as LineId) === sys;
  const lines: CitySave['lines'] = {}, asked = Object.entries(x.lines);
  for (const [id, v] of asked) { const p = own(id) && readLine(LINES[id]!, v); if (p) lines[id as LineId] = p; }
  if (asked.length && !Object.keys(lines).length) return null;
  return {
    ...EMPTY, city: sys, lines, last: own(x.last) ? x.last : null, seen: list(x.seen, text1) ? (x.seen as string[]) : [],
    joint: object(x.joint) && Object.values(x.joint).every(record) ? (x.joint as CitySave['joint']) : {}, links: sys === 'taipei' ? readLinks(x.links) : {}, ...readSync(x.sync, sys),
  };
}

// 無痕視窗或空間不足時不能存，遊戲照常進行。網址帶 fresh 時不讀也不存，供測試使用
const saving = typeof location !== 'undefined' && !new URLSearchParams(location.search).has('fresh');
/** 沒有城市的進度時，帶入舊版淡水信義線的進度；舊檔不刪除 */
export function load(box: () => Pick<Storage, 'getItem'>, sys: SystemId = 'taipei'): CitySave {
  try {
    const old = box(), t = old.getItem(KEY[sys]), now = t && parse(t);
    if (now && now.city === sys) return now;
    if (sys !== 'taipei') return { ...EMPTY, city: sys };
    const last = old.getItem(OLD.last);
    for (const key of [OLD.day, OLD.of[last as keyof typeof OLD.of], ...Object.values(OLD.of)]) { const o = key && old.getItem(key), s = o ? parse(o) : null; if (s) return s; }
  } catch { /* 讀不到就從頭開始 */ }
  return { ...EMPTY, city: sys };
}
const recall = (): SystemId => { try { const x = localStorage.getItem(LAST); return isSystem(x) ? x : 'taipei'; } catch { return 'taipei'; } };
const saves: Partial<Record<SystemId, CitySave>> = {}, read = (id: SystemId) => (saves[id] ??= saving ? load(() => localStorage, id) : { ...EMPTY, city: id });
let city = read(saving ? recall() : 'taipei');
export const cityNow = () => city;
/** 現在在哪個鐵路系統 */
export const systemNow = () => SYSTEMS[city.city];
/** 另一個系統的進度，只用來看 */
export const saveOf = (id: SystemId) => (id === city.city ? city : read(id));
/** 換到另一個系統。兩邊的進度各自保留 */
export function enterSystem(id: SystemId) {
  if (id !== city.city) { saves[city.city] = city; city = read(id); }
  if (saving) try { localStorage.setItem(LAST, id); } catch { /* 下次從臺北開始 */ }
}
/** 檔案會取代它所屬系統的進度。那個系統已經有進度時先問 */
export const mayAdopt = (s: CitySave) => !Object.keys(saveOf(s.city).lines).length || confirm(`要用檔案裡的進度取代${SYSTEMS[s.city].name}全部路線的進度嗎？其他系統不變。`);
/** 換成檔案裡的進度，並換到那個系統 */
export function adopt(s: CitySave) { enterSystem(s.city); if (s.last) note(s.last); return keep(s); }
/** 改一部分並存檔；存不進去時回傳 false */
export function keep(patch: Partial<CitySave>): boolean {
  city = { ...city, ...patch };
  if (!saving) return true;
  try { localStorage.setItem(KEY[city.city], JSON.stringify(city)); return true; } catch { return false; }
}
export function keepLine(id: LineId, p: Progress) {
  note(id);
  return keep({ last: id, lines: { ...city.lines, [id]: p } });
}
let played: string | null = null;
try { if (saving) played = localStorage.getItem(PLAYED); } catch { /* 從各系統的進度推算 */ }
function note(id: LineId | null) {
  if (played === id) return;
  played = id;
  if (saving && id) try { localStorage.setItem(PLAYED, id); } catch { /* 下次從各系統的進度推算 */ }
}
/** 上次玩的路線，給「繼續上次」用。只進去看過、還沒玩的系統不算；沒有記錄時先看目前的系統，再看其他系統 */
export function lastOf(id: string | null, now: SystemId, of: (id: SystemId) => CitySave): { id: LineId; system: SystemId; best: number } | null {
  const own = id && LINES[id as LineId] ? [[systemOf(id as LineId), id as LineId] as const] : [], rest = [now, ...SYSTEM_IDS.filter((s) => s !== now)].map((s) => [s, of(s).last] as const);
  for (const [system, line] of [...own, ...rest]) { const p = line && of(system).lines[line]; if (line && p) return { id: line, system, best: p.best }; }
  return null;
}
export const lastPlayed = () => lastOf(played, city.city, saveOf);
/** 新手教學結束了沒：在教學的路線完成第一件疏運就算。直接做完全部目標、開放全部工具，或玩過別條路線的人也不必再教 */
export function learnedOf(of: (id: SystemId) => CitySave): boolean {
  const [home] = SYSTEM_IDS, first = SYSTEMS[home].first, p = of(home).lines[first];
  return SYSTEM_IDS.some((s) => Object.keys(of(s).lines).some((id) => id !== first)) || (!!p && (p.all || Object.keys(p.records).length > 0 || p.best >= LINES[first]!.course.goals.length));
}
export const learned = () => learnedOf(saveOf);
export const saw = (id: string) => { if (!city.seen.includes(id)) keep({ seen: [...city.seen, id] }); };

/** 這條路線自己的目標與任務拿到的額度 */
export const trustOf = (def: LineDef, p: Pick<Progress, 'best' | 'records' | 'extra'> | undefined) => (p ? earned(def.course, p.best, Object.values(p.records).map((r) => r.grade), p.extra.length) : 0);
/** 城市事件給這條路線的額度：和路線事件一樣看幾顆星，兩條線各得一份 */
export const jointTrust = (id: LineId, save = city) => JOINTS_EVENTS.reduce((a, e) => a + (e.lines.includes(id) ? STAR_PAY[save.joint[e.id]?.grade ?? 0] : 0), 0);
/** 完成聯合要求給這條路線的額度，兩條線各得一份。拆掉也不收回 */
export const linkTrust = (id: LineId, save = city) => JUNCTIONS.reduce((a, j) => a + (j.lines.includes(id) && save.links[j.id]?.done ? j.trust : 0), 0);
/** 完成同時發車給這條路線的額度，每條線各得一份 */
export const syncTrust = (id: LineId, save = city) => SYNCS.reduce((a, t) => a + (t.lines.includes(id) && save.sync?.[t.id]?.done ? t.trust : 0), 0);
/** 這條路線的額度總額，含城市事件、同時發車與跨線橫渡線 */
export const fundOf = (def: LineDef, save = city) => trustOf(def, save.lines[def.id]) + jointTrust(def.id, save) + syncTrust(def.id, save) + linkTrust(def.id, save);
/** 完成過就一直算完成，之後再移動也不收回 */
export const keepSync = (id: string, v: SyncSave) => keep({ sync: { ...city.sync, [id]: { ...v, done: v.done || !!city.sync?.[id]?.done } } });
export const keepLink = (id: string, v: LinkSave) => keep({ links: { ...city.links, [id]: v } });
/** 只更新一條線給選擇路線的頁面看的現況；還沒玩過的不動 */
export function keepSum(id: LineId, sum: Summary) {
  const p = city.lines[id], old = p?.sum;
  if (p && (!old || (Object.keys({ ...old, ...sum }) as (keyof Summary)[]).some((k) => old[k] !== sum[k]))) keep({ lines: { ...city.lines, [id]: { ...p, sum } } });
}
/** 一條線從頭開始：清掉它的進度，跨線橫渡線也拆掉。回傳另一條線，它的班表少了直通車 */
export function dropLine(id: LineId): LineId[] {
  const { [id]: _, ...lines } = city.lines, torn = JUNCTIONS.filter((j) => j.lines.includes(id) && city.links[j.id]?.built);
  keep({ lines, ...(torn.length && { links: { ...city.links, ...Object.fromEntries(torn.map((j) => [j.id, { ...city.links[j.id], built: false, through: null }])) } }) });
  return torn.map((j) => j.lines[j.lines[0] === id ? 1 : 0]);
}
/** 城市事件成功時存檔，只留最好的成績 */
export function keepJoint(id: string, grade: number, used: number) {
  const old = city.joint[id];
  if (!old || grade > old.grade || (grade === old.grade && used < old.used)) keep({ joint: { ...city.joint, [id]: { grade, used } } });
}
/** 這條路線以外，其他路線的額度總和。解鎖新路線看這個數字 */
export const othersTrust = (id: LineId, save = city) => ORDER[systemOf(id)].reduce((a, x) => a + (x === id ? 0 : fundOf(LINES[x]!, save)), 0);

export function download(s: CitySave) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }));
  a.download = `bypass-${SYSTEMS[s.city].short}-進度.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** 開啟檔案選擇；格式不對時回傳 null */
export const pickFile = (done: (s: CitySave | null) => void) => {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.json,application/json';
  i.onchange = async () => { const f = i.files?.[0]; if (f) done(f.size < 4e6 ? parse(await f.text()) : null); };
  i.click();
};
