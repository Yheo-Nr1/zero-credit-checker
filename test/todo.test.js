// 待處理專區：同一個問題只列一次、按確認後所有學生的提醒一起消失。用範例資料（虛構）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from './helpers/demo-fixture.js';
import { compute } from '../app/model.js';
import { dismissMoveNotice } from '../app/pending.js';
import { openItems } from '../app/views/overview.js';
import { todoView } from '../app/views/todo.js';
import { issuesFor } from '../app/issues.js';

test('同一個原因的暫停判定合併成一項，列出受影響的學生；頁面和清單是同一份', () => {
  const data = demoData();
  const cls = data.classes[0];
  const app = { data, rev: 1, ui: { variant: 'noExclusion' }, pendingList: [] };
  const who = (id, name) => ({ student: { id, seat: 1, name }, anomalies: [], subjects: [{ subject: '國文', hold: [{ kind: 'error', code: 'x', message: '虛構原因' }] }] });
  const result = { students: [who('a', '甲生'), who('b', '乙生')], anomalies: [], moveLog: [], subjects: [], readiness: [], crosscheck: { mismatches: [] } };
  const issues = issuesFor(app, cls, result);
  assert.equal(issues.open.length, 1);
  assert.deepEqual([issues.open[0].students.size, issues.open[0].detail], [2, '1 號 甲生・國文、1 號 乙生・國文']);
  assert.match(String(todoView(app, cls, result)), /2 位學生、1 科暫停判定/);
});

test('範例資料的待處理頁可產生；按過確認的調課提示不再列在待人工確認', () => {
  const data = demoData();
  const cls = data.classes[1];
  const app = { data, rev: 1, ui: { variant: 'noExclusion', showAnomalies: true }, pendingList: [] };
  const first = compute(data, cls, 7001);
  assert.match(String(todoView(app, cls, first)), /待處理事項/);
  const moveLines = openItems(app, cls, first, first.students).filter((a) => String(a.code).startsWith('move_')).length;
  assert.ok(first.moveNotices.length > 0);
  for (const n of first.moveNotices) dismissMoveNotice(data, n);
  const after = compute(data, cls, 7002);
  const left = openItems(app, cls, after, after.students).filter((a) => String(a.code).startsWith('move_') && a.severity === 'error');
  assert.ok(left.length < moveLines || moveLines === 0);
  assert.equal(after.moveNotices.length, 0);
});

test('預警單模型的學分取自全班科目表，不是空白', async () => {
  const { buildWarningSlip } = await import('../src/report/warning.js');
  const result = compute(demoData(), demoData().classes[0], 7003);
  const m = buildWarningSlip(result, { studentId: result.students[0].student.id });
  assert.ok(m.subjects.length > 0);
  assert.ok(m.subjects.every((s) => Number.isInteger(s.credits)));
  assert.ok(m.detail.every((d) => Number.isInteger(d.credits)));
});
