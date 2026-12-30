import { Info } from './Info.tsx';
import type { DayVerdict } from '../core/goals.ts';
import { paramsOf } from '../core/params.ts';
import { tripTime } from '../core/schedule.ts';
import { halfOf, THRU, type judgeLink, type LinkStat } from '../core/through.ts';
import { perHour } from '../core/timetable.ts';
import { FUND, money } from '../core/trust.ts';
import type { Plan, Service } from '../core/types.ts';
import { PERIODS, type PeriodId } from '../data/periods.ts';
import { goalsOf } from './city.ts';
import { Money, NextIcon } from './icons.tsx';
import { THRU_MAX } from './save.ts';
import { NameField } from './Services.tsx';
import { play } from './sound.ts';
import { fmt, paint } from './text.ts';
import { endsOf, endThru, nameThru, rateOf, rateThru } from './through.ts';
import { Headway, headway } from './Timetable.tsx';
import type { Cross } from './useJunction.ts';
import './junction.css';

/** 還差什麼才能蓋 */
const Lack = ({ cross: { j, defs } }: { cross: Cross }) => <>{j.lines.map((id, k) => { const g = goalsOf(id); return <div key={id} className="row"><span>{defs[k].line.name}的目標</span><b className={g.best < g.all ? 'warn' : ''}>{g.best} / {g.all}</b></div>; })}</>;

/** 直通車開到哪裡：左邊是第二條線的終點，右邊是第一條線的終點。跨線站固定 */
function Ends({ cross, plan }: { cross: Cross; plan: Plan }) {
  const { j, side, defs, other, through: t, change } = cross;
  if (!t) return null;
  const one = (k: 0 | 1) => <select aria-label={`直通車在${defs[k].line.name}開到哪一站`} value={t.ends[k]} onChange={(e) => { play('tap'); change((x) => endThru(j, k, x, defs[k].line, +e.target.value)); }}>{endsOf(j, k, t, defs[k], k === side ? plan : other).map((i) => <option key={i} value={i}>{defs[k].line.stations[i].name}</option>)}</select>;
  return <span className="ends">{one(1)}<span aria-hidden="true">⇄</span>{one(0)}</span>;
}
/** 某個時段多久一班；停開時只顯示文字 */
function Rate({ cross: { j, side, through: t, change }, id }: { cross: Cross; id: PeriodId }) {
  if (!t) return null;
  const n = rateOf(t, id), s: Service = { ...halfOf(j, side, t), departs: perHour(n) };
  return n ? <Headway service={s} hint={`more-${THRU}-${id}`} max={THRU_MAX} onSet={(d) => { play('tap'); change((x) => rateThru(x, id, id !== 'am' && d[0].length === x.rate ? null : d[0].length)); }} /> : <span className="mute">停開</span>;
}

/** 運行系統檢視的最後一列。兩條線共用，不能排序，也沒有逐班時刻 */
export function ThruRow({ cross, plan, id, sel, onSelect }: { cross: Cross; plan: Plan; id: PeriodId; sel: boolean; onSelect: () => void }) {
  const { j, side, defs, through: t, change, stop } = cross;
  if (!t) return null;
  const own = id === 'am' ? undefined : t.times?.[id], off = own === 0, minutes = Math.round(([0, 1] as const).reduce<number>((a, k) => a + tripTime(defs[k].line, halfOf(j, k, t), paramsOf(defs[k].line)), 0) / 60);
  return <div className={`svc thru ${off ? 'off' : ''} ${sel ? 'sel' : ''}`} onClick={onSelect}>
    <span /><i style={{ background: paint(t) }} />{id === 'am' ? <NameField service={halfOf(j, side, t)} onName={(text) => change((x) => nameThru(j, side, x, plan.services, text))} /> : <b>{t.name}</b>}
    {id === 'am' ? <Ends {...{ cross, plan }} /> : <span>{defs[1].line.stations[t.ends[1]].name} ⇄ {defs[0].line.stations[t.ends[0]].name}</span>}
    <span className="tt"><Rate {...{ cross, id }} /></span>
    <span className="mute">{id === 'am' ? `單程約 ${minutes} 分` : own === undefined ? '沿用早尖峰' : `早尖峰${headway(halfOf(j, side, t))}`}</span>
    {id === 'am' ? <button className="txt quiet cut" aria-label={`${t.name}停開`} onClick={(e) => { e.stopPropagation(); play('tap'); stop(); }}>停開</button>
      : <span className="acts">{own !== undefined && <button className="txt quiet" aria-label={`${t.name}改回沿用早尖峰`} onClick={() => change((x) => rateThru(x, id, null))}>改回沿用</button>}{!off && <button className="txt quiet cut" aria-label={`${t.name}在這個時段停開`} onClick={() => change((x) => rateThru(x, id, 0))}>停開</button>}</span>}
  </div>;
}

/** 一條線現在行不行：一句短的，加上原因。只有班表開不了才算不行，全部目標少幾級不影響聯合要求 */
export function lineState(v: DayVerdict | null, all: number, calm: string | null): { ok: boolean; text: string; why?: string } {
  if (!v) return { ok: true, text: '計算中' };
  const hit = /還有 \d+ 處撞線/.exec(v.message);
  if (v.blocked) return { ok: false, text: hit ? `${v.at === 'pm' ? '晚尖峰' : ''}${hit[0]}` : '班表還不能開', ...(!hit && { why: v.message }) };
  return calm ? { ok: false, text: '有時段不能開', why: calm } : { ok: true, text: `全部目標 ${v.achieved} / ${all}` };
}

