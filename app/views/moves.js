// 第 4 步 調課單：匯入調課單（預覽對話框）、調課紀錄、待確認的調課、手動新增、「本學期沒有調課」
import { html, raw, fmtDate, periodLabel, icon, todayIso, readableDates } from '../ui.js';
import { moveNote } from './movenote.js';
import { movesStatus } from './movesconfirm.js';
import { manualCheck, sideNote, goBlock } from './movecheck.js';
import { stepHead, choiceCards, fileButton } from './shell.js';
import { trackedKeys, leftoverMovesOf } from '../school.js';
import { schoolClassOf } from '../model.js';
import { resolveMoves, issuedDateOf, sheetLabel } from '../../src/schedule.js';
import { noticeKey } from '../../src/move-notices.js';
import { dates } from '../../src/index.js';

const PERIODS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** 「到調課單」指到的那幾筆（app.ui.moveAt：單號清單，或 'pending'） */
const isAt = (app, m) => (app.ui.moveAt === 'pending' ? !!m.pending : !!app.ui.moveAt?.includes(m.id));
const AT_PILL = html`<span class="pill info no-print">● 前往的這一筆</span> `;

export function movesView(app, cls, result) {
  const head = () => stepHead('moves', '調課單', '調課單套用在全校每日課表；這裡列出目前班級的調課。學校每週發的調課單匯入後，系統依日期節次核對課表。在電腦上也可以把檔案直接拖進視窗。', cls ? html`${manualButton}${fileButton('mv', '匯入調課單…', '.docx', true)}` : fileButton('mv', '匯入調課單…', '.docx', true));
  if (!cls) return html`<div class="page">${head()}<div class="card empty-state">請先到第 1 步建立班級，或到第 2 步匯入課表。</div></div>`;
  const noMoves = app.data.settings.noMoves;
  const all = app.ui.movesAll;
  const elsewhere = all ? '' : pendingElsewhere(app, cls);
  if (!cls.moves.length && !all) {
    return html`<div class="page">${stepHead('moves', noMoves ? '調課單' : '還沒有調課單', '選學校的 Word 調課單，系統會依日期節次核對全校課表，有問題的標紅黃讓你確認。在電腦上也可以把檔案直接拖進視窗。')}
      ${elsewhere}
      ${noMoves ? html`<div class="note ok">✓ 已標記「本學期沒有調課」，這一步算完成。之後有調課單隨時可以匯入。</div>` : ''}
      ${choiceCards(
        { title: '匯入調課單', desc: '調課單的 Word 檔（.docx）或文字型 PDF。可以一次選多個檔，系統會整份讀入全校調課，0 學分檢核對象的班先列出來。', action: fileButton('mv', '匯入調課單…', '.docx', true) },
        noMoves
          ? { title: '取消「沒有調課」標記', desc: '這一步會回到未完成。', action: html`<button class="btn" data-action="no-moves" data-value="0">取消標記</button>` }
          : { title: '本學期沒有調課', desc: '按了會把這一步標為完成；之後有調課單隨時可以再匯入。', action: html`<button class="btn" data-action="no-moves" data-value="1">本學期沒有調課</button>` },
      )}
      <div class="actions no-print">${manualButton}</div>
      ${manualDialog(app, cls)}
    </div>`;
  }
  const schoolN = Object.values(app.data.school?.classes ?? {}).reduce((n, sc) => n + (sc.moves?.length ?? 0), 0);
  const toggle = html`<div class="seg" role="group" aria-label="顯示範圍"><button aria-pressed="${!all}" data-action="ui" data-key="movesAll" data-value="">${cls.name}（${cls.moves.length} 筆）</button><button aria-pressed="${!!all}" data-action="ui" data-key="movesAll" data-value="1">全校（${schoolN} 筆）</button></div>`;
  return html`<div class="page">${head()}<div class="toolbar no-print"><span class="small muted">顯示</span>${toggle}</div>${movesStatus(app.data)}${leftoverNotes(app, all ? Object.keys(app.data.school?.classes ?? {}) : [cls.classKey])}${all ? schoolMoves(app) : html`${elsewhere}${moveNote(app)}${movesTab(app, cls, result)}`}${manualDialog(app, cls)}</div>`;
}

