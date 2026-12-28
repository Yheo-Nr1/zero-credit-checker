// 有學分的課：排除法（#210）。全部虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { creditJudge, nonCreditReason, slotOnlySubjects, creditRulesOf } from '../src/credit-rules.js';
import { computeClass } from '../src/engine.js';
import { crossCheck } from '../src/crosscheck.js';

const SEM = { startDate: '2026-08-31', endDate: '2026-09-25' };
// 週一到週五第 1～7 節；週三第 6、7 節排「班級時間」；週五第 6 節排「美術」、週三第 5 節也排「美術」
const day = (wd) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((p) => [p, { subject: ['國文', '數學', '英文', '物理', '化學', '歷史', '地理'][p - 1] }]));
const cells = { 1: day(1), 2: day(2), 3: { ...day(3), 5: { subject: '美術' }, 6: { subject: '班級時間' }, 7: { subject: '班級時間' } }, 4: day(4), 5: { ...day(5), 6: { subject: '美術' }, 7: { subject: '彈性學習' } } };
const V = { id: 'v', startDate: SEM.startDate, endDate: SEM.endDate, cells };

test('只排在週三第 6、7 節的課沒有學分；別的時段也有的課照算', () => {
  assert.deepEqual([...slotOnlySubjects([V])], ['班級時間']);
  const ok = creditJudge({}, [V]);
  assert.equal(ok('班級時間'), false);
  assert.equal(ok('美術'), true);
  assert.equal(ok('彈性學習'), false, '課名含彈性');
  assert.equal(ok('國文'), true);
  assert.equal(nonCreditReason('班級時間', {}, [V]), 'slot');
  assert.equal(nonCreditReason('彈性學習', {}, [V]), 'keyword');
  assert.equal(nonCreditReason('國文', {}, [V]), null);
});

test('老師逐科設定蓋過規則', () => {
  const ok = creditJudge({ 班級時間: { credited: true }, 國文: { credited: false } }, [V]);
  assert.equal(ok('班級時間'), true);
  assert.equal(ok('國文'), false);
  assert.equal(nonCreditReason('國文', { 國文: { credited: false } }, [V]), 'setting');
});

test('規則可改：關鍵字、時段', () => {
  const r = { keywords: ['學習'], slots: [{ weekday: 5, periods: [6, 7] }] };
  assert.deepEqual(creditRulesOf(r).slots, [{ weekday: 5, periods: ['6', '7'] }]);
  const ok = creditJudge({}, [V], r);
  assert.equal(ok('班級時間'), true, '週三不再排除');
  assert.equal(ok('彈性學習'), false);
  assert.equal(ok('充實課'), true, '關鍵字換掉了');
});

test('引擎與獨立驗算：週三第 6、7 節的缺席不算進 1/3', () => {
  const input = { semester: SEM, timetableVersions: [V], moves: [], ceremonies: { opening: false, closing: false }, students: [{ id: 's', name: '虛構生' }],
    absences: [{ studentId: 's', date: '2026-09-02', period: '6', type: 'absent' }, { studentId: 's', date: '2026-09-04', period: '6', type: 'absent' }] };
  const r = computeClass(input);
  const recs = r.students[0].records ?? r.students[0].absences;
  assert.deepEqual(recs.map((a) => [a.date, a.status, a.subject]), [['2026-09-02', 'non_credit', '班級時間'], ['2026-09-04', 'counted', '美術']]);
  assert.ok(r.nonCreditSubjects.includes('班級時間'));
  assert.deepEqual(crossCheck(input, r).mismatches, []);
});
