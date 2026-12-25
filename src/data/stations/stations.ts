import type { Station } from '../../core/types.ts';

/** 由各站與前站的距離算出里程。parent 寫出支線的第一站接在哪一站後面，沒寫的都接前一站。人數依時段由客流填入 */
export function stations(raw: [code: string, name: string, en: string, gap: number][], parent: Record<number, number> = {}): Station[] {
  const at: number[] = [];
  return raw.map(([code, name, en, gap], i) => ({ code, name, en, km: (at[i] = Math.round(((i ? at[parent[i] ?? i - 1] : 0) + gap) * 100) / 100), inn: 0, out: 0, transfer: null }));
}
