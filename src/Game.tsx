import { Info } from './ui/Info.tsx';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Dir, Hardware, Line, Plan, Points, Result, Service } from './core/types.ts';
import { crowdBy, crowdOf, differs, eventLine, eventPeriod, eventPlan, planAt, slotOf } from './core/day.ts';
import { unitOf } from './core/cars.ts';
import { MAX_SERVICES, setLane, toggleStop } from './core/edit.ts';
import { turnSpots } from './core/hardware.ts';
import { poolUse } from './core/pools.ts';
import { extrasMet, gapText, judge, judgeDay, meetWaits, packed, shortDwells, waitOf, type DayVerdict, type MeetWait, type Verdict } from './core/goals.ts';
import { leftBehind, makeFlow, type Flow } from './core/live.ts';
import { newTools, toolsAt, UNLOCKS, type Tool } from './core/unlock.ts';
import { COST, earned, FUND, money, mostTrust, spentOn } from './core/trust.ts';
import type { LineDef, LineId, Template } from './data/line.ts';
import { HOURS, periodAt, periodOf, PERIODS, type PeriodId } from './data/periods.ts';
import { conflictSummary, Diagram, joinsOf, LineKey } from './ui/Diagram.tsx';
import { conflictNote } from './core/notes.ts';
import { overtakeAt, type Overtake } from './core/overtake.ts';
import { FilmView } from './ui/Film.tsx';
import { ArrowIcon, Check, ClockIcon, Coin, DiagramIcon, HardIcon, MapIcon, MenuIcon, Money, NextIcon, PlatformIcon, RouteIcon, Say, Stars, starText, SystemIcon, TrainMark } from './ui/icons.tsx';
import { Board, PICT } from './ui/Board.tsx';
import { Spotlight } from './ui/Spotlight.tsx';
import { boxOpen } from './ui/box.ts';
import { joinAt, joinPlan } from './core/join.ts';
import { bestSite, getOD } from './core/evaluate.ts';
import { busiest } from './core/demand.ts';
import { paramsOf } from './core/params.ts';
import { fillHint, lessonStep, HINTS, replayable, TOUR, type Hint, type Now } from './data/hints.ts';
import { adopt, cityNow, download, jointTrust, keepLine, keepSum, learned, linkTrust, mayAdopt, pickFile, systemNow, type Progress } from './ui/save.ts';
import { prepareCut } from './core/cut.ts';
import { sudden } from './data/events.ts';
import { Poster } from './ui/Poster.tsx';
import { most, places, prepare, simulate, timed } from './core/surge.ts';
import { forksOf, leavesOf, onRoute, parentOf, slowOnly } from './core/route.ts';
import { gateOf } from './core/gate.ts';
import { Feed, SurgeCard, SurgePanel, SurgeStats, type Record1 } from './ui/Surge.tsx';
import { Graduate, Pay, SurgeStation, SurgeStatus } from './ui/SurgeStatus.tsx';
import { PlatformView } from './ui/Platform.tsx';
import { DwellInfo, Effect, SectionInfo, StationInfo, TrainInfo } from './ui/Cards.tsx';
import { Clock, ClockPanel, Fall, PlayButton, Popover, RateButton, useClash, type Burst } from './ui/Chrome.tsx';
import { useSurge, type Kept } from './ui/useSurge.ts';
import { calm, changeFlow, finishRush, hourNow, live, playingNow, restartFlow, rushing, setDay, setFilm as setClockFilm, setHour, setPlaying, setWalking, useHour, usePlaying } from './ui/clock.ts';
import { DayStrip, type Crowd } from './ui/DayStrip.tsx';
import { crowd, isMuted, play, setMuted } from './ui/sound.ts';
import { LineView, type Mode, type Pick, type Strip, midOf } from './ui/LineView.tsx';
import { hidden, lookTo, NARROW } from './ui/shape.ts';
import { NetView } from './ui/NetView.tsx';
import { Meets } from './ui/Meets.tsx';
import { Funds, LongTrains, SectionGear, Signals } from './ui/Hardware.tsx';
import { PeriodPanel, ServicePanel } from './ui/Services.tsx';
import { withService } from './core/services.ts';
import { useDock } from './ui/Dock.ts';
import { useFollow } from './ui/useFollow.ts';
import { useAdvice, useDay, useEvaluation, useReference, useStagger, type Evaluated } from './ui/useEvaluation.ts';
import { AIRY, AMBIENT, FOLK, LAYOUT, readPref, savePref } from './ui/prefs.ts';
import { useLine, useTheme } from './ui/line.ts';
import { JOINTS_EVENTS } from './data/joint.ts';
import { built as builtLines, lineDone, opens, playable, roomOf, sumOf } from './ui/city.ts';
import { judgeLink, THRU, type Through } from './core/through.ts';
import { JunctionItem, JunctionPanel, lineState, ThruRow } from './ui/Junction.tsx';
import type { JunctionProp } from './ui/junctionProp.ts';
import { toggleThru } from './ui/through.ts';
import { useBefore, useJunction } from './ui/useJunction.ts';
import { LINES } from './data/lines/index.ts';
import { LineList } from './ui/LineList.tsx';
import { fmt, num } from './ui/text.ts';

const MODES: { id: Mode; name: string; en: string; icon: ReactNode }[] = [
  { id: 'route', name: '路線', en: 'Route', icon: <RouteIcon /> }, { id: 'system', name: '運行系統', en: 'Services', icon: <SystemIcon /> }, { id: 'hard', name: '軌道', en: 'Tracks', icon: <HardIcon /> },
];
/** 改動直通車時，在復原紀錄裡留一筆內容相同的班表，記著改動前的直通車。換到別條線後就不再能復原，回來時略過這些記號 */
const THRU_PAST = new WeakMap<Plan, Through | null>();
const unmarked = (h: Plan[]) => { const own = h.filter((p) => !THRU_PAST.has(p)); return own.length ? own : h.slice(-1); };
/** 【完成整條線後，隔多久打開停車案內圖】毫秒：先看得到達成的數字 */ const TROPHY = 2200;
const query = new URLSearchParams(location.search), view = query.get('view'), /** 測試用：工具、額度與跨線橫渡線全部開放 */ FREE = query.get('tools') === 'all';
type Pop = (Pick | { kind: 'junction' } | { kind: 'clock' } | { kind: 'menu' } | { kind: 'goals' } | { kind: 'guide' } | { kind: 'lines' } | { kind: 'surge'; id: string }) & { rect: DOMRect };
/** 達成目標時的比較，數字取自達成前後兩版班表 */
/** 動工前的結果，用來和動工後比較；at 是哪一站、哪一段或全線 */
interface Built { at: string; from: Result }
interface Win { from: number; to: number; gains: string[]; /** 增加多少額度 */ pay: number; extra: string[]; duo: boolean; /** 因此開放了什麼 */ opened: string[] }
/** 某個時段的判定；同一份結果只算一次 */
const verdicts = new WeakMap<Evaluated, Verdict>();
const verdictIn = (def: LineDef, id: PeriodId, e: Evaluated | null) => { if (!e) return null; let v = verdicts.get(e); if (!v) verdicts.set(e, v = judge(def.lineOf(id), def.levelOf(id), e.plan, e.result)); return v; };
/** 蓋好待避線後第一次超車：先看它發生，再說達成了什麼。back 是播完要回去的畫面 */
interface Film { plan: Plan; flow: Flow; over: Overtake; back: { mode: Mode; diagram: boolean; net: boolean; playing: boolean } }
/** 路線上實際行駛的一版：每個小時一份 */
interface Good { e: Evaluated; flow: Flow | null }

/** 這次開啟後，每條線離開時的樣子；換回來時接著用 */
interface Session { history: Plan[]; scroll: [number, number]; kept: Record<string, Kept>; selected: string }
const sessions = new Map<LineId, Session>();
export const forget = (id: LineId) => { sessions.delete(id); };
/** 換路線時檢視不變：在運行系統切過去，還是運行系統 */
const lens = { mode: (MODES.some((m) => m.id === view) ? view : 'route') as Mode, diagram: view === 'diagram' };
let started = false;

interface Props {
  /** 換過來之前選著的車站；這條線也有這一站時繼續選著 */ focus?: string;
  /** 回到主選單、選擇路線 */ onHome: () => void; onCity: () => void;
  /** 換到另一條路線；station 是正在看的車站 */ onSwitch: (id: LineId, station?: string) => void;
  /** 這條線從頭開始 */ onRestart: () => void;
  /** 把目前的班表複製進沙盒 */ onBox: (plan: Plan) => void;
}

