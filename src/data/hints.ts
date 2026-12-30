import type { Tool } from '../core/unlock.ts';
import type { Mode } from '../ui/LineView.tsx';
import type { PeriodId } from './periods.ts';

/** 判斷提示時機用的現況 */
export interface Now {
  best: number; tools: Set<Tool>; mode: Mode; diagram: boolean;
  period: PeriodId; own: boolean; // 正在看哪個時段；晚尖峰的班距是否已經另外設定
  full: number; // 全程車每小時幾班
  short: boolean; jam: boolean; // 已經加開區間車；有車站的人上不了車
  spent: number; // 已用的建設額度
  loops: number; // 有待避線的站數
  sites: number; // 路線圖上標出幾個待避線候選站
  over?: boolean; // 第一件疏運：照現在的安排月台會滿，還有預備車可以排
  lesson: boolean; // 新手教學中：下一步由 lessonStep 指
  surge: 'plan' | 'run' | 'done' | null; desk: 'track' | 'table'; placed: number; // 疏運的階段、目前分頁、已排幾組
}

/**
 * 新手引導：整個畫面變暗，只照亮要介紹的地方，按任意位置關閉。
 * 每則只教一件事，等用得到時才出現；玩家已經自己做過（done）就不再出現。
 * 要新增時在這裡加一筆，並在目標元素加上 data-hint。內容與時機見規劃書 6.1。
 */
