// ┌─ src/82-reporting-overview.js ─────────────────────────────────────────────────────
// │ Reporting → Overview cards and charts.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
function reportingOverview() {
  const gate = reportingDataGate();
  if (gate) return gate;

  const scope = reportingScope();
  const { office, compareOffice, inCompare, scopeA, scopeB, officeLabel } = scope;
  // The chart data is the slow part of this tab (~370ms over the full book) and every re-render rebuilt it. It is
  // kept between renders only while the app-wide fingerprint is unchanged — the same one the view cache trusts
  // (_vcFp: every value in state, any saved setting, the calendar day) — so a data refresh, filter, rule or setting
  // change always rebuilds. (Nov 24 sweep.)
  const _fp = typeof _vcFp === 'function' ? (() => { try { return _vcFp('reporting'); } catch (e) { return null; } })() : null;
  const _cdM = reportingOverview._cd;
  // Also kept by the rows themselves (Dec 28 2026 speed sweep): the fingerprint changes on every toggle on the tab (the
  // branch table's view, a card's lens), so it rebuilt ~110 ms each click. reportingFilters / reportingScope now hand
  // back the same rows while nothing changed, so the rows + configs + save counter are a sound key.
  const _cdK = [scopeA, (state.reportingServiceConfig || []).map(c => c.service_name + ':' + (c.is_hidden ? 1 : 0) + ':' + (c.lifecycle || '') + ':' + (c.category || '')).join('|'), state.reportingCancelConfig, state.reportingSourceConfig, window._riddMutRev || 0, new Date().toDateString()];
  const dataA = (_fp && _cdM && _cdM.fp === _fp && _cdM.rows === scopeA.length && !inCompare) ? _cdM.data
    : inCompare ? perfT('ov:chartData', () => reportingChartData(scopeA, state.reportingServiceConfig || []))
    : refMemo('ov:chartDataA', _cdK, 600000, () => perfT('ov:chartData', () => reportingChartData(scopeA, state.reportingServiceConfig || [])));
  reportingOverview._cd = (_fp && !inCompare) ? { fp: _fp, rows: scopeA.length, data: dataA } : null;
  const dataB = inCompare ? reportingChartData(scopeB, state.reportingServiceConfig || []) : null;
  // Book cards read the whole active book today, like the branch table's Active ARR (per Isaac, Dec 28 2026: "why
  // doesnt the active arr by service not add up to active arr shouldnt those be the same?"). The date range narrows
  // rows to subs first serviced in it, so with a range on, Active ARR by Service read $24.2M (this year's sales) beside
  // the table's $37.9M. Point-in-time cards (Active ARR by service / office, Subscriptions Active, Receivables,
  // Sentricon Watch, Tenure · Active) take an undated pass over the same offices; flow cards (cancellations, sources,
  // agreement mix, one-time, tenure lifetime) keep following the range. Shares the branch table's cache for All Offices.
  const _ovDated = !!(scope.dateStart || scope.dateEnd);
  const _ovBookRows = _ovDated ? reportingFilterByOffice(scope.visible, office) : null;
  const dataBookA = !_ovDated || inCompare ? dataA
    : _ovBookRows === scope.visible ? refMemo('ov:brBook', [scope.visible, state.reportingServiceConfig, window._riddMutRev || 0], 600000, () => reportingChartData(scope.visible, state.reportingServiceConfig))
    : refMemo('ov:bookA', [scope.visible, office, String(state.reportingOffices || ''), state.reportingServiceConfig, window._riddMutRev || 0], 600000, () => reportingChartData(_ovBookRows, state.reportingServiceConfig || []));
  const _ovBookCard = (id) => ['rarr', 'rarrOffice', 'activesubs', 'aging', 'custDepth'].includes(id) || (id === 'tenure' && state._rtTenureView === 'active');
  const _ovData = (def) => _ovBookCard(def.id) ? dataBookA : dataA;
  const filterBar = reportingFilterBar(scope);

  // ── Stat tiles (single mode) or comparison table (compare mode) ─────
  const statTile = (label, value, sub) => el('div', { class: 'card p-4 flex-1', style: { minWidth: '180px' } },
    el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, label),
    el('div', { class: 'text-2xl font-bold mt-1 tabular-nums' }, value),
    sub && el('div', { class: 'text-[11px] text-muted- mt-1' }, sub),
  );

  // Comparison row — same label on both sides plus a "diff" column. The
  // diff is signed % change from A to B so the reader can see at a glance
  // which office is leading on each metric.
  const diffPct = (a, b) => {
    if (!a) return b ? '+∞' : '0%';
    const d = ((b - a) / a) * 100;
    return (d >= 0 ? '+' : '') + d.toFixed(1) + '%';
  };
  const diffColor = (a, b, higherIsBetter = true) => {
    if (a === b) return 'var(--text-muted)';
    const better = higherIsBetter ? (b > a) : (b < a);
    return better ? '#DF643A' : '#dc2626';
  };
  const compareRow = (label, valA, valB, formatter, higherIsBetter = true, sub) => el('div', {
    class: 'grid items-center py-2.5 px-4 text-sm border-t',
    style: { borderColor: 'var(--border)', gridTemplateColumns: '1.4fr 1fr 1fr 0.8fr' },
  },
    el('div', { class: 'font-medium' },
      el('div', {}, label),
      sub && el('div', { class: 'text-[10px] text-muted-' }, sub),
    ),
    el('div', { class: 'tabular-nums text-right' }, formatter(valA)),
    el('div', { class: 'tabular-nums text-right' }, formatter(valB)),
    el('div', { class: 'tabular-nums text-right font-bold', style: { color: diffColor(valA, valB, higherIsBetter) } }, diffPct(valA, valB)),
  );

  const statsBlock = inCompare
    ? el('div', { class: 'card overflow-hidden' },
        el('div', {
          class: 'grid items-center px-4 py-2 text-[10px] uppercase tracking-widest font-semibold',
          style: { background: 'var(--card-2)', color: 'var(--text-muted)', gridTemplateColumns: '1.4fr 1fr 1fr 0.8fr' },
        },
          el('div', {}, 'Metric'),
          el('div', { class: 'text-right' }, officeLabel(office)),
          el('div', { class: 'text-right' }, officeLabel(compareOffice)),
          el('div', { class: 'text-right' }, 'Δ'),
        ),
        compareRow('Subscriptions Serviced', dataA.stats.servicedSubs != null ? dataA.stats.servicedSubs : dataA.stats.subs, dataB.stats.servicedSubs != null ? dataB.stats.servicedSubs : dataB.stats.subs, (n) => n.toLocaleString()),
        compareRow('Active Recurring',  dataA.stats.activeRecurring, dataB.stats.activeRecurring, (n) => n.toLocaleString()),
        compareRow('Active ARR',        dataA.stats.activeArr,       dataB.stats.activeArr,       (n) => '$' + Math.round(n).toLocaleString()),
        compareRow('Unique Customers',  dataA.stats.uniqueCustomers, dataB.stats.uniqueCustomers, (n) => n.toLocaleString()),
        // For cancellations, lower is better — flip the color logic so
        // the lower-cancellation office reads as the winner (green).
        compareRow('Cancellations',     dataA.stats.realCancels,     dataB.stats.realCancels,     (n) => n.toLocaleString(), false, 'Recurring subs only'),
        compareRow('Cancellation Rate', dataA.stats.cancelRate,      dataB.stats.cancelRate,      (n) => n.toFixed(2) + '%', false),
      )
    : null; // single mode renders the popped column-header cards below

  // ── Charts ──────────────────────────────────────────────────────────
  // In compare mode, build a shared color map per chart so the same
  // service is the same color in both offices' pies. Outside compare
  // mode the cards fall back to palette-by-index.
  const colorMaps = inCompare ? {
    rarr:          reportingColorMap(dataA.slices.rarr,          dataB.slices.rarr),
    rarrOffice:    reportingColorMap(dataA.slices.rarrOffice,    dataB.slices.rarrOffice),
    customers:     reportingColorMap(dataA.slices.customers,     dataB.slices.customers),
    activeSubs:    reportingColorMap(dataA.slices.activeSubs,    dataB.slices.activeSubs),
    serviced:      reportingColorMap(dataA.slices.serviced,      dataB.slices.serviced),
    aging:         reportingColorMap(dataA.slices.aging,         dataB.slices.aging),
    pastDueOffice: reportingColorMap(dataA.slices.pastDueOffice, dataB.slices.pastDueOffice),
    tenure:        reportingColorMap(dataA.slices.tenure,        dataB.slices.tenure),
    agreement:     reportingColorMap(dataA.slices.agreement,     dataB.slices.agreement),
    cancels:       reportingColorMap(dataA.slices.cancels,       dataB.slices.cancels),
    sources:       reportingColorMap(dataA.slices.sources,       dataB.slices.sources),
    onetimeSubs:   reportingColorMap(dataA.slices.onetimeSubs,   dataB.slices.onetimeSubs),
    onetimeRev:    reportingColorMap(dataA.slices.onetimeRev,    dataB.slices.onetimeRev),
    retiredSubs:   reportingColorMap(dataA.slices.retiredSubs,   dataB.slices.retiredSubs),
  } : {};

  // Each chart definition fired through both offices when in compare mode.
  const chartDefs = [
    { id: 'rarr',       title: 'Active ARR by Service', subline: 'Annual recurring revenue · serviced, active subs',           totalLabel: 'Active ARR',          formatValue: fmt.usd0, sliceKey: 'rarr',
      footer: (d) => ({
        label: '🧮 Combine service types → total ARR',
        onClick: () => openReportingArrCombineModal(d, 'Recurring Annual Value by Service'),
      }) },
    { id: 'rarrOffice', title: 'Active ARR by Office',  subline: 'Annual recurring revenue · serviced, active subs',           totalLabel: 'Active ARR',          formatValue: fmt.usd0, sliceKey: 'rarrOffice' },
    { id: 'activesubs', title: 'Subscriptions Active',     subline: 'Currently in service · by subscription type',           totalLabel: 'Subscriptions active',         sliceKey: 'activeSubs' },
    // Receivables — one card, two lenses (per Isaac, Sep 2026): every
    // customer's real balance by AGE (Current → 90+), or the past-due
    // portion (31+ days) by OFFICE. Same dollars either way; the office
    // view is the aging donut minus its Current slice.
    { id: 'aging',      title: 'Receivables',
      subline: (d) => state._rtArView === 'office'
        ? 'Past due (31+ days) by office \u00b7 $' + Math.round(d.stats.pastDueAmount).toLocaleString() + ' past due \u00b7 ' + d.stats.pastDuePct.toFixed(1) + '% of $' + Math.round(d.stats.totalAR).toLocaleString() + ' AR'
        : 'Customer balances by age \u00b7 $' + Math.round(d.stats.totalAR).toLocaleString() + ' total AR \u00b7 ' + d.stats.pastDueCount.toLocaleString() + ' past due (31+ days)',
      totalLabel: state._rtArView === 'office' ? 'Past due $' : 'Total AR', formatValue: fmt.usd0,
      sliceKey: state._rtArView === 'office' ? 'pastDueOffice' : 'aging', preserveOrder: state._rtArView !== 'office',
      headerRight: () => el('div', { class: 'inline-flex shrink-0', style: { border: '1px solid var(--border-2)' } },
        ...[['age', 'By age'], ['office', 'By office']].map(([v, l]) => el('button', {
          class: 'px-2 py-0.5 text-[10px] font-bold transition hover:brightness-95',
          style: (state._rtArView || 'age') === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card)', color: 'var(--text-muted)' },
          onclick: () => { state._rtArView = v; mountApp(); },
        }, l))) },
    // Customers Active, second donut (per Isaac, Sep 2026): how deep each
    // active customer is (1 / 2 / 3+ active services) or where they are.
    { id: 'custDepth',  title: 'Sentricon Watch',
      subline: state._rtCustView === 'office' ? 'Distinct active customers by office' : 'Active customers with no active Sentricon subscription, Sentricon alongside a pest plan, or Sentricon only',
      totalLabel: 'Active customers', sliceKey: state._rtCustView === 'office' ? 'custOffice' : 'custDepth', preserveOrder: state._rtCustView !== 'office',
      headerRight: () => el('div', { class: 'inline-flex shrink-0', style: { border: '1px solid var(--border-2)' } },
        ...[['depth', 'Depth'], ['office', 'By office']].map(([v, l]) => el('button', {
          class: 'px-2 py-0.5 text-[10px] font-bold transition hover:brightness-95',
          style: (state._rtCustView || 'depth') === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card)', color: 'var(--text-muted)' },
          onclick: () => { state._rtCustView = v; mountApp(); },
        }, l))) },
    { id: 'tenure',     title: 'Customer Tenure',
      subline: state._rtTenureView === 'active' ? 'Active customers by years since their first service' : 'Every sub (active, frozen or cancelled) by how long it lasted \u2014 first service to cancel date, or to today',
      totalLabel: state._rtTenureView === 'active' ? 'Active customers' : 'Subs', sliceKey: state._rtTenureView === 'active' ? 'tenureActive' : 'tenure', preserveOrder: true,
      headerRight: () => el('div', { class: 'inline-flex shrink-0', style: { border: '1px solid var(--border-2)' } },
        ...[['lifetime', 'Lifetime'], ['active', 'Active']].map(([v, l]) => el('button', {
          class: 'px-2 py-0.5 text-[10px] font-bold transition hover:brightness-95',
          style: (state._rtTenureView || 'lifetime') === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card)', color: 'var(--text-muted)' },
          onclick: () => { state._rtTenureView = v; mountApp(); },
        }, l))) },
    { id: 'agreement',  title: 'Agreement Length Mix',     subline: 'Distribution by contract length (months)',               totalLabel: 'Subs w/ term',        sliceKey: 'agreement', preserveOrder: true },
    { id: 'cancels',    title: 'Cancellation Reasons',     subline: 'All canceled recurring subs',                            totalLabel: 'Cancellations',       sliceKey: 'cancels' },
    { id: 'sources',    title: 'Subscription Sources',     subline: 'Distribution of every visible subscription',             totalLabel: 'Subscriptions',       sliceKey: 'sources' },
    { id: 'onetimeSubs', title: 'One-Time Subscriptions',  subline: state._rtOneTimeRev ? 'Contract value of non-recurring subs that received an initial service \u00b7 by service \u00b7 = Attrition Steps one-time step' : 'Non-recurring subs that received an initial service \u00b7 by service type \u00b7 = Attrition Steps one-time step', totalLabel: state._rtOneTimeRev ? 'One-time revenue' : 'One-time subs', sliceKey: state._rtOneTimeRev ? 'onetimeRev' : 'onetimeSubs', formatValue: state._rtOneTimeRev ? fmt.usd0 : undefined,
      // Count ⇄ revenue toggle (per Isaac) — one card, two lenses.
      headerRight: () => el('div', { class: 'inline-flex shrink-0', style: { border: '1px solid var(--border-2)' } },
        ...[[false, 'Subs'], [true, 'Revenue']].map(([v, l]) => el('button', {
          class: 'px-2 py-0.5 text-[10px] font-bold transition hover:brightness-95',
          style: !!state._rtOneTimeRev === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card)', color: 'var(--text-muted)' },
          onclick: () => { state._rtOneTimeRev = v; mountApp(); },
        }, l))),
      // Inspect link → active subs that data-hygiene flags as "should be
      // closed" (config-driven lifecycle rules in the Configurations tab).
      footer: (d) => {
        const flagged = (d.drill?.flaggedActive?.source) || [];
        if (!flagged.length) {
          return {
            label: '✓ No active subs flagged for cleanup',
            onClick: () => toast('No active subscriptions are flagged. Set service Lifecycle in Configurations to add rules.', 'info'),
          };
        }
        return {
          label: '⚑ ' + flagged.length.toLocaleString() + ' active subs likely should be closed →',
          onClick: () => openReportingDrillModal({
            chartTitle: 'Flagged — Should Be Closed',
            sliceLabel: flagged.length.toLocaleString() + ' active subs flagged by lifecycle rules',
            rows: flagged,
            formatValue: fmt.usd0,
          }),
        };
      } },
    { id: 'retiredSubs', title: 'Retired Services',        subline: 'Active subs on discontinued services · should be closed', totalLabel: 'Active retired subs', sliceKey: 'retiredSubs' },
  ];

  // Cards that only earn a slot when they have something to say (per Isaac):
  // Retired Services stays hidden until an active sub sits on a retired type.
  const _emptyHidden = new Set(['retiredSubs']);
  const _cardHidden = (def, data) => _emptyHidden.has(def.id) && !((data.slices[def.sliceKey] || []).some(sl => (sl.value || 0) > 0));
  const makeCard = (def, data, side) => _cardHidden(def, data) ? null : reportingPieCard({
    key:         def.id + '-' + side,
    title:       def.title,
    // Subline may be a function for data-aware text (e.g., aging shows
    // total sub count, past-due shows the past-due rate).
    subline:     typeof def.subline === 'function' ? def.subline(data) : def.subline,
    totalLabel:  def.totalLabel,
    formatValue: def.formatValue,
    headerRight: typeof def.headerRight === 'function' ? def.headerRight() : undefined,
    slices:      data.slices[def.sliceKey],
    officeLabel: inCompare ? officeLabel(side === 'a' ? office : compareOffice) : null,
    colorMap:    inCompare ? colorMaps[def.sliceKey] : undefined,
    preserveOrder: !!def.preserveOrder,
    // Optional bottom-of-card inspect link (e.g. "show all active one-time").
    footerAction: typeof def.footer === 'function' ? def.footer(data) : undefined,
    onSliceClick: (sliceLabel) => {
      const drill = data.drill?.[def.sliceKey];
      if (!drill) return;
      const drillRows = drill.source.filter(r => drill.key(r) === sliceLabel);
      // In compare mode, suffix the chart title with which office's rows
      // these are so the modal makes sense out of context.
      const chartTitle = inCompare
        ? def.title + ' · ' + officeLabel(side === 'a' ? office : compareOffice)
        : def.title;
      // Analysis first (per Isaac) — the raw customer table is one click
      // deeper inside the report card.
      openReportingSliceStatsModal({
        chartTitle,
        sliceLabel,
        rows: drillRows,
        siblings: data.slices[def.sliceKey],
        formatValue: def.formatValue,
      });
    },
    // "Other (N)" → BREAKDOWN FIRST (per Isaac): the smaller categories with
    // their values relative to the chart, each clickable through to accounts;
    // the combined account dump is one more click away at the bottom.
    onOtherClick: (otherLabels, otherTotal, otherSlices, overall) => {
      const drill = data.drill?.[def.sliceKey];
      if (!drill) return;
      const chartTitle = inCompare
        ? def.title + ' · ' + officeLabel(side === 'a' ? office : compareOffice)
        : def.title;
      const fmtV = def.formatValue || ((v) => fmt.int(v));
      const overlay = el('div', { class: 'modal-overlay' });
      const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
      document.addEventListener('keydown', _escClose);
      overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
      const drillTo = (label) => {
        overlay.remove();
        const rows = drill.source.filter(r => drill.key(r) === label);
        openReportingSliceStatsModal({ chartTitle, sliceLabel: label, rows, siblings: data.slices[def.sliceKey], formatValue: def.formatValue });
      };
      const maxV = otherSlices && otherSlices.length ? otherSlices[0].value : 1;
      const rowsEls = (otherSlices || []).map(s => el('div', {
        class: 'py-2 cursor-pointer rounded-lg px-2 -mx-2 transition hover:brightness-95 border-t border-',
        title: 'Click to see the accounts under "' + s.label + '"',
        onclick: () => drillTo(s.label),
      },
        el('div', { class: 'flex items-center justify-between gap-3 text-xs' },
          el('span', { class: 'font-semibold truncate' }, s.label),
          el('span', { class: 'tabular-nums whitespace-nowrap', style: { color: 'var(--text-muted)' } },
            fmtV(s.value) + (overall > 0 ? ' · ' + (s.value / overall * 100).toFixed(1) + '%' : ''))),
        el('div', { class: 'mt-1 rounded-full overflow-hidden', style: { height: '4px', background: 'var(--card-2)' } },
          el('div', { style: { width: Math.max(2, s.value / Math.max(1, maxV) * 100) + '%', height: '100%', background: 'var(--accent)', opacity: '.8' } }))));
      const card = el('div', { class: 'card w-full max-w-md my-8 overflow-hidden flex flex-col', style: { maxHeight: 'calc(100vh - 64px)' } },
        el('div', { class: 'flex items-start justify-between gap-3 p-4 pb-2' },
          el('div', {},
            el('h2', { class: 'card-h' }, chartTitle + ' — the other ' + otherLabels.length),
            el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } },
              fmtV(otherTotal) + ' combined' + (overall > 0 ? ' · ' + (otherTotal / overall * 100).toFixed(1) + '% of total' : '') + ' · click a category for its accounts')),
          el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' }, onclick: () => overlay.remove() }, '×')),
        el('div', { class: 'px-4 pb-2 overflow-y-auto' }, ...rowsEls),
        el('div', { class: 'p-4 pt-2' },
          el('button', {
            class: 'w-full rounded-xl px-2.5 py-1 text-[11px] font-bold border transition hover:brightness-95',
            style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
            onclick: () => {
              overlay.remove();
              const labelSet = new Set(otherLabels);
              const rows = drill.source.filter(r => labelSet.has(drill.key(r)));
              openReportingDrillModal({ chartTitle, sliceLabel: 'Other — ' + otherLabels.length + ' smaller categories', rows, formatValue: def.formatValue });
            },
          }, 'View all ' + otherLabels.length + ' combined → accounts')));
      overlay.append(card);
      document.body.append(overlay);
    },
  });

  // ── Column-header cards + aligned donuts (single mode) ───────────────
  // Each headline card pops (accent top bar, big number) and the related
  // donut sits directly beneath it so column = metric.
  // EXACT calculation breakdowns for the headline cards — these are the
  // source of truth, so they spell out every filter (lockstep with
  // reportingFilters(): isActive / isRecurring / isRealCancel).
  const scopeNote = (office === 'all'
    ? 'Scope: all offices'
    : 'Scope: ' + officeLabel(office) + ' office only')
    + (dataA.stats.subs != null ? '. Hidden service types (Configurations tab) are always excluded.' : '');
  const CARD_HELP = {
    customers: 'Distinct Customer IDs that have AT LEAST ONE active subscription. A customer with 3 active subs counts once; a customer whose subs are all Frozen/cancelled is not counted.\n\n' + scopeNote,
    subs:      'NEW subscriptions whose initial service falls in the selected time range (renewal sources out; office scope applies). The big number is RECURRING (ARV > $0 or flagged recurring in Configurations); the sub-line adds the one-time services and the total. Pick a time range above to see any cohort.\n\n' + scopeNote,
    _subsOld:  'COUNT of every subscription in FieldRoutes whose initial service is marked Completed \u2014 Active AND Frozen, recurring AND one-time, BEFORE the hidden-type / excluded-source / excluded-office rules. This is the same number as step 1 on the Retention tab and matches a raw FieldRoutes pull filtered to \u201creceived an initial service\u201d. The sub-line shows every row in the snapshot. \u201cRecurring\u201d = Annual Recurring Value > $0 (or manually flagged recurring in Configurations).\n\n' + scopeNote,
    active:    'Of the NEW RECURRING subscriptions serviced in the selected time range (the Subscriptions Serviced number), how many are still Active today — status Active and no cancellation date. The sub-line is the share still active.\n\n' + scopeNote,
    _activeOld: 'COUNT of subscriptions that are BOTH:\n• Status = "Active" (exactly), AND\n• have NO cancellation date (a date there means frozen/lapsed),\nAND are recurring (ARV > $0 or flagged recurring). Frozen subs are excluded.\n\n' + scopeNote,
    arr:       'SUM of Annual Recurring Value across the Active recurring subscriptions above (same Active + recurring filter). Frozen and one-time subs contribute $0.\n\n' + scopeNote,
    cancels:   'COUNT of recurring subscriptions with a cancellation that counts as churn — the same rule as the Retention tab: one-time services, excluded cancel reasons and (per the Configurations setting) 3-day RORs are left out; renewals and combines are strung together, so a plan cancelled because the customer renewed, combined or was replaced by a new plan within 30 days is NOT churn (the sub-line counts those), while a Renewal-coded cancel with no later plan IS; a reactivated sub is active. Rate = these ÷ every recurring sub in scope, so it is LIFETIME attrition. Annual churn and the cohort waterfall live on the Retention tab.\n\n' + scopeNote,
  };
  // Subscriptions Serviced = the SAME number as Retention's step 1 (per
  // Isaac): everything in the snapshot with a completed initial, before the
  // hidden-type / excluded-source / excluded-branch rules — the true top of
  // the funnel that matches a raw FieldRoutes pull. Office scope still applies.
  const _topFunnel = (() => {
    const g = (typeof retenGroundZero === 'function') ? reportingFilterByOffice(retenGroundZero(), office) : null;
    if (!g) return null;
    const rows = g.filter(r => !!r.initial_service);
    return { rows, total: g.length };
  })();
  // NEW-subscription cohort (per Isaac, Sep 30): subs whose initial service
  // falls in the selected time range (office scope applies), renewal sources
  // out. Serviced splits recurring vs one-time; Active = how many of those
  // NEW RECURRING serviced subs are still active today.
  const _cohort = (() => {
    const recMap = reportingServiceRecurringMap();
    const isRec = (r) => reportingRecurringMode() === 'arv' ? (Number(r.annual_recurring_value) || 0) > 0 : !!recMap.get(r.subscription);
    const rows = (scopeA || []).filter(r => r.initial_service && !(typeof reportingSourceClass === 'function' && reportingSourceClass(reportingSourceOf(r)) === 'renewal'));
    const rec = rows.filter(isRec), one = rows.filter(r => !isRec(r));
    const act = rec.filter(r => String(r.subscription_status || '').toLowerCase() === 'active' && !r.subscription_date_canceled);
    return { rows, rec, one, act };
  })();
  // Subscriptions Active = EVERY active recurring subscription in scope (per Isaac, Nov 30 — "how do we have more
  // customers than subscriptions?"). The card used to show only the new-serviced cohort still active (renewal plans
  // and sold-not-yet-serviced plans left out) beside Customers Active, which counts every customer with any active
  // plan — two different populations, so customers could read higher than subscriptions. The cohort figure stays in
  // the line under the number.
  // Active = active AND has received its initial service (per Isaac, Dec 2 — compared against FieldRoutes' own active
  // list; a sold plan still waiting on its first service is not an active subscription yet). Same test Active ARR uses
  // (initial_service on the row). The ones left out are counted in the line under the number.
  const _actAll = (() => { const F = reportingFilters(); return (scopeA || []).filter(r => F.isRecurring(r) && F.isActive(r)); })();
  const _actRec = _actAll.filter(r => !!r.initial_service), _actWaiting = _actAll.length - _actRec.length;
  const _rangeLbl = scope.dateStart || scope.dateEnd ? (scope.dateLabel || 'the selected range') : 'all time';
  const _pctS = (a, b) => b ? (Math.round(a / b * 1000) / 10) + '%' : '—';
  const COLUMN_CARDS = [
    { key: 'arr',       label: 'Active ARR',              value: '$' + Math.round(dataA.stats.activeArr).toLocaleString(),   sub: (dataA.stats.pendingArr > 0 ? (dataA.stats.pendingInArr ? 'Includes $' : 'Excludes $') + Math.round(dataA.stats.pendingArr).toLocaleString() + ' from ' + Number(dataA.stats.pendingArrSubs || 0).toLocaleString() + ' subscription' + (Number(dataA.stats.pendingArrSubs) === 1 ? '' : 's') + ' sold but not yet serviced' : 'serviced, active recurring subs') + ((typeof reportingArrOnRevHawkBasis === 'function' && reportingArrOnRevHawkBasis()) ? ' \u00b7 RevHawk basis' : ''),   chartIds: ['rarr', 'rarrOffice'] },   // (One-Time Revenue donut folded into the One-Time Subscriptions toggle)
    { key: 'subs',      label: 'Subscriptions Serviced',  value: _cohort.rec.length.toLocaleString(), sub: 'new recurring · ' + _cohort.one.length.toLocaleString() + ' one-time · ' + _cohort.rows.length.toLocaleString() + ' total · ' + _rangeLbl, chartIds: ['sources', 'onetimeSubs', 'retiredSubs'] },
    { key: 'active',    label: 'Subscriptions Active',    value: _actRec.length.toLocaleString(), sub: 'active and initial serviced' + (_actWaiting ? ' · ' + _actWaiting.toLocaleString() + ' more sold, not yet serviced' : '') + ' · ' + _cohort.act.length.toLocaleString() + ' (' + _pctS(_cohort.act.length, _cohort.rec.length) + ') of the ' + _cohort.rec.length.toLocaleString() + ' new serviced still active', chartIds: ['activesubs', 'agreement'] },   // (Agreement Length Mix moved here from column 1, per Isaac)
    { key: 'customers', label: 'Customers Active',        value: (dataA.stats.activeCustomers != null ? dataA.stats.activeCustomers : dataA.stats.uniqueCustomers).toLocaleString(), sub: (dataA.stats.distinctActiveServices != null ? dataA.stats.distinctActiveServices : dataA.stats.distinctServices) + ' active services', chartIds: ['custDepth', 'tenure'] },   // (Active Customers donut retired, per Isaac; Services per Customer added)
    { key: 'cancels',   label: 'Subscriptions Cancelled', value: dataA.stats.realCancels.toLocaleString(),                   sub: dataA.stats.cancelRate.toFixed(2) + '% lifetime · of every recurring sub' + (dataA.stats.carriedOn ? ' · ' + dataA.stats.carriedOn.toLocaleString() + ' more renewed / combined (not churn)' : '') + ' (annual churn: Retention tab)',  chartIds: ['cancels', 'aging'] },
  ];
  // "Other active" customers = active customers whose active subs are all
  // non-recurring (one-time). Surfaced so the user can click in + fix any
  // service that should actually be marked recurring.
  const otherActiveRows = (dataA.drill && dataA.drill.customers)
    ? dataA.drill.customers.source.filter(r => dataA.drill.customers.key(r) === 'Other active')
    : [];

  const popTile = (t, labelNode) => {
    const help = CARD_HELP[t.key];
    // The ⓘ badge carries the hover/tap calculation explainer; keeping it
    // separate from the card body so a card-level click (drill) and the
    // explainer don't fight each other.
    const info = help ? (() => {
      const b = el('span', {
        class: 'inline-flex items-center justify-center rounded-full text-[9px] font-bold ml-1',
        style: { width: '13px', height: '13px', background: 'var(--card-2)', color: 'var(--text-muted)', cursor: 'help', verticalAlign: 'middle', position: 'relative', zIndex: '2' },
      }, 'ⓘ');
      attachExplainer(b, { title: t.label, desc: help });
      return b;
    })() : null;
    const clickable = !!t.onClick;
    // Same size for every headline card (per Isaac): fixed height, one-line
    // sub text and a reserved click-hint line.
    // Phones: the WHOLE card is the dropdown — an invisible <select> sits over
    // the card so a tap anywhere opens the metric picker; only the
    // "inspect" line stays a normal drill link (it sits above the overlay).
    const asPicker = labelNode instanceof HTMLSelectElement;
    if (asPicker) Object.assign(labelNode.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', opacity: '0', zIndex: '1', cursor: 'pointer' });
    return el('div', {
      class: 'card p-4 sm:p-5 flex flex-col' + (clickable && !asPicker ? ' cursor-pointer hover:brightness-95 transition' : ''),
      style: { height: '164px', position: asPicker ? 'relative' : undefined },
      title: clickable && !asPicker ? t.clickTitle || '' : '',
      onclick: clickable && !asPicker ? (e) => { if (e.target.closest('span[style*="cursor: help"]')) return; t.onClick(); } : undefined,
    },
      asPicker ? labelNode : null,
      el('div', { class: 'text-[10px] uppercase tracking-widest font-bold flex items-center truncate', style: { color: 'var(--text-muted)' } }, asPicker ? t.label + ' \u25be' : t.label, info),
      el('div', { class: 'font-display text-4xl mt-1.5 tabular-nums leading-none truncate' }, t.value),
      el('div', { class: 'text-[11px] text-muted- mt-2 truncate', title: t.sub || '' }, t.sub || '\u00a0'),
      el('div', { class: 'text-[10px] mt-auto font-semibold truncate', style: { color: 'var(--text-muted)', position: asPicker ? 'relative' : undefined, zIndex: asPicker ? '2' : undefined, cursor: clickable ? 'pointer' : undefined },
        onclick: clickable && asPicker ? (e) => { e.stopPropagation(); t.onClick(); } : undefined }, clickable ? (t.clickLabel || 'Click to inspect →') : '\u00a0'),
    );
  };
  // Make Customers Active drillable into its "Other active" group.
  const cardCust = COLUMN_CARDS.find(c => c.key === 'customers');
  const otherActiveCount = (((dataA.slices && dataA.slices.customers) || []).find(s => s.label === 'Other active') || {}).value || 0;
  if (cardCust && otherActiveRows.length) {
    cardCust.onClick = () => openReportingDrillModal({
      chartTitle: 'Other Active Customers',
      sliceLabel: otherActiveCount.toLocaleString() + ' active customers with NO recurring subscription',
      rows: otherActiveRows,
      formatValue: fmt.usd0,
    });
    cardCust.clickLabel = otherActiveCount.toLocaleString() + ' "Other active" — click to inspect →';
    cardCust.clickTitle = 'See the active customers whose subs are all one-time / non-recurring';
  }
  // Make the remaining headline cards drill into their full underlying row
  // list — the same set the number is counting — so any miscategorized sub is
  // one click away. Row sources are pulled from the chart drill specs.
  const cardDrills = {
    subs:    { rows: _topFunnel ? _topFunnel.rows : ((dataA.drill && dataA.drill.serviced && dataA.drill.serviced.source) || []), label: 'subscriptions with a completed initial service (same as Retention step 1)' },
    active:  { rows: (dataA.drill && dataA.drill.rarr    && dataA.drill.rarr.source)    || [], label: 'active recurring subscriptions' },
    arr:     { rows: (dataA.drill && dataA.drill.rarr    && dataA.drill.rarr.source)    || [], label: 'active recurring subscriptions' },
    cancels: { rows: (dataA.drill && dataA.drill.cancels && dataA.drill.cancels.source) || [], label: 'cancelled recurring subscriptions' },
  };
  // Active ARR (per Isaac, Sep 2026): not a row list — the step-by-step
  // walk from everything in FieldRoutes down to Active ARR, exactly the way
  // the Retention tab's Attrition Steps read, so what counts and what
  // doesn't is one click away.
  const cardArr = COLUMN_CARDS.find(c => c.key === 'arr');
  if (cardArr && !cardArr.onClick) {
    cardArr.onClick = () => openArrStepsModal(scope, dataA);
    cardArr.clickLabel = 'Click for the step-by-step \u2192';
    cardArr.clickTitle = 'Everything in FieldRoutes \u2192 Active ARR, one rule at a time';
  }
  // Serviced / Active drill into the NEW cohort itself (per Isaac, Sep 30).
  cardDrills.subs = { rows: _cohort.rows, label: 'new subscriptions serviced · ' + _rangeLbl + ' (' + _cohort.rec.length + ' recurring + ' + _cohort.one.length + ' one-time)' };
  cardDrills.active = { rows: _actRec, label: 'active recurring subscriptions, initial serviced · ' + _rangeLbl };
  for (const c of COLUMN_CARDS) {
    if (c.onClick) continue;                 // 'customers' already wired above
    const d = cardDrills[c.key];
    if (!d || !d.rows.length) continue;
    c.onClick = () => openReportingDrillModal({
      chartTitle: c.label,
      sliceLabel: c.value + ' · ' + d.label,
      rows: d.rows,
      formatValue: fmt.usd0,
    });
    c.clickLabel = 'Click to inspect ' + d.rows.length.toLocaleString() + ' rows →';
    c.clickTitle = 'See ' + d.label;
  }
  const defById = Object.fromEntries(chartDefs.map(d => [d.id, d]));
  const usedChartIds = new Set(COLUMN_CARDS.flatMap(c => c.chartIds));
  // One metric at a time (per Isaac): a dropdown picks the headline card,
  // that card pops, and only ITS charts render beneath it — instead of five
  // columns side by side.
  const pickKey = COLUMN_CARDS.some(c => c.key === state.reportingOverviewMetric) ? state.reportingOverviewMetric : 'arr';   // Active ARR first / default (per Isaac, Sep 23)
  const picked = COLUMN_CARDS.find(c => c.key === pickKey);
  // The card's own label IS the picker on phones — a select styled like the
  // small-caps label with a caret, so the card reads as a dropdown.
  const metricPick = el('select', {
    class: 'text-[10px] uppercase tracking-widest font-bold cursor-pointer',
    style: { border: '0', background: 'transparent', color: 'var(--text-muted)', padding: '0 18px 0 0', appearance: 'auto', maxWidth: '100%' },
    onclick: (e) => e.stopPropagation(),
    onchange: (e) => { state.reportingOverviewMetric = e.target.value; mountApp(); },
  }, ...COLUMN_CARDS.map(c => el('option', { value: c.key, selected: c.key === pickKey }, c.label)));
  // Phones only (per Isaac) — desktop keeps the five columns side by side.
  // Anything under 1024px (phones, tablets, a narrow window) — the five
  // columns need ~1230px, so below that the card-dropdown is the layout.
  const phone = (() => { try { return window.matchMedia('(max-width: 1023px)').matches; } catch { return false; } })();
  const columnsBlock = inCompare ? null : phone
    // The five headline cards over the charts are gone (per Isaac, Dec 23 2026: "get rid of those cards above the circle
    // graphs" — the branch table's tiles carry the totals). A phone keeps the picker that chooses which column's charts show.
    ? el('div', { class: 'flex flex-col gap-4' },
        el('div', { class: 'card px-4 py-2' }, metricPick),
        ...picked.chartIds.map(id => defById[id] ? makeCard(defById[id], _ovData(defById[id]), 'a') : null))
    : el('div', { class: 'overflow-x-auto' },
        el('div', { class: 'grid gap-4 rep-cols', style: { gridTemplateColumns: 'repeat(5, minmax(235px, 1fr))', minWidth: '1230px', alignItems: 'start' } },
          ...COLUMN_CARDS.map(c => el('div', { class: 'flex flex-col gap-4' },
            ...c.chartIds.map(id => defById[id] ? makeCard(defById[id], _ovData(defById[id]), 'a') : null)))));

  const chartGrid = inCompare
    ? el('div', { class: 'grid gap-4 rep-cols', style: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } },
        ...chartDefs.flatMap(def => [makeCard(def, dataA, 'a'), makeCard(def, dataB, 'b')]),
      )
    : el('div', { class: 'grid gap-4', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' } },
        ...chartDefs.filter(def => !usedChartIds.has(def.id)).map(def => makeCard(def, _ovData(def), 'a')),
      );

  // ── DAILY PULSE (per Isaac, Sep 2026): what the business did each day —
  // revenue SOLD (contract value by sold date), NEW revenue SERVICED (ARV of
  // subs whose initial service was completed that day) and revenue CHURNED
  // (ARV of counted cancels by cancel date). Office scope follows the tab;
  // the window is the card's own (7 / 30 / 90 days) so the Time range
  // picker above doesn't collapse it. Bars = sold, lines = serviced / churned.
  // Pulse drill (per Isaac): not a row list — WHICH BRANCHES made the day and
  // how: dollars, share, subs, average per sub, the biggest single account and
  // (for churn) the top cancel reason; the account list is one click deeper.
  // Daily pulse drill (per Isaac, Sep 2026): one modal for the whole day —
  // Sold, Serviced and Churned side by side in a summary strip, then a
  // by-branch table for whichever of the three is selected. Opens on the
  // series that was clicked, switches without closing.
  const openPulseDayDrill = (dayLabel, longDate, sets, initialKind) => {
    const KINDS = {
      sold: { label: 'Sold',     unit: 'contract value', col: 'Sold', color: '#5F6C5B', valOf: (r) => Number(r.subscription_contract_value) || 0, extra: 'Sold by \u00b7 D2D / Office / Tech' },
      svc:  { label: 'Serviced', unit: 'ARR',            col: 'ARR',  color: '#5F6C5B',       valOf: (r) => Number(r.annual_recurring_value) || 0,      extra: 'Sold by \u00b7 D2D / Office / Tech' },
      cxl:  { label: 'Churned',  unit: 'ARR',            col: 'ARR',  color: '#DC2626',       valOf: (r) => Number(r.annual_recurring_value) || 0,      extra: 'Top reason' },
    };
    const totalOf = (k) => (sets[k] || []).reduce((a, r) => a + KINDS[k].valOf(r), 0);
    let kind = KINDS[initialKind] ? initialKind : 'sold';
    // Vertical-only (per Isaac): nothing in this modal scrolls sideways. On
    // phones the wide tables become stacked rows; on desktop they fit 94vw.
    const narrow = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
    const overlay = el('div', { class: 'modal-overlay' });
    const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
    document.addEventListener('keydown', _escClose);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
    const th = (t, right) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
    const td = (t, o = {}) => el('td', { class: 'px-3 py-2 whitespace-nowrap tabular-nums ' + (o.right ? 'text-right' : 'text-left') + (o.bold ? ' font-black' : '') }, t);
    const tdw = (t) => el('td', { class: 'px-3 py-1.5 text-left', style: { overflowWrap: 'anywhere' } }, t);
    const top = (m) => { let k = null, n = 0; for (const [kk, v] of m) if (v > n) { k = kk; n = v; } return k ? k + ' (' + n + ')' : '—'; };
    // Who sold the accounts (per Isaac): share of accounts by seller type —
    // Sales Rep (D2D) / Office Staff / Technician — as a 3-segment bar + %.
    const TYPE_COLORS = { 'Sales Rep': '#DF643A', 'Office Staff': '#5F6C5B', 'Technician': '#8E9C8A' };
    const TYPE_SHORT = { 'Sales Rep': 'D2D', 'Office Staff': 'Office', 'Technician': 'Tech' };
    const typeMix = (rows) => {
      const n = rows.length; if (!n) return el('span', { style: { color: 'var(--text-subtle)' } }, '\u2014');
      const c = { 'Sales Rep': 0, 'Office Staff': 0, 'Technician': 0, Other: 0 };
      for (const r of rows) { const t = String(r.sold_by_type || '').trim(); c[t in c ? t : 'Other']++; }
      const parts = Object.entries(c).filter(([, v]) => v > 0);
      return el('div', { class: 'flex items-center gap-2', style: { minWidth: '190px' } },
        el('div', { class: 'flex overflow-hidden', style: { height: '6px', width: '70px', background: 'var(--card-2)', flexShrink: 0 } },
          ...parts.map(([t, v]) => el('div', { style: { width: (v / n * 100) + '%', background: TYPE_COLORS[t] || 'var(--border-2)' }, title: t + ' \u00b7 ' + v }))),
        el('span', { class: 'text-[11px] tabular-nums whitespace-nowrap' }, ...parts.map(([t, v], i) => el('span', { style: { color: TYPE_COLORS[t] || 'var(--text-muted)', fontWeight: 700 } }, (i ? ' \u00b7 ' : '') + (TYPE_SHORT[t] || t) + ' ' + Math.round(v / n * 100) + '%'))));
    };
    const body = el('div', { class: 'flex flex-col gap-3' });
    const render = () => {
      const K = KINDS[kind], rowsIn = sets[kind] || [], isChurn = kind === 'cxl';
      const by = new Map();
      for (const r of rowsIn) { const k = (r.office_name || '').trim() || 'Unassigned'; if (!by.has(k)) by.set(k, { rows: [], total: 0, reasons: new Map(), svc: new Map() }); const g = by.get(k); g.rows.push(r); g.total += K.valOf(r);
        if (isChurn) { const re = reportingCancelReasonOf(r) || 'Unspecified'; g.reasons.set(re, (g.reasons.get(re) || 0) + 1); }
        const sv = String(r.subscription || '').trim() || '—'; g.svc.set(sv, (g.svc.get(sv) || 0) + 1); }
      const grand = rowsIn.reduce((a, r) => a + K.valOf(r), 0);
      const list = [...by.entries()].sort((a, b) => b[1].total - a[1].total);
      const all = { rows: rowsIn, total: grand, reasons: new Map(), svc: new Map() };
      for (const [, g] of by) { for (const [k, v] of g.reasons) all.reasons.set(k, (all.reasons.get(k) || 0) + v); for (const [k, v] of g.svc) all.svc.set(k, (all.svc.get(k) || 0) + v); }
      const row = (k, g, bold) => el('tr', { class: 'border-t cursor-pointer transition hover:brightness-95' + (bold ? ' font-bold' : ''), style: { borderColor: bold ? 'var(--border-2)' : 'var(--border)', background: bold ? 'var(--card-2)' : '' }, title: 'Click for the accounts',
        onclick: () => openReportingDrillModal({ chartTitle: 'Daily pulse · ' + K.label + ' · ' + dayLabel + ' · ' + k, sliceLabel: g.rows.length.toLocaleString() + ' subscription' + (g.rows.length === 1 ? '' : 's') + ' · ' + fmt.usd0(g.total), rows: g.rows, formatValue: fmt.usd0 }) },
        td(k, { bold }),
        td(fmt.usd0(g.total), { right: true, bold: true }),
        td(grand ? (g.total / grand * 100).toFixed(1) + '%' : '—', { right: true }),
        el('td', { class: 'px-3 py-2', style: { minWidth: '120px' } }, el('div', { style: { height: '6px', background: 'var(--card-2)' } }, el('div', { style: { height: '100%', width: (grand ? g.total / grand * 100 : 0) + '%', background: K.color } }))),
        td(fmt.int(g.rows.length), { right: true }),
        td(g.rows.length ? fmt.usd0(g.total / g.rows.length) : '—', { right: true }),
        td(fmt.usd0(Math.max(0, ...g.rows.map(K.valOf))), { right: true }),
        isChurn ? td(top(g.reasons)) : el('td', { class: 'px-3 py-2' }, typeMix(g.rows)));
      // Phone version of a branch row: one block, no sideways scroll.
      const stack = (k, g, bold) => el('div', { class: 'rounded-lg border px-3 py-2 cursor-pointer', style: { borderColor: bold ? 'var(--border-2)' : 'var(--border)', background: bold ? 'var(--card-2)' : '' },
        onclick: () => openReportingDrillModal({ chartTitle: 'Daily pulse · ' + K.label + ' · ' + dayLabel + ' · ' + k, sliceLabel: g.rows.length.toLocaleString() + ' subscription' + (g.rows.length === 1 ? '' : 's') + ' · ' + fmt.usd0(g.total), rows: g.rows, formatValue: fmt.usd0 }) },
        el('div', { class: 'flex items-center justify-between gap-2' },
          el('div', { class: 'text-xs font-bold truncate' }, k),
          el('div', { class: 'text-sm font-black tabular-nums whitespace-nowrap' }, fmt.usd0(g.total), el('span', { class: 'text-[10px] font-semibold ml-1', style: { color: 'var(--text-muted)' } }, grand ? (g.total / grand * 100).toFixed(1) + '%' : ''))),
        el('div', { style: { height: '4px', background: 'var(--card-2)', margin: '4px 0' } }, el('div', { style: { height: '100%', width: (grand ? g.total / grand * 100 : 0) + '%', background: K.color } })),
        el('div', { class: 'text-[10px] tabular-nums', style: { color: 'var(--text-muted)', overflowWrap: 'anywhere' } },
          fmt.int(g.rows.length) + ' subs · avg ' + (g.rows.length ? fmt.usd0(g.total / g.rows.length) : '—') + ' · largest ' + fmt.usd0(Math.max(0, ...g.rows.map(K.valOf))) + (isChurn ? ' · top reason: ' + top(g.reasons) : '')),
        isChurn ? null : el('div', { class: 'mt-1' }, typeMix(g.rows)));
      // summary strip — the three series for the day, each one a switch
      const tile = (k) => { const K2 = KINDS[k], n = (sets[k] || []).length, on = k === kind; return el('button', {
        class: 'text-left rounded-lg px-3 py-2 transition hover:brightness-95 flex-1',
        style: { minWidth: '140px', background: on ? 'var(--card-2)' : 'transparent', border: '1px solid ' + (on ? K2.color : 'var(--border)'), boxShadow: on ? 'inset 0 0 0 1px ' + K2.color : 'none' },
        onclick: () => { kind = k; render(); } },
        el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: K2.color } }, K2.label + (k === 'sold' ? ' · contract value' : ' · ARR')),
        el('div', { class: 'text-lg font-black tabular-nums leading-tight' }, fmt.usd0(totalOf(k))),
        el('div', { class: 'text-[10px] text-muted-' }, fmt.int(n) + ' subscription' + (n === 1 ? '' : 's'))); };
      const net = totalOf('svc') - totalOf('cxl');
      const netTile = el('div', { class: 'text-left rounded-lg px-3 py-2 flex-1', style: { minWidth: '140px', border: '1px dashed var(--border-2)' }, title: 'ARR that started service today minus ARR that cancelled today' },
        el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Net ARR · serviced − churned'),
        el('div', { class: 'text-lg font-black tabular-nums leading-tight', style: { color: net >= 0 ? '#5F6C5B' : '#DC2626' } }, (net < 0 ? '−' : '+') + fmt.usd0(Math.abs(net))),
        el('div', { class: 'text-[10px] text-muted-' }, 'for the day'));
      // Churn view (per Isaac): WHERE the churn came from — reason, lead
      // source and service — plus the accounts themselves, right here.
      const churnBlocks = !isChurn || !rowsIn.length ? [] : (() => {
        const bucket = (keyOf) => { const m = new Map(); for (const r of rowsIn) { const k = keyOf(r) || 'Unspecified'; const g = m.get(k) || { n: 0, arr: 0 }; g.n++; g.arr += K.valOf(r); m.set(k, g); } return [...m.entries()].sort((a, b) => b[1].arr - a[1].arr); };
        const mini = (title, list, keyLabel) => el('div', { class: 'rounded-lg border', style: { borderColor: 'var(--border)', minWidth: '0' } },
          el('div', { class: 'px-3 py-2 text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)', background: 'var(--card-2)' } }, title),
          el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
            el('thead', {}, el('tr', {}, th(keyLabel), th('Subs', true), th('ARR', true), th('Share', true))),
            el('tbody', {}, ...list.slice(0, 8).map(([k, g]) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
              el('td', { class: 'px-3 py-1.5', style: { overflowWrap: 'anywhere' }, title: k }, k),
              td(fmt.int(g.n), { right: true }), td(fmt.usd0(g.arr), { right: true, bold: true }), td(grand ? (g.arr / grand * 100).toFixed(0) + '%' : '\u2014', { right: true }))),
              list.length > 8 ? el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: 'px-3 py-1.5 text-[10px] text-muted-', colspan: 4 }, '+ ' + (list.length - 8) + ' more')) : null)));
        const byReason = bucket(r => reportingCancelReasonOf(r));
        const bySource = bucket(r => (typeof reportingSourceOf === 'function' ? reportingSourceOf(r) : r.subscription_source));
        const bySvc = bucket(r => String(r.subscription || '').trim());
        const nameOf = (r) => { const l = (r.last_name || '').trim(), f = (r.first_name || '').trim(); return l && f ? l + ', ' + f : (l || f || r.customer_id || '\u2014'); };
        const ageMo = (r) => { const a = r.initial_service || r.sold_date; if (!a) return null; const d = (new Date(String(r.subscription_date_canceled).slice(0, 10) + 'T00:00') - new Date(String(a).slice(0, 10) + 'T00:00')) / 2629800000; return isFinite(d) ? Math.max(0, Math.round(d)) : null; };
        const accts = rowsIn.slice().sort((a, b) => K.valOf(b) - K.valOf(a));
        // (Save-attempt logging retired from this list per Isaac, Sep 2026.)
        const canSave = false;
        if (canSave) { state._saveAttemptsOnLoad = () => { if (overlay.isConnected) render(); }; saveAttemptsFor(accts.slice(0, 200).map(r => r.customer_id)); }
        const saveBtn = (r) => !canSave || !r.customer_id ? null : el('button', { class: 'text-[10px] font-bold whitespace-nowrap', style: { color: 'var(--accent)' }, onclick: (e) => { e.stopPropagation(); openSaveAttemptModal(r, () => { if (overlay.isConnected) render(); }); } }, (saveAttemptChip(r.customer_id) ? 'Log another' : 'Log save attempt'));
        const acctTable = el('div', { class: 'rounded-lg border', style: { borderColor: 'var(--border)' } },
          el('div', { class: 'px-3 py-2 flex items-center justify-between gap-2 flex-wrap', style: { background: 'var(--card-2)' } },
            el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Churned accounts \u00b7 ' + fmt.int(accts.length)),
            el('button', { class: 'text-[10px] font-bold', style: { color: 'var(--accent)' }, onclick: () => openReportingDrillModal({ chartTitle: 'Daily pulse \u00b7 Churned \u00b7 ' + dayLabel, sliceLabel: fmt.int(accts.length) + ' subscription' + (accts.length === 1 ? '' : 's') + ' \u00b7 ' + fmt.usd0(grand), rows: accts, formatValue: fmt.usd0 }) }, 'Full table \u2192')),
          narrow ? el('div', { class: 'flex flex-col', style: { maxHeight: '360px', overflowY: 'auto', overflowX: 'hidden' } }, ...accts.slice(0, 200).map(r => el('div', { class: 'px-3 py-2 border-t', style: { borderColor: 'var(--border)' } },
              el('div', { class: 'flex items-center justify-between gap-2' },
                el('div', { class: 'text-xs font-semibold truncate' }, nameOf(r), r.customer_id ? el('span', { class: 'text-[10px] text-muted- ml-1' }, '#' + r.customer_id) : null),
                el('div', { class: 'text-xs font-black tabular-nums whitespace-nowrap' }, fmt.usd0(K.valOf(r)))),
              el('div', { class: 'text-[10px]', style: { color: 'var(--text-muted)', overflowWrap: 'anywhere' } }, [(r.office_name || '').trim(), String(r.subscription || '').trim(), String(r.subscription_source || '').trim(), ageMo(r) == null ? '' : ageMo(r) + ' mo'].filter(Boolean).join(' · ')),
              el('div', { class: 'text-[10px]', style: { overflowWrap: 'anywhere' } }, reportingCancelReasonOf(r) || '\u2014'),
              canSave ? el('div', { class: 'flex items-center gap-2 mt-1' }, saveAttemptChip(r.customer_id), saveBtn(r)) : null)),
              accts.length > 200 ? el('div', { class: 'px-3 py-1.5 text-[10px] text-muted-' }, 'Showing 200 of ' + fmt.int(accts.length) + ' \u2014 open the full table for the rest') : null) :
          el('div', { style: { maxHeight: '320px', overflowY: 'auto', overflowX: 'hidden' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse', tableLayout: 'fixed' } },
            el('thead', {}, el('tr', {}, th('Customer'), th('Office'), th('Service'), th('Source'), th('ARR', true), th('Age', true), th('Reason'), canSave ? th('Save') : null)),
            el('tbody', {}, ...accts.slice(0, 200).map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
              el('td', { class: 'px-3 py-1.5 font-semibold', style: { overflowWrap: 'anywhere' } }, nameOf(r), r.customer_id ? el('span', { class: 'text-[10px] text-muted- ml-1' }, '#' + r.customer_id) : null),
              tdw((r.office_name || '').trim() || '\u2014'), tdw(String(r.subscription || '').trim() || '\u2014'), tdw(String(r.subscription_source || '').trim() || '\u2014'),
              td(fmt.usd0(K.valOf(r)), { right: true, bold: true }),
              td(ageMo(r) == null ? '\u2014' : ageMo(r) + ' mo', { right: true }),
              el('td', { class: 'px-3 py-1.5', style: { overflowWrap: 'anywhere' }, title: reportingCancelReasonOf(r) || '' }, reportingCancelReasonOf(r) || '\u2014'),
              canSave ? el('td', { class: 'px-3 py-1.5' }, el('div', { class: 'flex items-center gap-1.5 flex-wrap' }, saveAttemptChip(r.customer_id), saveBtn(r))) : null)),
              accts.length > 200 ? el('tr', {}, el('td', { class: 'px-3 py-1.5 text-[10px] text-muted-', colspan: 8 }, 'Showing 200 of ' + fmt.int(accts.length) + ' \u2014 open the full table for the rest')) : null))));
        return [
          el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mt-1', style: { color: 'var(--text-subtle)' } }, 'Where the churn came from'),
          el('div', { class: 'grid gap-3', style: { gridTemplateColumns: narrow ? '1fr' : 'repeat(auto-fit, minmax(260px, 1fr))' } }, mini('By cancel reason', byReason, 'Reason'), mini('By lead source', bySource, 'Source'), mini('By service', bySvc, 'Service')),
          acctTable,
        ];
      })();
      body.replaceChildren(
        el('div', { class: 'flex gap-2 flex-wrap' }, tile('sold'), tile('svc'), tile('cxl'), netTile),
        el('div', { class: 'text-[11px] text-muted-' }, K.label + ': ' + fmt.usd0(grand) + ' of ' + K.unit + ' across ' + fmt.int(rowsIn.length) + ' subscription' + (rowsIn.length === 1 ? '' : 's') + ' in ' + list.length + ' office' + (list.length === 1 ? '' : 's') + ' · click an office for the accounts'),
        !rowsIn.length ? el('div', { class: 'p-6 text-center text-xs text-muted-' }, 'Nothing ' + K.label.toLowerCase() + ' on this day.') :
        narrow ? el('div', { class: 'flex flex-col gap-2' }, ...list.map(([k, g]) => stack(k, g, false)), stack('RIDD · Total', all, true)) :
        el('div', { style: { overflowX: 'hidden' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
          el('thead', {}, el('tr', {}, th('Office'), th(K.col, true), th('Share', true), th(''), th('Subs', true), th('Avg / sub', true), th('Largest', true), th(K.extra))),
          el('tbody', {}, ...list.map(([k, g]) => row(k, g, false)), row('RIDD · Total', all, true)))),
        ...churnBlocks);
    };
    render();
    overlay.append(el('div', { class: 'card p-5 flex flex-col gap-3', style: { width: 'min(980px, 94vw)', maxHeight: '88vh', overflowY: 'auto', overflowX: 'hidden', touchAction: 'pan-y' } },
      el('div', { class: 'flex items-start justify-between gap-3' },
        el('div', {}, el('div', { class: 'text-[9px] uppercase tracking-widest', style: { color: 'var(--text-subtle)' } }, 'Daily pulse · by office'),
          el('div', { class: 'text-lg font-black' }, longDate || dayLabel)),
        el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×')),
      body));
    document.body.append(overlay);
  };
  const pulseCard = perfT('ov:pulse', () => {
    // Window: today / yesterday (one day, broken out by branch) or the last
    // 7 / 30 / 90 days (one bar per day). Per Isaac, Sep 2026.
    // Longer windows (per Isaac, Sep 30): This year / Last year / Custom range
    // bucket by MONTH (a custom range under ~3 months stays daily).
    // Window follows the Time range at the top of Reporting (per Isaac,
    // Sep 30 — the Pulse's own dropdown is gone).
    const _preset = (typeof reportingRangePreset === 'function' ? reportingRangePreset() : (state.reportingDateRange || 'all'));
    const spanRaw = ({ today: 'today', yesterday: 'yesterday', last_7: 7, last_30: 30, last_90: 90, ytd: 'thisyear', last_year: 'lastyear' })[_preset] || 'custom';
    const single = spanRaw === 'today' || spanRaw === 'yesterday';
    const rows = reportingFilterByOffice(scope.visible, office);
    const { isRealCancel } = reportingFilters();
    const today = new Date();
    if (spanRaw === 'yesterday') today.setDate(today.getDate() - 1);
    const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const longMode = spanRaw === 'thisyear' || spanRaw === 'lastyear' || spanRaw === 'custom';
    let rFrom = null, rTo = null;
    if (spanRaw === 'thisyear') { rFrom = today.getFullYear() + '-01-01'; rTo = iso(today); }
    else if (spanRaw === 'lastyear') { rFrom = (today.getFullYear() - 1) + '-01-01'; rTo = (today.getFullYear() - 1) + '-12-31'; }
    else if (spanRaw === 'custom') {
      // All time / Last 12 months / Custom: the top bar's bounds; an open
      // start = the earliest sale, an open end = today.
      rFrom = scope.dateStart || null; rTo = scope.dateEnd || iso(today);
      if (!rFrom) { let m = null; for (const r of rows) { const d = String(r.sold_date || '').slice(0, 10); if (d && (!m || d < m)) m = d; } rFrom = m || (today.getFullYear() + '-01-01'); }
      if (rTo < rFrom) { const t = rFrom; rFrom = rTo; rTo = t; }
    }
    const monthly = longMode && (spanRaw !== 'custom' || (Date.parse(rTo) - Date.parse(rFrom)) / 86400000 > 92);   // This / Last year always by month
    const days = [];
    // This year by month runs Jan → Dec (per Isaac): the months still ahead
    // show empty, so flipping to Last year lines up month for month.
    const bucketTo = spanRaw === 'thisyear' ? today.getFullYear() + '-12-31' : rTo;
    if (longMode && monthly) { let y = Number(rFrom.slice(0, 4)), m = Number(rFrom.slice(5, 7)); const ey = Number(bucketTo.slice(0, 4)), em = Number(bucketTo.slice(5, 7)); while (y < ey || (y === ey && m <= em)) { days.push(y + '-' + String(m).padStart(2, '0')); m++; if (m > 12) { m = 1; y++; } } }
    else if (longMode) { for (let d = new Date(rFrom + 'T00:00'); iso(d) <= rTo; d.setDate(d.getDate() + 1)) days.push(iso(d)); }
    else { const n = single ? 1 : ([7, 30, 90].includes(Number(spanRaw)) ? Number(spanRaw) : 30); for (let i = n - 1; i >= 0; i--) { const d = new Date(today); d.setDate(d.getDate() - i); days.push(iso(d)); } }
    const span = days.length;
    const idx = new Map(days.map((d, i) => [d, i]));
    // A date → its bucket (month key in monthly mode), only inside the window.
    const keyOf = (d) => { if (!d) return null; if (longMode && (d < rFrom || d > rTo)) return null; return monthly ? d.slice(0, 7) : d; };
    // Unit (per Isaac, Sep 23): Revenue (default: sold = contract value, serviced / churned = ARR) or Subs (counts). Toggle in the header.
    const unitSubs = state._pulseUnit === 'subs';
    const sold = new Array(span).fill(0), serviced = new Array(span).fill(0), churned = new Array(span).fill(0);
    const soldRows = days.map(() => []), svcRows = days.map(() => []), cxlRows = days.map(() => []);
    // Production only (per Isaac, Sep 30 — reconciled to the FieldRoutes
    // Sales Report): Sold = initial Pending or Completed (FieldRoutes'
    // "Pending / Serviced"); one-time services and renewal sources are OUT by
    // default, each a toggle to add back as extra production.
    const inclOne = false, inclRen = false;   // toggles retired (per Isaac, Sep 30): Sold / Serviced = new recurring production only
    const _ex = { notStarted: { n: 0, v: 0 }, ren: { n: 0, v: 0 }, one: { n: 0, v: 0 } };   // what Sold left out, for the ⓘ
    const _recMap = reportingServiceRecurringMap();
    const _isRec = (r) => reportingRecurringMode() === 'arv' ? (Number(r.annual_recurring_value) || 0) > 0 : !!_recMap.get(r.subscription);
    const _isRen = (r) => typeof reportingSourceClass === 'function' && reportingSourceClass(reportingSourceOf(r)) === 'renewal';
    const _pendSvc = (r) => { const ist = String(r.initial_status || '').toLowerCase(); return !ist || ist === 'pending' || ist === 'completed'; };
    for (const r of rows) {
      // Churn is the BOOK (per Isaac): every real recurring cancel counts —
      // renewals included — whatever the production toggles say.
      const cd = keyOf(String(r.subscription_date_canceled || '').slice(0, 10));
      if (cd && idx.has(cd) && isRealCancel(r)) { const i = idx.get(cd); churned[i] += unitSubs ? 1 : (Number(r.annual_recurring_value) || 0); cxlRows[i].push(r); }
      // Sold / Serviced = new production: renewals (revenue we already had,
      // re-contracted) and one-time services only when toggled on.
      const _sdk = keyOf(String(r.sold_date || '').slice(0, 10)), _inWin = _sdk && idx.has(_sdk);
      if (_inWin && !_pendSvc(r)) { _ex.notStarted.n++; _ex.notStarted.v += Number(r.subscription_contract_value) || 0; }
      if (!inclRen && _isRen(r)) { if (_inWin && _pendSvc(r)) { _ex.ren.n++; _ex.ren.v += Number(r.subscription_contract_value) || 0; } continue; }
      if (!inclOne && !_isRec(r)) { if (_inWin && _pendSvc(r)) { _ex.one.n++; _ex.one.v += Number(r.subscription_contract_value) || 0; } continue; }
      const sd = _pendSvc(r) ? keyOf(String(r.sold_date || '').slice(0, 10)) : null;
      if (idx.has(sd)) { const i = idx.get(sd); sold[i] += unitSubs ? 1 : (Number(r.subscription_contract_value) || 0); soldRows[i].push(r); }
      const initDone = String(r.initial_status || '').toLowerCase() === 'completed' || !!r.initial_serviced_date;
      const svd = initDone ? keyOf(String(r.initial_serviced_date || r.initial_service || '').slice(0, 10)) : '';
      if (svd && idx.has(svd)) { const i = idx.get(svd); serviced[i] += unitSubs ? 1 : (Number(r.annual_recurring_value) || 0); svcRows[i].push(r); }
    }
    const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
    // Months that haven't happened yet draw nothing (not a drop to zero).
    if (monthly && spanRaw === 'thisyear') { const curM = iso(today).slice(0, 7); days.forEach((d, i) => { if (d > curM) { sold[i] = null; serviced[i] = null; churned[i] = null; } }); }
    const id = 'rptPulse' + (office !== 'all' ? '_' + String(office).replace(/\W/g, '') : '');
    const cvsWrap = el('div', { style: { position: 'relative', height: '260px', width: '100%' } }, el('canvas', { id }));
    const isDark = state.theme === 'dark';
    // Sold is a positive number, so it reads green (per Isaac); serviced is the deep teal so the two don't blur.
    const C = { sold: '#5F6C5B', svc: '#8E9C8A', cxl: '#DC2626' };
    setTimeout(() => {
      if (typeof Chart === 'undefined') return;
      const cvsEl = document.getElementById(id); if (!cvsEl) return;
      if (_chartInstances[id]) { _chartInstances[id].destroy(); delete _chartInstances[id]; }
      const txt = isDark ? '#C9C9BE' : '#555', grid = isDark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)';
      const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const lbl = days.map(d => { if (monthly) return MON[Number(d.slice(5, 7)) - 1] + " '" + d.slice(2, 4); const dt = new Date(d + 'T00:00'); return (dt.getMonth() + 1) + '/' + dt.getDate(); });
      // Long-form date (per Isaac): "Wednesday, September 6th, 2026" — tooltip title and the drill header.
      const longDate = (i) => { if (monthly) { const dt = new Date(days[i] + '-01T00:00'); return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); } const dt = new Date(days[i] + 'T00:00'); const n = dt.getDate(); const sfx = (n % 10 === 1 && n !== 11) ? 'st' : (n % 10 === 2 && n !== 12) ? 'nd' : (n % 10 === 3 && n !== 13) ? 'rd' : 'th'; return dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long' }) + ' ' + n + sfx + ', ' + dt.getFullYear(); };
      // Single day: one grouped bar per branch (sold / serviced / churned)
      // instead of a lone bar — the day's story is WHERE it happened.
      let labels = lbl, dsSold = sold, dsSvc = serviced, dsCxl = churned;
      if (single) {
        const ofc = (r) => (r.office_name || '').trim() || 'Unassigned';
        const agg = new Map();
        const add = (set, k, valOf) => { for (const r of set) { const o = ofc(r); if (!agg.has(o)) agg.set(o, { sold: 0, svc: 0, cxl: 0 }); agg.get(o)[k] += valOf(r); } };
        add(soldRows[0], 'sold', (r) => unitSubs ? 1 : (Number(r.subscription_contract_value) || 0));
        add(svcRows[0], 'svc', (r) => unitSubs ? 1 : (Number(r.annual_recurring_value) || 0));
        add(cxlRows[0], 'cxl', (r) => unitSubs ? 1 : (Number(r.annual_recurring_value) || 0));
        const list = [...agg.entries()].sort((a, b) => (b[1].sold + b[1].svc) - (a[1].sold + a[1].svc));
        labels = list.map(([k]) => k); dsSold = list.map(([, v]) => v.sold); dsSvc = list.map(([, v]) => v.svc); dsCxl = list.map(([, v]) => v.cxl);
      }
      _chartInstances[id] = new Chart(cvsEl.getContext('2d'), {
        data: { labels, datasets: single ? [
          { type: 'bar', label: 'Sold', data: dsSold, backgroundColor: C.sold, borderWidth: 0 },
          { type: 'bar', label: unitSubs ? 'Serviced' : 'Serviced (new ARR)', data: dsSvc, backgroundColor: C.svc, borderWidth: 0 },
          { type: 'bar', label: unitSubs ? 'Churned' : 'Churned (ARR)', data: dsCxl, backgroundColor: C.cxl, borderWidth: 0 },
        ] : [
          // Per Isaac (Sep 29): Serviced = bars; Sold = green line, Churned =
          // red line — the goal is Sold riding above Churned. The gap between
          // the two lines is shaded green where Sold leads, red where it trails.
          // (Dataset order stays sold / serviced / churned for the click drill.)
          { type: 'line', label: 'Sold', data: sold, borderColor: C.sold, backgroundColor: C.sold, borderWidth: 2.5, tension: 0.3, pointRadius: 2, order: 1,
            fill: { target: 2, above: 'rgba(95,108,91,.10)', below: 'rgba(220,38,38,.12)' } },
          { type: 'bar', label: unitSubs ? 'Serviced' : 'Serviced (new ARR)', data: serviced, backgroundColor: C.svc, borderWidth: 0, order: 3 },
          { type: 'line', label: unitSubs ? 'Churned' : 'Churned (ARR)', data: churned, borderColor: C.cxl, backgroundColor: C.cxl, borderWidth: 2.5, tension: 0.3, pointRadius: 2, order: 2, fill: false },
          // Net book change (per Isaac, Nov 24): serviced − churned for each bar — above zero the book grew that
          // period, below zero it shrank. Dashed ink line; the same number the tooltip footer already gave.
          { type: 'line', label: 'Net (serviced \u2212 churned)', data: serviced.map((v, i) => (Number(v) || 0) - (Number(churned[i]) || 0)), borderColor: txt, backgroundColor: txt, borderWidth: 1.8, borderDash: [5, 4], tension: 0.3, pointRadius: 0, order: 0, fill: false },
        ] },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
          onClick: (evt, els) => {
            if (!els || !els.length) return;
            const i = single ? 0 : els[0].index, dsi = els[0].datasetIndex;
            if (!soldRows[i].length && !svcRows[i].length && !cxlRows[i].length) return;
            openPulseDayDrill(lbl[i], longDate(i), { sold: soldRows[i], svc: svcRows[i], cxl: cxlRows[i] }, dsi === 0 ? 'sold' : dsi === 2 ? 'cxl' : 'svc');
          },
          plugins: { legend: { position: 'bottom', labels: { color: txt, boxWidth: 10, font: { size: 10 } } },
            tooltip: { callbacks: {
              // Long-form date in the tooltip title (per Isaac): "Wednesday, September 6th, 2026".
              title: (items) => { const i = items && items[0] ? items[0].dataIndex : -1; return i < 0 ? '' : single ? (labels[i] + ' · ' + longDate(0)) : longDate(i); },
              label: (c) => ' ' + c.dataset.label + ': ' + (unitSubs ? Math.round(c.parsed.y).toLocaleString() : '$' + Math.round(c.parsed.y).toLocaleString()),
              // Net = Serviced − Churned (per Isaac, Sep 30): what the recurring
              // book actually gained — sold-but-not-started isn't in the book yet.
              footer: (items) => { const i = items && items[0] ? items[0].dataIndex : -1; if (i < 0) return ''; const n = (Number(dsSvc[i]) || 0) - (Number(dsCxl[i]) || 0); return ' Net (serviced − churned): ' + (n < 0 ? '−' : '') + (unitSubs ? '' : '$') + Math.round(Math.abs(n)).toLocaleString(); } } } },
          scales: { x: { ticks: { color: txt, maxTicksLimit: span > 30 ? 15 : 31 }, grid: { display: false } },
                    y: { beginAtZero: true, ticks: { color: txt, callback: v => { if (unitSubs) return v; const a = Math.abs(v), sg = v < 0 ? '\u2212' : ''; return sg + (a >= 1e6 ? '$' + (Math.round(a / 1e5) / 10).toString().replace(/\.0$/, '') + 'M' : a >= 1000 ? '$' + Math.round(a / 1000) + 'k' : '$' + a); } }, grid: { color: grid } } } },
      });
    }, 50);
    // The three headline numbers open the same drill for the WHOLE window
    // (per Isaac — tap Churned to see the day's/window's lost accounts,
    // where they came from and what each branch lost).
    const flat = (arr) => arr.reduce((a, x) => a.concat(x), []);
    const winLabel = single ? (spanRaw === 'today' ? 'Today' : 'Yesterday') : spanRaw === 'thisyear' ? 'This year' : spanRaw === 'lastyear' ? 'Last year' : spanRaw === 'custom' ? (_preset === 'custom' ? rFrom + ' → ' + rTo : scope.dateLabel) : 'Last ' + span + ' days';
    const winLong = single ? (() => { const dt = new Date(days[0] + 'T00:00'); return dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); })() : longMode ? winLabel + ' \u00b7 ' + rFrom + ' \u2192 ' + rTo : winLabel + ' \u00b7 ' + days[0] + ' \u2192 ' + days[days.length - 1];
    const openWindow = (kind) => openPulseDayDrill(winLabel, winLong, { sold: flat(soldRows), svc: flat(svcRows), cxl: flat(cxlRows) }, kind);
    const unitBtn = (v, l) => el('button', { type: 'button', 'data-active': String((state._pulseUnit === 'subs') === (v === 'subs')), onclick: () => { state._pulseUnit = v; mountApp(); } }, l);
    const unitToggle = el('div', { class: 'pill-tabs' }, unitBtn('rev', 'Revenue'), unitBtn('subs', 'Subs'));
    // ⓘ math breakdown for the selected window (per Isaac, Sep 30).
    const pulseInfo = (() => {
      const f = (v) => unitSubs ? fmt.int(v) : fmt.usd0(v);
      const subsW = (n) => fmt.int(n) + (n === 1 ? ' sub' : ' subs');
      const fv = (o) => subsW(o.n) + ' · ' + fmt.usd0(o.v);
      const S1 = sum(sold), S2 = sum(serviced), S3 = sum(churned), N = S2 - S3;
      const cnt = (a) => a.reduce((t, x) => t + x.length, 0);
      const desc = [
        'Window: ' + winLong + (office !== 'all' ? ' · ' + officeLabel(office) : ' · all offices') + ' · ' + (unitSubs ? 'counting subscriptions' : 'dollars') + (monthly ? ' · one bar per month' : ' · one bar per day'),
        '',
        'SOLD = ' + f(S1) + ' (' + subsW(cnt(soldRows)) + ')',
        '  Subscriptions SOLD in the window (sold date) whose initial appointment is Pending or Completed — FieldRoutes’ “Pending / Serviced” Sales Report.' + (unitSubs ? '' : ' Value = contract value (12-month basis).'),
        '  Left out: ' + fv(_ex.notStarted) + ' never started (No Appointment / Cancelled / No Show initial)'
          + ' · ' + fv(_ex.ren) + ' renewals (revenue we already had, re-contracted)'
          + ' · ' + fv(_ex.one) + ' one-time services (not recurring).',
        '',
        'SERVICED = ' + f(S2) + ' (' + subsW(cnt(svcRows)) + ')',
        '  Subscriptions whose FIRST service was completed in the window (initial service date) — the ARR that actually entered the book. Renewals and one-time services left out, same as Sold.' + (unitSubs ? '' : ' Value = annual recurring value.'),
        '',
        'CHURNED = ' + f(S3) + ' (' + subsW(cnt(cxlRows)) + ')',
        '  Recurring subscriptions CANCELLED in the window (cancel date) — renewals included. One-time services never count, and cancel reasons excluded in Configurations (e.g. combined into another subscription) don’t either.' + (unitSubs ? '' : ' Value = annual recurring value.'),
        '',
        'NET = Serviced − Churned = ' + f(S2) + ' − ' + f(S3) + ' = ' + (N < 0 ? '−' : '') + f(Math.abs(N)),
        '  What the recurring book gained. Sold minus Serviced (' + (S1 - S2 < 0 ? '−' : '') + f(Math.abs(S1 - S2)) + ') is timing (sold but not yet serviced, or serviced this window from an earlier sale)' + (unitSubs ? '.' : ' plus initial charges, which are in contract value but not in ARR.'),
      ].join('\n');
      const b = el('span', { class: 'inline-flex items-center justify-center rounded-full text-[9px] font-bold ml-1.5', style: { width: '14px', height: '14px', background: 'var(--card-2)', color: 'var(--text-muted)', cursor: 'help', verticalAlign: 'middle' } }, 'ⓘ');
      if (typeof attachExplainer === 'function') attachExplainer(b, { title: 'Daily Pulse · the math', desc });
      return b;
    })();
    // Growth vs churn scorecard (per Isaac, Nov 23 — "no one cares day to day how much sold / serviced / churned"):
    // two rows × three rolling windows ending today (7 days, 30 days, 12 months), each as $ (or subs) and a % of the
    // book at the window's start. Growth = new recurring ARR that got its first service (the Serviced rule above);
    // Churn = recurring ARR cancelled (the Churned rule above). The book = recurring subs whose first service was done
    // by the start date and not cancelled by then. Office filter applies; the date range at the top does not — the
    // three windows are fixed so the card reads the same every day. Click a number for the accounts.
    const growthGrid = perfT('ov:growth', () => {
      const now = new Date();
      const end = iso(now);
      const back = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); return iso(d); };
      const valOf = (r) => unitSubs ? 1 : (Number(r.annual_recurring_value) || 0);
      const svcDate = (r) => { const done = String(r.initial_status || '').toLowerCase() === 'completed' || !!r.initial_serviced_date; return done ? String(r.initial_serviced_date || r.initial_service || r.sold_date || '').slice(0, 10) : ''; };
      const cxlDate = (r) => String(r.subscription_date_canceled || '').slice(0, 10);
      const measure = (start, end) => {
        // Churn % is churn FROM THE STARTING BOOK ÷ that book (per Isaac, Nov 24 — the 12-month read was 48% vs 33.8% on
        // Retention because cancels of accounts that only joined during the window were divided by a book that didn't
        // hold them). Those new-account cancels are kept and shown as their own line; the $ total is unchanged.
        let book = 0; const add = [], cxl = [], cxlBook = [], cxlNew = []; let addV = 0, cxlV = 0, cxlBookV = 0, cxlNewV = 0;
        for (const r of rows) {
          const sv = svcDate(r), cd = cxlDate(r);
          const inBook = (Number(r.annual_recurring_value) || 0) > 0 && sv && sv <= start && (!cd || cd > start);
          if (inBook) book += valOf(r);
          if (sv && sv > start && sv <= end && !_isRen(r) && _isRec(r)) { add.push(r); addV += valOf(r); }
          if (cd && cd > start && cd <= end && isRealCancel(r)) { cxl.push(r); cxlV += valOf(r); if (inBook) { cxlBook.push(r); cxlBookV += valOf(r); } else { cxlNew.push(r); cxlNewV += valOf(r); } }
        }
        return { start, book, add, cxl, addV, cxlV, cxlBook, cxlNew, cxlBookV, cxlNewV };
      };
      const wins = [['7 days', back(7)], ['30 days', back(30)], ['12 months', back(365)]].map(([label, start]) => {
        return Object.assign(measure(start, end), { label });
      });
      const pct = (v, b) => b > 0 ? (Math.round(v / b * 1000) / 10).toFixed(1) + '%' : '—';
      const money = (v) => unitSubs ? fmt.int(v) : (Math.abs(v) >= 1e6 ? '$' + (Math.round(v / 1e4) / 100).toFixed(2) + 'M' : fmt.usd0(v));
      const cell = (w, kind) => {   // (growth / churn cells — kept for the drill labels; the header shows netCell)
        if (kind === 'cxl') {
          // $ = every counted cancel in the window; % = cancels from the starting book ÷ that book; the small line under
          // it = what accounts that joined during the window already cancelled (not in the %).
          return el('div', { style: { textAlign: 'right', padding: '0 2px' } },
            el('button', { type: 'button', style: { cursor: 'pointer', background: 'none', border: 0, padding: 0 },
                title: 'Recurring ARR cancelled in the last ' + w.label + ' (' + w.start + ' \u2192 ' + end + '). % = ' + money(w.cxlBookV) + ' cancelled from the ' + money(w.book) + ' book on ' + w.start + ' (accounts already serviced by then) \u2014 the Retention tab\u2019s way of reading attrition. Click for every cancel.',
                onclick: () => openPulseDayDrill('Last ' + w.label, 'Last ' + w.label + ' \u00b7 ' + w.start + ' \u2192 ' + end, { sold: [], svc: w.add, cxl: w.cxl }, kind) },
              el('span', { class: 'text-sm font-black tabular-nums', style: { color: C.cxl } }, money(w.cxlV)),
              el('span', { class: 'tabular-nums', style: { color: C.cxl, fontSize: '11px', fontWeight: 700, marginLeft: '6px' } }, pct(w.cxlBookV, w.book))),
            w.cxlNewV ? el('button', { type: 'button', class: 'block tabular-nums', style: { marginLeft: 'auto', cursor: 'pointer', background: 'none', border: 0, padding: 0, fontSize: '10px', color: 'var(--text-muted)' },
                title: 'Accounts first serviced during the window that already cancelled \u2014 included in the $ above, not in the % (they weren\u2019t in the starting book). Click for them.',
                onclick: () => openPulseDayDrill('Last ' + w.label + ' \u00b7 new accounts', 'New accounts cancelled \u00b7 ' + w.start + ' \u2192 ' + end, { sold: [], svc: [], cxl: w.cxlNew }, kind) },
              'incl. ' + money(w.cxlNewV) + ' new accts') : null);
        }
        const v = kind === 'svc' ? w.addV : w.cxlV, color = kind === 'svc' ? C.sold : C.cxl;
        const net = w.addV - w.cxlV;
        return el('button', { type: 'button', style: { textAlign: 'right', cursor: 'pointer', background: 'none', border: 0, padding: '0 2px' },
            title: (kind === 'svc' ? 'New recurring ARR serviced' : 'Recurring ARR churned') + ' in the last ' + w.label + ' (' + w.start + ' → ' + end + '), as a share of the ' + money(w.book) + ' book on ' + w.start + '. Net: ' + (net < 0 ? '−' : '+') + money(Math.abs(net)) + ' (' + (net < 0 ? '−' : '+') + pct(Math.abs(net), w.book) + '). Click for the accounts.',
            onclick: () => openPulseDayDrill('Last ' + w.label, 'Last ' + w.label + ' · ' + w.start + ' → ' + end, { sold: [], svc: w.add, cxl: w.cxl }, kind) },
          el('span', { class: 'text-sm font-black tabular-nums', style: { color } }, money(v)),
          el('span', { class: 'tabular-nums', style: { color, fontSize: '11px', fontWeight: 700, marginLeft: '6px' } }, pct(v, w.book)));
      };
      // One row (per Isaac, Nov 24 — "consolidate down to net growth"): net = new recurring ARR serviced minus recurring
      // ARR cancelled in the window, and that as a % of the book at the window's start. Green when the book grew, red
      // when it shrank; the growth and churn behind it are on the hover, and a click opens the accounts.
      const netCell = (w) => {
        const net = w.addV - w.cxlV, color = net < 0 ? C.cxl : C.sold;
        const sign = net < 0 ? '\u2212' : '+';
        return el('button', { type: 'button', style: { textAlign: 'right', cursor: 'pointer', background: 'none', border: 0, padding: '0 2px' },
            title: 'Last ' + w.label + ' (' + w.start + ' \u2192 ' + end + '): ' + money(w.addV) + ' new serviced \u2212 ' + money(w.cxlV) + ' churned'
              + (w.cxlNewV ? ' (' + money(w.cxlNewV) + ' of it from accounts that joined in the window)' : '') + ', against the ' + money(w.book) + ' book on ' + w.start + '. Click for the accounts.',
            onclick: () => openPulseDayDrill('Last ' + w.label, 'Last ' + w.label + ' \u00b7 ' + w.start + ' \u2192 ' + end, { sold: [], svc: w.add, cxl: w.cxl }, net < 0 ? 'cxl' : 'svc') },
          el('span', { class: 'text-sm font-black tabular-nums', style: { color } }, sign + money(Math.abs(net))),
          el('span', { class: 'tabular-nums', style: { color, fontSize: '11px', fontWeight: 700, marginLeft: '6px' } }, w.book > 0 ? sign + pct(Math.abs(net), w.book) : '\u2014'));
      };
      const lab = (t, color) => el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color, alignSelf: 'center' } }, t);
      // Phones (per Isaac, Dec 12 2026: "on mobile daily pulse we need to fix those numbers above the graph"): the four
      // columns did not fit, so the minus sign and the dollars broke onto two lines. Three equal boxes instead, each
      // one window: its label, the net with its sign on one line (thousands as K), and the % of the book under it.
      // Same numbers, same click for the accounts.
      let _gPhone = false; try { _gPhone = window.matchMedia('(max-width: 640px)').matches; } catch (e) { _gPhone = false; }
      if (_gPhone) {
        // Phones (per Isaac, Dec 12 2026, from the "Daily Pulse on a phone" mockups: "do option b"): one number first,
        // the book today, with what moved it over the window picked (7 days, 30 days, 12 months): the book at the
        // start, plus new serviced, minus churned. Those are the same figures the three boxes showed. The book today is
        // read the same way as the starting book (serviced, recurring, not cancelled, as of today); when it differs
        // from start + new − churned the difference is shown as its own line, never folded into another, so the lines
        // always add up to the headline. New serviced and Churned open their accounts.
        const short = (v) => unitSubs ? fmt.int(v) : (Math.abs(v) >= 1e6 ? '$' + (Math.round(v / 1e4) / 100).toFixed(2) + 'M' : Math.abs(v) >= 1e4 ? '$' + Math.round(v / 1e3) + 'K' : fmt.usd0(v));
        const wi = [0, 1, 2].includes(Number(state._pulseWin)) && state._pulseWin != null ? Number(state._pulseWin) : 1, w = wins[wi];
        const bookNow = measure(end, end).book, net = w.addV - w.cxlV, other = bookNow - (w.book + net), color = net < 0 ? C.cxl : C.sold, sign = net < 0 ? '−' : '+';
        const mx = Math.max(1, w.book, bookNow);
        const open = (kind) => () => openPulseDayDrill('Last ' + w.label, 'Last ' + w.label + ' · ' + w.start + ' → ' + end, { sold: [], svc: w.add, cxl: w.cxl }, kind);
        const line = (label, val, o) => { o = o || {}; return el(o.go ? 'button' : 'div', Object.assign({ 'data-pulse-line': o.id || label, title: o.tip || '', style: { display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '8px 0', borderTop: (o.bold ? '2px solid var(--text)' : '1px solid var(--border)'), background: 'none', textAlign: 'left', cursor: o.go ? 'pointer' : 'default' } }, o.go ? { type: 'button', onclick: o.go } : {}),
          el('span', { style: { width: '112px', flexShrink: '0', fontSize: '12px', fontWeight: o.bold ? '800' : '600', color: o.bold ? 'var(--text)' : 'var(--text-muted)', textDecoration: o.go ? 'underline' : 'none', textDecorationColor: 'var(--border-2)', textUnderlineOffset: '3px' } }, label),
          el('div', { style: { flex: '1 1 0', minWidth: '0', height: '8px', borderRadius: '3px', background: 'var(--card-2)', overflow: 'hidden' } }, el('div', { style: { width: Math.max(0, Math.min(100, Math.round(Math.abs(o.v) / mx * 100))) + '%', height: '100%', background: o.color || 'var(--text-muted)' } })),
          el('span', { class: 'tabular-nums', style: { width: '78px', flexShrink: '0', textAlign: 'right', fontSize: '13px', fontWeight: o.bold ? '800' : '700', color: o.color && !o.bold ? o.color : 'var(--text)' } }, val)); };
        return el('div', { 'data-pulse-net': 'phone', 'data-pulse-win': String(wi), style: { width: '100%', flex: '1 1 100%', minWidth: '0' } },
          // Just the figure and its unit (per Isaac, Dec 14 2026: "get rid of the descriptions next to the 38.41m ... Get rid
          // of the book today description too and then just add an ARR to the right of the M"). The net change and the
          // "net in the last …" line were here; the lines below still show the start, what came in, what left and today.
          el('div', { style: { display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' } },
            el('span', { class: 'font-display tabular-nums', 'data-pulse-book': '1', style: { fontSize: '36px', lineHeight: '1.1' } }, short(bookNow)),
            el('span', { class: 'font-display', 'data-pulse-unit': '1', style: { fontSize: '18px', lineHeight: '1.1', color: 'var(--text-muted)' } }, unitSubs ? 'SUBS' : 'ARR')),
          el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '6px', marginBottom: '6px' } }, ...wins.map((x, k) => el('button', { type: 'button', 'data-pulse-pick': String(k), 'aria-pressed': k === wi ? 'true' : 'false',
            style: { minHeight: '34px', borderRadius: 'var(--r-ctl)', fontSize: '12px', fontWeight: '700', border: '1px solid ' + (k === wi ? 'var(--text)' : 'var(--border)'), background: k === wi ? 'var(--text)' : 'var(--card)', color: k === wi ? 'var(--bg, #fff)' : 'var(--text)' }, onclick: () => { state._pulseWin = k; mountApp(); } }, x.label))),
          line('Book on ' + w.start.slice(5).replace('-', '/'), short(w.book), { id: 'start', v: w.book }),
          line('+ New serviced', '+' + short(w.addV), { id: 'new', v: w.addV, color: C.sold, go: open('svc') }),
          line('− Churned', '−' + short(w.cxlV), { id: 'churn', v: w.cxlV, color: C.cxl, go: open('cxl') }),
          Math.abs(other) >= (unitSubs ? 0.5 : 0.5) ? line('Other changes', (other < 0 ? '−' : '+') + short(Math.abs(other)), { id: 'other', v: other, tip: 'The book today less (starting book + new serviced − churned): accounts that moved for another reason, such as renewals, a changed annual value, or a cancel that is not counted as churn.' }) : null,
          line(unitSubs ? 'Active today' : 'Book today', short(bookNow), { id: 'now', v: bookNow, bold: true, color: 'var(--text)' }));
      }
      return el('div', { style: { display: 'grid', gridTemplateColumns: 'auto repeat(3, minmax(96px, auto))', columnGap: '14px', rowGap: '2px', alignItems: 'baseline' } },
        el('div', {}), ...wins.map(w => el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)', textAlign: 'right' } }, w.label)),
        lab('Net growth', 'var(--text-subtle)'), ...wins.map(netCell));
    });
    return el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-center justify-between gap-3 flex-wrap mb-2' },
        el('div', {},
          el('div', { class: 'text-sm font-bold', title: (single ? 'By office: contract value SOLD (green) · ARR of accounts that received their first service (teal) · ARR that CHURNED (red). Click a bar for the day.' : 'Each day: contract value SOLD (green bars) · ARR of accounts that received their first service (teal) · ARR that CHURNED (red). Click a bar or point for the accounts.') }, 'Daily Pulse' + (monthly ? ' · by month' : '') + (office !== 'all' ? ' · ' + officeLabel(office) : ''), pulseInfo)),
        el('div', { class: 'flex items-center gap-4 flex-wrap' },
          growthGrid,
          unitToggle)),
      cvsWrap);
  });

  // ── Branch scorecard (per Isaac, Nov 24): every branch on one table, under the ARR bar. Book numbers use the same
  // rules as the Daily Pulse scorecard (new ARR = first service in the last 12 months, renewals out; churn = counted
  // cancels of accounts already in the book 12 months ago ÷ that book). The last three columns are this year's new
  // sales by who sold them — Office Staff, Technicians, Sales Reps (D2D). Always all branches — the
  // office filter doesn't narrow it. Best three in a column read green, worst three red. Click a header to sort.
  const branchScorecard = perfT('ov:branches', () => {
    // Follows the tab's date range (per Isaac, Dec 23 2026: "all metrics should follow that date range drop down"), with the
    // book rows (Active ARR, share, customers, accounts, ACV) always the WHOLE active book today — his pick: "Whole book
    // today". The date filter narrows rows to subs first serviced in the range, so the book reads an unfiltered pass.
    const _dated = !!(scope.dateStart || scope.dateEnd);
    const dataBook = !_dated ? dataA : refMemo('ov:brBook', [scope.visible, state.reportingServiceConfig, window._riddMutRev || 0], 600000, () => reportingChartData(scope.visible, state.reportingServiceConfig));
    const sl = ((dataBook.slices && dataBook.slices.rarrOffice) || []);
    if (office !== 'all' || inCompare || sl.length < 2) return null;
    const { isRealCancel } = reportingFilters();
    const _recMapB = typeof reportingServiceRecurringMap === 'function' ? reportingServiceRecurringMap() : new Map();
    const isRec = (r) => reportingRecurringMode() === 'arv' ? (Number(r.annual_recurring_value) || 0) > 0 : !!_recMapB.get(r.subscription);
    const isRen = (r) => typeof reportingSourceClass === 'function' && reportingSourceClass(reportingSourceOf(r)) === 'renewal';
    const now = new Date(), isoD = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    // The period: the range picked (All time = from the first sale). "Book at the start" is the day before it begins.
    const end = scope.dateEnd && scope.dateEnd < isoD(now) ? scope.dateEnd : isoD(now);
    const st = scope.dateStart ? (() => { const d = new Date(scope.dateStart + 'T12:00'); d.setDate(d.getDate() - 1); return isoD(d); })() : '0000-00-00';
    const _p0 = scope.dateStart || '0000-00-00';
    // The office numbers are kept between renders while the data, range and rules are unchanged (Dec 28 2026 speed
    // sweep: the Book / Growth / Economics switch and every other click on the tab rebuilt them, ~400 ms each time).
    // Each render gets its own copies, so sorting the table never touches the kept ones.
    const _canQb = typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role) || (typeof devSampleData === 'function' && devSampleData());
    if (_canQb && typeof putisMonthly === 'function' && !putisMonthly() && typeof reportingLoadLedger === 'function' && !state._ledgerLoading) { try { reportingLoadLedger(); } catch (e) { /* P&L feed not reachable */ } }
    const _brDeps = [scope.visible, dataBook, st, end, _p0, scope.datePreset, _canQb, typeof putisMonthly === 'function' ? putisMonthly() : null, typeof putisUnitMonthly === 'function' ? putisUnitMonthly() : null,
      state.reportingCancelConfig, state.reportingSourceConfig, state.reportingServiceConfig, typeof _retenMemoKey === 'function' ? _retenMemoKey() : '', window._riddMutRev || 0, new Date().toDateString()];
    const _brK = refMemo('ov:brRows', _brDeps, 300000, () => {
    const B = new Map(); const get = (k) => B.get(k) || B.set(k, { book: 0, add: 0, cxlBook: 0, cxlAll: 0, office: 0, tech: 0, d2d: 0, bookN: 0, cxlBookN: 0 }).get(k);
    for (const r of (scope.visible || [])) {
      const k = r.office_name || 'Unspecified', arr = Number(r.annual_recurring_value) || 0;
      const done = String(r.initial_status || '').toLowerCase() === 'completed' || !!r.initial_serviced_date;
      const sv = done ? String(r.initial_serviced_date || r.initial_service || r.sold_date || '').slice(0, 10) : '', cd = String(r.subscription_date_canceled || '').slice(0, 10);
      const inBook = arr > 0 && sv && sv <= st && (!cd || cd > st);
      const g = get(k);
      if (inBook) { g.book += arr; if (isRec(r)) g.bookN++; }
      // New sales this year by who sold them (per Isaac, Nov 24 — the mix across rep types): sold this year, renewals
      // out, initial pending or serviced — the same "new sale" rule the Marketing tab and the leaderboard use.
      const _sd = String(r.sold_date || '').slice(0, 10);
      if (_sd >= _p0 && _sd <= end && !isRen(r) && (done || String(r.initial_status || '').trim().toLowerCase() === 'pending')) {
        const t = String(r.sold_by_type || '').trim();
        if (t === 'Office Staff') g.office++; else if (t === 'Technician') g.tech++; else if (t === 'Sales Rep') g.d2d++;
      }
      if (sv && sv > st && sv <= end && !isRen(r) && isRec(r)) g.add += arr;
      if (cd && cd > st && cd <= end && isRealCancel(r)) { g.cxlAll += arr; if (inBook) { g.cxlBook += arr; g.cxlBookN++; } }
    }
    const custBy = new Map(((dataBook.slices && dataBook.slices.custOffice) || []).map(x => [x.label, x.value]));
    // Churn is the Retention tab's own number for that office (per Isaac, Nov 24 — "do they line up?"): trailing-12-month
    // attrition = counted cancels in the last 365 days ÷ the subscriptions on the books a year ago, through the same
    // scope steps and retention book (retenScopeSteps → semRetentionBook → trailing12_attrition). Pick the office on the
    // Retention tab and its Trailing 12 months tile reads the same. Kept 5 minutes per office while the data and rules
    // are unchanged.
    const retOf = (label) => { try {
      if (typeof _retenOfficeSlice !== 'function' || typeof retenScopeSteps !== 'function' || typeof semRetentionBook !== 'function' || typeof retenTrailing12 !== 'function') return null;
      const ground = _retenOfficeSlice(label);
      return refMemo('ov:brRet:' + label, [ground, typeof _retenMemoKey === 'function' ? _retenMemoKey() : '', window._riddMutRev || 0, new Date().toDateString()], 300000, () => { const t = retenTrailing12(semRetentionBook(retenScopeSteps(ground).out)); return t && t.boy >= 50 ? t.rate : null; });
    } catch (e) { return null; } };
    const tot = sl.reduce((a, x) => a + x.value, 0);
    // Attrition for the range: Last 12 months keeps the Retention tab's own Trailing 12 number; any other range = counted
    // cancels in the range among the recurring subs on the books when it began ÷ those subs (50+ subs, as Retention needs).
    const _t12 = scope.datePreset === 'last_12_months';
    const attrOf = (label, g) => _t12 ? retOf(label) : (g.bookN >= 50 ? g.cxlBookN / g.bookN : null);
    const rows = sl.filter(x => x.value > 0).map(x => { const g = B.get(x.label) || { book: 0, add: 0, cxlBook: 0, cxlAll: 0, office: 0, tech: 0, d2d: 0, bookN: 0, cxlBookN: 0 };
      return { label: x.label, arr: x.value, share: tot ? x.value / tot : null, cust: custBy.get(x.label) || null, add: g.add, churn: attrOf(x.label, g), net: g.add - g.cxlAll,
        growth: g.book > 0 ? (g.add - g.cxlAll) / g.book : null, office: g.office, tech: g.tech, d2d: g.d2d, book: g.book }; });
    // The total line that closes the table (per Isaac, Dec 14 2026: "can you add a total column on this Active ARR table").
    // Dollars and counts are the branches added up; Book growth is the summed net ÷ the summed book of 12 months ago.
    // Attrition is left blank: a rate does not add up, and the company-wide one is on the Retention tab.
    const _sumK = (k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0), _bookT = _sumK('book');
    const TOT = { arr: _sumK('arr'), share: tot ? _sumK('arr') / tot : null, cust: rows.some(r => r.cust != null) ? _sumK('cust') : null, add: _sumK('add'), churn: null, net: _sumK('net'), growth: _bookT > 0 ? _sumK('net') / _bookT : null, office: _sumK('office'), tech: _sumK('tech'), d2d: _sumK('d2d') };
    const usd = (v) => v == null ? '—' : fmt.usd0(v), pc = (v, d) => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(d == null ? 1 : d) + '%';
    // Unit economics view (per Isaac, Dec 23 2026: "i like the unit economics table a lot ... add whatever metrics we dont have
    // there on the overview tab and then you can get rid of it on the P&L tab", and the same for the Recurring Book). The P&L
    // cards' own math (putisMetrics), over the trailing twelve CLOSED months; accounts and ACV are today's serviced book, the
    // same rows as Active ARR. QuickBooks columns (revenue, EBITDA, CAC, marketing, LTV, payback) only for roles that see the
    // P&L tab (admins).
    const brView = 'unit';   // every metric in one table, offices across (per Isaac, Dec 23 2026: "swap the offices to the column headers instead ... so it all fits")
    if (brView === 'unit') {
      const acctBy = new Map(); { const D = dataBook.drill && dataBook.drill.rarrOffice; for (const r of ((D && D.source) || [])) { const k = D.key(r); acctBy.set(k, (acctBy.get(k) || 0) + 1); } }
      const M = _canQb && typeof putisMonthly === 'function' ? putisMonthly() : null;
      const U = typeof putisUnitMonthly === 'function' ? putisUnitMonthly() : null;
      // Months the range touches (All time = every month with FieldRoutes data). Open month included for FieldRoutes counts;
      // QuickBooks months not booked yet add nothing.
      const ks = (() => { const m0 = scope.dateStart ? scope.dateStart.slice(0, 7) : (Object.keys((U && U.months) || {}).sort()[0] || end.slice(0, 7)), m1 = end.slice(0, 7), out = [];
        let [y, m] = m0.split('-').map(Number); for (let i = 0; i < 600; i++) { const k = y + '-' + String(m).padStart(2, '0'); if (k > m1) break; out.push(k); if (++m > 12) { m = 1; y++; } } return out; })();
      const ksM = M ? ks.filter(k => M[k]) : [];
      const met = (brs) => U ? putisMetrics(M || {}, U, ks, brs) : null;   // FieldRoutes counts over all 12 months; QuickBooks months not booked add nothing
      const brOf = (label) => typeof putisBranchOf === 'function' ? putisBranchOf(String(label || '').toLowerCase()) : label;
      for (const r of rows) {
        const m = met([brOf(r.label)]), acc = acctBy.get(r.label) || 0, n = ksM.length || 1;
        Object.assign(r, { accts: acc, acv: acc ? r.arr / acc : null, newSubs: m ? m.newSubs : null, renewals: m ? m.renewals : null, expArr: m ? m.expArr : null, lostArr: m ? m.lostArr : null,
          revPA: M && acc && m ? m.revenue / n / acc : null, ebitdaPA: M && acc && m ? m.ebitda / n / acc : null,
          cac: M ? m && m.cac : null, mktgPerNew: M ? m && m.mktgPerNew : null, ltv: M ? m && m.ltv : null, ltvCac: M ? m && m.ltvCac : null, paybackMo: M ? m && m.paybackMo : null });
      }
      // Total = the company, as the P&L's RIDD column: every office plus Corporate costs.
      const all = typeof PUTIS_BRANCHES !== 'undefined' ? [...PUTIS_BRANCHES, 'Corporate'] : [], mT = met(all), aT = rows.reduce((a, r) => a + (r.accts || 0), 0), nT = ksM.length || 1;
      Object.assign(TOT, { accts: aT, acv: aT ? TOT.arr / aT : null, newSubs: mT ? mT.newSubs : null, renewals: mT ? mT.renewals : null, expArr: mT ? mT.expArr : null, lostArr: mT ? mT.lostArr : null,
        revPA: M && aT && mT ? mT.revenue / nT / aT : null, ebitdaPA: M && aT && mT ? mT.ebitda / nT / aT : null,
        cac: M ? mT && mT.cac : null, mktgPerNew: M ? mT && mT.mktgPerNew : null, ltv: M ? mT && mT.ltv : null, ltvCac: M ? mT && mT.ltvCac : null, paybackMo: M ? mT && mT.paybackMo : null });
    }
    return { rows, TOT };
    });
    const rows = _brK.rows.map(r => Object.assign({}, r)), TOT = Object.assign({}, _brK.TOT);
    const usd = (v) => v == null ? '—' : fmt.usd0(v), pc = (v, d) => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(d == null ? 1 : d) + '%';
    const sgn = (v) => v == null || !isFinite(v) ? '—' : (v < 0 ? '−' : '+') + fmt.usd0(Math.abs(v)), int0 = (v) => v == null ? '—' : fmt.int(v);
    const RL = scope.dateLabel || 'All time', ttmTip = ' ' + RL + ' (the months it touches).';
    const COLS_U = [
      { k: 'accts', t: 'Active accounts', f: int0, up: true, tip: 'Serviced, active recurring subscriptions today: the rows behind Active ARR' },
      { k: 'acv', t: 'Avg ARR / account', f: usd, up: true, tip: 'Active ARR \u00f7 active accounts' },
      { k: 'newSubs', t: 'New accounts \u00b7 12 mo', f: int0, up: true, tip: 'Recurring subscriptions sold (renewals of existing customers not included).' + ttmTip },
      { k: 'renewals', t: 'Renewals \u00b7 12 mo', f: int0, up: true, tip: 'Existing customers re-signed onto a new plan: not new accounts.' + ttmTip },
      { k: 'expArr', t: 'Renewal ARR \u0394 \u00b7 12 mo', f: sgn, up: true, tip: 'New plan ARR minus the ARR of the plan it replaced.' + ttmTip },
      { k: 'lostArr', t: 'Churned ARR \u00b7 12 mo', f: usd, up: false, tip: 'ARR lost to counted cancels (excluded reasons and 3-day ROR out).' + ttmTip },
      ...(_canQb ? [
        { k: 'revPA', t: 'Revenue \u00f7 account', f: usd, up: true, tip: 'QuickBooks revenue per month \u00f7 active accounts.' + ttmTip },
        { k: 'ebitdaPA', t: 'EBITDA \u00f7 account', f: sgn, up: true, tip: 'QuickBooks EBITDA per month \u00f7 active accounts. Total includes Corporate costs.' + ttmTip },
        { k: 'cac', t: 'CAC', f: usd, up: false, tip: 'Selling cost (commissions + marketing + incentives) \u00f7 new accounts.' + ttmTip },
        { k: 'mktgPerNew', t: 'Marketing \u00f7 new', f: usd, up: false, tip: 'Advertising & marketing \u00f7 new accounts.' + ttmTip },
        { k: 'ltv', t: 'LTV', f: usd, up: true, tip: 'ACV \u00d7 gross margin \u00f7 annualised churn: lifetime gross profit of one account (the P&L\u2019s churn: average monthly cancels \u00f7 active).' + ttmTip },
        { k: 'ltvCac', t: 'LTV \u00f7 CAC', f: (v) => v == null || !isFinite(v) ? '—' : v.toFixed(2) + 'x', up: true, tip: 'LTV \u00f7 CAC.' + ttmTip },
        { k: 'paybackMo', t: 'CAC payback', f: (v) => v == null || !isFinite(v) ? '—' : v.toFixed(1) + ' mo', up: false, tip: 'Months of gross profit to earn back CAC.' + ttmTip }] : [])];
    const COLS = [
      { k: 'arr', t: 'Active ARR', f: usd, up: true }, { k: 'share', t: 'Share', f: pc, up: null }, { k: 'cust', t: 'Customers', f: (v) => v == null ? '—' : fmt.int(v), up: true },
      { k: 'add', t: 'New ARR · 12 mo', f: usd, up: true, tip: 'Recurring ARR first serviced in the range (renewals out) \u00b7 ' + RL },
      { k: 'churn', t: 'Book attrition \u00b7 12 mo', f: pc, up: false, tip: (scope.datePreset === 'last_12_months' ? 'The Retention tab\u2019s Trailing 12 months for that office: counted cancels in the last 365 days \u00f7 subscriptions on the books a year ago' : 'Counted cancels in the range among the recurring subscriptions on the books when it began \u00f7 those subscriptions (offices with 50+)') + ' \u00b7 ' + RL },
      { k: 'net', t: 'Net · 12 mo', f: (v) => v == null ? '—' : (v < 0 ? '−' : '+') + fmt.usd0(Math.abs(v)), up: true, tip: 'New ARR minus every counted cancel in the range \u00b7 ' + RL },
      { k: 'growth', t: 'Book growth', f: pc, up: true, tip: 'Net ÷ the book 12 months ago' },
      { k: 'office', t: 'Office sales \u00b7 YTD', f: (v) => fmt.int(v || 0), up: true, tip: 'New sales this year sold by Office Staff (initial pending or serviced, renewals out)' },
      { k: 'tech', t: 'Tech sales \u00b7 YTD', f: (v) => fmt.int(v || 0), up: true, tip: 'New sales this year sold by Technicians' },
      { k: 'd2d', t: 'D2D sales \u00b7 YTD', f: (v) => fmt.int(v || 0), up: true, tip: 'New sales this year sold by Sales Reps (door to door)' }];
    { const iC = COLS.findIndex(c => c.k === 'cust'); COLS.splice(iC + 1, 0, ...COLS_U.slice(0, 2)); const iG = COLS.findIndex(c => c.k === 'growth'); COLS.splice(iG + 1, 0, ...COLS_U.slice(2)); }
    // Column order (per Isaac, Nov 24): the owner admin drags a header onto another to move it; the order is saved for
    // everyone (admin rule brScoreCols). New columns added later fall in at the end.
    const _ordKey = 'brScoreCols', _ord = ((typeof _adminRules === 'function' && _adminRules()) || {})[_ordKey];
    if (Array.isArray(_ord) && _ord.length) COLS.sort((a, b) => { const i = _ord.indexOf(a.k), j = _ord.indexOf(b.k); return (i < 0 ? 999 : i) - (j < 0 ? 999 : j); });
    const canOrder = typeof isOwnerUser === 'function' && isOwnerUser() && typeof _setAdminRule === 'function';
    const moveCol = (from, to) => { if (!from || from === to) return; const ks = COLS.map(c => c.k); const i = ks.indexOf(from), j = ks.indexOf(to); if (i < 0 || j < 0) return; ks.splice(j, 0, ks.splice(i, 1)[0]); _setAdminRule(_ordKey, ks); mountApp(); };
    const S = state._brSort || { k: 'arr', dir: -1 };
    rows.sort((a, b) => ((a[S.k] == null ? -Infinity : a[S.k]) - (b[S.k] == null ? -Infinity : b[S.k])) * S.dir);
    const tone = {}; for (const c of COLS) { if (c.up == null) continue; const v = rows.map(r => r[c.k]).filter(x => x != null && isFinite(x)).sort((a, b) => a - b); if (v.length < 6) continue; tone[c.k] = { lo: v[2], hi: v[v.length - 3] }; }
    const TONED = new Set(['churn', 'net', 'growth']);   // only Attrition, Net and Book growth are coloured (per Isaac, Dec 21 2026); the rest read black
    const colorOf = (c, v) => { if (!TONED.has(c.k)) return undefined; const t = tone[c.k]; if (!t || v == null || !isFinite(v)) return undefined; const good = c.up ? v >= t.hi : v <= t.lo, bad = c.up ? v <= t.lo : v >= t.hi; return good ? '#5F6C5B' : bad ? '#DC2626' : undefined; };
    const nm = (l) => typeof _titleCaseWords === 'function' ? _titleCaseWords(l) : l;
    // Each branch's bar colour, as a swatch beside its name (per Isaac, Nov 24 — it replaces the legend under the bar).
    const _brPal = typeof REPORTING_PALETTE !== 'undefined' ? REPORTING_PALETTE : ['#5F6C5B', '#D9480F', '#4D574A', '#A9441F', '#6B7280'];
    const _brColor = new Map(sl.filter(x => x.value > 0).map((x, i) => [x.label, (typeof officeColorOf === 'function' && officeColorOf(x.label)) || _brPal[i % _brPal.length]]));   // the office's CRM colour, as on Indicators (per Isaac, Dec 15 2026)
    // Offices across, metrics down (per Isaac, Dec 23 2026), so every metric fits. Click a metric to sort the offices by it
    // (again to flip); the owner admin drags a metric onto another to move it (saved for everyone, admin rule brScoreCols).
    const thO = (r) => el('th', { class: 'px-2 py-2 text-[9px] uppercase tracking-wider font-semibold text-left', style: { color: 'var(--text-muted)', background: 'var(--card-2)', borderLeft: '1px solid var(--border)', whiteSpace: 'normal', lineHeight: '1.2' } },
      el('span', { class: 'inline-flex items-center gap-1.5' }, el('span', { style: { width: '8px', height: '8px', borderRadius: '2px', background: _brColor.get(r.label) || 'var(--border-2)', display: 'inline-block', flexShrink: '0' } }), nm(r.label)));
    const lab = (c) => el('td', { class: 'px-3 py-1.5 font-semibold whitespace-nowrap cursor-pointer', title: (c.tip ? c.tip + ' · ' : '') + 'click to sort the offices' + (canOrder ? ' \u00b7 drag onto another row to move it' : ''), style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card)', boxShadow: '1px 0 0 var(--border)', color: S.k === c.k ? 'var(--accent)' : 'var(--text)' },
      ...(canOrder ? { draggable: 'true',
        ondragstart: (e) => { state._brDrag = c.k; try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.k); } catch (err) { /* older browsers */ } },
        ondragover: (e) => { if (state._brDrag && state._brDrag !== c.k) { e.preventDefault(); e.currentTarget.style.boxShadow = 'inset 0 3px 0 var(--accent)'; } },
        ondragleave: (e) => { e.currentTarget.style.boxShadow = '1px 0 0 var(--border)'; },
        ondrop: (e) => { e.preventDefault(); const from = state._brDrag; state._brDrag = null; moveCol(from, c.k); },
        ondragend: () => { state._brDrag = null; } } : {}),
      onclick: () => { state._brSort = { k: c.k, dir: S.k === c.k ? -S.dir : (c.up === false ? 1 : -1) }; mountApp(); } }, c.t + (S.k === c.k ? (S.dir < 0 ? ' \u2193' : ' \u2191') : ''));
    // Cleaner layout (per Isaac, Dec 23 2026: "theres just a ton of info there and i want to make it look a bit cleaner" →
    // the mock-up he OK'd: "go ahead and build it"). Company totals become six tiles; the table shows one view at a time —
    // Book · Growth · Economics · Sales — with the period said once in the view's subtitle, not on every row. The last view
    // picked is remembered on this device. Colour stays on Attrition, Net ARR and Book growth; Active ARR gets a thin bar.
    const VIEWS = [
      // Sales folded into Book (per Isaac, Dec 23 2026: "get rid of the sales tab and just put it under book").
      ['book', 'Book', ['arr', 'share', 'cust', 'accts', 'acv', 'office', 'tech', 'd2d'], 'today \u00b7 serviced, active subscriptions \u00b7 sales: ' + RL],
      ['growth', 'Growth', ['add', 'churn', 'net', 'growth'], RL],
      ['econ', 'Economics', ['newSubs', 'renewals', 'expArr', 'lostArr', 'revPA', 'ebitdaPA', 'cac', 'mktgPerNew', 'ltv', 'ltvCac', 'paybackMo'], RL + (_canQb ? '' : ' \u00b7 cost rows are admin-only')],
    ];
    const _vKey = 'ridd_br_view_v1';
    let vSel = state._brView2 || (() => { try { return localStorage.getItem(_vKey) || ''; } catch (e) { return ''; } })();
    if (!VIEWS.some(v => v[0] === vSel)) vSel = 'book';
    const V = VIEWS.find(v => v[0] === vSel);
    const LBL = { office: 'Office sales', tech: 'Tech sales', d2d: 'D2D sales', arr: 'Active ARR', share: 'Share of ARR', cust: 'Customers', accts: 'Active accounts', acv: 'Avg ARR / account', add: 'New ARR', churn: 'Attrition', net: 'Net ARR', growth: 'Book growth',
      newSubs: 'New accounts', renewals: 'Renewals', expArr: 'Renewal ARR \u0394', lostArr: 'Churned ARR' };
    const VC = COLS.filter(c => V[2].includes(c.k)).map(c => Object.assign({}, c, { t: LBL[c.k] || c.t }));
    const _arrMax = Math.max(1, ...rows.map(r => Number(r.arr) || 0));
    const vSeg = el('div', { class: 'inline-flex border overflow-hidden', 'data-br-view': '1', style: { borderColor: 'var(--border-2)' } },
      ...VIEWS.map(([k, l, , d]) => el('button', { type: 'button', title: l + ' \u00b7 ' + d, class: 'px-3 py-1 text-[11px] font-bold whitespace-nowrap', style: k === vSel ? { background: 'var(--text)', color: 'var(--card)' } : { color: 'var(--text-muted)' },
        onclick: () => { state._brView2 = k; try { localStorage.setItem(_vKey, k); } catch (e) { /* this session only */ } mountApp(); } }, l)));
    const tile = (label, big, sub2, color) => el('div', { class: 'border px-3 py-2', style: { borderColor: 'var(--border)', minWidth: '0' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, label),
      el('div', { class: 'text-lg font-black tabular-nums', style: { color: color || 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, big),
      el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, sub2));
    const _m = (v) => v == null || !isFinite(v) ? '\u2014' : Math.abs(v) >= 1e6 ? (v < 0 ? '\u2212' : '') + '$' + (Math.abs(v) / 1e6).toFixed(1) + 'M' : (v < 0 ? '\u2212' : '') + '$' + Math.round(Math.abs(v) / 1e3) + 'K';
    const _salesT = (TOT.office || 0) + (TOT.tech || 0) + (TOT.d2d || 0);
    const tiles = el('div', { 'data-br-tiles': '1', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginTop: '12px' } },
      tile('Active ARR', _m(TOT.arr), TOT.cust != null ? fmt.int(TOT.cust) + ' customers' : ''),
      tile('Avg ARR / account', usd(TOT.acv), 'active book'),
      tile('New ARR \u00b7 ' + RL, _m(TOT.add), 'first serviced'),
      tile('Net ARR \u00b7 ' + RL, TOT.net == null ? '\u2014' : (TOT.net < 0 ? '\u2212' : '+') + _m(Math.abs(TOT.net)).replace('\u2212', ''), 'book growth ' + pc(TOT.growth), TOT.net == null ? undefined : TOT.net < 0 ? '#DC2626' : '#5F6C5B'),
      _canQb ? tile('CAC \u00b7 LTV \u00f7 CAC', usd(TOT.cac), TOT.ltvCac != null && isFinite(TOT.ltvCac) ? TOT.ltvCac.toFixed(2) + 'x \u00b7 ' + RL : RL)
        : tile('New accounts \u00b7 ' + RL, TOT.newSubs == null ? '\u2014' : fmt.int(TOT.newSubs), 'renewals out'),
      tile('Sales \u00b7 ' + RL, fmt.int(_salesT), 'office ' + fmt.int(TOT.office || 0) + ' \u00b7 tech ' + fmt.int(TOT.tech || 0) + ' \u00b7 D2D ' + fmt.int(TOT.d2d || 0)));
    // The view toggle rides in the card's title row, where the ARR total was (per Isaac, Dec 23 2026); the view's period stays here.
    // (The view's period line above the table was dropped per Isaac, Dec 23 2026; it is the tab's hover text instead.)
    const viewBar = el('div', { style: { height: '12px' } });
    // (The thin ARR bar under each office was dropped per Isaac, Dec 23 2026: "we dont need that".)
    const cellOf = (c, r) => { const v = r[c.k], txt = c.f(v); if (true || c.k !== 'arr' || v == null) return txt;
      return el('div', {}, el('div', { style: { height: '3px', background: 'var(--card-2)', marginBottom: '3px' } }, el('div', { style: { height: '100%', width: Math.round(v / _arrMax * 100) + '%', background: 'var(--accent)' } })), txt); };
    const _out = el('div', {}, tiles, viewBar, el('div', { class: 'scroll-x', 'data-br-table': '1', style: { borderTop: '1px solid var(--border)', marginTop: '10px', overflow: 'auto' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold text-left', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', left: 0, zIndex: 2 } }, ''), ...rows.map(thO),
        el('th', { class: 'px-2 py-2 text-[9px] uppercase tracking-wider font-black text-left', style: { color: 'var(--text)', background: 'var(--card-2)', borderLeft: '2px solid var(--text)' } }, 'RIDD'))),
      el('tbody', {}, ...VC.map(c => el('tr', { class: 'border-t', 'data-br-row': c.k, style: { borderColor: 'var(--border)' } }, lab(c),
        ...rows.map(r => el('td', { class: 'px-2 py-2 tabular-nums whitespace-nowrap', style: { borderLeft: '1px solid var(--border)', color: colorOf(c, r[c.k]) || 'var(--text)', fontWeight: colorOf(c, r[c.k]) ? '700' : undefined } }, cellOf(c, r))),
        el('td', { class: 'px-2 py-2 tabular-nums whitespace-nowrap font-black', style: { borderLeft: '2px solid var(--text)', background: 'var(--card-2)' } }, c.f(TOT[c.k]))))))));
    _out._viewSeg = vSeg;
    return _out;
  });

  // ARR by branch (per Isaac, Nov 24): one bar, each branch a segment sized by its share of Active ARR; click a segment
  // to drill in. The legend is gone — the scorecard below carries the colour swatch, ARR and share. Same rows as the Active ARR tile and the "Active ARR by Office" card (slices.rarrOffice).
  const branchArrBar = (() => {
    const sl = ((dataA.slices && dataA.slices.rarrOffice) || []).filter(x => x.value > 0);
    const tot = sl.reduce((a, x) => a + x.value, 0); if (!tot || sl.length < 2) return null;
    const pal = typeof REPORTING_PALETTE !== 'undefined' ? REPORTING_PALETTE : ['#5F6C5B', '#D9480F', '#4D574A', '#A9441F', '#6B7280'];
    const nm = (l) => typeof _titleCaseWords === 'function' ? _titleCaseWords(l) : l;
    const pc = (v) => (v / tot * 100).toFixed(1) + '%';
    const drill = typeof openReportingDrillModal === 'function' && dataA.drill && dataA.drill.rarrOffice
      ? (label) => () => { const D = dataA.drill.rarrOffice; const rows = (D.source || []).filter(r => D.key(r) === label); openReportingDrillModal({ chartTitle: 'Active ARR · ' + nm(label), sliceLabel: fmt.int(rows.length) + ' subscriptions', rows, formatValue: fmt.usd0 }); } : () => null;
    return el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-center justify-between gap-3 flex-wrap mb-2' },
        el('div', { class: 'text-sm font-bold' }, 'Active ARR by branch'),
        (branchScorecard && branchScorecard._viewSeg) || el('span', { class: 'text-sm font-black tabular-nums' }, fmt.usd0(tot))),
      el('div', { style: { display: 'flex', height: '28px', borderRadius: '0', overflow: 'hidden', background: 'var(--card-2)' } },
        ...sl.map((x, i) => el('div', { title: nm(x.label) + ' · ' + fmt.usd0(x.value) + ' · ' + pc(x.value) + ' of Active ARR', onclick: drill(x.label),
          style: { width: (x.value / tot * 100) + '%', background: (typeof officeColorOf === 'function' && officeColorOf(x.label)) || pal[i % pal.length], color: '#fff',   /* white on every office colour (per Isaac, Dec 21 2026) */ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontWeight: '700', overflow: 'hidden', whiteSpace: 'nowrap', borderRight: i < sl.length - 1 ? '1px solid var(--card)' : '0' } },
          x.value / tot >= 0.06 ? pc(x.value) : ''))),
      branchScorecard);
  })();

  return el('div', { class: 'flex flex-col gap-4' },
    filterBar ? reportingPinBar('overview', filterBar) : null,
    statsBlock,
    branchArrBar,
    pulseCard,
    columnsBlock,
    chartGrid,
  );
}


