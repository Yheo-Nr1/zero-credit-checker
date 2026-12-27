// 範本字串 html``：跳脫與屬性裡的布林值
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../app/ui.js';

test('html``：屬性值裡的布林值寫成 true／false，其他地方的 false 不輸出；值一律跳脫', () => {
  const on = false;
  assert.equal(String(html`<button aria-pressed="${on}">a</button>`), '<button aria-pressed="false">a</button>');
  assert.equal(String(html`<button aria-pressed="${!on}">a</button>`), '<button aria-pressed="true">a</button>');
  assert.equal(String(html`<p>${on && html`<b>x</b>`}</p>`), '<p></p>');
  assert.equal(String(html`<p title="${'A&B "x"'}">${'<i>'}</p>`), '<p title="A&amp;B &quot;x&quot;">&lt;i&gt;</p>');
});

test('舊頁面不再雙重跳脫：名稱有 & 與引號時，畫面上只跳脫一次', async () => {
  const { demoData } = await import('./helpers/demo-fixture.js');
  const { compute, classView } = await import('../app/model.js');
  const { studentView } = await import('../app/views/student.js');
  const { subjectView } = await import('../app/views/subject.js');
  const { classesView } = await import('../app/views/classes.js');
  const { settingsView } = await import('../app/views/settings.js');
  const d = demoData();
  const cls = d.classes[0];
  cls.homeroomTeacher = '王&李 "導師"';
  d.settings.schoolName = 'A&B 高中';
  const r = compute(d, cls, 1);
  const st = r.students[0];
  const app = { data: d, ui: { variant: 'noExclusion', mode: 'combined' }, rev: 1 };
  const pages = [
    String(classesView(app)),
    String(settingsView(app, classView(d, cls), r)),
    // 學校名稱在「警示與報告」分頁
    String(settingsView({ ...app, ui: { ...app.ui, setTab: 'report' } }, classView(d, cls), r)),
    String(studentView(app, classView(d, cls), r, st.student.id)),
    String(subjectView(app, classView(d, cls), r, st.student.id, st.subjects[0].subject)),
  ];
  for (const p of pages) assert.ok(!/&amp;amp;|&amp;quot;|&amp;lt;/.test(p), p.match(/.{40}&amp;(amp|quot|lt);.{20}/)?.[0]);
  assert.match(pages[0], /王&amp;李 &quot;導師&quot;/);
  assert.match(pages[2], /A&amp;B 高中/);
});

test('頂部 0 學分檢核對象只用文字寫人數，連到第 1 步設定', async () => {
  const { demoData } = await import('./helpers/demo-fixture.js');
  const { scopeText } = await import('../app/views/shell.js');
  const out = String(scopeText(demoData()));
  assert.match(out, /href="#\/classes"[^>]*>檢核對象 14 人<\/a>/);
  assert.doesNotMatch(out, /<button|data-action="scope-pop"/);
});

test('目前班級選單在頂部第一列，各步驟頁不再放第二個', async () => {
  const { demoData } = await import('./helpers/demo-fixture.js');
  const { compute, classView } = await import('../app/model.js');
  const { classSelect } = await import('../app/views/shell.js');
  const { overviewView } = await import('../app/views/overview.js');
  const { timetableView } = await import('../app/views/timetable.js');
  const { calendarView } = await import('../app/views/calendar.js');
  const { movesView } = await import('../app/views/moves.js');
  const { leaveView } = await import('../app/views/leave.js');
  const d = demoData();
  const c = d.classes[0];
  const app = { data: d, rev: 1, ui: { mode: 'combined', variant: 'noExclusion', overviewView: 'matrix', ttTab: 'actual', ttDate: '2026-11-23', ttVersion: '' } };
  const r = compute(d, c, 1);
  const view = classView(d, c);
  const pages = [overviewView(app, view, r), timetableView(app, view, r), calendarView(app, view), movesView(app, view, r), leaveView(app, view, r)];
  for (const p of pages) assert.ok(!String(p).includes('class-switch'));
  assert.match(String(classSelect(d, { label: '範圍', allowCross: true })), /id="class-switch"[^>]*aria-label="範圍"[\s\S]*<option value="__all__" >全校（\d+ 人）<\/option>/);
});

test('日期格式：星期日寫「日」（#87）', async () => {
  const { fmtDate, wdName } = await import('../app/ui.js');
  assert.equal(fmtDate('2026-03-01'), '3/1（日）');
  assert.equal(fmtDate('2026-03-02'), '3/2（一）');
  assert.equal(fmtDate('2026-03-07'), '3/7（六）');
  assert.equal(wdName(7), '週日');
});
