// 行事曆判讀規則（清單第 17 項，使用者 2026-12-28）與讀取原始行事曆的容錯。全部虛構資料（虛構學校、虛構日期安排）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importCalendar, classifyEvent, normalizeTitle, scopeOf } from '../src/import/calendar.js';
import { applyCalendarRules, calRulesOf, examSeriesName, CAL_RULES, DEFAULT_CAL_RULES } from '../src/calendar-rules.js';
import { emptyData, newClass, marksOf, engineInput, normalizeData, migrationNoteOf, syncCalendar } from '../app/model.js';
import { applyCalendarImport } from '../app/school.js';
import { listEntries, saveEntry, deleteEntry } from '../app/calendar-list.js';
import { computeClass } from '../src/index.js';
import { baseInput, subjectOf } from './fixtures.js';

const SEM = { startDate: '2026-08-31', endDate: '2027-01-20' };
const d8 = (iso) => iso.replaceAll('-', '');
const next = (iso) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
let n = 0;
/** 全天事件（DTEND 不含）；end 省略＝一天 */
const allDay = (summary, start, end = start, uid = `u${++n}`) => ['BEGIN:VEVENT', `UID:${uid}`, `DTSTART;VALUE=DATE:${d8(start)}`, `DTEND;VALUE=DATE:${d8(next(end))}`, `SUMMARY:${summary}`, 'END:VEVENT'];
/** 有時間的事件（UTC，和學校匯出的一樣）；end 給 null＝沒寫結束時間 */
const timed = (summary, date, startUtc, endUtc, uid = `t${++n}`) => ['BEGIN:VEVENT', `UID:${uid}`, `DTSTART:${d8(date)}T${startUtc}00Z`, ...(endUtc ? [`DTEND:${d8(date)}T${endUtc}00Z`] : []), `SUMMARY:${summary}`, 'END:VEVENT'];
const ics = (...events) => ['BEGIN:VCALENDAR', ...events.flat(), 'END:VCALENDAR'].join('\r\n');

// 虛構學期：各年級考試不同步，加上各種原始資料的毛病
const SCHOOL = () => ics(
  allDay('開學日', '2026-08-31'),
  timed('開學典禮', '2026-08-31', '0000', '0100'),                      // 08:00～09:00
  allDay('國慶日補假', '2026-10-09'),
  allDay('教師節', '2026-09-28', '2026-09-28', 'dupA'),
  allDay('教師節', '2026-09-28', '2026-09-28', 'dupB'),                  // 重複匯出（UID 不同）
  timed('颱風停課', '2026-09-15', '0000', null),                         // 沒寫結束時間
  allDay('第一次期中考(Day1/2)', '2026-10-14'),
  allDay('第一次期中考（Day2/2）', '2026-10-15'),                         // 全形括號
  allDay('戶外教學-高一甲', '2026-10-13'),
  allDay('高三學測模擬考', '2026-11-05'),
  timed('高三模擬考(英聽)', '2026-11-06', '0000', '0500'),                // 不是全天的模擬考
  allDay('教育旅行(高二)', '2026-11-10'),
  allDay('教育旅行(高二', '2026-11-11'),                                  // 同一活動拆兩筆，第二筆標題截斷
  allDay('高三第二次期中考', '2026-11-19', '2026-11-20'),
  allDay('校慶運動會(報名制，暫定)', '2026-11-27'),
  allDay('高一二第二次期中考', '2026-12-02', '2026-12-03'),
  allDay('期末考成績登錄截止', '2026-12-18'),
  allDay('高三期末考', '2026-12-21', '2026-12-22'),
  timed('聖誕慶祝會（第六、七節停課）', '2026-12-24', '0500', '0800'),
  allDay('元旦', '2027-01-01'),
  allDay('高一、二期末考(Day1/3)', '2027-01-15'),
  allDay('高一及高二期末考(Day2/3)', '2027-01-18'),
  allDay('高一二期末考【Ｄａｙ3/3】', '2027-01-19'),                       // 全形英數與方括號
  timed('休業式', '2027-01-20', '0000', '0400'),
  allDay('高三第二次期中考', '2025-11-19', '2025-11-20'),                 // 年度寫錯：落在學期外，忽略
  allDay('寒假輔導(第一段)', '2027-01-25', '2027-01-29'),                 // 學期外
);

