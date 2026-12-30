/** 按下以後跟著指標走，放開或被中斷時收掉。給了 id 就只跟那一指；move 可以用第二個參數提早結束 */
export function trackDrag(move: (v: PointerEvent, stop: (v: PointerEvent) => void) => void, end: (v: PointerEvent) => void = () => {}, id?: number) {
  const mine = (v: PointerEvent) => id === undefined || v.pointerId === id;
  const go = (v: PointerEvent) => { if (mine(v)) move(v, stop); };
  const stop = (v: PointerEvent) => {
    if (!mine(v)) return;
    removeEventListener('pointermove', go); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop);
    end(v);
  };
  addEventListener('pointermove', go); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
}
