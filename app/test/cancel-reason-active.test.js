// An Active subscription has no cancel reason in force (per Isaac, Dec 15 2026).
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../src/reporting/core.js'), 'utf8');
const a = /function reportingSubHasCancel\(r\) \{[\s\S]*?\n\}\n/.exec(src), b = /function reportingCancelReasonOf\(r\) \{[\s\S]*?\n\}\n/.exec(src);
const ctx = { _CANCEL_REASON_DISPLAY: {} }; vm.createContext(ctx); vm.runInContext(a[0] + b[0] + '; this.has = reportingSubHasCancel; this.why = reportingCancelReasonOf;', ctx);
test('Active with an old note and an old cancel date reads as no reason', () => {
  const r = { subscription_status: 'Active', subscription_date_canceled: '2024-12-04', subscription_cancellation_reason: 'Sold Not Started (No Initial)' };
  assert.equal(ctx.has(r), false); assert.equal(ctx.why(r), 'Unspecified');
});
test('Frozen keeps its reason; no status falls back to the cancel date', () => {
  assert.equal(ctx.why({ subscription_status: 'Frozen', subscription_date_canceled: '2026-12-01', subscription_cancellation_reason: 'Moved.' }), 'Moved');
  assert.equal(ctx.has({ subscription_date_canceled: '2026-12-01' }), true); assert.equal(ctx.has({}), false);
});
