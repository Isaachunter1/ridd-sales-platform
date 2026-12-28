// ┌─ eodReport ──────────────────────────────────────────────────────────────
// │ The end-of-day rep report (per Isaac, Nov 18): what each Inside Sales /
// │ Loyalty rep sold today and how they are pacing, DM'd to them on Slack when
// │ the day closes. Pure: rows in, a metrics object and Slack blocks out — the
// │ job (jobs/rep-eod.js) does the reading and the sending.
// │
// │ Numbers follow the app, so a rep's DM and their Revenue Pacer agree:
// │  · sales = the indicators payload's rawSales (same rows the pacer reads),
// │    matched to the rep by FieldRoutes employee id (any of their branch ids,
// │    from fieldroutes_employees.employee_ids) and, failing that, by name;
// │  · revenue = contract value; subscriptions = rows;
// │  · ACV = revenue ÷ subscriptions with renewals and one-time services out
// │    (the TV board's rule); multi-year % = 18 mo+ ÷ (18 mo+ and 12 mo) with
// │    Sentricon and renewals out (the Indicators rule);
// │  · pacing = the annual goal spread over the rep's work days (Mon–Fri,
// │    company holidays off — indicators.js goalWorkDays/goalPlan, copied here),
// │    inside their selling window (profiles.year_goals.goal_start/goal_end);
// │  · close rate = Plaibook's sold ÷ qualified for the matching TV window
// │    (app_settings.close_rates_tv), with the pull time so a stale rate says so.
// │ Calendar: America/Denver — the office is in Salt Lake and the TV board
// │ already reads Mountain (functions/tvWindows.js).
// └─────────────────────────────────────────────────────────────────────────
import { localParts, BOARD_TZ } from '../../pay/functions/tvWindows.js';
import { repKey } from '../../pay/functions/saveRates.js';

export const EOD_DEFAULTS = {
  enabled: false,
  channel_webhook: '',      // optional: a team roll-up to a channel as well
};

// ── Calendar helpers (Mountain) ────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
const dayUTC = (y, m, d) => new Date(Date.UTC(y, m, d));   // a calendar day, timezone-free

// Company holidays — the same list as app/src/competitions/competitions.js (_companyHolidays).
const holidayCache = {};
function companyHolidays(year) {
  if (holidayCache[year]) return holidayCache[year];
  const nth = (month, weekday, n) => { const d = dayUTC(year, month, 1); let c = 0; for (;;) { if (d.getUTCDay() === weekday && ++c === n) return d; d.setUTCDate(d.getUTCDate() + 1); } };
  const last = (month, weekday) => { const d = dayUTC(year, month + 1, 0); while (d.getUTCDay() !== weekday) d.setUTCDate(d.getUTCDate() - 1); return d; };
  const observe = (d) => { const o = new Date(d); if (o.getUTCDay() === 6) o.setUTCDate(o.getUTCDate() - 1); else if (o.getUTCDay() === 0) o.setUTCDate(o.getUTCDate() + 1); return o; };
  const tg = nth(10, 4, 4), bf = new Date(tg); bf.setUTCDate(tg.getUTCDate() + 1);
  const list = [observe(dayUTC(year, 0, 1)), last(4, 1), observe(dayUTC(year, 6, 4)), nth(8, 1, 1), tg, bf, observe(dayUTC(year, 11, 24)), observe(dayUTC(year, 11, 25))];
  const map = {};
  for (let d of list) { let k = isoOf(d); while (map[k]) { const nd = new Date(d); nd.setUTCDate(nd.getUTCDate() - (nd.getUTCDay() === 1 ? 3 : 1)); d = nd; k = isoOf(d); } map[k] = true; }
  return (holidayCache[year] = map);
}
export function isCompanyHoliday(iso) { const y = Number(String(iso).slice(0, 4)); return !!(companyHolidays(y)[iso] || companyHolidays(y + 1)[iso]); }
export function isWorkDay(iso) {   // Office Staff rule: Mon–Fri, company holidays off
  const d = new Date(iso + 'T00:00:00Z'), w = d.getUTCDay();
  if (w === 0 || w === 6) return false;
  const y = d.getUTCFullYear();
  return !(companyHolidays(y)[iso] || companyHolidays(y + 1)[iso]);
}
export function workDays(a, b) {   // inclusive iso range
  let n = 0; const d = new Date(a + 'T00:00:00Z'), e = new Date(b + 'T00:00:00Z');
  while (d <= e) { if (isWorkDay(isoOf(d))) n++; d.setUTCDate(d.getUTCDate() + 1); }
  return n;
}