// ── Active ARR · steps (per Isaac, Sep 2026) ───────────────────────────────
// The same rules reportingFilters() / reportingChartData() apply, replayed
// one at a time with what each one removes (subs + ARR) and what remains, so
// the headline reconciles to the last line. Every step drills to its rows.
// RevHawk basis (per Isaac, Nov 16 — "which one is right?"): RevHawk's Growth
// chart counts a sub in the book only once its initial service is COMPLETED
// and never drops it for a past-due balance. That is step 8 on + step 9 off.
// One switch sets both, and reads back whether the card is on that basis now,
// so Active ARR here ties to RevHawk's period-end book (checked for Myrtle
// Beach, Nov 16: $8.86M both ways). What still differs is tiny and listed in
// the switch's tooltip, so nobody has to guess.
function reportingArrOnRevHawkBasis() { return reportingArrServicedOnly() && !reportingArrExclPastDue(); }
function _arrRevHawkSwitch(rerender) {
  const on = reportingArrOnRevHawkBasis();
  const tip = on
    ? 'Active ARR is on the RevHawk basis: initial service completed (step 8 on), past-due balances kept (step 9 off). Ties to the RevHawk Growth chart\u2019s book. Remaining differences RevHawk also drops: subs tied to a FieldRoutes lead record and Commercial-Account customers (under $30K company-wide).'
    : 'Click to read Active ARR the way RevHawk\u2019s Growth chart does: step 8 on (initial service completed), step 9 off (past-due balances kept).';
  return el('button', { class: 'text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full', title: tip,
      style: { color: on ? '#fff' : 'var(--text-muted)', background: on ? 'var(--accent)' : 'transparent', border: '1px solid ' + (on ? 'var(--accent)' : 'var(--border-2)'), cursor: on ? 'default' : 'pointer' },
      onclick: (e) => { e.stopPropagation(); if (on) return; setReportingArrServicedOnly(true); setReportingArrExclPastDue(false); if (typeof rerender === 'function') rerender(); } },
    on ? '\u2713 RevHawk basis' : 'Match RevHawk');
}

