// 固定行事表（清單第 20 項）：把 src/fixed-events.js 的推算結果接到資料上。
// - 項目定義（刪掉的內建項目、自己新增的項目）存在 settings.fixedItems，開新學期時跟著設定帶過去。
// - 這學期手動填的日期存在 data.fixed.manual；開學日、休業式就是 data.semester 的兩個日期（src 記來源）。
// - 固定表負責對照與提醒（設計稿說明 5）：依規定推算的日期只顯示、不扣；要扣的照行事曆與判讀規則。
// - 手動填的日期（和自訂項目對上的日期）才產生扣除標記，放在 data.school.fixedMarks（每次重算，不手改）；
//   手動填蓋過行事曆時，被蓋掉的行事曆項目記在 fixedMarks.off，不再扣。
// - 高一二期末考最後一天下午：期末考日期確定（行事曆或手動填）而行事曆判讀規則沒扣到時才補扣。
import { BUILTIN_ITEMS, itemsFor, resolveFixed, termOfDate, ruleTermDates, termRange } from '../src/fixed-events.js';
import { eachDay, weekdayOf } from '../src/date.js';

export const emptyFixedSettings = () => ({ removed: [], custom: [] });
const markKey = (m) => `${m.source}|${m.date}`;

/** 這份資料是哪一學期：semester.year/term ＞ 開學日 ＞ 今天 */
export function termOf(data, today = new Date()) {
  const s = data.semester ?? {};
  if (Number.isInteger(s.year) && (s.term === 1 || s.term === 2)) return { year: s.year, term: s.term };
  if (s.startDate) return termOfDate(s.startDate);
  const t = new Date(today.getTime() + 8 * 3600e3).toISOString().slice(0, 10);
  return termOfDate(t);
}

/** 行事曆匯入的全部項目（扣除清單、待確認、被判讀規則拿走的都算） */
export function calendarMarks(data) {
  const cal = data.school?.calendar ?? {};
  return [...(cal.dayMarks ?? []), ...(cal.periodMarks ?? []), ...(cal.pending ?? []), ...(cal.ruled ?? []).map((r) => r.mark).filter(Boolean)];
}

/** 固定行事表的每一列 */
export function fixedRows(data, today = new Date()) {
  const term = termOf(data, today);
  return resolveFixed({
    term, items: itemsFor(data.settings?.fixedItems, term.term), marks: calendarMarks(data),
    semester: data.semester ?? {}, manual: data.fixed?.manual ?? {}, amLast: data.settings?.amLast ?? 4,
  });
}

const inSem = (data, d) => d >= data.semester.startDate && d <= data.semester.endDate;
const TYPE = { day: 'holiday', periods: 'holiday', plus: 'makeup' };
/** 這個固定項目扣節時屬於哪一個不上課類別（設定頁的勾選看這個） */
export const markTypeOfItem = (it) => (it.group === 'exam' ? 'exam' : it.id === 'typhoon' ? 'typhoon' : TYPE[it.deduct] ?? 'holiday');

/**
 * 依固定行事表重算 data.school.fixedMarks。重複呼叫結果相同。
 * 學期已有學年度、學期（開新學期精靈建的）但還沒有開學日、休業式時，先依規定填上。
 */
