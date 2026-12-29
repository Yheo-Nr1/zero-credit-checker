// 檢核結果頁的明細抽屜（清單 27-5）：一位學生、一科的逐週缺課、每次缺席與扣掉的節次。
// 科目列收成一列（2026-12-29 定案「甲」，mockups/抽屜科目列.html）；科目列以下照 v1.26.0 改版前。
import { totalDoubts } from '../credits.js';
import { doubtMark } from './doubt.js';
import { gapSentence } from '../../src/wording.js';
import { html, fmtDate, periodLabel, modeLabel, officialOf, splitText, countTypes } from '../ui.js';
import { weeklyBreakdown, LEAVE_TYPES } from '../../src/index.js';
import { MOVED_OUT_LABEL } from '../../src/wording.js';
import { DEFAULT_NEAR, absentAlertOf } from '../../src/constants.js';

const nearOf = (result) => result.meta?.near ?? DEFAULT_NEAR;
const frac = (f) => `${f.numerator}/${f.denominator}`;

const lines = (result, st, subject, mode, variant, doubt) => {
  const sr = st.subjects.find((x) => x.subject === subject);
  const r = sr.modes[mode][variant];
  const near = nearOf(result);
  const warnAt = Math.ceil(r.total * near.numerator / near.denominator), third = Math.ceil(r.total / 3);
  const bd = weeklyBreakdown(result, st.student.id, subject, mode, variant);
  const weeks = (bd?.rows ?? []).filter((w) => w.counted || w.absences.length);
  const max = Math.max(1, ...weeks.map((w) => w.counted));
  const crossed = (w, n) => w.cumulativeCounted >= n && w.cumulativeCounted - w.counted < n;
  const absences = (bd?.rows ?? []).flatMap((w) => w.absences);
  const sessions = result.subjects.find((x) => x.subject === subject)?.sessions ?? [];
  const off = sessions.filter((x) => !x.inMode[mode]);
  const moved = result.subjects.find((x) => x.subject === subject)?.movedOut ?? [];   // 調到第 8 節等不計節次
  return html`
    ${r.reached ? html`<p><span class="pill danger">✕ 已達 1/3</span></p>` : ''}
    <p class="dr-big"><b>缺 ${r.numerator} 節</b>／應出席節數 ${r.total}（門檻 ${third}）</p>
    ${r.numerator ? html`<p class="dr-split">${splitText(r, true)}</p>` : ''}
    ${doubtMark(doubt)}
    <p class="small">達預警 ${frac(near)} 是 ${warnAt} 節、達 1/3 是 ${third} 節。${r.reached ? `已超過 1/3 共 ${r.numerator - third} 節。` : `${gapSentence(r.remaining)}。`}</p>
    <h3>每週缺課</h3>
    ${weeks.length ? html`<ul class="dr-weeks">${weeks.map((w) => { const c = crossed(w, third) ? 'third' : crossed(w, warnAt) ? 'quarter' : ''; return html`<li class="${c}">
      <span>第 ${w.week} 週</span><span class="dr-bar"><i style="width:${(w.counted / max * 100).toFixed(0)}%"></i></span><span>${w.counted} 節${w.counted ? `（${splitText(countTypes(w.absences.filter((a) => a.countsTowardThird)))}）` : ''}${c === 'third' ? '　✕ 這週達 1/3' : c === 'quarter' ? `　! 這週達 ${frac(near)}` : ''}</span></li>`; })}</ul>` : html`<p class="small muted">沒有缺課。</p>`}
    <h3>每次缺席</h3>
    ${absences.length ? html`<div class="scroll"><table class="t"><thead><tr><th scope="col">日期</th><th scope="col">節次</th><th scope="col">假別</th><th scope="col">算不算</th></tr></thead>
      <tbody>${absences.map((a) => html`<tr><td class="nw">${fmtDate(a.date)}</td><td class="nw">${periodLabel(a.period)}</td><td>${LEAVE_TYPES[a.type] ?? a.typeLabel ?? a.type}</td><td>${a.countsTowardThird ? '算' : '不算'}</td></tr>`)}</tbody></table></div>` : html`<p class="small muted">沒有缺席紀錄。</p>`}
    <details><summary>不算進應出席節數的節次（${off.length + moved.length}）：依「${modeLabel(mode)}」</summary>
      <ul class="small">${off.map((x) => html`<li>${fmtDate(x.date)} ${periodLabel(x.period)}：${(x.deductions ?? []).map((d) => d.label || d.type).join('、') || '不列入'}</li>`)}${moved.map((m) => html`<li>${fmtDate(m.toDate)} ${periodLabel(m.toPeriod)}：${MOVED_OUT_LABEL}（原 ${fmtDate(m.date)} ${periodLabel(m.period)}）</li>`)}</ul></details>`;
};

