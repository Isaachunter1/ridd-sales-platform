// ┌─ src/85-marketing-pulse.js ────────────────────────────────────────────
// │ Marketing → Metrics = the Marketing Pulse (per Isaac, Oct 15 — the brief in
// │ chat; Phase 1 audit published as "Marketing Pulse Data Audit"). Office Staff.
// │
// │ Definitions (each shown behind its ⓘ):
// │   Lead   = a GoHighLevel OPPORTUNITY (contacts are mostly FieldRoutes customer
// │            imports and door-to-door records). One per person per 30 days;
// │            raw opportunity events are kept next to the unique count.
// │   Sale   = an Office Staff FieldRoutes sale (initial booked or done, renewals
// │            out) whose person (normalized phone, else email) came in as a lead
// │            in the conversion window before it (30 / 60 / 90 days). Exact match
// │            only — no fuzzy name matching.
// │   Spend  = the QuickBooks Advertising & Marketing account, charge by charge
// │            (per Isaac, Oct 15): each charge assigned to a vendor / channel on
// │            the Spend card (or Marketing → Spend). The ad platforms only add
// │            campaign detail and a QuickBooks-vs-platform check — never added
// │            in. Missing data says so; it is never shown as $0.
// │   CAC    = marketing spend ÷ sales. Fully loaded adds the hand-entered
// │            wages / incentives, only for months that have them; otherwise it
// │            says unavailable.
// │   Revenue: contracted (contract value) and collected (payments on the account
// │            since the sale) are kept apart; ROAS is labeled with which it uses.
// │ Two reporting modes: Cohort (leads that came in the range, followed forward)
// │ and Activity (what happened in the range, by the day it happened).
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
const MKP_C = { get ink() { return state.theme === 'dark' ? '#E6E6DC' : '#323230'; }, accent: '#DF643A', sage: '#5F6C5B', amber: '#B4762A', red: '#C2412D', get grid() { return state.theme === 'dark' ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)'; }, get txt() { return state.theme === 'dark' ? '#C9C9BE' : '#555'; } };
const MKP_PLATFORM = new Set(['Facebook', 'Google Ads', 'Google Local Services']);
const MKP_NOT_A_SOURCE = /^\s*local\s*presence\b/i;   // callback tracking number, not a lead source (per Isaac, Nov 18)
const MKP_GROUPS = [['Google Ads', ['Google Ads', 'Google Local Services']], ['Meta Ads', ['Facebook']], ['Organic', ['Organic', 'PestBooker', 'Click-To-Buy']], ['Referral', ['Referral']]];
function mkpGroupOf(prov) {
  for (const [g, list] of MKP_GROUPS) if (list.includes(prov)) return g;
  if (prov === 'Unmapped') return 'Other';
  return ghlPaidSet().has(prov) ? 'Lead vendors' : 'Other';
}
const _mkpIso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const _mkpAdd = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return _mkpIso(d); };
const _mkpDays = (a, b) => Math.round((Date.parse(b + 'T12:00') - Date.parse(a + 'T12:00')) / 86400000) + 1;
const _mkpMs = (iso) => Date.parse(String(iso).slice(0, 10) + 'T12:00');
function mkpMarketOf(name) { const s = String(name || '').trim(); return s ? _mktgTC(s) : ''; }

// ── Filters ──────────────────────────────────────────────────────────────────
// Date range = the sales dashboard's picker (per Isaac, Oct 16): same presets, same bounds; defaults to This Month.
function mkpRangeOptions() { return (typeof appRangeOptions === 'function' ? appRangeOptions() : [{ id: 'this_month', label: 'This Month' }, { id: 'custom', label: 'Custom…' }]).map(o => [o.id, o.label]); }
function mkpFilters() {
  const F = state._mkp || (state._mkp = {});
  if (!mkpRangeOptions().some(r => r[0] === F.range)) F.range = 'this_month';
  if (![30, 60, 90].includes(F.win)) F.win = 90;
  if (!['cohort', 'activity'].includes(F.mode)) F.mode = 'cohort';
  // Last touch only, no campaign filter (per Isaac, Nov 2 — both pickers retired; a filter left over from an
  // earlier session would otherwise keep narrowing the page with no control on screen to clear it).
  F.attr = 'last'; F.campaign = ''; F.type = '';   // calls vs forms retired too (per Isaac, Nov 2 — GHL only knows it while a lead sits in its first stage)
  return F;
}
function mkpRange() {
  const F = mkpFilters(), t = _mkpIso(new Date());
  let from, to = t;
  const ok = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  if (F.range === 'custom') { from = ok(F.from) ? F.from : t.slice(0, 8) + '01'; to = ok(F.to) ? F.to : t; }
  else if (F.range === 'all_time') { const AL = mkpAllLeads(); from = (AL && AL.leads.length ? AL.leads[0].d : t.slice(0, 4) + '-01-01'); }
  else { const b = typeof appRangeBounds === 'function' ? appRangeBounds(F.range) : { start: t.slice(0, 8) + '01', end: t }; from = b.start || t.slice(0, 8) + '01'; to = b.end && b.end < t ? b.end : t; }
  if (from > to) { const x = from; from = to; to = x; }
  const n = _mkpDays(from, to);
  // Prior period: the calendar presets compare to the same span of the previous month / year (This Month → the
  // same days last month); everything else to the same number of days just before.
  let pTo = _mkpAdd(from, -1), pFrom = _mkpAdd(pTo, -(n - 1));
  const shift = (iso, months) => { const [y, m, d] = iso.split('-').map(Number); const last = new Date(y, m - 1 + months + 1, 0).getDate(); return _mkpIso(new Date(y, m - 1 + months, Math.min(d, last), 12)); };
  if (F.range === 'this_month' || F.range === 'last_month') { pFrom = shift(from, -1); pTo = F.range === 'last_month' ? _mkpAdd(from, -1) : shift(to, -1); }
  else if (F.range === 'this_year' || F.range === 'last_year' || /^year:/.test(F.range)) { pFrom = shift(from, -12); pTo = shift(to, -12); }
  const label = F.range === 'custom' ? fmt.dateShortYear(from) + ' – ' + fmt.dateShortYear(to) : (mkpRangeOptions().find(r => r[0] === F.range) || [, 'Range'])[1];
  return { from, to, n, pFrom, pTo, label };
}

// ── Leads: GoHighLevel opportunities, deduped ────────────────────────────────
function _mkpContactIdx() {
  const G = state._ghl; if (!G || !G.rows) return null;
  const M = _mkpContactIdx._m; if (M && M.src === G.rows) return M;
  const byP = new Map(), byE = new Map();
  for (const r of G.rows) { if (r[4] && !byP.has(r[4])) byP.set(r[4], r); if (r[5] && !byE.has(r[5])) byE.set(r[5], r); }
  return (_mkpContactIdx._m = { src: G.rows, byP, byE });
}
// Every opportunity → lead record, deduped: a person's opportunity within 30 days of their last counted one is a
// repeat (a second call, a second form), not a new lead. { leads, raw } over the whole file, memoized.
const _mkpTzFmt = new Map();
function _mkpLocalDay(d, t, market) {
  if (!d || !t || !/^\d{1,2}:\d{2}/.test(String(t))) return d;
  const tz = (typeof MKD_OFFICE_TZ !== 'undefined' && MKD_OFFICE_TZ[String(market || '').toUpperCase()]) || 'America/New_York';
  let f = _mkpTzFmt.get(tz); if (!f) { try { f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { return d; } _mkpTzFmt.set(tz, f); }
  const dt = new Date(d + 'T' + String(t).padStart(5, '0').slice(0, 5) + ':00Z'); if (isNaN(dt)) return d;
  return f.format(dt);
}
function mkpAllLeads() {
  const G = state._ghl; if (!G || !G.opps) return null;
  const sig = JSON.stringify(ghlSourceMap()) + '|' + mkpFilters().attr + '|' + (typeof _mktgStore === 'function' ? (_mktgStore().channels || []).join(',') : '') + '|' + (typeof mkpFrSources === 'function' ? mkpFrSources().join(',') : '');
  const M = mkpAllLeads._m; if (M && M.src === G.opps && M.sig === sig && M.subs === state.reportingSubscriptions && M.zip === (typeof _ghlZipOffice === 'function' ? _ghlZipOffice() : null)) return M.out;
  const CI = _mkpContactIdx(), zipOff = typeof _ghlZipOffice === 'function' ? _ghlZipOffice() : new Map();
  const chSet = typeof mkmChannelSet === 'function' ? mkmChannelSet() : null;
  const lab = G.labels, paid = ghlPaidSet(), stages = G.stages || [], first = mkpFilters().attr === 'first';
  const _pc = new Map();
  const provOf = (i) => { if (i == null || i < 0) return 'Unmapped'; if (_pc.has(i)) return _pc.get(i); const r = _provOf(i); _pc.set(i, r); return r; };
  // No decent match → not a lead (per Isaac, Nov 16): an opportunity source nothing maps is left out of lead counts
  // until someone maps it on the Marketing to-do card, instead of piling up under 'Unmapped'.
  const _provOf = (i) => { const p = ghlProviderOf(lab[i]); if (!p || p === GHL_NOT_LEAD) return GHL_NOT_LEAD; return chSet && !chSet.has(p) ? GHL_NOT_LEAD : p; };
  const sorted = G.opps.filter(o => o && o[0] && (o[2] || o[3])).slice().sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[4] || '') < (b[4] || '') ? -1 : (a[4] || '') > (b[4] || '') ? 1 : 0);   // plain compares: localeCompare on 36K rows cost ~1s
  const lastAt = new Map(), lastProv = new Map(), leads = []; let raw = 0, notLead = 0, curCust = 0;
  // Offices a source label can name: the active offices plus every office a ZIP maps to, longest name first so
  // "Virginia Beach" is not read as another office's shorter name. Matched as whole words; one answer per label.
  const _offNames = [...new Set((state.offices || []).filter(o => o && o.name && o.active !== false).map(o => mkpMarketOf(o.name)).concat([...zipOff.values()].map(mkpMarketOf)).filter(Boolean))].sort((x, y) => y.length - x.length);
  const _offRx = _offNames.map(n => [n, new RegExp('(^|[^a-z0-9])' + n.toLowerCase().replace(/[^a-z0-9]+/g, '[^a-z0-9]+') + '([^a-z0-9]|$)', 'i')]);
  const _labOff = new Map();
  const labelOffice = (label) => { const k = String(label || ''); if (!k) return ''; if (_labOff.has(k)) return _labOff.get(k); const hit = _offRx.find(([, rx]) => rx.test(k)); const v = hit ? hit[0] : ''; _labOff.set(k, v); return v; };
  // Batch-made opportunities (per Isaac, Nov 23 — "so many calls right at 7am"): when Pest AI back-fills cards
  // (95 call cards on Nov 19 between 6:30 and 7:05 am Eastern), each is stamped with the moment it was made, not
  // when the person called. Ten or more opportunities in the same 10 minutes is a batch, not traffic: those take the
  // date and time their contact was created (when the call or form actually came in), or, with no earlier contact,
  // keep their date but lose their hour so they stay off the traffic-by-hour chart.
  const _bk = (o) => o[0] + ' ' + String(o[4] || '').slice(0, 4), _bkN = new Map();
  for (const o of sorted) if (o[4]) _bkN.set(_bk(o), (_bkN.get(_bk(o)) || 0) + 1);
  for (const o of sorted) {
    const c = (o[2] && CI && CI.byP.get(o[2])) || (o[3] && CI && CI.byE.get(o[3])) || null;
    let oD = o[0], oT = o[4] || '', batch = false;
    if (oT && _bkN.get(_bk(o)) >= 10) { batch = true; if (c && c[0] && c[0] < o[0] && _mkpMs(o[0]) - _mkpMs(c[0]) <= 30 * 86400000) { oD = c[0]; oT = c[7] || ''; } else oT = ''; }
    // "Local Presence | <office>" is not a source (per Isaac, Nov 18): it is the tracking number people call back on
    // after an outbound call, so an opportunity stamped with it keeps the source that actually brought the lead in —
    // the contact's. Treated like a blank opportunity source that falls through to the contact.
    const passThrough = o[1] >= 0 && MKP_NOT_A_SOURCE.test(String(lab[o[1]] || ''));
    const again = o[9] === 1;   // a later source on the same opportunity (a resubmission through another channel)
    // PestBooker is the online booking page and a sales rep, never a lead channel (per Isaac, Nov 30 — "Pestbooker
    // should not count as a lead channel"). A PestBooker stamp after another source is not a new touch. An opportunity
    // that STARTS as PestBooker takes the source its contact came in with when that contact was made in the 30 days
    // before it, and otherwise is Organic (someone who went straight to the website and booked). The lead keeps its
    // "PestBooker | Office" label, so the drill-down still shows where the channel came from.
    const pbStamp = o[1] >= 0 && /^\s*pest\s*booker\b/i.test(String(lab[o[1]] || ''));
    if (again && (passThrough || pbStamp || first)) continue;   // a tracking-number or PestBooker stamp is not a new touch; first-touch view ignores later ones
    let prov = o[1] == null || o[1] < 0 || passThrough ? GHL_NOT_LEAD : provOf(o[1]);   // no source on the opportunity → not a lead either
    let provBy = '';   // why this channel (shown in the Lead flow contact list, per Isaac, Dec 17 2026)
    if ((first || passThrough) && c) { const fp = provOf(c[1] >= 0 ? c[1] : c[2]); if (fp && fp !== 'Unmapped' && fp !== GHL_NOT_LEAD) { prov = fp; provBy = passThrough ? 'The opportunity carried a tracking-number label, so it took the contact\u2019s own source' : 'First-touch view: the contact\u2019s first source'; } }
    if (pbStamp && !first && c && c[0] && c[0] <= o[0] && _mkpMs(o[0]) - _mkpMs(c[0]) <= 30 * 86400000) { const fp = provOf(c[1] >= 0 ? c[1] : c[2]); if (fp && fp !== 'Unmapped' && fp !== GHL_NOT_LEAD) { prov = fp; provBy = 'PestBooker stamp on a contact made within 30 days before it, so it keeps the contact\u2019s source'; } }
    if (prov === 'PestBooker') { prov = 'Organic'; provBy = 'PestBooker booking with no earlier source: counted as Organic (someone who went straight to the website)'; }
    if (prov === GHL_NOT_LEAD) { notLead++; continue; }
    // Vendor rule (per Isaac, Oct 9 + Nov 19): DoLead and ElectGen run their own Meta ads, so their lead lands with a
    // Facebook tag on the opportunity ("FB - $39", "Paid Social"). When the person's contact was CREATED by the vendor
    // within a day of that opportunity, it's the vendor's lead — one touch, not a Facebook touch after it. (218
    // opportunities in 2026 were reading as Facebook.)
    if (prov === 'Facebook' && c && c[1] >= 0) { const v = provOf(c[1]); if ((v === 'DoLead' || v === 'ElectGen') && Math.abs(_mkpMs(c[0]) - _mkpMs(o[0])) <= 86400000) { prov = v; provBy = 'Facebook tag on the opportunity, but ' + v + ' created the contact within a day: vendor rule'; } }
    // A current customer calling or writing in is not a lead (per Isaac, Nov 19 — brand-search calls are mostly them).
    if (o[2] && typeof ghlIsCurrentCustomer === 'function' && ghlIsCurrentCustomer(o[2], o[0])) { notLead++; curCust++; continue; }
    raw++;
    const key = o[2] ? 'p' + o[2] : 'e' + o[3];
    const ms = _mkpMs(oD), prev = lastAt.get(key);
    // A resubmission through a DIFFERENT channel counts for that channel too (per Isaac, Nov 25: "we do have to pay
    // for them"); through the same channel inside 30 days it is still a repeat.
    // A changed label that maps to the SAME channel is Pest AI tidying its own label ("FB" → "Facebook | Atlanta",
    // an office added or dropped), never a new touch — whatever the gap (fix, Nov 30).
    if (again && lastProv.get(key) === prov) continue;
    if (prev != null && ms - prev < 30 * 86400000 && !(again && lastProv.get(key) !== prov)) continue;
    lastAt.set(key, ms); lastProv.set(key, prov);
    const stage = o[6] != null && o[6] >= 0 ? stages[o[6]] || '' : '';
    // How the lead arrived (per Isaac, Nov 18): the FIRST stage the sync saw it in ([8]) — every opportunity lands in
    // AI Calls, New Lead - Forms or New Lead - Calls first — falling back to the current stage for rows synced before
    // the sync kept that. 'ai' = AI Calls, 'call', 'form', '' = unknown (moved before the sync first saw it).
    const firstStage = o[8] != null && o[8] >= 0 ? stages[o[8]] || '' : '';
    const typeOf = (st) => /\bai\b/i.test(st) ? 'ai' : /forms?/i.test(st) ? 'form' : /calls?/i.test(st) ? 'call' : '';
    // Before the sync kept the entry stage (Nov 18), most opportunities had already been moved to Lost / No Contact /
    // Follow Up, so the stage says nothing about how they arrived. For sources that only ever arrive one way the
    // source label settles it (per Isaac, Nov 18 — Google Local Services and Service Direct calls were showing as a
    // handful): LSA = calls (its "Message Lead" = form), Service Direct = calls, Voice AI Line = AI calls,
    // PestBooker = form. Mixed sources (Facebook, DoLead, Angi, Google Ads) stay unknown rather than guessed.
    const srcLabel = passThrough && c ? String(lab[c[1] >= 0 ? c[1] : c[2]] || '') : o[1] >= 0 ? String(lab[o[1]] || '') : '';
    // Born in a worked stage (per Isaac, Nov 24 — calls read far too low): forms land in New Lead - Forms and the Voice AI
    // line in AI Calls on their own, so an opportunity the sync first saw already in Sold / No Contact / Needs Follow
    // Up / Lost / Text Preferred was opened by a rep on a live call. Nov 18–23: 87 born in Sold, 13 in No Contact.
    const bornWorked = firstStage && /sold|no contact|follow ?up|lost|text preferred/i.test(firstStage) ? 'call' : '';
    const typeBySource = /message lead/i.test(srcLabel) ? 'form' : /local services|\blsa\b|service direct/i.test(srcLabel) ? 'call' : /voice ai/i.test(srcLabel) ? 'ai' : /pest ?booker/i.test(srcLabel) ? 'form' : '';
    // Office-local date (per Isaac, Nov 19 — leads dated Nov 19 on the evening of Nov 18): GoHighLevel stamps the
    // opportunity in UTC, so anything after ~7 pm Eastern landed on the next day (and the next month on the 31st).
    // d = the date in the office's time zone; dUtc + t keep the raw stamp for the hour chart.
    // Office (per Isaac, Nov 25): the office named in the source label comes first ("Facebook | Atlanta",
    // "FB | Charleston | RPC") — campaigns are built per office, so that is the office that paid for the lead. Then the
    // office tag Pest AI puts on the contact, then the contact's ZIP. The ZIP's office is kept alongside so a lead whose
    // ZIP sits in another market still shows it.
    const zipMkt = c ? mkpMarketOf(zipOff.get(c[6])) : '', tagMkt = c && c[11] >= 0 && lab[c[11]] ? mkpMarketOf(lab[c[11]]) : '';
    const labMkt = labelOffice(srcLabel);
    const mkt = labMkt || tagMkt || zipMkt;
    const mktBy = labMkt ? 'source label' + (zipMkt && zipMkt !== labMkt ? ' · ZIP ' + c[6] + ' is ' + zipMkt : '') : tagMkt ? 'office tag' : zipMkt ? 'ZIP ' + c[6] : '';
    const ld = oT ? _mkpLocalDay(oD, oT, mkt) : oD;
    leads.push({ d: ld, dUtc: oD, t: oT, batch, p: o[2] || '', e: o[3] || '', prov, provBy: provBy || (srcLabel ? 'Pest AI source \u201c' + srcLabel + '\u201d is mapped to ' + prov : 'Mapped to ' + prov), label: srcLabel, group: mkpGroupOf(prov), paid: paid.has(prov),
      campaign: o[7] != null && o[7] >= 0 ? lab[o[7]] : '', status: String(o[5] || '').toLowerCase(), stage, firstStage, mv: !again && Array.isArray(o[10]) ? o[10] : null,   // mv = stage moves [date, HH:MM, stage index] (sync, Dec 21 2026)
      type: typeOf(firstStage) || bornWorked || typeOf(stage) || typeBySource, typeSure: !!typeOf(firstStage), market: mkt,
      tag: c && c[12] >= 0 && lab[c[12]] ? lab[c[12]] : '', mktBy, again });   // office tag from Pest AI first, ZIP second (per Isaac, Nov 18)
  }
  const out = { leads, raw, notLead, curCust };
  mkpAllLeads._m = { src: G.opps, sig, subs: state.reportingSubscriptions, zip: zipOff, out };
  return out;
}

