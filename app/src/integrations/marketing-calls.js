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
  const G = '#5F6C5B', RD = '#DC2626', AM = '#C98A1B';   // amber reads as amber next to red (Dec 21 2026)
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
  const GOAL = mkcGoals(), srcCalls = fold((M.sources || []).filter(keep), ['calls', 'answered', 'missed']);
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

  // ── Pulse (per Isaac, Dec 21 2026, the A + C mockup): five numbers, a 14-day trend under each, the daily grid, then one
  // table By source | By rep. "Answer rate, connection rate (of forms ...), In 5 min can just be speed to lead number, and
  // close rate which is serviced initial appt in field routes."
  //   Calls in / answer rate: Plaibook, inbound sales-queue calls (as before).
  //   Reached: of the leads that did not arrive as a phone call (forms, messages), the share Plaibook marks contacted.
  //   Speed to lead: of those leads Plaibook could time, the share with a first response inside 5 minutes.
  //   Close rate: FieldRoutes, last touch: new Office Staff sales with the initial SERVICED ÷ Pest AI leads (mklMonth's
  //   sd ÷ leads, the Lead flow table's numbers). By rep it is the rep's serviced sales ÷ the leads Plaibook says they worked.
  const CG = mkcGoals(), canGoal = typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role);
  const tc = (v, g) => v == null || !g ? undefined : v >= g ? G : v >= g * 0.8 ? AM : RD;
  const r0 = (a, b) => b > 0 ? a / b : null, p0 = (v) => v == null ? '\u2014' : Math.round(v * 100) + '%';
  const D = typeof mklMonth === 'function' ? (() => { try { return mklMonth(ym); } catch (e) { return null; } })() : null;
  const sdOf = (o) => Object.values(o || {}).reduce((t, c) => t + (c.sd || 0), 0);
  const fm = fold((M.forms || []).filter(keep), ['leads', 'forms', 'reached', 'timed', 'within5']);
  const ftot = fm.reduce((t, r) => { t.forms += r.forms; t.reached += r.reached; t.timed += r.timed; t.w5 += r.within5; return t; }, { forms: 0, reached: 0, timed: 0, w5: 0 });
  const hasForms = Array.isArray(M.forms);
  const closeT = D && D.leads > 0 ? sdOf(D.ch) / D.leads : null;
  // Last 14 days on the board's calendar (newest last).
  const today = new Date(), dKey = (t) => t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  const DAYS = []; for (let i = 13; i >= 0; i--) { const t = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i); DAYS.push(dKey(t)); }
  const callDay = {}; for (const r of S.hours || []) { const k = String(r.h || '').slice(0, 10), c = callDay[k] || (callDay[k] = { calls: 0, answered: 0, missed: 0 }); c.calls += r.calls || 0; c.answered += r.answered || 0; c.missed += r.missed || 0; }
  const leadDay = {}; for (const r of S.days || []) leadDay[r.d] = r;
  // Close rate by day = that day's serviced new sales ÷ that day's Pest AI leads (mklMonth through the day minus through the day before).
  const closeDay = {}; if (typeof mklMonth === 'function') for (const k of DAYS) { try { const y0 = k.slice(0, 7), dd = Number(k.slice(8, 10)), a = mklMonth(y0, dd), b = dd > 1 ? mklMonth(y0, dd - 1) : null;
    const L = (a.leads || 0) - (b ? b.leads || 0 : 0), sd = sdOf(a.ch) - (b ? sdOf(b.ch) : 0); closeDay[k] = { leads: L, sd, v: L > 0 ? sd / L : null }; } catch (e) { /* no data */ } }
  const series = {
    calls: DAYS.map(k => callDay[k] ? callDay[k].calls : null),
    ans: DAYS.map(k => callDay[k] ? r0(callDay[k].answered, callDay[k].answered + callDay[k].missed) : null),
    reach: DAYS.map(k => leadDay[k] ? r0(leadDay[k].reached, leadDay[k].forms) : null),
    speed: DAYS.map(k => leadDay[k] ? r0(leadDay[k].within5, leadDay[k].timed) : null),
    close: DAYS.map(k => closeDay[k] ? closeDay[k].v : null) };
  const spark = (vals, g) => { const mx = Math.max(0, ...vals.filter(v => v != null)); return el('div', { 'data-mkc-spark': '1', style: { display: 'flex', gap: '2px', alignItems: 'flex-end', height: '22px', marginTop: '6px' } },
    ...vals.map((v, i) => el('i', { title: DAYS[i] + ': ' + (v == null ? 'no data' : g === 'n' ? int(v) : p0(v)), style: { flex: '1', height: (v == null || !mx ? 4 : Math.max(8, v / mx * 100)) + '%', background: v == null ? 'var(--border)' : g !== 'n' && g && v < g * 0.8 ? RD : '#5F6C5B', opacity: v == null ? '1' : '.6' } }))); };
  // The five cards line up (per Isaac, Dec 22 2026: "make all these cards align"): same width, the line under the number
  // takes the room it needs, and the trend sits on the bottom edge of every card. A card opens its gap (below the strip).
  const drill = ['calls', 'ans', 'reach', 'speed', 'close'].includes(state._mkcDrill) ? state._mkcDrill : '';
  const big = (key, label, value, sub, color, vals, g) => { const on = drill === key;
    return el('button', { type: 'button', 'data-mkc-big': key, 'aria-pressed': on ? 'true' : 'false', title: on ? 'Close the detail' : 'See the gap and the leads behind it',
      onclick: () => { state._mkcDrill = on ? '' : key; mountApp(); },
      style: { flex: '1 1 0', minWidth: '170px', padding: '12px 14px', borderLeft: '1px solid var(--border)', display: 'flex', flexDirection: 'column', textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer',
        background: on ? 'var(--card-2)' : 'transparent', boxShadow: on ? 'inset 0 -3px 0 var(--accent)' : 'none' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: Object.assign({ display: 'flex', justifyContent: 'space-between', gap: '6px' }, muted) }, el('span', {}, label), el('span', { style: { color: on ? 'var(--accent)' : 'var(--text-subtle)' } }, on ? 'Close \u25B4' : 'Detail \u25BE')),
      el('div', { class: 'text-2xl font-black tabular-nums', style: { color: color || 'var(--text)', margin: '2px 0' } }, value),
      el('div', { class: 'text-[11px]', style: Object.assign({ flex: '1 1 auto', minHeight: '30px' }, muted) }, sub), spark(vals, g)); };
  const ansT = r0(tot.answered, tot.answered + tot.missed), reachT = r0(ftot.reached, ftot.forms), speedT = r0(ftot.w5, ftot.timed);
  const strip = el('div', { class: 'card overflow-hidden', 'data-mkc-strip': '1' }, el('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', marginLeft: '-1px' } },
    big('calls', M.lines === 'sales' ? 'Calls in' : 'Inbound calls', int(tot.calls), int(tot.answered) + ' answered \u00b7 ' + int(tot.missed) + ' missed', null, series.calls, 'n'),
    big('ans', 'Answer rate', p0(ansT), int(tot.answered) + ' of ' + int(tot.answered + tot.missed) + ' answered live \u00b7 goal ' + p0(CG.answered), tc(ansT, CG.answered), series.ans, CG.answered),
    big('reach', 'Leads reached', hasForms ? p0(reachT) : '\u2014', hasForms ? int(ftot.reached) + ' of ' + int(ftot.forms) + ' form and message leads \u00b7 goal ' + p0(CG.reached) : 'arrives with the next Plaibook pull', tc(reachT, CG.reached), series.reach, CG.reached),
    big('speed', 'Speed to lead', hasForms ? p0(speedT) : '\u2014', hasForms ? 'first response inside 5 min \u00b7 ' + int(ftot.w5) + ' of ' + int(ftot.timed) + ' timed \u00b7 goal ' + p0(CG.within5) : 'arrives with the next Plaibook pull', tc(speedT, CG.within5), series.speed, CG.within5),
    big('close', 'Lead \u2192 Serviced', p0(closeT), D && D.leads > 0 ? int(sdOf(D.ch)) + ' serviced initials of ' + int(D.leads) + ' Pest AI leads (FieldRoutes)' + (CG.close ? ' \u00b7 goal ' + p0(CG.close) : '') : 'needs FieldRoutes and Pest AI loaded', tc(closeT, CG.close), series.close, CG.close)));
  // Goals (admins): typed here, saved as the admin rule "callGoals".
  const gIn = (k, label) => el('label', { class: 'inline-flex items-center gap-1 text-[11px]', style: muted }, label,
    el('input', { type: 'number', min: '0', max: '100', step: '1', 'data-mkc-goal': k, value: CG[k] ? String(Math.round(CG[k] * 100)) : '', placeholder: '\u2014', class: 'rounded-md border px-1.5 tabular-nums', style: Object.assign({ width: '52px', height: '24px', fontSize: '12px', padding: '0 6px' }, selSt),
      onchange: (e) => { const v = Number(e.target.value); setMkcGoals(k, e.target.value === '' || !(v > 0) ? null : Math.min(100, v) / 100); mountApp(); } }), '%');
  const goalsRow = canGoal ? el('div', { class: 'px-1 flex items-center gap-3 flex-wrap', 'data-mkc-goals': '1' }, el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Goals'),
    gIn('answered', 'Answer rate'), gIn('reached', 'Reached'), gIn('within5', 'In 5 min'), gIn('close', 'Lead \u2192 Serviced')) : null;
  // ── The gap behind a card (per Isaac, Dec 22 2026: "let me drill down into each of these and see more data. the main
  // thing is i want to see the gaps for those specific metrics with the leads creating the gap"). Each panel says how
  // far the month is from its goal (how many more it would have taken), where the shortfall comes from (by source and
  // by rep) and lists the calls or leads that make it up. Lists come from Plaibook's pull (gaps[ym]); Lead -> Serviced
  // is read here from the Pest AI leads and FieldRoutes. Phone numbers only.
  const GP = (S.gaps && S.gaps[ym]) || null;
  const fmtPh = (p) => { const d = String(p || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : (p || '\u2014'); };
  const when = (iso) => { const t = new Date(iso); if (!isFinite(t)) return String(iso || '').slice(0, 16); return t.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  const dur = (sec) => sec == null ? '\u2014' : sec < 3600 ? Math.round(sec / 60) + ' min' : sec < 86400 ? (Math.round(sec / 360) / 10) + ' hr' : (() => { const v = Math.round(sec / 8640) / 10; return v + (v === 1 ? ' day' : ' days'); })();
  const chName = (n) => { const c = chOf(n); return c == null ? (n || 'No source') : c; };
  const shortBy = (num, den, g) => g && den > 0 && num / den < g ? Math.ceil(g * den - num - 1e-9) : 0;
  const LIM = state._mkcDrillAll === drill ? 5000 : 150;
  const listMore = (n) => n > LIM ? el('div', { class: 'px-5 py-2 text-[11px]' }, el('button', { type: 'button', 'data-mkc-drillall': '1', style: { color: 'var(--accent)', fontWeight: '700' }, onclick: () => { state._mkcDrillAll = drill; mountApp(); } }, 'Show all ' + int(n))) : null;
  const gapHead = (title, line, tiles) => el('div', { class: 'px-5 py-3 flex flex-col gap-2' }, el('div', { class: 'flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, title), el('span', { class: 'text-[11px]', style: muted }, line),
      el('button', { type: 'button', class: 'ml-auto text-[11px] font-bold', style: { color: 'var(--accent)' }, onclick: () => { state._mkcDrill = ''; mountApp(); } }, 'Close')),
    el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, ...tiles.map(([k, v, c]) => el('div', { class: 'rounded-lg border', style: { padding: '8px 12px', minWidth: '130px', borderColor: 'var(--border)' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, k), el('div', { class: 'text-lg font-black tabular-nums', style: { color: c || 'var(--text)' } }, v)))));
  // Where the gap comes from: count the gap rows by a key, next to that key's total where one is known.
  const byKey = (rows, keyOf, totals, label, totLabel) => { const m = new Map(); for (const r of rows) { const k = keyOf(r) || '\u2014'; m.set(k, (m.get(k) || 0) + 1); }
    const all = rows.length, ks = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
    return tbl([th(label), th('In the gap', true), th('Share of gap', true), totals ? th(totLabel, true) : null, totals ? th('Gap rate', true) : null].filter(Boolean),
      ks.map(([k, v]) => { const T = totals ? totals.get(k) || 0 : 0; return tr([td(k, false, { fontWeight: '600' }), td(int(v), true), td(p0(r0(v, all)), true), totals ? td(T ? int(T) : '\u2014', true, T ? {} : subtle) : null, totals ? td(T ? p0(r0(v, T)) : '\u2014', true, T ? {} : subtle) : null].filter(Boolean)); })); };
  const two = (a, b) => el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '0', borderTop: '1px solid var(--border)' } }, el('div', { style: { borderRight: '1px solid var(--border)' } }, a), b);
  const sub2 = (t) => el('div', { class: 'px-5 pt-3 pb-1 text-[10px] uppercase tracking-wider font-semibold', style: muted }, t);
  const noList = (what) => el('div', { class: 'px-5 py-4 text-sm', style: muted }, what + ' arrive with the next Plaibook pull.');
  // Built at the end (it reads chOf, defined with the By source table below).
  const mkDrill = () => !drill ? null : (() => {
    if (drill === 'calls' || drill === 'ans') {
      const L = GP ? GP.missed.filter(r => keep({ name: r.src })) : null, mT = new Map();
      for (const r of (M.sources || []).filter(keep)) { const k = chName(r.name); mT.set(k, (mT.get(k) || 0) + (r.answered || 0) + (r.missed || 0)); }
      const gapN = shortBy(tot.answered, tot.answered + tot.missed, CG.answered), back = L ? L.filter(r => r.cb != null) : [], fast = back.filter(r => r.cb <= 900);
      return card(gapHead('Missed calls \u00b7 ' + lbl(ym), 'Inbound sales-queue calls nobody picked up, and whether we called them back',
          [['Missed', int(tot.missed), RD], ['Answer rate', p0(ansT), tc(ansT, CG.answered)], ['Short of goal by', CG.answered ? (gapN ? int(gapN) + ' calls' : 'At goal') : 'No goal', gapN ? RD : G],
           ['Called back', L ? p0(r0(back.length, L.length)) : '\u2014'], ['Inside 15 min', L ? p0(r0(fast.length, L.length)) : '\u2014'], ['Never called back', L ? int(L.length - back.length) : '\u2014', L && L.length - back.length ? RD : undefined]]),
        L ? two(el('div', {}, sub2('By source'), byKey(L, r => chName(r.src), mT, 'Source', 'Calls')), el('div', {}, sub2('By hour of day'), byKey(L, r => { const t = new Date(r.w); return isFinite(t) ? (t.getHours() % 12 || 12) + (t.getHours() < 12 ? ' am' : ' pm') : ''; }, null, 'Hour'))) : noList('Missed-call lists'),
        L ? el('div', {}, sub2('The calls \u00b7 newest first'), tbl([th('When'), th('Caller'), th('Line called'), th('Source'), th('Called back')],
          L.slice(0, LIM).map(r => tr([td(when(r.w)), td(fmtPh(r.p), false, { fontWeight: '600' }), td(fmtPh(r.line), false, subtle), td(chName(r.src)), td(r.cb == null ? 'Not yet' : 'after ' + dur(r.cb), true, r.cb == null ? { color: RD, fontWeight: '700' } : r.cb > 3600 ? { color: AM } : {})]))), listMore(L.length)) : null);
    }
    if (drill === 'reach' || drill === 'speed') {
      const isR = drill === 'reach', L = GP ? (isR ? GP.unreached : GP.slow).filter(r => keep({ name: r.src })) : null;
      const tS = new Map(), tR = new Map(); for (const r of fm) { const k = chName(r.name); tS.set(k, (tS.get(k) || 0) + (isR ? r.forms : r.timed)); }
      for (const r of ((M.reps && M.reps.leads) || [])) tR.set(r.name || '\u2014', (isR ? r.forms : r.timed) || 0);
      const gapN = isR ? shortBy(ftot.reached, ftot.forms, CG.reached) : shortBy(ftot.w5, ftot.timed, CG.within5);
      const bucket = (x) => x <= 900 ? '5\u201315 min' : x <= 3600 ? '15\u201360 min' : x <= 4 * 3600 ? '1\u20134 hours' : x <= 86400 ? '4\u201324 hours' : 'Over a day';
      return card(gapHead((isR ? 'Leads not reached' : 'Slow first response') + ' \u00b7 ' + lbl(ym), isR ? 'Form and message leads Plaibook does not mark contacted (no conversation, no reply)' : 'Form and message leads whose first response took over 5 minutes',
          isR ? [['Not reached', int(ftot.forms - ftot.reached), RD], ['Reached', p0(reachT), tc(reachT, CG.reached)], ['Short of goal by', CG.reached ? (gapN ? int(gapN) + ' leads' : 'At goal') : 'No goal', gapN ? RD : G], ['Form & message leads', int(ftot.forms)]]
            : [['Over 5 min', int(ftot.timed - ftot.w5), RD], ['Inside 5 min', p0(speedT), tc(speedT, CG.within5)], ['Short of goal by', CG.within5 ? (gapN ? int(gapN) + ' leads' : 'At goal') : 'No goal', gapN ? RD : G],
               ['Median wait', L && L.length ? dur(L.map(r => r.s).sort((a, b) => a - b)[Math.floor(L.length / 2)]) : '\u2014'], ['Over an hour', L ? int(L.filter(r => r.s > 3600).length) : '\u2014']]),
        L ? two(el('div', {}, sub2('By source'), byKey(L, r => chName(r.src), tS, 'Source', isR ? 'Form leads' : 'Timed leads')), el('div', {}, sub2(isR ? 'By rep' : 'By wait'), isR ? byKey(L, r => r.rep || 'Nobody worked it', tR, 'Rep', 'Form leads') : byKey(L, r => bucket(r.s), null, 'First response after'))) : noList(isR ? 'Unreached-lead lists' : 'Slow-lead lists'),
        L && !isR ? el('div', {}, sub2('By rep'), byKey(L, r => r.rep || 'Nobody worked it', tR, 'Rep', 'Timed leads')) : null,
        L ? el('div', {}, sub2('The leads \u00b7 newest first'), tbl([th('Arrived'), th('Phone'), th('Source'), th('Rep'), isR ? th('Plaibook status') : th('First response', true)],
          L.slice(0, LIM).map(r => tr([td(when(r.a)), td(fmtPh(r.p), false, { fontWeight: '600' }), td(chName(r.src)), td(r.rep || 'Nobody', false, r.rep ? {} : { color: RD }), isR ? td(r.st || '\u2014', false, subtle) : td(dur(r.s), true, r.s > 3600 ? { color: RD, fontWeight: '700' } : { color: AM })]))), listMore(L.length)) : null);
    }
    // Lead -> Serviced: each Pest AI lead this month against the Office Staff sales on its phone (sold on or after it came in).
    const AL = typeof mkpAllLeads === 'function' ? mkpAllLeads() : null, subs = state.reportingSubscriptions || [];
    if (!AL || !subs.length) return card(gapHead('Leads not serviced \u00b7 ' + lbl(ym), 'Needs Pest AI leads and FieldRoutes loaded', []));
    const p10 = (v) => String(v || '').replace(/\D/g, '').slice(-10), byP = new Map();
    for (const r of subs) { if (String(r.sold_by_type || '').trim() !== 'Office Staff') continue; const p = p10(r.phone); if (p) (byP.get(p) || byP.set(p, []).get(p)).push(r); }
    const stg = (t) => String(t || '').replace(/^.*\u00b7\s*/, '').replace(/^[^A-Za-z]+/, '').trim() || 'No stage';
    const rows = []; for (const l of AL.leads) { if (String(l.d).slice(0, 7) !== ym) continue;
      const ss = (byP.get(l.p) || []).filter(r => String(r.sold_date || '').slice(0, 10) >= l.d).sort((a, b) => String(a.sold_date) < String(b.sold_date) ? -1 : 1);
      const sd = ss.find(r => !!r.initial_serviced_date || String(r.initial_status || '').toLowerCase() === 'completed'), pend = ss.find(r => String(r.initial_status || '').toLowerCase() === 'pending');
      const why = sd ? 'Serviced' : pend ? 'Booked, initial not done yet' : ss.length ? 'Sold, initial ' + (String(ss[0].initial_status || 'none').toLowerCase()) : 'Not sold \u00b7 ' + stg(l.stage);
      rows.push({ l, why, sold: (sd || pend || ss[0] || {}).sold_date || '', ch: l.prov === 'Unmapped' ? 'Unmapped GHL source' : l.prov }); }
    const gap = rows.filter(r => r.why !== 'Serviced'), nS = rows.length - gap.length, gapN = shortBy(nS, rows.length, CG.close);
    const chT = new Map(); for (const r of rows) chT.set(r.ch, (chT.get(r.ch) || 0) + 1);
    const ord = (w) => /^Booked/.test(w) ? 0 : /^Sold/.test(w) ? 1 : /Needs Follow/i.test(w) ? 2 : /No Contact/i.test(w) ? 3 : /New Lead|AI Calls/i.test(w) ? 4 : /Lost/i.test(w) ? 6 : 5;
    const L = gap.slice().sort((a, b) => ord(a.why) - ord(b.why) || (a.l.d < b.l.d ? 1 : -1));
    return card(gapHead('Leads not serviced \u00b7 ' + lbl(ym), 'Every Pest AI lead this month and where it stands: matched to Office Staff sales on the same phone (FieldRoutes)',
        [['Leads', int(rows.length)], ['Serviced', int(nS) + ' \u00b7 ' + p0(r0(nS, rows.length)), tc(r0(nS, rows.length), CG.close)], ['Short of goal by', CG.close ? (gapN ? int(gapN) + ' leads' : 'At goal') : 'No goal', gapN ? RD : G],
         ['Booked, waiting', int(gap.filter(r => /^Booked/.test(r.why)).length), AM], ['Not sold', int(gap.filter(r => /^Not sold/.test(r.why)).length), RD]]),
      two(el('div', {}, sub2('Where each lead stands'), byKey(gap, r => r.why, null, 'Stage')), el('div', {}, sub2('By source'), byKey(gap, r => r.ch, chT, 'Source', 'Leads'))),
      el('div', {}, sub2('The leads \u00b7 booked first, then by Pest AI stage'), tbl([th('Lead in'), th('Phone'), th('Source'), th('Market'), th('Where it stands')],
        L.slice(0, LIM).map(r => tr([td(r.l.d), td(fmtPh(r.l.p), false, { fontWeight: '600' }), td(r.ch), td(r.l.market || '\u2014', false, subtle), td(r.why, false, /^Booked/.test(r.why) ? { color: AM, fontWeight: '700' } : /^Not sold/.test(r.why) ? { color: RD } : {})]))), listMore(L.length)));
  })();
  // ── Daily grid ──
  const dl = (k) => { const t = new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10))); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][t.getDay()] + ' ' + t.getDate(); };
  const hcell = (v, g, fmtv, tip) => { const c = v == null ? null : tc(v, g); return el('td', { class: 'px-2 py-1.5 text-right tabular-nums', title: tip || '', style: Object.assign({ borderLeft: '1px solid var(--border)' }, v == null ? subtle : c ? { background: c, color: '#fff', fontWeight: '700' } : {}) }, v == null ? '\u00b7' : fmtv(v)); };
  const gRow = (label, vals, g, fmtv, tips) => tr([td(label, false, { fontWeight: '700' }), ...vals.map((v, i) => hcell(v, g, fmtv, tips ? tips[i] : ''))]);
  const grid = card(hdr('Daily pulse \u00b7 last 14 days', 'Green = at goal \u00b7 amber = within 20% \u00b7 red = below. Lead \u2192 Serviced is that day\u2019s serviced new sales \u00f7 that day\u2019s leads'),
    tbl([th('Metric'), ...DAYS.map(k => th(dl(k), true))], [
      gRow('Calls in', series.calls, null, int),
      gRow('Answer rate', series.ans, CG.answered, p0, DAYS.map(k => callDay[k] ? callDay[k].answered + ' of ' + (callDay[k].answered + callDay[k].missed) + ' answered' : '')),
      gRow('Reached', series.reach, CG.reached, p0, DAYS.map(k => leadDay[k] ? leadDay[k].reached + ' of ' + leadDay[k].forms + ' form and message leads' : '')),
      gRow('Speed to lead (5 min)', series.speed, CG.within5, p0, DAYS.map(k => leadDay[k] ? leadDay[k].within5 + ' of ' + leadDay[k].timed + ' timed leads inside 5 min' : '')),
      gRow('Lead \u2192 Serviced', series.close, CG.close, p0, DAYS.map(k => closeDay[k] ? closeDay[k].sd + ' serviced of ' + closeDay[k].leads + ' leads' : ''))]));
  grid.setAttribute('data-mkc-grid', '1');
  // ── By source (channels, as the Lead flow table names them) | By rep ──
  const chOf = (name) => { const m = srcOf(name); if (m.fr === MKC_NOT) return null; return m.fr ? _mklChannelOfSource(m.fr) : (name || 'No source'); };
  const CH = new Map(), cr = (n) => CH.get(n) || CH.set(n, { name: n, calls: 0, answered: 0, missed: 0, forms: 0, reached: 0, timed: 0, w5: 0, leads: 0, sd: 0, un: false, oc: 0, cl: 0, ib: 0, ibS: 0, ob: 0, obS: 0, bo: 0, boS: 0 }).get(n);
  for (const r of (M.sources || []).filter(keep)) { const c = chOf(r.name); if (c == null) continue; const o = cr(c); o.calls += r.calls || 0; o.answered += r.answered || 0; o.missed += r.missed || 0; if (!srcOf(r.name).fr) o.un = true; }
  for (const r of (M.forms || []).filter(keep)) { const c = chOf(r.name); if (c == null) continue; const o = cr(c); o.forms += r.forms || 0; o.reached += r.reached || 0; o.timed += r.timed || 0; o.w5 += r.within5 || 0; if (!srcOf(r.name).fr) o.un = true; }
  if (D) for (const k in D.ch) { const o = cr(k); o.leads += D.ch[k].leads || 0; o.sd += D.ch[k].sd || 0; }
  // Calls out and conversion by who made the call (per Isaac, Dec 22 2026): outbound calls by the source on the call;
  // of the form and message leads, the ones that had an inbound sales conversation (they called us) against the ones
  // reached only on an outbound call (we called them), each with its sold rate (Plaibook's sold, Sales page leads).
  for (const r of (M.outCalls || []).filter(keep)) { const c = chOf(r.name); if (c == null) continue; cr(c).oc += r.calls || 0; }
  for (const r of (M.conv || []).filter(keep)) { const c = chOf(r.name); if (c == null) continue; const o = cr(c); o.cl += r.leads || 0; o.ib += r.inb || 0; o.ibS += r.inbSold || 0; o.ob += r.out || 0; o.obS += r.outSold || 0; o.bo += r.both || 0; o.boS += r.bothSold || 0; }
  const hasConv = Array.isArray(M.conv), cvIn = (o) => r0(o.ibS, o.ib), cvOut = (o) => r0(o.obS - o.boS, o.ob - o.bo);
  const chRows = [...CH.values()].filter(o => o.calls + o.forms + o.leads + o.sd + o.oc > 0).sort((a, b) => (b.leads + b.forms) - (a.leads + a.forms) || b.calls - a.calls);
  const nameKey = (n) => String(n || '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const RP = new Map(), rr = (n) => { const k = nameKey(n); return RP.get(k) || RP.set(k, { name: n, answered: 0, leads: 0, timed: 0, w5: 0, sd: 0 }).get(k); };
  for (const r of ((M.reps && M.reps.calls) || [])) if (r.name) rr(r.name).answered += r.answered || 0;
  for (const r of ((M.reps && M.reps.leads) || [])) if (r.name) { const o = rr(r.name); o.leads += r.leads || 0; o.timed += r.timed || 0; o.w5 += r.within5 || 0; }
  if (D) for (const k in D.rep) if (k !== 'No rep' && (D.rep[k].sd || 0) > 0 && RP.has(nameKey(k))) rr(k).sd += D.rep[k].sd || 0;
  const rpRows = [...RP.values()].filter(o => o.answered + o.leads > 0).sort((a, b) => b.leads - a.leads || b.answered - a.answered);
  const byRep = state._mkcTab === 'rep';
  const sv = (v, g) => v == null ? subtle : g ? { color: tc(v, g), fontWeight: '700' } : {};
  const srcTbl = tbl([th('Source'), th('Leads', true, 'Pest AI leads this month, as the Lead flow table counts them'), th('Calls in', true), th('Answer rate', true), th('Reached', true, 'Form and message leads Plaibook marks contacted'), th('Speed to lead', true, 'First response inside 5 minutes, of the leads Plaibook could time'), th('Lead \u2192 Serviced', true, 'Serviced initials \u00f7 leads (FieldRoutes, last touch)'), th('Serviced', true)],
    [...chRows.map(o => { const a = r0(o.answered, o.answered + o.missed), re = r0(o.reached, o.forms), sp0 = r0(o.w5, o.timed), cl = r0(o.sd, o.leads);
      return tr([td(o.un ? el('span', {}, o.name, el('span', { class: 'font-normal', style: subtle }, ' \u00b7 not mapped')) : o.name, false, { fontWeight: '600' }), td(int(o.leads), true, o.leads ? {} : subtle), td(int(o.calls), true, o.calls ? {} : subtle),
        el('td', { class: 'px-3 py-1.5 whitespace-nowrap text-right tabular-nums', title: o.answered + ' of ' + (o.answered + o.missed), style: sv(a, CG.answered) }, p0(a)),
        el('td', { class: 'px-3 py-1.5 whitespace-nowrap text-right tabular-nums', title: o.reached + ' of ' + o.forms, style: sv(re, CG.reached) }, p0(re)),
        el('td', { class: 'px-3 py-1.5 whitespace-nowrap text-right tabular-nums', title: o.w5 + ' of ' + o.timed, style: sv(sp0, CG.within5) }, p0(sp0)),
        td(p0(cl), true, sv(cl, CG.close)), td(int(o.sd), true, o.sd ? {} : subtle)]); }),
      tr([td('Total'), td(int(D ? D.leads : 0), true), td(int(tot.calls), true), td(p0(ansT), true), td(p0(reachT), true), td(p0(speedT), true), td(p0(closeT), true), td(int(D ? sdOf(D.ch) : 0), true)], true)]);
  // Calls out, calls in and conversion by call direction, under the By source table (per Isaac, Dec 22 2026: "with these
  // outbound call attempts ... we will have much higher conversion if we get THEM to call US back").
  const cvT = chRows.reduce((t, o) => { for (const k of ['oc', 'calls', 'cl', 'ib', 'ibS', 'ob', 'obS', 'bo', 'boS']) t[k] += o[k]; return t; }, { oc: 0, calls: 0, cl: 0, ib: 0, ibS: 0, ob: 0, obS: 0, bo: 0, boS: 0 });
  const lift = (o) => { const a = cvIn(o), b = cvOut(o); return a != null && b > 0 && o.ib >= 10 && o.ob - o.bo >= 10 ? a / b : null; };
  const cvRow = (o, total) => tr([td(total ? 'Total' : o.un ? el('span', {}, o.name, el('span', { class: 'font-normal', style: subtle }, ' \u00b7 not mapped')) : o.name, false, { fontWeight: '600' }),
    td(int(o.oc), true, o.oc ? {} : subtle), td(int(o.calls), true, o.calls ? {} : subtle), td(int(o.cl), true, o.cl ? {} : subtle),
    td(int(o.ib), true, o.ib ? {} : subtle), el('td', { class: 'px-3 py-1.5 whitespace-nowrap text-right tabular-nums', title: o.ibS + ' sold of ' + o.ib + ' who called in', style: { fontWeight: '700' } }, p0(cvIn(o))),
    td(int(o.ob - o.bo), true, o.ob - o.bo ? {} : subtle), el('td', { class: 'px-3 py-1.5 whitespace-nowrap text-right tabular-nums', title: (o.obS - o.boS) + ' sold of ' + (o.ob - o.bo) + ' reached only by an outbound call', style: { fontWeight: '700' } }, p0(cvOut(o))),
    td(lift(o) != null ? (Math.round(lift(o) * 10) / 10) + '\u00d7' : '\u2014', true, lift(o) != null ? { color: lift(o) >= 1 ? G : RD, fontWeight: '800' } : subtle)], total);
  const cvLine = (() => { const a = cvIn(cvT), b = cvOut(cvT); if (a == null || b == null) return '';
    return 'Form and message leads who called us sold ' + p0(a) + ' of the time, against ' + p0(b) + ' for leads we only reached by calling out' + (b > 0 ? ' (' + (Math.round(a / b * 10) / 10) + '\u00d7)' : '') + '. Called in = an inbound sales conversation on the lead, whether or not we also called them.'; })();
  const convCard = card(hdr('Inbound vs outbound \u00b7 ' + lbl(ym), cvLine || 'Plaibook sold rate of form and message leads, by whether they called us or we reached them'),
    hasConv ? tbl([th('Source'), th('Calls out', true, 'Outbound calls, every line, by the source on the call'), th('Calls in', true, 'Inbound sales-queue calls'), th('Form leads', true, 'Form and message leads on the Sales page'),
      th('Called us', true, 'Leads with an inbound sales conversation'), th('Sold \u00b7 called us', true, 'Sold \u00f7 leads who called us'), th('Reached by outbound only', true, 'Leads whose only sales conversation was a call we made'), th('Sold \u00b7 outbound only', true, 'Sold \u00f7 leads reached only by our outbound call'), th('Called-us lift', true, 'How many times the called-us sold rate is the outbound-only rate (10+ leads on each side)')],
      [...chRows.filter(o => o.oc + o.calls + o.cl > 0).sort((a, b) => b.cl - a.cl || b.oc - a.oc).map(o => cvRow(o)), cvRow(Object.assign({ name: 'Total' }, cvT), true)])
      : el('div', { class: 'px-5 py-4 text-sm', style: muted }, 'Calls out and conversion by call direction arrive with the next Plaibook pull.'));
  convCard.setAttribute('data-mkc-conv', '1');
  const rt = rpRows.reduce((t, o) => { t.a += o.answered; t.l += o.leads; t.t += o.timed; t.w += o.w5; t.s += o.sd; return t; }, { a: 0, l: 0, t: 0, w: 0, s: 0 });
  const repTbl = tbl([th('Rep'), th('Calls answered', true, 'Inbound sales-queue calls this rep picked up'), th('Leads worked', true, 'Leads Plaibook says this rep worked on a call or text'), th('Speed to lead', true, 'Of the form and message leads they worked, first response inside 5 minutes'), th('Lead \u2192 Serviced', true, 'Their serviced initials (FieldRoutes, sold by) \u00f7 leads worked'), th('Serviced', true)],
    [...rpRows.map(o => { const sp0 = r0(o.w5, o.timed), cl = r0(o.sd, o.leads);
      return tr([td(o.name, false, { fontWeight: '600' }), td(int(o.answered), true, o.answered ? {} : subtle), td(int(o.leads), true, o.leads ? {} : subtle),
        el('td', { class: 'px-3 py-1.5 whitespace-nowrap text-right tabular-nums', title: o.w5 + ' of ' + o.timed, style: sv(sp0, CG.within5) }, p0(sp0)), td(p0(cl), true, sv(cl, CG.close)), td(int(o.sd), true, o.sd ? {} : subtle)]); }),
      tr([td('Total'), td(int(rt.a), true), td(int(rt.l), true), td(p0(r0(rt.w, rt.t)), true), td(p0(r0(rt.s, rt.l)), true), td(int(rt.s), true)], true)]);
  const mainTbl = card(hdr(byRep ? 'By rep \u00b7 ' + lbl(ym) : 'By source \u00b7 ' + lbl(ym), '', seg([['source', 'By source'], ['rep', 'By rep']], byRep ? 'rep' : 'source', (v) => { state._mkcTab = v; })),
    byRep ? (rpRows.length ? repTbl : el('div', { class: 'px-5 py-4 text-sm', style: muted }, 'Rep numbers arrive with the next Plaibook pull.')) : srcTbl);
  mainTbl.setAttribute('data-mkc-main', byRep ? 'rep' : 'source');
  const detail = el('details', { class: 'card overflow-hidden', 'data-mkc-detail': '1' }, el('summary', { class: 'px-5 py-3 text-sm font-bold cursor-pointer' }, 'Detail \u00b7 needs attention, calls by source or queue, missed calls by hour, Plaibook\u2019s lead-source table'),
    el('div', { class: 'flex flex-col gap-4', style: { padding: '0 0 12px' } }, ...[exCard, scoreCard, callsCard, heatCard, speedCard, funnelCard].filter(Boolean)));
  return el('div', { class: 'flex flex-col gap-4' }, ...[head, strip, (() => { const d = mkDrill(); if (d) d.setAttribute('data-mkc-drill', drill); return d; })(), goalsRow, grid, mainTbl, (() => { try { return typeof mkcLeadSourcesCard === 'function' ? mkcLeadSourcesCard(ym) : null; } catch (e) { console.warn('[calls] lead sources', e); return null; } })(), convCard, detail, mapCard, errs].filter(Boolean));
}
// Goals the Calls tab reads against (placeholders until Isaac sets them). An admin types them on the tab; saved as the
// admin rule "callGoals" (fractions). Close rate has no default: uncoloured until a goal is typed.
const MKC_GOALS = { answered: 0.9, reached: 0.8, within5: 0.5 };
function mkcGoals() { const R = (typeof _adminRules === 'function') ? _adminRules() : null, g = (R && R.callGoals) || {};
  const o = Object.assign({}, MKC_GOALS, { close: null }); for (const k of ['answered', 'reached', 'within5', 'close']) if (k in g) o[k] = g[k] > 0 ? Number(g[k]) : null; return o; }
