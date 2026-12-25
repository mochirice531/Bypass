import { hops } from './route.ts';
import { crowdest, fullOf, most, places, remaining, type Dispatch, type Outcome, type Parking, type SurgeBase } from './surge.ts';

/** 疏運途中的一則回報：預備車離開散場站時載走幾人、哪一站的月台清空了 */
export interface News { t: number; text: string; more: string; good: boolean }

type Cleared = { i: number; t: number; names?: string[] };
/** 【載滿】載到上限的幾成，算派得正好；【很空】低於幾成時說還有空位。只說事實，不說該提早或延後，因為往兩個方向散場時，正確的派法也坐不滿 */
export const FILL = { good: 0.9, low: 0.5 };
/** 【月台清空】只剩幾人以內 */
const near = (v: number) => (Math.round(v / 10) * 10).toLocaleString('en-US');

/** 依時間排好的全部回報。只看結果，不影響計算 */
export function news(b: SurgeBase, xs: Dispatch[], o: Outcome): News[] {
  const name = (i: number) => b.line.stations[i].name, at = places(b.event), full = fullOf(b), out: News[] = [], used = new Set<number>(), namesOf = (q: Cleared) => q.names ?? [name(q.i)];
  for (const t of o.trips) {
    if (!t.of || t.of.leg !== t.of.x.legs.length - 1) continue;
    // 離開最後一個散場站時才算載完
    const c = t.train.run.filter((q, r) => q.stops && at.includes(q.i) && r < t.train.run.length - 1).at(-1);
    if (!c) continue;
    const time = c.dep + t.offset, load = t.loads[c.i] / full, left = o.platform(c.i, time + 1), k = xs.indexOf(t.of.x) + 1;
    const gone = o.clears.filter((q) => Math.abs(q.t - time) < 20);
    gone.forEach((q) => used.add(q.i));
    out.push({
      t: time, good: load >= FILL.good || gone.length > 0,
      text: `第 ${k} 組載走 ${near(t.carried)} 人`,
      more: gone.length ? `${gone.map((q) => name(q.i)).join('、')}月台清空了` : load >= FILL.good ? (left > b.event.limit * 0.3 ? `載滿了，${name(c.i)}還有 ${near(left)} 人` : '載滿了，派得正好') : load < FILL.low ? '車上還有很多空位' : '',
    });
  }
  // 同一班車接連清空幾站時，合成一則
  const rest: Cleared[] = o.clears.filter((q) => !used.has(q.i)).sort((p, q) => p.t - q.t);
  rest.forEach((q, k) => { if (k + 1 < rest.length && rest[k + 1].t - q.t < 180) rest[k + 1] = { ...rest[k + 1], names: [...namesOf(q), name(rest[k + 1].i)] }; else out.push({ t: q.t, text: `${namesOf(q).join('、')}月台清空了`, more: '', good: true }); });
  return out.sort((p, q) => p.t - q.t);
}

/** 【自動快轉】沒有事要做時放快幾倍；往後看幾秒確認月台安全；還有車可派時，月台低於上限的幾成才快轉，都派完時放寬 */
export const SKIM = { rate: 3, ahead: 180, busy: 0.35, sent: 0.6, reach: 4 };
/** 這一刻有沒有事要玩家看或決定。沒有時可以快轉 */
export function idle(b: SurgeBase, p: Parking, xs: Dispatch[], o: Outcome, t: number): boolean {
  const e = b.event, at = places(e), yards = b.yards.filter((y) => remaining(p, xs, y.id) > 0), left = xs.length < most(b) && yards.length > 0;
  // 故障發生前後都要看著
  if (e.block && t < e.block.to) return false;
  // 預備車停得遠、又還沒排夠時，要提早決定，不能替玩家把時間快轉掉
  if (left && xs.length < e.best && !yards.some((y) => at.some((i) => hops(b.line, y.at, i) <= SKIM.reach)) && t < Math.max(...e.waves.map((w) => w.peak))) return false;
  // 預備車正在散場站載客
  for (const x of o.trips) if (x.of) for (const c of x.train.run) if (c.stops && at.includes(c.i) && t > c.arr - 90 && t < c.dep + 60) return false;
  for (let k = 0; k <= SKIM.ahead; k += 30) if (crowdest(b, o, Math.min(e.end, t + k)).v > e.limit * (left ? SKIM.busy : SKIM.sent)) return false;
  return true;
}
