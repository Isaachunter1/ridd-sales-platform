// Kobe Week, automated: the rep's last full week of knocking (per Isaac, Dec 9 2026).
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'packages', 'engine', 'src', '30-competitions.js'), 'utf8');
const i = src.indexOf('const KOBE_LAST_FULL_FROM'), j = src.indexOf('function kobeWeekCompute(', i); assert.ok(i > 0 && j > i);
const K = new Function('TIER', 'function _indicatorDeptOf(s){return s.dept||"d2d"} function frPendingServiced(s){return s.ok!==false} function dateSoldToIso(d){return d} function getCanonicalRepName(n){return n}'
  + 'function isLastResort(s){return !!s.lr} function scAuditPassed(f){return /passed|no audit/i.test(f)} function getRepTier(){return TIER}'
  + src.slice(i, j) + ';return { kobeLastFullWeekCompute, KOBE_LAST_FULL_FROM, KOBE_FULL_WEEK_DAYS };');
const sale = (rep, day, cv, o) => Object.assign({ rep, dateSold: day, contractValue: cv, customerFlags: 'Passed Audit' }, o);
// 2027: Sun Jul 4 – Sat Jul 10 · Sun Jul 11 – Sat Jul 17 · Sun Jul 18 – Sat Jul 24
const wk = (rep, days, cv, o) => days.map(d => sale(rep, '2027-07-' + String(d).padStart(2, '0'), cv, o));

test('the Kobe week is the latest week with sales on at least 4 of the 6 days; a later partial week is not it', () => {
  const M = K('vet'); assert.equal(M.KOBE_LAST_FULL_FROM, 2027); assert.equal(M.KOBE_FULL_WEEK_DAYS, 4);
  const rows = [...wk('A', [5, 6, 7, 8, 9], 2500), ...wk('A', [12, 13, 14, 15], 3000), ...wk('A', [19, 20, 21], 9000)];   // 5 days, then 4 days, then Mon–Wed only
  const a = M.kobeLastFullWeekCompute(rows, 2027)[0];
  assert.equal(a.kobeWk, '2027-07-11'); assert.equal(a.kobeDays, 4); assert.equal(a.cur, 12000);
  assert.equal(a.bestWk, '2027-07-04'); assert.equal(a.bestRev, 12500);   // the best week BEFORE the Kobe week; the big partial week after it is not the number to beat
  assert.equal(a.target, 12500); assert.equal(a.earned, false);
  assert.deepEqual(Object.keys(a.byDay).sort(), ['2027-07-12', '2027-07-13', '2027-07-14', '2027-07-15']);
});
test('beating the best earlier week earns it; the tier minimum still floors the target', () => {
  const M = K('rookie');
  const r = M.kobeLastFullWeekCompute([...wk('B', [5, 6], 1500), ...wk('B', [12, 13, 14, 15, 16], 1500)], 2027)[0];
  assert.equal(r.bestRev, 3000); assert.equal(r.target, 7000); assert.equal(r.cur, 7500); assert.equal(r.earned, true); assert.equal(r.earnedVia, 'kobe');
  assert.equal(K('vet').kobeLastFullWeekCompute([...wk('B', [5, 6], 1500), ...wk('B', [12, 13, 14, 15, 16], 1500)], 2027)[0].earned, false);   // vets need $10K
});
test('a selling day is any day they sold; Sunday is not one of the six; revenue follows the audit basis', () => {
  const M = K('vet');
  // Sun 11 + Mon–Wed = only 3 of the six days: not a full week
  assert.equal(M.kobeLastFullWeekCompute(wk('C', [11, 12, 13, 14], 4000), 2027)[0].kobeWk, null);
  // four days sold, two of them on accounts that failed audit / last resort: still a full week of knocking, but only passed revenue counts
  const rows = [...wk('D', [12, 13], 4000), ...wk('D', [14], 4000, { customerFlags: 'Failed Audit' }), ...wk('D', [15], 50, { lr: true })];
  const d = M.kobeLastFullWeekCompute(rows, 2027)[0]; assert.equal(d.kobeWk, '2027-07-11'); assert.equal(d.kobeDays, 4); assert.equal(d.cur, 8000);
  assert.equal(M.kobeLastFullWeekCompute(rows, 2027, 'all')[0].cur, 12000);   // Serviced basis: failed audit in, last resort still out
  // other years, other departments and sold-not-started accounts are left out
  assert.equal(M.kobeLastFullWeekCompute([...wk('E', [12, 13, 14, 15], 1, { dept: 'office' }), sale('E', '2026-07-13', 1)], 2027).length, 0);
});
