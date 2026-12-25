import { describe, expect, it } from 'vitest';
import { PAIRS } from '../src/data/flow/cks.ts';
import { FLOWS as G } from '../src/data/flow/G.ts';
import { FLOWS as R } from '../src/data/realFlow.ts';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0), col = (m: number[][], k: number) => sum(m.map((r) => r[k]));

describe('中正紀念堂換車的配對', () => {
  it('6 時到 23 時共 18 個小時，古亭到新店 9 站、台大醫院到淡水 20 站，都是非負整數', () => {
    expect(PAIRS.map((p) => p.hour)).toEqual(Array.from({ length: 18 }, (_, i) => 6 + i));
    for (const p of PAIRS) {
      expect(p.to0.map((r) => r.length)).toEqual(Array(9).fill(20)); expect(p.to1.map((r) => r.length)).toEqual(Array(20).fill(9));
      expect([...p.to0, ...p.to1].flat().every((v) => Number.isInteger(v) && v >= 0)).toBe(true);
      expect(sum(p.to0.flat())).toBeGreaterThan(0); expect(sum(p.to1.flat())).toBeGreaterThan(0);
    }
  });
  it('換車的人是兩條線客流的一部分，每一站都不超過該線的人數', () => {
    const over: string[] = [];
    for (const p of PAIRS) {
      const g = G.find((f) => f.hour === p.hour)!, r = R.find((f) => f.hour === p.hour)!;
      const check = (what: string, n: number, cap: number) => { if (n > cap) over.push(`${p.hour} 時 ${what}：${n} > ${cap}`); };
      for (let i = 0; i < 9; i++) { check(`綠 ${10 + i}→9`, sum(p.to0[i]), g.od[10 + i][9]); check(`綠 9→${10 + i}`, col(p.to1, i), g.od[9][10 + i]); }
      for (let k = 0; k < 20; k++) { check(`紅 7→${8 + k}`, col(p.to0, k), r.od[7][8 + k]); check(`紅 ${8 + k}→7`, sum(p.to1[k]), r.od[8 + k][7]); }
      check('綠轉出', sum(p.to0.flat()), g.tout[9]); check('紅轉入', sum(p.to0.flat()), r.tin[7]); check('紅轉出', sum(p.to1.flat()), r.tout[7]); check('綠轉入', sum(p.to1.flat()), g.tin[9]);
    }
    expect(over).toEqual([]);
  });
  it('早上往市區的人多，傍晚回新店的人多', () => {
    const at = (h: number) => PAIRS.find((p) => p.hour === h)!;
    expect(sum(at(8).to0.flat())).toBeGreaterThan(sum(at(8).to1.flat())); expect(sum(at(18).to1.flat())).toBeGreaterThan(sum(at(18).to0.flat()));
  });
});
