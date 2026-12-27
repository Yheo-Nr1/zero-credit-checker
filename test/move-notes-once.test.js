// 規則 32：同一節的衝突只完整提示一次，其他相關的調課只指過去。全部虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { problemNotes } from '../app/views/moves.js';
import { noticeKey } from '../src/move-notices.js';

test('兩筆調課撞同一節：完整說明只出現在一筆', () => {
  const slot = (date, period) => ({ date, period });
  const moves = [
    { id: 'm1', sheetId: '甲#1', subject: '國', from: slot('2026-09-07', '1'), to: slot('2026-09-08', '3') },
    { id: 'm2', sheetId: '甲#2', subject: '數', from: slot('2026-09-09', '2'), to: slot('2026-09-08', '3') },
  ];
  const cls = { id: 'c1', moves };
  const a = { code: 'move_target_conflict', severity: 'error', moveId: 'm2', relatedIds: ['m1', 'm2'], date: '2026-09-08', period: '3', message: '同節多課：虛構' };
  const result = { anomalies: [a], moveNotices: [{ key: noticeKey({ ...a, classId: 'c1' }) }] };
  const text = (m) => problemNotes({}, cls, result, m).map(String).join('');
  const full = moves.filter((m) => text(m).includes('同節多課：虛構'));
  assert.deepEqual(full.map((m) => m.id), ['m2']);
  assert.match(text(moves[0]), /同一節的提示寫在另一筆/);
});

test('規則 36：日期後面已寫星期時只顯示一次', async () => {
  const { readableDates } = await import('../app/model.js');
  assert.equal(readableDates('2026-09-04（週五） 第2節 課表是「國文」'), '9/4（五）第 2 節 課表是「國文」');
  assert.equal(readableDates('2026-09-04(五) 第2節'), '9/4（五）第 2 節');
  assert.equal(readableDates('原訂 2026-09-04 第2節'), '原訂 9/4（五）第 2 節');
});
