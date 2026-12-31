import { PARAMS, type Params } from '../core/params.ts';
import type { Dir, Line, Meet, Plan, Service } from '../core/types.ts';
import type { RingEvent } from '../core/ringSurge.ts';
import type { SurgeEvent } from './events.ts';
import { DAY, periodAt, periodOf, PERIODS, type PeriodId } from './periods.ts';
import { type RealFlow } from './realFlow.ts';
import type { Link } from './links.ts';
import type { LineId } from './network.ts';
import type { Tune } from '../core/box.ts';

export type { LineId } from './network.ts';

/** far：遠程旅客平均幾分內到達；wait：從別線轉來的人平均等幾分內的車；reserve：要留下幾組預備車 */
export interface Goal { peak: number; far?: number; wait?: number; reserve?: number; /** 只有環狀線才有：要換車的人、三個小站平均幾分、被甩出去的人 */ change?: number; small?: number; thrown?: number; teach: string; /** 達成後增加多少額度（億） */ trust: number; /** 支線接進來以後才開始算 */ joined?: true }
/** 達成全部目標後的進階要求；順序不限，各給 1 億。都要先符合最後一級的混雜率與遠程時間，不要求預備車 */
export interface Extra { id: string; name: string; who: string; teach: string; peak?: number; far?: number; local?: number; /** 只有環狀線才有：要換車的人 */ change?: number; /** 從某一站上車的人，平均幾分內到。只能用在 line.slowOnly 的站 */ spot?: { i: number; max: number } }
export interface Level {
  start: Plan;
  fleet: number; // 車輛上限
  home?: true; // 環狀線：要換車的人改看從環裡回郊外的方向
  fixed?: string; // 軌道不能改建的理由，寫在軌道檢視。有寫的路線設備只能看，也沒有建設額度
  spot?: boolean; // 預備車不夠時，直接指出哪一種車比較空
  goals: Goal[]; // 由易到難
  extras: Extra[];
  far: { label: string; from: number[]; to: number[]; /** 看人比較少的方向：早上趕飛機的人和上班的人走相反方向 */ back?: true };
  local: { label: string; from: number[]; /** 沒有寫就是任何一站 */ to?: number[]; max: number };
}
/** 車種的樣板。full、short、express 每條線都有；其他快車的代號以 express- 開頭 */
export type Template = 'full' | 'express' | 'short' | `express-${string}`;

/** 走同一段軌道的其中一條線。軌道、班表與計算都是同一份，這裡只寫畫面怎麼分辨它們 */
export interface Route { /** 從起點開到哪一站 */ end: number; /** 終點放的字母牌 */ code: string; name: string; color: string; ink: string }

/** 一條路線要準備的內容。計算規則全部共用，不寫在這裡 */
export interface LineSpec {
  id: LineId;
  /** 站名與距離，人數由客流填入 */ base: Line;
  color: string; ink: string;
  flows: RealFlow[];
  /** 自製的路線：客流從哪裡來，寫在選單下方。內建的路線寫在 credits.ts */ source?: string;
  /** 各時段人比較多的方向 */ dirs: Record<PeriodId, Dir>;
  /** 【時段倍率】真實人數乘上幾倍，只能在 0.85 到 1.15 之間 */ scale?: Partial<Record<PeriodId, number>>;
  /** 和共用參數不同的地方，例如車型與行車間隔 */ params?: Partial<Params>;
  /** 這條線的問題，第一次進來時顯示的一句話 */ question: string;
  /** 選擇路線的頁面上補充的一句話 */ note?: string;
  /** 開局班表最擠多少 %（看轉乘時間的路線是平均等幾分），寫在選擇路線的頁面。由測試檢查 */ opening: number;
  /** 往站號遞增、遞減方向的說法，例如「往淡水」 */ ways: [string, string];
  level: Level;
  /** 晚尖峰的目標接在早尖峰後面 */ evening: Omit<Level, 'start' | 'fleet' | 'extras'>;
  templates: Record<'full' | 'express' | 'short', Omit<Service, 'id'>> & Record<`express-${string}`, Omit<Service, 'id'>>;
  /** 車種多過樣板時，依序使用的顏色 */ extraColors: string[];
  /** 疏運，依出現順序 */ surges: SurgeEvent[];
  /** 緊急事件；完成 after 件疏運後出現 */ emergency?: SurgeEvent & { after: number };
  /** 單線雙向的緊急事件；完成 after 件之後出現。不增加建設額度 */ outage?: SurgeEvent & { after: number };
  /** 環狀線的疏運；一般路線的寫在 surges */ closing?: RingEvent;
  /** 新手教學：工具逐步開放，搭配聚光提示。其他路線一開始就有全部工具 */ tutorial?: boolean;
  /** 各站可以轉乘的路線：站名 → 路線 */ links: Record<string, Link[]>;
  /** 車站小知識：站名 → 一句話 */ facts: Record<string, string>;
  /** 站名的讀音，寫在站名牌上 */ kana?: Record<string, string>;
  /** 車種的說明：車種名稱 → 一句話。名稱和中文不同的系統才需要 */ terms?: Record<string, string>;
  /** 軌道與車種和現實有什麼不同，寫在選單下方。沒有寫就是臺北各線共用的說法 */ fiction?: string;
  /** 別線的車何時到站。人少、不會擠的路線改看轉乘要等多久，畫面上取代混雜率 */ meets?: (Omit<Meet, 'people'> & { /** 別線在這個時段換成另一種班距 */ when?: Partial<Record<PeriodId, { every: number; at: number }>> })[];
  /** 加長列車的說明；沒有就是不能加長 */ longer?: string;
  /** 號誌更新的說明；沒有就是不能更新。更新後的間隔寫在 params.quick */ signal?: string;
  /** 班次最先卡住的地方：第 i 站和下一站之間，一小時最多過幾班；quick 是號誌更新後 */ gate?: { i: number; name: string; max: number; quick: number };
  /** 好幾條線共用軌道時，各是哪些線；左上角可以選看哪一條。越早分開的寫在越後面，並排的顏色才不會互相跨過 */ routes?: Route[];
  /** 沒有站號的系統：哪幾站畫成大圈。沒有寫就是端點、分岔站與能轉乘的站 */ hubs?: number[];
  /** 環狀線：開局有多少人要換車，寫在選擇路線的頁面。由測試檢查 */ change?: number;
  /** 月台畫面上的列車：幾節、每節一側幾個門。沒有寫就是臺北的 6 節 4 門 */ train?: { cars: number; doors: number };
}
export interface LineDef extends LineSpec {
  /** 早尖峰的路線，也用來查站名、距離與施工額度 */ line: Line;
  /** 某一小時的路線與客流；半夜沒有資料，用最後一小時的 */ lineAt(hour: number): Line;
  lineOf(id: PeriodId): Line;
  pm: Level;
  levelOf(id: PeriodId): Level;
  /** 整條路線的全部目標，依達成的順序 */ course: Level;
  /** 全部事件，依出現順序 */ events: SurgeEvent[];
  /** 不是內建的路線：背景程序沒有它的資料，計算時要一起送過去。內容不同，rev 就不同 */ own?: { rev: string; spec: LineSpec };
  /** 支線還沒接進來時的路線：前幾級目標只排它。站號、班表與設施都和接進來以後相通 */ early?: LineDef;
  /** 這是支線還沒接進來的那一份 */ part?: true;
  /** 要接進來的支線叫什麼 */ branch?: string;
  /** 支線和主線的人潮反方向時：曲線旁兩個方向的說法（順序同 ways），以及早尖峰的目標看哪裡 */ heads?: [string, string]; aim?: string;
  /** 沙盒：玩家調整的條件。主線沒有 */ box?: Tune;
  /** 這條線的疏運用什麼規模的月台；沙盒自己放的人潮照它 */ like?: Pick<SurgeEvent, 'limit' | 'dwell' | 'perDot' | 'rest'>;
}

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
const off = (od: number[][], i: number) => sum(od.map((r) => r[i]));

