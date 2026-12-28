// 待處理事項的唯一資料來源（2026-12-27 通案規則 8、9 與開修裁示）：
// 依根因分組（同一張調課單／同一條換課鏈、同一處驗算不一致、同一個活動、同一科），檢核結果頁只放一行摘要，
// 待處理頁是唯一的處理畫面。兩頁都從這裡讀，不各自判斷。
import { noticeKey, isMoveProblem } from '../src/move-notices.js';
import { sheetLabel } from '../src/schedule.js';
import { ELECTIVE_NOTE, LEAVE_TYPES } from '../src/index.js';
import { MARK_TYPES, DEFAULT_COUNTED_PERIODS } from '../src/constants.js';
import { movesOf, dismissedNotices, activityKey, marksOf, SKIPPABLE_TYPES } from './model.js';
import { openItems, seatName } from './views/overview.js';
import { fmtDate, periodLabel, readableDates } from './ui.js';
import { calendarBasis } from './dashboard.js';

// 依「要做什麼」分組（設計稿第二份第 23 項）
export const GROUPS = [['ready', '資料還沒齊'], ['slip', '調課單'], ['crosscheck', '驗算不一致'], ['attendance', '缺曠登記要核對'], ['enroll', '修課名單要核對'], ['other', '其他要核對']];

const sheetOf = (m) => (m.sheetId && m.sheetId !== '人工' ? `${m.source ?? ''}|${m.sheetId}` : `id|${m.id}`);
const slotKey = (date, period) => `${date}#${String(period).trim()}`;
const short = (date, period) => `${fmtDate(date)} ${periodLabel(period)}`;

/**
 * 一張單有 n 處要核對（規則 35）：第二行列出各處的日期節次（超過 3 處寫「等 n 處」），
 * 展開的每一行拿掉標題已有的單號，不重複寫。
 */
