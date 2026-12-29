// ┌─ src/76-reporting-view.js ─────────────────────────────────────────────────────
// │ Reporting shell: sub-tabs, methodology bar, error guard, view dispatch.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
function viewReporting() {
  if (typeof canOpenReporting === 'function' && !canOpenReporting()) return el('div', { class: 'card p-6 text-sm', style: { color: 'var(--text-muted)' } }, 'Reporting is not open to this account.');
  const _adminHere = isAdminRole(state.profile?.role);
  if (!_adminHere && !canOpenReporting()) {
    return el('div', { class: 'card p-6 text-center text-sm text-muted-' }, 'Reporting is an admin-only tab.');
  }
  // Granted Retention only (the Lifecycle Manager, per Isaac Dec 4): whatever tab was asked for, they are on Retention.
  if (reportingRetentionOnly()) state.reportingSubTab = 'waterfall';
  if (!state.reportingSubTab || state.reportingSubTab === 'ops') state.reportingSubTab = 'overview';   // Operations hidden (per Isaac, Nov 18)
  // A non-admin granted Reporting (Settings → Permissions) gets the read-only
  // tabs; Marketing / P&L (spend, QuickBooks) and Configurations / Uploads stay admin.
  if (!_adminHere && (devSampleData() ? ['config', 'uploads'] : ['marketing', 'putis', 'config', 'uploads']).includes(state.reportingSubTab)) state.reportingSubTab = 'overview';

  // Lazy-load subscription rows for the active snapshot on first visit.
  // Re-checks on each render in case the user just switched snapshots.
  const activeId = state.reportingActiveUploadId;
  if (activeId && state.reportingSubscriptionsLoadedFor !== activeId) {
    if (typeof reportingShowLastSnapshot === 'function') reportingShowLastSnapshot();   // the previous sync at once, while the newest downloads
    loadReportingSubscriptions(activeId).then(rows => {
      // Snapshot may have changed under us while the request was in flight.
      if (state.reportingActiveUploadId !== activeId) return;
      if (rows == null) return;        // aborted/superseded load — keep what we have
      state.reportingSubscriptions = rows;
      state.reportingSubscriptionsLoadedFor = activeId;
      _refreshRepTypeMap();
      mountApp();
    });
  }

  // Marketing has its own data source (marketing.html), so it doesn't use the
  // reporting snapshot top bar — only the sub-tab nav above it.
  const isMarketing = state.reportingSubTab === 'marketing';

  // A sub-tab that throws must not blank the whole Reporting view (Carson hit
  // this on Retention). Render it in a guard: the other tabs stay usable, the
  // error is shown with a one-click reset of that tab's saved state, and it
  // still posts to the admin error feed.
  const _guarded = (build) => {
    try { return build(); }
    catch (e) {
      console.error('[reporting] sub-tab render failed', state.reportingSubTab, e);
      try { _reportClientError('reporting/' + state.reportingSubTab + ': ' + (e && e.message), e && e.stack); } catch (_) {}
      return el('div', { class: 'card p-8 flex flex-col items-center gap-3 text-center' },
        el('div', { class: 'text-sm font-bold' }, 'This tab hit an error'),
        el('div', { class: 'text-xs text-muted-' }, String((e && e.message) || e).slice(0, 200)),
        el('div', { class: 'flex items-center gap-2' },
          el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: () => {
            // Clear this tab's remembered filters / what-ifs and re-render.
            try { ['_retenWhatIf', '_retenMemo', '_putisSort', '_putisPctCols', '_yoyAxisCap', '_yoyHideYtd'].forEach(k => { delete state[k]; }); } catch (_) {}
            state._salesFilters = state._salesFilters || {};
            mountApp();
          } }, 'Reset this tab'),
          el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => location.reload() }, 'Reload app')));
    }
  };
  return el('div', { class: 'flex flex-col gap-4' },
    // (Active Snapshot bar retired — per Isaac; the header stamp already says when the data synced.)
    reportingSubTabs(),
    // Attribution is real for a developer (FieldRoutes + GoHighLevel only — no QuickBooks in it), so no sample ribbon there.
    (['marketing', 'putis', 'is'].includes(state.reportingSubTab) && !(state.reportingSubTab === 'marketing' && state._mktSub === 'providers' && state._mktProvView === 'recon')) ? devSampleBanner() : null,
    reportingMethodologyBar(),
    _guarded(() => perfT('reporting:' + state.reportingSubTab + (isMarketing ? ':' + (state._mktSub || '') : ''), () =>
    isMarketing                            ? reportingMarketingPnl() :
    state.reportingSubTab === 'is'         ? reportingMarketingPnl() :
    // Reporting → Configuration retired (settings audit, Sep 30): every
    // setting it held lives in ONE place now — Settings.
    state.reportingSubTab === 'config'     ? el('div', { class: 'card p-6 flex flex-col gap-3 items-start' },
        el('div', { class: 'text-sm font-bold' }, 'Reporting settings moved to Settings'),
        el('div', { class: 'text-xs text-muted-' }, 'Service types, cancel reasons, CRM vocabulary and Indicators are under Settings → Configurations; lead sources, ad accounts, GoHighLevel and marketing targets under Settings → Marketing & lead sources.'),
        el('div', { class: 'flex gap-2 flex-wrap' },
          ...[['config', 'Configurations'], ['marketing', 'Marketing & lead sources'], ['data', 'Connections']].map(([k, l]) => el('button', { class: 'rounded-lg border px-3 text-[12px] font-semibold', style: { borderColor: 'var(--border-2)', minHeight: '40px' }, onclick: () => { state.view = 'admin'; state.adminSection = k; mountApp(); } }, l + ' →')))) :
    state.reportingSubTab === 'uploads'    ? reportingUploadsPanel() :
    state.reportingSubTab === 'putis'      ? reportingPutis() :
    state.reportingSubTab === 'market'     ? reportingOverview() :   // Market Watch tab dropped (Dec 17 2026); an old saved tab lands on Overview

    state.reportingSubTab === 'geographic' ? reportingGeographic() :
    state.reportingSubTab === 'waterfall'  ? reportingWaterfall() :
    state.reportingSubTab === 'collections' ? reportingCollectionsView() :
    // 'services' retired as a top tab; 'health'/'nextbest' fold into
    // Retention — legacy persisted values land there too.
    (state.reportingSubTab === 'health' || state.reportingSubTab === 'nextbest' || state.reportingSubTab === 'services') ? reportingWaterfall() :
    state.reportingSubTab === 'auditing'   ? reportingAuditingTab() :   // Audits · Account Integrity sub-tabs (per Isaac, Oct 27)
    state.reportingSubTab === 'ops'        ? reportingOpsHub() :
                                              reportingOverview())),
  );
}

// The active snapshot's metadata row (filename / date / row count), or null.
function reportingActiveSnapshotMeta() {
  return (state.reportingUploads || []).find(x => x.id === state.reportingActiveUploadId) || null;
}

// Thin "how reporting is calculated" bar shown on every report sub-tab, plus a
// Details popup. Both read the live config so the disclaimer is always honest
// about what's being excluded/how recurring + attrition are defined.
function reportingMethodologyBar() {
  const tab = state.reportingSubTab;
  if (tab === 'config' || tab === 'uploads') return null; // settings, not a report

  const u = reportingActiveSnapshotMeta();
  const svc = state.reportingServiceConfig || [];
  const hidden  = svc.filter(c => c.is_hidden).length;
  const srcExcl = (state.reportingSourceConfig || []).filter(c => c.included === false).length;
  const reaExcl = (state.reportingCancelConfig || []).filter(c => c.counts_attrition === false).length;

  // The banner itself is retired — its full contents live in the modal,
  // opened by the ⓘ button in the filter row below. (hidden/srcExcl/reaExcl
  // are still computed above so this function's callers stay stable.)
  void u; void hidden; void srcExcl; void reaExcl;
  return null;
}

// Compact ⓘ that opens the methodology modal (replaces the old banner).
function reportingMethodologyInfoBtn() {
  const tab = state.reportingSubTab;
  if (tab === 'config' || tab === 'uploads') return null;
  return el('button', {
    class: 'inline-flex items-center justify-center rounded-full text-xs font-bold cursor-pointer shrink-0 transition hover:brightness-95',
    style: { width: '26px', height: '26px', background: 'var(--accent)', color: 'var(--accent-text)', alignSelf: 'flex-end', marginBottom: '4px' },
    title: 'How these numbers are calculated — snapshot, exclusions, recurring & attrition definitions',
    onclick: () => openReportingMethodologyModal(tab),
  }, 'ⓘ');
}

function openReportingMethodologyModal(tab) {
  const u   = reportingActiveSnapshotMeta();
  const svc = state.reportingServiceConfig || [];
  const lc  = reportingServiceLifecycleMap();
  const hidden   = svc.filter(c => c.is_hidden).map(c => c.service_name).sort();
  const retired  = [...lc.entries()].filter(([, v]) => v === 'retired').map(([n]) => n).sort();
  const srcExcl  = (state.reportingSourceConfig || []).filter(c => c.included === false).map(c => c.source).sort();
  const reaExcl  = (state.reportingCancelConfig || []).filter(c => c.counts_attrition === false).map(c => c.reason).sort();

  const overlay = el('div', { class: 'modal-overlay' });
  const closeKey = (e) => { if (e.key === 'Escape') { overlay.remove(); document.removeEventListener('keydown', closeKey); } };
  document.addEventListener('keydown', closeKey);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) { overlay.remove(); document.removeEventListener('keydown', closeKey); } });

  const list = (arr) => arr.length
    ? el('span', { style: { color: 'var(--text)' } }, arr.join(', '))
    : el('span', { style: { color: 'var(--text-subtle)' } }, 'none');

  const section = (title, ...body) => el('div', { class: 'mb-3' },
    el('div', { class: 'text-[11px] uppercase tracking-widest font-bold mb-1', style: { color: 'var(--accent)' } }, title),
    el('div', { class: 'text-[13px] leading-relaxed', style: { color: 'var(--text-muted)' } }, ...body),
  );

  const tabNotes = {
    overview:   'Headline cards + donuts cover every visible sub in scope. Active = status Active with no cancel date. ARR sums Annual Recurring Value over active recurring subs.',
    geographic: 'Map + tables use recurring subs only (one-time excluded) — the same set and rules as the Overview cards, so totals tie. Attrition = real cancels ÷ recurring subs; rates need 10+ subs in an area before they show. Retention = 1 − attrition.',
    reps:       'Per-rep counts use every visible sub in scope (sold_by). Active and ARV use the same Active + recurring rules as Overview.',
    waterfall:  'Population: recurring service types only (per the Lifecycle config), serviced subs only (retention starts at first service), after Hidden-service and excluded-source filters, office rules, and the Retention-population rules from Configurations (renewal subs, $0 payers, and frozen-\u22641-service subs are excluded by default \u2014 the workbook\u2019s manual Steps 4\u20136). Each cell = subs of that row still active at that year\u2019s end: started on/before Dec 31 and not cancelled by then. Cancels with a reason excluded from attrition count as RETAINED, and the 3-day-ROR setting matches the Overview tab. Subscription/ARR rows are initial-service-year cohorts (all-time; the time range doesn\u2019t apply). Contract Length / Rep default to BOOK SIZE per year-end — new sales enter columns as they start — and the Cohort picker locks those rows to one start-year and follows it, a true retention curve. Rep mode shows the top 15 reps by sub count, attributed by Sold By. Colors grade each cell against the cohort size (cohort views) or the row\u2019s best year (book-size view). Each cell shows the count plus its share of the cohort still active, and hovering shows the step attrition vs the prior year (1 \u2212 survivors \u00f7 prior-year survivors). Contract Length groups to 12/18/24 months plus Other (odd or legacy lengths pending CRM cleanup); the Blended Attrition table compares each year\u2019s beginning-of-year book (existing cohorts only) to those SAME subs at year-end \u2014 new sales during the year never enter, and ARR mode measures it in dollars.',
    is:         'Inside Sales is a sold-date P&L: new revenue is committed-sold (auto-pay) subs by the month sold. It honors excluded Sources but, being sold-revenue, not the lifecycle/hidden/cancel rules.',
  };

  const card = el('div', {
    class: 'card w-full max-w-2xl my-8 overflow-hidden flex flex-col',
    style: { maxHeight: 'calc(100vh - 64px)' },
  },
    el('div', { class: 'flex items-start justify-between p-6 pb-3' },
      el('div', {},
        el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Reporting Methodology'),
        el('h2', { class: 'text-xl font-bold mt-0.5' }, 'How this report is calculated'),
      ),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' }, onclick: () => { overlay.remove(); document.removeEventListener('keydown', closeKey); } }, '×'),
    ),
    el('div', { class: 'overflow-auto px-6 pb-6', style: { borderTop: '1px solid var(--border)' } },
      el('div', { class: 'pt-4' },
        section('Data source',
          u ? ('All numbers come from your active snapshot — ' + (u.filename || 'upload') + ', ' + (u.row_count || 0).toLocaleString()
                + ' subscriptions' + (u.uploaded_at ? ', uploaded ' + new Date(u.uploaded_at).toLocaleDateString() : '') + '.')
            : 'No active snapshot loaded.'),
        section('Recurring vs one-time',
          'Decided per service by its Lifecycle in Configurations. Recurring counts toward ARR, churn and retention; One-time and Retired do not. "Auto" infers recurring from revenue (any Annual Recurring Value > $0).'),
        section('Active & attrition',
          'Active = status Active with no cancellation date. A cancellation counts as attrition only if the sub is recurring AND its reason is not excluded below. (Excluded reasons are real cancels that you\'ve decided aren\'t true churn.)'),
        section('Excluded from all reporting',
          el('div', {}, 'Hidden services (', list(hidden), ')'),
          el('div', { class: 'mt-0.5' }, 'Excluded sources (', list(srcExcl), ')')),
        section('Excluded from attrition only',
          el('div', {}, 'Cancel reasons (', list(reaExcl), ')'),
          el('div', { class: 'mt-0.5' }, 'Retired services flagged for cleanup (', list(retired), ')')),
        tabNotes[tab] && section('This tab', tabNotes[tab]),
        el('div', { class: 'text-[11px] mt-2', style: { color: 'var(--text-subtle)' } },
          'Change any of these in the Configurations sub-tab.'),
      ),
    ),
  );
  overlay.append(card);
  document.body.append(overlay);
}

function reportingTopBar() {
  const uploads = state.reportingUploads || [];
  const activeId = state.reportingActiveUploadId;
  const active = uploads.find(u => u.id === activeId);

  // Total subscription count in the active snapshot — always the full row
  // count, independent of any date/office filters elsewhere. Snapshots now
  // come from the RevHawk sync (↻ in the top bar), so there's no upload button.
  const meta = active
    ? el('div', { class: 'text-xs text-muted-' },
        el('b', { style: { color: 'var(--text)' } }, (active.row_count || 0).toLocaleString() + ' total subscriptions'),
        ' · synced ' + timeAgo(active.uploaded_at))
    : el('div', { class: 'text-xs text-muted-' }, 'No snapshot yet — hit the ↻ sync icon in the top bar to pull from RevHawk.');

  return el('div', { class: 'card p-4 flex items-center justify-between gap-4 flex-wrap' },
    el('div', { class: 'flex flex-col gap-1' },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Active Snapshot'),
      meta,
    ),
  );
}

function formatSnapshotLabel(u) {
  const dt = u.uploaded_at ? new Date(u.uploaded_at) : null;
  const date = dt ? dt.toLocaleDateString() : '';
  const name = u.filename || 'snapshot';
  return date + ' — ' + name + ' (' + (u.row_count || 0).toLocaleString() + ' rows)';
}

// ── Service FAMILIES — a subscription name can span several ("Pest Mole
// Mosquito 6"). Used by Next Best Service + Customer Health.
const _SVC_FAMS = [
  ['Termite', /sentricon|termite/i], ['German Roach', /german\s*roach/i],
  ['Mosquito', /mosquito/i], ['Rodent', /rodent/i], ['Mole', /mole/i],
  ['Snake', /snake/i], ['Carpenter Bee', /carpenter\s*bee/i], ['Flea', /flea/i],
];
function svcFamiliesOf(name) {
  const out = [];
  for (const [fam, re] of _SVC_FAMS) if (re.test(String(name || ''))) out.push(fam);
  if (!out.length || /(^|\s)pest(\s|$)/i.test(String(name || ''))) out.unshift('Pest');
  return [...new Set(out)];
}
function _titleCaseWords(s) {
  return String(s == null ? '' : s).split(' ').map(w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w).join(' ');
}
const _custDisplayName = (r) => {
  const n = [r.first_name, r.last_name].filter(Boolean).join(' ').trim();
  return n ? n.split(' ').map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ') : ('#' + r.customer_id);
};
function _reportingCsvDownload(fname, header, rows) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = [header.map(esc).join(',')].concat(rows.map(r => r.map(esc).join(','))).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = fname;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ═══ CUSTOMER HEALTH — churn defense. Scores every ACTIVE customer on the
// known churn drivers (measured on this book) and hands the office a ranked
// save-call list before the cancel happens. ═══
// A phone number with a copy button beside it (per Isaac, Dec 1 — Loyalty reps paste the number into the dialer by
// hand, so it is no longer a tel: link that tries to place the call from the browser). Copies the ten digits only —
// no spaces, dashes or leading 1 — so it drops straight into the dialer.
function phoneCopyEl(phone, cls) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '').replace(/^1(\d{10})$/, '$1');
  const btn = el('button', { type: 'button', title: 'Copy ' + phone, 'aria-label': 'Copy phone number', class: 'rounded px-1 text-[11px] leading-none', style: { border: '1px solid var(--border-2)', background: 'var(--card)', color: 'var(--text-muted)', cursor: 'pointer', height: '18px' },
    onclick: (e) => { e.stopPropagation(); e.preventDefault();
      const ok = () => { btn.textContent = '✓'; btn.style.color = 'var(--ok)'; setTimeout(() => { btn.textContent = '⧉'; btn.style.color = 'var(--text-muted)'; }, 1400); };
      const bad = () => toast('Could not copy — select the number and copy it', 'error');
      try { navigator.clipboard.writeText(digits).then(ok, bad); } catch (err) { bad(); } } }, '⧉');
  return el('span', { class: 'inline-flex items-center gap-1.5 whitespace-nowrap', onclick: (e) => e.stopPropagation() }, el('span', { class: (cls || 'text-[11px] font-bold') + ' tabular-nums', style: { userSelect: 'all' } }, phone), btn);
}
function reportingCustomerHealth() {
  const gate = reportingDataGate();
  if (gate) return gate;
  const { visible } = reportingFilters();
  const office = state.reportingOffice || 'all';
  const rows = reportingFilterByOffice(visible, office);
  const now = new Date();
  const isActive = (r) => (r.subscription_status || '').toLowerCase() === 'active' && !r.subscription_date_canceled;
  const zip5 = (r) => String(r.zip_code || '').trim().slice(0, 5);
  const moSince = (iso) => { const d = new Date(String(iso) + 'T00:00'); return isNaN(d) ? null : (now - d) / 2629800000; };
  const excludedReasons = reportingExcludedCancelReasons();
  const counted = (r) => r.subscription_date_canceled && reportingCancelCountsByReason(r);

  // Context churn rates — which ZIPs and service families bite hardest.
  const zipStat = new Map(), famStat = new Map();
  let allN = 0, allC = 0;
  rows.forEach(r => {
    const z = zip5(r);
    const zs = zipStat.get(z) || { n: 0, c: 0 }; zs.n++; if (counted(r)) zs.c++; zipStat.set(z, zs);
    svcFamiliesOf(r.subscription).forEach(f => {
      const fs = famStat.get(f) || { n: 0, c: 0 }; fs.n++; if (counted(r)) fs.c++; famStat.set(f, fs);
    });
    allN++; if (counted(r)) allC++;
  });
  const baseRate = allN ? allC / allN : 0;
  const riskyZip = (z) => { const s = zipStat.get(z); return !!(s && s.n >= 20 && s.c / s.n > baseRate * 1.25); };
  const riskyFam = (f) => { const s = famStat.get(f); return !!(s && s.n >= 100 && s.c / s.n > baseRate * 1.15); };

  // One record per ACTIVE customer.
  const byCust = new Map();
  rows.forEach(r => {
    if (!isActive(r) || !r.customer_id) return;
    let c = byCust.get(r.customer_id);
    if (!c) { c = { id: r.customer_id, name: _custDisplayName(r), office: r.office_name || '—', zip: zip5(r), state: r.state || '', phone: r.phone || '', email: r.email || '', subs: [], arr: 0, fams: new Set(), pastDue: 0, autopay: false, oldest: null, renewal: false }; byCust.set(r.customer_id, c); }
    if (!c.phone && r.phone) c.phone = r.phone;
    c.subs.push(r.subscription);
    c.arr += Number(r.annual_recurring_value) || 0;
    svcFamiliesOf(r.subscription).forEach(f => c.fams.add(f));
    c.pastDue = Math.max(c.pastDue, Number(r.days_past_due) || 0);
    // Completed services on the plan (the initial counts as one) — the check-in list waits for the first treatment after it.
    { const _cs = r.subscription_completed_services != null ? r.subscription_completed_services : r.completed_services;
      if (_cs != null && _cs !== '') { c.hasCount = true; c.treatments = Math.max(c.treatments || 0, Number(_cs) || 0); } }
    { const _ap = String(r.customer_auto_pay || '').trim(); if (_ap && !/^no$/i.test(_ap)) c.autopay = true; }
    const mo = moSince(r.initial_service);
    if (mo != null && (c.oldest == null || mo > c.oldest)) c.oldest = mo;
    // What they paid to start (per Isaac, Dec 8 — "last resorts"): the initial price on the customer's oldest active
    // plan. Renewals ($0 initial by rule) and upsell plans (a second service added later) are not how they were won.
    { const ip = r.initial_price; if (ip != null && ip !== '' && mo != null && !/renew|upsell/i.test(String(r.subscription_source || '')) && (c._ipMo == null || mo > c._ipMo)) { c._ipMo = mo; c.initPrice = Number(ip); } }
    const len = Number(r.agreement_length) || 0;
    if (len > 1 && mo != null && mo >= len - 2 && mo <= len + 1) c.renewal = true;
  });

  const scored = [];
  byCust.forEach(c => {
    let score = 0; const why = []; const flags = {};
    if (c.pastDue >= 60)      { score += 40; why.push(c.pastDue + 'd past due'); flags.pastdue = true; }
    else if (c.pastDue >= 30) { score += 30; why.push(c.pastDue + 'd past due'); flags.pastdue = true; }
    else if (c.pastDue > 0)   { score += 15; why.push(c.pastDue + 'd past due'); flags.pastdue = true; }
    if (!c.autopay)           { score += 15; why.push('no autopay'); flags.apay = true; }
    if (c.fams.size <= 1)     { score += 10; why.push('single service'); flags.single = true; }
    // (Danger-zone tenure retired per Isaac, Oct 28 — the check-in list already covers the first year.)
    // (Renewal window + high-churn service retired per Isaac, Sep 23 — renewals have their own tab.)
    if (riskyZip(c.zip))      { score += 10; why.push('high-churn ZIP'); flags.zip = true; }
    // High-churn service type (back per Isaac, Dec 8, as a Proactive Outreach group — it adds nothing to the score):
    // a service family with 100+ subscriptions that cancels more than 15% above RIDD's average.
    { const rf = [...c.fams].filter(riskyFam); if (rf.length) { flags.fam = true; c.riskFams = rf; } }
    if (c.initPrice != null && isFinite(c.initPrice) && c.initPrice < HEALTH_LOW_INITIAL) flags.lowinit = true;
    // Golden autopay conversion: pays reliably by hand (zero past due, 3+
    // months tenure) but no autopay — the easiest "flip them on" ask.
    // (True "billing method on file" isn't in the CRM export yet.)
    if (flags.apay && c.pastDue === 0 && (c.oldest || 0) >= 3) { flags.apayEasy = true; why.push('pays on time — easy autopay ask'); }
    c.score = Math.min(100, score); c.why = why; c.flags = flags;
    c.bucket = c.score >= 65 ? 'critical' : c.score >= 40 ? 'atrisk' : c.score >= 20 ? 'watch' : 'healthy';
    scored.push(c);
  });
  scored.sort((a, b) => b.score - a.score || String(a.id).localeCompare(String(b.id)));
  // Working list (per Isaac, Oct 28) — the score table stays one click away for managers.
  if (true) return _healthQueueView(scored);   // the score table is retired (per Isaac, Oct 29) — list + board only

  const BUCKETS = [
    // Worst → least: red, rust, orange. Healthy is not a call list (per Isaac, Sep 23).
    ['critical', 'Critical', '#DC2626'], ['atrisk', 'At Risk', '#A9441F'], ['watch', 'Watch', '#DF643A'],
  ];
  const bucketAgg = {};
  BUCKETS.forEach(([k]) => bucketAgg[k] = { n: 0, arr: 0 });
  scored.forEach(c => { if (bucketAgg[c.bucket]) { bucketAgg[c.bucket].n++; bucketAgg[c.bucket].arr += c.arr; } });
  const sel = BUCKETS.some(([k]) => k === state._healthBucket) ? state._healthBucket : 'critical';
  const q = String(state._healthQ || '').toLowerCase();
  const factor = state._healthFactor || 'all';
  const list = scored.filter(c => (sel === 'all' || c.bucket === sel)
    && (factor === 'all' || c.flags[factor])
    && (!q || (c.name + ' ' + c.id + ' ' + c.office).toLowerCase().includes(q)));
  // APay breakout: golden conversions (reliable manual payers) sort first.
  if (factor === 'apay') list.sort((a, b) => (b.flags.apayEasy ? 1 : 0) - (a.flags.apayEasy ? 1 : 0) || b.arr - a.arr);

  const exportBtn = el('button', {
    class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
    style: { background: 'var(--accent)', color: 'var(--accent-text)' },
    title: 'Download the filtered list as a call sheet (CSV)',
    onclick: () => _reportingCsvDownload('customer-health-' + sel + '.csv',
      ['Customer ID', 'Customer', 'Phone', 'Email', 'Office', 'State', 'ZIP', 'Health Score', 'Bucket', 'ARR', 'Services', 'Months Active', 'Past Due Days', 'Auto Pay', 'Pays On Time (No APay)', 'Risk Factors'],
      list.map(c => [c.id, c.name, c.phone, c.email, c.office, c.state, c.zip, c.score, c.bucket, Math.round(c.arr), c.subs.join(' | '), c.oldest != null ? c.oldest.toFixed(1) : '', c.pastDue, c.autopay ? 'Yes' : 'No', c.flags.apayEasy ? 'YES' : '', c.why.join('; ')])),
  }, '⬇ Export call list (' + list.length.toLocaleString() + ')');

  return el('div', { class: 'flex flex-col gap-4' },
    el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-start justify-between gap-3 flex-wrap' },
        el('div', {},
          el('h2', { class: 'text-lg font-bold flex items-center gap-2' }, '❤️‍🩹 Proactive Outreach · health scores',
            el('button', { class: 'rounded-lg border px-2 py-0.5 text-[11px] font-bold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onclick: () => { state._healthTable = false; mountApp(); } }, '☰ Check-in list')),
          el('p', { class: 'text-xs mt-0.5', style: { color: 'var(--text-muted)' } },
            'Every active customer, scored on the churn drivers measured in OUR book — past due balance, no autopay, single service, high-churn ZIP. Call the top of this list before they cancel.')),
        exportBtn),
      el('div', { class: 'grid gap-3 mt-3', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' } },
        ...BUCKETS.map(([k, label, color]) => el('button', {
          class: 'rounded-xl p-3 text-left transition hover:brightness-95 cursor-pointer',
          style: { background: 'var(--card-2)', border: sel === k ? '2px solid ' + color : '2px solid transparent' },
          onclick: () => { state._healthBucket = k; mountApp(); },
        },
          el('div', { class: 'text-[10px] uppercase tracking-widest font-bold', style: { color } }, label),
          el('div', { class: 'text-xl font-black tabular-nums' }, bucketAgg[k].n.toLocaleString()))))),
    el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'p-3 border-b flex flex-col gap-2', style: { borderColor: 'var(--border)' } },
        // Factor breakouts (per Isaac) — one chip per risk driver; the APay
        // chip surfaces the golden "pays on time, just flip autopay on" list.
        (() => {
          const F = [
            ['all', 'All factors'], ['pastdue', '💸 Past due'], ['apay', '💳 No autopay'],
            ['single', '1️⃣ Single service'], ['zip', '📍 High-churn ZIP'],
          ];
          const inBucket = scored.filter(c => (sel === 'all' || c.bucket === sel));
          const cnt = (k) => k === 'all' ? inBucket.length : inBucket.filter(c => c.flags[k]).length;
          return el('div', { class: 'flex items-center gap-1.5 flex-wrap' },
            ...F.map(([k, l]) => el('button', {
              class: 'px-2.5 py-1 rounded-lg text-[11px] font-bold transition hover:brightness-95',
              style: factor === k ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card-2)', color: 'var(--text-muted)' },
              onclick: () => { state._healthFactor = k; mountApp(); },
            }, l + ' · ' + cnt(k).toLocaleString())));
        })(),
        factor === 'apay' && (() => {
          const easy = list.filter(c => c.flags.apayEasy);
          return el('div', { class: 'text-[11px] font-semibold', style: { color: '#DF643A' } },
            '💡 ' + easy.length.toLocaleString() + ' of these pay reliably by hand (zero past due, 3+ months in) — the easiest autopay conversions, sorted to the top. ' +
            fmt.usd0(easy.reduce((a, c) => a + c.arr, 0)) + ' ARR protected if they flip.');
        })(),
        el('input', {
          class: 'w-full rounded-lg border px-2.5 py-1 text-[11px]',
          style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
          placeholder: 'Search name / ID / office…', value: state._healthQ || '',
          onchange: (e) => { if (e.target.value.trim() && typeof trackAction === 'function') trackAction('search:customer_health'); },
          oninput: (e) => { state._healthQ = e.target.value; clearTimeout(state._healthQt); state._healthQt = setTimeout(() => mountApp(), 350); },
        })),
      el('div', { class: 'overflow-x-auto', style: { maxHeight: '560px' } },
        el('table', { class: 'w-full text-xs' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider sticky top-0', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } },
            el('tr', {},
              el('th', { class: 'text-left px-3 py-2 font-semibold' }, 'Score'),
              el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Customer'),
              el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Office'),
              el('th', { class: 'text-right px-2 py-2 font-semibold' }, 'ARR'),
              el('th', { class: 'text-right px-2 py-2 font-semibold' }, 'Tenure'),
              el('th', { class: 'text-left px-3 py-2 font-semibold' }, 'Why'))),
          el('tbody', {},
            ...list.slice(0, 300).map(c => {
              const color = c.bucket === 'critical' ? '#DC2626' : c.bucket === 'atrisk' ? '#A9441F' : c.bucket === 'watch' ? '#A9441F' : '#DF643A';
              return el('tr', { class: 'border-t tabular-nums', style: { borderColor: 'var(--border)' } },
                el('td', { class: 'px-3 py-2 font-black', style: { color } }, c.score),
                el('td', { class: 'px-2 py-2' },
                  el('div', { class: 'font-semibold' }, c.name),
                  el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '#' + c.id + ' · ' + [...c.fams].join(', ')),
                  phoneCopyEl(c.phone)),
                el('td', { class: 'px-2 py-2 whitespace-nowrap' }, _titleCaseWords(c.office)),
                el('td', { class: 'px-2 py-2 text-right font-semibold' }, fmt.usd0(c.arr)),
                el('td', { class: 'px-2 py-2 text-right whitespace-nowrap' }, c.oldest != null ? c.oldest.toFixed(0) + ' mo' : '—'),
                el('td', { class: 'px-3 py-2', style: { color: 'var(--text-muted)' } }, c.why.join(' · ') || '—'));
            }),
            list.length > 300 ? el('tr', {}, el('td', { class: 'px-3 py-3 text-center text-[11px] italic', colspan: 6, style: { color: 'var(--text-subtle)' } }, 'Showing top 300 — export the CSV for all ' + list.length.toLocaleString() + '.')) : null)))));
}

