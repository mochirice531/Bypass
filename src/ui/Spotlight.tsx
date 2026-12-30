import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Hint } from '../data/hints.ts';
import { NextIcon } from './icons.tsx';

const GAP = 26, PAD = 34, EDGE = 10;
interface Spot { x: number; y: number; r: number }
/** 文字的位置：斜排時繞著光圈中心轉，right 是在光圈的哪一側；flat 是水平，x、y 是左上角 */
type Seat = { flat: false; tilt: number; right: boolean } | { flat: true; x: number; y: number };
/** 不能壓到的東西：彈出的卡片與說明的按鈕。盡量不壓到的：有字的列 */
const SOLID = '.pop,.spotlight .tour,.spotlight .why', WORDS = 'footer,.status,.surge .edit,.surge .yards,.svc';

/** 替 w×h 的文字找位置：先照原本的方向斜排，會出界或壓到東西時換角度、換邊，最後才改成水平 */
function seatOf({ x, y, r }: Spot, w: number, h: number): Seat {
  const W = innerWidth, H = innerHeight, reach = r + GAP, boxes = (q: string) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect()), solid = boxes(SOLID), words = boxes(WORDS);
  const inside = (b: DOMRect, px: number, py: number, m: number) => px > b.left - m && px < b.right + m && py > b.top - m && py < b.bottom + m;
  /** 在文字範圍取 11×3 個點，算有幾個點放得不好 */
  const cost = (at: (u: number, v: number) => [number, number]) => {
    let sum = 0;
    for (let k = 0; k <= 10; k++) for (const v of [0, 0.5, 1]) {
      const [px, py] = at(k / 10, v);
      if (px < EDGE || px > W - EDGE || py < EDGE || py > H - EDGE) sum += 20;
      if (Math.hypot(px - x, py - y) < r + 6) sum += 20;
      if (solid.some((b) => inside(b, px, py, 6))) sum += 20;
      if (words.some((b) => inside(b, px, py, 0))) sum += 0.5;
    }
    return sum;
  };
  // 文字沿著聚光圈指向畫面中央的方向排列，斜度限制在好讀的範圍
  const max = H > W ? 50 : 33, side = W / 2 >= x, best = Math.max(-max, Math.min(max, (Math.atan2(H / 2 - y, Math.abs(W / 2 - x)) * 180) / Math.PI));
  const seats: { seat: Seat; v: number }[] = [];
  for (const right of [side, !side]) for (const tilt of [best, ...Array.from({ length: 13 }, (_, k) => -max + (k * max) / 6)]) {
    const a = ((right ? tilt : -tilt) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    seats.push({ seat: { flat: false, tilt, right }, v: Math.abs(tilt - best) * 0.03 + (right === side ? 0 : 1.5) + cost((u, v) => { const l = (right ? reach : -reach - w) + u * w, t = (v - 0.5) * h; return [x + l * c - t * s, y + l * s + t * c]; }) });
  }
  const left = Math.max(16, Math.min(W - 16 - w, x - w / 2)), card = document.querySelector('.pop')?.getBoundingClientRect();
  for (const top of [y + r + 16, y - r - 16 - h, ...(card ? [card.bottom + 16, card.top - 16 - h] : [])]) seats.push({ seat: { flat: true, x: left, y: top }, v: 4 + cost((u, v) => [left + u * w, top + v * h]) });
  return seats.reduce((p, q) => (q.v < p.v ? q : p)).seat;
}

/** 為什麼蓋在這一站：上排是現在，下排是蓋了之後 */
function Why({ from, to, low }: { from: string; to: string; low: boolean }) {
  const car = (x: number, y: number, text: string, fast?: boolean) => <g><rect x={x} y={y - 11} width={46} height={22} rx={5} fill={fast ? '#D6246E' : '#fff'} stroke="#111" strokeWidth={fast ? 0 : 2.5} /><text x={x + 23} y={y + 4.500} textAnchor="middle" fontSize={13} fontWeight={700} fill={fast ? '#fff' : '#111'}>{text}</text></g>;
  const row = (y: number, name: string, body: React.ReactNode) => <g><text x={10} y={y + 5} fontSize={14} fontWeight={700}>{name}</text><path d={`M84 ${y}H430`} stroke="#B9B2A7" strokeWidth={5} />{body}</g>;
  return <svg className={`why ${low ? 'low' : ''}`} viewBox="0 0 450 168" role="img" aria-label={`現在快車在${to}追上慢車。慢車先停在${from}，快車就能先走`}>
    <text x={130} y={20} textAnchor="middle" fontSize={14} fontWeight={700}>{from}</text><text x={370} y={20} textAnchor="middle" fontSize={14} fontWeight={700}>{to}</text>
    <path d="M130 28V158M370 28V158" stroke="#DDD" strokeWidth={2} />
    {row(56, '現在', <><path d="M130 56H310" stroke="#D6246E" strokeWidth={5} />{car(300, 56, '快車', true)}{car(350, 56, '慢車')}<path d="M342 38l12 12M354 38l-12 12" stroke="#C8102E" strokeWidth={4} /></>)}
    {row(116, '蓋了', <><path d="M92 116q12 28 26 28h28q14 0 26-28" fill="none" stroke="#B9B2A7" strokeWidth={5} /><path d="M130 116H376m-9-8 9 8-9 8" fill="none" stroke="#D6246E" strokeWidth={5} />{car(240, 116, '快車', true)}{car(108, 144, '慢車')}</>)}
  </svg>;
}

