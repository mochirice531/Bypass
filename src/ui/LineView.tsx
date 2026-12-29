import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Dir, Line, Plan, Result, Train } from '../core/types.ts';
import { HOUR, paramsOf } from '../core/params.ts';
import { carPos, CROWD, type Car, type Turning } from '../core/live.ts';
import type { Stage } from '../core/scene.ts';
import type { SurgeEvent } from '../data/events.ts';
import { EventIcon, STAR } from './icons.tsx';
import { useLine } from './line.ts';
import { Beside } from './Beside.tsx';
import type { LineId } from '../data/line.ts';
import { EXTRA_COLOR, places } from '../core/surge.ts';
import { linePoses, TRACK, trackPoses, type Pose, halfOf } from '../core/pose.ts';
import type { Tool } from '../core/unlock.ts';
import { shortDwells } from '../core/goals.ts';
import { laneParts } from '../core/edit.ts';
import { hops, isEnd, leavesOf, linked, parentOf, stopsAt, within } from '../core/route.ts';
import type { Theme } from '../theme.ts';
import { LINE_INFO } from './NetMap.tsx';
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
  /** 平行排列：上下相鄰的路線 */
  up?: LineId; down?: LineId; onLine?: (id: LineId) => void;
  /** 跨線橫渡線：可以蓋或已經蓋好才有 */ junction?: JunctionProp;
  onPick: (p: Pick, el: Element, rect?: DOMRect) => void; onToggleStop: (service: number, i: number) => void; /** 換快車軌或慢車軌 */ onLane?: (service: number, stations: number[], fast: boolean) => void; strip: Strip; onStrip: (s: Strip) => void; onFillDwell: () => void;
}

/**
 * 支線接在同一列的右邊，隔一格，開頭重複標一次分岔站：…迴龍　　大橋頭 – 三重國小…蘆洲。
 * 位置 p 是站號或區間裡的小數；區間 k 的左端在 colOf(starts, k, true)。
 */
export const branchStarts = (line: Line) => (line.parent ? line.stations.map((_, i) => i).filter((i) => i > 0 && parentOf(line, i) !== i - 1) : []);
export const colOf = (starts: number[], p: number, section = false) => p + starts.filter((b) => (section ? p >= b - 1 : p > b - 1)).length;
/** 撞線或標籤在兩點中間；兩點分屬主線與支線時，算支線的那個區間 */
export const midOf = (line: Line, a: number, b: number) => { const hi = Math.max(a, b), lo = Math.min(a, b), k = Math.ceil(hi) - 1; return (line.parent && lo < k ? (parentOf(line, k + 1) === k ? lo : k) + hi : a + b) / 2; };

const LEFT = 40, RIGHT = 74, STEP = [42, 48]; // 【兩站最小距離】電腦、手機
const ZOOM = 1.6; // 【大螢幕最多放大幾倍】
const MANY = 24; // 【超過幾站，運行系統才能縮放】
const SPREAD = 110; // 【縮放時，兩站最多拉開幾 px】
let kept = 1, keptLeft = 0; // 切到別的畫面再回來，維持原本的縮放與位置
const BIG = 1.25; // 【路線檢視的列車放大倍率】
const AIRY = 2; // 【路線檢視的圓點，一個代表幾倍的人】點少一點，才不會黑成一片
/** 站名後的色點順序：全程車在前，再來是快車、區間車 */
const dotOrder = (plan: Plan, line: Line) => plan.services.map((s, k) => ({ s, k })).sort((a, b) => hops(line, b.s.from, b.s.to) - hops(line, a.s.from, a.s.to) || a.s.skip.length - b.s.skip.length);
/** 色帶順序就是 plan.services 的順序，由玩家決定 */
export const bandOrder = (plan: Plan) => plan.services.map((s, k) => ({ s, k }));

const activate = (fn: (el: Element) => void) => ({
  onClick: (e: { currentTarget: Element }) => fn(e.currentTarget),
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e.currentTarget); } },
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
const Dot = ({ s, x, y }: { s: Plan['services'][number]; x: number; y: number }) => <><circle cx={x} cy={y} r={5} fill={s.color} />{s.pattern === 'stripe' ? <path d={`M${x - 5} ${y}h10`} stroke="#fff" strokeWidth={2.4} /> : s.pattern === 'dot' && <circle cx={x} cy={y} r={2} fill="#fff" />}</>;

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