// ── Spend ────────────────────────────────────────────────────────────────────
// Daily platform spend for the page's window (current + prior period), from /api/ad-spend?daily=1 (≤120 days);
// longer windows fall back to the monthly rows, pro-rated by day and labeled.
function mkpLoadDaily(from, to) {
  state._mkpDaily = state._mkpDaily || {};
  const k = from + '|' + to; const cur = state._mkpDaily[k];
  if (cur && (cur.rows || cur.loading || (cur.failAt && Date.now() - cur.failAt < 120000))) return cur;
  state._mkpDaily[k] = { loading: true };
  _apiAuthHeaders({ accept: 'application/json' })
    .then(h => fetch('/api/ad-spend?daily=1&from=' + from + '&to=' + to, { headers: h }))
    .then(r => r.ok ? r.json() : r.json().catch(() => ({})).then(j => { throw new Error(j.error || ('HTTP ' + r.status)); }))
    .then(j => { state._mkpDaily[k] = { rows: j.daily || [], errors: j.errors || [], pulledAt: j.pulledAt, from: j.from }; state._mkpMemo = null; mountApp(); })
    .catch(e => { state._mkpDaily[k] = { failAt: Date.now(), error: String((e && e.message) || e) }; mountApp(); });
  return state._mkpDaily[k];
}
// Spend = the QuickBooks Advertising & Marketing expense lines (per Isaac, Oct 15): the Pulse spend is a mirror of
// the transactions in that account, each assigned to a vendor / channel (the Google card charges place themselves
// by the Ads account's last four; anything else is picked once). The ad platforms are NOT spend here — they give
// the campaign detail (clicks, CTR, CPC, platform leads) and a reconciliation check against QuickBooks.
//   lines: [{ d, prov, market, amt, src:'qbo', kind:'ad', tx }] — one per market share of a transaction
//   plat:  [{ d, prov, market, amt, src:'platform', campaign, clicks, impr, pLeads }] — detail only, never added in
function mkpSpendLines(win) {
  const out = { lines: [], plat: [], platform: 'none', vendor: 'none', notes: [], covered: new Set(), missing: [] };
  const branchesFor = (y) => (typeof _mktgBranchList === 'function') ? _mktgBranchList(y).all : [];
  // Platforms (detail + reconciliation)
  const D = win.daily;
  // A campaign's market split is the same every day of a month — work it out once per campaign × month.
  const shareMemo = new Map(), brMemo = new Map();
  const pushPlat = (r, d, amt) => {
    const ym = d.slice(0, 7), sk = r.platform + '|' + r.acct + '|' + r.campaign + '|' + ym;
    let shares = shareMemo.get(sk);
    if (!shares) {
      const y = Number(d.slice(0, 4)); let branches = brMemo.get(y); if (!branches) { branches = branchesFor(y); brMemo.set(y, branches); }
      const offs = typeof adOfficesOf === 'function' ? adOfficesOf(r, branches).filter(b => branches.includes(b)) : [];
      if (!offs.length && typeof adGeoSplit === 'function') { const g = adGeoSplit(Object.assign({}, r, { ym }), branches); if (g) { const tot = Object.values(g.by).reduce((a, v) => a + v, 0) + (g.unmapped || 0); if (tot > 0) shares = Object.entries(g.by).map(([b, v]) => [b, v / tot]).concat(g.unmapped ? [['', g.unmapped / tot]] : []); } }
      if (!shares) shares = offs.length ? offs.map(b => [b, 1 / offs.length]) : [['', 1]];
      shareMemo.set(sk, shares);
    }
    for (const [b, f] of shares) out.plat.push({ d, prov: adProviderOf(r), market: mkpMarketOf(b), amt: amt * f, src: 'platform', campaign: r.campaign, acct: r.acctName || r.acct, platform: r.platform, clicks: (r.clicks || 0) * f, impr: (r.impr || 0) * f, pLeads: (r.leads || 0) * f, kind: 'ad' });
  };
  if (D && D.rows) {
    out.platform = 'daily';
    for (const r of D.rows) if (r.d >= win.from && r.d <= win.to && r.spend > 0) pushPlat(r, r.d, r.spend);
  } else {
    let any = false;
    for (let y = Number(win.from.slice(0, 4)); y <= Number(win.to.slice(0, 4)); y++) {
      if (typeof reportingLoadAdSpend === 'function') reportingLoadAdSpend(y);
      const S = (state._adSpend || {})[y]; if (!S || !S.rows || !S.rows.some(r => r.spend > 0)) continue; any = true;
      for (const r of S.rows) {
        if (!(r.spend > 0)) continue;
        const ym = r.ym, dim = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
        const a = ym + '-01' < win.from ? win.from : ym + '-01', e = ym + '-' + String(dim).padStart(2, '0'), b = e > win.to ? win.to : e;
        if (a > b) continue;
        pushPlat(r, a, r.spend * _mkpDays(a, b) / dim);   // one line per campaign-month (detail only), on the overlap's first day
      }
    }
    if (any) out.platform = 'monthly';
  }
  // QuickBooks: every Advertising & Marketing line, on its transaction date.
  if (typeof spqAllocMonth === 'function') {
    for (let ym = win.from.slice(0, 7); ym <= win.to.slice(0, 7); ) {
      const A = spqAllocMonth(ym);
      if (A && A.lines && A.lines.length) {
        out.covered.add(ym);
        // A provider's market split = its office split on the Spend tab for the month (same driver, same dollars).
        const shareOf = {};
        for (const p in A.cells) { const C = A.cells[p], t = Object.values(C).reduce((x, v) => x + (v > 0 ? v : 0), 0); shareOf[p] = t > 0 ? Object.entries(C).filter(([, v]) => v > 0).map(([bb, v]) => [bb, v / t]) : null; }
        for (const L of A.lines) {
          const d = ym + '-' + String(L.day || '01').padStart(2, '0');
          if (d < win.from || d > win.to || L.prov === SPQ_SKIP) continue;
          const prov = !L.prov ? 'Needs a vendor' : L.prov === SPQ_TOOLS ? SPQ_TOOLS_LABEL : L.prov;
          const tx = { ym, day: L.day, d, payee: L.payee, memo: L.memo, amt: L.amt, acctLeaf: L.acctLeaf, prov: L.prov, how: L.how, txn: L.txn, journal: L.journal };
          const shares = (L.prov && shareOf[L.prov]) || [['', 1]];
          for (const [bb, f] of shares) out.lines.push({ d, prov, market: mkpMarketOf(bb), amt: L.amt * f, src: 'qbo', kind: 'ad', tx, shared: !bb, allocated: shares.length > 1 });
        }
      } else out.missing.push(ym);
      const dd = new Date(ym + '-01T12:00'); dd.setMonth(dd.getMonth() + 1); ym = _mkpIso(dd).slice(0, 7);
    }
    out.vendor = out.covered.size ? 'qbo' : 'none';
  }
  return out;
}

