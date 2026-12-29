// 效能最佳化（#175～#180）：變快但結果不變。全部虛構資料。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from './helpers/demo-fixture.js';
import { attendanceOf, attendanceState, compute, engineInput } from '../app/model.js';
import { applyAttendanceImport, importSummary, matchStudents, mergedAttendance, noOf, readAttendanceFile } from '../app/attendance.js';
import { classifyFile, prepareAttendance, applyAttendanceBatch, readMoves, readTimetable, readRoster } from '../app/importbatch.js';
import { scanFolder, folderQueue } from '../app/folderimport.js';
import { halfAbsences } from '../app/half.js';
import { computeClass } from '../src/index.js';
import { parseMovesDocx } from '../src/import/moves.js';
import { parseTimetableDocx } from '../src/import/timetable.js';
import { parseRosterFile } from '../src/import/roster.js';
import { buildXls, ATTENDANCE_HEADER, attendanceRow } from './helpers/xls-builder.js';
import { docx, p, timetableTable, movesTable } from './helpers/docx-builder.js';

const A = { cls: '101', clsName: '高一甲班' };
const B = { cls: '102', clsName: '高一乙班' };
const read = (name, modified, ...rows) => ({ ...readAttendanceFile(buildXls([{ name: '缺曠', rows: [ATTENDANCE_HEADER, ...rows.map(attendanceRow)] }]), name), modified });
const base = () => { const d = demoData(); d.classes.forEach((c, i) => { c.id = `K${i}`; }); d.currentClassId = 'K0'; return d; };
const s1 = { ...A, seat: 1, no: '915001', name: '林一帆' };
const s2 = { ...A, seat: 2, no: '915002', name: '陳二立' };
const b1 = { ...B, seat: 5, no: '915205', name: '何小青' };

/** 合併結果與驗算，去掉每次不同的編號 */
const merged = (data) => {
  const { sources, merged: m, check } = mergedAttendance(data);
  return { files: sources.map((s) => s.imp.fileName), records: [...m.records], removed: m.removed, check: { ok: check.ok, studentOk: [...check.studentOk], countedB: [...check.countedB], mismatches: check.mismatches } };
};
/** 同一份資料換一個匯入清單陣列：不會用到快取，從頭合併 */
const fromScratch = (data) => merged({ ...data, attendance: { ...data.attendance, imports: [...data.attendance.imports] } });

test('#175 對名單用索引：和逐一掃名單的結果相同（沒有學號、學號不同、學號重複、前導零）', () => {
  const d = base();
  const [a, b] = d.classes;
  a.students[2].studentNo = '';                                  // 名單沒有學號：用班級＋座號
  a.students[3].studentNo = '999999';                            // 座號相同、學號不同：不配對
  b.students.push({ id: 'dup', seat: 40, studentNo: '915001', name: '林一帆' });   // 兩班同學號
  const f = read('a.xls', 1, ...a.students.map((s, i) => ({ ...A, seat: s.seat, no: i === 4 ? '' : `915${String(i + 1).padStart(3, '0')}`, name: s.name, date: '2026-09-07', cells: { 1: '曠' } })),
    { ...b1, no: '0915205', date: '2026-09-07', cells: { 1: '曠' } });
  const m = matchStudents(d, f.analysis);
  const of = (no) => [...m].filter(([k]) => f.analysis.attendance.students.find((x) => x.student.key === k).student.studentNo === no).map(([, v]) => v.student.id);
  assert.equal(noOf('0915205'), noOf('915205'));
  assert.deepEqual(of('915001'), ['s1'], '同學號在兩班：以檔案寫的班級為準');
  assert.deepEqual(of('915003'), ['s3']);
  assert.deepEqual(of('915004'), [], '兩邊都有學號而且不同，座號相同也不配對');
  assert.deepEqual([...m.values()].filter((v) => v.student.seat === 5 && v.cls.id === 'K0').map((v) => v.student.id), ['s5']);
  assert.ok([...m.values()].some((v) => v.student.id === 'b1'));
});

