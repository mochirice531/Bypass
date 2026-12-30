import { Info } from './Info.tsx';
import type { CSSProperties } from 'react';
import type { Dir, Line, Plan, Result } from '../core/types.ts';
import { HOUR } from '../core/params.ts';
import { dirIndex, norm } from '../core/timetable.ts';
import { meetWaits } from '../core/goals.ts';
import type { Edit } from './Services.tsx';
import { actualDeparts } from './Timetable.tsx';
import { play } from './sound.ts';
import { useLine } from './line.ts';
import { LINE_INFO } from './NetMap.tsx';
import './meets.css';

const STEP = 60; // 【整批移動一次幾秒】
const FEW = 40; // 【每小時少於幾人的方向不畫】
const TALL = 0.016; // 【橫條的高度】每人幾 px
/** 別條線的顏色：看顏色就知道這批人從哪裡來 */
const colorOf = (name: string) => Object.values(LINE_INFO).find((l) => l.name === name)?.color ?? '#0070BD';
const pct = (t: number) => `${(t / HOUR) * 100}%`;

/** 對準轉乘：圓點是走到月台的一批人，橫條是等車的時間（越高人越多），直線是載走他們的車。edit 沒有時只能看 */
export function Meets({ line, shown, edit }: { line: Line; shown: { plan: Plan; result: Result } | null; edit?: Edit }) {
  const { ways } = useLine();
  if (!shown || !line.meets?.length) return null;
  const all = meetWaits(line, shown.result).filter((w) => w.people >= FEW);
  const move = (dir: Dir, by: number) => { play('tap'); const d = dirIndex(dir); edit!((p) => ({ ...p, services: p.services.map((s) => { const l = actualDeparts(s, shown); return { ...s, auto: false, departs: l.map((v, k) => (k === d ? v.map((t) => norm(t + by)).sort((a, b) => a - b) : v)) as typeof l }; }) })); };
  return <section className="meets" aria-label="對準轉乘">
    <h3>對準轉乘<small><i className="dot" />到月台　<i className="bar" />等車　<i className="go" />離開</small> <Info>圓點是一批人走到月台，橫條是等車的時間，越高人越多，直線是載走他們的車。</Info></h3>
    {([-1, 1] as Dir[]).map((dir) => {
      const rows = all.filter((w) => w.dir === dir).sort((a, b) => (a.m.i - b.m.i) * dir), way = ways[dir > 0 ? 0 : 1];
      if (!rows.length) return null;
      const people = rows.reduce((a, w) => a + w.people, 0), mean = rows.reduce((a, w) => a + w.people * w.min, 0) / people;
      return <div key={dir} className="meet-way">
        <div className="meet-head"><b>{way}</b>
          {edit && <span className="step"><button aria-label={`${way}的車全部提早 1 分`} onClick={() => move(dir, -STEP)}>−</button><output>整批移 1 分</output><button aria-label={`${way}的車全部延後 1 分`} onClick={() => move(dir, STEP)}>＋</button></span>}
          <span className="mute">平均等 {mean.toFixed(1)} 分</span></div>
        {rows.map((w) => <div key={`${w.m.i}${w.m.out ? '出' : '進'}`} className="meet" style={{ '--from': colorOf(w.m.from), '--tall': `${Math.round(Math.min(16, Math.max(5, w.people * TALL)))}px` } as CSSProperties}>
          <span>{line.stations[w.m.i].name}<small>{w.m.out ? `下車等${w.m.from}，每 ${w.m.every / 60} 分` : `${w.m.from}每 ${w.m.every / 60} 分`}，{Math.round(w.people / 10) * 10} 人</small></span>
          <div className="meet-track" aria-hidden="true">{w.waits.flatMap(({ at, dep }, k) => {
            const a = norm(at), len = dep - at;
            // 跨過整點的橫條，另一半接在最左邊
            return [a, a - HOUR].filter((x) => x + len > 0).map((x) => <span key={`${k}${x < 0}`} style={{ left: pct(Math.max(0, x)), width: pct(Math.min(HOUR, x + len) - Math.max(0, x)) }} className={`${x < 0 ? 'cut' : ''} ${x + len > HOUR ? 'open' : ''}`} />);
          })}</div>
          <output className={w.min > mean + 1 ? 'late' : ''} aria-label={`平均等 ${w.min.toFixed(1)} 分`}>{w.min.toFixed(1)}<small> 分</small></output>
        </div>)}
      </div>;
    })}
  </section>;
}
