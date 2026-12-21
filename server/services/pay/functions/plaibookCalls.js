// ┌─ plaibookCalls ──────────────────────────────────────────────────────────
// │ Call and lead-handling numbers from Plaibook (per Isaac, Dec 6 2026 —
// │ "we can use Plaibook for the call data … they did the hard part syncing
// │ up with Five9"), for Marketing → Calls. Plaibook imports every Five9 and
// │ GoHighLevel call, so nothing here talks to Five9.
// │
// │ Written to app_settings.plaibook_calls:
// │   months['YYYY-MM'] = {
// │     start, end,
// │     sources: [{ name, calls, answered, missed }]   inbound calls by the lead source on the call
// │     queues:  [{ name, calls, answered, missed }]   inbound calls by Five9 queue ('' = no queue rang it)
// │     speed:   [{ name, leads, contacted, timed, within5, within60 }]   leads by source: reached at all, and of
// │              those Plaibook could time, first response inside 5 minutes / inside an hour
// │     funnel:  [{ name, leads, qualified, sold, revenue, rate, rateText }]   Plaibook's Lead Sources table
// │   }
// │   hours: [{ h: 'YYYY-MM-DDTHH:00', calls, answered, missed }]   inbound, last 28 days, board time
// │   unreturned: { week: { start, end, value }, month: { start, end, value } }   missed calls nobody returned
// │ Added Dec 21 2026 (Calls tab redo, per Isaac: "connection rate (of forms ...)"; "In 5 min can just be speed to lead"):
// │   months[ym].forms:  [{ name, leads, forms, reached, timed, within5 }]   leads by source (arrived in the month);
// │              forms = leads that did not arrive as a phone call; reached = of those, Plaibook's `contacted` fact;
// │              timed / within5 = of those, a measured first response / one inside 5 minutes
// │   months[ym].reps:   { leads: [{ name, leads, forms, reached, timed, within5 }] by the rep who worked the lead,
// │                        calls: [{ name, calls, answered, missed }] inbound sales-queue calls by the rep on the call }
// │   days: [{ d: 'YYYY-MM-DD', leads, forms, reached, timed, within5 }]   the same lead read by arrival day, last 28 days
// │ answered = someone at RIDD picked up (connection 'connected'); missed = nobody did ('not_connected'). Calls
// │ Plaibook cannot place either way are in `calls` only, so answered + missed can be under calls.
// │ The funnel's sold and revenue follow Plaibook's own Sale attribution setting (First Touch when this was
// │ written), which is NOT the app's last-touch rule: it is shown as Plaibook's view, beside the app's own.
// │ Every read is its own try: one failing leaves that piece out and is named in `errors`.
// └────────────────────────────────────────────────────────────────────────
import { replyRows, figText } from './plaibookMcp.js';
import { localParts, BOARD_TZ } from './tvWindows.js';

const n = (v) => Number(String(v == null ? '' : figText(v)).replace(/[^0-9.-]/g, '')) || 0;
const rowsOf = (p) => replyRows(p).filter(x => x && typeof x === 'object');
const nameOf = (v) => (v == null ? '' : Array.isArray(v) ? v.join(' + ') : String(v)).trim();

export const shapeCalls = (payload, key) => rowsOf(payload)
  .map(x => ({ name: nameOf(x[key]), calls: n(x.calls), answered: n(x.answered), missed: n(x.notAnswered) }))
  .filter(r => r.calls > 0).sort((a, b) => b.calls - a.calls);
export const shapeHours = (payload) => rowsOf(payload)
  .map(x => ({ h: String(x.when_hour || '').slice(0, 16), calls: n(x.calls), answered: n(x.answered), missed: n(x.notAnswered) }))
  .filter(r => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(r.h) && r.calls > 0).sort((a, b) => (a.h < b.h ? -1 : 1));
export const shapeSpeed = (payload) => rowsOf(payload)
  .map(x => ({ name: nameOf(x.leadSource), leads: n(x.leads), contacted: n(x.contacted), timed: n(x.timed), within5: n(x.within5), within60: n(x.within60) }))
  .filter(r => r.leads > 0).sort((a, b) => b.leads - a.leads);
// Plaibook's close rate arrives as "41%", "1 of 3", "53.8% (107/199)" or "—".
export const rateOf = (text) => { const t = figText(text);
  let m = t.match(/\((\d[\d,]*)\s*\/\s*(\d[\d,]*)\)/) || t.match(/^(\d[\d,]*)\s+of\s+(\d[\d,]*)$/i);
  if (m) { const a = Number(m[1].replace(/,/g, '')), b = Number(m[2].replace(/,/g, '')); return b > 0 ? Math.round(a / b * 1000) / 1000 : null; }
  m = t.match(/^([\d.]+)\s*%/); return m ? Math.round(Number(m[1]) * 10) / 1000 : null; };
