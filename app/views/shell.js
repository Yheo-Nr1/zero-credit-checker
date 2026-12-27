// 外框（DESIGN.md §3、§4）：頂部第一列、流程導覽列、手機步驟選單、步驟頁首、空白狀態選擇卡、上一步／下一步列
import { html, icon, raw } from '../ui.js';
import { STEPS, canGoNext } from '../flow.js';
import { trackedStudents, trackedClasses } from '../model.js';
import { scopeSummary, scopeDetail } from './classes.js';
import { MULTI_KINDS } from '../importbatch.js';

const numOf = (s, current) => {
  const cls = s.key === current ? ' now' : s.state === 'done' ? ' done' : s.state === 'attn' ? ' attn' : s.state === 'blocked' ? ' blocked' : '';
  return html`<span class="num${cls}" aria-hidden="true">${s.num}</span>`;   // 一律寫 1～6，看得出共幾步
};
const STATE_WORD = { info: '有資料', done: '已完成', attn: '待處理', todo: '未開始', blocked: '資料不足' };
/** 目前步驟沒完成時摘要寫「進行中」（模擬頁 第一次準備.html）；完成加 ✓、待處理加 ! */
const summaryOf = (s, current) => (s.key === current && s.state === 'todo' ? '進行中' : s.state === 'done' ? `✓ ${s.summary}` : s.state === 'attn' ? `! ${s.summary}` : s.summary);

function stepLink(s, current) {
  const cur = s.key === current;
  return html`<a href="${s.route}" class="st${cur ? ' on' : ''}" aria-current="${cur ? 'page' : 'false'}" aria-label="第 ${s.num} 步 ${s.label}：${STATE_WORD[s.state]}，${s.summary}" title="${s.label}：${s.summary}">${numOf(s, current)}<span><b>${s.label}</b><small>${summaryOf(s, current)}</small></span></a>`;
}

/** 桌機流程導覽列（DESIGN.md §4）：六步永遠全部顯示，分「一次準備」「每週例行」兩組 */
export function flowNav(flow, current) {
  const arrow = html`<span class="flow-arrow" aria-hidden="true">${icon('right', 16)}</span>`;
  const group = (phase, label) => {
    const steps = flow.steps.filter((s) => s.phase === phase);
    return html`<div class="flow-group" role="group" aria-label="${label}">
      <span class="lbl">${label}（第 ${steps[0].num}～${steps.at(-1).num} 步）</span>
      <div class="flow-steps">${steps.map((s, i) => html`${i ? arrow : ''}${stepLink(s, current)}`)}</div></div>`;
  };
  return html`<nav class="flow" aria-label="工作流程">${group('prep', '一次準備')}${group('weekly', '每週例行')}</nav>`;
}

/** 手機（< 720px）：第二列改成一顆按鈕，點開為底部步驟選單 */
export function flowMobileButton(flow, current, open, here = false) {
  const s = flow.steps.find((x) => x.key === current);
  const right = flow.attention ? `! ${flow.attention} 項待處理` : !flow.prepDone ? `準備 ${flow.prepCount}／3` : '';
  return html`<button class="btn sm flow-m" data-action="ui-toggle" data-key="stepMenu" aria-expanded="${!!open}" aria-haspopup="dialog">${here ? '工作流程' : s ? html`第 ${s.num} 步／6<span class="m-label">・${s.label}</span>` : '計算設定與備份'}<span class="small">${right ? html`<span class="right">${right}</span> ` : ''}${open ? '▴' : '▾'}</span></button>`;
}

/** 配色：淺色／深色／跟隨系統（DESIGN.md §2） */
export function themeSwitch(theme = 'system') {
  const opt = (v, label, ic) => html`<button type="button" data-action="theme" data-value="${v}" aria-pressed="${theme === v}" aria-label="配色：${label}" title="配色：${label}">${icon(ic, 18)}</button>`;
  return html`<span class="seg theme-seg" role="group" aria-label="配色">${opt('light', '淺色', 'sun')}${opt('dark', '深色', 'moon')}${opt('system', '跟隨系統', 'monitor')}</span>`;
}

