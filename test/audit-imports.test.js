// 獨立審核 #235～#239、#241、#242：匯入邊界情況。全部虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { rosterFromSheets } from '../src/import/roster.js';
import { parseTimetableDocx, assembleVersions } from '../src/import/timetable.js';
import { parseIcs } from '../src/import/ics.js';
import { expandArchives } from '../src/import/archive.js';
import { parseMovesDocx, checkMovesAgainstTimetable, toEngineMoves } from '../src/import/moves.js';
import { docx, p, tbl, movesTable, makeZip } from './helpers/docx-builder.js';
import { planTimetableImport, applyTimetableImport } from '../app/school.js';
import { emptyData, newClass, normalizeData } from '../app/model.js';
import { computeClass } from '../src/engine.js';
import { applyHolds } from '../src/gate.js';

const SEM = { startDate: '2026-09-07', endDate: '2026-09-25' };

// ---------------------------------------------------------------- #235 名冊

const H = ['班級', '座號', '學號', '姓名'];
const roster = (rows) => rosterFromSheets([{ name: '名單', rows: [H, ...rows] }]);
const namesOf = (r, key) => r.classes.find((c) => c.classKey === key)?.students.map((s) => s.name) ?? [];

test('#235 認不出的班名底下的空白列不歸到前一班，列入待確認，直到下一個有效班名', () => {
  const r = roster([['高一甲', 1, '900001', '測試甲'], ['999', 1, '900002', '測試乙'], ['', 2, '900003', '測試丙'], ['高一乙', 1, '900004', '測試丁'], ['', 2, '900005', '測試戊']]);
  assert.deepEqual(namesOf(r, '高一甲'), ['測試甲']);
  assert.deepEqual(namesOf(r, '高一乙'), ['測試丁', '測試戊']);
  assert.equal(r.problems.filter((x) => /999/.test(x.reason)).length, 2);
});

test('#235 有效班名底下的空白列照舊延續；中間重複的標題列不影響', () => {
  const r = roster([['高一甲', 1, '900001', '測試甲'], H, ['', 2, '900002', '測試乙']]);
  assert.deepEqual(namesOf(r, '高一甲'), ['測試甲', '測試乙']);
  assert.equal(r.problems.length, 0);
});

test('#235 工作表名稱是班名時，認不出的班名底下也不退回工作表的班', () => {
  const r = rosterFromSheets([{ name: '高一甲', rows: [H, ['', 1, '900001', '測試甲'], ['???', 2, '900002', '測試乙'], ['', 3, '900003', '測試丙']] }]);
  assert.deepEqual(namesOf(r, '高一甲'), ['測試甲']);
  assert.equal(r.problems.length, 2);
});

// ---------------------------------------------------------------- #236 課表

const ttDoc = (days, row) => docx(p('115學年度 第1學期 課程表 高一甲班') + tbl([['', ...days], ['第1節', ...row]]));

test('#236 課表缺星期欄：這張表不匯入，並寫明缺哪幾天', async () => {
  const r = await parseTimetableDocx(ttDoc(['星期一', '星期二', '星期三'], ['數學', '國文', '英文']), { semester: SEM });
  assert.equal(r.classes.length, 0);
  assert.match(r.skipped[0].reason, /星期四、星期五/);
});

test('#236 五天的欄位都在、某一天整欄空白：照常匯入', async () => {
  const r = await parseTimetableDocx(ttDoc(['星期一', '星期二', '星期三', '星期四', '星期五'], ['數學', '國文', '英文', '', '']), { semester: SEM });
  assert.equal(r.classes.length, 1);
});

const V = { id: 'v', startDate: SEM.startDate, endDate: '2026-09-11', endsAtSemesterEnd: false, cells: { 1: { 1: { subject: '數學' } } } };
const FULL = { ...V, id: 'v2', endDate: SEM.endDate, endsAtSemesterEnd: true };

test('#236 內容、起日相同而迄日不同：結果與順序無關，並提出警告', () => {
  const out = [[V, FULL], [FULL, V]].map((list) => assembleVersions(list, SEM));
  for (const r of out) {
    assert.deepEqual(r.versions.map((v) => [v.startDate, v.endDate]), [[SEM.startDate, SEM.endDate]]);
    assert.ok(r.warnings.some((w) => w.code === 'version_end_differs'));
  }
  assert.equal(assembleVersions([FULL, { ...FULL, id: 'v3' }], SEM).warnings.length, 0);
});

test('#236 網站匯入：內容相同但備註的迄日不同，要問取代或保留，不當成已匯入過', () => {
  const tt = (fileName, version) => ({ fileName, academicYear: 115, term: 1, classes: [{ className: '高一甲班', classKey: '高一甲', grade: 1, version: { label: '課表', startsFromRemark: true, ...version } }] });
  const d = emptyData();
  d.semester = { ...d.semester, ...SEM };
  applyTimetableImport(d, tt('甲.docx', V), ['高一甲'], { semester: SEM });
  const [plan] = planTimetableImport(d, tt('乙.docx', FULL), SEM);
  assert.equal(plan.status, 'conflict');
  applyTimetableImport(d, tt('乙.docx', FULL), ['高一甲'], { semester: SEM, replaceSameDate: true });
  assert.deepEqual(d.school.classes['高一甲'].timetableVersions.map((v) => v.endDate), [SEM.endDate]);
  assert.equal(planTimetableImport(d, tt('乙.docx', FULL), SEM)[0].status, 'same');
});

