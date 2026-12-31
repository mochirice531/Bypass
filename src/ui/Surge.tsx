import { Info } from './Info.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { above, ahead, farEnd, hops, isFork, leavesOf, within } from '../core/route.ts';
import type { SurgeEvent } from '../data/events.ts';
import { news } from '../core/brief.ts';
import { arrived, callOf, crowdest, fullOf, gone, HOLD, most, openAt, orderOf, park, people, places, remaining, soonest, tooFar, urge, usual, type Dispatch, type Outcome, type Parking, type SurgeBase, type Yard } from '../core/surge.ts';
import { turnAt } from '../core/hardware.ts';
import { HOUR } from '../core/params.ts';
import type { Dir } from '../core/types.ts';
import { norm } from '../core/timetable.ts';
import { seek, useTime } from './clock.ts';
import { FUND, STAR_PAY } from '../core/trust.ts';
import { Money, NextIcon, Say, Stars } from './icons.tsx';
import { useLine } from './line.ts';
import { trackDrag } from './drag.ts';
import { eventClock, graceText, label, refuge, runText, spot, two } from './runText.ts';
import { sameTurns, sectionOf, REACH, type Turns } from '../core/turns.ts';
import { AHEAD, canTurn, describe, type Surge, type SurgeActs } from './useSurge.ts';

export interface Record1 { /** 幾顆星 */ grade: number; used: number }
/** 幾顆星要做到什麼、累計增加多少額度 */
function Tiers({ event: e, got }: { event: SurgeEvent; got: number }) {
  const { fixed } = useLine().level, free = fixed || e.single;
  return <div className="tiers"><h3>成績{!free && `與增加的${FUND.name}`}</h3>{(e.single ? ['撐到恢復通車', `輪流放行，用 ${e.good} 組以內`, '輪流放行，不用預備車'] : [e.block ? '撐到恢復通車' : '載完所有人', `用 ${e.good} 組以內`, `用 ${e.best} 組以內`]).map((t, k) => { const more = free ? 0 : STAR_PAY[k + 1] - STAR_PAY[k]; return <div key={k}><Stars n={k + 1} /><span>{t}</span>{got > k ? <span className="mute">{more ? '已領取' : '已達成'}</span> : more ? <Money v={more} plus /> : <span className="mute">—</span>}</div>; })}</div>;
}
const fmt = (v: number) => Math.round(v).toLocaleString('en-US');
export const near = (v: number) => fmt(Math.round(v / 100) * 100);
/** 即時人數：和路線圖上的數字一樣，取到十位 */
const tens = (v: number) => fmt(Math.round(v / 10) * 10);
/** 含秒的時刻，用在微調 */
export const stamp = (e: SurgeEvent, t: number) => `${eventClock(e, t)}:${two(Math.round(t % 60))}`;
export { eventClock, refuge };
export const yardName = (b: SurgeBase, id: string) => label(b, b.yards.find((y) => y.id === id)!);

/** 單線雙向用不用得了：缺哪一端的設備，或太遠 */
export function turnLack(b: SurgeBase): string {
  const i = b.event.block!.i, { a, z, ok } = sectionOf(b.line, b.plan, i);
  return ok ? '' : a !== null && z !== null ? `兩端能換軌的地方在${spot(b, a)}和${spot(b, z)}，太遠了。在${spot(b, i)}以南、${spot(b, i + 1)}以北各蓋一條橫渡線或袋狀軌，中間最多 ${REACH} 站。` : `${a === null ? spot(b, i) : spot(b, i + 1)}那一端沒有能換軌的設備。`;
}
/** 單線雙向的放法。按鈕寫一次放幾班，下面寫區段有多長 */
function TurnPick({ ev, acts }: { ev: Surge; acts: SurgeActs }) {
  const t = useTime(), { base: b } = ev, k = b.event.block!, lack = turnLack(b), open = canTurn(ev, t), { a, z } = sectionOf(b.line, b.plan, k.i), { ways } = useLine(), up = ways[k.dir > 0 ? 0 : 1], down = ways[k.dir > 0 ? 1 : 0];
  const opts: [string, string, Turns][] = [['不輪流', `${up}等到通車`, null], ['平均放', '兩邊各 3 班', [3, 3]], [`${up}多放`, '3 班換 1 班', [3, 1]], [`${down}多放`, '3 班換 1 班', [1, 3]]];
  return <div className="turns"><span><b>一次放幾班</b><small>{lack || `${spot(b, a!)}到${spot(b, z!)}輪流走一股`}</small></span>
    <div className="mini ways" role="group" aria-label="一次放幾班">{opts.map(([name, text, v]) => <button key={name} aria-pressed={sameTurns(b.turns, v)} disabled={!open || (!!v && !!lack)} onClick={() => acts.turn(v)}>{name}<small>{text}</small></button>)}</div></div>;
}

