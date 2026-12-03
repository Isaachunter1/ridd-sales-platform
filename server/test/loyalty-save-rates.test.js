// Loyalty save rates (Dec 3 2026): the shape the app reads, the rate math, and the weak-match rule.
// Run: npm test --workspace server
import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeSaveRates, MIN_MATCH, repKey } from '../services/pay/functions/saveRates.js';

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
