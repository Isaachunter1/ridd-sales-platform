// The Media Plan on one base (per Isaac, Dec 10 2026): every line a percent of the whole marketing budget, any month typed over in dollars.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'integrations', 'marketing-plan.js'), 'utf8');
const i = src.indexOf('const MKP_DEFAULT_2027'), j = src.indexOf('// The plan\'s dollars for one app channel', i); assert.ok(i >= 0 && j > i, 'source markers moved');
const P = new Function(src.slice(i, j) + ';return { mkpCalc, mkpToBudgetBase, MKP_DEFAULT_2027 };')();
const plan = (over) => Object.assign(JSON.parse(JSON.stringify(P.MKP_DEFAULT_2027)), over || {});
const sum = (a) => a.reduce((x, y) => x + y, 0), near = (a, b, tol) => assert.ok(Math.abs(a - b) <= (tol == null ? 0.02 : tol), a + ' vs ' + b);
const same = (A, B) => { near(A.lsaYear, B.lsaYear, 0.5); A.lsa.forEach((v, k) => near(v, B.lsa[k])); A.rows.forEach((r, n) => r.m.forEach((v, k) => near(v, B.rows[n].m[k]))); A.total.forEach((v, k) => near(v, B.total[k], 0.1)); A.left.forEach((v, k) => near(v, B.left[k], 0.1)); };

test('restating a plan keeps every line\'s dollars in every month', () => {
  const old = plan(), N = P.mkpToBudgetBase(old);
  assert.equal(N.base, 'budget'); assert.equal(old.base, undefined);           // the plan handed in is not changed
  same(P.mkpCalc(old), P.mkpCalc(N));
  assert.ok(N.mix.every(r => r.s === undefined && r.sm === undefined && r.d === undefined && r.p > 0));   // on the curve: no typed months needed
  assert.equal(P.mkpToBudgetBase(N), N);                                        // already restated: handed straight back
});
test('a share that was set month by month comes across as typed dollars', () => {
  const old = plan(); old.mix[1].sm = Array(12).fill(18); old.mix[1].sm[6] = 33; old.lsaSm = Array(12).fill(24); old.lsaSm[2] = 10;
  const N = P.mkpToBudgetBase(old);
  same(P.mkpCalc(old), P.mkpCalc(N));
  assert.equal(N.mix[1].d.length, 12); assert.equal(N.lsaD.length, 12);
});
test('the percents are of the whole budget and add up with what is left to place', () => {
  const N = P.mkpToBudgetBase(plan()), C = P.mkpCalc(N);
  const placed = N.lsaP + sum(N.mix.map(r => r.p)) + C.feeYear / C.budget * 100, left = C.leftYear / C.budget * 100;
  near(placed + left, 100, 0.001);
});
test('raising one line moves no other line; it comes out of Left to place', () => {
  const N = JSON.parse(JSON.stringify(P.mkpToBudgetBase(plan()))), A = P.mkpCalc(N);
  const M2 = JSON.parse(JSON.stringify(N)); M2.lsaP = N.lsaP + 5; M2.mix[0].p = N.mix[0].p + 2; const B = P.mkpCalc(M2);
  B.rows.forEach((r, n) => { if (n > 0) r.m.forEach((v, k) => near(v, A.rows[n].m[k])); });
  near(sum(B.rows[0].m) - sum(A.rows[0].m), A.budget * 0.02, 0.5); near(B.lsaYear - A.lsaYear, A.budget * 0.05, 0.5);
  near(A.leftYear - B.leftYear, A.budget * 0.07, 1);
});
test('a typed month changes only that month, and stays put when the percent or the goal moves', () => {
  const N = JSON.parse(JSON.stringify(P.mkpToBudgetBase(plan()))), A = P.mkpCalc(N);
  const M2 = JSON.parse(JSON.stringify(N)); M2.mix[0].d = Array(12).fill(null); M2.mix[0].d[6] = 50000; const B = P.mkpCalc(M2);
  B.rows[0].m.forEach((v, k) => k === 6 ? assert.equal(v, 50000) : near(v, A.rows[0].m[k]));
  const M3 = JSON.parse(JSON.stringify(M2)); M3.target = N.target * 1.2; M3.mix[0].p = N.mix[0].p + 3; const D = P.mkpCalc(M3);
  assert.equal(D.rows[0].m[6], 50000); assert.ok(D.rows[0].m[5] > B.rows[0].m[5]);
});

