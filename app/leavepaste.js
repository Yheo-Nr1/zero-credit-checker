// 請假紀錄批次貼上：從 Excel 或文字貼上，每列「學生、日期、節次、假別、備註」。
// 學生可填座號、學號或姓名；日期可用 2026-11-03、2026/11/3、115/11/3、11/3；
// 節次可用 3、3-5、3~5、3,5、3、5、第3節、全天（＝當天第 1～7 節中有課的節次）。
// 解析結果逐節列出。每一列只有三種下場（第三批回饋規則 14）：套用、待修正（error／untracked，套用後留在貼上框）、略過（skip／conflict，附原因）。
// 自動判讀（假別改名、全天展開）一律讓使用者看得到原文（規則 28）；同一節已有別的假別時，由使用者選取代或保留。
import { normalizeLeaveType, LEAVE_TYPES, COUNTED_LEAVE_TYPES } from '../src/index.js';
import { DEFAULT_COUNTED_PERIODS } from '../src/constants.js';

const FULL_DAY = /^(全天|整天|全日|1-7|1~7)$/;

/** 把貼上的文字切成列與欄（Tab 優先，否則以逗號（前後可有空白）或連續空白分隔） */
export function splitRows(text) {
  return String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const cells = l.includes('\t') ? l.split('\t') : l.split(/\s*[,，]\s*|\s+/);   // 逗號前後可有空白（「1, 2026/9/1, 3, 曠」）
    return cells.map((c) => c.trim());
  });
}

/** 日期 → YYYY-MM-DD；沒寫年份時取落在學期內的那一年 */
export function parseDate(s, semester = {}) {
  const t = String(s ?? '').trim().replace(/[年月.]/g, '/').replace(/日$/, '').replace(/-/g, '/');
  let m = t.match(/^(\d{2,4})\/(\d{1,2})\/(\d{1,2})$/);
  let y, mo, d;
  if (m) {
    y = Number(m[1]); mo = Number(m[2]); d = Number(m[3]);
    if (y < 1000) y += 1911; // 民國年
  } else {
    m = t.match(/^(\d{1,2})\/(\d{1,2})$/);
    if (!m) return null;
    mo = Number(m[1]); d = Number(m[2]);
    const sy = Number((semester.startDate ?? '').slice(0, 4)) || new Date().getFullYear();
    const cand = [sy, sy + 1].map((yy) => iso(yy, mo, d));
    const hit = cand.find((c) => c && semester.startDate && c >= semester.startDate && c <= (semester.endDate ?? c));
    return hit ?? cand[0];
  }
  return iso(y, mo, d);
}

function iso(y, mo, d) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 節次 → 數字陣列；'full' 表示全天；無法辨識回傳 null */
export function parsePeriods(s) {
  const t = String(s ?? '').trim().replace(/第|節/g, '').replace(/[－—～]/g, '-').replace(/~/g, '-');
  if (FULL_DAY.test(t)) return 'full';
  const out = [];
  for (const part of t.split(/[,，、;；]/).map((x) => x.trim()).filter(Boolean)) {
    const r = part.match(/^(\d{1,2})-(\d{1,2})$/);
    if (r) {
      const a = Number(r[1]), b = Number(r[2]);
      if (a > b || b > 9) return null;
      for (let i = a; i <= b; i++) out.push(i);
    } else if (/^\d{1,2}$/.test(part) && Number(part) <= 9) out.push(Number(part));
    else return null;
  }
  return out.length ? [...new Set(out)] : null;
}

/** 找學生：座號、學號、姓名皆可；找不到或不唯一回傳 { error } */
export function findStudent(students, key) {
  const k = String(key ?? '').trim();
  if (!k) return { error: '沒有填學生' };
  const hits = students.filter((s) => String(s.name ?? '') === k || String(s.studentNo ?? '') === k || (/^\d{1,3}$/.test(k) && Number(s.seat) === Number(k)));
  if (hits.length === 1) return { student: hits[0] };
  if (hits.length > 1) return { error: `「${k}」對到 ${hits.length} 位學生，請改填學號` };
  return { error: `找不到學生「${k}」` };
}

/**
 * 跨班找學生（DESIGN.md §5〈0 學分檢核對象〉第 5 個入口）。
 * - 學生欄可加班級在前面：「高一乙班 7」「高一丙 王小明」。
 * - 只寫座號時指目前的班；姓名、學號在所有有名單的班裡找，對到多位時優先取被檢核的那位。
 * - 找到但不在 0 學分檢核對象 → tracked: false（預覽標黃，可一鍵加入）。
 * @param {Array<{id, name, classKey, students, trackedIds: Set}>} classes
 */
