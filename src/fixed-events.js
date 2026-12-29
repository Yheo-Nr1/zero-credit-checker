// 固定行事表（清單第 20 項，使用者 2026-12-28 核准設計稿）：每學期一定會有的行事。
// 通案規則：
// - 學年度 8/1～7/31；第一學期 8/1～1/31、第二學期 2/1～7/31。
// - 開學日：上學期 8/30（含）以後第一個上課日、下學期 2/11（含）以後第一個上課日。
// - 休業式：上學期 1/20（含）以前最後一個上課日、下學期 6/30（含）以前最後一個上課日。
// - 國定假日依《紀念日及節日實施條例》（114/5/28）；中秋、端午、春節查內建農曆表，清明依節氣公式。
// - 補假：逢週六補前一個上班日、逢週日補後一個上班日；兒童節與清明同日時前一日放假，逢週四改後一日。
// - 對行事曆：依名稱關鍵字（不是單一學校的寫法）與日期遠近對上；考試依「期中／期末」與年級，照日期先後排第幾次。
// - 日期來源優先順序：手動填 ＞ 從行事曆讀到 ＞ 依規定推算。
import { addDays, eachDay, toDayNumber, fromDayNumber, weekdayOf } from './date.js';
import { normalizeTitle } from './import/calendar.js';

// ---------- 學年度、學期 ----------
const ROC = 1911;
/** 日期 → { year: 民國學年度, term: 1|2 }（8/1～1/31 上學期、2/1～7/31 下學期） */
export function termOfDate(iso) {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  if (m >= 8) return { year: y - ROC, term: 1 };
  if (m === 1) return { year: y - ROC - 1, term: 1 };
  return { year: y - ROC - 1, term: 2 };
}
/** 學年度＋學期 → 這學期的西元起訖範圍（8/1～1/31 或 2/1～7/31） */
export function termRange({ year, term }) {
  const y = year + ROC;
  return term === 1 ? { from: `${y}-08-01`, to: `${y + 1}-01-31` } : { from: `${y + 1}-02-01`, to: `${y + 1}-07-31` };
}
export const termKey = ({ year, term }) => `${year}-${term}`;
export const termName = ({ year, term }) => `${year} 學年度第${term === 1 ? '一' : '二'}學期`;
export function parseTermKey(key) {
  const m = /^(\d{2,3})-([12])$/.exec(String(key ?? ''));
  return m ? { year: Number(m[1]), term: Number(m[2]) } : null;
}
/** 下一個學期 */
export const nextTerm = ({ year, term }) => (term === 1 ? { year, term: 2 } : { year: year + 1, term: 1 });

// ---------- 農曆、節氣 ----------
// 1990～2100 年每年三個日期（MMDD）：農曆正月初一、五月初五、八月十五（不含閏月）。由 scripts/gen-lunar.mjs 產生（ICU 判斷月份、朔日時刻重算初一）。
const LUNAR_FROM = 1990;
const LUNAR = '012705281003021506160922020406050911012306240930021006130920013106020909021906200927020706090916012805301005021606180924020506060912012406251001021206150921020106040911012206220928020906110918012905311006021806190925020706080914012605281003021406160922020306060912012306230930021006120919013106020908021906200927020806090915012805301004021606180924020506070913012506251001021206140921020106030910012206220929021006100917012905311006021706190925020606090915012605281003021306160922020306050912012306241001021106120919013106010908021906200927020806100916012805301004021506180924020406070913012405271002021206140920020106030910012206220928021006110917013005311005021706190925020606080915012605291004021406150922020206040911012306230930021106130919020106010907021906200926020806100916012805301005021506170924020406060913012406251002021206140921020206030909012106220928020906110917012906011006021706190925020506080915012605281003021406160923020306040911012306230929021106130919013106020908021906200926020706100916012705301005021506170924020506060912012406241001021206140920020206040910012206220928020906110917012906011006021706190926020606070914012605271003021406150922020306050911012406230929021006130918013006020908021806210927020706090916012705291005021506170924020506060913012506240930021206140920020106040909012106230929020906120918';
function lunarMd(y, k) {
  const i = (y - LUNAR_FROM) * 12 + k * 4;
  if (y < LUNAR_FROM || i + 4 > LUNAR.length) return null;
  return `${y}-${LUNAR.slice(i, i + 2)}-${LUNAR.slice(i + 2, i + 4)}`;
}
export const lunarNewYear = (y) => lunarMd(y, 0);
export const dragonBoat = (y) => lunarMd(y, 1);
export const midAutumn = (y) => lunarMd(y, 2);
/** 清明（節氣）：21 世紀公式 [Y×0.2422＋4.81]－[Y/4]（Y＝年份後兩位） */
export function qingming(y) {
  const yy = y % 100;
  const c = y >= 2000 ? 4.81 : 5.59;
  const d = Math.floor(yy * 0.2422 + c) - Math.floor(yy / 4);
  return `${y}-04-${String(d).padStart(2, '0')}`;
}