// Fixed dollars by month (per Isaac, Dec 14 2026): the plan holds dollars, not a percent share.
const PD = new Function(src.slice(i, j) + ';return { mkpCalc, mkpToDollars, MKP_DEFAULT_2027 };')();
test('restating in fixed dollars keeps every line\'s dollars in every month', () => {
  const old = plan(), N = PD.mkpToDollars(old);
  assert.equal(N.fix, 'dollars'); assert.equal(old.fix, undefined);
  same(PD.mkpCalc(old), PD.mkpCalc(N));
  assert.ok(N.mix.every(r => Array.isArray(r.d) && r.d.length === 12) && N.lsaD.length === 12);
  assert.equal(PD.mkpToDollars(N), N);
});
test('in fixed dollars a line does not move with the goal or the curve; only what is left to place does', () => {
  const N = JSON.parse(JSON.stringify(PD.mkpToDollars(plan()))), A = PD.mkpCalc(N);
  const M2 = JSON.parse(JSON.stringify(N)); M2.target = N.target * 1.3; M2.curve = N.curve.slice().reverse(); const B = PD.mkpCalc(M2);
  A.rows.forEach((r, k) => r.m.forEach((v, m) => near(v, B.rows[k].m[m]))); A.lsa.forEach((v, m) => near(v, B.lsa[m]));
  near(B.leftYear - A.leftYear, B.budget - A.budget, 0.5);
});
test('in fixed dollars a flat amount sets every month, and a line with no dollars is $0', () => {
  const N = JSON.parse(JSON.stringify(PD.mkpToDollars(plan()))); N.mix[0].d = Array(12).fill(20000); N.mix.push({ n: 'Yelp', ch: 'Yelp', p: 0 }); delete N.mix[1].d;
  const C = PD.mkpCalc(N); assert.deepEqual(C.rows[0].m, Array(12).fill(20000)); assert.equal(sum(C.rows[1].m), 0); assert.equal(sum(C.rows[C.rows.length - 1].m), 0);
});
test('a curve a hair off 100% still adds up to the goal; one that is really off is left as typed', () => {
  const p = plan({ target: 6000000 }); p.curve = p.curve.slice(); p.curve[11] -= 0.047;
  near(sum(PD.mkpCalc(p).goal), 6000000, 0.01);
  const q = plan({ target: 6000000 }); q.curve = q.curve.slice(); q.curve[11] -= 1;
  near(sum(PD.mkpCalc(q).goal), 6000000 * 0.99, 1);
});

// Round to $500 (per Isaac, Dec 14 2026): Local Services from the sheet first, channels to the nearest $500, no month over its pool.
const PR = new Function(src.slice(i, j) + ';return { mkpCalc, mkpToDollars, mkpRoundPlan, MKP_LSA_SHEET_2027, MKP_DEFAULT_2027 };')();
test('rounding: every channel month is a multiple of $500, Local Services is the sheet\'s, and no month goes over', () => {
  const p = plan({ target: 6000000, ratio: 0.45 }), R = PR.mkpRoundPlan(p, 500, PR.MKP_LSA_SHEET_2027), C = PR.mkpCalc(PR.mkpToDollars(p));
  assert.deepEqual(R.lsaD, PR.MKP_LSA_SHEET_2027);
  assert.ok(R.d.every(m => m.every(v => v % 500 === 0 && v >= 0)));
  for (let k = 0; k < 12; k++) assert.ok(sum(R.d.map(m => m[k])) + R.lsaD[k] <= C.mediaM[k] + 0.5, 'month ' + k);
  // a month with room keeps plain nearest-$500 rounding
  R.d.forEach((m, n) => assert.ok(Math.abs(m[6] - C.rows[n].m[6]) <= 250.01));
});
test('rounding: a month that would go over is stepped back under, and with no sheet Local Services is left alone', () => {
  const p = plan(), F = PR.mkpToDollars(p), C0 = PR.mkpCalc(F), R = PR.mkpRoundPlan(p, 500, null);
  R.lsaD.forEach((v, k) => near(v, C0.lsa[k]));
  for (let k = 0; k < 12; k++) assert.ok(sum(R.d.map(m => m[k])) + R.lsaD[k] <= C0.mediaM[k] + 0.5, 'month ' + k);
});

