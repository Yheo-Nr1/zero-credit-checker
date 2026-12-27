// 待處理專區（使用者 2026-12-27）：暫停判定的原因、調課待再確認、行事曆待確認、待人工確認集中在一頁。
// 同一個問題只列一次，底下列出受影響的學生與科目；處理掉之後所有人一起重算。
import { html } from '../ui.js';
import { moveAlerts } from './movenote.js';
import { seatName, anomalyCard, readinessCard } from './overview.js';
import { fixLink } from './fixlink.js';

/** 暫停判定依原因合併：同一個問題一組，列出受影響的學生與科目 */
export function holdGroups(students) {
  const groups = new Map();
  const add = (key, make, who) => {
    if (!groups.has(key)) groups.set(key, { ...make, who: [] });
    groups.get(key).who.push(who);
  };
  for (const st of students) {
    for (const sr of st.subjects) {
      const who = { studentId: st.student.id, name: `${st.className ? `${st.className} ` : ''}${seatName(st.student)}`, subject: sr.subject, classId: st.classId };
      for (const r of sr.hold ?? []) {
        if (r.code === 'range_open') for (const i of r.items) add(`range|${i.key}`, { title: i.title, href: i.href, reason: r }, who);
        else add(`${r.code ?? r.kind}|${r.message}`, { title: r.message, reason: r }, who);
      }
    }
  }
  return [...groups.values()];
}

function holdCard(cls, groups) {
  if (!groups.length) return '';
  return html`<section class="card" aria-label="暫停判定">
    <div class="card-head"><h2>暫停判定的原因（${groups.length}）</h2><span class="small muted">同一個問題只列一次，處理後所有人一起重算</span></div>
    <ul style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px">
      ${groups.map((g) => {
        const w = g.who[0];
        const link = g.href ? html` <a class="fix-link no-print" href="${g.href}">去確認 ›</a>` : fixLink(g.reason, { studentId: w.studentId, classId: w.classId ?? cls.id });
        return html`<li class="note danger"><b>✕ ${g.title}</b>${link || html` <a class="fix-link no-print" href="#/subject/${encodeURIComponent(w.studentId)}/${encodeURIComponent(w.subject)}">看明細 ›</a>`}
          <details class="small"${g.who.length <= 6 ? ' open' : ''}><summary>受影響 ${g.who.length} 個學生科目</summary>
            <span class="todo-who">${g.who.map((x) => html`<a href="#/subject/${encodeURIComponent(x.studentId)}/${encodeURIComponent(x.subject)}">${x.name}・${x.subject}</a>`)}</span></details></li>`;
      })}
    </ul>
  </section>`;
}

export function todoView(app, cls, result, { cross = false } = {}) {
  const students = result.students ?? [];
  const groups = holdGroups(students);
  const readiness = readinessCard(app, result, [], cross);
  const notices = moveAlerts(result.moveNotices);
  const manual = anomalyCard(app, cls, result, students);
  const pend = students.filter((s) => s.pendingVerify);
  return html`<div class="page">
    <nav class="crumbs no-print" aria-label="位置"><a href="#/overview">檢核結果</a><span>›</span><span>待處理</span></nav>
    <div class="page-head"><div><h1>待處理事項</h1><p class="sub">${cls.name}</p></div></div>
    ${pend.length ? html`<div class="note danger">✕ 缺曠驗算不一致：${pend.map((s) => seatName(s.student)).join('、')} <a class="fix-link" href="#/leave">到請假與缺曠 ›</a></div>` : ''}
    ${holdCard(cls, groups)}
    ${readiness}
    ${notices}
    ${manual}
    ${!groups.length && !readiness && !notices && !manual && !pend.length ? html`<div class="card empty-state"><h2>✓ 目前沒有要處理的事項</h2></div>` : ''}
  </div>`;
}
