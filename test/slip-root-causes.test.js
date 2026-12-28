// 調課單讀取的四個根因（清單第 19 項）：臨時課表、檔名「有取消」、日期星期矛盾、教師聯與班級通知單不一致。全部虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { docx, movesTable, tbl, p } from './helpers/docx-builder.js';
import { parseMovesDocx, checkMovesAgainstTimetable, checkMoveFiles, compareTempLessons, readTempTimetable } from '../src/import/moves.js';

const SEM = { startDate: '2026-08-31', endDate: '2027-01-20' };
const OPT = { semester: SEM, classNames: ['高一甲班', '高一乙班'] };
const range = [115, 9, 7, 9, 11];
const issued = [9, 3];
const c = (subject) => ({ subject, teacher: '' });
// 週一第1節數學、週二第2節英語文、週三第3節音樂、週四第2節物理、週五第3節美術
const cells = { 1: { 1: c('數學') }, 2: { 1: c('英語文'), 2: c('英語文') }, 3: { 3: c('音樂') }, 4: { 2: c('物理') }, 5: { 3: c('美術') } };
const V = { 高一甲: [{ id: 'v', startDate: SEM.startDate, endDate: SEM.endDate, cells }], 高一乙: [{ id: 'w', startDate: SEM.startDate, endDate: SEM.endDate, cells }] };
const swap = (cls = '高一甲') => movesTable({ className: cls, rows: [['數', [9, 7, 1, 1], [9, 8, 2, 2]], ['英', [9, 8, 2, 2], [9, 7, 1, 1]]], range, issued });

test('檔名寫「有取消」：依檔內標記處理，不整檔扣住', async () => {
  const r = await parseMovesDocx(docx(swap()), { ...OPT, fileName: '王老師調課(有取消).docx' });
  assert.ok(r.warnings.some((w) => w.code === 'moves_partly_cancelled'));
  assert.ok(!r.warnings.some((w) => w.code === 'moves_maybe_cancelled'));
  assert.ok(r.sheets[0].moves.every((m) => !m.maybeCancelled));
  const check = checkMovesAgainstTimetable(r, V, SEM);
  assert.deepEqual(check.results.map((x) => x.status), ['ok', 'ok']);
});

test('檔名表示整檔取消：仍整檔待確認', async () => {
  for (const name of ['王老師調課(取消).docx', '0920重調-作廢.docx']) {
    const r = await parseMovesDocx(docx(swap()), { ...OPT, fileName: name });
    assert.ok(r.warnings.some((w) => w.code === 'moves_maybe_cancelled'), name);
    assert.ok(r.sheets[0].moves.every((m) => m.maybeCancelled), name);
  }
});

test('檔名表示整檔取消、但檔內的單自己標了已取消：照檔內標記，沒標的單照常', async () => {
  const cancelled = swap('高一乙').replace('調　課　通　知　單', '調　課　通　知　單　　已取消');
  const r = await parseMovesDocx(docx(swap() + cancelled), { ...OPT, fileName: '王老師調課(取消).docx' });
  assert.ok(!r.warnings.some((w) => w.code === 'moves_maybe_cancelled'));
  assert.ok(r.warnings.some((w) => w.code === 'moves_partly_cancelled'));
  assert.deepEqual(r.sheets.map((s) => [s.classKey, s.slip, s.moves.some((m) => m.maybeCancelled)]), [['高一甲', null, false], ['高一乙', 'cancel', false]]);
});

test('日期和星期矛盾：照星期讀才接得回起點，就照星期讀並說明', async () => {
  // 第一列改到「9/10 星期二」（9/10 是週四），第二列從 9/8 週二換回 → 照星期讀成 9/8 才接得起來
  const r = await parseMovesDocx(docx(movesTable({ className: '高一甲', rows: [['數', [9, 7, 1, 1], [9, 10, 2, 2]], ['英', [9, 8, 2, 2], [9, 7, 1, 1]]], range, issued })), OPT);
  const m = r.sheets[0].moves[0];
  assert.equal(m.to.date, '2026-09-08');
  assert.ok(r.warnings.some((w) => w.code === 'move_read_by_weekday' && /照星期/.test(w.message)));
  assert.ok(!r.warnings.some((w) => w.code === 'move_weekday_mismatch'));
  const check = checkMovesAgainstTimetable(r, V, SEM);
  assert.deepEqual(check.results.map((x) => x.status), ['ok', 'ok']);
});

