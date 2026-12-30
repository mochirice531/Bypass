import { Info } from './Info.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { sideOf, syncMet, syncRange, syncTable, syncWait, type SyncSide } from '../core/sync.ts';
import { norm } from '../core/timetable.ts';
import type { LineId } from '../data/line.ts';
import { LINES } from '../data/lines/index.ts';
import { periodOf } from '../data/periods.ts';
import type { SyncTask } from '../data/sync.ts';
import { goalsOf, lineDone, syncOpen } from './city.ts';
import { Badge } from './LineList.tsx';
import { Check, Money } from './icons.tsx';
import { cityNow, keepSync } from './save.ts';
import { play } from './sound.ts';
import { evaluateOnce } from './useEvaluation.ts';
import './sync.css';

const WIDE = 30; // 【時間軸畫幾分鐘】
const mod = (v: number) => ((v % 60) + 60) % 60;

/** 同時發車：三條線都完成後，把時刻表前後移動，讓換車的人接得上 */
export function SyncCard({ t, onLine }: { t: SyncTask; onLine: (id: LineId) => void }) {
  const open = syncOpen(t), city = cityNow(), old = city.sync?.[t.id], hour = periodOf(t.period);
  const [shift, setShift] = useState(() => old?.shift ?? t.lines.map(() => 0)), [done, setDone] = useState(!!old?.done), [won, setWon] = useState(false), [sides, setSides] = useState<(SyncSide | null)[]>(() => t.lines.map(() => null)), [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!open) return;
    const stop = t.lines.map((id, k) => evaluateOnce(id, cityNow().lines[id]!.plan, undefined, (e) => setSides((l) => l.map((s, n) => (n === k ? sideOf(LINES[id]!, t, e.result) : s))), t.period)), late = setTimeout(() => setSlow(true), 20000);
    return () => { stop.forEach((f) => f()); clearTimeout(late); };
  }, [t, open]);
  const ready = sides.every((s) => s), table = useMemo(() => (ready ? syncTable(sides as SyncSide[]) : null), [ready, sides]), range = useMemo(() => table && syncRange(table), [table]);
  const wait = table && syncWait(table, shift), show = wait !== null && Math.round(wait * 10) / 10, met = !!table && syncMet(t, table, shift), first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; if (!met) return; } else if (!met) return;
    if (!done) { setDone(true); setWon(true); keepSync(t.id, { shift, done: true }); play('clear'); }
  }, [met]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (k: number, m: number) => { const l = shift.map((v, n) => (n === k ? mod(m) : v)); setShift(l); keepSync(t.id, { shift: l, done }); };
  const names = t.lines.map((id) => LINES[id]!.line.name), stuck = !!range && Math.round(range.best * 10) / 10 > t.wait, flat = !!range && range.worst - range.best < 0.6;
  return <aside className="city-card sync" style={{ '--line': '#333', '--on-line': '#fff' } as React.CSSProperties}>
    <div className="city-name event">{t.lines.map((id) => <Badge key={id} id={id} />)}<h2>{t.station}的{t.name}<small>城市任務，三條線一起對時</small></h2></div>
    <p>{t.story}</p>
    {!open ? <><dl>{t.lines.map((id) => { const g = goalsOf(id); return <div key={id}><dt>{LINES[id]!.line.name}的目標</dt><dd className={g.best < g.all ? 'warn' : ''}>{g.best} / {g.all}</dd></div>; })}</dl>
      <p className="city-lock">三條線都達成全部目標就開放。</p><div className="city-ask">{t.lines.filter((id) => !lineDone(id)).map((id) => <button key={id} className="txt" onClick={() => onLine(id)}>看{LINES[id]!.line.name}</button>)}</div></>
      : !table ? <p role="status">{slow ? '還在計算。若一直沒有結果，請先看三條線的班表有沒有紅色的問題。' : `正在計算三條線${hour.name}的班表。`}</p>
        : <>
          <dl aria-live="polite">
            <div><dt>換車平均多等</dt><dd className={Number(show) <= t.wait ? 'ok' : 'warn'}><b>{Number(show).toFixed(1)}</b> 分<small>目標 {t.wait} 分以內</small></dd></div>
            <div><dt>{hour.name}三條線合計</dt><dd className={table.fleet <= t.fleet ? 'ok' : 'warn'}><b>{table.fleet}</b> 組<small>目標 {t.fleet} 組以內</small></dd></div>
          </dl>
          {done && <p className="sync-done"><Check />{won ? '完成了。三條線各得 ' : '已經完成。'}{won && <Money v={t.trust} plus />}</p>}
          <Board {...{ t, shift }} sides={sides as SyncSide[]} />
          {t.lines.map((id, k) => k > 0 && <div key={id} className="sync-move"><label htmlFor={`sync-${id}`}><Badge id={id} />{names[k]}往後移<output>{shift[k]} 分</output></label>
            <button aria-label={`${names[k]}少移 1 分`} onClick={() => move(k, shift[k] - 1)}>−</button><input id={`sync-${id}`} type="range" min={0} max={59} value={shift[k]} onChange={(e) => move(k, +e.target.value)} /><button aria-label={`${names[k]}多移 1 分`} onClick={() => move(k, shift[k] + 1)}>＋</button></div>)}
          <p className="sync-tip">{table.fleet > t.fleet ? `車用太多了。到路線裡，把${hour.name}的班次開少一點。` : stuck ? `這三份班表怎麼移，最少都要多等 ${range!.best.toFixed(1)} 分。${flat ? '班距合不起來。' : ''}到路線裡，把${hour.name}的班次改成一樣，或剛好是兩倍。` : met ? '移動時刻不會讓任何一條線變擠，可以繼續找更短的。' : t.tip}</p>
          <details><summary>誰換到哪條線，多等幾分</summary><dl>{t.lines.flatMap((a, x) => t.lines.map((b, y) => x !== y && <div key={a + b}><dt>{names[x]} → {names[y]}</dt><dd>{table.min[x][y][mod(shift[y] - shift[x])].toFixed(1)} 分</dd></div>))}</dl></details>
          <div className="city-ask">{t.lines.map((id) => <button key={id} className="txt" onClick={() => onLine(id)}>看{LINES[id]!.line.name}</button>)}</div>
        </>}
    <p className="mute">怎麼算「多等」 <Info>和「走到月台時，最快的車剛好要開」相比，晚幾分鐘到目的地。{t.source}</Info></p>
  </aside>;
}

