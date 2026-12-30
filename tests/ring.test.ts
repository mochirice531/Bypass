import { describe, expect, it } from 'vitest';
import { assignBoth } from '../src/core/assign.ts';
import { atStations, evaluate } from '../src/core/evaluate.ts';
import { flatten, plain, reroute, tripOf } from '../src/core/ring.ts';
import { rotate } from '../src/core/rotation.ts';
import type { Result } from '../src/core/types.ts';
import { AIRPORT, level, LIMITS, lineAt, NARA, NISHI, OSAKA, RING, SAKURAJIMA, SMALL, type Kind } from '../src/data/lines/JO.ts';
import { LINES } from '../src/data/lines/index.ts';
import { trialPlan } from './ringTrial.ts';
import { after, dialAt, dialTo, lapOf, near, offset, poseAt, seenAt, SPILL, stationAt, STEP, stepOf, toward } from '../src/ui/ringShape.ts';

const line = lineAt(8), [, Z] = RING, sum = (l: number[]) => l.reduce((a, b) => a + b, 0), kinds = (s: string) => [...s] as Kind[];
const known = new Map<string, Result>(), solve = (s: string) => { if (!known.has(s)) known.set(s, evaluate(line, level, trialPlan(kinds(s), line), line.params!)); return known.get(s)!; };
const top = (r: Result) => Math.max(...[r.up, r.down].flatMap((x) => x.crowd.flatMap((c) => c.slice(0, Z).map((v) => v ?? 0))));

describe('環的走法', () => {
  it('挑近的一邊；天王寺的兩個編號算同一站', () => {
    expect(tripOf(line, 3, 7)).toMatchObject({ legs: [[3, 7]] });
    expect(tripOf(line, 3, 0).legs).toEqual([[3, 0]]); expect(tripOf(line, 17, 0).legs).toEqual([[17, Z]]);
    expect(tripOf(line, 17, 2)).toMatchObject({ legs: [[17, Z], [0, 2]], over: 1 }); expect(tripOf(line, 2, 17)).toMatchObject({ legs: [[2, 0], [Z, 17]], over: -1 });
    // 關西空港到大阪走西邊，不必換；到鶴橋走東邊，要在天王寺換
    expect(tripOf(line, AIRPORT, OSAKA).legs).toEqual([[AIRPORT, OSAKA]]);
    const east = tripOf(line, AIRPORT, 3); expect(east.legs).toEqual([[AIRPORT, Z], [0, 3]]); expect(east.over).toBeUndefined();
  });
  it('改寫起訖不會多人也不會少人，每段都不超過半圈', () => {
    const { trips } = reroute(line, line.od!), half = line.stations[Z].km / 2;
    expect(sum(trips.map((t) => t.v))).toBe(sum(line.od!.flat()));
    for (const { o, q, trip } of trips) if (o < Z && q < Z) expect(trip.km).toBeLessThanOrEqual(half + 1e-9);
    expect(sum(line.od![Z])).toBe(0); expect(sum(line.od!.map((r) => r[Z]))).toBe(0);
  });
});

describe('一直繞的車', () => {
  const plan = trialPlan(kinds('LLLLL'), line), r = solve('LLLLL'), links = rotate(line, plan, r.trains, line.params!);
  it('從一端離開，由另一端同方向繼續，不掉頭也不必有折返設備', () => {
    r.trains.forEach((t, k) => {
      if (plan.services[t.service].id !== 'L') return;
      const next = r.trains[links[k].next!];
      expect(next.dir).toBe(t.dir); expect(plan.services[next.service].id).toBe('L');
      expect(links[k].wait).toBeGreaterThanOrEqual(line.params!.dwell); expect(links[k].wait).toBeLessThan(line.params!.turnback);
      expect((((t.run.at(-1)!.arr + links[k].wait - next.run[0].dep) % 3600) + 3600) % 3600).toBe(0);
    });
    const bare = { services: plan.services.filter((s) => s.id === 'L'), hardware: { ...plan.hardware, points: {}, depot: [] } }, only = evaluate(line, level, bare, line.params!);
    expect(only.noTurn).toEqual([]); expect(only.conflicts).toEqual([]);
    // 每 3 分鐘一班、一圈大約 33 分鐘：每個方向 11 列左右
    expect(only.fleet).toBeGreaterThan(20); expect(only.fleet).toBeLessThan(25);
  });
  it('繞過天王寺的人坐在車上不必下車，時間接近直接繞過去；沒有人搭不到車', () => {
    const od = line.od!.map((l) => l.map(() => 0)); od[17][2] = 1000;
    const [a] = assignBoth({ ...line, od }, od, plan, atStations(r.trains), line.params!);
    const t = r.trains.find((x) => plan.services[x.service].id === 'L' && x.dir > 0)!, at = (i: number) => t.run.find((x) => x.i === i)!, ride = at(Z).arr - at(17).dep + at(2).arr - at(0).dep;
    expect(a.time[17][2]).toBeGreaterThan(ride); expect(a.time[17][2]).toBeLessThan(ride + 300);
    expect(a.stranded).toBe(0); expect(a.riders).toBeCloseTo(1000, 3); expect(r.up.stranded + r.down.stranded).toBe(0);
    expect(sum(a.on.map((x) => x[0]))).toBeCloseTo(1000, 3);
  });
  it('全部都是環：沒有人被甩出去，郊外的人全部要換車', () => { expect(r.ring!.thrown).toEqual([0, 0]); expect(r.ring!.change).toBeGreaterThan(9000); expect(r.conflicts).toEqual([]); });
  it('沒有環的車時，想繞過天王寺的人全部被甩出去', () => { const v = solve('ASNNW').ring!; expect(v.change).toBeLessThan(500); expect(v.thrown[0]).toBeGreaterThan(3500); });
});