function school(rules = null) {
  const d = emptyData();
  d.semester = { ...SEM, label: '虛構學期' };
  if (rules) d.settings.calRules = rules;
  d.classes = [['高一甲班', 10], ['高二甲班', 11], ['高三甲班', 12]].map(([name, grade]) => { const c = newClass(name); c.grade = grade; return c; });
  const cal = importCalendar(SCHOOL(), { fallbackSemester: SEM, referenceDate: '2026-12-28', classNames: d.classes.map((c) => c.name) });
  applyCalendarImport(d, cal, { ...SEM });
  return { d, cal };
}
/** 某班某天不計入的節次（行事曆項目）：整天＝1～7 */
function off(d, gradeIdx, date) {
  const m = marksOf(d, d.classes[gradeIdx]);
  const out = new Set();
  const deducts = (t) => ['holiday', 'typhoon', 'exam'].includes(t);
  for (const x of m.dayMarks) if (deducts(x.type) && x.date <= date && date <= (x.endDate ?? x.date)) for (let p = 1; p <= 7; p++) out.add(p);
  for (const x of m.periodMarks) if (deducts(x.kind) && x.date === date) for (const p of x.periods) out.add(p);
  return [...out].sort((a, b) => a - b);
}
const ALL = [1, 2, 3, 4, 5, 6, 7];
const [G1, G2, G3] = [0, 1, 2];

test('預設全開：待確認為零，模擬考、活動、開學典禮都不進待確認', () => {
  const { d } = school();
  assert.deepEqual(d.school.calendar.pending.map((m) => m.label), []);
  assert.deepEqual(CAL_RULES.map((r) => r.key), Object.keys(DEFAULT_CAL_RULES));
  assert.ok(Object.values(calRulesOf(d.settings)).every(Boolean));
  const labels = listEntries(d).map((e) => e.label);
  for (const a of ['開學典禮', '戶外教學-高一甲', '教育旅行(高二)', '校慶運動會(報名制，暫定)', '聖誕慶祝會（第六、七節停課）']) assert.ok(!labels.includes(a), `${a} 不扣`);
  assert.ok(labels.includes('高三學測模擬考') && labels.includes('高三模擬考(英聽)'), '模擬考照常列（扣不扣看類別勾選）');
  assert.ok(!labels.includes('期末考成績登錄截止'), '考試的行政作業照常上課');
});

test('考試只扣有考的年級（年級不同步）', () => {
  const { d } = school();
  // 第二次期中考：高三 11/19～20，高一二 12/2～3
  assert.deepEqual([off(d, G3, '2026-11-19'), off(d, G1, '2026-11-19'), off(d, G2, '2026-11-20')], [ALL, [], []]);
  assert.deepEqual([off(d, G1, '2026-12-02'), off(d, G2, '2026-12-03'), off(d, G3, '2026-12-02')], [ALL, ALL, []]);
  // 期末考：高三 12/21～22 只扣高三
  assert.deepEqual([off(d, G3, '2026-12-21'), off(d, G1, '2026-12-22')], [ALL, []]);
  // 高一二期末考前兩天：高三照常上課
  assert.deepEqual([off(d, G1, '2027-01-15'), off(d, G2, '2027-01-18'), off(d, G3, '2027-01-15'), off(d, G3, '2027-01-18')], [ALL, ALL, [], []]);
  // 最後一天全校中午放學：高一二整天、高三只扣下午 5～7（上午照常，不重複扣）
  assert.deepEqual([off(d, G1, '2027-01-19'), off(d, G2, '2027-01-19'), off(d, G3, '2027-01-19')], [ALL, ALL, [5, 6, 7]]);
  // 第一次期中考全校
  assert.deepEqual([0, 1, 2].map((g) => off(d, g, '2026-10-15')), [ALL, ALL, ALL]);
});

