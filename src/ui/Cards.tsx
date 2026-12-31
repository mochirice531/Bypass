import { Info } from './Info.tsx';
import { useMemo } from 'react';
import { parentOf } from '../core/route.ts';
import { sectionFlow } from '../core/demand.ts';
import { DWELL_RANGE, stopsOf } from '../core/edit.ts';
import type { Site } from '../core/evaluate.ts';
import { CROWD, type Car, crammed } from '../core/live.ts';
import { paramsOf } from '../core/params.ts';
import { meetings } from '../core/schedule.ts';
import type { Dir, Plan, Result, Service } from '../core/types.ts';
import type { Tool } from '../core/unlock.ts';
import type { PeriodId } from '../data/periods.ts';
import { live, useTime } from './clock.ts';
import { StationGear } from './Hardware.tsx';
import { useLine, useTheme } from './line.ts';
import { StationCard } from './StationCard.tsx';
import { fmt } from './text.ts';

export function StationInfo({ i, dir, plan, counts, transfer, far, site, hard, tools, left, shown, medals, onToggle, onPlatform }: { i: number; dir: Dir; plan: Plan; /** 這個小時各站進出的人數 */ counts: { inn: number[]; out: number[] }; transfer: number | null; far: string; /** 這一站是待避線的候選站 */ site?: Site; hard: boolean; tools: Set<Tool>; left: number; shown: { plan: Plan; result: Result } | null; medals: string[]; onToggle: () => void; onPlatform: () => void }) {
  const { line } = useLine(), bare = useTheme().unnumbered, s = line.stations[i];
  if (!hard && !site) return <StationCard {...{ line, i, dir }}>
    <div className="row"><span>進站</span><b style={{ color: 'var(--in)' }}>+{fmt(counts.inn[i])}</b></div>
    <div className="row"><span>出站</span><b>-{fmt(counts.out[i])}</b></div>
    {transfer !== null && <div className="row"><span>轉乘</span><b className="xfer">{fmt(transfer)}</b></div>}
    {medals.map((m) => <div key={m} className="row"><span>紀念章</span><b className="medal">{m}</b></div>)}
  </StationCard>;
  return <>
    <h2>{!bare && `${line.code}${s.code} `}{s.name}</h2><div className="mute">{s.en}</div>
    {site && <><div className="row tight"><span>蓋在這裡，撞線剩下</span><b className={site.left ? 'warn' : ''}>{site.left} 處</b></div>
      <div className="row tight"><span>最擠</span><b>{Math.round(site.peak)}%</b></div><div className="row tight"><span>{far}</span><b>{site.far.toFixed(1)} 分</b></div><hr /></>}
    <StationGear {...{ line, plan, i, tools, left }} meets={shown && shown.plan.hardware.platform.includes(i) ? meetings(shown.result.trains, i, paramsOf(line)).length : null} onPassing={onToggle} onPlatform={onPlatform} />
  </>;
}

export function DwellInfo({ i, service: s, shown, fixed, onSet, onAuto }: { /** 直通車的停車時間由系統決定，不能改 */ fixed?: boolean; i: number; service: Service; shown: { plan: Plan; result: Result } | null; onSet: (at: number[], v: number) => void; onAuto: () => void }) {
  const { line } = useLine(), name = (v: number) => line.stations[v].name, k = shown?.plan.services.findIndex((x) => x.id === s.id) ?? -1, set = shown?.plan.services[k]?.dwell?.[i] ?? paramsOf(line).dwell, manual = s.dwell?.[i] !== undefined, now = s.dwell?.[i] ?? set;
  const res = k < 0 ? null : shown!.result, need = res?.need[k][i] ?? null, { min, max, step } = DWELL_RANGE;
  const people = res ? Math.max(res.up.exchange[k][i], res.down.exchange[k][i]) : 0;
  const wait = res ? Math.max(0, ...res.trains.filter((t) => t.service === k).map((t) => { const x = t.run.find((y) => y.i === i); return x ? x.dep - x.arr - set : 0; })) : 0;
  return <>
    <h2>{s.name}・{name(i)}</h2>
    <div className="row"><span>停車時間 <Info>{fixed ? '直通車的停車時間由系統設為足夠上下車的秒數。' : '停得短，列車較快、較省車；停得太短，旅客來不及上下車。'}</Info></span>{fixed ? <b>{now} 秒</b> : <span className="step">
      <button aria-label="縮短 5 秒" disabled={now <= min} onClick={() => onSet([i], Math.max(min, now - step))}>−</button>
      <output>{now} 秒</output>
      <button aria-label="延長 5 秒" disabled={now >= max} onClick={() => onSet([i], Math.min(max, now + step))}>＋</button>
    </span>}</div>
    {need !== null && <div className="row"><span>上下車需要<small>較擁擠的方向，每班約 {fmt(people)} 人</small></span><b className={need > now ? 'warn' : ''}>{need} 秒</b></div>}
    {wait > 0 && <div className="row"><span>待避時最多再等</span><b>{fmt(wait)} 秒</b></div>}
    {!fixed && <div className="row"><button className="txt" onClick={() => onSet(stopsOf(s, line), now)}>每站都停 {now} 秒</button>{manual ? <button className="txt" onClick={onAuto}>改回自動</button> : <span className="mute">自動</span>}</div>}
  </>;
}

