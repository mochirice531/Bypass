import { useState } from 'react';
import { partsOf, type GoalPart, type Verdict } from '../core/goals.ts';
import { unitOf } from '../core/cars.ts';
import { money } from '../core/trust.ts';
import type { LineDef } from '../data/line.ts';
import { Check, Money } from './icons.tsx';
import { Info } from './Info.tsx';
import { fmt, num } from './text.ts';
import type { Evaluated } from './useEvaluation.ts';

export type GoalTab = 'am' | 'pm' | 'extra';
interface Props { def: LineDef; tab?: GoalTab; best: number; extra: string[]; duo: boolean; am: Evaluated | null; pm: Evaluated | null; amV: Verdict | null; pmV: Verdict | null; lean: number | null; fewest: number | null; /** 一整級的要求寫成一句 */ goalText: (k: number) => string }

/** 一列一個圓點。達成的打勾並畫線，正在挑戰而沒達成的用紅字 */
const Dot = ({ on }: { on: boolean }) => <i>{on && <Check />}</i>;

/** 目標字卡：早尖峰、晚尖峰、進階要求分成三頁，一次只看一個時段 */
export function GoalCard({ def, tab, best, extra, duo, am, pm, amV, pmV, lean, fewest, goalText }: Props) {
  const { level, pm: evening, course } = def, MORNING = level.goals.length, ALL = course.goals.length, unit = unitOf(def.line), { fixed } = level;
  const tabs: [GoalTab, string][] = [['am', '早尖峰'], ...(best >= MORNING ? [['pm', '晚尖峰'] as [GoalTab, string]] : []), ...(best >= ALL && level.extras.length ? [['extra', '進階要求'] as [GoalTab, string]] : [])];
  const [at, setAt] = useState<GoalTab>(() => tab ?? (best < MORNING ? 'am' : best < ALL || !level.extras.length ? 'pm' : 'extra'));
  const late = at === 'pm', from = late ? MORNING : 0, lv = def.levelOf(late ? 'pm' : 'am'), goals = late ? evening.goals : level.goals, e = late ? pm : am, v = late ? pmV : amV, line = def.lineOf(late ? 'pm' : 'am');
  /** 正在挑戰的一級；這個時段都達成過，就看最後一級現在是否還成立 */
  const past = best >= from + goals.length, now = past ? goals.length - 1 : best - from, g = goals[now];
  const parts = e ? partsOf(line, lv, e.result, g).filter((p) => p.kind !== 'joined' || !p.ok || !goals[now - 1]?.joined) : null;
  const say = (p: GoalPart): [string, string] => p.kind === 'joined' ? [`接上${def.branch}`, p.ok ? '' : '還沒接上'] : p.kind === 'peak' ? [`最擠 ${p.want}% 以下`, `${p.now}%`] : p.kind === 'far' ? [`${lv.far.label} ${p.want} 分內`, `${p.now.toFixed(1)} 分`] : p.kind === 'wait' ? [`轉乘平均等 ${p.want} 分內`, `${p.now.toFixed(1)} 分`] : [`留 ${p.want} ${unit}預備車`, `${p.now} ${unit}`];
  const prize = (trust: number) => (fixed ? null : <Money v={trust} plus />), held = !!amV && !amV.blocked && amV.achieved >= MORNING, slow = e && { v: e.result.localMin, over: Math.round(e.result.localMin * 10) / 10 > lv.local.max };
  return <>
    <h2>目標 <Info>時間含等車。達成過的目標會保留，之後改班表也不會消失。</Info></h2>
    {tabs.length > 1 && <div className="mini">{tabs.map(([id, name]) => <button key={id} aria-pressed={at === id} onClick={() => setAt(id)}>{name}</button>)}</div>}
    {at === 'extra' ? <>
      <p className="mute">早尖峰，順序不限。都要先符合{goalText(MORNING - 1).split('，留')[0]}。</p>
      <ul className="aims">
        {level.extras.map((x) => { const on = extra.includes(x.id); return <li key={x.id} className={on ? 'done' : ''}><Dot on={on} /><span><b>{x.name}</b>{!on && <small>{x.who}：{x.teach}</small>}</span>{!on && prize(1)}</li>; })}
        {level.extras.length > 1 && <li className={duo ? 'done' : ''}><Dot on={duo} /><span><b>同一份班表同時做到兩項</b>{!duo && <small>最後的挑戰</small>}</span>{!duo && <em>紀念章</em>}</li>}
      </ul>
    </> : <>
      {!late && <p className="mute">{def.aim ?? def.ways[line.peakDir > 0 ? 0 : 1]}</p>}
      {v?.blocked && <p className="unmet">班表還不能開，先修好才會計分。{v.message}</p>}
      {!past && now > 0 && <ul className="aims">{goals.slice(0, now).map((_, k) => <li key={k} className="done"><Dot on /><span>{goalText(from + k)}</span></li>)}</ul>}
      <h3>{goals.length > 1 ? `第${num(now + 1)}級` : '要求'}{past ? <small>達成過了，下面是現在的班表</small> : prize(g.trust)}</h3>
      {!past && <p className="mute">{g.teach}</p>}
      <ul className="aims">
        {parts?.map((p) => { const [want, is] = say(p), on = p.ok && !v?.blocked; return <li key={p.kind} className={on ? 'done' : p.ok ? '' : 'unmet'}><Dot on={on} /><span>{want}</span>{is && <em>現在 {is}</em>}</li>; })}
        {late && amV && <li className={held ? 'done' : 'unmet'}><Dot on={held} /><span>早尖峰的{num(MORNING)}級也要成立</span>{!held && <em>{amV.blocked ? '現在不能開' : amV.achieved ? `現在到第${num(amV.achieved)}級` : '現在還沒達成'}</em>}</li>}
        {!parts && <li><Dot on={false} /><span>正在計算班表</span></li>}
      </ul>
      {!past && now + 1 < goals.length && <><h3>接下來</h3><ul className="aims">{goals.slice(now + 1).map((x, k) => <li key={k}><Dot on={false} /><span>{goalText(from + now + 1 + k)}</span>{prize(x.trust)}</li>)}</ul></>}
      <dl className="tally">
        {slow && <div className={slow.over ? 'unmet' : ''}><dt>{lv.local.label}（上限 {lv.local.max} 分）</dt><dd>{slow.v.toFixed(1)} 分</dd></div>}
        {e && <div><dt>一小時搭乘人次</dt><dd>{fmt(e.result.up.riders + e.result.down.riders)}</dd></div>}
        {!late && lean !== null && !def.meets && <div><dt>{level.goals[1].peak}% 以下的最少用車</dt><dd>{lean} {unit}</dd></div>}
        {fewest !== null && !fixed && <div><dt>{num(ALL)}級全達成的最少佔用額度</dt><dd>{money(fewest)}</dd></div>}
      </dl>
    </>}
  </>;
}
