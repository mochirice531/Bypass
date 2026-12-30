import { plainTune } from '../core/box.ts';
import type { Task } from '../core/task.ts';
import { perHour } from '../core/timetable.ts';
import type { Plan, Service } from '../core/types.ts';
import type { Template } from './line.ts';
import { baseOf } from './lines/index.ts';
import { AIRPORT, planFrom } from './lines/JO.ts';

type Own = 'R' | 'BL' | 'KK' | 'JO';
/** 開局的軌道不動，只換車種與班次 */
const plan = (id: Own, ...run: [Template, number, Partial<Service>?][]): Plan => { const def = baseOf(id); return { hardware: def.level.start.hardware, services: run.map(([t, n, o]) => ({ ...def.templates[t], id: t, ...o, departs: perHour(n) })) }; };
const make = (id: string, line: Own, title: string, text: string, tune: Partial<Task['tune']>, more: Pick<Task, 'needs' | 'limits' | 'answer'> & Partial<Task>): Task => ({ id, line, title, text, author: 'bypass', tune: { ...plainTune(baseOf(line)), ...tune }, start: baseOf(line).level.start, period: 'am', ...more });
const bare = { fund: 0, passing: true, services: false };
/**
 * 官方挑戰：和玩家出的題目用同一套格式。數字由試算訂出，主線最後一級的解法都過不了（tests/task.test.ts），要重新想。
 * 第一題學完新手教學就能玩，其他的完成那條線的基本目標後開放（src/ui/tasks.ts 的 opened）。
 */
export const TASKS: Task[] = [
  make('o-r1', 'R', '人多三成', '早上多了三成的人，卻沒有錢蓋東西，也不能多用車。', { people: 1.3, fleet: 28 }, { limits: bare, needs: [{ kind: 'crowd', max: 130 }, { kind: 'fleet', max: 27 }], answer: plan('R', ['short', 5, { from: 0, to: 21 }], ['full', 10]) }),
  make('o-r2', 'R', '淡水看夕陽', '傍晚湧向淡水的人變成四倍，快一點送他們到。', { stations: { 27: 4 } }, { period: 'pm', limits: bare, needs: [{ kind: 'crowd', max: 185 }, { kind: 'far', max: 34 }, { kind: 'fleet', max: 20 }], answer: plan('R', ['full', 6], ['express', 4]) }),
  make('o-bl1', 'BL', '南港搬來大公司', '昆陽到南港展覽館的人多三倍，車站卻不能加長。', { stations: { 20: 3, 22: 3 }, fleet: 30 }, { limits: bare, needs: [{ kind: 'crowd', max: 150 }, { kind: 'fleet', max: 30 }], answer: plan('BL', ['short', 15, { from: 4, to: 22 }], ['full', 6]) }),
  make('o-bl2', 'BL', '板南線也有快車', '不蓋待避線，快車要跑在哪個空檔？', {}, { limits: bare, needs: [{ kind: 'crowd', max: 150 }, { kind: 'far', max: 25.3 }, { kind: 'fleet', max: 28 }], answer: plan('BL', ['short', 8], ['full', 6], ['express', 4]) }),
  make('o-kk1', 'KK', '車廂剩六成', '車廂大多送修了。長的車要用在哪一段？', { people: 0.7, fleet: 200 }, { limits: bare, needs: [{ kind: 'crowd', max: 185 }, { kind: 'far', max: 31 }, { kind: 'fleet', max: 150 }], answer: plan('KK', ['express-k', 8, { couple: { at: 21, cars: 4, side: 'to' } }], ['full', 4]) }),
  make('o-kk2', 'KK', '只有特急和普通', '沒有快特可以幫忙，兩種車怎麼分工？', { people: 0.7, fleet: 220 }, { limits: { ...bare, services: true }, needs: [{ kind: 'crowd', max: 135 }, { kind: 'fleet', max: 206 }], answer: plan('KK', ['express', 10, { couple: { at: 21, cars: 4, side: 'to' } }], ['full', 6]) }),
  make('o-jo1', 'JO', '連假第一天', '去機場的人變成三倍，環上的人也還要繞得下去。', { stations: { [AIRPORT]: 3 } }, { limits: bare, needs: [{ kind: 'change', max: 2000 }, { kind: 'thrown', max: 1800 }, { kind: 'far', max: 56 }], answer: planFrom({ am: 'ALLNW', pm: 'LLLLL' }) }),
];
