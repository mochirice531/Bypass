import { sudden, type SurgeEvent } from '../data/events.ts';
import { useEffect, useMemo, useRef } from 'react';
import { most, people, places, tooFar, type Outcome } from '../core/surge.ts';
import { FUND, money, STAR_PAY } from '../core/trust.ts';
import type { UNLOCKS } from '../core/unlock.ts';
import { fmt, num } from './text.ts';
import { setPlaying, usePlaying } from './clock.ts';
import { Coin, NextIcon, Stars } from './icons.tsx';
import { useLine, useTheme } from './line.ts';
import { graceText } from './runText.ts';
import { advice as surgeAdvice, eventClock, near, RunText } from './Surge.tsx';
import type { Surge, SurgeActs } from './useSurge.ts';

/** 額度提高時的提醒：金幣、增加多少與新的總額 */
export const Pay = ({ v, total }: { v: number; total: number }) => <div className="pay" role="note"><Coin /><b>+{money(v)}</b><small>{FUND.name}提高<br />{money(total - v)} → {money(total)}</small></div>;

/** 空白鍵：還沒開始就開始，進行中就暫停或繼續 */
export function useSpace(phase: Surge['phase'] | undefined, onBegin: () => void) {
  const playing = usePlaying();
  useEffect(() => {
    if (!phase || phase === 'done') return;
    const key = (k: KeyboardEvent) => { if (k.key !== ' ' || k.repeat || (k.target as Element).closest?.('button,select,input,[role=button]')) return; k.preventDefault(); if (phase === 'plan') onBegin(); else setPlaying(!playing); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [phase, playing, onBegin]);
}
/** 進行中的按鈕。暫停在右上角，和平常同一個位置。skip：車都派完了，可以直接看結果 */
export function RunButtons({ acts, skip }: { acts: { again: () => void; skip: () => void }; skip: boolean }) {
  return <><button className="txt" onClick={() => acts.again()}>重來</button>{skip && <button className="txt" onClick={acts.skip}>直接看結果</button>}</>;
}
/** 失敗的原因：哪一站、幾點、還有多少人 */
export const failText = (e: SurgeEvent, { kind, t, people, i }: NonNullable<Outcome['fail']>, name: (i: number) => string) => (kind === 'platform' ? `${eventClock(e, t)}，${name(i)}月台擠了 ${near(people)} 人，超過上限太久。` : `到了 ${eventClock(e, e.end)}，${name(i)}還有 ${near(people)} 人。`);

/** 新手教學完成：蓋住整個畫面的一張卡，可以接著玩，或回主選單 */
export function Graduate({ grade, name, onStay, onHome }: { grade: number; name: string; onStay: () => void; onHome: () => void }) {
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => { go.current?.focus(); }, []);
  return <div className="grad" role="dialog" aria-modal="true" aria-labelledby="grad-title">
    <div>
      <Stars n={grade} />
      <h2 id="grad-title">新手教學完成！</h2>
      <p>大家都平安上車離開了。</p>
      <ul><li><b>混雜率</b>100% 是剛好載滿，越低越不擠</li><li><b>切換畫面</b>路線看人潮，運行系統排班，軌道施工</li><li><b>區間車</b>只跑最擠的那一段</li><li><b>快車</b>少停幾站，慢車在待避線讓它先走</li><li><b>預備車</b>人潮湧出時派上場</li></ul>
      <div className="acts"><button className="txt" onClick={onHome}>回主畫面</button><button ref={go} className="txt on fwd" onClick={onStay}>繼續{name}<NextIcon /></button></div>
      <small>這條線的進度會留著，其他路線也能玩了。</small>
    </div>
  </div>;
}

/** halt：臨時班表不能成立的原因；busy：正在計算 */
export function SurgeStatus({ ev, acts, grade, got, total, free, fresh, hopeless, halt, busy, onBegin, onTable, onLeave, onHelp }: { ev: Surge; acts: SurgeActs; grade: number; /** 這件的最佳成績 */ got: number; /** 目前的額度總額 */ total: number; /** 開放全部工具時不計額度 */ free: boolean; fresh: { tools: typeof UNLOCKS; points: number; alarm: string | null; opened: string[] } | null; hopeless: boolean; halt: string | null; busy: boolean; onBegin: () => void; onTable: () => void; onLeave: () => void; onHelp: (() => void) | null }) {
  const { base: b, xs, out: o, phase } = ev, e = b.event, { surges, level: { fixed } } = useLine(), name = (i: number) => b.line.stations[i].name;
  const far = useMemo(() => phase === 'plan' && tooFar(b, ev.parking, xs), [phase, b, ev.parking, xs]);
  useSpace(phase, () => { if (!halt && !busy) onBegin(); });
  if (phase !== 'done') return <div className={`status ${phase === 'plan' && halt ? 'blocked' : ''}`} role="status">{phase === 'plan' && halt ? <span>臨時班表還不能開：{halt}</span> : <RunText ev={ev} far={far} />}
    {phase === 'plan' ? <button className={`txt fwd ${far ? '' : 'pulse'}`} data-hint="begin" disabled={!!halt || busy} onClick={onBegin}>開始<NextIcon /></button> : <RunButtons acts={acts} skip={xs.length === most(b) || !b.reserve} />}</div>;
  const tip = surgeAdvice(b, xs, o, ev.parking);
  return (
    <div className={`status win ${o.fail ? 'fail' : ''}`} role="status">
      <strong>{o.fail ? '沒能載完' : <>{e.block ? '撐過去了' : '疏運完成'}<Stars n={grade} /></>}</strong>
      <span>
        {o.fail ? <span>{failText(e, o.fail, name)}{hopeless ? (e.single ? '試算後，照目前的設備很難撐過。把能換軌的設備蓋近一點，輪一次就快一點。' : e.block ? `試算後，照目前的設備很難撐過。${name(e.place)}到${name(e.block.i)}之間要有能停預備車的袋狀軌。` : e.cut ? '試算後，照現在的預備車很難載完。回平常班表，把傍晚的班次少開一點，多留預備車。' : '試算後，照這份班表很難載完。改一下臨時班表，讓最擠的車站多一點車，或多留預備車。') : tip}</span>
          : <><span>{eventClock(e, o.clear!)} 載完 {fmt(people(e))} 人，用了 {o.used} 組{b.added > 0 && `（其中 ${b.added} 組是臨時班表多開的）`}。最擠時{name(o.worst.i)}月台有 {near(o.worst.people)} 人。</span>{ev.helped ? <span>看過建議的這一輪，最多 1 顆星。離開後重新開始就能再挑戰。</span> : tip && <span>{tip}</span>}</>}
        {fresh && !o.fail && !free && !fixed && !e.single && !fresh.points && <span>這次額度沒有增加，同樣的成績只算一次。{STAR_PAY[got] < STAR_PAY[3] && `拿到 3 顆星額度再加 ${money(STAR_PAY[3] - STAR_PAY[got])}。`}</span>}
        {fresh && !o.fail && fresh.points > 0 && got < 3 && <span>拿到 3 顆星額度再加 {money(STAR_PAY[3] - STAR_PAY[got])}。</span>}
        {!o.fail && fresh?.opened.map((x) => <span key={x}><b>{x}</b>回平常班表後，點左上角的路線牌就能換過去。</span>)}
        {fresh?.alarm && !o.fail && <span><b>緊急事件出現了：{fresh.alarm}。</b></span>}
        {fresh && !o.fail && fresh.tools.map((u) => <span key={u.tool}><b>{u.surges === 1 && `另外${num(surges.length - 1)}件疏運出現了。`}新工具：{u.name}。</b>{u.use}</span>)}
      </span>
      {fresh && !o.fail && fresh.points > 0 && <Pay v={fresh.points} total={total} />}
      {/* 最該按的那一個固定在最右邊 */ o.fail && <button className="txt" onClick={onLeave}>回平常班表</button>}
      {o.fail && ev.tries >= 2 && b.reserve > 0 && !ev.helped && !hopeless && <button className="txt" disabled={!onHelp} onClick={onHelp ?? undefined}>{onHelp ? '照建議排一次' : '正在找建議'}</button>}
      {o.fail && !sudden(e) && !hopeless && <button className="txt" onClick={onTable}>改臨時班表</button>}
      <button className={`txt ${o.fail && !(hopeless && !sudden(e)) ? 'pulse fwd' : ''}`} onClick={() => acts.again()}>{o.fail ? '調整後再試' : '再試一次'}{o.fail && !(hopeless && !sudden(e)) && <NextIcon />}</button>
      {o.fail && !sudden(e) && hopeless && <button className="txt pulse fwd" onClick={onTable}>改臨時班表<NextIcon /></button>}
      {!o.fail && <button className="txt on fwd" onClick={onLeave}>回平常班表<NextIcon /></button>}
    </div>);
}

export function SurgeStation({ i, ev }: { i: number; ev: Surge }) {
  const { line } = useLine(), bare = useTheme().unnumbered, s = line.stations[i], e = ev.base.event, from = places(e).includes(i);
  return <><h2>{!bare && `${line.code}${s.code} `}{s.name}</h2><div className="mute">{s.en}</div>
    {from ? <><div className="row"><span>湧入的旅客</span><b>{fmt(people(e, i))} 人</b></div><div className="row"><span>月台上限</span><b>{fmt(e.limit)} 人，超過 {graceText(e)}就失敗</b></div></> : <div className="row"><span>{e.cut && i < e.cut.i ? `${e.cut.why}。` : '只有一般旅客'}</span></div>}</>;
}
