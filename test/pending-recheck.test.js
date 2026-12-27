// 規則 30：存下的「待確認」不是定論，載入時依目前規則重新核對。全部虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyData } from '../app/model.js';
import { recheckPendingMoves, loadData } from '../app/school.js';

const SEM = { startDate: '2026-08-31', endDate: '2026-10-30' };
// 週一到週五第1節：國文、數學、英文、物理、化學
const cells = Object.fromEntries(['國文', '數學', '英文', '物理', '化學'].map((s, i) => [i + 1, { 1: { subject: s } }]));
const V = { id: 'v', startDate: SEM.startDate, endDate: SEM.endDate, cells };
const [MON, TUE, THU] = ['2026-09-07', '2026-09-08', '2026-09-10'];
const at = (date) => ({ date, period: '1' });
const row = (no, issuedDate, i, subject, from, to, extra = {}) => ({ id: `甲#${no}-${i}`, sheetId: `甲#${no}`, subject, from: at(from), to: at(to), issuedDate, source: 'a.docx', ...extra });

function sample(later) {
  const d = emptyData();
  d.semester = { ...d.semester, ...SEM };
  d.classes = [{ id: 'c1', name: '甲班', classKey: '甲', scope: 'class', students: [], absences: [], timetableVersions: [], moves: [] }];
  // 第 1 張（9/1 發）把國文從週一調到週二；第 2 張（9/2 發）再把週二的國文調走
  d.school.classes = { 甲: { className: '甲班', timetableVersions: [V], moves: [row(1, '2026-09-01', 1, '國', MON, TUE), row(1, '2026-09-01', 2, '數', TUE, MON), ...later] } };
  return d;
}

test('舊版存成待確認、照目前規則其實相符：載入時解除待確認', () => {
  const d = sample([row(2, '2026-09-02', 1, '國', TUE, THU, { pending: true, pendingReason: '單據「國」與課表「數學」不符' }), row(2, '2026-09-02', 2, '物', THU, TUE, { pending: true, pendingReason: '整張待確認' })]);
  assert.equal(recheckPendingMoves(d), 2);
  const later = d.school.classes.甲.moves.filter((m) => m.sheetId === '甲#2');
  assert.deepEqual(later.map((m) => m.pending ?? false), [false, false]);
  assert.ok(later.every((m) => !('pendingReason' in m)));
});

test('照目前規則仍不符：維持待確認，原因換成目前的說法', () => {
  const d = sample([row(2, '2026-09-02', 1, '英', TUE, THU, { pending: true, pendingReason: '舊的原因' }), row(2, '2026-09-02', 2, '物', THU, TUE, { pending: true, pendingReason: '舊的原因' })]);
  assert.equal(recheckPendingMoves(d), 0);
  const later = d.school.classes.甲.moves.filter((m) => m.sheetId === '甲#2');
  assert.ok(later.every((m) => m.pending));
  assert.notEqual(later[0].pendingReason, '舊的原因');
});

test('使用者確認或取消過的列不動；沒有設學期就不重算', () => {
  const kept = [row(2, '2026-09-02', 1, '國', TUE, THU, { cancelled: true }), row(2, '2026-09-02', 2, '物', THU, TUE, { cancelled: true })];
  const d = sample(kept);
  assert.equal(recheckPendingMoves(d), 0);
  assert.ok(d.school.classes.甲.moves.filter((m) => m.sheetId === '甲#2').every((m) => m.cancelled && !m.pending));
  const e = sample([row(2, '2026-09-02', 1, '國', TUE, THU, { pending: true }), row(2, '2026-09-02', 2, '物', THU, TUE, { pending: true })]);
  e.semester = { ...e.semester, startDate: '', endDate: '' };
  assert.equal(recheckPendingMoves(e), 0);
});

test('loadData：讀檔時就重算（升級後不必刪除重匯）', () => {
  const d = sample([row(2, '2026-09-02', 1, '國', TUE, THU, { pending: true }), row(2, '2026-09-02', 2, '物', THU, TUE, { pending: true })]);
  const out = loadData(JSON.parse(JSON.stringify(d)));
  assert.ok(out.school.classes.甲.moves.every((m) => !m.pending));
});
