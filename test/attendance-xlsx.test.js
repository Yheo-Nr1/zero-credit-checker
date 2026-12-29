// 缺曠匯入讀 .xlsx／.xlsm（第五批回饋第 5 項）：同一份內容存成哪一種，解析與驗算結果相同。只用虛構資料。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildXls, buildCfb, ATTENDANCE_HEADER, attendanceRow, isoToSerial } from './helpers/xls-builder.js';
import { makeXlsx } from './helpers/xlsx-builder.js';
import { parseAttendanceFile, parseAttendanceXls, analyzeAttendance } from '../src/attendance/index.js';
import { readXlsx } from '../src/import/xlsx.js';
import { loadAttendanceFile, readAttendanceFile } from '../app/attendance.js';
import { classifyFile } from '../app/importbatch.js';
import { scanFile } from '../app/folderimport.js';
import { ATT_ACCEPT, attFileButton } from '../app/views/attendance.js';

const A = { seat: '01', no: '900001', name: '虛構甲' };
const B = { seat: '02', no: '900002', name: '虛構乙' };
const rows = () => [
  ATTENDANCE_HEADER,
  attendanceRow({ ...A, date: '2026-09-07', cells: { 0: '遲', 1: '曠', 2: '事', 9: '自' } }),
  attendanceRow({ ...A, date: '2026-09-08', cells: { 4: '病', 6: '缺' } }),
  attendanceRow({ ...B, date: '2026-09-07', cells: { 1: '曠' } }),
  attendanceRow({ ...B, date: '2026-09-09', cells: { 3: '假' } }),   // 未知假別
];
const sheet = (r, name = '缺曠') => [{ name, rows: r }];
const file = (name, bytes) => new File([bytes], name);
/** 不比對儲存格原樣（.xls 的空白格是 ''／null、.xlsx 是沒有這一格）；比對解析與驗算的結果 */
const outcome = (parsed) => {
  const a = analyzeAttendance(parsed);
  const { columns, periodColumns, ...preview } = a.preview;
  return { preview, students: a.attendance.students, totals: a.attendance.totals, ok: a.verification.ok, checks: a.verification.checks };
};

test('.xlsx、.xlsm 和 .xls 的解析與驗算結果相同；日期是數值序號', async () => {
  const xls = outcome(parseAttendanceXls(buildXls(sheet(rows()))));
  const xlsx = outcome(await parseAttendanceFile(makeXlsx(sheet(rows()))));
  assert.equal(xlsx.ok, true);
  assert.equal(xls.totals.counted, 4);
  assert.deepEqual(xlsx, xls);
  assert.deepEqual(xlsx.preview.dateRange, { from: '2026-09-07', to: '2026-09-09' });
  // .xls 也走同一個入口
  assert.deepEqual(outcome(await parseAttendanceFile(buildXls(sheet(rows()), { biff: 8 }))), xls);
});

test('日期格的各種寫法：數字序號、民國 7 位、西元 8 位、文字、ISO 日期格、1904 日期系統', async () => {
  const r = rows();
  r[1][6] = 1150907;
  r[2][6] = 20260908;
  r[3][6] = '115/09/07';
  r[4][6] = { d: '2026-09-09T00:00:00' };
  const a = analyzeAttendance(await parseAttendanceFile(makeXlsx(sheet(r))));
  assert.deepEqual([...new Set(a.preview.records.map((x) => x.date))].sort(), ['2026-09-07', '2026-09-08', '2026-09-09']);
  assert.equal(a.preview.invalidRows.length, 0);
  assert.equal(a.verification.ok, true, JSON.stringify(a.verification.checks.filter((c) => !c.ok)));

  const old = [ATTENDANCE_HEADER, attendanceRow({ ...A, date: '2026-09-07', cells: { 1: '曠' } })];
  old[1][6] = isoToSerial('2026-09-07') - 1462;
  const b = analyzeAttendance(await parseAttendanceFile(makeXlsx(sheet(old), { date1904: true })));
  assert.deepEqual(b.preview.records.map((x) => x.date), ['2026-09-07']);
  assert.equal(b.verification.ok, true);
});

