// ┌─ integrations/marketing-calls.js ────────────────────────────────────────
// │ Marketing → Calls (per Isaac, Dec 6 2026): what happens to a lead before
// │ the sale. Every number is Plaibook's, which imports the Five9 and
// │ GoHighLevel calls; the hourly server job writes app_settings.plaibook_calls
// │ (server/services/pay/functions/plaibookCalls.js has the shape) and this
// │ page only lays it out:
// │   · inbound calls answered and missed, by lead source or by Five9 queue
// │   · missed calls by weekday and hour, the last 28 days
// │   · missed calls nobody returned
// │   · leads by source: reached at all, and first response inside 5 minutes /
// │     an hour among the leads Plaibook could time
// │   · Plaibook's own lead-source table (leads, qualified, sold, close rate)
// │ answered = someone picked up; missed = nobody did. The lead-source table's
// │ sold and revenue follow Plaibook's Sale attribution setting, which is not
// │ the app's last-touch rule, so it is labelled as Plaibook's view; revenue by
// │ channel on the Dashboard stays FieldRoutes, last touch.
// │ Nothing is typed here and nothing here feeds pay.
// └──────────────────────────────────────────────────────────────────────────
function _plaibookCallsStore() {
  if (typeof DEMO !== 'undefined' && DEMO) return state._plaibookCalls || (state._plaibookCalls = { months: {}, hours: [], unreturned: {} });
  if (state._plaibookCalls === undefined) {
    state._plaibookCalls = null;
    if (typeof supabase !== 'undefined' && supabase) supabase.from('app_settings').select('value').eq('key', 'plaibook_calls').maybeSingle().then(({ data }) => {
      state._plaibookCalls = Object.assign({ months: {}, hours: [], unreturned: {} }, (data && data.value) || {});
      mountApp();
    }).catch(() => { state._plaibookCalls = { months: {}, hours: [], unreturned: {} }; mountApp(); });
  }
  return state._plaibookCalls;
}
// Lines that are customers calling in, not leads (per the queue and source names in Five9): hidden by the switch.
const MKC_CUSTOMER_LINES = /existing customer|^loyalty|loyalty in contract|service pro or sales rep/i;
// ── call source → FieldRoutes source (per Isaac, Dec 9) ─────────────────────
// "We need to map all the sources to sources in FieldRoutes. Do your best and leave the ones you don't know for me
// to map." Plaibook names a call or lead by whatever Five9 or GoHighLevel called it ("FB | Atlanta | RPC", "Google
// LSA – Rodents", "DoLeads"); a sale is named by its FieldRoutes source. A name is read in this order:
//   1. Isaac's pick on the Source mapping card (admin rule "callSourceMap");
//   2. the same name as a FieldRoutes source;
//   3. the rules below (lines customers call in on, callback numbers and test lines are not lead sources);
//   4. the lead-label rules the Marketing dashboard already uses (ghlSourceMap, then GHL_AUTO_RULES), kept only when
//      the channel they give is a FieldRoutes source.
// Anything else is left not mapped and listed on the card. Nothing is guessed past these.
const MKC_NOT = '__notlead';
// FieldRoutes' visible sources, read from FieldRoutes (via RevHawk) on Dec 9 2026; the live sources table is added to it.
const MKC_FR_SOURCES = ['Angi', 'AppLovin', 'Baton', 'Bing', 'ChatGPT', 'Click Thesis', 'DoLead', 'Door to Door', 'ElectGen', 'Facebook', 'FlowBridge', 'Google Ads', 'Google Local Services', 'Marchex', 'Miscellaneous', 'Organic', 'Referral',
  'Renewal - Inbound', 'Renewal - Loyalty', 'Renewal - Outbound', 'Renewal - Service Pro Upsell', 'Service Direct', 'Skeduled', 'Upsell - Service Pro', 'Upsell - Termite Pro', 'Win-Back', 'Yelp'];
const MKC_RULES = [
  [/existing customer|current customer|loyalty|service pro or sales rep|customer care/i, MKC_NOT],   // customers calling in
  [/local presence|voice ai|^crm\b|crm workflow|crm ui|\btest(ing)?\b/i, MKC_NOT],                   // callback number, the AI line, system and test lines
  [/^door\s*to\s*door$/i, 'Door to Door'],
  [/service pro upsell renewal/i, 'Renewal - Service Pro Upsell'], [/service pro upsell/i, 'Upsell - Service Pro'], [/outbound renewal/i, 'Renewal - Outbound'],
  [/referral/i, 'Referral'], [/^yelp\b/i, 'Yelp'], [/^bing\b/i, 'Bing'],
];
function mkcCallMap() { const R = (typeof _adminRules === 'function') ? _adminRules() : null; return (R && R.callSourceMap) || {}; }
function setMkcCallMap(name, val) { const m = Object.assign({}, mkcCallMap()); if (!val) delete m[name]; else m[name] = val; _setAdminRule('callSourceMap', m);
  try { if (typeof saveIndicatorConfigToSupabase === 'function') saveIndicatorConfigToSupabase().catch(() => {}); } catch (e) { /* syncs on the next save */ } }
