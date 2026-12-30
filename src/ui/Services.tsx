import { useRef, useState, type ReactNode } from 'react';
import { above, linked, onRoute } from '../core/route.ts';
import type { Line, Plan, Result, Service } from '../core/types.ts';
import { paramsOf } from '../core/params.ts';
import { paint } from './text.ts';
import { laneParts, MAX_SERVICES, move, NAME_MAX, rename, setEnd, setLane } from '../core/edit.ts';
import { missingTurns, turnAt } from '../core/hardware.ts';
import type { Tool } from '../core/unlock.ts';
import { tripTime } from '../core/schedule.ts';
import type { Template } from '../data/line.ts';
import { useLine } from './line.ts';
import { trackDrag } from './drag.ts';
import { kindsIn } from '../core/mates.ts';
import { withService } from '../core/services.ts';
import { ownRate, setRate, withoutService } from '../core/day.ts';
import { periodOf, type PeriodId } from '../data/periods.ts';
import { bandOrder } from './LineView.tsx';
import { perHour } from '../core/timetable.ts';
import { Headway, headway, isEven, Timeline } from './Timetable.tsx';
import { CarsPanel, lengthText } from './Cars.tsx';
import { play } from './sound.ts';

/** 排序用：停得越少越前面，區間車在最後 */
const fast = (s: { skip: number[] }, id: string) => (id === 'short' ? -1 : s.skip.length);
/** 拆成兩半的車，加開時只列一個：急行（羽田側）＋急行（横浜側）→ 急行（羽田 ⇄ 横浜） */
const both = (a: string, b: string) => { const side = (s: string) => /（(.+?)側?）/.exec(s)?.[1] ?? s; return `${a.replace(/（.*/, '')}（${side(a)} ⇄ ${side(b)}）`; };
export type Edit = (fn: (p: Plan) => Plan, replace?: boolean) => void;

/** 點名稱就能改。Enter 或點別處完成，Esc 取消 */
export function NameField({ service: s, onName }: { service: Service; onName: (text: string) => void }) {
  const [text, setText] = useState<string | null>(null), quit = useRef(false);
  if (text === null) return <button className="nm" aria-label={`${s.name}改名`} title="點一下改名" onClick={() => { quit.current = false; setText(s.name); }}><b>{s.name}</b><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13l.7-3L11 2.700l2.300 2.300L6 12.300zM9.500 4.200l2.300 2.300" /></svg></button>;
  return <input className="nm" aria-label="運行系統的名稱" value={text} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)}
    onBlur={() => { if (!quit.current) onName(text); setText(null); }}
    onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Escape') quit.current = true; if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }} maxLength={NAME_MAX} />;
}

interface Props {
  line: Line; plan: Plan; shown: { plan: Plan; result: Result } | null; tools: Set<Tool>; edit: Edit;
  selected: string; onSelect: (id: string) => void; timing: string | null; onTiming: (id: string | null) => void;
  /** 臨時班表：平常的班表。只能改班距、停靠站與停開，不能改起訖站或加新的車種 */
  daily?: Plan;
  /** 共用軌道的線，正在看開往哪一站的那一條；其他的車種變淡，照樣能改 */ focus?: number | null;
  /** 固定排在最後的一列：直通車不在這條線自己的班表裡 */ tail?: ReactNode;
}