// ---------- 國定假日與補假 ----------
const at = (y, md) => `${y}-${md}`;
/** 一學年度（例：115）內兩個學期的國定假日（原本日期，還沒補假） */
export const HOLIDAYS = Object.freeze([
  { id: 'h-midautumn', term: 1, name: '中秋節', words: /中秋/, on: (y) => midAutumn(y) },
  { id: 'h-teacher', term: 1, name: '教師節', words: /教師節|孔子誕辰/, on: (y) => at(y, '09-28') },
  { id: 'h-national', term: 1, name: '國慶日', words: /國慶|雙十/, on: (y) => at(y, '10-10') },
  { id: 'h-retro', term: 1, name: '臺灣光復暨金門古寧頭大捷紀念日', words: /光復|古寧頭/, on: (y) => at(y, '10-25') },
  { id: 'h-const', term: 1, name: '行憲紀念日', words: /行憲/, on: (y) => at(y, '12-25') },
  { id: 'h-newyear', term: 1, name: '元旦', words: /元旦|開國紀念|中華民國開國/, on: (y) => at(y + 1, '01-01') },
  { id: 'h-spring', term: 2, name: '春節', words: /春節|除夕|小年夜|農曆(?:新)?年|初[一二三]/, span: true, on: (y) => lunarNewYear(y + 1) },
  { id: 'h-peace', term: 2, name: '和平紀念日', words: /和平紀念|二二八|228/, on: (y) => at(y + 1, '02-28') },
  { id: 'h-children', term: 2, name: '兒童節', words: /兒童節/, on: (y) => at(y + 1, '04-04') },
  { id: 'h-tomb', term: 2, name: '清明節', words: /清明|民族掃墓/, on: (y) => qingming(y + 1) },
  { id: 'h-labor', term: 2, name: '勞動節', words: /勞動節|勞工節|五一/, on: (y) => at(y + 1, '05-01') },
  { id: 'h-dragon', term: 2, name: '端午節', words: /端午/, on: (y) => dragonBoat(y + 1) },
]);

const isWeekend = (iso) => weekdayOf(iso) >= 6;

/**
 * 一學年度的國定假日放假日（含補假）。回傳 Map(id → { on: 原日期, off: [放假的上班日] })。
 * 春節放小年夜～初三（除夕前一日～初三）共五天，落在週末的補在連假之後的上班日。
 */
export function holidaysOfYear(year) {
  const y = year + ROC;
  const out = new Map();
  const fixed = new Set();   // 本來就落在上班日的假日
  const shiftList = [];
  const put = (id, on, days) => { out.set(id, { on, off: [] }); for (const d of days) (isWeekend(d) ? shiftList.push({ id, d }) : (fixed.add(d), out.get(id).off.push(d))); };
  for (const h of HOLIDAYS) {
    const on = h.on(y);
    if (!on) continue;
    if (h.id === 'h-spring') {
      // 小年夜、除夕、初一～初三；落在週末的都補在連假之後的上班日（115 年小年夜逢週日，補 2/20）
      const days = [-2, -1, 0, 1, 2].map((k) => addDays(on, k));
      out.set(h.id, { on: days[0], off: [] });
      for (const d of days) {
        if (!isWeekend(d)) { fixed.add(d); out.get(h.id).off.push(d); } else shiftList.push({ id: h.id, d, forward: true });
      }
      continue;
    }
    put(h.id, on, [on]);
  }
  // 兒童節與清明同日：清明那天改放前一日；兒童節逢週四改放後一日
  const kid = out.get('h-children');
  const tomb = out.get('h-tomb');
  if (kid && tomb && kid.on === tomb.on) {
    const extra = weekdayOf(kid.on) === 4 ? addDays(kid.on, 1) : addDays(kid.on, -1);
    const idx = shiftList.findIndex((s) => s.id === 'h-tomb');
    if (idx >= 0) shiftList.splice(idx, 1);
    fixed.delete(kid.on);
    tomb.off = [];
    if (isWeekend(extra)) shiftList.push({ id: 'h-tomb', d: extra });
    else { fixed.add(extra); tomb.off.push(extra); }
    if (!isWeekend(kid.on)) fixed.add(kid.on);
  }
  // 補假：週六往前、週日往後找沒有放假的上班日
  const taken = new Set(fixed);
  shiftList.sort((a, b) => a.d.localeCompare(b.d));
  for (const s of shiftList) {
    const step = s.forward || weekdayOf(s.d) === 7 ? 1 : -1;
    let d = addDays(s.d, step);
    while (isWeekend(d) || taken.has(d)) d = addDays(d, step);
    taken.add(d);
    out.get(s.id).off.push(d);
  }
  for (const v of out.values()) v.off.sort();
  return out;
}

