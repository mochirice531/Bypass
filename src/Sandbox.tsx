import { Info } from './ui/Info.tsx';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BOX, boxEvent, firstEvent, fleetRange, gap, plainTune, show, tuned, tuneKey, unitText, type BoxEvent, type Pin, type Tune } from './core/box.ts';
import { unitOf } from './core/cars.ts';
import { crowdBy, crowdOf, eventLine, eventPeriod, eventPlan, slotOf } from './core/day.ts';
import { setLane, toggleStop } from './core/edit.ts';
import { judge, shortDwells, waitOf } from './core/goals.ts';
import { turnSpots } from './core/hardware.ts';
import { makeFlow, type Flow } from './core/live.ts';
import { poolUse } from './core/pools.ts';
import { forksOf, leavesOf, onRoute, slowOnly } from './core/route.ts';
import { gateOf } from './core/gate.ts';
import { prepare, simulate, tooFar, people as crowdSize } from './core/surge.ts';
import { withService } from './core/services.ts';
import { FUND, money, spentOn } from './core/trust.ts';
import { toolsAt, type Tool } from './core/unlock.ts';
import type { Dir, Hardware, Plan, Points } from './core/types.ts';
import type { LineId } from './data/line.ts';
import { isOwn, type OwnId } from './data/network.ts';
import { LINES, plainOf } from './data/lines/index.ts';
import { Routes } from './ui/LineList.tsx';
import { joinPlan } from './core/join.ts';
import { HOURS, periodAt, periodOf, PERIODS, type PeriodId } from './data/periods.ts';
import { systemFor } from './data/systems.ts';
import { Board, PICT } from './ui/Board.tsx';
import { boxNow, boxOf, IDEAS, keepBox, mainPlan, SLOTS, type BoxLine } from './ui/box.ts';
import { DwellInfo, Effect, SectionInfo, StationInfo, TrainInfo } from './ui/Cards.tsx';
import { Clock, ClockPanel, PlayButton, Popover, RateButton, useClash } from './ui/Chrome.tsx';
import { calm, changeFlow, hourNow, live, restartFlow, setDay, setHour, setPlaying, setWalking, useHour, usePlaying } from './ui/clock.ts';
import { DayStrip, type Crowd } from './ui/DayStrip.tsx';
import { Diagram, joinsOf, LineKey } from './ui/Diagram.tsx';
import { LongTrains, Signals, SectionGear } from './ui/Hardware.tsx';
import { ArrowIcon, ClockIcon, Coin, DiagramIcon, HardIcon, MenuIcon, NextIcon, PlatformIcon, RouteIcon, Say, SystemIcon, TrainMark } from './ui/icons.tsx';
import { LineContext, useLine, useTheme } from './ui/line.ts';
import { LineView, type Mode, type Pick, type Strip, midOf } from './ui/LineView.tsx';
import { lookTo } from './ui/shape.ts';
import { Meets } from './ui/Meets.tsx';
import { keepOwn, ownItem } from './ui/own.ts';
import { Poster } from './ui/Poster.tsx';
import { Help, MakeTask, Solved } from './ui/Quest.tsx';
import { addTask, keepQuest, lineFor, stamp, type Quest } from './ui/tasks.ts';
import { learned } from './ui/save.ts';
import { breaks, mark as markTask, met, NEEDS, TASK, valueOf as needValue } from './core/task.ts';
import { PlatformView } from './ui/Platform.tsx';
import { FOLK, readPref, savePref } from './ui/prefs.ts';
import { PeriodPanel, ServicePanel } from './ui/Services.tsx';
import { isMuted, play, setMuted } from './ui/sound.ts';
import { advice as surgeAdvice, eventClock, Feed, near, RunText, SurgePanel, SurgeStats } from './ui/Surge.tsx';
import { SurgeStation } from './ui/SurgeStatus.tsx';
import { fmt } from './ui/text.ts';
import { useDock } from './ui/Dock.ts';
import { useFollow } from './ui/useFollow.ts';
import { useAdvice, useDay, useEvaluation, useStagger, type Evaluated } from './ui/useEvaluation.ts';
import { useSurge, type Kept, type Surge, type SurgeActs } from './ui/useSurge.ts';
import './ui/box.css';

type Tab = Mode | 'set';
const CondIcon = () => <svg className="i" viewBox="0 0 34 34" aria-hidden="true"><path d="M4 9h13M25 9h5M4 25h5M17 25h13" /><circle cx="21" cy="9" r="4" /><circle cx="13" cy="25" r="4" /></svg>;
const TABS: { id: Tab; name: string; en: string; icon: ReactNode }[] = [
  { id: 'route', name: '路線', en: 'Route', icon: <RouteIcon /> }, { id: 'system', name: '運行系統', en: 'Services', icon: <SystemIcon /> }, { id: 'hard', name: '軌道', en: 'Tracks', icon: <HardIcon /> }, { id: 'set', name: '條件', en: 'Conditions', icon: <CondIcon /> },
];
type Pop = (Pick | { kind: 'clock' } | { kind: 'menu' } | { kind: 'lines' }) & { rect: DOMRect };
const ALL = toolsAt(0, true), NONE = new Set<Tool>(), noop = () => {}, PLENTY = 9999, SETTLE = 120; // 【拖桿停下多久才重算】毫秒
const BUSY = 110; // 【走完一天時，擠到幾 % 就放慢】
const times = (v: number) => `${+v.toFixed(2)} 倍`;

