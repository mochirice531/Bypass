import { BOX, fleetRange, plainTune, type BoxEvent, type Pin, type Tune } from '../core/box.ts';
import { checks, object, whole } from '../core/check.ts';
import { awake } from '../core/day.ts';
import type { Plan } from '../core/types.ts';
import type { LineDef, LineId } from '../data/line.ts';
import { joinPlan, refit } from '../core/join.ts';
import { LINES } from '../data/lines/index.ts';
import { fromSlots } from '../data/lines/JO.ts';
import { kindsOf } from '../core/task.ts';
import { isOwn, systemOf } from '../data/network.ts';
import { DAY } from '../data/periods.ts';
import { SYSTEM_IDS } from '../data/systems.ts';
import { owns } from './own.ts';
import { saveOf, saving } from './save.ts';

/** 三格班表的名稱 */
export const SLOTS = ['甲', '乙', '丙'];
/** 一條線的沙盒：三格班表共用同一組條件，才比得出高下 */
export interface BoxLine { slots: (Plan | null)[]; at: number; tune: Tune; pin: Pin; event: BoxEvent | null }
/** 沙盒的存檔，和主線完全分開 */
export interface BoxSave { kind: 'bypass-sandbox'; v: 1; last: LineId | null; /** 要不要提議 */ ideas: boolean; lines: Partial<Record<LineId, BoxLine>> }
const KEY = 'bypass-sandbox', NONE: BoxSave = { kind: 'bypass-sandbox', v: 1, last: null, ideas: true, lines: {} };

export const newLine = (def: LineDef): BoxLine => ({ slots: [def.level.start, null, null], at: 0, tune: plainTune(def), pin: kindsOf(def)[0], event: null });
const within = (x: unknown, { min, max }: { min: number; max: number }): x is number => typeof x === 'number' && x >= min && x <= max;
/** 壞掉的班表換成空的一格，壞掉的條件改回原本；其他照常讀進來 */
function readLine(def: LineDef, x: unknown): BoxLine | null {
  if (!object(x) || !Array.isArray(x.slots)) return null;
  const { plan } = checks(def), n = def.line.stations.length, plainOne = newLine(def), slots = SLOTS.map((_, k) => { const p = (x.slots as unknown[])[k]; return !plan(p) ? null : def.line.ring ? fromSlots(p as Plan) : refit(def, joinPlan(def, awake(p as Plan))); });
  const first = slots.findIndex((p) => p), at = whole(x.at, 0, SLOTS.length - 1) && slots[x.at] ? x.at : first, t = x.tune, e = x.event;
  const tune: Tune = object(t) && within(t.people, BOX.people) && whole(t.fleet, fleetRange(def).min, fleetRange(def).max) && object(t.stations) && Object.entries(t.stations).every(([i, v]) => whole(+i, 0, n - 1) && within(v, BOX.station)) ? { people: t.people, fleet: t.fleet, stations: t.stations as Tune['stations'] } : plainOne.tune;
  const event = object(e) && whole(e.i, 0, n - 1) && within(e.people, BOX.crowd) && whole(e.hour, DAY.from, DAY.to - 1) && within(e.minutes, BOX.minutes) ? { i: e.i, people: e.people, hour: e.hour, minutes: e.minutes } : null;
  const pins: Pin[] = [...kindsOf(def), 'crowd', ...(def.level.fixed || def.line.ring ? [] : ['fund' as const])], pin = pins.includes(x.pin as Pin) ? (x.pin as Pin) : plainOne.pin;
  return { slots: first < 0 ? plainOne.slots : slots, at: Math.max(0, at), tune, pin, event };
}
export function parseBox(text: string | null): BoxSave {
  let x: unknown;
  try { x = text && JSON.parse(text); } catch { return NONE; }
  if (!object(x) || x.kind !== NONE.kind || x.v !== 1 || !object(x.lines)) return NONE;
  const lines: BoxSave['lines'] = {};
  for (const [id, v] of Object.entries(x.lines)) { const def = Object.hasOwn(LINES, id) && LINES[id as LineId], one = def && readLine(def, v); if (one) lines[id as LineId] = one; }
  return { ...NONE, lines, ideas: x.ideas !== false, last: typeof x.last === 'string' && lines[x.last as LineId] ? (x.last as LineId) : null };
}

let box: BoxSave | null = null;
export const boxNow = (): BoxSave => { if (!box) { owns(); /* 自製路線要先登錄，它的班表才讀得進來 */ let t: string | null = null; try { if (saving) t = localStorage.getItem(KEY); } catch { /* 讀不到就從頭開始 */ } box = parseBox(t); } return box; };
/** 存不進去時回傳 false */
export function keepBox(patch: Partial<BoxSave>): boolean {
  box = { ...boxNow(), ...patch };
  if (!saving) return true;
  try { localStorage.setItem(KEY, JSON.stringify(box)); return true; } catch { return false; }
}
/** 刪掉一條線的沙盒 */
export const dropBox = (id: LineId) => { const { [id]: _, ...lines } = boxNow().lines; return keepBox({ lines, ...(box!.last === id && { last: null }) }); };
export const boxOf = (def: LineDef): BoxLine => boxNow().lines[def.id] ?? newLine(def);
/** 【沙盒與路線工坊，任何一條線達成幾級後開放】 */
export const BOX_AT = 3;
/** 目標比較少的路線，全部做完也算；已經開放全部工具的人本來就能自由玩 */
export const boxOpen = () => SYSTEM_IDS.some((s) => Object.entries(saveOf(s).lines).some(([id, p]) => !!p && (p.all || p.best >= Math.min(BOX_AT, LINES[id as LineId]!.course.goals.length))));
/** 主線目前的班表，只讀取。還沒玩過就沒有 */
export const mainPlan = (id: LineId): Plan | null => { if (isOwn(id)) return null; const p = saveOf(systemOf(id)).lines[id]?.plan; if (LINES[id]?.line.ring) return p ? fromSlots(p) : null; return p?.services.length ? joinPlan(LINES[id]!, p) : null; };

/** 【提議】一次一句，沒有獎懲。pin 是順便釘選的數字 */
export const IDEAS: { text: string; pin: Pin; /** 不能改建的路線不提 */ build?: true; /** 不能放人潮的路線不提 */ event?: true }[] = [
  { text: '不蓋任何待避線，最擠能壓到幾 %？', pin: 'crowd', build: true },
  { text: '只用一半的車，還開得成嗎？', pin: 'fleet' },
  { text: '把全線人數調成 2 倍，撐得住嗎？', pin: 'crowd' },
  { text: '挑一站把人數調成 4 倍，看看哪裡先擠。', pin: 'crowd' },
  { text: '額度隨便花，遠程旅客最快幾分到？', pin: 'far', build: true },
  { text: '只留一種車，每站都停，會差多少？', pin: 'far' },
  { text: '最擠維持不變，能少用幾組車？', pin: 'fleet' },
  { text: '甲多開快車，乙多開區間車。哪一份好？', pin: 'far' },
  { text: '在最小的車站放一場大人潮試試。', pin: 'crowd', event: true },
  { text: '拆掉一處設施，看它到底有沒有用。', pin: 'fund', build: true },
];