// The four windows for an instant on the Mountain calendar: today, Sun–Sat week to date, month to date, year to date.
export function eodWindows(now, tz = BOARD_TZ) {
  const { y, m, d, w } = localParts(now, tz);
  const today = isoOf(dayUTC(y, m, d));
  // start..end = what has happened (to date); periodEnd = where the goal period really ends (Sat, month end, Dec 31),
  // so "needed per day" counts the days still to come, not just the ones already gone.
  return {
    today: { id: 'today', start: today, end: today, periodEnd: today, label: 'Today' },
    week: { id: 'this_week', start: isoOf(dayUTC(y, m, d - w)), end: today, periodEnd: isoOf(dayUTC(y, m, d - w + 6)), label: 'This week' },
    month: { id: 'this_month', start: isoOf(dayUTC(y, m, 1)), end: today, periodEnd: isoOf(dayUTC(y, m + 1, 0)), label: 'This month' },
    year: { id: 'this_year', start: y + '-01-01', end: today, periodEnd: y + '-12-31', label: 'This year' },
  };
}

// rawSales dateSold is "MM/DD/YY[YY] ..." (the RevHawk mirror's stamp) → iso.
export function saleIso(s) {
  const p = String((s && s.dateSold) || '').split(' ')[0].split('/');
  if (p.length !== 3) return '';
  let [m, d, y] = p.map(Number); if (!m || !d || !y) return '';
  if (y < 100) y += 2000;
  return y + '-' + pad(m) + '-' + pad(d);
}

const isRenewal = (s, renewalSources) => renewalSources ? renewalSources.has(String(s.source || '').trim()) : /renewal|\bror\b/i.test(String(s.source || ''));
const isOneTime = (s) => (Number(s.contract) || 0) <= 1 && !/sentricon/i.test(String(s.subscription || '')) || /one[\s-]*time/i.test(String(s.subscription || ''));
const isSentricon = (s) => /sentricon/i.test(String(s.subscription || ''));
const sig = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

// The rep's own sales: by any of their FieldRoutes ids first, by name as the fallback (older rows carry no repId).
export function repSales(rawSales, prof, rosterRow) {
  const ids = new Set();
  if (prof && prof.fieldroutes_employee_id) ids.add(String(prof.fieldroutes_employee_id).trim());
  if (rosterRow) { ids.add(String(rosterRow.employee_id)); String(rosterRow.employee_ids || '').split(',').forEach(x => { const t = x.trim(); if (t) ids.add(t); }); }
  const nm = sig(prof && prof.full_name);
  return (rawSales || []).filter(s => (s.repId && ids.has(String(s.repId).trim())) || (!s.repId && nm && sig(s.rep) === nm));
}

