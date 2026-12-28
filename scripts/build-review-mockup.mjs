// 審稿用設計稿：同一份虛構範例資料，左邊用 main 的畫面、右邊用審稿分支的畫面，逐項並排（現況 vs 改進）。
// 用法：git worktree add /tmp/zcc-main main && node scripts/build-review-mockup.mjs /tmp/zcc-main . docs/design/mockups/原始資料測試審稿/
//（輸出以 / 結尾＝資料夾，每個畫面一個檔；否則寫成單一 html，畫面放在 srcdoc）
// 全部是虛構資料（app/demo.js）；畫面是靜態快照，寬表格的「→ 還有 N 欄」在快照裡另外標上。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [mainRoot, branchRoot, outFile] = process.argv.slice(2);
if (!mainRoot || !branchRoot || !outFile) { console.error('用法：node scripts/build-review-mockup.mjs <main 根目錄> <分支根目錄> <輸出.html>'); process.exit(1); }

async function load(root) {
  const m = (p) => import(pathToFileURL(path.resolve(root, p)).href);
  const [demo, model, ui, classes, calendar, settings, fixed, fixedtable, importview, importbatch, roster] = await Promise.all([
    m('app/demo.js'), m('app/model.js'), m('app/ui.js'), m('app/views/classes.js'), m('app/views/calendar.js'), m('app/views/settings.js'),
    m('app/fixed.js'), m('app/views/fixedtable.js'), m('app/views/importview.js'), m('app/importbatch.js'), m('src/import/roster.js'),
  ]);
  const css = fs.readFileSync(path.resolve(root, 'app/styles.css'), 'utf8');
  return { demo, model, ui, classes, calendar, settings, fixed, fixedtable, importview, importbatch, roster, css };
}

/** 從整頁取出含 marker 的那一張 <section>（不含巢狀 section） */
function sectionWith(page, marker) {
  const at = page.indexOf(marker);
  if (at < 0) return '';
  const start = page.lastIndexOf('<section', at);
  const end = page.indexOf('</section>', at);
  return start < 0 || end < 0 ? '' : page.slice(start, end + '</section>'.length);
}

const calPage = (L, ui, d = L.demo.demoData()) => {
  const cur = d.classes.find((c) => c.id === d.currentClassId);
  const page = String(L.calendar.calendarView({ data: d, rev: 1, ui: { ...L.ui.freshUi(), variant: 'noExclusion', ...ui } }, L.model.classView(d, cur), { cross: true, members: L.model.trackedClasses(d) }));
  return `<div class="page">${sectionWith(page, 'id="ded-school"') || page}</div>`;
};

// 虛構名冊：2、4 號只有座號沒有姓名
const rosterRows = [['班級', '座號', '學號', '姓名'], ['高一甲班', '1', '9150101', '王小明'], ['高一甲班', '2', '', ''], ['高一甲班', '3', '9150103', '李小華'], ['高一甲班', '4', '', ''], ['高一甲班', '5', '9150105', '陳小美']];

