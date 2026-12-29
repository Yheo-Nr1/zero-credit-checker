// 調課有問題只提示、不擋判定（使用者 2026-12-27）：
// 照原本算法算（待確認、套不上的不套用；簡稱不符的照日期節次套用），受影響的科目附一則「請再確認哪天的調課」，
// 使用者按「確認」解除。解除只拿掉提示，不改任何計算。
import { abbreviationMatches } from './schedule.js';
import { weekdayOf } from './date.js';

/** 引擎列為錯誤的調課問題（套不上、同節多課、簡稱不符未確認…） */
export const isMoveProblem = (a) => a?.severity === 'error' && String(a.code ?? '').startsWith('move_');

/** 一則提示的識別鍵。不含訊息文字：跨班檢視會在訊息前加班名，兩邊要認得出是同一筆 */
export const noticeKey = (a) => ['movenote', a.classId, a.code, a.moveId ?? a.moveIds?.join(','), a.date, a.period].map((x) => x ?? '').join('|');

const WD = '日一二三四五六';
const dayText = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d ?? '') ? `${Number(d.slice(5, 7))}/${Number(d.slice(8))}（${WD[weekdayOf(d) % 7]}）` : d || '日期不明');
const slotText = (x) => `${dayText(x?.date)} 第 ${x?.period ?? '?'} 節`;

/** 「國文」→「國文科」（本來就以「科」結尾的不重複加）；沒有科目就空字串 */
export const subjectWord = (s) => (!s ? '' : String(s).endsWith('科') ? String(s) : `${s}科`);

/** 這筆調課調的是哪一科：套用後找到的 → 單據寫的 → 原訂那節課表上的 */
export function moveSubject(result, m) {
  if (m.resolvedSubject || m.subject) return m.resolvedSubject || m.subject;
  try { return result.schedule?.baseDay?.(m.from?.date)?.get(String(m.from?.period ?? '').trim())?.subject ?? ''; } catch { return ''; }
}

/** 「哪天哪節 ○○科 → 哪天哪節」（使用者 2026-12-29） */
const spanText = (result, m) => { const s = subjectWord(moveSubject(result, m)); return `${slotText(m.from)}${s ? ` ${s}` : ''} → ${slotText(m.to)}`; };

/** 套不上去的調課狀態：不歸到任何科目、不進時間軸（第三批回饋規則 17） */
export const UNAPPLIED_MOVES = new Set(['from_empty', 'invalid', 'outside_semester']);

/** 這幾筆調課會動到哪些科目：原訂節次、改訂節次上的科目，加上單據簡稱對得到的科目 */
function subjectsOf(result, moves) {
  const all = (result.subjects ?? []).map((s) => s.subject);
  const out = new Set();
  const slot = (map, x) => map?.get(x?.date)?.get(String(x?.period ?? '').trim())?.subject;
  const status = new Map((result.moveLog ?? []).map((x) => [x.id, x.status]));
  for (const m of moves) {
    if (UNAPPLIED_MOVES.has(status.get(m.id))) continue;
    let base = null;
    try { base = result.schedule?.baseDay?.(m.from?.date)?.get(String(m.from?.period ?? '').trim())?.subject ?? null; } catch { /* 日期錯誤：對不到 */ }
    for (const s of [m.resolvedSubject, base, slot(result.schedule?.days, m.to)]) if (s) out.add(s);
    if (m.subject) for (const s of all) if (abbreviationMatches(m.subject, s)) out.add(s);
  }
  return [...out];
}

/**
 * 依引擎的調課錯誤與「待確認」的調課列出提示。
 * @param {object} result computeClass 的結果
 * @param {{ classId?: string, pending?: object[] }} extra pending＝這班待確認（還沒套用）的調課
 * @returns {{ key, classId, title, detail, date, subjects: string[] }[]} subjects 空＝對不到單一科目
 */
export function moveNotices(result, { classId = '', pending = [] } = {}) {
  const log = new Map((result.moveLog ?? []).map((m) => [m.id, m]));
  const out = [];
  for (const a of result.anomalies ?? []) {
    if (!isMoveProblem(a)) continue;
    const moves = (a.moveIds ?? [a.moveId]).map((id) => log.get(id)).filter(Boolean);
    const date = a.date ?? moves[0]?.from?.date ?? '';
    const where = moves.length ? moves.map((m) => spanText(result, m)).join('、') : a.date && a.period != null ? slotText(a) : dayText(date);
    out.push({
      key: noticeKey({ ...a, classId }), classId, date, title: `請再確認 ${where} 的調課`, detail: a.message,
      subjects: a.subjects?.length ? [...a.subjects] : subjectsOf(result, moves),   // 套不上的調課這裡會是空的
      code: a.code, moveIds: moves.map((x) => x.id),
    });
  }
  for (const m of pending) {
    out.push({
      key: noticeKey({ classId, code: 'move_pending', moveId: m.id, date: m.from?.date, period: m.from?.period }), classId, date: m.from?.date ?? '',
      title: `請再確認 ${spanText(result, m)} 的調課`,
      detail: `這筆調課待確認，目前沒有套用（照原課表計算）${m.pendingReason ? `：${m.pendingReason}` : ''}`,
      subjects: subjectsOf(result, [m]),
      code: 'move_pending', moveIds: [m.id],
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/** 把還沒解除的提示掛到受影響的科目上（sr.notices），整班清單放 result.moveNotices */
export function applyMoveNotices(result, { classId = '', pending = [], dismissed = new Set() } = {}) {
  const open = moveNotices(result, { classId, pending }).filter((n) => !dismissed.has(n.key));
  for (const st of result.students ?? []) for (const sr of st.subjects) sr.notices = open.filter((n) => n.subjects.includes(sr.subject));
  result.moveNotices = open;
  return open;
}

/** 報告、總表、預警單上的一句話；沒有就是空字串 */
export const noticeSummary = (notices) => (notices?.length ? `調課待處理：${[...new Set(notices.map((n) => n.title.replace(/^請再確認 | 的調課$/g, '')))].join('、')}` : '');
