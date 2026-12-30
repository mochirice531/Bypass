import { describe, expect, it } from 'vitest';
import { prepareCut } from '../src/core/cut.ts';
import { evaluatePeriod, slotKey } from '../src/core/day.ts';
import { withService } from '../src/core/services.ts';
import { park, simulate, soonest, usual } from '../src/core/surge.ts';
import { LINES } from '../src/data/lines/index.ts';
import type { Template } from '../src/data/line.ts';
import { systemFor, SYSTEM_IDS, SYSTEMS } from '../src/data/systems.ts';
import { poster } from '../src/ui/poster.ts';
import { EMPTY, lastOf, load, parse, type CitySave } from '../src/ui/save.ts';

const KB = LINES.KB!, start = KB.level.start, typhoon = KB.events[0];

describe('神戸線的車種', () => {
  it('停得越少的排越上面，短程普通在最下面；同色的車種花紋不同，不必換色', () => {
    const p = (['short', 'express-q', 'express-s'] as Template[]).reduce((q, t) => withService(KB, q, t).plan, start);
    expect(p.services.map((s) => s.name)).toEqual(['特急', '準特急', '急行', '普通', '短程普通']);
    const look = p.services.map((s) => s.color + s.pattern);
    expect(new Set(look).size).toBe(look.length);
    expect(p.services[1].color).toBe(p.services[0].color);
  });
  it('每種車都有說明；花紋不影響計算', () => {
    for (const t of Object.values(KB.templates)) expect(KB.terms![t.name], t.name).toBeTruthy();
    expect(slotKey(start, 'am')).toBe(slotKey({ ...start, services: start.services.map((s) => ({ ...s, pattern: 'dot' as const })) }, 'am'));
  });
});

describe('颱風關閘門', () => {
  const pm = evaluatePeriod(KB, start, 'pm', evaluatePeriod(KB, start, 'am'));
  it('預備車就是平常傍晚省下的組數，與颱風的班表無關', () => {
    const { base, halt } = prepareCut(KB, typhoon, start, pm);
    expect(halt).toBeNull(); expect(base!.reserve).toBe(KB.level.fleet - pm.fleet);
  });
  it('停駛的那一段沒有列車，也不能停預備車', () => {
    const { base } = prepareCut(KB, typhoon, start, pm);
    for (const t of base!.trains) for (const r of t.run) expect(r.i).toBeGreaterThanOrEqual(4);
    expect(base!.yards.every((y) => y.at >= 4)).toBe(true);
  });
  it('園田不能掉頭時說得出缺什麼，不會當掉', () => {
    const points = { ...start.hardware.points }; delete points[4];
    const { base, halt } = prepareCut(KB, typhoon, { ...start, hardware: { ...start.hardware, points } }, pm);
    expect(base).toBeNull(); expect(halt).toContain('園田');
  });
  it('預備車找不到空檔掉頭時先擋下來，說出要改哪裡', () => {
    for (const v of ['/', '\\'] as const) {
      const { base, halt } = prepareCut(KB, typhoon, { ...start, hardware: { ...start.hardware, points: { ...start.hardware.points, 4: v } } }, pm);
      expect(base).toBeNull(); expect(halt).toContain('園田到塚口');
    }
  });
  it('只派最早的一組撐不過第二批', () => {
    const b = prepareCut(KB, typhoon, start, pm).base!, p = park(b), x = soonest(b, p, [], usual(b, 'd7'), 60)!;
    expect(x).toBeTruthy(); expect(simulate(b, [x]).fail).not.toBeNull();
  });
});

