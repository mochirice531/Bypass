import { Info } from './Info.tsx';
import { useState } from 'react';
import { unitOf } from '../core/cars.ts';
import { mark, needText, taskLine } from '../core/task.ts';
import { LIMITS } from '../data/file.ts';
import { LINES } from '../data/lines/index.ts';
import type { OwnId } from '../data/network.ts';
import { SHOP } from '../data/own.ts';
import { periodOf } from '../data/periods.ts';
import { openTask, readTaskFile } from '../data/taskFile.ts';
import { BOX_AT, boxOpen } from './box.ts';
import { NextIcon } from './icons.tsx';
import { Badge } from './LineList.tsx';
import { askFile } from './own.ts';
import { Stamp } from './Quest.tsx';
import { addTask, dropTask, exportTask, keepQuest, official, opened, quest, quests, type Quest } from './tasks.ts';
import { tryLine } from './useEvaluation.ts';
import { bringLine } from './Workshop.tsx';

export type Got = { task: string } | { line: OwnId } | { error: string };
/** 收下一題：出題者的解法先重算一次。算太久就不收；過不了的照樣能玩，但是先說 */
export function takeTask(r: ReturnType<typeof openTask>, done: (g: Got) => void) {
  if ('error' in r) { done(r); return; }
  const { task: t } = r, had = !!quest(t.id); if (had && (official(t.id) || quest(t.id)!.mine)) { done({ task: t.id }); return; } addTask(t, false);
  const def = taskLine(LINES[t.line]!, t);
  tryLine(def, t.answer!, SHOP.wait, (e) => { if (!e) { if (!had) dropTask(t.id); done({ error: '這一題算太久或算不出來，沒有打開。' }); return; } keepQuest(t.id, { cold: !mark(def, t, t.answer!, e).passed }); done({ task: t.id }); }, t.period);
}
/** 朋友傳來的檔案：題目或路線都從這裡打開 */
export const openAny = (done: (g: Got) => void) => askFile(LIMITS.bytes, (text) => {
  if (text === null) { done({ error: '檔案太大，最多 1 MB。' }); return; }
  if (/"kind"\s*:\s*"bypass-line"/.test(text.slice(0, 200))) bringLine(text, (r) => done('error' in r ? r : { line: r.id })); else takeTask(readTaskFile(text), done);
});

/** 挑戰：收到的題目、自己出的題目與官方挑戰 */
export function Quests({ onPlay, onBox, onLine, onBack }: { onPlay: (id: string) => void; /** 去沙盒出題 */ onBox: () => void; onLine: (id: OwnId) => void; onBack: () => void }) {
  const [, again] = useState(0), [note, setNote] = useState(''), all = quests(), got = all.filter((q) => !official(q.task.id)), own = all.filter((q) => official(q.task.id));
  const row = (q: Quest) => { const { task: t } = q, def = LINES[t.line]!, open = opened(t), unit = unitOf(def.line); return <li key={t.id} className={open ? '' : 'shut'}>
    <Stamp title={t.title} fleet={q.won?.fleet ?? null} seen={q.seen} unit={unit} />
    <div><span className="who"><Badge id={t.line} /><b>{t.title}</b></span><p>{t.text}</p><small>{def.line.name}{t.draft ? '（玩家自製）' : ''}，{periodOf(t.period).name}：{t.needs.map((n) => needText(n, def, t.period)).join('、')}{!official(t.id) && (q.mine ? '。自己出的' : t.author ? `。${t.author} 出題` : '')}{q.cold && '。遊戲更新過，這一題可能解不開'}</small></div>
    <div className="shop-acts">{open ? <><button className="txt on fwd" onClick={() => onPlay(t.id)}>{q.mine && !t.answer ? '自己先過關' : q.won ? '再玩一次' : '開始'}<NextIcon /></button>{q.mine && t.answer && <button className="txt" onClick={() => exportTask(t)}>匯出題目檔</button>}{!official(t.id) && <button className="txt quiet cut" onClick={() => { if (confirm(`要刪除「${t.title}」嗎？不能復原。`)) { dropTask(t.id); again((v) => v + 1); } }}>刪除</button>}</> : <small>完成{def.line.name}的目標後開放</small>}</div></li>; };
  return <div className="shop"><header className="city-top"><h1>挑戰 <Info>別人排好的難題，用自己的方法解開。不影響主線，也不給額度。</Info></h1><button className="back" onClick={onBack}>返回<small>Back</small></button></header>
    {note && <p className="shop-note bad" role="alert">{note}</p>}
    <div className="quests">
      <div className="shop-acts"><button className="txt" onClick={() => openAny((g) => { if ('error' in g) setNote(g.error); else if ('task' in g) onPlay(g.task); else onLine(g.line); })}>打開朋友的檔案</button><button className="txt" disabled={!boxOpen()} onClick={onBox}>自己出一題</button>{boxOpen() ? <Info label="怎麼出題">在沙盒排好班表，從選單選「做成題目」。</Info> : <small>任何一條線達成 {BOX_AT} 級後，就能自己出題</small>}</div>
      {got.length > 0 && <><h2>收到的與自己出的</h2><ul>{got.map(row)}</ul></>}
      <h2>官方挑戰</h2><ul>{own.map(row)}</ul></div></div>;
}
