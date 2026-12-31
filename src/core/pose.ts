import type { Dir } from './types.ts';
import { backOf, carPos, crosses, fullness, TURN, type Car, type Turning } from './live.ts';
import type { Stage } from './scene.ts';
import { parentOf } from './route.ts';

/** 軌道圖的尺寸（像素），畫軌道與畫列車共用 */
export const TRACK = {
  main: 15, // 正線到中線的距離
  loop: 11, // 待避線到正線的距離
  loopHalf: 20, ramp: 7, // 待避線半長、斜坡長
  siding: 12, // 袋狀軌離車站多遠開始
  cross: 8, // 橫渡線半寬
  depot: { x: 16, y: 36 }, // 機廠的出入線：同時接上下兩條正線，x 是離車站多遠
  quad: 13, // 增建的軌道離車站多遠開始
  tail: 30, // 端點站尾軌的長度
  pass: 34, spread: 16, // 單線：交會的兩股軌道半長、分開要多長
};
const LOOP = TRACK.loop / TRACK.main;

/** 一班車該畫在哪裡 */
export interface Pose {
  id: string; // 車種
  dir: Dir; // 掉頭前的方向
  x: number; // 站索引；小數是在區間裡的位置，見 carPos
  dx: number; // 額外的水平位移，像素
  lane: number; // 1：下方正線，-1：上方正線，0：袋狀軌，超過 1 是待避線
  spin: number; // 箭頭轉了多少，1 是半圈
  alpha: number;
  full: number;
  color: string;
  tag?: number; // 第幾組預備車
  cars?: number; // 幾節；每列車一樣長的路線沒有
}
/** 小圖上半列車有多長 */
export const halfOf = (p: Pick<Pose, 'cars'>, long: boolean) => (p.cars ? 4 + p.cars * 1.2 : long ? 15.5 : 12);

const ramp = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x); };
/** 開到袋狀軌中段的程度，d 是離中央幾像素 */
const inSiding = (d: number, step: number) => ramp((step / 2 - TRACK.siding - Math.abs(d)) / TRACK.ramp);
/** 單線：只有在有兩股軌道的站，兩個方向才分開走。0 是一股，1 是分開 */
const apart = (single: number[], x: number, step: number) => { const i = Math.round(x), half = Math.min(TRACK.pass, step * 0.4); return single[i] > 1 ? ramp((half - Math.abs(x - i) * step) / TRACK.spread) : 0; };
/** 只有這幾個區間是單線：開出車站後匯成一股，進站前再分開 */
const narrow = (mono: number[], x: number, step: number, thin: number[] = []) => { const k = Math.floor(x), d = (x - k) * step, half = Math.min(TRACK.pass, step * 0.4), end = (i: number, v: number) => (thin.includes(i) ? 0 : ramp((half - v) / TRACK.spread)); return Number.isInteger(x) ? (thin.includes(x) ? 0 : 1) : !mono.includes(k) ? 1 : Math.max(end(k, d), end(k + 1, step - d)); };
const inLoop = (d: number) => ramp((TRACK.loopHalf - Math.abs(d)) / TRACK.ramp);

/** 在增建軌道上的程度；相鄰兩段都增建時，經過車站也不匯回正線。next 是 i 站之後的區間，prev 是區間 k 之前的區間 */
function outer(quad: number[], x: number, step: number, next: (i: number) => number, prev: (k: number) => number) {
  const k = Number.isInteger(x) ? next(x) : Math.floor(x), d = (x - Math.floor(x)) * step, edge = (v: number) => ramp((v - TRACK.quad) / TRACK.ramp);
  return !quad.includes(k) ? 0 : Math.min(quad.includes(prev(k)) ? 1 : edge(d), quad.includes(next(k + 1)) ? 1 : edge(step - d));
}

/** step：兩站之間的像素寬度，用來對準畫面上的橫渡線與斜坡 */
/** keep：靠右行駛是 1，靠左是 -1，上下兩股正線對調 */
export function carPose(c: Car, time: number, step: number, keep: Dir = 1): Pose {
  const { ride, from, cross } = c, { dir, run } = ride, x = carPos(c, time), tree = c.flow, off = !Number.isInteger(x) && parentOf(tree, Math.ceil(x));
  /** 站的位置，和 x 用同一種寫法：在支線的第一個區間裡，分岔站寫成區間的編號 */
  const at = (i: number) => (off === i ? Math.floor(x) : i), first = at(run[0].i), last = at(run.at(-1)!.i);
  const past = (center: number) => ramp(((x - center) * dir * step + TRACK.cross + 2) / (2 * TRACK.cross + 4));
  // 1 是自己的正線，-1 是對向
  let own = 1, out = 0, mid = 0;
  if (from.wrong) own *= 2 * past(first + dir / 2) - 1;
  if (cross) own *= 1 - 2 * past(last - dir / 2);
  if (ride.wrong) { const [a, z] = ride.wrong, by = (c: number, d: number) => ramp(((x - c) * d * step + TRACK.cross + 2) / (2 * TRACK.cross + 4)); own *= 1 - 2 * by(a + 0.5, 1) * by(z - 0.5, -1); }
  if (from.loop) out = inLoop((x - first) * step);
  if (ride.turn?.kind === 'loop') out = Math.max(out, inLoop((x - last) * step));
  for (const i of ride.aside) out = Math.max(out, inLoop((x - at(i)) * step));
  if (ride.fast) out = Math.max(out, outer(ride.outer ?? c.flow.quad, x, step, (i) => { const r = run.find((v) => Number.isInteger(v.i) && v.i > i && parentOf(tree, v.i) === i); return r ? r.i - 1 : i; }, (k) => parentOf(tree, k + 1) - 1));
  for (const r of run) if (!Number.isInteger(r.i) && (r.dep > r.arr || r === run[0] || r === run.at(-1))) mid = Math.max(mid, inSiding((x - r.i) * step, step));
  return {
    id: ride.service.id, color: ride.service.color, dir, x, dx: 0, lane: keep * dir * own * (1 + out * LOOP) * (1 - mid) * (ride.single ? apart(ride.single, x, step) : ride.mono ? narrow(ride.mono, x, step, ride.thin) : 1), spin: 0,
    alpha: !from.fresh ? 1 : ramp((time - run[0].dep - c.offset + (from.early ?? 0)) / TURN.fade), full: fullness(c), tag: ride.tag, ...(ride.cars && { cars: ride.cars[run[Math.max(0, c.next - 1)].i] }),
  };
}

