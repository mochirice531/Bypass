import type { LineDef, LineId } from '../line.ts';
import type { SystemId } from '../network.ts';
import { BL } from './BL.ts';
import { BR } from './BR.ts';
import { G } from './G.ts';
import { KB } from './KB.ts';
import { LG } from './LG.ts';
import { O } from './O.ts';
import { R } from './R.ts';
import { Y } from './Y.ts';

/** 已經做好、可以玩的路線 */
export const LINES: Partial<Record<LineId, LineDef>> = { R, G, O, BR, BL, Y, LG, KB };
/** 各系統可以玩的路線，依畫面上由上到下的順序 */
export const ORDER: Record<SystemId, LineId[]> = { taipei: ['BR', 'R', 'G', 'O', 'BL', 'Y', 'LG'], hankyu: ['KB'] };
/** 【解鎖門檻】同一個系統裡，其他路線的額度總和達到幾億；沒有列出的一開始就能玩 */
export const UNLOCK: Partial<Record<LineId, number>> = { Y: 12, LG: 24 };
