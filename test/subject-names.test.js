// 同一科的不同寫法併成一科（使用者 2026-12-28 決定：去掉（雙語）等授課標記後同名＝同一科、學分相加；「數A/B就是算數學」）。
// 全部是虛構課表。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeClass, subjectAliases, canonicalInput, stripDelivery, stripTrack, subjectFoldKey } from '../src/index.js';
import { crossCheck } from '../src/crosscheck.js';
import { baseInput, baseCells, T, absencesAt, subjectOf, studentSubject } from './fixtures.js';

const ver = (cells) => [{ id: 'v1', startDate: '2026-09-07', endDate: '2026-10-30', cells }];

test('授課標記拿掉後同名、或只差斜線與「學」字的，在同一班併成一種寫法', () => {
  const a = subjectAliases(ver({
    1: { 1: T('體育'), 2: T('體育'), 3: T('體育(雙語)'), 4: T('數學AB'), 5: T('數學AB'), 6: T('數A/B(雙語)') },
    2: { 1: T('數學AB(雙語)'), 2: T('物理(輔)'), 3: T('物理'), 4: T('國'), 5: T('國防'), 6: T('家政(雙語)') },
  }));
  assert.equal(a.get('體育(雙語)'), '體育');
  assert.equal(a.get('數A/B(雙語)'), '數學');
  assert.equal(a.get('數學AB(雙語)'), '數學');
  assert.equal(a.get('數學AB'), '數學', '帶組別記號的一組併成拿掉記號的名稱');
  assert.equal(a.has('物理(輔)'), false, '(輔) 不是授課標記：輔導課另外算');
  assert.equal(a.has('國'), false, '不做縮寫的子序列比對：「國」不是「國防」');
  assert.equal(a.has('家政(雙語)'), false, '這班只有一種寫法就照原樣');
  assert.equal(a.has('體育'), false);
});

test('併成的名稱：沒標記的優先，其次節數多的，再其次字多的', () => {
  assert.equal(subjectAliases(ver({ 1: { 1: T('音樂(雙語)'), 2: T('音樂(雙語)'), 3: T('音樂') } })).get('音樂(雙語)'), '音樂');
  assert.equal(subjectAliases(ver({ 1: { 1: T('數A/B'), 2: T('數學AB') } })).get('數A/B'), '數學');
  assert.equal(stripDelivery('體育（雙語）'), '體育');
  assert.equal(subjectFoldKey('數 A／B（雙語）'), '數');
});

test('組別記號：只拿掉課名最後一到兩個大寫字母；同班有「數學」和「數學A」就併成「數學」', () => {
  assert.equal(stripTrack('數學AB'), '數學');
  assert.equal(stripTrack('數A/B'), '數');
  assert.equal(stripTrack('自然探究B'), '自然探究');
  assert.equal(stripTrack('物理Cafe'), '物理Cafe', '小寫是課名的一部分');
  assert.equal(stripTrack('英文ESP'), '英文ESP', '三個字母以上不是組別記號');
  assert.equal(stripTrack('AB'), 'AB', '拿掉後要還有中文');
  const a = subjectAliases(ver({ 1: { 1: T('數學'), 2: T('數學'), 3: T('數學A'), 4: T('物理'), 5: T('物理Cafe'), 6: T('化學B') } }));
  assert.equal(a.get('數學A'), '數學');
  assert.equal(a.has('數學'), false);
  assert.equal(a.has('物理Cafe'), false);
  assert.equal(a.has('化學B'), false, '這班只有一種寫法就照原樣');
});

test('單雙週與分組的格子也一起改名；原始課表不動', () => {
  const versions = ver({ 1: { 1: { odd: T('體育(雙語)'), even: T('美術') }, 2: T('體育'), 3: { subject: '手語／體育(雙語)', group: [T('手語'), T('體育(雙語)')] } } });
  const input = { timetableVersions: versions };
  const out = canonicalInput(input);
  assert.equal(out.timetableVersions[0].cells[1][1].odd.subject, '體育');
  assert.equal(out.timetableVersions[0].cells[1][3].group[1].subject, '體育');
  assert.equal(versions[0].cells[1][1].odd.subject, '體育(雙語)', '原始課表不改');
  assert.equal(canonicalInput(input), out, '重複呼叫結果相同');
  assert.equal(canonicalInput(out), out);
});

test('引擎：兩種寫法算成一科，學分與應出席節數相加，缺課也算在一起', () => {
  const cells = baseCells();
  cells[4][2] = T('數學(雙語)', '張老師');   // 週四多一節雙語數學：數學每週 4 節
  const input = baseInput({ timetableVersions: [{ id: 'v1', label: '第一版', startDate: '2026-09-07', endDate: '2026-10-30', cells }],
    absences: absencesAt([{ date: '2026-09-07', period: 1 }, { date: '2026-09-10', period: 2 }], ['曠課', '曠課']) });
  const r = computeClass(input);
  assert.equal(subjectOf(r, '數學(雙語)'), undefined, '不再單獨成一科');
  const sr = studentSubject(r, '數學');
  assert.equal(sr.modes.narrow.noExclusion.total, 32, '原本數學 24 節＋雙語 8 節');
  assert.equal(sr.modes.narrow.noExclusion.numerator, 2, '雙語那節的曠課也算在數學');
  const cc = crossCheck(input, r);
  assert.equal(cc.ok, true, JSON.stringify(cc.mismatches?.slice(0, 2)));
});

test('調課單寫有授課標記的科目，也對得上課表併好的名稱', () => {
  const cells = baseCells();
  cells[4][2] = T('數學(雙語)', '張老師');
  const input = canonicalInput(baseInput({ timetableVersions: [{ id: 'v1', startDate: '2026-09-07', endDate: '2026-10-30', cells }],
    moves: [{ id: 'm1', subject: '數學(雙語)', from: { date: '2026-09-10', period: 2 }, to: { date: '2026-09-11', period: 2 } }, { id: 'm2', subject: '物理(雙語)', from: { date: '2026-09-10', period: 1 }, to: { date: '2026-09-11', period: 3 } }] }));
  assert.equal(input.moves[0].subject, '數學');
  assert.equal(input.moves[1].subject, '物理', '課表只寫「物理」，單據寫「物理(雙語)」也認得');
});

test('逐科設定：原寫法的設定搬到併成的名稱', () => {
  const cells = baseCells();
  cells[4][2] = T('數學(雙語)', '張老師');
  const input = canonicalInput(baseInput({ timetableVersions: [{ id: 'v1', startDate: '2026-09-07', endDate: '2026-10-30', cells }], subjectSettings: { '數學(雙語)': { credits: 4 } } }));
  assert.deepEqual(input.subjectSettings['數學'], { credits: 4 });
});
