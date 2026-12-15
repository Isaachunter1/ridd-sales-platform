// Sales changed by a rep after the sale with no new signed agreement (per Isaac, Dec 15 2026).
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../src/reporting/review-marks.js'), 'utf8');
const m = /function saleChangeFlags\(changes, sales, repEmpIds, signedBySub\) \{[\s\S]*?\n\}\n/.exec(src);
const ctx = {}; vm.createContext(ctx); vm.runInContext(m[0] + '; this.f = saleChangeFlags;', ctx);
const sale = (o) => Object.assign({ crm_subscription_id: 10, sale_kind: 'new', payroll_processed_at: null, queue_type: 'office' }, o);
const chg = (o) => Object.assign({ sid: '10', cust: '1', soldBy: '500', by: '500', at: '2026-12-10 09:00:00', key: 'recurringCharge', old: '73.87', new: '93.87' }, o);
const run = (c, s, reps, signed) => ctx.f(c, s, new Set(reps || []), new Map(signed || []));
test('the seller raising the charge with no agreement since is listed', () => {
  const r = run([chg()], [sale()], [], [['10', '2026-12-08']]);
  assert.equal(r.length, 1); assert.equal(r[0].lastDay, '2026-12-10');
});
test('an auditor or the system changing it is not listed; another office rep is', () => {
  assert.equal(run([chg({ by: '900' })], [sale()], []).length, 0);
  assert.equal(run([chg({ by: '0' })], [sale()], []).length, 0);
  assert.equal(run([chg({ by: '700' })], [sale()], ['700']).length, 1);
});
test('a signed agreement on or after the change clears it; a paid sale and an add-on row are never listed', () => {
  assert.equal(run([chg()], [sale()], [], [['10', '2026-12-10']]).length, 0);
  assert.equal(run([chg()], [sale({ payroll_processed_at: '2026-12-12' })], []).length, 0);
  assert.equal(run([chg()], [sale({ sale_kind: 'upsell' })], []).length, 0);
});
