// 位置列「‹ 回剛才那頁」（DESIGN.md §4〈位置列〉，設計稿第 7 項）：全站同一條規則。
// 從 A 頁點連結到 B 頁，B 頁位置列第一格就是「‹ 回 A 頁」，回去時捲動位置也還原。
// 從步驟條、品牌、步驟選單、上一步／下一步列、頂端「計算設定」進來（data-nav="root"）：重新開始，第一格寫「第 n 步」。
// 學生頁「上一位／下一位」（data-nav="same"）與只改網址參數：不算換頁，不加一層。
import { html, raw } from './ui.js';

export const TRAIL_MAX = 10;

/** 路由本身（不含 ?參數）：#/student/s1?tab=leave → #/student/s1 */
export const routeKey = (hash = '') => (hash.split('?')[0] || '#/overview');

/**
 * 換頁後的足跡。純函式，方便測試。
 * @param {{hash:string,label:string,y:number}[]} trail 目前足跡（最後一個是上一頁）
 * @param {{ from?: {hash:string,label:string,y:number}|null, to: string, kind?: 'root'|'same'|'' }} move
 * @returns {{ trail: {hash:string,label:string,y:number}[], restoreY: number|null }}
 */
export function nextTrail(trail = [], { from = null, to, kind = '' }) {
  if (kind === 'root') return { trail: [], restoreY: null };
  const toKey = routeKey(to);
  if (!from || kind === 'same' || routeKey(from.hash) === toKey) return { trail, restoreY: null };
  // 回到足跡裡的某一頁（按「‹ 回」或瀏覽器返回）：那一頁之後的都拿掉，捲回原位置
  const i = trail.findLastIndex((x) => routeKey(x.hash) === toKey);
  if (i >= 0) return { trail: trail.slice(0, i), restoreY: trail[i].y ?? 0 };
  return { trail: [...trail, { hash: from.hash, label: from.label, y: from.y ?? 0 }].slice(-TRAIL_MAX), restoreY: null };
}

/**
 * 位置列：第一格「‹ 回 上一頁」；沒有上一頁時，步驟頁寫「第 n 步，共 6 步」，學生頁、科目頁預設回檢核結果。
 * @param {{hash:string,label:string}|null} back
 * @param {(string|{href:string,label:string})[]} parts 目前這頁的層次（最後一格是本頁）
 * @param {string} first 沒有上一頁時的第一格文字（可空）
 */
export function locBar(back, parts, first = '') {
  const item = (p, last) => (typeof p === 'string' || !p.href ? html`<span ${raw(last ? 'aria-current="page"' : '')}>${typeof p === 'string' ? p : p.label}</span>` : p.action ? html`<a href="${p.href}" data-action="${p.action}">${p.label}</a>` : html`<a href="${p.href}">${p.label}</a>`);
  const head = back ? html`<a class="loc-back" href="${back.hash}" data-nav="back">‹ 回${back.label}</a>` : first ? html`<span class="loc-step">${first}</span>` : '';
  const list = parts.filter(Boolean);
  return html`<nav class="crumbs loc no-print" aria-label="位置">${head}${list.map((p, i) => html`${head || i ? html`<span aria-hidden="true">›</span>` : ''}${item(p, i === list.length - 1)}`)}</nav>`;
}

/**
 * 位置列第一格要回哪裡：足跡最後一頁；若那一頁本身就是位置列裡的一格（例如科目頁的學生），再往前找。
 * @param {{hash:string,label:string}[]} trail
 * @param {(string|{href:string})[]} parts
 * @param {{hash:string,label:string}|null} fallback 沒有足跡時（例如重新整理後）回哪裡
 */
export function backFor(trail = [], parts = [], fallback = null) {
  const inBar = new Set(parts.filter((p) => p && typeof p === 'object' && p.href).map((p) => routeKey(p.href)));
  for (let i = trail.length - 1; i >= 0; i--) if (!inBar.has(routeKey(trail[i].hash))) return trail[i];
  return fallback;
}
