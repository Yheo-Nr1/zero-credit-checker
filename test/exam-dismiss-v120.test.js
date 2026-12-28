// 考完就放學（使用者 2026-12-28 設計稿留言）：考試只考上午、考完就放學的那天，
// 考試之後的節次當假日一併不計入；只考半天但下午照常上課的考試只扣考試節次；整天考整天不計入。
// 全部虛構資料。學期 2026-09-07～10-30，只有週五有課：第 1、4、5、6 節地理。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeClass } from '../src/engine.js';
import { crossCheck } from '../src/crosscheck.js';
import { baseInput, subjectOf, T } from './fixtures.js';
import { emptyData, normalizeData } from '../app/model.js';
import { saveEntry, listEntries } from '../app/calendar-list.js';

const DAY = '2026-10-16'; // 週五
const input = (o = {}) => {
  const b = baseInput();
  delete b.ceremonies;
  delete b.modeRules;
  const cells = { 5: { 1: T('地理'), 4: T('地理'), 5: T('地理'), 6: T('地理') } };
  return { ...b, ceremonies: { opening: false, closing: false }, timetableVersions: [{ id: 'v1', startDate: '2026-09-07', endDate: '2026-10-30', cells }], ...o };
};
const run = (o) => {
  const i = input(o);
  const r = computeClass(i);
  const c = crossCheck(i, r);
  assert.equal(c.skipped, null);
  assert.deepEqual(c.mismatches, []);
  return subjectOf(r, '地理').totals;
};

test('三種情形：整天考、半天考後照常上課、半天考後放學', () => {
  const none = run();
  const whole = run({ dayMarks: [{ date: DAY, type: 'exam', label: '期末考' }] });
  const stay = run({ periodMarks: [{ date: DAY, periods: [1, 2, 3, 4], kind: 'exam', label: '期末考', dismiss: false }] });
  // 使用者 2026-12-28 通案：只考上午、沒寫 dismiss＝考完就放學（下午當假日）
  const auto = run({ periodMarks: [{ date: DAY, periods: [1, 2, 3, 4], kind: 'exam', label: '期末考' }] });
  const leave = run({ periodMarks: [{ date: DAY, periods: [1, 2, 3, 4], kind: 'exam', label: '期末考', dismiss: true }] });
  // 那天地理 4 節（第 1、4 節上午，第 5、6 節下午）
  assert.equal(none.broad - whole.broad, 4, '整天考：4 節都不計入');
  assert.equal(none.broad - stay.broad, 2, '照常上課：只扣上午考試的 2 節');
  assert.equal(none.broad - leave.broad, 4, '考完放學：下午 2 節當假日也不計入');
  assert.equal(auto.broad, leave.broad, '只考上午沒特別設定：照考完放學');
  assert.equal(leave.narrow, whole.narrow);
  assert.equal(leave.loose, none.loose, '照學分算本來就不扣日子');
});

test('考完放學的下午算假日：取消勾選「考試」也照樣扣下午', () => {
  const rules = { narrow: ['holiday'], broad: ['holiday'] };
  const none = run({ modeRules: rules });
  const leave = run({ modeRules: rules, periodMarks: [{ date: DAY, periods: [1, 2, 3, 4], kind: 'exam', label: '期末考', dismiss: true }] });
  assert.equal(none.broad - leave.broad, 2);
});

test('行事曆存檔：考試勾「考完就放學」才存 dismiss；整天考或其他類別不存', () => {
  const data = normalizeData(emptyData());
  data.semester = { startDate: '2026-09-07', endDate: '2027-01-20' };
  const base = { date: DAY, endDate: '', type: 'exam', followWeekday: null, label: '期末考', grades: [1, 2], classes: [], allSchool: false };
  assert.equal(saveEntry(data, null, { ...base, periods: [1, 2, 3, 4], dismiss: true }), null);
  assert.equal(saveEntry(data, null, { ...base, date: '2026-10-23', periods: [], dismiss: true }), null);
  assert.equal(saveEntry(data, null, { ...base, date: '2026-10-30', type: 'activity', periods: [1, 2], dismiss: true }), null);
  const list = listEntries(data);
  assert.equal(list.find((e) => e.date === DAY).dismiss, true);
  assert.equal(list.find((e) => e.date === '2026-10-23').dismiss, undefined);
  assert.equal(list.find((e) => e.date === '2026-10-30').dismiss, undefined);
});
