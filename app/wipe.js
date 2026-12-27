// 「全部刪除」（使用者 2026-12-27）：要整批重新匯入正確資料前，把舊的清掉。
// 之前的刪除／停用記憶（deletedMoves、行事曆 removed、班級 calendarExcluded、已刪除清單）一併清掉，重新匯入才不會被擋。
// 手動輸入的資料預設保留，勾選才刪。
import { isImported } from './calendar-list.js';

export const WIPE_KINDS = Object.freeze({
  calendar: { name: '行事曆', manual: '手動新增的行事曆項目' },
  moves: { name: '調課單', manual: '手動登記的調課' },
  timetable: { name: '課表', manual: '' },
  attendance: { name: '缺曠記錄', manual: '登記的請假與週課表補登' },
});

const isManualMove = (m) => m.sheetId === '人工' || m.source === '人工登記';
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const schoolClasses = (data) => Object.values(data.school?.classes ?? {});

/** 會刪掉幾筆匯入的、有幾筆手動的（手動的要勾選才刪） */
export function wipeCounts(data, kind) {
  const cal = data.school?.calendar ?? {};
  if (kind === 'calendar') {
    const all = [...(cal.dayMarks ?? []), ...(cal.periodMarks ?? []), ...(data.classes ?? []).flatMap((c) => [...(c.dayMarks ?? []), ...(c.periodMarks ?? [])])];
    const manual = all.filter((m) => !isImported(m)).length;
    return { imported: all.length - manual + (cal.pending ?? []).length, manual, unit: '筆' };
  }
  if (kind === 'moves') {
    const all = schoolClasses(data).flatMap((s) => s.moves ?? []);
    const manual = all.filter(isManualMove).length;
    return { imported: all.length - manual, manual, unit: '筆' };
  }
  if (kind === 'timetable') return { imported: sum(schoolClasses(data), (s) => (s.timetableVersions ?? []).length), manual: 0, unit: '個課表版本' };
  return {
    imported: (data.attendance?.imports ?? []).length, unit: '個缺曠檔',
    manual: sum(data.classes ?? [], (c) => (c.absences ?? []).length + (c.rollEdits ?? []).length),
  };
}

/** 刪除。includeManual＝連手動輸入的一起刪。直接修改 data */
export function wipe(data, kind, { includeManual = false } = {}) {
  const dropSources = () => { if (data.school?.sources) data.school.sources = data.school.sources.filter((s) => s.kind !== kind); };
  const dropLog = (hit) => { if (data.pendingDone) data.pendingDone = data.pendingDone.filter((x) => !hit(x)); };
  if (kind === 'calendar') {
    const keep = (m) => !includeManual && !isImported(m);
    const cal = data.school.calendar;
    cal.dayMarks = (cal.dayMarks ?? []).filter(keep);
    cal.periodMarks = (cal.periodMarks ?? []).filter(keep);
    cal.pending = [];
    cal.removed = [];
    for (const c of data.classes ?? []) {
      if (c.dayMarks) c.dayMarks = c.dayMarks.filter(keep);
      if (c.periodMarks) c.periodMarks = c.periodMarks.filter(keep);
      c.calendarExcluded = [];
    }
    dropSources();
  } else if (kind === 'moves') {
    for (const s of schoolClasses(data)) s.moves = (s.moves ?? []).filter((m) => !includeManual && isManualMove(m));
    data.school.deletedMoves = [];
    data.settings.movesConfirmed = null;
    dropLog((x) => x.kind === 'move' || x.key?.startsWith('movenote|'));
    dropSources();
  } else if (kind === 'timetable') {
    for (const s of schoolClasses(data)) s.timetableVersions = [];
    dropSources();
  } else if (kind === 'attendance') {
    data.attendance = { ...data.attendance, imports: [] };
    data.settings.movesConfirmed = null;
    if (includeManual) {
      for (const c of data.classes ?? []) { c.absences = []; c.rollEdits = []; c.majorEventMarks = []; }
      dropLog((x) => x.kind === 'absence');
    }
  }
}
