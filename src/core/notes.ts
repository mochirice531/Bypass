import type { Conflict, Line, Plan, Result, Service } from './types.ts';
import { leaves } from './hardware.ts';
import { HOUR } from './params.ts';

const wrap = (d: number) => { const r = ((d % HOUR) + HOUR) % HOUR; return r > HOUR / 2 ? r - HOUR : r; };

/** 紅圈旁的小字：為什麼這裡算撞線。late：前車要停在 to 站讓車，但進站太晚 */
export function conflictNote(line: Line, plan: Plan, result: Result, c: Conflict): { text: string; late: boolean } {
  const [a, b] = [result.trains[c.a], result.trains[c.b]], sv = (k: number): Service => plan.services[result.trains[k].service];
  const say = (text: string, late = false) => ({ text, late });
  switch (c.kind) {
    case 'overtake': {
      // 圈在車站上，而且那裡有待避線：兩班都要停，所以超不了車
      if (plan.hardware.passing.includes(c.at) && Math.abs(line.stations[c.at].km - c.km) < 1e-6) return say('兩班都停，不能超車');
      return say('在這裡追上前車');
    }
    case 'close': {
      const u = a.run.find((r) => r.i === c.to), v = b.run.find((r) => r.i === c.to);
      if (u && v && Math.abs(line.stations[c.to].km - c.km) < 1e-6) {
        const d = wrap(u.arr - v.arr), [front, rear, name] = d > 0 ? [v, u, sv(c.b).name] : [u, v, sv(c.a).name];
        // 前車在這站的待避線讓後車先走，問題只在進站那一刻
        const lets = plan.hardware.passing.includes(c.to) && (!rear.stops || plan.hardware.platform.includes(c.to));
        if (lets && Math.abs(d) + (rear.dep - rear.arr) < front.dep - front.arr) return say(`${name}太晚進站，差 ${c.short} 秒`, true);
      }
      return say(`太近，差 ${c.short} 秒`);
    }
    case 'platform': return say(`前車還在月台，差 ${c.short} 秒`);
    case 'turn': return say(`${sv(c.a).name}${leaves(a) ? '跨線' : '掉頭'}，擋 ${c.short} 秒`);
    case 'siding': return say('袋狀軌已有車');
    case 'loop': return say('外側軌道已有車');
    case 'stay': return say('掉頭後沒有班次可接');
    case 'single': return say(`單線上同時有兩班車，差 ${c.short} 秒`);
    case 'full': return say(line.single![c.at] > 1 ? '兩股軌道都停滿了' : '前一班還沒開走');
    case 'empty': return say('側線裡沒有車可開');
  }
}

export const textWidth = (t: string, size = 11) => [...t].reduce((w, c) => w + (c.charCodeAt(0) < 256 ? 0.58 : 1) * size, 0);

export interface Spot { x: number; y: number; lines: string[] }
export interface Placed { x: number; y: number; anchor: 'start' | 'end' | 'middle' }
/** 小字放在圓的右、左、下、上，避開其他圓和已經放好的字；都放不下時不顯示（null） */
export function placeNotes(spots: Spot[], box: { x0: number; x1: number; y0: number; y1: number }, r = 15): (Placed | null)[] {
  const LH = 14, GAP = 6, taken = spots.map((s) => ({ l: s.x - r, r: s.x + r, t: s.y - r, b: s.y + r }));
  return spots.map((s) => {
    if (!s.lines.length) return null;
    const w = Math.max(...s.lines.map((t) => textWidth(t))), h = s.lines.length * LH;
    const tries: { anchor: Placed['anchor']; x: number; l: number; t: number }[] = [
      { anchor: 'start', x: s.x + r + GAP, l: s.x + r + GAP, t: s.y - h / 2 },
      { anchor: 'end', x: s.x - r - GAP, l: s.x - r - GAP - w, t: s.y - h / 2 },
      { anchor: 'middle', x: s.x, l: s.x - w / 2, t: s.y + r + 3 },
      { anchor: 'middle', x: s.x, l: s.x - w / 2, t: s.y - r - h - 18 }, // 上方留給次數
    ];
    for (const q of tries) {
      const me = { l: q.l, r: q.l + w, t: q.t, b: q.t + h };
      if (me.l < box.x0 || me.r > box.x1 || me.t < box.y0 || me.b > box.y1) continue;
      if (taken.some((o) => me.l < o.r && me.r > o.l && me.t < o.b && me.b > o.t)) continue;
      taken.push(me);
      return { x: q.x, y: q.t + 11, anchor: q.anchor };
    }
    return null;
  });
}
