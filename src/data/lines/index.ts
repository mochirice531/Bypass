import type { LineDef, LineId } from '../line.ts';
import type { OwnId, SystemId } from '../network.ts';
import { A } from './A.ts';
import { BL } from './BL.ts';
import { BR } from './BR.ts';
import { DS } from './DS.ts';
import { G } from './G.ts';
import { KB } from './KB.ts';
import { KK } from './KK.ts';
import { KT } from './KT.ts';
import { KS } from './KS.ts';
import { KY } from './KY.ts';
import { LG } from './LG.ts';
import { O } from './O.ts';
import { R } from './R.ts';
import { TB } from './TB.ts';
import { JO } from './JO.ts';
import { ML } from './ML.ts';
import { TZ } from './TZ.ts';
import { Y } from './Y.ts';

/** 已經做好、可以玩的路線。自製路線在執行時加進來 */
export const LINES: Partial<Record<Exclude<LineId, OwnId>, LineDef>> & Record<OwnId, LineDef> = { R, G, O, BR, BL, Y, LG, KB, TZ, KT, KY, A, KK, DS, KS, TB, ML, JO };
/** 有支線要接的路線分成兩份：joined 是接進來以後的，否則是只有本線的。其他路線都一樣 */
export const baseOf = (id: LineId, joined = false): LineDef => { const d = LINES[id]!; return d.early && !joined ? d.early : d; };
/** 沒有套用沙盒條件的那一份 */
export const plainOf = (def: Pick<LineDef, 'id' | 'part'>) => baseOf(def.id, !def.part);
/** 各系統可以玩的路線，依畫面上由上到下的順序 */
export const ORDER: Record<SystemId, LineId[]> = { taipei: ['BR', 'R', 'G', 'O', 'BL', 'Y', 'LG'], hankyu: ['KB', 'TZ', 'KT', 'KY'], taoyuan: ['A'], keikyu: ['KK', 'DS', 'KS'], bart: ['TB'], london: ['ML'], osaka: ['JO'] };
/** 【難度】1 到 5，只提示，不會因此鎖住 */
export const HARD: Record<LineId, number> = { R: 1, BL: 2, G: 2, BR: 2, O: 3, Y: 3, LG: 3, KB: 4, TZ: 5, KT: 5, KY: 2, A: 4, KK: 5, DS: 3, KS: 5, TB: 4, ML: 5, JO: 4 };
/** 【解鎖門檻】同一個系統裡，其他路線的額度總和達到幾億；沒有列出的一開始就能玩 */
export const UNLOCK: Partial<Record<LineId, number>> = { Y: 12, LG: 24 };
