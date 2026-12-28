// P&L Recurring Book (per Isaac, Dec 23 2026): month-end ARR uses the Overview's Active ARR rule — initial service done,
// not cancelled — so at the current month end the book ties to Active ARR.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'reporting', 'executive-pnl.js'), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, 'source markers moved: ' + a); return src.slice(i, j); };
const code = cut('const PUTIS_BRANCHES', '\n', 0) + '\n' + cut('function putisBranchOf', 'function putisClassify') + cut('function putisOpenMonth', '\n') + '\n' + cut('function putisUnitMonthly', 'function putisUnitSum');
const make = (rows) => new Function('state', 'reportingFilters', '_mktgYm', code + ';return putisUnitMonthly();')(
  { reportingSubscriptions: rows },
  () => ({ recurring: rows, isActive: (r) => String(r.subscription_status).toLowerCase() === 'active' && !r.subscription_date_canceled, isRealCancel: (r) => !!r.subscription_date_canceled }),
  (y, m) => y + '-' + String(m + 1).padStart(2, '0'));
const R = (o) => Object.assign({ office_name: 'Atlanta', annual_recurring_value: 1000, subscription_status: 'Active' }, o);

test('book = serviced and not cancelled; sold-not-serviced and undated frozen subs stay out', () => {
  const rows = [
    R({ sold_date: '2026-02-20', initial_service: '2026-03-02' }),                                                // serviced Mar, active
    R({ sold_date: '2026-11-10', initial_service: null, annual_recurring_value: 700 }),                            // sold, not serviced
    R({ sold_date: '2026-01-05', initial_service: '2026-02-01', subscription_date_canceled: '2026-06-15', subscription_status: 'Inactive', annual_recurring_value: 500 }),
    R({ sold_date: '2026-01-05', initial_service: '2026-01-20', subscription_status: 'Frozen', annual_recurring_value: 300 }),   // frozen, no cancel date
    R({ sold_date: '2026-04-01', initial_service: '2026-04-09', office_name: 'Fort Myers', annual_recurring_value: 900 }),
  ];
  const U = make(rows), now = new Date(), open = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  assert.equal(U.eom['2026-02'].Atlanta.arr, 500);
  assert.equal(U.eom['2026-03'].Atlanta.arr, 1500);
  assert.equal(U.eom['2026-06'].Atlanta.arr, 1000);
  assert.equal(U.eom['2026-04']['Fort Myers'].arr, 900);              // Fort Myers is its own office, not Corporate
  if (open >= '2026-12') {
    const book = Object.values(U.eom[open]).reduce((t, x) => t + x.arr, 0);
    const active = rows.filter(r => r.subscription_status === 'Active' && !r.subscription_date_canceled && r.initial_service).reduce((t, r) => t + r.annual_recurring_value, 0);
    assert.equal(book, active);                                         // ties to Overview Active ARR
  }
});
