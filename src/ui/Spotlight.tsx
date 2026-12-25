import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Hint } from '../data/hints.ts';
import { NextIcon } from './icons.tsx';

const GAP = 26, PAD = 34;

/** 聚光提示。樣式固定，不隨鐵路系統的主題改變 */
export function Spotlight({ hint, step, onClose, onSkip }: { hint: Hint; /** 連續說明的第幾則、共幾則 */ step?: [number, number]; onClose: () => void; onSkip?: () => void }) {
  const [spot, setSpot] = useState<{ x: number; y: number; r: number; tilt: number; right: boolean; /** 手機上照亮畫面中間時，斜排的字放不下，改成水平放在光圈下方 */ under: boolean } | null>(null), ref = useRef<HTMLDivElement>(null), /** 連續說明時每一則的動作不同，按鍵要用最新的 */ acts = useRef({ onClose, onSkip });
  acts.current = { onClose, onSkip };
  const target = () => document.querySelector(hint.target.startsWith('[') ? hint.target : `[data-hint="${hint.target}"]`);
  useLayoutEffect(() => {
    target()?.scrollIntoView({ block: 'nearest', inline: 'center' });
    const fit = () => {
      const b = target()?.getBoundingClientRect();
      if (!b) { acts.current.onClose(); return; }
      const x = b.left + b.width / 2, y = b.top + b.height / 2, r = Math.min(Math.hypot(b.width, b.height) / 2, 90) + PAD;
      // 文字沿著聚光圈指向畫面中央的方向排列，斜度限制在好讀的範圍
      const max = innerHeight > innerWidth ? 50 : 33, right = innerWidth / 2 >= x, a = (Math.atan2(innerHeight / 2 - y, Math.abs(innerWidth / 2 - x)) * 180) / Math.PI;
      setSpot({ x, y, r, right, under: innerWidth < 700 && Math.abs(x - innerWidth / 2) < innerWidth * 0.2 && y > 200 && y + r + 130 < innerHeight, tilt: Math.max(-max, Math.min(max, a)) });
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [hint]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = spot !== null;
  useEffect(() => {
    if (!shown) return;
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape' && acts.current.onSkip) acts.current.onSkip(); else acts.current.onClose(); };
    addEventListener('keydown', key, true);
    return () => { removeEventListener('keydown', key, true); back?.focus?.(); };
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!spot) return null;
  const { x, y, r, tilt, right, under } = spot, reach = r + GAP;
  return (
    <div className="spotlight" data-pop ref={ref} role="dialog" aria-modal="true" aria-label={`${hint.title}。${hint.more}`} tabIndex={-1}
      onClick={(e) => { const hit = Math.hypot(e.clientX - x, e.clientY - y) <= r; const at = target(); onClose(); if (hit && !hint.look) at?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: e.clientX, clientY: e.clientY })); }}>
      <div className="beam" style={{ left: x - r, top: y - r, width: r * 2, height: r * 2 }} />
      <p className={under ? 'under' : undefined} style={under ? { top: y + r + 16 } : { left: x, top: y, transform: `rotate(${right ? tilt : -tilt}deg) translate(${right ? reach : -reach}px,-50%)${right ? '' : ' translateX(-100%)'}`, textAlign: right ? 'left' : 'right' }} aria-live="polite">
        <b>{hint.title}</b><span>{hint.more}</span>
      </p>
      {step && <div className={`tour ${right ? 'right' : ''}`}><span>{step[0]} / {step[1]}</span><button className="txt" title="跳過說明（Esc）" onClick={(e) => { e.stopPropagation(); onSkip?.(); }}>跳過</button><button className="txt fwd">{step[0] < step[1] ? '下一步' : '開始排車'}<NextIcon /></button></div>}
    </div>
  );
}