function slipDetail(list, sheetNames) {
  const strip = (t) => sheetNames.reduce((x, name) => x.replace(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(調課單)?：`), ''), t);
  const lines = [...new Set(list.map((f) => strip(f.text)))];
  const at = (f) => (f.anomaly?.date ? [f.anomaly.date, f.anomaly.period] : f.pending?.from?.date ? [f.pending.from.date, f.pending.from.period] : null);
  const places = [...new Set(list.map(at).filter(Boolean).sort((a, b) => `${a[0]}#${a[1]}`.localeCompare(`${b[0]}#${b[1]}`)).map(([d, p]) => short(d, p)))];
  const detail = places.length > 1 ? `${places.slice(0, 3).join('、')}${places.length > 3 ? ` 等 ${places.length} 處` : ''}` : lines[0];
  return { detail, lines };
}
// 原因清單的標題要短：整段訊息放到說明行
const HEADLINES = { total_basis_mismatch: (a) => `${a.subject}：學分公式和實際課表節數對不起來` };
const clip = (s) => { const head = String(s).split(/[；。]/)[0]; return head.length > 44 ? `${head.slice(0, 43)}…` : head; };
/** 行事曆上的事件（假日、考試、始業式…）卻有缺曠登記 */
/** 一位學生一列：「1 號 林一帆 第 1、2、3 節（曠課 3 節）」 */
const byPerson = (list) => {
  const groups = new Map();
  for (const a of list) {
    const key = `${a.who}|${a.type}`;
    if (!groups.has(key)) groups.set(key, { who: a.who, type: a.type, periods: [] });
    groups.get(key).periods.push(a.period);
  }
  return [...groups.values()].map((g) => `${g.who}：第 ${g.periods.sort((x, y) => Number(x) - Number(y)).join('、')} 節（${LEAVE_TYPES[g.type] ?? '曠課'} ${g.periods.length} 節）`);
};
const onEvent = (a) => Object.keys(MARK_TYPES).some((t) => a.code === `absence_on_${t}`);

/** 跨班時逐班算再合併 */
export function issuesFor(app, view, result) {
  const list = result.classes ? result.classes.flatMap(({ cls, result: r }) => classIssues(app, cls, r, { prefix: `${cls.name}：` })) : classIssues(app, view, result);
  const open = list.filter((x) => x.status === 'open');
  return {
    items: list,
    open,
    done: list.filter((x) => x.status === 'done'),
    blocking: open.filter((x) => x.students.size),
    groups: GROUPS.map(([key, title]) => ({ key, title, items: list.filter((x) => x.group === key) })).filter((g) => g.items.length),
  };
}

function classIssues(app, cls, result, { prefix = '' } = {}) {
  const real = app.data.classes.find((c) => c.id === cls.id) ?? cls;
  const students = result.students ?? [];
  const dismissed = dismissedNotices(app.data);
  const moves = movesOf(app.data, real, { withPending: true });
  const byId = new Map(moves.map((m) => [m.id, m]));
  const out = [];
  const make = (group, id, extra) => {
    const item = { id: `${cls.id}:${group}:${id}`, group, classId: cls.id, title: '', detail: '', lines: [], actions: [], students: new Set(), subjects: new Set(), status: 'open', ...extra };
    item.title = prefix + item.title;
    out.push(item);
    return item;
  };
  const touch = (item, st, subject) => { item.students.add(st.student.id); if (subject) item.subjects.add(subject); };
  const who = (st) => seatName(st.student);

  // ---------- 調課單：以單為根因；同一個錯誤牽到兩張單時併成一項 ----------
  const parent = new Map();
  const find = (k) => { while (parent.has(k) && parent.get(k) !== k) k = parent.get(k); return k; };
  const union = (keys) => { const [first, ...rest] = keys.map(find); parent.set(first, first); for (const k of rest) if (k !== first) parent.set(k, first); return first; };
  const facts = [];   // { sheets: string[], text, key?（可解除的提示）, pending?, moveIds }
  const sheetsOf = (ids) => [...new Set(ids.map((i) => byId.get(i)).filter(Boolean).map(sheetOf))];
  const push = (ids, fact) => { const sheets = sheetsOf(ids); if (!sheets.length) return false; union(sheets); facts.push({ sheets, moveIds: ids.filter((i) => byId.has(i)), ...fact }); return true; };

  for (const m of moves.filter((x) => x.pending)) push([m.id], { text: m.pendingReason ? readableDates(m.pendingReason) : `${short(m.from?.date, m.from?.period)} → ${short(m.to?.date, m.to?.period)} 待確認`, pending: m, noticeKey: noticeKey({ classId: cls.id, code: 'move_pending', moveId: m.id, date: m.from?.date, period: m.from?.period }) });
  const touched = new Set();   // 調課動到的節次 → 缺曠登記對不上時併到那張單
  const slotMoves = new Map();
  for (const m of result.moveLog ?? []) for (const x of [m.from, m.to]) if (x?.date && byId.has(m.id)) { const k = slotKey(x.date, x.period); slotMoves.set(k, [...(slotMoves.get(k) ?? []), m.id]); }
  const rest = [];
  for (const a of openItems(app, cls, result, students)) {
    const ids = a.relatedIds ?? a.moveIds ?? (a.moveId ? [a.moveId] : []);
    const fact = { text: a.who ? `${a.who}：${a.message}` : a.message, anomaly: a, noticeKey: isMoveProblem(a) ? noticeKey(a) : null };
    if (ids.length && push(ids, fact)) continue;
    const near = a.date && a.period != null && /^absence_(on_conflict|no_class)$/.test(a.code) ? slotMoves.get(slotKey(a.date, a.period)) : null;
    if (near && push(near, fact)) { touched.add(slotKey(a.date, a.period)); continue; }
    rest.push(a);
  }
  const bySheet = new Map();
  for (const f of facts) { const root = find(f.sheets[0]); bySheet.set(root, [...(bySheet.get(root) ?? []), f]); }
  for (const [root, list] of bySheet) {
    const ids = [...new Set(list.flatMap((f) => f.moveIds))];
    const sheetNames = [...new Set(ids.map((i) => sheetLabel(byId.get(i))).filter(Boolean))];
    const first = byId.get(ids[0]);
    const pending = list.filter((f) => f.pending);
    const keys = [...new Set(list.map((f) => f.noticeKey).filter(Boolean))];
    const issued = first?.issuedDate ? `${fmtDate(first.issuedDate)} 發的` : '';
    const item = make('slip', root, {
      title: `${issued}調課單${sheetNames.length ? ` ${sheetNames.join('、')}` : ''}：${pending.length ? `整張待確認（${pending.length} 筆還沒套用）` : `有 ${list.length} 處要核對`}`,
      ...slipDetail(list, sheetNames), moveIds: ids, noticeKeys: keys,
      href: `#/moves?move=${ids.map(encodeURIComponent).join(',')}`,
    });
    item.acks = list.filter((f) => f.anomaly && !(f.anomaly.severity === 'error' && !isMoveProblem(f.anomaly))).map((f) => f.anomaly);
    if (pending.length) item.actions.push({ label: '整張確認套用', action: 'move-confirm', data: { ck: real.classKey, id: pending[0].pending.id }, primary: true }, { label: '整張不套用', action: 'issue-move-cancel', data: { ck: real.classKey, ids: pending.map((f) => f.pending.id).join(',') } });
    else if (item.acks.length) item.actions.push({ label: '核對過了，解除提示', action: 'issue-ack', data: { id: item.id }, primary: true });
    // 影響到誰：區間判定、受影響科目的提示
    const mine = new Set(keys);
    for (const st of students) for (const sr of st.subjects) {
      if ((sr.hold ?? []).some((r) => r.items?.some((i) => mine.has(i.key)))) touch(item, st, sr.subject);
    }
    item.affected = new Set();
    for (const st of students) for (const sr of st.subjects) if ((sr.notices ?? []).some((n) => mine.has(n.key)) || (sr.uncertain ?? []).some((i) => mine.has(i.key))) item.affected.add(`${who(st)}・${sr.subject}`);
  }

  // ---------- 第二套算法不一致：同一步、同一節的併成一項 ----------
  const cc = new Map();
  for (const m of result.crosscheck?.mismatches ?? []) {
    const at = m.where?.[0];
    const key = `${m.subject ?? ''}|${m.step ?? ''}|${at ? slotKey(at.date, at.period) : ''}`;
    cc.set(key, [...(cc.get(key) ?? []), m]);
  }
  for (const [key, list] of cc) {
    const at = list[0].where?.[0];
    const item = make('crosscheck', key, {
      title: `${list[0].subject ?? '科目清單'}：兩套算法在「${list[0].step ?? '節數'}」不一致${at ? `（${short(at.date, at.period)}）` : ''}`,
      detail: `影響 ${list.length} 處`,
      lines: list.map((m) => m.message),
      links: list.filter((m) => m.studentId).map((m) => ({ studentId: m.studentId, subject: m.subject })),
    });
    for (const st of students) for (const sr of st.subjects) if (sr.subject === list[0].subject && (sr.hold ?? []).some((r) => r.kind === 'crosscheck')) touch(item, st, sr.subject);
  }

  // ---------- 資料還沒齊、缺曠、修課名單 ----------
  for (const c of result.readiness ?? []) {
    if (c.ok || ['moves', 'errors', 'crosscheck', 'attendance'].includes(c.code)) continue;
    const item = make('ready', `ready|${c.code}`, { title: c.label, detail: c.message, check: c });
    if (c.code === 'moves_imported') item.actions.push({ label: '確認都匯入了', action: 'moves-confirm', data: {}, primary: true });
    if (c.blocking || c.code === 'moves_imported') for (const st of students) for (const sr of st.subjects) if (!c.subjects?.length || c.subjects.includes(sr.subject)) touch(item, st, sr.subject);
  }
  const pend = students.filter((s) => s.pendingVerify);
  if (pend.length) {
    const item = make('attendance', 'attendance', { title: `缺曠匯入驗算不一致（${pend.length} 位學生）`, detail: pend.map(who).join('、'), href: '#/leave' });
    for (const st of pend) for (const sr of st.subjects) touch(item, st, sr.subject);
  }
  // 規則 9＋31：活動上的曠課登記以「日期」合併成一項：同一天對到幾個活動都只列一次，一鍵決定整天
  const acts = new Map();
  const labels = marksOf(app.data, real);
  const marksAt = (date, period) => [...labels.dayMarks, ...labels.periodMarks].filter((m) => m.date <= date && date <= (m.endDate ?? m.date) && (!m.periods?.length || m.periods.map(String).includes(String(period))));
  // 不計入 1/3 的節次（第 0、8、9 節）怎麼決定都不影響結果，不列
  const counted = new Set((result.meta?.countedPeriods ?? DEFAULT_COUNTED_PERIODS).map(String));
  // 只有曠課（含缺）要導師決定算不算；事假、病假、公假是請過的假，照原假別計算，不列進這一項
  const typeOf = (a) => students.find((x) => x.student.id === a.studentId)?.absences?.find((x) => x.id === a.absenceId)?.type;
  for (const a of rest.filter((x) => onEvent(x) && counted.has(String(x.period)) && SKIPPABLE_TYPES.includes(typeOf(x) ?? 'absent'))) {
    for (const m of marksAt(a.date, a.period)) {
      const key = activityKey(m.date, m.label ?? '');
      if (!acts.has(key)) acts.set(key, { date: m.date, label: m.label ?? '活動', list: [] });
      acts.get(key).list.push(a);
    }
  }
  const decided = real.activityDecisions ?? {};
  // 列出的筆數＝按「全部改為不計」會影響的筆數（含之前按過解除的），和 model.js 的套用範圍一致
  const allMarks = [...labels.dayMarks, ...labels.periodMarks];
  const onActivity = (key) => students.flatMap((st) => (st.absences ?? [])
    .filter((a) => SKIPPABLE_TYPES.includes(a.type) && counted.has(String(a.period)) && !['duplicate', 'invalid', 'outside_semester'].includes(a.status)
      && allMarks.some((m) => activityKey(m.date, m.label ?? '') === key && m.date <= a.date && a.date <= (m.endDate ?? m.date) && (!m.periods?.length || m.periods.map(String).includes(String(a.period)))))
    .map((a) => ({ who: who(st), sid: st.student.id, date: a.date, period: a.period, type: a.type })));
  const byDay = new Map();
  for (const [key, g] of acts) {
    if (decided[key]) continue;
    if (!byDay.has(g.date)) byDay.set(g.date, []);
    byDay.get(g.date).push([key, g]);
  }
  for (const [date, groups] of byDay) {
    const seen = new Map();
    for (const [key, g] of groups) {
      const found = onActivity(key);
      const list = found.length ? found : g.list.map((a) => ({ who: a.who ?? '', sid: a.studentId, date: a.date, period: a.period, type: typeOf(a) ?? 'absent' }));
      for (const a of list) seen.set(`${a.sid ?? a.who}|${a.date}|${a.period}`, a);
    }
    const list = [...seen.values()];
    const keys = groups.map(([key]) => key);
    const names = groups.map(([, g]) => `「${g.label}」`).join('、');
    const item = make('attendance', `activity|${date}`, {
      title: `${fmtDate(date)}${names}上有曠課登記（${list.length} 筆）`,
      detail: byPerson(list).join('、'),
      lines: byPerson(list),
    });
    const all = keys.join('\n');
    item.actions.push({ label: '全部改為不計', action: 'activity-decide', data: { class: cls.id, key: all, value: 'skip' } }, { label: '全部照登記', action: 'activity-decide', data: { class: cls.id, key: all, value: 'count' } });
  }
  for (const [key, value] of Object.entries(decided)) {
    const [date, label] = key.split('|');
    make('attendance', `activity|${key}`, { status: 'done', title: `${fmtDate(date)}「${label}」的曠課登記：${value === 'skip' ? '全部改為不計' : '全部照登記'}`, actions: [{ label: '改回未決定', action: 'activity-decide', data: { class: cls.id, key, value: '' } }] });
  }
  for (const s of result.subjects ?? []) {
    if (!s.elective) continue;
    const key = `${cls.id}|${s.subject}`;
    const checked = app.data.electiveChecked?.[key];
    make('enroll', `elective|${s.subject}`, {
      title: `跨班選修／分組上課：${s.subject}${checked ? ' 已對照名單' : ' 請對照修課名單'}`, detail: ELECTIVE_NOTE,
      status: checked ? 'done' : 'open', actions: [{ label: checked ? '取消這個註記' : '已對照名單', action: 'elective-ok', data: { key } }],
    });
  }
  const calPending = calendarBasis(app.data).pending;
  if (calPending) make('ready', 'calendar', { title: `行事曆 ${calPending} 筆待確認`, detail: '這幾天要不要扣節數還沒決定，目前不扣', href: '#/calendar' });
  // 其他待人工確認：同一類（同一科）併成一項
  const others = new Map();
  for (const a of rest.filter((x) => !onEvent(x))) {
    const key = `${a.code}|${a.subject ?? ''}`;
    others.set(key, [...(others.get(key) ?? []), a]);
  }
  for (const [key, list] of others) {
    const [a0] = list;
    const head = HEADLINES[a0.code]?.(a0) ?? clip(list.length > 1 || !a0.who ? a0.message : `${a0.who}：${a0.message}`);
    const names = list.length > 1 ? list.map((a) => a.who).filter(Boolean).join('、') : '';
    const item = make(a0.code?.startsWith('absence') || a0.absenceId ? 'attendance' : 'other', `other|${key}`, { title: list.length > 1 ? `${head}（同類共 ${list.length} 筆）` : head, detail: names || (head === a0.message ? '' : a0.message), anomalies: list });
    for (const a of list) {
      const st = a.studentId && students.find((x) => x.student.id === a.studentId);
      if (st) for (const sr of st.subjects) if ((sr.hold ?? []).some((r) => r.message === a.message)) touch(item, st, sr.subject);
    }
    if (list.every((a) => a.severity === 'error')) for (const st of students) for (const sr of st.subjects) if ((sr.hold ?? []).some((r) => list.some((a) => a.message === r.message))) touch(item, st, sr.subject);
  }
  // 保底：有暫停判定卻沒有任何一項提到的，也要列得出來
  const covered = new Set();
  for (const x of out) if (x.status === 'open') for (const id of x.students) for (const s of x.subjects) covered.add(`${id}|${s}`);
  const loose = new Map();
  for (const st of students) for (const sr of st.subjects) {
    if (!sr.hold?.length || covered.has(`${st.student.id}|${sr.subject}`)) continue;
    const r = sr.hold[0];
    const entry = loose.get(r.message) ?? loose.set(r.message, { reason: r, list: [] }).get(r.message);
    entry.list.push({ st, subject: sr.subject });
  }
  for (const [message, g] of loose) {
    const item = make('other', `hold|${message}`, { title: clip(message), detail: g.list.map((x) => `${who(x.st)}・${x.subject}`).join('、'), lines: [message], check: g.reason });
    for (const x of g.list) touch(item, x.st, x.subject);
  }
  return out;
}

/** 一項的狀態字樣 */
export const issueState = (item) => (item.status === 'done' ? '已處理' : item.check?.code === 'moves_imported' ? '還沒確認，全班暫不能下載證據報告' : item.students.size ? `${item.students.size} 位學生、${item.subjects.size} 科暫停判定` : item.affected?.size ? `影響 ${item.affected.size} 個學生科目，結論不變` : '待核對');

/**
 * 能不能定案（結論卡與步驟列同一套）：以「學生×科目」判斷；
 * 全班一起停用只有「調課單都已匯入」還沒確認（漏匯可能影響所有人）或整班暫停判定。
 */
export function finalStatus(result, issues) {
  const open = issues.open.length;
  const checks = result.classes ? result.classes.flatMap(({ result: r }) => r.readiness ?? []) : result.readiness ?? [];
  const blockedAll = checks.some((c) => !c.ok && (c.code === 'moves_imported' || (c.blocking && !c.subjects?.length)));
  const students = result.students ?? [];
  const held = students.filter((s) => s.pendingVerify || s.subjects.some((x) => x.hold?.length));
  const ready = students.length - held.length;
  if (blockedAll || (held.length && !ready)) return { key: 'no', ok: false, label: `還不能定案（${open} 件待處理）`, ready: 0, held: held.length, blockedAll };
  if (held.length) return { key: 'part', ok: false, label: `部分可定案（${ready} 人可出報告、${held.length} 人待處理）`, ready, held: held.length, blockedAll };
  return { key: 'yes', ok: true, label: '可定案', ready, held: 0, blockedAll };
}
