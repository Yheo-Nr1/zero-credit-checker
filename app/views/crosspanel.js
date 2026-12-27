// 檢核結果看全校或某一年級時，上方多一列：年級或班級分布、找學生（設計稿第 11 項：缺曠儀表板併入檢核結果）。
import { html } from '../ui.js';
import { dashboardData, tally, searchStudents, GRADE_NAMES } from '../dashboard.js';
import { STATUS } from './student.js';
import { seatName } from './overview.js';

const enc = encodeURIComponent;
export const gradeHref = (g) => `#/overview?range=grade:${g}`;
export const classHref = (id) => `#/overview?class=${enc(id)}`;
export const stuHref = (s) => `#/student/${enc(s.student.id)}?class=${enc(s.classId)}`;

/** 已達、預警、其餘的比例條 */
function split(x) {
  const t = x.n - x.noData || 1;
  const w = (n) => `width:${(n / t) * 100}%`;
  return html`<div class="dash-split" aria-hidden="true"><i class="r" style="${w(x.reached)}"></i><i class="n" style="${w(x.near)}"></i><i class="s" style="${w(Math.max(0, x.n - x.noData - x.pending - x.reached - x.near))}"></i></div>`;
}

const reasonOf = (k) => ({ ...STATUS, deducted: '落在假日、考試等扣掉的節次', major: '重大變故事假（已選排除）' })[k] ?? k;
/** 登記的節數和計入的節數為什麼不同：按原因分組，可展開看日期節次 */
export function excludedNote(classes) {
  const list = classes.flatMap((c) => c.students.flatMap((s) => (s.pending ? [] : (s.excluded ?? []).map((x) => ({ ...x, who: `${c.name} ${seatName(s.student)}` })))));
  if (!list.length) return '';
  const counted = tally(classes).sum;
  const groups = new Map();
  for (const x of list) { if (!groups.has(x.reason)) groups.set(x.reason, []); groups.get(x.reason).push(x); }
  const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
  return html`<details class="dash-excluded small"><summary>缺曠紀錄共 ${counted + list.length} 節：計入 ${counted} 節，另外 ${list.length} 節不計入。看原因 ▾</summary>
    ${[...groups].map(([k, xs]) => html`<details><summary>${reasonOf(k)}：${xs.length} 節</summary><ul>${xs.sort((a, b) => a.date.localeCompare(b.date) || Number(a.period) - Number(b.period)).map((x) => html`<li>${x.who}・${md(x.date)} 第 ${x.period} 節${x.subject ? `・${x.subject}` : ''}</li>`)}</ul></details>`)}
  </details>`;
}

function grades(classes) {
  const keys = [1, 2, 3, 0].filter((g) => classes.some((c) => c.grade === g));
  return html`<div class="dash-grid">${keys.map((g) => {
    const list = classes.filter((c) => c.grade === g);
    const x = tally(list);
    return html`<a class="dash-pick" href="${gradeHref(g)}">
      <span class="dash-stu-head"><b>${GRADE_NAMES[g]}</b><span class="small muted">${list.length} 班・${x.n} 人 ›</span></span>${split(x)}
      <span class="small">✕ 已達 ${x.reached} 人・! 預警 ${x.near} 人${x.noData ? `・${x.noData} 人沒有缺曠資料` : ''}</span></a>`;
  })}</div>`;
}

function classes(list) {
  return html`<div class="dash-grid">${list.map((c) => {
    const x = tally([c]);
    return html`<a class="dash-pick" href="${classHref(c.id)}">
      <span class="dash-stu-head"><b>${c.name}</b><span class="small muted">${x.n} 人 ›</span></span>
      ${c.hasData ? html`${split(x)}<span class="small">✕ 已達 ${x.reached}・! 預警 ${x.near}・△ 提醒 ${x.remind}</span>` : html`<span class="small t-danger">✕ 沒有缺曠資料</span>`}</a>`;
  })}</div>`;
}

function hits(app, list) {
  const q = (app.ui.dashQuery ?? '').trim();
  if (!q) return '';
  const found = searchStudents(list, q);
  return found.length ? html`<ul class="plain-list dash-hits">${found.slice(0, 50).map((s) => html`<li><a href="${stuHref(s)}">${s.className} ${seatName(s.student)}</a>${s.student.studentNo ? html` <span class="small muted">學號 ${s.student.studentNo}</span>` : ''}</li>`)}</ul>`
    : html`<p class="small muted">這個範圍裡沒有符合「${q}」的 0 學分檢核對象。</p>`;
}

/**
 * @param {{data:object,rev:any,ui:object}} app
 * @param {{id:string}[]} members 範圍裡的班級
 * @param {number|null} grade 看某一年級時是哪一年級
 */
export function crossPanel(app, members, grade = null) {
  const data = dashboardData(app.data, app.rev, { variant: 'noExclusion' });
  if (!data.ready) return '';
  const ids = new Set(members.map((c) => c.id));
  const list = data.classes.filter((c) => ids.has(c.id));
  if (!list.length) return '';
  const byGrade = grade == null && new Set(list.map((c) => c.grade)).size > 1;
  return html`<section class="card cross-panel" aria-label="分布與找學生">
    <div class="card-head"><h2>${byGrade ? '各年級' : '各班'}</h2>
      <label class="field no-print">找學生<input type="search" id="dash-q" data-action="dash-search" placeholder="姓名、學號或座號" value="${app.ui.dashQuery ?? ''}"></label></div>
    ${hits(app, list)}
    ${byGrade ? grades(list) : classes(list)}
    ${excludedNote(list)}
  </section>`;
}
