import { describe, expect, it } from 'vitest';
import { newThrough, THRU, withThrough, type Through } from '../src/core/through.ts';
import { JUNCTIONS } from '../src/data/junctions.ts';
import { LINES } from '../src/data/lines/index.ts';
import { junctionReady, roomOf } from '../src/ui/city.ts';
import { cityNow, dropLine, EMPTY, fundOf, keep, linkTrust, othersTrust, parse, trustOf, type CitySave, type LinkSave, type Progress } from '../src/ui/save.ts';
import { endsOf, endThru, nameThru, rateOf, rateThru, toggleThru } from '../src/ui/through.ts';

const j = JUNCTIONS[0], R = LINES.R!, G = LINES.G!, t = newThrough(j);
/** 松山新店線的開局班表替還沒開的區間車留了班次，存檔時不收，所以拿掉 */
const prog = (def: typeof R, best = def.course.goals.length): Progress => ({ plan: { services: def.level.start.services, hardware: def.level.start.hardware }, best, lean: null, fewest: null, extra: [], duo: false, records: {}, temps: {}, told: [], guide: true, all: false });
const link = (o: Partial<LinkSave> = {}): LinkSave => ({ built: true, through: t, done: false, ...o });
const city = (o: Partial<CitySave> = {}): CitySave => ({ ...EMPTY, last: 'R', lines: { R: prog(R), G: prog(G) }, links: { cks: link() }, ...o });
const back = (s: unknown) => parse(JSON.stringify(s))!;

describe('跨線橫渡線的存檔', () => {
  it('存了再讀，內容相同；路線自己的班表不含直通車', () => {
    const full: Through = { ...t, name: '新淡直通', ends: [22, 16], skips: [[8, 10], [12]], rate: 6, times: { noon: 3, night: 0 } };
    for (const s of [city(), city({ links: { cks: link({ through: full, done: true }) } }), city({ links: { cks: link({ built: false, through: null }) } })]) expect(back(s)).toEqual(s);
    expect(JSON.stringify(back(city()).lines)).not.toContain(`"${THRU}"`);
  });
  it('舊存檔沒有這一欄時補空的，其他內容不變', () => {
    const { links: _, ...old } = city();
    expect(back(old)).toEqual(city({ links: {} }));
    expect(back({ v: 2, ...prog(R) }).links).toEqual({});
  });
  it('壞掉的略過，其他欄位照常；只有直通車壞掉時，軌道與成績留著', () => {
    for (const x of [null, 3, [], { cks: null }, { cks: { built: 1, through: null, done: false } }, { zz: link() }]) expect(back(city({ links: x as never }))).toEqual(city({ links: {} }));
    const bad = (o: object) => back(city({ links: { cks: link({ done: true, through: { ...t, ...o } as Through }) } })).links.cks;
    for (const o of [{ ends: [7, 18] }, { ends: [27, 9] }, { ends: [27, 19] }, { ends: [28, 18] }, { ends: [27] }, { ends: [27, 17.5] }, { rate: 25 }, { rate: -1 }, { rate: 'x' }, { times: { am: 4 } }, { times: { dawn: 4 } }, { times: { pm: 25 } }, { times: [] }, { color: 'red' }, { name: '' }, { name: '長'.repeat(40) }, { pattern: 'x' }, { skips: [[7], []] }, { skips: [[], [18]] }, { skips: [[3], []] }, { skips: 1 }]) expect(bad(o), JSON.stringify(o)).toEqual({ built: true, through: null, done: true });
  });
  it('沒有軌道就沒有直通車；別的鐵路系統沒有這一欄的內容', () => {
    expect(back(city({ links: { cks: link({ built: false }) } })).links.cks.through).toBeNull();
    expect(back({ ...city({ lines: {} }), city: 'hankyu' }).links).toEqual({});
  });
});

describe('開放條件與額度', () => {
  it('兩條線都達成全部基本目標才開放', () => {
    expect(junctionReady(j, city())).toBe(true);
    expect(junctionReady(j, city({ lines: { R: prog(R), G: prog(G, 3) } }))).toBe(false);
    expect(junctionReady(j, city({ lines: { R: prog(R) } }))).toBe(false);
  });
  it('蓋好後兩條線各佔一半；完成聯合要求各加一億，其他路線不加', () => {
    const none = city({ links: {} }), on = city(), done = city({ links: { cks: link({ done: true }) } });
    j.lines.forEach((id, k) => {
      const def = LINES[id]!;
      expect(roomOf(id, false, none)).toBe(trustOf(def, none.lines[id]));
      expect(roomOf(id, false, on)).toBe(roomOf(id, false, none) - j.cost[k]);
      expect(fundOf(def, on)).toBe(fundOf(def, none));
      expect(fundOf(def, done)).toBe(fundOf(def, none) + j.trust);
    });
    expect(linkTrust('BL', done)).toBe(0);
    expect(othersTrust('Y', done)).toBe(othersTrust('Y', none) + 2 * j.trust);
  });
  it('拆掉後加的額度還在；一條線重來時，軌道一起拆掉，另一條線的班表不變', () => {
    expect(linkTrust('G', city({ links: { cks: link({ built: false, through: null, done: true }) } }))).toBe(j.trust);
    keep(city({ links: { cks: link({ done: true }) } }));
    const g = cityNow().lines.G;
    expect(dropLine('R')).toEqual(['G']);
    expect(cityNow().links.cks).toEqual({ built: false, through: null, done: true });
    expect([cityNow().lines.R, cityNow().lines.G]).toEqual([undefined, g]);
    expect(cityNow().lines.G).toBe(g);
    expect(dropLine('BL')).toEqual([]);
  });
});

describe('改直通車', () => {
  it('點車站只改外側：取消停靠是通過，最外側取消是縮短；跨線站與另一頭不動', () => {
    expect(toggleThru(j, 0, t, R.line, 10)).toEqual({ ...t, skips: [[10], []] });
    expect(toggleThru(j, 1, t, G.line, 18)).toEqual({ ...t, ends: [27, 17] });
    for (const [side, def, i] of [[0, R, 7], [0, R, 3], [1, G, 9], [1, G, 2], [1, G, 19], [0, R, 28]] as const) expect(toggleThru(j, side, t, def.line, i)).toBe(t);
  });
  it('端點只能選跨線站以外、能掉頭的站', () => {
    expect(endThru(j, 0, t, R.line, 22).ends).toEqual([22, 18]);
    expect(endThru(j, 1, t, G.line, 9)).toBe(t);
    const l = endsOf(j, 0, t, R, R.level.start);
    expect(l).toContain(27); expect(l).toContain(22);
    expect(l.every((i) => i > j.at[0])).toBe(true);
    expect(l).not.toContain(8);
  });
  it('各時段的班次：沒有設定就沿用早尖峰，早尖峰不能是 0', () => {
    const pm = rateThru(t, 'pm', 6);
    expect([rateOf(t, 'pm'), rateOf(pm, 'pm'), rateOf(pm, 'am')]).toEqual([t.rate, 6, t.rate]);
    expect(rateThru(pm, 'pm', null)).toEqual(t);
    expect(rateOf(rateThru(t, 'night', 0), 'night')).toBe(0);
    expect(rateThru(t, 'am', 0)).toBe(t);
    expect(rateThru(t, 'am', 30)).toBe(t);
  });
  it('改名不和這條線的車種同名；停開後回到原本那一份班表', () => {
    expect(nameThru(j, 0, t, R.level.start.services, R.level.start.services[0].name).name).toBe(`${R.level.start.services[0].name}2`);
    expect(withThrough(j, 0, R.level.start, null)).toBe(R.level.start);
  });
});