export function makeResolver(classes, currentId) {
  const names = classes.flatMap((c) => [c.name, c.classKey].filter(Boolean).map((n) => ({ n, c }))).sort((a, b) => b.n.length - a.n.length);
  const current = classes.find((c) => c.id === currentId) ?? null;
  const resolve = (who) => {
    let k = String(who ?? '').trim();
    if (!k) return { error: '沒有填學生' };
    const pre = names.find(({ n }) => k.startsWith(n));
    let pool = classes;
    if (pre) {
      k = k.slice(pre.n.length).trim();
      if (!k) return { error: `只寫了班級「${pre.c.name}」，沒有學生` };
      pool = [pre.c];
    } else if (/^\d{1,3}$/.test(k)) pool = current ? [current] : [];
    const match = (s) => String(s.name ?? '') === k || String(s.studentNo ?? '') === k || (/^\d{1,3}$/.test(k) && Number(s.seat) === Number(k));
    let hits = pool.flatMap((c) => (c.students ?? []).filter(match).map((student) => ({ student, cls: c })));
    if (hits.length > 1) {
      const t = hits.filter((h) => h.cls.trackedIds.has(h.student.id));
      if (t.length === 1) hits = t;
    }
    if (hits.length > 1) return { error: `「${k}」對到 ${hits.length} 位學生，請在前面加班級或改填學號` };
    if (!hits.length) return { error: `找不到學生「${k}」${pre ? `（${pre.c.name}）` : ''}` };
    const [{ student, cls }] = hits;
    return { student, cls, tracked: cls.trackedIds.has(student.id) };
  };
  resolve.isClassName = (t) => names.some(({ n }) => n === String(t ?? '').trim());
  return resolve;
}

const notADate = (s) => {
  const t = String(s ?? '').trim();
  if (!t) return '沒有填日期。請寫 11/3、115/11/3 或 2026-11-03';
  return /^(\d{2,4}[\/.-])?\d{1,2}[\/.-]\d{1,2}$/.test(t) ? `「${t}」這一天不存在。請改成正確的日期` : `日期「${t}」看不懂。可寫 11/3、115/11/3 或 2026-11-03`;
};

/** 紀錄的識別：同一人、同一天、同一節 */
export const slotKey = (studentId, date, period) => `${studentId}|${date}|${period}`;

/**
 * 解析貼上的請假紀錄。
 * @param {string} text
 * @param {{students?, resolve?, absences, semester, slotsOf: (date, cls)=>[{period, subject}], replace?: Iterable<string>, effectOf?: (row)=>{text, warn}|null}} ctx
 *   只給 students＝單班（舊用法）；給 resolve（makeResolver）＝跨班。replace＝使用者勾了「取代原紀錄」的 slotKey。
 * @returns {{ rows: Array, ok, warn, skip, error, conflict: number, untracked: number, classes: number, keep: string[] }} keep＝套用後要留在貼上框的原文列
 */
