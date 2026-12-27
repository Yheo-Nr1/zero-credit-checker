// 清單 26、28：選了哪一種算法，學生頁與單科頁就依它顯示；非正式算法標「參考試算」且不能下載證據報告（虛構資料）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from './helpers/demo-fixture.js';
import { compute, classView } from '../app/model.js';
import { freshUi, officialOf, modeLabel } from '../app/ui.js';
import { studentView } from '../app/views/student.js';
import { subjectView } from '../app/views/subject.js';
import { MODES } from '../src/index.js';

const data = demoData();
const cls = data.classes[0];
const result = compute(data, cls, 1);
const view = classView(data, cls);
const id = result.students[0].student.id;
const official = officialOf(data);
const other = MODES.find((m) => m !== official);
const app = (reportMode) => ({ data, rev: 1, ui: { ...freshUi(), reportMode } });
const stu = (mode) => String(studentView(app(mode), view, result, id));
const sub = (mode) => String(subjectView(app(mode), view, result, id, '數學'));

test('學生頁：參考算法時標參考試算、突出該欄、證據報告停用', () => {
  assert.doesNotMatch(stu(), /參考試算<\/span>/);
  assert.doesNotMatch(stu(), /data-action="report-bundle"[^>]*disabled/);
  const s = stu(other);
  assert.match(s, /pill info">參考試算/);
  assert.ok(s.includes(`判定（參考試算：${modeLabel(other)}）`));
  assert.ok(s.includes(`class="num on">${modeLabel(other)}`));
  assert.match(s, /data-action="report-bundle"[^>]*disabled/);
});

test('單科頁：判定與累計依所選算法，證據報告停用', () => {
  assert.ok(sub().includes(`正式判定：`));
  const s = sub(other);
  assert.ok(s.includes(`依「${modeLabel(other)}」`));
  assert.ok(s.includes(`計入「${modeLabel(other)}」的缺課`));
  assert.match(s, /data-action="report" data-kind="docx"[^>]*disabled/);
});

test('學生頁摘要：標籤與數值兩欄條列，班級不重複，驗算結果獨立標示', () => {
  const s = stu();
  const summary = s.slice(s.indexOf('stu-summary'), s.indexOf('</dl>'));
  assert.match(summary, /<dt>學號<\/dt>[\s\S]*<dt>曠課累計<\/dt>/);
  assert.ok(!summary.includes(cls.name));
  assert.doesNotMatch(s.slice(s.indexOf('page-head'), s.indexOf('stu-summary')), /<p class="sub">/);
});
