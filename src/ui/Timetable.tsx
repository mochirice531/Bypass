import { Info } from './Info.tsx';
import { useEffect, useRef, useState } from 'react';
import type { Departs, Dir, Line, Plan, Result, Service } from '../core/types.ts';
import { HOUR, PER_HOUR } from '../core/params.ts';
import { add, dirIndex, evenGap, MAX_DEPARTS, norm, perHour, remove, shift, widest } from '../core/timetable.ts';

/** 每小時的第幾分發車，例如「7 分 30 秒」。班表每小時重複，所以不寫幾點 */
export const at = (t: number) => `${Math.floor(t / 60)} 分${t % 60 ? ` ${t % 60} 秒` : ''}`;
type Shown = { plan: Plan; result: Result } | null;

/** 自動錯開後實際的發車時刻；還沒算完時先用設定值 */
export function actualDeparts(s: Service, shown: Shown): Departs {
  const k = shown?.plan.services.findIndex((x) => x.id === s.id) ?? -1;
  if (k < 0 || shown!.plan.services[k].departs !== s.departs || !s.auto) return s.departs;
  return ([1, -1] as Dir[]).map((dir) => shown!.result.trains.filter((t) => t.service === k && t.dir === dir).map((t) => norm(t.run[0].dep)).sort((a, b) => a - b)) as Departs;
}

export const isEven = (s: Service) => s.auto && s.departs[0].length === s.departs[1].length && s.departs.every((l) => evenGap(l) !== null);

/** 開幾班，例如「每小時 8 班」。寫多久一班的話，按 ＋ 數字反而變小 */
export const headway = (s: Service) => (isEven(s) ? `每小時 ${s.departs[0].length} 班` : '不等間隔');
const gapText = (s: Service) => (isEven(s) ? `每 ${Math.round((60 / s.departs[0].length) * 10) / 10} 分一班` : undefined);

/** 多久一班：按下立刻生效，兩個方向一起改成等間隔，由系統錯開 */
export function Headway({ service: s, hint, max = Infinity, onSet }: { service: Service; hint?: string; /** 每小時最多幾班 */ max?: number; onSet: (departs: Departs, auto: boolean) => void }) {
  const n = Math.max(s.departs[0].length, s.departs[1].length);
  const less = PER_HOUR.filter((x) => x < n).at(-1), more = PER_HOUR.find((x) => x > n && x <= max);
  return <span className="step">
    <button data-hint={`less-${s.id}`} aria-label={`${s.name}減少班次`} disabled={!less} onClick={() => onSet(perHour(less!), true)}>−</button>
    <output title={gapText(s)}>{headway(s)}</output>
    <button data-hint={hint ?? `more-${s.id}`} aria-label={`${s.name}增加班次`} disabled={!more} onClick={() => onSet(perHour(more!), true)}>＋</button>
  </span>;
}

const SNAP = 15;
interface Props { line: Line; service: Service; shown: Shown; onSet: (departs: Departs, auto: boolean) => void }