export interface Hint {
  id: string;
  target: string; // 對應元素的 data-hint。開頭是 [ 時當成選擇器
  title: string; // 照亮時的大字：要做什麼
  more: string; // 小字：做了會怎樣
  ready: (n: Now) => boolean;
  done?: (n: Now) => boolean;
  /** 在哪個檢視才有用。只有教學會自動切過去，平常在切換按鈕上亮一個點，等玩家自己過去才出現 */
  mode?: Mode;
  /** 停手幾秒後才出現，讓玩家先自己試 */
  idle?: number;
  /** 開場說明：一則接一則，看完才讓「加開區間車」閃爍。文字裡的 {…} 由現況填入 */
  tour?: true;
  /** 說明最後一則的按鈕：直接替玩家按下照亮的按鈕 */
  act?: string;
  /** 只是指出來看，按在圈內不會執行那個按鈕 */
  look?: true;
  /** 新手教學的下一步：還沒做到就會再出現，不記進「看過的提示」 */
  step?: true;
  /** 班表有撞線時也能出現；其他的提示要等修好，免得以為照做就能解決 */
  fix?: true;
  /** 畫一張小圖：慢車在 from 站等，快車才不會在 to 站追上 */
  why?: { from: string; to: string };
}
/** 【停手幾秒後指出下一步】太短會打斷剛按下的動作，太長會以為沒有下一步 */
const SOON = 0.8;
const calm = (n: Now) => !n.surge;
const opening = (n: Now) => calm(n) && n.best === 0 && !n.short && n.full > 0, begun = (n: Now) => n.best > 0 || n.short;
export const HINTS: Hint[] = [
  { id: 'rate', target: 'rate', title: '混雜率 {rate}%', more: '100% 是剛好載滿，越大越擠。先降到 180%', tour: true, look: true, mode: 'route', idle: SOON, ready: opening, done: begun },
  { id: 'jam', target: '[data-spot="{spot}"]', title: '{name}塞爆了', more: '車太滿，每小時約 {left} 人上不了車', tour: true, look: true, mode: 'route', ready: (n) => opening(n) && n.jam, done: begun },
  { id: 'system', target: 'mode-system', title: '人太多，就改班表', more: '上面的按鈕能切換畫面，「運行系統」用來改班表', act: '運行系統', tour: true, mode: 'route', ready: opening, done: begun },
  { id: 'short', target: 'add-short', title: '先加開區間車', more: '只跑最擠的那一段，車來得更密', act: '加開區間車', tour: true, mode: 'system', ready: opening, done: begun },
  { id: 'direction', target: 'direction', title: '按一下，換個方向', more: '箭頭指向列車前進的方向。傍晚的人潮會反過來', ready: (n) => calm(n) && n.best >= 5 && n.period === 'pm' && n.own },
  { id: 'headway', target: 'more-full', title: '按 ＋，車來得更密', more: '最擠的是全程車，就從它開始', mode: 'system', idle: 10, ready: (n) => calm(n) && !n.lesson && n.best === 1 && n.full === 6, done: (n) => n.full > 6 },
  { id: 'day', target: 'day', title: '拖動曲線，看一整天', more: '兩條線是兩個方向，傍晚會反過來', ready: (n) => calm(n) && n.best >= 2 && !n.sites && n.mode !== 'system' }, // 正在選候選站時先不打斷
  { id: 'site', target: 'site', title: '點黑色標記，比一比', more: '每站的費用與效果都不同，選一處', mode: 'hard', fix: true, ready: (n) => calm(n) && !n.lesson && n.sites > 1 },
  { id: 'trust', target: 'trust', title: '蓋設施會佔用建設額度', more: '拆掉就空出來，放心試', mode: 'hard', ready: (n) => calm(n) && n.spent > 0 },
  { id: 'hard', target: 'mode-hard', title: '蓋和拆，都在這裡', more: '切到「軌道」，再點車站', idle: 3, ready: (n) => calm(n) && n.spent > 0 && n.mode !== 'hard', done: (n) => n.mode === 'hard' && !n.surge },
  { id: 'diagram', target: 'diagram', title: '一次看完整小時的車', more: '兩條線交叉的地方就是撞線', fix: true, ready: (n) => calm(n) && n.best >= 3, done: (n) => n.diagram },
  { id: 'surge', target: 'mark', title: '點黃色圓鈕接任務', more: '省下的預備車，這時派得上用場', mode: 'route', ready: (n) => calm(n) && !n.lesson && n.best >= 4 },
  { id: 'lane', target: 'lane', title: '點這裡，排一班車', more: '月台快滿時到站，一趟載最多', ready: (n) => n.surge === 'plan' && n.desk === 'track' && !n.placed, done: (n) => n.placed > 0 },
  { id: 'lane-more', target: 'lane', title: '一班不夠，再排一班', more: '不然到了這時候，月台又會滿', ready: (n) => n.surge === 'plan' && n.desk === 'track' && n.placed === 1 && !!n.over, done: (n) => n.placed > 1 },
  { id: 'begin', target: 'begin', title: '排好就開始', more: '進行中隨時能暫停、加派或調整', ready: (n) => n.surge === 'plan' && n.placed > 0, done: (n) => n.surge === 'run' },
  { id: 'evening', target: 'more-pm', title: '按 ＋，只加傍晚的班次', more: '停靠站和軌道全天共用，只有班距分開', mode: 'system', idle: 3, ready: (n) => calm(n) && n.best >= 5 && n.best < 7 && n.period === 'pm' && n.mode === 'system', done: (n) => n.own },
  { id: 'goals', target: 'goals', title: '新要求，順序不限', more: '點開看是誰提的、還差多少', ready: (n) => calm(n) && n.best >= 7 && n.mode !== 'route' },
  { id: 'works', target: 'section', title: '點兩站之間，增建軌道', more: '快車走外側，慢車不必停下來等', mode: 'hard', idle: 2, ready: (n) => calm(n) && n.tools.has('works') },
  { id: 'gear', target: 'section', title: '點兩站之間，蓋袋狀軌', more: '列車能在這裡掉頭，也能停預備車', mode: 'hard', ready: (n) => calm(n) && n.tools.has('gear') },
  { id: 'platform', target: 'loop', title: '這站能改建成多月台', more: '快慢車能同時停靠；旁邊加橫渡線，還能快速掉頭', mode: 'hard', ready: (n) => calm(n) && n.tools.has('platform') && n.loops > 0 },
  { id: 'dwell', target: 'dwell', title: '停幾秒，也能自己決定', more: '停得短比較快，太短會來不及上下車', mode: 'system', ready: (n) => calm(n) && n.tools.has('dwell') },
];

/** 新手教學挑下一步用的現況。班次是每小時幾班，沒有這種車時是 0 */
export interface Course {
  best: number; mode: Mode; full: number; short: number; express: number;
  /** 現在這一版為什麼不能開 */ blocked: 'conflict' | 'fleet' | null;
  /** 解得開撞線的車站；undefined 是還在找 */ site: number | null | undefined;
  /** 區間車沒有經過最擠的那一段 */ astray?: boolean;
  loops: number; /** 正打開哪一站的面板 */ open: number | null; /** 打開的那一站有待避線 */ built: boolean;
  names: { site: string; /** 快車在哪一站追上慢車 */ clash?: string; fleet: string; /** 最擠的那一段 */ busy?: string; /** 現在的混雜率 */ rate?: number };
}
const step = (target: string, title: string, more: string, rest: Partial<Hint> = {}): Hint => ({ id: 'step', target, title, more, idle: SOON, step: true, ready: () => true, ...rest });
/** 編排班表的一步：照亮那種車的 ＋ 或 − */
const tap = (target: string, title: string, more: string, idle = SOON) => step(target, title, more, { mode: 'system', idle });
const NAME = { full: '全程車', short: '區間車', express: '快車' };
/**
 * 新手教學的下一步。畫面下方沒有提示條，所以每一步都直接照亮要按的按鈕或車站。
 * 教混雜率怎麼看、三個畫面怎麼切換，再教區間車、快車（和待避線）、疏運。其餘的目標留給玩家自己解。
 * 照著做一定到得了第一件疏運，tests/lesson.test.ts 會實際走一遍。
 */
