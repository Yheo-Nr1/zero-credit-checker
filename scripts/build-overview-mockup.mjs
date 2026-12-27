// 由實作畫面產生「檢核結果」模擬頁：docs/design/mockups/檢核結果.html（範例資料，全部虛構）。
// 用法：node scripts/build-overview-mockup.mjs
import fs from 'node:fs';
import { demoData } from '../app/demo.js';
import { compute, classView } from '../app/model.js';
import { freshUi } from '../app/ui.js';
import { overviewView } from '../app/views/overview.js';

// 每個框各嵌一份樣式：拿掉註解與多餘空白，模擬頁才不會超過 repo 的大小上限
const css = fs.readFileSync(new URL('../app/styles.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\r?\n\s*/g, ' ').replace(/\s*([{};])\s*/g, '$1');
const d = demoData();
const cls = d.classes[0];
const result = compute(d, cls, 1);
const view = classView(d, cls);
const render = (ui) => String(overviewView({ data: d, rev: 1, ui: { ...freshUi(), ...ui } }, view, result));

const page = (body) => `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="app">${body}</div></body></html>`;
const frame = (title, note, w, h, body) => `<section class="frame"><h2>${title}</h2><p class="note-line">${note}</p><iframe title="${title}" width="${w}" height="${h}" srcdoc="${page(body).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe></section>`;

const out = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>檢核結果・0 學分檢核模擬頁</title>
<meta name="claude:search" content="檢核結果頁的模擬頁：結論卡、三張名單卡、還不能定案的原因、全班矩陣、明細抽屜。所有班級、姓名與數字都是虛構的。">
<style>
body{margin:0;padding:24px;background:#EEF0F3;font-family:"Noto Sans TC","Microsoft JhengHei","PingFang TC",system-ui,sans-serif;color:#1E2430}
h1{font-size:24px;margin:0 0 8px}.lead{max-width:880px;line-height:24px;margin:0 0 24px}
.frame{margin:0 0 40px}.frame h2{font-size:18px;margin:0}.note-line{margin:4px 0 12px;font-size:13px;color:#3A4250}
iframe{display:block;border:1px solid #C9CED5;border-radius:12px;background:#fff;max-width:100%}
</style>
</head>
<body>
<h1>檢核結果（模擬頁）</h1>
<p class="lead">由實作畫面以範例資料產生，全部虛構；不含頂部兩列。畫面是靜態快照；實際可操作的版本在 app 的「試用範例資料」。設計規範見 docs/design/DESIGN.md §5〈檢核結果〉。</p>
${frame('桌機・結論、名單、原因清單', '標題列右側是「怎麼算總節數」三段切換；結論卡、三張名單卡、待處理原因依序往下。', 1280, 1500, render({ ovMatrix: false }))}
${frame('桌機・全班每科細節', '預設展開、列全班；有缺課的格子寫合計與曠、事分列，點開看明細。', 1280, 2100, render({}))}
${frame('右側明細抽屜', '點姓名、名單列或矩陣格子開啟。', 1280, 900, render({ ovMatrix: false, drawer: { student: result.students[0].student.id, subject: '' } }))}
${frame('手機 390', '名單卡往下排，三段切換排成一列。', 390, 1800, render({ ovMatrix: false }))}
</body>
</html>
`;
fs.writeFileSync(new URL('../docs/design/mockups/檢核結果.html', import.meta.url), out);
console.log('已產生 docs/design/mockups/檢核結果.html', out.length);
