import { describe, expect, it } from 'vitest';
import { earned, mostTrust, price, spentOn, STAR_PAY, works } from '../src/core/trust.ts';
import { toolsAt } from '../src/core/unlock.ts';
import { fillHint, HINTS, replayable, TOUR, type Now } from '../src/data/hints.ts';
import { ALL_EVENTS } from './R.ts';
import { course, level } from './R.ts';
import { line } from './R.ts';
import { R } from './R.ts';
import { LINES } from '../src/data/lines/index.ts';
import { EMPTY, fundOf, jointTrust, learnedOf, load, othersTrust, parse, readLine, trustOf, type CitySave } from '../src/ui/save.ts';

const start = level.start.hardware;
describe('建設額度', () => {
  it('市區人多又在地下，比郊外貴；加價的理由加起來等於總價', () => {
    expect([24, 16, 9].map((i) => price(line, 'passing', i).total)).toEqual([1, 2, 4]);
    for (let i = 0; i < 27; i++) for (const w of ['passing', 'siding', 'crossover', 'quad'] as const) { const p = price(line, w, i); expect(p.base + p.busy + p.under).toBe(p.total); }
  });
  it('開局的設備不用錢，拆了再蓋回來也不用；多蓋的拆掉全數空出來', () => {
    expect(spentOn(line, start, start)).toBe(0);
    const points = { ...start.points };
    delete points[21];
    expect(spentOn(line, start, { ...start, points })).toBe(0);
    const more = { ...start, passing: [16, 24], platform: [16], quad: [22], long: true };
    expect(spentOn(line, start, more)).toBe(works(line, start, more).reduce((a, w) => a + w.cost, 0));
    expect(spentOn(line, start, { ...more, long: false, quad: [] })).toBe(2 + 1 + 2);
  });
  it('額度只來自目標、疏運與進階要求；全部拿滿也蓋不滿', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((b) => earned(course, b, [], 0))).toEqual([0, 1, 2, 4, 5, 6, 7, 8]);
    expect(earned(course, 7, [1, 2, 3], 1)).toBe(8 + 1 + 1 + 2 + 1);
    expect(STAR_PAY).toEqual([0, 1, 1, 2]);
    expect(mostTrust(course, ALL_EVENTS.length)).toBe(19);
    expect(line.stations.slice(1, -1).reduce((a, _, i) => a + price(line, 'passing', i + 1).total, 0)).toBeGreaterThan(19 * 2);
  });
});