// ═══ CUSTOMER HEALTH CHECK-INS — a working list (per Isaac, Oct 28) ═══
// Not renewals: one proactive "touch base" call per customer inside their first 12 months, where the Customer
// Lifetime curve says cancels happen (the months 2–5 collections cliff is the biggest spike). Customers whose
// contract is ending are left to the Renewals list. Outcomes share renewal_worklog under an 'h:' key (no table
// change): No answer · Callback · No concerns · Resolved concerns · Transferred to Loyalty. Any of the last three
// (or 5 no-answers → 'Unreachable') takes the customer off the list for good.
// Order: callbacks due (by time) → a reservice in the first 2 months → months 0–5 (first bills) → months 6–12;
// inside each, trouble first (no autopay, then single service / high-churn ZIP), then the newest customer. Past-due customers are left to collections.
const HEALTH_DONE_RE = /^(No Concerns|Resolved Concerns|Transferred to Loyalty|Unreachable)/;
const HEALTH_MAX_MO = 12;
const HEALTH_MIN_SERVICES = 2;   // the initial + one regular treatment
const _healthKey = (id) => 'h:' + id;
// Early reservice (server job early-reservice → app_settings.early_reservice, ids only): a reservice inside the
// first 2 months is the clearest early sign of a problem, so it outranks everything else (per Isaac, Oct 28).
// RIDD does not log reservices in FieldRoutes (per Isaac, Dec 8): one is inferred by the outreach-signals job as a
// visit 20 or more days sooner than the plan's frequency. Either list counts.
function _healthEarlyReservice(c) { const id = String(c.id); return !!((state._earlyReservice && state._earlyReservice.has(id)) || (state._outreachSignals && state._outreachSignals.earlyReservice && state._outreachSignals.earlyReservice.has(id))); }
function _healthLoadReservice() {
  if (state._earlyResLoaded) return; state._earlyResLoaded = true;
  if ((typeof DEMO !== 'undefined' && DEMO) || !supabase) return;
  supabase.from('app_settings').select('value').eq('key', 'early_reservice').maybeSingle().then(({ data }) => {
    const ids = data && data.value && Array.isArray(data.value.customer_ids) ? data.value.customer_ids : [];
    state._earlyReservice = new Set(ids.map(String));
    if (ids.length && (state.view === 'loyalty_health' || state.view === 'queues')) mountApp();
  }, () => { /* no list yet — order falls back to the other signals */ });
}
// Hard to Reach on Proactive Outreach starts at 2 call attempts (per Isaac, Dec 4; Renewals stays at RENEWAL_HARD_AT).
const HEALTH_HARD_AT = 2;
// ── How the To call list is ordered: a short list of rules, applied top to bottom (per Isaac, Dec 4: "a button ...
// that shows the template for how calls are being put into this tab. Make them rearrangeable"). Two customers are
// compared on the first rule; only when they tie does the next rule decide. Team leads and admins can reorder the
// rules; the order is shared by everyone and saved in the worklog under 'b:_health_order' (the same kind of row as
// the branch assignments, so the same people can change it).
const HEALTH_ORDER_RULES = [
  { id: 'reservice', label: 'Reservice in the first 2 months', why: 'The clearest early sign of a problem. A reservice is a visit 20 or more days sooner than the plan\u2019s frequency', has: (c) => _healthEarlyReservice(c) },
  { id: 'noautopay', label: 'No autopay', why: 'A missed bill is the most common way a new customer drops', has: (c) => !c.autopay },
  { id: 'single',    label: 'Single service', why: 'Customers with one service leave more often', has: (c) => !!(c.flags && c.flags.single) },
  { id: 'zip',       label: 'High-churn ZIP', why: 'Lives where cancels run high', has: (c) => !!(c.flags && c.flags.zip) },
  { id: 'fam',       label: 'High-churn service type', why: 'On a service type that cancels more than most', has: (c) => !!(c.flags && c.flags.fam) },
  { id: 'newest',    label: 'Newest customer first', why: 'Fewer months with RIDD goes first', cmp: (a, b) => (a.oldest || 0) - (b.oldest || 0) },
];
const HEALTH_ORDER_KEY = 'b:_health_order';
// "Last resort" pricing (per Isaac, Dec 8): a customer won with an initial service under this many dollars.
const HEALTH_LOW_INITIAL = 39;
// Rescheduled / missed visits and repeated failed payments (per Isaac, Dec 8) are not in the reporting snapshot. The
// server job outreach-signals reads them from RevHawk (last 12 months) into app_settings.outreach_signals, ids only.
function _healthLoadSignals() {
  if (state._outreachSigLoaded) return; state._outreachSigLoaded = true;
  if ((typeof DEMO !== 'undefined' && DEMO) || !supabase) return;
  supabase.from('app_settings').select('value').eq('key', 'outreach_signals').maybeSingle().then(({ data }) => {
    const v = (data && data.value) || null; if (!v) return;
    state._outreachSignals = { appts: new Set((Array.isArray(v.appts) ? v.appts : []).map(String)), failPay: new Set((Array.isArray(v.fail_pay) ? v.fail_pay : []).map(String)),
      reservice: new Set((Array.isArray(v.reservice) ? v.reservice : []).map(String)), earlyReservice: new Set((Array.isArray(v.early_reservice) ? v.early_reservice : []).map(String)), pulledAt: v.pulled_at || '' };
    window._riddMutRev = (window._riddMutRev || 0) + 1;
    if (state.view === 'loyalty_health' || state.view === 'queues') mountApp();
  }, () => { /* no lists yet — those two groups stay empty */ });
}
const _healthSig = (k, c) => !!(state._outreachSignals && state._outreachSignals[k] && state._outreachSignals[k].has(String(c.id)));
// ── Who is on the list: groups that can be switched on and off (per Isaac, Dec 8: "have all of these listed, and in
// the who's in the list tab I can toggle on or off the people that get added from that group"). A customer is on
// Proactive Outreach when they pass the rules that always apply (healthBase) AND belong to at least one group that is
// on. "First 12 months" is the list as it was before this, and the only group on to start, so nothing changes until a
// group is switched. The other groups reach customers of any tenure. Saved for everyone in the worklog under
// 'b:_health_groups' (same kind of row, and the same people can change it, as the call order).
const HEALTH_GROUPS = [
  { id: 'first12',   label: 'First ' + HEALTH_MAX_MO + ' months', why: 'Every customer in their first ' + HEALTH_MAX_MO + ' months with RIDD', on: true, has: (c) => c.oldest != null && c.oldest <= HEALTH_MAX_MO },
  { id: 'noautopay', label: 'No autopay', why: 'Any tenure, not on autopay', on: false, has: (c) => !c.autopay },
  { id: 'single',    label: 'Single service', why: 'Any tenure, only one service with RIDD', on: false, has: (c) => !!(c.flags && c.flags.single) },
  { id: 'zip',       label: 'High-churn ZIP', why: 'Any tenure, in a ZIP (20+ subscriptions) that cancels more than 25% above RIDD\u2019s average', on: false, has: (c) => !!(c.flags && c.flags.zip) },
  { id: 'fam',       label: 'High-churn service type', why: 'Any tenure, on a service type (100+ subscriptions) that cancels more than 15% above RIDD\u2019s average', on: false, has: (c) => !!(c.flags && c.flags.fam) },
  { id: 'lowinit',   label: 'Last resort pricing', why: 'Any tenure, started on an initial service under $' + HEALTH_LOW_INITIAL + ' (renewal and upsell plans are not counted)', on: false, has: (c) => !!(c.flags && c.flags.lowinit) },
  { id: 'appts',     label: 'Rescheduled or missed visit', why: 'Any tenure, an appointment rescheduled or a no-show in the last 12 months (includes visits the office moved)', on: false, sig: true, has: (c) => _healthSig('appts', c) },
  { id: 'failpay',   label: 'Failed payments', why: 'Any tenure, a card or bank payment failed in 2 or more separate months of the last 12, and nothing past due now', on: false, sig: true, has: (c) => _healthSig('failPay', c) },
  { id: 'reservice', label: 'Reservice', why: 'Any tenure, a visit in the last 12 months that came 20 or more days sooner than the plan\u2019s normal frequency', on: false, sig: true, has: (c) => _healthSig('reservice', c) },
];
const HEALTH_GROUPS_KEY = 'b:_health_groups';
function healthGroupsOn() {
  let saved = {}; try { saved = JSON.parse(((state._renewalLog || {})[HEALTH_GROUPS_KEY] || {}).notes || '{}') || {}; } catch (e) { saved = {}; }
  const out = {}; HEALTH_GROUPS.forEach(g => { out[g.id] = typeof saved[g.id] === 'boolean' ? saved[g.id] : g.on; }); return out;
}
// Wait for one treatment after the initial (per Isaac, Oct 28 — calling at month 0 is too early): 2+ completed
// services. A book without the service count falls back to a month after the initial.
const _healthTreated = (c) => c.hasCount ? (c.treatments || 0) >= HEALTH_MIN_SERVICES : (c.oldest || 0) >= 1;
// Always applies, whatever the groups: past due is left to collections (per Isaac, Oct 28), a renewal window belongs
// to the Renewals tab, and the customer has had a treatment after the initial.
const healthBase = (c) => c.oldest != null && !c.renewal && !(c.pastDue > 0) && _healthTreated(c);
const healthInScope = (c, on) => healthBase(c) && HEALTH_GROUPS.some(g => on[g.id] && g.has(c));
let _healthCtx = null;   // the scored customers and branch the tab is showing, for the counts on "How this list is built"
function healthOrder() {
  const ids = HEALTH_ORDER_RULES.map(r => r.id);
  let saved = []; try { saved = JSON.parse(((state._renewalLog || {})[HEALTH_ORDER_KEY] || {}).notes || '[]'); } catch (e) { saved = []; }
  const out = (Array.isArray(saved) ? saved : []).filter(id => ids.includes(id));
  // A rule added later lands just above "Newest customer first": that one always picks a winner, so anything under it never decides.
  ids.forEach(id => { if (!out.includes(id)) { const at = out.indexOf('newest'); if (at >= 0 && id !== 'newest') out.splice(at, 0, id); else out.push(id); } });
  return out;
}
function healthOrderCompare(a, b) {
  for (const id of healthOrder()) { const r = HEALTH_ORDER_RULES.find(x => x.id === id); if (!r) continue;
    const d = r.cmp ? r.cmp(a, b) : (r.has(b) ? 1 : 0) - (r.has(a) ? 1 : 0); if (d) return d; }
  return String(a.id).localeCompare(String(b.id));
}
// "How this list is built" (per Isaac, Dec 4): who is put on Proactive Outreach, the order they are called in, and what
// each outcome does. The order rules can be rearranged by a team lead or an admin (drag a rule, or use its arrows);
// everyone else reads it.
function openHealthTemplate() {
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); mountApp(); };
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  const modal = el('div', { class: 'card w-full max-w-xl p-6 my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)' } });
  overlay.append(modal);
  const canEdit = typeof renewalCanAssignBranches === 'function' && renewalCanAssignBranches();
  const muted = { color: 'var(--text-muted)' };
  const lab = (t) => el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mb-1.5', style: muted }, t);
  const li = (t) => el('div', { class: 'flex gap-2 text-xs' }, el('span', { style: muted }, '•'), el('span', {}, t));
  let dragId = null;
  const saveOrder = (order) => { _renewalLogSave(HEALTH_ORDER_KEY, { notes: JSON.stringify(order), result: '' }); render(); };
  const render = () => {
    modal.innerHTML = '';
    const order = healthOrder();
    const move = (id, to) => { const o = order.filter(x => x !== id); o.splice(Math.max(0, Math.min(o.length, to)), 0, id); saveOrder(o); };
    const arrow = (t, tip, off, fn) => el('button', { class: 'rounded-md border text-[11px] font-black', disabled: off ? true : null, title: tip, 'aria-label': tip,
      style: { width: '24px', height: '24px', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', opacity: off ? '.3' : '1' }, onclick: fn }, t);
    modal.append(...[
      el('div', { class: 'flex items-start justify-between gap-4 mb-4' },
        el('h2', { class: 'text-xl font-bold' }, 'How this list is built'),   // (the line under the title is gone, per Isaac Dec 4)
        el('button', { class: 'text-2xl leading-none', style: muted, 'aria-label': 'Close', title: 'Close', onclick: close }, '×')),
      el('div', { class: 'mb-4' }, lab('Who is on it · always'),
        el('div', { class: 'flex flex-col gap-1' },
          li('Active customers who have had at least one treatment after the initial (' + HEALTH_MIN_SERVICES + ' or more completed services).'),
          li('Nothing past due. Past-due accounts are left to collections until the balance clears.'),
          li('Not in their renewal window. Those customers are on the Renewals tab.'),
          li('In the branch picked at the top of the tab.'))),
      (() => { const on = healthGroupsOn(), ctx = _healthCtx || { scored: [], branch: '' };
        const pool = ctx.scored.filter(c => String(c.office) === ctx.branch && healthBase(c));
        const total = pool.filter(c => HEALTH_GROUPS.some(g => on[g.id] && g.has(c))).length;
        const setOn = (id, v) => { const next = Object.assign({}, on); next[id] = v; _renewalLogSave(HEALTH_GROUPS_KEY, { notes: JSON.stringify(next), result: '' }); render(); };
        return el('div', { class: 'mb-4' }, lab('Who is on it · groups' + (canEdit ? ' · switch a group on to add its customers' : '')),
          el('div', { class: 'text-[11px] mb-2', style: muted }, 'A customer is on the list when they are in at least one group that is on. Counts are for ' + (ctx.branch || 'the branch picked') + '.'),
          el('div', { class: 'flex flex-col gap-1.5' }, ...HEALTH_GROUPS.map(g => { const n = pool.filter(c => g.has(c)).length;
            // What this group changes: customers nobody else's group already covers.
            const others = (c) => HEALTH_GROUPS.some(x => x.id !== g.id && on[x.id] && x.has(c)), only = pool.filter(c => g.has(c) && !others(c)).length;
            const sw = el('button', { type: 'button', role: 'switch', 'aria-checked': on[g.id] ? 'true' : 'false', disabled: canEdit ? null : true, title: canEdit ? (on[g.id] ? 'Take ' + g.label + ' off the list' : 'Add ' + g.label + ' to the list') : 'A team lead or an admin can change this',
              'data-health-group': g.id, class: 'shrink-0 rounded-full', style: { width: '34px', height: '20px', padding: '2px', background: on[g.id] ? 'var(--accent)' : 'var(--border-2)', cursor: canEdit ? 'pointer' : 'default', transition: 'background .15s' },
              onclick: canEdit ? () => setOn(g.id, !on[g.id]) : null },
              el('span', { style: { display: 'block', width: '16px', height: '16px', borderRadius: '999px', background: '#fff', transform: on[g.id] ? 'translateX(14px)' : 'none', transition: 'transform .15s' } }));
            return el('div', { class: 'flex items-center gap-2.5 rounded-lg border px-2.5 py-2', style: { borderColor: 'var(--border-2)', background: 'var(--card)', opacity: on[g.id] ? '1' : '.75' } }, sw,
              el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-xs font-bold' }, g.label), el('div', { class: 'text-[10px]', style: muted }, g.why + (g.sig && !state._outreachSignals ? ' · no data yet: this fills in once the outreach-signals sync has run' : ''))),
              el('div', { class: 'text-right shrink-0' }, el('div', { class: 'text-xs font-black tabular-nums' }, n.toLocaleString()),
                el('div', { class: 'text-[10px] tabular-nums', style: muted }, on[g.id] ? (only ? only.toLocaleString() + ' only here' : 'all in another group') : (only ? '+' + only.toLocaleString() + ' if on' : 'adds nobody new')))); })),
          el('div', { class: 'text-[11px] mt-2 font-semibold', 'data-health-total': '1' }, 'On the list now: ' + total.toLocaleString() + ' customer' + (total === 1 ? '' : 's') + (ctx.branch ? ' in ' + ctx.branch : '') + (total ? '' : '. Every group is off, so the list is empty.'))); })(),
      el('div', { class: 'mb-4' }, lab('Who gets called first' + (canEdit ? ' · drag a rule or use its arrows to reorder' : '')),
        el('div', { class: 'text-[11px] mb-2', style: muted }, 'Rules are applied top to bottom: two customers are compared on the first rule, and the next rule only decides when they tie.'),
        el('div', { class: 'flex flex-col gap-1.5' }, ...order.map((id, i) => { const r = HEALTH_ORDER_RULES.find(x => x.id === id);
          const row = el('div', { class: 'flex items-center gap-2.5 rounded-lg border px-2.5 py-2', draggable: canEdit ? 'true' : null, style: { borderColor: 'var(--border-2)', background: 'var(--card)', cursor: canEdit ? 'grab' : 'default' },
            ondragstart: canEdit ? (e) => { dragId = id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', id); } catch (er) { /* ignore */ } row.style.opacity = '.5'; } : null,
            ondragend: canEdit ? () => { row.style.opacity = '1'; dragId = null; } : null,
            ondragover: canEdit ? (e) => { e.preventDefault(); row.style.outline = '2px solid var(--accent)'; } : null,
            ondragleave: canEdit ? () => { row.style.outline = ''; } : null,
            ondrop: canEdit ? (e) => { e.preventDefault(); row.style.outline = ''; if (dragId && dragId !== id) move(dragId, i); } : null },
            el('span', { class: 'text-[12px] font-black tabular-nums', style: { width: '16px', color: 'var(--text-muted)' } }, String(i + 1)),
            el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-xs font-bold' }, r.label), el('div', { class: 'text-[10px]', style: muted }, r.why)),
            canEdit ? el('span', { class: 'inline-flex gap-1 shrink-0' }, arrow('↑', 'Move ' + r.label + ' up', i === 0, () => move(id, i - 1)), arrow('↓', 'Move ' + r.label + ' down', i === order.length - 1, () => move(id, i + 1))) : null);
          return row; })),
        el('div', { class: 'text-[11px] mt-2', style: muted }, 'Always the same, whatever the order above: a card tried in the last 2 days waits at the bottom of To call, and a follow-up that has come due is at the top of Needs follow up.')),
      el('div', {}, lab('What each outcome does'),
        el('div', { class: 'flex flex-col gap-1' },
          li('No answer: one more call attempt, bottom of To call for 2 days, then back up. Tick "Left a voicemail" when you leave one.'),
          li(HEALTH_HARD_AT + ' call attempts: the card moves to Hard to Reach, and returns to To call with a clean count 3 months after its last try.'),
          li(RENEWAL_NOANSWER_MAX + ' no-answers: unreachable, off the list for good.'),
          li('Follow Up: pick the day, time and who calls; the card waits in Needs follow up.'),
          li('No concerns, Resolved concerns, Transferred to Loyalty: checked in, done.'))),
      el('div', { class: 'flex justify-end mt-4' }, el('button', { class: 'rounded-lg px-3 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: close }, 'Done'))].filter(Boolean));
  };
  render();
  document.body.append(overlay);
}

// ── Results boards for the Loyalty tab (per Isaac, Dec 4): what the calls on Proactive Outreach and on Renewals have
// produced. Everything is counted from the shared worklog (one row per customer, holding its latest outcome, its call
// attempts and who touched it last) and from the synced FieldRoutes subscriptions. Two limits, said on the sheet too:
//   · the worklog keeps a customer's LATEST state, not a history, so a window ("this month") is "last touched then";
//   · there is no "called vs not called" comparison. Customers who were called had to still be here to be called, so
//     a straight comparison would flatter the calls. That needs a hold-out group to be done fairly.
function _fieldRoutesCancelReasons() {
  const rows = state.reportingSubscriptions || [];
  if (_fieldRoutesCancelReasons._src !== rows) { const n = new Map();
    for (const r of rows) { const t = String((r && r.subscription_cancellation_reason) || '').trim(); if (t) n.set(t, (n.get(t) || 0) + 1); }
    _fieldRoutesCancelReasons._src = rows; _fieldRoutesCancelReasons._v = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(x => x[0]); }
  return _fieldRoutesCancelReasons._v;
}
function _loyaltyCustIndex() {
  const rows = state.reportingSubscriptions || [];
  if (_loyaltyCustIndex._src === rows) return _loyaltyCustIndex._v;
  const M = new Map(), RS = /^renewal\s*-/i;
  for (const r of rows) { if (!r || r.customer_id == null) continue; const k = String(r.customer_id);
    let c = M.get(k); if (!c) { c = { office: r.office_name || '', active: false, renewed: false, renewArr: 0 }; M.set(k, c); }
    const on = String(r.subscription_status || '').toLowerCase() === 'active' && !r.subscription_date_canceled;
    if (on) { c.active = true; if (!c.office && r.office_name) c.office = r.office_name;
      if (RS.test(String(r.subscription_source || ''))) { c.renewed = true; c.renewArr += Number(r.annual_recurring_value) || 0; } } }
  _loyaltyCustIndex._src = rows; _loyaltyCustIndex._v = M; return M;
}
function openLoyaltyResults(kind, branch) {
  const overlay = el('div', { class: 'modal-overlay' });
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  const modal = el('div', { class: 'card w-full max-w-2xl p-6 my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)' } });
  overlay.append(modal);
  const muted = { color: 'var(--text-muted)' };
  const isHealth = kind === 'health';
  let win = 'month', scope = branch ? 'branch' : 'all';
  const WINS = [['month', 'This month'], ['last', 'Last month'], ['90', 'Last 90 days'], ['all', 'All time']];
  const render = () => {
    modal.innerHTML = '';
    const now = new Date(), ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const from = win === 'month' ? ymd(new Date(now.getFullYear(), now.getMonth(), 1)) : win === 'last' ? ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)) : win === '90' ? ymd(new Date(now.getTime() - 90 * 86400000)) : '0000-00-00';
    const to = win === 'last' ? ymd(new Date(now.getFullYear(), now.getMonth(), 1)) : '9999-99-99';
    const IDX = _loyaltyCustIndex(), LOG = state._renewalLog || {};
    const rows = [];
    for (const k of Object.keys(LOG)) { const g = LOG[k]; if (!g || k.slice(0, 2) === 'b:' || k.slice(0, 2) === 's:') continue;
      const h = k.slice(0, 2) === 'h:'; if (h !== isHealth) continue;
      const id = h ? k.slice(2) : k, c = IDX.get(String(id)) || null;
      if (scope === 'branch' && branch && String((c && c.office) || '') !== String(branch)) continue;
      const day = String(g.last_attempt_at || g.updated_at || '').slice(0, 10);
      if (!day || day < from || day >= to) continue;
      rows.push({ id, g, c, r: String(g.result || ''), n: Number(g.attempts) || 0, day, who: String(g.worked_by || '').trim() || 'Unknown' }); }
    const cnt = (f) => rows.filter(f).length, pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 + '%' : '—');
    const tile = (label, value, sub, color) => el('div', { class: 'rounded-lg border px-3 py-2', style: { borderColor: 'var(--border)', background: 'var(--card)' } },
      el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: muted }, label),
      el('div', { class: 'text-xl font-black tabular-nums', style: color ? { color } : {} }, value),
      sub ? el('div', { class: 'text-[10px]', style: muted }, sub) : null);
    const lab = (t) => el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mb-1.5 mt-4', style: muted }, t);
    const table = (heads, lines) => el('div', { class: 'rounded-lg border overflow-hidden', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'grid gap-2 px-3 py-1.5 text-[9px] uppercase tracking-wider font-semibold', style: Object.assign({ gridTemplateColumns: 'minmax(0, 1.6fr) ' + heads.slice(1).map(() => 'minmax(0, 1fr)').join(' '), background: 'var(--card-2)' }, muted) }, ...heads.map((h, i) => el('div', { class: i ? 'text-right' : '' }, h))),
      ...lines.map(L => el('div', { class: 'grid gap-2 px-3 py-1.5 text-xs border-t', style: { gridTemplateColumns: 'minmax(0, 1.6fr) ' + heads.slice(1).map(() => 'minmax(0, 1fr)').join(' '), borderColor: 'var(--border)' } }, ...L.map((v, i) => el('div', { class: i ? 'text-right tabular-nums' : 'font-semibold truncate' }, String(v))))),
      !lines.length ? el('div', { class: 'px-3 py-3 text-[11px] border-t', style: Object.assign({ borderColor: 'var(--border)' }, muted) }, 'Nothing logged in this window.') : null);
    const called = cnt(x => x.n > 0);
    const byRep = (cols) => { const R = new Map(); rows.forEach(x => { if (!x.n) return; const o = R.get(x.who) || { who: x.who, v: cols.map(() => 0) }; cols.forEach((f, i) => { if (f(x)) o.v[i]++; }); R.set(x.who, o); });
      return [...R.values()].sort((a, b) => b.v[0] - a.v[0] || a.who.localeCompare(b.who)).map(o => [o.who, ...o.v]); };
    const kids = [
      el('div', { class: 'flex items-start justify-between gap-4 mb-3' },
        el('h2', { class: 'text-xl font-bold' }, (isHealth ? 'Proactive Outreach' : 'Renewals') + ' results'),   // (the line under the title is gone, per Isaac Dec 4)
        el('button', { class: 'text-2xl leading-none', style: muted, 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×')),
      el('div', { class: 'flex items-center gap-2 flex-wrap mb-3' },
        el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', 'aria-label': 'Window', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => { win = e.target.value; render(); } }, ...WINS.map(([k, l]) => el('option', { value: k, selected: win === k }, l))),
        branch ? el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', 'aria-label': 'Branch', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => { scope = e.target.value; render(); } },
          el('option', { value: 'branch', selected: scope === 'branch' }, _titleCaseWords(branch)), el('option', { value: 'all', selected: scope === 'all' }, 'All branches')) : null)];
    if (isHealth) {
      const DONE = /^(No Concerns|Resolved Concerns|Transferred to Loyalty)/, done = rows.filter(x => DONE.test(x.r)), still = done.filter(x => x.c && x.c.active).length;
      const reasons = new Map(); rows.forEach(x => { if (!/^Resolved Concerns/.test(x.r)) return; const t = x.r.split(' · ')[1] || 'No reason picked'; reasons.set(t, (reasons.get(t) || 0) + 1); });
      const vm = (x) => /Voicemail left/.test(String(x.g.notes || ''));
      kids.push(
        el('div', { class: 'grid gap-2', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' } },
          tile('Customers called', called.toLocaleString(), rows.reduce((a, x) => a + x.n, 0).toLocaleString() + ' call attempts'),
          tile('Checked in', done.length.toLocaleString(), pct(done.length, called) + ' of those called', 'var(--ok)'),
          tile('Still with us', still.toLocaleString(), pct(still, done.length) + ' of those checked in are active today'),
          tile('Not reached yet', cnt(x => x.n > 0 && !DONE.test(x.r) && !/^Callback/.test(x.r)).toLocaleString(), cnt(x => /^Unreachable/.test(x.r)) + ' unreachable'),
          tile('Follow-ups open', cnt(x => /^Callback/.test(x.r)).toLocaleString())),
        lab('How the check-ins went'),
        table(['Outcome', 'Customers'], [['No concerns', cnt(x => /^No Concerns/.test(x.r))], ['Resolved concerns', cnt(x => /^Resolved Concerns/.test(x.r))], ['Transferred to Loyalty', cnt(x => /^Transferred to Loyalty/.test(x.r))]]),
        lab('Resolved concerns, by FieldRoutes cancellation reason'),
        table(['Reason', 'Customers'], [...reasons.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => [t, n])),
        lab('By rep (whoever touched the customer last)'),
        table(['Rep', 'Called', 'Checked in', 'Voicemails'], byRep([() => true, (x) => DONE.test(x.r), vm])));
    } else {
      const marked = rows.filter(x => /^(Renewed|Resigned)$/.test(x.r)), conf = marked.filter(x => x.c && x.c.renewed), ni = cnt(x => /^Not Interested/.test(x.r));
      const arr = conf.reduce((a, x) => a + (x.c.renewArr || 0), 0);
      kids.push(
        el('div', { class: 'grid gap-2', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' } },
          tile('Customers called', called.toLocaleString(), rows.reduce((a, x) => a + x.n, 0).toLocaleString() + ' call attempts'),
          tile('Renewed', conf.length.toLocaleString(), 'confirmed in FieldRoutes · ' + (marked.length - conf.length) + ' still awaiting', 'var(--ok)'),
          tile('ARR renewed', fmt.usd0(arr), 'the confirmed renewals’ plans'),
          tile('Not interested', ni.toLocaleString(), cnt(x => /no answer x/.test(x.r)) + ' of them from ' + RENEWAL_NOANSWER_MAX + ' no-answers'),
          tile('Win rate', pct(conf.length, conf.length + ni), 'renewed ÷ (renewed + not interested)'),
          tile('Follow-ups open', cnt(x => /^Callback/.test(x.r)).toLocaleString())),
        lab('By rep (whoever touched the customer last)'),
        table(['Rep', 'Called', 'Renewed', 'Confirmed', 'Not interested'], byRep([() => true, (x) => /^(Renewed|Resigned)$/.test(x.r), (x) => /^(Renewed|Resigned)$/.test(x.r) && x.c && x.c.renewed, (x) => /^Not Interested/.test(x.r)])));
    }
    kids.push(el('div', { class: 'text-[11px] mt-4', style: muted }, 'How to read it: each customer is counted once, by their latest outcome, in the window they were last touched. '
      + (isHealth ? '"Still with us" is how many checked-in customers have an active plan today. It is not compared with customers who were never called: they are not a fair match, because a customer has to still be here to be called.' : 'A renewal a rep marked counts as confirmed once FieldRoutes shows a Renewal-source plan for that customer. Renewals done in FieldRoutes and never logged on this board are not in these numbers.')));
    modal.append(...kids.filter(Boolean));
  };
  render();
  document.body.append(overlay);
}

function _healthTrouble(c) { return (_healthEarlyReservice(c) ? 8 : 0) + (c.autopay ? 0 : 2) + (c.flags.single ? 1 : 0) + (c.flags.zip ? 1 : 0); }
function _healthQueueView(scored) {
  _renewalLogLoad(); _healthLoadReservice(); _healthLoadSignals();
  const today = _renewalToday();
  const LOG = state._renewalLog || {};
  // Same cadence as Renewals (per Isaac, Dec 4): a card with 3+ call attempts and no follow-up booked is Hard to Reach,
  // and goes back to To call with a clean count 3 months after its last try. Unreachable (5 no-answers) stays off for good.
  const logOf = (c) => { const g = LOG[_healthKey(c.id)] || {}, r0 = String(g.result || '');
    if ((Number(g.attempts) || 0) >= HEALTH_HARD_AT && !/^Callback/.test(r0) && !HEALTH_DONE_RE.test(r0)) { const at = Date.parse(_renewalLastAttempt(g) || '');
      if (!isNaN(at) && Date.now() - at >= RENEWAL_HARD_BACK_MS) return Object.assign({}, g, { result: '', attempts: 0, last_attempt_at: '', _backFrom: String(_renewalLastAttempt(g)).slice(0, 10) }); }
    return g; };
  const me = (state.profile && state.profile.full_name) || '';
  // Branch only, like Renewals: default = the viewer's own office.
  const branches = renewalMyBranches([...new Set(scored.map(c => String(c.office || '')).filter(b => b && b !== '—'))].sort());
  let fBranch = String(state._healthBranch || '');
  if (!branches.includes(fBranch)) {
    const mine = String((state.profile && (state.offices || []).find(o => String(o.id) === String(state.profile.office_id)) || {}).name || '').trim().toLowerCase();
    fBranch = branches.find(b => b.trim().toLowerCase() === mine) || branches[0] || '';
    state._healthBranch = fBranch;
  }
  const q = String(state._healthQ || '').trim().toLowerCase();
  // Who is on the list: the rules that always apply, plus the groups switched on under "How this list is built".
  const _groupsOn = healthGroupsOn();
  const inScope = (c) => healthInScope(c, _groupsOn);
  _healthCtx = { scored, branch: fBranch };
  const list = [], done = [], boardAll = [];
  scored.forEach(c => {
    if (!inScope(c) || String(c.office) !== fBranch) return;
    const g = logOf(c);
    if (state._spanishOnly && !_isSpanish(c.id, (c.subs || []).join(' '))) return;
    if (!q || (c.name + ' ' + c.id + ' ' + (c.phone || '')).toLowerCase().includes(q)) boardAll.push(c);
    if (HEALTH_DONE_RE.test(String(g.result || ''))) { done.push(c); return; }
    const cb = _renewalCallback(g);
    if (cb && cb > today) return;                       // booked for a later day
    c._band = cb ? 0 : _healthEarlyReservice(c) ? 1 : c.oldest < 6 ? 2 : 3;   // reservice outranks tenure
    c._triedToday = (Number(g.attempts) || 0) > 0 && _renewalLocalDay(g.updated_at) === today && !cb;
    if (q && !(c.name + ' ' + c.id + ' ' + (c.phone || '')).toLowerCase().includes(q)) return;
    list.push(c);
  });
  const cbKey = (c) => _renewalCallback(logOf(c)) + (_renewalCallbackTime(logOf(c)) || '99');
  list.sort((a, b) => (a._triedToday ? 1 : 0) - (b._triedToday ? 1 : 0) || a._band - b._band
    || (a._band === 0 ? cbKey(a).localeCompare(cbKey(b)) : 0)
    || _healthTrouble(b) - _healthTrouble(a) || a.oldest - b.oldest || String(a.id).localeCompare(String(b.id)));

  // Today's tally — health check-ins only.
  let tCalls = 0, mCalls = 0;
  Object.values(LOG).forEach(g => { if (!g || !String(g.customer_id || '').startsWith('h:') || !g.result || _renewalLocalDay(g.updated_at) !== today) return; tCalls++; if (me && g.worked_by === me) mCalls++; });

  const claims = state._renewalClaims || {};
  const meK = window._renewalClaimKey || (state.profile ? String(state.profile.id) : ''), keys = state._renewalClaimKeys || {};
  const takenByOther = (c) => { const k = _healthKey(c.id); return !!claims[k] && !(state._renewalClaimSent === k && meK && meK < (keys[k] || '')); };
  const first = list.find(c => !takenByOther(c)) || null, rest = list.filter(c => c !== first);
  _renewalClaimTrack(state._healthDispOpen ? _healthKey(state._healthDispOpen) : state._healthOpenCard ? _healthKey(state._healthOpenCard) : first ? _healthKey(first.id) : null);

  const btn = (label, title, onclick, sty) => el('button', { class: 'rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer transition hover:brightness-95 whitespace-nowrap', title,
    style: Object.assign({ borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, sty || {}), onclick: (e) => { e.stopPropagation(); onclick(); } }, label);
  const save = (c, patch, msg) => {
    state._healthUndo = { id: c.id, prev: Object.assign({}, logOf(c)) };
    _renewalLogSave(_healthKey(c.id), patch); if (msg) toast(msg, 'success'); mountApp();
  };
  const DISPOS = [
    { k: 'noanswer', label: '📵 No answer', tip: 'Adds a call attempt. The card drops to the bottom of To call for 2 days, then comes back up. At ' + HEALTH_HARD_AT + ' attempts it moves to Hard to Reach' },
    { k: 'callback', label: '⏰ Follow Up', tip: 'Pick a day and time — the card moves to Needs follow up and comes to its top when due' },
    { k: 'none', label: '👍 No concerns', tip: 'Checked in, all good — done' },
    { k: 'resolved', label: '🛠 Resolved concerns', tip: 'Had a concern and it was handled on the call — done' },
    { k: 'loyalty', label: '🔁 Transferred to Loyalty', tip: 'Wants to cancel or needs a save — handed to the Loyalty team — done' },
  ];
  const actions = (c, big) => {
    const g = logOf(c), att = Number(g.attempts) || 0;
    const open = state._healthDispOpen === String(c.id);
    const pick = open ? (state._healthDispPick || '') : '';
    // (The "Disposition" button is gone, per Isaac Dec 4, as on Renewals: the outcomes are on the open card straight away.)
    const cbDate = state._healthDispDate || '', cbTime = state._healthDispTime || '';
    // Resolved concerns names the concern, from the same cancellation reasons FieldRoutes uses (per Isaac, Dec 4), so
    // concerns caught early can be counted beside the reasons customers actually cancel for.
    const reason = open && pick === 'resolved' ? String(state._healthDispReason || '') : '';
    const canSave = pick && (pick !== 'callback' || (cbDate && cbTime)) && (pick !== 'resolved' || !!reason);
    const cbDue = _renewalCallback(g) && _renewalCallback(g) <= today, misses = _renewalCallbackMisses(g), cbT = _renewalCallbackTime(g);
    const capHit = pick === 'noanswer' && att + 1 >= RENEWAL_NOANSWER_MAX;
    // Who makes the follow-up call (per Isaac, Dec 4, as on Renewals): the rep logging it unless another is picked.
    const meId = String((state.profile && state.profile.id) || ''), who = _renewalAssignees(c.office), curFor = _renewalFollowUpFor(g);
    const cbFor = state._healthDispFor != null && open ? state._healthDispFor : (curFor || meId);
    const stamp = new Date().toISOString();
    // Voicemail (per Isaac, Dec 4): picking No answer brings up a tick box so the rep records that they left one. It is
    // written into the card's notes with the date ("Voicemail left 12/4"), so it shows on the card and in the export.
    const vm = open && pick === 'noanswer' && !!state._healthDispVm;
    const doSave = () => {
      if (!canSave) return;
      let patch, msg;
      if (capHit) { patch = { attempts: att + 1, result: 'Unreachable · no answer x' + (att + 1), last_attempt_at: stamp }; msg = (att + 1) + ' attempts with no answer — off the list'; }
      else if (pick === 'noanswer' && cbDue && misses < RENEWAL_CB_MAX_MISSES) { const nx = _renewalNextWorkday(today); patch = { attempts: att + 1, result: _renewalFollowUpWith('Callback ' + nx + (cbT ? ' ' + cbT : '') + ' · missed ' + (misses + 1), curFor), last_attempt_at: stamp }; msg = 'Missed follow-up — re-booked for ' + nx + (cbT ? ' at ' + _renewalTime12(cbT) : ''); }
      else if (pick === 'noanswer') { patch = { attempts: att + 1, result: 'Contacting', last_attempt_at: stamp }; msg = 'No answer \u2014 attempt ' + (att + 1) + ' of ' + RENEWAL_NOANSWER_MAX + ' \u00b7 ' + (att + 1 >= HEALTH_HARD_AT ? 'in Hard to Reach' : 'back up in 2 days') + (vm ? ' \u00b7 voicemail left' : ' \u00b7 no voicemail'); }   // 'Contacting' is only the stored word: the card stays in To call
      else if (pick === 'callback') { patch = { attempts: att + 1, result: _renewalFollowUpWith('Callback ' + cbDate + ' ' + cbTime, cbFor), last_attempt_at: stamp }; msg = 'Follow up set for ' + cbDate + ' at ' + _renewalTime12(cbTime) + (cbFor ? ' \u00b7 ' + (_renewalRepName(cbFor) || 'assigned') : ''); }
      else { const r = pick === 'none' ? 'No Concerns' : pick === 'resolved' ? 'Resolved Concerns \u00b7 ' + reason : 'Transferred to Loyalty'; patch = { attempts: att + 1, result: r, last_attempt_at: stamp }; msg = r + ' — ' + c.name + ' is done'; }
      if (pick === 'noanswer' && vm) { const d0 = new Date(), old = String(g.notes || '').trim(); patch.notes = (old ? old + ' | ' : '') + 'Voicemail left ' + (d0.getMonth() + 1) + '/' + d0.getDate(); }
      state._healthDispOpen = null; state._healthDispPick = ''; state._healthDispFor = null; state._healthDispVm = false; state._healthDispReason = '';
      save(c, patch, msg);
    };
    const tip = capHit ? 'Attempt ' + (att + 1) + ' of ' + RENEWAL_NOANSWER_MAX + ' — no answer takes this customer off the list'
      : pick === 'noanswer' && cbDue ? (misses < RENEWAL_CB_MAX_MISSES ? 'Missed callback — re-books for the next weekday' + (cbT ? ' at ' + _renewalTime12(cbT) : '') : 'Last try on this callback — back on the regular list')
      : pick ? (DISPOS.find(d => d.k === pick) || {}).tip : 'Pick how the call went';
    const inSty = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
    return el('div', { class: 'flex flex-col gap-1.5 rounded-xl border p-2', style: { borderColor: 'var(--border-2)', background: 'var(--card)' }, onclick: (e) => e.stopPropagation() },
      el('div', { class: 'flex items-center gap-1.5 flex-wrap' },
        // Two across; the fifth outcome takes the full width.
        el('div', { class: 'grid gap-1.5', style: { gridTemplateColumns: '1fr 1fr', width: '100%' } }, ...DISPOS.map((d, di) => el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition', title: d.tip,
          style: Object.assign({}, pick === d.k ? { borderColor: 'var(--accent)', background: 'var(--accent)', color: 'var(--accent-text)' } : inSty, di === DISPOS.length - 1 && DISPOS.length % 2 ? { gridColumn: '1 / -1' } : {}),
          onclick: (e) => { e.stopPropagation(); if (!open) { state._healthDispDate = ''; state._healthDispTime = ''; state._healthDispFor = null; } if (!open || pick !== d.k) { state._healthDispVm = false; state._healthDispReason = ''; } state._healthDispOpen = String(c.id); state._healthDispPick = d.k; mountApp(); } }, d.label))),
        pick === 'resolved' ? el('select', { class: 'rounded-lg border px-1.5 py-1 text-[11px] cursor-pointer', 'aria-label': 'What the concern was', style: Object.assign({ width: '100%' }, inSty, reason ? {} : { borderColor: '#A9441F' }), onclick: (e) => e.stopPropagation(), onchange: (e) => { state._healthDispReason = e.target.value; mountApp(); } },
          el('option', { value: '' }, 'What was the concern? (FieldRoutes cancellation reasons)\u2026'), ..._fieldRoutesCancelReasons().map(t => el('option', { value: t, selected: reason === t }, t))) : null,
        pick === 'noanswer' ? el('label', { class: 'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[12px] font-bold cursor-pointer', role: 'status', style: { width: '100%', borderColor: '#A9441F', background: 'rgba(169,68,31,.10)', color: '#7C3A06' } },
          el('input', { type: 'checkbox', checked: !!state._healthDispVm, style: { width: '16px', height: '16px', accentColor: '#A9441F', flexShrink: '0' }, onclick: (e) => e.stopPropagation(), onchange: (e) => { state._healthDispVm = e.target.checked; mountApp(); } }),
          el('span', {}, 'Left a voicemail', el('span', { class: 'block text-[10px] font-normal' }, 'Leave one on every no-answer, then tick this before you save.'))) : null,
        pick === 'callback' ? el('input', { type: 'date', min: today, value: cbDate, class: 'rounded-lg border px-1.5 py-0.5 text-[11px]', style: inSty, onchange: (e) => { state._healthDispDate = e.target.value; mountApp(); } }) : null,
        pick === 'callback' ? el('input', { type: 'time', step: 900, value: cbTime, class: 'rounded-lg border px-1.5 py-0.5 text-[11px]', style: inSty, onchange: (e) => { state._healthDispTime = e.target.value; mountApp(); } }) : null,
        pick === 'callback' && who.length ? el('select', { class: 'rounded-lg border px-1.5 py-0.5 text-[11px] cursor-pointer', style: inSty, title: 'Who makes this follow-up call', onclick: (e) => e.stopPropagation(), onchange: (e) => { state._healthDispFor = e.target.value; } },
          el('option', { value: '', selected: !cbFor }, 'Anyone on the branch'),
          ...(cbFor && !who.some(p => String(p.id) === String(cbFor)) ? [{ id: cbFor, name: _renewalRepName(cbFor) || 'Someone off this branch' }] : []).concat(who).map(p => el('option', { value: p.id, selected: String(p.id) === String(cbFor) }, String(p.id) === meId ? 'Me (' + String(p.name).split(' ')[0] + ')' : p.name))) : null),
      el('div', { class: 'flex items-center gap-2 flex-wrap' },
        el('span', { class: 'text-[10px]', style: { color: 'var(--text-muted)' } }, tip),
        el('span', { class: 'ml-auto inline-flex gap-1.5' },
          pick ? btn('Cancel', '', () => { state._healthDispOpen = null; state._healthDispPick = ''; mountApp(); }) : null,
          el('button', { class: 'rounded-lg px-3 py-1 text-[11px] font-black', disabled: !canSave, title: canSave ? 'Save the disposition' : (pick === 'callback' ? 'Pick the callback day and time' : pick === 'resolved' ? 'Pick what the concern was' : 'Pick an outcome first'),
            style: { background: canSave ? 'var(--ok)' : 'var(--card-2)', color: canSave ? '#fff' : 'var(--text-subtle)', cursor: canSave ? 'pointer' : 'not-allowed' },
            onclick: (e) => { e.stopPropagation(); doSave(); } }, 'Save'))));
  };
  const reasons = (c) => [_healthEarlyReservice(c) ? '🔁 reservice in first 2 months' : '', c.autopay ? '' : 'no autopay', c.flags.single ? 'single service' : '', c.flags.zip ? 'high-churn ZIP' : '', c.flags.fam ? 'high-churn service' : '', c.flags.lowinit ? 'initial under $' + HEALTH_LOW_INITIAL : '', _healthSig('appts', c) ? 'rescheduled or missed visit' : '', _healthSig('failPay', c) ? 'failed payments' : '', !_healthEarlyReservice(c) && _healthSig('reservice', c) ? 'reservice' : ''].filter(Boolean);
  const why = (c) => {
    const g = logOf(c);
    const head = c._band === 0 ? 'callback due ' + _renewalCallbackLabel(g) : 'month ' + Math.floor(c.oldest + 1) + ' of life' + (c._band === 2 ? ' · first bills' : '');
    return [head, ...reasons(c)].join(' · ');
  };
  const lastTouch = (c) => { const g = logOf(c), n = Number(g.attempts) || 0; return n ? '📞 ' + n + ' attempt' + (n > 1 ? 's' : '') + (g.worked_by ? ' · last ' + g.worked_by.split(' ')[0] : '') : 'not called yet'; };
  const phoneA = (c, big) => c.phone ? phoneCopyEl(c.phone, (big ? 'text-base' : 'text-[12px]') + ' font-black')
    : el('span', { class: 'text-[11px]', style: { color: 'var(--text-subtle)' } }, 'no phone on file');
  const notesIn = (c) => el('input', { class: 'rounded-lg border px-2 py-1 text-[11px] w-full', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, placeholder: 'notes (optional)…', value: logOf(c).notes || '', onclick: (e) => e.stopPropagation(), onchange: (e) => _renewalLogSave(_healthKey(c.id), { notes: e.target.value }) });
  const G = '#5F6C5B';
  const nextUp = (c) => el('div', { class: 'rounded-2xl border p-4 flex flex-col gap-2', style: { borderColor: 'rgba(95,108,91,.55)', background: 'rgba(95,108,91,.08)' } },
    el('div', { class: 'flex items-center justify-end gap-2 flex-wrap' },
      c._band === 0 ? el('span', { class: 'text-[10px] font-bold', style: { color: G, marginRight: 'auto' } }, '📅 Callback due today' + (_renewalCallbackTime(logOf(c)) ? ' at ' + _renewalTime12(_renewalCallbackTime(logOf(c))) : '')) : null,
      el('div', { class: 'text-[10px]', style: { color: 'var(--text-muted)' } }, lastTouch(c))),
    el('div', { class: 'flex items-end justify-between gap-3 flex-wrap' },
      el('div', { class: 'min-w-0' },
        el('div', { class: 'text-lg font-black truncate' }, c.name),
        el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, '#' + c.id + ' · ' + _titleCaseWords(c.office) + ' · ' + c.subs.join(', ')),
        el('div', { class: 'text-[12px] font-bold mt-0.5', style: { color: G } }, why(c))),
      phoneA(c, true)),
    actions(c, true), notesIn(c));
  const LIMIT = state._healthMore ? 100000 : 60;
  const row = (c, i) => {
    const open = state._healthOpenCard === String(c.id);
    return el('div', { class: 'rounded-xl border px-3 py-2 flex flex-col gap-1.5 cursor-pointer', style: { borderColor: 'var(--border)', background: 'var(--card)', opacity: c._triedToday ? '.6' : '1' },
      onclick: () => { state._healthOpenCard = open ? null : String(c.id); mountApp(); } },
      el('div', { class: 'flex items-center gap-2 flex-wrap' },
        el('span', { class: 'text-[10px] font-bold tabular-nums w-6 shrink-0', style: { color: 'var(--text-subtle)' } }, String(i + 1)),
        el('div', { class: 'min-w-0 flex-1', style: { minWidth: '160px' } },
          el('div', { class: 'text-xs font-bold truncate' }, c.name + (c._triedToday ? ' · tried today' : '')),
          el('div', { class: 'text-[10px] truncate', style: { color: 'var(--text-muted)' } }, why(c))),
        _renewalClaimChip(_healthKey(c.id)),
        el('div', { class: 'text-[10px] truncate', style: { color: 'var(--text-subtle)', maxWidth: '220px' } }, c.subs.join(', ')),
        phoneA(c)),
      open ? el('div', { class: 'flex flex-col gap-1.5 pt-1.5 border-t', style: { borderColor: 'var(--border)' }, onclick: (e) => e.stopPropagation() },
        el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '#' + c.id + ' · ' + lastTouch(c)), actions(c), notesIn(c)) : null);
  };
  const undo = state._healthUndo;
  const selSty = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  // Phones (per Isaac, Dec 12 2026: "atlanta dropdown moves up, search bar takes up whole row"): the office picker
  // joins the two buttons on the top row and the search has the row under them to itself.
  let _hPhone = false; try { _hPhone = window.matchMedia('(max-width: 640px)').matches; } catch (e) { _hPhone = false; }
  const _hBranchSel = el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: selSty, onchange: (e) => { state._healthBranch = e.target.value; mountApp(); } },
    ...branches.map(b => el('option', { value: b, selected: fBranch === b }, _titleCaseWords(b))));
  const _hSearch = el('input', { class: 'rounded-lg border px-2.5 py-1 text-[11px]', style: Object.assign(_hPhone ? { flex: '1 1 100%', width: '100%', minWidth: '0', boxSizing: 'border-box' } : { minWidth: '0', flex: 'none', boxSizing: 'border-box' }, selSty), placeholder: 'Search name, #id, phone…', value: state._healthQ || '',
      oninput: (e) => { state._healthQ = e.target.value; clearTimeout(state._healthQt); state._healthQt = setTimeout(() => mountApp(), 350); } });
  // One row on a desktop (per Isaac, Dec 17 2026): the search is one board column wide; on the right, How this list is built, Results, Spanish only and the office.
  const _hBtnSty = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const _hHow = el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', style: _hBtnSty, title: 'Who is on this list, who gets called first, and what each outcome does', onclick: () => openHealthTemplate() }, 'How this list is built');
  const _hRes = el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', style: _hBtnSty, title: 'What the calls on this tab have produced', onclick: () => openLoyaltyResults('health', fBranch) }, 'Results');
  const header = el('div', { class: 'flex items-center gap-2 flex-wrap' },
    _hSearch,
    undo ? btn('↶ Undo last', 'Put your last disposition back the way it was', () => { _renewalLogSave(_healthKey(undo.id), Object.assign({ result: '', attempts: 0, notes: '' }, undo.prev)); state._healthUndo = null; toast('Undone', 'success'); mountApp(); }) : null,
    // (Per Isaac, Dec 4: the "N to call / checked in / today" line is gone and the office picker sits on the right.)
    _hPhone ? null : el('span', { style: { marginLeft: 'auto' } }),
    _hPhone ? null : _hHow, _hPhone ? null : _hRes,
    _spanishFilterBtn(),
    _hPhone ? null : _hBranchSel);
  // ── Board view (per Isaac, Oct 29 — same as Renewals): one column per stage; drag a card (or use its stage
  // menu) to move it. Moving back to To call clears the outcome. Attempts are kept.
  // Four stages (per Isaac, Dec 4 — the same shape as Renewals). "Contacting" is gone: it was where a no-answer went and
  // nothing brought it back. A no-answer now stays in To call (bottom for 2 days, then back up); at 3 attempts the card
  // is Hard to Reach until 3 months after its last try. The three finished outcomes share one Checked in column, the
  // outcome shown as a chip on the card. Nothing stored changed: the stage is read from the saved result and attempts.
  const H_STAGES = [
    { key: 'tocall',   label: 'To call',         emoji: '🟢', color: '#5F6C5B' },
    { key: 'followup', label: 'Needs follow up', emoji: '⏰', color: '#0F766E' },
    { key: 'hard',     label: 'Hard to Reach',   emoji: '📵', color: '#A9441F' },
    { key: 'done',     label: 'Checked in',      emoji: '✅', color: 'var(--ok)' },
  ];
  const H_DONE = [[/^No Concerns/, '👍 No concerns', 'var(--ok)'], [/^Resolved Concerns/, '🛠 Resolved concerns', '#2563EB'], [/^Transferred to Loyalty/, '🔁 Transferred to Loyalty', '#7C3AED']];
  const doneChip = (c) => { const r = String(logOf(c).result || ''), h = H_DONE.find(x => x[0].test(r)), why = r.split(' \u00b7 ')[1]; return h ? { label: h[1] + (why && /^Resolved/.test(r) ? ' \u00b7 ' + why : ''), color: h[2] } : null; };
  const stageOfH = (c) => { const g = logOf(c), r = String(g.result || '');
    if (doneChip(c)) return 'done';
    if (/^Callback/.test(r)) return 'followup';
    if (/^Unreachable/.test(r) || (Number(g.attempts) || 0) >= HEALTH_HARD_AT) return 'hard';
    return 'tocall'; };   // incl. the stored word 'Contacting' (a no-answer below 3 attempts)
  const cooling = (c) => { const g = logOf(c), la = _renewalLastAttempt(g); return la && (Number(g.attempts) || 0) > 0 && Date.now() - Date.parse(la) < RENEWAL_COOLDOWN_MS ? la : ''; };
  const boardBody = () => {
    const cols = {}; H_STAGES.forEach(st => { cols[st.key] = []; });
    boardAll.forEach(c => cols[stageOfH(c)].push(c));
    const prio = healthOrderCompare;   // the rules and their order: the "How this list is built" button
    // To call: cards tried in the last 2 days sink to the bottom (oldest try first), the rest in priority order.
    cols.tocall.sort((a, b) => (cooling(a) ? 1 : 0) - (cooling(b) ? 1 : 0) || (cooling(a) ? String(cooling(a)).localeCompare(String(cooling(b))) : prio(a, b)));
    cols.done.sort((a, b) => String(logOf(b).updated_at || '').localeCompare(String(logOf(a).updated_at || '')));
    cols.hard.sort((a, b) => String(_renewalLastAttempt(logOf(a)) || '').localeCompare(String(_renewalLastAttempt(logOf(b)) || '')));   // ready to retry (oldest attempt) first
    // Due first, then the viewer's own follow-ups ahead of everyone else's, then by when they come due.
    const meIdB = String((state.profile && state.profile.id) || ''), mineF = (c) => (_renewalFollowUpFor(logOf(c)) === meIdB ? 0 : 1), dueF = (c) => (_renewalFollowUpDue(logOf(c)) ? 0 : 1);
    cols.followup.sort((a, b) => dueF(a) - dueF(b) || mineF(a) - mineF(b) || cbKey(a).localeCompare(cbKey(b)));
    const moveTo = (c, key) => { const st = H_STAGES.find(x => x.key === key); if (!st || stageOfH(c) === key) return;
      // A follow-up needs a day and time, and Checked in needs to know how the call went: open the card instead of saving a bare stage.
      if (key === 'followup') { state._healthOpenCard = String(c.id); state._healthDispOpen = String(c.id); state._healthDispPick = 'callback'; state._healthDispDate = ''; state._healthDispTime = ''; state._healthDispFor = null; mountApp(); return; }
      if (key === 'done') { state._healthOpenCard = String(c.id); toast('Pick how the call went', 'warn'); mountApp(); return; }
      if (key === 'hard') { toast('Hard to Reach fills on its own at ' + HEALTH_HARD_AT + ' call attempts', 'warn'); return; }
      save(c, { result: '' }, c.name + ' → ' + st.label); };
    const drag = { cur: null };
    const CARD_LIMIT = state._healthBoardMore ? 100000 : 100;
    const card = (c, stKey) => {
      const g = logOf(c), n = Number(g.attempts) || 0, r = String(g.result || '');
      const isOpen = state._healthOpenCard === String(c.id), working = stKey !== 'done' && !/^Unreachable/.test(r);
      const chip = doneChip(c), cool = stKey === 'tocall' ? cooling(c) : '', fwho = _renewalFollowUpFor(g), fname = fwho ? (String(fwho) === String((state.profile && state.profile.id) || '') ? 'you' : (_renewalRepName(fwho) || 'assigned')) : '';
      // Same two-sided card as Renewals (per Isaac, Dec 4): left is who to call, right is a fixed panel of labelled
      // numbers. The stage menu is gone, as on Renewals: an outcome IS the stage move, and drag still moves a card by hand.
      const stat = (label, value) => el('div', {},
        el('div', { class: 'text-[8px] font-bold uppercase tracking-wider', style: { color: 'var(--text-subtle)' } }, label),
        el('div', { class: 'text-[12px] font-black tabular-nums whitespace-nowrap' }, value));
      const line = stKey === 'followup' ? (_renewalFollowUpDue(g) ? '⏰ Follow up now · ' : '📅 Follow up ') + String(_renewalCallbackLabel(g)).replace(/\s*\u00b7\s*to:[0-9a-fA-F-]+/g, '') + (fname ? ' · ' + fname : '')
        : /^Unreachable/.test(r) ? 'unreachable · 5 no-answers' : reasons(c).join(' · ');
      const node = el('div', { class: 'rounded-xl border p-2.5 flex flex-col gap-1.5', draggable: 'true', style: { borderColor: 'var(--text)', borderWidth: isOpen ? '2.5px' : '1.5px', background: 'var(--card)', cursor: 'grab' },
        ondragstart: (e) => { drag.cur = c; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(c.id)); } catch (er) { /* ignore */ } node.style.opacity = '.5'; },
        ondragend: () => { node.style.opacity = '1'; drag.cur = null; } },
        el('div', { class: 'grid', style: { gridTemplateColumns: 'minmax(0, 1fr) 96px', columnGap: '10px', alignItems: 'stretch' } },
          el('div', { class: 'flex flex-col gap-1 min-w-0' },
            el('div', { class: 'flex items-start gap-1.5' },
              el('div', { class: 'text-xs font-bold min-w-0 flex-1', style: { overflowWrap: 'anywhere' } }, c.name),
              _renewalClaimChip(_healthKey(c.id)),
              _spanishChip(c.id, (c.subs || []).join(' ')),
              n ? el('span', { class: 'text-[9px] font-bold px-1.5 py-0.5 rounded-md shrink-0 tabular-nums', style: { background: 'var(--card-2)', color: 'var(--text-muted)' }, title: 'Call attempts' }, '📞 ' + n) : null),
            el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)', overflowWrap: 'anywhere' } }, '#' + c.id + ' · ' + c.subs.join(', ')),
            _custAddressEl(c.id),
            line ? el('div', { class: 'text-[10px] font-semibold', style: { color: stKey === 'followup' ? '#0F766E' : '#A9441F' } }, line) : null,
            chip ? el('span', { class: 'self-start text-[10px] font-bold px-1.5 py-0.5 rounded-md', style: { color: chip.color, border: '1px solid ' + chip.color } }, chip.label) : null,
            cool ? el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '📵 tried ' + _renewalAgo(cool) + ' · back up ' + _renewalAgo(new Date(Date.parse(cool) + RENEWAL_COOLDOWN_MS))) : null,
            stKey === 'hard' && _renewalLastAttempt(g) ? el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '📵 last tried ' + _renewalAgo(_renewalLastAttempt(g))) : null,
            g._backFrom ? el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Was hard to reach · last tried ' + g._backFrom) : null,
            el('div', { style: { marginTop: 'auto', paddingTop: '2px' } }, phoneA(c))),
          el('div', { class: 'rounded-lg flex flex-col justify-center', style: { background: 'var(--card-2)', padding: '8px 10px', rowGap: '6px', border: '1.5px solid var(--text)' } },
            stat('Tenure', Math.floor(c.oldest) + ' mo'),
            stat('Services', c.hasCount ? String(c.treatments || 0) : '—'),
            stat('Avg ARR / account', fmt.usd0(c.arr)))),
        isOpen ? el('div', { class: 'flex flex-col gap-1.5 pt-1.5 border-t', style: { borderColor: 'var(--border)' }, onclick: (e) => e.stopPropagation() },
            _spanishToggleBtn(c.id, (c.subs || []).join(' ')),
            working ? actions(c) : null,
            // A follow-up can be handed to another rep without logging a call, as on Renewals.
            stKey === 'followup' ? (() => { const opts = _renewalAssignees(c.office), meId2 = String((state.profile && state.profile.id) || '');
              return el('div', { class: 'flex items-center gap-1.5 text-[10px]', style: { color: 'var(--text-subtle)' } }, el('span', {}, 'Follow-up assigned to'),
                el('select', { class: 'rounded-md border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onclick: (e) => e.stopPropagation(),
                  onchange: (e) => { _renewalLogSave(_healthKey(c.id), { result: _renewalFollowUpWith(g.result, e.target.value) }); toast('Follow-up ' + (e.target.value ? 'assigned to ' + (_renewalRepName(e.target.value) || 'them') : 'open to anyone on the branch'), 'success'); mountApp(); } },
                  el('option', { value: '', selected: !fwho }, 'Anyone on the branch'),
                  ...(fwho && !opts.some(p => String(p.id) === String(fwho)) ? [{ id: fwho, name: _renewalRepName(fwho) || 'Someone off this branch' }] : []).concat(opts).map(p => el('option', { value: p.id, selected: String(p.id) === String(fwho) }, String(p.id) === meId2 ? 'Me (' + String(p.name).split(' ')[0] + ')' : p.name)))); })() : null,
            el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Call attempts ', el('span', { class: 'text-[12px] font-black tabular-nums', style: { color: 'var(--text)' } }, n + ' of ' + RENEWAL_NOANSWER_MAX)),
            notesIn(c),
            working ? null : el('button', { class: 'self-start text-[10px] font-semibold', style: { color: 'var(--text-muted)', background: 'transparent' }, title: 'Put this card back in To call (clears the outcome; attempts are kept)', onclick: (e) => { e.stopPropagation(); moveTo(c, 'tocall'); } }, '↩ Back to To call'))
          : (g.notes ? el('div', { class: 'text-[10px] truncate', style: { color: 'var(--text-muted)' } }, '✎ ' + g.notes) : null));
      node.addEventListener('click', () => { state._healthOpenCard = state._healthOpenCard === String(c.id) ? null : String(c.id); mountApp(); });
      return node;
    };
    const column = (st) => {
      const L = cols[st.key];
      const colEl = el('div', { class: 'rounded-xl border flex flex-col min-w-0', style: { borderColor: 'var(--text)', borderWidth: '1.5px', background: 'var(--card-2)' },
        ondragover: (e) => { e.preventDefault(); colEl.style.outline = '2px solid ' + st.color; },
        ondragleave: () => { colEl.style.outline = ''; },
        ondrop: (e) => { e.preventDefault(); colEl.style.outline = ''; if (drag.cur) moveTo(drag.cur, st.key); } },
        el('div', { class: 'px-3 py-2 flex items-center justify-between gap-2' },
          el('div', { class: 'text-xs font-black', style: { color: st.color } }, st.emoji + ' ' + st.label),
          el('span', { class: 'text-[11px] font-bold tabular-nums', style: { color: 'var(--text-muted)' } }, L.length.toLocaleString())),
        _colKeep(el('div', { class: 'flex flex-col gap-1.5 px-2 pb-2', style: { maxHeight: '70vh', overflowY: 'auto' } },
          ...L.slice(0, CARD_LIMIT).map(c => card(c, st.key)),
          L.length > CARD_LIMIT ? btn('Show all ' + L.length.toLocaleString(), '', () => { state._healthBoardMore = true; mountApp(); }) : null,
          !L.length ? el('div', { class: 'text-[11px] text-center py-4', style: { color: 'var(--text-subtle)' } }, 'Nobody here') : null), 'h:' + st.key));
      return colEl;
    };
    // renewal-board: on a phone the stages swipe one to a screen, as on Renewals (Dec 12 2026). The columns were 230px wide
    // there, which left the card's left side too narrow for the phone number and its copy button: they ran into the numbers panel.
    return el('div', { class: 'grid gap-3 renewal-board', 'data-health-board': '1', style: { gridTemplateColumns: 'repeat(' + H_STAGES.length + ', minmax(230px, 1fr))', overflowX: 'auto' } }, ...H_STAGES.map(column));
  };
  if (!_hPhone) { const _n = H_STAGES.length; _hSearch.style.width = 'calc((100% - ' + ((_n - 1) * 12) + 'px) / ' + _n + ')'; }   // as wide as the To call column
  state._healthBoard = true;   // board only (per Isaac, Nov 4) — the call list below is kept for reference, never shown
  const body = state._healthBoard ? boardBody() : first ? el('div', { class: 'flex flex-col gap-2' },
      first._triedToday ? el('div', { class: 'text-[12px] font-bold text-center py-2', style: { color: 'var(--ok)' } }, '🎉 Everyone here has been tried today — what is left are second attempts.') : null,
      nextUp(first),
      rest.length ? el('div', { class: 'text-[10px] font-black uppercase tracking-wider mt-1', style: { color: 'var(--text-subtle)' } }, 'Then') : null,
      ...rest.slice(0, LIMIT).map((c, i) => row(c, i + 1)),
      rest.length > LIMIT ? btn('Show all ' + rest.length.toLocaleString(), '', () => { state._healthMore = true; mountApp(); }) : null)
    : el('div', { class: 'text-[12px] text-center py-8', style: { color: 'var(--text-subtle)' } }, q ? 'Nobody matches “' + q + '”.' : 'Everyone in their first year here has had their check-in — nice work.');
  return el('div', { class: 'card p-4 flex flex-col gap-3', style: _hPhone ? { padding: '10px' } : {} },   // less padding on a phone: the cards get the width
    _hPhone ? el('div', { class: 'flex items-center gap-2 flex-wrap' },
      // (The "Proactive Outreach" headline is gone, per Isaac Dec 4: the tab already says it. The two buttons sit top right.)
      el('span', { style: { marginRight: 'auto' } }),
      // Top right (per Isaac, Dec 4): who is put on this tab and in what order; leads and admins can reorder the rules there.
      el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'Who is on this list, who gets called first, and what each outcome does', onclick: () => openHealthTemplate() }, 'How this list is built'),
      el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'What the calls on this tab have produced', onclick: () => openLoyaltyResults('health', fBranch) }, 'Results'), _hBranchSel) : null,   // (description under the header removed, per Isaac Dec 4)
    header, body);
}

