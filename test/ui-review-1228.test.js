// 2026-12-28 介面審稿分支：#200 空白狀態、#201 空號。全部虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { rosterFromSheets } from '../src/import/roster.js';
import { emptyData, compute } from '../app/model.js';
import { addRoster, applyVacantSeats, rosterFileCandidates } from '../app/importbatch.js';
import { classesView, withVacant } from '../app/views/classes.js';
import { freshUi } from '../app/ui.js';

const sheet = (rows) => ({ name: '名冊', rows });
const roster = () => rosterFromSheets([sheet([
  ['班級', '座號', '學號', '姓名'],
  ['高一甲班', '1', '9150101', '王小明'],
  ['高一甲班', '2', '', ''],
  ['高一甲班', '3', '9150103', '李小華'],
  ['高一甲班', '4', '', ''],
])]);

test('#200 空白狀態：建議做法是匯入名冊，手動新增班級收成小連結', () => {
  const page = String(classesView({ data: emptyData(), ui: freshUi() }));
  const rec = page.slice(page.indexOf('choice rec'), page.indexOf('</section>', page.indexOf('choice rec')));
  assert.match(rec, /匯入學生名冊/);
  assert.match(rec, /data-kind="roster"/);
  assert.doesNotMatch(rec, /data-action="class-add"/);
  assert.match(page, /<details[^>]*>[\s\S]*手動新增班級[\s\S]*data-action="class-add"/);
});

test('#201 名冊空號：讀成空號座號，套用後記在班上、不算人數', () => {
  const r = roster();
  assert.deepEqual(r.classes[0].vacant, [2, 4]);
  const d = emptyData();
  const { groups } = rosterFileCandidates(d, r);
  addRoster(d, groups, groups.map((g) => g.key));
  applyVacantSeats(d, r);
  const cls = d.classes[0];
  assert.equal(cls.students.length, 2);
  assert.deepEqual(cls.vacantSeats, [2, 4]);
  assert.deepEqual(withVacant(cls).map((s) => (s.vacant ? `空${s.seat}` : s.seat)), [1, '空2', 3, '空4']);
  const page = String(classesView({ data: d, ui: freshUi() }));
  assert.match(page, /空號 2 個/);
  assert.match(page, /row-vacant[\s\S]*2 號：名冊上沒有這位學生/);
});

test('#201 以新名冊為準：座號有了學生、或新名冊沒有的空號都拿掉；取消勾選的班不動', () => {
  const d = emptyData();
  const r = roster();
  const { groups } = rosterFileCandidates(d, r);
  addRoster(d, groups, groups.map((g) => g.key));
  applyVacantSeats(d, r);
  const r2 = rosterFromSheets([sheet([
    ['班級', '座號', '學號', '姓名'],
    ['高一甲班', '1', '9150101', '王小明'],
    ['高一甲班', '2', '9150102', '陳小美'],
    ['高一甲班', '3', '9150103', '李小華'],
  ])]);
  applyVacantSeats(d, r2, ['高一甲']);       // 取消勾選：不動
  assert.deepEqual(d.classes[0].vacantSeats, [2, 4]);
  const g2 = rosterFileCandidates(d, r2).groups;
  addRoster(d, g2, g2.map((g) => g.key));
  applyVacantSeats(d, r2);
  assert.equal(d.classes[0].vacantSeats, undefined);
});

import { normalizeData } from '../app/model.js';
import { syncFixed, fixedRows, setFixedDates, NOTE_MAX } from '../app/fixed.js';
import { datesText, fixedDateDialog } from '../app/views/fixedtable.js';

function fixedSchool() {
  const d = emptyData();
  d.semester = { startDate: '2026-08-31', endDate: '2027-01-20', label: '虛構學期' };
  d.school.calendar = { dayMarks: [], periodMarks: [], pending: [], ruled: [] };
  return normalizeData(d);
}

test('#203 停課日每筆可帶說明：存下來、出現在日期欄與不上課標記，扣節不變', () => {
  const d = fixedSchool();
  setFixedDates(d, 'typhoon', [
    { date: '2026-09-15', note: '  虛構颱風甲  ' },
    { date: '2026-10-06', endDate: '2026-10-07', note: '' },
    { date: '2026-11-03', note: 'x'.repeat(60) },
  ]);
  const saved = d.fixed.manual.typhoon;
  assert.equal(saved[0].note, '虛構颱風甲');
  assert.equal('note' in saved[1], false);
  assert.equal(saved[2].note.length, NOTE_MAX);
  syncFixed(d);
  const marks = d.school.fixedMarks.dayMarks.filter((m) => m.fixed === 'typhoon');
  assert.deepEqual(marks.map((m) => m.date), ['2026-09-15', '2026-10-06', '2026-10-07', '2026-11-03']);
  assert.match(marks[0].label, /：虛構颱風甲$/);
  assert.doesNotMatch(marks[1].label, /：/);
  const row = fixedRows(d).find((r) => r.item.id === 'typhoon');
  assert.match(String(datesText(row)), /9\/15.*：虛構颱風甲/);
  const dlg = String(fixedDateDialog({ data: d, ui: { ...freshUi(), fxDate: { id: 'typhoon', entries: saved } } }));
  assert.match(dlg, /說明（選填）/);
  assert.match(dlg, /value="虛構颱風甲"/);
});
