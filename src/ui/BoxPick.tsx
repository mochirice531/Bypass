import { Info } from './Info.tsx';
import { useEffect } from 'react';
import type { LineId } from '../data/line.ts';
import { LINES } from '../data/lines/index.ts';
import { SYSTEM_IDS, SYSTEMS } from '../data/systems.ts';
import { boxNow, mainPlan, SLOTS } from './box.ts';
import { NextIcon } from './icons.tsx';
import { Badge } from './LineList.tsx';
import { owns } from './own.ts';

const able = (id: LineId) => !!LINES[id] && !LINES[id].line.ring;
/** 沙盒選路線：做好的路線全部能用，不看主線有沒有解鎖 */
export function BoxPick({ onPick, onBack, onShop }: { onPick: (id: LineId) => void; onBack: () => void; onShop: () => void }) {
  const { lines, last } = boxNow();
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onBack]);
  return <div className="box-pick">
    <header className="city-top"><h1>沙盒：選一條路線 <Info>不限建設額度，人數與車輛自己調。這裡的班表另外存，不影響主線。</Info></h1><button className="back" onClick={onBack}>返回<small>Back</small></button></header>
    {/* 環狀線的五格還沒接進沙盒 */ SYSTEM_IDS.filter((s) => SYSTEMS[s].order.some(able)).map((s) => <section key={s}><h2 lang={SYSTEMS[s].theme.lang}>{SYSTEMS[s].name}</h2><div>{SYSTEMS[s].order.filter(able).map((id) => {
      const { line } = LINES[id]!, p = lines[id], n = p?.slots.flatMap((x, k) => (x ? [SLOTS[k]] : []));
      return <button key={id} onClick={() => onPick(id)}><Badge id={id} /><b>{line.name}{id === last && <em>上次</em>}</b><small>{n ? `班表${n.join('、')}` : `${line.stations.length} 站${mainPlan(id) ? '，可以拿主線的班表' : ''}`}</small></button>;
    })}</div></section>)}
    <section><h2>自製路線</h2><div>{owns().map((x) => { const { line } = LINES[x.id]!, p = lines[x.id]; return <button key={x.id} onClick={() => onPick(x.id)}><Badge id={x.id} /><b>{line.name}{x.id === last && <em>上次</em>}</b><small>{p ? `班表${p.slots.flatMap((v, k) => (v ? [SLOTS[k]] : [])).join('、')}` : `${line.stations.length} 站`}，玩家自製</small></button>; })}</div><button className="txt fwd to-shop" onClick={() => onShop()}>{owns().length ? '到路線工坊' : '到路線工坊做一條'}<NextIcon /></button></section>
  </div>;
}
