// ┌─ src/85-exceptions.js ───────────────────────────────────────────────────────
// │ Manager exception feed (AUDIT P3-3): one card, the handful of things that
// │ need a manager's eyes today, each row deep-linking to the page that
// │ explains it. Read-only — it derives from data other cards already show.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────

// Who gets the feed (per Isaac, Sep 2026): the Admin - Owner only, on the
// Reporting tab. Nobody else sees these notifications.
function exceptionFeedScope() {
  if (typeof isOwnerUser === 'function' && isOwnerUser()) return { kind: 'all', teams: null };
  // Admins get the same feed (per Isaac, Dec 28 2026: admins see "the exact same views i have as admin - owner").
  if (typeof isFullAdminRole === 'function' && isFullAdminRole(String((state.profile || {}).role || ''))) return { kind: 'all', teams: null };
  return null;
}

// Build the items. Pure over state; cheap enough to run on every mount
// (a few passes over the raw sales + subscription arrays).
// Memoized (per Isaac, Oct 16): the feed reconciles attribution, scans every sale and subscription — seconds on
// live data — and both the Marketing card and the tab bubble asked for it on every render. Same data → same list;
// 60 seconds at most, so time-based items ("no sales in 3 days") still move.
// Built off-render (deferredMemo): returns null until the first build is done. Check-offs are applied by the callers.
function exceptionFeedItems(scope) {
  return deferredMemo('excFeed:' + (scope && scope.kind), () => [state.allSales, state.reportingSubscriptions, state._ghl, state._attr, state.allProfiles, state.reportingSourceConfig, state._svcChg],
    () => perfT('exceptionFeedItems', () => _exceptionFeedItemsRaw(scope)), { ttlMs: 600000 });   // 10 min ceiling (Dec 28 2026 speed sweep); the data deps rebuild it on any change
}
// "Became a customer" (per Isaac, Dec 1 — "for all of the auditing tasks, only do it for customers who received an
// initial service. These top 3 here are deleted customers"): a customer counts once ANY of their plans has had its
// initial service (a serviced date, an initial marked Completed, or a completed service on the plan). A record that
// was sold and never serviced — most of them deleted in FieldRoutes, which the mirror never hears about — is not
// worth fixing, so the Auditing tasks leave it out.
function auditServicedCustomers() {
  const subs = state.reportingSubscriptions || [];
  let M = auditServicedCustomers._m;
  if (!M || M.src !== subs) { const set = new Set();
    for (const r of subs) { if (r.customer_id == null) continue;
      if (r.initial_serviced_date || String(r.initial_status || '').trim().toLowerCase() === 'completed' || (Number(r.subscription_completed_services) || 0) > 0) set.add(String(r.customer_id)); }
    M = auditServicedCustomers._m = { src: subs, set }; }
  return M.set;
}
function auditBecameCustomer(r) { return !!r && r.customer_id != null && auditServicedCustomers().has(String(r.customer_id)); }
function _exceptionFeedItemsRaw(scope) {
  const items = [];
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const back = (n) => { const d = new Date(today); d.setDate(d.getDate() - n); return iso(d); };
  const todayIso = iso(today), d3 = back(2), d7 = back(6), d14 = back(13), d30 = back(29), d35 = back(34);
  const teamOf = (name) => (typeof getRepTeam === 'function' && getRepTeam(name)) || '';
  const inScopeTeam = (t) => !scope.teams || scope.teams.has(t);
  const _adm = isAdminRole(state.profile?.role);
  const go = (view, patch, sub) => () => {
    // Reporting is admin-only (ADMIN_ONLY_VIEWS); leads and partners get
    // the closest page they can open instead of a bounce.
    if (view === 'reporting' && !_adm) { view = 'indicators'; sub = null; }
    Object.assign(state, patch || {});
    if (sub) state.reportingSubTab = sub;
    state.view = view;
    try { history.replaceState(null, '', VIEW_TO_HASH[view] || '#' + view); } catch (e) { /* noop */ }
    mountApp();
    try { window.scrollTo({ top: 0 }); } catch (e) { /* noop */ }
  };

  // Which checks feed the card (per Isaac, Sep 2026): quiet reps, failed
  // audits and aging pending are retired — the card is being repurposed on
  // the Marketing tab. Data health and attrition spikes stay for now.
  const ON = new Set(['data']);   // attrition retired too (per Isaac) — the card is now the CRM reconciliation list
  // 1. Data health — anything a sync reported broken in the last 3 hours.
  const bad = (typeof healthWorst === 'function') ? healthWorst() : [];
  // QuickBooks spend (Windsor) is left out (per Isaac, Nov 2): it shows as a red "Data unavailable" on the Marketing spend card instead.
  if (ON.has('data')) for (const h of bad) if (h.source !== 'qbo') items.push({ sev: 'red', tag: 'Data', text: h.label + ': ' + (h.msg || 'not healthy'), action: 'Details', onClick: () => openHealthSheet() });

  // 2. Quiet reps — D2D reps who sold in the last 14 days but nothing in
  // the last 3 (today + 2 prior). Active reps who went silent, not the
  // whole roster.
  if (ON.has('reps')) {
    // Office leads get the same test over Office Staff sellers; D2D scopes
    // over Sales Reps.
    const wantDept = scope.kind === 'office' ? 'office' : 'd2d';
    const raw = state._indicatorRawSales || [];
    const byRep = new Map();
    for (const s of raw) {
      if (typeof _indicatorDeptOf === 'function' && _indicatorDeptOf(s) !== wantDept) continue;
      const dt = (typeof dateSoldToIso === 'function' && dateSoldToIso(s.dateSold)) || '';
      if (!dt || dt < d14 || dt > todayIso) continue;
      const nm = (typeof getCanonicalRepName === 'function' ? getCanonicalRepName(s.rep) : s.rep) || '';
      if (!nm) continue;
      const t = teamOf(nm); if (wantDept === 'd2d' && !inScopeTeam(t)) continue;
      const g = byRep.get(nm) || { n14: 0, n3: 0, team: wantDept === 'd2d' ? t : '' };
      g.n14++; if (dt >= d3) g.n3++;
      byRep.set(nm, g);
    }
    const quiet = [...byRep.entries()].filter(([, g]) => g.n14 >= 2 && g.n3 === 0).sort((a, b) => b[1].n14 - a[1].n14);
    if (quiet.length) {
      const names = quiet.slice(0, 6).map(([n, g]) => (typeof flipLastFirst === 'function' ? flipLastFirst(n) : n) + (g.team ? ' (' + g.team + ')' : ''));
      items.push({ sev: 'amber', tag: 'Reps', text: quiet.length + ' rep' + (quiet.length === 1 ? '' : 's') + ' with no sale in 3 days: ' + names.join(', ') + (quiet.length > 6 ? ' +' + (quiet.length - 6) + ' more' : ''),
        action: 'Leaderboard', onClick: go('indicators') });
    }
  }

  // 3–5 need the reporting snapshot.
  const subs = state.reportingSubscriptions || [];
  if (subs.length) {
    const rf = (typeof reportingFilters === 'function') ? reportingFilters() : null;
    const isReal = rf && rf.isRealCancel ? rf.isRealCancel : () => true;
    const arr = (r) => Number(r.annual_recurring_value) || 0;
    const repOf = (r) => (typeof getCanonicalRepName === 'function' ? getCanonicalRepName((r.sold_by || '').trim()) : r.sold_by) || '';
    const rowIn = (r) => scope.kind === 'teams' ? inScopeTeam(teamOf(repOf(r))) : true;
    const groupOf = (r) => scope.kind === 'teams' ? (teamOf(repOf(r)) || 'No team') : ((r.office_name || '').trim() || 'Unassigned');

    // 3. Attrition spike — churned ARR in the last 7 days vs the average of
    // the 4 weeks before, per team (partners) or office (admins).
    const cur = new Map(), prev = new Map();
    if (ON.has('attrition')) for (const r of subs) {
      const cd = String(r.subscription_date_canceled || '').slice(0, 10);
      if (!cd || cd < d35 || cd > todayIso || !isReal(r) || !rowIn(r)) continue;
      const k = groupOf(r), m = cd >= d7 ? cur : prev;
      m.set(k, (m.get(k) || 0) + arr(r));
    }
    const spikes = [];
    for (const [k, v] of cur) { const base = (prev.get(k) || 0) / 4; if (v >= 500 && v > base * 1.5) spikes.push([k, v, base]); }
    spikes.sort((a, b) => (b[1] - b[2]) - (a[1] - a[2]));
    for (const [k, v, base] of spikes.slice(0, 4)) {
      items.push({ sev: 'red', tag: 'Attrition', text: k + ': ' + fmt.usd0(v) + ' ARR churned in 7 days' + (base ? ' vs ' + fmt.usd0(base) + '/wk average' : ' (none in the prior 4 weeks)'),
        action: _adm ? 'Daily Pulse' : 'Indicators', onClick: go('reporting', { reportingDateRangeOv: 'last_7' }, 'overview') });
    }

    // 4. Failed audits in the last 30 days (D2D), by rep.
    const failed = new Map();
    if (ON.has('audits')) for (const r of subs) {
      if ((r.subscription_source || '').trim() !== 'Door to Door') continue;
      if (typeof _auditStatusOf !== 'function' || _auditStatusOf(r.customer_flags) !== 'failed') continue;
      const sd = String(r.sold_date || '').slice(0, 10);
      if (!sd || sd < d30 || !rowIn(r)) continue;
      const nm = repOf(r) || 'Unknown';
      failed.set(nm, (failed.get(nm) || 0) + 1);
    }
    if (failed.size) {
      const list = [...failed.entries()].sort((a, b) => b[1] - a[1]);
      const n = list.reduce((a, [, c]) => a + c, 0);
      items.push({ sev: 'amber', tag: 'Audits', text: n + ' failed audit' + (n === 1 ? '' : 's') + ' in 30 days: ' + list.slice(0, 5).map(([k, c]) => (typeof flipLastFirst === 'function' ? flipLastFirst(k) : k) + ' (' + c + ')').join(', ') + (list.length > 5 ? ' +' + (list.length - 5) + ' more' : ''),
        action: _adm ? 'Auditing' : 'Sales queue', onClick: _adm ? go('reporting', null, 'auditing') : go(scope.kind === 'office' ? 'sales' : 'd2d_sales', { _salesQueueFilter: 'backend' }) });
    }

    // 5. Aging pending — sold 14+ days ago, never serviced, not cancelled.
    let aging = 0, agingArr = 0;
    if (ON.has('pending')) for (const r of subs) {
      if (r.subscription_date_canceled) continue;
      const sd = String(r.sold_date || '').slice(0, 10);
      if (!sd || sd > d14) continue;
      const done = String(r.initial_status || '').toLowerCase() === 'completed' || !!r.initial_serviced_date;
      if (done) continue;
      const st = String(r.subscription_status || '').toLowerCase();
      if (st && st !== 'active' && st !== 'pending') continue;
      if (!rowIn(r)) continue;
      aging++; agingArr += arr(r);
    }
    if (aging) items.push({ sev: 'amber', tag: 'Pending', text: aging + ' account' + (aging === 1 ? '' : 's') + ' sold 14+ days ago still waiting on the first service (' + fmt.usd0(agingArr) + ' ARR)',
      action: _adm ? 'Retention' : 'Indicators', onClick: go('reporting', null, 'waterfall') });
  }

  // 6–8. CRM reconciliation (per Isaac, Sep 2026) — the Monday checks, as
  // three items: Location, Source, Cancellation. Each opens the account list
  // with the reason on every row (and the location columns) so it can be
  // fixed in FieldRoutes straight from the drill.
  if (_adm && subs.length) {
    const rec = perfT('exc:crmChecks', () => refMemo('crmChecks', [subs, state.reportingSourceConfig], 300000, () => crmReconciliationChecks(subs)));
    const mk = (tag, label, rows, action) => {
      rows = rows.filter(auditBecameCustomer);   // only customers who have had an initial service (per Isaac, Dec 1)
      // One list per account for the same fault (per Isaac, Dec 15 2026: #186518 sat in two audit tasks). An Office Staff
      // sale with no source or Door to Door from this month or last is on the "No source, or Door to Door" task, which
      // also says what Pest AI shows; it is left off this older Source list so it is fixed and reviewed once.
      if (tag === 'Source') { try { if (typeof auditSourceCheckItem === 'function') auditSourceCheckItem(); const dup = (typeof auditSourceCheckItem === 'function' && auditSourceCheckItem._wrongIds) || null;
          if (dup && dup.size) { const n0 = rows.length; rows = rows.filter(r => !dup.has(String(r.subscription_id != null ? r.subscription_id : r.customer_id))); if (rows.length !== n0) label = String(label).replace(/^[\d,]+/, rows.length.toLocaleString()); } } catch (e) { /* keep the list whole */ } }
      if (!rows.length) return;
      const recent = rows.filter(r => r.sold_date && r.sold_date >= d30).length;
      const _idOf = (r) => r.subscription_id != null ? r.subscription_id : r.customer_id;
      const _drill = (rs) => openReportingDrillModal({ chartTitle: 'CRM fixes \u00b7 ' + tag, sliceLabel: rs.length + ' account' + (rs.length === 1 ? '' : 's') + ' \u00b7 newest first', rows: rs, formatValue: fmt.usd0, review: { key: 'att:' + tag, idOf: _idOf } });
      items.push({ sev: recent ? 'red' : 'amber', tag, count: rows.length, text: label + (recent ? ' \u00b7 ' + recent + ' sold in the last 30 days' : ''), action: 'Review',
        onClick: () => _drill(rows),
        rvIds: rows.map(r => String(r.subscription_id != null ? r.subscription_id : r.customer_id)), rvOpen: (ids) => _drill(rows.filter(r => ids.has(String(r.subscription_id != null ? r.subscription_id : r.customer_id)))) });
    };
    const pl = (n, one, many) => n === 1 ? one : many;
    mk('Location', pl(rec.location.length, 'account whose state or ZIP doesn\u2019t fit', 'accounts whose state or ZIP doesn\u2019t fit the office'), rec.location);
    mk('Source', pl(rec.source.length, 'subscription sourced wrong for who sold it', 'subscriptions sourced wrong for who sold them'), rec.source);
    mk('Cancellation', pl(rec.cancel.length, 'cancel reason that can\u2019t be right', 'cancel reasons that can\u2019t be right'), rec.cancel);
    mk('Status', pl(rec.status.length, 'subscription still Active but carrying a cancel date or reason', 'subscriptions still Active but carrying a cancel date or reason'), rec.status);
    mk('Contract', pl((rec.contract || []).length, 'initial appointment scheduled with no signed agreement', 'initial appointments scheduled with no signed agreement'), rec.contract || []);
    mk('Duplicates', pl(rec.dupes.length, 'active subscription duplicated on the same customer', 'active subscriptions duplicated on the same customer (same service twice)'), rec.dupes);
    mk('Seller', pl(rec.seller.length, 'active subscription with no Sold By rep', 'active subscriptions with no Sold By rep'), rec.seller);
    // Same rule as the Auditing task (per Isaac, Oct 13): serviced cancels the retention book counts — never-serviced,
    // 3-day reversals, one-time and deleted customers left out — so both tabs show one number.
    let _nr = rec.noReason;
    try { const T = typeof auditSubTasks === 'function' ? perfT('exc:auditSubTasks', () => auditSubTasks()).find(t => t.tag === 'No reason') : null;
      if (T && T.rows) { const ids = new Set(subs.map(r => String(r.subscription_id))); _nr = T.rows.filter(r => ids.has(String(r.subscription_id))); } } catch (e) { /* fall back */ }
    mk('No reason', pl(_nr.length, 'serviced cancel with no cancel reason', 'serviced cancels with no cancel reason'), _nr);
    // Renewals coded wrong (per Isaac, Nov 2 — step 8 of Attrition Steps, surfaced here so they get fixed):
    //  · closed with a Renewal reason but the customer never renewed (no later plan) — fix the reason, or enter the renewal;
    //  · a renewal happened (Renewal-source plan, or a renewal sold under another source) but the plan before it
    //    was closed with another reason, is still open, or doesn't exist — fix the old plan's reason / source.
    try {
      const R = perfT('exc:renewals', () => refMemo('renewalFixes', [subs, state.reportingCancelConfig, state._compExtras], 300000, () => {
        const rec = (typeof reportingServiceRecurringMap === 'function') ? reportingServiceRecurringMap() : null;
        // The customer did renew when a renewal plan of theirs was sold from 45 days before this close to 60 days after
        // (the renewal link's own window), even if that renewal is linked to another of their plans (per Isaac, Dec 15
        // 2026, #88893: two plans closed as a renewal the same day, one new plan signed; the second close was listed
        // as "never renewed").
        const _renBy = new Map(); for (const x of subs) { if (x.customer_id == null || !x.sold_date) continue; if (!(x.is_renewal_cont || (typeof reportingSourceClass === 'function' && reportingSourceClass(x.subscription_source) === 'renewal'))) continue; (_renBy.get(String(x.customer_id)) || _renBy.set(String(x.customer_id), []).get(String(x.customer_id))).push(Date.parse(String(x.sold_date).slice(0, 10))); }
        const _custRenewedNear = (r) => { const c = Date.parse(String(r.subscription_date_canceled).slice(0, 10)), L = _renBy.get(String(r.customer_id)); return !!(L && !isNaN(c) && L.some(t => t - c >= -45 * 86400000 && t - c <= 60 * 86400000)); };
        const never = subs.filter(r => r.subscription_date_canceled && (!rec || rec.get(r.subscription)) && crmReasonIs('renewal', String(reportingCancelReasonOf(r) || '')) && !_renewalLinked(r) && !_custRenewedNear(r))
          .map(r => ({ ...r, _flagReason: 'Closed ' + String(r.subscription_date_canceled).slice(0, 10) + ' as \u201c' + String(reportingCancelReasonOf(r) || '').trim() + '\u201d but the customer has no later plan \u2014 fix the reason, or enter the renewal' }));
        let wrong = (typeof retenRenewalsEnteredWrong === 'function') ? retenRenewalsEnteredWrong(subs) : [];
        // Renewal source has its own task (per Isaac, Nov 19 audit review) — its customers aren't listed here too.
        if (typeof renewalMisSourcedRows === 'function') { const ms = new Set(renewalMisSourcedRows(subs).map(r => String(r.customer_id))); wrong = wrong.filter(r => !ms.has(String(r.customer_id))); }
        return { never, wrong };
      }));
      mk('Renewal · not renewed', pl(R.never.length, 'plan closed as a renewal whose customer never renewed', 'plans closed as a renewal whose customer never renewed'), R.never);
      mk('Renewal · not coded', pl(R.wrong.length, 'renewal whose old plan wasn\u2019t closed as a renewal (or sold under the wrong source)', 'renewals whose old plan wasn\u2019t closed as a renewal (or sold under the wrong source)'), R.wrong);
    } catch (e) { /* renewal checks are best-effort */ }
  }
  // Marketing to-dos (per Isaac, Oct 9 — both live under Needs attention now): lead flow gaps and CRM ZIP fixes.
  // Review opens the detail table right inside this card.
  if (_adm) {
    const det = (k) => () => { state._excDetail = state._excDetail === k ? null : k; mountApp(); };
    // Lead flow is a table on the Marketing Dashboard now, not an audit task (per Isaac, Dec 15 2026); mktgLeadFlowCard.
    if (false) try { const F = typeof mktgLeadFlowTask === 'function' ? perfT('exc:leadFlow', () => mktgLeadFlowTask({ info: true })) : null;
      if (F && F.n) items.push({ sev: 'red', tag: 'Lead flow', count: F.n, text: F.text + '. Check the form or integration that sends these leads in.', action: state._excDetail === 'flow' ? 'Hide' : 'Review', onClick: det('flow') }); } catch (e) { /* noop */ }
    // Sales with no GHL lead (per Isaac, Nov 2): every lead should come through GoHighLevel, so an Office Staff sale
    // in the last 30 days whose phone / email never showed up as a GHL opportunity is a capture gap to run down.
    try {
      if (state._ghl === undefined && typeof ghlLoadLeads === 'function') ghlLoadLeads();
      const G = state._ghl;
      if (G && Array.isArray(G.opps) && G.opps.length && subs.length && typeof mktgNoGhlLeadSales === 'function') {
        const N = perfT('exc:noGhlLead', () => refMemo('noGhlLead', [subs, G.opps], 300000, () => mktgNoGhlLeadSales(subs, G.opps, d30)));
        if (N.length) items.push({ sev: 'amber', tag: 'No GHL lead', count: N.length,
          text: 'sale' + (N.length === 1 ? '' : 's') + ' in the last 30 days with no GoHighLevel lead behind ' + (N.length === 1 ? 'it' : 'them') + ' (' + fmt.usd0(N.reduce((t, r) => t + (Number(r.subscription_contract_value) || 0), 0)) + ' contracted) \u2014 find how the lead got in without GHL',
          action: 'Review', onClick: () => mkpOpenNoLead('No GHL lead \u00b7 last 30 days', N) });
      }
    } catch (e) { /* best-effort */ }
    // Sellify subscriptions belong to Anna Williams (per Isaac, Nov 7): the feed lands with no Sold By, so every
    // table that needs a rep drops them. Flag any Sellify sub (pending/serviced) not credited to her — fix in FieldRoutes.
    try {
      const SELLIFY_REP = 'anna williams';
      const sig = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
      const want = sig(SELLIFY_REP);
      const S = perfT('exc:sellify', () => refMemo('sellifyRep', [subs], 300000, () => subs.filter(r => /^sellify$/i.test(String(r.subscription_source || '').trim())
        && (/^(pending|completed)$/i.test(String(r.initial_status || '').trim()) || (Number(r.subscription_completed_services) || 0) > 0 || !!r.initial_serviced_date)   // the Sales Leaderboard's Pending / Serviced gate
        && sig(r.sold_by) !== want)));
      // Off (per Isaac, Dec 15 2026: "for this sellify ai step, you can get rid of it. We arent using sellify any longer").
      if (false && S.length) items.push({ sev: 'amber', tag: 'Sellify', count: S.length,
        text: 'Sellify subscription' + (S.length === 1 ? '' : 's') + ' not credited to Anna Williams (' + S.filter(r => !String(r.sold_by || '').trim()).length + ' with no rep) — set Sold By in FieldRoutes',
        action: 'Review', onClick: () => mkpOpenNoLead('Sellify \u00b7 set Sold By to Anna Williams', S) });
    } catch (e) { /* best-effort */ }
    try { const Z = typeof mktgZipFixTask === 'function' ? perfT('exc:zipFix', () => mktgZipFixTask({ info: true })) : null;
      if (Z && Z.n) items.push({ sev: 'amber', tag: 'ZIP', count: Z.n, text: 'active account' + (Z.n === 1 ? '' : 's') + ' coded to another office than its ZIP’s market, or with no valid ZIP — fix in FieldRoutes', action: state._excDetail === 'zipfix' ? 'Hide' : 'Review', onClick: det('zipfix') }); } catch (e) { /* noop */ }
  }
  return items;
}