test('日期和星期矛盾、兩種讀法都接不回：保留原日期並待確認，不亂猜', async () => {
  const r = await parseMovesDocx(docx(movesTable({ className: '高一甲', rows: [['數', [9, 7, 1, 1], [9, 10, 5, 2]], ['英', [9, 8, 2, 2], [9, 7, 1, 1]]], range, issued })), OPT);
  assert.equal(r.sheets[0].moves[0].to.date, '2026-09-10');
  assert.ok(r.warnings.some((w) => w.code === 'move_weekday_mismatch'));
  assert.ok(!r.warnings.some((w) => w.code === 'move_read_by_weekday'));
});

test('教師聯和班級通知單改到不同節：以接得回起點的班級通知單為準，教師聯只提醒、不另外套用', async () => {
  const teacher = await parseMovesDocx(docx(movesTable({ teacher: '王小明', rows: [['數', [9, 7, 1, 1], [9, 9, 3, 3], '', '高一甲']], range, issued })), { ...OPT, fileName: '數.docx' });
  const notice = await parseMovesDocx(docx(swap()), { ...OPT, fileName: '高一甲.docx' });
  const [a, b] = checkMoveFiles([teacher, notice], V, SEM);
  assert.equal(a.results.length, 1);
  const t = a.results[0];
  assert.equal(t.superseded, true);
  assert.equal(t.status, 'ok');
  assert.match(t.message, /教師聯寫.*班級通知單寫.*以班級通知單為準/);
  assert.deepEqual(b.results.map((x) => x.status), ['ok', 'ok']);
});

test('教師聯和班級通知單發單日不同：不算同一張，照常核對', async () => {
  const teacher = await parseMovesDocx(docx(movesTable({ teacher: '王小明', rows: [['數', [9, 7, 1, 1], [9, 9, 3, 3], '', '高一甲']], range, issued: [9, 5] })), OPT);
  const notice = await parseMovesDocx(docx(swap()), OPT);
  const [a] = checkMoveFiles([teacher, notice], V, SEM);
  assert.ok(!a.results[0].superseded);
});

const tempDoc = (note = '※左欄單週上課、右欄雙週上課。') => docx(
  p('一一五學年度第一學期領域課程表 自然探究')
  + tbl([['節次', '週一 9/7', '週二 9/8'], ['第1節 08:10', '數學 高一甲 王老師', '自然探究 高一乙 李老師'], ['第2節 09:10', '', '英語文 高一甲 陳老師'], ['第3節', '', '']])
  + (note ? p(note) : ''),
);

test('帶日期的週課表：辨識為臨時課表，不歸為非調課單', async () => {
  const r = await parseMovesDocx(tempDoc(), OPT);
  assert.equal(r.sheets.length, 0);
  assert.equal(r.temps.length, 1);
  assert.match(r.skipped[0].reason, /^臨時課表（2 班 3 節）/);
  assert.equal(r.skipped[0].temp, true);
  assert.deepEqual(r.temps[0].lessons.map((l) => `${l.className}|${l.date}#${l.period}|${l.subject}`), ['高一甲班|2026-09-07#1|數學', '高一乙班|2026-09-08#1|自然探究', '高一甲班|2026-09-08#2|英語文']);
  assert.ok(r.temps[0].parityNote);
});

test('臨時課表逐格對照：相同的不動，不同的列為待確認並說明', async () => {
  const r = await parseMovesDocx(tempDoc(null), OPT);
  assert.equal(r.temps[0].parityNote, null);
  const out = compareTempLessons(r.temps, V, SEM, (n) => n.replace(/班$/, ''));
  assert.deepEqual(out.map((x) => x.same), [true, false, true]);
  assert.match(out[1].message, /臨時課表該節改上「自然探究」，課表原本是「英語文」，原本的課沒寫去向/);
  assert.doesNotMatch(out[1].message, /單雙週/);
});

test('臨時課表有單雙週註記：待確認訊息提醒對照原檔', async () => {
  const r = await parseMovesDocx(tempDoc(), OPT);
  const out = compareTempLessons(r.temps, V, SEM, (n) => n.replace(/班$/, ''));
  assert.match(out[1].message, /單雙週註記/);
});

test('沒有日期的一般週課表、沒有學期資料：不當成臨時課表', () => {
  const cell = (t, i) => ({ gridStart: i, span: 1, vMerge: null, diagonal: null, paragraphs: [t], text: t });
  const grid = [['節次', '週一', '週二'], ['第1節', '數學 高一甲', '']].map((r) => r.map(cell));
  assert.equal(readTempTimetable(grid, { semester: SEM }), null);
  const dated = [['節次', '週一 9/7'], ['第1節', '數學 高一甲']].map((r) => r.map(cell));
  assert.equal(readTempTimetable(dated, {}), null);
  assert.equal(readTempTimetable(dated, { semester: SEM }).lessons.length, 1);
});
