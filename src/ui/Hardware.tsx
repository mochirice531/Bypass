import { Info } from './Info.tsx';
import type { ReactNode } from 'react';
import { farEnd, isEnd, parentOf, slowOnly } from '../core/route.ts';
import type { Line, Plan, Points } from '../core/types.ts';
import { turnAt, turnTime } from '../core/hardware.ts';
import { paramsOf } from '../core/params.ts';
import { COST, FUND, money, price, type Price, type Work } from '../core/trust.ts';
import type { Tool } from '../core/unlock.ts';
import { Coin } from './icons.tsx';
import { useLine, useTheme } from './line.ts';
import { Pic, type Picture } from './Pictures.tsx';

const TURN = { free: '不擋正線', siding: '袋狀軌', loop: '多月台' };

/** 掉頭要幾分鐘 */
const minutes = (line: Line) => { const p = paramsOf(line), m = (v: number) => `${Math.round(v / 6) / 10} 分鐘`; return { QUICK: m(turnTime('loop', p)), SLOW: m(p.turnback) }; };

const OPTIONS: { id: Points; name: string; /** 圖示下的短名 */ tag: string }[] = [
  { id: '/', name: '右上橫渡線', tag: '右上' }, { id: '\\', name: '右下橫渡線', tag: '右下' }, { id: 'x', name: '交叉橫渡線', tag: '交叉' }, { id: 'siding', name: '袋狀軌', tag: '袋狀軌' },
];

/** 為什麼是這個價錢：在基本費用上加多少 */
const Why = ({ p }: { p: Price }) => <span className="fee" title="在基本費用上再加"><span className={p.busy ? 'up' : ''}>+{p.busy} {['人流少', '人流多', '人流很多'][p.busy]}</span><span>+{p.under} {p.under ? '地下' : '地面'}施工</span></span>;

/** 加蓋、拆除按鈕：額度不夠時寫出還差多少 */
function Build({ on, cost, left, name, words = ['加蓋', '拆除'], hint, onClick }: { /** 聚光提示的目標 */ hint?: string; on: boolean; cost: number; left: number; name: string; words?: [string, string]; onClick: () => void }) {
  const lack = !on && cost > left;
  if (useLine().level.fixed) return null;
  return <button data-hint={hint} className={`txt ${on ? 'quiet cut' : 'on'}`} aria-label={`${on ? words[1] : words[0]}${name}，${on ? '空出' : '佔用'} ${money(cost)}`} disabled={lack} onClick={onClick}>{lack ? `還差 ${money(cost - left)}` : on ? `${words[1]}，空出 ${money(cost)}` : `${words[0]}　${money(cost)}`}</button>;
}

/** 一種擴建：小圖例、名稱與用途、按鈕 */
const Item = ({ pic, name, on, why, children, action }: { pic: Picture; name: string; on: boolean; why?: Price; children: ReactNode; action: ReactNode }) => (
  <div className={`work ${on ? 'on' : ''}`}><Pic kind={pic} /><b>{name}{on && <em>{useLine().level.fixed ? '既有' : '已完成'}</em>} <Info label={`${name}的說明`}>{children}</Info></b>{action}{why && !useLine().level.fixed && <div><Why p={why} /></div>}</div>
);

/** 靠左行駛時，同一種橫渡線畫出來上下相反 */
const flip = (o: Points): Points => (o === '/' ? '\\' : o === '\\' ? '/' : o);
const nameOf = (o: Points, left: boolean) => OPTIONS.find((v) => v.id === (left ? flip(o) : o))!;

