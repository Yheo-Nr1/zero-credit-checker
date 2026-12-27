// 新版提示列：版本比較、何時檢查、何時顯示、失敗時靜默、不自動重新整理
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isNewer, updateNotice, watchForUpdate, CHECK_INTERVAL, CHECK_MIN_GAP, CACHE_SETTLE } from '../app/update.js';
import { VERSION } from '../src/version.js';
import { ENGINE_VERSION } from '../src/engine.js';

test('版本比較：逐段比數字，格式不對當作沒有新版', () => {
  assert.equal(isNewer('1.8.3', '1.8.2'), true);
  assert.equal(isNewer('1.10.0', '1.9.9'), true);
  assert.equal(isNewer('2.0.0', '1.99.99'), true);
  assert.equal(isNewer('1.8.2', '1.8.2'), false);
  assert.equal(isNewer('1.8.1', '1.8.2'), false);
  for (const bad of [undefined, '', '1.9', '<img>', '1.9.0"']) assert.equal(isNewer(bad, '1.8.2'), false, String(bad));
});

function setup(load) {
  const on = {};
  const env = { time: 1000, reloads: 0, timers: [], timeouts: [] };
  env.doc = { visibilityState: 'visible', addEventListener: (k, f) => { on[k] = f; } };
  env.win = {
    setInterval: (f, ms) => env.timers.push({ f, ms }),
    setTimeout: (f, ms) => env.timeouts.push({ f, ms }),
    location: { reload: () => { env.reloads++; } },
  };
  env.box = { innerHTML: '', addEventListener: (k, f) => { on[`box:${k}`] = f; } };
  env.check = watchForUpdate({ current: '1.8.2', box: env.box, doc: env.doc, win: env.win, load, now: () => env.time });
  env.on = on;
  return env;
}

test('開頁未滿 10 分鐘不檢查（重新整理會拿到快取舊檔）；滿 10 分鐘才顯示', async () => {
  let calls = 0;
  const env = setup(async () => { calls++; return '1.8.3'; });
  env.time += CACHE_SETTLE - 1;
  await env.on.visibilitychange();
  assert.equal(calls, 0);
  assert.equal(env.box.innerHTML, '');
  assert.equal(env.timeouts[0].ms, CACHE_SETTLE);
  env.time += 1;
  await env.timeouts[0].f();
  assert.match(env.box.innerHTML, /有新版本 1\.8\.3/);
});

test('線上版號比較新才顯示提示列，且不自動重新整理；按鈕才重新整理', async () => {
  let remote = '1.8.2';
  const env = setup(async () => remote);
  env.time += CACHE_SETTLE;
  await env.check();
  assert.equal(env.box.innerHTML, '');
  remote = '1.8.3'; env.time += CHECK_MIN_GAP;
  await env.on.visibilitychange();
  assert.match(env.box.innerHTML, /有新版本 1\.8\.3/);
  assert.equal(env.reloads, 0);
  env.on['box:click']({ target: { closest: () => null } });
  assert.equal(env.reloads, 0);
  env.on['box:click']({ target: { closest: (s) => s === '[data-update="reload"]' } });
  assert.equal(env.reloads, 1);
});

test('背景分頁不檢查、連續切換不重複讀、定時為 30 分鐘', async () => {
  let calls = 0;
  const env = setup(async () => { calls++; return '1.8.2'; });
  env.time += CACHE_SETTLE;
  await env.check();
  await env.on.visibilitychange();
  assert.equal(calls, 1);
  env.time += CHECK_MIN_GAP; env.doc.visibilityState = 'hidden';
  await env.timers[0].f();
  assert.equal(calls, 1);
  env.doc.visibilityState = 'visible';
  await env.timers[0].f();
  assert.equal(calls, 2);
  assert.equal(env.timers[0].ms, CHECK_INTERVAL);
});

test('離線或讀不到：靜默，之後還會再試', async () => {
  let fail = true;
  const env = setup(async () => { if (fail) throw new Error('offline'); return '1.9.0'; });
  env.time += CACHE_SETTLE;
  await env.check();
  assert.equal(env.box.innerHTML, '');
  fail = false; env.time += CHECK_MIN_GAP;
  await env.check();
  assert.match(env.box.innerHTML, /1\.9\.0/);
});

test('提示列沿用提示元件與按鈕樣式；版號檔不 import 任何東西；頁面有放置點且 CSP 沒放寬', () => {
  assert.match(updateNotice('1.8.3'), /class="note info no-print[^"]*"[^]*class="btn sm[^"]*"/);
  assert.equal(ENGINE_VERSION, VERSION);
  assert.doesNotMatch(readFileSync(new URL('../src/version.js', import.meta.url), 'utf8'), /^\s*import\b/m);
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  assert.match(html, /<div id="update-bar" role="status"><\/div>/);
  assert.match(html, /connect-src 'none'/);
});
