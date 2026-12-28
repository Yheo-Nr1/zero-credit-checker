import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/styles.css', import.meta.url), 'utf8');
const body = css.slice(css.indexOf('/* 深色') > 0 ? css.indexOf('\n}', css.lastIndexOf(':root[data-theme="dark"]')) : 0);

test('設計變數：字級、行高、間距、圓角、陰影、遮罩都有變數', () => {
  for (const t of ['--fs-xs', '--fs-sm', '--fs-base', '--fs-md', '--fs-lg', '--fs-xl', '--lh-base', '--sp-xs', '--sp-sm', '--sp-md', '--sp-lg', '--sp-xl', '--radius-sm', '--radius-md', '--radius-lg', '--radius-pill', '--shadow-card', '--shadow-pop', '--scrim']) assert.match(css, new RegExp(`${t}:`), t);
});

test('元件只用變數：螢幕樣式不寫死 px 字級（列印用 pt 例外）', () => {
  const bad = [...body.matchAll(/font-size:\s*([^;}]+)/g)].map((m) => m[1].trim()).filter((v) => !/^var\(--fs-[a-z]+\)$/.test(v) && !/^\d+(\.\d+)?pt$/.test(v) && v !== 'inherit');
  assert.deepEqual(bad, []);
});

test('元件只用變數：行高用 --lh-*（列印 pt、無單位例外，只留一處對齊用的 40px）', () => {
  const bad = [...body.matchAll(/line-height:\s*([^;}]+)/g)].map((m) => m[1].trim()).filter((v) => !/^var\(--lh-[a-z]+\)$/.test(v) && !/^\d+(\.\d+)?pt$/.test(v) && !/^\d+(\.\d+)?$/.test(v));
  assert.deepEqual(bad, ['40px']);
});

test('元件只用變數：遮罩不寫死 rgba', () => {
  assert.doesNotMatch(body, /background:\s*rgba\(/);
});
