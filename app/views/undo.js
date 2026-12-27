// 套用後的摘要與「復原這次套用」（第三批回饋規則 14、免學習方案 6）。之後資料又改過就收起，避免把後來的修改一起蓋掉。
import { html } from '../ui.js';

export function undoBar(app) {
  const u = app.ui.undo;
  if (!u || u.rev !== app.rev) return '';
  return html`<div class="page undo-bar no-print"><div class="note info" role="status">✓ ${u.label}
    <button type="button" class="btn sm" data-action="apply-undo">復原這次套用</button>
    <button type="button" class="btn ghost sm" data-action="apply-undo-close">知道了</button></div></div>`;
}
