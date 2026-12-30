// 產生 src/data/flow/KH.ts：空港線接進來以後的京急本線。用法：node tools/forecast/KH.mjs
import { run, write } from './lib.mjs';
import { AIR, ROWS as MAIN } from './KK.rows.mjs';
import { ROWS as HA, SHAPE } from './HA.rows.mjs';

/**
 * 兩份推估加在一起：本線各站之間的人，照 KK.mjs 的方法；起點或終點在空港線的人，照 HA.mjs 的方法。
 * 本線各站的人數是「全部」的人，已經包含搭空港線的人，所以先扣掉，才不會算兩次。
 * 京急蒲田原本用「從別線轉來」代替整條空港線，這裡拿掉。
 */
const N = MAIN.length, at = HA.map((r) => MAIN.findIndex((m) => m[0] === r[0])), air = [5, 4, 3, 2, 1, 0]; // 空港線從京急蒲田往外排
const to = HA.map((_, i) => (at[i] < 0 ? N + air.indexOf(i) : at[i]));
const rows = MAIN.map((r) => { const h = HA.find((x) => x[0] === r[0]); return h ? [r[0], r[1], r[2] - h[2], r[3], r[0] === AIR ? 0 : r[4] - h[4], r[5]] : r; });
const main = run({ rows, section: { from: 25, people: 31317 }, far: 12 }), side = run({ rows: HA, parent: { 10: 6 }, section: { from: 6, people: 14000 }, far: 60, near: 1.2, shape: SHAPE, omit: (i, j) => i >= 6 && j >= 6 });
const all = [...rows, ...air.map((i) => HA[i])], n = all.length, zero = () => Array(n).fill(0);
const hours = main.hours.map((h, k) => {
  const o = side.hours[k], od = Array.from({ length: n }, zero), tin = zero(), tout = zero();
  h.od.forEach((r, a) => { tin[a] += h.tin[a]; tout[a] += h.tout[a]; r.forEach((v, b) => { od[a][b] += v; }); });
  o.od.forEach((r, a) => { tin[to[a]] += o.tin[a]; tout[to[a]] += o.tout[a]; r.forEach((v, b) => { od[to[a]][to[b]] += v; }); });
  return { hour: h.hour, od, tin, tout };
});
/** 這一站與更外側的站，往品川方向開出多少人 */
const beyond = (a) => (i) => (a >= N ? i >= a : a > 10 ? i >= a && i < N : i >= a), back = (m, a) => { const on = beyond(a); return m.reduce((s, r, i) => s + (on(i) ? r.reduce((x, v, j) => x + (on(j) ? 0 : v), 0) : 0), 0); };
write({
  id: 'KH', title: '京急本線與空港線（品川到金沢文庫，支線從京急蒲田到羽田空港）', rows: all.map((r, i) => (i < N && at.includes(i) ? MAIN[i] : r)),
  notes: ['第 0 到 36 站是本線，第 37 到 42 站是糀谷到羽田空港第1・第2，接在第 10 站京急蒲田。', '依據與假設值見 tools/forecast 的 KK.mjs 與 HA.mjs；本線各站先扣掉搭空港線的人，再把兩份加在一起。'],
}, { hours, back, ahead: (m, a) => back(m.map((_, i) => m.map((r) => r[i])), a) });
