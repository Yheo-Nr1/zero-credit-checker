// 全站原則（使用者 2026-12-28）：凡有勾選方塊的清單一律有「全選」，全部勾了變「全不選」
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickState, pickCountText, pickAll, pickToggle } from '../app/pickall.js';

test('全選鈕狀態：沒勾＝全選、部分＝半選、全勾＝全不選；停用與隱藏的不算', () => {
  const b = (checked, extra = {}) => ({ checked, ...extra });
  assert.deepEqual(pickState([b(false), b(false), b(false)]), { total: 3, on: 0, next: true, label: '全選', pressed: 'false', show: true });
  assert.equal(pickState([b(true), b(false), b(false)]).pressed, 'mixed');
  const all = pickState([b(true), b(true), b(false, { disabled: true }), b(false, { hidden: true })]);
  assert.equal(all.total, 2); assert.equal(all.label, '全不選'); assert.equal(all.next, false);
  assert.equal(pickState([b(false)]).show, false, '只有一項不放全選');
  assert.equal(pickCountText({ on: 0, total: 20 }, '班'), '共 20 班');
  assert.equal(pickCountText({ on: 3, total: 20 }, '班'), '已選 3／20 班');
});

test('pickToggle：全選送 data-value=1，全勾後變全不選送空字串；不到兩項不出按鈕', () => {
  const none = String(pickToggle('x-all', 0, 5, { unit: '筆' }));
  assert.match(none, /data-action="x-all" data-value="1" aria-pressed="false"/);
  assert.match(none, />全選<\/button>/); assert.match(none, /共 5 筆/);
  const all = String(pickToggle('x-all', 5, 5, { unit: '筆' }));
  assert.match(all, /data-value="" aria-pressed="true"/); assert.match(all, />全不選<\/button>/);
  assert.equal(String(pickToggle('x-all', 0, 1)), '');
  assert.match(String(pickAll('g1', { unit: '人' })), /data-action="pick-group" data-group="g1"/);
});
