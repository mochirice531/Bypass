import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { crowdBy, slotOf } from '../core/day.ts';
import { setLane, toggleStop } from '../core/edit.ts';
import { shortDwells } from '../core/goals.ts';
import { turnSpots } from '../core/hardware.ts';
import { leavesOf, onRoute, slowOnly } from '../core/route.ts';
import type { Dir, Hardware, Line, Plan, Points, Result } from '../core/types.ts';
import type { Tool } from '../core/unlock.ts';
import type { LineDef } from '../data/line.ts';
import { HOURS, type PeriodId } from '../data/periods.ts';
import { SYSTEMS } from '../data/systems.ts';
import type { Theme } from '../theme.ts';
import { PICT, type BoardItem } from './Board.tsx';
import { DwellInfo, Effect, SectionInfo, TrainInfo } from './Cards.tsx';
import { Clock, PlayButton, RateButton } from './Chrome.tsx';
import { live, rushing, usePlaying } from './clock.ts';
import type { Crowd } from './DayStrip.tsx';
import { LineKey, type conflictSummary } from './Diagram.tsx';
import { SectionGear } from './Hardware.tsx';
import { ArrowIcon, ClockIcon, DiagramIcon, HardIcon, MenuIcon, PlatformIcon, RouteIcon, SystemIcon, TrainMark } from './icons.tsx';
import { useLine, useTheme } from './line.ts';
import { LineView, type Mode, type Pick } from './LineView.tsx';
import { PlatformView } from './Platform.tsx';
import { AMBIENT, FOLK, readPref, savePref } from './prefs.ts';
import { cityNow, isTrying, download, importSave } from './save.ts';
import { arrive, crowd, isMuted, play, setMuted } from './sound.ts';
import type { Day, Evaluated } from './useEvaluation.ts';
import type { Surge, SurgeActs } from './useSurge.ts';

const FILL = 900; // 【月台等幾人時，人聲最大】

/** 主線、沙盒與大阪環狀線的主畫面共用的部分：版面、按鍵、改班表與設施的動作、頁首頁尾、字卡 */

export const NONE = new Set<Tool>(), noop = () => {};
export const BUSY = 110; // 【走完一天時，擠到幾 % 就放慢】
export const MODES: { id: Mode; name: string; en: string; icon: ReactNode }[] = [
  { id: 'route', name: '路線', en: 'Route', icon: <RouteIcon /> }, { id: 'system', name: '運行系統', en: 'Services', icon: <SystemIcon /> }, { id: 'hard', name: '軌道', en: 'Tracks', icon: <HardIcon /> },
];

// ---- 版面與按鍵 ----
/** 路線圖能用的寬與高 */
export function useRoom(main: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(1200), [tall, setTall] = useState(500);
  useLayoutEffect(() => {
    const el = main.current!, fit = () => {
      setWidth(el.clientWidth - 1); // 少 1px，避免縮放時的小數造成橫向捲軸
      // 不直接用 main 的高度：狀態列變高時，路線圖才不會跟著縮放
      const h = (q: string) => document.querySelector<HTMLElement>(q)?.offsetHeight ?? 0;
      setTall(innerHeight - h('header') - h('footer') - h('.day') - 62);
    }, ro = new ResizeObserver(fit);
    fit(); /* 不等觀察器回報，手機才不會先閃過橫排 */ ro.observe(el); addEventListener('resize', fit);
    return () => { ro.disconnect(); removeEventListener('resize', fit); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { width, tall };
}
/** Esc 關字卡、Ctrl+Z 復原、點外面關字卡。hide 與 undo 不可以每次重畫都換一個 */
export function useKeys(undo: () => void, close: () => void, hide: () => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    }, down = (e: PointerEvent) => { if (!(e.target as Element).closest('.pop,[data-pop]')) hide(); };
    addEventListener('keydown', key); addEventListener('pointerdown', down);
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', down); };
  }, [undo, close, hide]);
}
/** 最外層的顏色設定 */
export const paintOf = ({ color, ink }: LineDef, theme: Theme) => ({ 'data-sign': theme.sign, 'data-ink': ink === '#111' ? 'dark' : undefined, style: { ...theme.vars, '--line': color, '--on-line': ink } as CSSProperties });

