import { expect, it } from 'vitest';
import { evaluate } from '../src/core/evaluate.ts';
import { CROWD } from '../src/core/live.ts';
import { HOUR } from '../src/core/params.ts';
import { fullAt, prepareRing, runRing, sendAll } from '../src/core/ringSurge.ts';
import { circles } from '../src/core/ring.ts';
import { rotate } from '../src/core/rotation.ts';
import { CLOSING, JO, OSAKA, planOf, readSlots } from '../src/data/lines/JO.ts';
import { JO_KANA } from '../src/data/stations/JO.ts';
import { dueAt, loadsOf } from '../src/ui/ringShape.ts';

const made = (id: 'am' | 'pm', slots: string) => { const line = JO.lineOf(id), plan = planOf(readSlots(slots)), r = evaluate(line, JO.levelOf(id), plan, line.params!); return { line, plan, r, links: rotate(line, plan, r.trains, line.params!) }; };

it('列車上的黑條：各班車的平均和同一段的混雜率相同', () => {
  const { line, plan, r, links } = made('am', 'LLLLL'), loads = loadsOf(line, r, links), k = plan.services.findIndex((s) => s.id === 'L');
  for (let i = 0; i < line.ring![1]; i++) { const l = r.trains.flatMap((t, n) => (t.service === k && t.dir > 0 ? [loads[n][i]] : [])); expect((l.reduce((a, b) => a + b, 0) / l.length) * CROWD.limit * 100, line.stations[i].name).toBeCloseTo(r.up.crowd[k][i]!, 0); }
  // 剪開的地方是同一站：到站時接著算下一圈的人，黑條不會突然變空
  r.trains.forEach((t, n) => { if (circles(line, t)) expect(loads[n][t.run.at(-1)!.i]).toBeGreaterThan(0); });
});

it('接下來的班車：兩個方向都查得到，端點只有一邊，時間不超過一小時', () => {
  const { line, r } = made('am', 'LWNAS');
  line.stations.forEach((s, i) => { if (i === line.ring![1]) return; const [a, b] = ([1, -1] as const).map((d) => dueAt(line, r, d, i, 9 * HOUR + 100)), end = [25, 26, 29, 31].includes(i); if (end) expect(a, s.name).toBeNull(); else expect(a!.wait, s.name).toBeLessThan(HOUR); expect(b!.wait, s.name).toBeGreaterThanOrEqual(0); expect(b!.wait).toBeLessThan(HOUR); });
  // 到了發車的時刻，寫的就是那一班
  const k = r.trains.findIndex((t) => t.dir > 0 && t.run[0].i === 0), x = r.trains[k].run.find((v) => v.i === 5)!; expect(dueAt(line, r, 1, 5, x.arr)).toMatchObject({ k, wait: 0 });
});

it('樂園打烊：派去的車載到人才有黑條，往大阪的人在大阪下車', () => {
  const { line, plan, r } = made('pm', 'LLWXX'), b = prepareRing(line, CLOSING, plan, r, JO.level.fleet), xs = sendAll(b, [{ t: 0, way: 'in' }, { t: 60, way: 'back' }]), run = runRing(b, xs), k = b.trains.length, at = (n: number, i: number) => fullAt(b, run, xs, n, 0, i, OSAKA);
  expect(xs.length).toBe(2); expect(at(k, CLOSING.yard)).toBe(0); expect(at(k, CLOSING.from)).toBeGreaterThan(0); expect(at(k, CLOSING.fork)).toBeGreaterThan(0); expect(at(k, OSAKA)).toBe(0);
  expect(at(k + 1, CLOSING.from)).toBeGreaterThan(0); expect(at(k + 1, CLOSING.fork)).toBe(0); expect(at(k + 2, CLOSING.fork)).toBe(0);
  for (let n = 0; n < k; n++) for (const c of b.trains[n].run) expect(at(n, c.i)).toBeLessThanOrEqual(1.0001);
});

it('站名牌：每一站都有羅馬字，漢字的站都有讀音', () => { for (const s of JO.line.stations) { expect(s.en, s.name).toMatch(/^[A-Z][A-Za-z-]+$/); if (/\p{Script=Han}/u.test(s.name)) expect(JO_KANA[s.name], s.name).toMatch(/^[ぁ-ん]+$/); } });