// ═══ NEXT BEST SERVICE — the attach engine. Multi-service customers retain
// 13 pts better; this ranks WHO to pitch WHAT, from what similar customers
// actually bought together. ═══
function reportingNextBest() {
  const gate = reportingDataGate();
  if (gate) return gate;
  const { visible } = reportingFilters();
  const office = state.reportingOffice || 'all';
  const rows = reportingFilterByOffice(visible, office);
  const isActive = (r) => (r.subscription_status || '').toLowerCase() === 'active' && !r.subscription_date_canceled;

  // Customer → active family set + meta; family → avg ARV + office prevalence.
  const byCust = new Map();
  const famArv = new Map();   // fam → { sum, n }
  rows.forEach(r => {
    if (!isActive(r) || !r.customer_id) return;
    let c = byCust.get(r.customer_id);
    if (!c) { c = { id: r.customer_id, name: _custDisplayName(r), office: r.office_name || '—', state: r.state || '', zip: String(r.zip_code || '').slice(0, 5), phone: r.phone || '', fams: new Set(), arr: 0 }; byCust.set(r.customer_id, c); }
    if (!c.phone && r.phone) c.phone = r.phone;
    c.arr += Number(r.annual_recurring_value) || 0;
    svcFamiliesOf(r.subscription).forEach(f => {
      c.fams.add(f);
      const fa = famArv.get(f) || { sum: 0, n: 0 }; fa.sum += Number(r.annual_recurring_value) || 0; fa.n++; famArv.set(f, fa);
    });
  });
  const customers = [...byCust.values()];
  // Co-occurrence: P(B | A) across customers; office prevalence of each fam.
  const famCount = new Map(), pair = new Map(), offFam = new Map(), offCount = new Map();
  customers.forEach(c => {
    const fams = [...c.fams];
    fams.forEach(a => {
      famCount.set(a, (famCount.get(a) || 0) + 1);
      fams.forEach(b => { if (a !== b) { const k = a + '→' + b; pair.set(k, (pair.get(k) || 0) + 1); } });
    });
    offCount.set(c.office, (offCount.get(c.office) || 0) + 1);
    fams.forEach(f => { const k = c.office + '|' + f; offFam.set(k, (offFam.get(k) || 0) + 1); });
  });
  const pOf = (a, b) => { const n = famCount.get(a) || 0; return n >= 25 ? (pair.get(a + '→' + b) || 0) / n : 0; };
  const famAvgArv = (f) => { const s = famArv.get(f); return s && s.n ? s.sum / s.n : 0; };
  const allFams = [..._SVC_FAMS.map(x => x[0]), 'Pest'].filter(f => (famCount.get(f) || 0) >= 25);

  // Score every customer's best missing family.
  const opps = [];
  customers.forEach(c => {
    let best = null;
    allFams.forEach(b => {
      if (c.fams.has(b)) return;
      const co = Math.max(...[...c.fams].map(a => pOf(a, b)), 0);
      const local = (offFam.get(c.office + '|' + b) || 0) / Math.max(1, offCount.get(c.office) || 0);
      const conf = 0.7 * co + 0.3 * local;
      if (conf > 0.02 && (!best || conf > best.conf)) best = { fam: b, conf, arv: famAvgArv(b) };
    });
    if (best) opps.push({ ...c, rec: best.fam, conf: best.conf, estArv: best.arv, value: best.conf * best.arv });
  });
  opps.sort((a, b) => b.value - a.value);

  // Attach matrix — the strongest pairs, for strategy (not per-customer).
  const pairs = [];
  allFams.forEach(a => allFams.forEach(b => { if (a !== b) { const p = pOf(a, b); if (p > 0.03) pairs.push({ a, b, p, n: famCount.get(a) || 0 }); } }));
  pairs.sort((x, y) => y.p - x.p);

  const famFilter = state._nbFam || 'all';
  const list = opps.filter(o => famFilter === 'all' || o.rec === famFilter);
  const singles = customers.filter(c => c.fams.size <= 1).length;
  const estIf10 = list.slice(0, Math.ceil(list.length * 0.1)).reduce((a, o) => a + o.estArv, 0);

  const exportBtn = el('button', {
    class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
    style: { background: 'var(--accent)', color: 'var(--accent-text)' },
    title: 'Download the filtered opportunity list (CSV) — hand it to techs / office staff as a pitch sheet',
    onclick: () => _reportingCsvDownload('next-best-service' + (famFilter === 'all' ? '' : '-' + famFilter.toLowerCase().replace(/\s+/g, '-')) + '.csv',
      ['Customer ID', 'Customer', 'Phone', 'Office', 'State', 'ZIP', 'Current ARR', 'Owns', 'Recommended Service', 'Confidence %', 'Est ARV / yr'],
      list.map(o => [o.id, o.name, o.phone, o.office, o.state, o.zip, Math.round(o.arr), [...o.fams].join(' | '), o.rec, (o.conf * 100).toFixed(1), Math.round(o.estArv)])),
  }, '⬇ Export pitch list (' + list.length.toLocaleString() + ')');

  return el('div', { class: 'flex flex-col gap-4' },
    el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-start justify-between gap-3 flex-wrap' },
        el('div', {},
          el('h2', { class: 'text-lg font-bold' }, '🎯 Next Best Service'),
          el('p', { class: 'text-xs mt-0.5', style: { color: 'var(--text-muted)' } },
            'What similar customers actually bought together, turned into a per-customer pitch. Multi-service customers retain 13 pts better — every conversion here is new ARR that also protects the base ARR. ' +
            singles.toLocaleString() + ' single-service customers in scope; a 10% hit rate on the top decile ≈ ' + fmt.usd0(estIf10) + ' new ARR.')),
        exportBtn),
      // Attach matrix — top pairs
      el('div', { class: 'mt-3' },
        el('div', { class: 'text-[10px] uppercase tracking-widest font-bold mb-1', style: { color: 'var(--text-subtle)' } }, 'Strongest attach patterns (P(also owns B | owns A))'),
        el('div', { class: 'flex gap-2 flex-wrap' },
          ...pairs.slice(0, 8).map(pr => el('div', { class: 'rounded-lg px-2.5 py-1.5 text-[11px]', style: { background: 'var(--card-2)' } },
            el('b', {}, pr.a), ' → ', el('b', {}, pr.b),
            el('span', { class: 'tabular-nums', style: { color: 'var(--text-muted)' } }, '  ' + (pr.p * 100).toFixed(1) + '% · ' + fmt.usd0(famAvgArv(pr.b)) + ' avg ARV')))))),
    el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'p-3 border-b flex items-center gap-2 flex-wrap', style: { borderColor: 'var(--border)' } },
        el('span', { class: 'text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, 'Recommend'),
        ...['all'].concat(allFams).map(f => el('button', {
          class: 'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition hover:brightness-95',
          style: famFilter === f ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card-2)', color: 'var(--text-muted)' },
          onclick: () => { state._nbFam = f; mountApp(); },
        }, f === 'all' ? 'All' : f))),
      el('div', { class: 'overflow-x-auto', style: { maxHeight: '560px' } },
        el('table', { class: 'w-full text-xs' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider sticky top-0', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } },
            el('tr', {},
              el('th', { class: 'text-left px-3 py-2 font-semibold' }, 'Customer'),
              el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Office'),
              el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Owns'),
              el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Pitch'),
              el('th', { class: 'text-right px-2 py-2 font-semibold' }, 'Confidence'),
              el('th', { class: 'text-right px-3 py-2 font-semibold' }, 'Est ARV/yr'))),
          el('tbody', {},
            ...list.slice(0, 300).map(o => el('tr', { class: 'border-t tabular-nums', style: { borderColor: 'var(--border)' } },
              el('td', { class: 'px-3 py-2' },
                el('div', { class: 'font-semibold' }, o.name),
                el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '#' + o.id + ' · ' + fmt.usd0(o.arr) + ' current ARR'),
                phoneCopyEl(o.phone)),
              el('td', { class: 'px-2 py-2 whitespace-nowrap' }, _titleCaseWords(o.office)),
              el('td', { class: 'px-2 py-2', style: { color: 'var(--text-muted)' } }, [...o.fams].join(', ')),
              el('td', { class: 'px-2 py-2 font-bold', style: { color: 'var(--accent)' } }, o.rec),
              el('td', { class: 'px-2 py-2 text-right' }, (o.conf * 100).toFixed(0) + '%'),
              el('td', { class: 'px-3 py-2 text-right font-semibold' }, fmt.usd0(o.estArv)))),
            list.length > 300 ? el('tr', {}, el('td', { class: 'px-3 py-3 text-center text-[11px] italic', colspan: 6, style: { color: 'var(--text-subtle)' } }, 'Showing top 300 by expected value — export the CSV for all ' + list.length.toLocaleString() + '.')) : null)))));
}

