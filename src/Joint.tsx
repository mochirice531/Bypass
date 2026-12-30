import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { amount, branches, breaksAt, costOf, jointOutcome, overtime, regular, shareOf, unitsOf, wordOf, type Pair, type Part, type Side } from './core/joint.ts';
import { arrived, callOf, crowdest, gone, people, places, type Outcome, type SurgeBase } from './core/surge.ts';
import type { JointEvent } from './data/joint.ts';
import { LINES } from './data/lines/index.ts';
import { systemFor } from './data/systems.ts';
import { Clock, RateButton } from './ui/Chrome.tsx';
import { setPlaying, useClock, usePlaying, useTime } from './ui/clock.ts';
import { ArrowIcon, ClockIcon, NextIcon, Say, Stars } from './ui/icons.tsx';
import { LineContext } from './ui/line.ts';
import { LINE_INFO } from './ui/NetMap.tsx';
import { PlatformView } from './ui/Platform.tsx';
import { eventClock, near, RunText, SurgePanel } from './ui/Surge.tsx';
import { fmt } from './ui/text.ts';
import { nameOf, otherOf, useJoint, viewOf, type Joint, type JointActs, type Lack, type Refs } from './ui/useJoint.ts';
import { AHEAD } from './ui/useSurge.ts';
import './ui/joint.css';

const SIDES = [0, 1] as const;
const tone = (id: Side['id']) => { const d = LINES[id]!; return { '--line': d.color, '--on-line': d.ink } as React.CSSProperties; };
const Code = ({ id }: { id: Side['id'] }) => { const l = LINE_INFO[id]; return <b className={l.ring ? 'code ring' : 'code'} aria-hidden="true" style={l.ring ? { color: l.color } : { background: l.color, color: l.ink }}>{l.code}</b>; };
const spotOf = (b: SurgeBase, i = b.event.place) => b.line.stations[i].name;
/** 已經排了幾份車 */
const allOf = (e: JointEvent, p: Pair<Part>) => unitsOf(e, [p[0].xs.length, p[1].xs.length]);

