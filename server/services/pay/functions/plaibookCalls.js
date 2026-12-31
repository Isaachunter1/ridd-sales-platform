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
// │ Added Dec 22 2026 (per Isaac: "calls out, calls in, and conversion by outbound calls and conversion by inbound
// │ calls ... we will have much higher conversion if we get THEM to call US back"):
// │   months[ym].outCalls: [{ name, calls, answered, missed }]   outbound calls by the lead source on the call
// │   months[ym].conv: [{ name, leads, inb, inbSold, out, outSold, both, bothSold }]   form and message leads (Sales page)
// │              by source: inb = had an inbound sales conversation (they called us), out = an outbound one (we
// │              reached them), both = had both; *Sold = of those, sold. Outbound only = out - both.
// │ Added Dec 22 2026 (per Isaac: "let me drill down into each of these ... see the gaps for those specific metrics with
// │ the leads creating the gap"), this month and last month only:
// │   gaps[ym] = { at, missed: [{ w, p, line, src, rep, cb }]   inbound sales-queue calls nobody picked up; cb = seconds
// │                  to the first outbound call back to that number (null = none seen yet)
// │                unreached: [{ a, p, src, rep, st }]   form and message leads Plaibook does not mark contacted
// │                slow: [{ a, p, src, rep, s }]   timed form and message leads whose first response took over 5 minutes
// │                cut: [names of lists that hit the read limit even after splitting] }
// │   Phone numbers only, no names.
// │ Added Dec 29 2026 (per Isaac: "leads, then qualified leads, then booked leads by channel and by market"):
// │   qual[ym] = { at, p: [10-digit phones], cut }   every lead (countsAsLead) that ARRIVED in the month and that Plaibook
// │              counts qualified (its `qualified` fact: the org's Qualified definition, or booked). The app joins these
// │              phones to the month's GoHighLevel leads, so qualified sits under the app's own last-touch channel and
// │              market. This month and last month every run; older months once, after they close. Phones only.
// │ answered = someone at RIDD picked up (connection 'connected'); missed = nobody did ('not_connected'). Calls
// │ Plaibook cannot place either way are in `calls` only, so answered + missed can be under calls.
// │ The funnel's sold and revenue follow Plaibook's own Sale attribution setting (First Touch when this was
// │ written), which is NOT the app's last-touch rule: it is shown as Plaibook's view, beside the app's own.
// │ Every read is its own try: one failing leaves that piece out and is named in `errors`.
// └────────────────────────────────────────────────────────────────────────
import { replyRows, replyCut, figText } from './plaibookMcp.js';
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

// ── gap lists (see the header) ──
const str = (v) => v == null ? '' : Array.isArray(v) ? v.join(' + ') : String(v).trim();
const ph10 = (v) => String(v || '').replace(/\D/g, '').slice(-10);
export const shapeMissed = (rows) => rows.map(x => ({ w: str(x.when), p: ph10(x.customerPhone), line: ph10(x.dialedNumber), src: str(x.marketingSource), rep: str(x.rep), cb: null }))
  .filter(r => r.w).sort((a, b) => (a.w < b.w ? 1 : -1));
export const shapeLeadList = (rows, withSpeed) => rows.map(x => { const o = { a: str(x.arrived), p: ph10(x.customerPhone), src: str(x.leadSource), rep: str(x.workedBy), st: str(x.status) };
  if (withSpeed) o.s = Number(x.speedToLeadSeconds) || 0; return o; }).filter(r => r.a).sort((a, b) => (a.a < b.a ? 1 : -1));
