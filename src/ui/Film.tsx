import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { HOUR } from '../core/params.ts';
import type { Flow } from '../core/live.ts';
import type { Overtake } from '../core/overtake.ts';
import { live, restartFlow, setFilm, setPlaying, subscribe } from './clock.ts';
import { useLine } from './line.ts';
import { play } from './sound.ts';

const LOOK = {
  before: 45, after: 40, // 【慢車進站前、離站後各看幾秒】遊戲時間
  lasts: 6.5, // 【整段播多久】現實的秒數
  rate: [18, 60], // 【播放倍率的範圍】
  zoom: 1.9, // 【放大幾倍】
  hold: 500, // 【鏡頭到定位後再開始】毫秒
};
const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR;

/** 鏡頭移到待避站，看快車追過慢車。按任何地方跳過 */
export function FilmView<F extends { flow: Flow; over: Overtake }>({ film, main, onEnd }: { film: F; main: RefObject<HTMLElement | null>; onEnd: (f: F) => void }) {
  const { line } = useLine(), { flow, over: { i, at, slow, fast } } = film, [passed, setPassed] = useState(false), end = useRef(onEnd), over = useRef(false);
  end.current = onEnd;
  const stop = () => { if (!over.current) { over.current = true; end.current(film); } };
  // 放大畫面，讓這一站在正中間
  useLayoutEffect(() => {
    const el = main.current, stage = el?.querySelector<HTMLElement>('.stage'), spot = stage?.querySelector(`[data-at="${i}"]`);
    if (!el || !stage || !spot) return;
    const mid = (b: DOMRect) => [b.left + b.width / 2, b.top + b.height / 2], view = el.getBoundingClientRect();
    const far = mid(spot.getBoundingClientRect());
    el.scrollLeft += far[0] - mid(view)[0]; el.scrollTop += far[1] - mid(view)[1];
    const [x, y] = mid(spot.getBoundingClientRect()), box = stage.getBoundingClientRect(), [cx, cy] = mid(view);
    stage.style.transformOrigin = `${x - box.left}px ${y - box.top}px`;
    stage.style.transition = 'transform .6s cubic-bezier(.3,.8,.3,1)';
    stage.style.transform = `translate(${cx - x}px,${cy - y}px) scale(${LOOK.zoom})`;
    el.style.overflow = 'hidden';
    return () => { stage.style.transform = stage.style.transition = stage.style.transformOrigin = el.style.overflow = ''; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    over.current = false;
    const s = slow.run.find((x) => x.i === i)!, span = LOOK.before + (s.dep - s.arr) + LOOK.after, t0 = 24 * HOUR + mod(s.arr) - LOOK.before, pass = t0 + LOOK.before + mod(at - s.arr);
    let rang = false;
    restartFlow(flow, t0);
    setFilm(Math.max(LOOK.rate[0], Math.min(LOOK.rate[1], span / LOOK.lasts)));
    const go = setTimeout(() => setPlaying(true), LOOK.hold), late = setTimeout(stop, LOOK.lasts * 2500);
    const off = subscribe(() => {
      if (live.time >= pass && !rang) { rang = true; play('train'); setPassed(true); }
      if (live.time >= t0 + span) stop();
    });
    addEventListener('keydown', stop);
    return () => { off(); clearTimeout(go); clearTimeout(late); setFilm(0); removeEventListener('keydown', stop); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const name = line.stations[i].name;
  return <div className="film" style={{ paddingBottom: innerHeight - (document.querySelector('footer')?.getBoundingClientRect().top ?? innerHeight) + 20 }} onClick={stop}>
    <p role="status"><b>{passed ? `${fast.service.name}追過去了！` : `${slow.service.name}在${name}讓路`}</b><span>{passed ? '不用再跟在慢車後面' : `停進待避線，等${fast.service.name}先走`}</span><small>點一下跳過</small></p>
  </div>;
}
