import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as Press } from 'react';
import { rotate } from '../core/rotation.ts';
import type { Line, Plan, Result, Service } from '../core/types.ts';
import { calm } from './clock.ts';
import { trackDrag } from './drag.ts';
import { drawn, NARROW, type Spot } from './shape.ts';
import { after, armPath, ARMS, dialAt, dialTo, lapOf, near, poseAt, rootOf, seenAt, stepOf, TAP, toward } from './ringShape.ts';
import { KINDS } from '../data/lines/JO.ts';
import { above, onRoute } from '../core/route.ts';
import { crowdShade, PALE } from './LineView.tsx';
import { arrive, crowd as murmur, play } from './sound.ts';
import { fmt } from './text.ts';
import './ring.css';

const SPEED = 60; // 【播放倍率】現實 1 秒等於遊戲 1 分鐘
const DRIFT = 0.35; // 【一打開自己轉多快】每秒幾站
const SLOW = 3.2; // 【放開後多快停下】數字越大停得越快
const SEEK = 5; // 【轉到指定的地方有多快】
const PAGE = 3; // 【按一次箭頭轉幾站】
const DROPS = 4, FOLK = 9; // 【同時最多幾處有人下車】【畫幾個人】
const NEAR = 3; // 【跟車時，挑離開環之前至少還有幾站的車】
const LOW = 350; // 【畫面高度不到幾像素，支線排密一點】
const FULL = 160; // 【經過的車多擠時，人聲最大】
const POOL = 90; // 【最多同時畫幾班車】

type Move = { is: 'drift' } | { is: 'rest' } | { is: 'glide'; v: number } | { is: 'seek'; to: number } | { is: 'follow'; id: string };
/** 支線：站號的字母、顏色與路線名稱。顏色和開去那裡的車相同 */
const ARM: Record<string, { color: string; name?: string }> = { R: { color: KINDS.W.color, name: '阪和線' }, S: { color: KINDS.A.color }, Q: { color: KINDS.N.color, name: '大和路線' }, P: { color: KINDS.S.color, name: 'ゆめ咲線' } };