// Goal share and plan for a window — indicators.js shareOf + goalPlan, inside the rep's selling window.
export function goalFor(prof, win, todayIso) {
  const annual = Number(prof && prof.annual_revenue_goal) || 0;
  if (!(annual > 0)) return null;
  const y = todayIso.slice(0, 4), yg = (prof && prof.year_goals) || {};
  const ok = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && String(v).slice(0, 4) === y;
  let ws = ok(yg.goal_start) ? yg.goal_start : y + '-01-01', we = ok(yg.goal_end) ? yg.goal_end : y + '-12-31';
  if (we < ws) we = ws;
  const total = workDays(ws, we); if (!total) return null;
  const pe = win.periodEnd || win.end;
  const cs = win.start > ws ? win.start : ws, ce = pe < we ? pe : we;   // the goal period clipped to the selling window
  if (cs > ce) return null;
  const inWin = workDays(cs, ce);
  const goal = annual * inWin / total;
  // Pace: work days already done (before today) ÷ the window's work days; need per remaining work day.
  const yesterday = isoOf(new Date(new Date(todayIso + 'T00:00:00Z').getTime() - 86400000));
  const done = todayIso <= cs ? 0 : workDays(cs, yesterday < ce ? yesterday : ce);
  const left = todayIso > ce ? 0 : workDays(todayIso < cs ? cs : todayIso, ce);
  return { annual, goal, total: inWin, done, left, sp: inWin ? done / inWin : 0 };
}

// ── Scorecard indicators (Dec 16 2026, per Isaac): the daily DM is the seven Indicators the scorecard scores, coloured by
// the scorecard's own bands. BANDS are copied from app indicators.js SCORECARD_INDICATOR_BANDS (same lines as the TV board).
export const INDICATOR_BANDS = [
  { key: 'avgInitial', label: 'Avg initial',      red: 80,  green: 100, unit: '$' },
  { key: 'avgMonthly', label: 'Avg recurring',    red: 60,  green: 70,  unit: '$' },
  { key: 'acv',        label: 'ACV',              red: 600, green: 700, unit: '$' },
  { key: 'multiPct',   label: 'Multi-year %',     red: 50,  green: 60,  unit: '%' },
  { key: 'recMix',     label: 'Rec mix',          red: 80,  green: 90,  unit: '%', strict: true },
  { key: 'signedPct',  label: 'Signed agreement', red: 100, green: 100, unit: '%' },
  { key: 'autoPayPct', label: 'Auto Pay %',       red: 100, green: 100, unit: '%' },
];
export function indicatorTone(b, v) {   // same rule as scorecardIndicatorTone
  if (v == null || !Number.isFinite(v)) return null;
  if (b.strict ? v > b.green : v >= b.green) return 'green';
  return v < b.red ? 'red' : 'yellow';
}
const isSixBrothers = (s) => /\b(6|six)\s*brothers\b/i.test(String((s && s.source) || ''));
// rows = the rep's sales in the window; signedRows = [{ signed: bool }] for the same window (null when unknown).
// Rules follow scorecardIndicatorStats: renewals and 6 Brothers out of every number; one-time services out of the plan averages.
export function indicatorStats(rows, renewalSources, signedRows) {
  const agentNR = (rows || []).filter(s => !isSixBrothers(s) && !isRenewal(s, renewalSources));
  const subsNR = agentNR.filter(s => !isOneTime(s));
  const mean = (xs, f) => xs.length ? xs.reduce((t, s) => t + (Number(f(s)) || 0), 0) / xs.length : null;
  const my = subsNR.filter(s => !isSentricon(s));
  const multi = my.filter(s => (Number(s.contract) || 0) >= 18).length, twelve = my.filter(s => Number(s.contract) === 12).length;
  const sg = Array.isArray(signedRows) ? signedRows : [];
  return {
    n: agentNR.length,
    avgInitial: mean(agentNR, s => s.initialPrice),
    avgMonthly: mean(subsNR, s => (Number(s.recurring) || 0) / 12),
    acv: mean(subsNR, s => s.contractValue),
    multiPct: (multi + twelve) ? multi / (multi + twelve) * 100 : null,
    recMix: agentNR.length ? subsNR.length / agentNR.length * 100 : null,
    signedPct: sg.length ? sg.filter(x => x.signed).length / sg.length * 100 : null,
    autoPayPct: agentNR.length ? agentNR.filter(s => s.autoPay && s.autoPay !== 'No').length / agentNR.length * 100 : null,
  };
}
// The rep's signed-agreement rows from the app's sales table: new sales only (renewals, upsells, 6 Brothers and
// cancelled / rejected rows out), one entry per sale with a known contract state.
export function signedRowsFor(salesRows, profId, sourceNameById, renewalSources) {
  const EXCL = new Set(['cancelled', 'nsf', 'not_payable', 'reschedule', 'rejected']);
  const out = [];
  for (const r of salesRows || []) {
    if (!r || r.rep_id !== profId || EXCL.has(r.audit_status) || r.sale_kind === 'upsell' || !r.crm_contract_state) continue;
    const src = String(sourceNameById.get(r.source_id) || '');
    if (isSixBrothers({ source: src }) || isRenewal({ source: src }, renewalSources)) continue;
    out.push({ day: String(r.sold_date || '').slice(0, 10), signed: String(r.crm_contract_state) === 'signed' });
  }
  return out;
}