/** 一科在科目列上的樣子：已達 d、預警 w；暫停判定與其他不上色 */
const subjectChip = (sr, mode, variant) => {
  const r = sr.modes[mode][variant];
  const level = sr.hold?.length ? '' : r.level;
  const tone = level === 'reached' ? 'd' : level === 'near' ? 'w' : '';
  return {
    tone,
    mark: tone === 'd' ? '✕ ' : tone === 'w' ? '! ' : '',
    count: sr.hold?.length ? '暫停判定' : `${r.numerator}／${r.total}`,
    spoken: `${sr.subject}${tone === 'd' ? '，已達 1/3' : tone === 'w' ? '，預警' : ''}，${sr.hold?.length ? '暫停判定' : `缺 ${r.numerator} 節，應出席 ${r.total} 節`}`,
  };
};

/** 科目列：‹ 目前科目 ▾ ›；中間鈕點開才列出全部（只寫科目名），選了就收合 */
const subjectRow = (st, tabs, subject, open, mode, variant) => {
  const find = (name) => st.subjects.find((x) => x.subject === name);
  const at = tabs.indexOf(subject);
  const step = (n) => tabs[(at + n + tabs.length) % tabs.length];
  const pick = (name, focus) => html`data-action="drawer" data-student="${st.student.id}" data-subject="${name}" data-focus="${focus}"`;
  const now = subjectChip(find(subject), mode, variant);
  return html`<div role="group" aria-label="科目">
      <div class="dr-sel">
        <button type="button" id="dr-prev" class="cap" ${pick(step(-1), 'dr-prev')} aria-label="上一科">‹</button>
        <button type="button" id="dr-cur" class="cap ${now.tone}" data-action="drawer-menu" aria-expanded="${!!open}" aria-label="選科目，目前 ${now.spoken}">${now.mark}${subject}　${now.count}　▾</button>
        <button type="button" id="dr-next" class="cap" ${pick(step(1), 'dr-next')} aria-label="下一科">›</button>
      </div>
      ${open ? html`<div class="dr-menu">${tabs.map((name) => { const c = subjectChip(find(name), mode, variant); return html`<button type="button" class="cap ${c.tone}" aria-pressed="${name === subject}" aria-label="${c.spoken}" ${pick(name, 'dr-cur')}>${c.mark}${name}</button>`; })}</div>` : ''}
    </div>`;
};

/** ui.drawer＝{ student, subject }；找不到就不畫 */
export function drawerView(app, result, { variant, mode, seatName, actions }) {
  const d = app.ui.drawer;
  if (!d) return '';
  const st = (result.students ?? []).find((x) => x.student.id === d.student);
  if (!st) return '';
  const warned = st.subjects.filter((sr) => !sr.hold?.length && ['reached', 'near'].includes(sr.modes[mode][variant].level));
  const subject = st.subjects.some((x) => x.subject === d.subject) ? d.subject : warned[0]?.subject;
  const sr = st.subjects.find((x) => x.subject === subject);
  const tabs = [...new Set([...warned.map((x) => x.subject), ...(subject ? [subject] : [])])];
  const one = st.classId ? result.classes?.find((c) => c.cls.id === st.classId)?.result ?? result : result;
  return html`<div class="drawer-back no-print" data-action="drawer-close"></div>
  <section class="drawer no-print" role="dialog" aria-modal="true" aria-labelledby="dr-title">
    <div class="row"><h2 id="dr-title" tabindex="-1">${seatName(st.student)}</h2><button type="button" class="btn ghost sm" data-action="drawer-close" aria-label="關閉明細">✕</button></div>
    <p class="small">事曠累計 <b>${st.leaveAbsentTotal} 節</b>（其中曠課 ${st.absentTotal} 節）${st.absentAlert ? html` <span class="pill danger">曠課已達 ${absentAlertOf(app.data.settings.absentAlert)} 節</span>` : ''}${mode === officialOf(app.data) ? '' : `・參考試算（${modeLabel(mode)}）`}</p>
    ${tabs.length > 1 ? subjectRow(st, tabs, subject, d.menu, mode, variant) : subject ? html`<h3>${subject}</h3>` : ''}
    ${!sr ? html`<p>沒有科目缺課達 ${frac(nearOf(one))}。</p>` : sr.hold?.length ? html`<p class="note danger">✕ 暫停判定：${sr.hold[0].message}</p>` : lines(one, st, subject, mode, variant, totalDoubts(app.data, app.data.classes.find((c) => c.id === (st.classId ?? app.data.currentClassId)) ?? {}, one).get(subject))}
    <div class="actions">${actions(st, sr)}<a class="btn sm" href="#/student/${encodeURIComponent(st.student.id)}${st.classId ? `?class=${encodeURIComponent(st.classId)}` : ''}">到學生頁</a></div>
  </section>`;
}