// ── CRM reconciliation checks (per Isaac, Sep 2026) ───────────────────
// What he looks for every Monday, computed off the reporting snapshot:
//  Location — a customer whose state isn't one of the branch's home states
//    (home = any state holding at least 1% of the branch's customers, min
//    25 accounts, so Charleston keeps SC+GA and Myrtle Beach SC+NC) or a
//    blank state. (A blank county only ever shows on accounts that never
//    started, so it isn't flagged; country isn't in the export yet.)
//  Source — Technicians must be "Upsell - Service Pro"; Sales Reps must be
//    "Door to Door" or "Upsell - Termite Pro"; Office Staff must NOT be
//    "Door to Door", "N/A" or blank (the defaults reps forget to change).
//    Accounts whose seller type FieldRoutes doesn't know are skipped.
//  Cancellation — "Sold, Not Started (No Initial)" on an account whose
//    initial was completed (or that has completed services), and the
//    retired "Expired Subscription" reason.
// Rows come back as copies with _flagReason so the standard drill shows it.
//  Status — subscription still Active in FieldRoutes but carrying a cancel
//    date or reason (the status never flipped).
//  Duplicates — one customer with the same service Active twice.
//  Seller — Active subscription with no Sold By rep.
//  No reason — cancelled (Frozen) with no cancel reason at all.
//  ZIP — the ZIP's state (first three digits) disagrees with the customer's
//    state; rides in the Location list.
const CRM_ZIP_STATE = { AL: [350, 369], AK: [995, 999], AZ: [850, 865], AR: [716, 729], CA: [900, 961], CO: [800, 816], CT: [60, 69], DE: [197, 199], DC: [200, 205], FL: [320, 349], GA: [300, 319], HI: [967, 968], ID: [832, 838], IL: [600, 629], IN: [460, 479], IA: [500, 528], KS: [660, 679], KY: [400, 427], LA: [700, 714], ME: [39, 49], MD: [206, 219], MA: [10, 27], MI: [480, 499], MN: [550, 567], MS: [386, 397], MO: [630, 658], MT: [590, 599], NE: [680, 693], NV: [889, 898], NH: [30, 38], NJ: [70, 89], NM: [870, 884], NY: [100, 149], NC: [270, 289], ND: [580, 588], OH: [430, 459], OK: [730, 749], OR: [970, 979], PA: [150, 196], RI: [28, 29], SC: [290, 299], SD: [570, 577], TN: [370, 385], TX: [750, 799], UT: [840, 847], VT: [50, 59], VA: [220, 246], WA: [980, 994], WV: [247, 268], WI: [530, 549], WY: [820, 831] };
function crmZipState(zip) { const m = /^(\d{3})\d{2}/.exec(String(zip || '').trim()); if (!m) return null; const p = Number(m[1]); for (const k in CRM_ZIP_STATE) { const [a, b] = CRM_ZIP_STATE[k]; if (p >= a && p <= b) return k; } return null; }
function crmReconciliationChecks(subs) {
  const out = { location: [], source: [], cancel: [], status: [], dupes: [], seller: [], noReason: [], contract: [] };
  const isActive = (r) => /^\s*active\s*$/i.test(String(r.subscription_status || ''));
  const dupKey = new Map();
  const flag = (r, why) => Object.assign({}, r, { _flagReason: why });
  const newest = (a, b) => String(b.sold_date || '').localeCompare(String(a.sold_date || ''));
  // Home states per branch.
  const byOff = new Map();
  for (const r of subs) { const o = (r.office_name || '').trim(); if (!o) continue; const st = String(r.state || '').trim().toUpperCase(); const m = byOff.get(o) || (byOff.set(o, { n: 0, st: {} }), byOff.get(o)); m.n++; if (st) m.st[st] = (m.st[st] || 0) + 1; }
  const home = new Map();
  for (const [o, m] of byOff) home.set(o, new Set(Object.entries(m.st).filter(([, n]) => n >= 25 && n / m.n >= 0.01).map(([k]) => k)));
  const TYPE = (r) => crmSellerRole(r.sold_by_type);   // 'sales_rep' | 'office_staff' | 'technician' | null (src/12-crm-vocab.js)
  const SRC = (r) => String(r.subscription_source || '').trim();
  const initialDone = (r) => /completed/i.test(String(r.initial_status || '')) || (Number(r.subscription_completed_services) || 0) > 0;
  for (const r of subs) {
    const o = (r.office_name || '').trim();
    // Location
    const st = String(r.state || '').trim().toUpperCase();
    const hs = home.get(o);
    const zs = crmZipState(r.zip_code);
    // Scope (per Isaac, Nov 19 audit review): Location and Source list active accounts and anything cancelled in the
    // last 90 days — fixing a years-old frozen account changes nothing anyone acts on.
    const _cx = Date.parse(String(r.subscription_date_canceled || '').slice(0, 10));
    const live = isActive(r) || (!isNaN(_cx) && Date.now() - _cx <= 90 * 86400000);
    if (!live) { /* out of scope for Location / Source */ }
    else if (!st) out.location.push(flag(r, 'No state on the customer' + (zs ? ' \u2014 ZIP ' + r.zip_code + ' is ' + zs : '')));
    else if (hs && hs.size && !hs.has(st)) out.location.push(flag(r, st + ' is not a ' + o + ' state (' + [...hs].join('/') + ')' + (zs && zs !== st ? ' \u2014 ZIP ' + r.zip_code + ' is ' + zs : '')));
    else if (zs && zs !== st) out.location.push(flag(r, 'ZIP ' + r.zip_code + ' is a ' + zs + ' ZIP but the state says ' + st));
    // Status / duplicates / seller / no reason
    const cxlDate = String(r.subscription_date_canceled || '').trim();
    const cxlReason = String(r.subscription_cancellation_reason || '').trim();
    // (No "Active but has a cancel reason / date" check any more — per Isaac, Oct 12: those are reactivated,
    // renewed or still-open subs, and an active sub is active. Reinstated subs already drop the old cancel date
    // at load, so they never count as churn.)
    if (isActive(r)) { const k = String(r.customer_id) + '|' + String(r.subscription || '').trim().toLowerCase(); (dupKey.get(k) || dupKey.set(k, []).get(k)).push(r); }
    // Seller (per Isaac, Oct 13): only a sub with NO Sold By at all. A blank name with a rep id is a rep who has left —
    // FieldRoutes dropped them from the employee list (3,287 active subs) — and that sale is still theirs; nothing to fix.
    if (isActive(r) && !String(r.sold_by || '').trim() && /^(|0|-\d+)$/.test(String(r.sold_by_id == null ? '' : r.sold_by_id).trim())) out.seller.push(flag(r, 'Active with no Sold By'));
    if (!isActive(r) && cxlDate && !cxlReason) out.noReason.push(flag(r, 'Cancelled ' + cxlDate + ' with no reason'));
    // Contract (per Isaac, Nov 7): an initial on the books with NO signed agreement — "we do NOT want scheduled
    // appointments without signed contracts". Active recurring plans sold this year; one-time services exempt.
    if (isActive(r) && /^pending$/i.test(String(r.initial_status || '').trim()) && String(r.contract_state || 'none') !== 'signed'
        && !/one[\s-]?time/i.test(String(r.subscription || '')) && String(r.sold_date || '').slice(0, 4) === String(new Date().getFullYear()))
      out.contract.push(flag(r, 'Initial scheduled, agreement ' + (String(r.contract_state) === 'sent' ? 'sent but not signed' : 'never sent') + ' \u2014 get it signed or pull the appointment'));
    // Source
    const t = TYPE(r), src = SRC(r);
    if (!live) { /* out of scope for Source */ }
    else if (t === 'technician') { if (!crmSourceIs('tech_upsell', src)) out.source.push(flag(r, 'Technician sale sourced "' + (src || 'blank') + '" \u2014 should be a technician-upsell source')); }
    else if (t === 'sales_rep') { if (!crmSourceIs('d2d', src) && !crmSourceIs('termite_upsell', src)) out.source.push(flag(r, 'Sales Rep sale sourced "' + (src || 'blank') + '" \u2014 should be a door-to-door or termite-upsell source')); }
    else if (t === 'office_staff') { if (crmSourceIs('d2d', src) || crmSourceIs('unset', src)) out.source.push(flag(r, 'Office Staff sale left on the default source "' + (src || 'blank') + '"')); }
    // Cancellation
    const reason = (typeof reportingSubHasCancel !== 'function' || reportingSubHasCancel(r)) ? String(r.subscription_cancellation_reason || '').trim() : '';   // an Active plan with no cancel date has no reason in force (reportingSubHasCancel)
    // Mis-keyed cancel reasons, against RevHawk's save entry (per Isaac, Dec 15 2026: "lets utilize revhawk to track mis
    // keyed cancellation reasons"). The Loyalty rep records the reason the customer gave on the save call; the plan is
    // then closed in FieldRoutes with a reason keyed by hand. Flagged: a plan cancelled in the last 120 days whose
    // save call was within 30 days before the cancel (to a day after) and whose FieldRoutes reason is blank,
    // Unspecified, or different. Not flagged: a plan closed as a Renewal (it was saved into a new plan), and a save
    // entry with no reason. Neither side is taken as right; the row shows both for whoever reviews it.
    // RevHawk, Dec 15: of 316 such cancels in 60 days, 171 agree, 76 differ, 18 are Unspecified in FieldRoutes.
    { const sr = String(r.save_reason || '').trim(), sc = String(r.save_called || '').slice(0, 10), dc = String(r.subscription_date_canceled || '').slice(0, 10);
      if (sr && sc && dc && reportingSubHasCancel(r)) { const gap = (Date.parse(dc) - Date.parse(sc)) / 86400000, age = (Date.now() - Date.parse(dc)) / 86400000;
        const tidy = (v) => String(v || '').toLowerCase().replace(/[.\s]+$/, '').replace(/\s+/g, ' ').trim(), fr = tidy(reason);
        // "Delinquent Account (Collections)" is set by a trigger rule in FieldRoutes, not keyed by a person, and it replaces
        // whatever was keyed before (per Isaac, Dec 15 2026: "that one probably supercedes anything else"). Not a mis-key.
        if (gap >= -1 && gap <= 30 && age <= 120 && fr !== tidy(sr) && !/^renewal/.test(fr) && !/^delinquent account/.test(fr))
          out.cancel.push(flag(r, (!fr || fr === 'unspecified' ? 'Save call and FieldRoutes disagree: no cancel reason in FieldRoutes' : 'Save call and FieldRoutes disagree: FieldRoutes says \u201c' + reason + '\u201d') + ', the save entry of ' + sc + ' says \u201c' + sr + '\u201d')); } }
    if (/sold,?\s*not\s*started/i.test(reason) && initialDone(r)) out.cancel.push(flag(r, 'Sold, Not Started but the initial was completed' + ((Number(r.subscription_completed_services) || 0) > 0 ? ' (' + r.subscription_completed_services + ' service' + (Number(r.subscription_completed_services) === 1 ? '' : 's') + ')' : '')));
    else if (/expired\s*subscription/i.test(reason)) out.cancel.push(flag(r, '"Expired Subscription" is a retired cancel reason'));
    // 3-day ROR is a Sales Rep contract right (per Isaac, Nov 7): an office-staff or technician sale coded ROR — or
    // cancelled inside the window with any other reason — is a real cancel that needs its proper reason in FieldRoutes.
    else if (cxlDate && String(r.sold_by_type || '').trim() && String(r.sold_by_type || '').trim() !== 'Sales Rep') {
      const rorCoded = typeof _rorReasonHit === 'function' && _rorReasonHit(reason);
      const dIn = r.sold_date ? (new Date(cxlDate) - new Date(r.sold_date)) / 86400000 : -1;
      const win = typeof crmRorWindowDays === 'function' ? crmRorWindowDays() : 3;
      if (rorCoded) out.cancel.push(flag(r, String(r.sold_by_type).trim() + ' sale coded as a 3-day ROR — only Sales Rep contracts have one; re-code the reason'));
      else if (dIn >= 0 && dIn <= win && !reason) out.cancel.push(flag(r, String(r.sold_by_type).trim() + ' sale cancelled ' + Math.round(dIn) + ' day' + (Math.round(dIn) === 1 ? '' : 's') + ' after the sale with no reason — not an ROR; code the real reason'));
    }
    // The other way round (per Isaac, Nov 7): a Sales Rep cancel inside the window IS a 3-day ROR whatever was typed —
    // those get re-coded TO the ROR reason so the CRM says what the app already counts.
    else if (cxlDate && r.sold_date && String(r.sold_by_type || '').trim() === 'Sales Rep' && !(typeof _rorReasonHit === 'function' && _rorReasonHit(reason))) {
      const dIn = (new Date(cxlDate) - new Date(r.sold_date)) / 86400000;
      const win = typeof crmRorWindowDays === 'function' ? crmRorWindowDays() : 3;
      // "Sold Not Started" inside the window is accepted as-is (per Isaac, Nov 19 audit review) — it says what
      // happened and the app already counts it as the ROR.
      if (dIn >= 0 && dIn <= win && !/sold,?\s*not\s*started/i.test(reason)) out.cancel.push(flag(r, 'Sales Rep cancel ' + Math.round(dIn) + ' day' + (Math.round(dIn) === 1 ? '' : 's') + ' after the sale coded "' + (reason || 'no reason') + '" — re-code to 3 Day ROR'));
    }
    // One-time plans always close as "One Time Service" (per Isaac, Nov 7); a recurring plan never does.
    if (cxlDate && typeof reportingServiceLifecycleMap === 'function') {
      const lc = reportingServiceLifecycleMap().get(String(r.subscription || '').trim());
      const otsReason = /\b(one[\s-]?time|ots)\b/i.test(reason);
      // A one-time job that never happened, closed Sold Not Started, is right as it is (per Isaac, Nov 19 audit review).
      if (lc === 'onetime' && !otsReason && /sold,?\s*not\s*started/i.test(reason) && !initialDone(r)) { /* accepted */ }
      else if (lc === 'onetime' && !otsReason) out.cancel.push(flag(r, 'One-time plan closed as "' + (reason || 'no reason') + '" — re-code to One Time Service'));
      else if (lc === 'recurring' && otsReason) out.cancel.push(flag(r, 'Recurring plan closed as One Time Service — code the real reason'));
    }
  }
  // Duplicates (per Isaac, Sep 30 — #53790): name each subscription ID and
  // its state. A copy that never got an appointment or a service is almost
  // always a subscription DELETED in FieldRoutes that the RevHawk mirror
  // still carries as Active (it won't be on the customer card) — say so,
  // and only list that ghost, not the real subscription.
  const _ghost = (r) => !initialDone(r) && !/pending/i.test(String(r.initial_status || ''));
  for (const [, rs] of dupKey) {
    if (rs.length < 2) continue;
    const ghosts = rs.filter(_ghost), real = rs.filter(r => !_ghost(r));
    const desc = (r) => '#' + (r.subscription_id || '?') + ' (sold ' + String(r.sold_date || '').slice(0, 10) + ', initial ' + (r.initial_status || '—') + ')';
    if (ghosts.length && real.length) ghosts.forEach(r => out.dupes.push(flag(r, String(r.subscription || '') + ' ' + desc(r) + ' never got an appointment and sits beside the real ' + real.map(desc).join(', ') + ' — most likely deleted in FieldRoutes but still Active in the data feed. Not on the customer card? Nothing to fix in FieldRoutes; it drops out once the feed catches up.')));
    // One row per ACCOUNT, not per copy (per Isaac, Nov 16 — "technically 2 accounts that need to be fixed even
    // though it's 4 subscriptions"): the newest copy carries the flag and names every copy.
    else { const nw = rs.slice().sort(newest)[0]; out.dupes.push(flag(nw, String(nw.subscription || '') + ' is Active ' + rs.length + '\u00d7 on customer ' + nw.customer_id + ': ' + rs.map(desc).join(' · ') + ' — cancel or merge the extra one in FieldRoutes')); }
  }
  for (const k in out) out[k].sort(newest);
  // One row per subscription on the Cancellation list (per Isaac, Dec 15 2026: no account twice). A plan caught by two
  // cancel rules keeps the first, which is the save-entry disagreement when there is one.
  { const seenC = new Set(); out.cancel = out.cancel.filter(r => { const k = String(r.subscription_id != null ? r.subscription_id : 'c' + r.customer_id); if (seenC.has(k)) return false; seenC.add(k); return true; }); }
  return out;
}

