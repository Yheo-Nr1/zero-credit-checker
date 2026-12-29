// 模擬考預設列為上課（使用者 2026-12-26）：新資料不扣模擬考，「只算授課」拿掉後舊勾選一併丟掉。全部虛構資料。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeClass, DEFAULT_MODE_RULES } from '../src/index.js';
import { crossCheck } from '../src/crosscheck.js';
import { emptyData, normalizeData, DATA_VERSION } from '../app/model.js';
import { baseInput, subjectOf } from './fixtures.js';

const marks = [
  { date: '2026-10-14', type: 'exam', label: '期中考' },   // 週三：數學 1 節
  { date: '2026-10-19', type: 'mock', label: '模擬考' },   // 週一：數學 2 節
];

test('預設規則：模擬考不扣、考試要扣；兩套算法一致', () => {
  const input = baseInput({ dayMarks: marks });
  delete input.modeRules;
  delete input.totalBasis;
  const r = computeClass(input);
  // 3×8＝24，只扣考試 1 節；模擬考兩種算法都不扣
  assert.deepEqual(subjectOf(r, '數學').totals, { loose: 24, broad: 23 });
  assert.deepEqual(crossCheck(input, r).mismatches, []);
  assert.ok(!DEFAULT_MODE_RULES.broad.includes('mock'));
  assert.ok(!emptyData().settings.modeRules.broad.includes('mock'));
});

test('舊存檔裡「只算授課」扣模擬考的勾選隨該算法丟掉，「到校都算」原樣，不提示模擬考', () => {
  const d = normalizeData({ ...emptyData(), dataVersion: 4, settings: { ...emptyData().settings, modeRules: { narrow: ['holiday', 'mock'], broad: ['holiday'], loose: [] } } });
  assert.equal(d.dataVersion, DATA_VERSION);
  assert.equal(d.settings.modeRules.narrow, undefined);
  assert.ok(!d.settings.modeRules.broad.includes('mock'));
  assert.equal(d.settings.mockNotice, undefined);
});