/** 單線雙向的緊急事件：先說缺什麼設備 */
function TrackCard({ base, blocked, record, onStart }: { base: SurgeBase; blocked: string | null; record?: Record1; onStart: () => void }) {
  const { event: e } = base, k = e.block!, lack = turnLack(base), { a, z } = sectionOf(base.line, base.plan, k.i);
  return <>
    <h2>{e.name}</h2><div className="mute">緊急事件　{eventClock(e, k.from)} 到 {eventClock(e, k.to)}</div>
    <p className="story">{e.story}</p>
    <div className="row tight"><span>輪流走的區段</span><b className={lack ? 'warn' : ''}>{lack ? '設備不夠' : `${spot(base, a!)}到${spot(base, z!)}`}</b></div>
    {places(e).map((i) => <div key={i} className="row tight"><span>{spot(base, i)}</span><b>{fmt(people(e, i))} 人</b></div>)}
    <hr />
    <div className="row tight"><span>月台上限<small>超過 {graceText(e)}就失敗</small></span><b>{fmt(e.limit)} 人</b></div>
    <div className="row tight"><span>可用的預備車</span><b className={base.reserve ? '' : 'warn'}>{base.reserve} 組，最多派 {e.orders} 組</b></div>
    <Tiers event={e} got={record?.grade ?? 0} />
    {record && <div className="row tight"><span>最佳成績</span><b>用 {record.used} 組</b></div>}
    <div className="row"><small className={lack && !blocked ? 'warn' : ''}>{blocked ?? (lack ? `${lack}現在開始只能靠預備車，最多 1 顆星。` : '設備蓋得越近，輪一次越快。')}</small><button className="txt on fwd" disabled={!!blocked} onClick={onStart}>準備應變<NextIcon /></button></div>
  </>;
}

/** 緊急事件：事前只公開區段與風險 */
function AlertCard({ base, blocked, record, onStart }: { base: SurgeBase; blocked: string | null; record?: Record1; onStart: () => void }) {
  const { event: e } = base, k = e.block!, lack = !refuge(base).length, last = base.line.stations.length - 1;
  return <>
    <h2>{e.name}</h2><div className="mute">緊急事件　早上 {e.hour} 點</div>
    <p className="story">{e.story}</p>
    <div className="row tight"><span>不通的區段</span><b>{spot(base, k.i)}往{spot(base, k.dir > 0 ? last : 0)}</b></div>
    <div className="row tight"><span>最危險的月台</span><b>{spot(base, e.place)}</b></div>
    <hr />
    <div className="row tight"><span>月台上限<small>超過 {graceText(e)}就失敗</small></span><b>{fmt(e.limit)} 人</b></div>
    <div className="row tight"><span>可用的預備車</span><b className={base.reserve ? '' : 'warn'}>{base.reserve} 組，最多派 {e.orders} 組</b></div>
    <Tiers event={e} got={record?.grade ?? 0} />
    {record && <div className="row tight"><span>最佳成績</span><b>用 {record.used} 組</b></div>}
    <div className="row"><small className={lack && !blocked ? 'warn' : ''}>{blocked ?? (lack ? `${spot(base, e.place)}到${spot(base, k.i)}之間沒有能停車的袋狀軌，預備車趕不到。先蓋一條，結束後可以拆掉，把額度空出來。` : '先決定預備車停在哪裡。故障發生時會自動暫停，再想怎麼派。')}</small><button className="txt on fwd" disabled={!!blocked} onClick={onStart}>準備應變<NextIcon /></button></div>
  </>;
}

