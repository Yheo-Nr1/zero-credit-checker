import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/views/settings.js', import.meta.url), 'utf8');

test('設定頁照設計稿 P09：左側分頁各附一句用途', () => {
  assert.match(src, /class="set-nav no-print" role="tablist"[^>]*aria-orientation="vertical"/);
  assert.match(src, /TAB_DESC\[k\]/);
  for (const k of ['rules', 'remind', 'school', 'import', 'data']) assert.match(src, new RegExp(`${k}: '`));
});

test('設定頁照設計稿 P09：三種算法並排卡片、目前正式有標籤；計入節次平常一行加「修改」', () => {
  assert.match(src, /class="mode-pick" role="radiogroup"/);
  assert.match(src, /目前正式/);
  assert.match(src, /period-row[\s\S]*data-key="periodsEdit"[^>]*>修改</);
});
