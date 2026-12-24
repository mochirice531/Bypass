import type { ReactNode } from 'react';
import type { Line, Plan, Points } from '../core/types.ts';
import { turnAt } from '../core/hardware.ts';
import { COST, FUND, money, price, type Price, type Work } from '../core/trust.ts';
import type { Tool } from '../core/unlock.ts';
import { level } from '../data/level.ts';
import { Coin } from './icons.tsx';
import { Pic, type Picture } from './Pictures.tsx';

const TURN = { free: '不擋正線', siding: '袋狀軌', loop: '待避線' };

const OPTIONS: { id: Points; name: string; /** 圖示下的短名 */ tag: string }[] = [
  { id: '/', name: '右上道岔', tag: '右上' }, { id: '\\', name: '右下道岔', tag: '右下' }, { id: 'x', name: '交叉道岔', tag: '交叉' }, { id: 'siding', name: '袋狀軌', tag: '袋狀軌' },
];

/** 為什麼是這個價錢：在基本費用上加多少 */
const Why = ({ p }: { p: Price }) => <span className="fee" title="在基本費用上再加"><span className={p.busy ? 'up' : ''}>+{p.busy} {['人流少', '人流多', '人流很多'][p.busy]}</span><span>+{p.under} {p.under ? '地下' : '地面'}施工</span></span>;

/** 加蓋、拆除按鈕：額度不夠時寫出還差多少 */
function Build({ on, cost, left, name, words = ['加蓋', '拆除'], onClick }: { on: boolean; cost: number; left: number; name: string; words?: [string, string]; onClick: () => void }) {
  const lack = !on && cost > left;
  return <button className={`txt ${on ? 'quiet' : 'on'}`} aria-label={`${on ? words[1] : words[0]}${name}，${on ? '空出' : '佔用'} ${money(cost)}`} disabled={lack} onClick={onClick}>{lack ? `還差 ${money(cost - left)}` : on ? `${words[1]}，空出 ${money(cost)}` : `${words[0]}　${money(cost)}`}</button>;
}

/** 一種擴建：小圖例、名稱與用途、按鈕 */
const Item = ({ pic, name, on, why, children, action }: { pic: Picture; name: string; on: boolean; why?: Price; children: ReactNode; action: ReactNode }) => (
  <div className={`work ${on ? 'on' : ''}`}><Pic kind={pic} /><b>{name}{on && <em>已完成</em>}</b>{action}<div>{why && <Why p={why} />}<small>{children}</small></div></div>
);

export function SectionGear({ line, plan, i, tools, left, onSet, onQuad }: { line: Line; plan: Plan; i: number; tools: Set<Tool>; /** 還能用的額度 */ left: number; onSet: (v: Points | null) => void; onQuad: () => void }) {
  const hw = plan.hardware, start = level.start.hardware, now = hw.points[i] ?? null, n = (k: number) => line.stations[k].name;
  const high = n(line.stations.length - 1), low = n(0);
  const kind = (o: Points | null): Work | null => (o === null ? null : o === 'siding' ? 'siding' : 'crossover'), cost = (o: Points | null) => { const k = kind(o); return !k || kind(start.points[i] ?? null) === k ? 0 : price(line, k, i).total; };
  const lack = (o: Points | null) => cost(o) - cost(now) - left;
  // 這裡的設備讓哪些終點能掉頭
  const does = ([['to', high, now === 'siding' ? i : i + 1], ['from', low, now === 'siding' ? i + 1 : i]] as const).map(([side, way, at]) => {
    const ok = now && turnAt(line, hw, at, side);
    return { text: `往${way}的車，終點${n(at)}`, ok: Boolean(ok), note: ok ? TURN[ok.kind] : `${n(at)}還要有待避線` };
  });
  const NOTE: Record<string, string> = {
    '/': '進站前切到對向的待避線，穿越時擋住對向來車約 1 分鐘。',
    '\\': '停進原方向的待避線，離站時才切過去，擋住後方來車約 1 分鐘。',
    x: '兩種走法都行，自動選不擋尖峰方向的一種。',
    siding: '掉頭不擋正線。只停得下一列，要等下一班車開走才空出來。沒有車在這裡掉頭時，慢車也能進來讓車。',
  };
  const quad = price(line, 'quad', i), wide = hw.quad.includes(i);
  return <>
    <h2>{n(i)} ─ {n(i + 1)}</h2>
    <Why p={tools.has('gear') ? price(line, 'siding', i) : quad} />
    {tools.has('gear') && <>
      <div className="gear" role="group" aria-label="區間設備">
        {OPTIONS.map((o) => { const on = o.id === now, no = !on && lack(o.id) > 0, c = cost(o.id); return (
          <button key={o.name} aria-label={`${o.name}${c ? `，${money(c)}` : '，不佔額度'}`} title={no ? `${o.name}：還差 ${money(lack(o.id))}` : o.name} aria-pressed={on} disabled={no} onClick={() => onSet(o.id)}>
            <Pic kind={o.id} /><b>{o.tag}</b><small>{on ? '使用中' : c ? money(c) : '不佔額度'}</small>
          </button>); })}
      </div>
      {now ? <>
        <b>{OPTIONS.find((o) => o.id === now)!.name}</b>
        <ul className="turns">{does.map((t) => <li key={t.text}><span>{t.text}</span><b className={t.ok ? '' : 'mute'}>{t.ok ? `可掉頭・${t.note}` : t.note}</b></li>)}</ul>
        <div className="row"><small>{NOTE[now]}</small><button className="txt quiet" onClick={() => onSet(null)}>拆除{cost(now) > 0 && `，空出 ${money(cost(now))}`}</button></div>
      </> : <small>正線方向固定，不能掉頭。袋狀軌可以掉頭，道岔要搭配待避線或端點站。</small>}
    </>}
    {tools.has('works') && <>{tools.has('gear') && <hr />}
      <Item pic="quad" name="增建軌道" on={wide} action={<Build on={wide} cost={quad.total} left={left} name="增建軌道" onClick={onQuad} />}>快車走外側兩股，連續兩段以上才有效</Item>
    </>}
  </>;
}