/** 動工前後的比較，直接寫在面板裡 */
export function Effect({ from, to, period }: { from: Result; to: Result | null; period: PeriodId }) {
  const level = useLine().levelOf(period);
  if (!to || to === from) return <div className="effect mute" role="status">{to ? '這項不影響班表。' : '正在計算效果。'}</div>;
  const rows = ([['撞線', from.conflicts.length, to.conflicts.length, ' 處', 0], ['最擠', from.peak?.value ?? 0, to.peak?.value ?? 0, '%', 0], ['等對向車', from.cross ?? 0, to.cross ?? 0, ' 分', 1], [level.far.label, from.farMin, to.farMin, ' 分', 1], [level.local.label, from.localMin, to.localMin, ' 分', 1]] as const)
    .map(([name, a, b, unit, d]) => ({ name, unit, a: a.toFixed(d), b: b.toFixed(d), better: b < a })).filter((x) => x.a !== x.b && (!to.conflicts.length || x.name === '撞線')); // 還有撞線時，其他數字沒有意義
  return <div className="effect" role="status"><h3>動工後</h3>{rows.length ? rows.map((x) => <div key={x.name}><span>{x.name}</span><span>{x.a} → <b className={x.better ? '' : 'warn'}>{x.b}{x.unit}</b></span></div>) : <span className="mute">混雜率與時間都沒變，現在的班表用不到它。</span>}</div>;
}

/** 點列車看到的內容，會跟著列車更新 */
export function TrainInfo({ car }: { car: Car }) {
  useTime();
  const { line } = useLine(), name = (v: number) => line.stations[v].name;
  const { ride, next, load } = car, end = ride.run.at(-1)!.i, stop = ride.run.slice(next).find((x) => x.stops), on = live.cars.includes(car);
  return <><h2>{ride.service.name}</h2><div className="mute">往{name(end)}</div>
    {on && stop ? <><div className="row"><span>下一站</span><b>{name(stop.i)}</b></div><div className="row"><span>車上</span><b>約 {fmt(Math.round(load / 10) * 10)} 人</b></div><div className="row"><span>擁擠程度</span><b>{Math.round(crammed(car) * CROWD.limit * 100)}%</b></div></> : <div className="row"><span>已到達終點</span></div>}</>;
}

/** 擠在這個區間的人，從哪裡來、到哪裡去 */
export function SectionInfo({ i, dir, od, service, crowd }: { i: number; dir: Dir; od: number[][]; service: string; crowd: number | null }) {
  const { line } = useLine(), name = (v: number) => line.stations[v].name;
  const f = useMemo(() => sectionFlow(od, i, dir, line), [od, i, dir, line]);
  const top = (v: number[]) => v.map((x, k) => [x, k] as const).sort((a, b) => b[0] - a[0]).slice(0, 4);
  const u = parentOf(line, i + 1), [a, b] = dir > 0 ? [u, i + 1] : [i + 1, u];
  const list = (t: string, v: number[]) => <><h3>{t}</h3>{top(v).map(([x, k]) => <div key={k} className="row tight"><span>{name(k)}</span><b>{Math.round((x / f.total) * 100)}%</b></div>)}</>;
  return <><h2>{name(a)} → {name(b)}</h2><div className="mute">每小時 {fmt(f.total)} 人通過{crowd !== null && `，${service} ${Math.round(crowd)}%`}</div><div className="cols"><div>{list('從哪裡上車', f.from)}</div><div>{list('要去哪裡', f.to)}</div></div></>;
}