test('休業式上午照常上課：任何算法都不扣休業式類別（下午固定不列入）', () => {
  const { d } = school();
  const i = engineInput(d, d.classes[0]);
  assert.ok(!i.modeRules.narrow.includes('closing') && !i.modeRules.broad.includes('closing'));
  assert.deepEqual(d.settings.modeRules.broad, ['holiday', 'typhoon', 'exam'], '存檔裡的勾選不動');
  // 開學典禮不扣：不自動扣始業式
  assert.equal(i.ceremonies?.opening, false);
});

test('假日、補假、天災：整天扣；沒寫結束時間的颱風停課當整天；重複匯出只算一次', () => {
  const { d, cal } = school();
  assert.deepEqual([off(d, G1, '2026-10-09'), off(d, G3, '2026-09-15')], [ALL, ALL]);
  assert.equal(listEntries(d).filter((e) => e.label === '教師節').length, 1);
  assert.ok(cal.warnings.some((w) => w.code === 'calendar_duplicate_events'));
});

test('學期外（休業式後、年度寫錯）一律忽略', () => {
  const { d, cal } = school();
  assert.ok(!cal.items.some((i) => i.startDate < SEM.startDate || i.startDate > SEM.endDate));
  assert.ok(!listEntries(d).some((e) => e.label.startsWith('寒假輔導')));
  assert.equal(listEntries(d).filter((e) => e.label === '高三第二次期中考').length, 1);
});

test('關掉規則：那類項目回到逐筆待確認；再打開又自動判讀（結果相同）', () => {
  const { d } = school();
  const before = JSON.stringify(marksOf(d, d.classes[2]));
  d.settings.calRules = { activity: false };
  syncCalendar(d);
  const pend = d.school.calendar.pending.map((m) => m.label);
  assert.ok(pend.includes('戶外教學-高一甲') && pend.includes('校慶運動會(報名制，暫定)'), pend.join('、'));
  d.settings.calRules = { finalDismiss: false };
  syncCalendar(d);
  assert.deepEqual(off(d, G3, '2027-01-19'), [], '關掉「沒考的年級扣下午」：高三那天照常');
  d.settings.calRules = {};
  syncCalendar(d);
  assert.equal(d.school.calendar.pending.length, 0);
  assert.equal(JSON.stringify(marksOf(d, d.classes[2])), before);
  syncCalendar(d); syncCalendar(d);
  assert.equal(JSON.stringify(marksOf(d, d.classes[2])), before, '重複套用結果相同');
});

test('全部規則關掉：等於舊做法，逐筆待確認', () => {
  const offAll = Object.fromEntries(CAL_RULES.map((r) => [r.key, false]));
  const { d } = school(offAll);
  const pend = d.school.calendar.pending.map((m) => m.label);
  assert.ok(pend.includes('戶外教學-高一甲'));
  assert.deepEqual(off(d, G3, '2027-01-19'), []);
  assert.ok(!engineInput(d, d.classes[0]).modeRules.broad.includes('closing'));
});

test('使用者改過或採用的項目照使用者的；刪掉「沒考的年級扣下午」那筆不會自己回來', () => {
  const { d } = school();
  const pm = listEntries(d).find((e) => e.label.includes('沒考的年級下午不上課'));
  assert.ok(pm, '規則加的那筆列在清單');
  deleteEntry(d, pm.ref);
  syncCalendar(d);
  assert.ok(!listEntries(d).some((e) => e.label.includes('沒考的年級下午不上課')));
  assert.deepEqual(off(d, G3, '2027-01-19'), []);
});

