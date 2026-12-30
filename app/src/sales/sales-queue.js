// ┌─ src/50-sales-queue.js ─────────────────────────────────────────────────────
// │ The Sales queues (Upfront / Pending Backend Lock / Archived / History) shared by all rep types, audit controls, CSV export.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────
// VIEW: SALES — pending queue (+ new sale opens modal via FAB)
// ──────────────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────
// VIEW: SALES — spreadsheet-style table matching the RIDD SALES sheet
//   Rep:   sees only their own pending / below-min / nsf sales
//   Admin: sees every rep's pending sales + inline audit dropdown per row
// ──────────────────────────────────────────────────────────────────────────
// Placeholder for tabs being rebuilt (per Isaac, Oct 15): Sales Rep / Technician Sales + Pay.
// Non-commissionable sellers (per Isaac, Oct 15): house logins like "RIDD Account" never earn commission, so
// their sales stay off the Sales tab. Settings → Configurations → Commission Rules → Non-commissionable sellers
// (adminRules.nonCommSellers); names match in any order ("Account, RIDD" = "RIDD Account").
const NONCOMM_DEFAULT = ['RIDD Account'];
const _nameSig = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
function nonCommSellers() { const r = (typeof _adminRules === 'function') ? _adminRules() : null; return (r && Array.isArray(r.nonCommSellers)) ? r.nonCommSellers : NONCOMM_DEFAULT; }
function setNonCommSellers(list) { if (typeof _setAdminRule === 'function') _setAdminRule('nonCommSellers', list); }
function isNonCommSale(s) {
  const sigs = new Set(nonCommSellers().map(_nameSig).filter(Boolean)); if (!sigs.size) return false;
  const p = s.rep_id ? (state.allProfiles || []).find(x => x.id === s.rep_id) : null;
  return sigs.has(_nameSig(p ? p.full_name : '')) || sigs.has(_nameSig(s.crm_seller_name));
}
function viewUnderConstruction(what) {
  return el('div', { class: 'card p-10 text-center flex flex-col items-center gap-2' },
    el('div', { style: { fontSize: '28px' } }, '\u{1F6A7}'),
    el('div', { class: 'text-base font-bold' }, 'Under construction'),
    el('div', { class: 'text-xs text-muted-' }, (what ? what.charAt(0).toUpperCase() + what.slice(1) : 'This tab') + ' is coming soon.'));
}
function viewSales() {
  const isAdmin = isAdminRole(state.profile?.role);
  // One renderer, three queues: Inside Sales ('sales'), D2D ('d2d_sales'),
  // Technicians ('tech_sales'). Rows carry queue_type from the sync.
  const _queue = SALES_QUEUE_OF_VIEW[state.view] || 'office';
  // Sales Rep + Technician Sales tabs (per Isaac, Oct 15): under construction while the Office Staff flow is
  // built out — they get it next, with their own commission rules.
  if (_queue === 'd2d' || _queue === 'tech') {
    return viewUnderConstruction((_queue === 'd2d' ? 'Sales Rep' : 'Technician') + ' sales');
  }
  // Reach (Settings → Permissions → Sales tab rows): 'self' = own sales (the
  // default); team / dept / everyone widen it to those reps' sales.
  const _salesScope = isAdmin ? 'all' : ((typeof userScope === 'function') ? userScope('sales_scope') : 'self');
  const _profName = new Map((state.allProfiles || []).map(p => [String(p.id), p.full_name || '']));
  const _mine = (s) => s.rep_id === state.profile.id || (_salesScope !== 'self' && _salesScope !== 'none' && repInReach(_salesScope, _profName.get(String(s.rep_id)) || ''));
  const _pool = _queue === 'office' ? (isAdmin ? state.allSales : (_salesScope === 'self' ? state.mySales : (state.allSales || []).filter(_mine)))
    : ((state.queueSales && state.queueSales[_queue]) || []).filter(s => isAdmin || _mine(s));
  const source  = (_pool || []).filter(s => !isNonCommSale(s));   // house / non-commissionable sellers stay off the Sales tab
  // The Sales tab is the active queue — anything that still needs admin/auditor
  // attention OR is in flight to payroll. A sale falls off only when payroll
  // is RUN (payroll_processed_at set) AND the backend lock is decided
  // (lock_status set to lock or chargeback). At that point it lives in History.
  // Cancelled / Reschedule / Not Payable are terminal — they go straight to
  // History too (Cancelled is reinstateable from there).
  // Not Payable (per Isaac, Nov 7) stays on Upfront until a payroll run has gone past it (payroll_skipped_at),
  // then it's Archived; if it recovers (contract signed, price fixed) the stamp clears and it comes back.
  // Flagged for Audit waits on Upfront for an auditor — never auto-approved, never paid while flagged.
  const ACTIVE_QUEUE = new Set(['pending', 'serviced', 'below_minimums', 'nsf', 're_audit', 'flagged_for_audit', 'not_payable']);
  const _npParked = (s) => s.audit_status === 'not_payable' && !!s.payroll_skipped_at;
  const lockOf = (s) => s.lock_status || 'pending';
  // Four queues, toggleable: upfront-payment audit (no first-pass audit yet)
  // vs backend-lock review (audited & paid out, awaiting Lock/Chargeback call)
  // vs cancels (audit_status set to cancelled — Reinstate by flipping Status
  // back to Pending) vs history (settled — locked / charged back / terminally
  // rejected). History was its own top-level tab; now it lives here so the
  // rep can see the whole pipeline in one place.
  if (!state._salesQueueFilter) state._salesQueueFilter = 'upfront';
  const queueFilter = state._salesQueueFilter;
  // The backend queue cross-references the active Reporting snapshot (by
  // customer #). Those rows lazy-load on the Reporting tab — pull them here too
  // so a reviewer landing straight on the backend queue still sees live status.
  if (queueFilter === 'backend' && state.reportingActiveUploadId
      && state.reportingSubscriptionsLoadedFor !== state.reportingActiveUploadId
      && typeof loadReportingSubscriptions === 'function') {
    loadReportingSubscriptions(state.reportingActiveUploadId).then(rows => {
      if (rows == null || state.reportingActiveUploadId == null) return;
      state.reportingSubscriptions = rows;
      state.reportingSubscriptionsLoadedFor = state.reportingActiveUploadId;
      mountApp();
    });
  }
  const HIST_TERMINAL = new Set(['reschedule']);
  // Upfront = everything still on its way to the UPFRONT payroll run: waiting on audit, or approved
  // (Commissionable / Below Minimums / NSF) but not paid yet. It only moves to Pending Backend Lock once
  // the upfront payroll has actually run on it (per Isaac, Oct 15 — no payroll run yet, so nothing
  // should be waiting on a backend decision).
  // Upfront starts Oct 12 (per Isaac, Oct 15 — the 'before 10/12' table is cleared): the new flow begins there.
  const isUpfrontPending = (s) =>
    ACTIVE_QUEUE.has(s.audit_status) && !_npParked(s) && lockOf(s) === 'pending' && !s.payroll_processed_at && saleHasInitialScheduled(s)
    && (_queue !== 'office' || String(s.sold_date || '') >= SALES_FEED_START);
  // Sold but no initial booked yet — kept off Upfront (per Isaac, Oct 15); listed on demand.
  const isAwaitingInitial = (s) =>
    ACTIVE_QUEUE.has(s.audit_status) && !_npParked(s) && lockOf(s) === 'pending' && !s.payroll_processed_at && !saleHasInitialScheduled(s);
  // Pending Backend Lock includes:
  //   (a) audited sales still awaiting a Lock/Chargeback decision, AND
  //   (b) sales already marked Lock or Chargeback that haven't yet had
  //       backend payroll run on them. Marking Lock doesn't bounce the row
  //       off this tab — backend payroll does. The Lock dropdown stays
  //       interactive in case the reviewer needs to flip the decision.
  // Per Isaac (Oct 15): once upfront is paid, the account STAYS here until the quarterly backend payroll runs on
  // it — whatever happens to it meanwhile (cancelled, add-on taken off → Chargeback; 4 paid invoices → Lock).
  let isBackendPending = (s) =>
    s.audit_status !== 'pending' &&
    !!s.payroll_processed_at &&
    !s.backend_payroll_processed_at;
  // Archived (per Isaac) = cancelled sales PLUS the ones parked as Not
  // Payable / Reschedule — they're no longer in flight but aren't settled
  // pay history either. History is strictly the locked / charged-back set.
  // …and after that run, Chargebacks land here with the other non-commissionable accounts; Locks go to History.
  const _awaitingBackend = (s) => !!s.payroll_processed_at && !s.backend_payroll_processed_at;
  let isCancelled = (s) => !_awaitingBackend(s) && (s.audit_status === 'cancelled' || HIST_TERMINAL.has(s.audit_status) || _npParked(s)
    || (lockOf(s) === 'chargeback' && !!s.backend_payroll_processed_at));
  // History = settled. A Lock/Chargeback sale only graduates here once the
  // RUN BACKEND payroll run has stamped backend_payroll_processed_at.
  let isHistory = (s) => lockOf(s) === 'lock' && !!s.backend_payroll_processed_at;
  // Office Staff (per Isaac, Oct 15): every tab starts at the new flow (10/12) — the pre-10/12 tables are cleared.
  const _newFlow = (s) => _queue !== 'office' || String(s.sold_date || '') >= SALES_FEED_START;
  const _isB = isBackendPending, _isC = isCancelled, _isH = isHistory;
  isBackendPending = (s) => _newFlow(s) && _isB(s);
  isCancelled = (s) => _newFlow(s) && _isC(s);
  isHistory = (s) => _newFlow(s) && _isH(s);
  const queueCounts = {
    upfront: source.filter(isUpfrontPending).length,
    backend: source.filter(isBackendPending).length,
    cancels: source.filter(isCancelled).length,
    history: source.filter(isHistory).length,
  };
  const queuePredicate = queueFilter === 'backend' ? isBackendPending
    : queueFilter === 'cancels' ? isCancelled
    : queueFilter === 'history' ? isHistory
    : isUpfrontPending;
  const pending = source.filter(queuePredicate);
  // Sort: oldest first (audit FIFO)
  pending.sort((a, b) => {
    const ta = new Date(a.created_at || a.sold_date).getTime();
    const tb = new Date(b.created_at || b.sold_date).getTime();
    return ta - tb;
  });

  // Apply user filters on top
  const sf = state.salesFilters;
  let filtered = pending;
  if (sf.dateStart) filtered = filtered.filter(s => s.sold_date >= sf.dateStart);
  if (sf.dateEnd) filtered = filtered.filter(s => s.sold_date <= sf.dateEnd);
  if (sf.status) filtered = filtered.filter(s => s.audit_status === sf.status);
  if (sf.lock && queueFilter === 'backend') filtered = filtered.filter(s => lockOf(s) === sf.lock);   // backend key (per Isaac, Oct 15)
  if (sf.repId) filtered = filtered.filter(s => s.rep_id === sf.repId);
  if (sf.contractTypeId) filtered = filtered.filter(s => s.contract_type_id === Number(sf.contractTypeId));
  if (sf.sourceId) filtered = filtered.filter(s => s.source_id === Number(sf.sourceId));
  if (sf.q) { const q = sf.q.toLowerCase(); filtered = filtered.filter(s => ((s.customer_name || '') + ' ' + (s.customer_number || '') + ' ' + (s.notes || '')).toLowerCase().includes(q)); }

  // Sortable column headers — click toggles asc/desc, arrow indicator on
  // the active column. Default: newest first by created_at (FIFO inverted).
  // Default on every queue (per Isaac, Oct 6): Sold Date, newest first —
  // until the user clicks a column, which takes over as usual. (Was created-at,
  // oldest-first on the pending queue.)
  if (!state._salesSort || (!state._salesSortTouched && state._salesSort.key === 'created_at')) state._salesSort = { key: 'sold_date', dir: 'desc' };
  const sortKey = state._salesSort.key;
  const sortDir = state._salesSort.dir;
  const sortVal = (s, key) => {
    switch (key) {
      case 'customer_name':   return (s.customer_name || '').toLowerCase();
      case 'customer_number': return s.customer_number || '';
      case 'rep':             return (state.allProfiles.find(p => p.id === s.rep_id)?.full_name || '').toLowerCase();
      case 'office':          return (state.offices.find(o => o.id === s.office_id)?.name || '').toLowerCase();
      case 'service_type':    return nameFromId(state.serviceTypes, s.service_type_id).toLowerCase();
      case 'contract':        return contractTypeLabelForSale(s).toLowerCase();
      case 'source':          return nameFromId(state.sources, s.source_id).toLowerCase();
      case 'initial_amount':  return Number(s.initial_amount || 0);
      case 'monthly_amount':  return Number(s.monthly_amount || 0);
      case 'revenue_amount':  return Number(s.revenue_amount || 0);
      case 'sold_date':       return s.sold_date || '';
      case 'commission_date': return (commissionableDate(s) || {}).date || '';
      case 'service_date': return s.crm_serviced_at ? String(s.crm_serviced_at).slice(0, 10) : (s.crm_initial_appt_at ? String(s.crm_initial_appt_at).slice(0, 10) : '');
      case 'audit_status':    return s.audit_status || '';
      case 'audited_by':      return (state.allProfiles.find(p => p.id === s.audited_by)?.full_name || '').toLowerCase();
      case 'crm_audit':       return saleAuditFlag(s) === 'passed' ? 2 : saleAuditFlag(s) === 'failed' ? 1 : 0;
      case 'created_at':      return new Date(s.created_at || s.sold_date).getTime();
      default:                return '';
    }
  };
  filtered = filtered.slice().sort((a, b) => {
    // On Pending Backend Lock, always group pending-decision rows above
    // already-decided rows (Lock / Chargeback) regardless of the column the
    // user picked. The decided rows are just waiting on backend payroll —
    // there's nothing to act on, so they shouldn't crowd the top.
    if (queueFilter === 'backend') {
      const decidedA = lockOf(a) !== 'pending' ? 1 : 0;
      const decidedB = lockOf(b) !== 'pending' ? 1 : 0;
      if (decidedA !== decidedB) return decidedA - decidedB;
    }
    const va = sortVal(a, sortKey);
    const vb = sortVal(b, sortKey);
    if (va < vb) return sortDir === 'asc' ? -1 : 1;
    if (va > vb) return sortDir === 'asc' ? 1 : -1;
    // Same value (e.g. several sales on one sold date): most recently logged first.
    return (new Date(b.created_at || b.sold_date).getTime() || 0) - (new Date(a.created_at || a.sold_date).getTime() || 0);
  });

  // Queue toggle is always the first row, regardless of which queue is active.
  // Individual pills that WRAP rather than one segmented strip — the strip
  // overflowed into a horizontal scroll/slider on mobile. Wrapping keeps every
  // pill visible and static on any width.
  // One joined segmented strip that spans the row (per Isaac — same look
  // as the Inside / D2D / Technicians toggle), equal-width segments.
  const queueToggle = el('div', { class: 'queue-strip flex w-full rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } },
    ...[
      { id: 'upfront', label: 'Upfront Sales',                short: 'Sales' },
      { id: 'backend', label: 'Pending Backend Lock', short: 'Backend' },
      { id: 'cancels', label: 'Archived',             short: 'Archived' },    // Cancelled + Not Payable a payroll run went past (per Isaac, Nov 7)
      { id: 'history', label: 'History',              short: 'History' },
    ].map((t, i) => el('button', {
      class: 'px-2.5 py-1 text-[11px] font-bold transition flex items-center justify-center gap-2 whitespace-nowrap' + (i ? ' border-l' : ''),
      style: queueFilter === t.id
        ? { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--border-2)' }
        : { color: 'var(--text-muted)', borderColor: 'var(--border-2)' },
      onclick: () => { state._salesQueueFilter = t.id; mountApp(); },
    },
      // Phones get the short label (the four pills overlapped on 390px).
      el('span', { class: 'queue-strip-full' }, t.label),
      el('span', { class: 'queue-strip-short' }, t.short),
      el('span', {
        class: 'text-[10px] tabular-nums px-1.5 py-0.5 rounded',
        style: queueFilter === t.id
          ? { background: 'rgba(0,0,0,.18)', color: 'var(--accent-text)' }
          : { background: 'var(--card-2)', color: 'var(--text-muted)' },
      }, queueCounts[t.id]),
    )),
  );

  // Filter bar (per Isaac): the same search / status / source / Export CSV
  // strip History uses (minus Export CSV), on every active queue — plus a rep picker for admins.
  const filterControls = () => [
    el('input', {
      id: 'sales-queue-q',
      class: 'flex-1 min-w-[200px] rounded-lg border px-2.5 py-1 text-[11px]',
      placeholder: 'Search customer or notes…',
      value: sf.q || '',
      onchange: e => { if (e.target.value.trim() && typeof trackAction === 'function') trackAction('search:sales_queue', state._salesQueueFilter || 'upfront', { len: e.target.value.trim().length }); },
      oninput: e => {
        sf.q = e.target.value;
        clearTimeout(state._salesQTimer);
        state._salesQTimer = setTimeout(() => {
          mountApp();
          const inp = document.getElementById('sales-queue-q');
          if (inp) { inp.focus(); const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch (_) {} }
        }, 250);
      },
    }),
    el('select', {
      class: 'rounded-xl px-2.5 py-1 text-[11px] font-medium cursor-pointer',
      style: { maxWidth: '140px' },
      onchange: e => { sf.status = e.target.value; mountApp(); },
    },
      el('option', { value: '', selected: !sf.status }, 'All statuses'),
      ...SALE_STATUS_OPTIONS.map(([s, lbl]) =>
        el('option', { value: s, selected: sf.status === s }, lbl)),
    ),
    isAdmin && el('select', {
      class: 'rounded-xl px-2.5 py-1 text-[11px] font-medium cursor-pointer',
      style: { maxWidth: '140px' },
      onchange: e => { sf.repId = e.target.value; mountApp(); },
    },
      el('option', { value: '', selected: !sf.repId }, 'All reps'),
      // Only this tab's rep type (per Isaac, Oct 15): Office Staff here; Sales Reps / Technicians on theirs.
      // (also anyone credited with a sale in this tab's queue, so a rep whose CRM type hasn't synced yet isn't lost).
      ...(() => { const sellers = new Set(source.filter(x => (x.queue_type || 'office') === _queue).map(x => String(x.rep_id))); return (state.allProfiles||[])
        .filter(p => String(p.role || '') !== 'disabled' && ((typeof repTypeGroup === 'function' && repTypeGroup(p) === _queue) || sellers.has(String(p.id)))); })()
        .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')))
        .map(p => el('option', { value: p.id, selected: sf.repId === p.id }, p.full_name)),
    ),
    el('select', {
      class: 'rounded-xl px-2.5 py-1 text-[11px] font-medium cursor-pointer',
      style: { maxWidth: '160px' },
      onchange: e => { sf.sourceId = e.target.value; mountApp(); },
    },
      el('option', { value: '', selected: !sf.sourceId }, 'All sources'),
      // Only the sources on this tab's rows (per Isaac, Oct 15) — not every source in FieldRoutes.
      ...(() => { const ids = new Set(pending.map(x => String(x.source_id))); if (sf.sourceId) ids.add(String(sf.sourceId));
        return (state.sources||[]).filter(src => ids.has(String(src.id))); })().map(src => el('option', { value: src.id, selected: String(sf.sourceId) === String(src.id) }, src.name)),
    ),
    // Run payroll (per Isaac, Oct 15): right of All sources — the pay stubs for every commissionable account.
    (isAdmin && _queue === 'office' && (queueFilter === 'upfront' || queueFilter === 'backend')) && el('button', {
      class: 'rounded-xl px-3 py-1 text-[11px] font-bold transition hover:brightness-95 whitespace-nowrap', style: { background: 'var(--accent)', color: 'var(--accent-text)' },
      title: 'Pay stubs for every commissionable account on Upfront Sales (tick the box on the next page to add the decided Pending Backend Lock accounts) — review, then confirm',
      // Backend accounts ride along when ticked (per Isaac, Oct 15): decided ones only — Lock pays, Chargeback claws back.
      onclick: () => openPayrollRun(source.filter(isUpfrontPending), { backend: source.filter(s => isBackendPending(s) && (lockOf(s) === 'lock' || lockOf(s) === 'chargeback')), includeBackend: queueFilter === 'backend' }),
    }, 'Run payroll'),
    (sf.status || sf.repId || sf.sourceId || sf.q) && el('button', {
      class: 'text-[11px] font-semibold px-2.5 py-1', style: { color: 'var(--accent)' },
      onclick: () => { Object.assign(sf, { dateStart:'', dateEnd:'', status:'', repId:'', contractTypeId:'', sourceId:'', q:'' }); mountApp(); },
    }, 'Clear'),
  ];

  // Top row: queue toggle on the left, status/rep filters right-aligned on
  // every active queue (per Isaac). No + New Sale here — sales are logged
  // from the Dashboard so the metrics stay front and center.
  // Admin totals strip (per Isaac): cumulative count + revenue per queue and
  // for the year, so the tab reads as a P&L of the pipeline, not just a list.
  const _sumRev = (list) => list.reduce((a, s) => a + (Number(s.revenue_amount) || 0), 0);
  const _yr = String(new Date().getFullYear());
  const _ytd = source.filter(s => String(s.sold_date || '').slice(0, 4) === _yr);
  // Phones (per Isaac, Oct 6): all five on ONE short row — label over the
  // number, no count line (the queue pills right below carry the counts).
  const _phoneT = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch { return false; } })();
  const _tile = (label, list, accent, short) => {
    const rev = _sumRev(list), cnt = list.length.toLocaleString() + ' sale' + (list.length === 1 ? '' : 's');
    if (_phoneT) return el('div', { class: 'min-w-0 text-center', title: cnt, style: { flex: '1 1 0', padding: '5px 2px', borderLeft: '1px solid var(--border)' } },
      el('div', { class: 'uppercase font-semibold truncate', style: { fontSize: '8px', letterSpacing: '.08em', color: 'var(--text-subtle)' } }, short || label),
      el('div', { class: 'font-black tabular-nums', style: Object.assign({ fontSize: '13px', lineHeight: '1.25' }, accent ? { color: 'var(--accent)' } : {}) }, (rev >= 100000 && fmt.usdShort) ? fmt.usdShort(rev) : fmt.usd0(rev)));
    return el('div', { class: 'flex-1 min-w-0 px-3 py-2 text-center', style: { borderLeft: '1px solid var(--border)' } },
      el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, label),
      el('div', { class: 'text-base font-black tabular-nums', style: accent ? { color: 'var(--accent)' } : {} }, fmt.usd0(rev)),
      el('div', { class: 'text-[10px] tabular-nums text-muted-' }, cnt));
  };
  // Totals strip hidden for every user (per Isaac, Oct 28) — the queue pills right below carry the counts.
  const totalsStrip = false ? el('div', { class: _phoneT ? 'card flex items-stretch overflow-hidden' : 'card flex items-stretch overflow-x-auto sales-totals-strip' },
    _tile(_yr + ' sold', _ytd, true, "'" + _yr.slice(2) + ' Sold'),
    _tile('Upfront', source.filter(isUpfrontPending)),
    _tile('Backend lock', source.filter(isBackendPending), false, 'Backend'),
    _tile('Cancelled', source.filter(isCancelled)),
    _tile('History', source.filter(isHistory))) : null;
  if (totalsStrip && _phoneT && totalsStrip.firstChild) totalsStrip.firstChild.style.borderLeft = '0';
  const queueRow = el('div', { class: 'flex flex-col gap-3' }, totalsStrip, el('div', { class: 'flex items-center justify-between gap-3 flex-wrap' }, queueToggle));
  // Phones (per Isaac): dropdowns share the top row (reps / sources /
  // statuses fit three across), the search bar spans the row below.
  const _phoneQ = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch { return false; } })();
  const filterBar = queueFilter !== 'history'
    ? (_phoneQ ? (() => {
        const ctl = filterControls().filter(Boolean);
        const search = ctl.find(n => n.id === 'sales-queue-q');
        const rest = ctl.filter(n => n !== search);
        rest.forEach(n => { if (n.tagName === 'SELECT') { n.style.maxWidth = ''; n.style.minWidth = '0'; n.classList.add('flex-1'); } });
        search.classList.remove('min-w-[200px]'); search.classList.add('w-full');
        return el('div', { class: 'flex flex-col gap-2' },
          el('div', { class: 'flex gap-2 items-center' }, ...rest),
          search);
      })() : el('div', { class: 'flex flex-wrap gap-2 items-center' }, ...filterControls()))
    : null;

  // History pill swaps in the (settled) history view inline — same toggle on
  // top, but the body comes from viewHistory rather than the active-queue
  // table. No "+ New Sale" button here; settled sales aren't created from
  // the History view.
  if (queueFilter === 'history') {
    return el('div', { class: 'flex flex-col gap-5 w-full' },
      queueRow,
      viewHistory({ embedded: true }),
    );
  }

  return el('div', { class: 'flex flex-col gap-5 w-full' },
    (typeof repTodayStrip === 'function') ? repTodayStrip() : null,
    queueRow,
    filterBar,


    // 👻 Unlogged sales (per Isaac) — CRM subscriptions in this rep's name
    // with a signed agreement that were never logged here. Ghosted rows the
    // rep can Claim (opens Log Sale pre-filled) or mark Not mine.
    queueFilter === 'upfront' ? unloggedSalesBlock(isAdmin) : null,

    // ── Table ──
    filtered.length === 0
      ? el('div', { class: 'card p-10 text-center text-muted- text-sm' },
          isAdmin
            ? (queueFilter === 'backend'
                ? 'No sales waiting on a backend-lock decision.'
                : queueFilter === 'cancels'
                  ? 'Nothing archived \u2014 no cancelled, not-payable or rescheduled sales.'
                  : 'All caught up \u2014 no sales waiting for upfront audit.')
            : 'Nothing pending — new sales arrive from FieldRoutes automatically.')
      : el('div', {},
          // Mobile: card list (hidden on sm+). Tapping a card opens the same
          // edit modal as clicking a desktop row, so the rep can fix details
          // or admins can audit on a phone without horizontal-scrolling a
          // 13-column table.
          // One layout per screen size (per Isaac, Nov 2 — speed pass): both used to be built on every render and one
          // hidden by CSS; on live data that was 889ms (desktop feed) + 560ms (phone cards) per render.
          _salesPhone() ? salesCardsMobile(filtered, { isAdmin, queueFilter }) : null,
          // Upfront queue (per Isaac, Oct 14): sales from Oct 12 on — when office add-ons started — read as the
          // TV's Latest-sales rows with their add-ons and initial date; anything older keeps the table below.
          // Pending Backend Lock (office) reads the same rows — with invoices paid + days aging to watch (per Isaac, Oct 15).
          // Office Staff (per Isaac, Oct 15): all four tabs — Upfront, Pending Backend Lock, Archived, History — read as the
          // same rows. Sales before the new flow (10/12) keep the old table underneath.
          // Backend commission cards over the rows on screen (per Isaac, Nov 7) — the Pay tab's backend row.
          (!_salesPhone() && queueFilter === 'backend' && typeof backendSummaryStrip === 'function') ? backendSummaryStrip(filtered) : null,
          (!_salesPhone() && (queueFilter === 'upfront' || _queue === 'office') && filtered.some(s => String(s.sold_date || '') >= SALES_FEED_START))
            ? el('div', { class: 'hidden sm:block mb-5' }, salesFeed(filtered.filter(s => String(s.sold_date || '') >= SALES_FEED_START), { isAdmin, mode: queueFilter === 'backend' ? 'backend' : 'upfront',
                title: queueFilter === 'backend' ? 'Pending Backend Lock' : queueFilter === 'cancels' ? 'Archived' : queueFilter === 'history' ? 'History' : 'Upfront Sales' })) : null,   // titles = the tab names (per Isaac, Oct 15)
          (_salesPhone() || ((queueFilter === 'upfront' || _queue === 'office') && !filtered.some(s => String(s.sold_date || '') < SALES_FEED_START))) ? null :
          el('div', { class: 'hidden sm:block' },
            (queueFilter === 'upfront' || _queue === 'office') && filtered.some(s => String(s.sold_date || '') >= SALES_FEED_START) ? el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted- mb-2' }, 'Before ' + fmt.dateShortYear(SALES_FEED_START)) : null,
            salesTable((queueFilter === 'upfront' || _queue === 'office') ? filtered.filter(s => String(s.sold_date || '') < SALES_FEED_START) : filtered, { isAdmin, sortKey, sortDir,
              // Pending Backend Lock surfaces the second-pass review controls
              // (Audit 2 + Lock dropdown) plus any enriched columns from an
              // uploaded backend report so admins can decide row-by-row.
              showBackend: queueFilter === 'backend',
              // Pending queue (admins): live CRM account columns — status,
              // current sub, balance, aging, services done — so the backend
              // picture is visible while the sale is still upfront-pending.
              // (Live CRM account columns retired from the Upfront queue — per
              // Isaac, the Archived layout is the model; the CRM ✓ chips already
              // carry billing / past-due / serviced.)
              showCrmAccount: false,
              showReportCols: queueFilter === 'backend' && filtered.some(s => s.backend_report_uploaded_at),
              // Tint already-decided rows so they recede behind the rows still
              // needing a decision. Only applies on Pending Backend Lock.
              rowStyle: queueFilter === 'backend'
                ? (s) => lockOf(s) !== 'pending' ? { opacity: '.55', background: 'var(--bg-subtle)' } : null
                : null,
              onSort: (key) => {
                state._salesSortTouched = true;   // user took over — stop the oldest-first default
                if (state._salesSort.key === key) {
                  state._salesSort.dir = state._salesSort.dir === 'asc' ? 'desc' : 'asc';
                } else {
                  // Numeric / date columns default to descending (largest/newest first);
                  // text columns default to ascending (A→Z).
                  const NUMERIC = new Set(['initial_amount', 'monthly_amount', 'revenue_amount', 'sold_date', 'commission_date', 'created_at']);
                  state._salesSort = { key, dir: NUMERIC.has(key) ? 'desc' : 'asc' };
                }
                mountApp();
              },
            }),
          ),
        ),
  );
}

