import type { Plan, Service } from '../core/types.ts';
import { checks, list, object, whole } from '../core/check.ts';
import { earned, STAR_PAY } from '../core/trust.ts';
import { JOINTS_EVENTS } from '../data/joint.ts';
import type { LineDef, LineId } from '../data/line.ts';
import { joinAt, joinPlan, refit } from '../core/join.ts';
import { baseOf, LINES, ORDER } from '../data/lines/index.ts';
import { SYNCS } from '../data/sync.ts';
import { systemOf, type SystemId } from '../data/network.ts';
import { SYSTEMS, SYSTEM_IDS } from '../data/systems.ts';
import { PERIODS } from '../data/periods.ts';
import { linked } from '../core/route.ts';
import { JUNCTIONS, type Junction } from '../data/junctions.ts';
import { awake } from '../core/day.ts';
import type { Through } from '../core/through.ts';
import { askFile, giveJson } from './files.ts';
import type { Record1 } from './Surge.tsx';
import { readPref, SKIP } from './prefs.ts';

/** 打開路線時要說明一次的改變 */
const NEWS = ['joined', 'merged', 'fixed'] as const;
/** 一條路線的進度 */
export interface Progress {
  plan: Plan;
  best: number; lean: number | null; fewest: number | null; extra: string[]; duo: boolean;
  records: Record<string, Record1>; temps: Record<string, Service[]>;
  told: string[]; guide: boolean; all: boolean;
  /** 給選擇路線的頁面看的現況 */ sum?: Summary;
  /** 支線接進來了沒。只有分成兩份的路線才有 */ open?: true;
  /** 下次打開這條線時說明一次：支線剛接進來，兩條線併成一條（舊版的進度，星星與目標保留，班表換成新的），或軌道改成不能改建 */ news?: (typeof NEWS)[number];
  /** 從舊版帶過來的進度：只有班表與設施，成績要依新的客流重新判定。不寫進檔案 */ moved?: true;
}
export interface Summary { peak: number; reserve: number; /** 班表能不能成立 */ ok: boolean; /** 轉乘平均等幾分，只有看轉乘時間的路線才有 */ wait?: number; /** 要換車的人，只有環狀線才有 */ change?: number }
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
const KEY: Record<SystemId, string> = { taipei: 'bypass-city', hankyu: 'bypass-city-hankyu', taoyuan: 'bypass-city-taoyuan', keikyu: 'bypass-city-keikyu', bart: 'bypass-city-bart', london: 'bypass-city-london', osaka: 'bypass-city-osaka' };
const LAST = 'bypass-system'; // 上次在哪個系統
const PLAYED = 'bypass-played'; // 上次玩的路線，不分系統
/** 只有一條路線時的進度（第 2 版），以及更早每種客流各存一份的第 1 版。只讀取，不刪除 */
const OLD = { day: 'kuaiman-day', last: 'kuaiman-flow', of: { packed: 'kuaiman-save', am: 'kuaiman-save-am', pm: 'kuaiman-save-pm' } };

const text1 = (v: unknown) => typeof v === 'string';
const record = (r: unknown) => object(r) && whole(r.grade, 0, 3) && whole(r.used, 0, 99);

