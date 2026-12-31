import { TRAIN } from './icons.tsx';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { JOINTS, NETWORK, SIZE, TAG, jointAt, labelAt, linkPath, nameOver, parentOf, sectionPath, systemOf, tagsOf, type LineId } from '../data/network.ts';
import { JUNCTIONS } from '../data/junctions.ts';
import { SYSTEMS } from '../data/systems.ts';
import { LINES } from '../data/lines/index.ts';
import { above, pathOf } from '../core/route.ts';
import { geoOf, pointOf, rangeOf, trace } from './geo.ts';
import './netmap.css';

export const LINE_INFO: Record<LineId, { code: string; name: string; color: string; ink: string; /** 現實中沒有路線代號：路線標畫列車，不寫 code */ plain?: true; /** 圓形的路線標：白底，圈與字用線色。每條線代號相同，所以附上短名 */ ring?: string }> = {
  R: { code: 'R', name: '淡水信義線', color: '#E3002C', ink: '#FFFFFF' },
  BL: { code: 'BL', name: '板南線', color: '#0070BD', ink: '#FFFFFF' },
  G: { code: 'G', name: '松山新店線', color: '#008659', ink: '#FFFFFF' },
  O: { code: 'O', name: '中和新蘆線', color: '#F8B61C', ink: '#111111' },
  BR: { code: 'BR', name: '文湖線', color: '#C48C31', ink: '#FFFFFF' },
  Y: { code: 'Y', name: '環狀線', color: '#FFDB00', ink: '#111111' },
  // 臺北市的公共藝術文件寫 Pantone 359 C，這是換算後的近似值
  LG: { code: 'LG', name: '萬大線', color: '#A1D884', ink: '#111111' },
  // 阪急各線的車站編號都以 HK 開頭，路線標是圓圈，用線色分辨。線色沒有官方數值，是近似值
  KB: { code: 'HK', name: '神戸線', color: '#0068B7', ink: '#FFFFFF', ring: '神戸' },
  TZ: { code: 'HK', name: '宝塚線', color: '#C74A10', ink: '#FFFFFF', ring: '宝塚' },
  KT: { code: 'HK', name: '京都線', color: '#00794F', ink: '#FFFFFF', ring: '京都' },
  KY: { code: 'HK', name: '甲陽線', color: '#0068B7', ink: '#FFFFFF', ring: '甲陽' },
  // 識別色是紫色，沒有找到官方數值，是近似值
  A: { code: 'A', name: '機場捷運', color: '#7B3F98', ink: '#FFFFFF' },
  // 京急的站號不分路線都是淺藍圈，圈的顏色是近似值，為了看得清楚調深一點
  KK: { code: 'KK', name: '京急本線', color: '#1C7FB6', ink: '#FFFFFF', ring: '本線' },
  // 大師線的標誌現實中也是淺藍圈，這個顏色是遊戲用來分辨的
  KS: { code: 'KK', name: '京急南段', color: '#0E8F8A', ink: '#FFFFFF', ring: '南段' },
  DS: { code: 'KK', name: '京急大師線', color: '#C2185B', ink: '#FFFFFF', ring: '大師' },
  // 現實中四條線各有顏色，這是代表整條幹線的顏色
  ML: { code: 'ML', name: '大都會線', color: '#9B0056', ink: '#FFFFFF', plain: true },
  // 線色沒有找到官方數值，是近似值
  JO: { code: 'O', name: '大阪環狀線', color: '#D93A25', ink: '#FFFFFF' },
  TB: { code: 'TB', name: '跨灣線', color: '#0E7FB8', ink: '#FFFFFF', plain: true },
};

const GREY = '#C2BEB7';
/** 混入白色；k 是原色的比例 */
const tint = (c: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * k + 255 * (1 - k)).toString(16).padStart(2, '0')).join('');

