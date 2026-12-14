// The rate that picks a rep's backend bonus tier (per Isaac, Dec 14 2026): a Loyalty rep's RevHawk save rate, anyone
// else's Plaibook close rate. Read out of the built bundle so drift fails the run.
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
const mk = (monthly) => new Function('saves', 'closes', [
  'const state = { allProfiles: [{ id: "loy", full_name: "Lee Loyal", role: "rep_loyalty" }, { id: "ins", full_name: "Ina Sales", role: "rep_office" }, { id: "loy2", full_name: "No Rows", rep_type: "Loyalty" }] };',
  'function _saveRatesStore() { return saves; }',
  'function _closeRatesStore() { return closes; }',
  'function backendIsMonthly() { return ' + monthly + '; }',
  'const _crKey = (s) => String(s || "").trim().toLowerCase().replace(/\\s+/g, " ");',
  'const _crLoose = (s) => _crKey(s).replace(/[^a-z0-9]/g, "");',
  extractFn('_crMatchKey'), extractFn('_isLoyaltyProfile'), extractFn('repCloseRate'), extractFn('_bonusRateMonths'), extractFn('repSaveRate'), extractFn('repBonusRate'),
  'return { repBonusRate, _bonusRateMonths };',
].join('\n'));
const saves = { pulled_at: 'x', months: {
  '2026-10': { reps: { 'lee loyal': { saves: 30, cancels: 30 } } },
  '2026-11': { reps: { 'lee loyal': { saves: 40, cancels: 20 } } },
  '2026-12': { reps: { 'lee loyal': { saves: 20, cancels: 10 }, 'ina sales': { saves: 9, cancels: 1 } } },
  '2027-01': { reps: { 'lee loyal': { saves: 7, cancels: 3 } } } } };
const closes = { reps: { 'ina sales': { rate: 0.52, sold: 52, qualified: 100 }, 'lee loyal': { rate: 0.9, sold: 9, qualified: 10 } }, aliases: {} };

test('quarterly: a Loyalty rep reads saves / (saves + cancels) added across the quarter to date', () => {
  const api = mk(false)(saves, closes), r = api.repBonusRate('loy', new Date(2026, 11, 14));
  assert.strictEqual(r.kind, 'save');
  assert.deepStrictEqual([r.saves, r.cancels, r.rate], [90, 60, 0.6]);
  assert.deepStrictEqual(r.window.months, ['2026-10', '2026-11', '2026-12']);
});
test('monthly: the last full month only', () => {
  const api = mk(true)(saves, closes), r = api.repBonusRate('loy', new Date(2027, 1, 3));
  assert.deepStrictEqual([r.saves, r.cancels, r.rate, r.window.months[0]], [7, 3, 0.7, '2027-01']);
});
test('a Loyalty rep never falls back to a close rate; nothing on record is no rate', () => {
  const api = mk(false)(saves, closes);
  assert.strictEqual(api.repBonusRate('loy2', new Date(2026, 11, 14)), null);
});
test('an Inside Sales rep keeps the Plaibook close rate, whatever RevHawk holds', () => {
  const api = mk(false)(saves, closes), r = api.repBonusRate('ins', new Date(2026, 11, 14));
  assert.deepStrictEqual([r.kind, r.rate], ['close', 0.52]);
});