test('舊存檔（第 9 版）打開時照規則整理一次並提示', () => {
  const d = emptyData();
  d.semester = { ...SEM };
  d.school.calendar = {
    dayMarks: [{ date: '2026-12-21', endDate: '2026-12-22', type: 'exam', label: '高三期末考', grades: [3], source: 'ics:a:2026-12-21' },
      { date: '2027-01-18', endDate: '2027-01-19', type: 'exam', label: '高一二期末考', grades: [1, 2], source: 'ics:b:2027-01-18' }],
    periodMarks: [{ date: '2026-11-25', periods: [5, 6, 7], kind: 'activity', label: '虛構活動', source: 'ics:c:2026-11-25' }],
    pending: [{ date: '2026-10-13', type: 'activity', label: '虛構戶外教學', source: 'ics:d:2026-10-13', reason: '請確認' }],
  };
  const out = normalizeData({ ...JSON.parse(JSON.stringify(d)), dataVersion: 9 });
  assert.deepEqual(migrationNoteOf(out)?.calRules, { activity: 2, exam: 0 });
  assert.equal(out.school.calendar.pending.length, 0);
  assert.ok(out.school.calendar.periodMarks.some((m) => m.ruleOf === 'finalDismiss' && m.date === '2027-01-19' && m.grades.join() === '3'));
});

test('同一節多條規則命中只扣一次（整天考試＋同日逐節考試）', () => {
  const EXAM = { date: '2026-10-14', type: 'exam', label: '期中考', source: 'ics:x:2026-10-14' };
  const one = computeClass({ ...baseInput(), dayMarks: [EXAM] });
  const two = computeClass({ ...baseInput(), dayMarks: [EXAM], periodMarks: [{ date: '2026-10-14', periods: [1, 2, 3], kind: 'exam', label: '期中考', source: 'ics:y:2026-10-14' }] });
  assert.deepEqual(subjectOf(two, '數學').totals, subjectOf(one, '數學').totals);
});

// ───────── 讀取原始資料的容錯與判讀 ─────────
const ev = (summary, extra = {}) => ({ summary, startDate: '2026-11-02', endDate: '2026-11-02', allDay: true, ...extra });

test('標題正規化：全半形、各種括號、破折號與波浪號、看不見的字元', () => {
  assert.equal(normalizeTitle('高一二期末考【Ｄａｙ3/3】'), '高一二期末考(Day3/3)');
  assert.equal(normalizeTitle('第６～７節\u200b停課　（暫定）'), '第6~7節停課 (暫定)');
  assert.equal(normalizeTitle('戶外教學—高一甲'), '戶外教學-高一甲');
});

test('年級範圍：高一二、高一、二、高一及高二、高一至高三、全校', () => {
  const g = (s) => { const r = scopeOf(s).grades; return r ? [...r].sort().join('') : '全'; };
  assert.deepEqual(['高一二期末考', '高一、二期末考', '高一及高二期末考', '高一至高三模擬考', '高三期中考', '全校期末考', '期末考'].map(g), ['12', '12', '12', '123', '3', '全', '全']);
});

test('考試系列：去掉 Day n/m、第幾天、沒收尾的括號後同名', () => {
  const names = ['高一二期末考(Day1/3)', '高一二期末考（第2天）', '高一二期末考【Ｄａｙ3/3】', '高一二期末考(Day3', '高一二期末考'].map(examSeriesName);
  assert.equal(new Set(names).size, 1, names.join('｜'));
});

test('沒寫 Day 的連續考試也能找出最後一天（不靠標題寫「最後一天」）', () => {
  const cal = applyCalendarRules({
    dayMarks: ['2027-01-15', '2027-01-18', '2027-01-19'].map((date) => ({ date, type: 'exam', label: '高一二期末考', grades: [1, 2], source: `ics:e:${date}` })),
    periodMarks: [],
  }, DEFAULT_CAL_RULES);
  const pm = cal.periodMarks.filter((m) => m.ruleOf === 'finalDismiss');
  assert.deepEqual(pm.map((m) => [m.date, m.grades, m.periods]), [['2027-01-19', [3], [5, 6, 7]]]);
});

