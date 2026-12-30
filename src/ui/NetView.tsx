import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import type { Dir, Plan, Result } from '../core/types.ts';
import { carPos, type Car } from '../core/live.ts';
import { carPose, linePoses, TRACK, turnPose, type Pose, halfOf } from '../core/pose.ts';
import { leavesOf, linked, parentOf as before, pathOf, stopsAt } from '../core/route.ts';
import type { Tool } from '../core/unlock.ts';
import { jointAt, nameOver, NETWORK, parentOf, sectionPath, SHORT, SIZE, systemOf, TAG, tagsOf, type LineId, type NetLine, type SystemId } from '../data/network.ts';
import { calm, current, live as daily, subscribe } from './clock.ts';
import { EventIcon, STAR } from './icons.tsx';
import { useLine, useTheme } from './line.ts';
import { bandOrder, crowdShade, handOver, linkInfo, LinkMark, laneLabel, laneSpots, midOf, passOn, trainPos, type LineView, type Mode, type Pick } from './LineView.tsx';
import { LINE_INFO, NetMap } from './NetMap.tsx';
import { LINES } from '../data/lines/index.ts';
import { CROWD } from '../core/live.ts';
import { THRU } from '../core/through.ts';
import type { JunctionProp } from './junctionProp.ts';
import './netview.css';

const NEAR = 34; // 【兩站相距幾 px 以上，才能點車站】
const FOCUS = 64; // 【點路線放大時，最近的兩站相距幾 px】
const MOST = 4; // 【最多放大到路網圖座標的幾倍】
const ROUND = 12; // 【轉彎從轉折點前多遠開始】路網圖的單位
const FONT = 13, FONT_NEAR = 14; // 站名的大小，不隨縮放改變

// ───── 幾何：沿著路線走多遠（s）、離路線多遠（o），換算成座標 ─────

/** 路線上的一點。往旁邊移 o 就是加上 o 倍的 (nx,ny)；o 為正是行進方向的右側（畫面 y 向下） */
export interface Vertex {
  x: number; y: number; s: number; nx: number; ny: number;
  /** 圓弧上的點：往內側移超過半徑時，全部收到尖角上，線才不會自己打結 */
  arc?: { side: 1 | -1; r: number; qx: number; qy: number; mx: number; my: number };
}
export interface Spot { run: number; s: number }
/** runs 是連續的線段，支線自成一段；secs 是各區間，at 是各站的位置 */
export interface Geo { runs: Vertex[][]; secs: { run: number; a: number; z: number }[]; at: Spot[] }

/** 前 count 個車站的路線形狀 */
export function geoOf(l: NetLine, count = l.stations.length): Geo {
  type P = { x: number; y: number; /** 停在這一點的車站 */ st?: number };
  const lists: P[][] = [];
  for (let k = 0; k < count - 1; k++) {
    const p: P[] = sectionPath(l, k).map(([x, y]) => ({ x, y }));
    p[p.length - 1].st = k + 1;
    if (k && parentOf(l, k + 1) === k) lists[lists.length - 1].push(...p.slice(1));
    else { if (!k) p[0].st = 0; else p[0].st = -1; lists.push(p); }
  }
  const geo: Geo = { runs: [], secs: [], at: [] };
  lists.forEach((p, run) => {
    const d = p.slice(1).map((q, i) => { const len = Math.hypot(q.x - p[i].x, q.y - p[i].y); return { x: (q.x - p[i].x) / len, y: (q.y - p[i].y) / len, len }; });
    const bend = (i: number) => i > 0 && i < d.length && p[i].st === undefined && Math.abs(d[i - 1].x * d[i].y - d[i - 1].y * d[i].x) > 1e-6;
    const out: Vertex[] = [];
    let s = 0, from = 0;
    p.forEach((q, i) => {
      const a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i)], dot = a.x * b.x + a.y * b.y;
      const mx = (-a.y - b.y) / (1 + dot), my = (a.x + b.x) / (1 + dot); // 斜接
      if (i) s += d[i - 1].len;
      if (bend(i)) {
        const room = (j: number, len: number) => len * (bend(j) ? 0.5 : 0.9), t = Math.min(ROUND, room(i - 1, a.len), room(i + 1, b.len));
        const side = a.x * b.y - a.y * b.x > 0 ? 1 : -1, turn = Math.acos(Math.min(1, Math.max(-1, dot))), r = t / Math.tan(turn / 2);
        const cx = q.x - a.x * t - a.y * side * r, cy = q.y - a.y * t + a.x * side * r;
        for (let m = 0; m <= 6; m++) {
          const f = (turn * m) / 6, tx = a.x * Math.cos(f) - a.y * side * Math.sin(f), ty = a.y * Math.cos(f) + a.x * side * Math.sin(f);
          out.push({ x: cx + ty * side * r, y: cy - tx * side * r, s: s - t + r * f, nx: -ty, ny: tx, arc: { side, r, qx: q.x, qy: q.y, mx, my } });
        }
        s += r * turn - 2 * t; // 走圓弧比走尖角短
      } else out.push({ x: q.x, y: q.y, s, nx: mx, ny: my });
      if (q.st === undefined) return;
      if (q.st >= 0) geo.at[q.st] = { run, s };
      if (q.st > 0) geo.secs[q.st - 1] = { run, a: from, z: s };
      from = s;
    });
    geo.runs.push(out);
  });
  return geo;
}
const move = (v: Vertex, o: number) => v.arc && o * v.arc.side > v.arc.r ? { x: v.arc.qx + o * v.arc.mx, y: v.arc.qy + o * v.arc.my } : { x: v.x + o * v.nx, y: v.y + o * v.ny };
/** 沿著路線走 s、往旁邊移 o 的座標；超出兩端就照端點的方向延伸 */
export function pointOf(run: Vertex[], s: number, o = 0) {
  let i = 1;
  while (i < run.length - 1 && run[i].s < s) i++;
  const a = run[i - 1], b = run[i], f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0, p = move(a, o), q = move(b, o);
  if (f < 0 || f > 1) { // 延伸段不受內側縮短的影響
    const e = f < 0 ? a : b, w = f < 0 ? p : q, len = b.s - a.s, over = s - e.s;
    return { x: w.x + ((b.x - a.x) / len) * over, y: w.y + ((b.y - a.y) / len) * over };
  }
  return { x: p.x + f * (q.x - p.x), y: p.y + f * (q.y - p.y) };
}
/** 車站（整數）或兩站之間（小數）在路線上的哪裡；第 i 與 i+1 之間是區間 i */
export function spotAt(g: Geo, p: number): Spot {
  const k = Math.floor(p), f = p - k;
  if (f < 1e-9 || k >= g.secs.length) return g.at[Math.max(0, Math.min(g.at.length - 1, k))];
  const c = g.secs[Math.max(0, k)];
  return { run: c.run, s: c.a + (p < 0 ? 0 : f) * (c.z - c.a) };
}
/** 列車的位置與角度。角度取前後 half 遠兩點的連線，過彎時會慢慢轉 */
export function posAt(g: Geo, p: number, o = 0, half = 4, along = 0) {
  const { run, s } = spotAt(g, p), r = g.runs[run], c = pointOf(r, s + along, o), a = pointOf(r, s + along - half, o), b = pointOf(r, s + along + half, o);
  return { ...c, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}
/** 依序經過 [s, o] 各點的線；o 相同的兩點之間與路線平行，不同時斜著過去 */
export function traceOf(run: Vertex[], points: [number, number][]) {
  const out = [pointOf(run, ...points[0])];
  for (let i = 1; i < points.length; i++) {
    const [a, u] = points[i - 1], [b, v] = points[i], mid = run.filter((q) => q.s > Math.min(a, b) + 1e-6 && q.s < Math.max(a, b) - 1e-6);
    for (const q of a > b ? mid.reverse() : mid) out.push(move(q, u + ((q.s - a) / (b - a)) * (v - u)));
    out.push(pointOf(run, b, v));
  }
  return out;
}
const N = (v: number) => +v.toFixed(2);
const trace = (run: Vertex[], points: [number, number][]) => 'M' + traceOf(run, points).map((p) => `${N(p.x)} ${N(p.y)}`).join('L');
/** 從 from 站到 to 站經過路線的哪幾段；同一條線段上的相鄰區間合併 */
export function rangeOf(g: Geo, from: number, to: number, /** 有支線時，經過的區間 */ secs = g.secs.slice(from, to)) {
  const out: { run: number; a: number; z: number }[] = [];
  for (const c of secs) { const l = out.at(-1); if (l && l.run === c.run && Math.abs(l.z - c.a) < 1e-6) l.z = c.z; else out.push({ ...c }); }
  return out;
}

// ───── 大小：放大時符號跟著變大，到一定程度就停；縮小時留最小的尺寸 ─────

/** px 是軌道圖的 1 px 畫成幾 px；k 是路網圖的 1 單位等於幾 px */
export const symbolOf = (k: number) => Math.min(1.25, Math.max(0.72 * k, Math.min(0.42, 0.95 * k)));
const BAND = 17 / 19; // 色帶佔間距的比例，和平行路線相同
/** 色帶的間距（px）；車種很多時收窄，轉彎內側才放得下 */
export const pitchOf = (k: number, bands: number) => Math.min(19, Math.max(13 * k, Math.min(5.5, 14 * k)), (42 * k) / Math.max(1, bands));
export const bandAt = (j: number, bands: number) => j - (bands - 1) / 2;

// ───── 站名與標記的位置，單位都是 px ─────

interface Box { x: number; y: number; w: number; h: number }
type Seg = [number, number, number, number];
const touch = (a: Box, b: Box, gap = 2) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** 方框到線段的距離；相交時是 0 */
function gapOf(b: Box, [x1, y1, x2, y2]: Seg) {
  let lo = 0, hi = 1;
  for (const [p, d, a, z] of [[x1, x2 - x1, b.x, b.x + b.w], [y1, y2 - y1, b.y, b.y + b.h]]) {
    if (!d) { if (p < a || p > z) lo = 2; continue; }
    const u = (a - p) / d, v = (z - p) / d;
    lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v));
  }
  if (lo <= hi) return 0;
  const len = (x2 - x1) ** 2 + (y2 - y1) ** 2, corner = (x: number, y: number) => { const f = Math.min(1, Math.max(0, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / len)); return Math.hypot(x1 + f * (x2 - x1) - x, y1 + f * (y2 - y1) - y); };
  const end = (x: number, y: number) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));
  return Math.min(corner(b.x, b.y), corner(b.x + b.w, b.y), corner(b.x, b.y + b.h), corner(b.x + b.w, b.y + b.h), end(x1, y1), end(x2, y2));
}
const widthOf = (name: string, size: number) => [...name].reduce((a, c) => a + (c > '\u2e80' ? size : size * 0.6), 0);