export function SectionGear({ line, plan, i, tools, left, onSet, onQuad }: { line: Line; plan: Plan; i: number; tools: Set<Tool>; /** 還能用的額度 */ left: number; onSet: (v: Points | null) => void; onQuad: () => void }) {
  const lefty = useTheme().keep === 'left', { QUICK, SLOW } = minutes(line), hw = plan.hardware, { start: { hardware: start }, fixed } = useLine().level, now = hw.points[i] ?? null, n = (k: number) => line.stations[k].name, up = parentOf(line, i + 1);
  const high = n(farEnd(line, i + 1, 1)), low = n(0);
  const kind = (o: Points | null): Work | null => (o === null ? null : o === 'siding' ? 'siding' : 'crossover'), cost = (o: Points | null) => { const k = kind(o); return !k || kind(start.points[i] ?? null) === k ? 0 : price(line, k, i).total; };
  const lack = (o: Points | null) => cost(o) - cost(now) - left;
  // 這裡的設備讓哪些終點能掉頭
  const does = ([['to', high, now === 'siding' ? up : i + 1], ['from', low, now === 'siding' ? i + 1 : up]] as const).map(([side, way, at]) => {
    const ok = now && turnAt(line, hw, at, side, side === 'to' ? 0 : farEnd(line, i + 1, 1));
    return { text: `往${way}的車，終點${n(at)}`, ok: Boolean(ok), note: ok ? TURN[ok.kind] : fixed ? '不能掉頭' : `${n(at)}還不是多月台` };
  });
  const NOTE: Record<string, string> = {
    '/': `停在多月台的車 ${QUICK}就能掉頭。進站前切到對向的外側軌道，擋住對向來車約 1 分鐘。`,
    '\\': `停在多月台的車 ${QUICK}就能掉頭。先停進原方向的外側軌道，離站時才切過去，擋住後方來車約 1 分鐘。`,
    x: `停在多月台的車 ${QUICK}就能掉頭。兩種走法都行，每班車自動走空著的那股，最不容易撞線。`,
    siding: `掉頭要 ${SLOW}，但不擋正線。只停得下一列，要等下一班車開走才空出來。沒有車在這裡掉頭時，慢車也能進來讓車。`,
  };
  const quad = price(line, 'quad', i), wide = hw.quad.includes(i), old = line.slowOnly?.some((l) => l.includes(i + 1) || l.includes(up));
  return <>
    <h2>{n(up)} ─ {n(i + 1)}</h2>
    {line.single || line.mono?.includes(i) ? <div className="row"><small>只有一股軌道，兩個方向輪流走。同一時間只能有一班車。</small></div> : <>
    {!fixed && <Why p={tools.has('gear') ? price(line, 'siding', i) : quad} />}
    {tools.has('gear') && <>
      {!fixed && <div className="gear" role="group" aria-label="區間設備">
        {OPTIONS.filter((o) => o.id === 'siding' || o.id === now || tools.has('platform')).map((o) => { const on = o.id === now, no = !on && lack(o.id) > 0, c = cost(o.id), look = nameOf(o.id, lefty); return (
          <button key={o.name} aria-label={`${look.name}${c ? `，${money(c)}` : '，不佔額度'}`} title={no ? `${look.name}：還差 ${money(lack(o.id))}` : look.name} aria-pressed={on} disabled={no} onClick={() => onSet(o.id)}>
            <Pic kind={look.id} /><b>{look.tag}</b><small>{on ? '使用中' : c ? money(c) : '不佔額度'}</small>
          </button>); })}
      </div>}
      {now ? <>
        <b>{nameOf(now, lefty).name}</b>
        <ul className="turns">{does.map((t) => <li key={t.text}><span>{t.text}</span><b className={t.ok ? '' : 'mute'}>{t.ok ? `可掉頭・${t.note}` : t.note}</b></li>)}</ul>
        <div className="row"><small>{NOTE[now]}</small>{!fixed && <button className="txt quiet cut" onClick={() => onSet(null)}>拆除{cost(now) > 0 && `，空出 ${money(cost(now))}`}</button>}</div>
      </> : fixed ? <div className="row"><small>這一段沒有道岔，不能掉頭</small></div> : <div className="row"><small>現在不能掉頭</small><Info>正線方向固定，不能掉頭。{tools.has('platform') ? `袋狀軌可以掉頭，要 ${SLOW}。橫渡線搭配旁邊的多月台，只要 ${QUICK}，但會短暫擋到正線。` : '蓋袋狀軌才能掉頭。'}</Info></div>}
    </>}
    {tools.has('works') && old && <>{tools.has('gear') && <hr />}<Item pic="quad" name="快車軌" on action={null}>本來就有四股軌道。點運行系統圖上的「快」「慢」決定誰走外側的快車軌。{fixed ? '中間的六站只有慢車軌有月台' : '點中間的車站，可以替快車軌加蓋月台'}</Item></>}
    {tools.has('works') && !old && !fixed && <>{tools.has('gear') && <hr />}
      <Item pic="quad" name="增建軌道" on={wide} action={<Build on={wide} cost={quad.total} left={left} name="增建軌道" onClick={onQuad} />}>快車走外側兩股，連續兩段以上才有效</Item>
    </>}
    </>}
  </>;
}

