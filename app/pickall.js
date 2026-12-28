// 全選／全不選（全站介面原則，使用者 2026-12-28）：
// 凡是一組同類、三個以上的勾選方塊（學生、檔案、班級、科目、調課單、紀錄、選項……），一律放一顆「全選」按鈕，
// 全部勾了它就變「全不選」，再按一次全部取消。部分勾選時按鈕呈半選狀態，旁邊寫「已選 3／20」。
// 只作用在畫面上看得到、沒停用的方塊（篩選掉的不動）。
//
// 兩種用法，畫面一樣：
// 1. pickAll(組名, 這組是什麼, 只挑哪些方塊)：把那組方塊包在 data-pick="組名" 的元素裡。按下時每個方塊照它自己的
//    data-action 處理，畫面最後重畫一次；按鈕的字與已選幾項由 main.js 在每次重畫後依畫面上的方塊同步。
// 2. pickToggle(動作, 已選, 共幾項, 單位)：清單本來就有自己的「全部選／全部不選」動作時用（data-value＝'1' 全選、'' 全不選）。
import { html } from './ui.js';

/**
 * 一組方塊的狀態。boxes：[{ checked, disabled, hidden }]
 * @returns {{ total: number, on: number, next: boolean, label: '全選'|'全不選', pressed: 'true'|'false'|'mixed', show: boolean }}
 */
export function pickState(boxes = []) {
  const live = boxes.filter((b) => !b.disabled && !b.hidden);
  const on = live.filter((b) => b.checked).length;
  const all = live.length > 0 && on === live.length;
  return { total: live.length, on, next: !all, label: all ? '全不選' : '全選', pressed: all ? 'true' : on ? 'mixed' : 'false', show: live.length >= 2 };
}

/** 「已選 3／20 班」；一個都沒選時寫「共 20 班」 */
export const pickCountText = (s, unit = '項') => (s.on ? `已選 ${s.on}／${s.total} ${unit}` : `共 ${s.total} ${unit}`);

/**
 * 用法 1：依畫面上的方塊。only＝只挑這組裡符合的方塊（CSS 選擇器，例如 '[data-action="mv-confirm"]'）
 * 先放「全選」，重畫後才同步字與狀態；不到兩個方塊時不出現。同一區有兩組時用 lead 寫這組是什麼（顯示在按鈕前）。
 */
export const pickAll = (group, { what = '', unit = '項', only = '', lead = '' } = {}) => html`<span class="pick-all-wrap no-print" hidden>${lead ? html`<span class="small pick-lead">${lead}</span>` : ''}<button type="button" class="btn sm pick-all" data-action="pick-group" data-group="${group}" data-what="${what}" data-unit="${unit}" data-only="${only}" aria-pressed="false">全選</button><span class="small muted pick-count" aria-live="polite"></span></span>`;

/** 用法 2：清單自己有全選動作。on＝已選幾項、total＝共幾項 */
export function pickToggle(action, on, total, { unit = '項', what = '', lead = '', data = {} } = {}) {
  if (total < 2) return '';
  const s = { on, total };
  const all = total > 0 && on >= total;
  const label = all ? '全不選' : '全選';
  const extra = Object.entries(data).map(([k, v]) => html` data-${k}="${v}"`);
  return html`<span class="pick-all-wrap no-print">${lead ? html`<span class="small pick-lead">${lead}</span>` : ''}<button type="button" class="btn sm pick-all" data-action="${action}"${extra} data-value="${all ? '' : '1'}" aria-pressed="${all ? 'true' : on ? 'mixed' : 'false'}" aria-label="${label}${what ? `（${what}）` : ''}，${pickCountText(s, unit)}">${label}</button><span class="small muted pick-count">${pickCountText(s, unit)}</span></span>`;
}