export const shapeFunnel = (payload) => rowsOf(payload)
  .map(x => ({ name: nameOf(x.source), leads: n(x.leads), qualified: n(x.qualified), sold: n(x.sold), revenue: n(x.revenue), rate: rateOf(x.closeRate), rateText: figText(x.closeRate) }))
  .filter(r => r.leads > 0 || r.sold > 0).sort((a, b) => b.leads - a.leads);
// A report that is one number: { value, measure }.
export const shapeLeads = (payload, key) => rowsOf(payload)
  .map(x => ({ name: nameOf(x[key]), leads: n(x.leads), forms: n(x.forms), reached: n(x.reached), timed: n(x.timed), within5: n(x.within5) }))
  .filter(r => r.leads > 0).sort((a, b) => b.leads - a.leads);
export const shapeLeadDays = (payload) => rowsOf(payload)
  .map(x => ({ d: String(x.arrived_day || x.arrived || '').slice(0, 10), leads: n(x.leads), forms: n(x.forms), reached: n(x.reached), timed: n(x.timed), within5: n(x.within5) }))
  .filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.d)).sort((a, b) => (a.d < b.d ? -1 : 1));
export const reportValue = (payload) => { let j = payload;
  if (typeof j === 'string') { try { j = JSON.parse(j); } catch (e) { const m = j.match(/"value"\s*:\s*(-?\d+(?:\.\d+)?)/); return m ? Number(m[1]) : null; } }
  return j && j.value != null && Number.isFinite(Number(j.value)) ? Number(j.value) : null; };

const pad = (x) => String(x).padStart(2, '0');
const isoOf = (y, m, d) => { const t = new Date(Date.UTC(y, m, d)); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); };
// The calendar months to hold, newest last: this month and the `back` before it, on the board's calendar.
export function callMonths(now, back = 5) {
  const { y, m } = localParts(now); const out = [];
  for (let i = back; i >= 0; i--) { const d = new Date(Date.UTC(y, m - i, 1)), yy = d.getUTCFullYear(), mm = d.getUTCMonth();
    out.push({ ym: yy + '-' + pad(mm + 1), start: isoOf(yy, mm, 1), end: isoOf(yy, mm + 1, 0) }); }
  return out;
}

const CALLS = { calls: { count: true }, answered: { countWhere: [{ field: 'connection', is: 'connected' }] }, notAnswered: { countWhere: [{ field: 'connection', is: 'not_connected' }] } };
// Sales calls only (per Isaac, Dec 12 2026: "this should be for sales only ... premiere league and division 1 are the
// 2 that matter"): inbound calls Five9 put in one of the two sales queues. Customer, Loyalty, Service Pro, Spanish,
// test and no-queue calls are left out of every call count here (by source, by queue, by hour).
export const SALES_QUEUES = ['Premiere League', 'Division 1'];
const INBOUND = [{ field: 'direction', is: 'inbound' }, { field: 'queue', in: SALES_QUEUES }];
const SPEED = { leads: { count: true }, contacted: { countWhere: [{ fact: 'contacted' }] }, timed: { countWhere: [{ field: 'speedToLeadSeconds', known: true }] },
  within5: { countWhere: [{ field: 'speedToLeadSeconds', atMost: 300 }] }, within60: { countWhere: [{ field: 'speedToLeadSeconds', atMost: 3600 }] } };
const NOTCALL = { field: 'arrivalKind', not: 'call' };
export const LEADS = { leads: { count: true }, forms: { countWhere: [NOTCALL] }, reached: { countWhere: [NOTCALL, { fact: 'contacted' }] },
  timed: { countWhere: [NOTCALL, { field: 'speedToLeadSeconds', known: true }] }, within5: { countWhere: [NOTCALL, { field: 'speedToLeadSeconds', atMost: 300 }] } };
const FUNNEL = { leads: { figure: 'leads' }, qualified: { figure: 'qualified_leads' }, sold: { figure: 'deals_won' }, closeRate: { figure: 'close_rate' }, revenue: { figure: 'total_revenue' } };