/** 出發前看得到的情報：人潮何時來、有幾組預備車，全部公開 */
/** 往兩個方向散場的站：機廠的預備車只順路載一邊，另一邊要能在這裡掉頭 */
function TurnTip({ b }: { b: SurgeBase }) {
  const { event: e, line: l, plan } = b, i = e.place, depot = plan.hardware.depot[0];
  if (e.dirs.length < 2 || depot === undefined || depot === i) return null;
  const north = depot > i, k = north ? i : i - 1, way = l.stations[north ? farEnd(l, i, 1) : 0].name, ok = turnAt(l, plan.hardware, i, north ? 'from' : 'to', depot)?.kind === 'loop';
  return <p className="tip"><small>{ok ? `機廠的預備車能在${spot(b, i)}掉頭，載往${way}的人。` : `${spot(b, i)}改建成多月台，並在${l.stations[k].name}─${l.stations[k + 1].name}加橫渡線，機廠的預備車就能在此掉頭，載往${way}的人。`}</small></p>;
}
export function SurgeCard({ base, blocked, record, wide, onStart, onReset }: { /** 多月台與橫渡線已開放 */ wide: boolean; base: SurgeBase | null; blocked: string | null; record?: Record1; onStart: () => void; /** 有上次的臨時班表時，可以改回平常班表 */ onReset: (() => void) | null }) {
  const reset = onReset && <button className="txt quiet" onClick={onReset}>改回平常班表</button>;
  if (!base) return <p>{blocked ?? '正在計算班表。'} {reset}</p>;
  const { event: e } = base, short = base.reserve < e.best, cut = e.cut;
  if (e.single) return <TrackCard {...{ base, blocked, record, onStart }} />;
  if (e.block) return <AlertCard {...{ base, blocked, record, onStart }} />;
  return <>
    <h2>{e.name}</h2><div className="mute">{cut && '緊急事件　'}{spot(base, e.place)}　{eventClock(e, 0)} 到 {eventClock(e, e.end)}</div>
    <p className="story">{e.story}</p>
    {cut && <div className="row tight"><span>不通的區段</span><b>{spot(base, 0)}到{spot(base, cut.i)}</b></div>}
    {e.shut && <><div className="row tight"><span>關閉的車站</span><b>{e.shut.name}</b></div><p className="story">{e.shut.moves}。</p></>}
    {places(e).map((i) => <div key={i} className="row tight"><span>{spot(base, i)}</span><b>{fmt(people(e, i))} 人</b></div>)}
    <hr />
    <div className="row tight"><span>月台上限<small>超過 {graceText(e)}就失敗</small></span><b>{fmt(e.limit)} 人</b></div>
    <div className="row tight"><span>可用的預備車</span><b className={short ? 'warn' : ''}>{base.reserve} 組</b></div>
    {onReset && <div className="row tight"><span>沿用上次的臨時班表</span>{reset}</div>}
    {wide && <TurnTip b={base} />}
    <Tiers event={e} got={record?.grade ?? 0} />
    {record && <div className="row tight"><span>最佳成績</span><b>用 {record.used} 組</b></div>}
    <div className="row"><small>{blocked ?? (cut ? `${short ? '預備車有點少，傍晚的班次少開一點，就能多留幾組。' : '傍晚省下的車就是預備車。'}這時照颱風的班表行駛，${spot(base, cut.i)}是起點。` : short ? '預備車有點少。進去後可以用臨時班表少開幾班，多留預備車。' : '先排好預備車再開始。臨時班表只用在這次，平常班表不受影響。')}</small><button className="txt on fwd" disabled={!!blocked} onClick={onStart}>準備疏運<NextIcon /></button></div>
  </>;
}

