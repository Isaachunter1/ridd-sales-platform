// ┌─ plaibookMcp ────────────────────────────────────────────────────────────
// │ A thin client for Plaibook's MCP server (per Isaac, Nov 7 — "I'll get the
// │ API key or server token for the MCP so we can pipe it in live"). Speaks
// │ MCP over streamable HTTP: initialize → tools/call, Bearer token from
// │ PLAIBOOK_MCP_TOKEN, URL from PLAIBOOK_MCP_URL. Answers may come back as
// │ plain JSON or as an SSE stream; both are handled.
// │ The parsers below turn the two tools this job uses into plain rows:
// │   query_sales_kpis (groupBy agent) → { name, rate, sold, qualified, revenue }
// │   query_opportunities (show records) → the sample rows
// └────────────────────────────────────────────────────────────────────────
import env from '../../../config/env.js';

const PROTOCOL = '2025-06-18';

function parseSse(text) {
  // Last "data:" JSON object in the stream is the response.
  let last = null;
  for (const line of String(text).split(/\r?\n/)) { if (line.startsWith('data:')) { try { last = JSON.parse(line.slice(5).trim()); } catch (e) { /* keep looking */ } } }
  return last;
}

export class PlaibookMcp {
  constructor({ url = env.PLAIBOOK_MCP_URL, token = env.PLAIBOOK_MCP_TOKEN, fetchImpl = fetch } = {}) {
    if (!url || !token) throw new Error('Plaibook not configured: set PLAIBOOK_MCP_URL and PLAIBOOK_MCP_TOKEN (Cloud Run env / Secret Manager)');
    this.url = url; this.token = token; this.fetch = fetchImpl; this.session = null; this.id = 0;
  }
  async rpc(method, params, { notify = false } = {}) {
    const body = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++this.id, method, params };
    // Bearer is the MCP norm; Plaibook's keys (plb_…) may be read from X-API-Key instead — send both, one is ignored.
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ' + this.token, 'X-API-Key': this.token, 'MCP-Protocol-Version': PROTOCOL };
    if (this.session) headers['Mcp-Session-Id'] = this.session;
    const r = await this.fetch(this.url, { method: 'POST', headers, body: JSON.stringify(body) });
    const sid = r.headers && r.headers.get ? r.headers.get('mcp-session-id') : null;
    if (sid) this.session = sid;
    if (notify) return null;
    const text = await r.text();
    if (!r.ok) throw new Error('Plaibook MCP ' + method + ' failed: HTTP ' + r.status + ' ' + text.slice(0, 300));
    const ct = (r.headers && r.headers.get && r.headers.get('content-type')) || '';
    let j = null;
    try { j = ct.includes('text/event-stream') || text.startsWith('event:') || text.startsWith('data:') ? parseSse(text) : JSON.parse(text); } catch (e) { throw new Error('Plaibook MCP ' + method + ': unreadable reply ' + text.slice(0, 200)); }
    if (!j) throw new Error('Plaibook MCP ' + method + ': empty reply');
    if (j.error) throw new Error('Plaibook MCP ' + method + ': ' + (j.error.message || JSON.stringify(j.error)).slice(0, 300));
    return j.result;
  }
  async init() {
    if (this.ready) return;
    await this.rpc('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'ridd-sales-platform', version: env.JOB_VERSION || 'dev' } });
    await this.rpc('notifications/initialized', {}, { notify: true });
    this.ready = true;
  }
  // The tool names this key can see, as a suffix for an error message. Never throws.
  async toolNames() {
    try { const r = await this.rpc('tools/list', {}); const n = ((r && r.tools) || []).map(t => t && t.name).filter(Boolean); return ' · tools this key can see (' + n.length + '): ' + (n.join(', ') || 'none'); }
    catch (e) { return ' · tools/list also failed: ' + String(e && e.message || e).slice(0, 120); }
  }
  // tools/call → the tool's JSON payload (its text content parsed), or the raw content.
  async call(name, args) {
    await this.init();
    let res;
    try { res = await this.rpc('tools/call', { name, arguments: args }); }
    catch (e) { if (/not found|unknown tool/i.test(String(e && e.message))) throw new Error(String(e.message) + (await this.toolNames())); throw e; }
    if (res && res.isError) {
      const msg = 'Plaibook ' + name + ': ' + JSON.stringify(res.content || res).slice(0, 300);
      // A tool this job calls is gone (Nov 30 2026 — "Tool query_sales_kpis not found" after the key rotation): say which
      // tools this key CAN see, so the job_runs error names the fix instead of only the miss.
      throw new Error(/not found|unknown tool/i.test(msg) ? msg + (await this.toolNames()) : msg);
    }
    const text = ((res && res.content) || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
    try { return JSON.parse(text); } catch (e) {
      // aggregate / list (Nov 30): prose, then a line that is the JSON array of rows — the text is the answer, whatever else rides along.
      if (/(^|\n)\s*\[.*\]\s*$/.test(text)) return text;
      const sc = res && res.structuredContent; return sc && sc.metadata ? sc : text; }   // the live server answers in prose; the parsers read both
  }
}

// ── Parsers (pure, pinned by test/plaibook-close-rates.test.js) ──
const pctOf = (text) => { const m = String(text || '').match(/([\d.]+)\s*%\s*\((\d[\d,]*)\s*\/\s*(\d[\d,]*)\)/); return m ? { rate: Math.round(Number(m[1]) * 10) / 1000, sold: Number(m[2].replace(/,/g, '')), qualified: Number(m[3].replace(/,/g, '')) } : null; };
const moneyOf = (text) => Number(String(text || '').replace(/[^0-9.-]/g, '')) || 0;

// query_sales_kpis (groupBy agent) → one row per rep, Plaibook's own numbers.
// Two shapes: the JSON payload (metadata.metrics, Nov 7) and the markdown table the live MCP server
// sends as plain text (Nov 11 — first Cloud Run run failed with "no per-rep close rates" on it).
const cellNum = (t) => Number(String(t || '').replace(/[^0-9.-]/g, '').split('.').slice(0, 2).join('.')) || 0;
export function parseSalesKpisTable(text) {
  const lines = String(text || '').split(/\r?\n/).filter(l => l.trim().startsWith('|'));
  const hi = lines.findIndex(l => /\|\s*group\s*\|/i.test(l) && /close rate/i.test(l));
  if (hi < 0) return [];
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  const head = cells(lines[hi]).map(h => h.toLowerCase());
  const col = (name) => head.indexOf(name);
  const iName = col('group'), iRate = col('close rate'), iRev = col('revenue'), iOpp = col('opportunities');
  const out = [];
  for (const l of lines.slice(hi + 1)) {
    const c = cells(l); if (c.length < head.length || /^-+$/.test(c[0])) continue;
    const name = c[iName]; if (!name || /unattributed|no seated rep/i.test(name)) continue;
    const p = pctOf(c[iRate]); if (!p) continue;
    const r = { name, ...p };
    if (iRev >= 0) r.revenue = moneyOf((c[iRev] || '').split(' from ')[0]);
    if (iOpp >= 0) r.opportunities = cellNum(c[iOpp]);
    out.push(r);
  }
  return out;
}
export function parseSalesKpis(payload) {
  if (typeof payload === 'string') return parseSalesKpisTable(payload);
  const metrics = (payload && payload.metadata && payload.metadata.metrics) || {};
  const by = new Map();
  for (const v of Object.values(metrics)) {
    const lbl = String(v.label || ''); const i = lbl.indexOf(', '); if (i < 0) continue;
    const k = lbl.slice(0, i), name = lbl.slice(i + 2);
    if (/unattributed|no seated rep/i.test(name)) continue;
    const r = by.get(name) || by.set(name, { name }).get(name);
    if (k === 'close rate') { const p = pctOf(v.text); if (p) Object.assign(r, p); }
    else if (k === 'revenue') r.revenue = moneyOf(v.text);
    else if (k === 'opportunities') r.opportunities = Number(String(v.text).replace(/,/g, '')) || 0;
  }
  return [...by.values()].filter(r => Number.isFinite(r.rate));
}

// query_opportunities (show records) → the sample rows as the job's list items.
const SERVICE = { general_pest: 'Pest', termite: 'Termite', mosquito: 'Mosquito', rodent_wildlife: 'Rodent', bed_bug: 'Bed bug', bundle: 'Bundle' };
const human = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
// The live server answers "show records" as prose + a ```json block of the rows ("All 21 matching sales below").
export function sampleRows(payload) {
  if (typeof payload === 'string') { const m = payload.match(/```json\s*([\s\S]*?)```/); if (m) { try { const a = JSON.parse(m[1]); return Array.isArray(a) ? a : []; } catch (e) { return []; } } return []; }
  return (payload && payload.metadata && payload.metadata.queryResult && payload.metadata.queryResult.sample) || [];
}
export function parseRecords(payload, kind, planOf) {
  const rows = sampleRows(payload);
  return rows.map(x => {
    const name = x.unnamed ? (x.customer || 'Unnamed lead') + (x.phone ? ' · ' + x.phone.replace(/^\+1/, '') : '') : (x.customer || '—');
    let sub;
    if (kind === 'closed') { const plan = planOf ? planOf(x) : null; sub = plan || ((SERVICE[x.serviceLine] || human(x.serviceLine) || 'Sale') + (x.value ? ' · $' + Math.round(x.value) : '')); }
    else if (kind === 'qualified_not_closed') { const st = String(x.status || ''); sub = (/booked/i.test(st) ? 'Booked · not sold yet' : 'Still open') + (x.closureReason && x.closureReason !== 'sale_completed' ? ' · ' + human(x.closureReason) : x.journeyBookedReason ? ' · ' + human(x.journeyBookedReason) : ''); }
    else sub = human(x.closureReason) || human(x.status) || 'Unqualified';
    return { name, sub, phone: x.phone || null, id: x._id || null };
  });
}
export const recordCount = (payload) => {
  if (typeof payload === 'string') { const m = payload.match(/All\s+([\d,]+)\s+matching/i) || payload.match(/\(all\s+([\d,]+)\s+rows\)/i) || payload.match(/first\s+[\d,]+\s+of\s+([\d,]+)/i); return m ? Number(m[1].replace(/,/g, '')) : sampleRows(payload).length; }
  return Number((payload && payload.metadata && payload.metadata.queryResult && payload.metadata.queryResult.documentCount) || 0);
};


// ── Nov 30 2026: Plaibook replaced query_sales_kpis / query_opportunities with `aggregate` and `list` ──
// (the hourly job failed with "Tool query_sales_kpis not found"). Both answer as a few lines of prose and then ONE
// line holding a JSON array of rows. A figure (close rate, sales, revenue) may come as a markdown link —
// "[53.8% (107/199)](metric:ref)" — so the text is taken out of the link before it is read.
//   aggregate { record:'sale', groupBy:['rep'], measures:{ closeRate:{figure:'close_rate'}, sold:{figure:'deals_won'},
//               revenue:{figure:'total_revenue'}, opportunities:{figure:'total_opportunities'} }, window:{start,end} }
//     → [{ rep, closeRate:'53.8% (107/199)', sold:'116', revenue:'$79,881.32', opportunities:'487' }, …]
//   list { record:'sale', fields:[…], where:[{fact:'onSalesPages'},{fact:'sold'},{field:'rep',is:name}], window:{start,end,on} }
//     → [{ id, rep, status, customer, customerPhone, serviceLine, value, notSoldReason, unqualifiedReason, … }, …]
export const figText = (v) => { const t = String(v == null ? '' : v).trim(); const m = t.match(/^\[([^\]]*)\]\(metric:[^)]*\)$/); return (m ? m[1] : t.replace(/\]\(metric:[^)]*\)\s*$/, '').replace(/^\[(?![^\]]*\])/, '')).trim(); };
// The rows of an aggregate / list reply: the last line that is a JSON array, else every flat {...} object found.
export function replyRows(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') { const r = payload.rows || payload.records || (payload.metadata && payload.metadata.rows); return Array.isArray(r) ? r : []; }
  const lines = String(payload || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) { const l = lines[i]; if (l[0] !== '[' || l[l.length - 1] !== ']') continue; try { const a = JSON.parse(l); if (Array.isArray(a)) return a; } catch (e) { /* not this line */ } }
  const out = []; const tail = lines.length ? lines[lines.length - 1] : '';
  for (const m of tail.matchAll(/\{[^{}]*\}/g)) { try { out.push(JSON.parse(m[0])); } catch (e) { /* skip */ } }
  return out;
}
// "the first of more that match" = the list was cut at its limit.
export const replyCut = (payload) => typeof payload === 'string' && /first of more that match/i.test(payload);
const NOT_A_REP = /unattributed|no seated rep|^ai receptionist$|^unknown$/i;
// aggregate (figures) → one row per rep — or one "Team" row when the read was not grouped — Plaibook's own numbers.
// rate / sold / qualified are the close rate's own fraction (its numerator and denominator), as before; deals is the
// Sales card's count (every sale made in the window), which can be a few higher than the close rate's numerator.
// Dec 6 2026: the close-rate figure stopped carrying its fraction. `aggregate` now answers "49%" (a whole percent), or
// "1 of 1" for a handful of leads, where it answered "53.8% (107/199)"; the old reader found no rate in that and the
// hourly job failed with "no per-rep close rates". The reader below takes all three. A bare percent has no fraction,
// so its row is marked `rounded`: sold is then the Sales card's count and qualified is Plaibook's qualified-leads
// figure, until the exact fraction is laid over it from the leaderboard report (parseAgentStatsRates).
const pctLoose = (text) => { const p = pctOf(text); if (p) return p; const t = String(text || '').trim();
  let m = t.match(/^(\d[\d,]*)\s+of\s+(\d[\d,]*)$/i);
  if (m) { const a = Number(m[1].replace(/,/g, '')), b = Number(m[2].replace(/,/g, '')); return b > 0 ? { rate: Math.round(a / b * 1000) / 1000, sold: a, qualified: b } : null; }
  m = t.match(/^([\d.]+)\s*%$/);
  return m ? { rate: Math.round(Number(m[1]) * 10) / 1000, sold: null, qualified: null, rounded: true } : null; };