test('好幾張缺曠工作表接在一起讀；沒有缺曠欄位的活頁簿說明原因', async () => {
  const r = rows();
  const two = makeXlsx([{ name: '前', rows: r.slice(0, 3) }, { name: '後', rows: [r[0], ...r.slice(3)] }]);
  const p = await parseAttendanceFile(two);
  assert.equal(p.preview.students.length, 2);
  assert.ok(p.preview.anomalies.some((x) => x.code === 'multiple_sheets'));
  await assert.rejects(parseAttendanceFile(makeXlsx(sheet([['甲', '乙'], ['1', '2']]))), /沒有缺曠記錄格式/);
});

test('匯入預覽用的讀法：.xlsx 和 .xls 存下來的資料算出相同結果', async () => {
  const x = await loadAttendanceFile(makeXlsx(sheet(rows())), '缺曠.xlsx');
  const s = readAttendanceFile(buildXls(sheet(rows())), '缺曠.xls');
  assert.deepEqual(x.analysis.attendance.totals, s.analysis.attendance.totals);
  // 存檔是 JSON：存了再讀、重新解析，結果不變
  const { parseAttendanceRows } = await import('../src/attendance/index.js');
  const saved = JSON.parse(JSON.stringify(x.imp));
  const again = analyzeAttendance({ rows: saved.rows, preview: parseAttendanceRows(saved.rows, saved), date1904: saved.date1904 });
  assert.deepEqual(again.attendance.totals, x.analysis.attendance.totals);
  assert.equal(again.verification.ok, true);
});

test('設了密碼的 .xlsx 說明要移除密碼；超過列數上限不默默少讀', async () => {
  await assert.rejects(parseAttendanceFile(buildCfb('EncryptedPackage', new Uint8Array(10))), /設了密碼/);
  await assert.rejects(readXlsx(makeXlsx(sheet(rows())), { maxRows: 3 }), /超過 3 列/);
  const plain = await readXlsx(makeXlsx(sheet(rows())));
  assert.equal(typeof plain.sheets[0].rows[1][6], 'string', '名單匯入照舊拿文字');
});

test('分辨檔案種類：缺曠 .xlsx／.xlsm 是缺曠檔（雖然也有班級、座號、姓名欄）', async () => {
  for (const name of ['虛構缺曠.xlsx', '虛構缺曠.xlsm', '虛構缺曠.XLSX']) assert.equal((await classifyFile(file(name, makeXlsx(sheet(rows()))))).kind, 'att', name);
  const roster = makeXlsx(sheet([['班級名稱', '座號', '姓名'], ['高一虛構班', '1', '虛構甲']]));
  assert.equal((await classifyFile(file('名冊.xlsx', roster))).kind, 'roster');
  const other = await classifyFile(file('別的.xlsx', makeXlsx(sheet([['標題'], ['內容']]))));
  assert.equal(other.kind, null);
});

test('資料夾匯入：缺曠 .xlsx 列為可匯入，不相干的 .xlsx 不勾', async () => {
  const ok = await scanFile({ file: file('缺曠.xlsx', makeXlsx(sheet(rows()))), path: 'a/缺曠.xlsx' });
  assert.equal(ok.kind, 'att');
  const no = await scanFile({ file: file('別的.xlsx', makeXlsx(sheet([['標題']]))), path: 'a/別的.xlsx' });
  assert.equal(no.kind, null);
  assert.ok(no.reason);
});

test('選檔視窗看得到 .xls、.xlsx、.xlsm；按鈕文字不再寫只收 .xls', () => {
  for (const ext of ['.xls', '.xlsx', '.xlsm']) assert.ok(ATT_ACCEPT.split(',').includes(ext), ext);
  assert.match(String(attFileButton()), /匯入缺曠檔…/);
});
