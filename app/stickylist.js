/**
 * 長清單黏住標題與欄名（設計系統「長清單」，使用者 2026-12-28 通案：需要上下捲動多頁的清單都這樣）
 *   1. section.sticky-list 的標題列（.card-head）黏在頁首下方，欄名列再黏在標題下方
 *   2. 依日期排的清單有 tr.month-row 月份分隔列，黏在欄名下方
 *   3. 矮畫面（高度 ≤ 700px）只黏欄名（CSS 處理）
 * 位移全部用 CSS 變數：--nav-h（頁首高度）、--sl-title-h（這張卡的標題列高）、--sl-thead-h（這張表的欄名列高）。
 * 頁首高度會隨捲動收合、視窗寬度換行而變，所以用量的，不寫死。
 */

/** 量一次：頁首高度寫到 :root，各長清單的標題、欄名高度寫到自己身上 */
export function measureSticky(root, doc = globalThis.document) {
  if (!doc) return;
  const nav = doc.querySelector('.nav');
  doc.documentElement.style.setProperty('--nav-h', `${nav ? Math.round(nav.getBoundingClientRect().height) : 0}px`);
  for (const list of root.querySelectorAll('.sticky-list')) {
    const head = list.querySelector(':scope > .card-head');
    list.style.setProperty('--sl-title-h', `${head ? Math.round(head.getBoundingClientRect().height) : 0}px`);
    for (const t of list.querySelectorAll('table')) {
      const th = t.tHead;
      t.style.setProperty('--sl-thead-h', `${th && getComputedStyle(th).display !== 'none' ? Math.round(th.getBoundingClientRect().height) : 0}px`);
    }
  }
}

let wired = false;
/** 頁首高度一變（捲動收合、換行）就重量；只接一次 */
export function watchSticky(getRoot) {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  const again = () => measureSticky(getRoot());
  window.addEventListener('resize', again);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(again);
    const hook = () => { const nav = document.querySelector('.nav'); if (nav && !nav.dataset.ro) { nav.dataset.ro = '1'; ro.observe(nav); } };
    hook();
    new MutationObserver(hook).observe(getRoot(), { childList: true });
  }
}
