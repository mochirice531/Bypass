import type { Plan, Service } from '../core/types.ts';
import { course, level, MAX_SERVICES } from '../data/level.ts';
import { line, PERIODS } from '../data/day.ts';
import type { Record1 } from './Surge.tsx';

/** 存在這台電腦瀏覽器裡的進度，也是匯出檔案的內容 */
export interface Save {
  v: 2; plan: Plan;
  best: number; lean: number | null; fewest: number | null; extra: string[]; duo: boolean;
  records: Record<string, Record1>; temps: Record<string, Service[]>;
  told: string[]; guide: boolean; all: boolean;
  /** 從舊版帶過來的進度：只有班表與設施，成績要依新的客流重新判定。不寫進檔案 */ moved?: true;
}
// 名稱已改成 bypass，但存檔的代號不變，否則舊進度會讀不到
const KEY = 'kuaiman-day';
/** 第 1 版每種客流各存一份。只讀取，不刪除 */
const OLD = { last: 'kuaiman-flow', of: { packed: 'kuaiman-save', am: 'kuaiman-save-am', pm: 'kuaiman-save-pm' } };

const n = line.stations.length;
const whole = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
const list = (x: unknown, ok: (v: unknown) => boolean): boolean => Array.isArray(x) && x.every(ok);
const object = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const station = (x: unknown) => whole(x, 0, n - 1), section = (x: unknown) => whole(x, 0, n - 2);
const second = (x: unknown) => typeof x === 'number' && x >= 0 && x < 3600;

const service = (x: unknown): boolean => object(x) && typeof x.id === 'string' && x.id.length < 40 && typeof x.name === 'string' && x.name.length < 40 && typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color)
  && station(x.from) && station(x.to) && (x.from as number) < (x.to as number) && list(x.skip, station) && Array.isArray(x.departs) && x.departs.length === 2 && x.departs.every((l) => list(l, second) && l.length <= 40)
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

/** 檔案可能來自別的版本或被改過，格式不對就不採用 */
export function parse(text: string): Save | null {
  let x: unknown;
  try { x = JSON.parse(text); } catch { return null; }
  if (!object(x) || (x.v !== 1 && x.v !== 2) || !plan(x.plan) || !whole(x.best, 0, course.goals.length)) return null;
  const count = (v: unknown) => (whole(v, 0, 999) ? v : null), text1 = (v: unknown) => typeof v === 'string';
  if (!list(x.extra, text1) || !list(x.told, text1) || !object(x.records) || !object(x.temps)) return null;
  if (!Object.values(x.records).every((r) => object(r) && whole(r.grade, 0, 3) && whole(r.used, 0, 99)) || !Object.values(x.temps).every(services)) return null;
  const rest = { temps: x.temps as Save['temps'], told: x.told as string[], guide: x.guide !== false, all: x.all === true };
  // 第 1 版的客流和目標都不同，成績不能直接沿用
  if (x.v === 1) return { v: 2, plan: x.plan as Plan, best: 0, lean: null, fewest: null, extra: [], duo: false, records: {}, ...rest, moved: true };
  return {
    v: 2, plan: x.plan as Plan, best: x.best, lean: count(x.lean), fewest: count(x.fewest), extra: (x.extra as string[]).filter((id) => level.extras.some((e) => e.id === id)), duo: x.duo === true,
    records: x.records as Save['records'], ...rest,
  };
}

/** 舊版的進度：先看最後玩的那一種客流 */
function old(): Save | null {
  const last = localStorage.getItem(OLD.last);
  for (const key of [OLD.of[last as keyof typeof OLD.of], ...Object.values(OLD.of)]) { const t = key && localStorage.getItem(key), s = t ? parse(t) : null; if (s) return s; }
  return null;
}
// 無痕視窗或空間不足時不能存，遊戲照常進行
export const load = (): Save | null => { try { const t = localStorage.getItem(KEY); return t ? parse(t) : old(); } catch { return null; } };
export const store = (s: Save): boolean => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };

export function download(s: Save) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }));
  a.download = 'bypass-進度.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** 開啟檔案選擇；格式不對時回傳 null */
export const pickFile = (done: (s: Save | null) => void) => {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.json,application/json';
  i.onchange = async () => { const f = i.files?.[0]; if (f) done(f.size < 1e6 ? parse(await f.text()) : null); };
  i.click();
};
