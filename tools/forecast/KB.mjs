// 產生 src/data/flow/KB.ts：阪急神戸線沒有公開的起訖資料，客流是推估的。用法：node tools/forecast/KB.mjs
import fs from 'node:fs';

/**
 * 每列：站名、離大阪梅田幾公里、本站一天上下車的人（千人）、住在附近的比例、從別線轉來轉走的人（千人）、早上轉進神戸線的比例。
 * 本站人數取自阪急電鐵 2025 年平日的各站人數；大阪梅田、中津、十三有別條線，只取神戸線的一部分（推估）。
 * 轉乘人數由伊丹線、今津線、甲陽線與神戶高速線各站的人數推估。「住在附近的比例」是假設值：住宅區高，市中心與大學附近低。
 */
const ROWS = [
  ['大阪梅田', 0, 225, 0.06, 0, 0], ['中津', 0.9, 5, 0.4, 0, 0], ['十三', 2.4, 28, 0.35, 90, 0.16], ['神崎川', 4.1, 18.4, 0.55, 0, 0],
  ['園田', 7.2, 29, 0.8, 0, 0], ['塚口', 10.2, 43.9, 0.74, 30, 0.72], ['武庫之荘', 12.3, 47, 0.84, 0, 0], ['西宮北口', 15.6, 97, 0.56, 95, 0.74],
  ['夙川', 18.3, 25.8, 0.7, 18.7, 0.72], ['芦屋川', 21.0, 13.6, 0.65, 0, 0], ['岡本', 23.4, 26, 0.45, 0, 0], ['御影', 25.6, 15.5, 0.65, 0, 0],
  ['六甲', 27.4, 27, 0.42, 0, 0], ['王子公園', 29.2, 16.3, 0.5, 0, 0], ['春日野道', 30.7, 11.8, 0.6, 0, 0], ['神戸三宮', 32.3, 100.7, 0.28, 40, 0.68],
];
const PEAK = 35800; // 官方公布：早上最擠的一小時，神崎川到十三的人數（定員 24,768 人，混雜率 145%）
const FAR = 20; // 【旅行距離傾向】公里
const NEAR = 2; // 【短程少搭車】幾公里以內多半走路或騎車
/** 每小時的人數，以最擠的一小時為 1。6 時到 23 時；參考一般通勤路線的形狀 */
const SHAPE = [0.24, 0.78, 1, 0.45, 0.24, 0.2, 0.2, 0.21, 0.22, 0.27, 0.36, 0.56, 0.68, 0.5, 0.34, 0.28, 0.22, 0.11];
/** 有多像早上（1）或傍晚（0）；傍晚是早上的反方向 */
const EARLY = [1, 1, 1, 0.88, 0.7, 0.58, 0.52, 0.48, 0.42, 0.34, 0.24, 0.1, 0.04, 0.06, 0.08, 0.1, 0.12, 0.2];

const n = ROWS.length, sum = (a) => a.reduce((x, y) => x + y, 0);
const on = ROWS.map((r) => r[2] * r[3] + r[4] * r[5]), out = ROWS.map((r) => r[2] * (1 - r[3]) + r[4] * (1 - r[5])), even = sum(on) / sum(out), off = out.map((v) => v * even);
// 反覆調整，讓每站的上車與下車人數比例都對得上
let od = ROWS.map((a, i) => ROWS.map((b, j) => { const d = Math.abs(a[1] - b[1]); return i === j ? 0 : Math.exp(-d / FAR) * (d < NEAR ? 0.2 : 1); }));
for (let k = 0; k < 300; k++) {
  for (let i = 0; i < n; i++) { const f = on[i] / sum(od[i]); od[i] = od[i].map((v) => v * f); }
  for (let j = 0; j < n; j++) { const f = off[j] / sum(od.map((r) => r[j])); for (const r of od) r[j] *= f; }
}
/** 往大阪梅田方向，經過 a 站到 a−1 站的人 */
const back = (m, a) => { let v = 0; for (let i = a; i < n; i++) for (let j = 0; j < a; j++) v += m[i][j]; return v; };
const ahead = (m, a) => back(m.map((_, i) => m.map((r) => r[i])), a);
const k = PEAK / back(od, 3);
od = od.map((r) => r.map((v) => v * k));
const xin = ROWS.map((r) => (r[4] * r[5]) / (r[2] * r[3] + r[4] * r[5])), xout = ROWS.map((r) => (r[4] * (1 - r[5])) / (r[2] * (1 - r[3]) + r[4] * (1 - r[5])));
const hours = SHAPE.map((s, h) => {
  const e = EARLY[h], m = od.map((r, i) => r.map((v, j) => Math.round(s * (e * v + (1 - e) * od[j][i])))), up = m.map(sum), down = m.map((_, j) => sum(m.map((r) => r[j]))), mix = (a, b, i) => e * a[i] + (1 - e) * b[i];
  return { hour: h + 6, od: m, tin: up.map((v, i) => Math.round(v * mix(xin, xout, i))), tout: down.map((v, i) => Math.round(v * mix(xout, xin, i))) };
});
fs.writeFileSync(new URL('../../src/data/flow/KB.ts', import.meta.url), `/**
 * 阪急神戸線的客流，是推估的：阪急沒有公開從哪一站到哪一站的人數。
 * 編號從 0 開始，依序是大阪梅田到神戸三宮，共 ${n} 站。
 * 依據：阪急電鐵公布的 2025 年各站平日人數，以及早上最擠的一小時神崎川到十三有 ${PEAK.toLocaleString('en-US')} 人；其餘比例是假設值，寫在產生程式裡。
 * 由程式產生，不要手改；重新產生：node tools/forecast/KB.mjs
 */
import type { RealFlow } from '../realFlow.ts';
/** 6 時到 23 時，每小時一張 */
export const FLOWS: RealFlow[] = [
${hours.map((h) => `{ hour: ${h.hour},\n  od: [\n${h.od.map((r) => `    [${r.join(',')}],`).join('\n')}\n  ],\n  tin: [${h.tin.join(',')}],\n  tout: [${h.tout.join(',')}],\n},`).join('\n')}
];
`);
const m = hours[2].od, each = (f) => Array.from({ length: n - 1 }, (_, a) => Math.round(f(m, a + 1))).join(' ');
console.log('8 時 往梅田', each(back)); console.log('8 時 往神戶', each(ahead));
console.log('一天搭乘（千人次）', Math.round(sum(hours.flatMap((h) => h.od.map(sum))) / 1000), '各站人數的一半', Math.round(sum(ROWS.map((r) => r[2] + r[4])) / 2));
