// ┌─ outreach-signals ───────────────────────────────────────────────────────
// │ Some Proactive Outreach groups on the Loyalty tab (per Isaac, Dec 8
// │ 2026) need data the reporting snapshot does not carry: who had a
// │ rescheduled or missed visit, who had failed payments in more than one
// │ month, and who had a reservice. RIDD does not log reservices in
// │ FieldRoutes, so one is inferred: a visit 15 or more days sooner than the
// │ plan's frequency (functions/fetchInferredReservices.sql). All of it is
// │ read from the RevHawk mirror in BigQuery for the last 12 months and the
// │ customer ids are written to app_settings.outreach_signals (functions/
// │ outreachSignals.js has the shape and the thresholds).
// │
// │ Ids only. The app decides who is on the list (its always-rules and the
// │ groups switched on); this job never touches the worklog or FieldRoutes.
// └─────────────────────────────────────────────────────────────────────────
import { job } from '../../../runtime/job.js';
import { sql, getAccessToken, queryObjects } from '../../../config/bigquery.js';
import { shapeOutreachSignals, RESERVICE_EARLY_DAYS, RESERVICE_FIRST_DAYS } from '../functions/outreachSignals.js';

const SIGNAL_SQL = sql(import.meta.url, '../functions/fetchOutreachSignals');
const RESERVICE_SQL = sql(import.meta.url, '../functions/fetchInferredReservices');

export default job('outreach-signals', {
  schedule: '23 */6 * * *',   // every 6 hours — appointments and payments land with the RevHawk sync; a call list does not need it faster
  description: 'Proactive Outreach groups: customers with a rescheduled / missed visit, failed payments in 2+ months, or an inferred reservice (RevHawk, last 12 months) → app_settings.outreach_signals',
  timeoutMinutes: 10,
  onFail: 'Proactive Outreach keeps the last lists saved; the synced groups (rescheduled or missed visit, failed payments, reservice) just do not refresh.',
}, async (ctx) => {
  const { supabase } = ctx;
  const now = new Date(ctx.now);
  const start = new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), now.getUTCDate())).toISOString().slice(0, 10);
  await ctx.stage('reading appointments and payments');
  const token = await getAccessToken();
  const rows = await queryObjects(token, SIGNAL_SQL, { start });
  await ctx.stage('reading visit gaps');
  const resRows = await queryObjects(token, RESERVICE_SQL, { start, early_days: RESERVICE_EARLY_DAYS, first_days: RESERVICE_FIRST_DAYS });
  const value = shapeOutreachSignals(rows, now.toISOString(), start, resRows);
  const counts = { rows: rows.length, appts: value.appts.length, fail_pay: value.fail_pay.length, reservice: value.reservice.length, early_reservice: value.early_reservice.length, start };
  if (ctx.dryRun) { await ctx.publish('crm/outreach-signals.json', Buffer.from(JSON.stringify(value, null, 1))); return counts; }
  // An empty read is far more likely a sync problem than a book with nobody rescheduled: keep the last lists.
  if (!rows.length) { ctx.log.warn('outreach signals: the query returned no rows — keeping the lists already saved'); return counts; }
  await ctx.stage('writing');
  const { error } = await supabase.from('app_settings').upsert({ key: 'outreach_signals', value }, { onConflict: 'key' });
  if (error) throw new Error('app_settings.outreach_signals write failed: ' + error.message);
  return counts;
});
