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
// │
// │ Also writes save_rates.days: saves, saved ARR and cancels per rep per day,
// │ in and out of contract (functions/fetchSaveDays.sql), which Loyalty's
// │ 10 Days of RIDDMAS board reads (per Isaac, Dec 9 2026).
// └─────────────────────────────────────────────────────────────────────────
import { job } from '../../../runtime/job.js';
import { sql, getAccessToken, queryObjects } from '../../../config/bigquery.js';
import { shapeSaveRates, shapeSaveDays, shapeSaveRetention } from '../functions/saveRates.js';

const SAVE_SQL = sql(import.meta.url, '../functions/fetchSaveRates');
const RET_SQL = sql(import.meta.url, '../functions/fetchSaveRetention');   // 90-day retention of saves, per rep per save month (Loyalty Indicators, Dec 17 2026)
const DAYS_SQL = sql(import.meta.url, '../functions/fetchSaveDays');   // saves and cancels by day (Loyalty's RIDDMAS, Dec 9 2026)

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
  // Saves and cancels by day, for the last 21 days (a two-week competition and its trailing week); 400 days are kept.
  await ctx.stage('reading saves and cancels by day');
  const iso = (d) => d.toISOString().slice(0, 10);
  // Loyalty Royalty (per Isaac, Dec 16 2026) adds up saved ARR over the whole calendar year, so the days are kept for
  // 400 days, and the first run after this change (days_since not yet at Jan 1) reads from Jan 1 to backfill the year.
  const { data: cur0 } = await supabase.from('app_settings').select('value').eq('key', 'save_rates').maybeSingle();
  const yearStart = now.getUTCFullYear() + '-01-01', since0 = cur0 && cur0.value && cur0.value.days_since, backfill = !since0 || since0 > yearStart;
  let daysFrom = iso(new Date(now.getTime() - 21 * 864e5)); const keepFrom = iso(new Date(now.getTime() - 400 * 864e5));
  let dstart = start;
  if (backfill) { daysFrom = yearStart; if (yearStart < dstart) dstart = yearStart; }
  const dayRows = await queryObjects(token, DAYS_SQL, { start: dstart, days_from: daysFrom });
  // 90-day retention: saves from the last five calendar months whose 90 days have passed (a scorecard reads the save month three months back).
  await ctx.stage('reading 90-day retention');
  const retFrom = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)));
  const retRows = await queryObjects(token, RET_SQL, { start: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 8, 1))), cohort_from: retFrom });
  const counts = { months: Object.keys(value.months).length, reps: Object.values(value.months).reduce((n, m) => n + Object.keys(m.reps).length, 0), skipped: value.skipped.length, start };
  if (value.skipped.length) ctx.log.warn('save rates: ' + value.skipped.length + ' rep-month row(s) left out — the RevHawk user could not be matched to a FieldRoutes employee with confidence');
  if (ctx.dryRun) { value.days = shapeSaveDays(dayRows, {}, keepFrom).days; value.retention = shapeSaveRetention(retRows, {}).retention;
 await ctx.publish('pay/loyalty-save-rates.json', Buffer.from(JSON.stringify(value, null, 1))); return counts; }
  // Months older than the three pulled stay as they were last written.
  await ctx.stage('writing');
  const { data: cur } = await supabase.from('app_settings').select('value').eq('key', 'save_rates').maybeSingle();
  const prev = (cur && cur.value && cur.value.months) || {};
  value.months = Object.assign({}, prev, value.months);
  const DY = shapeSaveDays(dayRows, (cur && cur.value && cur.value.days) || {}, keepFrom);
  value.days = DY.days; counts.days = Object.keys(DY.days).length;
  const RT = shapeSaveRetention(retRows, (cur && cur.value && cur.value.retention) || {}); value.retention = RT.retention; counts.retention = Object.keys(RT.retention).length;
  if (RT.skipped.length) ctx.log.warn('save retention: ' + RT.skipped.length + ' rep-month row(s) left out (weak RevHawk user match)');
  value.days_since = backfill ? yearStart : since0; counts.backfill = backfill;
  if (DY.skipped.length) ctx.log.warn('save days: ' + DY.skipped.length + ' rep-day row(s) had their saves left out (weak RevHawk user match)');
  const { error } = await supabase.from('app_settings').upsert({ key: 'save_rates', value }, { onConflict: 'key' });
  if (error) throw new Error('app_settings.save_rates write failed: ' + error.message);
  return counts;
});
