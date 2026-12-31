import type { Conflict, Dir, Line, Plan, Service, Stop, Train } from './types.ts';
import { HOUR, type Params } from './params.ts';
import { dirIndex, evenGap } from './timetable.ts';
import { backAt, blocks, enters, flexible, leaves, overlap, turnAt, ways, usesOf, type Use } from './hardware.ts';
import { rotate, unfed } from './rotation.ts';
import { circles, loops } from './ring.ts';
import { FLIP, joinUp, SLACK, thru } from './mates.ts';
import { carsOf, joinedOf } from './cars.ts';
import { buildSingle, checkSingle } from './single.ts';
import { blocksOf, checkMono, railsOf, railWait, type Rail } from './mono.ts';
import { hops, isFork, kidsOf, kmAt, meetOf, parentOf, pathOf, sectionOf, sidesOf, stopsAt, within, type Tree } from './route.ts';

export { stopsAt };

export function runTime(line: Line, s: Service, i: number, j: number, p: Params) {
  const km = Math.abs(line.stations[i].km - line.stations[j].km);
  const half = (Number(stopsAt(s, i, line)) + Number(stopsAt(s, j, line))) / 2;
  return Math.round((km / p.speedKmh) * 3600 + half * p.stopLoss);
}

export const dwellAt = (s: Service, i: number, p: Params) => s.dwell?.[i] ?? p.dwell;

/** 單程時間（秒），不含待避 */
export function tripTime(line: Line, s: Service, p: Params) {
  let t = 0;
  pathOf(line, s.from, s.to).forEach((i, k, l) => { if (k + 1 < l.length) t += runTime(line, s, i, l[k + 1], p) + (k && stopsAt(s, i, line) ? dwellAt(s, i, p) : 0); });
  return t;
}

const HALF = HOUR / 2;
/** 班表每小時重複，時間差取最接近的一班 */
const wrap = (d: number) => {
  if (d > -HALF && d <= HALF) return d;
  const r = ((d % HOUR) + HOUR) % HOUR;
  return r > HALF ? r - HOUR : r;
};

/** 有車種在那裡折返的袋狀軌。只停得下一列，所以不再借給別的車待避 */
export const turned = (line: Line, plan: Plan) => new Set(plan.services.flatMap((s) => (['from', 'to'] as const).flatMap((e) => { if (thru(s) && e === 'from') return []; const t = turnAt(line, plan.hardware, s[e], e, e === 'from' ? s.to : s.from); return t?.kind === 'siding' ? [t.section + 0.5] : []; })));

/**
 * 把袋狀軌當成兩站之間的一個點，插入路線中一起排班。
 * real[x] 是第 x 個點的實際位置，袋狀軌為 .5。袋狀軌排在下游那一站的前面，所以支線一樣適用。
 */
function expand(line: Line, plan: Plan, /** 不借用袋狀軌待避 */ spare = false) {
  const real: number[] = [], stations: Line['stations'] = [], turning = turned(line, plan), x = (i: number) => real.indexOf(i);
  line.stations.forEach((s, i) => {
    real.push(i); stations.push(s);
    if (plan.hardware.points[i] === 'siding' && line.stations[i + 1]) {
      real.push(i + 0.5);
      stations.push({ ...s, km: kmAt(line, i + 0.5) });
    }
  });
  const parent = line.parent && real.map((v) => (Number.isInteger(v) && real.includes(v - 0.5) ? x(v - 0.5) : x(parentOf(line, Math.ceil(v))))), grown = { ...line, stations, ...(parent && { parent }) };
  const sidings = real.flatMap((v, k) => (Number.isInteger(v) ? [] : [k]));
  return {
    line: grown, real, sidings: new Set(sidings),
    services: plan.services.map((s) => ({ ...s, from: x(s.from), to: x(s.to), skip: [...s.skip.map(x), ...sidings], ...(s.yields && { yields: s.yields.map(x) }), dwell: Object.fromEntries(Object.entries(s.dwell ?? {}).map(([i, v]) => [x(Number(i)), v])) })),
    tracks: byDir(line, (dir) => tracksOf(line, plan, real, spare ? new Set(real.filter((v) => !Number.isInteger(v))) : turning, dir)),
  };
}

/** 哪裡能超車。i、j 是點的編號，real 換成實際位置 */
export interface Tracks { line: Line; four: number[]; at: (i: number) => number; has: (i: number) => boolean; /** 通過（或停靠）i 的車，能不能超過停在 i 的車 */ lets: (i: number, stops: boolean) => boolean; /** 只有慢車軌有月台的站，快車軌也加蓋了月台 */ wide: (i: number) => boolean; quad: (i: number, j: number) => boolean; /** 由 i 開到 j 之後，增建的軌道是不是還繼續；分岔後每條支線都有才算 */ on: (i: number, j: number) => boolean; /** 是不是分岔站 */ fork: (i: number) => boolean; /** 在這裡到終點的支線列車有自己的月台 */ bay: (i: number) => boolean; /** 兩點之間是實際的哪個區間 */ sec: (i: number, j: number) => number }
export function tracksOf(line: Line, plan: Plan, real: number[] | null, turning: Set<number>, /** 有些待避線只有一個方向能用 */ dir?: Dir): Tracks {
  const { platform, quad, points } = plan.hardware, at = (i: number) => (real ? real[i] : i), passing = line.oneway && dir ? plan.hardware.passing.filter((i) => (line.oneway![i] ?? dir) === dir) : plan.hardware.passing;
  const loop = new Set([...passing, ...Object.entries(points).flatMap(([k, v]) => (v === 'siding' && !turning.has(+k + 0.5) ? [+k + 0.5] : []))]), wide = new Set(platform), four = new Set(quad);
  const has = (i: number) => loop.has(at(i));
  // 待避線只有一座月台：通過的車可以超車，兩班都要停就得有多月台
  return { line, four: quad, at, has, lets: (i, stops) => has(i) && (!stops || wide.has(at(i))), wide: (i) => wide.has(i), quad: !four.size ? () => false : (i, j) => four.has(sectionOf(at(i), at(j))),
    on: !four.size ? () => false : (i, j) => { const v = at(j); if (!Number.isInteger(v)) return four.has(Math.floor(v)); if (j < i) return four.has(v - 1); const next = kidsOf(line, v); return next.length > 0 && next.every((c) => four.has(c - 1)); },
    fork: (i) => isFork(line, at(i)), bay: (i) => !!line.bay?.includes(at(i)), sec: (i, j) => sectionOf(at(i), at(j)) };
}
/** 兩個方向各一份；沒有單方向的待避線時共用同一份 */
const byDir = <T,>(line: Line, make: (dir: Dir) => T) => { const up = make(1), down = line.oneway ? make(-1) : up; return (dir: Dir) => (dir > 0 ? up : down); };
/** 停站較少的車走增建的軌道 */
export const isFast = (line: Tree, s: Service, sidings?: Set<number>) => s.skip.some((i) => i > s.from && i < s.to && within(s, i, line) && !sidings?.has(i));

