// 有學分的課：排除法（使用者 2026-12-28）。程式沒有 AI，只能憑簡單、可預測的規則：
// 第 8、9 節不計入；課名含「彈性」「充實」「自主學習」（以及社團、自治、輔導、課後）不算；只排在「不算學分的時段」（預設週三第 6、7 節）的課不算；其餘都算。
// 規則對不對，靠「每班每週有學分節數＝年級標準」檢查；對不上時由老師把單一課名標成算或不算（subjectSettings[課名].credited）。
import { DEFAULT_NON_CREDIT_KEYWORDS, DEFAULT_NON_CREDIT_SLOTS, DEFAULT_COUNTED_PERIODS } from './constants.js';
import { periodKey } from './schedule.js';

/** 規則：keywords 課名關鍵字、slots 不算學分的時段 [{ weekday, periods }] */
export function creditRulesOf(rules) {
  const words = Array.isArray(rules?.keywords) ? rules.keywords.map((k) => String(k).trim()).filter(Boolean) : [...DEFAULT_NON_CREDIT_KEYWORDS];
  const slots = Array.isArray(rules?.slots) ? rules.slots.filter((s) => Number.isInteger(Number(s?.weekday)) && Array.isArray(s?.periods))
    .map((s) => ({ weekday: Number(s.weekday), periods: s.periods.map(periodKey) })) : DEFAULT_NON_CREDIT_SLOTS.map((s) => ({ weekday: s.weekday, periods: [...s.periods] }));
  return { keywords: words, slots };
}

/** 這一格（星期、節次）是不是不算學分的時段 */
export const inNonCreditSlot = (rules, weekday, period) => rules.slots.some((s) => s.weekday === Number(weekday) && s.periods.includes(periodKey(period)));

const namesOf = (cell) => (cell?.odd !== undefined || cell?.even !== undefined ? [cell.odd?.subject, cell.even?.subject] : [cell?.subject]).map((x) => String(x ?? '').trim()).filter(Boolean);

/**
 * 只排在不算學分時段的課名（各課表版本合起來看；計入節次以外的格子不看）。
 * 同一課名也排在別的時段 → 不在這裡，照算（年級標準檢查會指出多算）。
 * @returns {Set<string>}
 */
export function slotOnlySubjects(versions = [], rules = creditRulesOf(), countedPeriods = new Set(DEFAULT_COUNTED_PERIODS.map(periodKey))) {
  const inSlot = new Set();
  const elsewhere = new Set();
  for (const v of versions) for (const [wd, row] of Object.entries(v?.cells ?? {})) for (const [p, cell] of Object.entries(row ?? {})) {
    if (!countedPeriods.has(periodKey(p))) continue;
    for (const name of namesOf(cell)) (inNonCreditSlot(rules, wd, p) ? inSlot : elsewhere).add(name);
  }
  return new Set([...inSlot].filter((n) => !elsewhere.has(n)));
}

/**
 * 判斷課名有沒有學分的函式。順序：老師逐科設定（credited）＞ 課名關鍵字 ＞ 只排在不算學分的時段 ＞ 算。
 * @returns {(subject: string) => boolean}
 */
export function creditJudge(subjectSettings = {}, versions = [], rules, countedPeriods) {
  const r = creditRulesOf(rules);
  const slotOnly = slotOnlySubjects(versions, r, countedPeriods);
  return (subject) => {
    const set = subjectSettings[subject]?.credited;
    if (typeof set === 'boolean') return set;
    const name = String(subject ?? '');
    if (r.keywords.some((k) => name.includes(k))) return false;
    return !slotOnly.has(name.trim());
  };
}

/** 為什麼不算學分（畫面說明用）：'setting' | 'keyword' | 'slot' | null（算） */
export function nonCreditReason(subject, subjectSettings = {}, versions = [], rules, countedPeriods) {
  const set = subjectSettings[subject]?.credited;
  if (typeof set === 'boolean') return set ? null : 'setting';
  const r = creditRulesOf(rules);
  const name = String(subject ?? '');
  const word = r.keywords.find((k) => name.includes(k));
  if (word) return 'keyword';
  return slotOnlySubjects(versions, r, countedPeriods).has(name.trim()) ? 'slot' : null;
}
