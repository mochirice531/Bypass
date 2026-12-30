import type { Dir, Line, Result, Train } from '../core/types.ts';
import type { Link } from '../core/rotation.ts';
import { CROWD } from '../core/live.ts';
import { HOUR } from '../core/params.ts';
import { circles } from '../core/ring.ts';
import { parentOf } from '../core/route.ts';
import { smooth, walk, type Spot } from './shape.ts';

/**
 * 無盡的環：畫面是一條左右（手機是上下）相連的帶子。
 * view 是畫面正中央對到環上的哪裡，單位是站，可以一直加下去，不會歸零；畫的時候才繞圈計算。
 * 帶子只有一圈，每一站只畫一次：離開畫面的那一端搬到另一端。
 */
export const STEP = { wide: 110, tall: 72 }; // 【站距】電腦、手機，像素
export const REACH = 92; // 【支線的站距】橫排時，像素
export const SPILL = 650; // 【畫面外多留多少】支線與站名超出車站的寬度，搬到另一端時才不會被看見
export const TAP = 6; // 【移動不到幾像素算點選】
export const LANE = 22; // 【列車離路線多遠】兩個方向各走一邊，不蓋住站號牌
export const BEND = 24; // 【轉彎要走幾像素】方向慢慢轉過去，車才不會在分岔的地方跳到另一邊

/** 一圈有幾站 */
export const lapOf = (line: Pick<Line, 'ring'>) => line.ring![1];
/** 站距：螢幕很寬時跟著放大，一圈一定比畫面寬，同一站不會同時出現兩次；畫面外至少留一站，兩站之間的軌道才不會露出缺口。一圈再多留半站，搬站才不會剛好落在邊界上 */
export const stepOf = (size: number, vert: boolean, lap: number) => Math.max(vert ? STEP.tall : STEP.wide, (size + 2 * SPILL) / (lap - 0.5), size / (lap - 2));
/** 走比較近的一邊：差幾站，在負半圈到正半圈之間 */
export const near = (d: number, lap: number) => { const r = ((d % lap) + lap) % lap; return r >= lap / 2 ? r - lap : r; };
/** 環上的位置 u 離畫面中央幾像素 */
export const offset = (u: number, view: number, step: number, lap: number) => near(u - view, lap) * step;
/** 轉到第 u 站的話，view 要變成多少：從現在的位置走比較近的一邊 */
export const toward = (view: number, u: number, lap: number) => view + near(u - view, lap);
/** 離中央 d 像素的地方，最靠近哪一站 */
export const stationAt = (d: number, view: number, step: number, lap: number) => ((Math.round(view + d / step) % lap) + lap) % lap;

/** 支線各站的位置，[沿著環, 離開環]，從分出去的那一站算起。手機的支線往旁邊伸，再順著帶子的方向排 */
export type Arms = Record<number, Spot>;
/** 橫排：從環往下，再左右攤開，和其他路線一樣是橫的。row 是第一排離環多遠，next 是機場那一排 */
const spread = (row: number, next: number): Arms => { const x = (n: number): Spot => [n * REACH, row]; return { 20: x(-1), 21: x(-2), 22: x(-3), 23: x(-4), 24: x(-5), 25: x(-6), 26: [-6 * REACH, next], 27: x(1), 28: x(2), 29: x(3), 30: x(-1), 31: x(-2) }; };
export const ARMS: { wide: Arms; low: Arms; tall: Arms } = {
  wide: spread(124, 200),
  /* 視窗矮的時候：兩排靠近一點，最下面的機場才看得到 */
  low: spread(92, 152),
  tall: { 20: [54, 92], 21: [106, 92], 22: [158, 92], 23: [210, 92], 24: [262, 92], 25: [322, 92], 26: [322, 186], 27: [-54, 92], 28: [-106, 92], 29: [-158, 92], 30: [54, 92], 31: [106, 92] },
};
/** 支線接在環上的哪一站（編號小於一圈的站數） */
export function rootOf(line: Pick<Line, 'ring' | 'parent'>, i: number) { let v = i; while (v > line.ring![1]) v = parentOf(line, v); return v % line.ring![1]; }
/** 從上一站到支線第 i 站的線，[沿著環, 離開環] */
export function armPath(line: Pick<Line, 'ring' | 'parent'>, arms: Arms, i: number): Spot[] {
  const up = parentOf(line, i), a: Spot = up > line.ring![1] ? arms[up] : [0, 0], b = arms[i], first = up <= line.ring![1];
  if (a[0] === b[0] || a[1] === b[1]) return [a, b];
  // 橫排：直直往下，再轉成橫的
  if (arms !== ARMS.tall) return smooth([a, [a[0], b[1]], b], 16);
  // 手機：直的離開環，斜著到自己那一行
  return smooth(first ? [a, [a[0] + Math.sign(b[0]) * 8, 26], [b[0], b[1] - 22], b] : [a, [(a[0] + b[0]) / 2 - 3, a[1]], [(a[0] + b[0]) / 2 - 3, b[1]], b], 10);
}