/**
 * 有些站只有慢車軌有月台時，這班車走快車軌的區間：兩個大站之間，快車軌沒有月台的站全部不停才行。每站停的車一律走慢車軌。
 * stops 是實際的站號；wide 是快車軌也加蓋了月台的站
 */
export const outerOf = (line: Line, quad: number[], path: number[], stops: Set<number>, fast: boolean, wide: (i: number) => boolean): number[] => path.slice(1).flatMap((b, r) => {
  const k = sectionOf(path[r], b), ends = sidesOf(line, k + 0.5), g = line.slowOnly!.find((l) => ends.some((i) => l.includes(i)));
  return quad.includes(k) && (g ? outside(g.filter((i) => path.includes(i)), (i) => stops.has(i), wide) : fast) ? [k] : [];
});
/** 一段裡的站：停的都有快車軌月台，而且至少有一站不停，才走快車軌 */
export const outside = (l: number[], stops: (i: number) => boolean, wide: (i: number) => boolean) => l.every((i) => !stops(i) || wide(i)) && l.some((i) => !stops(i));
/** 離開各站後走哪一條軌道，排班時用：區間編號 × 2，快車軌再加 1 */
const lanesOf = (path: number[], outer: number[], tracks: Tracks) => { const out: number[] = []; path.slice(1).forEach((j, r) => { const k = tracks.sec(path[r], j); out[path[r]] = k * 2 + (outer.includes(k) ? 1 : 0); }); return out; };

interface Placed extends Train { at: (Stop | undefined)[]; fast: boolean; /** 見 lanesOf；只有 line.slowOnly 的路線才有 */ lanes?: number[] }
type Lane = Pick<Placed, 'fast' | 'lanes'>;
/** 從 i 到 j，兩班車各走各的軌道 */
const apart = (a: Lane, b: Lane, i: number, j: number, tracks: Tracks) => (a.lanes && b.lanes ? a.lanes[i] !== b.lanes[i] : a.fast !== b.fast && tracks.quad(i, j));
/** 到了 j 之後還是各走各的，不必匯成一列。end：其中一班在 j 就到終點時算不算 */
const parted = (a: Lane, b: Lane, i: number, j: number, tracks: Tracks, end: boolean) => { if (!a.lanes || !b.lanes) return a.fast !== b.fast && tracks.on(i, j); const x = a.lanes[j], y = b.lanes[j]; return x !== y && (end || (x !== undefined && y !== undefined)); };
/** 排班時要反覆比對的列車。when 依站排列到站、離站的時刻，沒有經過的站是 NaN */
interface Kept extends Placed { when: Float64Array }
const kept = (t: Omit<Placed, 'at'>, n: number): Kept => {
  const at = new Array<Stop | undefined>(n).fill(undefined), when = new Float64Array(n * 2).fill(NaN);
  for (const r of t.run) { at[r.i] = r; when[r.i * 2] = r.arr; when[r.i * 2 + 1] = r.dep; }
  return { ...t, at, when };
};

interface Clash { kind: Conflict['kind']; ahead: boolean; need: number; short: number; frac: number; /** 從不同支線匯進分岔站 */ join?: boolean }

/** b 在前，且還停在 j 站的唯一月台；q 是兩班車到 j 站的時間差 */
function full(v: Stop, stops: boolean, q: number, j: number, tracks: Tracks, p: Params): Clash | null {
  const free = q - (v.dep - v.arr) - p.platformClear;
  return free < 0 && !tracks.lets(j, stops) ? { kind: 'platform', ahead: true, need: -free, short: -free, frac: 1 } : null;
}
/** a、b 從不同軌道匯進 j 站：之前各走各的，進站開始要保持間隔 */
function merge(a: { next: number; stops: boolean }, b: Placed, j: number, tracks: Tracks, p: Params): Clash | null {
  const v = b.at[j]!, q = wrap(a.next - v.arr);
  if (Math.abs(q) < p.headway) return { kind: 'close', ahead: true, need: p.headway - q, short: p.headway - Math.abs(q), frac: 1 };
  return q > 0 ? full(v, a.stops, q, j, tracks, p) : null;
}
/** b 有沒有從 i 以外的支線開進分岔站 j */
const joins = (b: Placed, i: number, j: number, tracks: Tracks, /** 另一班車在 j 到終點 */ end = false) => !b.at[i] && !!b.at[j] && b.run[0].i !== j && tracks.fork(j) && !(tracks.bay(j) && (end || b.run.at(-1)!.i === j));
/**
 * 檢查列車 a 從 i 站開到 j 站時，和列車 b 是否衝突。
 * 自動排班與最後的檢查共用這個函式。ahead 表示 b 本來就在前面。
 */
