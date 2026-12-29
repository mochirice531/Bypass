import type { Link } from '../links.ts';
import { stations } from './stations.ts';

/** 支線的第一站接在哪一站：里奇蒙方向接 MacArthur，東灣南邊接 West Oakland，往聖荷西的接 Bay Fair */
export const TB_FORKS: Record<number, number> = { 21: 12, 27: 9, 35: 31 };
/** 舊金山灣區捷運經過海底隧道的四條路線。站距是推估的：由維基百科列出的車站座標算直線距離，再乘 1.08（2026-12-30 查閱）。站號是遊戲編的，中文是一般譯名。[站號, 站名, 中文, 與前站距離] */
export const TB_STATIONS = stations([
  ['01', 'Daly City', '戴利城', 0],
  ['02', 'Balboa Park', '巴波亞公園', 2.8],
  ['03', 'Glen Park', '格倫公園', 1.9],
  ['04', '24th St', '24 街', 2.7],
  ['05', '16th St', '16 街', 1.6],
  ['06', 'Civic Center', '市政中心', 1.9],
  ['07', 'Powell St', '鮑威爾街', 0.7],
  ['08', 'Montgomery St', '蒙哥馬利街', 0.9],
  ['09', 'Embarcadero', '內河碼頭', 0.6],
  ['10', 'West Oakland', '西奧克蘭', 9.8],
  ['11', '12th St', '12 街', 2.2],
  ['12', '19th St', '19 街', 0.6],
  ['13', 'MacArthur', '麥克阿瑟', 2.6],
  ['14', 'Rockridge', '羅克里奇', 2.3],
  ['15', 'Orinda', '奧林達', 7.7],
  ['16', 'Lafayette', '拉法葉', 5.9],
  ['17', 'Walnut Creek', '核桃溪', 5.6],
  ['18', 'Pleasant Hill', '普萊森特希爾', 2.9],
  ['19', 'Concord', '康科德', 6.0],
  ['20', 'North Concord', '北康科德', 3.6],
  ['21', 'Pittsburg/Bay Point', '匹茲堡／灣點', 7.8],
  ['22', 'Ashby', '阿什比', 2.9],
  ['23', 'Downtown Berkeley', '柏克萊市中心', 2.0],
  ['24', 'North Berkeley', '北柏克萊', 1.5],
  ['25', 'El Cerrito Plaza', '埃爾塞里托廣場', 3.8],
  ['26', 'El Cerrito del Norte', '埃爾塞里托北', 3.2],
  ['27', 'Richmond', '里奇蒙', 3.7],
  ['28', 'Lake Merritt', '梅里特湖', 2.8],
  ['29', 'Fruitvale', '弗魯特韋爾', 4.9],
  ['30', 'Coliseum', '體育館', 3.7],
  ['31', 'San Leandro', '聖利安卓', 5.1],
  ['32', 'Bay Fair', '灣市', 4.4],
  ['33', 'Castro Valley', '卡斯楚谷', 4.9],
  ['34', 'West Dublin', '西都柏林', 14.0],
  ['35', 'Dublin/Pleasanton', '都柏林／普萊森頓', 2.8],
  ['36', 'Hayward', '海沃德', 5.0],
  ['37', 'South Hayward', '南海沃德', 5.1],
  ['38', 'Union City', '聯合市', 6.5],
  ['39', 'Fremont', '佛利蒙', 5.6],
  ['40', 'Warm Springs', '溫泉', 7.4],
  ['41', 'Milpitas', '米爾皮塔斯', 12.1],
  ['42', 'Berryessa', '貝利埃薩', 5.3],
], TB_FORKS);
/** 遊戲裡沒有的路線只寫名稱 */
const other = (code: string, name: string, color: string): Link => ({ code, name, color, ink: '#fff' });
const ORANGE = other('OR', '橘線', '#C4620A'), MUNI = other('M', '舊金山市區電車', '#5C5C5C'), RAIL = other('RR', '聯合車站的長途火車', '#5C5C5C');
/** 站名 → 可轉乘的路線 */
export const TB_LINKS: Record<string, Link[]> = {
  'Balboa Park': [MUNI], 'Civic Center': [MUNI], 'Powell St': [MUNI], 'Montgomery St': [MUNI], Embarcadero: [MUNI], Richmond: [ORANGE, RAIL],
  MacArthur: [ORANGE], '12th St': [ORANGE], '19th St': [ORANGE], 'Bay Fair': [ORANGE], Coliseum: [ORANGE, other('OAK', '奧克蘭機場接駁', '#5C5C5C')], Berryessa: [ORANGE], Fruitvale: [ORANGE], 'Lake Merritt': [ORANGE],
};
/** 車站小知識：依英文維基百科改寫（2026-12-30 查閱），只寫確定的內容 */
export const TB_FACTS: Record<string, string> = {
  'Daly City': '1973 年啟用。黃線與紅線的車其實還會往南開，遊戲在這裡掉頭。',
  Embarcadero: '1976 年才加開，比市區其他車站晚了將近三年。再過去就是海底隧道。',
  'West Oakland': '海底隧道的東口，1974 年 9 月 16 日和隧道一起通車。',
  MacArthur: '黃線與紅線在這裡分開。1972 年最早通車的一段，就是從這裡往南到佛利蒙。',
  'Pittsburg/Bay Point': '1996 年啟用。再往東到 Antioch 要換另一種列車，那一段 2018 年通車。',
  Richmond: '旁邊有車輛基地。同一站也能搭長途火車。',
  Coliseum: '旁邊是體育館，也能換車到奧克蘭機場，機場接駁 2014 年通車。',
  'Bay Fair': '往都柏林的藍線與往聖荷西的綠線在這裡分開。',
  'West Dublin': '2011 年啟用，是在已經通車的藍線上加開的車站。',
  'Warm Springs': '2017 年啟用，綠線從佛利蒙往南延伸的第一站。',
  Berryessa: '2020 年 6 月和米爾皮塔斯站一起啟用，目前綠線的終點。',
};
