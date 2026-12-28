// 第 21 項：學期切換（一學期一份檔）。全部虛構資料。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FolderStore, termFileName, termOfFile, sortTermKeys, listTermFiles, migrateLegacyFile, serialize, backupName, termOfBackup, DATA_FILE, BACKUP_DIR } from '../app/storage.js';
import { carryOver, carryPlan, termPrompt, suggestTerm, isReadOnly, dataTermKey, readOnlySafe, snoozeUntil } from '../app/terms.js';
import { emptyData, newClass } from '../app/model.js';
import { syncFixed } from '../app/fixed.js';

class FakeFile {
  constructor(dir, name) { this.kind = 'file'; this.dir = dir; this.name = name; }
  async getFile() { const t = this.dir.files.get(this.name); return { text: async () => t }; }
  async createWritable() {
    let buf = ''; const dir = this.dir, name = this.name;
    return { write: async (s) => { if (dir.failWrites) throw new Error('磁碟已滿'); buf += s; }, close: async () => { dir.files.set(name, buf); dir.writes++; } };
  }
}
class FakeDir {
  constructor(name = '0學分資料') { this.kind = 'directory'; this.name = name; this.files = new Map(); this.dirs = new Map(); this.perm = 'granted'; this.writes = 0; this.failWrites = false; }
  async getFileHandle(name, { create = false } = {}) {
    if (!this.files.has(name)) { if (!create) { const e = new Error('not found'); e.name = 'NotFoundError'; throw e; } this.files.set(name, ''); }
    return new FakeFile(this, name);
  }
  async getDirectoryHandle(name, { create = false } = {}) {
    if (!this.dirs.has(name)) { if (!create) { const e = new Error('not found'); e.name = 'NotFoundError'; throw e; } this.dirs.set(name, new FakeDir(name)); }
    return this.dirs.get(name);
  }
  async *entries() { for (const n of this.files.keys()) yield [n, { kind: 'file' }]; for (const [n, d] of this.dirs) yield [n, d]; }
  async removeEntry(name) { this.files.delete(name); }
  async queryPermission() { return this.perm; }
  async requestPermission() { return this.perm; }
}


function sampleData() {
  const d = emptyData();
  d.semester = { year: 115, term: 1, startDate: '2026-08-31', endDate: '2027-01-20', label: '115 學年度第一學期' };
  d.settings.schoolName = '虛構高中';
  d.settings.signers = '教務主任';
  d.settings.attendanceCodes = { X: '事假' };
  d.settings.noMoves = true;
  d.settings.downloadPrefs = { term: 'x' };
  d.settings.fixedItems = { removed: ['mock3'], custom: [{ id: 'u1', name: '校慶補假', deduct: 'day', group: 'custom', term: 2, keywords: ['校慶補假'] }] };
  d.fixed = { manual: { exam1: [{ date: '2026-10-14' }] } };
  const c = newClass('高一甲班');
  c.students = [{ id: 's1', seat: 1, studentNo: '0001', name: '測試甲' }];
  c.absences = [{ id: 'a1', date: '2026-09-01' }];
  c.subjectSettings = { 數學: { credits: 4 } };
  d.classes = [c];
  d.currentClassId = c.id;
  d.school.classes[c.classKey] = { className: '高一甲班', grade: 1, homeroomTeacher: '王老師', timetableVersions: [{ id: 'v1' }], moves: [{ id: 'm1' }] };
  d.school.calendar.dayMarks = [{ date: '2026-09-28', type: 'holiday' }];
  d.attendance.imports = [{ name: 'x.xls' }];
  d.pendingDone = [{ key: 'k' }];
  return d;
}

test('學期檔名：0學分資料-115-1.json，學期代號由新到舊', () => {
  assert.equal(termFileName('115-1'), '0學分資料-115-1.json');
  assert.equal(termOfFile('0學分資料-115-2.json'), '115-2');
  assert.equal(termOfFile('0學分資料.json'), null);
  assert.equal(termOfFile('0學分資料-20261205-160233.json'), null);
  assert.deepEqual(sortTermKeys(['114-2', '115-1', '99-1', '115-2']), ['115-2', '115-1', '114-2', '99-1']);
  assert.equal(termOfBackup(backupName(new Date(2026, 11, 5, 8), '115-1')), '115-1');
  assert.equal(termOfBackup(backupName(new Date(2026, 11, 5, 8))), null);
  assert.equal(termOfBackup('別的檔.json'), undefined);
});