// 👻 Unlogged ("ghost") sales strip — sits above the Pending Upfront table.
// Reps see their own open ghosts; admins see every rep's. Claim opens the
// normal Log Sale form pre-filled from the CRM row and, once the sale is
// inserted, marks the ghost claimed (linked to the new sale). Not mine
// dismisses it (admins can still see dismissed rows in the DB).
function unloggedSalesBlock(isAdmin) {
  // Per Isaac: with auto-log on, sales match by FieldRoutes rep id — nobody
  // claims anything. The strip only shows when auto-log is switched off.
  const _al = state._autolog || state._autologCache;
  if (!_al || _al.enabled) return null;   // unknown yet or ON → no strip
  const all = state.unloggedSales || [];
  const mine = all.filter(g => g.status === 'open' && (isAdmin || g.rep_id === state.profile?.id));
  if (!mine.length) return null;
  const repName = (id) => (state.allProfiles || []).find(p => p.id === id)?.full_name || '';
  const norm = (x) => String(x || '').trim().toLowerCase();
  const resolve = async (g, status, saleId) => {
    const upd = { status, resolved_at: new Date().toISOString(), resolved_by: state.profile?.id || null };
    if (saleId) upd.sale_id = saleId;
    if (DEMO) { Object.assign(g, upd); saveDemoData(); mountApp(); return; }
    const { error } = await supabase.from('unlogged_sales').update(upd).eq('id', g.id);
    if (error) { toast('Could not update: ' + error.message, 'error'); return; }
    Object.assign(g, upd);
    mountApp();
  };
  const claim = (g) => {
    // Map the CRM names onto the app's lookup ids; anything that doesn't
    // resolve is left blank for the rep to pick.
    const ctName = (Number(g.contract_months) || 12) + ' Months';
    const prefill = {
      rep_id: g.rep_id,
      customer_name: g.customer_name,
      customer_number: g.customer_number,
      office_id: (state.offices || []).find(o => norm(o.name) === norm(g.office_name))?.id ?? null,
      contract_type_id: (state.contractTypes || []).find(c => norm(c.name) === norm(ctName))?.id ?? null,
      service_type_id: (state.serviceTypes || []).find(t => norm(t.name) === norm(g.crm_subscription))?.id ?? null,
      source_id: (state.sources || []).find(o => norm(o.name) === norm(g.subscription_source))?.id ?? null,
      initial_amount: g.initial_amount,
      monthly_amount: g.monthly_amount,
      sold_date: g.sold_date,
      notes: 'Claimed from FieldRoutes (unlogged) · signed ' + (g.contract_signed_at || '—'),
    };
    openNewSaleModal(g.rep_id, null, { prefill, onLogged: (saleId) => resolve(g, 'claimed', saleId) });
  };
  // Same columns as the sales table below (per Isaac) so the eye doesn't
  // re-learn a layout: Customer Name · Customer # · Office Rep · Office ·
  // Service Type · Contract Type · Source · Initial · Monthly · Revenue ·
  // Sold Date · Signed · actions. Shown 25 at a time; a search box narrows.
  const st = (state._unlogged = state._unlogged || { limit: 25, q: '' });
  const q = norm(st.q);
  const shown = q ? mine.filter(g => norm(g.customer_name + ' ' + g.customer_number + ' ' + repName(g.rep_id) + ' ' + g.crm_subscription + ' ' + g.subscription_source + ' ' + g.office_name).includes(q)) : mine;
  const th = (t, right) => el('th', { class: (right ? 'text-right' : 'text-left') + ' px-2 py-2 font-semibold whitespace-nowrap' }, t);
  const td = (c, cls = '') => el('td', { class: 'px-2 py-2 ' + cls }, c);
  const row = (g) => el('tr', {
    class: 'border-t border- transition',
    style: { opacity: '.72' },
    title: 'In FieldRoutes this subscription is sold by ' + (repName(g.rep_id) || 'this rep') + ' with a signed agreement, but it was never logged here.',
  },
    el('td', { class: 'pl-4 pr-2 py-2 font-medium whitespace-nowrap max-w-[160px] truncate', title: g.customer_name }, g.customer_name || ('Customer ' + g.customer_number)),
    td(el('span', { class: 'text-muted- tabular-nums' }, g.customer_number || '—'), 'whitespace-nowrap'),
    td(el('span', { class: 'text-[11px] font-medium whitespace-nowrap' }, (repName(g.rep_id) || '—').split(' ')[0])),
    td(el('span', { class: 'text-muted- whitespace-nowrap' }, g.office_name || '—')),
    td(el('span', { class: 'text-muted- max-w-[140px] truncate inline-block align-bottom', title: g.crm_subscription }, g.crm_subscription || '—')),
    td(el('span', { class: 'text-muted- whitespace-nowrap' }, (Number(g.contract_months) || 12) + ' Mo')),
    td(el('span', { class: 'text-muted- whitespace-nowrap max-w-[110px] truncate inline-block align-bottom', title: g.subscription_source }, g.subscription_source || '—')),
    el('td', { class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap' }, fmt.usd(g.initial_amount || 0)),
    el('td', { class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap text-muted-' }, fmt.usd(g.monthly_amount || 0)),
    el('td', { class: 'px-2 py-2 text-right tabular-nums font-semibold whitespace-nowrap' }, fmt.usd(g.revenue_amount || 0)),
    td(el('span', { class: 'text-muted- tabular-nums whitespace-nowrap' }, fmt.dateShortYear(g.sold_date))),
    td(el('span', { class: 'text-muted- tabular-nums whitespace-nowrap' }, g.contract_signed_at ? fmt.dateShortYear(g.contract_signed_at) : '—')),
    el('td', { class: 'px-2 py-2 whitespace-nowrap' },
      el('div', { class: 'flex items-center gap-1.5 justify-end' },
        el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: () => claim(g) }, 'Claim'),
        el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition hover:brightness-95', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' },
          onclick: () => { if (confirm('Mark this subscription as not yours? It will leave your board.')) resolve(g, 'dismissed'); } }, 'Not mine'))),
  );
  const search = el('input', { type: 'search', placeholder: 'Search unlogged…', value: st.q, class: 'rounded-lg border px-2.5 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', minWidth: '180px' },
    oninput: (e) => { st.q = e.target.value; st.limit = 25; clearTimeout(st._t); st._t = setTimeout(() => mountApp(), 250); } });
  return el('div', { class: 'card overflow-hidden mb-4' },
    el('div', { class: 'flex items-center justify-between gap-3 px-4 py-2.5 flex-wrap' },
      el('div', { class: 'flex items-center gap-2' },
        el('span', { class: 'font-bold text-sm' }, 'Unlogged sales'),
        el('span', { class: 'text-[11px] text-muted-' }, mine.length + ' in FieldRoutes under ' + (isAdmin ? 'reps’ names' : 'your name') + ', signed, not logged here')),
      el('div', { class: 'flex items-center gap-2 flex-wrap' },
        search,
        el('span', { class: 'text-[10px] text-muted-' }, 'Claim to log it and start the audit · Not mine to dismiss'))),
    el('div', { class: 'scroll-x' },
      el('table', { class: 'w-full text-xs' },
        el('thead', { class: 'text-[9px] uppercase tracking-wider text-muted- bg-card2-' },
          el('tr', {}, el('th', { class: 'text-left pl-4 pr-2 py-2 font-semibold whitespace-nowrap' }, 'Customer Name'), th('Customer #'), th('Office Rep'), th('Office'), th('Service Type'), th('Contract Type'), th('Source'), th('Initial', true), th('Monthly', true), th('Revenue', true), th('Sold Date'), th('Signed'), th(''))),
        el('tbody', {}, ...shown.slice(0, st.limit).map(row)))),
    shown.length > st.limit
      ? el('div', { class: 'px-4 py-2 border-t text-center', style: { borderColor: 'var(--border)' } },
          el('button', { class: 'text-[11px] font-semibold', style: { color: 'var(--accent)' }, onclick: () => { st.limit += 50; mountApp(); } }, 'Show more (' + (shown.length - st.limit) + ' left)'))
      : null);
}

// Mobile-only card list. Mirrors salesTable for phones: each sale is a tap-
// target that opens the same edit modal as a desktop row. Admins also get the
// status + auditor dropdowns inline so they can audit on a phone. We keep this
// deliberately spare — no sort headers, no filter chips, no horizontal scroll.
// Phone = below Tailwind's sm breakpoint (640px), the same line the CSS used to hide one of the two layouts.
function _salesPhone() { try { return window.matchMedia('(max-width: 639.98px)').matches; } catch (e) { return false; } }
// Crossing the breakpoint (rotate, resize) re-renders the Sales screen into the other layout.
try { window.matchMedia('(max-width: 639.98px)').addEventListener('change', () => { if (typeof SALES_QUEUE_OF_VIEW !== 'undefined' && SALES_QUEUE_OF_VIEW[state.view]) mountApp(); }); } catch (e) { /* old Safari: no change event */ }
function salesCardsMobile(rows, { isAdmin = false, queueFilter = 'upfront' } = {}) {
  // Compact cards (per Isaac, Oct 6): two lines per sale — about half the old height.
  return el('div', { class: 'flex flex-col sm:hidden', style: { gap: '6px' } },
    ...rows.map(s => {
      const rep = s.rep_id ? (state.allProfiles.find(p => p.id === s.rep_id) || (state.profile && state.profile.id === s.rep_id ? state.profile : null)) : null;
      const repFirst = rep ? (rep.full_name || '').split(' ')[0] : (s.crm_seller_name ? String((typeof flipLastFirst === 'function' ? flipLastFirst(s.crm_seller_name) : s.crm_seller_name)).split(' ')[0] + ' (no account)' : 'Unlinked');
      const ctName = contractTypeLabelForSale(s);
      const noteTxt = s.notes || '';
      const rptM = (queueFilter === 'backend' && (state.reportingSubscriptions || []).length)
        ? reportingBackendMatch(s.customer_number)
        : null;
      return el('div', {
        class: 'card transition active:brightness-95',
        style: { padding: '8px 12px' },
        onclick: (e) => {
          if (e.target.closest('select, button, input, textarea, a')) return;
          openNewSaleModal(null, s);
        },
      },
        // Line 1: customer · revenue · status chip
        el('div', { class: 'flex items-center gap-2' },
          el('div', { class: 'font-semibold text-sm truncate min-w-0 flex-1', title: s.customer_name }, s.customer_name),
          el('span', { class: 'tabular-nums font-bold text-sm whitespace-nowrap' }, fmt.usd(s.revenue_amount)),
          statusChip(s.audit_status),
        ),
        // Line 2: # · sold · service on the left; rep (admin) · contract on the right
        el('div', { class: 'flex items-center justify-between gap-2 text-[11px] text-muted-', style: { marginTop: '2px' } },
          el('span', { class: 'truncate min-w-0' },
            [
              s.customer_number ? '#' + s.customer_number : null,
              'sold ' + fmt.dateShort(s.sold_date),
              s.crm_serviced_at ? '\u2713 ' + fmt.dateShort(String(s.crm_serviced_at).slice(0, 10)) : s.crm_initial_appt_at ? 'svc ' + fmt.dateShort(String(s.crm_initial_appt_at).slice(0, 10)) : 'not scheduled',
            ].filter(Boolean).join(' \u00b7 ')),
          el('span', { class: 'whitespace-nowrap shrink-0' }, (isAdmin && repFirst ? repFirst + ' \u00b7 ' : '') + ctName),
        ),
        // Backend queue: live account state cross-referenced from the snapshot.
        (queueFilter === 'backend' && (state.reportingSubscriptions || []).length) && el('div', {
          class: 'flex items-center gap-2 mt-1 text-[11px] flex-wrap',
        },
          rptM
            ? el('span', {
                class: 'inline-block px-2 py-0.5 rounded-full text-[10px] font-bold',
                style: rptM.isActive ? { background: 'rgba(223,100,58,.15)', color: '#DF643A' } : { background: 'rgba(220,38,38,.12)', color: '#DC2626' },
              }, rptM.status)
            : el('span', { style: { color: 'var(--text-subtle)' } }, 'No CSV match'),
          rptM && el('span', { class: 'text-muted-', style: (rptM.daysPastDue > 0) ? { color: '#DC2626', fontWeight: '600' } : {} },
            (rptM.daysPastDue != null ? rptM.daysPastDue.toLocaleString() : '—') + ' days past due'),
          rptM && rptM.completedServices != null && el('span', { class: 'text-muted-' }, rptM.completedServices.toLocaleString() + ' svcs done'),
        ),
        // Optional note preview
        noteTxt && el('div', {
          class: 'mt-1 text-[11px] italic text-muted- truncate',
        }, noteTxt),
        // Admin-only inline audit controls. On Backend Lock queue, surface the
        // second-pass dropdowns instead so the reviewer can decide right here.
        isAdmin && el('div', { class: 'flex items-center gap-2 mt-1.5 flex-wrap' },
          queueFilter === 'backend'
            ? [auditor2Select(s.id), lockStatusSelect(s.id)]
            : [statusSelect(s.id), auditorSelect(s.id)],
        ),
      );
    }),
  );
}

// ── Backend cross-reference: rep-logged sales ↔ active Reporting snapshot ──
// A sale's customer_number is the FieldRoutes customer ID, which matches a
// reporting row's customer_id. We index the snapshot by that ID (cached per
// loaded snapshot) so the backend queue can show each account's CURRENT state.
let _reportingCustIndex = null, _reportingCustIndexFor = null;
function reportingCustomerIndex() {
  const sig = (state.reportingSubscriptionsLoadedFor || '') + ':' + (state.reportingSubscriptions || []).length;
  if (_reportingCustIndexFor === sig && _reportingCustIndex) return _reportingCustIndex;
  const map = new Map();
  for (const r of (state.reportingSubscriptions || [])) {
    const id = r.customer_id != null ? String(r.customer_id).trim() : '';
    if (!id) continue;
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(r);
  }
  _reportingCustIndex = map;
  _reportingCustIndexFor = sig;
  return map;
}

// Current account state for one customer, for the backend cross-reference.
// Per the workflow: an upsell can change the subscription over time, so we
// report whatever is LIVE on the account now rather than the originally-sold
// sub. Returns null when the customer isn't in the active snapshot at all.
function reportingBackendMatch(custNumber, index) {
  const id = custNumber != null ? String(custNumber).trim() : '';
  if (!id) return null;
  const matched = (index || reportingCustomerIndex()).get(id);
  if (!matched || !matched.length) return null;
  const isActive = (r) => (r.subscription_status || '').toLowerCase() === 'active' && !r.subscription_date_canceled;
  const active = matched.filter(isActive);
  const pickBy = (arr, score) => arr.slice().sort((a, b) => score(b) - score(a))[0];
  let pick;
  if (active.length) {
    // The established live sub: most completed services, tie-broken by ARV.
    pick = pickBy(active, r => (Number(r.subscription_completed_services) || 0) * 1e6 + (Number(r.annual_recurring_value) || 0));
  } else {
    // Nothing active: prefer a Pending/Completed-initial sub (a frozen
    // re-keyed ghost must never outrank its live twin), then fall back to
    // the most recently canceled sub for context.
    const ps = matched.filter(r => ['pending', 'completed'].includes(String(r.initial_status || '').toLowerCase()));
    pick = ps.length
      ? pickBy(ps, r => (Number(r.subscription_completed_services) || 0) * 1e6 + (Number(r.annual_recurring_value) || 0))
      : (pickBy(matched, r => Date.parse(r.subscription_date_canceled || '') || 0) || matched[0]);
  }
  return {
    isActive: active.length > 0,
    status: active.length > 0 ? 'Active' : 'Inactive',
    subscription: pick.subscription || null,
    daysPastDue: pick.days_past_due != null ? Number(pick.days_past_due) : null,
    // Customer-level dollar balance (fieldRoutes_responsibleBalance) — same
    // on every sub row, so read it off the pick.
    balance: pick.responsible_balance != null ? Number(pick.responsible_balance) : null,
    completedServices: pick.subscription_completed_services != null ? Number(pick.subscription_completed_services) : null,
    cancelDate: pick.subscription_date_canceled || null,
    cancelReason: pick.subscription_cancellation_reason || null,
    matchedCount: matched.length,
  };
}

// CRM revenue verdict for one logged sale. The 30-min sync stamps crm_status
// on the row (authoritative, visible to everyone); when a sale is newer than
// the last stamp and this browser has the reporting snapshot loaded (admins),
// fall back to a LIVE check so a just-logged sale gets its verdict instantly.
function saleCrmVerdict(s, index) {
  if (s.crm_status) {
    return { status: s.crm_status, cv: s.crm_contract_value != null ? Number(s.crm_contract_value) : null, sub: s.crm_subscription || null, live: false };
  }
  const idx = index || reportingCustomerIndex();
  if (!idx || !idx.size) return { status: 'unchecked', cv: null, sub: null, live: true };   // reps have no snapshot — wait for the sync stamp
  const id = s.customer_number != null ? String(s.customer_number).trim() : '';
  const rows = id ? idx.get(id) : null;
  if (!rows || !rows.length) return { status: 'not_found', cv: null, sub: null, live: true };
  const rev = Number(s.revenue_amount) || 0;
  const soldT = Date.parse(s.sold_date || '') || 0;
  const near = soldT ? rows.filter(r => { const t = Date.parse(r.sold_date || ''); return t && Math.abs(t - soldT) <= 7 * 86400000; }) : [];
  const pool = near.length ? near : rows;
  let best = pool[0], bestDiff = Infinity;
  for (const r of pool) {
    const v = Number(r.subscription_contract_value) || 0;
    const d = Math.abs(v - rev);
    if (d < bestDiff) { bestDiff = d; best = r; }
  }
  const cv = Number(best.subscription_contract_value) || 0;
  return { status: bestDiff === 0 ? 'verified' : bestDiff <= 1 ? 'near_match' : 'revenue_mismatch', cv, sub: best.subscription || null, live: true,
    // Post-sale truth: did the CRM copy of this sale get CANCELLED after we
    // audited/paid it? Surfaced as a queue chip so pay reconciliation isn't manual.
    crmCancelled: best.subscription_date_canceled || null,
    crmCancelReason: best.subscription_date_canceled ? reportingCancelReasonOf(best) : null };
}

