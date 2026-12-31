import { clusters } from '../core/clusters.ts';
import { conflictNote, placeNotes } from '../core/notes.ts';
import { memo } from 'react';
import type { Dir, Line, Plan, Result, Service, Train } from '../core/types.ts';
import { HOUR, paramsOf } from '../core/params.ts';
import { branchStarts, midOf, PALE, trainPos } from './LineView.tsx';
import { onRoute, parentOf, sectionOf } from '../core/route.ts';
import { LINE_INFO } from './NetMap.tsx';
import type { JunctionProp } from './junctionProp.ts';
import { useTime } from './clock.ts';
import { meetings } from '../core/schedule.ts';
import { rotate } from '../core/rotation.ts';
import { passes } from '../core/single.ts';
import { crossings } from '../core/mono.ts';
import { circles } from '../core/ring.ts';

interface Props { /** 跨線橫渡線 */ junction?: JunctionProp; line: Line; shown: { plan: Plan; result: Result }; dir: Dir; width: number; /** 共用軌道的線，正在看開往哪一站的那一條 */ focus?: number | null }

/** 把同一段、同一組車種的撞線合併，並給出修法 */
export function conflictSummary(line: Line, plan: Plan, result: Result, dir: Dir) {
  const groups = new Map<string, { text: string; count: number }>();
  for (const c of result.conflicts.filter((x) => line.single || x.kind === 'single' || x.dir === dir)) {
    const sv = (k: number): Service => plan.services[result.trains[k].service];
    const [a, b] = [sv(c.a), sv(c.b)], [fast, slow] = a.skip.length >= b.skip.length ? [a, b] : [b, a];
    const name = (i: number) => line.stations[i].name, where = `${name(c.at)}到${name(c.to)}`;
    const text = c.kind === 'overtake' ? `${where}：${fast.name}追上${slow.name}`
      : c.kind === 'close' ? `${where}：${fast.name}和${slow.name}太近，差 ${c.short} 秒`
      : c.kind === 'turn' ? `${a.name}在${name(c.at)}掉頭時穿越正線，擋到${b.name} ${c.short} 秒`
      : c.kind === 'siding' ? `${where}的袋狀軌同時有兩班車，重疊 ${c.short} 秒`
      : c.kind === 'stay' ? `${a.name}在${name(c.at)}掉頭後沒有班次可接，一直佔著側線`
      : c.kind === 'empty' ? `${a.name}從${name(c.at)}開出，但側線裡沒有車`
      : c.kind === 'single' ? `${where}只有一股軌道，兩班車同時開進去，差 ${c.short} 秒`
      : c.kind === 'full' ? `${name(c.at)}${line.single![c.at] > 1 ? '的兩股軌道都停滿了' : '只有一股軌道，前一班還沒開走'}`
      : c.kind === 'loop' ? `${name(c.at)}的外側軌道同時有兩班車，重疊 ${c.short} 秒`
      : `${name(c.to)}：前車還在月台，差 ${c.short} 秒`;
    const key = `${c.kind}${c.at}${a.id < b.id ? a.id + b.id : b.id + a.id}`, g = groups.get(key);
    if (g) g.count++; else groups.set(key, { text, count: 1 });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

function NowLayer({ W, H, y0, y1, trains, x, y, color, fade }: { fade: (t: Train) => number | undefined; W: number; H: number; y0: number; y1: number; trains: Train[]; x: (t: number) => number; y: (p: number) => number; color: (t: Train) => string }) {
  const time = useTime();
  return (
    <svg className="layer" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <line x1={x(time)} x2={x(time)} y1={y0} y2={y1} stroke="#000" strokeWidth={1.5} strokeDasharray="5 4" />
      {trains.map((t, k) => { const p = trainPos(t, time); return p === null ? null : <circle key={k} cx={x(time)} cy={y(p)} r={4.5} fill={color(t)} stroke="#000" strokeWidth={1.5} opacity={fade(t)} />; })}
    </svg>
  );
}

/** 線的樣子：快車粗、區間車虛線，只看深淺也分得出來 */
const dash = (s: Service) => (s.id.startsWith('short') ? '9 3.5' : undefined);
/** 同色的快車靠花紋分辨：直條紋是中間留白的雙線，白點是一串白點。疊在同一條線上 */
const thick = (s: Service) => (s.pattern ? 4.6 : s.skip.length ? 3.2 : 1.8);
const marks = (s: Service) => (s.pattern === 'stripe' ? { stroke: '#fff', strokeWidth: 1.8 } : s.pattern === 'dot' ? { stroke: '#fff', strokeWidth: 2.6, strokeDasharray: '0.1 7', strokeLinecap: 'round' as const } : null);
export const LineKey = ({ plan, joins }: { plan: Plan; /** 有沒有能緩急接續的站 */ joins?: boolean }) => <span className="linekey">{plan.services.map((s) => <span key={s.id}><svg viewBox="0 0 34 8" aria-hidden="true"><path d="M0 4h34" stroke={s.color} strokeWidth={thick(s)} strokeDasharray={dash(s)} />{marks(s) && <path d="M3 4h31" {...marks(s)} />}</svg>{s.name}</span>)}{joins && <span className="join"><svg viewBox="0 0 34 12" aria-hidden="true"><rect x="6" y="1" width="22" height="10" rx="5" /></svg>緩急接續</span>}</span>;

/** 緩急接續：多月台，或兩側都增建軌道的站，兩班車同時開門的時段 */
export const joinsOf = (line: Line, { hardware: { platform, quad } }: Plan, trains: Train[]) =>
  [...new Set([...platform, ...quad.filter((i) => quad.includes(i - 1))])].flatMap((i) => meetings(trains, i, paramsOf(line)).map((m) => ({ ...m, i })));

export const Diagram = memo(function Diagram({ line, shown, dir, width, junction, focus = null }: Props) {
  const fade = (t: Train) => (focus === null || onRoute(line, shown.plan.services[t.service], focus) ? undefined : PALE.band);
  const { plan, result } = shown, st = line.stations, starts = branchStarts(line), GAP = 1.4, RING = 5; // 【環放大幾倍】支線很長，環照比例畫會擠成一團。 支線畫在主線外側，隔【幾公里】的空白
  const edge = line.ring ? st[line.ring[1]].km : 0, wide = (km: number) => km + Math.min(km, edge) * (RING - 1);
  // 支線接在主線之後：先重複標一次分岔站，再往外畫
  const base = starts.reduce<number[]>((l, b, k) => [...l, l[k] + (k ? st[b - 1].km - st[parentOf(line, starts[k - 1])].km : wide(st[b - 1].km)) + GAP], [0]), total = base.at(-1)! + st.at(-1)!.km - (starts.length ? st[parentOf(line, starts.at(-1)!)].km : 0);
  const piece = (k: number) => starts.filter((b) => k >= b - 1).length, off = (k: number) => { const n = piece(k); return n ? base[n] - st[parentOf(line, starts[n - 1])].km : 0; };
  /** 車站畫在哪裡；k 是走哪個區間到的 */
  const drawKm = (km: number, k: number) => (piece(k) ? km : wide(km)) + off(k);
  const W = Math.max(640, width), x0 = Math.max(104, ...st.map((s) => 14 + [...s.name].reduce((a, c) => a + (c > '\u2e80' ? 12 : 6.9), 0))), x1 = W - 28, y0 = 26, h = line.ring ? 1080 : line.single ? 360 : 860; // 【圖的高度】單線只有三站，矮一點，一眼就看到交會
  const X = (t: number) => x0 + (t / HOUR) * (x1 - x0), Y = (km: number) => y0 + ((dir > 0 ? km : total - km) / total) * h;
  const kmAt = (p: number) => { const i = Math.floor(p), f = p - i; if (!f) return drawKm(st[i].km, i - 1); const a = st[parentOf(line, i + 1)].km; return drawKm(a + f * (st[i + 1].km - a), i); };
  // 站名靠得太近時各讓一半，至少隔【12】像素
  const nudge = (i: number) => { const y = Y(kmAt(i)); return st.reduce((s, _, j) => { const d = y - Y(kmAt(j)); return j === i || Math.abs(d) >= 12 ? s : s + ((12 - Math.abs(d)) / 2) * (Math.sign(d) || Math.sign(i - j)); }, 0); };
  // 單線：兩個方向輪流用同一股，要畫在同一張圖上才看得出在哪裡交會
  const both = !!line.single, trains = result.trains.filter((t) => both || t.dir === dir), meets = both ? passes(line, result.trains) : crossings(line, result.trains, plan.hardware.passing);
  /** 一部分單線：對向的車只畫單線那幾段，看得出在哪裡交會 */
  const against = !line.mono ? [] : result.trains.filter((t) => t.dir !== dir).flatMap((t) => { const out: { s: Service; run: Train['run'] }[] = []; let on = false; t.run.slice(1).forEach((r, n) => { const a = t.run[n]; if (!line.mono!.includes(sectionOf(a.i, r.i))) { on = false; return; } if (on) out.at(-1)!.run.push(r); else out.push({ s: plan.services[t.service], run: [a, r] }); on = true; }); return out; });
  const clashes = clusters(result.conflicts.filter((c) => both || c.kind === 'single' || c.dir === dir).map((c) => ({ x: X(c.time), y: Y(line.parent ? kmAt(midOf(line, c.at, c.to)) : c.km), note: conflictNote(line, plan, result, c).text })));
  const joins = joinsOf(line, plan, trains);
  // 環狀線：剪開的那一站上下各一條。車從一條離開，從另一條接著開，兩邊寫同一個號碼
  const next = line.ring ? rotate(line, plan, result.trains, paramsOf(line)) : [], at = (t: number) => X(((t % HOUR) + HOUR) % HOUR);
  const laps = trains.filter((t) => circles(line, t)).sort((a, b) => at(a.run.at(-1)!.arr) - at(b.run.at(-1)!.arr)).flatMap((t, n) => { const to = result.trains[next[result.trains.indexOf(t)]?.next ?? -1]; return to ? [{ n: n + 1, c: plan.services[t.service].color, x: at(t.run.at(-1)!.arr), i: t.run.at(-1)!.i }, { n: n + 1, c: plan.services[to.service].color, x: at(to.run[0].dep), i: to.run[0].i }] : []; });
  // 小字最多兩行，其餘在停留時顯示
  const spots = clashes.map((c) => ({ x: c.x, y: c.y, lines: (c.notes ?? []).slice(0, 2) })), notes = placeNotes(spots, { x0: x0 + 4, x1: x1 + 24, y0: y0 + 2, y1: y0 + h + 6 });
  return (
    <div className="layers" style={{ width: W }}>
    <svg width={W} height={h + 60} viewBox={`0 0 ${W} ${h + 60}`} className="lineview">
      {st.map((s, i) => {
        const pass = plan.hardware.passing.includes(i);
        return <g key={i}><line x1={x0} x2={x1} y1={Y(kmAt(i))} y2={Y(kmAt(i))} stroke={pass ? '#000' : '#DDD'} strokeWidth={pass ? 1.5 : 1} /><text x={x0 - 8} y={Y(kmAt(i)) + 4 + nudge(i)} textAnchor="end" fontSize={12} fontWeight={pass ? 700 : 500}>{s.name}</text></g>;
      })}
      {line.ring?.map((i) => <g key={`z${i}`}><line x1={x0} x2={x1} y1={Y(kmAt(i))} y2={Y(kmAt(i))} stroke="var(--line)" strokeWidth={3} /><text x={x0 - 14 - st[i].name.length * 12} y={Y(kmAt(i)) + 4} textAnchor="end" fontSize={12} fill="#5C5C5C">同一站</text></g>)}
      {starts.map((b, k) => { const p = parentOf(line, b), y = Y(base[k + 1]); return <g key={`f${b}`}><line x1={x0} x2={x1} y1={y} y2={y} stroke="#DDD" /><text x={x0 - 8} y={y + 4} textAnchor="end" fontSize={12} fill="#5C5C5C">{st[p].name}</text></g>; })}
      {Object.entries(plan.hardware.points).filter(([, v]) => v === 'siding').map(([k]) => { const y = Y(kmAt(Number(k) + 0.5)); return <g key={k}><line x1={x0} x2={x1} y1={y} y2={y} stroke="#000" strokeWidth={1.2} strokeDasharray="7 4" /><text x={x0 - 8} y={y + 4} textAnchor="end" fontSize={12} fill="#5C5C5C">袋狀軌</text></g>; })}
      {[0, 10, 20, 30, 40, 50, 60].map((m) => (
        <g key={m} fontSize={12} fill="#5C5C5C" textAnchor="middle"><line x1={X(m * 60)} x2={X(m * 60)} y1={y0} y2={y0 + h} stroke="#DDD" />
          <text x={X(m * 60)} y={y0 - 9}>{m} 分</text><text x={X(m * 60)} y={y0 + h + 18}>{m} 分</text></g>
      ))}
      <text x={x0 - 24} y={12} textAnchor="end" fontSize={12} fontWeight={700}>每小時重複</text>
      <clipPath id="plot"><rect x={x0} y={y0 - 3} width={x1 - x0} height={h + 6} /></clipPath>
      <g clipPath="url(#plot)" fill="none" strokeLinejoin="round">
        {line.mono?.map((k) => { const a = Y(kmAt(parentOf(line, k + 1))), b = Y(kmAt(k + 1)); return <rect key={`mono${k}`} x={x0} width={x1 - x0} y={Math.min(a, b)} height={Math.abs(b - a)} fill="#F2EFE8" />; })}
        {against.map(({ s, run }, k) => { const h = Math.floor(run[0].dep / HOUR); return [h, h + 1].map((n) => <path key={`o${k}-${n}`} stroke={s.color} strokeWidth={1.4} strokeDasharray="4 3" d={run.map((r, q) => `${q ? 'L' : 'M'}${X((q ? r.arr : r.dep) - n * HOUR).toFixed(1)} ${Y(kmAt(r.i)).toFixed(1)}${q && q < run.length - 1 ? `H${X(r.dep - n * HOUR).toFixed(1)}` : ''}`).join('')} />); })}
        {trains.map((t, k) => {
          const s = plan.services[t.service], shift = Math.floor(t.run[0].dep / HOUR), last = Math.floor(t.run.at(-1)!.arr / HOUR);
          return Array.from({ length: last - shift + 1 }, (_, c) => {
            const d = t.run.map((r, q) => {
                const x = (v: number) => X(v - (shift + c) * HOUR).toFixed(1), y = Y(kmAt(r.i)).toFixed(1), here = `${x(r.arr)} ${y}L${x(r.dep)} ${y}`, near = t.run[q - 1];
                const cut = near && starts.length > 0 && piece(near.i - 1) !== piece(r.i - 1); // 進出支線：線從重複標的分岔站接續
                if (!cut) return `${q ? 'L' : 'M'}${here}`;
                const yf = Y(base[Math.max(piece(near.i - 1), piece(r.i - 1))]).toFixed(1), out = near.i > r.i;
                return out ? `L${x(r.arr)} ${yf}M${here}` : `M${x(near.dep)} ${yf}L${here}`;
              }).join(''), mark = marks(s);
            return <g key={`${k}-${c}`} opacity={fade(t)}><path stroke={s.color} strokeWidth={thick(s)} strokeDasharray={dash(s)} d={d} />{mark && <path {...mark} d={d} />}</g>;
          });
        })}
      </g>
      {laps.map((m) => <g key={`${m.n}:${m.i}`} pointerEvents="none"><circle cx={m.x} cy={Y(kmAt(m.i))} r={8} fill={m.c} stroke="#fff" strokeWidth={1.5} /><text x={m.x} y={Y(kmAt(m.i)) + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill="#fff">{m.n}</text></g>)}
      {/* 直通車在跨線站接到另一條線：斜線與代號，不是折返 */}
      {junction && trains.map((t, k) => {
        if (!plan.services[t.service].link) return null;
        const { j, side } = junction, on = t.dir < 0, r = on ? t.run.at(-1)! : t.run[0], x = X(((r.dep % HOUR) + HOUR) % HOUR), y = Y(kmAt(r.i)), m = on ? 1 : -1, o = LINE_INFO[j.lines[1 - side]], c = plan.services[t.service].color;
        if (r.i !== j.at[side] || x + m * 10 < x0 || x + m * 10 > x1) return null;
        return <g key={k} pointerEvents="none"><path d={`M${x} ${y}l${m * 10} ${m * 13}`} stroke="#fff" strokeWidth={6} /><path d={`M${x} ${y}l${m * 10} ${m * 13}`} stroke={c} strokeWidth={2.4} /><rect x={x + m * 11 - 8} y={y + m * 20 - 8} width={16} height={16} rx={3} fill={o.color} stroke="#fff" strokeWidth={1.5} /><text x={x + m * 11} y={y + m * 20 + 4.300} textAnchor="middle" fontSize={12} fontWeight={800} fill={o.ink}>{o.code}</text></g>;
      })}
      {meets.map((m) => <g key={`m${m.a}:${m.b}`} pointerEvents="none"><circle cx={X(m.time)} cy={Y(kmAt(m.i))} r={7} fill="#fff" stroke="#111" strokeWidth={2.5} /><text x={X(m.time) + 12} y={Y(kmAt(m.i)) - 7} fontSize={12} fontWeight={700} stroke="#fff" strokeWidth={4} paintOrder="stroke">交會</text></g>)}
      {joins.map((m, k) => {
        const a = Math.max(x0, X(m.from % HOUR) - 4), w = Math.max(16, ((m.to - m.from) / HOUR) * (x1 - x0) + 8);
        return <g key={k} className="join"><title>{`${st[m.i].name}：${m.names(plan).join('與')}同時開門 ${Math.round(m.to - m.from)} 秒，走到對面就能換車`}</title><rect x={a} y={Y(kmAt(m.i)) - 5} width={w} height={10} rx={5} /></g>;
      })}
      {clashes.map((c, k) => (
        <g key={k} className="clash" transform={`translate(${c.x},${c.y})`}><title>{[`撞線 ${c.count} 次`, ...(c.notes ?? [])].join('\n')}</title><circle r={15} />{c.count > 1 && <><rect x={-12} y={-32} width={24} height={16} rx={8} /><text y={-20} textAnchor="middle">{c.count}</text></>}</g>
      ))}
      {spots.map((s, k) => notes[k] && (
        <text key={k} className="note" textAnchor={notes[k]!.anchor}>{s.lines.map((t, m) => <tspan key={m} x={notes[k]!.x} y={notes[k]!.y + m * 14}>{t}</tspan>)}</text>
      ))}
    </svg>
    <NowLayer W={W} H={h + 60} y0={y0} y1={y0 + h} trains={trains} x={X} y={(p) => Y(kmAt(p))} color={(t) => plan.services[t.service].color} fade={fade} />
    </div>
  );
});
