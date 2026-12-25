import { useEffect, useRef } from 'react';
import { calm } from './clock.ts';
import { smooth } from './NetMap.tsx';

/** 主選單的背景：不屬於任何鐵路系統。慢車進站讓路，快車從旁邊超過去，這就是 bypass */
const CYCLE = 15; // 【慢車走完一趟】秒
const DWELL = [5.4, 9.4]; // 【慢車停站】從第幾秒到第幾秒
const PASS = 7.4; // 【快車通過車站】第幾秒
const FAST = 330; // 【快車的速度】每秒幾個單位
const SIDE = 62; // 【其他路線的列車速度】
const STATION = { x: 600, y: 680 };
const MAIN = smooth([[240, -90], [240, 150], [560, 470], [560, 1010]], 60);
const SLOW = smooth([[240, -90], [240, 150], [560, 470], [560, 550], [640, 630], [640, 730], [560, 810], [560, 1010]], 34);
const LOOP = smooth([[560, 535], [560, 550], [640, 630], [640, 730], [560, 810], [560, 825]], 34);
/** 旁邊的兩條線：只有淡色，讓人知道路網還很大 */
const OTHERS = [smooth([[1130, 230], [690, 230], [300, 620], [300, 1010]], 60), smooth([[860, -90], [860, 640], [1130, 910]], 60)];
const CROSS = [[505, 415], [860, 230]]; // 路線交會的站
const DOTS = Array.from({ length: 15 }, (_, k) => ({ x: STATION.x - 8 + (k % 3) * 8, y: STATION.y - 40 + Math.floor(k / 3) * 20 }));

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** 先等速，最後四成慢慢停下 */
const arrive = (u: number) => (u < 0.6 ? 1.25 * u : 1 - 1.5625 * (1 - u) ** 2);
/** 慢車走了多遠；stop 是車站在路徑上的位置 */
const slowAt = (t: number, stop: number, long: number) => (t < DWELL[0] ? stop * arrive(t / DWELL[0]) : t < DWELL[1] ? stop : stop + (long - stop) * (1 - arrive(1 - (t - DWELL[1]) / (CYCLE - DWELL[1]))));

function Train({ kind }: { kind: 'slow' | 'fast' | 'other' }) {
  const w = kind === 'other' ? 44 : 72, h = kind === 'other' ? 18 : 28;
  return <g className={`bd-train bd-${kind}`}><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h * 0.32} />{kind !== 'other' && <rect className="load" x={-w / 2 + 8} y={-6} width={w - 16} height={12} />}</g>;
}

export function Backdrop({ className }: { className?: string }) {
  const box = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = box.current!, one = <T extends Element>(q: string) => svg.querySelector<T & SVGElement>(q)!, all = (q: string) => [...svg.querySelectorAll<SVGElement>(q)];
    const main = one<SVGPathElement>('.way-main'), slow = one<SVGPathElement>('.way-slow'), other = all('.way-other') as SVGPathElement[];
    const put = (el: SVGElement, path: SVGPathElement, long: number, s: number) => {
      const p = path.getPointAtLength(s), a = path.getPointAtLength(Math.max(0, s - 3)), b = path.getPointAtLength(Math.min(long, s + 3));
      el.setAttribute('transform', `translate(${p.x.toFixed(1)},${p.y.toFixed(1)}) rotate(${((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI).toFixed(1)})`);
    };
    /** 路徑最後一段是直的，從終點往回算就知道車站在哪裡 */
    const longSlow = slow.getTotalLength(), longMain = main.getTotalLength(), passAt = longMain - (1010 - STATION.y);
    let stop = longSlow / 2;
    for (let s = longSlow; s > 0; s -= 1) { const p = slow.getPointAtLength(s); if (p.y <= STATION.y) { stop = s; break; } }
    const trains = { slow: one('.bd-train.bd-slow'), fast: one('.bd-train.bd-fast'), other: all('.bd-train.bd-other') }, load = one('.bd-train.bd-slow .load'), dots = all('.wait circle'), longs = other.map((p) => p.getTotalLength()), full = 56;
    const draw = (sec: number) => {
      const t = sec % CYCLE, on = clamp((t - DWELL[0] - 0.4) / 2.6);
      put(trains.slow, slow, longSlow, slowAt(t, stop, longSlow));
      put(trains.fast, main, longMain, Math.max(0, Math.min(longMain, passAt + (t - PASS) * FAST)));
      load.setAttribute('width', (full * (0.25 + 0.6 * on)).toFixed(1));
      // 慢車開走後，下一批人再慢慢聚集
      const here = t < DWELL[0] + 0.4 ? 0.45 + 0.55 * (t / DWELL[0]) : t < DWELL[1] ? 1 - on : 0.45 * ((t - DWELL[1]) / (CYCLE - DWELL[1]));
      dots.forEach((d, k) => { d.style.opacity = ((k * 7) % DOTS.length) + 0.5 < here * DOTS.length ? '1' : '0'; });
      trains.other.forEach((el, k) => { const w = k % 2; put(el, other[w], longs[w], (sec * SIDE + (Math.floor(k / 2) / 3 + w * 0.15) * longs[w]) % longs[w]); });
    };
    // 系統設定「減少動態效果」時，停在快車正在超車的那一刻
    if (calm) { draw(PASS); return; }
    let id = 0;
    const t0 = performance.now() - 3500, step = (now: number) => { draw((now - t0) / 1000); id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, []);
  return <svg ref={box} className={`backdrop ${className ?? ''}`} viewBox="0 0 1040 920" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    {OTHERS.map((d) => <path key={d} className="way-other" d={d} />)}
    {Array.from({ length: 6 }, (_, k) => <Train key={k} kind="other" />)}
    <path className="way" d={LOOP} /><path className="way way-main" d={MAIN} /><path className="way-slow" d={SLOW} />
    {CROSS.map(([x, y]) => <circle key={x} className="cross" cx={x} cy={y} r={15} />)}
    <rect className="island" x={STATION.x - 16} y={STATION.y - 56} width={32} height={112} rx={3} />
    <g className="wait">{DOTS.map((d, k) => <circle key={k} cx={d.x} cy={d.y} r={3} />)}</g>
    <Train kind="slow" /><Train kind="fast" />
  </svg>;
}
