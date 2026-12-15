// ┌─ integrations/marketing-dash.js ─────────────────────────────────────────
// │ Marketing › Dashboard (per Isaac, Nov 18 — from Pest AI's "Lead Command
// │ Center" plan, the parts our data already answers): headline cards, then
// │ one grid with every CHANNEL as a row and every OFFICE as a column. Each
// │ cell is leads · booked · booking rate for the month on the Metrics bar,
// │ shaded by booking rate, and clicks through to the leads and the sales
// │ behind it. Same numbers as Metrics (mklMonth): leads = GoHighLevel
// │ opportunities, booked = FieldRoutes new sales (initial pending or serviced).
// │ Contact rate and the Untouched / Chasing / Waiting / Engaged buckets need
// │ GoHighLevel conversations, which the sync does not pull yet — the card at
// │ the bottom says so instead of showing a zero.
// └────────────────────────────────────────────────────────────────────────
// Folded into Marketing › Dashboard (the old Metrics tab) per Isaac, Nov 18: the channels × offices grid and the
// hour chart sit below the tiles and above the year grid; the separate tab and its headline cards are gone.
function mktgDashBlocks(ym) {
  const D = mklMonth(ym);
  const lbl = typeof _mklLblS === 'function' ? _mklLblS(ym) : ym;
  const heat = typeof mkxHeatCard === 'function' ? (() => { try { return mkxHeatCard(D, lbl); } catch (e) { console.warn('[marketing] heatmap', e); return null; } })() : null;   // weekday × hour (Nov 24)
  // The Channels × offices grid gave way to Office × channel at the top of the Dashboard (per Isaac, Nov 25); mktgDashGridCard stays in the code.
  return [mktgDashHoursCard(D, lbl), heat];
}
function mktgDashGridCard(D, lbl) {
  const muted = { color: 'var(--text-muted)' };
  const skip = (k) => /^(Unspecified|No branch)$/.test(k);
  const unmappedKey = 'Unmapped GHL source';
  const X = D.x || {};
  const offices = Object.keys(D.br || {}).filter(k => !skip(k) && ((D.br[k].leads || 0) || (D.br[k].s || 0))).sort((a, b) => (D.br[b].leads || 0) - (D.br[a].leads || 0) || a.localeCompare(b));
  const channels = Object.keys(D.ch || {}).filter(k => !skip(k) && k !== unmappedKey && (typeof mktgChannelShown !== 'function' || mktgChannelShown(k)) && ((D.ch[k].leads || 0) || (D.ch[k].s || 0))).sort((a, b) => (D.ch[b].leads || 0) - (D.ch[a].leads || 0) || a.localeCompare(b));
  // Every active FieldRoutes source is a row (per Isaac, Nov 23 — "Click Thesis and Win-Back were added in FieldRoutes
  // but nothing shows"): the nightly source sync adds new ones to the sources list; a NEW source (added in the last 60
  // days) with no leads or sales this month still gets its row (zeros, at the bottom) so it's visible from day one.
  // Renewal / upsell / door-to-door sources stay off (not Office Staff marketing).
  try {
    const have = new Set(channels.map(c => c.toLowerCase()));
    const recent = Date.now() - 60 * 86400000;   // zero rows only for sources the sync added in the last 60 days, so dead sources don't pile up
    const extra = (state.sources || []).filter(x => x && x.fr_source_id && x.is_active !== false && x.fr_visible !== false && !x.is_renewal && Date.parse(x.created_at || 0) >= recent)
      .map(x => typeof frChannelOf === 'function' ? frChannelOf(x.name) : x.name)
      .filter(c => c && !skip(c) && c !== unmappedKey && (typeof reportingSourceClass !== 'function' || reportingSourceClass(c) === 'new') && (typeof mktgChannelShown !== 'function' || mktgChannelShown(c)) && !have.has(c.toLowerCase()) && (have.add(c.toLowerCase()), true))
      .sort((a, b) => a.localeCompare(b));
    channels.push(...extra);
  } catch (e) { /* optional */ }
  const cellOf = (o, c) => (X[o] && X[o][c]) || { leads: 0, s: 0, cv: 0, sales: [], leadRows: [] };
  const rowTot = (c) => D.ch[c] || { leads: 0, s: 0, cv: 0 };
  const colTot = (o) => D.br[o] || { leads: 0, s: 0, cv: 0 };
  const rate = (c) => c.leads ? c.s / c.leads : null;
  const leadsAll = D.leads || 0, booked = D.s || 0, unm = (D.ch[unmappedKey] && D.ch[unmappedKey].leads) || 0;
  const pct = (v) => v == null ? '—' : (v * 100).toFixed(0) + '%';
  const unl = (c) => (c.unlinked || []).length;
  const linkedOf = (c) => c.linked != null ? c.linked : (c.s || 0) - unl(c);
  const rateL = (c) => c.leads ? linkedOf(c) / c.leads : null;
  const orphan = (c) => unl(c) > 0;

  // Grid: channels × offices. Shade = booking rate (darker = better), capped so one outlier cell doesn't flatten the rest.
  const maxRate = Math.max(0.05, ...channels.flatMap(c => offices.map(o => rateL(cellOf(o, c)) || 0)));
  const shade = (r) => r == null ? 'transparent' : 'rgba(95,108,91,' + (0.08 + 0.62 * Math.min(1, r / maxRate)).toFixed(2) + ')';
  const fg = (r) => r != null && r / maxRate > 0.55 ? '#fff' : 'var(--text)';
  const th = (t, right, st) => el('th', { class: 'px-2 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap' + (right ? ' text-right' : ' text-left'), style: Object.assign({ color: 'var(--text-muted)', background: 'var(--card-2)' }, st || {}) }, t);
  // Red (per Isaac, Nov 18): sales with no GoHighLevel lead behind them — each sale is matched to the latest
  // opportunity on its phone or email on or before the sold date (mklMonth). A red cell has at least one such sale:
  // a lead that booked under another name / phone / email (expected now and then) or a sale with no opportunity at
  // all. Booking rate = linked sales ÷ leads, so a sale with no lead never inflates a channel's rate.
  const cellTd = (c, title, strong) => {
    // No red any more (per Isaac, Nov 24): sales with no lead are fixed from Auditing (No GHL lead / Source check), so
    // this table only reads performance — leads, booked, booking rate. The cell's click-through still lists them.
    const r = rateL(c), has = c.leads || c.s, red = false; void orphan;
    return el('td', { class: 'px-1.5 py-1 text-center align-middle' + (has ? ' cursor-pointer' : ''), style: { background: red ? 'rgba(220,38,38,.14)' : has ? shade(r) : 'transparent', color: red ? '#DC2626' : has ? fg(r) : 'var(--text-subtle)', minWidth: '84px', borderLeft: '1px solid var(--border)' },
      title: red ? unl(c) + ' sale' + (unl(c) === 1 ? '' : 's') + ' with no GoHighLevel lead on the phone or email — click for the list' : has ? 'Click for the leads and sales behind this cell' : '', onclick: has ? () => _mkdOpenCell(title, c, D) : null },
      has ? el('div', { class: 'leading-tight' },
        el('div', { class: 'text-[11px] tabular-nums' + (strong ? ' font-bold' : '') }, fmt.int(c.leads || 0) + ' · ' + fmt.int(linkedOf(c))),
        el('div', { class: 'text-[13px] font-black tabular-nums' }, pct(r)),
        red ? el('div', { class: 'text-[9px] font-bold' }, '+' + fmt.int(unl(c)) + ' no lead') : null) : '—');
  };
  const rowOf = (ch) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    el('td', { class: 'px-3 py-1 text-xs font-semibold whitespace-nowrap', style: { position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1 } }, ch),
    ...offices.map(o => cellTd(cellOf(o, ch), ch + ' · ' + o)),
    cellTd(_mkdAgg(D, null, ch, rowTot(ch)), ch + ' · all offices', true));
  const totRow = el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
    el('td', { class: 'px-3 py-1.5 text-xs font-black', style: { position: 'sticky', left: 0, background: 'var(--card-2)', zIndex: 1 } }, 'All channels'),
    ...offices.map(o => cellTd(_mkdAgg(D, o, null, colTot(o)), o + ' · all channels', true)),
    cellTd(_mkdAgg(D, null, null, { leads: leadsAll, s: booked, cv: D.cv }), 'RIDD · ' + lbl, true));
  const orphanN = (D.unlinked || []).length;
  const grid = el('div', { class: 'card overflow-hidden bar-sage' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('div', {}, el('h3', { class: 'text-base font-bold' }, 'Channels × offices · ' + lbl),
        el('div', { class: 'text-[11px]', style: muted }, 'Each cell: leads · booked (sales linked to a GoHighLevel lead by phone or email), then booking rate. Darker = higher. Click a cell for the leads and the sales behind it.')),
      el('span', { class: 'ml-auto text-[11px]', style: muted }, channels.length + ' channels · ' + offices.length + ' offices' + (orphanN ? ' · ' : ''), orphanN ? el('button', { class: 'underline', style: { color: 'var(--accent)' }, title: 'These are worked from Auditing \u2192 Attribution', onclick: () => { state.reportingSubTab = 'auditing'; mountApp(); } }, orphanN + ' sale' + (orphanN === 1 ? '' : 's') + ' with no lead \u2192 Auditing') : null)),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } },
      el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, th('Channel', false, { position: 'sticky', left: 0, zIndex: 2 }), ...offices.map(o => th(o, false, { textAlign: 'center' })), th('All offices', false, { textAlign: 'center' }))),
        el('tbody', {}, ...channels.map(rowOf), totRow))),
    !channels.length ? el('div', { class: 'px-5 py-4 text-sm text-center', style: muted }, D.hasLeads ? 'No leads or sales for ' + lbl + ' yet.' : 'Waiting on GoHighLevel leads…') : null);

  return grid;
}
// Totals for a row / column / the whole grid, carrying the lead rows, sales, and the linked / unlinked split.
function _mkdAgg(D, office, channel, base) {
  const sales = _mkdSalesOf(D, office, channel);
  const unlinked = sales.filter(s => !s._mklLead);
  return Object.assign({ leadRows: _mkdLeadsOf(D, office, channel) }, base, { sales, unlinked, linked: sales.length - unlinked.length });
}
// Leads behind an office / channel / both (null = all) for the month.
function _mkdLeadsOf(D, office, channel) {
  const out = [];
  for (const o in (D.x || {})) { if (office && o !== office) continue; for (const c in D.x[o]) { if (channel && c !== channel) continue; for (const l of (D.x[o][c].leadRows || [])) out.push(l); } }
  return out;
}
function _mkdSalesOf(D, office, channel) {
  const out = [];
  for (const o in (D.x || {})) { if (office && o !== office) continue; for (const c in D.x[o]) { if (channel && c !== channel) continue; for (const s of (D.x[o][c].sales || [])) out.push(s); } }
  return out;
}
function _mkdOpenCell(title, c, D) {
  const leads = c.leadRows || [], sales = c.sales || [];
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const unlinked = c.unlinked || sales.filter(s => !s._mklLead), linkedN = c.linked != null ? c.linked : sales.length - unlinked.length;
  const r = c.leads ? linkedN / c.leads : null;
  const btn = (t, on, cls) => el('button', { class: 'px-2.5 py-1 rounded-lg text-[11px] font-bold ' + (cls || ''), style: { background: 'var(--accent)', color: 'var(--accent-text)' }, disabled: !on, onclick: on || null }, t);
  overlay.append(el('div', { class: 'card p-5 w-full flex flex-col gap-3', style: { maxWidth: '520px' } },
    el('div', { class: 'flex items-start justify-between gap-3' },
      el('div', {}, el('h3', { class: 'text-base font-bold' }, title),
        el('div', { class: 'text-xs', style: { color: 'var(--text-muted)' } }, fmt.int(c.leads || 0) + ' leads · ' + fmt.int(linkedN) + ' booked from a lead · ' + (r == null ? '—' : (r * 100).toFixed(1) + '%') + ' booking rate' + (c.cv ? ' · ' + fmt.usd0(c.cv) + ' contracted' : '')),
        unlinked.length ? el('div', { class: 'text-xs font-semibold', style: { color: '#DC2626' } }, fmt.int(unlinked.length) + ' sale' + (unlinked.length === 1 ? '' : 's') + ' with no GoHighLevel lead on the phone or email') : null),
      el('button', { class: 'text-2xl leading-none text-muted- px-1', 'aria-label': 'Close', onclick: close }, '×')),
    el('div', { class: 'flex items-center gap-2 flex-wrap' },
      btn('Leads (' + fmt.int(leads.length) + ')', leads.length ? () => { close(); _mkdOpenLeads(title + ' · leads', leads); } : null),
      btn('Booked sales (' + fmt.int(sales.length) + ')', sales.length ? () => { close(); mklOpenSales({ s: sales.length, cv: sales.reduce((a, s) => a + (Number(s.subscription_contract_value) || 0), 0), sales }, title + ' · booked'); } : null),
      unlinked.length ? el('button', { class: 'px-2.5 py-1 rounded-lg text-[11px] font-bold border', style: { borderColor: '#DC2626', color: '#DC2626' }, onclick: () => { close(); mkdOpenNoLead(title + ' · booked with no lead', unlinked); } }, 'No lead (' + fmt.int(unlinked.length) + ')') : null),
    el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Leads are GoHighLevel opportunities by lead date and office; booked are FieldRoutes new sales by sold date and office, each matched to the latest opportunity on its phone or email on or before the sale (up to 180 days back). A lead and its sale can sit in different months.')));
  document.body.append(overlay);
}
// ── Booked with no lead → what Pest AI (GoHighLevel) actually has for that person (per Isaac, Nov 24: "show me what
// the proper source in Pest AI IS … identify the ones that should be changed"). Looks the sale's phone / email up in
// the raw GoHighLevel file (every contact + every opportunity, before the lead rules), so it can say WHY the sale
// didn't link: nothing in Pest AI, a contact with no opportunity, only an old opportunity (Pest AI reused a card
// instead of opening a new one), or an opportunity whose source the lead rules leave out.
// The earlier plan that this sale renewed, if the customer has one closed with a Renewal reason beside it.
function mkdRenewalBehind(r) {
  if (!r || !r.customer_id || /^renewal/i.test(String(r.subscription_source || ''))) return null;
  const rows = state.reportingSubscriptions || []; let M = mkdRenewalBehind._m;
  if (!M || M.rows !== rows) { const by = new Map(); for (const x of rows) { if (!x || !x.customer_id) continue; (by.get(String(x.customer_id)) || by.set(String(x.customer_id), []).get(String(x.customer_id))).push(x); } M = mkdRenewalBehind._m = { rows, by }; }
  const DAY = 86400000, tt = (d) => { const x = new Date(String(d || '').slice(0, 10) + 'T00:00'); return isNaN(x) ? NaN : x.getTime(); }, ns = tt(r.sold_date);
  if (isNaN(ns)) return null;
  for (const o of (M.by.get(String(r.customer_id)) || [])) {
    if (o === r || (r.subscription_id != null && String(o.subscription_id) === String(r.subscription_id))) continue;
    const reason = String((typeof reportingCancelReasonOf === 'function' ? reportingCancelReasonOf(o) : '') || '').trim();
    if (!/^renewal/i.test(reason)) continue;
    const oc = tt(o.subscription_date_canceled);
    if (isNaN(oc) || (ns - oc >= -45 * DAY && ns - oc <= 60 * DAY)) return { reason, plan: o.subscription || '', date: isNaN(oc) ? '' : String(o.subscription_date_canceled).slice(0, 10) };
  }
  return null;
}
function mkdPestAiLookup(r) {
  const G = state._ghl || {}, lab = G.labels || [], stages = G.stages || [];
  const p = (typeof _chPhone10 === 'function') ? _chPhone10(r.phone) : String(r.phone || '').replace(/\D/g, '').slice(-10);
  const e = String(r.email || '').trim().toLowerCase();
  let M = mkdPestAiLookup._m;
  if (!M || M.rows !== G.rows || M.opps !== G.opps) {
    const cp = new Map(), ce = new Map(), op = new Map(), oe = new Map();
    const push = (m, k, v) => { if (!k) return; (m.get(k) || m.set(k, []).get(k)).push(v); };
    for (const c of (G.rows || [])) { push(cp, c[4], c); push(ce, c[5], c); }
    for (const o of (G.opps || [])) { if (!o || !o[0]) continue; push(op, o[2], o); push(oe, o[3], o); }
    M = mkdPestAiLookup._m = { rows: G.rows, opps: G.opps, cp, ce, op, oe };
  }
  const uniq = (a) => [...new Set(a)];
  const contacts = uniq([...(M.cp.get(p) || []), ...(M.ce.get(e) || [])]).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  const opps = uniq([...(M.op.get(p) || []), ...(M.oe.get(e) || [])]).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  const L = (i) => (typeof i === 'number' ? (i >= 0 ? lab[i] : '') : i) || '';
  const sold = String(r.sold_date || '').slice(0, 10);
  const days = (d) => Math.round((Date.parse(sold) - Date.parse(String(d).slice(0, 10))) / 86400000);
  const prov = (s) => { const v = s && typeof ghlProviderOf === 'function' ? ghlProviderOf(s) : ''; return v === GHL_NOT_LEAD ? 'not a lead' : v; };
  // The lead behind the sale = the LAST REAL touch on or before the sale day (Dec 1 accuracy pass, per Isaac — "make
  // sure it's as accurate as possible and backed by activity in Pest AI"). Three things the old pick got wrong:
  //   · Pest AI stamps cards in UTC, so an evening lead read as the NEXT day and was thrown out as "after the sale" —
  //     each touch is now read on the Eastern calendar day it happened;
  //   · two touches on one day were taken in file order — now the later time wins;
  //   · when the latest touch was not a source (Local Presence callback number, the Voice AI line, PestBooker, a
  //     "not a lead" label, no source) the sale was skipped — now it steps back to the last touch that IS a source.
  // If the person has no real-source touch before the sale, the old pick stands so the row still says what is there.
  const dayOf = (x) => (typeof _mkpLocalDay === 'function' ? _mkpLocalDay(String(x[0]).slice(0, 10), x[4] || '', '') : String(x[0]).slice(0, 10));
  const isReal = (x) => { const l = L(x[1]); if (!l || /^null$/i.test(l)) return false; if ((typeof MKP_NOT_A_SOURCE !== 'undefined' && MKP_NOT_A_SOURCE.test(l)) || /voice ai/i.test(l) || /^\s*pest\s*booker\b/i.test(l)) return false; const v = prov(l); return v !== 'not a lead' && v !== 'PestBooker'; };
  const before = opps.filter(x => dayOf(x) <= sold).sort((a, b) => (String(b[0]).slice(0, 10) + ' ' + (b[4] || '')).localeCompare(String(a[0]).slice(0, 10) + ' ' + (a[4] || '')));
  const o = before.find(isReal) || before[0] || opps[0] || null;
  const c = contacts[0] || null;
  const oSrc = o ? L(o[1]) : '', cSrc = c ? L(c[1]) : '';
  const want = typeof _mklSaleChannel === 'function' ? _mklSaleChannel(r) : (r.subscription_source || '');
  let fix;
  if (!o && !c) fix = 'Not in Pest AI — add the lead with source ' + want;
  else if (!o) fix = 'Contact only (created ' + String(c[0]).slice(0, 10) + '), no opportunity — open one with source ' + want;
  else if (dayOf(o) > sold) fix = 'Opportunity made after the sale (' + String(o[0]).slice(0, 10) + ')';
  else if (days(o[0]) > 180) fix = 'Only an old opportunity (' + String(o[0]).slice(0, 10) + ', ' + days(o[0]) + ' days before) — Pest AI reused it; needs a new opportunity with source ' + want;
  else if (!oSrc) fix = 'Opportunity has no source — set it to ' + want;
  else if (prov(oSrc) === 'not a lead' || prov(oSrc) === oSrc && typeof mkmChannelSet === 'function' && mkmChannelSet() && !mkmChannelSet().has(oSrc)) fix = 'Source "' + oSrc + '" isn’t mapped to a channel — change it to ' + want + ' (or map it on the Marketing to-do card)';
  // PestBooker on the Pest AI card is never a reason to change FieldRoutes (per Isaac, Dec 15 2026, on #184211: "i dont
  // have any accounts sourced as pestbooker anymore ... the subscription level is what matters the most"). The
  // FieldRoutes source here is the subscription's own; PestBooker is a sales rep, so the card is what needs fixing.
  else if (prov(oSrc) === 'PestBooker' || /^\s*pest\s*booker\b/i.test(oSrc)) fix = /^pest\s*booker$/i.test(String(want || '')) ? 'FieldRoutes and Pest AI both say PestBooker, which is a sales rep, not a source. Set both to the channel that brought the lead in.'
    : 'FieldRoutes is right: the subscription\u2019s source is ' + want + '. Only the Pest AI opportunity (' + dayOf(o) + ') still says PestBooker, which is a sales rep, not a source. Change it in Pest AI' + (want && !/^unspecified$/i.test(want) ? ' to ' + want : ' to the channel that brought the lead in') + '. Nothing to change in FieldRoutes.';
  else if (prov(oSrc) !== want) fix = 'They disagree: FieldRoutes says ' + want + ', Pest AI\u2019s last touch says ' + prov(oSrc) + (prov(oSrc) !== oSrc ? ' (source "' + oSrc + '")' : '') + '. Last touch wins, so set FieldRoutes to ' + prov(oSrc) + ' \u2014 unless the Pest AI source is the wrong one, then fix it there.';
  else fix = 'Matches (' + oSrc + ') — left out by a lead rule (current customer / repeat within 30 days)';
  // A renewal reads as a renewal first (per Isaac, Dec 15 2026, on #135897: "You can look at the cancellation reason
  // if there is an older subscription"). When another plan of the same customer was closed or frozen with a Renewal
  // reason within 45 days before to 60 days after this sale (the window the Renewals check uses), the sale is that
  // renewal, so the change is the FieldRoutes source and nothing in Pest AI. FieldRoutes notes are not in the app's
  // data, so they are not read.
  try { const ren = mkdRenewalBehind(r); if (ren) fix = 'Renewal: this customer\u2019s earlier plan' + (ren.plan ? ' (' + ren.plan + ')' : '') + ' was closed' + (ren.date ? ' ' + ren.date : '') + ' as \u201c' + ren.reason + '\u201d. Set the FieldRoutes source on this sale to ' + ren.reason + '. Nothing to change in Pest AI.'; } catch (e) { /* keep the Pest AI read */ }
  return { contacts: contacts.length, opps: opps.length, cDate: c ? String(c[0]).slice(0, 10) : '', cSrc, oDate: o ? dayOf(o) : '', oTime: o ? String(o[0]).slice(0, 10) + ' ' + (o[4] || '') + ' UTC' : '', oReal: !!(o && isReal(o)), oSrc, oCh: oSrc ? prov(oSrc) : '',
    oStatus: o ? String(o[5] || '') : '', oStage: o && o[6] != null && o[6] >= 0 ? (stages[o[6]] || '') : '', want, fix };
}
// fixKey (optional, Auditing): adds a "Fixed" tick per row — see rvFixState in reporting/review-marks.js.
function mkdOpenNoLead(title, rows, fixKey) {
  const overlay = el('div', { class: 'modal-overlay' });
  let _ticked = false;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); if (_ticked && typeof mountApp === 'function') mountApp(); };
  const fx = fixKey && typeof rvFixState === 'function' ? fixKey : null;
  const fxCan = !fx || typeof asCanSign !== 'function' || asCanSign();
  const fxId = (r) => String(r.subscription_id != null ? r.subscription_id : r.customer_id);
  const fxDay = (at) => { const d = new Date(at); return (d.getMonth() + 1) + '/' + d.getDate(); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); overlay.addEventListener('click', (ev) => { if (ev.target === overlay) close(); });
  const muted = { color: 'var(--text-muted)' };
  const data = rows.slice().sort((a, b) => String(b.sold_date || '').localeCompare(String(a.sold_date || ''))).map(r => ({ r, x: mkdPestAiLookup(r) }));
  const name = (r) => [String(r.first_name || '').trim(), String(r.last_name || '').trim()].filter(Boolean).join(' ');
  const cols = [
    ['Sold', d => String(d.r.sold_date || '').slice(0, 10)], ['Customer', d => name(d.r) + (d.r.customer_id ? ' #' + d.r.customer_id : '')], ['Rep', d => d.r.sold_by], ['Office', d => d.r.office_name],
    // Three sources side by side (per Isaac, Nov 25 — the old "Pest AI opportunity" column read as a date, not a source):
    // what FieldRoutes has, what Pest AI's opportunity says (the last touch — the one attribution follows), and what the
    // Pest AI contact says (the first touch). The dates sit in their own column.
    ['FieldRoutes source', d => d.x.want],
    ['Pest AI source (last touch)', d => d.x.oDate ? (d.x.oCh && d.x.oCh !== d.x.oSrc ? d.x.oCh + ' \u00b7 stamped \u201c' + (d.x.oSrc || 'no source') + '\u201d' : (d.x.oSrc || 'no source')) : 'nothing in Pest AI'],
    ['Pest AI first touch', d => d.x.cDate ? (d.x.cSrc || 'no source') : '\u2014'],
    ['Lead date', d => d.x.oDate || d.x.cDate || '\u2014'],
    ['Status / stage', d => [d.x.oStatus, d.x.oStage].filter(Boolean).join(' · ') || '—'], ['What to change', d => d.x.fix]];
  const csv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const out = [cols.map(c => c[0]).join(',')]; for (const d of data) out.push(cols.map(c => esc(c[1](d))).join(','));
    const url = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/csv' })); const a = el('a', { href: url, download: 'ridd-no-lead-' + title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.csv' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url); };
  const th = (t) => el('th', { class: 'px-2 py-2 text-left text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 } }, t);
  const td = (v, st) => el('td', { class: 'px-2 py-1.5 align-top', style: Object.assign({ whiteSpace: 'nowrap' }, st || {}) }, v == null || v === '' ? '—' : v);
  // What is on screen (per Isaac, Dec 2 — no sideways slider, "What to change" always in view): fewer, stacked columns.
  // The customer number sits under the name, the office under the rep, Pest AI's first touch and lead date under its
  // last touch, and Status / stage only shows when a row has one. The CSV keeps every column.
  const two = (a, b) => el('div', {}, el('div', {}, a || '\u2014'), b ? el('div', { class: 'text-[10px]', style: { color: 'var(--text-muted)', fontWeight: '400' } }, b) : null);
  const mdy = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? Number(m[2]) + '/' + Number(m[3]) + '/' + m[1].slice(2) : ''; };
  const C = Object.fromEntries(cols.map(c => [c[0], c[1]]));
  const hasStage = data.some(d => d.x.oStatus || d.x.oStage);
  const WRAP = { whiteSpace: 'normal', overflowWrap: 'anywhere' };
  const view = [
    ['Sold', d => mdy(d.r.sold_date), null],
    ['Customer', d => two(name(d.r), d.r.customer_id ? '#' + d.r.customer_id : ''), Object.assign({ fontWeight: '600' }, WRAP)],
    ['Rep \u00b7 office', d => two(d.r.sold_by, d.r.office_name), WRAP],
    ['FieldRoutes source', d => C['FieldRoutes source'](d), WRAP],
    ['Pest AI source', d => two(C['Pest AI source (last touch)'](d), [d.x.cDate ? 'first touch: ' + (d.x.cSrc || 'no source') : '', (d.x.oDate || d.x.cDate) ? 'lead ' + mdy(d.x.oDate || d.x.cDate) : ''].filter(Boolean).join(' \u00b7 ')), WRAP],
    ...(hasStage ? [['Status / stage', d => C['Status / stage'](d), WRAP]] : []),
    ['What to change', null, null]];
  // One row. Ticked and waiting → greyed, with who ticked it; ticked more than 2 days ago and still listed → open again.
  const rowEl = (d) => {
    const st = fx ? rvFixState(fx, fxId(d.r)) : null, wait = !!(st && !st.stale);
    const tr = el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } });
    const draw = () => {
      const s2 = fx ? rvFixState(fx, fxId(d.r)) : null, w2 = !!(s2 && !s2.stale);
      tr.replaceChildren(
        ...(fx ? [el('td', { class: 'px-2 py-1.5 align-top', style: { whiteSpace: 'nowrap' } },
          // The reviewer's name, not a tick (per Isaac, Dec 15 2026: "add this reviewed by column to every audit task i like
          // having the name instead of just a checkbox"). Picking a name marks the row exactly as the tick did (greyed,
          // off the count, back after 2 days if the sync still lists it); "Clear" brings it back.
          (() => { const tip = w2 ? 'Marked fixed' + (s2.who && s2.who.n ? ' by ' + s2.who.n : '') + ' on ' + fxDay(s2.at) + ' \u2014 pick Clear to bring it back' : 'Pick who fixed it in FieldRoutes or Pest AI. The row leaves the list when the sync confirms it.';
            if (!fxCan) return el('span', { class: 'text-[11px]', title: tip, style: { color: s2 ? 'var(--text)' : 'var(--text-subtle)' } }, s2 ? '\u2713 ' + ((s2.who && s2.who.n) || 'Reviewed') : '\u2014');
            const me = String((state.profile && state.profile.id) || ''), people = (typeof asReviewers === 'function' ? asReviewers() : []).slice().sort((x, y) => (String(y.id) === me) - (String(x.id) === me));
            const known = !!(s2 && s2.who && people.some(q => String(q.id) === String(s2.who.id)));
            return el('select', { class: 'rounded-md border px-1 py-0.5 text-[11px] cursor-pointer', title: tip, style: { borderColor: s2 ? 'var(--ok)' : 'var(--border-2)', background: 'var(--card)', color: s2 ? 'var(--text)' : 'var(--text-muted)', maxWidth: '128px' },
              onchange: (e) => { const v = e.target.value; if (v === '__keep') return; const q = people.find(x => String(x.id) === String(v));
                rvSetId(fx, fxId(d.r), !!v, q ? { id: q.id, n: q.full_name } : null); _ticked = true; draw(); sub(); } },
              el('option', { value: '', selected: !s2 }, s2 ? 'Clear' : 'Reviewed by\u2026'),
              s2 && !known ? el('option', { value: '__keep', selected: true }, '\u2713 ' + ((s2.who && s2.who.n) || 'Reviewed')) : null,
              ...people.map(q => el('option', { value: q.id, selected: known && String(s2.who.id) === String(q.id) }, q.full_name))); })())] : []),
        ...view.map(c => { const cellTd = c[0] === 'What to change'
          ? td(w2 ? 'Marked fixed' + (s2.who && s2.who.n ? ' by ' + s2.who.n : '') + ' ' + fxDay(s2.at) + ' \u00b7 waiting on the sync' : (s2 && s2.stale ? 'Marked fixed ' + fxDay(s2.at) + ' but still showing after the sync \u2014 ' : '') + d.x.fix,
              { whiteSpace: 'normal', width: '34%', minWidth: '220px', fontWeight: '600', color: w2 || /^Matches/.test(d.x.fix) ? 'var(--text-muted)' : '#DC2626' })
          : td(c[1](d), c[2]);
          if (w2) cellTd.style.opacity = c[0] === 'What to change' ? '1' : '.45'; return cellTd; }));
    };
    draw(); return tr;
  };
  const subEl = el('div', { class: 'text-[11px]', style: muted });
  const sub = () => { const w = fx ? rvFixSplit(fx, rows, fxId).wait : 0;
    subEl.textContent = fmt.int(rows.length) + ' sale' + (rows.length === 1 ? '' : 's') + ' with no lead linked \u00b7 what Pest AI has on the same phone or email, and what to change there' + (w ? ' \u00b7 ' + w + ' marked fixed, waiting on the sync' : ''); };
  sub();
  const card = el('div', { class: 'card', style: { width: 'min(1300px, 96vw)', maxHeight: '86vh', display: 'flex', flexDirection: 'column', margin: '6vh auto 0' }, onclick: (ev) => ev.stopPropagation() },
    el('div', { class: 'flex items-center gap-3 px-5 py-3 border-b', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'flex-1 min-w-0' }, el('h3', { class: 'text-base font-bold' }, title),
        subEl),
      el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border', style: { borderColor: 'var(--border-2)' }, onclick: csv }, '↓ Export CSV'),
      el('button', { class: 'text-2xl leading-none px-1', style: muted, 'aria-label': 'Close', onclick: close }, '×')),
    el('div', { style: { overflowY: 'auto', overflowX: 'hidden' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, ...(fx ? [th('Reviewed by')] : []), ...view.map(c => th(c[0])))),
      el('tbody', {}, ...data.map(rowEl)))));
  overlay.append(card); document.body.append(overlay);
}
// The leads behind a number: date, source label, channel, office, stage, type. No names on screen — GoHighLevel
// is the place to open a lead; this is the list to reconcile against.
// opts.contact (per Isaac, Dec 14 2026): the full phone and the email, so a lead can be looked up in Pest AI. The
// synced lead data holds no contact name. Elsewhere the phone stays masked to its last four digits.
function _mkdOpenLeads(title, rows, opts) {
  const full = !!(opts && opts.contact), fullPhone = (p) => { const s = String(p || '').replace(/\D/g, '').slice(-10); return s.length === 10 ? '(' + s.slice(0, 3) + ') ' + s.slice(3, 6) + '-' + s.slice(6) : s; };
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const sorted = rows.slice().sort((a, b) => String(b.d || '').localeCompare(String(a.d || '')) || String(b.t || '').localeCompare(String(a.t || '')));
  const th = (t) => el('th', { class: 'px-2 py-1.5 text-left text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 } }, t);
  const td = (t, cls) => el('td', { class: 'px-2 py-1 whitespace-nowrap ' + (cls || '') }, t == null || t === '' ? '—' : String(t));
  const mask = (p) => { const s = String(p || '').replace(/\D/g, ''); return s.length >= 4 ? '···' + s.slice(-4) : ''; };
  overlay.append(el('div', { class: 'card p-5 w-full', style: { maxWidth: '1080px' } },
    el('div', { class: 'flex items-center justify-between gap-3 mb-3' },
      el('div', {}, el('h3', { class: 'text-base font-bold' }, title), el('div', { class: 'text-xs', style: { color: 'var(--text-muted)' } }, fmt.int(sorted.length) + ' lead' + (sorted.length === 1 ? '' : 's'))),
      el('button', { class: 'text-2xl leading-none text-muted- px-1', 'aria-label': 'Close', onclick: close }, '×')),
    el('div', { style: { maxHeight: '62vh', overflow: 'auto' } },
      el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, th('Date'), th('Time'), th('Source (GoHighLevel)'), th('Channel'), th('Office'), th('Placed by'), th('Tag'), th('Campaign'), th('Type'), th('Phone'), full ? th('Email') : null)),
        el('tbody', {}, ...sorted.slice(0, 1500).map(l => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          td(l.d, 'tabular-nums'), td(l._lt || (l.t ? l.t + ' UTC' : ''), 'tabular-nums'), td(l.label), td(l.prov === 'Unmapped' ? 'Unmapped' : l.prov), td(l.market), td(l.mktBy), td(l.tag), td(l.campaign), td((l.type || '') + (l.again ? (l.type ? ' · ' : '') + 'came back' : '')), td(full ? fullPhone(l.p) : mask(l.p), 'tabular-nums'), full ? td(l.e) : null))))),
    sorted.length > 1500 ? el('div', { class: 'text-[10px] mt-2', style: { color: 'var(--text-subtle)' } }, 'Showing the newest 1,500.') : null));
  document.body.append(overlay);
}

