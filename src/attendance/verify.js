// 缺曠驗算（路徑 B）：不使用匯入解析與彙總的結果，直接從工作表原始格子逐格重算，
// 再與路徑 A（src/import/attendance.js → src/attendance.js）的每一個數字比對。
// 另檢查路徑 A 自身的加總恆等式。任何一項不一致 → ok=false，畫面與報表不給計入數字。
//
// 與路徑 A 共用的只有「設定」：計入節次、計入假別（rules）與假別代碼表（classifyCode，另有測試逐一鎖定）。
// 欄位定位、去重、節次判讀、計數都是這裡獨立寫的。
import { classifyCode } from './engine.js';

const PERIOD_HEADERS = new Map([
  ['o', 0], ['O', 0], ['0', 0], ['〇', 0], ['零', 0], ['早自習', 0], ['早修', 0],
  ['一', 1], ['二', 2], ['三', 3], ['四', 4], ['五', 5], ['六', 6], ['七', 7], ['八', 8], ['九', 9],
  ['1', 1], ['2', 2], ['3', 3], ['4', 4], ['5', 5], ['6', 6], ['7', 7], ['8', 8], ['9', 9],
]);
// 有名字的欄（這些欄不會被當成節次欄）
const FIELD_NAMES = {
  no: ['學號'], seat: ['座號'], cls: ['班級', '班級代碼', '班級代號'], clsName: ['班級名稱'], date: ['日期', '缺曠日期', '請假日期'],
  other: ['姓名', '學生姓名', '導師姓名', '導師', '週別', '週次', '星期', '登錄日期', '登錄時間'],
};

const txt = (v) => (v == null ? '' : String(v).trim());
/** 全形數字、英文字母折成半形，全形空白成半形 */
const half = (s) => s.replace(/[\uff10-\uff19\uff21-\uff3a\uff41-\uff5a]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ');

function headerPeriod(h) {
  let t = half(txt(h)).trim();
  if (t.startsWith('第')) t = t.slice(1);
  if (t.endsWith('節')) t = t.slice(0, -1);
  return PERIOD_HEADERS.has(t.trim()) ? PERIOD_HEADERS.get(t.trim()) : null;
}

/**
 * 路徑 B 自己找標頭列：前 30 列中第一個「有日期欄、至少一個節次欄、有學號或座號欄」的列。
 * @returns {{ hi: number, cNo, cSeat, cClass, cClassName, cDate, pcols: Array<{p, idx}>, twins: Array<{p, idx, first}> } | null}
 */
export function locateColumns(rows) {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const head = (rows[i] ?? []).map(txt);
    const col = (names) => head.findIndex((c) => names.includes(c));
    const c = { hi: i, cNo: col(FIELD_NAMES.no), cSeat: col(FIELD_NAMES.seat), cClass: col(FIELD_NAMES.cls), cClassName: col(FIELD_NAMES.clsName), cDate: col(FIELD_NAMES.date) };
    const named = new Set(Object.values(FIELD_NAMES).map((names) => col(names)).filter((x) => x >= 0));
    const pcols = [];
    const twins = [];   // 同一節的第二欄以後：{ p, idx, first }
    head.forEach((h, idx) => {
      const p = headerPeriod(h);
      if (p == null || named.has(idx)) return;
      const first = pcols.find((x) => x.p === p);
      if (first) twins.push({ p, idx, first: first.idx });
      else pcols.push({ p, idx });
    });
    if (c.cDate >= 0 && pcols.length && (c.cNo >= 0 || c.cSeat >= 0)) return { ...c, pcols, twins };
  }
  return null;
}

/** 年月日 → ISO；不存在的日期回傳 null */
function ymd(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
}

/**
 * 路徑 B 自己把日期格正規化成 YYYY-MM-DD（不借匯入的判讀）：
 * 數字：7 位整數＝民國 yyymmdd、8 位＝西元 yyyymmdd，其餘為 Excel 序號（限 1912～2199 年）；
 * 文字：115/9/7、2026-09-07、115年9月7日、1150907、20260907。看不懂回傳 null。
 */
export function isoOfCell(v, date1904 = false) {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return null;
    if (Number.isInteger(v) && v >= 1e6 && v < 1e8) {
      const y = Math.floor(v / 10000), m = Math.floor(v / 100) % 100, d = v % 100;
      return ymd(v < 1e7 ? y + 1911 : y, m, d);
    }
    const n = Math.floor(v + 1e-9);
    if (n < 1 || (!date1904 && n < 61)) return null;
    const t = new Date(Date.UTC(1899, 11, 30) + (n + (date1904 ? 1462 : 0)) * 86400000);
    const y = t.getUTCFullYear();
    return y >= 1912 && y <= 2199 ? t.toISOString().slice(0, 10) : null;
  }
  const t = half(txt(v)).replace(/日$/, '');
  const parts = t.split(/[/.\-年月]/);
  let y, m, d;
  if (parts.length === 3 && parts.every((x) => /^\d+$/.test(x)) && parts[0].length >= 2 && parts[0].length <= 4 && parts[1].length <= 2 && parts[2].length <= 2) [y, m, d] = parts.map(Number);
  else if (/^\d{7}$/.test(t) || /^\d{8}$/.test(t)) [y, m, d] = [Number(t.slice(0, -4)), Number(t.slice(-4, -2)), Number(t.slice(-2))];
  else return null;
  return ymd(y < 1000 ? y + 1911 : y, m, d);
}

