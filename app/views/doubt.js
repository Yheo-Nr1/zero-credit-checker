// 「應出席節數待確認」的標示：學分和課表節數對不起來的科目，判定照算但不能當定論（第三批回饋第 07 項、規則 19）
import { html } from '../ui.js';

export const doubtMark = (why) => (why ? html`<span class="small st-warn doubt">! 應出席節數待確認：${why}</span>` : '');