function mkcFrList() { const out = new Map(MKC_FR_SOURCES.map(n => [n.toLowerCase(), n]));
  for (const x of ((typeof state !== 'undefined' && state.sources) || [])) { if (!x || !x.fr_source_id || x.is_active === false || x.fr_visible === false) continue; const n = String(x.name || '').trim(); if (n && !out.has(n.toLowerCase())) out.set(n.toLowerCase(), n); }
  return out; }
// → { fr: a FieldRoutes source | MKC_NOT | '' (not mapped), how: 'picked' | 'name' | 'rule' | '' }
function mkcSourceOf(name, FR, picks) {
  const s = String(name || '').trim(); FR = FR || mkcFrList(); picks = picks || mkcCallMap();
  if (picks[s]) return { fr: picks[s], how: 'picked' };
  if (!s) return { fr: '', how: '' };
  if (FR.has(s.toLowerCase())) return { fr: FR.get(s.toLowerCase()), how: 'name' };
  for (const [re, to] of MKC_RULES) if (re.test(s)) return { fr: to, how: 'rule' };
  const gm = typeof ghlSourceMap === 'function' ? ghlSourceMap()[s] : '', g = gm && gm !== '__self' ? gm : (typeof ghlAutoProvider === 'function' ? ghlAutoProvider(s) : '');
  if (g === '__notlead') return { fr: MKC_NOT, how: 'rule' };
  if (g && FR.has(String(g).toLowerCase())) return { fr: FR.get(String(g).toLowerCase()), how: 'rule' };
  return { fr: '', how: '' };
}
// Rows under one FieldRoutes source become one row; a name that is not mapped keeps its own row, marked.
function mkcMerge(rows, keys, FR, picks) {
  const by = new Map();
  for (const r of rows || []) { const m = mkcSourceOf(r.name, FR, picks), label = m.fr === MKC_NOT ? 'Not a lead source' : m.fr || r.name || '';
    let o = by.get(label); if (!o) { o = { name: label, _n: 0, _un: !m.fr, rate: r.rate }; keys.forEach(k => { o[k] = 0; }); by.set(label, o); }
    o._n++; if (o._n > 1) o.rate = null; keys.forEach(k => { o[k] += Number(r[k]) || 0; }); }
  return [...by.values()].sort((a, b) => b[keys[0]] - a[keys[0]]);
}
// Weekday × hour totals from the hourly rows: { cells: { 'w-h': { calls, answered, missed } }, hours: [h…], days }.
function mkcHourGrid(hours) {
  const cells = {}, days = new Set(); let lo = 24, hi = -1;
  for (const r of hours || []) { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})/.exec(String(r && r.h || '')); if (!m) continue;
    const w = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay(), h = Number(m[4]), k = w + '-' + h;
    const c = cells[k] || (cells[k] = { calls: 0, answered: 0, missed: 0 }); c.calls += r.calls || 0; c.answered += r.answered || 0; c.missed += r.missed || 0;
    days.add(m[1] + m[2] + m[3]); if ((r.calls || 0) > 0) { if (h < lo) lo = h; if (h > hi) hi = h; } }
  const hs = []; for (let h = lo; h <= hi; h++) hs.push(h);
  return { cells, hours: hs, days: days.size };
}
function mktgCallsView() {
  const S = _plaibookCallsStore();
  const muted = { color: 'var(--text-muted)' }, subtle = { color: 'var(--text-subtle)' };
  const int = (v) => v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('en-US');
  const pct = (a, b, d) => b > 0 ? (a / b * 100).toFixed(d == null ? 0 : d) + '%' : '—';
  const card = (...kids) => el('div', { class: 'card overflow-hidden' }, ...kids.filter(Boolean));
  if (S == null) return el('div', { class: 'card p-6 text-sm', style: muted }, 'Loading call data…');
  const yms = Object.keys(S.months || {}).filter(k => S.months[k] && ((S.months[k].sources || []).length || (S.months[k].speed || []).length)).sort().reverse();
  if (!yms.length) return el('div', { class: 'card p-6 text-sm' }, el('b', {}, 'No call data yet. '), 'It arrives from Plaibook with the hourly close-rate job, once the server update that adds it is live.');
  const ym = yms.includes(state._mkcMonth) ? state._mkcMonth : yms[0], M = S.months[ym];
  const lbl = (k) => typeof reportingMonthLbl === 'function' ? reportingMonthLbl(k) : k;
  const selSt = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const by = state._mkcBy === 'queue' ? 'queue' : 'source', hideCust = state._mkcLeads !== false;
  // Sources read as FieldRoutes sources unless "As named" is picked. Lead lines leaves out every name that is not a lead source.
  const FR = mkcFrList(), picks = mkcCallMap(), asFr = state._mkcRaw !== true, srcOf = (n) => mkcSourceOf(n, FR, picks);
  const keepQ = (r) => !hideCust || !MKC_CUSTOMER_LINES.test(r.name || ''), keep = (r) => !hideCust || srcOf(r.name).fr !== MKC_NOT;
  const fold = (rs, keys) => asFr ? mkcMerge(rs, keys, FR, picks) : rs;
  const rowsAll = (by === 'queue' ? M.queues : M.sources) || [], rows = by === 'queue' ? rowsAll.filter(keepQ) : fold(rowsAll.filter(keep), ['calls', 'answered', 'missed']);
  const tot = rows.reduce((t, r) => { t.calls += r.calls; t.answered += r.answered; t.missed += r.missed; return t; }, { calls: 0, answered: 0, missed: 0 });
  const speed = fold((M.speed || []).filter(keep), ['leads', 'contacted', 'timed', 'within5', 'within60']), funnel = fold((M.funnel || []).filter(keep), ['leads', 'qualified', 'sold', 'revenue']);
  const sp = speed.reduce((t, r) => { t.leads += r.leads; t.contacted += r.contacted; t.timed += r.timed; t.w5 += r.within5; t.w60 += r.within60; return t; }, { leads: 0, contacted: 0, timed: 0, w5: 0, w60: 0 });
  const G = '#5F6C5B', RD = '#DC2626', AM = '#A9441F';
  const tone = (a, b, good, ok) => b > 0 ? (a / b >= good ? G : a / b >= ok ? AM : RD) : undefined;
  // ── Header ──
  const seg = (opts, cur, set) => el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...opts.map(([v, l, tip]) => el('button', { class: 'px-2.5 py-1 text-[11px] font-semibold', title: tip || '', style: cur === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { set(v); mountApp(); } }, l)));
  const pulled = S.pulled_at ? new Date(S.pulled_at) : null;
  const head = el('div', { class: 'card px-5 py-3 flex items-center gap-3 flex-wrap' },
    el('div', {}, el('h3', { class: 'card-h' }, 'Calls · ' + lbl(ym)),
      el('div', { class: 'text-[11px] mt-0.5', style: muted }, (M.lines === 'sales' ? 'Calls: the ' + ((S.queues || []).join(' and ') || 'sales') + ' queues only, from Plaibook' : 'From Plaibook, every inbound line (this month was saved before the sales-queue rule)') + (pulled && !isNaN(pulled) ? ' · updated ' + pulled.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''))),
    el('span', { class: 'ml-auto' }),
    seg([[false, 'FieldRoutes sources', 'Each name read as the FieldRoutes source it maps to'], [true, 'As named', 'The names Five9 and GoHighLevel gave the calls and leads']], state._mkcRaw === true, (v) => { state._mkcRaw = v; }),
    seg([[true, 'Lead lines', 'Leaves out the lines customers call in on: Existing Customer, Loyalty, Service Pro or Sales Rep'], [false, 'Every line', 'Every inbound call, customers included']], hideCust, (v) => { state._mkcLeads = v; }),
    el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold', style: selSt, onchange: (e) => { state._mkcMonth = e.target.value; mountApp(); } }, ...yms.map(k => el('option', { value: k, selected: k === ym }, lbl(k)))));
  // ── Tiles ──
  const tile = (label, big, sub, color) => el('div', { class: 'rounded-xl border px-3 py-2 flex flex-col', style: { gap: '2px', flex: '1 1 170px', minWidth: '170px', borderColor: 'var(--border)', background: 'var(--card)' } },
    el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label), el('div', { class: 'text-lg font-black tabular-nums', style: { color: color || 'var(--text)' } }, big), el('div', { class: 'text-[11px] tabular-nums', style: muted }, sub));
  const U = (S.unreturned && S.unreturned.week) || null, isOpen = ym === yms[0];
  const tiles = el('div', { class: 'card p-4 flex gap-3 flex-wrap' },
    tile(M.lines === 'sales' ? 'Inbound sales calls' : 'Inbound calls', int(tot.calls), int(tot.answered) + ' answered · ' + int(tot.missed) + ' missed'),
    tile('Answered', pct(tot.answered, tot.answered + tot.missed), 'of the calls Plaibook could place either way', tone(tot.answered, tot.answered + tot.missed, 0.9, 0.75)),
    tile('Leads reached', pct(sp.contacted, sp.leads), int(sp.contacted) + ' of ' + int(sp.leads) + ' leads had someone reach them', tone(sp.contacted, sp.leads, 0.8, 0.6)),
    tile('First response in 5 min', pct(sp.w5, sp.timed), sp.timed > 0 ? int(sp.w5) + ' of the ' + int(sp.timed) + ' leads Plaibook could time · ' + pct(sp.w60, sp.timed) + ' inside an hour' : 'no timed leads this month', tone(sp.w5, sp.timed, 0.5, 0.25)),
    isOpen && U ? tile('Missed, not returned', int(U.value), 'last 7 days, every line', U.value > 0 ? AM : G) : null);
  // ── Tables ──
  const th = (t, r, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (t, r, st) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: st || {} }, t);
  const tr = (cells, strong) => el('tr', { class: 'border-t', style: Object.assign({ borderColor: 'var(--border)' }, strong ? { background: 'var(--card-2)', fontWeight: '800', borderTop: '2px solid var(--border-2)' } : {}) }, ...cells);
  const tbl = (heads, body) => el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } }, el('thead', {}, el('tr', {}, ...heads)), el('tbody', {}, ...body)));
  const hdr = (title, sub, right) => el('div', { class: 'px-5 py-3 flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, title), sub ? el('span', { class: 'text-[11px]', style: muted }, sub) : null, right ? el('span', { class: 'ml-auto' }, right) : null);
  const tagUn = (r, t) => asFr && r._un && by !== 'queue' ? el('span', {}, t, el('span', { class: 'font-normal', style: subtle }, ' \u00b7 not mapped')) : t;
  const nm = (r) => tagUn(r, r.name || (by === 'queue' ? 'No queue' : 'No source'));
  const sortK = state._mkcSort === 'missed' ? 'missed' : 'calls';
  const callRows = rows.slice().sort((a, b) => b[sortK] - a[sortK]);
  const callsCard = card(hdr('Inbound calls by ' + (by === 'queue' ? 'Five9 queue' : 'lead source'), 'Answered = someone picked up. Missed = nobody did',
      el('span', { class: 'inline-flex items-center gap-2' }, seg([['calls', 'Most calls'], ['missed', 'Most missed']], sortK, (v) => { state._mkcSort = v; }), seg([['source', 'By source'], ['queue', 'By queue']], by, (v) => { state._mkcBy = v; }))),
    tbl([th(by === 'queue' ? 'Queue' : 'Source'), th('Calls', true), th('Answered', true), th('Missed', true), th('Answered %', true, 'Answered ÷ (answered + missed)')],
      [...callRows.map(r => tr([td(nm(r), false, { fontWeight: '600' }), td(int(r.calls), true), td(int(r.answered), true), td(int(r.missed), true, r.missed > 0 ? { color: tone(r.answered, r.answered + r.missed, 0.9, 0.75), fontWeight: '700' } : subtle), td(pct(r.answered, r.answered + r.missed), true, { color: tone(r.answered, r.answered + r.missed, 0.9, 0.75), fontWeight: '700' })])),
        tr([td(hideCust ? 'Lead lines' : 'Every line'), td(int(tot.calls), true), td(int(tot.answered), true), td(int(tot.missed), true), td(pct(tot.answered, tot.answered + tot.missed), true)], true)]),
    !rows.length ? el('div', { class: 'px-5 py-4 text-sm', style: muted }, 'No inbound calls for ' + lbl(ym) + '.') : null);
  const speedCard = speed.length ? card(hdr('Leads by source: reached, and how fast', 'Leads that arrived in ' + lbl(ym) + '. The 5 minute and 1 hour shares are of the leads Plaibook could time'),
    tbl([th('Source'), th('Leads', true), th('Reached', true, 'Someone reached the customer'), th('Reached %', true), th('Timed', true, 'Leads with a measured time to the first response'), th('In 5 min', true), th('In 1 hour', true)],
      [...speed.map(r => tr([td(tagUn(r, r.name || 'No source'), false, { fontWeight: '600' }), td(int(r.leads), true), td(int(r.contacted), true), td(pct(r.contacted, r.leads), true, { color: tone(r.contacted, r.leads, 0.8, 0.6), fontWeight: '700' }), td(int(r.timed), true, r.timed ? {} : subtle),
          td(r.timed ? pct(r.within5, r.timed) : '—', true, r.timed ? { color: tone(r.within5, r.timed, 0.5, 0.25), fontWeight: '700' } : subtle), td(r.timed ? pct(r.within60, r.timed) : '—', true, r.timed ? {} : subtle)])),
        tr([td(hideCust ? 'Lead lines' : 'Every line'), td(int(sp.leads), true), td(int(sp.contacted), true), td(pct(sp.contacted, sp.leads), true), td(int(sp.timed), true), td(pct(sp.w5, sp.timed), true), td(pct(sp.w60, sp.timed), true)], true)])) : null;
  const ft = funnel.reduce((t, r) => { t.leads += r.leads; t.q += r.qualified; t.s += r.sold; t.rev += r.revenue; return t; }, { leads: 0, q: 0, s: 0, rev: 0 });
  const funnelCard = funnel.length ? card(hdr('Plaibook’s lead sources: qualified and sold', 'Plaibook’s own table and its own sale attribution, not the app’s last-touch rule. Revenue by channel on the Dashboard stays FieldRoutes'),
    tbl([th('Source'), th('Leads', true), th('Qualified', true), th('Qualified %', true), th('Sold', true), th('Close rate', true, 'Plaibook’s close rate for the source, as its card shows it'), th('Revenue', true)],
      [...funnel.map(r => tr([td(tagUn(r, r.name || 'No source'), false, { fontWeight: '600' }), td(int(r.leads), true), td(int(r.qualified), true), td(pct(r.qualified, r.leads), true), td(int(r.sold), true), td(r.rate == null ? '—' : (r.rate * 100).toFixed(0) + '%', true, { fontWeight: '700' }), td(fmt.usd0(r.revenue), true)])),
        tr([td(hideCust ? 'Lead lines' : 'Every line'), td(int(ft.leads), true), td(int(ft.q), true), td(pct(ft.q, ft.leads), true), td(int(ft.s), true), td('', true), td(fmt.usd0(ft.rev), true)], true)])) : null;
  // ── Missed calls by weekday and hour (last 28 days, every line: the hourly read is not split by source) ──
  const HG = mkcHourGrid(S.hours), DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const mx = Math.max(0, ...Object.values(HG.cells).map(c => c.missed));
  const hl = (h) => (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? 'a' : 'p');
  const heatCard = isOpen && HG.hours.length ? card(hdr('Missed calls by day and hour', 'Inbound, every line, the last ' + HG.days + ' days with calls. Darker = more missed. Hover a cell for its calls'),
    tbl([th('Day'), ...HG.hours.map(h => th(hl(h), true)), th('Missed', true), th('Answered %', true)],
      DN.map((d, w) => { let c0 = 0, a0 = 0, m0 = 0;
        const cells = HG.hours.map(h => { const c = HG.cells[w + '-' + h]; if (!c || !c.calls) return td('', true); c0 += c.calls; a0 += c.answered; m0 += c.missed;
          const r = mx > 0 ? c.missed / mx : 0;
          return el('td', { class: 'px-2 py-1.5 text-right tabular-nums', title: d + ' ' + hl(h) + ': ' + c.calls + ' calls, ' + c.answered + ' answered, ' + c.missed + ' missed', style: Object.assign({ borderLeft: '1px solid var(--border)' }, c.missed > 0 ? { background: 'rgba(220,38,38,' + (0.08 + 0.6 * r).toFixed(2) + ')', color: r > 0.55 ? '#fff' : 'var(--text)', fontWeight: '700' } : subtle) }, c.missed > 0 ? String(c.missed) : '·'); });
        return tr([td(d, false, { fontWeight: '700' }), ...cells, td(int(m0), true, { fontWeight: '800' }), td(pct(a0, a0 + m0), true, { color: tone(a0, a0 + m0, 0.9, 0.75), fontWeight: '700' })]); }))) : null;
  const errs = Array.isArray(S.errors) && S.errors.length ? el('div', { class: 'text-[11px] px-1', style: { color: AM } }, 'Some of the last pull did not come through, so parts of this page may be older: ' + S.errors.slice(0, 3).join(' · ') + (S.errors.length > 3 ? ' · + ' + (S.errors.length - 3) + ' more' : '')) : null;
  // ── Source mapping: every name this month, what it reads as, and a pick for the ones left over ──
  const canMap = typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role);
  const seen = new Map(), note = (n, k, v) => { const o = seen.get(n) || { name: n, calls: 0, leads: 0 }; o[k] += v || 0; seen.set(n, o); };
  (M.sources || []).forEach(r => note(r.name || '', 'calls', r.calls)); (M.speed || []).forEach(r => note(r.name || '', 'leads', r.leads)); (M.funnel || []).forEach(r => { if (!seen.has(r.name || '')) note(r.name || '', 'leads', 0); });
  const mapRowsAll = [...seen.values()].filter(r => r.name).map(r => Object.assign(r, srcOf(r.name))).sort((a, b) => (b.calls + b.leads) - (a.calls + a.leads));
  const need = mapRowsAll.filter(r => !r.fr), showAll = state._mkcMapAll === true, mapRows = showAll ? mapRowsAll : need;
  const frNames = [...FR.values()].sort((a, b) => a.localeCompare(b)), HOW = { picked: 'Picked', name: 'Same name', rule: 'Rule' };
  const pickSel = (r) => el('select', { class: 'rounded-md border px-1.5 text-[11px]', 'data-mkc-map': r.name, style: Object.assign({ maxWidth: '220px' }, selSt, r.fr ? {} : { borderColor: AM }),
    onchange: (e) => { setMkcCallMap(r.name, e.target.value); mountApp(); } },
    el('option', { value: '', selected: r.how !== 'picked' }, r.how === 'picked' ? 'Automatic' : r.fr === MKC_NOT ? 'Not a lead source' : r.fr || 'Not mapped'),
    ...(r.how === 'picked' || r.fr !== MKC_NOT ? [el('option', { value: MKC_NOT, selected: r.how === 'picked' && r.fr === MKC_NOT }, 'Not a lead source')] : []),
    ...frNames.filter(n => r.how === 'picked' || n !== r.fr).map(n => el('option', { value: n, selected: r.how === 'picked' && r.fr === n }, n)));
  const mapCard = mapRowsAll.length ? card(hdr('Source mapping', '', seg([[false, 'Needs mapping ' + need.length], [true, 'All ' + mapRowsAll.length]], showAll, (v) => { state._mkcMapAll = v; })),
    mapRows.length ? tbl([th('Name on the call or lead'), th('Calls', true), th('Leads', true), th('FieldRoutes source'), th('How')],
      mapRows.map(r => tr([td(r.name, false, { fontWeight: '600' }), td(int(r.calls), true, r.calls ? {} : subtle), td(int(r.leads), true, r.leads ? {} : subtle),
        td(canMap ? pickSel(r) : (r.fr === MKC_NOT ? 'Not a lead source' : r.fr || 'Not mapped'), false, r.fr ? {} : { color: AM }), td(HOW[r.how] || '\u2014', false, subtle)])))
      : el('div', { class: 'px-5 py-4 text-sm', style: muted }, 'Every name in ' + lbl(ym) + ' is mapped.')) : null;
  // ── Decision view (per Isaac, Dec 21 2026, from the Calls mockup: "completely redo this table ... super efficient and high level
  // decision making priority"). One row per source joining Plaibook's three reads (calls, speed, funnel), ranked by revenue at risk:
  //   revenue at risk = the larger of missed calls and leads nobody reached × the source's close rate × the average contract value
  //   (FieldRoutes new revenue ÷ new sales for the month, else Plaibook's revenue ÷ sold). An estimate, and labelled as one.
  //   fix first = the step furthest below its goal (MKC_GOALS: placeholders until Isaac sets them).
  // Then the three biggest exceptions in words, the scorecard, and the hour grid. The old tables sit under "Detail".
  const GOAL = MKC_GOALS, srcCalls = fold((M.sources || []).filter(keep), ['calls', 'answered', 'missed']);
  const J = new Map(), jr = (n) => J.get(n) || J.set(n, { name: n, calls: 0, answered: 0, missed: 0, leads: 0, contacted: 0, timed: 0, w5: 0, w60: 0, fl: 0, sold: 0, rate: null, rev: 0, _un: false }).get(n);
  for (const r of srcCalls) { const o = jr(r.name || 'No source'); o.calls += r.calls || 0; o.answered += r.answered || 0; o.missed += r.missed || 0; o._un = o._un || !!r._un; }
  for (const r of speed) { const o = jr(r.name || 'No source'); o.leads += r.leads || 0; o.contacted += r.contacted || 0; o.timed += r.timed || 0; o.w5 += r.within5 || 0; o.w60 += r.within60 || 0; o._un = o._un || !!r._un; }
  for (const r of funnel) { const o = jr(r.name || 'No source'); o.fl += r.leads || 0; o.sold += r.sold || 0; o.rev += r.revenue || 0; if (r.rate != null) o.rate = r.rate; }
  const acv = (() => { try { const D = typeof mklMonth === 'function' ? mklMonth(ym) : null; if (D && D.s > 0 && D.cv > 0) return D.cv / D.s; } catch (e) { /* fall through */ } return ft.s > 0 ? ft.rev / ft.s : 0; })();
  const allClose = ft.leads > 0 ? ft.s / ft.leads : 0;
  const R = [...J.values()].map(o => { const close = o.rate != null ? o.rate : o.fl > 0 ? o.sold / o.fl : allClose, ans = o.answered + o.missed > 0 ? o.answered / (o.answered + o.missed) : null,
      reach = o.leads > 0 ? o.contacted / o.leads : null, f5 = o.timed > 0 ? o.w5 / o.timed : null, lost = Math.max(o.missed, Math.max(0, o.leads - o.contacted)), risk = lost * close * acv;
      // Fix first: of answer rate and reach, the one below goal that loses more people (missed calls vs unreached leads); speed
      // to lead only when both of those are on goal. Red when it is more than 20% short of its goal.
      const short = (v, g) => v != null && v < g ? (g - v) / g : 0, sA = short(ans, GOAL.answered), sR = short(reach, GOAL.reached), sF = short(f5, GOAL.within5);
      const cand = [['Answer rate', sA, o.missed], ['Reach', sR, Math.max(0, o.leads - o.contacted)]].filter(c => c[1] > 0).sort((x, y) => y[2] - x[2]);
      const pickF = cand.length ? cand[0] : sF > 0 ? ['Speed to lead', sF] : null;
      return Object.assign(o, { close, ans, reach, f5, lost, risk, fix: pickF ? pickF[0] : 'OK', sev: pickF ? (pickF[1] > 0.2 ? 'r' : 'a') : 'g' }); })
    .filter(o => o.calls + o.leads > 0).sort((x, y) => y.risk - x.risk);
  const riskT = R.reduce((t, o) => t + o.risk, 0);
  const COL = { r: RD, a: AM, g: G }, chip = (t, k) => el('span', { style: { display: 'inline-block', fontSize: '10px', fontWeight: '800', letterSpacing: '.06em', textTransform: 'uppercase', padding: '3px 7px', color: '#fff', background: COL[k] } }, t);
  const vs = (v, goal) => v == null ? subtle : { color: v >= goal ? G : v >= goal * 0.8 ? AM : RD, fontWeight: '700' };
  const pc0 = (v) => v == null ? '\u2014' : Math.round(v * 100) + '%';
  // Worst two-hour block across the week (the hour grid's own numbers).
  const HG0 = mkcHourGrid(S.hours), byH = {}; let mT = 0; for (const k in HG0.cells) { const h = Number(k.split('-')[1]); byH[h] = (byH[h] || 0) + HG0.cells[k].missed; mT += HG0.cells[k].missed; }
  let wb = null; for (const h of HG0.hours) { const v = (byH[h] || 0) + (byH[h + 1] || 0); if (!wb || v > wb.v) wb = { h, v }; }
  const hl0 = (h) => (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? 'a' : 'p');
  const dtile = (label, big, sub, color) => el('div', { style: { flex: '1 1 200px', minWidth: '200px' } }, el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label), el('div', { class: 'text-xl font-black tabular-nums', style: { color: color || 'var(--text)' } }, big), el('div', { class: 'text-[11px]', style: muted }, sub));
  const dTiles = el('div', { class: 'px-5 py-3 flex flex-wrap', style: { gap: '10px 28px', borderTop: '1px solid var(--border)' } },
    dtile('Revenue at risk \u00b7 ' + lbl(ym), acv > 0 ? fmt.usd0(riskT) : '\u2014', 'missed calls or unreached leads \u00d7 each source\u2019s close rate \u00d7 ' + (acv > 0 ? fmt.usd0(acv) + ' ACV' : 'ACV'), riskT > 0 ? RD : undefined),
    isOpen && U ? dtile('Missed, not returned', int(U.value), 'last 7 days, every line', U.value > 0 ? AM : G) : null,
    dtile('First response in 5 min', pct(sp.w5, sp.timed), 'goal ' + Math.round(GOAL.within5 * 100) + '% \u00b7 ' + pct(sp.w60, sp.timed) + ' inside an hour', sp.timed ? vs(sp.w5 / sp.timed, GOAL.within5).color : undefined),
    isOpen && wb && mT > 0 ? dtile('Worst block', hl0(wb.h) + '\u2013' + hl0(wb.h + 2), Math.round(wb.v / mT * 100) + '% of missed calls, last ' + HG0.days + ' days') : null);
  const ex = R.filter(o => o.fix !== 'OK' && o.risk > 0).slice(0, 3).map(o => {
    const what = o.fix === 'Answer rate' ? o.name + ': ' + pc0(o.ans) + ' of calls answered (goal ' + pc0(GOAL.answered) + ')' : o.fix === 'Reach' ? o.name + ': ' + pc0(o.reach) + ' of leads reached (goal ' + pc0(GOAL.reached) + ')' : o.name + ': ' + pc0(o.f5) + ' answered inside 5 minutes (goal ' + pc0(GOAL.within5) + ')';
    const how = o.fix === 'Answer rate' ? int(o.missed) + ' missed calls' + (isOpen && wb ? '; the worst stretch is ' + hl0(wb.h) + '\u2013' + hl0(wb.h + 2) + ', put someone on the sales queue then' : '') : o.fix === 'Reach' ? int(Math.max(0, o.leads - o.contacted)) + ' leads nobody reached; work the uncontacted list today' : int(o.timed - o.w5) + ' timed leads waited longer than 5 minutes; check after-hours forms and the first-call routing';
    return el('div', { class: 'flex items-baseline', 'data-mkc-ex': o.name, style: { gap: '12px', padding: '9px 0', borderTop: '1px solid var(--border)' } }, chip(o.fix, o.sev),
      el('div', { style: { flex: '1 1 auto', minWidth: '0' } }, el('div', { class: 'font-bold', style: { fontSize: '13px' } }, what), el('div', { style: Object.assign({ fontSize: '12px' }, muted) }, how)),
      el('span', { class: 'tabular-nums font-black', style: { color: COL[o.sev], fontSize: '14px', flexShrink: '0' } }, acv > 0 ? fmt.usd0(o.risk) : '\u2014')); });
  const exCard = ex.length ? card(hdr('Needs attention', 'The three sources costing the most, and the step to fix'), el('div', { style: { padding: '0 20px 8px' } }, ...ex)) : null;
  const scoreCard = R.length ? card(hdr('Calls by source \u00b7 ' + lbl(ym), 'Ranked by revenue at risk. Goals: answered ' + pc0(GOAL.answered) + ', reached ' + pc0(GOAL.reached) + ', first response in 5 min ' + pc0(GOAL.within5)), dTiles,
    tbl([th('Source'), th('Calls', true), th('Answered', true), th('Missed', true), th('Leads reached', true), th('In 5 min', true), th('Close rate', true, 'Plaibook\u2019s close rate for the source (its sale attribution), else sold \u00f7 leads'), th('Revenue at risk', true, 'The larger of missed calls and unreached leads \u00d7 close rate \u00d7 ACV. An estimate'), th('Fix first')],
      [...R.map(o => tr([td(tagUn(o, o.name), false, { fontWeight: '600' }), td(int(o.calls), true, o.calls ? {} : subtle), td(pc0(o.ans), true, vs(o.ans, GOAL.answered)), td(int(o.missed), true, o.missed ? {} : subtle),
          td(pc0(o.reach), true, vs(o.reach, GOAL.reached)), td(pc0(o.f5), true, vs(o.f5, GOAL.within5)), td(o.close ? Math.round(o.close * 100) + '%' : '\u2014', true), td(acv > 0 ? fmt.usd0(o.risk) : '\u2014', true, { color: o.risk > 0 ? COL[o.sev] : undefined, fontWeight: '800' }),
          el('td', { class: 'px-3 py-1.5 whitespace-nowrap' }, chip(o.fix, o.sev))])),
        tr([td(hideCust ? 'Lead lines' : 'Every line'), td(int(tot.calls), true), td(pct(tot.answered, tot.answered + tot.missed), true), td(int(tot.missed), true), td(pct(sp.contacted, sp.leads), true), td(pct(sp.w5, sp.timed), true), td(allClose ? Math.round(allClose * 100) + '%' : '\u2014', true), td(acv > 0 ? fmt.usd0(riskT) : '\u2014', true), td('')], true)])) : null;
  const detail = el('details', { class: 'card overflow-hidden', 'data-mkc-detail': '1' }, el('summary', { class: 'px-5 py-3 text-sm font-bold cursor-pointer' }, 'Detail \u00b7 calls by source or queue, speed by source, Plaibook\u2019s lead-source table'),
    el('div', { class: 'flex flex-col gap-4', style: { padding: '0 0 12px' } }, ...[callsCard, speedCard, funnelCard].filter(Boolean)));
  return el('div', { class: 'flex flex-col gap-4' }, ...[head, exCard, scoreCard || tiles, heatCard, detail, mapCard, errs].filter(Boolean));
}
// Goals the Calls tab reads each source against (placeholders until Isaac sets them).
const MKC_GOALS = { answered: 0.9, reached: 0.8, within5: 0.5 };