// Renewals sold under a non-Renewal source (per Isaac, Oct 13): a plan closed with a Renewal cancel reason and a new
// plan sold on the account 45 days before → 60 days after the close. They count as renewed (off the call queue) and
// are listed on Auditing so the source gets fixed in FieldRoutes. `skip` = customers already renewed by source/chain.
function renewalMisSourcedRows(rows, skip) {
  const out = [], DAY = 86400000, tt = (d) => { const x = new Date(String(d || '').slice(0, 10) + 'T00:00'); return isNaN(x) ? NaN : x.getTime(); };
  const RSRC = /^renewal\s*-/i;
  const subsOf = new Map(), srcRenewed = new Set();
  (rows || []).forEach(r => { if (!r.customer_id) return; (subsOf.get(r.customer_id) || subsOf.set(r.customer_id, []).get(r.customer_id)).push(r);
    if (RSRC.test(String(r.subscription_source || '')) || r.renewed_into || r.is_renewal_cont) srcRenewed.add(r.customer_id); });
  subsOf.forEach((subs, cid) => {
    if ((skip && skip.has(cid)) || srcRenewed.has(cid)) return;
    for (const o of subs) {
      if (!o.subscription_date_canceled || !/^renewal/i.test(String(reportingCancelReasonOf(o) || '').trim())) continue;
      const oc = tt(o.subscription_date_canceled); if (isNaN(oc)) continue;
      const n = subs.find(x => x !== o && !isNaN(tt(x.sold_date)) && tt(x.sold_date) - oc >= -45 * DAY && tt(x.sold_date) - oc <= 60 * DAY);
      if (!n) continue;
      out.push({ ...n, id: cid, name: _custDisplayName(n), office: n.office_name || '—', closed: String(o.subscription_date_canceled).slice(0, 10), sold: String(n.sold_date).slice(0, 10), source: n.subscription_source || '(none)', svc: n.subscription || '',
        _flagReason: 'Customer #' + cid + ' · old plan closed as Renewal ' + String(o.subscription_date_canceled).slice(0, 10) + ' · new plan sold ' + String(n.sold_date).slice(0, 10) + ' as “' + (n.subscription_source || 'no source') + '” — set it to the right Renewal source' });
      break;
    }
  });
  return out;
}
const _renEndMonthMemo = new Map();   // year*12+month → 'Aug ’26' (toLocaleDateString is ~0.14ms a call)
function reportingRenewals(srcRows, opts) {
  opts = opts || {};
  let rows;
  if (srcRows) rows = srcRows;   // Renewals tab: rows from the renewal_pipeline view (live CRM mirror)
  else {
    const gate = reportingDataGate();
    if (gate) return gate;
    const { visible } = reportingFilters();
    const office = state.reportingOffice || 'all';
    rows = reportingFilterByOffice(visible, office);
  }
  _renewalLogLoad();   // shared disposition log (Supabase realtime; local fallback)
  const now = new Date();
  const isActive = (r) => (r.subscription_status || '').toLowerCase() === 'active' && !r.subscription_date_canceled;
  // ALREADY RENEWED (per Isaac): a customer holding ANY active subscription
  // from one of the four Renewal sources has been renewed — renewed once
  // means DONE, they never appear on a renewal call list again.
  // Eligibility rules (per Isaac, Sep 2026):
  //   1. Renew once — ANY subscription on the account with a Renewal source
  //      (active or not) makes the whole account ineligible.
  //   2. Term end = start date + contract length; eligible inside the final
  //      2 months (and still eligible once past term while month-to-month).
  //   3. Sentricon is never renewed.
  const RENEWAL_SRC_RE = /^renewal\s*-/i;
  const _isSentricon = (r) => /sentricon/i.test(String(r.subscription || ''));
  const renewedCust = new Set();
  rows.forEach(r => {
    if (!r.customer_id) return;
    if (RENEWAL_SRC_RE.test(String(r.subscription_source || ''))) renewedCust.add(r.customer_id);
    else if (r.renewed_into || r.is_renewal_cont) renewedCust.add(r.customer_id);
  });
  // A plan closed with a Renewal cancel reason but no Renewal-source plan on
  // the account (21 customers, Oct 13). Per Isaac, two cases:
  //   · the new plan was sold right at the close (45 days before → 60 after,
  //     same window as linkRenewalChains) → a renewal sold under the wrong
  //     source: counts as renewed, and is listed so the source gets fixed;
  //   · the customer signed back up later → a fresh contract, still eligible.
  const misSourced = renewalMisSourcedRows(rows, renewedCust);   // also listed on Auditing (per Isaac, Oct 13)
  misSourced.forEach(m => renewedCust.add(m.id));
  // Per Isaac (Sep 23): any recurring plan that can go back under contract —
  // everything except Sentricon and one-time services. Term runs from the
  // SIGNED AGREEMENT date (fallback: initial service when no e-sign stamp).
  // Customer life (per Isaac, Oct 12): the churn spike sits at months 11–12
  // of a customer's life, so the call queue keys off the customer's FIRST
  // service across every subscription, not just this plan's term.
  const firstStart = {};
  rows.forEach(r => {
    const st = String(r.origin_initial_service || r.initial_service || '').slice(0, 10);
    if (!r.customer_id || !/^\d{4}-\d{2}-\d{2}$/.test(st)) return;
    if (!firstStart[r.customer_id] || st < firstStart[r.customer_id]) firstStart[r.customer_id] = st;
  });
  const expiring = [], past = [];
  let renewedN = 0, renewedArr = 0;
  rows.forEach(r => {
    if (!isActive(r)) return;
    if (_isSentricon(r)) return;
    // No recurring revenue = nothing to renew (per Isaac, Oct 13).
    if (!((Number(r.annual_recurring_value) || 0) > 0)) return;
    if (/one[\s-]?time/i.test(String(r.subscription || ''))) return;
    const len = Number(r.agreement_length) || 0;
    // No contract length on file (per Isaac, Oct 13): left off the call queue — they're an Auditing task
    // ("Active plan with no contract length") to fix in FieldRoutes.
    const noContract = false;
    if (len <= 1) return;
    const d = new Date(String(r.contract_signed_at || r.initial_service) + 'T00:00');
    if (isNaN(d)) return;
    const mo = (now - d) / 2629800000;
    const inWindow = noContract || mo >= len - 2;
    if (inWindow && renewedCust.has(r.customer_id)) {
      renewedN++; renewedArr += Number(r.annual_recurring_value) || 0;
      return;
    }
    // Outside the renewal window → never listed (the pushes below need mo >= len − 2), so skip it before the card
    // is built (per Isaac, Nov 2). Measured on live data: 40,336 cards were built per render to keep 9,157, and
    // their toLocaleDateString alone cost 5.7s — the end-month label is memoized per month below as well.
    if (!noContract && !inWindow) return;
    const rec = {
      id: r.customer_id, name: _custDisplayName(r), office: r.office_name || '—', state: r.state || '',
      phone: r.phone || '', email: r.email || '',
      svc: r.subscription, arv: Number(r.annual_recurring_value) || 0, len, mo,
      toGo: len - mo, pastBy: mo - len, noContract,
      // Last month of the term (per Isaac, Sep 23 — shown instead of "ends in
      // X mo"): an 18-month agreement first serviced Mar ’25 bills through
      // Aug ’26, i.e. start + (length − 1) months.
      endMonth: (() => { const e = new Date(d.getFullYear(), d.getMonth() + len - 1, 1); const k = e.getFullYear() * 12 + e.getMonth(); let v = _renEndMonthMemo.get(k); if (v == null) { v = e.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }).replace(' ', ' \u2019'); _renEndMonthMemo.set(k, v); } return v; })(),
      autopay: (() => { const _ap = String(r.customer_auto_pay || '').trim(); return !!_ap && !/^no$/i.test(_ap); })(),
      pastDue: Number(r.days_past_due) || 0,
      unsigned: String(r.contract_state || 'none') !== 'signed',
      life: (() => { const fs = firstStart[r.customer_id]; const f = fs ? new Date(fs + 'T00:00') : d; return Math.max(mo, (now - f) / 2629800000); })(),   // term start fell back to the initial service — verify the document
    };
    if (noContract) past.push(rec);
    else if (mo >= len - 2 && mo < len) expiring.push(rec);
    else if (mo >= len) past.push(rec);
  });
  // One call per CUSTOMER (per Isaac, Oct 13 — subscriptions strung together
  // at the customer level): a customer with two contract plans in play shows
  // once, keyed to the plan whose term ends soonest, with the plans' ARR summed.
  const _oneCust = (L) => {
    const by = new Map();
    L.forEach(x => {
      const k = String(x.id); const cur = by.get(k);
      if (!cur) { by.set(k, Object.assign({}, x, { plans: 1 })); return; }
      const keep = x.toGo < cur.toGo ? Object.assign({}, x) : cur;
      keep.arv = cur.arv + x.arv; keep.plans = cur.plans + 1; keep.pastDue = Math.max(cur.pastDue || 0, x.pastDue || 0);
      if (keep.svc.indexOf(' + ') < 0 || keep.plans > 1) keep.svc = [...new Set(String(cur.svc).split(' + ').concat([x.svc]))].join(' + ');
      by.set(k, keep);
    });
    return [...by.values()];
  };
  // 31+ days past due = off the board (per Isaac, Dec 1): collections is already working those customers and a renewal is
  // unlikely. Worst plan on the account decides. They come back on their own once the balance is paid.
  { const merged = _oneCust(expiring.concat(past)).filter(x => !(x.pastDue >= RENEWAL_PASTDUE_OFF)); expiring.length = 0; past.length = 0;
    merged.forEach(x => (x.pastBy < 0 ? expiring : past).push(x)); }
  // No ACV ordering anywhere on this page (per Isaac, Oct 28): every customer gets called, no whale hunting.
  expiring.sort((a, b) => a.toGo - b.toGo);
  past.sort((a, b) => a.pastBy - b.pastBy);
  const arrOf = (L) => L.reduce((a, x) => a + x.arv, 0);

  // Renewed via the CRM (a Renewal-source sub is active) — surfaced in the
  // Renewed column as read-only cards so the board shows the whole picture.
  const crmRenewed = [];
  const _seenCrm = new Set();
  rows.forEach(r => {
    if (!isActive(r) || !r.customer_id || !renewedCust.has(r.customer_id) || _seenCrm.has(r.customer_id)) return;
    if (!RENEWAL_SRC_RE.test(String(r.subscription_source || ''))) return;
    _seenCrm.add(r.customer_id);
    crmRenewed.push({ id: r.customer_id, name: _custDisplayName(r), office: r.office_name || '—', phone: r.phone || '', svc: r.subscription, arv: Number(r.annual_recurring_value) || 0, len: Number(r.agreement_length) || 0, mo: 0, toGo: 0, pastBy: 0, autopay: true, pastDue: 0, crm: true, since: r.sold_date || '', soldBy: String(r.sold_by || '').trim() });
  });
  crmRenewed.sort((a, b) => String(b.since).localeCompare(String(a.since)));

  // ── PIPELINE BOARD (per Isaac, Sep 2026) — four stages, kanban style.
  // Stage lives in renewal_worklog.result (shared, instant). Legacy
  // dispositions map onto the stages so nothing already worked is lost:
  // No Answer / Follow Up → Contacting, Resigned → Renewed.
  const LOG = state._renewalLog || {};
  // Not Interested wears off after 12 months (per Isaac, Dec 1): a customer still active a year after declining goes back
  // to Eligible as a fresh card (attempts start over). The clock runs from the day they were marked, not from later note
  // edits. The stored row is left as it was; the next logged call overwrites it.
  const logOf = (x) => {
    const g = LOG[String(x.id)] || {};
    // A rep's "Renewed" has to show up in FieldRoutes as a Renewal-source subscription (per Isaac, Dec 1). A customer
    // with one is already off this list (they are the CRM cards in Renewed), so a card still here 14 days after being
    // marked has no renewal in FieldRoutes: it goes back to Eligible, flagged, on top of the call order.
    if (g.result === 'Renewed' || g.result === 'Resigned') {
      const at0 = Date.parse(g.last_attempt_at || g.updated_at || '');
      if (isNaN(at0) || Date.now() - at0 < RENEWAL_UNCONFIRMED_MS) return g;
      return Object.assign({}, g, { result: '', _unconfirmed: String(g.last_attempt_at || g.updated_at).slice(0, 10) });
    }
    // Hard to Reach wears off after 3 months (per Isaac, Dec 4; first set at 6, then "SHOULD just stay there until 3
    // months has gone by"). A card with 3+ attempts and no follow-up booked whose last try is 3 months old goes back to Eligible as
    // a fresh card (attempts start over). "Still active" needs no check here: a customer whose plan is no longer active
    // is not on this board at all. The stored row is left as it was; the next logged call overwrites it.
    if (!/^Not Interested/.test(String(g.result || '')) && (Number(g.attempts) || 0) >= RENEWAL_HARD_AT && !_renewalFollowUpKey(g)) {
      const atH = Date.parse(g.last_attempt_at || g.updated_at || '');
      if (!isNaN(atH) && Date.now() - atH >= RENEWAL_HARD_BACK_MS) return Object.assign({}, g, { result: '', attempts: 0, last_attempt_at: '', _backHard: true, _backFrom: String(g.last_attempt_at || g.updated_at).slice(0, 10) });
    }
    if (!/^Not Interested/.test(String(g.result || ''))) return g;
    const at = Date.parse(g.last_attempt_at || g.updated_at || '');
    if (isNaN(at) || Date.now() - at < RENEWAL_NOTINT_BACK_MS) return g;
    return Object.assign({}, g, { result: '', attempts: 0, last_attempt_at: '', _backFrom: String(g.last_attempt_at || g.updated_at).slice(0, 10) });
  };
  // Four stages (per Isaac, Nov 11): a No Contact column — the moment a rep logs a call as No answer the card moves
  // there (ready-to-retry first: oldest attempt on top, tried today at the bottom). Follow-ups keep their day and
  // time in Eligible, where a due follow-up pops to the top. The 5th no answer → Not Interested, as before.
  const STAGES = [
    { key: 'Eligible',       label: 'Eligible',       emoji: '🟢', color: '#5F6C5B', bg: 'rgba(95,108,91,.10)',  blurb: 'Final 2 months of the agreement (signed date + contract length), or past term and month-to-month · any recurring plan · never renewed before · no Sentricon, no one-time. Newest onto the board first. A no-answer adds a call attempt and sinks to the bottom for 2 days, then comes back up; at ' + RENEWAL_HARD_AT + ' attempts the card moves to Hard to Reach' },
    // Needs Follow Up is its own column again (per Isaac, Dec 3): every card with a follow-up day and time, the ones
    // that have come due on top (by time), then the booked ones by when they come due. Before this they sat inside Eligible.
    { key: 'Needs Follow Up', label: 'Needs Follow Up', emoji: '⏰', color: '#7C3AED', bg: 'rgba(124,58,237,.10)', blurb: 'A rep set a day and time to call back. Due ones on top, then the rest by when they come due. A missed follow-up re-books for the next weekday twice, then goes back into Eligible. Follow-ups stay with the branch, whoever is assigned to it' },
    // (No Contact column removed, per Isaac Dec 4: "my fear is once customers move to no contact, theyll just not get
    // called again". A no-answer stays in Eligible: +1 call attempt, bottom of the list for 2 days, then back in its
    // place in the order so it gets called again. The 5th no answer still goes to Not Interested. Rows already saved
    // as 'No Contact' are read as Eligible; nothing stored was changed.)
    // Hard to Reach (per Isaac, Dec 4: "as soon as a customer reaches like 3 contact attempts ... a dont bother too
    // much type stage"). A card with RENEWAL_HARD_AT or more call attempts and no follow-up booked sits here instead of
    // going back into Eligible, so fresh customers are not buried under repeat tries. Still callable: ready-to-retry
    // (oldest attempt) on top. The 5th no answer still moves it to Not Interested.
    { key: 'Hard to Reach',  label: 'Hard to Reach',  emoji: '📵', color: '#A9441F', bg: 'rgba(169,68,31,.10)',   blurb: RENEWAL_HARD_AT + ' or more call attempts with no result. Out of the main list so new customers get worked first; still worth a try now and then. Oldest attempt on top. Back to Eligible with a clean count 3 months after the last try. The ' + RENEWAL_NOANSWER_MAX + 'th no answer moves them to Not Interested' },
    { key: 'Renewed',        label: 'Renewed',        emoji: '✅', color: 'var(--ok)', bg: 'rgba(95,108,91,.10)',  blurb: 'Re-signed. CRM cards came in through a Renewal source in FieldRoutes. A card a rep marked waits here 14 days for that subscription, then goes back to Eligible flagged' },
    { key: 'Not Interested', label: 'Not Interested', emoji: '❌', color: '#DC2626', bg: 'rgba(220,38,38,.10)',  blurb: 'Declined — nobody calls them again for 12 months. Still an active customer after that: back to Eligible' },
  ];
  const stageOf = (x) => {
    const r = String(logOf(x).result || '');
    if (r === 'Renewed' || r === 'Resigned') return 'Renewed';
    if (/^Not Interested/.test(r)) return 'Not Interested';   // incl. 'Not Interested · no answer x5'
    if (_renewalFollowUpKey(logOf(x))) return 'Needs Follow Up';
    if ((Number(logOf(x).attempts) || 0) >= RENEWAL_HARD_AT || r === 'Hard to Reach') return 'Hard to Reach';
    return 'Eligible';
  };
  const q = String(state._renewalQ || '').trim().toLowerCase();
  let fBranch = String(state._renewalBranch || '');
  // Window (default per Isaac): the accounts ENDING within 2 months — reach
  // them before the cancellation call. Past-term (month-to-month) and All are a click away.
  const fWin = 'all';   // window picker removed (per Isaac, Oct 28) — every eligible account, in priority order
  const inWin = (x) => x.crm || fWin === 'all' || (fWin === 'ending' ? x.pastBy < 0 : x.pastBy >= 0);
  const matchQ = (x) => (!q || String(x.name).toLowerCase().includes(q) || String(x.id).includes(q) || String(x.phone || '').includes(q) || String(x.office).toLowerCase().includes(q))
    && (!fBranch || String(x.office) === fBranch) && inWin(x) && (!state._spanishOnly || _isSpanish(x.id, x.svc));
  const allRecs = expiring.concat(past);
  // Branch only (per Isaac, Oct 28): nobody works renewals out of All offices. Default = the viewer's own office,
  // else the first branch; the pick is kept for the session.
  const allBranches = [...new Set(allRecs.map(x => String(x.office || '')).filter(Boolean))].sort();
  const branches = renewalMyBranches(allBranches);   // an assigned rep only gets their own branches
  if (!branches.includes(fBranch)) {
    const mine = String((state.profile && (state.offices || []).find(o => String(o.id) === String(state.profile.office_id)) || {}).name || '').trim().toLowerCase();
    const meId = String((state.profile && state.profile.id) || ''), BR = renewalBranchReps();
    const assigned = branches.find(b => (BR[_renewalBranchKey(b)] || []).includes(meId));
    fBranch = assigned || branches.find(b => b.trim().toLowerCase() === mine) || branches[0] || '';
    state._renewalBranch = fBranch;
  }
  const cols = {}; STAGES.forEach(s => cols[s.key] = []);
  allRecs.forEach(x => cols[stageOf(x)].push(x));
  cols.Renewed = cols.Renewed.concat(crmRenewed);
  const touched = (x) => String(logOf(x).updated_at || '');
  const _today = _renewalToday(), _now = new Date();
  cols.Eligible.forEach(x => { const g = logOf(x); x._tier = _renewalTierOf(x, g, _today); x._lane = g._unconfirmed ? 0 : _renewalLane(g, _now); });
  cols.Eligible.sort((a, b) => a._lane - b._lane
    || (a._lane === 0 ? _renewalFollowUpKey(logOf(a)).localeCompare(_renewalFollowUpKey(logOf(b)))
      : a._lane === 2 ? String(_renewalLastAttempt(logOf(a)) || '').localeCompare(String(_renewalLastAttempt(logOf(b)) || ''))
      : a._lane === 3 ? _renewalFollowUpKey(logOf(a)).localeCompare(_renewalFollowUpKey(logOf(b)))
      : _renewalPriority(a, b, logOf)));
  cols['Needs Follow Up'].forEach(x => { x._lane = _renewalFollowUpDue(logOf(x), _now) ? 0 : 3; });
  // Due first, then within each: the viewer's own follow-ups ahead of everyone else's, then by when they come due.
  const _meF = String((state.profile && state.profile.id) || ''), _mineF = (x) => (_renewalFollowUpFor(logOf(x)) === _meF ? 0 : 1);
  cols['Needs Follow Up'].sort((a, b) => a._lane - b._lane || _mineF(a) - _mineF(b) || _renewalFollowUpKey(logOf(a)).localeCompare(_renewalFollowUpKey(logOf(b))));
  ['Renewed', 'Not Interested'].forEach(k => cols[k].sort((a, b) => touched(b).localeCompare(touched(a))));
  cols['Hard to Reach'].sort((a, b) => String(_renewalLastAttempt(logOf(a)) || '').localeCompare(String(_renewalLastAttempt(logOf(b)) || '')) || _renewalPriority(a, b, logOf));   // ready to retry (oldest attempt) first
  // A follow-up coming due while the board is open re-sorts it on time (per Isaac: the card pops to the top).
  _renewalScheduleDue(cols.Eligible.concat(cols['Needs Follow Up']).map(x => logOf(x)), _now);
  // Renewed → checked against FieldRoutes (per Isaac, Oct 28). A rep's "Renewed" is a claim until FieldRoutes has a
  // Renewal-source plan on the customer; the moment it does (next snapshot, ~30 min in selling hours) the customer
  // leaves the eligible list and shows as a CRM card. So a rep-marked card still on the board = not in FieldRoutes yet.
  const RENEW_VERIFY_DAYS = 7;
  const verifyChip = (x, g) => {
    if (x.crm || stageOf(x) !== 'Renewed') return null;
    const days = g.updated_at ? Math.floor((Date.now() - Date.parse(g.updated_at)) / 86400000) : 0;
    const late = days >= RENEW_VERIFY_DAYS;
    return el('span', { class: 'text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md shrink-0 whitespace-nowrap',
      style: late ? { background: 'rgba(220,38,38,.12)', color: '#DC2626' } : { background: 'rgba(169,68,31,.14)', color: '#A9441F' },
      title: late ? 'Marked renewed ' + days + ' days ago and FieldRoutes still has no renewal on this customer — check it was entered (Renewal source)' : 'Marked renewed — waiting for the renewal to show up in FieldRoutes' },
      late ? '⚠ Not in FieldRoutes · ' + days + 'd' : '⏳ Awaiting FieldRoutes');
  };
  const moveTo = (x, stage) => {
    if (x.crm) return;
    // A follow-up needs a day and time, so moving a card to Needs Follow Up opens its call log on that outcome.
    if (stage === 'Needs Follow Up') { if (stageOf(x) === stage) return; state._renewalOpenCard = String(x.id); state._renewalDispOpen = String(x.id); state._renewalDispPick = 'callback'; state._renewalDispDate = ''; state._renewalDispTime = ''; state._renewalDispFor = null; mountApp(); return; }
    _renewalLogSave(x.id, Object.assign({ result: stage === 'Eligible' ? '' : stage }, stage === 'No Contact' || stage === 'Not Interested' || stage === 'Renewed' ? { last_attempt_at: new Date().toISOString() } : {}));   // a drag into No Contact stamps the try so the column sorts it
    mountApp();
  };
  const dragKey = { cur: null };
  const CARD_LIMIT = 120;

  const card = (x, stage) => {
    const g = logOf(x);
    const open = state._renewalOpenCard === String(x.id);
    const taken = x.crm ? '' : ((state._renewalClaims || {})[String(x.id)] || '');
    const endTxt = x.crm ? ('renewed ' + (x.since ? String(x.since).slice(0, 10) : '')) : x.pastBy >= 0 ? ('term ended ' + x.endMonth + ' · ' + x.pastBy.toFixed(1) + ' mo ago') : ('term ends ' + x.endMonth);
    const endColor = x.crm ? 'var(--ok)' : x.pastBy >= 0 ? '#DC2626' : x.toGo < 1 ? '#DC2626' : '#A9441F';
    const stageSel = el('select', {
      class: 'rounded-md border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer',
      style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      title: 'Move to a stage',
      onclick: (e) => e.stopPropagation(),
      onchange: (e) => moveTo(x, e.target.value),
    }, ...STAGES.map(s => { const o = el('option', { value: s.key }, s.emoji + ' ' + s.label); if (s.key === stage) o.selected = true; return o; }));
    // Where the card is in the Eligible rotation (per Isaac, Nov 4): follow-up due / booked, or cooling off after a try.
    const laneLine = (() => {
      if (x.crm) return null;
      const fu = _renewalFollowUpKey(g), la = _renewalLastAttempt(g);
      if (stage === 'Hard to Reach') return la ? el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '📵 no answer · tried ' + _renewalAgo(la)) : null;
      if (stage !== 'Eligible' && stage !== 'Needs Follow Up') return null;
      const fwho = _renewalFollowUpFor(g), fname = fwho ? (String(fwho) === String((state.profile && state.profile.id) || '') ? 'you' : (_renewalRepName(fwho) || 'assigned')) : '';
      const lbl = String(_renewalCallbackLabel(g)).replace(/\s*\u00b7\s*to:[0-9a-fA-F-]+/g, '');
      if (x._lane === 0) return el('span', { class: 'text-[10px] font-black', style: { color: '#7C3AED' } }, '⏰ Follow up now · ' + lbl + (fname ? ' · ' + fname : ''));
      if (x._lane === 3) return el('span', { class: 'text-[10px] font-bold', style: { color: '#7C3AED' } }, '📅 Follow up ' + lbl + (fname ? ' · ' + fname : ''));
      if (x._lane === 2 && la) return el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '📵 tried ' + _renewalAgo(la) + ' · back up ' + _renewalAgo(new Date(Date.parse(la) + RENEWAL_COOLDOWN_MS)));
      return null;
    })();
    const c = el('div', {
      class: 'rounded-xl border p-2.5 flex flex-col gap-1.5 transition' + (x.crm ? '' : ' cursor-grab'),
      draggable: x.crm ? 'false' : 'true',
      style: { borderColor: taken ? '#A9441F' : 'var(--text)', borderWidth: '1.5px', background: 'var(--card)', opacity: x.crm ? '.85' : taken && !open ? '.55' : '1' },
      ondragstart: (e) => { if (x.crm) { e.preventDefault(); return; } dragKey.cur = x; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(x.id)); } catch { /* ignore */ } c.style.opacity = '.5'; },
      ondragend: () => { c.style.opacity = '1'; dragKey.cur = null; },
      onclick: () => { state._renewalOpenCard = open ? null : String(x.id); mountApp(); },
    },
      // Two reps on one branch (per Isaac, Dec 3): a card another rep has open is dimmed on everyone else's board, and
      // opening it anyway says so at the top, so nobody dials a customer who is already on the phone with RIDD.
      taken && open ? el('div', { class: 'text-[11px] font-bold rounded-md px-2 py-1', style: { background: 'rgba(220,38,38,.10)', color: '#DC2626' } }, taken + ' has this customer open right now \u2014 pick another so they are not called twice') : null,
      // Two sides (per Isaac, Dec 4, picked from the mockups): left is who to call (name, customer #, office, plan,
      // phone with its copy button); right is a fixed panel with the three numbers that say why it matters, each with
      // its own label and always in the same place: term end, tenure, ACV.
      el('div', { class: 'grid', style: { gridTemplateColumns: 'minmax(0, 1fr) 104px', columnGap: '10px', alignItems: 'stretch' } },
        el('div', { class: 'flex flex-col gap-1 min-w-0' },
          // The name keeps at least 96px; a chip that does not fit beside it (e.g. "Awaiting FieldRoutes") drops to
          // its own line instead of squeezing the name to one letter per line (per Isaac, Dec 8).
          el('div', { class: 'flex items-start', style: { flexWrap: 'wrap', columnGap: '6px', rowGap: '4px' } },
            el('div', { class: 'text-xs font-bold', style: { flex: '1 1 96px', minWidth: '96px', overflowWrap: 'break-word' } }, x.name),
            x.crm ? null : _renewalClaimChip(x.id),
            _spanishChip(x.id, x.svc),
            verifyChip(x, g),
            x.crm ? el('span', { class: 'text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md shrink-0', style: /^(Renewed|Resigned)$/.test(String(g.result || '')) ? { background: 'rgba(95,108,91,.12)', color: 'var(--ok)', border: '1px solid transparent' } : { background: 'transparent', color: 'var(--ok)', border: '1px solid var(--ok)' }, title: /^(Renewed|Resigned)$/.test(String(g.result || '')) ? 'Confirmed in FieldRoutes · logged by ' + (g.worked_by || 'a rep') : 'Renewed through a Renewal source in FieldRoutes' + (x.soldBy ? ' \u00b7 sold by ' + x.soldBy + ' \u00b7 not logged on this board' : '') }, /^(Renewed|Resigned)$/.test(String(g.result || '')) ? (g.worked_by ? '✓ ' + g.worked_by.split(' ')[0] : '✓ Confirmed') : (x.soldBy ? '✓ ' + _renewalFirstName(x.soldBy) : 'CRM'))   /* not logged on the board: the rep who sold the renewal in FieldRoutes (per Isaac, Dec 4); CRM only when FieldRoutes names nobody */   /* "FieldRoutes" dropped from the chip per Isaac, Dec 4; the hover still says it is confirmed in FieldRoutes */
              : (g.attempts ? el('span', { class: 'text-[9px] font-bold px-1.5 py-0.5 rounded-md shrink-0 tabular-nums', style: { background: 'var(--card-2)', color: 'var(--text-muted)' }, title: 'Call attempts' }, '📞 ' + g.attempts) : null)),
          el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)', overflowWrap: 'anywhere' } }, '#' + x.id + ' \u00b7 ' + _titleCaseWords(x.office) + (x.svc ? ' \u00b7 ' + x.svc : '')),
          _custAddressEl(x.id),
          (() => { const t = (x.autopay ? '' : 'no autopay') + (x.pastDue > 0 ? (x.autopay ? '' : ' \u00b7 ') + x.pastDue + 'd past due' : ''); return t ? el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, t) : null; })(),
          (g._unconfirmed && !x.crm) ? el('div', { class: 'text-[10px] font-bold', style: { color: 'var(--danger, #DC2626)' } }, '\u26a0 Marked renewed ' + g._unconfirmed + (g.worked_by ? ' by ' + g.worked_by.split(' ')[0] : '') + ' \u00b7 no Renewal subscription in FieldRoutes') : null,
          laneLine,
          // Phone with its copy button, at the bottom of the left side (per Isaac, Dec 4).
          el('div', { style: { marginTop: 'auto', paddingTop: '2px' } }, x.phone ? phoneCopyEl(x.phone, 'text-[13px] font-black')
                  : el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'no phone on file'))),
        (() => { const stat = (label, value, color, sub) => el('div', {},
            el('div', { class: 'text-[8px] font-bold uppercase tracking-wider', style: { color: 'var(--text-subtle)' } }, label),
            el('div', { class: 'text-[12px] font-black tabular-nums whitespace-nowrap', style: color ? { color } : {} }, value),
            sub ? el('div', { class: 'text-[9px] tabular-nums', style: { color: 'var(--text-subtle)' } }, sub) : null);
          const tn = _custTenureMonths(x.id);
          return el('div', { class: 'rounded-lg flex flex-col justify-center', style: { background: 'var(--card-2)', padding: '8px 10px', rowGap: '6px', border: '1.5px solid var(--text)' }, title: endTxt },
            stat(x.crm ? 'Renewed' : x.pastBy >= 0 ? 'Term ended' : 'Term ends', x.crm ? (x.since ? String(x.since).slice(0, 10) : '\u2014') : x.endMonth, endColor, !x.crm && x.pastBy >= 0 ? x.pastBy.toFixed(1) + ' mo ago' : null),
            stat('Tenure', tn == null ? '\u2014' : Math.floor(tn) + ' mo'),
            stat('Avg ARR / account', fmt.usd0(x.arv))); })()),
      open && !x.crm ? el('div', { class: 'flex flex-col gap-1.5 pt-1.5 border-t', style: { borderColor: 'var(--border)' }, onclick: (e) => e.stopPropagation() },
        _spanishToggleBtn(x.id, x.svc),
        // How did the call go? — the outcomes, full width. The stage menu and the "Log the call" button are gone (per
        // Isaac, Dec 3): an outcome IS the stage move, and it counts the attempt. Drag still moves a card by hand.
        _renewalDispPanel(x, g, { today: _today, assignees: _renewalAssignees(x.office), save: (patch, msg) => { _renewalLogSave(x.id, patch); if (msg) toast(msg, 'success'); mountApp(); } }),
        // A follow-up can be handed to another rep without logging a call (per Isaac, Dec 3).
        stage === 'Needs Follow Up' ? (() => { const cur = _renewalFollowUpFor(g), opts = _renewalAssignees(x.office), meId2 = String((state.profile && state.profile.id) || '');
          return el('div', { class: 'flex items-center gap-1.5 text-[10px]', style: { color: 'var(--text-subtle)' } }, el('span', {}, 'Follow-up assigned to'),
            el('select', { class: 'rounded-md border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onclick: (e) => e.stopPropagation(),
              onchange: (e) => { _renewalLogSave(x.id, { result: _renewalFollowUpWith(g.result, e.target.value) }); toast('Follow-up ' + (e.target.value ? 'assigned to ' + (_renewalRepName(e.target.value) || 'them') : 'open to anyone on the branch'), 'success'); mountApp(); } },
              el('option', { value: '', selected: !cur }, 'Anyone on the branch'),
              ...(cur && !opts.some(p => p.id === cur) ? [{ id: cur, name: _renewalRepName(cur) || 'Someone off this branch' }] : []).concat(opts).map(p => el('option', { value: p.id, selected: p.id === cur }, p.id === meId2 ? 'Me (' + p.name.split(' ')[0] + ')' : p.name)))); })() : null,
        // Call attempts, read only (per Isaac, Dec 4: the -1 / +1 buttons are gone, since every outcome already logs the attempt).
        el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Call attempts ', el('span', { class: 'text-[12px] font-black tabular-nums', style: { color: 'var(--text)' } }, (Number(g.attempts) || 0) + ' of ' + RENEWAL_NOANSWER_MAX)),
        stage !== 'Eligible' && stage !== 'Hard to Reach' ? el('button', { class: 'self-start text-[10px] font-semibold', style: { color: 'var(--text-muted)', background: 'transparent' }, title: 'Put this card back in Eligible (clears the outcome; attempts are kept)', onclick: (e) => { e.stopPropagation(); moveTo(x, 'Eligible'); } }, '\u21a9 Back to Eligible') : null,
        el('input', { class: 'rounded-lg border px-2 py-1 text-[11px] w-full', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, placeholder: 'notes…', value: g.notes || '',
          onchange: (e) => _renewalLogSave(x.id, { notes: e.target.value }) }),
        g._backFrom ? el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, g._backHard ? 'Was hard to reach \u00b7 last tried ' + g._backFrom + ' \u00b7 back after 3 months' : 'Said not interested on ' + g._backFrom + ' \u00b7 back after 12 months') : null,
        g.worked_by ? el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'last touched by ' + g.worked_by.split(' ')[0] + (g.updated_at ? ' · ' + String(g.updated_at).slice(0, 10) : '')) : null)
        : (open && x.crm ? el('div', { class: 'text-[10px] pt-1.5 border-t', style: { borderColor: 'var(--border)', color: 'var(--text-subtle)' } }, 'Renewed through a Renewal source in FieldRoutes — nothing to work here.') : null),
      !open && g.notes ? el('div', { class: 'text-[10px] truncate', style: { color: 'var(--text-muted)' } }, '✎ ' + g.notes) : null);
    return c;
  };

  const column = (s) => {
    const L = cols[s.key].filter(matchQ);
    // Booked follow-ups (per Isaac, Nov 19 — "I clicked on a card that had a scheduled call back and it just
    // disappeared"): a follow-up booked for later sorted under the whole rotation, past the 120-card cap, so it
    // vanished until it came due. They now sit in their own strip right under the due ones, never capped.
    const booked = s.key === 'Eligible' ? L.filter(x => x._lane === 3) : [];
    const due = s.key === 'Eligible' ? L.filter(x => x._lane === 0) : [];
    const rest = s.key === 'Eligible' ? L.filter(x => x._lane !== 3 && x._lane !== 0) : L;
    const shownN = state['_renewalMore_' + s.key] ? rest.length : Math.min(rest.length, CARD_LIMIT);
    const bookedOpen = state._renewalBookedOpen !== false;
    const strip = booked.length ? [el('button', { class: 'flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[10px] font-black uppercase tracking-wider', style: { background: 'rgba(124,58,237,.10)', color: '#7C3AED' },
        onclick: () => { state._renewalBookedOpen = !bookedOpen; mountApp(); } }, el('span', {}, '📅 Follow-ups booked · ' + booked.length), el('span', {}, bookedOpen ? '▴' : '▾')),
      ...(bookedOpen ? booked.map(x => card(x, s.key)) : []),
      rest.length ? el('div', { class: 'text-[10px] font-black uppercase tracking-wider px-1 pt-1', style: { color: 'var(--text-subtle)' } }, 'Call order') : null] : [];
    const body = _colKeep(el('div', { class: 'flex flex-col gap-2 p-2 overflow-y-auto', style: { maxHeight: '68vh', minHeight: '120px' } },
      ...(L.length ? [...due.map(x => card(x, s.key)), ...strip, ...rest.slice(0, shownN).map(x => card(x, s.key))] : [el('div', { class: 'text-[11px] text-center py-6', style: { color: 'var(--text-subtle)' } }, 'Nothing here' + (q ? ' for “' + q + '”' : ''))]),
      rest.length > shownN ? el('button', { class: 'rounded-lg border px-2 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: () => { state['_renewalMore_' + s.key] = true; mountApp(); } }, 'Show all ' + rest.length.toLocaleString()) : null), 'r:' + s.key);
    const col = el('div', { class: 'rounded-2xl border flex flex-col min-w-0', style: { borderColor: 'var(--text)', borderWidth: '1.5px', background: 'var(--card-2)', overflow: 'hidden' },
      ondragover: (e) => { if (!dragKey.cur) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; col.style.outline = '2px solid ' + s.color; },
      ondragleave: () => { col.style.outline = ''; },
      ondrop: (e) => { e.preventDefault(); col.style.outline = ''; if (dragKey.cur) moveTo(dragKey.cur, s.key); },
    },
      el('div', { class: 'px-3 py-2 rounded-t-2xl', style: { background: s.bg }, title: s.blurb },
        el('div', { class: 'flex items-center justify-between gap-2' },
          el('div', { class: 'text-xs font-black truncate' }, s.emoji + ' ' + s.label),
          el('div', { class: 'text-[10px] font-bold tabular-nums shrink-0', style: { color: s.color } }, L.length.toLocaleString())),
        el('div', { class: 'text-[10px] tabular-nums', style: { color: 'var(--text-muted)' } }, fmt.usd0(arrOf(L)) + ' ARR')),
      body);
    return col;
  };

  const exportAll = el('button', {
    class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
    style: { background: 'var(--accent)', color: 'var(--accent-text)' },
    onclick: () => _reportingCsvDownload('renewals-pipeline.csv',
      ['Stage', 'Customer ID', 'Customer Name', 'Phone', 'Office Name', 'Subscription Type', 'ARV', 'Contract', 'Months In', 'Months To Term End', 'Auto Pay', 'Days Past Due', 'Attempts', 'Office Rep', 'Notes', 'Updated'],
      STAGES.flatMap(s => cols[s.key].map(x => { const g = logOf(x); return [s.key, x.id, x.name, x.phone, x.office, x.svc, Math.round(x.arv), x.len, x.mo.toFixed(1), x.crm ? '' : x.toGo.toFixed(1), x.autopay ? 'Yes' : 'No', x.pastDue, g.attempts || 0, g.worked_by || '', g.notes || '', g.updated_at || '']; }))),
  }, '⬇ Export board');
  const search = el('input', {
    class: 'rounded-lg border px-2.5 py-1 text-[11px]', type: 'search', placeholder: 'Search name, #id, phone, office…', value: state._renewalQ || '',
    style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', minWidth: '220px' },
    oninput: (e) => { state._renewalQ = e.target.value; clearTimeout(state._renewalQT); state._renewalQT = setTimeout(mountApp, 250); },
  });
  const worked = allRecs.filter(x => stageOf(x) !== 'Eligible').length;
  const renewedManual = cols.Renewed.filter(x => !x.crm).length;
  const selCls = 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer';
  const selSty = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const branchSel = el('select', { class: selCls, style: selSty, onchange: (e) => { state._renewalBranch = e.target.value; mountApp(); } },
    ...branches.map(b => el('option', { value: b, selected: fBranch === b }, _titleCaseWords(b))));
  // Board only (per Isaac, Nov 4): the call-queue view is gone; the board carries the queue's order inside Eligible.
  _renewalClaimTrack(state._renewalOpenCard || null);
  const scoreboard = (() => {
    const me = (state.profile && state.profile.full_name) || '';
    let tCalls = 0, tRenewed = 0, mCalls = 0, mRenewed = 0;
    Object.values(LOG).forEach(g => {
      if (!g || /^[hbs]:/.test(String(g.customer_id || '')) || _renewalLocalDay(g.updated_at) !== _today) return;
      const ren = g.result === 'Renewed' || g.result === 'Resigned';
      tCalls++; if (ren) tRenewed++;
      if (me && g.worked_by === me) { mCalls++; if (ren) mRenewed++; }
    });
    return el('span', { class: 'text-[11px] tabular-nums', style: { color: 'var(--text-muted)' } },
      'Today: ', el('b', {}, String(mCalls)), ' calls · ', el('b', { style: { color: 'var(--ok)' } }, String(mRenewed)), ' renewed (you) · team ', el('b', {}, String(tCalls)), ' / ', el('b', { style: { color: 'var(--ok)' } }, String(tRenewed)));
  })();
  if (opts.compact) {
    return el('div', { class: 'flex flex-col gap-3' },
      // Header is the search, the office picker and who works that office (per Isaac, Dec 1 — today's call count, the
      // eligible/ARR line and Export board came off).
      // Phones (per Isaac, Dec 12 2026: "swap atlanta up above the search bar, have the search bar span the whole row,
      // and then put the branch to the right of assign reps button"): who works the office, Assign reps and the office
      // picker on the first row; the search on a row of its own under it.
      (() => { let phone = false; try { phone = window.matchMedia('(max-width: 640px)').matches; } catch (e) { phone = false; }
        if (!phone) { const n = STAGES.length; search.style.flex = 'none'; search.style.boxSizing = 'border-box'; search.style.minWidth = '0'; search.style.width = 'calc((100% - ' + ((n - 1) * 12) + 'px) / ' + n + ')';   // as wide as the Eligible column (per Isaac, Dec 17 2026)
          return el('div', { class: 'flex items-center gap-2 flex-wrap' }, ...[search, el('span', { style: { marginLeft: 'auto' } }), renewalBranchRepsLine(fBranch, allBranches), _spanishFilterBtn(), branchSel].filter(Boolean)); }   // Spanish only to the right of Assign reps (per Isaac, Dec 17 2026)   // office on the right, Assign reps to its left (per Isaac, Dec 4)
        search.style.width = '100%'; search.style.minWidth = '0'; search.style.boxSizing = 'border-box';
        return el('div', { class: 'flex flex-col', 'data-renewal-head': 'phone', style: { gap: '8px' } },
          el('div', { class: 'flex items-center gap-2 flex-wrap' }, ...[renewalBranchRepsLine(fBranch, allBranches), branchSel, _spanishFilterBtn()].filter(Boolean)), search); })(),
      el('div', { class: 'grid gap-3 renewal-board', style: { gridTemplateColumns: 'repeat(' + STAGES.length + ', minmax(0, 1fr))' } }, ...STAGES.map(column)));
  }
  return el('div', { class: 'flex flex-col gap-4' },
    el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-start justify-between gap-3 flex-wrap' },
        el('div', {},
          el('h2', { class: 'text-lg font-bold' }, '🔁 Renewals pipeline'),
          el('p', { class: 'text-xs mt-0.5', style: { color: 'var(--text-muted)' } },
            'Eligible = inside the final 2 months of the contract (start date + contract length) or past term and still month-to-month, never renewed before (any Renewal-source sub on the account rules it out), and not Sentricon. Refreshes from the CRM sync. Eligible is the call order: follow-ups due on top, then priority. A call logged as No answer adds a call attempt and keeps the card in Eligible: bottom of the list for 2 days, then back up to be called again; the 5th no answer moves it to Not Interested. Click a card to log the call. Drag a card between stages or use the stage picker on it; attempts and notes save instantly for everyone.')),
        el('div', { class: 'flex items-center gap-2 flex-wrap' }, search, branchSel, exportAll,
          el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'What the calls on this tab have produced', onclick: () => openLoyaltyResults('renewals', fBranch) }, 'Results'))),
      el('div', { class: 'flex gap-x-4 gap-y-1 flex-wrap mt-2 text-[11px] tabular-nums', style: { color: 'var(--text-muted)' } },
        el('span', {}, el('b', {}, allRecs.length.toLocaleString()), ' eligible contracts · ', el('b', {}, fmt.usd0(arrOf(allRecs))), ' ARR in play'),
        el('span', {}, el('b', {}, worked.toLocaleString()), ' worked · ', el('b', { style: { color: 'var(--ok)' } }, renewedManual.toLocaleString()), ' marked renewed, awaiting FieldRoutes'),
        crmRenewed.length ? el('span', {}, el('b', {}, crmRenewed.length.toLocaleString()), ' renewed via a Renewal source in the CRM · ', el('b', {}, fmt.usd0(arrOf(crmRenewed))), ' ARR') : null,
        scoreboard)),
    el('div', { class: 'grid gap-3 renewal-board', style: { gridTemplateColumns: 'repeat(' + STAGES.length + ', minmax(0, 1fr))' } }, ...STAGES.map(column)));
}