/** 導覽列的「N 筆待確認」算的是所有檢核班；不在目前班級的要指出是哪一班 */
function pendingElsewhere(app, cls) {
  const rows = (app.data.classes ?? []).filter((c) => (c.scope ?? 'class') !== 'none' && c.id !== cls.id)
    .map((c) => ({ name: c.name, n: (schoolClassOf(app.data, c)?.moves ?? []).filter((m) => m.pending).length }))
    .filter((r) => r.n);
  if (!rows.length) return '';
  return html`<div class="note warn">! ${rows.map((r) => `${r.name}有 ${r.n} 筆待確認`).join('、')}，目前顯示的是${cls.name}。 <button class="dash-link" data-action="ui" data-key="movesAll" data-value="1">看全校調課</button></div>`;
}

/** 學校重發調課單只改一部分：舊單剩下的列造成同節多課，提示並可一鍵取消（不自動取消） */
export function leftoverNotes(app, keys) {
  const slot = (x) => `${fmtDate(x.date)} ${periodLabel(x.period)}`;
  return keys.flatMap((k) => leftoverMovesOf(app.data, k).map((g) => html`<div class="note warn leftover">! ${app.data.school.classes[k].className ?? k} ${slot(g)} 同節多課（${g.subjects.join('、')}）：可能是學校重發調課單時沒有一併作廢的舊調課。
    <ul>${g.moves.map((m) => html`<li>${issuedDateOf(m) ? `${fmtDate(issuedDateOf(m), false)} 發的舊單：` : ''}${m.subject ?? ''} ${slot(m.from)} → ${slot(m.to)}</li>`)}</ul>
    <span class="small">請先向學校確認；取消後可在調課紀錄按「恢復」。</span>
    <button class="btn sm" data-action="move-cancel-leftover" data-ck="${k}" data-ids="${JSON.stringify(g.moves.map((m) => m.id))}">取消這 ${g.moves.length} 筆舊調課</button></div>`));
}

/** 有問題的調課：說明放在該筆下面一整列，不擠在狀態格裡 */
const msgRow = (tone, cols, messages) => (messages.length ? html`<tr class="row-msg ${tone === 'danger' ? 'row-danger' : tone === 'warn' ? 'row-warn' : ''}"><td class="l td-full ${tone}" colspan="${cols}">${messages.map((x) => html`<div>${x}</div>`)}</td></tr>` : '');

/** 被取代或重複的那筆：寫出以哪一張單為準 */
function replacedNote(by, status) {
  if (status === 'corrected') return `已被 ${fmtDate(issuedDateOf(by), false)} 單更正`;
  if (status === 'withdrawn') return `已被取消單取消${issuedDateOf(by) ? `（${fmtDate(issuedDateOf(by), false)} 發）` : ''}`;
  if (status === 'notice') return '取消單上的列：只用來指認要取消哪一張原單';
  return `以 ${sheetLabel(by) || '後發的單'}為準：${by.cancelled ? '取消調課' : `改訂 ${fmtDate(by.to.date)} ${periodLabel(by.to.period)}`}`;
}

/** 這筆調課的問題：撞課時寫出另一筆並可一起看；附「確認，解除提示」。已解除的不再列 */
export function problemNotes(app, cls, result, m) {
  const open = new Set((result?.moveNotices ?? []).map((n) => n.key));
  return (result?.anomalies ?? []).filter((a) => a.severity === 'error' && (a.moveId === m.id || a.moveIds?.includes(m.id) || a.relatedIds?.includes(m.id)))
    .map((a) => ({ a, key: noticeKey({ ...a, classId: cls.id }) })).filter((x) => open.has(x.key))
    .map(({ a, key }) => {
      // 同一個問題牽到幾筆調課（規則 32）：完整說明只寫在一筆，其他筆只指過去
      const anchor = (cls.moves ?? []).find((x) => x.id === (a.moveId ?? a.relatedIds?.[0] ?? a.moveIds?.[0]));
      if (anchor && anchor.id !== m.id) return html`同一節的提示寫在另一筆（${sheetLabel(anchor) || '另一張單'}，原訂 ${fmtDate(anchor.from.date)} ${periodLabel(anchor.from.period)}）<span class="move-msg-acts no-print"><a class="btn sm" href="#/moves?move=${anchor.id}">看那一筆</a></span>`;
      const others = (cls.moves ?? []).filter((x) => x.id !== m.id && a.relatedIds?.includes(x.id));
      return html`${a.message}${others.map((x) => html`<span class="move-other">　另一筆：${sheetLabel(x)}，原訂 ${fmtDate(x.from.date)} ${periodLabel(x.from.period)} → 改訂 ${fmtDate(x.to.date)} ${periodLabel(x.to.period)}</span>`)}
        <span class="move-msg-acts no-print">${others.length ? html`<a class="btn sm" href="#/moves?move=${a.relatedIds.join(',')}">兩筆一起看</a>` : ''}<button type="button" class="btn sm" data-action="movenote-ok" data-key="${key}">確認，解除提示</button></span>`;
    });
}

