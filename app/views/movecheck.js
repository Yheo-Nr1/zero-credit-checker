// 手動新增調課：送出前就把能查的都查完（第三批回饋第 11 項、規則 16）。
// 明顯錯誤標在欄位旁並停用送出；可疑但允許的先列出來，按「仍要新增」才送出。
import { html, fmtDate, periodLabel } from '../ui.js';
import { compute, marksOf, weekdayOf } from '../model.js';
import { subjectMatches, daySlots } from '../../src/schedule.js';

const WD = '日一二三四五六日';
const periodOf = (date, period, result) => daySlots(result.schedule, date).find((s) => String(s.period) === String(period));

/** 這一天這一節落在哪些考試、假日、停課事件上 */
function eventsAt(data, cls, date, period) {
  const { dayMarks, periodMarks } = marksOf(data, cls);
  return [...dayMarks, ...periodMarks]
    .filter((m) => m.date <= date && date <= (m.endDate ?? m.date) && (!m.periods?.length || m.periods.map(String).includes(String(period))))
    .map((m) => m.label).filter(Boolean);
}

/** 表單目前的值 → { from: {text, error}, to: {text, error}, warnings: [], ok, value } */
export function manualCheck(app, cls, value) {
  const { data } = app;
  const sem = data.semester ?? {};
  const result = cls ? compute(data, cls, app.rev) : null;
  const schedule = result && !result.error ? result : null;
  const warnings = [];
  const side = (label, x, isFrom) => {
    if (!x.date) return { text: '', error: x.typed ? '沒有這一天' : `請填${label}日期` };
    const day = `${fmtDate(x.date)} ${periodLabel(x.period)}`;
    if (sem.startDate && (x.date < sem.startDate || x.date > sem.endDate)) return { text: day, error: '這天不在學期內' };
    const wd = weekdayOf(x.date);
    const slot = schedule ? periodOf(x.date, x.period, schedule) : null;
    const events = cls ? eventsAt(data, cls, x.date, x.period) : [];
    if (isFrom && schedule && !slot) return { text: day, error: wd === 6 || wd % 7 === 0 ? `週${WD[wd]}沒有課` : '這一節沒有課' };
    if (!isFrom && (wd === 6 || wd % 7 === 0)) warnings.push(`改訂的 ${day} 是週${WD[wd]}，不是上課日`);
    if (events.length) warnings.push(`${label}的 ${day} 落在「${events.join('、')}」`);
    return { text: `${day}${slot ? ` ${slot.subject}` : schedule && !isFrom ? '（原本沒有課）' : ''}`, error: '', subject: slot?.subject ?? '' };
  };
  const from = side('原訂', value.from, true);
  const to = side('改訂', value.to, false);
  if (!from.error && !to.error) {
    if (value.from.date === value.to.date && value.from.period === value.to.period) to.error = '原訂和改訂是同一節';
    else if (to.subject && to.subject !== from.subject) warnings.push(`改訂節次原本是「${to.subject}」；兩節互換要再新增反方向的一筆`);
    if (value.subject && from.subject && !subjectMatches(value.subject, from.subject)) warnings.push(`單據科目「${value.subject}」和原訂節次的「${from.subject}」不一樣`);
  }
  return { from, to, warnings, ok: !from.error && !to.error, value };
}

/** 欄位下方：「原訂：12/1（二）第 1 節 數學」或紅字錯誤 */
export const sideNote = (label, x) => html`<div class="mv-note small" id="mv-${label === '原訂' ? 'from' : 'to'}-note" role="status">${x.text ? html`<span>${label}：${x.text}</span> ` : ''}${x.error ? html`<span class="field-error">✕ ${x.error}</span>` : ''}</div>`;

/** 送出區：有錯誤停用；有疑慮先列出來 */
export function goBlock(check, asking) {
  const warn = asking && check.ok && check.warnings.length;
  return html`<div id="mv-go">${warn ? html`<div class="note warn"><b>! 這筆調課有 ${check.warnings.length} 點要注意</b><ul>${check.warnings.map((w) => html`<li>${w}</li>`)}</ul></div>` : ''}
    <div class="actions">${warn ? html`<button class="btn primary" data-action="move-add" data-confirmed="1">仍要新增</button><button class="btn" data-action="move-add-no">再改一下</button>`
      : html`<button class="btn primary" data-action="move-add" ${check.ok ? '' : 'disabled'}>新增調課</button>`}</div></div>`;
}
