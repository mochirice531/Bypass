import { Info } from './Info.tsx';
import { useEffect, useState } from 'react';
import type { JointEvent } from '../data/joint.ts';
import type { LineId } from '../data/line.ts';
import { HARD, LINES, UNLOCK } from '../data/lines/index.ts';
import { NETWORK, SIZE } from '../data/network.ts';
import { FUND, money, STAR_PAY } from '../core/trust.ts';
import { built as builtLines, cityDone, goalsOf, jointOpen, joints, jointsDone, junctionReady, junctions, lacks, lineDone, opening, playable, recommend, stateOf, syncOpen, syncs } from './city.ts';
import { ArrowIcon, Coin, EventIcon, Hard, Money, NextIcon, Stars } from './icons.tsx';
import { Badge } from './LineList.tsx';
import { LINE_INFO, NetMap } from './NetMap.tsx';
import { NetTrains } from './NetTrains.tsx';
import type { SyncTask } from '../data/sync.ts';
import { cityNow, defOf, fundOf, saw, systemNow } from './save.ts';
import { SyncCard } from './Sync.tsx';
import { play } from './sound.ts';

/** 右邊的卡片在看什麼：一條路線、一件城市事件，或整座城市的成果 */
type Look = { line: LineId } | { joint: JointEvent } | { sync: SyncTask } | 'done';

