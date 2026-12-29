// 同一科的不同寫法併成一科（使用者 2026-12-28：「去掉（雙語）等授課標記後同名＝同一科、學分相加」「數A/B就是算數學」）。
//
// 通則，不列特例：
// 1. 授課標記：課名後面括號裡的授課方式（預設 DELIVERY_MARKERS＝「雙語」，設定頁可改）不是另一門課，比對時拿掉。
//    其他括號照舊是課名的一部分（例如「(輔)」是輔導課，另由「哪些課沒有學分」排除）。
// 2. 組別記號：課名最後的一到兩個大寫英文字母（A、B、AB、A/B）是同一科分組的記號，比對時也拿掉。
//    小寫或更長的英文（「物理Cafe」）是課名的一部分，不拿掉。
// 3. 比對時再忽略空白、斜線，以及「學」字：「數A/B」「數學AB」「數學」都是「數」。只認「去掉這些之後完全相同」，
//    不做縮寫的子序列比對（「國」不會被當成「國防」）。
// 4. 只在同一班裡併：同一班的課表出現兩種以上寫法才併成一種；只有一種寫法就照原樣，不改名。
//    併成的名稱：沒有授課標記的寫法優先，其次是出現節數多的，再其次是字多的；
//    這一組裡有寫法帶組別記號時，名稱也拿掉記號，取字最多的那個（「數學AB」「數A/B(雙語)」併成「數學」）。
// 原始課表不改：只在計算時（computeClass、crossCheck）和學分表上用併好的名稱。
import { DELIVERY_MARKERS } from './constants.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const markerRe = (markers) => (markers.length ? new RegExp(`\\s*[(（]\\s*(?:${markers.map(esc).join('|')})\\s*[)）]`, 'g') : null);

/** 拿掉授課標記：「體育(雙語)」→「體育」 */
export const stripDelivery = (name, markers = DELIVERY_MARKERS) => { const re = markerRe(markers); return (re ? String(name ?? '').replace(re, '') : String(name ?? '')).trim(); };
/** 有沒有授課標記 */
export const hasDelivery = (name, markers = DELIVERY_MARKERS) => !!markerRe(markers)?.test(String(name ?? ''));
const TRACK = /\s*[A-ZＡ-Ｚ](?:\s*[/／]?\s*[A-ZＡ-Ｚ])?$/;
/** 拿掉課名最後的組別記號：「數學AB」→「數學」「數A/B」→「數」；拿掉後要還有中文才算 */
export const stripTrack = (name) => { const n = String(name ?? '').trim(); const b = n.replace(TRACK, '').trim(); return b !== n && /[\u3400-\u9fff]/.test(b) && !/[A-Za-zＡ-Ｚａ-ｚ]$/.test(b) ? b : n; };
/** 比對用的鍵：拿掉授課標記、組別記號、空白、斜線、「學」字 */
export const subjectFoldKey = (name, markers = DELIVERY_MARKERS) => stripTrack(stripDelivery(name, markers)).replace(/[\s/／]/g, '').replace(/學/g, '');

/** 一個課表格裡的每個課名（含單雙週、分組） */
function* entriesOf(cell) {
  if (!cell) return;
  for (const e of [cell, cell.odd, cell.even, ...(Array.isArray(cell.group) ? cell.group : [])]) if (e && typeof e === 'object' && e.subject) yield e;
}

/**
 * 從一班的課表版本算出「原寫法 → 併成的名稱」。
 * @returns {Map<string,string>} 只含要改名的寫法
 */
