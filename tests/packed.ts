import { tamsuiXinyi } from '../src/data/tamsuiXinyi.ts';
import type { Level } from '../src/data/line.ts';
import { level as real } from './R.ts';
import { perHour } from '../src/core/timetable.ts';
import { EVENTS as all } from './R.ts';
import type { Line } from '../src/core/types.ts';

/** 測試用的客流：各站進出人數是示意值，起訖由程式推算。用來檢查計算本身對不對，和遊戲裡的客流無關 */
const FOLK: [number, number][] = [[2600, 600], [2300, 1500], [900, 5200], [1300, 3600], [1700, 3300], [700, 1100], [1500, 2100], [1900, 2300], [400, 4300], [7600, 8200], [1700, 5200], [1500, 2600], [3900, 3300], [1800, 1500], [2200, 1500], [3700, 1900], [2500, 1300], [2100, 700], [3900, 2600], [1300, 700], [1300, 400], [4300, 1200], [900, 300], [300, 200], [1900, 900], [2900, 500], [2500, 500], [5600, 1700]];
export const packed: Line = { ...tamsuiXinyi, stations: tamsuiXinyi.stations.map((s, i) => ({ ...s, inn: FOLK[i][0], out: FOLK[i][1] })) };
export const level: Level = {
  ...real,
  start: { ...real.start, services: real.start.services.map((s) => ({ ...s, departs: perHour(8) })) },
  goals: [180, 150, 150, 150, 150].map((peak, k) => ({ peak, trust: [1, 1, 2, 2, 2][k], teach: '', ...(k > 1 && { far: 36 }), ...(k > 2 && { reserve: k - 1 }) })),
  extras: [{ id: 'far', name: '', who: '', teach: '', far: 30 }, { id: 'peak', name: '', who: '', teach: '', peak: 110 }, { id: 'local', name: '', who: '', teach: '', local: 24.5 }],
};
/** 這份客流是早尖峰，拿來當晚上的背景旅客要打折 */
export const EVENTS = all.map((e) => ({ ...e, background: 0.2 }));
