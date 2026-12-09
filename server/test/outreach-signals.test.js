// Proactive Outreach signals (Dec 8 2026): the shape the app reads and the two thresholds.
// Run: npm test --workspace server
import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeOutreachSignals, APPTS_MIN, FAIL_MONTHS_MIN } from '../services/crm/functions/outreachSignals.js';

const rows = [
  { customer_id: '101', resched: 1, noshow: 0, fail_months: 0 },
  { customer_id: 102, resched: 0, noshow: 2, fail_months: 1 },     // one failed month is not "more than 1"
  { customer_id: '103', resched: 0, noshow: 0, fail_months: 2 },
  { customer_id: '104', resched: '3', noshow: '1', fail_months: '5' },
  { customer_id: '', resched: 9, noshow: 9, fail_months: 9 },
  { customer_id: null, resched: 9, noshow: 9, fail_months: 9 },
];

test('one rescheduled or missed visit puts a customer on the visits list', () => {
  const v = shapeOutreachSignals(rows, '2026-12-08T00:00:00.000Z', '2025-12-08');
  assert.equal(APPTS_MIN, 1);
  assert.deepEqual(v.appts, ['101', '102', '104']);
});
test('failed payments need two separate months', () => {
  const v = shapeOutreachSignals(rows, 'x', 'y');
  assert.equal(FAIL_MONTHS_MIN, 2);
  assert.deepEqual(v.fail_pay, ['103', '104']);
});
test('shape: ids as strings, no blanks, the window and the rules travel with it', () => {
  const v = shapeOutreachSignals(rows, '2026-12-08T00:00:00.000Z', '2025-12-08');
  assert.equal(v.source, 'revhawk'); assert.equal(v.pulled_at, '2026-12-08T00:00:00.000Z'); assert.equal(v.window_start, '2025-12-08');
  assert.deepEqual(v.rules, { appts_min: 1, fail_months_min: 2, reservice_early_days: 20, reservice_first_days: 60 });
  assert.ok(v.appts.concat(v.fail_pay).every(x => typeof x === 'string' && x));
  assert.deepEqual(shapeOutreachSignals(null, 'x', 'y').appts, []);
});
test('inferred reservices: anyone with one is listed, and the first-2-months ones separately', () => {
  const v = shapeOutreachSignals(rows, 'x', 'y', [{ customer_id: '201', visits: 2, early: 1 }, { customer_id: 202, visits: 1, early: 0 }, { customer_id: '203', visits: 0, early: 1 }, { customer_id: '', visits: 3, early: 1 }]);
  assert.deepEqual(v.reservice, ['201', '202']);
  assert.deepEqual(v.early_reservice, ['201']);
  assert.deepEqual(shapeOutreachSignals(rows, 'x', 'y').reservice, []);
});