function clash(a: { arr: number; dep: number; next: number; /** 在 j 停不停 */ stops: boolean; /** 在 j 到終點 */ end?: boolean } & Lane, b: Placed, i: number, j: number, tracks: Tracks, p: Params): Clash | null {
  const u = b.at[i], v = b.at[j];
  if (!u || !v) { const c = v && joins(b, i, j, tracks, a.end) && !parted(a, b, i, j, tracks, false) && merge(a, b, j, tracks, p); return c ? { ...c, join: true } : null; }
  // 各走各的軌道，只有匯回正線的那一站要保持間隔
  if (apart(a, b, i, j, tracks)) return parted(a, b, i, j, tracks, true) ? null : merge(a, b, j, tracks, p);
  const d = wrap(a.dep - u.dep), q = a.next - v.arr - (a.dep - u.dep - d), behind = d > 0 || (d === 0 && q >= 0);
  if (d * q < 0) return { kind: 'overtake', ahead: behind && wrap(a.arr - u.arr) >= 0, need: Math.max(p.headway - d, p.headway - q), short: Math.round(Math.abs(q)) + p.headway, frac: d / (d - q) };
  const gap = Math.min(Math.abs(d), Math.abs(q));
  if (gap < p.headway) return { kind: 'close', ahead: behind && wrap(a.arr - u.arr) >= 0, need: Math.max(p.headway - d, p.headway - q), short: p.headway - gap, frac: Math.abs(d) < Math.abs(q) ? 0 : 1 };
  return behind ? full(v, a.stops, q, j, tracks, p) : null;
}

/** 一種車往一個方向的走法：各站停不停、停幾秒、到下一站幾秒。只換發車時刻時都不變 */
const wayOf = (line: Line, s: Service, dir: Dir, tracks: Tracks, sidings: Set<number>, p: Params) => {
  const first = dir > 0 ? s.from : s.to, last = dir > 0 ? s.to : s.from, path = pathOf(line, first, last), halts = path.map((i) => stopsAt(s, i, line));
  const outer = line.slowOnly && outerOf(tracks.line, tracks.four, path.map(tracks.at), new Set(path.filter((_, r) => halts[r]).map(tracks.at)), isFast(line, s, sidings), tracks.wide);
  return { n: line.stations.length, first, last, path, halts, fast: outer ? outer.length > 0 : isFast(line, s, sidings), outer, lanes: outer && lanesOf(path, outer, tracks), stays: path.map((i, r) => (r && halts[r] ? dwellAt(s, i, p) : 0)), times: path.map((i, r) => (r + 1 < path.length ? runTime(line, s, i, path[r + 1], p) : 0)), quad: path.map((i, r) => r + 1 < path.length && tracks.quad(i, path[r + 1])) };
};

function place(s: Service, { n, first, last, path, halts, fast, outer, lanes, stays, times, quad }: ReturnType<typeof wayOf>, idx: number, dir: Dir, start: number, others: Kept[], tracks: Tracks, sidings: Set<number>, p: Params, fixed = false, empty = false, /** 對向的車佔用單線的時間 */ rails: Rail[] = [], /** 各區間屬於哪一段單線 */ blocks: number[] = []) {
  /** 可以停下來等的地方；回送中的預備車能在任何車站等前車，但不佔用袋狀軌 */
  const canWait = (i: number, stops: boolean) => (empty ? !sidings.has(i) : stops || (sidings.has(i) && tracks.has(i)));
  const hold = new Array<number>(n).fill(0), near = p.headway;
  let bad = 0, back = 0;
  const run: Stop[] = [], was = [{ t: start, bad: 0 }]; // was：到各站時的時刻與撞線數。多等之後只重算那一站以後
  const given = new Set<number>();
  // 【最多重試 80 次】最後一次不再多等，撞線照實記下，每一班都開完全程
  simulate: for (let guard = 1; guard <= 80; guard++) {
    run.length = back;
    let { t } = was[back];
    bad = was[back].bad;
    for (let r = back; ; r++) {
      const i = path[r], j = path[r + 1], stops = halts[r];
      if (i === last) { run.push({ i, arr: t, dep: t + (s.mate && dir < 0 ? FLIP : s.link && dir < 0 ? stays[r] : 0), stops }); break; } // 直通車在跨線的站停一下，才開進另一條線
      const arr = t, dep = t + stays[r] + hold[i];
      const next = dep + times[r];
      const me = { arr: i === first ? dep : arr, dep, next, stops: halts[r + 1], fast, lanes, end: j === last };
      run.push({ i, arr: me.arr, dep, stops });
      for (let x = 0; x < others.length; x++) {
        const b = others[x];
        // 前後都離得夠遠的車佔大多數，先用時刻快速略過；其他的才交給 clash 仔細看
        if (!quad[r] || (lanes && b.lanes ? lanes[i] === b.lanes[i] : b.fast === fast)) {
          const w = b.when, e = dep - w[i * 2 + 1], d = e > -HALF && e <= HALF ? e : wrap(e), q = next - w[j * 2] - (e - d);
          if (d >= near ? q >= near && q - (w[j * 2 + 1] - w[j * 2]) >= p.platformClear : d <= -near && q <= -near) continue;
        }
        const c = clash(me, b, i, j, tracks, p);
        if (!c) continue;
        const key = x * n + i;
        if (guard < 80 && !given.has(key)) {
          if (c.ahead) {
            // 前車在前：在本站多等一下即可
            // 空車經過袋狀軌時不能停在那裡，匯入分岔站前是袋狀軌時也一樣，退到前一站等
            let w = r;
            if (empty || c.join) while (w && sidings.has(path[w])) w--;
            const k = path[w];
            if (canWait(k, run[w].stops) && !(fixed && k === first) && hold[k] + c.need <= p.maxHold) { hold[k] += c.need; back = w; continue simulate; }
          } else {
            // 後車追上：退回最近的待避站讓它先走
            for (let z = r; z > 0; z--) {
              const k = path[z], mine = run[z], theirs = b.at[k];
              if (!theirs) break;
              if (tracks.lets(k, theirs.stops) && canWait(k, mine.stops) && (!s.yields || s.yields.includes(k))) {
                const need = wrap(theirs.dep - mine.dep) + p.headway;
                if (need > 0 && hold[k] + need <= p.maxHold) {
                  hold[k] += need;
                  for (const m of path.slice(z + 1)) hold[m] = 0;
                  back = z;
                  continue simulate;
                }
              }
            }
          }
          given.add(key);
        }
        bad++;
      }
      if (rails.length) {
        // 單線：開到這一段的盡頭才知道佔用多久。對向的車還沒離開，就退到這一段外面、最近一個有停的站等
        const k0 = blocks[tracks.sec(i, j)], ends = k0 >= 0 && (j === last || blocks[tracks.sec(j, path[r + 2])] !== k0);
        let e = r;
        while (ends && e && blocks[tracks.sec(path[e - 1], path[e])] === k0) e--;
        const need = ends ? railWait(rails, k0, run[e].dep, next, p) : 0;
        if (need && guard < 80 && !given.has(-1 - i)) {
          let w = e;
          while (w && !canWait(path[w], halts[w])) w--;
          const k = path[w];
          if (canWait(k, halts[w]) && !(fixed && k === first) && hold[k] + need <= p.maxHold) { hold[k] += need; back = w; continue simulate; }
          given.add(-1 - i);
        }
        if (need) bad++;
      }
      t = next;
      was[r + 1] = { t, bad };
    }
    break;
  }
  return { train: kept({ service: idx, dir, run, fast, ...(outer && { outer, lanes }), ...(thru(s) && { link: true as const }) }, n), bad, hold: hold.reduce((a, b) => a + b, 0) };
}

