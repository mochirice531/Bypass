import type { Burst } from './Chrome.tsx';
import { Info } from './Info.tsx';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Dir, Line, Plan, Result, Train } from '../core/types.ts';
import { HOUR, paramsOf } from '../core/params.ts';
import { carPos, CROWD, type Car, type Turning } from '../core/live.ts';
import type { Stage } from '../core/scene.ts';
import type { SurgeEvent } from '../data/events.ts';
import { EventIcon, STAR } from './icons.tsx';
import { useLine } from './line.ts';
import { trackDrag } from './drag.ts';
import { CANVAS_FONT } from './text.ts';
import { Beside } from './Beside.tsx';
import type { LineId } from '../data/line.ts';
import { EXTRA_COLOR, places } from '../core/surge.ts';
import { sectionOf } from '../core/turns.ts';
import type { SurgeScene } from '../core/scene.ts';
import { linePoses, TRACK, trackPoses, type Pose, halfOf } from '../core/pose.ts';
import type { Tool } from '../core/unlock.ts';
import { shortDwells } from '../core/goals.ts';
import { laneParts } from '../core/edit.ts';
import { above, hops, isEnd, isLeaf, linked, onRoute, parentOf, stopsAt, within } from '../core/route.ts';
import { drawn, lengthOf, NARROW, piecesOf, rowsOf, smooth, spread, walk, type Piece, type Spot } from './shape.ts';
import type { Theme } from '../theme.ts';
import { LINE_INFO } from './NetMap.tsx';
import { thinOf } from '../core/mono.ts';
import { LINES } from '../data/lines/index.ts';
import { THRU } from '../core/through.ts';
import type { JunctionProp } from './junctionProp.ts';
import { current, jumps, live as daily, subscribe } from './clock.ts';

export type Mode = 'route' | 'system' | 'hard';
export type Pick = { kind: 'station'; i: number } | { kind: 'gear'; i: number } | { kind: 'section'; i: number; service: number } | { kind: 'dwell'; i: number; service: number } | { kind: 'train'; car: Car };
export type Strip = 'crowd' | 'dwell';

interface Props {
  line: Line; theme: Theme; flow: { inn: number[]; out: number[] } | null; mode: Mode; plan: Plan; dir: Dir; width: number; /** 留給路線圖的高度，用來決定放大或收緊 */ room: number; showCrowd: boolean;
  shown: { plan: Plan; result: Result } | null; tools: Set<Tool>;
  /** 疏運進行中：顯示各月台的即時人數，兩個方向合計 */
  surge?: SurgeEvent;
  /** 臨時班表：起訖站固定，只能點中間的站 */
  inner?: boolean;
  /** 沉浸畫面：站名旁列出可轉乘的路線，不顯示說明文字 */
  airy?: boolean;
  /** 可以接的疏運標記 */
  marks?: { i: number; text: string; /** 任務的圖示 */ icon?: string; /** 已完成時的星數 */ stars?: number; /** 待避線的候選站 */ site?: boolean; /** 提示要照亮的那一個候選站 */ lit?: boolean; onOpen: (el: Element) => void }[];
  /** 這一級卡在哪一段：標在路線上，點了直接去改 */ jam?: { i: number; text: string; label: string; onOpen: () => void } | null;
  /** 這一級的混雜率上限：超過的格子畫黃線 */ cap?: number;
  /** 剛解開的地方，閃一次光圈 */ burst?: Burst | null;
  /** 平行排列：上下相鄰的路線 */
  up?: LineId; down?: LineId; onLine?: (id: LineId) => void;
  /** 跨線橫渡線：可以蓋或已經蓋好才有 */ junction?: JunctionProp;
  /** 共用軌道的線，正在看開往哪一站的那一條；其他的車變淡，照樣行駛 */ focus?: number | null;
  /** 還沒接進來的支線：從這一站開始只畫出淡淡的樣子，並寫明什麼時候接上 */ soon?: { from: number; text: string };
  onPick: (p: Pick, el: Element, rect?: DOMRect) => void; onToggleStop: (service: number, i: number) => void; /** 換快車軌或慢車軌 */ onLane?: (service: number, stations: number[], fast: boolean) => void; strip: Strip; onStrip: (s: Strip) => void; onFillDwell: () => void;
  /** 直排時，把下方的班表放大或縮回去的按鈕：上面的字與按下去做什麼 */ below?: { text: string; open: boolean; flip: () => void };
}

/** 各支線的第一站。路線圖的排法在 shape.ts */
export const branchStarts = (line: Line) => (line.parent ? line.stations.map((_, i) => i).filter((i) => i > 0 && parentOf(line, i) !== i - 1) : []);
/** 撞線或標籤在兩點中間；兩點分屬主線與支線時，算支線的那個區間 */
export const midOf = (line: Line, a: number, b: number) => { const hi = Math.max(a, b), lo = Math.min(a, b), k = Math.ceil(hi) - 1; return (line.parent && lo < k ? (parentOf(line, k + 1) === k ? lo : k) + hi : a + b) / 2; };

const RIGHT = 74, STEP = [42, 48]; // 【兩站最小距離】電腦、平板
const START = 40, TAGS = 80; // 【第一站離左緣】平常、左邊要寫車種名稱時
const DOWN = { route: 52, system: 50, hard: 54 }; // 【直排時兩站的距離】
const HEAD = 34; // 【直排時，每條支線前面空多少】
const ROOM = 34; // 【直排時，跨線橫渡線的車站前面多空多少】
const ZOOM = 1.6; // 【大螢幕最多放大幾倍】
const MANY = 24; // 【超過幾站，運行系統才能縮放】
const SPREAD = 110; // 【縮放時，兩站最多拉開幾 px】
let kept = 1, keptLeft = 0; // 切到別的畫面再回來，維持原本的縮放與位置
const BIG = 1.25; // 【路線檢視的列車放大倍率】
const ROUTE = { w: 7, gap: 8 }; // 【並排的路線】每條多粗、隔多遠
/** 【沒在看的線變多淡】色帶、列車、站名 */
export const PALE = { band: 0.2, train: 0.28, name: 0.35 };
/** 好幾條線共用的軌道：不用任何一條線的顏色 */
export const SHARED = '#6B7B8C';
const AIRY = 2; // 【路線檢視的圓點，一個代表幾倍的人】點少一點，才不會黑成一片
/** 站名後的色點順序：全程車在前，再來是快車、區間車 */
const dotOrder = (plan: Plan, line: Line) => plan.services.map((s, k) => ({ s, k })).sort((a, b) => hops(line, b.s.from, b.s.to) - hops(line, a.s.from, a.s.to) || a.s.skip.length - b.s.skip.length);
/** 色帶順序就是 plan.services 的順序，由玩家決定 */
export const bandOrder = (plan: Plan) => plan.services.map((s, k) => ({ s, k }));

/** 用滑鼠點或用鍵盤按都有反應的圖形。alone：按鍵不再往外傳 */
export const activate = (fn: (el: Element) => void, alone = false) => ({
  onClick: (e: { currentTarget: Element }) => fn(e.currentTarget),
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (alone) e.stopPropagation(); fn(e.currentTarget); } },
  role: 'button', tabIndex: 0,
});

/** 列車在 t 秒時的位置：回傳站索引（可為小數） */
export function trainPos(tr: Train, t: number): number | null {
  const a = tr.run[0].dep, z = tr.run.at(-1)!.arr;
  const u = t + Math.ceil((a - t) / HOUR) * HOUR;
  if (u > z) return null;
  for (let k = 0; k < tr.run.length - 1; k++) {
    const p = tr.run[k], q = tr.run[k + 1];
    if (u <= p.dep) return p.i;
    if (u < q.arr) { const f = (u - p.dep) / (q.arr - p.dep), hi = Math.max(p.i, q.i); return hi - Math.min(p.i, q.i) > 1 ? hi - (q.i === hi ? 1 - f : f) : p.i + f * (q.i - p.i); } // 進出支線時站號不連續
  }
  return tr.run.at(-1)!.i;
}

export function crowdShade(v: number) {
  const f = Math.min(1, Math.max(0.03, (v - 40) / 150)), g = Math.round(246 - f * 226);
  return { fill: `rgb(${g},${g},${g})`, text: g < 130 ? '#fff' : '#111' };
}

/** 車種的色點；同色的車種用花紋分辨 */
const Dot = ({ s, x, y, faint }: { s: Plan['services'][number]; x: number; y: number; /** 沒在看的車種 */ faint?: boolean }) => <g opacity={faint ? PALE.train : undefined}><circle cx={x} cy={y} r={5} fill={s.color} />{s.pattern === 'stripe' ? <path d={`M${x - 5} ${y}h10`} stroke="#fff" strokeWidth={2.4} /> : s.pattern === 'dot' && <circle cx={x} cy={y} r={2} fill="#fff" />}</g>;

/** 跨線橫渡線的圖示：從一條線的車站接到另一條線的車站 */
export const JunctionIcon = () => <g className="event-icon"><path d="M-6 6H-3.500L3.500 -6H6" /><circle className="solid" cx={-8} cy={6} r={3} /><circle className="solid" cx={8} cy={-6} r={3} /></g>;
/** 跨線橫渡線接到哪條線、往哪裡 */
export function linkInfo({ j, side, state, through }: JunctionProp) {
  const id = j.lines[1 - side], { line } = LINES[id]!, way = `往${line.stations[through?.ends[1 - side] ?? line.stations.length - 1].name}`;
  return { id, at: j.at[side], far: j.at[1 - side], built: state === 'built', color: through ? through.color : state === 'built' ? '#111' : '#6B675F', way, w: 40 + 13 * [...way].length,
    label: state === 'open' ? `${j.name}：可以蓋跨線橫渡線，接到${line.name}，${way}` : `${j.name}：跨線橫渡線，接到${line.name}，${way}${through ? '' : '，直通車停開'}` };
}
/** 跨線橫渡線的標記。可以蓋的時候是黃色圓鈕，蓋好後是另一條線的代號牌與方向。原點是圓鈕或牌子的中心 */
export function LinkMark({ info, onOpen, at, plain, brief }: { info: ReturnType<typeof linkInfo>; onOpen: (el: Element) => void; at: string; /** 只要圓鈕，不寫方向 */ plain?: boolean; /** 牌子只寫代號 */ brief?: boolean }) {
  const { id, code, color, ink } = { id: info.id, ...LINE_INFO[info.id] }, w = brief ? 30 : info.w, x = info.built ? -w / 2 : 21;
  return <g data-hint="junction" className={info.built ? 'st jlink' : 'mark jlink'} data-pop transform={at} aria-label={info.label} {...activate(onOpen)}><title>{info.label}</title>
    {(info.built || !plain) && <g data-line={id}><rect x={x} y={-13} width={w} height={26} rx={5} fill="#fff" stroke={info.built ? info.color : 'none'} strokeWidth={2} /><rect x={x + 5} y={-8.5} width={20} height={17} rx={3} fill={color} /><text x={x + 15} y={4.3} textAnchor="middle" fontSize={12} fontWeight={800} fill={ink}>{code}</text>{!brief && <text x={x + 30} y={4.7} fontSize={13} fontWeight={700} fill="#111">{info.way}</text>}</g>}
    {!info.built && <><circle r={17} /><JunctionIcon /></>}
  </g>;
}
const LEAVE = 30; // 【直通車發車後幾秒內離開這條線】
/** 直通車開到跨線的站不掉頭：停車的時間到了就開進另一條線。left 是離開的程度；開走之後不再畫，也不接續本線的車 */
export function handOver(live: Stage, at: number | undefined): { stage: Stage; left: number } {
  if (at === undefined || !live.turning.some(isThru)) return { stage: live, left: 0 };
  let left = 0;
  const turning = live.turning.flatMap((t) => {
    if (!isThru(t)) return [t];
    const last = t.ride.run.at(-1)!, q = (live.time - t.at - last.dep + last.arr) / LEAVE;
    if (q >= 1) return [];
    left = Math.max(0, q);
    return [{ ...t, into: undefined }];
  });
  return { stage: { time: live.time, cars: live.cars, turning }, left };
}
const isThru = (t: Turning) => t.ride.service.id === THRU && t.ride.dir < 0;
/** 往左滑出 slide，並漸漸變淡 */
export function passOn(p: Pose, at: number | undefined, slide: number, left: number): Pose {
  if (p.id !== THRU || p.x !== at || p.dir > 0) return p;
  return { ...p, spin: 0, dx: -slide * left, lane: p.lane + (p.lane < 0 && slide ? 2 * left : 0), alpha: p.alpha * (1 - left) };
}

