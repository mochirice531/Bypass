import type { LineId } from './line.ts';
import type { PeriodId } from './periods.ts';

/**
 * 同時發車：三條線在同一站交會，把整份時刻表一起往後移幾分鐘，讓換車的人剛好接上。
 * 移動整條線不會改變那條線自己的擁擠與撞線，所以只存移動幾分鐘，不改路線的班表。
 */
export interface SyncTask {
  id: string; name: string; station: string;
  /** 第一條線固定不動，其他線相對它移動 */ lines: LineId[]; /** 交會的站在各線的編號 */ at: number[];
  /** 看哪個時段 */ period: PeriodId;
  /** 【換車平均等幾分以內】 */ wait: number;
  /** 【這個時段三條線合計最多用幾組車】車一多，不必對時也不用等，所以要限制 */ fleet: number;
  /** 完成時三條線各得幾億 */ trust: number;
  story: string; tip: string; /** 哪些是真的，哪些是遊戲的設計 */ source: string;
}
export const SYNCS: SyncTask[] = [
  {
    id: 'juso', name: '同時發車', station: '十三', lines: ['KB', 'TZ', 'KT'], at: [2, 2, 1], period: 'noon', wait: 4.1, fleet: 65, trust: 1,
    story: '白天的車比較少。往大阪梅田的人在十三下車，換另一條線往郊外，常常眼睜睜看著車開走。把三條線的時刻表前後移動，讓車剛好接上。',
    tip: '三條線的班距一樣，或剛好是兩倍，才對得起來。班距合不起來時，怎麼移都差不多。',
    source: '白天三條線同時從大阪梅田發車是真實的做法。換車的人數是推估的，車輛的上限是遊戲的設計。',
  },
];
/** 【換月台要走幾秒】 */
export const SYNC_WALK = 60;
