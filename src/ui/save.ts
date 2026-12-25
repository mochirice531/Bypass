import type { Plan, Service } from '../core/types.ts';
import { MAX_SERVICES } from '../core/edit.ts';
import { earned, STAR_PAY } from '../core/trust.ts';
import { JOINTS_EVENTS } from '../data/joint.ts';
import type { LineDef, LineId } from '../data/line.ts';
import { LINES } from '../data/lines/index.ts';
import { PERIODS } from '../data/periods.ts';
import { linked } from '../core/route.ts';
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
/** 一座城市一份進度，存在這台電腦的瀏覽器裡，也是匯出檔案的內容 */
export interface CitySave {
  v: 3; city: 'taipei';
  /** 上次玩的路線 */ last: LineId | null;
  lines: Partial<Record<LineId, Progress>>;
  /** 城市事件的成績 */ joint: Record<string, Record1>;
  /** 出現過的一次性提醒 */ seen: string[];
}
const KEY = 'bypass-city';
/** 只有一條路線時的進度（第 2 版），以及更早每種客流各存一份的第 1 版。只讀取，不刪除 */
const OLD = { day: 'kuaiman-day', last: 'kuaiman-flow', of: { packed: 'kuaiman-save', am: 'kuaiman-save-am', pm: 'kuaiman-save-pm' } };

const whole = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
const list = (x: unknown, ok: (v: unknown) => boolean): boolean => Array.isArray(x) && x.every(ok);
const object = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const second = (x: unknown) => typeof x === 'number' && x >= 0 && x < 3600;
const text1 = (v: unknown) => typeof v === 'string';
const record = (r: unknown) => object(r) && whole(r.grade, 0, 3) && whole(r.used, 0, 99);

/** 班表與設備要符合這條路線：站數、機廠位置 */
function checks({ line, level }: LineDef) {
  const n = line.stations.length, station = (x: unknown) => whole(x, 0, n - 1), section = (x: unknown) => whole(x, 0, n - 2);
  const service = (x: unknown): boolean => object(x) && typeof x.id === 'string' && x.id.length < 40 && typeof x.name === 'string' && x.name.length < 40 && typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color)
    && station(x.from) && station(x.to) && (x.from as number) < (x.to as number) && linked(line, x.from as number, x.to as number) && list(x.skip, station) && Array.isArray(x.departs) && x.departs.length === 2 && x.departs.every((l) => list(l, second) && l.length <= 40)
    && typeof x.auto === 'boolean' && (x.dwell === undefined || (object(x.dwell) && Object.entries(x.dwell).every(([k, v]) => station(+k) && whole(v, 0, 600))));
  const services = (x: unknown): boolean => list(x, service) && (x as unknown[]).length > 0 && (x as unknown[]).length <= MAX_SERVICES && new Set((x as Service[]).map((s) => s.id)).size === (x as unknown[]).length;
  /** 各時段的班次：時段與車種都要存在，而且至少留一種車 */
  const times = (x: unknown, ids: string[]): boolean => object(x) && Object.entries(x).every(([id, own]) => PERIODS.some((p) => p.id === id && id !== 'am') && object(own)
    && Object.entries(own).every(([k, v]) => ids.includes(k) && whole(v, 0, 40)) && ids.some((k) => own[k] !== 0));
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
  const rest = { plan: x.plan as Plan, temps: x.temps as Progress['temps'], told: x.told as string[], guide: x.guide !== false, all: x.all === true };
  if (old) return { best: 0, lean: null, fewest: null, extra: [], duo: false, records: {}, ...rest, moved: true };
  const s = x.sum, sum = object(s) && typeof s.peak === 'number' && typeof s.reserve === 'number' && typeof s.ok === 'boolean' ? { peak: s.peak, reserve: s.reserve, ok: s.ok, ...(typeof s.wait === 'number' && { wait: s.wait }) } : undefined;
  return {
    best: x.best, lean: count(x.lean), fewest: count(x.fewest), extra: (x.extra as string[]).filter((id) => def.level.extras.some((e) => e.id === id)), duo: x.duo === true,
    records: x.records as Progress['records'], ...rest, ...(sum && { sum }),
  };
}

