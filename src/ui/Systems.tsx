import { useEffect } from 'react';
import { HARD, LINES, UNLOCK } from '../data/lines/index.ts';
import type { SystemId } from '../data/network.ts';
import { SYSTEM_IDS, SYSTEMS } from '../data/systems.ts';
import { ArrowIcon, Hard } from './icons.tsx';
import { NetMap } from './NetMap.tsx';
import { cityNow, saveOf, systemNow } from './save.ts';

/** 選擇鐵路系統：一個系統一塊告示牌，各用自己的樣式。全部開放，只建議第一次玩的人先選臺北 */
export function Systems({ onPick, onBack }: { onPick: (id: SystemId) => void; onBack: () => void }) {
  const now = systemNow().id, fresh = SYSTEM_IDS.every((id) => !Object.keys(saveOf(id).lines).length);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onBack]);
  return <div className="systems">
    <header className="city-top"><h1>選擇鐵路系統</h1><button className="back" onClick={onBack}>返回<small>Back</small></button></header>
    <ul>{SYSTEM_IDS.map((id) => {
      const s = SYSTEMS[id], save = id === now ? cityNow() : saveOf(id), built = s.order.filter((x) => LINES[x]), need = built.filter((x) => !UNLOCK[x]), done = need.filter((x) => (save.lines[x]?.best ?? 0) >= LINES[x]!.course.goals.length).length, played = Object.keys(save.lines).length > 0;
      return <li key={id} data-sign={s.theme.sign} style={s.theme.vars as React.CSSProperties}>
        <button onClick={() => onPick(id)}>
          <span className="sys-name"><b lang={s.theme.lang}>{s.name}</b><small>{s.en}</small>{fresh ? id === 'taipei' && <em>第一次玩，建議先選這裡</em> : id === now && <em>目前</em>}</span>
          <NetMap lines={built} pale={s.order.filter((x) => !built.includes(x))} labels="none" tagScale={2} />
          <span className="sys-about">{s.about}</span>
          <span className="sys-more"><small>{built.length < s.order.length ? `${built.length} 條路線可以玩，其他還在準備` : `${built.length} 條路線`}</small><small className="sys-hard">難度 <Hard n={Math.min(...built.map((x) => HARD[x]))} />{Math.max(...built.map((x) => HARD[x])) > Math.min(...built.map((x) => HARD[x])) && <>到 <Hard n={Math.max(...built.map((x) => HARD[x]))} /></>}</small><small>完成 {done} / {need.length}</small></span>
          <span className="sys-go">{played ? '繼續' : '開始'}<ArrowIcon /></span>
        </button>
        <p className="sys-foot">{s.foot}{s.own}</p>
      </li>;
    })}</ul>
    <p>每個系統的進度分開存，隨時可以換。</p>
  </div>;
}