export function stepMenu(flow, current, scope = '', theme = 'system', folder = false, extra = '') {
  const row = (s) => html`<a href="${s.route}" class="sr" aria-current="${s.key === current ? 'page' : 'false'}" data-action="close-menu">${numOf(s, current)}<span><span class="${s.key === current ? 'strong' : ''}">${s.label}</span><span class="small muted" style="display:block">${summaryOf(s, current)}</span></span></a>`;
  const weekly = flow.steps.filter((s) => s.phase === 'weekly');
  const prep = flow.steps.filter((s) => s.phase === 'prep');
  return html`<div class="sheet-back" data-action="close-menu"></div>
  <section class="sheet" role="dialog" aria-modal="true" aria-label="工作流程">
    <div class="grip" aria-hidden="true"></div>
    ${scope ? html`<div class="sheet-scope">${scope}</div>` : ''}
    <div class="lbl">一次準備${flow.prepDone ? '（已完成）' : ''}</div>${prep.map(row)}
    <div class="lbl">每週例行</div>${weekly.map(row)}
    ${extra}
    <div class="sheet-theme"><span class="small muted">配色</span>${themeSwitch(theme)}</div>
    <div class="actions"><a class="btn" href="#/settings" data-action="close-menu">計算設定</a><a class="btn" href="#/settings?backup=1" data-action="close-menu">備份與還原</a>${folder ? html`<button class="btn" data-action="folder-change">${icon('folder', 18)} 更換資料夾…</button>` : ''}</div>
  </section>`;
}

/** 步驟頁首：「第 N 步，共 6 步」→ h1 → 一句說明；右邊放頁首按鈕 */
/** 有檔案可匯入的步驟都能一次選整個資料夾 */
const FOLDER_STEPS = new Set(['timetable', 'moves', 'calendar', 'leave']);
const folderButton = () => html`<label class="btn ghost" title="瀏覽器可能問「要上傳檔案嗎」：檔案只在這台電腦讀取，不會傳出去。也可以把資料夾拖進視窗。">${icon('upload', 18)} 匯入整個資料夾…<input type="file" class="hidden" data-action="import-folder" webkitdirectory multiple></label>`;

export function stepHead(key, title, desc, actions = '') {
  const s = STEPS.find((x) => x.key === key);
  return html`<div class="page-head">
    <div><span class="lbl">${s ? `第 ${s.num} 步，共 6 步` : '設定'}</span><h1>${title}</h1>${desc ? html`<p class="sub">${desc}</p>` : ''}</div>
    ${actions || FOLDER_STEPS.has(key) ? html`<div class="actions no-print">${actions}${FOLDER_STEPS.has(key) ? folderButton() : ''}</div>` : ''}
  </div>`;
}

/** 空白狀態兩張選擇卡：建議做法（accent 框＋建議標籤）與替代做法 */
export function choiceCards(recommended, alternative) {
  return html`<div class="choices">
    <section class="card choice rec"><div class="card-head"><h3>${recommended.title}</h3><span class="pill ok">建議</span></div>
      <p class="small muted">${recommended.desc}</p>${recommended.body ?? ''}<div class="actions">${recommended.action}</div></section>
    <section class="card choice"><h3>${alternative.title}</h3>
      <p class="small muted">${alternative.desc}</p>${alternative.body ?? ''}<div class="actions">${alternative.action}</div></section>
  </div>`;
}

/** 選檔按鈕：選好檔案就開預覽對話框（DESIGN.md §1 第 5 條）；調課單、缺曠檔可以一次選多個 */
/** 課表、調課單一律收 Word 和 PDF */
const ACCEPT = { tt: '.docx,.pdf', mv: '.docx,.pdf' };
export function fileButton(kind, label, accept, primary = false) {
  return html`<label class="btn ${primary ? 'primary' : ''}">${icon('upload', 18)} ${label}<input type="file" class="hidden" accept="${ACCEPT[kind] ?? accept}" data-action="import-file" data-kind="${kind}" ${MULTI_KINDS.has(kind) ? 'multiple' : ''}></label>`;
}