/** 城市事件：兩條線同時疏運，預備車合起來分。成績由 onDone 交給外面存 */
export function JointGame({ event: e, got = 0, reward, onLeave, onDone }: { event: JointEvent; /** 以前拿到幾顆星 */ got?: number; /** 完成時顯示的獎勵 */ reward?: ReactNode; onLeave: () => void; onDone: (grade: number, used: number) => void }) {
  const { j, halt, acts, refs } = useJoint(e, onDone), main = useRef<HTMLElement>(null), [size, setSize] = useState({ width: 1200, tall: 400 }), playing = usePlaying();
  const { theme } = systemFor(e.lines[0]), plan = j?.phase === 'plan', desk = !!j?.desk, view = useMemo(() => j && viewOf(j, j.at), [j]);
  useEffect(() => {
    const el = main.current!, fit = () => setSize({ width: el.clientWidth, tall: el.clientHeight }), ro = new ResizeObserver(fit);
    ro.observe(el); fit();
    return () => ro.disconnect();
  }, []);
  useEffect(() => { main.current!.scrollTop = 0; }, [j?.at, desk]);
  useEffect(() => {
    if (!j) return;
    const key = (k: KeyboardEvent) => {
      if (k.ctrlKey || k.metaKey || k.altKey) return;
      const at = document.activeElement, free = !at || at === document.body || !at.matches(':focus-visible');
      // 用鍵盤在控制項之間移動時，Tab 照平常的用途；其他時候用來換邊
      if ((k.key === 'Tab' && !k.shiftKey && free) || ((k.key === 's' || k.key === 'S') && !(k.target as Element).closest?.('select,input'))) { k.preventDefault(); if (!k.repeat) acts.look(j.desk ? j.at : otherOf(j.at)); }
      if (k.key === ' ' && !k.repeat && !(k.target as Element).closest?.('button,select,input,[role=button]')) { k.preventDefault(); if (j.phase === 'run') setPlaying(!playing); else if (j.phase === 'plan') acts.begin(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [j, acts, playing]);
  const sum = j && jointOutcome(e, j.parts), used = j ? allOf(e, j.parts) : 0, grade = j?.phase === 'done' && sum ? (j.helped ? Math.min(1, sum.grade) : sum.grade) : 0;
  return <div className="app joint" data-sign={theme.sign} data-ink={j && !desk && LINES[j.sides[j.at].id]!.ink === '#111' ? 'dark' : undefined} style={{ ...theme.vars, '--line': '#333333', '--on-line': '#FFFFFF', ...(j && !desk && tone(j.sides[j.at].id)) } as React.CSSProperties}>
    <header>
      <span className="logos" aria-hidden="true">{e.lines.map((id) => <Code key={id} id={id} />)}</span>
      <span className="names"><h1>{e.name}</h1><small>城市事件</small></span>
      {j && <div className="sign" role="group" aria-label="看哪一邊">
        <span className="tag">{e.name}</span>
        {plan && <button className="share" aria-label="分車" aria-pressed={desk} onClick={() => acts.look('desk')}><span>分車<small>{amount(e, j.pool)} {wordOf(e)}</small></span><ArrowIcon /></button>}
        {SIDES.map((k) => <button key={k} aria-label={`${nameOf(j.sides[k])}，${spotOf(j.parts[k].base)}`} aria-pressed={!desk && j.at === k} onClick={() => acts.look(k)}><Code id={j.sides[k].id} /><span>{spotOf(j.parts[k].base)}<small>{nameOf(j.sides[k])}</small></span><ArrowIcon /></button>)}
      </div>}
      <div className="tools">{j?.phase === 'run' && <RateButton onSteady={acts.steady} />}{j && <span className="ico wide"><ClockIcon /><Clock /></span>}</div>
    </header>
    {j && !desk && <Other j={j} k={otherOf(j.at)} onLook={() => acts.look(otherOf(j.at))} />}
    <main ref={main}>
      <div className="stage" style={{ '--w': `${size.width}px` } as React.CSSProperties}>
        {!j ? <p className={`wait ${halt ? '' : 'late'}`} role="status">{halt ?? '正在計算兩條線的班表。'}</p>
          : desk ? <Desk {...{ e, j, acts }} />
            : <LineContext value={LINES[j.sides[j.at].id]!}><PlatformView key={`${j.at}${j.round}`} ev={view!} width={size.width} room={size.tall - (j.bound[j.at] ? 356 : 300)} />
              <div className="panel"><Heading j={j} acts={acts} /><SurgePanel key={j.at} ev={view!} acts={acts} width={size.width} /></div></LineContext>}
      </div>
    </main>
    {j && <Status {...{ e, j, acts, refs, grade, got, reward, onLeave }} />}
    <footer>
      <button className="bound" title="離開，回路網圖" aria-label="離開，回路網圖" onClick={onLeave}><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M37 20H6M20 5L5 20l15 15" /></svg><span>離開<small>Exit</small></span></button>
      {j && <><div className="goals tier">{([['都載完', 1, Infinity], [`${amount(e, e.good)} ${wordOf(e)}內`, 2, e.good], [`${amount(e, e.best)} ${wordOf(e)}內`, 3, e.best]] as const).map(([t, n, max]) => <span key={n} title={used > max ? `已經排了 ${amount(e, used)} ${wordOf(e)}` : undefined} className={j.phase === 'done' && grade >= n ? 'got fresh' : used > max ? 'lost' : ''}><Stars n={n} />{t}</span>)}</div>
        <Totals e={e} j={j} /></>}
    </footer>
  </div>;
}

/** 分車頁：兩邊的人潮畫在同一條時間軸上，比較哪一邊急，再分預備車 */
function Desk({ e, j, acts }: { e: JointEvent; j: Joint; acts: JointActs }) {
  const { parts, sides, pool } = j, { limit } = parts[0].base.event, top = Math.max(...sides.map((s) => flow(s.base).max)), cap = Math.min(2 * limit, Math.max(1.3 * limit, ...sides.map((s) => peakOf(s.base, s.alone)))), end = parts[0].base.event.end, spare = sides[0].saved + sides[1].saved, u = wordOf(e), cost = costOf(e), first = parts[0].base.reserve, shut = parts[0].base.event.shut;
  // 上一次演到哪裡：任何一邊失敗就結束
  const last = j.ghost[0] ? Math.min(end, ...j.ghost.map((g) => g?.fail?.t ?? end)) : 0;
  /** 第一條線改成 n 組，剩下的夠不夠 */
  const ok = (n: number) => n >= 0 && shareOf(e, pool, n)[1] >= 0;
  const by = (k: 0 | 1, n: 1 | -1) => acts.split((k ? -n : n) as 1 | -1);
  return <div className="desk">
    <div className="split" role="group" aria-label={`分配 ${amount(e, pool)} ${u}預備車`}>
      {SIDES.map((k) => { const n = parts[k].base.reserve, name = nameOf(sides[k]); return <div key={k} className="share-of" style={tone(sides[k].id)}>
        <Code id={sides[k].id} /><b>{name}</b>
        <span className="step"><button aria-label={`${name}少分一組`} disabled={!ok(first + (k ? 1 : -1))} onClick={() => by(k, -1)}>−</button><output aria-live="polite">{n} 組{e.split && <small>{amount(e, n * cost[k])} 節</small>}</output><button aria-label={`${name}多分一組`} disabled={!ok(first + (k ? -1 : 1))} onClick={() => by(k, 1)}>＋</button></span>
      </div>; })}
      <div className="cars" aria-hidden="true">{Array.from({ length: pool }, (_, k) => <i key={k} style={{ background: LINES[sides[k < first * cost[0] ? 0 : 1].id]!.color }} />)}</div>
    </div>
    <p className="why">兩條線平常省下 {sides[0].saved}＋{sides[1].saved}＝{spare} {u}。其他車站{e.split ? '這時候' : '今晚'}也很忙，每 {e.per} {u}只能抽 {amount(e, 1)} {u}，所以有 <b>{amount(e, pool)} {u}</b>可以分。{e.split && SIDES.map((k) => `${nameOf(sides[k])}一組 ${amount(e, cost[k])} 節`).join('，') + '。'}{pool < e.good && `平常的夜間班次少開一點，就能多抽幾${u}。`}</p>
    {shut && <p className="why"><b>{shut.name}關閉。</b>{shut.moves}。</p>}
    <div className="legend"><span><i className="wave" />湧入的人潮</span><span><i className="trace" />不派車時，最擠的月台</span>{last > 0 && <span><i className="trace old" />上一次</span>}<span><i className="cap" />月台上限 {parts[0].base.event.limit === parts[1].base.event.limit ? `${fmt(parts[0].base.event.limit)} 人` : SIDES.map((k) => `${spotOf(parts[k].base)} ${fmt(parts[k].base.event.limit)} 人`).join('、')}</span></div>
    {SIDES.map((k) => <Forecast key={k} side={sides[k]} part={parts[k]} ghost={j.ghost[k]} last={last} top={top} cap={cap} onOpen={() => acts.look(k)} />)}
    <div className="scale" aria-hidden="true"><div>{Array.from({ length: Math.floor(end / 600) + 1 }, (_, m) => <em key={m} style={{ left: `${((m * 600) / end) * 100}%` }}>{eventClock(parts[0].base.event, m * 600)}</em>)}</div></div>
  </div>;
}
const H = 84, STEP = 30;
/** 每分鐘湧入幾人 */
const flow = ({ event: e }: SurgeBase) => { const v = Array.from({ length: Math.floor(e.end / 60) + 1 }, (_, k) => arrived(e, k * 60 + 30) - arrived(e, k * 60 - 30)); return { v, max: Math.max(...v) }; };
const peakOf = (b: SurgeBase, o: Outcome) => { let v = 0; for (let t = 0; t <= b.event.end; t += 60) v = Math.max(v, crowdest(b, o, t).v); return v; };
function trace(b: SurgeBase, o: Outcome, top: number, end = b.event.end) {
  let d = '';
  for (let t = 0; t <= end; t += STEP) d += `${d ? 'L' : 'M'}${((t / b.event.end) * 1000).toFixed(1)} ${(H - (Math.min(crowdest(b, o, t).v, top) / top) * H).toFixed(1)}`;
  return d;
}
/** 一邊的預告。人潮與月台人數的比例尺，兩邊相同 */
function Forecast({ side, part, ghost, last, top, cap, onOpen }: { side: Side; part: Part; ghost: Outcome | null; last: number; top: number; cap: number; onOpen: () => void }) {
  const { base: b, alone } = side, e = b.event, id = `over-${side.id}`, y0 = H - (e.limit / cap) * H, ways = useMemo(() => branches(b, alone, 0), [b, alone]), over = useMemo(() => overtime(side), [side]);
  const wave = useMemo(() => `M0 ${H}${flow(b).v.map((y, k) => `L${((k * 60) / e.end) * 1000} ${(H - (y / top) * (H - 10)).toFixed(1)}`).join('')}L1000 ${H}Z`, [b, e, top]);
  const none = useMemo(() => trace(b, alone, cap), [b, alone, cap]), old = useMemo(() => (ghost && last ? trace(b, ghost, cap, last) : ''), [b, ghost, last, cap]);
  return <div className="forecast">
    <button className="who" onClick={onOpen} title="看這一邊的月台，先把車排好">
      <Code id={side.id} /><span><b>{spotOf(b)}</b><small>湧入 {near(people(e))} 人　平常每小時 {regular(b)} 班</small>{ways.length > 0 && <small>{ways.map((w) => `往${spotOf(b, w.to)} ${w.freq} 班`).join('、')}</small>}</span>
      <strong>{over ? <>會超過上限 {over} 分鐘</> : '不會超過上限'}</strong><small className="did">{part.xs.length ? `這是不派車的時候。排了 ${part.xs.length} 組` : '這是不派車的時候'}</small>
    </button>
    <div className="field"><svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" role="img" aria-label={`${spotOf(b)}不派車時，會超過上限 ${over} 分鐘`}><path d={wave} className="wave" /><path d={`M0 ${y0}H1000`} className="limit" /><path d={none} className="trace" /><clipPath id={id}><rect x={0} y={-5} width={1000} height={y0 + 5} /></clipPath><path d={none} className="trace hot" clipPath={`url(#${id})`} />{old && <path d={old} className="trace old" />}</svg></div>
  </div>;
}

/** 沒有在看的那一邊：最擠的月台、還剩幾組、會不會出事。按一下就換過去 */
function Other({ j, k, onLook }: { j: Joint; k: 0 | 1; onLook: () => void }) {
  const t = useTime(), { base: b, out, xs } = j.parts[k], limit = b.event.limit, c = crowdest(b, out, t), at = breaksAt(j.parts[k]), left = b.reserve - xs.length, over = c.v > limit;
  const soon = !over && j.phase === 'run' && at !== null && at >= t && at - t <= AHEAD, done = out.clear !== null && t >= out.clear && !out.fail;
  const go = xs.filter((x) => !gone(x, t)).length, word = over ? '超過上限！' : soon ? `${Math.max(1, Math.ceil((at! - t) / 60))} 分鐘後會超過上限` : done ? '載完了' : j.phase === 'plan' ? '還沒開始' : c.v > limit * 0.7 ? '快滿了' : '還撐得住';
  return <button className={`other ${over || soon ? 'alert' : ''}`} style={tone(j.sides[k].id)} onClick={onLook} aria-keyshortcuts="S Tab" title="換到這一邊（S 或 Tab）">
    <Code id={j.sides[k].id} /><b className="at">{spotOf(b, c.i)}</b>
    <span className="gauge" aria-hidden="true"><i style={{ width: `${Math.min(100, (c.v / limit / 1.25) * 100)}%` }} /></span>
    <span className="n"><b>{near(c.v)}</b> / {fmt(limit)} 人</span><b className="word">{word}</b>
    <span className="left">{go > 0 && `${go} 組待發，`}{left > 0 ? `還有 ${left} 組沒排` : b.reserve ? '車都排好了' : '沒有預備車'}</span>
    <span className="swap">換到這一邊<kbd>S</kbd></span>
  </button>;
}

/** 分岔站的那一邊：下一組開往哪一條支線，旁邊是在等那條支線的人 */
function Heading({ j, acts }: { j: Joint; acts: JointActs }) {
  const t = useTime(), { base: b, out } = j.parts[j.at], { alone } = j.sides[j.at], plan = j.phase === 'plan', at = plan ? alone.worst.t : t, ways = branches(b, plan ? alone : out, at);
  if (!ways.length) return null;
  return <div className="heading" role="group" aria-label="下一組開往哪一條支線">
    <b>{j.phase === 'done' ? '等車的人' : '下一組開往'}</b>
    {ways.map((w) => { const text = <>往{spotOf(b, w.to)}<small>{near(w.people)} 人</small></>; return j.phase === 'done' ? <span key={w.to}>{text}</span> : <button key={w.to} aria-pressed={j.bound[j.at] === w.as} onClick={() => acts.head(w.as)}>{text}</button>; })}
    {j.phase !== 'done' && <small className="when">{plan ? `不派車時，${eventClock(b.event, at)} 最擠，這些人在等車` : '正在等車的人數'}</small>}
  </div>;
}

function Totals({ e, j }: { e: JointEvent; j: Joint }) {
  const t = useTime(), sent = unitsOf(e, j.parts.map((p) => p.xs.filter((x) => gone(x, t)).length) as Pair<number>);
  return <dl>
    <div className="big"><dt>兩邊一共用了</dt><dd>{amount(e, allOf(e, j.parts))}<small> / {amount(e, j.pool)} {wordOf(e)}{j.phase === 'run' && `，出發 ${amount(e, sent)}`}</small></dd></div>
    {SIDES.map((k) => { const { base: b, out } = j.parts[k]; return <div key={k}><dt>{spotOf(b)}{places(b.event).length > 1 && '一帶'}月台</dt><dd>{near(places(b.event).reduce((a, i) => a + out.platform(i, t), 0))}<small> 人</small></dd></div>; })}
  </dl>;
}

/** 失敗後指出一個最值得改的地方 */
function advise(j: Joint, k: 0 | 1) {
  const { base: b, xs, out } = j.parts[k], e = b.event, f = out.fail!, o = j.parts[otherOf(k)], calls = xs.map((x, i) => ({ k: i + 1, t: callOf(b, x).arr, peak: out.trips.find((v) => v.of?.x === x && v.of.leg === x.legs.length - 1)?.peak ?? 200 })), late = calls.find((c) => c.t > f.t), empty = [...calls].sort((p, q) => p.peak - q.peak)[0], spare = o.base.reserve - o.xs.length;
  // 分岔站：載錯支線時，另一條支線的人一個也不會少
  const [most, least] = branches(b, out, f.t).sort((p, q) => q.people - p.people), wrong = least ? xs.findIndex((x) => x.legs.at(-1)!.train.run.at(-1)!.i === least.to) : -1;
  if (wrong >= 0 && most.people > least.people * 2) return `月台上要去${spotOf(b, most.to)}的還有 ${near(most.people)} 人，要去${spotOf(b, least.to)}的只有 ${near(least.people)} 人。把第 ${wrong + 1} 組改成開往${spotOf(b, most.to)}。`;
  if (late) return `第 ${late.k} 組 ${eventClock(e, late.t)} 才到，來不及。把它往左拖。`;
  if (b.reserve > xs.length) return `這一邊還有 ${b.reserve - xs.length} 組沒派。`;
  if (spare > 0 && !o.out.fail) return `${nameOf(j.sides[otherOf(k)])}還有 ${spare} 組沒用到，分給這一邊試試。`;
  if (empty && empty.peak < 170) return `第 ${empty.k} 組最擠時只有 ${Math.round(empty.peak)}%，太早到了。把它往右拖，等月台人多一點。`;
  return `${xs.length ? '把一組車移到' : '分幾組車給這一邊，排在'} ${eventClock(e, f.t - e.grace)} 之前到站。`;
}

function Status({ e, j, acts, refs, grade, got, reward, onLeave }: { e: JointEvent; j: Joint; acts: JointActs; refs: Refs | Lack | null; grade: number; got: number; reward?: ReactNode; onLeave: () => void }) {
  const playing = usePlaying(), clock = useClock(), { parts, sides } = j, sum = jointOutcome(e, parts), queued = allOf(e, parts), all = parts.every((p) => p.xs.length === p.base.reserve);
  if (j.phase === 'plan') return <div className="status" role="status">
    {j.desk ? <span><Say text={j.note[0]?.text ?? j.note[1]?.text ?? (j.helped ? '已照建議分好、排好。按「開始」看看，也可以再調整。' : queued ? `排了 ${amount(e, queued)} ${wordOf(e)}。分好的車都留著，調整後再開始。` : `先救哪一邊？${e.tip}`)} /></span>
      : <span><Say text={j.note[j.at]?.text ?? (parts[j.at].base.reserve ? (parts[j.at].xs.length ? `這一邊排了 ${parts[j.at].xs.length} 組。開始後還是可以暫停、加派或調整。` : parts[j.at].base.event.tip) : '這一邊沒有分到預備車。回「分車」可以改。')} /></span>}
    {j.desk && <button className="txt" onClick={() => acts.look(j.at)}>先排車</button>}
    <button className="txt pulse fwd" onClick={acts.begin}>開始<NextIcon /></button></div>;
  if (j.phase === 'run') return <div className="status" role="status" data-clock={clock}><RunText key={j.at} ev={viewOf(j, j.at)} />
    <button className={`txt ${playing ? '' : 'pulse'}`} onClick={() => setPlaying(!playing)}>{playing ? '暫停' : '繼續'}</button><button className="txt" onClick={() => acts.again()}>重來</button>{all && <button className="txt" onClick={acts.skip}>直接看結果</button>}</div>;
  const f = sum.fail, use = SIDES.map((k) => `${nameOf(sides[k])} ${parts[k].out.used} 組`).join('、'), lack = refs !== null && !Array.isArray(refs) ? (refs as Lack) : null;
  if (f === null) return <div className="status win" role="status"><strong>兩邊都載完了<Stars n={grade} /></strong>
    <span><span>{eventClock(parts[0].base.event, Math.max(...parts.map((p) => p.out.clear!)))} 載完 {fmt(parts.reduce((a, p) => a + people(p.base.event), 0))} 人，一共用了 {amount(e, sum.used)} {wordOf(e)}（{use}）。</span>
      {j.helped ? <span>看過建議的這一輪，最多 1 顆星。離開後重新開始就能再挑戰。</span> : grade < 3 ? <span>用 {amount(e, e.best)} {wordOf(e)}以內就有 3 顆星。{got >= 3 ? '' : '省下平常的夜間班次，或讓散場的車站平常多幾班，都會有幫助。'}</span> : null}</span>
    {reward}<button className="txt" onClick={() => acts.again()}>再試一次</button><button className="txt on fwd" onClick={onLeave}>回路網圖<NextIcon /></button></div>;
  const { base: b, out } = parts[f], x = out.fail!;
  return <div className="status win fail" role="status"><strong>{nameOf(sides[f])}沒能載完</strong>
    <span><span>{x.kind === 'platform' ? `${eventClock(b.event, x.t)}，${spotOf(b, x.i)}月台擠了 ${near(x.people)} 人，超過上限太久。` : `到了 ${eventClock(b.event, b.event.end)}，${spotOf(b, x.i)}還有 ${near(x.people)} 人。`}{lack === null || j.tries < 2 ? advise(j, f) : lack === 'short' ? '試算後，這些車很難兩邊都救。平常的夜間班次少開一點，就能多抽一些車。' : `試算後，車全部給${nameOf(sides[lack])}也不夠。經過${spotOf(parts[lack].base)}的平常班次太少，夜間多開幾班再來。`}</span></span>
    {j.tries >= 2 && !j.helped && lack === null && <button className="txt" disabled={!refs} onClick={() => refs && acts.advised(refs as Refs)}>{refs ? '照建議排一次' : '正在找建議'}</button>}
    <button className="txt fwd" onClick={onLeave}>回路網圖<NextIcon /></button><button className="txt pulse fwd" onClick={() => acts.again()}>調整後再試<NextIcon /></button></div>;
}
