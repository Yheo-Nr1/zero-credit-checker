// 休業式只上半天（使用者 2026-12-26），中午以後學期結束（2026-12-27）：下午（預設第 5～7 節）不列入任何模式的節數與缺課。
// 第 1～4 節三種算法都照常上課（使用者 2026-12-29）。
// 全部虛構資料。學期 2026-09-07～10-30 共 8 週，只有週五有課：第 1、4、5、6 節地理（逐節計數 8×4＝32）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeClass } from '../src/engine.js';
import { crossCheck } from '../src/crosscheck.js';
import { demoData } from './helpers/demo-fixture.js';
import { compute, normalizeData, emptyData, engineInput, DATA_VERSION } from '../app/model.js';
import { settingsView } from '../app/views/settings.js';
import { schoolDeductions } from '../app/views/deductions.js';
import { baseInput, subjectOf, T } from './fixtures.js';

const CLOSING = '2026-10-30';
const input = (o = {}) => {
  const b = baseInput();
  delete b.ceremonies;
  delete b.modeRules;
  const cells = { 5: { 1: T('地理'), 4: T('地理'), 5: T('地理'), 6: T('地理') } };
  return { ...b, timetableVersions: [{ id: 'v1', startDate: '2026-09-07', endDate: CLOSING, cells }], ...o };
};
const run = (o) => {
  const i = input(o);
  const r = computeClass(i);
  const c = crossCheck(i, r);
  assert.equal(c.skipped, null);
  assert.deepEqual(c.mismatches, []);
  return r;
};
const totals = (r) => subjectOf(r, '地理').totals;
const leave = (date, period) => ({ id: `${date}#${period}`, studentId: 's1', date, period, type: '曠課' });

test('應出席節數：休業式下午兩節三種算法都不列入', () => {
  assert.deepEqual(totals(run()), { loose: 30, broad: 30, narrow: 30 });
});

test('休業式上午照常上課：8 週只有週五 7 節、休業式週五，三種算法應出席節數都是 53（只少下午 3 節）', () => {
  const cells = { 5: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((p) => [p, T('地理')])) };
  assert.deepEqual(totals(run({ timetableVersions: [{ id: 'v1', startDate: '2026-09-07', endDate: CLOSING, cells }] })), { loose: 53, broad: 53, narrow: 53 });
});

test('缺席：第 5～7 節不計；第 1～4 節三種算法都要計；曠課累計不含下午', () => {
  const r = run({ absences: [1, 4, 5, 6].map((p) => leave(CLOSING, p)) });
  const of = (p) => r.students[0].absences.find((a) => a.id === `${CLOSING}#${p}`).counted;
  for (const p of [1, 4]) assert.deepEqual(of(p), { narrow: true, broad: true, loose: true }, `第${p}節`);
  for (const p of [5, 6]) assert.deepEqual(of(p), { narrow: false, broad: false, loose: false }, `第${p}節`);
  const modes = r.students[0].subjects.find((s) => s.subject === '地理').modes;
  assert.deepEqual(['narrow', 'broad', 'loose'].map((m) => modes[m].noExclusion.numerator), [2, 2, 2]);
  assert.equal(r.students[0].absentTotal, 2, '下午沒有課，不算曠課');
});

test('下午沒有課不受任何設定影響：停用、指定節次、指定不扣、取消勾選休業式', () => {
  const cases = [
    [{ ceremonies: { closing: false } }, { loose: 30, broad: 30, narrow: 30 }],
    [{ ceremonies: { closing: { periods: [1] } } }, { loose: 30, broad: 30, narrow: 30 }],
    [{ ceremonies: { closing: { actual: false, actualAt: '2026-12-26' } } }, { loose: 30, broad: 30, narrow: 30 }],
    [{ modeRules: { narrow: ['holiday'], broad: ['holiday'] } }, { loose: 30, broad: 30, narrow: 30 }],
    // 使用者自己勾回「休業式」類別才扣上午
    [{ modeRules: { narrow: ['closing'], broad: ['holiday'] } }, { loose: 30, broad: 30, narrow: 28 }],
  ];
  for (const [o, expected] of cases) assert.deepEqual(totals(run(o)), expected, JSON.stringify(o));
});

test('休業式那天以行事曆／手動標記為準：下午固定沒有課的日子跟著換', () => {
  const absences = [leave('2026-10-23', 6), leave(CLOSING, 6)];
  const r = run({ periodMarks: [{ date: '2026-10-23', periods: [1, 2], kind: 'closing', label: '休業式（行事曆）', source: 'ICS' }], absences });
  const of = (date) => r.students[0].absences.find((a) => a.id === `${date}#6`).counted.broad;
  assert.equal(of('2026-10-23'), false);
  assert.equal(of(CLOSING), true, '學期結束日不是休業式時照常上課');
  assert.deepEqual(totals(r), { loose: 30, broad: 30, narrow: 30 });
  // 行事曆標整天：預設不扣上午；下午本來就不列入
  assert.deepEqual(totals(run({ dayMarks: [{ date: CLOSING, type: 'closing', label: '休業式', source: '人工標示' }] })), { loose: 30, broad: 30, narrow: 30 });
});

