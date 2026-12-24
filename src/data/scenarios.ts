import type { Dir, Line } from '../core/types.ts';
import { level, type Level } from './level.ts';
import { AM, MONTH, PM, type RealFlow } from './realFlow.ts';
import { tamsuiXinyi } from './tamsuiXinyi.ts';

/** 客流的來源。每一種有自己的目標、進度與額度，互不影響 */
export type FlowId = 'packed' | 'am' | 'pm';
export interface Scenario {
  id: FlowId; line: Line; level: Level;
  name: string; en: string;
  hour: number; // 畫面上的一小時從幾點開始
  when: string;
  /** 客流從哪裡來，寫在選單底部 */
  source: string;
  /** 真實客流：工具一開始就全部開放，沒有疏運 */
  real: RealFlow | null;
}

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
/** 進出站只算在這一站進出閘門的人；從別線轉來或要轉走的另外列 */
function lineOf(id: FlowId, f: RealFlow, peakDir: Dir): Line {
  return {
    ...tamsuiXinyi, id: `${tamsuiXinyi.id}-${id}`, peakDir, od: f.od,
    stations: tamsuiXinyi.stations.map((s, i) => { const by = f.tin[i] + f.tout[i]; return { ...s, inn: Math.max(0, sum(f.od[i]) - f.tin[i]), out: Math.max(0, sum(f.od.map((r) => r[i])) - f.tout[i]), transfer: by || null }; }),
  };
}

const small = level.local.from, every = tamsuiXinyi.stations.map((_, i) => i);
const source = `客流取自臺北捷運 ${MONTH}平日平均（政府資料開放授權條款第 1 版），在哪一站轉乘是推估的。`;
const T = ['加車就會變鬆', '把車放在最擠的地方', '快車讓遠程旅客早到', '從最空的車省起', '用更少的車做到同樣的事'];

/** 【真實客流的目標】數字由試算訂出：每一級至少三種解法，見 tests/realFlow.test.ts */
const am: Level = {
  ...level, base: 1,
  goals: [{ peak: 150, trust: 1 }, { peak: 130, trust: 1 }, { peak: 130, far: 35.5, trust: 2 }, { peak: 125, far: 35.5, reserve: 2, trust: 2 }, { peak: 125, far: 35.5, reserve: 3, trust: 2 }].map((g, k) => ({ ...g, teach: T[k] })),
  extras: [
    { id: 'far', name: '淡水到台北車站 31.5 分內', who: '遠程旅客', teach: '快車越密，等車越短', far: 31.5 },
    { id: 'peak', name: '最擠 88% 以下', who: '市區旅客', teach: '班次加滿了，還能把車加長', peak: 88 },
    { id: 'local', name: '小站平均 22 分內', who: '小站旅客', teach: '全程車越密，小站越快', local: 22 },
  ],
};
const pm: Level = {
  ...level, base: 1,
  goals: [{ peak: 130, trust: 1 }, { peak: 115, trust: 1 }, { peak: 115, far: 35.5, trust: 2 }, { peak: 110, far: 35.5, reserve: 2, trust: 2 }, { peak: 110, far: 35.5, reserve: 3, trust: 2 }].map((g, k) => ({ ...g, teach: T[k] })),
  extras: [
    { id: 'far', name: '台北車站到淡水 31.5 分內', who: '遠程旅客', teach: '快車越密，等車越短', far: 31.5 },
    { id: 'peak', name: '最擠 75% 以下', who: '市區旅客', teach: '班次加滿了，還能把車加長', peak: 75 },
    { id: 'local', name: '小站平均 20.3 分內', who: '小站旅客', teach: '全程車越密，小站越快', local: 20.3 },
  ],
  // 傍晚是回家的方向：從市區各站回到小站
  far: { label: '台北車站到淡水', from: level.far.to, to: level.far.from },
  local: { label: '回小站的旅客', from: every, to: small, max: 25 },
};

export const SCENARIOS: Record<FlowId, Scenario> = {
  packed: { id: 'packed', line: tamsuiXinyi, level, name: '假想爆滿', en: 'Packed', hour: 7, when: '平日早尖峰', source: '各站人數是示意值。', real: null },
  am: { id: 'am', line: lineOf('am', AM, -1), level: am, name: '真實早尖峰', en: '8–9 AM', hour: AM.hour, when: '平日早尖峰', source, real: AM },
  pm: { id: 'pm', line: lineOf('pm', PM, 1), level: pm, name: '真實晚尖峰', en: '6–7 PM', hour: PM.hour, when: '平日晚尖峰', source, real: PM },
};
export const isFlow = (x: unknown): x is FlowId => typeof x === 'string' && Object.hasOwn(SCENARIOS, x);
