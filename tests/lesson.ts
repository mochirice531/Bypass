import { advise, bestSite } from '../src/core/evaluate.ts';
import { PARAMS, PER_HOUR } from '../src/core/params.ts';
import { earned } from '../src/core/trust.ts';
import { lessonStep, type Course, type Hint } from '../src/data/hints.ts';
import { course, level, lineOf } from './R.ts';
import { at, cost, mix } from './day.ts';

/** 一直照著聚光提示按，記下每一步，直到黃色圓鈕出現 */
export function follow(full: number, short: number, express: number, sites: number[] = [], best = 0) {
  const n = { full, short, express }, steps: string[] = [];
  let mode: Course['mode'] = 'route', open: number | null = null, seen = best;
  for (let k = 0; k < 40; k++) {
    const p = mix(n.full, n.short, n.express, [...sites].sort((a, b) => a - b)), { r, v } = at(p, 'am');
    if (v.blocked && v.blocked !== 'conflict' && v.blocked !== 'fleet') return { best: seen, steps: [...steps, v.message] };
    seen = Math.max(seen, v.achieved);
    const left = earned(course, seen, [], 0) - cost(p), a = v.blocked === 'conflict' && n.express ? advise(lineOf('am'), level, p, r, PARAMS, left, []) : null;
    const lit = a && !a.left && a.cost <= left ? bestSite(a.sites.filter((s) => s.cost <= left).map((s) => ({ ...s, cost: 0 }))) : undefined;
    const h: Hint = lessonStep({ ...n, best: seen, mode, blocked: v.blocked as Course['blocked'], site: lit?.i ?? null, loops: sites.length, open, built: open !== null && sites.includes(open), names: { site: `${lit?.i}`, fleet: '' } })!;
    steps.push(h.target);
    if (h.target === 'mark') return { best: seen, steps };
    if (h.target === 'goals') return { best: seen, steps };
    if (h.mode) { mode = h.mode; open = null; }
    const [, act, kind] = h.target.match(/^(add|more|less)-(full|short|express)$/) ?? [];
    if (act) { const c = kind as keyof typeof n; n[c] = act === 'add' ? { full: 6, short: 4, express: 2 }[c] : act === 'more' ? PER_HOUR.find((x) => x > n[c])! : PER_HOUR.filter((x) => x < n[c]).at(-1)!; }
    else if (h.target.startsWith('mode-')) mode = h.target.slice(5) as Course['mode'];
    else if (h.target === 'loop') open = sites[0];
    else if (h.target === 'build-passing') { sites = sites.includes(open!) ? sites.filter((x) => x !== open) : [...sites, open!]; open = null; }
    else open = +h.target.match(/\d+/)![0];
  }
  return { best: seen, steps };
}
