// 固定行事表（清單第 20 項）：推算規則、比對行事曆、手動填、刪除與還原。全部虛構資料。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  holidaysOfYear, ruleTermDates, lunarNewYear, dragonBoat, midAutumn, qingming,
  resolveFixed, itemsFor, fixedCounts, dateRuns, termOfDate, nextTerm, BUILTIN_ITEMS,
} from '../src/fixed-events.js';
import { emptyData, normalizeData } from '../app/model.js';
import { syncFixed, fixedRows, setFixedDates, removeFixedItem, restoreFixedItems, addFixedItem, semesterSrcAfterImport, fixedMatchedKeys, emptyFixedSettings } from '../app/fixed.js';
import { listEntries } from '../app/calendar-list.js';
import { deductText } from '../app/views/fixedtable.js';

const T1 = { year: 115, term: 1 };
const T2 = { year: 115, term: 2 };
const off = (y, id) => holidaysOfYear(y).get(id).off;
const cal = (date, label, extra = {}) => ({ date, label, type: 'exam', source: `ics:虛構-${label}-${date}`, ...extra });

test('農曆節日與清明：換算表對得上', () => {
  assert.deepEqual([lunarNewYear(2026), dragonBoat(2026), midAutumn(2026), qingming(2026)], ['2026-02-17', '2026-06-19', '2026-09-25', '2026-04-05']);
  assert.deepEqual([lunarNewYear(2027), dragonBoat(2027), midAutumn(2027), qingming(2027)], ['2027-02-06', '2027-06-09', '2027-09-15', '2027-04-05']);
});

test('補假：週六補前一個上班日、週日補後一個上班日', () => {
  assert.deepEqual(off(115, 'h-national'), ['2026-10-09']);   // 10/10 週六
  assert.deepEqual(off(115, 'h-retro'), ['2026-10-26']);      // 10/25 週日
  assert.deepEqual(off(115, 'h-peace'), ['2027-03-01']);      // 2/28 週日
  assert.deepEqual(off(115, 'h-labor'), ['2027-04-30']);      // 5/1 週六
  assert.deepEqual(off(115, 'h-midautumn'), ['2026-09-25']);  // 本來就是上班日
});

test('兒童節與清明：同週末時兩天各自補；春節落在週末的每一天都補在連假後', () => {
  // 115 年 4/4 週六、4/5 週日 → 4/3、4/6
  assert.deepEqual([off(114, 'h-children'), off(114, 'h-tomb')], [['2026-04-03'], ['2026-04-06']]);
  // 116 年 4/4 週日，4/5 清明放假 → 兒童節補 4/6
  assert.deepEqual([off(115, 'h-children'), off(115, 'h-tomb')], [['2027-04-06'], ['2027-04-05']]);
  // 115 年小年夜 2/15 週日 → 補 2/20
  assert.deepEqual(off(114, 'h-spring'), ['2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20']);
});

test('開學日、休業式依規定推算', () => {
  assert.deepEqual(ruleTermDates(T1), { startDate: '2026-08-31', endDate: '2027-01-20' });
  assert.deepEqual(ruleTermDates(T2), { startDate: '2027-02-11', endDate: '2027-06-30' });
  assert.deepEqual(termOfDate('2027-03-01'), T2);
  assert.deepEqual(nextTerm(T2), { year: 116, term: 1 });
});

test('上下學期各自的固定項目：高三下學期兩次定期考、三次模擬考、畢業典禮', () => {
  const t1 = itemsFor(emptyFixedSettings(), 1).map((i) => i.id);
  const t2 = itemsFor(emptyFixedSettings(), 2).map((i) => i.id);
  assert.ok(t1.includes('x1-mid1') && t1.includes('x1-final-pm') && !t1.includes('grad3'));
  assert.ok(t2.includes('grad3') && t2.includes('x2-mid2-3') && !t2.includes('x2-final-3'));
  assert.equal(itemsFor(emptyFixedSettings(), 1).filter((i) => i.group === 'mock').length, 3);   // 第一次模擬考在暑假，不列
  assert.equal(itemsFor(emptyFixedSettings(), 2).filter((i) => i.group === 'mock').length, 3);
});

test('比對行事曆：同一場考試標題寫法不同也算同一場，依年級分列', () => {
  const marks = [
    cal('2026-10-14', '第一次期中考', { endDate: '2026-10-15' }),
    cal('2026-11-19', '高三第二次期中考', { endDate: '2026-11-20', grades: [3] }),
    cal('2026-12-02', '高一二第二次期中考', { endDate: '2026-12-03', grades: [1, 2] }),
    cal('2026-12-21', '高三期末考', { endDate: '2026-12-22', grades: [3] }),
    cal('2027-01-15', '高一、二期末考(Day1/3)', { grades: [1, 2] }),
    cal('2027-01-18', '高一及高二期末考 第2天', { grades: [1, 2] }),
    cal('2027-01-19', '高一二期末考【Day3/3】', { grades: [1, 2] }),
  ];
  const rows = resolveFixed({ term: T1, items: itemsFor(null, 1), marks });
  const by = Object.fromEntries(rows.map((r) => [r.item.id, r]));
  assert.deepEqual(by['x1-mid1'].dates, ['2026-10-14', '2026-10-15']);
  assert.deepEqual(by['x1-mid2-3'].dates, ['2026-11-19', '2026-11-20']);
  assert.deepEqual(by['x1-mid2-12'].dates, ['2026-12-02', '2026-12-03']);
  assert.deepEqual(by['x1-final-12'].dates, ['2027-01-15', '2027-01-18', '2027-01-19']);
  assert.equal(by['x1-final-12'].source, 'cal');
  assert.deepEqual([by['x1-final-pm'].source, by['x1-final-pm'].dates], ['rule', ['2027-01-19']]);
  assert.equal(by['m1-2'].source, 'miss');
  assert.equal(dateRuns(by['x1-final-12'].dates).length, 2);   // 1/15、1/18～1/19
});