/** 內容可能來自別的版本或被改過，格式不對就不採用。old 是客流和目標都不同的第 1 版，成績不能直接沿用 */
export function readLine(def: LineDef, x: unknown, old = false): Progress | null {
  if (!object(x)) return null;
  // 班表裡已經有開進支線的車，就算沒有記號也當作接上了
  const last = def.early?.base.stations.length ?? 0, open = !!def.early && (x.open === true || (object(x.plan) && Array.isArray(x.plan.services) && x.plan.services.some((s) => object(s) && typeof s.to === 'number' && s.to >= last)));
  const { services, plan } = checks(def.early && !open ? def.early : def);
  if (!plan(x.plan) || !whole(x.best, 0, def.course.goals.length)) return null;
  const count = (v: unknown) => (whole(v, 0, 999) ? v : null);
  if (!list(x.extra, text1) || !list(x.told, text1) || !object(x.records) || !object(x.temps)) return null;
  if (!Object.values(x.records).every(record) || !Object.values(x.temps).every(services)) return null;
  const old1 = awake(x.plan as Plan), kept = refit(def, old1), told = kept !== old1 ? 'fixed' : NEWS.find((n) => n === x.news);
  const rest = { plan: kept, temps: x.temps as Progress['temps'], told: x.told as string[], guide: x.guide !== false, all: x.all === true, ...(open && { open: true as const }), ...(told && { news: told }) };
  if (old) return { best: 0, lean: null, fewest: null, extra: [], duo: false, records: {}, ...rest, moved: true };
  const s = x.sum, sum = object(s) && typeof s.peak === 'number' && typeof s.reserve === 'number' && typeof s.ok === 'boolean' ? { peak: s.peak, reserve: s.reserve, ok: s.ok, ...(typeof s.wait === 'number' && { wait: s.wait }), ...(typeof s.change === 'number' && { change: s.change }) } : undefined;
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

/**
 * 空港線併進京急本線以前（0.34 以前）的進度：本線與空港線各一份，本線少一級目標。
 * 做到的級數與兩邊的星星保留；兩份班表放在一起會撞，所以換成新的起始班表，額度也空出來。
 */
function mergeAirport(from: Record<string, unknown>): Record<string, unknown> {
  const { HA: air, ...lines } = from, def = LINES.KK!, at = joinAt(def)!, main = object(lines.KK) ? lines.KK : null, side = object(air) && whole(air.best, 0, 9) ? air : null;
  const best = main && whole(main.best, 0, def.course.goals.length) ? main.best : 0, old = !!main && main.open !== true && best > at;
  if (!side && !old) return lines;
  const stars = side && object(side.records) && record(side.records['late-flights']) ? { 'late-flights': side.records['late-flights'] } : {}, own = main ?? { extra: [], told: [], temps: {}, guide: false, all: false, plan: def.early!.level.start };
  const done = side && (side.best as number) > at ? Math.max(best, at) : best, open = best > at;
  return { ...lines, KK: { ...own, best: open ? best + 1 : done, records: { ...(object(own.records) && own.records), ...stars }, sum: undefined, news: 'merged', ...(open && { open: true, plan: def.level.start, temps: {} }) } };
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
  const lines: CitySave['lines'] = {}, asked = Object.entries(sys === 'keikyu' ? mergeAirport(x.lines) : x.lines);
  for (const [id, v] of asked) { const p = own(id) && readLine(LINES[id]!, v); if (p) lines[id as LineId] = p; }
  if (asked.length && !Object.keys(lines).length) return null;
  return {
    ...EMPTY, city: sys, lines, last: own(x.last) ? x.last : x.last === 'HA' && lines.KK ? 'KK' : null, seen: list(x.seen, text1) ? (x.seen as string[]) : [],
    joint: object(x.joint) && Object.values(x.joint).every(record) ? (x.joint as CitySave['joint']) : {}, links: sys === 'taipei' ? readLinks(x.links) : {}, ...readSync(x.sync, sys),
  };
}

// 無痕視窗或空間不足時不能存，遊戲照常進行。網址帶 fresh 時不讀也不存，供測試使用
export let saving = typeof location !== 'undefined' && !new URLSearchParams(location.search).has('fresh');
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
/** 測試用：這個系統每條路線的目標與進階要求都達成、工具全開。班表、疏運與城市事件的成績照舊 */
export function fullOf(s: CitySave): CitySave {
  return { ...s, lines: Object.fromEntries(ORDER[s.city].filter((id) => LINES[id]).map((id) => {
    const def = LINES[id]!, p = s.lines[id], extra = def.level.extras.map((x) => x.id);
    const own: Progress = p ? { ...p, plan: joinPlan(def, p.plan) } : { plan: def.level.start, best: 0, lean: null, fewest: null, extra: [], duo: false, records: {}, temps: {}, told: [], guide: false, all: true };
    return [id, { ...own, best: def.course.goals.length, extra, duo: extra.length > 1, all: true, ...(def.early && { open: true as const }) }];
  })) };
}
let trying = false;
/** 正在用全部解鎖的暫時進度 */
export const isTrying = () => trying;
/** 測試用：全部解鎖，直到重新整理。從這一刻起什麼都不寫進瀏覽器，原本的存檔不會變。沙盒等其他存檔要先讀好 */
export function unlockAll() {
  if (trying) return;
  saves[city.city] = city;
  for (const id of SYSTEM_IDS) saves[id] = fullOf(read(id));
  trying = true; saving = false; city = saves[city.city]!;
}
/** 檔案會取代它所屬系統的進度。那個系統已經有進度時先問 */
export const mayAdopt = (s: CitySave) => !Object.keys(saveOf(s.city).lines).length || confirm(`要用檔案裡的進度取代${SYSTEMS[s.city].name}全部路線的進度嗎？其他系統不變。`);
/** 這條路線現在玩的是哪一份：支線還沒接進來以前，只有本線 */
export const defOf = (id: LineId, save = city): LineDef => baseOf(id, save.lines[id]?.open);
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
/** 按了「跳過教學」。不算學完，主選單仍留著教學的入口 */
export const skipped = () => saving && readPref(SKIP, false) && !learnedOf(saveOf);
export const learned = () => learnedOf(saveOf) || skipped();
export const saw = (id: string) => { if (!city.seen.includes(id)) keep({ seen: [...city.seen, id] }); };

/** 這條路線自己的目標與任務拿到的額度 */
/** 能換額度的疏運成績；單線雙向的緊急事件不增加額度 */
export const paid = (def: LineDef, records: Progress['records']) => Object.entries(records).filter(([id]) => id !== def.outage?.id).map(([, r]) => r.grade);
export const trustOf = (def: LineDef, p: Pick<Progress, 'best' | 'records' | 'extra'> | undefined) => (p ? earned(def.course, p.best, paid(def, p.records), p.extra.length) : 0);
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

export const download = (s: CitySave) => giveJson(JSON.stringify(s), `bypass-${SYSTEMS[s.city].short}-進度.json`);
/** 匯入進度檔。讀不懂時用 bad 說原因；確定要換才執行 before，再重新載入頁面 */
export const importSave = (bad: (why: string) => void, before = () => {}) => askFile(4e6, (text) => {
  const s = text === null ? null : parse(text);
  if (!s) { bad('這個檔案不是這個遊戲的進度，或內容已經損壞。目前的進度沒有改變。'); return; }
  if (mayAdopt(s)) { before(); /* 暫時解鎖時也要真的存進去 */ if (trying) saving = true; adopt(s); location.reload(); }
});
