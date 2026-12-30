/** 千分位 */
export const fmt = (v: number) => Math.round(v).toLocaleString('en-US');
/** 十以內的國字數字，用在「早尖峰五級」這類詞 */
export const num = (v: number) => '零一兩三四五六七八九十'[v] ?? String(v);
/** 車種色塊的底：同色的車種加白線或白點 */
export const paint = (s: { color: string; pattern?: 'stripe' | 'dot' }) => (s.pattern === 'stripe' ? `linear-gradient(#0000 38%,#fff 38% 62%,#0000 62%),${s.color}` : s.pattern === 'dot' ? `radial-gradient(circle,#fff 26%,#0000 32%),${s.color}` : s.color);
/** 畫布上的字型。畫布讀不到 CSS 的設定，所以寫在這裡 */
export const CANVAS_FONT = '"Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC",sans-serif';
/** 名稱是玩家打的字，放進圖檔前要轉換 */
export const safe = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
