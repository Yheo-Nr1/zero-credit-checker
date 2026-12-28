// 同一排的多顆按鈕一律放進 .actions（固定間距、同高、垂直置中），不可直接塞在 <p> 裡（Issue #202）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const views = join(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'views');

/** 找出同一個 <p>…</p> 裡有兩顆以上按鈕的地方（只看模板字串文字，不展開） */
export function crowdedParagraphs(src) {
  const out = [];
  const re = /<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(src))) {
    const n = (m[1].match(/class="btn[\s"]/g) || []).length;
    if (n >= 2) out.push(m[0].slice(0, 80));
  }
  return out;
}

test('偵測：同一段落兩顆按鈕會被抓到，放進 .actions 不會', () => {
  assert.equal(crowdedParagraphs('<p><button class="btn">a</button><button class="btn ghost">b</button></p>').length, 1);
  assert.equal(crowdedParagraphs('<div class="actions"><button class="btn">a</button><button class="btn">b</button></div>').length, 0);
  assert.equal(crowdedParagraphs('<p>說明 <button class="btn link">一顆</button></p>').length, 0);
});

test('所有頁面：沒有段落裡並排兩顆以上按鈕', () => {
  const bad = [];
  for (const f of readdirSync(views).filter((x) => x.endsWith('.js'))) {
    for (const hit of crowdedParagraphs(readFileSync(join(views, f), 'utf8'))) bad.push(`${f}: ${hit}`);
  }
  assert.deepEqual(bad, []);
});
