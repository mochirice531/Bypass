import { useEffect, useMemo, useRef } from 'react';
import { apart, COMMON, CREDITS, DISCLAIMER } from '../data/credits.ts';

/** 聲明與資料來源：從首頁打開，內容在 data/credits.ts */
export function Credits({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), differ = useMemo(apart, []);
  useEffect(() => { box.current!.showModal(); }, []);
  return <dialog ref={box} className="credits" aria-labelledby="credits-h" onClose={onClose}>
    <header><h2 id="credits-h">聲明與資料來源<small>Credits</small></h2><button className="back" onClick={() => box.current!.close()}>關閉<small>Close</small></button></header>
    <div tabIndex={0} role="group" aria-labelledby="credits-h">
      <p>{DISCLAIMER}</p>
      <section><h3>和現實不同的地方</h3><p>{COMMON}</p>
        {differ.map((s) => <details key={s.system}><summary lang={s.lang}>{s.name}</summary>{s.items.map((x) => <div key={x.of}><h4>{x.of}</h4><p>{x.text}</p></div>)}</details>)}
      </section>
      {CREDITS.map((g) => <section key={g.title}><h3>{g.title}</h3>
        {g.items.map((c) => <div key={c.name}><h4>{c.name}</h4><p>{c.use}</p>{c.notice && <p className="notice">{c.notice}</p>}
          {c.links.length > 0 && <p className="to">{c.links.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noreferrer">{label}</a>)}</p>}</div>)}
      </section>)}
    </div>
  </dialog>;
}