interface Props { id: LineId; /** 從主線帶過來的班表 */ bring?: Plan; onHome: () => void; /** 換一條路線 */ onLines: () => void; /** 到路線工坊 */ onShop: (id?: OwnId) => void; /** 解題：開局、條件與限制照題目 */ quest?: Quest; /** 打開一題 */ onTask: (id: string) => void }
/** 沙盒的外層：套用玩家調整的條件。只寫沙盒自己的存檔，不碰主線的進度 */
export function Sandbox({ id, bring, ...rest }: Props) {
  const { quest } = rest, base = quest ? lineFor(quest.task) : LINES[id]!, brought = useMemo(() => bring && joinPlan(base, bring), []), [saved] = useState((): BoxLine => (quest ? { slots: quest.slots, at: quest.at, tune: quest.task.tune, pin: base.meets ? 'wait' : 'crowd', event: null } : boxOf(base))), [tune, setTune] = useState(saved.tune), [used, setUsed] = useState(saved.tune);
  useEffect(() => { const t = setTimeout(() => setUsed(tune), SETTLE); return () => clearTimeout(t); }, [tune]);
  const def = useMemo(() => tuned(base, used), [base, tuneKey(used)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <LineContext value={def}><Desk {...{ saved, tune, setTune, bring: brought }} {...rest} /></LineContext>;
}

function Desk({ saved, tune, setTune, bring, onHome, onLines, onShop, quest: from, onTask }: Omit<Props, 'id'> & { saved: BoxLine; tune: Tune; setTune: (t: Tune) => void }) {
  const def = useLine(), main = plainOf(def), theme = useTheme(), sys = systemFor(def.id), { line, lineAt, lineOf, level, levelOf } = def, unit = unitOf(line), t = from?.task, start = t?.start ?? main.level.start, mine1 = isOwn(def.id) ? ownItem(def.id) : undefined, draft = mine1?.draft, name = (i: number) => line.stations[i].name;
  /** 三格班表，各自記得復原的步驟；空的一格是空清單。從主線帶過來的放進第一個空格，沒有空格就接在目前這一格後面，可以復原 */
  const [desk, setDesk] = useState<{ hist: Plan[][]; at: number }>(() => {
    const hist = saved.slots.map((p) => (p ? [p] : [])), free = hist.findIndex((h) => !h.length), fresh = !t && !boxNow().lines[def.id], at = !bring || fresh ? saved.at : free < 0 ? saved.at : free;
    return { hist: bring ? hist.map((h, k) => (k !== at ? h : fresh ? [bring] : [...h, bring])) : hist, at };
  });
  const [q, setQ] = useState(from), [sheet, setSheet] = useState<'make' | 'help' | 'done' | null>(null), [tips, setTips] = useState(() => !!t && !learned()), keepQ = (patch: Partial<Quest>) => { setQ((o) => o && { ...o, ...patch }); keepQuest(t!.id, patch); };
  const { hist, at } = desk, plan = hist[at].at(-1)!, [pin, setPin] = useState(saved.pin), [event, setEvent] = useState(saved.event), [ideas, setIdeas] = useState(boxNow().ideas), [idea, setIdea] = useState(() => Math.floor(Math.random() * IDEAS.length));
  const [tab, setTab] = useState<Tab>(bring ? 'system' : 'route'), mode: Mode = tab === 'set' ? 'route' : tab, [diagram, setDiagram] = useState(false), [dir, setDir] = useState<Dir>(() => def.dirs[periodAt(hourNow()).id]), [strip, setStrip] = useState<Strip>('crowd'), [gaze, setGaze] = useState<number | null>(null), [showCrowd, setShowCrowd] = useState(true);
  const [selected, setSelected] = useState(plan.services[0]?.id ?? ''), [timing, setTiming] = useState<string | null>(null), [pop, setPop] = useState<Pop | null>(null), [folk, setFolk] = useState(() => readPref(FOLK, false)), [quiet, setQuiet] = useState(isMuted()), [poster, setPoster] = useState(false);
  const [note, setNote] = useState(() => (t ? '' : bring ? `主線的班表複製到${SLOTS[at]}了。這裡怎麼改，主線都不會變。` : Object.keys(boxNow().lines).length ? '' : `沙盒不限建設額度，也沒有目標。人數與車輛在「條件」調整${mine1 ? '。這條路線是玩家自製，不是官方作品。' : '，怎麼改都不影響主線。'}`));
  const box = useRef<HTMLElement>(null), opener = useRef<HTMLElement | SVGElement | null>(null), [width, setWidth] = useState(1200), [tall, setTall] = useState(500);
  const hour = useHour(), period = periodAt(hour), cur = lineAt(hour), day = useDay(plan, hour), part = day.view(period.id), shown = day.view(slotOf(hour)) ?? part, partPlan = part?.src ?? plan, pending = !day.fresh('am') || !day.fresh(period.id);
  const spent = spentOn(line, start.hardware, plan.hardware), left = t && t.limits.fund !== null ? t.limits.fund - spent : PLENTY, { ev, start: enterSurge, stop: leaveSurge, rebase, acts } = useSurge(noop), inEvent = useRef(false);
  inEvent.current = !!ev;
  const loose = useClash(`${def.id}${at}${period.id}${ev ? 'ev' : ''}`, ev || !part || pending ? null : [...new Set(part.result.conflicts.map((c) => midOf(line, c.at, c.to)))]);

  // ---- 改班表與切換三格 ----
  const push = (l: Plan[], p: Plan, replace = false) => (p === l.at(-1) ? l : [...(replace && l.length > 1 ? l.slice(0, -1) : l.slice(-BOX.undo)), p]);
  const edit = useCallback((fn: (p: Plan) => Plan, replace = false) => { setNote(''); setDesk((d) => { const now = d.hist[d.at].at(-1)!, next = fn(now), no = t && next !== now && breaks(def, t, next); if (no) { queueMicrotask(() => setNote(no)); return d; } return { ...d, hist: d.hist.map((h, k) => (k === d.at ? push(h, next, replace) : h)) }; }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const undo = useCallback(() => { if (!inEvent.current) setDesk((d) => ({ ...d, hist: d.hist.map((h, k) => (k === d.at && h.length > 1 ? h.slice(0, -1) : h)) })); }, []);
  const jump = useRef(false);
  const goSlot = (k: number) => {
    if (k === at) return;
    play('tap'); jump.current = true; setPop(null); setTiming(null);
    setNote(hist[k].length ? '' : `${SLOTS[at]}複製到${SLOTS[k]}了。改一改${SLOTS[k]}，再按${SLOTS[at]}切回去比較。`);
    setDesk((d) => ({ at: k, hist: d.hist.map((h, i) => (i === k && !h.length ? [d.hist[d.at].at(-1)!] : h)) }));
  };
  const copyTo = (k: number) => { setDesk((d) => ({ ...d, hist: d.hist.map((h, i) => (i === k ? push(h, d.hist[d.at].at(-1)!) : h)) })); setNote(`${SLOTS[at]}複製到${SLOTS[k]}了。`); setPop(null); };
  const full = useRef(false);
  useEffect(() => {
    const slots = hist.map((h) => h.at(-1) ?? null);
    if (!(t ? keepQuest(t.id, { slots, at }) : keepBox({ last: def.id, ideas, lines: { ...boxNow().lines, [def.id]: { slots, at, tune, pin, event } } })) && !full.current) { full.current = true; setNote('這個瀏覽器不能存檔，關閉後沙盒的內容會消失。'); }
  }, [hist, at, tune, pin, event, ideas, def.id]);
  useEffect(() => { if (!plan.services.some((s) => s.id === selected)) setSelected(plan.services[0]?.id ?? ''); }, [plan, selected]);

  const [built, setBuilt] = useState<{ at: string; from: Evaluated['result'] } | null>(null);
  const build = (fn: (h: Hardware) => Hardware) => { play('build'); if (part && !pending) setBuilt({ at: pop && 'i' in pop ? `${pop.kind}${pop.i}` : 'line', from: part.result }); edit((p) => { const hardware = fn(p.hardware); return hardware === p.hardware ? p : { ...p, hardware }; }); };
  const flick = (l: number[], i: number) => (l.includes(i) ? l.filter((x) => x !== i) : [...l, i].sort((a, b) => a - b));
  const setPoints = (i: number, v: Points | null) => build((h) => { const points = { ...h.points }; if (v) points[i] = v; else delete points[i]; return { ...h, points }; });
  const setDwell = (id: string, l: number[], sec: number | null) => edit((p) => ({ ...p, services: p.services.map((s) => { if (s.id !== id) return s; const dwell = { ...s.dwell }; for (const i of l) if (sec === null) delete dwell[i]; else dwell[i] = sec; return { ...s, dwell }; }) }));
  const fillDwell = useCallback(() => {
    if (!part) return;
    const bad = shortDwells(part.plan, part.result).map((x) => `${part.plan.services[x.service].id}:${x.station}`);
    edit((p) => ({ ...p, services: p.services.map((s) => ({ ...s, dwell: Object.fromEntries(Object.entries(s.dwell ?? {}).filter(([i]) => !bad.includes(`${s.id}:${i}`))) })) }));
  }, [part, edit]);
  /** 點路線圖上的「快」「慢」：這種車在那一段換軌道 */
  const tapLane = useCallback((k: number, stations: number[], fast: boolean) => { const { id } = partPlan.services[k]; setSelected(id); play('tap'); edit((p) => ({ ...p, services: p.services.map((s) => (s.id === id ? setLane(s, stations, fast, line, p.hardware.platform) : s)) })); }, [partPlan, edit]); // eslint-disable-line react-hooks/exhaustive-deps
  const tapStop = useCallback((k: number, i: number) => { const { id } = partPlan.services[k]; setSelected(id); play('tap'); edit((p) => { const old = p.services.find((s) => s.id === id)!, next = toggleStop(old, i, line); return next === old ? p : { ...p, services: p.services.map((s) => (s === old ? next : s)) }; }); }, [partPlan, edit]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 版面、鍵盤與字卡 ----
  useLayoutEffect(() => {
    const el = box.current!, fit = () => { setWidth(el.clientWidth - 1); const h = (q: string) => document.querySelector<HTMLElement>(q)?.offsetHeight ?? 0; setTall(innerHeight - h('header') - h('footer') - h('.day') - 62); }, ro = new ResizeObserver(fit);
    ro.observe(el); addEventListener('resize', fit);
    return () => { ro.disconnect(); removeEventListener('resize', fit); };
  }, []);
  const closePop = useCallback(() => { setPop(null); opener.current?.focus?.(); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePop();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    }, down = (e: PointerEvent) => { if (!(e.target as Element).closest('.pop,[data-pop]')) setPop(null); };
    addEventListener('keydown', key); addEventListener('pointerdown', down);
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', down); };
  }, [undo, closePop]);
  const open = useCallback((p: Pick | { kind: 'clock' | 'menu' | 'lines' }, el: Element, rect?: DOMRect) => { opener.current = el as HTMLElement; setBuilt(null); setPop((old) => (old && old.kind === p.kind && !('i' in p) ? null : ({ ...p, rect: rect ?? el.getBoundingClientRect() } as Pop))); }, []);
  const go = (t: Tab) => { setTab(t); setDiagram(false); setPop(null); box.current!.scrollTop = 0; };
  /** 編排班表時停在時段的代表小時 */
  const editing = tab !== 'route' || diagram;
  useLayoutEffect(() => { if (t) setHour(periodOf(t.period).hour); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (editing && !inEvent.current) setHour(periodAt(hourNow()).hour); }, [editing]);
  useEffect(() => { setWalking(!editing && !pop && !ev); }, [editing, pop, ev]);
  const visit = useCallback((h: number) => { setHour(h); setPop(null); }, []), turned = useRef(period.id);
  useEffect(() => { if (turned.current !== period.id) { turned.current = period.id; setDir(def.dirs[period.id]); } }, [period, def]);

  // ---- 能不能開、列車上路 ----
  const verdictOf = (id: PeriodId, e: Evaluated | null) => (e ? judge(lineOf(id), levelOf(id), e.plan, e.result) : null), fresh = PERIODS.map((p) => day.fresh(p.id));
  const verdicts = useMemo(() => Object.fromEntries(PERIODS.map((p, k) => [p.id, verdictOf(p.id, fresh[k])])) as Record<PeriodId, ReturnType<typeof verdictOf>>, [...fresh, def]); // eslint-disable-line react-hooks/exhaustive-deps
  const here = verdicts[period.id], bad = PERIODS.filter((p) => verdicts[p.id]?.blocked).map((p) => p.id), good = useRef(new Map<number, { e: Evaluated; flow: Flow | null }>());
  const flowOf = useCallback((h: number) => { const g = good.current.get(h); return g ? (g.flow ??= makeFlow(lineAt(h), g.e.plan, g.e.result)) : null; }, [lineAt]);
  useLayoutEffect(() => setDay(flowOf, (h) => { const g = good.current.get(h); return !!g && crowdOf(g.e.result) >= BUSY; }), [flowOf]);
  const ready = HOURS.map((h) => day.fresh(slotOf(h))), running = useRef(false);
  useLayoutEffect(() => {
    HOURS.forEach((h, k) => { const e = ready[k], v = verdicts[periodAt(h).id]; if (e && v && !v.blocked && good.current.get(h)?.e.result !== e.result) good.current.set(h, { e, flow: null }); });
    if (inEvent.current) return;
    const flow = flowOf(hourNow()), el = box.current!;
    if (!flow || flow === live.flow) return;
    if (!running.current) {
      running.current = true; restartFlow(flow, 24 * 60); setPlaying(!calm);
      lookTo(el, line.parent && el.clientWidth < 900 ? forksOf(line)[0] : (shown?.result.peak?.section ?? 0) + 1, { center: true });
    } else if (jump.current) { jump.current = false; restartFlow(flow); } else changeFlow(flow, 0, 2600); // 切換三格時，列車馬上照那一份跑
  }, [...ready, verdicts]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 釘選一個數字，每次改班表和上一版比 ----
  const seen = shown ?? part, r = seen?.result, valueOf = (p: Pin, e: Evaluated | null) => (p === 'fund' ? spent : !e ? null : p === 'crowd' ? crowdOf(e.result) : p === 'far' ? e.result.farMin || null : p === 'wait' ? waitOf(lineOf(period.id), e.result) : e.result.fleet);
  const label: Record<Pin, string> = { crowd: '最擠', far: levelOf(period.id).far.label, wait: '轉乘平均等', fleet: '車輛', fund: FUND.name };
  const score = here && !here.blocked ? valueOf(pin, day.fresh(period.id)) : null, mark = `${pin}|${period.id}|${tuneKey(def.box)}`, last = useRef<{ mark: string; plan: Plan; at: number; value: number } | null>(null), [diff, setDiff] = useState<{ good: boolean | null; text: string; than: string; from: string } | null>(null);
  useEffect(() => {
    if (score === null) return;
    const old = last.current;
    if (old?.mark === mark && old.plan === plan) return;
    // 條件、時段或釘選的數字換了就重新開始比，不同的條件不能互相比
    setDiff(old?.mark === mark ? { ...gap(pin, old.value, score, unitText(pin, line)), than: old.at === at ? '剛才' : SLOTS[old.at], from: show(pin, old.value) } : null);
    last.current = { mark, plan, at, value: score };
  }, [score, plan, mark, at]); // eslint-disable-line react-hooks/exhaustive-deps
  const compared = diff && score !== null && last.current?.plan === plan && last.current.mark === mark ? diff : null;
  /** 環狀線沒有人從頭坐到尾，不列這一項 */
  const noFar = !!r && plan.services.length > 0 && !r.farMin, pins: Pin[] = [def.meets ? 'wait' : 'crowd', ...(noFar ? [] : ['far' as const]), 'fleet', 'fund'], pools = seen ? poolUse(lineOf(period.id), seen.plan, seen.result) : [];
  const text = (p: Pin) => { const v = plan.services.length ? valueOf(p, seen) : p === 'fund' ? spent : null; return v === null ? '—' : show(p, v); };

  // ---- 撞線時的幫忙，和主線相同 ----
  const clash = here?.blocked === 'conflict', advice = useAdvice(part, period.id, clash, left), sites = !pending && clash && advice ? advice.sites : [], canStagger = clash && period.id === 'am' && !def.meets && !pending;
  const [failed, setFailed] = useState<Plan | null>(null), spread = useStagger(canStagger ? part : null, 'am', (v) => {
    if (!v) { setFailed(plan); setNote('錯不開，出發時刻怎麼調都還會撞線。換一個班距，或蓋待避線讓慢車先讓開。'); return; }
    play('goal'); edit((p) => (p === plan ? { ...plan, services: v.services } : p));
    setNote(v.left ? `自動錯開了幾班車，還剩 ${v.left} 處撞線。` : '自動錯開了幾班車，沒有撞線了。');
  });

  // ---- 突然湧入的人潮，沿用疏運 ----
  const job = useMemo(() => (event && !t && (tab === 'set' || ev) ? boxEvent(def, event) : null), [def, event, tab === 'set', !!ev]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 快車每站都停會撞線的那份班表，疏運時就照平常的停靠站 */
  const [strict, setStrict] = useState<Plan | null>(null), asIs = strict === plan, task = useMemo(() => (job && asIs ? { ...job, keep: true as const } : job), [job, asIs]), jobAt: PeriodId = task ? eventPeriod(task) : 'night';
  const usual = useMemo(() => (task ? eventPlan(plan, task) : null), [plan, task]), normal = useEvaluation(usual, jobAt), check = task && normal.current && !normal.pending ? judge(lineOf(jobAt), levelOf(jobAt), normal.current.plan, normal.current.result) : null;
  useEffect(() => { if (check?.blocked && !asIs) setStrict(plan); }, [check?.blocked, asIs, plan]);
  const ready1 = useMemo(() => (task && normal.current && check && !check.blocked ? prepare(eventLine(lineAt(task.hour), task), task, normal.current.plan, normal.current.result, level.fleet) : null), [task, normal.current, check?.blocked]); // eslint-disable-line react-hooks/exhaustive-deps
  const kept = useRef<{ key: string; v: Kept } | null>(null), eventKey = JSON.stringify(event), [look, setLook] = useState<'platform' | 'track'>('platform');
  useEffect(() => { if (ev?.phase === 'plan' && ready1 && ready1 !== ev.base) rebase(ready1); }, [ready1]); // eslint-disable-line react-hooks/exhaustive-deps
  const enter = () => { if (!ready1) return; setPop(null); setNote(''); setDiagram(false); enterSurge(ready1, mode, kept.current?.key === eventKey ? kept.current.v : undefined); box.current!.scrollTop = 0; };
  const leave = () => { const v = leaveSurge(); if (v) kept.current = { key: eventKey, v }; setPop(null); };
  const scene = ev ? (ev.phase !== 'plan' && look === 'platform' ? 'platform' : 'track') : null;
  useLayoutEffect(() => { const el = box.current!; if (scene === 'track') lookTo(el, ev!.base.event.place, { center: true }); else if (scene === 'platform') el.scrollTop = 0; }, [scene]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 畫面 ----
  const crowds = useMemo(() => HOURS.map((h): Crowd | null => { const e = day.view(slotOf(h)); if (!e) return null; const v = crowdBy(e.result), up = lineAt(h).peakDir < 0; return { in: up ? v[0] : v[1], out: up ? v[1] : v[0] }; }), ready); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => ({ inn: cur.stations.map((s) => s.inn), out: cur.stations.map((s) => s.out) }), [cur]), spots = useMemo(() => [...new Set([...turnSpots(line, plan.hardware, 'from'), ...turnSpots(line, plan.hardware, 'to')])].sort((a, b) => a - b), [line, plan.hardware]);
  const bound = (d: Dir) => { const l = (d > 0 ? leavesOf(line) : [0]).map((i) => line.stations[i]); return { name: l.map((s) => s.name).join('・'), en: l.map((s) => s.en).join(' / ') }; }, to = bound(dir), side = r && (dir === cur.peakDir ? r.up : r.down), hits = r ? r.conflicts.filter((c) => c.dir === dir).length : 0;
  const marks = sites.length ? sites.map((s) => ({ i: s.i, text: money(s.cost), site: true, onOpen: (el: Element) => open({ kind: 'station', i: s.i }, el) })) : event ? [{ i: event.i, text: `湧入 ${fmt(event.people)} 人`, icon: 'concert', onOpen: () => go('set') }] : [];
  const meeting = !!def.meets && tab === 'system', rows = Math.min(4, plan.services.length), below = meeting ? 400 : tab === 'system' ? 76 + 44 * rows : tab === 'hard' ? 190 : tab === 'set' ? 250 : 0;
  const docked = ev ? 'surge' : diagram || tab === 'route' ? null : tab, dock = useDock(docked, selected), closePop0 = () => { if (pop) setPop(null); }, gate = part ? gateOf(def, part.plan) : null, jammed = !!gate && gate.used > gate.max;
  useFollow({ main: box, line: cur, plan, shown: pending ? null : part?.plan ?? null, side: side || null, on: docked === 'system' && !meeting });
  const tweak = (patch: Partial<Tune>) => setTune({ ...tune, ...patch }), setStation = (i: number, v: number) => { const { [i]: _, ...others } = tune.stations; tweak({ stations: v === 1 ? others : { ...others, [i]: v } }); }, changed = tuneKey(tune) !== tuneKey(plainTune(main));
  // ---- 解題 ----
  const done = t && day.fresh(t.period), marked = t && done ? markTask(def, t, plan, done) : null, seenAt = t && day.view(t.period);
  const hand = () => {
    if (!t || !q) return; if (!marked) { setNote('正在計算，等一下再交卷。'); return; }
    play('tap');
    if (marked.passed) { play('goal'); if (!q.won || done!.result.fleet <= q.won.fleet) keepQ({ won: { plan, fleet: done!.result.fleet } }); if (q.mine) keepQ({ task: { ...t, answer: plan } }); setPop(null); setSheet('done'); return; }
    const tries = q.tries + 1; keepQ({ tries });
    setNote(`${marked.blocked ? `還不能交卷。${marked.blocked}` : `還差一點。${marked.values.filter((v) => !v.ok).map((v) => `${v.need.kind === 'far' ? def.levelOf(t.period).far.label : NEEDS[v.need.kind]}現在 ${show(v.need.kind, v.value)}${unitText(v.need.kind, line)}`).join('、')}。`}${!q.mine && tries >= TASK.clue && q.seen === 0 ? '可以看提示了。' : ''}`);
  };
  const clue = !!q && !q.mine && !!t?.answer && q.tries >= TASK.clue;
  const untie = () => { if (!spread.busy) spread.start(); };
  const say = ((): { text: string; blocked?: boolean; label?: string; act?: () => void; more?: ReactNode } | null => {
    if (note) return { text: note, label: '知道了', act: () => setNote('') };
    if (day.error) return { text: '計算發生錯誤，請復原上一步。', blocked: true, label: '復原上一步', act: undo };
    if (here?.blocked) {
      const back = hist[at].length > 1 ? { label: '復原上一步', act: undo } : {}, lead = `${period.name}：${here.message}`, back1 = t ? hist[at].length > 1 ? { label: '復原上一步', act: undo } : {} : null;
      if (!plan.services.length) return { text: lead, label: '加開全程車', act: () => { play('tap'); edit((p) => withService(def, p, 'full').plan); go('system'); } };
      if (here.blocked === 'dwell') return { text: lead, blocked: true, label: '改回自動', act: fillDwell };
      if (back1 && here.blocked === 'fleet') return { text: lead, blocked: true, ...back1 };
      if (here.blocked === 'fleet') return { text: `${lead}也可以在「條件」把車輛上限調高。`, blocked: true, label: '看條件', act: () => go('set') };
      if (jammed) return { text: `${lead}${gate!.name}一小時最多過 ${gate!.max} 班，現在排了 ${gate!.used} 班，車排不開。少開 ${gate!.used - gate!.max} 班${def.signal && !plan.hardware.signal ? '，或在軌道檢視更新號誌' : ''}。`, blocked: true, ...back };
      if (sites.length) return { text: `${lead}黑色標記的站蓋待避線，撞線會變少。`, blocked: true, ...(tab === 'hard' ? back : { label: '看軌道', act: () => go('hard') }) };
      if (clash && !pending && advice === undefined) return { text: `${lead}正在找能讓慢車待避的站。`, blocked: true, ...back };
      if (canStagger && !jammed && failed !== plan) return { text: `${lead}班次不用變，先試著把幾班車提早一點出發。`, blocked: true, label: spread.busy ? '正在找' : '自動錯開', act: untie };
      return { text: lead, blocked: true, ...back };
    }
    const far = bad.find((id) => id !== period.id);
    if (far) return { text: `${periodOf(far).name}的班表還不能開，那個時段照上一版行駛。`, label: `看${periodOf(far).name}`, act: () => visit(periodOf(far).hour) };
    if (t) return { text: marked?.passed ? '要求都做到了。按「交卷」。' : q!.cold ? `${t.text}遊戲更新過，這一題可能解不開。` : q!.mine && !t.answer ? '從開局排到符合要求，再按「交卷」。自己過關後才能匯出。' : t.text };
    if (!ideas) return null;
    const x = IDEAS[idea];
    return { text: `試試看：${x.text}`, label: '換一句', act: () => { const k = (idea + 1) % IDEAS.length; setIdea(k); const p = IDEAS[k].pin; setPin((p === 'crowd' && def.meets) || (p === 'far' && noFar) ? pins[0] : p); }, more: <button className="txt quiet" onClick={() => setIdeas(false)}>不用提議</button> };
  })();
  /** 共用軌道的線：正在看哪一條，和主線相同 */
  const route = ev ? undefined : def.routes?.find((x) => x.end === gaze), watch = (end: number | null) => { play('tap'); setPop(null); setGaze(end); const own = end !== null && plan.services.find((s) => onRoute(line, s, end)); if (own) setSelected(own.id); };
  const people = tune.stations[pop?.kind === 'station' ? pop.i : -1] ?? 1, mine = mainPlan(def.id);

  return (
    <div className="app boxed" data-period={period.id} data-sign={theme.sign} data-ink={def.ink === '#111' ? 'dark' : undefined} style={{ ...theme.vars, '--line': def.color, '--on-line': def.ink } as React.CSSProperties}>
      <header>
        <button className="badge" data-pop={def.routes ? true : undefined} disabled={!!ev} aria-label={`${t ? `挑戰：${t.title}` : `沙盒：${line.name}`}，${def.routes ? '選擇看哪一條線' : t ? '回挑戰' : '換一條路線'}`} title={def.routes ? '選擇看哪一條線' : t ? '回挑戰' : '換一條路線'} onClick={(e) => (def.routes ? open({ kind: 'lines' }, e.currentTarget) : onLines())}>
          <span className="logo" aria-hidden="true" style={route && { background: route.color, color: route.ink }}>{route ? route.code : theme.unnumbered ? <TrainMark /> : line.code}</span><span className="names"><h1>{t?.title ?? route?.name ?? line.name}</h1><small><b className="box-tag">{t ? '挑戰' : '沙盒'}</b>{t ? <span className="made">{line.name}{t.draft && '（玩家自製）'}</span> : mine1 && <span className="made">玩家自製</span>}</small></span>
        </button>
        {ev ? <div className="sign" role="group" aria-label="檢視模式"><span className="tag">{ev.base.event.name}</span>
          {ev.phase !== 'plan' && ([['platform', '月台', 'Platform', <PlatformIcon />], ['track', '軌道', 'Tracks', <HardIcon />]] as const).map(([id, t, en, icon]) => <button key={id} aria-label={t} aria-pressed={look === id} onClick={() => { setLook(id); setPop(null); box.current!.scrollTop = 0; }}>{icon}<span>{t}<small>{en}</small></span><ArrowIcon /></button>)}
        </div> : <div className="sign four" role="group" aria-label="檢視模式">{TABS.filter((m) => !t || m.id !== 'set').map((m) => <button key={m.id} aria-label={m.name} aria-pressed={!diagram && tab === m.id} onClick={() => go(m.id)}>{m.icon}<span>{m.name}<small>{m.en}</small></span><ArrowIcon /></button>)}</div>}
        <div className="tools">
          {!ev && <button className="ico" aria-label="復原上一步" title={`復原上一步，還能退 ${hist[at].length - 1} 步`} disabled={hist[at].length < 2} onClick={undo}><i className="undo">{PICT.undo}</i></button>}
          {!ev && <button className="ico wide named" aria-label="運行圖" title="運行圖" aria-pressed={diagram} onClick={() => { setDiagram(!diagram); setPop(null); box.current!.scrollTop = 0; }}><DiagramIcon /><span>運行圖</span></button>}
          {ev ? <>{ev.phase === 'run' && <RateButton onSteady={acts.steady} />}<span className="ico wide"><ClockIcon /><Clock /></span></> : <><PlayButton /><button className="ico wide" data-pop aria-label="調整時刻" title="調整時刻" aria-expanded={pop?.kind === 'clock'} onClick={(e) => open({ kind: 'clock' }, e.currentTarget)}><ClockIcon /><Clock /></button></>}
          <button className="ico" data-pop aria-label="選單" title="選單" aria-expanded={pop?.kind === 'menu'} onClick={(e) => open({ kind: 'menu' }, e.currentTarget)}><MenuIcon /></button>
        </div>
      </header>
      {tips && <div className="tips"><ol><li>「運行系統」可以改多久一班、停哪些站</li><li>灰色的格子越黑，那一段越擠</li><li>要求寫在最下面，都做到就按「交卷」</li></ol><button className="txt on" onClick={() => setTips(false)}>知道了</button></div>}
      <div className="deck">
      <main ref={box} onScroll={() => { if (pop) setPop(null); }}>
        <div className={`stage ${diagram && !ev ? 'top' : ''}`} style={{ '--w': `${width}px` } as React.CSSProperties}>
          {ev ? <>
            {scene === 'platform' ? <PlatformView ev={ev} width={width} room={tall - 290} /> : <LineView {...{ line, theme, dir, width }} room={tall - 300} mode="hard" plan={ev.base.plan} flow={null} showCrowd={false} shown={null} surge={ev.base.event} tools={NONE} strip="crowd" onStrip={noop} onFillDwell={noop} onPick={open} onToggleStop={noop} />}
          </> : diagram ? part && <>
            <div className="panel problems"><b>{hits ? `這個方向有 ${hits} 處撞線` : part.result.conflicts.length ? '這個方向沒有撞線' : '班表可以成立'}</b><LineKey plan={part.plan} joins={joinsOf(line, part.plan, part.result.trains.filter((t) => t.dir === dir)).length > 0} />{part.result.conflicts.length > hits && <button className="txt" onClick={() => setDir(-dir as Dir)}>反方向還有 {part.result.conflicts.length - hits} 處</button>}</div>
            <Diagram line={line} shown={part} dir={dir} width={width} focus={gaze} />
          </> : <LineView {...{ theme, mode, dir, width, marks }} focus={gaze} showCrowd={showCrowd && !meeting} line={cur} plan={partPlan} shown={seen} flow={folk || (tab === 'set' && width >= 700) ? counts : null} room={tall - below} onPick={open} onToggleStop={tapStop} onLane={tapLane} burst={loose} strip={mode !== 'route' ? strip : 'crowd'} onStrip={setStrip} onFillDwell={fillDwell} tools={ALL} below={docked && !meeting ? dock.fold : undefined} />}
        </div>
      </main>
      {docked && <section ref={dock.ref} key={docked} className={`dock ${dock.wide ? 'wide' : ''} ${meeting || docked === 'surge' ? 'tall' : ''}`} onScroll={closePop0}>
        {ev && <div className="panel">{scene === 'track' && ev.phase === 'run' && <Feed ev={ev} />}<SurgePanel ev={ev} acts={acts} width={width} /></div>}
        {!ev && !diagram && tab === 'system' && <div className="panel system">
          {def.meets && <Meets line={cur} shown={part} edit={period.id === 'am' ? edit : undefined} />}
          <p className="hint">{period.id !== 'am' ? `${period.name}只能改多久一班` : '點車站，加入或取消停靠'} <Info label="編排班表的規則">{period.id !== 'am' ? '沒有改的沿用早尖峰。停靠站、起訖站與軌道全天共用。' : `最外側的停靠站就是起訖站。${spots.length ? `中途能掉頭：${spots.map(name).join('、')}。` : ''}`}</Info></p>
          {((canStagger && !jammed) || spread.busy) && say?.act !== untie && <p className="knock" role="status"><span>有 {part!.result.conflicts.length} 處撞線。班次數量不變，試著把幾班車提早一點出發。</span><button className="txt on" disabled={spread.busy} onClick={spread.start}>{spread.busy ? '正在找' : '自動錯開'}</button></p>}
          {period.id === 'am' ? <ServicePanel {...{ line, plan, shown: part, tools: ALL, edit, selected, timing }} focus={gaze} onSelect={setSelected} onTiming={setTiming} /> : <PeriodPanel {...{ line, plan, edit, selected }} focus={gaze} id={period.id} open onSelect={setSelected} />}
        </div>}
        {!ev && !diagram && tab === 'hard' && <div className="panel">
          <p className="points"><b>{FUND.name}</b><strong><Coin />已用 {money(spent)}</strong>{!t ? <Info>沙盒不限額度，數字留著方便比較。</Info> : <span className="mute">{t.limits.fund === null ? '這一題不限額度。' : t.limits.fund ? `這一題最多用 ${t.limits.fund} 億。` : '這一題不能蓋任何設施。'}</span>}</p>
          {def.longer && <LongTrains plan={plan} left={left} onToggle={() => build((h) => ({ ...h, long: !h.long }))} />}
          {def.signal && <Signals plan={plan} left={left} onToggle={() => build((h) => { const { signal, ...rest } = h; return signal ? rest : { ...h, signal: true }; })} />}
          {built?.at === 'line' && <Effect from={built.from} to={pending ? null : part?.result ?? null} period={period.id} />}
          <p className="hint">點車站或兩站之間，蓋設施 <Info label="蓋設施的規則"><b>正線方向固定，不能在正線上掉頭。</b>點車站設置待避線，點兩站之間設置增建軌道、橫渡線與袋狀軌。位置為示意。</Info></p>
        </div>}
        {!ev && !diagram && tab === 'set' && <Conditions {...{ tune, tweak, setStation, event, setEvent, changed }} onReset={() => setTune(plainTune(main))} onMake={() => setSheet('make')} onStart={enter} state={!event ? null : check?.blocked && asIs ? `${periodOf(jobAt).name}的班表還不能開。${check.message}` : !ready1 ? '正在計算班表。' : { reserve: ready1.reserve }} limit={job?.limit ?? 0} />}
      </section>}
      </div>

      {!ev && <DayStrip {...{ crowds, hour, dir }} whole={editing} bad={bad} goal={null} onPick={visit} />}
      {ev ? <BoxStatus ev={ev} acts={acts} onBegin={() => { setLook('platform'); acts.begin(); }} onLeave={leave} /> : say && <div className={`status ${say.blocked ? 'blocked' : ''}`} role="status"><span><Say text={say.text} /></span>{say.act && <button className="txt" onClick={say.act}>{say.label}</button>}{say.more}{t && clue && <button className="txt" onClick={() => setSheet('help')}>看提示</button>}{t && <button className={`txt ${marked?.passed ? 'pulse' : 'on'}`} onClick={hand}>交卷</button>}</div>}
      <footer className={pending ? 'pending' : ''}>
        {ev ? <button className="bound" aria-label="離開，回沙盒" title="離開，回沙盒" onClick={leave}><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M37 20H6M20 5L5 20l15 15" /></svg><span>離開<small>Exit</small></span></button>
          : <button className="bound" title="切換方向" aria-label={`往${to.name}，按一下切換成往${bound(-dir as Dir).name}`} onClick={() => { play('tap'); setDir(-dir as Dir); }}><svg className={dir > 0 ? 'right' : ''} viewBox="0 0 40 40" aria-hidden="true"><path d="M37 20H6M20 5L5 20l15 15" /></svg><b>{theme.unnumbered ? <TrainMark /> : line.code}</b><span>{to.name}<small>{to.en}</small></span></button>}
        {ev ? <SurgeStats base={ev.base} out={ev.out} xs={ev.xs} /> : <>
          <div className="slots" role="group" aria-label="三格班表">{SLOTS.map((s, k) => <button key={s} aria-pressed={k === at} className={hist[k].length ? '' : 'empty'} aria-label={hist[k].length ? `班表${s}` : `班表${s}，空的。按一下把${SLOTS[at]}複製過來`} title={hist[k].length ? `切換到班表${s}` : `把${SLOTS[at]}複製到${s}，再各自修改`} onClick={() => goSlot(k)}>{s}</button>)}</div>
          {t ? <dl className="goals">{t.needs.map((n) => { const v = seenAt && plan.services.length ? needValue(def, t.period, n.kind, seenAt.result) : null; return <div key={n.kind} className={v !== null && met(n, v) && !marked?.blocked ? 'ok' : ''}><dt>{n.kind === 'far' ? def.levelOf(t.period).far.label : NEEDS[n.kind]}{t.period !== 'am' && `（${periodOf(t.period).name}）`}</dt><dd>{v === null ? '—' : show(n.kind, v)}{v !== null && unitText(n.kind, line)}<small>要 {show(n.kind, n.max)}{unitText(n.kind, line)}以下</small></dd></div>; })}</dl> : <dl className="pins">
            <div className="big"><dt>{label[pin]}<small>已釘選</small></dt><dd>{pin === 'crowd' ? <button aria-pressed={showCrowd} title="顯示或隱藏各區間混雜率" onClick={() => { setShowCrowd(!showCrowd || diagram); setDiagram(false); }}>{text(pin)}{text(pin) !== '—' && '%'}</button> : <>{text(pin)}{text(pin) !== '—' && <small>{unitText(pin, line)}</small>}</>}</dd>
              <dd className="diff" role="status">{!plan.services.length ? '有班表才能比' : here?.blocked ? '修好才能比' : compared ? <span className={compared.good === null ? '' : compared.good ? 'better' : 'worse'}>{compared.good === null ? `和${compared.than}一樣` : `比${compared.than}${compared.text}`}{compared.good !== null && <small>　原本 {compared.from}</small>}</span> : pending ? '計算中' : '改班表就會比較'}</dd></div>
            {pins.filter((p) => p !== pin).map((p) => <div key={p}><dt>{label[p]}</dt><dd><button title="釘選這個數字，每次改班表都比較" aria-label={`${label[p]} ${text(p)}${unitText(p, line)}，按一下釘選`} onClick={() => { play('tap'); setPin(p); }}>{p === 'fleet' && pools.length ? pools.map((x) => <span key={x.name} className={`pool${x.used > x.all ? ' over' : ''}`}><small>{x.name.replace('車', '')} </small>{x.used}<small>/{x.all} </small></span>) : <>{text(p)}<small>{p === 'fleet' ? ` / ${level.fleet} ${unit}` : unitText(p, line)}</small></>}</button></dd></div>)}
            {gate && (width >= 700 || jammed) && <div title={`一小時通過${gate.name}的班次`}><dt>{gate.name}</dt><dd className={jammed ? 'over' : ''}>{gate.used}<small> / {gate.max} 班</small></dd></div>}
            <div><dt>撞線</dt><dd><button title="開啟運行圖" onClick={() => setDiagram(true)}>{r ? r.conflicts.length : '—'}<small> 處</small></button></dd></div>
          </dl>}</>}
      </footer>

      {poster && <Poster plan={plan} stamp={q?.won ? stamp(q.task.title, q.won.fleet, q.seen, unit) : undefined} onClose={() => setPoster(false)} />}
      {sheet === 'make' && <MakeTask {...{ def, at, tune }} base={main} now={period.id} slots={hist.map((h) => h.at(-1) ?? null)} resultOf={(id) => day.fresh(id)?.result ?? null} onMake={(x) => { addTask(x, true); onTask(x.id); }} onClose={() => setSheet(null)} />}
      {sheet === 'help' && q && <Help {...{ def, q }} onSee={(seen) => keepQ({ seen })} onPut={() => { const k = hist.findIndex((h) => !h.length), to = k < 0 ? (at + 1) % SLOTS.length : k; jump.current = true; setDesk((d) => ({ at: to, hist: d.hist.map((h, i) => (i === to ? push(h, q.task.answer!) : h)) })); setSheet(null); setNote(`出題者的解法放進${SLOTS[to]}了。`); }} onClose={() => setSheet(null)} />}
      {sheet === 'done' && q && done && <Solved {...{ def, q, plan }} result={done.result} onPoster={() => { setSheet(null); setPoster(true); }} onList={onLines} onClose={() => setSheet(null)} />}
      {pop && <Popover rect={pop.rect} onClose={closePop} board={pop.kind === 'menu'} label={{ clock: '時鐘', menu: '選單', lines: '看哪一條線', station: '車站', gear: '區間設備', dwell: '停車時間', section: '區間', train: '列車' }[pop.kind]}>
        {pop.kind === 'clock' && <ClockPanel when={period.name} />}
        {pop.kind === 'menu' && <Board onClose={closePop} note={`${mine1 || t ? '' : '沙盒有自己的存檔，不會改到主線的班表、額度與路線。'}${def.source}${sys.own}`} groups={[
          { name: '班表', en: 'Timetable', items: [
            { icon: PICT.home, name: '回到主選單', en: 'Main Menu', act: () => { leave(); onHome(); } },
            { icon: PICT.city, name: t ? '回挑戰' : '換一條路線', en: t ? 'Challenges' : 'Choose Line', act: () => { leave(); onLines(); } },
            ...(t ? [] : mine1 ? draft ? [
              { icon: PICT.open, name: '回路線工坊', en: 'Workshop', act: () => { leave(); onShop(draft.id); } },
              { icon: PICT.save, name: `${SLOTS[at]}設成開局`, en: 'Set as Start', disabled: !!ev || !!here?.blocked, act: () => { const ok = keepOwn({ id: draft.id, draft: { ...draft, start: plan } }); setNote(ok ? `${SLOTS[at]}設成這條路線的開局班表了。匯出檔案時會一起帶著。` : '這個瀏覽器存不下了。'); setPop(null); } },
            ] : [] : [{ icon: PICT.open, name: '拿主線的班表', en: 'Copy from Main', disabled: !!ev || !mine, act: () => { edit(() => mine!); setNote(`主線的班表放進${SLOTS[at]}了。不要的話，按復原。`); setPop(null); } }]),
            ...(t ? [] : [{ icon: PICT.goal, name: '做成題目', en: 'Make a Challenge', disabled: !!ev || !plan.services.length || !!here?.blocked, act: () => { setPop(null); setSheet('make'); } }]),
            { icon: PICT.poster, name: '停車案內圖', en: 'Stopping Guide', disabled: !!ev || !plan.services.length, act: () => { setPoster(true); setPop(null); } },
            ...SLOTS.flatMap((s, k) => (k === at ? [] : [{ icon: PICT.save, name: `${SLOTS[at]}複製到${s}`, en: `Copy to ${'ABC'[k]}`, disabled: !!ev, act: () => copyTo(k) }])),
            { icon: PICT.restart, name: `${SLOTS[at]}從頭開始`, en: 'Start Over', disabled: !!ev, act: () => { edit(() => start); setNote(`${SLOTS[at]}換回開局的班表了。不要的話，按復原。`); setPop(null); } },
          ] },
          { name: '設定', en: 'Settings', items: [
            ...(t ? [] : [{ icon: PICT.flow, name: '條件改回原本', en: 'Reset Conditions', disabled: !!ev || !changed, act: () => { setTune(plainTune(main)); setPop(null); } },
            { icon: PICT.hint, name: `提議：${ideas ? '開' : '關'}`, en: 'Suggestions', pressed: ideas, act: () => setIdeas(!ideas) }]),
            { icon: PICT.folk, name: `各站人數：${folk ? '顯示' : '隱藏'}`, en: 'Station Counts', pressed: folk, act: () => { setFolk(!folk); savePref(FOLK, !folk); } },
            { icon: quiet ? PICT.mute : PICT.sound, name: `音效：${quiet ? '關' : '開'}`, en: quiet ? 'Sound Off' : 'Sound On', pressed: !quiet, act: () => { setMuted(!quiet); setQuiet(!quiet); } },
          ] },
        ]} />}
        {pop.kind === 'station' && (ev ? <SurgeStation i={pop.i} ev={ev} /> : <>
          <StationInfo i={pop.i} plan={plan} counts={counts} transfer={cur.stations[pop.i].transfer} medals={[]} tools={ALL} left={left} shown={part} far={levelOf(period.id).far.label} site={sites.find((s) => s.i === pop.i)} hard={mode === 'hard'} dir={dir} onToggle={() => build((h) => ({ ...h, passing: flick(h.passing, pop.i), platform: h.platform.filter((x) => x !== pop.i) }))} onPlatform={() => build((h) => (h.passing.includes(pop.i) || slowOnly(line, pop.i) ? { ...h, platform: flick(h.platform, pop.i) } : h))} />
          {mode === 'route' && !t && <><hr /><label className="row box-row"><span>這一站的人數 <Info>整天進出這一站的人一起變。</Info></span><input type="range" {...BOX.station} value={people} onChange={(e) => setStation(pop.i, +e.target.value)} /><b>{times(people)}</b></label>
            <div className="row"><button className="txt" onClick={() => { setEvent({ ...(event ?? firstEvent(main)), i: pop.i }); go('set'); }}>在這裡放人潮</button></div></>}
        </>)}
        {pop.kind === 'lines' && <div className="lines"><Routes def={def} look={{ focus: gaze, onFocus: watch, plan: partPlan, result: r }} /><button className="txt" onClick={onLines}>{t ? '回挑戰' : '換一條路線'}</button></div>}
        {pop.kind === 'gear' && <SectionGear {...{ line, plan }} tools={ALL} left={left} i={pop.i} onSet={(v) => setPoints(pop.i, v)} onQuad={() => build((h) => ({ ...h, quad: flick(h.quad, pop.i) }))} />}
        {pop.kind === 'dwell' && partPlan.services[pop.service] && <DwellInfo i={pop.i} service={partPlan.services[pop.service]} shown={part} onSet={(l, v) => setDwell(partPlan.services[pop.service].id, l, v)} onAuto={() => setDwell(partPlan.services[pop.service].id, [pop.i], null)} />}
        {pop.kind === 'train' && <TrainInfo car={pop.car} />}
        {built && 'i' in pop && built.at === `${pop.kind}${pop.i}` && <Effect from={built.from} to={pending ? null : part?.result ?? null} period={period.id} />}
        {pop.kind === 'section' && <SectionInfo i={pop.i} dir={dir} od={cur.od!} service={seen?.plan.services[pop.service]?.name ?? ''} crowd={side?.crowd[pop.service]?.[pop.i] ?? null} />}
      </Popover>}
    </div>
  );
}

/** 條件：車輛、全線人數、各站人數，以及突然湧入的人潮 */
function Conditions({ tune, tweak, setStation, event, setEvent, changed, state, limit, onReset, onStart, onMake }: { onMake: () => void; tune: Tune; tweak: (p: Partial<Tune>) => void; setStation: (i: number, v: number) => void; event: BoxEvent | null; setEvent: (e: BoxEvent | null) => void; changed: boolean; /** 人潮能不能開始：原因，或有幾組預備車 */ state: string | { reserve: number } | null; limit: number; onReset: () => void; onStart: () => void }) {
  const def = useLine(), main = plainOf(def), { line } = def, unit = unitOf(line), fleet = fleetRange(main), was = isOwn(def.id) ? '原本' : '主線', own = Object.entries(tune.stations), put = (p: Partial<BoxEvent>) => setEvent({ ...event!, ...p });
  return <div className="panel conds">
    <section>
      <h3>平常</h3>
      <label className="box-row"><span>車輛上限</span><input type="range" {...fleet} value={tune.fleet} onChange={(e) => tweak({ fleet: +e.target.value })} /><b>{tune.fleet} {unit}</b><small>{was} {main.level.fleet} {unit}</small></label>
      <label className="box-row"><span>全線人數</span><input type="range" {...BOX.people} value={tune.people} onChange={(e) => tweak({ people: +e.target.value })} /><b>{times(tune.people)}</b><small>{was} 1 倍</small></label>
      <div className="box-row"><span>單站人數</span><div className="box-chips">{own.length ? own.map(([i, v]) => <button key={i} className="txt" aria-label={`${line.stations[+i].name} ${times(v)}，改回原本`} title="改回原本" onClick={() => setStation(+i, 1)}>{line.stations[+i].name} {times(v)}<i aria-hidden="true">×</i></button>) : <span className="mute">點上面的車站調整。</span>}</div></div>
      {changed && <button className="txt quiet" onClick={onReset}>全部改回{was}的條件</button>}
      <button className="txt" onClick={onMake}>做成題目給朋友解</button>
    </section>
    <section>
      <h3>突然湧入的人潮 <Info>在任何一站放一場人潮，用省下的預備車載走。</Info></h3>
      {!event ? <><button className="txt" onClick={() => setEvent(firstEvent(main))}>放一場人潮</button></> : <>
        <div className="box-row two"><span>哪一站</span><span className="ends"><select aria-label="湧入的車站" value={event.i} onChange={(e) => put({ i: +e.target.value })}>{line.stations.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select><select aria-label="幾點" value={event.hour} onChange={(e) => put({ hour: +e.target.value })}>{HOURS.map((h) => <option key={h} value={h}>{h}:{BOX.lead}</option>)}</select></span></div>
        <label className="box-row"><span>人數</span><input type="range" {...BOX.crowd} value={event.people} onChange={(e) => put({ people: +e.target.value })} /><b>{fmt(event.people)} 人</b></label>
        <label className="box-row"><span>湧入多久</span><input type="range" {...BOX.minutes} value={event.minutes} onChange={(e) => put({ minutes: +e.target.value })} /><b>{event.minutes} 分</b></label>
        <div className="box-go"><button className="txt on fwd" disabled={typeof state === 'string' || !state} onClick={onStart}>準備疏運<NextIcon /></button><button className="txt quiet cut" onClick={() => setEvent(null)}>拿掉</button><small>{typeof state === 'string' ? state : state && `預備車 ${state.reserve} 組。月台超過 ${fmt(limit)} 人太久就失敗。`}</small></div>
      </>}
    </section>
  </div>;
}

/** 沙盒的疏運：沒有星數與額度，只說結果 */
function BoxStatus({ ev, acts, onBegin, onLeave }: { ev: Surge; acts: SurgeActs; onBegin: () => void; onLeave: () => void }) {
  const { base: b, xs, out: o, phase } = ev, e = b.event, playing = usePlaying(), name = (i: number) => b.line.stations[i].name, idle = useMemo(() => simulate(b, []), [b]), far = useMemo(() => phase === 'plan' && tooFar(b, ev.parking, xs), [phase, b, ev.parking, xs]);
  useEffect(() => {
    if (phase === 'done') return;
    const key = (k: KeyboardEvent) => { if (k.key !== ' ' || k.repeat || (k.target as Element).closest?.('button,select,input,[role=button]')) return; k.preventDefault(); if (phase !== 'plan') setPlaying(!playing); else onBegin(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [phase, playing, onBegin]);
  if (phase !== 'done') return <div className="status" role="status">{phase === 'plan' && !xs.length && !idle.fail ? <span><b>這場人潮，平常的車就載得完。</b>想難一點，可以離開後把人數調多。</span> : <RunText ev={ev} far={far} />}{phase === 'plan' ? <button className={`txt fwd ${far ? '' : 'pulse'}`} onClick={onBegin}>開始<NextIcon /></button> : <><button className={`txt ${playing ? '' : 'pulse'}`} onClick={() => setPlaying(!playing)}>{playing ? '暫停' : '繼續'}</button><button className="txt" onClick={() => acts.again()}>重來</button><button className="txt" onClick={acts.skip}>直接看結果</button></>}</div>;
  const tip = surgeAdvice(b, xs, o, ev.parking);
  return <div className={`status win ${o.fail ? 'fail' : ''}`} role="status"><strong>{o.fail ? '沒能載完' : '載完了'}</strong>
    <span>{o.fail ? <span>{o.fail.kind === 'platform' ? `${eventClock(e, o.fail.t)}，${name(o.fail.i)}月台擠了 ${near(o.fail.people)} 人，超過上限太久。` : `到了 ${eventClock(e, e.end)}，${name(o.fail.i)}還有 ${near(o.fail.people)} 人。`}{tip}</span> : <span>{eventClock(e, o.clear!)} 載完 {fmt(crowdSize(e))} 人，用了 {o.used} 組。最擠時{name(o.worst.i)}月台有 {near(o.worst.people)} 人。</span>}</span>
    <button className="txt" onClick={() => acts.again()}>再試一次</button><button className="txt on fwd" onClick={onLeave}>回沙盒<NextIcon /></button></div>;
}