// ---- 從班表算出來的 ----
/** 往這個方向開，會到哪些終點 */
export const boundOf = (line: Line, d: Dir) => { const l = (d > 0 ? leavesOf(line) : [0]).map((i) => line.stations[i]); return { name: l.map((s) => s.name).join('・'), en: l.map((s) => s.en).join(' / ') }; };
/** 中途能掉頭的站 */
export const spotsOf = (line: Line, hardware: Hardware) => [...new Set([...turnSpots(line, hardware, 'from'), ...turnSpots(line, hardware, 'to')])].sort((a, b) => a - b);
/** 一整天每個小時，進出市區兩個方向各有多擠 */
export const crowdsOf = (day: Day, lineAt: LineDef['lineAt']) => HOURS.map((h): Crowd | null => { const e = day.view(slotOf(h)); if (!e) return null; const v = crowdBy(e.result), up = lineAt(h).peakDir < 0; return { in: up ? v[0] : v[1], out: up ? v[1] : v[0] }; });

// ---- 改班表與設施 ----
type Edit = (fn: (p: Plan) => Plan, replace?: boolean) => void;
/** 在路線圖上點停靠站、點快慢軌，以及把停太短的站改回自動。畫面上的車種依時段而不同，所以用代號找，不用順序 */
export function useTaps(line: Line, part: Evaluated | null, partPlan: Plan, edit: Edit, onSelect: (id: string) => void) {
  const begin = (k: number) => { const { id } = partPlan.services[k]; onSelect(id); play('tap'); return id; };
  const tapStop = useCallback((k: number, i: number) => { const id = begin(k); edit((p) => { const old = p.services.find((s) => s.id === id)!, next = toggleStop(old, i, line); return next === old ? p : { ...p, services: p.services.map((s) => (s === old ? next : s)) }; }); }, [partPlan, edit]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 點路線圖上的「快」「慢」：這種車在那一段換軌道 */
  const tapLane = useCallback((k: number, stations: number[], fast: boolean) => { const id = begin(k); edit((p) => ({ ...p, services: p.services.map((s) => (s.id === id ? setLane(s, stations, fast, line, p.hardware.platform) : s)) })); }, [partPlan, edit]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 手動停太短的站改回自動，由系統設為足夠的秒數 */
  const fillDwell = useCallback(() => {
    if (!part) return;
    const bad = shortDwells(part.plan, part.result).map((x) => `${part.plan.services[x.service].id}:${x.station}`);
    edit((p) => ({ ...p, services: p.services.map((s) => ({ ...s, dwell: Object.fromEntries(Object.entries(s.dwell ?? {}).filter(([i]) => !bad.includes(`${s.id}:${i}`))) })) }));
  }, [part, edit]);
  return { tapStop, tapLane, fillDwell };
}
const flick = (l: number[], i: number) => (l.includes(i) ? l.filter((x) => x !== i) : [...l, i].sort((a, b) => a - b));
/** 蓋與拆設施、改停車時間。額度夠不夠由 build 檢查 */
export const worksOf = (line: Line, edit: Edit, build: (fn: (h: Hardware) => Hardware) => void) => ({
  /** 拆掉待避線時，多月台一起拆 */ passing: (i: number) => build((h) => ({ ...h, passing: flick(h.passing, i), platform: h.platform.filter((x) => x !== i) })),
  platform: (i: number) => build((h) => (h.passing.includes(i) || slowOnly(line, i) ? { ...h, platform: flick(h.platform, i) } : h)),
  quad: (i: number) => build((h) => ({ ...h, quad: flick(h.quad, i) })),
  long: () => build((h) => ({ ...h, long: !h.long })),
  signal: () => build((h) => { const { signal, ...rest } = h; return signal ? rest : { ...h, signal: true }; }),
  points: (i: number, v: Points | null) => build((h) => { const points = { ...h.points }; if (v) points[i] = v; else delete points[i]; return { ...h, points }; }),
  /** sec 是 null 時改回自動 */ dwell: (id: string, at: number[], sec: number | null) => edit((p) => ({ ...p, services: p.services.map((s) => { if (s.id !== id) return s; const dwell = { ...s.dwell }; for (const i of at) if (sec === null) delete dwell[i]; else dwell[i] = sec; return { ...s, dwell }; }) })),
});
/** 共用軌道的線：正在看開往哪一站的那一條，null 是全部一起看。只影響畫面，不影響班表 */
export function useGaze({ line, routes }: { line: Line; routes?: LineDef['routes'] }, plan: Plan, off: boolean, onSelect: (id: string) => void, hide: () => void) {
  const [gaze, setGaze] = useState<number | null>(null), route = off ? undefined : routes?.find((r) => r.end === gaze);
  const watch = (end: number | null) => { play('tap'); hide(); setGaze(end); const own = end !== null && plan.services.find((s) => onRoute(line, s, end)); if (own) onSelect(own.id); };
  return { gaze, route, watch };
}

// ---- 頁首 ----
export function Logo({ route }: { route?: { color: string; ink: string; code: string } }) {
  const { line } = useLine(), theme = useTheme();
  return <span className="logo" aria-hidden="true" style={route && { background: route.color, color: route.ink }}>{route ? route.code : theme.unnumbered ? <TrainMark /> : line.code}</span>;
}
type View<T> = readonly [id: T, name: string, en: string, icon: ReactNode];
/** 疏運進行中看月台還是軌道 */
export const SCENES: readonly View<'platform' | 'track'>[] = [['platform', '月台', 'Platform', <PlatformIcon />], ['track', '軌道', 'Tracks', <HardIcon />]];
/** 疏運時的切換列 */
export function Views<T extends string>({ label = '檢視模式', tag, items, now, onPick }: { label?: string; tag: string; items: readonly View<T>[]; now: T; onPick: (id: T) => void }) {
  return <div className="sign" role="group" aria-label={label}><span className="tag">{tag}</span>
    {items.map(([id, text, en, icon]) => <button key={id} aria-label={text} aria-pressed={now === id} onClick={() => onPick(id)}>{icon}<span>{text}<small>{en}</small></span><ArrowIcon /></button>)}</div>;
}
/** 復原上一步。手機的頂列放不下，改放在下方面板裡 */
export const UndoButton = ({ steps, onUndo }: { /** 還能退幾步 */ steps: number; onUndo: () => void }) => <button className="ico" aria-label="復原上一步" title={steps ? `復原上一步（Ctrl+Z），還能退 ${steps} 步` : '還沒有可以復原的步驟'} disabled={!steps} onClick={onUndo}><i className="undo">{PICT.undo}</i></button>;
export const DiagramButton = ({ on, onToggle }: { on: boolean; onToggle: () => void }) => <button className="ico wide named" data-hint="diagram" aria-label="運行圖" title="運行圖" aria-pressed={on} onClick={onToggle}><DiagramIcon /><span>運行圖</span></button>;
export const MenuButton = ({ on, onOpen }: { on: boolean; onOpen: (el: Element) => void }) => <button className="ico" data-pop aria-label="選單" title="選單" aria-expanded={on} onClick={(e) => onOpen(e.currentTarget)}><MenuIcon /></button>;
/** 時鐘與選單。疏運時不能調時刻 */
export const HeadTools = ({ ev, acts, now, open }: { ev: Surge | null; acts: SurgeActs; /** 打開的是哪一張字卡 */ now?: string; open: (p: { kind: 'clock' | 'menu' }, el: Element) => void }) => <>
  {ev ? <>{ev.phase === 'run' && <><RateButton onSteady={acts.steady} /><PlayButton urge /></>}<span className="ico wide"><ClockIcon /><Clock /></span></> : <><PlayButton />
    <button className="ico wide" data-pop aria-label="調整時刻" title="調整時刻" aria-expanded={now === 'clock'} onClick={(e) => open({ kind: 'clock' }, e.currentTarget)}><ClockIcon /><Clock /></button></>}
  <MenuButton on={now === 'menu'} onOpen={(el) => open({ kind: 'menu' }, el)} /></>;

// ---- 主畫面 ----
/** 疏運的月台或軌道 */
export function SurgeScene({ ev, scene, dir, width, tall, onPick }: { ev: Surge; scene: 'platform' | 'track' | null; dir: Dir; width: number; tall: number; onPick: (p: Pick, el: Element, rect?: DOMRect) => void }) {
  const { line } = useLine(), theme = useTheme();
  return scene === 'platform' ? <PlatformView ev={ev} width={width} room={tall - 290} /> : <LineView {...{ line, theme, dir, width, onPick }} room={tall - 300} mode="hard" plan={ev.base.plan} flow={null} showCrowd={false} shown={null} surge={ev.base.event} tools={NONE} strip="crowd" onStrip={noop} onFillDwell={noop} onToggleStop={noop} />;
}
/** 運行圖上方：這個方向撞線幾處，是哪幾種 */
export function Clashes({ shown, here, both, joins, problems = [], onFlip, children }: { /** 單線：兩個方向畫在同一張圖上，合起來算 */ both?: boolean; shown: { plan: Plan; result: Result }; here: number; joins?: boolean; problems?: ReturnType<typeof conflictSummary>; /** 看反方向 */ onFlip?: () => void; children?: ReactNode }) {
  const all = shown.result.conflicts.length, n = both ? all : here, way = both ? '' : '這個方向';
  return <div className="panel problems"><b>{n ? `${way}有 ${n} 處撞線` : all ? '這個方向沒有撞線' : '班表可以成立'}</b><LineKey plan={shown.plan} joins={joins} />
    {problems.slice(0, 3).map((p, k) => <span key={k}>{p.text}{p.count > 1 && `（${p.count} 次）`}</span>)}
    {onFlip && all > n && <button className="txt" onClick={onFlip}>反方向還有 {all - here} 處</button>}{children}</div>;
}

// ---- 頁尾 ----
const Arrow = ({ right }: { right?: boolean }) => <svg className={right ? 'right' : ''} viewBox="0 0 40 40" aria-hidden="true"><path d="M37 20H6M20 5L5 20l15 15" /></svg>;
export const Leave = ({ to, onLeave }: { to: string; onLeave: () => void }) => <button className="bound" title={`離開，回${to}`} aria-label={`離開，回${to}`} onClick={onLeave}><Arrow /><span>離開<small>Exit</small></span></button>;
/** 看哪個方向 */
export function Bound({ dir, onFlip }: { dir: Dir; onFlip: () => void }) {
  const { line, ways } = useLine(), theme = useTheme(), /** 環沒有終點，寫內圈還是外圈 */ wayOf = (d: Dir) => (line.ring ? { name: ways[d > 0 ? 0 : 1], en: d > 0 ? 'Inner Loop' : 'Outer Loop' } : boundOf(line, d)), to = wayOf(dir), go = line.ring ? '看' : '往';
  return <button className="bound" data-hint="direction" title="切換方向" aria-label={`${go}${to.name}，按一下切換成${go}${wayOf(-dir as Dir).name}`} onClick={onFlip}><Arrow right={dir > 0} /><b>{theme.unnumbered ? <TrainMark /> : line.code}</b><span>{to.name}<small>{to.en}</small></span></button>;
}

// ---- 字卡 ----
/** 區間設備、停車時間、列車與區間的字卡，以及剛蓋好的設施有什麼效果 */
export function Details({ pop, plan, partPlan, part, shown, now, dir, tools, left, works, built, busy, period, fixed }: { pop: Pick; plan: Plan; /** 正在看的時段 */ partPlan: Plan; part: Evaluated | null; /** 正在看的那個小時 */ shown: Evaluated | null; now: Line; dir: Dir; tools: Set<Tool>; left: number; works: ReturnType<typeof worksOf>; built: { at: string; from: Result } | null; busy: boolean; period: PeriodId; /** 停車時間不能改的車種 */ fixed?: string }) {
  const { line } = useLine(), s = pop.kind === 'dwell' ? partPlan.services[pop.service] : undefined, r = shown?.result, side = r && (dir === now.peakDir ? r.up : r.down);
  return <>
    {pop.kind === 'gear' && <SectionGear {...{ line, plan, tools, left }} i={pop.i} onSet={(v) => works.points(pop.i, v)} onQuad={() => works.quad(pop.i)} />}
    {pop.kind === 'dwell' && s && <DwellInfo i={pop.i} fixed={s.id === fixed} service={s} shown={part} onSet={(at, v) => works.dwell(s.id, at, v)} onAuto={() => works.dwell(s.id, [pop.i], null)} />}
    {pop.kind === 'train' && <TrainInfo car={pop.car} />}
    {built && 'i' in pop && built.at === `${pop.kind}${pop.i}` && <Effect from={built.from} to={busy ? null : part?.result ?? null} period={period} />}
    {pop.kind === 'section' && <SectionInfo i={pop.i} dir={dir} od={now.od!} service={shown?.plan.services[pop.service]?.name ?? ''} crowd={side?.crowd[pop.service]?.[pop.i] ?? null} />}
  </>;
}

// ---- 選單項目 ----
export function useSoundItem(): BoardItem {
  const [quiet, setQuiet] = useState(isMuted);
  return { icon: quiet ? PICT.mute : PICT.sound, name: `音效：${quiet ? '關' : '開'}`, en: quiet ? 'Sound Off' : 'Sound On', pressed: !quiet, act: () => { setMuted(!quiet); setQuiet(!quiet); } };
}
/** 站內聲音的開關 */
export function useAmbient(): [boolean, BoardItem] {
  const [ambient, setAmbient] = useState(() => readPref(AMBIENT, true));
  return [ambient, { icon: PICT.bell, name: `站內聲音：${ambient ? '開' : '關'}`, en: 'Station Sounds', pressed: ambient, act: () => { setAmbient(!ambient); savePref(AMBIENT, !ambient); } }];
}
/** 聽 i 這一站：列車進站；ambient 時再加上月台的人聲與關門聲 */
export function useStation(on: boolean, ambient: boolean, dir: Dir, i: number | null) {
  const moving = usePlaying();
  useEffect(() => {
    if (!on || !moving || i === null) return;
    live.onArrive = (d, k) => { if (d === dir && k === i && !rushing()) arrive(ambient); };
    const id = ambient ? setInterval(() => crowd(0.18 + 0.32 * Math.min(1, live.waiting(dir, i) / FILL)), 400) : 0;
    return () => { live.onArrive = null; if (id) { clearInterval(id); crowd(0); } };
  }, [on, ambient, moving, dir, i]);
}
/** 各站人數的開關 */
export function useFolk(): [boolean, BoardItem] {
  const [folk, setFolk] = useState(() => readPref(FOLK, false));
  return [folk, { icon: PICT.folk, name: `各站人數：${folk ? '顯示' : '隱藏'}`, en: 'Station Counts', pressed: folk, act: () => { setFolk(!folk); savePref(FOLK, !folk); } }];
}
/** 匯出與匯入進度。keep：匯出前先存好目前的進度；say：匯入失敗的原因 */
export const saveItems = ({ keep, say, hide, before, off = false }: { keep: () => void; say: (why: string) => void; hide: () => void; /** 確定要換成檔案裡的進度 */ before: () => void; off?: boolean }): BoardItem[] => [
  { icon: PICT.save, name: `匯出${SYSTEMS[cityNow().city].short}進度`, en: 'Export', /* 暫時解鎖的不是真的進度 */ disabled: isTrying(), act: () => { keep(); download(cityNow()); hide(); } },
  { icon: PICT.open, name: '匯入進度', en: 'Import', disabled: off, act: () => importSave((why) => { say(why); hide(); }, before) },
];
