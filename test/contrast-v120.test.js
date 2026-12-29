import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/styles.css', import.meta.url), 'utf8');
const block = (start, end) => css.slice(css.indexOf(start), css.indexOf(end, css.indexOf(start)));
const tokens = (src) => Object.fromEntries([...src.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
const light = tokens(block(':root {', '\n}'));
const dark = { ...light, ...tokens(block(':root[data-theme="dark"] {', '\n  }')) };
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

for (const [name, t] of [['亮色', light], ['暗色', dark]]) {
  test(`${name}模式：被選中的分段按鈕白字（暗色是深字）對比達 WCAG AA 4.5`, () => {
    assert.ok(ratio(t['on-select'], t.select) >= 4.5, `${t['on-select']} / ${t.select}`);
  });
  test(`${name}模式：狀態徽章 ✕ ! ✓ 在自己的底色上對比達 AA 4.5`, () => {
    for (const k of ['danger-text', 'warn-text', 'ok-text']) assert.ok(ratio(t[k], t.surface) >= 4.5, `${k} ${t[k]} / ${t.surface}`);
  });
}

test('選中狀態一律改用選中文字色，狀態符號用徽章（不再深底配深紅字）', () => {
  assert.match(css, /\.seg button\[aria-pressed="true"\][^{]*\{ color: var\(--on-select\); \}/);
  // 抽屜的科目列（2026-12-29 定案甲）：已達、預警用淡色底配深色字；展開清單裡選中的那顆用選中色
  assert.match(css, /\.dr-sel \.cap\.d, \.dr-menu \.cap\.d \{[^}]*background: var\(--danger-soft\)[^}]*color: var\(--danger-text\)/);
  assert.match(css, /\.dr-menu \.cap\[aria-pressed="true"\] \{ background: var\(--select\)[^}]*color: var\(--on-select\)/);
  assert.match(css, /\.mark \{[^}]*background: var\(--surface\)/);
  assert.match(css, /\.seg button, \.tabs button \{ white-space: nowrap; flex: none; \}/);
});
