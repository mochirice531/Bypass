import { L, type Link } from '../links.ts';
import { stations } from './stations.ts';

/** 萬大線。站名、英文、與前站距離（公里）：依維基百科整理，用開放街圖的軌道長度核對過。[站號, 站名, 英文, 與前站距離] */
export const LG_STATIONS = stations([
  ['01', '中正紀念堂', 'Chiang Kai-Shek Memorial Hall', 0],
  ['02', '植物園', 'Taipei Botanical Garden', 0.7],
  ['03', '廈安', 'Xiaan', 0.6],
  ['04', '加蚋', 'Kalah', 1.3],
  ['05', '永和永平國小', 'Yonghe Yongping Elementary School', 2.0],
  ['06', '中和', 'Zhonghe', 1.4],
  ['07', '連城錦和', 'Liancheng Jinhe', 0.8],
  ['08', '中和高中', 'Zhonghe Senior High School', 1.0],
  ['08A', '莒光', 'Juguang', 1.6],
]);
/** 在地下的車站 */
export const LG_UNDER = [0, 1, 2, 3, 4, 5, 6, 7, 8];
/** 站名 → 可轉乘的路線 */
export const LG_LINKS: Record<string, Link[]> = {
  '中正紀念堂': [L.R, L.G],
  '中和': [L.Y],
};
/** 車站小知識：依維基百科各車站條目改寫，沒有合適內容的站不寫 */
export const LG_FACTS: Record<string, string> = {
  '中正紀念堂': '用地下通道連接紅線和綠線車站。',
  '植物園': '車站在植物園遺址上，施工前先搶救文物。',
  '廈安': '站名曾考慮叫堀江，來自舊火車站。',
  '加蚋': '蚋念「辣」，站名來自古地名加蚋仔。',
  '永和永平國小': '原名永和站，2020年改名。',
  '中和': '兩個月台上下疊，開挖深約30公尺。',
  '連城錦和': '原名雙和醫院站，2020年改名。',
  '中和高中': '到中正紀念堂預計只要14分鐘。',
  '莒光': '車站就蓋在金城機廠的用地裡。',
};
