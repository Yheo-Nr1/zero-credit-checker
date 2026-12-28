// 外框（DESIGN.md §3、§4）：頂部第一列、流程導覽列、手機步驟選單、步驟頁首、空白狀態選擇卡、上一步／下一步列
import { html, icon, raw, modeLabel, officialOf } from '../ui.js';
import { STEPS, canGoNext } from '../flow.js';
import { trackedStudents, trackedClasses } from '../model.js';
import { scopeSummary, scopeDetail } from './classes.js';
import { MULTI_KINDS } from '../importbatch.js';
import { crossOptions } from './rangecard.js';

const numOf = (s, current) => {
  const cls = s.key === current ? ' now' : s.state === 'done' ? ' done' : s.state === 'attn' ? ' attn' : s.state === 'blocked' ? ' blocked' : '';
  return html`<span class="num${cls}" aria-hidden="true">${s.num}</span>`;   // 一律寫 1～6，看得出共幾步
};
const STATE_WORD = { info: '有資料', done: '已完成', attn: '待處理', todo: '未開始', blocked: '資料不足' };
/** 目前步驟沒完成時摘要寫「進行中」（模擬頁 第一次準備.html）；完成加 ✓、待處理加 ! */
const summaryOf = (s, current) => (s.key === current && s.state === 'todo' ? '進行中' : s.state === 'done' ? `✓ ${s.summary}` : s.state === 'attn' ? `! ${s.summary}` : s.summary);

function stepLink(s, current) {
  const cur = s.key === current;
  return html`<a href="${s.route}" data-nav="root" class="st${cur ? ' on' : ''}" aria-current="${cur ? 'page' : 'false'}" aria-label="第 ${s.num} 步 ${s.label}：${STATE_WORD[s.state]}，${s.summary}" title="${s.label}：${s.summary}">${numOf(s, current)}<span><b>${s.label}</b><small>${summaryOf(s, current)}</small></span></a>`;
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
  return html`<button class="btn sm flow-m" data-action="ui-toggle" data-key="stepMenu" aria-expanded="${!!open}" aria-haspopup="dialog">${here ? '工作流程' : s ? html`第 ${s.num} 步／6<span class="m-label">・${s.label}</span>` : '設定'}<span class="small">${right ? html`<span class="right">${right}</span> ` : ''}${open ? '▴' : '▾'}</span></button>`;
}

/** 配色：淺色／深色／跟隨系統（DESIGN.md §2） */
export function themeSwitch(theme = 'system') {
  const opt = (v, label, ic) => html`<button type="button" data-action="theme" data-value="${v}" aria-pressed="${theme === v}" aria-label="配色：${label}" title="配色：${label}">${icon(ic, 18)}</button>`;
  return html`<span class="seg theme-seg" role="group" aria-label="配色">${opt('light', '淺色', 'sun')}${opt('dark', '深色', 'moon')}${opt('system', '跟隨系統', 'monitor')}</span>`;
}

