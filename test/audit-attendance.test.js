// 獨立審核 #232～#234：缺曠來源不完整時不得當成「完整、可信」。全部虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from './helpers/demo-fixture.js';
import { buildXls, ATTENDANCE_HEADER, attendanceRow } from './helpers/xls-builder.js';
import { makeXlsx } from './helpers/xlsx-builder.js';
import { compute, attendanceState } from '../app/model.js';
import { readAttendanceFile, loadAttendanceFile, applyAttendanceImport } from '../app/attendance.js';
import { prepareAttendance, applyAttendanceBatch } from '../app/importbatch.js';
import { attPreview } from '../app/views/attendance.js';
import { analyzeAttendance } from '../src/attendance/index.js';

const A = { cls: '101', clsName: '高一甲班' };
const S1 = { ...A, seat: 1, no: '915001', name: '林一帆' };
const S2 = { ...A, seat: 2, no: '915002', name: '陳二立' };
const xls = (rows, header = ATTENDANCE_HEADER) => buildXls([{ name: '缺曠', rows: [header, ...rows] }]);
const read = (rows, name = '缺曠.xls', header = ATTENDANCE_HEADER) => readAttendanceFile(xls(rows, header), name);
const store = (data, { imp, analysis }, id) => applyAttendanceImport(data, imp, analysis, { id });
/** 拿掉某幾個節次欄（標題與資料都拿掉） */
const without = (rows, names) => {
  const drop = new Set(names.map((n) => ATTENDANCE_HEADER.indexOf(n)));
  return [ATTENDANCE_HEADER, ...rows].map((r) => r.filter((_, i) => !drop.has(i)));
};
const cut = (rows, names, name = '缺欄.xls') => { const [h, ...rest] = without(rows, names); return read(rest, name, h); };
const cellsOf = (data, sid) => attendanceState(data, data.classes[0]).absences.filter((a) => a.studentId === sid).map((a) => `${a.date}#${a.period}`).sort();

// ---------------------------------------------------------------- #232 A 重複節次欄

const DUP = [...ATTENDANCE_HEADER, '第1節'];
test('#232 同一節有兩欄而內容不同：不匯入，並說明是哪一節', () => {
  const r = read([[...attendanceRow({ ...S1, date: '2026-09-07', cells: {} }), '曠']], '重複欄.xls', DUP);
  assert.equal(r.analysis.verification.ok, false);
  const [item] = prepareAttendance(demoData(), [r]);
  assert.match(item.skip, /第 1 節.*兩欄/);
});

test('#232 重複節次欄是空的或內容完全相同：照常匯入', () => {
  for (const [first, second] of [['曠', ''], ['曠', '曠']]) {
    const r = read([[...attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: first } }), second]], '重複欄.xls', DUP);
    assert.equal(r.analysis.verification.ok, true, `${first}/${second}`);
    assert.equal(prepareAttendance(demoData(), [r])[0].skip, null);
  }
});

test('#232 舊版網站已存進來的重複欄檔案：相關學生待驗算，不當成 0 節', () => {
  const d = demoData();
  store(d, read([[...attendanceRow({ ...S1, date: '2026-09-07', cells: {} }), '曠']], '重複欄.xls', DUP), 'old');
  assert.ok(attendanceState(d, d.classes[0]).pending.has('s1'));
});

// ---------------------------------------------------------------- #232 B 缺節次欄

test('#232 缺少計入節次的欄位：不匯入，也不蓋掉舊紀錄', () => {
  const d = demoData();
  store(d, read([attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: '曠', 5: '曠' } })], '完整.xls'), 'full');
  const r = cut([attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: '曠' } })], ['五']);
  const items = prepareAttendance(d, [r]);
  assert.match(items[0].skip, /第 5 節/);
  applyAttendanceBatch(d, items);
  assert.deepEqual(d.attendance.imports.map((x) => x.id), ['full']);
  assert.deepEqual(cellsOf(d, 's1'), ['2026-09-07#1', '2026-09-07#5']);
});

test('#232 缺第 0 節欄的檔可以匯入，但不能清掉舊檔第 0 節的曠課（會影響曠課累計）', () => {
  const d = demoData();
  store(d, read([attendanceRow({ ...S1, date: '2026-09-07', cells: { 0: '曠', 1: '曠' } })], '完整.xls'), 'full');
  const r = cut([attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: '事' } })], ['o']);
  const items = prepareAttendance(d, [r]);
  assert.equal(items[0].skip, null);
  applyAttendanceBatch(d, items);
  assert.equal(d.attendance.imports.length, 2, '舊檔還有第 0 節資料，不能移除');
  const state = attendanceState(d, d.classes[0]);
  assert.equal(state.pending.size, 0);
  assert.deepEqual(state.absences.filter((a) => a.studentId === 's1').map((a) => [a.period, a.type]).sort(), [[0, 'absent'], [1, 'personal']]);
});

// ---------------------------------------------------------------- #233 無法辨識的代碼、日期、學生

const official = (d, sid, rev) => { const r = compute(d, d.classes[0], rev); assert.ok(!r.error, r.error?.message); return r.students.find((s) => s.student.id === sid); };

