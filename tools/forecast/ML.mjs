// 產生 src/data/flow/ML.ts：倫敦大都會線，客流是推估的。用法：node tools/forecast/ML.mjs
import { forecast } from './lib.mjs';

/**
 * 欄位說明見 lib.mjs。郊區各站取自英文維基百科「List of London Underground stations」所列 2024 年進出站人數，除以 300 當作平日一天（推估）。
 * 市區大站的人數含許多別的路線，這裡只取一部分；取多少、住在附近的比例與轉乘人數都是假設值。
 * Finchley Road 與 Wembley Park 的轉乘是換禧年線的人。最擠的一小時從 Wembley Park 往市區 24,000 人也是假設值，約是 24 班各載滿一車。
 */
const ROWS = [
  ['Aldgate', 0, 14, 0.08, 0, 0],
  ['Liverpool Street', 0.7, 40, 0.1, 0, 0],
  ['Moorgate', 1.2, 34, 0.06, 0, 0],
  ['Barbican', 1.9, 8, 0.3, 0, 0],
  ['Farringdon', 2.5, 26, 0.12, 0, 0],
  ["King's Cross", 4.4, 36, 0.3, 0, 0],
  ['Euston Square', 5.4, 18, 0.12, 0, 0],
  ['Great Portland St', 6, 10, 0.15, 0, 0],
  ['Baker Street', 7, 40, 0.2, 0, 0],
  ['Finchley Road', 10.5, 6, 0.5, 22, 0.2],
  ['Wembley Park', 18.2, 10, 0.6, 8, 0.5],
  ['Preston Road', 19.8, 8.4, 0.82, 0, 0],
  ['Northwick Park', 21.7, 10.7, 0.45, 0, 0],
  ['Harrow-on-the-Hill', 23.1, 28.8, 0.66, 0, 0],
  ['North Harrow', 25.1, 4.9, 0.86, 0, 0],
  ['Pinner', 26.7, 8.4, 0.82, 0, 0],
  ['Northwood Hills', 29, 4.7, 0.84, 0, 0],
  ['Northwood', 30.7, 7.3, 0.78, 0, 0],
  ['Moor Park', 33.1, 2.8, 0.7, 0, 0],
  ['Rickmansworth', 36.4, 6.3, 0.8, 0, 0],
  ['Chorleywood', 40.1, 4.7, 0.84, 0, 0],
  ['Chalfont & Latimer', 43.7, 5.1, 0.82, 0, 0],
  ['Amersham', 47.2, 6.3, 0.78, 0, 0],
  ['Chesham', 49.6, 3.4, 0.84, 0, 0],
  ['Croxley', 35.3, 3, 0.84, 0, 0],
  ['Watford', 37.4, 5.7, 0.74, 0, 0],
  ['West Harrow', 24.3, 4.1, 0.86, 0, 0],
  ['Rayners Lane', 25.7, 11.3, 0.8, 0, 0],
  ['Eastcote', 27.6, 7.4, 0.82, 0, 0],
  ['Ruislip Manor', 28.8, 4.7, 0.84, 0, 0],
  ['Ruislip', 29.5, 5, 0.8, 0, 0],
  ['Ickenham', 31.4, 2.9, 0.84, 0, 0],
  ['Hillingdon', 32.5, 4.8, 0.8, 0, 0],
  ['Uxbridge', 34.8, 18.1, 0.62, 0, 0],
];
/** 各站往起點的前一站 */
const PARENT = { 23: 21, 24: 18, 26: 13 }, up = (i) => PARENT[i] ?? i - 1, chain = (i) => { const l = []; for (let v = i; v >= 0; v = up(v)) l.push(v); return l; };
forecast({
  id: 'ML', title: '倫敦大都會線', rows: ROWS, parent: PARENT, section: { from: 10, people: 24000 }, far: 30,
  // 市區裡短程的人搭哪條線都可以；從一條支線換到另一條支線的人很少，都不算在這裡
  omit: (i, j) => (i <= 8 && j <= 8) || (!chain(i).includes(j) && !chain(j).includes(i)),
  notes: ['依序是 Aldgate 到 Amersham，再來是往 Chesham、Watford、Uxbridge 的支線。', '依據：英文維基百科所列各站 2024 年進出站人數；市區取多少、最擠的一小時與其餘比例是假設值，寫在產生程式裡。'],
});
