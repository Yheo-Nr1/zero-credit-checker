// 外框（DESIGN.md §3、§4）：頂部第一列、流程導覽列、手機步驟選單、步驟頁首、空白狀態選擇卡、上一步／下一步列
import { html, icon, raw, modeLabel, officialOf } from '../ui.js';
import { STEPS, canGoNext } from '../flow.js';
import { trackedStudents, trackedClasses, normGrade } from '../model.js';
import { gradeOfClass, GRADE_NAMES, compareClassName } from '../dashboard.js';
import { gradeOfName } from '../calendar-list.js';
import { scopeSummary, scopeDetail } from './classes.js';
import { MULTI_KINDS } from '../importbatch.js';

const numOf = (s, current) => {
  const cls = s.key === current ? ' now' : s.state === 'done' ? ' done' : s.state === 'attn' ? ' attn' : s.state === 'blocked' ? ' blocked' : '';
  return html`<span class="num${cls}" aria-hidden="true">${s.num}</span>`;   // 一律寫 1～6，看得出共幾步
};
const STATE_WORD = { info: '有資料', done: '已完成', attn: '待處理', todo: '未開始', blocked: '資料不足' };
/** 目前步驟沒完成時摘要寫「進行中」（模擬頁 第一次準備.html）；完成加 ✓、待處理加 ! */
const summaryOf = (s, current) => (s.key === current && s.state === 'todo' ? '進行中' : s.state === 'done' ? `✓ ${s.summary}` : s.state === 'attn' ? `! ${s.summary}` : s.summary);

function stepLink(s, current, dates = {}) {
  const cur = s.key === current;
  // 摘要已經寫了日期（例如「手動登記到 12/2」）就不重複；日期未知不寫，避免雜訊
  const when = dates[s.key] && !s.summary.includes(dates[s.key].replace(/^\D+/, '').split(' ')[0]) ? dates[s.key] : '';
  // 六張卡同高：狀態（含資料日期）最多兩行，超過用刪節號；完整文字在 title 與 aria-label（使用者 2026-12-28）
  return html`<a href="${s.route}" data-nav="root" class="st${cur ? ' on' : ''}" aria-current="${cur ? 'page' : 'false'}" aria-label="第 ${s.num} 步 ${s.label}：${STATE_WORD[s.state]}，${s.summary}${when ? `，${when}` : ''}" title="${s.label}：${summaryOf(s, current)}${when ? `（${when}）` : ''}">${numOf(s, current)}<b class="st-t">${s.label}</b><small class="st-sum">${summaryOf(s, current)}${when ? html`<br><span class="st-date">${when}</span>` : ''}</small></a>`;
}