describe('各系統的進度分開存', () => {
  const box = (all: Record<string, string>) => () => ({ getItem: (k: string) => all[k] ?? null }), line = { plan: start, best: 1, lean: null, fewest: null, extra: [], duo: false, records: {}, temps: {}, told: [], guide: true, all: false };
  const taipei = JSON.stringify({ ...EMPTY, last: 'R', lines: { R: { ...line, plan: LINES.R!.level.start } } }), hankyu = JSON.stringify({ ...EMPTY, city: 'hankyu', last: 'KB', lines: { KB: line } });
  it('臺北沿用原本的位置，兩邊互不影響', () => {
    const b = box({ 'bypass-city': taipei, 'bypass-city-hankyu': hankyu });
    expect(Object.keys(load(b).lines)).toEqual(['R']); expect(Object.keys(load(b, 'hankyu').lines)).toEqual(['KB']);
    expect(load(box({ 'bypass-city': taipei }), 'hankyu')).toMatchObject({ city: 'hankyu', lines: {} });
  });
  it('匯入的檔案認得自己的系統；別的系統的路線不會混進來', () => {
    expect(parse(hankyu)).toMatchObject({ city: 'hankyu', last: 'KB' });
    expect(parse(JSON.stringify({ ...EMPTY, lines: { KB: line } }))).toBeNull();
    expect(parse(JSON.stringify({ ...EMPTY, city: 'nankai', lines: {} }))).toBeNull();
    const odd = { ...line, plan: { ...start, services: start.services.map((s) => ({ ...s, pattern: 'zigzag' })) } };
    expect(parse(JSON.stringify({ ...EMPTY, city: 'hankyu', lines: { KB: odd } }))).toBeNull();
  });
});

describe('停車案內圖', () => {
  const all = Object.values(LINES), count = (svg: string, re: RegExp) => svg.match(re)?.length ?? 0;
  it.each(all.map((d) => [d.line.name, d] as const))('%s：每個停靠站都畫出來', (_, def) => {
    const p = def.level.start.services.length ? def.level.start : withService(def, def.level.start, 'full').plan, sys = systemFor(def.id), { svg, w, h } = poster(def, p, sys.theme, sys);
    const stops = p.services.reduce((a, s) => a + def.line.stations.filter((_, i) => i >= s.from && i <= s.to && !s.skip.includes(i)).length, 0);
    expect(w).toBeGreaterThan(600); expect(h).toBeGreaterThan(250); expect(svg).not.toMatch(/NaN|undefined/);
    if (!def.line.parent) expect(count(svg, sys.theme.stops === 'frame' ? /stroke="#717071"/g : /<circle/g)).toBe(stops);
  });
  it('玩家取的名稱不會變成標籤', () => {
    const p = { ...start, services: [{ ...start.services[0], name: '<b>&"\'' }, start.services[1]] };
    expect(poster(KB, p, SYSTEMS.hankyu.theme, SYSTEMS.hankyu).svg).not.toContain('<b>');
  });
});

it('每個系統第一條路線都做好了，順序與繪製清單是同一批路線', () => {
  for (const id of SYSTEM_IDS) { const s = SYSTEMS[id]; expect(LINES[s.first]).toBeTruthy(); expect([...s.draw].sort()).toEqual([...s.order].sort()); }
});

describe('繼續上次', () => {
  const p = { best: 2 } as CitySave['lines'][keyof CitySave['lines']], none = { taipei: EMPTY, hankyu: { ...EMPTY, city: 'hankyu' as const }, taoyuan: { ...EMPTY, city: 'taoyuan' as const }, keikyu: { ...EMPTY, city: 'keikyu' as const }, bart: { ...EMPTY, city: 'bart' as const }, london: { ...EMPTY, city: 'london' as const }, osaka: { ...EMPTY, city: 'osaka' as const } };
  const both = { ...none, taipei: { ...EMPTY, last: 'BL' as const, lines: { BL: p } }, hankyu: { ...none.hankyu, last: 'KB' as const, lines: { KB: p } } };
  it('沒玩過就沒有；有記錄時不管現在在哪個系統', () => {
    expect(lastOf(null, 'taipei', (s) => none[s])).toBeNull();
    expect(lastOf('KB', 'taipei', (s) => both[s])).toEqual({ id: 'KB', system: 'hankyu', best: 2 });
  });
  it('只看過阪急、沒有開始玩時，仍回到臺北；舊存檔沒有記錄也找得到', () => {
    const only = { ...both, hankyu: none.hankyu };
    for (const id of [null, 'KB', 'XX']) expect(lastOf(id, 'hankyu', (s) => only[s])?.id).toBe('BL');
  });
});