test('沒匯入行事曆：考試缺日期，國定假日依規定推算；停課日、補行上課日待確認', () => {
  const rows = resolveFixed({ term: T1, items: itemsFor(null, 1), marks: [] });
  const c = fixedCounts(rows);
  assert.equal(rows.find((r) => r.item.id === 'h-national').source, 'rule');
  assert.ok(rows.filter((r) => r.item.group === 'exam').every((r) => r.source === 'miss'));
  assert.equal(c.unsure, 2);
  assert.equal(c.missing, rows.filter((r) => r.source === 'miss').length);
});

function school() {
  const d = emptyData();
  d.semester = { startDate: '2026-08-31', endDate: '2027-01-20', label: '虛構學期' };
  d.school.calendar = { dayMarks: [cal('2026-10-14', '第一次期中考', { endDate: '2026-10-15' })], periodMarks: [], pending: [], ruled: [] };
  return normalizeData(d);
}

test('手動填的日期優先、會扣節；被蓋過的行事曆那筆不再扣也不列', () => {
  const d = school();
  setFixedDates(d, 'x1-mid1', [{ date: '2026-10-21', endDate: '2026-10-22' }]);
  syncFixed(d);
  const row = fixedRows(d).find((r) => r.item.id === 'x1-mid1');
  assert.deepEqual([row.source, row.dates], ['manual', ['2026-10-21', '2026-10-22']]);
  const days = d.school.fixedMarks.dayMarks.filter((m) => m.fixed === 'x1-mid1').map((m) => m.date);
  assert.deepEqual(days, ['2026-10-21', '2026-10-22']);
  const labels = listEntries(d).map((e) => `${e.label}|${e.date}`);
  assert.ok(!labels.includes('第一次期中考|2026-10-14'), '行事曆那筆被手動日期蓋過');
  assert.ok(listEntries(d).some((e) => e.ref?.store === 'fixed' && e.date === '2026-10-21'));
  // 清掉手動填：回到行事曆的日期
  setFixedDates(d, 'x1-mid1', []);
  syncFixed(d);
  assert.equal(fixedRows(d).find((r) => r.item.id === 'x1-mid1').source, 'cal');
  assert.ok(fixedMatchedKeys(d).size > 0);
});

test('依規定推算只提醒、不扣節', () => {
  const d = school();
  assert.ok(!d.school.fixedMarks.dayMarks.some((m) => m.fixed === 'h-national'));
});

test('刪除內建項目以後每學期都不列；還原只加回內建項目', () => {
  const d = school();
  removeFixedItem(d, 'm1-3');
  assert.ok(!fixedRows(d).some((r) => r.item.id === 'm1-3'));
  assert.equal(addFixedItem(d, { name: '虛構運動會', grades: [1, 2, 3], deduct: 'day', term: [1], keywords: '運動會' }, () => 'fx-1'), null);
  assert.ok(fixedRows(d).some((r) => r.item.id === 'fx-1'));
  assert.equal(restoreFixedItems(d), 1);
  assert.ok(fixedRows(d).some((r) => r.item.id === 'm1-3'));
  assert.ok(fixedRows(d).some((r) => r.item.id === 'fx-1'), '自己新增的不受影響');
  assert.equal(addFixedItem(d, { name: '', term: [1] }, () => 'x'), '請填項目名稱');
  assert.ok(BUILTIN_ITEMS.length > 20);
});

test('匯入行事曆後開學日、休業式的來源：檔案裡有就是「從行事曆讀到」，手動填的不變', () => {
  const file = { semesterSource: 'calendar', semesterCandidates: [{ startDate: '2026-08-31', endDate: '2027-01-20' }] };
  assert.deepEqual(semesterSrcAfterImport({}, { startDate: '2026-08-31', endDate: '2027-01-20' }, file), { startDate: 'cal', endDate: 'cal' });
  const prev = { startDate: '2026-09-01', endDate: '2027-01-20', src: { startDate: 'manual' } };
  assert.deepEqual(semesterSrcAfterImport(prev, { startDate: '2026-09-01', endDate: '2027-01-20' }, file), { startDate: 'manual', endDate: 'cal' });
});

test('扣節欄跟著正式算法：不扣的列寫「不扣」，休業式下午兩種算法都扣', () => {
  const d = school();
  const text = () => {
    syncFixed(d);
    const rows = fixedRows(d);
    return Object.fromEntries(['h-national', 'x1-mid1', 'typhoon', 'makeup', 'end', 'start', 'm1-2'].map((id) => [id,
      String(deductText(rows.find((r) => r.item.id === id), d)).replace(/<[^>]*>/g, '')]));
  };
  assert.deepEqual(text(), { 'h-national': '1～7', 'x1-mid1': '1～7', typhoon: '1～7', makeup: '加 1 天', end: '5～7', start: '不扣', 'm1-2': '不扣' });
  d.settings.officialMode = 'loose';
  assert.deepEqual(text(), { 'h-national': '不扣', 'x1-mid1': '不扣', typhoon: '不扣', makeup: '不加', end: '5～7', start: '不扣', 'm1-2': '不扣' });
  // 到校都算取消勾選某一類，那一類的列也寫「不扣」
  d.settings.officialMode = 'broad';
  d.settings.modeRules.broad = ['typhoon', 'exam'];
  assert.deepEqual([text()['h-national'], text()['x1-mid1'], text().typhoon], ['不扣', '1～7', '1～7']);
});