/** 月台人潮的高度 */
const PLATFORM = { low: 32, normal: 58 };

/** 車廂的外框，中心在原點 */
export function carBody(g: CanvasRenderingContext2D, p: Pose, half: number, edge = 2.5) {
  g.beginPath(); g.roundRect(-half, -5.5, half * 2, 11, 3.5); g.fillStyle = '#fff'; g.fill();
  g.lineWidth = edge; g.strokeStyle = p.color; g.stroke();
}
/** 車上的人數：越滿越長 */
export const carLoad = (g: CanvasRenderingContext2D, p: Pose, half: number) => { g.fillStyle = '#111'; g.fillRect(-half + 2.5, -3, (half * 2 - 5) * p.full, 6); };
/** 行車方向的箭頭。掉頭時繞半圈到車尾；停在下方軌道時從下面繞，避免壓在月台上 */
export function carArrow(g: CanvasRenderingContext2D, p: Pose, half: number) {
  const turn = p.spin * Math.PI * (p.lane > 0.3 ? -1 : 1), a = p.dir > 0 ? -turn : Math.PI + turn;
  g.translate(Math.cos(a) * (half + 7.5), Math.sin(a) * 13.5); g.rotate(a);
  g.beginPath(); g.moveTo(4.5, 0); g.lineTo(-3, -4.8); g.lineTo(-3, 4.8); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#111'; g.fill();
}
/** 沒有載客的車寫「回送」 */
export function carEmpty(g: CanvasRenderingContext2D, x: number, y: number) {
  g.font = `600 12px ${CANVAS_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.fillStyle = '#5C5C5C';
  g.strokeText('回送', x, y); g.fillText('回送', x, y);
}

/** 一班車：車廂、車上人數，以及浮在車頭外的行車方向箭頭 */
function drawCar(g: CanvasRenderingContext2D, p: Pose, x0: number, y0: number, long: boolean, arrow = true, k = 1, /** 往哪裡開；直排時往下 */ angle = 0) {
  g.save(); g.translate(x0, y0); g.rotate(angle); g.translate(p.dx, 0); g.scale(k, k);
  /** 文字不跟著車身轉 */
  const upright = (x: number, y: number, f: () => void) => { g.save(); g.translate(x, y); g.rotate(-angle); f(); g.restore(); };
  const half = halfOf(p, long);
  g.globalAlpha = p.alpha;
  carBody(g, p, half); carLoad(g, p, half);
  if (p.id === 'empty') upright(0, p.lane <= 0.3 ? -13 : 13, () => carEmpty(g, 0, 0));
  // 預備車的編號，和時間軸上的標記相同
  if (p.tag) {
    const up = p.lane <= 0.3 ? -1 : 1, ty = up * 14;
    g.beginPath(); g.arc(0, ty, 7.5, 0, 7); g.fillStyle = EXTRA_COLOR; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.stroke();
    g.font = `700 11px ${CANVAS_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; upright(0, ty, () => g.fillText(String(p.tag), 0, 0.5));
  }
  if (!arrow) { g.restore(); g.globalAlpha = 1; return; }
  carArrow(g, p, half);
  g.restore();
  g.globalAlpha = 1;
}

/** 畫列車與人潮需要的位置，全部是畫面上的座標 */
interface Geo {
  W: number; H: number; z: number; n: number; step: number; vert: boolean; /** 放大列車與人潮 */ big: boolean; long: boolean; keep: Dir; dir: Dir; /** 跨線的站 */ cross?: number; surge?: SurgeEvent; /** 軌道檢視 */ track: boolean;
  /** 沒在看的車種 */ pale: Set<string>;
  /** 第 i 站的人潮：左上角（直排）或上緣中央（橫排） */ dots: (i: number) => { x: number; y: number; cols: number; rows: number };
  /** 疏運時寫月台人數的地方 */ count: (i: number) => Spot;
  /** 列車在哪裡、朝哪個方向 */ place: (p: Pose) => { x: number; y: number; angle: number; alpha: number } | null;
  /** 離第 i 站沿著路線 along、離開路線 out 的位置 */ spot: (i: number, along: number, out: number) => Spot;
}
const PITCH = [6.2, 7], DOT = [2.6, 2.7]; // 【人潮圓點的間隔與半徑】一般、放大
const SPARE = 240; // 【直排時，畫布比看得到的範圍多畫幾 px】捲動時才不會露出空白

/** 列車與月台人潮單獨畫在一層，每格直接重畫，不經過 React。直排的路線圖很長，只畫看得到的那一段 */
function LiveLayer({ geo }: { geo: Geo }) {
  const ref = useRef<HTMLCanvasElement>(null), seen = useRef<{ wait: number[]; stuck: number[] }>({ wait: [], stuck: [] }), now = useRef(geo), again = useRef(() => {});
  now.current = geo;
  const { W, H, z, vert, dir } = geo;
  useEffect(() => { seen.current = { wait: [], stuck: [] }; }, [dir]);
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!, r = devicePixelRatio || 1, view = vert ? c.closest<HTMLElement>('main') : null, tall = view ? Math.min(H * z, view.clientHeight + 2 * SPARE) : H * z;
    c.width = Math.round(W * z * r); c.height = Math.round(tall * r); c.style.height = `${tall}px`; c.style.transform = '';
    let last = 0, jump = jumps(), off = 0;
    const font = (v: string) => { g.font = `${v} ${CANVAS_FONT}`; g.textBaseline = 'middle'; };
    const draw = () => {
      const { n, step, big, long, keep, cross, surge, track, pale, dots, count, place, spot } = now.current, live = current(), perDot = surge?.perDot ?? CROWD.perDot * (big ? AIRY : 1), t = performance.now(), k0 = 1 - Math.exp(-(t - last) / 110), pitch = PITCH[+big], dot = DOT[+big];
      last = t;
      if (view) {
        // 播放鏡頭會放大畫面，要換算回沒放大時的距離
        const box = c.parentElement!, b = box.getBoundingClientRect(), want = (view.getBoundingClientRect().top - b.top) / (b.height / box.offsetHeight || 1) - SPARE;
        if (Math.abs(want - off) > SPARE / 2 || want < off - SPARE / 4) { off = Math.round(Math.max(0, Math.min(H * z - tall, want))); c.style.transform = `translateY(${off}px)`; }
      }
      g.setTransform(r * z, 0, 0, r * z, 0, -off * r);
      g.clearRect(0, off / z, W, tall / z);
      const near = (y: number) => !view || (y > off / z - 40 && y < (off + tall) / z + 40);
      if (jump !== jumps()) { jump = jumps(); seen.current.wait.length = seen.current.stuck.length = 0; }
      const both = (f: (d: Dir) => number) => (surge ? f(1) + f(-1) : f(dir)), at = surge ? places(surge) : [];
      for (let i = 0; i < n; i++) {
        const s = seen.current, ease = (l: number[], v: number) => (l[i] = Math.abs(v - (l[i] ?? v)) < 1 ? v : (l[i] ?? v) + (v - (l[i] ?? v)) * k0), { x, y, cols, rows } = dots(i);
        const stuck = Math.ceil(ease(s.stuck, both((d) => live.stuck(d, i))) / perDot - 0.01), wait = Math.round(ease(s.wait, both((d) => live.waiting(d, i))) / perDot), all = Math.min(cols * rows, stuck + wait);
        if (!near(y)) continue;
        // 上不了車的人排在最前面，用黑點表示
        for (const [from, to, color] of [[0, Math.min(stuck, all), '#111'], [Math.min(stuck, all), all, '#B4ADA3']] as const) {
          if (from >= to) continue;
          g.fillStyle = color; g.beginPath();
          for (let k = from; k < to; k++) { const row = Math.floor(k / cols), inRow = Math.min(cols, all - row * cols), cx = x + ((k % cols) - (vert ? -0.5 : (inRow - 1) / 2)) * pitch, cy = y + row * pitch; g.moveTo(cx + dot, cy); g.arc(cx, cy, dot, 0, 7); }
          g.fill();
        }
      }
      // 散場站的月台人數，接近上限時反白
      if (surge && at.length) {
        // 數字的意思寫在旁邊，左邊放不下時寫右邊；直排時寫在上面，才不會壓到站名
        const [x0, y0] = count(Math.min(...at)), left = x0 > 130;
        font('600 12.5px'); g.textAlign = vert ? 'center' : left ? 'right' : 'left'; g.fillStyle = '#5C5C5C';
        if (vert) g.fillText('月台人數', x0, y0 - 17); else g.fillText('月台人數', left ? x0 - 34 : count(Math.max(...at))[0] + 34, y0 + 1);
      }
      if (surge) for (const i of at) {
        const v = Math.round(both((d) => live.stuck(d, i) + live.waiting(d, i)) / 10) * 10, text = v.toLocaleString('en-US'), [cx, cy] = count(i), close = v > surge.limit * 0.7;
        font(`700 ${v > surge.limit ? 15 : 12.5}px`); g.textAlign = 'center';
        const w = g.measureText(text).width + 10;
        if (close) { g.beginPath(); g.roundRect(cx - w / 2, cy - 9, w, 18, 5); g.fillStyle = v > surge.limit ? '#D00028' : '#111'; g.fill(); }
        g.fillStyle = close ? '#fff' : '#111'; g.fillText(text, cx, cy + 1);
      }
      const car = (p: Pose, arrow = true, k = 1) => { const q = place(p), a = q ? q.alpha * (pale.has(p.id) ? PALE.train : 1) : 0; if (q && a > 0 && near(q.y)) drawCar(g, a < 1 ? { ...p, alpha: p.alpha * a } : p, q.x, q.y, long, arrow, k, q.angle); };
      // 停放中的預備車：袋狀軌裡畫出列車，其他地方標數量
      if (track) for (const { yard, n: count, color, tag } of live.stored ?? []) {
        if (count <= 0) continue;
        if (yard.kind === 'siding') { car({ id: '', dir: 1, x: yard.at, dx: 0, lane: 0, spin: 0, alpha: 1, full: 0, color, tag }, false); continue; }
        const [cx, cy] = yard.kind === 'depot' ? spot(yard.at, 30, 39) : spot(yard.at, yard.at ? 25 : -25, 0);
        g.beginPath(); g.roundRect(cx - 11, cy - 9, 22, 18, 5); g.fillStyle = EXTRA_COLOR; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
        font('700 12.5px'); g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(String(count), cx, cy + 1);
      }
      // 故障的地方：打叉的那一股不能通行
      const cut = surge?.block;
      // 輪流走的區段：剩下的那一股畫成斜線
      const base = 'base' in live ? (live as SurgeScene).base : null, sect = base?.turns && cut ? sectionOf(base.line, base.plan, cut.i) : null, turning = sect && [sect.a!, sect.z!];
      if (cut && turning && track && live.time >= cut.from && live.time < cut.to) for (let i = turning[0]; i < turning[1]; i++) for (let n = 0; n < 6; n++) {
        const lane = -keep * cut.dir * TRACK.main, [ax, ay] = spot(i, ((n + 0.25) / 6) * step, lane - 5), [bx, by] = spot(i, ((n + 0.75) / 6) * step, lane + 5);
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineWidth = 3; g.strokeStyle = '#F9D616'; g.stroke();
      }
      if (cut && track && live.time >= cut.from && live.time < cut.to) {
        const [cx, cy] = spot(cut.i, cut.dir * step * 0.5, keep * cut.dir * TRACK.main);
        g.beginPath(); g.arc(cx, cy, 10, 0, 7); g.fillStyle = '#111'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
        g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 4, cy - 4); g.lineTo(cx + 4, cy + 4); g.moveTo(cx + 4, cy - 4); g.lineTo(cx - 4, cy + 4); g.stroke();
      }
      const { stage, left } = handOver(live, cross);
      for (const o of track ? trackPoses(stage, step, keep) : linePoses(stage, dir)) car(passOn(o, cross, step / 2, left), true, big ? BIG : 1);
    };
    draw(); again.current = draw;
    view?.addEventListener('scroll', draw, { passive: true });
    const quit = subscribe(draw);
    return () => { quit(); view?.removeEventListener('scroll', draw); };
  }, [W, H, z, vert, dir]);
  // 暫停時改了班表，列車的位置也要跟著換
  useLayoutEffect(() => again.current(), [geo]);
  return <canvas ref={ref} className="layer" style={{ width: W * z, height: H * z }} aria-hidden="true" />;
}

