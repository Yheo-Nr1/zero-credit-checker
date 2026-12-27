// 檢核結果頁（表格優先）：資料狀態、摘要、手機學生清單（範例虛構資料）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from '../app/demo.js';
import { compute, classView } from '../app/model.js';
import { freshUi } from '../app/ui.js';
import { overviewView } from '../app/views/overview.js';

const d = demoData();
const cls = d.classes[0];
const result = compute(d, cls, 1);
const view = classView(d, cls);
const render = (ui = {}) => String(overviewView({ data: d, rev: 1, ui: { ...freshUi(), ...ui } }, view, result));

test('第一屏：結論句、狀態標籤、進度與資料範圍；下面是三張名單卡與原因清單', () => {
  const s = render();
  assert.match(s, /class="card ov-verdict"[\s\S]*2 人已達 1\/3[\s\S]*(可定案|還不能定案|部分可定案)[\s\S]*尚未匯入缺曠檔[\s\S]*調課已反映到[\s\S]*看扣除清單/);
  assert.match(s, /ov-reached[\s\S]*ov-near[\s\S]*ov-absent[\s\S]*id="reasons"[\s\S]*ov-matrix/);
  assert.ok(!s.includes('aria-label="判定前檢查"'));
});

test('名單卡：座號姓名、各科缺課與應上節數；只有「調課單都已匯入」沒確認才全班停用下載', () => {
  const s = render();
  assert.match(s, /1 號 林一帆[\s\S]*數學[\s\S]*缺 37／應上 93・超過 1\/3 共 6 節/);
  assert.doesNotMatch(s, /data-scope="student-flagged"[^>]*disabled/);
  const other = demoData();
  delete other.settings.movesConfirmed;
  const c = other.classes[0];
  const unconfirmed = String(overviewView({ data: other, rev: 1, ui: freshUi() }, classView(other, c), compute(other, c, 9001)));
  assert.match(unconfirmed, /data-scope="student-flagged"[^>]*disabled/);
  assert.match(unconfirmed, /還沒確認調課單都已匯入[\s\S]*data-action="moves-confirm"/);
  assert.match(unconfirmed, /還不能定案（\d+ 件待處理）/);
});

test('全班矩陣預設收起；展開後只列有警示的學生，可切到全班', () => {
  assert.ok(!render().includes('<table class="mx'));
  const s = render({ ovMatrix: true });
  assert.match(s, /✕ 37／93/);
  assert.match(s, /顯示全班 \d+ 人/);
  const count = (html) => (html.match(/<th scope="row" class="name">/g) ?? []).length;
  assert.ok(count(render({ ovMatrix: true, ovAll: true })) > count(s));
});

test('明細抽屜：點姓名打開，寫缺／應上、門檻與每次缺席', () => {
  const id = result.students[0].student.id;
  const s = render({ drawer: { student: id, subject: '數學' } });
  assert.match(s, /role="dialog"[\s\S]*缺 37 節<\/b>／應上 93 節[\s\S]*達 1\/3 是 31 節[\s\S]*每週缺課[\s\S]*每次缺席/);
});
