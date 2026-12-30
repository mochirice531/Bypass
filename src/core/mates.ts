import type { Dir, Line, Plan, Service, Train } from './types.ts';
import { HOUR } from './params.ts';
import { isFork, linked, routeOf } from './route.ts';

/**
 * 從一條支線直接開到另一條支線的車，例如横浜到羽田。這種車要在分岔站換方向，不能寫成一種車。
 * 拆成兩種車，都從分岔站開始，代號互相指著對方（Service.mate）：開進分岔站的那一半，停一下就接著開另一半。
 * 其他地方把兩半當成各自獨立的車種，只有班次、名稱以外的設定要一起改，由 keepMates 維持。
 */
export const FLIP = 180; // 【在分岔站換方向，最少停幾秒】推估
export const SLACK = 120; // 【為了錯開別的車，最多再多停幾秒】

/** 直通車或接成同一班的車：在 from 那一站不掉頭 */
export const thru = (s: Pick<Service, 'link' | 'mate'>) => !!(s.link || s.mate);
/** 兩半裡排在後面的那一半。清單上的車種數只算一半 */
export const spareHalf = (s: Pick<Service, 'id' | 'mate'>) => !!s.mate && s.mate < s.id;
export const kindsIn = (l: Service[]) => l.filter((s) => !spareHalf(s)).length;

/** 兩半都在、都從同一個分岔站開往不同的支線，班次也一樣多 */
export function paired(line: Line, l: Service[], s: Service): boolean {
  const o = l.find((x) => x.id === s.mate);
  return !!o && o.mate === s.id && o.id !== s.id && o.from === s.from && isFork(line, s.from) && !linked(line, o.to, s.to) && s.departs.every((d, k) => d.length === o.departs[k].length && d.length === s.departs[0].length) && (s.cars ?? 0) === (o.cars ?? 0) && !s.couple && !o.couple;
}
/** 只剩一半的車種當成普通的車種 */
export const loose = (line: Line, p: Plan): Plan => (p.services.every((s) => !s.mate || paired(line, p.services, s)) ? p : { ...p, services: p.services.map((s) => { if (!s.mate || paired(line, p.services, s)) return s; const { mate: _, ...own } = s; return own; }) });

/** 改了一半，另一半跟著改：班次、長度、各時段的班次與刪除。起站離開分岔站，或改開到別條支線時，那一項不算 */
export function keepMates(line: Line, was: Plan, now: Plan): Plan {
  if (now === was || !now.services.some((s) => s.mate)) return now;
  const old = (id: string) => was.services.find((s) => s.id === id);
  let services = now.services.filter((s) => !s.mate || now.services.some((o) => o.id === s.mate)), times = now.times;
  if (!services.length) return was;
  services = services.map((s) => {
    if (!s.mate) return s;
    const o = services.find((x) => x.id === s.mate)!, a = old(s.id), b = old(o.id);
    if (a && (s.from !== a.from || linked(line, s.to, o.to) || routeOf(s, line).length < 2)) return a;
    // 這一次改的是另一半：照它的
    const lead = b && b !== o && (!a || a === s) ? o : s;
    const { couple: _, ...own } = s;
    return { ...own, departs: lead.departs, auto: true, ...(lead.cars !== undefined && { cars: lead.cars }) };
  });
  for (const id of ['noon', 'pm', 'night'] as const) for (const s of services) if (s.mate) {
    const a = times?.[id]?.[s.id], b = times?.[id]?.[s.mate], p = was.times?.[id]?.[s.id];
    if (a === b || a === p) continue; // 沒有變的那一半，等改過的那一半來改它
    const { [s.mate]: __, ...rest } = times?.[id] ?? {};
    times = { ...times, [id]: a === undefined ? rest : { ...rest, [s.mate]: a } };
  }
  // 某個時段連最後一種車也停開：不算
  if (Object.values(times ?? {}).some((o) => o && services.every((s) => o[s.id] === 0))) return was;
  return { ...now, services, ...(times && { times }) };
}

const mod = (t: number) => ((t % HOUR) + HOUR) % HOUR;
/** 開進分岔站的車，各接著開哪一班：arrive、leave 是 trains 的編號 */
export function mateLinks(plan: Plan, trains: Train[]): { arrive: number; leave: number; wait: number }[] {
  return plan.services.flatMap((s, k) => {
    const o = s.mate ? plan.services.findIndex((x) => x.id === s.mate) : -1;
    if (o < 0) return [];
    const of = (n: number, dir: Dir) => trains.flatMap((t, x) => (t.service === n && t.dir === dir ? [x] : [])), come = of(k, -1), go = of(o, 1), used = new Set<number>();
    return come.flatMap((x) => {
      const arr = trains[x].run.at(-1)!.arr, y = go.filter((v) => !used.has(v)).map((v) => ({ v, wait: mod(trains[v].run[0].dep - arr) })).filter((v) => v.wait >= FLIP && v.wait <= FLIP + SLACK).sort((a, b) => a.wait - b.wait)[0];
      if (!y) return [];
      used.add(y.v); return [{ arrive: x, leave: y.v, wait: y.wait }];
    });
  });
}
/** 停在分岔站的時間，記到開進站的那一班 */
export const joinUp = (plan: Plan, trains: Train[]): Train[] => { const l = mateLinks(plan, trains); if (!l.length) return trains; const out = [...trains]; for (const { arrive, wait } of l) { const t = out[arrive], end = t.run.at(-1)!; out[arrive] = { ...t, run: [...t.run.slice(0, -1), { ...end, dep: end.arr + wait }] }; } return out; };