/** 桌機流程導覽列（DESIGN.md §4）：六步永遠全部顯示，分「一次準備」「每週例行」兩組 */
/** dates：各步驟的資料更新日（「資料更新」併進步驟卡，使用者 2026-12-28 定案的設計稿） */
export function flowNav(flow, current, dates = {}) {
  const arrow = html`<span class="flow-arrow" aria-hidden="true">${icon('right', 16)}</span>`;
  const group = (phase, label) => {
    const steps = flow.steps.filter((s) => s.phase === phase);
    return html`<div class="flow-group" role="group" aria-label="${label}">
      <span class="lbl">${label}（第 ${steps[0].num}～${steps.at(-1).num} 步）</span>
      <div class="flow-steps">${steps.map((s, i) => html`${i ? arrow : ''}${stepLink(s, current, dates)}`)}</div></div>`;
  };
  // 第 1～3 步和第 4～6 步之間一條淡分隔線，和步驟卡同高；兩組換成上下兩列時藏起來（使用者 2026-12-28）
  return html`<nav class="flow" aria-label="工作流程">${group('prep', '一次準備')}<span class="flow-div" aria-hidden="true"></span>${group('weekly', '每週例行')}</nav>`;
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
export function stepHead(key, title, desc, actions = '', more = [], danger = '') {
  const extra = [...more, FOLDER_STEPS.has(key) ? folderButton() : ''].filter(Boolean);
  const menu = extra.length ? html`<span class="head-more">${extra}</span>` : '';
  // 說明文字三層（使用者 2026-12-28 定案的設計稿）：標題下一句話；完成條件變成狀態列（main 畫在 page-head 後面）；細節規則在「這頁怎麼用」
  return html`<div class="page-head" ${key ? raw(`data-step="${key}"`) : ''}>
    <div class="ph-main"><h1>${title}</h1>${desc ? html`<p class="sub">${desc}</p>` : ''}</div>
    <div class="actions no-print">${actions}${menu}${helpButton(key ?? 'settings')}${danger}</div>
  </div>`;
}

/** 「這頁怎麼用」按鈕：右上角有字的按鈕，打開右側說明欄 */
export const helpButton = (key) => (HELP[key] ? html`<button type="button" class="btn sm help-btn" data-action="help-open" data-v="${key}" aria-haspopup="dialog">${icon('help', 16)} 這頁怎麼用</button>` : '');

/**
 * 狀態列（第二層）：取代「做到這樣就完成」。✓ 已完成＋完成條件；! 還差什麼＋處理按鈕；● 還沒開始＋該做的事。
 * flow 是 flowStatus 的結果；回傳空字串＝這頁不畫（檢核結果有自己的結論列）。
 */
export function statusBar(flow, key, pageWarn = '') {
  const s = flow?.steps.find((x) => x.key === key);
  if (!s || key === 'overview') return '';
  // 這頁還有要決定的事（例如考試怎麼扣）就不寫「已完成」，免得狀態列和頁面上的提醒互相矛盾
  // pageWarn 可帶一顆按鈕（設計稿 P03：「! 還差 1 件　高一丙班名單是空的　［貼上高一丙班名單］」）
  if (pageWarn) {
    const w = typeof pageWarn === 'string' ? { text: pageWarn } : pageWarn;
    return html`<div class="status-bar warn" role="status"><b>! 還差${w.count ? ` ${w.count} 件` : ''}</b><span>${w.text}</span>${w.action ?? ''}</div>`;
  }
  // 「有資料」不是完成：寫明缺什麼、目前用的是哪些資料，不能說「已完成」（設計稿 P07：● 還沒匯入缺曠檔）
  if (s.state === 'info') return html`<div class="status-bar info" role="status"><b>● ${INFO_TITLE[key] ?? STATE_WORD.info}</b><span>${s.detail ?? s.summary}</span></div>`;
  if (complete(s)) return html`<div class="status-bar ok" role="status"><b>✓ 已完成</b><span>${DONE_WHEN[key]}</span></div>`;
  if (s.state === 'todo') return html`<div class="status-bar info" role="status"><b>● 還沒開始</b><span>${NOT_YET[key]?.[0] ?? s.summary}</span></div>`;
  const href = fixRoute(s);
  const here = href === s.route;
  // 要處理的地方就是本頁：按「查看清單」捲到本頁那份清單（沒有就打開待處理清單）
  return html`<div class="status-bar warn" role="status"><b>! 還差</b><span>${s.summary}</span>${here ? html`<button type="button" class="btn sm no-print" data-action="status-go">查看清單 ↓</button>` : html`<a class="btn sm" href="${href}" data-nav="root">去處理 ${icon('right', 16)}</a>`}</div>`;
}

/**
 * 第三層「這頁怎麼用」：每頁的完成條件與規則說明。只放說明，不放任何功能（功能都在頁面上）。
 * done＝這一步要做到；items＝[標題, 一兩句說明]。
 */
export const HELP = {
  classes: { items: [['名冊', '匯入全校學生名冊後，每班預設整班檢核。名單可從 Excel 或 Word 複製貼上。'], ['檢核範圍', '要只檢核部分學生，在班級列按「改檢核範圍」挑人；不檢核的班仍可看課表。'], ['範圍由頁首決定', '要看哪一班或全校，一律在頁首「目前查看」切換。']] },
  timetable: { items: [['全校課表', '匯入學校的 Word 或文字型 PDF 課表，一次就有全校各班。'], ['課表版本', '學期中換課表時再匯入新的一份，系統依起用日期分成不同版本。'], ['學分合計', '各科每週節數和學分要相符；不符的在「設定」的科目學分修正。']] },
  calendar: { items: [['學期日期', '開學日與休業式決定應出席節數的範圍。'], ['不上課的節次', '假日、考試、停課等不上課的節次，不算進應出席節數；各類別上不上課，在「設定」調整。'], ['考試那天', '自動套用：整天考整天不上課；只考上午、考完就放學，下午也不上課。只有只考上午、考完照常上課，才在那一筆按「考完照常上課」改成只有考試節次不上課。'], ['休業式', '上午照常上課，只有下午第 5～7 節不列入。'], ['待確認', '從行事曆檔匯入但看不出那天上不上課的項目，按「採用」前都算照常上課。']] },
  moves: { items: [['匯入調課單', '每週把學校的 Word 調課單匯入，系統依日期節次核對全校課表；後發的單自動取代先前的單。電腦上也可以把檔案直接拖進視窗。'], ['待確認', '調課單和課表對不上的會列出來，確認前照原課表計算。'], ['問題清單', '調課單的問題逐條列在本頁上方，按「前往修正」就地處理。'], ['都匯入了', '本學期調課單都匯入後按「現在確認…」，下載正式報告時才不會再問。']] },
  leave: { items: [['缺曠紀錄', '匯入學務處系統匯出的缺曠檔（.xls、.xlsx）；同一段日期重複匯入會自動合併。'], ['計入 1/3', '曠課、事假、缺計入缺課；病假、公假等不計入。'], ['週課表補登', '點名不確實時，在週課表直接補登學生出缺，補登疊在匯入的紀錄上。']] },
  overview: { items: [['能不能定案', '影響結論的事都處理完才能定案；只是可再核對的事不影響結論。'], ['算法', '正式判定依設定裡選的算法，其他算法只供參考試算。'], ['下載', '證據報告、預警單、班級總表以班為單位；全校時每班一個資料夾。'], ['符號', '✓ 沒問題，! 要注意或預警，✕ 已達 1/3（要 0 分）。']] },
  roll: { items: [['補登', '點一格切換出缺；補登的紀錄疊在學務處的缺曠檔上，不會改到匯入的原始資料，可隨時改回。'], ['範圍', '要補登哪一班，在頁首「目前查看」切換。']] },
  settings: { items: [['立即重算', '改了設定所有判定立即重算，報表會記下用的規則。'], ['還原', '改過的項目標「已改過」，可以單項或整區還原預設。']] },
  student: { items: [['還差幾節達 0 學分', '再缺幾節就達到全學期 1/3，這科 0 學分。'], ['算法', '正式判定依設定裡選的算法；其他算法的數字只供參考。'], ['回到原頁', '左上角「回」會回到你點進來的那一頁。']] },
};
HELP.subject = HELP.student;

/** 右側說明欄 */
export function helpSide(key) {
  const h = HELP[key];
  if (!h) return '';
  return html`<div class="side-back no-print" data-action="help-close"></div>
  <aside class="drawer help-side no-print" role="dialog" aria-modal="true" aria-labelledby="help-side-title">
    <header class="todo-side-head"><h2 id="help-side-title" tabindex="-1">這頁怎麼用</h2>
      <button type="button" class="btn sm ghost" data-action="help-close" aria-label="關閉說明">✕</button></header>
    ${DONE_WHEN[key] ? html`<section class="help-item"><h3>這一步要做到</h3><p>${DONE_WHEN[key]}。</p></section>` : ''}
    ${h.items.map(([t, d]) => html`<section class="help-item"><h3>${t}</h3><p>${d}</p></section>`)}
    <p class="small muted">這裡只放說明，所有功能都在頁面上。</p>
  </aside>`;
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
const ACCEPT = { tt: '.docx,.pdf,.zip', mv: '.docx,.pdf,.zip' };
/** primary：true＝主要按鈕、'ghost'＝選單裡的項目、false＝一般 */
export function fileButton(kind, label, accept, primary = false) {
  return html`<label class="btn ${primary === 'ghost' ? 'ghost' : primary ? 'primary' : ''}">${icon('upload', 18)} ${label}<input type="file" class="hidden" accept="${ACCEPT[kind] ?? accept}" data-action="import-file" data-kind="${kind}" ${MULTI_KINDS.has(kind) ? 'multiple' : ''}></label>`;
}

/** 還沒開始時缺的是什麼 */
const TODO_NEED = { classes: '選要檢核的班級或學生', timetable: '匯入全校課表', calendar: '設定學期日期', moves: '匯入調課單，或確認本學期沒有調課', leave: '匯入缺曠紀錄' };
/** 「還差」要連到哪裡；沒有列的就是本頁上方 */
// 調課單的問題清單就在調課單頁（2026-12-29 第五批第 2 項），不再跳到「待處理」
const fixRoute = (s) => (s.state !== 'attn' ? s.route : s.summary === '學分合計不符' ? '#/settings' : s.key === 'leave' && s.summary.endsWith('件待處理') ? '#/todo' : s.route);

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
  classes: '選好要檢核的班級或學生，名單裡有人', timetable: '每班都有課表，學分合計符合規定', calendar: '開學日、休業式都填好，固定行事都有日期，行事曆項目沒有待確認',
  moves: '沒有待處理的調課單問題', leave: '缺曠紀錄已匯入，而且驗算一致', overview: '影響結論的事都處理完，結果才能定案',
};
/** 有資料但還沒完成時，狀態列的標題 */
const INFO_TITLE = { leave: '還沒匯入缺曠檔', timetable: '課表還不齊' };
/** 還沒開始時，「現在該做什麼」寫的那一句 */
const NOT_YET = {
  classes: ['還沒選要檢核的班級或學生', '選班級或學生'], timetable: ['還沒有課表', '匯入全校課表'], calendar: ['還沒設定學期日期', '設定學期與行事曆'],
  moves: ['還沒匯入調課單', '匯入調課單，或確認沒有調課'], leave: ['還沒有缺曠紀錄', '匯入缺曠紀錄'],
};
const complete = (s) => s.state === 'done' || s.state === 'info';

/** 依資料狀態只挑一件事（免學習方案第 1 點）。回傳 { text, label, href } */
export function nextTask(flow, open = 0, final = null) {
  const step = flow.steps.slice(0, 5).find((s) => !complete(s));
  // 課表不齊：結果是暫定的，不能寫「資料都到齊了」
  if (!open && ['temp', 'none'].includes(final?.key) && step?.state !== 'todo') return { text: '課表還不齊，結果是暫定的', label: '到課表匯入', href: '#/timetable' };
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
/**
 * 頁首「目前查看」選單（2026-12-28 第 1 項定案）：預設檢核全校，選單只決定「看哪裡」。
 * 第一項固定「全校」，接著依年級分組：每組先「整個年級」，再列課表裡有的每一班。
 * 不再分「檢核中／不檢核／只看課表」；設為不檢核的班照樣可選，只在名稱後註明，設定在進階設定改。
 */
export function classSelect(data, { label = '班級', allowCross = false, cross = false, range = null, id = 'class-switch' } = {}) {
  const others = Object.entries(data.school?.classes ?? {}).filter(([k]) => !data.classes.some((c) => c.classKey === k));
  if (!data.classes.length && !others.length) return '';
  const isCross = allowCross && cross;
  const people = (list) => list.reduce((n, c) => n + trackedStudents(c).length, 0);
  const rows = [
    ...data.classes.map((c) => ({ g: gradeOfClass(data, c), name: c.name, value: c.id, cls: c })),
    ...others.map(([k, sc]) => ({ g: normGrade(sc.grade) ?? gradeOfName(data, sc.className) ?? 0, name: sc.className, value: `school:${k}`, cls: null })),
  ].sort((a, b) => compareClassName(a.name, b.name));
  const grades = [1, 2, 3, 0].map((g) => ({ g, list: rows.filter((r) => r.g === g) })).filter((x) => x.list.length);
  const tag = (c) => (!c ? '' : c.scope === 'none' ? '・不檢核' : c.scope === 'students' ? `・只挑 ${trackedStudents(c).length} 位` : '');
  const opt = (r) => html`<option value="${r.value}" ${!isCross && r.cls && r.cls.id === data.currentClassId ? 'selected' : ''}>${r.name}${tag(r.cls)}</option>`;
  const all = trackedClasses(data);
  const inGrade = (g) => all.filter((c) => gradeOfClass(data, c) === g);
  return html`<select id="${id}" class="class-pick" data-action="class-switch" aria-label="${label}" title="${label}">
    ${!isCross && !data.classes.some((c) => c.id === data.currentClassId) ? html`<option value="" disabled selected>選一班</option>` : ''}
    <option value="__all__" ${isCross && range?.grade == null ? 'selected' : ''}>全校（${people(all)} 人）</option>
    ${grades.map(({ g, list }) => html`<optgroup label="${GRADE_NAMES[g]}">
      ${grades.length > 1 && g ? html`<option value="__grade:${g}" ${isCross && range?.grade === g ? 'selected' : ''}>整個${GRADE_NAMES[g]}（${people(inGrade(g))} 人）</option>` : ''}
      ${list.map(opt)}
    </optgroup>`)}
  </select>`;
}