/** 折線轉成路徑，轉折處用小圓角；sharp 裡的點不修圓，列車才會停在車站上 */
export function smooth(points: [number, number][], r = 14, sharp: (p: [number, number]) => boolean = () => false): string {
  const line = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - b[1]) === (b[1] - a[1]) * (c[0] - b[0]);
  const p = points.filter((q, i) => !i || String(q) !== String(points[i - 1])).filter((q, i, l) => !i || i === l.length - 1 || !line(l[i - 1], q, l[i + 1]));
  let d = `M${p[0]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const c = p[i], to = (q: [number, number], k: number) => { const n = Math.hypot(q[0] - c[0], q[1] - c[1]); return [0, 1].map((m) => +(c[m] + (q[m] - c[m]) * k / n).toFixed(2)); };
    const k = Math.min(r, Math.hypot(p[i - 1][0] - c[0], p[i - 1][1] - c[1]) / 2, Math.hypot(p[i + 1][0] - c[0], p[i + 1][1] - c[1]) / 2);
    d += sharp(c) ? `L${c}` : `L${to(p[i - 1], k)}Q${c} ${to(p[i + 1], k)}`;
  }
  return d + `L${p[p.length - 1]}`;
}

/** 整條路線的路徑，支線另起一段 */
export function linePath(id: LineId): string {
  const l = NETWORK[id], runs: [number, number][][] = [];
  for (let k = 0; k < l.stations.length - 1; k++) {
    const s = sectionPath(l, k);
    if (!k || parentOf(l, k + 1) !== k) runs.push(s); else runs[runs.length - 1].push(...s);
  }
  return runs.map((r) => smooth(r, 14, ([x, y]) => l.stations.some((s) => s.x === x && s.y === y))).join('');
}

interface Pack { lines: { color: string; d: (apart: number) => string }[]; /** 第 i 站在經過它的幾條線中間 */ dot: (i: number, apart: number) => { x: number; y: number } }
const packs = new Map<LineId, Pack>();
/** 【並排的線】隔多遠、各多粗，小地圖再放大幾倍。路網圖的單位 */
export const PACK = { apart: 4.6, wide: 4.5, small: 2 };
/** 共用軌道的線：各畫一條，並排隔 apart */
export function packOf(id: LineId): Pack | null {
  const old = packs.get(id), def = LINES[id], routes = def?.routes ?? [];
  if (old || !routes.length) return old ?? null;
  const g = geoOf(NETWORK[id], def!.line.stations.length), side = (j: number) => j - (routes.length - 1) / 2, lines = routes.map((r, j) => ({ color: r.color, d: (apart: number) => rangeOf(g, 0, r.end, pathOf(def!.line, 0, r.end).slice(1).map((i) => g.secs[i - 1])).map((v) => trace(g.runs[v.run], [[v.a, side(j) * apart], [v.z, side(j) * apart]])).join('') }));
  const pack: Pack = { lines, dot: (i, apart) => { const on = routes.flatMap((r, j) => (above(def!.line, i, r.end) ? [side(j)] : [])), { run, s } = g.at[i]; return pointOf(g.runs[run], s, ((on[0] + on.at(-1)!) / 2) * apart); } };
  packs.set(id, pack);
  return pack;
}

type Mode = 'on' | 'dim' | 'locked' | 'pale';

export interface NetMapProps {
  /** 可以玩的路線，用路線顏色 */
  lines: LineId[];
  /** 還沒解鎖：灰色細線，仍然可以點 */
  locked?: LineId[];
  /** 還沒做好：很淡的顏色，不能點 */
  pale?: LineId[];
  /** 目前的路線畫粗，其他變細變淡 */
  current?: LineId;
  /** 正在看的路線；還沒開放的也標得出來 */
  chosen?: LineId;
  /** 站名的字級（路網圖的單位）。圖縮得很小時放大，實際才不會小於 12px */
  textSize?: number;
  labels?: 'all' | 'main' | 'none';
  onPick?: (id: LineId, el: Element) => void;
  /** 畫在路線代號牌的右上角，原點就是那個角 */
  badge?: (id: LineId) => ReactNode;
  /** 同一組座標的其他圖層，畫在路線與站名上面 */
  children?: ReactNode;
  /** 剛開放的路線，由灰線畫成彩色一次 */
  opened?: LineId[];
  /** 已經蓋好的跨線橫渡線 */
  links?: string[];
  /** 行駛中的列車：畫在站名底下，才不會蓋住字 */
  trains?: ReactNode;
  className?: string;
  /** 路線代號牌的倍率，預設 1。小地圖用 2.3 左右，字才夠大；1.4 以上時每條線只放一塊 */
  tagScale?: number;
}

export function NetMap({ lines, locked = [], pale = [], current, chosen, textSize, labels = 'all', links, onPick, badge, children, trains, opened, className, tagScale = 1 }: NetMapProps) {
  const system = systemOf(current ?? [...lines, ...locked, ...pale][0] ?? 'R'), size = SIZE[system], bold = tagScale < 1.4 ? 1 : PACK.small;
  const tags = (id: LineId) => { const t = tagsOf(id, 20 + 12 * tagScale), one = t[id === 'R' ? 1 : 0]; return { one, all: tagScale < 1.4 ? t : [one] }; };
  const mode = (id: LineId): Mode | null => lines.includes(id) ? (current && id !== current ? 'dim' : 'on') : locked.includes(id) ? 'locked' : pale.includes(id) ? 'pale' : null;
  const drawn = SYSTEMS[system].draw.filter(mode).sort((a, b) => rank(a) - rank(b));
  function rank(id: LineId) { return id === current ? 3 : { on: 2, dim: 2, locked: 1, pale: 0 }[mode(id)!]; }
  const width = (id: LineId) => id === current ? 12 : { on: 8, dim: 5, locked: id === chosen ? 7 : 3.5, pale: 6 }[mode(id)!];
  const color = (id: LineId) => { const c = LINE_INFO[id].color, m = mode(id); return m === 'locked' ? (id === chosen ? '#7A756C' : GREY) : m === 'pale' ? tint(c, .22) : m === 'dim' ? tint(c, .6) : c; };

  const joints = JOINTS.flatMap((j) => {
    const ids = j.ids.filter(([id]) => mode(id) && mode(id) !== 'pale');
    if (ids.length < 2) return [];
    const at = ids.map(([id, i]) => NETWORK[id].stations[i]), xs = at.map((s) => s.x), ys = at.map((s) => s.y);
    const own = ids.some(([id]) => id === current), w = !current || own ? 11 : 7;
    return [{ d: `M${Math.min(...xs)},${Math.min(...ys)}L${Math.max(...xs) + .01},${Math.max(...ys)}`, w, dim: !!current && !own, key: ids.join() }];
  });

  // 同一處、同名的車站只寫一次站名；目前的路線優先
  const texts = labels === 'none' ? [] : [...drawn].reverse().flatMap((id, _, order) => NETWORK[id].names.flatMap((name, i) => {
    if (mode(id) === 'pale') return [];
    const j = jointAt(id, i), others = j?.ids.filter(([o, k]) => o !== id && mode(o) && mode(o) !== 'pale') ?? [];
    if (others.some(([o, k]) => NETWORK[o].names[k] === name && order.indexOf(o) < order.indexOf(id))) return [];
    const main = others.length > 0, end = i === 0 || tagsOf(id).some((t) => t.i === i);
    if (labels === 'main' && !main && !end) return [];
    const dim = mode(id) !== 'on' && !others.some(([o]) => mode(o) === 'on'), p = labelAt(id, i);
    return [<text key={id + i} className={`net-label${main ? ' main' : ''}${dim ? ' dim' : ''}`} x={p.x} y={p.y} textAnchor={p.anchor}>{name}</text>];
  }));

  return (
    <svg className={`net${className ? ` ${className}` : ''}`} viewBox={`0 0 ${size.w} ${size.h}`} role={onPick ? 'group' : 'img'} aria-label="路網圖" style={textSize ? { '--label': `${textSize}px` } as CSSProperties : undefined}>
      {drawn.map((id) => {
        const m = mode(id)!, info = LINE_INFO[id], d = linePath(id), pack = m === 'on' ? packOf(id) : null, pick = m !== 'pale' ? onPick : undefined, w = width(id);
        const key = (e: KeyboardEvent<SVGGElement>) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick?.(id, e.currentTarget); } };
        return (
          <g key={id} className={`net-line ${m}${opened?.includes(id) ? ' opened' : ''}`} data-line={id} style={{ '--w': `${w}px`, '--hit': `${Math.max(24, 20 * tagScale)}px` } as CSSProperties}
            {...pick && { role: 'button', tabIndex: 0, 'aria-label': info.name + (m === 'locked' ? '，尚未開放' : ''), 'aria-current': id === current || undefined, onClick: (e) => pick(id, e.currentTarget), onKeyDown: key }}>
            <path className="net-focus" d={d} /><path className="net-focus gap" d={d} />
            {pack ? pack.lines.map((r) => <path key={r.color} className="net-rail" d={r.d(PACK.apart * bold)} stroke={r.color} style={{ '--w': `${PACK.wide * bold}px` } as CSSProperties} />)
              : <path className="net-rail" d={d} stroke={color(id)} pathLength={opened?.includes(id) ? 1 : undefined} />}
            {m === 'locked' ? labels === 'all' && NETWORK[id].stations.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r="3.6" fill={GREY} />)
              : m !== 'pale' && NETWORK[id].stations.map((s0, i) => { const s = pack ? pack.dot(i, PACK.apart * bold) : s0; return <circle key={i} className="net-dot" cx={s.x} cy={s.y} r={pack ? 1.7 : w * .3} />; })}
            {pick && <path className="net-hit" d={d} />}
            {tags(id).all.map((t) => { const own = m === 'on' ? LINES[id]?.routes?.find((r) => r.end === t.i) : undefined; return (
              <g key={t.i} className={`net-tag ${m}`} transform={`translate(${t.x} ${t.y}) scale(${tagScale})`}>
                {info.ring ? <><circle className="net-ring" r={TAG / 2 - 1.75} stroke={m === 'dim' ? info.color : color(id)} />
                  <text className="hk" y="3.8" fill={m === 'pale' ? '#6B675F' : m === 'locked' ? '#333' : info.color}>{info.code}</text>
                  <text className="net-short" lang="ja" y={nameOver(id, t) ? -TAG / 2 - 4 : TAG / 2 + 12} fill={m === 'pale' ? '#6B675F' : '#111'}>{LINES[id]?.routes?.find((r) => r.end === t.i)?.name.replace('京急', '') ?? info.ring}</text></>
                  : own ? <><rect x={-TAG / 2} y={-TAG / 2} width={TAG} height={TAG} rx="4" fill={own.color} /><text y="5" fill={own.ink}>{own.code}</text></>
                  : <><rect x={-TAG / 2} y={-TAG / 2} width={TAG} height={TAG} rx="4" fill={m === 'dim' ? info.color : color(id)} />
                    {info.plain ? <path d={TRAIN} fillRule="evenodd" transform="scale(.75) translate(-12 -12)" fill={m === 'pale' ? '#8A867E' : m === 'locked' ? '#333' : info.ink} /> : <text y="5" fill={m === 'pale' ? '#8A867E' : m === 'locked' ? '#333' : info.ink}>{info.code}</text>}</>}
              </g>
            ); })}
          </g>
        );
      })}
      <g className="net-top net-joint">
        {joints.map((j) => <g key={j.key}><path d={j.d} stroke={j.dim ? '#8A867E' : '#333'} strokeWidth={j.w + 3.5} /><path d={j.d} stroke="#fff" strokeWidth={j.w} /></g>)}
      </g>
      {links && JUNCTIONS.filter((j) => links.includes(j.id) && j.lines.every(mode)).map((j) => { const d = linkPath([j.lines[0], j.at[0]], [j.lines[1], j.at[1]]); return <g key={j.id} className="net-top net-link"><title>{`${j.name}的跨線橫渡線`}</title><path d={d} style={{ strokeWidth: 9 * tagScale }} /><path d={d} stroke={j.service.color} style={{ strokeWidth: 4.5 * tagScale }} /></g>; })}
      {trains}
      <g className="net-top" aria-hidden={onPick ? true : undefined}>{texts}</g>
      {badge && drawn.map((id) => { const t = tags(id).one, h = TAG / 2 * tagScale; return <g key={id} className="net-top" transform={`translate(${t.x + h} ${t.y - h})`}>{badge(id)}</g>; })}
      {children}
    </svg>
  );
}