// ---------- 各場景：同一個函式分別用 main 與分支的模組畫 ----------
const scenes = [
  {
    no: '#200', title: '第 1 步：還沒有班級時', why: '全校版不用先建班。現況把「新增班級」放最前面；改成推薦匯入學生名冊，手動新增收成一行小連結。',
    w: 1100, h: 640,
    render: (L) => String(L.classes.classesView({ data: L.model.emptyData(), ui: L.ui.freshUi() })),
  },
  {
    no: '#201', title: '第 1 步：名冊上只有座號、沒有姓名', why: '只有座號沒有姓名＝沒有這位學生。現況匯入時丟掉，座號看起來不連續；改成保留空號列，寫「名冊上沒有這位學生」，不算人數、不判定。範例：2、4 號是空號。',
    w: 1100, h: 820,
    render: (L) => {
      const d = L.model.emptyData();
      const r = L.roster.rosterFromSheets([{ name: '名冊', rows: rosterRows }]);
      const { groups } = L.importbatch.rosterFileCandidates(d, r);
      L.importbatch.addRoster(d, groups, groups.map((g) => g.key));
      L.importbatch.applyVacantSeats?.(d, r);
      return String(L.classes.classesView({ data: d, ui: L.ui.freshUi() }));
    },
  },
  {
    no: '#203', title: '固定行事表：填颱風假的日期', why: '現況只能填日期，看不出是哪一次颱風；改成每個日期旁邊可以寫說明（選填，最多 40 字），清單與行事曆都帶出說明。',
    w: 900, h: 560,
    render: (L) => {
      const d = L.model.emptyData();
      d.semester = { startDate: '2026-08-31', endDate: '2027-01-20', label: '虛構學期' };
      d.school.calendar = { dayMarks: [], periodMarks: [], pending: [], ruled: [] };
      L.model.normalizeData(d);
      L.fixed.setFixedDates(d, 'typhoon', [{ date: '2026-09-15', note: '虛構颱風甲' }, { date: '2026-10-06', endDate: '2026-10-07', note: '虛構颱風乙' }]);
      return String(L.fixedtable.fixedDateDialog({ data: d, ui: { ...L.ui.freshUi(), fxDate: { id: 'typhoon', entries: d.fixed.manual.typhoon } } }));
    },
  },
  {
    no: '#204 #206', title: '第 3 步：頁首「目前查看」選高三', why: '頁首已經選高三，現況行事曆仍畫三個年級、標題寫全校，頁面裡還有第二個年級選單；改成跟著頁首只畫高三，標題寫高三，筆數寫「高三適用 N 筆（全校共 M 筆）」。類別名「活動停課」改「學校活動」。',
    w: 1180, h: 900,
    render: (L) => calPage(L, { calView: 'grade', cross: true, range: { grade: 3 } }),
  },
  {
    no: '#205', title: '第 3 步：年級並排（全校）', why: '三個年級套到的項目完全一樣的日子合成一格「全校」。每個項目加類別小標籤與左側色帶：灰＝放假與停課、紫＝考試、藍＝學校活動與典禮、綠＝補課；待確認仍是黃色。依你的審稿意見「應該一律向左對齊」：每格、每個項目一律靠左；項目改成固定三欄（類別小標籤、名稱與節次、修改標記），標籤寬度一致，名稱都從同一條線開始。',
    w: 1180, h: 900,
    render: (L) => calPage(L, { calView: 'grade' }),
  },
  {
    no: '#207 #208 #209', title: '第 3 步：逐筆清單（視窗較窄時）', why: '欄名改「各班扣掉幾節（有學分的課）」，整天的項目寫「整天＝當天全部：」；固定行事表的停課日也顯示扣幾節，操作欄寫「不上課・依固定行事表」；最右邊的操作欄固定不被裁掉，表格右上方標「→ 還有 N 欄」（不蓋住欄名）。',
    w: 860, h: 900, narrow: true,
    render: (L) => {
      const d = L.demo.demoData();
      L.fixed.setFixedDates(d, 'typhoon', [{ date: '2026-10-08', note: '虛構颱風' }]);
      L.fixed.syncFixed(d);
      return calPage(L, { calView: 'list' }, d);
    },
  },
  {
    no: '#210', title: '設定：學分怎麼算、哪些課沒有學分、科目表', why: '依你的審稿意見「這裡排版很亂」：現況三張卡順序顛倒（「每週學分規則」說「看下面的課名規則」，但它排在最上面）、說明重複，科目表每列都寫一次「納入檢核」。改成一張「學分怎麼算」：先兩行事實（每學期學分、計入的節次），分隔線下是「哪些課沒有學分」的課名規則與一行說明；接著才是科目表，表頭寫「納入檢核」、每列只放方塊，上方一顆全選。',
    w: 1100, h: 1500,
    render: (L) => {
      const d = L.demo.demoData();
      const cls = d.classes.find((c) => c.id === d.currentClassId);
      const page = String(L.settings.settingsView({ data: d, rev: 1, ui: { ...L.ui.freshUi() } }, cls, L.model.compute(d, cls, 1)));
      // 照頁面上的順序取這幾張卡
      const parts = ['每週學分規則', 'id="credit-rules"', '<h2>科目與學分'].map((m) => [page.indexOf(m), sectionWith(page, m)]).filter(([i, x]) => i >= 0 && x).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
      return `<div class="page">${[...new Set(parts)].join('') || page}</div>`;
    },
  },
  {
    no: '全選', title: '全站原則：有勾選方塊的清單一律有「全選」', why: '依你定的全站原則：凡是一組勾選方塊，上方一顆「全選」，全部勾了變「全不選」，再按一次全部取消，旁邊寫已選幾項。範例是設定頁的「行事曆判讀規則」與「不上課的類別」（每個算法一顆）；其他清單（名單挑學生、行事曆編輯的特定班級、下載視窗、證據報告項目、計入的節次、逐筆登記的節次等）用同一個元件。下載視窗原本「全選」「取消選取」兩顆，改成一顆切換。',
    w: 1100, h: 1250,
    render: (L) => {
      const d = L.demo.demoData();
      const cls = d.classes.find((c) => c.id === d.currentClassId);
      const page = String(L.settings.settingsView({ data: d, rev: 1, ui: { ...L.ui.freshUi() } }, cls, L.model.compute(d, cls, 1)));
      return `<div class="page">${sectionWith(page, '行事曆判讀規則')}${sectionWith(page, '<h2>不上課的類別')}</div>`;
    },
  },
  {
    no: '#210', title: '匯入課表預覽：每班有學分節數對年級標準', why: '每班寫「✓ 有學分 31 節」；對不上年級標準（高一 31、高二高三 30）時寫「! 有學分 N 節，高一應 31 節」，套用後到課表把那門課改成算或不算。範例裡高一乙班多排了一節有學分的課。',
    w: 1100, h: 700,
    render: (L) => {
      const src = L.demo.demoData();
      const d = L.model.emptyData();
      d.semester = { ...src.semester };
      const classes = Object.entries(src.school.classes).map(([k, c], i) => {
        const v = c.timetableVersions[0];
        const cells = structuredClone(v.cells);
        if (i === 1) cells['1']['7'] = { subject: '英文', teacher: '丁老師' };   // 把彈性學習換成有學分的課
        return { classKey: k, className: c.className, grade: c.grade, homeroomTeacher: '', warnings: [], version: { label: c.className, startDate: src.semester.startDate, endDate: src.semester.endDate, endsAtSemesterEnd: true, cells } };
      });
      return String(L.importview.importDialog({ data: d, ui: { ...L.ui.freshUi(), imp: { tt: { fileName: '虛構課表.docx', classes, warnings: [], skipped: [] } } } }));
    },
  },
  {
    no: '調課單', title: '匯入調課單預覽', why: '副標題寫出合併了幾份教師聯；多個檔都有「由 PDF 讀出」只寫一行（檔名收起來）；同一張單各列原因不同時只歸在一組、不重複出現；「兩聯寫的不一樣」自成一組排第一。',
    w: 1180, h: 1100,
    render: (L) => String(L.importview.importDialog({ data: slipData(L), ui: { ...L.ui.freshUi(), imp: { mv: slipPreview(L) } } })),
  },
];

