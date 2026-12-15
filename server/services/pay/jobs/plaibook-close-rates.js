// ┌─ plaibook-close-rates ───────────────────────────────────────────────────
// │ Close rates from Plaibook, hourly (per Isaac, Nov 7): each Inside Sales
// │ rep's close rate as Plaibook's Sales team page shows it (sold ÷ qualified),
// │ plus the three lists behind it for the TV drill — Closed · Qualified, not
// │ closed · Unqualified — written to app_settings.close_rates, which the pay
// │ stub, the close-rate bonus and the TV leaderboard read (app/src/pay/
// │ close-rates.js). A rep with no Plaibook seat gets no row: No Close Rate.
// │
// │ Window: app_settings.close_rates.window.mode — '90d' (default, trailing
// │ 90 days) or 'quarter' (the current quarter to date, the backend run's
// │ window). Closed rows carry the FieldRoutes plan when the lead's phone
// │ matches a subscription in the crm_subscriptions mirror.
// │ Needs PLAIBOOK_MCP_URL + PLAIBOOK_MCP_TOKEN; without them the job logs
// │ "not configured" and leaves the last rows in place.
// │
// │ TV Display (per Isaac, Nov 11): the board's close rate follows the board's
// │ own date range, and tapping it drills into Plaibook's three lists for THAT
// │ range. So the same pull runs once per TV range (today … this year, on the
// │ board's Mountain calendar — functions/tvWindows.js) and lands in a second
// │ key, app_settings.close_rates_tv, which only the board reads; the pay
// │ window above stays in close_rates, untouched. Lists are capped per column
// │ (the count is kept) so the year window stays a sane row size.
// └─────────────────────────────────────────────────────────────────────────
import { job } from '../../../runtime/job.js';
import { PlaibookMcp, parseAggregateKpis, parseAgentStatsRates, parseListCounts, parseSaleRows, replyCut } from '../functions/plaibookMcp.js';
import { tvWindows, localParts, BOARD_TZ, riddtopiaWindow, addDaysIso } from '../functions/tvWindows.js';
import { pullPlaibookCalls } from '../functions/plaibookCalls.js';

const LIST_CAP = 200;   // rows per drill column per rep per window — Plaibook's `list` returns at most 200; the count beside it is the full number

// Nov 30 2026: Plaibook's MCP tools changed (query_sales_kpis / query_opportunities are gone). The same two pulls
// are now `aggregate` (the Sales cards' own figures, grouped by rep) and `list` (the sales behind them):
//   close rate = Plaibook's close_rate figure, read as its own fraction "53.8% (107/199)" → rate, sold, qualified
//   Closed               = sales with the `sold` fact, dated by the day they sold (resultDate)
//   Qualified, not closed = `qualifiedNotSold`, dated by the day the lead arrived
//   Unqualified           = `unqualified`, dated by the day the lead arrived
// all three on the Sales pages only (`onSalesPages`), for the rep Plaibook credits the sale to.
const FIGURES = { closeRate: { figure: 'close_rate' }, sold: { figure: 'deals_won' }, revenue: { figure: 'total_revenue' }, opportunities: { figure: 'total_opportunities' }, qualified: { figure: 'qualified_leads' } };
const LIST_FIELDS = ['id', 'rep', 'status', 'customer', 'customerPhone', 'arrived', 'soldDate', 'serviceLine', 'value', 'closureReason', 'notSoldReason', 'unqualifiedReason'];
const LISTS = [['closed', 'sold', 'resultDate'], ['qualified_not_closed', 'qualifiedNotSold', 'arrived'], ['unqualified', 'unqualified', 'arrived']];

const iso = (d) => d.toISOString().slice(0, 10);
const digits = (p) => String(p || '').replace(/\D/g, '').replace(/^1(\d{10})$/, '$1');

