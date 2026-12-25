import type { LineDef } from '../data/line.ts';
import type { SurgeEvent } from '../data/events.ts';
import { evaluate } from './evaluate.ts';
import { eventLine, eventPeriod, eventPlan } from './day.ts';
import { missingTurns } from './hardware.ts';
import { paramsOf } from './params.ts';
import { BOARD, park, prepare, soonest, usual as usualOrder, type SurgeBase } from './surge.ts';
import type { Plan, Result } from './types.ts';

/**
 * 有一段不能通車的事件。那段時間改開事件自己的固定班表，不看玩家的班表；
 * 預備車是玩家平常在那個時段省下的組數，所以平常排得越好，這時能派的越多。
 * usual 是平常班表在那個時段的結果。設備不夠時 base 是 null，halt 說明要補什麼。
 */
export function prepareCut(def: LineDef, event: SurgeEvent, p: Plan, usual: Result): { base: SurgeBase | null; halt: string | null } {
  const plan = eventPlan(p, event), line = eventLine(def.lineAt(event.hour), event), name = (i: number) => line.stations[i].name;
  const lack = missingTurns(line, plan)[0];
  if (lack) return { base: null, halt: `${name(lack.station)}現在不能掉頭，列車開不過來。多月台旁邊要有橫渡線。` };
  const r = evaluate(line, def.levelOf(eventPeriod(event)), plan, paramsOf(line));
  if (r.conflicts.length) return { base: null, halt: `掉頭的車在${name(Math.min(r.conflicts[0].at, r.conflicts[0].to) | 0)}附近互相擋到。把橫渡線改成交叉的就行。` };
  const base = prepare(line, event, plan, r, def.level.fleet - usual.fleet + r.fleet);
  // 固定班表開得出來，預備車卻可能找不到空檔掉頭，例如橫渡線只有單向；那樣怎麼排都過不了關
  const reach = (id: string) => soonest(base, { ...park(base), [id]: 1 }, [], usualOrder(base, id), BOARD);
  if (base.reserve > 0 && !base.yards.some((y) => !y.busy && reach(y.id))) return { base: null, halt: `預備車在${name(event.cut!.i)}沒有空檔掉頭。把${name(event.cut!.i)}到${name(event.cut!.i + 1)}的橫渡線蓋成交叉的就行。` };
  return { base, halt: null };
}