type Marks = NonNullable<ComponentProps<typeof LineView>['marks']>;
interface Ask {
  id: LineId; geo: Geo; k: number; near: boolean; lines: LineId[]; tagScale: number;
  /** 各站兩側要留多少空間 */ room: (i: number, side: number) => number;
  /** 已經畫在路線旁的東西，路網圖的單位 */ things: { x: number; y: number; r: number }[];
  marks: { i: number; w: number; h: number; /** 盡量不壓到的線，例如另一條線上的直通車 */ off?: Seg[] }[]; clashes: { at: number; w: number; /** 圓圈的半徑 */ r: number }[]; peak: { at: number; w: number; /** 標在哪一側 */ side: number } | null;
}
interface Label { key: string; x: number; y: number; name: string; own: boolean; main: boolean }

/** 依重要性一個一個放：先放的佔住位置，放不下的站名就不寫 */
function arrange({ id, geo, k, near, lines, tagScale, room, things, marks, clashes, peak }: Ask) {
  const segs: Seg[] = geo.runs.flatMap((r) => r.slice(1).map((q, i): Seg => [r[i].x * k, r[i].y * k, q.x * k, q.y * k])), taken: Box[] = [];
  /** 其他路線。站名盡量不壓在上面 */
  const others: Seg[] = lines.filter((o) => o !== id).flatMap((o) => { const l = NETWORK[o]; return l.stations.slice(1).flatMap((_, j) => { const p = sectionPath(l, j); return p.slice(1).map((q, m): Seg => [p[m][0] * k, p[m][1] * k, q[0] * k, q[1] * k]); }); });
  const clean = (b: Box) => others.every((s) => gapOf(b, s) > 2);
  /** 被別段路線擋住而推得太遠時，看不出是哪一站，就不用這個位置 */
  const close = (p: Spot, b: Box, clear: number) => { const c = pointOf(geo.runs[p.run], p.s); return gapOf(b, [c.x * k, c.y * k, c.x * k + 0.01, c.y * k]) < clear * 1.5 + 14; };
  /** 牌子指回車站的線；站名不壓在上面，線也不劃過已經寫好的站名 */
  const leads: Seg[] = [], named: Box[] = [];
  const free = (b: Box) => !taken.some((o) => touch(b, o)) && leads.every((s) => gapOf(b, s) > 2);
  for (const l of lines) for (const t of tagsOf(l, 20 + 12 * tagScale)) { const w = TAG * tagScale * k, more = LINE_INFO[l].ring ? SHORT * tagScale * k : 0; taken.push({ x: t.x * k - w / 2, y: t.y * k - w / 2 - (nameOver(l, t) ? more : 0), w, h: w + more }); }
  for (const t of things) taken.push({ x: (t.x - t.r) * k, y: (t.y - t.r) * k, w: 2 * t.r * k, h: 2 * t.r * k });
  /** 從路線上的一點往 side 那一側推，推到離整條線都夠遠 */
  const push = (p: Spot, side: number, w: number, h: number, clear: number, extra: number, lean: [number, number], shift = 0): Box => {
    const r = geo.runs[p.run], c = pointOf(r, p.s), a = pointOf(r, p.s - 0.5), z = pointOf(r, p.s + 0.5), len = Math.hypot(z.x - a.x, z.y - a.y), tx = (z.x - a.x) / len, ty = (z.y - a.y) / len, mx = -ty * side, my = tx * side;
    const x = c.x * k + tx * shift + lean[0], y = c.y * k + ty * shift + lean[1], by = segs.filter((s) => Math.min(Math.abs(s[0] - x), Math.abs(s[2] - x)) < w + 160 && Math.min(Math.abs(s[1] - y), Math.abs(s[3] - y)) < 200);
    for (let t = 0; ; t += 2) { const b = { x: x + mx * (t + extra) - w / 2, y: y + my * (t + extra) - h / 2, w, h }; if (t > 160 || by.every((s) => gapOf(b, s) >= clear)) return b; }
  };
  const sideOf = (i: number, v: [number, number]) => { const p = geo.at[i], r = geo.runs[p.run], a = pointOf(r, p.s - 0.5), z = pointOf(r, p.s + 0.5), d = -(z.y - a.y) * v[0] + (z.x - a.x) * v[1]; return Math.abs(d) < 0.2 ? 0 : Math.sign(d); };
  const vec = (l: LineId, i: number): [number, number] => { const s = NETWORK[l].stations[i].side; return [s.includes('e') ? 1 : s.includes('w') ? -1 : 0, s.includes('n') ? -1 : s.includes('s') ? 1 : 0]; };

  const labels: Label[] = [], names = new Set<string>(), area = BOUNDS[systemOf(id)], size = near ? FONT_NEAR : FONT, l = NETWORK[id], count = geo.at.length;
  const write = (key: string, name: string, b: Box, own: boolean, main: boolean) => { taken.push(b); named.push(b); names.add(name); labels.push({ key, name, own, main, x: b.x, y: b.y + b.h - 4 }); };
  /** 端點、分岔站與轉乘站先寫 */
  const nexts = (i: number) => l.stations.reduce((a, _, j) => a + +(j > 0 && j < count && parentOf(l, j) === i), 0);
  const isMain = (i: number) => i === 0 || nexts(i) !== 1 || !!jointAt(id, i)?.ids.some(([o]) => o !== id && lines.includes(o));
  const ownLabels = () => [...geo.at.keys()].sort((a, b) => +isMain(b) - +isMain(a) || a - b).forEach((i) => {
    const v = vec(id, i), name = l.names[i], w = widthOf(name, size), h = size + 3, want = sideOf(i, v) || 1;
    // 斜向的站名從車站旁邊開始寫，不置中；轉乘站再讓開一點，才不會壓在另一條線上
    const cross = isMain(i) ? 1 : 0, lean = (f: number, g = f): [number, number] => [f * v[0] * (w / 2 + (v[1] ? (cross ? 7 : -6) : 0)), g * v[1] * (h / 2 + (v[0] ? (cross ? 4 : -4) : 0))];
    const tries = ([[want, 1, 1], [-want, -1, -1], [want, 1, -1], [-want, -1, 1], [want, -1, 1], [-want, 1, -1]] as const).slice(0, cross ? 6 : 2).map(([side, x, y]) => push(geo.at[i], side, w, h, room(i, side), 0, lean(x, y))).filter((b, j) => free(b) && close(geo.at[i], b, room(i, j % 2 ? -want : want))), b = tries.find(clean) ?? tries[0];
    if (b || near) write(id + i, name, b ?? push(geo.at[i], want, w, h, room(i, want), 0, lean(1)), true, cross > 0);
  });

  const markAt: { x: number; y: number; from: { x: number; y: number } | null }[] = [];
  const placeMarks = () => marks.forEach(({ i, w, h, off }, n) => {
    const want = -(sideOf(i, vec(id, i)) || 1), c = pointOf(geo.runs[geo.at[i].run], geo.at[i].s);
    let b: Box | null = null, far = false;
    // 先找不壓到別條線的位置；離車站遠時畫一條線指回去
    for (const tidy of off ? [2, 1, 0] : [2, 0]) for (const extra of [0, 14, 30, 48]) for (const shift of [0, w * 0.6, -w * 0.6]) for (const side of [want, -want]) { if (b) break; const t = push(geo.at[i], side, w, h, room(i, side), extra, [0, 0], shift); if (free(t) && (!tidy || !(extra || shift) || named.every((o) => gapOf(o, [c.x * k, c.y * k, t.x + w / 2, t.y + h / 2]) > 1)) && (tidy < 2 || clean(t)) && (tidy !== 1 || off!.every((s) => gapOf(t, s) > 9)) && close(geo.at[i], t, room(i, side) + extra + Math.abs(shift))) { b = t; far = !!extra || !!shift; } }
    b ??= push(geo.at[i], want, w, h, room(i, want), 0, [0, 0]);
    taken.push(b);
    if (far) leads.push([c.x * k, c.y * k, b.x + w / 2, b.y + h / 2]);
    markAt[n] = { x: b.x + w / 2, y: b.y + h / 2, from: far ? { x: c.x * k, y: c.y * k } : null };
  });
  /** 區間上的標籤：兩側選空的那一側 */
  const beside = (at: number, w: number, h: number, clear: number, first: number) => {
    const p = spotAt(geo, at);
    let b = null as Box | null;
    for (const tidy of [true, false]) for (const extra of [0, 12, 26]) for (const shift of [0, w * 0.6, -w * 0.6]) for (const side of [first, -first]) { if (b) break; const t = push(p, side, w, h, clear, extra, [0, 0], shift); if (free(t) && (!tidy || clean(t)) && close(p, t, clear + extra + Math.abs(shift))) b = t; }
    b ??= push(p, first, w, h, clear, 0, [0, 0]);
    taken.push(b);
    return { x: b.x + w / 2, y: b.y + h / 2 };
  };
  let clashAt: { x: number; y: number }[] = [], peakAt: { x: number; y: number } | null = null;
  const placeTags = () => {
    clashAt = clashes.map((c) => beside(c.at, c.w, 18, Math.max(room(-1, 1), c.r + 3), -1));
    peakAt = peak && beside(peak.at, peak.w, 20, room(-1, 1), peak.side);
  };
  if (near) { ownLabels(); placeMarks(); placeTags(); } else { placeMarks(); placeTags(); ownLabels(); }

  // 其他路線：縮小時只寫轉乘站與端點，放大後補上其餘的
  const rest = lines.filter((o) => o !== id).concat(id).flatMap((o) => NETWORK[o].names.flatMap((name, i) => {
    if (o === id && i < count) return [];
    const main = !!jointAt(o, i)?.ids.some(([q]) => q !== o && lines.includes(q)), end = tagsOf(o).some((t) => t.i === i);
    return near || main || end ? [{ o, i, name, rank: main ? 0 : end ? 1 : 2 }] : [];
  })).sort((a, b) => a.rank - b.rank);
  for (const { o, i, name, rank } of rest) {
    if (names.has(name)) continue;
    const s = NETWORK[o].stations[i], [dx, dy] = vec(o, i), w = widthOf(name, 12), h = 15, x = s.x * k, y = s.y * k, off = rank ? 7 : 10;
    const b = { x: x + dx * ((dy ? off * 0.7 : off) + w / 2) - w / 2, y: y + dy * ((dx ? off * 0.7 : off) + h / 2) - h / 2, w, h };
    if (!near && (b.x < area.x * k - 12 || b.x + w > area.r * k + 12)) continue; // 看整張時會超出畫面
    if (free(b) && segs.every((g) => gapOf(b, g) >= room(-1, 1) - 4)) write(o + i, name, b, false, false);
  }
  return { labels, markAt, clashAt, peakAt };
}