/** 還沒開始時缺的是什麼 */
const TODO_NEED = { classes: '選要檢核的班級或學生', timetable: '匯入全校課表', calendar: '設定學期日期', moves: '匯入調課單，或確認本學期沒有調課', leave: '匯入缺曠紀錄' };
/** 「還差」要連到哪裡；沒有列的就是本頁上方 */
const fixRoute = (s) => (s.state !== 'attn' ? s.route : s.summary === '學分合計不符' ? '#/settings' : (s.key === 'moves' || s.key === 'leave') && s.summary.endsWith('件待處理') ? '#/todo' : s.route);

/**
 * 第 1～5 步頁底固定一個主要按鈕（第三批回饋規則 25）：完成是「下一步：第 N 步 ○○」，沒完成是「還差：○○」並連到該處。
 * 第 6 步只在第一次準備期間留「上一步」。
 */
export function prevNextBar(flow, current) {
  const i = flow.steps.findIndex((s) => s.key === current);
  if (i < 0) return '';
  const prev = flow.steps[i - 1];
  const next = flow.steps[i + 1];
  if (!next && !flow.guide) return '';
  const cur = flow.steps[i];
  const complete = cur.state === 'done' || cur.state === 'info';
  const need = cur.state === 'todo' ? (cur.summary.endsWith('名單是空的') ? cur.summary : TODO_NEED[cur.key]) : cur.key === 'moves' && cur.summary.endsWith('件待處理') ? cur.summary.replace('件', '件調課') : cur.summary;
  const href = next ? fixRoute(cur) : '';
  const nextText = next ? `下一步：第 ${next.num} 步 ${next.label}` : '';
  return html`<footer class="stepbar no-print">
    ${prev ? html`<a href="${prev.route}" class="btn ghost">${icon('left', 18)} 上一步：${prev.label}</a>` : html`<span></span>`}
    <span class="actions">${!next ? '' : complete ? html`<a href="${next.route}" class="btn primary">${nextText} ${icon('right', 18)}</a>`
      : html`${canGoNext(cur) ? html`<a href="${next.route}" class="btn ghost stepbar-skip">先到${nextText.slice(4)}</a>` : ''}<a href="${href}" class="btn primary" ${href === cur.route ? raw('data-action="page-top"') : ''}>還差：${need} ${icon('right', 18)}</a>`}</span>
  </footer>`;
}

/** 每一步要做到什麼（免學習方案第 2 點） */
const DONE_WHEN = {
  classes: '選好要檢核的班級或學生，名單裡有人', timetable: '每班都有課表，學分合計符合規定', calendar: '設定好學期日期，行事曆沒有還沒決定的項目',
  moves: '調課單都匯入，沒有待處理的調課', leave: '缺曠紀錄已匯入，而且驗算一致', overview: '影響結論的事都處理完，結果才能定案',
};
/** 還沒開始時，「現在該做什麼」寫的那一句 */
const NOT_YET = {
  classes: ['還沒選要檢核的班級或學生', '選班級或學生'], timetable: ['還沒有課表', '匯入全校課表'], calendar: ['還沒設定學期日期', '設定學期與行事曆'],
  moves: ['還沒匯入調課單', '匯入調課單，或確認沒有調課'], leave: ['還沒有缺曠紀錄', '匯入缺曠紀錄'],
};
const complete = (s) => s.state === 'done' || s.state === 'info';

/** 依資料狀態只挑一件事（免學習方案第 1 點）。回傳 { text, label, href } */
export function nextTask(flow, open = 0, final = null) {
  const step = flow.steps.slice(0, 5).find((s) => !complete(s));
  // 影響結論的事都處理完了：就是可以定案，剩下的只是可再核對
  if (final?.ok && step?.state !== 'todo') return { text: open ? `可以定案了（另有 ${open} 件可再核對）` : '可以定案了', label: '下載證據報告', href: '#/overview' };
  if (step?.state === 'todo') return { text: NOT_YET[step.key][0], label: NOT_YET[step.key][1], href: step.route };
  if (step) {
    const href = fixRoute(step);
    return { text: `第 ${step.num} 步${step.label}：${step.summary}`, label: href === '#/todo' ? '去處理' : href === '#/settings' ? '到計算設定修正' : `到第 ${step.num} 步`, href };
  }
  if (open) return { text: `有 ${open} 件待處理`, label: '去處理', href: '#/todo' };
  return { text: '資料都到齊了', label: '看檢核結果', href: '#/overview' };
}

