// Fixture rows in, known stage decisions out. Run: npm test --workspace server
import test from 'node:test';
import assert from 'node:assert/strict';
import { makePricing, stageSettings, paidSinceDecision, decideStage, officePaidNeeded } from '../services/sync/functions/stageRules.js';

const AL2 = { enabled: true, auto_approve: true, auto_approve_from: '2026-10-12', lock_days: 90, lock_min_services: 2,
  approval: { office: { appt: true, autopay: true, signed: false } } };
const S = stageSettings(AL2);
const { PR, belowMinReason } = makePricing(AL2);
const ctx = (over = {}) => ({ AL2, PR, today: Date.parse('2026-10-28T12:00:00Z'), stamp: '2026-10-28T12:00:00Z',
  paidSince: new Map(), nsfNow: new Set(), belowMin: new Map(), paidBySale: new Map(), OFFICE_PAID_N: S.OFFICE_PAID_N,
  lockDays: S.lockDays, minSvc: S.minSvc, _autoApproveOn: S._autoApproveOn, _upfrontOf: S._upfrontOf, belowMinReason, ...over });
const sale = (o) => ({ id: 's1', crm_subscription_id: '9', sold_date: '2026-10-20', audit_status: 'pending', lock_status: 'pending',
  payroll_processed_at: null, contract_months: 12, notes: '', crm_audit: null, queue_type: 'office', rep_id: 'p1', ...o });
const row = (o) => ({ subscription_id: '9', subscription: 'Pest 4', initial_price: 99, recurring_charge: 53.87, initial_status: 'Completed',
  initial_serviced_date: '2026-10-22', customer_auto_pay: 'CC', subscription_source: 'Facebook', ...o });

// Backend lock by paid invoices (per Isaac, Dec 14 2026): new accounts and upsells 4, renewals 2, billed per service 2.
const paidSale = (o) => sale({ audit_status: 'serviced', payroll_processed_at: '2026-10-25T00:00:00Z', ...o });
const lockOf = (n, s, r) => decideStage(paidSale(s), row(r), ctx({ paidBySale: new Map([['s1', n]]) })).lock_status;
test('backend lock: a new account needs 4 paid invoices', () => {
  assert.equal(lockOf(3, {}, {}), undefined);
  assert.equal(lockOf(4, {}, {}), 'lock');
});
test('backend lock: an upsell needs 4 paid invoices too', () => {
  assert.equal(lockOf(2, { sale_kind: 'upsell' }, {}), undefined);
  assert.equal(lockOf(4, { sale_kind: 'upsell' }, {}), 'lock');
});
test('backend lock: a renewal locks at 2 paid invoices', () => {
  assert.equal(lockOf(1, {}, { subscription_source: 'Renewal - Loyalty', last_completed_date: '2026-10-22' }), undefined);
  assert.equal(lockOf(2, {}, { subscription_source: 'Renewal - Loyalty', last_completed_date: '2026-10-22' }), 'lock');
});
test('backend lock: a plan billed per service locks at 2 paid invoices', () => {
  assert.equal(lockOf(1, {}, { billing_frequency: '-1' }), undefined);
  assert.equal(lockOf(2, {}, { billing_frequency: '-1' }), 'lock');
  assert.equal(lockOf(2, {}, { billing_frequency: '0' }), 'lock');
  assert.equal(lockOf(2, {}, { billing_frequency: '30' }), undefined);   // billed monthly: still 4
});
test('backend lock: the three counts can be set in Configurations', () => {
  const AL3 = { ...AL2, backend: { office: { paid_invoices: 5, paid_invoices_renewal: 3, paid_invoices_per_service: 1 } } };
  assert.equal(officePaidNeeded(AL3, {}, {}), 5);
  assert.equal(officePaidNeeded(AL3, {}, { lead_source: 'Renewal - Inbound' }), 3);
  assert.equal(officePaidNeeded(AL3, {}, { billing_frequency: '-1' }), 1);
});