export function stepMenu(flow, current, scope = '', theme = 'system', folder = false, extra = '') {
  const row = (s) => html`<a href="${s.route}" data-nav="root" class="sr" aria-current="${s.key === current ? 'page' : 'false'}" data-action="close-menu">${numOf(s, current)}<span><span class="${s.key === current ? 'strong' : ''}">${s.label}</span><span class="block small muted">${summaryOf(s, current)}</span></span></a>`;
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
    <div class="actions"><a class="btn" href="#/settings" data-nav="root" data-action="close-menu">設定</a><a class="btn" href="#/settings?backup=1" data-nav="root" data-action="close-menu">備份與還原</a>${folder ? html`<button class="btn" data-action="folder-change">${icon('folder', 18)} 更換資料夾…</button>` : ''}</div>
  </section>`;
}

/** 步驟頁首：h1 → 一句說明；右邊放頁首按鈕。「第 N 步」寫在上面的位置列（設計稿第 7 項） */
/** 有檔案可匯入的步驟都能一次選整個資料夾 */
const FOLDER_STEPS = new Set(['timetable', 'moves', 'calendar', 'leave']);
const folderButton = () => html`<label class="btn ghost" title="瀏覽器可能問「要上傳檔案嗎」：檔案只在這台電腦讀取，不會傳出去。也可以把資料夾拖進視窗。">${icon('upload', 18)} 匯入整個資料夾…<input type="file" class="hidden" data-action="import-folder" webkitdirectory multiple></label>`;

/**
 * 同一區的提示合成一則（設計稿第 19 項）：依嚴重度排序，先「要處理」（danger、warn）再「資訊」（info、ok）。
 * 傳入各則提示的 html（空字串略過）；只有一則時原樣回傳。
 */
const NOTE_RANK = { danger: 0, warn: 1, info: 2, ok: 3 };
export function noteStack(...parts) {
  const list = parts.map(String).filter((x) => x.trim());
  if (list.length < 2) return raw(list[0] ?? '');
  const rank = (x) => NOTE_RANK[/class="note (danger|warn|info|ok)\b/.exec(x)?.[1]] ?? 2;
  return raw(`<div class="note-stack">${list.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([x]) => x).join('')}</div>`);
}

/** 同一個動作的不同格式（例如下載 PDF／Excel）才收進下拉（第 13 項）；會做事的功能不要用這個 */
export function moreMenu(items, label = '其他方式') {
  const list = items.filter(Boolean);
  return list.length ? html`<details class="more"><summary class="btn">${label} ▾</summary><div class="pop more-menu">${list}</div></details>` : '';
}

/**
 * 步驟頁頁首：actions 放這一步最該做的事（主要按鈕）；more 是其他做法。
 * 第 13 項（通案）：會做事的功能一律是看得到的按鈕，不收進下拉選單；次要做法用 ghost 樣式排在主要按鈕後面。
 */
export function stepHead(key, title, desc, actions = '', more = []) {
  const extra = [...more, FOLDER_STEPS.has(key) ? folderButton() : ''].filter(Boolean);
  const menu = extra.length ? html`<span class="head-more">${extra}</span>` : '';
  return html`<div class="page-head">
    <div><h1>${title}</h1>${desc ? html`<p class="sub">${desc}</p>` : ''}${DONE_WHEN[key] ? html`<p class="small muted step-done">做到這樣就完成：${DONE_WHEN[key]}。</p>` : ''}</div>
    ${actions || menu ? html`<div class="actions no-print">${actions}${menu}</div>` : ''}
  </div>`;
}

/** 標題下的算法標示（設計稿第 9 項）：各頁只顯示用哪一種，要改到計算設定 */
export function modeTag(app) {
  return html`<span class="mode-tag no-print">依「${modeLabel(officialOf(app.data))}」（正式）<a href="#/settings?tab=rules">改算法</a></span>`;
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
/** primary：true＝主要按鈕、'ghost'＝選單裡的項目、false＝一般 */
export function fileButton(kind, label, accept, primary = false) {
  return html`<label class="btn ${primary === 'ghost' ? 'ghost' : primary ? 'primary' : ''}">${icon('upload', 18)} ${label}<input type="file" class="hidden" accept="${ACCEPT[kind] ?? accept}" data-action="import-file" data-kind="${kind}" ${MULTI_KINDS.has(kind) ? 'multiple' : ''}></label>`;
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
    ${prev ? html`<a href="${prev.route}" data-nav="root" class="btn ghost">${icon('left', 18)} 上一步：${prev.label}</a>` : html`<span></span>`}
    <span class="actions">${!next ? '' : complete ? html`<a href="${next.route}" data-nav="root" class="btn primary">${nextText} ${icon('right', 18)}</a>`
      : html`${canGoNext(cur) ? html`<a href="${next.route}" data-nav="root" class="btn ghost stepbar-skip">先到${nextText.slice(4)}</a>` : ''}<a href="${href}" data-nav="root" class="btn primary" ${href === cur.route ? raw('data-action="page-top"') : ''}>還差：${need} ${icon('right', 18)}</a>`}</span>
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
    return { text: `第 ${step.num} 步${step.label}：${step.summary}`, label: href === '#/todo' ? '去處理' : href === '#/settings' ? '到設定修正' : `到第 ${step.num} 步`, href };
  }
  if (open) return { text: `有 ${open} 件待處理`, label: '去處理', href: '#/todo' };
  return { text: '資料都到齊了', label: '看檢核結果', href: '#/overview' };
}

/**
 * 頂端一行待辦（設計稿第 13 項）：只有在有事時出現，待處理頁是唯一的待辦清單。
 * final.ok＝影響結論的事都處理完，剩下的只是可再核對。
 */
/** 第 10 項：頁首固定「待處理 N」按鈕（儲存狀態旁）：有事橘色、沒事灰色；取代每頁那一行「還有 N 件…」 */
export function todoButton(issues, open = false) {
  const n = issues?.open.length ?? 0;
  return html`<button type="button" class="btn sm todo-btn${n ? ' has' : ''}" data-action="ui-toggle" data-key="todoSide" aria-expanded="${!!open}" aria-haspopup="dialog" title="${n ? `還有 ${n} 件要處理，點開看是哪幾件` : '目前沒有要處理的事'}">待處理 <b>${n}</b></button>`;
}

/** 第 10 項：點「待處理 N」打開的側邊清單：依步驟分組，每件都能直接跳到那一筆 */
export function todoSide(issues, { stepOf, hrefOf }) {
  const open = issues?.open ?? [];
  const groups = STEPS.map((s) => ({ s, items: open.filter((it) => stepOf(it) === s.key) })).filter((g) => g.items.length);
  return html`<div class="side-back no-print" data-action="ui-toggle" data-key="todoSide"></div>
  <aside class="drawer todo-side no-print" role="dialog" aria-modal="true" aria-labelledby="todo-side-title">
    <header class="todo-side-head"><h2 id="todo-side-title" tabindex="-1">待處理（${open.length} 件）</h2>
      <button type="button" class="btn sm ghost" data-action="ui-toggle" data-key="todoSide" aria-label="關閉待處理清單">✕</button></header>
    ${open.length ? groups.map(({ s, items }) => html`<section class="todo-side-group">
        <h3><span class="num attn" aria-hidden="true">${s.num}</span> ${s.label} <small>${items.length} 件</small></h3>
        <ul>${items.map((it) => html`<li><a href="${hrefOf(it)}" data-action="todo-side-go">${it.title}${it.detail ? html`<small>${it.detail}</small>` : ''}<span class="go">前往 ›</span></a></li>`)}</ul>
      </section>`)
    : html`<p class="muted">目前沒有要處理的事。</p>`}
    <p class="small"><a href="#/todo" data-action="todo-side-go">看完整待處理頁（含已處理的）›</a></p>
  </aside>`;
}

/** 第 10 項：下載報告／總表時還有未處理項目，跳一次確認並列出 */
export function openAskDialog(app) {
  const ask = app.ui.openAsk;
  if (!ask) return '';
  const shown = ask.list.slice(0, 8);
  return html`<div class="dialog-back no-print"><section class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="open-ask-title">
    <header><h2 id="open-ask-title" tabindex="-1">還有 ${ask.list.length} 件沒處理，仍要下載嗎？</h2></header>
    <div class="body">
      <ul class="open-ask-list">${shown.map((it) => html`<li>${it.title}</li>`)}${ask.list.length > shown.length ? html`<li class="muted">等 ${ask.list.length} 件</li>` : ''}</ul>
      <p class="small muted">這些項目可能讓報告的數字還不是最後結果。這次確認後，同樣的資料不會再問。</p>
    </div>
    <footer><button type="button" class="btn" data-action="open-ask-no">取消</button>
      <button type="button" class="btn" data-action="open-ask-list">先去處理</button>
      <button type="button" class="btn primary" data-action="open-ask-yes">仍要下載</button></footer>
  </section></div>`;
}

/** 頂部只用文字寫檢核對象人數；設定在第 1 步（第三批回饋第 03 項） */
export function scopeText(data) {
  if (!data.classes.length) return '';
  const total = data.classes.reduce((n, c) => n + trackedStudents(c).length, 0);
  return html`<span class="scope-text"><a class="small" href="#/classes" title="${scopeDetail(data)}" data-action="close-menu">檢核對象 ${total} 人</a></span>`;
}

/**
 * 頂部第一列的目前班級選單（DESIGN.md §3）：全校與各年級（檢核結果、待處理有）、檢核中的班、不檢核的班、全校課表裡其他班（只看課表）
 * @param {{ label?: string, allowCross?: boolean, cross?: boolean }} opts
 */
export function classSelect(data, { label = '班級', allowCross = false, cross = false, range = null, id = 'class-switch' } = {}) {
  const others = Object.entries(data.school?.classes ?? {}).filter(([k]) => !data.classes.some((c) => c.classKey === k));
  if (!data.classes.length && !others.length) return '';
  const on = data.classes.filter((c) => c.scope !== 'none');
  const off = data.classes.filter((c) => c.scope === 'none');
  const isCross = allowCross && cross;
  const opt = (c) => html`<option value="${c.id}" ${!isCross && c.id === data.currentClassId ? 'selected' : ''}>${c.name}${c.scope === 'students' ? `（挑 ${trackedStudents(c).length} 位）` : c.scope === 'class' ? '（整班）' : ''}</option>`;
  return html`<select id="${id}" class="class-pick" data-action="class-switch" aria-label="${label}" title="${label}">
    ${!isCross && !data.classes.some((c) => c.id === data.currentClassId) ? html`<option value="" disabled selected>選一班</option>` : ''}
    ${allowCross && (trackedClasses(data).length > 1 || cross) ? html`<optgroup label="整批">${crossOptions(data).map((o) => html`<option value="${o.value}" ${isCross && (o.range?.grade ?? null) === (range?.grade ?? null) ? 'selected' : ''}>${o.label}</option>`)}</optgroup>` : ''}
    ${on.length ? html`<optgroup label="檢核中">${on.map(opt)}</optgroup>` : ''}
    ${off.length ? html`<optgroup label="不檢核">${off.map(opt)}</optgroup>` : ''}
    ${others.length ? html`<optgroup label="其他班（只看課表）">${others.map(([k, sc]) => html`<option value="school:${k}">${sc.className}</option>`)}</optgroup>` : ''}
  </select>`;
}
