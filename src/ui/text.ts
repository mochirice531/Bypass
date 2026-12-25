/** 千分位 */
export const fmt = (v: number) => Math.round(v).toLocaleString('en-US');
/** 十以內的國字數字，用在「早尖峰五級」這類詞 */
export const num = (v: number) => '零一兩三四五六七八九十'[v] ?? String(v);
