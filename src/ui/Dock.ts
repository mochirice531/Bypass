import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/** 路線圖下面那一塊：自己捲動，選到的車種一定看得到；手機可以放大。what 是目前放的內容，沒有就是 null */
export function useDock(what: string | null, selected: string) {
  const ref = useRef<HTMLElement>(null), [wide, setWide] = useState(false), flip = useCallback(() => setWide((v) => !v), []);
  useEffect(() => setWide(false), [what]);
  useEffect(() => { ref.current?.querySelector('.svc.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [selected, wide]);
  const fold = useMemo(() => ({ text: wide ? '縮小下方' : what === 'hard' ? '放大設定' : what === 'set' ? '放大條件' : '放大班表', open: wide, flip }), [wide, what, flip]);
  return { ref, wide, fold };
}