/** 【個別班次可挪動的秒數】由近到遠 */
const FLEX = [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75, 90, -90];

/**
 * 直通車在這條線上的時刻由另一條線決定。leave：幾點以後可以從跨線的站開出；come：最晚幾點要到；slack：最多可以多等幾秒。
 * first：直通車最先排，本線的車配合它；否則照平常的順序，直通車自己找空隙。
 */
export interface Pin { leave: number[]; come: number[]; slack: number; first: boolean; /** 只粗排一次，用來比較 */ quick?: boolean }

/** 自動排班：停站少的先排，其他車種挑衝突最少、等待最短的發車時刻 */
export function buildTrains(line: Line, plan: Plan, p: Params, fixed: Train[] = [], pin?: Pin): Train[] {
  if (line.single) return buildSingle(line, plan, p);
  // 慢車先不借用袋狀軌等快車，蓋了袋狀軌就不會無故改動班表，也能拿來停預備車。排不開才借
  const own = turned(line, plan);
  const done = (l: Train[]) => settle(line, plan, joinUp(plan, l), p, fixed);
  if (Object.entries(plan.hardware.points).some(([k, v]) => v === 'siding' && !own.has(+k + 0.5))) { const b = build(line, plan, p, 0, fixed, true, pin); if (!b.bad) return done(b.trains); }
  let best = build(line, plan, p, 0, fixed, false, pin);
  // 袋狀軌排不開時，連另一個方向的發車時刻也一起換
  for (let v = 1; v < TURNS && best.jam && !pin?.quick; v++) { const b = build(line, plan, p, v / TURNS, fixed, false, pin); if (b.bad < best.bad) best = b; }
  return done(best.trains);
}
/** 交叉橫渡線：全部排好後，知道每班車停多久，再逐班選不擋到別人的走法 */
function settle(line: Line, plan: Plan, trains: Train[], p: Params, fixed: Train[] = []): Train[] {
  if (!trains.some((t) => flexible(line, plan.hardware, t))) return trains;
  const all = [...trains, ...fixed], links = rotate(line, plan, all, p), use = (t: Train, k: number) => usesOf(line, plan, t, k, p, links[k].next === null ? undefined : links[k].wait);
  const uses = all.map(use);
  for (let round = 0, moved = true; moved && round < 4; round++) {
    moved = false;
    for (let k = 0; k < trains.length; k++) {
      let low = Infinity, pick = all[k], best = uses[k];
      for (const t of ways(line, plan.hardware, all[k])) {
        const u = use(t, k), cost = u.reduce((a, q) => a + uses.reduce((n, l, j) => n + (j === k ? 0 : l.filter((v) => overlap(q, v)).length), 0) + all.filter((o, j) => j !== k && blocks(q, o, p)).length, 0);
        if (cost < low) { low = cost; pick = t; best = u; }
      }
      if (pick !== all[k]) { all[k] = pick; uses[k] = best; moved = true; }
    }
  }
  return all.slice(0, trains.length);
}
const TURNS = 12; // 【袋狀軌排不開時，最多換幾種起點】

