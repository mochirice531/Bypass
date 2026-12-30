import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** 【說明框的寬、離邊界多遠、移開後多久收起（毫秒）】 */
const WIDE = 290, EDGE = 8, LINGER = 120;
/**
 * 「i」：規則與補充說明收在這裡。滑鼠移上去或用鍵盤選到就出現；點一下會留著，手機用點的。
 * 現在的數值、警告、不能按的原因和「下一步怎麼做」不要放進來，那些要一直看得到。
 * 不能放在按鈕裡面。
 */
export function Info({ children, label = '說明' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState<'peek' | 'held' | null>(null), root = useRef<HTMLSpanElement>(null), tip = useRef<HTMLSpanElement>(null), wait = useRef(0), id = useId();
  const peek = () => { clearTimeout(wait.current); setOpen((o) => o ?? 'peek'); }, leave = () => { clearTimeout(wait.current); wait.current = window.setTimeout(() => setOpen((o) => (o === 'peek' ? null : o)), LINGER); };
  useEffect(() => () => clearTimeout(wait.current), []);
  // 放在最上層，才不會被面板的捲動範圍切掉
  useLayoutEffect(() => {
    const el = tip.current, b = root.current?.getBoundingClientRect();
    if (!open || !el || !b) return;
    el.showPopover?.();
    const w = el.offsetWidth, h = el.offsetHeight, up = b.top - h - 6;
    el.style.left = `${Math.max(EDGE, Math.min(innerWidth - w - EDGE, b.left + b.width / 2 - w / 2))}px`;
    el.style.top = `${up >= EDGE ? up : Math.min(innerHeight - h - EDGE, b.bottom + 6)}px`;
  }, [open, children]);
  useEffect(() => {
    if (!open) return;
    const shut = () => setOpen(null), away = (e: Event) => { if (!root.current?.contains(e.target as Node)) shut(); }, scroll = (e: Event) => { if ((e.target as Node).contains(root.current)) shut(); };
    /* 只收起說明，不要連底下的面板一起關掉 */
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); shut(); } };
    addEventListener('pointerdown', away, true); addEventListener('scroll', scroll, true); addEventListener('keydown', key, true); addEventListener('resize', shut);
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('scroll', scroll, true); removeEventListener('keydown', key, true); removeEventListener('resize', shut); };
  }, [open]);
  return <span className="info" data-pop ref={root} onPointerEnter={(e) => { if (e.pointerType === 'mouse') peek(); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') leave(); }}>
    <button type="button" aria-label={label} aria-expanded={!!open} aria-describedby={open ? id : undefined} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) peek(); }} onBlur={() => setOpen(null)} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((o) => (o === 'held' ? null : 'held')); }}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 6.600v6M8 2.700v2.300" /></svg></button>
    {open && <span className="info-tip" role="tooltip" id={id} ref={tip} popover="manual" style={{ width: `min(${WIDE}px,calc(100vw - ${EDGE * 2}px))` }}>{children}</span>}
  </span>;
}
