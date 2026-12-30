import { Info } from './Info.tsx';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Dir } from '../core/types.ts';
import { leavesOf, linked } from '../core/route.ts';
import { crowdest, EXTRA_COLOR, fullOf, places } from '../core/surge.ts';
import { aboard, alighted, hasOuter, placed, visits, type Visit } from '../core/platform.ts';
import { SurgeScene } from '../core/scene.ts';
import { paramsOf, seats } from '../core/params.ts';
import { carsAt, ratioAt } from '../core/cars.ts';
import { CROWD } from '../core/live.ts';
import { Feed } from './Surge.tsx';
import type { Surge } from './useSurge.ts';
import { current, jumps, subscribe } from './clock.ts';
import { useLine, useTheme } from './line.ts';

/**
 * 疏運進行中的月台，由上往下看。上方軌道往站號小的方向，下方往站號大的方向，和軌道圖一致。
 * 人數與列車都取自疏運的計算結果；這裡只決定每個人站在哪裡、怎麼走。
 */
const PER = { most: 15, least: 4 }; // 【一個人形代表幾人】月台越大，一個人形代表的人越少，讓人數到上限時剛好站滿
const TRAIN = { cars: 6, doors: 4 }; // 【一列幾節、每節一側幾個門】路線可以自己設定
const WALK = 3.2; // 【步行速度】每遊戲秒幾像素
const RUN = 0.03; // 【離目標越遠走越快】每遊戲秒補上多少比例
const NEAR = 0.7; // 【接近上限】月台人數達上限的幾成時提醒
const FOLLOW = { from: 0.15, lead: 1.3 }; // 【自動切到最擠的月台】達上限的幾成才切、要比現在看的月台多幾倍
const FONT = '"Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC",sans-serif';
/** 上下兩側軌道各往哪個方向；靠左行駛的系統相反 */
const RIGHT: Dir[] = [-1, 1], LEFT: Dir[] = [1, -1];
const useDirs = () => (useTheme().keep === 'left' ? LEFT : RIGHT);

interface Body { x: number; y: number; a: number; /** 站位的小偏移 */ jx: number; jy: number }
/** 正在上車或離開的人，走到目標就消失 */
interface Walker extends Body { tx: number; ty: number; /** 上不了前一班車的人，上車時仍是黑色 */ dark?: boolean }
interface Side { queues: Body[][]; walkers: Walker[]; out: Map<Visit, number> }
const side = (doors: number): Side => ({ queues: Array.from({ length: doors }, () => []), walkers: [], out: new Map() });
/** 固定的亂數，每次畫出來都一樣 */
const hash = (k: number) => { const v = Math.sin(k * 127.1) * 43758.5453; return v - Math.floor(v); };

const scene = () => { const s = current(); return s instanceof SurgeScene ? s : null; };
const fmt = (v: number) => v.toLocaleString('en-US');

export function PlatformView({ ev, width, room }: { ev: Surge; width: number; room: number }) {
  const { base } = ev, { event: e, line } = base, all = useMemo(() => places(e).sort((a, b) => a - b), [e]);
  const [at, setAt] = useState(e.place), [per, setPer] = useState(PER.most), DIRS = useDirs(), [top, low] = DIRS, /** 這一輪玩家自己選過月台，就不再自動切換 */ chosen = useRef(false);
  useEffect(() => { chosen.current = false; }, [ev.round]);
  /** 散場站不只一個時，跟著最擠的那一站；差距夠大才切，免得來回跳 */
  useEffect(() => {
    if (all.length < 2) return;
    return subscribe(() => {
      const s = scene();
      if (!s || chosen.current) return;
      const top = crowdest(base, s.out, s.time);
      if (top.i !== at && top.v > e.limit * FOLLOW.from && top.v > s.out.platform(at, s.time) * FOLLOW.lead) setAt(top.i);
    });
  }, [all, at, base, e]);
  const lists = useMemo(() => { const trips = scene()?.trips ?? []; return DIRS.map((d) => visits(base, trips, at, d)); }, [base, ev.out, at, DIRS]);
  const H = Math.round(Math.max(150, Math.min(430, room - 64, Math.max(200, width * 0.18))));
  /** 這個方向的終點；有支線時不只一個 */
  const ends = (d: Dir) => (d > 0 ? leavesOf(line).filter((i) => i === at || linked(line, at, i)) : [e.cut?.i ?? 0]), way = (d: Dir) => ends(d).map((i) => line.stations[i].name).join('・');
  return <div className="platform">
    <div className="edge">
      <span className="mini stops" role="group" aria-label="看哪一站的月台">{all.map((i) => <button key={i} aria-pressed={i === at} onClick={() => { chosen.current = true; setAt(i); }}>{line.stations[i].name}<Count i={i} limit={e.limit} /></button>)}</span>
      <span className="mute cap">上限 {fmt(e.limit)} 人</span>
      <Bound dir={top} name={way(top)} here={ends(top).includes(at)} list={lists[0]} />
    </div>
    <Floor {...{ ev, at, lists, H }} W={width} onPer={setPer} />
    <div className="edge">
      <span className="mute cap"><b>黑色是上不了前一班車的人</b> <Info>一個人形約 {per} 人。站滿整座月台，就是到上限了。</Info></span>
      <Feed ev={ev} />
      <Bound dir={low} name={way(low)} here={ends(low).includes(at)} list={lists[1]} />
    </div>
  </div>;
}

