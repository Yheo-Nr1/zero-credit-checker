// 有新版本時的提示列。CSP 是 connect-src 'none'（不放寬），所以不用 fetch：
// 用 import() 讀自己網站上的 src/version.js，網址加時間戳避開快取。只提示，不自動重新整理（可能有還沒存的資料）。
export const CHECK_INTERVAL = 30 * 60 * 1000;
export const CHECK_MIN_GAP = 60 * 1000;
/** GitHub Pages 回 max-age=600：開頁 10 分鐘內按重新整理，瀏覽器仍會用快取裡的舊模組檔，所以滿 10 分鐘才檢查 */
export const CACHE_SETTLE = 10 * 60 * 1000;

const parts = (v) => (/^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : null);

/** remote 是否比 current 新；任一邊不是 x.y.z 就當作沒有 */
export function isNewer(remote, current) {
  const a = parts(remote), b = parts(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

export function updateNotice(version) {
  return `<div class="note info no-print" style="border-radius:0;text-align:center">● 有新版本 ${version}。<button type="button" class="btn sm" data-update="reload" style="margin-left:8px">重新整理</button></div>`;
}

const loadRemote = () => import(`../src/version.js?t=${Date.now()}`).then((m) => m.VERSION);

/** 開頁滿 10 分鐘、之後分頁回到前景與每 30 分鐘檢查（只在前景時）。離線或讀不到就什麼都不做 */
export function watchForUpdate({ current, box, doc = document, win = window, load = loadRemote, now = Date.now }) {
  const born = now();
  let last = -Infinity;
  let shown = '';
  async function check() {
    const t = now();
    if (doc.visibilityState !== 'visible' || t - born < CACHE_SETTLE || t - last < CHECK_MIN_GAP) return;
    last = t;
    let remote;
    try { remote = await load(); } catch { return; }
    if (!isNewer(remote, shown || current)) return;
    shown = remote;
    box.innerHTML = updateNotice(remote);
  }
  box.addEventListener('click', (e) => { if (e.target.closest('[data-update="reload"]')) win.location.reload(); });
  doc.addEventListener('visibilitychange', check);
  win.setTimeout(check, CACHE_SETTLE);
  win.setInterval(check, CHECK_INTERVAL);
  return check;
}
