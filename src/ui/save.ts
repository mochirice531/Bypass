import type { Plan, Service } from '../core/types.ts';
import { MAX_SERVICES } from '../data/level.ts';
import { level, line, scenario } from '../data/current.ts';
import { isFlow, type FlowId } from '../data/scenarios.ts';
import type { Record1 } from './Surge.tsx';

/** 存在這台電腦瀏覽器裡的進度，也是匯出檔案的內容 */
export interface Save {
  v: 1; plan: Plan;
  best: number; lean: number | null; fewest: number | null; extra: string[]; duo: boolean;
  records: Record<string, Record1>; temps: Record<string, Service[]>;
  told: string[]; guide: boolean; all: boolean;
  /** 哪一種客流的進度 */ flow: FlowId;
}
/** 每種客流各存一份 */
const keyOf = (f: FlowId) => (f === 'packed' ? 'kuaiman-save' : `kuaiman-save-${f}`);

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
const plan = (x: unknown): boolean => {
  if (!object(x) || !services(x.services) || !object(x.hardware)) return false;
  const h = x.hardware;
  return list(h.passing, station) && list(h.platform, station) && list(h.quad, section) && list(h.depot, station) && (h.depot as unknown[]).join() === level.start.hardware.depot.join() && typeof h.long === 'boolean'
    && object(h.points) && Object.entries(h.points).every(([k, v]) => section(+k) && ['/', '\\', 'x', 'siding'].includes(v as string));
};

/** 檔案可能來自別的版本或被改過，格式不對就不採用 */
export function parse(text: string): Save | null {
  let x: unknown;
  try { x = JSON.parse(text); } catch { return null; }
  if (!object(x) || x.v !== 1 || !plan(x.plan) || !whole(x.best, 0, level.goals.length)) return null;
  const count = (v: unknown) => (whole(v, 0, 999) ? v : null), text1 = (v: unknown) => typeof v === 'string';
  if (!list(x.extra, text1) || !list(x.told, text1) || !object(x.records) || !object(x.temps)) return null;
  if (!Object.values(x.records).every((r) => object(r) && whole(r.grade, 0, 3) && whole(r.used, 0, 99)) || !Object.values(x.temps).every(services)) return null;
  return {
    v: 1, plan: x.plan as Plan, best: x.best, lean: count(x.lean), fewest: count(x.fewest), extra: (x.extra as string[]).filter((id) => level.extras.some((e) => e.id === id)), duo: x.duo === true,
    records: x.records as Save['records'], temps: x.temps as Save['temps'], told: x.told as string[], guide: x.guide !== false, all: x.all === true,
    flow: isFlow(x.flow) ? x.flow : 'packed', // 較早的檔案沒有這一項
  };
}

// 無痕視窗或空間不足時不能存，遊戲照常進行
export const load = (): Save | null => { try { const t = localStorage.getItem(keyOf(scenario.id)); return t ? parse(t) : null; } catch { return null; } };
export const store = (s: Save): boolean => { try { localStorage.setItem(keyOf(s.flow), JSON.stringify(s)); return true; } catch { return false; } };

export function download(s: Save) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }));
  a.download = s.flow === 'packed' ? '快慢之間-進度.json' : `快慢之間-進度-${s.flow}.json`;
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
