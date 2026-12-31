import { Info } from './Info.tsx';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { unitName } from '../core/cars.ts';
import { runsAt } from '../data/lines/JO.ts';
import { breaks, clueOf, kindsOf, mark, needName, needText, RING_PERIODS, TASK, taskLine, valueOf, type Need, type NeedKind, type Task } from '../core/task.ts';
import { fleetRange, said, show, unitText, type Tune } from '../core/box.ts';
import { spentOn, works } from '../core/trust.ts';
import type { Plan, Result } from '../core/types.ts';
import { stopsOf } from '../core/edit.ts';
import type { LineDef } from '../data/line.ts';
import { isOwn } from '../data/network.ts';
import { linkOf, taskDraft } from '../data/taskFile.ts';
import { PERIODS, periodOf, type PeriodId } from '../data/periods.ts';
import { SHOP } from '../data/own.ts';
import { SLOTS } from './box.ts';
import { NextIcon } from './icons.tsx';
import { ownItem } from './own.ts';
import { exportTask, stamp, type Quest } from './tasks.ts';
import { tryLine } from './useEvaluation.ts';
import './quest.css';

export const Stamp = ({ title, fleet, seen, unit }: { title: string; fleet: number | null; seen: number; unit?: string }) => <img className="stamp" width={104} height={104} alt={fleet === null ? '還沒拿到的印章' : `印章：${title}，${fleet} ${unit ?? '組'}`} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 104 104">${stamp(title, fleet, seen, unit)}</svg>`)}`} />;
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null); useEffect(() => { box.current!.showModal(); }, []);
  return <dialog ref={box} className="sheet" aria-label={title} onClose={onClose} onKeyDown={(e) => e.stopPropagation()}><header><h2>{title}</h2><button className="txt" onClick={() => box.current!.close()}>關閉</button></header><div className="sheet-body">{children}</div></dialog>;
}
const WORK = { passing: '待避線', platform: '多月台', quad: '增建軌道', long: '加長月台', signal: '更新號誌', crossover: '橫渡線', siding: '袋狀軌' };
/** 一份班表的摘要：車種、班次與停幾站 */
const Lines = ({ def, plan, period }: { def: LineDef; plan: Plan; period: PeriodId }) => <ul className="sum">{runsAt(plan, period).services.map((s) => <li key={s.id}><i style={{ background: s.color }} /><b>{s.name}</b>每小時 {s.departs[0].length} 班，{def.line.stations[s.from].name}到{def.line.stations[s.to].name}，停 {stopsOf(s, def.line).length} 站{s.cars ? `，${s.cars} 節` : ''}</li>)}</ul>;
const Works = ({ def, start, plan }: { def: LineDef; start: Plan; plan: Plan }) => { const l = works(def.line, start.hardware, plan.hardware), n = new Map<string, number>(); for (const w of l) { const k = w.work === 'passing' && def.line.bare?.includes(w.at) ? '交會側線' : WORK[w.work]; n.set(k, (n.get(k) ?? 0) + 1); } return <>{l.length ? [...n].map(([k, v]) => `${k} ${v} 處`).join('、') : '沒有'}</>; };
/** 出題者的解法，在背景重算一次 */
function useAnswer(def: LineDef, t: Task, wanted: boolean) {
  const [r, setR] = useState<Result | null>(null); useEffect(() => (wanted && t.answer ? tryLine(def, t.answer, 20000, (e) => setR(e?.result ?? null), t.period) : undefined), [wanted, t]); // eslint-disable-line react-hooks/exhaustive-deps
  return r;
}

