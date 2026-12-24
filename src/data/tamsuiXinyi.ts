import type { Line } from '../core/types.ts';

// 站名、英文、與前站距離（公里）：整理自維基百科，尚未與官方資料核對。
// 進站、出站：早尖峰一小時的示意值，不是實際統計。
const RAW: [string, string, number, number, number][] = [
  ['廣慈/奉天宮', 'Guangci/Fengtian Temple', 0, 2600, 600],
  ['象山', 'Xiangshan', 1.36, 2300, 1500],
  ['台北101/世貿', 'Taipei 101/World Trade Center', 0.74, 900, 5200],
  ['信義安和', 'Xinyi Anhe', 0.99, 1300, 3600],
  ['大安', 'Daan', 0.99, 1700, 3300],
  ['大安森林公園', 'Daan Park', 0.79, 700, 1100],
  ['東門', 'Dongmen', 0.67, 1500, 2100],
  ['中正紀念堂', 'Chiang Kai-Shek Memorial Hall', 1.56, 1900, 2300],
  ['台大醫院', 'NTU Hospital', 0.99, 400, 4300],
  ['台北車站', 'Taipei Main Station', 0.63, 7600, 8200],
  ['中山', 'Zhongshan', 0.66, 1700, 5200],
  ['雙連', 'Shuanglian', 0.55, 1500, 2600],
  ['民權西路', 'Minquan West Road', 0.53, 3900, 3300],
  ['圓山', 'Yuanshan', 1.03, 1800, 1500],
  ['劍潭', 'Jiantan', 1.52, 2200, 1500],
  ['士林', 'Shilin', 1.09, 3700, 1900],
  ['芝山', 'Zhishan', 1.1, 2500, 1300],
  ['明德', 'Mingde', 0.88, 2100, 700],
  ['石牌', 'Shipai', 0.6, 3900, 2600],
  ['唭哩岸', 'Qilian', 1.26, 1300, 700],
  ['奇岩', 'Qiyan', 0.83, 1300, 400],
  ['北投', 'Beitou', 0.76, 4300, 1200],
  ['復興崗', 'Fuxinggang', 1.61, 900, 300],
  ['忠義', 'Zhongyi', 1.45, 300, 200],
  ['關渡', 'Guandu', 0.87, 1900, 900],
  ['竹圍', 'Zhuwei', 2.14, 2900, 500],
  ['紅樹林', 'Hongshulin', 1.91, 2500, 500],
  ['淡水', 'Tamsui', 2.09, 5600, 1700],
];

let km = 0;
export const tamsuiXinyi: Line = {
  id: 'trtc-r',
  code: 'R',
  name: '淡水信義線',
  name2: 'Tamsui-Xinyi Line',
  peakDir: -1,
  stations: RAW.map(([name, en, d, inn, out], i) => ({
    code: String(i + 1).padStart(2, '0'), name, en, km: (km = Math.round((km + d) * 100) / 100), inn, out, transfer: null,
  })),
};
