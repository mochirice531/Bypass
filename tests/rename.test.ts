import { expect, it } from 'vitest';
import { freeName, NAME_MAX, rename } from '../src/core/edit.ts';
import { withService } from '../src/core/services.ts';
import { plan, svc } from './helpers.ts';
import { R } from './R.ts';

const two = [svc('full'), svc('express')];
it('改名只換名稱，其他設定不動，別的車種維持同一份', () => {
  const l = rename(two, 'express', '  淡水 直達 ');
  expect(l[1]).toEqual({ ...two[1], name: '淡水 直達' });
  expect(l[0]).toBe(two[0]);
});
it('空白、沒改或找不到時，維持原本的清單', () => { for (const [id, t] of [['full', '   '], ['full', '全程車'], ['無', '甲']]) expect(rename(two, id, t)).toBe(two); });
it('和別的車種同名時加上數字，太長時截短', () => {
  expect(rename(two, 'express', '全程車')[1].name).toBe('全程車2');
  expect(rename(two, 'express', '一二三四五六七八九十')[1].name).toHaveLength(NAME_MAX);
  expect(freeName('快車', ['快車', '快車2'])).toBe('快車3');
});
it('新加的車種不會和改過名的重複', () => {
  const p = plan(rename(two, 'full', '區間車')), added = withService(R, p, 'short').plan.services;
  expect(new Set(added.map((s) => s.name)).size).toBe(3);
});