test('上午到第幾節跟著設定：amLast＝5 時下午從第 6 節起', () => {
  const r = run({ amLast: 5 });
  assert.deepEqual(totals(r), { loose: 31, broad: 31, narrow: 31 });
  assert.deepEqual(r.meta.ceremonies.at(-1), { type: 'closing', date: CLOSING, periods: ['6', '7'], source: 'fixed', noClass: true });
  const data = emptyData();
  data.settings.amLast = 5;
  assert.equal(engineInput(data, { students: [], absences: [] }).amLast, 5);
});

test('舊存檔：讀進來提示一次；新資料不提示', () => {
  const old = emptyData();
  old.dataVersion = 6;
  const d = normalizeData(old);
  assert.equal(d.dataVersion, DATA_VERSION);
  assert.equal(d.settings.weekNotice, true);
  assert.equal(d.settings.closingNotice, undefined);
  assert.equal(normalizeData(emptyData()).settings.weekNotice, undefined);
  // 指定週數的存檔不受零星週改動影響，只提示休業式下午
  const fixed = emptyData();
  fixed.dataVersion = 6;
  Object.assign(fixed.settings, { weekRule: 'count', weekCount: 18 });
  const f = normalizeData(fixed);
  assert.equal(f.settings.weekRule, 'count');
  assert.equal(f.settings.weekNotice, undefined);
  assert.equal(f.settings.closingNotice, true);
});

test('舊存檔（第 10 版）：扣除勾選拿掉休業式、判讀規則開關拿掉，提示一次', () => {
  const old = emptyData();
  old.dataVersion = 10;
  old.settings.modeRules = { narrow: ['holiday', 'closing', 'exam'], broad: ['closing', 'holiday'], loose: [] };
  old.settings.calRules = { closingWholeDay: true, activity: false };
  const d = normalizeData(old);
  assert.deepEqual([d.settings.modeRules.narrow, d.settings.modeRules.broad], [['holiday', 'exam'], ['holiday']]);
  assert.deepEqual(d.settings.calRules, { activity: false });
  assert.equal(d.settings.morningNotice, true);
  assert.equal(normalizeData(emptyData()).settings.morningNotice, undefined);
});

test('扣除節次表：沒有自訂類別時整個「操作」欄隱藏；有自訂類別才顯示，內建列標「內建」', () => {
  const data = demoData();
  const view = () => String(settingsView({ data, rev: 1, ui: {} }, data.classes[0], compute(data, data.classes[0], 1)));
  data.settings.markTypes = {};
  assert.doesNotMatch(view(), /<th>操作<\/th>|內建|td-end/);
  data.settings.markTypes = { fieldtrip: '校外教學' };
  assert.match(view(), /<th>操作<\/th>/);
  assert.match(view(), /內建/);
  assert.match(view(), /data-action="marktype-del" data-type="fieldtrip"/);
});

test('扣除清單：休業式下午不是扣除項目，清單上不列', () => {
  const data = demoData();
  const html = String(schoolDeductions({ data, rev: 1, ui: {} }, data.classes[0]));
  assert.match(html, /休業式/);
  assert.doesNotMatch(html, /沒有課，固定不列|中午以後|data-ref="fixed:/);
});

test('零星週按實際上課日：開學週、休業式週只算有上課的那幾天；休業式在週五也一樣，中午以後不列入', () => {
  // 09/09（三）開學：第 1 週只有週三～五。10/30（五）休業式：第 8 週下午兩節不列入
  const o = { totalBasis: 'credits', weekRule: undefined, subjectSettings: { 地理: { credits: 4 } },
    semester: { startDate: '2026-09-09', endDate: CLOSING }, ceremonies: { opening: false, closing: false } };
  const r = run(o);
  assert.equal(r.meta.weekRule, 'partialActual');
  assert.equal(r.meta.fullWeeks, 7);
  const s = subjectOf(r, '地理');
  assert.deepEqual(s.weekAllotment.map((w) => w.periods), [4, 4, 4, 4, 4, 4, 4, 2]);
  assert.deepEqual(s.totals, { loose: 30, broad: 30, narrow: 30 });
  assert.deepEqual(subjectOf(run({ ...o, weekRule: 'whole' }), '地理').totals.loose, 32);
});
