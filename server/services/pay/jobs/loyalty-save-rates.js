// ┌─ loyalty-save-rates ─────────────────────────────────────────────────────
// │ Each Loyalty rep's save rate by month (per Isaac, Dec 3 2026), for the
// │ scorecard's Save % line: saves ÷ (saves + cancels), where saves are
// │ RevHawk's qualified save records and cancels are the FieldRoutes
// │ subscriptions that rep cancelled. Isaac checked November's numbers
// │ against RevHawk before this was wired in.
// │
// │ Reads the RevHawk mirror in BigQuery (functions/fetchSaveRates.sql) for
// │ this month and the two before it, and writes app_settings.save_rates
// │ (functions/saveRates.js has the shape). The app turns the rate into a
// │ score with the same zones as close rate. A lead can still override the
// │ rate on a scorecard; this job never touches scorecards.
// └─────────────────────────────────────────────────────────────────────────
import { job } from '../../../runtime/job.js';
import { sql, getAccessToken, queryObjects } from '../../../config/bigquery.js';
import { shapeSaveRates } from '../functions/saveRates.js';

const SAVE_SQL = sql(import.meta.url, '../functions/fetchSaveRates');

export default job('loyalty-save-rates', {
  schedule: '41 */3 * * *',   // every 3 hours — saves and cancels land with the RevHawk sync; a scorecard does not need it faster
  description: 'Loyalty save rate per rep per month (RevHawk saves ÷ saves + FieldRoutes cancels) → app_settings.save_rates (scorecards)',
  timeoutMinutes: 10,
  onFail: 'Scorecards keep the last save rates saved; a lead can type the rate on the scorecard meanwhile.',
}, async (ctx) => {
  const { supabase } = ctx;
  const now = new Date(ctx.now);
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1)).toISOString().slice(0, 10);
  await ctx.stage('reading saves and cancels');
  const token = await getAccessToken();
  const rows = await queryObjects(token, SAVE_SQL, { start });
  const value = shapeSaveRates(rows, now.toISOString());
  const counts = { months: Object.keys(value.months).length, reps: Object.values(value.months).reduce((n, m) => n + Object.keys(m.reps).length, 0), skipped: value.skipped.length, start };
  if (value.skipped.length) ctx.log.warn('save rates: ' + value.skipped.length + ' rep-month row(s) left out — the RevHawk user could not be matched to a FieldRoutes employee with confidence');
  if (ctx.dryRun) { await ctx.publish('pay/loyalty-save-rates.json', Buffer.from(JSON.stringify(value, null, 1))); return counts; }
  // Months older than the three pulled stay as they were last written.
  await ctx.stage('writing');
  const { data: cur } = await supabase.from('app_settings').select('value').eq('key', 'save_rates').maybeSingle();
  const prev = (cur && cur.value && cur.value.months) || {};
  value.months = Object.assign({}, prev, value.months);
  const { error } = await supabase.from('app_settings').upsert({ key: 'save_rates', value }, { onConflict: 'key' });
  if (error) throw new Error('app_settings.save_rates write failed: ' + error.message);
  return counts;
});