export function parseLeavePaste(text, ctx) {
  const rows = [];
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const existing = new Map((ctx.absences ?? []).map((a) => [slotKey(a.studentId, a.date, a.period), a]));
  const replace = new Set(ctx.replace ?? []);
  const seen = new Set();
  const resolve = ctx.resolve ?? ((who) => { const r = findStudent(ctx.students ?? [], who); return r.error ? r : { ...r, cls: null, tracked: true }; });
  for (const [line, split] of splitRows(text).entries()) {
    let cells = split;
    // 沒用 Tab 分隔時「高一乙班 7」會被切成兩欄：班級名稱單獨一欄就跟下一欄合併
    if (resolve.isClassName?.(cells[0]) && cells.length >= 5) cells = [`${cells[0]} ${cells[1]}`, ...cells.slice(2)];
    const raw = cells.join(' ');
    // 跳過標題列
    if (/日期/.test(cells[1] ?? '') || /^(座號|學號|姓名|學生)$/.test(cells[0] ?? '')) continue;
    const [who, dateS, perS, typeS, ...rest] = cells;
    const note = rest.join(' ').trim();
    const base = { line, raw, src: lines[line], note, typeRaw: String(typeS ?? '').trim() };
    const st = resolve(who);
    const date = parseDate(dateS, ctx.semester);
    const type = normalizeLeaveType(typeS);
    let periods = parsePeriods(perS);
    const errs = [];
    if (st.error) errs.push(`${st.error}。請改成名單上的座號、學號或姓名`);
    if (!date) errs.push(notADate(dateS));
    else if (ctx.semester?.startDate && (date < ctx.semester.startDate || date > ctx.semester.endDate)) errs.push('日期不在學期內。請改日期');
    if (!type) errs.push(`假別「${typeS ?? ''}」看不懂。可用：${Object.values(LEAVE_TYPES).join('、')}`);
    if (!periods) errs.push(`節次「${perS ?? ''}」看不懂。可寫 3、3-5 或「全天」`);
    const who2 = { student: st.student ?? null, cls: st.cls ?? null };
    if (errs.length) { rows.push({ ...base, ...who2, level: 'error', message: errs.join('；'), date, type, period: null }); continue; }
    const slots = ctx.slotsOf ? ctx.slotsOf(date, st.cls) : [];
    const subj = new Map(slots.map((s) => [Number(s.period), s.subject]));
    const full = periods === 'full';
    if (full) {
      periods = (ctx.countedPeriods ?? DEFAULT_COUNTED_PERIODS).filter((p) => subj.has(p));
      if (!periods.length) { rows.push({ ...base, ...who2, level: 'error', message: st.tracked ? '這天沒有課，「全天」展不開。請確認日期，或直接寫節次' : '不在 0 學分檢核對象，無法展開「全天」；加入後再看', date, type, period: null, untracked: !st.tracked }); continue; }
    }
    // 備註提到重大變故只提醒、不自動標記：要經會議通過才可以不計入（使用者 2026-12-30）
    const majorNote = type === 'personal' && /重大變故/.test(note);
    for (const p of periods) {
      const key = slotKey(st.student.id, date, p);
      const row = { ...base, ...who2, key, date, period: p, type, full, majorNote, subject: subj.get(p) ?? null, level: 'ok', message: '' };
      const old = existing.get(key);
      if (seen.has(key)) Object.assign(row, { level: 'skip', message: '貼上內容重複，略過' });
      else if (old && normalizeLeaveType(old.type) === type) Object.assign(row, { level: 'skip', message: `已經登記過（${LEAVE_TYPES[type]}），略過` });
      else if (!st.tracked) Object.assign(row, { level: 'untracked', message: '不在 0 學分檢核對象' });
      else if (old) {
        const before = LEAVE_TYPES[normalizeLeaveType(old.type)] ?? String(old.type);
        row.before = before;
        if (replace.has(key)) Object.assign(row, { replaceId: old.id, message: `取代原本的${before}` });
        else Object.assign(row, { level: 'conflict', message: `原為${before}，保留原紀錄` });
      } else if (!row.subject) Object.assign(row, { level: 'warn', message: '該節沒有課，會記錄但不計入' });
      if (row.level === 'ok' || row.level === 'warn' || row.level === 'conflict') row.effect = ctx.effectOf?.(row) ?? null;
      seen.add(key);
      rows.push(row);
    }
  }
  const count = (l) => rows.filter((r) => r.level === l).length;
  const untrackedPeople = new Set(rows.filter((r) => r.untracked || r.level === 'untracked').map((r) => r.student?.id));
  const classIds = new Set(rows.map((r) => r.cls?.id).filter(Boolean));
  const keep = [...new Set(rows.filter((r) => r.level === 'error' || r.level === 'untracked').map((r) => r.line))].sort((a, b) => a - b).map((i) => lines[i]);
  return { rows, ok: count('ok'), warn: count('warn'), skip: count('skip'), error: count('error'), conflict: count('conflict'), untracked: untrackedPeople.size, classes: classIds.size, keep };
}

/**
 * 這一節登記下去有什麼影響（預覽的「影響」欄，規則 28、免學習方案 6）。
 * @param {object} row 解析出的一節
 * @param {{ result, mode: string, covered?: (row)=>boolean }} ctx result＝這位學生那一班的計算結果；covered＝缺曠檔已有這一節
 */
export function rowEffect(row, { result, mode, covered } = {}) {
  if (covered?.(row)) return { text: '缺曠檔已有這一節，以缺曠檔為準', warn: true };
  // 第 15 項：計入節次跟著設定（計算結果記在 meta.countedPeriods）
  const counted = result?.meta?.countedPeriods ?? DEFAULT_COUNTED_PERIODS;
  if (!counted.map(Number).includes(Number(row.period))) return { text: `第 ${row.period} 節不列入計算`, warn: true };
  if (!row.subject) return { text: '沒有課，請確認日期', warn: true };
  if (result?.movedFromUncounted?.has(`${row.date}#${Number(row.period)}`)) return { text: '不計節次調入的課，不算授課也不算缺課', warn: true };
  const subject = result?.subjects?.find((x) => x.subject === row.subject);
  if (!subject) return { text: '不計學分的課，不計入 1/3', warn: false };
  if (!COUNTED_LEAVE_TYPES.includes(row.type)) return { text: `${LEAVE_TYPES[row.type]}不計入缺課`, warn: false };
  const session = subject.sessions.find((x) => x.date === row.date && String(x.period) === String(row.period));
  if (session && !session.inMode[mode]) return { text: `正式判定不計（${[...new Set(session.deductions.map((d) => d.label))].join('、')}）`, warn: true };
  return { text: '計入缺課', warn: false };
}

/** 可套用的列 → 請假紀錄（不含 id）；replaceOf＝要被取代的那一筆 */
export function toAbsences(parsed) {
  return parsed.rows.filter((r) => r.level === 'ok' || r.level === 'warn').map((r) => ({
    studentId: r.student.id, ...(r.cls ? { classId: r.cls.id } : {}), date: r.date, period: r.period, type: r.type,
    ...(r.note ? { note: r.note } : {}), ...(r.replaceId ? { replaceOf: r.replaceId } : {}), source: '批次貼上',
  }));
}
