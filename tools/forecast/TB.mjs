// 產生 src/data/flow/TB.ts：舊金山灣區捷運經過海底隧道的四條路線，客流是推估的。用法：node tools/forecast/TB.mjs
import { forecast } from './lib.mjs';

/**
 * 欄位說明見 lib.mjs。本站人數取自英文維基百科「List of Bay Area Rapid Transit stations」所列的一天平均人數（2026 年 8 月），乘 2 算成上下車。
 * 那份人數含不走隧道的橘線，這裡沒有扣掉。Daly City 的轉乘是再往南到機場與 Millbrae 的人，Pittsburg / Bay Point 的轉乘是往 Antioch 的人，都是假設值。
 * 隧道最擠的一小時 28,000 人，出自 2016 年 Bay Area Council Economic Institute 的報告，經英文維基百科「Transbay Tube」引用。
 */
const ROWS = [
  ['Daly City', 0, 11.25, .8, 14, .55],
  ['Balboa Park', 2.8, 9.9, .62, 0, 0],
  ['Glen Park', 4.7, 7.56, .8, 0, 0],
  ['24th St', 7.4, 13, .6, 0, 0],
  ['16th St', 9.0, 13.48, .5, 0, 0],
  ['Civic Center', 10.9, 24.7, .14, 0, 0],
  ['Powell St', 11.6, 28.4, .1, 0, 0],
  ['Montgomery St', 12.5, 33.6, .04, 0, 0],
  ['Embarcadero', 13.1, 41.3, .05, 0, 0],
  ['West Oakland', 22.9, 9.6, .75, 0, 0],
  ['12th St', 25.1, 12.2, .22, 0, 0],
  ['19th St', 25.7, 12.1, .28, 0, 0],
  ['MacArthur', 28.3, 9.7, .66, 0, 0],
  ['Rockridge', 30.6, 6.9, .78, 0, 0],
  ['Orinda', 38.3, 3.5, .88, 0, 0],
  ['Lafayette', 44.2, 4.4, .88, 0, 0],
  ['Walnut Creek', 49.8, 7.1, .76, 0, 0],
  ['Pleasant Hill', 52.7, 6.3, .82, 0, 0],
  ['Concord', 58.7, 6.2, .84, 0, 0],
  ['North Concord', 62.3, 1.7, .86, 0, 0],
  ['Pittsburg/Bay Point', 70.1, 5.3, .92, 5, .92],
  ['Ashby', 31.2, 5.0, .72, 0, 0],
  ['Downtown Berkeley', 33.2, 14.6, .34, 0, 0],
  ['North Berkeley', 34.7, 4.5, .84, 0, 0],
  ['El Cerrito Plaza', 38.5, 4.8, .84, 0, 0],
  ['El Cerrito del Norte', 41.7, 8.7, .86, 0, 0],
  ['Richmond', 45.4, 5.8, .82, 0, 0],
  ['Lake Merritt', 25.7, 6.4, .42, 0, 0],
  ['Fruitvale', 30.6, 9.0, .76, 0, 0],
  ['Coliseum', 34.3, 5.8, .64, 0, 0],
  ['San Leandro', 39.4, 7.8, .8, 0, 0],
  ['Bay Fair', 43.8, 6.0, .78, 0, 0],
  ['Castro Valley', 48.7, 3.0, .9, 0, 0],
  ['West Dublin', 62.7, 3.2, .78, 0, 0],
  ['Dublin/Pleasanton', 65.5, 7.8, .84, 0, 0],
  ['Hayward', 48.8, 5.3, .78, 0, 0],
  ['South Hayward', 53.9, 3.5, .88, 0, 0],
  ['Union City', 60.4, 4.7, .84, 0, 0],
  ['Fremont', 66.0, 5.1, .8, 0, 0],
  ['Warm Springs', 73.4, 3.2, .72, 0, 0],
  ['Milpitas', 85.5, 3.7, .62, 0, 0],
  ['Berryessa', 90.8, 4.0, .76, 0, 0],
];
/** 各站往起點的前一站 */
const PARENT = { 21: 12, 27: 9, 35: 31 }, up = (i) => PARENT[i] ?? i - 1, chain = (i) => { const l = []; for (let v = i; v >= 0; v = up(v)) l.push(v); return l; };
forecast({
  id: 'TB', title: '舊金山灣區捷運經過海底隧道的四條路線', rows: ROWS, parent: PARENT, section: { from: 9, people: 28000 }, far: 34,
  // 從一條支線到另一條支線的人搭橘線，不算在這裡
  omit: (i, j) => !chain(i).includes(j) && !chain(j).includes(i),
  notes: ['依序是共用的一段（Daly City 到 West Oakland）與黃線、紅線、藍線、綠線的支線。', '依據：英文維基百科所列各站一天平均人數（2026 年 8 月），以及隧道最擠的一小時 28,000 人（2016 年）；其餘比例是假設值，寫在產生程式裡。'],
});
