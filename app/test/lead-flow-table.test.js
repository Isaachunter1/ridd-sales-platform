// Lead flow table (per Isaac, Dec 15 2026): Pest AI leads only, one row per Source | Office, no office -> Unknown.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'integrations', 'marketing-demand.js'), 'utf8');
const m = /function mktgLeadFlowPaRows\([\s\S]*?\n\}\n/.exec(src);
const ctx = {}; vm.createContext(ctx); vm.runInContext(m[0] + '; this.f = mktgLeadFlowPaRows;', ctx);
const L = (d, prov, market) => ({ d, prov, market });
const leads = [L('2026-12-01', 'Facebook', 'Atlanta'), L('2026-12-02', 'Facebook', 'Atlanta'), L('2026-12-03', 'Facebook', ''), L('2026-12-04', 'Angi', 'Tampa'),
  L('2026-12-20', 'Angi', 'Tampa'), L('2026-11-30', 'Facebook', 'Atlanta'), L('2025-12-02', 'Facebook', 'Atlanta'), L('2026-12-05', 'Facebook', 'No branch')];
test('one row per Source | Office, Unknown last in its source, biggest source first', () => {
  const r = ctx.f(leads, 2026, 11, 11, 0);
  assert.strictEqual(r.rows.map(x => x.key + '=' + x.leads).join(' ; '), 'Facebook | Atlanta=2 ; Facebook | Unknown=2 ; Angi | Tampa=2');
  assert.strictEqual(r.total, 6);
});
test('the cap cuts off the last month after that day; other years and months stay out', () => {
  const r = ctx.f(leads, 2026, 11, 11, 10);
  assert.strictEqual(r.total, 5); assert.strictEqual(ctx.f(leads, 2026, 10, 11, 0).total, 7);
});
