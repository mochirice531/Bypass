import { useEffect, useState } from 'react';
import type { JointEvent } from '../data/joint.ts';
import { JOINTS_EVENTS } from '../data/joint.ts';
import type { LineId } from '../data/line.ts';
import { LINES, ORDER, UNLOCK } from '../data/lines/index.ts';
import { NETWORK, SIZE } from '../data/network.ts';
import { FUND, money, STAR_PAY } from '../core/trust.ts';
import { cityDone, FINALE, goalsOf, jointOpen, jointsDone, lacks, lineDone, OPENING, playable, recommend, stateOf } from './city.ts';
import { ArrowIcon, Coin, EventIcon, Money, Stars } from './icons.tsx';
import { Badge } from './LineList.tsx';
import { LINE_INFO, NetMap } from './NetMap.tsx';
import { NetTrains } from './NetTrains.tsx';
import { cityNow, fundOf, saw } from './save.ts';
import { play } from './sound.ts';

/** 右邊的卡片在看什麼：一條路線、一件城市事件，或整座城市的成果 */
type Look = { line: LineId } | { joint: JointEvent } | 'done';

/** 選擇城市與路線：上方選城市，下方的路網圖選路線與城市事件 */
export function City({ onLine, onHome, onJoint }: { onLine: (id: LineId) => void; onHome: () => void; onJoint: (id: string) => void }) {
  const city = cityNow(), open = playable(), built = ORDER.filter((id) => LINES[id]), hint = recommend(), done = cityDone(), small = innerWidth < 900;
  // 兩條線都準備好、還沒做過的城市事件，比下一條路線優先
  const ready = JOINTS_EVENTS.find((e) => jointOpen(e) && !city.joint[e.id]);
  /** 解鎖後第一次來到這裡的路線：畫成彩色，並先看它 */
  const [news] = useState(() => open.filter((id) => UNLOCK[id] && !city.lines[id] && !city.seen.includes(`open-${id}`)));
  useEffect(() => { news.forEach((id) => saw(`open-${id}`)); if (news.length) play('clear'); }, [news]);
  const [look, setLook] = useState<Look>(() => (done && !city.seen.includes('taipei') ? 'done' : news.length ? { line: news[0] } : ready ? { joint: ready } : { line: hint?.id ?? city.last ?? open[0] })), [asked, setAsked] = useState(false);
  useEffect(() => { if (look === 'done' && done && !city.seen.includes('taipei')) { saw('taipei'); play('clear'); } }, [look]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (id: LineId) => {
    if (id !== 'R' && !city.lines.R && !city.seen.includes('tutorial')) { saw('tutorial'); setAsked(true); return; }
    onLine(id);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onHome(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onHome]);
  const pick = look !== 'done' && 'line' in look ? look.line : undefined, joint = look !== 'done' && 'joint' in look ? look.joint : undefined;
  /** 其中一條線開始玩了，才在圖上出現；還不能挑戰的是灰色 */
  const marks = JOINTS_EVENTS.filter((e) => e.lines.every((id) => LINES[id]) && e.lines.some((id) => city.lines[id]));
  return <div className="city">
    <header className="city-top">
      <div className="city-tabs" role="group" aria-label="城市"><button aria-pressed="true">臺北<small>Taipei</small></button></div>
      <h1>選擇路線</h1>
      <button className="city-sum" onClick={() => setLook('done')} aria-pressed={look === 'done'}>{done ? '完成臺北' : <><span>路線 <b>{OPENING.filter(lineDone).length} / {OPENING.length}</b></span><span>城市事件 <b>{Math.min(FINALE, jointsDone())} / {FINALE}</b></span></>}</button>
      <button className="back" onClick={onHome}>返回<small>Back</small></button>
    </header>
    <div className="city-body">
      <NetMap className="city-map" lines={open} locked={built.filter((id) => !open.includes(id))} pale={ORDER.filter((id) => !built.includes(id))} current={pick && !lacks(pick) ? pick : undefined} chosen={pick} textSize={Math.max(13, 12.2 / Math.min((innerWidth - 412) / SIZE.w, (innerHeight - 100) / SIZE.h))} labels={small ? 'none' : 'main'} tagScale={small ? 2.3 : 1} trains={<NetTrains lines={open} />} opened={news} onPick={(id) => { setLook({ line: id }); setAsked(false); }}>
        {marks.map((e) => <Mark key={e.id} e={e} big={small} on={joint === e} onPick={() => setLook({ joint: e })} />)}
      </NetMap>
      {look === 'done' ? <Whole onLook={setLook} /> : joint ? <JointCard e={joint} onStart={() => onJoint(joint.id)} onLine={(id) => setLook({ line: id })} /> : <LineCard pick={pick!} why={news.includes(pick!) ? '新開放的路線。' : hint?.id === pick ? hint?.why : undefined} fresh={news.includes(pick!)} ask={asked && !lacks(pick!)} go={go} onLine={onLine} />}
    </div>
  </div>;
}

function LineCard({ pick, why, fresh, ask, go, onLine }: { pick: LineId; why?: string; fresh: boolean; ask: boolean; go: (id: LineId) => void; onLine: (id: LineId) => void }) {
  const def = LINES[pick]!, p = cityNow().lines[pick], state = stateOf(def, p?.sum), lack = lacks(pick), info = LINE_INFO[pick], stars = def.events.map((e) => p?.records[e.id]?.grade ?? 0), goals = goalsOf(pick);
  return <aside className="city-card" aria-live="polite" style={{ '--line': info.color, '--on-line': info.ink } as React.CSSProperties}>
    <div className="city-name"><Badge id={pick} /><h2>{def.line.name}<small>{def.line.name2}</small></h2></div>
    {why && <p className="city-why"><b>{fresh ? '新' : '建議'}</b>{why}</p>}
    <p>{def.question}{def.note && <small>{def.note}</small>}</p>
    <dl>
      <div><dt>車站</dt><dd>{def.line.stations.length} 站</dd></div>
      <div><dt>{state.name || '現況'}</dt><dd className={state.bad ? 'warn' : ''}>{state.value}</dd></div>
      <div><dt>目標</dt><dd>{goals.best} / {goals.all}</dd></div>
      <div><dt>{FUND.name}</dt><dd><Coin /> {money(fundOf(def))}</dd></div>
      {def.events.length > 0 && <div><dt>疏運</dt><dd className="city-stars">{stars.map((n, k) => <Stars key={k} n={n} />)}</dd></div>}
    </dl>
    {/* 沒玩過教學的人選了其他路線時，提醒一次，不阻擋 */}
    {lack ? <p className="city-lock">其他路線的{FUND.name}加起來達到 {money(UNLOCK[pick]!)} 就開放，還差 <b>{money(lack)}</b>。</p>
      : ask ? <div className="city-ask"><p><b>建議先玩淡水信義線。</b>它會一步一步介紹工具，其他路線一開始就全部開放。</p><button className="txt on" onClick={() => onLine('R')}>先玩教學</button><button className="txt" onClick={() => onLine(pick)}>直接開始</button></div>
        : <button className="city-go" onClick={() => go(pick)}>{p ? '繼續' : '開始'}<ArrowIcon /></button>}
  </aside>;
}

/** 城市事件：先看故事與要準備什麼，兩條線都好了才能開始 */
function JointCard({ e, onStart, onLine }: { e: JointEvent; onStart: () => void; onLine: (id: LineId) => void }) {
  const ok = jointOpen(e), old = cityNow().joint[e.id];
  return <aside className="city-card" aria-live="polite" style={{ '--line': '#333', '--on-line': '#fff' } as React.CSSProperties}>
    <div className="city-name event">{e.lines.map((id) => <Badge key={id} id={id} />)}<h2>{e.name}<small>城市事件，兩條線同時疏運</small></h2></div>
    <p>{e.story}</p>
    <dl>
      {e.lines.map((id) => { const g = goalsOf(id); return <div key={id}><dt>{LINES[id]!.line.name}的目標</dt><dd className={g.best < g.all ? 'warn' : ''}>{g.best} / {g.all}</dd></div>; })}
      <div><dt>成績</dt><dd><Stars n={old?.grade ?? 0} /></dd></div>
      <div><dt>完成時，兩條線各得</dt><dd><Money v={STAR_PAY[1]} plus /></dd></div>
      <div><dt>3 顆星，再各得</dt><dd><Money v={STAR_PAY[3] - STAR_PAY[1]} plus /></dd></div>
    </dl>
    {ok ? <button className="city-go" onClick={onStart}>{old ? '再挑戰一次' : '準備疏運'}<ArrowIcon /></button>
      : <><p className="city-lock">兩條線都達成全部目標就開放。平常省下越多車，這一晚能派的越多。</p><div className="city-ask">{e.lines.filter((id) => !lineDone(id)).map((id) => <button key={id} className="txt" onClick={() => onLine(id)}>看{LINES[id]!.line.name}</button>)}</div></>}
    <p className="mute">{e.source}</p>
  </aside>;
}

/** 整座城市：每條線從多擠變成多擠，以及離完成還差什麼 */
function Whole({ onLook }: { onLook: (l: Look) => void }) {
  const city = cityNow(), done = cityDone();
  /** 完成之後的下一個挑戰：還沒拿滿星的城市事件，再來是還沒做完的其他路線 */
  const more = done ? JOINTS_EVENTS.find((e) => (city.joint[e.id]?.grade ?? 0) < 3) : undefined, line = done && !more ? playable().find((id) => !lineDone(id)) : undefined;
  return <aside className="city-card" aria-live="polite" style={{ '--line': done ? '#FFD400' : '#333', '--on-line': done ? '#111' : '#fff' } as React.CSSProperties}>
    <div className="city-name"><h2>{done ? '臺北完成' : '完成臺北'}<small>{done ? '五條線都排好了，兩件城市事件也撐過去了。' : `${OPENING.length} 條路線達成全部目標，再完成 ${FINALE} 件城市事件`}</small></h2></div>
    <dl className="city-lines">{OPENING.map((id) => { const def = LINES[id]!, p = city.lines[id], g = goalsOf(id); return <div key={id}><dt><button onClick={() => onLook({ line: id })}><Badge id={id} />{def.line.name}</button></dt><dd>{p?.sum?.ok && !def.meets ? <><small>最擠</small> {def.opening} → <b>{p.sum.peak}%</b></> : <small>還沒改善</small>}<small className={g.best >= g.all ? 'ok' : ''}>目標 {g.best} / {g.all}</small></dd></div>; })}
      {JOINTS_EVENTS.map((e) => <div key={e.id}><dt><button onClick={() => onLook({ joint: e })}>{e.lines.map((id) => <Badge key={id} id={id} />)}{e.name}</button></dt><dd><Stars n={city.joint[e.id]?.grade ?? 0} /></dd></div>)}</dl>
    {done && <p>其他路線、更高的星數與進階要求都還可以繼續。</p>}
    {more && <button className="city-go" onClick={() => onLook({ joint: more })}>挑戰{more.name} 3 顆星<ArrowIcon /></button>}
    {line && <button className="city-go" onClick={() => onLook({ line })}>繼續{LINES[line]!.line.name}<ArrowIcon /></button>}
  </aside>;
}

/** 路網圖上，兩條線之間的圓鈕 */
function Mark({ e, big, on, onPick }: { e: JointEvent; big: boolean; on: boolean; onPick: () => void }) {
  const at = e.lines.map((id) => NETWORK[id].stations[e.sides[id]!.place]), x = (at[0].x + at[1].x) / 2, y = (at[0].y + at[1].y) / 2, grade = cityNow().joint[e.id]?.grade ?? 0, ok = jointOpen(e);
  return <g className={`net-event${ok ? '' : ' wait'}${grade ? ' done' : ''}${on ? ' on' : ''}`} role="button" tabIndex={0} aria-label={`城市事件：${e.name}${ok ? '' : '，尚未開放'}`} transform={`translate(${x} ${y}) scale(${big ? 3 : 1.15})`} onClick={onPick} onKeyDown={(k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); onPick(); } }}>
    <title>{e.name}</title><circle r={17} /><circle className="reach" r={24} /><EventIcon id={e.id.startsWith('riverside') ? 'riverside' : 'new-year'} />
  </g>;
}
