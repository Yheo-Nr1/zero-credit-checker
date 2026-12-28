// 有學分的課：排除法（使用者 2026-12-28）。程式沒有 AI，只能憑簡單、可預測的規則：
// 第 8、9 節不計入（計入節次的設定）；課名含「彈性」「充實」「自主學習」（以及社團、自治、輔導、課後）不算；其餘都算。
// 不看課排在星期幾、第幾節：各年級時段不同，時段規則不實用（使用者 2026-12-28），一律看課表上的課名。
// 規則對不對，靠「每班每週有學分節數＝年級標準」檢查；對不上時由老師把單一課名標成算或不算（subjectSettings[課名].credited）。
import { DEFAULT_NON_CREDIT_KEYWORDS } from './constants.js';

/** 規則：keywords 課名關鍵字（舊存檔裡的 slots 一律忽略） */
export function creditRulesOf(rules) {
  const words = Array.isArray(rules?.keywords) ? rules.keywords.map((k) => String(k).trim()).filter(Boolean) : [...DEFAULT_NON_CREDIT_KEYWORDS];
  return { keywords: words };
}

/**
 * 判斷課名有沒有學分的函式。順序：老師逐科設定（credited）＞ 課名關鍵字 ＞ 算。
 * versions、countedPeriods 保留參數位置（呼叫端不用改），判斷只看課名。
 * @returns {(subject: string) => boolean}
 */
export function creditJudge(subjectSettings = {}, versions = [], rules) {
  const r = creditRulesOf(rules);
  return (subject) => {
    const set = subjectSettings[subject]?.credited;
    if (typeof set === 'boolean') return set;
    const name = String(subject ?? '');
    return !r.keywords.some((k) => name.includes(k));
  };
}

/** 為什麼不算學分（畫面說明用）：'setting' | 'keyword' | null（算） */
export function nonCreditReason(subject, subjectSettings = {}, versions = [], rules) {
  const set = subjectSettings[subject]?.credited;
  if (typeof set === 'boolean') return set ? null : 'setting';
  const r = creditRulesOf(rules);
  const name = String(subject ?? '');
  return r.keywords.some((k) => name.includes(k)) ? 'keyword' : null;
}