describe('存檔', () => {
  it('某個時段全部停開時整條路線照樣讀得回來；直通車專用的代號與欄位不收', () => {
    const save = (services: object[], times?: object) => readLine(R, JSON.parse(JSON.stringify({ plan: { ...level.start, services, times }, best: 5, lean: null, fewest: null, extra: [], duo: false, records: {}, temps: {}, told: [], guide: true, all: false })));
    const [s] = level.start.services;
    expect(save([s], { noon: { [s.id]: 4 }, night: { [s.id]: 0 } })).toMatchObject({ best: 5, plan: { times: { noon: { [s.id]: 4 } } } });
    expect(save([s], { night: { [s.id]: 0 } })!.plan.times).toBeUndefined();
    expect(save([{ ...s, id: 'thru' }])).toBeNull();
    expect(save([{ ...s, link: true }])).toBeNull();
  });
  it('新手教學在完成第一件疏運後結束；玩過別條路線的人不必再教', () => {
    const p = (patch: object) => ({ plan: level.start, best: 5, lean: null, fewest: null, extra: [], duo: false, records: {}, temps: {}, told: [], guide: true, all: false, ...patch });
    const at = (lines: CitySave['lines'], hankyu: CitySave['lines'] = {}) => learnedOf((id) => ({ ...EMPTY, city: id, lines: id === 'taipei' ? lines : hankyu }));
    expect(at({})).toBe(false); expect(at({ R: p({}) })).toBe(false);
    expect(at({ R: p({ records: { fireworks: { grade: 1, used: 2 } } }) })).toBe(true);
    expect(at({ R: p({ best: 7 }) })).toBe(true); expect(at({ R: p({ all: true }) })).toBe(true);
    expect(at({ G: p({ best: 0 }) })).toBe(true); expect(at({}, { KB: p({}) })).toBe(true);
  });
  // 每條線的開局班表都要存得進去，萬大線從空白開始除外
  it.each(Object.values(LINES).filter((d) => d!.level.start.services.length).map((d) => [d!.id, d!] as const))('開局班表能讀回來：%s', (_, d) => { expect(readLine(d, JSON.parse(JSON.stringify({ plan: d.level.start, best: 0, lean: null, fewest: null, extra: [], duo: false, records: {}, temps: {}, told: [], guide: true, all: false })))?.plan).toEqual(d.level.start); });
  const mine = { plan: { ...level.start, times: { pm: { full: 8 }, noon: { full: 4 } } }, best: 6, lean: 22, fewest: null, extra: ['far'], duo: false, records: { concert: { grade: 3, used: 2 } }, temps: { concert: level.start.services }, told: ['direction'], guide: true, all: false, sum: { peak: 120, reserve: 4, ok: true } };
  /** 只有一條路線時的檔案 */
  const save = { v: 2, ...mine }, city: CitySave = { ...EMPTY, last: 'R', lines: { R: mine }, joint: { 'new-year': { grade: 2, used: 4 } }, seen: ['tutorial'] };
  it('存了再讀，內容相同；只有一條線的舊檔變成淡水信義線的進度', () => {
    expect(parse(JSON.stringify(city))).toEqual(city);
    expect(parse(JSON.stringify(save))).toEqual({ ...EMPTY, last: 'R', lines: { R: mine } });
    expect(trustOf(R, mine)).toBe(7 + 2 + 1);
    expect(trustOf(R, undefined)).toBe(0);
  });
  it('城市事件讓兩條線各得一份額度，也算進解鎖新路線的門檻', () => {
    const save: CitySave = { ...EMPTY, lines: { R: mine }, joint: { 'new-year-city': { grade: 3, used: 3 } } };
    expect([jointTrust('R', save), jointTrust('BL', save), jointTrust('G', save)]).toEqual([2, 2, 0]);
    expect(fundOf(R, save)).toBe(trustOf(R, mine) + 2);
    expect(othersTrust('Y', save)).toBe(trustOf(R, mine) + 4);
    expect(jointTrust('R', EMPTY)).toBe(0);
  });
  it('某條線的內容壞掉時略過，其他照常；全部壞掉才不採用', () => {
    expect(parse(JSON.stringify({ ...city, lines: { R: mine, ZZ: mine } }))).toEqual(city);
    expect(parse(JSON.stringify({ ...city, lines: { R: { ...mine, best: 99 } } }))).toBeNull();
    expect(parse(JSON.stringify({ ...city, last: 'ZZ', seen: [3], joint: { a: 1 } }))).toEqual({ ...city, last: null, seen: [], joint: {} });
  });
  const v1 = (n: number, best: number) => JSON.stringify({ ...save, v: 1, best, flow: 'am', plan: { ...level.start, services: [{ ...level.start.services[0], name: `舊${n}` }] } });
  const from = (box: Record<string, string>) => load(() => ({ getItem: (k) => box[k] ?? null }));
  it('舊版進度帶過來：班表、設施與臨時班表保留，成績重新判定', () => {
    const s = parse(v1(1, 5))!.lines.R!;
    expect(s).toMatchObject({ best: 0, records: {}, extra: [], moved: true, temps: save.temps, told: save.told });
    expect(s.plan.services[0].name).toBe('舊1');
    expect(parse(JSON.stringify({ ...city, lines: { R: s } }))!.lines.R!.moved).toBeUndefined();
  });
  it('有新進度就用新的；沒有時，先帶最後玩的那一份舊進度，壞掉的跳過', () => {
    const old = { 'kuaiman-save': v1(1, 3), 'kuaiman-save-pm': v1(3, 2) };
    expect(from({ ...old, 'kuaiman-day': JSON.stringify(save), 'bypass-city': JSON.stringify(city) })).toEqual(city);
    expect(from({ ...old, 'kuaiman-day': JSON.stringify(save) }).lines.R).toEqual(mine);
    expect(from({ ...old, 'kuaiman-flow': 'pm' }).lines.R!.plan.services[0].name).toBe('舊3');
    expect(from(old).lines.R!.plan.services[0].name).toBe('舊1');
    expect(from({ ...old, 'kuaiman-save': '{' }).lines.R!.plan.services[0].name).toBe('舊3');
    expect(from({})).toEqual(EMPTY);
  });
  it('格式不對、版本不同或內容不合理的檔案不採用', () => {
    const bad = (patch: object) => parse(JSON.stringify({ ...save, ...patch })), hw = (h: object) => bad({ plan: { ...level.start, hardware: { ...start, ...h } } }), one = (s: object) => bad({ plan: { ...level.start, services: [{ ...level.start.services[0], ...s }] } });
    for (const x of [parse(''), parse('[]'), parse('null'), bad({ v: 4 }), bad({ best: 9 }), ...[{ dawn: { full: 6 } }, { am: { full: 6 } }, { pm: { full: 6, ghost: 2 } }, { pm: { full: 2.5 } }].map((times) => bad({ plan: { ...level.start, times } })), bad({ plan: null }), bad({ plan: { ...level.start, services: [] } }), bad({ records: { a: { grade: 9, used: 1 } } }), bad({ temps: { a: [{}] } }), hw({ passing: [99] }), hw({ quad: undefined }), hw({ depot: [1] }), hw({ points: { 3: 'z' } }), one({ from: 9, to: 3 }), one({ color: 'red' }), one({ departs: [[-5], [0]] })]) expect(x).toBeNull();
  });
});

