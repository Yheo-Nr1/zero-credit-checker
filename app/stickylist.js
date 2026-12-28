/**
 * 長清單黏住標題與欄名（設計系統「長清單」，使用者 2026-12-28 通案：需要上下捲動多頁的清單都這樣）
 *   1. section.sticky-list 的標題列（.card-head）黏在頁首下方，欄名列再黏在標題下方
 *   2. 依日期排的清單有 tr.month-row 月份分隔列，黏在欄名下方
 *   3. 矮畫面（高度 ≤ 700px）只黏欄名（CSS 處理）
 * 位移全部用 CSS 變數：--nav-h（頁首高度）、--sl-title-h（這張卡的標題列高）、--sl-thead-h（這張表的欄名列高）。
 * 頁首高度會隨捲動收合、視窗寬度換行而變，所以用量的，不寫死。
 */

/** 量一次：頁首高度寫到 :root，各長清單的標題、欄名高度寫到自己身上。
 * 不取整數：取整會讓欄名和月份列之間露出 1～3px 縫，捲過去的內容從縫裡透出來（v1.21.2 線上看到） */
const px = (el) => (el ? el.getBoundingClientRect().height : 0);
export function measureSticky(root, doc = globalThis.document) {
  if (!doc || !root) return;
  doc.documentElement.style.setProperty('--nav-h', `${px(doc.querySelector('.nav'))}px`);
  // 底部的「上一步／下一步」列是 sticky：水平捲軸黏在它上面，不被蓋住
  const foot = doc.querySelector('#app > .stepbar');
  doc.documentElement.style.setProperty('--foot-h', `${foot && getComputedStyle(foot).position === 'sticky' ? px(foot) : 0}px`);
  for (const list of root.querySelectorAll('.sticky-list')) list.style.setProperty('--sl-title-h', `${px(list.querySelector(':scope > .card-head'))}px`);
  // 每張表：多列欄名依序往下疊（--th-y），月份列接在整個欄名下方（--sl-thead-h）
  for (const t of root.querySelectorAll('.scroll > table')) {
    const th = t.tHead;
    const shown = th && getComputedStyle(th).display !== 'none';
    let y = 0;
    for (const row of shown ? th.rows : []) { row.style.setProperty('--th-y', `${y}px`); y += px(row); }
    t.style.setProperty('--sl-thead-h', `${shown ? px(th) : 0}px`);
  }
}

let wired = false;
/** 頁首、各長清單的標題列與欄名列高度一變（捲動收合、換行、字型載入完成）就重量；只接一次 */
export function watchSticky(getRoot) {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  let queued = false;
  const again = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; measureSticky(getRoot()); }); };
  window.addEventListener('resize', again);
  document.fonts?.ready?.then(again);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(again);
    const hook = () => {
      const root = getRoot();
      const els = [document.querySelector('.nav'), document.querySelector('#app > .stepbar'), ...(root ? root.querySelectorAll('.sticky-list > .card-head, .scroll > table > thead') : [])];
      for (const el of els) if (el && !el.dataset.ro) { el.dataset.ro = '1'; ro.observe(el); }
    };
    hook();
    new MutationObserver(() => { hook(); again(); }).observe(getRoot(), { childList: true, subtree: true });
  }
}