/** 一班車：車廂、車上人數，以及浮在車頭外的行車方向箭頭 */
function drawCar(g: CanvasRenderingContext2D, p: Pose, x0: number, y0: number, long: boolean, arrow = true, k = 1) {
  const cx = 0, cy = 0;
  g.save(); g.translate(x0, y0); g.scale(k, k);
  const half = halfOf(p, long);
  g.globalAlpha = p.alpha;
  g.beginPath(); g.roundRect(cx - half, cy - 5.5, half * 2, 11, 3.5); g.fillStyle = '#fff'; g.fill();
  g.lineWidth = 2.5; g.strokeStyle = p.color; g.stroke();
  g.fillStyle = '#111'; g.fillRect(cx - half + 2.5, cy - 3, (half * 2 - 5) * p.full, 6);
  if (p.id === 'empty') { g.font = '600 12px "Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.fillStyle = '#5C5C5C'; const ty = cy + (p.lane <= 0.3 ? -13 : 13); g.strokeText('回送', cx, ty); g.fillText('回送', cx, ty); }
  // 預備車的編號，和時間軸上的標記相同
  if (p.tag) {
    const up = p.lane <= 0.3 ? -1 : 1, ty = cy + up * 14;
    g.beginPath(); g.arc(cx, ty, 7.5, 0, 7); g.fillStyle = EXTRA_COLOR; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.stroke();
    g.font = '700 11px "Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(p.tag), cx, ty + 0.5);
  }
  if (!arrow) { g.restore(); g.globalAlpha = 1; return; }
  // 掉頭時箭頭繞半圈到車尾；停在下方軌道時從下面繞，避免壓在月台上
  const turn = p.spin * Math.PI * (p.lane > 0.3 ? -1 : 1), a = p.dir > 0 ? -turn : Math.PI + turn;
  g.save();
  g.translate(cx + Math.cos(a) * (half + 7.5), cy + Math.sin(a) * 13.5); g.rotate(a);
  g.beginPath(); g.moveTo(4.5, 0); g.lineTo(-3, -4.8); g.lineTo(-3, 4.8); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#111'; g.fill();
  g.restore(); g.restore();
  g.globalAlpha = 1;
}

/** 列車與月台人潮單獨畫在一層，每格直接重畫，不經過 React */
function LiveLayer({ at: cross, keep, W, H, dir, x, y, top, step, track, surge, n, long, z, high, big }: { /** 跨線的站 */ at?: number; /** 靠右行駛是 1，靠左是 -1 */ keep: Dir; /** 整張圖放大幾倍 */ z: number; /** 月台人潮的高度 */ high: number; /** 放大列車與人潮 */ big: boolean; long: boolean; surge?: SurgeEvent; W: number; H: number; dir: Dir; x: (i: number) => number; y: (id: string) => number; top: number; step: number; track: number | null; n: number }) {
  const ref = useRef<HTMLCanvasElement>(null), seen = useRef<{ wait: number[]; stuck: number[] }>({ wait: [], stuck: [] });
  useEffect(() => { seen.current = { wait: [], stuck: [] }; }, [dir]);
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!, r = devicePixelRatio || 1;
    c.width = Math.round(W * z * r); c.height = Math.round(H * z * r);
    const PITCH = big ? 7 : 6.2, DOT = big ? 2.7 : 2.6, k1 = big ? BIG : 1;
    const cols = Math.min(9, Math.floor((step - 5) / PITCH)), rows = Math.floor(high / PITCH), max = cols * rows;
    let last = 0;
    let jump = jumps();
    const draw = () => {
      const live = current(), perDot = surge?.perDot ?? CROWD.perDot * (big ? AIRY : 1), now = performance.now(), k0 = 1 - Math.exp(-(now - last) / 110);
      last = now;
      g.setTransform(r * z, 0, 0, r * z, 0, 0);
      g.clearRect(0, 0, W, H);
      if (jump !== jumps()) { jump = jumps(); seen.current.wait.length = seen.current.stuck.length = 0; }
      const both = (f: (d: Dir) => number) => (surge ? f(1) + f(-1) : f(dir)), at = surge ? places(surge) : [];
      for (let i = 0; i < n; i++) {
        const s = seen.current, ease = (l: number[], v: number) => (l[i] = Math.abs(v - (l[i] ?? v)) < 1 ? v : (l[i] ?? v) + (v - (l[i] ?? v)) * k0);
        const stuck = Math.ceil(ease(s.stuck, both((d) => live.stuck(d, i))) / perDot - 0.01), wait = Math.round(ease(s.wait, both((d) => live.waiting(d, i))) / perDot), count = Math.min(max, stuck + wait);
        // 上不了車的人排在最前面，用黑點表示
        for (const [from, to, color] of [[0, Math.min(stuck, count), '#111'], [Math.min(stuck, count), count, '#B4ADA3']] as const) {
          if (from >= to) continue;
          g.fillStyle = color; g.beginPath();
          for (let k = from; k < to; k++) { const row = Math.floor(k / cols), inRow = Math.min(cols, count - row * cols), cx = x(i) + ((k % cols) - (inRow - 1) / 2) * PITCH, cy = top + row * PITCH; g.moveTo(cx + DOT, cy); g.arc(cx, cy, DOT, 0, 7); }
          g.fill();
        }
      }
      // 散場站的月台人數，接近上限時反白
      if (surge) {
        // 數字的意思寫在旁邊；左邊放不下時寫右邊
        const lo = Math.min(...at), left = x(lo) > 130;
        g.font = '600 12.5px "Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC",sans-serif'; g.textAlign = left ? 'right' : 'left'; g.textBaseline = 'middle'; g.fillStyle = '#5C5C5C';
        g.fillText('月台人數', left ? x(lo) - 34 : x(Math.max(...at)) + 34, top + high + 8);
      }
      if (surge) for (const i of at) {
        const v = Math.round(both((d) => live.stuck(d, i) + live.waiting(d, i)) / 10) * 10, text = v.toLocaleString('en-US'), cy = top + high + 7, near = v > surge.limit * 0.7;
        g.font = `700 ${v > surge.limit ? 15 : 12.5}px "Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const w = g.measureText(text).width + 10;
        if (near) { g.beginPath(); g.roundRect(x(i) - w / 2, cy - 9, w, 18, 5); g.fillStyle = v > surge.limit ? '#D00028' : '#111'; g.fill(); }
        g.fillStyle = near ? '#fff' : '#111'; g.fillText(text, x(i), cy + 1);
      }
      // 停放中的預備車：袋狀軌裡畫出列車，其他地方標數量
      if (track !== null) for (const { yard, n: count, color, tag } of live.stored ?? []) {
        if (count <= 0) continue;
        if (yard.kind === 'siding') { drawCar(g, { id: '', dir: 1, x: yard.at, dx: 0, lane: 0, spin: 0, alpha: 1, full: 0, color, tag }, x(yard.at), track, long, false); continue; }
        const cx = yard.kind === 'depot' ? x(yard.at) + 30 : x(yard.at) + (yard.at ? 25 : -25), cy = yard.kind === 'depot' ? track + 39 : track;
        g.beginPath(); g.roundRect(cx - 11, cy - 9, 22, 18, 5); g.fillStyle = EXTRA_COLOR; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
        g.font = '700 12.5px "Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(count), cx, cy + 1);
      }
      // 故障的地方：打叉的那一股不能通行
      const cut = surge?.block;
      if (cut && track !== null && live.time >= cut.from && live.time < cut.to) {
        const cx = x(cut.i) + cut.dir * step * 0.5, cy = track + keep * cut.dir * TRACK.main;
        g.beginPath(); g.arc(cx, cy, 10, 0, 7); g.fillStyle = '#111'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
        g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 4, cy - 4); g.lineTo(cx + 4, cy + 4); g.moveTo(cx + 4, cy - 4); g.lineTo(cx - 4, cy + 4); g.stroke();
      }
      const { stage, left } = handOver(live, cross);
      if (track !== null) for (const o of trackPoses(stage, step, keep)) { const p = passOn(o, cross, step / 2, left); drawCar(g, p, x(p.x) + p.dx, track + p.lane * TRACK.main, long); }
      else for (const o of linePoses(stage, dir)) { const p = passOn(o, cross, step / 2, left), cy = y(p.id); if (cy > 0) drawCar(g, p, x(p.x) + p.dx, cy, long, true, k1); }
    };
    draw();
    return subscribe(draw);
  }, [cross, keep, W, H, dir, x, y, top, step, track, surge, n, long, z, high, big]);
  return <canvas ref={ref} className="layer" style={{ width: W * z, height: H * z }} aria-hidden="true" />;
}

/** 路線圖上標「快」「慢」的地方：每一段中間的兩站之間 */
export const laneSpots = (s: Plan['services'][number], line: Line, platform: number[]) => laneParts(s, line, platform).map((p) => ({ ...p, a: p.stations[p.stations.length / 2 - 1], b: p.stations[p.stations.length / 2] }));
export const laneLabel = (name: string, p: { stations: number[]; fast: boolean }, line: Line, platform: number[]) => { const l = p.stations.filter((i) => p.fast || !platform.includes(i)).map((i) => line.stations[i].name).join('、'); return p.fast ? `${name}走快車軌，改回慢車軌就每站停${l}` : `${name}走慢車軌，改走快車軌就不停${l}`; };

export const LineView = memo(function LineView(props: Props) {
  const { line, theme, flow, mode, plan, dir, width, room, showCrowd, shown, onPick, onToggleStop, strip, onStrip, onFillDwell, tools, surge, inner, airy, junction } = props;
  const { onLane } = props, { links: all, id: lineId } = useLine(), tag = LINE_INFO[lineId], upright = theme.labels === 'upright', frame = theme.stops === 'frame', keep: Dir = theme.keep === 'left' ? -1 : 1, { up, down, onLine } = props, route = mode === 'route', marks = props.marks?.filter((m) => mode !== 'system' || m.site);
  const n = line.stations.length, starts = useMemo(() => branchStarts(line), [line]), cols = n + starts.length, bands = bandOrder(plan), dots = dotOrder(plan, line), BH = 17, GAP = 2, RH = route ? 12 : 22;
  const links = (s: string) => (airy && route ? all[s] ?? [] : []);
  // 站名斜排 45 度，色點與轉乘標示越多越高；直排時由下往上是站名、色點、轉乘
  const CH = 15, foot = frame && mode === 'system' ? 17 : 0, /** 直排時站名的底端離路線多遠 */ base = mode === 'hard' ? 31 : 12, chips = Math.max(0, ...line.stations.map((s) => links(s.name).length));
  /** 斜排的站名佔多長；比平常長很多的才加高 */
  const wordOf = (s: string) => [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 8.2 : 14), 0), longName = Math.max(...line.stations.map((s) => wordOf(s.name))), tall = longName > 100 ? longName + 4 : 0;
  const lineTop = upright ? base + 6 + CH * Math.max(...line.stations.map((s) => [...s.name].length)) + (dots.length ? 4 + 12 * dots.length : 0) + (chips ? 24 * chips + 3 : 0)
    : Math.round(19 + Math.SQRT1_2 * (Math.max(airy && route ? 106 : 92, tall && tall + (airy && route ? 24 : 0)) + (dots.length ? 6 + 13 * dots.length : 0))), bodyH = mode === 'system' ? bands.length * (BH + GAP) + foot : mode === 'hard' ? 80 : 72;
  const mid = mode === 'hard' ? lineTop + 29 : route ? lineTop + 19 : lineTop + bodyH / 2, platY = lineTop + bodyH + 9;
  const rows = showCrowd ? (mode === 'system' || strip === 'dwell' ? bands.length : 1) : 0, countH = flow ? (line.stations.some((s) => s.transfer !== null) ? 44 : 30) : 0, markH = marks?.length ? 38 : 0;
  // 跨線橫渡線的牌子：附近沒有任務標記時放在同一列，否則多一列
  const cross = junction && linkInfo(junction), beside = !!cross && markH > 0 && marks!.every((m) => Math.abs(m.i - cross.at) > 4), linkH = cross && !beside ? 38 : 0;
  const rest = platY + countH + markH + linkH + rows * (RH + 2) + (surge ? 20 : 10), zoomable = mode === 'system' && n > MANY, bar = showCrowd || zoomable ? 34 : 0;
  // 高度不夠時先收緊說明與月台，還有餘裕才整張放大
  const tight = !surge && rest + PLATFORM.normal + bar > room, barH = !tight ? bar : zoomable || (showCrowd && tools.has('dwell')) ? 30 : 6, low = tight || (surge && rest + PLATFORM.normal + bar > room) ? PLATFORM.low : PLATFORM.normal;
  const min = STEP[width < 1000 ? 1 : 0], z = Math.max(1, Math.min(ZOOM, Math.floor(Math.min(width / (LEFT + RIGHT + min * (cols - 1)), room / (rest + low + barH)) * 20) / 20));
  const high = low;
  // 縮放只拉開站距，文字與高度不變，畫面才不會跳動
  const fit = Math.max(min, (width / z - LEFT - RIGHT) / (cols - 1)), most = Math.max(1.5, SPREAD / (fit * z));
  const [zoom, setZoom] = useState(kept), spread = zoomable ? Math.min(zoom, most) : 1;
  const step = fit * spread, W = LEFT + RIGHT + step * (cols - 1);
  const X = useCallback((p: number) => LEFT + colOf(starts, p) * step, [step, starts]);
  /** 區間 k 的左端 */
  const SX = (k: number) => LEFT + colOf(starts, k, true) * step;
  /** 畫面上連續的每一段：左右的 x，以及左端是不是重複標的分岔站 */
  const pieces = [0, ...starts].map((a, k) => ({ a, z: (starts[k] ?? n) - 1, x: k ? SX(a - 1) : X(0), fork: k ? parentOf(line, a) : -1 }));
  /** 某種車經過的部分 */
  const runsOf = (s: { from: number; to: number; skip: number[] }) => pieces.flatMap((p) => {
    const on = line.stations.map((_, i) => i).filter((i) => i >= p.a && i <= p.z && within(s as Plan['services'][number], i, line));
    return on.length ? [{ x: p.fork >= 0 && s.from <= p.fork ? p.x : X(on[0]), end: X(on.at(-1)!) }] : [];
  });
  const countY = platY + high + 11, markY = platY + high + countH + 19, barY = platY + high + countH + markH + linkH + 4, crowdY = barY + barH;

  /** 跨線橫渡線：從跨線站的左邊離開，由月台之間往下接到牌子。lead 是從哪裡接出來 */
  const linkX = cross ? X(cross.at) - step / 2 : 0, linkY = beside ? markY : platY + high + countH + markH + 17, thru = junction?.through ?? null;
  const welds = (leads: string[], w: number) => cross && <g fill="none" pointerEvents="none" strokeLinejoin="round">{leads.map((d, k) => <path key={k} d={d} stroke="#fff" strokeWidth={w + 4} />)}{leads.map((d, k) => <path key={k} d={d} stroke={cross.color} strokeWidth={cross.built ? w : w * 0.7} strokeDasharray={cross.built ? undefined : '6 4'} />)}{thru?.pattern && w > 6 && leads.map((d, k) => <path key={k} d={d} stroke="#fff" strokeWidth={w * 0.26} strokeDasharray={thru.pattern === 'dot' ? '0.01 7' : undefined} strokeLinecap="round" />)}</g>;
  /** 由 (x, y) 往左，轉彎向下到牌子 */
  const drop = (x: number, y: number) => `M${x} ${y}H${linkX + 12}Q${linkX} ${y} ${linkX} ${y + 12}V${linkY - 12}`;

  const box = useRef<HTMLDivElement>(null), /** 縮放時固定不動的位置：第幾站、在畫面上的 x */ hold = useRef<{ at: number; px: number } | null>(null), /** 剛拖曳過，放開時不算點擊 */ dragged = useRef(false);
  const zoomBy = (k: number, clientX?: number) => {
    const m = box.current!.closest('main')!, px = clientX === undefined ? m.clientWidth / 2 : clientX - m.getBoundingClientRect().left, next = Math.max(1, Math.min(most, spread * k));
    if (next === spread) return;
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
    const move = (v: PointerEvent) => {
      if (!v.buttons) return stop();
      if (!dragged.current && Math.hypot(v.clientX - x0, v.clientY - y0) < 6) return;
      dragged.current = true; box.current?.classList.add('dragging');
      m.scrollLeft = left - (v.clientX - x0); m.scrollTop = top - (v.clientY - y0);
    };
    const stop = () => { box.current?.classList.remove('dragging'); removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
    addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
  };

  /** 軌道檢視：點站名和點下面的車站一樣 */
  const named = (i: number) => (mode === 'hard' ? { 'data-name': i, style: { cursor: 'pointer' }, onClick: (e: { currentTarget: Element }) => onPick({ kind: 'station', i }, e.currentTarget) } : {});
  const labels = line.stations.map((s, i) => {
    if (upright) {
      const on = dots.filter(({ s: v }) => stopsAt(v, i, line)), word = [...s.name], top = lineTop - base - CH * word.length - 4;
      return <g key={i} {...named(i)}>
        {mode === 'hard' && <text x={X(i)} y={lineTop - 15} textAnchor="middle" fontSize={12} fill="#5C5C5C">{line.code}{s.code}</text>}
        <text textAnchor="middle" fontSize={14.5} fontWeight={600} lang="ja" aria-label={s.name}>{word.map((c, k) => <tspan key={k} x={X(i)} y={lineTop - base - 2 - CH * (word.length - 1 - k)}>{c}</tspan>)}</text>
        {on.map(({ s: v }, k) => <Dot key={v.id} s={v} x={X(i)} y={top - 5 - 12 * k} />)}
        {links(s.name).map((l, k) => { const y = top - 12 * on.length - 22 - 24 * k; return <g key={l.name}>{l.ring ? <circle cx={X(i)} cy={y + 9} r={9.5} fill="#fff" stroke={l.color} strokeWidth={2.5} /> : <rect x={X(i) - 13} y={y + 1} width={26} height={16} rx={2} fill={l.color} />}<text x={X(i)} y={y + (l.ring ? 12.4 : 13.3)} textAnchor="middle" fontSize={l.ring ? 9.5 : 11.5} fontWeight={l.ring ? 800 : 700} fill={l.ring ? l.color : l.ink}>{l.code}</text></g>; })}
      </g>;
    }
    const len = wordOf(s.name);
    // 代號是中文字時，牌子要寬一點
    let end = len + 4;
    const tags = links(s.name).map((l) => { const at = end, w = Math.max(22, [...l.code].reduce((a, c) => a + (c > '\u2e80' ? 12 : 8), 6)); end += w + 3; return { l, at, w }; });
    return (
      <g key={i} {...named(i)} transform={`translate(${X(i) - 1},${lineTop - 13}) rotate(${theme.labels})`}>
        {!route && <text y={-14.5} fontSize={12} fill="#5C5C5C">{line.code}{s.code}</text>}
        <text fontSize={14} fontWeight={600}>{s.name}</text>
        {tags.map(({ l, at, w }) => <g key={l.name}>{l.ring ? <circle cx={at + 11} cy={-5} r={9.5} fill="#fff" stroke={l.color} strokeWidth={2.5} /> : <rect x={at} y={-13} width={w} height={16} rx={2} fill={l.color} />}<text x={at + w / 2} y={l.ring ? -1.6 : -0.5} textAnchor="middle" fontSize={l.ring ? 9.5 : 12} fontWeight={700} fill={l.ring ? l.color : l.ink}>{l.code}</text></g>)}
        {dots.filter(({ s: v }) => stopsAt(v, i, line)).map(({ s: v }, k) => <Dot key={v.id} s={v} x={end + 6 + k * 13} y={-5} />)}
      </g>
    );
  });
  const forks = pieces.filter((p) => p.fork >= 0).map((p) => upright ? <text key={`fork${p.a}`} fontSize={13} fill="#5C5C5C" textAnchor="middle">{[...`${line.stations[p.fork].name}分岔`].map((c, k, l) => <tspan key={k} x={p.x} y={lineTop - 13 - (l.length - 1 - k) * 14}>{c}</tspan>)}</text> : <text key={`fork${p.a}`} transform={`translate(${p.x - 1},${lineTop - 13}) rotate(${theme.labels})`} fontSize={14} fill="#5C5C5C">{line.stations[p.fork].name}分岔</text>);
  /** 支線從主線的哪一站分出去：一條細線接到右邊那一段的開頭 */
  const tieY = route ? mid + 25 : mode === 'system' ? lineTop + bodyH + 3 : mid + 53, ties = pieces.filter((p) => p.fork >= 0).map((p) => <path key={`tie${p.a}`} d={`M${X(p.fork) + (mode === 'hard' ? 14 : 0)} ${mode === 'system' ? lineTop + bodyH - 4 : mid + 19}V${tieY}H${p.x}V${mode === 'system' ? lineTop + bodyH - 4 : mid + 8}`} fill="none" stroke="#8A867E" strokeWidth={1.5} strokeLinejoin="round" />);

  const counts = flow && line.stations.map((s, i) => (
    <g key={i} className="count" fontSize={12} fontWeight={500} textAnchor="middle">
      <text x={X(i)} y={countY} fill="var(--in)">+{flow.inn[i]}</text>
      <text x={X(i)} y={countY + 14} fill="var(--mute)">-{flow.out[i]}</text>
      {s.transfer !== null && <text x={X(i)} y={countY + 28} fill="var(--transfer)">{s.transfer}</text>}
    </g>
  ));

  let body: ReactNode, trainY: (id: string) => number = () => mid;
  if (mode === 'route') {
    const { w, h, r, stroke } = theme.stationBox;
    trainY = () => mid + h / 2 + 18;
    body = <>
      {pieces.map((p) => <g key={p.a}><line x1={p.x} x2={X(p.z)} y1={mid} y2={mid} stroke="var(--line)" strokeWidth={10} />{p.fork >= 0 && <circle cx={p.x} cy={mid} r={7} fill="#fff" stroke="var(--line)" strokeWidth={4} />}</g>)}
      {cross && welds([drop(X(cross.at), mid)], 6)}
      {/* 路線代號牌：官方路線圖放在路線的兩端。中間的支線終點不放，免得兩條支線看起來連在一起 */}
      {theme.endTag && [X(0) - w / 2 - 13, X(n - 1) + w / 2 + 13].map((x) => <g key={x} aria-hidden="true"><rect x={x - 10} y={mid - 11} width={20} height={22} rx={3.5} fill={tag.color} /><text x={x} y={mid + 4.6} textAnchor="middle" fontSize={tag.code.length > 1 ? 11.5 : 13.5} fontWeight={800} fill={tag.ink}>{tag.code}</text></g>)}
      {/* 開場說明要照亮的範圍：車站與下方的人潮 */}
      {line.stations.map((_, i) => <rect key={i} data-spot={i} x={X(i) - step / 2} y={mid - 21} width={step} height={platY + 50 - mid} fill="none" pointerEvents="none" />)}
      {line.stations.map((s, i) => {
        const end = theme.stationBox.end && isEnd(line, i);
        return (
          <g key={i} className="st" aria-label={s.name} {...activate((el) => onPick({ kind: 'station', i }, el))}>
            <rect x={X(i) - 20} y={mid - 21} width={40} height={42} fill="transparent" />
            <rect x={X(i) - w / 2} y={mid - h / 2} width={w} height={h} rx={r} fill={end ? 'var(--line)' : '#fff'} stroke="var(--line)" strokeWidth={stroke} />
            <text textAnchor="middle" fontSize={12} fontWeight={700} fill={end ? 'var(--on-line)' : '#111'}>
              <tspan x={X(i)} y={mid - 2}>{line.code}</tspan><tspan x={X(i)} y={mid + 10.5}>{s.code}</tspan>
            </text>
          </g>
        );
      })}
    </>;
  } else if (mode === 'system') {
    const row = new Map(bands.map((b, k) => [b.k, k])), Y = (k: number) => lineTop + k * (BH + GAP) + BH / 2;
    trainY = (id) => { const b = bands.findIndex((x) => x.s.id === id); return b < 0 ? -99 : Y(b); };
    body = <>
      {bands.map(({ s }, k) => (starts.length > 0 || s.from > 0 || s.to < n - 1) && pieces.map((p) => <line key={s.id + p.a} x1={p.x} x2={X(p.z)} y1={Y(k)} y2={Y(k)} stroke="#BBB" strokeWidth={1.5} strokeDasharray="2 5" />))}
      {bands.map(({ s }, k) => runsOf(s).map((r) => <rect key={s.id + r.x} x={r.x} y={lineTop + k * (BH + GAP)} width={r.end - r.x} height={BH} fill={s.color} />))}
      {bands.map(({ s }, k) => s.pattern && runsOf(s).map((r) => <line key={s.id + r.x} x1={r.x} x2={r.end} y1={Y(k)} y2={Y(k)} stroke="#fff" strokeWidth={s.pattern === 'stripe' ? 3 : 4.5} strokeLinecap="round" strokeDasharray={s.pattern === 'dot' ? '0.01 13' : undefined} />))}
      {/* 直通車的色帶繼續延伸到另一條線，不在這裡折返 */}
      {cross && (() => { const k = bands.findIndex((b) => b.s.id === THRU), y = Y(k); return k < 0 || !thru ? welds([`M${linkX} ${lineTop + bodyH - 1}V${linkY - 12}`], 6) : <>{welds([drop(linkX + 14, y)], 7)}<rect x={linkX + 11} y={y - BH / 2} width={X(cross.at) - linkX - 11} height={BH} fill={thru.color} />{thru.pattern && <line x1={linkX + 11} x2={X(cross.at)} y1={y} y2={y} stroke="#fff" strokeWidth={thru.pattern === 'stripe' ? 3 : 4.5} strokeLinecap="round" strokeDasharray={thru.pattern === 'dot' ? '0.01 13' : undefined} />}</>; })()}
      {line.stations.map((_, i) => {
        const on = bands.map((b, k) => (stopsAt(b.s, i, line) ? k : -1)).filter((k) => k >= 0);
        if (!on.length) return null;
        const groups: number[][] = [];
        on.forEach((k) => { const l = groups.at(-1); if (l && l.at(-1) === k - 1) l.push(k); else groups.push([k]); });
        const end = on.some((k) => bands[k].s.from === i || bands[k].s.to === i);
        // 蓋住色帶的白色站框：框到的車種就是有停。最下面一框連著車站編號
        if (frame) {
          const low = groups.at(-1)!.at(-1)!, joined = !bands.some((b, k) => k > low && within(b.s, i, line)), y = lineTop + bands.length * (BH + GAP) + 13;
          return <g key={i}>
            {groups.length > 1 && <line x1={X(i)} x2={X(i)} y1={Y(on[0])} y2={Y(low)} stroke="#717071" strokeWidth={3} />}
            {groups.map((g, k) => { const a = Y(g[0]) - BH / 2 - 1; return <rect key={g[0]} x={X(i) - 11} y={a} width={22} height={(joined && k === groups.length - 1 ? y + 4 : Y(g.at(-1)!) + BH / 2 + 1) - a} rx={2} fill="#fff" stroke="#717071" strokeWidth={2} />; })}
            <text x={X(i)} y={y} textAnchor="middle" fontSize={12} fontWeight={700} fill="#111">{line.stations[i].code}</text>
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
      {tools.has('stops') && bands.map(({ s, k }) => line.stations.map((st, i) => {
        if (inner && (i <= s.from || i >= s.to)) return null;
        if (starts.length && !linked(line, i, s.to)) return null; // 另一條支線的站：要換支線，用下面的起訖站
        if (s.link && i <= s.from) return null; // 直通車在跨線站固定停車，也不開往另一頭
        const on = stopsAt(s, i, line), least = on && line.stations.filter((_, k) => stopsAt(s, k, line)).length <= 2;
        const label = least ? `${s.name}至少要停兩站` : on ? `${s.name}取消停靠${st.name}` : `${s.name}停靠${st.name}`;
        return (
          <rect key={`${s.id}-${i}`} className="hit" x={X(i) - step / 2} y={lineTop + row.get(k)! * (BH + GAP) - 1} width={step} height={BH + GAP}
            aria-label={label} aria-pressed={on} {...activate(() => onToggleStop(k, i))}>
            <title>{label}</title>
          </rect>
        );
      }))}
      {/* 走哪一條軌道 */}
      {onLane && !inner && tools.has('stops') && bands.flatMap(({ s, k }) => laneSpots(s, line, plan.hardware.platform).map((p) => {
        const y = Y(row.get(k)!), x = (X(p.a) + X(p.b)) / 2, label = laneLabel(s.name, p, line, plan.hardware.platform);
        return <g key={`${s.id}-lane${p.a}`} className={`lane ${p.fast ? 'fast' : ''}`} aria-label={label} aria-pressed={p.fast} {...activate(() => onLane(k, p.stations, !p.fast))}><title>{label}</title><rect className="hit" x={X(p.a) + 9} y={y - (BH + GAP) / 2} width={X(p.b) - X(p.a) - 18} height={BH + GAP} /><rect x={x - 11} y={y - 7} width={22} height={14} rx={2} /><text x={x} y={y + 4.3} textAnchor="middle">{p.fast ? '快' : '慢'}</text></g>;
      }))}
    </>;
  } else {
    const d = TRACK.main;
    const rail = (a: number, b: number, c: number, e: number, col = '#000', w = 3) => <path d={`M${a} ${b}L${c} ${e}`} stroke={col} strokeWidth={w} fill="none" />;
    body = <>
      {pieces.map((p) => <g key={p.a}>{rail(p.x, mid - d, X(p.z), mid - d, 'var(--line)', 7)}{rail(p.x, mid + d, X(p.z), mid + d, 'var(--line)', 7)}{p.fork >= 0 && <circle cx={p.x} cy={mid} r={5} fill="#fff" stroke="var(--line)" strokeWidth={3} />}</g>)}
      {/* 端點站後方的尾軌：掉頭，也停預備車 */}
      {[[X(0), -1], ...leavesOf(line).map((i) => [X(i), 1])].map(([a, m]) => <path key={a} d={`M${a} ${mid - d}L${a + m * 12} ${mid}H${a + m * 37}M${a} ${mid + d}L${a + m * 12} ${mid}`} fill="none" stroke="#000" strokeWidth={3} />)}
      {/* 增建的軌道：相鄰兩段都有時，經過車站也不匯回正線 */}
      {plan.hardware.quad.map((i) => [-1, 1].map((m) => {
        const q = plan.hardware.quad, y = mid + m * d, o = m * TRACK.loop, a = SX(i) + TRACK.quad, z = X(i + 1) - TRACK.quad;
        return <path key={`${i}${m}`} d={`${q.includes(i - 1) && !starts.includes(i + 1) ? `M${SX(i)} ${y + o}` : `M${a} ${y}l${TRACK.ramp} ${o}`}${q.includes(i + 1) && !starts.includes(i + 2) ? `H${X(i + 1)}` : `H${z - TRACK.ramp}l${TRACK.ramp} ${-o}`}`} fill="none" stroke="var(--line)" strokeWidth={5} />;
      }))}
      {/* 跨線橫渡線：上下兩股都接得到，上方那一股要穿過下方正線 */}
      {cross && welds([drop(X(cross.at) - 2, mid + d), `M${X(cross.at) - (plan.hardware.long ? 12 : 7)} ${mid - d}L${linkX} ${mid + d + 6}V${linkY - 12}`], 4)}
      {/* 正線的固定行駛方向 */}
      <path d={line.stations.map((_, i) => `M${X(i) + 2} ${mid - keep * d - 2.5}l-3 2.5l3 2.5M${X(i) - 2} ${mid + keep * d - 2.5}l3 2.5l-3 2.5`).join('')} fill="none" stroke="#fff" strokeWidth={1.6} />
      {line.stations.map((s, i) => {
        const g = plan.hardware.points[i], c = SX(i) + step / 2, a = SX(i) + TRACK.siding, z = SX(i) + step - TRACK.siding;
        return (
          <g key={i}>
            {plan.hardware.passing.includes(i) && [-1, 1].map((m) => <path key={m} d={`M${X(i) - TRACK.loopHalf} ${mid + m * d}l${TRACK.ramp} ${m * TRACK.loop}h${2 * (TRACK.loopHalf - TRACK.ramp)}l${TRACK.ramp} ${-m * TRACK.loop}`} fill="none" stroke="#000" strokeWidth={3.5} />)}
            {plan.hardware.depot.includes(i) && <g fill="none" stroke="#000" strokeWidth={2.5}>
              {/* 出入線同時接上下兩條正線，兩個方向的車都能進出 */}
              <path d={`M${X(i) + TRACK.depot.x} ${mid - d}V${mid + TRACK.depot.y}H${X(i) + 11}`} />
              <path d={`M${X(i) - 12} ${mid + 46}V${mid + 32}L${X(i)} ${mid + 26}L${X(i) + 12} ${mid + 32}V${mid + 46}Z`} fill="#000" />
              <path d={`M${X(i) - 7} ${mid + 37}h14M${X(i) - 7} ${mid + 42}h14`} stroke="#fff" strokeWidth={1.8} />
            </g>}
            <rect x={X(i) - (plan.hardware.long ? 16 : 11)} y={mid - 5} width={plan.hardware.long ? 32 : 22} height={10} rx={2} fill="#222" />
            {(plan.hardware.platform.includes(i) || (plan.hardware.quad.includes(i - 1) && plan.hardware.quad.includes(i) && !line.slowOnly?.some((l) => l.includes(i)))) && [-1, 1].map((m) => <rect key={m} x={X(i) - 13} y={mid + m * (d + TRACK.loop + 6) - 3} width={26} height={6} rx={2} fill="#222" />)}
            {(g === '/' || g === 'x') && rail(c - 8, mid + keep * d, c + 8, mid - keep * d)}
            {(g === '\\' || g === 'x') && rail(c - 8, mid - keep * d, c + 8, mid + keep * d)}
            {g === 'siding' && <path d={`M${a} ${mid - d}L${a + 7} ${mid}H${z - 7}L${z} ${mid - d}M${a} ${mid + d}L${a + 7} ${mid}M${z - 7} ${mid}L${z} ${mid + d}`} fill="none" stroke="#000" strokeWidth={3} />}
            <rect className="hit" data-at={i} data-hint={plan.hardware.passing[0] === i ? 'loop' : undefined} x={X(i) - 12} y={mid - 29} width={24} height={78} rx={5} aria-label={`${s.name}設備`} {...activate((el) => onPick({ kind: 'station', i }, el))}><title>{s.name}</title></rect>
            {i < n - 1 && (tools.has('gear') || tools.has('works')) && <rect className="hit" data-hint={i === 16 ? 'section' : undefined} x={SX(i) + 12} y={mid - 29} width={step - 24} height={58} rx={5} aria-label={`${line.stations[parentOf(line, i + 1)].name}到${line.stations[i + 1].name}設備`} {...activate((el) => onPick({ kind: 'gear', i }, el))}><title>{`${line.stations[parentOf(line, i + 1)].name} ─ ${line.stations[i + 1].name}`}</title></rect>}
          </g>
        );
      })}
    </>;
  }

  const latest = useRef(trainY);
  latest.current = trainY;
  const yOf = useCallback((id: string) => latest.current(id), []);
  // 撞線的位置，兩個方向一起標
  const hits = new Map<number, number>();
  if (shown) for (const c of shown.result.conflicts) { const at = midOf(line, c.at, c.to); hits.set(at, (hits.get(at) ?? 0) + 1); }

  // 各區間混雜率：運行系統檢視逐車種列出，其他檢視只列最擠的車種
  const strips: { label: string; s: Plan['services'][number] | null; cells: ({ v: number; service: number } | null)[] }[] = [];
  if (showCrowd && shown && strip === 'crowd') {
    const crowd = (dir === line.peakDir ? shown.result.up : shown.result.down).crowd;
    if (mode === 'system') for (const { s, k } of bandOrder(shown.plan).slice(0, rows)) strips.push({ label: s.name, s, cells: crowd[k].map((v) => (v === null ? null : { v, service: k })) });
    else strips.push({
      label: '最擠車種', s: null,
      cells: Array.from({ length: n - 1 }, (_, i) => crowd.reduce<{ v: number; service: number } | null>((m, r, service) => (r[i] !== null && (!m || r[i]! > m.v) ? { v: r[i]!, service } : m), null)),
    });
  }
  // 停車時間：以目前編輯中的班表為準，所需秒數取自最近一次計算
  const dwells = showCrowd && strip === 'dwell' ? bands.map(({ s, k }) => {
    const old = shown?.plan.services.findIndex((x) => x.id === s.id) ?? -1;
    return { s, k, cells: line.stations.map((_, i) => {
      if (!stopsAt(s, i, line)) return null;
      const end = i === s.from || i === s.to, set = s.dwell?.[i] ?? shown?.plan.services[old]?.dwell?.[i] ?? paramsOf(line).dwell, need = old < 0 ? null : shown!.result.need[old][i];
      const wait = !end && !!shown?.result.trains.some((t) => t.service === old && t.run.some((r) => r.i === i && r.dep - r.arr > (shown.plan.services[old].dwell?.[i] ?? 0)));
      return { end, set, wait, short: need !== null && need > set ? need : 0 };
    }) };
  }) : [];
  const lacking = shown ? shortDwells(shown.plan, shown.result).length : 0;
  const H = surge ? platY + high + 20 + bar : crowdY + rows * (RH + 2) + 10;
  /** 路線檢視可以點列車 */
  const trainAt = (e: { clientX: number; clientY: number; currentTarget: Element }) => {
    if (!route) return null;
    const b = e.currentTarget.getBoundingClientRect(), x = (e.clientX - b.left) / z, y = (e.clientY - b.top) / z;
    if (Math.abs(y - trainY('')) > 15) return null;
    const near = daily.cars.filter((c) => c.ride.dir === dir).map((car) => ({ car, d: Math.abs(X(carPos(car, daily.time)) - x) })).sort((p, q) => p.d - q.d)[0];
    return near && near.d < 26 ? { car: near.car, rect: new DOMRect(b.left + X(carPos(near.car, daily.time)) * z - 18, b.top + trainY('') * z - 10, 36, 20) } : null;
  };
  return <>
    {up && <Beside id={up} onLine={onLine!} />}
    <div ref={box} className={`layers ${zoomable ? 'zoomable' : ''}`} style={{ width: W * z }}
      onPointerDown={zoomable ? drag : undefined} onClickCapture={zoomable ? (e) => { if (dragged.current) { dragged.current = false; e.stopPropagation(); } } : undefined}
      onMouseMove={route ? (e) => { e.currentTarget.style.cursor = trainAt(e) ? 'pointer' : ''; } : undefined}
      onClick={route ? (e) => { if ((e.target as Element).closest('.st,.mark')) return; const t = trainAt(e); if (t) onPick({ kind: 'train', car: t.car }, e.currentTarget, t.rect); } : undefined}>
    <svg className="lineview" width={W * z} height={H * z} viewBox={`0 0 ${W} ${H}`}>
      {ties}{labels}{forks}{body}{counts}
      {/* 不能通車的那一段：蓋淡，斷點打叉 */}
      {surge?.cut && mode === 'hard' && <g pointerEvents="none"><rect x={0} y={0} width={X(surge.cut.i) - step / 2} height={mid + 54} fill="#fff" fillOpacity={0.68} /><g transform={`translate(${X(surge.cut.i) - step / 2},${mid})`}><title>{surge.cut.why}</title><circle r={12} fill="#111" stroke="#fff" strokeWidth={2} /><path d="M-4.5 -4.5L4.5 4.5M4.5 -4.5L-4.5 4.5" stroke="#fff" strokeWidth={3} /></g></g>}
      {marks?.map((mark) => <g key={mark.i} data-hint={mark.site ? (mark.lit ? 'site' : undefined) : mark.stars ? undefined : 'mark'} className={`mark ${mark.site ? 'site' : mark.stars ? 'done' : ''}`} data-pop transform={`translate(${X(mark.i)},${markY})`} aria-label={`${line.stations[mark.i].name}：${mark.text}`} {...activate(mark.onOpen)}><title>{mark.text}</title>{mark.site ? <><rect x={-23} y={-11} width={46} height={22} /><text y={4.5} textAnchor="middle">{mark.text}</text></>
        : mark.stars ? <><rect x={-41} y={-14} width={82} height={28} rx={14} /><g transform="translate(-26,0) scale(.82)"><EventIcon id={mark.icon!} /></g>{[0, 1, 2].map((k) => <path key={k} className={`star ${k < mark.stars! ? 'on' : ''}`} transform={`translate(${-13 + k * 16},-8)`} d={STAR} />)}</>
          : <><circle r={17} /><EventIcon id={mark.icon!} /></>}</g>)}
      {cross && <LinkMark info={cross} at={`translate(${linkX},${linkY})`} onOpen={junction.onOpen} />}
      {[...hits].map(([at, c]) => <g key={at} className="clash" pointerEvents="none" transform={`translate(${X(at)},${mid})`}><circle r={22} /><rect x={-24} y={-43} width={48} height={18} rx={9} /><text y={-30} textAnchor="middle">撞線 {c}</text></g>)}
      {dwells.map(({ s, k, cells }, row) => {
        const y = crowdY + row * (RH + 2);
        return (
          <g key={s.id}>
            <Dot s={s} x={X(0) - step / 2 - 4} y={y + 11} />
            {cells.map((c, i) => c && (c.end
              ? <text key={i} x={X(i)} y={y + 15} textAnchor="middle" fontSize={12} fill="#5C5C5C">{s.link && i === s.from ? '直通' : '掉頭'}</text>
              : <g key={i} className="st" aria-label={`${s.name}在${line.stations[i].name}停 ${c.set} 秒${c.short ? `，需要 ${c.short} 秒` : ''}`} {...activate((el) => onPick({ kind: 'dwell', i, service: k }, el))}>
                <rect x={X(i) - step / 2 + 1} y={y} width={step - 2} height={RH} fill={c.short ? '#111' : '#EFEFEF'} />
                <text x={X(i)} y={y + 15} textAnchor="middle" fontSize={12} fontWeight={c.short ? 700 : 500} fill={c.short ? '#fff' : '#111'}>{c.short ? `${c.set}<${c.short}` : `${c.set}${c.wait ? '+' : ''}`}</text>
              </g>))}
          </g>
        );
      })}
      {strips.map((r, k) => (
        <g key={r.label + k}>
          {r.s && <Dot s={r.s} x={X(0) - 18} y={crowdY + k * (RH + 2) + 11} />}
          {r.cells.map((c, i) => c && (() => {
            const { fill, text } = crowdShade(c.v), y = crowdY + k * (RH + 2);
            return (
              <g key={i} className="st" aria-label={`${r.label} ${line.stations[parentOf(line, i + 1)].name}到${line.stations[i + 1].name} ${Math.round(c.v)}%`} {...activate((el) => onPick({ kind: 'section', i, service: c.service }, el))}>
                <title>{`${Math.round(c.v)}%`}</title><rect className="cell" x={SX(i) + 1} y={y} width={step - 2} height={RH} style={{ fill, transitionDelay: `${(line.peakDir > 0 ? i : n - 2 - i) * 28}ms` }} />
                {!route && <text x={SX(i) + step / 2} y={y + 15.5} textAnchor="middle" fontSize={12} fontWeight={500} fill={text}>{Math.round(c.v)}</text>}
              </g>
            );
          })())}
        </g>
      ))}
    </svg>
    {(zoomable || (showCrowd && (!tight || tools.has('dwell')))) && <div className="stripbar" style={{ top: (surge ? platY + high + 22 : barY) * z }}><div>
      {showCrowd && tools.has('dwell') && !route && <span className="mini" role="group" aria-label="下方表格">
        <button aria-pressed={strip === 'crowd'} onClick={() => onStrip('crowd')}>混雜率</button>
        <button data-hint="dwell" aria-pressed={strip === 'dwell'} onClick={() => onStrip('dwell')}>停車時間</button>
      </span>}
      {showCrowd && strip === 'dwell' && <><span className="mute">單位：秒。{lacking ? '黑底是不夠上下車的站。' : '加號表示有列車在此待避，會停更久。'}</span>{lacking > 0 && <button className="txt" onClick={onFillDwell}>{lacking} 站改回自動</button>}</>}
      {showCrowd && strip === 'crowd' && <span className="mute">一個圓點約 {CROWD.perDot * (route ? AIRY : 1)} 人，<b>黑點是上不了車的人</b>。{route ? '色帶越深，那一段越擠。點列車或車站看細節。' : '格子裡是混雜率 %。'}</span>}
      {zoomable && <span className="zoom" role="group" aria-label="縮放路線" title="按住 Ctrl 滾動滑鼠也能縮放，拖曳可以左右移動">
        {spread > 1 && <><span className="mute">拖曳可以移動</span><button className="txt" onClick={() => zoomBy(1 / spread)}>還原</button></>}
        <button className="txt" aria-label="縮小" disabled={spread <= 1} onClick={() => zoomBy(1 / 1.3)}>−</button>
        <button className="txt" aria-label="放大" disabled={spread >= most} onClick={() => zoomBy(1.3)}>＋</button>
      </span>}
    </div></div>}
    <LiveLayer at={cross?.at} {...{ keep, W, H, dir, step, surge, n, z, high }} big={route} long={plan.hardware.long} x={X} y={yOf} top={platY} track={mode === 'hard' ? mid : null} />
    </div>
    {down && <Beside id={down} below onLine={onLine!} />}
  </>;
});
