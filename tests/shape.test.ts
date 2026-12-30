import { describe, expect, it } from 'vitest';
import type { Line } from '../src/core/types.ts';
import { parentOf } from '../src/core/route.ts';
import { LINES } from '../src/data/lines/index.ts';
import { lengthOf, piecesOf, rowsOf, smooth, spread, walk, type Piece, type Spot } from '../src/ui/shape.ts';

type Shape = Pick<Line, 'parent' | 'stations'>;
/** 只有接法的假路線：from 是每一站的前一站 */
const make = (from: number[]) => ({ stations: from.map(() => ({})), parent: from }) as unknown as Shape;
const step = 50, wide = () => 20;
const across = (l: Shape) => { const p = piecesOf(l), { at, turn } = spread(l, p, { start: 30, step, wide, lead: 28, spare: 0 }); return { p, at, turn, row: rowsOf(p, at, turn, wide, () => 60) }; };
const down = (l: Shape) => { const p = piecesOf(l); return { p, ...spread(l, p, { start: 30, step, wide, lead: 26, spare: 26 - step, head: 34 }) }; };
const CASES: [string, Shape][] = [
  ...Object.values(LINES).map((d): [string, Shape] => [d.line.name, d.line]),
  ['同一站分出兩條', make([-1, 0, 1, 2, 3, 2, 5, 2, 7])],
  ['支線再分支線', make([-1, 0, 1, 2, 1, 4, 5, 5, 7])],
];

describe.each(CASES)('路線圖的排法：%s', (_, l) => {
  const n = l.stations.length;
  it('每一站剛好屬於一段，支線接在比自己前面的站', () => {
    const p = piecesOf(l), all = p.flatMap((x) => Array.from({ length: x.z - x.a + 1 }, (_, k) => x.a + k));
    expect([...all].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
    expect(p[0]).toMatchObject({ a: 0, fork: -1 });
    p.slice(1).forEach((x, k) => { expect(x.fork).toBe(parentOf(l, x.a)); expect(p.slice(0, k + 1).some((q) => x.fork >= q.a && x.fork <= q.z)).toBe(true); });
  });
  it('橫排：每一站都在前一站的右邊，間隔不小於站距；轉彎在分岔站與支線第一站之間', () => {
    const { p, at, turn } = across(l);
    for (let i = 1; i < n; i++) expect(at[i] - at[parentOf(l, i)]).toBeGreaterThanOrEqual(step);
    for (const x of p.slice(1)) { expect(turn.get(x.a)!).toBeGreaterThan(at[x.fork]); expect(turn.get(x.a)!).toBeLessThan(at[x.a]); }
  });
  it('橫排：同一列的兩段不重疊，往下的轉彎也不會壓到中間的列', () => {
    const { p, at, turn, row } = across(l), span = (x: Piece) => [x.fork < 0 ? at[0] : turn.get(x.a)!, at[x.z]], up = (x: Piece) => row.get(p.find((q) => x.fork >= q.a && x.fork <= q.z)!.a)!;
    for (const x of p) for (const y of p) {
      if (x === y) continue;
      const [a, z] = span(x), [b, w] = span(y);
      if (row.get(x.a) === row.get(y.a)) expect(z < b || w < a).toBe(true);
      if (x.fork < 0) continue;
      const c = turn.get(x.a)!, r = row.get(y.a)!;
      if (r > up(x) && r < row.get(x.a)!) expect(c < b || c > w).toBe(true);
    }
  });
  it('直排：照顯示的順序一路往下，沒有兩站擠在一起', () => {
    const { p, at } = down(l), order = p.flatMap((x) => at.slice(x.a, x.z + 1));
    order.slice(1).forEach((y, k) => expect(y - order[k]).toBeGreaterThanOrEqual(step));
  });
});

describe('轉彎', () => {
  const corner: Spot[] = [[0, 0], [100, 0], [100, 80]];
  it('磨圓後頭尾不變，比直角短', () => {
    const l = smooth(corner);
    expect([l[0], l.at(-1)]).toEqual([corner[0], corner[2]]);
    expect(lengthOf(l)).toBeLessThan(lengthOf(corner)); expect(lengthOf(l)).toBeGreaterThan(Math.hypot(100, 80));
  });
  it('沿著線走：起點、終點與方向都對', () => {
    const l = smooth(corner);
    expect(walk(l, 0)).toEqual({ at: [0, 0], angle: 0 });
    const end = walk(l, lengthOf(l));
    expect(end.at[0]).toBeCloseTo(100); expect(end.at[1]).toBeCloseTo(80); expect(end.angle).toBeCloseTo(Math.PI / 2);
  });
});
