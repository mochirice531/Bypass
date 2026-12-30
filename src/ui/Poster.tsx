import { useEffect, useMemo, useRef, useState } from 'react';
import type { Plan } from '../core/types.ts';
import { useLine, useTheme } from './line.ts';
import { poster } from './poster.ts';
import { ringPoster } from './ringPoster.ts';
import { NARROW } from './shape.ts';
import { systemFor } from '../data/systems.ts';

const SCALE = 2; // 【點陣圖放大幾倍】
const give = (href: string, name: string) => { const a = document.createElement('a'); a.href = href; a.download = name; a.click(); };

/** 停車案內圖：看自己的班表，存成圖片 */
export function Poster({ plan, stamp, won, onClose }: { plan: Plan; /** 剛完成整條線，自動打開的那一次 */ won?: boolean; /** 解開挑戰的印章 */ stamp?: string; onClose: () => void }) {
  const def = useLine(), theme = useTheme(), box = useRef<HTMLDialogElement>(null), [bad, setBad] = useState(false);
  const { svg, w, h } = useMemo(() => (def.line.ring ? ringPoster : poster)(def, plan, theme, systemFor(def.id), stamp), [def, plan, theme, stamp]), src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, name = `${def.line.name}-停車案內圖`;
  useEffect(() => { box.current!.showModal(); }, []);
  const png = async () => {
    try {
      const img = new Image(), c = document.createElement('canvas');
      img.src = src; await img.decode();
      c.width = w * SCALE; c.height = h * SCALE;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no()), 'image/png')), url = URL.createObjectURL(blob);
      give(url, `${name}.png`); setTimeout(() => URL.revokeObjectURL(url), 1000); setBad(false);
    } catch { setBad(true); }
  };
  return <dialog ref={box} className="poster" aria-label="停車案內圖" onClose={onClose} onKeyDown={(e) => e.stopPropagation()}>
    <header><h2>{won ? `${def.line.name}完成！這是你排出來的停車案內圖` : '停車案內圖'}</h2><button className="txt on" onClick={png}>存成 PNG</button><button className="txt" onClick={() => give(src, `${name}.svg`)}>存成 SVG</button><button className="txt" onClick={() => box.current!.close()}>關閉</button></header>
    {bad && <p role="alert">這個瀏覽器存不了 PNG，請改存 SVG。</p>}
    <div tabIndex={0} role="group" aria-label="圖片，可以左右捲動"><img className={def.line.ring || (won && innerWidth >= NARROW) ? 'whole' : undefined} src={src} width={w} height={h} alt={`${def.line.name}各車種的停靠站`} /></div>
  </dialog>;
}