// ───── 列車 ─────

/** 和平行路線的列車相同，只是沿著路線轉向。字不跟著轉 */
function drawCar(g: CanvasRenderingContext2D, p: Pose, at: { x: number; y: number; angle: number }, k: number, long: boolean, full: boolean) {
  const half = halfOf(p, long);
  g.save(); g.translate(at.x, at.y); g.globalAlpha = p.alpha;
  g.save(); g.rotate(at.angle); g.scale(k, k);
  g.beginPath(); g.roundRect(-half, -5.5, half * 2, 11, 3.5); g.fillStyle = '#fff'; g.fill();
  g.lineWidth = full ? 2.5 : 3; g.strokeStyle = p.color; g.stroke();
  if (full) {
    g.fillStyle = '#111'; g.fillRect(-half + 2.5, -3, (half * 2 - 5) * p.full, 6);
    const turn = p.spin * Math.PI * (p.lane > 0.3 ? -1 : 1), a = p.dir > 0 ? -turn : Math.PI + turn;
    g.translate(Math.cos(a) * (half + 7.5), Math.sin(a) * 13.5); g.rotate(a);
    g.beginPath(); g.moveTo(4.5, 0); g.lineTo(-3, -4.8); g.lineTo(-3, 4.8); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#111'; g.fill();
  }
  g.restore();
  if (full && p.id === 'empty') {
    const side = p.lane <= 0.3 ? -1 : 1, d = 9 * k + 10;
    g.font = '600 12px "Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.fillStyle = '#5C5C5C';
    const x = -Math.sin(at.angle) * side * (d + 5 * Math.abs(Math.sin(at.angle))), y = Math.cos(at.angle) * side * d;
    g.strokeText('回送', x, y); g.fillText('回送', x, y);
  }
  g.restore();
}

// ───── 畫面 ─────

/** k：路網圖的 1 單位等於幾 px；x、y：畫面中央是路網圖的哪裡；fit：還沒動過，跟著視窗大小調整 */
interface View { k: number; x: number; y: number; fit: boolean }
const kept = new Map<LineId, View>(); // 切到別的畫面或別條線再回來，維持原本的縮放與位置
const EDGE = 70; // 【拖到邊緣時，路網外面最多露出幾 px】
/** 有畫東西的範圍，含路線代號牌 */
const boundsOf = (sys: SystemId) => { const p = (Object.keys(NETWORK) as LineId[]).filter((o) => systemOf(o) === sys).flatMap((o) => NETWORK[o].stations), edge = sys === 'hankyu' || sys === 'keikyu' ? 62 : 40; /* 阪急的路線標上下還有線名 */ return { x: Math.min(...p.map((s) => s.x)) - 40, y: Math.min(...p.map((s) => s.y)) - edge, r: Math.max(...p.map((s) => s.x)) + 40, b: Math.max(...p.map((s) => s.y)) + edge }; };
const BOUNDS = Object.fromEntries((['taipei', 'hankyu', 'taoyuan', 'keikyu', 'bart', 'london', 'osaka'] as SystemId[]).map((id) => [id, boundsOf(id)])) as Record<SystemId, ReturnType<typeof boundsOf>>;
export const fitOf = (b: { x: number; y: number; r: number; b: number }, W: number, H: number, pad: number) => Math.min((W - 2 * pad) / (b.r - b.x), (H - 2 * pad) / (b.b - b.y));
const wholeOf = (b: typeof BOUNDS.taipei, W: number, H: number): View => ({ k: fitOf(b, W, H, 14), x: (b.x + b.r) / 2, y: (b.y + b.b) / 2, fit: true });
/** 整張放得下就置中，放不下時不能拖到看不見 */
export function clampView(v: View, W: number, H: number, sys: SystemId = 'taipei'): View {
  const area = BOUNDS[sys], k = Math.min(MOST, Math.max(wholeOf(area, W, H).k, v.k));
  const axis = (c: number, a: number, z: number, size: number) => { const half = size / 2 / k, lo = a + half - EDGE / k, hi = z - half + EDGE / k; return lo > hi ? (a + z) / 2 : Math.min(hi, Math.max(lo, c)); };
  return { ...v, k, x: axis(v.x, area.x, area.r, W), y: axis(v.y, area.y, area.b, H) };
}

const activate = (fn: (el: Element) => void) => ({
  onClick: (e: { currentTarget: Element }) => fn(e.currentTarget),
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fn(e.currentTarget); } },
  role: 'button', tabIndex: 0,
});