// ---------------------------------------------------------------- #237 行事曆

const ics = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const daysOf = (text) => { const r = parseIcs(text, { referenceDate: '2026-09-01' }); return { days: r.events.map((e) => e.startDate), codes: r.warnings.map((w) => w.code) }; };
const MASTER = ['UID:x', 'DTSTART;VALUE=DATE:20260901', 'RRULE:FREQ=DAILY;COUNT=3', 'SUMMARY:停課'];

test('#237 取消單次重複事件：有沒有寫 DTSTART 都要排除那一天，且不當成缺開始時間', () => {
  const cancel = ['UID:x', 'RECURRENCE-ID;VALUE=DATE:20260902', 'STATUS:CANCELLED'];
  for (const list of [[MASTER, cancel], [cancel, MASTER], [MASTER, [...cancel, 'DTSTART;VALUE=DATE:20260902']]]) {
    assert.deepEqual(daysOf(ics(...list)), { days: ['2026-09-01', '2026-09-03'], codes: [] });
  }
});

test('#237 取消的時間寫 UTC、跨日時對到本地日期', () => {
  const r = daysOf(ics(['UID:y', 'DTSTART;TZID=Asia/Taipei:20260901T070000', 'DTEND;TZID=Asia/Taipei:20260901T080000', 'RRULE:FREQ=DAILY;COUNT=3', 'SUMMARY:停課'], ['UID:y', 'RECURRENCE-ID:20260901T230000Z', 'STATUS:CANCELLED']));
  assert.deepEqual(r.days, ['2026-09-01', '2026-09-03']);
});

test('#237 真的沒有開始時間的一般事件仍要警告', () => {
  assert.deepEqual(daysOf(ics(['UID:z', 'SUMMARY:停課'])).codes, ['ics_no_start']);
});

test('#237 每天重複＋每月倒數第一天要算得出來', () => {
  assert.deepEqual(daysOf(ics(['UID:m', 'DTSTART;VALUE=DATE:20260930', 'RRULE:FREQ=DAILY;BYMONTHDAY=-1;COUNT=3', 'SUMMARY:停課'])).days, ['2026-09-30', '2026-10-31', '2026-11-30']);
});

test('#237 讀不了的重複寫法（RDATE、這次以後全部修改）要警告，不默默略過', () => {
  assert.ok(daysOf(ics([...MASTER, 'RDATE;VALUE=DATE:20260910'])).codes.includes('ics_rdate_unsupported'));
  assert.ok(daysOf(ics(MASTER, ['UID:x', 'RECURRENCE-ID;RANGE=THISANDFUTURE;VALUE=DATE:20260902', 'DTSTART;VALUE=DATE:20260902', 'SUMMARY:停課'])).codes.includes('ics_range_unsupported'));
});

// ---------------------------------------------------------------- #239 壓縮檔去重

test('#239 一般檔和壓縮檔裡同內容：不論選檔順序都只留一般檔那份', async () => {
  const plain = () => ({ file: new File(['synthetic'], 'test.docx') });
  const zip = (name, files) => ({ file: new File([makeZip(files)], name) });
  const run = async (list) => { const x = await expandArchives(list); return [x.list.map((v) => v.path).sort(), x.duplicates.map((v) => `${v.path}=${v.sameAs}`).sort()]; };
  const want = [['test.docx'], ['a.zip/test.docx=test.docx', 'b.zip/other.docx=test.docx']];
  const a = zip('a.zip', { 'test.docx': 'synthetic' });
  const b = zip('b.zip', { 'other.docx': 'synthetic' });
  assert.deepEqual(await run([plain(), a, b]), want);
  assert.deepEqual(await run([a, plain(), b]), want);
  assert.deepEqual(await run([b, a, plain()]), want);
  // 同大小、不同內容不能併掉
  assert.equal((await run([zip('c.zip', { 'test.docx': 'different' }), plain()]))[0].length, 2);
});

// ---------------------------------------------------------------- #241 調課單班級

test('#241 班級欄有寫字卻認不出：整張待確認，確認後才套用', async () => {
  const sem = SEM;
  const doc = (cls) => docx(movesTable({ className: '高一甲', rows: [['數學', [9, 7, 1, 1], [9, 8, 2, 1], '', cls], ['國文', [9, 8, 2, 1], [9, 7, 1, 1], '', '高一甲']], range: [115, 9, 7, 9, 8], issued: [9, 3] }));
  const versions = { 高一甲: [{ id: 't', ...sem, cells: { 1: { 1: { subject: '數學' } }, 2: { 1: { subject: '國文' } } } }] };
  const run = async (cls, confirmedIds = []) => {
    const pv = await parseMovesDocx(doc(cls), { semester: sem, classNames: ['高一甲', '高一乙'] });
    const check = checkMovesAgainstTimetable(pv, versions, sem);
    return { check, n: toEngineMoves(pv, check, { classKey: '高一甲', confirmedIds }).filter((m) => !m.pending).length, ids: pv.sheets[0].moves.map((m) => m.id) };
  };
  const bad = await run('班名不明');
  assert.equal(bad.n, 0);
  assert.ok(bad.check.results.every((r) => !r.accepted));
  assert.ok(bad.check.results.some((r) => r.message.includes('班名不明')));
  assert.equal((await run('班名不明', bad.ids)).n, 2);
  assert.equal((await run('高一甲')).n, 2, '班級讀得出來的照舊自動套用');
  assert.equal((await run('')).n, 2, '空白（合併格延續）照舊');
});

