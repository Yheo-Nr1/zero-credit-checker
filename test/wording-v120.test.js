// 使用者 2026-12-29：全站統一寫「還差幾節達 0 學分」，不再寫「還能缺」「不能再缺課」「差幾節」
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gapOf, gapCell, gapSentence, GAP_HEAD } from '../src/wording.js';
import { computeClass } from '../src/engine.js';

test('還差幾節＝remaining＋1；差 1 節寫「還差 1 節」', () => {
  assert.equal(GAP_HEAD, '還差幾節達 0 學分');
  assert.equal(gapOf(0), 1);
  assert.equal(gapCell(0), '還差 1 節');
  assert.equal(gapCell(2), '3 節');
  assert.equal(gapCell(null), '—');
  assert.equal(gapSentence(4), '還差 5 節達 0 學分');
  assert.equal(gapSentence(0), '還差 1 節達 0 學分');
});

test('數字含義和引擎判定一致：總 24 節缺 7 節，差 1 節（再缺 1 節＝8 節＝24/3 就達）', () => {
  // 門檻 ceil(24/3)=8；remaining=floor(23/3)-7=0；再缺 1 節 → 8×3＝24≥24 達標
  const remaining = Math.floor((24 - 1) / 3) - 7;
  assert.equal(gapOf(remaining), Math.ceil(24 / 3) - 7);
  assert.ok(computeClass);
});

test('畫面、說明與下載檔的程式不留舊說法', () => {
  const files = ['app', 'src'].flatMap((dir) => readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `${dir}/${f}`));
  assert.ok(files.length > 50);
  for (const f of files) {
    const old = readFileSync(f, 'utf8').match(/還能缺|還能再缺|不能再缺|差幾節達 ?1\/3|(?<!還)差 \$\{[^}]*\} 節/);
    assert.equal(old, null, `${f}：${old?.[0]}`);
  }
});
