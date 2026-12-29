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

// 調課跨過「計入節次」界線時的說法（使用者 2026-12-29）：第 8 節等不計節次的課不進分母，反方向加回。
export const MOVED_OUT_LABEL = '調到不計節次';
export const MOVED_IN_LABEL = '不計節次調入';
/** 算式裡的兩項：「 − 調到不計節次 1 ＋ 不計節次調入 1」；都是 0 回傳空字串 */
export const movedText = (out, inn) => `${out ? ` − ${MOVED_OUT_LABEL} ${out}` : ''}${inn ? ` ＋ ${MOVED_IN_LABEL} ${inn}` : ''}`;
/**
 * 一科的調出／調入逐筆說明（畫面與報表共用）：「調到不計節次：12/4 第3節→12/4 第8節」。
 * s＝引擎的科目結果（movedOut／movedIn）；pick 篩要哪幾筆；fmt 把日期寫成顯示格式。
 */
export const movedNotes = (s, pick, fmt) => [[MOVED_OUT_LABEL, s.movedOut], [MOVED_IN_LABEL, s.movedIn]]
  .flatMap(([label, list]) => (list ?? []).filter(pick).map((m) => `${label}：${fmt(m.date)} 第${m.period}節→${fmt(m.toDate)} 第${m.toPeriod}節`));