export function syncFixed(data, today = new Date()) {
  if (!data?.school || !data.semester || !data.settings) return;
  data.settings.fixedItems ??= emptyFixedSettings();
  data.fixed ??= { manual: {} };
  data.fixed.manual ??= {};
  const s = data.semester;
  if (Number.isInteger(s.year) && (s.term === 1 || s.term === 2) && (!s.startDate || !s.endDate)) {
    const r = ruleTermDates({ year: s.year, term: s.term });
    for (const k of ['startDate', 'endDate']) if (!s[k]) { s[k] = r[k]; s.src = { ...(s.src ?? {}), [k]: 'rule' }; }
  }
  const out = { dayMarks: [], periodMarks: [], off: [], ends: {} };
  if (!s.startDate || !s.endDate || s.startDate > s.endDate) { data.school.fixedMarks = out; return; }
  const calPeriods = data.school.calendar?.periodMarks ?? [];
  const rows = fixedRows(data, today);
  for (const r of rows) {
    const it = r.item;
    const src = `fixed:${it.id}`;
    const base = { source: src, label: it.name, fixed: it.id, ...(it.grades ? { grades: [...it.grades] } : {}) };
    if (it.deduct === 'end') { if (r.dates[0]) for (const g of it.grades ?? []) out.ends[g] = r.dates[0]; continue; }
    if (['start', 'end'].includes(it.id) || it.deduct === 'none') continue;
    // 依規定推算只提醒（高一二期末考最後一天下午由行事曆判讀規則扣，規則關掉就不扣）；行事曆有的照行事曆
    if (r.source !== 'manual' && !(it.custom && r.source === 'cal')) continue;
    if (r.source === 'manual' || it.custom) out.off.push(...r.matched);   // 手動填（或自訂項目）蓋過行事曆
    if (it.deduct === 'pm') {
      const ps = r.periods ?? [];
      for (const d of r.dates.filter((x) => inSem(data, x))) {
        // 行事曆的判讀規則已經扣了同一天下午就不重複
        const done = calPeriods.some((m) => m.date === d && ps.every((p) => (m.periods ?? []).includes(p)) && (!m.grades?.length || m.grades.map(Number).includes(3)));
        if (!done && ps.length) out.periodMarks.push({ ...base, date: d, periods: [...ps], kind: 'exam' });
      }
      continue;
    }
    if (it.deduct === 'plus') {
      for (const e of r.entries ?? r.dates.map((date) => ({ date }))) if (inSem(data, e.date)) out.dayMarks.push({ ...base, date: e.date, type: 'makeup', followWeekday: e.followWeekday ?? null });
      continue;
    }
    const type = markTypeOfItem(it);
    const holidayShift = it.holiday && r.on && r.source === 'rule' && r.dates[0] && r.dates[0] !== r.on;
    for (const d of r.dates.filter((x) => inSem(data, x))) {
      const note = r.source === 'manual' ? noteOn(r.entries, d) : '';
      const label = `${holidayShift ? `${it.name}補假` : it.name}${note ? `：${note}` : ''}`;
      if (it.deduct === 'periods' && it.periods?.length) out.periodMarks.push({ ...base, label, date: d, periods: it.periods.map(Number), kind: type });
      else out.dayMarks.push({ ...base, label, date: d, type });
    }
  }
  out.off = [...new Set(out.off)];
  data.school.fixedMarks = out;
}

/** 手動填日期的說明上限（例如颱風名稱；Issue #203） */
export const NOTE_MAX = 40;
/** 手動填的日期裡，涵蓋 date 那一筆的說明（沒有＝空字串） */
export function noteOn(entries, date) {
  const e = (entries ?? []).find((x) => x?.date && (x.endDate ? x.date <= date && date <= x.endDate : x.date === date));
  return String(e?.note ?? '').trim();
}

/** 這一列可以改日期嗎、要填幾個日期 */
export const isRange = (item) => item.group === 'exam' && item.deduct !== 'pm' && item.deduct !== 'end';

/** 改日期（手動填）。開學日、休業式直接改學期日期。dates：[{ date, endDate?, followWeekday?, note? }]；空陣列＝清掉手動填 */
export function setFixedDates(data, id, entries) {
  if (id === 'start' || id === 'end') {
    const k = id === 'start' ? 'startDate' : 'endDate';
    const d = entries[0]?.date ?? '';
    data.semester = { ...data.semester, [k]: d, src: { ...(data.semester.src ?? {}), [k]: d ? 'manual' : 'rule' } };
    return;
  }
  data.fixed ??= { manual: {} };
  const list = entries.filter((e) => e?.date).map((e) => ({ date: e.date, ...(e.endDate && e.endDate > e.date ? { endDate: e.endDate } : {}), ...(e.followWeekday ? { followWeekday: Number(e.followWeekday) } : {}), ...(String(e.note ?? '').trim() ? { note: String(e.note).trim().slice(0, NOTE_MAX) } : {}) }));
  const next = { ...(data.fixed.manual ?? {}) };
  if (list.length) next[id] = list; else delete next[id];
  data.fixed.manual = next;
}

