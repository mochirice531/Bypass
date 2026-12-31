import type { SurgeEvent } from '../data/events.ts';
import { crowdest, doom, most, type SurgeBase, type Yard } from '../core/surge.ts';
import { holder, sectionOf } from '../core/turns.ts';
import type { Surge } from './useSurge.ts';

export const two = (v: number) => String(v).padStart(2, '0');
export const eventClock = (e: SurgeEvent, t: number) => { const m = Math.floor(t / 60); return `${e.hour + Math.floor(m / 60)}:${two(m % 60)}`; };
export const spot = (b: SurgeBase, i: number) => b.line.stations[i].name;
export const label = (b: SurgeBase, y: Yard) => (y.kind === 'depot' ? `${spot(b, y.at)}機廠` : y.kind === 'tail' ? `${spot(b, y.at)}尾軌` : `${spot(b, Math.floor(y.at))}旁袋狀軌`);
/** 故障點和人最多的車站之間，停得下預備車的袋狀軌 */
export const refuge = (b: SurgeBase) => { const k = b.event.block; return k ? b.yards.filter((y) => y.kind === 'siding' && !y.busy && (y.at - k.i) * k.dir > 0 && (b.event.place - y.at) * k.dir > 0) : []; };
/** 超過上限多久才算失敗，例如「3 分鐘」「2 分半」 */
export const graceText = (e: Pick<SurgeEvent, 'grace'>) => { const m = Math.floor(e.grace / 60); return e.grace % 60 ? `${m} 分半` : `${m} 分鐘`; };
/** 倒數以 10 秒為單位，數字才不會跳得看不清楚 */
const countdown = (sec: number) => { const s = Math.ceil(sec / 10) * 10, m = Math.floor(s / 60); return m ? `${m} 分${s % 60 ? ` ${s % 60} 秒` : '鐘'}` : `${s} 秒`; };
/** 疏運時狀態列上的一句話 */
export function runText({ base, out, xs, note, phase, warned }: Pick<Surge, 'base' | 'out' | 'xs' | 'note' | 'phase' | 'warned'>, t: number, far = false, ways?: [string, string]) {
  const e = base.event, c = crowdest(base, out, t), over = c.v > e.limit;
  let text = '';
  const many = new Set(e.waves.map((w) => w.i)).size > 1, soon = [...e.waves].sort((a, b) => a.from - b.from), next = soon.find((w) => w.from > t);
  /** 人潮在哪一站、幾分開始；只有一站時不必說站名 */
  const at = (w: (typeof soon)[number]) => `${eventClock(e, w.from)} ${many ? `${spot(base, w.i)}開始湧入` : e.cut ? '第一批人到站' : '開始湧入人潮'}`;
  const k = e.block, sect = base.turns && k && sectionOf(base.line, base.plan, k.i), k1 = k && `${eventClock(e, k.to)} 通車`;
  if (e.single && phase === 'plan') text = note?.text ?? `${eventClock(e, k!.from)} 會壞掉一股軌道。先選一種放法，按「開始」；壞掉的那一刻會暫停，還能再換。`;
  else if (k && phase === 'plan') text = note?.text ?? (xs.length ? `上次派的 ${xs.length} 組還留著，可以調整後再開始。` : `隨時可能故障。先把預備車停到${refuge(base).map((y) => label(base, y)).join('或') || '近一點的地方'}，再按「開始」。`);
  else if (phase === 'plan') text = note?.text ?? (far && xs.length ? '照目前的安排載不完，剩下的預備車又停得太遠。先按「＋」把車停到近一點的地方。' : far ? `預備車停得太遠，趕不到。先按「＋」把車停到近一點的地方。${e.tip}` : xs.length || base.added ? `排了 ${xs.length} 組${base.added ? `，加上臨時班表多開的，共用 ${xs.length + base.added} 組` : ''}。按「開始」後還是可以暫停、加派或調整。` : `${next && next === soon[0] ? at(next) : '人潮已經開始湧入'}。${e.tip}`);
  else if (note && t >= note.t && t < note.t + (warned ? 60 : 180)) text = note.text;
  else if (over) { const d = doom(base, out, t)!; text = `${spot(base, d.i)}月台超過上限，再 ${countdown(d.left)}就失敗！`; }
  else if (c.v > e.limit * 0.7) text = `${spot(base, c.i)}月台快滿了。`;
  else if (sect && k && t >= k.from && t < k.to) { const d = holder(base.trains, sect.a!, sect.z!, t); text = `${k1}。${d ? `現在放行：${ways?.[d > 0 ? 0 : 1] ?? `往${spot(base, d > 0 ? base.line.stations.length - 1 : 0)}`}。` : '等區段淨空，再換另一個方向。'}`; }
  else if (k && t < k.to) text = t < k.from ? '列車正常行駛中。' : xs.length ? `搶修中，${k1}。${xs.length < most(base) ? '要不要再派一組？' : '預備車都排好了，看著月台。'}` : `搶修中，${k1}。${e.tip}`;
  else if (k && t < k.to + 600) text = '已經通車，後面的車會一班接一班進站。';
  else if (next && next === soon[0]) text = `${at(next)}。${e.tip}`;
  else if (next && (xs.length || !e.cue)) text = `${eventClock(e, next.from)} ${many ? `${spot(base, next.i)}` : ''}還有下一波人潮${xs.length < most(base) ? '，記得留車' : ''}。`;
  else if (t > Math.max(...e.waves.map((w) => w.to))) text = '人潮都到了，把月台上的人載完就完成。';
  else if (xs.length >= most(base)) text = '預備車都排好了，看著月台。';
  else text = (e.cue ?? ['人潮湧入中。看著月台，決定何時派出預備車。', '看著月台，決定要不要再派一組。'])[xs.length ? 1 : 0];
  return { text, over };
}
