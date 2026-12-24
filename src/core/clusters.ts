/** 靠得很近的撞線合併成一個圓，並計算次數；notes 是其中不重複的說明 */
export function clusters(points: { x: number; y: number; note?: string }[], near = 24) {
  const out: { x: number; y: number; count: number; notes?: string[] }[] = [];
  for (const { note, ...p } of points) {
    const c = out.find((o) => Math.hypot(o.x - p.x, o.y - p.y) < near);
    if (c) { c.x += (p.x - c.x) / (c.count + 1); c.y += (p.y - c.y) / (c.count + 1); c.count++; if (note && !c.notes?.includes(note)) (c.notes ??= []).push(note); }
    else out.push({ ...p, count: 1, ...(note && { notes: [note] }) });
  }
  return out;
}
