import type { RealFlow } from '../data/realFlow.ts';
import { flatten, plain, tripOf } from './ring.ts';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
/** 每小時的人數，以最擠的一小時為 1。6 時到 23 時；參考一般通勤路線的形狀 */
export const SHAPE = [0.24, 0.78, 1, 0.45, 0.24, 0.2, 0.2, 0.21, 0.22, 0.27, 0.36, 0.56, 0.68, 0.5, 0.34, 0.28, 0.22, 0.11];
/** 有多像早上（1）或傍晚（0）；傍晚是早上的反方向 */
export const EARLY = [1, 1, 1, 0.88, 0.7, 0.58, 0.52, 0.48, 0.42, 0.34, 0.24, 0.1, 0.04, 0.06, 0.08, 0.1, 0.12, 0.2];

/** 站名、離第 0 站幾公里、本站一天上下車的人（千人）、住在附近的比例、從別線轉來轉走的人（千人）、早上轉進這條線的比例 */
export type Row = [name: string, km: number, people: number, live: number, change: number, into: number];
export interface Forecast {
  rows: Row[];
  /** 支線接在主線後面，寫出支線的第一站接在哪一站 */ parent?: Record<number, number>;
  /** 環狀線：剪開的那一站的兩個編號，見 ring.ts。人數只寫在起點，終點寫 0 */ ring?: [number, number];
  /** 【校準】早上最擠的一小時，from 站往起點方向開出的人數是 people；way 是 1 時改看往站號遞增方向進站的人數。沒有寫就照各站一天的人數 */
  section?: { from: number; people: number; way?: number };
  /** 【旅行距離傾向】公里 */ far?: number; /** 【短程少搭車】幾公里以內多半走路或騎車 */ near?: number;
  shape?: number[]; early?: number[];
  /** 另外加上去的旅客（例如機場），每小時一張表 */ extra?: number[][][];
  /** 不算在這條線的起訖，例如兩端都在本線上的人，他們搭的是本線的車 */ omit?: (i: number, j: number) => boolean;
  /** 已經知道一天之中從哪一站到哪一站各幾人時，直接用它，不推估 */ od?: number[][];
}
export interface Forecasted { hours: RealFlow[]; /** 經過「a 站的前一站到 a 站」這一段的人：往起點、往終點 */ back(m: number[][], a: number): number; ahead(m: number[][], a: number): number }

/** 沒有公開起訖資料的路線，共用這一份推估方法。tools/forecast 與路線工坊都用它 */
export function forecast({ rows, parent = {}, section, far = 20, near = 2, shape = SHAPE, early = EARLY, extra, omit = () => false, od: known, ring }: Forecast): Forecasted {
  const n = rows.length, up = rows.map((_, i) => parent[i] ?? i - 1), chain = (i: number) => { const l: number[] = []; for (let v = i; v >= 0; v = up[v]) l.push(v); return l; }, chains = rows.map((_, i) => chain(i));
  const meet = (a: number, b: number) => chains[a].find((v) => chains[b].includes(v))!, tree = { ring, parent: up, stations: rows.map((r) => ({ km: r[1] })) as never }, km = (a: number, b: number) => ring ? tripOf(tree, a, b).km : rows[a][1] + rows[b][1] - 2 * rows[meet(a, b)][1];
  const on = rows.map((r) => r[2] * r[3] + r[4] * r[5]), out = rows.map((r) => r[2] * (1 - r[3]) + r[4] * (1 - r[5])), even = sum(on) / sum(out), off = out.map((v) => v * even);
  const flip = (m: number[][]) => m.map((_, i) => m.map((r) => r[i])), back = (raw: number[][], a: number) => { const m = ring ? flatten(tree, raw) : raw; let v = 0; for (let i = 0; i < n; i++) if (chains[i].includes(a)) for (let j = 0; j < n; j++) if (!chains[j].includes(a)) v += m[i][j]; return v; }, ahead = (m: number[][], a: number) => back(flip(m), a);
  let od: number[][];
  // 一整天的人攤到各小時：最擠的一小時佔 1 / 全部形狀的和
  if (known) od = known.map((r) => r.map((v) => v / sum(shape)));
  else {
    // 反覆調整，讓每站的上車與下車人數比例都對得上
    od = rows.map((_, i) => rows.map((_, j) => { if (i === j || omit(i, j) || (ring && (i === ring[1] || j === ring[1] || plain(tree, i) === plain(tree, j)))) return 0; const d = km(i, j); return Math.exp(-d / far) * (d < near ? 0.2 : 1); }));
    for (let k = 0; k < 300; k++) {
      for (let i = 0; i < n; i++) { const f = on[i] / (sum(od[i]) || 1); od[i] = od[i].map((v) => v * f); }
      for (let j = 0; j < n; j++) { const f = off[j] / (sum(od.map((r) => r[j])) || 1); for (const r of od) r[j] *= f; }
    }
    // 沒有校準的數字時：各站上下車人數的一半，就是一天搭乘的人數
    const k = section ? section.people / ((section.way ?? 0) > 0 ? ahead : back)(od, section.from) : (sum(rows.map((r) => r[2] + r[4])) * 500) / sum(od.map(sum)) / sum(shape);
    od = od.map((r) => r.map((v) => v * k));
  }
  const part = (_: Row, a: number, b: number) => (a + b ? b / (a + b) : 0), xin = rows.map((r) => part(r, r[2] * r[3], r[4] * r[5])), xout = rows.map((r) => part(r, r[2] * (1 - r[3]), r[4] * (1 - r[5])));
  const hours = shape.map((s, h) => {
    const e = early[h], more = extra?.[h], m = od.map((r, i) => r.map((v, j) => Math.round(s * (e * v + (1 - e) * od[j][i]) + (more?.[i][j] ?? 0)))), ups = m.map(sum), downs = m.map((_, j) => sum(m.map((r) => r[j]))), mix = (a: number[], b: number[], i: number) => e * a[i] + (1 - e) * b[i];
    return { hour: h + 6, od: m, tin: ups.map((v, i) => Math.round(v * mix(xin, xout, i))), tout: downs.map((v, i) => Math.round(v * mix(xout, xin, i))) };
  });
  return { hours, back, ahead };
}
