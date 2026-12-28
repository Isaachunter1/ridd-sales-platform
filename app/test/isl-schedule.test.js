// The Inside Sales League calendar in both formats. The app is one bundle with no module exports, so this reads the
// pure function straight out of the source file.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/competitions/nrla-and-comps.js'), 'utf8');
const a = src.indexOf('function islSchedule('), b = src.indexOf('function islQualifies(');
const sched = new Function(src.slice(a, b) + ';return islSchedule;')();
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const at = (s, h) => new Date(s + 'T' + (h || '12:00'));

test('2-week rounds are unchanged: 1st–15th and 16th–month-end from the season start', () => {
  const S = sched({ start: '2026-07-01' }, at('2026-12-11'));
  assert.strictEqual(S.rolling, false); assert.strictEqual(S.curIdx, 10);
  const B = S.bounds(10); assert.deepStrictEqual([iso(B.rS), iso(B.rE), iso(B.pS), iso(B.pE)], ['2026-12-01', '2026-12-15', '2026-12-01', '2026-12-15']);
  assert.deepStrictEqual([iso(S.bounds(9).rS), iso(S.bounds(9).rE)], ['2026-11-16', '2026-11-30']);
  assert.strictEqual(S.key(10), 10); assert.strictEqual(S.aoKey(10), 10);
});
test('swaps land on Wednesday and Saturday; the live board counts the 14 days ending today', () => {
  const cfg = { start: '2026-07-01', mode: 'rolling', rollStart: '2026-12-11' };   // a Friday
  let S = sched(cfg, at('2026-12-11')); assert.strictEqual(S.curIdx, 0);
  let B = S.bounds(0); assert.deepStrictEqual([iso(B.pS), iso(B.pE), iso(B.rS), iso(B.rE)], ['2026-12-11', '2026-12-12', '2026-11-28', '2026-12-11']);
  S = sched(cfg, at('2026-12-12', '23:30')); assert.strictEqual(S.curIdx, 0); assert.strictEqual(iso(S.bounds(0).rE), '2026-12-12');   // Saturday night: still the same stretch
  S = sched(cfg, at('2026-12-13', '00:05')); assert.strictEqual(S.curIdx, 1);                                                         // Sunday: the Saturday swap is due
  B = S.bounds(0); assert.deepStrictEqual([iso(B.rS), iso(B.rE)], ['2026-11-29', '2026-12-12']);                                       // the swap counted the 14 days to Saturday
  B = S.bounds(1); assert.deepStrictEqual([iso(B.pS), iso(B.pE), iso(B.rE)], ['2026-12-13', '2026-12-16', '2026-12-13']);
  S = sched(cfg, at('2026-12-17')); assert.strictEqual(S.curIdx, 2); assert.deepStrictEqual([iso(S.bounds(2).pS), iso(S.bounds(2).pE)], ['2026-12-17', '2026-12-19']);   // Thursday–Saturday
  assert.strictEqual(S.key(1), '2026-12-16'); assert.strictEqual(S.aoKey(2), 'r2026-12-17');
});
test('every swap day is a Wednesday or a Saturday, stretches join with no gap, and every window is 14 days', () => {
  const cfg = { start: '2026-01-01', mode: 'rolling', rollStart: '2026-01-01' };
  const S = sched(cfg, at('2027-12-31'));
  for (let i = 0; i <= S.curIdx; i++) { const B = S.bounds(i); assert.ok([3, 6].includes(B.pE.getDay()));
    assert.strictEqual(Math.round((B.rE - B.rS) / 864e5), 13);
    if (i > 0) assert.strictEqual(Math.round((B.pS - S.bounds(i - 1).pE) / 864e5), 1); }
  assert.ok(S.curIdx > 200);
});
test('rolling without a start date falls back to the 2-week rounds', () => { assert.strictEqual(sched({ start: '2026-07-01', mode: 'rolling' }, at('2026-12-11')).rolling, false); });
