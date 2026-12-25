import type { LineDef, LineId } from '../line.ts';
import { BL } from './BL.ts';
import { BR } from './BR.ts';
import { G } from './G.ts';
import { LG } from './LG.ts';
import { O } from './O.ts';
import { R } from './R.ts';
import { Y } from './Y.ts';

/** 已經做好、可以玩的路線 */
export const LINES: Partial<Record<LineId, LineDef>> = { R, G, O, BR, BL, Y, LG };
/** 臺北的路線，依畫面上由上到下的順序 */
export const ORDER: LineId[] = ['BR', 'R', 'G', 'O', 'BL', 'Y', 'LG'];
/** 【解鎖門檻】其他路線的額度總和達到幾億；沒有列出的一開始就能玩 */
export const UNLOCK: Partial<Record<LineId, number>> = { Y: 12, LG: 24 };
