// Changed-after-sale hold (per Isaac, Dec 15 2026): "they should be held out of pay runs until they are audited".
'use strict';
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'reporting', 'review-marks.js'), 'utf8');
const q = fs.readFileSync(path.join(__dirname, '..', 'src', 'sales', 'sales-queue.js'), 'utf8');
const grab = (re) => { const m = re.exec(src); if (!m) throw new Error('not found ' + re); return m[0]; };
const ctx = {}; vm.createContext(ctx);
vm.runInContext(grab(/function saleChangeFlags\(changes, sales, fee\) \{[\s\S]*?\n\}\n/) + grab(/function saleChgHeldOf\(flags, audited\) \{[\s\S]*?\n\}\n/) + '; this.flags = saleChangeFlags; this.held = saleChgHeldOf;', ctx);
const chg = (o) => Object.assign({ sid: '500', cust: '9', soldBy: '7', by: '7', key: 'recurringCharge', old: '100', new: '140', at: '2026-12-10 10:00:00', signedBefore: '2026-12-09 09:00:00', signedAfter: null }, o);
const sale = (o) => Object.assign({ id: 'a1', crm_subscription_id: 500, queue_type: 'office', sale_kind: 'new' }, o);

test('an altered unpaid sale is held until its id carries a name', () => {
  const f = ctx.flags([chg({})], [sale({})], 4.87);
  assert.deepStrictEqual([...ctx.held(f, () => false).keys()], ['a1']);
  assert.strictEqual(ctx.held(f, (id) => id === '500|2026-12-10 10:00:00').size, 0);
});
test('a later alteration holds an audited sale again', () => {
  const f = ctx.flags([chg({}), chg({ at: '2026-12-12 08:00:00', old: '140', new: '150' })], [sale({})], 4.87);
  const h = ctx.held(f, (id) => id === '500|2026-12-10 10:00:00');
  assert.strictEqual(h.get('a1').rvId, '500|2026-12-12 08:00:00');
});
test('an add-on row on the same plan is not held', () => {
  const f = ctx.flags([chg({})], [sale({}), sale({ id: 'u1', sale_kind: 'upsell' })], 4.87);
  assert.deepStrictEqual([...ctx.held(f, () => false).keys()], ['a1']);
});
test('the pay run leaves held sales out, locks until the check has run, and shows both hold notes', () => {
  assert.match(q, /const sales = \(renHeld\.length \|\| chgHeld\.length\) \? sales0\.filter\(s => !renHeld\.includes\(s\) && !chgHeld\.includes\(s\)\) : sales0;/);
  assert.match(q, /const allOk = \(\) => _ren\.ready && _chg\.ready && /);
  assert.match(q, /\n\s+renNote, chgNote,\n/);
  assert.match(src, /if \(!D\) return \{ ready: false, state: 'loading'/);
  assert.match(src, /if \(D\.error\) return \{ ready: false, state: 'error'/);
});
