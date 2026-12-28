// 全站共用的用詞（使用者 2026-12-28 在設計稿留言定案）。網頁、報表、預警單都從這裡取，不各寫一份。
//
// 「差幾節達 1/3 門檻」：再缺幾節就達到 1/3。引擎的 remaining 是「還能再缺幾節仍不達」，
// 門檻＝ceil(應出席節數/3)，remaining＝門檻−1−已缺，所以差幾節＝remaining＋1。
// 差 1 節（remaining＝0）時寫「不能再缺課」：再缺 1 節就達。已達的科目不用這些說法，照原本寫「已達」。

export const GAP_HEAD = '差幾節達 1/3 門檻';
export const NO_MORE = '不能再缺課';

/** 再缺幾節就達 1/3（remaining＋1）；沒有數字回 null */
export const gapOf = (remaining) => (Number.isInteger(remaining) && remaining >= 0 ? remaining + 1 : null);

/** 表格格子：「3 節」，差 1 節寫「不能再缺課」 */
export const gapCell = (remaining) => { const g = gapOf(remaining); return g == null ? '—' : g === 1 ? NO_MORE : `${g} 節`; };

/** 一句話：「差 3 節達 1/3 門檻」，差 1 節寫「不能再缺課，再缺 1 節就達 1/3 門檻」 */
export const gapSentence = (remaining) => { const g = gapOf(remaining); return g == null ? '' : g === 1 ? `${NO_MORE}，再缺 1 節就達 1/3 門檻` : `差 ${g} 節達 1/3 門檻`; };

/** 清單短句：「差 2 節達門檻」；差 1 節寫「不能再缺課」 */
export const gapShort = (remaining) => { const g = gapOf(remaining); return g == null ? '' : g === 1 ? NO_MORE : `差 ${g} 節達門檻`; };