/** 一張工作表裡節次欄的非空格數（多張接起來之後，用來核對沒有漏掉或多出格子） */
export function countLeaveCells(rows) {
  const loc = locateColumns(rows);
  let n = 0;
  if (loc) for (let i = loc.hi + 1; i < rows.length; i++) for (const { idx } of loc.pcols) if (txt(rows[i]?.[idx]) !== '') n++;
  return n;
}

/** 路徑 B 自己判斷這一列能不能採用：要有學號或座號，日期要看得懂 */
export const usableRow = (row, { cNo, cSeat, cDate }, date1904) => (txt(row[cNo]) !== '' || txt(row[cSeat]) !== '') && isoOfCell(row[cDate], date1904) != null;

/** 路徑 B：逐格重算。回傳每生 { cells: Map('類別鍵|節次' → 數), total, counted } 與全檔格數 */
export function recountFromRows(rows, preview, rules, date1904 = false) {
  const loc = locateColumns(rows);
  if (!loc) return null;
  const { hi, cNo, cSeat, cClass, cClassName, cDate, pcols, twins } = loc;
  const invalidRows = [];
  const twinDiffs = new Set();   // 有兩欄而且內容不同的節次
  const seen = new Set();
  const per = new Map();
  let cellsAll = 0, cellsInInvalid = 0, dupCells = 0;
  for (let i = hi + 1; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const filled = pcols.filter(({ idx }) => txt(row[idx]) !== '');
    cellsAll += filled.length;
    for (const { p, idx, first } of twins) if (txt(row[idx]) !== '' && txt(row[idx]) !== txt(row[first])) twinDiffs.add(p);
    if (!usableRow(row, loc, date1904)) {
      if (row.some((v) => txt(v) !== '')) invalidRows.push(i + 1);
      cellsInInvalid += filled.length;
      continue;
    }
    if (!filled.length) continue;
    const no = txt(row[cNo] ?? '');
    const seat = txt(row[cSeat] ?? '');
    const key = no || `${txt(row[cClass] ?? '') || txt(row[cClassName] ?? '')}#${seat}`;
    // 去重前先把日期正規化：同一天一列寫序號、一列寫「115/09/07」也是同一天
    const date = isoOfCell(row[cDate], date1904);
    if (!per.has(key)) per.set(key, { cells: new Map(), total: 0, counted: 0 });
    const s = per.get(key);
    for (const { p, idx } of filled) {
      const k = `${key}|${date}|${p}`;
      if (seen.has(k)) { dupCells++; continue; }
      seen.add(k);
      const code = txt(row[idx]);
      const { type } = classifyCode(code);
      const tk = type ?? `?${code}`;
      const ck = `${tk}|${p}`;
      s.cells.set(ck, (s.cells.get(ck) ?? 0) + 1);
      s.total++;
      if (type && rules.countedPeriods.includes(p) && rules.countedTypes.includes(type)) s.counted++;
    }
  }
  return { per, cellsAll, cellsInInvalid, dupCells, invalidRows, twinDiffs: [...twinDiffs].sort((a, b) => a - b), periods: pcols.map((x) => x.p) };
}

/**
 * 核對路徑 A 與路徑 B。
 * source：來源檔本身不完整的原因（缺節次欄、同一節有兩欄、接工作表時格數對不上）。數字再怎麼一致也不能用，新檔不匯入。
 * @param {{ sheetCells?: number|null }} [opts] sheetCells＝各工作表原本的格數總和（多張接成一張時）
 * @returns {{ ok: boolean, source: string[], checks: Array<{name, expected, actual, ok}>, mismatches: Array<{studentKey, item, expected, actual}>, studentOk: Record<string, boolean> }}
 */
