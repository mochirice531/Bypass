import { useEffect, useRef, useState } from 'react';
import { HARD, LINES, UNLOCK } from '../data/lines/index.ts';
import type { SystemId } from '../data/network.ts';
import { SYSTEM_IDS, SYSTEMS } from '../data/systems.ts';
import { ArrowIcon, Hard } from './icons.tsx';
import { Info } from './Info.tsx';
import { NetMap } from './NetMap.tsx';
import { cityNow, saveOf, systemNow } from './save.ts';
import { play } from './sound.ts';

/** 選擇鐵路系統：先只看名稱與路網圖，點開才換上那個系統的顏色，並出現說明與「開始」。全部開放，只建議第一次玩的人先選臺北 */
export function Systems({ onPick, onBack }: { onPick: (id: SystemId) => void; onBack: () => void }) {
  const now = systemNow().id, fresh = SYSTEM_IDS.every((id) => !Object.keys(saveOf(id).lines).length), [open, setOpen] = useState<SystemId | null>(null), list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; if (!open) { onBack(); return; } list.current?.querySelector<HTMLElement>('.open .sys-card')?.focus(); setOpen(null); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onBack, open]);
  // 焦點移到「開始」：用鍵盤連按兩次 Enter 就能進去
  useEffect(() => {
    const el = open && list.current?.querySelector('.open');
    if (!el) return;
    el.querySelector<HTMLElement>('.sys-go')?.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }, [open]);
  return <div className="systems">
    <header className="city-top"><h1>選擇鐵路系統 <Info>每個系統的進度分開存，隨時可以換。</Info></h1><button className="back" onClick={onBack}>返回<small>Back</small></button></header>
    <ul ref={list}>{SYSTEM_IDS.map((id) => {
      const s = SYSTEMS[id], save = id === now ? cityNow() : saveOf(id), built = s.order.filter((x) => LINES[x]), need = built.filter((x) => !UNLOCK[x]), done = need.filter((x) => (save.lines[x]?.best ?? 0) >= LINES[x]!.course.goals.length).length, played = Object.keys(save.lines).length > 0, on = open === id, hard = built.map((x) => HARD[x]), low = Math.min(...hard), top = Math.max(...hard);
      return <li key={id} className={on ? 'open' : undefined} data-sign={s.theme.sign} style={s.theme.vars as React.CSSProperties}>
        <button className="sys-card" aria-expanded={on} onClick={() => { play('tap'); setOpen(on ? null : id); }}>
          <span className="sys-name"><b lang={s.theme.lang}>{s.name}</b>{fresh ? id === 'taipei' && <em>第一次玩，先選這裡</em> : id === now && <em>目前</em>}</span>
          <NetMap lines={built} pale={s.order.filter((x) => !built.includes(x))} labels="none" tagScale={2} />
        </button>
        {on && <div className="sys-more">
          <p className="sys-about"><small>{s.en}</small>{s.about}</p>
          <p className="sys-facts"><span>{built.length < s.order.length ? `${built.length} 條路線可以玩，其他還在準備` : `${built.length} 條路線`}</span><span className="sys-hard">難度 <Hard n={low} />{top > low && <>到 <Hard n={top} /></>}</span><span>完成 {done} / {need.length}</span></p>
          <button className="sys-go" onClick={() => onPick(id)}>{played ? '繼續' : '開始'}<ArrowIcon /></button>
          <p className="sys-foot">{s.own} <Info label="資料從哪裡來">{s.foot}</Info></p>
        </div>}
      </li>;
    })}</ul>
  </div>;
}
