// 獨立審核 #240：分辨檔案種類時讀過的 Excel，預覽不再解壓第二次；結果和直接讀完全相同。全部虛構資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyFile, readAttendance, readRoster } from '../app/importbatch.js';
import { loadAttendanceFile, applyAttendanceConfig } from '../app/attendance.js';
import { buildXls } from './helpers/xls-builder.js';
import { makeXlsx } from './helpers/xlsx-builder.js';

const HEAD = ['班級', '座號', '學號', '姓名', '日期', 'o', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const row = (no, mark) => ['高一甲班', '1', no, '虛構', '2026-09-07', '', mark, '', '', '', '', '', '', '', ''];
const att = (mark = '曠') => makeXlsx([{ name: '缺曠', rows: [HEAD, row('900001', mark)] }]);
/** 數一數這個檔的內容被讀了幾次 */
function counted(bytes, name) {
  const file = new File([bytes], name);
  const real = file.arrayBuffer.bind(file);
  file.reads = 0;
  file.arrayBuffer = () => { file.reads++; return real(); };
  return file;
}

test('#240 缺曠 .xlsx、.xls：分辨後預覽只讀一次，結果和直接讀相同', async () => {
  const xls = buildXls([{ name: '缺曠', rows: [HEAD, row('900001', '曠')] }]);
  for (const [bytes, name] of [[att(), 'a.xlsx'], [xls, 'a.xls']]) {
    const file = counted(bytes, name);
    assert.equal((await classifyFile(file)).kind, 'att');
    const got = await readAttendance(file);
    assert.equal(file.reads, 1, name);
    assert.deepEqual(got, await loadAttendanceFile(await new File([bytes], name).arrayBuffer(), name));
    // 用過就放掉：同一個檔再匯入一次會重新讀，不拿舊結果
    await readAttendance(file);
    assert.equal(file.reads, 2, name);
  }
});

test('#240 同名不同檔不會拿錯；沒分辨過的檔照常讀', async () => {
  const [a, b] = [counted(att('曠'), 'x.xlsx'), counted(att('事'), 'x.xlsx')];
  await classifyFile(a);
  const code = async (f) => (await readAttendance(f)).analysis.preview.records[0].code;
  assert.equal(await code(b), '事');
  assert.equal(await code(a), '曠');
});

test('#240 分辨之後才改代碼對照：預覽照新的設定', async () => {
  const f = counted(att('假'), 'x.xlsx');
  await classifyFile(f);
  try {
    applyAttendanceConfig({ attendanceCodes: { 假: 'personal' } });
    assert.equal((await readAttendance(f)).analysis.preview.records[0].type, 'personal');
  } finally { applyAttendanceConfig({}); }
});

test('#240 名單 Excel、CSV：分辨後預覽只讀一次；壞檔不留下結果', async () => {
  const rows = [['班級', '座號', '學號', '姓名'], ['高一甲', '1', '900001', '測試甲']];
  for (const [bytes, name] of [[makeXlsx([{ name: '名單', rows }]), 'r.xlsx'], [rows.map((r) => r.join(',')).join('\n'), 'r.csv']]) {
    const file = counted(bytes, name);
    assert.equal((await classifyFile(file)).kind, 'roster');
    assert.equal((await readRoster(file)).classes[0].students[0].name, '測試甲');
    assert.equal(file.reads, 1, name);
  }
  const bad = counted('不是 Excel', 'bad.xlsx');
  assert.equal((await classifyFile(bad)).kind, null);
  await assert.rejects(readAttendance(bad));
});
