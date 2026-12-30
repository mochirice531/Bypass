import { useEffect, useMemo, useState } from 'react';
import { evaluate } from './core/evaluate.ts';
import type { Result } from './core/types.ts';
import { KINDS, level, LIMITS, lineAt, planOf, RING, type Kind } from './data/lines/JO.ts';
import { RingView } from './ui/RingView.tsx';
import { fmt } from './ui/text.ts';

const all = Object.keys(KINDS) as Kind[], line = lineAt(8);
const work = (slots: Kind[]) => { const plan = planOf(slots, line); return { plan, r: evaluate(line, level, plan, line.params!) }; };
/** 環上最擠多少 */
const most = (r: Result) => { let v = 0, i = 0; for (const s of [r.up, r.down]) for (const c of s.crowd) c.slice(0, RING[1]).forEach((x, k) => { if ((x ?? 0) > v) { v = x!; i = k; } }); return { v, i }; };

/** M31 的試作頁，網址加上 ?ring 才會出現：五格的假介面，用來試題目與無盡的環。正式的介面在 M32 做 */
export default function RingLab() {
  const [slots, setSlots] = useState<Kind[]>(['L', 'L', 'L', 'L', 'L']), [on, setOn] = useState(0), [pick, setPick] = useState<number | null>(null);
  const [done, setDone] = useState(() => work(slots)), [look, setLook] = useState<{ i: number; n: number }>(), [busy, setBusy] = useState(false);
  useEffect(() => { if (!busy) return; const t = setTimeout(() => { const d = work(slots); setDone(d); setBusy(false); setLook((l) => ({ i: most(d.r).i, n: (l?.n ?? 0) + 1 })); }, 30); return () => clearTimeout(t); }, [slots, busy]);
  const { plan, r } = done, peak = useMemo(() => most(r), [r]), put = (k: Kind) => { setSlots((l) => l.map((x, i) => (i === on ? k : x))); setBusy(true); };
  const clashes = r.conflicts.filter((c) => c.kind !== 'turn').length;
  const figs: [string, string, string, boolean][] = [
    ['要在天王寺換車', fmt(r.ring!.change), `${fmt(LIMITS.change)} 人以下`, r.ring!.change <= LIMITS.change],
    ['環上最擠', `${Math.round(peak.v)}%`, `${LIMITS.peak}% 以下`, peak.v <= LIMITS.peak],
    ['三個小站平均', `${r.localMin.toFixed(1)} 分`, `${LIMITS.small} 分以下`, r.localMin <= LIMITS.small],
    ['被甩出去', fmt(r.ring!.thrown[0]), `${fmt(LIMITS.thrown)} 人以下`, r.ring!.thrown[0] <= LIMITS.thrown],
  ];
  const s = pick === null ? null : line.stations[pick];
  return <div className="app lab">
    <div className="lab-head"><h1>大阪環狀線（試作）</h1><div className="lab-figs" aria-live="polite">{figs.map(([n, v, need, ok]) => <div key={n} className={ok ? '' : 'no'}><small>{n}</small><b>{v}</b><small>{need}</small></div>)}</div></div>
    <div className="lab-slots">
      <div className="lab-row lab-five" role="group" aria-label="15 分鐘一輪的五格">{slots.map((k, i) => <button key={i} type="button" aria-pressed={i === on} aria-label={`第 ${i + 1} 格：${KINDS[k].name}`} style={{ '--c': KINDS[k].color } as React.CSSProperties} onClick={() => setOn(i)}>{KINDS[k].name}</button>)}</div>
      <p>第 {on + 1} 格換成</p>
      <div className="lab-row" role="group" aria-label="換成哪一種車">{all.map((k) => <button key={k} type="button" disabled={busy || k === slots[on]} onClick={() => put(k)}>{KINDS[k].name}</button>)}</div>
    </div>
    <RingView line={line} plan={plan} result={r} look={look} pick={pick} onPick={setPick} />
    <div className="lab-foot">{busy ? '正在計算。' : s ? <><b>{s.name}</b><span>早上一小時上車 {fmt(pick === RING[1] ? line.stations[0].inn : s.inn)} 人、下車 {fmt(s.out)} 人</span></> : <span>早上 8 時，每 15 分鐘一輪。{clashes ? `有 ${clashes} 處撞線。` : '沒有撞線。'}</span>}</div>
  </div>;
}