interface Props {
  cross: Cross;
  /** 這條線自己的班表 */ plan: Plan;
  /** 兩條線還能用幾億 */ room: [number, number];
  /** 早尖峰的成效：現在、沒有直通車時。還沒算好是 null */ stat: LinkStat | null; before: LinkStat | null;
  /** 兩條線的狀況 */ states: [ReturnType<typeof lineState>, ReturnType<typeof lineState>];
  /** 聯合要求還差什麼，沒有就是 null */ need: ReturnType<typeof judgeLink> | null; /** 去調整還差的那條線 */ onFix: () => void; pending: boolean;
}
/** 跨線橫渡線的面板：蓋、拆、加開直通車與看成效 */
export function JunctionPanel({ cross, plan, room, stat, before, states, need, onFix, pending }: Props) {
  const { j, side, defs, link, through: t, ready, build, remove, run, stop, change } = cross, min = (v?: number) => (v ? v.toFixed(1) : '—');
  const short = room.map((v, k) => Math.max(0, j.cost[k] - v)), lack = short.some((v) => v > 0), take = Math.max(...j.cost);
  const goal = <div className="row"><span>聯合要求<small>早尖峰時，{defs.map((d, k) => `${d.line.name} ${d.level.goals[j.ask.grade[k] - 1].peak}%`).join('、')}以內，{j.ask.label} {j.ask.min} 分內{link.done ? '' : '。兩條線各得'}</small></span>{link.done ? <b>達成</b> : <Money v={j.trust} plus />}</div>;
  return <div className="cross">
    <h2>跨線橫渡線</h2><div className="mute">{j.name}</div>
    {!t && <p>{j.story}</p>}
    {!link.built ? <>
      {defs.map((d, k) => <div key={d.id} className="row"><span>{d.line.name}{ready && <small>可用 {money(Math.max(0, room[k]))}</small>}</span><b className={ready && short[k] ? 'warn' : ''}>{ready && short[k] ? `還差 ${money(short[k])}` : `佔用 ${money(j.cost[k])}`}</b></div>)}
      {ready ? <>{goal}<button className="txt on wide" disabled={lack} onClick={() => { play('tap'); build(); }}>{lack ? `${FUND.name}不夠，還不能蓋` : `蓋跨線橫渡線　各 ${money(take)}`}</button>
        {lack && <small>拆掉{defs.filter((_, k) => short[k]).map((d) => d.line.name).join('、')}用不到的設施，額度就會空出來。</small>}</>
        : <><h3>兩條線都達成全部目標就能蓋</h3><Lack cross={cross} /></>}
    </> : <>
      {t ? <>
        <div className="row"><span><i style={{ background: paint(t) }} />{t.name}</span><Ends {...{ cross, plan }} /></div>
        {PERIODS.map((p) => { const own = p.id === 'am' ? undefined : t.times?.[p.id]; return <div key={p.id} className="row rate"><span>{p.name}</span><Rate cross={cross} id={p.id} />{p.id !== 'am' && <button className={`txt quiet ${own === undefined ? 'cut' : ''}`} aria-label={own === undefined ? `${p.name}停開直通車` : `${p.name}改回沿用早尖峰`} onClick={() => { play('tap'); change((x) => rateThru(x, p.id, own === undefined ? 0 : null)); }}>{own === undefined ? '停開' : '沿用'}</button>}</div>; })}
        <div className={`effect ${pending ? 'mute' : ''}`} role="status"><h3>早尖峰的成效</h3>
          <div><span>{j.ask.label}</span><span>{min(before?.min)} → <b>{pending ? '計算中' : `${min(stat?.min)} 分`}</b></span></div>
          <div><span>不必換車</span><b>{pending ? '計算中' : `每小時 ${stat ? fmt(Math.round(stat.direct / 10) * 10) : '—'} 人`}</b></div>
        </div>
        {defs.map((d, k) => <div key={d.id} className="row"><span>{d.line.name}{states[k].why && !need?.message.includes(states[k].why!) && <small>{states[k].why}</small>}</span><b className={states[k].ok ? '' : 'warn'}>{states[k].text}</b></div>)}
        {goal}{!link.done && need?.fix && <div className="need"><p><b className="warn">{need.message}</b>{need.fix.text}</p><button className="txt fwd" onClick={onFix}>{need.fix.side === side ? '改班表' : `換到${defs[need.fix.side].line.name}`}<NextIcon /></button></div>}
      </> : <><p><small>{j.tip}</small></p>{goal}<button className="txt on wide" onClick={() => { play('tap'); run(); }}>加開直通車</button></>}
      <div className="row acts">{t && <button className="txt quiet cut" onClick={() => { play('tap'); stop(); }}>停開直通車</button>}<button className="txt quiet cut" onClick={() => { play('tap'); remove(); }}>拆掉，兩條線各空出 {money(take)}</button></div>
    </>}
    <small>{j.source}疏運時直通車停開。</small>
  </div>;
}

/** 軌道檢視的一列：說明現況並打開面板 */
export function JunctionItem({ cross: { j, link, ready, through }, onOpen }: { cross: Cross; onOpen: (el: Element) => void }) {
  return <div className="work cross-item"><svg className="pic" viewBox="0 0 40 28" aria-hidden="true"><path d="M2 7h36M2 21h36M10 21L30 7" /></svg><b>跨線橫渡線{link.built && <em>已完成</em>}</b><button className="txt" data-pop onClick={(e) => onOpen(e.currentTarget)}>{link.built ? '看直通車' : ready ? '看怎麼蓋' : '看條件'}</button><div><small>{j.name}{link.built ? (through ? '　直通車行駛中' : '　還沒有直通車') : <> <Info>讓列車從這條線直接開進另一條線。</Info></>}</small></div></div>;
}
