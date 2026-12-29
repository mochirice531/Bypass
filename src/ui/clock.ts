import { useSyncExternalStore } from 'react';
import { HOUR } from '../core/params.ts';
import { Live, type Flow } from '../core/live.ts';
import type { Scene } from '../core/scene.ts';
import { DAY, PERIODS } from '../data/periods.ts';

/** 時刻與列車獨立於畫面狀態，只有訂閱的元件會重畫 */
export let live = new Live(1);
/** 換一條路線：時刻接續，列車與月台由新的路線重新鋪上 */
export function openLine(stations: number) {
  const next = new Live(stations);
  next.time = live.time;
  if (scene === live) scene = next;
  live = next; flowOf = () => null; walking = false; hold = rushTo = film = 0; jumped++;
}
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPEED = 60; // 【平常的播放倍率】現實 1 秒等於遊戲 1 分鐘
const WALK = { busy: 120, easy: 360 }; // 【走完一天的播放倍率】很擠的小時 30 秒走完，其餘 10 秒
const RUSH = 850; // 【換新班表時的快轉倍率】
const SURGE = 40; // 【疏運的播放倍率】現實 1 秒等於遊戲 40 秒，留時間判斷
const EASE = 5; // 【自動快轉的變速快慢】數字越大換得越快
const SPREAD = 38 * 60; // 【新班表傳到最擠區間所需的時間】秒

/**
 * 平常營運：hour 是現在幾點。停在一個小時裡循環，或（walking）從早走到晚，走完從清晨重來，沒有日期。
 * 疏運時換成另一個場景，平常營運暫停，結束後從原處繼續。
 */
let scene: Scene = live, hour = PERIODS[0].hour, sceneHour = 0, rate = 1, jumped = 0;
let skim = 1, skimTo = 1; // 疏運時沒有事要做，就自動放快
let film = 0; // 播放超車時固定的倍率；0 是照平常
let walking = false, pace = SPEED, flowOf: (hour: number) => Flow | null = () => null, busy: (hour: number) => boolean = () => false;
/** 每次跳到別的時刻就加一；畫面據此直接對齊，不做漸變 */
export const jumps = () => jumped;
export const current = () => scene;
export function setScene(s: Scene = live, h = 0) { scene = s; sceneHour = h; rate = skim = skimTo = 1; hold = rushTo = 0; jumped++; emit(); }
/** 疏運途中派車後，換成新的結果；時刻與畫面接續，不重新開始 */
export function swapScene(s: Scene) { scene = s; emit(); }
export const setRate = (v: number) => { rate = v; emit(); };
/** 自動快轉到幾倍；1 表示恢復原速 */
export function setSkim(v: number) { if (v !== skimTo) { skimTo = v; emit(); } }
export const useSkim = () => useSyncExternalStore(subscribe, () => skimTo);
export const useRate = () => useSyncExternalStore(subscribe, () => rate);
/** 疏運時跳到某一刻 */
export function seek(t: number) { setPlaying(false); scene.time = t; jumped++; emit(); }
export const pauseFor = (ms: number) => { hold = performance.now() + ms; };

/** 每個小時的列車與客流從哪裡來、哪幾個小時要放慢 */
export function setDay(flows: typeof flowOf, slow: typeof busy) { flowOf = flows; busy = slow; }
export const setFilm = (v: number) => { film = v; };
export const setWalking = (on: boolean) => { walking = on; };
export const hourNow = () => hour;
export const useHour = () => useSyncExternalStore(subscribe, () => hour);
/** 直接跳到某個小時；分鐘不變 */
export function setHour(h: number) {
  if (h === hour) return;
  hour = h; hold = rushTo = 0;
  const flow = flowOf(h);
  if (flow) live.settle(flow, live.time);
  jumped++; emit();
}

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
  if (scene !== live) { skim += (skimTo - skim) * Math.min(1, dt * EASE); scene.advance(dt * SURGE * Math.max(rate, skim)); }
  else {
    // 快慢之間漸漸變換，不突然跳動
    if (film) { live.advance(dt * film); emit(); return; }
    const goal = walking ? (busy(hour) ? WALK.busy : WALK.easy) : SPEED;
    pace += (goal - pace) * Math.min(1, dt * 2.5);
    let v = pace;
    if (now < rushTo) { const f = (now - rushFrom) / (rushTo - rushFrom); v += Math.max(0, RUSH - v) * Math.min(1, f * 6, (1 - f) * 4); }
    const before = Math.floor(live.time / HOUR);
    live.advance(dt * v);
    if (walking && now >= rushTo && Math.floor(live.time / HOUR) > before) {
      // 還沒算好下一個小時，就在原地再等一輪
      const next = hour + 1 >= DAY.to ? DAY.from : hour + 1, flow = flowOf(next);
      if (flow) { hour = next; if (flow !== live.flow) live.change(flow); }
    }
  }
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
/** t 是從幾秒開始；沒有寫就接著現在的時刻 */
export function restartFlow(flow: Flow, t = live.time) { hold = rushTo = 0; live.settle(flow, t); emit(); }
export function setTime(t: number) { setPlaying(false); live.settle(live.flow, t); emit(); }
const at = () => (scene === live ? ((live.time % HOUR) + HOUR) % HOUR : scene.time);
export const useTime = () => useSyncExternalStore(subscribe, at);
export const useClock = () => useSyncExternalStore(subscribe, () => { const m = Math.floor(at() / 60); return `${(scene === live ? hour : sceneHour) + Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; });
/** 平常營運走到一天的哪裡，單位是小時 */
export const useDayTime = () => useSyncExternalStore(subscribe, () => hour + Math.floor((((live.time % HOUR) + HOUR) % HOUR) / 30) / 120);
export const playingNow = () => playing;
export const usePlaying = () => useSyncExternalStore(subscribe, () => playing);