/** 同一條時間軸上，三條線在交會站的到站與開出。空心是往大阪梅田的車到站，實心是往郊外的車開出 */
function Board({ t, sides, shift }: { t: SyncTask; sides: SyncSide[]; shift: number[] }) {
  const x = (m: number) => 14 + (m / WIDE) * 296, at = (s: number, k: number) => norm(s + shift[k] * 60) / 60, H = 46;
  return <figure className="sync-board"><svg viewBox={`0 0 324 ${H * sides.length + 20}`} role="img" aria-label={`${t.station}三條線半小時內的到站與開出`}>
    {[0, 10, 20, 30].map((m) => <g key={m}><path d={`M${x(m)} 0V${H * sides.length}`} className="grid" /><text x={x(m)} y={H * sides.length + 15}>{m} 分</text></g>)}
    {sides.map((s, k) => { const c = LINES[t.lines[k]]!.color, y = k * H + 23; return <g key={k}>
      <path d={`M${x(0)} ${y}H${x(WIDE)}`} stroke={c} strokeWidth="3" />
      {s.ins.map((v, n) => { const m = at(v.at, k); return m <= WIDE && <circle key={`i${n}`} cx={x(m)} cy={y - 10} r="4.5" fill="#fff" stroke={c} strokeWidth="2.5" />; })}
      {s.outs.map((v, n) => { const m = at(v.at, k); return m <= WIDE && <path key={`o${n}`} d={`M${x(m) - 5} ${y + 5}l10 5.500l-10 5.500z`} fill={c} />; })}
    </g>; })}
  </svg><figcaption><span><svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.500" fill="none" stroke="#333" strokeWidth="2.5" /></svg>往大阪梅田的車到站</span><span><svg viewBox="0 0 12 12"><path d="M1 .5l10 5.500l-10 5.500z" fill="#333" /></svg>往郊外的車開出</span></figcaption></figure>;
}
