// Renewal gate (per Isaac, Dec 14 2026): an Office Staff sale that looks like a renewal under a non-Renewal source is
// held out of the pay run. Read out of the built bundle so drift fails the run.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
function extractFn(name) {
  const start = appJs.indexOf('function ' + name + '(');
  if (start === -1) throw new Error('cannot find function ' + name);
  let i = appJs.indexOf('{', start), depth = 0;
  for (; i < appJs.length; i++) { const ch = appJs[i]; if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth === 0) return appJs.slice(start, i + 1); } }
  throw new Error('unbalanced braces extracting ' + name);
}
const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const rowsFn = new Function('misSourced', [
  'function reportingSourceClass(s) { return /^renewal/i.test(String(s || "")) ? "renewal" : "other"; }',
  'function renewalMisSourcedRows() { return misSourced; }',
  extractFn('renewalPaidAsNewRows'), 'return renewalPaidAsNewRows;'].join('\n'));
const sub = (o) => Object.assign({ customer_id: 'c1', sold_by_type: 'Office Staff', subscription: 'Pest 4', subscription_source: 'Door to Door', subscription_date_canceled: null }, o);
const old = (o) => sub(Object.assign({ subscription_id: 'old', sold_date: day(400), subscription_date_canceled: day(10) }, o));

test('old plan cancelled beside a new non-Renewal Office Staff sale → flagged', () => {
  const out = rowsFn([])([old({}), sub({ subscription_id: 'new', sold_date: day(10) })]);
  assert.deepStrictEqual(out.map(r => r.subscription_id), ['new']);
  assert.match(out[0]._flagReason, /Customer #c1/);
});
test('already under a Renewal source → not flagged', () => {
  assert.strictEqual(rowsFn([])([old({}), sub({ subscription_id: 'new', sold_date: day(10), subscription_source: 'Renewal - Outbound' })]).length, 0);
});
test('a plan rewritten days after the sale is not a renewal (old plan under 60 days old)', () => {
  assert.strictEqual(rowsFn([])([old({ sold_date: day(25) }), sub({ subscription_id: 'new', sold_date: day(10) })]).length, 0);
});
test('old plan cancelled long before, or not at all → not flagged', () => {
  assert.strictEqual(rowsFn([])([old({ subscription_date_canceled: day(90) }), sub({ subscription_id: 'new', sold_date: day(10) })]).length, 0);
  assert.strictEqual(rowsFn([])([old({ subscription_date_canceled: null }), sub({ subscription_id: 'new', sold_date: day(10) })]).length, 0);
});
test('Sales Rep and Technician sales are left alone; so is a sale older than 120 days', () => {
  assert.strictEqual(rowsFn([])([old({}), sub({ subscription_id: 'new', sold_date: day(10), sold_by_type: 'Sales Rep' })]).length, 0);
  assert.strictEqual(rowsFn([])([old({ sold_date: day(600), subscription_date_canceled: day(200) }), sub({ subscription_id: 'new', sold_date: day(200) })]).length, 0);
});
test('the Renewals check\'s own rows are included once, Office Staff and recent only', () => {
  const m = [sub({ subscription_id: 'm1', customer_id: 'c9', sold_date: day(5), _flagReason: 'closed as Renewal' }), sub({ subscription_id: 'm2', customer_id: 'c8', sold_date: day(5), sold_by_type: 'Technician', _flagReason: 'x' })];
  const out = rowsFn(m)([old({}), sub({ subscription_id: 'new', sold_date: day(10) })]);
  assert.deepStrictEqual(out.map(r => r.subscription_id).sort(), ['m1', 'new']);
});
test('a new Sentricon plan is never held, even beside a cancelled old plan', () => {
  assert.strictEqual(rowsFn([])([old({ subscription: 'Sentricon Florida - Retreat' }), sub({ subscription_id: 'new', sold_date: day(10), subscription: 'Sentricon Florida - Retreat', subscription_source: 'Organic' })]).length, 0);
  assert.strictEqual(rowsFn([sub({ subscription_id: 'm3', customer_id: 'c7', sold_date: day(5), subscription: 'Sentricon - Retreat', _flagReason: 'x' })])([]).length, 0);
});
