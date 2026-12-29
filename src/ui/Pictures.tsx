import type { ReactNode } from 'react';

/**
 * 擴建項目的小圖例。畫法和「硬體」檢視的路線圖相同：
 * 代表色是正線，黑線是加蓋的軌道，深色方塊是月台。
 */
export type Picture = 'passing' | 'platform' | 'quad' | 'long' | 'signal' | 'siding' | '/' | '\\' | 'x';

const Wide = () => <path className="rail" d="M1 8H39M1 24H39" />;
/** 外側還要畫軌道時，正線往中間靠 */
const Near = () => <path className="rail" d="M1 11H39M1 21H39" />;
const LOOPS = 'M6 11l5 -6.500h18l5 6.500M6 21l5 6.500h18l5 -6.500';

const DRAW: Record<Picture, ReactNode> = {
  '/': <><Wide /><path d="M13 24L27 8" /></>,
  '\\': <><Wide /><path d="M13 8L27 24" /></>,
  x: <><Wide /><path d="M13 24L27 8M13 8L27 24" /></>,
  siding: <><Wide /><path d="M4 8L11 16H29L36 8M4 24L11 16M29 16L36 24" /></>,
  passing: <><Near /><path d={LOOPS} /><path className="stop" d="M14 16H26" /></>,
  platform: <><Near /><path d={LOOPS} /><path className="stop" d="M14 16H26M14 1H26M14 31H26" /></>,
  quad: <><Near /><path className="rail" d="M2 11l5 -7h26l5 7M2 21l5 7h26l5 -7" /></>,
  long: <><path className="rail" d="M1 23H39" /><path className="stop" d="M3 29H37" /><path className="car" d="M3 11h7v8h-7zM12 11h7v8h-7z" /><path className="car new" d="M21 11h7v8h-7zM30 11h7v8h-7z" /></>,
  signal: <><path className="rail" d="M1 27H39" /><path className="car" d="M2 15h9v8H2z" /><path className="car new" d="M16 15h9v8h-9z" /><path className="stop" d="M33 26V9" /><circle cx="33" cy="5" r="4" fill="currentColor" /></>,
};

export const Pic = ({ kind }: { kind: Picture }) => <svg className="pic" viewBox="0 -1 40 34" aria-hidden="true">{DRAW[kind]}</svg>;