/** 畫面上的一班車。id 在這班車跑完之前不變 */
export interface Seen { id: string; k: number; dir: Dir; /** 位置，和 pose.ts 的寫法相同：站索引，或區間 k 裡是 k 到 k+1 之間的小數 */ v: number; still: boolean; /** 剛離開（或正停在）哪一站 */ at: number }
const placeOf = ({ run }: Train, t: number): Pick<Seen, 'v' | 'still' | 'at'> => {
  for (let x = 0; x < run.length - 1; x++) {
    if (t <= run[x].dep) return { v: run[x].i, still: true, at: run[x].i };
    if (t < run[x + 1].arr) { const a = run[x].i, b = run[x + 1].i, k = Math.max(a, b) - 1, f = (t - run[x].dep) / (run[x + 1].arr - run[x].dep); return { v: a < b ? k + f : k + 1 - f, still: false, at: a }; }
  }
  return { v: run.at(-1)!.i, still: true, at: run.at(-1)!.i };
};
/** time 是累計秒數。一直繞的車到了剪開的地方，停到下一圈發車為止，再由下一班接著畫，中間不會消失 */
export function seenAt(line: Line, r: Pick<Result, 'trains'>, links: Link[], time: number): Seen[] {
  return r.trains.flatMap((t, k) => {
    const dep = t.run[0].dep, stay = circles(line, t) ? links[k].wait : 0, end = t.run.at(-1)!.arr + stay, out: Seen[] = [];
    for (let n = Math.floor((time - dep) / HOUR); dep + n * HOUR + end - dep > time; n--) out.push({ id: `${k}:${n}`, k, dir: t.dir, ...placeOf(t, time - n * HOUR) });
    return out;
  });
}
/** 跟著這班車：它跑完一圈後變成哪一班。到終點就停下來的車是 null */
export function after(line: Line, r: Pick<Result, 'trains'>, links: Link[], id: string): string | null {
  const [k, n] = id.split(':').map(Number), t = r.trains[k], l = links[k];
  if (!circles(line, t) || l.next === null) return null;
  return `${l.next}:${n + Math.round((t.run.at(-1)!.arr + l.wait - r.trains[l.next].run[0].dep) / HOUR)}`;
}

/** 每班車離開各站時，載了「擠到上不了車」的幾成，和其他路線的黑條同一種算法。一直繞的車到了剪開的地方，接著算下一圈的人 */
export function loadsOf(line: Line, r: Pick<Result, 'trains' | 'riders' | 'capacity'>, links: Link[]): number[][] {
  const out = r.trains.map(({ run }, k) => { const l: number[] = [], w = r.riders[k]; let v = 0; if (w) for (const { i } of run) { v = Math.max(0, v - (w.off[i] ?? 0)) + (w.on[i] ?? 0); l[i] = v / (CROWD.limit * r.capacity); } return l; });
  r.trains.forEach((t, k) => { const next = links[k]?.next; if (next != null && circles(line, t)) out[k][t.run.at(-1)!.i] = out[next][r.trains[next].run[0].i] ?? 0; });
  return out;
}
/** 這一站、這個方向最快來的一班：第幾班、開到哪裡、還有幾秒。天王寺只看繞環的車；只到這一站的車不載客，不列 */
export function dueAt(line: Line, r: Pick<Result, 'trains'>, dir: Dir, i: number, time: number): { k: number; to: number; wait: number } | null {
  const [a, z] = line.ring!, at = i === a && dir < 0 ? z : i, mod = (v: number) => ((v % HOUR) + HOUR) % HOUR;
  return r.trains.flatMap((t, k) => { const x = t.dir === dir ? t.run.find((v) => v.i === at && v.stops) : undefined, to = t.run.at(-1)!.i; return !x || to === at ? [] : [{ k, to, wait: Math.max(0, mod(x.dep - time) - (x.dep - x.arr)) }]; }).reduce<{ k: number; to: number; wait: number } | null>((m, x) => (m && m.wait <= x.wait ? m : x), null);
}

const lenOf = (path: Spot[]) => path.reduce((a, p, x) => (x ? a + Math.hypot(p[0] - path[x - 1][0], p[1] - path[x - 1][1]) : 0), 0);
/** 一班車在畫面上的位置：離中央的 [沿著環, 離開環] 像素，已經算進靠左行駛；angle 是行進方向 */
export function poseAt(line: Line, s: Pick<Seen, 'v' | 'dir'>, view: number, step: number, vert: boolean, arms: Arms = vert ? ARMS.tall : ARMS.wide) {
  const lap = lapOf(line), k = Math.ceil(s.v), sub = k > lap;
  let along: number, across = 0, turn = s.dir > 0 ? 0 : Math.PI;
  if (!sub) along = offset(s.v, view, step, lap);
  else {
    const path = armPath(line, arms, k), far = lenOf(path) * (Number.isInteger(s.v) ? 1 : s.v - Math.floor(s.v)), { at } = walk(path, far), up = parentOf(line, k), left = far - BEND;
    // 方向看剛走過的【BEND】像素：不夠長就往前一段找，支線的前一段是環
    const prev = up > lap ? armPath(line, arms, up) : null, from: Spot = left >= 0 ? walk(path, left).at : prev ? walk(prev, Math.max(0, lenOf(prev) + left)).at : [left, 0];
    along = offset(rootOf(line, k), view, step, lap) + at[0]; across = at[1]; turn += Math.atan2(at[1] - from[1], at[0] - from[0]);
  }
  // 畫面上往行進方向的左手邊讓開；直排時兩個軸對調
  const dx = vert ? Math.sin(turn) : Math.cos(turn), dy = vert ? Math.cos(turn) : Math.sin(turn), x = (vert ? across : along) + dy * LANE, y = (vert ? along : across) - dx * LANE;
  return { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}
/** 環上的位置 u 在小圓環的哪個角度：天王寺在正下方，往右邊（東）繞上去，和實際的方位相同 */
export const dialAt = (u: number, lap: number) => Math.PI / 2 - (u / lap) * 2 * Math.PI;
/** 點了小圓環的這個角度，是環上的哪裡 */
export const dialTo = (angle: number, lap: number) => ((((Math.PI / 2 - angle) / (2 * Math.PI)) * lap) % lap + lap) % lap;
