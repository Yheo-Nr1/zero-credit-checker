// 最小 .xlsx（含 .xlsm）讀取器：只取每個工作表的儲存格值，給名單與缺曠匯入用。無相依套件（用 ./zip.js、./xml.js）。
// 另外記下有刪除線的格子、隱藏的列與隱藏的工作表：這些多半是已經作廢的資料，不能當成一般資料讀。
import { openZip } from './zip.js';
import { parseXml } from './xml.js';

const local = (name) => name.slice(name.indexOf(':') + 1);
const childrenOf = (el, name) => (el?.children ?? []).filter((c) => c.name && local(c.name) === name);
const childOf = (el, name) => childrenOf(el, name)[0] ?? null;
const pathOf = (el, ...names) => names.reduce((node, n) => childOf(node, n), el);
const textOf = (el) => (el?.children ?? []).map((c) => (c.name ? textOf(c) : c.text)).join('');
const attr = (el, name) => el?.attrs[name] ?? Object.entries(el?.attrs ?? {}).find(([k]) => local(k) === name)?.[1];
const on = (el) => !!el && !['0', 'false'].includes(attr(el, 'val') ?? '1');

/** 共用字串或內嵌字串：一般的 <t> 或分段的 <r><t>；注音（rPh）不算 */
function richText(si) {
  let text = '';
  let struck = false;
  for (const c of si?.children ?? []) {
    if (!c.name) continue;
    if (local(c.name) === 't') text += textOf(c);
    else if (local(c.name) === 'r') {
      const part = textOf(childOf(c, 't'));
      text += part;
      if (part.trim() && on(pathOf(c, 'rPr', 'strike'))) struck = true;
    }
  }
  return { text, struck };
}

/** A1 → 欄號（0 起算） */
function colOf(ref) {
  let n = 0;
  for (const ch of /^[A-Z]*/.exec(ref)[0]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const MAX_ROWS = 20000;
const MAX_COLS = 500;

/**
 * @param {{ typed?: boolean, maxRows?: number }} [opts]
 *   typed：數字格給數字、布林格給 true／false（和 .xls 讀取器一樣，缺曠匯入用）；預設全部給文字。
 *   maxRows：超過就丟出錯誤。不給時維持名單匯入的上限（超過的列不讀）
 * @returns {Promise<{ date1904: boolean, sheets: Array<{ name: string, rows: Array<Array<string|number|boolean>>, struck: Set<string>, hiddenRows: number[], hidden: boolean }> }>}
 * struck 的鍵＝'列,欄'（0 起算）；hiddenRows＝隱藏列的列號（0 起算）
 */
export async function readXlsx(data, { typed = false, maxRows } = {}) {
  const zip = openZip(data);
  const xml = async (name) => { const t = await zip.readText(name); return t == null ? null : parseXml(t); };
  const book = childOf(await xml('xl/workbook.xml'), 'workbook');
  if (!book) throw new Error('不是有效的 .xlsx 檔（找不到活頁簿）');
  const rels = childOf(await xml('xl/_rels/workbook.xml.rels'), 'Relationships');
  const targets = new Map(childrenOf(rels, 'Relationship').map((r) => [attr(r, 'Id'), attr(r, 'Target') ?? '']));
  const shared = childrenOf(childOf(await xml('xl/sharedStrings.xml'), 'sst'), 'si').map(richText);
  const styles = childOf(await xml('xl/styles.xml'), 'styleSheet');
  const struckFonts = childrenOf(childOf(styles, 'fonts'), 'font').map((f) => on(childOf(f, 'strike')));
  const struckStyles = childrenOf(childOf(styles, 'cellXfs'), 'xf').map((x) => !!struckFonts[Number(attr(x, 'fontId') ?? 0)]);

  const sheets = [];
  for (const s of childrenOf(childOf(book, 'sheets'), 'sheet')) {
    const rid = Object.entries(s.attrs).find(([k]) => k !== 'sheetId' && local(k) === 'id')?.[1];
    const target = targets.get(rid);
    if (!target) continue;
    const root = childOf(await xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`), 'worksheet');
    if (!root) continue;   // 圖表工作表等
    const rows = [];
    const struck = new Set();
    const hiddenRows = [];
    let next = 0;
    for (const row of childrenOf(childOf(root, 'sheetData'), 'row')) {
      const r = attr(row, 'r') ? Number(attr(row, 'r')) - 1 : next;
      next = r + 1;
      if (r >= (maxRows ?? MAX_ROWS)) {
        if (maxRows) throw new Error(`工作表「${attr(s, 'name') ?? ''}」超過 ${maxRows} 列，請分成幾個檔再匯入`);
        break;
      }
      if (['1', 'true'].includes(attr(row, 'hidden'))) hiddenRows.push(r);
      let col = 0;
      for (const c of childrenOf(row, 'c')) {
        const at = attr(c, 'r') ? colOf(attr(c, 'r')) : col;
        col = at + 1;
        if (at >= MAX_COLS) break;
        const type = attr(c, 't');
        const v = textOf(childOf(c, 'v'));
        let text = v;
        let rich = false;
        if (type === 's') { const item = shared[Number(v)]; text = item?.text ?? ''; rich = !!item?.struck; }
        else if (type === 'inlineStr') ({ text, struck: rich } = richText(childOf(c, 'is')));
        else if (type === 'e') text = '';
        if (!text) continue;
        let value = text;
        if (typed) {
          if (type === 'b') value = text === '1';
          else if (type === 'd') value = text.slice(0, 10);   // ISO 日期時間：只取日期
          else if ((type === undefined || type === 'n') && Number.isFinite(Number(text))) value = Number(text);
        }
        while (rows.length <= r) rows.push([]);
        while (rows[r].length < at) rows[r].push('');
        rows[r][at] = value;
        if (rich || struckStyles[Number(attr(c, 's') ?? 0)]) struck.add(`${r},${at}`);
      }
    }
    for (let i = 0; i < rows.length; i++) rows[i] ??= [];
    sheets.push({ name: attr(s, 'name') ?? '', rows, struck, hiddenRows, hidden: (attr(s, 'state') ?? 'visible') !== 'visible' });
  }
  const date1904 = ['1', 'true'].includes(attr(childOf(book, 'workbookPr'), 'date1904'));
  return { date1904, sheets };
}
