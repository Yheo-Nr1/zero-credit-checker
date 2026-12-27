// 學生頁、科目頁「‹ 回剛才那頁」：改由足跡決定（app/trail.js，設計稿第 7 項）。上一位／下一位不改變來源。
import { backFor } from './trail.js';

export const FALLBACK = { label: '檢核結果', hash: '#/overview' };

/** parts：位置列裡本頁之前的層次（例如科目頁的學生），足跡若停在那一層就再往前找 */
export function backTo(app, parts = []) {
  return backFor(app.ui?.trail ?? [], parts, FALLBACK);
}
