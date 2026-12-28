// 全部刪除：匯入資料清掉、手動資料預設保留、刪除記憶一併清掉。虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { wipe, wipeCounts } from '../app/wipe.js';
import { demoData } from './helpers/demo-fixture.js';
import { wipeDialog, wipeZone, wipeCards } from '../app/views/wipe.js';

const data = () => ({
  settings: { movesConfirmed: { sig: 'x' } },
  attendance: { imports: [{ id: 'f' }] },
  pendingDone: [{ id: '1', action: 'del', kind: 'move' }, { id: '2', action: 'ack', key: 'movenote|a' }, { id: '3', action: 'del', kind: 'absence' }],
  school: {
    calendar: { dayMarks: [{ source: 'ics:a', date: '2026-09-07' }, { date: '2026-09-08', manual: true }], periodMarks: [], pending: [{ source: 'ics:a' }], removed: ['k'] },
    classes: { 虛構班: { moves: [{ id: 'i', sheetId: 's1' }, { id: 'h', sheetId: '人工', source: '人工登記' }], timetableVersions: [{ id: 'v' }] } },
    sources: [{ kind: 'calendar' }, { kind: 'moves' }, { kind: 'timetable' }],
    deletedMoves: [{ key: 'z' }],
  },
  classes: [{ id: 'c', calendarExcluded: ['ics:a'], absences: [{ id: 'a' }], rollEdits: [{}], dayMarks: [{ date: '2026-09-09' }], periodMarks: [] }],
});

test('行事曆：匯入的清掉，手動的預設保留、勾選才刪；刪除記憶清空', () => {
  const d = data();
  assert.deepEqual(wipeCounts(d, 'calendar'), { imported: 2, manual: 2, unit: '筆' });
  wipe(d, 'calendar');
  assert.equal(d.school.calendar.dayMarks.length, 1);
  assert.deepEqual([d.school.calendar.pending, d.school.calendar.removed, d.classes[0].calendarExcluded], [[], [], []]);
  assert.equal(d.classes[0].dayMarks.length, 1);
  assert.deepEqual(d.school.sources.map((s) => s.kind), ['moves', 'timetable']);
  wipe(d, 'calendar', { includeManual: true });
  assert.deepEqual([d.school.calendar.dayMarks, d.classes[0].dayMarks], [[], []]);
});

test('調課單與課表', () => {
  const d = data();
  wipe(d, 'moves');
  assert.deepEqual(d.school.classes.虛構班.moves.map((m) => m.id), ['h']);
  assert.deepEqual(d.school.deletedMoves, []);
  assert.deepEqual(d.pendingDone.map((x) => x.id), ['3']);
  wipe(d, 'timetable');
  assert.deepEqual(d.school.classes.虛構班.timetableVersions, []);
});

test('缺曠記錄：登記的請假與補登預設保留', () => {
  const d = data();
  wipe(d, 'attendance');
  assert.deepEqual([d.attendance.imports.length, d.classes[0].absences.length, d.classes[0].rollEdits.length], [0, 1, 1]);
  wipe(d, 'attendance', { includeManual: true });
  assert.deepEqual([d.classes[0].absences.length, d.classes[0].rollEdits.length], [0, 0]);
});

test('整批刪除集中在設定的資料與備份；各步驟頁留一行看得到的入口；按下去先出現確認視窗（v1.19 第 15 項）', () => {
  const app = { data: demoData(), rev: 1, ui: {} };
  for (const route of ['calendar', 'moves', 'timetable']) {
    const z = String(wipeZone(app, route));
    assert.match(z, /href="#\/settings\?tab=data#bulk"/);
    assert.doesNotMatch(z, /<details/);
  }
  assert.match(String(wipeCards(app)), /id="bulk"[\s\S]*data-action="wipe-open" data-kind="calendar"[\s\S]*data-kind="moves"[\s\S]*data-kind="timetable"/);
  assert.equal(String(wipeZone(app, 'overview')), '');
  app.ui.wipe = { kind: 'calendar', manual: false };
  assert.match(String(wipeDialog(app)), /全校所有班級[\s\S]*下載備份[\s\S]*data-action="wipe-confirm"/);
});
