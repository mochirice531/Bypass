import type { Junction } from '../data/junctions.ts';
import type { Through } from '../core/through.ts';
import type { Plan, Result } from '../core/types.ts';

/** 軌道、路網與運行圖需要的跨線橫渡線資料。沒有開放時不傳 */
export interface JunctionProp {
  j: Junction;
  /** 目前這條線在 j.lines 的位置 */ side: 0 | 1;
  /** open：可以蓋；built：已經蓋好 */ state: 'open' | 'built';
  /** 正在開的直通車；停開是 null */ through: Through | null;
  /** 另一條線的班表（含直通車）與結果；還沒算好是 null */ twin: { plan: Plan; result: Result } | null;
  /** 打開面板，el 是點到的元件 */ onOpen: (el: Element) => void;
}
