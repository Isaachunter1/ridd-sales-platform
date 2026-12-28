// Pest AI's Dec 2026 relabel of Facebook into Gravitate / ROR is a rename, not a new lead (per Isaac, Dec 28 2026).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'integrations', 'ghl-leads.js'), 'utf8');
const i = src.indexOf('const GHL_AGENCY_RELABEL'), j = src.indexOf('async function ghlLoadLeads', i);
assert.ok(i > 0 && j > i, 'markers moved');
const ex = new Function(src.slice(i, j) + ';return _ghlExpandOpps;')();
const L = ['Facebook | Atlanta', 'Gravitate | Atlanta', 'Google Ads | Atlanta', 'ROR | Destin', 'Facebook | Destin'];
test('relabel in the window rewrites the source; later changes are touches', () => {
  const o1 = ['2026-11-02', 0, '5551112222', '', '10:00', 'open', 1, -1, 1, [['2026-12-23', '15:00', 1]], 0];
  const o2 = ['2026-11-05', 4, '5553334444', '', '10:00', 'open', 1, -1, 1, [['2026-12-23', '15:00', 3], ['2027-01-04', '09:00', 2]], 0];
  const o3 = ['2026-12-01', 2, '5555556666', '', '10:00', 'open', 1, -1, 1, [['2026-12-23', '15:00', 1]], 0];   // Google Ads -> Gravitate: a real touch
  const out = ex([o1, o2, o3], L);
  const of = (p) => out.filter(r => r[2] === p).map(r => [r[0], L[r[1]], r[9]]);
  assert.deepEqual(of('5551112222'), [['2026-11-02', 'Gravitate | Atlanta', 0]]);
  assert.deepEqual(of('5553334444'), [['2026-11-05', 'ROR | Destin', 0], ['2027-01-04', 'Google Ads | Atlanta', 1]]);
  assert.deepEqual(of('5555556666'), [['2026-12-01', 'Google Ads | Atlanta', 0], ['2026-12-23', 'Gravitate | Atlanta', 1]]);
});
