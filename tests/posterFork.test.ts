import { expect, it } from 'vitest';
import { isFork, routeOf } from '../src/core/route.ts';
import { LINES } from '../src/data/lines/index.ts';
import { systemFor } from '../src/data/systems.ts';
import type { LineId } from '../src/data/line.ts';
import { poster } from '../src/ui/poster.ts';

// 停車案內圖：開進支線的車，從頭到尾是同一條實線，不拆成兩段
it.each(['O', 'KK', 'TB', 'ML'] as LineId[])('%s：每種車一條線，開進支線的在分岔站轉下去', (id) => {
  const def = LINES[id]!, { line } = def, services = Object.entries(def.templates).map(([k, t]) => ({ ...t, id: k })), sys = systemFor(id), { svg } = poster(def, { ...def.level.start, services }, sys.theme, sys);
  const bands = [...svg.matchAll(/<path d="([^"]+)" fill="none" stroke="[^"]+" stroke-width="26"/g)].map((m) => m[1]);
  expect(bands).toHaveLength(services.length);
  for (const d of bands) expect(d.match(/M/g)).toHaveLength(1);
  // 走進支線：路上有一站的下一站不是接著的號碼。從分岔站開始的車本來就在支線那一列，不必轉
  const turns = services.filter((s) => { const l = routeOf(s, line); return l.some((v, k) => k > 1 && v !== l[k - 1] + 1 && isFork(line, l[k - 1])); }).length;
  expect(turns).toBeGreaterThan(0); expect(bands.filter((d) => d.includes('Q')).length).toBe(turns);
});
