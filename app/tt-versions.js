// 第 2 步首頁「課表版本」（使用者 2026-12-29）：全校以版本為主，一版一列。純函式，畫面與測試共用。
// 課表版本實際上存在各班底下；生效日期相同的視為全校的同一版。
import { addDays } from './model.js';
import { compareClassName } from './dashboard.js';

const classesOfSchool = (data) => Object.entries(data.school?.classes ?? {})
  .map(([key, sc]) => ({ key, name: sc.className ?? key, sc, list: sc.timetableVersions ?? [] }))
  .sort((a, b) => compareClassName(a.name, b.name));
const startOf = (v) => v.startDate || '';

/**
 * @returns {Array<{ no: number, startDate: string, endDates: string[], classKeys: string[], items: {key, id}[], sources: string[], importedAt: string|null }>}
 */
export function schoolVersions(data) {
  const groups = new Map();
  for (const c of classesOfSchool(data)) {
    for (const v of c.list) {
      const start = startOf(v);
      if (!groups.has(start)) groups.set(start, { startDate: start, items: [], ends: new Set(), sources: new Set() });
      const g = groups.get(start);
      g.items.push({ key: c.key, id: v.id });
      if (v.endDate) g.ends.add(v.endDate);
      g.sources.add(v.source || '');
    }
  }
  const imported = (data.school?.sources ?? []).filter((s) => s.kind === 'timetable');
  return [...groups.values()].sort((a, b) => a.startDate.localeCompare(b.startDate)).map((g, i) => {
    const sources = [...g.sources].filter(Boolean);
    const at = imported.filter((s) => sources.includes(s.fileName)).map((s) => s.importedAt).filter(Boolean).sort().at(-1) ?? null;
    return { no: i + 1, startDate: g.startDate, endDates: [...g.ends].sort(), classKeys: [...new Set(g.items.map((x) => x.key))], items: g.items, sources, importedAt: at };
  });
}

/** 某班在某一天用的版本：生效日不晚於那天的最後一版（沒有就是 null） */
export function versionAt(data, classKey, date) {
  const list = data.school?.classes?.[classKey]?.timetableVersions ?? [];
  return list.filter((v) => startOf(v) <= date).sort((a, b) => startOf(a).localeCompare(startOf(b))).at(-1) ?? null;
}

const before = (list, v) => list.filter((x) => x.id !== v.id && startOf(x) < startOf(v)).sort((a, b) => startOf(a).localeCompare(startOf(b))).at(-1) ?? null;
const after = (list, v) => list.filter((x) => x.id !== v.id && startOf(x) > startOf(v)).sort((a, b) => startOf(a).localeCompare(startOf(b)))[0] ?? null;
const DATED = /（\d\d\/\d\d起）$/;

/** 改生效日期行不行；不行回傳原因 */
export function startError(data, startDate, next) {
  const all = schoolVersions(data);
  const i = all.findIndex((g) => g.startDate === startDate);
  if (i < 0) return '找不到這個版本';
  if (!/^\d{4}-\d\d-\d\d$/.test(next)) return '請填日期';
  const sem = data.semester ?? {};
  if ((sem.startDate && next < sem.startDate) || (sem.endDate && next > sem.endDate)) return '要在學期起訖之內';
  if (all[i - 1] && next <= all[i - 1].startDate) return `要晚於第 ${i} 版的生效日期`;
  if (all[i + 1] && next >= all[i + 1].startDate) return `要早於第 ${i + 2} 版的生效日期`;
  const ends = all[i].items.map(({ key, id }) => data.school.classes[key].timetableVersions.find((v) => v.id === id)?.endDate).filter(Boolean);
  if (ends.some((e) => next > e)) return '超過這一版的結束日';
  return null;
}

/** 改全校某一版的生效日期：原本接在它前面的版本跟著延長或縮短。直接修改 data */
export function setVersionStart(data, startDate, next) {
  const group = schoolVersions(data).find((g) => g.startDate === startDate);
  if (!group) return;
  for (const { key, id } of group.items) {
    const sc = data.school.classes[key];
    const list = sc.timetableVersions.map((v) => ({ ...v }));
    const v = list.find((x) => x.id === id);
    const prev = before(list, v);
    if (prev?.endDate && (addDays(prev.endDate, 1) >= startDate || prev.endDate >= next)) prev.endDate = addDays(next, -1);
    v.startDate = next;
    if (DATED.test(v.label ?? '')) v.label = v.label.replace(DATED, `（${next.slice(5).replace('-', '/')}起）`);
    sc.timetableVersions = list;
  }
}

/** 刪除全校某一版：那段期間改用前一版（沒有前一版就用下一版）。直接修改 data */
export function removeSchoolVersion(data, startDate) {
  const group = schoolVersions(data).find((g) => g.startDate === startDate);
  if (!group) return;
  for (const { key, id } of group.items) {
    const sc = data.school.classes[key];
    const list = sc.timetableVersions.map((v) => ({ ...v }));
    const v = list.find((x) => x.id === id);
    if (!v) continue;
    const prev = before(list, v);
    const next = after(list, v);
    if (prev) {
      if (!prev.endDate || addDays(prev.endDate, 1) >= startDate) {
        prev.endDate = v.endDate;
        if (v.endsAtSemesterEnd === false) prev.endsAtSemesterEnd = false; else delete prev.endsAtSemesterEnd;
      }
    } else if (next && startDate) next.startDate = startDate;
    sc.timetableVersions = list.filter((x) => x.id !== id);
  }
}

const PERIODS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
export const cellText = (c, field = 'subject') => {
  if (!c) return '';
  if (c.odd || c.even) return `${c.even?.[field] ?? '—'}／${c.odd?.[field] ?? '—'}`;
  return c[field] ?? '';
};

/**
 * 兩份課表格子（週一～週五）。b 省略＝只看 a。
 * @returns {{ rows: { period: number, days: { from, to, fromTeacher, toTeacher, changed }[] }[], count: number }}
 */
export function gridRows(a, b = a) {
  let count = 0;
  const rows = PERIODS.map((period) => ({
    period,
    days: [1, 2, 3, 4, 5].map((wd) => {
      const x = a?.[wd]?.[period];
      const y = b?.[wd]?.[period];
      const d = { from: cellText(x), to: cellText(y), fromTeacher: cellText(x, 'teacher'), toTeacher: cellText(y, 'teacher') };
      d.changed = d.from !== d.to || d.fromTeacher !== d.toTeacher;
      if (d.changed) count++;
      return d;
    }),
  })).filter((r) => (r.period >= 1 && r.period <= 7) || r.days.some((d) => d.from || d.to));
  return { rows, count };
}
