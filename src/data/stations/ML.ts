import type { Link } from '../links.ts';
import { stations } from './stations.ts';

/** 支線的第一站接在哪一站：切舍姆接 Chalfont & Latimer，沃特福德方向接 Moor Park，阿克斯布里奇方向接 Harrow-on-the-Hill */
export const ML_FORKS: Record<number, number> = { 23: 21, 24: 18, 26: 13 };
/** 倫敦大都會線。站距是推估的：由維基百科列出的車站座標算直線距離，再乘 1.08（2026-12-30 查閱）。站號是遊戲編的，中文是一般譯名。[站號, 站名, 中文, 與前站距離] */
export const ML_STATIONS = stations([
  ['01', 'Aldgate', '阿爾德門', 0],
  ['02', 'Liverpool Street', '利物浦街', 0.7],
  ['03', 'Moorgate', '摩爾門', 0.5],
  ['04', 'Barbican', '巴比肯', 0.7],
  ['05', 'Farringdon', '法靈頓', 0.6],
  ['06', "King's Cross", '國王十字', 1.9],
  ['07', 'Euston Square', '尤斯頓廣場', 1],
  ['08', 'Great Portland St', '大波特蘭街', 0.6],
  ['09', 'Baker Street', '貝克街', 1],
  ['10', 'Finchley Road', '芬奇利路', 3.5],
  ['11', 'Wembley Park', '溫布利公園', 7.7],
  ['12', 'Preston Road', '普雷斯頓路', 1.6],
  ['13', 'Northwick Park', '諾斯威克公園', 1.9],
  ['14', 'Harrow-on-the-Hill', '哈羅山', 1.4],
  ['15', 'North Harrow', '北哈羅', 2],
  ['16', 'Pinner', '平納', 1.6],
  ['17', 'Northwood Hills', '諾斯伍德丘', 2.3],
  ['18', 'Northwood', '諾斯伍德', 1.7],
  ['19', 'Moor Park', '摩爾公園', 2.4],
  ['20', 'Rickmansworth', '里克曼斯沃思', 3.3],
  ['21', 'Chorleywood', '喬利伍德', 3.7],
  ['22', 'Chalfont & Latimer', '查爾方特與拉蒂默', 3.6],
  ['23', 'Amersham', '阿默舍姆', 3.5],
  ['24', 'Chesham', '切舍姆', 5.9],
  ['25', 'Croxley', '克羅克斯利', 2.2],
  ['26', 'Watford', '沃特福德', 2.1],
  ['27', 'West Harrow', '西哈羅', 1.2],
  ['28', 'Rayners Lane', '雷納斯巷', 1.4],
  ['29', 'Eastcote', '伊斯特科特', 1.9],
  ['30', 'Ruislip Manor', '賴斯利普莊園', 1.2],
  ['31', 'Ruislip', '賴斯利普', 0.7],
  ['32', 'Ickenham', '伊克納姆', 1.9],
  ['33', 'Hillingdon', '希靈登', 1.1],
  ['34', 'Uxbridge', '阿克斯布里奇', 2.3],
], ML_FORKS);
/** 只有慢車軌有月台的站，分成 Harrow 以南與以北兩段 */
export const ML_SLOW = [[11, 12], [14, 15, 16, 17]];
/** 遊戲裡沒有的路線只寫名稱，顏色一律用灰色 */
const other = (code: string, name: string): Link => ({ code, name, color: '#5C5C5C', ink: '#fff' });
const CIRCLE = other('CI', '環狀線 Circle'), HAM = other('HC', '漢默史密斯及城市線'), JUB = other('JU', '禧年線 Jubilee'), NOR = other('NO', '北線 Northern'), PIC = other('PI', '皮卡迪利線 Piccadilly'), CEN = other('CE', '中央線 Central'), BAK = other('BA', '貝克盧線 Bakerloo'), RAIL = other('RR', '國鐵 National Rail');
/** 站名 → 可轉乘的路線 */
export const ML_LINKS: Record<string, Link[]> = {
  Aldgate: [CIRCLE], 'Liverpool Street': [CIRCLE, HAM, CEN, RAIL], Moorgate: [CIRCLE, HAM, NOR, RAIL], Barbican: [CIRCLE, HAM], Farringdon: [CIRCLE, HAM, RAIL], "King's Cross": [CIRCLE, HAM, NOR, PIC, RAIL], 'Euston Square': [CIRCLE, HAM], 'Great Portland St': [CIRCLE, HAM],
  'Baker Street': [CIRCLE, HAM, JUB, BAK], 'Finchley Road': [JUB], 'Wembley Park': [JUB], 'Harrow-on-the-Hill': [RAIL], Rickmansworth: [RAIL], Chorleywood: [RAIL], 'Chalfont & Latimer': [RAIL], Amersham: [RAIL], 'Rayners Lane': [PIC], Eastcote: [PIC], 'Ruislip Manor': [PIC], Ruislip: [PIC], Ickenham: [PIC], Hillingdon: [PIC], Uxbridge: [PIC],
};
/** 車站小知識：依英文維基百科改寫（2026-12-30 查閱），只寫確定的內容 */
export const ML_FACTS: Record<string, string> = {
  'Liverpool Street': '1875 年啟用時叫 Bishopsgate，1909 年才改成現在的名字。',
  Farringdon: '1863 年世界第一條地鐵的東端終點，當時叫 Farringdon Street。',
  "King's Cross": '1863 年 1 月 10 日和世界第一條地鐵一起開業。',
  'Baker Street': '1863 年第一條地鐵的車站之一。往東的軌道和環狀線、漢默史密斯及城市線共用。',
  'Wembley Park': '1894 年啟用，旁邊是溫布利球場。四股軌道從這裡開始。',
  'Harrow-on-the-Hill': '1880 年啟用時叫 Harrow，1894 年改名。往 Uxbridge 的車在這裡分開。',
  'North Harrow': '往 Moor Park 的四股軌道中，只有慢車的兩股有月台，快車想停也停不了。',
  'Moor Park': '1910 年啟用時叫 Sandy Lodge，1950 年改成現在的名字。四股軌道到這裡為止。',
  'Chalfont & Latimer': '1889 年啟用時叫 Chalfont Road，1915 年改名。往 Chesham 的支線只有一股軌道。',
  Amersham: '1892 年啟用，1922 到 1937 年間叫 Amersham & Chesham Bois。',
  Chesham: '1889 年啟用。全線離市中心最遠的一站。',
  Watford: '1925 年和 Croxley 一起啟用。',
  Uxbridge: '1904 年通車，1938 年搬到現在的位置。',
};
