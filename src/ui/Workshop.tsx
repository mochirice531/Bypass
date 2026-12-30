import { Info } from './Info.tsx';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { judge } from '../core/goals.ts';
import { PER_HOUR } from '../core/params.ts';
import type { LineDef } from '../data/line.ts';
import { SAMPLES } from '../data/drafts.ts';
import { LIMITS, readLineFile } from '../data/file.ts';
import { LINES } from '../data/lines/index.ts';
import type { OwnId } from '../data/network.ts';
import { addBranch, addStop, canBranch, freshId, KINDS, LINE_COLORS, moveStop, ownLine, pasteOd, pasteStops, peopleOf, removeStop, runsOf, SHOP, SIZE_NAMES, type Draft, type Kind, type OwnStop } from '../data/own.ts';
import { dropBox } from './box.ts';
import { NextIcon } from './icons.tsx';
import { LineContext } from './line.ts';
import { Badge } from './LineList.tsx';
import { askFile } from './files.ts';
import { adoptOwn, dropOwn, exportOwn, keepOwn, ownItem, owns } from './own.ts';
import { Poster } from './Poster.tsx';
import { MiniMap, ShopMap } from './ShopMap.tsx';
import { play } from './sound.ts';
import { tryLine, type Evaluated } from './useEvaluation.ts';
import './shop.css';

/** 匯入別人的檔案：先檢查格式，再試算一次。算太久或算不出來就不收 */
export const importLine = (done: Parameters<typeof bringLine>[1]) => askFile(LIMITS.bytes, (text) => (text === null ? done({ error: '檔案太大，最多 1 MB。' }) : bringLine(text, done)));
export function bringLine(text: string, done: (r: { id: OwnId; saved: boolean } | { error: string }) => void) {
    const r = readLineFile(text);
    if ('error' in r) { done(r); return; }
    const old = owns().length, got = adoptOwn(r), known = owns().length > old;
    tryLine(LINES[got.id]!, LINES[got.id]!.level.start, SHOP.wait, (e) => { if (e) { done(got); return; } if (known) dropOwn(got.id); done({ error: '這條路線算太久或算不出來，沒有打開。' }); });
}
const Head = ({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) => <header className="city-top"><h1>{title}</h1>{children}<button className="back" onClick={onBack}>返回<small>Back</small></button></header>;

/** 路線工坊的首頁：自己的路線、範本與匯入 */
export function Workshop({ id, onEdit, onPlay, onBack, onList }: { /** 正在編輯的路線 */ id?: OwnId; onEdit: (id: OwnId) => void; onPlay: (id: OwnId) => void; onBack: () => void; onList: () => void }) {
  const [, again] = useState(0), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null), item = id && ownItem(id);
  if (item?.draft) return <Editor key={id} from={item.draft} onPlay={onPlay} onBack={onList} />;
  const make = (k: number, go: (id: OwnId) => void) => { play('tap'); const draft: Draft = { ...structuredClone(SAMPLES[k].draft), id: freshId() }; keepOwn({ id: draft.id, draft }); go(draft.id); };
  const bring = () => { setNote({ text: '正在檢查檔案。' }); importLine((r) => { if ('error' in r) setNote({ text: r.error, bad: true }); else { setNote({ text: `「${LINES[r.id]!.line.name}」加進來了。${r.saved ? '' : '這個瀏覽器存不下，關閉後會消失。'}`, bad: !r.saved }); again((v) => v + 1); } }); };
  const card = (k: number, go: (id: OwnId) => void, cls: string) => { const { draft, key, about } = SAMPLES[k]; return <button key={key} className={cls} onClick={() => make(k, go)}><MiniMap d={draft} /><b>{draft.name}</b><small>{about}</small></button>; };
  return <div className="shop">
    <Head title="路線工坊" onBack={onBack} />
    {note && <p className={`shop-note ${note.bad ? 'bad' : ''}`} role="status">{note.text}</p>}
    <div className="shop-list">
      <p className="wide-only">挑一條範本改成自己的路線。列車已經在跑，邊改邊看哪裡擠。</p>
      <p className="narrow-only">手機可以匯入路線、玩範本和改班表。改車站請用電腦。</p>
      <div className="shop-acts" style={{ marginTop: 12 }}><button className="txt" onClick={bring}>匯入路線檔</button><Info>副檔名是 .bypass.json，最多 1 MB。</Info></div>
      {owns().length > 0 && <><h2>我的路線</h2><ul className="mine">{owns().map((x) => { const { line } = LINES[x.id]!; return <li key={x.id}>
        <span className="who"><Badge id={x.id} /><b>{line.name}</b><small>{line.stations.length} 站{x.draft?.author && `，作者 ${x.draft.author}`}，玩家自製</small></span>
        <button className="txt on fwd" onClick={() => onPlay(x.id)}>進沙盒玩<NextIcon /></button>
        {x.draft && <button className="txt wide-only" onClick={() => onEdit(x.id)}>編輯</button>}
        <button className="txt" onClick={() => exportOwn(x)}>匯出檔案</button>
        <button className="txt quiet cut" onClick={() => { if (confirm(`要刪除「${line.name}」嗎？沙盒裡這條線的班表也會刪掉，不能復原。想留著可以先匯出檔案。`)) { dropBox(x.id); dropOwn(x.id); again((v) => v + 1); } }}>刪除</button></li>; })}</ul></>}
      <h2>從範本開始 <Info>範本的名字、形狀與人數都是虛構的。</Info></h2>
      <div className="samples">{SAMPLES.map((_, k) => <span key={k} style={{ display: 'contents' }}>{card(k, onEdit, 'wide-only')}{card(k, onPlay, 'narrow-only')}</span>)}</div>
    </div>
  </div>;
}

