// 全站共用的用詞。網頁、報表、預警單都從這裡取，不各寫一份。
//
// 「還差幾節達 0 學分」（使用者 2026-12-29）：再缺幾節就達到 1/3、這科 0 學分。引擎的 remaining 是再缺幾節仍不達，
// 門檻＝ceil(應出席節數/3)，remaining＝門檻−1−已缺，所以還差幾節＝remaining＋1。
// 不寫「還可以缺幾節」這類說法（像是鼓勵缺課）。已達的科目照原本寫「已達」。

export const GAP_HEAD = '還差幾節達 0 學分';
/** 再缺 1 節就達時的格子寫法 */
export const LAST_ONE = '還差 1 節';

/** 再缺幾節就達 1/3（remaining＋1）；沒有數字回 null */
export const gapOf = (remaining) => (Number.isInteger(remaining) && remaining >= 0 ? remaining + 1 : null);

/** 表格格子（欄名已寫「還差幾節達 0 學分」）：「3 節」，差 1 節寫「還差 1 節」 */
export const gapCell = (remaining) => { const g = gapOf(remaining); return g == null ? '—' : g === 1 ? LAST_ONE : `${g} 節`; };

/** 句子與清單短句：「還差 3 節達 0 學分」 */
export const gapSentence = (remaining) => { const g = gapOf(remaining); return g == null ? '' : `還差 ${g} 節達 0 學分`; };
