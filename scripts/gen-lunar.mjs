// 產生 src/fixed-events.js 的內建農曆表（開發用，不在網頁執行）。
// 月份由 ICU 農曆判斷是幾月，初一是哪一天改用 Meeus《天文算法》第 49 章的朔日時刻（東經 120 度標準時）重算，
// 因為 ICU 在朔日接近午夜時會差一天（例：2027 春節）。用法：node scripts/gen-lunar.mjs 1990 2100
const [from = 1990, to = 2100] = process.argv.slice(2).map(Number);
const rad = (d) => (d * Math.PI) / 180;
function newMoonJDE(k) {
  const T = k / 1236.85;
  let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T - 0.00000015 * T ** 3 + 0.00000000073 * T ** 4;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const M = rad(2.5534 + 29.1053567 * k - 0.0000014 * T * T - 0.00000011 * T ** 3);
  const Mp = rad(201.5643 + 385.81693528 * k + 0.0107582 * T * T + 0.00001238 * T ** 3 - 0.000000058 * T ** 4);
  const F = rad(160.7108 + 390.67050284 * k - 0.0016118 * T * T - 0.00000227 * T ** 3 + 0.000000011 * T ** 4);
  const O = rad(124.7746 - 1.56375588 * k + 0.0020672 * T * T + 0.00000215 * T ** 3);
  const s = Math.sin;
  jde += -0.4072 * s(Mp) + 0.17241 * E * s(M) + 0.01608 * s(2 * Mp) + 0.01039 * s(2 * F) + 0.00739 * E * s(Mp - M)
    - 0.00514 * E * s(Mp + M) + 0.00208 * E * E * s(2 * M) - 0.00111 * s(Mp - 2 * F) - 0.00057 * s(Mp + 2 * F)
    + 0.00056 * E * s(2 * Mp + M) - 0.00042 * s(3 * Mp) + 0.00042 * E * s(M + 2 * F) + 0.00038 * E * s(M - 2 * F)
    - 0.00024 * E * s(2 * Mp - M) - 0.00017 * s(O) - 0.00007 * s(Mp + 2 * M) + 0.00004 * s(2 * Mp - 2 * F)
    + 0.00004 * s(3 * M) + 0.00003 * s(Mp + M - 2 * F) + 0.00003 * s(2 * Mp + 2 * F) - 0.00003 * s(Mp + M + 2 * F)
    + 0.00003 * s(Mp - M + 2 * F) - 0.00002 * s(Mp - M - 2 * F) - 0.00002 * s(3 * Mp + M) + 0.00002 * s(4 * Mp);
  const A = [[299.77, 0.107408, 0.000325], [251.88, 0.016321, 0.000165], [251.83, 26.651886, 0.000164], [349.42, 36.412478, 0.000126],
    [84.66, 18.206239, 0.00011], [141.74, 53.303771, 0.000062], [207.14, 2.453732, 0.00006], [154.84, 7.30686, 0.000056],
    [34.52, 27.261239, 0.000047], [207.19, 0.121824, 0.000042], [291.34, 1.844379, 0.00004], [161.72, 24.198154, 0.000037],
    [239.56, 25.513099, 0.000035], [331.55, 3.592518, 0.000023]];
  for (const [i, [a, b, c]] of A.entries()) jde += c * Math.sin(rad(a + b * k - (i === 0 ? 0.009173 * T * T : 0)));
  return jde;
}
// ΔT（秒）：Espenak & Meeus 多項式
function deltaT(y) {
  if (y < 2005) { const t = y - 2000; return 63.86 + 0.3345 * t - 0.060374 * t * t + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5; }
  if (y < 2050) { const t = y - 2000; return 62.92 + 0.32217 * t + 0.005589 * t * t; }
  if (y < 2150) return -20 + 32 * ((y - 1820) / 100) ** 2 - 0.5628 * (2150 - y);
  return 0;
}
const JD_UNIX = 2440587.5;
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
/** 朔日在東經 120 度標準時的日期 */
function newMoonDayNear(approxIso) {
  const t = Date.parse(`${approxIso}T00:00:00Z`);
  const yr = 1970 + t / 864e5 / 365.2425;
  let best = null;
  for (let k = Math.round((yr - 2000) * 12.3685) - 2; k <= Math.round((yr - 2000) * 12.3685) + 2; k++) {
    const jde = newMoonJDE(k);
    const ms = (jde - JD_UNIX) * 864e5 - deltaT(yr) * 1000 + 8 * 3600e3;
    if (!best || Math.abs(ms - t) < Math.abs(best - t)) best = ms;
  }
  return dayOf(best);
}
const f = new Intl.DateTimeFormat('en-u-ca-chinese', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
const add = (iso, k) => dayOf(Date.parse(`${iso}T00:00:00Z`) + k * 864e5);
const out = [];
for (let y = from; y <= to; y++) {
  const r = {};
  for (let d = `${y}-01-01`; d.startsWith(String(y)); d = add(d, 1)) {
    const p = Object.fromEntries(f.formatToParts(new Date(`${d}T00:00:00Z`)).map((x) => [x.type, x.value]));
    const k = `${p.month}/${p.day}`;
    if (k === '1/1') r.a = d;
    if (k === '5/5') r.b = d;
    if (k === '8/15') r.c = d;
  }
  // ICU 只用來判斷月份；初一改用朔日重算
  const fix = (iso, off) => add(newMoonDayNear(add(iso, -off)), off);
  const md = (iso) => iso.slice(5, 7) + iso.slice(8, 10);
  out.push(md(fix(r.a, 0)) + md(fix(r.b, 4)) + md(fix(r.c, 14)));
}
console.log(out.join(''));
