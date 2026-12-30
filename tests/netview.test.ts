import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Turning } from '../src/core/live.ts';
import type { Pose } from '../src/core/pose.ts';
import { newThrough, THRU } from '../src/core/through.ts';
import { JUNCTIONS } from '../src/data/junctions.ts';
import { NETWORK, parentOf, type LineId, type NetLine } from '../src/data/network.ts';

// 畫面的時鐘在載入時會讀系統的動態效果設定，測試環境沒有，先補上
let v: typeof import('../src/ui/NetView.tsx');
beforeAll(async () => { vi.stubGlobal('matchMedia', () => ({ matches: false })); v = await import('../src/ui/NetView.tsx'); });

type P = { x: number; y: number };
const ALL = Object.keys(NETWORK) as LineId[];
const far = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const toSeg = (p: P, a: P, b: P) => { const l = far(a, b) ** 2, f = l ? Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l)) : 0; return Math.hypot(a.x + f * (b.x - a.x) - p.x, a.y + f * (b.y - a.y) - p.y); };
const toLine = (p: P, l: P[]) => Math.min(...l.slice(1).map((b, i) => toSeg(p, l[i], b)));
const side = (a: P, b: P, c: P) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const crosses = (l: P[]) => { for (let i = 1; i < l.length; i++) for (let j = i + 2; j < l.length; j++) { const [a, b, c, d] = [l[i - 1], l[i], l[j - 1], l[j]]; if (side(a, b, c) * side(a, b, d) < -1e-6 && side(c, d, a) * side(c, d, b) < -1e-6) return true; } return false; };
const make = (stations: [number, number][], bends: NetLine['bends'] = {}): NetLine => ({ id: 'R', names: stations.map(() => ''), stations: stations.map(([x, y]) => ({ x, y, side: 'n' as const })), bends });
const whole = (r: { s: number }[]) => [r[0].s, r.at(-1)!.s] as const;

describe('與路線平行的線', () => {
  const corners: [string, NetLine][] = [
    ['45 度，圓角', make([[0, 0], [160, 60]], { 0: [[100, 0]] })],
    ['90 度，圓角', make([[0, 0], [100, 100]], { 0: [[100, 0]] })],
    ['車站在 45 度的轉角', make([[0, 0], [100, 0], [160, 60]])],
    ['車站在 90 度的轉角', make([[0, 0], [100, 0], [100, 100]])],
    ['連續兩個轉折', make([[0, 0], [150, 100]], { 0: [[100, 0], [150, 50]] })],
  ];
  it.each(corners)('%s：直線與轉彎處都保持距離，不打結', (_, l) => {
    const g = v.geoOf(l), run = g.runs[0], [a, z] = whole(run), mid = v.traceOf(run, [[a, 0], [z, 0]]);
    for (const o of [-26, -15, -8, 8, 15, 26]) {
      const p = v.traceOf(run, [[a, o], [z, o]]);
      expect(crosses(p)).toBe(false);
      for (const q of p) { const d = toLine(q, mid); expect(d).toBeGreaterThan(Math.abs(o) - 0.3); expect(d).toBeLessThan(Math.abs(o) * Math.SQRT2 + 0.3); } // 尖角最遠是根號 2 倍
    }
  });
  it('直線路段的距離剛好是 o，正的在行進方向右側', () => {
    const g = v.geoOf(make([[0, 0], [100, 0]]));
    expect(v.pointOf(g.runs[0], 40, 15)).toEqual({ x: 40, y: 15 });
    expect(v.pointOf(g.runs[0], -10, 15)).toEqual({ x: -10, y: 15 });
    expect(v.pointOf(g.runs[0], 112, -15)).toEqual({ x: 112, y: -15 });
  });
  it('每一條真實路線，兩股軌道與五條色帶都不打結、不貼到中線', () => {
    // 大阪環狀線繞回起點，一定會碰到自己。它用自己的主畫面（RingView），不會出現在這個檢視
    for (const id of ALL.filter((x) => x !== 'JO')) for (const run of v.geoOf(NETWORK[id]).runs) {
      const [a, z] = whole(run), mid = v.traceOf(run, [[a, 0], [z, 0]]);
      for (const k of [0.3, 0.5, 0.9, 1.6, 4]) {
        const c = v.symbolOf(k) / k, five = (v.bandAt(4, 5) * v.pitchOf(k, 5)) / k;
        for (const o of [15 * c, five].flatMap((w) => [w, -w])) {
          const p = v.traceOf(run, [[a, o], [z, o]]);
          expect(crosses(p), `${id} ${k} ${o}`).toBe(false);
          expect((Math.abs(o) - Math.min(...p.map((q) => toLine(q, mid)))) * k, `${id} ${k} ${o}`).toBeLessThan(0.3); // 畫面上差不到 0.3 px
        }
      }
    }
  });
});

