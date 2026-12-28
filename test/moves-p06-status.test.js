// 設計稿 P06（使用者 2026-12-28 定案）：調課單有待確認時，狀態列只有一條。資料全部虛構。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from './helpers/demo-fixture.js';
import { freshUi } from '../app/ui.js';
import { movesView } from '../app/views/moves.js';
import { movesSignature } from '../app/model.js';

const render = (mut = () => {}) => {
  const data = demoData();
  mut(data);
  const app = { data, rev: 8200, ui: { ...freshUi() } };
  return String(movesView(app, null, null, { cross: true }));
};
const count = (s, re) => (s.match(re) ?? []).length;

test('有待確認：狀態列寫 N 筆待確認，已確認匯入完整放同一列尾端，不再另起一條', () => {
  const page = render((d) => { d.settings.movesConfirmed = { sig: movesSignature(d), at: '2026-12-01' }; });
  assert.match(page, /class="status-bar warn page-status"[^]*?! \d+ 筆待確認[^]*?確認前照原課表計算[^]*?✓ 本學期調課單都已匯入/);
  assert.equal(count(page, /moves-status/g), 0, '已確認時不另外畫一條提示');
  assert.equal(count(page, /確認前照原課表計算/g), 1, '卡片標題不重複這句');
});

test('有待確認但還沒確認匯入完整：保留「查看並確認」那條', () => {
  const page = render((d) => { d.settings.movesConfirmed = null; });
  assert.match(page, /page-status/);
  assert.match(page, /查看並確認…/);
  assert.doesNotMatch(page, /本學期調課單都已匯入/);
});