type Tab = 'stop' | 'line' | 'exact' | 'from';
const TABS: [Tab, string][] = [['stop', '這一站'], ['line', '路線與列車'], ['exact', '填精確的人數'], ['from', '出處']];
const Seg = <T extends string | number>({ label, items, now, onPick }: { label: string; items: [T, string][]; now: T; onPick: (v: T) => void }) => <div className="seg" role="group" aria-label={label}>{items.map(([v, t]) => <button key={v} aria-pressed={v === now} onClick={() => onPick(v)}>{t}</button>)}</div>;
/** 打字時不改路線，離開欄位才套用；超出範圍時拉回範圍內 */
function Num({ value, range: { min, max }, step = 1, label, onSet }: { value: number; range: { min: number; max: number }; step?: number; label: string; onSet: (v: number) => void }) {
  const [text, setText] = useState(String(value)); useEffect(() => setText(String(value)), [value]);
  const done = () => { const v = Number(text); if (!text.trim() || !Number.isFinite(v)) { setText(String(value)); return; } const w = Math.min(max, Math.max(min, Math.round(v / step) * step)), x = +w.toFixed(2); setText(String(x)); if (x !== value) onSet(x); };
  return <input type="number" inputMode="decimal" aria-label={label} {...{ min, max, step }} value={text} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} />;
}

