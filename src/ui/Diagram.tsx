import { clusters } from '../core/clusters.ts';
import { conflictNote, placeNotes } from '../core/notes.ts';
import { memo } from 'react';
import type { Dir, Line, Plan, Result, Service, Train } from '../core/types.ts';
import { HOUR, PARAMS } from '../core/params.ts';
import { trainPos } from './LineView.tsx';
import { useTime } from './clock.ts';
import { scenario } from '../data/current.ts';
import { meetings } from '../core/schedule.ts';

interface Props { line: Line; shown: { plan: Plan; result: Result }; dir: Dir; width: number }

export const clock = (s: number) => `${scenario.hour}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;

/** 把同一段、同一組車種的撞線合併，並給出修法 */
export function conflictSummary(line: Line, plan: Plan, result: Result, dir: Dir) {
  const groups = new Map<string, { text: string; count: number }>();
  for (const c of result.conflicts.filter((x) => x.dir === dir)) {
    const sv = (k: number): Service => plan.services[result.trains[k].service];
    const [a, b] = [sv(c.a), sv(c.b)], [fast, slow] = a.skip.length >= b.skip.length ? [a, b] : [b, a];
    const name = (i: number) => line.stations[i].name, where = `${name(c.at)}到${name(c.to)}`;
    const text = c.kind === 'overtake' ? `${where}：${fast.name}追上${slow.name}`
      : c.kind === 'close' ? `${where}：${fast.name}和${slow.name}太近，差 ${c.short} 秒`
      : c.kind === 'turn' ? `${a.name}在${name(c.at)}掉頭時穿越正線，擋到${b.name} ${c.short} 秒`
      : c.kind === 'siding' ? `${where}的袋狀軌同時有兩班車，重疊 ${c.short} 秒`
      : c.kind === 'stay' ? `${a.name}在${name(c.at)}掉頭後沒有班次可接，一直佔著側線`
      : c.kind === 'empty' ? `${a.name}從${name(c.at)}開出，但側線裡沒有車`
      : c.kind === 'loop' ? `${name(c.at)}的待避線同時有兩班車，重疊 ${c.short} 秒`
      : `${name(c.to)}：前車還在月台，差 ${c.short} 秒`;
    const key = `${c.kind}${c.at}${a.id < b.id ? a.id + b.id : b.id + a.id}`, g = groups.get(key);
    if (g) g.count++; else groups.set(key, { text, count: 1 });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

function NowLayer({ W, H, y0, y1, trains, x, y, color }: { W: number; H: number; y0: number; y1: number; trains: Train[]; x: (t: number) => number; y: (p: number) => number; color: (t: Train) => string }) {
  const time = useTime();
  return (
    <svg className="layer" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <line x1={x(time)} x2={x(time)} y1={y0} y2={y1} stroke="#000" strokeWidth={1.5} strokeDasharray="5 4" />
      {trains.map((t, k) => { const p = trainPos(t, time); return p === null ? null : <circle key={k} cx={x(time)} cy={y(p)} r={4.5} fill={color(t)} stroke="#000" strokeWidth={1.5} />; })}
    </svg>
  );
}

/** 線的樣子：快車粗、區間車虛線，只看深淺也分得出來 */
const dash = (s: Service) => (s.id.startsWith('short') ? '9 3.5' : undefined);
export const LineKey = ({ plan, joins }: { plan: Plan; /** 有沒有能緩急接續的站 */ joins?: boolean }) => <span className="linekey">{plan.services.map((s) => <span key={s.id}><svg viewBox="0 0 34 8" aria-hidden="true"><path d="M0 4h34" stroke={s.color} strokeWidth={s.skip.length ? 3.2 : 1.8} strokeDasharray={dash(s)} /></svg>{s.name}</span>)}{joins && <span className="join"><svg viewBox="0 0 34 12" aria-hidden="true"><rect x="6" y="1" width="22" height="10" rx="5" /></svg>緩急接續</span>}</span>;

/** 緩急接續：多月台，或兩側都增建軌道的站，兩班車同時開門的時段 */
export const joinsOf = ({ hardware: { platform, quad } }: Plan, trains: Train[]) =>
  [...new Set([...platform, ...quad.filter((i) => quad.includes(i - 1))])].flatMap((i) => meetings(trains, i, PARAMS).map((m) => ({ ...m, i })));

export const Diagram = memo(function Diagram({ line, shown, dir, width }: Props) {
  const { plan, result } = shown, st = line.stations, total = st.at(-1)!.km;
  const W = Math.max(640, width), x0 = 104, x1 = W - 28, y0 = 26, h = 860;
  const X = (t: number) => x0 + (t / HOUR) * (x1 - x0), Y = (km: number) => y0 + ((dir > 0 ? km : total - km) / total) * h;
  const kmAt = (p: number) => { const i = Math.floor(p), f = p - i; return st[i].km + (f ? f * (st[i + 1].km - st[i].km) : 0); };
  const trains = result.trains.filter((t) => t.dir === dir);
  const clashes = clusters(result.conflicts.filter((c) => c.dir === dir).map((c) => ({ x: X(c.time), y: Y(c.km), note: conflictNote(line, plan, result, c).text })));
  const joins = joinsOf(plan, trains);
  // 小字最多兩行，其餘在停留時顯示
  const spots = clashes.map((c) => ({ x: c.x, y: c.y, lines: (c.notes ?? []).slice(0, 2) })), notes = placeNotes(spots, { x0: x0 + 4, x1: x1 + 24, y0: y0 + 2, y1: y0 + h + 6 });
  return (
    <div className="layers" style={{ width: W }}>
    <svg width={W} height={h + 60} viewBox={`0 0 ${W} ${h + 60}`} className="lineview">
      {st.map((s, i) => {
        const pass = plan.hardware.passing.includes(i);
        return <g key={i}><line x1={x0} x2={x1} y1={Y(s.km)} y2={Y(s.km)} stroke={pass ? '#000' : '#DDD'} strokeWidth={pass ? 1.5 : 1} /><text x={x0 - 8} y={Y(s.km) + 4} textAnchor="end" fontSize={12} fontWeight={pass ? 700 : 500}>{s.name}</text></g>;
      })}
      {Object.entries(plan.hardware.points).filter(([, v]) => v === 'siding').map(([k]) => { const y = Y(kmAt(Number(k) + 0.5)); return <g key={k}><line x1={x0} x2={x1} y1={y} y2={y} stroke="#000" strokeWidth={1.2} strokeDasharray="7 4" /><text x={x0 - 8} y={y + 4} textAnchor="end" fontSize={12} fill="#5C5C5C">袋狀軌</text></g>; })}
      {[0, 10, 20, 30, 40, 50, 60].map((m) => (
        <g key={m} fontSize={12} fill="#5C5C5C" textAnchor="middle"><line x1={X(m * 60)} x2={X(m * 60)} y1={y0} y2={y0 + h} stroke="#DDD" />
          <text x={X(m * 60)} y={y0 - 9}>{m} 分</text><text x={X(m * 60)} y={y0 + h + 18}>{m} 分</text></g>
      ))}
      <text x={x0 - 24} y={y0 - 9} textAnchor="end" fontSize={12} fontWeight={700}>每小時重複</text>
      <clipPath id="plot"><rect x={x0} y={y0 - 3} width={x1 - x0} height={h + 6} /></clipPath>
      <g clipPath="url(#plot)" fill="none" strokeLinejoin="round">
        {trains.map((t, k) => {
          const s = plan.services[t.service], shift = Math.floor(t.run[0].dep / HOUR), last = Math.floor(t.run.at(-1)!.arr / HOUR);
          return Array.from({ length: last - shift + 1 }, (_, c) => (
            <polyline key={`${k}-${c}`} stroke={s.color} strokeWidth={s.skip.length ? 3.2 : 1.8} strokeDasharray={dash(s)}
              points={t.run.map((r) => `${X(r.arr - (shift + c) * HOUR).toFixed(1)},${Y(kmAt(r.i)).toFixed(1)} ${X(r.dep - (shift + c) * HOUR).toFixed(1)},${Y(kmAt(r.i)).toFixed(1)}`).join(' ')} />
          ));
        })}
      </g>
      {joins.map((m, k) => {
        const a = Math.max(x0, X(m.from % HOUR) - 4), w = Math.max(16, ((m.to - m.from) / HOUR) * (x1 - x0) + 8);
        return <g key={k} className="join"><title>{`${st[m.i].name}：${m.names(plan).join('與')}同時開門 ${Math.round(m.to - m.from)} 秒，走到對面就能換車`}</title><rect x={a} y={Y(st[m.i].km) - 5} width={w} height={10} rx={5} /></g>;
      })}
      {clashes.map((c, k) => (
        <g key={k} className="clash" transform={`translate(${c.x},${c.y})`}><title>{[`撞線 ${c.count} 次`, ...(c.notes ?? [])].join('\n')}</title><circle r={15} />{c.count > 1 && <><rect x={-12} y={-32} width={24} height={16} rx={8} /><text y={-20} textAnchor="middle">{c.count}</text></>}</g>
      ))}
      {spots.map((s, k) => notes[k] && (
        <text key={k} className="note" textAnchor={notes[k]!.anchor}>{s.lines.map((t, m) => <tspan key={m} x={notes[k]!.x} y={notes[k]!.y + m * 14}>{t}</tspan>)}</text>
      ))}
    </svg>
    <NowLayer W={W} H={h + 60} y0={y0} y1={y0 + h} trains={trains} x={X} y={(p) => Y(kmAt(p))} color={(t) => plan.services[t.service].color} />
    </div>
  );
});