// Pull everything. `prev` is the value saved last time: closed months already held are kept as they are, so an hourly
// run reads this month and last month only (4 reads each) once the six months are in.
export async function pullPlaibookCalls(mcp, now, prev, log) {
  const errors = [], warn = (what, e) => { const msg = what + ': ' + String((e && e.message) || e).slice(0, 160); errors.push(msg); if (log) log.warn('plaibook calls · ' + msg); };
  const held = (prev && prev.months) || {}, list = callMonths(now), months = {};
  for (let i = 0; i < list.length; i++) {
    const M = list[i], recent = i >= list.length - 2;
    if (!recent && held[M.ym] && held[M.ym].lines === 'sales' && Array.isArray(held[M.ym].sources) && held[M.ym].sources.length && Array.isArray(held[M.ym].forms)) {   // a month saved before the sales-queue rule is read again
      months[M.ym] = held[M.ym]; continue; }
    // Held and closed but saved before the Dec 21 lead reads: keep it, and read only those.
    const onlyNew = !recent && held[M.ym] && held[M.ym].lines === 'sales' && Array.isArray(held[M.ym].sources) && held[M.ym].sources.length;
    const win = { start: M.start, end: M.end }, out = onlyNew ? Object.assign({}, held[M.ym], { forms: [], reps: { leads: [], calls: [] } }) : { start: M.start, end: M.end, lines: 'sales', sources: [], queues: [], speed: [], funnel: [], forms: [], reps: { leads: [], calls: [] } };
    if (!onlyNew) {
    try { out.sources = shapeCalls(await mcp.call('aggregate', { record: 'call', where: INBOUND, groupBy: ['marketingSource'], measures: CALLS, window: win, sort: [{ by: 'calls', desc: true }], limit: 300 }), 'marketingSource'); } catch (e) { warn(M.ym + ' calls by source', e); }
    try { out.queues = shapeCalls(await mcp.call('aggregate', { record: 'call', where: INBOUND, groupBy: ['queue'], measures: CALLS, window: win, sort: [{ by: 'calls', desc: true }], limit: 300 }), 'queue'); } catch (e) { warn(M.ym + ' calls by queue', e); }
    try { out.speed = shapeSpeed(await mcp.call('aggregate', { record: 'sale', where: [{ fact: 'countsAsLead' }], groupBy: ['leadSource'], measures: SPEED, window: { start: M.start, end: M.end, on: 'arrived' }, sort: [{ by: 'leads', desc: true }], limit: 300 })); } catch (e) { warn(M.ym + ' speed to lead', e); }
    try { out.funnel = shapeFunnel(await mcp.call('aggregate', { record: 'sale', groupBy: ['source'], measures: FUNNEL, window: win, limit: 300 })); } catch (e) { warn(M.ym + ' lead sources', e); }
    }
    const arrived = { start: M.start, end: M.end, on: 'arrived' };
    try { out.forms = shapeLeads(await mcp.call('aggregate', { record: 'sale', where: [{ fact: 'countsAsLead' }], groupBy: ['leadSource'], measures: LEADS, window: arrived, limit: 300 }), 'leadSource'); } catch (e) { warn(M.ym + ' form leads by source', e); }
    try { out.reps.leads = shapeLeads(await mcp.call('aggregate', { record: 'sale', where: [{ fact: 'countsAsLead' }], groupBy: ['workedBy'], measures: LEADS, window: arrived, limit: 200 }), 'workedBy'); } catch (e) { warn(M.ym + ' leads by rep', e); }
    try { out.reps.calls = shapeCalls(await mcp.call('aggregate', { record: 'call', where: INBOUND, groupBy: ['rep'], measures: CALLS, window: win, limit: 200 }), 'rep'); } catch (e) { warn(M.ym + ' calls by rep', e); }
    // Nothing came back for a month already held: keep what was there rather than blank it.
    months[M.ym] = (out.sources.length || out.queues.length || out.speed.length || out.funnel.length) ? out : (held[M.ym] || out);
  }
  // Inbound calls by hour, the last 28 days (two reads of 14, each under the 500-row limit).
  const { y, m, d } = localParts(now); let hours = [];
  for (const [a, b] of [[27, 14], [13, 0]]) {
    try { hours = hours.concat(shapeHours(await mcp.call('aggregate', { record: 'call', where: INBOUND, groupBy: [{ field: 'when', per: 'hour' }], measures: CALLS, window: { start: isoOf(y, m, d - a), end: isoOf(y, m, d - b) }, limit: 500 }))); } catch (e) { warn('calls by hour', e); }
  }
  if (!hours.length && prev && Array.isArray(prev.hours)) hours = prev.hours;
  // Leads by arrival day, the last 28 days.
  let days = [];
  try { days = shapeLeadDays(await mcp.call('aggregate', { record: 'sale', where: [{ fact: 'countsAsLead' }], groupBy: [{ field: 'arrived', per: 'day' }], measures: LEADS, window: { start: isoOf(y, m, d - 27), end: isoOf(y, m, d), on: 'arrived' }, limit: 60 })); } catch (e) { warn('leads by day', e); }
  if (!days.length && prev && Array.isArray(prev.days)) days = prev.days;
  const unreturned = {};
  for (const [k, start, end] of [['week', isoOf(y, m, d - 6), isoOf(y, m, d)], ['month', isoOf(y, m, 1), isoOf(y, m, d)]]) {
    try { const v = reportValue(await mcp.call('read_report', { report: 'callAnalytics.getUnreturnedMissedCalls', input: { startDate: start, endDate: end } })); if (v != null) unreturned[k] = { start, end, value: v }; } catch (e) { warn('unreturned missed calls (' + k + ')', e); }
  }
  return { source: 'plaibook', tz: BOARD_TZ, pulled_at: new Date(now).toISOString(), queues: SALES_QUEUES, months, hours, days, unreturned, errors };
}
