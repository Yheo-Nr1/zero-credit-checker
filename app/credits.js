// 每週節數與學分檢核、學期應有學分驗算（使用者 2026-12-26）。純函式，不碰畫面。
import { resolveCredits, periodKey, DEFAULT_COUNTED_PERIODS, creditJudge, nonCreditReason, creditRulesOf, subjectAliases, renameVersions, renameSettings } from '../src/index.js';
import { normGrade, schoolClassOf, countedPeriodsOf } from './model.js';
import { termOf } from './fixed.js';

/** 每學期應有學分，鍵是「年級-學期」：高一上下 31，高二、高三 30（三年 182） */
export const SEMESTER_CREDITS = Object.freeze({ '1-1': 31, '1-2': 31, '2-1': 30, '2-2': 30, '3-1': 30, '3-2': 30 });

/** 設定頁可分學期改應有學分；沒改、填錯的格子用預設 */
export function semesterCreditsOf(settings) {
  return Object.fromEntries(Object.entries(SEMESTER_CREDITS).map(([k, d]) => {
    const n = Number(settings?.semesterCredits?.[k]);
    return [k, Number.isInteger(n) && n > 0 ? n : d];
  }));
}
/** 改一格（如高二下＝'2-2'）；清空或填錯＝回預設，六格都是預設時存 null */
export function setSemesterCredits(settings, key, text) {
  if (!(key in SEMESTER_CREDITS)) return;
  const next = semesterCreditsOf(settings);
  const n = parseInt(text, 10);
  next[key] = n > 0 ? n : SEMESTER_CREDITS[key];
  settings.semesterCredits = Object.keys(next).every((k) => next[k] === SEMESTER_CREDITS[k]) ? null : next;
}
/** 這份資料（目前這學期）某年級的應有學分 */
export const expectedCredits = (data, grade) => semesterCreditsOf(data.settings)[`${normGrade(grade)}-${termOf(data).term}`] ?? null;

/** 版本依生效日期排序：第一個是原始課表（版本 1），每換一次多一版 */
export const versionsByDate = (versions = []) => [...versions].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)) || String(a.endDate).localeCompare(String(b.endDate)));
export const versionNo = (versions, id) => versionsByDate(versions).findIndex((v) => v.id === id) + 1;

/** 一個版本裡各科每週節數（只算計入的節次，第 8、9 節不算） */
export function weeklyCounts(version, counted = new Set(DEFAULT_COUNTED_PERIODS.map(periodKey))) {
  const out = new Map();
  const add = (subject, odd, even) => {
    const name = subject?.trim();
    if (!name) return;
    const n = out.get(name) ?? { odd: 0, even: 0 };
    out.set(name, { odd: n.odd + odd, even: n.even + even });
  };
  for (const row of Object.values(version?.cells ?? {})) {
    for (const [p, cell] of Object.entries(row ?? {})) {
      if (!counted.has(periodKey(p)) || !cell) continue;
      if (cell.odd !== undefined || cell.even !== undefined) { add(cell.odd?.subject, 1, 0); add(cell.even?.subject, 0, 1); }
      else add(cell.subject, 1, 1);
    }
  }
  return out;
}

export const weeklyText = ({ odd, even }) => (odd === even ? String(odd) : `單 ${odd}／雙 ${even}`);

/**
 * @param {object} data 存檔資料
 * @param {object} cls 班級
 * @param {object} [version] 節數看哪一版（沒給＝最新的一版）
 */
export function creditStats(data, cls, version) {
  const school = schoolClassOf(data, cls);
  const raw = school?.timetableVersions ?? cls.timetableVersions ?? [];
  // 同一科的不同寫法（「體育(雙語)」「體育」）照引擎併成一科、學分相加
  const alias = subjectAliases(raw, data.settings?.deliveryMarkers ?? undefined);
  const versions = renameVersions(raw, alias);
  const v = version ? versions.find((x) => x.id === version.id) ?? renameVersions([version], alias)[0] : versionsByDate(versions).at(-1);
  const counted = new Set(countedPeriodsOf(data.settings).map(periodKey));
  const settings = renameSettings(cls.subjectSettings ?? {}, alias);
  const weekly = weeklyCounts(v, counted);
  const names = new Set(weekly.keys());
  for (const other of versions) for (const name of weeklyCounts(other, counted).keys()) names.add(name);   // 其他版本才有的科目也列出
  const rules = data.settings?.creditRules;
  const judge = creditJudge(settings, versions, rules, counted);
  const rows = [...names].map((subject) => {
    const credited = judge(subject);
    const r = credited ? resolveCredits(subject, settings, versions, data.semester ?? {}, counted) : null;
    return { subject, weekly: weekly.get(subject) ?? { odd: 0, even: 0 }, credited, credits: credited ? r.credits : 0, source: r?.source ?? null, reason: r?.reason ?? null,
      why: credited ? null : nonCreditReason(subject, settings, versions, rules, counted) };
  });
  const total = rows.reduce((n, r) => n + (r.credited && r.credits != null ? r.credits : 0), 0);
  const unfilled = rows.filter((r) => r.credited && r.credits == null).length;
  const expected = expectedCredits(data, cls.grade ?? school?.grade);
  const merged = [...alias].reduce((m, [from, to]) => m.set(to, [...(m.get(to) ?? []), from]), new Map());
  for (const r of rows) if (merged.has(r.subject)) r.alsoAs = merged.get(r.subject);
  return { rows, total, unfilled, expected, version: v ?? null, versions };
}

