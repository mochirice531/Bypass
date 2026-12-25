import { expect, it } from 'vitest';
import { CREDITS } from '../src/data/credits.ts';
import pkg from '../package.json' with { type: 'json' };

const raw = import.meta.glob<string>(['../public/licenses.txt', '../node_modules/@fontsource-variable/*/LICENSE', '../node_modules/{react,react-dom,scheduler}/LICENSE'], { query: '?raw', import: 'default', eager: true, exhaustive: true });
const read = (p: string) => raw[`../${p}`].replace(/\r\n/g, '\n');

it('臺北捷運的客流照條款附件寫出機關、年份、資料名稱與條款', () => {
  const c = CREDITS[0].items[0];
  for (const x of ['臺北大眾捷運股份有限公司', '[2026]', '臺北捷運每日分時各站 OD 流量統計資料', '政府資料開放授權條款 (Open Government Data License)']) expect(c.notice).toContain(x);
  expect(c.links.map((l) => l[1])).toContain('https://data.gov.tw/license');
});

it('每個隨遊戲發布的字型與套件都附上授權全文', () => {
  const all = read('public/licenses.txt');
  for (const p of [...Object.keys(pkg.dependencies), 'scheduler']) expect(all, p).toContain(read(`node_modules/${p}/LICENSE`).trim());
});
