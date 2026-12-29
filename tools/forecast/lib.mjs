// 沒有公開起訖資料的路線，共用這一份推估方法。各線的數字與說明寫在自己的檔案裡
import fs from 'node:fs';

const sum = (a) => a.reduce((x, y) => x + y, 0);
/** 每小時的人數，以最擠的一小時為 1。6 時到 23 時；參考一般通勤路線的形狀 */
export const SHAPE = [0.24, 0.78, 1, 0.45, 0.24, 0.2, 0.2, 0.21, 0.22, 0.27, 0.36, 0.56, 0.68, 0.5, 0.34, 0.28, 0.22, 0.11];
/** 有多像早上（1）或傍晚（0）；傍晚是早上的反方向 */
export const EARLY = [1, 1, 1, 0.88, 0.7, 0.58, 0.52, 0.48, 0.42, 0.34, 0.24, 0.1, 0.04, 0.06, 0.08, 0.1, 0.12, 0.2];

/**
 * rows 每列：站名、離第 0 站幾公里、本站一天上下車的人（千人）、住在附近的比例、從別線轉來轉走的人（千人）、早上轉進這條線的比例。
 * 支線接在主線後面，parent 寫出支線的第一站接在哪一站。
 * section：【校準】早上最擠的一小時，section.from 站往起點方向開出的人數是 section.people；section.way 是 1 時改看往站號遞增方向進站的人數。
 * far：【旅行距離傾向】公里；near：【短程少搭車】幾公里以內多半走路或騎車。
 * extra：另外加上去的旅客（例如機場），每小時一張表。
 * omit：不算在這條線的起訖，例如兩端都在本線上的人，他們搭的是本線的車。
 */
export function forecast({ id, title, rows, parent = {}, section, far = 20, near = 2, shape = SHAPE, early = EARLY, extra, omit = () => false, notes }) {
  const n = rows.length, up = rows.map((_, i) => parent[i] ?? i - 1), chain = (i) => { const l = []; for (let v = i; v >= 0; v = up[v]) l.push(v); return l; }, chains = rows.map((_, i) => chain(i));
  const meet = (a, b) => chains[a].find((v) => chains[b].includes(v)), km = (a, b) => rows[a][1] + rows[b][1] - 2 * rows[meet(a, b)][1];
  const on = rows.map((r) => r[2] * r[3] + r[4] * r[5]), out = rows.map((r) => r[2] * (1 - r[3]) + r[4] * (1 - r[5])), even = sum(on) / sum(out), off = out.map((v) => v * even);
  // 反覆調整，讓每站的上車與下車人數比例都對得上
  let od = rows.map((_, i) => rows.map((_, j) => { const d = km(i, j); return i === j || omit(i, j) ? 0 : Math.exp(-d / far) * (d < near ? 0.2 : 1); }));
  for (let k = 0; k < 300; k++) {
    for (let i = 0; i < n; i++) { const f = on[i] / sum(od[i]); od[i] = od[i].map((v) => v * f); }
    for (let j = 0; j < n; j++) { const f = off[j] / sum(od.map((r) => r[j])); for (const r of od) r[j] *= f; }
  }
  /** 經過「a 站的前一站到 a 站」這一段的人；back 是往起點方向 */
  const flip = (m) => m.map((_, i) => m.map((r) => r[i])), back = (m, a) => { let v = 0; for (let i = 0; i < n; i++) if (chains[i].includes(a)) for (let j = 0; j < n; j++) if (!chains[j].includes(a)) v += m[i][j]; return v; }, ahead = (m, a) => back(flip(m), a);
  const k = section.people / (section.way > 0 ? ahead : back)(od, section.from);
  od = od.map((r) => r.map((v) => v * k));
  const part = (r, a, b) => (a + b ? b / (a + b) : 0), xin = rows.map((r) => part(r, r[2] * r[3], r[4] * r[5])), xout = rows.map((r) => part(r, r[2] * (1 - r[3]), r[4] * (1 - r[5])));
  const hours = shape.map((s, h) => {
    const e = early[h], more = extra?.[h], m = od.map((r, i) => r.map((v, j) => Math.round(s * (e * v + (1 - e) * od[j][i]) + (more?.[i][j] ?? 0)))), ups = m.map(sum), downs = m.map((_, j) => sum(m.map((r) => r[j]))), mix = (a, b, i) => e * a[i] + (1 - e) * b[i];
    return { hour: h + 6, od: m, tin: ups.map((v, i) => Math.round(v * mix(xin, xout, i))), tout: downs.map((v, i) => Math.round(v * mix(xout, xin, i))) };
  });
  fs.writeFileSync(new URL(`../../src/data/flow/${id}.ts`, import.meta.url), `/**
 * ${title}的客流，是推估的：沒有公開從哪一站到哪一站的人數。
 * 編號從 0 開始，共 ${n} 站。
${notes.map((l) => ` * ${l}\n`).join('')} * 由程式產生，不要手改；重新產生：node tools/forecast/${id}.mjs
 */
import type { RealFlow } from '../realFlow.ts';
/** 6 時到 23 時，每小時一張 */
export const FLOWS: RealFlow[] = [
${hours.map((h) => `{ hour: ${h.hour},\n  od: [\n${h.od.map((r) => `    [${r.join(',')}],`).join('\n')}\n  ],\n  tin: [${h.tin.join(',')}],\n  tout: [${h.tout.join(',')}],\n},`).join('\n')}
];
`);
  const m = hours[2].od, each = (f) => Array.from({ length: n - 1 }, (_, a) => Math.round(f(m, a + 1))).join(' ');
  console.log('8 時 往起點', each(back)); console.log('8 時 往終點', each(ahead));
  console.log('一天搭乘（千人次）', Math.round(sum(hours.flatMap((h) => h.od.map(sum))) / 1000), '各站人數的一半', Math.round(sum(rows.map((r) => r[2] + r[4])) / 2));
}