/** 選擇城市與路線：上方選城市，下方的路網圖選路線與城市事件 */
export function City({ onLine, onJoint, onSystems }: { /** 回到選擇鐵路系統 */ onSystems: () => void; onLine: (id: LineId, station?: string) => void; onJoint: (id: string) => void }) {
  const city = cityNow(), open = playable(), sys = systemNow(), size = SIZE[sys.id], built = builtLines(), hint = recommend(), done = cityDone(), small = innerWidth < 900;
  // 兩條線都準備好、還沒做過的城市事件，比下一條路線優先
  const ready = joints().find((e) => jointOpen(e) && !city.joint[e.id]), task = syncs().find((t) => syncOpen(t) && !city.sync?.[t.id]?.done);
  /** 解鎖後第一次來到這裡的路線：畫成彩色，並先看它 */
  const [news] = useState(() => open.filter((id) => UNLOCK[id] && !city.lines[id] && !city.seen.includes(`open-${id}`)));
  useEffect(() => { news.forEach((id) => saw(`open-${id}`)); if (news.length) play('clear'); }, [news]);
  const [look, setLook] = useState<Look>(() => (done && !city.seen.includes(sys.id) ? 'done' : news.length ? { line: news[0] } : ready ? { joint: ready } : task ? { sync: task } : { line: hint?.id ?? city.last ?? open[0] })), [asked, setAsked] = useState(false);
  useEffect(() => { if (look === 'done' && done && !city.seen.includes(sys.id)) { saw(sys.id); play('clear'); } }, [look]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (id: LineId) => {
    if (sys.tutorial && id !== sys.first && !city.lines[sys.first] && !city.seen.includes('tutorial')) { saw('tutorial'); setAsked(true); return; }
    onLine(id);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onSystems(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onSystems]);
  const pick = look !== 'done' && 'line' in look ? look.line : undefined, joint = look !== 'done' && 'joint' in look ? look.joint : undefined, sync = look !== 'done' && 'sync' in look ? look.sync : undefined;
  /** 其中一條線開始玩了，才在圖上出現；還不能挑戰的是灰色 */
  const marks = joints().filter((e) => e.lines.some((id) => city.lines[id]));
  return <div className="city">
    <header className="city-top">
      <div className="city-tabs"><button className="now" aria-label={`${sys.name}，換一個鐵路系統`} title="換一個鐵路系統" onClick={onSystems}><span lang={sys.theme.lang}>{sys.name}</span><small>{sys.en}</small></button></div>
      <h1>選擇路線</h1>
      <button className="city-sum" onClick={() => setLook('done')} aria-pressed={look === 'done'}>{done ? `完成${sys.short}` : <><span>路線 <b>{opening().filter(lineDone).length} / {opening().length}</b></span>{sys.finale > 0 && <span>城市事件 <b>{Math.min(sys.finale, jointsDone())} / {sys.finale}</b></span>}</>}</button>
      <button className="back" onClick={onSystems}>返回<small>Back</small></button>
    </header>
    <div className="city-body">
      <NetMap className="city-map" lines={open} locked={built.filter((id) => !open.includes(id))} pale={sys.order.filter((id) => !built.includes(id))} current={pick && !lacks(pick) ? pick : undefined} chosen={pick} textSize={Math.max(13, 12.2 / Math.min((innerWidth - 412) / size.w, (innerHeight - 100) / size.h))} links={junctions().filter((j) => city.links[j.id]?.built).map((j) => j.id)} labels={small ? 'none' : 'main'} tagScale={small ? 2.3 : 1} trains={<NetTrains lines={open} />} opened={news} onPick={(id) => { setLook({ line: id }); setAsked(false); }}>
        {marks.map((e) => <Mark key={e.id} name={e.name} icon={({ 'new-year-city': 'new-year', 'sunrise-city': 'sunrise' } as Record<string, string>)[e.id] ?? 'riverside'} at={e.lines.map((id) => NETWORK[id].stations[e.sides[id]!.place])} ok={jointOpen(e)} got={!!city.joint[e.id]} big={small} on={joint === e} onPick={() => setLook({ joint: e })} />)}
        {syncs().filter((t) => t.lines.some((id) => city.lines[id])).map((t) => <Mark key={t.id} name={`${t.station}的${t.name}`} icon="sync" at={t.lines.map((id, k) => NETWORK[id].stations[t.at[k]])} lift={-44} ok={syncOpen(t)} got={!!city.sync?.[t.id]?.done} big={small} on={sync === t} onPick={() => setLook({ sync: t })} />)}
      </NetMap>
      {look === 'done' ? <Whole onLook={setLook} /> : joint ? <JointCard e={joint} onStart={() => onJoint(joint.id)} onLine={(id) => setLook({ line: id })} /> : sync ? <SyncCard key={sync.id} t={sync} onLine={(id) => setLook({ line: id })} /> : <LineCard pick={pick!} why={news.includes(pick!) ? '新開放的路線。' : hint?.id === pick ? hint?.why : undefined} fresh={news.includes(pick!)} ask={asked && !lacks(pick!)} go={go} onLine={onLine} />}
    </div>
  </div>;
}

function LineCard({ pick, why, fresh, ask, go, onLine }: { pick: LineId; why?: string; fresh: boolean; ask: boolean; go: (id: LineId) => void; onLine: (id: LineId, station?: string) => void }) {
  const def = defOf(pick), p = cityNow().lines[pick], state = stateOf(def, p?.sum), lack = lacks(pick), info = LINE_INFO[pick], stars = def.events.map((e) => p?.records[e.id]?.grade ?? 0), goals = goalsOf(pick);
  /** 跨線橫渡線：兩條線都完成後才出現 */ const j = junctions().find((x) => x.lines.includes(pick)), link = j && cityNow().links[j.id];
  return <aside className="city-card" aria-live="polite" style={{ '--line': info.color, '--on-line': info.ink } as React.CSSProperties}>
    <div className="city-name"><Badge id={pick} /><h2>{def.line.name}<small>{def.line.name2}</small></h2></div>
    {why && <p className="city-why"><b>{fresh ? '新' : '建議'}</b>{why}</p>}
    <p>{def.question}{def.note && <> <Info>{def.note}</Info></>}</p>
    <dl>
      <div><dt>難度</dt><dd><Hard n={HARD[pick]} /></dd></div>
      <div><dt>車站</dt><dd>{def.line.stations.length - (def.line.ring ? 1 : 0)} 站</dd></div>
      <div><dt>{state.name || '現況'}</dt><dd className={state.bad ? 'warn' : ''}>{state.value}</dd></div>
      <div><dt>目標</dt><dd>{goals.best} / {goals.all}</dd></div>
      {!def.line.ring && <div><dt>{FUND.name}</dt><dd><Coin /> {money(fundOf(def))}</dd></div>}
      {def.events.length > 0 && <div><dt>疏運</dt><dd className="city-stars">{stars.map((n, k) => <Stars key={k} n={n} />)}</dd></div>}
      {j && (link?.built || junctionReady(j)) && <div><dt>跨線橫渡線<br /><small>{j.name}　{link?.through ? '直通車行駛中' : link?.built ? '已蓋好' : '可以蓋了'}</small></dt><dd><button className="txt" onClick={() => onLine(pick, j.name)}>{link?.built ? '看直通車' : '去看看'}</button></dd></div>}
    </dl>
    {/* 沒玩過教學的人選了其他路線時，提醒一次，不阻擋 */}
    {lack ? <p className="city-lock">其他路線的{FUND.name}加起來達到 {money(UNLOCK[pick]!)} 就開放，還差 <b>{money(lack)}</b>。</p>
      : ask ? <div className="city-ask"><p><b>建議先玩淡水信義線。</b>它會一步一步介紹工具，其他路線一開始就全部開放。</p><button className="txt on fwd" onClick={() => onLine('R')}>先玩教學<NextIcon /></button><button className="txt fwd" onClick={() => onLine(pick)}>直接開始<NextIcon /></button></div>
        : <button className="city-go" onClick={() => go(pick)}>{p ? '繼續' : '開始'}<ArrowIcon /></button>}
  </aside>;
}

/** 城市事件：先看故事與要準備什麼，兩條線都好了才能開始 */
function JointCard({ e, onStart, onLine }: { e: JointEvent; onStart: () => void; onLine: (id: LineId) => void }) {
  const ok = jointOpen(e), old = cityNow().joint[e.id], shut = e.sides[e.lines[0]]!.shut;
  return <aside className="city-card" aria-live="polite" style={{ '--line': '#333', '--on-line': '#fff' } as React.CSSProperties}>
    <div className="city-name event">{e.lines.map((id) => <Badge key={id} id={id} />)}<h2>{e.name}<small>城市事件，兩條線同時疏運</small></h2></div>
    <p>{e.story}</p>
    <dl>
      {e.lines.map((id) => { const g = goalsOf(id); return <div key={id}><dt>{LINES[id]!.line.name}的目標</dt><dd className={g.best < g.all ? 'warn' : ''}>{g.best} / {g.all}</dd></div>; })}
      {shut && <div><dt>關閉的車站</dt><dd>{shut.name}</dd></div>}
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
  const city = cityNow(), sys = systemNow(), done = cityDone();
  /** 完成之後的下一個挑戰：還沒拿滿星的城市事件，再來是還沒做完的其他路線 */
  const more = done ? joints().find((e) => (city.joint[e.id]?.grade ?? 0) < 3) : undefined, line = done && !more ? playable().find((id) => !lineDone(id)) : undefined;
  return <aside className="city-card" aria-live="polite" style={{ '--line': done ? '#FFD400' : '#333', '--on-line': done ? '#111' : '#fff' } as React.CSSProperties}>
    <div className="city-name"><h2>{done ? `${sys.short}完成` : `完成${sys.short}`}<small>{done ? sys.done : `${opening().length} 條路線達成全部目標${sys.finale ? `，再完成 ${sys.finale} 件城市事件` : ''}`}</small></h2></div>
    <dl className="city-lines">{opening().map((id) => { const def = defOf(id), p = city.lines[id], g = goalsOf(id); return <div key={id}><dt><button onClick={() => onLook({ line: id })}><Badge id={id} />{def.line.name}</button></dt><dd>{p?.sum?.ok && !def.meets ? <><small>最擠</small> {def.opening} → <b>{p.sum.peak}%</b></> : <small>還沒改善</small>}<small className={g.best >= g.all ? 'ok' : ''}>目標 {g.best} / {g.all}</small></dd></div>; })}
      {joints().map((e) => <div key={e.id}><dt><button onClick={() => onLook({ joint: e })}>{e.lines.map((id) => <Badge key={id} id={id} />)}{e.name}</button></dt><dd><Stars n={city.joint[e.id]?.grade ?? 0} /></dd></div>)}
      {syncs().map((t) => <div key={t.id}><dt><button onClick={() => onLook({ sync: t })}>{t.lines.map((id) => <Badge key={id} id={id} />)}{t.name}</button></dt><dd><small className={city.sync?.[t.id]?.done ? 'ok' : ''}>{city.sync?.[t.id]?.done ? '完成' : '還沒完成'}</small></dd></div>)}</dl>
    {done && sys.finale > 0 && <p>其他路線、更高的星數與進階要求都還可以繼續。</p>}
    {more && <button className="city-go" onClick={() => onLook({ joint: more })}>挑戰{more.name} 3 顆星<ArrowIcon /></button>}
    {line && <button className="city-go" onClick={() => onLook({ line })}>繼續{LINES[line]!.line.name}<ArrowIcon /></button>}
  </aside>;
}

/** 路網圖上的圓鈕，畫在幾條線的車站中間。lift 往上下挪，同一站有兩件事時才不會疊在一起 */
function Mark({ name, icon, at, lift = 0, ok, got, big, on, onPick }: { name: string; icon: string; at: { x: number; y: number }[]; lift?: number; ok: boolean; got: boolean; big: boolean; on: boolean; onPick: () => void }) {
  const mid = (f: (p: { x: number; y: number }) => number) => at.reduce((a, p) => a + f(p), 0) / at.length, k = big ? 3 : 1.15;
  return <g className={`net-event${ok ? '' : ' wait'}${got ? ' done' : ''}${on ? ' on' : ''}`} role="button" tabIndex={0} aria-label={`城市事件：${name}${ok ? '' : '，尚未開放'}`} transform={`translate(${mid((p) => p.x)} ${mid((p) => p.y) + (lift * k) / 1.15}) scale(${k})`} onClick={onPick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } }}>
    <title>{name}</title><circle r={17} /><circle className="reach" r={24} /><EventIcon id={icon} />
  </g>;
}
