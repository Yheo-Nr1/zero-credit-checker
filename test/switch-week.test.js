// #231：學期中途換課表的那一週照實際上課日數節（使用者 2026-12-30 定案）。答案都是手算的，虛構資料。
//
// 學期 2026-09-07（一）～10-30（五），8 個完整週。數學 3 學分。
// 甲版：週一第 1、2 節、週三第 3 節。乙版：週四第 1 節、週五第 1、2 節。
// 9/23（三）起換成乙版 → 第 3 週（9/21～9/25）實際上：週一 2 節（甲）＋週四 1 節、週五 2 節（乙）＝5 節。
//   應出席＝3 × 7 ＋ 5＝26 節（舊算法 24 節）。
// 反過來，乙版換甲版（9/23 起）→ 第 3 週：週一、二還是乙版（沒課）＋週三 1 節（甲）＝1 節。應出席＝21 ＋ 1＝22 節。
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeClass } from '../src/index.js';
import { recompute, crossCheck } from '../src/crosscheck.js';

const T = (subject) => ({ subject, teacher: '虛構師' });
const A = { 1: { 1: T('數學'), 2: T('數學') }, 2: { 1: T('國文') }, 3: { 3: T('數學') } };
const B = { 2: { 1: T('國文') }, 4: { 1: T('數學') }, 5: { 1: T('數學'), 2: T('數學') } };
const SEM = { startDate: '2026-09-07', endDate: '2026-10-30' };
const swap = (first, second, from = '2026-09-23', before = '2026-09-22') => [
  { id: 'v1', label: '一', startDate: SEM.startDate, endDate: before, cells: first }, { id: 'v2', label: '二', startDate: from, endDate: SEM.endDate, cells: second },
];
const input = (over = {}) => ({ semester: SEM, ceremonies: { opening: false, closing: false }, timetableVersions: swap(A, B), students: [{ id: 's', name: '測試生' }], absences: [], ...over });
/** 兩套算法都要等於手算答案 */
function check(inp, [n, total, reached], subject = '數學') {
  const r = computeClass(inp);
  assert.deepEqual(crossCheck(inp, r).mismatches, []);
  const e = r.students[0].subjects.find((s) => s.subject === subject).modes;
  const i = recompute(inp).students.get('s').get(subject);
  for (const mode of ['broad', 'loose']) {
    assert.deepEqual([e[mode].noExclusion.numerator, e[mode].noExclusion.total, e[mode].noExclusion.reached], [n, total, reached], `引擎 ${mode}`);
    assert.deepEqual([i[mode].noExclusion.numerator, i[mode].noExclusion.total, i[mode].noExclusion.reached], [n, total, reached], `第二套 ${mode}`);
  }
  return r;
}
/** 缺掉的數學課：甲版 9/7～9/21 共 8 節，之後乙版 */
const SLOTS = [['2026-09-07', 1], ['2026-09-07', 2], ['2026-09-09', 3], ['2026-09-14', 1], ['2026-09-14', 2], ['2026-09-16', 3], ['2026-09-21', 1], ['2026-09-21', 2], ['2026-09-24', 1]];
const cut = (n) => SLOTS.slice(0, n).map(([date, period], i) => ({ id: `a${i}`, studentId: 's', date, period, type: 'absent' }));

test('週三換課表、那週實際 5 節：應出席 26。缺 8 節 24 < 26 未達（舊算法 24 會誤判達標）；缺 9 節 27 ≥ 26 達標', () => {
  const r = check(input({ absences: cut(8) }), [8, 26, false]);
  check(input({ absences: cut(9) }), [9, 26, true]);
  const math = r.subjects.find((s) => s.subject === '數學');
  assert.equal(math.creditFormula, '3學分×7完整週＋換課表週第3週5節＝26');
  assert.ok(!r.anomalies.some((a) => a.code === 'total_basis_mismatch'));
});

test('週三換課表、那週實際 1 節：應出席 22，缺 8 節 24 ≥ 22 達標，缺 7 節 21 < 22 未達', () => {
  const abs = (n) => [['2026-09-10', 1], ['2026-09-11', 1], ['2026-09-11', 2], ['2026-09-17', 1], ['2026-09-18', 1], ['2026-09-18', 2], ['2026-09-23', 3], ['2026-09-28', 1]].slice(0, n).map(([date, period], i) => ({ id: `a${i}`, studentId: 's', date, period, type: 'absent' }));
  check(input({ timetableVersions: swap(B, A), absences: abs(8) }), [8, 22, true]);
  check(input({ timetableVersions: swap(B, A), absences: abs(7) }), [7, 22, false]);
});

test('週一換課表、節次沒變的科目：照舊學分×週數，算式不提換課表', () => {
  check(input({ timetableVersions: swap(A, B, '2026-09-21', '2026-09-20') }), [0, 24, false]);
  const r = check(input(), [0, 8, false], '國文');
  assert.equal(r.subjects.find((s) => s.subject === '國文').creditFormula, '1學分×8週＝8');
});

test('換課表那週放假、調到第 8 節：扣的是實際那幾節，不重複扣', () => {
  // 9/21（一）放假：扣 2 節 → 到校都算 26 − 2＝24；照學分算不扣＝26
  const hol = input({ dayMarks: [{ date: '2026-09-21', type: 'holiday', label: '虛構假日' }] });
  const r = computeClass(hol);
  assert.deepEqual(crossCheck(hol, r).mismatches, []);
  const m = r.students[0].subjects.find((s) => s.subject === '數學').modes;
  assert.deepEqual([m.broad.noExclusion.total, m.loose.noExclusion.total], [24, 26]);
  // 9/25 第 1 節調到 9/25 第 8 節：26 − 1＝25
  check(input({ moves: [{ id: 'm', subject: '數學', from: { date: '2026-09-25', period: 1 }, to: { date: '2026-09-25', period: 8 } }] }), [0, 25, false]);
});

test('換課表那週才轉入：只算在校後實際上的節次', () => {
  // 9/24（四）轉入：第 3 週剩 3 節（週四 1、週五 2），第 4～8 週 15 節 → 18
  check(input({ students: [{ id: 's', name: '測試生', enrolledFrom: '2026-09-24' }] }), [0, 18, false]);
  // 9/28（一）轉入：第 3 週整週不在校 → 15
  check(input({ students: [{ id: 's', name: '測試生', enrolledFrom: '2026-09-28' }] }), [0, 15, false]);
});

test('中間有幾天沒有任何課表：缺資料不當成換課表，照學分算並列出', () => {
  const r = computeClass(input({ timetableVersions: swap(A, B, '2026-09-24', '2026-09-22') }));
  const math = r.subjects.find((s) => s.subject === '數學');
  assert.equal(math.totals.loose, 24);
  assert.ok(math.basisNote.unexplained.some((u) => u.week === 3));
});

test('指定正式週數：仍是學分×週數', () => {
  check(input({ semester: { ...SEM, weekCount: 8 } }), [0, 24, false]);
});
