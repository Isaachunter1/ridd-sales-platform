// Office Staff pay rules decided Dec 14 2026 (per Isaac), read out of the built bundle so drift fails the run:
//   - ticket items that came with a renewal, or were on the customer's earlier plan, are plan revenue, not add-ons;
//   - paid in full pays as its term (Dec 30 2026); the old PIF extra (PIF renewal amount, no backend) only with pif_pays_extra.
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
const S = { contract_commissions: [{ name: '12 Months', rate: 7 }, { name: 'One Time Service', rate: 5 }], renewal_flat: { m12: 20, m18: 25, m24: 30, pif: 35 }, multi_year_rate_18: 2, multi_year_rate_24: 3, renewal_backend_rate: 2 };
const api = new Function('S', [
  'function isRenewalSource(s) { return !!(s && s.renewal); }',
  'function effectivePaySettings() { return S; }',
  'const state = { appSettings: S.__app || {}, allSales: [], profile: null, allProfiles: [{ id: "std", upfront_commission_rate: 0.07 }, { id: "lead", upfront_commission_rate: 0.085 }, { id: "blank" }] };',
  'function addonPayRules() { return { office_rate: 10 }; }',
  extractFn('pifPaysExtra'), extractFn('isPifPay'), extractFn('isOneTimeSale'), extractFn('getAddonCommission'), extractFn('getCommissionRate'),
  extractFn('addonLineIsPlan'), extractFn('saleAddonSplit'), extractFn('renewalFlatFor'), extractFn('getBackendAmount'), extractFn('subscriptionRevenueOf'),
  'return { addonLineIsPlan, saleAddonSplit, renewalFlatFor, getBackendAmount, subscriptionRevenueOf, isOneTimeSale, getAddonCommission, getCommissionRate };',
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
test('new sale: an add-on sold with the account is plan revenue, one added later is an add-on', () => {
  const s = { renewal: false, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({ added_at: '2026-12-03' }) };
  assert.deepStrictEqual(api.saleAddonSplit(s), { base: 840, addon: 0 });
  const later = { renewal: false, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({ added_at: '2026-12-04' }) };
  assert.deepStrictEqual(api.saleAddonSplit(later), { base: 600, addon: 240 });
});
test('any source: an item the earlier plan already had is never an add-on', () => {
  const s = { renewal: false, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({ added_at: '2026-12-03', prior_plan: true }) };
  assert.deepStrictEqual(api.saleAddonSplit(s), { base: 840, addon: 0 });
});
test('a line with no date keeps the old behaviour', () => {
  const s = { renewal: true, sold_date: '2026-12-03', revenue_amount: 840, commission_split: lines({}) };
  assert.deepStrictEqual(api.saleAddonSplit(s), { base: 600, addon: 240 });
});
test('paid-in-full renewal pays its term amount (Dec 30 2026), like any renewal', () => {
  assert.strictEqual(api.renewalFlatFor({ paid_in_full: true, contract_months: 18 }, S), 25);
  assert.strictEqual(api.renewalFlatFor({ paid_in_full: false, contract_months: 18 }, S), 25);
  assert.strictEqual(api.renewalFlatFor({ paid_in_full: false, contract_months: 36 }, S), 30);   // longer than 24 months pays as 24
  assert.strictEqual(api.renewalFlatFor({ paid_in_full: false, contract_months: 6 }, S), 0);
  assert.strictEqual(api.getBackendAmount({ contract_months: 36, revenue_amount: 1000 }), 30);
  assert.strictEqual(api.subscriptionRevenueOf([{ contract_months: 36, revenue_amount: 900 }]), 900);
});
test('paid in full pays as its term (Dec 30 2026): normal upfront, its backend and close-rate revenue', () => {
  assert.strictEqual(api.getBackendAmount({ paid_in_full: true, contract_months: 24, revenue_amount: 1000 }), 30);
  assert.strictEqual(api.getBackendAmount({ paid_in_full: true, renewal: true, contract_months: 12, revenue_amount: 1000 }), 20);
  assert.strictEqual(api.getBackendAmount({ paid_in_full: false, contract_months: 24, revenue_amount: 1000 }), 30);
  assert.strictEqual(api.subscriptionRevenueOf([{ paid_in_full: true, contract_months: 12, revenue_amount: 500 }, { contract_months: 12, revenue_amount: 700 }]), 1200);
  assert.strictEqual(api.getCommissionRate('std', { paid_in_full: true, contract_months: 12 }), 0.07);
});
test('one-time services: found by term or by name, no backend, no close-rate revenue', () => {
  assert.strictEqual(api.isOneTimeSale({ contract_months: 0 }), true);
  assert.strictEqual(api.isOneTimeSale({ contract_months: 12, crm_subscription: 'One Time Interior Flea' }), true);
  assert.strictEqual(api.isOneTimeSale({ contract_months: 12, crm_subscription: 'Pest 4' }), false);
  assert.strictEqual(api.isOneTimeSale({ sale_kind: 'upsell', contract_months: 0 }), false);
  assert.strictEqual(api.getBackendAmount({ renewal: true, contract_months: 12, crm_subscription: 'One Time Service', revenue_amount: 400 }), 0);
  assert.strictEqual(api.subscriptionRevenueOf([{ contract_months: 12, crm_subscription: 'One Time Service', revenue_amount: 400 }]), 0);
});
test('add-on pay rides the rep\'s own upfront rate: 10% at 7%, 11.5% at 8.5%', () => {
  const up = { sale_kind: 'upsell', add_on_id: 5, revenue_amount: 220, payroll_processed_at: 'x' };
  assert.strictEqual(Math.round(api.getAddonCommission('std', up) * 100) / 100, 22);
  assert.strictEqual(Math.round(api.getAddonCommission('lead', up) * 100) / 100, 25.3);
  assert.strictEqual(Math.round(api.getAddonCommission('blank', up) * 100) / 100, 22);
  assert.strictEqual(Math.round(api.getAddonCommission('nobody', up) * 100) / 100, 22);
});
test('one-time services pay half the rep\'s upfront rate', () => {
  const ots = { contract_months: 12, crm_subscription: 'One Time Interior Flea' };
  assert.strictEqual(api.getCommissionRate('std', ots), 0.035);
  assert.strictEqual(api.getCommissionRate('lead', ots), 0.0425);
  assert.strictEqual(api.getCommissionRate('std', Object.assign({ audit_status: 'below_minimums' }, ots)), 0.0175);
  assert.strictEqual(api.getCommissionRate('std', { contract_months: 12, crm_subscription: 'Pest 4' }), 0.07);
});

// Backend term (per Isaac, Dec 17 2026): the backend % follows the term the account locks on.
test('backend: 12 months pays 0%, 18 months 2%, 24 months 3% of the base plan', () => {
  assert.equal(api.getBackendAmount({ contract_months: 12, revenue_amount: 1000 }), 0);
  assert.equal(api.getBackendAmount({ contract_months: 18, revenue_amount: 1000 }), 20);
  assert.equal(api.getBackendAmount({ contract_months: 24, revenue_amount: 1000 }), 30);
});
test('backend: a 24-month sale downgraded to 12 or 18 pays on the shorter term', () => {
  assert.equal(api.getBackendAmount({ contract_months: 24, backend_months: 12, revenue_amount: 1000 }), 0);
  assert.equal(api.getBackendAmount({ contract_months: 24, backend_months: 18, revenue_amount: 1000 }), 20);
  assert.equal(api.getBackendAmount({ contract_months: 24, backend_months: null, revenue_amount: 1000 }), 30);
});
