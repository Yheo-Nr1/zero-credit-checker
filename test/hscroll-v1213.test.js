import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../app/styles.css');
const wide = read('../app/widetable.js');
const sticky = read('../app/stickylist.js');

test('v1.21.3 寬表格：拿掉左右切換按鈕，改用一條水平捲軸，黏在視窗底部', () => {
  assert.doesNotMatch(css + wide, /scroll-hint/, '‹ › 按鈕整個拿掉');
  assert.match(css, /\.hbar \{[^}]*position: sticky; bottom: var\(--foot-h, 0px\);[^}]*overflow-x: auto;/);
  assert.match(wide, /className = 'hbar no-print'/);
  assert.match(sticky, /--foot-h/, '有「上一步／下一步」列的頁面，捲軸黏在它上面，不被蓋住');
});

test('v1.21.3 寬表格：表格包裝不當捲動容器，欄名才固定得住；每張表的欄名都固定', () => {
  assert.match(css, /\.scroll \{ position: relative; overflow-x: clip; \}/);
  assert.doesNotMatch(css, /\.scroll \{[^}]*overflow-x: auto/);
  assert.match(css, /\.scroll > table > thead > tr > th \{ position: sticky;/);
  assert.match(css, /:is\(\.drawer, \.dialog[^)]*\) \{ --nav-h: 0px; --sl-title-h: 0px; \}/, '疊在上面的視窗不用頁首位移');
  assert.match(sticky, /--th-y/, '欄名有兩列時，第二列接在第一列下面');
});

test('v1.21.3 寬表格：左右捲時固定欄不動、欄名蓋在格子上面', () => {
  assert.match(css, /\.frz \{[^}]*transform: translateX\(var\(--sx, 0px\)\);/);
  assert.match(css, /\.scroll > table > thead > tr > th\.frz \{ position: sticky; z-index: 6;/);
  assert.match(css, /\.scroll > table > tbody > tr > \.frz \{ z-index: 2; \}/);
  assert.match(wide, /--sxr/, '調課紀錄最右邊的操作欄固定在右邊');
  for (const ev of ["'wheel'", "'pointerdown'", "'focusin'", "'scroll'"]) assert.ok(wide.includes(ev), ev);
});
