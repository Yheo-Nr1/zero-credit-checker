/**
 * 寬表格元件（設計系統「表格」規格，使用者 2026-12-28：最右側被裁切、看不出能捲動）。
 * 通案：所有 .scroll 包著的表格
 *   1. 欄位超出寬度時，上方出現「可左右捲動」提示列與 ‹ › 按鈕；右（左）邊還有內容時邊緣淡出
 *   2. 表格加 data-freeze="N" 就把前 N 欄固定在左邊（班級、座號、姓名、曠課累計等識別欄），只有後面的欄位捲動
 */

/** 前 N 欄各自的 left 位移（px）：前面各欄寬度累加 */
export function freezeOffsets(widths, n) {
  const out = [];
  let x = 0;
  for (let i = 0; i < Math.min(n, widths.length); i++) { out.push(x); x += widths[i]; }
  return out;
}

/** 捲動狀態：能否往左、往右（容許 1px 誤差） */
export function scrollState({ scrollLeft, scrollWidth, clientWidth }) {
  const over = scrollWidth - clientWidth > 1;
  return { over, left: over && scrollLeft > 1, right: over && scrollLeft + clientWidth < scrollWidth - 1 };
}

/** 一次捲動的距離：可捲區（扣掉固定欄）的八成 */
export const stepOf = (clientWidth, frozen = 0) => Math.max(120, Math.round((clientWidth - frozen) * 0.8));

function freeze(table) {
  const n = Number(table.dataset.freeze) || 0;
  if (!n) return 0;
  const head = table.tHead?.rows[0] ?? table.rows[0];
  if (!head) return 0;
  const widths = [...head.cells].slice(0, n).map((c) => c.getBoundingClientRect().width);
  const lefts = freezeOffsets(widths, n);
  for (const row of table.rows) {
    [...row.cells].slice(0, n).forEach((c, i) => {
      c.classList.add('frz');
      c.classList.toggle('frz-last', i === n - 1);
      c.style.left = `${lefts[i]}px`;
    });
  }
  return widths.reduce((a, b) => a + b, 0);
}

function update(box) {
  const s = scrollState(box);
  box.classList.toggle('can-left', s.left);
  box.classList.toggle('can-right', s.right);
  box.classList.toggle('fits', !s.over);   // 不用左右捲動時不當捲動容器，長清單的欄名才黏得住（stickylist.js）
  const bar = box.previousElementSibling?.classList.contains('scroll-hint') ? box.previousElementSibling : null;
  if (bar) {
    bar.hidden = !s.over;
    bar.querySelector('[data-dir="-1"]').disabled = !s.left;
    bar.querySelector('[data-dir="1"]').disabled = !s.right;
  }
}

/** render 之後呼叫：幫每個 .scroll 接上提示列、固定欄、邊緣淡出 */
export function enhanceWideTables(root) {
  for (const box of root.querySelectorAll('.scroll')) {
    if (box.dataset.wide) { update(box); continue; }
    box.dataset.wide = '1';
    const table = box.querySelector('table');
    const frozen = table ? freeze(table) : 0;
    const bar = document.createElement('div');
    bar.className = 'scroll-hint no-print';
    bar.hidden = true;
    bar.innerHTML = '<span>表格比畫面寬，可左右捲動看其他欄位</span><button type="button" class="btn sm" data-dir="-1" aria-label="往左捲動">‹</button><button type="button" class="btn sm" data-dir="1" aria-label="往右捲動">›</button>';
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-dir]');
      if (b) box.scrollBy({ left: Number(b.dataset.dir) * stepOf(box.clientWidth, frozen), behavior: 'smooth' });
    });
    box.before(bar);
    box.addEventListener('scroll', () => update(box), { passive: true });
    update(box);
  }
}

let wired = false;
/** 視窗大小改變時重算（只接一次） */
export function watchWideTables(getRoot) {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  window.addEventListener('resize', () => { for (const box of getRoot().querySelectorAll('.scroll[data-wide]')) { const t = box.querySelector('table'); if (t) freeze(t); update(box); } });
}
