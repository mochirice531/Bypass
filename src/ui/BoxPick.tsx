import { useEffect } from 'react';
import type { LineId } from '../data/line.ts';
import { LINES } from '../data/lines/index.ts';
import { SYSTEM_IDS, SYSTEMS } from '../data/systems.ts';
import { boxNow, mainPlan, SLOTS } from './box.ts';
import { Badge } from './LineList.tsx';

/** 沙盒選路線：做好的路線全部能用，不看主線有沒有解鎖 */
export function BoxPick({ onPick, onBack }: { onPick: (id: LineId) => void; onBack: () => void }) {
  const { lines, last } = boxNow();
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onBack]);
  return <div className="box-pick">
    <header className="city-top"><h1>沙盒：選一條路線</h1><button className="back" onClick={onBack}>返回<small>Back</small></button></header>
    <p>不限建設額度，人數與車輛自己調。這裡的班表另外存，不影響主線。</p>
    {SYSTEM_IDS.map((s) => <section key={s}><h2 lang={SYSTEMS[s].theme.lang}>{SYSTEMS[s].name}</h2><div>{SYSTEMS[s].order.filter((id) => LINES[id]).map((id) => {
      const { line } = LINES[id]!, p = lines[id], n = p?.slots.flatMap((x, k) => (x ? [SLOTS[k]] : []));
      return <button key={id} onClick={() => onPick(id)}><Badge id={id} /><b>{line.name}{id === last && <em>上次</em>}</b><small>{n ? `班表${n.join('、')}` : `${line.stations.length} 站${mainPlan(id) ? '，可以拿主線的班表' : ''}`}</small></button>;
    })}</div></section>)}
  </div>;
}
