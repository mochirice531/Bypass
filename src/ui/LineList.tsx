import type { LineId } from '../data/line.ts';
import { LINES, UNLOCK } from '../data/lines/index.ts';
import { FUND, money } from '../core/trust.ts';
import { built, lacks, stateOf } from './city.ts';
import { cityNow, fundOf } from './save.ts';
import { unitOf } from '../core/cars.ts';
import { LINE_INFO } from './NetMap.tsx';
import { TrainMark } from './icons.tsx';

/** 路線標。形狀跟著各系統：臺北是線色方塊，阪急是線色圓圈 */
export const Badge = ({ id }: { id: LineId }) => { const l = LINE_INFO[id]; return <i className={l.ring ? 'code ring' : 'code'} style={l.ring ? { color: l.color } : { background: l.color, color: l.ink }}>{l.plain ? <TrainMark /> : l.code}</i>; };

/** 左上角打開的路線清單：每條線做到哪裡、現在多擠 */
export function LineList({ now, onPick, onCity }: { now: LineId; onPick: (id: LineId) => void; onCity: () => void }) {
  const city = cityNow();
  return <div className="lines">
    <h2>換一條路線</h2>
    {built().map((id) => {
      const def = LINES[id]!, p = city.lines[id], lack = lacks(id), all = def.course.goals.length;
      return <button key={id} disabled={lack > 0} aria-current={id === now} onClick={() => onPick(id)}>
        <Badge id={id} /><b>{def.line.name}{id === now && <em>目前</em>}</b>
        {lack > 0 ? <small>其他路線的{FUND.name}再多 {money(lack)}就開放（共 {money(UNLOCK[id]!)}）</small>
          : <small>{p ? <>目標 {p.best} / {all}{!def.line.ring && `　額度 ${money(fundOf(def))}`}{p.sum && <>　預備車 {p.sum.reserve} {unitOf(def.line)}</>}</> : `還沒開始，${def.line.stations.length - (def.line.ring ? 1 : 0)} 站`}</small>}
        <strong className={p?.sum && !p.sum.ok ? 'warn' : ''}>{stateOf(def, p?.sum).value}</strong>
      </button>;
    })}
    <button className="txt" onClick={onCity}>看整張路網</button>
  </div>;
}