// ---------------------------------------------------------------- #242 備份識別碼

const backup = (students, more = {}) => { const d = emptyData(); d.classes = [{ ...newClass('高一甲'), id: 'c1', students, ...more }]; return d; };

test('#242 同一班兩位學生內部識別碼相同或沒有識別碼：不開啟，指出是誰', () => {
  assert.throws(() => normalizeData(backup([{ id: 'x', seat: 1, name: '測試甲' }, { id: 'x', seat: 2, name: '測試乙' }])), /測試甲.*測試乙/);
  assert.throws(() => normalizeData(backup([{ seat: 1, name: '測試甲' }])), /測試甲/);
});

test('#242 不同班的學生共用識別碼、班級識別碼重複：同樣不開啟', () => {
  const d = backup([{ id: 'x', seat: 1, name: '測試甲' }]);
  d.classes.push({ ...newClass('高一乙'), id: 'c2', students: [{ id: 'x', seat: 1, name: '測試乙' }] });
  assert.throws(() => normalizeData(d), /識別碼/);
  const e = backup([]);
  e.classes.push({ ...newClass('高一乙'), id: 'c1' });
  assert.throws(() => normalizeData(e), /識別碼/);
});

test('#242 正常資料、已轉走學生留下的請假紀錄：照常開啟', () => {
  assert.equal(normalizeData(backup([{ id: 'x', seat: 1, name: '測試甲' }], { absences: [{ id: 'a', studentId: '已刪除', date: '2026-09-07', period: 1, type: 'absent' }] })).classes[0].students.length, 1);
});

test('#242 引擎防線：識別碼重複的學生全部科目暫停，其他人不受影響', () => {
  const r = computeClass({
    semester: SEM, ceremonies: { opening: false, closing: false }, timetableVersions: [{ id: 'v', ...SEM, cells: { 1: { 1: { subject: '數學' } } } }],
    students: [{ id: 'x', name: '測試甲' }, { id: 'x', name: '測試乙' }, { id: 'y', name: '測試丙' }], absences: [{ id: 'a', studentId: 'x', date: '2026-09-07', period: 1, type: 'absent' }],
  });
  applyHolds(r);
  assert.deepEqual(r.students.map((s) => s.subjects.every((x) => x.hold.length > 0)), [true, true, false]);
});

// ---------------------------------------------------------------- 新發現：不同版次的課表檔名相同

test('同檔名的兩版課表：先匯入的沒寫日期、後匯入的只有部分班寫日期，沒寫的班也排在發布日，不當成「改過的同一個檔」', () => {
  const cells = (s) => ({ 1: { 1: { subject: s } } });
  const cls = (name, s, date) => ({ className: `${name}班`, classKey: name, grade: 1, version: { label: '課表', cells: cells(s), startsFromRemark: !!date, startDate: date ?? SEM.startDate, endDate: SEM.endDate, endsAtSemesterEnd: true } });
  const tt = (...classes) => ({ fileName: '課表.docx', academicYear: 115, term: 1, classes });
  const second = tt(cls('高一甲', '英文', '2026-09-14'), cls('高一乙', '英文'));
  const d = emptyData();
  d.semester = { ...d.semester, ...SEM };
  applyTimetableImport(d, tt(cls('高一甲', '數學'), cls('高一乙', '數學')), [], { semester: SEM });
  assert.deepEqual(planTimetableImport(d, second, SEM).map((p) => [p.status, p.at]), [['new', '2026-09-14'], ['new', '2026-09-14']]);
  applyTimetableImport(d, second, [], { semester: SEM });
  assert.deepEqual(d.school.classes['高一乙'].timetableVersions.map((v) => [v.startDate, v.endDate]), [['2026-09-07', '2026-09-13'], ['2026-09-14', '2026-09-25']]);
  // 真的是同一個檔再匯入：照舊認得出來
  assert.deepEqual(planTimetableImport(d, second, SEM).map((p) => p.status), ['same', 'same']);
  // 舊版網站匯入的（沒記發布日）在網站上改過格子：照舊問取代或保留
  const old = emptyData();
  old.semester = { ...old.semester, ...SEM };
  applyTimetableImport(old, second, [], { semester: SEM });
  for (const c of Object.values(old.school.classes)) for (const v of c.timetableVersions) delete v.published;
  old.school.classes['高一乙'].timetableVersions[0].cells = cells('國文');
  assert.equal(planTimetableImport(old, second, SEM)[1].status, 'conflict');
});