// ── Traffic by hour (per Isaac, Nov 18): when leads come in — Calls, Forms, AI calls — as bars by hour of the
// day for the month on the bar. The sync stores each opportunity's time in UTC; every lead is shifted to its
// office's local clock (Eastern unless the office is Central or Mountain) so "after hours" means after hours.
// Lead type = the first stage the sync saw it in (AI Calls / New Lead - Forms / New Lead - Calls); leads that had
// already moved stage before the sync first saw them are "unknown" and shown as their own count, not guessed.
const MKD_OFFICE_TZ = { 'DESTIN': 'America/Chicago', 'JOPLIN': 'America/Chicago', 'LITTLE ROCK': 'America/Chicago', 'SALT LAKE': 'America/Denver', 'SALT LAKE CITY': 'America/Denver' };
function _mkdLocalHour(l) {
  if (!(l.dUtc || l.d) || !l.t) return null;
  const tz = MKD_OFFICE_TZ[String(l.market || '').toUpperCase()] || 'America/New_York';
  const dt = new Date((l.dUtc || l.d) + 'T' + l.t + ':00Z');
  if (isNaN(dt)) return null;
  try { return Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hour12: false }).format(dt)) % 24; } catch (e) { return dt.getUTCHours(); }
}
function mktgDashHoursCard(D, lbl) {
  // Two views (per Isaac, Nov 23): Calls = every phone lead, as stacked bars — calls the office handled on the bottom,
  // AI calls (the Voice AI line) on top — and Forms.
  const kind = state._mkdHourKind === 'form' ? 'form' : 'call';
  const leads = _mkdLeadsOf(D, null, null);
  const unknown = leads.filter(l => !l.type).length;
  const noHour = leads.filter(l => l.type && l.batch && !l.t).length;
  const parts = kind === 'call' ? ['call', 'ai'] : ['form'];
  const hours = parts.map(() => new Array(24).fill(0)); let counted = 0;
  const byHour = Array.from({ length: 24 }, () => []);   // the leads behind each bar — click a bar to see them (per Isaac, Nov 19)
  for (const l of leads) { const pi = parts.indexOf(l.type); if (pi < 0) continue; const h = _mkdLocalHour(l); if (h == null) continue; hours[pi][h]++; counted++; byHour[h].push(l); }
  const tot = (h) => parts.reduce((a, _, i) => a + hours[i][h], 0);
  const max = Math.max(1, ...Array.from({ length: 24 }, (_, h) => tot(h)));
  const biz = (h) => h >= 8 && h < 18;   // solid bars = 8am–6pm local
  const afterN = Array.from({ length: 24 }, (_, h) => biz(h) ? 0 : tot(h)).reduce((a, v) => a + v, 0);
  const lab = (h) => h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : (h - 12) + 'p';
  const COL = { call: '#DF643A', ai: '#323230', form: '#5F6C5B' };
  const NAME = { call: 'Calls handled', ai: 'AI calls', form: 'Forms' };
  const nOf = (t) => leads.filter(l => l.type === t).length;
  const toggle = el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } },
    ...[['call', 'Calls', nOf('call') + nOf('ai')], ['form', 'Forms', nOf('form')]].map(([v, t, n]) => el('button', { class: 'px-2.5 py-1 text-[11px] font-bold', style: kind === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { state._mkdHourKind = v; mountApp(); } }, t + ' ' + fmt.int(n))));
  const legend = el('div', { class: 'flex items-center gap-3 text-[11px]', style: { color: 'var(--text-muted)' } },
    ...parts.slice().reverse().map(t => el('span', { class: 'inline-flex items-center gap-1' }, el('span', { style: { width: '10px', height: '10px', borderRadius: '2px', background: COL[t], display: 'inline-block' } }), NAME[t] + ' ' + fmt.int(hours[parts.indexOf(t)].reduce((a, v) => a + v, 0)))));
  const bars = el('div', { class: 'flex items-end gap-1', style: { height: '150px' } },
    ...Array.from({ length: 24 }, (_, h) => {
      const v = tot(h);
      const tip = lab(h) + ' · ' + parts.map((t, i) => NAME[t] + ' ' + fmt.int(hours[i][h])).join(' · ') + (biz(h) ? ' · business hours' : ' · after hours') + (v ? ' · click for the leads' : '');
      return el('div', { class: 'flex-1 flex flex-col items-center justify-end' + (v ? ' cursor-pointer hover:brightness-90' : ''), title: tip,
        onclick: v ? () => {
          const tzOf = (l) => MKD_OFFICE_TZ[String(l.market || '').toUpperCase()] || 'America/New_York';
          const rows = byHour[h].map(l => { let lt = ''; try { lt = new Intl.DateTimeFormat('en-US', { timeZone: tzOf(l), hour: 'numeric', minute: '2-digit' }).format(new Date((l.dUtc || l.d) + 'T' + l.t + ':00Z')); } catch (e) { lt = l.t; } return Object.assign({}, l, { _lt: lt }); });
          _mkdOpenLeads((kind === 'call' ? 'Calls' : 'Forms') + ' · ' + lab(h) + '–' + lab((h + 1) % 24) + ' local · ' + lbl, rows);
        } : null },
        v ? el('div', { class: 'text-[9px] tabular-nums mb-1', style: { color: 'var(--text-muted)' } }, fmt.int(v)) : null,
        // stacked: the last part (AI calls) on top, calls handled underneath
        ...parts.slice().reverse().map((t, k, arr) => { const n = hours[parts.indexOf(t)][h]; if (!n && v) return null;
          return el('div', { style: { width: '100%', height: (v ? Math.max(2, Math.round(120 * n / max)) : 2) + 'px', background: COL[t], opacity: biz(h) ? '1' : '.45', borderRadius: k === 0 || !arr.slice(0, k).some(x => hours[parts.indexOf(x)][h]) ? '2px 2px 0 0' : '0' } }); }));
    }));
  const axis = el('div', { class: 'flex gap-1 mt-1' }, ...Array.from({ length: 24 }, (_, h) => el('div', { class: 'flex-1 text-center text-[9px] tabular-nums', style: { color: h % 3 === 0 ? 'var(--text-muted)' : 'transparent' } }, lab(h))));
  return el('div', { class: 'card p-4', style: { borderTopColor: COL[parts[0]] } },
    el('div', { class: 'flex items-center gap-3 flex-wrap mb-3' },
      el('div', {}, el('h3', { class: 'text-base font-bold' }, 'Traffic by hour · ' + lbl),
        el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'Each office’s local time · solid = 8am–6pm, faded = after hours · ' + fmt.int(afterN) + ' of ' + fmt.int(counted) + ' after hours'
          + (noHour ? ' · ' + fmt.int(noHour) + ' back-filled by Pest AI with no real time, left off' : '')
          + (unknown ? ' · ' + fmt.int(unknown) + ' leads of unknown type (moved stage before the sync saw them)' : ''))),
      el('span', { class: 'ml-auto' }), legend, toggle),
    counted ? el('div', {}, bars, axis) : el('div', { class: 'py-8 text-center text-sm', style: { color: 'var(--text-muted)' } }, 'No ' + (kind === 'call' ? 'calls' : 'forms') + ' for ' + lbl + ' yet' + (unknown ? ' — the sync started keeping the entry stage on Nov 18; older leads show as unknown.' : '.')));
}
