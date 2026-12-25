// 產生 src/data/flow/LG.ts：萬大線第一期還沒通車，客流是推估的。用法：node tools/forecast/LG.mjs
import fs from 'node:fs';

/**
 * 規劃報告表 5.2.3-3（方案二，目標年民國 120 年）的上午尖峰小時：搭上本線、離開本線、由別線轉入、轉往別線。
 * 那是第一、二期都通車的數字，這裡只取第一期的車站，並去掉中和高中與第二期之間的轉乘。
 */
const ROWS = [
  ['中正紀念堂', 784, 2991, 6797, 17651], ['植物園', 2631, 4014, 0, 0], ['廈安', 4152, 1431, 0, 0], ['加蚋', 3592, 1265, 0, 0],
  ['永和永平國小', 2219, 1396, 0, 0], ['中和', 1656, 3765, 2810, 4937], ['連城錦和', 2114, 1788, 0, 0], ['中和高中', 1338, 558, 0, 0], ['莒光', 2500, 1266, 0, 0],
];
const DAY = 247000; // 官方預估第一期的每日運量
const NEAR = 0.35; // 【只坐一站的人，是坐遠一點的人的幾倍】短程多半改搭公車或走路
/** 每小時的人數，以早上 8 時為 1：照中和新蘆線 2026 年 11 月平日。6 時到 23 時 */
const SHAPE = [0.12, 0.59, 1, 0.54, 0.31, 0.27, 0.28, 0.3, 0.26, 0.27, 0.4, 0.64, 0.89, 0.55, 0.33, 0.33, 0.26, 0.1];
/** 有多像早上（1）或傍晚（0）；傍晚是早上的反方向 */
const EARLY = [1, 1, 1, 0.9, 0.7, 0.55, 0.5, 0.5, 0.5, 0.45, 0.3, 0.1, 0, 0.05, 0.1, 0.1, 0.15, 0.2];

const n = ROWS.length, on = ROWS.map((r) => r[1] + r[3]), off = ROWS.map((r) => r[2] + r[4]);
const sum = (a) => a.reduce((x, y) => x + y, 0), peak = DAY / sum(SHAPE);
const board = on.map((v) => (v / sum(on)) * peak), leave = off.map((v) => (v / sum(off)) * peak);
// 反覆調整，讓每站的上車與下車人數都對得上
const od = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Math.abs(i - j) === 1 ? NEAR : 1)));
for (let k = 0; k < 200; k++) {
  for (let i = 0; i < n; i++) { const f = board[i] / sum(od[i]); od[i] = od[i].map((v) => v * f); }
  for (let j = 0; j < n; j++) { const f = leave[j] / sum(od.map((r) => r[j])); for (const r of od) r[j] *= f; }
}
const xin = ROWS.map((r) => r[3] / (r[1] + r[3])), xout = ROWS.map((r) => r[4] / (r[2] + r[4]));
const hours = SHAPE.map((s, h) => {
  const e = EARLY[h], m = od.map((r, i) => r.map((v, j) => Math.round(s * (e * v + (1 - e) * od[j][i]))));
  const up = m.map(sum), down = m.map((_, j) => sum(m.map((r) => r[j]))), mix = (a, b, i) => e * a[i] + (1 - e) * b[i];
  return { hour: h + 6, od: m, tin: up.map((v, i) => Math.round(v * mix(xin, xout, i))), tout: down.map((v, i) => Math.round(v * mix(xout, xin, i))) };
});
const text = `/**
 * 萬大線第一期的客流，是推估的：這條線還沒通車，沒有真實資料。
 * 編號從 0 開始，依序是中正紀念堂到莒光，共 ${n} 站。
 * 依據：官方預估每日 24.7 萬人次；各站比例取自可行性與規劃報告的上午尖峰預測；一天裡的起伏照中和新蘆線 2026 年 11 月平日。
 * 由程式產生，不要手改；重新產生：node tools/forecast/LG.mjs
 */
import type { RealFlow } from '../realFlow.ts';
/** 6 時到 23 時，每小時一張 */
export const FLOWS: RealFlow[] = [
${hours.map((h) => `{ hour: ${h.hour},\n  od: [\n${h.od.map((r) => `    [${r.join(',')}],`).join('\n')}\n  ],\n  tin: [${h.tin.join(',')}],\n  tout: [${h.tout.join(',')}],\n},`).join('\n')}
];
`;
fs.writeFileSync(new URL('../../src/data/flow/LG.ts', import.meta.url), text);
const m = hours[2].od, load = (a) => { let v = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (a > 0 ? i <= a - 1 && j >= a : j <= a - 1 && i >= a) v += m[i][j]; return v; };
console.log('8 時各區間 往莒光', Array.from({ length: n - 1 }, (_, a) => load(a + 1)).join(' '));
const back = (a) => { let v = 0; for (let i = a; i < n; i++) for (let j = 0; j < a; j++) v += m[i][j]; return v; };
console.log('8 時各區間 往中正', Array.from({ length: n - 1 }, (_, a) => back(a + 1)).join(' '), '一天', sum(hours.flatMap((h) => h.od.map(sum))));