// ── RENEWAL CALL QUEUE (per Isaac, Oct 12) ─────────────────────────────
// Reps get one ordered list of who to call next instead of a stage board.
// The churn report shows the biggest loss at months 11–12 of customer life
// (the first contract ending), and renewals can be signed 2 months before
// the term ends — so first-contract accounts inside that window go first,
// then other contracts ending, then the newly month-to-month, and long
// month-to-month customers (who mostly stay anyway) last.
// Outcomes save to renewal_worklog.result: '' (to call) · Contacting (no
// answer, attempts++) · 'Callback YYYY-MM-DD' · Renewed · Not Interested.
// The board is still one click away for managers.
const RENEWAL_TIERS = [
  { key: 0, label: 'Callback due',             short: 'Callback',    color: '#7C3AED', bg: 'rgba(124,58,237,.10)', blurb: 'Promised a callback for today or earlier' },
  { key: 1, label: 'First contract ending',    short: 'Month 11–12', color: '#DC2626', bg: 'rgba(220,38,38,.10)',  blurb: 'Final 2 months of the first agreement — the churn spike at months 11–12 of customer life' },
  { key: 2, label: 'Contract ending',          short: 'Ending',      color: '#A9441F', bg: 'rgba(169,68,31,.10)',  blurb: 'Final 2 months of a longer or later agreement' },
  { key: 3, label: 'Just out of contract',     short: 'Just M2M',    color: '#A9441F', bg: 'rgba(169,68,31,.10)',   blurb: 'Term ended in the last 3 months — now month-to-month' },
  { key: 4, label: 'Long-term month-to-month', short: 'Long M2M',    color: '#5F6C5B', bg: 'rgba(95,108,91,.10)',  blurb: 'Out of contract 3+ months — usually loyal; call once the list above is clear' },
];
const RENEWAL_FIRST_LIFE_MAX = 14;   // months of customer life that still count as the first contract
function _renewalYmd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function _renewalToday() { return _renewalYmd(new Date()); }
function _renewalLocalDay(iso) { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? String(iso).slice(0, 10) : _renewalYmd(d); }
function _renewalCallback(g) { const m = /^Callback\s+(\d{4}-\d{2}-\d{2})/.exec(String((g && g.result) || '')); return m ? m[1] : ''; }
// Callback time + missed follow-ups (per Isaac, Oct 28), carried in the result text so no table change is needed:
//   'Callback 2026-10-30 14:30' · 'Callback 2026-10-31 14:30 · missed 1'. Older day-only callbacks still read fine.
function _renewalCallbackTime(g) { const m = /^Callback\s+\d{4}-\d{2}-\d{2}\s+(\d{2}:\d{2})/.exec(String((g && g.result) || '')); return m ? m[1] : ''; }
// Who a follow-up is assigned to (per Isaac, Dec 3): carried in the result text like the time and the misses, so no
// table change — 'Callback 2026-12-05 14:30 · to:<profile id>'. No tag = anyone on the branch.
// Customer tenure in months (per Isaac, Dec 3 — "Tenure: 18mo" on the cards): from the earliest plan the customer
// STILL HAS (its initial service, or its sold date when it has none) to today. Plans that were cancelled do not count,
// so someone who left and came back shows how long they have been a customer this time; a customer with no active
// plan on file falls back to their earliest plan. Counted once per data load.
function _custTenureMonths(custId) {
  const rows = state.reportingSubscriptions || [];
  if (_custTenureMonths._src !== rows) {
    const act = new Map(), any = new Map();
    let F = null; try { F = typeof reportingFilters === 'function' ? reportingFilters() : null; } catch (e) { F = null; }
    const put = (m, k, d) => { const cur = m.get(k); if (!cur || d < cur) m.set(k, d); };
    for (const r of rows) { if (!r || r.customer_id == null) continue; const d = String(r.origin_initial_service || r.initial_service || r.sold_date || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      const k = String(r.customer_id); put(any, k, d);
      let on = false; try { on = F && typeof F.isActive === 'function' ? !!F.isActive(r) : false; } catch (e) { on = false; }
      if (on) put(act, k, d); }
    _custTenureMonths._src = rows; _custTenureMonths._m = { act, any };
  }
  // From the customer's FIRST initial service on any plan (Dec 4): counting from the plan they hold now showed a
  // just-renewed customer as "Tenure: 0mo", because the renewal is a new plan.
  const k = String(custId), d = _custTenureMonths._m.any.get(k) || _custTenureMonths._m.act.get(k);
  return d ? Math.max(0, (Date.now() - Date.parse(d + 'T00:00')) / 2629800000) : null;
}
const _custTenureLabel = (custId) => { const t = _custTenureMonths(custId); return t == null ? '' : 'Tenure: ' + Math.floor(t) + 'mo'; };
// ── Customer address → Google Maps (per Isaac, Dec 4 2026) ────────────────────────────────────────────────────────
// On every Loyalty card (Renewals and Proactive Outreach), under the "#id · office · plan" line: the service address
// FieldRoutes has, as a link that opens it in Google Maps in a new tab. No Google key, no map inside the app.
// Addresses are asked for only for the cards on screen, in batches (POST /api/crm/customer-address), kept for the
// session and never stored by the app. A line fills in place when its answer arrives, so the board is not redrawn
// under a rep who is typing a note. No street on file, or the server not reachable: the line is not there.
function _custAddressEl(custId) {
  const id = String(custId == null ? '' : custId).replace(/\D/g, '');
  const holder = el('div', { style: { display: 'none' }, onclick: (e) => e.stopPropagation() });   // takes no room until there is an address to show
  if (!id || (typeof DEMO !== 'undefined' && DEMO)) return holder;
  const C = state._custAddr || (state._custAddr = {});
  if (C[id] !== undefined) { _custAddressFill(holder, C[id]); return holder; }
  if (state._custAddrOff) return holder;
  const W = state._custAddrWait || (state._custAddrWait = {});
  (W[id] || (W[id] = [])).push(holder);
  clearTimeout(state._custAddrT); state._custAddrT = setTimeout(_custAddressFlush, 200);
  return holder;
}
function _custAddressFill(holder, a) {
  holder.innerHTML = ''; holder.style.display = a && a.line ? '' : 'none'; if (!a || !a.line) return;
  holder.append(el('a', { href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(a.line), target: '_blank', rel: 'noopener noreferrer',
    class: 'text-[10px] font-semibold', style: { color: 'var(--accent)', overflowWrap: 'anywhere', textDecoration: 'underline' }, title: 'Open this address in Google Maps', onclick: (e) => e.stopPropagation() },
    a.line));   // (no pin icon, per Isaac Dec 4: the underlined address is enough)
}
async function _custAddressFlush() {
  if (state._custAddrBusy) { clearTimeout(state._custAddrT); state._custAddrT = setTimeout(_custAddressFlush, 300); return; }
  const W = state._custAddrWait || {}, C = state._custAddr || (state._custAddr = {});
  // Only cards still on the page are asked for; a remount leaves the old cards' lines behind.
  const ids = Object.keys(W).filter(id => { W[id] = W[id].filter(h => h.isConnected); if (!W[id].length) { delete W[id]; return false; } return C[id] === undefined; }).slice(0, 300);
  if (!ids.length || state._custAddrOff) return;
  state._custAddrBusy = true;
  try {
    const headers = typeof _apiAuthHeaders === 'function' ? await _apiAuthHeaders({ 'Content-Type': 'application/json' }) : { 'Content-Type': 'application/json' };
    const r = await fetch('/api/crm/customer-address', { method: 'POST', headers, body: JSON.stringify({ customer_ids: ids }) });
    if (!r.ok) { if (r.status === 404) state._custAddrOff = true; ids.forEach(id => { delete W[id]; }); return; }   // 404 = the server does not have the address lookup yet: stop asking this session
    const j = await r.json().catch(() => ({})), A = (j && j.addresses) || {};
    ids.forEach(id => { C[id] = A[id] || null; (W[id] || []).forEach(h => { if (h.isConnected) _custAddressFill(h, C[id]); }); delete W[id]; });
  } catch (e) { ids.forEach(id => { delete W[id]; }); }
  finally { state._custAddrBusy = false; if (Object.keys(state._custAddrWait || {}).length && !state._custAddrOff) { clearTimeout(state._custAddrT); state._custAddrT = setTimeout(_custAddressFlush, 200); } }
}
function _renewalFollowUpFor(g) { const m = /to:([0-9a-fA-F-]{8,})/.exec(String((g && g.result) || '')); return m ? m[1] : ''; }
function _renewalFollowUpWith(result, id) { const base = String(result || '').replace(/\s*\u00b7\s*to:[0-9a-fA-F-]+/g, ''); return id ? base + ' \u00b7 to:' + id : base; }
function _renewalRepName(id) { const p = id ? (state.allProfiles || []).find(q => String(q.id) === String(id)) : null; return p ? String(p.full_name || '').split(' ')[0] : ''; }
// Who a follow-up on this branch can be given to: the branch's assigned reps (Loyalty tab → Assign reps), or every rep
// in the pool when none are assigned; the person logging it is always on the list.
function _renewalAssignees(office) {
  const pool = typeof _renewalBranchRepPool === 'function' ? _renewalBranchRepPool() : [];
  const ids = (renewalBranchReps()[_renewalBranchKey(office)] || []).map(String);
  let list = ids.length ? pool.filter(p => ids.includes(String(p.id))) : pool.slice();
  const me = state.profile; if (me && !list.some(p => String(p.id) === String(me.id))) list = [me, ...list];
  return list.map(p => ({ id: String(p.id), name: String(p.full_name || '') })).filter(p => p.name);
}
function _renewalCallbackMisses(g) { const m = /missed\s+(\d+)/.exec(String((g && g.result) || '')); return m ? Number(m[1]) : 0; }
const RENEWAL_UNCONFIRMED_MS = 14 * 86400000;    // a rep-marked Renewed with no Renewal-source plan in FieldRoutes after 14 days goes back to Eligible, flagged
const RENEWAL_HARD_BACK_MS = 91 * 86400000;      // Hard to Reach returns to Eligible after 3 months (was 6; per Isaac, Dec 4)
const RENEWAL_NOTINT_BACK_MS = 365 * 86400000;   // Not Interested returns to Eligible after 12 months
const RENEWAL_HARD_AT = 3;          // call attempts at which a card leaves Eligible for Hard to Reach
const RENEWAL_NOANSWER_MAX = 5;      // the 5th attempt with no answer → Not interested
const RENEWAL_CB_MAX_MISSES = 2;   // a callback that goes unanswered is re-booked twice; the third miss → back on the regular list
function _renewalTime12(t) { const m = /^(\d{2}):(\d{2})$/.exec(String(t || '')); if (!m) return ''; const h = Number(m[1]); return ((h % 12) || 12) + ':' + m[2] + (h < 12 ? ' AM' : ' PM'); }
function _renewalNextWorkday(ymd) { const d = new Date(ymd + 'T12:00:00'); do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6); return _renewalYmd(d); }
function _renewalCallbackLabel(g) { const d = _renewalCallback(g); if (!d) return ''; const t = _renewalCallbackTime(g), n = _renewalCallbackMisses(g); return d + (t ? ' · ' + _renewalTime12(t) : '') + (n ? ' · missed ' + n : ''); }
function _renewalTierOf(x, g, today) {
  const cb = _renewalCallback(g);
  if (cb && cb <= today) return 0;
  if (x.noContract) return 4;
  if (x.pastBy < 0) return x.life <= RENEWAL_FIRST_LIFE_MAX ? 1 : 2;
  return x.pastBy < 3 ? 3 : 4;
}
// SUPERSEDED Dec 3 2026 (see _renewalPriority): the order is now follow-ups due, then newest onto the board first
// (most term left), running through to terms already ended (most recent first). The grouping described below is no longer applied.
// One priority order for the queue and the board (per Isaac, Oct 28 — no window / sort pickers). Built from the
// Customer Lifetime curve: renewal-time cancels pile up at months 11–13 of customer life (the first contract ending)
// and fall off after; long month-to-month customers rarely leave. So:
//   1. callbacks due today, by time   2. first contract ending (months 11–12)   3. just out of contract (term ended
//   < 3 months ago, still on the cliff)   4. a later contract ending   5. long-term month-to-month.
// Inside each group, accounts showing trouble go first — a balance past due, then no autopay, then no signed
// agreement — so a concern is heard before it becomes a cancel; then the nearest term end. Never by account size.
const RENEWAL_TIER_RANK = { 0: 0, 1: 1, 3: 2, 2: 3, 4: 4 };
const RENEWAL_PASTDUE_OFF = 31;   // days past due at which a customer leaves the renewals board
// Past due no longer raises call priority (per Isaac, Dec 1 — it pushed reps toward the customers collections is chasing).
function _renewalTrouble(x) { return (x.autopay ? 0 : 2); }   // no signed agreement no longer counts (per Isaac, Dec 1 — the flag was wrong on a customer who has one)
function _renewalPriority(a, b, logOf) {
  // Newest onto the board first (per Isaac, Dec 3: "i want the newest meaning entered 2 month window. We want to
  // proactively call people before we have jumps in attrition"). Follow-ups that are due stay on top. After that it is
  // one line by term end: the customer who just entered the two-month window (about two months of term left) first,
  // then those closer to their end, then those already past it, most recently ended first, oldest month-to-month last.
  // The old grouping (first contract vs later contract, no-autopay first) is off: it put an 18- or 24-month customer
  // still inside their term BELOW customers already past theirs ("first contract" meant 14 months of life or less).
  const fa = a._tier === 0 ? 0 : 1, fb = b._tier === 0 ? 0 : 1;
  if (fa !== fb) return fa - fb;
  if (a._tier === 0) return (_renewalCallback(logOf(a)) + (_renewalCallbackTime(logOf(a)) || '99')).localeCompare(_renewalCallback(logOf(b)) + (_renewalCallbackTime(logOf(b)) || '99'));
  return (a.pastBy - b.pastBy) || String(a.id).localeCompare(String(b.id));   // pastBy = months past the term end (negative = still inside it)
}
// ── Eligible lanes (per Isaac, Nov 4) — the board IS the queue now ──────────────────────────────────
//   0 follow-up due (its day and time have come) → top, by time
//   1 in rotation → the lifetime-curve priority order
//   2 tried in the last 2 days → bottom, oldest try first (nobody gets five calls in two days)
//   3 follow-up booked for later → under those, by when it comes due
const RENEWAL_COOLDOWN_MS = 2 * 86400000;
function _renewalFollowUpKey(g) { const d = _renewalCallback(g); return d ? d + ' ' + (_renewalCallbackTime(g) || '00:00') : ''; }
function _renewalFollowUpDue(g, now) { const k = _renewalFollowUpKey(g); if (!k) return false; const n = now || new Date(); return k <= _renewalYmd(n) + ' ' + String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); }
// Last call attempt: the stamped column when the row has it, else the row's updated_at while attempts > 0 (rows
// from before the column existed, or before the migration ran).
function _renewalLastAttempt(g) { if (!g) return ''; if (g.last_attempt_at) return String(g.last_attempt_at); return (Number(g.attempts) || 0) > 0 ? String(g.updated_at || '') : ''; }
function _renewalLane(g, now) {
  const n = now || new Date();
  if (_renewalFollowUpKey(g)) return _renewalFollowUpDue(g, n) ? 0 : 3;
  const la = _renewalLastAttempt(g);
  return la && (n.getTime() - Date.parse(la)) < RENEWAL_COOLDOWN_MS ? 2 : 1;
}
function _renewalAgo(iso) { const ms = Date.parse(iso) - Date.now(); if (isNaN(ms)) return ''; const a = Math.abs(ms), m = Math.round(a / 60000), h = Math.round(a / 3600000), d = Math.round(a / 86400000);
  const t = m < 60 ? m + ' min' : h < 36 ? h + ' h' : d + ' d'; return ms < 0 ? t + ' ago' : 'in ' + t; }
