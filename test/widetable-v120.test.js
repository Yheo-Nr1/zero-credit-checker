import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freezeOffsets, scrollState, stepOf } from '../app/widetable.js';

test('寬表格：前 N 欄固定的 left 位移是前面欄寬累加', () => {
  assert.deepEqual(freezeOffsets([80, 50, 90, 120, 100], 4), [0, 80, 130, 220]);
  assert.deepEqual(freezeOffsets([80], 3), [0]);
});

test('寬表格：判斷左右還有沒有內容（決定提示列、邊緣淡出、按鈕可不可按）', () => {
  assert.deepEqual(scrollState({ scrollLeft: 0, scrollWidth: 1000, clientWidth: 1000 }), { over: false, left: false, right: false });
  assert.deepEqual(scrollState({ scrollLeft: 0, scrollWidth: 1600, clientWidth: 1000 }), { over: true, left: false, right: true });
  assert.deepEqual(scrollState({ scrollLeft: 300, scrollWidth: 1600, clientWidth: 1000 }), { over: true, left: true, right: true });
  assert.deepEqual(scrollState({ scrollLeft: 600, scrollWidth: 1600, clientWidth: 1000 }), { over: true, left: true, right: false });
});

test('寬表格：一次捲動可捲區的八成，至少 120px', () => {
  assert.equal(stepOf(1000, 400), 480);
  assert.equal(stepOf(200, 150), 120);
});

test('寬表格：全班每科細節固定班級、座號、姓名、曠課累計；其他寬表固定識別欄', () => {
  const ov = readFileSync(new URL('../app/views/overview.js', import.meta.url), 'utf8');
  assert.match(ov, /<table class="mx compact" data-freeze="\$\{cross \? 4 : 3\}">/);
  for (const [f, re] of [['leave.js', /leave-t" data-freeze/], ['attendance.js', /att-students stack" data-freeze="2"/], ['student.js', /stu-subj" data-freeze="1"/], ['deductions.js', /cal-grid" data-freeze="1"/]]) {
    assert.match(readFileSync(new URL(`../app/views/${f}`, import.meta.url), 'utf8'), re, f);
  }
  const main = readFileSync(new URL('../app/main.js', import.meta.url), 'utf8');
  assert.match(main, /enhanceWideTables\(root\)/);
});
