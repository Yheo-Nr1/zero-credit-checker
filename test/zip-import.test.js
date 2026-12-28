// 調課單、課表直接選 .zip（清單第 18 項）：瀏覽器內解壓、含子資料夾、略過其他檔並列名、Big5 檔名、
// 加密與 RAR／7z 給清楚說明、重複的檔只算一次。全部是虛構資料與手工做的小壓縮檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractArchive, expandArchives } from '../src/import/archive.js';
import { entryName, openZip } from '../src/import/zip.js';
import { scanFolder } from '../app/folderimport.js';
import { zipNote } from '../app/views/importview.js';
import { docx, movesTable } from './helpers/docx-builder.js';
import { crc32 } from '../src/report/zip.js';

const enc = (s) => new TextEncoder().encode(s);
/** 手工 ZIP（只用 stored）：每項 { name: string|Uint8Array, data, flags }，name 給位元組＝不標 UTF-8 */
function rawZip(items) {
  const parts = []; const central = []; let off = 0;
  for (const it of items) {
    const name = typeof it.name === 'string' ? enc(it.name) : it.name;
    const flags = it.flags ?? (typeof it.name === 'string' ? 0x800 : 0);
    const data = it.data ?? new Uint8Array(0);
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, flags, true); lh.setUint16(8, 0, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, flags, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, items.length, true); end.setUint16(10, items.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0)); let p = 0;
  for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}
const fakeFile = (name, bytes, lastModified = 0) => ({
  name, size: bytes.length, lastModified,
  arrayBuffer: async () => bytes.slice().buffer,
  text: async () => new TextDecoder().decode(bytes),
  slice: (a, b) => ({ arrayBuffer: async () => bytes.slice(a, b).buffer }),
});
const hex = (s) => new Uint8Array(s.split(' ').map((x) => parseInt(x, 16)));
const BIG5_NAME = hex('b5 ea ba 63 bd d5 bd d2 b3 e6 2e 64 6f 63 78');   // 「虛構調課單.docx」的 Big5
const slip = (d) => docx(movesTable({ className: '高一甲', range: [115, 9, 7, 9, 11], rows: [['數', [9, d, 1, 1], [9, d + 1, 2, 2]]] }));

test('檔名編碼：UTF-8 旗標、沒標的 UTF-8、Big5（Windows 中文版）', () => {
  assert.equal(entryName(enc('調課單.docx'), 0x800), '調課單.docx');
  assert.equal(entryName(enc('調課單.docx'), 0), '調課單.docx');
  assert.equal(entryName(BIG5_NAME, 0), '虛構調課單.docx');
});

test('含子資料夾的 Word／PDF 都取出；__MACOSX、._ 檔、資料夾項目不列；其他檔列名略過', async () => {
  const z = rawZip([
    { name: '調課/' }, { name: '調課/九月/a.docx', data: slip(7) }, { name: '調課/十月/b.pdf', data: enc('%PDF-1.4 x') },
    { name: BIG5_NAME, data: slip(14) },
    { name: '__MACOSX/調課/九月/._a.docx', data: enc('x') }, { name: '調課/.DS_Store', data: enc('x') },
    { name: '調課/說明.txt', data: enc('x') }, { name: '調課/舊.doc', data: enc('x') }, { name: '調課/再包一層.zip', data: enc('x') },
  ]);
  const r = await extractArchive(z, { name: '調課單.zip' });
  assert.deepEqual(r.files.map((f) => [f.path, f.name]), [['調課/九月/a.docx', 'a.docx'], ['調課/十月/b.pdf', 'b.pdf'], ['虛構調課單.docx', '虛構調課單.docx']]);
  assert.deepEqual(r.skipped.map((s) => s.path), ['調課/說明.txt', '調課/舊.doc', '調課/再包一層.zip']);
  assert.match(r.skipped[1].reason, /另存成 \.docx/);
});

test('加密的壓縮檔、RAR、7z、壞檔：清楚說明，不丟出看不懂的錯', async () => {
  const locked = rawZip([{ name: 'a.docx', data: slip(7), flags: 0x801 }]);
  await assert.rejects(extractArchive(locked, { name: '加密.zip' }), /設密碼/);
  await assert.rejects(extractArchive(enc('Rar!\x1a\x07\x00 x'), { name: '調課.rar' }), /RAR 壓縮檔.*改存成 \.zip/);
  await assert.rejects(extractArchive(new Uint8Array([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]), { name: '調課.zip' }), /7z 壓縮檔/);
  await assert.rejects(extractArchive(enc('不是壓縮檔'), { name: '壞.zip' }), /壓縮檔損毀/);
  await assert.rejects(openZip(locked).read('a.docx'), /設密碼/);
});

test('一包裡同一個檔放兩個資料夾、同一包選兩次：只算一次', async () => {
  const z = rawZip([{ name: '九月/a.docx', data: slip(7) }, { name: '備份/a.docx', data: slip(7) }, { name: '九月/b.docx', data: slip(14) }]);
  const r = await expandArchives([{ file: fakeFile('甲.zip', z) }, { file: fakeFile('甲(1).zip', z) }]);
  assert.deepEqual(r.list.map((x) => x.path), ['甲.zip/九月/a.docx', '甲.zip/九月/b.docx']);
  assert.equal(r.duplicates.length, 4);
  assert.equal(r.duplicates[0].sameAs, '甲.zip/九月/a.docx');
  assert.equal(r.archives, 2);
});

test('沒有壓縮檔時清單照舊（一般檔之間不比對）', async () => {
  const a = fakeFile('a.docx', slip(7)); const b = fakeFile('b.docx', slip(7));
  const r = await expandArchives([{ file: a }, { file: b }]);
  assert.deepEqual(r.list.map((x) => x.file), [a, b]);
});

test('資料夾匯入：裡面的 .zip 解開一起分辨，略過與重複的檔列出原因', async () => {
  const z = rawZip([{ name: '十月/c.docx', data: slip(21) }, { name: '十月/a.docx', data: slip(7) }, { name: '十月/照片.jpg', data: enc('x') }]);
  const r = await scanFolder([{ path: '學期/a.docx', file: fakeFile('a.docx', slip(7)) }, { path: '學期/補.zip', file: fakeFile('補.zip', z) }]);
  const by = Object.fromEntries(r.items.map((i) => [i.path, i.kind ?? i.reason]));
  assert.equal(by['學期/補.zip/十月/c.docx'], 'mv');
  assert.match(by['學期/補.zip/十月/a.docx'], /內容相同，只算一次/);
  assert.match(by['學期/補.zip/十月/照片.jpg'], /不是 Word 或 PDF/);
});

test('預覽說明：解開幾個壓縮檔，沒讀的檔摺起來列名', () => {
  const s = String(zipNote({ archives: 1, skipped: [{ path: '甲.zip/說明.txt', reason: '不是 Word 或 PDF' }], duplicates: [] }));
  assert.match(s, /已解開 1 個壓縮檔.*另有 1 個檔沒有讀/);
  assert.match(s, /甲\.zip\/說明\.txt：不是 Word 或 PDF/);
  assert.equal(String(zipNote(null)), '');
});