/** 解不開時的提示，分兩段，沒過幾次才給看 */
export function Help({ def, q, onSee, onPut, onClose }: { def: LineDef; q: Quest; onSee: (v: 1 | 2) => void; /** 把解法放進一格班表 */ onPut: () => void; onClose: () => void }) {
  const { task: t, tries, seen } = q, r = useAnswer(def, t, seen > 0), c = r && clueOf(def, t, r), unit = unitName(def.line);
  return <Sheet title="提示" onClose={onClose}>
    {seen === 0 ? <><p>可以看出題者用了幾{unit}車、蓋了幾處設施。看過仍然算過關，印章會換成空心的樣子。</p><button className="txt on" onClick={() => onSee(1)}>看出題者用了多少</button></>
      : <><p>{c ? <>出題者用 <b>{c.services} 種車、{c.fleet} {unit}</b>，新蓋的設施：<b><Works def={def} start={t.start} plan={t.answer!} /></b>。</> : '正在計算。'}</p>
        {seen === 1 ? tries >= TASK.answer ? <button className="txt on" onClick={() => onSee(2)}>看完整解法</button> : <p className="mute">再 {TASK.answer - tries} 次沒過，可以看完整解法。</p>
          : <><Lines def={def} plan={t.answer!} period={t.period} /><button className="txt" onClick={onPut}>放進一格班表，自己跑跑看</button></>}</>}
  </Sheet>;
}

/** 過關：兩份班表並排 */
export function Solved({ def, q, plan, result, onPoster, onList, onClose }: { def: LineDef; q: Quest; plan: Plan; result: Result; onPoster: () => void; onList: () => void; onClose: () => void }) {
  const { task: t } = q, unit = unitName(def.line), theirs = useAnswer(def, t, !q.mine), less = theirs ? theirs.fleet - result.fleet : 0, [note, setNote] = useState('');
  const rows = [...new Set<NeedKind>([...t.needs.map((n) => n.kind), ...(def.line.ring ? ['change' as const] : []), 'crowd', 'fleet'])], text = (k: NeedKind, r: Result | null) => (r ? `${said(k, valueOf(def, t.period, k, r))}${unitText(k, def.line)}` : '計算中');
  const same = !q.mine && JSON.stringify(runsAt(plan, t.period).services.map((s) => [s.from, s.to, s.skip, s.departs[0].length, s.cars])) === JSON.stringify(runsAt(t.answer!, t.period).services.map((s) => [s.from, s.to, s.skip, s.departs[0].length, s.cars]));
  const copy = async () => { const l = await linkOf(t); if (!l) return; try { await navigator.clipboard.writeText(location.origin + location.pathname + l); setNote('連結複製好了，貼給朋友就能玩。'); } catch { setNote('這個瀏覽器不能自動複製，請改用題目檔。'); } };
  return <Sheet title={q.mine ? '自己過關了，可以傳給朋友' : '過關'} onClose={onClose}>
    <div className="solved"><Stamp title={t.title} fleet={result.fleet} seen={q.seen} unit={unit} />
      {q.mine ? <p>{t.author ? `作者寫的是「${t.author}」` : '沒有寫作者'} <Info>題目檔裡有路線、開局、要求和你的解法，不會寫進其他個人資料。</Info></p>
        : <p>{!theirs ? '正在和出題者的班表比較。' : <><b>{less > 0 ? `比出題者少 ${less} ${unit}車` : less < 0 ? `比出題者多用 ${-less} ${unit}車` : '和出題者用一樣多的車'}</b>{same ? '班表也一樣。' : '班表的排法不同。'}</>}</p>}</div>
    <table className="versus"><thead><tr><th /><th>你</th>{!q.mine && <th>出題者</th>}</tr></thead><tbody>
      {rows.map((k) => <tr key={k}><th>{needName(def, t.period, k)}</th><td>{text(k, result)}</td>{!q.mine && <td>{text(k, theirs)}</td>}</tr>)}
      <tr><th>新蓋的設施</th><td><Works def={def} start={t.start} plan={plan} /></td>{!q.mine && <td><Works def={def} start={t.start} plan={t.answer!} /></td>}</tr>
      <tr><th>車種</th><td><Lines def={def} plan={plan} period={t.period} /></td>{!q.mine && <td><Lines def={def} plan={t.answer!} period={t.period} /></td>}</tr></tbody></table>
    {note && <p role="status">{note}</p>}
    <div className="acts">{q.mine && <button className="txt" onClick={onList}>回挑戰</button>}<button className="txt" onClick={onPoster}>存有印章的海報</button>{q.mine ? <span className="last"><button className={`txt ${t.draft ? 'on' : ''}`} onClick={() => exportTask(t)}>匯出題目檔</button>{!t.draft && <button className="txt on" onClick={copy}>複製連結</button>}</span> : <button className="txt on fwd" onClick={onList}>回挑戰<NextIcon /></button>}</div>
  </Sheet>;
}