// ── Cohort + activity model, memoized per filter set ─────────────────────────
function mkpModel() {
  const F = mkpFilters(), R = mkpRange();
  const AL = perfT('pulse:leads', () => mkpAllLeads()); if (!AL) return null;
  const crm = (state.reportingSubscriptions || []).length && typeof _mkmOfficeCrmIndex === 'function' ? _mkmOfficeCrmIndex() : null;
  const winDays = F.win;
  const wFrom = R.pFrom, wTo = R.to;   // current + prior period
  const daily = R.n * 2 <= 120 ? mkpLoadDaily(wFrom, wTo) : null;
  const sig = [wFrom, wTo, winDays, F.attr, F.mode, F.market || '', F.ch || '', F.campaign || '', F.type || '', daily && daily.rows ? daily.rows.length : 'm', JSON.stringify(_spqStoreSig())].join('|');
  const M = state._mkpMemo; if (M && M.sig === sig && M.al === AL && M.subs === state.reportingSubscriptions) return M.v;
  const chOk = (l) => !F.ch || (F.ch.startsWith('g:') ? l.group === F.ch.slice(2) : l.prov === F.ch.slice(2));
  const keep = (l) => chOk(l) && (!F.market || l.market === F.market) && (!F.campaign || l.campaign === F.campaign) && (!F.type || l.type === F.type);
  // Leads that could have produced a sale in the window: from (prior start − window) to the range end.
  const lo = _mkpAdd(wFrom, -winDays);
  const pool = AL.leads.filter(l => l.d >= lo && l.d <= wTo);
  const conv = perfT('pulse:conversions', () => semLeadConversions(pool, crm, winDays));
  const booked = (s) => { const ist = String(s.initial_status || '').trim().toLowerCase(); return !!s.initial_serviced_date || ist === 'completed' || ist === 'pending'; };
  const notRen = (s) => typeof reportingSourceClass !== 'function' || reportingSourceClass(reportingSourceOf(s)) !== 'renewal';
  for (const x of conv) {
    const s = x.sale; x.sold = !!(x.converted && s && booked(s) && notRen(s));
    if (x.sold) { const m = x.lead.p && crm.byPhone.get(x.lead.p) ? 'phone' : 'email'; x.match = m;
      x.svc = !!(s.initial_serviced_date || String(s.initial_status || '').trim().toLowerCase() === 'completed');
      x.active = String(s.subscription_status || '').trim().toLowerCase() === 'active' && !s.subscription_date_canceled;
      x.cxl = !!s.subscription_date_canceled; x.cv = Number(s.subscription_contract_value) || 0; x.acv = Number(s.annual_recurring_value) || 0;
      x.col = s.collected_since_sale == null || s.collected_since_sale === '' ? null : Number(s.collected_since_sale) || 0;
      x.days = Math.max(0, Math.round((_mkpMs(s.sold_date) - _mkpMs(x.lead.d)) / 86400000));
      const svcD = s.initial_serviced_date || (x.svc ? s.initial_service : null); x.svcDays = svcD ? Math.max(0, Math.round((_mkpMs(svcD) - _mkpMs(x.lead.d)) / 86400000)) : null; }
  }
  const SP = perfT('pulse:spend', () => mkpSpendLines({ from: wFrom, to: wTo, daily }));
  const spOk = (s) => (!F.ch || (F.ch.startsWith('g:') ? mkpGroupOf(s.prov) === F.ch.slice(2) : s.prov === F.ch.slice(2))) && (!F.market || s.market === F.market) && (!F.campaign || s.campaign === F.campaign);
  // A campaign filter can only be answered by the platforms (QuickBooks charges don't name campaigns) — say so on the card.
  const spendIn = (a, b, kind) => (F.campaign ? SP.plat : SP.lines).filter(s => s.d >= a && s.d <= b && (kind ? s.kind === kind : true) && spOk(s));
  const monthsIn = (a, b) => { const o = []; for (let ym = a.slice(0, 7); ym <= b.slice(0, 7); ) { o.push(ym); const dd = new Date(ym + '-01T12:00'); dd.setMonth(dd.getMonth() + 1); ym = _mkpIso(dd).slice(0, 7); } return o; };
  // A period's numbers, in the page's mode.
  // Every Office Staff new sale in the period, lead or not (per Isaac, Nov 2): the New revenue card runs on this —
  // initial pending or serviced, renewals out — so it reads like the TV board; the lead-matched figure rides along.
  const offSubs = (state.reportingSubscriptions || []).filter(s => String(s.sold_by_type || '').trim() === 'Office Staff' && booked(s) && notRen(s) && (!F.market || mkpMarketOf(s.office_name) === F.market));
  const allIn = (a, b) => F.ch || F.campaign || F.type ? null : offSubs.filter(s => { const d = String(s.sold_date || '').slice(0, 10); return d >= a && d <= b; });
  const period = (a, b) => {
    const all = allIn(a, b);
    const cohort = conv.filter(x => x.lead.d >= a && x.lead.d <= b && keep(x.lead));
    const sales = F.mode === 'cohort' ? cohort.filter(x => x.sold) : conv.filter(x => x.sold && keep(x.lead) && String(x.sale.sold_date).slice(0, 10) >= a && String(x.sale.sold_date).slice(0, 10) <= b);
    const ad = spendIn(a, b, 'ad').reduce((t, s) => t + s.amt, 0), tools = spendIn(a, b, 'tools').reduce((t, s) => t + s.amt, 0);
    const custSeen = new Set(); let col = 0, colKnown = 0;
    for (const x of sales) { const c = String(x.sale.customer_id); if (custSeen.has(c)) continue; custSeen.add(c); if (x.col != null) { col += x.col; colKnown++; } }
    // Sales with no GHL lead behind them (per Isaac, Nov 2: every lead should come through GHL, so these are the funnel leaks).
    const matchedSubs = new Set(sales.map(x => String(x.sale.subscription_id != null ? x.sale.subscription_id : x.sale.customer_id)));
    const noLead = all ? all.filter(r => !matchedSubs.has(String(r.subscription_id != null ? r.subscription_id : r.customer_id))) : null;
    return { leads: cohort, sales, n: cohort.length, s: sales.length, ad, tools, cv: sales.reduce((t, x) => t + x.cv, 0), acv: sales.reduce((t, x) => t + x.acv, 0), col: colKnown ? col : null,
      all: all ? { rows: all, s: all.length, cv: all.reduce((t, r) => t + (Number(r.subscription_contract_value) || 0), 0), noLead } : null };
  };
  const cur = period(R.from, R.to), prev = period(R.pFrom, R.pTo);
  // Fully loaded: wages / incentives as hand-entered by month (only when every month in range has them).
  const store = typeof _mktgStore === 'function' ? _mktgStore() : null;
  const labor = (() => { if (!store) return null; let t = 0, missing = 0; for (let ym = R.from.slice(0, 7); ym <= R.to.slice(0, 7); ) { const w = store.wages[ym] || {}, inc = store.incentives[ym] || {}; const s = Object.values(w).reduce((a, v) => a + (Number(v) || 0), 0) + Object.values(inc).reduce((a, v) => a + (Number(v) || 0), 0); if (!s) missing++; const dim = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate(); const ov = Math.max(0, _mkpDays(ym + '-01' < R.from ? R.from : ym + '-01', (ym + '-' + String(dim).padStart(2, '0')) > R.to ? R.to : ym + '-' + String(dim).padStart(2, '0'))); t += s * ov / dim; const dd = new Date(ym + '-01T12:00'); dd.setMonth(dd.getMonth() + 1); ym = _mkpIso(dd).slice(0, 7); } return missing ? null : t; })();
  const unlinkedCur = SP.lines.filter(x => x.d >= R.from && x.d <= R.to && x.prov === 'Needs a vendor').reduce((t, x) => t + x.amt, 0);
  const curMonths = monthsIn(R.from, R.to), spendGaps = curMonths.filter(ym => !SP.covered.has(ym)).map(ym => new Date(ym + '-01T12:00').toLocaleString('en-US', { month: 'short', year: ym.slice(0, 4) === R.to.slice(0, 4) ? undefined : 'numeric' }));
  const hasSpend = F.campaign ? SP.platform !== 'none' : curMonths.some(ym => SP.covered.has(ym));
  const prevSpendOk = F.campaign ? SP.platform !== 'none' && prev.ad > 0 : monthsIn(R.pFrom, R.pTo).every(ym => SP.covered.has(ym));
  const v = { R, F, AL, conv, SP, unlinkedCur, spendGaps, cur, prev, labor, daily, crm, keep, spOk, period, spendIn, hasSpend, prevSpendOk };
  state._mkpMemo = { sig, al: AL, subs: state.reportingSubscriptions, v };
  return v;
}
function _spqStoreSig() { try { const m = _mktgStore(); return [JSON.stringify([m.qbRules || {}, m.qbLineRules || {}, m.qbAlloc || {}, m.spend || {}]), (state.reportingIsSpendPayee && state.reportingIsSpendPayee.pulledAt) || '']; } catch (e) { return []; } }

// ── Marketing spend = the QuickBooks Advertising & Marketing charges, one row each, with the vendor pick ────
// (per Isaac, Oct 15). Picks save to the same rules as Marketing → Spend: by payee (every month) or this charge only.
function mkpOpenSpend(needsOnly) {
  const V = mkpModel(); if (!V) return;
  const { R } = V, admin = typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role);
  const byTx = new Map();
  for (const s of V.spendIn(R.from, R.to)) { if (!s.tx) continue; const o = byTx.get(s.tx) || byTx.set(s.tx, { tx: s.tx, prov: s.prov, mk: new Map(), amt: 0 }).get(s.tx); o.amt += s.amt; if (s.market) o.mk.set(s.market, (o.mk.get(s.market) || 0) + s.amt); }
  let rows = [...byTx.values()];
  const total = rows.reduce((t, r) => t + r.amt, 0), needs = rows.filter(r => r.prov === 'Needs a vendor');
  // Charges placed while this list is open stay on it (per Isaac, Oct 17 — "save it but still display them").
  const _keyOf = (r) => r.tx.ym + '|' + (r.tx.txn || [r.tx.d, r.tx.payee, r.tx.memo, (Number(r.tx.amt) || 0).toFixed(2)].join('|'));
  const keep = state._mkpSpendKeep instanceof Set ? state._mkpSpendKeep : (state._mkpSpendKeep = new Set());
  if (needsOnly && needs.length) rows = rows.filter(r => r.prov === 'Needs a vendor' || keep.has(_keyOf(r)));
  rows.sort((a, b) => ((a.prov === 'Needs a vendor') === (b.prov === 'Needs a vendor') ? 0 : a.prov === 'Needs a vendor' ? -1 : 1) || b.tx.d.localeCompare(a.tx.d) || b.amt - a.amt);
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const reopen = () => { close(); setTimeout(() => mkpOpenSpend(needsOnly), 0); };
  // Bulk select (per Isaac, Oct 17): tick charges, pick one vendor, apply to all of them in one save.
  const selKeys = new Set();
  const bulkCount = el('span', { class: 'text-[11px] font-semibold' });
  const bulkBar = el('div', { class: 'flex items-center gap-2 flex-wrap px-4 py-2 border-b', style: { borderColor: 'var(--border)', background: 'rgba(223,100,58,.07)', display: 'none' } });
  const paintBulk = () => { bulkBar.style.display = selKeys.size ? 'flex' : 'none'; bulkCount.textContent = selKeys.size + ' selected \u00b7 ' + _mkpUsd(rows.filter(r => selKeys.has(_keyOf(r))).reduce((t, r) => t + r.amt, 0)); };
  const th = (t, r) => el('th', { class: 'px-2 py-1.5 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: '0' } }, t);
  const td = (v, st, r) => el('td', { class: 'px-2 py-1.5 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: st || {} }, v == null || v === '' ? '—' : v);
  const selSt = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const opts = typeof spqChannelOptions === 'function' ? spqChannelOptions() : [];
  const pick = (r) => {
    const only = el('input', { type: 'checkbox', title: 'Only this charge — leave the payee’s other charges as they are', style: { accentColor: 'var(--accent)' } });
    const cur = r.tx.prov || '';
    const sel = el('select', { class: 'rounded-lg border px-1.5 py-0.5 text-[11px]', style: Object.assign({}, selSt, cur ? {} : { borderColor: '#DC2626' }),
      onchange: (e) => { let v = e.target.value; if (v === SPQ_NEW) { v = spqAskNewVendor(); if (!v) { reopen(); return; } } if (typeof spqSetRule === 'function') { spqSetRule(r.tx.ym, r.tx, v, only.checked); reopen(); } } },
      el('option', { value: '', selected: !cur, disabled: true }, 'Pick a vendor…'),
      ...opts.map(c => el('option', { value: c, selected: cur === c }, c)),
      el('option', { value: SPQ_TOOLS, selected: cur === SPQ_TOOLS }, SPQ_TOOLS_LABEL),
      el('option', { value: SPQ_SKIP }, 'Not marketing'),
      el('option', { value: SPQ_NEW }, '+ New vendor…'));
    return el('span', { class: 'inline-flex items-center gap-1.5' }, sel, el('label', { class: 'inline-flex items-center gap-1 text-[10px]', style: _mkpMuted }, only, 'this charge only'));
  };
  if (admin) {
    const bOnly = el('input', { type: 'checkbox', style: { accentColor: 'var(--accent)' } });
    const bSel = el('select', { class: 'rounded-lg border px-1.5 py-0.5 text-[11px]', style: selSt },
      el('option', { value: '', selected: true, disabled: true }, 'Vendor for all selected\u2026'),
      ...opts.map(c => el('option', { value: c }, c)), el('option', { value: SPQ_TOOLS }, SPQ_TOOLS_LABEL), el('option', { value: SPQ_SKIP }, 'Not marketing'), el('option', { value: SPQ_NEW }, '+ New vendor\u2026'));
    const apply = el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: () => {
      let v = bSel.value; if (!v) { toast('Pick a vendor first', 'warn'); return; }
      if (v === SPQ_NEW) { v = spqAskNewVendor(); if (!v) return; }
      const picked = rows.filter(r => selKeys.has(_keyOf(r)));
      picked.forEach(r => keep.add(_keyOf(r)));
      if (typeof spqSetRules === 'function') spqSetRules(picked.map(r => ({ ym: r.tx.ym, L: r.tx })), v, bOnly.checked);
      toast(picked.length + ' charge' + (picked.length === 1 ? '' : 's') + ' \u2192 ' + (v === SPQ_SKIP ? 'Not marketing' : spqLabel(v)), 'success');
      reopen(); } }, 'Apply');
    bulkBar.append(bulkCount, bSel, el('label', { class: 'inline-flex items-center gap-1 text-[10px]', style: _mkpMuted }, bOnly, 'these charges only'), apply,
      el('button', { class: 'text-[11px] underline', style: _mkpMuted, onclick: () => { selKeys.clear(); overlay.querySelectorAll('input[data-bulk]').forEach(c => { c.checked = false; }); paintBulk(); } }, 'Clear'));
  }
  const rowBox = (r) => el('input', { type: 'checkbox', 'data-bulk': '1', style: { accentColor: 'var(--accent)' }, onclick: (e) => { e.stopPropagation(); const k = _keyOf(r); if (e.target.checked) selKeys.add(k); else selKeys.delete(k); paintBulk(); } });
  const allBox = el('input', { type: 'checkbox', title: 'Select every charge shown', style: { accentColor: 'var(--accent)' }, onclick: (e) => { const on = e.target.checked; rows.slice(0, 2000).forEach(r => { const k = _keyOf(r); if (on) selKeys.add(k); else selKeys.delete(k); }); overlay.querySelectorAll('input[data-bulk]').forEach(c => { c.checked = on; }); paintBulk(); } });
  const csv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const L = [['Date', 'Payee', 'Memo', 'QuickBooks account', 'Amount', 'Vendor / channel', 'How', 'Markets'].join(',')];
    for (const r of rows) L.push([r.tx.d, r.tx.payee, r.tx.memo, r.tx.acctLeaf, r.amt.toFixed(2), r.prov, r.tx.how, [...r.mk.keys()].join('; ')].map(esc).join(','));
    const url = URL.createObjectURL(new Blob([L.join('\n')], { type: 'text/csv' })); const a = el('a', { href: url, download: 'ridd-marketing-spend-' + R.from + '-' + R.to + '.csv' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url); };
  const card = el('div', { class: 'card', style: { width: 'min(1200px, 96vw)', maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: 'var(--card)' } },
    el('div', { class: 'flex items-center gap-3 px-4 py-3 border-b flex-wrap', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-sm font-bold' }, 'Marketing spend · ' + R.label + ' · ' + _mkpUsd(total)),
        el('div', { class: 'text-[11px]', style: _mkpMuted }, fmt.int(byTx.size) + ' charges in QuickBooks Advertising & Marketing' + (V.F.market || V.F.ch ? ' (filtered)' : '') + ' · ' + (needs.length ? needs.length + ' need a vendor (' + _mkpUsd(needs.reduce((t, r) => t + r.amt, 0)) + ')' : 'every charge has a vendor') + (admin ? ' · a pick applies to every charge from that payee unless "this charge only" is ticked' : ''))),
      needs.length ? el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => { close(); mkpOpenSpend(!needsOnly); } }, needsOnly ? 'Show all charges' : 'Only ones that need a vendor') : null,
      el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: csv }, '⬇ CSV'),
      el('button', { class: 'text-xl leading-none', style: _mkpMuted, onclick: close, title: 'Close' }, '×')),
    admin ? bulkBar : null,
    el('div', { style: { overflow: 'auto' } }, el('table', { class: 'w-full text-[11px]', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, admin ? el('th', { class: 'px-2 py-1.5', style: { background: 'var(--card-2)', position: 'sticky', top: '0' } }, allBox) : null, th('Date'), th('Payee'), th('Memo'), th('QuickBooks account'), th('Amount', true), th('Vendor / channel'), th('Markets'))),
      el('tbody', {}, ...rows.slice(0, 2000).map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: r.prov === 'Needs a vendor' ? 'rgba(220,38,38,.05)' : '' } },
        admin ? el('td', { class: 'px-2 py-1.5' }, rowBox(r)) : null,
        td(fmt.dateShort(r.tx.d)), el('td', { class: 'px-2 py-1.5 whitespace-nowrap', style: { fontWeight: '600' } }, r.tx.payee || '—', r.tx.journal ? el('span', { class: 'ml-1 rounded px-1 text-[9px] font-bold', title: 'QuickBooks journal entry (an accrual, reversal or adjustment). Allocations between the marketing accounts net to $0 and are left out.', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } }, 'JOURNAL') : null), td(r.tx.memo, Object.assign({ maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis' }, _mkpMuted)), td(r.tx.acctLeaf, _mkpMuted),
        td(Math.abs(r.amt - r.tx.amt) > 0.01 ? _mkpUsd(r.amt) + ' of ' + _mkpUsd(r.tx.amt) : _mkpUsd(r.amt), { fontWeight: '700' }, true),
        el('td', { class: 'px-2 py-1' }, admin ? pick(r) : spqLabel(r.prov), r.tx.how && r.tx.how !== 'your pick' ? el('div', { class: 'text-[9px]', style: { color: 'var(--text-subtle)' } }, r.tx.how === 'payee' ? 'auto · from the payee name' : r.tx.how) : null),
        td(r.mk.size ? [...r.mk.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => k + (r.mk.size > 1 ? ' ' + Math.round(v / r.amt * 100) + '%' : '')).join(' · ') : 'shared', _mkpMuted)))),
      el('tfoot', {}, el('tr', { style: { borderTop: '2px solid var(--text)' } }, admin ? td('\u00a0') : null, td('Total', { fontWeight: '700' }), td('\u00a0'), td('\u00a0'), td('\u00a0'), td(_mkpUsd(rows.reduce((t, r) => t + r.amt, 0)), { fontWeight: '800' }, true), td('\u00a0'), td('\u00a0'))))));
  overlay.append(card); document.body.append(overlay);
}

