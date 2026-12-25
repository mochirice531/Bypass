import { useState } from 'react';
import type { LineId } from '../data/line.ts';
import { LINES, ORDER } from '../data/lines/index.ts';
import { playable } from './city.ts';
import { ArrowIcon } from './icons.tsx';
import { Badge } from './LineList.tsx';
import { NetMap } from './NetMap.tsx';
import { NetTrains } from './NetTrains.tsx';
import { AIRY, readPref, savePref } from './prefs.ts';
import { cityNow, download, keep, pickFile } from './save.ts';
import { isMuted, play, setMuted } from './sound.ts';

/** 主選單。第一次開啟只有兩個選擇；之後「繼續」最大 */
export function Menu({ onLine, onCity }: { onLine: (id: LineId) => void; onCity: () => void }) {
  const city = cityNow(), last = city.last && LINES[city.last] ? LINES[city.last]! : null, p = last && city.lines[last.id];
  const [open, setOpen] = useState(false), [quiet, setQuiet] = useState(isMuted()), [airy, setAiry] = useState(() => readPref(AIRY, true)), [note, setNote] = useState('');
  const lines = playable();
  return <div className="home">
    <NetMap className="home-map" lines={lines} pale={ORDER.filter((id) => !lines.includes(id))} labels="none" tagScale={innerWidth < 900 ? 2.3 : 1} trains={<NetTrains lines={lines} />} />
    <div className="home-panel">
      <h1>bypass<small>排一份讓大家都上得了車的班表</small></h1>
      <nav aria-label="主選單">
        {last && p ? <>
          <button className="go" onClick={() => onLine(last.id)}><span>繼續<small>{last.line.name}，目標 {p.best} / {last.course.goals.length}</small></span><Badge id={last.id} /><ArrowIcon /></button>
          <button onClick={onCity}>選擇路線<small>Lines</small></button>
          {last.id !== 'R' && <button onClick={() => onLine('R')}>新手教學<small>Tutorial</small></button>}
        </> : <>
          <button className="go" onClick={() => onLine('R')}><span>開始<small>從淡水信義線的早尖峰開始</small></span><ArrowIcon /></button>
          <button onClick={onCity}>我玩過了，直接選路線<small>Lines</small></button>
        </>}
        <button aria-expanded={open} onClick={() => setOpen(!open)}>設定<small>Settings</small></button>
      </nav>
      {open && <div className="home-set">
        <button aria-pressed={!quiet} onClick={() => { setMuted(!quiet); setQuiet(!quiet); if (quiet) play('tap'); }}>音效<b>{quiet ? '關' : '開'}</b></button>
        <button aria-pressed={airy} onClick={() => { setAiry(!airy); savePref(AIRY, !airy); }}>沉浸畫面<b>{airy ? '開' : '關'}</b></button>
        <button disabled={!last} onClick={() => download(cityNow())}>匯出進度</button>
        <button onClick={() => pickFile((s) => { if (!s) { setNote('這個檔案不是這個遊戲的進度，或內容已經損壞。目前的進度沒有改變。'); return; } if (!last || confirm('要用檔案裡的進度取代目前全部路線的進度嗎？')) { keep(s); location.reload(); } })}>匯入進度</button>
        {note && <p role="status">{note}</p>}
      </div>}
      <p className="home-foot">開發中的版本。客流取自臺北捷運公開資料，路網圖為自行繪製的示意圖。非臺北捷運官方作品。</p>
    </div>
  </div>;
}
