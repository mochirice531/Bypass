import { describe, expect, it } from 'vitest';
import { doom, simulate } from '../src/core/surge.ts';
import { graceText, runText } from '../src/ui/runText.ts';
import { EVENTS } from './R.ts';
import { mix, surge } from './day.ts';

describe('月台超過上限後的倒數', () => {
  const b = surge(EVENTS[0], mix(6, 4, 2, [17])), o = simulate(b, []), f = o.fail!, say = (t: number) => runText({ base: b, out: o, xs: [], note: null, phase: 'run', warned: false }, t);
  it('不派車會失敗；倒數到失敗那一刻剛好歸零', () => {
    expect(f.kind).toBe('platform');
    expect(doom(b, o, f.t)!.left).toBeLessThanOrEqual(5);
    expect(doom(b, o, f.t - 60)!.left).toBeGreaterThanOrEqual(60); expect(doom(b, o, f.t - 60)!.left).toBeLessThanOrEqual(65);
    expect(doom(b, o, f.t - b.event.grace - 60)).toBeNull();
  });
  it('狀態列寫出還剩多久', () => {
    expect(say(f.t - 120).text).toMatch(/再 2 分鐘就失敗|再 2 分 10 秒就失敗/); expect(say(f.t - 120).over).toBe(true);
    expect(say(f.t - 30).text).toMatch(/再 (30|40) 秒就失敗/);
    expect([graceText({ grace: 180 }), graceText({ grace: 150 })]).toEqual(['3 分鐘', '2 分半']);
  });
});