/** 聚光提示。樣式固定，不隨鐵路系統的主題改變 */
export function Spotlight({ hint, step, onClose, onSkip }: { hint: Hint; /** 連續說明的第幾則、共幾則 */ step?: [number, number]; onClose: () => void; onSkip?: () => void }) {
  const [spot, setSpot] = useState<Spot | null>(null), [seat, setSeat] = useState<Seat | null>(null), words = useRef<HTMLParagraphElement>(null), ref = useRef<HTMLDivElement>(null), /** 連續說明時每一則的動作不同，按鍵要用最新的 */ acts = useRef({ onClose, onSkip });
  acts.current = { onClose, onSkip };
  const target = () => document.querySelector(hint.target.startsWith('[') ? hint.target : `[data-hint="${hint.target}"]`);
  useLayoutEffect(() => {
    const first = target();
    (first?.closest('[data-reach]') ?? first)?.scrollIntoView({ block: 'center', inline: 'center' });
    const fit = () => {
      const b = target()?.getBoundingClientRect();
      if (!b) { acts.current.onClose(); return; }
      const x = b.left + b.width / 2, y = b.top + b.height / 2, r = Math.min(Math.hypot(b.width, b.height) / 2, 90) + PAD;
      setSpot({ x, y, r });
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [hint]); // eslint-disable-line react-hooks/exhaustive-deps
  // 量過文字的大小才知道放哪裡
  useLayoutEffect(() => { const p = words.current; if (spot && p) setSeat(seatOf(spot, p.offsetWidth, p.offsetHeight)); }, [spot, hint]);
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
  const { x, y, r } = spot, reach = r + GAP, foot = document.querySelector('footer')?.getBoundingClientRect();
  const press = (e: { clientX: number; clientY: number }) => target()?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: e.clientX, clientY: e.clientY }));
  /** 光圈外也算點到：同一條時間軸，或這一站的站名 */
  const reached = (px: number, py: number) => {
    const at = target(), area = at?.closest('[data-reach]') ?? at, name = at?.getAttribute('data-at');
    return document.elementsFromPoint(px, py).some((el) => !!area?.contains(el) || (!!name && !!el.closest(`[data-name="${name}"]`)));
  };
  return (
    <div className="spotlight" data-pop ref={ref} role="dialog" aria-modal="true" aria-label={`${hint.title}。${hint.more}`} tabIndex={-1}
      onClick={(e) => { const hit = !hint.look && (Math.hypot(e.clientX - x, e.clientY - y) <= r || reached(e.clientX, e.clientY)); onClose(); if (hit) press(e); }}>
      <div className="beam" style={{ left: x - r, top: y - r, width: r * 2, height: r * 2 }} />
      <p ref={words} className={seat?.flat ? 'flat' : undefined} style={!seat ? { visibility: 'hidden' } : seat.flat ? { left: seat.x, top: seat.y } : { left: x, top: y, transform: `rotate(${seat.right ? seat.tilt : -seat.tilt}deg) translate(${seat.right ? reach : -reach}px,-50%)${seat.right ? '' : ' translateX(-100%)'}`, textAlign: seat.right ? 'left' : 'right' }} aria-live="polite">
        <b>{hint.title}</b><span>{hint.more}</span>
      </p>
      {hint.why && <Why {...hint.why} low={y < innerHeight / 2} />}
      {step && <div className={`tour ${innerWidth / 2 >= x ? 'right' : ''}`} style={foot && { bottom: innerHeight - foot.top + 12 }}><span>{step[0]} / {step[1]}</span><button className="txt" title="跳過說明（Esc）" onClick={(e) => { e.stopPropagation(); onSkip?.(); }}>跳過</button><button className="txt fwd" onClick={hint.act ? (e) => { e.stopPropagation(); onClose(); press({ clientX: x, clientY: y }); } : undefined}>{hint.act ?? '下一步'}<NextIcon /></button></div>}
    </div>
  );
}
