// 端到端標準答案：從 Excel 檔（虛構）匯入，一路到「有沒有達 1/3」。答案都是手算的，寫在註解裡。
// golden.test.js 從引擎輸入開始驗；這裡連讀檔、對名單、合併、待確認判定一起驗。
//
// 共同資料：學期 2026-08-31（一）～2027-01-15（五），共 20 週。數學＝週一第 1、2 節、週三第 3 節，3 學分。
// 應出席＝3 × 20＝60 節。開學日、休業式不扣。達標條件：缺課 × 3 ≥ 應出席。
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyData, newClass, compute } from '../app/model.js';
import { prepareAttendance, applyAttendanceBatch } from '../app/importbatch.js';
import { loadAttendanceFile } from '../app/attendance.js';
import { makeXlsx } from './helpers/xlsx-builder.js';

const SEM = { startDate: '2026-08-31', endDate: '2027-01-15' };
const day = (from, n) => new Date(Date.parse(from) + n * 86400000).toISOString().slice(0, 10);
/** 數學課的節次，依時間排序：每週 週一1、週一2、週三3 */
const MATH = Array.from({ length: 20 }, (_, w) => [[day(SEM.startDate, w * 7), 1], [day(SEM.startDate, w * 7), 2], [day(SEM.startDate, w * 7 + 2), 3]]).flat();
const HEAD = ['班級', '座號', '學號', '姓名', '日期', 'o', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** marks：[[日期, 節次, 假別]] → 一份缺曠 .xlsx */
function file(marks, name) {
  const rows = new Map();
  for (const [date, period, code] of marks) {
    if (!rows.has(date)) rows.set(date, ['高一甲班', '1', '900001', '測試生', date, ...Array(10).fill('')]);
    rows.get(date)[5 + period] = code;
  }
  return loadAttendanceFile(makeXlsx([{ name: '缺曠', rows: [HEAD, ...rows.values()] }]), name);
}
const take = (n, code, from = 0) => MATH.slice(from, from + n).map(([d, p]) => [d, p, code]);

let rev = 0;
async function run(files, { calendar = {}, edit = () => {} } = {}) {
  const d = emptyData();
  d.semester = { ...d.semester, ...SEM };
  d.settings.ceremonies = { opening: false, closing: false };
  const c = { ...newClass('高一甲班'), id: 'c', grade: 10, students: [{ id: 's', seat: 1, studentNo: '900001', name: '測試生' }] };
  d.classes = [c];
  d.currentClassId = 'c';
  const T = (subject) => ({ subject, teacher: '虛構師' });
  d.school.classes[c.classKey] = { classKey: c.classKey, className: '高一甲班', grade: 1, moves: [], timetableVersions: [{ id: 'v', label: '課表', ...SEM, cells: { 1: { 1: T('數學'), 2: T('數學') }, 2: { 1: T('國文') }, 3: { 3: T('數學') } } }] };
  // 至少要有一筆行事曆才會出判定；放在沒有數學課的週二
  d.school.calendar = { ...d.school.calendar, dayMarks: [{ date: '2026-10-06', type: 'holiday', label: '虛構假日' }, ...(calendar.dayMarks ?? [])], periodMarks: [] };
  for (const [i, marks] of files.entries()) {
    const items = prepareAttendance(d, [await file(marks, `${i}.xlsx`)]);
    assert.equal(items[0].skip, null);
    applyAttendanceBatch(d, items);
  }
  edit(d, c);
  const r = compute(d, d.classes[0], ++rev);
  assert.ok(!r.error, r.error?.message);
  assert.ok(r.crosscheck.ok, JSON.stringify(r.crosscheck.mismatches[0]));
  const math = r.students[0].subjects.find((s) => s.subject === '數學');
  const of = (v) => { const m = math.modes.broad[v]; return [m.numerator, m.total, m.reached]; };
  return { all: of('noExclusion'), major: of('majorExcluded'), held: !!math.openRange };
}

test('分母 60：缺 19 節 57 < 60 未達；缺 20 節 60 ≥ 60 剛好達標', async () => {
  assert.deepEqual((await run([take(19, '曠')])).all, [19, 60, false]);
  assert.deepEqual((await run([take(20, '曠')])).all, [20, 60, true]);
});

test('分母 59（週三放假一天，扣 1 節）：缺 20 節 60 ≥ 59 達標；缺 19 節 57 < 59 未達', async () => {
  const calendar = { dayMarks: [{ date: '2027-01-13', type: 'holiday', label: '虛構放假' }] };
  assert.deepEqual((await run([take(20, '曠')], { calendar })).all, [20, 59, true]);
  assert.deepEqual((await run([take(19, '曠')], { calendar })).all, [19, 59, false]);
});

test('分母 61（週六補週三的課，加 1 節）：缺 20 節 60 < 61 未達；缺 21 節 63 ≥ 61 達標', async () => {
  const calendar = { dayMarks: [{ date: '2027-01-09', type: 'makeup', label: '虛構補課', followWeekday: 3 }] };
  assert.deepEqual((await run([take(20, '曠')], { calendar })).all, [20, 61, false]);
  assert.deepEqual((await run([take(21, '曠')], { calendar })).all, [21, 61, true]);
});

test('曠、事、缺合計；病假、公假、第 8 節不計：18 曠＋1 事＋1 缺＝20 達標，另有 5 病 5 公 3 節第 8 節曠課不影響', async () => {
  const marks = [...take(18, '曠'), ...take(1, '事', 18), ...take(1, '缺', 19), ...take(5, '病', 20), ...take(5, '公', 25), ...[0, 7, 14].map((n) => [day(SEM.startDate, n), 8, '曠'])];
  assert.deepEqual((await run([marks])).all, [20, 60, true]);
});

test('部分更新：第二份檔只含前 4 週且銷掉 2 節，第 5 週以後的舊紀錄保留。20 − 2＝18 未達', async () => {
  // 前 4 週＝12 節數學。新檔最早、最晚日要和舊檔前 4 週相同，所以保留頭尾，銷掉中間 2 節
  const first = take(20, '曠');
  const redo = take(12, '曠').filter((_, i) => i !== 4 && i !== 5);
  assert.deepEqual((await run([first, redo])).all, [18, 60, false]);
});

test('重大變故事假：18 曠＋2 事＝20 達標；會議通過而標記後 18 未達，沒標記就照計', async () => {
  const marks = [...take(18, '曠'), ...take(2, '事', 18)];
  const none = await run([marks]);
  assert.deepEqual([none.all, none.major], [[20, 60, true], [20, 60, true]]);
  const passed = await run([marks], { edit: (d, c) => { c.majorEventMarks = MATH.slice(18, 20).map(([date, period]) => ({ studentId: 's', date, period: String(period) })); } });
  assert.deepEqual([passed.all, passed.major], [[20, 60, true], [18, 60, false]]);
});

test('不認得的代碼：19 曠＋1 個「？」，不計 19 未達、計入 20 達標，結論不同要暫停；18 曠＋1 個「？」兩種都未達，不暫停', async () => {
  const at = (n) => [...take(n, '曠'), ...take(1, '？', n)];
  assert.equal((await run([at(19)])).held, true);
  assert.equal((await run([at(18)])).held, false);
});
