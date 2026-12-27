// 課表一次匯入多份：依生效日由早到晚套用，和分開匯入結果相同。全部用虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from './helpers/demo-fixture.js';
import { applyTimetableFiles, orderTimetableFiles, planTimetableFiles } from '../app/school.js';
import { folderQueue } from '../app/folderimport.js';

const sem = { startDate: '2026-09-01', endDate: '2027-01-20' };
const tt = (subject, fileName) => ({
  fileName,
  skipped: [],
  classes: [{ classKey: '999', className: '虛構班', grade: 3, warnings: [], version: { startDate: null, cells: { 1: { 1: { subject, teacher: '甲師' } } } } }],
});

test('順序依生效日；預覽不改資料；套用後每份各一版', () => {
  const data = demoData();
  const files = [{ tt: tt('化學', 'b.docx'), from: '2026-10-05' }, { tt: tt('物理', 'a.docx'), from: '2026-09-01' }];
  assert.deepEqual(orderTimetableFiles(files, sem).map((f) => f.tt.fileName), ['a.docx', 'b.docx']);
  const before = JSON.stringify(data);
  const plans = planTimetableFiles(data, files, [], { semester: sem });
  assert.equal(JSON.stringify(data), before);
  assert.deepEqual([plans[1][0].status, plans[0][0].status], ['first', 'new']);
  const out = applyTimetableFiles(data, files, [], { semester: sem });
  assert.equal(out.versions, 2);
  assert.deepEqual(data.school.classes['999'].timetableVersions.map((v) => [v.startDate, v.cells[1][1].subject]), [['2026-09-01', '物理'], ['2026-10-05', '化學']]);
});

test('資料夾匯入：多份課表併成一步', () => {
  const items = ['tt', 'tt', 'ics'].map((kind, i) => ({ kind, file: { name: String(i) } }));
  const chain = folderQueue(items);
  assert.deepEqual([chain.kind, chain.files.length, chain.next.kind], ['tt', 2, 'ics']);
});
