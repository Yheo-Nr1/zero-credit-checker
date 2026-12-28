import test from 'node:test';
import assert from 'node:assert/strict';
import { compareClassName } from '../app/dashboard.js';

// 通案：班名依天干順序排（甲、乙、丙…），不依筆畫；各頁的班級排序都用同一把尺
test('班名依天干順序排序，數字依數值', () => {
  assert.deepEqual(['高一丙班', '高一乙班', '高二甲班', '高一甲班'].sort(compareClassName), ['高一甲班', '高一乙班', '高一丙班', '高二甲班']);
  assert.deepEqual(['101', '110', '102'].sort(compareClassName), ['101', '102', '110']);
});

test('請假、調課、匯入批次的班級排序不再用筆畫比較', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const f of ['app/views/leave.js', 'app/views/moves.js', 'app/importbatch.js']) {
    const src = await readFile(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.ok(!/c\.name\.localeCompare|className\.localeCompare|a\[1\]\.localeCompare\(b\[1\], 'zh-Hant'\)/.test(src), f);
  }
});
