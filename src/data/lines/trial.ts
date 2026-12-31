import { forecast, type Row } from '../../core/forecast.ts';
import { plainTune } from '../../core/box.ts';
import type { Task } from '../../core/task.ts';
import { perHour } from '../../core/timetable.ts';
import type { LineSpec } from '../line.ts';
import { ownDef } from '../own.ts';
import { stations } from '../stations/stations.ts';

/**
 * 小實驗：後半段是單線、小站也只有一股軌道的路線，試「等對向車」這個數字看不看得懂。
 * 站名、距離與人數全部是假的，不影射任何一條真實的路線。不在選單裡，只能用網址 ?trial=cross 打開。
 */
const RAW: [name: string, en: string, gap: number, people: number, live: number][] = [
  ['海港', 'Seaport', 0, 50, 0.12], ['市集', 'Market', 1.6, 19, 0.3], ['運河', 'Canal', 1.9, 13, 0.5], ['磚廠', 'Brickyard', 2.2, 12, 0.7], ['新城', 'New Town', 2.4, 16, 0.8],
  ['竹林', 'Bamboo', 4.9, 5, 0.85], ['水車', 'Watermill', 1.7, 7, 0.85], ['石壁', 'Stone Wall', 3.3, 4, 0.85], ['茶山', 'Tea Hill', 3.1, 5, 0.85], ['雲頂', 'Cloud Top', 3.5, 8, 0.8],
];
/** 複線到新城為止；水車與茶山開局就有交會側線 */
const FORK = 4, LOOP = 6, BARE = [5, 6, 7, 8], END = RAW.length - 1;
const at = stations(RAW.map(([name, en, gap], i) => [String(i + 1).padStart(2, '0'), name, en, gap]));
const { hours } = forecast({ rows: RAW.map(([name, , , people, live], i): Row => [name, at[i].km, people, live, 0, 0.5]) });
const templates: LineSpec['templates'] = {
  full: { name: '全程車', color: '#8A5A2B', from: 0, to: END, skip: [], departs: perHour(4), auto: true },
  short: { name: '區間車', color: '#717071', from: 0, to: FORK, skip: [], departs: perHour(4), auto: true },
  express: { name: '快車', color: '#D4351C', from: 0, to: END, skip: [1, 2, 3], departs: perHour(2), auto: true },
};
const far = { label: '雲頂到海港', from: [END], to: [0] }, local = { label: '各站旅客', from: at.map((_, i) => i), max: 999 };
const spec: LineSpec = {
  id: 'u-trial', base: { id: 'trial', code: '▲', name: '山海線（實驗）', name2: 'Trial Line', peakDir: -1, stations: at, mono: [4, 5, 6, 7, 8], bare: BARE },
  color: '#8A5A2B', ink: '#fff', flows: hours, dirs: { am: -1, noon: 1, pm: 1, night: 1 }, source: '站名、距離與人數都是假的，只用來試新的數字。', opening: 0, question: '', ways: ['往雲頂', '往海港'],
  params: { capacity: 700, speedKmh: 80, headway: 120, platformClear: 30, doorRate: 20 },
  level: { start: { services: [{ id: 'full', ...templates.full, departs: perHour(3) }, { id: 'short', ...templates.short, departs: perHour(4) }], hardware: { points: { 0: 'x', [END - 1]: 'x' }, passing: [LOOP, 8], platform: [], quad: [], long: false, depot: [FORK, END] } }, fleet: 14, goals: [], extras: [], far, local },
  evening: { goals: [], far: { label: '海港到雲頂', from: [0], to: [END] }, local },
  templates, extraColors: ['#2F6DB5', '#6B4AA0'], surges: [], links: {}, facts: {}, fiction: '這條路線全部是虛構的。',
};
export const TRIAL = ownDef(spec, 'u-trial', '1');
export const TRIAL_TASK: Task = {
  id: 'trial-cross', title: '等對向車', text: '過了新城只有一股軌道，兩個方向輪流走。怎麼讓車少等一點？', author: 'bypass', line: 'u-trial', tune: plainTune(TRIAL), start: TRIAL.level.start, period: 'am',
  // 【目標】開局等 3.4 分。在竹林蓋交會側線（1 億）是 1.4 分；不蓋，把全程車改成每小時 4 班（多 1 組車）是 1.1 分（tests/trial.test.ts）
  limits: { fund: 3, passing: false, services: false }, needs: [{ kind: 'cross', max: 1.5 }, { kind: 'crowd', max: 180 }],
  answer: { ...TRIAL.level.start, hardware: { ...TRIAL.level.start.hardware, passing: [5, LOOP, 8] } },
};