function slipData(L) {
  const d = L.demo.demoData();
  return d;
}

/** 虛構的三個調課單檔：兩個 PDF、一個 Word；B7 這張單同時有「兩聯不一致」與「科目不符」 */
function slipPreview(L) {
  const row = (n, sheetId, extra = {}) => ({ moveId: `${sheetId}-${n}`, sheetId, classKey: '高一甲', className: '高一甲班', subject: '國文', tracked: true,
    from: { date: '2026-12-16', period: n }, to: { date: '2026-12-17', period: n }, status: 'ok', ...extra });
  const file = (fileName, rows, pdf, dup) => ({
    fileName, rows, unmatched: [], ignored: [], temp: [], check: { pairs: [] },
    preview: { warnings: pdf ? [{ severity: 'info', code: 'pdf_source', message: '這份調課單由 PDF 讀出' }] : [], stats: { teacherDuplicates: dup } },
  });
  const files = [
    file('虛構調課單一.pdf', [row(1, 'A1')], true, 3),
    file('虛構調課單二.pdf', [row(4, 'A2')], true, 2),
    file('虛構調課單三.docx', [
      row(2, 'B7', { status: 'mismatch', cause: 'copies', sheetHeld: true, message: '12/16 第 2 節：教師聯寫調到 12/17 第 3 節，班級通知單寫 12/17 第 2 節，兩聯不一致，請對照原單' }),
      row(5, 'B7', { status: 'mismatch', cause: 'subject', sheetHeld: true, subject: '英', message: '12/16 第 5 節：課表是「英文」，單據寫「英」' }),
      row(6, 'B9'),
    ], false, 0),
  ];
  return L.importbatch.combineMoves(files);
}

