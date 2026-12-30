// #238：貼上的備註提到「重大變故」時只提醒、照事假計入；經會議通過後由使用者自己標記（使用者 2026-12-30）。虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLeavePaste, toAbsences } from '../app/leavepaste.js';
import { leavePreviewView } from '../app/views/importview.js';

const students = [{ id: 's1', seat: 1, studentNo: '900001', name: '測試甲' }, { id: 's2', seat: 2, studentNo: '900002', name: '測試乙' }];
const parse = (...lines) => parseLeavePaste(lines.join('\n'), { students, semester: { startDate: '2026-08-31', endDate: '2027-01-20' }, slotsOf: () => [{ period: 1, subject: '數學' }, { period: 2, subject: '數學' }] });

test('「重大變故」「非重大變故」「重大變故審核中」都不自動標成可不計入，備註原文保留', () => {
  const pv = parse('1\t9/7\t1\t事假\t家庭重大變故', '1\t9/7\t2\t事假\t非重大變故', '2\t9/7\t1\t事假\t重大變故審核中');
  const abs = toAbsences(pv);
  assert.equal(abs.length, 3);
  assert.ok(abs.every((a) => !a.majorEvent && !('majorNote' in a)));
  assert.deepEqual(abs.map((a) => a.note), ['家庭重大變故', '非重大變故', '重大變故審核中']);
});

test('預覽提醒有幾節、哪些學生，寫明會議通過後到哪裡標記；曠課、病假的備註不提醒', () => {
  const html = String(leavePreviewView(parse('1\t9/7\t1-2\t事假\t家庭重大變故', '2\t9/7\t1\t曠課\t重大變故')));
  assert.match(html, /備註提到「重大變故」的事假 2 節，先照事假計入：1 測試甲。經學生事務相關會議通過後/);
  assert.doesNotMatch(String(leavePreviewView(parse('2\t9/7\t1\t事假\t家中有事'))), /重大變故/);
});