function salesTable(rows, { isAdmin = false, sortKey, sortDir, onSort, showBackend = false, showReportCols = false, showCrmAccount = false, rowStyle } = {}) {
  // Backend queue AND the pending queue (showCrmAccount) cross-reference the
  // active Reporting snapshot by customer #: live account status, current
  // sub, balance, aging, services done — the backend picture, up front.
  const rptIndex = (showBackend || showCrmAccount) ? reportingCustomerIndex() : null;
  const showRptStatus = !!(rptIndex && rptIndex.size);
  const cell = (content, extraClass = '') => el('td', {
    class: 'px-2 py-2 ' + extraClass,
  }, content);

  // Sortable header. Pass `sortableKey` to make it click-to-sort with an
  // arrow indicator on the active column. Pass `align: 'right'` for numeric
  // columns so the label hugs the right edge like the cells underneath.
  const headerCell = (label, opts = {}) => {
    const sortableKey = typeof opts === 'string' ? null : opts.sortableKey;
    const align = typeof opts === 'string' ? 'left' : (opts.align || 'left');
    const extraClass = typeof opts === 'string' ? opts : (opts.extraClass || '');
    const isActive = sortableKey && sortKey === sortableKey;
    const arrow = '';   // arrows retired app-wide — active header is highlighted
    const hlStyle = isActive ? { color: 'var(--accent)', fontWeight: '800' } : {};
    const baseClass = (align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left') + ' px-2 py-2 font-semibold whitespace-nowrap ' + extraClass;
    const title = typeof opts === 'string' ? '' : (opts.title || '');
    // Every header gets a short pop-up explainer (hover / tap) — per Isaac.
    const help = typeof opts === 'string' ? '' : (opts.help || title || '');
    const th = (!sortableKey || !onSort)
      ? el('th', { class: baseClass }, label + arrow)
      : el('th', {
          class: baseClass + ' cursor-pointer select-none hover:text-default transition',
          style: hlStyle,
          onclick: () => onSort(sortableKey),
        }, label + arrow);
    if (help && typeof attachExplainer === 'function') attachExplainer(th, { title: String(label).replace(' ✓', ''), desc: help + (sortableKey && onSort ? ' · Click to sort.' : '') });
    else if (title) th.title = title;
    return th;
  };
  const H = {
    customer: 'The customer, as entered on the sale. Click the name to open the sale details.',
    number:   'FieldRoutes customer number. This is what links the sale to the CRM for the automatic checks.',
    rep:      'The office rep who logged the sale and gets the commission.',
    office:   'The office the customer belongs to.',
    service:  'The plan sold (e.g. Pest 4 = quarterly pest control).',
    contract: 'Agreement length — 12, 18 or 24 months — or Renewal for an existing customer re-signing.',
    source:   'Where the lead came from. Pay rate and renewal treatment depend on this.',
    initial:  'Price of the initial service.',
    monthly:  'Recurring monthly price after the initial.',
    revenue:  'Contract revenue the sale is credited for (initial + recurring for the term). Commission, goals and the leaderboard all run on this number.',
    sold:     'The date the sale was logged / signed.',
    pif:      'Paid in Full — the "Paid In Full" button on the customer card in FieldRoutes. Synced automatically. Pays as its contract term (no PIF extra since Dec 30 2026).',
    commercial: 'Commercial account — the Commercial Account toggle on the customer card in FieldRoutes. Synced automatically; pays the commercial rate.',
    comm:     'Commission paid — stamped by payroll when this sale goes out on a pay run.',
    upfront:  'Passed Audit — the office flagged this account Passed Audit in FieldRoutes (signed agreement, autopay on file, charged upfront). Makes the sale commissionable on the sale date and feeds the Passed Audit % pay tier.',
    status:   'Audit status. New sales sit in Pending until audited, then Approved, Cancelled, NSF, Rejected, and so on.',
    audit:    'The office audit flag on the customer card in FieldRoutes: Passed Audit, Failed Audit, or not audited yet. Synced automatically — set it in the CRM, not here.',
    crm:      'Automatic checks against FieldRoutes: revenue matches, initial appointment scheduled, billing on file, agreement signed. Green = confirmed in the CRM.',
  };

  return el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'scroll-x' },
      el('table', { class: 'w-full text-xs' },
        el('thead', { class: 'text-[9px] uppercase tracking-wider text-muted- bg-card2-' },
          el('tr', {},
            headerCell('Customer Name', { sortableKey: 'customer_name', extraClass: 'pl-4', help: H.customer }),
            headerCell('Customer #',    { sortableKey: 'customer_number', help: H.number }),
            headerCell('Office Rep',    { sortableKey: 'rep', help: H.rep }),
            // Backend-lock review doesn't need office / service / source /
            // initial / monthly — the reviewer keys off revenue + contract +
            // the report data. Hiding those keeps the table scannable.
            !showBackend && headerCell('Office',      { sortableKey: 'office', help: H.office }),
            !showBackend && headerCell('Service Type',{ sortableKey: 'service_type', help: H.service }),
            headerCell('Contract Type', { sortableKey: 'contract', help: H.contract }),
            !showBackend && headerCell('Source',      { sortableKey: 'source', help: H.source }),
            !showBackend && headerCell('Initial',     { sortableKey: 'initial_amount', align: 'right', help: H.initial }),
            !showBackend && headerCell('Monthly',     { sortableKey: 'monthly_amount', align: 'right', help: H.monthly }),
            headerCell('Revenue',     { sortableKey: 'revenue_amount', align: 'right', help: H.revenue }),
            headerCell('Sold Date',   { sortableKey: 'sold_date', help: H.sold }),
            headerCell('Initial Date', { sortableKey: 'service_date', title: 'The initial appointment in FieldRoutes: the scheduled date until it happens, then the completed date with a \u2713. Commissionable status doesn\u2019t wait on this \u2014 a sale charged upfront is commissionable on the sale date.' }),
            // Three flags, sheet-style (per Isaac): PIF · COMM. (commission
            // paid out) · Upfront (payment collected at signing). Admins
            // toggle PIF / Upfront right here; COMM. is read-only — it is
            // stamped by payroll.
            headerCell('PIF',     { extraClass: 'text-center', align: 'center', help: H.pif }),
            headerCell('Passed Audit', { extraClass: 'text-center', align: 'center', help: H.upfront }),
            headerCell('Comm.', { extraClass: 'text-center', align: 'center', help: H.commercial }),
            headerCell('Status',      { sortableKey: 'audit_status', help: H.status }),
            headerCell('Audit',       { sortableKey: 'crm_audit', extraClass: 'text-center', align: 'center', help: H.audit }),
            // CRM revenue check + lifecycle chips — auto-verified against the
            // FieldRoutes warehouse (matched by customer #). Last so the
            // sheet-shaped columns read first.
            headerCell('CRM ✓', { help: H.crm }),
            // Pending Backend Lock pill: surface the second-pass review pair.
            showBackend && headerCell('Audit 2'),
            showBackend && headerCell('Lock'),
            // Live account state cross-referenced from the active Reporting
            // snapshot (matched by customer #). Drives backend decisions:
            // is the account still active, behind on payment, and serviced?
            showRptStatus && headerCell('Acct Status'),
            showRptStatus && headerCell('Live Sub'),
            showRptStatus && headerCell('Balance',       { align: 'right' }),
            showRptStatus && headerCell('Days Past Due', { align: 'right' }),
            showRptStatus && headerCell('Svcs Done',     { align: 'right' }),
            // Enriched columns from an uploaded backend report (xlookup'd by
            // customer #). Only show once a report exists so the table stays
            // narrow on the typical day-to-day pass.
            showReportCols && headerCell('Subscriptions',  { align: 'right' }),
            showReportCols && headerCell('Appts Done',     { align: 'right' }),
            showReportCols && headerCell('Aging',          { align: 'right' }),
            showReportCols && headerCell('Sub Type'),
            headerCell('Notes'),
          ),
        ),
        el('tbody', {},
          rows.map(s => {
            const rep = s.rep_id ? (state.allProfiles.find(p => p.id === s.rep_id) || (state.profile && state.profile.id === s.rep_id ? state.profile : null)) : null;
            const first = rep ? (rep.full_name || '').split(' ')[0] : (s.crm_seller_name ? String((typeof flipLastFirst === 'function' ? flipLastFirst(s.crm_seller_name) : s.crm_seller_name)).split(' ')[0] + ' (no account)' : 'Unlinked');
            const ctName = contractTypeLabelForSale(s);
            const noteTxt = s.notes || '';
            const rpt = showRptStatus ? reportingBackendMatch(s.customer_number, rptIndex) : null;
            // Per-row style override (e.g. "decided rows fade out" on Backend
            // Lock so the eye lands on rows still needing a decision).
            const extraRowStyle = rowStyle ? rowStyle(s) : null;
            return el('tr', {
              class: 'border-t border- hover:brightness-95 transition cursor-pointer',
              style: extraRowStyle || {},
              // Click anywhere on the row that ISN'T an interactive control to
              // open the sale in the same modal as "+ New Sale", pre-filled.
              onclick: (e) => {
                if (e.target.closest('select, button, input, textarea, a')) return;
                openNewSaleModal(null, s);
              },
            },
              el('td', { class: 'pl-4 pr-2 py-2 font-medium whitespace-nowrap max-w-[160px] truncate', title: s.customer_name }, s.customer_name),
              cell(el('span', { class: 'text-muted- tabular-nums' }, s.customer_number || '—'), 'whitespace-nowrap'),
              cell(
                el('div', { class: 'flex items-center gap-1.5' },
                  avatarNode(rep?.avatar_url, rep?.initials, 'w-5 h-5 text-[8px]'),
                  el('span', { class: 'text-[11px] font-medium whitespace-nowrap' }, first),
                ),
              ),
              !showBackend && cell(el('span', { class: 'text-muted- whitespace-nowrap' }, state.offices.find(o => o.id === s.office_id)?.name || '—')),
              // Base plan + the add-ons credited to the same rep ride on ONE row (per Isaac, Sep 29).
              !showBackend && cell((() => { const nm = nameFromId(state.serviceTypes, s.service_type_id) + (s.addon_names ? ' + ' + s.addon_names : ''); return el('span', { class: 'text-muted- max-w-[180px] truncate inline-block align-bottom', title: nm }, nm); })()),
              cell(el('span', { class: 'text-muted- whitespace-nowrap' }, ctName)),
              !showBackend && cell(el('span', { class: 'text-muted- whitespace-nowrap max-w-[110px] truncate inline-block align-bottom', title: nameFromId(state.sources, s.source_id) }, nameFromId(state.sources, s.source_id))),
              !showBackend && el('td', { class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap' }, fmt.usd(s.initial_amount)),
              !showBackend && el('td', { class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap text-muted-' }, fmt.usd(s.monthly_amount)),
              el('td', { class: 'px-2 py-2 text-right tabular-nums font-semibold whitespace-nowrap',
                title: s.commission_split ? 'Commissionable ' + fmt.usd(s.revenue_amount) + ' of ' + fmt.usd(s.total_revenue) + ' on the account (add-ons credited to other users, tax and other fees are out)' : '' },
                ...saleAmountNode(s, 'text-[9px] font-normal text-muted-')),
              cell(el('span', { class: 'text-muted- tabular-nums whitespace-nowrap' }, fmt.dateShortYear(s.sold_date))),
              cell((() => {
                // Service Date (per Isaac): the initial service completion
                // stamped from FieldRoutes; the commissionable reasoning
                // rides in the tooltip.
                const c = commissionableDate(s);
                const svc = s.crm_serviced_at ? String(s.crm_serviced_at).slice(0, 10) : null;
                const sched = s.crm_initial_appt_at ? String(s.crm_initial_appt_at).slice(0, 10) : null;
                if (svc) return el('span', { class: 'tabular-nums whitespace-nowrap font-medium', title: 'Initial service completed ' + svc + ' \u00b7 ' + c.why, style: { color: 'var(--ok)' } }, '\u2713 ' + fmt.dateShortYear(svc));
                if (sched) { const past = sched < new Date().toISOString().slice(0, 10); return el('span', { class: 'tabular-nums whitespace-nowrap font-medium', title: (past ? 'Initial appointment was scheduled for ' + sched + ' but is not marked completed in FieldRoutes' : 'Initial appointment scheduled for ' + sched) + ' \u00b7 ' + c.why, style: past ? { color: '#A9441F' } : {} }, (past ? '\u26a0 ' : '') + fmt.dateShortYear(sched)); }
                return el('span', { class: 'tabular-nums whitespace-nowrap text-muted-', title: 'No initial appointment on the subscription yet \u00b7 ' + c.why, style: { color: 'var(--text-subtle)' } }, 'not scheduled');
              })()),
              el('td', { class: 'px-2 py-2 text-center' }, saleFlagBox(s, 'paid_in_full', isAdmin, 'Paid in Full — the "Paid In Full" button on the FieldRoutes customer card')),
              el('td', { class: 'px-2 py-2 text-center' }, saleFlagBox(s, 'upfront_collected', isAdmin, 'Passed Audit — flagged in FieldRoutes (feeds the Passed Audit % pay tier)')),
              el('td', { class: 'px-2 py-2 text-center' }, saleFlagBox(s, 'is_commercial', false, 'Commercial Account toggle on the FieldRoutes customer card — pays the commercial rate')),
              // Status + the payroll stamp under it (per Isaac: the paid flag
              // lives here, not in its own column).
              el('td', { class: 'px-2 py-2 whitespace-nowrap' }, statusSelect(s.id),
                s.payroll_processed_at ? el('div', { class: 'text-[10px] font-semibold mt-0.5', style: { color: 'var(--ok)' }, title: 'Commission paid out on this pay run' }, '\u2713 Paid ' + fmt.dateShortYear(String(s.payroll_processed_at).slice(0, 10)))
                : s.staged_for_payroll ? el('div', { class: 'text-[10px] font-semibold mt-0.5', style: { color: 'var(--text-muted)' } }, 'Staged for payroll') : null),
              // Audit = the office's Passed / Failed Audit flag on the
              // FieldRoutes customer card (synced hourly) — not an assigned
              // auditor (per Isaac).
              el('td', { class: 'px-2 py-2 whitespace-nowrap text-center' }, saleAuditChip(s)),
              el('td', { class: 'px-2 py-2 whitespace-nowrap' }, (() => {
                const v = saleCrmVerdict(s, rptIndex);
                const chip = (txt, bg, colr, tip) => el('span', {
                  class: 'inline-block px-2 py-0.5 rounded-full text-[10px] font-bold',
                  style: { background: bg, color: colr }, title: tip,
                }, txt);
                // Lifecycle chips (stamped hourly by the sync once
                // sales_crm_lifecycle.sql has been run): serviced yet? paid /
                // current? Rendered alongside the value-exactness chip so an
                // signed-agreement chip rides along too (FieldRoutesContract).
                const lcChips = [];
                // Seller risk (per Isaac): this rep's 90-day cancel rate is ≥ 2× their
                // office's — flag the sale for a second-touch call before it churns.
                (() => { try { if (!isAdmin || typeof intelSellerRisk !== 'function') return; const m = intelSellerRisk(); const rk = m && m.get(String(rep?.full_name || '').toLowerCase()); if (rk) lcChips.push(chip('⚠ 2× cancels', 'rgba(220,38,38,.12)', '#DC2626', 'Sold by a rep whose 90-day cancel rate (' + Math.round(rk.cxl * 100) + '%) is ≥ 2× their office (' + Math.round(rk.base * 100) + '%) over the last 12 months · ' + rk.n + ' accounts judged · worth a second-touch call')); } catch (e) {} })();
                // Inside Sales backend lock (per Isaac, Oct 14): N paid invoices, initial included — counted daily by the sync.
                if (s.crm_paid_invoices != null && (s.queue_type || 'office') === 'office') { const _N = backendLockInvoicesFor(s); const _n = Number(s.crm_paid_invoices) || 0;
                  lcChips.push(_n >= _N ? chip('🧾 ' + _n + ' of ' + _N + ' paid', 'rgba(95,108,91,.16)', '#5F6C5B', 'Paid invoices on the plan since the sale (initial included) — backend lock reached' + (s.crm_paid_invoices_at ? ' · counted ' + String(s.crm_paid_invoices_at).slice(0, 10) : ''))
                    : chip('🧾 ' + _n + ' of ' + _N + ' paid', 'var(--card-2)', 'var(--text-muted)', 'Paid invoices on the plan since the sale (initial included) — the backend locks at ' + _N + (s.crm_paid_invoices_at ? ' · counted ' + String(s.crm_paid_invoices_at).slice(0, 10) : ''))); }
                if (s.audit_flag) lcChips.push(chip('\u2691 ' + s.audit_flag, 'rgba(109,40,217,.12)', '#6D28D9', s.audit_flag));
                if (s.sale_kind === 'upsell') lcChips.push(chip('＋ Upsell', 'rgba(156,63,30,.14)', '#9C3F1E', 'Add-on' + (s.crm_ticket_id ? ' · FieldRoutes ticket #' + s.crm_ticket_id : '') + (s.parent_subscription_id ? ' on subscription ' + s.parent_subscription_id : '')));
                // Add-on streak (docs/TECH_UPSELLS.md): backend pays after 5 paid
                // invoices ON/after the add-on date with the add-on still on each.
                (() => { const a = addOnOfSale(s); if (!a) return;
                  const n = Number(a.invoices_paid) || 0, st = a.streak_status || 'accruing';
                  const tip = (a.service_name || 'Add-on') + ' · added ' + (a.added_at || '?') + ' · ' + n + ' of 5 invoices paid' + (st === 'locked' ? ' · locked ' + (a.locked_at || '') : st === 'broken' || st === 'clawback' ? ' · streak broke ' + (a.broke_at || '') + (a.break_reason ? ' (' + a.break_reason.replace(/_/g, ' ') + ')' : '') : '') + (a.last_reconciled_at ? ' · checked ' + String(a.last_reconciled_at).slice(0, 10) : ' · not reconciled yet');
                  if (st === 'locked') lcChips.push(chip('🔒 5 of 5 paid', 'rgba(95,108,91,.16)', '#5F6C5B', tip));
                  else if (st === 'broken' || st === 'clawback') lcChips.push(chip('✗ Streak broke · ' + n + ' of 5', 'rgba(220,38,38,.12)', '#DC2626', tip));
                  else lcChips.push(chip(n + ' of 5 paid', 'rgba(156,63,30,.14)', '#9C3F1E', tip)); })();
                // Eligibility (per Isaac): appointment + billing stamped by the
                // sync (20260916_sales_eligibility.sql). Every subscription is
                // logged; these show which can earn a payout.
                if (s.crm_initial_status != null) {
                  const st = String(s.crm_initial_status || '').toLowerCase();
                  const ok = st === 'pending' || st === 'completed';
                  lcChips.push(ok ? chip('✓ Appt', 'rgba(95,108,91,.16)', '#5F6C5B', 'Initial appointment ' + st)
                                  : chip('✗ No appt', 'rgba(220,38,38,.12)', '#DC2626', 'No initial appointment on the books (' + (s.crm_initial_status || 'none') + ')'));
                }
                if (s.crm_autopay != null) {
                  const pf = salePayFlag(s);
                  lcChips.push(s.crm_autopay ? chip('\u2713 Autopay', 'rgba(95,108,91,.16)', '#5F6C5B', 'Autopay on file in FieldRoutes')
                    : pf ? chip(pf.label, pf.bg, pf.fg, pf.tip)
                    : chip('\u2717 No autopay', 'rgba(220,38,38,.12)', '#DC2626', 'No autopay on file'));
                }
                if (s.crm_serviced_at) lcChips.push(chip('✓ Svc', 'rgba(95,108,91,.16)', '#5F6C5B',
                  'Initial service completed ' + s.crm_serviced_at + (s.crm_completed_services ? ' · ' + s.crm_completed_services + ' service(s) run' : '')));
                else if (s.crm_checked_at && s.crm_serviced_at === null && s.crm_completed_services === 0) lcChips.push(chip('⏳ Svc', 'var(--card-2)', 'var(--text-muted)', 'No initial service completed yet'));
                // Signed agreement (per Isaac) — stamped by the sync from the
                // FieldRoutes e-sign documents (sales_crm_agreement.sql).
                if (s.crm_contract_state === 'signed') lcChips.push(chip('✓ Signed', 'rgba(95,108,91,.16)', '#5F6C5B',
                  'Agreement e-signed' + (s.crm_contract_signed_at ? ' ' + s.crm_contract_signed_at : '')));
                else if (s.crm_contract_state === 'sent') lcChips.push(chip('✉ Sent', 'rgba(223,100,58,.14)', '#A9441F',
                  'Agreement sent for e-signature but not signed yet'));
                else if (s.crm_contract_state === 'none' && s.crm_checked_at) lcChips.push(chip('✗ No agreement', 'rgba(220,38,38,.12)', '#DC2626',
                  'No e-sign document on this subscription or customer in FieldRoutes'));
                // Office audit (FieldRoutes customer flag, per Isaac Sep 17 2026):
                // Passed feeds the Charge Upfront % tier; Failed holds
                // auto-approval for manual review until the office re-flags.
                if (saleAuditFlag(s) === 'passed') lcChips.push(chip('✓ Audit', 'rgba(95,108,91,.16)', '#5F6C5B', 'Passed Audit flag in FieldRoutes — counts toward the Passed Audit % pay tier'));
                else if (saleAuditFlag(s) === 'failed') lcChips.push(chip('✗ Audit', 'rgba(220,38,38,.12)', '#DC2626', 'Failed Audit flag in FieldRoutes — auto-approval is on hold. Review it here, or fix it in the CRM and the next sync resumes the flow.'));
                if (s.crm_days_past_due != null) {
                  lcChips.push(Number(s.crm_days_past_due) > 0
                    ? chip('⚠ ' + s.crm_days_past_due + 'd', 'rgba(220,38,38,.12)', '#DC2626', 'Customer is ' + s.crm_days_past_due + ' day(s) past due' + (s.crm_balance != null ? ' · balance ' + fmt.usd(s.crm_balance) : ''))
                    : chip('✓ Paid', 'rgba(95,108,91,.16)', '#5F6C5B', 'Account is current' + (s.crm_balance != null ? ' · balance ' + fmt.usd(s.crm_balance) : '')));
                }
                // $2k+ annualized value → auditor must confirm whether the
                // property is commercial (commercial pays the half rate —
                // mark it via Edit → Commercial). Clears once marked.
                (() => {
                  const _m = Number(s.contract_months) || 12;
                  const _annual = _m > 12 ? (Number(s.revenue_amount) || 0) * 12 / _m : (Number(s.revenue_amount) || 0);
                  if (_annual > 2000 && !s.is_commercial) lcChips.push(chip('⚑ Comm?', 'rgba(156,63,30,.14)', '#9C3F1E',
                    'Annualized value ' + fmt.usd(_annual) + ' is over $2,000 — confirm whether this is a commercial property. Commercial pays the commercial (half) rate; mark it via Edit → Commercial.'));
                })();
                // Sentricon is ALWAYS a 12-month program — any other length
                // on the account is a data error (usually a blank agreement
                // length in FieldRoutes). Flag until the contract reads 12.
                (() => {
                  const _svc = String(s.crm_subscription || nameFromId(state.serviceTypes, s.service_type_id) || '');
                  if (/sentricon/i.test(_svc) && Number(s.contract_months) !== 12) {
                    lcChips.push(chip('⚑ Sentricon ≠ 12mo', 'rgba(223,100,58,.14)', '#A9441F',
                      'Sentricon accounts are always 12-month programs, but this one reads ' + (Number(s.contract_months) || 0) + ' month(s). Fix the agreement length in FieldRoutes (and Edit → contract here).'));
                  }
                })();
                // ↩ CRM copy cancelled AFTER this sale cleared audit — the
                // commission may need a clawback; don't let it hide.
                if (v.crmCancelled && !['cancelled', 'nsf', 'not_payable', 'rejected'].includes(s.audit_status)) {
                  lcChips.push(chip('↩ CRM cancelled', 'rgba(220,38,38,.14)', '#DC2626',
                    'The CRM subscription behind this sale was cancelled ' + String(v.crmCancelled).slice(0, 10)
                    + (v.crmCancelReason ? ' (' + v.crmCancelReason + ')' : '') + ' — review the commission on this row.'));
                }
                // ⏱ Queue aging — how long this row has waited for an audit.
                if (s.audit_status === 'pending') {
                  const _ageD = Math.floor((Date.now() - (Date.parse(s.created_at || s.sold_date) || Date.now())) / 86400000);
                  if (_ageD >= 3) lcChips.push(chip('⏱ ' + _ageD + 'd', _ageD >= 10 ? 'rgba(220,38,38,.12)' : 'rgba(223,100,58,.14)', _ageD >= 10 ? '#DC2626' : '#A9441F',
                    'Waiting on audit for ' + _ageD + ' days'));
                }
                const withLc = (node) => lcChips.length ? el('span', { class: 'inline-flex items-center gap-1 flex-wrap' }, node, ...lcChips) : node;
                if (v.status === 'verified') {
                  return withLc(chip('✓ ' + fmt.usd(v.cv), 'rgba(95,108,91,.16)', '#5F6C5B',
                    'EXACT CRM match — the warehouse shows this precise contract value on customer #' + (s.customer_number || '?')
                    + (v.sub ? ' (' + v.sub + ')' : '') + (v.live ? ' · live check' : '')));
                }
                if (v.status === 'near_match') {
                  const d = Math.abs((Number(s.revenue_amount) || 0) - (Number(v.cv) || 0));
                  return withLc(chip('≈ ' + fmt.usd(v.cv), 'rgba(240,172,30,.16)', '#A9441F',
                    'Off by ' + fmt.usd(d) + ' — logged ' + fmt.usd(s.revenue_amount) + ' vs ' + fmt.usd(v.cv) + ' in the CRM. Values must be exact so commissions never over/under-pay.'));
                }
                if (v.status === 'revenue_mismatch') {
                  return withLc(chip('⚠ CRM ' + fmt.usd(v.cv), 'rgba(220,38,38,.12)', '#DC2626',
                    'Revenue differs: logged ' + fmt.usd(s.revenue_amount) + ' vs ' + fmt.usd(v.cv) + ' in the CRM'
                    + (v.sub ? ' (' + v.sub + ')' : '')
                    + ' — upsells can legitimately differ; worth a manual look.' + (v.live ? ' · live check' : '')));
                }
                if (v.status === 'unchecked') {
                  return el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' },
                    title: 'The CRM auto-check runs with the hourly sync — this sale hasn\'t been checked yet.' }, '… checking');
                }
                return el('span', { style: { color: 'var(--text-subtle)' }, class: 'text-[10px]',
                  title: 'Customer #' + (s.customer_number || '?') + ' isn\'t in the mirror yet — new accounts land after the nightly RevHawk refresh (or the 15-minute live pull, for the Sales queues).' },
                  'not in CRM yet');
              })()),

              // Pending Backend Lock pill: Audit 2 + Lock dropdowns inline so
              // the reviewer can decide right here without leaving the row.
              showBackend && el('td', { class: 'px-2 py-2 whitespace-nowrap' }, auditor2Select(s.id)),
              showBackend && el('td', { class: 'px-2 py-2 whitespace-nowrap' }, lockStatusSelect(s.id)),
              // Live account state from the active Reporting snapshot (matched
              // by customer #). "No match" = this customer isn't in the snapshot.
              showRptStatus && el('td', { class: 'px-2 py-2 whitespace-nowrap' },
                rpt
                  ? el('span', {
                      class: 'inline-block px-2 py-0.5 rounded-full text-[10px] font-bold',
                      style: rpt.isActive
                        ? { background: 'rgba(223,100,58,.15)', color: '#DF643A' }
                        : { background: 'rgba(220,38,38,.12)', color: '#DC2626' },
                      title: (rpt.subscription ? 'Live sub: ' + rpt.subscription : '')
                        + (rpt.cancelDate ? ' \u00b7 canceled ' + fmt.dateShortYear(rpt.cancelDate) + (rpt.cancelReason ? ' (' + rpt.cancelReason + ')' : '') : '')
                        + (rpt.matchedCount > 1 ? ' \u00b7 ' + rpt.matchedCount + ' subs on file' : ''),
                    }, rpt.status)
                  : el('span', { style: { color: 'var(--text-subtle)' }, title: 'No matching customer in the active reporting snapshot' }, 'No match')),
              showRptStatus && cell(el('span', {
                class: 'text-muted- whitespace-nowrap max-w-[130px] truncate inline-block align-bottom',
                title: rpt && rpt.subscription ? 'Current subscription in the CRM: ' + rpt.subscription : 'No live subscription found',
              }, (rpt && rpt.subscription) || '\u2014')),
              showRptStatus && el('td', {
                class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap',
                style: (rpt && rpt.balance > 0) ? { color: '#DC2626', fontWeight: '600' } : { color: 'var(--text-muted)' },
                title: 'Outstanding balance on the account in the CRM',
              }, rpt && rpt.balance != null ? fmt.usd(rpt.balance) : '\u2014'),
              showRptStatus && el('td', {
                class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap',
                style: (rpt && rpt.daysPastDue > 0) ? { color: '#DC2626', fontWeight: '600' } : { color: 'var(--text-muted)' },
              }, rpt && rpt.daysPastDue != null ? rpt.daysPastDue.toLocaleString() : '\u2014'),
              showRptStatus && el('td', { class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap text-muted-' },
                rpt && rpt.completedServices != null ? rpt.completedServices.toLocaleString() : '\u2014'),
              // Enriched columns from an uploaded backend report. Show '\u2014'
              // when this row didn't match any report row (so the gap is
              // visible and the reviewer knows it's missing data).
              showReportCols && el('td', { class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap text-muted-' }, s.subscriptions != null ? fmt.int(s.subscriptions) : '\u2014'),
              showReportCols && el('td', { class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap text-muted-' }, s.appointments_completed != null ? fmt.int(s.appointments_completed) : '\u2014'),
              showReportCols && el('td', { class: 'px-2 py-2 text-right tabular-nums whitespace-nowrap text-muted-' }, s.aging != null ? fmt.int(s.aging) : '\u2014'),
              showReportCols && cell(el('span', { class: 'text-muted- whitespace-nowrap max-w-[120px] truncate inline-block align-bottom', title: s.subscription_type || '' }, s.subscription_type || '\u2014')),
              // Notes \u2014 small note icon with a red badge ONLY when the sale
              // actually has a rep note. Hover to read.
              el('td', { class: 'px-2 py-2 whitespace-nowrap' }, (() => {
                const repNote = noteTxt;
                const hasNote = !!repNote;
                const tooltip = hasNote ? 'Note: ' + repNote : 'No notes';
                return el('span', {
                  class: 'relative inline-block',
                  title: tooltip,
                  style: { color: hasNote ? 'var(--text)' : 'var(--text-subtle)', verticalAlign: 'middle' },
                },
                  iconNote(),
                  hasNote && el('span', {
                    class: 'absolute rounded-full',
                    style: {
                      top: '-2px', right: '-2px',
                      width: '8px', height: '8px',
                      background: '#DC2626',
                      border: '1.5px solid var(--card)',
                    },
                  }),
                );
              })()),
            );
          }),
        ),
      ),
    ),
  );
}

// Status dropdown \u2014 sets a sale's audit_status. Admins and auditors get an
// editable select; everyone else sees the read-only chip. No more audit-note
// popover \u2014 picking a status writes immediately and stamps audited_by to the
// current user.
// Commissionable ("Bill") date — the rule per Isaac (Sep 17 2026):
//   · Charged upfront → the sale date, unless the account cancelled before
//     its initial service (pre-service cancel → not commissionable)
//   · Not charged upfront → the LATER of the initial completed service and
//     the first payment received (both stamped from FieldRoutes by the sync)
//   · A hand-entered commission_date on the sale wins over the derived one
//     (override for edge cases).
function commissionableDate(s) {
  if (s.commission_date) return { date: String(s.commission_date).slice(0, 10), short: '', why: 'Commission date entered on the sale (override)' };
  const cancelled = ['cancelled', 'nsf', 'not_payable', 'rejected'].includes(s.audit_status) || /cancel/i.test(String(s.crm_initial_status || ''));
  const serviced = s.crm_serviced_at ? String(s.crm_serviced_at).slice(0, 10) : null;
  const paid = s.crm_first_paid_at ? String(s.crm_first_paid_at).slice(0, 10) : null;
  if (s.upfront_collected) {
    if (cancelled && !serviced) return { date: null, short: 'pre-svc cancel', why: 'Passed audit but cancelled before the initial service — not commissionable' };
    return { date: String(s.sold_date || '').slice(0, 10) || null, short: '—', why: 'Passed audit — commissionable on the sale date' };
  }
  if (serviced && paid) { const d = serviced > paid ? serviced : paid; return { date: d, short: '', why: 'Initial service completed ' + serviced + ' · first payment ' + paid + ' — commissionable on the later of the two' }; }
  if (serviced && !paid) return { date: null, short: 'awaiting payment', why: 'Initial service completed ' + serviced + ' but no payment received yet' };
  if (!serviced && paid) return { date: null, short: 'awaiting service', why: 'Payment received ' + paid + ' but the initial service hasn’t been completed yet' };
  if (cancelled) return { date: null, short: 'cancelled', why: 'Cancelled before service and payment — not commissionable' };
  return { date: null, short: 'not yet', why: 'Not passed audit yet — becomes commissionable once the initial service is completed AND a payment is received' };
}
// Sheet-style flag box (per Isaac): PIF / Comm. / Upfront. Admin-editable
// boolean columns save straight to the sale; read-only ones just display.
// PIF · Comm. · Upfront are read-only marks (per Isaac — no checkboxes):
// a sage ✓ when the flag is set, a faint dash when it isn't. They are
// stamped by the CRM sync / payroll, never ticked by hand here.
function saleFlagBox(sale, field, editable, tip) {
  const on = field === '_comm_paid' ? !!sale.payroll_processed_at : !!sale[field];
  return el('span', {
    title: tip || '',
    class: 'inline-flex items-center justify-center rounded-full font-bold',
    style: on
      ? { width: '18px', height: '18px', fontSize: '11px', background: 'rgba(95,108,91,.16)', color: '#5F6C5B' }
      : { width: '18px', height: '18px', fontSize: '11px', color: 'var(--text-subtle)', opacity: '.6' },
  }, on ? '\u2713' : '\u2014');
}
// Audit column: the office's audit flag on the FieldRoutes customer card.
// Renewals are exempt from the audit flag (per Isaac, Oct 28): the account still carries the Passed / Failed flag
// from the ORIGINAL sale, so it says nothing about the renewal. A renewal is commissionable on the customer's next
// treatment or next paid bill — the audit flag is never shown, required or held against it.
function saleAuditFlag(sale) {
  if (!sale || (typeof isRenewalSource === 'function' && sale.sale_kind !== 'upsell' && isRenewalSource(sale))) return null;
  return sale.crm_audit || null;
}
function saleAuditChip(sale) {
  if (sale && sale.sale_kind !== 'upsell' && typeof isRenewalSource === 'function' && isRenewalSource(sale))
    return el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' }, title: 'Renewal — the audit flag on the account is from the original sale and doesn\u2019t apply. Commissionable on the next treatment or next paid bill.' }, 'n/a');
  const v = sale.crm_audit;
  const mk = (txt, bg, colr, tip) => el('span', { title: tip, class: 'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap', style: { background: bg, color: colr } }, txt);
  if (v === 'passed') return mk('\u2713 Passed', 'rgba(95,108,91,.16)', '#5F6C5B', 'Passed Audit flag on the customer card in FieldRoutes');
  if (v === 'failed') return mk('\u2717 Failed', 'rgba(220,38,38,.12)', '#DC2626', 'Failed Audit flag on the customer card in FieldRoutes — fix it in the CRM and the next sync clears it');
  return el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' }, title: 'No audit flag on the customer card yet' }, 'not yet');
}
// Sale statuses, in the order of RIDD's status list (per Isaac, Oct 15). 'serviced' stays
// labelled Commissionable. Re-Audit holds a sale on Upfront Sales (not payable, never auto-approved).
const SALE_STATUS_OPTIONS = [
  ['pending', 'Pending'], ['serviced', 'Commissionable'], ['below_minimums', 'Below Minimums'],
  ['cancelled', 'Cancelled'], ['re_audit', 'Re-Audit'], ['reschedule', 'Reschedule'],
  ['nsf', 'NSF'], ['not_payable', 'Not Payable'], ['flagged_for_audit', 'Flagged for Audit'],
];
const SALE_STATUS_LABEL = Object.fromEntries(SALE_STATUS_OPTIONS);
// Status colors from RIDD's status list (per Isaac, Oct 15) — rows get a faint tint, the key shows the full color.
const SALE_STATUS_COLOR = {
  pending: '#8F9A8C', serviced: '#3E5A3A', below_minimums: '#B8862B', cancelled: '#E5532E',
  re_audit: '#B84A47', reschedule: '#C17A3B', nsf: '#1F1F1F', not_payable: '#6E6C5C', flagged_for_audit: '#6D28D9',
};
// Payment flag on a sale with an initial on the books (per Isaac, Nov 23 2026 — replaces the red
// "scheduled, unsigned" row from Nov 7): every scheduled account shows; only flag the ones missing autopay.
//   • no autopay AND no payment on file  → red  "No payment on file"
//   • payment on file but NOT on autopay → amber "On file · no autopay"
// "Payment on file" reads sales.crm_card_on_file when the sync stamps it; until then a successful payment
// since the sale is the only evidence we have, so an account with neither reads "No autopay · not paid".
function salePayFlag(s) {
  if (!s || s.sale_kind === 'upsell' || s.crm_autopay !== false) return null;
  if (!/^(pending|completed)$/i.test(String(s.crm_initial_status || '').trim()) && !s.crm_serviced_at) return null;
  const onFile = s.crm_card_on_file === true || s.crm_paid_since_sale === true;
  if (onFile) return { tone: 'warn', short: '\u26a0 Autopay', label: 'On file \u00b7 no autopay', bg: 'rgba(184,134,43,.16)', fg: '#8A5F12',
    tip: (s.crm_card_on_file === true ? 'Payment method on file' : 'A payment has gone through since the sale') + ' but the account is NOT on autopay \u2014 turn autopay on in FieldRoutes' };
  const known = s.crm_card_on_file === false;
  return { tone: 'bad', short: '\u2717 Payment', label: known ? 'No payment on file' : 'No autopay \u00b7 not paid', bg: 'rgba(220,38,38,.12)', fg: '#DC2626',
    tip: known ? 'Initial on the books with no autopay and no payment method on file' : 'Initial on the books, no autopay, and no payment since the sale \u2014 check for a card on file in FieldRoutes' };
}
// ⚑ what an auditor should look at (sales.audit_flag — the pricing-floors job, or a rep's own status pick).
function saleAuditFlagChip(s) {
  if (!s || !s.audit_flag) return null;
  return el('span', { class: 'inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap', style: { background: 'rgba(109,40,217,.12)', color: '#6D28D9', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis' }, title: s.audit_flag }, '\u2691 ' + s.audit_flag);
}
const saleStatusTint = (st) => {
  const hex = SALE_STATUS_COLOR[st || 'pending'] || SALE_STATUS_COLOR.pending;
  const n = parseInt(hex.slice(1), 16), a = st === 'nsf' ? 0.08 : (!st || st === 'pending') ? 0.08 : st === 'serviced' ? 0.16 : 0.10;   // Pending a touch lighter, Commissionable a touch darker (per Isaac, Oct 15)
  return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
};
// Clickable key (per Isaac, Oct 15): a status filters the list to it (click again to clear).
// Cancelled / Reschedule / Not Payable live on Archived, so picking one jumps there.
const SALE_STATUS_ARCHIVED = new Set(['cancelled', 'reschedule', 'not_payable']);
function saleStatusKey(only) {
  const sf = state.salesFilters || (state.salesFilters = {});
  const pick = (v) => {
    if (sf.status === v) { sf.status = ''; }
    else {
      sf.status = v;
      const arch = SALE_STATUS_ARCHIVED.has(v);
      if (arch && state._salesQueueFilter !== 'cancels') state._salesQueueFilter = 'cancels';
      else if (!arch && state._salesQueueFilter === 'cancels') state._salesQueueFilter = 'upfront';
    }
    mountApp();
  };
  return el('div', { class: 'flex flex-wrap items-center justify-end', style: { columnGap: '4px', rowGap: '4px' } },
    // Cancelled isn't on the key (per Isaac, Oct 15) — a cancelled sale goes straight to the Cancelled tab.
    // On the Cancelled tab the key is Cancelled alone (per Isaac, Oct 15).
    ...SALE_STATUS_OPTIONS.filter(([v]) => only ? only.includes(v) : v !== 'cancelled').map(([v, lbl]) => {
      const on = sf.status === v, dim = !!sf.status && !on;
      return el('button', {
        type: 'button', title: on ? 'Showing ' + lbl + ' only \u2014 click to show all' : 'Show ' + lbl + ' only',
        class: 'inline-flex items-center text-[10px] rounded-md cursor-pointer transition',
        style: { gap: '5px', padding: '2px 6px', border: '1px solid ' + (on ? SALE_STATUS_COLOR[v] : 'transparent'),
          background: on ? saleStatusTint(v) : 'transparent', color: on ? 'var(--text)' : 'var(--text-muted)', fontWeight: on ? '600' : '400', opacity: dim ? '.45' : '1' },
        onclick: () => pick(v),
      }, el('span', { style: { width: '9px', height: '9px', borderRadius: '3px', background: SALE_STATUS_COLOR[v], display: 'inline-block' } }), lbl);
    }));
}

function statusSelect(saleId) {
  const sale = state.allSales.find(x => x.id === saleId) || state.mySales.find(x => x.id === saleId);
  const role = state.profile?.role;
  const canAudit = isAdminRole(role) || role === 'auditor';
  const current = sale?.audit_status || 'pending';
  // A rep may ask for a status on their OWN pending sale (per Isaac, Nov 7): the pick lands as Flagged for Audit
  // with what they asked for on the row, and an auditor confirms it. Anything else: read-only chip.
  const ownPending = !canAudit && sale && sale.rep_id === state.profile?.id && current === 'pending';
  if (!canAudit && !ownPending) return statusChip(current);
  const REP_PICKS = [['pending', 'Pending'], ['not_payable', 'Not Payable'], ['reschedule', 'Reschedule'], ['cancelled', 'Cancelled'], ['nsf', 'NSF']];
  return el('select', {
    class: 'rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer',
    style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
    title: ownPending ? 'Ask for a status \u2014 it goes to an auditor as Flagged for Audit' : undefined,
    onchange: (e) => {
      const val = e.target.value;
      if (!val || val === current) return;
      ownPending ? requestSaleStatus(saleId, val) : auditSale(saleId, val);
    },
  },
    ...(ownPending ? REP_PICKS : SALE_STATUS_OPTIONS).map(([v, lbl]) => el('option', { value: v, selected: current === v }, lbl)),
  );
}

// Audit cell \u2014 shows who audited the sale. Admins can reassign via the
// dropdown of admins + auditors; everyone else sees the name read-only.
function auditorSelect(saleId) {
  const sale = state.allSales.find(x => x.id === saleId) || state.mySales.find(x => x.id === saleId);
  const isAdmin = isAdminRole(state.profile?.role);
  const auditors = (state.allProfiles || []).filter(p => isAdminRole(p.role) || p.role === 'auditor');
  const currentId = sale?.audited_by || '';
  const current = auditors.find(p => p.id === currentId);
  if (!isAdmin) {
    return el('span', { class: 'text-xs whitespace-nowrap', style: { color: current ? 'var(--text)' : 'var(--text-subtle)' } },
      current?.full_name || '\u2014');
  }
  return el('select', {
    class: 'rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer',
    style: { borderColor: 'var(--border-2)' },
    onchange: (e) => { assignAuditor(saleId, e.target.value || null); },
  },
    el('option', { value: '', selected: !currentId }, '\u2014 Unassigned \u2014'),
    ...auditors.map(p => el('option', {
      value: p.id, selected: p.id === currentId,
    }, p.full_name)),
  );
}

function assignAuditor(saleId, auditorId) {
  for (const list of [state.mySales, state.allSales]) {
    const sale = list.find(s => s.id === saleId);
    if (sale) {
      sale.audited_by = auditorId;
      sale.audited_at = auditorId ? new Date().toISOString() : null;
      // Assigning (or clearing) an auditor re-evaluates payroll staging in
      // case the status was already serviced/below_min — that combination
      // is what lets a sale graduate from the Sales tab to the Pay tab.
      _evalStaging(sale);
    }
  }
  if (DEMO) { saveDemoData(); mountApp(); return; }
  const sale = state.allSales.find(s => s.id === saleId) || state.mySales.find(s => s.id === saleId);
  const isPayrollStatus = sale?.audit_status === 'serviced' || sale?.audit_status === 'below_minimums';
  const willStage = !!auditorId && isPayrollStatus;
  supabase.from('sales').update({
    audited_by: auditorId,
    audited_at: auditorId ? new Date().toISOString() : null,
    staged_for_payroll: willStage,
    staged_at: willStage ? new Date().toISOString() : null,
  }).eq('id', saleId)
    .then(({ error }) => { if (error) toast(error.message, 'error'); mountApp(); });
}

// Second-pass auditor (backend lock review). Mirrors auditorSelect: admins
// pick from the same admin/auditor pool; everyone else sees read-only text.
function auditor2Select(saleId) {
  const sale = state.allSales.find(x => x.id === saleId) || state.mySales.find(x => x.id === saleId);
  const isAdmin = isAdminRole(state.profile?.role);
  const auditors = (state.allProfiles || []).filter(p => isAdminRole(p.role) || p.role === 'auditor');
  const currentId = sale?.audit_2_by || '';
  const current = auditors.find(p => p.id === currentId);
  if (!isAdmin) {
    return el('span', { class: 'text-xs whitespace-nowrap', style: { color: current ? 'var(--text)' : 'var(--text-subtle)' } },
      current?.full_name || '—');
  }
  return el('select', {
    class: 'rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer',
    style: { borderColor: 'var(--border-2)' },
    onchange: (e) => { assignAuditor2(saleId, e.target.value || null); },
  },
    el('option', { value: '', selected: !currentId }, '— Unassigned —'),
    ...auditors.map(p => el('option', {
      value: p.id, selected: p.id === currentId,
    }, p.full_name)),
  );
}

function assignAuditor2(saleId, auditorId) {
  let saleSnap = null;
  for (const list of [state.mySales, state.allSales]) {
    const sale = list.find(s => s.id === saleId);
    if (sale) {
      sale.audit_2_by = auditorId;
      sale.audit_2_at = auditorId ? new Date().toISOString() : null;
      saleSnap = sale;
    }
  }
  const auditorName = (state.allProfiles || []).find(p => p.id === auditorId)?.full_name;
  logActivity('audit2_assigned', {
    sale_id: saleId,
    customer_name: saleSnap?.customer_name,
    new_status: auditorId ? 'auditor: ' + (auditorName || 'unknown') : 'unassigned',
    detail: auditorId ? null : 'cleared',
  });
  if (DEMO) { saveDemoData(); mountApp(); return; }
  supabase.from('sales').update({
    audit_2_by: auditorId,
    audit_2_at: auditorId ? new Date().toISOString() : null,
  }).eq('id', saleId)
    .then(({ error }) => { if (error) toast(error.message, 'error'); mountApp(); });
}

// Backend-lock status. Pending = under review, Lock = commission locked in,
// Chargeback = customer cancelled within window so the rep owes it back.
// Editable by admin AND auditor; reps see a read-only chip.
const LOCK_STATUSES = [
  { id: 'pending',    label: 'Pending',    bg: 'rgba(95,108,91,.18)', fg: 'var(--text-muted)' },
  { id: 'lock',       label: 'Lock',       bg: 'rgba(223,100,58,.20)',  fg: '#4F8E1C' },
  { id: 'chargeback', label: 'Chargeback', bg: 'rgba(220,38,38,.15)',   fg: '#DC2626' },
];
function lockStatusChip(status) {
  const s = LOCK_STATUSES.find(x => x.id === status) || LOCK_STATUSES[0];
  return el('span', {
    class: 'inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider',
    style: { background: s.bg, color: s.fg },
  }, s.label);
}
function lockStatusSelect(saleId) {
  const sale = state.allSales.find(x => x.id === saleId) || state.mySales.find(x => x.id === saleId);
  const role = state.profile?.role;
  const canAudit = isAdminRole(role) || role === 'auditor';
  const current = sale?.lock_status || 'pending';
  if (!canAudit) return lockStatusChip(current);
  return el('select', {
    class: 'rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer',
    style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
    onchange: (e) => {
      const val = e.target.value;
      if (!val || val === current) return;
      setLockStatus(saleId, val);
    },
  },
    ...LOCK_STATUSES.map(s => el('option', { value: s.id, selected: current === s.id }, s.label)),
  );
}
function setLockStatus(saleId, status) {
  let saleSnap = null;
  let oldStatus = null;
  for (const list of [state.mySales, state.allSales]) {
    const sale = list.find(s => s.id === saleId);
    if (sale) {
      if (oldStatus == null) oldStatus = sale.lock_status || 'pending';
      sale.lock_status = status;
      // Stamp Audit 2 with whoever made the call so the History row shows
      // the reviewer alongside the status without a separate click.
      if (status !== 'pending' && !sale.audit_2_by) {
        sale.audit_2_by = state.profile.id;
        sale.audit_2_at = new Date().toISOString();
      }
      saleSnap = sale;
    }
  }
  logActivity('lock_status_changed', {
    sale_id: saleId,
    customer_name: saleSnap?.customer_name,
    old_status: oldStatus,
    new_status: status,
    rep_name: state.allProfiles.find(p => p.id === saleSnap?.rep_id)?.full_name,
  });
  if (DEMO) { saveDemoData(); mountApp(); return; }
  supabase.from('sales').update({
    lock_status: status,
    audit_2_by: state.profile.id,
    audit_2_at: new Date().toISOString(),
  }).eq('id', saleId)
    .then(({ error }) => { if (error) toast(error.message, 'error'); mountApp(); });
}

// Resolve contract type label for a sale (uses contract_type_id if available)
function contractTypeLabelForSale(s) {
  if (s.contract_type_id) {
    const ct = state.contractTypes.find(c => c.id === s.contract_type_id);
    if (ct) return ct.name;
  }
  const m = Number(s.contract_months);
  if (m === 0)  return 'One Time';
  if (m === 12) return '12 Months';
  if (m === 18) return '18 Months';
  if (m === 24) return '24 Months';
  return '—';
}

// ──────────────────────────────────────────────────────────────────────────
// (openNewSaleModal is defined below — Sales Log modal matching the mockup)
// ──────────────────────────────────────────────────────────────────────────

function openRepBreakdownModal() {
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

  const isAdmin = isAdminRole(state.profile?.role);
  const goal = getGoalForContext();
  const yearStart = new Date(new Date().getFullYear(), 0, 1);

  // Aggregate YTD revenue per rep
  const source = isAdmin ? state.allSales : state.mySales;
  const approvedYtd = source.filter(s => {
    if (!['approved','serviced'].includes(s.audit_status)) return false;
    return new Date(s.sold_date + 'T00:00') >= yearStart;
  });
  const byRep = {};
  for (const s of approvedYtd) {
    if (!byRep[s.rep_id]) byRep[s.rep_id] = { id: s.rep_id, name: '', revenue: 0, count: 0 };
    byRep[s.rep_id].revenue += Number(s.revenue_amount || 0);
    byRep[s.rep_id].count += 1;
  }
  // Resolve names from leaderboard
  for (const rep of Object.values(byRep)) {
    const lb = state.leaderboard.find(r => r.rep_id === rep.id);
    rep.name = lb?.full_name || (rep.id === state.profile.id ? state.profile.full_name : 'Rep');
  }
  const rows = Object.values(byRep).sort((a, b) => b.revenue - a.revenue);
  const totalYtd = rows.reduce((a, r) => a + r.revenue, 0);

  const modal = el('div', { class: 'card w-full max-w-2xl p-6 my-8' },
    el('div', { class: 'flex items-center justify-between mb-1' },
      el('h2', { class: 'text-xl font-bold' }, 'Rep Breakdown'),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×'),
    ),
    el('p', { class: 'text-xs text-muted- mb-4' }, 'Year-to-date contribution toward the ' + fmt.usd0(goal.amount) + ' goal'),
    rows.length === 0
      ? el('div', { class: 'p-6 text-center text-muted- text-sm' }, 'No approved sales yet this year.')
      : el('div', { class: 'flex flex-col gap-2' },
          rows.map((r, i) => {
            const pct = goal.amount > 0 ? r.revenue / goal.amount : 0;
            return el('div', { class: 'card-2 p-4 rounded-xl border border-' },
              el('div', { class: 'flex items-center justify-between mb-2' },
                el('div', { class: 'flex items-center gap-3' },
                  el('span', { class: 'text-xs font-bold tabular-nums text-muted-' }, '#' + (i + 1)),
                  el('span', { class: 'font-semibold' }, r.name),
                  el('span', { class: 'text-xs text-muted-' }, fmt.int(r.count) + ' sales'),
                ),
                el('div', { class: 'text-right' },
                  el('div', { class: 'text-sm font-bold tabular-nums' }, fmt.usd0(r.revenue)),
                  el('div', { class: 'text-[10px] text-muted-' }, fmt.pct(pct) + ' of goal'),
                ),
              ),
              el('div', { class: 'goal-track', style: { height: '6px' } },
                el('div', { class: 'goal-fill', style: { width: (pct * 100).toFixed(2) + '%' } }),
              ),
            );
          }),
        ),
    el('div', { class: 'flex items-center justify-between mt-4 pt-4 border-t border-' },
      el('span', { class: 'text-sm font-semibold' }, 'Total'),
      el('span', { class: 'text-lg font-bold tabular-nums', style: { color: 'var(--accent)' } }, fmt.usd0(totalYtd)),
    ),
  );

  overlay.append(modal);
  document.body.append(overlay);
}

// ──────────────────────────────────────────────────────────────────────────
// SALES LOG MODAL — matches the mockup exactly
// ──────────────────────────────────────────────────────────────────────────
function openNewSaleModal(defaultRepId, existingSale = null, opts = {}) {
  const isAdmin = isAdminRole(state.profile?.role);
  const profiles = state.allProfiles.length ? state.allProfiles : [state.profile];
  const isEdit = !!existingSale;
  // 👻 Claiming a ghost: same NEW-sale form, pre-filled from the CRM row
  // (opts.prefill, shaped like a sale). opts.onLogged fires after the insert.
  const prefill = (!isEdit && opts && opts.prefill) ? opts.prefill : null;
  // State captured inside the modal (for live footer + checkbox fields that aren't form-bound).
  // When editing, seed from the existing sale so the checkboxes/PPS state are correct on open.
  const modalState = {
    rep_id:         existingSale?.rep_id || prefill?.rep_id || defaultRepId || state.profile.id,
    paid_in_full:   !!existingSale?.paid_in_full,
    is_commercial:  !!existingSale?.is_commercial,
    upfront_collected: !!existingSale?.upfront_collected,
    pay_per_service:!!existingSale?.pay_per_service,
  };

  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

  // Build a card-like modal with a sticky footer bar
  const card = el('div', { class: 'card w-full max-w-3xl my-8 overflow-hidden flex flex-col', style: { maxHeight: 'calc(100vh - 64px)' } });

  // ── HEADER ──
  const repSelect = el('select', {
    class: 'rounded-lg border px-2.5 py-1 text-[11px] font-medium',
    disabled: !isAdmin,
    onchange: e => { modalState.rep_id = e.target.value; updateFooter(); },
  },
    ...profiles.map(p => el('option', { value: p.id, selected: p.id === modalState.rep_id }, p.full_name)),
  );

  const header = el('div', { class: 'flex items-center justify-between px-6 py-4 border-b border-' },
    el('div', { class: 'flex items-center gap-4' },
      el('h2', { class: 'text-lg font-bold' }, isEdit ? 'Edit Sale' : 'Sales Log'),
      repSelect,
    ),
    el('button', {
      class: 'rounded-lg border px-2.5 py-1 text-[11px] text-muted- hover:text-default transition',
      style: { borderColor: 'var(--border-2)' },
      onclick: () => overlay.remove(),
    }, '← Back'),
  );

  // ── FORM ──
  const mk = (label, input, opts = {}) => el('label', { class: 'block text-sm' + (opts.fullWidth ? ' sm:col-span-2' : '') },
    el('span', { class: 'text-[10px] uppercase tracking-widest text-muted- block mb-1.5 font-semibold' }, label),
    input,
  );
  const inp = (name, attrs = {}) => el('input', { name, class: 'w-full rounded-lg border px-2.5 py-1 text-[11px]', ...attrs });
  const sel = (name, options, attrs = {}) => el('select', { name, class: 'w-full rounded-lg border px-2.5 py-1 text-[11px]', ...attrs },
    el('option', { value: '' }, '— select —'),
    ...options.map(o => el('option', { value: o.id, selected: attrs.value == o.id }, o.name)),
  );

  // Contract type dropdown (real RIDD categorical values). Default to 'Select Contract Type...'
  // The VALUE is the contract_type id; contract_months is derived via implied_months on submit.
  const contractTypeSelect = el('select', {
    name: 'contract_type_id',
    class: 'w-full rounded-lg border px-2.5 py-1 text-[11px]',
    required: true,
    onchange: () => { updateFooter(); rebuildServiceOptions(); checkValidity(); },
  },
    el('option', { value: '' }, 'Select Contract Type...'),
    // FULL LIST (Jul 2026 reversal): reps manually log EVERY sale again —
    // the manual log is the commission record of the ORIGINAL contract,
    // because CRM subscriptions get modified later (technician upsells etc.)
    // and paying off the live CRM value would overpay.
    // TECH PRESET: technicians only log UPSELLS, so their add form trims to
    // the upsell contract types (edit mode always keeps the full list).
    ...(() => {
      const techMode = !existingSale && (state._saleFormPreset === 'tech' || isTechProfile(state.profile));
      if (!techMode) return state.contractTypes.map(ct => el('option', { value: ct.id }, ct.name));
      const ups = state.contractTypes.filter(ct => /upsell/i.test(String(ct.name || '')));
      return (ups.length ? ups : state.contractTypes).map(ct => el('option', { value: ct.id }, ct.name));
    })(),
  );

  // The Service dropdown is filtered by contract type:
  //   "One Time Service" → only services whose name starts with "One Time"
  //   anything else      → only services whose name does NOT start with "One Time"
  //   no selection       → all services
  const serviceSelect = el('select', {
    name: 'service_type_id',
    class: 'w-full rounded-lg border px-2.5 py-1 text-[11px]',
    required: true,
    onchange: () => checkValidity(),
  });
  function rebuildServiceOptions() {
    const ctId   = Number(contractTypeSelect.value);
    const ct     = state.contractTypes.find(c => c.id === ctId);
    const isOneTime = ct?.name === 'One Time Service';
    const filtered = state.serviceTypes.filter(s => {
      if (!ct) return true;
      const startsOT = s.name.startsWith('One Time');
      return isOneTime ? startsOT : !startsOT;
    });
    const prevValue = serviceSelect.value;
    serviceSelect.innerHTML = '';
    serviceSelect.append(el('option', { value: '' }, 'Select Service...'));
    filtered.forEach(o => serviceSelect.append(el('option', { value: o.id }, o.name)));
    if (prevValue && filtered.some(s => String(s.id) === prevValue)) {
      serviceSelect.value = prevValue;
    } else {
      serviceSelect.value = '';
    }

    // One Time Service contracts have no recurring — lock and zero out that field.
    if (isOneTime) {
      modalState.pay_per_service = false;
      if (pps.checked) pps.checked = false;
      recurringInput.value = '0';
      recurringInput.disabled = true;
      recurringInput.style.opacity = '.5';
      recurringInput.style.cursor = 'not-allowed';
      recurringInput.required = false;
      pps.disabled = true;
      pps.parentElement && (pps.parentElement.style.opacity = '.5');
      renderRecurringHost();
    } else {
      recurringInput.disabled = false;
      recurringInput.style.opacity = '';
      recurringInput.style.cursor = '';
      pps.disabled = false;
      pps.parentElement && (pps.parentElement.style.opacity = '');
      recurringInput.required = !modalState.pay_per_service;
      renderRecurringHost();
    }
  }
  // Initial population happens at the bottom of the setup, after recurringInput/pps are declared.

  const initialInput = inp('initial_amount', {
    type: 'number', step: '0.01', min: 0, required: true, placeholder: '0',
    oninput: () => { updateFooter(); checkValidity(); },
  });

  // Recurring / Pay-Per-Service fields — swapped depending on PPS checkbox.
  // In PPS mode, the two fields replace the single recurring input with no
  // extra labels above — their labels become placeholders so the row keeps
  // the same height as the Initial ($) field next to it.
  const recurringInput = inp('monthly_amount', {
    type: 'number', step: '0.01', min: 0, required: true, placeholder: '0',
    oninput: () => { updateFooter(); checkValidity(); },
  });
  const numServicesInput = inp('num_services', {
    type: 'number', step: '1', min: 0, placeholder: '# of Services',
    oninput: () => { updateFooter(); checkValidity(); },
  });
  const amtPerServiceInput = inp('amount_per_service', {
    type: 'number', step: '0.01', min: 0, placeholder: 'Amount / Service',
    oninput: () => { updateFooter(); checkValidity(); },
  });

  const recurringHost = el('div', {});
  function renderRecurringHost() {
    recurringHost.innerHTML = '';
    if (modalState.pay_per_service) {
      numServicesInput.required = true;
      amtPerServiceInput.required = true;
      recurringInput.required = false;
      recurringHost.append(
        el('div', { class: 'grid grid-cols-2 gap-2' },
          numServicesInput,
          amtPerServiceInput,
        ),
      );
    } else {
      numServicesInput.required = false;
      amtPerServiceInput.required = false;
      recurringInput.required = true;
      recurringHost.append(recurringInput);
    }
  }

  const pps = el('input', {
    type: 'checkbox', class: 'accent-lime',
    tabindex: '-1',       // skip from tab order so Initial → Recurring is direct
    onchange: () => {
      modalState.pay_per_service = pps.checked;
      renderRecurringHost();
      updateFooter();
      checkValidity();
    },
  });

  // "Save & start another" toggle. When checked, submitting keeps the modal
  // open and resets the form so the rep can immediately log the next sale —
  // useful for entering a backlog. Hidden in edit mode (you only edit one).
  const addAnotherInput = el('input', { type: 'checkbox', class: 'accent-lime w-4 h-4' });
  const addAnotherToggle = isEdit ? null : el('label', {
    class: 'flex items-center gap-2 text-xs cursor-pointer select-none mt-4',
    style: { color: 'var(--text-muted)' },
  },
    addAnotherInput,
    el('span', {}, 'Save and start another sale after this one'),
  );

  const form = el('form', {
    class: 'p-6 overflow-y-auto flex-1',
    onsubmit: async (e) => {
      e.preventDefault();
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner"></span>';
      try {
        const data = Object.fromEntries(new FormData(form));
        const initial  = parseFloat(data.initial_amount) || 0;
        const monthly  = parseFloat(data.monthly_amount) || 0;
        const numSvcs  = parseFloat(data.num_services) || 0;
        const amtSvc   = parseFloat(data.amount_per_service) || 0;
        const ctId     = Number(data.contract_type_id);
        const ct       = state.contractTypes.find(c => c.id === ctId);
        const months   = ct?.implied_months != null ? ct.implied_months : 12; // default 12 for categorical
        // Revenue is always the FIRST 12 months of billing regardless of
        // contract length: initial covers month 1, then 11 monthly billings.
        // PPS still uses its own model (number of services × amount).
        const revenue  = modalState.pay_per_service
          ? initial + numSvcs * amtSvc
          : initial + monthly * 11;

        // Editable fields are the same whether logging or editing. Audit
        // state (audit_status, audited_by, audited_at, staged_for_payroll,
        // payroll_processed_at, created_at) is preserved across edits — only
        // the "what was sold" details change.
        const editableFields = {
          rep_id: modalState.rep_id,
          // First + Last inputs combine into the same stored field ("First Last").
          customer_name: [String(data.customer_first || '').trim(), String(data.customer_last || '').trim()].filter(Boolean).join(' '),
          customer_number: data.customer_number || null,
          office_id: Number(data.office_id),
          service_type_id: Number(data.service_type_id),
          source_id: Number(data.source_id),
          contract_type_id: ctId,
          contract_months: months,
          initial_amount: initial,
          monthly_amount: modalState.pay_per_service ? amtSvc : monthly,
          num_services: modalState.pay_per_service ? numSvcs : null,
          pay_per_service: modalState.pay_per_service,
          paid_in_full: modalState.paid_in_full || (ct?.name === 'Paid in Full'),
          is_commercial: modalState.is_commercial || (ct?.name === 'Commercial'),
          upfront_collected: !!modalState.upfront_collected,
          revenue_amount: revenue,
          sold_date: data.sold_date,
          commission_date: data.commission_date || null,
          notes: data.notes || null,
        };

        if (isEdit) {
          if (DEMO) {
            for (const list of [state.mySales, state.allSales]) {
              const target = list.find(s => s.id === existingSale.id);
              if (target) Object.assign(target, editableFields);
            }
            logActivity('sale_edited', {
              sale_id: existingSale.id,
              customer_name: editableFields.customer_name,
              new_status: existingSale.audit_status,
              rep_name: state.allProfiles.find(p => p.id === editableFields.rep_id)?.full_name,
            });
            toast('Sale updated', 'success');
            saveDemoData();
            overlay.remove();
            mountApp();
            return;
          }
          const { error } = await supabase.from('sales').update(editableFields).eq('id', existingSale.id);
          if (error) throw error;
          toast('Sale updated', 'success');
          await refreshSalesData();
          overlay.remove();
          mountApp();
          return;
        }

        const saleRow = {
          ...editableFields,
          logged_by: state.profile.id,
          audit_status: 'pending',
          created_at: new Date().toISOString(),
        };

        if (DEMO) {
          const id = Math.max(0, ...state.allSales.map(s => s.id || 0)) + 1;
          const row = { ...saleRow, id };
          if (row.rep_id === state.profile.id) state.mySales.unshift(row);
          state.allSales.unshift(row);
          logActivity('sale_logged', { sale_id: id, customer_name: row.customer_name, new_status: 'pending', rep_name: profiles.find(p => p.id === row.rep_id)?.full_name });
          notifySaleLogged(row);
          toast('Sale logged', 'success');
          saveDemoData();
          if (addAnotherInput.checked) { resetFormForAnother(); return; }
          overlay.remove();
          mountApp();
          return;
        }

        const { data: insRow, error } = await supabase.from('sales').insert(saleRow).select('id').maybeSingle();
        if (error) throw error;
        notifySaleLogged(saleRow);
        toast('Sale logged — awaiting audit', 'success');
        if (opts && typeof opts.onLogged === 'function') { try { await opts.onLogged(insRow ? insRow.id : null, saleRow); } catch (e) { console.warn('[ridd] onLogged hook failed', e); } }
        await refreshSalesData();
        if (addAnotherInput.checked) { resetFormForAnother(); return; }
        overlay.remove();
        mountApp();
      } catch (err) {
        toast(err.message || 'Failed to save', 'error');
        submitBtn.disabled = false;
        submitBtn.innerHTML = isEdit ? 'Save Changes' : 'Log Sale';
      }
    },
  });

  const today = new Date().toISOString().slice(0, 10);

  form.append(
    el('div', { class: 'grid grid-cols-1 sm:grid-cols-2 gap-5' },
      // Customer name — split First | Last inside the same half of the row.
      el('div', { class: 'grid grid-cols-2 gap-3' },
        mk('First Name', inp('customer_first', { required: true, placeholder: 'e.g. Jane', oninput: () => checkValidity() })),
        mk('Last Name',  inp('customer_last',  { required: true, placeholder: 'e.g. Smith', oninput: () => checkValidity() })),
      ),
      mk('Customer #',    inp('customer_number', {
        required: true,
        placeholder: 'e.g. 10042',
        inputmode: 'numeric',
        pattern: '[0-9]*',
        oninput: (e) => {
          // Strip anything that isn't a digit — pasted text, accidental
          // letters, etc. Re-set value preserves cursor at the end which
          // is what the user wants for an append-only numeric field.
          const cleaned = e.target.value.replace(/\D+/g, '');
          if (cleaned !== e.target.value) e.target.value = cleaned;
          checkValidity();
        },
      })),

      mk('Office', el('select', {
        name: 'office_id',
        class: 'w-full rounded-lg border px-2.5 py-1 text-[11px]',
        required: true,
        onchange: () => checkValidity(),
      },
        el('option', { value: '' }, 'Select Office...'),
        ...state.offices.map(o => el('option', { value: o.id }, o.name)),
      )),
      mk('Contract Type', contractTypeSelect),

      mk('Service', serviceSelect),
      mk('Source', el('select', {
        name: 'source_id',
        class: 'w-full rounded-lg border px-2.5 py-1 text-[11px]',
        required: true,
        onchange: () => { checkValidity(); updateFooter(); },
      },
        el('option', { value: '' }, 'Select Source...'),
        // FULL ACTIVE LIST (Jul 2026 reversal — manual logging is back for
        // every sale). Editing an older sale keeps its original source
        // selectable even if the CRM has since hidden it. TECH PRESET:
        // technicians see only their dedicated "Upsell - Service Pro" source.
        ...(() => {
          const active = state.sources.filter(o => o.is_active !== false);
          let opts = active;
          const techMode = !existingSale && (state._saleFormPreset === 'tech' || isTechProfile(state.profile));
          if (techMode) {
            const sp = active.filter(o => /^upsell\s*-\s*service\s*pro$/i.test(String(o.name || '').trim()));
            if (sp.length) opts = sp;
          }
          const curId = existingSale && existingSale.source_id;
          if (curId && !opts.some(o => o.id === curId)) {
            const cur = state.sources.find(o => o.id === curId);
            if (cur) opts = [cur, ...opts];
          }
          return opts.map(o => el('option', { value: o.id }, o.name));
        })(),
      )),

      mk('Initial ($)', initialInput),
      el('div', { class: 'block text-sm' },
        el('div', { class: 'flex items-center justify-between mb-1.5' },
          el('span', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, 'Recurring ($)'),
          el('label', { class: 'flex items-center gap-1.5 text-[11px] text-muted- cursor-pointer select-none' },
            'Pay Per Service',
            pps,
          ),
        ),
        recurringHost,
      ),

      mk('Sold Date', inp('sold_date', { type: 'date', required: true, value: today })),
      mk('Commission Date', inp('commission_date', { type: 'date', value: today })),
    ),

    // PIF + Commercial are back on the NEW-sale path too (per Isaac) — the
    // rep logging the sale knows both at signing time. They still auto-detect
    // downstream (PIF from CRM payments, $2k+ ACV commercial flag in the
    // queue), so these are the early manual call, not the only gate.
    el('div', { class: 'grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5' },
      checkboxCard('Paid in Full', 'Pays as its contract term — no PIF extra since Dec 30 2026 (auto-detected from CRM; override here)', (v) => { modalState.paid_in_full = v; updateFooter(); }, modalState.paid_in_full),
      checkboxCard('Commercial', 'Commercial property — pays the commercial rate (base − 3.5pts). $2k+ ACV rows are flagged in the queue for this check.', (v) => { modalState.is_commercial = v; updateFooter(); }, modalState.is_commercial),
      checkboxCard('Passed Audit', 'The office flagged this account Passed Audit in FieldRoutes (signed agreement, autopay on file, charged upfront) — feeds the Passed Audit % tier on the Pay tab (70%+ passed pays 100% of commission; lower tiers pay 95 / 90 / 85%).', (v) => { modalState.upfront_collected = v; updateFooter(); }, modalState.upfront_collected),
    ),

    mk('Notes',
      el('textarea', { name: 'notes', class: 'w-full rounded-lg border px-3 py-2.5 text-sm', rows: 2, placeholder: 'Optional...' }),
      { fullWidth: true },
    ),

    addAnotherToggle,
  );

  // ── FOOTER (sticky dark bar with live ACV + Projected Commission) ──
  const footerRep   = el('div', { class: 'text-base font-bold text-muted-' }, '—');
  const footerAcv   = el('div', { class: 'text-lg font-bold text-muted- tabular-nums' }, '$0.00');
  const footerComm  = el('div', { class: 'text-lg font-bold text-muted- tabular-nums' }, '$0.00');
  const footerStatus= el('div', { class: 'text-base font-bold text-muted-' }, 'Pending');
  const submitBtn   = el('button', {
    type: 'submit',
    class: 'fab w-full sm:w-auto',
    style: { position: 'static', padding: '14px 24px' },
  },
    el('span', {}, isEdit ? 'Save Changes' : 'Log Sale'),
  );

  // Footer is horizontal on desktop (4 stats + button), but on mobile the stats
  // collapse into a 2×2 grid above a full-width button — keeps the modal usable
  // on a phone where reps actually log sales.
  const footer = el('div', {
    class: 'px-4 sm:px-6 py-4 border-t border- flex flex-col sm:grid sm:grid-cols-[1fr_1fr_1.3fr_.7fr_auto] sm:items-center gap-3 sm:gap-4',
    style: { background: 'var(--header-bg)', color: 'var(--header-text)' },
  },
    el('div', { class: 'grid grid-cols-2 gap-3 sm:contents' },
      footerBlock('REP', footerRep),
      footerBlock('Contract value', footerAcv),
      footerBlock('PROJECTED COMMISSION', footerComm),
      footerBlock('STATUS', footerStatus),
    ),
    submitBtn,
  );

  // Wire submit button to the form via requestSubmit()
  submitBtn.addEventListener('click', (e) => {
    e.preventDefault();
    if (!isFormValid()) { checkValidity(); return; }
    form.requestSubmit();
  });

  function updateFooter() {
    const initial  = parseFloat(initialInput.value) || 0;
    const monthly  = parseFloat(recurringInput.value) || 0;
    const numSvcs  = parseFloat(numServicesInput.value) || 0;
    const amtSvc   = parseFloat(amtPerServiceInput.value) || 0;
    const ctId     = Number(contractTypeSelect.value);
    const ct       = state.contractTypes.find(c => c.id === ctId);
    const months   = ct?.implied_months != null ? ct.implied_months : 12;
    // ACV logic:
    //   Non-PPS: initial + monthly*11 (initial covers month 1, then 11 monthly billings)
    //   PPS:     num_services * amt_per_service (no initial component on PPS)
    const acv = modalState.pay_per_service
      ? numSvcs * amtSvc
      : initial + monthly * 11;
    // Revenue is always the FIRST 12 months of billing regardless of
    // contract length: initial covers month 1, then 11 monthly billings.
    const revenue = modalState.pay_per_service
      ? initial + numSvcs * amtSvc
      : initial + monthly * 11;
    // Use the pricing engine for the projected commission preview —
    // source-aware so renewal sources preview their flat $/account pay.
    const srcId = Number(form.querySelector('select[name="source_id"]')?.value) || null;
    const mockSale = {
      contract_type_id: ctId, contract_months: months, audit_status: 'serviced',
      source_id: srcId, revenue_amount: revenue,
      paid_in_full: !!modalState.paid_in_full, is_commercial: !!modalState.is_commercial,
    };
    const projected = getCommissionAmount(modalState.rep_id, mockSale);
    const repName = profiles.find(p => p.id === modalState.rep_id)?.full_name || '';
    footerRep.textContent   = repName;
    footerAcv.textContent   = fmt.usd(acv);
    footerComm.textContent  = fmt.usd(projected);
    footerStatus.textContent= 'Pending';
  }

  // Validate the 8 top fields: customer_name, customer_number, office_id, contract_type_id,
  // service_type_id, source_id, initial_amount, recurring (or num_services + amount)
  function isFormValid() {
    const vals = Object.fromEntries(new FormData(form));
    const required = ['customer_name', 'customer_number', 'office_id', 'contract_type_id', 'service_type_id', 'source_id', 'initial_amount'];
    for (const k of required) {
      if (!vals[k] || String(vals[k]).trim() === '') return false;
    }
    if (modalState.pay_per_service) {
      if (!vals.num_services || !vals.amount_per_service) return false;
    } else {
      if (vals.monthly_amount == null || String(vals.monthly_amount).trim() === '') return false;
    }
    return true;
  }

  function checkValidity() {
    const ok = isFormValid();
    submitBtn.disabled = !ok;
    submitBtn.style.opacity = ok ? '1' : '.45';
    submitBtn.style.cursor  = ok ? 'pointer' : 'not-allowed';
  }

  // Reset the form in-place so the rep can immediately log another sale
  // without re-opening the modal. Keeps the rep (modalState.rep_id) and the
  // "add another" toggle, clears everything else.
  function resetFormForAnother() {
    const keepAddAnother = addAnotherInput.checked;
    form.reset();
    addAnotherInput.checked = keepAddAnother;
    // form.reset clears explicit value attrs too, so restore the date defaults
    const todayStr = new Date().toISOString().slice(0, 10);
    const soldEl = form.querySelector('input[name="sold_date"]');
    const commEl = form.querySelector('input[name="commission_date"]');
    if (soldEl) soldEl.value = todayStr;
    if (commEl) commEl.value = todayStr;
    // Sync the shadow state that lives outside form data
    modalState.paid_in_full = false;
    modalState.is_commercial = false;
    modalState.pay_per_service = false;
    pps.checked = false;
    // Rebuild the dependent UI (service options + recurring/PPS host)
    rebuildServiceOptions();
    renderRecurringHost();
    updateFooter();
    submitBtn.disabled = false;
    submitBtn.innerHTML = '';
    submitBtn.append(el('span', {}, 'Log Sale'));
    checkValidity();
    setTimeout(() => form.querySelector('input[name="customer_name"]')?.focus(), 0);
  }

  rebuildServiceOptions();
  renderRecurringHost();

  // Pre-fill all form fields when editing an existing sale (or claiming a
  // ghost). Has to run after rebuildServiceOptions so the service dropdown
  // has its filtered options.
  if (isEdit || prefill) {
    const seed = isEdit ? existingSale : prefill;
    const setVal = (name, v) => { const el = form.querySelector(`[name="${name}"]`); if (el && v != null) el.value = v; };
    // Split the stored name back into the First | Last inputs. Handles both
    // "Jane Smith" and "Smith, Jane" spellings.
    {
      const full = String(seed.customer_name || '').trim();
      let first = full, last = '';
      if (full.includes(',')) {
        const [l, f] = full.split(',');
        first = (f || '').trim(); last = (l || '').trim();
      } else {
        const i = full.lastIndexOf(' ');
        if (i > 0) { first = full.slice(0, i).trim(); last = full.slice(i + 1).trim(); }
      }
      setVal('customer_first', first);
      setVal('customer_last', last);
    }
    setVal('customer_number', seed.customer_number);
    setVal('office_id', seed.office_id);
    setVal('contract_type_id', seed.contract_type_id);
    rebuildServiceOptions(); // re-filter services for the chosen contract type
    setVal('service_type_id', seed.service_type_id);
    setVal('source_id', seed.source_id);
    setVal('initial_amount', seed.initial_amount);
    if (seed.pay_per_service) {
      pps.checked = true;
      renderRecurringHost();
      setVal('num_services', seed.num_services);
      setVal('amount_per_service', seed.monthly_amount);
    } else {
      setVal('monthly_amount', seed.monthly_amount);
    }
    setVal('sold_date', seed.sold_date);
    setVal('commission_date', seed.commission_date);
    setVal('notes', seed.notes);
    repSelect.value = seed.rep_id;
  }

  updateFooter();
  checkValidity();

  card.append(header, form, footer);
  overlay.append(card);
  document.body.append(overlay);
}

// Helper — render a compact label/value pair for the dark footer
function footerBlock(label, valueNode) {
  return el('div', {},
    el('div', { class: 'text-[9px] uppercase tracking-widest', style: { color: 'rgba(255,255,255,.6)' } }, label),
    valueNode,
  );
}

// Helper — big checkbox card (Paid in Full / Commercial)
function checkboxCard(title, desc, onChange, initialChecked = false) {
  const input = el('input', {
    type: 'checkbox',
    class: 'accent-lime w-4 h-4 mt-0.5 shrink-0',
    checked: initialChecked,
    onchange: (e) => onChange(e.target.checked),
  });
  return el('label', {
    class: 'card-2 rounded-xl border border- p-4 flex items-start gap-3 cursor-pointer hover:brightness-95 transition',
  },
    input,
    el('div', { class: 'flex-1 min-w-0' },
      el('div', { class: 'font-semibold text-sm' }, title),
      el('div', { class: 'text-xs text-muted- mt-0.5' }, desc),
    ),
  );
}

// Legacy wrapper — kept so any old callers of newSaleForm() still work
function newSaleForm(onDone) {
  // This was the inline form; now we route everything through the modal.
  setTimeout(() => { openNewSaleModal(); onDone?.(); }, 0);
  return el('div', {});
}

// ──────────────────────────────────────────────────────────────────────────
// VIEW: PAY — replicates your PAY STUB layout
// ──────────────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────
// PAY PERIOD HELPERS — 26 biweekly periods per year, anchored to Jan 1
// ──────────────────────────────────────────────────────────────────────────
// Pay periods (per Isaac): bi-weekly, anchored to Sep 6 – Sep 19, 2026 and
// every 14 days either side of that — NOT Jan 1 blocks. A year's list is
// every period that starts in that year (the first one may spill in from
// December, so the whole year is covered).
const PAY_PERIOD_ANCHOR = '2026-09-06';
function getPayPeriods(year) {
  const [ay, am, ad] = PAY_PERIOD_ANCHOR.split('-').map(Number);
  const anchor = new Date(ay, am - 1, ad);
  const fmtOpt = { month: 'short', day: 'numeric' };
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  // Walk back to the first period that touches Jan 1 of `year`.
  const jan1 = new Date(year, 0, 1);
  const dayDiff = Math.round((jan1 - anchor) / 86400000);
  let k = Math.floor(dayDiff / 14);
  const periods = [];
  for (let i = 0; i < 30; i++, k++) {
    const start = new Date(anchor); start.setDate(anchor.getDate() + k * 14);
    if (start.getFullYear() > year) break;
    const end = new Date(start); end.setDate(start.getDate() + 13); end.setHours(23, 59, 59, 999);
    if (end < jan1) continue;
    periods.push({
      id: periods.length + 1, start, end,
      label: `${start.toLocaleDateString('en-US', fmtOpt)} – ${end.toLocaleDateString('en-US', fmtOpt)}`,
      isoStart: iso(start), isoEnd: iso(end),
    });
  }
  return periods;
}
function currentPayPeriodId(year) {
  const now = new Date();
  const periods = getPayPeriods(year);
  const p = periods.find(p => now >= p.start && now <= p.end);
  if (p) return p.id;
  return now.getFullYear() > year ? periods.length : 1;
}


// ── Sales feed (per Isaac, Oct 14) ───────────────────────────────────────────
// The TV board's Latest-sales rows on the Sales tab: NAME | #id | service |
// term | source on the first line; sold date, the account's ADD-ONS (ticket
// items, from Oct 12 when office add-ons started) and the INITIAL date on the
// second; revenue, status and the CRM checks on the right. Add-ons are
// green when FieldRoutes credits someone (Commission To) and red when it
// credits nobody — whether or not that person has an app account.
const SALES_FEED_START = '2026-10-12';
let _salesAoPull = 0;
function salesFeedAddOnsPull() {
  if (Date.now() - _salesAoPull < 5 * 60000 || typeof supabase === 'undefined' || !supabase || (typeof DEMO !== 'undefined' && DEMO)) return;
  _salesAoPull = Date.now();
  // tv_add_ons(): every add-on with who FieldRoutes credits, readable on any login (reps' own RLS only shows theirs).
  Promise.resolve(supabase.rpc('tv_add_ons', { since: SALES_FEED_START })).then(({ data, error }) => {
    if (!error && Array.isArray(data)) { state._tvAddOns = data; if (state.view && /sales/.test(state.view)) mountApp(); }
  }).catch(() => { /* falls back to state.addOns */ });
  // Today's sales' sold time: the live pull's feed (same one the TV reads) until the snapshot has them.
  Promise.resolve(supabase.from('app_settings').select('value').eq('key', 'crm_live_recent').maybeSingle()).then(({ data }) => {
    const v = data && data.value; if (v && Array.isArray(v.rows) && (!state._crmLiveRecent || state._crmLiveRecent.at !== v.at)) state._crmLiveRecent = v;
  }).catch(() => { /* snapshot time only */ });
}
function saleAddOnsFor(sale) {
  const all = Array.isArray(state._tvAddOns) ? state._tvAddOns : (Array.isArray(state.addOns) ? state.addOns : []);
  const fee = /\bfee\b|\btax\b|discount|surcharge/i;
  const sub = String(sale.crm_subscription_id || ''), cust = String(sale.customer_number || ''), day = String(sale.sold_date || '').slice(0, 10);
  const d0 = day ? new Date(day + 'T00:00').getTime() : null;
  const seen = new Set(), out = [];
  for (const a of all) {
    if (!a || a.removed_at || fee.test(String(a.service_name || ''))) continue;
    const onSub = sub && String(a.subscription_id || '') === sub;
    const sameDay = !onSub && cust && String(a.customer_id || '') === cust && d0 != null && Math.abs(new Date(String(a.added_at || '').slice(0, 10) + 'T00:00').getTime() - d0) <= 86400000;
    if (!onSub && !sameDay) continue;
    const k = String(a.subscription_id) + '|' + String(a.service_name || '').toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    out.push(a);
  }
  return out;
}
// Service + its add-ons as one phrase (per Isaac, Oct 15): "Pest 6 + Mole + Rodent" — what the customer has and
// what was added, at a glance. Each add-on green when FieldRoutes credits someone, red when it credits nobody.
// An add-on-only sale shows the plan it went on (muted) + the add-on. opts: { size, weight, ok, bad, muted }.
function saleBasePlanName(s, ao) {
  const fromAo = (ao || []).map(a => a && a.base_service).find(Boolean);
  if (fromAo) return fromAo;
  const sub = String(s.parent_subscription_id || s.crm_subscription_id || '');
  const r = sub ? (state.reportingSubscriptions || []).find(x => String(x.subscription_id) === sub) : null;
  return r ? (r.subscription || '') : '';
}
function saleServiceWithAddOns(s, svcName, ao, opts) {
  const o = Object.assign({ size: '13px', weight: '600', ok: '#5F6C5B', bad: '#DC2626', muted: 'var(--text-muted)' }, opts || {});
  const addOnOnly = s.sale_kind === 'upsell';
  const base = addOnOnly ? saleBasePlanName(s, ao) : svcName;
  const list = (ao || []).length ? ao : (addOnOnly && s.crm_subscription ? [{ service_name: s.crm_subscription, credited_profile_id: s.rep_id || null, credited_employee_id: s.crm_seller_id || (s.rep_id ? 'x' : null) }] : []);
  // Missing service fee (per Isaac, Oct 17): reps often forget to put the Service Fee on the recurring ticket — that's a lot of
  // revenue across the book. A recurring plan whose ticket lines are known and carry no Service Fee gets a red flag, like an
  // add-on nobody's credited with. One-time plans and add-on-only sales are skipped.
  const _noFee = saleMissingServiceFee(s);
  const _feeFlag = _noFee ? el('span', { style: { color: o.bad, fontWeight: '700' }, title: 'No Service Fee (or a $0 one) on this plan\u2019s recurring ticket in FieldRoutes \u2014 add it (Commission To N/A)' }, (addOnOnly ? ' ' : '') + '\u26a0 No service fee') : null;
  const _tip0 = list.map(a => (a.service_name || 'Add-on') + (saleAddOnCredited(a) ? ' \u00b7 credited in FieldRoutes' : ' \u2014 Commission To is N/A in FieldRoutes')).join('\n');
  const _tip = _tip0 + (_noFee ? (_tip0 ? '\n' : '') + 'No Service Fee on the recurring ticket' : '');
  // A new plan sold WITH add-ons (per Isaac, Oct 16): the plan on its own line, the add-ons underneath.
  // An add-on-only sale keeps the one phrase: "Pest 4 + Mole" (the plan it went on, muted).
  if (!o.inline && !addOnOnly && base && list.length) {
    return el('span', { style: { display: 'inline-flex', flexDirection: 'column', minWidth: '0', maxWidth: '100%' }, title: _tip },
      el('span', { style: { fontSize: o.size, fontWeight: o.weight, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, base),
      el('span', { style: { fontSize: '10px', fontWeight: '600', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '1px' } },
        ...list.map((a, i) => el('span', { style: { color: saleAddOnCredited(a) ? o.ok : o.bad } }, (i ? '  + ' : '+ ') + (a.service_name || 'Add-on'))),
        _feeFlag ? el('span', {}, '  ', _feeFlag) : null));
  }
  if (!o.inline && !addOnOnly && base && _noFee) {
    return el('span', { style: { display: 'inline-flex', flexDirection: 'column', minWidth: '0', maxWidth: '100%' }, title: _tip },
      el('span', { style: { fontSize: o.size, fontWeight: o.weight, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, base),
      el('span', { style: { fontSize: '10px', whiteSpace: 'nowrap', marginTop: '1px' } }, _feeFlag));
  }
  return el('span', { style: { fontSize: o.size, fontWeight: o.weight, whiteSpace: 'nowrap' }, title: _tip },
    base ? el('span', { style: addOnOnly ? { color: o.muted } : {} }, base) : null,
    ...list.map((a, i) => el('span', { style: { color: saleAddOnCredited(a) ? o.ok : o.bad } }, (base || i ? ' + ' : '+ ') + (a.service_name || 'Add-on'))));
}
// Settings → Commissions → "Pay reps on service fees" (app_settings.autolog.pay_service_fees, default ON). Read
// once here too so the Sales tab knows before anyone opens Settings; same load + defaults as the admin page.
function salesPayFeesOn() {
  if (state._autolog === undefined && typeof supabase !== 'undefined' && supabase && !(typeof DEMO !== 'undefined' && DEMO)) {
    state._autolog = null;
    supabase.from('app_settings').select('value, updated_at').eq('key', 'autolog').maybeSingle().then(({ data, error }) => {
      if (error || !data) return;   // not readable for this role — stays on the default
      (state._settingsSeen = state._settingsSeen || {}).autolog = data.updated_at || null;
      state._autolog = Object.assign({ enabled: false, start: '2026-01-01', types: ['Office Staff', 'Sales Rep', 'Technician'], auto_approve: true, lock_days: 90, lock_min_services: 2 }, data.value || {});
      mountApp();
    }).catch(() => { /* default */ });
  }
  const AL = state._autolog;
  return !AL || AL.pay_service_fees !== false;
}
// The Amount cell (per Isaac, Oct 28): when reps ARE paid on service fees, show the account's total value alone —
// no "of $X" line. Only when fees are switched OFF (reps not paid on them) does it show commissionable "of" total.
function saleAmountNode(s, cls) {
  const total = Number(s.total_revenue), rev = Number(s.revenue_amount) || 0;
  if (salesPayFeesOn() && Number.isFinite(total) && total > 0) return [fmt.usd0 ? fmt.usd0(total) : fmt.usd(total)];
  return [fmt.usd0 ? fmt.usd0(rev) : fmt.usd(rev), s.commission_split && total > rev + 0.005 ? el('div', { class: cls || 'text-[9px] font-normal text-muted-' }, 'of ' + fmt.usd(total)) : null];
}
function saleMissingServiceFee(s) {
  if (!s || s.sale_kind === 'upsell') return false;
  const lines = Array.isArray(s.commission_split) ? s.commission_split : null;
  if (!lines || !lines.length || !lines.some(l => l && l.kind === 'base')) return false;   // ticket lines not known yet
  if (!(Number(s.contract_months) > 1)) return false;                                         // one-time plans carry no recurring fee
  // A Service Fee line at $0 is as good as missing.
  return !lines.some(l => l && /^service fee\b/i.test(String(l.name || '')) && Number(l.per_service) > 0);
}
function saleAddOnCredited(a) {
  if (!('credited_employee_id' in a)) return !!a.credited_profile_id;
  const e = String(a.credited_employee_id == null ? '' : a.credited_employee_id).trim();
  return !!e && e !== '0' && !e.startsWith('-');
}
// Counts as a sale on the Upfront queue (per Isaac, Oct 15): an initial appointment booked after the sale
// (or already serviced). Signed agreement is the second requirement once FieldRoutes' form endpoint is in.
// Before the crm_initial_appt_at column exists (migration 20260921), fall back to the appointment status.
function saleHasInitialScheduled(s) {
  // Renewals (per Isaac, Oct 15): there's no new initial — a save often has no next appointment booked yet.
  // They sit on Upfront Sales and become commissionable on their next service or next paid invoice.
  if (s.sale_kind !== 'upsell' && typeof isRenewalSource === 'function' && isRenewalSource(s)) return true;
  if (s.crm_serviced_at) return true;
  const a = s.crm_initial_appt_at ? String(s.crm_initial_appt_at).slice(0, 10) : '';
  if (a && a >= String(s.sold_date || '').slice(0, 10)) return true;
  // FieldRoutes' own initial-appointment status on the plan (Pending / Completed) — stamped every 15 min,
  // so it covers sales whose date hasn't been stamped yet. Add-on sales only count their own appointment.
  const st = String(s.crm_initial_status || '').toLowerCase();
  if (s.sale_kind === 'upsell') return st === 'pending' || st === 'completed';
  return s.crm_initial_status == null ? !('crm_initial_appt_at' in s) : (st === 'pending' || st === 'completed');
}
// Initial date (was "Service Date"): completed ✓ / scheduled 📅 / past-and-not-done ⚠ / not scheduled.
function saleInitialDateNode(s, small) {
  // Renewal: what makes it commissionable is the next service or the next paid invoice, not an initial.
  if (s.sale_kind !== 'upsell' && typeof isRenewalSource === 'function' && isRenewalSource(s)) {
    const sold = String(s.sold_date || '').slice(0, 10), svc = s.crm_serviced_at ? String(s.crm_serviced_at).slice(0, 10) : '';
    const cls = 'tabular-nums whitespace-nowrap' + (small ? '' : ' font-medium');
    if (s.crm_paid_since_sale === true) return el('span', { class: cls, style: { color: 'var(--ok)' }, title: 'Renewal \u2014 paid since the save, so it\u2019s commissionable' }, (small ? 'RENEWAL ' : '') + '\u2713 paid' + (s.crm_paid_at ? ' ' + fmt.dateShort(s.crm_paid_at) : ''));
    if (svc && svc >= sold) return el('span', { class: cls, style: { color: 'var(--ok)' }, title: 'Renewal \u2014 serviced since the save' }, (small ? 'RENEWAL ' : '') + '\u2713 svc ' + fmt.dateShort(svc));
    // Waiting (per Isaac, Oct 15): show the date it should turn commissionable — the next scheduled service or the
    // next invoice, whichever comes first (a service booked before the invoice wins).
    const snap = typeof saleSnapRow === 'function' ? saleSnapRow(s) : null;
    const done = snap && snap.last_completed_date ? String(snap.last_completed_date).slice(0, 10) : '';
    if (done && done >= sold) return el('span', { class: cls, style: { color: 'var(--ok)' }, title: 'Renewal \u2014 serviced since the save' }, (small ? 'RENEWAL ' : '') + '\u2713 svc ' + fmt.dateShort(done));
    const today = new Date().toISOString().slice(0, 10);
    const nAppt = snap && snap.next_appt_date ? String(snap.next_appt_date).slice(0, 10) : '';
    const nBill = snap && snap.next_billing_date ? String(snap.next_billing_date).slice(0, 10) : '';
    const appt = nAppt && nAppt >= sold ? nAppt : '', bill = nBill && nBill >= today ? nBill : '';
    if (appt && (!bill || appt <= bill)) return el('span', { class: cls, title: 'Renewal \u2014 next service scheduled ' + appt + (bill ? ', before the ' + bill + ' invoice' : '') + '. Commissionable once it\u2019s completed (or the invoice is paid, if that comes first).' }, (small ? 'RENEWAL ' : '') + 'svc ' + fmt.dateShort(appt));
    if (bill) return el('span', { class: cls, title: 'Renewal \u2014 next payment due ' + bill + (nAppt ? ' (next service ' + nAppt + ')' : ', no service scheduled before it') + '. Commissionable once it\u2019s paid, or sooner if a service is completed first.' }, (small ? 'RENEWAL ' : '') + 'pay ' + fmt.dateShort(bill));
    // No billing date from FieldRoutes yet (per Isaac, Oct 15 — show the projected payment, never "waiting"):
    // billed per service → it's paid at the next service; otherwise a month after the save.
    const perSvc = snap && ['-1', '0'].includes(String(snap.billing_frequency ?? ''));
    if (perSvc && nAppt) return el('span', { class: cls, title: 'Renewal \u2014 billed per service, so the next payment comes with the ' + nAppt + ' service' }, (small ? 'RENEWAL ' : '') + 'pay ' + fmt.dateShort(nAppt));
    const proj = (() => { if (!/^\d{4}-\d{2}-\d{2}$/.test(sold)) return ''; const [y, m, d] = sold.split('-').map(Number); const x = new Date(Date.UTC(y, m, 1)); x.setUTCDate(Math.min(d, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())); return x.toISOString().slice(0, 10); })();
    if (proj) return el('span', { class: cls, style: { color: 'var(--text-muted)' }, title: 'Renewal \u2014 projected first payment a month after the save (no billing date from FieldRoutes yet)' }, (small ? 'RENEWAL ' : '') + 'pay ' + fmt.dateShort(proj) + ' est.');
    return el('span', { class: cls, style: { color: 'var(--text-subtle)' }, title: 'Renewal \u2014 commissionable once the customer gets their next service or pays their next invoice' }, (small ? 'RENEWAL ' : '') + 'renewal \u00b7 waiting');
  }
  const c = (typeof commissionableDate === 'function') ? commissionableDate(s) : { why: '' };
  const svc = s.crm_serviced_at ? String(s.crm_serviced_at).slice(0, 10) : null;
  const _sold = String(s.sold_date || '').slice(0, 10);
  const _appt = s.crm_initial_appt_at ? String(s.crm_initial_appt_at).slice(0, 10) : null;
  const sched = _appt && (!_sold || _appt >= _sold) ? _appt : null;   // a date before the sale is an older plan appointment, not this sale's initial
  const cls = 'tabular-nums whitespace-nowrap' + (small ? '' : ' font-medium');
  if (svc) return el('span', { class: cls, title: 'Initial service completed ' + svc + ' · ' + c.why, style: { color: 'var(--ok)' } }, (small ? 'INITIAL ' : '') + '✓ ' + fmt.dateShortYear(svc));
  // Scheduled date + FieldRoutes says Completed (the completion date lags in RevHawk) → ✓ that date (per Isaac, Oct 15 — #183686).
  if (sched && s.sale_kind !== 'upsell' && String(s.crm_initial_status || '').toLowerCase() === 'completed') return el('span', { class: cls, title: 'Initial service completed (FieldRoutes) · ' + c.why, style: { color: 'var(--ok)' } }, (small ? 'INITIAL ' : '') + '\u2713 ' + fmt.dateShortYear(sched));
  if (sched) { const past = sched < new Date().toISOString().slice(0, 10); return el('span', { class: cls, title: (past ? 'Initial appointment was scheduled for ' + sched + ' but is not marked completed in FieldRoutes' : 'Initial appointment scheduled for ' + sched) + ' · ' + c.why, style: past ? { color: '#A9441F' } : {} }, (small ? 'INITIAL ' : '') + (past ? '⚠ ' : '') + fmt.dateShortYear(sched)); }
  // No date stamped yet, but FieldRoutes' own initial status says it's done / booked (per Isaac, Oct 15 — #183711).
  const _ist = String(s.crm_initial_status || '').toLowerCase();
  if (s.sale_kind !== 'upsell' && _ist === 'completed') return el('span', { class: cls, title: 'FieldRoutes shows the initial appointment Completed · ' + c.why, style: { color: 'var(--ok)' } }, (small ? 'INITIAL ' : '') + '\u2713 done');
  if (s.sale_kind !== 'upsell' && _ist === 'pending') return el('span', { class: cls, title: 'FieldRoutes shows the initial appointment booked (Pending) · ' + c.why }, (small ? 'INITIAL ' : '') + 'booked');
  return el('span', { class: cls, title: 'No initial appointment on the subscription yet · ' + c.why, style: { color: 'var(--text-subtle)' } }, (small ? 'INITIAL ' : '') + 'not scheduled');
}
// Sold date + time (per Isaac, Oct 15). The CRM snapshot's sold_at is FieldRoutes' dateAdded on the company
// clock (UTC−7 year-round, same as the TV board); shown in Mountain time. Falls back to the date alone.
let _soldAtIdx = { src: null, map: null };
// Sort key for "most recent first" (per Isaac, Oct 15): the real sold timestamp (live pull / snapshot, company clock)
// when we have it, else the sold date + when the row was logged.
function saleSoldSortKey(s) {
  const rows = state.reportingSubscriptions || [];
  if (_soldAtIdx.src !== rows) { const m = new Map(); for (const r of rows) if (r && r.subscription_id != null && r.sold_at) m.set(String(r.subscription_id), r.sold_at); _soldAtIdx = { src: rows, map: m }; }
  const live = state._crmLiveRecent && Array.isArray(state._crmLiveRecent.rows) ? state._crmLiveRecent.rows.find(x => String(x.subscriptionId) === String(s.crm_subscription_id || '')) : null;
  const raw = String((live && live.soldAt) || (s.crm_subscription_id != null ? _soldAtIdx.map.get(String(s.crm_subscription_id)) : '') || '');
  const day = String(s.sold_date || '').slice(0, 10);
  if (raw.slice(0, 10) === day) return day + ' ' + raw.slice(11, 19) + '|' + String(s.created_at || '');
  // No timestamp: the logged time stands in (UTC → company clock, -7h) so it sorts with the stamped ones.
  const c = Date.parse(s.created_at || ''); const w = isNaN(c) ? null : frClockFromMs(c).toISOString(), t = w ? w.slice(11, 19) : '';   // FieldRoutes' clock, daylight saving included
  return day + ' ' + (t && w.slice(0, 10) === day ? t : '00:00:00') + '|' + String(s.created_at || '');
}
// Snapshot row for a sale's own plan (by subscription id).
let _snapRowIdx = { src: null, map: null };
function saleSnapRow(s) {
  const rows = state.reportingSubscriptions || [];
  if (_snapRowIdx.src !== rows) { const m = new Map(); for (const r of rows) if (r && r.subscription_id != null) m.set(String(r.subscription_id), r); _snapRowIdx = { src: rows, map: m }; }
  return s && s.crm_subscription_id != null ? _snapRowIdx.map.get(String(s.crm_subscription_id)) || null : null;
}
function saleSoldWhen(s) {
  const rows = state.reportingSubscriptions || [];
  if (_soldAtIdx.src !== rows) { const m = new Map(); for (const r of rows) if (r && r.subscription_id != null && r.sold_at) m.set(String(r.subscription_id), r.sold_at); _soldAtIdx = { src: rows, map: m }; }
  const live = state._crmLiveRecent && Array.isArray(state._crmLiveRecent.rows) ? state._crmLiveRecent.rows.find(x => String(x.subscriptionId) === String(s.crm_subscription_id || '')) : null;
  const raw = (live && live.soldAt) || (s.crm_subscription_id != null ? _soldAtIdx.map.get(String(s.crm_subscription_id)) : null);
  const m = String(raw || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return fmt.dateShortYear(s.sold_date);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 7, +m[5]));
  try { return fmt.dateShortYear(s.sold_date) + ' \u00b7 ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Denver' }) + ' MT'; } catch (e) { return fmt.dateShortYear(s.sold_date); }
}
// Pending Backend Lock key (per Isaac, Oct 15): upfront is already paid, so the colors reset to the SECOND audit —
// waiting on 4 paid invoices → Lock (commissionable at the quarterly backend run) or Chargeback.
const BACKEND_KEY = [['pending', 'Waiting on paid invoices (2 renewal or per-service, 4 otherwise)', '#8F9A8C'], ['lock', 'Lock \u2014 commissionable', '#3E5A3A'], ['chargeback', 'Chargeback', '#E5532E']];
function backendTint(lock) {
  const k = BACKEND_KEY.find(x => x[0] === (lock || 'pending')) || BACKEND_KEY[0];
  const n = parseInt(k[2].slice(1), 16), a = k[0] === 'pending' ? 0.08 : k[0] === 'lock' ? 0.16 : 0.10;
  return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}
function backendKey() {
  const sf = state.salesFilters || (state.salesFilters = {});
  return el('div', { class: 'flex flex-wrap items-center justify-end', style: { columnGap: '4px', rowGap: '4px' } },
    ...BACKEND_KEY.map(([v, lbl, col]) => { const on = sf.lock === v, dim = !!sf.lock && !on;
      return el('button', { type: 'button', title: on ? 'Showing ' + lbl + ' only \u2014 click to show all' : 'Show ' + lbl + ' only',
        class: 'inline-flex items-center text-[10px] rounded-md cursor-pointer transition',
        style: { gap: '5px', padding: '2px 6px', border: '1px solid ' + (on ? col : 'transparent'), background: on ? backendTint(v) : 'transparent', color: on ? 'var(--text)' : 'var(--text-muted)', fontWeight: on ? '600' : '400', opacity: dim ? '.45' : '1' },
        onclick: () => { sf.lock = on ? '' : v; mountApp(); } },
        el('span', { style: { width: '9px', height: '9px', borderRadius: '3px', background: col, display: 'inline-block' } }), lbl); }));
}
function salesFeed(rows, { isAdmin = false, title = '', mode = 'upfront' } = {}) {
  const _bk = mode === 'backend';
  salesFeedAddOnsPull();
  const ok = '#5F6C5B', bad = '#DC2626';
  // Column table (per Isaac, Oct 15): headers + key frozen while scrolling; every header sorts (click again flips).
  const S = state._salesFeedSort || (state._salesFeedSort = { key: 'sold', dir: 'desc' });
  const repOf = (s) => (state.allProfiles || []).find(p => p.id === s.rep_id);
  const repName = (s) => { const r = repOf(s); return r ? r.full_name : (s.crm_seller_name ? (typeof flipLastFirst === 'function' ? flipLastFirst(s.crm_seller_name) : s.crm_seller_name) : 'Unlinked seller'); };
  const svcOf = (s) => (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, s.service_type_id) : '') || s.crm_subscription || '—';
  const srcOf = (s) => { const v = typeof nameFromId === 'function' ? nameFromId(state.sources, s.source_id) : ''; return v && v !== '—' ? v : ''; };
  // Office Staff never sell Door to Door (per Isaac, Oct 28): a D2D source on the Office Staff queue is a wrong
  // source on the FieldRoutes account — shown red, like an unassigned add-on, so the rep knows to fix it.
  const _officeQ = typeof SALES_QUEUE_OF_VIEW !== 'undefined' && SALES_QUEUE_OF_VIEW[state.view] === 'office';
  const srcBad = (src) => _officeQ && /door\s*(to|2)\s*door|\bd2d\b/i.test(String(src || ''));
  const initOf = (s) => String(s.crm_serviced_at || s.crm_initial_appt_at || '').slice(0, 10);
  const payRank = (s) => s.crm_paid_since_sale === true ? 2 : s.crm_paid_since_sale === false ? 0 : 1;
  const statusRank = (s) => _bk ? BACKEND_KEY.findIndex(([v]) => v === (s.lock_status || 'pending')) : SALE_STATUS_OPTIONS.findIndex(([v]) => v === (s.audit_status || 'pending'));
  const soldKey = (s) => saleSoldSortKey(s);
  // Projected lock date (per Isaac, Oct 15): initial service + the 3 monthly payments after it = 4 paid
  // invoices. From the initial (done, else scheduled) + 3 months; no initial yet → sold + 4 months (est.).
  const addMo = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(dd, last)); return x.toISOString().slice(0, 10); };
  const lockDateOf = (s) => { const i = initOf(s); if (/^\d{4}-\d{2}-\d{2}$/.test(i)) return { d: addMo(i, 3), est: false }; const so = String(s.sold_date || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(so) ? { d: addMo(so, 4), est: true } : null; };
  const KEYS = {
    rep: [(s) => repName(s).toLowerCase(), 'asc'], customer: [(s) => String(s.customer_name || '').toLowerCase(), 'asc'],
    service: [(s) => svcOf(s).toLowerCase(), 'asc'], term: [(s) => s.sale_kind === 'upsell' ? -1 : Number(s.contract_months) || 0, 'desc'],
    source: [(s) => srcOf(s).toLowerCase(), 'asc'], initial: [(s) => initOf(s) || '9999', 'asc'], sold: [soldKey, 'desc'],
    payment: [payRank, 'asc'], invoices: [(s) => Number(s.crm_paid_invoices) || 0, 'desc'], aging: [(s) => Number(s.crm_days_past_due) || 0, 'desc'],
    amount: [(s) => (salesPayFeesOn() && Number(s.total_revenue) > 0 ? Number(s.total_revenue) : Number(s.revenue_amount)) || 0, 'desc'],   // sorts on what the cell shows
    status: [statusRank, 'asc'],
    lockdate: [(s) => (lockDateOf(s) || {}).d || '9999', 'asc'],
  };
  const [kf] = KEYS[S.key] || KEYS.sold;
  const sorted = [...rows].sort((a, b) => {
    const x = kf(a), y = kf(b);
    const c = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y));
    return (S.dir === 'asc' ? c : -c) || soldKey(b).localeCompare(soldKey(a));
  });
  const numW = String(rows.length).length > 2 ? 30 : 22;
  // Fits the page (per Isaac, Oct 28 — the table ran ~1,400px wide, so the whole page slid sideways and Status got
  // cut off): tighter column minimums + gaps, so it fits a normal laptop window. The flexible columns
  // (Rep / Customer / Service / Source) take whatever room is left, and long names end in "…".
  const _W = [80, 90, 96, 52, 60, 80, 72, 72, 44, _bk ? 84 : 0, 40, 76, 116];   // rep · customer · service · term · source · sold · initial · payment · invoices · (lock) · aging · amount · status
  const COLS = numW + 'px minmax(' + _W[0] + 'px, 1.1fr) minmax(' + _W[1] + 'px, 1.2fr) minmax(' + _W[2] + 'px, 1.6fr) ' + _W[3] + 'px minmax(' + _W[4] + 'px, .8fr) '
    + _W[5] + 'px ' + _W[6] + 'px ' + _W[7] + 'px ' + _W[8] + 'px ' + (_bk ? _W[9] + 'px ' : '') + _W[10] + 'px ' + _W[11] + 'px ' + _W[12] + 'px';
  const _gap = 8;
  const _minW = numW + _W.reduce((a, b) => a + b, 0) + _gap * (_bk ? 13 : 12) + 32;   // + px-4 padding
  const gridRow = (extra) => ({ display: 'grid', gridTemplateColumns: COLS, columnGap: _gap + 'px', alignItems: 'center', ...(extra || {}) });
  const clip = { minWidth: '0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  const head = (key, label, align) => {
    const on = S.key === key;
    return el('button', { type: 'button', class: 'text-[9px] uppercase tracking-widest font-semibold cursor-pointer inline-flex items-center', title: 'Sort by ' + label.toLowerCase(),
      style: { gap: '4px', background: 'transparent', border: '0', padding: '0', color: on ? 'var(--text)' : 'var(--text-muted)', justifyContent: align === 'right' ? 'flex-end' : 'flex-start', ...clip },
      onclick: () => { state._salesFeedSort = on ? { key, dir: S.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: (KEYS[key] || [, 'asc'])[1] }; mountApp(); } },
      label, on ? el('span', { style: { fontSize: '10px' } }, S.dir === 'asc' ? '↑' : '↓') : null);
  };
  const narrow = (typeof window !== 'undefined' && window.innerWidth < 1100);
  // Frozen: title + key + column headers stay on screen while the list scrolls — tucked under the app's own
  // sticky header + Sales sub-tabs (measured, so phone and desktop heights both work). Pinned with a scroll
  // listener rather than position:sticky: the page's body is its own (non-scrolling) overflow box, which
  // stops sticky from ever engaging.
  const frozen = el('div', { style: { position: 'relative', zIndex: '5', background: 'var(--card)', borderBottom: '1px solid var(--border)', borderTopLeftRadius: 'inherit', borderTopRightRadius: 'inherit' } },
      el('div', { class: 'flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2' },
        el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, title || 'Latest sales'),
        el('div', { class: 'flex flex-wrap items-center justify-end', style: { columnGap: '18px', rowGap: '6px' } },
          _bk ? el('div', { class: 'flex flex-col items-end', style: { rowGap: '4px' } }, saleStatusKey(), backendKey()) : saleStatusKey(state._salesQueueFilter === 'cancels' ? ['cancelled', 'not_payable'] : undefined),   // same key on every tab (per Isaac, Oct 15); backend adds its lock key
          el('div', { class: 'text-[10px] uppercase tracking-widest text-muted-' }, rows.length + ' since ' + fmt.dateShortYear(SALES_FEED_START)))),
      el('div', { class: 'px-4 pb-2', style: gridRow() },
        el('div', { class: 'text-[9px] text-left', style: { color: 'var(--text-subtle)' } }, '#'),
        head('rep', 'Rep'), head('customer', 'Customer'), head('service', 'Service + add-ons'), head('term', 'Term'), head('source', 'Source'),
        head('sold', 'Sold'), head('initial', 'Initial'), head('payment', 'Payment'), head('invoices', 'Invoices'), _bk ? head('lockdate', 'Pending lock') : null, head('aging', 'Aging'),
        head('amount', 'Amount'), head('status', 'Status')));   // everything left-justified (per Isaac, Oct 15)
  if (typeof window !== 'undefined') {
    if (window._salesFeedPin) { window.removeEventListener('scroll', window._salesFeedPin); window.removeEventListener('resize', window._salesFeedPin); }
    const pin = () => {
      if (!frozen.isConnected) { if (frozen._seen) { window.removeEventListener('scroll', pin); window.removeEventListener('resize', pin); } return; }
      frozen._seen = true;
      let top = 0;
      for (const sel of ['.page-header', '.sales-subtabs']) {
        const n = document.querySelector(sel); if (!n) continue;
        const cs = getComputedStyle(n);
        if (cs.position === 'sticky' || cs.position === 'fixed') top = Math.max(top, n.getBoundingClientRect().bottom);
      }
      // Pinned with position:fixed, not a transform (per Isaac, Nov 7): a transform set from a scroll listener runs
      // a frame behind the compositor, so on a fast scroll the rows showed through above and below the header.
      // A fixed element is placed by the compositor itself. The holder keeps the header's height in the flow.
      const holder = frozen.parentElement;
      const wasPinned = frozen.style.position === 'fixed';
      if (wasPinned) { frozen.style.position = ''; frozen.style.top = ''; frozen.style.left = ''; frozen.style.width = ''; }
      const box = holder.parentElement.getBoundingClientRect();   // the table block (header + rows)
      const hb = holder.getBoundingClientRect();
      const y = Math.max(0, Math.min(top - hb.top, box.height - frozen.offsetHeight));
      if (y > 0) {
        holder.style.height = frozen.offsetHeight + 'px';
        frozen.style.position = 'fixed'; frozen.style.top = (hb.top + y) + 'px'; frozen.style.left = hb.left + 'px'; frozen.style.width = hb.width + 'px';
        frozen.style.boxShadow = '0 3px 8px rgba(0,0,0,.07)';
      } else { holder.style.height = ''; frozen.style.boxShadow = ''; }
    };
    window._salesFeedPin = pin;
    window.addEventListener('scroll', pin, { passive: true });
    window.addEventListener('resize', pin, { passive: true });
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(pin);
  }
  const table = el('div', { style: { minWidth: _minW + 'px' } },
    el('div', { style: { position: 'relative', zIndex: '5' } }, frozen),   // holder: keeps the header's height when it pins
    ...sorted.map((s, i) => {
      const rep = repOf(s);
      const ao = saleAddOnsFor(s);
      const addOnOnly = s.sale_kind === 'upsell' || (!s.service_type_id && ao.length > 0);
      const term = addOnOnly ? 'ADD ON' : Number(s.contract_months) > 1 ? Number(s.contract_months) + ' MO' : 'ONE-TIME';
      const src = srcOf(s);
      const sub = { fontSize: '10px', color: 'var(--text-muted)', marginTop: '1px', ...clip };
      const soldTxt = saleSoldWhen(s), _t = soldTxt.indexOf(' · ');
      const tracked = s.crm_paid_invoices != null || s.payroll_processed_at;
      return el('div', {
        class: 'px-4 py-2.5 cursor-pointer transition hover:brightness-95',
        style: gridRow({ borderTop: i ? '1px solid var(--border)' : '0', background: _bk ? backendTint(s.lock_status) : saleStatusTint(s.audit_status), ...(!_bk && saleAuditFlag(s) === 'passed' ? { boxShadow: 'inset 3px 0 0 #5F6C5B' } : {}), }),
        title: saleAuditFlag(s) === 'passed' ? 'Passed Audit flag on the customer card in FieldRoutes' : undefined,   // never on renewals (Oct 28)
        onclick: (e) => { if (e.target.closest('select, button, input, textarea, a')) return; openSaleCommissionCard(s, { isAdmin, backend: _bk }); },   // small commission card, not the edit form (per Isaac, Oct 15)
      },
        el('div', { class: 'tabular-nums text-left', style: { fontFamily: 'var(--font-mono, ui-monospace, monospace)', fontSize: '12px', fontWeight: '600', color: 'var(--text-subtle)' } }, String(i + 1).padStart(2, '0')),
        el('div', { class: 'font-black uppercase', style: { fontSize: '13px', letterSpacing: '.02em', ...clip }, title: rep ? repName(s) : 'Credited in FieldRoutes · no app account linked yet' }, repName(s)),
        el('div', { style: clip },
          el('div', { class: 'font-medium', style: { fontSize: '12px', ...clip } }, s.customer_name || '—'),
          s.customer_number ? el('div', { class: 'tabular-nums', style: sub }, '#' + s.customer_number) : null),
        el('div', { style: clip },
          el('div', { style: { fontSize: '12px', ...clip } }, saleServiceWithAddOns(s, svcOf(s), ao, { ok, bad })),   // "Pest 6 + Mole + Rodent" (per Isaac, Oct 15)
          null),   /* below-minimum reason: the status says it (per Isaac, Oct 15) — the why is on the status tooltip */
        el('div', { class: 'font-semibold', style: { fontSize: '12px', ...clip } }, term),
        srcBad(src)
          ? el('div', { style: { fontSize: '11px', color: bad, fontWeight: '700', ...clip }, title: src + ' — Office Staff sales shouldn\u2019t be sourced Door to Door. Fix the source on the account in FieldRoutes.' }, src)   // just red, no icon (per Isaac, Oct 28)
          : el('div', { class: 'text-muted-', style: { fontSize: '11px', ...clip }, title: src }, src || '—'),
        el('div', { class: 'tabular-nums', style: clip },
          el('div', { style: { fontSize: '11px' } }, _t > 0 ? soldTxt.slice(0, _t) : soldTxt),
          _t > 0 ? el('div', { style: sub }, soldTxt.slice(_t + 3)) : null),
        el('div', { style: { fontSize: '10px', ...clip } }, saleInitialDateNode(s, false),
          !_bk ? (() => { const f = salePayFlag(s); return f ? el('div', { style: { marginTop: '2px' } }, el('span', { class: 'inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap', style: { background: f.bg, color: f.fg }, title: f.label + ' \u2014 ' + f.tip }, f.short)) : null; })() : null),
        // Paid since the sale (per Isaac, Oct 15) — the customer's first real payment on/after this sale.
        s.crm_paid_since_sale === true ? el('div', { class: 'tabular-nums', style: { fontSize: '11px', color: ok, fontWeight: '600', ...clip }, title: 'A successful payment on the account since this sale' }, 'Paid' + (s.crm_paid_at ? ' ' + fmt.dateShort(s.crm_paid_at) : ''))
          : s.crm_paid_since_sale === false ? el('div', { class: 'tabular-nums', style: { fontSize: '11px', color: bad, fontWeight: '700', ...clip }, title: 'Card declined since this sale and nothing has gone through' }, 'Declined' + (s.crm_declined_at ? ' ' + fmt.dateShort(s.crm_declined_at) : ''))
          : el('div', { style: { fontSize: '11px', color: 'var(--text-subtle)', ...clip }, title: 'No payment on the account since this sale yet' }, 'Not yet'),
        // Invoices paid toward the backend lock (initial counts) and days aging (per Isaac, Oct 15).
        el('div', { class: 'tabular-nums', style: { fontSize: '11px', fontWeight: '600', color: tracked && (Number(s.crm_paid_invoices) || 0) >= backendLockInvoicesFor(s) ? ok : tracked ? 'var(--text)' : 'var(--text-subtle)' }, title: 'Paid invoices on the plan (the initial counts) — locks at ' + backendLockInvoicesFor(s) + ' (2 for a renewal or a plan billed per service, 4 otherwise)' }, tracked ? (Number(s.crm_paid_invoices) || 0) + ' / ' + backendLockInvoicesFor(s) : '—'),
        _bk ? (() => { const L = lockDateOf(s), inv = Number(s.crm_paid_invoices) || 0, today = new Date().toISOString().slice(0, 10);
          if (!L) return el('div', { style: { fontSize: '11px', color: 'var(--text-subtle)' } }, '—');
          const _need = backendLockInvoicesFor(s), done = tracked && inv >= _need, late = !done && L.d < today;
          return el('div', { class: 'tabular-nums', style: clip, title: done ? _need + ' paid invoices — lock reached' : L.est ? 'No initial yet — estimated from the sold date + 4 months' : 'Initial service + 3 monthly payments' + (late ? ' — date has passed without 4 paid invoices' : '') },
            el('div', { style: { fontSize: '11px', fontWeight: '600', color: done ? ok : late ? bad : L.est ? 'var(--text-muted)' : 'var(--text)' } }, fmt.dateShort(L.d)),
            el('div', { style: sub }, done ? 'reached' : L.est ? 'est.' : late ? 'past due' : (() => { const n = Math.ceil((Date.parse(L.d) - Date.parse(today)) / 864e5); return 'in ' + n + 'd'; })())); })() : null,
        el('div', { class: 'tabular-nums', style: { fontSize: '11px', color: Number(s.crm_days_past_due) > 0 ? bad : 'var(--text-muted)', fontWeight: Number(s.crm_days_past_due) > 0 ? '700' : '400' } }, (s.crm_days_past_due != null ? Number(s.crm_days_past_due) : 0) + 'd'),
        el('div', { class: 'text-left tabular-nums font-semibold', style: { fontSize: '15px' },
          title: s.commission_split ? 'Commissionable ' + fmt.usd(s.revenue_amount) + ' of ' + fmt.usd(s.total_revenue) + ' on the account' : '' },
          ...saleAmountNode(s)),
        el('div', { class: 'flex items-center gap-2 flex-wrap', style: { minWidth: '0' }, title: s.crm_below_min ? 'Under the pricing minimum: ' + s.crm_below_min : '' }, _bk ? lockStatusSelect(s.id) : statusSelect(s.id), _bk ? null : saleAuditFlagChip(s)));   // (audit flag chips off the rows — per Isaac, Oct 15)
    }));
  // Never the page (per Isaac, Oct 28): when a window is narrower than the table's minimum, the CARD scrolls sideways
  // on its own — the tabs, search and filters above stay put. (The frozen header pins by transform, not sticky, so
  // the card's own overflow doesn't stop it.)
  const card = el('div', { class: 'card', style: { overflowX: 'auto' } }, table);
  card.addEventListener('scroll', () => { if (window._salesFeedPin) window._salesFeedPin(); }, { passive: true });   // sideways scroll re-places the pinned header
  return card;
}

// ── Commission card (per Isaac, Oct 15): a row click on the Sales tables opens this small breakdown
// instead of the full Edit Sale form. Same math as Run payroll (payrollRunStub → isPayLines / sumUpfrontPay).
function openSaleCommissionCard(s, { isAdmin = false, backend = false } = {}) {
  if (!s) return;
  const money = (v) => fmt.usd(Math.round((Number(v) || 0) * 100) / 100);
  const prof = (state.allProfiles || []).find(p => p.id === s.rep_id);
  const repName = prof ? prof.full_name : (s.crm_seller_name || 'Unlinked seller');
  const svc = (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, s.service_type_id) : '') || s.crm_subscription || '—';
  const term = s.sale_kind === 'upsell' ? 'Add-on' : Number(s.contract_months) > 1 ? Number(s.contract_months) + ' months' : 'One-time';
  const stLbl = backend ? ((BACKEND_KEY.find(([v]) => v === (s.lock_status || 'pending')) || [, 'Pending'])[1]) : (SALE_STATUS_LABEL[s.audit_status || 'pending'] || 'Pending');
  const stCol = backend ? ((BACKEND_KEY.find(([v]) => v === (s.lock_status || 'pending')) || [, , '#8F9A8C'])[2]) : (SALE_STATUS_COLOR[s.audit_status || 'pending'] || '#8F9A8C');
  const renewal = typeof isRenewalSource === 'function' && isRenewalSource(s);
  const split = typeof saleAddonSplit === 'function' ? saleAddonSplit(s) : { base: Number(s.revenue_amount) || 0, addon: 0 };
  const eff = s.rep_id && typeof effectivePaySettings === 'function' ? effectivePaySettings(s.rep_id) : {};
  let x = null;
  if (s.rep_id) {
    try {
      const today = new Date(), y = today.getFullYear();
      const period = getPayPeriods(y).find(p => p.id === currentPayPeriodId(y)) || getPayPeriods(y)[0];
      x = payrollRunStub(s.rep_id, [s], period);
    } catch (e) { console.warn('commission card:', e); x = null; }
  }
  const l = x && x.lines[0];
  const rate = l && l.rate != null ? l.rate : null;
  const exempt = typeof passedAuditExempt === 'function' && passedAuditExempt(s);
  const tierMult = l ? (l.tier_mult == null ? x.mult : l.tier_mult) : 1;
  const planComm = l ? Math.round((l.base - (l.addon || 0)) * 100) / 100 : 0;
  const backendAmt = typeof getBackendAmount === 'function' ? Math.round(getBackendAmount(s) * 100) / 100 : 0;
  const paidUp = !!s.payroll_processed_at;
  const mods = [];
  if (s.audit_status === 'below_minimums') mods.push('Below Minimums ×' + (Number(eff.below_min_multiplier ?? 50)) + '%');
  if (s.is_commercial) mods.push('Commercial rate');
  if (s.paid_in_full) mods.push(typeof isPifPay === 'function' && isPifPay(s) ? 'Paid in full' : 'Paid in full \u00b7 pays as its term');
  const row = (label, val, opts = {}) => el('div', { class: 'flex items-baseline justify-between', style: { gap: '12px', padding: '6px 0', borderTop: opts.top ? '1px solid var(--border)' : '0' } },
    el('div', { style: { fontSize: opts.big ? '12px' : '11px', fontWeight: opts.big ? '700' : '400', color: opts.big ? 'var(--text)' : 'var(--text-muted)' } }, label,
      opts.sub ? el('div', { style: { fontSize: '10px', color: 'var(--text-subtle)', marginTop: '1px' } }, opts.sub) : null),
    el('div', { class: 'tabular-nums', style: { fontSize: opts.big ? '18px' : '12px', fontWeight: opts.big ? '800' : '600', color: opts.color || 'var(--text)', whiteSpace: 'nowrap' } }, val));
  const body = [];
  body.push(row('Commissionable revenue', money(s.revenue_amount), { sub: s.commission_split && Number(s.total_revenue) > Number(s.revenue_amount) + 0.005 ? 'of ' + money(s.total_revenue) + ' on the account' : (split.addon > 0 ? 'Plan ' + money(split.base) + ' + add-ons ' + money(split.addon) : '') }));
  if (!l) {
    body.push(row('Commission', '—', { top: true, sub: s.rep_id ? 'Couldn’t work it out for this sale' : 'No app account linked to this seller yet, so it isn’t on anyone’s pay' }));
  } else {
    body.push(row(renewal ? 'Renewal (flat)' : 'Rate', renewal ? money(planComm) : (rate != null ? (Math.round(rate * 10000) / 100) + '%' : '—'), { sub: mods.join(' · ') || null }));
    if (!renewal && (split.base > 0 || !(l.addon > 0))) body.push(row('Plan commission', money(planComm)));
    if (l.addon > 0) body.push(row('Add-on commission', money(l.addon), { sub: 'Flat — the Passed Audit tier doesn’t apply' }));
    body.push(row('Passed Audit tier', exempt ? '100%' : Math.round(tierMult * 100) + '%',
      { sub: exempt ? (renewal ? 'Renewals' : s.sale_kind === 'upsell' ? 'Add-ons' : 'Sentricon') + ' are paid at 100%' : (x.pct == null ? 'The rep’s tier this pay period' : 'Rep’s Passed Audit is ' + Math.round(x.pct * 100) + '% this pay period') }));
    body.push(row(paidUp ? 'Upfront paid' : 'Upfront pay', money(l.amount), { top: true, big: true, color: 'var(--accent)',
      sub: paidUp ? 'On the ' + fmt.dateShort(String(s.payroll_processed_at).slice(0, 10)) + ' payroll' : (['serviced', 'below_minimums'].includes(s.audit_status) ? 'On the next payroll' : 'Once it’s Commissionable') }));
  }
  body.push(row('Backend (' + (typeof backendCadenceWord === 'function' ? backendCadenceWord() : 'quarterly') + ')', backendAmt > 0 ? money(backendAmt) : '$0', { top: true,
    sub: (backendAmt > 0 ? 'At the lock — 4 paid invoices' : (Number(s.contract_months) === 12 ? '12-month plans have no backend' : 'No backend on this plan')) + (s.crm_paid_invoices != null ? ' · ' + (Number(s.crm_paid_invoices) || 0) + ' / 4 paid' : '') }));
  if (backend && s.lock_status === 'chargeback') body.push(row('Chargeback', '−' + money(l ? l.amount : 0), { color: '#DC2626', sub: 'The upfront commission comes back on the quarterly backend run' }));
  const back = el('div', { style: { position: 'fixed', inset: '0', zIndex: '9000', background: 'rgba(20,20,20,.38)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' } });
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  const card = el('div', { class: 'card', style: { width: '100%', maxWidth: '400px', maxHeight: '90vh', overflowY: 'auto', background: 'var(--card)', boxShadow: '0 12px 40px rgba(0,0,0,.25)' } },
    el('div', { style: { padding: '16px 18px 12px', borderBottom: '1px solid var(--border)' } },
      el('div', { class: 'flex items-start justify-between', style: { gap: '10px' } },
        el('div', { style: { minWidth: '0' } },
          el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold text-muted-' }, 'Commission'),
          el('div', { class: 'font-black uppercase', style: { fontSize: '15px', letterSpacing: '.02em', marginTop: '2px' } }, repName),
          el('div', { style: { fontSize: '12px', marginTop: '4px' } }, (s.customer_name || '—') + (s.customer_number ? ' · #' + s.customer_number : '')),
          el('div', { class: 'text-muted-', style: { fontSize: '11px', marginTop: '1px' } }, svc + ' · ' + term + (s.sold_date ? ' · sold ' + fmt.dateShort(String(s.sold_date).slice(0, 10)) : ''))),
        el('button', { type: 'button', title: 'Close', onclick: close, style: { background: 'transparent', border: '0', fontSize: '18px', lineHeight: '1', color: 'var(--text-muted)', cursor: 'pointer' } }, '×')),
      el('div', { class: 'inline-flex items-center', style: { gap: '6px', marginTop: '8px', fontSize: '10px', padding: '2px 8px', borderRadius: '6px', background: 'var(--card-2)' } },
        el('span', { style: { width: '8px', height: '8px', borderRadius: '2px', background: stCol, display: 'inline-block' } }), stLbl)),
    el('div', { style: { padding: '6px 18px 14px' } }, ...body));
  back.append(card);
  document.body.append(back);
}

// ── Run payroll (per Isaac, Oct 15) ──────────────────────────────────────────
// Office Staff upfront run from the Sales tab: every Upfront sale that is
// commissionable (Commissionable / Below Minimums), not paid yet, and credited to
// a linked rep. Pay is computed by the SAME functions the Pay tab uses
// (isPayLines → getCommissionAmount / getCommissionRate, the Passed Audit tier via
// passedAuditPool + upfrontCollectedPct + upfrontTierPayPct, the period's Other
// Pay adjustments, and the rep's Golden Phone / Loyalty lines). Nothing new is
// invented here — this page only lays those numbers out per rep.
// Confirm stamps payroll_processed_at (+ the pay_runs snapshot, Slack DMs), then:
// one-time services go straight to History; everything else waits in Pending
// Backend Lock for 4 paid invoices.
// Paid invoices an Office Staff sale needs before its backend locks (per Isaac, Dec 14 2026): 2 for a renewal or a
// plan billed per service, 4 for everything else (new accounts and add-ons). The server decides the lock with the
// same rule (officePaidNeeded in server/services/sync/functions/stageRules.js); this is only what the page shows.
// Billed-per-service is read from the snapshot row, so a screen without the snapshot shows 4 for those accounts.
function backendLockInvoicesFor(s) {
  const o = (((typeof state !== 'undefined' && state && state._autolog) || {}).backend || {}).office || {}, n = (v, d) => Math.max(1, parseInt(v, 10) || d);
  let snap = null; try { snap = typeof saleSnapRow === 'function' ? saleSnapRow(s) : null; } catch (e) { snap = null; }
  const renewal = (typeof isRenewalSource === 'function' && isRenewalSource(s)) || /renew/i.test(String((snap && snap.subscription_source) || '') + ' ' + String((snap && snap.lead_source) || ''));
  if (renewal) return n(o.paid_invoices_renewal, 2);
  if (snap && ['-1', '0'].includes(String(snap.billing_frequency ?? '').trim())) return n(o.paid_invoices_per_service, 2);
  return n(o.paid_invoices, 4);
}
function payrollRunCandidates(rows) {
  return (rows || []).filter(s => (s.audit_status === 'serviced' || s.audit_status === 'below_minimums') && !s.payroll_processed_at && s.rep_id);
}
// backendSales (per Isaac, Oct 15): decided Pending Backend Lock accounts riding along with the run.
//   Lock → pays the account's backend (getBackendAmount: 18/24-month multi-year %, renewal backend %); a
//          12-month plan's backend is $0 — it just graduates to History.
//   Chargeback → recoups the UPFRONT commission paid on it (Isaac's payout flow: cancels are "recouped /
//          charged back quarterly"): the amount from that sale's stored pay-run snapshot (b._recoup), else
//          today's math for it (b._recoupEst).
function payrollRunStub(repId, sales, period, backendSales) {
  const prof = (state.allProfiles || []).find(p => p.id === repId) || {};
  const pool = (typeof passedAuditPool === 'function') ? passedAuditPool(repId, period) : [];
  const pct = upfrontCollectedPct(pool.length ? pool : sales), mult = upfrontTierPayPct(pct, repId);
  // Per-sale pay exactly as the Pay tab totals it (sumUpfrontPay): the Passed Audit tier applies to the plan
  // commission; an add-on's flat slice (getAddonCommission) is paid as-is.
  const byId = new Map(sales.map(x => [x.id, x]));
  const lines = isPayLines(repId, sales, mult).map(l => {
    const sale = byId.get(l.sale_id); const add = (typeof getAddonCommission === 'function' && sale) ? getAddonCommission(repId, sale) : 0;
    const m = l.tier_mult == null ? mult : l.tier_mult;   // 100% for Sentricon / add-ons / renewals (per Isaac, Oct 15)
    return Object.assign(l, { addon: Math.round(add * 100) / 100, amount: Math.round(((l.base - add) * m + add) * 100) / 100 });
  });
  const salesPay = lines.reduce((a, l) => a + l.amount, 0);
  // Same period-level lines as the Pay tab's pay-period stub (viewPay → totalPayPayPeriod).
  const isLoyalty = (prof.rep_type || 'sales_rep') === 'loyalty_rep' || (typeof scorecardDeptOf === 'function' && scorecardDeptOf(prof) === 'loyalty');
  const extras = [];
  if (isLoyalty) {
    if (Number(prof.loyalty_royalty_amount)) extras.push(['Loyalty Royalty', Number(prof.loyalty_royalty_amount)]);
    if (Number(prof.revhawk_pay_amount)) extras.push(['RevHawk', Number(prof.revhawk_pay_amount)]);
    if (Number(prof.loyalty_pay_amount)) extras.push(['Loyalty Pay', Number(prof.loyalty_pay_amount)]);
  } else if (Number(prof.golden_phone_amount)) extras.push(['Golden Phone', Number(prof.golden_phone_amount)]);
  const adj = (state.payAdjustments || []).filter(a => a.rep_id === repId && Number(a.period_year) === Number(period.start.getFullYear()) && Number(a.period_id) === Number(period.id));
  adj.forEach(a => extras.push([a.note || a.label || 'Other pay', Number(a.amount) || 0]));
  if (Number(prof.other_pay_amount)) extras.push(['Other pay', Number(prof.other_pay_amount)]);
  const backendLines = (backendSales || []).map(b => {
    const cb = b.lock_status === 'chargeback';
    let amt, est = false;
    if (cb) {
      if (b._recoup != null) amt = Number(b._recoup) || 0;
      else { est = true; const one = payrollRunStub(repId, [Object.assign({}, b, { audit_status: b.audit_status === 'below_minimums' ? 'below_minimums' : 'serviced' })], period); amt = one.lines.length ? one.lines[0].amount : 0; }
    } else amt = typeof getBackendAmount === 'function' ? getBackendAmount(b) : 0;
    amt = Math.round(amt * 100) / 100;
    return { sale_id: b.id, customer: b.customer_name || '', customer_number: b.customer_number || '', sold_date: b.sold_date || '', months: Number(b.contract_months) || 0,
      kind: cb ? 'chargeback' : 'lock', est, invoices: Number(b.crm_paid_invoices) || 0, need: backendLockInvoicesFor(b), revenue: Number(b.revenue_amount) || 0,
      amount: cb ? -amt : amt }; });
  // Close-rate bonus (per Isaac, Oct 15) — rides the backend run (quarterly; monthly from Feb 2027 on the month's close
  // rate, per Isaac, Nov 23): the rep's own close rate (set per rep)
  // picks the tier (Settings → close-rate tiers), paid on the subscription revenue (12/18/24-month + PIF base
  // plans, no renewals / add-ons — subscriptionRevenueOf) of the accounts that LOCKED in this run.
  const lockedB = (backendSales || []).filter(b => b.lock_status !== 'chargeback');
  let closeBonus = null;
  if (lockedB.length && typeof closeRateBonusFor === 'function' && typeof subscriptionRevenueOf === 'function') {
    const rate = typeof repCloseRateValue === 'function' ? repCloseRateValue(prof) : null;   // Plaibook's close rate; null = No Close Rate → $0 (per Isaac, Nov 7)
    const subRev = subscriptionRevenueOf(lockedB);
    const tierPct = typeof closeRateTierPct === 'function' ? closeRateTierPct(rate, effectivePaySettings(repId)) : null;
    closeBonus = { rate, isSave: typeof repBonusRateIsSave === 'function' && repBonusRateIsSave(prof), subRev: Math.round(subRev * 100) / 100, tierPct, amount: Math.round(closeRateBonusFor(rate, subRev, repId) * 100) / 100 };
  }
  const backendPay = backendLines.reduce((a, l) => a + l.amount, 0) + (closeBonus ? closeBonus.amount : 0);
  const total = salesPay + backendPay + extras.reduce((a, x) => a + x[1], 0);
  return { prof, pct, mult, lines, salesPay, backendLines, closeBonus, backendPay, extras, total, revenue: lines.reduce((a, l) => a + l.revenue, 0) };
}
// ── Pay stub PDF (per Isaac, Oct 15): the Run payroll stub, as a PDF each rep gets in Slack on Confirm.
// A tiny dependency-free PDF writer (built-in Helvetica / Courier, WinAnsi text) — landscape Letter,
// paginated, laid out like the on-screen stub: dark header band, the four how-it-was-earned figures,
// the account table, Sales pay / extras, the orange Total pay band and the footnote.
function paystubPdfBytes(x, period, saleById) {
  const W = 792, H = 612, M = 36;
  const money = (v) => fmt.usd(Math.round((Number(v) || 0) * 100) / 100);
  const enc = (t) => String(t == null ? '' : t).replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E -ÿ–—•]/g, '?')
    .replace(/–/g, '\x96').replace(/—/g, '\x97').replace(/•/g, '\x95')
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(v => v.toFixed(3)).join(' '); };
  const INK = '#2A2A2A', MUTED = '#6B6B6B', LINE = '#E3DED5', BAND = '#F3EFE8', ACC = '#E0613A', GREEN = '#5F6C5B', RED = '#DC2626';
  const pages = []; let ops = [];
  const rect = (x0, y0, w, h, fill) => ops.push(rgb(fill) + ' rg ' + x0 + ' ' + (H - y0 - h) + ' ' + w + ' ' + h + ' re f');
  const line = (x0, y0, x1, y1, col, wd) => ops.push(rgb(col) + ' RG ' + (wd || 0.6) + ' w ' + x0 + ' ' + (H - y0) + ' m ' + x1 + ' ' + (H - y1) + ' l S');
  // f: F1 Helvetica, F2 Helvetica-Bold, F3 Courier, F4 Courier-Bold. Courier is monospace (0.6em) so right-aligning works.
  const text = (s, x0, y0, size, f, col, right) => {
    const t = enc(s); const w = right ? t.replace(/\\(.)/g, '$1').length * 0.6 * size : 0;
    ops.push('BT /' + f + ' ' + size + ' Tf ' + rgb(col || INK) + ' rg ' + (x0 - w).toFixed(2) + ' ' + (H - y0).toFixed(2) + ' Td (' + t + ') Tj ET');
  };
  const fit = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '.' : s; };
  const newPage = () => { if (ops.length) pages.push(ops.join('\n')); ops = []; };
  // Columns: Customer | Plan | Term | Sold | Revenue | Commission | x Tier | Pay
  const C = { cust: M + 8, plan: M + 186, term: M + 410, sold: M + 460, rev: M + 560, com: M + 630, tier: M + 672, pay: W - M - 8 };
  const header = (first) => {
    rect(M, M, W - 2 * M, 54, INK);
    text(String(x.prof.full_name || 'Rep').toUpperCase(), M + 16, M + 24, 15, 'F2', '#FFFFFF');
    text('PAY STUB  •  ' + period.label.toUpperCase() + (first ? '' : '  (CONT.)'), M + 16, M + 40, 8, 'F3', '#CFCFCF');
    text('TOTAL PAY', W - M - 16, M + 20, 7, 'F3', '#CFCFCF', true);
    text(money(x.total), W - M - 16, M + 41, 18, 'F4', '#FFFFFF', true);
    let y = M + 54;
    if (first) {
      const k = [['ACCOUNTS', String(x.lines.length)], ['REVENUE', money(x.revenue)], ['PASSED AUDIT %', x.pct == null ? '—' : Math.round(x.pct * 100) + '%'], ['TIER PAYS', Math.round((x.mult || 1) * 100) + '%']];
      const cw = (W - 2 * M) / 4;
      k.forEach(([a, b], i) => { if (i) line(M + i * cw, y, M + i * cw, y + 40, LINE); text(a, M + i * cw + 12, y + 14, 7, 'F3', MUTED); text(b, M + i * cw + 12, y + 31, 11, 'F4'); });
      y += 40; line(M, y, W - M, y, LINE);
    }
    rect(M, y, W - 2 * M, 20, BAND);
    [['CUSTOMER', C.cust], ['PLAN', C.plan], ['TERM', C.term], ['SOLD', C.sold]].forEach(([t, cx]) => text(t, cx, y + 13, 7, 'F3', MUTED));
    [['REVENUE', C.rev], ['COMMISSION', C.com], ['x TIER', C.tier], ['PAY', C.pay]].forEach(([t, cx]) => text(t, cx, y + 13, 7, 'F3', MUTED, true));
    return y + 20;
  };
  let y = header(true);
  const ROW = 17, BOTTOM = H - M - 90;
  for (const l of x.lines) {
    if (y + ROW > BOTTOM) { newPage(); y = header(false); }
    const s = saleById.get(l.sale_id) || {};
    const svc = (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, s.service_type_id) : '') || s.crm_subscription || '—';
    const ao = (typeof saleAddOnsFor === 'function' ? saleAddOnsFor(s) : []) || [];
    text(fit('#' + (l.customer_number || '') + ' ' + (l.customer || ''), 33), C.cust, y + 12, 8.5, 'F3');
    const addOnOnly = s.sale_kind === 'upsell' || (!s.service_type_id && ao.length > 0);
    const base = addOnOnly ? String((ao[0] && ao[0].base_service) || '') : svc;   // an add-on alone shows the plan it was added to
    const plan = base + (ao.length ? (base ? ' ' : '') + '+ ' + ao.map(a => a.service_name || 'Add-on').join(' + ') : '');
    text(fit(plan + (l.status === 'below_minimums' ? '  (below min, half)' : ''), 42), C.plan, y + 12, 8.5, 'F3', l.status === 'below_minimums' ? '#A9441F' : INK);
    text(s.sale_kind === 'upsell' ? 'Add on' : l.months > 1 ? l.months + ' mo' : 'One-time', C.term, y + 12, 8.5, 'F3');
    text(fmt.dateShortYear(l.sold_date), C.sold, y + 12, 8.5, 'F3');
    text(money(l.revenue), C.rev, y + 12, 8.5, 'F3', INK, true);
    text(money(l.base), C.com, y + 12, 8.5, 'F3', INK, true);
    text(Math.round((l.tier_mult || x.mult || 1) * 100) + '%', C.tier, y + 12, 8.5, 'F3', MUTED, true);
    text(money(l.amount), C.pay, y + 12, 8.5, 'F4', INK, true);
    y += ROW; line(M, y, W - M, y, LINE, 0.4);
  }
  if (y + 30 + x.extras.length * ROW + 60 > H - M) { newPage(); y = header(false); }
  line(M, y, W - M, y, INK, 0.9);
  text('Sales pay', C.cust, y + 13, 9, 'F4'); text(money(x.revenue), C.rev, y + 13, 9, 'F3', INK, true); text(money(x.salesPay), C.pay, y + 13, 9, 'F4', INK, true);
  y += 19;
  // Backend lock lines (per Isaac, Oct 15).
  if ((x.backendLines || []).length) {
    if (y + 40 > BOTTOM) { newPage(); y = header(false); }
    rect(M, y, W - 2 * M, 18, BAND); text('BACKEND LOCK  \u2022  ' + x.backendLines.length + ' ACCOUNT' + (x.backendLines.length === 1 ? '' : 'S'), C.cust, y + 12, 7, 'F3', MUTED); y += 18;
    for (const l of x.backendLines) {
      if (y + ROW > BOTTOM) { newPage(); y = header(false); }
      const sb = saleById.get(l.sale_id) || {};
      const svcB = (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, sb.service_type_id) : '') || sb.crm_subscription || '\u2014';
      text(fit('#' + (l.customer_number || '') + ' ' + (l.customer || ''), 33), C.cust, y + 12, 8.5, 'F3');
      text(fit(svcB, 42), C.plan, y + 12, 8.5, 'F3');
      text(sb.sale_kind === 'upsell' ? 'Add on' : l.months > 1 ? l.months + ' mo' : 'One-time', C.term, y + 12, 8.5, 'F3');
      text(fmt.dateShortYear(l.sold_date), C.sold, y + 12, 8.5, 'F3');
      text(money(l.revenue), C.rev, y + 12, 8.5, 'F3', INK, true);
      text(l.kind === 'chargeback' ? 'Chargeback' : 'Lock ' + l.invoices + '/4', C.com, y + 12, 8.5, 'F4', l.kind === 'chargeback' ? RED : '#3E5A3A', true);
      text(money(l.amount), C.pay, y + 12, 8.5, 'F4', l.amount < 0 ? RED : INK, true);
      y += ROW; line(M, y, W - M, y, LINE, 0.4);
    }
    if (x.closeBonus) {
      text(x.closeBonus.isSave ? 'Save rate bonus' : 'Close rate bonus', C.cust, y + 12, 8.5, 'F4');
      text((x.closeBonus.isSave ? (x.closeBonus.rate == null ? 'No save rate (nothing from RevHawk)' : Math.round(x.closeBonus.rate * 100) + '% save rate') : x.closeBonus.rate == null ? 'No Close Rate (not in Plaibook)' : Math.round(x.closeBonus.rate * 100) + '% close rate') + ' -> ' + (x.closeBonus.tierPct == null ? '-' : x.closeBonus.tierPct + '%') + ' of subscription revenue', C.plan, y + 12, 8.5, 'F3', MUTED);
      text(money(x.closeBonus.subRev), C.rev, y + 12, 8.5, 'F3', INK, true);
      text(money(x.closeBonus.amount), C.pay, y + 12, 8.5, 'F4', INK, true);
      y += ROW; line(M, y, W - M, y, LINE, 0.4);
    }
    line(M, y, W - M, y, INK, 0.9);
    text('Backend pay', C.cust, y + 13, 9, 'F4'); text(money(x.backendPay), C.pay, y + 13, 9, 'F4', x.backendPay < 0 ? RED : INK, true);
    y += 19;
  }
  for (const [k, v] of x.extras) { line(M, y, W - M, y, LINE, 0.4); text(fit(k, 40), C.cust, y + 13, 9, 'F3'); text(money(v), C.pay, y + 13, 9, 'F3', Number(v) < 0 ? RED : INK, true); y += 19; }
  rect(M, y, W - 2 * M, 22, ACC);
  text('Total pay', C.cust, y + 15, 10, 'F4', '#FFFFFF'); text(money(x.total), C.pay, y + 15, 10, 'F4', '#FFFFFF', true);
  y += 34;
  const note = 'Commission = revenue x the rep\'s commission rate for that contract (renewals pay the flat renewal amount; Below Minimums pays half), then x the Passed Audit tier for the period (Sentricon, add-ons and renewals pay 100%). Backend (multi-year / renewal) pays at the backend lock, not on this stub.';
  const words = note.split(' '); let ln = '';
  for (const w of words) { if ((ln + ' ' + w).length > 150) { text(ln, M, y, 7.5, 'F1', MUTED); y += 11; ln = w; } else ln = ln ? ln + ' ' + w : w; }
  if (ln) text(ln, M, y, 7.5, 'F1', MUTED);
  text('RIDD Pest Control  •  generated ' + new Date().toLocaleDateString('en-US'), M, H - M + 12, 7, 'F3', MUTED);
  void GREEN;
  newPage();
  // Assemble: 1 catalog, 2 pages, 3-6 fonts, then a page + content per page.
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = pages.map((_, i) => (7 + i * 2) + ' 0 R').join(' ');
  objs[2] = '<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>';
  ['Helvetica', 'Helvetica-Bold', 'Courier', 'Courier-Bold'].forEach((f, i) => { objs[3 + i] = '<< /Type /Font /Subtype /Type1 /BaseFont /' + f + ' /Encoding /WinAnsiEncoding >>'; });
  pages.forEach((stream, i) => {
    const pid = 7 + i * 2, cid = pid + 1;
    objs[pid] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> /Contents ' + cid + ' 0 R >>';
    objs[cid] = '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream';
  });
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const off = [];
  for (let i = 1; i < objs.length; i++) { off[i] = out.length; out += i + ' 0 obj\n' + objs[i] + '\nendobj\n'; }
  const xref = out.length;
  out += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n' + off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}