/** 這天是不是上課日（週一～週五、不是國定假日或補假） */
function schoolDayChecker(year) {
  const off = new Set();
  for (const y of [year - 1, year, year + 1]) for (const v of holidaysOfYear(y).values()) for (const d of v.off) off.add(d);
  return (iso) => !isWeekend(iso) && !off.has(iso);
}

/** 依規定推算開學日、休業式 */
export function ruleTermDates({ year, term }) {
  const y = year + ROC;
  const school = schoolDayChecker(year);
  let start = term === 1 ? `${y}-08-30` : `${y + 1}-02-11`;
  while (!school(start)) start = addDays(start, 1);
  let end = term === 1 ? `${y + 1}-01-20` : `${y + 1}-06-30`;
  while (!school(end)) end = addDays(end, -1);
  return { startDate: start, endDate: end };
}

// ---------- 內建項目 ----------
// deduct：day 整天、periods 指定節次、none 不扣、plus 加 1 天（補行上課）、end 這個年級節數算到這天
const T1 = [1];
const T2 = [2];
const ALL = [1, 2];
const exam = (id, term, name, grades, kind, n) => ({ id, group: 'exam', term: [term], name, grades, deduct: 'day', exam: { kind, n } });
const mock = (id, term, name, n) => ({ id, group: 'mock', term: [term], name, grades: [3], deduct: 'none', mock: n });
export const BUILTIN_ITEMS = Object.freeze([
  { id: 'start', group: 'term', term: ALL, name: '開學日', grades: null, deduct: 'none' },
  { id: 'end', group: 'term', term: ALL, name: '休業式', grades: null, deduct: 'pm' },
  ...HOLIDAYS.map((h) => ({ id: h.id, group: 'holiday', term: [h.term], name: h.name, grades: null, deduct: 'day', holiday: true })),
  exam('x1-mid1', 1, '第一次期中考', [1, 2, 3], 'mid', 1),
  exam('x1-mid2-12', 1, '第二次期中考', [1, 2], 'mid', 2),
  exam('x1-mid2-3', 1, '第二次期中考', [3], 'mid', 2),
  exam('x1-final-12', 1, '期末考', [1, 2], 'final', 1),
  exam('x1-final-3', 1, '期末考', [3], 'final', 1),
  { id: 'x1-final-pm', group: 'exam', term: T1, name: '高一二期末考最後一天下午', grades: [3], deduct: 'pm', from: 'x1-final-12' },
  exam('x2-mid1-12', 2, '第一次期中考', [1, 2], 'mid', 1),
  exam('x2-mid2-12', 2, '第二次期中考', [1, 2], 'mid', 2),
  exam('x2-final-12', 2, '期末考', [1, 2], 'final', 1),
  exam('x2-mid1-3', 2, '第一次期中考', [3], 'mid', 1),
  exam('x2-mid2-3', 2, '第二次期中考', [3], 'mid', 2),
  mock('m1-2', 1, '第二次模擬考', 1),
  mock('m1-3', 1, '第三次模擬考', 2),
  mock('m1-4', 1, '第四次模擬考', 3),
  mock('m2-5', 2, '第五次模擬考', 1),
  mock('m2-6', 2, '第六次模擬考', 2),
  mock('m2-7', 2, '第七次模擬考', 3),
  { id: 'grad3', group: 'exam', term: T2, name: '高三畢業典禮', grades: [3], deduct: 'end', words: /畢業典禮/ },
  { id: 'typhoon', group: 'user', term: ALL, name: '停課日（颱風、天災）', grades: null, deduct: 'day', user: true },
  { id: 'makeup', group: 'user', term: ALL, name: '補行上課日', grades: null, deduct: 'plus', user: true },
].map((x) => Object.freeze(x)));
export const BUILTIN_IDS = Object.freeze(BUILTIN_ITEMS.map((x) => x.id));

export const GROUPS = Object.freeze([
  { key: 'term', name: '學期', note: '' },
  { key: 'holiday', name: '國定假日', note: '逢週六補前一個上班日、逢週日補後一個上班日' },
  { key: 'exam', name: '定期考', note: '' },
  { key: 'mock', name: '模擬考', note: '不扣節，只確認有沒有讀到；第一次模擬考在暑假，不列' },
  { key: 'custom', name: '自訂項目', note: '你新增的項目，之後每學期都會列出來' },
  { key: 'user', name: '使用者自填', note: '日期無法預先知道；有就加，沒有按「本學期沒有」' },
]);

/** 這學期要列的項目：內建（扣掉刪除的）＋自訂 */
export function itemsFor(fixedSettings, term) {
  const removed = new Set(fixedSettings?.removed ?? []);
  const custom = (fixedSettings?.custom ?? []).map((c) => ({ ...c, group: 'custom', custom: true, term: c.term?.length ? c.term.map(Number) : ALL }));
  return [...BUILTIN_ITEMS.filter((x) => !removed.has(x.id)), ...custom].filter((x) => x.term.includes(term));
}

// ---------- 對行事曆 ----------
const typeOf = (m) => m.type ?? m.kind;
const datesOf = (m) => (m.endDate && m.endDate > m.date ? eachDay(m.date, m.endDate) : [m.date]).filter((d) => !isWeekend(d));
const gradesHit = (m, grades) => !grades || !m.grades?.length || m.grades.map(Number).some((g) => grades.includes(g));
const MID = /期中|段考|定期(?:考|評量)/;
const FINAL = /期末/;
const MOCK = /模擬考|模考|學測模|統測模|複習考/;
/** 年級組合：沒寫年級或三個年級都有＝全校 */
const gradeKey = (grades) => (!grades?.length || [1, 2, 3].every((g) => grades.map(Number).includes(g)) ? 'all' : [...new Set(grades.map(Number))].sort().join(','));
const NEAR = 5;   // 同一場考試的兩天最多隔幾天（週五考到下週一＝3 天）
// 手動填的停課日會取代同一天的這些行事（使用者 2026-12-29）：天災停課類別，或標題寫颱風、地震、豪雨的
const DISASTER = /颱風|地震|豪雨/;
const gap = (a, b) => toDayNumber(b) - toDayNumber(a);

/**
 * 考試、模擬考分成一場一場：同一個年級組合、日期相連（中間只隔週末或假日）的算同一場。
 * 不看標題寫法（「高一、二期末考」「高一及高二期末考」是同一場），照第一天排序。
 */
function seriesOf(marks) {
  const byGrade = new Map();
  for (const m of marks) {
    const k = gradeKey(m.grades);
    if (!byGrade.has(k)) byGrade.set(k, []);
    byGrade.get(k).push(m);
  }
  const out = [];
  for (const [k, list] of byGrade) {
    const items = list.map((m) => ({ m, dates: datesOf(m) })).filter((x) => x.dates.length).sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
    let cur = null;
    for (const x of items) {
      if (cur && gap(cur.dates.at(-1), x.dates[0]) <= NEAR) { cur.marks.push(x.m); cur.dates = [...new Set([...cur.dates, ...x.dates])].sort(); continue; }
      cur = { grades: k === 'all' ? null : k.split(',').map(Number), marks: [x.m], dates: [...x.dates] };
      out.push(cur);
    }
  }
  return out.sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
}

