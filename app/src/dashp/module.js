// ┌─ dashp/module ────────────────────────────────────────────────────────────
// │ COMMISSIONS (DASHP) — the page itself: the top bar (Technicians / Sales
// │ Reps, Year, Quarter or Version, Refresh), which screen is showing, and the
// │ registration that puts "Commissions" in the nav (registerRiddModule — the
// │ same hook Pricing uses, so app-shell and nav-mount are untouched).
// │
// │ Who sees it: admins and developers — the same people the server lets read
// │ /api/dashp/* (server/services/dashp/index.js). Widen one, widen the other.
// │
// │ The folder, top to bottom:
// │   api.js          fetch + cache + DASHP's shapes turned into plain view data
// │   ui.js           stat tile, line, chip, tabs, expandable card, THE table
// │   technicians.js  list (per quarter / full year) + one technician's quarter
// │   d2d.js          list (per year, live / pinned / final) + one rep's year
// │   module.js       this file
// │ Nothing outside app/src/dashp/ calls into it, and it calls out only to
// │ el, fmt, state, mountApp, svg, _apiAuthHeaders, isAdminRole, isDeveloperRole.
// └────────────────────────────────────────────────────────────────────────

function dashpView() {
  const S = dashpStore();
  if (!S.year) S.year = new Date().getFullYear();
  // Office Staff (per Isaac, Nov 18): the Pay sub-tab moved here. Office reps see only that tab and only themselves.
  const _officeOnly = typeof dashpOfficeCanSeeAll === 'function' && !dashpOfficeCanSeeAll();
  // Sales (per Isaac, Nov 18): the Inside Sales → Sales tab (log a sale, the rep's list, the auditing queue) moved
  // here too, so everything money-related is one tab. Same renderer (viewSales), same permissions row.
  const _r = state.profile && state.profile.role, _aud = _r === 'auditor';
  const _canSales = typeof viewSales === 'function' && (isAdminRole(_r) || _aud || typeof VIEW_TAB_PERM === 'undefined' || !VIEW_TAB_PERM.sales || (typeof userCan === 'function' && userCan(VIEW_TAB_PERM.sales)));
  // Sales sub-tab retired (per Isaac, Nov 23): the same screen (log a sale, the sales list, the auditing queue) now
  // folds open at the foot of Office Staff. Auditors have no pay to look at, so they land straight on it.
  const _tabs = _officeOnly ? [['office', 'Office Staff']] : [['tech', 'Technicians'], ['d2d', 'Sales Reps'], ['office', 'Office Staff']];   // Pay run + Backend sit in the same row (per Isaac, Dec 17 2026)
  // Opens on the user's starred rep type (per Isaac, Dec 17 2026: "default to the favorite that each user has selected"): the same
  // star as the Sales dashboard (getFavWorld); no star keeps the first tab. Only sets the first landing, never overrides a pick.
  if (!S.tab && typeof getFavWorld === 'function') { const _f = { inside: 'office', d2d: 'd2d', techs: 'tech' }[getFavWorld()]; if (_f) S.tab = _f; }
  if (S.tab === 'run' || S.tab === 'backend') S.tab = 'office';   // the Upfront run IS the Office Staff view now (per Isaac, Dec 17 2026)
  S.officeOnly = !!_officeOnly;
  if (!_tabs.some(([k]) => k === S.tab)) S.tab = _tabs[0][0];
  const salesSection = (open) => {
    if (!_canSales) return null;
    const isOpen = S.salesOpen == null ? open : S.salesOpen;
    return el('div', { class: 'flex flex-col gap-3' },
      el('button', { class: 'card p-3 flex items-center gap-3 w-full text-left', onclick: () => { S.salesOpen = !isOpen; mountApp(); } },
        el('span', { class: 'text-sm font-black' }, (isOpen ? '\u25be ' : '\u25b8 ') + (isAdminRole(_r) || _aud ? 'Sales & audit queue' : 'Your sales')),
        el('span', { class: 'flex-1' })),
      isOpen ? viewSales() : null);
  };
  // Add-ons with no rep, first thing on the tab for an admin or auditor, on all three rep types (per Isaac, Nov 25 —
  // "a number one priority to fix"): no commission is paid on an add-on until Commission To is set on the line in
  // FieldRoutes. Same check and list as Auditing → Add-ons (addOnNoRepAuditCard); it shows only while there is something to fix.
  const addOnFirst = (() => {
    if (!(isAdminRole(_r) || _aud) || typeof addOnNoRepAuditCard !== 'function') return null;
    // The check reads each add-on's plan (is an appointment behind it?) from the FieldRoutes snapshot, which this tab
    // does not otherwise load — fetch it once, and show nothing until it is in rather than a list that is wrong.
    if (!(state.reportingSubscriptions || []).length) {
      try {
        const aid = state.reportingActiveUploadId;
        if (!aid) { if (!S._metaKick && typeof loadReportingMetadata === 'function') { S._metaKick = true; loadReportingMetadata().then(() => mountApp()).catch(() => {}); } }
        else if (S._subsKick !== aid && typeof loadReportingSubscriptions === 'function') {
          S._subsKick = aid;
          if (typeof reportingShowLastSnapshot === 'function') reportingShowLastSnapshot();
          loadReportingSubscriptions(aid).then(rows => { if (rows && state.reportingActiveUploadId === aid) { state.reportingSubscriptions = rows; state.reportingSubscriptionsLoadedFor = aid; mountApp(); } }).catch(() => {});
        }
      } catch (e) { /* the banner simply stays off */ }
      return null;
    }
    let it = null; try { it = addOnNoRepAuditCard({ item: true }); } catch (e) { return null; }
    if (!it || !(it.count > 0)) return null;
    let card = null; try { card = addOnNoRepAuditCard(); } catch (e) { return null; }
    if (!card) return null;
    card.style.border = '1.5px solid #DC2626';
    return el('div', { class: 'flex flex-col gap-1 no-arrange' },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-black', style: { color: '#DC2626' } }, 'Fix first \u00b7 add-ons with no rep or no visit booked'), card);
  })();
  // The pay checks an Office Staff auditor works from (per Isaac, Dec 14 2026: "This commissions tab is where the
  // auditors will work out of"): the Affects-pay tasks from Auditing, the same rows and Review tables.
  const payChecks = () => { try { return (isAdminRole(_r) || _aud) && typeof payAuditTasksCard === 'function' ? payAuditTasksCard() : null; } catch (e) { return null; } };
  if (_aud) return el('div', { class: 'flex flex-col gap-4' }, addOnFirst, payChecks(), salesSection(true));
  const thisYear = new Date().getFullYear();
  const years = []; for (let y = thisYear; y >= 2024; y--) years.push([y, String(y)]);   // DASHP has no "which years exist" list; an empty year just shows an empty table

  // Detail open: a back link instead of the pickers (the detail belongs to the year / quarter it was opened from).
  if (S.detail) {
    const d = S.detail;
    if (_officeOnly && d.kind === 'office') return dashpOfficeDetailView(S);
    return el('div', { class: 'flex flex-col gap-4' },
      el('div', { class: 'card p-3 flex items-center gap-3 flex-wrap' },
        el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: () => { S.detail = null; mountApp(); } },
          '← ' + (d.kind === 'tech' ? 'All technicians' : d.kind === 'office' ? 'All office staff' : 'All sales reps')),
        // Technician: hop between this person's quarters without going back to the list.
        d.kind === 'tech' ? dashpTabs([1, 2, 3, 4].map(q => [q, 'Q' + q]), d.quarter, (q) => { S.detail = Object.assign({}, d, { quarter: Number(q) }); mountApp(); }) : null,
        el('div', { class: 'text-[10px] flex-1 text-right', style: { color: 'var(--text-subtle)' } }, d.kind === 'office' ? 'Live · the same stub payroll pays from' : 'Read-only · calculated by DASHP, refreshed hourly')),
      d.kind === 'tech' ? dashpTechDetailView(S) : d.kind === 'office' ? dashpOfficeDetailView(S) : dashpD2dDetailView(S));
  }

  // Build the list first: the technician list works out which quarter to show, and the bar's select reads it.
  const _off = S.tab === 'office' || S.tab === 'run' || S.tab === 'backend';
  const body = S.tab === 'tech' ? dashpTechList(S) : S.tab === 'backend' ? dashpOfficeBackend(S) : _off ? dashpOfficeList(S) : dashpD2dList(S);
  return el('div', { class: 'flex flex-col gap-4' },
    addOnFirst,
    // The Pay checks card is retired from Office Staff (per Isaac, Dec 17 2026): held accounts sit inside each rep, and the same checks stay in Reporting > Auditing.
    el('div', { class: 'flex items-center gap-3 flex-wrap border-b', style: { borderColor: 'var(--border)' } },   // no box around the row or the tabs (per Isaac, Dec 17 2026) — the Competitions look
      dashpTabs(_tabs, S.tab, (v) => { S.tab = v; S.detail = null; mountApp(); }, false, true),
      el('div', { class: 'text-[10px] flex-1 text-right', style: { color: 'var(--text-subtle)' } }, _off ? '' /* no description on Office Staff (per Isaac, Dec 11 2026) */ : 'Read-only · calculated by DASHP, refreshed hourly'),
      dashpSelect('Year', S.year, years, (v) => { S.year = Number(v); S.techQuarter = null; mountApp(); }, true),
      S.tab === 'backend' ? null : _off
        ? dashpSelect('Pay period', S.osPeriodShown == null ? 'year' : S.osPeriodShown, [['year', 'Full year'], ...getPayPeriods(S.year).map(p => [p.id, p.label])], (v) => { S.osPeriod = v === 'year' ? 'year' : Number(v); mountApp(); }, true)
        : S.tab === 'tech'
        ? dashpSelect('Quarter', S.techQuarterShown || 'year', [['year', 'Full year'], [1, 'Q1'], [2, 'Q2'], [3, 'Q3'], [4, 'Q4']], (v) => { S.techQuarter = v === 'year' ? 'year' : Number(v); mountApp(); }, true)
        : dashpSelect('Version', S.d2dType || 'live', [['live', 'Live'], ['pinned', 'Pinned'], ['final', 'Final']], (v) => { S.d2dType = v; mountApp(); }, true),
      _off ? null : el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: () => dashpRefresh() }, '↻ Refresh')),
    body,
    null);   // the Sales & audit queue is retired from the Office Staff tabs (per Isaac, Dec 17 2026): Held, Archived, History and the status dropdowns live in Pay run and Backend
}

// Office reps do not see the Commissions tab for now (per Isaac, Dec 16 2026: "hide commissions from reps ... until we get it in a better
// spot"). Flip to true to bring their own-pay view back. Admins, developers and auditors are unchanged.
const DASHP_OFFICE_REPS_SEE_COMMISSIONS = false;
registerRiddModule({
  id: 'dashp',                 // the view key and the URL hash (#dashp)
  label: 'Commissions',
  title: 'COMMISSIONS',
  icon: () => (typeof svg === 'function' ? svg('<path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>') : el('span', {}, '$')),
  canView: () => { const r = state.profile && state.profile.role; return isAdminRole(r) || isDeveloperRole(r) || r === 'auditor' || (DASHP_OFFICE_REPS_SEE_COMMISSIONS && typeof dashpOfficeIsRep === 'function' && dashpOfficeIsRep(state.profile)); },   // office reps: their own pay (+ their sales, folded under it); auditors: the audit queue (per Isaac, Nov 18 / 23)
  render: () => dashpView(),
});