function setMkcGoals(k, v) { const R = (typeof _adminRules === 'function') ? _adminRules() : null, g = Object.assign({}, (R && R.callGoals) || {}); g[k] = v; _setAdminRule('callGoals', g);
  try { if (typeof saveIndicatorConfigToSupabase === 'function') saveIndicatorConfigToSupabase().catch(() => {}); } catch (e) { /* syncs on the next save */ } }

// ── Lead sources (per Isaac, Dec 31 2026: build Plaibook's Lead Source Performance table "to follow OUR rules ... im open to
// making it better than what plaibook has"). Three views on one card, all on the app's own rules:
//   Leads     = Pest AI opportunities that arrived in the month, on their last-touch channel and the lead's market (mkpAllLeads,
//               the Dashboard's Leads).
//   Qualified = of those leads, the ones Plaibook counts qualified, matched by phone in the arrival month (plaibook_calls.qual).
//   Booked    = of those leads, the ones that became a FieldRoutes new sale: each new sale is matched to its latest Pest AI
//               lead by phone / email (mklMonth → r._mklLead); sales in the lead's month and the two after count, once per lead.
//   New sales, Revenue = FieldRoutes new sales in the month on the sale's last-touch channel and office (mklMonth, the
//               Dashboard's New sales and contract value), whatever month their lead came in. These tie to spend.
//   Spend     = QuickBooks / ad-platform spend by channel and office (the Spend tab, mklMonth), so cost per lead, cost per
//               sale and ROAS sit beside the funnel — Plaibook's table has none of these.
//   Close rate = booked ÷ qualified; Lead → Booked = booked ÷ leads (Isaac's names, Dec 10 2026). Under 5 in the bottom of a rate, the cell reads "a of b" instead of a percent.
//   Trend      = the same numbers for the last six months, one measure at a time.
//   Reasons    = why leads didn't qualify (Plaibook's unqualified reason) and why qualified leads didn't buy (its not-sold
//               reason), each matched to our lead by phone, so every reason sits under OUR channel and market
//               (plaibook_calls.reasons, written hourly by the server).
const MKLS_MONTHS = 6;
function mkcLeadSourcesData(ym) {
  const AL = typeof mkpAllLeads === 'function' ? mkpAllLeads() : null;
  const D = typeof mklMonth === 'function' ? (() => { try { return mklMonth(ym); } catch (e) { return null; } })() : null;
  if (!AL && !D) return null;
  const PB = typeof _plaibookCallsStore === 'function' ? _plaibookCallsStore() : null;
  const Qm = PB && PB.qual && PB.qual[ym], qSet = Qm && Array.isArray(Qm.p) ? new Set(Qm.p) : null;
  const Rm = PB && PB.reasons && PB.reasons[ym];
  const uMap = Rm && Array.isArray(Rm.u) ? new Map(Rm.u) : null, nsMap = Rm && Array.isArray(Rm.ns) ? new Map(Rm.ns) : null;
  const shown = (c) => typeof _mkxShown !== 'function' || _mkxShown(c);
  const chOf = (l) => l.prov === 'Unmapped' ? 'Unmapped GHL source' : (l.prov || 'Unknown'), mkOf = (l) => l.market || 'No branch';
  const Z = () => ({ l: 0, q: 0, b: 0, s: 0, cv: 0, sp: 0 });
  const X = {};   // market -> channel -> Z
  const at = (m, c) => { const o = X[m] || (X[m] = {}); return o[c] || (o[c] = Z()); };
  const un = [], ns = [];   // [{ reason, ch, mk }]
  for (const l of ((AL && AL.leads) || [])) {
    if (String(l.d || '').slice(0, 7) !== ym) continue;
    const c = chOf(l); if (!shown(c)) continue;
    const z = at(mkOf(l), c); z.l++;
    const p = String(l.p || '').replace(/\D/g, '').slice(-10); if (p.length !== 10) continue;
    if (qSet && qSet.has(p)) z.q++;
    if (uMap && uMap.has(p)) un.push({ reason: uMap.get(p), ch: c, mk: mkOf(l) });
    if (nsMap && nsMap.has(p)) ns.push({ reason: nsMap.get(p), ch: c, mk: mkOf(l) });
  }
  // Booked: new sales whose matched lead arrived this month, sold this month or in the two after (up to today), once per lead.
  const nowYm = typeof _mklYm === 'function' ? _mklYm(new Date()) : ym, bookedKeys = new Set();
  for (let k = 0; k <= 2; k++) { const m = typeof _mklShift === 'function' ? _mklShift(ym, k) : ym; if (m > nowYm || (k && m === ym)) break;
    const DM = k === 0 ? D : (() => { try { return mklMonth(m); } catch (e) { return null; } })();
    for (const r of ((DM && DM.sales) || [])) { const l = r && r._mklLead; if (!l || String(l.d || '').slice(0, 7) !== ym) continue;
      const c = chOf(l); if (!shown(c)) continue; const key = String(l.id || l.p || '') + '|' + String(l.d || ''); if (bookedKeys.has(key)) continue; bookedKeys.add(key); at(mkOf(l), c).b++; } }
  if (D && D.x) for (const m in D.x) for (const c in D.x[m]) { if (!shown(c)) continue; const v = D.x[m][c], z = at(m, c); z.s += v.s || 0; z.cv += v.cv || 0; z.sp += v.spend || 0; }
  // Channel spend that isn't split to an office yet still belongs to the channel row.
  const chSpend = {}; if (D && D.ch) for (const c in D.ch) chSpend[c] = Number(D.ch[c].spend) || 0;
  return { ym, X, chSpend, hasQ: !!qSet, hasR: !!Rm, un, ns, hasSpend: !!(D && D.hasSpend), hasSubs: !!(D && D.hasSubs) };
}
function mkcReasonLabel(r) {
  const s = String(r || '').trim(); if (!s || /^no_reason/i.test(s)) return 'No reason recorded';
  const t = s.replace(/^(obj|reason):/i, '').replace(/[_-]+/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'No reason recorded';
}
function mkcLeadSourcesCard(ym) {
  const L = mkcLeadSourcesData(ym); if (!L) return null;
  const view = state._mklsView === 'trend' ? 'trend' : state._mklsView === 'reasons' ? 'reasons' : 'perf';
  const by = state._mklsBy === 'mk' ? 'mk' : 'ch';
  const muted = { color: 'var(--text-muted)' }, subtle = { color: 'var(--text-subtle)' };
  const int = (v) => Math.round(v || 0).toLocaleString('en-US');
  const usd0 = (v) => v == null || !isFinite(v) ? '\u2014' : '$' + Math.round(v).toLocaleString('en-US');
  const usdK = (v) => v == null || !isFinite(v) ? '\u2014' : Math.abs(v) >= 1000 ? '$' + (v / 1000).toFixed(1) + 'k' : '$' + Math.round(v).toLocaleString('en-US');
  const nm = (k) => k === 'No branch' ? 'No market' : k === 'Unmapped GHL source' ? 'Unmapped Pest AI source' : k;
  const lbl = (k) => typeof reportingMonthLbl === 'function' ? reportingMonthLbl(k) : k;
  const add = (a, z) => { a.l += z.l; a.q += z.q; a.b += z.b; a.s += z.s; a.cv += z.cv; a.sp += z.sp; return a; }, Z = () => ({ l: 0, q: 0, b: 0, s: 0, cv: 0, sp: 0 });
  // Groups: parent = channel (kids = markets) or market (kids = channels).
  const groupsOf = (LL, b) => { const G = new Map();
    for (const m in LL.X) for (const c in LL.X[m]) { const [k, kid] = b === 'ch' ? [c, m] : [m, c];
      const g = G.get(k) || G.set(k, { tot: Z(), kids: new Map() }).get(k); add(g.tot, LL.X[m][c]); g.kids.set(kid, add(g.kids.get(kid) || Z(), LL.X[m][c])); }
    // Spend on a channel that isn't split to an office yet: kept on the channel row (and in the total), shown as its own market line.
    if (b === 'ch') for (const c in LL.chSpend) { const g = G.get(c); const left = LL.chSpend[c] - (g ? g.tot.sp : 0); if (left > 0.5) { const gg = g || G.set(c, { tot: Z(), kids: new Map() }).get(c); gg.tot.sp += left; gg.kids.set('Not split to an office', add(gg.kids.get('Not split to an office') || Z(), Object.assign(Z(), { sp: left }))); } }
    return [...G.entries()].filter(([, g]) => g.tot.l || g.tot.s || g.tot.sp > 0.5).sort((a, b2) => b2[1].tot.l - a[1].tot.l || b2[1].tot.s - a[1].tot.s || a[0].localeCompare(b2[0])); };
  const seg = (opts, cur, set) => el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...opts.map(([v, t]) => el('button', { type: 'button', class: 'px-2.5 py-1 text-[11px] font-semibold', style: cur === v ? { background: 'var(--text)', color: 'var(--bg)' } : { color: 'var(--text-muted)' }, onclick: () => { set(v); mountApp(); } }, t)));
  const th = (t, r, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (v, r, st) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: st || {} }, v);
  // A rate: "a of b" when the bottom is under 5 (too few to read as a percent), else a percent.
  const rate = (a, b, ok) => { if (!ok) return ['\u2014', subtle]; if (!(b > 0)) return ['\u2014', subtle]; if (b < 5) return [int(a) + ' of ' + int(b), subtle]; return [Math.round(a / b * 100) + '%', {}]; };
  const head = el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
    el('div', {}, el('h3', { class: 'card-h' }, 'Lead sources \u00b7 ' + lbl(ym)),
      el('div', { class: 'text-[11px] mt-0.5', style: muted }, 'Our rules: Pest AI leads by last touch, qualified by Plaibook (matched by phone), sold and revenue from FieldRoutes, spend from the Spend tab.')),
    el('span', { class: 'ml-auto' }),
    seg([['perf', 'Lead source performance'], ['trend', 'Trend'], ['reasons', 'Unqualified reasons']], view, (v) => { state._mklsView = v; }));
  const notes = [];
  if (!L.hasQ) notes.push('Plaibook\u2019s qualified leads are not in for ' + lbl(ym) + ' (it holds the last six months), so Qualified and Close rate read \u2014.');
  if (!L.hasSpend) notes.push('No spend for ' + lbl(ym) + ' yet, so the cost columns read \u2014.');
  const noteEl = notes.length ? el('div', { class: 'px-5 pb-2 text-[11px] font-semibold', style: { color: '#A9441F' } }, notes.join(' ')) : null;
  const wrap = (tbl) => el('div', { class: 'scroll-x', style: { overflowX: 'auto', borderTop: '1px solid var(--border)' } }, tbl);
  let body;
  if (view === 'perf') {
    const rows = groupsOf(L, by), T = rows.reduce((a, [, g]) => add(a, g.tot), Z());
    const open = state._mklsOpen || (state._mklsOpen = new Set());
    const cells = (z) => { const qp = rate(z.q, z.l, L.hasQ), cr = rate(z.b, z.q, L.hasQ), lb = rate(z.b, z.l, true);
      return [td(int(z.l), true, z.l ? {} : subtle), td(T.l > 0 ? (z.l / T.l * 100).toFixed(z.l / T.l < 0.1 ? 1 : 0) + '%' : '\u2014', true, z.l ? {} : subtle),
        td(L.hasQ ? int(z.q) : '\u2014', true, z.q ? {} : subtle), td(qp[0], true, qp[1]), td(int(z.b), true, z.b ? {} : subtle), td(cr[0], true, cr[1]), td(lb[0], true, lb[1]), td(int(z.s), true, z.s ? {} : subtle),
        td(usdK(z.cv), true, z.cv ? {} : subtle), td(z.sp > 0.5 ? usdK(z.sp) : '\u2014', true, z.sp > 0.5 ? {} : subtle),
        td(z.sp > 0.5 && z.l > 0 ? usd0(z.sp / z.l) : '\u2014', true, z.sp > 0.5 && z.l > 0 ? {} : subtle),
        td(z.sp > 0.5 && z.s > 0 ? usd0(z.sp / z.s) : '\u2014', true, z.sp > 0.5 && z.s > 0 ? {} : subtle),
        td(z.sp > 0.5 && z.cv > 0 ? (z.cv / z.sp).toFixed(1) + '\u00d7' : '\u2014', true, z.sp > 0.5 && z.cv > 0 ? {} : subtle)]; };
    const tr = [];
    for (const [k, g] of rows) { const id = by + ':' + k, isOpen = open.has(id), kids = [...g.kids.entries()].filter(([, z]) => z.l || z.s || z.sp > 0.5).sort((a, b) => b[1].l - a[1].l || b[1].s - a[1].s);
      tr.push(el('tr', { class: 'border-t cursor-pointer', 'data-mkls-row': k, style: { borderColor: 'var(--border)' }, onclick: () => { isOpen ? open.delete(id) : open.add(id); mountApp(); } },
        td(el('span', { class: 'font-semibold' }, (isOpen ? '\u25be ' : '\u25b8 ') + nm(k), kids.length > 1 ? el('span', { class: 'font-normal text-[11px]', style: subtle }, ' (' + kids.length + ' ' + (by === 'ch' ? 'markets' : 'channels') + ')') : null)), ...cells(g.tot)));
      if (isOpen) for (const [kk, z] of kids) tr.push(el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } }, td(el('span', { style: { paddingLeft: '18px' } }, nm(kk))), ...cells(z))); }
    tr.push(el('tr', { style: { borderTop: '2px solid var(--text)', fontWeight: '800' } }, td('Total'), ...cells(T)));
    const csv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const lines = [[by === 'ch' ? 'Channel' : 'Market', by === 'ch' ? 'Market' : 'Channel', 'Leads', 'Qualified', 'Booked', 'New sales', 'Revenue', 'Spend'].map(esc).join(',')];
      for (const [k, g] of rows) { lines.push([nm(k), 'All', g.tot.l, L.hasQ ? g.tot.q : '', g.tot.b, g.tot.s, Math.round(g.tot.cv), Math.round(g.tot.sp)].map(esc).join(','));
        for (const [kk, z] of g.kids) lines.push([nm(k), nm(kk), z.l, L.hasQ ? z.q : '', z.b, z.s, Math.round(z.cv), Math.round(z.sp)].map(esc).join(',')); }
      const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); const a = el('a', { href: url, download: 'RIDD-lead-sources-' + ym + '.csv' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); };
    body = [
      el('div', { class: 'px-5 pb-2 flex items-center gap-3 flex-wrap' }, seg([['ch', 'By channel'], ['mk', 'By market']], by, (v) => { state._mklsBy = v; }),
        el('span', { class: 'text-[11px]', style: muted }, 'Click a row to split it by ' + (by === 'ch' ? 'market' : 'channel') + '. Booked = these leads that became a new sale. New sales and revenue are every new sale in the month (they tie to spend).'),
        el('span', { class: 'ml-auto' }), el('button', { type: 'button', class: 'rounded border px-2.5 py-1 text-[11px] font-semibold', 'data-mkls-csv': '1', style: { borderColor: 'var(--border-2)' }, onclick: csv }, 'Download CSV')),
      wrap(el('table', { class: 'w-full text-xs', 'data-mkls-perf': '1', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, th(by === 'ch' ? 'Source' : 'Market'), th('Leads', true, 'Pest AI leads that arrived this month, on their last-touch channel'), th('% of leads', true),
          th('Qualified', true, 'Of these leads, the ones Plaibook counts qualified, matched by phone'), th('Qual %', true, 'Qualified \u00f7 leads'),
          th('Booked', true, 'Of these leads, the ones that became a FieldRoutes new sale (sold this month or the two after)'), th('Close rate', true, 'Booked \u00f7 qualified'), th('Lead \u2192 Booked', true, 'Booked \u00f7 leads'),
          th('New sales', true, 'FieldRoutes new sales this month on their last-touch channel and office, whatever month the lead came in'), th('Revenue', true, 'Contract value of those new sales'), th('Spend', true, 'Spend tab: QuickBooks and ad-platform spend, by channel and office'),
          th('Cost / lead', true), th('Cost / sale', true), th('ROAS', true, 'Revenue \u00f7 spend'))),
        el('tbody', {}, ...tr)))];
  } else if (view === 'trend') {
    const months = []; for (let i = MKLS_MONTHS - 1; i >= 0; i--) months.push(typeof _mklShift === 'function' ? _mklShift(ym, -i) : ym);
    const data = months.map(m => m === ym ? L : mkcLeadSourcesData(m));
    const meas = ['leads', 'qualp', 'booked', 'close', 'lb', 'sold', 'rev', 'cpl', 'cps'].includes(state._mklsMeas) ? state._mklsMeas : 'leads';
    const MEAS = { leads: ['Leads', (z) => z.l, int], qualp: ['Qual %', (z, D) => D && D.hasQ && z.l ? z.q / z.l : null, (v) => Math.round(v * 100) + '%'], booked: ['Booked', (z) => z.b, int],
      close: ['Close rate', (z, D) => D && D.hasQ && z.q ? z.b / z.q : null, (v) => Math.round(v * 100) + '%'], lb: ['Lead \u2192 Booked', (z) => z.l ? z.b / z.l : null, (v) => Math.round(v * 100) + '%'], sold: ['New sales', (z) => z.s, int], rev: ['Revenue', (z) => z.cv, usdK],
      cpl: ['Cost / lead', (z) => z.sp > 0.5 && z.l ? z.sp / z.l : null, usd0], cps: ['Cost / sale', (z) => z.sp > 0.5 && z.s ? z.sp / z.s : null, usd0] };
    const [, get, f] = MEAS[meas];
    const keys = new Set(); const G = data.map(D => D ? new Map(groupsOf(D, by)) : new Map()); G.forEach(g => g.forEach((_, k) => keys.add(k)));
    const order = [...keys].sort((a, b) => ((G[G.length - 1].get(b) || { tot: Z() }).tot.l - (G[G.length - 1].get(a) || { tot: Z() }).tot.l) || a.localeCompare(b));
    const val = (i, k) => { const g = G[i].get(k); if (!g) return null; const v = get(g.tot, data[i]); return v == null || !isFinite(v) ? null : v; };
    const tot = (i) => { const T = [...G[i].values()].reduce((a, g) => add(a, g.tot), Z()); const v = get(T, data[i]); return v == null || !isFinite(v) ? null : v; };
    const spark = (vals) => { const ok = vals.filter(v => v != null); if (ok.length < 2) return null; const mn = Math.min(...ok), mx = Math.max(...ok), W = 64, H = 18;
      const pts = vals.map((v, i) => v == null ? null : [2 + i * (W - 4) / (vals.length - 1), H - 2 - (mx > mn ? (v - mn) / (mx - mn) : 0.5) * (H - 4)]).filter(Boolean);
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('width', W); s.setAttribute('height', H); s.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      s.innerHTML = '<polyline fill="none" stroke="currentColor" stroke-width="1.6" points="' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/><circle cx="' + pts[pts.length - 1][0] + '" cy="' + pts[pts.length - 1][1] + '" r="2.2" fill="#DF643A"/>'; return s; };
    const rowsT = order.map(k => { const vals = months.map((_, i) => val(i, k));
      return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, td(el('span', { class: 'font-semibold' }, nm(k))), ...vals.map(v => td(v == null ? '\u2014' : f(v), true, v == null ? subtle : {})), td(spark(vals) || '', true, muted)); });
    const tv = months.map((_, i) => tot(i));
    rowsT.push(el('tr', { style: { borderTop: '2px solid var(--text)', fontWeight: '800' } }, td('Total'), ...tv.map(v => td(v == null ? '\u2014' : f(v), true)), td(spark(tv) || '', true, muted)));
    body = [el('div', { class: 'px-5 pb-2 flex items-center gap-3 flex-wrap' }, seg([['ch', 'By channel'], ['mk', 'By market']], by, (v) => { state._mklsBy = v; }),
        el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold', 'data-mkls-meas': '1', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => { state._mklsMeas = e.target.value; mountApp(); } },
          ...Object.entries(MEAS).map(([k, [t]]) => el('option', { value: k, selected: k === meas }, t))),
        el('span', { class: 'text-[11px]', style: muted }, 'Last ' + MKLS_MONTHS + ' months ending ' + lbl(ym) + '. Months before Plaibook\u2019s six read \u2014 for qualified rates.')),
      wrap(el('table', { class: 'w-full text-xs', 'data-mkls-trend': '1', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, th(by === 'ch' ? 'Source' : 'Market'), ...months.map(m => th(lbl(m), true)), th('', true))), el('tbody', {}, ...rowsT)))];
  } else {
    const kind = state._mklsWhy === 'ns' ? 'ns' : 'u', list = kind === 'u' ? L.un : L.ns;
    const open = state._mklsWhyOpen || (state._mklsWhyOpen = new Set());
    const R = new Map(); for (const x of list) { const k = mkcReasonLabel(x.reason), g = R.get(k) || R.set(k, { n: 0, kids: new Map() }).get(k); g.n++; const kid = by === 'ch' ? x.ch : x.mk; g.kids.set(kid, (g.kids.get(kid) || 0) + 1); }
    const rows = [...R.entries()].sort((a, b) => b[1].n - a[1].n), total = list.length;
    const pc = (n) => total ? (n / total * 100).toFixed(n / total < 0.1 ? 1 : 0) + '%' : '\u2014';
    const tr = [];
    for (const [k, g] of rows) { const id = kind + by + ':' + k, isOpen = open.has(id);
      tr.push(el('tr', { class: 'border-t cursor-pointer', style: { borderColor: 'var(--border)' }, onclick: () => { isOpen ? open.delete(id) : open.add(id); mountApp(); } },
        td(el('span', { class: 'font-semibold' }, (isOpen ? '\u25be ' : '\u25b8 ') + k)), td(int(g.n), true), td(pc(g.n), true),
        td([...g.kids.entries()].sort((a, b) => b[1] - a[1])[0] ? nm([...g.kids.entries()].sort((a, b) => b[1] - a[1])[0][0]) : '', false, muted)));
      if (isOpen) for (const [kk, n] of [...g.kids.entries()].sort((a, b) => b[1] - a[1])) tr.push(el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } }, td(el('span', { style: { paddingLeft: '18px' } }, nm(kk))), td(int(n), true), td(g.n ? Math.round(n / g.n * 100) + '% of this reason' : '', true, muted), td('')));
    }
    tr.push(el('tr', { style: { borderTop: '2px solid var(--text)', fontWeight: '800' } }, td('Total'), td(int(total), true), td(total ? '100%' : '\u2014', true), td('')));
    body = [el('div', { class: 'px-5 pb-2 flex items-center gap-3 flex-wrap' }, seg([['u', 'Why leads didn\u2019t qualify'], ['ns', 'Why qualified leads didn\u2019t buy']], kind, (v) => { state._mklsWhy = v; }),
        seg([['ch', 'By channel'], ['mk', 'By market']], by, (v) => { state._mklsBy = v; }),
        el('span', { class: 'text-[11px]', style: muted }, 'Plaibook\u2019s reason for each lead, matched to our leads by phone. Click a reason to split it by ' + (by === 'ch' ? 'channel' : 'market') + '.')),
      !L.hasR ? el('div', { class: 'px-5 py-4 text-sm', style: muted }, 'The reasons arrive with the next hourly Plaibook pull once the server update that adds them is live.')
        : !total ? el('div', { class: 'px-5 py-4 text-sm', style: muted }, 'No ' + (kind === 'u' ? 'unqualified' : 'qualified, not sold') + ' leads with a reason matched for ' + lbl(ym) + '.')
        : wrap(el('table', { class: 'w-full text-xs', 'data-mkls-reasons': kind, style: { borderCollapse: 'collapse' } },
          el('thead', {}, el('tr', {}, th('Reason'), th('Leads', true), th('Share', true), th(by === 'ch' ? 'Top channel' : 'Top market'))), el('tbody', {}, ...tr)))];
  }
  return el('div', { class: 'card overflow-hidden', 'data-mkc-leadsrc': view }, head, noteEl, ...body);
}