export default job('plaibook-close-rates', {
  schedule: '17 * * * *',   // hourly — Plaibook's own close rate refreshes about hourly (per Isaac)
  description: 'Close rates + drill lists from Plaibook → app_settings.close_rates (pay stub, bonus tier, TV leaderboard)',
  timeoutMinutes: 25,   // 7 TV ranges × reps × 3 lists on top of the pay window (Nov 11)
  onFail: 'The stub and TV keep the last close rates saved; nothing is paid on a stale rate until this recovers.',
}, async (ctx) => {
  const { supabase } = ctx;
  if (!ctx.env.PLAIBOOK_MCP_URL || !ctx.env.PLAIBOOK_MCP_TOKEN) { ctx.log.warn('Plaibook not configured (PLAIBOOK_MCP_URL / PLAIBOOK_MCP_TOKEN) — nothing pulled'); return { configured: false }; }
  const { data: cur } = await supabase.from('app_settings').select('value').eq('key', 'close_rates').maybeSingle();
  const prev = (cur && cur.value) || {};
  // Backend goes monthly on Jan 1 2027 (per Isaac, Nov 23): from then on the pay window is the LAST FULL calendar
  // month — the month the next monthly backend run pays (February's run pays January locks on January's rate).
  const monthly = iso(new Date(ctx.now)) >= '2027-01-01';
  const mode = monthly ? 'month' : String((prev.window && prev.window.mode) || '90d');
  let end = new Date(ctx.now);
  let start = mode === 'quarter' ? new Date(Date.UTC(end.getUTCFullYear(), Math.floor(end.getUTCMonth() / 3) * 3, 1)) : new Date(end.getTime() - 90 * 86400000);
  if (mode === 'month') { start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 1, 1)); end = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)); }
  const window = { mode, start: iso(start), end: iso(end), label: (mode === 'month' ? start.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : mode === 'quarter' ? 'Q' + (Math.floor(end.getUTCMonth() / 3) + 1) + ' to date' : 'last 90 days') + ' · ' + iso(start) + ' → ' + iso(end) };

  await ctx.stage('rates');
  const mcp = new PlaibookMcp({ url: ctx.env.PLAIBOOK_MCP_URL, token: ctx.env.PLAIBOOK_MCP_TOKEN });
  // Dec 6 2026: `aggregate` gives the close rate as a whole percent now, with no fraction. The reps and their revenue
  // still come from it (it reads the Sales role's reps, as the Sales page does); each rep's exact close rate (its
  // numerator ÷ denominator) is laid over it from the Rep Performance leaderboard report. If that report cannot be
  // read, the whole-percent rates stand, marked `rounded`, and the job says so instead of failing.
  let roundedRows = 0;
  const exactFor = async (win) => { try { return parseAgentStatsRates(await mcp.call('read_report', { report: 'callAnalytics.getAgentStats', input: { startDate: win.start, endDate: win.end } })); }
    catch (e) { ctx.log.warn('exact close rates ' + win.start + ' → ' + win.end + ' not read; whole-percent rates kept: ' + String(e && e.message).slice(0, 200)); return {}; } };
  const aggFor = async (win, grouped) => parseAggregateKpis(await mcp.call('aggregate', Object.assign({ record: 'sale', measures: FIGURES, window: { start: win.start, end: win.end } }, grouped ? { groupBy: ['rep'] } : {})));
  const kpisFor = async (win, grouped) => {
    const rows = await aggFor(win, true), ex = rows.length ? await exactFor(win) : {};
    for (const r of rows) { const e = ex[r.name.trim().toLowerCase()]; if (e) { r.rate = e.rate; r.sold = e.sold; r.qualified = e.qualified; delete r.rounded; } else if (r.rounded) roundedRows++; }
    if (grouped) return rows;
    // The team (the Marketing tile's month): revenue and opportunities are the Sales cards' own totals; the close rate is
    // the reps' fractions added up, which is the team figure the card rounds (November: 370/911 = 40.6% beside "41%").
    const team = (await aggFor(win, false))[0] || null; if (!team) return [];
    const exact = rows.filter(r => !r.rounded && r.qualified > 0);
    if (exact.length && !rows.some(r => r.rounded)) { const a = exact.reduce((t, r) => t + r.sold, 0), b = exact.reduce((t, r) => t + r.qualified, 0); team.rate = Math.round(a / b * 1000) / 1000; team.sold = a; team.qualified = b; delete team.rounded; }
    else if (team.rounded) roundedRows++;
    // The reps behind the team figure ride along (per Isaac, Dec 14 2026: close rate by rep on Marketing \u2192 By rep), exact rows only.
    team.reps = exact.map(r => ({ name: r.name, sold: r.sold, qualified: r.qualified }));
    return [team];
  };
  const countsFor = async (win) => { try { return parseListCounts(await mcp.call('aggregate', { record: 'sale', groupBy: ['rep'], where: [{ fact: 'onSalesPages' }], measures: { qnc: { countWhere: [{ fact: 'qualifiedNotSold' }] }, unq: { countWhere: [{ fact: 'unqualified' }] } }, window: { start: win.start, end: win.end, on: 'arrived' } })); } catch (e) { ctx.log.warn('list counts (' + win.label + ') skipped: ' + (e && e.message)); return {}; } };
  const reps = await kpisFor(window, true);
  if (!reps.length) throw new Error('Plaibook returned no per-rep close rates for ' + window.label);

  // FieldRoutes plan by customer phone (closed rows show the plan, not Plaibook's service line).
  await ctx.stage('plans');
  const planByPhone = new Map();
  try {
    const { data: subs } = await supabase.from('crm_subscriptions').select('phone, subscription, sold_date').gte('sold_date', window.start).not('phone', 'is', null).limit(20000);
    for (const s of (subs || [])) { const k = digits(s.phone); if (k && !planByPhone.has(k)) planByPhone.set(k, s.subscription); }
  } catch (e) { ctx.log.warn('crm_subscriptions plan lookup skipped: ' + (e && e.message)); }
  const planOf = (x) => planByPhone.get(digits(x.phone)) || null;

  // One rep's three drill lists for a window: Closed · Qualified, not closed · Unqualified (Plaibook's own outcomes).
  const listsFor = async (r, win, cap, counts) => {
    const row = { name: r.name, rate: r.rate, sold: r.sold, qualified: r.qualified, revenue: r.revenue || 0 }; if (r.rounded) row.rounded = true;
    const full = (counts || {})[r.name.trim().toLowerCase()] || {};
    for (const [kind, fact, on] of LISTS) {
      try {
        const p = await mcp.call('list', { record: 'sale', fields: LIST_FIELDS, where: [{ fact: 'onSalesPages' }, { fact }, { field: 'rep', is: r.name }], window: { start: win.start, end: win.end, on }, limit: LIST_CAP });
        const rows = parseSaleRows(p, kind, planOf);
        row[kind] = cap ? rows.slice(0, cap) : rows;
        // The full count: the Sales card's own number for closed, Plaibook's count for the other two; never under what is listed.
        const known = kind === 'closed' ? r.deals : kind === 'qualified_not_closed' ? full.qnc : full.unq;
        row[kind + '_n'] = Math.max(Number(known) || 0, rows.length);
        if (replyCut(p) && !(Number(known) > rows.length)) row[kind + '_more'] = true;   // cut at the limit and no count to say by how much
      } catch (e) { ctx.log.warn(r.name + ' ' + kind + ' (' + win.label + ') list skipped: ' + (e && e.message)); }
    }
    return row;
  };

  await ctx.stage('lists');
  const out = {};
  const payCounts = await countsFor(window);
  for (const r of reps) out[r.name.trim().toLowerCase()] = await listsFor(r, window, 0, payCounts);
  const next = { source: 'plaibook', window, pulled_at: ctx.now.toISOString(), aliases: prev.aliases || {}, reps: out };

  // The TV's ranges, each its own block: rates + capped lists. A rep with a seat but nothing in the range still gets a row (0 / 0).
  await ctx.stage('tv');
  const seats = reps.map(r => r.name);
  const tv = { source: 'plaibook', tz: BOARD_TZ, pulled_at: ctx.now.toISOString(), aliases: prev.aliases || {}, seats, windows: {} };
  let tvLists = 0;
  for (const win of tvWindows(ctx.now)) {
    const block = { id: win.id, start: win.start, end: win.end, label: win.label, reps: {} };
    try {
      const rows = await kpisFor(win, true), winCounts = await countsFor(win);
      for (const name of seats) {
        const r = rows.find(x => x.name.trim().toLowerCase() === name.trim().toLowerCase());
        const key = name.trim().toLowerCase();
        if (!r) { block.reps[key] = { name, rate: null, sold: 0, qualified: 0, revenue: 0, closed: [], qualified_not_closed: [], unqualified: [], closed_n: 0, qualified_not_closed_n: 0, unqualified_n: 0 }; continue; }
        block.reps[key] = await listsFor(r, win, LIST_CAP, winCounts);
        tvLists += 3;
      }
    } catch (e) { ctx.log.warn('TV window ' + win.label + ' skipped: ' + (e && e.message)); block.error = String(e && e.message || e).slice(0, 200); }
    tv.windows[win.id] = block;
  }

  // Department close rate by month (per Isaac, Nov 11 — the Marketing → Metrics tile): Plaibook's team-level
  // sold ÷ qualified for each of the last 13 calendar months (board calendar), one call per month, tiny row.
  await ctx.stage('months');
  const dept = { source: 'plaibook', tz: BOARD_TZ, pulled_at: ctx.now.toISOString(), months: {} };
  const { y: ly, m: lm } = localParts(ctx.now);
  for (let i = 12; i >= 0; i--) {
    const d = new Date(Date.UTC(ly, lm - i, 1)); const y = d.getUTCFullYear(), m = d.getUTCMonth();
    const ym = y + '-' + String(m + 1).padStart(2, '0');
    const start = ym + '-01', end = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(new Date(Date.UTC(y, m + 1, 0)).getUTCDate()).padStart(2, '0');
    try {
      const row = (await kpisFor({ start, end }, false))[0] || null;
      if (row) dept.months[ym] = { ...(row.rounded ? { rounded: true } : {}), rate: row.rate, sold: row.sold, qualified: row.qualified, opportunities: row.opportunities || null, revenue: row.revenue || null, start, end,
        ...(Array.isArray(row.reps) && row.reps.length ? { reps: Object.fromEntries(row.reps.map(r => [String(r.name || '').trim().toLowerCase(), { name: r.name, sold: r.sold, qualified: r.qualified }])) } : {}) };
    } catch (e) { ctx.log.warn('dept close rate ' + ym + ' skipped: ' + (e && e.message)); }
  }

  // RIDDTOPIA, Inside Sales (per Isaac, Dec 15 2026: "swap riddtopia to a close rate competition just like loyalty is a
  // save rate competition"): the TEAM close rate over the competition's two weeks, with each rep's sold / qualified,
  // the same team figure as the months above. Pulled from the first day through the trailing week after it ends
  // (late-arriving outcomes still land); after that the last pull is carried forward untouched, so the result stays.
  await ctx.stage('comps');
  try {
    const { data: pd } = await supabase.from('app_settings').select('value').eq('key', 'close_rates_dept').maybeSingle();
    dept.comps = Object.assign({}, (pd && pd.value && pd.value.comps) || {});
    const { d: ld } = localParts(ctx.now);
    const today = ly + '-' + String(lm + 1).padStart(2, '0') + '-' + String(ld).padStart(2, '0');
    const w = riddtopiaWindow(ly);
    if (today >= w.start && today <= addDaysIso(w.end, 7)) {
      const through = today < w.end ? today : w.end;
      const row = (await kpisFor({ start: w.start, end: through }, false))[0] || null;
      if (row) dept.comps.riddtopia = { start: w.start, end: w.end, through, ...(row.rounded ? { rounded: true } : {}), rate: row.rate, sold: row.sold, qualified: row.qualified,
        reps: Object.fromEntries((row.reps || []).map(r => [String(r.name || '').trim().toLowerCase(), { name: r.name, sold: r.sold, qualified: r.qualified }])) };
    }
  } catch (e) { ctx.log.warn('RIDDTOPIA close rate skipped: ' + (e && e.message)); }

  if (ctx.dryRun) {
    await ctx.publish('pay/plaibook-close-rates-dept.json', Buffer.from(JSON.stringify(dept, null, 1)));
    await ctx.publish('pay/plaibook-close-rates.json', Buffer.from(JSON.stringify(next, null, 1)));
    await ctx.publish('pay/plaibook-close-rates-tv.json', Buffer.from(JSON.stringify(tv, null, 1)));
    return { reps: reps.length, window: window.label, tvWindows: Object.keys(tv.windows).length };
  }
  await ctx.stage('writing');
  const { error } = await supabase.from('app_settings').upsert({ key: 'close_rates', value: next }, { onConflict: 'key' });
  if (error) throw new Error('app_settings.close_rates write failed: ' + error.message);
  const { error: e2 } = await supabase.from('app_settings').upsert({ key: 'close_rates_tv', value: tv }, { onConflict: 'key' });
  if (e2) throw new Error('app_settings.close_rates_tv write failed: ' + e2.message);
  const { error: e3 } = await supabase.from('app_settings').upsert({ key: 'close_rates_dept', value: dept }, { onConflict: 'key' });
  if (e3) throw new Error('app_settings.close_rates_dept write failed: ' + e3.message);
  // Calls (per Isaac, Dec 6 — Marketing → Calls): answered / missed by source and queue, speed to first response,
  // Plaibook's lead-source funnel. Rides this job so it needs no schedule of its own, and runs AFTER the close rates
  // are saved: nothing here can fail them.
  let calls = 'skipped';
  try {
    await ctx.stage('calls');
    const { data: pc } = await supabase.from('app_settings').select('value').eq('key', 'plaibook_calls').maybeSingle();
    const value = await pullPlaibookCalls(mcp, ctx.now, (pc && pc.value) || null, ctx.log);
    const got = Object.values(value.months).filter(M => M.sources && M.sources.length).length;
    if (!got) calls = 'no call rows read' + (value.errors.length ? ' (' + value.errors.length + ' errors)' : '');
    else { const { error: e4 } = await supabase.from('app_settings').upsert({ key: 'plaibook_calls', value }, { onConflict: 'key' });
      calls = e4 ? 'write failed: ' + e4.message : got + ' months' + (value.errors.length ? ', ' + value.errors.length + ' reads failed' : ''); }
  } catch (e) { calls = 'failed: ' + String(e && e.message || e).slice(0, 160); ctx.log.warn('plaibook calls: ' + calls); }
  return { calls, reps: reps.length, roundedRates: roundedRows, window: window.label, tvWindows: Object.keys(tv.windows).length, deptMonths: Object.keys(dept.months).length, lists: Object.values(out).reduce((a, r) => a + ((r.closed || []).length + (r.qualified_not_closed || []).length + (r.unqualified || []).length), 0) + tvLists };
});
