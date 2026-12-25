import type { Line } from '../core/types.ts';

// 站名、英文、與前站距離（公里）：整理自維基百科，尚未與官方資料核對。
// 人數依時段而定，見 day.ts。
const RAW: [string, string, number][] = [
  ['廣慈/奉天宮', 'Guangci/Fengtian Temple', 0],
  ['象山', 'Xiangshan', 1.36],
  ['台北101/世貿', 'Taipei 101/World Trade Center', 0.74],
  ['信義安和', 'Xinyi Anhe', 0.99],
  ['大安', 'Daan', 0.99],
  ['大安森林公園', 'Daan Park', 0.79],
  ['東門', 'Dongmen', 0.67],
  ['中正紀念堂', 'Chiang Kai-Shek Memorial Hall', 1.56],
  ['台大醫院', 'NTU Hospital', 0.99],
  ['台北車站', 'Taipei Main Station', 0.63],
  ['中山', 'Zhongshan', 0.66],
  ['雙連', 'Shuanglian', 0.55],
  ['民權西路', 'Minquan West Road', 0.53],
  ['圓山', 'Yuanshan', 1.03],
  ['劍潭', 'Jiantan', 1.52],
  ['士林', 'Shilin', 1.09],
  ['芝山', 'Zhishan', 1.1],
  ['明德', 'Mingde', 0.88],
  ['石牌', 'Shipai', 0.6],
  ['唭哩岸', 'Qilian', 1.26],
  ['奇岩', 'Qiyan', 0.83],
  ['北投', 'Beitou', 0.76],
  ['復興崗', 'Fuxinggang', 1.61],
  ['忠義', 'Zhongyi', 1.45],
  ['關渡', 'Guandu', 0.87],
  ['竹圍', 'Zhuwei', 2.14],
  ['紅樹林', 'Hongshulin', 1.91],
  ['淡水', 'Tamsui', 2.09],
];

let km = 0;
export const tamsuiXinyi: Line = {
  id: 'trtc-r',
  code: 'R',
  name: '淡水信義線',
  name2: 'Tamsui-Xinyi Line',
  peakDir: -1,
  under: Array.from({ length: 13 }, (_, i) => i), // 廣慈/奉天宮到民權西路
  stations: RAW.map(([name, en, d], i) => ({
    code: String(i + 1).padStart(2, '0'), name, en, km: (km = Math.round((km + d) * 100) / 100), inn: 0, out: 0, transfer: null,
  })),
};
