// 待處理的唯一清單：依根因合併（通案規則 8、9）。全部用虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from './helpers/demo-fixture.js';
import { compute, activityKey } from '../app/model.js';
import { issuesFor, issueState } from '../app/issues.js';
import { computeClass } from '../src/index.js';
import { crossCheck } from '../src/crosscheck.js';
import { flowStatus } from '../app/flow.js';

const appOf = (data) => ({ data, rev: 1, ui: { variant: 'noExclusion' }, pendingList: [] });
const stub = (over = {}) => ({ students: [], anomalies: [], moveLog: [], subjects: [], readiness: [], crosscheck: { mismatches: [] }, ...over });
const student = (id, name, over = {}) => ({ student: { id, seat: 1, name }, anomalies: [], subjects: [], ...over });

test('同一張調課單造成的幾個問題併成一項，標題寫根因', () => {
  const data = demoData();
  const cls = data.classes[0];
  const classKey = cls.classKey;
  const slot = (date, period) => ({ date, period });
  data.school.classes[classKey].moves = [1, 2].map((n) => ({
    id: `m${n}`, sheetId: 'S1', source: '虛構調課單.docx', from: slot('2026-11-02', n), to: slot('2026-11-03', n), pending: true, pendingReason: `整張待確認：第 ${n} 列`,
  }));
  const issues = issuesFor(appOf(data), cls, stub());
  const slips = issues.open.filter((x) => x.group === 'slip');
  assert.equal(slips.length, 1);
  assert.match(slips[0].title, /整張待確認（2 筆還沒套用）/);
  assert.equal(slips[0].lines.length, 2);
  assert.deepEqual(slips[0].actions.map((a) => a.label), ['整張確認套用', '整張不套用']);
  assert.equal(flowStatus(data, null, issues).steps.find((s) => s.key === 'moves').summary, '1 件待處理');
});

test('同一個活動上的曠課登記併成一項；決定後記住並收掉', () => {
  const data = demoData();
  const cls = data.classes[0];
  data.school.calendar.periodMarks = [{ id: 'p1', date: '2026-11-04', periods: ['1', '2'], type: 'activity', label: '虛構講座' }];
  const anomalies = [1, 2].map((p) => ({ code: 'absence_on_activity', severity: 'warning', date: '2026-11-04', period: String(p), message: `虛構 ${p}`, studentId: 'x' }));
  const result = stub({ students: [student('x', '甲生', { anomalies })] });
  const item = issuesFor(appOf(data), cls, result).open.find((x) => x.id.includes('activity|'));
  assert.match(item.title, /「虛構講座」上有曠課登記（2 筆）/);
  assert.deepEqual(item.actions.map((a) => a.label), ['全部改為不計', '全部照登記']);
  cls.activityDecisions = { [activityKey('2026-11-04', '虛構講座')]: 'count' };
  const after = issuesFor(appOf(data), cls, result);
  assert.equal(after.open.some((x) => x.id.includes('activity|')), false);
  assert.equal(issueState(after.done.find((x) => x.id.includes('activity|'))), '已處理');
});

test('活動上的曠課設為不計：兩套算法的分子與曠課累計都不算', () => {
  const week = { startDate: '2026-09-07', endDate: '2026-09-18' };
  const input = (activitySkipped) => ({
    semester: week,
    timetableVersions: [{ id: 'v1', startDate: '2026-09-07', endDate: '2026-09-18', cells: { 1: { 1: { subject: '物理', teacher: '甲' } } } }],
    students: [{ id: 's1', seat: 1, name: '甲生' }],
    subjectSettings: { 物理: { credits: 1 } },
    absences: [{ id: 'a1', studentId: 's1', date: '2026-09-07', period: '1', type: 'absent', activitySkipped }],
  });
  for (const [skip, n] of [[false, 1], [true, 0]]) {
    const result = computeClass(input(skip));
    assert.equal(result.students[0].absentTotal, n);
    assert.equal(result.students[0].subjects[0].modes.broad.noExclusion.numerator, n);
    assert.equal(crossCheck(input(skip), result).ok, true);
  }
});

test('同一步、同一節的驗算不一致併成一列，寫出影響幾處', () => {
  const data = demoData();
  const cls = data.classes[0];
  const mm = (id) => ({ subject: '物理', studentId: id, step: '調課', where: [{ date: '2026-11-05', period: '3' }], message: `虛構不一致 ${id}` });
  const result = stub({ crosscheck: { mismatches: [mm('a'), mm('b')] } });
  const items = issuesFor(appOf(data), cls, result).open.filter((x) => x.group === 'crosscheck');
  assert.equal(items.length, 1);
  assert.equal(items[0].detail, '影響 2 處');
  assert.equal(items[0].links.length, 2);
});

test('範例資料：清單和待處理頁讀得出來', () => {
  const data = demoData();
  const cls = data.classes[1];
  const issues = issuesFor(appOf(data), cls, compute(data, cls, 7101));
  assert.ok(issues.groups.length >= 1);
  assert.ok(issues.open.every((x) => x.title && x.id));
});