// ---------- 組頁 ----------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
// 靜態快照裡沒有 main.js：照 syncPickAll 的規則把「全選」按鈕的字與已選幾項填上
const PICK_SYNC = '<script>for(const b of document.querySelectorAll("[data-action=pick-group]")){const bx=[...document.querySelectorAll("[data-pick=\\""+b.dataset.group+"\\"] input[type=checkbox]"+(b.dataset.only||""))].filter(x=>!x.disabled);const on=bx.filter(x=>x.checked).length,all=bx.length&&on===bx.length,w=b.closest(".pick-all-wrap");if(w)w.hidden=bx.length<2;b.textContent=all?"全不選":"全選";b.setAttribute("aria-pressed",all?"true":on?"mixed":"false");const n=w&&w.querySelector(".pick-count");if(n)n.textContent=on?"已選 "+on+"／"+bx.length+" "+(b.dataset.unit||"項"):"共 "+bx.length+" "+(b.dataset.unit||"項")}</script>';
const doc = (css, body, narrow) => `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}
body{padding:16px}</style></head><body><div id="app">${body}</div>${PICK_SYNC}${narrow ? '<script>for(const b of document.querySelectorAll(".scroll")){const t=b.querySelector("table");if(t&&t.scrollWidth>b.clientWidth+1){b.classList.add("over","can-right");if(t.dataset.freezeRight){const n=[...t.tHead.rows[0].cells].slice(0,-1).filter(c=>c.offsetLeft+c.offsetWidth>b.clientWidth+1).length;if(n){b.dataset.more=n;const h=document.createElement("div");h.className="more-cols";h.innerHTML="<span>→ 還有 "+n+" 欄</span>";b.before(h)}t.style.setProperty("--sxr",(b.clientWidth-t.scrollWidth)+"px")}}}</script>' : ''}</body></html>`;

const main = await load(mainRoot);
const branch = await load(branchRoot);
const safe = (L, s) => { try { return s.render(L); } catch (e) { return `<div class="note warn">這個版本畫不出這個畫面（${String(e.message).slice(0, 80)}）</div>`; } };

