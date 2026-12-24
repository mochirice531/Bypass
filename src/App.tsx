import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Dir, Hardware, Plan, Points, Result, Service } from './core/types.ts';
import { HOUR, PARAMS } from './core/params.ts';
import type { Site } from './core/evaluate.ts';
import { crowdOf, differs, eventPeriod, eventPlan, planAt, slotOf } from './core/day.ts';
import { sectionFlow } from './core/demand.ts';
import { stopsOf, toggleStop } from './core/edit.ts';
import { turnSpots } from './core/hardware.ts';
import { extrasMet, judge, judgeDay, packed, shortDwells, type Verdict } from './core/goals.ts';
import { CROWD, leftBehind, makeFlow, type Car, type Flow } from './core/live.ts';
import { newTools, toolsAt, UNLOCKS, type Tool } from './core/unlock.ts';
import { earned, FUND, money, mostTrust, spentOn, STAR_PAY } from './core/trust.ts';
import { meetings } from './core/schedule.ts';
import { course, DWELL_RANGE, evening, level, levelOf, MAX_SERVICES, TEMPLATES } from './data/level.ts';
import { HOURS, line, lineAt, lineOf, periodAt, periodOf, PERIODS, SOURCE, type PeriodId } from './data/day.ts';
import { taipeiMetro as theme } from './theme.ts';
import { conflictSummary, Diagram, joinsOf, LineKey } from './ui/Diagram.tsx';
import { conflictNote } from './core/notes.ts';
import { ArrowIcon, Check, ClockIcon, Coin, DiagramIcon, HardIcon, MenuIcon, Money, PauseIcon, PlatformIcon, PlayIcon, RouteIcon, Say, Stars, starText, SystemIcon } from './ui/icons.tsx';
import { Board, PICT } from './ui/Board.tsx';
import { Spotlight } from './ui/Spotlight.tsx';
import { HINTS, replayable, type Hint, type Now } from './data/hints.ts';
import { download, load, pickFile, store, type Save } from './ui/save.ts';
import { ALL_EVENTS, EMERGENCY, EVENTS, type SurgeEvent } from './data/events.ts';
import { most, people, places, prepare, simulate, timed } from './core/surge.ts';
import { advice as surgeAdvice, eventClock, Feed, near, RunText, SurgeCard, SurgePanel, SurgeStats, type Record1 } from './ui/Surge.tsx';
import { PlatformView } from './ui/Platform.tsx';
import { StationCard } from './ui/StationCard.tsx';
import { useSurge, type Kept, type Surge, type SurgeActs } from './ui/useSurge.ts';
import { calm, changeFlow, finishRush, hourNow, live, restartFlow, rushing, setDay, setHour, setPlaying, setRate, setTime, setWalking, useClock, useHour, usePlaying, useRate, useSkim, useTime } from './ui/clock.ts';
import { DayStrip, type Crowd } from './ui/DayStrip.tsx';
import { crowd, isMuted, play, setMuted } from './ui/sound.ts';
import { LineView, type Mode, type Pick, type Strip } from './ui/LineView.tsx';
import { Funds, LongTrains, SectionGear, StationGear } from './ui/Hardware.tsx';
import { PeriodPanel, ServicePanel } from './ui/Services.tsx';
import { withService } from './core/services.ts';
import { useAdvice, useDay, useEvaluation, useReference, type Evaluated } from './ui/useEvaluation.ts';

const MODES: { id: Mode; name: string; en: string; icon: ReactNode }[] = [
  { id: 'route', name: '路線', en: 'Route', icon: <RouteIcon /> }, { id: 'system', name: '運行系統', en: 'Services', icon: <SystemIcon /> }, { id: 'hard', name: '硬體', en: 'Tracks', icon: <HardIcon /> },
];
const fmt = (v: number) => Math.round(v).toLocaleString('en-US');
const name = (i: number) => line.stations[i].name;
const query = new URLSearchParams(location.search), view = query.get('view');
type Pop = (Pick | { kind: 'clock' } | { kind: 'menu' } | { kind: 'goals' } | { kind: 'guide' } | { kind: 'surge'; id: string }) & { rect: DOMRect };
/** 達成目標時的比較，數字取自達成前後兩版班表 */
/** 動工前的結果，用來和動工後比較；at 是哪一站、哪一段或全線 */
interface Built { at: string; from: Result }
interface Win { from: number; to: number; gains: string[]; /** 增加多少額度 */ pay: number; extra: string[]; duo: boolean }
const MORNING = level.goals.length, ALL = course.goals.length;
const goalName = (k: number) => { const g = course.goals[k]; return k >= MORNING ? `傍晚 ${g.peak}%` : g.reserve ? `預備車 ${g.reserve} 組` : g.far ? `${g.far} 分` : `${g.peak}%`; };
const goalText = (k: number) => { const g = course.goals[k]; return `${g.peak}% 以下${g.far ? `，${g.far} 分內` : ''}${g.reserve ? `，留 ${g.reserve} 組預備車` : ''}`; };
/** 某個時段的判定；同一份結果只算一次 */
const verdicts = new WeakMap<Evaluated, Verdict>();
const verdictOf = (id: PeriodId, e: Evaluated | null) => { if (!e) return null; let v = verdicts.get(e); if (!v) verdicts.set(e, v = judge(lineOf(id), levelOf(id), e.plan, e.result)); return v; };
/** 路線上實際行駛的一版：每個小時一份 */
interface Good { e: Evaluated; flow: Flow | null }

/** 上次離開時的進度。網址帶 fresh 時不讀也不存，供測試使用 */
const saving = !query.has('fresh'), saved = saving ? load() : null;