test('$39 paid since the sale → Commissionable (per Isaac, Dec 14 2026: the audit flag no longer decides it)', () => {
  assert.deepEqual(decideStage(sale({}), row({}), ctx({ paidSince: new Map([['s1', { paid: true, paidSum: 39 }]]) })), { audit_status: 'serviced', audited_at: '2026-10-28T12:00:00Z' });
});

test('a Failed Audit flag holds a new sale', () => {
  assert.deepEqual(decideStage(sale({ crm_audit: 'failed' }), row({}), ctx()), {});
});

test('renewal on an account with a Failed Audit flag (from the original sale) is still approved', () => {
  const r = row({ subscription_source: 'Renewal - Loyalty', initial_status: '', initial_serviced_date: '2025-06-01', last_completed_date: '2026-10-25' });
  assert.equal(decideStage(sale({ crm_audit: 'failed' }), r, ctx()).audit_status, 'serviced');
  // …and on its next paid bill, with no treatment since the save.
  const r2 = row({ subscription_source: 'Renewal - Loyalty', initial_status: '', initial_serviced_date: '2025-06-01', last_completed_date: '2026-09-01' });
  assert.deepEqual(decideStage(sale({ crm_audit: 'failed' }), r2, ctx()), {});
  assert.equal(decideStage(sale({ crm_audit: 'failed' }), r2, ctx({ paidSince: new Map([['s1', { paid: true }]]) })).audit_status, 'serviced');
});

test('cancelled in the CRM before service → Cancelled', () => {
  const u = decideStage(sale({}), row({ initial_serviced_date: null, initial_status: 'Pending', subscription_status: 'Cancelled' }), ctx());
  assert.equal(u.audit_status, 'cancelled');
  assert.match(u.notes, /cancelled in CRM before service/);
});

test('under the recurring minimum → Below Minimums, with the reason', () => {
  // $44.87 carries the $4.87 service fee → plan price $40 < Pest 4's $49.
  const u = decideStage(sale({}), row({ recurring_charge: 44.87 }), ctx({ paidSince: new Map([['s1', { paid: true, paidSum: 39 }]]) }));
  assert.equal(u.audit_status, 'below_minimums');
  assert.match(u.notes, /Recurring \$40 < \$49/);
});

test('renewal: serviced on/after the save, no appointment needed', () => {
  const r = row({ subscription_source: 'Renewal - Loyalty', initial_status: '', initial_serviced_date: '2025-06-01', last_completed_date: '2026-10-25', recurring_charge: 53.87 });
  assert.equal(decideStage(sale({}), r, ctx()).audit_status, 'serviced');
});

test('paid since the sale: a decline and no payment → NSF; a later payment flips it back', () => {
  const nsfNow = new Set();
  const x = { id: 's1', customer_number: '#184', sold_date: '2026-10-20', audit_status: 'pending', notes: '', queue_type: 'office', crm_days_past_due: 12 };
  const decl = new Map([['184', [{ cid: '184', d: '2026-10-21', st: '0' }]]]);
  const a = paidSinceDecision(x, decl, { stamp: 'T', _autoApproveOn: S._autoApproveOn, nsfNow });
  assert.equal(a.upd.audit_status, 'nsf');
  assert.ok(nsfNow.has('s1'));
  const paid = new Map([['184', [{ cid: '184', d: '2026-10-23', st: '1', pm: '1', amt: 53.87 }]]]);
  const b = paidSinceDecision({ ...x, audit_status: 'nsf', notes: 'Auto: NSF' }, paid, { stamp: 'T', _autoApproveOn: S._autoApproveOn, nsfNow: new Set() });
  assert.equal(b.upd.audit_status, 'pending');
  assert.equal(b.v.paidAt, '2026-10-23');
});

