// 班級總表（使用者 2026-12-29）：只列該班有上的科目；看全校時一班一張、可收合。範例資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoData } from '../app/demo.js';
import { normalizeData, computeAll, compute, classView, trackedClasses } from '../app/model.js';
import { freshUi } from '../app/ui.js';
import { overviewView } from '../app/views/overview.js';

const data = () => {
  const d = normalizeData(demoData());
  // 讓第二班少一科：課表裡拿掉「數學」
  const [, b] = trackedClasses(d);
  for (const v of d.school.classes[b.classKey].timetableVersions) {
    for (const day of Object.values(v.cells)) for (const [p, c] of Object.entries(day)) if (c?.subject === '數學') delete day[p];
  }
  return d;
};
const heads = (html) => [...html.matchAll(/<div class="s">(?:<span[^>]*>! <\/span>)?([^<]+)<\/div>/g)].map((m) => m[1]);

test('看全校：一班一張表，各列各班有上的科目，可收合並記住', () => {
  const d = data();
  const members = trackedClasses(d);
  const pseudo = { id: '__all__', name: '全校', members, timetableVersions: members.flatMap((x) => classView(d, x).timetableVersions) };
  const app = { data: d, rev: 1, ui: { ...freshUi(), cross: true, ovMatrix: true } };
  const out = String(overviewView(app, pseudo, computeAll(d, 1, members), { cross: true }));
  const blocks = out.split('<details class="ov-class"').slice(1);
  assert.equal(blocks.length, members.length);
  assert.ok(blocks.every((x) => x.startsWith(' open')), '預設展開');
  assert.ok(heads(blocks[0]).includes('數學'));
  assert.ok(!heads(blocks[1]).includes('數學'), '沒上的科目不列欄');
  assert.doesNotMatch(blocks[0], /<th scope="col">班級<\/th>/);
  app.ui.ovClosed = [members[0].id];
  assert.match(String(overviewView(app, pseudo, computeAll(d, 1, members), { cross: true })), /<details class="ov-class" >\s*<summary data-action="ov-class"/);
});

test('看單一班：一張表，只列這班有上的科目', () => {
  const d = data();
  const c = trackedClasses(d)[1];
  const out = String(overviewView({ data: d, rev: 2, ui: { ...freshUi(), ovMatrix: true } }, classView(d, c), compute(d, c, 2)));
  assert.doesNotMatch(out, /class="ov-class"/);
  assert.ok(heads(out).length > 1 && !heads(out).includes('數學'));
});
