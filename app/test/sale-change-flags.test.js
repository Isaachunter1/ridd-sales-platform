// Sales altered after the agreement was signed and before they are paid (per Isaac, Dec 15 2026).
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../src/reporting/review-marks.js'), 'utf8');
const m = /function saleChangeFlags\(changes, sales, fee\) \{[\s\S]*?\n\}\n/.exec(src);
const ctx = {}; vm.createContext(ctx); vm.runInContext(m[0] + '; this.f = saleChangeFlags;', ctx);
const sale = (o) => Object.assign({ crm_subscription_id: 10, sale_kind: 'new', payroll_processed_at: null, queue_type: 'office' }, o);
const chg = (o) => Object.assign({ sid: '10', cust: '1', soldBy: '500', by: '900', at: '2026-12-10 09:00:00', key: 'recurringCharge', old: '73.87', new: '93.87', signedBefore: '2026-12-08 10:00:00', signedAfter: null }, o);
test('an alteration after the signature is listed whoever made it, a Sold By move included', () => {
  assert.equal(ctx.f([chg()], [sale()], 4.87).length, 1);
  assert.equal(ctx.f([chg({ by: '500' })], [sale()], 4.87).length, 1);
  assert.equal(ctx.f([chg({ key: 'soldBy', old: '500', new: '700' })], [sale()], 4.87).length, 1);
  assert.equal(ctx.f([chg({ key: 'agreementLength', old: '12', new: '18' })], [sale()], 4.87).length, 1);
});
test('adding exactly the service fee is not an alteration; any other amount is', () => {
  assert.equal(ctx.f([chg({ old: '89.00', new: '93.87' })], [sale()], 4.87).length, 0);
  assert.equal(ctx.f([chg({ old: '89.00', new: '94.87' })], [sale()], 4.87).length, 1);
  assert.equal(ctx.f([chg({ old: '93.87', new: '89.00' })], [sale()], 4.87).length, 1);
});
test('signed again after the change clears it; a paid sale and an add-on row are never listed', () => {
  assert.equal(ctx.f([chg({ signedAfter: '2026-12-10 10:00:00' })], [sale()], 4.87).length, 0);
  assert.equal(ctx.f([chg()], [sale({ payroll_processed_at: '2026-12-12' })], 4.87).length, 0);
  assert.equal(ctx.f([chg()], [sale({ sale_kind: 'upsell' })], 4.87).length, 0);
});
