// A bare FieldRoutes date keeps its own calendar year (Jan 1 was landing in the year before in US time zones).
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/core/state.js'), 'utf8');
const ymdYear = new Function(src.slice(src.indexOf('function ymdYear(')) + ';return ymdYear;')();
test('bare dates are read off the string', () => { assert.strictEqual(ymdYear('2027-01-01'), 2027); assert.strictEqual(ymdYear('2026-12-31'), 2026); assert.strictEqual(ymdYear(' 2027-01-01 '), 2027); });
test('empty and unreadable give null; a date with a time still parses', () => { assert.strictEqual(ymdYear(''), null); assert.strictEqual(ymdYear(null), null); assert.strictEqual(ymdYear('nope'), null); assert.strictEqual(ymdYear('2027-06-15T12:00:00'), 2027); });