export function App() {
  const [history, setHistory] = useState<Plan[]>([saved?.plan ?? level.start]);
  const plan = history.at(-1)!;
  const [mode, setMode] = useState<Mode>(MODES.some((m) => m.id === view) ? (view as Mode) : 'route');
  const [diagram, setDiagram] = useState(view === 'diagram');
  const [dir, setDir] = useState<Dir>(line.peakDir);
  const [showCrowd, setShowCrowd] = useState(true);
  const [strip, setStrip] = useState<Strip>('crowd');
  const [selected, setSelected] = useState('full');
  const [pop, setPop] = useState<Pop | null>(null);
  const [width, setWidth] = useState(1200), [tall, setTall] = useState(500), [built, setBuilt] = useState<Built | null>(null), [folk, setFolk] = useState(() => readPref(FOLK, false));
  const main = useRef<HTMLElement>(null), opener = useRef<HTMLElement | SVGElement | null>(null);
  const hour = useHour(), period = periodAt(hour), cur = lineAt(hour), day = useDay(plan, hour), error = day.error;
  /** 四個時段目前的結果；fresh 是這一版已經算好的，沒有就是 null */
  const amNew = day.fresh('am'), pmNew = day.fresh('pm'), am = day.view('am'), pm = day.view('pm');
  /** part 是正在看的時段，編排與檢查都看它；shown 是正在看的那個小時 */
  const part = day.view(period.id), shown = day.view(slotOf(hour)) ?? part, partPlan = part?.src ?? planAt(plan, period.id);
  const pending = !amNew || !day.fresh(period.id) || !day.fresh(slotOf(hour));
  const [best, setBest] = useState(saved?.best ?? 0), [all, setAll] = useState(saved?.all || query.get('tools') === 'all'), [lean, setLean] = useState<number | null>(saved?.lean ?? null);
  const [extra, setExtra] = useState<string[]>(saved?.extra ?? []), [duo, setDuo] = useState(saved?.duo ?? false), [fewest, setFewest] = useState<number | null>(saved?.fewest ?? null);
  const [win, setWin] = useState<Win | null>(null), [wave, setWave] = useState(false), [timing, setTiming] = useState<string | null>(null), [quiet, setQuiet] = useState(isMuted());
  const [hint, setHint] = useState<Hint | null>(null), [told, setTold] = useState(new Set(saved?.told)), [guided, setGuided] = useState(saved?.guide ?? true), [note, setNote] = useState(saved?.moved ? '客流改成真實的一整天，目標也重新訂過。原本的班表與設施都帶過來了，疏運要重新挑戰。' : '');
  const base = useRef<Shot | null>(null), [held, setHeld] = useState<Evaluated | null>(null), running = useRef(false), good = useRef(new Map<number, Good>()), wish = useRef<PeriodId | null>(null);
  /** 沉浸畫面與站內音效：只是畫面偏好 */
  const [airy, setAiry] = useState(() => readPref(AIRY, true)), [ambient, setAmbient] = useState(() => readPref(AMBIENT, false)), [idle, setIdle] = useState(false), /** 慶祝時切到路線檢視，結束後回到原本的畫面 */ back = useRef<{ mode: Mode; diagram: boolean } | null>(null);
  const [records, setRecords] = useState<Record<string, Record1>>(saved?.records ?? {}), [fresh, setFresh] = useState<{ tools: typeof UNLOCKS; points: number; /** 緊急事件剛出現 */ alarm: boolean } | null>(null);
  /** 每件疏運各自的臨時班表與派車安排，離開後仍記得。平常班表不受影響 */
  const [temps, setTemps] = useState<Record<string, Service[]>>(saved?.temps ?? {}), kept = useRef<Record<string, Kept>>({}), [desk, setDesk] = useState<'track' | 'table'>('track'), /** 進行中看月台還是軌道 */ [look, setLook] = useState<'platform' | 'track'>('platform');
  const { ev, start: enterSurge, stop: leaveSurge, rebase, acts } = useSurge((e, grade, used) => {
    const old = records[e.id], next = !old || grade > old.grade || (grade === old.grade && used < old.used) ? { ...records, [e.id]: { grade, used } } : records, count = (l: typeof records) => Object.keys(l).length;
    setRecords(next);
    setFresh({ tools: all ? [] : newTools({ best, surges: surges }, { best, surges: count(next) }), points: all ? 0 : points(best, next, extra) - points(best, records, extra), alarm: surges < EMERGENCY.after && count(next) >= EMERGENCY.after });
  });
  const surges = Object.keys(records).length, surged = surges > 0, /** 慶祝之前先不透露新工具 */ known = wave && win ? win.from : best, tools = useMemo(() => toolsAt(known, all, surges), [known, all, surges]);
  /** 建設額度：全部開放時給滿 */
  const trust = all ? mostTrust(course, ALL_EVENTS.length) : points(best, records, extra), spent = spentOn(line, level.start.hardware, plan.hardware), left = trust - spent;
  /** 第一件完成後，開放其他形狀的疏運 */
  const events = useMemo(() => (tools.has('surge') ? [...EVENTS.filter((_, k) => k === 0 || surged || all), ...(surges >= EMERGENCY.after || all ? [EMERGENCY] : [])] : []), [tools, surged, surges, all]);

  /** replace：併入上一步，拖動排序時只留一筆復原紀錄 */
  const edit = useCallback((fn: (p: Plan) => Plan, replace = false) => setHistory((h) => { const next = fn(h.at(-1)!); return next === h.at(-1) ? h : [...(replace && h.length > 1 ? h.slice(0, -1) : h.slice(-60)), next]; }), []);
  const inEvent = useRef(false);
  inEvent.current = !!ev;
  const undo = useCallback(() => { if (!inEvent.current) setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h)); }, []);
  /** 畫面上的車種依時段而不同，所以用代號找，不用順序 */
  const tapStop = useCallback((k: number, i: number) => {
    const { id } = partPlan.services[k];
    setSelected(id);
    play('tap');
    edit((p) => { const old = p.services.find((s) => s.id === id)!, next = toggleStop(old, i); return next === old ? p : { ...p, services: p.services.map((s) => (s === old ? next : s)) }; });
  }, [partPlan, edit]);
  const setDwell = (id: string, at: number[], sec: number) => edit((p) => ({ ...p, services: p.services.map((s) => (s.id !== id ? s : { ...s, dwell: { ...s.dwell, ...Object.fromEntries(at.map((i) => [i, sec])) } })) }));
  const addService = (type: keyof typeof TEMPLATES) => { const { id } = withService(plan, type); edit((p) => withService(p, type).plan); setSelected(id); };
  /** 手動停太短的站改回自動，由系統設為足夠的秒數 */
  const fillDwell = useCallback(() => {
    if (!part) return;
    const bad = shortDwells(part.plan, part.result).map((x) => `${part.plan.services[x.service].id}:${x.station}`);
    edit((p) => ({ ...p, services: p.services.map((s) => ({ ...s, dwell: Object.fromEntries(Object.entries(s.dwell ?? {}).filter(([i]) => !bad.includes(`${s.id}:${i}`))) })) }));
  }, [part, edit]);
  const autoDwell = (id: string, i: number) => edit((p) => ({ ...p, services: p.services.map((s) => { if (s.id !== id) return s; const dwell = { ...s.dwell }; delete dwell[i]; return { ...s, dwell }; }) }));
  /** 額度不夠時不動工 */
  const build = (fn: (h: Hardware) => Hardware) => { play('tap'); if (part && !pending) setBuilt({ at: pop && 'i' in pop ? `${pop.kind}${pop.i}` : 'line', from: part.result }); edit((p) => { const hardware = fn(p.hardware), cost = spentOn(line, level.start.hardware, hardware); return hardware === p.hardware || (cost > trust && cost > spentOn(line, level.start.hardware, p.hardware)) ? p : { ...p, hardware }; }); };
  const flick = (l: number[], i: number) => (l.includes(i) ? l.filter((x) => x !== i) : [...l, i].sort((a, b) => a - b));
  /** 拆掉待避線時，多月台一起拆 */
  const togglePassing = (i: number) => build((h) => ({ ...h, passing: flick(h.passing, i), platform: h.platform.filter((x) => x !== i) }));
  const togglePlatform = (i: number) => build((h) => (h.passing.includes(i) ? { ...h, platform: flick(h.platform, i) } : h));
  const toggleQuad = (i: number) => build((h) => ({ ...h, quad: flick(h.quad, i) }));
  const toggleLong = () => build((h) => ({ ...h, long: !h.long }));
  const setPoints = (i: number, v: Points | null) => build((h) => { const points = { ...h.points }; if (v) points[i] = v; else delete points[i]; return { ...h, points }; });
  useLayoutEffect(() => {
    const el = main.current!;
    const fit = () => {
      setWidth(el.clientWidth - 1); // 少 1px，避免縮放時的小數造成橫向捲軸
      // 不直接用 main 的高度：狀態列變高時，路線圖才不會跟著縮放
      const h = (q: string) => document.querySelector<HTMLElement>(q)?.offsetHeight ?? 0;
      setTall(innerHeight - h('header') - h('footer') - h('.day') - 62);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el); addEventListener('resize', fit);
    return () => { ro.disconnect(); removeEventListener('resize', fit); };
  }, []);
  const closePop = useCallback(() => { setPop(null); opener.current?.focus?.(); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePop();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    };
    const down = (e: PointerEvent) => { if (!(e.target as Element).closest('.pop,[data-pop]')) setPop(null); };
    addEventListener('keydown', key); addEventListener('pointerdown', down);
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', down); };
  }, [undo, closePop]);

  const open = useCallback((p: Pick | { kind: 'clock' | 'menu' | 'goals' | 'guide' } | { kind: 'surge'; id: string }, el: Element, rect?: DOMRect) => {
    opener.current = el as HTMLElement; setBuilt(null);
    setPop((old) => (old && old.kind === p.kind && !('i' in p) && !('id' in p) ? null : ({ ...p, rect: rect ?? el.getBoundingClientRect() } as Pop)));
  }, []);
  const go = (m: Mode) => { back.current = null; setMode(m); setDiagram(false); setPop(null); };
  /** 編排班表時停在時段的代表小時；進來時先看要處理的時段 */
  const editing = mode !== 'route' || diagram;
  useLayoutEffect(() => {
    if (!editing || inEvent.current) return;
    const here = periodAt(hourNow()).id, id = wish.current === here ? here : best < MORNING ? 'am' : best < ALL ? 'pm' : here;
    wish.current = null;
    setHour(periodOf(id).hour);
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 換到別的小時或時段 */
  const visit = useCallback((h: number) => { wish.current = periodAt(h).id; setHour(h); setPop(null); }, []);
  const tuneAt = (id: PeriodId) => { visit(periodOf(id).hour); go('system'); };
  // 傍晚的人潮反過來，方向跟著換
  const turned = useRef(period.id);
  useEffect(() => { if (turned.current !== period.id) { turned.current = period.id; setDir(period.dir); } }, [period]);

  const learn = (id: string) => setTold((l) => (l.has(id) ? l : new Set([...l, id])));
  const flip = () => { learn('direction'); play('tap'); setDir(-dir as Dir); };

  const amV = verdictOf('am', am), pmV = verdictOf('pm', pm), partV = verdictOf(period.id, part);
  /** 整天的判定：早尖峰五級都成立，才接著看晚尖峰 */
  const verdict = useMemo(() => (amV ? judgeDay(amV, pmV, level) : null), [amV, pmV]);
  const blocked = Object.fromEntries(PERIODS.map((p) => [p.id, !!verdictOf(p.id, day.view(p.id))?.blocked])) as Record<PeriodId, boolean>;
  /** 要先處理哪個時段：早尖峰最優先；晚尖峰有要求以後才提醒其他時段 */
  const trouble: PeriodId | null = blocked.am ? 'am' : known < MORNING && !all ? null : (['pm', 'noon', 'night'] as const).find((id) => blocked[id]) ?? null;
  const advice = useAdvice(part, period.id, partV?.blocked === 'conflict' && trouble === period.id && tools.has('express'), left);
  /** 待避線的候選站：買得起時才標在路線圖上，讓玩家比較後自己選 */
  const sites = useMemo(() => (!pending && advice && !(advice.left === 0 && advice.cost > left) ? advice.sites.filter((s) => s.cost <= left) : []), [pending, advice, left]);

  const flowOf = useCallback((h: number) => { const g = good.current.get(h); return g ? (g.flow ??= makeFlow(lineAt(h), g.e.plan, g.e.result)) : null; }, []);
  useLayoutEffect(() => setDay(flowOf, (h) => { const g = good.current.get(h); return !!g && crowdOf(g.e.result) >= BUSY; }), [flowOf]);
  /** 算好幾格就更新一次；每一格都只在內容改變時才換 */
  const ready0 = HOURS.map((h) => day.fresh(slotOf(h)));
  /** 新班表算好後：能成立的才上路，並在第一次達成目標時慶祝 */
  useLayoutEffect(() => {
    const v = verdictOf('am', amNew);
    if (!amNew || !v || v.blocked || (v.achieved >= MORNING && !pmNew)) return; // 早尖峰還不能開時，整天都照上一版
    const now = judgeDay(v, verdictOf('pm', pmNew), level), r = amNew.result, fleet = r.fleet, cost = spentOn(line, level.start.hardware, plan.hardware), old = flowOf(PERIODS[0].hour), pick = (h: number) => good.current.get(h)?.e ?? null;
    const put = () => HOURS.forEach((h, k) => { const e = ready0[k], g = good.current.get(h); if (e && g?.e.result !== e.result && (!g || !verdictOf(periodAt(h).id, day.fresh(periodAt(h).id))?.blocked)) good.current.set(h, { e, flow: null }); });
    const shot = () => snapshot(amNew.plan, r, makeFlow(line, amNew.plan, r));
    if (!running.current) {
      put();
      const flow = flowOf(hour), el = main.current!;
      if (!flow) return;
      running.current = true; base.current = shot(); restartFlow(flow); setPlaying(!calm);
      el.scrollLeft = (((r.peak?.section ?? 0) + 1) / line.stations.length) * el.scrollWidth - el.clientWidth / 2;
      if (now.achieved > best) setBest(now.achieved);
      return;
    }
    const top = Math.max(best, now.achieved), met = top >= ALL ? extrasMet(level, v, r) : [];
    if (v.achieved >= 2) setLean((x) => Math.min(x ?? 99, fleet));
    if (now.achieved >= ALL) setFewest((x) => Math.min(x ?? 99, cost));
    const add = best >= ALL ? met.filter((x) => !extra.includes(x)) : [], both = !duo && best >= ALL && met.length > 1;
    if (now.achieved <= best && !add.length && !both) { put(); const flow = flowOf(hourNow()); if (flow && flow !== live.flow) changeFlow(flow, 0, 2600); return; }
    // 在達成目標的那個時段慶祝：先回到舊班表的那一小時，再換上新班表
    const at = periodOf(best >= MORNING && best < ALL ? 'pm' : 'am').hour, before = pick(at), mine = shot();
    if (old) setHour(at);
    put();
    const flow = flowOf(at) ?? flowOf(PERIODS[0].hour)!;
    setWin({ from: best, to: top, gains: [...compare(base.current!, mine, Math.min(best, MORNING), Math.min(top, MORNING)), ...evenings(plan, pmNew, best, top)], pay: all ? 0 : points(top, records, [...extra, ...add]) - points(best, records, extra), extra: add, duo: both });
    setExtra((l) => [...l, ...add]); if (both) setDuo(true);
    base.current = mine;
    setBest(top);
    if (airy && (mode !== 'route' || diagram)) { back.current = { mode, diagram }; setMode('route'); setDiagram(false); setPop(null); main.current!.scrollTop = 0; }
    if (calm) { play('goal'); changeFlow(flow, 0, 0); return; }
    setWave(true); setHeld(before);
    changeFlow(flow, 500, 3400);
    setTimeout(() => play('clear'), 500);
    // best 只在這裡更新，不需要因它改變而重跑
  }, ready0); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!wave) return;
    const skip = () => { finishRush(); setWave(false); setHeld(null); play('goal'); }, id = setTimeout(skip, 3900);
    addEventListener('pointerdown', skip); addEventListener('keydown', skip);
    return () => { clearTimeout(id); removeEventListener('pointerdown', skip); removeEventListener('keydown', skip); };
  }, [wave]);
  useEffect(() => {
    const at = shown?.result.peak;
    live.onArrive = (d, i) => { if (!inEvent.current && at && d === cur.peakDir && i === (cur.peakDir > 0 ? at.section : at.section + 1) && !rushing()) play('train'); };
    return () => { live.onArrive = null; };
  }, [shown]);

  // ---- 沉浸的路線檢視：達成第一個目標後才開始，開場仍要看得到目標與下一步 ----
  const still = airy && mode === 'route' && !diagram && !ev && known >= 1, moving = usePlaying();
  const resume = () => { const b = back.current; back.current = null; if (b) { setMode(b.mode); setDiagram(b.diagram); } };
  const restful = still && moving && !pop && !hint && !win && !wave && !note && !trouble;
  // 達成第一級後，路線檢視從早走到晚；開著字卡或慶祝時停在這個小時
  const walk = mode === 'route' && !diagram && !ev && known >= 1 && !pop && !hint && !win && !wave;
  useEffect(() => setWalking(walk), [walk]);
  useEffect(() => {
    setIdle(false);
    if (!restful) return;
    let id = 0;
    const wake = () => { setIdle(false); clearTimeout(id); id = window.setTimeout(() => { if (!document.querySelector('header :focus-visible,footer :focus-visible,.status :focus-visible')) setIdle(true); }, IDLE); };
    wake();
    const on = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    on.forEach((k) => addEventListener(k, wake, { passive: true }));
    return () => { clearTimeout(id); on.forEach((k) => removeEventListener(k, wake)); };
  }, [restful]);
  /** 站內的聲音：字卡開著時聽那一站，否則聽最擠的站 */
  const ear = pop?.kind === 'station' ? pop.i : shown?.result.peak ? shown.result.peak.section + (cur.peakDir > 0 ? 0 : 1) : 0;
  useEffect(() => {
    if (!ambient || !still || !moving) return;
    const old = live.onArrive;
    let door = 0;
    live.onArrive = (d, i) => { if (d !== dir || i !== ear || rushing()) return; play('train'); clearTimeout(door); door = window.setTimeout(() => play('doors'), 350); };
    const id = setInterval(() => crowd(0.25 + 0.4 * Math.min(1, live.waiting(dir, ear) / 900)), 400);
    return () => { live.onArrive = old; clearTimeout(door); clearInterval(id); crowd(0); };
  }, [ambient, still, moving, dir, ear, shown]);

  // ---- 疏運 ----
  const target = pop?.kind === 'surge' ? ALL_EVENTS.find((e) => e.id === pop.id)! : null;
  // 散場時刻會依平常班表微調，所以重算時要從原本的事件開始
  const job = (ev ? ALL_EVENTS.find((e) => e.id === ev.base.event.id)! : target), own = job && !job.block ? temps[job.id] : undefined, jobAt: PeriodId = job ? eventPeriod(job) : 'am';
  /** 快車每站都停會撞線的那份平常班表：疏運時就照平常的停靠站，平常開得了的班表一定進得了疏運 */
  const [strict, setStrict] = useState<Plan | null>(null), asIs = strict === plan;
  /** 這件疏運當時的班表；快車預設每站都停，預備車才排得進去 */
  const usual = useMemo(() => (job ? (asIs ? planAt(plan, eventPeriod(job)) : eventPlan(plan, job)) : null), [job, plan, asIs]);
  /** 臨時班表用目前的硬體。平常班表已經刪掉的車種跟著拿掉；起訖站改過的，以平常班表為準 */
  const temp = useMemo((): Plan | null => own ? { hardware: plan.hardware, services: own.flatMap((s) => { const v = usual!.services.find((x) => x.id === s.id); return !v ? [] : v.from === s.from && v.to === s.to ? { ...s, name: v.name, color: v.color } : v; }) } : null, [own, plan, usual]);
  const normal = useEvaluation(usual, jobAt), trial = useEvaluation(temp, jobAt), kept0 = asIs && job ? day.fresh(jobAt) : null;
  /** 沒有臨時班表時的結果；臨時班表也要靠它決定散場時刻 */
  const usual0 = kept0 ?? normal.current, waiting0 = !kept0 && normal.pending, used0 = temp ? trial.current : usual0, busy = waiting0 || (!!temp && trial.pending);
  const check = useMemo(() => (used0 && !busy ? judge(lineOf(jobAt), levelOf(jobAt), used0.plan, used0.result) : null), [used0, busy, jobAt]);
  /** 臨時班表不要求小站的旅行時間，其他規則和平常相同 */
  const halt = check?.blocked && check.blocked !== 'local' ? check.message : null;
  const clash = useMemo(() => { const v = usual0 && !waiting0 ? judge(lineOf(jobAt), levelOf(jobAt), usual0.plan, usual0.result).blocked : null; return !!v && v !== 'local'; }, [usual0, waiting0, jobAt]);
  useEffect(() => { if (job && !job.block && !waiting0 && clash && !asIs) setStrict(plan); }, [job, waiting0, clash, asIs, plan]);
  const first0 = useMemo(() => { if (!job || !usual0 || waiting0 || clash) return null; const b = prepare(lineAt(job.hour), job, usual0.plan, usual0.result, level.fleet); return { ...b, event: timed(b) }; }, [job, usual0, waiting0, clash]);
  const ready = useMemo(() => (!temp ? first0 : job && first0 && used0 && check && !halt ? prepare(lineAt(job.hour), first0.event, used0.plan, used0.result, level.fleet, { plan: usual! }) : null), [job, first0, used0, check, halt]); // eslint-disable-line react-hooks/exhaustive-deps
  const base0 = target ? ready : null;
  useEffect(() => { if (ev?.phase === 'plan' && ready && ready !== ev.base) rebase(ready); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const editTemp = useCallback((fn: (p: Plan) => Plan) => { if (job) setTemps((l) => { const old = { hardware: plan.hardware, services: temp?.services ?? usual!.services }, next = fn(old); return next === old ? l : { ...l, [job.id]: next.services }; }); }, [job, plan, temp, usual]);
  const resetTemp = () => { if (job) setTemps(({ [job.id]: _, ...l }) => l); };
  const tapTemp = (k: number, i: number) => { play('tap'); editTemp((p) => ({ ...p, services: p.services.map((s, j) => (j === k ? toggleStop(s, i) : s)) })); };
  const table = ev?.phase === 'plan' && desk === 'table', scene = ev ? (ev.phase !== 'plan' && look === 'platform' ? 'platform' : 'track') : null;
  /** 路線圖比畫面寬時，切回軌道要看得到散場的車站 */
  useLayoutEffect(() => { const el = main.current!; if (scene === 'track') el.scrollLeft = ((ev!.base.event.place + 0.5) / line.stations.length) * el.scrollWidth - el.clientWidth / 2; }, [scene]); // eslint-disable-line react-hooks/exhaustive-deps
  const enter = () => {
    if (!base0) return;
    const el = main.current!;
    setPop(null); setHint(null); setWin(null); setDiagram(false); setMode('hard'); setFresh(null); // 軌道圖能同時看到兩個方向
    setDesk('track');
    enterSurge(base0, mode, kept.current[base0.event.id]);
    el.scrollTop = 0;
  };
  const leave = () => {
    const v = leaveSurge();
    if (v) { setMode(v.mode === 'hard' ? 'route' : v.mode); if (v.helped) delete kept.current[v.base.event.id]; else kept.current[v.base.event.id] = v; }
    setFresh(null); setPop(null);
  };
  const advised = useReference(ev && ev.tries >= 2 ? ev.base : null), base1 = ev?.base;
  const hopeless = useMemo(() => !!advised && !!base1 && !!simulate(base1, advised.xs).fail, [advised, base1]);
  const grade = ev?.phase === 'done' ? (ev.helped ? Math.min(1, ev.out.grade) : ev.out.grade) : 0;

  // ---- 新手引導：同時只出現一則，已經自己做過的不再出現 ----
  const now: Now = { best, tools, mode, diagram, period: period.id, own: differs(plan, 'pm'), short: Math.max(0, ...plan.services.filter((s) => s.id.startsWith('short')).map((s) => s.departs[0].length)), spent, loops: plan.hardware.passing.length, sites: sites.length, surge: ev?.phase ?? null, desk, placed: ev?.xs.length ?? 0 };
  const showHint = (h: Hint) => { learn(h.id); if (h.mode) { setMode(h.mode); setDiagram(false); } setTimeout(() => setHint(h), 120); };
  const closed = useRef(0);
  const quietly = guided && !all && !hint && !win && !wave && !pop && !note && !pending && ev?.phase !== 'done';
  const next = HINTS.find((h) => !told.has(h.id) && h.ready(now) && !h.done?.(now));
  useEffect(() => { for (const h of HINTS) if (h.done?.(now)) learn(h.id); });
  useEffect(() => {
    if (!quietly || !next) return;
    // 一次只教一件：上一則關掉後，先留時間讓玩家自己操作
    const rest = ev ? 0 : SPACING - (Date.now() - closed.current);
    const id = setTimeout(() => showHint(next), Math.max((next.idle ?? 0.6) * 1000, rest));
    return () => clearTimeout(id);
    // 每次改班表都重新計時
  }, [quietly, next?.id, plan, ev?.xs]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 自動存檔 ----
  const progress = useMemo((): Save => ({ v: 2, plan, best, lean, fewest, extra, duo, records, temps, told: [...told], guide: guided, all }), [plan, best, lean, fewest, extra, duo, records, temps, told, guided, all]);
  const full = useRef(false);
  useEffect(() => { if (saving && !store(progress) && !full.current) { full.current = true; setNote('這個瀏覽器不能存檔，關閉後進度會消失。可以在選單匯出進度。'); } }, [progress]);

  const problems = useMemo(() => (part ? conflictSummary(line, part.plan, part.result, dir) : []), [part, dir]);
  /** 前車進站太晚的撞線：移動時刻才有用 */
  const lates = useMemo(() => (part ? part.result.conflicts.filter((c) => conflictNote(line, part.plan, part.result, c).late) : []), [part]), late = lates.filter((c) => c.dir === dir).length;
  const sent = ev ? ev.base.added + ev.xs.length : 0;
  /** 畫面上的結果：人潮散去之前，表格與頁尾先停在上一版 */
  const view1 = held ?? shown, r = view1?.result;
  const stuckText = useMemo(() => {
    if (!am || best) return '';
    const l = leftBehind(line.stations.length, makeFlow(line, am.plan, am.result), line.peakDir), i = l.indexOf(Math.max(...l));
    return l[i] < 1 ? verdict?.message ?? '' : `車廂擠到 ${Math.round(am.result.peak?.value ?? 0)}%，${name(i)}每小時約有 ${fmt(Math.round(l[i] / 100) * 100)} 人上不了車。`;
  }, [am, best, verdict]);
  const crowds = useMemo(() => HOURS.map((h): Crowd | null => { const e = day.view(slotOf(h)); if (!e) return null; const v = crowdBy(e.result), up = lineAt(h).peakDir < 0; return { in: up ? v[0] : v[1], out: up ? v[1] : v[0] }; }), ready0); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => ({ inn: cur.stations.map((s) => s.inn), out: cur.stations.map((s) => s.out) }), [cur]);
  const last = line.stations.length - 1, [a, b] = dir > 0 ? [0, last] : [last, 0]; // 指示牌固定指向路線的端點站
  const side = r && (dir === cur.peakDir ? r.up : r.down);
  const here = r ? r.conflicts.filter((c) => c.dir === dir).length : 0;
  const peakOf = (x?: Result) => { const v = x && (dir === cur.peakDir ? x.up : x.down); return v ? Math.max(0, ...v.crowd.flat().map((c) => c ?? 0)) : null; };
  const crowdNow = peakOf(r), crowdNext = held ? peakOf(shown?.result) : null;
  const hasExtra = (id: string) => extra.includes(id) && !(wave && win?.extra.includes(id)), duoNow = duo && !(wave && win?.duo);
  const gain = wave && win ? win.pay : 0;

  const restart = () => { back.current = null; setHistory([{ ...level.start }]); setDir(line.peakDir); setBest(0); setLean(null); setFewest(null); setExtra([]); setDuo(false); setHint(null); setTold(new Set()); setGuided(true); setWin(null); setWave(false); setHeld(null); setAll(false); setTiming(null); setSelected('full'); setMode('route'); setDiagram(false); setPop(null); leaveSurge(); setTemps({}); kept.current = {}; setRecords({}); setFresh(null); running.current = false; good.current.clear(); wish.current = null; setHour(PERIODS[0].hour); };
  const guide = ((): { text: string; label?: string; act?: () => void; pulse?: boolean } | null => {
    if (!am || !amV || !verdict || !part || !partV) return null;
    const has = (type: string) => plan.services.some((s) => s.id.startsWith(type)), full = plan.services.length >= MAX_SERVICES;
    const see = { label: '看運行系統', act: () => go('system') }, tune = mode === 'system' && !diagram ? {} : see;
    /** 換到要處理的時段 */
    const turn = (id: PeriodId) => ({ label: `看${periodOf(id).name}`, act: () => tuneAt(id) });
    if (trouble) {
      const name1 = trouble === 'am' ? '' : `${periodOf(trouble).name}：`, own = differs(plan, trouble);
      if (trouble !== period.id || !shown) return { text: `${periodOf(trouble).name}的班表還不能開。${verdictOf(trouble, day.view(trouble))!.message}`, ...turn(trouble), pulse: true };
      const text = `${name1}${partV.message}${running.current ? '這版還不能開，路線上仍照上一版行駛。' : '上次的班表還沒改好，修好後列車就會上路。'}`;
      if (partV.blocked === 'dwell') return { text, label: '改回自動', act: fillDwell };
      if (partV.blocked !== 'conflict') return { text, ...tune };
      if (own) return { text: `${name1}${partV.message}這個時段的班距換一個試試，或改回沿用早尖峰。`, ...tune };
      if (tools.has('times') && lates.length === part.result.conflicts.length) return { text: `${name1}前車太晚進${name(lates[0].to)}，最多差 ${Math.max(...lates.map((c) => c.short))} 秒。不必加待避線，按「時刻」把前車提早，或把後車延後。`, ...(diagram ? see : { label: '看運行圖', act: () => setDiagram(true) }) };
      if (advice === undefined) return { text: '快車追上前面的車了，正在找能讓慢車待避的站。' };
      if (advice) {
        const more = advice.stations.length - 1, again = plan.hardware.passing.length ? `也可以先拆掉${plan.hardware.passing.length > 1 ? '一處' : name(plan.hardware.passing[0])}的待避線，重新挑站，額度會空出來。` : '';
        if (!sites.length) return { text: `${name1}快車追上前面的車。要在${advice.stations.map(name).join('、')}加待避線，共要 ${money(advice.cost)}，可用的額度只有 ${money(Math.max(0, left))}。先拆掉別的設備，或讓${plan.services.find((s) => s.skip.length)?.name ?? '快車'}少開幾班。`, label: '看硬體', act: () => go('hard') };
        return {
          text: `${name1}${best === 2 ? '再一步就成功！' : ''}快車追上慢車了，要有地方讓慢車待避。${sites.length > 1 ? `黑色標記是 ${sites.length} 個候選站，點開比較再決定蓋哪一站。` : '黑色標記是候選站，點開看看。'}${advice.left ? `只加一處可能不夠，也可以調整班次再試。${again}` : more ? `一處不夠，要再蓋 ${more + 1} 處。` : ''}`,
          ...(diagram || mode !== 'hard' || main.current!.scrollWidth > main.current!.clientWidth + 4 ? { label: '看候選站', act: () => { go('hard'); const el = main.current!; el.scrollTo({ left: ((sites[Math.floor(sites.length / 2)].i + 0.5) / line.stations.length) * el.scrollWidth - el.clientWidth / 2 }); }, pulse: true } : {}),
        };
      }
      return { text: `${name1}${partV.message}減少一點班次，或換個地方待避，拆掉設施，額度就會空出來。${best ? '已達成的目標不會消失。' : ''}`, ...(tools.has('times') ? { label: '看運行圖', act: () => setDiagram(true) } : tune) };
    }
    const swap = best === 4 ? '全程車最佔車。少開一點，改由快車或區間車補上。' : plan.hardware.passing.length && best === 3 ? '也可以把待避線拆掉換站，額度會空出來。' : '';
    if (verdict.achieved < best && best < ALL) {
      const id = verdict.at, other = id !== period.id && best >= MORNING;
      return { text: `${best >= MORNING ? `${periodOf(id).name}：` : ''}${verdict.message}已達成的目標會保留。${swap}`, ...(other ? turn(id) : tune) };
    }
    if (best === 0 && !has('short') && !full) return { text: stuckText, label: '加開區間車', act: () => { play('tap'); addService('short'); go('system'); }, pulse: true };
    if (best === 1) return { text: `${verdict.message}哪一種車該多開幾班？車輛最多 ${level.fleet} 組。`, ...tune };
    if (best === 2 && !has('express') && !full) return { text: verdict.message, label: '加開快車', act: () => { play('tap'); addService('express'); }, pulse: true };
    const task = best >= ALL || !surged ? events.find((e) => !records[e.id]) : undefined;
    if (task && (best < MORNING || best >= ALL)) return { text: task.block ? `緊急事件：${task.name}。蓋在對的地方的袋狀軌，這時能救人。` : `${task.name}需要疏運，平常省下的 ${level.fleet - am.result.fleet} 組預備車派得上用場。`, label: task.block ? '看緊急事件' : '看疏運任務', act: () => setPop({ kind: 'surge', id: task.id, rect: document.querySelector('.status .txt')!.getBoundingClientRect() }), pulse: true };
    if (best >= MORNING && best < ALL) return { text: `${best === MORNING ? '到了傍晚，人潮反過來往淡水。' : ''}晚尖峰${verdict.message}`, ...(period.id !== 'pm' ? { ...turn('pm'), pulse: true } : tune) };
    const rest = level.extras.filter((x) => !extra.includes(x.id));
    if (best >= ALL && rest.length) {
      const x = rest[0], r = am.result, now = x.peak ? `${Math.round(r.peak?.value ?? 0)}%` : `${(x.far ? r.farMin : r.localMin).toFixed(1)} 分`;
      return { text: `早尖峰的${x.who}還有新要求：${x.name}，現在是 ${now}。${x.teach}。`, label: '看全部要求', act: () => setPop({ kind: 'goals', rect: document.querySelector('.goals')!.getBoundingClientRect() }) };
    }
    if (best >= ALL && !duo) return { text: '三項要求都做到了。最後的挑戰：同一份班表同時做到其中兩項。', ...tune };
    return { text: `${verdict.message}${best === 4 ? swap : ''}`, ...tune };
  })();
  /** 頁尾列出哪一批目標：早尖峰五級、晚尖峰兩級，最後是進階要求 */
  const upTo = win && win.to > win.from ? win.to - 1 : best, batch = upTo < MORNING ? [0, MORNING] : [MORNING, ALL];
  const chip = (k: number) => <span key={k} title={`${goalText(k)}：${course.goals[k].teach}`} className={`${k < known ? 'done' : k === known ? 'next' : ''} ${win && !wave && k >= win.from && k < win.to ? 'fresh' : ''}`}><i>{k < known && <Check />}</i>{goalName(k)}</span>;

  return (
    <div className={`app ${still ? 'still' : ''} ${idle && still ? 'idle' : ''}`} data-period={period.id} style={theme.vars as React.CSSProperties}>
      <header>
        <div className="logo" aria-hidden="true">{line.code}</div>
        <div className="names"><h1>{line.name}</h1><p>{line.name2}</p></div>
        {ev?.phase === 'plan' ? <div className="sign" role="group" aria-label="疏運的準備">
          <span className="tag">{ev.base.event.name}</span>
          {!ev.base.event.block && ([['track', '預備車', 'Trains', <HardIcon />], ['table', '臨時班表', 'Timetable', <SystemIcon />]] as const).map(([id, text, en, icon]) => <button key={id} aria-label={text} aria-pressed={desk === id} onClick={() => { setDesk(id); setPop(null); main.current!.scrollTop = 0; }}>{icon}<span>{text}<small>{en}</small></span><ArrowIcon /></button>)}
        </div> : ev ? <div className="sign" role="group" aria-label="檢視模式">
          <span className="tag">{ev.base.event.name}</span>
          {([['platform', '月台', 'Platform', <PlatformIcon />], ['track', '軌道', 'Tracks', <HardIcon />]] as const).map(([id, text, en, icon]) => <button key={id} aria-label={text} aria-pressed={look === id} onClick={() => { setLook(id); setPop(null); main.current!.scrollTop = 0; }}>{icon}<span>{text}<small>{en}</small></span><ArrowIcon /></button>)}
        </div> : <div className="sign" role="group" aria-label="檢視模式">
          {MODES.filter((m) => m.id !== 'hard' || tools.has('express')).map((m) => <button key={m.id} data-hint={`mode-${m.id}`} aria-label={m.name} aria-pressed={!diagram && mode === m.id} onClick={() => go(m.id)}>
            {m.icon}<span>{m.name}<small>{m.en}</small></span><ArrowIcon />
          </button>)}
        </div>}
        <div className="tools">
          {tools.has('times') && !ev && <button className="ico" data-hint="diagram" aria-label="運行圖" title="運行圖" aria-pressed={diagram} onClick={() => { setDiagram(!diagram); setPop(null); main.current!.scrollTop = 0; }}><DiagramIcon /></button>}
          {ev ? <>{ev.phase === 'run' && <RateButton onSteady={acts.steady} />}<span className="ico wide"><ClockIcon /><Clock /></span></> : <>
            <PlayButton />
            <button className="ico wide" data-pop aria-label="調整時刻" title="調整時刻" aria-expanded={pop?.kind === 'clock'} onClick={(e) => open({ kind: 'clock' }, e.currentTarget)}><ClockIcon /><Clock /></button>
          </>}
          <button className="ico" data-pop aria-label="選單" title="選單" aria-expanded={pop?.kind === 'menu'} onClick={(e) => open({ kind: 'menu' }, e.currentTarget)}><MenuIcon /></button>
        </div>
      </header>

      <main ref={main} onScroll={() => pop && setPop(null)}>
        <div className={`stage ${diagram ? 'top' : ''}`} style={{ '--w': `${width}px` } as React.CSSProperties}>
          {table && ev ? <>
            <LineView {...{ line, theme, dir: ev.base.event.dirs[0], width }} room={tall - 230} mode="system" plan={temp ?? usual!} flow={null} showCrowd={false} shown={null} surge={ev.base.event} tools={STOPS} inner strip="crowd" onStrip={noop} onFillDwell={noop} onPick={open} onToggleStop={tapTemp} />
            <div className="panel">
              <p className="hint">這份班表只用在這次疏運，平常班表不變。點車站加入或取消停靠，讓更多車停{places(ev.base.event).sort((x, y) => x - y).map(name).join('、')}。起訖站照平常，不能改。{plan.services.some((s) => s.skip.length) && (asIs ? '這份班表讓快車每站都停會撞線，所以照平常的停靠站。' : '疏運時快車預設每站都停，預備車才排得進去。')}</p>
              <p className="sum"><span>預備車 <b>{halt || busy ? '—' : `${ev.base.reserve} 組`}</b></span><span>比平常多開 <b>{halt || busy ? '—' : `${ev.base.added} 組`}</b></span><span className="mute">少開的車會變成預備車；多開的車算進出動組數。</span>{temp && <button className="link" onClick={resetTemp}>改回預設</button>}</p>
              <ServicePanel {...{ line, plan: temp ?? usual!, shown: used0, tools, edit: editTemp, selected, timing }} onSelect={setSelected} onTiming={setTiming} daily={usual!} />
            </div>
          </> : ev ? <>
            {scene === 'platform' ? <PlatformView ev={ev} width={width} room={tall - 290} /> : <LineView {...{ line, theme, dir, width }} room={tall - 300} mode="hard" plan={ev.base.plan} flow={null} showCrowd={false} shown={null} surge={ev.base.event} tools={NONE} strip="crowd" onStrip={noop} onFillDwell={noop} onPick={open} onToggleStop={noop} />}
            <div className="panel">{scene === 'track' && ev.phase === 'run' && <Feed ev={ev} />}<SurgePanel ev={ev} acts={acts} width={width} /></div>
          </> : diagram ? part && <>
            <div className="panel problems">
              <b>{here ? `這個方向有 ${here} 處撞線` : r!.conflicts.length ? '這個方向沒有撞線' : '班表可以成立'}</b>
              <LineKey plan={part.plan} joins={joinsOf(part.plan, part.result.trains.filter((t) => t.dir === dir)).length > 0} />
              {problems.slice(0, 3).map((p, k) => <span key={k}>{p.text}{p.count > 1 && `（${p.count} 次）`}</span>)}
              {r!.conflicts.length > here && <button className="link" onClick={() => setDir(-dir as Dir)}>反方向還有 {r!.conflicts.length - here} 處</button>}
              {here > 0 && <span className="mute">{r!.conflicts.some((c) => c.kind === 'turn') && '掉頭穿越正線擋到車時，可換成交叉橫渡線、少開幾班，或改用袋狀軌與機廠。'}{r!.conflicts.some((c) => c.kind === 'siding' || c.kind === 'loop') && '同一股側線一次只能停一班車，可減少班次或分散終點。'}{late > 0 && '前車太晚進站時，按「時刻」把前車提早或後車延後，加待避線沒有用。'}{r!.conflicts.filter((c) => c.dir === dir && ['overtake', 'close', 'platform'].includes(c.kind)).length > late && '快車追上慢車時，可在前方加待避線或袋狀軌，或減少班次。'}</span>}
            </div>
            <Diagram line={line} shown={part} dir={dir} width={width} />
          </> : <LineView {...{ theme, mode, dir, width, showCrowd }} line={cur} plan={partPlan} shown={view1} flow={folk ? counts : null} room={tall - (mode === 'system' ? (width > 1680 ? 100 + 53 * Math.min(4, plan.services.length) : 76 + 44 * Math.min(4, plan.services.length)) : mode === 'hard' ? (tools.has('works') ? 190 : 110) : 0)} onPick={open} onToggleStop={tapStop} strip={tools.has('dwell') && mode !== 'route' ? strip : 'crowd'} onStrip={setStrip} onFillDwell={fillDwell} tools={tools} airy={still}
            marks={sites.length && !still ? sites.map((s) => ({ i: s.i, text: money(s.cost), site: true, onOpen: (el) => open({ kind: 'station', i: s.i }, el) })) : events.map((e) => ({ i: e.place, text: records[e.id] ? `${e.name} ${starText(records[e.id].grade)}` : e.name, icon: e.id, alarm: !!e.block, stars: records[e.id]?.grade, onOpen: (el) => open({ kind: 'surge', id: e.id }, el) }))} />}
          {!ev && !diagram && mode === 'system' && (
            <div className="panel system">
              <p className="hint">{period.id !== 'am' ? <><b>{period.name}</b>{tools.has('day') ? '只能改多久一班，沒有改的沿用早尖峰。停靠站、起訖站與軌道全天共用。' : `照早尖峰的班表行駛。達成早尖峰五級後，就能另外設定多久一班。`}</> : tools.has('stops') ? '點車站加入或取消停靠，最外側的停靠站就是起訖站。拖動左側把手可排序。' + `中途能掉頭：${[...new Set([...turnSpots(line, plan.hardware, 'from'), ...turnSpots(line, plan.hardware, 'to')])].sort((a, b) => a - b).map((i) => name(i) + (plan.hardware.depot.includes(i) ? '（機廠）' : '')).join('、')}。` : '用加減調整多久一班，按下立刻生效。'}{tools.has('surge') && '班表每小時重複。疏運時可以另外排一份臨時班表。'}</p>
              {period.id === 'am' ? <ServicePanel {...{ line, plan, shown: am, tools, edit, selected, timing }} onSelect={setSelected} onTiming={setTiming} /> : <PeriodPanel {...{ line, plan, edit, selected }} id={period.id} open={tools.has('day')} onSelect={setSelected} />}
            </div>
          )}
          {!ev && !diagram && mode === 'hard' && <div className="panel"><Funds spent={spent} total={trust} />
            {tools.has('works') && <LongTrains plan={plan} left={left} onToggle={toggleLong} />}
            {built?.at === 'line' && <Effect from={built.from} to={pending ? null : part?.result ?? null} period={period.id} />}
            <p className="hint">{tools.has('gear') ? <><b>正線方向固定，不能在正線上掉頭。</b>掉頭要用袋狀軌、機廠、端點站{tools.has('platform') && '，或旁邊有橫渡線的多月台'}。<br />點車站設置待避線，點兩站之間設置{tools.has('works') ? '增建軌道、' : ''}{tools.has('platform') ? '橫渡線與袋狀軌' : '袋狀軌'}。位置為示意。</> : <>點車站設置待避線，慢車可以在那裡等通過的快車先走。{tools.has('works') && '點兩站之間增建軌道。'}</>}</p></div>}
        </div>
      </main>

      {!ev && (known >= 1 || all) && <DayStrip {...{ crowds, hour, dir }} whole={editing} bad={(Object.keys(blocked) as PeriodId[]).filter((id) => blocked[id] && (id === 'am' || known >= MORNING || all))} goal={known < MORNING ? 'am' : known < ALL ? 'pm' : null} onPick={visit} />}

      {ev ? <SurgeStatus ev={ev} acts={acts} grade={grade} got={records[ev.base.event.id]?.grade ?? 0} total={trust} free={all} fresh={fresh} hopeless={hopeless} halt={error || trial.error || normal.error ? '計算發生錯誤，請改回平常班表。' : halt} busy={busy} onBegin={() => { setDesk('track'); setLook('platform'); acts.begin(); }} onTable={() => { acts.again(); setDesk('table'); }} onLeave={leave} onHelp={advised ? () => acts.help(advised) : null} /> : win && !wave ? (
        <div className="status win" role="status">
          <strong>{win.to > win.from ? `${course.goals.slice(win.from, win.to).map((_, k) => goalName(win.from + k)).join('、')} 達成` : win.extra.length ? `${win.extra.map((id) => level.extras.find((x) => x.id === id)!.name).join('、')}，做到了` : '兩項同時做到'}</strong>
          <span>{win.gains.map((x) => <span key={x}>{x}</span>)}{win.duo && <span><b>最後的挑戰完成：同一份班表同時做到兩項要求。</b></span>}{!all && newTools({ best: win.from, surges }, { best: win.to, surges }).map((x) => <span key={x.tool}><b>{x.tool === 'surge' ? '新任務' : '新工具'}：{x.name}。</b>{x.use}</span>)}</span>
          {win.pay > 0 && <Pay v={win.pay} total={trust} />}
          <button className="txt on" onClick={() => { setWin(null); resume(); }}>繼續</button>
        </div>
      ) : still && !wave && !note && !error ? (
        <div className="status rest" role="status">{trouble ? <><span className="warn">{periodOf(trouble).name}的班表還不能開，路線上照上一版行駛。</span><button className="txt" onClick={() => tuneAt(trouble)}>去處理</button></> : <button className="link" onClick={() => go('system')}>改班表</button>}</div>
      ) : (
        <div className={`status ${trouble ? 'blocked' : ''}`} role="status">
          <span><Say text={note || (error ? '計算發生錯誤，請用選單復原上一步。' : wave ? '新班表上路，看看月台。' : guide?.text ?? '正在計算班表。')} /></span>
          {note ? <button className="txt" onClick={() => setNote('')}>知道了</button> : !error && !wave && guide?.act && <button className={`txt ${guide.pulse ? 'pulse' : ''}`} disabled={pending} onClick={guide.act}>{guide.label}</button>}
        </div>
      )}
      <footer className={pending ? 'pending' : ''}>
        {ev ? <button className="bound" title="離開，回平常班表" aria-label="離開，回平常班表" onClick={leave}>
          <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M37 20H6M20 5L5 20l15 15" /></svg><span>離開<small>Exit</small></span>
        </button> : <button className="bound" data-hint="direction" title="切換方向" aria-label={`往${name(b)}，按一下切換成往${name(a)}`} onClick={flip}>
          <svg className={dir > 0 ? 'right' : ''} viewBox="0 0 40 40" aria-hidden="true"><path d="M37 20H6M20 5L5 20l15 15" /></svg>
          <b>{line.code}</b><span>{name(b)}<small>{line.stations[b].en}</small></span>
        </button>}
        {ev ? <><div className="goals tier">{[
          [ev.base.event.block ? '撐過' : '載完', grade >= 1, false], [`${ev.base.event.good} 組內`, grade >= 2, sent > ev.base.event.good], [`${ev.base.event.best} 組內`, grade >= 3, sent > ev.base.event.best],
        ].map(([t, ok, lost], k) => <span key={k} title={lost ? `已經用了 ${sent} 組` : undefined} className={ev.phase === 'done' && ok ? 'got fresh' : lost ? 'lost' : ''}><Stars n={k + 1} />{t}</span>)}</div>
          <SurgeStats base={ev.base} out={ev.out} xs={ev.xs} /></> : <>
        {!still && <button className={`goals ${upTo >= ALL ? 'free' : ''}`} data-pop data-hint="goals" aria-label="目標" onClick={(e) => open({ kind: 'goals' }, e.currentTarget)}>
          {upTo >= ALL ? <><span className="done"><i><Check /></i>七級目標</span>{level.extras.map((x) => <span key={x.id} title={x.name} className={`${hasExtra(x.id) ? 'done' : ''} ${!wave && win?.extra.includes(x.id) ? 'fresh' : ''}`}><i>{hasExtra(x.id) && <Check />}</i>{x.peak ? `${x.peak}%` : x.far ? `${x.far} 分` : `小站 ${x.local} 分`}</span>)}<span className={duoNow ? 'done' : ''}><i>{duoNow && <Check />}</i>兩項同時</span></>
            : <>{batch[0] > 0 && <span className="done"><i><Check /></i>早尖峰五級</span>}{course.goals.map((_, k) => k).slice(...batch).map(chip)}</>}
        </button>}
        <dl>
          <div className="big"><dt>目前混雜率</dt><dd><button aria-pressed={showCrowd} title="顯示或隱藏各區間混雜率" onClick={() => { setShowCrowd(!showCrowd || diagram); setDiagram(false); }}>{crowdNow === null ? '—' : crowdNext !== null ? <Fall from={crowdNow} to={crowdNext} /> : `${Math.round(crowdNow)}%`}</button></dd></div>
          {!still && <><div><dt>撞線</dt><dd>{tools.has('times') ? <button title="開啟運行圖" onClick={() => setDiagram(true)}>{r ? r.conflicts.length : '—'}</button> : r ? r.conflicts.length : '—'}<small> 處</small></dd></div>
          <div><dt>車輛</dt><dd>{r ? r.fleet : '—'}<small> / {level.fleet} 組</small></dd></div>
          {tools.has('express') && <div data-hint="trust"><dt>{FUND.name}</dt><dd><button title={`額度 ${money(trust - gain)}，已用 ${money(spent)}，可用 ${money(left)}。按一下開啟硬體檢視`} onClick={() => go('hard')}><Coin /><small>已用 </small>{spent}<small> / </small>{trust - gain}<small> {FUND.unit}</small></button></dd></div>}</>}
          <div className="riders"><dt>搭乘人次</dt><dd>{r ? fmt(r.up.riders + r.down.riders) : '—'}</dd></div>
        </dl></>}
      </footer>

      {hint && <Spotlight hint={hint} onClose={() => { closed.current = Date.now(); setHint(null); }} />}
      {pop && <Popover rect={pop.rect} onClose={closePop} board={pop.kind === 'menu'} label={{ clock: '時鐘', menu: '選單', goals: '目標', guide: '新手引導', surge: '疏運任務', station: '車站', gear: '區間設備', dwell: '停車時間', section: '區間', train: '列車' }[pop.kind]}>
        {pop.kind === 'clock' && <ClockPanel when={period.name} />}
        {pop.kind === 'menu' && <Board onClose={closePop} note={`${SOURCE}軌道設備的位置是示意，現實中這條線沒有快車。非臺北捷運官方作品。`} groups={[
          { name: '進度', en: 'Progress', items: [
            { icon: PICT.undo, name: '復原上一步', en: 'Undo', act: undo, disabled: history.length < 2 || !!ev },
            { icon: PICT.save, name: '匯出進度', en: 'Export', act: () => { download(progress); setPop(null); } },
            { icon: PICT.open, name: '匯入進度', en: 'Import', disabled: !!ev, act: () => pickFile((s) => { if (!s) { setNote('這個檔案不是這個遊戲的進度，或內容已經損壞。目前的進度沒有改變。'); setPop(null); return; } if (confirm('要用檔案裡的進度取代目前的進度嗎？')) { store(s); location.reload(); } }) },
            { icon: PICT.restart, name: '重新開始', en: 'Restart', act: () => { if (!best || confirm('要從頭開始嗎？目前的進度會清空。')) restart(); } },
            ...(!all && tools.size < UNLOCKS.length ? [{ icon: PICT.tools, name: '開放全部工具', en: 'Unlock All Tools', act: () => { setAll(true); setPop(null); } }] : []),
          ] },
          { name: '服務', en: 'Information', items: [
            { icon: PICT.goal, name: '目標', en: 'Goals', disabled: !!ev, act: () => setPop({ kind: 'goals', rect: pop.rect }) },
            { icon: PICT.hint, name: '新手引導', en: 'Guide', disabled: !!ev, act: () => setPop({ kind: 'guide', rect: pop.rect }) },
            { icon: PICT.folk, name: `各站人數：${folk ? '顯示' : '隱藏'}`, en: 'Station Counts', pressed: folk, disabled: !!ev, act: () => { setFolk(!folk); savePref(FOLK, !folk); } },
            { icon: quiet ? PICT.mute : PICT.sound, name: `音效：${quiet ? '關' : '開'}`, en: quiet ? 'Sound Off' : 'Sound On', pressed: !quiet, act: () => { setMuted(!quiet); setQuiet(!quiet); } },
            { icon: PICT.calm, name: `沉浸畫面：${airy ? '開' : '關'}`, en: 'Scenic View', pressed: airy, act: () => { setAiry(!airy); savePref(AIRY, !airy); } },
            { icon: PICT.bell, name: `站內聲音：${ambient ? '開' : '關'}`, en: 'Station Sounds', pressed: ambient, act: () => { setAmbient(!ambient); savePref(AMBIENT, !ambient); } },
          ] },
        ]} />}
        {pop.kind === 'goals' && <>
          <h2>目標</h2>
          {([['早尖峰', level, 0], ['晚尖峰', evening, MORNING]] as const).map(([title, l, from]) => (from === 0 || best >= from) && <div key={title}>
            <h3>{title}<small>{from ? '早尖峰的五級也要成立' : '往市區'}</small></h3>
            {best >= from + l.goals.length ? <div className="row"><span>{goalText(from + l.goals.length - 1)}</span><b>全部達成</b></div> : l.goals.map((g, i) => <div key={i} className="row"><span>{goalText(from + i)}<small>{g.teach}</small></span>{from + i < best ? <b>達成</b> : <Money v={g.trust} plus />}</div>)}
          </div>)}
          {part && best < ALL && levelOf(period.id).goals.length > 0 && <><hr /><h3>{period.name}現在</h3><div className="row"><span>{levelOf(period.id).far.label}</span><b>{part.result.farMin.toFixed(1)} 分</b></div><div className="row"><span>{levelOf(period.id).local.label}（上限 {levelOf(period.id).local.max} 分）</span><b>{part.result.localMin.toFixed(1)} 分</b></div><div className="row"><span>預備車</span><b>{level.fleet - part.result.fleet} 組</b></div></>}
          {best >= ALL && <><hr /><h3>進階要求<small>早尖峰，順序不限。都要先符合 {level.goals.at(-1)!.peak}% 以下、{level.goals.at(-1)!.far} 分內</small></h3>
            {level.extras.map((x) => <div key={x.id} className="row"><span>{x.name}<small>{x.who}：{x.teach}</small></span>{extra.includes(x.id) ? <b>達成</b> : <Money v={1} plus />}</div>)}
            <div className="row"><span>同一份班表同時做到兩項<small>最後的挑戰</small></span><b>{duo ? '達成' : '紀念章'}</b></div></>}
          {(lean !== null || fewest !== null) && <hr />}
          {lean !== null && <div className="row"><span>{level.goals[1].peak}% 以下的最少用車</span><b>{lean} 組</b></div>}
          {fewest !== null && <div className="row"><span>七級全達成的最少佔用額度</span><b>{money(fewest)}</b></div>}
          <small>時間含等車。達成過的目標會保留，之後改班表也不會消失。</small>
        </>}
        {pop.kind === 'guide' && <>
          <h2>新手引導</h2>
          <label className="row"><span>自動出現<small>用到新東西時，照亮它一次</small></span><input type="checkbox" checked={guided} onChange={(e) => setGuided(e.target.checked)} /></label>
          <hr />
          {replayable(now).map((h) => <button key={h.id} className="opt" onClick={() => { setPop(null); if (still && ['trust', 'goals'].includes(h.target)) setMode('system'); showHint(h); }}><b>{h.title}</b><small>{h.more}</small></button>)}
          {!replayable(now).length && <p className="mute">達成第一個目標後，這裡會出現可以重看的提示。</p>}
        </>}
        {pop.kind === 'surge' && <SurgeCard wide={tools.has('platform')} base={base0} record={records[pop.id]} blocked={!amNew || busy ? '正在計算班表。' : blocked.am || blocked[jobAt] ? '目前的平常班表還不能開，先把它修好。' : halt ? (temp ? `上次的臨時班表現在不能開：${halt}` : '正在計算班表。') : null} onStart={enter} onReset={temp ? resetTemp : null} />}
        {pop.kind === 'station' && (ev ? <SurgeStation i={pop.i} ev={ev} /> : <StationInfo i={pop.i} plan={plan} counts={counts} transfer={cur.stations[pop.i].transfer} medals={ALL_EVENTS.filter((e) => e.place === pop.i && records[e.id]).map((e) => `${e.name} ${starText(records[e.id].grade)}`)} {...{ tools, left }} shown={part} far={levelOf(period.id).far.label} site={still ? undefined : sites.find((s) => s.i === pop.i)} hard={mode === 'hard'} dir={dir} onToggle={() => togglePassing(pop.i)} onPlatform={() => togglePlatform(pop.i)} />)}
        {pop.kind === 'gear' && <SectionGear {...{ line, plan, tools, left }} i={pop.i} onSet={(v) => setPoints(pop.i, v)} onQuad={() => toggleQuad(pop.i)} />}
        {pop.kind === 'dwell' && partPlan.services[pop.service] && <DwellInfo i={pop.i} service={partPlan.services[pop.service]} shown={part} onSet={(at, v) => setDwell(partPlan.services[pop.service].id, at, v)} onAuto={() => autoDwell(partPlan.services[pop.service].id, pop.i)} />}
        {pop.kind === 'train' && <TrainInfo car={pop.car} />}
        {built && 'i' in pop && built.at === `${pop.kind}${pop.i}` && <Effect from={built.from} to={pending ? null : part?.result ?? null} period={period.id} />}
        {pop.kind === 'section' && <SectionInfo i={pop.i} dir={dir} od={cur.od!} service={shown?.plan.services[pop.service]?.name ?? ''} crowd={side?.crowd[pop.service]?.[pop.i] ?? null} />}
      </Popover>}
    </div>
  );
}

interface Shot { peak: number; stuck: number; /** 各站每小時有幾人上不了車 */ left: number[]; packed: number; far: number; reserve: number }
function snapshot(plan: Plan, r: Result, flow: ReturnType<typeof makeFlow>): Shot {
  const left = leftBehind(line.stations.length, flow, line.peakDir);
  return { peak: r.peak?.value ?? 0, stuck: left.reduce((a, b) => a + b, 0), left, packed: packed(line, r, 180), far: r.farMin, reserve: level.fleet - r.fleet };
}
/** 兩個方向各自最擠的混雜率：主要方向、反方向 */
const crowdBy = (r: Result) => [r.up, r.down].map((a) => Math.max(0, ...a.crowd.flat().map((v) => v ?? 0)));
/** 晚尖峰達成時的說明 */
function evenings(plan: Plan, pm: Evaluated | null, from: number, to: number) {
  if (!pm || to <= MORNING) return [];
  const r = pm.result, own = differs(plan, 'pm'), out: string[] = [];
  if (from <= MORNING) out.push(own ? `只改傍晚的班距，最擠降到 ${Math.round(crowdOf(r))}%。` : `同一份班表，傍晚也撐住了：最擠 ${Math.round(crowdOf(r))}%。`);
  if (to >= ALL) out.push(`${evening.far.label}平均 ${r.farMin.toFixed(1)} 分，傍晚留下 ${level.fleet - r.fleet} 組預備車。`);
  return out;
}
function compare(a: Shot, b: Shot, from: number, to: number) {
  const about = (v: number) => fmt(Math.round(v / 100) * 100), out: string[] = [];
  for (let k = from; k < to; k++) {
    if (k < 2 && a[k ? 'packed' : 'stuck'] < 50) { if (!out.length) out.push(`最擠的一段：${Math.round(a.peak)}% → ${Math.round(b.peak)}%。`); continue; } // 原本就沒有人受影響
    if (k === 0) { const i = a.left.indexOf(Math.max(...a.left)); if (b.left[i] < 50) out.push(`${name(i)}月台疏通了，每班車都上得去。`); }
    if (k === 0) out.push(`每小時上不了車的人：${about(a.stuck)} → ${about(b.stuck)} 人。`);
    if (k === 1) out.push(`搭上 180% 以上列車的人：每小時 ${about(a.packed)} → ${about(b.packed)} 人。`);
    if (k === 2) out.push(`${level.far.label}：平均 ${a.far.toFixed(1)} → ${b.far.toFixed(1)} 分。`);
    if (k === 3) out.push(`預備車：${a.reserve} → ${b.reserve} 組。`);
  }
  return out;
}

const points = (best: number, records: Record<string, Record1>, extra: string[]) => earned(course, best, Object.values(records).map((r) => r.grade), extra.length);
const BUSY = 110; // 【走完一天時，擠到幾 % 就放慢】
const SPACING = 15000; // 【兩則提示至少隔多久】毫秒
const NONE = new Set<Tool>(), STOPS = new Set<Tool>(['stops']), noop = () => {};

/** halt：臨時班表不能成立的原因；busy：正在計算 */
/** 額度提高時的提醒：金幣、增加多少與新的總額 */
const Pay = ({ v, total }: { v: number; total: number }) => <div className="pay" role="note"><Coin /><b>+{money(v)}</b><small>{FUND.name}提高<br />{money(total - v)} → {money(total)}</small></div>;

function SurgeStatus({ ev, acts, grade, got, total, free, fresh, hopeless, halt, busy, onBegin, onTable, onLeave, onHelp }: { ev: Surge; acts: SurgeActs; grade: number; /** 這件的最佳成績 */ got: number; /** 目前的額度總額 */ total: number; /** 開放全部工具時不計額度 */ free: boolean; fresh: { tools: typeof UNLOCKS; points: number; alarm: boolean } | null; hopeless: boolean; halt: string | null; busy: boolean; onBegin: () => void; onTable: () => void; onLeave: () => void; onHelp: (() => void) | null }) {
  const { base: b, xs, out: o, phase } = ev, e = b.event, playing = usePlaying();
  useEffect(() => {
    if (phase === 'done') return;
    const key = (k: KeyboardEvent) => { if (k.key !== ' ' || k.repeat || (k.target as Element).closest?.('button,select,input,[role=button]')) return; k.preventDefault(); if (phase !== 'plan') setPlaying(!playing); else if (!halt && !busy) onBegin(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [phase, playing, halt, busy, onBegin]);
  if (phase !== 'done') return <div className={`status ${phase === 'plan' && halt ? 'blocked' : ''}`} role="status">{phase === 'plan' && halt ? <span>臨時班表還不能開：{halt}</span> : <RunText ev={ev} />}
    {phase === 'plan' ? <button className="txt pulse" data-hint="begin" disabled={!!halt || busy} onClick={onBegin}>開始</button> : <>
      <button className={`txt ${playing ? '' : 'pulse'}`} onClick={() => setPlaying(!playing)}>{playing ? '暫停' : '繼續'}</button>
      <button className="txt" onClick={() => acts.again()}>重來</button>
      {(xs.length === most(b) || !b.reserve) && <button className="txt" onClick={acts.skip}>直接看結果</button>}</>}</div>;
  const tip = surgeAdvice(b, xs, o);
  return (
    <div className={`status win ${o.fail ? 'fail' : ''}`} role="status">
      <strong>{o.fail ? '沒能載完' : <>{e.block ? '撐過去了' : '疏運完成'}<Stars n={grade} /></>}</strong>
      <span>
        {o.fail ? <span>{o.fail.kind === 'platform' ? `${eventClock(e, o.fail.t)}，${name(o.fail.i)}月台擠了 ${near(o.fail.people)} 人，超過上限太久。` : `到了 ${eventClock(e, e.end)}，${name(o.fail.i)}還有 ${near(o.fail.people)} 人。`}{hopeless ? (e.block ? `試算後，照目前的設備很難撐過。${name(e.place)}到${name(e.block.i)}之間要有能停預備車的袋狀軌。` : '試算後，照這份班表很難載完。改一下臨時班表，讓散場的車站多一點車，或多留預備車。') : tip}</span>
          : <><span>{eventClock(e, o.clear!)} 載完 {fmt(people(e))} 人，用了 {o.used} 組{b.added > 0 && `（其中 ${b.added} 組是臨時班表多開的）`}。最擠時{name(o.worst.i)}月台有 {near(o.worst.people)} 人。</span>{ev.helped ? <span>看過建議的這一輪，最多 1 顆星。離開後重新開始就能再挑戰。</span> : tip && <span>{tip}</span>}</>}
        {fresh && !o.fail && !free && !fresh.points && <span>這次額度沒有增加，同樣的成績只算一次。{STAR_PAY[got] < STAR_PAY[3] && `拿到 3 顆星額度再加 ${money(STAR_PAY[3] - STAR_PAY[got])}。`}</span>}
        {fresh && !o.fail && fresh.points > 0 && got < 3 && <span>拿到 3 顆星額度再加 {money(STAR_PAY[3] - STAR_PAY[got])}。</span>}
        {fresh?.alarm && !o.fail && <span><b>緊急事件出現了：{EMERGENCY.name}。</b></span>}
        {fresh && !o.fail && fresh.tools.map((u) => <span key={u.tool}><b>{u.surges === 1 && '另外兩件疏運出現了。'}新工具：{u.name}。</b>{u.use}</span>)}
      </span>
      {fresh && !o.fail && fresh.points > 0 && <Pay v={fresh.points} total={total} />}
      {o.fail && ev.tries >= 2 && b.reserve > 0 && !ev.helped && !hopeless && <button className="txt" disabled={!onHelp} onClick={onHelp ?? undefined}>{onHelp ? '照建議排一次' : '正在找建議'}</button>}
      {o.fail && !e.block && <button className={`txt ${hopeless ? 'pulse' : ''}`} onClick={onTable}>改臨時班表</button>}
      <button className={`txt ${o.fail && !hopeless ? 'pulse' : ''}`} onClick={() => acts.again()}>{o.fail ? '調整後再試' : '再試一次'}</button>
      <button className={`txt ${o.fail ? '' : 'on'}`} onClick={onLeave}>回平常班表</button>
    </div>);
}

function SurgeStation({ i, ev }: { i: number; ev: Surge }) {
  const s = line.stations[i], e: SurgeEvent = ev.base.event, from = places(e).includes(i);
  return <><h2>{line.code}{s.code} {s.name}</h2><div className="mute">{s.en}</div>
    {from ? <><div className="row"><span>湧入的旅客</span><b>{fmt(people(e, i))} 人</b></div><div className="row"><span>月台上限</span><b>{fmt(e.limit)} 人</b></div></> : <div className="row"><span>只有一般旅客</span></div>}</>;
}

function RateButton({ onSteady }: { onSteady: () => void }) {
  const v = useRate(), skim = useSkim();
  if (skim > v) return <button className="ico rate skim" aria-label={`沒有事要做，自動快轉 ${skim} 倍。按一下改回原速，這次不再快轉`} title="沒有事要做，自動快轉中。按一下改回原速" onClick={onSteady}><small>快轉</small>{skim}×</button>;
  return <button className="ico rate" aria-label={`播放速度 ${v} 倍，按一下切換`} title="播放速度" onClick={() => setRate(v === 1 ? 3 : 1)}>{v}×</button>;
}

function Clock() { return <time className="now">{useClock()}</time>; }

function PlayButton() {
  const playing = usePlaying(), text = playing ? '暫停列車' : '繼續行駛';
  return <button className="ico" aria-label={text} title={text} onClick={() => setPlaying(!playing)}>{playing ? <PauseIcon /> : <PlayIcon />}</button>;
}

function ClockPanel({ when }: { when: string }) {
  const time = useTime();
  return <>
    <h2><Clock /></h2>
    <label className="row">分鐘<input type="range" min={0} max={HOUR - 1} step={30} value={time} onChange={(e) => setTime(+e.target.value)} /></label>
    <small>現在是平日{when}。路線檢視從早走到晚，走完從清晨重來；編排班表時，停在這個時段的一小時裡循環。換時段請拖動下方的曲線。</small>
  </>;
}

function StationInfo({ i, dir, plan, counts, transfer, far, site, hard, tools, left, shown, medals, onToggle, onPlatform }: { i: number; dir: Dir; plan: Plan; /** 這個小時各站進出的人數 */ counts: { inn: number[]; out: number[] }; transfer: number | null; far: string; /** 這一站是待避線的候選站 */ site?: Site; hard: boolean; tools: Set<Tool>; left: number; shown: { plan: Plan; result: Result } | null; medals: string[]; onToggle: () => void; onPlatform: () => void }) {
  const s = line.stations[i];
  if (!hard && !site) return <StationCard {...{ line, i, dir }}>
    <div className="row"><span>進站</span><b style={{ color: 'var(--in)' }}>+{fmt(counts.inn[i])}</b></div>
    <div className="row"><span>出站</span><b>-{fmt(counts.out[i])}</b></div>
    {transfer !== null && <div className="row"><span>轉乘<small>推估</small></span><b className="xfer">{fmt(transfer)}</b></div>}
    {medals.map((m) => <div key={m} className="row"><span>紀念章</span><b className="medal">{m}</b></div>)}
  </StationCard>;
  return <>
    <h2>{line.code}{s.code} {s.name}</h2><div className="mute">{s.en}</div>
    {site && <><div className="row tight"><span>蓋在這裡，撞線剩下</span><b className={site.left ? 'warn' : ''}>{site.left} 處</b></div>
      <div className="row tight"><span>最擠</span><b>{Math.round(site.peak)}%</b></div><div className="row tight"><span>{far}</span><b>{site.far.toFixed(1)} 分</b></div><hr /></>}
    <StationGear {...{ line, plan, i, tools, left }} meets={shown && shown.plan.hardware.platform.includes(i) ? meetings(shown.result.trains, i, PARAMS).length : null} onPassing={onToggle} onPlatform={onPlatform} />
  </>;
}

function DwellInfo({ i, service: s, shown, onSet, onAuto }: { i: number; service: Service; shown: { plan: Plan; result: Result } | null; onSet: (at: number[], v: number) => void; onAuto: () => void }) {
  const k = shown?.plan.services.findIndex((x) => x.id === s.id) ?? -1, set = shown?.plan.services[k]?.dwell?.[i] ?? PARAMS.dwell, manual = s.dwell?.[i] !== undefined, now = s.dwell?.[i] ?? set;
  const res = k < 0 ? null : shown!.result, need = res?.need[k][i] ?? null, { min, max, step } = DWELL_RANGE;
  const people = res ? Math.max(res.up.exchange[k][i], res.down.exchange[k][i]) : 0;
  const wait = res ? Math.max(0, ...res.trains.filter((t) => t.service === k).map((t) => { const x = t.run.find((y) => y.i === i); return x ? x.dep - x.arr - set : 0; })) : 0;
  return <>
    <h2>{s.name}・{name(i)}</h2>
    <div className="row"><span>停車時間</span><span className="step">
      <button aria-label="縮短 5 秒" disabled={now <= min} onClick={() => onSet([i], Math.max(min, now - step))}>−</button>
      <output>{now} 秒</output>
      <button aria-label="延長 5 秒" disabled={now >= max} onClick={() => onSet([i], Math.min(max, now + step))}>＋</button>
    </span></div>
    {need !== null && <div className="row"><span>上下車需要<small>較擁擠的方向，每班約 {fmt(people)} 人</small></span><b className={need > now ? 'warn' : ''}>{need} 秒</b></div>}
    {wait > 0 && <div className="row"><span>待避時最多再等</span><b>{fmt(wait)} 秒</b></div>}
    <div className="row"><button className="txt" onClick={() => onSet(stopsOf(s), now)}>每站都停 {now} 秒</button>{manual ? <button className="txt" onClick={onAuto}>改回自動</button> : <span className="mute">自動</span>}</div>
    <small>停得短，列車較快、較省車；停得太短，旅客來不及上下車。</small>
  </>;
}

/** 動工前後的比較，直接寫在面板裡 */
function Effect({ from, to, period }: { from: Result; to: Result | null; period: PeriodId }) {
  const level = levelOf(period);
  if (!to || to === from) return <div className="effect mute" role="status">{to ? '這項不影響班表。' : '正在計算效果。'}</div>;
  const rows = ([['撞線', from.conflicts.length, to.conflicts.length, ' 處', 0], ['最擠', from.peak?.value ?? 0, to.peak?.value ?? 0, '%', 0], [level.far.label, from.farMin, to.farMin, ' 分', 1], [level.local.label, from.localMin, to.localMin, ' 分', 1]] as const)
    .map(([name, a, b, unit, d]) => ({ name, unit, a: a.toFixed(d), b: b.toFixed(d), better: b < a })).filter((x) => x.a !== x.b && (!to.conflicts.length || x.name === '撞線')); // 還有撞線時，其他數字沒有意義
  return <div className="effect" role="status"><h3>動工後</h3>{rows.length ? rows.map((x) => <div key={x.name}><span>{x.name}</span><span>{x.a} → <b className={x.better ? '' : 'warn'}>{x.b}{x.unit}</b></span></div>) : <span className="mute">混雜率與時間都沒變，現在的班表用不到它。</span>}</div>;
}

/** 混雜率跟著月台上的人一起降下來，到慶祝時才停 */
function Fall({ from, to }: { from: number; to: number }) {
  const [v, setV] = useState(from);
  useEffect(() => {
    const t0 = performance.now();
    let id = requestAnimationFrame(function step(t) { const f = Math.min(1, Math.max(0, (t - t0 - 900) / 2700)); setV(from + (to - from) * f * f * (3 - 2 * f)); if (f < 1) id = requestAnimationFrame(step); });
    return () => cancelAnimationFrame(id);
  }, [from, to]);
  return <>{Math.round(v)}%</>;
}

/** 點列車看到的內容，會跟著列車更新 */
function TrainInfo({ car }: { car: Car }) {
  useTime();
  const { ride, next, load, flow } = car, end = ride.run.at(-1)!.i, stop = ride.run.slice(next).find((x) => x.stops), on = live.cars.includes(car);
  return <><h2>{ride.service.name}</h2><div className="mute">往{name(end)}</div>
    {on && stop ? <><div className="row"><span>下一站</span><b>{name(stop.i)}</b></div><div className="row"><span>車上</span><b>約 {fmt(Math.round(load / 10) * 10)} 人</b></div><div className="row"><span>擁擠程度</span><b>{Math.round((load / flow.full) * CROWD.limit * 100)}%</b></div></> : <div className="row"><span>已到達終點</span></div>}</>;
}

/** 畫面偏好，不放進進度檔 */
const FOLK = 'kuaiman-folk', AIRY = 'kuaiman-airy', AMBIENT = 'kuaiman-ambient';
const readPref = (key: string, normal: boolean) => { try { const v = localStorage.getItem(key); return v === null ? normal : v === '1'; } catch { return normal; } };
const savePref = (key: string, v: boolean) => { try { localStorage.setItem(key, v ? '1' : '0'); } catch { /* 不能存就只在這次有效 */ } };
const IDLE = 6000; // 【沒有操作多久後淡出切換列與選單】毫秒

/** 擠在這個區間的人，從哪裡來、到哪裡去 */
function SectionInfo({ i, dir, od, service, crowd }: { i: number; dir: Dir; od: number[][]; service: string; crowd: number | null }) {
  const f = useMemo(() => sectionFlow(od, i, dir), [od, i, dir]);
  const top = (v: number[]) => v.map((x, k) => [x, k] as const).sort((a, b) => b[0] - a[0]).slice(0, 4);
  const [a, b] = dir > 0 ? [i, i + 1] : [i + 1, i];
  const list = (t: string, v: number[]) => <><h3>{t}</h3>{top(v).map(([x, k]) => <div key={k} className="row tight"><span>{name(k)}</span><b>{Math.round((x / f.total) * 100)}%</b></div>)}</>;
  return <><h2>{name(a)} → {name(b)}</h2><div className="mute">每小時 {fmt(f.total)} 人通過{crowd !== null && `，${service} ${Math.round(crowd)}%`}</div><div className="cols"><div>{list('從哪裡上車', f.from)}</div><div>{list('要去哪裡', f.to)}</div></div></>;
}

function Popover({ rect, label, board, onClose, children }: { rect: DOMRect; label: string; board?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState({ left: -999, top: 0 });
  useLayoutEffect(() => {
    const el = ref.current!, place = () => {
      const w = el.offsetWidth, h = el.offsetHeight;
      setPos({ left: Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2)), top: rect.bottom + 8 + h > innerHeight ? Math.max(8, rect.top - h - 8) : rect.bottom + 8 });
    };
    place();
    // 內容晚一點才算好時會變高，要重新放，按鈕才不會掉到畫面外
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rect]);
  useEffect(() => { ref.current?.focus(); }, [rect]);
  return <div className={`pop ${board ? 'board' : ''}`} ref={ref} role="dialog" aria-label={label} tabIndex={-1} style={pos}>{!board && <button className="close" aria-label="關閉" onClick={onClose}><svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" /></svg></button>}{children}</div>;
}
