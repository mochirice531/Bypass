import { describe, expect, it, vi } from 'vitest';
import { LINES } from '../src/data/lines/index.ts';
import { SYSTEM_IDS } from '../src/data/systems.ts';

/** 每一題重新載入模組，等於重新整理頁面 */
const open = async (store: Map<string, string>) => {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
  vi.stubGlobal('location', { search: '' });
  return { save: await import('../src/ui/save.ts'), city: await import('../src/ui/city.ts') };
};
const R = LINES.R!, mine = { plan: R.level.start, best: 2, lean: null, fewest: null, extra: [], duo: false, records: {}, temps: {}, told: ['rate'], guide: true, all: false };

describe('暫時解鎖全部進度', () => {
  it('每個系統的路線都能玩、目標全部達成', async () => {
    const { save, city } = await open(new Map());
    save.unlockAll();
    expect(save.isTrying()).toBe(true); expect(save.learned()).toBe(true);
    for (const id of SYSTEM_IDS) {
      save.enterSystem(id);
      expect(city.playable()).toEqual(city.built()); expect(city.built().every(city.lineDone)).toBe(true);
      // 內容要和真正的存檔一樣讀得懂，包含支線接進來以後的班表。開局沒有班表的路線，本來就等加了車才算存檔
      for (const [k, p] of Object.entries(save.cityNow().lines)) if (p!.plan.services.length) expect(save.readLine(LINES[k as 'R']!, JSON.parse(JSON.stringify(p))), k).not.toBeNull();
    }
  });
  it('解鎖後的改動不寫進存檔，重新整理就回到原本的進度', async () => {
    const store = new Map<string, string>(), a = await open(store);
    a.save.keepLine('R', mine); const before = new Map(store);
    a.save.unlockAll(); expect(a.save.cityNow().lines.R!.best).toBe(R.course.goals.length);
    a.save.keepLine('G', { ...mine, plan: LINES.G!.level.start }); a.save.enterSystem('keikyu'); a.save.keep({ seen: ['x'] });
    expect(store).toEqual(before);
    const b = await open(store);
    expect(b.save.isTrying()).toBe(false); expect(b.save.cityNow().city).toBe('taipei'); expect(b.save.cityNow().lines.R).toMatchObject({ best: 2, all: false }); expect(b.save.cityNow().lines.G).toBeUndefined();
  });
});
