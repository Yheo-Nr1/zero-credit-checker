// 學生頁「回上一層」：回到進來的那一頁（第四批回饋第 7 項）。上一位／下一位不改變來源。
const LABELS = { leave: '請假與缺曠', overview: '檢核結果', dashboard: '缺曠儀表板', todo: '待處理', classes: '班級與學生', roll: '週課表補登', timetable: '課表', moves: '調課單', calendar: '學期與行事曆', settings: '計算設定' };

export function backTo(app) {
  const from = app.ui?.from;
  return LABELS[from?.name] ? { label: LABELS[from.name], hash: from.hash || `#/${from.name}` } : { label: '檢核結果', hash: '#/overview' };
}