const batches = {
  一般: () => [read('w1.xls', 1, { ...s1, date: '2026-09-07', cells: { 1: '曠' } }, { ...b1, date: '2026-09-08', cells: { 2: '事' } }), read('w2.xls', 2, { ...s1, date: '2026-09-14', cells: { 2: '事', 3: '病' } }, { ...s2, date: '2026-09-15', cells: { 1: '曠' } })],
  更正檔整份取代: () => [read('舊.xls', 1, { ...s1, date: '2026-09-07', cells: { 1: '曠' } }, { ...s2, date: '2026-09-08', cells: { 1: '曠' } }), read('新.xls', 2, { ...s1, date: '2026-09-07', cells: { 1: '事' } }, { ...s2, date: '2026-09-09', cells: { 2: '曠' } }), read('下週.xls', 3, { ...s1, date: '2026-09-14', cells: { 4: '曠' } })],
  範圍變窄: () => [read('舊.xls', 1, { ...s1, date: '2026-09-07', cells: { 1: '曠' } }, { ...s2, date: '2026-09-11', cells: { 1: '曠' } }), read('新.xls', 2, { ...s1, date: '2026-09-08', cells: { 1: '事' } }, { ...s2, date: '2026-09-11', cells: { 2: '曠' } })],
};
for (const [name, make] of Object.entries(batches)) for (const clearStale of [false, true]) {
  test(`#176 批次匯入沿用合併結果：和從頭合併相同（${name}${clearStale ? '、一併清掉' : ''}）`, () => {
    const d = base();
    const items = prepareAttendance(d, make(), { clearStale });
    applyAttendanceBatch(d, items);
    assert.deepEqual(merged(d), fromScratch(d));
    assert.ok(mergedAttendance(d).check.ok);
    assert.ok(mergedAttendance(d).sources.every((s, i) => s.imp === d.attendance.imports[i]), '來源要指到存下來的那一份');
  });
}

test('#176 預覽後名單變了：不可沿用舊的預覽結果', () => {
  const d = base();
  const f = read('a.xls', 1, { ...s1, date: '2026-09-07', cells: { 1: '曠' } });
  assert.equal(importSummary(d, f.analysis, f.imp).matched, 1);
  d.classes[0].students[0].studentNo = '888888';
  applyAttendanceImport(d, f.imp, f.analysis);
  assert.equal(mergedAttendance(d).merged.records.size, 0);
  assert.deepEqual(merged(d), fromScratch(d));
});

test('#177 共用分母：有人轉入、有人全學期在校，和各自單獨計算相同', () => {
  const d = base();
  d.classes[0].students[1].enrolledFrom = '2026-10-05';
  d.classes[0].students[3].suspendFrom = '2026-11-02';
  const input = engineInput(d, d.classes[0]);
  const all = computeClass(input);
  for (const student of input.students) {
    const alone = computeClass({ ...input, students: [student], absences: input.absences.filter((a) => a.studentId === student.id) }).students[0];
    assert.deepEqual(all.students.find((s) => s.student.id === student.id), alone, student.name);
  }
  const total = (i) => all.students[i].subjects.find((s) => s.subject === '國文').totals.broad;
  assert.equal(total(0), total(2));
  assert.ok(total(1) < total(0));
});

test('#178 只有報告會用的設定改了不重算；會影響計算或檢查的設定改了要重算', () => {
  const d = base();
  let rev = 5000;
  const run = () => compute(d, d.classes[0], ++rev);
  const first = run();
  for (const [k, v] of [['schoolName', '虛構高中'], ['signers', '甲、乙'], ['reportSections', ['cover']]]) { d.settings[k] = v; assert.equal(run(), first, k); }
  let last = first;
  for (const [k, v] of [['near', { numerator: 1, denominator: 5 }], ['officialMode', 'loose'], ['amLast', 3], ['ceremonies', { opening: false }], ['weekCount', 18], ['movesConfirmed', null], ['modeRules', { ...d.settings.modeRules, broad: ['holiday'] }], ['markTypes', { custom: '自訂' }]]) {
    d.settings[k] = v;
    const next = run();
    assert.notEqual(next, last, k);
    last = next;
  }
});