// Seconds from each missed call to the first outbound call to the same number after it (null = none yet).
export function markCallbacks(missed, outbound) {
  const by = new Map(); for (const o of outbound) { const p = ph10(o.customerPhone), t = Date.parse(str(o.when)); if (!p || !t) continue; (by.get(p) || by.set(p, []).get(p)).push(t); }
  for (const a of by.values()) a.sort((x, y) => x - y);
  for (const m of missed) { const t = Date.parse(m.w), a = by.get(m.p) || []; const nx = a.find(x => x > t); m.cb = nx ? Math.round((nx - t) / 1000) : null; }
  return missed;
}
const _dayAdd = (iso, k) => { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
// A list read in date halves until each half fits under the 200-row limit (at most 4 splits deep).
async function listAll(mcp, args, on, start, end, cut, depth = 0) {
  const win = on ? { start, end, on } : { start, end };
  const q = Object.assign({}, args, { window: win, limit: 200 }); delete q._name;
  const r = await mcp.call('list', q), rows = rowsOf(r);
  if (!(replyCut(r) || rows.length >= 200)) return rows;
  const span = Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
  if (depth >= 4 || span < 1) { cut.add(args._name); return rows; }
  const mid = _dayAdd(start, Math.floor(span / 2));
  return (await listAll(mcp, args, on, start, mid, cut, depth + 1)).concat(await listAll(mcp, args, on, _dayAdd(mid, 1), end, cut, depth + 1));
}
export async function pullGaps(mcp, M, warn) {
  const cut = new Set(), out = { at: new Date().toISOString(), missed: [], unreached: [], slow: [], cut: [] }, m2 = mcp;
  const missedRows = await listAll(m2, { _name: 'missed', record: 'call', where: INBOUND.concat([{ field: 'connection', is: 'not_connected' }]), fields: ['when', 'customerPhone', 'dialedNumber', 'marketingSource', 'rep'], sort: [{ by: 'when', desc: true }] }, null, M.start, M.end, cut).catch(e => { warn(M.ym + ' missed calls list', e); return []; });
  out.missed = shapeMissed(missedRows);
  const phones = [...new Set(missedRows.map(x => str(x.customerPhone)).filter(Boolean))];
  let outb = [];
  for (let i = 0; i < phones.length; i += 400) {
    try { outb = outb.concat(await listAll(m2, { _name: 'callbacks', record: 'call', where: [{ field: 'direction', is: 'outbound' }, { field: 'customerPhone', in: phones.slice(i, i + 400) }], fields: ['when', 'customerPhone'], sort: [{ by: 'when' }] }, null, M.start, _dayAdd(M.end, 7), cut)); } catch (e) { warn(M.ym + ' call backs', e); break; }
  }
  markCallbacks(out.missed, outb);
  const LEAD = ['arrived', 'customerPhone', 'leadSource', 'workedBy', 'status'];
  try { out.unreached = shapeLeadList(await listAll(m2, { _name: 'unreached', record: 'sale', where: [{ fact: 'countsAsLead' }, NOTCALL, { fact: 'contacted', is: false }], fields: LEAD, sort: [{ by: 'arrived', desc: true }] }, 'arrived', M.start, M.end, cut), false); } catch (e) { warn(M.ym + ' unreached leads', e); }
  try { out.slow = shapeLeadList(await listAll(m2, { _name: 'slow', record: 'sale', where: [{ fact: 'countsAsLead' }, NOTCALL, { field: 'speedToLeadSeconds', above: 300 }], fields: LEAD.concat(['speedToLeadSeconds']), sort: [{ by: 'arrived', desc: true }] }, 'arrived', M.start, M.end, cut), true); } catch (e) { warn(M.ym + ' slow leads', e); }
  out.cut = [...cut];
  return out;
}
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
const INSALE = { has: 'calls', where: [{ field: 'direction', is: 'inbound' }, { field: 'callType', is: 'sales' }] }, OUTSALE = { has: 'calls', where: [{ field: 'direction', is: 'outbound' }, { field: 'callType', is: 'sales' }] }, SOLD = { fact: 'sold' };
export const CONV = { leads: { count: true }, inb: { countWhere: [INSALE] }, inbSold: { countWhere: [INSALE, SOLD] }, out: { countWhere: [OUTSALE] }, outSold: { countWhere: [OUTSALE, SOLD] },
  both: { countWhere: [INSALE, OUTSALE] }, bothSold: { countWhere: [INSALE, OUTSALE, SOLD] } };
export const shapeConv = (payload) => rowsOf(payload)
  .map(x => ({ name: nameOf(x.leadSource), leads: n(x.leads), inb: n(x.inb), inbSold: n(x.inbSold), out: n(x.out), outSold: n(x.outSold), both: n(x.both), bothSold: n(x.bothSold) }))
  .filter(r => r.leads > 0).sort((a, b) => b.leads - a.leads);
const FUNNEL = { leads: { figure: 'leads' }, qualified: { figure: 'qualified_leads' }, sold: { figure: 'deals_won' }, closeRate: { figure: 'close_rate' }, revenue: { figure: 'total_revenue' } };

// Pull everything. `prev` is the value saved last time: closed months already held are kept as they are, so an hourly
// run reads this month and last month only (4 reads each) once the six months are in.
export async function pullPlaibookCalls(mcp, now, prev, log) {
  const errors = [], warn = (what, e) => { const msg = what + ': ' + String((e && e.message) || e).slice(0, 160); errors.push(msg); if (log) log.warn('plaibook calls · ' + msg); };
  const held = (prev && prev.months) || {}, list = callMonths(now), months = {};
  for (let i = 0; i < list.length; i++) {
    const M = list[i], recent = i >= list.length - 2;
    if (!recent && held[M.ym] && held[M.ym].lines === 'sales' && Array.isArray(held[M.ym].sources) && held[M.ym].sources.length && Array.isArray(held[M.ym].forms) && Array.isArray(held[M.ym].conv)) {   // a month saved before the sales-queue rule is read again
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
    try { out.outCalls = shapeCalls(await mcp.call('aggregate', { record: 'call', where: [{ field: 'direction', is: 'outbound' }], groupBy: ['marketingSource'], measures: CALLS, window: win, sort: [{ by: 'calls', desc: true }], limit: 300 }), 'marketingSource'); } catch (e) { warn(M.ym + ' outbound calls by source', e); }
    try { out.conv = shapeConv(await mcp.call('aggregate', { record: 'sale', where: [{ fact: 'onSalesPages' }, { fact: 'countsAsLead' }, NOTCALL], groupBy: ['leadSource'], measures: CONV, window: arrived, limit: 300 })); } catch (e) { warn(M.ym + ' conversion by call direction', e); }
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
  // Gap lists: this month every run; last month once more (it closes), then held as it was.
  const gaps = {}, heldG = (prev && prev.gaps) || {};
  for (const M of list.slice(-2)) {
    const last = M === list[list.length - 2], have = heldG[M.ym];
    if (last && have && have.at && have.at.slice(0, 10) > M.end) { gaps[M.ym] = have; continue; }
    try { gaps[M.ym] = await pullGaps(mcp, M, warn); } catch (e) { warn(M.ym + ' gaps', e); if (have) gaps[M.ym] = have; }
  }
  // Qualified lead phones by arrival month (Dashboard › Lead funnel).
  const qual = {}, heldQ = (prev && prev.qual) || {};
  for (let i = 0; i < list.length; i++) {
    const M = list[i], have = heldQ[M.ym], recent = i >= list.length - 2;
    if (have && Array.isArray(have.p) && (!recent || (have.at && have.at.slice(0, 10) > M.end))) { qual[M.ym] = have; continue; }
    try { const cut = new Set(), rows = await listAll(mcp, { _name: 'qualified', record: 'sale', where: [{ fact: 'countsAsLead' }, { fact: 'qualified' }], fields: ['customerPhone'], sort: [{ by: 'arrived' }] }, 'arrived', M.start, M.end, cut);
      qual[M.ym] = { at: new Date(now).toISOString(), p: [...new Set(rows.map(x => ph10(x.customerPhone)).filter(x => x.length === 10))], cut: [...cut] };
    } catch (e) { warn(M.ym + ' qualified leads', e); if (have) qual[M.ym] = have; }
  }
  // Why leads didn't qualify, and why qualified leads didn't buy (Marketing › Calls › Lead sources, per Isaac Dec 31 2026:
  // "use the data to follow OUR rules"). By arrival month, as [phone10, reason] pairs, so the app puts each reason under
  // its own last-touch channel and market by matching the Pest AI lead's phone. Held like qual once read after the month closes.
  const reasons = {}, heldR = (prev && prev.reasons) || {};
  for (let i = 0; i < list.length; i++) {
    const M = list[i], have = heldR[M.ym], recent = i >= list.length - 2;
    if (have && Array.isArray(have.u) && (!recent || (have.at && have.at.slice(0, 10) > M.end))) { reasons[M.ym] = have; continue; }
    try { const cut = new Set(), pairs = (rows, k) => { const by = new Map(); for (const x of rows) { const p = ph10(x.customerPhone); if (p.length === 10) by.set(p, str(x[k]) || 'no_reason_recorded'); } return [...by.entries()]; };
      const u = await listAll(mcp, { _name: 'unqualified', record: 'sale', where: [{ fact: 'countsAsLead' }, { fact: 'unqualified' }], fields: ['unqualifiedReason', 'customerPhone'], sort: [{ by: 'arrived' }] }, 'arrived', M.start, M.end, cut);
      const ns = await listAll(mcp, { _name: 'qualified not sold', record: 'sale', where: [{ fact: 'countsAsLead' }, { fact: 'qualifiedNotSold' }], fields: ['notSoldReason', 'customerPhone'], sort: [{ by: 'arrived' }] }, 'arrived', M.start, M.end, cut);
      reasons[M.ym] = { at: new Date(now).toISOString(), u: pairs(u, 'unqualifiedReason'), ns: pairs(ns, 'notSoldReason'), cut: [...cut] };
    } catch (e) { warn(M.ym + ' lead reasons', e); if (have) reasons[M.ym] = have; }
  }
  const unreturned = {};
  for (const [k, start, end] of [['week', isoOf(y, m, d - 6), isoOf(y, m, d)], ['month', isoOf(y, m, 1), isoOf(y, m, d)]]) {
    try { const v = reportValue(await mcp.call('read_report', { report: 'callAnalytics.getUnreturnedMissedCalls', input: { startDate: start, endDate: end } })); if (v != null) unreturned[k] = { start, end, value: v }; } catch (e) { warn('unreturned missed calls (' + k + ')', e); }
  }
  return { source: 'plaibook', tz: BOARD_TZ, pulled_at: new Date(now).toISOString(), queues: SALES_QUEUES, months, hours, days, gaps, qual, reasons, unreturned, errors };
}