/** 手動新增的月份只列學期內的月份，年份自動帶（只有 12 月到 1 月會跨年） */
export function semesterMonths(semester) {
  const { startDate, endDate } = semester ?? {};
  if (!startDate || !endDate || startDate > endDate) return [];
  const out = [];
  let y = Number(startDate.slice(0, 4));
  let m = Number(startDate.slice(5, 7));
  while (out.length < 14) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    out.push(ym);
    if (ym === endDate.slice(0, 7)) break;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/** 選的月份＋填的日 → 日期；不存在的日期回傳空字串 */
export function pickedDate(ym, day) {
  const n = Number(day);
  if (!ym || !Number.isInteger(n) || n < 1) return '';
  const iso = `${ym}-${String(n).padStart(2, '0')}`;
  return dates.isValidDate(iso) ? iso : '';
}

export const weekdayNote = (ym, day) => {
  if (!day) return '';
  const iso = pickedDate(ym, day);
  return iso ? `＝ ${fmtDate(iso)}` : '沒有這一天';
};

const PERIOD_SHORT = { 8: '8 輔', 9: '9 課' };

/** 表單目前的選擇（重畫不清掉）：{ from, to, subject } */
export function manualValue(app) {
  const months = semesterMonths(app.data.semester);
  const saved = app.ui.mv ?? {};
  const today = todayIso().slice(0, 7);
  const side = (key) => {
    const period = Number(saved[`${key}-p`] ?? 1);
    if (!months.length) return { date: saved[`${key}-d`] ?? '', period };
    const ym = months.includes(saved[`${key}-m`]) ? saved[`${key}-m`] : months.includes(today) ? today : months[0];
    const day = saved[`${key}-day`] ?? '';
    return { date: pickedDate(ym, day), period, typed: !!day };
  };
  return { from: side('from'), to: side('to'), subject: (saved.subj ?? '').trim() };
}

function manualForm(app, cls) {
  const months = semesterMonths(app.data.semester);
  const saved = app.ui.mv ?? {};
  const today = todayIso().slice(0, 7);
  const check = manualCheck(app, cls, manualValue(app));
  const side = (key, label) => {
    const p = Number(saved[`${key}-p`] ?? 1);
    const periods = html`<fieldset class="pick-radios"><legend>${label}節次</legend>${PERIODS.map((x) => html`<label><input type="radio" name="mv-${key}-p" value="${x}" data-action="mv-field" data-key="${key}-p" ${x === p ? raw('checked') : ''} aria-label="${periodLabel(x)}"><span>${PERIOD_SHORT[x] ?? x}</span></label>`)}</fieldset>`;
    if (!months.length) return html`<div class="mv-side"><label class="field">${label}日期<input type="date" id="mv-${key}-d" value="${saved[`${key}-d`] ?? ''}" data-action="mv-field" data-key="${key}-d"></label>${periods}${sideNote(label, check[key])}</div>`;
    const ym = months.includes(saved[`${key}-m`]) ? saved[`${key}-m`] : months.includes(today) ? today : months[0];
    const day = saved[`${key}-day`] ?? '';
    return html`<div class="mv-side" id="mv-${key}-d">
      <fieldset class="pick-radios"><legend>${label}月份</legend>${months.map((x) => html`<label><input type="radio" name="mv-${key}-m" value="${x}" data-action="mv-field" data-key="${key}-m" ${x === ym ? raw('checked') : ''} aria-label="${x.slice(0, 4)} 年 ${Number(x.slice(5))} 月"><span>${Number(x.slice(5))}月</span></label>`)}</fieldset>
      <label class="mv-day">${label}日<input type="number" id="mv-${key}-day" min="1" max="31" inputmode="numeric" value="${day}" data-action="mv-field" data-key="${key}-day"><span class="small" id="mv-${key}-wd" role="status">${weekdayNote(ym, day)}</span></label>
      ${periods}${sideNote(label, check[key])}</div>`;
  };
  return html`<p class="small muted">兩節互換請新增兩筆。系統依原訂日期＋節次在課表上找科目${months.length ? '；年份依學期自動帶入' : ''}。</p>
      ${side('from', '原訂')}
      ${side('to', '改訂')}
      <div class="mv-go-row"><label class="field">單據科目（可空白）<input type="text" id="mv-subj" placeholder="例如：數" value="${saved.subj ?? ''}" data-action="mv-field" data-key="subj"></label>
      ${goBlock(check, app.ui.mv?.ask)}</div>`;
}

/** 「9/4（五）第 7 節 → 9/4（五）第 1 節」 */
const moveSpan = (m) => html`<span class="nw">${fmtDate(m.from?.date)} ${periodLabel(m.from?.period)}</span> → <span class="nw">${fmtDate(m.to?.date)} ${periodLabel(m.to?.period)}</span>`;

const manualButton = html`<button type="button" class="btn" data-action="mv-open">＋ 手動新增調課…</button>`;

/** 手動新增用視窗：整張表單一個畫面做完，不用捲動（第四批第 5 項）；新增後不關，方便接著填下一筆 */
const manualDialog = (app, cls) => (app.ui.mvOpen ? html`<div class="dialog-back no-print" data-action="mv-backdrop"><section class="dialog mv-manual" role="dialog" aria-modal="true" aria-labelledby="mv-title">
    <header><h2 id="mv-title" tabindex="-1">手動新增調課（${cls.name}）</h2></header>
    <div class="body">${manualForm(app, cls)}</div>
    <footer><button type="button" class="btn" data-action="mv-close">關閉</button></footer>
  </section></div>` : '');

// ---- 調課 ----
function movesTab(app, cls, result) {
  const log = new Map((result?.moveLog ?? []).map((m) => [m.id, m]));
  const ST = { applied: ['ok', '✓ 已套用'], cancelled: ['info', '● 已取消'], from_empty: ['danger', '✕ 原訂節次沒課'], outside_semester: ['danger', '✕ 不在學期內'], invalid: ['danger', '✕ 資料不完整'], superseded: ['info', '● 被後發單取代'], duplicate: ['info', '● 重複，只算一次'], corrected: ['info', '● 已被更正'], withdrawn: ['info', '● 已被取消單取消'], notice: ['info', '● 取消單'] };
  const moves = [...cls.moves].sort((a, b) => (b.pending ? 1 : 0) - (a.pending ? 1 : 0) || (a.from?.date ?? '').localeCompare(b.from?.date ?? ''));
  const pendingN = moves.filter((m) => m.pending).length;
  return html`<section class="card">
      <div class="card-head"><h2 class="title-bar">調課紀錄</h2><span class="small muted">${cls.name}・${moves.length} 筆</span></div>
      ${pendingN ? html`<div class="note warn">! ${pendingN} 筆調課的單據簡稱與課表不符（或原始檔有刪除線），存成「待確認」，確認前不套用。核對後按「確認套用」。</div>` : ''}
      ${moves.length ? html`<div class="scroll"><table class="t stack moves-t">
        <thead><tr><th>序</th><th>單號</th><th>單據→課表</th><th>原訂 → 改訂</th><th>狀態</th><th>操作</th></tr></thead>
        <tbody>${moves.map((m, i) => { const l = log.get(m.id); const odd = !m.pending && l?.mismatch; const [c, t] = m.pending ? ['warn', '! 待確認'] : odd ? ['danger', '✕ 科目與課表不符'] : ST[l?.status] ?? ['info', l?.status ?? '—'];
          const at = isAt(app, m);
          // 短的原因寫在狀態旁，同一行；有按鈕的問題說明才另起一列
          const why = [...(m.pending && m.pendingReason ? [readableDates(m.pendingReason)] : []), ...(l?.replacedBy ? [replacedNote(l.replacedBy, l.status)] : [])];
          const messages = m.pending ? [] : problemNotes(app, cls, result, m);
          const tone = c === 'danger' || messages.length && !l?.replacedBy ? 'danger' : 'info';
          return html`<tr ${at ? raw('tabindex="-1"') : ''} class="${[at && 'row-focus', m.pending && 'row-warn', messages.length && 'has-msg'].filter(Boolean).join(' ')}"><td class="muted" data-label="序">${i + 1}</td><td class="nw" data-label="單號">${sheetLabel(m)}</td><td class="nw" data-label="單據→課表">${m.subject ?? ''} → ${l?.resolvedSubject ?? '—'}</td><td class="td-full" data-label="原訂 → 改訂">${moveSpan(m)}</td>
            <td class="td-full mv-state">${at ? AT_PILL : ''}<span class="pill ${c}">${t}</span>${why.map((x) => html`<span class="small mv-why">${x}</span>`)}</td>
            <td class="td-full"><div class="actions">${m.pending || odd ? html`<button class="btn sm primary" data-action="move-confirm" data-id="${m.id}">確認套用</button>` : ''}<button class="btn sm" data-action="move-cancel" data-id="${m.id}">${m.cancelled ? '恢復' : '取消調課'}</button><button class="btn sm row-del ${app.ui.armed === `move-del:${m.id}` ? 'confirm' : ''}" data-action="move-del" data-id="${m.id}" aria-label="刪除第 ${i + 1} 筆">${app.ui.armed === `move-del:${m.id}` ? '確定刪除？' : '刪除'}</button></div></td></tr>${msgRow(tone, 6, messages)}`; })}</tbody>
      </table></div>` : html`<div class="empty-state">沒有調課紀錄。可以匯入調課單，或按上方「手動新增調課」。</div>`}
    </section>`;
}



/** 全校調課的狀態（篩選用的代號） */
const stateOf = (m, replaced) => (m.pending ? 'pending' : replaced.has(m) ? 'replaced' : m.cancelled ? 'cancelled' : 'stored');
const STATE_NAMES = { pending: '待確認', stored: '已存入', cancelled: '已取消', replaced: '被取代或重複' };

/** 多條件交叉篩選（班級、單據科目、日期區間、狀態、單號）；日期只要原訂或改訂其中一個在區間內 */
export function filterMoves(rows, f, replaced) {
  const subj = (f.subj ?? '').trim();
  const inRange = (d) => !!d && (!f.from || d >= f.from) && (!f.to || d <= f.to);
  return rows.filter((r) => (!f.cls || r.k === f.cls)
    && (!subj || String(r.m.subject ?? '').includes(subj))
    && ((!f.from && !f.to) || inRange(r.m.from?.date) || inRange(r.m.to?.date))
    && (!f.state || stateOf(r.m, replaced) === f.state)
    && (!f.sheet || sheetLabel(r.m) === f.sheet));
}

function filterBar(app, rows, shown) {
  const f = app.ui.mvf ?? {};
  const classes = [...new Map(rows.map((r) => [r.k, r.name]))].sort((a, b) => a[1].localeCompare(b[1], 'zh-Hant'));
  const sheets = [...new Set(rows.map((r) => sheetLabel(r.m)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true }));
  const opt = (v, label, cur) => html`<option value="${v}" ${String(cur ?? '') === String(v) ? raw('selected') : ''}>${label}</option>`;
  const active = Object.values(f).some(Boolean);
  return html`<div class="toolbar move-filter" role="search" aria-label="篩選調課">
    <label class="field">班級<select data-action="mv-filter" data-key="cls">${opt('', '全部', f.cls)}${classes.map(([k, n]) => opt(k, n, f.cls))}</select></label>
    <label class="field">單據科目<input type="search" id="mvf-subj" value="${f.subj ?? ''}" data-action="mv-filter" data-key="subj" placeholder="例如：數" style="width:120px"></label>
    <label class="field">日期從<input type="date" value="${f.from ?? ''}" data-action="mv-filter" data-key="from"></label>
    <label class="field">到<input type="date" value="${f.to ?? ''}" data-action="mv-filter" data-key="to"></label>
    <label class="field">狀態<select data-action="mv-filter" data-key="state">${opt('', '全部', f.state)}${Object.entries(STATE_NAMES).map(([k, n]) => opt(k, n, f.state))}</select></label>
    <label class="field">單號<select data-action="mv-filter" data-key="sheet">${opt('', '全部', f.sheet)}${sheets.map((x) => opt(x, x, f.sheet))}</select></label>
    <div class="actions"><span class="strong" role="status">符合 ${shown.length}／${rows.length} 筆</span><button class="btn sm" data-action="mv-filter-clear" ${active ? '' : raw('disabled')}>清除篩選</button></div>
  </div>`;
}

/** 全校調課（DESIGN.md §5 頁面清單「調課單」：頁面顯示範圍 0 學分檢核對象／全校）；0 學分檢核對象的班排前面，待確認的排最前 */
function schoolMoves(app) {
  const tracked = trackedKeys(app.data);
  const rows = Object.entries(app.data.school?.classes ?? {}).flatMap(([k, sc]) => (sc.moves ?? []).map((m) => ({ k, name: sc.className ?? k, m, t: tracked.has(k) })))
    .sort((a, b) => (b.m.pending ? 1 : 0) - (a.m.pending ? 1 : 0) || (b.t ? 1 : 0) - (a.t ? 1 : 0) || a.name.localeCompare(b.name) || (a.m.from?.date ?? '').localeCompare(b.m.from?.date ?? ''));
  const pendingN = rows.filter((r) => r.m.pending).length;
  const replaced = new Map(Object.values(app.data.school?.classes ?? {}).flatMap((sc) => [...resolveMoves(sc.moves)]));
  // 「前往處理」指到的那幾筆不被篩選藏掉
  const shown = app.ui.moveAt ? rows : filterMoves(rows, app.ui.mvf ?? {}, replaced);
  return html`<section class="card">
    <div class="card-head"><h2 class="title-bar">全校調課紀錄</h2></div>
    ${pendingN ? html`<div class="note warn">! 全校有 ${pendingN} 筆調課簡稱與課表不符（或原始檔有刪除線），存成「待確認」，確認前不套用。</div>` : ''}
    ${rows.length ? html`${filterBar(app, rows, shown)}<div class="scroll"><table class="t stack moves-t">
      <thead><tr><th>序</th><th>班級</th><th>單號</th><th>單據科目</th><th>原訂 → 改訂</th><th>狀態</th><th>操作</th></tr></thead>
      <tbody>${shown.map(({ k, name, m, t }, i) => { const by = replaced.get(m); const messages = m.pending ? (m.pendingReason ? [readableDates(m.pendingReason)] : []) : by ? [replacedNote({ ...by.by, issuedDate: issuedDateOf(by.by) }, by.status)] : []; return html`<tr class="${m.pending ? 'row-warn' : ''} ${isAt(app, m) ? 'row-focus' : ''} ${messages.length ? 'has-msg' : ''}" tabindex="-1"><td class="muted" data-label="序">${i + 1}</td><td class="td-head nw">${name}${t ? '' : html` <span class="small muted">（不檢核）</span>`}</td><td class="nw" data-label="單號">${sheetLabel(m)}</td><td class="nw" data-label="單據">${m.subject ?? ''}</td><td class="td-full" data-label="原訂 → 改訂">${moveSpan(m)}</td>
        <td class="td-full mv-state">${isAt(app, m) ? AT_PILL : ''}${m.pending ? html`<span class="pill warn">! 待確認</span>` : by ? html`<span class="pill info">${by.status === 'superseded' ? '● 被後發單取代' : by.status === 'corrected' ? '● 已被更正' : by.status === 'withdrawn' ? '● 已被取消單取消' : by.status === 'notice' ? '● 取消單' : '● 重複，只算一次'}</span>` : m.cancelled ? html`<span class="pill info">● 已取消</span>` : html`<span class="pill ok">✓ 已存入</span>`}${messages.map((x) => html`<span class="small mv-why">${x}</span>`)}</td>
        <td class="td-full"><div class="actions">${m.pending ? html`<button class="btn sm primary" data-action="move-confirm" data-ck="${k}" data-id="${m.id}">確認套用</button>` : ''}<button class="btn sm" data-action="move-cancel" data-ck="${k}" data-id="${m.id}">${m.cancelled ? '恢復' : '取消調課'}</button></div></td></tr>`; })}</tbody>
    </table></div>${shown.length ? '' : html`<div class="empty-state">沒有符合篩選的調課。</div>`}` : html`<div class="empty-state">全校都沒有調課紀錄。</div>`}
  </section>`;
}