/** lean：在側線掉頭的車種，第一個方向從一個間隔的哪裡開始試；fixed：另一個方向已經排好、不能再動的列車，不會放進結果 */
function build(line: Line, plan: Plan, p: Params, lean: number, fixed: Train[], spare = false, pin?: Pin): { trains: Train[]; bad: number; jam: boolean } {
  let bad = 0, jam = false;
  const x = expand(line, plan, spare);
  const all: Train[] = [...fixed], uses: Use[] = fixed.flatMap((t) => usesOf(line, plan, t, 0, p));
  /** 在側線掉頭的站：佔用時間要看實際接哪一班，所以兩個方向都排好才檢查得出來 */
  const held = (s: Service) => ([['from', s.from, -1], ['to', s.to, 1]] as const).filter(([side, i]) => { if ((thru(s) && side === 'from') || loops(line, s)) return false; const t = turnAt(line, plan.hardware, i, side, side === 'from' ? s.to : s.from); return t && t.kind !== 'free'; }).map(([, i, dir]) => ({ i, dir: dir as Dir }));
  const back = (t: Train): Train => ({ service: t.service, dir: t.dir, ...(plan.hardware.quad.length && { fast: t.fast }), ...(t.outer && { outer: t.outer }), ...(t.link && { link: t.link }), run: t.run.map((r) => ({ ...r, i: x.real[r.i] })) });
  // 尖峰方向先排，回程再配合到站時刻
  const lead = fixed.length ? -fixed[0].dir : line.first ?? line.peakDir, second = (dir: Dir) => dir !== lead || fixed.length > 0;
  for (const dir of [lead, -lead] as Dir[]) {
    const placed: Kept[] = [], mono = line.mono && blocksOf(line, plan.hardware.passing), rails = mono ? all.flatMap((t, k) => (t.dir === dir ? [] : railsOf(line, t, k, p, mono))) : [];
    const order = plan.services.map((s, k) => ({ s, k }))
      .sort((a, b) => (pin?.first ? Number(!!b.s.link) - Number(!!a.s.link) : second(dir) ? Number(!!b.s.mate) - Number(!!a.s.mate) : 0) || b.s.skip.length - a.s.skip.length || hops(line, b.s.from, b.s.to) - hops(line, a.s.from, a.s.to) || (a.s.id < b.s.id ? -1 : 1));
    for (const { s, k } of order) {
      // 接成同一班的車：另一半先排好了，就照它到站或開出的時刻
      const kin1 = s.mate ? all.filter((t) => t.dir !== dir && plan.services[t.service]?.id === s.mate) : [], own = kin1.length ? { leave: kin1.map((t) => t.run.at(-1)!.arr + FLIP).map((t) => t % HOUR).sort((a, b) => a - b), come: kin1.map((t) => t.run[0].dep - FLIP), slack: SLACK } : undefined;
      const pinned = s.link ? pin : own, ride = pinned && dir < 0 ? tripTime(x.line, x.services[k], p) : 0, times = pinned ? (dir > 0 ? pinned.leave : pinned.come.map((t) => (((t - ride) % HOUR) + HOUR) % HOUR)) : s.departs[dirIndex(dir)], h = evenGap(times);
      /** 直通車可以晚一點離開跨線的站，或早一點到 */
      const slack = pinned ? Array.from({ length: Math.floor(pinned.slack / 15) + 1 }, (_, n) => n * 15 * dir) : [0];
      if (!times.length) continue;
      // 等間隔的班表可從頭試到一個間隔；不等間隔的只前後移動 5 分鐘內，離原時刻近的優先
      const step = h ? Math.max(15, Math.round(h / 24)) : 15;
      const offsets = !s.auto || pinned ? [0] : h ? Array.from({ length: Math.ceil(h / step) }, (_, x) => x * step)
        : Array.from({ length: 41 }, (_, x) => (x % 2 ? 1 : -1) * Math.ceil(x / 2) * step);
      const spots = held(s);
      if (lean && dir === lead && s.auto && spots.length) offsets.push(...offsets.splice(0, Math.floor(lean * offsets.length)));
      type Group = { group: Kept[]; real: Train[]; uses: Use[]; score: number; jam: number };
      /** 側線的空窗：上一班離開後、下一班進來前。尖峰方向已經排好，依它推算回程幾點可以發車、幾點可以到站 */
      const start = dir > 0 ? s.from : s.to, stop = dir > 0 ? s.to : s.from, backA = backAt(line, plan.hardware, start, -dir as Dir, p, stop), backB = backAt(line, plan.hardware, stop, dir, p, start), isHeld = (i: number) => second(dir) && spots.some((v) => v.i === i);
      const sorted = (l: number[]) => l.map((v) => ((v % HOUR) + HOUR) % HOUR).sort((a, b) => a - b);
      const come = isHeld(start) ? sorted(all.filter((t) => t.dir !== dir && !leaves(t) && t.run.at(-1)!.i === start).map((t) => t.run.at(-1)!.arr)) : [], leave = isHeld(stop) ? sorted(all.filter((t) => t.dir !== dir && !enters(t) && t.run[0].i === stop).map((t) => t.run[0].dep)) : [];
      /** 時刻 v 落在第幾個空窗，lead 與 tail 是空窗兩端要留的秒數；都不在空窗裡時是 -1 */
      const slot = (l: number[], v: number, lead: number, tail: number) => l.findIndex((a, k) => (((v - a - lead) % HOUR) + HOUR) % HOUR <= (k + 1 < l.length ? l[k + 1] : l[0] + HOUR) - a - lead - tail);
      const slotA = (t: number) => (come.length ? slot(come, t, backA, -p.sidingClear) : 0), slotB = (t: number) => (leave.length ? slot(leave, t, -p.sidingClear, backB) : 0);
      // 其他車種已經用掉的空窗
      const kin = all.filter((t) => t.dir === dir), busyA = kin.filter((t) => !enters(t) && t.run[0].i === start).map((t) => slotA(t.run[0].dep)), busyB = kin.filter((t) => !leaves(t) && t.run.at(-1)!.i === stop).map((t) => slotB(t.run.at(-1)!.arr));
      /** 不在空窗裡，或和別的班次搶同一個空窗的次數 */
      const astray = (l: number[], busy: number[], v: number[]) => { const seen = new Set(busy); return l.length ? v.filter((x) => { const bad = x < 0 || seen.has(x); seen.add(x); return bad; }).length : 0; };
      const fork = trunkOf(line, s, order.slice(0, order.findIndex((q) => q.k === k)).map((q) => q.s)), rough = (real: Train[]) => (fork < 0 ? 0 : uneven([...kin, ...real], fork));
      /** 前面幾班都相同時，同一個時刻再放一次結果不變，直接沿用。next 是放了這一班之後，下一班試過的時刻 */
      interface Tried { r: ReturnType<typeof place>; t: Train; u: Use[]; bad: number; next: Map<number, Tried> }
      const root = new Map<number, Tried>(), way = wayOf(x.line, x.services[k], dir, x.tracks(dir), x.sidings, p);
      const tryAt = (start: number, group: Kept[], real: Train[], mine: Use[]): Tried => {
        const r = place(x.services[k], way, k, dir, start, [...placed, ...group], x.tracks(dir), x.sidings, p, !s.auto || (!!pinned && dir > 0), false, rails, mono);
        let t = back(r.train), u: Use[] = [], more = Infinity;
        for (const w of ways(line, plan.hardware, t)) {
          const v = usesOf(line, plan, w, 0, p);
          let n = 0;
          for (const a of v) {
            if (a.kind !== 'cross') { for (const l of [uses, mine]) for (const b of l) if (overlap(a, b)) n++; }
            else for (const l of [all, real]) for (const b of l) if (blocks(a, b, p)) n++;
          }
          if (n < more) { more = n; t = w; u = v; }
          if (!n) break;
        }
        let bad = r.bad + more;
        for (const l of [uses, mine]) for (const a of l) if (a.kind === 'cross' && blocks(a, t, p)) bad++;
        return { r, t, u, bad, next: new Map() };
      };
      /** 整組移動 o 秒；shifts 是個別班次可以再挪動的秒數 */
      const attempt = (o: number, shifts: number[], limit: number): Group | null => {
        const group: Kept[] = [], real: Train[] = [], mine: Use[] = [];
        let score = 0, jammed = 0, known = root;
        for (const t0 of times) {
          let pick: { r: Kept; t: Train; u: Use[]; cost: number; next: Map<number, Tried> } | null = null;
          for (const v of shifts) {
            const start = t0 + o + v;
            let g = known.get(start);
            if (!g) known.set(start, g = tryAt(start, group, real, mine));
            const { r, t, u, next } = g;
            let { bad } = g;
            if (ride && r.hold > -v) bad++; // 在路上等太久，趕不上開進另一條線的時刻
            const cost = bad * 100000 + r.hold + Math.abs(v);
            if (!pick || cost < pick.cost) pick = { r: r.train, t, u, cost, next };
            if (!bad) break;
          }
          group.push(pick!.r); real.push(pick!.t); mine.push(...pick!.u); known = pick!.next;
          score += pick!.cost;
          if (score >= limit) return null;
        }
        if (second(dir) && spots.length) {
          const now = [...all, ...real];
          jammed = crowded(line, plan, now.filter((t) => spots.some((v) => (t.run.at(-1)!.i === v.i && t.dir === v.dir) || (t.run[0].i === v.i && t.dir === -v.dir) || t.run.some((q) => !Number.isInteger(q.i) && q.dep > q.arr))), p);
          jammed += astray(come, busyA, real.map((t) => slotA(t.run[0].dep))) + astray(leave, busyB, real.map((t) => slotB(t.run.at(-1)!.arr)));
          score += 100000 * jammed;
          if (score >= limit) return null;
        }
        score += rough(real);
        if (score >= limit) return null;
        return { group, real, uses: mine, score, jam: jammed };
      };
      const follow = (o: number, limit: number): Group | null => {
        const used = new Set(busyA), taken = new Set(busyB);
        const group: Kept[] = [], real: Train[] = [], mine: Use[] = [], reach = Math.min(600, HOUR / times.length);
        const moves = [...Array.from({ length: Math.floor(reach / 30) * 2 + 1 }, (_, x) => (x % 2 ? 1 : -1) * Math.ceil(x / 2) * 30)];
        let score = 0;
        for (const t0 of times) {
          const want = t0 + o, exact = come.map((a) => wrap(a + backA - want)).filter((v) => Math.abs(v) <= reach);
          let pick: { r: Kept; t: Train; u: Use[]; cost: number; a: number; b: number } | null = null;
          for (const v of [...moves, ...exact].sort((a, b) => Math.abs(a) - Math.abs(b))) {
            const a = slotA(want + v);
            if (come.length && (a < 0 || used.has(a))) continue;
            const g = place(x.services[k], way, k, dir, want + v, [...placed, ...group], x.tracks(dir), x.sidings, p, false, false, rails, mono), t = back(g.train), b = slotB(t.run.at(-1)!.arr);
            const u = usesOf(line, plan, t, 0, p), fail = g.bad + (leave.length && (b < 0 || taken.has(b)) ? 1 : 0) + [...uses, ...mine].filter((c) => u.some((q) => overlap(q, c)) || blocks(c, t, p)).length + [...all, ...real].filter((c) => u.some((q) => blocks(q, c, p))).length;
            const cost = fail * 100000 + g.hold + Math.abs(v);
            if (!pick || cost < pick.cost) pick = { r: g.train, t, u, cost, a, b };
            if (!fail) break;
          }
          if (!pick) return null;
          used.add(pick.a); taken.add(pick.b);
          group.push(pick.r); real.push(pick.t); mine.push(...pick.u); score += pick.cost;
          if (score >= limit) return null;
        }
        const now = [...all, ...real], jammed = crowded(line, plan, now.filter((t) => spots.some((v) => (t.run.at(-1)!.i === v.i && t.dir === v.dir) || (t.run[0].i === v.i && t.dir === -v.dir) || t.run.some((q) => !Number.isInteger(q.i) && q.dep > q.arr))), p);
        score += jammed * 100000 + rough(real);
        return score < limit ? { group, real, uses: mine, score, jam: jammed } : null;
      };
      let best: Group | null = null;
      for (const o of offsets) {
        const g = attempt(o, slack, best?.score ?? Infinity);
        if (g) best = g;
        if (best?.score === 0) break;
      }
      // 班距不能互相整除時，整組移動錯不開，讓個別班次前後挪一點
      if (s.auto && !pinned && !pin?.quick && best!.score >= 100000) for (let n = 0; n < offsets.length && best!.score >= 100000; n += 2) best = attempt(offsets[n], FLEX, best!.score) ?? best;
      // 回程還是排不開：每一班各自配合袋狀軌裡那班車的到站時刻
      if (s.auto && !pinned && !pin?.quick && best!.jam) for (let n = 0; n < offsets.length && best!.score >= 100000; n += Math.ceil(offsets.length / 6)) best = follow(offsets[n], best!.score) ?? best;
      placed.push(...best!.group);
      all.push(...best!.real);
      uses.push(...best!.uses);
      bad += Math.floor(best!.score / 100000); jam ||= best!.jam > 0;
    }
  }
  return { trains: all.slice(fixed.length), bad, jam };
}