// 輸出檔名以 / 結尾＝多檔版（每個畫面一個檔，給 claude.ai 頁面用）；否則單檔版（srcdoc，放 docs/design/mockups）
const multi = outFile.endsWith('/');
if (multi) { fs.mkdirSync(path.join(outFile, 'frames'), { recursive: true }); fs.writeFileSync(path.join(outFile, 'frames/main.css'), main.css); fs.writeFileSync(path.join(outFile, 'frames/branch.css'), branch.css); }
const frame = (L, which, s, i, title) => {
  const body = safe(L, s);
  if (!multi) return `<iframe title="${title}" width="${s.w}" height="${s.h}" srcdoc="${esc(doc(L.css, body, s.narrow))}"></iframe>`;
  const name = `frames/${i + 1}-${which}.html`;
  fs.writeFileSync(path.join(outFile, name), doc(null, body, s.narrow).replace('<style>null', `<link rel="stylesheet" href="${which === 'now' ? 'main' : 'branch'}.css"><style>`));
  return `<iframe title="${title}" width="${s.w}" height="${s.h}" src="${name}" loading="lazy"></iframe>`;
};
const blocks = scenes.map((s, i) => `<section class="pair" id="s${i + 1}">
  <h2><span class="no">${s.no}</span>${s.title}</h2>
  <p class="why">${s.why}</p>
  <div class="cols">
    <figure><figcaption class="now">現況（main）</figcaption>${frame(main, 'now', s, i, `${s.title} 現況`)}</figure>
    <figure><figcaption class="new">改進（審稿分支）</figcaption>${frame(branch, 'new', s, i, `${s.title} 改進`)}</figure>
  </div>
</section>`).join('\n');

const out = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>零學分檢核 介面審稿：原始資料測試時提出的問題</title>
<meta name="claude:search" content="零學分檢核網站的介面審稿頁：每個問題左右並排「現況」與「改進」兩個畫面快照，涵蓋班級名單、固定行事表、第 3 步行事曆、學分設定、課表與調課單匯入預覽。全部是虛構範例資料。">
<style>
:root{color-scheme:light}
body{margin:0;padding:24px;background:#EEF0F3;font-family:"Noto Sans TC","Microsoft JhengHei","PingFang TC",system-ui,sans-serif;color:#1E2430;line-height:24px}
h1{font-size:28px;line-height:36px;margin:0 0 8px}
.lead{max-width:960px;margin:0 0 8px}
.toc{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 32px;padding:0;list-style:none}
.toc a{display:inline-block;padding:4px 12px;border-radius:999px;background:#fff;border:1px solid #C9CED5;color:#1E2430;text-decoration:none;font-size:13px}
.pair{margin:0 0 48px}
.pair h2{font-size:20px;line-height:28px;margin:0}
.no{display:inline-block;margin-right:8px;padding:0 8px;border-radius:6px;background:#1E2430;color:#fff;font-size:13px}
.why{max-width:1100px;margin:4px 0 12px;font-size:15px;color:#3A4250}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:16px}
figure{margin:0;min-width:0}
figcaption{font-size:13px;font-weight:700;margin:0 0 4px;padding:2px 10px;border-radius:6px;display:inline-block}
.now{background:#E6E8EC;color:#4F5765}.new{background:#E5F1EA;color:#24583F}
iframe{display:block;width:100%;border:1px solid #C9CED5;border-radius:12px;background:#fff}
.howto{max-width:960px;background:#fff;border:1px solid #C9CED5;border-radius:12px;padding:16px 20px;margin:0 0 32px}
.howto h2{font-size:16px;margin:0 0 8px}.howto code{background:#EEF0F3;padding:1px 6px;border-radius:4px}
</style>
</head>
<body>
<h1>介面審稿：原始資料測試時提出的問題</h1>
<p class="lead">左邊是目前網站（main）的畫面，右邊是改好、還沒合併的版本。兩邊用同一份虛構範例資料，畫面是靜態快照（按鈕按了沒有反應）。你看完說「全部同意」或指出要改的項目，我再合併上線。</p>
<div class="howto"><h2>想自己點點看</h2>改好的版本在 GitHub 分支 <code>ui-review-1228</code>。在電腦上：<code>git fetch &amp;&amp; git switch ui-review-1228</code>，再用本機伺服器開 <code>app/index.html</code>（例如 <code>npx serve .</code>），按「試用範例資料」。合併前不會影響正式網站。</div>
<ul class="toc">${scenes.map((s, i) => `<li><a href="#s${i + 1}">${s.no} ${s.title}</a></li>`).join('')}</ul>
${blocks}
</body>
</html>
`;
fs.writeFileSync(multi ? path.join(outFile, 'index.html') : outFile, out);
console.log('已產生', outFile, out.length);
