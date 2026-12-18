// netlify/lib/save-rates.js carries copies of the server's save-rate queries and shaping (Dec 10 2026). They must not drift.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..'), rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const lib = require(path.join(root, 'netlify', 'lib', 'save-rates.js'));

test('the two queries are the server\'s, character for character', () => {
  assert.equal(lib.SQL_RATES, rd('server/services/pay/functions/fetchSaveRates.sql'));
  assert.equal(lib.SQL_DAYS, rd('server/services/pay/functions/fetchSaveDays.sql'));
  assert.equal(lib.SQL_RETENTION, rd('server/services/pay/functions/fetchSaveRetention.sql'));
});
test('the shaping is the server\'s, character for character', () => {
  const srv = rd('server/services/pay/functions/saveRates.js'), i = srv.indexOf('export const MIN_MATCH'); assert.ok(i >= 0);
  const want = srv.slice(i).replace(/export const /g, 'const ').replace(/export function /g, 'function ').trim();
  assert.ok(rd('netlify/lib/save-rates.js').includes(want), 'netlify/lib/save-rates.js no longer matches server/services/pay/functions/saveRates.js');
});
test('a weak RevHawk match is left out, never guessed', () => {
  const v = lib.shapeSaveRates([{ ym: '2026-12', rep: 'A Rep', saves: 6, cancels: 4, all_saves: 6, matched: 6 }, { ym: '2026-12', rep: 'B Rep', saves: 5, cancels: 1, all_saves: 10, matched: 2 }], 'now');
  assert.equal(v.months['2026-12'].reps['a rep'].rate, 0.6); assert.equal(v.months['2026-12'].reps['b rep'], undefined); assert.equal(v.skipped.length, 1);
  const d = lib.shapeSaveDays([{ d: '2026-12-09', rep: 'A Rep', saves_in: 2, saves_out: 1, arr_in: 900, arr_out: 400, cancels_in: 1, cancels_out: 0, all_saves: 3, matched: 3 }], { '2026-09-01': { x: 1 }, '2026-12-01': { y: 1 } }, '2026-10-09');
  assert.deepEqual(Object.keys(d.days).sort(), ['2026-12-01', '2026-12-09']); assert.equal(d.days['2026-12-09']['a rep'].si, 2);
});