// Re-mount when the next follow-up (or cool-down) inside the next 6 hours comes due, so the card moves on time.
function _renewalScheduleDue(logs, now) {
  clearTimeout(state._renewalDueT);
  const n = (now || new Date()).getTime(); let next = Infinity;
  for (const g of logs || []) {
    const k = _renewalFollowUpKey(g);
    if (k && !_renewalFollowUpDue(g, now)) { const t = Date.parse(k.replace(' ', 'T') + ':00'); if (t > n && t < next) next = t; }
    const la = _renewalLastAttempt(g);
    if (la && !k) { const t = Date.parse(la) + RENEWAL_COOLDOWN_MS; if (t > n && t < next) next = t; }
  }
  if (next < n + 6 * 3600000) state._renewalDueT = setTimeout(() => { if (state.view === 'loyalty_renewals' || state.view === 'queues') mountApp(); }, Math.max(1000, next - n + 500));
}
// One disposition panel for a renewal card (per Isaac, Nov 4 — the queue's panel, moved onto the board):
//   (Dec 4: there is no No Contact column any more; a no-answer stays in Eligible. 'No Contact' below is only the stored word.)
//   No answer       → +1 attempt, straight to the No Contact column (per Isaac, Nov 11). On a follow-up that is due:
//                     re-booked next weekday same time (twice), then No Contact. The 5th no-answer → Not interested.
//   Needs follow up → +1 attempt and a day AND time (both required); under the list until then, then on top.
//   Renewed / Not interested → +1 attempt; off to that column.
// ── REPS BY BRANCH (per Isaac, Dec 1) ──────────────────────────────────
// Which active reps work out of which branch. Admins and team leads set it from the Loyalty tab; a rep who is
// assigned sees ONLY their branches there (Renewals and Customer Health). A rep with no branch yet still sees all,
// so nobody is locked out before the list is filled in. A rep can sit on more than one branch.
// Stored in renewal_worklog under a 'b:<branch>' key (notes = JSON list of profile ids), the same way Customer Health
// shares that table under 'h:' — team leads cannot write admin rules or app_settings, and this needs no new table.
function _renewalBranchKey(b) { return String(b || '').trim().toLowerCase(); }
// A rep's first name for the Renewed chip. FieldRoutes writes sellers "Last, First" ("Borup, Jason"); the app writes
// "First Last". Either way the chip shows the first name (per Isaac, Dec 6).
function _renewalFirstName(n) {
  const t = String(n || '').trim(), i = t.indexOf(',');
  return ((i >= 0 ? t.slice(i + 1) : t).trim().split(/\s+/)[0] || t).replace(/,$/, '');
}
function renewalBranchReps() {
  const out = {}, LOG = state._renewalLog || {};
  Object.keys(LOG).forEach(k => { if (k.slice(0, 2) !== 'b:' || k.slice(0, 3) === 'b:_') return;   // 'b:_…' rows are shared settings (e.g. the Proactive Outreach call order), not branches
    try { const ids = JSON.parse((LOG[k] && LOG[k].notes) || '[]'); if (Array.isArray(ids) && ids.length) out[k.slice(2)] = ids.map(String); } catch (e) { /* bad row: ignore */ } });
  return out;
}
function renewalCanAssignBranches() { const r = String((state.profile && state.profile.role) || ''); return isAdminRole(r) || r === 'rep_loyalty_lead' || r === 'rep_office_lead'; }
// The branches this viewer may pick from.
function renewalMyBranches(branches) {
  if (renewalCanAssignBranches()) return branches;
  const meId = String((state.profile && state.profile.id) || ''), BR = renewalBranchReps();
  const mine = branches.filter(b => (BR[_renewalBranchKey(b)] || []).includes(meId));
  return mine.length ? mine : branches;
}
function _renewalBranchRepPool() {
  const ROLES = ['rep_loyalty', 'rep_loyalty_lead', 'rep_office', 'rep_office_lead'];
  return (state.allProfiles || []).filter(p => p && p.full_name && p.is_active !== false && ROLES.includes(String(p.role || '')))
    .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
}
function renewalBranchRepsLine(branch, branches) {
  const ids = (renewalBranchReps()[_renewalBranchKey(branch)] || []).map(String);
  const names = _renewalBranchRepPool().filter(p => ids.includes(String(p.id))).map(p => String(p.full_name).split(' ')[0]);
  const admin = renewalCanAssignBranches();
  if (!names.length && !admin) return null;
  return el('span', { class: 'text-[11px] flex items-center gap-1.5 flex-wrap', style: { color: 'var(--text-muted)' } },
    names.length ? el('span', {}, 'Reps: ', el('b', { style: { color: 'var(--text)' } }, names.join(', '))) : el('span', {}, 'No reps assigned'),
    admin ? el('button', { class: 'rounded-lg border px-2 py-0.5 text-[11px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      onclick: () => openRenewalBranchReps(branches) }, 'Assign reps') : null);
}
function openRenewalBranchReps(branches) {
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); mountApp(); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); overlay.addEventListener('click', (ev) => { if (ev.target === overlay) close(); });
  const pool = _renewalBranchRepPool();
  const toggle = (b, id, on) => {
    const k = _renewalBranchKey(b), set = new Set(renewalBranchReps()[k] || []);
    if (on) set.add(String(id)); else set.delete(String(id));
    _renewalLogSave('b:' + k, { result: 'branch-reps', notes: JSON.stringify([...set]) });
  };
  const th = (t) => el('th', { class: 'px-2 py-2 text-center text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 } }, t);
  const card = el('div', { class: 'card', style: { width: 'min(980px, 96vw)', maxHeight: '86vh', display: 'flex', flexDirection: 'column', margin: '6vh auto 0' }, onclick: (ev) => ev.stopPropagation() },
    el('div', { class: 'flex items-center gap-3 px-5 py-3 border-b', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'flex-1 min-w-0' }, el('h3', { class: 'card-h' }, 'Reps by branch'),
        el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'Tick the branches each active rep works out of. Saves for everyone as you tick.')),
      el('button', { class: 'text-2xl leading-none px-1', style: { color: 'var(--text-muted)' }, 'aria-label': 'Close', onclick: close }, '\u00d7')),
    el('div', { style: { overflow: 'auto' } },
      pool.length ? el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, el('th', { class: 'px-3 py-2 text-left text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 } }, 'Rep'),
          ...branches.map(b => th(_titleCaseWords(b))))),
        el('tbody', {}, ...pool.map(p => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'px-3 py-1.5 whitespace-nowrap font-semibold' }, p.full_name),
          ...branches.map(b => el('td', { class: 'px-2 py-1.5 text-center' },
            el('input', { type: 'checkbox', class: 'cursor-pointer', checked: (renewalBranchReps()[_renewalBranchKey(b)] || []).includes(String(p.id)),
              title: p.full_name + ' \u00b7 ' + _titleCaseWords(b), onchange: (e) => toggle(b, p.id, e.target.checked) })))))))
      : el('div', { class: 'p-5 text-xs', style: { color: 'var(--text-muted)' } }, 'No active office or loyalty reps found.')));
  overlay.appendChild(card); document.body.appendChild(overlay);
}

