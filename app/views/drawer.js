// 檢核結果頁的明細抽屜（清單 27-5；2026-12-29 改版 12d）：科目膠囊換行切換，下方是那一科的缺節、門檻、每週缺課與每次缺席。
import { totalDoubts } from '../credits.js';
import { doubtMark } from './doubt.js';
import { gapSentence } from '../../src/wording.js';
import { html, fmtDate, periodLabel, modeLabel, officialOf, splitText } from '../ui.js';
import { weeklyBreakdown, LEAVE_TYPES } from '../../src/index.js';
import { DEFAULT_NEAR, absentAlertOf } from '../../src/constants.js';

const nearOf = (result) => result.meta?.near ?? DEFAULT_NEAR;
const frac = (f) => `${f.numerator}/${f.denominator}`;
/** 缺席超過幾次就把後面的收起來 */
const SHOWN = 8;

const absenceCell = (a) => {
  const off = !a.countsTowardThird;
  return html`<span class="${off ? 'off' : ''}">${fmtDate(a.date)}${periodLabel(a.period)} <b>${LEAVE_TYPES[a.type] ?? a.typeLabel ?? a.type}${off ? '（不計）' : ''}</b></span>`;
};

const detail = (result, st, sr, mode, variant, doubt) => {
  const r = sr.modes[mode][variant];
  const near = nearOf(result);
  const warnAt = Math.ceil(r.total * near.numerator / near.denominator);
  const third = Math.ceil(r.total / 3);
  const bd = weeklyBreakdown(result, st.student.id, sr.subject, mode, variant);
  const counted = (w) => w.absences.filter((a) => a.countsTowardThird).length;
  const weeks = (bd?.rows ?? []).filter((w) => counted(w));
  const crossed = (w, n) => w.cumulativeCounted >= n && w.cumulativeCounted - w.counted < n;
  const absences = (bd?.rows ?? []).flatMap((w) => w.absences);
  const off = (result.subjects.find((x) => x.subject === sr.subject)?.sessions ?? []).filter((x) => !x.inMode[mode]);
  const tone = r.level === 'reached' ? 'd' : r.level === 'near' ? 'w' : '';
  // 長條畫到門檻的 1.5 倍（也就是一半的節數），黑線是 1/3
  const pct = (n) => (r.total ? Math.min(100, (n / r.total) * 200).toFixed(1) : 0);
  const gap = !r.reached ? `門檻 ${third}，${gapSentence(r.remaining)}` : r.numerator === third ? `剛好達門檻 ${third}` : `門檻 ${third}，超過 ${r.numerator - third} 節`;
  return html`
    <div class="row"><h3>${sr.subject}</h3>${tone === 'd' ? html`<span class="pill danger">✕ 已達 1/3</span>` : tone === 'w' ? html`<span class="pill warn">! 預警</span>` : ''}</div>
    <p><span class="dr-big"><b>缺 ${r.numerator} 節</b></span>／應出席節數 ${r.total}　<span class="small muted dr-gap">${gap}</span></p>
    ${r.numerator ? html`<p class="dr-split small">${splitText(r, true)}</p>` : ''}
    ${doubtMark(doubt)}
    <div class="dr-bar ${tone}" role="img" aria-label="缺 ${r.numerator} 節，門檻 ${third} 節"><i style="width:${pct(r.numerator)}%"></i><b style="left:${pct(third)}%"></b></div>
    ${weeks.length ? html`<div class="dr-weeks small"><b>每週</b>${weeks.map((w) => { const c = crossed(w, third) ? 'third' : crossed(w, warnAt) ? 'quarter' : ''; return html`<span class="wk ${c}">${w.week} 週 ${counted(w)}${c === 'third' ? '　✕ 這週達 1/3' : c === 'quarter' ? `　! 這週達 ${frac(near)}` : ''}</span>`; })}</div>` : ''}
    ${absences.length ? html`<div class="dr-abs small" aria-label="每次缺席">${absences.slice(0, SHOWN).map(absenceCell)}</div>
      ${absences.length > SHOWN ? html`<details><summary class="btn sm">看其餘 ${absences.length - SHOWN} 次缺席</summary><div class="dr-abs small">${absences.slice(SHOWN).map(absenceCell)}</div></details>` : ''}` : html`<p class="small muted">沒有缺席紀錄。</p>`}
    <details><summary class="small">不算進應出席的節次（${off.length}）：依「${modeLabel(mode)}」</summary>
      <ul class="small">${off.map((x) => html`<li>${fmtDate(x.date)} ${periodLabel(x.period)}：${(x.deductions ?? []).map((d) => d.label || d.type).join('、') || '不列入'}</li>`)}</ul></details>`;
};

/** ui.drawer＝{ student, subject }；找不到就不畫 */
export function drawerView(app, result, { variant, mode, seatName, actions }) {
  const d = app.ui.drawer;
  if (!d) return '';
  const st = (result.students ?? []).find((x) => x.student.id === d.student);
  if (!st) return '';
  const of = (sr) => sr.modes[mode][variant];
  const rank = (sr) => (sr.hold?.length ? 3 : of(sr).level === 'reached' ? 0 : of(sr).level === 'near' ? 1 : 2);
  // 膠囊只列有缺課、達預警或暫停判定的科目（加上目前點的這一科）
  const listed = st.subjects.filter((sr) => sr.subject === d.subject || sr.hold?.length || of(sr).numerator || rank(sr) < 2)
    .sort((a, b) => rank(a) - rank(b));
  const sr = st.subjects.find((x) => x.subject === d.subject) ?? listed[0];
  const one = st.classId ? result.classes?.find((c) => c.cls.id === st.classId)?.result ?? result : result;
  const cap = (x) => {
    const tone = rank(x) === 0 ? 'd' : rank(x) === 1 ? 'w' : '';
    return html`<button type="button" class="cap ${tone}" aria-pressed="${x.subject === sr?.subject}" data-action="drawer" data-student="${st.student.id}" data-subject="${x.subject}">${tone === 'd' ? '✕ ' : tone === 'w' ? '! ' : ''}${x.subject} <b>${x.hold?.length ? '暫停' : `${of(x).numerator}／${of(x).total}`}</b></button>`;
  };
  return html`<div class="drawer-back no-print" data-action="drawer-close"></div>
  <section class="drawer no-print" role="dialog" aria-modal="true" aria-labelledby="dr-title">
    <div class="row"><h2 id="dr-title" tabindex="-1">${seatName(st.student)}</h2><button type="button" class="btn ghost sm" data-action="drawer-close" aria-label="關閉明細">✕</button></div>
    <p class="small">事曠累計 <b>${st.leaveAbsentTotal} 節</b>（其中曠課 ${st.absentTotal} 節）${st.absentAlert ? html` <span class="pill danger">曠課已達 ${absentAlertOf(app.data.settings.absentAlert)} 節</span>` : ''}${mode === officialOf(app.data) ? '' : `・參考試算（${modeLabel(mode)}）`}</p>
    ${listed.length ? html`<div class="dr-caps" role="group" aria-label="科目">${listed.map(cap)}</div>` : ''}
    <div class="dr-detail">${!sr ? html`<p>沒有任何缺課。</p>` : sr.hold?.length ? html`<h3>${sr.subject}</h3><p class="note danger">✕ 暫停判定：${sr.hold[0].message}</p>` : detail(one, st, sr, mode, variant, totalDoubts(app.data, app.data.classes.find((c) => c.id === (st.classId ?? app.data.currentClassId)) ?? {}, one).get(sr.subject))}</div>
    <div class="actions">${actions(st, sr)}</div>
  </section>`;
}
