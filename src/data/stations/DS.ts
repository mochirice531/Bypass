import type { Link } from '../links.ts';
import { stations } from './stations.ts';

/** 京急大師線。站名、英文、里程（公里）：依維基百科整理。[站號, 站名, 英文, 與前站距離] */
export const DS_STATIONS = stations([
  ['20', '京急川崎', 'Keikyu Kawasaki', 0],
  ['21', '港町', 'Minatocho', 1.2],
  ['22', '鈴木町', 'Suzukicho', 0.8],
  ['23', '川崎大師', 'Kawasaki-daishi', 0.5],
  ['24', '東門前', 'Higashi-monzen', 0.7],
  ['25', '大師橋', 'Daishibashi', 0.6],
  ['26', '小島新田', 'Kojimashinden', 0.7],
]);
/** 平假名讀音，寫在站名牌上 */
export const DS_KANA: Record<string, string> = { 京急川崎: 'けいきゅうかわさき', 港町: 'みなとちょう', 鈴木町: 'すずきちょう', 川崎大師: 'かわさきだいし', 東門前: 'ひがしもんぜん', 大師橋: 'だいしばし', 小島新田: 'こじましんでん' };
/** 站名 → 可轉乘的路線 */
export const DS_LINKS: Record<string, Link[]> = { 京急川崎: [{ code: 'KK', name: '京急本線', color: '#4FA8DC', ink: '#fff', ring: true }, { code: 'JR', name: 'JR 線', color: '#5C5C5C', ink: '#fff' }] };
/** 車站小知識：依維基百科改寫，只寫確定的內容 */
export const DS_FACTS: Record<string, string> = {
  京急川崎: '本線的月台在上面，大師線的月台在下面。',
  川崎大師: '去川崎大師參拜的車站。大師線當初就是為了載參拜的人而蓋的。',
  小島新田: '大師線的終點。',
};