/** 頁首底下的提示卡：這一步要做到什麼（只有步驟頁）＋現在該做什麼。已經在目的地就不重複放按鈕 */
export function nowCard(flow, route, { open = 0, final = null } = {}) {
  const cur = flow.steps.find((s) => s.key === route);
  const task = nextTask(flow, open, final);
  const ok = cur && (cur.key === 'overview' ? Boolean(final?.ok) : cur.state === 'done');
  const lack = !cur ? '' : cur.key === 'overview' ? (open ? `${open} 件待處理` : cur.summary) : cur.state === 'todo' ? TODO_NEED[cur.key] : cur.summary;
  const state = !cur ? '' : ok ? html`<b class="st-ok">✓ 已達成</b>` : cur.state === 'info' && cur.key !== 'overview' ? html`<span class="muted">● ${lack}</span>` : html`<b class="st-warn">! 還差：${lack}</b>`;
  const here = task.href === `#/${route}`;
  return html`<aside class="now-card no-print" aria-label="現在該做什麼">
    ${cur ? html`<p class="small">這一步要做到：${DONE_WHEN[cur.key]}　${state}</p>` : ''}
    <p class="now-task"><span><span class="small muted">現在該做什麼</span> <b>${task.text}</b></span>${here ? '' : html`<a class="btn sm" href="${task.href}">${task.label} ›</a>`}</p>
  </aside>`;
}

/** 頂部只用文字寫檢核對象人數；設定在第 1 步（第三批回饋第 03 項） */
export function scopeText(data) {
  if (!data.classes.length) return '';
  const total = data.classes.reduce((n, c) => n + trackedStudents(c).length, 0);
  return html`<span class="scope-text"><a class="small" href="#/classes" title="${scopeDetail(data)}" data-action="close-menu">檢核對象 ${total} 人</a></span>`;
}

/**
 * 頂部第一列的目前班級選單（DESIGN.md §3）：跨班（只有檢核結果有）、檢核中的班、不檢核的班、全校課表裡其他班（只看課表）
 * @param {{ label?: string, allowCross?: boolean, cross?: boolean }} opts
 */
export function classSelect(data, { label = '班級', allowCross = false, cross = false, id = 'class-switch' } = {}) {
  const others = Object.entries(data.school?.classes ?? {}).filter(([k]) => !data.classes.some((c) => c.classKey === k));
  if (!data.classes.length && !others.length) return '';
  const on = data.classes.filter((c) => c.scope !== 'none');
  const off = data.classes.filter((c) => c.scope === 'none');
  const isCross = allowCross && cross;
  const opt = (c) => html`<option value="${c.id}" ${!isCross && c.id === data.currentClassId ? 'selected' : ''}>${c.name}${c.scope === 'students' ? `（挑 ${trackedStudents(c).length} 位）` : c.scope === 'class' ? '（整班）' : ''}</option>`;
  return html`<select id="${id}" class="class-pick" data-action="class-switch" aria-label="${label}" title="${label}">
    ${!isCross && !data.classes.some((c) => c.id === data.currentClassId) ? html`<option value="" disabled selected>選一班</option>` : ''}
    ${allowCross && (trackedClasses(data).length > 1 || cross) ? html`<option value="__all__" ${isCross ? 'selected' : ''}>所有 0 學分檢核對象（跨班）</option>` : ''}
    ${on.length ? html`<optgroup label="檢核中">${on.map(opt)}</optgroup>` : ''}
    ${off.length ? html`<optgroup label="不檢核">${off.map(opt)}</optgroup>` : ''}
    ${others.length ? html`<optgroup label="其他班（只看課表）">${others.map(([k, sc]) => html`<option value="school:${k}">${sc.className}</option>`)}</optgroup>` : ''}
  </select>`;
}
