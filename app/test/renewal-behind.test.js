// The source suggestion reads a renewal from the customer's earlier plan (per Isaac, Dec 15 2026).
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../src/integrations/marketing-dash.js'), 'utf8');
const m = /function mkdRenewalBehind\(r\) \{[\s\S]*?\n\}\n/.exec(src);
const mk = (rows) => { const ctx = { state: { reportingSubscriptions: rows }, reportingCancelReasonOf: (o) => o.reason || '' }; vm.createContext(ctx); vm.runInContext(m[0] + '; this.f = mkdRenewalBehind;', ctx); return ctx.f; };
const old = { customer_id: 1, subscription_id: 10, subscription: 'Package 6', reason: 'Renewal - Outbound', subscription_date_canceled: '2026-12-14' };
test('an earlier plan closed as a renewal beside the sale is found', () => {
  const n = { customer_id: 1, subscription_id: 11, sold_date: '2026-12-14', subscription_source: 'Door to Door' };
  const r = mk([old, n])(n); assert.equal(r.reason, 'Renewal - Outbound'); assert.equal(r.date, '2026-12-14');
});
test('not when the sale is already a renewal, the reason is not a renewal, or the dates are far apart', () => {
  assert.equal(mk([old, { customer_id: 1, subscription_id: 11, sold_date: '2026-12-14', subscription_source: 'Renewal - Outbound' }])({ customer_id: 1, subscription_id: 11, sold_date: '2026-12-14', subscription_source: 'Renewal - Outbound' }), null);
  const n = { customer_id: 1, subscription_id: 11, sold_date: '2026-12-14', subscription_source: '' };
  assert.equal(mk([{ ...old, reason: 'Moved' }, n])(n), null);
  assert.equal(mk([{ ...old, subscription_date_canceled: '2026-03-01' }, n])(n), null);
  assert.equal(mk([n])(n), null);
});