function paystubPdfName(x, period) {
  return 'RIDD-paystub-' + String(x.prof.full_name || 'rep').replace(/[^A-Za-z0-9]+/g, '-') + '-' + String(period.label || '').replace(/[^A-Za-z0-9]+/g, '-') + '.pdf';
}
function downloadPaystubPdf(x, period, saleById) {
  const blob = new Blob([paystubPdfBytes(x, period, saleById)], { type: 'application/pdf' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = paystubPdfName(x, period);
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
// Slack each rep their stub as a PDF (per Isaac, Oct 15) — through /api/slack-paystub (admin-only; the bot
// token stays server-side). Reps without a Slack member ID, or whose type has Slack off, are skipped.
async function slackPaystubPdfs(stubs, period, saleById) {
  if (typeof DEMO !== 'undefined' && DEMO) return { sent: 0, skipped: stubs.length, failed: 0 };
  let sent = 0, skipped = 0, failed = 0; const errs = [];
  for (const x of stubs) {
    const sid = x.prof.slack_member_id || x.prof.slack_user_id;
    if (!sid || (typeof slackAllowedFor === 'function' && !slackAllowedFor(x.prof))) { skipped++; continue; }
    try {
      const bytes = paystubPdfBytes(x, period, saleById);
      let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      const res = await fetch('/api/slack-paystub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ((state.session && state.session.access_token) || '') },
        body: JSON.stringify({
          kind: 'paystub_upfront_pdf',
          recipients: [{ slack_user_id: sid, full_name: x.prof.full_name || '' }],
          payload: { text: '\u{1F4B8} Your pay stub for ' + period.label + ' — ' + fmt.usd(Math.round(x.total * 100) / 100) + ' across ' + x.lines.length + ' account' + (x.lines.length === 1 ? '' : 's') + '.' },
          file: { filename: paystubPdfName(x, period), title: 'Pay stub · ' + period.label, base64: btoa(bin) },
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.sent) sent++; else { failed++; errs.push((x.prof.full_name || 'rep') + ': ' + (Object.values(j.errors || {})[0] || j.error || ('HTTP ' + res.status))); }
    } catch (e) { failed++; errs.push((x.prof.full_name || 'rep') + ': ' + (e.message || e)); }
  }
  if (typeof logActivity === 'function') logActivity('slack_dm_sent', { new_status: 'paystub_upfront_pdf', detail: period.label + ' · ' + sent + ' sent · ' + skipped + ' without Slack · ' + failed + ' failed' + (errs.length ? ' — ' + errs.slice(0, 3).join('; ') : '') });
  return { sent, skipped, failed, errs };
}
// The pay stub card (per Isaac, Oct 15) — shared by Run payroll and the Office Staff Pay tab's live stub.
// opts: { label } replaces 'Pay stub · <period>' in the header; { note } adds a line under the footnote.
function payStubCard(x, period, saleById, opts = {}) {
  // opts.audit (per Isaac, Nov 23): an Audit column on every account row — the same status control as the audit
  // queue (statusSelect: admins / auditors edit, reps see the chip), so a sale can be passed right on the stub.
  const A = !!opts.audit && typeof statusSelect === 'function';
  const blank = () => A ? [el('td', {})] : [];
  const money = (v) => fmt.usd(Math.round((Number(v) || 0) * 100) / 100);
  const pct = (v) => v == null ? '\u2014' : Math.round(v * 100) + '%';
  const th = (t, right) => el('th', { class: 'px-2 py-1.5 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (t, right, extra) => el('td', { class: 'px-2 py-1.5 tabular-nums whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: extra || {} }, t);
  {
    const ownLines = x.lines.map(l => ({ l, s: saleById.get(l.sale_id) || {} }));
    return el('div', { class: 'card overflow-hidden', style: { breakInside: 'avoid' } },
      // Header bar — the same dark band the Pay tab's stub uses.
      el('div', { class: 'flex items-center justify-between px-4 py-2.5', style: { background: 'var(--text)', color: 'var(--card)' } },
        el('div', { class: 'flex items-center gap-2' }, avatarNode(x.prof.avatar_url, x.prof.initials, 'w-7 h-7 text-[10px]'),
          el('div', {}, el('div', { class: 'text-sm font-black uppercase tracking-wide' }, x.prof.full_name || 'Rep'),
            el('div', { class: 'text-[10px] uppercase tracking-widest', style: { opacity: '.7' } }, (opts.label || ('Pay stub · ' + period.label))))),
        el('div', { class: 'text-right' }, el('div', { class: 'text-[9px] uppercase tracking-widest', style: { opacity: '.7' } }, 'Total pay'),
          el('div', { class: 'text-xl font-black tabular-nums' }, money(x.total)))),
      // How it was earned, in one line.
      // Phone: two across, so "Tier pays" is not cut off at the card's edge (phone pass, Dec 11 2026). Same four figures.
      el('div', { class: 'grid', style: { gap: '0', gridTemplateColumns: 'repeat(' + (_stubPhone() ? 2 : 4) + ', minmax(0, 1fr))', borderBottom: '1px solid var(--border)' } },
        ...[['Accounts', String(x.lines.length)], ['Revenue', money(x.revenue)], ['Passed Audit %', pct(x.pct)], ['Tier pays', Math.round((x.mult || 1) * 100) + '%']].map(([k, v], i) =>
          el('div', { class: 'px-4 py-2', style: _stubPhone() ? { borderLeft: i % 2 ? '1px solid var(--border)' : '0', borderTop: i > 1 ? '1px solid var(--border)' : '0' } : { borderLeft: i ? '1px solid var(--border)' : '0' } },
            el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold text-muted-' }, k), el('div', { class: 'text-sm font-bold tabular-nums' }, v)))),
      el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs ph-stack' },
        el('thead', {}, el('tr', {}, th('Customer'), th('Plan'), th('Term'), th('Sold'), th('Revenue', 1), th('Commission', 1), th('× Tier', 1), th('Pay', 1), A ? th('Audit') : null)),
        el('tbody', {}, ...ownLines.map(({ l, s }) => el('tr', { class: 'border-t border-' },
          td(el('span', {}, el('span', { class: 'text-muted-' }, '#' + (l.customer_number || '')), ' ', l.customer || '')),
          td(el('span', { style: { fontSize: '12px' } }, saleServiceWithAddOns(s, (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, s.service_type_id) : '') || s.crm_subscription || '—', saleAddOnsFor(s), { size: '12px', weight: '600' })),
            (l.status === 'below_minimums' ? el('span', { class: 'text-[9px] font-bold ml-1.5', style: { color: '#A9441F' } }, 'BELOW MIN · HALF') : null)),
          td(s.sale_kind === 'upsell' ? 'Add on' : l.months > 1 ? l.months + ' mo' : 'One-time'),
          td(fmt.dateShortYear(l.sold_date)),
          td(money(l.revenue), 1),
          /* Rate column hidden on the stubs (per Isaac, Oct 15) — commission already reflects it */
          td(money(l.base), 1),
          td(Math.round((l.tier_mult || 1) * 100) + '%', 1, { color: 'var(--text-muted)' }),
          td(money(l.amount), 1, { fontWeight: '700' }),
          A ? td(statusSelect(l.sale_id)) : null)),
          el('tr', { class: 'border-t', style: { borderColor: 'var(--text)' } }, td('Sales pay', 0, { fontWeight: '700' }), td(''), td(''), td(''), td(money(x.revenue), 1), td(''), td(''), td(money(x.salesPay), 1, { fontWeight: '800' }), ...blank()),
          // Backend lock (per Isaac, Oct 15) — the decided Pending Backend Lock accounts in this run.
          ...((x.backendLines || []).length ? [
            el('tr', {}, el('td', { colspan: A ? '9' : '8', class: 'px-2 pt-3 pb-1 text-[9px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, 'Backend lock \u00b7 ' + x.backendLines.length + ' account' + (x.backendLines.length === 1 ? '' : 's'))),
            ...x.backendLines.map(l => { const sb = saleById.get(l.sale_id) || {}; return el('tr', { class: 'border-t border-', style: { background: typeof backendTint === 'function' ? backendTint(l.kind) : '' } },
              td(el('span', {}, el('span', { class: 'text-muted-' }, '#' + (l.customer_number || '')), ' ', l.customer || '')),
              td(el('span', { style: { fontSize: '12px' } }, saleServiceWithAddOns(sb, (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, sb.service_type_id) : '') || sb.crm_subscription || '\u2014', saleAddOnsFor(sb), { size: '12px', weight: '600' }))),
              td(sb.sale_kind === 'upsell' ? 'Add on' : l.months > 1 ? l.months + ' mo' : 'One-time'),
              td(fmt.dateShortYear(l.sold_date)),
              td(money(l.revenue), 1),
              td(l.kind === 'chargeback' ? 'Chargeback \u00b7 upfront back' + (l.est ? ' (est.)' : '') : 'Lock \u00b7 ' + l.invoices + '/' + (l.need || 4) + ' paid', 0, { color: l.kind === 'chargeback' ? '#DC2626' : '#3E5A3A', fontWeight: '700' }),
              td(''),
              td(money(l.amount), 1, { fontWeight: '700', color: l.amount < 0 ? '#DC2626' : 'var(--text)' }), ...blank()); }),
            x.closeBonus ? el('tr', { class: 'border-t border-' },
              td(el('div', {}, el('div', { style: { fontWeight: '700' } }, x.closeBonus.isSave ? 'Save rate bonus' : 'Close rate bonus'),
                el('div', { class: 'text-[10px]', style: { color: 'var(--text-muted)', whiteSpace: 'normal' } }, (x.closeBonus.isSave ? (x.closeBonus.rate == null ? 'No save rate (nothing from RevHawk)' : Math.round(x.closeBonus.rate * 100) + '% save rate \u00b7 RevHawk') : x.closeBonus.rate == null ? 'No Close Rate (no Plaibook seat)' : Math.round(x.closeBonus.rate * 100) + '% close rate \u00b7 Plaibook') + ' \u2192 ' + (x.closeBonus.tierPct == null ? '\u2014' : x.closeBonus.tierPct + '%') + ' of locked subscription revenue'))),
              td(''), td(''), td(''), td(money(x.closeBonus.subRev), 1), td(''), td(''), td(money(x.closeBonus.amount), 1, { fontWeight: '700' }), ...blank()) : null,
            el('tr', { class: 'border-t', style: { borderColor: 'var(--text)' } }, td('Backend pay', 0, { fontWeight: '700' }), td(''), td(''), td(''), td(''), td(''), td(''), td(money(x.backendPay), 1, { fontWeight: '800', color: x.backendPay < 0 ? '#DC2626' : 'var(--text)' }), ...blank()),
          ] : []),
          ...x.extras.map(([k, v]) => el('tr', { class: 'border-t border-' }, td(k), td(''), td(''), td(''), td(''), td(''), td(''), td(money(v), 1), ...blank())),
          el('tr', { style: { background: 'var(--accent)', color: 'var(--accent-text)' } }, td('Total pay', 0, { fontWeight: '800' }), td(''), td(''), td(''), td(''), td(''), td(''), td(money(x.total), 1, { fontWeight: '800' }), ...blank())))),
      el('div', { class: 'px-4 py-2 text-[10px] text-muted-' },
        'Commission = revenue × the rep’s commission rate for that contract (renewals pay the flat renewal amount; Below Minimums pays half), then × the Passed Audit tier for the period (Sentricon, add-ons and renewals pay 100%). Backend (multi-year / renewal) pays at the backend lock, not on this stub.'),
      opts.note ? el('div', { class: 'px-4 pb-2 text-[10px]', style: { color: 'var(--text-subtle)' } }, opts.note) : null);
  }
}
function openPayrollRun(rows, opts = {}) {
  const today = new Date();
  const period = getPayPeriods(today.getFullYear()).find(p => p.id === currentPayPeriodId(today.getFullYear())) || getPayPeriods(today.getFullYear())[0];
  const sales0 = payrollRunCandidates(rows);
  // Renewal gate (per Isaac, Dec 14 2026): a sale that looks like a renewal but is under another source would pay the
  // full percentage where a renewal pays the flat amount. It is held out of the run until the source is fixed in
  // FieldRoutes or an admin clears it. The check reads the FieldRoutes snapshot; until that is loaded the run is locked.
  const _ren = typeof renewalPaidAsNew === 'function' ? renewalPaidAsNew() : { ready: true, ids: new Set(), why: new Map() };
  const renHeld = sales0.filter(s => s.crm_subscription_id && _ren.ids.has(String(s.crm_subscription_id)) && (typeof isRenewalSource !== 'function' || !isRenewalSource(s)));
  // Changed-after-sale hold (per Isaac, Dec 15 2026: "they should be held out of pay runs until they are audited"):
  // an unpaid Office Staff sale whose plan was altered after its agreement was signed, with nothing signed since,
  // stays out of the run until an admin or auditor puts their name on it. Locked until the change log has been read.
  const _chg = typeof saleChgHeld === 'function' ? saleChgHeld() : { ready: true, state: 'ok', bySale: new Map() };
  const chgHeld = sales0.filter(s => !renHeld.includes(s) && _chg.bySale.has(String(s.id)));
  const sales = (renHeld.length || chgHeld.length) ? sales0.filter(s => !renHeld.includes(s) && !chgHeld.includes(s)) : sales0;
  const noRepHeld = (rows || []).filter(s => (s.audit_status === 'serviced' || s.audit_status === 'below_minimums') && !s.payroll_processed_at && !s.rep_id);
  const held = [...noRepHeld, ...renHeld, ...chgHeld];
  // Quarterly backend (per Isaac, Oct 15): tick to add the decided Pending Backend Lock accounts to this run.
  // Monthly from Feb 2027 (per Isaac, Nov 23): the box carries every account decided (Lock / Chargeback) BEFORE this
  // month began — last month's locks plus any straggler — and anything that locked this month waits for next month's.
  const _monthly = typeof backendIsMonthly === 'function' && today.toISOString().slice(0, 10) >= BACKEND_MONTHLY_FIRST_RUN;
  const _bm = _monthly ? backendRunMonth(today) : null;
  const _decidedBefore = (s) => !_monthly || String(s.audit_2_at || '').slice(0, 10) < _bm.end;
  const backendWaitingThisMonth = (opts.backend || []).filter(s => s.rep_id && !_decidedBefore(s)).length;
  const backendAll = (opts.backend || []).filter(s => s.rep_id && _decidedBefore(s));
  const incB = !!opts.includeBackend && backendAll.length > 0;
  // Chargebacks recoup what was actually paid upfront: read it off the stored upfront pay runs once, then re-open.
  if (incB && !opts._recoupLoaded && backendAll.some(s => s.lock_status === 'chargeback') && typeof supabase !== 'undefined' && supabase && !(typeof DEMO !== 'undefined' && DEMO)) {
    const cbIds = new Set(backendAll.filter(s => s.lock_status === 'chargeback').map(s => String(s.id)));
    const reps = [...new Set(backendAll.filter(s => s.lock_status === 'chargeback').map(s => s.rep_id))];
    Promise.resolve(supabase.from('pay_runs').select('rep_id, kind, inputs').eq('kind', 'upfront').in('rep_id', reps)).then(({ data }) => {
      const paid = new Map();
      for (const r of (data || [])) for (const l of ((r.inputs && r.inputs.lines) || [])) if (cbIds.has(String(l.sale_id)) && l.amount != null) paid.set(String(l.sale_id), Number(l.amount));
      backendAll.forEach(s => { if (paid.has(String(s.id))) s._recoup = paid.get(String(s.id)); });
      openPayrollRun(rows, Object.assign({}, opts, { _recoupLoaded: true }));
    }).catch(() => openPayrollRun(rows, Object.assign({}, opts, { _recoupLoaded: true })));
    return;
  }
  const backendSales = incB ? backendAll : [];
  const byRep = new Map(); sales.forEach(s => { if (!byRep.has(s.rep_id)) byRep.set(s.rep_id, []); byRep.get(s.rep_id).push(s); });
  const bByRep = new Map(); backendSales.forEach(s => { if (!bByRep.has(s.rep_id)) bByRep.set(s.rep_id, []); bByRep.get(s.rep_id).push(s); if (!byRep.has(s.rep_id)) byRep.set(s.rep_id, []); });
  const stubs = [...byRep.entries()].map(([rid, list]) => payrollRunStub(rid, list, period, bByRep.get(rid) || [])).sort((a, b) => b.total - a.total);
  const grand = stubs.reduce((a, x) => a + x.total, 0);
  const saleById = new Map([...sales, ...backendSales].map(s => [s.id, s]));
  const nLock = backendAll.filter(s => s.lock_status === 'lock').length, nCb = backendAll.length - nLock;
  const backendToggle = backendAll.length ? el('label', { class: 'card flex items-center gap-3 px-4 py-3 cursor-pointer text-sm' },
    el('input', { type: 'checkbox', checked: incB, style: { width: '18px', height: '18px', accentColor: 'var(--accent)' },
      onchange: () => { back.remove(); openPayrollRun(rows, Object.assign({}, opts, { includeBackend: !incB })); } }),
    el('div', {}, el('div', { class: 'font-bold' }, _monthly ? 'Include monthly backend · ' + _bm.label + (backendWaitingThisMonth ? ' (' + backendWaitingThisMonth + ' locked this month wait for next month)' : '') : 'Include Pending Backend Lock (quarterly backend)'),
      el('div', { class: 'text-[11px] text-muted-' }, nLock + ' locked (4 paid invoices) \u00b7 ' + nCb + ' chargeback' + (nCb === 1 ? '' : 's') + ' \u2014 Lock pays the account\u2019s backend (multi-year / renewal; $0 on 12-month plans), Chargeback takes back the upfront commission paid on it. Confirm moves Locks to History and Chargebacks to Archived. Accounts still waiting on invoices stay put.'))) : null;
  const money = (v) => fmt.usd(Math.round((Number(v) || 0) * 100) / 100);
  const pct = (v) => v == null ? '—' : Math.round(v * 100) + '%';
  const back = el('div', { style: { position: 'fixed', inset: '0', zIndex: '9000', background: 'var(--bg)', overflowY: 'auto' } });
  const close = () => back.remove();
  const th = (t, right) => el('th', { class: 'px-2 py-1.5 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (t, right, extra) => el('td', { class: 'px-2 py-1.5 tabular-nums whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: extra || {} }, t);
  const stubCard = (x) => payStubCard(x, period, saleById);
  let busy = false;
  const confirmBtn = el('button', { class: 'rounded-lg px-4 py-2 text-sm font-bold transition hover:brightness-95', style: { background: 'var(--accent)', color: 'var(--accent-text)' },
    disabled: !sales.length && !backendSales.length,
    onclick: async () => {
      if (busy || (!sales.length && !backendSales.length)) return; busy = true; confirmBtn.textContent = 'Running…';
      try {
        await confirmPayrollRun(sales, period, backendSales, (rows || []).filter(s => s.audit_status === 'not_payable' && !s.payroll_processed_at && !s.payroll_skipped_at));
        close();
        // Pay stubs to Slack as PDFs (per Isaac, Oct 15), built from the numbers that were just confirmed.
        const r = await slackPaystubPdfs(stubs, period, saleById);
        if (r.sent || r.failed) toast('Pay stubs Slacked: ' + r.sent + (r.skipped ? ' · ' + r.skipped + ' without Slack' : '') + (r.failed ? ' · ' + r.failed + ' failed' : ''), r.failed ? 'warn' : 'success');
        else if (r.skipped) toast('Pay stubs not Slacked — ' + r.skipped + ' rep' + (r.skipped === 1 ? '' : 's') + ' without a Slack member ID', 'warn');
      } catch (e) { busy = false; confirmBtn.textContent = 'Confirm payroll'; toast(e.message || 'Payroll failed', 'error'); }
    } }, 'Confirm payroll');
  const renNote = !_ren.ready
    ? el('div', { class: 'card px-4 py-2.5 text-xs font-bold', 'data-payrun-rengate': 'loading', style: { borderColor: '#DC2626', color: '#DC2626' } }, 'The renewal check is still loading, so payroll is locked. Close this and open it again in a moment.')
    : renHeld.length ? el('div', { class: 'card px-4 py-2.5 text-xs flex flex-col gap-1.5', 'data-payrun-rengate': String(renHeld.length), style: { borderColor: '#DC2626' } },
        el('div', { class: 'font-bold', style: { color: '#DC2626' } }, renHeld.length + ' sale' + (renHeld.length === 1 ? '' : 's') + ' held: looks like a renewal under a non-Renewal source'),
        ...renHeld.map(s => el('div', { class: 'flex items-center gap-2 flex-wrap' },
          el('span', { class: 'flex-1 min-w-0', style: { overflowWrap: 'anywhere' } }, _ren.why.get(String(s.crm_subscription_id)) || ('Customer #' + (s.customer_number || ''))),
          isAdminRole(state.profile?.role) ? el('button', { class: 'text-[11px] font-bold whitespace-nowrap', style: { color: 'var(--accent)' }, 'data-payrun-renok': String(s.crm_subscription_id),
            onclick: () => { if (typeof renewalOkAdd === 'function') renewalOkAdd(s.crm_subscription_id); back.remove(); openPayrollRun(rows, opts); } }, 'It is a new sale \u2192') : null))) : null;
  const _chgRed = { borderColor: '#DC2626', color: '#DC2626' };
  const chgNote = _chg.state === 'loading' ? el('div', { class: 'card px-4 py-2.5 text-xs font-bold', 'data-payrun-chggate': 'loading', style: _chgRed }, 'The changed-after-sale check is still loading, so payroll is locked. Close this and open it again in a moment.')
    : _chg.state === 'error' ? el('div', { class: 'card px-4 py-2.5 text-xs font-bold', 'data-payrun-chggate': 'error', style: _chgRed }, 'The FieldRoutes change log could not be read, so the changed-after-sale check did not run and payroll is locked. Reload the app and open this again.')
    : _chg.state === 'missing' ? el('div', { class: 'card px-4 py-2.5 text-xs font-bold', 'data-payrun-chggate': 'missing', style: { borderColor: '#A9441F', color: '#A9441F' } }, 'The changed-after-sale check has no change log yet (the RevHawk sync builds it every 6 hours), so no sale is held for it in this run.')
    : chgHeld.length ? el('div', { class: 'card px-4 py-2.5 text-xs flex flex-col gap-1.5', 'data-payrun-chggate': String(chgHeld.length), style: { borderColor: '#DC2626' } },
        el('div', { class: 'font-bold', style: { color: '#DC2626' } }, chgHeld.length + ' sale' + (chgHeld.length === 1 ? '' : 's') + ' held: altered after the agreement was signed, not audited yet' + (_chg.at ? ' (change log as of ' + String(_chg.at).slice(0, 16).replace('T', ' ') + ' UTC)' : '')),
        ...chgHeld.map(s => { const h = _chg.bySale.get(String(s.id));
          return el('div', { class: 'flex items-center gap-2 flex-wrap' },
            el('span', { class: 'flex-1 min-w-0', style: { overflowWrap: 'anywhere' } }, 'Customer #' + (h.x.cust || s.customer_number || '') + ' \u00b7 sub ' + h.x.sid + ' \u00b7 ' + h.x.changes.map(saleChgLine).join('; ') + ' \u00b7 agreement signed ' + h.x.signed),
            saleChgPick(h.rvId, () => { back.remove(); openPayrollRun(rows, opts); })); })) : null;
  const heldNote = noRepHeld.length ? el('div', { class: 'card px-4 py-2.5 text-xs', style: { borderColor: '#A9441F' } }, noRepHeld.length + ' commissionable sale' + (noRepHeld.length === 1 ? '' : 's') + ' held: the FieldRoutes seller has no app account yet. They pay on the next run once the account is linked. ' + (() => { const m = new Map(); for (const x of held) { const raw = String(x.crm_seller_name || '').trim(), n = raw.includes(',') ? raw.split(',').map(t => t.trim()).reverse().join(' ') : (raw || 'No seller in FieldRoutes'); m.set(n, (m.get(n) || 0) + 1); } return 'Sellers: ' + [...m].sort((a, b) => b[1] - a[1]).map(([n, c]) => n + ' (' + c + ')').join(', ') + '.'; })()) : null;
  // ── The run as one page (per Isaac, Dec 14 2026, from RevHawk's pay-run screen: "I want to incorporate a similar view
  // for pay runs. You can essentially see all the sales commissionable by rep in a dropdown but it shows condensed
  // initially ... The only thing missing here is a mass approve button that checks off all commissions are being paid
  // and then in the top right there is also a run payroll button ... We need to also keep a history of the pay runs").
  // Every rep is one line (lines, amount, an Approved box); a click opens that rep's stub, the same card as before.
  // Approve all ticks every rep. Run payroll (top right) is the old Confirm payroll and does exactly what it did; it
  // unlocks once every rep is approved. Under it, Payments lists every stored run (pay_runs), newest first. No amount
  // is computed here: the stubs are payrollRunStub's, the confirm is confirmPayrollRun's.
  const _apKey = period.start.getFullYear() + ':' + period.id;
  if (!state._payrunApproved || state._payrunApproved.key !== _apKey) state._payrunApproved = { key: _apKey, ids: {} };
  const AP = state._payrunApproved.ids;
  const notPayable = (rows || []).filter(s => s.audit_status === 'not_payable' && !s.payroll_processed_at && !s.payroll_skipped_at);
  const nLines = stubs.reduce((a, x) => a + x.lines.length + x.backendLines.length, 0);
  const allOk = () => _ren.ready && _chg.ready && stubs.length > 0 && stubs.every(x => AP[x.prof.id]);
  confirmBtn.textContent = 'Run payroll'; confirmBtn.setAttribute('data-payrun-run', '1');
  const _confirmClick = confirmBtn.onclick;
  confirmBtn.onclick = async (e) => { if (!allOk()) { toast('Approve every rep first', 'warn'); return; } await _confirmClick.call(confirmBtn, e); if (!busy) confirmBtn.textContent = 'Run payroll'; };
  const body = el('div', { class: 'flex flex-col gap-4', 'data-payrun': '1' });
  const saleList = (list, who) => el('div', { class: 'card overflow-hidden' }, el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
    el('thead', {}, el('tr', {}, th('Customer #'), th('Customer'), th(who), th('Sold'), th('Revenue', true))),
    el('tbody', {}, ...list.map(s => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, td(String(s.customer_number || '—')), td(s.customer_name || '—'),
      td(who === 'Seller in FieldRoutes' ? (String(s.crm_seller_name || '').trim() || 'No seller') : (((state.allProfiles || []).find(p => p.id === s.rep_id) || {}).full_name || '—')), td(s.sold_date || '—'), td(money(s.revenue_amount), true)))))));
  const repRow = (x) => { const id = x.prof.id, open = state._payrunOpen === id, ok = !!AP[id];
    const bits = [x.lines.length + ' commission' + (x.lines.length === 1 ? '' : 's')]; if (x.backendLines.length) bits.push(x.backendLines.length + ' backend'); if (x.extras.length) bits.push(x.extras.length + ' other pay');
    return el('div', { 'data-payrun-rep': id, style: { borderTop: '1px solid var(--border)' } },
      el('div', { class: 'flex items-center gap-3 px-4 py-3' },
        el('button', { type: 'button', 'aria-expanded': open ? 'true' : 'false', class: 'flex items-center gap-2 flex-1 min-w-0 text-left', style: { background: 'transparent', border: '0', cursor: 'pointer', color: 'var(--text)' }, onclick: () => { state._payrunOpen = open ? null : id; draw(); } },
          el('span', { 'aria-hidden': 'true', class: 'text-[11px] text-muted-', style: { width: '12px' } }, open ? '▾' : '▸'),
          el('span', { class: 'text-sm font-bold truncate' }, x.prof.full_name || 'Rep'), el('span', { class: 'text-[11px] text-muted- truncate' }, bits.join(' · '))),
        el('span', { class: 'text-sm font-black tabular-nums whitespace-nowrap' }, money(x.total)),
        el('label', { class: 'flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap', style: { color: ok ? 'var(--ok)' : 'var(--text-muted)' } },
          el('input', { type: 'checkbox', 'data-payrun-ok': id, checked: ok, style: { width: '16px', height: '16px', accentColor: 'var(--ok)' }, onchange: (e) => { if (e.target.checked) AP[id] = true; else delete AP[id]; draw(); } }), 'Approved')),
      open ? el('div', { class: 'px-4 pb-4 flex flex-col gap-2' },
        el('div', {}, el('button', { type: 'button', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => downloadPaystubPdf(x, period, saleById) }, 'Download PDF')),
        stubCard(x)) : null); };
  function draw() {
    const tab = ['ready', 'hold', 'np'].includes(state._payrunTab) ? state._payrunTab : 'all', done = stubs.filter(x => AP[x.prof.id]).length, ok = allOk();
    confirmBtn.disabled = busy || (!sales.length && !backendSales.length) || !ok; confirmBtn.style.opacity = confirmBtn.disabled ? '.5' : '1';
    confirmBtn.title = ok ? 'Stamps these accounts paid for ' + period.label + ' and saves the run' : 'Approve every rep first';
    const chip = (k, label, n) => el('button', { type: 'button', 'data-payrun-tab': k, 'aria-pressed': tab === k ? 'true' : 'false', class: 'px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap rounded-lg',
      style: tab === k ? { background: 'var(--text)', color: 'var(--bg, #fff)' } : { color: 'var(--text-muted)' }, onclick: () => { state._payrunTab = k; draw(); } }, label + ' ' + n);
    body.replaceChildren(...[   /* a null child would print as the word null */
      el('div', { class: 'card px-5 py-4 flex items-center gap-x-6 gap-y-3 flex-wrap', 'data-payrun-sum': '1' },
        el('div', {}, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, 'To pay'), el('div', { class: 'font-display tabular-nums', style: { fontSize: '30px', lineHeight: '1.1' } }, money(grand))),
        el('div', {}, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, 'Reps approved'), el('div', { class: 'text-sm font-black tabular-nums', 'data-payrun-done': '1', style: { color: ok ? 'var(--ok)' : 'var(--text)' } }, done + ' of ' + stubs.length)),
        el('div', { class: 'text-xs text-muted-' }, nLines + ' commission' + (nLines === 1 ? '' : 's') + (held.length ? ' · ' + held.length + ' on hold' : '') + (notPayable.length ? ' · ' + notPayable.length + ' not payable' : '')),
        el('span', { class: 'flex-1' }),
        stubs.length ? el('button', { type: 'button', 'data-payrun-all': '1', class: 'rounded-lg border px-3 py-2 text-sm font-bold', style: { borderColor: ok ? 'var(--border-2)' : 'var(--ok)', color: ok ? 'var(--text-muted)' : 'var(--ok)' },
          onclick: () => { if (ok) stubs.forEach(x => { delete AP[x.prof.id]; }); else stubs.forEach(x => { AP[x.prof.id] = true; }); draw(); } }, ok ? 'Clear approvals' : 'Approve all') : null),
      backendToggle,
      el('div', { class: 'inline-flex items-center gap-1 flex-wrap self-start rounded-xl border p-1', style: { borderColor: 'var(--border-2)' } }, chip('all', 'All', nLines + held.length + notPayable.length), chip('ready', 'Ready to pay', nLines), chip('hold', 'On hold', held.length), chip('np', 'Not payable', notPayable.length)),
      (tab === 'all' || tab === 'hold') && heldNote ? heldNote : null,
      renNote, chgNote,
      tab === 'hold' ? (held.length ? saleList(held, 'Seller in FieldRoutes / renewal or change check') : el('div', { class: 'card p-6 text-center text-xs text-muted-' }, 'Nothing on hold.')) : null,
      tab === 'np' ? (notPayable.length ? saleList(notPayable, 'Rep') : el('div', { class: 'card p-6 text-center text-xs text-muted-' }, 'Nothing marked Not Payable.')) : null,
      tab === 'all' || tab === 'ready' ? (stubs.length ? el('div', { class: 'card overflow-hidden' },
        el('div', { class: 'flex items-center gap-3 px-4 py-2 text-[10px] uppercase tracking-widest font-semibold text-muted-', style: { background: 'var(--card-2)' } }, el('span', { class: 'flex-1' }, 'Rep'), el('span', {}, 'Amount'), el('span', { style: { width: '84px', textAlign: 'right' } }, 'Approved')),
        ...stubs.map(repRow),
        el('div', { class: 'flex items-center gap-3 px-4 py-3', style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } }, el('span', { class: 'flex-1 text-sm font-black' }, 'Total · ' + stubs.length + ' rep' + (stubs.length === 1 ? '' : 's') + ' · ' + nLines + ' commission' + (nLines === 1 ? '' : 's')), el('span', { class: 'text-sm font-black tabular-nums' }, money(grand)), el('span', { style: { width: '84px' } })))
        : el('div', { class: 'card p-10 text-center text-sm text-muted-' }, 'Nothing commissionable yet — approve sales (Commissionable) on Upfront Sales first.')) : null,
      el('div', { class: 'text-[11px] text-muted-' }, 'Run payroll stamps these accounts paid for ' + period.label + ', saves a snapshot of every number above and Slacks each rep their stub as a PDF. One-time services then move to History; every other account moves to Pending Backend Lock and locks after 4 paid invoices.'),
      payRunHistoryCard(draw)].filter(Boolean));
  }
  back.append(el('div', { class: 'max-w-5xl mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5' },
    el('div', { class: 'flex items-start justify-between gap-4 flex-wrap' },
      el('div', {}, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, 'Office Staff · pay run'),
        el('h2', { class: 'text-2xl font-black' }, period.label)),
      el('div', { class: 'flex items-center gap-2' },
        el('button', { class: 'rounded-lg border px-4 py-2 text-sm font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: close }, 'Close'), confirmBtn)),
    body));
  draw();
  document.body.append(back);
}
// ── Payments: every stored pay run, newest first (per Isaac, Dec 14 2026: "We need to also keep a history of the pay
// runs that happen as well"). Runs were already being saved one row per rep (pay_runs: recordPayRun); this reads them
// back and shows one line per run: the day, the period, upfront or backend, how many reps and commissions, who ran it
// and the amount, with the reps under it and a CSV of every line. Read only. Amount = what the run stored: an upfront
// run's total (commissions + other pay), a backend run's backend pay (close-rate bonus included).
function payRunHistoryCard(redraw) {
  const demo = typeof DEMO !== 'undefined' && DEMO, H = state._payRunHist;
  if (!H && !demo && typeof supabase !== 'undefined' && supabase) { state._payRunHist = { loading: true, rows: [] };
    Promise.resolve(supabase.from('pay_runs').select('id, rep_id, pay_year, period_id, period_label, kind, totals, sale_ids, run_by, run_at').order('run_at', { ascending: false }).limit(1500))
      .then(({ data, error }) => { state._payRunHist = { rows: data || [], error: error ? error.message : '' }; if (typeof redraw === 'function') redraw(); })
      .catch((e) => { state._payRunHist = { rows: [], error: (e && e.message) || 'could not load' }; if (typeof redraw === 'function') redraw(); }); }
  const S = state._payRunHist || { rows: [] }, money = (v) => fmt.usd(Math.round((Number(v) || 0) * 100) / 100);
  const amt = (r) => { const t = r.totals || {}; return r.kind === 'backend' ? Number(t.backend_pay) || 0 : Number(t.total != null ? t.total : t.sales_pay) || 0; };
  const nameOf = (id) => ((state.allProfiles || []).find(p => p.id === id) || {}).full_name || '—';
  const runs = new Map();
  for (const r of S.rows) { const day = String(r.run_at || '').slice(0, 10), k = [day, r.pay_year, r.period_id, r.kind, r.run_by || ''].join('|');
    if (!runs.has(k)) runs.set(k, { k, day, label: r.period_label || ('Period ' + r.period_id), kind: r.kind, by: r.run_by, rows: [] }); runs.get(k).rows.push(r); }
  const list = [...runs.values()];
  const csv = async (R) => { try {
    const { data, error } = await supabase.from('pay_runs').select('rep_id, kind, totals, inputs').in('id', R.rows.map(r => r.id)); if (error) throw error;
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', out = [['Rep', 'Kind', 'Customer #', 'Sold', 'Contract', 'Revenue', 'Amount'].map(q).join(',')];
    for (const r of (data || [])) { const I = r.inputs || {}, ls = r.kind === 'backend' ? (I.backend_lines || []) : (I.lines || []);
      for (const l of ls) out.push([nameOf(r.rep_id), r.kind === 'backend' ? (l.kind || 'backend') : 'upfront', l.customer_number, l.sold_date, l.contract || (l.months ? l.months + ' mo' : ''), l.revenue, l.amount].map(q).join(','));
      if (r.kind === 'backend' && I.close_rate_bonus && I.close_rate_bonus.amount) out.push([nameOf(r.rep_id), 'close-rate bonus', '', '', '', I.close_rate_bonus.subRev, I.close_rate_bonus.amount].map(q).join(','));
      for (const x of ((r.totals && r.totals.extras) || [])) out.push([nameOf(r.rep_id), 'other pay: ' + x[0], '', '', '', '', x[1]].map(q).join(',')); }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/csv' })); a.download = 'pay-run-' + R.day + '-' + R.kind + '.csv'; document.body.append(a); a.click(); a.remove();
  } catch (e) { if (typeof toast === 'function') toast('Could not download that run (' + ((e && e.message) || 'error') + ')', 'error'); } };
  const th = (t, right) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (t, right, bold) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap ' + (right ? 'text-right' : 'text-left') + (bold ? ' font-bold' : '') }, t);
  const row = (R) => { const open = state._payRunHistOpen === R.k, total = R.rows.reduce((a, r) => a + amt(r), 0), n = R.rows.reduce((a, r) => a + ((r.sale_ids || []).length), 0);
    const out = [el('tr', { 'data-payrun-hist': R.k, class: 'border-t cursor-pointer', style: { borderColor: 'var(--border)' }, onclick: () => { state._payRunHistOpen = open ? null : R.k; if (typeof redraw === 'function') redraw(); } },
      td((open ? '▾ ' : '▸ ') + new Date(R.day + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), false, true), td(R.label), td(R.kind === 'backend' ? 'Backend' : 'Upfront'),
      td(String(R.rows.length), true), td(String(n), true), td(nameOf(R.by)), td(money(total), true, true),
      el('td', { class: 'px-3 py-2 text-right' }, el('button', { type: 'button', title: 'Download every line in this run', class: 'rounded-lg border px-2 py-0.5 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: (e) => { e.stopPropagation(); csv(R); } }, 'CSV')))];
    if (open) for (const r of R.rows.slice().sort((a, b) => amt(b) - amt(a))) out.push(el('tr', { style: { background: 'var(--card-2)' } }, td(''), el('td', { class: 'px-3 py-1.5 text-xs', colspan: '3' }, nameOf(r.rep_id)), td(String((r.sale_ids || []).length), true), td(''), td(money(amt(r)), true), td('')));
    return out; };
  return el('div', { class: 'flex flex-col gap-2', 'data-payrun-history': '1' },
    el('div', { class: 'text-sm font-bold' }, 'Payments'),
    S.loading ? el('div', { class: 'card p-5 text-center text-xs text-muted-' }, 'Loading pay runs…')
      : S.error ? el('div', { class: 'card p-5 text-center text-xs', style: { color: 'var(--warn)' } }, 'Pay runs did not load (' + S.error + ').')
      : !list.length ? el('div', { class: 'card p-5 text-center text-xs text-muted-' }, demo ? 'Pay runs are not stored in demo mode.' : 'No pay runs saved yet.')
      : el('div', { class: 'card overflow-hidden' }, el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
          el('thead', {}, el('tr', {}, th('Paid on'), th('Period'), th('Kind'), th('Reps', true), th('Commissions', true), th('Run by'), th('Amount', true), th(''))),
          el('tbody', {}, ...list.flatMap(row))))));
}
async function confirmPayrollRun(sales, period, backendSales, skipped) {
  if (typeof DEMO !== 'undefined' && DEMO) { toast('Demo mode — payroll not written', 'warn'); return; }
  const now = new Date().toISOString();
  backendSales = backendSales || [];
  // Double-pay guard (outside audit, Dec 17 2026): the lists above come from this browser's copy of the sales. Re-read
  // the live rows first and refuse the whole run if any account was already paid by another run since this screen
  // loaded (two admins, a double click, a stale tab). Nothing is written until every account checks out.
  {
    const chk = async (list, col) => {
      if (!list.length) return;
      const { data, error } = await supabase.from('sales').select('id, ' + col).in('id', list.map(x => x.id));
      if (error) throw new Error('Could not re-check the accounts before paying (' + error.message + ') — nothing was paid');
      const paid = (data || []).filter(r => r[col]);
      if (paid.length) throw new Error(paid.length + ' account' + (paid.length === 1 ? ' was' : 's were') + ' already paid by another run — nothing was paid. Refresh and open the run again.');
    };
    await chk(sales, 'payroll_processed_at');
    await chk(backendSales, 'backend_payroll_processed_at');
  }
  // One-transaction path (db/migrations/20261217_confirm_payroll_run.sql): stamps + pay_runs snapshots all succeed or none do.
  // Until that migration is applied the function is missing and the older step-by-step path below runs instead.
  {
    const mk = (map, fn) => [...map.entries()].map(([rid, list]) => fn(rid, list));
    const grp = (rows) => { const m = new Map(); rows.forEach(x => { if (!m.has(x.rep_id)) m.set(x.rep_id, []); m.get(x.rep_id).push(x); }); return m; };
    const upPayload = mk(grp(sales), (rid, list) => { const st = payrollRunStub(rid, list, period);
      return { rep_id: rid, sale_ids: list.map(x => x.id), totals: { sales_pay: Math.round(st.salesPay * 100) / 100, total: Math.round(st.total * 100) / 100, accounts: list.length, revenue: Math.round(st.revenue * 100) / 100, extras: st.extras },
        inputs: isPayInputsSnapshot(rid, st.prof, { lines: st.lines, upfront_pct: st.pct, upfront_mult: st.mult, source: 'sales_tab_run' }) }; });
    const bkPayload = mk(grp(backendSales), (rid, list) => { const st = payrollRunStub(rid, [], period, list);
      return { rep_id: rid, sale_ids: list.map(x => x.id), totals: { backend_pay: Math.round(st.backendPay * 100) / 100, close_rate_bonus: st.closeBonus ? st.closeBonus.amount : 0, locked: list.filter(x => x.lock_status === 'lock').length, chargebacks: list.filter(x => x.lock_status === 'chargeback').length, accounts: list.length },
        inputs: isPayInputsSnapshot(rid, st.prof, { backend_lines: st.backendLines, close_rate_bonus: st.closeBonus, source: 'sales_tab_run' }) }; });
    const oneTimeIds = sales.filter(x => x.sale_kind !== 'upsell' && ((typeof isPifPay === 'function' ? isPifPay(x) : !!x.paid_in_full) || !(Number(x.contract_months) > 0) || /^one[\s-]*time\b/i.test(String(x.crm_subscription || '')))).map(x => x.id);
    const { error: er } = await supabase.rpc('confirm_payroll_run', { p_period_id: Number(period.id), p_pay_year: Number(state.payYear) || (period.start ? period.start.getFullYear() : new Date().getFullYear()), p_period_label: period.label,
      p_upfront: upPayload, p_backend: bkPayload, p_one_time: oneTimeIds, p_skipped: (skipped || []).map(x => x.id) });
    if (!er) {
      if (typeof logActivity === 'function') { if (backendSales.length) logActivity('backend_payroll_processed', { detail: period.label + ' · ' + backendSales.length + ' accounts (atomic run)' }); if (sales.length) logActivity('payroll_processed', { detail: period.label + ' · ' + sales.length + ' accounts (atomic run)' }); }
      state._payRunHist = null; state._payRuns = {};
      toast('Payroll confirmed — ' + (sales.length + backendSales.length) + ' accounts', 'success');
      await refreshSalesData(); mountApp(); return;
    }
    if (!/confirm_payroll_run|PGRST202|42883|Could not find the function/i.test((er.code || '') + ' ' + (er.message || ''))) throw er;   // a real failure: nothing was written
  }
  // Not Payable accounts this run went past (per Isaac, Nov 7): stamped, so they move from Upfront to Archived.
  // Nothing is paid on them; if one recovers the pricing-floors job clears the stamp and it comes back to Upfront.
  if (skipped && skipped.length) {
    const { error: es } = await supabase.from('sales').update({ payroll_skipped_at: now }).in('id', skipped.map(s => s.id));
    if (es) toast('Not Payable accounts did not move to Archived (' + es.message + ' — run db/migrations/20261107_pricing_floors.sql?)', 'warn');
  }
  // Quarterly backend riding along (per Isaac, Oct 15): stamp the backend run — Locks graduate to History, Chargebacks to Archived.
  if (backendSales.length) {
    const bRep = new Map(); backendSales.forEach(s => { if (!bRep.has(s.rep_id)) bRep.set(s.rep_id, []); bRep.get(s.rep_id).push(s); });
    const bSnaps = [...bRep.entries()].map(([rid, list]) => { const st = payrollRunStub(rid, [], period, list); return [rid, list, { backend_pay: Math.round(st.backendPay * 100) / 100, close_rate_bonus: st.closeBonus ? st.closeBonus.amount : 0, locked: list.filter(x => x.lock_status === 'lock').length, chargebacks: list.filter(x => x.lock_status === 'chargeback').length, accounts: list.length },
      isPayInputsSnapshot(rid, st.prof, { backend_lines: st.backendLines, close_rate_bonus: st.closeBonus, source: 'sales_tab_run' })]; });
    const { data: bDone, error: eb } = await supabase.from('sales').update({ backend_payroll_processed_at: now, backend_payroll_period_id: period.id }).in('id', backendSales.map(s => s.id)).is('backend_payroll_processed_at', null).select('id');
    if (eb) throw eb;
    if ((bDone || []).length !== backendSales.length) toast('Backend: ' + (backendSales.length - (bDone || []).length) + ' account(s) were already stamped by another run — check Payments for a duplicate', 'error');
    for (const [rid, list, totals, inputs] of bSnaps) await recordPayRun('backend', rid, period, list, totals, inputs);
    if (typeof logActivity === 'function') logActivity('backend_payroll_processed', { detail: period.label + ' · ' + backendSales.length + ' accounts (Sales tab run)' });
  }
  if (!sales.length) { state._payRunHist = null; toast('Backend payroll confirmed — ' + backendSales.length + ' accounts', 'success'); await refreshSalesData(); mountApp(); return; }
  // Snapshot first (inputs read the rows before they flip).
  const byRep = new Map(); sales.forEach(s => { if (!byRep.has(s.rep_id)) byRep.set(s.rep_id, []); byRep.get(s.rep_id).push(s); });
  const snaps = [...byRep.entries()].map(([rid, list]) => { const st = payrollRunStub(rid, list, period); return [rid, list,
    { sales_pay: Math.round(st.salesPay * 100) / 100, total: Math.round(st.total * 100) / 100, accounts: list.length, revenue: Math.round(st.revenue * 100) / 100, extras: st.extras },
    isPayInputsSnapshot(rid, st.prof, { lines: st.lines, upfront_pct: st.pct, upfront_mult: st.mult, source: 'sales_tab_run' })]; });
  const ids = sales.map(s => s.id);
  const { data: upDone, error } = await supabase.from('sales').update({ staged_for_payroll: false, payroll_processed_at: now, payroll_period_id: period.id }).in('id', ids).is('payroll_processed_at', null).select('id');
  if (error) throw error;
  if ((upDone || []).length !== ids.length) toast((ids.length - (upDone || []).length) + ' account(s) were already paid by another run while this one ran — check Payments for a duplicate', 'error');
  // One-time services have no backend: straight to History. Add-ons and plans wait for 4 paid invoices.
  // The sync writes contract_months = agreement length || 12, so a one-time service with no agreement length arrives
  // as 12 months and waited on a backend it does not have. Its service name says one-time, so go by that too (from
  // the Dec 12 review; per Isaac, Dec 12 2026: "yeah one time services can just go straight to history").
  // Paid in full has no backend either (per Isaac, Dec 14 2026), so it goes straight to History the same way.
  const oneTime = sales.filter(s => s.sale_kind !== 'upsell' && ((typeof isPifPay === 'function' ? isPifPay(s) : !!s.paid_in_full) || !(Number(s.contract_months) > 0) || /^one[\s-]*time\b/i.test(String(s.crm_subscription || '')))).map(s => s.id);
  if (oneTime.length) {
    const { error: e2 } = await supabase.from('sales').update({ lock_status: 'lock', audit_2_at: now, backend_payroll_processed_at: now, backend_payroll_period_id: period.id }).in('id', oneTime);
    if (e2) toast('Paid, but one-time and paid-in-full accounts did not move to History (' + e2.message + ')', 'warn');
  }
  for (const [rid, list, totals, inputs] of snaps) await recordPayRun('upfront', rid, period, list, totals, inputs);
  // (Slack: the PDF pay stub goes out from openPayrollRun after this — no separate text DM.)
  if (typeof logActivity === 'function') logActivity('payroll_processed', { detail: period.label + ' · ' + sales.length + ' accounts (Sales tab run)' });
  state._payRunHist = null;   // Payments re-reads the stored runs next time the pay run opens
  toast('Payroll confirmed — ' + sales.length + ' accounts', 'success');
  await refreshSalesData(); mountApp();
}

function _stubPhone() { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } }
