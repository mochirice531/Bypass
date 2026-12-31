import type { Plan, Result } from './types.ts';
import { advise, evaluate } from './evaluate.ts';
import { evaluateHour, evaluatePeriod, slotKey, type Slot } from './day.ts';
import { evaluateLinked, linkedKey, type Linked, type LinkJob } from './through.ts';
import { suggestTurns, type SurgeBase } from './surge.ts';
import { stagger } from './stagger.ts';
import { paramsOf } from './params.ts';
import { periodAt, type PeriodId } from '../data/periods.ts';
import { defineLine, type LineDef, type LineId } from '../data/line.ts';
import { tuned, tuneKey, type Tune } from './box.ts';
import { JUNCTIONS } from '../data/junctions.ts';
import { baseOf, LINES } from '../data/lines/index.ts';

/**
 * 計算班表與尋找建議用同一份程式，各開一個背景程序，互不等待。
 * line 是哪一條路線。slot：一整天的班表算其中一格；沒有 slot 時單獨算一份班表，例如疏運的臨時班表。
 */
export type Job = { id: number; line: LineId; plan: Plan; /** 沙盒調整過的條件；主線沒有 */ box?: Tune; /** 自製路線的資料 */ own?: LineDef['own']; /** 支線還沒接進來 */ part?: true } & ({ slot: Slot; /** 有直通車時，兩條線一起算 */ link?: LinkJob } | { period: PeriodId } | { period: PeriodId; advise: Result; points: number; hint: number[] } | { period: PeriodId; stagger: Result }) | { id: number; surge: SurgeBase };

/** 其他時段要從早尖峰的結果接著算，所以留著最近幾份 */
const kept = new Map<string, Result>();
function period(def: LineDef, p: Plan, id: PeriodId): Result {
  const key = def.id + (def.part ? '~' : '') + (def.own?.rev ?? '') + tuneKey(def.box) + slotKey(p, id), old = kept.get(key);
  if (old) return old;
  const r = evaluatePeriod(def, p, id, id === 'am' ? undefined : period(def, p, 'am'));
  kept.set(key, r);
  if (kept.size > 12) kept.delete(kept.keys().next().value!);
  return r;
}

/** 沙盒最近一次的條件。拉動拖桿時每一步都不同，只留最後一份 */
let last: { key: string; def: LineDef } | null = null;
function boxed(id: LineId, box: Tune, part = false): LineDef {
  const key = `${id}${part ? '~' : ''}${LINES[id]!.own?.rev ?? ''}${tuneKey(box)}`;
  if (last?.key !== key) last = { key, def: tuned(baseOf(id, !part), box) };
  return last.def;
}

/** 有直通車時一次算兩條線；從另一條線來要同一格時直接沿用 */
const pairs = new Map<string, Linked>();
function linked(line: LineId, plan: Plan, slot: Slot, job: LinkJob): Linked {
  // 一律從第一條線算起，兩條線來要時才會是同一個代號
  const [first] = JUNCTIONS.find((j) => j.id === job.junction)!.lines;
  if (line !== first) { const { result, twin, stat } = linked(first, job.other, slot, { ...job, other: plan }); return { result: twin, twin: result, stat }; }
  const key = linkedKey(line, plan, slot, job), old = pairs.get(key);
  if (old) return old;
  const am = slot === 'am' ? undefined : linked(line, plan, typeof slot === 'string' ? 'am' : periodAt(slot).id, job);
  const r = evaluateLinked(line, plan, slot, job, am);
  pairs.set(key, r);
  if (pairs.size > 24) pairs.delete(pairs.keys().next().value!);
  return r;
}

self.onmessage = (e: MessageEvent<Job>) => {
  const m = e.data;
  if ('surge' in m) { self.postMessage({ id: m.id, found: suggestTurns(m.surge) }); return; }
  if (m.own && LINES[m.line]?.own?.rev !== m.own.rev) LINES[m.line] = { ...defineLine(m.own.spec), own: m.own };
  const def = m.box ? boxed(m.line, m.box, m.part) : baseOf(m.line, !m.part);
  if ('slot' in m) {
    const { slot, plan } = m;
    if (m.link) { self.postMessage({ id: m.id, ...linked(m.line, plan, slot, m.link) }); return; }
    self.postMessage({ id: m.id, result: typeof slot === 'string' ? period(def, plan, slot) : evaluateHour(def, plan, slot, period(def, plan, periodAt(slot).id)) });
  } else {
    const line = def.lineOf(m.period), level = def.levelOf(m.period), p = paramsOf(line);
    if ('advise' in m) self.postMessage({ id: m.id, advice: advise({ ...line, first: m.advise.first ?? line.first }, level, m.plan, m.advise, p, m.points, m.hint) });
    else if ('stagger' in m) self.postMessage({ id: m.id, staggered: stagger({ ...line, first: m.stagger.first ?? line.first }, level, m.plan, m.stagger, p) });
    else self.postMessage({ id: m.id, result: evaluate(line, level, m.plan, p) });
  }
};
