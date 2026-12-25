import type { Tool } from '../core/unlock.ts';
import type { Mode } from '../ui/LineView.tsx';
import type { PeriodId } from './periods.ts';

/** 判斷提示時機用的現況 */
export interface Now {
  best: number; tools: Set<Tool>; mode: Mode; diagram: boolean;
  period: PeriodId; own: boolean; // 正在看哪個時段；晚尖峰的班距是否已經另外設定
  full: number; // 全程車每小時幾班
  spent: number; // 已用的建設額度
  loops: number; // 有待避線的站數
  sites: number; // 路線圖上標出幾個待避線候選站
  surge: 'plan' | 'run' | 'done' | null; desk: 'track' | 'table'; placed: number; // 疏運的階段、目前分頁、已排幾組
}

/**
 * 新手引導：整個畫面變暗，只照亮要介紹的地方，按任意位置關閉。
 * 每則只教一件事，等用得到時才出現；玩家已經自己做過（done）就不再出現。
 * 要新增時在這裡加一筆，並在目標元素加上 data-hint。內容與時機見規劃書 6.1。
 */
export interface Hint {
  id: string;
  target: string; // 對應元素的 data-hint
  title: string; // 照亮時的大字：要做什麼
  more: string; // 小字：做了會怎樣
  ready: (n: Now) => boolean;
  done?: (n: Now) => boolean;
  /** 出現前先切到哪個檢視；「路線」檢視不顯示目標與額度 */
  mode?: Mode;
  /** 停手幾秒後才出現，讓玩家先自己試 */
  idle?: number;
}
const calm = (n: Now) => !n.surge;
export const HINTS: Hint[] = [
  { id: 'direction', target: 'direction', title: '按一下，換個方向', more: '箭頭指向列車前進的方向。傍晚的人潮會反過來', ready: (n) => calm(n) && n.best >= 5 && n.period === 'pm' && n.own },
  { id: 'headway', target: 'more-full', title: '按 ＋，車來得更密', more: '最擠的是全程車，就從它開始', mode: 'system', idle: 10, ready: (n) => calm(n) && n.best === 1 && n.full === 6, done: (n) => n.full > 6 },
  { id: 'day', target: 'day', title: '拖動曲線，看一整天', more: '兩條線是兩個方向，傍晚會反過來', ready: (n) => calm(n) && n.best >= 2 && !n.sites }, // 正在選候選站時先不打斷
  { id: 'site', target: 'site', title: '點黑色標記，比一比', more: '每站的費用與效果都不同，選一處', mode: 'hard', ready: (n) => calm(n) && n.sites > 1 },
  { id: 'trust', target: 'trust', title: '蓋設施會佔用建設額度', more: '拆掉就空出來，放心試', ready: (n) => calm(n) && n.spent > 0 && n.mode !== 'route' },
  { id: 'hard', target: 'mode-hard', title: '蓋和拆，都在這裡', more: '切到「軌道」，再點車站', idle: 3, ready: (n) => calm(n) && n.spent > 0 && n.mode !== 'hard', done: (n) => n.mode === 'hard' && !n.surge },
  { id: 'diagram', target: 'diagram', title: '一次看完整小時的車', more: '兩條線交叉的地方就是撞線', ready: (n) => calm(n) && n.best >= 3, done: (n) => n.diagram },
  { id: 'surge', target: 'mark', title: '點黃色圓鈕接任務', more: '省下的預備車，這時派得上用場', mode: 'route', ready: (n) => calm(n) && n.best >= 4 },
  { id: 'lane', target: 'lane', title: '點這條軸，排一班車', more: '人多的時候到站，一趟載最多', ready: (n) => n.surge === 'plan' && n.desk === 'track' && !n.placed, done: (n) => n.placed > 0 },
  { id: 'begin', target: 'begin', title: '排好就開始', more: '進行中隨時能暫停、加派或調整', ready: (n) => n.surge === 'plan' && n.placed > 0, done: (n) => n.surge === 'run' },
  { id: 'evening', target: 'more-pm', title: '按 ＋，只加傍晚的班次', more: '停靠站和軌道全天共用，只有班距分開', mode: 'system', idle: 3, ready: (n) => calm(n) && n.best >= 5 && n.best < 7 && n.period === 'pm' && n.mode === 'system', done: (n) => n.own },
  { id: 'goals', target: 'goals', title: '新要求，順序不限', more: '點開看是誰提的、還差多少', ready: (n) => calm(n) && n.best >= 7 && n.mode !== 'route' },
  { id: 'works', target: 'section', title: '點兩站之間，增建軌道', more: '快車走外側，慢車不必停下來等', mode: 'hard', idle: 2, ready: (n) => calm(n) && n.tools.has('works') },
  { id: 'gear', target: 'section', title: '點兩站之間，蓋袋狀軌', more: '列車能在這裡掉頭，也能停預備車', mode: 'hard', ready: (n) => calm(n) && n.tools.has('gear') },
  { id: 'platform', target: 'loop', title: '這站能改建成多月台', more: '快慢車能同時停靠；旁邊加橫渡線，還能快速掉頭', mode: 'hard', ready: (n) => calm(n) && n.tools.has('platform') && n.loops > 0 },
  { id: 'dwell', target: 'dwell', title: '停幾秒，也能自己決定', more: '停得短比較快，太短會來不及上下車', mode: 'system', ready: (n) => calm(n) && n.tools.has('dwell') },
];
/** 已經開放、可以在選單重看的提示。只有疏運中才看得到的不列 */
export const replayable = (n: Now) => HINTS.filter((h) => !['lane', 'begin'].includes(h.id) && h.ready({ ...n, surge: null, best: h.id === 'headway' && n.best >= 1 ? 1 : n.best, mode: h.id === 'hard' ? 'route' : h.id === 'trust' || h.id === 'goals' ? 'system' : n.mode }));