test('舊版單一檔自動轉成學期檔：原檔留在備份資料夾，轉完舊檔不在了', async () => {
  const dir = new FakeDir();
  const text = serialize(sampleData());
  dir.files.set(DATA_FILE, text);
  assert.deepEqual(await listTermFiles(dir), { keys: [], legacy: true });
  const out = await migrateLegacyFile(dir, '115-1', { now: new Date(2026, 11, 28, 9, 0, 0) });
  assert.equal(out.file, '0學分資料-115-1.json');
  assert.equal(dir.files.get('0學分資料-115-1.json'), text);
  assert.ok(!dir.files.has(DATA_FILE));
  const b = dir.dirs.get(BACKUP_DIR);
  assert.deepEqual([...b.files.keys()], ['0學分資料-轉換前-20261228-090000.json']);
  assert.deepEqual(await listTermFiles(dir), { keys: ['115-1'], legacy: false });
});

test('轉換時學期檔已存在就不覆蓋；壞掉的舊檔不轉、原檔不動', async () => {
  const dir = new FakeDir();
  dir.files.set(DATA_FILE, serialize({ classes: [], n: 'old' }));
  dir.files.set('0學分資料-115-1.json', 'KEEP');
  const out = await migrateLegacyFile(dir, '115-1');
  assert.equal(out.existed, true);
  assert.equal(dir.files.get('0學分資料-115-1.json'), 'KEEP');
  const bad = new FakeDir();
  bad.files.set(DATA_FILE, '{壞掉');
  await assert.rejects(() => migrateLegacyFile(bad, '115-1'));
  assert.ok(bad.files.has(DATA_FILE));
});

test('學期檔各自備份，清理時不會刪到別學期的備份', async () => {
  const dir = new FakeDir();
  let t = new Date(2026, 11, 5, 8, 0, 0).getTime();
  const a = new FolderStore(dir, { file: termFileName('115-1'), now: () => new Date(t), keepBackups: 1, backupIntervalMs: 0 });
  const b = new FolderStore(dir, { file: termFileName('115-2'), now: () => new Date(t), keepBackups: 1, backupIntervalMs: 0 });
  for (let i = 0; i < 3; i++) { t += 1000; await a.save({ classes: [], i }); }
  t += 1000; await b.save({ classes: [] }); t += 1000; await b.save({ classes: [], x: 1 });
  assert.equal(a.term, '115-1');
  assert.ok((await a.listBackups()).every((n) => n.startsWith('0學分資料-115-1-')));
  assert.ok((await b.listBackups()).every((n) => n.startsWith('0學分資料-115-2-')));
  assert.ok((await a.listBackups()).length >= 1);
  assert.equal((await b.listBackups()).length, 1);
  assert.deepEqual(JSON.parse(dir.files.get('0學分資料-115-1.json')).data, { classes: [], i: 2 });
});

test('開新學期（同學年 115-1 → 115-2）：設定、校名、簽核人、代碼對照、固定行事增刪帶過去；名冊預設帶；其他清空', () => {
  const prev = sampleData();
  const next = carryOver(prev, { year: 115, term: 2 });
  assert.equal(next.settings.schoolName, '虛構高中');
  assert.equal(next.settings.signers, '教務主任');
  assert.deepEqual(next.settings.attendanceCodes, { X: '事假' });
  assert.deepEqual(next.settings.fixedItems.removed, ['mock3']);
  assert.equal(next.settings.fixedItems.custom[0].id, 'u1');
  assert.equal(next.settings.noMoves, false);
  assert.equal(next.settings.downloadPrefs, undefined);
  assert.deepEqual(next.fixed, { manual: {} });
  assert.equal(next.classes.length, 1);
  assert.deepEqual(next.classes[0].students, prev.classes[0].students);
  assert.deepEqual(next.classes[0].absences, []);
  assert.deepEqual(next.classes[0].subjectSettings, {});
  const sc = next.school.classes[prev.classes[0].classKey];
  assert.deepEqual(sc.timetableVersions, []);
  assert.deepEqual(sc.moves, []);
  assert.equal(sc.grade, 1);
  assert.deepEqual(next.school.calendar.dayMarks, []);
  assert.deepEqual(next.attendance.imports, []);
  assert.equal(next.pendingDone, undefined);
  assert.equal(dataTermKey(next), '115-2');
  // 上學期原封不動
  assert.equal(prev.classes[0].absences.length, 1);
  assert.equal(prev.settings.noMoves, true);
  // 開學日、休業式依規定推算
  syncFixed(next);
  assert.equal(next.semester.startDate, '2027-02-11');
  assert.equal(next.semester.endDate, '2027-06-30');
});

