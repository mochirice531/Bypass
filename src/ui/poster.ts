import { TRAIN } from './icons.tsx';
import type { Plan, Service } from '../core/types.ts';
import { parentOf, stopsAt, within } from '../core/route.ts';
import type { LineDef } from '../data/line.ts';
import type { Theme } from '../theme.ts';
import { safe } from './text.ts';

const FONT = '"Noto Sans TC Variable","Noto Sans JP Variable","Noto Sans TC","Noto Sans JP","Microsoft JhengHei","PingFang TC",sans-serif';
const dark = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5; };
const textW = (t: string, size: number) => [...t].reduce((a, c) => a + (c > '\u2e80' ? size : size * 0.58), 0);
/** 日文站名用日文字型，字形才對 */
const JA = `font-family='"Noto Sans JP","Yu Gothic","Hiragino Sans","Noto Sans TC","Microsoft JhengHei",sans-serif'`;
const LEAST = 900; // 【圖最少多寬】站很少的路線把站距拉開，下面的說明才放得下
const STEP = 58, ROW = 40, BAR = 26, SIDE = 48, TURN = 22; // 【停車案內圖的尺寸】站距、列距、色帶、左右留白、轉進支線的彎有多大

/** 停車案內圖：把玩家自己的早尖峰班表畫成一張圖。版面照這個系統的習慣，內容全部來自班表 */
export function poster(def: LineDef, plan: Plan, theme: Theme, system: { name: string; own: string }, stamp?: string): { svg: string; w: number; h: number } {
  const { line } = def, st = line.stations, n = st.length, box = theme.stops === 'frame', upright = theme.labels === 'upright';
  /** 軌道分成幾段：主線，以及每一條支線。支線畫在主線下面，從分岔站往右伸 */
  const starts = line.parent ? st.map((_, i) => i).filter((i) => i > 0 && parentOf(line, i) !== i - 1) : [], pieces = [0, ...starts].map((a, k) => ({ a, z: (starts[k] ?? n) - 1, fork: k ? parentOf(line, a) : -1 })), of = (i: number) => pieces.findLast((p) => i >= p.a)!;
  type Piece = (typeof pieces)[number];
  /** 由上往下的順序：越後面分出去的越靠上，轉下去的色帶才不會互相穿過 */
  const deep = (p: Piece): Piece[] => [p, ...pieces.filter((q) => q.fork >= p.a && q.fork <= p.z).sort((x, y) => y.fork - x.fork || x.a - y.a).flatMap(deep)], blocks = deep(pieces[0]), rank = (s: Service) => blocks.indexOf(of(s.to));
  /** 這種車依序走過哪幾段 */
  const trail = (s: Service) => { const l: Piece[] = []; for (let p: Piece | undefined = of(s.to); p; p = p.fork < 0 ? undefined : of(p.fork)) { l.unshift(p); if (s.from >= p.a || s.from === p.fork) break; } return l; };
  const order = starts.length ? [...plan.services].sort((x, y) => rank(x) - rank(y) || trail(y).length - trail(x).length) : plan.services, rows = new Map(blocks.map((p) => [p, order.filter((s) => trail(s).includes(p))]));
  /** 轉進這一段的車種，由上往下；最上面的走最外側 */ const into = (p: Piece) => rows.get(p)!.filter((s) => trail(s)[0] !== p);
  const label = Math.max(150, ...plan.services.map((s) => textW(s.name, 17) + 34)), x0 = SIDE + label + 44, xs: number[] = [], lane = (p: Piece, s: Service) => { const l = into(p), twins = blocks.filter((q) => q.fork === p.fork && blocks.indexOf(q) > blocks.indexOf(p)).reduce((m, q) => m + into(q).length, 0); return xs[p.fork] + TURN + (twins + l.length - 1 - l.indexOf(s)) * (BAR + 4); };
  const step = starts.length ? STEP : Math.max(STEP, (LEAST - SIDE - 118 - x0) / (n - 1));
  for (const p of blocks) for (let i = p.a; i <= p.z; i++) xs[i] = i > p.a ? xs[i - 1] + step : p.fork < 0 ? x0 : Math.max(xs[p.fork] + STEP, ...into(p).map((s) => lane(p, s) + TURN + 8));
  const X = (i: number) => xs[i], W = Math.max(...xs) + 118 + SIDE;
  const word = Math.max(...st.map((s) => (upright ? [...s.name].length * 19 : textW(s.name, 17) * 0.71 + 14))), head = 104, tops = new Map<Piece, number>(); let bottom = head + 4;
  for (const p of blocks) { const y = bottom + 30 + word + 30; tops.set(p, y); bottom = y + rows.get(p)!.length * ROW; }
  const Y = (p: Piece, s: Service) => tops.get(p)! + rows.get(p)!.indexOf(s) * ROW + ROW / 2, H = bottom + (stamp ? 146 : 96);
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
    const top = tops.get(of(i))!, y = top - 30;
    if (upright) [...s.name].forEach((c, k, l) => t(X(i), y - (l.length - 1 - k) * 19, 17, c, 'text-anchor="middle" font-weight="700" ' + JA));
    else out.push(`<text transform="translate(${X(i) - 2} ${y}) rotate(-45)" font-size="17" font-weight="700">${safe(s.name)}</text>`);
    if (!theme.unnumbered) t(X(i), top - 9, 12, `${line.code}${s.code}`, 'text-anchor="middle" fill="#5C5C5C"');
  });
  for (const s of order) {
    const way = trail(s), y0 = Y(way[0], s), end = way.at(-1)!, on = st.map((_, i) => i).filter((i) => within(s, i, line)), ink = dark(s.color) ? '#fff' : '#111', first = way[0].fork === s.from ? way[0].fork : on.filter((i) => i >= way[0].a && i <= way[0].z)[0] ?? s.from;
    rect(SIDE, y0 - 15, label, 30, `rx="${box ? 0 : 4}" fill="${s.color}"`);
    t(SIDE + label / 2, y0 + 6, 17, s.name, `text-anchor="middle" font-weight="800" fill="${ink}"`);
    // 整趟是同一條實線：到了分岔站就轉下去，接到支線那一列
    let d = `M${X(first)} ${y0}`;
    way.slice(1).forEach((p, k) => { const a = Y(way[k], s), b = Y(p, s), x = lane(p, s); d += `H${x - TURN}Q${x} ${a} ${x} ${a + TURN}V${b - TURN}Q${x} ${b} ${x + TURN} ${b}`; });
    d += `H${X(s.to)}`;
    const band = (w: number, c: string, more = '') => out.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"${more}/>`);
    band(BAR, s.color);
    if (s.pattern) band(s.pattern === 'stripe' ? 4 : 6, '#fff', ` stroke-linecap="round"${s.pattern === 'dot' ? ' stroke-dasharray="0.01 18"' : ''}`);
    // 只在支線上來回的車：分岔站標在這一列的開頭
    if (first === way[0].fork && X(first) - x0 > 70) t(X(first) - 20, y0 + 5, 14, st[first].name, 'text-anchor="end" fill="#5C5C5C"');
    for (const i of on) {
      if (!stopsAt(s, i, line)) continue;
      const y = i === first ? y0 : Y(of(i), s);
      if (box) rect(X(i) - 13, y - BAR / 2 - 3, 26, BAR + 6, 'rx="2" fill="#fff" stroke="#717071" stroke-width="2.5"');
      else out.push(`<circle cx="${X(i)}" cy="${y}" r="8" fill="#fff" stroke="#111" stroke-width="3"/>`);
    }
    t(starts.length ? X(s.to) + 26 : W - SIDE, Y(end, s) + 6, 15, `每小時 ${s.departs[0].length} 班`, `text-anchor="${starts.length ? 'start' : 'end'}" fill="#111"`);
  }
  // 沒有支線時，下面畫一條線色的線，標出路線的兩端
  if (!starts.length) out.push(`<path d="M${X(0)} ${bottom + 14}H${X(n - 1)}" stroke="${def.color}" stroke-width="6"/>`);
  t(SIDE, H - 30, 13, `${box ? '有白色站框的站' : '有白點的站'}才停車。用網頁遊戲 bypass 排出的班表，不是真實的停車案內。${system.own}`, 'fill="#5C5C5C"');
  if (stamp) out.push(`<g transform="translate(${(W - SIDE - 110).toFixed(1)} ${H - 122})">${stamp}</g>`);
  return { w: Math.ceil(W), h: Math.ceil(H), svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(W)}" height="${Math.ceil(H)}" viewBox="0 0 ${Math.ceil(W)} ${Math.ceil(H)}" font-family='${FONT}' fill="#111">${out.join('')}</svg>` };
}
