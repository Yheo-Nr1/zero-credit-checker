// 全站檢查（2026-12-27）：匯出檔不附家長回條；預警單與學生頁的狀態用語一致
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from './helpers/demo-fixture.js';
import { compute } from '../app/model.js';
import { buildWarningSlip, renderWarningDocx, renderWarningXlsx } from '../src/report/warning.js';
import { readZip } from '../src/report/zip.js';

const dec = new TextDecoder();
const allText = (bytes) => [...readZip(bytes).values()].map((b) => dec.decode(b)).join('\n');

function slips() {
  const d = demoData();
  const r = compute(d, d.classes[0], 1);
  return r.students.filter((s) => !s.pendingVerify && !s.subjects.some((x) => x.hold?.length))
    .map((s) => buildWarningSlip(r, { studentId: s.student.id, homeroom: '王老師（虛構）' }));
}

test('預警單 Word／Excel 都不附家長回條、家長簽名欄；導師寫在抬頭', () => {
  const list = slips();
  assert.ok(list.length > 0);
  for (const m of list) {
    for (const text of [allText(renderWarningDocx(m)), allText(renderWarningXlsx(m))]) {
      for (const gone of ['回條', '家長簽名', '本人已知悉']) assert.ok(!text.includes(gone), `${m.student.name} 還有「${gone}」`);
      assert.ok(text.includes('導師 王老師（虛構）'));
    }
  }
});

test('預警單狀態欄只用網站同一套用語（未達預警門檻寫「未達」，不寫「注意」）', () => {
  for (const m of slips()) {
    for (const s of m.subjects) {
      assert.ok(['✕ 已達', '! 預警', '△ 提醒', '未達', '無上課節數'].includes(s.status), s.status);
      if (s.level === 'safe') assert.equal(s.status, '未達');
    }
  }
});
