import type { Dir, Line, Result, Train } from '../core/types.ts';
import type { Link } from '../core/rotation.ts';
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
export const SPILL = 170; // 【畫面外多留多少】支線與站名超出車站的寬度，搬到另一端時才不會被看見
export const TAP = 6; // 【移動不到幾像素算點選】
export const LANE = 8; // 【兩股軌道離中線多遠】

/** 一圈有幾站 */
export const lapOf = (line: Pick<Line, 'ring'>) => line.ring![1];
/** 站距：螢幕很寬時跟著放大，一圈一定比畫面寬，同一站不會同時出現兩次；畫面外至少留一站，兩站之間的軌道才不會露出缺口 */
export const stepOf = (size: number, vert: boolean, lap: number) => Math.max(vert ? STEP.tall : STEP.wide, (size + 2 * SPILL) / lap, size / (lap - 2));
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
export const ARMS: { wide: Arms; low: Arms; tall: Arms } = {
  wide: { 20: [-62, 66], 21: [-62, 100], 22: [-62, 134], 23: [-62, 168], 24: [-62, 202], 25: [-62, 244], 26: [22, 244], 27: [96, 66], 28: [96, 100], 29: [96, 134], 30: [0, 66], 31: [0, 100] },
  /* 視窗矮的時候：站排密一點，最下面的和歌山才看得到 */
  low: { 20: [-62, 52], 21: [-62, 80], 22: [-62, 108], 23: [-62, 136], 24: [-62, 164], 25: [-62, 196], 26: [22, 196], 27: [96, 52], 28: [96, 80], 29: [96, 108], 30: [0, 52], 31: [0, 80] },
  tall: { 20: [46, 74], 21: [80, 74], 22: [114, 74], 23: [148, 74], 24: [182, 74], 25: [240, 74], 26: [240, 152], 27: [-46, 74], 28: [-80, 74], 29: [-114, 74], 30: [46, 74], 31: [80, 74] },
};
/** 支線接在環上的哪一站（編號小於一圈的站數） */
export function rootOf(line: Pick<Line, 'ring' | 'parent'>, i: number) { let v = i; while (v > line.ring![1]) v = parentOf(line, v); return v % line.ring![1]; }
/** 從上一站到支線第 i 站的線，[沿著環, 離開環] */
export function armPath(line: Pick<Line, 'ring' | 'parent'>, arms: Arms, i: number): Spot[] {
  const up = parentOf(line, i), a: Spot = up > line.ring![1] ? arms[up] : [0, 0], b = arms[i], first = up <= line.ring![1];
  if (a[0] === b[0] || a[1] === b[1]) return [a, b];
  // 直的離開環，斜著到自己那一行。手機的支線比較靠近環，直接斜過去
  return smooth(first ? [a, [a[0] + Math.sign(b[0]) * 8, 26], [b[0], b[1] - 22], b] : arms === ARMS.tall ? [a, [(a[0] + b[0]) / 2 - 3, a[1]], [(a[0] + b[0]) / 2 - 3, b[1]], b] : [a, [a[0], (a[1] + b[1]) / 2 - 2], [b[0], (a[1] + b[1]) / 2 - 2], b], 10);
}

/** 畫面上的一班車。id 在這班車跑完之前不變 */
export interface Seen { id: string; k: number; dir: Dir; /** 位置，和 pose.ts 的寫法相同：站索引，或區間 k 裡是 k 到 k+1 之間的小數 */ v: number; still: boolean }
const placeOf = ({ run }: Train, t: number): { v: number; still: boolean } => {
  for (let x = 0; x < run.length - 1; x++) {
    if (t <= run[x].dep) return { v: run[x].i, still: true };
    if (t < run[x + 1].arr) { const a = run[x].i, b = run[x + 1].i, k = Math.max(a, b) - 1, f = (t - run[x].dep) / (run[x + 1].arr - run[x].dep); return { v: a < b ? k + f : k + 1 - f, still: false }; }
  }
  return { v: run.at(-1)!.i, still: true };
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

/** 一班車在畫面上的位置：離中央的 [沿著環, 離開環] 像素，已經算進靠左行駛；angle 是行進方向 */
export function poseAt(line: Line, s: Pick<Seen, 'v' | 'dir'>, view: number, step: number, vert: boolean, arms: Arms = vert ? ARMS.tall : ARMS.wide) {
  const lap = lapOf(line), k = Math.ceil(s.v), sub = k > lap;
  let along: number, across = 0, turn = s.dir > 0 ? 0 : Math.PI;
  if (!sub) along = offset(s.v, view, step, lap);
  else {
    const path = armPath(line, arms, k), len = path.reduce((a, p, x) => (x ? a + Math.hypot(p[0] - path[x - 1][0], p[1] - path[x - 1][1]) : 0), 0), { at, angle } = walk(path, len * (Number.isInteger(s.v) ? 1 : s.v - Math.floor(s.v)));
    along = offset(rootOf(line, k), view, step, lap) + at[0]; across = at[1]; turn += angle;
  }
  // 畫面上往行進方向的左手邊讓開；直排時兩個軸對調
  const dx = vert ? Math.sin(turn) : Math.cos(turn), dy = vert ? Math.cos(turn) : Math.sin(turn), x = (vert ? across : along) + dy * LANE, y = (vert ? along : across) - dx * LANE;
  return { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}
/** 環上的位置 u 在小圓環的哪個角度：天王寺在正下方，往右邊（東）繞上去，和實際的方位相同 */
export const dialAt = (u: number, lap: number) => Math.PI / 2 - (u / lap) * 2 * Math.PI;
/** 點了小圓環的這個角度，是環上的哪裡 */
export const dialTo = (angle: number, lap: number) => ((((Math.PI / 2 - angle) / (2 * Math.PI)) * lap) % lap + lap) % lap;