/** 沒開放袋狀軌與道岔時，不顯示掉頭相關的資訊 */
export function StationGear({ line, plan, i, tools, left, meets, onPassing, onPlatform }: { line: Line; plan: Plan; i: number; tools: Set<Tool>; left: number; /** 每小時有幾次快慢車同時停靠 */ meets: number | null; onPassing: () => void; onPlatform: () => void }) {
  const hw = plan.hardware, end = line.stations.length - 1, simple = !tools.has('gear');
  const ends = ([['to', end], ['from', 0]] as const).map(([side, e]) => ({ way: line.stations[e].name, turn: turnAt(line, hw, i, side), origin: i === (side === 'to' ? 0 : end) })).filter((e) => !e.origin);
  const depot = hw.depot.includes(i), has = hw.passing.includes(i), wide = hw.platform.includes(i), p = price(line, 'passing', i);
  return <>
    <Item pic="passing" name="待避線" on={has} why={p} action={<Build on={has} cost={p.total + (wide ? COST.platform : 0)} left={left} name="待避線" onClick={onPassing} />}>慢車等候，讓通過的快車先走{simple ? '' : '。加上道岔能掉頭'}</Item>
    {tools.has('platform') && has && <Item pic="platform" name="多月台" on={wide} action={<Build on={wide} cost={COST.platform} left={left} name="多月台" words={['改建', '改回']} onClick={onPlatform} />}>停靠的快車也能超車，旅客在對面換車。疏運時能多停一會</Item>}
    {wide && meets !== null && <div className="row"><span>快慢車在此接續</span><b>{meets ? `每小時 ${meets} 次` : '目前沒有'}</b></div>}
    {depot && <div className="row"><span>機廠<small>列車可以在這裡掉頭，能停多列，也不擋正線</small></span><b>既有</b></div>}
    {(!simple || depot) && <ul className="turns">{ends.map((e) => <li key={e.way}><span>往{e.way}的車以此為終點</span><b className={e.turn ? '' : 'mute'}>{e.turn ? `可掉頭・${depot ? '機廠' : TURN[e.turn.kind]}` : '不能掉頭'}</b></li>)}</ul>}
    {!simple && <small>道岔與袋狀軌請點兩站之間。</small>}
  </>;
}

/** 全線一起加長 */
export function LongTrains({ plan, left, onToggle }: { plan: Plan; left: number; onToggle: () => void }) {
  const on = plan.hardware.long;
  return <Item pic="long" name="加長列車" on={on} action={<Build on={on} cost={COST.long} left={left} name="加長列車" words={['加長', '改回']} onClick={onToggle} />}>全線月台與車輛由 6 節加長為 8 節，每班多載三分之一</Item>;
}

/** 建設額度：總額最大，下面一格一億，深色是已用、黃色是可用 */
export const Funds = ({ spent, total }: { spent: number; total: number }) => <p className="points"><b>{FUND.name}</b><strong><Coin />{money(total)}</strong><span className="pips" aria-hidden="true">{Array.from({ length: total }, (_, k) => <i key={k} className={k < spent ? 'used' : ''} />)}</span><span>已用 {spent}，<b>可用 {total - spent}</b></span><span className="mute">達成要求就會提高，不會減少。拆掉設施，佔用的額度就空出來。</span></p>;
