// Office Staff pay rules decided Dec 14 2026 (per Isaac), read out of the built bundle so drift fails the run:
//   - ticket items that came with a renewal, or were on the customer's earlier plan, are plan revenue, not add-ons;
//   - paid in full is full commission upfront: the PIF renewal amount whatever the term, and no backend.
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
const S = { renewal_flat: { m12: 20, m18: 25, m24: 30, pif: 35 }, multi_year_rate_18: 2, multi_year_rate_24: 3, renewal_backend_rate: 2 };
const api = new Function('S', [
  'function isRenewalSource(s) { return !!(s && s.renewal); }',
  'function effectivePaySettings() { return S; }',
  extractFn('addonLineIsPlan'), extractFn('saleAddonSplit'), extractFn('renewalFlatFor'), extractFn('getBackendAmount'), extractFn('subscriptionRevenueOf'),
  'return { addonLineIsPlan, saleAddonSplit, renewalFlatFor, getBackendAmount, subscriptionRevenueOf };',
].join('\n'))(S);
const lines = (extra) => [{ kind: 'base', value: 600 }, Object.assign({ kind: 'addon', name: 'Rodent', value: 240 }, extra)];

test('renewal: an item on the plan the day it was written is plan revenue', () => {
  const s = { renewal: true, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({ added_at: '2026-12-03' }) };
  assert.deepStrictEqual(api.saleAddonSplit(s), { base: 840, addon: 0 });
});
test('renewal: an item added on a later day is an add-on', () => {
  const s = { renewal: true, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({ added_at: '2026-12-09' }) };
  assert.deepStrictEqual(api.saleAddonSplit(s), { base: 600, addon: 240 });
});
test('renewal: an item added later that the old plan already had is plan revenue', () => {
  const s = { renewal: true, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({ added_at: '2026-12-09', prior_plan: true }) };
  assert.deepStrictEqual(api.saleAddonSplit(s), { base: 840, addon: 0 });
});
test('new sale: an add-on sold with the account still pays as an add-on', () => {
  const s = { renewal: false, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({ added_at: '2026-12-03' }) };
  assert.deepStrictEqual(api.saleAddonSplit(s), { base: 600, addon: 240 });
});
test('any source: an item the earlier plan already had is never an add-on', () => {
  const s = { renewal: false, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({ added_at: '2026-12-03', prior_plan: true }) };
  assert.deepStrictEqual(api.saleAddonSplit(s), { base: 840, addon: 0 });
});
test('a line with no date keeps the old behaviour', () => {
  const s = { renewal: true, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({}) };
  assert.deepStrictEqual(api.saleAddonSplit(s), { base: 600, addon: 240 });
});
test('paid-in-full renewal pays the PIF amount whatever the term', () => {
  assert.strictEqual(api.renewalFlatFor({ paid_in_full: true, contract_months: 18 }, S), 35);
  assert.strictEqual(api.renewalFlatFor({ paid_in_full: false, contract_months: 18 }, S), 25);
  assert.strictEqual(api.renewalFlatFor({ paid_in_full: false, contract_months: 36 }, S), 0);
});
test('paid in full has no backend and no close-rate revenue', () => {
  assert.strictEqual(api.getBackendAmount({ paid_in_full: true, contract_months: 24, revenue_amount: 1000 }), 0);
  assert.strictEqual(api.getBackendAmount({ paid_in_full: true, renewal: true, contract_months: 12, revenue_amount: 1000 }), 0);
  assert.strictEqual(api.getBackendAmount({ paid_in_full: false, contract_months: 24, revenue_amount: 1000 }), 30);
  assert.strictEqual(api.subscriptionRevenueOf([{ paid_in_full: true, contract_months: 12, revenue_amount: 500 }, { contract_months: 12, revenue_amount: 700 }]), 700);
});