describe('題目', () => {
  /** 規劃時的算法：把繞過天王寺的人當成兩趟，被甩的人照班次比例估，門檻是 6,500、130%、10 分、4,000 */
  const flat = flatten(line, line.od!), old = { ...line, ring: undefined, od: flat }, R = Array.from({ length: Z + 1 }, (_, i) => i);
  const first = (s: string) => {
    const r = evaluate(old, level, trialPlan(kinds(s), line), line.params!), n = (c: string) => [...s].filter((x) => x === c).length, down = r.trains.filter((t) => t.dir < 0);
    let m = 0, w = 0;
    for (const a of SMALL) for (const b of R) for (const x of [r.up, r.down]) if (x.time[a][b] > 0) { m += flat[a][b] * x.time[a][b]; w += flat[a][b]; }
    const change = sum(down.map((t, k) => (t.run[0].i > Z && t.run[0].i <= NARA ? r.down.off[k][Z] ?? 0 : 0))) - sum(flat.slice(Z + 1, NARA + 1).map((l) => l[Z]));
    const thrown = (sum(R.slice(1, Z).map((a) => flat[a][Z])) * (n('A') + n('W') + n('N'))) / (5 - n('S')) + (sum(R.slice(0, NISHI).flatMap((a) => R.slice(NISHI + 1).map((b) => flat[a][b]))) * n('S')) / 5;
    return change <= 6500 && top(r) <= 130 && m / w / 60 <= 10 && thrown <= 4000;
  };
  const now = (s: string) => { const r = solve(s); return r.ring!.change <= LIMITS.change && top(r) <= LIMITS.peak && r.localMin <= LIMITS.small && r.ring!.thrown[0] <= LIMITS.thrown; };
  it('換成正式客流，原本的門檻與算法不改，至少三種組合解得開', () => { for (const s of ['LLLNW', 'ALLLN', 'ALLWL', 'ASLWL']) expect([s, first(s)]).toEqual([s, true]); }, 30000);
  it('換算過的門檻，同樣的組合也解得開；其中有完全沒有撞線的', () => { for (const s of ['LLLNW', 'ALLLN', 'ALLWL', 'ASLWL']) expect([s, now(s)]).toEqual([s, true]); expect(solve('LLLNW').conflicts).toEqual([]); }, 30000);
  it('全部不飛與全部飛出去都解不開', () => { for (const s of ['LLLLL', 'ASNNW', 'ANSNW', 'ASWNN', 'ASNWN']) { expect([s, first(s)]).toEqual([s, false]); expect([s, now(s)]).toEqual([s, false]); } }, 30000);
});