test('#179 直接用計算結果裡的缺曠狀態，和重算的內容相同', () => {
  const d = base();
  const f = read('a.xls', 1, { ...s1, date: '2026-09-07', cells: { 1: '曠', 2: '病' } }, { ...s2, date: '2026-09-08', cells: { 1: '事' } });
  applyAttendanceImport(d, f.imp, f.analysis);
  const r = compute(d, d.classes[0], 6000);
  const again = attendanceState(d, d.classes[0]);
  assert.equal(attendanceOf(d, d.classes[0], r), r.attendance);
  for (const k of ['students', 'absences', 'others', 'pending', 'covered', 'coverOf']) assert.deepEqual(r.attendance[k], again[k], k);
  assert.deepEqual(halfAbsences(d, d.classes[0], r), halfAbsences(d, d.classes[0], { ...r, attendance: undefined }));
  assert.deepEqual(attendanceOf(d, d.classes[0], null).students, again.students, '沒有計算結果時照舊重算');
});

/** 記下整份內容被讀了幾次 */
const counted = (name, bytes) => { const f = { name, size: bytes.length, reads: 0, arrayBuffer: async () => { f.reads++; return bytes.slice().buffer; }, slice: (a, b) => ({ arrayBuffer: async () => bytes.slice(a, b).buffer }) }; return f; };
const semester = { startDate: '2026-08-31', endDate: '2027-01-20' };
const mvBytes = (day) => docx(movesTable({ className: '高一甲', range: [115, 9, 7, 9, 11], rows: [['數', [9, 7, 1, 1], [9, day, 2, 2]]] }));
const ttBytes = docx(p('一一五學年度第一學期領域課程表　高一甲班　導師：王小明') + timetableTable({ 1: { 1: '數學|林一中' } }));

test('#180 分辨過的檔預覽時不再解析第二次，內容和直接選檔相同；取用一次就放掉', async () => {
  const mv = counted('調課.docx', mvBytes(8)), tt = counted('課表.docx', ttBytes);
  assert.equal((await classifyFile(mv)).kind, 'mv');
  const o = { semester, classNames: ['高一甲班'] };
  assert.deepEqual(await readMoves(mv, o), await parseMovesDocx(mvBytes(8), o));
  assert.equal(mv.reads, 1);
  await readMoves(mv, o);
  assert.equal(mv.reads, 2, '第二次取用要重新讀檔，不留在記憶體');
  const { items } = await scanFolder([{ file: tt, path: 'x/課表.docx' }], { semester });
  const [file] = folderQueue(items).files;
  assert.deepEqual(await readTimetable(file, { semester, fileName: file.name }), await parseTimetableDocx(ttBytes, { semester, fileName: file.name }));
  assert.equal(tt.reads, 1);
});

const rosterBytes = () => docx(`<w:tbl>${[['班級', '座號', '姓名'], ['高一甲', '1', '王小明']].map((r) => `<w:tr>${r.map((c) => `<w:tc>${p(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`);

test('#180 Word 名單：資料夾匯入與拖放都只讀一次，內容和直接選檔相同', async () => {
  const bytes = rosterBytes();
  const inFolder = counted('名單.docx', bytes);
  const { items } = await scanFolder([{ file: inFolder, path: 'x/名單.docx' }], { semester });
  assert.equal(items[0].kind, 'roster');
  assert.match(items[0].detail, /名單 1 班 1 人/);
  assert.deepEqual(await readRoster(folderQueue(items).files[0]), await parseRosterFile(bytes));
  assert.equal(inFolder.reads, 1, '資料夾匯入');
  const dropped = counted('名單.docx', bytes);
  assert.equal((await classifyFile(dropped)).kind, 'roster');
  assert.deepEqual(await readRoster(dropped), await parseRosterFile(bytes));
  assert.equal(dropped.reads, 1, '拖放');
  await readRoster(dropped);
  assert.equal(dropped.reads, 2, '取用一次就放掉');
});

test('#180 同名不同檔不會拿錯內容；沒有分辨過的檔照常解析', async () => {
  const a = counted('調課.docx', mvBytes(8)), b = counted('調課.docx', mvBytes(9));
  await classifyFile(a);
  const day = async (f) => (await readMoves(f, { semester, classNames: ['高一甲班'] })).sheets[0].moves[0].to.date;
  assert.equal(await day(b), '2026-09-09');
  assert.equal(await day(a), '2026-09-08');
});
