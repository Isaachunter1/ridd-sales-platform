// ┌─ rep-eod ────────────────────────────────────────────────────────────────
// │ Daily DM (Dec 16 2026, per Isaac; was the Nov 18 end-of-day report). Each department gets its own metrics:
// │ Loyalty reps get save rate, saves, saved ARR and cancels (save job rows). Every Inside Sales / office
// │ rep with a Slack ID gets the seven scorecard indicators — Avg initial, Avg recurring, ACV, Multi-year %, Rec
// │ mix, Signed agreement, Auto Pay % — today and month to date, coloured by the scorecard's own bands. Optional
// │ team roll-up to a channel webhook.
// │
// │ Runs hourly. A rep's DM goes out once per day, on the first run at or after the END OF THEIR SHIFT on the
// │ Calendar (calendar_store.data.shifts; Mountain time; the latest shift end that day). No shift that day (or a
// │ company holiday not marked holiday_ok) = no DM. app_settings.eod_report_state remembers who was sent today,
// │ so a redeploy or a second kick never double-DMs. ?force=1 (Settings "Send to everyone now") sends to
// │ everyone regardless of shifts; ?preview=<profile id> DMs only that person.
// │
// │ Reads: reporting/indicators/latest.json.gz (rawSales), profiles, calendar_store, sales + sources (signed
// │ agreement only), fieldroutes_employees, reporting_source_config, app_settings close_rates_tv + pay_settings.
// │ Sends with SLACK_BOT_TOKEN (chat:write + im:write) to profiles.slack_member_id, falling back to the
// │ admin-entered slack_user_id. Respects slack_notify = false and the per-department switches pay_settings.slack_types.office (Inside Sales) / .loyalty.
// └─────────────────────────────────────────────────────────────────────────
import zlib from 'node:zlib';
import { job } from '../../../runtime/job.js';
import { localParts, BOARD_TZ } from '../../pay/functions/tvWindows.js';
import { EOD_DEFAULTS, LOYALTY_ROLES, buildRepEod, buildLoyaltyEod, renderEodBlocks, renderLoyaltyBlocks, renderTeamBlocks, isCompanyHoliday, eodWindows, signedRowsFor } from '../functions/eodReport.js';

const OFFICE_ROLES = new Set(['rep_office', 'rep_office_lead', 'rep_loyalty', 'rep_loyalty_lead', 'office_staff', 'creative_director']);

async function slackPost(token, body) {
  const r = await fetch('https://slack.com/api/chat.postMessage', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error('Slack: ' + (j.error || ('HTTP ' + r.status)));
  return j;
}

// The whole FieldRoutes roster, a page at a time (Dec 10 2026). Supabase returns at most 1,000 rows per request and the
// roster passed 1,000 people, so one plain select silently dropped everyone after that (Jackson Brooks among them):
// their add-ons and sales came in with no rep. Reads until a page comes back short.
async function rosterAll(supabase, cols) {
  const out = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await supabase.from('fieldroutes_employees').select(cols).order('employee_id', { ascending: true }).range(from, from + 999);
    if (error) return { data: out.length ? out : null, error };
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { data: out, error: null };
}
export async function loadEodInputs(supabase) {
  const [{ data: profs }, { data: roster }, { data: srcCfg }, { data: settings }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, role, is_active, fieldroutes_employee_id, annual_revenue_goal, year_goals, slack_member_id, slack_user_id, slack_notify'),
    rosterAll(supabase, 'employee_id, employee_ids, fname, lname, type_label'),
    supabase.from('reporting_source_config').select('source, revenue_class'),
    supabase.from('app_settings').select('key, value').in('key', ['pay_settings', 'close_rates_tv', 'eod_report_state', 'save_rates']),
  ]);
  const byKey = Object.fromEntries((settings || []).map(r => [r.key, r.value || {}]));
  const pay = byKey.pay_settings || {};
  const cfg = Object.assign({}, EOD_DEFAULTS, pay.eod_report || {});
  const slackTypes = Object.assign({ office: true, loyalty: true }, pay.slack_types || {});
  const renewalSources = new Set((srcCfg || []).filter(r => r && r.revenue_class === 'renewal').map(r => String(r.source).trim()));
  // Calendar shifts (who works when) and, for the Signed agreement line only, this month's sales + source names.
  let shifts = [];
  try { const { data: cal } = await supabase.from('calendar_store').select('data').eq('id', 1).maybeSingle(); shifts = (cal && cal.data && Array.isArray(cal.data.shifts)) ? cal.data.shifts : []; } catch (e) { shifts = []; }
  let salesMonth = null, sourceNameById = new Map();
  try {
    const mo = new Date(Date.now() - 36 * 86400000).toISOString().slice(0, 10);   // covers the month to date; windows are cut by day below
    const [{ data: sr, error: se }, { data: so }] = await Promise.all([
      supabase.from('sales').select('rep_id, sold_date, audit_status, sale_kind, source_id, crm_contract_state').gte('sold_date', mo).limit(20000),
      supabase.from('sources').select('id, name'),
    ]);
    if (!se) { salesMonth = sr || []; sourceNameById = new Map((so || []).map(x => [x.id, x.name])); }
  } catch (e) { salesMonth = null; }
  const { data: blob, error } = await supabase.storage.from('reporting').download('indicators/latest.json.gz');
  if (error) throw new Error('indicators/latest.json.gz: ' + error.message);
  const payload = JSON.parse(zlib.gunzipSync(Buffer.from(await blob.arrayBuffer())).toString('utf8'));
  const rawSales = Array.isArray(payload.rawSales) ? payload.rawSales : [];
  const rosterByMaster = new Map((roster || []).map(e => [String(e.employee_id), e]));
  const rosterByAny = new Map(); for (const e of roster || []) for (const x of String(e.employee_ids || e.employee_id || '').split(',')) if (x.trim()) rosterByAny.set(x.trim(), e);
  const rosterFor = (p) => { const id = String(p.fieldroutes_employee_id || '').trim(); return (id && (rosterByMaster.get(id) || rosterByAny.get(id))) || null; };
  return { shifts, salesMonth, sourceNameById, profiles: profs || [], rosterFor, renewalSources, rawSales, uploadedAt: payload.uploadedAt || null, closeTv: byKey.close_rates_tv || null, saveRates: byKey.save_rates || null, cfg, slackTypes, state: byKey.eod_report_state || {} };
}