describe('站的位置換成座標', () => {
  it('整數就是車站，兩站之間沿著那一段連續前進', () => {
    for (const id of ALL) {
      const l = NETWORK[id], g = v.geoOf(l);
      l.stations.forEach((s, i) => expect(far(v.posAt(g, i), s)).toBeLessThan(1e-6));
      for (let k = 0; k < l.stations.length - 1; k++) {
        const from = l.stations[parentOf(l, k + 1)], step = (g.secs[k].z - g.secs[k].a) / 200;
        let old: P = from;
        for (let f = 1; f <= 200; f++) { const p = v.posAt(g, k + Math.min(f / 200, 1 - 1e-7)); expect(far(old, p), `${id} ${k} ${f}`).toBeLessThan(step * 1.01 + 1e-4); old = p; }
        expect(far(old, l.stations[k + 1])).toBeLessThan(1e-3);
      }
    }
  });
  it('過彎時角度慢慢變，不會突然跳', () => {
    const g = v.geoOf(make([[0, 0], [100, 0], [100, 100]]));
    let old = v.posAt(g, 0.5, 0, 12).angle;
    for (let p = 0.5; p <= 1.5; p += 0.005) { const { angle } = v.posAt(g, p, 0, 12); expect(Math.abs(angle - old)).toBeLessThan(0.12); old = angle; }
    expect(v.posAt(g, 1, 0, 12).angle).toBeCloseTo(Math.PI / 4);
  });
  it('只畫已經做好的車站', () => {
    const g = v.geoOf(NETWORK.R, 28);
    expect([g.runs.length, g.at.length, g.secs.length]).toEqual([1, 28, 27]);
    expect(v.geoOf(NETWORK.R).runs.length).toBe(2);
  });
});

describe('色帶', () => {
  it('只畫起訖站之間，兩端對準車站', () => {
    const g = v.geoOf(NETWORK.R, 28);
    for (const [from, to] of [[0, 27], [4, 21], [9, 10]]) expect(v.rangeOf(g, from, to)).toEqual([{ run: 0, a: g.at[from].s, z: g.at[to].s }]);
    expect(v.rangeOf(g, 5, 5)).toEqual([]);
  });
  it('跨到支線時分成兩段，支線從分岔站開始', () => {
    const l = NETWORK.O, g = v.geoOf(l), first = +Object.keys(l.parent!)[0], out = v.rangeOf(g, 0, l.stations.length - 1);
    expect(out).toHaveLength(2);
    expect(far(v.pointOf(g.runs[out[1].run], out[1].a), l.stations[l.parent![first]])).toBeLessThan(1e-6);
  });
  it('並排置中，間距不超過平行路線的大小', () => {
    expect([0, 1, 2].map((j) => v.bandAt(j, 3))).toEqual([-1, 0, 1]);
    for (const k of [0.3, 1, 4]) for (const n of [1, 3, 5]) { const p = v.pitchOf(k, n); expect(p).toBeGreaterThan(2); expect(p).toBeLessThanOrEqual(19); }
  });
});

it('縮放有上下限，地圖拖不出畫面', () => {
  const [W, H] = [1440, 560], a = v.clampView({ k: 0.01, x: 0, y: 0, fit: false }, W, H), b = v.clampView({ k: 99, x: -9999, y: 9999, fit: false }, W, H);
  expect(a.k).toBeGreaterThan(0.4);
  expect(b.k).toBe(4);
  expect(b.x).toBeGreaterThan(0); expect(b.y).toBeLessThan(1070);
});

describe('跨線橫渡線', () => {
  it('牌子寫另一條線與直通車的終點；停開時寫那條線的終點', async () => {
    const { linkInfo } = await import('../src/ui/LineView.tsx'), [j] = JUNCTIONS, base = { j, twin: null, onOpen: () => {} };
    expect(linkInfo({ ...base, side: 0, state: 'open', through: null })).toMatchObject({ id: 'G', at: 7, far: 9, built: false, way: '往新店' });
    expect(linkInfo({ ...base, side: 1, state: 'built', through: null })).toMatchObject({ id: 'R', at: 9, far: 7, built: true, way: '往淡水' });
    expect(linkInfo({ ...base, side: 1, state: 'built', through: { ...newThrough(j), ends: [21, 18] } }).way).toBe('往北投');
  });
  it('直通車到跨線站不掉頭，停車時間到了就離開；其他車照舊', async () => {
    const { handOver, passOn } = await import('../src/ui/LineView.tsx'), p: Pose = { id: THRU, dir: -1, x: 7, dx: 0, lane: -1, spin: 0.2, alpha: 1, full: 0, color: '#000' };
    expect(passOn(p, 7, 24, 0.5)).toMatchObject({ spin: 0, dx: -12, lane: 0, alpha: 0.5 });
    for (const [q, at] of [[p, undefined], [p, 9], [{ ...p, id: 'full' }, 7], [{ ...p, dir: 1 as const }, 7]] as const) expect(passOn(q, at, 24, 0.5)).toBe(q);
    const turn = (id: string) => ({ at: 1000, cross: false, leave: 1500, gone: null, early: null, into: {}, ride: { service: { id }, dir: -1, run: [{ i: 8, arr: 0, dep: 30 }, { i: 7, arr: 100, dep: 125 }] } }) as unknown as Turning;
    const at = (time: number, ...turning: Turning[]) => ({ time, cars: [], turning }), plain = at(1010, turn('full'));
    expect(handOver(plain, 7).stage).toBe(plain);
    expect(handOver(at(1010, turn(THRU)), 7)).toMatchObject({ left: 0, stage: { turning: [{ into: undefined }] } });
    expect(handOver(at(1040, turn(THRU)), 7).left).toBeCloseTo(0.5);
    expect(handOver(at(1060, turn(THRU), turn('full')), 7).stage.turning).toHaveLength(1);
  });
});