/** 沿著折線走，q 是 0 到 1 的進度 */
function along(points: [number, number][], q: number) {
  const len = points.slice(1).map((p, k) => Math.hypot(p[0] - points[k][0], p[1] - points[k][1]));
  let left = q * len.reduce((a, b) => a + b, 0);
  for (let k = 0; k < len.length; k++) {
    if (left <= len[k] || k === len.length - 1) { const f = len[k] ? Math.min(1, left / len[k]) : 0; return [points[k][0] + f * (points[k + 1][0] - points[k][0]), points[k][1] + f * (points[k + 1][1] - points[k][1])]; }
    left -= len[k];
  }
  return points[0];
}

export function turnPose(t: Turning, time: number, step: number, keep: Dir = 1): Pose {
  const { ride, at, leave, gone, early, cross } = t, { dir, turn } = ride, u = time - at, station = ride.run.at(-1)!.i;
  const pose: Pose = { id: ride.service.id, color: ride.service.color, dir, x: station, dx: 0, lane: Number.isInteger(station) ? keep * dir * (cross ? -1 : 1) : 0, spin: crosses(ride) && !ride.service.mate ? 0 : ramp((u - 2 * TURN.wait) / TURN.spin), alpha: 1, full: 0, tag: ride.tag, ...(ride.cars && { cars: ride.cars[station] }) };
  // 0：在月台；1：在袋狀軌或機廠裡
  const enter = ramp((u - TURN.wait) / TURN.out), start = early ?? (leave === null ? Infinity : leave - TURN.board - TURN.out), exit = ramp((time - start) / TURN.out);
  if (turn?.kind === 'loop') pose.lane *= 1 + LOOP;
  if (turn?.kind === 'siding') {
    const c = turn.section + 0.5, q = enter * (1 - exit), from = c > station ? turn.section : station; // 在分岔站時從區間的編號算起
    pose.x = q ? from + (c - from) * q : station;
    pose.lane = keep * (exit > 0 ? -dir : dir) * (1 - inSiding((pose.x - c) * step, step));
    pose.spin = ramp((u - 2 * TURN.wait - TURN.out) / TURN.spin);
  }
  if (turn?.kind === 'depot') {
    const q = enter * (1 - exit), { x, y } = TRACK.depot;
    // 沿出入線進機廠，在裡面轉向，再由出入線開上對向正線
    const main = keep * (exit > 0 ? -dir : dir) * TRACK.main, [dx, dy] = along([[0, main], [x, main], [x, y], [4, y + 3]], q);
    pose.dx = dx; pose.lane = dy / TRACK.main;
    pose.spin = enter < 1 ? 0 : 1; // 在機廠裡轉向
    pose.alpha = 1 - ramp((q - 0.8) / 0.2);
  }
  const into = t.into ?? ride.into;
  if (ride.single) pose.lane *= ride.single[station] > 1 ? 1 : 0;
  if (into && pose.spin >= 0.5) { pose.color = into.color; pose.id = into.id; } // 轉向後換成下一個系統的顏色
  if (t.born !== undefined) { pose.alpha *= ramp((time - t.born) / TURN.fade); pose.color = into?.color ?? pose.color; }
  const off = gone ?? (leave === null ? at + backOf(t) : null);
  if (off !== null && turn?.kind !== 'depot') {
    const q = ramp((time - off) / TURN.out);
    // 端點站的車開進尾軌再離開畫面
    if (turn?.kind === 'end' && !ride.single) { pose.dx = dir * TRACK.tail * q; pose.lane *= 1 - ramp(q * 2.5); pose.alpha *= 1 - ramp((q - 0.6) / 0.4); }
    else pose.alpha *= 1 - q;
  }
  return pose;
}

/** 軌道檢視：兩個方向的車都畫，並照實際軌道行駛 */
export const trackPoses = (live: Stage, step: number, keep: Dir = 1) => [...live.cars.map((c) => carPose(c, live.time, step, keep)), ...live.turning.map((t) => turnPose(t, live.time, step, keep))].filter((p) => p.alpha > 0);

/** 其他檢視：只畫一個方向，到終點後箭頭轉半圈再淡出 */
export function linePoses(live: Stage, dir: Dir): Pose[] {
  const out: Pose[] = [];
  for (const c of live.cars) if (c.ride.dir === dir) out.push(carPose(c, live.time, 48));
  for (const t of live.turning) {
    const u = live.time - t.at, over = crosses(t.ride) && !t.ride.service.mate, alpha = 1 - ramp((over ? live.time - t.gone! : u - 2 * TURN.wait - TURN.spin) / TURN.fade); // 直通車開進另一條線，箭頭不轉
    if (t.ride.dir === dir && alpha > 0) out.push({ id: t.ride.service.id, color: t.ride.service.color, dir, x: t.ride.run.at(-1)!.i, dx: 0, lane: 0, spin: over ? 0 : ramp((u - 2 * TURN.wait) / TURN.spin), alpha, full: 0 });
  }
  return out;
}
