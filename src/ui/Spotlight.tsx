import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Hint } from '../data/hints.ts';

const GAP = 26, PAD = 34;

/** 聚光提示。樣式固定，不隨鐵路系統的主題改變 */
export function Spotlight({ hint, onClose }: { hint: Hint; onClose: () => void }) {
  const [spot, setSpot] = useState<{ x: number; y: number; r: number; tilt: number; right: boolean } | null>(null), ref = useRef<HTMLDivElement>(null);
  const target = () => document.querySelector(`[data-hint="${hint.target}"]`);
  useLayoutEffect(() => {
    target()?.scrollIntoView({ block: 'nearest', inline: 'center' });
    const fit = () => {
      const b = target()?.getBoundingClientRect();
      if (!b) { onClose(); return; }
      const x = b.left + b.width / 2, y = b.top + b.height / 2, r = Math.min(Math.hypot(b.width, b.height) / 2, 90) + PAD;
      // 文字沿著聚光圈指向畫面中央的方向排列，斜度限制在好讀的範圍
      const max = innerHeight > innerWidth ? 50 : 33, right = innerWidth / 2 >= x, a = (Math.atan2(innerHeight / 2 - y, Math.abs(innerWidth / 2 - x)) * 180) / Math.PI;
      setSpot({ x, y, r, right, tilt: Math.max(-max, Math.min(max, a)) });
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
    const key = (e: KeyboardEvent) => { if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); onClose(); };
    addEventListener('keydown', key, true);
    return () => { removeEventListener('keydown', key, true); back?.focus?.(); };
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!spot) return null;
  const { x, y, r, tilt, right } = spot, reach = r + GAP;
  return (
    <div className="spotlight" ref={ref} role="dialog" aria-modal="true" aria-label={`${hint.title}。${hint.more}`} tabIndex={-1}
      onClick={(e) => { const hit = Math.hypot(e.clientX - x, e.clientY - y) <= r; const at = target(); onClose(); if (hit) at?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: e.clientX, clientY: e.clientY })); }}>
      <div className="beam" style={{ left: x - r, top: y - r, width: r * 2, height: r * 2 }} />
      <p style={{ left: x, top: y, transform: `rotate(${right ? tilt : -tilt}deg) translate(${right ? reach : -reach}px,-50%)${right ? '' : ' translateX(-100%)'}`, textAlign: right ? 'left' : 'right' }}>
        <b>{hint.title}</b><span>{hint.more}</span>
      </p>
    </div>
  );
}