/** 適用這些年級的第 n 場：不同年級分開寫但同幾天考的（高三期中考、高一二期中考同一週）算同一場 */
function nthSitting(series, grades, n) {
  const hit = series.filter((s) => gradesHit({ grades: s.grades }, grades));
  const sittings = [];
  for (const s of hit) {
    const last = sittings.at(-1);
    if (last && s.grades && last.grades && !last.grades.some((g) => s.grades.includes(g)) && gap(last.dates.at(-1), s.dates[0]) <= NEAR && gap(last.dates[0], s.dates[0]) >= 0) {
      last.marks.push(...s.marks); last.dates = [...new Set([...last.dates, ...s.dates])].sort(); last.grades = [...new Set([...last.grades, ...s.grades])];
      continue;
    }
    sittings.push({ ...s, marks: [...s.marks], dates: [...s.dates], grades: s.grades ? [...s.grades] : null });
  }
  return sittings[n - 1] ?? null;
}

/**
 * 計算固定行事表每一列。
 * @param {object} p
 * @param {{year:number, term:number}} p.term
 * @param {object[]} p.items itemsFor(...)
 * @param {object[]} p.marks 行事曆匯入的全部項目（扣除清單、待確認、被判讀規則拿走的都算），要有 source
 * @param {object} p.semester { startDate, endDate, src: { startDate, endDate } }
 * @param {object} p.manual { [id]: [{ date, endDate?, followWeekday? }] }
 * @param {number} p.amLast 上午到第幾節
 * 回傳 [{ item, source: manual|cal|rule|miss|none, dates: [iso], on?: 原日期, matched: [markKey], periods? }]
 */