export function verifyAttendance(rows, preview, attendance, rules, date1904 = false, { sheetCells = null } = {}) {
  const source = [];
  const checks = [];
  const mismatches = [];
  const studentOk = {};
  const check = (name, expected, actual) => { const ok = expected === actual; checks.push({ name, expected, actual, ok }); return ok; };
  const B = recountFromRows(rows, preview, rules, date1904);
  if (!B) {
    check('驗算路徑找得到標頭列', true, false);
    return { ok: false, source, checks, mismatches, studentOk };
  }
  const missing = rules.countedPeriods.filter((p) => p >= 0 && p <= 9 && !B.periods.includes(p));
  if (!check('計入 1/3 的節次裡，檔案沒有的欄位數', 0, missing.length)) source.push(`檔案沒有第 ${missing.join('、')} 節的欄位，這幾節的缺曠會漏掉`);
  if (!check('同一節有兩欄而且內容不同的節次數', 0, B.twinDiffs.length)) source.push(`第 ${B.twinDiffs.join('、')} 節在檔案裡有兩欄，內容不同，無法判斷要用哪一欄`);
  if (sheetCells != null && !check('各工作表原本的非空格數總和＝接起來之後的格數', sheetCells, B.cellsAll)) source.push('多張工作表接起來後，格數和原本不同');
  check('無效的列（兩條路徑各自判斷）', B.invalidRows.join('、'), (preview.invalidRows ?? []).join('、'));

  // 1. 全檔格數守恆：原始非空格數 ＝ 採用記錄 ＋ 重複格 ＋ 無效列的格
  check('原始非空格數＝採用記錄＋重複＋無效列', B.cellsAll, attendance.totals.records + attendance.totals.duplicates + (preview.stats?.droppedCells ?? 0));
  check('重複格數（兩條路徑）', B.dupCells, attendance.totals.duplicates);
  check('無效列的格數（兩條路徑）', B.cellsInInvalid, preview.stats?.droppedCells ?? 0);

  // 2. 學生名單一致
  const aKeys = new Set(attendance.students.filter((s) => s.total > 0).map((s) => s.student.key));
  const bKeys = new Set([...B.per.keys()].filter((k) => B.per.get(k).total > 0));
  check('有缺曠記錄的學生人數（兩條路徑）', bKeys.size, aKeys.size);
  for (const k of new Set([...aKeys, ...bKeys])) {
    if (!aKeys.has(k) || !bKeys.has(k)) mismatches.push({ studentKey: k, item: '學生只出現在其中一條路徑', expected: bKeys.has(k), actual: aKeys.has(k) });
  }

  // 3. 每生逐格比對＋路徑 A 自身加總恆等式
  let sumTotal = 0, sumCounted = 0;
  for (const s of attendance.students) {
    const key = s.student.key;
    const b = B.per.get(key) ?? { cells: new Map(), total: 0, counted: 0 };
    let ok = true;
    const cmp = (item, expected, actual) => { if (expected !== actual) { ok = false; mismatches.push({ studentKey: key, item, expected, actual }); } };
    const aCells = new Map();
    let typeSum = 0, periodSum = 0, countedRecalc = 0;
    for (const t of s.types) {
      let perSum = 0;
      for (const [p, n] of Object.entries(t.periods)) {
        if (n) aCells.set(`${t.key}|${p}`, n);
        perSum += n;
        if (t.countedType && rules.countedPeriods.includes(Number(p))) countedRecalc += n;
      }
      cmp(`${t.label}：各節加總＝合計`, perSum, t.total);
      cmp(`${t.label}：計入數＝計入節次格數`, t.countedType ? Object.entries(t.periods).filter(([p]) => rules.countedPeriods.includes(Number(p))).reduce((n, [, v]) => n + v, 0) : 0, t.countedTotal);
      typeSum += t.total;
    }
    for (const n of Object.values(s.byPeriod)) periodSum += n;
    cmp('各假別合計＝總數', typeSum, s.total);
    cmp('各節合計＝總數', periodSum, s.total);
    cmp('明細筆數＝總數', s.records.length, s.total);
    cmp('明細中計入筆數＝計入數', s.records.filter((r) => r.counted).length, s.counted);
    cmp('計入數＝第計入節次中計入假別格數', countedRecalc, s.counted);
    // 與路徑 B 逐格
    for (const k of new Set([...aCells.keys(), ...b.cells.keys()])) cmp(`假別×節次 ${k}`, b.cells.get(k) ?? 0, aCells.get(k) ?? 0);
    cmp('總數（逐格重算）', b.total, s.total);
    cmp('計入 1/3（逐格重算）', b.counted, s.counted);
    studentOk[key] = ok;
    sumTotal += s.total;
    sumCounted += s.counted;
  }
  check('全班總數＝各生加總', sumTotal, attendance.totals.records);
  check('全班計入數＝各生加總', sumCounted, attendance.totals.counted);
  let bTotal = 0, bCounted = 0;
  for (const v of B.per.values()) { bTotal += v.total; bCounted += v.counted; }
  check('全班總數（逐格重算）', bTotal, attendance.totals.records);
  check('全班計入 1/3（逐格重算）', bCounted, attendance.totals.counted);
  check('逐生核對全部一致', 0, mismatches.length);
  return { ok: checks.every((c) => c.ok) && mismatches.length === 0, source, checks, mismatches, studentOk };
}