function Count({ i, limit }: { i: number; limit: number }) {
  const v = useSyncExternalStore(subscribe, () => { const s = scene(); return s ? Math.round(s.out.platform(i, s.time) / 10) * 10 : 0; });
  return <b className={v > limit ? 'full' : v > limit * NEAR ? 'near' : ''}>{fmt(v)}<small> 人</small></b>;
}

/** 一個方向的下一班車 */
function Bound({ dir, name, here, list }: { dir: Dir; name: string; here: boolean; list: Visit[] }) {
  const text = useSyncExternalStore(subscribe, () => {
    const t = current().time, v = list.find((x) => x.stops && x.service.id !== 'empty' && x.dep > t);
    if (!v) return '沒有列車';
    const who = `${v.tag ? `第 ${v.tag} 組 ` : ''}${v.service.name}`, m = Math.ceil((v.arr - t) / 60);
    return v.arr <= t ? `${who} 停靠中` : m <= 1 ? `${who} 即將進站` : `${who} ${m} 分後`;
  });
  const arrow = <svg viewBox="0 0 24 24" aria-hidden="true"><path d={dir < 0 ? 'M22 12H4M12 4L4 12l8 8' : 'M2 12H20M12 4L20 12l-8 8'} /></svg>;
  return <span className="to">{dir < 0 && arrow}<b>{here ? '到站列車' : `往${name}`}</b><span>{text}</span>{dir > 0 && arrow}</span>;
}

