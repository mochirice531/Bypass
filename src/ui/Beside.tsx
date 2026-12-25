import type { LineId } from '../data/line.ts';
import { LINES } from '../data/lines/index.ts';
import { Badge } from './LineList.tsx';

/** 平行排列時，上方或下方相鄰的路線：只寫箭頭、編號與名稱，按下去換到那條線 */
export function Beside({ id, below, onLine }: { id: LineId; below?: boolean; onLine: (id: LineId) => void }) {
  const { name } = LINES[id]!.line;
  return <button className="beside" aria-label={`換到${name}`} title={`換到${name}（按鍵盤 ${below ? '↓' : '↑'} 也可以）`} onClick={() => onLine(id)}>
    <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true"><path d={below ? 'M8 2V13M3 8.5L8 13.5L13 8.5' : 'M8 14V3M3 7.5L8 2.5L13 7.5'} fill="none" stroke="currentColor" strokeWidth={2.2} /></svg>
    <Badge id={id} />{name}
  </button>;
}
