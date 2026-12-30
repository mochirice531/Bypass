// 產生 src/data/flow/KK.ts：京急本線沒有公開的起訖資料，客流是推估的。用法：node tools/forecast/KK.mjs
import { forecast } from './lib.mjs';
import { ROWS } from './KK.rows.mjs';

forecast({
  id: 'KK', title: '京急本線（品川到金沢文庫）', rows: ROWS, section: { from: 25, people: 31317 }, far: 12,
  notes: ['依據：2024 年度各站一天平均上下車人數，以及 2023 年度早上最擠的一小時戸部到横浜 31,317 人；其餘比例是假設值，寫在產生程式裡。'],
});
