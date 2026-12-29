import { checks, list, object, whole } from '../core/check.ts';
import { forecast, type Row } from '../core/forecast.ts';
import { PER_HOUR } from '../core/params.ts';
import { perHour } from '../core/timetable.ts';
import type { Dir, Plan, Service } from '../core/types.ts';
import { defineLine, type LineDef, type LineSpec, type Template } from './line.ts';
import { isOwn, type OwnId } from './network.ts';
import { PERIODS, type PeriodId } from './periods.ts';
import { stations } from './stations/stations.ts';

/**
 * 路線工坊：玩家只填站名、距離、大小與類型，其他由這裡補上，做成和內建路線相同的 LineSpec。
 * 只存這份精簡的輸入（Draft），不存算出來的客流。
 */
export const SHOP = {
  stations: 45, // 【最多幾站】
  least: 3, // 【主線最少幾站】
  branches: 4, // 【最多幾條支線】
  name: 24, // 【名稱最長幾個字】
  source: 200, // 【資料來源的說明最長幾個字】
  gap: { min: 0.3, max: 12 }, // 【站距】公里
  people: { min: 0.1, max: 600 }, // 【一站一天的人數】千人
  capacity: { min: 80, max: 4000 }, // 【每列車載幾人】
  headway: { min: 60, max: 600 }, // 【兩班車最短隔幾秒】
  speed: { min: 30, max: 200 }, // 【最高時速】
  fleet: { min: 1, max: 300 }, // 【車輛上限】
  crowd: [140, 260], // 【最擠幾 % 才適合出題】
  wait: 5000, // 【算多久就停止】毫秒
};
/** 【各種大小的車站，一天幾千人】小、中、大、特大 */
export const SIZES = [6, 18, 48, 110];
export const SIZE_NAMES = ['小', '中', '大', '特大'];
/** 【各類型的車站，早上有多少比例是出門的人】 */
const LIVE = { home: 0.88, both: 0.5, work: 0.12 };
export type Kind = keyof typeof LIVE;
export const KINDS: Record<Kind, string> = { home: '住宅區', both: '都有', work: '上班的地方' };