/** 這種車和已經排好的車種在哪一站分開走不同支線，之前共用幹線；沒有時是 -1 */
function trunkOf(line: Line, s: Service, others: Service[]) {
  const l = line.parent ? others.flatMap((o) => { const c = meetOf(line, s.to, o.to); return c !== s.to && c !== o.to && c > s.from && c > o.from ? [c] : []; }) : [];
  return l.length ? Math.min(...l) : -1;
}
/** 各支線的車在幹線上的班距有多不平均：旅客平均遇到的班距，比完全平均時多幾秒 */
function uneven(trains: Train[], fork: number) {
  const l = trains.flatMap((t) => { const c = t.run.find((r) => r.i === fork); return c && t.run.some((r) => r.i < fork) ? [((c.arr % HOUR) + HOUR) % HOUR] : []; }).sort((a, b) => a - b);
  return l.length ? Math.round(l.reduce((a, v, k) => a + ((k + 1 < l.length ? l[k + 1] : l[0] + HOUR) - v) ** 2, 0) / HOUR - HOUR / l.length) : 0;
}

/** 側線同時停兩班車，或有車進出不成對的次數 */
function crowded(line: Line, plan: Plan, list: Train[], p: Params) {
  const trains = settle(line, plan, list, p);
  const links = rotate(line, plan, trains, p), uses = trains.flatMap((t, k) => (links[k].next === null ? [] : usesOf(line, plan, t, k, p, links[k].wait)));
  let n = 0;
  uses.forEach((u, x) => { if (u.end - u.start > HOUR) n++; for (let y = x + 1; y < uses.length; y++) if (overlap(u, uses[y])) n++; });
  return n;
}

