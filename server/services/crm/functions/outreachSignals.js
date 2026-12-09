// Shapes the outreach-signal rows (fetchOutreachSignals.sql) into what the app reads — pure, tested.
//   app_settings.outreach_signals = { source: 'revhawk', pulled_at, window_start,
//     rules: { appts_min, fail_months_min },
//     appts:    ['<customer id>', ...]   customers with a rescheduled or missed (no-show) visit in the window
//     fail_pay: ['<customer id>', ...]   customers with failed card / ACH payments in 2 or more separate months }
// Ids only, like early_reservice: the Loyalty tab's Proactive Outreach groups just need to know who is in.
// Per Isaac, Dec 8 2026: "add rescheduled or missed appointments" and "more than 1 failed or declined payment".
export const APPTS_MIN = 1;         // one rescheduled or missed visit is enough
export const FAIL_MONTHS_MIN = 2;   // "more than 1": two separate months (a retried card is one missed bill, not several)

export function shapeOutreachSignals(rows, pulledAt, windowStart) {
  const appts = new Set(), failPay = new Set();
  for (const r of rows || []) {
    const id = String(r.customer_id == null ? '' : r.customer_id).trim();
    if (!id) continue;
    if ((Number(r.resched) || 0) + (Number(r.noshow) || 0) >= APPTS_MIN) appts.add(id);
    if ((Number(r.fail_months) || 0) >= FAIL_MONTHS_MIN) failPay.add(id);
  }
  return { source: 'revhawk', pulled_at: pulledAt, window_start: windowStart, rules: { appts_min: APPTS_MIN, fail_months_min: FAIL_MONTHS_MIN },
    appts: [...appts].sort(), fail_pay: [...failPay].sort() };
}