test('#233 不認得的代碼列為待確認：分別算「不計入」與「計入」，兩種結論不同才暫停', () => {
  const d = demoData();
  store(d, read([attendanceRow({ ...S2, date: '2026-09-07', cells: { 1: '？' } })]), 'a');
  const st = official(d, 's2', 101);
  const hit = st.subjects.filter((s) => s.uncertain?.some((u) => u.title.includes('？')));
  assert.equal(hit.length, 1);
  const range = hit[0].range.broad.noExclusion;
  assert.equal(range.numMax, range.numMin + 1);
});

test('#233 不認得的代碼在不計入的節次：不影響任何科目', () => {
  const d = demoData();
  store(d, read([attendanceRow({ ...S2, date: '2026-09-07', cells: { 9: '？' } })]), 'a');
  assert.ok(official(d, 's2', 102).subjects.every((s) => !s.uncertain?.some((u) => u.title.includes('？'))));
});

test('#233 日期看不懂的曠課：不知道是哪一科，該生全部科目暫停；其他人照常', () => {
  const d = demoData();
  const bad = attendanceRow({ ...S1, date: '2026-09-07', cells: { 3: '曠' } });
  bad[ATTENDANCE_HEADER.indexOf('日期')] = '115/13/45';
  store(d, read([bad, attendanceRow({ ...S2, date: '2026-09-07', cells: { 1: '曠' } })]), 'a');
  const mine = official(d, 's1', 103);
  assert.ok(mine.subjects.length && mine.subjects.every((s) => s.hold.some((h) => /第 2 列/.test(h.message))), JSON.stringify(mine.subjects[0]?.hold));
  assert.ok(official(d, 's2', 103).subjects.every((s) => !s.hold.length));
});

test('#233 日期看不懂但那一列只有病假、公假：不影響零學分判定，不暫停', () => {
  const d = demoData();
  const bad = attendanceRow({ ...S1, date: '2026-09-07', cells: { 3: '病', 9: '曠' } });
  bad[ATTENDANCE_HEADER.indexOf('日期')] = '';
  store(d, read([bad, attendanceRow({ ...S1, date: '2026-09-08', cells: { 1: '曠' } })]), 'a');
  assert.ok(official(d, 's1', 104).subjects.every((s) => !s.hold.length));
});

test('#233 有日期看不懂的曠課時不移除舊檔；更正檔匯入後暫停解除', () => {
  const d = demoData();
  store(d, read([attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: '曠' } })], '舊.xls'), 'old');
  const bad = attendanceRow({ ...S1, date: '2026-09-07', cells: { 3: '曠' } });
  bad[ATTENDANCE_HEADER.indexOf('日期')] = '壞';
  store(d, read([attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: '曠' } }), bad], '新.xls'), 'new');
  assert.deepEqual(d.attendance.imports.map((x) => x.id), ['old', 'new']);
  assert.ok(official(d, 's1', 105).subjects.some((s) => s.hold.length));
  store(d, read([attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: '曠', 3: '曠' } })], '更正.xls'), 'fix');
  assert.ok(official(d, 's1', 106).subjects.every((s) => !s.hold.length));
});

test('#233 看不出是哪位學生的曠課：勾選確認前不能匯入，匯入後檢核表持續列出', () => {
  const d = demoData();
  const nobody = attendanceRow({ ...A, seat: '', no: '', name: '', date: '2026-09-07', cells: { 1: '曠' } });
  const r = read([nobody, attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: '曠' } })]);
  const items = prepareAttendance(d, [r]);
  const button = (ui) => String(attPreview({ data: d, ui }, { items, failed: [], roster: null }).apply);
  assert.match(button({}), /disabled/);
  assert.doesNotMatch(button({ impAttRows: true }), /disabled/);
  applyAttendanceBatch(d, items);
  const item = compute(d, d.classes[0], 107).readiness.find((x) => x.code === 'attendance_rows');
  assert.equal(item.ok, false);
  assert.match(item.detail ?? item.message, /1 列/);
});

test('#233 看不出是誰的列有寫日期：之後的檔要涵蓋到那一天才解除，只涵蓋其他日期不算更正', () => {
  const d = demoData();
  const lost = () => compute(d, d.classes[0], ++seq).readiness.some((x) => x.code === 'attendance_rows');
  let seq = 300;
  const known = (date) => attendanceRow({ ...S1, date, cells: { 1: '曠' } });
  store(d, read([known('2026-09-07'), known('2026-09-08'), attendanceRow({ ...A, seat: '', no: '', name: '', date: '2026-09-09', cells: { 3: '曠' } })], '一.xls'), 'one');
  assert.equal(lost(), true);
  store(d, read([known('2026-09-07'), known('2026-09-08')], '二.xls'), 'two');
  assert.equal(lost(), true, '第二份只到 9/8，9/9 那列還沒有交代');
  assert.ok(d.attendance.imports.some((x) => x.id === 'one'));
  store(d, read([known('2026-09-07'), known('2026-09-09')], '三.xls'), 'three');
  assert.equal(lost(), false);
});

