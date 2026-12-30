import { TRAIN } from './icons.tsx';
import type { Plan, Service } from '../core/types.ts';
import { parentOf, stopsAt, within } from '../core/route.ts';
import type { LineDef } from '../data/line.ts';
import type { Theme } from '../theme.ts';

const FONT = '"Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC","Noto Sans JP","Microsoft JhengHei","PingFang TC",sans-serif';
/** 車種名稱是玩家打的字，放進圖檔前要轉換 */
const safe = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dark = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5; };
const textW = (t: string, size: number) => [...t].reduce((a, c) => a + (c > '\u2e80' ? size : size * 0.58), 0);
/** 日文站名用日文字型，字形才對 */
const JA = `font-family='"Noto Sans JP","Yu Gothic","Hiragino Sans","Noto Sans TC","Microsoft JhengHei",sans-serif'`;
const STEP = 58, ROW = 40, BAR = 26, SIDE = 48; // 【停車案內圖的尺寸】站距、列距、色帶、左右留白

/** 停車案內圖：把玩家自己的早尖峰班表畫成一張圖。版面照這個系統的習慣，內容全部來自班表 */
export function poster(def: LineDef, plan: Plan, theme: Theme, system: { name: string; own: string }, stamp?: string): { svg: string; w: number; h: number } {
  const { line } = def, st = line.stations, n = st.length, box = theme.stops === 'frame', upright = theme.labels === 'upright';
  // 支線接在右邊，開頭重複標一次分岔站
  const starts = line.parent ? st.map((_, i) => i).filter((i) => i > 0 && parentOf(line, i) !== i - 1) : [], col = (i: number) => i + starts.filter((b) => i >= b).length, cols = n + starts.length;
  const label = Math.max(150, ...plan.services.map((s) => textW(s.name, 17) + 34)), x0 = SIDE + label + 44, X = (i: number) => x0 + col(i) * STEP, W = x0 + (cols - 1) * STEP + 118 + SIDE;
  const word = Math.max(...st.map((s) => (upright ? [...s.name].length * 19 : textW(s.name, 17) * 0.71 + 14))), head = 104, top = head + 34 + word + 30, Y = (k: number) => top + k * ROW + ROW / 2, bottom = top + plan.services.length * ROW, H = bottom + (stamp ? 146 : 96);
  const out: string[] = [], t = (x: number, y: number, size: number, text: string, more = '') => out.push(`<text x="${+x.toFixed(1)}" y="${+y.toFixed(1)}" font-size="${size}" ${more}>${safe(text)}</text>`), rect = (x: number, y: number, w: number, h: number, more: string) => out.push(`<rect x="${+x.toFixed(1)}" y="${+y.toFixed(1)}" width="${+w.toFixed(1)}" height="${+h.toFixed(1)}" ${more}/>`);
  rect(0, 0, W, H, 'fill="#fff"');
  rect(0, 0, W, head, `fill="${theme.vars['--sign']}"`);
  // 路線標：阪急是線色圓圈，臺北是線色方塊
  if (box) { out.push(`<circle cx="${SIDE + 26}" cy="52" r="26" fill="#fff"/><circle cx="${SIDE + 26}" cy="52" r="21.5" fill="#fff" stroke="${def.color}" stroke-width="6"/>`); t(SIDE + 26, 58.5, 18, line.code, `text-anchor="middle" font-weight="800" fill="${def.color}"`); }
  else { rect(SIDE, 26, 52, 52, `rx="8" fill="${def.color}"`); t(SIDE + 26, 61, line.code.length > 1 ? 23 : 30, theme.unnumbered ? '' : line.code, `text-anchor="middle" font-weight="800" fill="${def.ink}"`); if (theme.unnumbered) out.push(`<path d="${TRAIN}" fill-rule="evenodd" fill="${def.ink}" transform="translate(${SIDE + 8} 34) scale(1.5)"/>`); }
  t(SIDE + 72, 52, 28, `${line.name}　停車案內`, `font-weight="800" fill="#fff" ${upright ? JA : ''}`);
  t(SIDE + 72, 78, 15, `${line.name2}　Stopping Guide`, 'fill="#fff"');
  t(W - SIDE, 61, 17, def.own ? '玩家自製的路線' : '我的早尖峰班表', 'text-anchor="end" font-weight="700" fill="#fff"');
  st.forEach((s, i) => {
    const y = top - 30;
    if (upright) [...s.name].forEach((c, k, l) => t(X(i), y - (l.length - 1 - k) * 19, 17, c, 'text-anchor="middle" font-weight="700" ' + JA));
    else out.push(`<text transform="translate(${X(i) - 2} ${y}) rotate(-45)" font-size="17" font-weight="700">${safe(s.name)}</text>`);
    if (!theme.unnumbered) t(X(i), top - 9, 12, `${line.code}${s.code}`, 'text-anchor="middle" fill="#5C5C5C"');
  });
  starts.forEach((b) => { const f = parentOf(line, b), x = X(b) - STEP; out.push(`<text transform="translate(${x - 2} ${top - 30}) rotate(-45)" font-size="15" fill="#5C5C5C">${safe(st[f].name)}</text>`); });
  /** 一列畫成幾段：主線，以及接到支線的部分 */
  const pieces = [0, ...starts].map((a, k) => ({ a, z: (starts[k] ?? n) - 1, fork: k ? parentOf(line, a) : -1 }));
  plan.services.forEach((s: Service, k) => {
    const y = Y(k), ink = dark(s.color) ? '#fff' : '#111';
    rect(SIDE, y - 15, label, 30, `rx="${box ? 0 : 4}" fill="${s.color}"`);
    t(SIDE + label / 2, y + 6, 17, s.name, `text-anchor="middle" font-weight="800" fill="${ink}"`);
    for (const p of pieces) {
      const on = st.map((_, i) => i).filter((i) => i >= p.a && i <= p.z && within(s, i, line));
      if (!on.length) continue;
      const a = p.fork >= 0 && s.from <= p.fork ? X(p.a) - STEP : X(on[0]), z = X(on.at(-1)!);
      if (z > a) rect(a, y - BAR / 2, z - a, BAR, `fill="${s.color}"`);
      if (s.pattern) out.push(`<path d="M${a} ${y}H${z}" stroke="#fff" stroke-width="${s.pattern === 'stripe' ? 4 : 6}" stroke-linecap="round"${s.pattern === 'dot' ? ' stroke-dasharray="0.01 18"' : ''}/>`);
    }
    st.forEach((_, i) => {
      if (!stopsAt(s, i, line)) return;
      if (box) rect(X(i) - 13, y - BAR / 2 - 3, 26, BAR + 6, 'rx="2" fill="#fff" stroke="#717071" stroke-width="2.5"');
      else out.push(`<circle cx="${X(i)}" cy="${y}" r="8" fill="#fff" stroke="#111" stroke-width="3"/>`);
    });
    t(W - SIDE, y + 6, 15, `每小時 ${s.departs[0].length} 班`, 'text-anchor="end" fill="#111"');
  });
  // 路線的兩端與支線終點
  for (const p of pieces) out.push(`<path d="M${p.fork >= 0 ? X(p.a) - STEP : X(p.a)} ${bottom + 14}H${X(p.z)}" stroke="${def.color}" stroke-width="6"/>`);
  t(SIDE, H - 30, 13, `${box ? '有白色站框的站' : '有白點的站'}才停車。用網頁遊戲 bypass 排出的班表，不是真實的停車案內。${system.own}`, 'fill="#5C5C5C"');
  if (stamp) out.push(`<g transform="translate(${(W - SIDE - 110).toFixed(1)} ${H - 122})">${stamp}</g>`);
  return { w: Math.ceil(W), h: Math.ceil(H), svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(W)}" height="${Math.ceil(H)}" viewBox="0 0 ${Math.ceil(W)} ${Math.ceil(H)}" font-family='${FONT}' fill="#111">${out.join('')}</svg>` };
}
