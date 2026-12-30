// 產生 src/data/flow/HA.ts：京急空港線沒有公開的起訖資料，客流是推估的。用法：node tools/forecast/HA.mjs
import { forecast } from './lib.mjs';
import { ROWS, SHAPE } from './HA.rows.mjs';

forecast({
  id: 'HA', title: '京急空港線，以及開往品川、横浜的一段本線', rows: ROWS, parent: { 10: 6 }, section: { from: 6, people: 14000 }, far: 60, near: 1.2, shape: SHAPE, omit: (i, j) => i >= 6 && j >= 6,
  notes: ['依序是羽田空港到京急蒲田、京急蒲田到品川，接著是京急川崎到横浜，接在京急蒲田。', '依據：2025 年度各站一天平均上下車人數。最擠的一小時京急蒲田到糀谷約 14,000 人是推估的，沒有找到公開數字；其餘比例是假設值，寫在產生程式裡。', '兩端都在本線上的人不在這裡，他們搭京急本線的車。'],
});
