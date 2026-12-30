import { useEffect, useRef, useState } from 'react';
import { HARD, LINES, UNLOCK } from '../data/lines/index.ts';
import type { SystemId } from '../data/network.ts';
import { SYSTEM_IDS, SYSTEMS } from '../data/systems.ts';
import { ArrowIcon, Hard } from './icons.tsx';
import { Info } from './Info.tsx';
import { NetMap } from './NetMap.tsx';
import { cityNow, saveOf, systemNow } from './save.ts';

const builtOf = (id: SystemId) => SYSTEMS[id].order.filter((x) => LINES[x]);

/** 選擇鐵路系統：左邊選，說明與「開始」固定在右邊（手機在下方），和選擇路線同一種排法。全部開放，只建議第一次玩的人先選臺北 */
export function Systems({ onPick, onBack }: { onPick: (id: SystemId) => void; onBack: () => void }) {
  const now = systemNow().id, fresh = SYSTEM_IDS.every((id) => !Object.keys(saveOf(id).lines).length), [pick, setPick] = useState<SystemId>(fresh ? 'taipei' : now), go = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onBack]);
  const s = SYSTEMS[pick], save = pick === now ? cityNow() : saveOf(pick), built = builtOf(pick), need = built.filter((x) => !UNLOCK[x]), done = need.filter((x) => (save.lines[x]?.best ?? 0) >= LINES[x]!.course.goals.length).length, hard = built.map((x) => HARD[x]), low = Math.min(...hard), top = Math.max(...hard);
  return <div className="systems">
    <header className="city-top"><h1>選擇鐵路系統 <Info>每個系統的進度分開存，隨時可以換。</Info></h1><button className="back" onClick={onBack}>返回<small>Back</small></button></header>
    <div className="city-body">
      <ul>{SYSTEM_IDS.map((id) => { const x = SYSTEMS[id], lines = builtOf(id); return <li key={id} style={x.theme.vars as React.CSSProperties}>
        {/* 焦點移到「開始」：用鍵盤連按兩次 Enter 就能進去 */}
        <button className="sys-card" aria-pressed={pick === id} onClick={(e) => { setPick(id); e.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); go.current?.focus({ preventScroll: true }); }}>
          <span className="sys-name"><b lang={x.theme.lang}>{x.name}</b>{fresh ? id === 'taipei' && <em>建議</em> : id === now && <em>目前</em>}</span>
          <NetMap lines={lines} pale={x.order.filter((l) => !lines.includes(l))} labels="none" tagScale={2} />
        </button>
      </li>; })}</ul>
      <aside className="city-card" aria-live="polite" style={{ ...s.theme.vars, '--line': 'var(--sign)', '--on-line': '#fff' } as React.CSSProperties}>
        <div className="city-name"><h2 lang={s.theme.lang}>{s.name}<small>{s.en}</small></h2></div>
        {fresh && pick === 'taipei' && <p className="city-why"><b>建議</b>第一次玩，從這裡開始。</p>}
        <p>{s.about}</p>
        <dl>
          <div><dt>路線</dt><dd>{built.length} 條</dd></div>
          <div><dt>難度</dt><dd className="sys-hard"><Hard n={low} />{top > low && <><small>到</small><Hard n={top} /></>}</dd></div>
          <div><dt>完成</dt><dd>{done} / {need.length}</dd></div>
        </dl>
        {built.length < s.order.length && <p className="mute">灰色的路線還在準備。</p>}
        <button ref={go} className="city-go" onClick={() => onPick(pick)}>{Object.keys(save.lines).length ? '繼續' : '開始'}<ArrowIcon /></button>
      </aside>
    </div>
  </div>;
}
