import type { Dir } from '../core/types.ts';

/**
 * 疏運事件。人數與門檻都是假設值，調整後要重跑 npm test，
 * 確認「一開始全派」與「固定間隔」拿不到 3 顆星。
 */
export interface Wave { i: number; people: number; from: number; peak: number; to: number } // 站、人數、開始、最密集、結束（秒）
export interface SurgeEvent {
  id: string;
  name: string;
  story: string;
  tip: string; // 開場時的提示：這件疏運要注意什麼
  /** 進行中的一句話：[還沒派車時, 已經派過、還有車時]。沒有寫就用一般的說法 */
  cue?: [string, string];
  place: number; // 標記放在哪一站，時間軸也以到達這站的時刻為準
  hour: number; // 畫面上的時：0 表示 0:00 到 1:00
  waves: Wave[];
  dirs: Dir[]; // 散場的人往哪些方向
  /** 預備車預先停在哪裡（停放處代號：t 是端點站尾軌），其餘停在機廠。玩家可以改 */
  park: Record<string, number>;
  end: number; // 要在這之前載完
  limit: number; // 【月台人數上限】
  grace: number; // 【容忍時間】超過上限後還能撐幾秒
  dwell: number; // 【散場站的停車時間】
  background: number; // 其他旅客是那個時刻平日人數的幾倍
  perDot: number;
  /** 旅客往哪裡去：home 依住在附近的人數，work 依上班的人數。沒有寫就是 home */
  to?: 'home' | 'work';
  /** 緊急事件：往 dir 的車在這段時間不能從 i 站開出。發生後才能派車，最多派 orders 組 */
  block?: { i: number; dir: Dir; from: number; to: number };
  orders?: number; // 【指令次數】
  best: number; // 出動幾組以內是 3 顆星
  good: number; // 出動幾組以內是 2 顆星
  /**
   * 【散場時刻微調】平常的車每小時第幾分進站，會讓同一場人潮忽難忽易，玩家卻看不到。
   * 所以散場提早或延後 from 到 to 分鐘，選「不派車時超過上限的程度」最接近 over 的一刻。單位是人乘上分鐘。
   */
  shift?: { from: number; to: number; over: number };
}

const M = 60;
/** 依出現順序：先看著月台應變，再學會留車，最後要提早排好 */
export const EVENTS: SurgeEvent[] = [
  {
    id: 'fireworks', name: '淡水煙火', place: 27, hour: 21,
    story: '漁人碼頭的煙火結束，人潮湧向淡水站，下一站紅樹林也有人在等。預備車就停在淡水後面，隨時能出發。',
    tip: '等的人越多，一趟載走越多；但等太久，月台會滿。',
    cue: ['人還少就派，車會空著走；等太久，月台會滿。什麼時候派？', '看著月台，決定要不要再派一組。'],
    waves: [{ i: 27, people: 14400, from: 8.5 * M, peak: 15.5 * M, to: 30.5 * M }, { i: 26, people: 4600, from: 12.5 * M, peak: 22.5 * M, to: 36.5 * M }],
    dirs: [-1], park: { t27: 2 },
    end: 60 * M, limit: 5000, grace: 180, dwell: 75, background: 1, perDot: 100, best: 1, good: 2,
  },
  {
    id: 'new-year', name: '跨年散場', place: 2, hour: 0,
    story: '煙火剛結束，第一波人潮湧向捷運站。半小時後，跨年晚會也會散場。',
    tip: '人潮分兩波，而且第二波更多。留一組車給第二波。',
    cue: ['第一波來了。派一組疏通，再留一組給第二波。', '看著月台，決定要不要再派一組。'],
    waves: [
      { i: 1, people: 2950, from: 3 * M, peak: 10 * M, to: 22.5 * M }, { i: 2, people: 10750, from: 3 * M, peak: 11.5 * M, to: 24 * M }, { i: 3, people: 3000, from: 3 * M, peak: 11.5 * M, to: 24 * M },
      { i: 1, people: 2650, from: 31 * M, peak: 39.5 * M, to: 50.5 * M }, { i: 2, people: 12050, from: 31 * M, peak: 39.5 * M, to: 52 * M }, { i: 3, people: 3350, from: 31 * M, peak: 41 * M, to: 52 * M },
    ],
    dirs: [1], park: { t0: 3 },
    end: 68 * M, limit: 5000, grace: 240, dwell: 75, background: 1, perDot: 100, best: 2, good: 3, shift: { from: 0, to: 14, over: 20000 },
  },
  {
    id: 'concert', name: '圓山音樂節', place: 13, hour: 22,
    story: '音樂節散場，一半往北、一半往南，兩邊擠在同一座月台。預備車停得遠，要提早決定往哪邊派。',
    tip: '車停得遠，看到人多才派就來不及。先在時間軸上，把到站時刻排在人最多的時候。',
    cue: ['車開到圓山要十幾分鐘，現在就要派。看灰色的預告，人最多時要剛好到站。', '對照灰色的預告，看下一組該幾點到。'],
    waves: [{ i: 13, people: 23500, from: 24 * M, peak: 35 * M, to: 53 * M }, { i: 14, people: 4450, from: 26 * M, peak: 38 * M, to: 53 * M }],
    dirs: [1, -1], park: { t0: 1 },
    end: 73 * M, limit: 5000, grace: 180, dwell: 75, background: 1, perDot: 100, best: 2, good: 3, shift: { from: -7, to: 7, over: 15000 },
  },
];

/** 緊急事件：單側不通，後面的車依序被擋。完成 after 件疏運後出現 */
export const EMERGENCY: SurgeEvent & { after: number } = {
  id: 'breakdown', name: '民權西路列車故障', place: 9, hour: 8, after: 2,
  story: '尖峰時間，一列車在民權西路動不了。往市區的車全部停在後面，台北車站的人卻越來越多。',
  tip: '故障後，只有停在前方袋狀軌的預備車趕得到。太早派，車開走後人還是會積滿。',
  waves: [{ i: 9, people: 9000, from: 4 * M, peak: 18 * M, to: 32 * M }, { i: 10, people: 2700, from: 4 * M, peak: 18 * M, to: 32 * M }],
  to: 'work', block: { i: 12, dir: -1, from: 8 * M, to: 23 * M }, orders: 3,
  dirs: [-1], park: {},
  end: 60 * M, limit: 4500, grace: 120, dwell: 45, background: 1, perDot: 60, best: 1, good: 2,
};
/** 全部事件，依出現順序 */
export const ALL_EVENTS: SurgeEvent[] = [...EVENTS, EMERGENCY];
