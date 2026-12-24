import type { Dir, Line } from './types.ts';
import type { Params } from './params.ts';

/** 由各站進出人數與距離推算起訖人數；各站進站、出站合計與輸入一致 */
export function buildOD(line: Line, p: Params): number[][] {
  const st = line.stations, sumIn = st.reduce((a, s) => a + s.inn, 0), sumOut = st.reduce((a, s) => a + s.out, 0);
  const inn = st.map((s) => s.inn * p.demand), out = st.map((s) => (s.out * p.demand * sumIn) / sumOut);
  const m = st.map((a, o) => st.map((b, q) => (o === q ? 0 : inn[o] * out[q] * Math.exp(-Math.abs(a.km - b.km) / p.gravityKm))));
  for (let k = 0; k < 60; k++) {
    m.forEach((r, o) => { const s = r.reduce((a, b) => a + b, 0); for (let q = 0; q < r.length; q++) r[q] *= inn[o] / s; });
    for (let q = 0; q < st.length; q++) { let s = 0; for (const r of m) s += r[q]; for (const r of m) r[q] *= out[q] / s; }
  }
  return m;
}

/** 通過某區間（i 到 i+1）的人從哪裡來、到哪裡去 */
export function sectionFlow(od: number[][], section: number, dir: Dir) {
  const n = od.length, from = new Array<number>(n).fill(0), to = new Array<number>(n).fill(0);
  let total = 0;
  for (let o = 0; o < n; o++) for (let q = 0; q < n; q++) {
    if (dir > 0 ? o <= section && q > section : o > section && q <= section) { from[o] += od[o][q]; to[q] += od[o][q]; total += od[o][q]; }
  }
  return { from, to, total };
}