export function Game({ focus, onHome, onCity, onSwitch, onRestart, onBox }: Props) {
  const def = useLine(), { line, lineAt, lineOf, level, pm: evening, levelOf, course, events: ALL_EVENTS, surges: EVENTS, emergency, tutorial } = def;
  const theme = useTheme(), sys = systemNow(), [poster, setPoster] = useState(query.has('poster'));
  /** 車種的說法：臺北各線共用，其他系統用自己的名稱 */ const term = (t: 'full' | 'short' | 'express') => (sys.id === 'taipei' ? { full: '全程車', short: '區間車', express: '快車' }[t] : def.templates[t].name);
  const name = (i: number) => line.stations[i].name, verdictOf = (id: PeriodId, e: Evaluated | null) => verdictIn(def, id, e), points = (best: number, records: Record<string, Record1>, extra: string[]) => earned(course, best, Object.values(records).map((r) => r.grade), extra.length);
  const MORNING = level.goals.length, ALL = course.goals.length;
  /** 坐車時間的目標在頁尾只寫目的地 */ const farName = `到${level.far.label.split('到').at(-1)!.trim()}`;
  const unit = unitOf(line), goalName = (k: number) => {
    const g = course.goals[k], old = k && k !== MORNING ? course.goals[k - 1] : undefined, lead = g.wait ? `${g.wait} 分` : `${g.peak}%`, spare = g.reserve ? `・留 ${g.reserve}` : '';
    if (k >= MORNING) return `傍晚 ${lead}${MORNING + 1 === ALL ? spare : ''}`;
    // 混雜率（或等車）和預備車、坐車時間同時變嚴時，兩個都寫出來
    if (g.joined && !old?.joined) return `接${def.branch}`;
    if (g.reserve) return (g.wait ? g.wait < (old?.wait ?? Infinity) : g.peak < (old?.peak ?? Infinity)) ? `${lead}${spare}` : `預備車 ${g.reserve} ${unit}`;
    return g.wait ? `轉乘 ${lead}` : g.far && g.far !== old?.far ? `${g.peak < (old?.peak ?? Infinity) ? `${lead}・` : ''}${farName} ${g.far} 分` : lead;
  };
  const goalText = (k: number) => { const g = course.goals[k]; return `${g.joined && !course.goals[k - 1]?.joined ? `接上${def.branch}，` : ''}${g.wait ? `轉乘平均等 ${g.wait} 分內` : `${g.peak}% 以下`}${g.far ? `，${level.far.label} ${g.far} 分內` : ''}${g.reserve ? `，留 ${g.reserve} ${unit}預備車` : ''}`; };
  /** 尖峰方向的人在哪一站搭上第 k 個區間 */ const boards = (k: number) => (line.peakDir > 0 ? parentOf(line, k + 1) : k + 1);
  /** 人往哪裡去的說法 */ const toward = (d: Dir) => def.ways[d > 0 ? 0 : 1];
  const [saved] = useState(() => cityNow().lines[def.id]), [session] = useState(() => sessions.get(def.id));
  const [history, setHistory] = useState<Plan[]>(() => unmarked(session?.history ?? [saved?.plan ?? level.start]));
  const plan = history.at(-1)!;
  const [mode, setMode] = useState<Mode>(lens.mode);
  const [diagram, setDiagram] = useState(lens.diagram);
  const [dir, setDir] = useState<Dir>(() => def.dirs[periodAt(hourNow()).id]);
  const [showCrowd, setShowCrowd] = useState(true);
  const [strip, setStrip] = useState<Strip>('crowd');
  const [selected, setSelected] = useState(session?.selected ?? plan.services[0]?.id ?? '');
  const [pop, setPop] = useState<Pop | null>(null);
  const [width, setWidth] = useState(1200), [tall, setTall] = useState(500), [built, setBuilt] = useState<Built | null>(null), [folk, setFolk] = useState(() => readPref(FOLK, false));
  const main = useRef<HTMLElement>(null), opener = useRef<HTMLElement | SVGElement | null>(null);
  const [best, setBest] = useState(saved?.best ?? 0);
  const cross = useJunction(def, best >= ALL, FREE, (old) => { setWin(null); setHistory((h) => { const mark = { ...h.at(-1)! }; THRU_PAST.set(mark, old); return [...h.slice(-60), mark]; }); }, () => setHistory(unmarked)), crossNow = useRef(cross), through = cross?.through ?? null, dues = cross?.link.built ? cross.j.cost[cross.side] : 0;
  crossNow.current = cross;
  const hour = useHour(), period = periodAt(hour), cur = lineAt(hour), day = useDay(plan, hour, cross?.job), error = day.error;
  /** 四個時段目前的結果；fresh 是這一版已經算好的，沒有就是 null */
  const amNew = day.fresh('am'), pmNew = day.fresh('pm'), am = day.view('am'), pm = day.view('pm');
  /** part 是正在看的時段，編排與檢查都看它；shown 是正在看的那個小時 */
  const part = day.view(period.id), shown = day.view(slotOf(hour)) ?? part, partPlan = part?.src ?? planAt(day.plan, period.id);
  const pending = !amNew || !day.fresh(period.id) || !day.fresh(slotOf(hour));
  const [all, setAll] = useState(saved?.all || query.get('tools') === 'all'), [lean, setLean] = useState<number | null>(saved?.lean ?? null);
  const [extra, setExtra] = useState<string[]>(saved?.extra ?? []), [duo, setDuo] = useState(saved?.duo ?? false), [fewest, setFewest] = useState<number | null>(saved?.fewest ?? null);
  const [win, setWin] = useState<Win | null>(null), [wave, setWave] = useState(false), winNow = useRef(win); winNow.current = win; const /** 正在播放的超車 */ [film, setFilm] = useState<Film | null>(null), filmed = useRef<Plan | null>(null), [timing, setTiming] = useState<string | null>(null), [quiet, setQuiet] = useState(isMuted());
  const [hint, setHint] = useState<Hint | null>(null), [told, setTold] = useState(new Set(saved?.told)), [guided, setGuided] = useState(saved?.guide ?? true), [note, setNote] = useState(saved?.moved ? '客流改成真實的一整天，目標也重新訂過。原本的班表與設施都帶過來了，疏運要重新挑戰。' : saved?.news === 'joined' ? `${def.branch}接上了。班表多了從品川直達機場的車，它會和本線的車搶軌道。也可以改開只在支線來回的車：不搶軌道，但乘客要換車。` : saved?.news === 'merged' ? `${def.branch}併進${line.name}了。目標與星星都保留，班表換成新的，額度也空出來了。` : '');
  const base = useRef<Shot | null>(null), [held, setHeld] = useState<Evaluated | null>(null), running = useRef(false), /** 慶祝多久（毫秒） */ show = useRef(3900), good = useRef(new Map<number, Good>()), wish = useRef<PeriodId | null>(null);
  /** 沉浸畫面與站內音效：只是畫面偏好 */
  const [airy, setAiry] = useState(() => readPref(AIRY, true)), [ambient, setAmbient] = useState(() => readPref(AMBIENT, false)), [idle, setIdle] = useState(false), /** 慶祝時切到路線檢視，結束後回到原本的畫面 */ back = useRef<{ mode: Mode; diagram: boolean } | null>(null);
  const [records, setRecords] = useState<Record<string, Record1>>(saved?.records ?? {}), [fresh, setFresh] = useState<{ tools: typeof UNLOCKS; points: number; /** 緊急事件剛出現 */ alarm: boolean; opened: string[] } | null>(null);
  /** 每件疏運各自的臨時班表與派車安排，離開後仍記得。平常班表不受影響 */
  const [temps, setTemps] = useState<Record<string, Service[]>>(saved?.temps ?? {}), kept = useRef<Record<string, Kept>>(session?.kept ?? {}), [desk, setDesk] = useState<'track' | 'table'>('track'), /** 進行中看月台還是軌道 */ [look, setLook] = useState<'platform' | 'track'>('platform');
  const { ev, start: enterSurge, stop: leaveSurge, rebase, acts } = useSurge((e, grade, used) => {
    const old = records[e.id], next = !old || grade > old.grade || (grade === old.grade && used < old.used) ? { ...records, [e.id]: { grade, used } } : records, count = (l: typeof records) => Object.keys(l).length;
    const pay = all ? 0 : points(best, next, extra) - points(best, records, extra);
    setRecords(next);
    setFresh({ tools: all || !tutorial ? [] : newTools({ best, surges: surges }, { best, surges: count(next) }), points: pay, opened: opens(def.id, pay, false), alarm: !!emergency && surges < emergency.after && count(next) >= emergency.after });
  });
  /** 進來時還沒結束新手教學 */ const [novice] = useState(() => tutorial && !learned());
  const surges = Object.keys(records).length, surged = surges > 0, /** 慶祝之前先不透露新工具 */ known = wave && win ? win.from : best, /** 新手教學：快車開得成就接疏運，不必先做完前四級 */ ripe = !!novice && !surged && known >= 1 && plan.services.some((s) => s.id.startsWith('express')) && !!am && !verdictOf('am', am)?.blocked,
    tools = useMemo(() => { const l = toolsAt(known, all || !tutorial, surges); if (ripe) l.add('surge'); return l; }, [known, all, tutorial, surges, ripe]);
  /** 建設額度：全部開放時給滿 */
  const trust = all ? mostTrust(course, ALL_EVENTS.length) : points(best, records, extra) + jointTrust(def.id) + linkTrust(def.id), spent = spentOn(line, level.start.hardware, plan.hardware) + dues, left = trust - spent;
  /** 第一件完成後，開放其他形狀的疏運 */
  const events = useMemo(() => (tools.has('surge') && (tutorial || all || known >= SURGE_AT) ? [...EVENTS.filter((_, k) => k === 0 || surged || all), ...(emergency && (surges >= emergency.after || all) ? [emergency] : [])] : []), [tools, tutorial, known >= SURGE_AT, surged, surges, all]); // eslint-disable-line react-hooks/exhaustive-deps

  /** replace：併入上一步，拖動排序時只留一筆復原紀錄 */
  const edit = useCallback((fn: (p: Plan) => Plan, replace = false) => { setWin(null); setHistory((h) => { const next = fn(h.at(-1)!); return next === h.at(-1) ? h : [...(replace && h.length > 1 ? h.slice(0, -1) : h.slice(-60)), next]; }); }, []);
  const inEvent = useRef(false);
  inEvent.current = !!ev;
  /** 復原前先看額度：拆設施騰出來的額度可能已經拿去蓋橫渡線 */
  const purse = useRef({ trust, dues }); purse.current = { trust, dues };
  const undo = useCallback(() => {
    if (inEvent.current) return;
    const { history: h } = past.current, cost = (p: Plan) => spentOn(line, level.start.hardware, p.hardware), last = h.at(-2);
    if (last && cost(last) > cost(h.at(-1)!) && cost(last) + purse.current.dues > purse.current.trust) { setNote(`${FUND.name}不夠，不能復原。要先拆掉跨線橫渡線，才放得回上一步的設施。`); return; }
    const old = h.length > 1 ? THRU_PAST.get(h.at(-1)!) : undefined;
    if (old !== undefined) crossNow.current?.restore(old);
    setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
  }, []);
  /** 畫面上的車種依時段而不同，所以用代號找，不用順序 */
  const tapStop = useCallback((k: number, i: number) => {
    const { id } = partPlan.services[k];
    setSelected(id);
    play('tap');
    if (id === THRU) { const c = crossNow.current; c?.change((t) => toggleThru(c.j, c.side, t, line, i)); return; }
    edit((p) => { const old = p.services.find((s) => s.id === id)!, next = toggleStop(old, i, line); return next === old ? p : { ...p, services: p.services.map((s) => (s === old ? next : s)) }; });
  }, [partPlan, edit]);
  /** 點路線圖上的「快」「慢」：這種車在那一段換軌道 */
  const tapLane = useCallback((k: number, stations: number[], fast: boolean) => { const { id } = partPlan.services[k]; setSelected(id); play('tap'); edit((p) => ({ ...p, services: p.services.map((s) => (s.id === id ? setLane(s, stations, fast, line, p.hardware.platform) : s)) })); }, [partPlan, edit]);
  const setDwell = (id: string, at: number[], sec: number) => edit((p) => ({ ...p, services: p.services.map((s) => (s.id !== id ? s : { ...s, dwell: { ...s.dwell, ...Object.fromEntries(at.map((i) => [i, sec])) } })) }));
  const addService = (type: Template) => { const { id } = withService(def, plan, type); edit((p) => withService(def, p, type).plan); setSelected(id); };
  /** 手動停太短的站改回自動，由系統設為足夠的秒數 */
  const fillDwell = useCallback(() => {
    if (!part) return;
    const bad = shortDwells(part.plan, part.result).map((x) => `${part.plan.services[x.service].id}:${x.station}`);
    edit((p) => ({ ...p, services: p.services.map((s) => ({ ...s, dwell: Object.fromEntries(Object.entries(s.dwell ?? {}).filter(([i]) => !bad.includes(`${s.id}:${i}`))) })) }));
  }, [part, edit]);
  const autoDwell = (id: string, i: number) => edit((p) => ({ ...p, services: p.services.map((s) => { if (s.id !== id) return s; const dwell = { ...s.dwell }; delete dwell[i]; return { ...s, dwell }; }) }));
  /** 額度不夠時不動工 */
  const build = (fn: (h: Hardware) => Hardware) => { play('build'); if (part && !pending) setBuilt({ at: pop && 'i' in pop ? `${pop.kind}${pop.i}` : 'line', from: part.result }); edit((p) => { const hardware = fn(p.hardware), cost = spentOn(line, level.start.hardware, hardware); return hardware === p.hardware || (cost > trust - dues && cost > spentOn(line, level.start.hardware, p.hardware)) ? p : { ...p, hardware }; }); };
  const flick = (l: number[], i: number) => (l.includes(i) ? l.filter((x) => x !== i) : [...l, i].sort((a, b) => a - b));
  /** 拆掉待避線時，多月台一起拆 */
  const togglePassing = (i: number) => build((h) => ({ ...h, passing: flick(h.passing, i), platform: h.platform.filter((x) => x !== i) }));
  const togglePlatform = (i: number) => build((h) => (h.passing.includes(i) || slowOnly(line, i) ? { ...h, platform: flick(h.platform, i) } : h));
  const toggleQuad = (i: number) => build((h) => ({ ...h, quad: flick(h.quad, i) }));
  const toggleLong = () => build((h) => ({ ...h, long: !h.long }));
  const toggleSignal = () => build((h) => { const { signal, ...rest } = h; return signal ? rest : { ...h, signal: true }; });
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
  const hidePop = useCallback(() => setPop(null), []);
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

  const open = useCallback((p: Pick | { kind: 'clock' | 'menu' | 'goals' | 'guide' | 'lines' | 'junction' } | { kind: 'surge'; id: string }, el: Element, rect?: DOMRect) => {
    opener.current = el as HTMLElement; setBuilt(null);
    setPop((old) => (old && old.kind === p.kind && !('i' in p) && !('id' in p) ? null : ({ ...p, rect: rect ?? el.getBoundingClientRect() } as Pop)));
  }, []);
  const [net, setNet] = useState(() => readPref(LAYOUT, false));
  const swapLayout = useRef(() => {});
  swapLayout.current = () => { if (inEvent.current || diagram) return; play('tap'); setPop(null); savePref(LAYOUT, !net); setNet(!net); main.current!.scrollTop = 0; };
  const go = (m: Mode) => { back.current = null; setMode(m); setDiagram(false); setPop(null); };
  /** 疏運進行中鎖定在這條線 */
  const switchTo = (id: LineId) => { if (id !== def.id && !inEvent.current) { setHint(null); onSwitch(id, pop?.kind === 'station' ? name(pop.i) : undefined); } };
  /** 共用軌道的線：正在看開往哪一站的那一條，null 是全部一起看。只影響畫面，不影響班表 */
  const [gaze, setGaze] = useState<number | null>(null), route = ev ? undefined : def.routes?.find((r) => r.end === gaze);
  const watch = (end: number | null) => { play('tap'); setPop(null); setGaze(end); const own = end !== null && plan.services.find((s) => onRoute(line, s, end)); if (own) setSelected(own.id); };
  const step = useRef<(by: 1 | -1) => void>(() => {});
  step.current = (by) => {
    if (def.routes) { const l = [null, ...def.routes.map((r) => r.end)], next = l[l.indexOf(gaze) + by]; if (next !== undefined) { watch(next); return; } }
    const l = playable(), id = l[l.indexOf(def.id) + by]; if (id) switchTo(id); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || inEvent.current || (e.target as Element).closest?.('input,select,textarea,.grip,[role=slider],.pop')) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step.current(e.key === 'ArrowUp' ? -1 : 1); }
      else if (e.key === 'm' || e.key === 'M') swapLayout.current();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  /** 平行排列時，上下相鄰的路線。高度不夠就先不顯示，用鍵盤或清單切換 */
  const beside = useMemo(() => { const l = playable(), k = l.indexOf(def.id); return tall >= 420 && !(mode === 'system' && (width < 700 || (day.plan.services.length > 2 && tall < 700))) ? { up: l[k - 1], down: l[k + 1], onLine: (id: LineId) => step.current(l.indexOf(id) < k ? -1 : 1) } : {}; }, [def, tall >= 420, tall < 700, width < 700, mode, day.plan.services.length > 2]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 編排班表時停在時段的代表小時；進來時先看要處理的時段 */
  const editing = mode !== 'route' || diagram;
  useLayoutEffect(() => {
    if (!editing || inEvent.current) return;
    const here = periodAt(hourNow()).id, id = wish.current === here ? here : best < MORNING ? 'am' : best < ALL ? 'pm' : here;
    wish.current = null;
    setHour(periodOf(id).hour);
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 換到別的小時或時段 */
  /** 看轉乘的路線在運行系統檢視要畫出每班車對得準不準，混雜率與相鄰路線先收起來 */ const meeting = !!def.meets && mode === 'system';
  /** 中途能掉頭的站 */ const spots = useMemo(() => [...new Set([...turnSpots(line, plan.hardware, 'from'), ...turnSpots(line, plan.hardware, 'to')])].sort((a, b) => a - b), [line, plan.hardware]);
  /** 路線圖下方的面板要留多高 */
  const below = meeting ? 400 : mode === 'system' || ev ? (width > 1680 ? 100 + 53 * Math.min(4, day.plan.services.length) : 76 + 44 * Math.min(4, day.plan.services.length)) : mode === 'hard' ? (tools.has('works') ? 190 : 110) : 0;
  const around = useMemo(() => { const open = playable(), built = builtLines(); return { others: open.filter((id) => id !== def.id), locked: built.filter((id) => !open.includes(id)), pale: systemNow().order.filter((id) => !built.includes(id)) }; }, [def]);
  const visit = useCallback((h: number) => { wish.current = periodAt(h).id; setHour(h); setPop(null); }, []);
  const tuneAt = (id: PeriodId) => { visit(periodOf(id).hour); go('system'); };
  // 傍晚的人潮反過來，方向跟著換
  const turned = useRef(period.id);
  useEffect(() => { if (turned.current !== period.id) { turned.current = period.id; setDir(def.dirs[period.id]); } }, [period, def]);

  const learn = (id: string) => setTold((l) => (l.has(id) ? l : new Set([...l, id])));
  const flip = () => { learn('direction'); play('tap'); setDir(-dir as Dir); };

  /** 撞線的提示分兩步：先只標撞線的地方；玩家改過一次還是撞線，或自己按了「給我提示」，才列出候選站 */
  const [stuckAt, setStuckAt] = useState<{ first: Plan; asked: boolean } | null>(null), clue = !!stuckAt && (stuckAt.asked || stuckAt.first !== plan);
  const amV = verdictOf('am', am), pmV = verdictOf('pm', pm), partV = verdictOf(period.id, part);
  /** 整天的判定：早尖峰五級都成立，才接著看晚尖峰 */
  const verdict = useMemo(() => (amV ? judgeDay(amV, pmV, level) : null), [amV, pmV]);
  const blocked = Object.fromEntries(PERIODS.map((p) => [p.id, !!verdictOf(p.id, day.view(p.id))?.blocked])) as Record<PeriodId, boolean>;
  /** 要先處理哪個時段：早尖峰最優先；晚尖峰有要求以後才提醒其他時段 */
  const trouble: PeriodId | null = blocked.am ? 'am' : known < MORNING && !all ? null : (['pm', 'noon', 'night'] as const).find((id) => blocked[id]) ?? null;
  const advice = useAdvice(part, period.id, partV?.blocked === 'conflict' && trouble === period.id && tools.has('express') && !through, left);
  /** 新手教學：到完成第一件疏運為止。不顯示提示條與候選站，下一步直接照亮要按的地方。關掉引導的人照舊看提示條 */
  const lesson = !!novice && guided && !all && !surged && best < ALL;
  /** 待避線的候選站：買得起時才標在路線圖上，讓玩家比較後自己選 */
  const found = useMemo(() => (!pending && advice && !(advice.left === 0 && advice.cost > left) ? advice.sites.filter((s) => s.cost <= left) : []), [pending, advice, left]), /** 解得開撞線的候選站。新手教學挑最不擠的，之後省車才有餘裕 */ lit = bestSite(lesson ? found.map((s) => ({ ...s, cost: 0 })) : found), sites = lesson || !clue ? [] : found;
  useEffect(() => { if (!pending && partV) setStuckAt((s) => (partV.blocked !== 'conflict' ? null : s ?? { first: plan, asked: false })); }, [pending, partV?.blocked, plan]);

  /** 隧道一小時過得了的班次；排得比它多時，不建議自動錯開 */
  const gate = part ? gateOf(def, part.plan) : null, jammed = !!gate && gate.used > gate.max;
  /** 自動錯開：只排早尖峰。said 是上次按下的結果，班表一改就不再顯示 */
  const canStagger = tools.has('times') && period.id === 'am' && !through && !def.meets && !pending && partV?.blocked === 'conflict' && !jammed, [said, setSaid] = useState<{ for: Plan; text: string } | null>(null);
  const spread = useStagger(canStagger ? part : null, 'am', (v) => {
    const old = part?.result.conflicts.length ?? 0;
    /** 班表那一塊沒開著時，寫在狀態列 */
    const tell = (p: Plan, text: string) => { setSaid({ for: p, text }); if (mode !== 'system' || diagram) setNote(text); };
    if (!v) { tell(plan, '錯不開，出發時刻怎麼調都還會撞線。換一個班距，或蓋待避線讓慢車先讓開。'); return; }
    const next = { ...plan, services: v.services };
    play('goal'); edit((p) => (p === plan ? next : p));
    tell(next, `把${v.name}每 ${v.group} 班中的${v.group > 2 ? '後兩班' : '第二班'}提早出發，最多早 ${v.by < 60 ? `${v.by} 秒` : `${v.by / 60} 分`}。撞線從 ${old} 處${v.left ? `減到 ${v.left} 處，剩下的要換班距或蓋待避線` : '變成 0 處'}。`);
  });
  const knock = said?.for === plan ? said.text : null;

  const flowOf = useCallback((h: number) => { const g = good.current.get(h); return g ? (g.flow ??= makeFlow(lineAt(h), g.e.plan, g.e.result)) : null; }, []);
  useLayoutEffect(() => setDay(flowOf, (h) => { const g = good.current.get(h); return !!g && crowdOf(g.e.result) >= BUSY; }), [flowOf]);
  /** 算好幾格就更新一次；每一格都只在內容改變時才換 */
  const ready0 = HOURS.map((h) => day.fresh(slotOf(h)));
  /** 新班表算好後：能成立的才上路，並在第一次達成目標時慶祝 */
  useLayoutEffect(() => {
    const v = verdictOf('am', amNew);
    if (amNew && !plan.services.length && !live.flow?.idle && !running.current) restartFlow(makeFlow(line, day.plan, amNew.result), 24 * 60);
    if (!amNew || !v || v.blocked || (v.achieved >= MORNING && !pmNew)) return; // 早尖峰還不能開時，整天都照上一版
    const now = judgeDay(v, verdictOf('pm', pmNew), level), r = amNew.result, fleet = r.fleet, cost = spentOn(line, level.start.hardware, plan.hardware), old = flowOf(PERIODS[0].hour), pick = (h: number) => good.current.get(h)?.e ?? null;
    const put = () => HOURS.forEach((h, k) => { const e = ready0[k], g = good.current.get(h); if (e && g?.e.result !== e.result && (!g || !verdictOf(periodAt(h).id, day.fresh(periodAt(h).id))?.blocked)) good.current.set(h, { e, flow: null }); });
    const shot = () => snapshot(def, r, makeFlow(line, amNew.plan, r), amNew.plan);
    if (!running.current) {
      put();
      const flow = flowOf(hour), el = main.current!;
      if (!flow) return;
      running.current = true; base.current = shot();
      if (live.flow?.idle) { started = true; setPlaying(!calm); changeFlow(flow, 300, 2600); } // 第一班車把等著的人載走
      else if (started) restartFlow(flow); else { started = true; restartFlow(flow, 24 * 60); setPlaying(!calm); }
      const at = focus === undefined ? -1 : line.stations.findIndex((s) => s.name === focus);
      if (at < 0 && session) el.scrollTo(...session.scroll); else lookTo(el, at < 0 ? (line.parent && el.clientWidth < 900 ? forksOf(line)[0] : (r.peak?.section ?? 0) + 1) : at, { center: true });
      if (at >= 0) { const st = el.querySelector(`.st[aria-label="${focus}"],.hit[aria-label="${focus}設備"]`); if (st) open({ kind: 'station', i: at }, st); }
      if (now.achieved > best) setBest(now.achieved);
      return;
    }
    // 新蓋的待避線讓快車追過慢車：每條線第一次時播給玩家看，播完再回到這裡
    if (film) return;
    const loops = good.current.get(PERIODS[0].hour)?.e.plan.hardware.passing;
    if (loops && !calm && !through && filmed.current !== plan && !told.has('overtake') && period.id === 'am' && !inEvent.current) {
      const flow = makeFlow(line, amNew.plan, r), over = plan.hardware.passing.filter((i) => !loops.includes(i)).map((i) => overtakeAt(flow, i, line.peakDir)).find((x) => x);
      if (over) { setFilm({ plan, flow, over, back: { mode, diagram, net, playing: playingNow() } }); setMode('hard'); setDiagram(false); setNet(false); setPop(null); setHint(null); return; }
    }
    const top = Math.max(best, now.achieved), met = top >= ALL ? extrasMet(level, v, r) : [];
    // 直通車的車輛由兩條線分擔，不列入這條線的最少用車紀錄
    if (v.achieved >= 2 && !through) setLean((x) => Math.min(x ?? 99, fleet));
    if (now.achieved >= ALL && !through) setFewest((x) => Math.min(x ?? 99, cost));
    const add = best >= ALL ? met.filter((x) => !extra.includes(x)) : [], both = !duo && best >= ALL && met.length > 1, more = points(top, records, [...extra, ...add]) - points(best, records, extra);
    // 剛完成整條線，順便也做到進階要求：併進同一則，不蓋掉完成的訊息
    if (add.length && winNow.current && winNow.current.to > winNow.current.from) { put(); setExtra((l) => [...l, ...add]); if (both) setDuo(true); setWin((w) => w && { ...w, extra: [...w.extra, ...add], duo: w.duo || both, pay: w.pay + (all ? 0 : more) }); return; }
    if (now.achieved <= best && !add.length && !both) { put(); const flow = flowOf(hourNow()); if (flow && flow !== live.flow) changeFlow(flow, 0, 2600); return; }
    // 在達成目標的那個時段慶祝：先回到舊班表的那一小時，再換上新班表
    const at = periodOf(best >= MORNING && best < ALL ? 'pm' : 'am').hour, before = pick(at), mine = shot();
    if (old) setHour(at);
    put();
    const flow = flowOf(at) ?? flowOf(PERIODS[0].hour)!;
    setWin({ from: best, to: top, gains: [...compare(def, base.current!, mine, Math.min(best, MORNING), Math.min(top, MORNING)), ...evenings(def, plan, pmNew, best, top)], pay: all ? 0 : more, extra: add, duo: both, opened: opens(def.id, all ? 0 : more, best < ALL && top >= ALL) });
    setExtra((l) => [...l, ...add]); if (both) setDuo(true);
    setBest(top);
    // 舊班表本來就沒有人上不了車時，月台沒有東西可看：留在原本的畫面，看格子變色就好
    const calmer = !tutorial && base.current!.stuck < 50 && top < ALL;
    show.current = calmer ? 1700 : 3900;
    base.current = mine;
    if (!calmer && airy && (mode !== 'route' || diagram)) { back.current = { mode, diagram }; setMode('route'); setDiagram(false); setPop(null); main.current!.scrollTop = 0; }
    if (calm) { play('goal'); changeFlow(flow, 0, 0); return; }
    setWave(true); setHeld(before);
    changeFlow(flow, calmer ? 200 : 500, calmer ? 1500 : 3400);
    setTimeout(() => play('clear'), calmer ? 200 : 500);
    // best 只在這裡更新，不需要因它改變而重跑
  }, [...ready0, film]); // eslint-disable-line react-hooks/exhaustive-deps
  const cutFilm = useCallback((f: Film) => {
    filmed.current = f.plan; setClockFilm(0); setPlaying(f.back.playing); learn('overtake');
    const old = good.current.get(hourNow()); // 從原本的班表接著走，達成時才看得到人潮散去
    if (old) restartFlow(old.flow ??= makeFlow(lineAt(hourNow()), old.e.plan, old.e.result));
    setMode(f.back.mode); setDiagram(f.back.diagram); setNet(f.back.net); setFilm(null);
  }, [lineAt]);
  useEffect(() => () => setClockFilm(0), []);
  useEffect(() => {
    if (!wave) return;
    const skip = () => { finishRush(); setWave(false); setHeld(null); play('goal'); }, id = setTimeout(skip, show.current);
    addEventListener('pointerdown', skip); addEventListener('keydown', skip);
    return () => { clearTimeout(id); removeEventListener('pointerdown', skip); removeEventListener('keydown', skip); };
  }, [wave]);
  useEffect(() => {
    const at = shown?.result.peak;
    live.onArrive = (d, i) => { if (!inEvent.current && at && d === cur.peakDir && i === boards(at.section) && !rushing()) play('train'); };
    return () => { live.onArrive = null; };
  }, [shown]);

  // ---- 沉浸的路線檢視：達成第一個目標後才開始，開場仍要看得到目標與下一步 ----
  const still = airy && mode === 'route' && !diagram && !ev && known >= 1, moving = usePlaying();
  const resume = () => { const b = back.current; back.current = null; /* 教學的第 1 級：留在路線看混雜率降下來，再由玩家自己切回運行系統 */ if (b && !(lesson && win?.to === 1)) { setMode(b.mode); setDiagram(b.diagram); } };
  const restful = still && best >= ALL && moving && !pop && !hint && !win && !wave && !note && !trouble;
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
  const ear = pop?.kind === 'station' ? pop.i : shown?.result.peak ? boards(shown.result.peak.section) : 0;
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
  const job = (ev ? ALL_EVENTS.find((e) => e.id === ev.base.event.id)! : target), own = job && !sudden(job) ? temps[job.id] : undefined, jobAt: PeriodId = job ? eventPeriod(job) : 'am';
  /** 快車每站都停會撞線的那份平常班表：疏運時就照平常的停靠站，平常開得了的班表一定進得了疏運 */
  const [strict, setStrict] = useState<Plan | null>(null), asIs = strict === plan;
  /** 這件疏運當時的班表；快車預設每站都停，預備車才排得進去 */
  const usual = useMemo(() => (job && !job.cut ? (asIs ? planAt(plan, eventPeriod(job)) : eventPlan(plan, job)) : null), [job, plan, asIs]);
  /** 臨時班表用目前的硬體。平常班表已經刪掉的車種跟著拿掉；起訖站改過的，以平常班表為準 */
  const temp = useMemo((): Plan | null => own ? { hardware: plan.hardware, services: own.flatMap((s) => { const v = usual!.services.find((x) => x.id === s.id); return !v ? [] : v.from === s.from && v.to === s.to ? { ...s, name: v.name, color: v.color } : v; }) } : null, [own, plan, usual]);
  const normal = useEvaluation(usual, jobAt), trial = useEvaluation(temp, jobAt), kept0 = asIs && job && !through ? day.fresh(jobAt) : null;
  /** 疏運時直通車停開，預備車也要用路線自己的班表算 */
  const cutPlan = useMemo(() => (job?.cut && through ? planAt(plan, 'pm') : null), [job, through, plan]), alone = useEvaluation(cutPlan, 'pm'), pmOwn = through ? (alone.pending ? null : alone.current) : pmNew;
  /** 有一段不能通車時改開固定的班表，只從平常班表算出有幾組預備車 */
  const cutNow = useMemo(() => (job?.cut && pmOwn ? prepareCut(def, job, plan, pmOwn.result) : null), [def, job, plan, pmOwn]);
  /** 沒有臨時班表時的結果；臨時班表也要靠它決定散場時刻 */
  const usual0 = kept0 ?? normal.current, waiting0 = !kept0 && normal.pending, used0 = temp ? trial.current : usual0, busy = job?.cut ? !cutNow : waiting0 || (!!temp && trial.pending);
  const check = useMemo(() => (used0 && !busy ? judge(lineOf(jobAt), levelOf(jobAt), used0.plan, used0.result) : null), [used0, busy, jobAt]);
  /** 臨時班表不要求小站的旅行時間，其他規則和平常相同 */
  const halt = job?.cut ? cutNow?.halt ?? null : check?.blocked && check.blocked !== 'local' ? (check.blocked === 'fleet' ? `車輛超過上限 ${used0!.result.fleet - levelOf(jobAt).fleet} ${unit}，先少開幾班，或停開一種車。` : check.message) : null;
  const clash = useMemo(() => { const v = usual0 && !waiting0 ? judge(lineOf(jobAt), levelOf(jobAt), usual0.plan, usual0.result).blocked : null; return !!v && v !== 'local'; }, [usual0, waiting0, jobAt]);
  useEffect(() => { if (job && !sudden(job) && !waiting0 && clash && !asIs) setStrict(plan); }, [job, waiting0, clash, asIs, plan]);
  const first0 = useMemo(() => { if (!job || !usual0 || waiting0 || clash) return null; const b = prepare(eventLine(lineAt(job.hour), job), job, usual0.plan, usual0.result, level.fleet); return { ...b, event: timed(b) }; }, [job, usual0, waiting0, clash]);
  const ready = useMemo(() => (job?.cut ? cutNow?.base ?? null : !temp ? first0 : job && first0 && used0 && check && !halt ? prepare(eventLine(lineAt(job.hour), job), first0.event, used0.plan, used0.result, level.fleet, { plan: usual! }) : null), [job, first0, used0, check, halt, cutNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const base0 = target ? ready : null;
  useEffect(() => { if (ev?.phase === 'plan' && ready && ready !== ev.base) rebase(ready); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const editTemp = useCallback((fn: (p: Plan) => Plan) => { if (job) setTemps((l) => { const old = { hardware: plan.hardware, services: temp?.services ?? usual!.services }, next = fn(old); return next === old ? l : { ...l, [job.id]: next.services }; }); }, [job, plan, temp, usual]);
  const resetTemp = () => { if (job) setTemps(({ [job.id]: _, ...l }) => l); };
  const tapTemp = (k: number, i: number) => { play('tap'); editTemp((p) => ({ ...p, services: p.services.map((s, j) => (j === k ? toggleStop(s, i, line) : s)) })); };
  const table = ev?.phase === 'plan' && desk === 'table', scene = ev ? (ev.phase !== 'plan' && look === 'platform' ? 'platform' : 'track') : null;
  const docked = table ? 'table' : ev ? 'surge' : !diagram && mode !== 'route' ? mode : null, dock = useDock(docked, selected);
  /** 路線圖比畫面大時，切回軌道或排臨時班表也要看得到散場的車站 */
  useLayoutEffect(() => { const el = main.current!; if (table || scene === 'track') lookTo(el, ev!.base.event.place, { center: true }); else if (scene === 'platform') el.scrollTop = 0; }, [scene, table]); // eslint-disable-line react-hooks/exhaustive-deps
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

  /** 新手教學的終點：完成第一件疏運，恭喜之後回主選單 */
  const graduate = !!novice && !all && best < ALL && grade >= 1;
  useEffect(() => { if (graduate) learn('surge'); }, [graduate]);

  /** 達成第一級之前，最多人上不了車的站 */
  const jam = useMemo(() => {
    if (!am || best) return null;
    const l = leftBehind(line.stations.length, makeFlow(line, am.plan, am.result), line.peakDir), i = l.indexOf(Math.max(...l));
    return l[i] < 1 ? null : { i, left: Math.round(l[i] / 100) * 100 };
  }, [am, best]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 新手引導：同時只出現一則，已經自己做過的不再出現 ----
  const now: Now = { best, tools, mode, diagram, period: period.id, own: differs(plan, 'pm'), full: Math.max(0, ...plan.services.filter((s) => s.id.startsWith('full')).map((s) => s.departs[0].length)), short: plan.services.some((s) => s.id.startsWith('short')), jam: !!jam, spent, loops: plan.hardware.passing.length, sites: sites.length, lesson, surge: ev?.phase ?? null, desk, placed: ev?.xs.length ?? 0, over: !!ev?.out.fail && !surged && ev.xs.length < most(ev.base) };
  const facts = { rate: Math.round(am?.result.peak?.value ?? 0), spot: jam?.i ?? 0, name: jam ? name(jam.i) : '', left: jam ? fmt(jam.left) : '' };
  const seen = useRef(new Set<string>());
  const showHint = (h: Hint, wait = 120) => {
    if (h.step) { if (h.target.startsWith('[')) setNet(false); } else learn(h.id);
    seen.current.add(h.target + h.title);
    // 新手教學只排早尖峰
    if (h.step && h.mode === 'system' && period.id !== 'am') tuneAt('am'); else if (h.mode) { setMode(h.mode); setDiagram(false); }
    if (wait) setTimeout(() => setHint(fillHint(h, facts)), wait); else setHint(fillHint(h, facts));
  };
  /** 開場說明一則接一則，其他提示關掉後先留時間給玩家 */
  const closeHint = () => {
    const k = hint?.tour ? TOUR.findIndex((h) => h.id === hint.id) : -1, after = k < 0 ? undefined : TOUR.slice(k + 1).find((h) => h.ready(now) && !h.done?.(now));
    closed.current = Date.now();
    if (after) showHint(after, 0); else setHint(null);
  };
  const skipTour = () => { closed.current = Date.now(); setTold((l) => new Set([...l, ...TOUR.map((h) => h.id)])); setHint(null); };
  const closed = useRef(0);
  /** 開場說明還沒講完：先不讓按鈕閃爍，免得一進來只看到它 */
  const touring = tutorial && guided && !all && TOUR.some((h) => !told.has(h.id) && h.ready(now) && !h.done?.(now));
  const rate = (type: string) => { const s = plan.services.find((x) => x.id.startsWith(type)); return s ? Math.max(1, s.departs[0].length) : 0; }, stuck = amV?.blocked, at = pop?.kind === 'station' && mode === 'hard' ? pop.i : null;
  /** 早上人最多的那一段；教學中用來看區間車有沒有跑錯段 */
  const busy1 = useMemo(() => { const l = lineOf('am'); return lesson ? busiest(getOD(l, paramsOf(l)), l.peakDir, l) : null; }, [lesson, lineOf]);
  const local = plan.services.find((s) => s.id.startsWith('short')), astray = busy1 !== null && !!local && !(local.from <= busy1 && local.to > busy1);
  const todo = !lesson || touring || ev || !am || (stuck && stuck !== 'conflict' && stuck !== 'fleet') ? null : lessonStep({
    best, mode: diagram ? 'system' : mode, full: rate('full'), short: rate('short'), express: rate('express'), blocked: (stuck ?? null) as 'conflict' | 'fleet' | null, astray, loops: plan.hardware.passing.length, open: at, built: at !== null && plan.hardware.passing.includes(at),
    // 只加一處不夠、額度又蓋不完時，改調班距
    site: stuck !== 'conflict' ? null : period.id !== 'am' || advice === undefined ? undefined : advice && !advice.left && lit ? lit.i : null,
    names: { rate: facts.rate, busy: busy1 === null ? '' : `${name(busy1)}到${name(busy1 + 1)}`, site: lit ? name(lit.i) : '', clash: lit && am ? clashAfter(line, am.result, lit.i, name) : undefined, fleet: `總共 ${level.fleet} ${unit}車，這份班表要 ${am.result.fleet} ${unit}` },
  });
  const quietly = tutorial && guided && !all && !hint && !win && !wave && !film && (!pop || todo?.target === 'build-passing') && !note && !pending && ev?.phase !== 'done';
  const fits = (h: Hint) => !h.mode || h.tour || (!diagram && mode === h.mode), useful = HINTS.filter((h) => !told.has(h.id) && h.ready(now) && !h.done?.(now) && (h.fix || h.tour || !!ev || !(amV?.blocked || partV?.blocked)));
  const repeat = !!todo && seen.current.has(todo.target + todo.title), /** 新手教學中只講下一步，不插別的提示 */ other = lesson && !ev && !touring ? undefined : useful.find(fits), /** 要到別的畫面才用得到的提示：不自動切過去，只在切換按鈕上亮一個點 */ nudge = guided && tutorial && !all && !lesson && !ev && !hint ? useful.find((h) => !fits(h))?.mode : undefined, next = repeat ? other ?? todo : todo ?? other;
  useEffect(() => { for (const h of HINTS) if (h.done?.(now)) learn(h.id); });
  useEffect(() => {
    if (!quietly || !next) return;
    // 一次只教一件：上一則關掉後，先留時間讓玩家自己操作
    const rest = ev || (next.step && !repeat) ? 0 : (next.step ? AGAIN : SPACING - (Date.now() - closed.current));
    const id = setTimeout(() => showHint(next), Math.max((next.idle ?? 0.6) * 1000, rest));
    return () => clearTimeout(id);
    // 每次改班表都重新計時
  }, [quietly, next && next.id + next.target + next.title, plan, ev?.xs]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 自動存檔 ----
  const sum = useMemo(() => (am ? sumOf(def, am, amV?.blocked) : undefined), [def, am, amV]);
  const progress = useMemo((): Progress => ({ plan, best, lean, fewest, extra, duo, records, temps, told: [...told], guide: guided, all, ...(sum && { sum }), ...(def.early && { open: true as const }) }), [plan, best, lean, fewest, extra, duo, records, temps, told, guided, all, sum, def]);
  /** 離開這條線時記住復原紀錄與位置 */
  const latest = useRef(progress), past = useRef<Omit<Session, 'scroll' | 'kept'>>({ history, selected }), scrolled = useRef<[number, number]>(session?.scroll ?? [0, 0]), lost = useRef(false);
  latest.current = progress; past.current = { history, selected }; lens.mode = back.current?.mode ?? (ev ? ev.mode : mode); lens.diagram = back.current?.diagram ?? diagram;
  useEffect(() => () => { if (!lost.current) sessions.set(def.id, { ...past.current, scroll: scrolled.current, kept: kept.current }); }, [def]);
  /** 支線接進來：班表帶過去，重新打開這條線 */
  const join = () => { play('goal'); lost.current = true; const next = LINES[def.id]!; keepLine(def.id, { ...latest.current, plan: joinPlan(next, plan), open: true, news: 'joined', sum: undefined }); forget(def.id); onSwitch(def.id); };
  const full = useRef(false);
  useEffect(() => { if (!keepLine(def.id, progress) && !full.current) { full.current = true; setNote('這個瀏覽器不能存檔，關閉後進度會消失。可以在選單匯出進度。'); } }, [progress, def]);

  // ---- 直通車：另一條線的結果跟著變 ----
  const farDef = cross && cross.defs[1 - cross.side], farBad = farDef && through ? PERIODS.map((p) => [p, verdictIn(farDef, p.id, day.view(p.id)?.twin ?? null)] as const).find(([p, v]) => v?.blocked && p.id !== 'am' && p.id !== 'pm') : undefined;
  const farDay = (a: Evaluated | null, b: Evaluated | null): DayVerdict | null => { const v = farDef && through && a?.twin ? verdictIn(farDef, 'am', a.twin) : null; return v && judgeDay(v, verdictIn(farDef!, 'pm', b?.twin ?? null), farDef!.level); };
  const farNow = farDay(am, pm), farAll = farDef?.course.goals.length ?? 0, ownBad = (['noon', 'night'] as const).find((id) => blocked[id]);
  const states = cross && inOrder(cross.side, lineState(amNew && pmNew ? verdict : null, ALL, ownBad ? `${periodOf(ownBad).name}：${verdictOf(ownBad, day.view(ownBad))!.message}` : null), lineState(amNew && pmNew ? farNow : null, farAll, farBad ? `${farBad[0].name}：${farBad[1]!.message}` : null));
  /** 開了直通車，另一條線的目標不成立 */ const farDown = cross && through && states && !states[1 - cross.side].ok ? states[1 - cross.side] : null;
  /** 只用這一版已經算好的結果判定聯合要求 */
  const pact = cross && through && amNew?.stat && amNew.twin && pmNew?.twin && amV ? judgeLink(cross.j, inOrder(cross.side, judgeDay(verdictOf('am', amNew)!, verdictOf('pm', pmNew), level), farDay(amNew, pmNew)!), amNew.stat) : null;
  useEffect(() => { const e = amNew?.twin; if (farDef && through && e) keepSum(farDef.id, sumOf(farDef, e, verdictIn(farDef, 'am', e)?.blocked)); }, [amNew, through]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!cross || !pact?.ok || cross.link.done) return;
    const more = all ? [] : opens(def.id, 2 * cross.j.trust, false);
    cross.finish(); play('goal');
    setNote(`聯合要求完成！${cross.j.ask.label}平均 ${amNew!.stat!.min.toFixed(1)} 分。${cross.defs.map((d) => d.line.name).join('與')}的${FUND.name}各加 ${money(cross.j.trust)}。${more.join('')}`);
  }, [pact?.ok]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 聯合要求還差的一項；排在另一條線的全部目標前面 */
  const need = cross && !cross.link.done && pact && !pact.ok ? pact : null, fixCross = () => { if (need && need.fix!.side !== cross!.side) switchTo(farDef!.id); else { setPop(null); go('system'); setSelected(THRU); } };
  const before = useBefore(def.id, plan, cross, pop?.kind === 'junction' && !!through), openCross = () => setPop({ kind: 'junction', rect: document.querySelector('.status')!.getBoundingClientRect() });

  const problems = useMemo(() => (part ? conflictSummary(line, part.plan, part.result, dir) : []), [part, dir]);
  /** 前車進站太晚的撞線：移動時刻才有用 */
  const lates = useMemo(() => (part ? part.result.conflicts.filter((c) => conflictNote(line, part.plan, part.result, c).late) : []), [part]), late = lates.filter((c) => c.dir === dir).length;
  const sent = ev ? ev.base.added + ev.xs.length : 0;
  /** 畫面上的結果：人潮散去之前，表格與頁尾先停在上一版 */
  const view1 = held ?? shown, r = view1?.result, /** 直達車與普通車分開算 */ pools = r && view1 ? poolUse(line, view1.plan, r) : [];
  useFollow({ main, line: cur, plan, shown: pending ? null : part?.plan ?? null, side: !r ? null : dir === cur.peakDir ? r.up : r.down, on: docked === 'system' && !net && !meeting });
  const state = !cross || ev ? null : cross.link.built ? 'built' as const : cross.ready ? 'open' as const : null, twin1 = through && view1?.twin;
  const junction = useMemo((): JunctionProp | undefined => (cross && state ? { j: cross.j, side: cross.side, state, through, twin: twin1 || null, onOpen: (el) => open({ kind: 'junction' }, el) } : undefined), [cross?.j, state, through, twin1]); // eslint-disable-line react-hooks/exhaustive-deps
  const stuckText = !am || best ? '' : !jam ? verdict?.message ?? '' : `車廂擠到 ${Math.round(am.result.peak?.value ?? 0)}%，${name(jam.i)}每小時約有 ${fmt(jam.left)} 人上不了車。`;
  const crowds = useMemo(() => HOURS.map((h): Crowd | null => { const e = day.view(slotOf(h)); if (!e) return null; const v = crowdBy(e.result), up = lineAt(h).peakDir < 0; return { in: up ? v[0] : v[1], out: up ? v[1] : v[0] }; }), ready0); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => ({ inn: cur.stations.map((s) => s.inn), out: cur.stations.map((s) => s.out) }), [cur]);
  /** 指示牌固定指向路線的端點站；有支線時，兩個端點都寫 */
  const bound = (d: Dir) => { const l = (d > 0 ? leavesOf(line) : [0]).map((i) => line.stations[i]); return { name: l.map((s) => s.name).join('・'), en: l.map((s) => s.en).join(' / ') }; }, to = bound(dir), offGoal = !ev && dir !== cur.peakDir && !cur.against;
  const side = r && (dir === cur.peakDir ? r.up : r.down);
  const here = r ? r.conflicts.filter((c) => c.dir === dir).length : 0;
  const peakOf = (x?: Result) => { if (x && cur.against) return x.peak?.value ?? 0; /* 支線看反方向：兩個方向都有目標要看的地方 */ const v = x && (dir === cur.peakDir ? x.up : x.down); return v ? Math.max(0, ...v.crowd.flat().map((c) => c ?? 0)) : null; };
  const waitNow = useMemo(() => (def.meets && r ? waitOf(cur, r) : null), [r, cur]); // eslint-disable-line react-hooks/exhaustive-deps
  const crowdNow = peakOf(r), crowdNext = held ? peakOf(shown?.result) : null;
  const hasExtra = (id: string) => extra.includes(id) && !(wave && win?.extra.includes(id)), duoNow = duo && !(wave && win?.duo);
  const gain = wave && win ? win.pay : 0;
  /** 撞線解開、目標達成時，在原本卡住的地方閃一次光圈 */
  const loose = useClash(`${def.id}${period.id}${ev ? 'ev' : ''}`, ev || !part || pending ? null : [...new Set(part.result.conflicts.map((c) => midOf(line, c.at, c.to)))]), tight0 = useRef<Burst | null>(null);
  if (wave && held?.result.peak) { const k = held.result.peak.section; tight0.current = { n: `win${win?.to}`, at: [midOf(line, parentOf(line, k + 1), k + 1)] }; }
  const burst = win && !wave && win.to > win.from ? tight0.current : loose;
  /** 完成整條線的獎勵：自己排出來的停車案內圖 */
  const [trophy, setTrophy] = useState(false), finished = !!win && !wave && win.to >= ALL && win.from < ALL;
  useEffect(() => { if (!finished) return; const id = setTimeout(() => setTrophy(true), TROPHY); return () => clearTimeout(id); }, [finished]);

  const restart = () => { lost.current = true; leaveSurge(); onRestart(); };
  /** 上一版早尖峰的班次與混雜率，用來看出「加了班次反而更擠」 */
  const trend = useRef<{ r: Result | null; n: number; peak: number; worse: boolean }>({ r: null, n: 0, peak: 0, worse: false });
  if (am && trend.current.r !== am.result) { const old = trend.current, n = am.result.trains.length, peak = am.result.peak?.value ?? 0; trend.current = { r: am.result, n, peak, worse: !!old.r && n > old.n && peak >= old.peak + 5 }; }
  /** 路線圖比畫面寬、最擠的地方又在畫面外時，給一個按鈕捲過去 */
  /** 最擠的地方在哪個方向 */ const peakAt: Dir = part?.result.peak && cur.against?.includes(part.result.peak.section) ? (-cur.peakDir as Dir) : cur.peakDir;
  const packed0 = part?.result.peak ?? null, packedAt = part?.result.peak && !net && !def.meets && mode === 'system' && !diagram && dir === peakAt && best < ALL && part.result.peak.value >= course.goals[best].peak + 0.5 ? part.result.peak.section + 1 : null, [away, setAway] = useState(false);
  const measure = () => setAway(packedAt !== null && hidden(main.current!, packedAt));
  useLayoutEffect(measure, [packedAt, width]); // eslint-disable-line react-hooks/exhaustive-deps
  const lookAt = (): { label?: string; act?: () => void } => (away ? { label: '看最擠的地方', act: () => lookTo(main.current!, packedAt!, { center: true, smooth: !calm }) } : cur.against && dir !== peakAt && best < ALL ? { label: `看${(def.heads ?? def.ways)[peakAt > 0 ? 0 : 1]}的車`, act: () => { play('tap'); setDir(peakAt); } } : {});
  /** 這一級看的是不是正在看的時段 */ const aim = best < ALL && period.id === (best >= MORNING ? 'pm' : 'am') ? course.goals[best] : null;
  /** 路線圖上標出這一級卡住的地方，點了就去改班表 */
  const crush = aim && packed0 && !def.meets && !ev && mode === 'route' && !diagram && !net && !lesson && !trouble && !wave && !win && (dir === peakAt || !!cur.against) && packed0.value >= aim.peak + 0.5 ? { i: packed0.section, text: `最擠 ${Math.round(packed0.value)}%`, label: `${(peakAt > 0 ? [0, 1] : [1, 0]).map((k) => name(k ? packed0.section + 1 : parentOf(line, packed0.section + 1))).join('到')}最擠 ${Math.round(packed0.value)}%，目標 ${aim.peak}%。按一下去改班表`, onOpen: () => { play('tap'); setDir(peakAt); go('system'); setTimeout(() => main.current && lookTo(main.current, packed0.section + 1, { center: true })); } } : null;
  /** 坐車時間沒達標時，數字要看得到，不能只寫在提示裡 */
  const far = aim?.far && r && !def.meets ? { v: r.farMin, max: aim.far, over: Math.round(r.farMin * 10) / 10 > aim.far } : null;
  /** 只有慢車軌的站不能等太久：上限一直寫在頁尾，不要等超過了才說。手機放不下，有撞線時先寫撞線 */
  const limit = line.slowOnly && plan.services.length > 0 && Number.isFinite(levelOf(period.id).local.max) ? levelOf(period.id).local : null;
  const untie = { label: spread.busy ? '正在找' : '自動錯開', act: () => { if (!spread.busy) spread.start(); }, pulse: !spread.busy };
  const guide = ((): { text: string; label?: string; act?: () => void; pulse?: boolean; /** 會帶到下一個畫面：加上大箭頭 */ go?: boolean } | null => {
    if (!am || !amV || !verdict || !part || !partV) return null;
    const has = (type: string) => plan.services.some((s) => s.id.startsWith(type)), full = plan.services.length >= MAX_SERVICES;
    const see = { label: '看運行系統', go: true, act: () => go('system') }, tune = mode === 'system' && !diagram ? lookAt() : see;
    /** 換到要處理的時段 */
    const turn = (id: PeriodId) => ({ label: `看${periodOf(id).name}`, go: true, act: () => tuneAt(id) });
    if (through && (pending || !pmNew)) return { text: '正在計算兩條線的班表。' };
    if (!plan.services.length) return { text: def.question, label: `加開${term('full')}`, act: () => { play('tap'); addService('full'); go('system'); }, pulse: true };
    if (trouble) {
      const name1 = trouble === 'am' ? '' : `${periodOf(trouble).name}：`, own = differs(plan, trouble);
      if (trouble !== period.id || !shown) return { text: `${periodOf(trouble).name}的班表還不能開。${verdictOf(trouble, day.view(trouble))!.message}`, ...turn(trouble), pulse: true };
      const text = `${name1}${partV.message}${running.current ? '這版還不能開，路線上仍照上一版行駛。' : '修好後列車就會上路。'}`;
      if (partV.blocked === 'dwell') return { text, label: '改回自動', act: fillDwell };
      if (through && partV.blocked === 'fleet') return { text: `${name1}${partV.message}直通車也用掉車輛，可以讓它少開幾班。`, label: '看直通車', act: openCross };
      if (partV.blocked !== 'conflict') return { text, ...tune };
      if (through) return { text: `${name1}${partV.message}直通車也佔班次：少開幾班自己的車，或讓直通車少開。`, label: '看直通車', act: openCross };
      if (own) return { text: `${name1}${partV.message}這個時段的班距換一個試試，或改回沿用早尖峰。`, ...tune };
      if (jammed) return { text: `${name1}${gate!.name}一小時最多過 ${gate!.max} 班，現在排了 ${gate!.used} 班，車排不開。少開 ${gate!.used - gate!.max} 班${def.signal && !plan.hardware.signal && COST.signal <= left ? '，或在軌道檢視更新號誌' : ''}。`, ...tune };
      if (tools.has('times') && lates.length === part.result.conflicts.length) return { text: `${name1}前車太晚進${name(lates[0].to)}，最多差 ${Math.max(...lates.map((c) => c.short))} 秒。不必加待避線，${canStagger && !knock ? '按「自動錯開」，或按「時刻」自己調。' : '按「時刻」把前車提早，或把後車延後。'}`, ...(canStagger && !knock ? untie : diagram ? see : { label: '看運行圖', go: true, act: () => setDiagram(true) }) };
      /** 有通過站的那種車；沒有的話，撞線只是班次太密，蓋待避線沒有用 */
      const fast = part.plan.services.find((s) => s.skip.length), back = history.length > 1 ? { label: '復原上一步', act: undo } : tune;
      if (!tools.has('express')) return { text: `${name1}太密了，後面的車追上前車。退回一步，改加另一種車。`, ...back };
      if (canStagger && !knock && !fast?.id.startsWith('express')) return { text: `${name1}${partV.message}班次不用變，先試著把幾班車提早一點出發。`, ...untie };
      if (!fast) return { text: `${name1}${partV.message}兩種車的班距配不起來，換一個班距，或退回一步。`, ...back };
      if (!fast.id.startsWith('express')) return { text: `${name1}${fast.name}有些站不停，追上了前面的車。讓它在${fast.skip.slice(0, 3).map(name).join('、')}${fast.skip.length > 3 ? '等站' : ''}也停，就不會追上。`, ...tune };
      if (!clue) return { text: `${name1}${fast.name}追上前面的車了，紅圈是追上的地方。要在那之前讓慢車先停下來，或換一個班距。先自己試試看。`, label: '給我提示', act: () => setStuckAt({ first: plan, asked: true }) };
      if (advice === undefined) return { text: `${fast.name}追上前面的車了，正在找能讓慢車待避的站。` };
      if (advice) {
        const more = advice.stations.length - 1, again = plan.hardware.passing.length ? `也可以先拆掉${plan.hardware.passing.length > 1 ? '一處' : name(plan.hardware.passing[0])}的待避線，重新挑站，額度會空出來。` : '';
        if (!sites.length) return { text: `${name1}快車追上前面的車。${tutorial ? '' : `先試著把${term('full')}或${term('short')}加減一班。不然就`}要在${advice.stations.map(name).join('、')}加待避線，共要 ${money(advice.cost)}，可用的額度只有 ${money(Math.max(0, left))}。${plan.hardware.passing.length ? '先拆掉別的待避線，' : ''}${fast.departs[0].length > 2 ? `或讓${fast.name}少開幾班` : '或換掉其他車的班距'}。`, ...(plan.hardware.passing.length ? { label: '看軌道', go: true, act: () => go('hard') } : back) };
        return {
          text: `${name1}${tutorial && best === 2 && !advice.left && !more ? '再一步就成功！' : ''}${fast.name}追上慢車了，${tutorial ? '要有地方讓慢車待避。' : `先試著把${term('full')}或${term('short')}加減一班；錯不開，再蓋待避線。`}${sites.length > 1 ? `黑色標記是 ${sites.length} 個候選站，${!lit!.left && sites.some((x) => x.left) ? '有的蓋了還是會撞線，' : ''}點開比較：便宜的省額度，比較不擠的，之後能少開幾班車。` : '黑色標記是候選站，點開看看。'}${advice.left ? `只加一處不夠，還要換掉其他車的班距。${again}` : more ? `一處不夠，要再蓋 ${more + 1} 處。` : ''}`,
          ...(diagram || mode !== 'hard' || main.current!.scrollWidth > main.current!.clientWidth + 4 || width < NARROW ? { label: '看候選站', go: true, act: () => { go('hard'); setTimeout(() => main.current && lookTo(main.current, lit!.i, { center: true })); }, pulse: true } : {}),
        };
      }
      return { text: `${name1}${partV.message}減少一點班次，或把${term('short')}、${term('full')}加減一班，讓時刻錯開。${best ? '已達成的目標不會消失。' : ''}`, ...(tools.has('times') ? { label: '看運行圖', go: true, act: () => setDiagram(true) } : back) };
    }
    const invite = (task: (typeof events)[number]) => ({ text: task.block ? `緊急事件：${task.name}。蓋在對的地方的袋狀軌，這時能救人。` : task.cut ? `緊急事件：${task.name}。${task.cut.why}，平常省下的 ${Math.max(0, level.fleet - (pm?.result.fleet ?? level.fleet))} ${unit}預備車派得上用場。` : `${task.name}需要疏運，平常省下的 ${level.fleet - am.result.fleet} ${unit}預備車派得上用場。`, label: sudden(task) ? '看緊急事件' : '看疏運任務', go: true, act: () => setPop({ kind: 'surge', id: task.id, rect: document.querySelector('.status .txt')!.getBoundingClientRect() }), pulse: true });
    /** 加了班次反而更擠：兩種車一前一後，人都擠上前面那班 */
    const packedPair = trend.current.worse && plan.services.length > 1 ? '加了班次卻更擠，是兩種車跟得太近，後面那班空著。換一個班距試試。' : '';
    const swap = !tutorial ? '' : best === 4 ? '全程車最佔車。少開一點，改由快車或區間車補上。' : plan.hardware.passing.length && best === 3 ? '也可以把待避線拆掉換站，額度會空出來。' : '';
    if (def.part && (all || best >= joinAt(def)!)) return { text: `${line.name}排好了，${def.branch}可以接進來。往機場的車要和本線的車共用軌道，車輛上限也會提高。`, label: `接上${def.branch}`, act: join, pulse: true };
    if (verdict.achieved < best && (best < ALL || (editing && (am.result.peak?.value ?? 0) > level.goals.at(-1)!.peak + 0.5))) {
      const id = verdict.at, k = Math.min(best, MORNING - 1), say = id === 'am' ? gapText(line, level, am.plan, am.result, level.goals[k]) || verdict.message : verdict.message, other = id !== period.id && best >= MORNING;
      return { text: `${best >= MORNING ? `${periodOf(id).name}：` : ''}${say}${!tutorial && best < MORNING && !packedPair ? stop(level.goals[k].teach) : ''}已達成的目標會保留。${swap}${packedPair}`, ...(other ? turn(id) : tune) };
    }
    if (cross && through && best >= ALL) {
      const s = farDown, far = farDef!.line.name;
      if (need) { const own = need.fix!.side === cross.side; return { text: `${need.message}${need.fix!.text}`, ...(own ? tune : { label: `換到${far}`, go: true, act: fixCross }) }; }
      if (s) return { text: `${far}：${s.why ? '' : `${s.text}。`}${s.why ?? ''}兩條線的班表互相牽制，可以少開幾班直通車，或換到那條線調整。`, label: `換到${far}`, go: true, act: () => switchTo(farDef!.id) };
    }
    if (!tutorial && best === 0) return { text: `${verdict.message}${def.question}`, ...tune };
    // 其他路線先把這條線的問題講完，全部達成後才提疏運
    if (def.meets && best === 2 && !has('short') && !full) return { text: `${verdict.message}${stop(course.goals[best].teach)}`, label: '加開區間車', act: () => { play('tap'); addService('short'); go('system'); }, pulse: true };
    if (!tutorial && best < MORNING && course.goals[best].far && !has('express') && !full) return { text: `${verdict.message}${stop(course.goals[best].teach)}`, label: `加開${term('express')}`, act: () => { play('tap'); addService('express'); go('system'); }, pulse: true };
    if (!tutorial && best < ALL) return { text: `${best >= MORNING && def.dirs.am !== def.dirs.pm ? `到了傍晚，人潮反過來${toward(def.dirs.pm)}。` : ''}${best >= MORNING ? '晚尖峰' : ''}${verdict.message}${packedPair || stop(course.goals[best].teach)}${def.meets && period.id === 'pm' ? '時刻全天共用，要對準就回早尖峰調整。' : ''}`, ...(best >= MORNING && period.id !== 'pm' ? { ...turn('pm'), pulse: true } : tune) };
    if (tutorial && best === 0 && !has('short') && !full) return { text: stuckText, label: '加開區間車', act: () => { play('tap'); addService('short'); go('system'); }, pulse: !touring };
    if (novice && !surged && best < MORNING && !has('express') && !full) return { text: '最擠的地方解決了。再加開快車，少停幾站，讓遠程旅客早點到。', label: '加開快車', act: () => { play('tap'); addService('express'); go('system'); }, pulse: true };
    if (novice && !surged && best < MORNING && events[0]) return invite(events[0]);
    if (tutorial && best === 1) return { text: `${verdict.message}哪一種車該多開幾班？車輛最多 ${level.fleet} 組。`, ...tune };
    if (tutorial && best === 2 && !has('express') && !full) return { text: verdict.message, label: '加開快車', act: () => { play('tap'); addService('express'); }, pulse: true };
    /** 這條線完成了：下一件事是城市事件，或還差哪一條線 */
    const joint = best >= ALL ? JOINTS_EVENTS.find((e) => e.lines.includes(def.id) && !cityNow().joint[e.id] && playable().includes(e.lines.find((id) => id !== def.id)!)) : undefined, twin = joint?.lines.find((x) => x !== def.id);
    if (joint && lineDone(twin!) && !editing) return { text: `城市事件「${joint.name}」可以挑戰了。兩條線的預備車要一起分。`, label: '看路網', go: true, act: onCity, pulse: true };
    const rest = level.extras.filter((x) => !extra.includes(x.id));
    const wants = best >= ALL && rest.length ? (() => {
      const x = rest[0], r = am.result, now = x.peak ? `${Math.round(r.peak?.value ?? 0)}%` : `${(x.spot ? r.spotMin?.[x.spot.i] ?? 0 : x.far ? r.farMin : r.localMin).toFixed(1)} 分`;
      return { text: `早尖峰的${x.who}還有新要求：${x.name}，現在是 ${now}。${stop(x.teach)}`, label: '看全部要求', act: () => setPop({ kind: 'goals', rect: document.querySelector('.goals')!.getBoundingClientRect() }) };
    })() : null;
    if (wants && editing && !tutorial) return wants; // 正在編排班表時，先說這份班表還差什麼
    const task = best >= ALL || !surged ? events.find((e) => !records[e.id]) : undefined;
    if (task && (best < MORNING || best >= ALL)) return invite(task);
    if (best >= MORNING && best < ALL) return { text: `${best === MORNING && def.dirs.am !== def.dirs.pm ? `到了傍晚，人潮反過來${toward(def.dirs.pm)}。` : ''}晚尖峰${verdict.message}`, ...(period.id !== 'pm' ? { ...turn('pm'), pulse: true } : tune) };
    if (joint) { const name2 = LINES[twin!]!.line.name; return { text: `${line.name}完成了。${name2}也達成全部目標後，就能挑戰城市事件「${joint.name}」。`, label: `換到${name2}`, go: true, act: () => switchTo(twin!) }; }
    if (state === 'open' && !cross!.link.done) return { text: `${cross!.j.name}可以蓋跨線橫渡線，讓車直接開進${farDef!.line.name}。`, label: '看怎麼蓋', act: openCross };
    if (wants) return wants;
    if (best >= ALL && !duo && level.extras.length > 1) return { text: '進階要求都做到了。最後的挑戰：同一份班表同時做到其中兩項。', ...tune };
    return { text: `${verdict.message}${best === 4 ? swap : ''}`, ...tune };
  })();
  /** 頁尾列出哪一批目標：早尖峰五級、晚尖峰兩級，最後是進階要求 */
  const upTo = win && win.to > win.from ? win.to - 1 : best, batch = upTo < MORNING ? [0, MORNING] : [MORNING, ALL];
  const chip = (k: number) => <span key={k} title={`${goalText(k)}：${course.goals[k].teach}`} className={`${k < known ? 'done' : k === known ? 'next' : ''} ${win && !wave && k >= win.from && k < win.to ? 'fresh' : ''}`}><i>{k < known && <Check />}</i>{goalName(k)}</span>;

  /** 新手教學沒有提示條；只有照亮按鈕說不清楚的問題（停靠站、掉頭等）才寫成文字 */
  const hush = lesson && !note && !error && (!partV?.blocked || partV.blocked === 'conflict' || partV.blocked === 'fleet');

  /** 路線圖上的標記：該施工的車站，或是疏運任務 */
  const marks = film || (sites.length && mode === 'system') /* 排班時把高度留給混雜率，候選站到「軌道」再看 */ ? [] : sites.length && !still
    ? sites.map((s) => ({ i: s.i, text: money(s.cost), site: true, lit: s === lit, onOpen: (el: Element) => open({ kind: 'station', i: s.i }, el) }))
    : events.map((e) => ({ i: e.place, text: records[e.id] ? `${e.name} ${starText(records[e.id].grade)}` : e.name, icon: e.id, stars: records[e.id]?.grade, onOpen: (el: Element) => open({ kind: 'surge', id: e.id }, el) }));
  const tail = cross && through && <ThruRow {...{ cross, plan }} id={period.id} sel={selected === THRU} onSelect={() => setSelected(THRU)} />;
  /** 手機的頂列放不下，移到畫面右上角 */
  const narrow = width < 700, mapButton = <button className="ico" aria-pressed={net} aria-label="路網圖" title={net ? '切換成平行路線（M）' : '切換成路網圖（M）'} onClick={() => swapLayout.current()}><MapIcon /></button>;
  return (
    <div className={`app ${still ? 'still' : ''} ${idle && still ? 'idle' : ''}`} data-period={period.id} data-sign={theme.sign} data-ink={def.ink === '#111' ? 'dark' : undefined} style={{ ...theme.vars, '--line': def.color, '--on-line': def.ink } as React.CSSProperties}>
      <header>
        <button className="badge" data-pop disabled={!!ev} aria-label={`${route?.name ?? line.name}，${def.routes ? '選擇看哪一條線' : '換一條路線'}`} title={def.routes ? '選擇看哪一條線' : '換一條路線'} aria-expanded={pop?.kind === 'lines'} onClick={(e) => open({ kind: 'lines' }, e.currentTarget)}>
          <span className="logo" aria-hidden="true" style={route && { background: route.color, color: route.ink }}>{route ? route.code : theme.unnumbered ? <TrainMark /> : line.code}</span>
          <span className="names"><h1>{route?.name ?? line.name}</h1><small>{route ? `往 ${name(route.end)}` : line.name2}</small></span>
        </button>
        {ev?.phase === 'plan' ? <div className="sign" role="group" aria-label="疏運的準備">
          <span className="tag">{ev.base.event.name}</span>
          {!sudden(ev.base.event) && ([['track', '預備車', 'Trains', <HardIcon />], ['table', '臨時班表', 'Timetable', <SystemIcon />]] as const).map(([id, text, en, icon]) => <button key={id} aria-label={text} aria-pressed={desk === id} onClick={() => { setDesk(id); setPop(null); main.current!.scrollTop = 0; }}>{icon}<span>{text}<small>{en}</small></span><ArrowIcon /></button>)}
        </div> : ev ? <div className="sign" role="group" aria-label="檢視模式">
          <span className="tag">{ev.base.event.name}</span>
          {([['platform', '月台', 'Platform', <PlatformIcon />], ['track', '軌道', 'Tracks', <HardIcon />]] as const).map(([id, text, en, icon]) => <button key={id} aria-label={text} aria-pressed={look === id} onClick={() => { setLook(id); setPop(null); main.current!.scrollTop = 0; }}>{icon}<span>{text}<small>{en}</small></span><ArrowIcon /></button>)}
        </div> : <div className="sign" role="group" aria-label="檢視模式">
          {MODES.filter((m) => m.id !== 'hard' || tools.has('express')).map((m) => <button key={m.id} data-hint={`mode-${m.id}`} aria-label={m.name} aria-pressed={!diagram && mode === m.id} title={nudge === m.id ? '這裡有新的說明' : undefined} onClick={() => go(m.id)}>
            {nudge === m.id && <i className="nudge" />}{m.icon}<span>{m.name}<small>{m.en}</small></span><ArrowIcon />
          </button>)}
        </div>}
        <div className="tools">
          {!ev && !diagram && !narrow && mapButton}
          {tools.has('times') && !ev && <button className="ico wide named" data-hint="diagram" aria-label="運行圖" title="運行圖" aria-pressed={diagram} onClick={() => { setDiagram(!diagram); setPop(null); main.current!.scrollTop = 0; }}><DiagramIcon /><span>運行圖</span></button>}
          {ev ? <>{ev.phase === 'run' && <RateButton onSteady={acts.steady} />}<span className="ico wide"><ClockIcon /><Clock /></span></> : <>
            <PlayButton />
            <button className="ico wide" data-pop aria-label="調整時刻" title="調整時刻" aria-expanded={pop?.kind === 'clock'} onClick={(e) => open({ kind: 'clock' }, e.currentTarget)}><ClockIcon /><Clock /></button>
          </>}
          <button className="ico" data-pop aria-label="選單" title="選單" aria-expanded={pop?.kind === 'menu'} onClick={(e) => open({ kind: 'menu' }, e.currentTarget)}><MenuIcon /></button>
        </div>
      </header>

      {!ev && !diagram && narrow && <div className="layout">{mapButton}</div>}
      <div className="deck">
      <main ref={main} onScroll={() => { scrolled.current = [main.current!.scrollLeft, main.current!.scrollTop]; if (pop) setPop(null); measure(); }}>
        <div className={`stage ${diagram ? 'top' : ''}`} style={{ '--w': `${width}px` } as React.CSSProperties}>
          {table && ev ? <>
            <LineView {...{ line, theme, dir: ev.base.event.dirs[0], width }} room={tall - below - 40} mode="system" plan={temp ?? usual!} flow={null} showCrowd={false} shown={null} surge={ev.base.event} tools={STOPS} inner strip="crowd" onStrip={noop} onFillDwell={noop} onPick={open} onToggleStop={tapTemp} />
          </> : ev ? <>
            {scene === 'platform' ? <PlatformView ev={ev} width={width} room={tall - 290} /> : <LineView {...{ line, theme, dir, width }} room={tall - 300} mode="hard" plan={ev.base.plan} flow={null} showCrowd={false} shown={null} surge={ev.base.event} tools={NONE} strip="crowd" onStrip={noop} onFillDwell={noop} onPick={open} onToggleStop={noop} />}
          </> : diagram ? part && <>
            <div className="panel problems">
              <b>{here ? `這個方向有 ${here} 處撞線` : r!.conflicts.length ? '這個方向沒有撞線' : '班表可以成立'}</b>
              <LineKey plan={part.plan} joins={joinsOf(line, part.plan, part.result.trains.filter((t) => t.dir === dir)).length > 0} />
              {problems.slice(0, 3).map((p, k) => <span key={k}>{p.text}{p.count > 1 && `（${p.count} 次）`}</span>)}
              {r!.conflicts.length > here && <button className="txt" onClick={() => setDir(-dir as Dir)}>反方向還有 {r!.conflicts.length - here} 處</button>}
              {here > 0 && <Info label="怎麼解決撞線">{r!.conflicts.some((c) => c.kind === 'turn') && '掉頭穿越正線擋到車時，可換成交叉橫渡線、少開幾班，或改用袋狀軌與機廠。'}{r!.conflicts.some((c) => c.kind === 'siding' || c.kind === 'loop') && '同一股側線一次只能停一班車，可減少班次或分散終點。'}{late > 0 && '前車太晚進站時，按「時刻」把前車提早或後車延後，加待避線沒有用。'}{r!.conflicts.filter((c) => c.dir === dir && ['overtake', 'close', 'platform'].includes(c.kind)).length > late && '快車追上慢車時，可在前方加待避線或袋狀軌，或減少班次。'}</Info>}
            </div>
            <Diagram line={line} shown={part} dir={dir} width={width} junction={junction} focus={gaze} />
          </> : net ? <NetView {...{ mode, dir, width, tools, marks, junction }} focus={gaze} plan={partPlan} shown={view1} room={tall - below} others={around.others} pale={around.pale} locked={around.locked} onLine={switchTo} onMove={hidePop} onPick={open} onToggleStop={tapStop} onLane={tapLane} />
          : <LineView {...{ theme, mode, dir, width, marks, junction }} focus={gaze} showCrowd={showCrowd && !meeting} line={cur} plan={partPlan} shown={view1} flow={folk ? counts : null} room={tall - (beside.up && !meeting ? 32 : 0) - (beside.down && !meeting ? 32 : 0) - below} onPick={open} onToggleStop={tapStop} onLane={tapLane} jam={crush} burst={burst} cap={aim && !def.meets ? aim.peak : undefined} {...(meeting ? {} : beside)} strip={tools.has('dwell') && mode !== 'route' ? strip : 'crowd'} onStrip={setStrip} onFillDwell={fillDwell} tools={tools} airy={still} below={docked && !meeting ? dock.fold : undefined} />}
        </div>
      </main>
      {/* 班表固定在路線圖下面，各自捲動：改班次時兩邊都看得到 */}
      {docked && <section ref={dock.ref} key={docked} className={`dock ${dock.wide ? 'wide' : ''} ${meeting || docked === 'surge' ? 'tall' : ''}`} onScroll={hidePop}>
        {ev && !table && <div className="panel">{scene === 'track' && ev.phase === 'run' && <Feed ev={ev} />}<SurgePanel ev={ev} acts={acts} width={width} /></div>}
        {table && ev && <div className="panel">
          <p className="hint">點車站，讓更多車停{places(ev.base.event).sort((x, y) => x - y).map(name).join('、')} <Info>這份班表只用在這次疏運，平常班表不變。起訖站照平常，不能改。{plan.services.some((s) => s.skip.length) && (asIs ? '這份班表讓快車每站都停會撞線，所以照平常的停靠站。' : '疏運時快車預設每站都停，預備車才排得進去。')}</Info></p>
          <p className="sum"><span>預備車 <b>{halt || busy ? '—' : `${ev.base.reserve} 組`}</b></span><span>比平常多開 <b>{halt || busy ? '—' : `${ev.base.added} 組`}</b></span><Info>少開的車會變成預備車；多開的車算進出動組數。</Info>{temp && <button className="txt quiet" onClick={resetTemp}>改回預設</button>}</p>
          <ServicePanel {...{ line, plan: temp ?? usual!, shown: used0, tools, edit: editTemp, selected, timing }} onSelect={setSelected} onTiming={setTiming} daily={usual!} />
        </div>}
        {!ev && !diagram && mode === 'system' && (
          <div className="panel system">
            {def.meets && <Meets line={cur} shown={part} edit={period.id === 'am' ? edit : undefined} />}
            <p className="hint">{period.id !== 'am' ? tools.has('day') ? `${period.name}只能改多久一班` : `達成早尖峰${num(MORNING)}級後，才能改${period.name}` : tools.has('stops') ? line.slowOnly ? '點車站改停靠，點「快」「慢」換軌道' : '點車站，加入或取消停靠' : '用加減調整多久一班'} <Info label="編排班表的規則">{period.id !== 'am' ? <>{tools.has('day') ? '沒有改的沿用早尖峰。停靠站、起訖站與軌道全天共用。' : '現在照早尖峰的班表行駛。'}</> : tools.has('stops') ? `${line.slowOnly ? '走快車軌的車，只能停快車軌有月台的站。' : ''}最外側的停靠站就是起訖站。拖動左側把手可排序。` + (spots.length ? `中途能掉頭：${spots.map((i) => name(i) + (plan.hardware.depot.includes(i) ? '（機廠）' : '')).join('、')}。` : '中途還沒有能掉頭的站，要先在軌道檢視蓋袋狀軌。') : '按下立刻生效。'}{tools.has('surge') && `班表每小時重複。${ALL_EVENTS.some((e) => !sudden(e)) ? '疏運時可以另外排一份臨時班表。' : ''}`}</Info></p>
            {(knock || ((canStagger || spread.busy) && (note || guide?.act !== untie.act))) && <p className="knock" role="status"><span>{knock ?? `有 ${part!.result.conflicts.length} 處撞線。班次數量不變，試著把幾班車提早一點出發。`}</span>{!knock && <button className="txt on" disabled={spread.busy} onClick={spread.start}>{spread.busy ? '正在找' : '自動錯開'}</button>}</p>}
            {period.id === 'am' ? <ServicePanel {...{ line, plan, shown: am, tools, edit, selected, timing, tail }} focus={gaze} onSelect={setSelected} onTiming={setTiming} /> : <PeriodPanel {...{ line, plan, edit, selected, tail }} focus={gaze} id={period.id} open={tools.has('day')} onSelect={setSelected} />}
          </div>
        )}
        {!ev && !diagram && mode === 'hard' && <div className="panel"><Funds spent={spent} total={trust} />
          {tools.has('works') && def.longer && <LongTrains plan={plan} left={left} onToggle={toggleLong} />}
          {tools.has('works') && def.signal && <Signals plan={plan} left={left} onToggle={toggleSignal} />}
          {cross && (state || known >= ALL) && <JunctionItem cross={cross} onOpen={(el) => open({ kind: 'junction' }, el)} />}
          {built?.at === 'line' && <Effect from={built.from} to={pending ? null : part?.result ?? null} period={period.id} />}
          <p className="hint">{tools.has('gear') || tools.has('works') ? '點車站或兩站之間，蓋設施' : '點車站，蓋待避線'} <Info label="蓋設施的規則">{tools.has('gear') ? <><b>正線方向固定，不能在正線上掉頭。</b>掉頭要用袋狀軌、機廠、端點站{tools.has('platform') && '，或旁邊有橫渡線的多月台'}。<br />點車站設置待避線，點兩站之間設置{tools.has('works') ? '增建軌道、' : ''}{tools.has('platform') ? '橫渡線與袋狀軌' : '袋狀軌'}。位置為示意。</> : <>點車站設置待避線，慢車可以在那裡等通過的快車先走。{tools.has('works') && '點兩站之間增建軌道。'}</>}</Info></p></div>}
      </section>}
      </div>

      {!ev && (known >= 2 || all || still) && <DayStrip {...{ crowds, hour, dir }} whole={editing} bad={(Object.keys(blocked) as PeriodId[]).filter((id) => blocked[id] && (id === 'am' || known >= MORNING || all))} goal={known < MORNING ? 'am' : known < ALL ? 'pm' : null} onPick={visit} />}

      {ev && graduate ? <Graduate grade={grade} name={line.name} onStay={leave} onHome={() => { leave(); onHome(); }} /> : ev ? <SurgeStatus ev={ev} acts={acts} grade={grade} got={records[ev.base.event.id]?.grade ?? 0} total={trust} free={all} fresh={fresh} hopeless={hopeless} halt={error || trial.error || normal.error ? '計算發生錯誤，請改回平常班表。' : halt} busy={busy} onBegin={() => { setDesk('track'); setLook('platform'); acts.begin(); }} onTable={() => { acts.again(); setDesk('table'); }} onLeave={leave} onHelp={advised ? () => acts.help(advised) : null} /> : win && !wave ? (
        <div className="status win" role="status">
          <strong>{win.to >= ALL && win.from < ALL ? `${line.name}完成！` : ''}{win.to > win.from ? `${course.goals.slice(win.from, win.to).map((_, k) => goalName(win.from + k)).join('、')} 達成` : win.extra.length ? `${win.extra.map((id) => level.extras.find((x) => x.id === id)!.name).join('、')}，做到了` : '兩項同時做到'}</strong>
          <span>{win.gains.map((x) => <span key={x}>{x}</span>)}{win.to > win.from && win.extra.length > 0 && <span>進階要求「{win.extra.map((id) => level.extras.find((x) => x.id === id)!.name).join('、')}」也做到了。</span>}{win.opened.map((x) => <span key={x}><b>{x}</b></span>)}{win.duo && <span><b>最後的挑戰完成：同一份班表同時做到兩項要求。</b></span>}{!all && tutorial && newTools({ best: win.from, surges }, { best: win.to, surges }).filter((x) => !lesson || x.tool === 'express').map((x) => <span key={x.tool}><b>{x.tool === 'surge' ? '新任務' : '新工具'}：{x.name}。</b>{x.use}</span>)}{!tutorial && !all && EVENTS.length > 0 && win.from < SURGE_AT && win.to >= SURGE_AT && <span><b>新任務：{EVENTS[0].name}。</b>點路線圖下方的圖示看任務。</span>}{!tutorial && win.to > win.from && win.to < ALL && <span><b>下一級：{win.to >= MORNING ? '傍晚 ' : ''}{goalText(win.to)}。</b>{stop(course.goals[win.to].teach)}</span>}</span>
          {win.pay > 0 && <Pay v={win.pay} total={trust} />}
          {((win.to >= ALL && win.from < ALL) || win.opened.length > 0) && <button className="txt" onClick={onCity}>看路網</button>}
          {win.to >= ALL && win.from < ALL && <button className="txt" onClick={() => setPoster(true)}>存停車案內圖</button>}
          <button className="txt on fwd" onClick={() => { setWin(null); resume(); }}>{win.to >= ALL && win.from < ALL ? '繼續這條線' : '繼續'}<NextIcon /></button>
        </div>
      ) : still && best >= ALL && !wave && !note && !error ? (
        <div className="status rest" role="status">{trouble ? <><span className="warn">{periodOf(trouble).name}的班表還不能開，路線上照上一版行駛。</span><button className="txt fwd" onClick={() => tuneAt(trouble)}>去處理<NextIcon /></button></> : need ? <><span className="warn">{need.message}</span><button className="txt" onClick={openCross}>看直通車</button></> : farDown ? <><span className="warn">{farDef!.line.name}{farDown.why ? `：${farDown.why}` : `${farDown.text}。`}</span><button className="txt" onClick={openCross}>看直通車</button></> : <button className="txt" onClick={() => go('system')}>改班表</button>}</div>
      ) : hush ? null : (
        <div className={`status ${trouble ? 'blocked' : ''}`} role="status">
          <span className={!note && !error && !wave && (guide?.text ?? '正在計算').startsWith('正在計算') ? 'late' : undefined}><Say text={note || (error ? '計算發生錯誤，請用選單復原上一步。' : wave ? (show.current < 3000 ? '新班表上路。' : '新班表上路，看看月台。') : guide?.text ?? '正在計算班表。')} /></span>
          {note ? <button className="txt" onClick={() => setNote('')}>知道了</button> : !error && !wave && guide?.act && <button className={`txt ${guide.pulse ? 'pulse' : ''} ${guide.go ? 'fwd' : ''}`} disabled={pending} onClick={guide.act}>{guide.label}{guide.go && <NextIcon />}</button>}
        </div>
      )}
      <footer className={`${pending ? 'pending' : ''} ${mode === 'system' && !diagram && !ev ? 'brief' : ''}`}>
        {ev ? <button className="bound" title="離開，回平常班表" aria-label="離開，回平常班表" onClick={leave}>
          <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M37 20H6M20 5L5 20l15 15" /></svg><span>離開<small>Exit</small></span>
        </button> : <button className="bound" data-hint="direction" title="切換方向" aria-label={`往${to.name}，按一下切換成往${bound(-dir as Dir).name}`} onClick={flip}>
          <svg className={dir > 0 ? 'right' : ''} viewBox="0 0 40 40" aria-hidden="true"><path d="M37 20H6M20 5L5 20l15 15" /></svg>
          <b>{theme.unnumbered ? <TrainMark /> : line.code}</b><span>{to.name}<small>{to.en}</small></span>
        </button>}
        {ev ? <><div className="goals tier">{[
          [ev.base.event.block ? '撐過' : '載完', grade >= 1, false], [`${ev.base.event.good} 組內`, grade >= 2, sent > ev.base.event.good], [`${ev.base.event.best} 組內`, grade >= 3, sent > ev.base.event.best],
        ].map(([t, ok, lost], k) => <span key={k} title={lost ? `已經用了 ${sent} 組` : undefined} className={ev.phase === 'done' && ok ? 'got fresh' : lost ? 'lost' : ''}><Stars n={k + 1} />{t}</span>)}</div>
          <SurgeStats base={ev.base} out={ev.out} xs={ev.xs} /></> : <>
        {(!still || best < ALL) && <button className={`goals ${upTo >= ALL ? 'free' : course.goals.some((_, k) => goalName(k).includes(farName)) ? 'long' : ''}`} data-pop data-hint="goals" aria-label="目標" onClick={(e) => open({ kind: 'goals' }, e.currentTarget)}>
          {upTo >= ALL ? <><span className="done"><i><Check /></i>{num(ALL)}級目標</span>{level.extras.map((x) => <span key={x.id} title={x.name} className={`${hasExtra(x.id) ? 'done' : ''} ${!wave && win?.extra.includes(x.id) ? 'fresh' : ''}`}><i>{hasExtra(x.id) && <Check />}</i>{x.peak ? `${x.peak}%` : x.spot ? `${name(x.spot.i)} ${x.spot.max} 分` : x.far ? `${farName} ${x.far} 分` : `小站 ${x.local} 分`}</span>)}{level.extras.length > 1 && <span className={duoNow ? 'done' : ''}><i>{duoNow && <Check />}</i>兩項同時</span>}</>
            : <>{batch[0] > 0 && <span className="done"><i><Check /></i>早尖峰{num(MORNING)}級</span>}{course.goals.map((_, k) => k).slice(...batch).map(chip)}</>}
        </button>}
        <dl>
          {def.meets ? <div className="big" data-hint="rate"><dt>轉乘平均等</dt><dd>{waitNow === null ? '—' : waitNow.toFixed(1)}<small> 分</small></dd></div> : <div data-hint="rate" className={`big ${offGoal ? 'off' : ''}`}><dt title={offGoal ? '目標看的是人多的方向' : undefined}>{offGoal ? '反方向（不計入目標）' : '目前混雜率'}</dt><dd><button aria-pressed={showCrowd} title="顯示或隱藏各區間混雜率" onClick={() => { setShowCrowd(!showCrowd || diagram); setDiagram(false); }}>{crowdNow === null || !plan.services.length ? '—' : crowdNext !== null ? <Fall from={crowdNow} to={crowdNext} /> : `${Math.round(crowdNow)}%`}</button></dd></div>}
          {/* 沉浸畫面收起其他數字，沒達標的這一項照樣留著 */}
          {far && (!still || far.over) && r && !(narrow && !still && (r.conflicts.length > 0 || jammed || (limit && !far.over))) && <div title={level.far.label}><dt>{farName}</dt><dd className={far.over ? 'over' : ''}>{far.v.toFixed(1)}<small> / {far.max} 分</small></dd></div>}
          {!still && <>{(!narrow || !(limit || far) || !!r?.conflicts.length) && !(narrow && jammed) && <div><dt>撞線</dt><dd>{tools.has('times') ? <button title="開啟運行圖" onClick={() => setDiagram(true)}>{r ? r.conflicts.length : '—'}<small> 處</small></button> : <>{r ? r.conflicts.length : '—'}<small> 處</small></>}</dd></div>}
          {limit && r && !(narrow && (r.conflicts.length > 0 || far?.over)) && <div title={limit.label}><dt>{num(line.slowOnly!.flat().length)}站平均</dt><dd className={Math.round(r.localMin * 10) / 10 > limit.max ? 'over' : ''}>{r.localMin.toFixed(1)}<small> / {limit.max} 分</small></dd></div>}
          {gate && (!narrow || jammed) && <div title={`一小時通過${gate.name}的班次`}><dt>{gate.name}</dt><dd className={jammed ? 'over' : ''}>{gate.used}<small> / {gate.max} 班</small></dd></div>}
          <div><dt>車輛</dt>{pools.length ? <dd>{pools.map((p) => <span key={p.name} className={`pool${p.used > p.all ? ' over' : ''}`}><small>{p.name.replace('車', '')} </small>{p.used}<small>/{p.all}</small></span>)}</dd> : <dd>{r ? r.fleet : '—'}<small> / {level.fleet} {unit}</small></dd>}</div>
          {tools.has('express') && <div data-hint="trust"><dt>{FUND.name}</dt><dd><button title={`額度 ${money(trust - gain)}，已用 ${money(spent)}，可用 ${money(left)}。按一下開啟軌道檢視`} onClick={() => go('hard')}><Coin /><small>已用 </small>{spent}<small> / </small>{trust - gain}<small> {FUND.unit}</small></button></dd></div>}</>}
          {(!far || (still && !far.over)) && <div className="riders"><dt>搭乘人次</dt><dd>{r ? fmt(r.up.riders + r.down.riders) : '—'}</dd></div>}
        </dl></>}
      </footer>

      {film && <FilmView film={film} main={main} onEnd={cutFilm} />}
      {(poster || trophy) && <Poster plan={day.plan} won={trophy} onClose={() => { setPoster(false); setTrophy(false); }} />}
      {hint && <Spotlight hint={hint} onClose={closeHint} {...(hint.tour && { step: [TOUR.findIndex((h) => h.id === hint.id) + 1, TOUR.length] as [number, number], onSkip: skipTour })} />}
      {pop && <Popover rect={pop.rect} onClose={closePop} board={pop.kind === 'menu'} label={{ clock: '時鐘', menu: '選單', goals: '目標', guide: '新手引導', lines: '換一條路線', junction: '跨線橫渡線', surge: '疏運任務', station: '車站', gear: '區間設備', dwell: '停車時間', section: '區間', train: '列車' }[pop.kind]}>
        {pop.kind === 'lines' && <LineList now={def.id} onPick={(id) => { setPop(null); switchTo(id); }} onCity={onCity} look={def.routes && { focus: gaze, onFocus: watch, plan: partPlan, result: r }} />}
        {pop.kind === 'clock' && <ClockPanel when={period.name} />}
        {pop.kind === 'menu' && <Board onClose={closePop} note={`${def.source}${def.fiction ?? '軌道設備的位置是示意，現實中這條線沒有快車。'}${sys.own}`} groups={[
          { name: '進度', en: 'Progress', items: [
            { icon: PICT.home, name: '回到主選單', en: 'Main Menu', act: onHome },
            { icon: PICT.city, name: '選擇路線', en: 'Choose Line', act: onCity },
            { icon: PICT.undo, name: '復原上一步', en: 'Undo', act: undo, disabled: history.length < 2 || !!ev },
            { icon: PICT.save, name: '匯出進度', en: 'Export', act: () => { keepLine(def.id, progress); download(cityNow()); setPop(null); } },
            { icon: PICT.open, name: '匯入進度', en: 'Import', disabled: !!ev, act: () => pickFile((s) => { if (!s) { setNote('這個檔案不是這個遊戲的進度，或內容已經損壞。目前的進度沒有改變。'); setPop(null); return; } if (mayAdopt(s)) { lost.current = true; adopt(s); location.reload(); } }) },
            ...(boxOpen() ? [{ icon: PICT.calm, name: '拿到沙盒試', en: 'Try in Sandbox', disabled: !!ev || !plan.services.length, act: () => onBox(plan) }] : []),
            { icon: PICT.restart, name: '這條線重來', en: 'Restart Line', act: () => { if (!best || confirm(`要把${line.name}從頭開始嗎？這條線的進度會清空，其他路線不變。${cross?.link.built ? '跨線橫渡線會一起拆掉。' : ''}`)) restart(); } },
            ...(tutorial && !all && tools.size < UNLOCKS.length ? [{ icon: PICT.tools, name: '開放全部工具', en: 'Unlock All Tools', act: () => { setAll(true); setPop(null); } }] : []),
          ] },
          { name: '服務', en: 'Information', items: [
            { icon: PICT.goal, name: '目標', en: 'Goals', disabled: !!ev, act: () => setPop({ kind: 'goals', rect: pop.rect }) },
            ...(tutorial ? [{ icon: PICT.hint, name: '新手引導', en: 'Guide', disabled: !!ev, act: () => setPop({ kind: 'guide', rect: pop.rect }) }] : []),
            { icon: PICT.poster, name: '停車案內圖', en: 'Stopping Guide', disabled: !!ev || !plan.services.length, act: () => { setPop(null); setPoster(true); } },
            { icon: PICT.folk, name: `各站人數：${folk ? '顯示' : '隱藏'}`, en: 'Station Counts', pressed: folk, disabled: !!ev, act: () => { setFolk(!folk); savePref(FOLK, !folk); } },
            { icon: quiet ? PICT.mute : PICT.sound, name: `音效：${quiet ? '關' : '開'}`, en: quiet ? 'Sound Off' : 'Sound On', pressed: !quiet, act: () => { setMuted(!quiet); setQuiet(!quiet); } },
            { icon: PICT.calm, name: `沉浸畫面：${airy ? '開' : '關'}`, en: 'Scenic View', pressed: airy, act: () => { setAiry(!airy); savePref(AIRY, !airy); } },
            { icon: PICT.bell, name: `站內聲音：${ambient ? '開' : '關'}`, en: 'Station Sounds', pressed: ambient, act: () => { setAmbient(!ambient); savePref(AMBIENT, !ambient); } },
          ] },
        ]} />}
        {pop.kind === 'goals' && <>
          <h2>目標 <Info>時間含等車。達成過的目標會保留，之後改班表也不會消失。</Info></h2>
          {([['早尖峰', level, 0], ['晚尖峰', evening, MORNING]] as const).map(([title, l, from]) => (from === 0 || best >= from) && <div key={title}>
            <h3>{title}<small>{from ? `早尖峰的${num(MORNING)}級也要成立` : def.aim ?? toward(line.peakDir)}</small></h3>
            {best >= from + l.goals.length ? <div className="row"><span>{goalText(from + l.goals.length - 1)}</span><b>全部達成</b></div> : l.goals.map((g, i) => <div key={i} className="row"><span>{goalText(from + i)}{from + i === best && <small>{g.teach}</small>}</span>{from + i < best ? <b>達成</b> : <Money v={g.trust} plus />}</div>)}
          </div>)}
          {part && best < ALL && levelOf(period.id).goals.length > 0 && <><hr /><h3>{period.name}現在</h3>{waitNow !== null && <div className="row"><span>轉乘平均等</span><b>{waitNow.toFixed(1)} 分</b></div>}<div className="row"><span>{levelOf(period.id).far.label}</span><b>{part.result.farMin.toFixed(1)} 分</b></div><div className="row"><span>{levelOf(period.id).local.label}（上限 {levelOf(period.id).local.max} 分）</span><b>{part.result.localMin.toFixed(1)} 分</b></div><div className="row"><span>預備車</span><b>{level.fleet - part.result.fleet} {unit}</b></div></>}
          {best >= ALL && level.extras.length > 0 && <><hr /><h3>進階要求 <Info>早尖峰，順序不限。都要先符合{goalText(MORNING - 1).split('，留')[0]}。</Info></h3>
            {level.extras.map((x) => <div key={x.id} className="row"><span>{x.name}<small>{x.who}：{x.teach}</small></span>{extra.includes(x.id) ? <b>達成</b> : <Money v={1} plus />}</div>)}
            {level.extras.length > 1 && <div className="row"><span>同一份班表同時做到兩項<small>最後的挑戰</small></span><b>{duo ? '達成' : '紀念章'}</b></div>}</>}
          {(lean !== null || fewest !== null) && <hr />}
          {lean !== null && !def.meets && <div className="row"><span>{level.goals[1].peak}% 以下的最少用車</span><b>{lean} {unit}</b></div>}
          {fewest !== null && <div className="row"><span>{num(ALL)}級全達成的最少佔用額度</span><b>{money(fewest)}</b></div>}
        </>}
        {pop.kind === 'guide' && <>
          <h2>新手引導</h2>
          <label className="row"><span>自動出現 <Info>用到新東西時，照亮它一次。</Info></span><input type="checkbox" checked={guided} onChange={(e) => setGuided(e.target.checked)} /></label>
          <hr />
          {replayable(now).map((h) => <button key={h.id} className="opt" onClick={() => { setPop(null); if (still && ['trust', 'goals'].includes(h.target)) setMode('system'); showHint(h); }}><b>{h.tour ? '從頭看一次' : h.title}</b><small>{h.tour ? '混雜率、塞爆的車站、怎麼解決' : h.more}</small></button>)}
          {!replayable(now).length && <p className="mute">達成第一個目標後，這裡會出現可以重看的提示。</p>}
        </>}
        {pop.kind === 'surge' && <SurgeCard wide={tools.has('platform')} base={base0} record={records[pop.id]} blocked={!amNew || busy ? '正在計算班表。' : (through ? !job?.cut && clash && asIs : blocked.am || blocked[jobAt]) ? '目前的平常班表還不能開，先把它修好。' : halt ? (job?.cut ? halt : temp ? `上次的臨時班表現在不能開：${halt}` : '正在計算班表。') : null} onStart={enter} onReset={temp ? resetTemp : null} />}
        {pop.kind === 'surge' && through && <p className="mute">疏運時直通車停開，照{line.name}自己的班表。</p>}
        {pop.kind === 'junction' && cross && states && <JunctionPanel {...{ cross, plan, before, states }} pending={pending || !pmNew} stat={am?.stat ?? null} room={inOrder(cross.side, left, roomOf(farDef!.id, FREE))} need={need} onFix={fixCross} />}
        {pop.kind === 'station' && (ev ? <SurgeStation i={pop.i} ev={ev} /> : <StationInfo i={pop.i} plan={plan} counts={counts} transfer={cur.stations[pop.i].transfer} medals={ALL_EVENTS.filter((e) => e.place === pop.i && records[e.id]).map((e) => `${e.name} ${starText(records[e.id].grade)}`)} {...{ tools, left }} shown={part} far={levelOf(period.id).far.label} site={still ? undefined : sites.find((s) => s.i === pop.i)} hard={mode === 'hard'} dir={dir} onToggle={() => togglePassing(pop.i)} onPlatform={() => togglePlatform(pop.i)} />)}
        {pop.kind === 'station' && junction && pop.i === junction.j.at[junction.side] && <button className="txt cross-open" onClick={() => setPop({ kind: 'junction', rect: pop.rect })}>跨線橫渡線</button>}
        {pop.kind === 'gear' && <SectionGear {...{ line, plan, tools, left }} i={pop.i} onSet={(v) => setPoints(pop.i, v)} onQuad={() => toggleQuad(pop.i)} />}
        {pop.kind === 'dwell' && partPlan.services[pop.service] && <DwellInfo i={pop.i} fixed={partPlan.services[pop.service].id === THRU} service={partPlan.services[pop.service]} shown={part} onSet={(at, v) => setDwell(partPlan.services[pop.service].id, at, v)} onAuto={() => autoDwell(partPlan.services[pop.service].id, pop.i)} />}
        {pop.kind === 'train' && <TrainInfo car={pop.car} />}
        {built && 'i' in pop && built.at === `${pop.kind}${pop.i}` && <Effect from={built.from} to={pending ? null : part?.result ?? null} period={period.id} />}
        {pop.kind === 'section' && <SectionInfo i={pop.i} dir={dir} od={cur.od!} service={shown?.plan.services[pop.service]?.name ?? ''} crowd={side?.crowd[pop.service]?.[pop.i] ?? null} />}
      </Popover>}
    </div>
  );
}

/** 慢車停在 i 站讓車時，避得開的是下游哪一站的追撞：離 i 最近的那一處 */
function clashAfter(line: Line, r: Result, i: number, name: (i: number) => string) {
  const l = r.conflicts.filter((c) => c.dir === line.peakDir && ['overtake', 'close', 'platform'].includes(c.kind) && (c.to - i) * line.peakDir > 0).map((c) => c.to).sort((a, b) => (a - b) * line.peakDir);
  return l.length ? name(l[0]) : undefined;
}
interface Shot { peak: number; stuck: number; /** 各站每小時有幾人上不了車 */ left: number[]; packed: number; far: number; reserve: number; /** 轉乘平均等幾分 */ wait: number; /** 各轉乘站每一批人等多久 */ meets: MeetWait[] }
function snapshot({ line, level }: LineDef, r: Result, flow: Flow, plan: Plan): Shot {
  const left = leftBehind(line.stations.length, flow, line.peakDir);
  return { peak: r.peak?.value ?? 0, stuck: left.reduce((a, b) => a + b, 0), left, packed: packed(line, r, 180, plan), far: r.farMin, reserve: level.fleet - r.fleet, wait: line.meets ? waitOf(line, r) : 0, meets: meetWaits(line, r) };
}
/** 晚尖峰達成時的說明 */
function evenings({ line, level, course, pm: evening }: LineDef, plan: Plan, pm: Evaluated | null, from: number, to: number) {
  const MORNING = level.goals.length, ALL = course.goals.length;
  if (!pm || to <= MORNING) return [];
  const r = pm.result, own = differs(plan, 'pm'), out: string[] = [];
  if (from <= MORNING) out.push(own ? `只改傍晚的班距，最擠降到 ${Math.round(crowdOf(r))}%。` : `同一份班表，傍晚也撐住了：最擠 ${Math.round(crowdOf(r))}%。`);
  if (to >= ALL) out.push(`${evening.far.label}平均 ${r.farMin.toFixed(1)} 分，傍晚留下 ${level.fleet - r.fleet} ${unitOf(line)}預備車。`);
  return out;
}
function compare({ line, level }: LineDef, a: Shot, b: Shot, from: number, to: number) {
  const about = (v: number) => fmt(Math.round(v / 100) * 100), out: string[] = [];
  for (let k = from; k < to; k++) {
    const g = level.goals[k], old = level.goals[k - 1];
    if (g.wait) {
      if (k === from && a.wait - b.wait > 0.05) {
        out.push(`轉乘平均等：${a.wait.toFixed(1)} → ${b.wait.toFixed(1)} 分。`);
        // 改善最多的那一站：省下多少人的多少時間
        const best = b.meets.map((m) => ({ m, was: a.meets.find((x) => x.m === m.m && x.dir === m.dir)?.min ?? m.min })).sort((x, y) => (y.was - y.m.min) * y.m.people - (x.was - x.m.min) * x.m.people)[0];
        if (best && best.was - best.m.min > 0.5) out.push(`${line.stations[best.m.m.i].name}的 ${fmt(Math.round(best.m.people / 10) * 10)} 人，原本等 ${best.was.toFixed(1)} 分，現在 ${best.m.min.toFixed(1)} 分。`);
      }
      if (g.reserve && b.reserve > a.reserve) out.push(`預備車：${a.reserve} → ${b.reserve} ${unitOf(line)}。`);
      continue;
    }
    if (g.reserve) { if (b.reserve > a.reserve) out.push(`預備車：${a.reserve} → ${b.reserve} ${unitOf(line)}。`); continue; }
    if (g.far && !old?.far) { out.push(`${level.far.label}：平均 ${a.far.toFixed(1)} → ${b.far.toFixed(1)} 分。`); continue; }
    if (a[k ? 'packed' : 'stuck'] < 50) { if (!out.length) out.push(`最擠的一段：${Math.round(a.peak)}% → ${Math.round(b.peak)}%。`); continue; } // 原本就沒有人受影響
    if (k) { out.push(`搭上 180% 以上列車的人：每小時 ${about(a.packed)} → ${about(b.packed)} 人。`); continue; }
    const i = a.left.indexOf(Math.max(...a.left));
    if (b.left[i] < 50) out.push(`${line.stations[i].name}月台疏通了，每班車都上得去。`);
    out.push(`每小時上不了車的人：${about(a.stuck)} → ${about(b.stuck)} 人。`);
  }
  return out;
}

/** 依 Junction.lines 的順序排列：side 是自己在第幾條 */
const inOrder = <T,>(side: 0 | 1, own: T, far: T): [T, T] => (side ? [far, own] : [own, far]);
/** 提示結尾：問句不再加句號 */
const stop = (t: string) => (/[。？！]$/.test(t) ? t : `${t}。`);
const SURGE_AT = 2; // 【教學以外的路線，達成幾級後出現疏運】
const BUSY = 110; // 【走完一天時，擠到幾 % 就放慢】
const SPACING = 15000; // 【兩則提示至少隔多久】毫秒
const AGAIN = 20000; // 【新手教學同一步停手多久後再提示】毫秒
const NONE = new Set<Tool>(), STOPS = new Set<Tool>(['stops']), noop = () => {};

const IDLE = 6000; // 【沒有操作多久後淡出切換列與選單】毫秒