test('上午到第幾節改了，「沒考的年級扣下午」跟著改', () => {
  const cal = { dayMarks: [{ date: '2027-01-19', type: 'exam', label: '高一二期末考', grades: [1, 2], source: 'ics:e:x' }], periodMarks: [] };
  assert.deepEqual(applyCalendarRules(cal, DEFAULT_CAL_RULES, { amLast: 3 }).periodMarks[0].periods, [4, 5, 6, 7]);
});

test('判讀：截斷的考試標題、模擬考不是全天也不用確認、考試行政作業照常上課、天災只停下午', () => {
  const t = classifyEvent(ev('高三期末'));
  assert.deepEqual([t.decision, t.confidence, t.grades], ['exam', 'high', [3]]);
  const m = classifyEvent(ev('高三模擬考', { allDay: false, startTime: '08:00', endTime: '12:00' }));
  assert.deepEqual([m.decision, m.confidence, m.periods], ['mock', 'high', [1, 2, 3, 4]]);
  assert.equal(classifyEvent(ev('第二次期中考命題截止')).decision, 'ignore');
  assert.equal(classifyEvent(ev('期中考試卷送印')).decision, 'ignore');
  const ty = classifyEvent(ev('豪雨停課', { allDay: false, startTime: '12:30', endTime: '17:00' }));
  assert.deepEqual([ty.decision, ty.confidence, ty.periods], ['typhoon', 'high', [5, 6, 7]]);
  const nt = classifyEvent(ev('颱風停課', { allDay: false, startTime: '08:00', endTime: null }));
  assert.deepEqual([nt.decision, nt.confidence, nt.periods], ['typhoon', 'high', null]);
  assert.equal(classifyEvent(ev('第七節以後停課（晚會）')).decision, 'activity');
});

test('考試年級判不出來才進待確認，並說明原因', () => {
  const cal = importCalendar(ics(allDay('開學日', '2026-08-31'), allDay('休業式', '2027-01-20'), allDay('高三期末考', '2026-12-21'), allDay('期末考', '2026-12-21')), { referenceDate: '2026-12-28' });
  const unclear = cal.reviewItems.find((i) => i.event.summary === '期末考');
  assert.ok(unclear?.gradesUnclear);
  assert.match(unclear.reason, /判斷不出哪些年級/);
  const d = emptyData(); d.semester = { ...SEM };
  applyCalendarImport(d, cal, { ...SEM });
  assert.deepEqual(d.school.calendar.pending.map((p) => p.label), ['期末考'], '規則不會把它自動改成整天扣');
});

test('原始檔案的毛病：結束早於開始、用 DURATION 寫長度、全天事件結束日是隔天', () => {
  const text = ics(
    allDay('開學日', '2026-08-31'), allDay('休業式', '2027-01-20'),
    ['BEGIN:VEVENT', 'UID:r1', 'DTSTART:20261103T000000Z', 'DTEND:20261102T090000Z', 'SUMMARY:颱風停課', 'END:VEVENT'],
    ['BEGIN:VEVENT', 'UID:r2', 'DTSTART:20261104T043000Z', 'DURATION:PT4H30M', 'SUMMARY:颱風停課(下午)', 'END:VEVENT'],
    ['BEGIN:VEVENT', 'UID:r3', 'DTSTART;VALUE=DATE:20261105', 'DTEND;VALUE=DATE:20261106', 'SUMMARY:虛構補假', 'END:VEVENT'],
  );
  const cal = importCalendar(text, { referenceDate: '2026-12-28' });
  const by = (s) => cal.items.find((i) => i.event.summary === s);
  assert.deepEqual([by('颱風停課').decision, by('颱風停課').startDate, by('颱風停課').endDate, by('颱風停課').periods], ['typhoon', '2026-11-03', '2026-11-03', null]);
  assert.ok(cal.warnings.some((w) => w.code === 'ics_end_before_start'));
  assert.deepEqual(by('颱風停課(下午)').periods, [5, 6, 7]);
  assert.deepEqual([by('虛構補假').startDate, by('虛構補假').endDate], ['2026-11-05', '2026-11-05']);
  assert.equal(cal.reviewItems.length, 0);
});
