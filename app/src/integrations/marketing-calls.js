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
  const keep = (r) => !hideCust || !MKC_CUSTOMER_LINES.test(r.name || '');
  const rowsAll = (by === 'queue' ? M.queues : M.sources) || [], rows = rowsAll.filter(keep);
  const tot = rows.reduce((t, r) => { t.calls += r.calls; t.answered += r.answered; t.missed += r.missed; return t; }, { calls: 0, answered: 0, missed: 0 });
  const speed = (M.speed || []).filter(keep), funnel = (M.funnel || []).filter(keep);
  const sp = speed.reduce((t, r) => { t.leads += r.leads; t.contacted += r.contacted; t.timed += r.timed; t.w5 += r.within5; t.w60 += r.within60; return t; }, { leads: 0, contacted: 0, timed: 0, w5: 0, w60: 0 });
  const G = '#15803D', RD = '#DC2626', AM = '#B45309';
  const tone = (a, b, good, ok) => b > 0 ? (a / b >= good ? G : a / b >= ok ? AM : RD) : undefined;
  // ── Header ──
  const seg = (opts, cur, set) => el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...opts.map(([v, l, tip]) => el('button', { class: 'px-2.5 py-1 text-[11px] font-semibold', title: tip || '', style: cur === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { set(v); mountApp(); } }, l)));
  const pulled = S.pulled_at ? new Date(S.pulled_at) : null;
  const head = el('div', { class: 'card px-5 py-3 flex items-center gap-3 flex-wrap' },
    el('div', {}, el('h3', { class: 'text-base font-bold' }, 'Calls · ' + lbl(ym)),
      el('div', { class: 'text-[11px] mt-0.5', style: muted }, 'From Plaibook, which brings in the Five9 and GoHighLevel calls' + (pulled && !isNaN(pulled) ? ' · updated ' + pulled.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''))),
    el('span', { class: 'ml-auto' }),
    seg([[true, 'Lead lines', 'Leaves out the lines customers call in on: Existing Customer, Loyalty, Service Pro or Sales Rep'], [false, 'Every line', 'Every inbound call, customers included']], hideCust, (v) => { state._mkcLeads = v; }),
    el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold', style: selSt, onchange: (e) => { state._mkcMonth = e.target.value; mountApp(); } }, ...yms.map(k => el('option', { value: k, selected: k === ym }, lbl(k)))));
  // ── Tiles ──
  const tile = (label, big, sub, color) => el('div', { class: 'rounded-xl border px-3 py-2 flex flex-col', style: { gap: '2px', flex: '1 1 170px', minWidth: '170px', borderColor: 'var(--border)', background: 'var(--card)' } },
    el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label), el('div', { class: 'text-lg font-black tabular-nums', style: { color: color || 'var(--text)' } }, big), el('div', { class: 'text-[11px] tabular-nums', style: muted }, sub));
  const U = (S.unreturned && S.unreturned.week) || null, isOpen = ym === yms[0];
  const tiles = el('div', { class: 'card p-4 flex gap-3 flex-wrap' },
    tile('Inbound calls', int(tot.calls), int(tot.answered) + ' answered · ' + int(tot.missed) + ' missed'),
    tile('Answered', pct(tot.answered, tot.answered + tot.missed), 'of the calls Plaibook could place either way', tone(tot.answered, tot.answered + tot.missed, 0.9, 0.75)),
    tile('Leads reached', pct(sp.contacted, sp.leads), int(sp.contacted) + ' of ' + int(sp.leads) + ' leads had someone reach them', tone(sp.contacted, sp.leads, 0.8, 0.6)),
    tile('First response in 5 min', pct(sp.w5, sp.timed), sp.timed > 0 ? int(sp.w5) + ' of the ' + int(sp.timed) + ' leads Plaibook could time · ' + pct(sp.w60, sp.timed) + ' inside an hour' : 'no timed leads this month', tone(sp.w5, sp.timed, 0.5, 0.25)),
    isOpen && U ? tile('Missed, not returned', int(U.value), 'last 7 days, every line', U.value > 0 ? AM : G) : null);
  // ── Tables ──
  const th = (t, r, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (t, r, st) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: st || {} }, t);
  const tr = (cells, strong) => el('tr', { class: 'border-t', style: Object.assign({ borderColor: 'var(--border)' }, strong ? { background: 'var(--card-2)', fontWeight: '800', borderTop: '2px solid var(--border-2)' } : {}) }, ...cells);
  const tbl = (heads, body) => el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } }, el('thead', {}, el('tr', {}, ...heads)), el('tbody', {}, ...body)));
  const hdr = (title, sub, right) => el('div', { class: 'px-5 py-3 flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'text-base font-bold' }, title), sub ? el('span', { class: 'text-[11px]', style: muted }, sub) : null, right ? el('span', { class: 'ml-auto' }, right) : null);
  const nm = (r) => r.name || (by === 'queue' ? 'No queue' : 'No source');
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
      [...speed.map(r => tr([td(r.name || 'No source', false, { fontWeight: '600' }), td(int(r.leads), true), td(int(r.contacted), true), td(pct(r.contacted, r.leads), true, { color: tone(r.contacted, r.leads, 0.8, 0.6), fontWeight: '700' }), td(int(r.timed), true, r.timed ? {} : subtle),
          td(r.timed ? pct(r.within5, r.timed) : '—', true, r.timed ? { color: tone(r.within5, r.timed, 0.5, 0.25), fontWeight: '700' } : subtle), td(r.timed ? pct(r.within60, r.timed) : '—', true, r.timed ? {} : subtle)])),
        tr([td(hideCust ? 'Lead lines' : 'Every line'), td(int(sp.leads), true), td(int(sp.contacted), true), td(pct(sp.contacted, sp.leads), true), td(int(sp.timed), true), td(pct(sp.w5, sp.timed), true), td(pct(sp.w60, sp.timed), true)], true)])) : null;
  const ft = funnel.reduce((t, r) => { t.leads += r.leads; t.q += r.qualified; t.s += r.sold; t.rev += r.revenue; return t; }, { leads: 0, q: 0, s: 0, rev: 0 });
  const funnelCard = funnel.length ? card(hdr('Plaibook’s lead sources: qualified and sold', 'Plaibook’s own table and its own sale attribution, not the app’s last-touch rule. Revenue by channel on the Dashboard stays FieldRoutes'),
    tbl([th('Source'), th('Leads', true), th('Qualified', true), th('Qualified %', true), th('Sold', true), th('Close rate', true, 'Plaibook’s close rate for the source, as its card shows it'), th('Revenue', true)],
      [...funnel.map(r => tr([td(r.name || 'No source', false, { fontWeight: '600' }), td(int(r.leads), true), td(int(r.qualified), true), td(pct(r.qualified, r.leads), true), td(int(r.sold), true), td(r.rate == null ? '—' : (r.rate * 100).toFixed(0) + '%', true, { fontWeight: '700' }), td(fmt.usd0(r.revenue), true)])),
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
  return el('div', { class: 'flex flex-col gap-4' }, ...[head, tiles, callsCard, heatCard, speedCard, funnelCard, errs].filter(Boolean));
}
