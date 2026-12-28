// Mis-keyed cancel reasons against the RevHawk save entry (per Isaac, Dec 15 2026). Static checks on the rule's text:
// the windows and the exclusions it documents are the ones in the code.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/core/exceptions.js'), 'utf8');
test('the save-entry rule keeps its window, its age limit and its renewal exclusion', () => {
  const m = /if \(gap >= -1 && gap <= 30 && age <= 120 && fr !== tidy\(sr\) && !\/\^renewal\/\.test\(fr\) && !\/\^delinquent account\/\.test\(fr\)\)/.exec(src);
  assert.ok(m, 'rule line changed: update DECISIONS and this test together');
  assert.ok(/out\.cancel = out\.cancel\.filter/.test(src), 'the Cancellation list is one row per subscription');
});
