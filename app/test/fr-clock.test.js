// FieldRoutes' clock is US Pacific time with daylight saving (core/crm-vocab.js). Checked against the runtime's own
// America/Los_Angeles rules for every hour of three years, and against the sale that exposed the bug.
const fs = require('fs'), path = require('path'), assert = require('assert'), { test } = require('node:test');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'crm-vocab.js'), 'utf8');
const block = src.slice(src.indexOf("// ── FieldRoutes' clock"));
const { frClockOffsetHours, frClockToMs, frClockFromMs } = new Function(block + '\nreturn { frClockOffsetHours, frClockToMs, frClockFromMs };')();
test('FieldRoutes clock follows Pacific time, daylight saving included', () => {
  const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  let n = 0;
  for (let ms = Date.UTC(2025, 0, 1, 0, 30); ms < Date.UTC(2028, 0, 1); ms += 3600000) {
    const want = fmt.format(new Date(ms)).replace(' 24:', ' 00:'), got = frClockFromMs(ms).toISOString().slice(0, 19).replace('T', ' ');
    assert.equal(got, want, 'instant ' + new Date(ms).toISOString());
    const m = /(\d+)-(\d+)-(\d+) (\d+):(\d+)/.exec(want);
    // The hour that repeats when the clocks go back cannot be told apart from a wall clock; every other hour round-trips.
    const back = frClockToMs(+m[1], +m[2], +m[3], +m[4], +m[5]);
    if (back !== ms) { assert.equal(Math.abs(back - ms), 3600000); assert.equal(+m[2], 11); assert.equal(+m[4], 1); }   // 1:xx on the first Sunday of November happens twice
    n++;
  }
  assert.ok(n > 26000);
  // #186040: dateAdded 2026-12-11 07:42:47 on FieldRoutes' clock = 15:42:47 UTC = 8:42 AM Mountain (RevHawk had it at 15:48 UTC).
  assert.equal(new Date(frClockToMs(2026, 12, 11, 7, 42, 47)).toISOString(), '2026-12-11T15:42:47.000Z');
  assert.equal(frClockOffsetHours(2026, 7, 4, 12), 7);
  assert.equal(new Date(frClockToMs(2026, 9, 18, 9, 0, 0)).toISOString(), '2026-09-18T16:00:00.000Z');   // the day the old rule was checked: UTC-7 then
});