function _renewalDispPanel(x, g, o) {
  const today = o.today || _renewalToday();
  const att = Number(g.attempts) || 0;
  // The four outcomes are on the open card straight away (per Isaac, Dec 3 — with a Needs Follow Up stage there is no
  // need for a separate "Log the call" click or a stage menu): pick one, add the day / time / who for a follow-up, Save.
  const open = state._renewalDispOpen === String(x.id);
  const pick = open ? (state._renewalDispPick || '') : '';
  const inSty = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const btn = (label, title, onclick, sty) => el('button', { class: 'rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer transition hover:brightness-95 whitespace-nowrap', title,
    style: Object.assign({}, inSty, sty || {}), onclick: (e) => { e.stopPropagation(); onclick(); } }, label);
  const meId = String((state.profile && state.profile.id) || '');
  const who = (o.assignees || []), curFor = _renewalFollowUpFor(g);
  const cbFor = state._renewalDispFor != null && open ? state._renewalDispFor : (curFor || meId);
  const DISPOS = [
    { k: 'noanswer', label: '📵 No answer', tip: 'Adds a call attempt. The card drops to the bottom of Eligible for 2 days, then comes back up. At ' + RENEWAL_HARD_AT + ' attempts it moves to Hard to Reach' },
    { k: 'callback', label: '⏰ Follow Up', tip: 'Pick a day and time — the card moves to the Needs Follow Up column and comes to its top when due' },
    { k: 'renewed', label: '✅ Renewed', tip: 'Signed a new agreement — confirmed when the renewal (Renewal source) shows up in FieldRoutes' },
    { k: 'notint', label: '❌ Not interested', tip: 'Declined — off the list for everyone' },
  ];
  const cbDate = state._renewalDispDate || '', cbTime = state._renewalDispTime || '';
  const canSave = pick && (pick !== 'callback' || (cbDate && cbTime));
  const cbDue = _renewalFollowUpDue(g), misses = _renewalCallbackMisses(g), cbT = _renewalCallbackTime(g);
  const stamp = new Date().toISOString();
  const doSave = () => {
    if (!canSave) return;
    let patch, msg;
    if (pick === 'noanswer' && att + 1 >= RENEWAL_NOANSWER_MAX) {
      patch = { attempts: att + 1, result: 'Not Interested · no answer x' + (att + 1), last_attempt_at: stamp };
      msg = (att + 1) + ' attempts with no answer — moved to Not interested';
    } else if (pick === 'noanswer' && cbDue && misses < RENEWAL_CB_MAX_MISSES) {
      const next = _renewalNextWorkday(today);
      patch = { attempts: att + 1, result: _renewalFollowUpWith('Callback ' + next + (cbT ? ' ' + cbT : '') + ' · missed ' + (misses + 1), curFor), last_attempt_at: stamp };   // a re-booked follow-up stays with whoever it was assigned to
      msg = 'Missed follow-up — re-booked for ' + next + (cbT ? ' at ' + _renewalTime12(cbT) : '') + ' (' + (misses + 1) + ' of ' + RENEWAL_CB_MAX_MISSES + ')';
    } else if (pick === 'noanswer') {
      patch = { attempts: att + 1, result: 'No Contact', last_attempt_at: stamp };   // stays in Eligible (the stored word is unchanged; it is read as Eligible since Dec 4)
      msg = cbDue ? 'Follow-up missed ' + (misses + 1) + ' times \u2014 back in Eligible, attempt ' + (att + 1) + ' of ' + RENEWAL_NOANSWER_MAX : 'No answer \u2014 attempt ' + (att + 1) + ' of ' + RENEWAL_NOANSWER_MAX + ' \u00b7 ' + (att + 1 >= RENEWAL_HARD_AT ? 'in Hard to Reach' : 'back up in 2 days');
    } else if (pick === 'callback') {
      patch = { attempts: att + 1, result: _renewalFollowUpWith('Callback ' + cbDate + ' ' + cbTime, cbFor), last_attempt_at: stamp };
      msg = 'Follow up set for ' + cbDate + ' at ' + _renewalTime12(cbTime) + (cbFor ? ' \u00b7 ' + (_renewalRepName(cbFor) || 'assigned') : '') + ' — in Needs Follow Up';
    } else {
      patch = { attempts: att + 1, result: pick === 'renewed' ? 'Renewed' : 'Not Interested', last_attempt_at: stamp };
      msg = pick === 'renewed' ? x.name + ' renewed 🎉 — confirms once it shows in FieldRoutes (Renewal source)' : 'Marked not interested';
    }
    state._renewalDispOpen = null; state._renewalDispPick = ''; state._renewalDispDate = ''; state._renewalDispTime = ''; state._renewalDispFor = null;
    o.save(patch, msg);
  };
  const tip = pick === 'noanswer' && att + 1 >= RENEWAL_NOANSWER_MAX ? 'Attempt ' + (att + 1) + ' of ' + RENEWAL_NOANSWER_MAX + ' — no answer moves this customer to Not interested'
    : pick === 'noanswer' && cbDue ? (misses < RENEWAL_CB_MAX_MISSES ? 'Missed follow-up — re-books for the next weekday' + (cbT ? ' at ' + _renewalTime12(cbT) : '') + ' (' + (misses + 1) + ' of ' + RENEWAL_CB_MAX_MISSES + ')' : 'Last try on this follow-up — goes back on the regular list')
    : pick ? (DISPOS.find(d => d.k === pick) || {}).tip : 'Pick how the call went';
  return el('div', { class: 'flex flex-col gap-1.5 rounded-xl border p-2', style: { borderColor: 'var(--border-2)', background: 'var(--card)' }, onclick: (e) => e.stopPropagation() },
    el('div', { class: 'flex items-center gap-1.5 flex-wrap' },
      // Two by two (per Isaac, Dec 4): No answer | Follow Up on the first row, Renewed | Not interested under them.
      el('div', { class: 'grid gap-1.5', style: { gridTemplateColumns: '1fr 1fr', width: '100%' } }, ...DISPOS.map(d => el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition whitespace-nowrap', title: d.tip,
        style: pick === d.k ? { borderColor: 'var(--accent)', background: 'var(--accent)', color: 'var(--accent-text)' } : inSty,
        onclick: (e) => { e.stopPropagation(); if (!open) { state._renewalDispDate = ''; state._renewalDispTime = ''; state._renewalDispFor = null; } state._renewalDispOpen = String(x.id); state._renewalDispPick = d.k; mountApp(); } }, d.label))),
      pick === 'callback' ? el('input', { type: 'date', min: today, value: cbDate, class: 'rounded-lg border px-1.5 py-0.5 text-[11px]', style: inSty, onchange: (e) => { state._renewalDispDate = e.target.value; mountApp(); } }) : null,
      pick === 'callback' ? el('input', { type: 'time', step: 900, value: cbTime, class: 'rounded-lg border px-1.5 py-0.5 text-[11px]', style: inSty, onchange: (e) => { state._renewalDispTime = e.target.value; mountApp(); } }) : null,
      pick === 'callback' && who.length ? el('select', { class: 'rounded-lg border px-1.5 py-0.5 text-[11px] cursor-pointer', style: inSty, title: 'Who makes this follow-up call', onclick: (e) => e.stopPropagation(),
        onchange: (e) => { state._renewalDispFor = e.target.value; } },
        el('option', { value: '', selected: !cbFor }, 'Anyone on the branch'),
        ...who.map(p => el('option', { value: p.id, selected: p.id === cbFor }, p.id === meId ? 'Me (' + p.name.split(' ')[0] + ')' : p.name))) : null),
    !pick ? null : el('div', { class: 'flex items-center gap-2 flex-wrap' },
      el('span', { class: 'text-[10px]', style: { color: 'var(--text-muted)' } }, tip),
      el('span', { class: 'ml-auto inline-flex gap-1.5' },
        btn('Cancel', '', () => { state._renewalDispOpen = null; state._renewalDispPick = ''; mountApp(); }),
        el('button', { class: 'rounded-lg px-3 py-1 text-[11px] font-black', disabled: !canSave, title: canSave ? 'Save' : (pick === 'callback' ? 'Pick the follow-up day and time' : 'Pick an outcome first'),
          style: { background: canSave ? 'var(--ok)' : 'var(--card-2)', color: canSave ? '#fff' : 'var(--text-subtle)', cursor: canSave ? 'pointer' : 'not-allowed' },
          onclick: (e) => { e.stopPropagation(); doSave(); } }, 'Save'))));
}
// Presence: which customer each open renewal queue has up (per Isaac, Oct 13 — several reps calling at once). Lives
// only while the tab is open; closing it or leaving the queue releases the customer.
function _renewalClaimTrack(cid) {
  if ((typeof DEMO !== 'undefined' && DEMO) || !supabase || !state.profile) return;
  // One presence key per open browser tab, not per user (Dec 3 — Isaac had a customer open and Jackson's board did not
  // show it): with the user id as the key, anyone signed in as, or viewing as, the same user was treated as "me" and
  // skipped. Now only this tab's own entry is skipped; the same person on a second screen shows as on it too.
  const me = window._renewalClaimKey || (window._renewalClaimKey = String(state.profile.id) + ':' + Math.random().toString(36).slice(2, 10));
  const name = String(state.profile.full_name || 'Another rep').split(' ')[0];
  if (!state._renewalClaimCh) {
    try {
      const ch = supabase.channel('renewal_claims', { config: { presence: { key: me } } });
      ch.on('presence', { event: 'sync' }, () => {
        const m = {}, ks = {}; const ps = ch.presenceState() || {};
        for (const [k, arr] of Object.entries(ps)) { if (k === me) continue; (arr || []).forEach(p => { if (p && p.cid) { m[String(p.cid)] = p.name || 'Another rep'; ks[String(p.cid)] = ks[String(p.cid)] && ks[String(p.cid)] < k ? ks[String(p.cid)] : k; } }); }
        state._renewalClaimKeys = ks;
        const changed = JSON.stringify(m) !== JSON.stringify(state._renewalClaims || {});
        state._renewalClaims = m;
        if (changed && (state.view === 'loyalty_renewals' || state.view === 'loyalty_health' || state.view === 'queues')) { clearTimeout(state._renewalClaimT); state._renewalClaimT = setTimeout(mountApp, 200); }
      });
      // A saved card (a drag to another stage, a disposition) pings the same channel the "on it" flag uses
      // (per Isaac, Dec 8: a drag did not show on the other rep's board). The ping only names the customer;
      // each board then reads that row from the database itself, so nothing shown comes from another browser.
      ch.on('broadcast', { event: 'log' }, (msg) => { const c = msg && msg.payload && msg.payload.cid; if (c) _renewalLogRefetch(String(c)); });
      ch.subscribe((status) => { if (status === 'SUBSCRIBED') { state._renewalClaimReady = true; state._renewalClaimSent = undefined; _renewalClaimTrack(state._renewalClaimWant == null ? null : state._renewalClaimWant); } });
      state._renewalClaimCh = ch;
      if (!window._renewalClaimBeat) window._renewalClaimBeat = setInterval(() => { try { if (state._renewalClaimWant) _renewalClaimTrack(state._renewalClaimWant); } catch (e) { /* best effort */ } }, 20000);
    } catch (e) { return; }
  }
  state._renewalClaimWant = cid;
  // Re-send every 20 seconds while the same card stays open, so a connection that dropped and came back without
  // saying so cannot leave everyone else's board stale.
  if (!state._renewalClaimReady || (state._renewalClaimSent === cid && Date.now() - (state._renewalClaimAt || 0) < 20000)) return;
  state._renewalClaimSent = cid; state._renewalClaimAt = Date.now();
  try { state._renewalClaimCh.track({ cid: cid || null, name }); } catch (e) { /* presence is best effort */ }
}
// The "someone's on it" flag (per Isaac, Oct 28): amber pill on any card another rep has open right now.
// Column bodies scroll on their own. A card click repaints the board (mountApp), which built fresh bodies at the top, so
// the rep lost their place and had to scroll back down to disposition the call (Jackson, Dec 16). Each body remembers
// its scroll spot in state and puts it back once it is on the page.
function _colKeep(node, key) {
  state._colScroll = state._colScroll || {};
  node.addEventListener('scroll', () => { state._colScroll[key] = node.scrollTop; }, { passive: true });
  const want = state._colScroll[key] || 0;
  if (want > 0) {
    const put = () => { try { if (node.isConnected && Math.abs(node.scrollTop - want) > 1) node.scrollTop = want; } catch (e) { /* gone */ } };
    requestAnimationFrame(put); setTimeout(put, 80); setTimeout(put, 300);
  }
  return node;
}
// ── Spanish-speaking customers (per Isaac, Dec 16) — only some reps can take these calls.
// Auto: the plan name says Spanish (e.g. "Pest 4 - Spanish"). Manual: any Loyalty rep or admin flips the tag; it is
// shared like every other disposition, as a row in renewal_worklog under an 's:<customer id>' key (result 'Spanish' =
// tagged by hand, 'Not Spanish' = untagged by hand over an auto tag, '' = follow the plan name). No new table.
const _SPANISH_RE = /spanish|espa[\u00f1n]ol/i;
function _isSpanish(id, planText) {
  const g = (state._renewalLog || {})['s:' + id], r = g && g.result;
  if (r === 'Spanish') return true;
  if (r === 'Not Spanish') return false;
  return _SPANISH_RE.test(String(planText || ''));
}
function _spanishToggle(id, planText) {
  const now = _isSpanish(id, planText), auto = _SPANISH_RE.test(String(planText || '')), want = !now;
  _renewalLogSave('s:' + id, { result: want === auto ? '' : (want ? 'Spanish' : 'Not Spanish') });
  mountApp();
}
function _spanishChip(id, planText) {
  return _isSpanish(id, planText) ? el('span', { class: 'text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md shrink-0 whitespace-nowrap', style: { background: 'rgba(15,118,110,.14)', color: '#0F766E' }, title: 'Spanish-speaking customer' }, 'Spanish') : null;
}
function _spanishToggleBtn(id, planText) {
  const on = _isSpanish(id, planText);
  return el('button', { class: 'self-start text-[10px] font-semibold rounded-md border px-2 py-0.5', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)', background: 'transparent' },
    onclick: (e) => { e.stopPropagation(); _spanishToggle(id, planText); } }, on ? 'Remove Spanish tag' : 'Mark as Spanish-speaking');
}
function _spanishFilterBtn() {
  const on = !!state._spanishOnly;
  return el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: on ? { background: '#0F766E', color: '#fff', borderColor: '#0F766E' } : { borderColor: 'var(--border-2)', color: 'var(--text)', background: 'var(--card)' },
    title: 'Show only Spanish-speaking customers', onclick: () => { state._spanishOnly = !state._spanishOnly; mountApp(); } }, 'Spanish only');
}
function _renewalClaimChip(id) {
  const who = (state._renewalClaims || {})[String(id)];
  return who ? el('span', { class: 'text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md shrink-0 whitespace-nowrap', style: { background: 'rgba(169,68,31,.14)', color: '#A9441F' }, title: who + ' has this customer open right now' }, '📞 ' + who + ' on it') : null;
}
// (The renewal call-queue view was retired Nov 4 2026 — the board's Eligible column carries its order.)