export default job('rep-eod', {
  schedule: '3 * * * *',   // hourly; the send hour is a setting, so the gate lives in the job (DECISIONS 2026-10-20: wall-clock gates stay inside the job)
  description: 'Daily indicators Slack DM to each Inside Sales / Loyalty rep at the end of their Calendar shift: the seven scorecard indicators, today and month to date',
  heartbeat: 'indicators/rep-eod-heartbeat.json',
  onFail: 'Reps did not get today’s indicators DM; the numbers are still on their scorecard and the TV board.',
}, async (ctx) => {
  const { supabase, now } = ctx;
  const opt = ctx.params || {};
  const force = String(opt.force || '') === '1', preview = String(opt.preview || '').trim();
  const { profiles, rosterFor, renewalSources, rawSales, uploadedAt, closeTv, cfg, slackTypes, state, shifts, salesMonth, sourceNameById, saveRates } = await loadEodInputs(supabase);
  const { y, m, d } = localParts(now, BOARD_TZ);
  const todayIso = eodWindows(now).today.end;
  const nowMin = (() => { const f = new Intl.DateTimeFormat('en-US', { timeZone: BOARD_TZ, hour: 'numeric', minute: 'numeric', hour12: false, hourCycle: 'h23' }).formatToParts(now); const g = (t) => Number((f.find(x => x.type === t) || {}).value) || 0; return g('hour') * 60 + g('minute'); })();

  if (!preview && !force && !cfg.enabled) return { skipped: 'daily indicators are off (Settings → Notifications)' };
  if (!ctx.env.SLACK_BOT_TOKEN) return { skipped: 'SLACK_BOT_TOKEN not set on the server — nothing sent', configured: false };

  // Who gets one: active office-staff roles with a Slack ID who have not opted out — or just the preview target.
  // The latest shift end on the Calendar for this rep today, in minutes after midnight Mountain; null = no shift today.
  const hm = (t) => { const [h, m] = String(t || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
  const shiftEnd = (id) => { let end = null; for (const sh of shifts) { if (!sh || sh.rep_id !== id || sh.date !== todayIso) continue; if (isCompanyHoliday(todayIso) && !sh.holiday_ok) continue; const e = hm(sh.end || sh.slot_end || sh.start || sh.slot_start); if (e != null && (end == null || e > end)) end = e; } return end; };
  const doneToday = new Set((state.sent_day === todayIso && Array.isArray(state.sent_ids)) ? state.sent_ids : []);
  const sid = (p) => (p.slack_member_id || p.slack_user_id || '').trim();
  const isLoy = (p) => LOYALTY_ROLES.has(String(p.role));
  const deptOn = (p) => isLoy(p) ? slackTypes.loyalty !== false : slackTypes.office !== false;   // per-department switches (Settings → Notifications)
  let targets = profiles.filter(p => p.is_active !== false && OFFICE_ROLES.has(String(p.role)) && sid(p) && p.slack_notify !== false && (preview || deptOn(p)));
  if (preview) targets = profiles.filter(p => p.id === preview);
  else if (!force) targets = targets.filter(p => { const e = shiftEnd(p.id); return e != null && nowMin >= e && !doneToday.has(p.id); });
  if (!targets.length) return { skipped: preview ? 'preview target has no Slack ID' : force ? 'no office reps with a Slack ID' : 'nobody due: no shift has ended yet today, or everyone with a shift is already sent', uploadedAt };

  await ctx.stage('building');
  const buildFor = (p) => isLoy(p) ? buildLoyaltyEod({ prof: p, saveRates, now }) : buildRepEod({ prof: p, rosterRow: rosterFor(p), rawSales, closeTv, renewalSources, now, cfg, signedRows: salesMonth ? signedRowsFor(salesMonth, p.id, sourceNameById, renewalSources) : null });
  const built = targets.map(p => ({ p, m: buildFor(p) }));

  await ctx.stage('sending');
  let sent = 0, failed = 0; const errors = []; const sentIds = [];
  for (const { p, m } of built) {
    const to = sid(p); if (!to) { failed++; errors.push(p.full_name + ': no Slack ID'); continue; }
    const msg = isLoy(p) ? renderLoyaltyBlocks(m) : renderEodBlocks(m);
    if (ctx.dryRun) { ctx.log.info('dry run: would DM ' + p.full_name, { text: msg.text }); sent++; continue; }
    try { await slackPost(ctx.env.SLACK_BOT_TOKEN, { channel: to, text: msg.text, blocks: msg.blocks }); sent++; sentIds.push(p.id); }
    catch (e) { failed++; errors.push(p.full_name + ': ' + (e && e.message)); ctx.log.warn('DM failed for ' + p.full_name + ': ' + (e && e.message)); }
  }
  // Team roll-up to a channel, when one is configured: once a day, after the last rep with a shift today has been
  // sent (or on a manual send to everyone). Never for a single-person preview.
  let channel = false;
  if (!preview && cfg.channel_webhook && !ctx.dryRun && sent > 0) {
    const everyone = profiles.filter(p => p.is_active !== false && OFFICE_ROLES.has(String(p.role)) && sid(p) && p.slack_notify !== false && deptOn(p));
    const onShift = force ? everyone : everyone.filter(p => shiftEnd(p.id) != null);
    const sentSet = new Set([...doneToday, ...sentIds]);
    if (force || onShift.every(p => sentSet.has(p.id))) {
      try {
        const rolled = onShift.filter(p => !isLoy(p)).map(buildFor), rolledLoy = onShift.filter(isLoy).map(buildFor);
        const t = renderTeamBlocks(rolled, todayIso, rolledLoy); const r = await fetch(cfg.channel_webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t) }); channel = r.ok;
      } catch (e) { ctx.log.warn('channel roll-up failed: ' + (e && e.message)); }
    }
  }
  if (!preview && !ctx.dryRun) {
    const { error } = await supabase.from('app_settings').upsert({ key: 'eod_report_state', value: { last_sent_day: todayIso, sent_at: now.toISOString(), sent, failed, errors: errors.slice(0, 20), sent_day: todayIso, sent_ids: [...(state.sent_day === todayIso && Array.isArray(state.sent_ids) ? state.sent_ids : []), ...sentIds] } }, { onConflict: 'key' });
    if (error) ctx.log.warn('eod_report_state write failed: ' + error.message);
  }
  if (ctx.dryRun) await ctx.publish('slack/rep-eod-sample.json', Buffer.from(JSON.stringify(built.map(b => ({ name: b.p.full_name, metrics: b.m, slack: renderEodBlocks(b.m, cfg) })), null, 1)));
  return { day: todayIso, reps: targets.length, sent, failed, channel, dataAsOf: uploadedAt, preview: preview || undefined, errors: errors.length ? errors.slice(0, 5) : undefined };
});