test('NSF needs an overdue invoice: a decline with nothing overdue stays Pending; a reversed decline is no decline; an auto-NSF with nothing overdue goes back', () => {
  const x = { id: 's2', customer_number: '#186', sold_date: '2026-12-10', audit_status: 'pending', notes: '', queue_type: 'office', crm_days_past_due: 0, crm_balance: 0 };
  const decl = new Map([['186', [{ cid: '186', d: '2026-12-11', st: '0', amt: 103.87 }]]]);
  assert.equal(paidSinceDecision(x, decl, { stamp: 'T', _autoApproveOn: S._autoApproveOn, nsfNow: new Set() }).upd.audit_status, undefined);   // declined, nothing overdue
  const rev = new Map([['186', [{ cid: '186', d: '2026-12-11', st: '0', amt: 103.87 }, { cid: '186', d: '2026-12-11', st: '0', amt: -103.87 }]]]);
  const r = paidSinceDecision({ ...x, crm_days_past_due: 9 }, rev, { stamp: 'T', _autoApproveOn: S._autoApproveOn, nsfNow: new Set() });
  assert.equal(r.upd.audit_status, undefined);   // declined then reversed, even with something overdue
  assert.equal(r.v.declinedAt, null);
  const back = paidSinceDecision({ ...x, audit_status: 'nsf', notes: 'Auto: NSF — card declined' }, decl, { stamp: 'T', _autoApproveOn: S._autoApproveOn, nsfNow: new Set() });
  assert.equal(back.upd.audit_status, 'pending');
  const keep = paidSinceDecision({ ...x, audit_status: 'nsf', notes: 'Auto: NSF — card declined', crm_days_past_due: 5 }, decl, { stamp: 'T', _autoApproveOn: S._autoApproveOn, nsfNow: new Set() });
  assert.equal(keep.upd.audit_status, undefined);   // still overdue, stays NSF
  const manual = paidSinceDecision({ ...x, audit_status: 'nsf', notes: 'sent back by hand' }, decl, { stamp: 'T', _autoApproveOn: S._autoApproveOn, nsfNow: new Set() });
  assert.equal(manual.upd.audit_status, undefined);   // a manual NSF is never undone
});

test('paid initial approved before the appointment, cancels pre-service before payroll → taken off', () => {
  const r = row({ initial_serviced_date: null, initial_status: 'Pending', subscription_status: 'Cancelled', subscription_date_canceled: '2026-10-27' });
  const u = decideStage(sale({ audit_status: 'serviced' }), r, ctx());
  assert.equal(u.audit_status, 'cancelled');
  assert.match(u.notes, /before the initial service, before payroll/);
});

test('same cancel after payroll ran → not taken off; the lock pass charges it back', () => {
  const r = row({ initial_serviced_date: null, initial_status: 'Pending', subscription_status: 'Cancelled', subscription_date_canceled: '2026-10-27' });
  const u = decideStage(sale({ audit_status: 'serviced', payroll_processed_at: '2026-10-26T12:00:00Z' }), r, ctx());
  assert.equal(u.audit_status, undefined);
  assert.equal(u.lock_status, 'chargeback');
});

test('approved, serviced, then cancels before payroll → left alone (not a pre-service cancel)', () => {
  const r = row({ subscription_status: 'Cancelled', subscription_date_canceled: '2026-10-27' });
  assert.equal(decideStage(sale({ audit_status: 'serviced' }), r, ctx()).audit_status, undefined);
});

test('a seller with no app account (rep_id null) still moves to Commissionable', () => {
  assert.equal(decideStage(sale({ rep_id: null }), row({}), ctx({ paidSince: new Map([['s1', { paid: true, paidSum: 39 }]]) })).audit_status, 'serviced');
});

