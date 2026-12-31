import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { LineId } from './data/line.ts';
import { LINES } from './data/lines/index.ts';
import { TRIAL, TRIAL_TASK } from './data/lines/trial.ts';
import { STAR_PAY } from './core/trust.ts';
import { JOINTS_EVENTS } from './data/joint.ts';
import { forget, Game } from './Game.tsx';
import { JointGame } from './Joint.tsx';
import { Sandbox, type Props as SandboxProps } from './Sandbox.tsx';
import type { Plan } from './core/types.ts';
import { BoxPick } from './ui/BoxPick.tsx';
import { Money } from './ui/icons.tsx';
import { SYSTEM_IDS } from './data/systems.ts';
import { systemOf, type OwnId, type SystemId } from './data/network.ts';
import { PLAIN } from './theme.ts';
import { openLine } from './ui/clock.ts';
import { City } from './ui/City.tsx';
import { LineContext } from './ui/line.ts';
import { Menu } from './ui/Menu.tsx';
import { Systems } from './ui/Systems.tsx';
import { Workshop } from './ui/Workshop.tsx';
import { owns } from './ui/own.ts';
import { openAny, Quests, takeTask, type Got } from './ui/Quests.tsx';
import { lineFor, quest, quests, openTrial } from './ui/tasks.ts';
import { isTaskLink, readLink } from './data/taskFile.ts';
import './ui/shell.css';
import './ui/themes.css';
import { cityNow, defOf, dropLine, enterSystem, keepJoint, systemNow, unlockAll } from './ui/save.ts';
import { boxNow } from './ui/box.ts';
import { resettle } from './ui/useJunction.ts';

const RingBox = lazy(() => import('./RingBox.tsx').then((m) => ({ default: m.RingBox })));
const RingGame = lazy(() => import('./RingGame.tsx').then((m) => ({ default: m.RingGame })));
type Page = { at: 'menu' | 'city' | 'system' | 'boxes' } | { at: 'shop'; id?: OwnId } | { at: 'tasks' } | { at: 'task'; id: string } | { at: 'box'; id: LineId; /** 從主線帶過去的班表 */ bring?: Plan } | { at: 'joint'; id: string } | { at: 'line'; id: LineId; focus?: string; round: number };
const query = new URLSearchParams(location.search), asked = query.get('line') as LineId | null;
/** 網址指定路線或檢視時直接進遊戲，供測試使用 */
const first = (): Page => {
  owns();
  if (query.get('page') === 'tasks') return { at: 'tasks' };
  if (query.get('page') === 'shop') return { at: 'shop' };
  if (query.get('trial') === 'cross') { openLine(TRIAL.line.stations.length); return { at: 'task', id: openTrial(TRIAL, TRIAL_TASK) }; }
  const own = query.get('box') as LineId | null;
  if (own && LINES[own]) { openLine(LINES[own].line.stations.length); return { at: 'box', id: own }; }
  const joint = JOINTS_EVENTS.find((e) => e.id === query.get('joint'));
  const sys = joint ? systemOf(joint.lines[0]) : asked && LINES[asked] ? systemOf(asked) : SYSTEM_IDS.find((id) => id === query.get('system'));
  if (sys) enterSystem(sys);
  if (query.get('page') === 'system') return { at: 'system' };
  if (query.get('page') === 'city') return { at: 'city' };
  if (joint) return { at: 'joint', id: joint.id };
  if (query.get('page') === 'menu' || !(query.has('line') || query.has('view') || query.has('tools') || query.has('fresh'))) return { at: 'menu' };
  const id = asked && LINES[asked] ? asked : systemNow().first;
  openLine(defOf(id).line.stations.length);
  return { at: 'line', id, round: 0 };
};