/** gap 是和前一站的距離（公里）；people 是一天的人數（千人），填了就不看大小 */
export interface OwnStop { name: string; en: string; gap: number; size: number; kind: Kind; people?: number }
export interface Draft {
  id: OwnId; name: string; en: string; code: string; color: string;
  /** 照真實的路線做的 */ real: boolean; /** 作者的暱稱 */ author: string; /** 資料從哪裡來 */ source: string;
  stops: OwnStop[];
  /** 支線接在主線後面：第一站 → 接在哪一站 */ branches: Record<number, number>;
  capacity: number; headway: number; speed: number;
  /** 沒有填就自動估計 */ fleet?: number;
  /** 開局時，主線每小時幾班 */ rate: number;
  /** 快車停哪些站；空的就是沒有快車 */ fast: number[];
  /** 一整天從哪一站到哪一站各幾人，貼上表格才有 */ od?: number[][];
  /** 玩家在沙盒排好、設成開局的班表 */ start?: Plan;
}

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0), clamp = (v: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, v)), near = (v: number) => PER_HOUR.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
export const peopleOf = (s: OwnStop) => s.people ?? SIZES[s.size];
/** 每一段路線：主線與各支線，從哪一站到哪一站 */
export const runsOf = (d: Pick<Draft, 'stops' | 'branches'>) => { const l = [0, ...Object.keys(d.branches).map(Number).sort((a, b) => a - b)]; return l.map((a, k) => ({ a, z: (l[k + 1] ?? d.stops.length) - 1, fork: k ? d.branches[a] : -1 })); };
export const upOf = (d: Pick<Draft, 'branches'>, i: number) => d.branches[i] ?? i - 1;
/** 內容相同，代號就相同；欄位的先後不影響 */
const sorted = (_: string, v: unknown) => (object(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);
export function revOf(x: unknown): string { let a = 5381, b = 52711; for (const c of JSON.stringify(x, sorted)) { const v = c.charCodeAt(0); a = (a * 33) ^ v; b = (b * 31) ^ v; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
export const freshId = (): OwnId => `u-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => (v % 36).toString(36)).join('')}`;

const COLORS = ['#2F6DB5', '#C2561A', '#6B4AA0', '#8A6D1F', '#1E7F86', '#B0325F'];
export const LINE_COLORS = ['#1F6F5C', '#2F6DB5', '#C2561A', '#6B4AA0', '#B0325F', '#8A6D1F', '#D9A400', '#3B4756'];
const inkOf = (c: string) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#111' : '#fff'; };

/** 把精簡的輸入補成完整的路線 */
export function specFrom(d: Draft): LineSpec {
  const { stops, branches } = d, n = stops.length, runs = runsOf(d), last = runs[0].z, label = (i: number) => stops[i].name || `第 ${i + 1} 站`;
  const base = stations(stops.map((s, i) => [String(i + 1).padStart(2, '0'), label(i), s.en, i ? s.gap : 0]), branches);
  const rows = stops.map((s, i): Row => [label(i), base[i].km, peopleOf(s), LIVE[s.kind], 0, 0.5]), { hours: flows, back, ahead } = forecast({ rows, parent: branches, od: d.od });
  /** 某個小時最擠的那一段往哪邊 */
  const way = (hour: number): Dir => { const m = flows.find((f) => f.hour === hour)!.od; let best = 0, dir: Dir = -1; for (let a = 1; a < n; a++) for (const [v, x] of [[back(m, a), -1], [ahead(m, a), 1]] as const) if (v > best) { best = v; dir = x; } return dir; };
  const dirs = Object.fromEntries(PERIODS.map((p) => [p.id, way(p.hour)])) as Record<PeriodId, Dir>;
  const dawn = flows.find((f) => f.hour === PERIODS[0].hour)!.od, centre = stops.map((_, i) => sum(dawn.map((r) => r[i]))).reduce((a, v, i, l) => (v > l[a] ? i : a), 0), far = (Math.abs(base[last].km - base[centre].km) >= base[centre].km ? last : 0), to = centre === far ? (far ? 0 : last) : centre;
  // 中途折返：主線過了一半的地方，避開分岔站
  const forks = Object.values(branches), mid = Array.from({ length: last }, (_, k) => k).filter((i) => i >= Math.round(last * 0.55) && i < last - 1 && !forks.includes(i))[0] ?? 0;
  const leaves = runs.map((r) => r.z), each = near(d.rate / leaves.length), points: Plan['hardware']['points'] = { 0: 'x', ...Object.fromEntries(leaves.map((z) => [z - 1, 'x' as const])), ...(mid && { [mid]: 'siding' as const }) };
  const skip = d.fast.length ? stops.map((_, i) => i).filter((i) => i > 0 && i < last && !d.fast.includes(i)) : Array.from({ length: last - 1 }, (_, k) => k + 1).filter((i) => i !== centre && !forks.includes(i) && i % 3);
  const templates: LineSpec['templates'] = {
    full: { name: leaves.length > 1 ? `往${label(last)}` : '全程車', color: d.color, from: 0, to: last, skip: [], departs: perHour(each), auto: true },
    short: { name: '區間車', color: '#717071', from: 0, to: mid || last, skip: [], departs: perHour(6), auto: true },
    express: { name: '快車', color: '#D4351C', from: 0, to: last, skip, departs: perHour(6), auto: true },
    ...Object.fromEntries(leaves.slice(1).map((z, k) => [`express-b${k + 1}` as Template, { name: `往${label(z)}`, color: COLORS.filter((c) => c !== d.color)[k], from: 0, to: z, skip: [], departs: perHour(each), auto: true }])),
  };
  const make = (id: Template, share = 1): Service => ({ id, ...templates[id as 'full'], ...(share !== 1 && { departs: perHour(near(each * share)) }) });
  const services = [...(d.fast.length ? [make('express', 0.5)] : []), make('full', d.fast.length ? 0.5 : 1), ...leaves.slice(1).map((_, k) => make(`express-b${k + 1}`))];
  const minutes = (s: Service) => { const l: number[] = []; for (let i = s.to; i >= 0; i = upOf(d, i)) l.push(i); return (base[s.to].km / d.speed) * 60 * 1.1 + (l.length - s.skip.length) * 0.95; };
  // 【車輛上限】開局班表用的 1.7 倍，才有空間加班次、快車與預備車
  const used = sum(services.map((s) => ((2 * minutes(s) + 10) / 60) * s.departs[0].length)), fleet = d.fleet ?? clamp(Math.ceil(used * 1.7 + 2), SHOP.fleet);
  // 有快車時，在中間一個快車不停的站先蓋好待避線，開局才不會撞線
  const pass = d.fast.length && skip.length ? [skip.reduce((a, i) => (Math.abs(base[i].km - base[last].km / 2) < Math.abs(base[a].km - base[last].km / 2) ? i : a))] : [];
  const start: Plan = { services, hardware: { points, passing: pass, platform: [], quad: [], long: false, depot: [last] } };
  const trip = { label: `${label(far)}到${label(to)}`, from: [far], to: [to] }, local = { label: '各站旅客', from: base.map((_, i) => i), max: 999 };
  return {
    id: d.id, base: { id: `${d.id}-${revOf(d)}`, code: d.code || '◆', name: d.name || '未命名的路線', name2: d.en || 'Player-made Line', peakDir: dirs.am, stations: base, ...(runs.length > 1 && { parent: stops.map((_, i) => upOf(d, i)) }) },
    color: d.color, ink: inkOf(d.color), flows, dirs, opening: 0, question: '', ways: [`往${leaves.map(label).join('、')}`, `往${label(0)}`],
    source: `${d.od ? '各站之間的人數由作者提供' : '客流是遊戲依各站的大小推估的'}，一天之中的變化與傍晚的反方向是推估的。${d.source ? `作者寫的資料來源：${d.source}。` : ''}${d.author ? `作者：${d.author}。` : ''}`,
    params: { capacity: d.capacity, headway: d.headway, speedKmh: d.speed, platformClear: Math.min(40, Math.round(d.headway * 0.45)), doorRate: Math.max(12, Math.round(d.capacity / 42)) },
    level: { start, fleet, goals: [], extras: [], far: trip, local }, evening: { goals: [], far: { ...trip, from: trip.to, to: trip.from }, local },
    templates, extraColors: COLORS, surges: [], links: {}, facts: {}, fiction: '軌道設備由遊戲自動配置，不是真實的位置。',
  };
}
/** 做成可以玩的路線。玩家設的開局班表不合用時（例如改過站數），用自動排的 */
export function ownLine(d: Draft): LineDef {
  const spec = specFrom(d), auto = defineLine(spec);
  if (d.start && checks(auto).plan(d.start)) spec.level = { ...spec.level, start: d.start };
  return ownDef(spec, d.id, revOf(d));
}
/** 完整的路線檔也能當成自製路線玩 */
export function ownDef(from: LineSpec, id: OwnId, rev: string): LineDef {
  const spec: LineSpec = { ...from, id, base: { ...from.base, id: `${id}-${rev}` } };
  return Object.assign(defineLine(spec), { own: { rev, spec } });
}

// ---- 編輯：每一步都回傳新的一份；做不到時回傳原本的。站的增減會讓開局班表與兩站之間的人數表對不上，一起拿掉 ----
const reshaped = ({ start: _, od: __, ...d }: Draft): Draft => d;
/** 站號改變後，支線與快車的停靠站跟著改 */
const renumber = (d: Draft, stops: OwnStop[], to: (i: number) => number | null, branches: [number, number][]): Draft => reshaped({ ...d, stops, branches: Object.fromEntries(branches), fast: d.fast.map(to).filter((i): i is number => i !== null) });
const round = (v: number) => Math.round(clamp(v, SHOP.gap) * 10) / 10;
const fresh = (n: number, gap: number): OwnStop => ({ name: `新站 ${n}`, en: '', gap, size: 1, kind: 'home' });

/** 在 i 站後面加一站（同一段路線上）。後面還有站時，把那一段分成兩半 */
export function addStop(d: Draft, i: number): Draft {
  if (d.stops.length >= SHOP.stations) return d;
  const run = runsOf(d).find((r) => i >= r.a && i <= r.z)!, next = i < run.z ? d.stops[i + 1] : null, half = next ? round(next.gap / 2) : 1.2;
  const stops = [...d.stops.slice(0, i + 1), fresh(d.stops.length + 1, half), ...(next ? [{ ...next, gap: round(next.gap - half) }] : []), ...d.stops.slice(i + (next ? 2 : 1))], to = (k: number) => (k > i ? k + 1 : k);
  return renumber(d, stops, to, Object.entries(d.branches).map(([a, p]) => [to(+a), to(p)]));
}
/** 從 i 站接出一條兩站的支線。起點與終點接出去只是延長，不算支線 */
export const canBranch = (d: Draft, i: number) => d.stops.length + 2 <= SHOP.stations && Object.keys(d.branches).length < SHOP.branches && i > 0 && !runsOf(d).some((r) => r.z === i);
export function addBranch(d: Draft, i: number): Draft {
  if (!canBranch(d, i)) return d;
  const n = d.stops.length;
  return reshaped({ ...d, stops: [...d.stops, fresh(n + 1, 1.5), fresh(n + 2, 1.5)], branches: { ...d.branches, [n]: i } });
}
/** 主線至少要留幾站；分岔站在尾端時，拿掉會讓支線接到終點，也不行 */
export function removeStop(d: Draft, i: number): Draft {
  const runs = runsOf(d), run = runs.find((r) => i >= r.a && i <= r.z)!, size = run.z - run.a + 1, forks = Object.values(d.branches);
  if (run.fork < 0 && size <= SHOP.least) return d;
  // 接在這一站的支線改接前一站
  const spot = i ? upOf(d, i) : 0;
  if ((forks.includes(i) && (spot === 0 || i === run.a)) || (i === run.z && forks.includes(i - 1) && size > 1) || (i === 0 && forks.includes(1))) return d;
  const to = (k: number) => (k > i ? k - 1 : k), next = i < run.z ? d.stops[i + 1] : null;
  const stops = d.stops.flatMap((s, k) => (k === i ? [] : k === i + 1 && next ? [{ ...s, gap: i ? round(s.gap + d.stops[i].gap) : 0 }] : [s]));
  const branches = Object.entries(d.branches).flatMap(([a, p]): [number, number][] => (+a === i && size === 1 ? [] : [[+a === i ? i : to(+a), p === i ? to(spot) : to(p)]]));
  return renumber(d, stops, (k) => (k === i ? null : to(k)), branches);
}
/** 把 i 站移動 km 公里：和前一站變遠，和後一站就變近，其他站不動；在尾端時就是延長 */
export function moveStop(d: Draft, i: number, km: number): Draft {
  if (!i) return d;
  const run = runsOf(d).find((r) => i >= r.a && i <= r.z)!, next = i < run.z ? d.stops[i + 1] : null, { min, max } = SHOP.gap, { gap } = d.stops[i];
  const by = Math.min(Math.max(km, min - gap, next ? next.gap - max : -Infinity), max - gap, next ? next.gap - min : Infinity), v = Math.round((gap + by) * 10) / 10;
  if (v === gap) return d;
  return { ...d, stops: d.stops.map((s, k) => (k === i ? { ...s, gap: v } : k === i + 1 && next ? { ...s, gap: Math.round((s.gap + gap - v) * 10) / 10 } : s)) };
}

// ---- 貼上表格 ----
const number = (t: string) => { const v = Number(t.replace(/[,，\s]/g, '')); return t.trim() && Number.isFinite(v) ? v : null; };
const cells = (text: string) => text.replace(/\r/g, '').split('\n').filter((l) => l.trim()).map((l) => l.split(l.includes('\t') ? '\t' : /,(?!\d{3}\b)/).map((c) => c.trim()));
/** 從試算表貼上：站名、和前一站的距離（公里）、一天人數、類型。整條換成一條沒有支線的路線。第一列是標題就略過 */
export function pasteStops(d: Draft, text: string): Draft | string {
  const rows = cells(text), head = rows[0] && rows[0].length > 1 && number(rows[0][1]) === null ? 1 : 0, l = rows.slice(head);
  if (l.length < SHOP.least) return `至少要 ${SHOP.least} 站，一列一站。`;
  if (l.length > SHOP.stations) return `最多 ${SHOP.stations} 站，貼上的有 ${l.length} 站。`;
  const stops: OwnStop[] = [];
  for (const [k, [name = '', gap = '', people = '', kind = '']] of l.entries()) {
    const g = number(gap), p = people ? number(people) : null, at = `第 ${k + 1 + head} 列`;
    if (!name) return `${at}沒有站名。`;
    if (k && (g === null || g < SHOP.gap.min || g > SHOP.gap.max)) return `${at}的距離要在 ${SHOP.gap.min} 到 ${SHOP.gap.max} 公里之間。`;
    if (people && (p === null || p < 0)) return `${at}的人數不是數字。`;
    stops.push({ name: name.slice(0, SHOP.name), en: '', gap: k ? g! : 0, size: 1, kind: /公司|上班|商|辦公|市中心/.test(kind) ? 'work' : /都有|混合/.test(kind) ? 'both' : 'home', ...(p !== null && { people: clamp(p / 1000, SHOP.people) }) });
  }
  return reshaped({ ...d, stops, branches: {}, fast: [] });
}
/** 從哪站到哪站的一天人數：列是上車站，欄是下車站，站數要和現在相同。可以帶標題列與標題欄 */
export function pasteOd(d: Draft, text: string): Draft | string {
  let rows = cells(text); const n = d.stops.length;
  if (rows.length === n + 1) rows = rows.slice(1);
  if (rows.length !== n) return `要 ${n} 列，和現在的站數相同。貼上的有 ${rows.length} 列。`;
  const od: number[][] = [];
  for (const [i, r] of rows.entries()) {
    const l = (r.length === n + 1 ? r.slice(1) : r).map((c, j) => (i === j && !c ? 0 : number(c)));
    if (l.length !== n) return `第 ${i + 1} 站那一列要有 ${n} 個數字，現在有 ${l.length} 個。`;
    if (l.some((v) => v === null || v < 0 || v > 1e6)) return `第 ${i + 1} 站那一列有不是數字的格子。`;
    od.push(l.map((v, j) => (i === j ? 0 : v!)));
  }
  if (!sum(od.map(sum))) return '人數全部是 0。';
  const { start: _, ...rest } = d;
  return { ...rest, od };
}

// ---- 檢查別人的檔案 ----
const range = (x: unknown, { min, max }: { min: number; max: number }): x is number => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max, words = (x: unknown, most: number): x is string => typeof x === 'string' && x.length <= most;
/** 只留下列出的欄位；不合的回報是哪一欄 */
export function readDraft(x: unknown): Draft | { error: string } {
  const no = (error: string) => ({ error });
  if (!object(x) || typeof x.id !== 'string' || !isOwn(x.id) || !/^u-[a-z0-9]{4,12}$/.test(x.id)) return no('id');
  for (const k of ['name', 'en', 'author'] as const) if (!words(x[k], SHOP.name)) return no(k);
  if (!words(x.code, 3)) return no('code');
  if (!words(x.source, SHOP.source)) return no('source');
  if (typeof x.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(x.color)) return no('color');
  if (!Array.isArray(x.stops) || x.stops.length < SHOP.least || x.stops.length > SHOP.stations) return no('stops');
  const n = x.stops.length;
  for (const [i, s] of x.stops.entries()) if (!object(s) || !words(s.name, SHOP.name) || !words(s.en, SHOP.name * 2) || !(i ? range(s.gap, SHOP.gap) : s.gap === 0) || !whole(s.size, 0, SIZES.length - 1) || !Object.hasOwn(KINDS, String(s.kind)) || (s.people !== undefined && !range(s.people, SHOP.people))) return no(`stops.${i + 1}`);
  // 支線的第一站接在前面的站，不能接在起點、終點，也不能讓主線太短
  if (!object(x.branches) || Object.keys(x.branches).length > SHOP.branches || !Object.entries(x.branches).every(([a, p]) => whole(+a, SHOP.least, n - 1) && whole(p, 1, +a - 1))) return no('branches');
  const runs = runsOf(x as unknown as Draft);
  if (runs.some((r) => runs.some((o) => o.z === r.fork))) return no('branches');
  if (!range(x.capacity, SHOP.capacity)) return no('capacity');
  if (!range(x.headway, SHOP.headway)) return no('headway');
  if (!range(x.speed, SHOP.speed)) return no('speed');
  if (x.fleet !== undefined && !whole(x.fleet, SHOP.fleet.min, SHOP.fleet.max)) return no('fleet');
  if (!PER_HOUR.includes(x.rate as number)) return no('rate');
  if (!list(x.fast, (i) => whole(i, 0, n - 1)) || (x.fast as number[]).length > n) return no('fast');
  if (x.od !== undefined && !(Array.isArray(x.od) && x.od.length === n && x.od.every((r) => Array.isArray(r) && r.length === n && r.every((v) => range(v, { min: 0, max: 1e6 }))) && sum((x.od as number[][]).map(sum)) > 0)) return no('od');
  const d: Draft = {
    id: x.id, name: x.name as string, en: x.en as string, code: x.code, color: x.color, real: x.real === true, author: x.author as string, source: x.source,
    stops: x.stops.map((s: OwnStop) => ({ name: s.name, en: s.en, gap: s.gap, size: s.size, kind: s.kind, ...(s.people !== undefined && { people: s.people }) })),
    branches: Object.fromEntries(Object.entries(x.branches).map(([a, p]) => [+a, p as number])), capacity: x.capacity, headway: x.headway, speed: x.speed, ...(x.fleet !== undefined && { fleet: x.fleet as number }), rate: x.rate as number, fast: x.fast as number[],
    ...(x.od !== undefined && { od: x.od as number[][] }),
  };
  if (x.start === undefined) return d;
  try { return checks(defineLine(specFrom(d))).plan(x.start) ? { ...d, start: x.start as Plan } : no('start'); } catch { return no('start'); }
}