// One rep's numbers for every window + the verdicts the DM colors.
export function buildRepEod({ prof, rosterRow, rawSales, closeTv, renewalSources, now, cfg, signedRows }) {
  const C = Object.assign({}, EOD_DEFAULTS, cfg || {});
  const W = eodWindows(now);
  const todayIso = W.today.end;
  const mine = repSales(rawSales, prof, rosterRow).map(s => Object.assign({ _d: saleIso(s) }, s)).filter(s => s._d);
  const out = { name: prof.full_name, date: todayIso, windows: {}, close_stale: null, close_pulled_at: closeTv && closeTv.pulled_at || null };
  const closeKey = String(prof.full_name || '').trim().toLowerCase();
  const closeAlias = closeTv && closeTv.aliases && closeTv.aliases[closeKey];
  for (const k of Object.keys(W)) {
    const win = W[k];
    const rows = mine.filter(s => s._d >= win.start && s._d <= win.end);
    const rev = rows.reduce((a, s) => a + (Number(s.contractValue) || 0), 0);
    const renew = rows.filter(s => isRenewal(s, renewalSources));
    const acvRows = rows.filter(s => !isRenewal(s, renewalSources) && !isOneTime(s));
    const acv = acvRows.length ? acvRows.reduce((a, s) => a + (Number(s.contractValue) || 0), 0) / acvRows.length : null;
    const myRows = rows.filter(s => !isSentricon(s) && !isRenewal(s, renewalSources));
    const multi = myRows.filter(s => (Number(s.contract) || 0) >= 18).length, twelve = myRows.filter(s => Number(s.contract) === 12).length;
    const my = (multi + twelve) ? multi / (multi + twelve) * 100 : null;
    const g = goalFor(prof, win, todayIso);
    let pace = null;
    if (g) {
      const expected = g.goal * (k === 'today' ? 1 : g.sp);   // today: the whole day's share once it's over
      const diff = rev - expected;
      pace = { goal: g.goal, expected, diff, pct: g.goal ? rev / g.goal * 100 : null, left: g.left, need: g.left > 0 && rev < g.goal ? (g.goal - rev) / g.left : 0, status: g.done === 0 && k !== 'today' ? 'start' : diff >= 0 ? 'ahead' : 'behind' };
    }
    let close = null;
    const blk = closeTv && closeTv.windows && closeTv.windows[win.id];
    if (blk) { const r = blk.reps && (blk.reps[closeKey] || (closeAlias ? blk.reps[String(closeAlias).toLowerCase()] : null)); if (r) close = { rate: r.rate == null ? null : r.rate * 100, sold: r.sold || 0, qualified: r.qualified || 0 }; }
    const ind = indicatorStats(rows, renewalSources, (signedRows || []).filter(x => x.day >= win.start && x.day <= win.end));
    out.windows[k] = { ind, label: win.label, start: win.start, end: win.end, revenue: rev, subs: rows.length, renewals: renew.length, acv, acv_n: acvRows.length, my, my_n: multi + twelve, multi, pace, close };
  }
  if (out.close_pulled_at) { const age = (now.getTime() - Date.parse(out.close_pulled_at)) / 3600000; out.close_stale = age > 6 ? Math.round(age) : null; }
  return out;
}