// ROAS follows the spend percent; Fit to budget (per Isaac, Dec 14 2026).
const PF = new Function(src.slice(i, j) + ';return { mkpCalc, mkpToDollars, mkpFitPlan, mkpRoasOf, MKP_DEFAULT_2027 };')();
test('the plan\'s ROAS is 1 over its spend percent, whatever ROAS was saved', () => {
  near(PF.mkpRoasOf({ ratio: 0.45, roas: 2.5 }), 1 / 0.45, 1e-9); near(PF.mkpRoasOf({ ratio: 0.4 }), 2.5, 1e-9);
  assert.equal(PF.mkpRoasOf({ roas: 3 }), 3); assert.equal(PF.mkpRoasOf({}), 2.5);
});
test('fit to budget: after the goal moves, every month is placed to within the rounding, never over, shares kept', () => {
  const F = JSON.parse(JSON.stringify(PF.mkpToDollars(plan()))); F.target = F.target * 1.5;   // dollars stay put, budget grows
  const before = PF.mkpCalc(F), R = PF.mkpFitPlan(F, 500);
  assert.ok(before.leftYear > 100000);
  R.lsaD.forEach((v, k) => near(v, before.lsa[k]));                               // Local Services untouched
  for (let k = 0; k < 12; k++) { const cap = before.mediaM[k] - before.lsa[k], tot = sum(R.d.map(m => m[k])); assert.ok(tot <= cap + 0.5 && cap - tot < 500 * R.d.length, 'month ' + k); }
  const a = before.rows[0].m[6] / sum(before.rows.map(r => r.m[6])), b = R.d[0][6] / sum(R.d.map(m => m[6])); near(a, b, 0.01);
});
test('Google Local Services taken off the plan carries no dollars, and its dollars come back when it is put back', () => {
  const N = JSON.parse(JSON.stringify(PF.mkpToDollars(plan()))), A = PF.mkpCalc(N);
  const Off = Object.assign(JSON.parse(JSON.stringify(N)), { lsaOff: true }), B = PF.mkpCalc(Off);
  assert.equal(B.lsaYear, 0); near(B.leftYear - A.leftYear, A.lsaYear, 0.5);
  delete Off.lsaOff; near(PF.mkpCalc(JSON.parse(JSON.stringify(Off))).lsaYear, A.lsaYear, 0.5);
});

// Even numbers with no button (per Isaac, Dec 14 2026).
const PE = new Function(src.slice(i, j) + ';return { mkpCalc, mkpToDollars, mkpEven, mkpSnap, MKP_LSA_SHEET_2027, MKP_DEFAULT_2027 };')();
test('even numbers: channels to the nearest $500, Google Local Services up to the next $500, once', () => {
  const F = JSON.parse(JSON.stringify(PE.mkpToDollars(plan()))); F.lsaD = PE.MKP_LSA_SHEET_2027.slice(); F.mix[0].d[0] = 18249; F.mix[0].d[1] = 18250;
  const E = PE.mkpEven(F);
  assert.equal(E.even, true); assert.equal(F.even, undefined);
  assert.deepEqual(E.lsaD.slice(0, 4), [13000, 12500, 23000, 46500]);          // 12,708 / 12,263 / 22,565 / 46,428, each rounded up
  assert.equal(E.mix[0].d[0], 18000); assert.equal(E.mix[0].d[1], 18500);
  assert.ok(E.mix.every(r => r.d.every(v => v % 500 === 0)));
  assert.equal(PE.mkpEven(E), E);                                             // already even: handed straight back, so a typed LSA month is not rounded up again
  assert.equal(PE.mkpSnap(12749), 12500); assert.equal(PE.mkpSnap(''), null);
});

// Cost per lead month by month (per Isaac, Dec 22 2026): a month typed > that month's actual (2026) > the year typed > the average.
test('mkpCalc: cost per lead reads month by month', () => {
  const base = JSON.parse(JSON.stringify(P.mkpToBudgetBase(plan())));
  const j = base.mix.findIndex(r => r.ch && !(Number(r.cpl) > 0) && r.per !== 'job'); assert.ok(j >= 0);
  const ch = base.mix[j].ch, LM = { [ch]: Array.from({ length: 12 }, (_, i) => i === 2 ? 40 : null) }, L = { [ch]: 80 };
  let C = P.mkpCalc(base, null, L, null, LM), r = C.rows[j];
  assert.equal(r.cplM[2], 40); assert.equal(r.cplSrc[2], 'hist'); assert.equal(r.cplM[3], 80); assert.equal(r.cplSrc[3], 'avg');
  assert.ok(Math.abs(r.leadsM[2] - r.m[2] / 40) < 1e-9);
  const T = JSON.parse(JSON.stringify(base)); T.mix[j].cplm = Array(12).fill(null); T.mix[j].cplm[3] = 25; T.mix[j].cpl = 60;
  C = P.mkpCalc(T, null, L, null, LM); r = C.rows[j];
  assert.deepEqual([r.cplM[2], r.cplSrc[2], r.cplM[3], r.cplSrc[3], r.cplM[4], r.cplSrc[4]], [40, 'hist', 25, 'month', 60, 'year']);   // history beats the year box; the year fills months with no history
  // A history month far from the year (under half / over twice) is ignored: the year fills it (Dec 23 2026).
  { const LM2 = { [ch]: Array.from({ length: 12 }, (_, i) => i === 5 ? 1 : i === 6 ? 500 : i === 7 ? 31 : null) };
    const C2 = P.mkpCalc(T, null, L, null, LM2), r2 = C2.rows[j];
    assert.deepEqual([r2.cplM[5], r2.cplSrc[5], r2.cplM[6], r2.cplSrc[6], r2.cplM[7], r2.cplSrc[7]], [60, 'year', 60, 'year', 31, 'hist']); }
  const lead = C.rows.reduce((t, x) => t + (x.per === 'lead' ? x.leadsM[3] : 0), 0) + C.lsaLeadsM[3];
  assert.ok(Math.abs(C.buys[3] - lead) < 1e-6);
});