/** 在排好的列車之間插入一班；只能等前車，不能改動別人。撞線時回傳 null。起訖點可以是袋狀軌（.5） */
export function insertTrain(line: Line, plan: Plan, s: Service, idx: number, dir: Dir, t: number, trains: Train[], p: Params): Train | null {
  const x = expand(line, { ...plan, services: [s] }), others = trains.filter((o) => o.dir === dir);
  const placed = others.map((o) => kept({ ...o, run: o.run.map((c) => ({ ...c, i: x.real.indexOf(c.i) })), fast: !!o.fast, ...(o.outer && { lanes: lanesOf(o.run.map((c) => x.real.indexOf(c.i)), o.outer, x.tracks(dir)) }) }, x.line.stations.length));
  const r = place(x.services[0], wayOf(x.line, x.services[0], dir, x.tracks(dir), x.sidings, p), idx, dir, t, placed, x.tracks(dir), x.sidings, p, true, true);
  if (r.bad) return null;
  const train: Train = { service: idx, dir, fast: r.train.fast, ...(r.train.outer && { outer: r.train.outer }), run: r.train.run.map((c) => ({ ...c, i: x.real[c.i] })) };
  return checkTrains(line, plan, [...others, train], p, others.length).length ? null : train;
}

/** 檢查整份班表；同一對列車只回報第一個問題。focus：只檢查這一班和其他車的前後關係 */
export function checkTrains(line: Line, plan: Plan, trains: Train[], p: Params, focus?: number): Conflict[] {
  if (line.single) return checkSingle(line, plan, trains, p);
  const tracksBy = byDir(line, (dir) => tracksOf(line, plan, null, new Set(), dir));
  const placed: Placed[] = trains.map((t) => { const at: (Stop | undefined)[] = []; t.run.forEach((r) => (at[r.i] = r)); return { ...t, at, fast: !!t.fast, ...(t.outer && { lanes: lanesOf(t.run.map((r) => r.i), t.outer, tracksBy(t.dir)) }) }; });
  const out: Conflict[] = [];
  for (let x = 0; x < placed.length; x++) for (let y = x + 1; y < placed.length; y++) {
    const a = placed[x], b = placed[y];
    if (a.dir !== b.dir || (focus !== undefined && x !== focus && y !== focus)) continue;
    const tracks = tracksBy(a.dir);
    for (let k = 0; k < a.run.length - 1; k++) {
      const { i, arr, dep } = a.run[k], j = a.run[k + 1].i, next = a.run[k + 1].arr;
      let c = clash({ arr, dep, next, stops: a.run[k + 1].stops, fast: a.fast, lanes: a.lanes, end: k === a.run.length - 2 }, b, i, j, tracks, p);
      if (!c && b.at[i] && b.at[j]) {
        const r = clash({ arr: b.at[i]!.arr, dep: b.at[i]!.dep, next: b.at[j]!.arr, stops: b.at[j]!.stops, fast: b.fast, lanes: b.lanes }, a, i, j, tracks, p);
        if (r?.kind === 'platform') c = r;
      } else if (!c && joins(b, i, j, tracks, k === a.run.length - 2) && !parted(a, b, i, j, tracks, false)) {
        const v = b.at[j]!, r = merge({ next: v.arr, stops: v.stops }, a, j, tracks, p);
        if (r?.kind === 'platform') c = r;
      }
      // 在沒有待避線的站被超車
      if (!c && b.at[i] && k > 0 && !(tracks.bay(i) && (b.run[0].i === i || b.run.at(-1)!.i === i))) { // 停在專用折返月台的車不擋路
        const o = b.at[i]!, da = wrap(arr - o.arr), dd = da + (dep - arr) - (o.dep - o.arr), h = a.run[k - 1].i;
        const own = apart(a, b, h, i, tracks) && apart(a, b, i, j, tracks); // 各走各的軌道
        if (da * dd < 0 && !own && !tracks.lets(i, da > 0 ? a.run[k].stops : b.at[i]!.stops)) c = { kind: 'overtake', ahead: false, need: 0, short: p.headway, frac: 0 };
      }
      if (c) {
        const t = dep + c.frac * (next - dep), ka = kmAt(line, i), kb = kmAt(line, j), up = a.dir > 0 ? 0 : 1;
        out.push({ kind: c.kind, dir: a.dir, a: x, b: y, time: ((t % HOUR) + HOUR) % HOUR, km: ka + c.frac * (kb - ka), at: sidesOf(line, i)[up], to: sidesOf(line, j)[1 - up], short: Math.round(c.short) });
        break;
      }
    }
  }
  if (focus !== undefined) return out;
  if (line.mono) out.push(...checkMono(line, trains, p, blocksOf(line, plan.hardware.passing)));
  // 折返與袋狀軌
  const links = rotate(line, plan, trains, p), uses = trains.flatMap((t, k) => usesOf(line, plan, t, k, p, links[k].next === null ? undefined : links[k].wait));
  const add = (u: Use, b: number, kind: 'turn' | 'siding' | 'loop', short: number) => out.push({
    kind, dir: u.dir, a: u.train, b, time: ((u.start % HOUR) + HOUR) % HOUR, km: kmAt(line, u.at), at: sidesOf(line, u.at)[0], to: sidesOf(line, u.at)[1], short: Math.round(short),
  });
  // 側線只停一班：開進去的車要有下一班可接，開出來的班次也要有車
  const side = (t: Train, start: boolean) => { if ((start ? enters(t) : leaves(t)) || circles(line, t)) return false; const i = start ? t.run[0].i : t.run.at(-1)!.i, d = start ? -t.dir : t.dir, turn = turnAt(line, plan.hardware, i, d > 0 ? 'to' : 'from', start ? t.run.at(-1)!.i : t.run[0].i); return !!turn && turn.kind !== 'free'; };
  const odd = (k: number, kind: 'stay' | 'empty', at: Stop) => out.push({ kind, dir: trains[k].dir, a: k, b: k, time: ((at.arr % HOUR) + HOUR) % HOUR, km: kmAt(line, at.i), at: at.i, to: at.i, short: 0 });
  links.forEach((l, k) => { if ((l.next === null || l.wait - p.sidingClear > HOUR) && side(trains[k], false)) odd(k, 'stay', trains[k].run.at(-1)!); });
  for (const k of unfed(trains, links)) if (side(trains[k], true)) odd(k, 'empty', trains[k].run[0]);
  uses.forEach((u, x) => {
    for (let y = x + 1; y < uses.length; y++) { const v = overlap(u, uses[y]); if (v) add(u, uses[y].train, u.kind === 'loop' ? 'loop' : 'siding', v); }
    trains.forEach((t, b) => { const v = b === u.train ? 0 : blocks(u, t, p); if (v) add(u, b, 'turn', v); });
  });
  return out;
}

