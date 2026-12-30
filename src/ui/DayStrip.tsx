import { memo, useRef } from 'react';
import type { Dir } from '../core/types.ts';
import { DAY, HOURS, periodAt, PERIODS, type PeriodId } from '../data/periods.ts';
import { useLine } from './line.ts';
import { useDayTime } from './clock.ts';

/** 兩個方向在這個小時最擠的混雜率 */
export type Crowd = Record<'in' | 'out', number>;
interface Props {
  /** 每個小時一筆，還沒算好是 null */
  crowds: (Crowd | null)[];
  hour: number; dir: Dir;
  /** 編排班表時選的是時段，看路線時選的是小時 */
  whole: boolean;
  /** 班表不成立的時段 */
  bad: PeriodId[];
  /** 正在挑戰的時段 */
  goal: PeriodId | null;
  onPick: (hour: number) => void;
}
const SPAN = DAY.to - DAY.from;
const at = (hour: number) => ((hour - DAY.from) / SPAN) * 100;
/** 兩條線之間的色塊，分成兩個方向各自較擠的部分；相交處切開 */
function gaps(l: { x: number; a: number; b: number }[]) {
  const out: { key: keyof Crowd; points: string }[] = [], pt = (x: number, v: number) => `${x.toFixed(2)},${v.toFixed(1)}`;
  for (let i = 1; i < l.length; i++) {
    const p = l[i - 1], q = l[i], d = p.b - p.a, e = q.b - q.a; // y 越小越擠
    const add = (key: keyof Crowd, points: string[]) => out.push({ key, points: points.join(' ') });
    if (d * e >= 0) { add(d + e > 0 ? 'in' : 'out', [pt(p.x, p.a), pt(q.x, q.a), pt(q.x, q.b), pt(p.x, p.b)]); continue; }
    const f = d / (d - e), x = p.x + f * (q.x - p.x), y = p.a + f * (q.a - p.a);
    add(d > 0 ? 'in' : 'out', [pt(p.x, p.a), pt(x, y), pt(p.x, p.b)]); add(e > 0 ? 'in' : 'out', [pt(x, y), pt(q.x, q.a), pt(q.x, q.b)]);
  }
  return out;
}

/** 一整天的擁擠曲線：看得到傍晚人潮反向，也用來切換時段 */
export const DayStrip = memo(function DayStrip({ crowds, hour, dir, whole, bad, goal, onPick }: Props) {
  const def = useLine(), ways = def.heads ?? def.ways, box = useRef<HTMLDivElement>(null), now = periodAt(hour);
  const pick = (x: number) => { const b = box.current!.getBoundingClientRect(), h = Math.max(DAY.from, Math.min(DAY.to - 1, DAY.from + Math.floor(((x - b.left) / b.width) * SPAN))); onPick(whole ? periodAt(h).hour : h); };
  const grab = (e: React.PointerEvent) => {
    if (e.button) return;
    pick(e.clientX);
    const go = (v: PointerEvent) => pick(v.clientX), end = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  // 依這一天實際的高低縮放，才看得出兩個方向的差別
  const all = crowds.flatMap((c) => (c ? [c.in, c.out] : [])), low = Math.min(100, ...all) * 0.9, high = Math.max(110, ...all), y = (v: number) => 98 - ((v - low) / (high - low)) * 94;
  // 整天都算好才畫，免得連出不存在的線
  const spots = HOURS.flatMap((h, i) => { const c = crowds[i]; return c && all.length === HOURS.length * 2 ? [{ x: at(h + 0.5), a: y(c.in), b: y(c.out) }] : []; }), curve = (k: 'a' | 'b') => spots.map((p) => `${p.x.toFixed(2)},${p[k].toFixed(1)}`).join(' ');
  const c = crowds[hour - DAY.from], say = (v?: number) => (v === undefined ? '計算中' : `${Math.round(v)}%`);
  return (
    <div className={`day ${whole ? 'slim' : ''}`} data-hint="day" role="group" aria-label="一整天的擁擠程度">
      <div className="key">
        <span className={dir < 0 ? 'on' : ''}><i className="in" />{ways[1]}<b>{say(c?.in)}</b></span>
        <span className={dir > 0 ? 'on' : ''}><i className="out" />{ways[0]}<b>{say(c?.out)}</b></span>
      </div>
      <div className="plot" ref={box} onPointerDown={grab}>
        {PERIODS.map((p) => (
          <button key={p.id} style={{ left: `${at(p.from)}%`, width: `${at(p.to) - at(p.from)}%` }} aria-pressed={p.id === now.id} aria-label={`${p.name}，${p.from} 時到 ${p.to} 時${bad.includes(p.id) ? '，班表還不能開' : ''}`}
            onClick={(e) => { if (!e.detail) onPick(p.hour); }}>
            <span>{p.name}{bad.includes(p.id) ? <em className="bad">待修</em> : p.id === goal && <em>有要求</em>}</span>
          </button>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {gaps(spots).map((g, k) => <polygon key={k} className={g.key} points={g.points} />)}
          <line x1={0} x2={100} y1={y(100)} y2={y(100)} />
          <polyline className="out" points={curve('b')} /><polyline className="in" points={curve('a')} />
        </svg>
        <Now />
      </div>
    </div>
  );
});
function Now() { const t = useDayTime(); return <span className="at" style={{ left: `${at(t)}%` }}><small>{Math.floor(t)} 時</small></span>; }
