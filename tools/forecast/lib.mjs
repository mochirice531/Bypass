// 沒有公開起訖資料的路線，共用 src/core/forecast.ts 的推估方法，路線工坊用的也是同一份。各線的數字與說明寫在自己的檔案裡
import fs from 'node:fs';
import { EARLY, forecast as run, SHAPE } from '../../src/core/forecast.ts';

export { EARLY, SHAPE };
const sum = (a) => a.reduce((x, y) => x + y, 0);

/** 欄位的意思見 src/core/forecast.ts；id、title、notes 寫進產生的檔案 */
export function forecast({ id, title, notes, ...rest }) { write({ id, title, notes, rows: rest.rows }, run(rest)); }
export { run };
/** 把算好的各小時寫成檔案。合併好幾份推估時直接用它 */
export function write({ id, title, notes, rows }, { hours, back, ahead }) {
  const n = rows.length;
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
