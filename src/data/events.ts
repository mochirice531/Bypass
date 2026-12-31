import type { Dir, Service } from '../core/types.ts';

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
  /** 【停放上限】這一晚各機廠還停得下幾列；沒有寫就不限。第一座機廠不能設 */
  cap?: Record<string, number>;
  end: number; // 要在這之前載完
  limit: number; // 【月台人數上限】
  grace: number; // 【容忍時間】超過上限後還能撐幾秒
  dwell: number; // 【散場站的停車時間】
  rest?: number; // 【載完的標準】列車開走後月台剩不到幾人就算載完，沒有寫就是 30。車種多的路線，月台上總有人在等別種車
  background: number; // 其他旅客是那個時刻平日人數的幾倍
  perDot: number;
  /** 旅客往哪裡去：home 依住在附近的人數，work 依上班的人數；數字是全部都去那一站。沒有寫就是 home */
  to?: 'home' | 'work' | number;
  /** 緊急事件：往 dir 的車在這段時間不能從 i 站開出。發生後才能派車，最多派 orders 組 */
  block?: { i: number; dir: Dir; from: number; to: number };
  /** 不通很久的緊急事件：兩端有能換軌的設備時，可以讓兩個方向輪流走剩下的一股（core/turns.ts）。不輪流時最多 1 顆星 */
  single?: true;
  orders?: number; // 【指令次數】
  /** 緊急事件：編號小於 i 的車站整晚沒有車，改開這份固定的班表。預備車仍是玩家平常省下的組數 */
  cut?: { i: number; services: Service[]; /** 為什麼不能通車，寫在注意事項 */ why: string };
  /** 因為管制而關閉的車站，可能在別條線上。waves 已經是改走之後的人潮；own 是這條線自己的站關閉時，列車過站不停、平常旅客改去的鄰站 */
  shut?: { name: string; /** 人改去哪裡，一句話 */ moves: string; own?: { i: number; near: [number, number][] } };
  /** 預備車幾節，和這條線平常的預備車不同時才寫 */ cars?: number;
  keep?: true; // 快車照平常的停靠站，不改成每站都停：散場的是只有普通車停的小站
  best: number; // 出動幾組以內是 3 顆星
  good: number; // 出動幾組以內是 2 顆星
  /**
   * 【散場時刻微調】平常的車每小時第幾分進站，會讓同一場人潮忽難忽易，玩家卻看不到。
   * 所以散場提早或延後 from 到 to 分鐘，選「不派車時超過上限的程度」最接近 over 的一刻。單位是人乘上分鐘。
   */
  shift?: { from: number; to: number; over: number };
}
/** 突然發生的事：照當時的班表行駛，不能另排臨時班表 */
export const sudden = (e: SurgeEvent) => !!(e.block || e.cut);