export interface Meeting { from: number; to: number; names: (plan: Plan) => string[] }
/** 快慢車在多月台同時開門、來得及換車的時段，每小時重複 */
export function meetings(trains: Train[], i: number, p: Params): Meeting[] {
  const at = trains.flatMap((t) => { const c = t.run.find((r) => r.i === i && r.stops && r.dep > r.arr); return c ? [{ t, c }] : []; });
  const out: Meeting[] = [];
  at.forEach((a, x) => at.slice(x + 1).forEach((b) => {
    if (a.t.dir !== b.t.dir || a.t.service === b.t.service) return;
    const d = wrap(b.c.arr - a.c.arr), start = Math.max(0, d), both = Math.min(a.c.dep - a.c.arr, d + b.c.dep - b.c.arr) - start;
    if (both >= p.sameTime) out.push({ from: a.c.arr + start, to: a.c.arr + start + both, names: (plan) => [a, b].map((v) => plan.services[v.t.service].name) });
  }));
  return out;
}

/**
 * 需要的車輛數：所有班次的行駛與折返時間加總，除以一小時。
 * 兩個方向班數不同時，差額視為空車回送。端點等待下一班的時間不計。
 * 直通車在跨線的站不掉頭，只算停車的時間；兩條線各算自己這一半。
 */
export const fleetSize = (line: Line, plan: Plan, trains: Train[], p: Params) => fleetBy(line, plan, trains, p).reduce((a, b) => a + b, 0);
/** 各車種需要的車輛數；列車長度可以不同的路線，算的是幾節 */
export function fleetBy(line: Line, plan: Plan, trains: Train[], p: Params): number[] {
  if (line.single) {
    // 單線：車要在端點等對向的車開走，照實際接續的時間算。不同車種可以接續，所以合起來才進位
    const links = rotate(line, plan, trains, p), back = (t: Train) => backAt(line, plan.hardware, t.run.at(-1)!.i, t.dir, p, t.run[0].i);
    let sum = 0;
    return plan.services.map((_, k) => { const old = Math.ceil(sum - 1e-9); sum += trains.reduce((a, t, x) => a + (t.service === k ? t.run.at(-1)!.arr - t.run[0].dep + (links[x].next === null ? back(t) : links[x].wait) : 0), 0) / HOUR; return Math.ceil(sum - 1e-9) - old; });
  }
  const laps = line.ring ? rotate(line, plan, trains, p) : [], /** 接成同一班的兩半合起來才進位 */ halves = new Map<string, number>();
  return plan.services.map((s, k) => {
    const runs = ([1, -1] as Dir[]).map((dir) => trains.filter((t) => t.service === k && t.dir === dir).map((t) => (t.link ? t.run.at(-1)!.dep : t.run.at(-1)!.arr) - t.run[0].dep));
    // 一直繞的車不掉頭，只算在剪開的那一站停多久
    if (loops(line, s)) return Math.ceil(trains.reduce((a, t, x) => a + (t.service === k ? t.run.at(-1)!.arr - t.run[0].dep + laps[x].wait : 0), 0) / HOUR - 1e-9);
    const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
    const [a, b] = runs, n = Math.max(a.length, b.length);
    if (!n) return 0;
    const ta = mean(a.length ? a : b), tb = mean(b.length ? b : a);
    const need = (n * (ta + tb + backAt(line, plan.hardware, s.to, 1, p, s.from) + (thru(s) ? 0 : backAt(line, plan.hardware, s.from, -1, p, s.to)))) / HOUR, first = s.mate !== undefined ? halves.get(s.mate) : undefined;
    if (s.mate) halves.set(s.id, need);
    const count = first === undefined ? Math.ceil(need - 1e-9) : Math.ceil(first + need - 1e-9) - Math.ceil(first - 1e-9);
    if (!line.cars) return count;
    // 加掛的那幾節只在一段路上來回，在加掛的站等下一班車
    const j = joinedOf(s), part = (dir: Dir) => { const l = trains.filter((t) => t.service === k && t.dir === dir).map((t) => { const [a, b] = j!.map((i) => t.run.find((r) => r.i === i)!); return Math.abs(b.arr - a.arr); }); return l.length ? mean(l) : 0; };
    return count * carsOf(line, s) + (j && s.couple ? Math.ceil((n * (part(1) + part(-1) + 2 * p.quickTurn)) / HOUR - 1e-9) * s.couple.cars : 0);
  });
}
