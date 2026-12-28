// Loyalty save rates (Dec 3 2026): the shape the app reads, the rate math, and the weak-match rule.
// Run: npm test --workspace server
import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeSaveRates, shapeSaveDays, shapeSaveRetention, MIN_MATCH, repKey } from '../services/pay/functions/saveRates.js';

const rows = [
  { ym: '2026-11', user_id: 'u1', rep: 'Liam  Buckley', saves: 263, cancels: 142, matched: 536, all_saves: 607 },
  { ym: '2026-11', user_id: 'u2', rep: 'Jackson Brooks', saves: 279, cancels: 190, matched: 432, all_saves: 623 },
  { ym: '2026-11', user_id: 'u3', rep: 'Someone Else', saves: 10, cancels: 4, matched: 2, all_saves: 10 },
  { ym: '2026-12', user_id: 'u1', rep: 'Liam Buckley', saves: 40, cancels: 22, matched: 536, all_saves: 607 },
];

test('save rate = saves / (saves + cancels), keyed by month and lower-case name', () => {
  const v = shapeSaveRates(rows, '2026-12-03T00:00:00.000Z');
  assert.equal(v.source, 'revhawk');
  const liam = v.months['2026-11'].reps['liam buckley'];
  assert.equal(liam.name, 'Liam Buckley');
  assert.equal(liam.saves, 263); assert.equal(liam.cancels, 142);
  assert.equal(liam.rate, Math.round(263 / 405 * 10000) / 10000);   // 64.9%
  assert.equal(v.months['2026-11'].reps['jackson brooks'].rate, Math.round(279 / 469 * 10000) / 10000);   // 59.5%
  assert.equal(v.months['2026-12'].reps['liam buckley'].saves, 40);
});
test('a weak name match is left out and listed, never guessed', () => {
  const v = shapeSaveRates(rows, 'x');
  assert.ok(0.2 < MIN_MATCH);
  assert.equal(v.months['2026-11'].reps['someone else'], undefined);
  assert.equal(v.skipped.length, 1); assert.equal(v.skipped[0].rep, 'Someone Else');
});
test('bad rows are ignored; no saves and no cancels gives no rate', () => {
  const v = shapeSaveRates([{ ym: 'nope', rep: 'A B', saves: 1, cancels: 1, matched: 1, all_saves: 1 }, { ym: '2026-12', rep: '', saves: 1 }, { ym: '2026-12', rep: 'A B', saves: 0, cancels: 0, matched: 1, all_saves: 1 }], 'x');
  assert.deepEqual(Object.keys(v.months), ['2026-12']);
  assert.equal(v.months['2026-12'].reps['a b'].rate, null);
  assert.equal(repKey('  Liam   Buckley '), 'liam buckley');
});
test('saves and cancels by day: keyed by day and name, weak matches lose their saves, old days are dropped', () => {
  const rows2 = [
    { d: '2026-12-07', rep: 'Jackson  Brooks', user_id: 'u2', saves_in: 27, saves_out: 1, arr_in: 22157.92, arr_out: 646.44, cancels_in: 10, cancels_out: 9, matched: 488, all_saves: 686 },
    { d: '2026-12-07', rep: 'Dan Farah', user_id: null, saves_in: 0, saves_out: 0, arr_in: 0, arr_out: 0, cancels_in: 15, cancels_out: 7, matched: null, all_saves: null },
    { d: '2026-12-07', rep: 'Someone Else', user_id: 'u9', saves_in: 3, saves_out: 0, arr_in: 900, arr_out: 0, cancels_in: 0, cancels_out: 0, matched: 1, all_saves: 10 },
    { d: 'bad', rep: 'X', saves_in: 1 },
  ];
  const v = shapeSaveDays(rows2, { '2026-09-01': { old: {} }, '2026-12-01': { 'liam buckley': { name: 'Liam Buckley', si: 1, so: 0, ai: 0, ao: 0, ci: 0, co: 0 } } }, '2026-10-08');
  assert.deepEqual(v.days['2026-12-07']['jackson brooks'], { name: 'Jackson Brooks', si: 27, so: 1, ai: 22157.92, ao: 646.44, ci: 10, co: 9 });
  assert.deepEqual(v.days['2026-12-07']['dan farah'], { name: 'Dan Farah', si: 0, so: 0, ai: 0, ao: 0, ci: 15, co: 7 });   // cancels only: kept
  assert.equal(v.days['2026-12-07']['someone else'], undefined); assert.equal(v.skipped.length, 1);                        // weak match, nothing else: left out
  assert.ok(v.days['2026-12-01']); assert.equal(v.days['2026-09-01'], undefined);                                         // kept / dropped by age
});


test('90-day retention: kept of saved per rep per save month, weak matches left out, older months kept', () => {
  const rr = [
    { ym: '2026-09', user_id: 'u1', rep: 'Liam  Buckley', saved: 236, kept: 182, matched: 1080, all_saves: 1709 },
    { ym: '2026-09', user_id: 'u3', rep: 'Someone Else', saved: 10, kept: 9, matched: 2, all_saves: 10 },
    { ym: '2026-08', user_id: 'u1', rep: 'Liam Buckley', saved: 259, kept: 182, matched: 1080, all_saves: 1709 },
  ];
  const v = shapeSaveRetention(rr, { '2026-07': { 'liam buckley': { name: 'Liam Buckley', saved: 5, kept: 4 } } });
  assert.deepEqual(v.retention['2026-09']['liam buckley'], { name: 'Liam Buckley', saved: 236, kept: 182 });
  assert.equal(v.retention['2026-09']['someone else'], undefined); assert.equal(v.skipped.length, 1);
  assert.equal(v.retention['2026-07']['liam buckley'].saved, 5);
});