/** 運行系統的編排：每種車一列。平常班表與疏運的臨時班表共用 */
export function ServicePanel({ line, plan, shown, tools, edit, selected, onSelect, timing, onTiming, daily, tail, focus = null }: Props) {
  /** 車種多的路線，每種車各一個按鈕 */
  const def = useLine(), kinds = Object.keys(def.templates).sort((a, b) => fast(def.templates[b as Template], b) - fast(def.templates[a as Template], a)) as Template[], many = kinds.length > 3, rows = useRef<HTMLDivElement>(null), name = (i: number) => line.stations[i].name, lost = missingTurns(line, plan);
  const set = (k: number, patch: Partial<Service>) => { const s = plan.services[k], n = patch.departs ? patch.departs[0].length - s.departs[0].length : 0; play(n > 0 ? 'more' : n < 0 ? 'less' : 'tap'); edit((p) => ({ ...p, services: p.services.map((s, i) => (i === k ? { ...s, ...patch } : s)) })); };
  const drop = (s: Service) => { play('less'); edit((p) => withoutService(p, s.id)); if (selected === s.id) onSelect(plan.services.find((v) => v.id !== s.id && v.id !== s.mate)!.id); };
  const add = (type: Template) => { const { id } = withService(def, plan, type); play('more'); edit((p) => withService(def, p, type).plan); onSelect(id); };
  /** 拖動把手排序；放開前的移動合併成一步 */
  const drag = (e: React.PointerEvent, id: string) => {
    if (e.button) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus();
    onSelect(id);
    let moved = false;
    trackDrag((ev) => {
      const els = [...rows.current!.querySelectorAll<HTMLElement>('.svc[data-id]')], from = els.findIndex((x) => x.dataset.id === id);
      let to = from;
      els.forEach((x, k) => { const b = x.getBoundingClientRect(), mid = b.top + b.height / 2; if (k < from && ev.clientY < mid) to = Math.min(to, k); if (k > from && ev.clientY > mid) to = Math.max(to, k); });
      if (from < 0 || to === from) return;
      edit((p) => ({ ...p, services: move(p.services, p.services.findIndex((s) => s.id === id), to) }), moved);
      moved = true;
    });
  };
  const off = daily?.services.filter((s) => !plan.services.some((v) => v.id === s.id)) ?? [];
  return (
    <div ref={rows}>
      {bandOrder(plan).map(({ s, k }) => {
        const opt = (side: 'from' | 'to', ok: (i: number) => boolean) => line.stations.map((_, i) => i).filter((i) => i === s[side] || (ok(i) && turnAt(line, plan.hardware, i, side, side === 'from' ? s.to : s.from))).map((i) => <option key={i} value={i}>{name(i)}</option>);
        return (
          <div key={s.id} data-id={s.id} className={`svc ${s.id === selected ? 'sel' : ''} ${focus === null || onRoute(line, s, focus) ? '' : 'pale'}`} onClick={() => onSelect(s.id)}>
            <button className="grip" aria-label={`${s.name}排序，用上下方向鍵移動`} title="拖動排序" onPointerDown={(e) => drag(e, s.id)}
              onKeyDown={(e) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d) { e.preventDefault(); edit((p) => { const l = move(p.services, k, k + d); return l === p.services ? p : { ...p, services: l }; }); } }}>
              <svg viewBox="0 0 12 18" aria-hidden="true"><path d="M2 4h8M2 9h8M2 14h8" /></svg>
            </button>
            <i style={{ background: paint(s) }} />{daily ? <b>{s.name}</b> : <NameField service={s} onName={(text) => edit((p) => { const services = rename(p.services, s.id, text); return services === p.services ? p : { ...p, services }; })} />}
            {s.mate ? <span className={tools.has('stops') && !daily ? 'ends' : undefined} title={`在${name(s.from)}換方向，接著開${plan.services.find((v) => v.id === s.mate)?.name ?? '另一半'}`}><span>{name(s.from)}</span><span aria-hidden="true">⇄</span>{tools.has('stops') && !daily ? <select aria-label={`${s.name}訖站`} value={s.to} onChange={(e) => set(k, setEnd(s, 'to', +e.target.value, line))}>{opt('to', (i) => i > s.from && linked(line, i, s.to))}</select> : name(s.to)}</span> : tools.has('stops') && !daily ? <span className="ends" data-hint={`ends-${s.id}`}>
              <select aria-label={`${s.name}起站`} value={s.from} onChange={(e) => set(k, setEnd(s, 'from', +e.target.value, line))}>{opt('from', (i) => i !== s.to && above(line, i, s.to))}</select>
              <span aria-hidden="true">⇄</span>
              <select aria-label={`${s.name}訖站`} value={s.to} onChange={(e) => set(k, setEnd(s, 'to', +e.target.value, line))}>{opt('to', (i) => i > s.from && (linked(line, i, s.from) || line.parent !== undefined))}</select>
            </span> : <span>{name(s.from)} ⇄ {name(s.to)}</span>}
            <span className="tt"><Headway service={s} onSet={(departs, auto) => set(k, { departs, auto })} />{tools.has('times') && !s.mate && <button className="txt" aria-expanded={timing === s.id} aria-label={`${s.name}時刻`} onClick={() => onTiming(timing === s.id ? null : s.id)}>時刻</button>}{line.cars && !daily && <button className="txt len" aria-expanded={timing === `${s.id}:cars`} aria-label={`${s.name}的長度，現在 ${lengthText(line, s)}`} title="改長度、加掛與讓路的站" onClick={() => onTiming(timing === `${s.id}:cars` ? null : `${s.id}:cars`)}>長度 {lengthText(line, s)}</button>}</span>
            {lost.some((x) => x.service === k) ? <span className="warn">{lost.filter((x) => x.service === k).map((x) => name(x.station)).join('、')}無法掉頭</span> : <span className="mute">單程約 {Math.round(tripTime(line, { ...s, dwell: { ...shown?.plan.services.find((v) => v.id === s.id)?.dwell, ...s.dwell } }, paramsOf(line)) / 60)} 分{shown?.result.across && s.mate && s.mate > s.id ? `，${Math.round(shown.result.across.direct / 10) * 10} 人不必換車` : ''}</span>}
            {kindsIn(plan.services) > 1 && <button className="txt quiet cut" aria-label={`${s.name}${daily ? '停開' : '刪除'}`} onClick={(e) => { e.stopPropagation(); drop(s); }}>{daily ? '停開' : '刪除'}</button>}
            {line.cars && !daily && timing === `${s.id}:cars` && <CarsPanel line={line} plan={plan} service={s} onSet={(next) => { play('tap'); edit((p) => ({ ...p, services: p.services.map((v) => (v.id === s.id ? next : v)) })); }} />}
            {!daily && tools.has('stops') && s.id === selected && laneParts(s, line, plan.hardware.platform).length > 0 && <div className="lanes"><span className="mute">走快車軌</span>{laneParts(s, line, plan.hardware.platform).map((x) => <button key={x.from} aria-pressed={x.fast} onClick={(e) => { e.stopPropagation(); play('tap'); set(k, setLane(s, x.stations, !x.fast, line, plan.hardware.platform)); }}>{name(x.from)} ─ {name(x.to)}</button>)}</div>}
            {timing === s.id && !s.mate && tools.has('times') && <Timeline line={line} service={s} shown={shown} onSet={(departs, auto) => set(k, { departs, auto })} />}
          </div>
        );
      })}
      {off.map((s) => <div key={s.id} className="svc off"><span /><i style={{ background: paint(s) }} /><b>{s.name}</b><span>{name(s.from)} ⇄ {name(s.to)}</span><span className="mute">這次停開</span><span /><button className="txt" aria-label={`${s.name}恢復行駛`} onClick={() => { play('tap'); edit((p) => ({ ...p, services: daily!.services.flatMap((v) => p.services.find((x) => x.id === v.id) ?? (v.id === s.id || v.id === s.mate ? v : [])) })); }}>恢復行駛</button></div>)}
      {tail}
      {!daily && kindsIn(plan.services) < MAX_SERVICES && <div className="bar">
        {many ? <><span className="mute">加開</span>{kinds.filter((t) => !(def.templates[t].mate! < t) && !plan.services.some((s) => s.id.replace(/\d+$/, '') === t)).map((t) => { const v = def.templates[t], label = v.mate ? both(v.name, def.templates[v.mate as Template].name) : v.name; return <button key={t} className="txt kind" aria-label={`加開${label}`} title={v.mate ? `${def.terms?.[v.name]}。兩半一起加` : def.terms?.[v.name]} onClick={() => add(t)}><i style={{ background: paint(v) }} />{label}</button>; })}</> : <>
          <button className="txt" data-hint="add-short" onClick={() => add('short')}>加開區間車</button>
          {tools.has('express') && !line.single && <button className="txt" data-hint="add-express" onClick={() => add('express')}>加開快車</button>}
          {!plan.services.some((s) => s.id.startsWith('full')) && <button className="txt" data-hint="add-full" onClick={() => add('full')}>加開全程車</button>}
        </>}
      </div>}
      {!daily && def.terms && <details className="terms"><summary>每種車停哪些站</summary><dl>{kinds.map((t) => { const v = def.templates[t]; return <div key={t}><dt><i style={{ background: paint(v) }} /><span lang="ja">{v.name}</span></dt><dd>{def.terms![v.name]}</dd></div>; })}</dl></details>}
    </div>
  );
}