/** 學期卡改開學日、休業式：記成手動填（和固定行事表同一筆） */
export function semesterDateEdited(data, key) {
  if (key !== 'startDate' && key !== 'endDate') return;
  data.semester.src = { ...(data.semester.src ?? {}), [key]: data.semester[key] ? 'manual' : 'rule' };
}

/** 刪掉一個項目：內建的記在 removed（之後每學期都不再出現）、自訂的直接拿掉；這學期手動填的日期一併清掉 */
export function removeFixedItem(data, id) {
  const fx = data.settings.fixedItems ??= emptyFixedSettings();
  if (BUILTIN_ITEMS.some((x) => x.id === id)) fx.removed = [...new Set([...(fx.removed ?? []), id])];
  else fx.custom = (fx.custom ?? []).filter((c) => c.id !== id);
  if (data.fixed?.manual?.[id]) { const { [id]: _, ...rest } = data.fixed.manual; data.fixed.manual = rest; }
}

/** 還原預設項目：只加回刪掉的內建項目，自訂項目與手動填的日期不動 */
export function restoreFixedItems(data) {
  const fx = data.settings.fixedItems ??= emptyFixedSettings();
  const n = (fx.removed ?? []).length;
  fx.removed = [];
  return n;
}

/**
 * 新增固定項目。v：{ name, grades: [1..3], deduct: day|periods|none|plus, periods?, term: [1|2], keywords: '校慶、運動會' }
 * 回傳錯誤訊息；null＝已新增
 */
export function addFixedItem(data, v, makeId) {
  const name = String(v.name ?? '').trim();
  if (!name) return '請填項目名稱';
  const deduct = ['day', 'periods', 'none', 'plus'].includes(v.deduct) ? v.deduct : 'day';
  const periods = deduct === 'periods' ? [...new Set((v.periods ?? []).map(Number).filter((p) => p >= 1 && p <= 7))].sort((a, b) => a - b) : [];
  if (deduct === 'periods' && !periods.length) return '請勾選要扣的節次';
  const term = [...new Set((v.term ?? []).map(Number).filter((t) => t === 1 || t === 2))];
  if (!term.length) return '請選上學期或下學期';
  const grades = [...new Set((v.grades ?? []).map(Number).filter((g) => g >= 1 && g <= 3))].sort();
  const keywords = String(v.keywords ?? name).split(/[、,，\s]+/).map((w) => w.trim()).filter(Boolean);
  const fx = data.settings.fixedItems ??= emptyFixedSettings();
  fx.custom = [...(fx.custom ?? []), { id: makeId('fx'), name, grades: grades.length && grades.length < 3 ? grades : null, deduct, ...(periods.length ? { periods } : {}), term, keywords: keywords.length ? keywords : [name] }];
  return null;
}

/** 某年級的學期最後一天（高三畢業典禮：下學期節數算到這天） */
export function gradeEndDate(data, grade) {
  const d = data.school?.fixedMarks?.ends?.[grade];
  return d && data.semester?.startDate && d >= data.semester.startDate && d < data.semester.endDate ? d : null;
}

export { termRange, eachDay, weekdayOf, markKey };

/**
 * 匯入行事曆後，開學日、休業式記哪個來源：
 * 和檔案裡寫的一樣＝從行事曆讀到；沒變動＝沿用原來的來源（手動填的不被蓋掉）；在匯入預覽改過＝手動填。
 */
export function semesterSrcAfterImport(prev, next, cal) {
  const file = (cal?.semesterCandidates ?? []).find((c) => c.startDate <= next.endDate && next.startDate <= c.endDate)
    ?? (cal?.semesterSource === 'calendar' && cal.semester?.startEvent ? cal.semester : null);
  const src = { ...(prev?.src ?? {}) };
  for (const k of ['startDate', 'endDate']) {
    if (!next[k]) continue;
    const same = prev?.[k] === next[k];
    if (same && src[k] === 'manual') continue;
    if (file?.[k] === next[k]) src[k] = 'cal';
    else if (!same) src[k] = 'manual';
  }
  return src;
}

/** 行事曆裡對上固定行事的項目（扣除清單標「固定行事」用）：source|date */
export function fixedMatchedKeys(data, rows = fixedRows(data)) {
  return new Set(rows.filter((r) => r.source === 'cal' || r.source === 'manual').flatMap((r) => r.matched ?? []));
}