/** 編輯一條路線：上面是路線圖，下面是欄位，最下面一直寫著現在最擠幾 % */
function Editor({ from, onPlay, onBack }: { from: Draft; onPlay: (id: OwnId) => void; onBack: () => void }) {
  const [hist, setHist] = useState([from]), d = hist.at(-1)!, [picked, setPicked] = useState(0), [tab, setTab] = useState<Tab>('stop'), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null), [text, setText] = useState(''), [poster, setPoster] = useState(false);
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(1000), merge = useRef<string | null>(null);
  /** same 相同的連續修改（拖曳、打同一個欄位）合併成一步 */
  const edit = useCallback((next: Draft, same?: string) => { setNote(null); setHist((h) => { const now = h.at(-1)!; if (next === now) return h; const replace = !!same && merge.current === same && h.length > 1; merge.current = same ?? null; return [...(replace ? h.slice(0, -1) : h.slice(-50)), next]; }); }, []);
  const undo = useCallback(() => { merge.current = null; setHist((h) => (h.length > 1 ? h.slice(0, -1) : h)); }, []);
  useEffect(() => { if (picked >= d.stops.length) setPicked(d.stops.length - 1); }, [d, picked]);
  useLayoutEffect(() => { const el = box.current!, ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => { const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target as Element).closest('input,textarea')) { e.preventDefault(); undo(); } }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, [undo]);

  // ---- 存檔與即時試算 ----
  const [now, setNow] = useState<{ /** 算的是哪一份 */ of: Draft; def: LineDef; e: Evaluated | null } | null>(null);
  useEffect(() => {
    let stop = () => {};
    const t = setTimeout(() => {
      if (!keepOwn({ id: d.id, draft: d })) setNote({ text: '這個瀏覽器存不下了。請按「匯出檔案」留一份。', bad: true });
      const def = LINES[d.id]!;
      stop = tryLine(def, def.level.start, SHOP.wait, (e) => setNow({ of: d, def, e }));
    }, now ? 180 : 0);
    return () => { clearTimeout(t); stop(); };
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const peak = now?.e?.result.peak, value = peak ? Math.round(peak.value) : null, verdict = useMemo(() => (now?.e ? judge(now.def.lineOf('am'), now.def.level, now.e.plan, now.e.result) : null), [now]);
  const [lo, hi] = SHOP.crowd, hint = !now ? '正在試算。' : !now.e ? '這條路線算太久，請減少車站或班次。' : verdict?.blocked ? `開局的班表還不能開：${verdict.message}` : value === null ? '' : value < lo ? '太空了，還擠不出題目。把車站調大，或少開幾班。' : value > hi ? '太擠了，可能沒有人解得開。把車站調小，或把車調大。' : '擠得剛好，可以拿來玩了。';

  const s = d.stops[picked] ?? d.stops[0], put = (p: Partial<OwnStop>, same?: string) => edit({ ...d, stops: d.stops.map((x, i) => (i === picked ? { ...x, ...p } : x)) }, same), pick = (i: number) => { setPicked(i); setTab((t) => (t === 'exact' ? t : 'stop')); };
  const patch = (p: Partial<Draft>, same?: string) => edit({ ...d, ...p }, same), leaf = runsOf(d)[0].z, remove = (i: number) => { const v = removeStop(d, i); if (v === d) setNote({ text: runsOf(d)[0].z < SHOP.least && i <= leaf ? `主線至少要 ${SHOP.least} 站。` : '這一站拿掉的話，支線就沒有地方接。先拿掉支線。', bad: true }); else { play('tap'); edit(v); setPicked(Math.max(0, i - 1)); } };
  const paste = (r: Draft | string) => { if (typeof r === 'string') setNote({ text: r, bad: true }); else { edit(r); setText(''); setNote({ text: '貼上了。不要的話，按復原。' }); } };
  const def = useMemo(() => (poster ? ownLine(d) : null), [poster, d]);
  return <div className="shop">
    <Head title={`路線工坊：${d.name || '未命名的路線'}`} onBack={() => { keepOwn({ id: d.id, draft: d }); onBack(); }} />
    {note && <p className={`shop-note ${note.bad ? 'bad' : ''}`} role="status">{note.text}</p>}
    <div className="shop-map" ref={box}><ShopMap {...{ d, width, picked }} result={now?.of.stops.length === d.stops.length ? now.e?.result ?? null : null} crowd={peak && now!.of.stops.length === d.stops.length ? { section: peak.section, value: value! } : null} onPick={pick} onMove={(base, i, km) => edit(moveStop(base, i, km), `move${i}`)} onAdd={(i) => { const v = addStop(d, i); if (v === d) setNote({ text: `最多 ${SHOP.stations} 站。`, bad: true }); else { play('tap'); edit(v); setPicked(i + 1); setTab('stop'); } }} onRemove={remove} /></div>
    <div className="shop-edit">
      <div className="shop-tabs" role="group" aria-label="編輯什麼">{TABS.map(([id, name]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{id === 'stop' ? `車站：${s.name}` : name}</button>)}</div>
      <div className="shop-form">
        {tab === 'stop' && <>
          <div><label className="shop-field"><span>站名</span><input value={s.name} maxLength={SHOP.name} onChange={(e) => put({ name: e.target.value }, `name${picked}`)} /></label>
            <label className="shop-field"><span>英文站名</span><input value={s.en} maxLength={SHOP.name * 2} placeholder="可以空白" onChange={(e) => put({ en: e.target.value }, `en${picked}`)} /></label></div>
          <div><div className="shop-field"><span>大小</span><Seg label="大小" items={SIZE_NAMES.map((t, k) => [k, t] as [number, string])} now={s.people === undefined ? s.size : -1} onPick={(size) => { const { people: _, ...x } = s; edit({ ...d, stops: d.stops.map((o, i) => (i === picked ? { ...x, size } : o)) }); }} /><small>一天約 {(peopleOf(s) * 1000).toLocaleString('en-US')} 人上下車</small></div>
            <div className="shop-field"><span>類型</span><Seg label="類型" items={Object.entries(KINDS) as [Kind, string][]} now={s.kind} onPick={(kind) => put({ kind })} /></div></div>
          <div className="shop-acts" style={{ alignContent: 'start' }}><button className="txt" disabled={!canBranch(d, picked)} title={canBranch(d, picked) ? undefined : '起點、終點不能接，支線最多 4 條'} onClick={() => { play('tap'); const n = d.stops.length; edit(addBranch(d, picked)); setPicked(n); }}>從這裡接支線</button><button className="txt quiet cut" onClick={() => remove(picked)}>拿掉這一站</button>
            <p><small>拖車站改距離，按「＋」加站</small> <Info>白色是住宅區，黑色是上班的地方，灰色兩種都有。</Info></p></div></>}
        {tab === 'line' && <>
          <div><label className="shop-field"><span>路線名稱</span><input value={d.name} maxLength={SHOP.name} onChange={(e) => patch({ name: e.target.value }, 'name')} /></label>
            <label className="shop-field"><span>英文名稱</span><input value={d.en} maxLength={SHOP.name} placeholder="可以空白" onChange={(e) => patch({ en: e.target.value }, 'en')} /></label>
            <label className="shop-field"><span>代號</span><input value={d.code} maxLength={3} onChange={(e) => patch({ code: e.target.value }, 'code')} /></label></div>
          <div><div className="shop-field"><span>路線色</span><div className="swatches">{LINE_COLORS.map((c) => <button key={c} aria-label={`顏色 ${c}`} aria-pressed={d.color === c} style={{ background: c }} onClick={() => patch({ color: c })} />)}</div></div>
            <div className="shop-field"><span>開局班次</span><select value={d.rate} onChange={(e) => { const { start: _, ...x } = d; edit({ ...x, rate: +e.target.value }); }}>{PER_HOUR.filter((n) => n >= runsOf(d).length * 2 || n === d.rate).map((n) => <option key={n} value={n}>每小時 {n} 班</option>)}</select>{d.start && <small>現在用的是你在沙盒排好的班表，改班次就會換掉</small>}</div></div>
          <div><label className="shop-field"><span>快車</span><span><input type="checkbox" checked={d.fast.length > 0} onChange={(e) => { const { start: _, ...x } = d; edit({ ...x, fast: e.target.checked ? d.stops.map((_, i) => i).filter((i) => i <= leaf && (i === 0 || i === leaf || i % 4 === 0)) : [] }); }} /> 開局就有快車</span></label>
            {d.fast.length > 0 && <div className="shop-field"><span>快車停</span><div className="shop-acts">{Array.from({ length: leaf + 1 }, (_, i) => i).map((i) => <label key={i}><input type="checkbox" checked={d.fast.includes(i)} disabled={i === 0 || i === leaf} onChange={() => { const { start: _, ...x } = d; edit({ ...x, fast: d.fast.includes(i) ? d.fast.filter((v) => v !== i) : [...d.fast, i].sort((a, b) => a - b) }); }} />{d.stops[i].name}</label>)}</div></div>}</div></>}
        {tab === 'exact' && <>
          <div><div className="shop-field"><span>一列車載</span><Num label="一列車載幾人" value={d.capacity} range={SHOP.capacity} onSet={(capacity) => patch({ capacity })} /><small>人，到這個數字是 100%</small></div>
            <div className="shop-field"><span>最短隔</span><Num label="兩班車最短隔幾秒" value={d.headway} range={SHOP.headway} onSet={(headway) => patch({ headway })} /><small>秒，兩班車之間</small></div></div>
          <div><div className="shop-field"><span>最高時速</span><Num label="最高時速" value={d.speed} range={SHOP.speed} onSet={(speed) => patch({ speed })} /><small>公里</small></div>
            <div className="shop-field"><span>車輛上限</span><Num label="車輛上限" value={d.fleet ?? now?.def.level.fleet ?? 20} range={SHOP.fleet} onSet={(fleet) => patch({ fleet })} />{d.fleet !== undefined ? <small>組　<button className="txt quiet" onClick={() => { const { fleet: _, ...x } = d; edit(x); }}>改回自動估計</button></small> : <small>組，現在是自動估計的</small>}</div></div>
          <div><textarea aria-label="貼上表格" value={text} placeholder={'從試算表貼上。一列一站：\n站名　和前一站的距離（公里）　一天人數　類型'} onChange={(e) => setText(e.target.value)} />
            <div className="shop-acts"><button className="txt" disabled={!text.trim()} onClick={() => paste(pasteStops(d, text))}>當成車站清單</button><button className="txt" disabled={!text.trim()} onClick={() => paste(pasteOd(d, text))}>當成各站之間的人數</button><Info>各站之間的人數：列是上車站，欄是下車站，一整天。</Info></div></div>
          <div className="shop-table">{d.od && <p>現在用的是貼上的各站人數，下面的「一天人數」不影響計算。<button className="txt quiet" onClick={() => { const { od: _, ...x } = d; edit(x); }}>改回推估</button></p>}
            <table><thead><tr><th>站名</th><th>和前一站（公里）</th><th>一天人數（千人）</th></tr></thead><tbody>{d.stops.map((x, i) => <tr key={i}><td><input aria-label={`第 ${i + 1} 站的站名`} maxLength={SHOP.name} value={x.name} onChange={(e) => edit({ ...d, stops: d.stops.map((o, k) => (k === i ? { ...o, name: e.target.value } : o)) }, `name${i}`)} /></td><td className="n">{i > 0 && <Num label={`${x.name}的距離`} step={0.1} value={x.gap} range={SHOP.gap} onSet={(gap) => edit({ ...d, stops: d.stops.map((o, k) => (k === i ? { ...o, gap } : o)) })} />}</td><td className="n"><Num label={`${x.name}的人數`} step={0.1} value={peopleOf(x)} range={SHOP.people} onSet={(people) => edit({ ...d, stops: d.stops.map((o, k) => (k === i ? { ...o, people } : o)) })} /></td></tr>)}</tbody></table></div></>}
        {tab === 'from' && <>
          <div><div className="shop-field"><span>這條路線</span><Seg label="真實或虛構" items={[['no', '虛構的'], ['yes', '照真實的路線']]} now={d.real ? 'yes' : 'no'} onPick={(v) => patch({ real: v === 'yes' })} /></div>
            <label className="shop-field"><span>作者</span><input value={d.author} maxLength={SHOP.name} placeholder="暱稱，可以空白" onChange={(e) => patch({ author: e.target.value }, 'author')} /></label></div>
          <div><label className="shop-field"><span>資料來源</span><textarea value={d.source} maxLength={SHOP.source} placeholder="站距與人數從哪裡來，可以空白" onChange={(e) => patch({ source: e.target.value }, 'source')} /></label></div>
          <p><small>{d.real ? '請不要放官方標誌與路線圖，資料來源請自己確認。' : '檔案只有這裡填的內容'}</small> <Info>檔案只有這裡填的內容，不會寫進你的姓名、電子郵件或電腦資訊。別人打開時會看到「玩家自製，不是官方作品」。</Info></p></>}
      </div>
    </div>
    <footer className="shop-bar"><div className="now" role="status"><span>現在最擠</span><strong>{value === null ? '—' : `${value}%`}</strong></div><p>{hint}</p>
      <button className="txt quiet" disabled={hist.length < 2} onClick={undo}>復原</button><button className="txt" onClick={() => setPoster(true)}>存海報</button><button className="txt" onClick={() => { keepOwn({ id: d.id, draft: d }); exportOwn({ id: d.id, draft: d }); }}>匯出檔案</button><button className="txt on fwd" onClick={() => { keepOwn({ id: d.id, draft: d }); onPlay(d.id); }}>進沙盒玩<NextIcon /></button></footer>
    {def && <LineContext value={def}><Poster plan={def.level.start} onClose={() => setPoster(false)} /></LineContext>}
  </div>;
}