function openArrStepsModal(scope, dataA) {
  const F = reportingFilters();
  const arr = (r) => Number(r.annual_recurring_value) || 0;
  const sumArr = (rows) => rows.reduce((a, r) => a + arr(r), 0);
  const excludedSources = reportingExcludedSources();
  const exclBranches = (typeof reportingExcludedBranches === 'function') ? reportingExcludedBranches() : new Set();
  const raw = state.reportingSubscriptions || [];
  const officeLabel = scope.officeLabel || ((o) => o);
  const steps = [];
  let cur = raw;
  const step = (title, detail, keep, tag, serviceGate) => {
    const kept = cur.filter(keep), removed = cur.filter(r => !keep(r));
    steps.push({ title, detail, removed, kept, tag, keep, serviceGate });
    cur = kept;
  };
  // Order (per Isaac, Sep 29): never started, cancelled, config exclusions,
  // filters, non-recurring, not yet serviced, excluded branches, and LAST
  // keep only status = Active.
  step('Remove subs that never started', 'No initial service ever completed AND frozen/removed in the CRM or cancelled as Sold-Not-Started / No Initial — dead cards, not customers.', r => !reportingNeverStarted(r), 'app rule');
  step('Remove cancelled subscriptions', 'Any cancel date on the subscription — whatever the reason. (Attrition rules about RORs and excluded reasons decide what counts as churn, not what is active.)', r => !r.subscription_date_canceled, 'app rule');
  step('Remove hidden service types', 'Service types marked Hidden in Configurations (internal / test services).', r => !F.isHidden(r), 'config');
  step('Remove excluded lead sources', 'Sources excluded from all reporting in Configurations (e.g. Miscellaneous).', r => !excludedSources.has(reportingSourceOf(r)), 'config');
  if (scope.dateStart || scope.dateEnd) {
    const inDate = new Set(reportingFilterByDate(cur, scope.dateStart, scope.dateEnd));
    step('Keep the selected time range', 'Time range on this tab: ' + scope.dateLabel + '. Subs sold outside it leave here.', r => inDate.has(r), 'filter');
  }
  if (scope.office && scope.office !== 'all') {
    const inOffice = new Set(reportingFilterByOffice(cur, scope.office));
    step('Keep the selected office(s)', 'Office filter on this tab: ' + officeLabel(scope.office) + '.', r => inOffice.has(r), 'filter');
  }
  step('Remove non-recurring service types', 'One-time services and any service type not classed Recurring (Configurations → Services). Their value never counts toward ARR.', r => F.isRecurring(r), 'app rule');
  step('Remove excluded offices', 'Offices switched off in Reporting → Configurations → Offices.', r => !exclBranches.has((r.office_name || '').trim()), 'config');
  step('Keep only status = Active', 'Frozen, inactive, pending and every other CRM status leaves here.', r => (r.subscription_status || '').toLowerCase() === 'active', 'app rule');
  // Steps 8 + 9 are OPTIONAL (per Isaac, Sep 29) — expected revenue that
  // isn't locked in: sold-but-not-serviced (ON by default) and past due
  // (OFF by default). Off, a step still shows what it WOULD remove.
  const optStep = (title, detail, keep, on, toggle, serviceGate) => {
    if (on) { step(title, detail, keep, 'optional', serviceGate); steps[steps.length - 1].toggle = toggle; }
    else steps.push({ title, detail: detail + ' \u2014 OFF: shown for reference, not applied.', removed: cur.filter(r => !keep(r)), kept: cur, tag: 'optional · off', keep: () => true, off: true, toggle, serviceGate });
  };
  optStep('Remove pending customers who haven\u2019t completed an initial service yet', 'Sold and still active, first visit not done \u2014 expected to start, but not captured customers yet (Pending ARR below). Step 1 only removes the dead ones: never serviced AND frozen / cancelled as Sold-Not-Started.', r => !!r.initial_service, reportingArrServicedOnly(), setReportingArrServicedOnly, true);
  const _pdDays = reportingAgingDays();
  optStep('Remove active subs past due \u2265 ' + _pdDays + ' days', 'Expected to pay, but not all of them will (Configurations aging threshold).', r => (Number(r.days_past_due) || 0) < _pdDays, reportingArrExclPastDue(), setReportingArrExclPastDue);
  // Pending ARR = passes every step EXCEPT the initial-service gate, and isn't serviced yet.
  const activeAll = raw.filter(r => !r.initial_service && steps.every(st => st.serviceGate || String(st.tag || '').indexOf('optional') === 0 || st.keep(r)));
  const active = cur;
  const pending = activeAll;
  const zeroArr = active.filter(r => arr(r) <= 0);
  const total = sumArr(active);
  const headline = Number(dataA && dataA.stats && dataA.stats.activeArr) || 0;

  const n = (v) => Number(v || 0).toLocaleString('en-US');
  const drill = (title, rows, what) => rows.length ? () => openReportingDrillModal({ chartTitle: 'Active ARR steps · ' + title, sliceLabel: n(rows.length) + ' subscription' + (rows.length === 1 ? '' : 's') + ' · ' + fmt.usd0(sumArr(rows)) + ' ARR · ' + what, rows, formatValue: fmt.usd0 }) : null;
  const clickable = (node, fn) => { if (fn) { node.classList.add('cursor-pointer', 'hover:underline'); node.onclick = (e) => { e.stopPropagation(); fn(); }; } return node; };
  const chip = (t) => el('span', { class: 'text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0', style: { color: 'var(--text-subtle)', border: '1px solid var(--border)' } }, t);
  const row = (i, st) => el('div', { class: 'flex items-start gap-3 py-2 border-t', style: { borderColor: 'var(--border)' } },
    el('div', { class: 'w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0', style: { background: 'var(--card-2)' } }, String(i)),
    el('div', { class: 'flex-1 min-w-0' }, el('div', { class: 'text-sm font-semibold' }, st.title), el('div', { class: 'text-[11px] text-muted-' }, st.detail)),
    el('div', { class: 'text-right shrink-0 tabular-nums' },
      clickable(el('div', { class: 'text-sm font-bold', style: { color: st.removed.length && !st.off ? '#DC2626' : 'var(--text-subtle)' } }, st.removed.length ? (st.off ? 'would remove ' : '−') + n(st.removed.length) + ' subs' : '0'), drill(st.title, st.removed, 'removed by this step')),
      clickable(el('div', { class: 'text-[10px] font-semibold', style: { color: st.removed.length && !st.off ? '#DC2626' : 'var(--text-subtle)' } }, st.removed.length ? (st.off ? '' : '−') + fmt.usd0(sumArr(st.removed)) + ' ARR' : ''), drill(st.title, st.removed, 'removed by this step')),
      clickable(el('div', { class: 'text-[10px] font-semibold', style: { color: 'var(--text-muted)' } }, n(st.kept.length) + ' remain · ' + fmt.usd0(sumArr(st.kept))), drill(st.title + ' · remaining', st.kept, 'still in after this step'))),
    st.tag && st.tag.indexOf('optional') === 0
      ? el('button', { class: 'shrink-0', title: st.off ? 'Turn this step on' : 'Turn this step off', style: { width: '36px', height: '20px', borderRadius: '10px', background: st.off ? 'var(--border-2)' : 'var(--accent)', position: 'relative', border: 'none', cursor: 'pointer' },
          onclick: (e) => { e.stopPropagation(); (st.toggle || setReportingArrExclPastDue)(!!st.off); overlay.remove(); document.removeEventListener('keydown', closeKey); mountApp(); setTimeout(() => openArrStepsModal(scope, null), 50); } },
          el('div', { style: { position: 'absolute', top: '2px', left: st.off ? '2px' : '18px', width: '16px', height: '16px', borderRadius: '50%', background: '#fff', transition: 'left .15s' } }))
      : chip(st.tag));
  const totalRow = (label, rows, sub, strong) => el('div', { class: 'flex items-center justify-between gap-3 py-2 border-t-2', style: { borderColor: 'var(--border-2)' } },
    el('div', {}, el('div', { class: 'text-sm font-black' }, label), sub ? el('div', { class: 'text-[11px] text-muted-' }, sub) : null),
    clickable(el('div', { class: 'text-right tabular-nums' }, el('div', { class: (strong ? 'text-lg' : 'text-base') + ' font-black' }, fmt.usd0(sumArr(rows))), el('div', { class: 'text-[10px] text-muted-' }, n(rows.length) + ' subscriptions')), drill(label, rows, 'included')));

  const overlay = el('div', { class: 'modal-overlay' });
  const closeKey = (e) => { if (e.key === 'Escape') { overlay.remove(); document.removeEventListener('keydown', closeKey); } };
  document.addEventListener('keydown', closeKey);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) { overlay.remove(); document.removeEventListener('keydown', closeKey); } });
  overlay.append(el('div', { class: 'card p-5 flex flex-col gap-2', style: { width: 'min(860px, 94vw)', maxHeight: '88vh', overflowY: 'auto', overflowX: 'hidden' } },
    el('div', { class: 'flex items-start justify-between gap-3' },
      el('div', {}, el('div', { class: 'text-[9px] uppercase tracking-widest', style: { color: 'var(--text-subtle)' } }, 'Active ARR · step by step'),
        el('div', { class: 'text-lg font-black' }, 'Everything in FieldRoutes → Active ARR'),
        el('div', { class: 'text-[11px] text-muted-' }, 'The same rules the Overview applies, one at a time. ARR = each subscription’s annual recurring revenue in FieldRoutes. Click any number for the accounts.')),
      el('div', { class: 'flex items-center gap-2 shrink-0' }, _arrRevHawkSwitch(() => { overlay.remove(); document.removeEventListener('keydown', closeKey); mountApp(); setTimeout(() => openArrStepsModal(scope, null), 50); }),
        el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: () => { overlay.remove(); document.removeEventListener('keydown', closeKey); } }, '×'))),
    totalRow('Everything in FieldRoutes', raw, 'Every subscription in the synced snapshot, any status, any service type — the top of the funnel.', false),
    ...steps.map((st, i) => row(i + 1, st)),
    totalRow('Active ARR', active, zeroArr.length ? n(zeroArr.length) + ' of these active subs carry $0 ARR in FieldRoutes and add nothing — click to see them' : 'Sum of ARR across serviced, active recurring subscriptions.', true),
    totalRow('Pending ARR', pending, reportingArrServicedOnly() ? 'Sold and active, initial service not completed yet \u2014 what Active ARR grows by once these are serviced (net of any that cancel first).' : 'Sold, not yet serviced \u2014 already INCLUDED in Active ARR above (step 8 is off).', false),
    zeroArr.length ? clickable(el('div', { class: 'text-[10px] font-semibold text-right', style: { color: 'var(--text-muted)' } }, n(zeroArr.length) + ' active subs at $0 ARV →'), drill('Active subs with $0 ARV', zeroArr, 'active but contributing no ARR')) : null,
    (dataA && Math.abs(total - headline) > 1) ? el('div', { class: 'text-[10px] font-semibold', style: { color: '#A9441F' } }, 'Note: the card shows ' + fmt.usd0(headline) + '; these steps total ' + fmt.usd0(total) + '. The difference means a rule changed since the page rendered — reload the tab.') : null));
  document.body.append(overlay);
}