// ── Loyalty (Dec 16 2026, per Isaac: "both departments get their individual Slack metrics"): a Loyalty rep's own DM —
// save rate, saves, saved ARR and cancels — from the save job's rows (app_settings.save_rates; the job refreshes every
// 3 hours, so today's figures can trail a little and the message says when they were pulled).
export const LOYALTY_ROLES = new Set(['rep_loyalty', 'rep_loyalty_lead']);
export function saveRateTone(v) {   // the scorecard's zones: under 40 red, 40–50 yellow, 50–60 green, above 60 platinum
  if (v == null || !Number.isFinite(v)) return null;
  return v < 40 ? 'red' : v < 50 ? 'yellow' : v <= 60 ? 'green' : 'platinum';
}
export function buildLoyaltyEod({ prof, saveRates, now }) {
  const today = eodWindows(now).today.end, ym = today.slice(0, 7), key = repKey(prof && prof.full_name);
  const days = (saveRates && saveRates.days) || {};
  const sumDay = (rec) => rec ? { saves: (rec.si || 0) + (rec.so || 0), arr: (rec.ai || 0) + (rec.ao || 0), cancels: (rec.ci || 0) + (rec.co || 0) } : { saves: 0, arr: 0, cancels: 0 };
  const T = sumDay(days[today] && days[today][key]);
  const M = { saves: 0, arr: 0, cancels: 0 };
  for (const d of Object.keys(days)) if (d.startsWith(ym) && d <= today) { const x = sumDay(days[d][key]); M.saves += x.saves; M.arr += x.arr; M.cancels += x.cancels; }
  const mo = saveRates && saveRates.months && saveRates.months[ym] && saveRates.months[ym].reps && saveRates.months[ym].reps[key];
  return { name: prof.full_name, date: today, kind: 'loyalty', today: T, month: Object.assign(M, { rate: mo && mo.rate != null ? mo.rate * 100 : null, rateSaves: mo ? mo.saves : null, rateCancels: mo ? mo.cancels : null }), pulled_at: saveRates && saveRates.pulled_at || null, found: !!(mo || Object.keys(days).some(d => days[d][key])) };
}

// ── Slack rendering ────────────────────────────────────────────────────────
const usd = (v) => '$' + Math.round(Number(v) || 0).toLocaleString('en-US');
const pct1 = (v) => v == null ? '—' : (Math.round(v * 10) / 10) + '%';
const DOT = { green: '🟢', yellow: '🟡', red: '🔴', platinum: '🔵' };
const fmtInd = (b, v) => v == null ? '—' : b.unit === '$' ? usd(v) : pct1(v);