// The card. Collapsed to one line by default (per the product constraint —
// it must not push the dashboard down); tap to expand. Remembers the
// choice for the session.
function exceptionFeedCard() {
  const scope = exceptionFeedScope();
  if (!scope) return null;
  let items, _rvDone = [];
  try { items = exceptionFeedItems(scope); } catch (e) { console.warn('exception feed', e); return null; }
  if (items == null) return el('div', { class: 'card overflow-hidden' }, el('div', { class: 'w-full flex items-center gap-2 px-4 py-2.5' },
    el('span', { class: 'inline-block rounded-full', style: { width: '8px', height: '8px', background: 'var(--border-2)' } }),
    el('span', { class: 'text-[11px] uppercase tracking-widest font-bold' }, 'Needs attention'), el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'checking…')));
  // Check-offs (per Isaac, Oct 15): a ticked item stays off until something new shows up in it.
  if (typeof rvApply === 'function') { items.forEach(i => { i.rvKey = i.rvKey || 'att:' + i.tag; }); const R = rvApply(items); items = R.active; _rvDone = R.done; }
  const open = state._excOpen === true;
  const reds = items.filter(i => i.sev === 'red').length;
  const head = el('button', { class: 'w-full flex items-center gap-2 px-4 py-2.5 text-left', onclick: () => { state._excOpen = !open; mountApp(); } },
    el('span', { class: 'inline-block rounded-full', style: { width: '8px', height: '8px', background: !items.length ? 'var(--ok)' : reds ? '#DC2626' : '#A9441F' } }),
    el('span', { class: 'text-[11px] uppercase tracking-widest font-bold' }, 'Needs attention'),
    el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, !items.length ? 'Nothing flagged — data feeds are healthy and the CRM checks (location, source, cancel reason) are clean.' : items.length + ' item' + (items.length === 1 ? '' : 's') + (open ? '' : ' · ' + items.slice(0, 2).map(i => i.tag).join(', ') + (items.length > 2 ? '…' : ''))),
    el('span', { class: 'ml-auto text-[11px]', style: { color: 'var(--text-muted)' } }, open ? '▴' : '▾'));
  // Numbered rows with the count out front (per Isaac): "3 · Cancellation · 364 · …".
  const rows = open && items.length ? el('div', { class: 'border-t', style: { borderColor: 'var(--border)' } }, ...items.map((i, idx) => el('div', { class: 'flex items-center gap-3 px-4 py-2 border-t text-xs', style: { borderColor: 'var(--border)' } },
    typeof rvBox === 'function' ? rvBox(i) : null,
    el('span', { class: 'text-[10px] font-bold tabular-nums shrink-0', style: { color: 'var(--text-subtle)', width: '18px', textAlign: 'right' } }, String(idx + 1) + '.'),
    el('span', { class: 'text-[9px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded shrink-0', style: { background: i.sev === 'red' ? 'rgba(220,38,38,.12)' : 'rgba(169,68,31,.14)', color: i.sev === 'red' ? '#DC2626' : '#A9441F', minWidth: '58px', textAlign: 'center' } }, i.tag),
    i.count != null ? el('span', { class: 'text-sm font-black tabular-nums shrink-0', style: { minWidth: '52px', textAlign: 'right', color: i.sev === 'red' ? '#DC2626' : 'var(--text)' } }, Number(i.count).toLocaleString()) : null,
    el('span', { class: 'flex-1 min-w-0', style: { overflowWrap: 'anywhere' } }, i.text),
    el('button', { class: 'text-[11px] font-bold whitespace-nowrap shrink-0', style: { color: 'var(--accent)' }, onclick: i.onClick }, i.action + ' →')))) : null;
  const detail = open && state._excDetail ? (() => { try { return state._excDetail === 'flow' ? mktgLeadFlowTask({ embed: true }) : state._excDetail === 'zipfix' ? mktgZipFixTask({ embed: true }) : null; } catch (e) { return null; } })() : null;
  return el('div', { class: 'card overflow-hidden' }, head, rows, detail, open && typeof rvDoneLine === 'function' ? rvDoneLine(_rvDone) : null);
}