test('換新學年（115-2 → 116-1）名冊預設不帶，可以勾選帶過去', () => {
  const prev = carryOver(sampleData(), { year: 115, term: 2 });
  const next = carryOver(prev, { year: 116, term: 1 });
  assert.deepEqual(next.classes, []);
  assert.deepEqual(next.school.classes, {});
  const kept = carryOver(prev, { year: 116, term: 1 }, { roster: true });
  assert.equal(kept.classes.length, 1);
  assert.equal(carryPlan(prev, { year: 116, term: 1 }).roster, false);
  assert.equal(carryPlan(sampleData(), { year: 115, term: 2 }).roster, true);
  assert.equal(carryPlan(sampleData(), { year: 115, term: 2 }).file, '0學分資料-115-2.json');
});

test('提示時機：下學期開學日之後才提示；新學年上學期開學滿一個月；已有下學期檔或不是最新學期不提示；之後再說兩週', () => {
  // 115-2 依規定 2027-02-11 開學
  assert.equal(termPrompt('115-1', ['115-1'], '2027-01-21'), null);   // 休業式後不馬上提示
  assert.equal(termPrompt('115-1', ['115-1'], '2027-02-10'), null);
  assert.deepEqual(termPrompt('115-1', ['115-1'], '2027-02-11'), { next: '115-2', startDate: '2027-02-11', at: '2027-02-11' });
  assert.equal(termPrompt('115-1', ['115-1', '115-2'], '2027-03-01'), null);
  assert.equal(termPrompt('114-2', ['114-2', '115-1'], '2027-03-01'), null);
  // 116-1：開學日加一個月
  const p = termPrompt('115-2', ['115-2'], '2027-12-01');
  assert.equal(p.next, '116-1');
  assert.equal(termPrompt('115-2', ['115-2'], p.startDate), null);
  assert.ok(p.at > p.startDate);
  assert.equal(termPrompt('115-2', ['115-2'], p.at).next, '116-1');
  const snooze = { next: '115-2', until: snoozeUntil('2027-02-12') };
  assert.equal(snooze.until, '2027-02-26');
  assert.equal(termPrompt('115-1', ['115-1'], '2027-02-25', snooze), null);
  assert.equal(termPrompt('115-1', ['115-1'], '2027-02-26', snooze).next, '115-2');
});

test('精靈預選下一個學期；已過開學日才說「已過」', () => {
  assert.deepEqual(suggestTerm('115-1', '2027-02-20'), { to: { year: 115, term: 2 }, passed: true, startDate: '2027-02-11' });
  assert.equal(suggestTerm('115-1', '2026-12-28').passed, false);
  assert.deepEqual(suggestTerm('115-2', '2027-09-30').to, { year: 116, term: 1 });
});

test('舊學期唯讀：有更新的學期檔才唯讀；解除唯讀後可改；下載、篩選類動作唯讀時仍可按', () => {
  assert.equal(isReadOnly('115-1', ['115-1']), false);
  assert.equal(isReadOnly('115-1', ['115-1', '115-2']), true);
  assert.equal(isReadOnly('115-1', ['115-1', '115-2'], true), false);
  assert.equal(isReadOnly('115-2', ['115-1', '115-2']), false);
  for (const a of ['dl-go', 'slip-dl', 'report', 'class-switch', 'fx-filter', 'export-backup']) assert.ok(readOnlySafe(a), a);
  for (const a of ['fx-del', 'cal-save', 'move-confirm', 'student-del', 'set', 'tt-apply', 'import-file']) assert.ok(!readOnlySafe(a), a);
});