/** 軌道檢視：兩股正線與各種設備。形狀與平行路線相同，沿著路線彎曲。c 是軌道圖的 1 px 等於路網圖的幾個單位 */
const Rails = memo(function Rails({ geo, plan, color, c, near, all, leaves, keep }: { /** 靠左行駛是 -1：橫渡線與方向箭頭上下相反 */ keep: 1 | -1; geo: Geo; plan: Plan; color: string; c: number; near: boolean; all: { run: number; a: number; z: number }[]; /** 各支線的終點 */ leaves: number[] }) {
  const { slowOnly } = useLine().line, hw = plan.hardware, d = TRACK.main * c, loop = TRACK.loop * c, up = TRACK.ramp * c, both = [-1, 1] as const;
  const line = (run: number, points: [number, number][]) => trace(geo.runs[run], points);
  const at = (i: number, o = 0, along = 0) => pointOf(geo.runs[geo.at[i].run], geo.at[i].s + along * c, o * c);
  const ends = [{ i: 0, m: -1 }, ...leaves.map((i) => ({ i, m: 1 }))], /** 相鄰的兩個區間都在同一段路線上，而且都有增建軌道 */ joined = (i: number, j: number) => hw.quad.includes(j) && geo.secs[i]?.run === geo.secs[j]?.run;
  return <>
    {/* 端點站後方的尾軌：掉頭，也停預備車 */}
    {ends.map(({ i, m }) => { const { run, s } = geo.at[i]; return <path key={i} d={line(run, [[s, -d], [s + m * 12 * c, 0], [s + m * 28 * c, 0]]) + line(run, [[s, d], [s + m * 12 * c, 0]])} stroke="#111" strokeWidth={3 * c} />; })}
    {all.map((r, j) => both.map((m) => <path key={`${j}${m}`} d={line(r.run, [[r.a, m * d], [r.z, m * d]])} stroke={color} strokeWidth={7 * c} />))}
    {/* 增建的軌道：相鄰兩段都有時，經過車站也不匯回正線 */}
    {hw.quad.filter((i) => geo.secs[i]).map((i) => both.map((m) => {
      const { run, a, z } = geo.secs[i], q = TRACK.quad * c, o = m * (d + loop), from: [number, number][] = joined(i, i - 1) ? [[a, o]] : [[a + q, m * d], [a + q + up, o]], to: [number, number][] = joined(i, i + 1) ? [[z, o]] : [[z - q - up, o], [z - q, m * d]];
      return <path key={`${i}${m}`} d={line(run, [...from, ...to])} stroke={color} strokeWidth={5 * c} />;
    }))}
    {/* 正線的固定行駛方向 */}
    {near && geo.at.map((p, i) => both.map((m) => { const q = posAt(geo, i, m * d, 2); return <path key={`${i}${m}`} d="M-1.500 -2.500L1.500 0L-1.500 2.500" transform={`translate(${N(q.x)},${N(q.y)}) rotate(${N((q.angle * 180) / Math.PI + (m * keep < 0 ? 180 : 0))}) scale(${N(c)})`} stroke="#fff" strokeWidth={1.6} />; }))}
    {geo.at.map(({ run, s }, i) => {
      const g = hw.points[i], q = geo.secs[i], half = (hw.long ? 16 : 11) * c, X = TRACK.cross * c, house = at(i, 37);
      // 車站剛好在轉角時，內側的待避線要拉長才看得出來
      const [e, f] = [-1, 1].map((v) => { const a = pointOf(geo.runs[run], s), b = pointOf(geo.runs[run], s + v); return [(b.x - a.x) * v, (b.y - a.y) * v]; }), turn = i && !leaves.includes(i) ? e[0] * f[1] - e[1] * f[0] : 0, bent = Math.abs(turn) / (1 + e[0] * f[0] + e[1] * f[1]);
      const reach = (m: number, half: number, o: number) => (turn * m > 0.1 ? Math.max(half, (o + 9) * bent) : half) * c;
      const mid = q && (q.a + q.z) / 2, a = q && q.a + TRACK.siding * c, z = q && q.z - TRACK.siding * c;
      return (
        <g key={i} stroke="#111">
          {hw.passing.includes(i) && both.map((m) => { const w = reach(m, TRACK.loopHalf, TRACK.main + TRACK.loop); return <path key={m} d={line(run, [[s - w, m * d], [s - w + up, m * (d + loop)], [s + w - up, m * (d + loop)], [s + w, m * d]])} strokeWidth={3.5 * c} />; })}
          {hw.depot.includes(i) && <>
            {/* 出入線同時接上下兩條正線，兩個方向的車都能進出 */}
            <path d={line(run, [[s + TRACK.depot.x * c, -d], [s + TRACK.depot.x * c, TRACK.depot.y * c], [s, TRACK.depot.y * c]])} strokeWidth={2.5 * c} />
            <g className="nv-depot" transform={`translate(${N(house.x)},${N(house.y)}) scale(${N(c)})`}><polygon points="-12,10 -12,-4 0,-10 12,-4 12,10" /><path d="M-7 1h14M-7 6h14" /></g>
          </>}
          <path d={line(run, [[s - half, 0], [s + half, 0]])} strokeWidth={10 * c} />
          {(hw.platform.includes(i) || (hw.quad.includes(i - 1) && hw.quad.includes(i) && !slowOnly?.some((l) => l.includes(i)))) && both.map((m) => { const w = reach(m, 13, TRACK.main + TRACK.loop - 4), o = m * (d + loop + 6 * c); return <path key={m} d={line(run, [[s - w, o], [s + w, o]])} strokeWidth={6 * c} />; })}
          {q && (g === '/' || g === 'x') && <path d={line(q.run, [[mid - X, keep * d], [mid + X, keep * -d]])} strokeWidth={3 * c} />}
          {q && (g === '\\' || g === 'x') && <path d={line(q.run, [[mid - X, keep * -d], [mid + X, keep * d]])} strokeWidth={3 * c} />}
          {q && g === 'siding' && <path d={line(q.run, [[a, -d], [a + up, 0], [z - up, 0], [z, -d]]) + line(q.run, [[a, d], [a + up, 0]]) + line(q.run, [[z - up, 0], [z, d]])} strokeWidth={3 * c} />}
        </g>
      );
    })}
  </>;
});

interface Props {
  mode: Mode; plan: Plan; dir: Dir; shown: { plan: Plan; result: Result } | null;
  /** 可用的寬與高（px），填滿整塊 */ width: number; room: number;
  tools: Set<Tool>; marks?: Marks;
  /** 其他可以玩的路線，點了就換過去 */ others: LineId[]; pale: LineId[]; locked: LineId[];
  /** 跨線橫渡線：可以蓋或已經蓋好才有 */ junction?: JunctionProp;
  onLine: (id: LineId) => void; /** 用滾輪縮放時，貼著車站的面板要收起來 */ onMove?: () => void; onPick: (p: Pick, el: Element, rect?: DOMRect) => void; onToggleStop: (service: number, i: number) => void; /** 換快車軌或慢車軌 */ onLane?: (service: number, stations: number[], fast: boolean) => void;
}