/** 合計是否等於應有：ok／over／under／unfilled／nograde */
export function creditCheck({ total, unfilled, expected }) {
  if (expected == null) return { state: 'nograde', text: `合計 ${total} 學分（未設定年級，無法核對）` };
  const diff = total - expected;
  const parts = [`合計 ${total}／應 ${expected}`];
  if (unfilled) parts.push(`另 ${unfilled} 科未填`);
  if (diff > 0) return { state: 'over', text: `✕ ${parts.join('，')}，多 ${diff} 學分` };
  if (diff < 0) return { state: unfilled ? 'unfilled' : 'under', text: `${unfilled ? '!' : '✕'} ${parts.join('，')}，少 ${-diff} 學分` };
  if (unfilled) return { state: 'unfilled', text: `! ${parts.join('，')}` };
  return { state: 'ok', text: `✓ ${parts[0]}` };
}

/** 學分欄輸入後的設定：大於 0 自動納入、0 自動不納入、清空＝改回推算 */
export function creditsInput(current, value) {
  const n = parseInt(value, 10);
  const cur = { ...(current ?? {}) };
  if (Number.isFinite(n) && n > 0) { cur.credits = n; cur.credited = true; }
  else if (n === 0) { delete cur.credits; cur.credited = false; }
  else delete cur.credits;
  return cur;
}

/** 這一列的學分要不要請人確認：每週節數不固定，或填的學分和每週節數對不起來（不四捨五入、不打 ✓） */
export function creditDoubt(row) {
  if (!row.credited) return '';
  const { odd, even } = row.weekly;
  if (row.credits == null) return row.reason ?? '課表推不出學分';
  if (!(odd || even) || odd + even === row.credits * 2) return '';
  return `每週實際 ${odd === even ? `${odd} 節` : `單 ${odd}／雙 ${even} 節（平均 ${(odd + even) / 2} 節）`}，和 ${row.credits} 學分不同`;
}

/** 一個班裡「應出席節數待確認」的科目 → 原因。班級學分合計不符時，節數和學分對不起來的科目也列入 */
export function totalDoubts(data, cls, result) {
  const out = new Map((result?.subjects ?? []).filter((s) => s.totalDoubt).map((s) => [s.subject, s.totalDoubt]));
  const stats = creditStats(data, cls);
  if (['over', 'under', 'unfilled'].includes(creditCheck(stats).state)) {
    for (const row of stats.rows) {
      const why = creditDoubt(row);
      if (why && !out.has(row.subject)) out.set(row.subject, `班級學分合計不符；${why}`);
    }
  }
  return out;
}

/** 畫面用：(學生, 科目) → 原因或 ''。跨班檢視逐班算 */
export function doubtLookup(data, view, result) {
  const parts = result.classes ? result.classes.map((x) => [x.cls, x.result]) : [[view, result]];
  const maps = new Map(parts.map(([c, r]) => [c.id, totalDoubts(data, c, r)]));
  return (st, subject) => (parts.length === 1 ? maps.get(parts[0][0].id) : maps.get(st?.classId))?.get(subject) ?? '';
}

// ---------- 有學分的課的排除規則（設定頁可改；Issue #210）----------
// 規則刻意只有一種，老師看得懂、程式算得準：課名含哪些字不算（不看時段：各年級時段不同，使用者 2026-12-28 審稿）。和預設相同時存 null。
const sameAsDefault = (r) => JSON.stringify(r) === JSON.stringify(creditRulesOf(null));
const store = (settings, r) => { settings.creditRules = sameAsDefault(r) ? null : r; };

/** 「彈性、充實　自主學習,社團」→ ['彈性','充實','自主學習','社團']（頓號、逗號、空白都可分隔，重複的去掉） */
export function parseKeywords(text) {
  return [...new Set(String(text ?? '').split(/[、,，;；\s]+/).map((x) => x.trim()).filter(Boolean))];
}

/** 改「課名含這些字不算學分」 */
export function setCreditKeywords(settings, text) {
  const r = creditRulesOf(settings.creditRules);
  store(settings, { ...r, keywords: parseKeywords(text) });
}

/** 無學分的原因寫給老師看（科目表的狀態欄） */
export function whyText(why, subject, rules) {
  const r = creditRulesOf(rules);
  if (why === 'setting') return '手動設為不算學分';
  if (why === 'keyword') return `課名含「${r.keywords.find((k) => String(subject).includes(k))}」`;
  return '';
}

/**
 * 一份課表每週有學分的節數，和這學期的年級標準比（預設高一 31、高二高三 30，設定頁可分學期改；Issue #210）。
 * 單雙週不同時兩週都要對；對不上＝某門課的有無學分判斷錯了（或課表本身少排），由老師逐科改。
 * @returns {{ odd: number, even: number, expected: number|null, ok: boolean|null }}
 */
export function creditedWeekly(data, version, grade, { versions = [version], subjectSettings = {} } = {}) {
  const counted = new Set(countedPeriodsOf(data.settings).map(periodKey));
  const judge = creditJudge(subjectSettings, versions, data.settings?.creditRules, counted);
  let odd = 0; let even = 0;
  for (const [subject, n] of weeklyCounts(version, counted)) if (judge(subject)) { odd += n.odd; even += n.even; }
  const expected = expectedCredits(data, grade);
  return { odd, even, expected, ok: expected == null ? null : odd === expected && even === expected };
}

/** 寫給老師看：「✓ 有學分 31 節」／「! 有學分 29 節，高一應 31 節」 */
export function creditedWeeklyText({ odd, even, expected, ok }, gradeName = '') {
  const n = odd === even ? `${odd}` : `單週 ${odd}、雙週 ${even}`;
  if (ok == null) return `有學分 ${n} 節`;
  return ok ? `✓ 有學分 ${n} 節` : `! 有學分 ${n} 節，${gradeName}應 ${expected} 節`;
}