// read_report callAnalytics.getAgentStats (Inside Sales' Rep Performance leaderboard) → the close rate's own numerator
// and denominator per rep, exact: { '<rep, lower-case>': { rate, sold, qualified } }. The same figure the `aggregate`
// close rate rounds (checked Dec 6 on November: Drew Sauer 107/215 = 49.8% beside "50%", and so on down the table).
export function parseAgentStatsRates(payload) {
  let j = payload;
  if (typeof j === 'string') { try { j = JSON.parse(j); } catch (e) { const i = j.indexOf('{'); try { j = i >= 0 ? JSON.parse(j.slice(i)) : null; } catch (e2) { j = null; } } }
  const out = {};
  for (const r of (j && Array.isArray(j.data) ? j.data : [])) { const n = String((r && r.agentName) || '').trim(), c = r && r.closeRate; if (!n || !c) continue;
    const a = Number(c.numerator), b = Number(c.denominator); if (!(b > 0) || !Number.isFinite(a)) continue;
    out[n.toLowerCase()] = { rate: Math.round(a / b * 1000) / 1000, sold: a, qualified: b }; }
  return out;
}
export function parseAggregateKpis(payload) {
  const out = [];
  for (const x of replyRows(payload)) {
    if (!x || typeof x !== 'object') continue;
    const name = x.rep == null ? 'Team' : String(x.rep).trim(); if (!name || NOT_A_REP.test(name)) continue;
    const p = pctLoose(figText(x.closeRate)); if (!p) continue;
    const r = { name, ...p };
    if (x.revenue != null) r.revenue = moneyOf(figText(x.revenue));
    if (x.opportunities != null) r.opportunities = cellNum(figText(x.opportunities));
    if (x.sold != null) r.deals = cellNum(figText(x.sold));
    if (r.rounded) { r.sold = r.deals != null ? r.deals : 0; r.qualified = x.qualified != null ? cellNum(figText(x.qualified)) : 0; }
    out.push(r);
  }
  return out;
}
// aggregate (countWhere per rep) → { '<rep, lower-case>': { qnc, unq } } — how many each list holds in full.
export function parseListCounts(payload) {
  const out = {};
  for (const x of replyRows(payload)) { if (!x || x.rep == null) continue; out[String(x.rep).trim().toLowerCase()] = { qnc: Number(x.qnc) || 0, unq: Number(x.unq) || 0 }; }
  return out;
}
// list (record sale) → the job's list items: { name, sub, phone, id }.
export function parseSaleRows(payload, kind, planOf) {
  return replyRows(payload).filter(x => x && typeof x === 'object').map(x => {
    const phone = x.customerPhone || x.phone || null, cust = String(x.customer || '').trim();
    const named = cust && !/^unknown$/i.test(cust);
    const name = named ? cust : 'Unnamed lead' + (phone ? ' · ' + String(phone).replace(/^\+1/, '') : '');
    let sub;
    if (kind === 'closed') { const plan = planOf ? planOf({ phone }) : null; sub = plan || ((SERVICE[x.serviceLine] || human(x.serviceLine) || 'Sale') + (x.value ? ' · $' + Math.round(x.value) : '')); }
    else if (kind === 'qualified_not_closed') { const st = String(x.status || ''), why = String(x.notSoldReason || '');
      const reason = /^obj:/.test(why) && !/^obj:unassigned$/i.test(why) ? why.slice(4) : /^reason:/.test(why) ? human(why.slice(7)) : '';
      sub = (/booked/i.test(st) ? 'Booked · not sold yet' : /lost|closed/i.test(st) ? 'Lost' : 'Still open') + (reason ? ' · ' + reason : ''); }
    else sub = human(x.unqualifiedReason) || human(x.closureReason && x.closureReason !== 'unknown' ? x.closureReason : '') || 'Unqualified';
    return { name, sub, phone, id: x.id || x._id || null };
  });
}
