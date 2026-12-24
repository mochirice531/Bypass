import { useSyncExternalStore } from 'react';
import { HOUR } from '../core/params.ts';
import { Live, type Flow } from '../core/live.ts';
import type { Scene } from '../core/scene.ts';
import { line, scenario } from '../data/current.ts';

/** 時刻與列車獨立於畫面狀態，只有訂閱的元件會重畫 */
export const live = new Live(line.stations.length);
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPEED = 60; // 【平常的播放倍率】現實 1 秒等於遊戲 1 分鐘
const RUSH = 850; // 【換新班表時的快轉倍率】
const SURGE = 40; // 【疏運的播放倍率】現實 1 秒等於遊戲 40 秒，留時間判斷
const SPREAD = 38 * 60; // 【新班表傳到最擠區間所需的時間】秒

/** 目前播放的內容；疏運時暫停平常營運，結束後從原處繼續 */
let scene: Scene = live, hour = scenario.hour, rate = 1, jumped = 0;
/** 每次跳到別的時刻就加一；畫面據此直接對齊，不做漸變 */
export const jumps = () => jumped;
export const current = () => scene;
export function setScene(s: Scene = live, h = scenario.hour) { scene = s; hour = h; rate = 1; hold = rushTo = 0; jumped++; emit(); }
/** 疏運途中派車後，換成新的結果；時刻與畫面接續，不重新開始 */
export function swapScene(s: Scene) { scene = s; emit(); }
export const setRate = (v: number) => { rate = v; emit(); };
export const useRate = () => useSyncExternalStore(subscribe, () => rate);
/** 疏運時跳到某一刻 */
export function seek(t: number) { setPlaying(false); scene.time = t; jumped++; emit(); }
export const pauseFor = (ms: number) => { hold = performance.now() + ms; };

let playing = false, raf = 0, last = 0, hold = 0, rushFrom = 0, rushTo = 0, changed = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const rushing = () => performance.now() < rushTo;

function tick(now: number) {
  const dt = Math.min(100, now - last) / 1000;
  last = now;
  raf = requestAnimationFrame(tick);
  if (now < hold) return;
  let v = SPEED;
  if (now < rushTo) { const f = (now - rushFrom) / (rushTo - rushFrom); v += (RUSH - SPEED) * Math.min(1, f * 6, (1 - f) * 4); }
  scene.advance(dt * (scene === live ? v : SURGE * rate));
  emit();
}
export function setPlaying(on: boolean) {
  if (on === playing) return;
  playing = on;
  cancelAnimationFrame(raf);
  if (on) { last = performance.now(); raf = requestAnimationFrame(tick); }
  emit();
}
/** 換上新班表；wait 毫秒的停頓後快轉，讓第一批新列車開到最擠的區間 */
export function changeFlow(flow: Flow, wait: number, rush: number) {
  if (!live.flow || !playing) { live.settle(flow); emit(); return; }
  live.change(flow);
  changed = live.time;
  hold = performance.now() + wait;
  rushFrom = hold; rushTo = hold + rush;
}
/** 快轉結束時補足到新列車都走過最擠的區間；畫面更新慢的電腦也看得到人潮散去 */
export function finishRush() {
  hold = rushTo = 0;
  while (live.time < changed + SPREAD) live.advance(10);
  emit();
}
export function restartFlow(flow: Flow) { hold = rushTo = 0; live.settle(flow, 24 * 60); emit(); }
export function setTime(t: number) { setPlaying(false); live.settle(live.flow, t); emit(); }
const at = () => (scene === live ? ((live.time % HOUR) + HOUR) % HOUR : scene.time);
export const useTime = () => useSyncExternalStore(subscribe, at);
export const useClock = () => useSyncExternalStore(subscribe, () => { const m = Math.floor(at() / 60); return `${hour + Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; });
export const playingNow = () => playing;
export const usePlaying = () => useSyncExternalStore(subscribe, () => playing);
