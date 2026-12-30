import type { Plan, Service } from '../core/types.ts';
import { parentOf, stopsAt } from '../core/route.ts';
import type { LineDef } from '../data/line.ts';
import type { Theme } from '../theme.ts';
import { dialAt, rootOf } from './ringShape.ts';

const FONT = '"Noto Sans JP Variable","Noto Sans TC Variable","Noto Sans JP","Yu Gothic","Noto Sans TC","Microsoft JhengHei",sans-serif';
const safe = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const W = 1240, H = 1190, CX = 640, CY = 500, R = 268, BAND = 18, GAP = 4, PALE = '#D5D8DB'; // 【環狀線停車案內圖的尺寸】圓心、最內圈的半徑、色帶寬與間隔、還沒接通的顏色
const ARM = 74, DOWN = 118; // 【支線的站距】【郊外的線在環下面多遠】

/** 環狀線的停車案內圖：環畫成圓，每種直達車一圈，從天王寺與西九条伸出去。沒有直達車的端點是灰色 */
export function ringPoster({ line, color, ink }: LineDef, plan: Plan, theme: Theme, system: { own: string }, stamp?: string): { svg: string; w: number; h: number } {
  const lap = line.ring![1], st = line.stations, out: string[] = [], n = (v: number) => +v.toFixed(1), t = (x: number, y: number, size: number, text: string, more = '') => out.push(`<text x="${n(x)}" y="${n(y)}" font-size="${size}" ${more}>${safe(text)}</text>`);
  const on = plan.services.filter((s) => s.from === 0), r = (j: number) => R + j * (BAND + GAP), outer = r(Math.max(0, on.length - 1)) + BAND / 2, spot = (i: number, rad: number): [number, number] => { const a = dialAt(i % lap, lap); return [CX + rad * Math.cos(a), CY + rad * Math.sin(a)]; };
  const dot = (x: number, y: number, size = 6) => out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${size}" fill="#fff" stroke="#111" stroke-width="2.5"/>`);
  out.push(`<rect width="${W}" height="${H}" fill="#fff"/><rect width="${W}" height="104" fill="${theme.vars['--sign']}"/><rect x="48" y="26" width="52" height="52" rx="8" fill="${color}"/>`);
  t(74, 62, 30, line.code, `text-anchor="middle" font-weight="800" fill="${ink}"`); t(120, 52, 28, `${line.name}　停車案內`, 'font-weight="800" fill="#fff"'); t(120, 78, 15, `${line.name2}　Stopping Guide`, 'fill="#fff"'); t(W - 48, 61, 17, '我的早尖峰班表', 'text-anchor="end" font-weight="700" fill="#fff"');

  // 支線：每一站的位置。往南的線在環下面向左右展開，西九条的線往左
  const out0 = st.map((_, i) => i).filter((i) => i > lap), low = CY + outer + DOWN, at = new Map<number, [number, number]>(), last = (i: number) => !out0.some((j) => parentOf(line, j) === i);
  const west = out0.filter((i) => rootOf(line, i) === 0 && i < 26), [wx, wy] = spot(13, outer);
  west.forEach((i, k) => at.set(i, [CX - 90 - k * ARM, low])); at.set(26, [at.get(24)![0], low + 104]);
  [27, 28, 29].forEach((i, k) => at.set(i, [CX + 100 + k * ARM * 1.35, low])); [30, 31].forEach((i, k) => at.set(i, [wx - 82 - k * 92, wy]));
  const from = (i: number): [number, number] => { const p = parentOf(line, i); return p > lap ? at.get(p)! : spot(p, R); };
  /** 從環到這一站的線 */
  const path = (i: number) => { const [a, b] = from(i), [x, y] = at.get(i)!; return parentOf(line, i) <= lap && y > CY + R ? `M${n(a)} ${n(b)}V${low - 40}Q${n(a)} ${low} ${n(a + Math.sign(x - a) * 40)} ${low}H${n(x)}` : `M${n(a)} ${n(b)}L${n(x)} ${n(y)}`; };
  const via = (s: Service, i: number) => { for (let v = s.to; v > lap; v = parentOf(line, v)) if (v === i) return true; return false; };
  out0.forEach((i) => { const l = on.filter((s) => via(s, i)); out.push(`<path d="${path(i)}" fill="none" stroke="${PALE}" stroke-width="${Math.max(1, l.length) * 9 + 7}" stroke-linejoin="round"/>`); });
  out0.forEach((i) => { const l = on.filter((s) => via(s, i)); l.forEach((s, k) => { const o = (k - (l.length - 1) / 2) * 10; out.push(`<path d="${path(i)}" transform="translate(${n(parentOf(line, i) <= lap && at.get(i)![1] > CY + R ? o : 0)} ${n(o)})" fill="none" stroke="${s.color}" stroke-width="10" stroke-linejoin="round"/>`); }); });

  // 環：一種車一圈。離開環的車在離開的那一站斷開
  on.forEach((s, j) => {
    const end = s.to > lap ? rootOf(line, s.to) || lap : s.to, rad = r(j);
    if (end >= lap) out.push(`<circle cx="${CX}" cy="${CY}" r="${rad}" fill="none" stroke="${s.color}" stroke-width="${BAND}"/>`);
    else { const [x0, y0] = spot(0, rad), [x1, y1] = spot(end, rad); out.push(`<circle cx="${CX}" cy="${CY}" r="${rad}" fill="none" stroke="${PALE}" stroke-width="3"/><path d="M${n(x0)} ${n(y0)}A${rad} ${rad} 0 ${end > lap / 2 ? 1 : 0} 0 ${n(x1)} ${n(y1)}" fill="none" stroke="${s.color}" stroke-width="${BAND}"/>`); }
    for (let i = 0; i < lap; i++) if (stopsAt(s, i, line)) dot(...spot(i, rad));
  });
  for (let i = 0; i < lap; i++) { const a = dialAt(i, lap), c = Math.cos(a), [x, y] = spot(i, R - BAND / 2 - 12); t(x, y + (Math.abs(c) < 0.3 ? (Math.sin(a) > 0 ? -2 : 14) : 6), i ? 15 : 19, st[i].name, `text-anchor="${Math.abs(c) < 0.3 ? 'middle' : c > 0 ? 'end' : 'start'}" font-weight="${i ? 600 : 800}"`); }

  // 支線的站名與終點的班次
  out0.forEach((i) => {
    const [x, y] = at.get(i)!, side = rootOf(line, i) !== 0;
    dot(x, y, 7);
    if (i === 26) t(x + 16, y + 5, 15, st[i].name, 'font-weight="600"'); else if (side) t(x + 8, y - 20, 13, st[i].name, 'text-anchor="middle" font-weight="600"'); else out.push(`<text transform="translate(${n(x + 4)} ${n(y - 18)}) rotate(-45)" font-size="15" font-weight="600">${safe(st[i].name)}</text>`);
    if (!last(i)) return;
    const l = on.filter((s) => s.to === i), text = l.length ? `直達　每小時 ${l.reduce((a, s) => a + s.departs[0].length, 0)} 班` : '要換車';
    const mid = x - (i === 25 ? 18 : 0);
    out.push(`<rect x="${n(mid - 74)}" y="${n(y + 22)}" width="148" height="30" rx="4" fill="${l[0]?.color ?? '#ECEEF0'}"/>`); t(mid, y + 42, 14, text, `text-anchor="middle" font-weight="800" fill="${l.length ? '#fff' : '#5C5C5C'}"`);
  });
  // 圓的中間列出每種車
  on.forEach((s, j) => { const y = CY + (j - (on.length - 1) / 2) * 34; out.push(`<rect x="${CX - 108}" y="${n(y - 14)}" width="112" height="28" rx="4" fill="${s.color}"/>`); t(CX - 52, y + 6, 15, s.name, 'text-anchor="middle" font-weight="800" fill="#fff"'); t(CX + 16, y + 5, 14, `每小時 ${s.departs[0].length} 班`); });
  t(48, H - 30, 13, `有白點的站才停車，灰色的線沒有直達車。用網頁遊戲 bypass 排出的班表，不是真實的停車案內。${system.own}`, 'fill="#5C5C5C"');
  if (stamp) out.push(`<g transform="translate(${W - 160} ${H - 122})">${stamp}</g>`);
  return { w: W, h: H, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${FONT}' fill="#111">${out.join('')}</svg>` };
}