export function lessonStep(n: Course): Hint | null {
  const less = (k: keyof typeof NAME) => `less-${k}`;
  /** 待避線蓋的位置配不起來：拆掉換站 */
  const elsewhere = () => (n.mode !== 'hard' ? step('mode-hard', '待避線能換地方', '到「軌道」拆掉它，再挑別的站', { idle: 4 })
    : n.open !== null && n.built ? step('build-passing', '按「拆除」', '額度會空出來，再蓋到別站') : step('loop', '點有待避線的站', '拆掉它，換一站試試', { mode: 'hard' }));
  if (!n.full) return tap('add-full', '加開全程車', '每一站都要有車停');
  if (n.short && n.astray) return tap('ends-short', '區間車跑錯段了', `起訖站要包含最擠的${n.names.busy}`, 4);
  if (n.blocked === 'fleet') return tap(less(n.full > 8 ? 'full' : n.short > 6 ? 'short' : n.express > 2 ? 'express' : 'full'), '車不夠了，按 −', n.names.fleet);
  if (n.blocked === 'conflict') {
    // 有快車才需要待避線
    if (n.express && n.site === undefined) return null;
    if (n.express && n.site !== null) {
      if (n.mode !== 'hard') return step('mode-hard', '快車追上慢車了', '到「軌道」蓋待避線，讓慢車先讓開');
      if (n.open === n.site) return step('build-passing', '按「加蓋」', '會佔用建設額度，拆掉就空出來');
      return step(`[data-at="${n.site}"]`, `點${n.names.site}`, n.names.clash ? `要在追上之前，先讓慢車停下來。快車是在${n.names.clash}追上的` : '慢車在這一站等，快車就能先走', { mode: 'hard', ...(n.names.clash && { why: { from: n.names.site, to: n.names.clash } }) });
    }
    if (n.loops && n.express === 2 && n.full <= 8 && n.short <= 4) return elsewhere();
    const why = '後面的車追上前車了';
    if (n.full < 6) return tap('more-full', why, '全程車按 ＋，讓時刻錯開');
    const k = n.express > 2 ? 'express' : n.full > 8 && n.express ? 'full' : n.short > 2 ? 'short' : 'full';
    return tap(less(k), why, `${NAME[k]}按 −，讓時刻錯開`);
  }
  if (!n.short) return tap('add-short', '先加開區間車', '只跑最擠的那一段，車來得更密');
  if (n.best < 1) return n.full < 8 ? tap('more-full', '按 ＋，車來得更密', '最擠的是全程車，就從它開始', 4) : tap('more-short', '區間車也按 ＋', '只補最擠的那一段，比較省車', 4);
  if (!n.express && n.mode !== 'system') return step('mode-system', `混雜率降到 ${n.names.rate}% 了`, '再按「運行系統」，加快車讓遠程旅客早點到');
  if (!n.express) return tap('add-express', '加開快車', '少停幾站，遠程旅客早點到');
  if (n.mode !== 'route') return step('mode-route', '按「路線」，看整條線', '列車、人潮和要處理的任務都在這裡');
  return step('mark', '點黃色圓鈕接任務', '沒有開出去的車，這時派得上用場', { mode: 'route' });
}
export const TOUR = HINTS.filter((h) => h.tour);
/** 把現況填進文字與目標 */
export const fillHint = (h: Hint, facts: Record<string, string | number>): Hint => { const f = (t: string) => t.replace(/\{(\w+)\}/g, (_, k: string) => String(facts[k] ?? '')); return { ...h, target: f(h.target), title: f(h.title), more: f(h.more) }; };
/** 已經開放、可以在選單重看的提示。只有疏運中才看得到的不列；開場說明只列第一則，會接著播完 */
export const replayable = (n: Now) => HINTS.filter((h) => !['lane', 'lane-more', 'begin'].includes(h.id) && (!h.tour || h === TOUR[0]) && h.ready({ ...n, surge: null, best: h.id === 'headway' && n.best >= 1 ? 1 : n.best, mode: h.id === 'hard' ? 'route' : h.id === 'trust' || h.id === 'goals' ? 'system' : n.mode }));