/** 路網圖：在整座城市的路網裡編輯目前的路線 */
export const NetView = memo(function NetView(props: Props) {
  const { mode, plan, dir, shown, width: W, room, tools, others, pale, locked, onLine, onMove, onPick, onToggleStop, onLane } = props;
  const def = useLine(), theme = useTheme(), id = def.id, sys = systemOf(id), size = SIZE[sys], keep = theme.keep === 'left' ? -1 : 1, boxed = theme.stops === 'frame', n = def.line.stations.length, stations = def.line.stations, H = Math.max(260, room), color = LINE_INFO[id].color;
  const geo = useMemo(() => geoOf(NETWORK[id], n), [id, n]), short = useMemo(() => Math.min(...geo.secs.map((c) => c.z - c.a)), [geo]);
  const leaves = useMemo(() => leavesOf(def.line), [def]);
  const whole = (w: number, h: number) => wholeOf(BOUNDS[sys], w, h);
  const { junction } = props, cross = useMemo(() => junction && linkInfo(junction), [junction]), thru = junction?.through ?? null;
  /** 跨線之後的那條線：路線形狀、兩條線各往哪一側彎，以及直通車的班次與車上人數 */
  const over = useMemo(() => {
    if (!cross) return null;
    const far = geoOf(NETWORK[cross.id], LINES[cross.id]!.line.stations.length), a = geo.at[cross.at], b = far.at[cross.far], away = (g: Geo, p: Spot) => { const q = pointOf(g.runs[p.run], p.s), z = pointOf(g.runs[p.run], p.s + 1); return { x: z.x - q.x, y: z.y - q.y }; }, u = away(geo, a), v = away(far, b), wide = Math.hypot(u.x + v.x, u.y + v.y) || 1;
    const { twin } = junction!, k = twin?.plan.services.findIndex((s) => s.id === THRU) ?? -1, cars = !twin || k < 0 ? [] : twin.result.trains.flatMap((t, n) => {
      if (t.service !== k) return [];
      let load = 0;
      return [{ t, load: t.run.map((x) => { load = Math.max(0, load - (twin.result.riders[n].off[x.i] ?? 0)) + (twin.result.riders[n].on[x.i] ?? 0); return Math.min(1, load / (CROWD.limit * twin.result.capacity)); }) }];
    });
    return { far, a, b, own: -u.y * v.x + u.x * v.y > 0 ? 1 : -1, side: -v.y * u.x + v.x * u.y > 0 ? 1 : -1, /** 兩條線的夾角朝哪裡 */ out: { x: (u.x + v.x) / wide, y: (u.y + v.y) / wide }, cars };
  }, [cross, junction?.twin, geo]); // eslint-disable-line react-hooks/exhaustive-deps
  const marks = useMemo(() => props.marks?.filter((m) => mode !== 'system' || m.site) ?? [], [props.marks, mode]);

  // 縮放改變時重畫；只是拖動就直接移動整張圖
  const view = useRef<View>(null!), box = useRef<HTMLDivElement>(null), map = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  /** 剛好放下整條線 */
  const ownView = (): View => {
    const p = geo.runs.flat(), x = p.map((v) => v.x), y = p.map((v) => v.y), b = { x: Math.min(...x), y: Math.min(...y), r: Math.max(...x), b: Math.max(...y) };
    // 手機上，縮放鈕佔掉下面一排
    const bar = W < 560 ? 52 : 0, k = Math.max(whole(W, H).k, Math.min(MOST, fitOf(b, W, H - bar, 48)));
    return { k, x: (b.x + b.r) / 2, y: (b.y + b.b) / 2 + bar / 2 / k, fit: false };
  };
  // 排班次和蓋軌道要點車站，所以一開始就靠近這條線
  view.current ??= clampView(kept.get(id) ?? (mode === 'route' ? whole(W, H) : ownView()), W, H, sys);
  const [zoomed, setZoomed] = useState(view.current), { k } = zoomed, near = k * short >= NEAR, /** 地圖現在實際畫在哪裡，列車照這個畫 */ drawn = useRef(view.current), paint = useRef(() => {});
  const place = useCallback((v: View) => {
    drawn.current = v;
    map.current!.style.transform = `translate(${Math.round(W / 2 - v.x * v.k)}px,${Math.round(H / 2 - v.y * v.k)}px)`;
    paint.current();
  }, [W, H]);
  const frame = useRef(0), slide = useRef(0);
  const go = useRef((_: View) => {});
  go.current = (v) => {
    view.current = clampView(v, W, H, sys); kept.set(id, view.current);
    if (!frame.current) frame.current = requestAnimationFrame(() => { frame.current = 0; if (view.current.k === drawn.current.k) place(view.current); else setZoomed(view.current); });
  };
  useLayoutEffect(() => place(zoomed), [zoomed]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { const v = clampView(view.current.fit ? whole(W, H) : view.current, W, H, sys); view.current = v; if (v.k !== k) setZoomed(v); else place(v); }, [W, H]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { cancelAnimationFrame(frame.current); cancelAnimationFrame(slide.current); frame.current = 0; }, []);
  /** 放大 f 倍，畫面上 (px,py) 那一點不動 */
  const zoomAt = (f: number, px = W / 2, py = H / 2, from = view.current): View => {
    const next = Math.min(MOST, Math.max(whole(W, H).k, from.k * f)), dx = px - W / 2, dy = py - H / 2;
    return { k: next, x: from.x + dx / from.k - dx / next, y: from.y + dy / from.k - dy / next, fit: false };
  };
  /** 漸漸移到新的位置；縮放按等比例變化，看起來才均勻 */
  const glide = (to: View) => {
    cancelAnimationFrame(slide.current);
    const a = view.current, z = clampView(to, W, H, sys), t0 = performance.now();
    if (calm) { go.current(z); return; }
    const step = (now: number) => {
      const q = Math.min(1, Math.max(0, (now - t0) / 280)), f = 1 - (1 - q) ** 3, next = a.k * (z.k / a.k) ** f, r = Math.abs(z.k - a.k) < 1e-6 ? f : (1 / a.k - 1 / next) / (1 / a.k - 1 / z.k);
      go.current(q < 1 ? { k: next, x: a.x + (z.x - a.x) * r, y: a.y + (z.y - a.y) * r, fit: false } : z);
      if (q < 1) slide.current = requestAnimationFrame(step);
    };
    slide.current = requestAnimationFrame(step);
  };

  useEffect(() => { if (mode !== 'route' && view.current.fit) glide(ownView()); }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // 滾輪與手勢要擋下瀏覽器本身的縮放，所以不能用 React 的事件
  const zoomNow = useRef(zoomAt), moved = useRef(onMove);
  moved.current = onMove;
  zoomNow.current = zoomAt;
  const dragged = useRef(false), /** 最近一次按下的位置；用鍵盤時是 null */ press = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const el = box.current!, at = new Map<number, { x: number; y: number }>();
    const local = (e: { clientX: number; clientY: number }) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); cancelAnimationFrame(slide.current); moved.current?.();
      const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 300 : 1), p = local(e);
      go.current(zoomNow.current(Math.exp(-Math.max(-120, Math.min(120, d)) * (e.ctrlKey ? 0.01 : 0.002)), p.x, p.y));
    };
    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest('.nv-bar')) return;
      if (!at.size) dragged.current = false;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      cancelAnimationFrame(slide.current);
      at.set(e.pointerId, local(e)); press.current = local(e);
      let start = at.get(e.pointerId)!;
      const move = (v: PointerEvent) => {
        if (v.pointerId !== e.pointerId) return;
        if (v.pointerType === 'mouse' && !v.buttons) return stop(v);
        const p = local(v), old = at.get(e.pointerId)!, c = view.current;
        if (!dragged.current) { if (Math.hypot(p.x - start.x, p.y - start.y) < (v.pointerType === 'mouse' ? 5 : 9)) return; dragged.current = true; el.classList.add('dragging'); }
        at.set(e.pointerId, p);
        const other = [...at].find(([i]) => i !== e.pointerId)?.[1];
        if (!other) { const o = start ?? old; start = null!; go.current({ ...c, x: c.x - (p.x - o.x) / c.k, y: c.y - (p.y - o.y) / c.k, fit: false }); return; }
        // 兩指：以兩指中點為準縮放，中點移動時地圖跟著移動
        start = null!;
        const was = { x: (old.x + other.x) / 2, y: (old.y + other.y) / 2 }, now = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 };
        const z = zoomNow.current(Math.hypot(p.x - other.x, p.y - other.y) / Math.max(1, Math.hypot(old.x - other.x, old.y - other.y)), was.x, was.y);
        go.current({ ...z, x: z.x - (now.x - was.x) / z.k, y: z.y - (now.y - was.y) / z.k });
      };
      const stop = (v: PointerEvent) => {
        if (v.pointerId !== e.pointerId) return;
        at.delete(e.pointerId);
        if (!at.size) { el.classList.remove('dragging'); setTimeout(() => { if (!at.size) dragged.current = false; }); }
        removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop);
      };
      addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
    };
    // 用 Tab 移到畫面外的車站時，瀏覽器會捲動外框；改成移動地圖
    const scroll = () => { const { scrollLeft: x, scrollTop: y } = el; if (!x && !y) return; el.scrollLeft = el.scrollTop = 0; const c = view.current; go.current({ ...c, x: c.x + x / c.k, y: c.y + y / c.k, fit: false }); };
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', down); el.addEventListener('scroll', scroll);
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); el.removeEventListener('scroll', scroll); };
  }, []);

  // 尺寸都換算成路網圖的單位：c 是軌道圖的 1 px，pitch 是色帶的間距
  const u = symbolOf(k), c = u / k, bands = bandOrder(plan), pitch = pitchOf(k, bands.length) / k, thick = Math.min(12, Math.max(6, 11 * k)) / k, strip = Math.min(9, Math.max(4, 7 * k)) / k;
  const beside = thick / 2 + strip / 2 + 1.5 / k, hw = plan.hardware;

  // 這個方向各區間最擠的車種
  const crowd = useMemo(() => {
    const rows = shown && (dir === def.line.peakDir ? shown.result.up : shown.result.down).crowd;
    return geo.secs.map((_, i) => rows ? rows.reduce<{ v: number; service: number } | null>((m, r, service) => ((r[i] ?? null) !== null && (!m || r[i]! > m.v) ? { v: r[i]!, service } : m), null) : null);
  }, [shown, dir, geo, def]);
  const peak = mode === 'route' ? crowd.reduce<number>((m, x, i) => (x && (m < 0 || x.v > crowd[m]!.v) ? i : m), -1) : -1;

  // 撞線的位置，兩個方向一起標；畫面上擠在一起的併成一個標籤
  const clashes = useMemo(() => {
    const hits = new Map<number, number>();
    for (const x of shown?.result.conflicts ?? []) { const at = midOf(def.line, x.at, x.to); hits.set(at, (hits.get(at) ?? 0) + 1); }
    const all = [...hits].sort((a, b) => a[0] - b[0]).map(([at, count]) => ({ at, count, ...posAt(geo, at) })), tags: { at: number; count: number; x: number; y: number }[] = [];
    for (const h of all) { const t = tags.find((t) => Math.hypot(t.x - h.x, t.y - h.y) * k < 60); if (t) t.count += h.count; else tags.push({ ...h }); }
    return { all, tags };
  }, [shown, geo, k]);

  const ring = near ? Math.max(14, 22 * u) : 10, step = Math.round(Math.log(0.95 / k) / Math.log(1.1)), tagScale = 1.1 ** step; // 代號牌維持差不多大；分級調整，路網才不必每格重畫
  const /** 手機縮小時，跨線的牌子只寫代號 */ brief = !near && W < 560;
  const key = [others, pale, locked].map((l) => l.join()).join('|');
  const lines = useMemo(() => [...others.filter((o) => o !== id), id], [key, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = useMemo(() => {
    const quad = (i: number) => hw.quad.includes(i - 1) || hw.quad.includes(i), more = (i: number) => hw.platform.includes(i) || (hw.quad.includes(i - 1) && hw.quad.includes(i));
    const space = (i: number, side: number) => mode === 'route' ? (beside + strip / 2) * k + 5 : mode === 'system' ? (bands.length * pitch * k) / 2 + 6
      : u * (i < 0 ? TRACK.main + 5 : hw.depot.includes(i) && side > 0 ? 50 : more(i) ? TRACK.main + TRACK.loop + 11 : hw.passing.includes(i) || quad(i) ? TRACK.main + TRACK.loop + 4 : TRACK.main + 5) + 5;
    return arrange({
      id, geo, k, near, tagScale, room: space, lines: lines.concat(locked),
      things: [...(mode === 'hard' ? hw.depot.map((i) => ({ ...posAt(geo, i, 37 * c), r: 13 * c })) : []), ...(over ? [{ ...pointOf(geo.runs[over.a.run], over.a.s + 9, over.own * 9), r: 9 }] : [])],
      marks: [...marks.map((m) => ({ i: m.i, ...(m.site ? { w: 48, h: 24 } : m.stars ? { w: 84, h: 30 } : { w: 36, h: 36 }) })), ...(cross ? [{ i: cross.at, w: !cross.built ? 36 : brief ? 32 : cross.w + 2, h: cross.built ? 28 : 36, off: over!.far.runs.flatMap((l) => l.slice(1).map((q, i): Seg => [l[i].x * k, l[i].y * k, q.x * k, q.y * k])) }] : [])],
      clashes: clashes.tags.map((t) => ({ at: t.at, r: ring, w: 36 + 8 * `${t.count}`.length })), peak: peak < 0 ? null : { at: peak + 0.5, w: 46, side: dir },
    });
  }, [id, geo, k, near, tagScale, lines, key, marks, clashes, peak, dir, mode, bands.length, hw, cross, over, brief]); // eslint-disable-line react-hooks/exhaustive-deps

  // 列車畫在另一層，每格直接重畫，不經過 React
  useEffect(() => {
    const e = canvas.current!, g = e.getContext('2d')!, r = devicePixelRatio || 1;
    e.width = Math.round(W * r); e.height = Math.round(H * r);
    paint.current = () => {
      const scene = current(), { stage, left } = handOver(scene, cross?.at), { k: z, x: cx, y: cy } = drawn.current, big = z * short >= NEAR, unit = symbolOf(z) / z, gap = pitchOf(z, bands.length) / z;
      g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
      const ox = Math.round(W / 2 - cx * z), oy = Math.round(H / 2 - cy * z);
      const size = mode === 'hard' ? Math.max(0.5, symbolOf(z)) : mode === 'system' ? Math.max(0.42, (gap * z) / 19) : Math.min(1.15, Math.max(0.55, 0.85 * z));
      const put = (p: Pose, o: number) => {
        const at = posAt(geo, p.x, o, (12 * size) / z, p.dx * unit), x = at.x * z + ox, y = at.y * z + oy;
        if (x > -30 && x < W + 30 && y > -30 && y < H + 30) drawCar(g, p, { x, y, angle: at.angle }, size, hw.long, big);
      };
      // 直通車在另一條線上的那一段，照另一條線的班表行駛
      if (over) for (const { t, load } of over.cars) {
        if (mode !== 'hard' && t.dir === dir) continue;
        const p = trainPos(t, scene.time);
        if (p === null) continue;
        const at = posAt(over.far, p, mode === 'hard' ? (t.dir * keep * 6 * size) / z : 0, (12 * size) / z), x = at.x * z + ox, y = at.y * z + oy, i = Math.max(0, t.run.findLastIndex((r) => (t.dir > 0 ? r.i <= p : r.i >= p)));
        if (x > -30 && x < W + 30 && y > -30 && y < H + 30) drawCar(g, { id: THRU, dir: t.dir, x: p, dx: 0, lane: 0, spin: 0, alpha: 1, full: load[i], color: thru?.color ?? '#111' }, { x, y, angle: at.angle }, size * 0.9, hw.long, big);
      }
      if (mode === 'hard') {
        const long = (i: number) => { const s = geo.secs[Math.max(0, Math.min(geo.secs.length - 1, i))]; return (s.z - s.a) / unit; };
        for (const v of scene.cars) { const p = carPose(v, scene.time, long(Math.floor(carPos(v, scene.time))), keep); if (p.alpha > 0) put(p, p.lane * TRACK.main * unit); }
        for (const t of stage.turning) { const p = passOn(turnPose(t, scene.time, long(t.ride.turn?.kind === 'siding' ? t.ride.turn.section : 0), keep), cross?.at, 0, left); if (p.alpha > 0) put(p, p.lane * TRACK.main * unit); }
      } else for (const q of linePoses(stage, dir)) {
        const p = passOn(q, cross?.at, 0, left);
        const j = mode === 'system' ? bands.findIndex((b) => b.s.id === p.id) : 0;
        if (j >= 0) put(p, mode === 'system' ? bandAt(j, bands.length) * gap : 0);
      }
    };
    paint.current();
    return subscribe(() => paint.current());
  }, [W, H, mode, plan, dir, geo, short, cross, over]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 路線檢視可以點列車 */
  const trainAt = (p: { x: number; y: number }) => {
    if (mode !== 'route' || !near) return null;
    const v = drawn.current, found = daily.cars.filter((x) => x.ride.dir === dir).map((car) => { const q = posAt(geo, carPos(car, daily.time)), x = (q.x - v.x) * v.k + W / 2, y = (q.y - v.y) * v.k + H / 2; return { car, x, y, d: Math.hypot(x - p.x, y - p.y) }; }).sort((a, b) => a.d - b.d)[0];
    return found && found.d < 20 ? found : null;
  };
  const pickLine = (o: LineId, el: Element) => {
    if (o !== id) { onLine(o); return; }
    const p = press.current, r = box.current!.getBoundingClientRect(), t = p && trainAt(p);
    if (t) { onPick({ kind: 'train', car: t.car as Car }, el, new DOMRect(r.left + t.x - 18, r.top + t.y - 10, 36, 20)); return; }
    if (p) { if (!near) glide(zoomAt(FOCUS / short / view.current.k, p.x, p.y)); return; }
    const c0 = posAt(geo, peak < 0 ? (n - 1) / 2 : peak + 0.5); // 用鍵盤時沒有位置，移到最擠的地方
    glide({ k: Math.max(view.current.k, FOCUS / short), x: c0.x, y: c0.y, fit: false });
  };
  const pick = useRef(pickLine);
  pick.current = pickLine;
  const base = useMemo(() => <NetMap lines={lines} pale={pale} locked={locked} current={id} labels="none" tagScale={tagScale} onPick={(o, el) => pick.current(o, el)} />, [lines, key, id, tagScale]); // eslint-disable-line react-hooks/exhaustive-deps

  // ───── 目前路線的內容 ─────
  const R = geo.runs, all = useMemo(() => rangeOf(geo, 0, n - 1), [geo, n]);
  const more = useMemo(() => { const l = NETWORK[id]; return Array.from({ length: l.stations.length - n }, (_, j) => ({ d: 'M' + sectionPath(l, n - 1 + j).map((p) => p.join(' ')).join('L'), s: l.stations[n + j] })); }, [id, n]);
  /** 車站前後各 h 遠的一段，o 是離中線多遠 */
  const about = (i: number, h: number, o = 0) => { const p = geo.at[i]; return trace(R[p.run], [[p.s - h, o], [p.s + h, o]]); };
  /** 一站到前後兩站中間為止 */
  const cell = (i: number, o: number) => { const p = geo.at[i], q = geo.secs[i - 1], z = geo.secs[i], r = R[p.run], end = 14 / k; return trace(r, [[q?.run === p.run ? (q.a + q.z) / 2 : p.s - end, o], [z?.run === p.run && Math.abs(z.a - p.s) < 1e-6 ? (z.a + z.z) / 2 : p.s + end, o]]); };
  const spot = (i: number, o = 0) => pointOf(R[geo.at[i].run], geo.at[i].s, o);
  const works = tools.has('gear') || tools.has('works');

  /** 白底：別條線從下面穿過時，不會從縫裡露出來 */
  const under = (o: number, w: number) => all.map((r, j) => <path key={j} d={trace(R[r.run], [[r.a, o], [r.z, o]])} stroke="#fff" strokeWidth={w + 3 / k} />);
  /** 跨線的軌道：從這條線的 own 那一股彎到另一條線旁邊 */
  const weld = (own: number[], w: number) => {
    if (!over || !cross) return null;
    const reach = Math.min(30, 40 / k), o2 = (over.side * (Math.min(6.5, Math.max(2.6, 5 * k)) / 2 + (thru ? 3 : 0))) / k, w2 = Math.min(4.5, Math.max(2.6, 4 * k)) / k, end = junction!.through?.ends[1 - junction!.side], q = pointOf(over.far.runs[over.b.run], over.b.s + reach, o2), n2 = pointOf(over.far.runs[over.b.run], over.b.s, o2);
    const bends = own.map((o) => { const r = R[over.a.run], p = pointOf(r, over.a.s + reach, o), n1 = pointOf(r, over.a.s, o); return `M${N(p.x)} ${N(p.y)}Q${N((n1.x + n2.x) / 2 + over.out.x * 12 / k)} ${N((n1.y + n2.y) / 2 + over.out.y * 12 / k)} ${N(q.x)} ${N(q.y)}`; });
    const path = end === undefined ? [] : rangeOf(over.far, cross.far, end).map((r, i) => trace(over.far.runs[r.run], [[i ? r.a : r.a + reach, o2], [r.z, o2]]));
    return <g className="nv-link">
      {bends.map((d, i) => <path key={i} d={d} stroke="#fff" strokeWidth={w + 4 / k} />)}{path.map((d, i) => <path key={i} d={d} stroke="#fff" strokeWidth={w2 + 2.5 / k} />)}
      {path.map((d, i) => <path key={i} d={d} stroke={cross.color} strokeWidth={w2} />)}
      {bends.map((d, i) => <path key={i} d={d} stroke={cross.color} strokeWidth={cross.built ? w : w * 0.8} strokeDasharray={cross.built ? undefined : `${4 / k} ${3 / k}`} />)}
    </g>;
  };
  let body: ReactNode, hits: ReactNode = null;
  if (mode === 'route') {
    body = <>
      {under((dir * strip) / 2, thick + strip)}
      {weld([0], Math.min(5, Math.max(3, 4.5 * k)) / k)}
      {all.map((r, j) => <path key={j} d={trace(R[r.run], [[r.a, 0], [r.z, 0]])} stroke={color} strokeWidth={thick} strokeLinecap="round" />)}
      {crowd.map((x, i) => { if (!x) return null; const q = geo.secs[i], g = 0.8 / k; return <path key={i} className="nv-crowd" d={trace(R[q.run], [[q.a + g, dir * beside], [q.z - g, dir * beside]])} stroke={crowdShade(x.v).fill} strokeWidth={strip} />; })}
      {stations.map((_, i) => { const p = spot(i), big = !!jointAt(id, i)?.ids.some(([o]) => o !== id && lines.includes(o)); return <circle key={i} cx={p.x} cy={p.y} r={(near ? (big ? 6.5 : 4.5) : big ? 3.6 : 1.9) / k} fill="#fff" stroke={big ? '#111' : 'none'} strokeWidth={(near ? 2.5 : 1.8) / k} />; })}
      {/* 開場說明要照亮的車站，縮小時也找得到 */}
      {stations.map((_, i) => { const p = spot(i); return <circle key={`spot-${i}`} data-spot={i} cx={p.x} cy={p.y} r={14 / k} fill="none" pointerEvents="none" />; })}
    </>;
    if (near) hits = <>
      {stations.map((s, i) => { const p = spot(i); return <g key={i} className="st" aria-label={s.name} {...activate((el) => onPick({ kind: 'station', i }, el))}><title>{s.name}</title><circle className="nv-ring" cx={p.x} cy={p.y} r={Math.min(15, (short * k) / 2 - 1) / k} strokeWidth={2.5 / k} /></g>; })}
      {crowd.map((x, i) => { if (!x) return null; const q = geo.secs[i], e = Math.min(14 / k, (q.z - q.a) / 3), label = `最擠車種 ${stations[before(def.line, i + 1)].name}到${stations[i + 1].name} ${Math.round(x.v)}%`; return <path key={i} className="nv-hit" aria-label={label} d={trace(R[q.run], [[q.a + e, dir * beside], [q.z - e, dir * beside]])} strokeWidth={strip + 5 / k} {...activate((el) => onPick({ kind: 'section', i, service: x.service }, el))}><title>{`${Math.round(x.v)}%`}</title></path>; })}
    </>;
  } else if (mode === 'system') {
    const O = (j: number) => bandAt(j, bands.length) * pitch, q = (pitch * k) / 19;
    body = <>
      {under(0, bands.length * pitch)}
      {weld([Math.max(0, bands.findIndex((b) => b.s.id === THRU))].map(O), Math.min(5, Math.max(3, 4.5 * k)) / k)}
      {all.map((r, j) => <path key={j} d={trace(R[r.run], [[r.a, 0], [r.z, 0]])} stroke="#BBB" strokeWidth={1.5 / k} strokeLinecap="round" />)}
      {bands.map(({ s }, j) => rangeOf(geo, s.from, s.to, pathOf(def.line, s.from, s.to).slice(1).map((i) => geo.secs[i - 1])).map((r) => <path key={s.id + r.run} className="nv-band" d={trace(R[r.run], [[r.a, O(j)], [r.z, O(j)]])} stroke={s.color} strokeWidth={pitch * BAND} />))}
      {bands.map(({ s }, j) => s.pattern && rangeOf(geo, s.from, s.to, pathOf(def.line, s.from, s.to).slice(1).map((i) => geo.secs[i - 1])).map((r) => <path key={s.id + r.run} d={trace(R[r.run], [[r.a, O(j)], [r.z, O(j)]])} stroke="#fff" strokeWidth={pitch * (s.pattern === 'stripe' ? 0.16 : 0.24)} strokeLinecap="round" strokeDasharray={s.pattern === 'dot' ? `0.01 ${pitch * 0.7}` : undefined} />))}
      {near && stations.map((_, i) => {
        const on = bands.map((b, j) => (stopsAt(b.s, i, def.line) ? j : -1)).filter((j) => j >= 0), groups: number[][] = [];
        if (!on.length) return null;
        on.forEach((j) => { const l = groups.at(-1); if (l && l.at(-1) === j - 1) l.push(j); else groups.push([j]); });
        const end = on.some((j) => bands[j].s.from === i || bands[j].s.to === i), bar = (a: number, z: number) => { const p = spot(i, O(a)), w = spot(i, O(z)); return `M${N(p.x)} ${N(p.y)}L${N(w.x + 0.01)} ${N(w.y)}`; };
        // 蓋住色帶的白色站框：框到的車種就是有停
        if (boxed) return <g key={i} strokeLinecap="round">{groups.length > 1 && <path d={bar(on[0], on.at(-1)!)} stroke="#717071" strokeWidth={(3 * q) / k} />}{groups.map((g) => <g key={g[0]}><path d={bar(g[0], g.at(-1)!)} stroke="#717071" strokeWidth={(16 * q) / k} /><path d={bar(g[0], g.at(-1)!)} stroke="#fff" strokeWidth={(11.5 * q) / k} /></g>)}</g>;
        return (
          <g key={i} strokeLinecap="round">
            {groups.length > 1 && <path d={bar(on[0], on.at(-1)!)} stroke="#000" strokeWidth={(3 * q) / k} />}
            {groups.map((g) => g.length > 1 || (on.length === 1 && end)
              ? <g key={g[0]}><path d={bar(g[0], g.at(-1)!)} stroke="#fff" strokeWidth={(16 * q) / k} /><path d={bar(g[0], g.at(-1)!)} stroke="#000" strokeWidth={(12 * q) / k} /></g>
              : <circle key={g[0]} cx={spot(i, O(g[0])).x} cy={spot(i, O(g[0])).y} r={(5.5 * q) / k} fill="#fff" stroke="#000" strokeWidth={((groups.length > 1 ? 2.5 : 0) * q) / k} />)}
          </g>
        );
      })}
    </>;
    if (near && tools.has('stops')) hits = <>{bands.map(({ s, k: service }, j) => stations.map((st, i) => {
      if (!linked(def.line, i, s.to)) return null; // 另一條支線的站：要換支線，用下面的起訖站
      if (s.link && i <= s.from) return null; // 直通車在跨線站固定停車，也不開往另一頭
      const on = stopsAt(s, i, def.line), least = on && stations.filter((_, v) => stopsAt(s, v, def.line)).length <= 2, label = least ? `${s.name}至少要停兩站` : on ? `${s.name}取消停靠${st.name}` : `${s.name}停靠${st.name}`;
      return <path key={`${s.id}-${i}`} className="nv-hit" d={cell(i, O(j))} strokeWidth={pitch} aria-label={label} aria-pressed={on} {...activate(() => onToggleStop(service, i))}><title>{label}</title></path>;
    }))}
    {onLane && bands.flatMap(({ s, k: service }, j) => laneSpots(s, def.line, hw.platform).map((p) => {
      const c = geo.secs[p.b - 1], at = pointOf(R[c.run], (c.a + c.z) / 2, O(j)), label = laneLabel(s.name, p, def.line, hw.platform);
      return <g key={`${s.id}-lane${p.a}`} className={`lane ${p.fast ? 'fast' : ''}`} transform={`translate(${N(at.x)},${N(at.y)}) scale(${+(q / k).toFixed(5)})`} aria-label={label} aria-pressed={p.fast} {...activate(() => onLane(service, p.stations, !p.fast))}><title>{label}</title><rect className="hit" x={-9} y={-9} width={18} height={18} /><rect x={-7.5} y={-7.5} width={15} height={15} rx={2} /><text y={4.3} textAnchor="middle">{p.fast ? '快' : '慢'}</text></g>;
    }))}</>;
  } else body = <>{under(0, (2 * TRACK.main + 7) * c)}{weld([-TRACK.main * c, TRACK.main * c], Math.max(3 * c, 2 / k))}<Rails {...{ geo, plan, color, c, near, all, keep }} leaves={leaves} /></>;
  if (mode === 'hard' && near) hits = <>
    {stations.map((s, i) => <path key={i} className="nv-hit" data-hint={hw.passing[0] === i ? 'loop' : undefined} d={about(i, Math.min(14 * c, 0.26 * short))} strokeWidth={60 * c} aria-label={`${s.name}設備`} {...activate((el) => onPick({ kind: 'station', i }, el))}><title>{s.name}</title></path>)}
    {works && geo.secs.map((q, i) => { const e = Math.min(14 * c, 0.26 * short), a = stations[before(def.line, i + 1)].name, b = stations[i + 1].name; return <path key={i} className="nv-hit" data-hint={i === 16 ? 'section' : undefined} d={trace(R[q.run], [[q.a + e, 0], [q.z - e, 0]])} strokeWidth={52 * c} aria-label={`${a}到${b}設備`} {...activate((el) => onPick({ kind: 'gear', i }, el))}><title>{`${a} ─ ${b}`}</title></path>; })}
  </>;

  const pin = (p: { x: number; y: number }, px = false) => `translate(${N(p.x / (px ? k : 1))},${N(p.y / (px ? k : 1))}) scale(${+(1 / k).toFixed(5)})`;
  const least = whole(W, H).k, vars = { width: W, height: H, '--thin': Math.min(6.5, Math.max(2.6, 5 * k)) / k / 5, '--hit-w': `${26 / k}px`, '--joint': `${Math.min(8, Math.max(4, 7 * k)) / k}px`, '--ring': `${2 / k}px` } as CSSProperties;
  return (
    <div ref={box} className={`netview ${mode} ${near ? 'near' : 'far'}`} style={vars}
      onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.stopPropagation(); e.preventDefault(); } }} onKeyDownCapture={() => { press.current = null; }}
      onPointerMove={(e) => { if (e.pointerType !== 'mouse' || mode !== 'route' || e.buttons) return; const r = box.current!.getBoundingClientRect(); box.current!.classList.toggle('on-train', !!trainAt({ x: e.clientX - r.left, y: e.clientY - r.top })); }}>
      <div ref={map} className="nv-map" style={{ width: size.w * k }}>
        {base}
        <svg className="net nv-top" viewBox={`0 0 ${size.w} ${size.h}`} role="group" aria-label={`${def.line.name}的細節`}>
          {more.map((b, j) => <g key={j}><path d={b.d} stroke={color} strokeOpacity={0.4} strokeWidth={4 / k} /><circle cx={b.s.x} cy={b.s.y} r={2.6 / k} fill="#fff" stroke={color} strokeOpacity={0.6} strokeWidth={1.6 / k} /></g>)}
          {body}
          {clashes.all.map((h) => <g key={h.at} className="clash" transform={pin(h)}><circle r={ring} /></g>)}
          {hits}
          {look.labels.map((t) => <text key={t.key} className={`nv-name ${t.own ? 'own' : ''} ${t.main ? 'main' : ''}`} transform={pin(t, true)} style={{ fontSize: t.own ? (near ? FONT_NEAR : FONT) : 12 }}>{t.name}</text>)}
          {look.markAt.map((m, j) => m.from && <path key={j} d={`M${N(m.from.x / k)} ${N(m.from.y / k)}L${N(m.x / k)} ${N(m.y / k)}`} stroke="#111" strokeWidth={1.5 / k} />)}
          {peak >= 0 && look.peakAt && <g className="nv-peak" transform={pin(look.peakAt, true)}><rect x={-23} y={-10} width={46} height={20} /><text y={4.6} textAnchor="middle">{Math.round(crowd[peak]!.v)}%</text></g>}
          {clashes.tags.map((t, j) => { const w = 36 + 8 * `${t.count}`.length; return look.clashAt[j] && <g key={t.at} className="clash" transform={pin(look.clashAt[j], true)}><rect x={-w / 2} y={-9} width={w} height={18} rx={9} /><text y={4.3} textAnchor="middle">撞線 {t.count}</text></g>; })}
          {marks.map((m, j) => look.markAt[j] && <g key={m.i} data-hint={m.site ? (m.lit ? 'site' : undefined) : m.stars ? undefined : 'mark'} className={`mark ${m.site ? 'site' : m.stars ? 'done' : ''}`} data-pop transform={pin(look.markAt[j], true)} aria-label={`${stations[m.i].name}：${m.text}`} {...activate(m.onOpen)}><title>{m.text}</title>{m.site ? <><rect x={-23} y={-11} width={46} height={22} /><text y={4.5} textAnchor="middle">{m.text}</text></>
            : m.stars ? <><rect x={-41} y={-14} width={82} height={28} rx={14} /><g transform="translate(-26,0) scale(.82)"><EventIcon id={m.icon!} /></g>{[0, 1, 2].map((q) => <path key={q} className={`star ${q < m.stars! ? 'on' : ''}`} transform={`translate(${-13 + q * 16},-8)`} d={STAR} />)}</>
              : <><circle r={17} /><EventIcon id={m.icon!} /></>}</g>)}
          {cross && look.markAt[marks.length] && <LinkMark plain brief={brief} info={cross} at={pin(look.markAt[marks.length], true)} onOpen={junction!.onOpen} />}
        </svg>
      </div>
      <canvas ref={canvas} className="layer" style={{ width: W, height: H }} aria-hidden="true" />
      <div className="nv-bar">
        {!near && <span className="mute">點{def.line.name}放大，就能點車站</span>}
        <span className="zoom" role="group" aria-label="縮放路網圖" title="滾動滑鼠縮放，拖曳可以移動">
          <button className="txt" disabled={k <= least * 1.001} onClick={() => glide(whole(W, H))}>看整張</button>
          <button className="txt" onClick={() => glide(ownView())}>看這條線</button>
          <button className="txt" aria-label="縮小" disabled={k <= least * 1.001} onClick={() => glide(zoomAt(1 / 1.5))}>−</button>
          <button className="txt" aria-label="放大" disabled={k >= MOST} onClick={() => glide(zoomAt(1.5))}>＋</button>
        </span>
      </div>
    </div>
  );
});