/** 測試用：先讀好沙盒與題目（之後就不碰瀏覽器的存檔了），並忘掉各路線還沒關的編輯過程 */
const unlock = () => { boxNow(); quests(); (Object.keys(LINES) as LineId[]).forEach(forget); unlockAll(); };
/** 環狀線的沙盒是另一個畫面 */
const SandboxOf = (p: SandboxProps) => (LINES[p.id]?.line.ring ? <Suspense fallback={null}><RingBox {...p} /></Suspense> : <Sandbox {...p} />);
/** 外層：主選單、選擇路線、正在排的路線。整座城市共用一份進度與一個時鐘 */
export function App() {
  const [page, setPage] = useState<Page>(first);
  const menu = useCallback(() => setPage({ at: 'menu' }), []), city = useCallback(() => setPage({ at: 'city' }), []);
  const systems = useCallback(() => setPage({ at: 'system' }), []), enter = useCallback((id: SystemId) => { enterSystem(id); setPage({ at: 'city' }); }, []);
  const line = useCallback((id: LineId, focus?: string) => { enterSystem(systemOf(id)); openLine(defOf(id).line.stations.length); setPage((p) => ({ at: 'line', id, focus, round: p.at === 'line' ? p.round + 1 : 0 })); }, []);
  /** 沙盒不換主線所在的系統 */
  const boxes = useCallback(() => setPage({ at: 'boxes' }), []), box = useCallback((id: LineId, bring?: Plan) => { openLine(LINES[id]!.line.stations.length); setPage({ at: 'box', id, bring }); }, []);
  const shop = useCallback((id?: OwnId) => setPage({ at: 'shop', id }), []);
  const tasks = useCallback(() => setPage({ at: 'tasks' }), []), task = useCallback((id: string) => { openLine(lineFor(quest(id)!.task).line.stations.length); setPage({ at: 'task', id }); }, []), [bad, setBad] = useState('');
  const got = useCallback((g: Got) => { if ('error' in g) setBad(g.error); else { setBad(''); if ('task' in g) task(g.task); else box(g.line); } }, [task, box]);
  // 題目的連結：收下之後把網址清乾淨，重新整理才不會又跳回來
  useEffect(() => { const { hash } = location; if (!isTaskLink(hash)) return; history.replaceState(null, '', location.pathname + location.search); void readLink(hash).then((r) => takeTask(r, got)); }, [got]);
  if (page.at === 'task') { const q = quest(page.id); if (q) return <SandboxOf key={page.id} id={q.task.line} quest={q} onHome={menu} onLines={tasks} onShop={shop} onTask={task} />; }
  if (page.at === 'box') return <SandboxOf key={page.id} id={page.id} bring={page.bring} onHome={menu} onLines={boxes} onShop={shop} onTask={task} />;
  if (page.at === 'line' && LINES[page.id]!.line.ring) return <LineContext value={LINES[page.id]!}><Suspense fallback={null}>
    <RingGame key={`${page.id}${page.round}`} onHome={menu} onCity={city} onSwitch={line} onBox={(plan) => box(page.id, plan)} onRestart={() => { dropLine(page.id); line(page.id); }} />
  </Suspense></LineContext>;
  if (page.at === 'line') return <LineContext value={defOf(page.id)}>
    <Game key={`${page.id}${page.round}`} focus={page.focus} onHome={menu} onCity={city} onSwitch={line} onBox={(plan) => box(page.id, plan)} onRestart={() => { dropLine(page.id).forEach(resettle); forget(page.id); line(page.id); }} />
  </LineContext>;
  if (page.at === 'joint') { const e = JOINTS_EVENTS.find((x) => x.id === page.id)!; return <Joined key={e.id} event={e} onLeave={city} />; }
  // 還沒選系統的兩頁不套用任何系統的樣式
  if (page.at !== 'city') return <div className="shell" style={PLAIN as React.CSSProperties}>{page.at === 'menu' ? <Menu onUnlock={unlock} onLine={line} onStart={systems} onBox={boxes} onShop={shop} onTasks={tasks} onFile={() => openAny(got)} bad={bad} /> : page.at === 'tasks' || page.at === 'task' ? <Quests onPlay={task} onBox={boxes} onLine={box} onBack={menu} /> : page.at === 'shop' ? <Workshop id={page.id} onEdit={shop} onPlay={box} onBack={menu} onList={() => shop()} /> : page.at === 'boxes' ? <BoxPick onPick={box} onBack={menu} onShop={shop} /> : <Systems onPick={enter} onBack={menu} />}</div>;
  const { theme } = systemNow();
  return <div className="shell" data-sign={theme.sign} style={theme.vars as React.CSSProperties}><City onSystems={systems} onLine={line} onJoint={(id) => setPage({ at: 'joint', id })} /></div>;
}

/** 城市事件：成績存進整座城市，獎勵只寫比上次多出來的部分 */
function Joined({ event: e, onLeave }: { event: (typeof JOINTS_EVENTS)[number]; onLeave: () => void }) {
  const [got, setGot] = useState(cityNow().joint[e.id]?.grade ?? 0), [more, setMore] = useState(0);
  return <JointGame event={e} got={got} onLeave={onLeave} reward={more > 0 && <span>兩條線各 <Money v={more} plus /></span>}
    onDone={(grade, used) => { setMore(Math.max(0, STAR_PAY[grade] - STAR_PAY[got])); setGot(Math.max(got, grade)); keepJoint(e.id, grade, used); }} />;
}