/** 路線圖上標「快」「慢」的地方：每一段中間的兩站之間 */
export const laneSpots = (s: Plan['services'][number], line: Line, platform: number[]) => laneParts(s, line, platform).map((p) => ({ ...p, a: p.stations[p.stations.length / 2 - 1], b: p.stations[p.stations.length / 2] }));
export const laneLabel = (name: string, p: { stations: number[]; fast: boolean }, line: Line, platform: number[]) => { const l = p.stations.filter((i) => p.fast || !platform.includes(i)).map((i) => line.stations[i].name).join('、'); return p.fast ? `${name}走快車軌，改回慢車軌就每站停${l}` : `${name}走慢車軌，改走快車軌就不停${l}`; };

/** 直排時固定在上緣的一列：換表格、把下方的班表放大或縮回去 */
const ViewBar = ({ below, children }: { below?: Props['below']; children?: ReactNode }) => <div className="viewbar">{children}{below && <button className="txt" aria-expanded={below.open} onClick={below.flip}><svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true"><path d={below.open ? 'M3 5L8 10L13 5' : 'M3 11L8 6L13 11'} fill="none" stroke="currentColor" strokeWidth={2.2} /></svg>{below.text}</button>}</div>;

export const LineView = memo(function LineView(props: Props) {
  const { line, theme, flow, mode, plan, dir, width, room, showCrowd, shown, onPick, onToggleStop, strip, onStrip, onFillDwell, tools, surge, inner, airy, junction, below } = props;
  const { onLane, focus = null, soon } = props, { links: all, id: lineId, routes, hubs, level: { fixed } } = useLine(), tag = LINE_INFO[lineId], keep: Dir = theme.keep === 'left' ? -1 : 1, { up, down, onLine } = props, route = mode === 'route', system = mode === 'system', hard = mode === 'hard', marks = props.marks?.filter((m) => !system || m.site);
  const vert = width < NARROW, upright = !vert && theme.labels === 'upright', frame = theme.stops === 'frame';
  const n = line.stations.length, pieces = useMemo(() => piecesOf(line), [line]), tree = pieces.length > 1, bands = bandOrder(plan), /** 顏色並排時，站名旁的色點照同樣的順序 */ dots = routes ? bands : dotOrder(plan, line), BH = vert ? 20 : 17, GAP = 2, RH = route ? 12 : 22;
  const pieceAt = (i: number) => pieces.find((p) => i >= p.a && i <= p.z)!, inPiece = (p: Piece) => Array.from({ length: p.z - p.a + 1 }, (_, k) => p.a + k);
  /** 混雜率與停車秒數直接寫在色帶上：直排，或有支線的運行系統 */
  const inline = system && (vert || tree), /** 表格左邊寫車種名稱 */ tagged = system && !vert && !inline && !surge, LEFT = tagged ? TAGS : START;
  // ---- 共用軌道的線：路線檢視畫成並排的顏色 ----
  /** 沒在看的車種 */ const pale = useMemo(() => new Set(focus === null ? [] : plan.services.filter((s) => !onRoute(line, s, focus)).map((s) => s.id)), [plan.services, line, focus]);
  const lit = (end: number) => focus === null || end === focus, /** 這一站在不在看的那條線上 */ later = (i: number) => !!soon && i >= soon.from, seen = (i: number) => !later(i) && (focus === null || above(line, i, focus));
  const sharing = useMemo(() => { const to = (i: number) => routes?.filter((r) => above(line, i, r.end)) ?? [], half = (p: Piece) => (Math.max(1, to(p.a).length) - 1) * ROUTE.gap / 2, off = (p: Piece, end: number) => to(p.a).findIndex((r) => r.end === end) * ROUTE.gap - half(p); return { to, half, off }; }, [routes, line]);
  /** 路線檢視：這一段的顏色佔多寬的一半 */ const half = (p: Piece) => (route && routes ? sharing.half(p) : 0);
  /** 經過第 i 站的幾條線，最靠近與最遠離站名的各在哪裡 */ const across = (i: number): [number, number] => { const p = pieceAt(i), l = route && routes ? sharing.to(i).map((r) => sharing.off(p, r.end)) : []; return l.length ? [l[0], l.at(-1)!] : [0, 0]; };
  /** 每一段要畫的車種：會開到這一段或更遠的。主線全部都畫 */
  const own = new Map(pieces.map((p) => [p.a, tree ? bands.filter(({ s }) => above(line, p.a, s.to)) : bands])), slots = (p: Piece) => own.get(p.a)!, runs = (p: Piece) => (tree ? dots.filter(({ s }) => inPiece(p).some((i) => within(s, i, line))) : dots);
  /** 開進這條支線的車種 */
  const through = (p: Piece) => slots(p).map((b, j) => ({ ...b, j })).filter(({ s }) => within(s, p.fork, line));
  const links = (s: string) => (airy && route ? all[s] ?? [] : []);
  const { w: SW, h: SH, r: SR, stroke } = theme.stationBox, box0 = Math.min(SH, 28), sh = vert ? box0 : SH, sw = vert ? Math.min(SW, 30) : SW;

  // ---- 站名斜排 45 度，色點與轉乘標示越多越高；直排時由下往上是站名、色點、轉乘 ----
  const CH = 15, foot = frame && system ? (vert ? 22 : 17) : 0, /** 直排時站名的底端離路線多遠 */ base = hard ? 31 : 12;
  const wordOf = (s: string) => [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 8.2 : 14), 0);
  /** 一段的站名佔多高；比平常長很多的才加高 */
  const headOf = (p: Piece) => {
    const l = inPiece(p).map((i) => line.stations[i]), count = inline ? 0 : runs(p).length, chips = Math.max(0, ...l.map((s) => links(s.name).length)), long = Math.max(...l.map((s) => wordOf(s.name))), tall = long > 100 ? long + 4 : 0, plain = tree && !(airy && route) ? long + 6 : 0;
    return upright ? base + 6 + CH * Math.max(...l.map((s) => [...s.name].length)) + (count ? 4 + 12 * count : 0) + (chips ? 24 * chips + 3 : 0)
      : Math.round(19 + Math.SQRT1_2 * (Math.max(plain || (airy && route ? 106 : 92), tall && tall + (airy && route ? 24 : 0)) + (count ? 6 + 13 * count : 0)));
  };

  // ---- 沿著路線的位置 ----
  const lane = BH + GAP, wide = (p: Piece) => (route ? 12 + 2 * half(p) : hard ? (vert ? 16 : 36) : Math.max(1, through(p).length) * lane), least = inline && line.slowOnly ? 52 : STEP[width < 1000 ? 1 : 0] - (tagged ? 1 : 0); // 「快」「慢」和混雜率要並排
 
  const cross = junction && linkInfo(junction), lead = vert ? (route ? sh / 2 + 4 : system ? 10 : 26) : 28;
  const lay = (step: number) => vert ? spread(line, pieces, { start: route ? 58 : 34, step, wide, lead, spare: lead - step, head: HEAD, extra: cross && { i: cross.at, by: ROOM } }) : spread(line, pieces, { start: LEFT, step, wide, lead, spare: 6 });
  /** 每一條走到底的路：幾段、岔路多佔多少 */
  const ways = vert ? [] : (() => { const flat = lay(0).at; return line.stations.map((_, i) => i).filter((i) => isEnd(line, i) && i > 0).map((i) => ({ hops: hops(line, 0, i), more: flat[i] - LEFT })); })();
  const fitTo = (w: number) => Math.min(...ways.map((v) => (w - LEFT - RIGHT - v.more) / v.hops));

  // ---- 離開路線的方向，橫排時每一列各有多高 ----
  const beyond = (p: Piece) => (upright ? 14 : headOf(p) - 8), flat = vert ? null : lay(least), row = flat ? rowsOf(pieces, flat.at, flat.turn, wide, beyond) : new Map(pieces.map((p) => [p.a, 0]));
  const lines = Array.from({ length: Math.max(...row.values()) + 1 }, (_, r) => pieces.filter((p) => row.get(p.a) === r));
  const countH = flow ? (line.stations.some((s) => s.transfer !== null) ? 44 : 30) : 0, near = (l: Piece[], i: number) => l.some((p) => i >= p.a && i <= p.z);
  /** 跨線橫渡線的牌子：附近沒有任務標記時放在同一列，否則多一列 */
  const beside = !!cross && !!marks?.length && marks.every((m) => Math.abs(m.i - cross.at) > 4);
  const stack = (high: number, bar: number) => {
    let y = 0;
    const out = lines.map((l) => {
      const top = y, head = Math.max(...l.map(headOf)), body = system ? Math.max(1, ...l.map((p) => slots(p).length)) * lane + foot : hard ? 80 : tree ? SH / 2 + 44 + 2 * Math.max(...l.map(half)) : 72, plat = head + body + 9;
      const markH = marks?.some((m) => near(l, m.i)) ? 38 : 0, linkH = cross && !beside && near(l, cross.at) ? 38 : 0, rows = showCrowd && !inline ? (system || strip === 'dwell' ? Math.max(1, ...l.map((p) => slots(p).length)) : 1) : 0;
      const markY = plat + high + countH + 19, barY = plat + high + countH + markH + linkH + 4, crowdY = barY + (tree ? 6 : bar);
      y = top + (surge ? plat + high + (tree ? 24 : 20 + bar) : crowdY + rows * (RH + 2) + (tree ? 4 : 10));
      return { top, head, plat, countY: plat + high + 11, markY, linkY: beside ? markY : plat + high + countH + markH + 17, barY: top + barY, crowdY, rows };
    });
    return { rows: out, H: y + (tree ? bar + 4 : 0) };
  };
  const cols = ways.length ? Math.max(...ways.map((v) => v.hops)) + 1 : n, zoomable = !vert && system && cols > MANY, /** 表格上方那排按鈕的高度，跟著 --b-s 變，螢幕大時比較高 */ btnH = useMemo(() => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--b-s')) || 32, [width, room]), bar = showCrowd || zoomable ? btnH + 2 : 0, NORMAL = tree ? 32 : PLATFORM.normal, LOW = tree ? 20 : PLATFORM.low;
  // 高度不夠時先收緊說明與月台，還有餘裕才整張放大
  const rest = stack(0, 0).H - (surge || tree ? 0 : 4), tight = !surge && rest + NORMAL * lines.length + bar > room, barH = !tight || tree || zoomable || (showCrowd && tools.has('dwell')) ? bar : 6, high = tight || (surge && rest + NORMAL * lines.length + bar > room) ? LOW : NORMAL;
  const most0 = Math.max(0, ...ways.map((v) => LEFT + RIGHT + v.more + least * v.hops)), z = vert ? 1 : Math.max(1, Math.min(ZOOM, Math.floor(Math.min(width / most0, room / (rest + high * lines.length + barH)) * 20) / 20));
  // 縮放只拉開站距，文字與高度不變，畫面才不會跳動
  const fit = vert ? DOWN[mode] : Math.max(least, fitTo(width / z)), most = Math.max(1.5, SPREAD / (fit * z));
  const [zoom, setZoom] = useState(kept), spreadBy = zoomable ? Math.min(zoom, most) : 1;
  const step = fit * spreadBy, { at, turn } = lay(step), H0 = stack(high, barH), L = H0.rows;
  /** 位置 p 沿著路線在哪裡；區間裡的位置從下游那一站往回算，岔路多出來的空白不算在內 */
  const X = (p: number) => (Number.isInteger(p) ? at[p] : at[Math.ceil(p)] - (Math.ceil(p) - p) * step), /** 區間 k 的左端 */ SX = (k: number) => at[k + 1] - step;

  // ---- 每一段自己的座標：a 沿著路線，c 離開路線。直排時 a 往下、c 往右；軌道的 c 往左，靠哪一側行駛才不會相反 ----
  const sg = vert && hard ? -1 : 1, trainOff = vert ? sh / 2 + 10 : sh / 2 + 18;
  const M = (p: Piece) => { const head = vert ? (route ? -19 - half(p) : hard ? -29 : 0) : L[row.get(p.a)!].head; return { head, mid: hard ? head + 29 : route ? head + 19 + half(p) : head + (Math.max(1, slots(p).length) * lane) / 2 }; };
  const side = new Map<number, number>();
  /** 直排時每一站的站名從哪裡開始：貼著自己的線，旁邊有支線經過才往右讓 */
  let nameX: number[] = [];
  if (vert) {
    /** 某一段在 from 之後，右緣到哪裡 */
    const edge = (p: Piece, from: number) => side.get(p.a)! + (route ? half(p) + trainOff + 7 : hard ? 37 : Math.max(frame ? slots(p).length : 1, ...slots(p).map(({ s }, j) => (inPiece(p).some((i) => i > from && (linked(line, i, s.to) || !s.to)) || from < p.a ? j + 1 : 0))) * lane + foot);
    for (const p of pieces) {
      const over = pieces.filter((q) => side.has(q.a) && at[q.z] > at[Math.max(0, p.fork)]);
      side.set(p.a, p.fork < 0 ? (route ? Math.max(24, half(p) + 18) : hard ? 53 : 16) : Math.max(...over.map((q) => edge(q, near([q], p.fork) ? p.fork : -1))) + (route ? half(p) + sh / 2 : hard ? 8 : 14));
    }
    nameX = at.map((y, i) => Math.max(...pieces.filter((p) => y >= at[Math.max(0, p.fork)] && y <= at[p.z]).map((p) => edge(p, -1))) + (hard ? 3 : 10));
  }
  const base1 = (p: Piece) => (vert ? side.get(p.a)! : L[row.get(p.a)!].top), shot = (p: Piece, a: number, c: number): Spot => (vert ? [base1(p) + sg * c, a] : [a, base1(p) + c]);
  const frameOf = (p: Piece) => (vert ? `matrix(0 1 ${sg} 0 ${base1(p)} 0)` : `translate(0,${base1(p)})`), /** 在一段的座標裡放正的東西 */ stand = (a: number, c: number) => (vert ? `matrix(0 ${sg} 1 0 ${a} ${c})` : `translate(${a},${c})`);
  /** 直排時右邊那一欄：混雜率 */
  const cellW = vert && showCrowd && !inline ? (route ? 14 : 38) : 0, W = vert ? Math.max(width, Math.max(...nameX) + 106 + cellW) : Math.max(...at) + RIGHT, H = vert ? Math.max(...at) + 46 : H0.H;
  const slotY = (p: Piece, j: number) => M(p).head + j * lane + BH / 2;

  // ---- 岔路 ----
  /** 由分岔站彎進支線的一條線。c0、c1 是兩端離開路線多遠，off 是離這一束的中心多遠 */
  const bend = (p: Piece, c0: number, c1: number, off: number): Spot[] => {
    const q = pieceAt(p.fork), s0 = shot(q, 0, c0)[vert ? 0 : 1], s1 = shot(p, 0, c1)[vert ? 0 : 1], t = turn.get(p.a)! - off, R = (wide(p) - (system ? lane : 0)) / 2 + (hard ? 10 : 12);
    // 直排的軌道在別人的車站旁邊時收窄，到自己的車站前再展開
    const thin = base1(p) + (s1 - base1(p)) / 3, l: Spot[] = vert && hard ? [[at[p.fork], s0], [t, s0], [t, thin], [SX(p.a - 1) - 16, thin], [SX(p.a - 1) - 2, s1], [at[p.a], s1]] : [[at[p.fork], s0], [t, s0], [t, s1], [at[p.a], s1]];
    return smooth(l, [Math.max(4, R - off), Math.max(4, R + off), 6, 6]).map(([a, c]) => (vert ? [c, a] : [a, c]));
  };
  const joins = new Map<string, Spot[]>(), join = (p: Piece, key: string, make: () => Spot[]) => { const k = `${p.a}/${key}`, old = joins.get(k); if (old) return old; const v = make(); joins.set(k, v); return v; };
  const bandJoin = (p: Piece, id: string) => { const l = through(p), k = l.findIndex(({ s }) => s.id === id); return k < 0 ? null : join(p, id, () => bend(p, slotY(pieceAt(p.fork), slots(pieceAt(p.fork)).findIndex(({ s }) => s.id === id)), slotY(p, l[k].j), (k - (l.length - 1) / 2) * lane)); };
  /** 並排的其中一條，由分岔站彎進支線 */
  const routeJoin = (p: Piece, end: number) => join(p, `r${end}`, () => { const q = pieceAt(p.fork), o = sharing.off(p, end); return bend(p, M(q).mid + sharing.off(q, end), M(p).mid + o, o); });
  /** 路線檢視的列車排成一列，走在這幾條線的外側 */
  const outer = (i: number) => trainOff + across(i)[1], trainJoin = (p: Piece) => join(p, 'train', () => bend(p, M(pieceAt(p.fork)).mid + outer(p.fork), M(p).mid + outer(p.a), half(p) + trainOff * 0.4));
  const lineJoin = (p: Piece, out: number) => join(p, out.toFixed(1), () => bend(p, M(pieceAt(p.fork)).mid + out, M(p).mid + out, route ? out * 0.4 : sg * (vert ? out / 3 : out)));

  /** 列車在畫面上的位置與方向 */
  const place: Geo['place'] = (o) => {
    const b = Math.ceil(o.x), q = o.x - Math.floor(o.x), f = q ? parentOf(line, b) : b, p = pieceAt(b), dirA = vert ? Math.PI / 2 : 0;
    const out = route ? M(p).mid + (f >= p.a ? outer(f) + (outer(b) - outer(f)) * (q || 1) : outer(b)) : hard ? M(p).mid + o.lane * TRACK.main : (() => { const j = slots(p).findIndex(({ s }) => s.id === o.id); return j < 0 ? null : slotY(p, j); })();
    if (out === null) return null;
    if (f >= p.a || !q) {
      const more = q ? SX(b - 1) - at[f] : 0, a = !q ? at[b] : hard && more > 0 ? (q < 0.3 ? at[f] + (q / 0.3) * (more + 0.3 * step) : X(o.x)) : at[f] + (at[b] - at[f]) * q, [x, y] = shot(p, a, out);
      return { x, y, angle: dirA, alpha: 1 };
    }
    const l = system ? bandJoin(p, o.id) : route ? trainJoin(p) : lineJoin(p, o.lane * TRACK.main);
    if (!l) return null;
    const len = lengthOf(l);
    // 直排的支線要沿著別的車站走很遠：開進岔路後淡出，快到自己的車站再出現，不然會像飛過去
    if (vert) { const early = q < 0.3, v = walk(l, early ? (q / 0.3) * step : len - (1 - q) * step); return { x: v.at[0], y: v.at[1], angle: v.angle, alpha: Math.min(1, Math.abs(q - 0.3) * 5) }; }
    const v = walk(l, hard ? (q < 0.3 ? (q / 0.3) * (len - 0.7 * step) : len - (1 - q) * step) : q * len);
    return { x: v.at[0], y: v.at[1], angle: v.angle, alpha: 1 };
  };

  /** 跨線橫渡線：從跨線站的前面離開，由月台之間往外接到牌子 */
  const linkX = cross ? X(cross.at) - (step + (vert ? ROOM : 0)) / 2 : 0, crossP = cross && pieceAt(cross.at), linkC = !crossP ? 0 : vert ? (nameX[cross.at] + 4 + (cross.built ? 0 : 17) - base1(crossP)) * sg : L[row.get(crossP.a)!].linkY, thru = junction?.through ?? null, toward = vert && hard ? -1 : 1;
  const welds = (leads: string[], w: number) => cross && <g fill="none" pointerEvents="none" strokeLinejoin="round">{leads.map((d, k) => <path key={k} d={d} stroke="#fff" strokeWidth={w + 4} />)}{leads.map((d, k) => <path key={k} d={d} stroke={cross.color} strokeWidth={cross.built ? w : w * 0.7} strokeDasharray={cross.built ? undefined : '6 4'} />)}{thru?.pattern && w > 6 && leads.map((d, k) => <path key={k} d={d} stroke="#fff" strokeWidth={w * 0.26} strokeDasharray={thru.pattern === 'dot' ? '0.01 7' : undefined} strokeLinecap="round" />)}</g>;
  /** 由 (x, y) 往回，轉彎到牌子 */
  const drop = (x: number, y: number) => `M${x} ${y}H${linkX + 12}Q${linkX} ${y} ${linkX} ${y + 12 * toward}V${linkC - 12 * toward}`;

  const box = useRef<HTMLDivElement>(null), /** 縮放時固定不動的位置：第幾站、在畫面上的 x */ hold = useRef<{ at: number; px: number } | null>(null), /** 剛拖曳過，放開時不算點擊 */ dragged = useRef(false);
  const zoomBy = (k: number, clientX?: number) => {
    const m = box.current!.closest('main')!, px = clientX === undefined ? m.clientWidth / 2 : clientX - m.getBoundingClientRect().left, next = Math.max(1, Math.min(most, spreadBy * k));
    if (next === spreadBy) return;
    hold.current = { at: ((m.scrollLeft + px) / z - LEFT) / step, px };
    kept = next; setZoom(next);
  };
  useLayoutEffect(() => {
    if (!hold.current) return;
    box.current!.closest('main')!.scrollLeft = (LEFT + hold.current.at * step) * z - hold.current.px;
    hold.current = null;
  }, [step, z]);
  const zoomNow = useRef(zoomBy);
  zoomNow.current = zoomBy;
  // Ctrl＋滾輪（觸控板捏合也是）與兩指捏合。要擋下瀏覽器本身的縮放，所以不能用 React 的事件
  useEffect(() => {
    if (!zoomable) return;
    const el = box.current!, m = el.closest('main')!;
    if (kept > 1) m.scrollLeft = keptLeft;
    const keep = () => { keptLeft = m.scrollLeft; };
    m.addEventListener('scroll', keep, { passive: true });
    let gap = 0;
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomNow.current(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.004), e.clientX); };
    const span = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const start = (e: TouchEvent) => { gap = e.touches.length === 2 ? span(e) : 0; };
    const move = (e: TouchEvent) => { if (e.touches.length !== 2 || !gap) return; e.preventDefault(); const d = span(e); zoomNow.current(d / gap, (e.touches[0].clientX + e.touches[1].clientX) / 2); gap = d; };
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false });
    return () => { m.removeEventListener('scroll', keep); el.removeEventListener('wheel', wheel); el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); };
  }, [zoomable]);
  /** 用滑鼠拖曳移動；手指直接用瀏覽器的捲動 */
  const drag = (e: { pointerType: string; button: number; clientX: number; clientY: number }) => {
    dragged.current = false;
    if (e.pointerType === 'touch' || e.button !== 0) return;
    const m = box.current!.closest('main')!, x0 = e.clientX, y0 = e.clientY, left = m.scrollLeft, top = m.scrollTop;
    trackDrag((v, stop) => {
      if (!v.buttons) return stop(v);
      if (!dragged.current && Math.hypot(v.clientX - x0, v.clientY - y0) < 6) return;
      dragged.current = true; box.current?.classList.add('dragging');
      m.scrollLeft = left - (v.clientX - x0); m.scrollTop = top - (v.clientY - y0);
    }, () => box.current?.classList.remove('dragging'));
  };
  // 直排的疏運：路線圖自己捲動，下面的操作才不會被推走。進來時先看散場的車站

  /** 軌道檢視：點站名和點下面的車站一樣 */
  const named = (i: number) => (hard ? { 'data-name': i, style: { cursor: 'pointer' }, onClick: (e: { currentTarget: Element }) => onPick({ kind: 'station', i }, e.currentTarget) } : {});
  const chip = (l: { code: string; ring?: boolean; color: string; ink: string }, x: number, y: number, w: number) => <>{l.ring ? <circle cx={x + w / 2} cy={y + 8} r={9.5} fill="#fff" stroke={l.color} strokeWidth={2.5} /> : <rect x={x} y={y} width={w} height={16} rx={2} fill={l.color} />}<text x={x + w / 2} y={y + (l.ring ? 11.4 : 12.5)} textAnchor="middle" fontSize={l.ring ? 9.5 : 12} fontWeight={l.ring ? 800 : 700} fill={l.ring ? l.color : l.ink}>{l.code}</text></>;
  /** 站名後面的轉乘標示：從哪裡開始、多寬。代號是中文字時，牌子要寬一點 */
  const tagsOf = (name: string, from: number) => { let end = from; const l = links(name).map((l) => { const x = end, w = Math.max(22, [...l.code].reduce((a, c) => a + (c > '\u2e80' ? 12 : 8), 6)); end += w + 3; return { l, x, w }; }); return { l, end }; };
  const labels = line.stations.map((s, i) => {
    const on = inline || (vert && hard && tree) ? [] : dots.filter(({ s: v }) => stopsAt(v, i, line)), len = wordOf(s.name);
    if (vert) {
      // 放不下時先縮小站名，再省略站號
      const space = W - cellW - nameX[i] - 8, extra = links(s.name).length * 25 + on.length * 13, size = Math.max(11, Math.min(14, (14 * (space - extra)) / len)), real = (len * size) / 14, { l: tags, end } = tagsOf(s.name, real + 5), code = !route && !theme.unnumbered && real + extra + 44 < space;
      return <g key={i} {...named(i)} opacity={seen(i) ? undefined : PALE.name} transform={`translate(${nameX[i]},${at[i] - 1})`}>
        <text fontSize={size} fontWeight={600} lang={theme.lang}>{s.name}</text>
        {tags.map(({ l, x, w }) => <g key={l.name}>{chip(l, x, -13, w)}</g>)}
        {on.map(({ s: v }, k) => <Dot key={v.id} s={v} x={end + 6 + k * 13} y={-5} faint={seen(i) && pale.has(v.id)} />)}
        {code && <text x={end + 6 + on.length * 13} y={-0.5} fontSize={11.5} fill="#5C5C5C">{line.code}{s.code}</text>}
      </g>;
    }
    const p = pieceAt(i), { top: y0, head } = L[row.get(p.a)!];
    if (upright) {
      const word = [...s.name], top = head - base - CH * word.length - 4;
      return <g key={i} {...named(i)} transform={`translate(0,${y0})`}>
        {hard && <text x={X(i)} y={head - 15} textAnchor="middle" fontSize={12} fill="#5C5C5C">{line.code}{s.code}</text>}
        <text textAnchor="middle" fontSize={14.5} fontWeight={600} lang="ja" aria-label={s.name}>{word.map((c, k) => <tspan key={k} x={X(i)} y={head - base - 2 - CH * (word.length - 1 - k)}>{c}</tspan>)}</text>
        {on.map(({ s: v }, k) => <Dot key={v.id} s={v} x={X(i)} y={top - 5 - 12 * k} />)}
        {links(s.name).map((l, k) => { const y = top - 12 * on.length - 22 - 24 * k; return <g key={l.name}>{l.ring ? <circle cx={X(i)} cy={y + 9} r={9.5} fill="#fff" stroke={l.color} strokeWidth={2.5} /> : <rect x={X(i) - 13} y={y + 1} width={26} height={16} rx={2} fill={l.color} />}<text x={X(i)} y={y + (l.ring ? 12.4 : 13.3)} textAnchor="middle" fontSize={l.ring ? 9.5 : 11.5} fontWeight={l.ring ? 800 : 700} fill={l.ring ? l.color : l.ink}>{l.code}</text></g>; })}
      </g>;
    }
    const { l: tags, end } = tagsOf(s.name, len + 4);
    return (
      <g key={i} {...named(i)} opacity={seen(i) ? undefined : PALE.name} transform={`translate(${X(i) - 1},${y0 + head - 13}) rotate(${theme.labels})`}>
        {!route && !theme.unnumbered && <text y={-14.5} fontSize={12} fill="#5C5C5C">{line.code}{s.code}</text>}
        <text fontSize={14} fontWeight={600}>{s.name}</text>
        {tags.map(({ l, x, w }) => <g key={l.name}>{chip(l, x, -13, w)}</g>)}
        {on.map(({ s: v }, k) => <Dot key={v.id} s={v} x={end + 6 + k * 13} y={-5} faint={seen(i) && pale.has(v.id)} />)}
      </g>
    );
  });
  /** 還沒接進來的支線：寫明什麼時候接上 */
  const later0 = !vert && soon && pieces.find((p) => p.a === soon.from), sign = later0 && (() => { const w = wordOf(soon!.text) * 0.93 + 20, [x, y] = shot(later0, X(later0.a) - 10, (route ? M(later0).mid : hard ? M(later0).mid + 34 : slotY(later0, 0)) + (hard ? 6 : 24)); return <g transform={`translate(${x},${y})`} pointerEvents="none"><rect width={w} height={24} rx={2} fill="#fff" stroke="#5C5C5C" /><text x={10} y={16.5} fontSize={13} fontWeight={700} fill="#111">{soon!.text}</text></g>; })();
  /** 直排時，支線開始的地方寫從哪一站分出來 */
  const heads = vert && pieces.filter((p) => p.fork >= 0).map((p) => <text key={`head${p.a}`} x={nameX[p.a]} y={at[p.a] - step / 2 - 9} fontSize={12} fill="#5C5C5C">從 {line.stations[p.fork].name} 分岔{later(p.a) && `：${soon!.text}`}</text>);

  const counts = flow && line.stations.map((s, i) => {
    const p = pieceAt(i), x = vert ? W - cellW - 8 : X(i), y = vert ? at[i] - 9 : L[row.get(p.a)!].top + L[row.get(p.a)!].countY;
    return <g key={i} className="count" fontSize={12} fontWeight={500} textAnchor={vert ? 'end' : 'middle'}>
      <text x={x} y={y} fill="var(--in)">+{flow.inn[i] ?? 0}</text>
      <text x={x} y={y + 14} fill="var(--mute)">-{flow.out[i] ?? 0}</text>
      {s.transfer !== null && <text x={x} y={y + 28} fill="var(--transfer)">{s.transfer}</text>}
    </g>;
  });
  /** 一站在畫面上的範圍：捲動時要對準的地方，也是開場說明要照亮的範圍 */
  const areas = line.stations.map((_, i) => { const p = pieceAt(i), r = L[row.get(p.a)!], top = r.top + r.head - 2; return vert ? <rect key={i} data-where={i} data-spot={route ? i : undefined} x={base1(p) - 16} y={at[i] - 24} width={nameX[i] + 110 - base1(p)} height={48} fill="none" pointerEvents="none" /> : <rect key={i} data-where={i} data-spot={route ? i : undefined} x={X(i) - step / 2} y={top} width={step} height={r.plat + 33 - r.head} fill="none" pointerEvents="none" />; });

  const line1 = (l: Spot[], color: string, w: number, more?: object) => <path d={drawn(l)} fill="none" stroke={color} strokeWidth={w} {...more} />;
  const rails = routes ? SHARED : 'var(--line)';
  /** 【路線的粗細】短橫要比線明顯，線就細一點 */
  const RAIL = theme.unnumbered === 'tick' ? 7 : 10;
  /** 岔路畫在最下面，再畫各段 */
  const forks = pieces.filter((p) => p.fork >= 0).map((p) => {
    if (later(p.a) && !hard) return <g key={p.a} opacity={PALE.name}>{line1(route ? lineJoin(p, 0) : join(p, '', () => bend(p, M(pieceAt(p.fork)).mid, slotY(p, 0), 0)), 'var(--line)', RAIL)}</g>;
    if (route) return <g key={p.a}>{routes ? sharing.to(p.a).map((r) => <g key={r.end} opacity={lit(r.end) ? undefined : PALE.band}>{line1(routeJoin(p, r.end), r.color, ROUTE.w)}</g>) : line1(lineJoin(p, 0), 'var(--line)', RAIL)}</g>;
    if (hard) return <g key={p.a} opacity={later(p.a) ? PALE.name : undefined}>{[-1, 1].map((m) => <g key={m}>{line1(lineJoin(p, m * TRACK.main), '#fff', 11)}{line1(lineJoin(p, m * TRACK.main), rails, vert ? 5 : 7)}</g>)}</g>;
    const l = through(p), q = pieceAt(p.fork);
    if (!l.length) return <g key={p.a}>{line1(join(p, '', () => bend(p, M(q).mid, slotY(p, 0), 0)), '#BBB', 1.5, { strokeDasharray: '2 5' })}</g>;
    return <g key={p.a}>{l.map(({ s }) => <g key={s.id} opacity={pale.has(s.id) ? PALE.band : undefined}>{line1(bandJoin(p, s.id)!, '#fff', BH + 3)}{line1(bandJoin(p, s.id)!, s.color, BH)}{s.pattern && line1(bandJoin(p, s.id)!, '#fff', s.pattern === 'stripe' ? 3 : 4.5, { strokeLinecap: 'round', strokeDasharray: s.pattern === 'dot' ? '0.01 13' : undefined })}</g>)}</g>;
  });

  const bodyOf = (p: Piece): ReactNode => {
    const { head, mid } = M(p), l = inPiece(p), a0 = X(p.a), z0 = X(p.z);
    if (route) {
      const plate = (a: number) => <g key={a} transform={stand(a, mid)} aria-hidden="true"><rect x={-10} y={-11} width={20} height={22} rx={3.5} fill={tag.color} /><text y={4.6} textAnchor="middle" fontSize={tag.code.length > 1 ? 11.5 : 13.5} fontWeight={800} fill={tag.ink}>{tag.code}</text></g>, off = (vert ? sh : sw) / 2 + 13;
      return <>
        {routes ? sharing.to(p.a).map((r) => { const on = l.filter((i) => above(line, i, r.end)), y = mid + sharing.off(p, r.end); return <line key={r.end} x1={a0} x2={X(on.at(-1)!)} y1={y} y2={y} stroke={r.color} strokeWidth={ROUTE.w} opacity={lit(r.end) ? undefined : PALE.band} />; }) : <line x1={a0} x2={z0} y1={mid} y2={mid} stroke="var(--line)" strokeWidth={RAIL} />}
        {cross && crossP === p && welds([drop(X(cross.at), mid)], 6)}
        {/* 路線代號牌：官方路線圖放在路線的兩端 */}
        {theme.endTag && [...(p.fork < 0 ? [a0 - off] : []), ...(isLeaf(line, p.z) && (!tree || !vert) ? [z0 + off] : [])].map(plate)}
        {l.map((i) => {
          const end = theme.stationBox.end && isEnd(line, i), s = line.stations[i], bare = theme.unnumbered, sign = bare && routes?.find((r) => r.end === i), [c0, c1] = across(i), /** 白點拉長到蓋住每一條線 */ pill = (r: number) => ({ x: -r, y: (c0 - c1) / 2 - r, width: 2 * r, height: c1 - c0 + 2 * r, rx: r }), /** 沒有站號時，大圈是轉乘站，其他是線上的白點或短橫 */ big = hubs ? hubs.includes(i) : end || !!all[s.name]?.length || pieces.some((q) => q.fork === i);
          return (
            <g key={i} className="st" opacity={seen(i) ? undefined : PALE.name} transform={stand(X(i), mid + (c0 + c1) / 2)} aria-label={s.name} {...activate((el) => onPick({ kind: 'station', i }, el))}>
              <rect x={-20} y={-21} width={vert ? nameX[i] - base1(p) + 130 : 40} height={42} fill="transparent" />
              {bare ? sign ? <><rect x={-12} y={-12} width={24} height={24} rx={3} fill={sign.color} stroke="#fff" strokeWidth={2} /><text y={5.5} textAnchor="middle" fontSize={16} fontWeight={800} fill={sign.ink}>{sign.code}</text></>
                : routes ? <g transform={vert ? 'rotate(-90)' : undefined}><rect {...pill(big ? 6.5 : 2.4)} fill="#fff" stroke={big ? '#111' : 'none'} strokeWidth={3} /></g>
                : bare === 'tick' ? big ? <circle r={7.5} fill="#fff" stroke="#111" strokeWidth={3} /> : <path d={vert ? 'M0 0H12' : 'M0 0V-12'} stroke="var(--line)" strokeWidth={5} />
                : <circle r={big ? 8.5 : 3.5} fill="#fff" stroke={big ? 'var(--line)' : 'none'} strokeWidth={4} /> : <><rect x={-sw / 2} y={-sh / 2} width={sw} height={sh} rx={SR} fill={end ? 'var(--line)' : '#fff'} stroke="var(--line)" strokeWidth={stroke} />
              <text textAnchor="middle" fontSize={vert ? 11 : 12} fontWeight={700} fill={end ? 'var(--on-line)' : '#111'}><tspan x={0} y={-2}>{line.code}</tspan><tspan x={0} y={vert ? 9 : 10.5}>{s.code}</tspan></text></>}
            </g>
          );
        })}
      </>;
    }
    if (system) {
      const mine = slots(p), Y = (j: number) => slotY(p, j), free = tools.has('stops') && !(inline && strip === 'dwell' && showCrowd);
      return <>
        {mine.map(({ s }, j) => { const on = l.filter((i) => linked(line, i, s.to)); return (tree || s.from > 0 || s.to < n - 1) && on.length > 1 && <line key={s.id} x1={X(on[0])} x2={X(on.at(-1)!)} y1={Y(j)} y2={Y(j)} stroke="#BBB" strokeWidth={1.5} strokeDasharray="2 5" />; })}
        {!mine.length && <line x1={a0} x2={z0} y1={Y(0)} y2={Y(0)} stroke="#BBB" strokeWidth={1.5} strokeDasharray="2 5" />}
        {mine.map(({ s }, j) => { const on = l.filter((i) => within(s, i, line)); return on.length > 0 && <g key={s.id}><rect x={X(on[0])} y={Y(j) - BH / 2} width={X(on.at(-1)!) - X(on[0])} height={BH} fill={s.color} />{s.pattern && <line x1={X(on[0])} x2={X(on.at(-1)!)} y1={Y(j)} y2={Y(j)} stroke="#fff" strokeWidth={s.pattern === 'stripe' ? 3 : 4.5} strokeLinecap="round" strokeDasharray={s.pattern === 'dot' ? '0.01 13' : undefined} />}</g>; })}
        {/* 直通車的色帶繼續延伸到另一條線，不在這裡折返 */}
        {cross && crossP === p && (() => { const k = mine.findIndex((b) => b.s.id === THRU), y = Y(k), bodyH = mine.length * lane + foot; return k < 0 || !thru ? welds([`M${linkX} ${head + bodyH - 1}V${linkC - 12}`], 6) : <>{welds([drop(linkX + 14, y)], 7)}<rect x={linkX + 11} y={y - BH / 2} width={X(cross.at) - linkX - 11} height={BH} fill={thru.color} />{thru.pattern && <line x1={linkX + 11} x2={X(cross.at)} y1={y} y2={y} stroke="#fff" strokeWidth={thru.pattern === 'stripe' ? 3 : 4.5} strokeLinecap="round" strokeDasharray={thru.pattern === 'dot' ? '0.01 13' : undefined} />}</>; })()}
        {l.map((i) => {
          const on = mine.map((b, k) => (stopsAt(b.s, i, line) ? k : -1)).filter((k) => k >= 0);
          if (!on.length) return null;
          const groups: number[][] = [];
          on.forEach((k) => { const l = groups.at(-1); if (l && l.at(-1) === k - 1) l.push(k); else groups.push([k]); });
          const end = on.some((k) => mine[k].s.from === i || mine[k].s.to === i);
          // 蓋住色帶的白色站框：框到的車種就是有停。最下面一框連著車站編號
          if (frame) {
            const low = groups.at(-1)!.at(-1)!, joined = !mine.some((b, k) => k > low && within(b.s, i, line)), y = head + mine.length * lane + 13;
            return <g key={i}>
              {groups.length > 1 && <line x1={X(i)} x2={X(i)} y1={Y(on[0])} y2={Y(low)} stroke="#717071" strokeWidth={3} />}
              {groups.map((g, k) => { const a = Y(g[0]) - BH / 2 - 1; return <rect key={g[0]} x={X(i) - (vert ? 9 : 11)} y={a} width={vert ? 18 : 22} height={(joined && k === groups.length - 1 ? y + (vert ? 8 : 4) : Y(g.at(-1)!) + BH / 2 + 1) - a} rx={2} fill="#fff" stroke="#717071" strokeWidth={2} />; })}
              <text transform={stand(X(i), y)} y={vert ? 4 : 0} x={vert ? -2 : 0} textAnchor="middle" fontSize={12} fontWeight={700} fill="#111">{line.stations[i].code}</text>
            </g>;
          }
          return (
            <g key={i}>
              {groups.length > 1 && <line x1={X(i)} x2={X(i)} y1={Y(on[0])} y2={Y(on.at(-1)!)} stroke="#000" strokeWidth={3} />}
              {groups.map((g) => g.length > 1 || (on.length === 1 && end)
                ? <rect key={g[0]} x={X(i) - 6.5} y={Y(g[0]) - BH / 2 - 2} width={13} height={Y(g.at(-1)!) - Y(g[0]) + BH + 4} rx={6.5} fill="#000" stroke="#fff" strokeWidth={2} />
                : <circle key={g[0]} cx={X(i)} cy={Y(g[0])} r={5.5} fill="#fff" stroke="#000" strokeWidth={groups.length > 1 ? 2.5 : 0} />)}
            </g>
          );
        })}
        {free && mine.map(({ s, k }, j) => l.map((i) => {
          if (inner && (i <= s.from || i >= s.to)) return null;
          if (tree && !linked(line, i, s.to)) return null; // 另一條支線的站：要換支線，用下面的起訖站
          if ((s.link || s.mate) && i <= s.from) return null; // 直通車在跨線站固定停車，也不開往另一頭；拆成兩半的車也離不開分岔站
          const st = line.stations[i], on = stopsAt(s, i, line), least = on && line.stations.filter((_, k) => stopsAt(s, k, line)).length <= 2;
          const label = least ? `${s.name}至少要停兩站` : on ? `${s.name}取消停靠${st.name}` : `${s.name}停靠${st.name}`;
          return (
            <rect key={`${s.id}-${i}`} className="hit" x={X(i) - step / 2} y={Y(j) - lane / 2} width={step} height={lane}
              aria-label={label} aria-pressed={on} {...activate(() => onToggleStop(k, i))}>
              <title>{label}</title>
            </rect>
          );
        }))}
        {/* 走哪一條軌道 */}
        {onLane && !inner && free && mine.flatMap(({ s, k }, j) => laneSpots(s, line, plan.hardware.platform).filter((v) => v.b >= p.a && v.b <= p.z).map((v) => {
          const x = inline && showCrowd ? X(v.a) + 15.5 : (X(v.a) + X(v.b)) / 2, label = laneLabel(s.name, v, line, plan.hardware.platform), w = inline ? 14 : 22;
          return <g key={`${s.id}-lane${v.a}`} className={`lane ${v.fast ? 'fast' : ''}`} aria-label={label} aria-pressed={v.fast} {...activate(() => onLane(k, v.stations, !v.fast))}><title>{label}</title><rect className="hit" x={X(v.a) + 8} y={Y(j) - lane / 2} width={inline && showCrowd ? 19 : X(v.b) - X(v.a) - 16} height={lane} /><g transform={stand(x, Y(j))}><rect x={-w / 2} y={-7} width={w} height={14} rx={2} /><text y={4.3} textAnchor="middle">{v.fast ? '快' : '慢'}</text></g></g>;
        }))}
      </>;
    }
    const d = TRACK.main, hwr = plan.hardware, q4 = hwr.quad, thin = thinOf(line, hwr.passing), slim = (i: number) => thin.includes(i);
    // 單線：兩站之間一股，有兩股的站分成上下兩股
    if (line.single) return <>
      {l.map((i) => { const two = line.single![i] > 1, h = Math.min(TRACK.pass, step * 0.4), a = X(i), up = i ? X(i - 1) + (line.single![i - 1] > 1 ? h : 0) : 0; return <g key={i}>
        {i > 0 && <path d={`M${up} ${mid}H${two ? a - h : a}`} stroke={rails} strokeWidth={7} />}
        {two && [-1, 1].map((m) => <path key={m} d={`M${a - h} ${mid}l${TRACK.spread} ${m * d}H${a + h - TRACK.spread}l${TRACK.spread} ${-m * d}`} fill="none" stroke={rails} strokeWidth={7} strokeLinejoin="round" />)}
        {two && [-1, 1].map((m) => <path key={m} d={`M${a - m * keep * 2} ${mid + m * d - 2.5}l${m * keep * 3} 2.5l${-m * keep * 3} 2.5`} fill="none" stroke="#fff" strokeWidth={1.6} />)}
        {(two ? [-1, 1] : [1]).map((m) => <rect key={m} x={a - 11} y={mid + m * (two ? d + 11 : 12) - 4} width={22} height={8} rx={2} fill="#222" />)}
      </g>; })}
      {l.map((i) => <rect key={i} className="hit" data-at={i} x={X(i) - 12} y={vert ? mid - 38 : mid - 29} width={24} height={vert ? 86 : 78} rx={5} aria-label={`${line.stations[i].name}設備`} {...activate((el) => onPick({ kind: 'station', i }, el))}><title>{line.stations[i].name}</title></rect>)}
      {l.slice(1).map((i) => <rect key={i} className="hit" x={SX(i - 1) + 12} y={mid - 29} width={step - 24} height={58} rx={5} aria-label={`${line.stations[i - 1].name}到${line.stations[i].name}設備`} {...activate((el) => onPick({ kind: 'gear', i: i - 1 }, el))}><title>{`${line.stations[i - 1].name} ─ ${line.stations[i].name}`}</title></rect>)}
    </>;
    const rail = (a: number, b: number, c: number, e: number, col = '#000', w = 3) => <path d={`M${a} ${b}L${c} ${e}`} stroke={col} strokeWidth={w} fill="none" />;
    /** 增建的軌道接到同一段的哪個區間，沒有是 -1 */
    const before = (k: number) => (parentOf(line, k + 1) > p.a ? parentOf(line, k + 1) - 1 : -1), after = (k: number) => (k + 1 < p.z ? k + 1 : -1);
    return <>
      {/* 點得到的車站墊一塊底，看得出是按鈕 */}
      {!surge && !fixed && l.map((i) => <rect key={`plate${i}`} className="plate" x={X(i) - 14} y={mid - d - 12} width={28} height={2 * d + 24} rx={7} />)}
      {(line.mono ?? []).filter((k) => k + 1 > p.a && k + 1 <= p.z).reduce<[number, number][]>((v, k) => { const h = Math.min(TRACK.pass, step * 0.4) - TRACK.spread; return v.flatMap(([a, z]): [number, number][] => (SX(k) >= a && X(k + 1) <= z ? [[a, SX(k) + h], [X(k + 1) - h, z]] : [[a, z]])); }, [[a0, z0]]).filter(([a, z]) => !thin.some((i) => X(i) > a && X(i) < z)).map(([a, z]) => <g key={a}>{rail(a, mid - d, z, mid - d, rails, 7)}{rail(a, mid + d, z, mid + d, rails, 7)}</g>)}
      {/* 單線的區間：開出車站後匯成一股，進站前再分開 */}
      {(line.mono ?? []).filter((k) => k + 1 > p.a && k + 1 <= p.z).map((k) => { const h = Math.min(TRACK.pass, step * 0.4), r = TRACK.spread, a = SX(k) + h, z = X(k + 1) - h, up = parentOf(line, k + 1); return <path key={`mono${k}`} d={[-1, 1].map((m) => `${slim(up) ? `M${SX(k)} ${mid}` : `M${a - r} ${mid + m * d}L${a} ${mid}`}${slim(k + 1) ? `H${X(k + 1)}` : `H${z}L${z + r} ${mid + m * d}`}`).join('')} fill="none" stroke={rails} strokeWidth={7} strokeLinejoin="round" />; })}
      {/* 端點站後方的尾軌：掉頭，也停預備車 */}
      {[...(p.fork < 0 ? [[a0, -1]] : []), ...(isLeaf(line, p.z) ? [[z0, 1]] : [])].map(([a, m]) => <path key={a} d={`M${a} ${mid - d}L${a + m * 12} ${mid}H${a + m * (vert ? 30 : 37)}M${a} ${mid + d}L${a + m * 12} ${mid}`} fill="none" stroke="#000" strokeWidth={3} />)}
      {/* 增建的軌道：相鄰兩段都有時，經過車站也不匯回正線 */}
      {q4.filter((k) => k + 1 >= p.a && k + 1 <= p.z).map((k) => [-1, 1].map((m) => {
        const y = mid + m * d, o = m * TRACK.loop, from = k + 1 === p.a ? SX(k) : X(parentOf(line, k + 1)), a = from + TRACK.quad, z = X(k + 1) - TRACK.quad;
        return <path key={`${k}${m}`} d={`${q4.includes(before(k)) ? `M${from} ${y + o}` : `M${a} ${y}l${TRACK.ramp} ${o}`}${q4.includes(after(k)) ? `H${X(k + 1)}` : `H${z - TRACK.ramp}l${TRACK.ramp} ${-o}`}`} fill="none" stroke={rails} strokeWidth={5} />;
      }))}
      {/* 跨線橫渡線：上下兩股都接得到，上方那一股要穿過下方正線 */}
      {cross && crossP === p && welds([drop(X(cross.at) - 2, mid + d * toward), `M${X(cross.at) - (hwr.long ? 12 : 7)} ${mid - d * toward}L${linkX} ${mid + (d + 6) * toward}V${linkC - 12 * toward}`], 4)}
      {/* 正線的固定行駛方向 */}
      <path d={l.filter((i) => !slim(i)).map((i) => `M${X(i) + 2} ${mid - keep * d - 2.5}l-3 2.5l3 2.5M${X(i) - 2} ${mid + keep * d - 2.5}l3 2.5l-3 2.5`).join('')} fill="none" stroke="#fff" strokeWidth={1.6} />
      {l.map((i) => {
        const s = line.stations[i], k = i - 1, g = i ? hwr.points[k] : undefined, c = i ? SX(k) + step / 2 : 0, a = i ? SX(k) + TRACK.siding : 0, z = i ? X(i) - TRACK.siding : 0, up = i ? line.stations[parentOf(line, i)] : s;
        return (
          <g key={i}>
            {hwr.passing.includes(i) && !line.bare?.includes(i) && [-1, 1].map((m) => <path key={m} d={`M${X(i) - TRACK.loopHalf} ${mid + m * d}l${TRACK.ramp} ${m * TRACK.loop}h${2 * (TRACK.loopHalf - TRACK.ramp)}l${TRACK.ramp} ${-m * TRACK.loop}`} fill="none" stroke="#000" strokeWidth={3.5} />)}
            {hwr.depot.includes(i) && <g fill="none" stroke="#000" strokeWidth={2.5}>
              {/* 出入線同時接上下兩條正線，兩個方向的車都能進出 */}
              <path d={`M${X(i) + TRACK.depot.x} ${mid - d}V${mid + TRACK.depot.y}H${X(i) + 11}`} />
              <path d={`M${X(i) - 12} ${mid + 46}V${mid + 32}L${X(i)} ${mid + 26}L${X(i) + 12} ${mid + 32}V${mid + 46}Z`} fill="#000" />
              <path d={`M${X(i) - 7} ${mid + 37}h14M${X(i) - 7} ${mid + 42}h14`} stroke="#fff" strokeWidth={1.8} />
            </g>}
            <rect x={X(i) - (hwr.long ? 16 : 11)} y={slim(i) ? mid + 8 : mid - 5} width={hwr.long ? 32 : 22} height={10} rx={2} fill="#222" />
            {(hwr.platform.includes(i) || (i > p.a && q4.includes(i - 1) && q4.includes(after(i - 1)) && !line.slowOnly?.some((l) => l.includes(i)))) && [-1, 1].map((m) => <rect key={m} x={X(i) - 13} y={mid + m * (d + TRACK.loop + 6) - 3} width={26} height={6} rx={2} fill="#222" />)}
            {(g === '/' || g === 'x') && rail(c - 8, mid + keep * d, c + 8, mid - keep * d)}
            {(g === '\\' || g === 'x') && rail(c - 8, mid - keep * d, c + 8, mid + keep * d)}
            {g === 'siding' && <path d={`M${a} ${mid - d}L${a + 7} ${mid}H${z - 7}L${z} ${mid - d}M${a} ${mid + d}L${a + 7} ${mid}M${z - 7} ${mid}L${z} ${mid + d}`} fill="none" stroke="#000" strokeWidth={3} />}
            <rect className="hit" data-at={i} data-hint={hwr.passing[0] === i ? 'loop' : undefined} x={X(i) - 12} y={vert ? mid - 38 : mid - 29} width={24} height={vert ? 86 : 78} rx={5} aria-label={`${s.name}設備`} {...activate((el) => onPick({ kind: 'station', i }, el))}><title>{s.name}</title></rect>
            {i > 0 && (tools.has('gear') || tools.has('works')) && <rect className="hit" data-hint={k === 16 ? 'section' : undefined} x={SX(k) + 12} y={mid - 29} width={step - 24} height={58} rx={5} aria-label={`${up.name}到${s.name}設備`} {...activate((el) => onPick({ kind: 'gear', i: k }, el))}><title>{`${up.name} ─ ${s.name}`}</title></rect>}
          </g>
        );
      })}
    </>;
  };

  // 撞線的位置，兩個方向一起標
  const hits = new Map<number, number>();
  if (shown) for (const c of shown.result.conflicts) { const at = midOf(line, c.at, c.to); hits.set(at, (hits.get(at) ?? 0) + 1); }

  // ---- 混雜率：運行系統檢視逐車種列出，其他檢視只列最擠的車種 ----
  const crowd = showCrowd && shown && (strip === 'crowd' || (vert && !system)) ? (dir === line.peakDir ? shown.result.up : shown.result.down).crowd : null;
  const worst = crowd && Array.from({ length: n - 1 }, (_, i) => crowd.reduce<{ v: number; service: number } | null>((m, r, service) => (r[i] != null && !pale.has(shown!.plan.services[service]?.id) && (!m || r[i]! > m.v) ? { v: r[i]!, service } : m), null));
  const cell = (k: number, c: { v: number; service: number }, name: string, b: { x: number; y: number; w: number; h: number; size?: number; rim?: boolean }) => {
    const { fill, text } = crowdShade(c.v);
    return <g key={k} className="st" aria-label={`${name} ${line.stations[parentOf(line, k + 1)].name}到${line.stations[k + 1].name} ${Math.round(c.v)}%`} {...activate((el) => onPick({ kind: 'section', i: k, service: c.service }, el))}>
      <title>{`${Math.round(c.v)}%`}</title><rect className="cell" x={b.x} y={b.y} width={b.w} height={b.h} rx={b.rim ? 2.5 : 0} stroke={b.rim ? '#fff' : undefined} style={{ fill, transitionDelay: `${(line.peakDir > 0 ? k : n - 2 - k) * 28}ms` }} />
      {props.cap !== undefined && c.v >= props.cap + 0.5 && !!line.against?.includes(k) === (dir !== line.peakDir) && <rect className="past" x={b.x + (b.rim ? 1 : 0)} y={b.y + b.h - 3} width={b.w - (b.rim ? 2 : 0)} height={3} />}
      {!route && <text x={b.x + b.w / 2} y={b.y + b.h / 2 + 4.3} textAnchor="middle" fontSize={b.size ?? 12} fontWeight={b.rim ? 700 : 500} fill={text}>{Math.round(c.v)}</text>}
    </g>;
  };
  /** 寫在色帶上的混雜率：每一段的中間；那裡有「快」「慢」時往後讓 */
  const onBand = inline && crowd ? bandOrder(shown!.plan).flatMap(({ s, k }) => pieces.flatMap((p) => { const j = slots(p).findIndex((b) => b.s.id === s.id), spots = onLane && !inner && tools.has('stops') && j >= 0 ? laneSpots(slots(p)[j].s, line, plan.hardware.platform).map((v) => v.b) : []; return j < 0 ? [] : inPiece(p).filter((i) => i > 0 && crowd[k]?.[i - 1] != null).map((i) => { const by = spots.includes(i), free = step - (by ? 31 : frame ? 23 : 15), w = vert ? 20 : Math.min(27, free), [x, y] = shot(p, by ? X(i) - (vert ? 16 : 8 + w / 2) : X(i) - step / 2, slotY(p, j)); return <g key={`${s.id}${i}`}>{cell(i - 1, { v: crowd[k][i - 1]!, service: k }, s.name, { x: x - w / 2, y: y - 7, w, h: 14, size: vert || w < 25 ? 10.5 : 11.5, rim: true })}</g>; }); })) : null;
  // 停車時間：以目前編輯中的班表為準，所需秒數取自最近一次計算
  const dwellOf = (s: Plan['services'][number], i: number) => {
    if (!stopsAt(s, i, line)) return null;
    const old = shown?.plan.services.findIndex((x) => x.id === s.id) ?? -1, end = i === s.from || i === s.to, set = s.dwell?.[i] ?? shown?.plan.services[old]?.dwell?.[i] ?? paramsOf(line).dwell, need = old < 0 ? null : shown!.result.need[old][i];
    const wait = !end && !!shown?.result.trains.some((t) => t.service === old && t.run.some((r) => r.i === i && r.dep - r.arr > (shown.plan.services[old].dwell?.[i] ?? 0)));
    return { end, set, wait, short: need !== null && need > set ? need : 0 };
  };
  const seconds = showCrowd && strip === 'dwell' && (system || !vert), lacking = shown ? shortDwells(shown.plan, shown.result).length : 0;
  const dwellCell = (s: Plan['services'][number], k: number, i: number, b: { x: number; y: number; w: number; h: number; small?: boolean }) => {
    const c = dwellOf(s, i), y = b.y + b.h / 2 + 4.3;
    if (!c) return null;
    if (c.end && !b.small) return <text key={i} x={b.x + b.w / 2} y={y} textAnchor="middle" fontSize={12} fill="#5C5C5C">{s.link && i === s.from ? '直通' : s.mate && i === s.from ? '換向' : '掉頭'}</text>;
    if (c.end) return null;
    return <g key={i} className="st" aria-label={`${s.name}在${line.stations[i].name}停 ${c.set} 秒${c.short ? `，需要 ${c.short} 秒` : ''}`} {...activate((el) => onPick({ kind: 'dwell', i, service: k }, el))}>
      <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={b.small ? 2.5 : 0} fill={c.short ? '#111' : b.small ? '#fff' : '#EFEFEF'} stroke={b.small ? (c.short ? '#fff' : '#111') : undefined} />
      <text x={b.x + b.w / 2} y={y} textAnchor="middle" fontSize={b.small ? 11 : 12} fontWeight={c.short ? 700 : 500} fill={c.short ? '#fff' : '#111'}>{c.short && !b.small ? `${c.set}<${c.short}` : `${c.set}${c.wait && !b.small ? '+' : ''}`}</text>
    </g>;
  };
  const onStop = inline && seconds ? pieces.flatMap((p) => slots(p).flatMap(({ s, k }, j) => inPiece(p).map((i) => { const [x, y] = shot(p, X(i), slotY(p, j)), w = vert ? 20 : 26; return <g key={`${s.id}${i}`}>{dwellCell(s, k, i, { x: x - w / 2, y: y - 8, w, h: 16, small: true })}</g>; }))) : null;
  /** 橫排：各列下面的表格 */
  const tables = !inline && !vert && showCrowd ? pieces.map((p) => {
    const r = L[row.get(p.a)!], y = (k: number) => r.top + r.crowdY + k * (RH + 2), left = X(p.a) - (p.fork < 0 ? 0 : step), l = inPiece(p).filter((i) => i > 0);
    return <g key={p.a}>
      {crowd && (system ? bandOrder(shown!.plan).slice(0, bands.length) : [null]).map((b, k) => <g key={k}>{b && !(tagged && p.fork < 0) && <Dot s={b.s} x={left - 18} y={y(k) + 11} />}{l.map((i) => { const c = b ? (crowd[b.k][i - 1] == null ? null : { v: crowd[b.k][i - 1]!, service: b.k }) : worst![i - 1]; return c && cell(i - 1, c, b ? b.s.name : '最擠車種', { x: SX(i - 1) + 1, y: y(k), w: step - 2, h: RH }); })}</g>)}
      {seconds && slots(p).map(({ s, k }, j) => <g key={s.id}>{!(tagged && p.fork < 0) && <Dot s={s} x={X(p.a) - step / 2 - 4} y={y(j) + 11} />}{inPiece(p).map((i) => dwellCell(s, k, i, { x: X(i) - step / 2 + 1, y: y(j), w: step - 2, h: RH }))}</g>)}
    </g>;
  }) : null;
  /** 表格左邊的車種名稱：左右捲動時留在原地 */
  const tags = tagged && showCrowd && (crowd || seconds) && (() => {
    const p = pieces.find((v) => v.fork < 0)!, r = L[row.get(p.a)!], list = crowd ? bandOrder(shown!.plan).slice(0, bands.length).map((b) => b.s) : slots(p).map((b) => b.s);
    return <div className="rowtags" style={{ top: (r.top + r.crowdY) * z, fontSize: 12 * z }}><div style={{ width: (LEFT - (crowd ? 0 : step / 2)) * z }}>{list.map((s) => <span key={s.id} title={s.name} style={{ height: RH * z, marginBottom: 2 * z, opacity: pale.has(s.id) ? PALE.train : undefined }}><svg width={10 * z} height={10 * z} viewBox="-5 -5 10 10" aria-hidden="true"><Dot s={s} x={0} y={0} /></svg><b>{s.name}</b></span>)}</div></div>;
  })();
  /** 直排：右邊的一欄 */
  const column = vert && cellW > 0 && worst ? line.stations.map((_, i) => i && worst[i - 1] && cell(i - 1, worst[i - 1]!, '最擠車種', route ? { x: W - cellW, y: SX(i - 1) + 1, w: cellW - 2, h: step - 2 } : { x: W - cellW, y: X(i) - step / 2 - 10, w: cellW - 4, h: 20 })) : null;

  /** 運行系統：沒在看的車種蓋上一層白，停車記號與數字一起變淡 */
  const veil = system && pale.size > 0 && pieces.map((p) => <g key={p.a} transform={frameOf(p)} pointerEvents="none">{slots(p).map(({ s }, j) => { const on = inPiece(p).filter((i) => within(s, i, line)); return pale.has(s.id) && on.length > 0 && <rect key={s.id} x={X(on[0]) - 9} y={slotY(p, j) - lane / 2} width={X(on.at(-1)!) - X(on[0]) + 18} height={lane} fill="#fff" fillOpacity={1 - PALE.band} />; })}</g>);

  const geo = { W, H, z, n, step, vert, pale, big: route, long: plan.hardware.long, keep, dir, cross: cross?.at, surge, track: hard, place,
    dots: (i: number) => { const p = pieceAt(i), r = L[row.get(p.a)!], pitch = PITCH[+route]; return vert ? { x: nameX[i], y: at[i] + 10, cols: Math.floor(Math.min(150, W - cellW - (flow ? 44 : 0) - nameX[i] - 10) / pitch), rows: 2 } : { x: X(i), y: r.top + r.plat, cols: Math.min(9, Math.floor((step - 5) / pitch)), rows: Math.floor(high / pitch) }; },
    count: (i: number): Spot => { const p = pieceAt(i), r = L[row.get(p.a)!]; return vert ? [W - 34, at[i] - 6] : [X(i), r.top + r.plat + high + 7]; },
    spot: (i: number, along: number, out: number) => shot(pieceAt(i), X(i) + along, M(pieceAt(i)).mid + out) } satisfies Geo;

  /** 路線檢視可以點列車 */
  const trainAt = (e: { clientX: number; clientY: number; currentTarget: Element }) => {
    if (!route) return null;
    const b = e.currentTarget.getBoundingClientRect(), x = (e.clientX - b.left) / z, y = (e.clientY - b.top) / z;
    const near = daily.cars.filter((c) => c.ride.dir === dir).flatMap((car) => { const q = place({ id: car.ride.service.id, x: carPos(car, daily.time), lane: 0 } as Pose); return q && q.alpha > 0.3 ? [{ car, q, d: Math.hypot(q.x - x, q.y - y) }] : []; }).sort((p, q) => p.d - q.d)[0];
    return near && near.d < 24 ? { car: near.car, rect: new DOMRect(b.left + near.q.x * z - 18, b.top + near.q.y * z - 10, 36, 20) } : null;
  };
  const markAt = (i: number, w: number) => { const p = pieceAt(i), r = L[row.get(p.a)!]; return vert ? `translate(${W - cellW - 8 - w / 2},${at[i] - 2})` : `translate(${X(i)},${r.top + r.markY})`; };
  const minis = showCrowd && tools.has('dwell') && !route && (!vert || system) && <span className="mini" role="group" aria-label="下方表格">
    <button aria-pressed={strip === 'crowd'} onClick={() => onStrip('crowd')}>混雜率</button>
    <button data-hint="dwell" aria-pressed={strip === 'dwell'} onClick={() => onStrip('dwell')}>停車時間</button>
  </span>, refill = lacking > 0 && <button className="txt" onClick={onFillDwell}>{lacking} 站改回自動</button>;
  const map = <div ref={box} className={`layers ${zoomable ? 'zoomable' : ''}`} style={{ width: W * z }}
      onPointerDown={zoomable ? drag : undefined} onClickCapture={zoomable ? (e) => { if (dragged.current) { dragged.current = false; e.stopPropagation(); } } : undefined}
      onMouseMove={route ? (e) => { e.currentTarget.style.cursor = trainAt(e) ? 'pointer' : ''; } : undefined}
      onClick={route ? (e) => { if ((e.target as Element).closest('.st,.mark')) return; const t = trainAt(e); if (t) onPick({ kind: 'train', car: t.car }, e.currentTarget, t.rect); } : undefined}>
    <svg className="lineview" width={W * z} height={H * z} viewBox={`0 0 ${W} ${H}`}>
      {labels}{heads}{forks}{pieces.map((p) => <g key={p.a} transform={frameOf(p)} opacity={later(p.a) ? PALE.name : undefined}>{later(p.a) && !hard ? <line x1={X(p.a)} x2={X(p.z)} y1={route ? M(p).mid : slotY(p, 0)} y2={route ? M(p).mid : slotY(p, 0)} stroke="var(--line)" strokeWidth={RAIL} strokeLinecap="round" /> : bodyOf(p)}</g>)}{sign}{areas}{counts}{onBand}{onStop}{veil}{tables}{column}
      {/* 不能通車的那一段：蓋淡，斷點打叉 */}
      {surge?.cut && hard && (() => { const p = pieceAt(surge.cut.i), a = X(surge.cut.i) - step / 2, c = M(p).mid, [x, y] = shot(p, a, c); return <g pointerEvents="none"><rect x={0} y={0} width={vert ? W : a} height={vert ? a : L[0].top + c + 54} fill="#fff" fillOpacity={0.68} /><g transform={`translate(${x},${y})`}><title>{surge.cut.why}</title><circle r={12} fill="#111" stroke="#fff" strokeWidth={2} /><path d="M-4.5 -4.5L4.5 4.5M4.5 -4.5L-4.5 4.5" stroke="#fff" strokeWidth={3} /></g></g>; })()}
      {marks?.map((mark) => <g key={mark.i} data-hint={mark.site ? (mark.lit ? 'site' : undefined) : mark.stars ? undefined : 'mark'} className={`mark ${mark.site ? 'site' : mark.stars ? 'done' : ''}`} data-pop transform={markAt(mark.i, mark.site ? 46 : mark.stars ? 82 : 34)} aria-label={`${line.stations[mark.i].name}：${mark.text}`} {...activate(mark.onOpen)}><title>{mark.text}</title>{mark.site ? <><rect x={-23} y={-11} width={46} height={22} /><text y={4.5} textAnchor="middle">{mark.text}</text></>
        : mark.stars ? <><rect x={-41} y={-14} width={82} height={28} rx={14} /><g transform="translate(-26,0) scale(.82)"><EventIcon id={mark.icon!} /></g>{[0, 1, 2].map((k) => <path key={k} className={`star ${k < mark.stars! ? 'on' : ''}`} transform={`translate(${-13 + k * 16},-8)`} d={STAR} />)}</>
          : <><circle r={17} /><EventIcon id={mark.icon!} /></>}</g>)}
      {cross && crossP && (() => { const [x, y] = shot(crossP, linkX, linkC); return <LinkMark info={cross} at={`translate(${vert && cross.built ? x + cross.w / 2 : x},${y})`} onOpen={junction.onOpen} />; })()}
      {[...hits].map(([v, c]) => { const p = pieceAt(Math.ceil(v)), [x, y] = shot(p, X(v), M(p).mid); return <g key={v} className="clash" pointerEvents="none" transform={`translate(${x},${y})`}><circle r={22} /><rect x={-24} y={-43} width={48} height={18} rx={9} /><text y={-30} textAnchor="middle">撞線 {c}</text></g>; })}
      {props.burst && <g key={props.burst.n} pointerEvents="none">{props.burst.at.map((v) => { const p = pieceAt(Math.ceil(v)), [x, y] = shot(p, X(v), M(p).mid); return <g key={v} transform={`translate(${x},${y})`}><circle className="burst" r={26} /></g>; })}</g>}
      {props.jam && (() => {
        const { i, text, label, onOpen } = props.jam, v = midOf(line, parentOf(line, i + 1), i + 1), p = pieceAt(i + 1), [x, y] = shot(p, X(v), M(p).mid), w = 24 + text.length * 9.7, r = L[row.get(p.a)!], /** 框住兩個站，不碰到站號。支線的第一站只框自己這一側 */ edge = vert ? 5 : 7, [c0, c1] = across(i + 1), hw = (theme.unnumbered ? 19 : vert ? sh : sw) / 2 + edge, hh = (theme.unnumbered ? 19 : vert ? sw : sh) / 2 + edge + (c1 - c0) / 2, a = Math.min(X(i + 1), i >= p.a ? X(i) : X(v)) - (i >= p.a ? hw : 0), len = X(i + 1) + hw - a, [rx, ry] = shot(p, a + len / 2, M(p).mid + (c0 + c1) / 2), [bx, by] = vert ? [W - cellW - w / 2 - 12, y] : [Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, x)), r.top + r.crowdY + RH / 2];
        return <g className="jam" data-pop aria-label={label} {...activate(onOpen)}><title>{label}</title>{['halo', 'ring'].map((c) => <rect key={c} className={c} x={rx - (vert ? hh : len / 2)} y={ry - (vert ? len / 2 : hh)} width={vert ? hh * 2 : len} height={vert ? len : hh * 2} rx={theme.unnumbered ? hh : theme.stationBox.r + edge} />)}<path d={vert ? `M${bx + w / 2 - 1} ${by - 6}l8 6l-8 6z` : `M${x - 6} ${by - 12}l6 -8l6 8z`} /><rect x={bx - w / 2} y={by - 13} width={w} height={26} rx={5} /><text x={bx} y={by + 5.3} textAnchor="middle">{text}</text></g>;
      })()}
    </svg>
    {tags}
    {!vert && (zoomable || (showCrowd && (!tight || tools.has('dwell')))) && <div className="stripbar" style={{ top: (tree ? H - barH - 2 : surge ? L[0].plat + high + 22 : L[0].barY) * z }}><div>
      {minis}
      {showCrowd && strip === 'dwell' && <><span className="mute">單位：秒{lacking ? '。黑底是不夠上下車的站' : ''}</span>{!lacking && !inline && <Info>加號表示有列車在此待避，會停更久。</Info>}{refill}</>}
      {showCrowd && strip === 'crowd' && <><span className="mute dots"><i />上不了車的人</span><Info label="圖上的圓點與顏色">{props.cap !== undefined && '格子下緣有黃線，表示超過這一級的目標。'}一個圓點約 {CROWD.perDot * (route ? AIRY : 1)} 人，黑點是上不了車的人。{route ? '色帶越深，那一段越擠。點列車或車站看細節。' : inline ? '色帶上的數字是那一段的混雜率 %。' : '格子裡是混雜率 %。'}</Info></>}
      {zoomable && <span className="zoom" role="group" aria-label="縮放路線" title="按住 Ctrl 滾動滑鼠也能縮放，拖曳可以左右移動">
        {spreadBy > 1 && <><span className="mute">拖曳可以移動</span><button className="txt" onClick={() => zoomBy(1 / spreadBy)}>還原</button></>}
        <button className="txt" aria-label="縮小" disabled={spreadBy <= 1} onClick={() => zoomBy(1 / 1.3)}>−</button>
        <button className="txt" aria-label="放大" disabled={spreadBy >= most} onClick={() => zoomBy(1.3)}>＋</button>
      </span>}
    </div></div>}
    <LiveLayer geo={geo} />
  </div>;
  return <>
    {vert && !surge && (minis || below) && <ViewBar below={below}>{minis}{seconds && refill}</ViewBar>}
    {up && <Beside id={up} onLine={onLine!} />}
    {map}
    {down && <Beside id={down} below onLine={onLine!} />}
  </>;
});
