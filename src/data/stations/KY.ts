import type { Link } from '../links.ts';
import { stations } from './stations.ts';

/** 阪急甲陽線。站名、英文、里程（公里）：依維基百科整理。[站號, 站名, 英文, 與前站距離] */
export const KY_STATIONS = stations([
  ['09', '夙川', 'Shukugawa', 0],
  ['29', '苦楽園口', 'Kurakuenguchi', 0.9],
  ['30', '甲陽園', 'Koyoen', 1.3],
]);
/** 平假名讀音，寫在站名牌上 */
export const KY_KANA: Record<string, string> = { 夙川: 'しゅくがわ', 苦楽園口: 'くらくえんぐち', 甲陽園: 'こうようえん' };
/** 站名 → 可轉乘的路線 */
export const KY_LINKS: Record<string, Link[]> = { 夙川: [{ code: 'HK', name: '神戸線', color: '#0068B7', ink: '#fff', ring: true }] };
/** 車站小知識：依維基百科改寫，只寫確定的內容 */
export const KY_FACTS: Record<string, string> = {
  夙川: '甲陽線的月台和神戸線成直角，只有一股軌道。',
  苦楽園口: '全線只有這一站有兩股軌道，對向的車在這裡交會。',
  甲陽園: '以前有兩股軌道，2010 年起只剩一股。',
};
