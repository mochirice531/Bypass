import type { ReactNode } from 'react';
import { nextTrains } from '../core/live.ts';
import type { Dir, Line } from '../core/types.ts';
import type { Link } from '../data/links.ts';
import { useLine, useTheme } from './line.ts';
import { live, useTime } from './clock.ts';
import { paint } from './text.ts';

export const Chip = ({ l }: { l: Link }) => <i className={l.ring ? 'chip ring' : 'chip'} style={l.ring ? { color: l.color } : { background: l.color, color: l.ink }}>{l.code}</i>;

/** 仿月台站名牌：這一站、前後站與行駛方向，下面是列車資訊顯示器。箭頭與畫面上列車前進的方向相同 */
export function StationCard({ line, i, dir, children }: { line: Line; i: number; dir: Dir; children: ReactNode }) {
  const { links: all, facts, kana } = useLine(), { sign, unnumbered: bare } = useTheme(), dark = ['hankyu', 'keikyu'].includes(sign), lang = dark ? 'ja' : undefined, s = line.stations[i], links = all[s.name] ?? [], side = (k: number, left: boolean) => {
    const t = line.stations[k], ahead = left === dir < 0;
    return <div className={ahead ? 'ahead' : ''}>{t ? <><small>{ahead ? '下一站' : '上一站'}</small><b lang={lang}>{t.name}</b><small>{dark || bare ? t.en : `${line.code}${t.code}`}</small></> : <small>{ahead ? '終點站' : '起點站'}</small>}</div>;
  };
  return <div className="plate">
    {dark ? <div className="plate-name"><h2 lang="ja"><small>{kana?.[s.name]}</small>{s.name}<small>{s.en}</small></h2><span className="plate-code">{line.code}<br />{s.code}</span></div>
    : <div className="plate-name">{!bare && <span className="plate-code">{line.code}<br />{s.code}</span>}<h2>{s.name}<small>{s.en}</small></h2></div>}
    <div className="plate-way">{side(i - 1, true)}<svg viewBox="0 0 60 16" className={dir > 0 ? 'right' : ''} aria-hidden="true"><path d="M58 8H4M11 1L4 8l7 7" /></svg>{side(i + 1, false)}</div>
    <Arrivals {...{ line, i, dir }} />
    {links.length > 0 && <div className="plate-links">{links.map((l) => <span key={l.name}><Chip l={l} />{l.name}</span>)}</div>}
    {children}
    {facts[s.name] && <p className="fact">{facts[s.name]}<small>整理自維基百科</small></p>}
  </div>;
}

/** 接下來兩班車；時刻以畫面上的時間計算 */
function Arrivals({ line, i, dir }: { line: Line; i: number; dir: Dir }) {
  const now = useTime(), l = live.flow ? nextTrains(live.flow, dir, i, now) : [];
  return <div className="led" aria-label="接下來的班車">
    {l.length ? l.map(({ ride, to, wait }, k) => <div key={k}><i style={{ background: paint(ride.service) }} /><span>往{line.stations[to].name}<small>{ride.service.name}</small></span><b>{wait < 30 ? '進站' : `${Math.ceil(wait / 60)} 分`}</b></div>) : <div><span>{live.flow ? '這個方向的終點站' : '目前沒有列車行駛'}</span></div>}
  </div>;
}