// ── New leads = the GoHighLevel sources behind them (per Isaac, Oct 16) ────────────────────────────────────
// Every opportunity source label in the range, grouped by what it counts as: a channel, "Unmapped", or "Not a lead"
// (left out of every count). A pick here saves to the same GoHighLevel source map as Settings → Configurations.
// Active FieldRoutes sources (the mirror in public.sources), renewals left out.
function mkpFrSources() {
  const out = new Set();
  for (const x of (state.sources || [])) {
    if (!x || !x.fr_source_id || x.is_active === false || x.fr_visible === false) continue;
    if (typeof sourceIsRenewal === 'function' && sourceIsRenewal(x)) continue;
    const n = String(x.name || '').trim(); if (n) out.add(n);
  }
  return [...out].sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1);
}
function mkpOpenSources() {
  const V = mkpModel(); if (!V) return;
  const { R, cur } = V, G = state._ghl || {}, lab = G.labels || [];
  const admin = typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role);
  const chSet = typeof mkmChannelSet === 'function' ? mkmChannelSet() : new Set();
  const map = ghlSourceMap();
  const by = new Map();
  const row = (k) => by.get(k) || by.set(k, { label: k, opps: 0, people: new Set(), leads: 0, sales: 0, cv: 0 }).get(k);
  // Last time each source produced an opportunity, over the whole file (per Isaac, Oct 16) — spots dead sources.
  const lastBy = new Map();
  for (const o of (G.opps || [])) { if (!o || !o[0]) continue; const k = o[1] != null && o[1] >= 0 ? lab[o[1]] : ''; if (!lastBy.has(k) || o[0] > lastBy.get(k)) lastBy.set(k, o[0]);
    if (o[0] < R.from || o[0] > R.to) continue; const r = row(k); r.opps++; r.people.add(o[2] || o[3] || ''); }
  for (const x of cur.leads) { const r = row(x.lead.label || ''); r.leads++; if (x.sold) { r.sales++; r.cv += x.cv; } }
  const statusOf = (label) => { if (!label) return 'Unmapped'; const p = ghlProviderOf(label); if (p === GHL_NOT_LEAD) return 'Not a lead'; return p && chSet.has(p) ? p : 'Unmapped'; };
  const howOf = (label) => { if (!label) return 'no source on the opportunity'; const v = map[label]; if (v === GHL_NOT_LEAD) return 'your pick'; if (v === GHL_SELF) return 'its own channel'; if (v) return 'your pick'; return ghlAutoProvider(label) ? 'auto rule' : 'no rule — the label itself'; };
  const groups = new Map();
  for (const r of by.values()) { const g = statusOf(r.label); (groups.get(g) || groups.set(g, []).get(g)).push(r); }
  const order = [...groups.keys()].sort((a, b) => (a === 'Not a lead') - (b === 'Not a lead') || (a === 'Unmapped' ? -1 : b === 'Unmapped' ? 1 : 0) || groups.get(b).reduce((t, r) => t + r.opps, 0) - groups.get(a).reduce((t, r) => t + r.opps, 0));
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const set = (label, v) => { if (v === SPQ_NEW) { v = spqAskNewVendor(); if (!v) { close(); setTimeout(() => mkpOpenSources(), 0); return; } } setGhlSourceMap(label, v === '' ? null : v); state._mkpMemo = null; close(); mountApp(); setTimeout(() => mkpOpenSources(), 0); };
  const selSt = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  // The pick is a FieldRoutes source (per Isaac, Oct 16): the active, non-renewal sources mirrored from FieldRoutes, so
  // GHL leads and FieldRoutes sales speak the same source names. A value already saved that isn't one stays listed.
  const frSrc = mkpFrSources();
  const pick = (r) => { const v = map[r.label];
    const opts = v && v !== GHL_NOT_LEAD && v !== GHL_SELF && !frSrc.includes(v) ? [v, ...frSrc] : frSrc;
    const auto = ghlAutoProvider(r.label), autoFr = auto && auto !== GHL_NOT_LEAD ? frSrc.find(x => x.toLowerCase() === auto.toLowerCase()) : null;
    return el('select', { class: 'rounded-lg border px-1.5 py-0.5 text-[11px]', style: Object.assign({}, selSt, statusOf(r.label) === 'Unmapped' ? { borderColor: '#DC2626' } : {}), onchange: (e) => set(r.label, e.target.value) },
      el('option', { value: '', selected: !v }, 'Auto' + (auto ? ' (' + (auto === GHL_NOT_LEAD ? 'not a lead' : auto + (autoFr ? '' : ' — not a FieldRoutes source')) + ')' : '')),
      el('option', { value: GHL_NOT_LEAD, selected: v === GHL_NOT_LEAD }, 'Not a lead — don’t count'),
      v === GHL_SELF ? el('option', { value: GHL_SELF, selected: true }, r.label + ' (its own)') : null,
      ...opts.map(c => el('option', { value: c, selected: v === c }, c + (frSrc.includes(c) ? '' : ' (not in FieldRoutes)')))); };
  const th = (t, rt) => el('th', { class: 'px-2 py-1.5 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (rt ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: '0' } }, t);
  const td = (v, st, rt) => el('td', { class: 'px-2 py-1.5 whitespace-nowrap' + (rt ? ' text-right tabular-nums' : ''), style: st || {} }, v == null || v === '' ? '—' : v);
  // Bulk select (per Isaac, Oct 17): tick sources, pick one FieldRoutes source (or Not a lead), one save.
  const selLabels = new Set();
  const bulkCount = el('span', { class: 'text-[11px] font-semibold' });
  const bulkBar = el('div', { class: 'flex items-center gap-2 flex-wrap px-4 py-2 border-b', style: { borderColor: 'var(--border)', background: 'rgba(223,100,58,.07)', display: 'none' } });
  const paintBulk = () => { bulkBar.style.display = selLabels.size ? 'flex' : 'none'; bulkCount.textContent = selLabels.size + ' source' + (selLabels.size === 1 ? '' : 's') + ' selected'; };
  if (admin) {
    const bSel = el('select', { class: 'rounded-lg border px-1.5 py-0.5 text-[11px]', style: selSt },
      el('option', { value: '', selected: true, disabled: true }, 'Map all selected to\u2026'),
      el('option', { value: '__auto' }, 'Auto (clear the pick)'), el('option', { value: GHL_NOT_LEAD }, 'Not a lead \u2014 don\u2019t count'),
      ...frSrc.map(c => el('option', { value: c }, c)));
    bulkBar.append(bulkCount, bSel,
      el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: () => {
        const v = bSel.value; if (!v) { toast('Pick a source first', 'warn'); return; }
        const m = Object.assign({}, ghlSourceMap());
        for (const l of selLabels) { if (v === '__auto') delete m[l]; else m[l] = v; }
        if (typeof _setAdminRule === 'function') _setAdminRule('ghlSourceMap', m);
        state._mkpMemo = null; toast(selLabels.size + ' source' + (selLabels.size === 1 ? '' : 's') + ' mapped', 'success');
        close(); mountApp(); setTimeout(() => mkpOpenSources(), 0); } }, 'Apply'),
      el('button', { class: 'text-[11px] underline', style: _mkpMuted, onclick: () => { selLabels.clear(); overlay.querySelectorAll('input[data-bulk]').forEach(c => { c.checked = false; }); paintBulk(); } }, 'Clear'));
  }
  const srcBox = (r) => r.label ? el('input', { type: 'checkbox', 'data-bulk': '1', style: { accentColor: 'var(--accent)' }, onclick: (e) => { if (e.target.checked) selLabels.add(r.label); else selLabels.delete(r.label); paintBulk(); } }) : null;
  const groupBox = (rs) => el('input', { type: 'checkbox', title: 'Select every source in this group', style: { accentColor: 'var(--accent)' }, onclick: (e) => { const on = e.target.checked; rs.forEach(r => { if (!r.label) return; if (on) selLabels.add(r.label); else selLabels.delete(r.label); const c = overlay.querySelector('input[data-src="' + CSS.escape(r.label) + '"]'); if (c) c.checked = on; }); paintBulk(); } });
  const body = [];
  for (const g of order) {
    const rs = groups.get(g).sort((a, b) => b.opps - a.opps), off = g === 'Not a lead';
    const t = rs.reduce((a, r) => ({ opps: a.opps + r.opps, leads: a.leads + r.leads, sales: a.sales + r.sales }), { opps: 0, leads: 0, sales: 0 });
    body.push(el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: g === 'Unmapped' ? 'rgba(220,38,38,.06)' : off ? 'var(--card-2)' : 'rgba(223,100,58,.06)' } },
      admin ? el('td', { class: 'px-2 py-1.5' }, groupBox(rs)) : null,
      td(g + (off ? ' · not counted' : ''), { fontWeight: '800', color: g === 'Unmapped' ? '#DC2626' : off ? 'var(--text-muted)' : 'var(--text)' }), td(rs.length + ' source' + (rs.length === 1 ? '' : 's'), _mkpMuted), td(''), td(fmt.int(t.opps), { fontWeight: '700' }, true), td(off ? '—' : fmt.int(t.leads), { fontWeight: '700' }, true), td(off ? '—' : fmt.int(t.sales), { fontWeight: '700' }, true), td(''), td('')));
    for (const r of rs) body.push(el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', opacity: off ? '.7' : '1' } },
      admin ? el('td', { class: 'px-2 py-1.5' }, (() => { const b = srcBox(r); if (b) b.setAttribute('data-src', r.label); return b; })()) : null,
      td(r.label || '(no source)', { paddingLeft: '22px', fontWeight: '600' }), td(fmt.int(r.people.size) + ' people', _mkpMuted), (() => { const ld = lastBy.get(r.label); const age = ld ? Math.round((Date.now() - _mkpMs(ld)) / 86400000) : null; return td(ld ? fmt.dateShortYear(ld) + (age > 0 ? ' · ' + age + 'd ago' : ' · today') : '', { color: age != null && age > 30 ? MKP_C.amber : 'var(--text-muted)', fontSize: '10px' }); })(), td(fmt.int(r.opps), null, true), td(off ? '—' : fmt.int(r.leads), null, true), td(off ? '—' : fmt.int(r.sales), null, true),
      td(howOf(r.label), Object.assign({ fontSize: '10px' }, _mkpMuted)), el('td', { class: 'px-2 py-1' }, admin && r.label ? pick(r) : '')));
  }
  const totOpps = [...by.values()].reduce((a, r) => a + r.opps, 0), notN = (groups.get('Not a lead') || []).reduce((a, r) => a + r.opps, 0);
  const card = el('div', { class: 'card', style: { width: 'min(1100px, 96vw)', maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: 'var(--card)' } },
    el('div', { class: 'flex items-center gap-3 px-4 py-3 border-b flex-wrap', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-sm font-bold' }, 'New leads by GoHighLevel source · ' + R.label),
        el('div', { class: 'text-[11px]', style: _mkpMuted }, fmt.int(totOpps) + ' opportunities in the range · ' + fmt.int(notN) + ' left out as "Not a lead" · ' + fmt.int(cur.n) + ' counted as new leads (one per person per 30 days' + (V.F.market || V.F.ch || V.F.type ? ', page filters applied' : '') + ').' + (admin ? ' A pick applies to that source everywhere in the app.' : ''))),
      el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => { close(); mkpOpenRecords('New leads · ' + R.label, cur.leads); } }, 'See the lead records'),
      el('button', { class: 'text-xl leading-none', style: _mkpMuted, onclick: close, title: 'Close' }, '×')),
    admin ? bulkBar : null,
    el('div', { style: { overflow: 'auto' } }, el('table', { class: 'w-full text-[11px]', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, admin ? th('') : null, th('Source / GHL source'), th(''), th('Last lead'), th('Opportunities', true), th('Counted leads', true), th('Sales', true), th('Mapped by'), th('FieldRoutes source'))),
      el('tbody', {}, ...body))));
  overlay.append(card); document.body.append(overlay);
}

