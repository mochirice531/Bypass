import { Info } from './Info.tsx';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { HOUR } from '../core/params.ts';
import { play, swing } from './sound.ts';
import { setPlaying, setRate, setTime, useClock, usePlaying, useRate, useSkim, useTime } from './clock.ts';
import { PauseIcon, PlayIcon } from './icons.tsx';

export function RateButton({ onSteady }: { onSteady: () => void }) {
  const v = useRate(), skim = useSkim();
  if (skim > v) return <button className="ico rate skim" aria-label={`沒有事要做，自動快轉 ${skim} 倍。按一下改回原速，這次不再快轉`} title="沒有事要做，自動快轉中。按一下改回原速" onClick={onSteady}><small>快轉</small>{skim}×</button>;
  return <button className="ico rate" aria-label={`播放速度 ${v} 倍，按一下切換`} title="播放速度" onClick={() => setRate(v === 1 ? 3 : 1)}>{v}×</button>;
}

export function Clock() { return <time className="now">{useClock()}</time>; }

/** 暫停與繼續，一律在右上角。停著的時候反白；urge：疏運停著時再閃動，提醒要按它才會繼續 */
export function PauseButton({ playing, onToggle, urge }: { playing: boolean; onToggle: () => void; urge?: boolean }) {
  const text = playing ? '暫停列車' : '繼續行駛';
  return <button className={`ico ${playing ? '' : urge ? 'held pulse' : 'held'}`} aria-label={text} title={text} onClick={onToggle}>{playing ? <PauseIcon /> : <PlayIcon />}</button>;
}
export function PlayButton({ urge }: { urge?: boolean }) { const playing = usePlaying(); return <PauseButton {...{ playing, urge }} onToggle={() => setPlaying(!playing)} />; }

export function ClockPanel({ when }: { when: string }) {
  const time = useTime();
  return <>
    <h2><Clock /></h2>
    <label className="row">現在是平日{when}<input type="range" min={0} max={HOUR - 1} step={30} value={time} onChange={(e) => setTime(+e.target.value)} /></label>
    <div className="row"><small>換時段，拖動下方的曲線。</small><Info>路線檢視從早走到晚，走完從清晨重來；編排班表時，停在這個時段的一小時裡循環。</Info></div>
  </>;
}

/** 在路線圖上閃一次的光圈。n 換了才會再閃 */
export interface Burst { n: string; at: number[] }
/** 撞線出現時提醒一聲；全部解開時響一聲，並回傳原本撞線的地方。id 換了（換時段、進疏運）就重新開始比 */
export function useClash(id: string, at: number[] | null): Burst | null {
  const old = useRef<{ id: string; at: number[] } | null>(null), [burst, setBurst] = useState<Burst | null>(null), key = at?.join();
  useEffect(() => {
    if (!at) return;
    const was = old.current; old.current = { id, at };
    if (!was || was.id !== id) { setBurst(null); return; }
    if (was.at.length && !at.length) { play('fixed'); setBurst((b) => ({ n: `${id}${+(b?.n.slice(id.length) ?? 0) + 1}`, at: was.at })); }
    else if (at.length) { setBurst(null); if (!was.at.length) play('warn'); }
  }, [id, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return burst;
}

/** 最擠的地方變鬆還是變擠，用聲音說。id 換了（換時段、進疏運）就重新開始比 */
export function useSwing(id: string, v: number | null) {
  const old = useRef<{ id: string; v: number } | null>(null);
  useEffect(() => { if (v === null) return; const was = old.current; old.current = { id, v }; if (was?.id === id) swing(was.v, v); }, [id, v]);
}

/** 混雜率跟著月台上的人一起降下來，到慶祝時才停 */
export function Fall({ from, to }: { from: number; to: number }) {
  const [v, setV] = useState(from);
  useEffect(() => {
    const t0 = performance.now();
    let id = requestAnimationFrame(function step(t) { const f = Math.min(1, Math.max(0, (t - t0 - 900) / 2700)); setV(from + (to - from) * f * f * (3 - 2 * f)); if (f < 1) id = requestAnimationFrame(step); });
    return () => cancelAnimationFrame(id);
  }, [from, to]);
  return <>{Math.round(v)}%</>;
}

/** 頁尾那一格：改完班表後，暫時寫出這個數字差了多少。變好是白底，變差是黑底 */
export type Gain = { n: number; items: Partial<Record<string, { text: string; good: boolean }>> } | null;
const GAIN = 4500; // 【得失停留多久】毫秒
/** 班表算好後和上一份比。id 換了（換時段、換方向、換路線）就重新開始；還在算時 now 是 null。越低越好的數字才能放進來 */
export function useGain(id: string, now: Record<string, { v: number; unit: string }> | null): Gain {
  const old = useRef<{ id: string; now: NonNullable<typeof now> } | null>(null), [gain, setGain] = useState<Gain>(null), sum = now && Object.values(now).map((x) => x.v).join();
  useEffect(() => { old.current = null; setGain(null); }, [id]);
  useEffect(() => {
    if (!now) return;
    const was = old.current; old.current = { id, now };
    if (was?.id !== id) return;
    const items = Object.fromEntries(Object.entries(now).flatMap(([k, x]) => { const d = x.v - (was.now[k]?.v ?? x.v); return d ? [[k, { text: `${d > 0 ? '+' : '−'}${Math.abs(d)}${x.unit}`, good: d < 0 }]] : []; }));
    if (Object.keys(items).length) setGain((g) => ({ n: (g?.n ?? 0) + 1, items }));
  }, [id, sum]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!gain) return; const t = setTimeout(() => setGain(null), GAIN); return () => clearTimeout(t); }, [gain]);
  return gain;
}
export const GainTag = ({ gain, k }: { gain: Gain; k: string }) => { const x = gain?.items[k]; return x ? <em key={gain!.n} className={`gain ${x.good ? 'good' : ''}`}>{x.text}</em> : null; };

export function Popover({ rect, label, board, onClose, children }: { rect: DOMRect; label: string; board?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState({ left: -999, top: 0 });
  useLayoutEffect(() => {
    const el = ref.current!, place = () => {
      const w = el.offsetWidth, h = el.offsetHeight;
      setPos({ left: innerWidth < 700 ? (innerWidth - w) / 2 : Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2)), top: rect.bottom + 8 + h > innerHeight ? Math.max(8, rect.top - h - 8) : rect.bottom + 8 });
    };
    place();
    // 內容晚一點才算好時會變高，要重新放，按鈕才不會掉到畫面外
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rect]);
  useEffect(() => { ref.current?.focus(); }, [rect]);
  return <div className={`pop ${board ? 'board' : ''}`} ref={ref} role="dialog" aria-label={label} tabIndex={-1} style={pos}>{!board && <button className="close" aria-label="關閉" onClick={onClose}><svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" /></svg></button>}{children}</div>;
}