export function resolveFixed({ term, items, marks = [], semester = {}, manual = {}, amLast = 4 }) {
  const range = termRange(term);
  const inTerm = (d) => d >= range.from && d <= range.to;
  const cal = marks.filter((m) => String(m.source ?? '').startsWith('ics:') && m.date && inTerm(m.date));
  const key = (m) => `${m.source}|${m.date}`;
  const hol = holidaysOfYear(term.year);
  const rule = ruleTermDates(term);
  const examMarks = cal.filter((m) => typeOf(m) === 'exam');
  const mids = seriesOf(examMarks.filter((m) => MID.test(m.label ?? '') && !FINAL.test(m.label ?? '')));
  const finals = seriesOf(examMarks.filter((m) => FINAL.test(m.label ?? '')));
  const mocks = seriesOf(cal.filter((m) => typeOf(m) === 'mock' || (MOCK.test(m.label ?? '') && typeOf(m) !== 'exam')));
  const rows = [];
  const byId = new Map();
  const add = (r) => { rows.push(r); byId.set(r.item.id, r); };
  const own = (id) => (manual[id] ?? []).filter((x) => x?.date);
  for (const item of items) {
    const hand = own(item.id);
    const base = { item, dates: [], matched: [] };
    if (item.id === 'start' || item.id === 'end') {
      const k = item.id === 'start' ? 'startDate' : 'endDate';
      const d = semester[k];
      const src = semester.src?.[k];
      // 休業式上午照常上課，只有下午不列入
      const extra = item.id === 'end' ? { periods: Array.from({ length: Math.max(0, 7 - amLast) }, (_, i) => amLast + 1 + i) } : {};
      add(d ? { ...base, ...extra, dates: [d], source: src === 'manual' ? 'manual' : src === 'cal' ? 'cal' : 'rule' }
        : { ...base, ...extra, dates: [rule[k]], source: 'rule' });
      continue;
    }
    if (item.user) {
      const found = item.id === 'typhoon' ? cal.filter((m) => typeOf(m) === 'typhoon') : cal.filter((m) => typeOf(m) === 'makeup');
      // 停課日可以填連續多天（「到」那一欄）：每一天都扣，週末不算；補行上課日一筆一天
      const span = (x) => (item.id === 'typhoon' && x.endDate && x.endDate > x.date ? eachDay(x.date, x.endDate).filter((d) => !isWeekend(d)) : [x.date]);
      if (hand.length) {
        const dates = [...new Set(hand.flatMap(span))].sort();
        const days = new Set(dates);
        // 停課日：同一天的天災停課或標題寫颱風、地震、豪雨的行事改由手動這一筆代表（整段都在手動日期內才算，同天其他事項照列）
        const covered = item.id !== 'typhoon' ? [] : cal.filter((m) => typeOf(m) !== 'makeup' && (typeOf(m) === 'typhoon' || DISASTER.test(m.label ?? ''))
          && datesOf(m).length && datesOf(m).every((x) => days.has(x)));
        add({ ...base, source: 'manual', dates, entries: hand, matched: covered.map(key) });
      }
      else if (found.length) add({ ...base, source: 'cal', dates: [...new Set(found.flatMap((m) => (typeOf(m) === 'makeup' ? [m.date] : datesOf(m))))].sort(), matched: found.map(key) });
      else add({ ...base, source: 'none' });
      continue;
    }
    if (item.holiday) {
      const h = hol.get(item.id);
      const def = HOLIDAYS.find((x) => x.id === item.id);
      const on = h?.on ?? null;
      const near = (m) => on && Math.abs(toDayNumber(m.date) - toDayNumber(on)) <= 10;
      // 名稱有關鍵字、日期在附近；或放假日那天就有一筆假日
      const found = cal.filter((m) => near(m) && ['holiday', 'typhoon'].includes(typeOf(m)) && (def.words.test(normalizeTitle(m.label ?? '')) || (h.off.includes(m.date))));
      if (hand.length) add({ ...base, source: 'manual', on, dates: [...new Set(hand.flatMap((x) => (x.endDate ? eachDay(x.date, x.endDate) : [x.date])))].sort(), entries: hand, matched: found.map(key) });
      else if (found.length) add({ ...base, source: 'cal', on, dates: [...new Set(found.flatMap(datesOf))].sort(), matched: found.map(key) });
      else if (h) add({ ...base, source: 'rule', on, dates: h.off });
      else add({ ...base, source: 'miss' });
      continue;
    }
    let found = [];
    if (item.exam) {
      const s = nthSitting(item.exam.kind === 'final' ? finals : mids, item.grades, item.exam.n);
      if (s) found = s.marks.filter((m) => gradesHit(m, item.grades));
    } else if (item.mock) {
      const s = nthSitting(mocks, item.grades, item.mock);
      if (s) found = s.marks;
    } else if (item.words || item.keywords?.length) {
      const re = item.words ?? new RegExp(item.keywords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'));
      const all = [...marks].filter((m) => m.date && inTerm(m.date) && String(m.source ?? '').startsWith('ics:'));
      found = all.filter((m) => re.test(normalizeTitle(m.label ?? '')) && gradesHit(m, item.grades));
    }
    if (item.from) {
      // 由另一列推出來的（高一二期末考最後一天下午）：手動填＞依那一列推算
      const src = byId.get(item.from);
      const last = src?.dates.at(-1);
      const pm = Array.from({ length: Math.max(0, 7 - amLast) }, (_, i) => amLast + 1 + i);
      if (hand.length) add({ ...base, source: 'manual', dates: hand.map((x) => x.date).sort(), entries: hand, periods: pm });
      else if (last) add({ ...base, source: 'rule', dates: [last], periods: pm });
      else add({ ...base, source: 'miss', periods: pm });
      continue;
    }
    const dates = [...new Set(found.flatMap(datesOf))].sort();
    if (hand.length) add({ ...base, source: 'manual', dates: [...new Set(hand.flatMap((x) => (x.endDate ? eachDay(x.date, x.endDate).filter((d) => !isWeekend(d)) : [x.date])))].sort(), entries: hand, matched: found.map(key) });
    else if (dates.length) add({ ...base, source: 'cal', dates, matched: found.map(key) });
    else add({ ...base, source: 'miss' });
  }
  return rows;
}

/** 表上的計數：全部、已填、缺日期、待確認有沒有（使用者自填還沒有日期的） */
export function fixedCounts(rows) {
  const n = (f) => rows.filter(f).length;
  return { all: rows.length, filled: n((r) => r.dates.length), missing: n((r) => r.source === 'miss'), unsure: n((r) => r.source === 'none') };
}

/** 日期顯示用：連續上課日寫成「起～迄」，不連續用頓號 */
export function dateRuns(dates) {
  const runs = [];
  for (const d of [...dates].sort()) {
    const last = runs.at(-1);
    if (last) {
      // 中間只隔週末也算連續
      let n = addDays(last.to, 1);
      while (isWeekend(n) && n < d) n = addDays(n, 1);
      if (n === d && toDayNumber(d) - toDayNumber(last.to) <= 1) { last.to = d; continue; }
    }
    runs.push({ from: d, to: d });
  }
  return runs;
}
export { fromDayNumber };