// ── UI helpers ───────────────────────────────────────────────────────────────
const _mkpMuted = { color: 'var(--text-muted)' };
function _mkpInfo(title, desc) { const b = el('span', { class: 'inline-flex items-center justify-center rounded-full text-[9px] font-bold ml-1', style: { width: '14px', height: '14px', background: 'var(--card-2)', color: 'var(--text-muted)' } }, 'i'); if (typeof attachExplainer === 'function') attachExplainer(b, { title, desc }); else b.title = desc; return b; }
function _mkpDelta(cur, prev, betterUp) {
  if (cur == null || prev == null || !isFinite(cur) || !isFinite(prev) || prev === 0) return el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, prev === 0 && cur ? 'new vs prior' : prev == null && cur != null ? 'no prior data' : '— vs prior');
  const ch = (cur - prev) / Math.abs(prev), good = betterUp ? ch >= 0 : ch <= 0;
  return el('span', { class: 'text-[10px] font-semibold tabular-nums', style: { color: Math.abs(ch) < 0.005 ? 'var(--text-muted)' : good ? MKP_C.sage : MKP_C.red } }, (ch >= 0 ? '▲ ' : '▼ ') + Math.abs(Math.round(ch * 100)) + '% vs prior');
}
function _mkpSpark(vals, color) {
  const W = 120, H = 28, v = vals.map(x => x == null || !isFinite(x) ? null : x), ok = v.filter(x => x != null);
  if (ok.length < 2) return null;
  const mx = Math.max(...ok), mn = Math.min(0, ...ok), sx = (i) => (i / (v.length - 1)) * (W - 2) + 1, sy = (x) => H - 2 - ((x - mn) / ((mx - mn) || 1)) * (H - 4);
  let d = ''; v.forEach((x, i) => { if (x == null) return; d += (d ? ' L' : 'M') + sx(i).toFixed(1) + ' ' + sy(x).toFixed(1); });
  const last = v.length - 1 - [...v].reverse().findIndex(x => x != null);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', '100%'); svg.setAttribute('height', String(H)); svg.setAttribute('preserveAspectRatio', 'none');
  svg.innerHTML = '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.6" vector-effect="non-scaling-stroke"/>' + '<circle cx="' + sx(last) + '" cy="' + sy(v[last]) + '" r="2.2" fill="' + color + '"/>';
  return el('div', { style: { marginTop: '6px', opacity: '.9' } }, svg);
}
const _mkpUsd = (v) => v == null || !isFinite(v) ? '—' : fmt.usd0(v);
const _mkpPct = (v) => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(1) + '%';
// Records drawer: the leads / sales behind a number.
// Office Staff subscriptions sold since `sinceIso` (initial pending or serviced, renewals out) with no GoHighLevel
// opportunity on the account's phone or email inside the window before the sale. Filter-free, so Needs attention
// can show it off the raw GHL file without the Pulse page's range / channel state.
function mktgNoGhlLeadSales(subs, opps, sinceIso, winDays) {
  const W = (winDays || 90) * 86400000, DAY = 86400000;
  const byP = new Map(), byE = new Map();
  for (const o of opps) { if (!o || !o[0]) continue; const ms = _mkpMs(o[0]); if (ms == null) continue;
    if (o[2]) { if (!byP.has(o[2])) byP.set(o[2], []); byP.get(o[2]).push(ms); }
    if (o[3]) { if (!byE.has(o[3])) byE.set(o[3], []); byE.get(o[3]).push(ms); } }
  const booked = (r) => { const ist = String(r.initial_status || '').trim().toLowerCase(); return !!r.initial_serviced_date || ist === 'completed' || ist === 'pending'; };
  const hit = (L, sd) => !!L && L.some(ms => ms <= sd + DAY && sd - ms <= W);
  const out = [];
  for (const r of subs) {
    if (String(r.sold_by_type || '').trim() !== 'Office Staff' || !booked(r)) continue;
    const d = String(r.sold_date || '').slice(0, 10); if (!d || d < sinceIso) continue;
    if (typeof reportingSourceClass === 'function' && reportingSourceClass(reportingSourceOf(r)) === 'renewal') continue;
    const sd = _mkpMs(d); if (sd == null) continue;
    const ph = typeof _attrDigits === 'function' ? _attrDigits(r.phone) : '', em = typeof _attrEmail === 'function' ? _attrEmail(r.email) : '';
    if (hit(byP.get(ph), sd) || hit(byE.get(em), sd)) continue;
    out.push(r);
  }
  return out;
}
// The sales with no GHL lead behind them: who sold it, where it says it came from, so the funnel leak can be found.
function mkpOpenNoLead(title, rows) {
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const th = (t) => el('th', { class: 'px-2 py-1.5 text-left text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: '0' } }, t);
  const td = (v, st) => el('td', { class: 'px-2 py-1.5 whitespace-nowrap tabular-nums', style: st || {} }, v == null || v === '' ? '\u2014' : v);
  const name = (r) => [String(r.first_name || '').trim(), String(r.last_name || '').trim()].filter(Boolean).join(' ');
  const src = (r) => typeof reportingSourceOf === 'function' ? reportingSourceOf(r) : (r.subscription_source || '');
  const sorted = rows.slice().sort((a, b) => String(b.sold_date || '').localeCompare(String(a.sold_date || '')));
  const cols = [['Sold', r => String(r.sold_date || '').slice(0, 10)], ['Customer ID', r => r.customer_id], ['Customer', name], ['Rep', r => r.sold_by], ['Office', r => r.office_name], ['FieldRoutes source', src], ['Service', r => r.service || r.service_type || ''], ['Contract', r => Number(r.subscription_contract_value) || 0], ['Initial', r => r.initial_serviced_date ? 'Serviced' : 'Pending'], ['Phone', r => r.phone], ['Email', r => r.email]];
  const csv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const L = [cols.map(c => c[0]).join(',')]; for (const r of sorted) L.push(cols.map(c => esc(c[1](r))).join(','));
    const url = URL.createObjectURL(new Blob([L.join('\n')], { type: 'text/csv' })); const a = el('a', { href: url, download: 'ridd-no-ghl-lead-' + title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.csv' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url); };
  const card = el('div', { class: 'card', style: { width: 'min(1100px, 96vw)', maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: 'var(--card)' } },
    el('div', { class: 'flex items-center gap-3 px-4 py-3 border-b', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-sm font-bold' }, title), el('div', { class: 'text-[11px]', style: _mkpMuted }, fmt.int(rows.length) + ' sale' + (rows.length === 1 ? '' : 's') + ' with no GoHighLevel opportunity matched on phone or email \u00b7 ' + fmt.usd0(rows.reduce((t, r) => t + (Number(r.subscription_contract_value) || 0), 0)) + ' contracted')),
      el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: csv }, '\u2b07 CSV'),
      el('button', { class: 'text-xl leading-none', style: _mkpMuted, onclick: close, title: 'Close' }, '\u00d7')),
    el('div', { style: { overflow: 'auto' } }, el('table', { class: 'w-full text-[11px]', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, ...cols.map(c => th(c[0])))),
      el('tbody', {}, ...sorted.slice(0, 1500).map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
        ...cols.map(c => { const v = c[1](r); return td(c[0] === 'Contract' ? fmt.usd0(v) : v, c[0] === 'FieldRoutes source' || c[0] === 'Rep' ? { fontWeight: '600' } : {}); })))))));
  overlay.append(card); document.body.append(overlay);
}
function mkpOpenRecords(title, rows, kind) {
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const th = (t) => el('th', { class: 'px-2 py-1.5 text-left text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: '0' } }, t);
  const td = (v, st) => el('td', { class: 'px-2 py-1.5 whitespace-nowrap tabular-nums', style: st || {} }, v == null || v === '' ? '—' : v);
  const name = (s) => s ? [String(s.first_name || '').trim(), String(s.last_name || '').trim()].filter(Boolean).join(' ') : '';
  const csv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const L = [['Lead date', 'Channel', 'GHL source', 'Campaign', 'Market', 'Opportunity', 'Customer', 'Sold', 'Contract value', 'Service', 'Match'].join(',')];
    for (const x of rows) { const s = x.sale; L.push([x.lead.d, x.lead.prov, x.lead.label, x.lead.campaign, x.lead.market, x.lead.status, x.sold ? name(s) : '', x.sold ? String(s.sold_date).slice(0, 10) : '', x.sold ? x.cv.toFixed(2) : '', x.sold ? (x.svc ? 'Serviced' : 'Booked') : '', x.sold ? x.match : ''].map(esc).join(',')); }
    const url = URL.createObjectURL(new Blob([L.join('\n')], { type: 'text/csv' })); const a = el('a', { href: url, download: 'ridd-marketing-' + title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.csv' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url); };
  const card = el('div', { class: 'card', style: { width: 'min(1100px, 96vw)', maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: 'var(--card)' } },
    el('div', { class: 'flex items-center gap-3 px-4 py-3 border-b', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-sm font-bold' }, title), el('div', { class: 'text-[11px]', style: _mkpMuted }, fmt.int(rows.length) + ' record' + (rows.length === 1 ? '' : 's') + (rows.length > 1500 ? ' · first 1,500 shown, CSV has all' : '') + ' · matched on normalized phone, else email; no fuzzy matches')),
      el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: csv }, '⬇ CSV'),
      el('button', { class: 'text-xl leading-none', style: _mkpMuted, onclick: close, title: 'Close' }, '×')),
    el('div', { style: { overflow: 'auto' } }, el('table', { class: 'w-full text-[11px]', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Lead date'), th('Channel'), th('Campaign'), th('Market'), th('GHL status'), th('Customer'), th('Sold'), th('Contract'), th('Service'), th('Match'))),
      el('tbody', {}, ...rows.slice(0, 1500).map(x => { const s = x.sale; return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
        td(x.lead.d), td(x.lead.prov, { fontWeight: '600' }), td(x.lead.campaign || '', _mkpMuted), td(x.lead.market || '', _mkpMuted), td(x.lead.status || 'open'),
        td(x.sold ? name(s) : ''), td(x.sold ? String(s.sold_date).slice(0, 10) : (x.converted ? 'sold, not booked' : 'not yet'), x.sold ? {} : _mkpMuted), td(x.sold ? fmt.usd0(x.cv) : ''),
        td(x.sold ? (x.cxl ? 'Cancelled' : x.svc ? 'Serviced' : 'Booked') : ''), td(x.sold ? x.match : '')); })))));
  overlay.append(card); document.body.append(overlay);
}

// ── The page ─────────────────────────────────────────────────────────────────
// Data diagnostics on their own, for the Auditing tab (per Isaac, Nov 9 — Metrics is lean now). Collapsed by
// default; the Pulse model only runs once the section is opened.
function mkpDiagnosticsCard() {
  const open = state._mkpDiagOpen === true;
  const body = () => {
    let V = null; try { V = mkpModel(); } catch (e) { return el('div', { class: 'text-xs', style: _mkpMuted }, 'Diagnostics hit an error: ' + (e.message || e)); }
    if (!V) return el('div', { class: 'text-xs', style: _mkpMuted }, 'Loading GoHighLevel…');
    const { R, F, SP, cur } = V;
    const kv = (k, v, note) => el('div', { class: 'flex items-baseline justify-between gap-3 py-1 border-t text-xs', style: { borderColor: 'var(--border)' } }, el('span', { style: _mkpMuted }, k, note ? el('span', { class: 'text-[10px] ml-1', style: { color: 'var(--text-subtle)' } }, note) : null), el('span', { class: 'tabular-nums font-semibold' }, v));
    const lockedSp = V.spendIn(R.from, R.to).reduce((a, s) => a + s.amt, 0);
    return el('div', {},
      el('div', { class: 'text-[11px] pb-1', style: _mkpMuted }, R.label + ' · the checks behind the marketing numbers'),
      kv('Leads matched to a FieldRoutes customer', (() => { const m = cur.leads.filter(x => x.customer).length; return fmt.int(m) + ' of ' + fmt.int(cur.n) + ' (' + _mkpPct(cur.n ? m / cur.n : null) + ')'; })(), 'phone or email exists in FieldRoutes'),
      kv('Matched but not an Office Staff sale', fmt.int(cur.leads.filter(x => x.customer && !x.sold).length), 'existing customers, unsold, or sold by another rep type'),
      kv('Spend in range', V.hasSpend ? _mkpUsd(lockedSp) : 'Data unavailable', F.campaign ? 'platform, this campaign' : 'QuickBooks Advertising & Marketing'),
      kv('QuickBooks marketing lines', SP.vendor === 'qbo' ? 'Loaded' + (V.spendGaps.length ? ' · missing ' + V.spendGaps.join(', ') : '') : 'Unavailable'), kv('Charges that need a vendor', _mkpUsd(V.unlinkedCur)),
      kv('Platform campaign detail', SP.platform === 'daily' ? 'Daily (Windsor)' : SP.platform === 'monthly' ? 'Monthly, spread by day' : 'Unavailable'),
      ...['Google Ads', 'Google Local Services', 'Facebook'].map(pv => { const q = SP.lines.filter(x => x.d >= R.from && x.d <= R.to && x.prov === pv).reduce((t, x) => t + x.amt, 0), pl = SP.plat.filter(x => x.d >= R.from && x.d <= R.to && x.prov === pv).reduce((t, x) => t + x.amt, 0);
        return q || pl ? kv(pv + ': QuickBooks vs platform', _mkpUsd(q) + ' vs ' + (SP.platform === 'none' ? 'n/a' : _mkpUsd(pl)), 'billing dates differ from spend dates; a gap over a month means a charge is missing or misassigned') : null; }),
      kv('Unmapped GHL sources', fmt.int(cur.leads.filter(x => x.lead.prov === 'Unmapped').length)), kv('Repeat opportunities folded in', fmt.int(V.AL.raw - V.AL.leads.length), 'same person within 30 days'),
      kv('Spend with no market', _mkpUsd(V.spendIn(R.from, R.to, 'ad').filter(s => !s.market).reduce((a, s) => a + s.amt, 0))));
  };
  return el('details', { class: 'card overflow-hidden', open, ontoggle: (e) => { const o = e.target.open; if (o !== state._mkpDiagOpen) { state._mkpDiagOpen = o; if (o) mountApp(); } } },
    el('summary', { class: 'px-4 py-3 text-sm font-bold cursor-pointer' }, 'Marketing data diagnostics'),
    open ? el('div', { class: 'px-4 pb-4' }, body()) : null);
}
function mktgPulseView() { return perfT('pulse:view', () => _mktgPulseView()); }
function _mktgPulseView() {
  if (typeof ghlLoadLeads === 'function') ghlLoadLeads();
  if (typeof reportingLoadQboSpend === 'function') reportingLoadQboSpend();
  const F = mkpFilters();
  const G = state._ghl;
  if (!G || !G.opps) return el('div', { class: 'card p-6 text-sm', style: _mkpMuted }, G === null || G === undefined ? 'Loading GoHighLevel…' : 'No GoHighLevel opportunities yet — the GoHighLevel sync fills this in.');
  let V; try { V = mkpModel(); } catch (e) { console.warn('[pulse] model failed', e); return el('div', { class: 'card p-6 text-sm' }, 'Marketing Pulse hit an error: ' + (e.message || e)); }
  if (!V) return el('div', { class: 'card p-6 text-sm', style: _mkpMuted }, 'Loading…');
  const { R, cur, prev, SP } = V;
  const setF = (patch) => { Object.assign(state._mkp, patch); state._mkpMemo = null; mountApp(); };
  const selSt = (on) => ({ borderColor: on ? 'var(--accent)' : 'var(--border-2)', background: on ? 'var(--accent)' : 'var(--card)', color: on ? 'var(--accent-text)' : 'var(--text)' });
  const sel = (val, opts, on, title, onchange, minW) => el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: Object.assign(selSt(on), minW ? { minWidth: minW } : {}), title, onchange: (e) => onchange(e.target.value) },
    ...opts.map(o => Array.isArray(o[1]) ? el('optgroup', { label: o[0] }, ...o[1].map(([v, l]) => el('option', { value: v, selected: v === val }, l))) : el('option', { value: o[0], selected: o[0] === val, disabled: !!o[2] }, o[1])));
  // Filter options from the data in the window.
  const inWin = V.conv.filter(x => x.lead.d >= R.pFrom && x.lead.d <= R.to);
  // Every office (per Isaac, Nov 2), plus any market the leads / spend carry that isn't an office row.
  const markets = [...new Set((state.offices || []).filter(o => o && o.name && o.active !== false).map(o => mkpMarketOf(o.name)).concat(inWin.map(x => x.lead.market), SP.lines.map(s => s.market)).filter(Boolean))].sort();
  const provs = [...new Set(inWin.map(x => x.lead.prov).concat(SP.lines.map(s => s.prov)))].filter(Boolean).sort();
  const groups = [...new Set(provs.map(mkpGroupOf))];
  const bar = el('div', { class: 'card p-3 flex items-center gap-2 flex-wrap' },
    sel(F.range, mkpRangeOptions(), false, 'Date range', (v) => setF(v === 'custom' ? { range: v, from: R.from, to: R.to } : { range: v }), '120px'),
    F.range === 'custom' ? el('input', { type: 'date', value: R.from, class: 'rounded-lg border px-2 py-0.5 text-[11px]', style: selSt(false), onchange: (e) => setF({ from: e.target.value }) }) : null,
    F.range === 'custom' ? el('input', { type: 'date', value: R.to, class: 'rounded-lg border px-2 py-0.5 text-[11px]', style: selSt(false), onchange: (e) => setF({ to: e.target.value }) }) : null,
    el('span', { class: 'text-[11px] tabular-nums', style: _mkpMuted }, fmt.dateShort(R.from) + (R.n > 1 ? ' – ' + fmt.dateShort(R.to) : '') + ' · vs ' + fmt.dateShort(R.pFrom) + (R.n > 1 ? ' – ' + fmt.dateShort(R.pTo) : '')),
    el('span', { style: { flex: '1' } }),
    sel(F.market || '', [['', 'RIDD'], ...markets.map(m => [m, m])], !!F.market, 'Office', (v) => setF({ market: v })),
    sel(F.ch || '', [['', 'All channels'], ['Channel groups', groups.map(g => ['g:' + g, g])], ['Channels', provs.map(p => ['p:' + p, p])]], !!F.ch, 'Channel', (v) => setF({ ch: v })),
    sel(String(F.win), [['30', '30-day window'], ['60', '60-day window'], ['90', '90-day window']], false, 'Conversion window: a sale counts for a lead when it is sold within this many days of it', (v) => setF({ win: Number(v) })),
    el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...[['cohort', 'Cohort'], ['activity', 'Activity']].map(([v, l]) => el('button', { class: 'px-2 py-1 text-[11px] font-semibold', title: v === 'cohort' ? 'Cohort: the leads that came in during the range, followed to their sales' : 'Activity: lead-sourced sales sold during the range, whenever the lead came in', style: F.mode === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => setF({ mode: v }) }, l))));
  // Freshness strip.
  const fresh = [];
  const ago = (iso) => { if (!iso) return null; const h = (Date.now() - Date.parse(iso)) / 3600000; return h < 1 ? Math.max(1, Math.round(h * 60)) + 'm ago' : h < 48 ? Math.round(h) + 'h ago' : Math.round(h / 24) + 'd ago'; };
  const fItem = (label, iso, warn, msg) => el('span', { class: 'inline-flex items-center gap-1', title: msg || '' }, el('span', { style: { width: '6px', height: '6px', borderRadius: '50%', background: warn ? MKP_C.red : MKP_C.sage, display: 'inline-block' } }), label + ' ' + (iso ? ago(iso) : warn ? 'not loaded' : 'loaded'));
  fresh.push(fItem('GoHighLevel', G.at, !G.at || Date.now() - Date.parse(G.at) > 3 * 3600000));
  const dl = V.daily; fresh.push(fItem('Google + Meta campaigns', dl && dl.pulledAt ? dl.pulledAt : ((state._adSpend || {})[new Date().getFullYear()] || {}).pulledAt, SP.platform === 'none' || !!(dl && dl.error), dl && dl.error ? dl.error : SP.platform === 'monthly' ? 'monthly, spread by day' : ''));
  const qbLoading = !state.reportingIsSpendPayee && (state._isSpendLoading || state.reportingIsSpend == null);
  if (qbLoading) fresh.push(el('span', { class: 'inline-flex items-center gap-1' }, el('span', { class: 'spinner', style: { width: '8px', height: '8px' } }), 'QuickBooks lines loading\u2026'));
  else fresh.push(fItem('QuickBooks lines', state.reportingIsSpendPayee && state.reportingIsSpendPayee.pulledAt, SP.vendor === 'none', SP.vendor === 'none' ? 'no Advertising & Marketing lines loaded' : V.spendGaps.length ? 'no lines yet for ' + V.spendGaps.join(', ') : 'the spend of record'));
  fresh.push(fItem('FieldRoutes', state._snapshotAt || state.reportingSnapshotAt || null, !(state.reportingSubscriptions || []).length));
  const freshStrip = el('div', { class: 'flex items-center gap-4 flex-wrap text-[10px]', style: _mkpMuted }, el('span', { class: 'uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Data'), ...fresh,
    ...SP.notes.map(n => el('span', { style: { color: MKP_C.amber } }, '⚠ ' + n)));

  // ── 1 · KPI cards ──
  const adOnly = V.hasSpend ? cur.ad : null, pAd = V.hasSpend && V.prevSpendOk ? prev.ad : null;
  const txCur = (() => { const seen = new Set(); for (const s of V.spendIn(R.from, R.to)) if (s.tx) seen.add(s.tx); return seen.size; })();
  const spendCaveat = F.campaign ? 'platform spend for this campaign (QuickBooks charges don’t name campaigns)'
    : qbLoading ? 'pulling QuickBooks\u2026' : SP.vendor === 'none' ? 'QuickBooks marketing lines not loaded'
    : (V.spendGaps.length ? '⚠ no QuickBooks lines yet for ' + V.spendGaps.join(', ') + ' · ' : '') + fmt.int(txCur) + ' QuickBooks charges' + (V.unlinkedCur ? ' · ' + fmt.usd0(V.unlinkedCur) + ' need a vendor' : '') + ' — click to review';
  const days = []; for (let d = R.from; d <= R.to; d = _mkpAdd(d, 1)) days.push(d);
  const sparkBy = (fn) => R.n >= 4 && R.n <= 120 ? days.map(fn) : null;
  const leadsByDay = new Map(); cur.leads.forEach(x => leadsByDay.set(x.lead.d, (leadsByDay.get(x.lead.d) || 0) + 1));
  const salesByDay = new Map(); cur.sales.forEach(x => { const k = F.mode === 'cohort' ? x.lead.d : String(x.sale.sold_date).slice(0, 10); salesByDay.set(k, (salesByDay.get(k) || 0) + 1); });
  const revByDay = new Map();
  if (cur.all) cur.all.rows.forEach(r => { const k = String(r.sold_date || '').slice(0, 10); revByDay.set(k, (revByDay.get(k) || 0) + (Number(r.subscription_contract_value) || 0)); });
  else cur.sales.forEach(x => { const k = F.mode === 'cohort' ? x.lead.d : String(x.sale.sold_date).slice(0, 10); revByDay.set(k, (revByDay.get(k) || 0) + x.cv); });
  const spendByDay = new Map(); V.spendIn(R.from, R.to, 'ad').forEach(s => spendByDay.set(s.d, (spendByDay.get(s.d) || 0) + s.amt));
  const fullyLoaded = V.hasSpend && V.labor != null ? cur.ad + cur.tools + V.labor : null;
  const kpi = (label, value, delta, spark, info, onClick, sub, alert) => el('button', { type: 'button', class: 'card p-4 text-left transition hover:brightness-95', style: { cursor: onClick ? 'pointer' : 'default', minWidth: '0' }, onclick: onClick || null },
    el('div', { class: 'flex items-center text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, label, info),
    el('div', { class: 'text-2xl font-black tabular-nums mt-1', style: { color: alert && value === 'Data unavailable' ? MKP_C.red : value === 'Data unavailable' || value === 'Loading\u2026' ? 'var(--text-muted)' : 'var(--text)', fontSize: value === 'Data unavailable' || value === 'Loading\u2026' ? '15px' : undefined } }, value),
    el('div', { class: 'mt-0.5' }, delta), sub ? el('div', { class: 'text-[10px] mt-0.5', style: _mkpMuted }, sub) : null, spark);
  const salesLbl = F.mode === 'cohort' ? 'Sales from these leads' : 'Sales with a GHL lead';
  const noLeadN = cur.all && cur.all.noLead ? cur.all.noLead.length : 0;
  const cards = el('div', { style: { display: 'grid', gap: '12px', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' } },
    kpi('Marketing spend', V.hasSpend ? _mkpUsd(adOnly) : qbLoading ? 'Loading\u2026' : 'Data unavailable', V.hasSpend ? _mkpDelta(adOnly, pAd, false) : null, sparkBy(d => spendByDay.get(d) || 0) && _mkpSpark(sparkBy(d => spendByDay.get(d) || 0), MKP_C.ink),
      _mkpInfo('Marketing spend', 'A mirror of the Advertising & Marketing expense account in QuickBooks: every charge dated in the range (lines marked "Not marketing" are left out). Each charge is assigned to a vendor / channel — Google card charges place themselves by the Ads account’s last four; anything else is picked once and remembered (or for one charge only). Charges land on their QuickBooks date, so a monthly bill shows on the day it posted. Click the card to see and assign the charges. The ad platforms are not added in; they supply campaign detail and a check against QuickBooks.'), SP.vendor === 'qbo' && !F.campaign ? () => mkpOpenSpend() : null, spendCaveat, true),
    cur.all
      ? kpi('New revenue', _mkpUsd(cur.all.cv), _mkpDelta(cur.all.cv, prev.all ? prev.all.cv : null, true), _mkpSpark(sparkBy(d => revByDay.get(d) || 0) || [], MKP_C.accent),
          _mkpInfo('New revenue', 'FieldRoutes contract value of every Office Staff subscription sold in the range with the initial pending or serviced (renewals and add-ons left out), whether or not a lead came first \u2014 the same new revenue as the TV board, minus add-ons. "From leads" is the share matched to a lead within the ' + F.win + '-day window; pick a channel to see lead-sourced revenue only.'), null,
          fmt.int(cur.all.s) + ' sale' + (cur.all.s === 1 ? '' : 's') + ' \u00b7 pending or serviced \u00b7 ' + _mkpUsd(cur.cv) + ' from leads')
      : kpi('New revenue', _mkpUsd(cur.cv), _mkpDelta(cur.cv, prev.cv, true), _mkpSpark(sparkBy(d => revByDay.get(d) || 0) || [], MKP_C.accent),
          _mkpInfo('New revenue', 'FieldRoutes contract value of the sales on the Sales card: Office Staff sales (renewals left out) matched to a lead within the ' + F.win + '-day window. ' + (F.mode === 'cohort' ? 'Cohort mode: from the leads that came in during the range, whenever they sold.' : 'Activity mode: lead-sourced sales sold during the range.')), null,
          fmt.int(cur.s) + ' sale' + (cur.s === 1 ? '' : 's') + ' \u00b7 lead-sourced \u00b7 contract value in FieldRoutes'),
    kpi('New leads', fmt.int(cur.n), _mkpDelta(cur.n, prev.n, true), _mkpSpark(sparkBy(d => leadsByDay.get(d) || 0) || [], MKP_C.ink),
      _mkpInfo('New leads', 'GoHighLevel opportunities opened in the range: the inbound lead record (contacts are mostly customer imports). One per person per 30 days — a second call or form from the same phone / email inside 30 days is a repeat. Every opportunity counts as qualified until GoHighLevel sends a qualified flag. ' + fmt.int(V.AL.raw) + ' raw opportunity events on file → ' + fmt.int(V.AL.leads.length) + ' unique leads.'), () => mkpOpenSources(), cur.leads.filter(x => x.lead.paid).length + ' from paid channels · click for the sources'),
    kpi('Cost per lead', V.hasSpend && cur.n && cur.ad > 0 ? _mkpUsd(cur.ad / cur.n) : V.hasSpend ? '—' : 'Data unavailable', V.hasSpend ? _mkpDelta(cur.n ? cur.ad / cur.n : null, prev.n && V.prevSpendOk ? prev.ad / prev.n : null, false) : null, null,
      _mkpInfo('Cost per lead', 'Marketing spend ÷ new leads, for the same channels and market. Organic leads are in the count, so the all-channel CPL reads lower than a paid-only CPL; pick a channel to see its own.'), null, F.ch ? '' : 'all leads, organic included'),
    kpi(salesLbl, fmt.int(cur.s), _mkpDelta(cur.s, prev.s, true), _mkpSpark(sparkBy(d => salesByDay.get(d) || 0) || [], MKP_C.accent),
      _mkpInfo('Sales', 'Office Staff FieldRoutes sales (initial booked or done, renewals left out) whose person — normalized phone, else email — came in as a lead within the ' + F.win + '-day window before the sale. Exact matches only. ' + (F.mode === 'cohort' ? 'Cohort mode: sales from the leads that came in during the range, whenever they sold.' : 'Activity mode: lead-sourced sales sold during the range.')), () => mkpOpenRecords(salesLbl + ' · ' + R.label, cur.sales), fmt.usd0(cur.cv) + ' contracted' + (cur.all ? ' \u00b7 ' + fmt.int(noLeadN) + ' of ' + fmt.int(cur.all.s) + ' new sales had no GHL lead' : '')),
    cur.all ? kpi('No GHL lead', fmt.int(noLeadN), _mkpDelta(noLeadN, prev.all && prev.all.noLead ? prev.all.noLead.length : null, false), null,
      _mkpInfo('No GHL lead', 'Office Staff subscriptions sold in the range (initial pending or serviced, renewals out) whose customer never came through GoHighLevel as a lead inside the ' + F.win + '-day window \u2014 no opportunity matched on phone or email. Every lead should come through GHL, so these are the ones to chase: a rep who booked straight into FieldRoutes, a source that bypasses GHL, or a phone / email that differs between the two.'),
      noLeadN ? () => mkpOpenNoLead('No GHL lead \u00b7 ' + R.label, cur.all.noLead) : null, noLeadN ? 'click for the sales' : 'every sale had a lead', noLeadN > 0) : null,
    kpi('Agency CAC', V.hasSpend && cur.s && cur.ad > 0 ? _mkpUsd(cur.ad / cur.s) : V.hasSpend ? '—' : 'Data unavailable', V.hasSpend ? _mkpDelta(cur.s ? cur.ad / cur.s : null, prev.s && V.prevSpendOk ? prev.ad / prev.s : null, false) : null, null,
      _mkpInfo('Agency CAC', 'QuickBooks Advertising & Marketing spend ÷ lead-sourced sales: ad spend and agency charges only (they sit in that account), no rep wages or incentives. Fully loaded CAC adds the wages / incentives entered on the Spend tab; it shows only when every month in the range has wages entered.'), null,
      fullyLoaded != null && cur.s ? 'fully loaded ' + _mkpUsd(fullyLoaded / cur.s) : 'ad spend + agency · no wages'));

  // ── 2 · Trend ──
  const TM = [['spend', 'Spend'], ['leads', 'Leads'], ['sales', 'Sales'], ['cpl', 'CPL'], ['cac', 'CAC'], ['conv', 'Conversion'], ['rev', 'Revenue'], ['roas', 'ROAS']];
  const tm = TM.some(t => t[0] === F.trend) ? F.trend : 'leads';
  const span = R.n, autoGrain = span <= 45 ? 'day' : span <= 210 ? 'week' : 'month';
  const grain = ['day', 'week', 'month'].includes(F.grain) ? F.grain : autoGrain;
  const keyOf = (iso) => { iso = String(iso).slice(0, 10); if (grain === 'day') return iso; if (grain === 'month') return iso.slice(0, 7); const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() - d.getDay()); return _mkpIso(d); };
  const bucket = (a, b, P) => { const B = new Map(); for (let d = a; d <= b; d = _mkpAdd(d, 1)) { const k = keyOf(d); if (!B.has(k)) B.set(k, { sp: 0, n: 0, s: 0, cv: 0, ns: 0 }); }
    for (const x of P.leads) { const o = B.get(keyOf(x.lead.d)); if (o) { o.n++; if (x.sold) o.ns++; } }
    for (const x of P.sales) { const o = B.get(keyOf(F.mode === 'cohort' ? x.lead.d : x.sale.sold_date)); if (o) { o.s++; o.cv += x.cv; } }
    for (const s of V.spendIn(a, b, 'ad')) { const o = B.get(keyOf(s.d)); if (o) o.sp += s.amt; }
    return [...B.values()]; };
  const cb = bucket(R.from, R.to, cur), pb = bucket(R.pFrom, R.pTo, prev);
  const valOf = (o) => tm === 'spend' ? (V.hasSpend ? o.sp : null) : tm === 'leads' ? o.n : tm === 'sales' ? o.s : tm === 'cpl' ? (V.hasSpend && o.n ? o.sp / o.n : null) : tm === 'cac' ? (V.hasSpend && o.s ? o.sp / o.s : null) : tm === 'conv' ? (o.n ? o.ns / o.n * 100 : null) : tm === 'rev' ? o.cv : (V.hasSpend && o.sp ? o.cv / o.sp : null);
  const cbKeys = (() => { const ks = []; const seen = new Set(); for (let d = R.from; d <= R.to; d = _mkpAdd(d, 1)) { const k = keyOf(d); if (!seen.has(k)) { seen.add(k); ks.push(k); } } return ks; })();
  const kLbl = (k) => grain === 'month' ? new Date(k + '-01T12:00').toLocaleDateString('en-US', { month: 'short', year: '2-digit' }) : new Date(k + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const fmtV = (v) => v == null ? '—' : ['spend', 'cpl', 'cac', 'rev'].includes(tm) ? fmt.usd0(v) : tm === 'conv' ? v.toFixed(1) + '%' : tm === 'roas' ? v.toFixed(2) + 'x' : fmt.int(v);
  const idT = 'mkpTrend';
  setTimeout(() => {
    if (typeof Chart === 'undefined') return; const c = document.getElementById(idT); if (!c) return;
    if (_chartInstances[idT]) { _chartInstances[idT].destroy(); delete _chartInstances[idT]; }
    const bars = ['spend', 'leads', 'sales', 'rev'].includes(tm);
    _chartInstances[idT] = new Chart(c.getContext('2d'), { data: { labels: cbKeys.map(kLbl), datasets: [
        { type: bars ? 'bar' : 'line', label: R.label, data: cb.map(valOf), backgroundColor: tm === 'sales' || tm === 'rev' ? MKP_C.accent : MKP_C.ink, borderColor: tm === 'sales' || tm === 'rev' ? MKP_C.accent : MKP_C.ink, borderWidth: bars ? 0 : 2.4, borderRadius: 2, tension: 0.3, pointRadius: bars ? 0 : 2, spanGaps: true, order: 2 },
        { type: 'line', label: 'Prior period', data: pb.slice(0, cb.length).map(valOf), borderColor: MKP_C.sage, backgroundColor: MKP_C.sage, borderDash: [5, 4], borderWidth: 1.6, pointRadius: 0, tension: 0.3, spanGaps: true, order: 1 }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', labels: { color: MKP_C.txt, boxWidth: 10, font: { size: 10 } } }, tooltip: { callbacks: { label: (x) => ' ' + x.dataset.label + ': ' + fmtV(x.parsed.y) } } },
        scales: { x: { grid: { display: false }, ticks: { color: MKP_C.txt, font: { size: 10 }, maxTicksLimit: 14, maxRotation: 0 } }, y: { beginAtZero: true, grid: { color: MKP_C.grid }, ticks: { color: MKP_C.txt, font: { size: 10 }, callback: (v) => fmtV(v) } } } } });
  }, 40);
  const pill = (on, label, click, title) => el('button', { class: 'px-2 py-1 text-[11px] font-semibold', title: title || '', style: on ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: click }, label);
  const trend = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-4 py-3 border-b flex items-center gap-3 flex-wrap', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'text-sm font-bold' }, 'Performance trend'),
      el('div', { class: 'inline-flex rounded-lg border overflow-hidden flex-wrap', style: { borderColor: 'var(--border-2)' } }, ...TM.map(([v, l]) => pill(tm === v, l, () => setF({ trend: v })))),
      el('span', { style: { flex: '1' } }),
      el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(([v, l]) => pill(grain === v, l, () => setF({ grain: v }))))),
    el('div', { class: 'p-3', style: { height: '280px' } }, el('canvas', { id: idT })),
    el('div', { class: 'px-4 pb-3 text-[10px]', style: _mkpMuted }, (F.mode === 'cohort' ? 'Leads, sales and revenue are placed on the day the lead came in. ' : 'Sales and revenue are placed on the day they sold. ') + 'The dashed line is the prior period of the same length.' + ' Spend sits on each QuickBooks charge’s date, so monthly bills show as spikes.'));

  // ── 3 · Funnel ──
  const L = cur.leads, sold = L.filter(x => x.sold), svc = sold.filter(x => x.svc), act = svc.filter(x => x.active), cxl = sold.filter(x => x.cxl);
  const med = (a) => { const v = a.filter(x => x != null).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const avg = (a) => { const v = a.filter(x => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
  const waiting = L.filter(x => !x.sold && Date.now() - _mkpMs(x.lead.d) < F.win * 86400000).length;
  const steps = [['Inbound lead', L, 'New leads'], ['Sold', sold, 'Office Staff sale with the initial booked or done'], ['Serviced', svc, 'Initial service completed'], ['Active customer', act, 'Plan still active, no cancel date']];
  const funnel = el('div', { class: 'card p-4' },
    el('div', { class: 'flex items-center justify-between gap-3 flex-wrap mb-3' }, el('div', {}, el('div', { class: 'text-sm font-bold' }, 'Lead-to-customer funnel'),
      el('div', { class: 'text-[11px]', style: _mkpMuted }, 'The leads that came in ' + R.label.toLowerCase() + ', followed forward. "Contacted" isn’t shown: no call or message events are synced, so it can’t be measured yet.'))),
    el('div', { class: 'flex flex-col gap-2' }, ...steps.map(([lbl, rows, tip], i) => el('button', { type: 'button', class: 'flex items-center gap-3 text-left', title: tip + ' — click for the records', onclick: () => mkpOpenRecords(lbl + ' · ' + R.label, rows) },
      el('div', { class: 'text-[11px] font-semibold', style: { width: '120px', flexShrink: '0' } }, lbl),
      el('div', { style: { flex: '1', minWidth: '0', background: 'var(--card-2)', borderRadius: '4px', height: '22px' } }, el('div', { style: { width: (L.length ? Math.max(0.6, rows.length / L.length * 100) : 0) + '%', height: '100%', borderRadius: '4px', background: i === 0 ? MKP_C.ink : i === steps.length - 1 ? MKP_C.sage : MKP_C.accent, opacity: i === 2 ? '.8' : '1' } })),
      el('div', { class: 'text-[11px] tabular-nums', style: { width: '170px', flexShrink: '0' } }, fmt.int(rows.length) + (i ? ' · ' + _mkpPct(rows.length / (L.length || 1)) + ' of leads' + (i > 1 ? ' · ' + _mkpPct(rows.length / (steps[i - 1][1].length || 1)) + ' of prev' : '') : ''))))),
    el('div', { class: 'flex gap-6 flex-wrap mt-3 text-[11px]', style: _mkpMuted },
      el('span', {}, 'Time to sale: median ', el('b', { style: { color: 'var(--text)' } }, med(sold.map(x => x.days)) == null ? '—' : med(sold.map(x => x.days)) + 'd'), ' · avg ' + (avg(sold.map(x => x.days)) == null ? '—' : avg(sold.map(x => x.days)).toFixed(1) + 'd')),
      el('span', {}, 'Time to first service: median ', el('b', { style: { color: 'var(--text)' } }, med(svc.map(x => x.svcDays)) == null ? '—' : med(svc.map(x => x.svcDays)) + 'd'), ' · avg ' + (avg(svc.map(x => x.svcDays)) == null ? '—' : avg(svc.map(x => x.svcDays)).toFixed(1) + 'd')),
      el('span', {}, el('b', { style: { color: 'var(--text)' } }, fmt.int(waiting)), ' leads still inside the ' + F.win + '-day window'),
      el('span', {}, el('b', { style: { color: cxl.length ? MKP_C.red : 'var(--text)' } }, fmt.int(cxl.length)), ' sold then cancelled (' + _mkpPct(sold.length ? cxl.length / sold.length : null) + ')')));

  // ── 4 · Channels ──
  const rowsBy = (keyFn, spendKeyFn) => {
    const m = new Map();
    const get = (k) => m.get(k) || m.set(k, { k, n: 0, s: 0, cv: 0, sp: 0, pn: 0, ps: 0, psp: 0 }).get(k);
    for (const x of cur.leads) get(keyFn(x.lead)).n++;
    for (const x of cur.sales) { const o = get(keyFn(x.lead)); o.s++; o.cv += x.cv; }
    for (const x of prev.leads) get(keyFn(x.lead)).pn++;
    for (const x of prev.sales) get(keyFn(x.lead)).ps++;
    for (const s of V.spendIn(R.from, R.to, 'ad')) get(spendKeyFn(s)).sp += s.amt;
    for (const s of V.spendIn(R.pFrom, R.pTo, 'ad')) get(spendKeyFn(s)).psp += s.amt;
    return [...m.values()];
  };
  const chRows = rowsBy(l => l.prov || 'Unmapped', s => s.prov).sort((a, b) => b.sp - a.sp || b.n - a.n);
  const sortTable = (rows, key) => { const k = state._mkpSort && state._mkpSort[key]; if (!k) return rows; const val = (r) => ({ sp: r.sp, n: r.n, cpl: r.n && r.sp ? r.sp / r.n : null, s: r.s, close: r.n ? r.s / r.n : null, cac: r.s && r.sp ? r.sp / r.s : null, cv: r.cv, roas: r.sp ? r.cv / r.sp : null })[k]; return rows.slice().sort((a, b) => { const x = val(a), y = val(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return ['cpl', 'cac'].includes(k) ? x - y : y - x; }); };
  const th = (t, tbl, k, tip) => el('th', { class: 'px-3 py-2 text-left text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap' + (k ? ' cursor-pointer' : ''), title: tip || '', style: { color: (state._mkpSort || {})[tbl] === k && k ? 'var(--text)' : 'var(--text-muted)', background: 'var(--card-2)' }, onclick: k ? () => { state._mkpSort = Object.assign({}, state._mkpSort || {}, { [tbl]: k }); mountApp(); } : null }, t);
  const td = (v, st) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap tabular-nums', style: st || {} }, v == null || v === '' ? '—' : v);
  const trendTag = (r) => { if (!(r.s >= 5 && r.ps >= 5 && r.sp && r.psp)) return null; const c1 = r.sp / r.s, c0 = r.psp / r.ps, ch = (c1 - c0) / c0; if (Math.abs(ch) < 0.2) return null; return el('span', { class: 'ml-1 text-[9px] font-bold', style: { color: ch > 0 ? MKP_C.red : MKP_C.sage }, title: 'CAC ' + (ch > 0 ? 'up' : 'down') + ' ' + Math.round(Math.abs(ch) * 100) + '% vs the prior period' }, ch > 0 ? '▲CAC' : '▼CAC'); };
  const metricCells = (r, noSpendWhy) => [
    td(r.sp ? fmt.usd0(r.sp) : (noSpendWhy || '—'), r.sp ? {} : { color: 'var(--text-subtle)' }), td(fmt.int(r.n)), td(r.n && r.sp ? fmt.usd0(r.sp / r.n) : '—'), td(fmt.int(r.s)), td(r.n ? _mkpPct(r.s / r.n) : '—'),
    el('td', { class: 'px-3 py-1.5 whitespace-nowrap tabular-nums' }, r.s && r.sp ? fmt.usd0(r.sp / r.s) : '—', trendTag(r)), td(r.cv ? fmt.usd0(r.cv) : '—'),
    td(r.sp ? (r.cv / r.sp).toFixed(2) + 'x' : '—', r.sp ? { color: r.cv / r.sp >= 1 ? MKP_C.sage : MKP_C.red, fontWeight: '600' } : {})];
  const best = (rows, f, low) => { const c = rows.filter(r => f(r) != null); if (!c.length) return null; return c.reduce((a, b) => (low ? f(b) < f(a) : f(b) > f(a)) ? b : a); };
  const minLead = (r) => r.n >= 10;
  const bCPL = best(chRows.filter(r => r.sp && minLead(r)), r => r.sp / r.n, true), bCAC = best(chRows.filter(r => r.sp && r.s >= 3), r => r.sp / r.s, true), bS = best(chRows, r => r.s || null), bRev = best(chRows, r => r.cv || null);
  const openCh = state._mkpOpenCh || '';
  const campRows = (prov) => { const m = new Map(); for (const s of SP.plat) { if (s.d < R.from || s.d > R.to || !V.spOk(s) || s.prov !== prov || !s.campaign) continue; const o = m.get(s.campaign) || m.set(s.campaign, { k: s.campaign, sp: 0, clicks: 0, impr: 0, pl: 0, n: 0, s: 0, cv: 0, acct: s.acct }).get(s.campaign); o.sp += s.amt; o.clicks += s.clicks || 0; o.impr += s.impr || 0; o.pl += s.pLeads || 0; }
    for (const x of cur.leads) if (x.lead.prov === prov && x.lead.campaign) { const o = m.get(x.lead.campaign) || m.set(x.lead.campaign, { k: x.lead.campaign, sp: 0, clicks: 0, impr: 0, pl: 0, n: 0, s: 0, cv: 0 }).get(x.lead.campaign); o.n++; }
    for (const x of cur.sales) if (x.lead.prov === prov && x.lead.campaign) { const o = m.get(x.lead.campaign); if (o) { o.s++; o.cv += x.cv; } }
    return [...m.values()].sort((a, b) => b.sp - a.sp || b.n - a.n); };
  const chTable = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-4 py-3 border-b', style: { borderColor: 'var(--border)' } }, el('div', { class: 'text-sm font-bold' }, 'Channel performance'),
      el('div', { class: 'text-[11px] mt-0.5', style: _mkpMuted }, [bCPL && 'cheapest leads: ' + bCPL.k + ' (' + fmt.usd0(bCPL.sp / bCPL.n) + ')', bCAC && 'lowest CAC: ' + bCAC.k + ' (' + fmt.usd0(bCAC.sp / bCAC.s) + ')', bS && 'most customers: ' + bS.k + ' (' + bS.s + ')', bRev && 'most revenue: ' + bRev.k + ' (' + fmt.usd0(bRev.cv) + ')'].filter(Boolean).join(' · ') || 'Click a channel for its campaigns. ROAS here is contracted ROAS (contract value ÷ spend).')),
    el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Channel', 'ch'), th('Spend', 'ch', 'sp'), th('Leads', 'ch', 'n'), th('CPL', 'ch', 'cpl'), th('Sales', 'ch', 's'), th('Close rate', 'ch', 'close', 'Sales ÷ leads'), th('CAC', 'ch', 'cac'), th('Revenue', 'ch', 'cv', 'Contracted (contract value)'), th('ROAS', 'ch', 'roas', 'Contracted revenue ÷ spend'))),
      el('tbody', {}, ...sortTable(chRows, 'ch').flatMap(r => {
        const isOpen = openCh === r.k, weird = ['Unmapped', 'Needs a vendor', SPQ_TOOLS_LABEL].includes(r.k);
        const head = el('tr', { class: 'border-t cursor-pointer transition hover:brightness-95', style: { borderColor: 'var(--border)', background: isOpen ? 'rgba(223,100,58,.07)' : '' }, onclick: () => { state._mkpOpenCh = isOpen ? '' : r.k; mountApp(); } },
          td((isOpen ? '▾ ' : '▸ ') + r.k, { fontWeight: '700', color: weird ? MKP_C.amber : undefined }), ...metricCells(r, ghlPaidSet().has(r.k) ? (SP.vendor === 'none' ? 'unavailable' : '—') : 'organic'));
        if (!isOpen) return [head];
        const cs = campRows(r.k);
        return [head, ...(cs.length ? cs.slice(0, 40).map(c => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', fontSize: '11px' } },
          td('    ' + c.k.slice(0, 60), { paddingLeft: '28px', color: 'var(--text-muted)' }), td(c.sp ? fmt.usd0(c.sp) : '—'), td(c.n ? fmt.int(c.n) : (c.pl ? fmt.int(Math.round(c.pl)) + ' (platform)' : '—'), c.n ? {} : _mkpMuted),
          td(c.n && c.sp ? fmt.usd0(c.sp / c.n) : c.pl && c.sp ? fmt.usd0(c.sp / c.pl) + ' (platform)' : '—', c.n ? {} : _mkpMuted), td(c.n ? fmt.int(c.s) : '—'), td(c.n ? _mkpPct(c.s / c.n) : '—'), td(c.s && c.sp ? fmt.usd0(c.sp / c.s) : '—'), td(c.cv ? fmt.usd0(c.cv) : '—'),
          td(c.clicks ? fmt.int(Math.round(c.clicks)) + ' clicks · ' + (c.impr ? (c.clicks / c.impr * 100).toFixed(1) + '% CTR · ' + fmt.usd(c.sp / c.clicks) + ' CPC' : '') : '', _mkpMuted)))
          : [el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { colspan: '9', class: 'px-6 py-2 text-[11px]', style: _mkpMuted }, MKP_PLATFORM.has(r.k) ? 'No campaign rows for this range.' : 'No campaign detail for this channel (spend comes from QuickBooks; leads carry campaigns once the GoHighLevel sync stores them).'))])];
      }),
      el('tr', { style: { borderTop: '2px solid var(--text)' } }, td('Total', { fontWeight: '700' }), ...metricCells({ n: cur.n, s: cur.s, cv: cur.cv, sp: cur.ad, psp: 0, ps: 0 }))))),
    V.unlinkedCur ? el('div', { class: 'px-4 py-2 text-[11px] border-t flex items-center gap-2', style: { borderColor: 'var(--border)', color: MKP_C.amber } }, fmt.usd0(V.unlinkedCur) + ' of QuickBooks charges in this range need a vendor — they count in the total as "Needs a vendor".',
      el('button', { class: 'rounded-lg px-2 py-0.5 text-[10px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: () => mkpOpenSpend(true) }, 'Assign them')) : null,
    el('div', { class: 'px-4 py-2 text-[10px] border-t', style: { borderColor: 'var(--border)', color: 'var(--text-subtle)' } }, 'Channel spend is QuickBooks. Campaign rows under a channel show the platform’s own spend, clicks and leads (marked "platform"), so they won’t add up to the QuickBooks line when billing timing differs. Ad set / ad level isn’t pulled yet.'));

  // ── 5 · Markets ──
  const mkRows = rowsBy(l => l.market || 'No market', s => s.market || 'Shared / unallocated').sort((a, b) => b.n - a.n);
  const avgClose = cur.n ? cur.s / cur.n : 0;
  const mkTable = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-4 py-3 border-b', style: { borderColor: 'var(--border)' } }, el('div', { class: 'text-sm font-bold' }, 'Market performance'),
      el('div', { class: 'text-[11px] mt-0.5', style: _mkpMuted }, 'Leads go to the office whose customers share the lead’s ZIP. Spend goes by each campaign’s office (Spend tab), split by Google’s location report for multi-market campaigns; campaigns with no market and all QuickBooks vendor spend sit in "Shared / unallocated". Click a market to filter the page.')),
    el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Market', 'mk'), th('Spend', 'mk', 'sp'), th('Leads', 'mk', 'n'), th('CPL', 'mk', 'cpl'), th('Sales', 'mk', 's'), th('Close rate', 'mk', 'close'), th('CAC', 'mk', 'cac'), th('Revenue', 'mk', 'cv'), th('ROAS', 'mk', 'roas'))),
      el('tbody', {}, ...sortTable(mkRows, 'mk').map(r => el('tr', { class: 'border-t cursor-pointer transition hover:brightness-95', style: { borderColor: 'var(--border)' }, onclick: () => { if (r.k === 'No market' || r.k.startsWith('Shared')) return; setF({ market: F.market === r.k ? '' : r.k }); } },
        el('td', { class: 'px-3 py-1.5 whitespace-nowrap font-semibold', style: { color: r.k === 'No market' || r.k.startsWith('Shared') ? 'var(--text-muted)' : undefined } }, r.k,
          r.n >= 30 && avgClose && r.s / r.n < avgClose * 0.6 ? el('span', { class: 'ml-1 text-[9px] font-bold', style: { color: MKP_C.red }, title: 'Close rate well below the all-market rate' }, 'LOW CLOSE') : null,
          r.n >= 30 && avgClose && r.s / r.n > avgClose * 1.3 && r.sp ? el('span', { class: 'ml-1 text-[9px] font-bold', style: { color: MKP_C.sage }, title: 'Closes well above the all-market rate — room for more budget' }, 'STRONG') : null),
        ...metricCells(r)))))));

  // ── 6 · Insights ──
  const ins = [];
  const addI = (impact, sev, text) => ins.push({ impact, sev, text });
  for (const r of chRows) {
    if (r.s >= 5 && r.ps >= 5 && r.sp && r.psp) { const c1 = r.sp / r.s, c0 = r.psp / r.ps; const ch = (c1 - c0) / c0; if (ch >= 0.2) addI((c1 - c0) * r.s, 'red', r.k + ' CAC rose ' + Math.round(ch * 100) + '% vs the prior period (' + fmt.usd0(c0) + ' → ' + fmt.usd0(c1) + ', ' + r.s + ' sales).'); else if (ch <= -0.2) addI((c0 - c1) * r.s * 0.5, 'ok', r.k + ' CAC fell ' + Math.round(-ch * 100) + '% (' + fmt.usd0(c0) + ' → ' + fmt.usd0(c1) + ').'); }
    if (r.sp > 500 && r.psp > 0 && r.sp > r.psp * 1.3 && r.s <= r.ps) addI(r.sp - r.psp, 'red', r.k + ' spend is up ' + Math.round((r.sp / r.psp - 1) * 100) + '% (' + fmt.usd0(r.psp) + ' → ' + fmt.usd0(r.sp) + ') with no more sales (' + r.ps + ' → ' + r.s + ').');
    if (r.sp > 300 && r.n >= 15 && r.s === 0 && Date.now() - _mkpMs(R.to) > 14 * 86400000) addI(r.sp, 'red', r.k + ' spent ' + fmt.usd0(r.sp) + ' for ' + r.n + ' leads and no sales.');
  }
  const allCPL = cur.n && cur.ad ? cur.ad / cur.n : null, allCAC = cur.s && cur.ad ? cur.ad / cur.s : null;
  if (allCPL && allCAC) for (const r of chRows) if (r.sp && r.n >= 20 && r.s >= 3 && r.sp / r.n < allCPL * 0.8 && r.sp / r.s > allCAC * 1.2) addI((r.sp / r.s - allCAC) * r.s, 'amber', r.k + ' brings cheaper leads than average (' + fmt.usd0(r.sp / r.n) + ' vs ' + fmt.usd0(allCPL) + ') but costlier customers (' + fmt.usd0(r.sp / r.s) + ' vs ' + fmt.usd0(allCAC) + ' CAC).');
  for (const r of mkRows) if (r.k !== 'No market' && r.n >= 30 && avgClose && r.s / r.n < avgClose * 0.6) addI((avgClose - r.s / r.n) * r.n * (cur.s ? cur.cv / cur.s : 0), 'amber', r.k + ' has strong lead volume (' + r.n + ') but a ' + _mkpPct(r.s / r.n) + ' close rate vs ' + _mkpPct(avgClose) + ' across markets.');
  if (!G.at || Date.now() - Date.parse(G.at) > 3 * 3600000) addI(1e9, 'red', 'GoHighLevel hasn’t refreshed in ' + (G.at ? ago(G.at) : 'a while') + ' — lead counts may be behind.');
  if (SP.vendor === 'none') addI(1e8, 'amber', 'Marketing spend is missing: the QuickBooks Advertising & Marketing lines haven’t loaded, so spend, CPL and CAC are unavailable.');
  else if (V.spendGaps.length) addI(1e8, 'amber', 'QuickBooks has no marketing lines yet for ' + V.spendGaps.join(', ') + ' — spend for those days is missing, not $0.');
  if (V.unlinkedCur > 0) addI(V.unlinkedCur, 'amber', fmt.usd0(V.unlinkedCur) + ' of QuickBooks charges need a vendor — click Marketing spend to assign them.');
  if (dl && dl.error) addI(1e8, 'amber', 'Daily Google / Meta spend failed to load (' + dl.error + ').');
  const unm = cur.leads.filter(x => x.lead.prov === 'Unmapped').length; if (unm && cur.n && unm / cur.n > 0.05) addI(unm * 10, 'amber', fmt.int(unm) + ' leads (' + _mkpPct(unm / cur.n) + ') have a GoHighLevel source with no channel — map them in Settings → Configurations → GoHighLevel sources.');
  ins.sort((a, b) => b.impact - a.impact);
  const insights = el('div', { class: 'card p-4' },
    el('div', { class: 'text-sm font-bold' }, 'Marketing insights'),
    el('div', { class: 'text-[11px] mb-2', style: _mkpMuted }, 'Computed from the numbers above with fixed thresholds (±20% CAC, ≥5 sales, ≥30 leads per market), ranked by dollars at stake. They flag what moved, not why.'),
    ins.length ? el('div', { class: 'flex flex-col gap-1.5' }, ...ins.slice(0, 6).map(i => el('div', { class: 'flex items-start gap-2 text-xs' },
      el('span', { style: { width: '8px', height: '8px', borderRadius: '50%', marginTop: '5px', flexShrink: '0', background: i.sev === 'red' ? MKP_C.red : i.sev === 'ok' ? MKP_C.sage : MKP_C.amber } }), el('span', {}, i.text))))
      : el('div', { class: 'text-xs', style: _mkpMuted }, 'Nothing crossed a threshold in this range.'));

  // ── 7 · Detail (collapsed) ──
  const details = (title, body) => el('details', { class: 'card overflow-hidden' }, el('summary', { class: 'px-4 py-3 text-sm font-bold cursor-pointer' }, title), el('div', { class: 'px-4 pb-4' }, body));
  const kv = (k, v, note) => el('div', { class: 'flex items-baseline justify-between gap-3 py-1 border-t text-xs', style: { borderColor: 'var(--border)' } }, el('span', { style: _mkpMuted }, k, note ? el('span', { class: 'text-[10px] ml-1', style: { color: 'var(--text-subtle)' } }, note) : null), el('span', { class: 'tabular-nums font-semibold' }, v));
  const custN = new Set(cur.sales.map(x => String(x.sale.customer_id))).size;
  const revenue = details('Revenue and return', el('div', {},
    kv('Contracted revenue', _mkpUsd(cur.cv), 'contract value of the sales'), kv('Annual recurring value', _mkpUsd(cur.acv)), kv('Average contract value', cur.s ? _mkpUsd(cur.cv / cur.s) : '—'),
    kv('Collected revenue', cur.col == null ? 'Data unavailable' : _mkpUsd(cur.col), cur.col == null ? 'arrives with the next FieldRoutes sync' : 'payments on the account since the sale, once per customer'),
    kv('Revenue per acquired customer', custN ? _mkpUsd(cur.cv / custN) : '—', 'contracted'),
    kv('Contracted ROAS', V.hasSpend && cur.ad ? (cur.cv / cur.ad).toFixed(2) + 'x' : '—'), kv('Collected ROAS', V.hasSpend && cur.ad && cur.col != null ? (cur.col / cur.ad).toFixed(2) + 'x' : 'Data unavailable', 'cash so far ÷ spend — grows as customers pay'),
    kv('Cancellation rate', cur.s ? _mkpPct(cur.sales.filter(x => x.cxl).length / cur.s) : '—', 'sold, then cancelled'),
    kv('Lifetime value', 'Not estimated', 'needs a retention curve; left out rather than guessed')));
  const st = {}; for (const x of cur.leads) { const k = x.lead.status || 'open'; st[k] = (st[k] || 0) + 1; }
  const noContact = cur.leads.filter(x => /no contact/i.test(x.lead.stage)).length;
  const quality = details('Lead quality and sales efficiency', el('div', {},
    kv('Sales per 100 leads', cur.n ? (cur.s / cur.n * 100).toFixed(1) : '—'),
    kv('Qualified vs unqualified', 'Not tracked', 'every opportunity counts until GHL sends a qualified flag'),
    kv('GHL status', Object.entries(st).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(' · ') || '—', 'open / won / lost / abandoned'),
    kv('Sitting in "No Contact"', fmt.int(noContact), 'current stage only — not a contact rate'),
    kv('Contact rate / time to first contact', 'Not tracked', 'no call or message events are synced'),
    kv('Median days lead → sale', med(sold.map(x => x.days)) == null ? '—' : med(sold.map(x => x.days)) + 'd')));
  const attribution = details('Attribution', el('div', {},
    kv('Model', F.attr === 'last' ? 'Last touch — the opportunity’s source' : 'First touch — the contact’s original source'),
    kv('Original source kept', 'Yes', 'the contact source is never overwritten; the opportunity source is the latest touch'),
    kv('Leads with a campaign', fmt.int(cur.leads.filter(x => x.lead.campaign).length) + ' of ' + fmt.int(cur.n), 'UTM campaign from GoHighLevel attribution'),
    kv('Unmapped GHL sources', fmt.int(unm)), kv('Repeat opportunities folded in', fmt.int(V.AL.raw - V.AL.leads.length), 'same person within 30 days')));
  const lockedSp = V.spendIn(R.from, R.to).reduce((a, s) => a + s.amt, 0);
  const diag = details('Data diagnostics', el('div', {},
    kv('Leads matched to a FieldRoutes customer', (() => { const m = cur.leads.filter(x => x.customer).length; return fmt.int(m) + ' of ' + fmt.int(cur.n) + ' (' + _mkpPct(cur.n ? m / cur.n : null) + ')'; })(), 'phone or email exists in FieldRoutes'),
    kv('Matched but not an Office Staff sale', fmt.int(cur.leads.filter(x => x.customer && !x.sold).length), 'existing customers, unsold, or sold by another rep type'),
    kv('Spend in range', V.hasSpend ? _mkpUsd(lockedSp) : 'Data unavailable', F.campaign ? 'platform, this campaign' : 'QuickBooks Advertising & Marketing'),
    kv('QuickBooks marketing lines', SP.vendor === 'qbo' ? 'Loaded' + (V.spendGaps.length ? ' · missing ' + V.spendGaps.join(', ') : '') : 'Unavailable'), kv('Charges that need a vendor', _mkpUsd(V.unlinkedCur)),
    kv('Platform campaign detail', SP.platform === 'daily' ? 'Daily (Windsor)' : SP.platform === 'monthly' ? 'Monthly, spread by day' : 'Unavailable'),
    ...['Google Ads', 'Google Local Services', 'Facebook'].map(pv => { const q = SP.lines.filter(x => x.d >= R.from && x.d <= R.to && x.prov === pv).reduce((t, x) => t + x.amt, 0), pl = SP.plat.filter(x => x.d >= R.from && x.d <= R.to && x.prov === pv).reduce((t, x) => t + x.amt, 0);
      return q || pl ? kv(pv + ': QuickBooks vs platform', _mkpUsd(q) + ' vs ' + (SP.platform === 'none' ? 'n/a' : _mkpUsd(pl)), 'billing dates differ from spend dates; a gap over a month means a charge is missing or misassigned') : null; }),
    kv('Spend with no market', _mkpUsd(V.spendIn(R.from, R.to, 'ad').filter(s => !s.market).reduce((a, s) => a + s.amt, 0)))));

  return el('div', { class: 'flex flex-col gap-4' },
    el('div', { class: 'flex items-end justify-between gap-3 flex-wrap' },
      el('div', {}, el('div', { class: 'text-lg font-bold' }, 'Marketing Pulse · ' + R.label + (F.market ? ' · ' + F.market : '') + (F.ch ? ' · ' + F.ch.slice(2) : '')))),
    bar, freshStrip, cards, trend, funnel, chTable, mkTable, insights, revenue, quality, attribution, diag);
}