test('paid, but less than $39 or an amount not read yet → stays Pending; the Passed Audit flag alone does not pay', () => {
  assert.deepEqual(decideStage(sale({}), row({}), ctx({ paidSince: new Map([['s1', { paid: true }]]) })), {});
  assert.deepEqual(decideStage(sale({}), row({}), ctx({ paidSince: new Map([['s1', { paid: true, paidSum: 38.99 }]]) })), {});
  assert.deepEqual(decideStage(sale({}), row({ customer_flags: 'Passed Audit' }), ctx()), {});
  assert.equal(decideStage(sale({}), row({}), ctx({ paidSince: new Map([['s1', { paid: true, paidSum: 20 }]]), AL2: { ...AL2, office_min_paid: 20 } })).audit_status, 'serviced');
});

test('$39 paid before the appointment, or with none booked → payable right away', () => {
  const paid = { paidSince: new Map([['s1', { paid: true, paidSum: 43.87 }]]) };
  assert.equal(decideStage(sale({}), row({ initial_status: 'Pending', initial_serviced_date: null }), ctx(paid)).audit_status, 'serviced');
  assert.equal(decideStage(sale({}), row({ initial_status: '', initial_serviced_date: null }), ctx(paid)).audit_status, 'serviced');
});

test('Sales Rep (D2D) sale keeps its old rule — the Passed Audit change is Office Staff only', () => {
  const u = decideStage(sale({ queue_type: 'd2d' }), row({ contract_state: 'signed' }), ctx({ _autoApproveOn: () => true }));
  assert.equal(u.audit_status, 'serviced');
});

// Backend term follows FieldRoutes while an Office Staff account waits on its lock (per Isaac, Dec 17 2026).
const pend = (o, r) => decideStage(paidSale({ contract_months: 24, backend_months: null, ...o }), row(r), ctx({ paidBySale: new Map([['s1', 1]]) }));
test('backend term: a 24-month sale cut to 12 months is paid backend on 12', () => {
  assert.equal(pend({}, { agreement_length: 12 }).backend_months, 12);
});
test('backend term: 24 months cut to 18 pays on 18', () => {
  assert.equal(pend({}, { agreement_length: 18 }).backend_months, 18);
});
test('backend term: same term as sold writes nothing', () => {
  assert.equal('backend_months' in pend({}, { agreement_length: 24 }), false);
});
test('backend term: a downgrade that is undone goes back to the sold term', () => {
  assert.equal(pend({ backend_months: 12 }, { agreement_length: 24 }).backend_months, null);
});
test('backend term: a longer term than sold is not paid, it is noted for audit', () => {
  const u = pend({ contract_months: 12 }, { agreement_length: 24 });
  assert.equal('backend_months' in u, false);
  assert.match(u.notes, /FieldRoutes term is now 24 mo \(sold as 12 mo\)/);
  assert.equal(pend({ contract_months: 12, notes: u.notes }, { agreement_length: 24 }).notes, undefined);   // not noted twice
});
test('backend term: a locked, charged-back or paid-backend account is never touched', () => {
  assert.equal('backend_months' in pend({ lock_status: 'lock' }, { agreement_length: 12 }), false);
  assert.equal('backend_months' in pend({ backend_payroll_processed_at: '2026-11-30T00:00:00Z' }, { agreement_length: 12 }), false);
});
test('backend term: an account that locks this run is stamped with the term it locks on', () => {
  const u = decideStage(paidSale({ contract_months: 24, backend_months: null }), row({ agreement_length: 12 }), ctx({ paidBySale: new Map([['s1', 4]]) }));
  assert.equal(u.lock_status, 'lock'); assert.equal(u.backend_months, 12);
});
test('backend term: nothing is written before the column exists, and add-ons and renewals are skipped', () => {
  const s = paidSale({ contract_months: 24 }); delete s.backend_months;
  assert.equal('backend_months' in decideStage(s, row({ agreement_length: 12 }), ctx()), false);
  assert.equal('backend_months' in pend({ sale_kind: 'upsell' }, { agreement_length: 12 }), false);
  assert.equal('backend_months' in pend({}, { agreement_length: 12, subscription_source: 'Renewal - Loyalty' }), false);
});
