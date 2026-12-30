import type { LineDef, LineId, Route } from '../data/line.ts';
import type { Plan, Result } from '../core/types.ts';
import { onRoute } from '../core/route.ts';
import { LINES, UNLOCK } from '../data/lines/index.ts';
import { FUND, money } from '../core/trust.ts';
import { built, goalsOf, lacks, stateOf } from './city.ts';
import { cityNow, defOf, fundOf, type Summary } from './save.ts';
import { unitName } from '../core/cars.ts';
import { LINE_INFO } from './NetMap.tsx';
import { TrainMark } from './icons.tsx';

/** 路線標。形狀跟著各系統：臺北是線色方塊，阪急是線色圓圈 */
export const Badge = ({ id }: { id: LineId }) => { const l = LINE_INFO[id]; return <i className={l.ring ? 'code ring' : 'code'} style={l.ring ? { color: l.color } : { background: l.color, color: l.ink }}>{l.plain ? <TrainMark /> : l.code}</i>; };

/** 共用軌道的線：正在看哪一條，以及現在的班表 */
export interface Looking { focus: number | null; onFocus: (end: number | null) => void; plan: Plan; result?: Result; /** 環狀線的幾條線不寫在路線的資料裡，另外給 */ routes?: Route[] }
/** 開往 end 的車：一小時幾班、最擠多少。只在共用路段來回的車，每條線都算 */
export function loadOf({ line }: { line: Parameters<typeof onRoute>[0] }, end: number, plan: Plan, result?: Result) {
  const on = plan.services.map((s) => onRoute(line, s, end)), n = plan.services.reduce((a, s, k) => a + (on[k] ? s.departs[0].length : 0), 0);
  const peak = result && Math.max(0, ...[result.up, result.down].flatMap((a) => a.crowd.flatMap((row, k) => (on[k] ? row.map((v) => v ?? 0) : []))));
  return { n, peak: n && peak ? Math.round(peak) : null };
}
/** 共用軌道的線各一列。選了只是照亮，班表還是同一份 */
export function Routes({ def, look, own }: { def: LineDef; look: Looking; /** 主線的進度；沙盒沒有 */ own?: { best: number; sum?: Summary } | null }) {
  const { focus, onFocus, plan, result, routes = def.routes! } = look, last = def.line.ring?.[1];
  return <>
    <h2>看哪一條線</h2>
    <p className="mute">{last ? '這幾條線都走在環上' : '這幾條線走同一段軌道'}，排在同一份班表裡。選一條只是照亮它的車，其他車照樣在跑。</p>
    <button aria-pressed={focus === null} onClick={() => onFocus(null)}>
      <Badge id={def.id} /><b>全部一起看</b>{own && <><small>目標 {own.best} / {def.course.goals.length}{!last && !def.level.fixed && `　額度 ${money(fundOf(def))}`}</small><strong className={own.sum && !own.sum.ok ? 'warn' : ''}>{stateOf(def, own.sum).value}</strong></>}
    </button>
    {routes.map((r) => { const { n, peak } = loadOf(def, r.end, plan, result); return <button key={r.end} aria-pressed={focus === r.end} onClick={() => onFocus(focus === r.end ? null : r.end)}>
      <i className="code" style={{ background: r.color, color: r.ink }}>{r.code}</i><b>{r.name}</b><small>{r.end === last ? '一直繞' : `往 ${def.line.stations[r.end].name}`}　每小時 {n} 班</small><strong>{peak === null ? '' : `${peak}%`}</strong>
    </button>; })}
  </>;
}

/** 左上角打開的路線清單：每條線做到哪裡、現在多擠 */
export function LineList({ now, onPick, onCity, look }: { now: LineId; onPick: (id: LineId) => void; onCity: () => void; /** 目前的線和別的線共用軌道時才有 */ look?: Looking }) {
  const city = cityNow(), list = built().filter((id) => !look || id !== now);
  return <div className="lines">
    {look && <Routes def={defOf(now)} look={look} own={city.lines[now] ?? { best: 0 }} />}
    {list.length > 0 && <h2>換一條路線</h2>}
    {list.map((id) => {
      const def = defOf(id), p = city.lines[id], lack = lacks(id), all = def.course.goals.length;
      return <button key={id} disabled={lack > 0} aria-current={id === now} onClick={() => onPick(id)}>
        <Badge id={id} /><b>{def.line.name}{id === now && <em>目前</em>}</b>
        {lack > 0 ? <small>其他路線的{FUND.name}再多 {money(lack)}就開放（共 {money(UNLOCK[id]!)}）</small>
          : <small>{p ? <>目標 {p.best} / {all}{!def.line.ring && !def.level.fixed && `　額度 ${money(fundOf(def))}`}{p.sum && <>　預備車 {p.sum.reserve} {unitName(def.line)}</>}</> : `還沒開始，${def.line.stations.length - (def.line.ring ? 1 : 0)} 站`}</small>}
        <strong className={p?.sum && !p.sum.ok ? 'warn' : ''}>{stateOf(def, p?.sum).value}</strong>
      </button>;
    })}
    <button className="txt" onClick={onCity}>看整張路網</button>
  </div>;
}

/** 城市事件與同時發車：每條線的目標做到幾級 */
export const LineGoals = ({ lines }: { lines: readonly LineId[] }) => <>{lines.map((id) => { const g = goalsOf(id); return <div key={id}><dt>{LINES[id]!.line.name}的目標</dt><dd className={g.best < g.all ? 'warn' : ''}>{g.best} / {g.all}</dd></div>; })}</>;
/** 換到那幾條線的按鈕 */
export const SeeLines = ({ lines, onLine }: { lines: readonly LineId[]; onLine: (id: LineId) => void }) => <div className="city-ask">{lines.map((id) => <button key={id} className="txt" onClick={() => onLine(id)}>看{LINES[id]!.line.name}</button>)}</div>;
