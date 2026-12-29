/** 達成幾個目標，或完成幾件疏運後，開放哪些工具。一次只給一批；還沒開放的工具不會出現在畫面上 */
export type Tool = 'stops' | 'express' | 'times' | 'surge' | 'gear' | 'platform' | 'dwell' | 'day' | 'works';
export const UNLOCKS: { at?: number; surges?: number; tool: Tool; name: string; use: string }[] = [
  { at: 1, tool: 'stops', name: '停靠站與起訖站', use: '在運行系統點車站，決定每種車停哪裡、開到哪裡。' },
  { at: 1, tool: 'express', name: '快車、待避線與建設額度', use: '快車少停幾站，讓遠程旅客早到。蓋設施會佔用建設額度。' },
  { at: 3, tool: 'times', name: '逐班時刻與運行圖', use: '移動個別班次，並在運行圖上看出撞線的位置。' },
  { at: 4, surges: 1, tool: 'surge', name: '疏運', use: '省下的預備車派得上用場了。點路線圖上的黃色圓鈕開始。' },
  { at: 5, tool: 'day', name: '各時段的班距', use: '傍晚可以另外設定多久一班，停靠站與軌道仍全天共用。' },
  { at: 7, tool: 'works', name: '增建軌道與加長列車', use: '新的要求出現了，靠班表做不到時就動工。' },
  { surges: 1, tool: 'gear', name: '袋狀軌', use: '讓列車能在中途掉頭，也能停放預備車。' },
  { surges: 2, tool: 'platform', name: '多月台與橫渡線', use: '快慢車同時停靠，走到對面就能換車。旁邊加上橫渡線，列車在月台就能掉頭。' },
  { surges: 3, tool: 'dwell', name: '停車時間', use: '自己決定每種車在每一站停幾秒。' },
];
const open = (u: (typeof UNLOCKS)[number], best: number, surges: number) => best >= (u.at ?? Infinity) || surges >= (u.surges ?? Infinity);
export const toolsAt = (best: number, all: boolean, surges = 0) => new Set(UNLOCKS.filter((u) => all || open(u, best, surges)).map((u) => u.tool));
/** 從 a 到 b 之間新開放的工具 */
export const newTools = (a: { best: number; surges: number }, b: { best: number; surges: number }) => UNLOCKS.filter((u) => !open(u, a.best, a.surges) && open(u, b.best, b.surges));