/** 早尖峰以外的時段：只能改多久一班。沒有改的車種沿用早尖峰，早尖峰一改就跟著變 */
export function PeriodPanel({ line, plan, id, open, edit, selected, onSelect, tail, focus = null }: { tail?: ReactNode; focus?: number | null; line: Line; plan: Plan; id: PeriodId; /** 已經開放調整 */ open: boolean; edit: Edit; selected: string; onSelect: (id: string) => void }) {
  const name = (i: number) => line.stations[i].name, set = (s: Service, n: number | null) => { play('tap'); edit((p) => setRate(p, id, s.id, n)); };
  const running = plan.services.filter((s) => ownRate(plan, id, s.id) !== 0).length, here = periodOf(id).name;
  return <div>{bandOrder(plan).map(({ s }, row) => {
    const own = ownRate(plan, id, s.id), off = own === 0, now: Service = own ? { ...s, departs: perHour(own), auto: true } : s;
    return <div key={s.id} className={`svc ${off ? 'off' : ''} ${s.id === selected ? 'sel' : ''} ${focus === null || onRoute(line, s, focus) ? '' : 'pale'}`} onClick={() => onSelect(s.id)}>
      <span /><i style={{ background: paint(s) }} /><b>{s.name}</b><span>{name(s.from)} ⇄ {name(s.to)}</span>
      <span className="tt">{off ? <span className="mute">停開</span> : open ? <Headway service={now} hint={row ? undefined : `more-${id}`} onSet={(departs) => set(s, isEven(s) && departs[0].length === s.departs[0].length ? null : departs[0].length)} /> : <span>{headway(now)}</span>}</span>
      <span className="mute">{own === undefined ? '沿用早尖峰' : `早尖峰${headway(s)}`}</span>
      {open && <span className="acts">{own !== undefined && <button className="txt quiet" aria-label={`${s.name}改回沿用早尖峰`} onClick={() => set(s, null)}>改回沿用</button>}{!off && running > 1 && <button className="txt quiet cut" aria-label={`${s.name}在${here}停開`} onClick={() => set(s, 0)}>停開</button>}</span>}
    </div>;
  })}{tail}</div>;
}