function Floor({ ev, at, lists, W, H, onPer }: { onPer: (v: number) => void; ev: Surge; at: number; lists: Visit[][]; W: number; H: number }) {
  const ref = useRef<HTMLCanvasElement>(null), DIRS = useDirs(), { cars: CARS, doors: DOOR } = useLine().train ?? TRAIN, { base } = ev, { event: e, plan } = base;
  const latest = useRef(lists); latest.current = lists;
  const sides = useRef<Side[]>([]);
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!, r = devicePixelRatio || 1;
    c.width = Math.round(W * r); c.height = Math.round(H * r);
    // ---- 版面：中間是島式月台，靠月台的軌道停車，外側軌道讓別的車通過 ----
    const cars = base.line.cars ? base.line.cars.platforms[at] : plan.hardware.long ? 8 : CARS, outer = hasOuter(base, at), far = plan.hardware.platform.includes(at), rim = far ? 9 : 0;
    const band = Math.max(20, Math.min(42, H * (outer ? 0.135 : 0.17))), tracks = band * (outer ? 2 : 1), top = rim + tracks + 5, bottom = H - rim - tracks - 5, deep = bottom - top;
    const long = Math.min(W * 0.7, 1150), car = long / cars, gap = Math.max(1.5, car * 0.03), x0 = (W - long) / 2, wide = band - 8, span = W / 2 + long / 2 + 90, apart = Math.min(span - 10, long + 150);
    const doors = Array.from({ length: cars * DOOR }, (_, k) => x0 + Math.floor(k / DOOR) * car + ((k % DOOR) + 0.5) * (car / DOOR)), pitch = car / DOOR;
    const abreast = pitch >= 34 ? 3 : 2, cell = Math.min(16, pitch / (abreast + 0.35)), R = cell * 0.41, slim = Math.max(6, W * 0.012);
    const floor0 = Math.max(slim, x0 - W * 0.115), floor1 = W - floor0, stairs = [floor0 + (x0 - floor0) * 0.42, floor1 - (x0 - floor0) * 0.42], stairW = Math.min(64, (x0 - floor0) * 0.62), stairH = Math.min(deep * 0.44, 52);
    const railY = (k: number, out: boolean) => (k ? H - rim - (out ? band / 2 : tracks - band / 2) : rim + (out ? band / 2 : tracks - band / 2));
    const edge = (k: number) => (k ? bottom : top), inward = (k: number) => (k ? -1 : 1);
    if (sides.current.length !== 2 || sides.current[0].queues.length !== doors.length) sides.current = [side(doors.length), side(doors.length)];
    // 車上的位置固定打散，人多時依序坐滿
    const lines = wide >= 24 ? 4 : 3, cols = Math.max(1, Math.floor((car - gap - 10) / 6.2)), max = cols * lines, spots = Array.from({ length: cars }, (_, n) => Array.from({ length: max }, (_, j) => j).sort((a, b) => hash(a + n * 97) - hash(b + n * 97)));
    const fade = Math.min(36, W * 0.04), ends = [[0, fade], [W, W - fade]].map(([a, b]) => { const v = g.createLinearGradient(a, 0, b, 0); v.addColorStop(0, '#fff'); v.addColorStop(1, '#fff0'); return v; });
    const per = Math.max(PER.least, Math.min(PER.most, Math.round(e.limit / (doors.length * abreast * Math.max(1, Math.floor((deep - 14) / cell)))))); onPer(per);
    let jump = jumps() - 1, time = current().time, born = 0;

    /** 隊伍的站位：靠門的在前面，往月台中間排 */
    const slot = (k: number, door: number, n: number, row: number): [number, number] => [doors[door] + ((n % abreast) - (abreast - 1) / 2) * cell, edge(k) + inward(k) * (R + 5 + Math.floor(n / abreast) * row)];
    /** 排到人最少的門；從樓梯過去較遠的門稍微吃虧 */
    const choose = (s: Side, from: number) => { let low = Infinity, pick = 0; for (let d = 0; d < doors.length; d++) { const v = s.queues[d].length + (Math.abs(doors[d] - from) / long) * 5 + hash(d + born) * 1.5; if (v < low) { low = v; pick = d; } } return pick; };
    const move = (b: Body, x: number, y: number, dt: number) => {
      const dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy);
      if (d < 0.05) return true;
      const go = Math.min(d, (WALK + d * RUN) * dt);
      b.x += (dx / d) * go; b.y += (dy / d) * go;
      if (d > 1) b.a = Math.atan2(dy, dx);
      return d - go < 0.6;
    };
    const person = (b: Body, coat: string, hair: string) => {
      if (R < 3) { g.fillStyle = coat; g.beginPath(); g.arc(b.x, b.y, R, 0, 7); g.fill(); return; }
      g.fillStyle = coat; g.beginPath(); g.ellipse(b.x, b.y, R * 0.72, R * 1.12, b.a, 0, 7); g.fill();
      g.fillStyle = hair; g.beginPath(); g.arc(b.x, b.y, R * 0.56, 0, 7); g.fill();
    };

    const draw = () => {
      const s = scene();
      if (!s) return;
      const t = s.time, snap = jump !== jumps() || t < time, dt = snap ? 0 : Math.min(20, t - time);
      jump = jumps(); time = t;
      const here = latest.current.map((l) => placed(l, t, span, apart));

      // ---- 人 ----
      const stuck = [0, 0], rows = [0, 0];
      DIRS.forEach((dir, k) => {
        const q = sides.current[k], w = s.out.waiting(dir, at, t), want = Math.round(w.all / per), have = q.queues.reduce((a, l) => a + l.length, 0);
        stuck[k] = Math.round(w.stuck / per);
        if (snap) { for (const l of q.queues) l.length = 0; q.walkers = []; q.out.clear(); }
        const stop = here[k].find(({ v }) => v.stops && v.arr <= t && v.dep >= t - 6);
        for (let n = snap ? 0 : have; n < want; n++) {
          born++;
          const x = stairs[born % 2], b: Body = { x: x + (hash(born) - 0.5) * stairW * 0.6, y: (top + bottom) / 2 + (hash(born + 7) - 0.5) * stairH * 0.7, a: 0, jx: (hash(born + 3) - 0.5) * 0.22, jy: (hash(born + 5) - 0.5) * 0.22 };
          q.queues[choose(q, x)].push(b);
        }
        if (!snap) for (let n = have; n > want; n--) {
          const l = q.queues.reduce((a, v) => (v.length > a.length ? v : a)), d = q.queues.indexOf(l), b = l.shift()!;
          if (stop) q.walkers.push({ ...b, tx: doors[d], ty: edge(k) - inward(k) * 8, dark: stuck[k] > 0 });
        }
        // 下車的人走向樓梯
        for (const { v } of here[k]) {
          const n = Math.floor(alighted(v, t) / per), old = snap ? n : q.out.get(v) ?? 0;
          for (let j = old; j < n; j++) { born++; const d = Math.floor(hash(born) * doors.length), x = stairs[doors[d] < W / 2 ? 0 : 1]; q.walkers.push({ x: doors[d], y: edge(k) + inward(k) * 2, a: 0, jx: 0, jy: 0, tx: x, ty: (top + bottom) / 2 + (hash(born + 1) - 0.5) * stairH * 0.6 }); }
          q.out.set(v, n);
        }
        rows[k] = Math.ceil(Math.max(0, ...q.queues.map((l) => l.length)) / abreast);
      });
      // 人太多時排得更密，兩邊的隊伍才不會重疊
      const need = (rows[0] + rows[1]) * cell + 14, row = cell * Math.min(1, (deep - 14) / Math.max(1, need - 14));

      // ---- 地面 ----
      g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
      const v = s.out.platform(at, t);
      for (const k of [0, 1]) for (const o of outer ? [true, false] : [false]) {
        const y = railY(k, o);
        g.fillStyle = '#EFEDE9'; g.fillRect(0, y - band / 2 + 1, W, band - 2);
        g.strokeStyle = '#C4BEB4'; g.lineWidth = 1.5; g.beginPath(); for (const m of [-1, 1]) { g.moveTo(0, y + m * band * 0.2); g.lineTo(W, y + m * band * 0.2); } g.stroke();
      }
      g.fillStyle = v > e.limit ? '#F6D3D8' : '#DDD8CF'; g.fillRect(floor0, top, floor1 - floor0, deep);
      if (far) { g.fillStyle = '#DDD8CF'; g.fillRect(floor0, 0, floor1 - floor0, rim - 1); g.fillRect(floor0, H - rim + 1, floor1 - floor0, rim - 1); }
      // 樓梯
      for (const x of stairs) {
        const y = (top + bottom) / 2 - stairH / 2;
        g.fillStyle = '#fff'; g.fillRect(x - stairW / 2, y, stairW, stairH);
        g.strokeStyle = '#B4ADA3'; g.lineWidth = 1.5; g.beginPath(); for (let u = x - stairW / 2 + 4; u < x + stairW / 2; u += 6) { g.moveTo(u, y + 3); g.lineTo(u, y + stairH - 3); } g.stroke();
      }

      // ---- 列車 ----
      const open = [false, false];
      for (const k of [0, 1]) for (const { v: x, at: p } of here[k]) {
        const m = DIRS[k], fore = m > 0, /** 月台在軌道的哪一側 */ below = k ? 1 : -1, y = railY(k, x.outer), left = x0 + p * m, on = aboard(x, t), ratio = base.line.cars ? ratioAt(base.line, x.service, at, m) : 1, full = Math.min(1, on / (base.line.cars ? CROWD.limit * seats(plan.hardware, paramsOf(base.line)) * ratio : fullOf(base))), own = base.line.cars ? Math.min(cars, carsAt(base.line, x.service, at, m)) : cars, first = (cars - own) >> 1, last = first + own - 1, color = x.service.color, still = x.stops && t >= x.arr && t <= x.dep;
        if (still && !x.outer) open[k] = true;
        for (let n = first; n <= last; n++) {
          const cx = left + n * car + gap / 2, cw = car - gap, head = fore ? n === last : n === first, rr = Math.min(9, wide * 0.35);
          if (cx > W || cx + cw < 0) continue;
          const [a, b] = [n === first ? rr : 2, n === last ? rr : 2];
          g.beginPath(); g.roundRect(cx, y - wide / 2, cw, wide, [a, b, b, a]); g.fillStyle = '#fff'; g.fill();
          // 車上的人
          const count = Math.round(full * max);
          g.fillStyle = '#4A4640'; g.beginPath();
          for (let j = 0; j < count; j++) { const z = spots[n][j], u = cx + 5 + ((z % cols) + 0.5) * ((cw - 10) / cols) + (hash(j + n * 50) - 0.5) * 1.6, w2 = y + ((Math.floor(z / cols) + 0.5) / lines - 0.5) * (wide - 8) + (hash(j + n * 50 + 9) - 0.5) * 1.2; g.moveTo(u + 1.9, w2); g.arc(u, w2, 1.9, 0, 7); }
          g.fill();
          g.beginPath(); g.roundRect(cx, y - wide / 2, cw, wide, [a, b, b, a]); g.lineWidth = 3; g.strokeStyle = color; g.stroke();
          if (head) { g.fillStyle = color; g.fillRect(fore ? cx + cw - 7 : cx + 2, y - wide / 2 + 3, 5, wide - 6); }
          if (still && (!x.outer || far)) for (let d = 0; d < DOOR; d++) { const u = left + n * car + (d + 0.5) * pitch, dw = Math.min(12, pitch * 0.42); g.fillStyle = '#fff'; g.fillRect(u - dw / 2, y - (x.outer ? -below : below) * (wide / 2) - 2.5, dw, 5); }
        }
        // 車尾寫系統與擁擠程度，車頭標第幾組
        const back = fore ? left + first * car - 8 : left + (last + 1) * car + 8;
        if (x.service.id !== 'empty' && W > 900) { g.font = `700 13px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = fore ? 'right' : 'left'; g.lineWidth = 4; g.strokeStyle = '#EFEDE9'; g.lineJoin = 'round'; const text = `${x.service.name} ${Math.round((on / (seats(plan.hardware, base.line.cars && paramsOf(base.line)) * ratio)) * 100)}%`; g.strokeText(text, back, y + 1); g.fillStyle = '#111'; g.fillText(text, back, y + 1); }
        if (x.tag) { const u = fore ? left + long + 14 : left - 14; g.beginPath(); g.arc(u, y, 10, 0, 7); g.fillStyle = EXTRA_COLOR; g.fill(); g.font = `700 13px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(String(x.tag), u, y + 1); }
      }

      // ---- 月台門與人 ----
      for (const k of [0, 1]) {
        const y = edge(k) + inward(k) * 1.5, dw = Math.min(14, pitch * 0.5);
        g.strokeStyle = '#8A8378'; g.lineWidth = 3; g.beginPath();
        if (open[k]) { g.moveTo(floor0, y); for (const d of doors) { g.lineTo(d - dw / 2, y); g.moveTo(d + dw / 2, y); } g.lineTo(floor1, y); } else { g.moveTo(floor0, y); g.lineTo(floor1, y); }
        g.stroke();
      }
      DIRS.forEach((_, k) => {
        const q = sides.current[k], n = doors.length;
        q.queues.forEach((l, d) => l.forEach((b, j) => {
          const [x, y] = slot(k, d, j, row), tx = x + b.jx * cell, ty = y + b.jy * cell;
          if (snap) { b.x = tx; b.y = ty; b.a = Math.PI / 2; } else if (dt) { if (move(b, tx, ty, dt)) b.a = Math.PI / 2; }
          if (j * n + d < stuck[k]) person(b, '#111', '#5C5C5C'); else person(b, '#A39B8F', '#6B655C');
        }));
        q.walkers = q.walkers.filter((b) => { const done = dt > 0 && move(b, b.tx, b.ty, dt * 1.3); person(b, b.dark ? '#111' : '#A39B8F', b.dark ? '#5C5C5C' : '#6B655C'); return !done; });
      });
      ends.forEach((v, j) => { g.fillStyle = v; g.fillRect(j ? W - fade : 0, 0, fade, H); });
    };
    draw();
    return subscribe(draw);
  }, [W, H, at, base, e, plan, ev.round, DIRS, onPer]);
  return <canvas ref={ref} style={{ width: W, height: H }} role="img" aria-label={`${base.line.stations[at].name}月台，由上往下看`} />;
}
