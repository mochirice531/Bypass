import type { ReactNode } from 'react';
import { money } from '../core/trust.ts';
const I = ({ children }: { children: ReactNode }) => <svg className="i" viewBox="0 0 34 34" aria-hidden="true">{children}</svg>;
export const RouteIcon = () => <I><path d="M11 17h12" /><rect x="2" y="12" width="9" height="10" rx="2.5" /><rect x="23" y="12" width="9" height="10" rx="2.5" /></I>;
export const SystemIcon = () => <I><rect x="9" y="2.5" width="16" height="17" rx="4" /><path d="M9.5 11h15" /><path d="M4 28.5h26" /><g fill="currentColor" stroke="none"><circle cx="13.5" cy="15.3" r="1.5" /><circle cx="20.5" cy="15.3" r="1.5" /><circle cx="5" cy="28.5" r="3.6" /><circle cx="17" cy="28.5" r="3.6" /><circle cx="29" cy="28.5" r="3.6" /></g></I>;
export const HardIcon = () => <I><path d="M3 11h28M3 23h28M11 11l12 12M23 11L11 23" /></I>;
/** 摺起來的地圖：切換平行路線與路網圖 */
export const MapIcon = () => <I><path d="M3 8.500l9-4l10 4l9-4v21l-9 4l-10-4l-9 4zM12 4.500v21M22 8.500v21" /></I>;
export const PlatformIcon = () => <I><path d="M3 7h28M3 27h28" /><path d="M4 13h26v8H4z" fill="currentColor" /></I>;
export const DiagramIcon = () => <I><path d="M4 4v25h27" /><path d="M9 9h5l9 13h7" /></I>;
export const PauseIcon = () => <I><path d="M11 7v20M23 7v20" strokeWidth="5" /></I>;
export const PlayIcon = () => <I><path d="M10 6l17 11l-17 11z" fill="currentColor" /></I>;
export const ArrowIcon = () => <svg className="arrow" viewBox="0 0 24 34" aria-hidden="true"><path d="M12 31V5M3 14l9-10l9 10" /></svg>;
/** 「下一步」按鈕的大箭頭：按了會往前走到下一個畫面或階段 */
export const NextIcon = () => <svg className="nx" viewBox="0 0 40 40" aria-hidden="true"><path d="M3 20H34M20 5l15 15l-15 15" /></svg>;
export const ClockIcon = () => <I><circle cx="17" cy="17" r="14" /><path d="M17 9v8l5 4" /></I>;
/** 路線標：沒有路線代號的系統用。正面的車頭是遊戲自己畫的 */
export const TRAIN = 'M7 2h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-.4l2 4h-2.300l-2-4H9.700l-2 4H5.400l2-4H7a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3zM7 5.500V11h10V5.500zM8.200 13.200a1.300 1.300 0 1 0 0 2.600a1.300 1.300 0 1 0 0-2.600zM15.800 13.200a1.300 1.300 0 1 0 0 2.600a1.300 1.300 0 1 0 0-2.600z';
export const TrainMark = () => <svg className="train-mark" viewBox="0 0 24 24" aria-hidden="true"><path d={TRAIN} fillRule="evenodd" /></svg>;
export const MenuIcon = () => <I><path d="M5 8h24M5 17h24M5 26h24" /></I>;
export const STAR = 'M8 1.3l2 4.3 4.7.6-3.4 3.2.9 4.7L8 11.8l-4.2 2.3.9-4.7L1.3 6.2 6 5.6z';
/** 疏運成績：1 到 3 顆星 */
export const Stars = ({ n }: { n: number }) => <span className="stars" role="img" aria-label={`${n} 顆星`}>{[1, 2, 3].map((k) => <svg key={k} viewBox="0 0 16 16" className={k <= n ? 'on' : ''}><path d={STAR} /></svg>)}</span>;
/** 難度：5 格長條，和成績的星星分開。只提示，不會鎖住 */
export const Hard = ({ n }: { n: number }) => <span className="hard-bars" role="img" aria-label={`難度 ${n}，最高 5`}>{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= n ? 'on' : ''} style={{ height: 5 + k * 2.5 }} />)}</span>;
/** 任務圖示，中心在原點，畫在圓形或膠囊形的底上：煙火、高塔、音符、故障 */
const EVENT: Record<string, ReactNode> = {
  fireworks: <path d="M0 -3.500V-9.500M0 3.500V9.500M-3.500 0H-9.500M3.500 0H9.500M-2.500 -2.500L-6.700 -6.700M2.500 2.500L6.700 6.700M2.500 -2.500L6.700 -6.700M-2.500 2.500L-6.700 6.700" />,
  'new-year': <path className="solid" d="M-.8 -11h1.600l.6 4h1.300l-.5 2h1.800l-1 4h2l-1 4h2l-1 4h1.500v3h-13v-3h1.500l-1 -4h2l-1 -4h2l-1 -4h1.800l-.5 -2h1.300z" />,
  concert: <><path d="M-3.500 6V-7.500L6 -9.500V4" /><path className="solid" d="M-3.500 6a3 2.500 0 1 1 -6 0a3 2.500 0 1 1 6 0M6 4a3 2.500 0 1 1 -6 0a3 2.500 0 1 1 6 0" /></>,
  dome: <><path className="solid" d="M-10 1.500a10 8.500 0 0 1 20 0z" /><path d="M-9 4.500V8.500H9V4.500" /></>,
  arena: <><path className="solid" d="M-10.500 -2.500L0 -8.500L10.500 -2.500z" /><path d="M-8.500 .5C-8.500 9.500 8.500 9.500 8.500 .5M-3 1V6.500M3 1V6.500" /></>,
  typhoon: <><circle className="solid" r="4" /><path d="M-6 1C-6.500 -5 -2 -9.500 7 -9M6 -1C6.500 5 2 9.500 -7 9" /></>,
  sunrise: <path d="M-10 5H10M-6 5A6 6 0 0 1 6 5M0 -5V-9M-7 -2.500L-10 -5.500M7 -2.500L10 -5.500M-5.500 9H5.500" />,
  riverside: <><path d="M0 -6.500V-10.500M-3 -4L-6.500 -7.500M3 -4L6.500 -7.500M-4 0H-9M4 0H9" /><path d="M-10 5Q-7.500 2.500 -5 5T0 5T5 5T10 5M-7.500 9.500Q-5 7 -2.500 9.500T2.500 9.500T7.500 9.500" /></>,
  yodogawa: <><path d="M0 -6.500V-10.500M-3 -4L-6.500 -7.500M3 -4L6.500 -7.500M-4 0H-9M4 0H9" /><path d="M-10 5Q-7.500 2.500 -5 5T0 5T5 5T10 5M-7.500 9.500Q-5 7 -2.500 9.500T2.500 9.500T7.500 9.500" /></>,
  opening: <><path d="M-6 10V-9.500" /><path className="solid" d="M-6 -9.500H8L4.500 -5L8 -.5H-6z" /></>,
  xmas: <><path className="solid" d="M0 -10.500L5 -4H2.800L7 2H3.800L8.500 7.500H-8.500L-3.800 2H-7L-2.800 -4H-5z" /><path d="M0 7.500V10.500" /></>,
  sync: <><circle r="8.5" /><path d="M0 -5V0L3.5 3" /></>,
  'one-track': <><path d="M-10 -3H-5L-1 2H10M-10 7H10" /><path d="M3 -9L9 -3M9 -9L3 -3" /></>,
  breakdown: <><path d="M0 -9L10 8H-10z" /><path d="M0 -3V2.500M0 5.300V5.400" /></>,
};
export const EventIcon = ({ id }: { id: string }) => <g className="event-icon">{EVENT[id] ?? EVENT.fireworks}</g>;
/** 第一句是重點，其餘是說明 */
export const Say = ({ text }: { text: string }) => { const [, a, b] = /^(.+?[。！？])(.*)$/s.exec(text) ?? ['', text, '']; return <><b>{a}</b>{b}</>; };
/** 用在只能放文字的地方 */
export const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
export const Coin = () => <svg className="coin" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.6" /><path d="M13 7.2c-.6-1-1.700-1.500-3-1.500-1.700 0-3 .8-3 2.100 0 3 6 1.400 6 4.400 0 1.300-1.300 2.100-3 2.100-1.400 0-2.500-.5-3.100-1.500M10 4.100v11.800" /></svg>;
export const Money = ({ v, plus }: { v: number; plus?: boolean }) => <span className="money"><Coin />{plus && '+'}{money(v)}</span>;
export const Check = () => <svg className="check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 5" /></svg>;