describe('新手引導', () => {
  const now = (n: Partial<Now> = {}): Now => ({ best: 0, tools: toolsAt(n.best ?? 0, false), mode: 'route', diagram: false, period: 'am', own: false, full: 6, short: n.best !== undefined && n.best > 0, jam: false, spent: 0, loops: 0, sites: 0, lesson: false, surge: null, desk: 'track', placed: 0, ...n });
  const first = (n: Now, told: string[] = []) => HINTS.find((h) => !told.includes(h.id) && h.ready(n) && !h.done?.(n))?.id;
  it('開場依序講數字、塞爆的車站、運行系統、加開區間車；自己加開後就不再講', () => {
    const told: string[] = [], open = now({ jam: true });
    for (let id = first(open, told); id; id = first(open, told)) told.push(id);
    expect(told).toEqual(['rate', 'jam', 'system', 'short']);
    expect(first(now({ jam: false }), ['rate'])).toBe('system');
    expect(first(now({ jam: true, short: true }))).toBeUndefined();
    expect(TOUR.map((h) => !!h.look)).toEqual([true, true, false, false]);
    expect(replayable(open).map((h) => h.id)).toEqual(['rate']);
  });
  it('開場說明的文字由現況填入，不留空格', () => {
    const l = TOUR.map((h) => fillHint(h, { rate: 248, spot: 12, name: '民權西路', left: '2,900' }));
    expect(l.map((h) => h.title + h.more + h.target).join()).not.toMatch(/[{}]/);
    expect(l[1].target).toBe('[data-spot="12"]');
  });
  it('達成第一級後先教加密班次；換方向等傍晚人潮反過來才教', () => {
    expect(first(now({ best: 1, full: 6 }))).toBe('headway');
    expect(first(now({ best: 1, full: 8 }))).toBeUndefined();
    expect(HINTS.find((h) => h.id === 'direction')!.ready(now({ best: 5, period: 'pm', own: true }))).toBe(true);
  });
  it('已經自己做過的不再教', () => { expect(first(now({ best: 1, full: 8 }), ['direction'])).toBeUndefined(); });
  it('第一次動工後才講額度；疏運中只教疏運的操作', () => {
    expect(first(now({ best: 2, sites: 3, full: 8 }), ['direction', 'day'])).toBe('site');
    expect(first(now({ best: 2, spent: 1, full: 8, mode: 'hard' }), ['direction', 'day'])).toBe('trust');
    expect(first(now({ best: 4, surge: 'plan' }), [])).toBe('lane');
    expect(first(now({ best: 4, surge: 'plan', placed: 1 }), [])).toBe('begin');
    expect(first(now({ best: 5, surge: 'run', placed: 1 }), [])).toBeUndefined();
  });
  it('第一件疏運只排一班還會滿時，先教再排一班，才教開始', () => {
    const n = now({ best: 4, surge: 'plan', placed: 1, over: true });
    expect(first(n)).toBe('lane-more');
    expect(first(n, ['lane-more'])).toBe('begin');
    expect(first({ ...n, placed: 2 })).toBe('begin');
  });
  it('傍晚：看著晚尖峰時才教加密班次，自己改過就不教；進階要求等七級都達成', () => {
    const told = HINTS.map((h) => h.id).filter((x) => !['evening', 'goals'].includes(x)), pm = { best: 5, mode: 'system', period: 'pm' } as const;
    expect(first(now(pm), told)).toBe('evening');
    expect(first(now({ ...pm, own: true }), told)).toBeUndefined();
    expect(first(now({ ...pm, period: 'am' }), told)).toBeUndefined();
    expect(first(now({ ...pm, best: 7 }), told)).toBe('goals');
  });
  it('只介紹已經開放的工具，每則都有唯一代號', () => {
    expect(new Set(HINTS.map((h) => h.id)).size).toBe(HINTS.length);
    for (const id of ['works', 'gear', 'platform', 'dwell']) expect(HINTS.find((h) => h.id === id)!.ready(now({ best: 4, loops: 1 }))).toBe(false);
  });
});
