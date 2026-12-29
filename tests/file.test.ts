import { describe, expect, it } from 'vitest';
import { evaluateHour, evaluatePeriod } from '../src/core/day.ts';
import { FILE, packLine, readLineFile, specOf } from '../src/data/file.ts';
import { LINES } from '../src/data/lines/index.ts';
import { withService } from '../src/core/services.ts';

const open = (t: string) => { const r = readLineFile(t); if ('error' in r) throw new Error(r.error); return r; };
describe('路線檔', () => {
  it.each(Object.values(LINES).map((d) => [d.id, d] as const))('%s 存成檔案再讀回來，內容與計算結果相同', (_, def) => {
    const back = open(packLine(def));
    expect(back.spec).toEqual(specOf(def));
    // 沒有開局班表的路線，加一種車再算
    const plan = def.level.start.services.length ? def.level.start : withService(def, def.level.start, 'full').plan;
    const am = evaluatePeriod(def, plan, 'am'), am2 = evaluatePeriod(back.def, plan, 'am');
    expect(am2).toEqual(am);
    expect(evaluateHour(back.def, plan, 9, am2)).toEqual(evaluateHour(def, plan, 9, am));
    expect(evaluatePeriod(back.def, plan, 'pm', am2)).toEqual(evaluatePeriod(def, plan, 'pm', am));
  });
  it('壞掉、太新或被改過的檔案不打開，並說明是哪裡不對', () => {
    const good = JSON.parse(packLine(LINES.R!)), bad = (fn: (f: typeof good) => void) => { const f = structuredClone(good); fn(f); const r = readLineFile(JSON.stringify(f)); return 'error' in r ? r.error : null; };
    expect(bad(() => {})).toBeNull();
    for (const t of ['', '[]', '{"v":3,"lines":{}}', 'null']) expect(readLineFile(t)).toHaveProperty('error');
    expect(bad((f) => { f.v = FILE.v + 1; })).toContain('新版');
    expect(bad((f) => { delete f.line.flows; })).toContain('flows');
    expect(bad((f) => { f.line.flows[3].od[2][1] = -5; })).toContain('flows');
    expect(bad((f) => { f.line.flows[3].od.pop(); })).toContain('flows');
    expect(bad((f) => { f.line.base.parent = f.line.base.stations.map(() => 5); })).toContain('parent');
    expect(bad((f) => { f.line.color = 'url(x)'; })).toContain('color');
    expect(bad((f) => { f.line.base.stations[0].name = 'x'.repeat(5000); })).toContain('line');
    expect(bad((f) => { f.line.level.start.services[0].to = 99; })).toContain('level.start');
    expect(bad((f) => { f.line.level.far.from = [99]; })).toContain('level');
  });
});