/** 這組車載客時的顏色：跟著它行駛的系統 */
export const colorOf = (x: Dispatch) => x.legs.at(-1)!.service.color;
/** 底色淺時改用黑字 */
const tint = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return { '--c': c, '--t': r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#111' : '#fff' } as React.CSSProperties; };

const YARDS = 5; // 【停放處超過幾個時，空的先收起來】
const H = 84, STEP = 15;
const CAP = 0.7; // 【上限畫在圖的幾成高】超過的部分越高縮得越緊，再多人也不會被截平
const heightOf = (v: number, limit: number) => H - H * (v <= limit ? (v / limit) * CAP : CAP + (1 - CAP) * (1 - Math.exp((1 - v / limit) * 1.3)));
/** 黑線與預告線：最擠的月台人數 */
function line(b: SurgeBase, o: Outcome, from: number, to: number) {
  const e = b.event;
  let d = '';
  for (let t = from; t <= to; t += STEP) d += `${d ? 'L' : 'M'}${((t / e.end) * 1000).toFixed(1)} ${heightOf(crowdest(b, o, t).v, e.limit).toFixed(1)}`;
  return d;
}

/** 上方是預告的人潮與月台人數，下方一排是預備車到散場站的時刻，可以拖動 */
export function SurgePanel({ ev, acts, width }: { ev: Surge; acts: SurgeActs; width: number }) {
  const { base, xs, out, phase, ghost, sel, parking } = ev, { event: e } = base, end = phase === 'done' ? out.fail?.t ?? e.end : e.end;
  const pct = (t: number) => `${(Math.max(0, Math.min(t, e.end)) / e.end) * 100}%`;
  const wave = useMemo(() => {
    const step = 60, v = Array.from({ length: Math.floor(e.end / step) + 1 }, (_, k) => arrived(e, k * step + step / 2) - arrived(e, k * step - step / 2)), max = Math.max(...v);
    return `M0 ${H}` + v.map((y, k) => `L${((k * step) / e.end) * 1000} ${H - (y / max) * (H - 22)}`).join('') + `L1000 ${H}Z`;
  }, [e]);
  const trace = useMemo(() => line(base, out, 0, end), [out, base, end]);
  const old = useMemo(() => (ghost && phase !== 'done' ? line(base, ghost, 0, ghost.fail?.t ?? e.end) : ''), [ghost, base, e, phase]);
  const regular = useMemo(() => base.trains.flatMap((t) => {
    const c = t.run.find((q) => q.stops && places(e).includes(q.i)), s = base.services[t.service];
    return c && e.dirs.includes(t.dir) ? base.spread ? [{ t: c.arr, color: s.color, name: s.name }].filter((x) => x.t >= 0 && x.t < e.end) : [0, 1].map((h) => ({ t: norm(c.arr) + h * HOUR, color: s.color, name: s.name })).filter((x) => x.t < e.end) : [];
  }), [base, e]);
  const lane = useRef<HTMLDivElement>(null), [drag, setDrag] = useState<{ k: number; to: number } | null>(null), moved = useRef(false);
  const timeAt = (x: number) => { const r = lane.current!.getBoundingClientRect(); return Math.round((Math.max(0, Math.min(1, (x - r.left) / r.width)) * e.end) / STEP) * STEP; };
  const calls = useMemo(() => xs.map((x) => callOf(base, x).arr), [xs, base]);
  // 太近的標記分成上下幾排
  const rows = useMemo(() => {
    const gap = (40 / Math.max(300, width - 56)) * e.end, last: number[] = [], row: number[] = [];
    [...calls.keys()].sort((a, b) => calls[a] - calls[b]).forEach((k) => { let r = last.findIndex((v) => calls[k] - v >= gap); if (r < 0) r = last.length; last[r] = calls[k]; row[k] = r; });
    return { row, n: Math.max(1, last.length) };
  }, [calls, width, e]);
  const peaks = useMemo(() => xs.map((x) => Math.round(out.trips.find((t) => t.of?.x === x && t.of.leg === x.legs.length - 1)?.peak ?? 0)), [xs, out]);
  const open = phase !== 'done', cut = phase === 'plan' && !ev.tries ? null : e.block, usable = base.yards.filter((y) => !y.busy), near1 = (a: Yard, b: Yard) => hops(base.line, a.at, e.place) - hops(base.line, b.at, e.place), manned = usable.filter((y) => parking[y.id]).sort(near1);
  /** 有車的排前面，再照遠近排；停放處很多時，空的先收起來 */
  const [allYards, setAllYards] = useState(false), list = phase === 'plan' ? [...manned, ...usable.filter((y) => !parking[y.id]).sort(near1)] : manned, few = allYards || list.length <= YARDS ? list.length : Math.max(YARDS - 1, manned.length);
  useEffect(() => {
    if (!open) return;
    const key = (k: KeyboardEvent) => {
      if (k.ctrlKey || k.metaKey || k.altKey || (k.target as Element).closest?.('select,input')) return;
      const y = manned[+k.key - 1], by = k.key === 'ArrowLeft' ? -1 : k.key === 'ArrowRight' ? 1 : 0;
      if (y && !k.repeat) acts.send(y.id);
      if (sel !== null && by) { k.preventDefault(); acts.step(sel, by); }
      if (sel !== null && (k.key === 'Delete' || k.key === 'Backspace')) { k.preventDefault(); acts.cancel(sel); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  const grab = (p: React.PointerEvent, k: number) => {
    if (p.button || !open) return;
    const x0 = p.clientX, off = calls[k] - timeAt(p.clientX), locked = gone(xs[k], nowRef.current);
    let to = calls[k];
    moved.current = false;
    if (locked) return;
    trackDrag((m) => { if (!moved.current && Math.abs(m.clientX - x0) < 4) return; moved.current = true; to = Math.max(0, timeAt(m.clientX) + off); setDrag({ k, to }); }, (m) => {
      setDrag(null);
      if (m.type === 'pointerup' && moved.current) acts.move(k, to);
    });
  };
  const nowRef = useRef(0);
  return (
    <div className={`surge ${phase}`}>
      {e.single && open && <TurnPick ev={ev} acts={acts} />}
      <div className="legend"><span><i className="wave" />預告的人潮</span><span><i className="trace" />最擠的月台（紅色虛線是上限 {fmt(e.limit)} 人，超過 {graceText(e)}就失敗）</span>{cut && <span><i className="stop" />不通的時段</span>}{open && <span><i className="trace soon" />接下來 5 分鐘</span>}{old && <span><i className="trace old" />上一次</span>}<span><i className="tick" />{base.spread ? '班表上的車，晚點也算進去' : '平常的車，每小時照班表重複'}</span></div>
      <div className="field">
        <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true"><path d={wave} className="wave" /><path d={`M0 ${H - H * CAP}H1000`} className="limit" />{old && <path d={old} className="trace old" />}</svg>
        <Trace d={trace} end={e.end} all={!open} />
        {open && <Soon base={base} out={out} />}
        {regular.map((x, k) => <i key={k} title={`${x.name} ${eventClock(e, x.t)}`} style={{ left: pct(x.t), background: x.color }} />)}
        {cut && <i className="cut" style={{ left: pct(cut.from), width: `${((cut.to - cut.from) / e.end) * 100}%` }} />}
        <Playhead end={e.end} into={nowRef} />
      </div>
      <div className="extras" data-reach ref={lane} style={{ height: rows.n * 28 + 4 }} title={open ? '點空白處，排一組車在這個時刻到站' : undefined}
        onClick={(c) => { if (open && !(c.target as Element).closest('.train')) acts.aim(timeAt(c.clientX)); }}>
        {/* 聚光提示照這裡：下一班車最晚要到的時刻 */}
        {phase === 'plan' && <i className="cue" data-hint="lane" style={{ left: pct(urge(base, out) ?? e.end / 2) }} />}
        {!xs.length && open && <span className="mute">{e.block && phase === 'plan' ? '故障發生後才能派車' : '點這條軸，排一組預備車在那個時刻到站'}</span>}
        {xs.map((x, k) => {
          const at = drag?.k === k ? drag.to : calls[k];
          return <button key={k} className={`train ${drag?.k === k ? 'drag' : ''}`} style={{ left: pct(at), top: rows.row[k] * 28 + 2, ...tint(colorOf(x)) }} aria-pressed={sel === k} aria-label={describe(base, x, k)} title={describe(base, x, k)}
            onPointerDown={(p) => grab(p, k)} onClick={() => { if (!moved.current) acts.select(sel === k ? null : k); }}
            onKeyDown={(q) => { const by = q.key === 'ArrowLeft' ? -1 : q.key === 'ArrowRight' ? 1 : 0; if (by && open) { q.preventDefault(); q.stopPropagation(); acts.step(k, by); } if (open && (q.key === 'Delete' || q.key === 'Backspace')) { q.preventDefault(); q.stopPropagation(); acts.cancel(k); } }}>
            {x.dir < 0 && '‹'}{k + 1}{x.dir > 0 && '›'}{drag?.k === k && <small>{stamp(e, at)}</small>}{!open && <small className={peaks[k] >= 200 ? 'full' : ''}>{peaks[k]}%</small>}
          </button>;
        })}
      </div>
      <div className="scale">{[0, 10, 20, 30, 40, 50, 60, 70, 80].filter((m) => m * 60 <= e.end && (width > 500 || e.end < 75 * 60 || m % 20 === 0)).map((m) => <em key={m} style={{ left: pct(m * 60) }}>{eventClock(e, m * 60)}</em>)}</div>
      {open ? <>
        {sel !== null && xs[sel] ? <Edit ev={ev} k={sel} acts={acts} /> : <div className="edit tune"><span className="mute">{xs.length ? '拖動標記改時刻，點一下微調' : '一組最多載約 ' + near(fullOf(base)) + ' 人'}</span><Info>{xs.length ? '點一下標記，還能換成別的系統行駛。暫停時也能改。' : '每組預備車只跑一趟。'}</Info>{xs.length > 0 && <button className="txt quiet cut" onClick={acts.clear}>清空還沒出發的車</button>}</div>}
        <div className="yards" role="group" aria-label="預備車停放處">
          {list.slice(0, few).map((y) => {
            const left = remaining(parking, xs, y.id), depot = base.yards.find((q) => q.kind === 'depot'), pool = depot ? remaining(parking, xs, depot.id) : 0;
            return <div key={y.id} className={`yard ${left ? '' : 'none'}`}>
              <span><b>{label(base, y)}</b><small>{y.cap === Infinity ? '可停多列' : `可停 ${y.cap} 列`}</small></span>
              {phase === 'plan' && y !== depot && base.reserve > 0 ? <span className="step"><button aria-label={`${label(base, y)}少停一列，開回機廠`} disabled={left <= 0} onClick={() => acts.store(y.id, -1)}>−</button><output>{left} 列</output><button aria-label={`${label(base, y)}多停一列，由機廠開來`} disabled={pool <= 0 || (parking[y.id] ?? 0) >= y.cap} onClick={() => acts.store(y.id, 1)}>＋</button></span> : <output>{left} 列</output>}
              {!!parking[y.id] && <Send ev={ev} yard={y.id} no={manned.indexOf(y) + 1} left={left} onSend={() => acts.send(y.id)} />}
            </div>;
          })}
          {list.length > few && <button className="txt" aria-expanded={false} onClick={() => setAllYards(true)}>其他可以停的地方（{list.length - few}）</button>}
          {base.yards.some((y) => y.busy) && <small className="mute busy">{base.yards.filter((y) => y.busy).map((y) => label(base, y)).join('、')}有區間車掉頭，不能停放。</small>}
        </div>
      </> : <Replay end={end} event={e} onRewind={acts.again} />}
    </div>
  );
}

/** 調整一組車：時刻以 15 秒為單位，也能換起點與方向 */
function Edit({ ev, k, acts }: { ev: Surge; k: number; acts: SurgeActs }) {
  const { base: b, xs } = ev, e = b.event, x = xs[k], c = callOf(b, x), locked = gone(x, useTime());
  const last = farEnd(b.line, x.from, 1), first = c.arr === x.t, [more, setMore] = useState(false), plain = usual(b, x.yard), changed = (x.as ?? '') !== (plain.as ?? '') || (x.from !== plain.from && !pickups(e)) || x.dir !== plain.dir || !!x.hold;
  /** 能從這一站往這個方向載客的系統 */
  const ways = b.services.map((s) => ({ s, end: x.dir > 0 ? s.to : s.from })).filter(({ s, end }) => ahead(b.line, x.from, end, x.dir) && within(s, x.from, b.line));
  if (locked) return <div className="edit tune"><b>第 {k + 1} 組</b><span className="mute">已經出發，不能再改。{stamp(e, c.arr)} 到{spot(b, c.i)}。</span></div>;
  return <div className="edit tune">
    <b>第 {k + 1} 組</b>
    <span className="step"><button aria-label="提早 15 秒" onClick={() => acts.step(k, -1)}>−</button><output>{stamp(e, c.arr)}</output><button aria-label="延後 15 秒" onClick={() => acts.step(k, 1)}>＋</button></span>
    <Branch {...{ b, x }} out={ev.out} onPick={(as) => acts.change(k, { as })} />
    <Pickup {...{ b, x }} out={ev.out} onPick={(from) => acts.change(k, { from })} />
    <span>{c.arr === x.t ? `從${spot(b, c.i)}發車` : `到${spot(b, c.i)}`}<small className="mute">{c.arr === x.t ? `由${yardName(b, x.yard)}進站，先上客 1 分鐘` : `${stamp(e, x.t)} 從${yardName(b, x.yard)}出發`}{x.legs[1] ? `，中途在${x.turn ? '袋狀軌' : `${spot(b, x.legs[1].train.run[0].i)}${b.plan.hardware.depot.includes(x.legs[1].train.run[0].i) ? '機廠' : ''}`}掉頭` : ''}</small></span>
    <button className="txt" aria-expanded={more} onClick={() => setMore(!more)}>{more ? '收起設定' : `更多設定${changed ? '（已改）' : ''}`}</button>
    <button className="txt quiet cut" onClick={() => acts.cancel(k)}>取消這組</button>
    {more && <div className="more">{!pickups(e) && <label>開始載客<select value={x.from} onChange={(v) => acts.change(k, { from: +v.target.value })}>{places(e).sort((p, q) => p - q).map((i) => <option key={i} value={i}>{spot(b, i)}</option>)}</select></label>}
    {e.dirs.length > 1 && <label>方向<select value={x.dir} onChange={(v) => acts.change(k, { dir: +v.target.value as Dir })}>{[...e.dirs].map((d) => <option key={d} value={d}>往{spot(b, d > 0 ? last : 0)}</option>)}</select></label>}
    <label>行駛方式<i className="dot" style={{ background: colorOf(x) }} /><select value={x.as ?? ''} onChange={(v) => acts.change(k, { as: v.target.value || undefined })}><option value="">每站停，到{spot(b, x.dir > 0 ? last : 0)}</option>{ways.map(({ s, end }) => <option key={s.id} value={s.id}>{s.name}，到{spot(b, end)}</option>)}</select></label>
    {b.plan.hardware.platform.includes(x.from) && !first && <span className="wait">停車等人<span className="step"><button aria-label="少停 30 秒" disabled={!x.hold} onClick={() => acts.change(k, { hold: Math.max(0, (x.hold ?? 0) - HOLD.step) })}>−</button><output>{e.dwell + (x.hold ?? 0)} 秒</output><button aria-label="多停 30 秒" disabled={(x.hold ?? 0) >= HOLD.max} onClick={() => acts.change(k, { hold: (x.hold ?? 0) + HOLD.step })}>＋</button></span></span>}</div>}
  </div>;
}

const BEFORE = '到站前 10 分鐘，平均有多少人在月台上等';
/** 到站前 10 分鐘的平均人數。只看一瞬間會誤導：平常的車剛開走時人數很低 */
const waited = (at: (t: number) => number, t: number) => { let sum = 0; for (let k = 0; k < 10; k++) sum += at(Math.max(0, t - 1 - k * 60)); return sum / 10; };
/** 同一個方向有兩個以上的散場站：從哪一站開始載是主要決定，所以直接放成按鈕 */
const pickups = (e: SurgeEvent) => !e.block && e.dirs.length === 1 && places(e).length > 1;
function Pickup({ b, x, out, onPick }: { b: SurgeBase; x: Dispatch; out: Outcome; onPick: (from: number) => void }) {
  if (!pickups(b.event)) return null;
  const t = callOf(b, x).arr;
  return <span className="mini ways" role="group" aria-label="從哪一站開始載">{places(b.event).sort((p, q) => (q - p) * -x.dir).map((i) => <button key={i} aria-pressed={x.from === i} title={BEFORE} onClick={() => x.from !== i && onPick(i)}>從{spot(b, i)}載<small>{near(waited((q) => out.platform(i, q), t))} 人在等</small></button>)}</span>;
}

/** 在分岔站載客的車要開往哪一條支線：這是中和新蘆線疏運的主要決定，所以不收在更多設定裡 */
function Branch({ b, x, out, onPick }: { b: SurgeBase; x: Dispatch; out: Outcome; onPick: (as: string | undefined) => void }) {
  if (x.dir < 0 || !isFork(b.line, x.from)) return null;
  const plain = farEnd(b.line, x.from, 1), now = x.as ? b.services.find((s) => s.id === x.as)?.to : plain;
  const ways = leavesOf(b.line).filter((i) => ahead(b.line, x.from, i, 1)).map((i) => ({ i, as: b.services.find((s) => s.to === i && within(s, x.from, b.line))?.id, ok: i === plain || b.services.some((s) => s.to === i && within(s, x.from, b.line)) }));
  const t = callOf(b, x).arr, to = (i: number) => waited((m) => out.split(x.from, m).find((q) => q.kid === i || above(b.line, q.kid, i))?.people ?? 0, t);
  return <span className="mini ways" role="group" aria-label="開往哪一條支線">{ways.map((w) => <button key={w.i} aria-pressed={now === w.i} disabled={!w.ok} title={BEFORE} onClick={() => now !== w.i && onPick(w.as)}>往{spot(b, w.i)}<small>{near(to(w.i))} 人在等</small></button>)}</span>;
}

function Trace({ d, end, all }: { d: string; end: number; all: boolean }) {
  const t = useTime(), w = all ? 1000 : (Math.min(t, end) / end) * 1000;
  return <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true"><clipPath id="past"><rect x={0} y={-10} width={w} height={H + 20} /></clipPath><path d={d} className="trace" clipPath="url(#past)" /></svg>;
}
/** 照目前的安排，接下來五分鐘的月台人數 */
function Soon({ base, out }: { base: SurgeBase; out: Outcome }) {
  const t = Math.floor(useTime() / STEP) * STEP, d = useMemo(() => line(base, out, t, Math.min(base.event.end, t + AHEAD)), [base, out, t]);
  return <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true"><path d={d} className="trace soon" /></svg>;
}
/** 派車的按鈕，寫著現在按下的話，實際排得進去的到站時刻；已經算進等前後車的時間。趕不到時不能按 */
function Send({ ev: { base, parking, xs, phase }, yard, no, left, onSend }: { ev: Surge; yard: string; no: number; left: number; onSend: () => void }) {
  const t = Math.floor(useTime() / 30) * 30;
  const text = useMemo(() => {
    if (left <= 0) return null;
    const x = soonest(base, parking, xs, usual(base, yard), openAt(base.event, t)), c = x && callOf(base, x);
    return c ? `最快 ${eventClock(base.event, c.arr)} 到${spot(base, c.i)}` : null;
  }, [base, parking, xs, yard, t, left]);
  return <button className="send" disabled={!text} onClick={onSend}><kbd aria-hidden="true">{no}</kbd><span><b>派車</b><small>{text ?? (left <= 0 ? '都排好了' : phase === 'plan' ? '趕不到，改停近一點' : '現在派也趕不到')}</small></span></button>;
}
function Playhead({ end, into }: { end: number; into: React.RefObject<number> }) { const t = useTime(); into.current = t; return <span className="head" style={{ left: `${(Math.min(t, end) / end) * 100}%` }} />; }
function Replay({ end, event, onRewind }: { end: number; event: SurgeEvent; onRewind: (t: number) => void }) {
  const t = Math.min(useTime(), end);
  return <div className="replay"><label>回到 {eventClock(event, t)}<input type="range" min={0} max={end} step={15} value={t} onChange={(e) => seek(+e.target.value)} /></label><button className="txt" disabled={t >= end - 30} onClick={() => onRewind(t)}>從這一刻重來</button><Info>標記上的數字是最擠時的混雜率。</Info></div>;
}

const SHOW = 280; // 【回報停留多久】遊戲秒
/** 車開走時載了幾人、哪一站的月台清空了。只報告剛發生的事，過一會自己消失 */
export function Feed({ ev: { base, xs, out, phase } }: { ev: Surge }) {
  const list = useMemo(() => news(base, xs, out), [base, xs, out]), t = useTime(), x = phase === 'run' ? list.findLast((n) => n.t <= t && t < n.t + SHOW) : undefined;
  return <div className={`feed ${x?.good ? 'good' : ''}`} role="status">{x && <span key={x.t}><b>{x.text}</b>{x.more}</span>}</div>;
}

/** 疏運時的即時數字 */
export function SurgeStats({ base, out, xs }: { base: SurgeBase; out: Outcome; xs: Dispatch[] }) {
  const t = useTime(), e = base.event, now = places(e).reduce((a, i) => a + out.platform(i, t), 0), top = crowdest(base, out, t).v, ways = out.split(e.place, t);
  return <dl>
    <div className="big"><dt>現在最擠的月台</dt><dd className={top > e.limit ? 'over' : ''}>{tens(top)}<small> / {fmt(e.limit)} 人</small></dd></div>
    <div><dt>已出發 / 已排</dt><dd>{xs.filter((x) => gone(x, t)).length} / {xs.length}<small>　共 {most(base)} 組</small></dd></div>
    {ways.length ? ways.map((w) => <div key={w.kid}><dt>要去{leavesOf(base.line).filter((l) => l === w.kid || above(base.line, w.kid, l)).map((l) => spot(base, l)).join('・')}</dt><dd>{near(w.people)}<small> 人</small></dd></div>).concat(<div key="back" title="平常的車會載走"><dt>往{spot(base, 0)}方向</dt><dd>{near(out.waiting(-1, e.place, t).all)}<small> 人</small></dd></div>) : <div><dt>還在月台</dt><dd>{tens(now)}<small> 人</small></dd></div>}
    <div><dt>已湧入</dt><dd>{Math.round((arrived(e, t) / people(e)) * 100)}<small> %</small></dd></div>
  </dl>;
}

/** 開始前與進行中的一句話：先說危險，再說下一波何時來 */
export function RunText({ ev, far }: { ev: Surge; far?: boolean }) {
  const t = useTime(), { ways } = useLine(), { text, over } = runText(ev, t, far, ways);
  return <span className={over ? 'over' : ''}><Say text={text} /></span>;
}
/** 結束後指出一個最值得改的地方 */
export function advice(b: SurgeBase, xs: Dispatch[], o: Outcome, parking: Parking) {
  const e = b.event, mine = xs.map((x, k) => { const t = o.trips.find((v) => v.of?.x === x && v.of.leg === x.legs.length - 1)!; return { k: k + 1, t: callOf(b, x).arr, peak: t.peak, carried: t.carried }; }).sort((p, q) => p.t - q.t);
  const empty = [...mine].sort((p, q) => p.carried - q.carried)[0], spare = b.reserve - xs.length;
  if (o.fail) {
    const late = mine.find((m) => m.t > o.fail!.t);
    if (late) {
      const x = xs[late.k - 1], first = soonest(b, { ...park(b), [x.yard]: Math.max(1, park(b)[x.yard] ?? 0) }, [], orderOf(x), openAt(e, 0));
      // 已經一開場就出發了，再往左拖也沒有用
      return !e.block && first && x.t - first.t < 90 ? `第 ${late.k} 組從${yardName(b, x.yard)}開來，最快也要 ${Math.round((late.t - x.t) / 60)} 分，來不及。開始前先把預備車停到近一點的地方。` : `第 ${late.k} 組 ${eventClock(e, late.t)} 才到，來不及。把它往左拖。`;
    }
    if (e.single) return `${b.turns ? `換一種放法試試：${spot(b, o.fail.i)}的人往哪邊走得多，就往哪邊多放。` : turnLack(b) || '先選一種放法，讓兩個方向輪流走。'}`;
    if (e.block && empty && empty.t < o.fail.t - 300) return `第 ${empty.k} 組 ${eventClock(e, empty.t)} 就到站，走了以後又積滿人。往右拖幾分鐘，載走更多人。`;
    if (empty && empty.peak < 170) return `第 ${empty.k} 組最擠時只有 ${Math.round(empty.peak)}%，太早到了。把它往右拖，等月台人多一點。`;
    if (e.block && !xs.length) return refuge(b).length ? '故障後要派預備車。先停在故障點前方的袋狀軌，才趕得到。' : `預備車趕不到。先在${spot(b, e.place)}到${spot(b, e.block.i)}之間蓋一條袋狀軌，把預備車停進去。`;
    if (tooFar(b, parking, xs)) return `${xs.length ? '剩下的' : ''}預備車停得太遠，怎麼派都趕不到。開始前先停到近一點的地方。`;
    if (spare > 0 && xs.length < most(b)) return `還有 ${spare} 組預備車沒派。`;
    if (b.reserve <= e.best) return e.cut ? `只有 ${b.reserve} 組預備車。回平常班表，把傍晚的班次少開一點，就能多留幾組。` : `只有 ${b.reserve} 組預備車。用臨時班表少開幾班區間車，就能多留幾組。`;
    return `把一組車移到 ${eventClock(e, o.fail.t - e.grace)} 之前到站，別的組可以晚一點。`;
  }
  if (o.grade === 3) return '';
  if (e.single) return b.turns ? '不用預備車就有 3 顆星。設備蓋近一點，或換一種放法。' : `不輪流最多 1 顆星。${turnLack(b) || '下次試試讓兩個方向輪流走。'}`;
  if (e.block) return `用 ${e.best} 組以內就有 3 顆星。等月台人更多時再派，一組就夠。`;
  if (empty && empty.carried > fullOf(b) * 0.95) return `用 ${e.best} 組以內就有 3 顆星。每組都載滿了，要省一組，得讓平常的車多載一點${e.cut ? '' : `：用臨時班表讓${spot(b, e.place)}多停幾班車`}。`;
  return empty ? `用 ${e.best} 組以內就有 3 顆星。第 ${empty.k} 組只載了 ${near(empty.carried)} 人，試著省下它。${e.cut ? '' : `省不掉時，用臨時班表讓${spot(b, e.place)}多停幾班車也有用。`}` : '';
}