describe.each([['電腦', 1440, false], ['手機', 600, true], ['很寬的螢幕', 3840, false]] as const)('無盡拖曳：%s', (_, size, vert) => {
  const lap = lapOf(line), step = stepOf(size, vert, lap), M = size / 2 + SPILL;
  const plan = trialPlan(kinds('LLLNW'), line), r = solve('LLLNW'), links = rotate(line, plan, r.trains, line.params!);
  it('一圈比畫面寬，站距不小於設定', () => { expect(step).toBeGreaterThanOrEqual(vert ? STEP.tall : STEP.wide); expect(lap * step).toBeGreaterThanOrEqual(size + 2 * SPILL); });
  it.each([1, -1])('往同一個方向（%i）拖三圈：車站接得上、不會跳、點到的是看到的那一站', (way) => {
    const start = 4.3, moves = 3 * lap * 40, seen = new Set<number>();
    let before: number[] = [];
    for (let n = 0; n <= moves; n++) {
      const view = start + (way * n) / 40, at = Array.from({ length: lap }, (_, i) => offset(i, view, step, lap));
      at.forEach((x, i) => {
        if (Math.abs(x) > M) return;
        if (Math.abs(x) < size / 2) seen.add(i);
        // 只有在畫面外才會搬到另一端
        if (before.length && Math.abs(before[i]) <= M) expect(Math.abs(x - before[i])).toBeLessThan(step / 40 + 1e-6);
        expect(stationAt(x, view, step, lap)).toBe(i);
      });
      // 相鄰的站一直是一格
      if (n % 40 === 0) at.forEach((x, i) => { const y = at[(i + 1) % lap]; if (Math.abs(x) < size / 2 || Math.abs(y) < size / 2) expect(y - x).toBeCloseTo(step, 6); });
      before = at;
    }
    expect(seen.size).toBe(lap);
    const again = Array.from({ length: lap }, (_, i) => offset(i, start + way * 3 * lap, step, lap));
    again.forEach((x, i) => expect(x).toBeCloseTo(offset(i, start, step, lap), 6));
  });
  it('跟著一班環的車繞三圈：每一刻都在畫面上，經過天王寺也不消失、不跳', () => {
    for (const dir of [1, -1]) {
      let time = 8 * 3600, id = seenAt(line, r, links, time).find((s) => s.dir === dir && plan.services[r.trains[s.k].service].id === 'L')!.id, u = seenAt(line, r, links, time).find((s) => s.id === id)!.v, gone = 0;
      for (; Math.abs(gone) < 3 * lap; time += 5) {
        const l = seenAt(line, r, links, time);
        let s = l.find((x) => x.id === id);
        if (!s) { id = after(line, r, links, id)!; s = l.find((x) => x.id === id); }
        expect(s).toBeDefined();
        const d = near(s!.v - u, lap), p = poseAt(line, s!, u, step, vert);
        expect(d * dir).toBeGreaterThanOrEqual(-1e-9); expect(Math.abs(d)).toBeLessThan(0.2); expect(Math.abs(vert ? p.y : p.x)).toBeLessThan(step * 0.2);
        gone += d; u = s!.v;
      }
      expect(time - 8 * 3600).toBeLessThan(3 * 45 * 60);
    }
  });
  it('飛出去的車離開天王寺，順著支線走，不會跳', () => {
    const k = r.trains.findIndex((t) => t.dir > 0 && plan.services[t.service].id === 'N'), dep = r.trains[k].run[0].dep;
    let old: { x: number; y: number } | null = null, far = 0;
    for (let t = 1; ; t += 2) { const s = seenAt(line, r, links, dep + 36000 + t).find((x) => x.id === `${k}:10`); if (!s) break; const p = poseAt(line, s, 0, step, vert); if (s.v > 17) { if (old) expect(Math.hypot(p.x - old.x, p.y - old.y)).toBeLessThan(20); old = p; far = s.v; } }
    expect(far).toBeGreaterThan(NARA - 0.05);
  });
  it('轉到指定的站走近的一邊', () => { expect(toward(40.2, 1, lap)).toBeCloseTo(39); expect(toward(17, 2, lap)).toBe(21); expect(toward(-20, 18, lap)).toBe(-20); });
});

it('小圓環點哪裡就是哪裡：天王寺在下、京橋在右上、大阪在上', () => {
  for (const u of [0, 3.5, 7, 13, 18.9]) expect(dialTo(dialAt(u, 19), 19)).toBeCloseTo(u, 6);
  expect(Math.sin(dialAt(0, 19))).toBeCloseTo(1); expect(Math.cos(dialAt(7, 19))).toBeGreaterThan(0.5); expect(Math.sin(dialAt(OSAKA, 19))).toBeLessThan(-0.9); expect(plain(line, Z)).toBe(0); expect(SAKURAJIMA).toBe(31);
});
it('除了大阪，其他路線都沒有環，也沒有專用折返月台', () => { for (const d of Object.values(LINES).filter((x) => x.id !== 'JO')) { expect(d.line.ring).toBeUndefined(); expect(d.line.bay).toBeUndefined(); expect(d.line.stations.length).toBeGreaterThan(1); } });
