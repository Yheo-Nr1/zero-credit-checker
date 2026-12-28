// 停課日（颱風、天災）手動填連續多天：每一天都扣（週末除外）。全部虛構資料。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyData, normalizeData } from '../app/model.js';
import { syncFixed, fixedRows, setFixedDates } from '../app/fixed.js';

function school() {
  const d = emptyData();
  d.semester = { startDate: '2026-08-31', endDate: '2027-01-20', label: '虛構學期' };
  d.school.calendar = { dayMarks: [], periodMarks: [], pending: [], ruled: [] };
  return normalizeData(d);
}

test('停課日填「到」：中間每個上課日都扣，週末不算', () => {
  const d = school();
  // 2026-10-08（四）～2026-10-13（二）：10/10、10/11 是週末
  setFixedDates(d, 'typhoon', [{ date: '2026-10-08', endDate: '2026-10-13' }, { date: '2026-11-03' }]);
  syncFixed(d);
  const want = ['2026-10-08', '2026-10-09', '2026-10-12', '2026-10-13', '2026-11-03'];
  assert.deepEqual(fixedRows(d).find((r) => r.item.id === 'typhoon').dates, want);
  assert.deepEqual(d.school.fixedMarks.dayMarks.filter((m) => m.fixed === 'typhoon').map((m) => m.date), want);
});

test('補行上課日只算填的那一天', () => {
  const d = school();
  setFixedDates(d, 'makeup', [{ date: '2026-09-26', endDate: '2026-09-27' }]);
  syncFixed(d);
  const row = fixedRows(d).find((r) => r.item.id === 'makeup');
  assert.deepEqual(row?.dates ?? ['2026-09-26'], ['2026-09-26']);
});