// ── Rep "today" strip (AUDIT P3-4) ────────────────────────────────────────
// One thin row of chips above a rep's landing page: what's actionable for
// THEM today — competitions running now, sales the auditor bounced back,
// open shifts up for grabs. Nothing to show → nothing rendered.
function repTodayStrip() {
  const me = state.profile; if (!me) return null;
  const r = me.role;
  if (isAdminRole(r) || (typeof isAuditorRole === 'function' && isAuditorRole(r))) return null;
  const grp = (typeof repTypeGroup === 'function') ? repTypeGroup(me) : 'd2d';
  const chips = [];
  const go = (view, patch) => () => { Object.assign(state, patch || {}); state.view = view; try { history.replaceState(null, '', VIEW_TO_HASH[view] || '#' + view); } catch (e) { /* noop */ } mountApp(); };
  const fmtD = fmt.dateMed;
  // Competitions running now for my rep type.
  try {
    const want = grp === 'office' ? 'Office Staff' : grp === 'tech' ? 'Technicians' : 'Sales Reps';
    const sc = compScheduleStore();
    for (const c of compScheduleList()) {
      if (((sc[c.id] && sc[c.id].group) || c.group) !== want) continue;
      const occ = compRunningNow(c.id); if (!occ) continue;
      const name = (sc[c.id] && sc[c.id].name) || c.name;
      const daysLeft = Math.max(0, Math.round((occ.end - new Date().setHours(12, 0, 0, 0)) / 86400000));
      chips.push({ icon: '🏆', text: name + ' · ' + (daysLeft === 0 ? 'ends today' : daysLeft === 1 ? 'ends tomorrow' : 'ends ' + fmtD(occ.end)), onClick: go('nrla', { _compsLanding: false, _compsTabSel: c.id, _compsRepTypeTab: want }) });
    }
  } catch (e) { /* schedule not loaded yet */ }
  // Sales bounced back by the auditor (below minimums / NSF) — mine only.
  try {
    const mine = (state.mySales || []).filter(s => s.rep_id === me.id && (s.audit_status === 'below_minimums' || s.audit_status === 'nsf') && !s.payroll_processed_at);
    if (mine.length) chips.push({ icon: '⚠️', text: mine.length + ' sale' + (mine.length === 1 ? '' : 's') + ' need' + (mine.length === 1 ? 's' : '') + ' a fix (' + [...new Set(mine.map(s => s.audit_status === 'nsf' ? 'NSF' : 'below minimums'))].join(', ') + ')', onClick: go(grp === 'tech' ? 'tech_sales' : grp === 'd2d' ? 'd2d_sales' : 'sales', { _salesQueueFilter: 'upfront' }) });
  } catch (e) { /* noop */ }
  // Open shifts up for grabs (inside sales calendar).
  if (grp === 'office') {
    try {
      const open = (state.shiftSwapRequests || []).filter(x => typeof isOpenReq === 'function' && isOpenReq(x) && x.from_rep_id !== me.id);
      if (open.length) chips.push({ icon: '📅', text: open.length + ' open shift' + (open.length === 1 ? '' : 's') + ' up for grabs', onClick: go('calendar') });
    } catch (e) { /* noop */ }
  }
  if (!chips.length) return null;
  return el('div', { class: 'flex items-center gap-2 flex-wrap' },
    el('span', { class: 'text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, 'Today'),
    ...chips.map(c => el('button', {
      class: 'rounded-full border px-3 py-1 text-[11px] font-semibold transition hover:brightness-95 text-left',
      style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', maxWidth: '100%' },
      onclick: c.onClick,
    }, c.icon + ' ' + c.text + ' →')));
}

// ── Save-attempt loop (AUDIT P3-5) ────────────────────────────────────────
// Off the Daily Pulse churn list: log who called a cancelled account and
// what happened. Rows live in public.save_attempts (append-only; see
// migrations/20260920_save_attempts.sql). Cached per session by customer #.
const SAVE_OUTCOMES = [['saved', 'Saved'], ['callback', 'Call back'], ['no_answer', 'No answer'], ['declined', 'Declined'], ['other', 'Other']];
function saveAttemptsFor(customerIds) {
  // Returns a Map customer_id → [attempts…] from the cache; kicks a fetch
  // for ids not yet loaded and re-renders via the callback when it lands.
  state._saveAttempts = state._saveAttempts || new Map();
  const ids = [...new Set(customerIds.map(String).filter(Boolean))];
  const missing = ids.filter(id => !state._saveAttempts.has(id));
  const out = new Map(ids.map(id => [id, state._saveAttempts.get(id) || []]));
  if (missing.length && typeof supabase !== 'undefined' && supabase && !(typeof DEMO !== 'undefined' && DEMO)) {
    missing.forEach(id => state._saveAttempts.set(id, []));   // mark in flight
    const chunks = []; for (let i = 0; i < missing.length; i += 200) chunks.push(missing.slice(i, i + 200));
    Promise.all(chunks.map(c => supabase.from('save_attempts').select('*').in('customer_id', c).order('attempted_at', { ascending: false })))
      .then(results => {
        let any = false;
        for (const { data, error } of results) {
          if (error) { console.warn('save attempts load failed:', error.message); continue; }
          for (const row of (data || [])) { const k = String(row.customer_id); state._saveAttempts.set(k, [...(state._saveAttempts.get(k) || []), row]); any = true; }
        }
        if (any && typeof state._saveAttemptsOnLoad === 'function') state._saveAttemptsOnLoad();
      });
  }
  return out;
}
function saveAttemptChip(customerId) {
  const list = (state._saveAttempts && state._saveAttempts.get(String(customerId))) || [];
  if (!list.length) return null;
  const last = list[0];
  const lbl = (SAVE_OUTCOMES.find(([v]) => v === last.outcome) || [])[1] || last.outcome;
  const who = ((state.allProfiles || []).find(p => p.id === last.attempted_by) || {}).full_name || '';
  const saved = last.outcome === 'saved';
  return el('span', { class: 'inline-block text-[9px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap', style: { background: saved ? 'rgba(95,108,91,.14)' : 'var(--card-2)', color: saved ? 'var(--ok)' : 'var(--text-muted)' },
    title: list.length + ' attempt' + (list.length === 1 ? '' : 's') + (who ? ' · last by ' + who : '') + (last.note ? ' · ' + last.note : '') }, lbl + (list.length > 1 ? ' ×' + list.length : ''));
}
function openSaveAttemptModal(r, onDone) {
  const _openedAt = performance.now(); let _done = false;
  if (typeof trackModal === 'function') trackModal('save_attempt', 'open');
  const overlay = el('div', { class: 'modal-overlay' });
  const _close = () => { overlay.remove(); if (!_done && typeof trackModal === 'function') { _done = true; trackModal('save_attempt', 'dismiss', _openedAt); } };
  overlay.addEventListener('click', (e) => { if (e.target === overlay) _close(); });
  const name = [(r.first_name || '').trim(), (r.last_name || '').trim()].filter(Boolean).join(' ') || ('Customer #' + r.customer_id);
  const prior = (state._saveAttempts && state._saveAttempts.get(String(r.customer_id))) || [];
  let outcome = 'callback';
  const noteEl = el('textarea', { class: 'w-full rounded-lg border px-2.5 py-1.5 text-xs', rows: '3', placeholder: 'What happened on the call? (optional)', style: { borderColor: 'var(--border-2)', background: 'var(--card)' } });
  const pills = el('div', { class: 'flex gap-1.5 flex-wrap' });
  const drawPills = () => pills.replaceChildren(...SAVE_OUTCOMES.map(([v, l]) => el('button', {
    class: 'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
    style: v === outcome ? { background: 'var(--text)', color: 'var(--bg)', borderColor: 'var(--text)' } : { borderColor: 'var(--border-2)' },
    onclick: () => { outcome = v; drawPills(); } }, l)));
  drawPills();
  const submit = async () => {
    const row = { customer_id: String(r.customer_id || ''), subscription_id: r.subscription_id != null ? String(r.subscription_id) : null, office_name: (r.office_name || '').trim() || null,
      cancel_date: String(r.subscription_date_canceled || '').slice(0, 10) || null, outcome, note: noteEl.value.trim() || null, attempted_by: state.profile?.id };
    if (!row.customer_id) { toast('No customer # on this row', 'error'); return; }
    if (typeof supabase === 'undefined' || !supabase || (typeof DEMO !== 'undefined' && DEMO)) { toast('Not connected — attempt not saved', 'error'); return; }
    const { data, error } = await supabase.from('save_attempts').insert(row).select().maybeSingle();
    if (error) { toast('Could not save: ' + error.message, 'error'); return; }
    state._saveAttempts = state._saveAttempts || new Map();
    state._saveAttempts.set(row.customer_id, [data || { ...row, attempted_at: new Date().toISOString() }, ...prior]);
    overlay.remove();
    if (!_done && typeof trackModal === 'function') { _done = true; trackModal('save_attempt', 'done', _openedAt); }
    toast('Save attempt logged', 'success');
    if (typeof onDone === 'function') onDone();
  };
  const fmtWhen = (iso) => { try { return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); } catch (e) { return ''; } };
  overlay.append(el('div', { class: 'card p-5 flex flex-col gap-3', style: { width: 'min(460px, 94vw)', maxHeight: '88vh', overflowY: 'auto', overflowX: 'hidden' } },
    el('div', { class: 'flex items-start justify-between gap-3' },
      el('div', {}, el('div', { class: 'text-[9px] uppercase tracking-widest', style: { color: 'var(--text-subtle)' } }, 'Save attempt'),
        el('div', { class: 'text-base font-black' }, name),
        el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, [String(r.subscription || '').trim(), (r.office_name || '').trim(), r.customer_id ? '#' + r.customer_id : ''].filter(Boolean).join(' · '))),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: _close }, '×')),
    (typeof reportingCancelReasonOf === 'function' && reportingCancelReasonOf(r)) ? el('div', { class: 'text-xs' }, el('span', { style: { color: 'var(--text-muted)' } }, 'Cancel reason: '), reportingCancelReasonOf(r)) : null,
    el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Outcome'),
    pills, noteEl,
    el('button', { class: 'rounded-lg px-3 py-2 text-xs font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: submit }, 'Log attempt'),
    prior.length ? el('div', { class: 'border-t pt-2 flex flex-col gap-1', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Earlier attempts'),
      ...prior.map(a => el('div', { class: 'text-[11px]', style: { overflowWrap: 'anywhere' } },
        el('b', {}, (SAVE_OUTCOMES.find(([v]) => v === a.outcome) || [])[1] || a.outcome), ' · ' + fmtWhen(a.attempted_at) + ' · ' + (((state.allProfiles || []).find(p => p.id === a.attempted_by) || {}).full_name || 'someone') + (a.note ? ' — ' + a.note : '')))) : null));
  document.body.append(overlay);
}
