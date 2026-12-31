import type { Dir, Line, Plan, Train } from './types.ts';
import { backAt, turnAt } from './hardware.ts';
import { HOUR, type Params } from './params.ts';
import { rotate, type Link } from './rotation.ts';
import { dwellAt, tracksOf } from './schedule.ts';
import { forksOf, isEnd, stopsAt } from './route.ts';

/** 故障：往 dir 的車在 from 到 to 之間，不能從 i 站開出。i 是分岔站、dir 是 1 時，各支線都不能開 */
export interface Block { i: number; dir: Dir; from: number; to: number }

/** 自己決定哪班車要等：直接加長 late（[第幾班車][第幾站] 發車時晚幾秒），有改就回傳 true。其他規則都成立之後才會問 */
export type Gate = (late: number[][]) => boolean;

/**
 * 單側不通時，每班車實際的時刻。順序不變，只會晚：
 * 前車沒走，後車就在車站等；到終點晚了，接著開的那一班也晚發。
 * 停車時多留的秒數與掉頭的空檔可以補回延誤。
 * 班表每小時重複，所以算出來的也是每小時重複的班表，延誤要在一小時內消化完；消化不完時回傳 null。
 */
/* 展開成好幾小時的班表（turns.ts）另外給 period、接續與 gate */
export function delayed(line: Line, plan: Plan, trains: Train[], block: Block | null, p: Params, o: { period: number; links?: Link[]; gate?: Gate } = { period: HOUR }): Train[] | null {
  const mod = (t: number) => ((t % o.period) + o.period) % o.period;
  const tracks = tracksOf(line, plan, null, new Set()), links = o.links ?? rotate(line, plan, trains, p);
  /** 變數是 [第幾班車, 第幾站] 發車時晚了幾秒；每條規則是「後者至少晚：前者晚的秒數 − 餘裕」 */
  const late = trains.map((t) => new Array<number>(t.run.length - 1).fill(0));
  const rules: { k: number; r: number; j: number; q: number; slack: number }[] = [];
  const rule = (k: number, r: number, j: number, q: number, slack: number) => { if (slack >= 0 && late[k][r] !== undefined && late[j][q] !== undefined && /* 展開的班表頭尾不相接，後面的晚點不會繞回前面 */ !(o.gate && trains[j].run[q].dep > trains[k].run[r].dep + o.period / 2)) rules.push({ k, r, j, q, slack }); };
  trains.forEach((t, k) => {
    const s = plan.services[t.service];
    for (let r = 1; r < t.run.length - 1; r++) { const { i, arr, dep } = t.run[r]; rule(k, r, k, r - 1, dep - arr - (stopsAt(s, i, line) ? Math.min(dep - arr, dwellAt(s, i, p)) : 0));
      // 袋狀軌不是用來等前車的，要等就在前一站等
      if (!Number.isInteger(i) && dep === arr) rule(k, r - 1, k, r, 0);
    }
    const { next, wait } = links[k];
    if (next !== null) rule(next, 0, k, t.run.length - 2, wait - backAt(line, plan.hardware, t.run.at(-1)!.i, t.dir, p, t.run[0].i));
  });
  // 同一段軌道上的前後車
  const sections = new Map<string, { k: number; r: number }[]>();
  trains.forEach((t, k) => { for (let r = 0; r < t.run.length - 1; r++) { const a = t.run[r].i, b = t.run[r + 1].i, key = `${a}:${b}:${(t.outer ? t.outer.includes(tracks.sec(a, b)) : tracks.quad(a, b) && t.fast) ? 1 : 0}`; sections.set(key, [...(sections.get(key) ?? []), { k, r }]); } });
  for (const l of sections.values()) {
    if (l.length < 2) continue;
    l.sort((x, y) => mod(trains[x.k].run[x.r].dep) - mod(trains[y.k].run[y.r].dep));
    l.forEach(({ k, r }, n) => {
      const { k: j, r: q } = l[(n + l.length - 1) % l.length], a = trains[k].run, b = trains[j].run, gap = mod(a[r].dep - b[q].dep), reach = gap + (a[r + 1].arr - a[r].dep) - (b[q + 1].arr - b[q].dep);
      rule(k, r, j, q, Math.min(gap, reach) - p.headway);
      // 由這站發車的前車還沒走，後車就停在前一站，不能先進站
      if (!q && r) rule(k, r - 1, j, 0, Math.max(0, gap - (a[r].dep - a[r].arr) - p.platformClear));
      // 前車還停在下一站的月台；中間那班可能在待避線超車，所以往前看兩班
      for (const x of [1, 2]) {
        const { k: m, r: z } = l[(n + 2 * l.length - x) % l.length], c = trains[m].run;
        if (m !== k && z + 1 < c.length - 1) rule(k, r, m, z + 1, mod(a[r + 1].arr - c[z + 1].arr) - (c[z + 1].dep - c[z + 1].arr) - p.platformClear);
      }
    });
  }
  // 從不同支線開進分岔站的前後車：進站要隔開，也要等前車離開月台
  for (const f of forksOf(line)) {
    const l = trains.flatMap((t, k) => { const r = t.dir < 0 ? t.run.findIndex((c) => c.i === f) : 0; return r > 0 ? [{ k, r }] : []; }).sort((x, y) => mod(trains[x.k].run[x.r].arr) - mod(trains[y.k].run[y.r].arr));
    l.forEach(({ k, r }, n) => { for (const x of [1, 2]) {
      const { k: j, r: q } = l[(n + 2 * l.length - x) % l.length], a = trains[k].run, b = trains[j].run;
      if (j === k || a[r - 1].i === b[q - 1].i) continue;
      const gap = mod(a[r].arr - b[q].arr);
      rule(k, r - 1, j, q - 1, gap - p.headway);
      if (q < b.length - 1) rule(k, r - 1, j, q, gap - (b[q].dep - b[q].arr) - p.platformClear);
    } });
  }
  // 側線只停一班：前一班開走後，下一班才能進來
  const ends = new Map<string, number[]>();
  trains.forEach((t, k) => { const at = t.run.at(-1)!.i; if (!isEnd(line, at)) { const key = `${at}:${t.dir}`; ends.set(key, [...(ends.get(key) ?? []), k]); } });
  for (const l of ends.values()) {
    l.sort((x, y) => mod(trains[x].run.at(-1)!.arr) - mod(trains[y].run.at(-1)!.arr));
    l.forEach((k, n) => { const j = l[(n + l.length - 1) % l.length], out = links[j]; if (j !== k && out.next !== null) rule(k, trains[k].run.length - 2, out.next, 0, mod(trains[k].run.at(-1)!.arr - trains[j].run.at(-1)!.arr) - out.wait - p.sidingClear); });
  }
  // 袋狀軌兩個方向共用：前一班離開後，下一班才能進來，不論是來掉頭還是等快車先過
  const pockets = new Map<number, { k: number; r: number; start: number; end: number; out: { k: number; r: number } | null }[]>();
  const enter = (at: number, u: { k: number; r: number; start: number; end: number; out: { k: number; r: number } | null }) => pockets.set(at, [...(pockets.get(at) ?? []), u]);
  trains.forEach((t, k) => {
    t.run.forEach((c, r) => { if (!Number.isInteger(c.i) && c.dep > c.arr && r) enter(c.i, { k, r: r - 1, start: c.arr, end: c.dep, out: { k, r } }); });
    const end = t.run.at(-1)!, turn = turnAt(line, plan.hardware, end.i, t.dir > 0 ? 'to' : 'from', t.run[0].i), { next, wait } = links[k];
    if (turn?.kind === 'siding') enter(turn.section + 0.5, { k, r: t.run.length - 2, start: end.arr, end: end.arr + wait - p.sidingClear, out: next === null ? null : { k: next, r: 0 } });
  });
  for (const l of pockets.values()) {
    l.sort((x, y) => mod(x.start) - mod(y.start));
    l.forEach((u, n) => { const v = l[(n + l.length - 1) % l.length]; if (v !== u && v.out) rule(u.k, u.r, v.out.k, v.out.r, mod(u.start - v.start) - (v.end - v.start)); });
  }
  for (let round = 0, moved = true; moved; round++) {
    if (round > (o.gate ? 4000 : 400)) return null;
    moved = false;
    for (const { k, r, j, q, slack } of rules) { const v = late[j][q] - slack; if (v > late[k][r] + 0.01) { late[k][r] = v; moved = true; } }
    if (block) trains.forEach((t, k) => {
      const r = t.run.findIndex((c) => c.i === block.i);
      if (t.dir !== block.dir || r < 0 || r >= t.run.length - 1) return;
      const at = mod(t.run[r].dep + late[k][r] - block.from);
      if (at < block.to - block.from - 0.5) { late[k][r] += block.to - block.from - at; moved = true; }
    });
    if (!moved && o.gate) moved = o.gate(late);
    if (late.some((l) => l.some((v) => v > (o.gate ? o.period / 4 : HOUR / 2)))) return null;
  }
  return trains.map((t, k) => ({ ...t, run: t.run.map((c, r) => ({ ...c, arr: c.arr + (r ? late[k][r - 1] : late[k][0]), dep: c.dep + (late[k][r] ?? late[k][r - 1]) })) }));
}