// The daily DM: the seven scorecard indicators, today and month to date. The dot is the MONTH value against the scorecard band.
export function renderEodBlocks(m) {
  const T = m.windows.today, M = m.windows.month, first = (m.name || '').split(' ')[0] || 'there';
  const pretty = new Date(m.date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const head = T.ind.n ? `${first} — ${T.ind.n} new sale${T.ind.n === 1 ? '' : 's'} today` : `${first} — no new sales landed today`;
  const lines = INDICATOR_BANDS.map(b => {
    const tone = indicatorTone(b, M.ind[b.key]);
    return `${tone ? DOT[tone] : '▫️'} *${b.label}*   ${fmtInd(b, T.ind[b.key])} today · ${fmtInd(b, M.ind[b.key])} month`;
  });
  const blocks = [
    { type: 'header', text: { type: 'plain_text', text: head.slice(0, 150), emoji: true } },
    { type: 'context', elements: [{ type: 'mrkdwn', text: `${pretty} · your indicators · dot = this month against the scorecard bands · renewals left out · ${M.ind.n} new sale${M.ind.n === 1 ? '' : 's'} this month` }] },
    { type: 'section', text: { type: 'mrkdwn', text: lines.join('\n') } },
  ];
  const text = head + ' · ' + ['acv', 'multiPct'].map(k => { const b = INDICATOR_BANDS.find(x => x.key === k); return `${b.label} ${fmtInd(b, M.ind[k])}`; }).join(' · ');
  return { blocks, text };
}

export function renderLoyaltyBlocks(m) {
  const first = (m.name || '').split(' ')[0] || 'there';
  const pretty = new Date(m.date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const head = m.today.saves ? `${first} — ${m.today.saves} save${m.today.saves === 1 ? '' : 's'} today` : `${first} — no saves landed today`;
  const tone = saveRateTone(m.month.rate);
  const lines = [
    `${tone ? DOT[tone] : '▫️'} *Save rate*   ${m.month.rate == null ? '—' : pct1(m.month.rate)} this month` + (m.month.rateSaves != null ? ` (${m.month.rateSaves} saved · ${m.month.rateCancels} cancelled)` : ''),
    `*Saves*   ${m.today.saves} today · ${m.month.saves} month`,
    `*Saved ARR*   ${usd(m.today.arr)} today · ${usd(m.month.arr)} month`,
    `*Cancels*   ${m.today.cancels} today · ${m.month.cancels} month`,
  ];
  let asOf = '';
  if (m.pulled_at) { const t = new Date(m.pulled_at); if (!isNaN(t)) asOf = ' · saves as of ' + t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: BOARD_TZ }) + ' Mountain'; }
  const blocks = [
    { type: 'header', text: { type: 'plain_text', text: head.slice(0, 150), emoji: true } },
    { type: 'context', elements: [{ type: 'mrkdwn', text: `${pretty} · your loyalty numbers · dot = save rate zone (red under 40, yellow 40–50, green 50–60, blue above 60)${asOf}` }] },
    { type: 'section', text: { type: 'mrkdwn', text: m.found ? lines.join('\n') : '_No saves or cancels matched to you yet this month._' } },
  ];
  return { blocks, text: head + ' · save rate ' + (m.month.rate == null ? '—' : pct1(m.month.rate)) };
}

// Team roll-up for the optional channel post: one line per rep (month indicators), most new sales today first.
// Loyalty reps get their own section when `loyalty` is given.
export function renderTeamBlocks(all, dateIso, loyalty) {
  const pretty = new Date(dateIso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const sorted = all.slice().sort((a, b) => b.windows.today.ind.n - a.windows.today.ind.n);
  const tot = sorted.reduce((a, m) => a + m.windows.today.ind.n, 0);
  const pick = ['acv', 'multiPct', 'avgInitial', 'avgMonthly'];
  const line = (m) => { const M = m.windows.month.ind; return `*${m.name}* — ${m.windows.today.ind.n} new today · ` + pick.map(k => { const b = INDICATOR_BANDS.find(x => x.key === k); const t = indicatorTone(b, M[k]); return `${t ? DOT[t] : '▫️'} ${b.label} ${fmtInd(b, M[k])}`; }).join(' · '); };
  return { text: `Daily indicators · ${pretty} · ${tot} new sales`, blocks: [
    { type: 'header', text: { type: 'plain_text', text: `📊 Daily indicators — ${tot} new sale${tot === 1 ? '' : 's'}`, emoji: true } },
    { type: 'context', elements: [{ type: 'mrkdwn', text: `${pretty} · Inside Sales & Loyalty · month to date against the scorecard bands` }] },
    { type: 'section', text: { type: 'mrkdwn', text: sorted.map(line).join('\n') || '_No sellers with a Slack ID._' } },
    ...((loyalty && loyalty.length) ? [
      { type: 'section', text: { type: 'mrkdwn', text: '*Loyalty*\n' + loyalty.slice().sort((a, b) => b.today.saves - a.today.saves).map(m => { const t = saveRateTone(m.month.rate); return `*${m.name}* — ${m.today.saves} save${m.today.saves === 1 ? '' : 's'} today · ${t ? DOT[t] : '▫️'} save rate ${m.month.rate == null ? '—' : pct1(m.month.rate)} · saved ARR ${usd(m.month.arr)}`; }).join('\n') } }] : []),
  ] };
}