/** 沒開放袋狀軌時，不顯示掉頭相關的資訊 */
export function StationGear({ line, plan, i, tools, left, meets, onPassing, onPlatform }: { line: Line; plan: Plan; i: number; tools: Set<Tool>; left: number; /** 每小時有幾次快慢車同時停靠 */ meets: number | null; onPassing: () => void; onPlatform: () => void }) {
  const { QUICK } = minutes(line), { fixed } = useLine().level, hw = plan.hardware, end = farEnd(line, i, 1), simple = !tools.has('gear');
  const ends = ([['to', end], ['from', 0]] as const).map(([side, e]) => ({ way: line.stations[e].name, turn: turnAt(line, hw, i, side, side === 'to' ? 0 : end), near: side === 'to' ? i - 1 : i, origin: i === (side === 'to' ? 0 : end) })).filter((e) => !e.origin);
  const thin = !!line.bare?.includes(i), bare = slowOnly(line, i), depot = hw.depot.includes(i), has = hw.passing.includes(i), wide = hw.platform.includes(i), p = price(line, 'passing', i);
  return <>
    {line.single && <div className="row"><small>{line.single[i] > 1 ? `有 ${line.single[i]} 股軌道，對向的車可以在這裡交會，也能掉頭。` : '只有一股軌道，前一班開走，下一班才進得來。'}</small></div>}
    {!thin && line.mono?.some((k) => k === i || k + 1 === i) && <div className="row"><small>旁邊只有一股軌道，要等對向的車離開才能開。{!isEnd(line, i) && (line.cars ? `停得下 ${line.cars.platforms[i]} 節的車可以在這裡等。` : '')}</small></div>}
    {bare && fixed && <div className="row"><small>只有慢車軌有月台。走快車軌的車停不了這一站。</small></div>}
    {bare && !fixed && <Item pic="platform" name="快車軌月台" on={wide} action={<Build on={wide} cost={COST.platform} left={left} name="快車軌月台" onClick={onPlatform} />}>現在只有慢車軌有月台。加蓋之後，走快車軌的車也能停這一站，旅客在對面換車</Item>}
    {thin && <div className="row"><small>{has ? '有兩股軌道，兩個方向的車可以在這裡交會。' : '這一站也只有一股軌道，兩個方向的車不能在這裡交會。'}</small></div>}
    {thin && (!fixed || has) && <Item pic="passing" name="交會側線" on={has} why={p} action={<Build on={has} cost={p.total} left={left} name="交會側線" onClick={onPassing} />}>多一股軌道，一班車停著等，對向的車從旁邊開過去</Item>}
    {!thin && (fixed ? has : !bare || has) && <Item pic="passing" name="待避線" on={has} why={p} action={<Build on={has} cost={p.total + (wide ? COST.platform : 0)} left={left} name="待避線" hint="build-passing" onClick={onPassing} />}>慢車等候，讓通過的快車先走</Item>}
    {tools.has('platform') && has && !bare && !thin && <Item pic="platform" name="多月台" on={wide} action={<Build on={wide} cost={COST.platform} left={left} name="多月台" words={['改建', '改回']} onClick={onPlatform} />}>停靠的快車也能超車，旅客在對面換車。旁邊有橫渡線時，{QUICK}就能掉頭</Item>}
    {wide && meets !== null && <div className="row"><span>快慢車在此接續</span><b>{meets ? `每小時 ${meets} 次` : '目前沒有'}</b></div>}
    {depot && <div className="row"><span>機廠 <Info>列車可以在這裡掉頭，能停多列，也不擋正線。</Info></span><b>既有</b></div>}
    {(!simple || depot) && !line.single && !thin && <ul className="turns">{ends.map((e) => <li key={e.way}><span>往{e.way}的車以此為終點</span><b className={e.turn ? '' : 'mute'}>{e.turn ? `可掉頭・${depot ? '機廠' : TURN[e.turn.kind]}` : wide && !bare && hw.points[e.near] !== 'siding' ? `還缺${line.stations[e.near].name}─${line.stations[e.near + 1].name}的橫渡線` : '不能掉頭'}</b></li>)}</ul>}
    {!simple && !fixed && !thin && <small>{tools.has('platform') ? '橫渡線與袋狀軌' : '袋狀軌'}請點兩站之間。</small>}
  </>;
}

/** 全線一起加長 */
export function LongTrains({ plan, left, onToggle }: { plan: Plan; left: number; onToggle: () => void }) {
  const on = plan.hardware.long, { longer } = useLine();
  return <Item pic="long" name="加長列車" on={on} action={<Build on={on} cost={COST.long} left={left} name="加長列車" words={['加長', '改回']} onClick={onToggle} />}>{longer}</Item>;
}

/** 全線更新號誌，兩班車可以隔得更近 */
export function Signals({ plan, left, onToggle }: { plan: Plan; left: number; onToggle: () => void }) {
  const on = !!plan.hardware.signal, { signal } = useLine();
  return <Item pic="signal" name="更新號誌" on={on} action={<Build on={on} cost={COST.signal} left={left} name="更新號誌" words={['更新', '改回']} onClick={onToggle} />}>{signal}</Item>;
}

/** 建設額度：總額最大，下面一格一億，深色是已用、黃色是可用 */
export const Funds = ({ spent, total }: { spent: number; total: number }) => <p className="points"><b>{FUND.name}</b><strong><Coin />{money(total)}</strong><span className="pips" aria-hidden="true">{Array.from({ length: total }, (_, k) => <i key={k} className={k < spent ? 'used' : ''} />)}</span><span>已用 {spent}，<b>可用 {total - spent}</b></span><Info>達成要求就會提高，不會減少。拆掉設施，佔用的額度就空出來。</Info></p>;