/** 一小時的時間軸：每班車是一個刻度，可拖動；細刻度是同方向經過起站的其他車 */
export function Timeline({ line, service: s, shown, onSet }: Props) {
  const now = actualDeparts(s, shown), k = shown?.plan.services.findIndex((v) => v.id === s.id) ?? -1;
  const [sel, setSel] = useState<{ d: 0 | 1; t: number } | null>(null), [drag, setDrag] = useState<{ d: 0 | 1; t: number; to: number } | null>(null);
  const tracks = useRef<(HTMLDivElement | null)[]>([]), moved = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { root.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const name = (i: number) => line.stations[i].name;
  const put = (d: 0 | 1, l: number[]) => onSet((d ? [now[0], l] : [l, now[1]]) as Departs, false);
  const timeAt = (d: 0 | 1, x: number) => { const b = tracks.current[d]!.getBoundingClientRect(); return Math.max(0, Math.min(HOUR - SNAP, Math.round((((x - b.left) / b.width) * HOUR) / SNAP) * SNAP)); };
  const bad = (d: number, t: number) => k >= 0 && shown!.result.conflicts.some((c) => [c.a, c.b].some((z) => { const tr = shown!.result.trains[z]; return tr.service === k && dirIndex(tr.dir) === d && norm(tr.run[0].dep) === t; }));
  const chosen = sel && now[sel.d].includes(sel.t) ? sel : null;
  const nudge = (d: 0 | 1, t: number, by: number) => { const l = shift(now[d], t, by), to = l.find((x) => !now[d].includes(x)); if (to !== undefined) { put(d, l); setSel({ d, t: to }); } };
  const drop = (d: 0 | 1, t: number) => { put(d, remove(now[d], t)); setSel(null); };
  const insert = (d: 0 | 1, t: number) => { if (now[d].length < MAX_DEPARTS && !now[d].includes(t)) { put(d, add(now[d], [t])); setSel({ d, t }); } };
  const grab = (e: React.PointerEvent, d: 0 | 1, t: number) => {
    if (e.button) return;
    const x0 = e.clientX; let to = t;
    moved.current = false;
    const go = (ev: PointerEvent) => { if (!moved.current && Math.abs(ev.clientX - x0) < 4) return; moved.current = true; to = timeAt(d, ev.clientX); setDrag({ d, t, to }); };
    const end = (ev: PointerEvent) => {
      removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      setDrag(null);
      if (ev.type === 'pointerup' && moved.current && to !== t && !now[d].includes(to)) { put(d, add(remove(now[d], t), [to])); setSel({ d, t: to }); }
    };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  const others = (d: 0 | 1) => {
    const dir: Dir = d ? -1 : 1, from = d ? s.to : s.from;
    return shown ? shown.result.trains.flatMap((t) => { const x = t.service !== k && t.dir === dir ? t.run.find((r) => r.i === from) : null; return x ? [{ t: norm(x.dep), color: shown.plan.services[t.service].color }] : []; }) : [];
  };
  return (
    <div className="timeline" ref={root}>
      {([1, 0] as const).map((d) => (
        <div key={d} className="lane">
          <span>往{name(d ? s.from : s.to)}<small>{now[d].length} 班</small></span>
          <div className="track" ref={(el) => { tracks.current[d] = el; }} title="點空白處加一班" onClick={(e) => { if (e.target === e.currentTarget) insert(d, timeAt(d, e.clientX)); }}>
            {others(d).map((o, n) => <i key={n} style={{ left: `${o.t / 36}%`, background: o.color }} />)}
            {now[d].map((t) => {
              const live = drag?.d === d && drag.t === t ? drag.to : t;
              return <button key={t} style={{ left: `${live / 36}%`, background: bad(d, t) ? '#111' : s.color }} aria-pressed={chosen?.d === d && chosen.t === t}
                aria-label={`往${name(d ? s.from : s.to)} ${at(live)}${bad(d, t) ? '，撞線' : ''}`} onPointerDown={(e) => grab(e, d, t)}
                onClick={() => { if (!moved.current) setSel(chosen?.d === d && chosen.t === t ? null : { d, t }); }}
                onKeyDown={(e) => { const by = e.key === 'ArrowLeft' ? -SNAP : e.key === 'ArrowRight' ? SNAP : 0; if (by) { e.preventDefault(); nudge(d, t, by); } if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); drop(d, t); } }} />;
            })}
          </div>
        </div>
      ))}
      <div className="lane axis"><span>每小時重複</span><div>{[0, 10, 20, 30, 40, 50, 60].map((m) => <em key={m} style={{ left: `${m / 0.6}%` }}>{m} 分</em>)}</div></div>
      <div className="edit">
        {drag ? <b>{at(drag.to)}</b> : chosen ? <>
          <b>{at(chosen.t)}</b>
          <span className="step"><button aria-label="提早 15 秒" onClick={() => nudge(chosen.d, chosen.t, -SNAP)}>−</button><button aria-label="延後 15 秒" onClick={() => nudge(chosen.d, chosen.t, SNAP)}>＋</button></span>
          <button className="txt quiet cut" onClick={() => drop(chosen.d, chosen.t)}>刪除</button>
        </> : <><span className="mute">拖動刻度改時刻{[0, 1].some((d) => now[d].some((t) => bad(d, t))) && '，黑色是撞線的班次'}</span><Info>點空白處加一班。</Info>
          <button className="txt" onClick={() => insert(1, widest(now[1]))}>加一班</button></>}
        {!isEven(s) && <button className="txt quiet" onClick={() => { setSel(null); onSet(perHour(Math.max(1, now[0].length, now[1].length)), true); }}>恢復等間隔</button>}
      </div>
    </div>
  );
}