const START = '路線的開局';
/** 出題：開局、限制、要求。第四步是自己過關 */
export function MakeTask({ def, base, slots, at, tune, now, resultOf, onMake, onClose }: { /** 套用條件後的路線 */ def: LineDef; base: LineDef; slots: (Plan | null)[]; at: number; tune: Tune; now: PeriodId; /** 目前這份班表在某個時段的結果 */ resultOf: (id: PeriodId) => Result | null; onMake: (t: Task) => void; onClose: () => void }) {
  const mine = slots[at]!, picks: [string, Plan][] = [[START, base.level.start], ...slots.flatMap((p, k): [string, Plan][] => (p ? [[`班表${SLOTS[k]}`, p]] : []))], [from, setFrom] = useState(mine === base.level.start ? `班表${SLOTS[at]}` : START), start = picks.find(([k]) => k === from)![1];
  const [title, setTitle] = useState(''), [text, setText] = useState(''), [author, setAuthor] = useState(''), [period, setPeriod] = useState<PeriodId>(now), [fund, setFund] = useState<number | null>(spentOn(def.line, start.hardware, mine.hardware)), [passing, setPassing] = useState(false), [services, setServices] = useState(false), [fleet, setFleet] = useState(tune.fleet);
  const r = resultOf(period), { ring } = def.line, kinds = kindsOf(def).filter((k) => k !== 'far' || r?.farMin), own = (k: NeedKind) => (r ? +show(k, valueOf(def, period, k, r)) : 0), [needs, setNeeds] = useState<Partial<Record<NeedKind, number>>>({}), [note, setNote] = useState(''), [busy, setBusy] = useState(false), stop = useRef(() => {});
  const on = useMemo(() => kinds.filter((k) => needs[k] !== undefined), [needs, kinds.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (r && !Object.keys(needs).length) setNeeds({ [kinds[0]]: own(kinds[0]) }); }, [!!r]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stop.current(), []); useEffect(() => setNote(''), [title, text, from, period, fund, fleet, needs]);
  const make = () => {
    if (!title.trim() || !text.trim()) { setNote('請寫題目的名稱和一句話。'); return; }
    if (!on.length) { setNote('至少要有一項要求。'); return; }
    const draft = isOwn(def.id) ? ownItem(def.id)?.draft : undefined;
    if (isOwn(def.id) && !draft) { setNote('這條路線是完整的路線檔，不能做成題目。'); return; }
    const own = draft && taskDraft(draft), t: Task = { id: `t-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => (v % 36).toString(36)).join('')}`, title: title.trim(), text: text.trim(), author: author.trim(), line: own?.id ?? def.id, ...(own && { draft: own }), ...(base.early && { joined: true as const }), tune: { ...tune, fleet }, start, period, limits: { fund, passing, services }, needs: on.map((kind): Need => ({ kind, max: needs[kind]! })) };
    setBusy(true); setNote(''); const ready = taskLine(base, t);
    stop.current = tryLine(ready, start, 20000, (e) => { setBusy(false); if (!e) { setNote('開局的班表算不出來，換一份試試。'); return; } if (mark(ready, t, start, e).passed) { setNote('開局就已經做到要求了。把要求設得難一點。'); return; } onMake(t); }, period);
  };
  /** 【建設額度的選項】蓋得越多，差一億越不重要 */
  const funds = [...new Set([0, 1, 2, 3, 4, 6, 8, 10, 15, 20, 30, fund ?? 0])].sort((x, y) => x - y);
  const bad = breaks(def, { start, limits: { fund, passing, services } }, mine);
  return <Sheet title="做成題目" onClose={onClose}><div className="make">
    <section><h3>1　題目</h3>
      <label className="shop-field"><span>題目名稱</span><input value={title} maxLength={TASK.title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="shop-field"><span>一句話</span><input value={text} maxLength={TASK.text} placeholder="例如：不蓋待避線，快車要跑在哪裡？" onChange={(e) => setText(e.target.value)} /><small>最多 {TASK.text} 字，還能打 {TASK.text - text.length} 字</small></label></section>
    <section><h3>2　要求 <Info>起點是你現在的成績。最多 {TASK.needs} 項。</Info></h3>
      {!r ? <p>正在計算。</p> : kinds.map((k) => { const v = own(k), step = k === 'far' || k === 'wait' || k === 'small' ? 0.1 : k === 'change' || k === 'thrown' ? 10 : 1; return <div key={k} className="need"><label><input type="checkbox" checked={needs[k] !== undefined} onChange={(e) => setNeeds((o) => { const { [k]: _, ...x } = o; return e.target.checked ? { ...x, [k]: v } : x; })} />{needName(def, period, k)}<small>你做到 {said(k, v)}{unitText(k, def.line)}</small></label>
        {needs[k] !== undefined && <span className="slide"><input type="range" aria-label={`${needName(def, period, k)}的要求`} min={+(v * .7).toFixed(1)} max={+(v * 1.4).toFixed(1)} step={step} value={needs[k]} onChange={(e) => setNeeds((o) => ({ ...o, [k]: +(+e.target.value).toFixed(1) }))} /><b>{said(k, needs[k]!)}{unitText(k, def.line)}以下</b></span>}</div>; })}</section>
    <details className="more"><summary>開局、限制與作者<small>可以不改：從{from}開始，限制照現在的班表</small></summary><div>
      <section><h3>開局</h3><div className="shop-acts">{picks.map(([k]) => <label key={k}><input type="radio" name="from" checked={from === k} onChange={() => setFrom(k)} />{k}</label>)}</div>
        <label className="shop-field"><span>作者</span><input value={author} maxLength={SHOP.name} placeholder="暱稱，可以空白" onChange={(e) => setAuthor(e.target.value)} /></label></section>
      <section><h3>限制</h3>
        <label className="shop-field"><span>看哪個時段</span><select value={period} onChange={(e) => { setPeriod(e.target.value as PeriodId); setNeeds({}); }}>{PERIODS.filter((p) => !ring || RING_PERIODS.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="shop-field"><span>車輛上限</span><span className="slide"><input type="range" {...fleetRange(base)} value={fleet} onChange={(e) => setFleet(+e.target.value)} /><b>{fleet} {unitName(def.line)}</b></span></label>
        {!base.level.fixed && !ring && <><label className="shop-field"><span>建設額度</span><select value={fund ?? 'all'} onChange={(e) => setFund(e.target.value === 'all' ? null : +e.target.value)}><option value="all">不限</option>{funds.map((k) => <option key={k} value={k}>{k ? `最多 ${k} 億` : '不能蓋任何設施'}</option>)}</select></label>
        <label><input type="checkbox" checked={passing} onChange={() => setPassing(!passing)} />不能新蓋待避線與增建軌道</label></>}{!ring && <label><input type="checkbox" checked={services} onChange={() => setServices(!services)} />不能加新的車種</label>}</section></div></details>
    {bad && <p className="warn">你現在的班表不符合這些限制：{bad}</p>}
    <section><h3>3　自己過關</h3><p>接下來從開局重玩一次。自己過了，才能傳給別人。{periodOf(period).name}的要求：{on.length ? on.map((kind) => needText({ kind, max: needs[kind]! }, def, period)).join('、') : '還沒選'}。</p>
      <button className="txt on fwd" disabled={busy} onClick={make}>{busy ? '正在檢查' : '開始'}<NextIcon /></button>{note && <p className="warn" role="alert" ref={(e) => e?.scrollIntoView({ block: 'nearest' })}>{note}</p>}</section>
  </div></Sheet>;
}