export const EMPTY: CitySave = { v: 3, city: 'taipei', last: null, lines: {}, joint: {}, seen: [] };
/** 整座城市的檔案，或只有淡水信義線的舊檔。壞掉的路線略過，其他照常讀進來；全部讀不到才回傳 null */
export function parse(text: string): CitySave | null {
  let x: unknown;
  try { x = JSON.parse(text); } catch { return null; }
  if (!object(x)) return null;
  if (x.v === 1 || x.v === 2) { const p = readLine(LINES.R!, x, x.v === 1); return p && { ...EMPTY, last: 'R', lines: { R: p } }; }
  if (x.v !== 3 || !object(x.lines)) return null;
  const lines: CitySave['lines'] = {}, asked = Object.entries(x.lines);
  for (const [id, v] of asked) { const def = LINES[id as LineId], p = def && readLine(def, v); if (p) lines[id as LineId] = p; }
  if (asked.length && !Object.keys(lines).length) return null;
  return {
    ...EMPTY, lines, last: typeof x.last === 'string' && LINES[x.last as LineId] ? (x.last as LineId) : null, seen: list(x.seen, text1) ? (x.seen as string[]) : [],
    joint: object(x.joint) && Object.values(x.joint).every(record) ? (x.joint as CitySave['joint']) : {},
  };
}

// 無痕視窗或空間不足時不能存，遊戲照常進行。網址帶 fresh 時不讀也不存，供測試使用
const saving = typeof location !== 'undefined' && !new URLSearchParams(location.search).has('fresh');
/** 沒有城市的進度時，帶入舊版淡水信義線的進度；舊檔不刪除 */
export function load(box: () => Pick<Storage, 'getItem'>): CitySave {
  try {
    const old = box(), t = old.getItem(KEY), now = t && parse(t);
    if (now) return now;
    const last = old.getItem(OLD.last);
    for (const key of [OLD.day, OLD.of[last as keyof typeof OLD.of], ...Object.values(OLD.of)]) { const o = key && old.getItem(key), s = o ? parse(o) : null; if (s) return s; }
  } catch { /* 讀不到就從頭開始 */ }
  return EMPTY;
}
let city = saving ? load(() => localStorage) : EMPTY;
export const cityNow = () => city;
/** 改一部分並存檔；存不進去時回傳 false */
export function keep(patch: Partial<CitySave>): boolean {
  city = { ...city, ...patch };
  if (!saving) return true;
  try { localStorage.setItem(KEY, JSON.stringify(city)); return true; } catch { return false; }
}
export const keepLine = (id: LineId, p: Progress) => keep({ last: id, lines: { ...city.lines, [id]: p } });
export const saw = (id: string) => { if (!city.seen.includes(id)) keep({ seen: [...city.seen, id] }); };

/** 這條路線自己的目標與任務拿到的額度 */
export const trustOf = (def: LineDef, p: Pick<Progress, 'best' | 'records' | 'extra'> | undefined) => (p ? earned(def.course, p.best, Object.values(p.records).map((r) => r.grade), p.extra.length) : 0);
/** 城市事件給這條路線的額度：和路線事件一樣看幾顆星，兩條線各得一份 */
export const jointTrust = (id: LineId, save = city) => JOINTS_EVENTS.reduce((a, e) => a + (e.lines.includes(id) ? STAR_PAY[save.joint[e.id]?.grade ?? 0] : 0), 0);
/** 這條路線的額度總額，含城市事件 */
export const fundOf = (def: LineDef, save = city) => trustOf(def, save.lines[def.id]) + jointTrust(def.id, save);
/** 城市事件成功時存檔，只留最好的成績 */
export function keepJoint(id: string, grade: number, used: number) {
  const old = city.joint[id];
  if (!old || grade > old.grade || (grade === old.grade && used < old.used)) keep({ joint: { ...city.joint, [id]: { grade, used } } });
}
/** 這條路線以外，其他路線的額度總和。解鎖新路線看這個數字 */
export const othersTrust = (id: LineId, save = city) => Object.values(LINES).reduce((a, d) => a + (d.id === id ? 0 : fundOf(d, save)), 0);

export function download(s: CitySave) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }));
  a.download = 'bypass-進度.json';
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