export function defineLine(spec: LineSpec): LineDef {
  const { base, flows, level } = spec, params = spec.params && { ...PARAMS, ...spec.params };
  const lines = new Map<number, Line>();
  let known: { busy: number[]; homes: NonNullable<Line['homes']> } | null = null;
  /** 各站一整天上下車的人數決定施工要佔多少額度，不隨時段改變。早上從各站上車、下車的人數，代表住在附近與在附近上班的人 */
  const folk = () => { if (!known) { const dawn = flows.find((f) => f.hour === PERIODS[0].hour)!.od; known = { busy: base.stations.map((_, i) => sum(flows.map((f) => sum(f.od[i]) + off(f.od, i)))), homes: { live: dawn.map(sum), work: dawn.map((_, i) => off(dawn, i)) } }; } return known; };
  /** 進出站只算在這一站進出閘門的人；從別線轉來或要轉走的另外列 */
  const lineAt = (hour: number): Line => {
    const h = hour < DAY.from || hour >= DAY.to ? DAY.to - 1 : hour, old = lines.get(h);
    if (old) return old;
    const f = flows.find((x) => x.hour === h)!, id = periodAt(h).id, k = spec.scale?.[id] ?? 1, od = k === 1 ? f.od : f.od.map((r) => r.map((v) => v * k));
    const line: Line = {
      ...base, id: `${base.id}-${h}`, peakDir: spec.dirs[id], first: spec.dirs.am, od, ...folk(), ...(params && { params }), ...(spec.meets && { meets: spec.meets.map(({ when, ...m }) => ({ ...m, ...when?.[id], people: (m.out ? f.tout : f.tin)[m.i] * k })) }),
      stations: base.stations.map((s, i) => { const by = (f.tin[i] + f.tout[i]) * k; return { ...s, inn: Math.round(Math.max(0, sum(od[i]) - f.tin[i] * k)), out: Math.round(Math.max(0, off(od, i) - f.tout[i] * k)), transfer: Math.round(by) || null }; }),
    };
    lines.set(h, line);
    return line;
  };
  const lineOf = (id: PeriodId) => lineAt(periodOf(id).hour);
  const pm: Level = { ...level, extras: [], ...spec.evening };
  /** 日間與夜間沒有要求，只看班表能不能成立 */
  const quiet: Level = { ...pm, goals: [], local: { ...pm.local, max: Infinity } };
  return {
    ...spec, get line() { return lineOf('am'); }, lineAt, lineOf, pm,
    levelOf: (id) => ({ am: level, noon: quiet, pm, night: quiet })[id],
    course: { ...level, goals: [...level.goals, ...pm.goals] },
    events: [...spec.surges, ...(spec.emergency ? [spec.emergency] : [])], like: spec.surges[0] ?? spec.emergency,
  };
}
