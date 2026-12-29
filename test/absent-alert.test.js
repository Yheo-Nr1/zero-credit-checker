// 曠課提示節數照設定頁的值判定（原本引擎寫死 42，改設定只有標題跟著變）。全部虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeClass } from '../src/index.js';
import { crossCheck } from '../src/crosscheck.js';
import { buildSubjectReport, renderDocx, renderXlsx, readZip } from '../src/report/index.js';
import { demoData } from './helpers/demo-fixture.js';
import { compute, classView, engineInput, normalizeData, numberSetting } from '../app/model.js';
import { freshUi } from '../app/ui.js';
import { overviewView } from '../app/views/overview.js';
import { studentView } from '../app/views/student.js';
import { drawerView } from '../app/views/drawer.js';
import { settingsView } from '../app/views/settings.js';

// 一週五天、每天第 1～7 節都是物理；前 n 節曠課
const input = (n, extra = {}) => {
  const day = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((p) => [p, { subject: '物理' }]));
  const slots = ['07', '08', '09', '10', '11'].flatMap((d) => [1, 2, 3, 4, 5, 6, 7].map((p) => [`2026-09-${d}`, p]));
  return {
    semester: { startDate: '2026-09-07', endDate: '2026-09-11' },
    timetableVersions: [{ id: 'v1', startDate: '2026-09-07', endDate: '2026-09-11', cells: { 1: day, 2: day, 3: day, 4: day, 5: day } }],
    students: [{ id: 's1', seat: 1, name: '虛構生' }],
    subjectSettings: { 物理: { credits: 35 } },
    absences: slots.slice(0, n).map(([date, period], i) => ({ id: `a${i}`, studentId: 's1', date, period, type: '曠課' })),
    ...extra,
  };
};
const alertOf = (n, absentAlert) => computeClass(input(n, { absentAlert })).students[0].absentAlert;

test('引擎照傳入的節數判定；沒傳或不合法用 42', () => {
  assert.equal(alertOf(2, 3), false);
  assert.equal(alertOf(3, 3), true);
  assert.equal(computeClass(input(3, { absentAlert: 3 })).meta.absentAlert, 3);
  for (const bad of [undefined, null, 0, -1, 1.5, '3']) {
    assert.equal(alertOf(3, bad), false, String(bad));
    assert.equal(computeClass(input(3, { absentAlert: bad })).meta.absentAlert, 42, String(bad));
  }
  const i = input(3, { absentAlert: 3 });
  assert.equal(crossCheck(i, computeClass(i)).ok, true);
});

const reportTexts = (absentAlert, n) => {
  const i = input(n, { absentAlert });
  const model = buildSubjectReport(computeClass(i), { studentId: 's1', subject: '物理', input: i, generatedAt: '2026-12-01T00:00:00Z' });
  const text = (bytes) => [...readZip(bytes).values()].map((b) => new TextDecoder().decode(b)).join('');
  return [text(renderDocx(model)), text(renderXlsx(model))];
};

test('Word、Excel：改過節數就寫設定的節數，不再寫「依規定」', () => {
  for (const out of reportTexts(3, 3)) {
    assert.match(out, /已達設定的提示節數 3 節；法規要求適性輔導的節數是 42 節（進修部 36 節）/);
    assert.doesNotMatch(out, /依規定應進行適性輔導/);
  }
  for (const out of reportTexts(30, 3)) assert.match(out, /未達設定的提示節數 30 節/);
});

test('Word、Excel：預設 42 節的文字照舊', () => {
  for (const out of reportTexts(undefined, 3)) assert.match(out, /（未達 42 節）/);
});

test('設定頁的值帶進計算；預設值不帶（報告指紋不變）', () => {
  const d = demoData();
  assert.equal('absentAlert' in engineInput(d, d.classes[0]), false);
  d.settings.absentAlert = null;
  assert.equal('absentAlert' in engineInput(d, d.classes[0]), false);
  d.settings.absentAlert = 5;
  assert.equal(engineInput(d, d.classes[0]).absentAlert, 5);
});

test('數字欄位：清空曠課提示節數回到 42，清空週數仍是未指定', () => {
  assert.equal(numberSetting('absentAlert', '36'), 36);
  assert.equal(numberSetting('absentAlert', ''), 42);
  assert.equal(numberSetting('absentAlert', '0'), 42);
  assert.equal(numberSetting('weekCount', ''), null);
});

test('名單、紅底、學生頁、抽屜跟著設定的節數', () => {
  let rev = 9300;
  const render = (absentAlert) => {
    const data = normalizeData(demoData());
    data.settings.absentAlert = absentAlert;
    const cls = classView(data, data.classes[0]);
    const result = compute(data, cls, ++rev);
    const app = { data, rev, ui: { ...freshUi(), ovMatrix: true, ovTable: true } };
    const st = [...result.students].sort((a, b) => b.absentTotal - a.absentTotal)[0];
    const id = st.student.id;
    const opts = { variant: app.ui.variant, mode: 'broad', seatName: (s) => `${s.seat} 號 ${s.name}`, actions: () => '' };
    return {
      st,
      over: String(overviewView(app, cls, result)),
      student: String(studentView(app, cls, result, id)),
      drawer: String(drawerView({ ...app, ui: { ...app.ui, drawer: { student: id } } }, result, opts)),
      settings: String(settingsView({ ...app, ui: { ...app.ui, setTab: 'remind' } }, cls, result)),
    };
  };
  const base = render(42);
  const most = base.st.absentTotal;   // 範例資料裡曠課最多的那位
  assert.equal(base.st.absentAlert, most >= 42);

  const high = render(most + 1);
  assert.equal(high.st.absentAlert, false);
  assert.match(high.over, new RegExp(`目前沒有人曠課（含缺）達 ${most + 1} 節`));
  assert.doesNotMatch(high.over, /tally absent-alert/);
  assert.doesNotMatch(high.student, /曠課已達/);
  assert.doesNotMatch(high.drawer, /曠課已達/);
  assert.match(high.settings, new RegExp(`value="${most + 1}" data-action="set-num" data-key="absentAlert"`));

  const low = render(most);
  assert.equal(low.st.absentAlert, true);
  assert.match(low.over, new RegExp(`曠課（含缺）達 ${most} 節</h2><span class="small muted">[1-9]\\d* 人`));
  assert.match(low.over, /tally absent-alert/);
  assert.match(low.student, new RegExp(`曠課已達 ${most} 節`));
  assert.match(low.drawer, new RegExp(`曠課已達 ${most} 節`));

  const blank = render(null);
  assert.match(blank.over, /曠課（含缺）達 42 節/);
  assert.match(blank.settings, /value="42" data-action="set-num" data-key="absentAlert"/);
});