test('活動上的事假不算曠課：不列進合併項目，「全部改為不計」也不影響事假', () => {
  const data = demoData();
  const cls = data.classes[0];
  data.school.calendar.periodMarks = [{ id: 'p1', date: '2026-11-04', periods: ['1', '2'], type: 'activity', label: '虛構講座' }];
  const types = ['absent', 'personal'];
  const anomalies = types.map((t, i) => ({ code: 'absence_on_activity', severity: 'warning', date: '2026-11-04', period: String(i + 1), message: `虛構 ${t}`, studentId: 'x', absenceId: t }));
  const result = stub({ students: [student('x', '甲生', { anomalies, absences: types.map((t) => ({ id: t, type: t })) })] });
  const item = issuesFor(appOf(data), cls, result).open.find((x) => x.id.includes('activity|'));
  assert.match(item.title, /上有曠課登記（1 筆）/);
  assert.equal(issuesFor(appOf(data), cls, result).open.filter((x) => /虛構 personal/.test(`${x.title}${x.detail}`)).length, 0);

  cls.activityDecisions = { [activityKey('2026-11-04', '虛構講座')]: 'skip' };
  const id = data.classes[0].students[0].id;
  cls.absences = types.map((t, i) => ({ id: `z-${t}`, studentId: id, date: '2026-11-04', period: String(i + 1), type: t }));
  const marked = compute(data, cls, 9100).students.find((s) => s.student.id === id).absences.filter((a) => a.date === '2026-11-04');
  assert.equal(marked.find((a) => a.type === 'absent').status, 'activity_skipped');
  assert.notEqual(marked.find((a) => a.type === 'personal').status, 'activity_skipped');
});

test('活動合併項目列出的筆數＝按下去會影響的曠課筆數（含已經解除提示的）', () => {
  const data = demoData();
  const cls = data.classes[0];
  data.school.calendar.periodMarks = [{ id: 'p1', date: '2026-11-04', periods: ['1', '2'], type: 'activity', label: '虛構講座' }];
  const rec = (id, type, period) => ({ id, type, date: '2026-11-04', period, status: 'counted' });
  const open = [{ code: 'absence_on_activity', severity: 'warning', date: '2026-11-04', period: '1', message: '虛構', studentId: 'x', absenceId: 'a' }];
  const result = stub({ students: [
    student('x', '甲生', { anomalies: open, absences: [rec('a', 'absent', '1'), rec('p', 'personal', '2')] }),
    student('y', '乙生', { absences: [rec('b', 'absent', '2'), rec('c', 'missing', '1'), rec('d', 'absent', '5')] }),
  ] });
  const item = issuesFor(appOf(data), cls, result).open.find((x) => x.id.includes('activity|'));
  assert.match(item.title, /（3 筆）/);
  assert.equal(item.lines.some((l) => l.includes('事假')), false);
});

test('規則 31：同一天幾個活動上的曠課合併成一項，同一節只算一次，不列不計入的節次', () => {
  const data = demoData();
  const cls = data.classes[0];
  data.school.calendar.dayMarks = [...(data.school.calendar.dayMarks ?? []), { id: 'd1', date: '2026-11-04', type: 'mock', label: '虛構模擬考' }];
  data.school.calendar.periodMarks = [{ id: 'p1', date: '2026-11-04', periods: ['6', '7'], type: 'activity', label: '虛構典禮' }];
  const rec = (id, period) => ({ id, type: 'absent', date: '2026-11-04', period, status: 'counted' });
  const anomaly = (id, period, code) => ({ code, severity: 'warning', date: '2026-11-04', period, message: '虛構', studentId: 'x', absenceId: id });
  const result = stub({ students: [student('x', '甲生', {
    anomalies: [anomaly('a', '7', 'absence_on_mock'), anomaly('a', '7', 'absence_on_activity'), anomaly('b', '8', 'absence_on_mock')],
    absences: [rec('a', '7'), rec('b', '8')],
  })] });
  const items = issuesFor(appOf(data), cls, result).open.filter((x) => x.id.includes('activity|'));
  assert.equal(items.length, 1, '同一天只有一項');
  assert.match(items[0].title, /「虛構模擬考」、「虛構典禮」上有曠課登記（1 筆）/);
  assert.equal(items[0].lines.some((l) => l.includes('8')), false, '第 8 節不列');
  const keys = items[0].actions[0].data.key.split('\n');
  assert.deepEqual(keys.sort(), [activityKey('2026-11-04', '虛構典禮'), activityKey('2026-11-04', '虛構模擬考')].sort());
  cls.activityDecisions = Object.fromEntries(keys.map((k) => [k, 'skip']));
  assert.equal(issuesFor(appOf(data), cls, result).open.some((x) => x.id.includes('activity|')), false, '一次決定整天');
});
