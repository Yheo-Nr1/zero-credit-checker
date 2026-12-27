// 第二輪實地驗證找到的通案問題（資料全部虛構，只當測試案例）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyEvent, periodsFromTitle, openStartFromTitle } from '../src/import/calendar.js';
import { rosterFromSheets } from '../src/import/roster.js';
import { rosterProblemsFor } from '../app/importbatch.js';

const ev = (summary, { date = '2026-10-14', start, end } = {}) => ({ uid: 'u1', summary, startDate: date, endDate: date, allDay: !start, startTime: start, endTime: end });

test('「第N節下課起」從下一節開始算，時間寫成整點也不多算第N節', () => {
  assert.equal(openStartFromTitle('園遊會(第3節下課起)'), 4);
  assert.equal(openStartFromTitle('園遊會（第三節後起）'), 4);
  assert.equal(openStartFromTitle('第5節起停課'), 5);
  assert.equal(openStartFromTitle('下午第五節開始停課'), 5);
  assert.equal(openStartFromTitle('活動(第5～7節)'), null);
  assert.deepEqual(periodsFromTitle('園遊會(第3節下課起)'), []);

  const timed = classifyEvent(ev('園遊會(第3節下課起)', { start: '10:00', end: '17:30' }));
  assert.deepEqual(timed.periods, [4, 5, 6, 7]);
  const allDay = classifyEvent(ev('園遊會(第3節下課起)'));
  assert.deepEqual(allDay.periods, [4, 5, 6, 7]);
  assert.equal(allDay.confidence, 'low');   // 仍要使用者確認
});

test('「第N節起停課」停的是第N節到最後，不是只有第N節', () => {
  const r = classifyEvent(ev('第5節起停課'));
  assert.equal(r.decision, 'activity');
  assert.deepEqual(r.periods, [5, 6, 7]);
  const t = classifyEvent(ev('下午第五節起停課', { start: '12:00', end: '17:30' }));
  assert.deepEqual(t.periods, [5, 6, 7]);
  // 有頭有尾的範圍照舊
  assert.deepEqual(classifyEvent(ev('第6~7節停課')).periods, [6, 7]);
});

test('學生和教職員一起參加的活動列待確認，不當教師事務略過', () => {
  const r = classifyEvent(ev('高二暨教職員工健康檢查(第3、4節體育館)', { start: '10:00', end: '11:50' }));
  assert.equal(r.decision, 'activity');
  assert.deepEqual(r.periods, [3, 4]);
  assert.deepEqual(r.grades, [2]);
  // 只有教職員、或含會議研習等行政字樣，照舊略過
  assert.equal(classifyEvent(ev('教職員工健康檢查', { start: '08:00', end: '12:00' })).decision, 'ignore');
  assert.equal(classifyEvent(ev('高三導師會議(第7節)', { start: '14:45', end: '15:35' })).decision, 'ignore');
  assert.equal(classifyEvent(ev('高一家長座談會')).decision, 'ignore');
});

test('名單：問題列記下所屬班級，只有座號的空號另外標出', () => {
  const sheet = (name, rows) => ({ name, rows });
  const head = ['座號', '學號', '姓名'];
  const roster = rosterFromSheets([
    sheet('高一甲班', [head, ['1', '110001', '王小明'], ['2', '', '']]),
    sheet('高一乙班', [head, ['1', '110101', '李小華'], ['2', '110102', '']]),
  ]);
  assert.equal(roster.problems.length, 2);
  const vac = roster.problems.find((p) => p.vacant);
  const bad = roster.problems.find((p) => !p.vacant);
  assert.ok(vac.classKey && bad.classKey && vac.classKey !== bad.classKey);

  const keyA = roster.classes.find((c) => c.name.includes('甲')).classKey;
  const keyB = roster.classes.find((c) => c.name.includes('乙')).classKey;
  // 只勾甲班：乙班的問題不提醒；甲班的空號不算讀不準
  assert.deepEqual(rosterProblemsFor(roster, [keyA]).problems, []);
  assert.equal(rosterProblemsFor(roster, [keyA]).vacant.length, 1);
  assert.equal(rosterProblemsFor(roster, [keyB]).problems.length, 1);
  // 認不出班名的問題列一律提醒
  assert.equal(rosterProblemsFor({ problems: [{ where: 'x', reason: 'y', classKey: null }] }, [keyA]).problems.length, 1);
});
