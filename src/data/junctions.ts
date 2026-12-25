import type { LineId } from './line.ts';

/** 跨線橫渡線：在一個轉乘站把兩條線接起來，讓直通車從一條線開進另一條線 */
export interface Junction {
  id: string; name: string;
  /** 兩條線，以及跨線的站在各線的編號。直通車在兩條線上都往站號遞增方向離開這一站 */ lines: [LineId, LineId]; at: [number, number];
  /** 各線佔用多少額度（億） */ cost: [number, number];
  /** 直通車在各線最遠開到哪裡，以及一開始的端點 */ ends: [number, number];
  /** 聯合要求，只看早尖峰：兩條線各做到第 grade 級，而且 from（第二條線的站）到 to（第一條線的站）的旅客平均幾分內到。min 由試算決定 */
  ask: { from: number[]; to: number[]; label: string; min: number; grade: [number, number] };
  /** 完成聯合要求，兩條線各加多少額度 */ trust: number;
  /** 直通車的樣子與一開始每小時幾班 */ service: { name: string; color: string; pattern?: 'stripe' | 'dot'; rate: number };
  story: string; tip: string;
  /** 和現實有什麼不同 */ source: string;
}
export const JUNCTIONS: Junction[] = [
  {
    id: 'cks', name: '中正紀念堂', lines: ['R', 'G'], at: [7, 9],
    // 【佔用額度】路線目標全部達成時有 8 與 9 億。松山新店線的解法多半已用 5 億，蓋了之後只剩 1 億；淡水信義線加長車輛後要先拆掉才蓋得起
    cost: [3, 3], ends: [27, 18],
    // 【聯合要求】一般的班表分開營運約 24 分，直通車站站停約 23 分，少停幾站才到得了 22 分。只要求早尖峰第 2 級：要求全部目標時，從可行的班表改一個小地方幾乎都會失敗，變成猜答案。見 tests/junction.test.ts
    ask: { from: [18], to: [9], label: '新店到台北車站', min: 22, grade: [2, 2] }, trust: 1,
    service: { name: '直通車', color: '#7A4FB5', pattern: 'stripe', rate: 4 },
    story: '以前淡水和新店之間有直達車，2014 年 11 月松山線通車後才分成兩條線。蓋了跨線橫渡線，新店的車又能直接開往淡水，坐直通車的人不必在中正紀念堂換車。',
    tip: '直通車會佔掉兩條線的班次。先少開一些自己的車，再把直通車放進去。直通車少停幾站，新店的人才會更快到。',
    source: '淡水－新店的直達車是真的，2014 年 11 月 14 日開最後一天。這裡的費用、班次和蓋橫渡線的條件是遊戲的設計。換車人數用 2026 年 11 月的進出站資料推估。',
  },
];
export const junctionOf = (id: LineId) => JUNCTIONS.find((j) => j.lines.includes(id));
export const sideOfLine = (j: Junction, id: LineId): 0 | 1 => (j.lines[0] === id ? 0 : 1);
