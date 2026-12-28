// Views by user type (per Isaac, Dec 10 2026): which order, hidden cards and opening date range a user type gets.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'shell', 'arrange.js'), 'utf8');
const i = src.indexOf('function _arrRoleViews'), j = src.indexOf('function _arrTarget');
assert.ok(i >= 0 && j > i, 'markers');
const make = (rules, role) => new Function('_adminRules', 'state', '_arrLayout', src.slice(i, j) + ';return arrViewFor;')(() => rules, { profile: { role } }, () => (rules.layout || {}));

test('a page nobody has edited is as built', () => {
  assert.deepEqual(make({}, 'rep_office')('dashboard'), { order: [], hidden: [], range: '' });
});
test('Everyone\'s view applies to every user type; the old dragged order still counts as Everyone\'s order', () => {
  const v = make({ roleViews: { '*': { dashboard: { order: ['a', 'b'], hidden: ['b'], range: 'this_week' } } } }, 'rep_loyalty')('dashboard');
  assert.deepEqual(v, { order: ['a', 'b'], hidden: ['b'], range: 'this_week' });
  assert.deepEqual(make({ layout: { dashboard: ['x', 'y'] } }, 'rep_office')('dashboard').order, ['x', 'y']);
});
test('a user type\'s own view of a page replaces Everyone\'s for that page only', () => {
  const rules = { roleViews: { '*': { dashboard: { order: ['a', 'b'], hidden: ['b'], range: 'this_week' }, wallet: { order: [], hidden: ['w'], range: '' } },
    rep_office: { dashboard: { order: ['b', 'a'], hidden: [], range: '' } } } };
  const f = make(rules, 'rep_office');
  assert.deepEqual(f('dashboard'), { order: ['b', 'a'], hidden: [], range: 'this_week' });   // nothing hidden for them; no range of their own, so Everyone's
  assert.deepEqual(f('wallet').hidden, ['w']);
  assert.deepEqual(f('dashboard', 'rep_loyalty').hidden, ['b']);
  assert.deepEqual(f('dashboard', '').order, ['a', 'b']);
});
