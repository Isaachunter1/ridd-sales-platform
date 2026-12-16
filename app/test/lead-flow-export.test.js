// Lead flow export (per Isaac, Dec 15 2026): every row is "Source | Office"; no office to tie it to → "Source | Unknown".
'use strict';
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'integrations', 'marketing-demand.js'), 'utf8');
const m = /function mktgLeadFlowExportRows\([\s\S]*?\n\}\n/.exec(src);
const ctx = {}; vm.createContext(ctx); vm.runInContext(m[0] + '; this.f = mktgLeadFlowExportRows;', ctx);
const xs = [{ Tampa: { Facebook: { leads: 10, s: 2 }, Angi: { leads: 3, s: 1 } }, 'No branch': { Facebook: { leads: 4, s: 0 } } }, { Tampa: { Facebook: { leads: 5, s: 1 } }, Atlanta: { Facebook: { leads: 1, s: 1 } } }];
const plat = (pv) => pv === 'Facebook' ? 40 : null;
const platBy = (pv, o) => pv === 'Facebook' ? ({ Tampa: 20, Atlanta: 5 }[o] || 0) : 0;
const rows = ctx.f(['Facebook', 'Angi'], xs, ['Tampa', 'Atlanta', 'Raleigh'], plat, platBy);

test('one row per Source | Office, months summed, Unknown last', () => {
  assert.strictEqual(rows.map(r => r.key).join(' ; '), 'Facebook | Tampa ; Facebook | Atlanta ; Facebook | Unknown ; Angi | Tampa');
  const t = rows[0]; assert.strictEqual(t.leads, 15); assert.strictEqual(t.s, 3); assert.strictEqual(t.plat, 20); assert.strictEqual(t.diff, -5); assert.strictEqual(t.cap, 0.75);
});
test('leads with no office and platform leads tied to no office land on Source | Unknown', () => {
  const u = rows.find(r => r.key === 'Facebook | Unknown'); assert.strictEqual(u.leads, 4); assert.strictEqual(u.plat, 15);
});
test('rows add back to the channel: nothing dropped', () => {
  const fb = rows.filter(r => r.source === 'Facebook');
  assert.strictEqual(fb.reduce((a, r) => a + r.leads, 0), 20); assert.strictEqual(fb.reduce((a, r) => a + r.plat, 0), 40); assert.strictEqual(fb.reduce((a, r) => a + r.s, 0), 4);
});
test('a channel with no platform count leaves platform, difference and captured blank', () => {
  const a = rows.find(r => r.source === 'Angi'); assert.strictEqual(a.plat, null); assert.strictEqual(a.diff, null); assert.strictEqual(a.cap, null);
});
