import { describe, expect, it } from 'vitest';
import { earned, mostTrust, price, spentOn, STAR_PAY, works } from '../src/core/trust.ts';
import { toolsAt } from '../src/core/unlock.ts';
import { HINTS, type Now } from '../src/data/hints.ts';
import { ALL_EVENTS } from '../src/data/events.ts';
import { level } from '../src/data/level.ts';
import { tamsuiXinyi as line } from '../src/data/tamsuiXinyi.ts';
import { parse, type Save } from '../src/ui/save.ts';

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
    expect([0, 1, 2, 3, 4, 5].map((b) => earned(level, b, [], 0))).toEqual([0, 1, 2, 4, 6, 8]);
    expect(earned(level, 5, [1, 2, 3], 1)).toBe(8 + 1 + 1 + 2 + 1);
    expect(STAR_PAY).toEqual([0, 1, 1, 2]);
    expect(mostTrust(level, ALL_EVENTS.length)).toBe(19);
    expect(line.stations.slice(1, -1).reduce((a, _, i) => a + price(line, 'passing', i + 1).total, 0)).toBeGreaterThan(19 * 2);
  });
});

describe('存檔', () => {
  const save: Save = { v: 1, plan: level.start, best: 2, lean: 22, fewest: null, extra: ['far'], duo: false, records: { concert: { grade: 3, used: 2 } }, temps: { concert: level.start.services }, told: ['direction'], guide: true, all: false, flow: 'packed' };
  it('存了再讀，內容相同', () => { expect(parse(JSON.stringify(save))).toEqual(save); });
  it('每種客流的進度分開；較早的檔案當作假想爆滿', () => {
    expect(parse(JSON.stringify({ ...save, flow: 'pm' }))!.flow).toBe('pm');
    for (const flow of [undefined, 'toString', 3]) expect(parse(JSON.stringify({ ...save, flow }))!.flow).toBe('packed');
  });
  it('格式不對、版本不同或內容不合理的檔案不採用', () => {
    const bad = (patch: object) => parse(JSON.stringify({ ...save, ...patch })), hw = (h: object) => bad({ plan: { ...level.start, hardware: { ...start, ...h } } }), one = (s: object) => bad({ plan: { ...level.start, services: [{ ...level.start.services[0], ...s }] } });
    for (const x of [parse(''), parse('[]'), parse('null'), bad({ v: 2 }), bad({ best: 9 }), bad({ plan: null }), bad({ plan: { ...level.start, services: [] } }), bad({ records: { a: { grade: 9, used: 1 } } }), bad({ temps: { a: [{}] } }), hw({ passing: [99] }), hw({ quad: undefined }), hw({ depot: [1] }), hw({ points: { 3: 'z' } }), one({ from: 9, to: 3 }), one({ color: 'red' }), one({ departs: [[-5], [0]] })]) expect(x).toBeNull();
  });
});

describe('新手引導', () => {
  const now = (n: Partial<Now> = {}): Now => ({ best: 0, tools: toolsAt(n.best ?? 0, false), mode: 'route', diagram: false, short: 0, spent: 0, loops: 0, sites: 0, surge: null, desk: 'track', placed: 0, ...n });
  const first = (n: Now, told: string[] = []) => HINTS.find((h) => !told.includes(h.id) && h.ready(n) && !h.done?.(n))?.id;
  it('開場不出現，達成第一級後先教換方向，再教加密班次', () => {
    expect(first(now())).toBeUndefined();
    expect(first(now({ best: 1, short: 4 }))).toBe('direction');
    expect(first(now({ best: 1, short: 4 }), ['direction'])).toBe('headway');
  });
  it('已經自己做過的不再教', () => { expect(first(now({ best: 1, short: 6 }), ['direction'])).toBeUndefined(); });
  it('第一次動工後才講額度；疏運中只教疏運的操作', () => {
    expect(first(now({ best: 2, sites: 3, short: 6 }), ['direction'])).toBe('site');
    expect(first(now({ best: 2, spent: 1, short: 6, mode: 'hard' }), ['direction'])).toBe('trust');
    expect(first(now({ best: 4, surge: 'plan' }), [])).toBe('lane');
    expect(first(now({ best: 4, surge: 'plan', placed: 1 }), [])).toBe('begin');
    expect(first(now({ best: 5, surge: 'run', placed: 1 }), [])).toBeUndefined();
  });
  it('只介紹已經開放的工具，每則都有唯一代號', () => {
    expect(new Set(HINTS.map((h) => h.id)).size).toBe(HINTS.length);
    for (const id of ['works', 'gear', 'platform', 'dwell']) expect(HINTS.find((h) => h.id === id)!.ready(now({ best: 4, loops: 1 }))).toBe(false);
  });
});
