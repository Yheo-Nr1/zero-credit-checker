// 第三批回饋（docs/交接-2026-12-27-第三批回饋清單.md）的測試案例。資料全部虛構。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statTotal, statRecords, isStatPeriod } from '../src/attendance/index.js';

test('缺曠統計不含第 8、9 節（使用者 2026-12-27）', () => {
  const att = { records: [0, 1, 7, 8, 9].map((period) => ({ period })) };
  assert.equal(statTotal(att), 3);
  assert.deepEqual(statRecords(att).map((r) => r.period), [0, 1, 7]);
  assert.equal(isStatPeriod('8'), false);
  assert.equal(statTotal(undefined), 0);
});
