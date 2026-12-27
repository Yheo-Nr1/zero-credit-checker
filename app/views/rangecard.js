// 跨班範圍（設計稿第 8 項）：範圍只在頂端「目前查看」選（全校、年級、某一班），頁面裡不再有第二個範圍選擇。
import { trackedClasses, trackedStudents } from '../model.js';
import { gradeOfClass, GRADE_NAMES } from '../dashboard.js';

/** 跨班時看哪幾班：某年級或全部 0 學分檢核對象（選不到任何班就看全部） */
export function rangeClasses(data, range) {
  const all = trackedClasses(data);
  const hit = range?.grade != null ? all.filter((c) => gradeOfClass(data, c) === range.grade)
    : range?.ids ? all.filter((c) => range.ids.includes(c.id)) : all;
  return hit.length ? hit : all;
}

/** 範圍的名字，用在頁面標題「檢核結果・全校」 */
export function rangeName(data, ui, cls) {
  if (!ui.cross) return cls?.name ?? '';
  if (ui.range?.grade != null) return GRADE_NAMES[ui.range.grade];
  if (ui.range?.ids) return `自選 ${rangeClasses(data, ui.range).length} 班`;
  return '全校';
}

/** 頂端選單的跨班選項：全校、各年級（有 0 學分檢核對象的才列），附人數 */
export function crossOptions(data) {
  const all = trackedClasses(data);
  const people = (list) => list.reduce((n, c) => n + trackedStudents(c).length, 0);
  const grades = [1, 2, 3, 0].map((g) => ({ g, list: all.filter((c) => gradeOfClass(data, c) === g) })).filter((x) => x.list.length);
  return [
    { value: '__all__', label: `全校（${people(all)} 人）`, range: null },
    ...(grades.length > 1 ? grades.map(({ g, list }) => ({ value: `__grade:${g}`, label: `${GRADE_NAMES[g]}（${people(list)} 人）`, range: { grade: g } })) : []),
  ];
}
