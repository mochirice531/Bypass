import { Info } from './Info.tsx';
import { useEffect, useRef } from 'react';
import { carsOf, coupleSpots, longest, longestAt } from '../core/cars.ts';
import { stopsAt } from '../core/route.ts';
import type { Line, Plan, Service } from '../core/types.ts';
import './cars.css';

/** 「8 節」或「8＋4 節」 */
export const lengthText = (line: Line, s: Service) => `${carsOf(line, s)}${s.couple ? `＋${s.couple.cars}` : ''} 節`;

/** 一種車的長度、加掛的站，以及在哪裡讓快車先過 */
export function CarsPanel({ line, plan, service: s, onSet }: { line: Line; plan: Plan; service: Service; onSet: (next: Service) => void }) {
  const root = useRef<HTMLDivElement>(null), cars = line.cars!, own = carsOf(line, s), name = (i: number) => line.stations[i].name, top = Math.max(...cars.sizes);
  useEffect(() => { root.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const size = (n: number) => { const { couple, ...rest } = s; onSet(couple && n + couple.cars <= top ? { ...rest, cars: n, couple } : { ...rest, cars: n }); };
  /** 不能加掛的原因。這一列一直顯示，玩家才知道有這個選擇 */
  const spots = coupleSpots(line, s), shut = !spots.length ? `要開過${(cars.couple ?? []).map(name).join('或')}，而且停那一站，才能加掛。` : own + cars.add > top ? `已經是最長的 ${own} 節。先改成 ${top - cars.add} 節以下，才能在途中加掛 ${cars.add} 節。` : '', key = s.couple ? `${s.couple.at}:${s.couple.side}` : '';
  const join = (v: string) => { const { couple: _, ...rest } = s, [at, side] = v.split(':'); onSet(v ? { ...rest, couple: { at: +at, cars: cars.add, side: side as 'from' | 'to' } } : rest); };
  /** 停得下來讓路的站；沒有指定時由系統挑 */
  const loops = plan.hardware.passing.filter((i) => i > s.from && i < s.to && stopsAt(s, i, line)), on = (i: number) => !s.yields || s.yields.includes(i);
  const yields = (i: number) => { const l = loops.filter((v) => (v === i ? !on(v) : on(v))), { yields: _, ...rest } = s; onSet(l.length === loops.length ? rest : { ...rest, yields: l }); };
  const tight = cars.platforms.flatMap((m, i) => (stopsAt(s, i, line) && longestAt(line, s, i) > m ? [i] : [])), faster = plan.services.some((v) => v.id !== s.id && v.skip.length > s.skip.length);
  return <div className="lengths" ref={root}>
    <div><b>長度</b><span className="sizes" role="group" aria-label={`${s.name}的長度`}>{cars.sizes.map((n) => <button key={n} aria-pressed={n === own} onClick={() => size(n)}>{n} 節</button>)}</span>
      {tight.length > 0 ? <span className="warn">{name(tight[0])}{tight.length > 1 ? `等 ${tight.length} 站` : ''}的月台停不下 {longest(line, s)} 節</span> : <Info>越長載越多，也用掉越多車廂。{Math.min(...cars.platforms) < Math.max(...cars.platforms) ? `小站的月台只停得下 ${Math.min(...cars.platforms)} 節。` : `每一站的月台最長停 ${cars.platforms[0]} 節。`}</Info>}</div>
    {!!cars.couple?.length && !s.mate && <div><b>加掛</b><select aria-label={`${s.name}在哪裡加掛`} disabled={!!shut} value={key} onChange={(e) => join(e.target.value)}><option value="">全程一樣長</option>
      {spots.flatMap((i) => (['to', 'from'] as const).map((side) => <option key={`${i}${side}`} value={`${i}:${side}`}>{name(i)}到{name(side === 'to' ? s.to : s.from)}多掛 {cars.add} 節</option>))}</select>
      {shut ? <span className="mute">{shut}</span> : <Info>在那一站接上或拆下 {cars.add} 節，要多停 {cars.time} 秒。</Info>}</div>}
    {loops.length > 0 && faster && <div><b>讓路</b><span className="sizes" role="group" aria-label={`${s.name}在哪些站讓快車先過`}>{loops.map((i) => <button key={i} aria-pressed={on(i)} title={line.oneway?.[i] ? `只有往${name(line.oneway[i] > 0 ? line.stations.length - 1 : 0)}能讓路` : undefined} onClick={() => yields(i)}>{name(i)}</button>)}</span>
      <Info>{s.yields ? '只在選到的站等快車。' : '系統會挑最近的一站等快車。按一下，不讓它停在那一站等。'}</Info></div>}
  </div>;
}
