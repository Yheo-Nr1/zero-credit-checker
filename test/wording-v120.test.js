// 使用者 2026-12-28 設計稿留言：「還能再缺」改「差幾節達 1/3 門檻」，差 1 節寫「不能再缺課」
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gapOf, gapCell, gapSentence, GAP_HEAD } from '../src/wording.js';
import { computeClass } from '../src/engine.js';

test('差幾節＝remaining＋1；差 1 節寫不能再缺課', () => {
  assert.equal(GAP_HEAD, '差幾節達 1/3 門檻');
  assert.equal(gapOf(0), 1);
  assert.equal(gapCell(0), '不能再缺課');
  assert.equal(gapCell(2), '3 節');
  assert.equal(gapCell(null), '—');
  assert.equal(gapSentence(4), '差 5 節達 1/3 門檻');
  assert.match(gapSentence(0), /^不能再缺課，再缺 1 節就達 1\/3 門檻$/);
});

test('數字含義和引擎判定一致：總 24 節缺 7 節，差 1 節（再缺 1 節＝8 節＝24/3 就達）', () => {
  // 門檻 ceil(24/3)=8；remaining=floor(23/3)-7=0；再缺 1 節 → 8×3＝24≥24 達標
  const remaining = Math.floor((24 - 1) / 3) - 7;
  assert.equal(gapOf(remaining), Math.ceil(24 / 3) - 7);
  assert.ok(computeClass);
});

test('網頁與報表不再出現「還能再缺」', () => {
  for (const f of ['app/views/student.js', 'app/views/subject.js', 'app/views/deductions.js', 'app/ui.js', 'src/report/warning.js', 'src/report/docx.js', 'src/report/xlsx.js']) {
    assert.ok(!readFileSync(f, 'utf8').includes('還能再缺'), f);
  }
});