// ── Renewal disposition log — shared across agents. Supabase table
// `renewal_worklog` (see renewal_worklog.sql); localStorage keeps a local
// copy so the tab works offline / pre-migration.
function _renewalLogLoad() {
  if (state._renewalLogLoaded) return;
  state._renewalLogLoaded = true;
  state._renewalLog = state._renewalLog || {};
  try { const ls = localStorage.getItem('ridd_renewal_log_v1'); if (ls) Object.assign(state._renewalLog, JSON.parse(ls)); } catch (e) { /* fresh */ }
  if (typeof DEMO !== 'undefined' && DEMO) return;
  if (!supabase || !state.profile) return;
  supabase.from('renewal_worklog').select('*').then(({ data, error }) => {
    if (error) { console.warn('[renewals] worklog load failed (run renewal_worklog.sql?)', error.message); return; }
    (data || []).forEach(r => { state._renewalLog[String(r.customer_id)] = r; });
    window._riddMutRev = (window._riddMutRev || 0) + 1;   // kept pages (nav-mount _vc) must not outlive this change
    if (state.view === 'loyalty_renewals' || state.view === 'loyalty_health' || state.view === 'queues') mountApp();
  });
  // Many reps work the board at once (per Isaac): every save lands on every
  // open board within a second through the realtime channel, so two people
  // never drag the same card without seeing it move.
  try {
    if (!state._renewalRt) {
      // Broadcast topic (20261105_realtime_broadcast.sql): the trigger on renewal_worklog publishes each change
      // with old + new rows, so no WAL decoding. Payload: { operation, record, old_record }.
      state._renewalRt = supabase.channel('ridd:renewal_worklog', { config: { private: true } })
        .on('broadcast', { event: '*' }, (msg) => {
          const p = (msg && msg.payload) || {};
          const row = p.record && p.record.customer_id ? p.record : null;
          if (p.operation === 'DELETE') { const k = p.old_record && p.old_record.customer_id; if (k) delete state._renewalLog[String(k)]; }
          else if (row) state._renewalLog[String(row.customer_id)] = row;
          window._riddMutRev = (window._riddMutRev || 0) + 1;   // kept pages (nav-mount _vc) must not outlive this change
          try { localStorage.setItem('ridd_renewal_log_v1', JSON.stringify(state._renewalLog)); } catch (e) { /* quota */ }
          if (state.view === 'loyalty_renewals' || state.view === 'loyalty_health' || state.view === 'queues') { clearTimeout(state._renewalRtT); state._renewalRtT = setTimeout(mountApp, 300); }
        }).subscribe();
    }
  } catch (e) { /* realtime unavailable — saves still land, boards refresh on reload */ }
}
// Tell the other open boards a card was saved. Rides the presence channel, which every open board already holds.
function _renewalLogPing(key) {
  try {
    const ch = state._renewalClaimCh;
    if (ch && state._renewalClaimReady) ch.send({ type: 'broadcast', event: 'log', payload: { cid: String(key) } });
  } catch (e) { /* best effort: the database broadcast and a reload still carry the change */ }
}
// Another board saved these customers: read their rows again (batched), then repaint. A row that is gone is dropped.
function _renewalLogRefetch(key) {
  if ((typeof DEMO !== 'undefined' && DEMO) || !supabase || !state.profile) return;
  (state._renewalRefetchIds = state._renewalRefetchIds || new Set()).add(String(key));
  clearTimeout(state._renewalRefetchT);
  state._renewalRefetchT = setTimeout(() => {
    const ids = [...state._renewalRefetchIds]; state._renewalRefetchIds = new Set();
    if (!ids.length) return;
    supabase.from('renewal_worklog').select('*').in('customer_id', ids).then(({ data, error }) => {
      if (error) { console.warn('[renewals] refetch after a ping failed', error.message); return; }
      state._renewalLog = state._renewalLog || {};
      const got = new Set();
      (data || []).forEach(r => { state._renewalLog[String(r.customer_id)] = r; got.add(String(r.customer_id)); });
      ids.forEach(k => { if (!got.has(k)) delete state._renewalLog[k]; });
      window._riddMutRev = (window._riddMutRev || 0) + 1;   // kept pages (nav-mount _vc) must not outlive this change
      try { localStorage.setItem('ridd_renewal_log_v1', JSON.stringify(state._renewalLog)); } catch (e) { /* quota */ }
      if (state.view === 'loyalty_renewals' || state.view === 'loyalty_health' || state.view === 'queues') { clearTimeout(state._renewalRtT); state._renewalRtT = setTimeout(mountApp, 300); }
    });
  }, 250);
}
function _renewalLogSave(custId, patch) {
  state._renewalLog = state._renewalLog || {};
  const key = String(custId);
  const row = Object.assign({ customer_id: key, attempts: 0, result: '', notes: '' }, state._renewalLog[key] || {}, patch,
    { worked_by: (state.profile && state.profile.full_name) || '', updated_at: new Date().toISOString() });
  state._renewalLog[key] = row;
  window._riddMutRev = (window._riddMutRev || 0) + 1;   // kept pages (nav-mount _vc) must not outlive this change
  try { localStorage.setItem('ridd_renewal_log_v1', JSON.stringify(state._renewalLog)); } catch (e) { /* quota */ }
  if (typeof DEMO !== 'undefined' && DEMO) return;
  if (!supabase || !state.profile) return;
  const fail = (error) => { console.warn('[renewals] worklog save failed (run renewal_worklog.sql?)', error.message); toast('Saved locally — server sync failed (run renewal_worklog.sql)', 'warn'); };
  supabase.from('renewal_worklog').upsert(row, { onConflict: 'customer_id' }).then(({ error }) => {
    if (!error) { _renewalLogPing(key); return; }
    // last_attempt_at arrives with db/migrations/20261104_renewal_worklog_last_attempt.sql; until it has run,
    // save without it (the board then reads updated_at as the last try).
    if (/last_attempt_at/.test(error.message || '') && 'last_attempt_at' in row) {
      const { last_attempt_at: _d, ...rest } = row;
      supabase.from('renewal_worklog').upsert(rest, { onConflict: 'customer_id' }).then(({ error: e2 }) => { if (e2) fail(e2); else _renewalLogPing(key); });
      return;
    }
    fail(error);
  });
}
function reportingContractLength() {
  const gate = reportingDataGate();
  if (gate) return gate;
  const { visible } = reportingFilters();
  const office = state.reportingOffice || 'all';
  const rows = reportingFilterByOffice(visible, office);
  const now = new Date();
  const TERMS = [12, 18, 24];
  const termOf = (r) => { const m = Number(r.agreement_length) || 0; return TERMS.includes(m) ? m : null; };
  const lifeMo = (r) => {
    const a = new Date(String(r.initial_service) + 'T00:00');
    const b = r.subscription_date_canceled ? new Date(String(r.subscription_date_canceled) + 'T00:00') : now;
    return (isNaN(a) || isNaN(b)) ? null : Math.max(0, (b - a) / 2629800000);
  };
  const ageMo = (r) => {
    const a = new Date(String(r.initial_service) + 'T00:00');
    return isNaN(a) ? null : (now - a) / 2629800000;
  };
  // Per-term rollups
  const T = {};
  TERMS.forEach(t => T[t] = { n: 0, arv: 0, s12n: 0, s12k: 0, finN: 0, finK: 0, cxl: [], reasons: new Map(), cxlN: 0, delinq: 0 });
  rows.forEach(r => {
    const t = termOf(r); if (!t) return;
    const o = T[t];
    o.n++; o.arv += Number(r.annual_recurring_value) || 0;
    const age = ageMo(r), life = lifeMo(r);
    const cxl = !!r.subscription_date_canceled;
    if (age != null && age >= 12) { o.s12n++; if (!cxl || life >= 12) o.s12k++; }
    if (age != null && age >= t + 1) { o.finN++; if (!cxl || life >= t) o.finK++; }
    if (cxl && life != null) {
      o.cxl.push(life); o.cxlN++;
      const reason = reportingCancelReasonOf(r);
      (o.cxlByReason = o.cxlByReason || []).push([reason, life]);
      o.reasons.set(reason, (o.reasons.get(reason) || 0) + 1);
      if (/delinquent/i.test(reason)) o.delinq++;
    }
  });
  const med = (arr) => { if (!arr.length) return null; const s = arr.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  const pctUnder = (arr, m) => arr.length ? arr.filter(v => v < m).length / arr.length : 0;
  const TERM_COLOR = { 12: '#5F6C5B', 18: '#A9441F', 24: '#DF643A' };

  // Reason mix table — top reasons across all three terms.
  const allReasons = new Map();
  TERMS.forEach(t => T[t].reasons.forEach((n, k) => allReasons.set(k, (allReasons.get(k) || 0) + n)));
  const topReasons = [...allReasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 9);

  // Office × term mix + delinquency share of cancels
  const byOff = new Map();
  rows.forEach(r => {
    const t = termOf(r); if (!t) return;
    const k = r.office_name || '—';
    const o = byOff.get(k) || { n: 0, t: { 12: 0, 18: 0, 24: 0 }, cxl: 0, delinq: 0 };
    o.n++; o.t[t]++;
    if (r.subscription_date_canceled) { o.cxl++; if (/delinquent/i.test(reportingCancelReasonOf(r))) o.delinq++; }
    byOff.set(k, o);
  });
  const offices2 = [...byOff.entries()].map(([k, o]) => ({ k, ...o })).filter(o => o.n >= 100).sort((a, b) => b.n - a.n);

  // Survival by year sold × term
  const byYr = new Map();
  rows.forEach(r => {
    const t = termOf(r); if (!t) return;
    const age = ageMo(r); if (age == null || age < 12) return;
    const y = String(r.initial_service || '').slice(0, 4); if (!/^20\d\d$/.test(y)) return;
    const o = byYr.get(y) || { 12: { n: 0, k: 0 }, 18: { n: 0, k: 0 }, 24: { n: 0, k: 0 } };
    const life = lifeMo(r);
    o[t].n++; if (!r.subscription_date_canceled || life >= 12) o[t].k++;
    byYr.set(y, o);
  });
  const years2 = [...byYr.keys()].sort();

  const card = (kids, cls) => el('div', { class: 'card ' + (cls || 'p-4') }, ...kids);
  const secHdr = (title, sub) => el('div', { class: 'mb-2' },
    el('h3', { class: 'card-h' }, title),
    sub && el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, sub));
  const pct = (v) => (v * 100).toFixed(1) + '%';

  return el('div', { class: 'flex flex-col gap-4' },
    // Headline cards
    card([
      secHdr('📄 Contract Length — 12 vs 18 vs 24', 'The full term story on one screen. Verdict from the data: 24s are proven (+2 months kept, best 12-mo survival); 18s die of NON-PAYMENT, early, concentrated in the offices with the weakest collections — the term isn\u2019t toxic, how it\u2019s sold is.'),
      el('div', { class: 'grid gap-3', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' } },
        ...TERMS.map(t => {
          const o = T[t];
          return el('div', { class: 'rounded-xl p-3', style: { background: 'var(--card-2)', borderTop: '3px solid ' + TERM_COLOR[t] } },
            el('div', { class: 'flex items-baseline justify-between' },
              el('div', { class: 'text-sm font-black' }, t + '-month'),
              el('div', { class: 'text-[10px] tabular-nums', style: { color: 'var(--text-subtle)' } }, o.n.toLocaleString() + ' subs')),
            el('div', { class: 'mt-1.5 text-[11px] tabular-nums flex flex-col gap-0.5' },
              el('div', {}, el('b', {}, o.s12n ? pct(o.s12k / o.s12n) : '—'), el('span', { style: { color: 'var(--text-muted)' } }, ' survive 12 months')),
              el('div', {}, el('b', {}, o.finN ? pct(o.finK / o.finN) : '—'), el('span', { style: { color: 'var(--text-muted)' } }, ' complete the full term')),
              el('div', {}, el('b', {}, o.cxl.length ? med(o.cxl).toFixed(1) + ' mo' : '—'), el('span', { style: { color: 'var(--text-muted)' } }, ' median life when cancelled')),
              el('div', {}, el('b', { style: { color: o.cxlN && o.delinq / o.cxlN > 0.45 ? '#DC2626' : 'inherit' } }, o.cxlN ? pct(o.delinq / o.cxlN) : '—'), el('span', { style: { color: 'var(--text-muted)' } }, ' of cancels = delinquency')),
              el('div', {}, el('b', {}, fmt.usd0(o.n ? o.arv / o.n : 0)), el('span', { style: { color: 'var(--text-muted)' } }, ' avg ARV'))));
        }))]),
    // Customer lifetime (per Isaac, Sep 23): reason dropdown drives the tiles
    // AND the bars below — "why each term cancels" as a grouped bar chart.
    (() => {
      const rsel = state._ctReason || 'all';
      const cxlOf = (o) => rsel === 'all' ? o.cxl : (o.cxlByReason || []).filter(([k]) => k === rsel).map(([, l]) => l);
      const reasonSel = el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', maxWidth: '260px' },
        onchange: (e) => { state._ctReason = e.target.value; mountApp(); } },
        el('option', { value: 'all', selected: rsel === 'all' }, 'All reasons'),
        ...[...allReasons.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => el('option', { value: k, selected: rsel === k }, k + ' (' + n.toLocaleString() + ')')));
      const cid = 'ct-reason-bars';
      setTimeout(() => {
        if (typeof Chart === 'undefined') return;
        const cvs = document.getElementById(cid); if (!cvs) return;
        if (_chartInstances[cid]) { _chartInstances[cid].destroy(); delete _chartInstances[cid]; }
        const isDark = state.theme === 'dark';
        const txt = isDark ? '#C9C9BE' : '#555', gridc = isDark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)';
        const shareOf = (t, k) => T[t].cxlN ? (T[t].reasons.get(k) || 0) / T[t].cxlN * 100 : 0;
        const labels = rsel === 'all' ? topReasons.map(([k]) => k) : TERMS.map(t => t + '-month');
        const datasets = rsel === 'all'
          ? TERMS.map(t => ({ label: t + ' mo', data: topReasons.map(([k]) => shareOf(t, k)), backgroundColor: TERM_COLOR[t], borderRadius: 3 }))
          : [{ label: rsel, data: TERMS.map(t => shareOf(t, rsel)), backgroundColor: TERMS.map(t => TERM_COLOR[t]), borderRadius: 3 }];
        _chartInstances[cid] = new Chart(cvs.getContext('2d'), {
          type: 'bar', data: { labels, datasets },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: rsel === 'all', labels: { color: txt, boxWidth: 10, font: { size: 10 } } }, tooltip: { callbacks: { label: (c) => c.dataset.label + ': ' + c.parsed.y.toFixed(1) + '% of that term\u2019s cancels' } } },
            scales: { x: { ticks: { color: txt, font: { size: 10 }, autoSkip: false, maxRotation: 30 }, grid: { display: false } }, y: { ticks: { color: txt, font: { size: 10 }, callback: (v) => v + '%' }, grid: { color: gridc }, title: { display: true, text: 'share of the term\u2019s cancels', color: txt, font: { size: 10 } } } } },
        });
      }, 0);
      return card([
        el('div', { class: 'flex items-start justify-between gap-3 flex-wrap mb-2' }, secHdr('Customer lifetime — how early the cancels happen'), reasonSel),
        el('div', { class: 'flex gap-3 flex-wrap' },
          ...TERMS.map(t => {
            const L = cxlOf(T[t]);
            return el('div', { class: 'flex-1 rounded-xl p-3', style: { background: 'var(--card-2)', minWidth: '170px', borderTop: '3px solid ' + TERM_COLOR[t] } },
              el('div', { class: 'text-xs font-black mb-1' }, t + '-month cancels' + (rsel === 'all' ? '' : ' · ' + L.length.toLocaleString())),
              el('div', { class: 'text-[11px] tabular-nums flex flex-col gap-0.5' },
                el('div', {}, el('b', {}, L.length ? med(L).toFixed(1) + ' mo' : '—'), el('span', { style: { color: 'var(--text-muted)' } }, ' median lifetime')),
                el('div', {}, el('b', {}, pct(pctUnder(L, 4))), el('span', { style: { color: 'var(--text-muted)' } }, ' gone within 4 months')),
                el('div', {}, el('b', {}, pct(pctUnder(L, 7))), el('span', { style: { color: 'var(--text-muted)' } }, ' gone within 7 months'))));
          })),
        // Insights (per Isaac): the selected reason against every other reason
        // and the all-reason averages — lifetime, how early, how big a slice.
        (() => {
          const all = TERMS.flatMap(t => T[t].cxlByReason || []);
          if (!all.length) return null;
          const byR = new Map(); all.forEach(([k, l]) => { const a = byR.get(k) || []; a.push(l); byR.set(k, a); });
          const stat = (L) => ({ n: L.length, med: L.length ? med(L) : null, u4: pctUnder(L, 4), u7: pctUnder(L, 7), avg: L.length ? L.reduce((a, b) => a + b, 0) / L.length : null });
          const A = stat(all.map(([, l]) => l));
          const rows = [...byR.entries()].filter(([, L]) => L.length >= 20).map(([k, L]) => ({ k, ...stat(L) }));
          const byMed = rows.slice().sort((a, b) => a.med - b.med);
          const line = (t) => el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, t);
          const bold = (t) => el('b', { style: { color: 'var(--text)' } }, t);
          const mo = (v) => v == null ? '—' : v.toFixed(1) + ' mo';
          const box = (kids) => el('div', { class: 'rounded-xl p-3 mt-3 flex flex-col gap-1', style: { background: 'var(--card-2)' } }, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mb-0.5', style: { color: 'var(--text-subtle)' } }, 'Insights'), ...kids);
          if (rsel === 'all') {
            const fast = byMed[0], slow = byMed[byMed.length - 1];
            const big = rows.slice().sort((a, b) => b.n - a.n)[0];
            return box([
              line(['Across ', bold(A.n.toLocaleString() + ' cancels'), ' the median lifetime is ', bold(mo(A.med)), ' (average ', bold(mo(A.avg)), '); ', bold(pct(A.u4)), ' are gone within 4 months and ', bold(pct(A.u7)), ' within 7.']),
              fast ? line(['Fastest exit: ', bold(fast.k), ' at a median ', bold(mo(fast.med)), ' (', pct(fast.u4), ' gone within 4 months). Slowest: ', bold(slow.k), ' at ', bold(mo(slow.med)), '.']) : null,
              big ? line(['Biggest reason: ', bold(big.k), ' — ', bold(pct(big.n / A.n)), ' of all cancels, median ', bold(mo(big.med)), '.']) : null,
              line('Pick a reason above to compare it against these averages.')]);
          }
          const R = rows.find(x => x.k === rsel) || (byR.get(rsel) ? { k: rsel, ...stat(byR.get(rsel)) } : null);
          if (!R || !R.n) return box([line('No cancels with this reason in the current scope.')]);
          const rank = byMed.findIndex(x => x.k === rsel);
          const dMed = R.med != null && A.med != null ? R.med - A.med : null;
          const shareAll = R.n / A.n;
          const termShares = TERMS.map(t => [t, T[t].cxlN ? (T[t].reasons.get(rsel) || 0) / T[t].cxlN : 0]).sort((a, b) => b[1] - a[1]);
          return box([
            line([bold(R.k), ': ', bold(R.n.toLocaleString() + ' cancels'), ' — ', bold(pct(shareAll)), ' of all cancels. Median lifetime ', bold(mo(R.med)), dMed == null ? '' : (dMed < 0 ? ', ' + Math.abs(dMed).toFixed(1) + ' months SOONER than the all-reason median of ' + mo(A.med) : ', ' + dMed.toFixed(1) + ' months later than the all-reason median of ' + mo(A.med)), '.']),
            line([bold(pct(R.u4)), ' gone within 4 months vs ', bold(pct(A.u4)), ' overall; ', bold(pct(R.u7)), ' within 7 vs ', bold(pct(A.u7)), '.']),
            rank >= 0 ? line(['Among the ', byMed.length, ' reasons with 20+ cancels this is the ', bold('#' + (rank + 1)), ' fastest exit', rank === 0 ? ' — the quickest of all.' : rank === byMed.length - 1 ? ' — the slowest of all.' : '.']) : null,
            termShares[0] ? line(['Hits ', bold(termShares[0][0] + '-month'), ' contracts hardest (', bold(pct(termShares[0][1])), ' of their cancels) and ', bold(termShares[termShares.length - 1][0] + '-month'), ' least (', bold(pct(termShares[termShares.length - 1][1])), ').']) : null]);
        })(),
        el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mt-4 mb-1', style: { color: 'var(--text-subtle)' } }, rsel === 'all' ? 'Why each term cancels' : rsel + ' — share of each term\u2019s cancels'),
        el('div', { style: { height: '220px' } }, el('canvas', { id: cid }))]);
    })(),
    // Office term mix
    card([
      secHdr('Who sells which term', 'Term mix per office, with each office\u2019s delinquency share of cancels — the 18-heavy offices are the weak-collections offices, which is most of why the 18 aggregate looks bad.'),
      el('div', { class: 'overflow-x-auto' },
        el('table', { class: 'w-full text-xs tabular-nums' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider', style: { color: 'var(--text-muted)' } },
            el('tr', {},
              el('th', { class: 'text-left px-2 py-1.5 font-semibold' }, 'Office'),
              ...TERMS.map(t => el('th', { class: 'text-right px-2 py-1.5 font-semibold', style: { color: TERM_COLOR[t] } }, t + ' mo')),
              el('th', { class: 'text-right px-2 py-1.5 font-semibold' }, 'Delinq. share of cancels'))),
          el('tbody', {},
            ...offices2.map(o => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
              el('td', { class: 'px-2 py-1.5 font-semibold' }, _titleCaseWords(o.k)),
              ...TERMS.map(t => {
                const share = o.n ? o.t[t] / o.n : 0;
                return el('td', { class: 'px-2 py-1.5 text-right' + (t === 18 && share > 0.35 ? ' font-bold' : '') , style: t === 18 && share > 0.35 ? { color: '#A9441F' } : {} }, pct(share));
              }),
              el('td', { class: 'px-2 py-1.5 text-right font-bold', style: { color: o.cxl && o.delinq / o.cxl > 0.45 ? '#DC2626' : 'var(--text)' } }, o.cxl ? pct(o.delinq / o.cxl) : '—'))))))]),
    // Year × term survival
    card([
      secHdr('12-month survival by year sold', 'Same-year comparison strips out vintage effects: 18 ≈ 12 in every year; 24 beats both.'),
      el('div', { class: 'overflow-x-auto' },
        el('table', { class: 'w-full text-xs tabular-nums' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider', style: { color: 'var(--text-muted)' } },
            el('tr', {},
              el('th', { class: 'text-left px-2 py-1.5 font-semibold' }, 'Year sold'),
              ...TERMS.map(t => el('th', { class: 'text-right px-2 py-1.5 font-semibold', style: { color: TERM_COLOR[t] } }, t + ' mo')))),
          el('tbody', {},
            ...years2.map(y => {
              const o = byYr.get(y);
              const vals = TERMS.map(t => o[t].n >= 30 ? o[t].k / o[t].n : null);
              const best = Math.max(...vals.filter(v => v != null));
              return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
                el('td', { class: 'px-2 py-1.5 font-semibold' }, y),
                ...TERMS.map((t, i) => el('td', {
                  class: 'px-2 py-1.5 text-right' + (vals[i] != null && vals[i] === best ? ' font-bold' : ''),
                  style: vals[i] != null && vals[i] === best ? { color: '#DF643A' } : {},
                  title: o[t].n + ' subs old enough to measure',
                }, vals[i] != null ? pct(vals[i]) : el('span', { style: { color: 'var(--text-subtle)' } }, '—'))));
            }))))]),
    // Playbook
    card([
      secHdr('What to do with this'),
      el('div', { class: 'text-xs flex flex-col gap-1.5', style: { color: 'var(--text-muted)' } },
        el('div', {}, '1. Autopay at signing on every 18 and 24 — the delinquency wedge is the whole story; a term bonus should only pay with a payment method attached.'),
        el('div', {}, '2. Push 24s — best survival every single year, highest ARV, +2 months kept. The comp ladder should make it the best payday.'),
        el('div', {}, '3. Pilot 18s in STRONG offices only — if good closers write autopay-backed 18s and they still track the 12 curve, retire the tier; if they stick, the term was never the problem.'),
        el('div', {}, '4. The 18-heavy offices need the collections fix more than a pricing fix — same playbook as the best office (autopay enforcement, card-on-file, dunning).'))]));
}

