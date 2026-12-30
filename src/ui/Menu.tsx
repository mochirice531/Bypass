import { version } from '../../package.json';
import { useState } from 'react';
import type { LineId } from '../data/line.ts';
import { LINES } from '../data/lines/index.ts';
import { SYSTEM_IDS, SYSTEMS } from '../data/systems.ts';
import { Backdrop } from './Backdrop.tsx';
import { Credits } from './Credits.tsx';
import { ArrowIcon } from './icons.tsx';
import { Badge } from './LineList.tsx';
import { AIRY, readPref, savePref, SKIP } from './prefs.ts';
import { BOX_AT, boxOpen } from './box.ts';
import { adopt, download, lastPlayed, learned, mayAdopt, pickFile, saveOf, skipped } from './save.ts';
import { isMuted, play, setMuted } from './sound.ts';

/** 主選單：不屬於任何鐵路系統。第一次玩先給「新手教學」，完成一件疏運或跳過之後才有「開始遊戲」與「繼續上次」 */
export function Menu({ onLine, onStart, onBox, onShop, onTasks, onFile, bad }: { onTasks: () => void; /** 打開朋友傳來的題目或路線 */ onFile: () => void; /** 檔案或連結打不開的原因 */ bad: string; onBox: () => void; /** 路線工坊 */ onShop: () => void; /** 選擇鐵路系統 */ onStart: () => void; onLine: (id: LineId) => void }) {
  const last = lastPlayed(), def = last && LINES[last.id]!, played = SYSTEM_IDS.filter((id) => Object.keys(saveOf(id).lines).length);
  const [open, setOpen] = useState(false), [quiet, setQuiet] = useState(isMuted()), [airy, setAiry] = useState(() => readPref(AIRY, true)), [note, setNote] = useState(''), [credits, setCredits] = useState(false);
  const first = SYSTEMS[SYSTEM_IDS[0]].first, free = boxOpen(), lesson = learned() ? null : first, begun = lesson && last?.id === lesson ? last : null;
  return <div className="home">
    <Backdrop className="home-map" />
    <div className="home-panel">
      <h1>bypass<small>排一份讓大家都上得了車的班表</small></h1>
      <nav aria-label="主選單">
        {lesson ? <button className="go" onClick={() => onLine(lesson)}><span>新手教學<small>{begun ? '接著上次的地方' : '幾分鐘學會看混雜率、改班表與疏運'}</small></span><ArrowIcon /></button> : <>
          <button className="go" onClick={onStart}><span>開始遊戲<small>選擇鐵路系統</small></span><ArrowIcon /></button>
          {last && def && <button onClick={() => onLine(last.id)}>繼續上次<small>{def.line.name}，目標 {last.best} / {def.course.goals.length}</small><Badge id={last.id} /></button>}
          {skipped() && <button onClick={() => { savePref(SKIP, false); onLine(first); }}>新手教學<small className="help">幾分鐘學會看混雜率、改班表與疏運</small></button>}
          <button onClick={onTasks}>挑戰<small className="help">解別人出的題，也能自己出題</small></button>
          <button disabled={!free} onClick={onBox}>沙盒<small className={free ? 'help' : undefined}>{free ? '不限額度，人數與車輛自己調' : `任何一條線達成 ${BOX_AT} 級後開放`}</small></button>
          <button disabled={!free} onClick={() => onShop()}>路線工坊<small className={free ? 'help' : undefined}>{free ? '改一條自己的路線，傳給朋友玩' : `任何一條線達成 ${BOX_AT} 級後開放`}</small></button>
          <button aria-expanded={open} onClick={() => setOpen(!open)}>設定<small className="help">音效、畫面與進度</small></button>
        </>}
        {lesson && <button onClick={() => { savePref(SKIP, true); onStart(); }}>跳過教學，直接選線<small>之後還能回來學</small></button>}
        {lesson && <button onClick={onFile}>打開朋友的檔案<small className="help">題目或路線，不必先玩教學</small></button>}
      </nav>
      {bad && <p className="home-bad" role="alert">{bad}</p>}
      {open && <div className="home-set">
        <button aria-pressed={!quiet} onClick={() => { setMuted(!quiet); setQuiet(!quiet); if (quiet) play('tap'); }}>音效<b>{quiet ? '關' : '開'}</b></button>
        <button aria-pressed={airy} onClick={() => { setAiry(!airy); savePref(AIRY, !airy); }}>沉浸畫面<b>{airy ? '開' : '關'}</b></button>
        <button onClick={() => pickFile((s) => { if (!s) { setNote('這個檔案不是這個遊戲的進度，或內容已經損壞。目前的進度沒有改變。'); return; } if (mayAdopt(s)) { adopt(s); location.reload(); } })}>匯入進度</button>
        {played.length ? played.map((id) => <button key={id} onClick={() => download(saveOf(id))}>匯出{SYSTEMS[id].short}進度</button>) : <button disabled>匯出進度</button>}
        {note && <p role="status">{note}</p>}
      </div>}
      <p className="home-foot"><span>開發中的版本，不是任何鐵路公司的官方作品。<b>版本 {version}</b></span>{lesson && <button className="txt quiet" aria-expanded={open} onClick={() => setOpen(!open)}>設定</button>}<button className="txt quiet" onClick={() => setCredits(true)}>資料來源與授權</button></p>
      {credits && <Credits onClose={() => setCredits(false)} />}
    </div>
  </div>;
}