export function subjectAliases(versions = [], markers = DELIVERY_MARKERS) {
  const count = new Map();
  for (const v of versions) for (const row of Object.values(v?.cells ?? {})) for (const cell of Object.values(row ?? {})) {
    for (const e of entriesOf(cell)) { const n = String(e.subject).trim(); if (n) count.set(n, (count.get(n) ?? 0) + 1); }
  }
  const groups = new Map();
  for (const n of count.keys()) { const k = subjectFoldKey(n, markers); if (!k) continue; groups.set(k, [...(groups.get(k) ?? []), n]); }
  const out = new Map();
  for (const names of groups.values()) {
    if (names.length < 2) continue;
    const pick = [...names].sort((a, b) => (hasDelivery(a, markers) - hasDelivery(b, markers)) || (count.get(b) - count.get(a)) || (b.replace(/[\s/／]/g, '').length - a.replace(/[\s/／]/g, '').length) || (a < b ? -1 : a > b ? 1 : 0))[0];
    const len = (x) => x.replace(/[\s/／]/g, '').length;
    const bases = names.map((n) => stripTrack(stripDelivery(n, markers))).filter((b, i) => b !== stripDelivery(names[i], markers));
    const name = bases.length ? [stripTrack(stripDelivery(pick, markers)), ...bases].sort((a, b) => len(b) - len(a))[0] : pick;
    for (const n of names) if (n !== name) out.set(n, name);
  }
  return out;
}

const renameCell = (cell, alias) => {
  if (!cell || typeof cell !== 'object') return cell;
  const fix = (e) => (e && typeof e === 'object' && e.subject && alias.has(String(e.subject).trim()) ? { ...e, subject: alias.get(String(e.subject).trim()) } : e);
  const out = fix(cell);
  const next = out === cell ? { ...cell } : out;
  let changed = out !== cell;
  for (const k of ['odd', 'even']) if (cell[k]) { const f = fix(cell[k]); if (f !== cell[k]) { next[k] = f; changed = true; } }
  if (Array.isArray(cell.group)) { const g = cell.group.map(fix); if (g.some((x, i) => x !== cell.group[i])) { next.group = g; changed = true; } }
  return changed ? next : cell;
};

/** 課表版本換成併好的名稱（回傳複本；沒有要改的就原樣回傳） */
export function renameVersions(versions = [], alias = subjectAliases(versions)) {
  if (!alias.size) return versions;
  return versions.map((v) => ({ ...v, cells: Object.fromEntries(Object.entries(v.cells ?? {}).map(([d, row]) => [d, Object.fromEntries(Object.entries(row ?? {}).map(([p, c]) => [p, renameCell(c, alias)]))])) }));
}

/** 逐科設定：原寫法的設定搬到併成的名稱（併成的名稱自己有設定就用自己的） */
export function renameSettings(settings = {}, alias) {
  if (!alias?.size) return settings;
  const out = { ...settings };
  for (const [from, to] of alias) if (settings[from] && !settings[to]) out[to] = settings[from];
  return out;
}

const memo = new WeakMap();
/**
 * 引擎輸入換成併好的課名：課表、調課單上寫的科目、逐科設定。重複呼叫結果相同。
 * 調課單科目：拿掉授課標記後和課表的某個名稱同鍵就換成那個名稱（單據「體育(雙語)」對課表「體育」）。
 */
export function canonicalInput(input) {
  if (!input || typeof input !== 'object') return input;
  if (memo.has(input)) return memo.get(input);
  const versions = input.timetableVersions ?? [];
  const markers = input.deliveryMarkers ?? DELIVERY_MARKERS;
  const alias = subjectAliases(versions, markers);
  const renamed = renameVersions(versions, alias);
  const byKey = new Map();
  for (const v of renamed) for (const row of Object.values(v.cells ?? {})) for (const cell of Object.values(row ?? {})) for (const e of entriesOf(cell)) {
    const n = String(e.subject).trim(); const k = subjectFoldKey(n, markers);
    if (k && !byKey.has(k)) byKey.set(k, n);
  }
  let movesChanged = false;
  const moves = (input.moves ?? []).map((m) => {
    if (!m?.subject) return m;
    const n = String(m.subject).trim();
    const to = alias.get(n) ?? (hasDelivery(n, markers) ? byKey.get(subjectFoldKey(n, markers)) : undefined);
    if (!to || to === n) return m;
    movesChanged = true;
    return { ...m, subject: to };
  });
  const out = (!alias.size && !movesChanged) ? input : {
    ...input,
    timetableVersions: renamed,
    ...(input.moves ? { moves: movesChanged ? moves : input.moves } : {}),
    ...(input.subjectSettings ? { subjectSettings: renameSettings(input.subjectSettings, alias) } : {}),
  };
  memo.set(input, out);
  if (out !== input) memo.set(out, out);
  return out;
}
