import { useCallback, useState } from 'react';
import type { LineId } from './data/line.ts';
import { LINES } from './data/lines/index.ts';
import { STAR_PAY } from './core/trust.ts';
import { JOINTS_EVENTS } from './data/joint.ts';
import { forget, Game } from './Game.tsx';
import { JointGame } from './Joint.tsx';
import { Money } from './ui/icons.tsx';
import { taipeiMetro as theme } from './theme.ts';
import { openLine } from './ui/clock.ts';
import { City } from './ui/City.tsx';
import { LineContext } from './ui/line.ts';
import { Menu } from './ui/Menu.tsx';
import './ui/shell.css';
import { cityNow, keep, keepJoint } from './ui/save.ts';

type Page = { at: 'menu' | 'city' } | { at: 'joint'; id: string } | { at: 'line'; id: LineId; focus?: string; round: number };
const query = new URLSearchParams(location.search), asked = query.get('line') as LineId | null;
/** 網址指定路線或檢視時直接進遊戲，供測試使用 */
const first = (): Page => {
  if (query.get('page') === 'city') return { at: 'city' };
  if (JOINTS_EVENTS.some((e) => e.id === query.get('joint'))) return { at: 'joint', id: query.get('joint')! };
  if (query.get('page') === 'menu' || !(query.has('line') || query.has('view') || query.has('tools') || query.has('fresh'))) return { at: 'menu' };
  const id = asked && LINES[asked] ? asked : 'R';
  openLine(LINES[id]!.line.stations.length);
  return { at: 'line', id, round: 0 };
};

/** 外層：主選單、選擇路線、正在排的路線。整座城市共用一份進度與一個時鐘 */
export function App() {
  const [page, setPage] = useState<Page>(first);
  const menu = useCallback(() => setPage({ at: 'menu' }), []), city = useCallback(() => setPage({ at: 'city' }), []);
  const line = useCallback((id: LineId, focus?: string) => { openLine(LINES[id]!.line.stations.length); setPage((p) => ({ at: 'line', id, focus, round: p.at === 'line' ? p.round + 1 : 0 })); }, []);
  if (page.at === 'line') return <LineContext value={LINES[page.id]!}>
    <Game key={`${page.id}${page.round}`} focus={page.focus} onHome={menu} onCity={city} onSwitch={line} onRestart={() => { const { [page.id]: _, ...lines } = cityNow().lines; keep({ lines }); forget(page.id); line(page.id); }} />
  </LineContext>;
  if (page.at === 'joint') { const e = JOINTS_EVENTS.find((x) => x.id === page.id)!; return <Joined key={e.id} event={e} onLeave={city} />; }
  return <div className="shell" style={theme.vars as React.CSSProperties}>{page.at === 'menu' ? <Menu onLine={line} onCity={city} /> : <City onLine={line} onHome={menu} onJoint={(id) => setPage({ at: 'joint', id })} />}</div>;
}

/** 城市事件：成績存進整座城市，獎勵只寫比上次多出來的部分 */
function Joined({ event: e, onLeave }: { event: (typeof JOINTS_EVENTS)[number]; onLeave: () => void }) {
  const [got, setGot] = useState(cityNow().joint[e.id]?.grade ?? 0), [more, setMore] = useState(0);
  return <JointGame event={e} got={got} onLeave={onLeave} reward={more > 0 && <span>兩條線各 <Money v={more} plus /></span>}
    onDone={(grade, used) => { setMore(Math.max(0, STAR_PAY[grade] - STAR_PAY[got])); setGot(Math.max(got, grade)); keepJoint(e.id, grade, used); }} />;
}