test('#233 路徑 B 自己判斷哪些列無效：匯入解析多丟一列時要抓得出來', () => {
  const r = read([attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: '曠' } }), attendanceRow({ ...S2, date: '2026-09-07', cells: {} })]);
  const { preview } = r.analysis;
  const tampered = { ...preview, records: [], students: [], rowDates: [], invalidRows: [2], stats: { ...preview.stats, invalidRows: 1, droppedCells: 1, records: 0 } };
  assert.equal(analyzeAttendance({ rows: r.imp.rows, preview: tampered }).verification.ok, false);
});

// ---------------------------------------------------------------- #234 多工作表

const HEAD = ['班級', '座號', '學號', '姓名', '日期', 'o', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const xrow = (no, seat, date, cells, cls = '高一甲班') => [cls, seat, no, '虛構', date, ...Array.from({ length: 10 }, (_, p) => cells[p] ?? '')];
const xlsx = (sheets) => loadAttendanceFile(makeXlsx(sheets), '缺曠.xlsx');

test('#234 隱藏的工作表不讀，並寫明沒有讀哪一張', async () => {
  const r = await xlsx([
    { name: '最新', rows: [HEAD, xrow('915001', '1', '2026-09-07', { 1: '曠' })] },
    { name: '舊草稿', hidden: true, rows: [HEAD, xrow('915001', '1', '2026-09-08', { 1: '曠', 2: '曠' })] },
  ]);
  assert.equal(r.analysis.attendance.totals.records, 1);
  const note = r.analysis.preview.anomalies.find((a) => a.code === 'hidden_sheet');
  assert.equal(note?.severity, 'warning');
  assert.match(note.message, /舊草稿/);
});

test('#234 舊版 .xls 的隱藏工作表同樣不讀', () => {
  const r = readAttendanceFile(buildXls([
    { name: '最新', rows: [ATTENDANCE_HEADER, attendanceRow({ ...S1, date: '2026-09-07', cells: { 1: '曠' } })] },
    { name: '舊草稿', hidden: true, rows: [ATTENDANCE_HEADER, attendanceRow({ ...S1, date: '2026-09-08', cells: { 1: '曠' } })] },
  ]), '缺曠.xls');
  assert.equal(r.analysis.attendance.totals.records, 1);
  assert.ok(r.analysis.preview.anomalies.some((a) => a.code === 'hidden_sheet'));
});

test('#234 缺曠工作表全部隱藏：不匯入並說明原因', async () => {
  await assert.rejects(xlsx([{ name: '舊草稿', hidden: true, rows: [HEAD, xrow('915001', '1', '2026-09-07', { 1: '曠' })] }]), /隱藏/);
});

test('#234 隱藏的列與刪除線照樣計入，但要勾選確認後才能匯入', async () => {
  const r = await xlsx([{ name: '缺曠', hiddenRows: [1], rows: [HEAD, xrow('915001', '1', '2026-09-07', { 1: '曠' }), xrow('915001', '1', '2026-09-08', { 2: { v: '曠', struck: true } })] }]);
  assert.equal(r.analysis.attendance.totals.records, 2);
  const codes = r.analysis.preview.anomalies.map((a) => a.code);
  assert.ok(codes.includes('hidden_row') && codes.includes('struck_cell'), codes.join());
  const d = demoData();
  const items = prepareAttendance(d, [r]);
  const button = (ui) => String(attPreview({ data: d, ui }, { items, failed: [], roster: null }).apply);
  assert.match(button({}), /disabled/);
  assert.doesNotMatch(button({ impAttRows: true }), /disabled/);
});

test('#234 第二張表的班級欄名不同（班級／班級名稱）：班級不能遺失', async () => {
  const head2 = HEAD.map((h) => (h === '班級' ? '班級名稱' : h));
  const r = await xlsx([
    { name: '甲班', rows: [HEAD, xrow('', '1', '2026-09-07', { 1: '曠' })] },
    { name: '乙班', rows: [head2, xrow('', '1', '2026-09-07', { 1: '曠' }, '高一乙班')] },
  ]);
  const st = r.analysis.preview.students;
  assert.deepEqual(st.map((s) => s.className || s.classCode), ['高一甲班', '高一乙班']);
  assert.equal(r.analysis.attendance.totals.records, 2);
  assert.equal(r.analysis.verification.ok, true);
  // 存檔只留原始格子：重新解析結果要一樣
  const d = demoData();
  store(d, r, 'x');
  assert.deepEqual(cellsOf(d, 's1'), ['2026-09-07#1']);
});

test('#234 接起來的格數要等於各工作表原本的格數', async () => {
  const r = await xlsx([
    { name: '一', rows: [HEAD, xrow('915001', '1', '2026-09-07', { 1: '曠', 2: '事' })] },
    { name: '二', rows: [HEAD, xrow('915001', '1', '2026-09-08', { 1: '曠' })] },
  ]);
  const check = r.analysis.verification.checks.find((c) => c.name.includes('各工作表'));
  assert.deepEqual([check?.expected, check?.actual, check?.ok], [3, 3, true]);
});
