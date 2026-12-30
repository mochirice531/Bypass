import type { ReactNode } from 'react';

export interface BoardItem { icon: ReactNode; name: string; en: string; act: () => void; disabled?: boolean; pressed?: boolean }
export interface BoardGroup { name: string; en: string; items: BoardItem[]; /** 橫跨兩欄 */ wide?: boolean }
const P = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 24 24" aria-hidden="true">{children}</svg>;
export const PICT = {
  undo: <P><path d="M9 6L4.5 10.5L9 15M5 10.5h9a5 5 0 0 1 0 10h-3" /></P>,
  save: <P><path d="M12 4v10M8 10.5L12 14.5L16 10.5M5 19h14" /></P>,
  open: <P><path d="M12 15V5M8 8.5L12 4.5L16 8.5M5 19h14" /></P>,
  restart: <P><path d="M19 12a7 7 0 1 1-2.2-5.1M17.5 3v4.5H13" /></P>,
  tools: <P><path d="M4 7h16M4 17h16M8 7l8 10M16 7L8 17" /></P>,
  home: <P><path d="M4 11.500L12 4.500l8 7M6.500 10v9.500h11V10" /></P>,
  city: <P><path d="M3 6l6-2.500l6 2.500l6-2.500v14.500l-6 2.500l-6-2.500l-6 2.500zM9 3.500v14.500M15 6v14.500" /></P>,
  goal: <P><path d="M6 21V4M6 5h12l-3 4l3 4H6" /></P>,
  poster: <P><path d="M4 4h16v16H4zM4 8.500h16M7.500 13h9M7.500 16.500h9M10 11.500v6.500" /></P>,
  folk: <P><circle cx="8.5" cy="7.5" r="3" /><circle cx="16.5" cy="8.5" r="2.4" /><path d="M3 19c0-4 2.400-6 5.500-6s5.500 2 5.500 6M16 13.500c3 0 5 1.700 5 5.500" /></P>,
  hint: <P><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8M12 16.6v.2" /></P>,
  sound: <P><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /></P>,
  calm: <P><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" /><circle cx="12" cy="12" r="3" /></P>,
  bell: <P><path d="M5 20V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14M12 4v16M9 12v2M15 12v2" /></P>,
  flow: <P><path d="M4 19h16M6.500 19v-5M12 19V5M17.500 19v-9" /></P>,
  mute: <P><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5" /></P>,
};

/** 仿車站出口資訊告示牌的選單 */
export function Board({ groups, note, onClose }: { groups: BoardGroup[]; note?: string; onClose: () => void }) {
  return <>
    <div className="board-top">
      <button aria-label="關閉選單" title="關閉選單" onClick={onClose}><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M36 20H6M19 6L5 20l14 14" /></svg><span className="board-back">回到遊戲<small>Back to Game</small></span></button>
      <h2>選單<small>Menu</small></h2>
    </div>
    <div className="board-body">
      {groups.map((g, k) => (
        <section key={g.name} className={g.wide ? 'wide' : ''}>
          <h3><b>{k + 1}</b><span>{g.name}<small>{g.en}</small></span></h3>
          {g.items.map((x) => <button key={x.en} disabled={x.disabled} aria-pressed={x.pressed} onClick={x.act}><i>{x.icon}</i><span>{x.name}<small>{x.en}</small></span></button>)}
        </section>
      ))}
    </div>
    {note && <p className="board-foot">{note}</p>}
  </>;
}