/** 無盡的環：電腦左右拖，手機上下拖，往哪邊都沒有盡頭 */
export function RingView({ clock, pace = SPEED, crowds, focus = null, line, plan, result, look, chase, playing = true, ambient = false, hold, tip, pick, onPick }: { /** 疏運的時刻，由外面決定從幾點開始 */ clock?: { current: number }; pace?: number; /** 疏運時寫在車站旁的人數 */ crowds?: Record<number, { n: number; over: boolean }>; /** 正在看開往哪一站的那一條線，其他的變淡 */ focus?: number | null; line: Line; plan: Plan; result: Result; /** 跟著這種車裡最快要離開環的那一班；n 每次加一才會再找 */ chase?: { id: string; n: number }; playing?: boolean; /** 聽正中間那一站的月台 */ ambient?: boolean; /** 正在介紹：停在天王寺，不要自己轉 */ hold?: boolean; /** 跟車時寫的說明 */ tip?: (s: Service) => string; /** 轉到這一站；n 每次加一才會再轉 */ look?: { i: number; n: number }; pick: number | null; onPick: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), lap = lapOf(line);
  const vert = size.w > 0 && size.w < NARROW, long = vert ? size.h : size.w, step = stepOf(long, vert, lap), low = !vert && size.h < LOW, arms = vert ? ARMS.tall : low ? ARMS.low : ARMS.wide;
  /** 帶子離左邊（直排）或上面（橫排）多遠 */
  const base = vert ? 112 : Math.max(104, (size.h - (low ? 270 : 340)) / 2 + 104);
  const links = useMemo(() => rotate(line, plan, result.trains, line.params!), [line, plan, result]);
  const view = useRef(clock ? look?.i ?? 0 : 0), move = useRef<Move>({ is: calm || hold ? 'rest' : 'drift' }), own = useRef(8 * 3600), time = clock ?? own, [follow, setFollow] = useState<string | null>(null), [moved, setMoved] = useState(false);
  const cells = useRef<(SVGGElement | null)[]>([]), pool = useRef<(SVGGElement | null)[]>([]), drops = useRef<{ g: SVGGElement | null; i: number }[]>(Array.from({ length: DROPS }, () => ({ g: null, i: 0 }))), turn = useRef(0), before = useRef(new Map<string, number>()), runs = useRef(playing), ears = useRef(ambient), arc = useRef<SVGPathElement>(null), dot = useRef<SVGCircleElement>(null);
  runs.current = playing; ears.current = ambient;
  /** 每班車在哪一站離開環。不離開、沒有人要下車的是 null */
  const leave = useMemo(() => result.trains.map(({ run, dir }) => { const x = run.findIndex((r, i) => r.i <= lap && (run[i + 1]?.i ?? 0) > lap); return dir > 0 && x > 0 ? run[x].i : null; }), [result, lap]);
  /** 有人被留在月台上：在那一站跳出人數，人從車上掉下來 */
  const drop = (i: number, people: number) => {
    const d = drops.current[turn.current++ % DROPS], { g } = d;
    if (!g) return;
    d.i = i % lap; g.querySelector('text')!.textContent = `${fmt(people)} 人還想繞，得下車`;
    g.classList.remove('go'); void g.getBoundingClientRect(); g.classList.add('go');
  };
  const go = (m: Move) => { move.current = m; setMoved(true); setFollow(m.is === 'follow' ? m.id : null); };
  const by = (n: number) => go({ is: 'seek', to: (move.current.is === 'seek' ? move.current.to : Math.round(view.current)) + n });

  useLayoutEffect(() => { const el = box.current!, fit = () => setSize({ w: el.clientWidth, h: el.clientHeight }), o = new ResizeObserver(fit); fit(); o.observe(el); return () => o.disconnect(); }, []);
  // 班表換了：原本那班車不一定還在，停止跟隨
  const last = useRef(result);
  useEffect(() => { if (last.current !== result) { last.current = result; before.current.clear(); if (move.current.is === 'follow') go({ is: 'rest' }); } }, [result]);
  useEffect(() => { if (look && size.w) { const half = long / step / 2 - 1; if (Math.abs(near(look.i - view.current, lap)) > half) go({ is: 'seek', to: toward(view.current, look.i % lap, lap) }); } }, [look]); // eslint-disable-line react-hooks/exhaustive-deps

  const hunt = useRef(0);
  useEffect(() => {
    if (!chase || !size.w || hunt.current === chase.n) return;
    hunt.current = chase.n;
    const l = seenAt(line, result, links, time.current).flatMap((s) => { const to = leave[s.k]; return to !== null && plan.services[result.trains[s.k].service].id === chase.id && s.v < to ? [{ id: s.id, left: to - s.v }] : []; }).sort((a, b) => a.left - b.left), car = l.find((x) => x.left >= NEAR) ?? l.at(-1);
    if (car) go({ is: 'follow', id: car.id });
  }, [chase, result, size]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 這種車在不在看的那條線上 */ const lit = (k: number) => focus === null || onRoute(line, plan.services[k], focus), /** 這一站在不在那條線上 */ shows = (i: number) => focus === null || above(line, i, focus) || i < lap;
  const crowd = (i: number, side: 'up' | 'down') => Math.max(0, ...result[side].crowd.map((c, k) => (lit(k) ? c[i] ?? 0 : 0))), load = (i: number) => Math.max(crowd(i, 'up'), crowd(i, 'down'));
  /** 每一格都由 view 直接算出位置，不累加，拖幾圈都不會跑掉 */
  useEffect(() => {
    if (!size.w) return;
    let id = 0, old = performance.now(), hushed = 0;
    pool.current.forEach((g) => { if (g) g.dataset.id = ''; });
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - old) / 1000), m = move.current;
      old = now; if (runs.current) time.current += dt * pace;
      const seen = seenAt(line, result, links, time.current), was = before.current;
      for (const s of seen) { const to = leave[s.k], people = result.ring?.by[s.k] ?? 0, old = was.get(s.id); if (to !== null && s.v === to && old !== undefined && old !== to && people >= 1) { drop(to, people); if (m.is === 'follow' && m.id === s.id) play('doors'); } }
      const mid = ((Math.round(view.current) % lap) + lap) % lap;
      if (runs.current && seen.some((s) => s.v <= lap && s.v % lap === mid && was.has(s.id) && was.get(s.id) !== s.v)) arrive(ears.current);
      if (now - hushed > 400) { hushed = now; murmur(ears.current && runs.current ? 0.18 + 0.32 * Math.min(1, load(mid) / FULL) : 0); }
      was.clear(); for (const s of seen) was.set(s.id, s.v);
      if (m.is === 'drift') view.current += DRIFT * dt;
      if (m.is === 'glide') { view.current += m.v * dt; m.v *= Math.exp(-SLOW * dt); if (Math.abs(m.v) < 0.05) move.current = { is: 'rest' }; }
      if (m.is === 'seek') { const d = m.to - view.current; view.current += calm ? d : d * (1 - Math.exp(-SEEK * dt)); if (Math.abs(d) < 0.004) { view.current = m.to; move.current = { is: 'rest' }; } }
      if (m.is === 'follow') {
        let car = seen.find((s) => s.id === m.id);
        if (!car) { const next = after(line, result, links, m.id); car = seen.find((s) => s.id === next); if (car) { m.id = car.id; setFollow(car.id); } else { move.current = { is: 'rest' }; setFollow(null); } }
        // 飛出去的車停在分出去的那一站看著它走
        if (car) { const u = Math.ceil(car.v) > lap ? rootOf(line, Math.ceil(car.v)) : car.v, d = near(u - view.current, lap); view.current += calm ? d : d * (1 - Math.exp(-SEEK * dt)); }
      }
      const v = view.current, at = (x: number, y: number) => `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
      cells.current.forEach((g, i) => { if (!g) return; const d = near(i - v, lap) * step + long / 2; g.setAttribute('transform', vert ? at(base, d) : at(d, base)); });
      drops.current.forEach(({ g, i }) => { const d = near(i - v, lap) * step + long / 2; g?.setAttribute('transform', vert ? at(base, d) : at(d, base)); });
      const on = move.current.is === 'follow' ? move.current.id : '';
      pool.current.forEach((g, k) => {
        if (!g) return;
        const s = seen[k];
        if (!s) { if (g.dataset.id) { g.dataset.id = ''; g.style.display = 'none'; } return; }
        const { x, y, angle } = poseAt(line, s, v, step, vert, arms), X = x + (vert ? base : long / 2), Y = y + (vert ? long / 2 : base), out = X < -30 || X > size.w + 30 || Y < -30 || Y > size.h + 30;
        if (g.dataset.id !== s.id) { g.dataset.id = s.id; const sv = plan.services[result.trains[s.k].service]; g.style.color = sv.color; g.style.opacity = lit(result.trains[s.k].service) ? '' : String(PALE.train); }
        g.style.display = out ? 'none' : ''; g.classList.toggle('on', s.id === on);
        if (!out) g.setAttribute('transform', `${at(X, Y)} rotate(${angle.toFixed(1)})${s.v > lap ? '' : ' scale(1.25)'}`);
      });
      const half = Math.min(lap / 2, long / step / 2), p = (u: number) => { const a = dialAt(u, lap); return `${(40 + 27 * Math.cos(a)).toFixed(2)} ${(40 + 27 * Math.sin(a)).toFixed(2)}`; };
      arc.current?.setAttribute('d', `M${p(v - half)}A27 27 0 ${half * 2 > lap / 2 ? 1 : 0} 0 ${p(v + half)}`);
      const [cx, cy] = p(v).split(' '); dot.current?.setAttribute('cx', cx); dot.current?.setAttribute('cy', cy);
      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(id); murmur(0); };
  }, [focus, line, plan, result, links, leave, size, step, long, vert, base, lap, arms, time, pace]);

  // 滾輪要擋住整頁捲動，所以不能用被動的監聽
  useEffect(() => {
    const el = box.current!, roll = (e: WheelEvent) => { if (e.ctrlKey) return; e.preventDefault(); const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 30 : 1); if (move.current.is !== 'rest') go({ is: 'rest' }); view.current += d / step; };
    el.addEventListener('wheel', roll, { passive: false });
    return () => el.removeEventListener('wheel', roll);
  }, [step]);

  const dragged = useRef(false);
  const down = (e: Press) => {
    dragged.current = false;
    if (e.button || (e.target as Element).closest('button')) return;
    const at = (v: { clientX: number; clientY: number }) => (vert ? v.clientY : v.clientX), from = at(e), start = view.current, id = e.pointerId, trail: [number, number][] = [[e.timeStamp, from]];
    // 按住就先停下來；跟著車走的時候，真的拖了才放開
    if (move.current.is !== 'follow') go({ is: 'rest' });
    let origin = start;
    trackDrag((v) => {
      if (!dragged.current) { if (Math.abs(at(v) - from) < TAP) return; dragged.current = true; origin = view.current + (at(v) - from) / step; box.current?.setPointerCapture(id); box.current?.classList.add('dragging'); go({ is: 'rest' }); }
      view.current = origin - (at(v) - from) / step;
      trail.push([v.timeStamp, at(v)]); while (trail.length > 2 && v.timeStamp - trail[0][0] > 90) trail.shift();
    }, (v) => {
      box.current?.classList.remove('dragging');
      const [t0, p0] = trail[0], [t1, p1] = trail.at(-1)!;
      if (dragged.current && !calm && t1 > t0 && v.timeStamp - t1 < 60) go({ is: 'glide', v: Math.max(-14, Math.min(14, -(p1 - p0) / step / ((t1 - t0) / 1000))) });
    }, id);
  };
  const tap = (e: React.MouseEvent) => {
    if (dragged.current) { dragged.current = false; return; }
    const t = e.target as Element, car = t.closest<SVGGElement>('[data-id]')?.dataset.id, i = t.closest<SVGGElement>('[data-i]')?.dataset.i;
    if (car) go({ is: 'follow', id: car }); else if (i) onPick(+i);
  };
  const key = (e: React.KeyboardEvent) => { const n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (n) { e.preventDefault(); by(n); } };

  const xy = ([a, b]: Spot): Spot => (vert ? [b, a] : [a, b]), rail = (l: Spot[]) => drawn(l.map(xy));
  let top = { v: 0, i: 0 };
  for (let i = 0; i < lap; i++) for (const s of ['up', 'down'] as const) if (crowd(i, s) > top.v) top = { v: crowd(i, s), i };
  const out = line.stations.map((_, i) => i).filter((i) => i > lap);
  const name = (i: number) => line.stations[i].name, station = (i: number, x: number, y: number, label: [number, number, 'start' | 'middle' | 'end'], big: boolean) => <g key={i} data-i={i} role="button" tabIndex={-1} aria-label={name(i)} className={`rs ${big ? 'big' : ''} ${pick === i ? 'on' : ''}`} opacity={shows(i) ? undefined : PALE.name} transform={`translate(${x} ${y})`}>
    <rect className="hit" x={label[2] === 'end' ? -92 : -20} y={label[2] === 'middle' ? -54 : -16} width={label[2] === 'middle' ? 40 : 112} height={label[2] === 'middle' ? 72 : 32} />
    {i < lap ? <><rect className="no" x="-14" y="-15" width="28" height="30" rx="6" /><text className="code" y="-2.5" textAnchor="middle">{line.stations[i].code[0]}</text><text className="code num" y="10.5" textAnchor="middle">{line.stations[i].code.slice(1)}</text></> : <><rect className="no" x="-13" y="-13" width="26" height="26" rx="6" style={{ stroke: ARM[line.stations[i].code[0]].color }} /><text className="code num" y="5" textAnchor="middle">{line.stations[i].code[0]}</text></>}<text x={label[0]} y={label[1]} textAnchor={label[2]}>{name(i)}</text>{crowds?.[i] && <g className={`folk5 ${crowds[i].over ? 'over' : ''}`} transform={`translate(${vert ? (label[2] === 'end' ? -62 : 62) : 0} ${vert ? 26 : i < lap ? 46 : -62})`}><rect x="-36" y="-12" width="72" height="24" rx="12" /><text y="5" textAnchor="middle">{fmt(Math.round(crowds[i].n / 10) * 10)} 人</text></g>}</g>;
  const roots = [...new Set(out.map((i) => rootOf(line, i)))];
  const Arrow = ({ n }: { n: number }) => <button type="button" className={`ra ${n < 0 ? 'prev' : 'fore'}`} aria-label={vert ? (n < 0 ? '往上轉' : '往下轉') : n < 0 ? '往左轉' : '往右轉'} onClick={() => by(n)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4l8 8-8 8" /></svg></button>;
  return <div ref={box} className={`ring ${vert ? 'tall' : ''}`} onPointerDown={down} onClick={tap}>
    <svg className="rmap" width={size.w} height={size.h} tabIndex={0} role="group" aria-label={`${line.name}的路線圖。用方向鍵轉動，沒有盡頭`} onKeyDown={key}>
      {size.w > 0 && <>
        {Array.from({ length: lap }, (_, i) => <g key={i} ref={(g) => { cells.current[i] = g; }} data-cell={i}>
          <path className="rr" d={rail([[0, 0], [step, 0]])} />
          {/* 混雜率：和其他路線一樣，越黑越擠；看比較擠的方向 */}
          {(() => { const v = Math.max(crowd(i, 'up'), crowd(i, 'down')), [x, y, w, h] = vert ? [36, 3, 7, step - 6] : [2, -74, step - 4, 12]; return <rect className="rcell" x={x} y={y} width={w} height={h} style={{ fill: crowdShade(v).fill }}><title>{`${Math.round(v)}%`}</title></rect>; })()}
          {top.i === i && top.v > 0 && <g className="peak" transform={`translate(${xy([step / 2, vert ? -58 : -68]).join(' ')})`}><rect x="-24" y="-11" width="48" height="22" rx="2" /><text y="4.5" textAnchor="middle">{Math.round(top.v)}%</text></g>}
        </g>)}
        {/* 車站與支線畫在軌道上面，另外一層，才不會被隔壁那一段蓋住 */}
        {Array.from({ length: lap }, (_, i) => <g key={i} ref={(g) => { cells.current[lap + i] = g; }}>
          {out.filter((j) => rootOf(line, j) === i).map((j) => <path key={j} className="arm" opacity={shows(j) ? undefined : PALE.band} d={rail(armPath(line, arms, j))} style={{ stroke: ARM[line.stations[j].code[0]].color }} />)}
          {!vert && out.filter((j) => rootOf(line, j) === i && line.stations[j].code.endsWith('1') && ARM[line.stations[j].code[0]].name).map((j) => { const { color, name } = ARM[line.stations[j].code[0]], [x, y] = arms[j]; return <g key={`t${j}`} className="tag" opacity={shows(j) ? undefined : PALE.name} transform={`translate(${x - 13} ${y + 38})`}><rect width="22" height="20" rx="3.5" style={{ fill: color }} /><text className="in" x="11" y="14.5" textAnchor="middle">{line.stations[j].code[0]}</text><text x="28" y="14.5">{name}</text></g>; })}
          {out.filter((j) => rootOf(line, j) === i).map((j) => { const [x, y] = xy(arms[j]); return station(j, x, y, vert ? [36, 4.5, 'start'] : arms[j][1] > arms[20][1] ? [-20, 4.5, 'end'] : [0, -36, 'middle'], false); })}
          {station(i, 0, 0, vert ? [-36, 5, 'end'] : [0, -38, 'middle'], roots.includes(i))}
        </g>)}
        {Array.from({ length: POOL }, (_, k) => <g key={k} ref={(g) => { pool.current[k] = g; }} data-id="" className="car" style={{ display: 'none' }}><rect className="hit" x="-16" y="-9" width="32" height="18" /><path d="M-12-5H7L13 0L7 5H-12Z" /></g>)}
        {Array.from({ length: DROPS }, (_, k) => <g key={k} ref={(g) => { drops.current[k].g = g; }} className="drop" aria-hidden="true">
          {Array.from({ length: FOLK }, (_, j) => <circle key={j} r="3.6" style={{ '--x': `${(j - (FOLK - 1) / 2) * 8 + (vert ? 44 : 0)}px`, '--y': `${22 + ((j * 7) % 5) * 4}px`, animationDelay: `${j * 60}ms` } as React.CSSProperties} />)}
          <g transform={vert ? 'translate(104 -24)' : 'translate(0 -62)'}><rect x="-86" y="-13" width="172" height="26" rx="2" /><text y="5" textAnchor="middle" /></g>
        </g>)}
      </>}
    </svg>
    <Arrow n={-PAGE} /><Arrow n={PAGE} />
    <button type="button" className="dial" aria-label="小圓環：點哪裡就轉到哪裡" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; if (Math.hypot(x, y) > 6) go({ is: 'seek', to: toward(view.current, dialTo(Math.atan2(y, x), lap), lap) }); }}>
      <svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="27" />{roots.map((i) => { const a = dialAt(i, lap); return <path key={i} className="tick" d={`M${40 + 27 * Math.cos(a)} ${40 + 27 * Math.sin(a)}L${40 + 37 * Math.cos(a)} ${40 + 37 * Math.sin(a)}`} />; })}<path ref={arc} className="arc" />{Array.from({ length: lap }, (_, i) => (Math.max(crowd(i, 'up'), crowd(i, 'down')) > 130 ? <path key={`h${i}`} className="hot" d={`M${40 + 19 * Math.cos(dialAt(i, lap))} ${40 + 19 * Math.sin(dialAt(i, lap))}A19 19 0 0 0 ${40 + 19 * Math.cos(dialAt(i + 1, lap))} ${40 + 19 * Math.sin(dialAt(i + 1, lap))}`} /> : null))}<circle ref={dot} className="now" r="4.5" /></svg>
    </button>
    {follow ? <div className="rtip">跟著{plan.services[result.trains[+follow.split(':')[0]].service].name}的車{tip?.(plan.services[result.trains[+follow.split(':')[0]].service])}<button type="button" className="txt" onClick={() => go({ is: 'rest' })}>停止</button></div> : !moved && !hold && <div className="rtip">{vert ? '上下' : '左右'}拖，沒有盡頭{vert ? '' : '。點一班車，跟著它繞'}</div>}
  </div>;
}
