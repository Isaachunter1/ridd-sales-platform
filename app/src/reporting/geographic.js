// ┌─ src/88-reporting-geographic.js ─────────────────────────────────────────────────────
// │ Reporting → Geographic (map, ZIP tables).
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
// RIDD total row (per Isaac, Nov 19): every cell gets the 2px rule (a box-shadow on the <tr> was hidden under the
// sticky first cell, so the line looked like it started one column in) and the row sticks right under the header,
// measured after paint so it follows the header's real height on phones and desktops alike.
function _geoStickTotal(table) {
  const run = () => {
    const thead = table.querySelector('thead'), tr = table.querySelector('tbody > tr');
    if (!thead || !tr) return;
    const top = thead.offsetHeight + 'px';
    for (const td of tr.children) {
      td.style.position = 'sticky'; td.style.top = top; td.style.borderBottom = '2px solid var(--border-2)';
      td.style.background = td.style.background || 'var(--card-2)';
      td.style.zIndex = td.style.left ? '3' : '1';   // the frozen label cells sit above the scrolling ones
    }
  };
  requestAnimationFrame(() => { run(); setTimeout(run, 250); });   // once laid out, once more after fonts settle
  return table;
}
function reportingGeographic() {
  const gate = reportingDataGate();
  if (gate) return gate;
  // Time range only — the map itself is the office breakdown (per Isaac).
  const scope = reportingScope({ allOffices: true });
  const { scopeA, inCompare, office, officeLabel } = scope;
  const filterBar = reportingFilterBar(scope, { showOffice: false });

  // Geographic tab ignores compare-mode for now (a single map is hard
  // enough to read). Show a hint if the user is in compare mode.
  const compareNotice = inCompare ? el('div', {
    class: 'card p-3 text-xs',
    style: { background: 'var(--card-2)', color: 'var(--text-muted)' },
  }, 'Compare mode is paused on the map — showing data for Office A (' + officeLabel(office) + ') only. Exit compare to use the office filter normally.') : null;

  // Geographic tab shows the TRUE subscription footprint only:
  //   1. serviced — received an initial service, and
  //   2. recurring — real subscriptions (ARV > 0, or manually marked
  //      recurring in Configurations). One-time service types are excluded.
  // Other reporting tabs keep the full dataset.
  // Same recurring / active / real-cancel rules as the Overview tab
  // (reportingFilters) so the two pages agree — this tab used to run its
  // own Lifecycle-only recurring test and counted cancelled subs' ARV.
  // Base = every recurring sub in scope — the Overview's exact set — so
  // Subs / Active / Active ARR / Cancels tie to its cards. (The old
  // serviced-only gate dropped ~1,100 active subs with no initial-service
  // date on file and made every total run light.)
  const geoF = reportingFilters();
  const scopeServiced = scopeA.filter(r => geoF.isRecurring(r));
  const agg = reportingGeoAggregate(scopeServiced, geoF);

  // "Top Service" map metric — colors each area by its most common service.
  // Top 15 services (by volume) get distinct colors + a legend; everything
  // else rolls into a gray "Other".
  const svcCounts = {};
  for (const r of scopeServiced) { const k = r.subscription || 'Unknown'; svcCounts[k] = (svcCounts[k] || 0) + 1; }
  const svcTop = Object.keys(svcCounts).sort((a, b) => svcCounts[b] - svcCounts[a]).slice(0, 15);
  const svcColorMap = new Map(svcTop.map((s, i) => [s, REPORTING_PALETTE[i % REPORTING_PALETTE.length]]));

  // Service-area boundary (per Isaac, Nov 25): a ZIP is in an office's service area when that office has MORE THAN 3
  // active customers there. It replaces the hand-kept ZIP lists (RIDD_SERVICE_AREAS) — and FieldRoutes' own drawn areas,
  // which leave out places RIDD plainly services (Beaufort). Counted from the same rows as this tab: recurring, active
  // subscriptions, distinct customers, per office per ZIP. The number is the admin rule svcAreaMin (default 3).
  const SVC_MIN = Number(((typeof _adminRules === 'function' && _adminRules()) || {}).svcAreaMin) >= 0 ? Number(_adminRules().svcAreaMin) : 3;
  const svcZipCust = new Map();   // 'OFFICE|zip' -> Set(customer ids)
  for (const r of scopeServiced) { if (!geoF.isActive(r)) continue; const z = String(r.zip_code || '').slice(0, 5); if (!/^\d{5}$/.test(z)) continue;
    const k = String(r.office_name || '') + '|' + z; (svcZipCust.get(k) || svcZipCust.set(k, new Set()).get(k)).add(String(r.customer_id)); }
  const svcAreaZips = new Set(); let svcOutCust = 0, svcOutZips = 0, svcInCust = 0;
  for (const [k, set] of svcZipCust) { if (set.size > SVC_MIN) { svcAreaZips.add(k.slice(k.lastIndexOf('|') + 1)); svcInCust += set.size; } else { svcOutCust += set.size; svcOutZips++; } }
  let svcOutBanner = null;
  if (svcAreaZips.size) {
    const redLine = el('span', { style: { display: 'inline-block', width: '22px', borderTop: '3px solid #e11d2e' } });
    if (office !== 'all') {
      const tot = svcInCust + svcOutCust;
      svcOutBanner = el('div', { class: 'card p-3 text-xs flex items-center gap-2 flex-wrap' },
        redLine,
        el('span', {}, office + ' service area in red: the ' + svcAreaZips.size.toLocaleString() + ' ZIPs with more than ' + SVC_MIN + ' active customers. Drill into the state to see it. '),
        el('b', {}, svcOutCust.toLocaleString() + ' of ' + tot.toLocaleString() + ' active customers (' + (tot ? Math.round(100 * svcOutCust / tot) : 0) + '%) are in ' + svcOutZips.toLocaleString() + ' ZIPs outside it.'),
      );
    }
    // (generic "lines shown in red" explainer retired — the red line on the
    // map speaks for itself; the office-specific out-of-area stat stays)
  }

  // Metric toggle — drives map color + table emphasis. Each metric is its own
  // tab so it can color the map independently.
  const metricKey = state.reportingGeoMetric || 'customers';
  const metrics = [
    { key: 'customers',       label: 'Customers',      fmt: (v) => Math.round(v).toLocaleString() },
    { key: 'subs',            label: 'Subscriptions',  fmt: (v) => Math.round(v).toLocaleString() },
    { key: 'revenue',         label: 'Revenue',        fmt: (v) => '$' + Math.round(v).toLocaleString() },
    { key: 'acv',             label: 'ACV',            fmt: (v) => '$' + Math.round(v).toLocaleString() },
    { key: 'attrition',       label: 'Lifetime Attrition', fmt: (v) => (v * 100).toFixed(1) + '%' },
    { key: 'retention',       label: 'Lifetime Retention', fmt: (v) => (v * 100).toFixed(1) + '%' },
    { key: 'service',         label: 'Service Types',  fmt: (v) => v || '—' },
  ];
  const isRetention = metricKey === 'retention';
  const activeMetric = metrics.find(m => m.key === metricKey) || metrics[0];

  const _phone = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch { return false; } })();
  // Color map by sits right-justified (per Isaac, Oct 14); the hint reads on the left.
  const metricToggle = el('div', { class: 'p-3 flex items-center gap-2 flex-wrap', style: { borderBottom: '1px solid var(--border)' } },
    el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } },
      (metricKey === 'attrition' || metricKey === 'retention') ? 'Uses 10+ sub floor per area · darker = '
          + (isRetention ? 'better retention' : 'higher attrition')
        : (metricKey === 'service' ? 'Only ZIPs with 11+ service types are colored · click one for its top 10' : 'Hover any area for every metric at once')),
    el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold ml-auto', style: { color: 'var(--text-subtle)' } }, 'Color map by'),
    // One dropdown everywhere (per Isaac, Sep 2026) — the seven-button row
    // is gone; the map can only color by one metric at a time anyway.
    el('select', {
      class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer' + (_phone ? ' flex-1' : ''),
      style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', minWidth: _phone ? undefined : '170px' },
      onchange: (e) => { state.reportingGeoMetric = e.target.value; mountApp(); },
    }, ...metrics.map(m => el('option', { value: m.key, selected: m.key === metricKey }, m.label))),
  );

  // Legend for the Top Service metric — top 15 services + their colors.
  const svcLegend = metricKey === 'service' ? el('div', { class: 'p-3 flex items-center gap-x-4 gap-y-1.5 flex-wrap text-xs', style: { borderBottom: '1px solid var(--border)' } },
    el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mr-1', style: { color: 'var(--text-subtle)' } }, 'Service types'),
    ...svcTop.map(s => el('div', { class: 'flex items-center gap-1.5' },
      el('span', { style: { display: 'inline-block', width: '11px', height: '11px', borderRadius: '0', background: svcColorMap.get(s) } }),
      el('span', {}, s + ' (' + svcCounts[s].toLocaleString() + ')'))),
    el('div', { class: 'flex items-center gap-1.5' },
      el('span', { style: { display: 'inline-block', width: '11px', height: '11px', borderRadius: '0', background: '#9aa0a6' } }),
      el('span', {}, 'Other')),
  ) : null;

  // Map container. A stable ID lets initReportingGeoMap tear down the
  // previous Leaflet instance before rebuilding on re-render.
  const mapId = 'reporting-geo-map';
  const mapEl = el('div', {
    id: mapId,
    style: { width: '100%', height: '500px', borderRadius: '0', overflow: 'hidden' },
  });

  const mapLevel = state.reportingMapLevel || 'country';
  const drilledState = state.reportingMapState;
  const drilledStateName = drilledState ? REPORTING_STATE_CODE_TO_NAME[drilledState] : null;
  // Within-state breakdown granularity. Only meaningful once drilled into a
  // state — the country view is always the state choropleth, so we pin it to
  // 'zip' there to keep the table in its original all-ZIPs form.
  const drillBy = (mapLevel === 'state' && drilledState) ? (state.reportingDrillBy || 'zip') : 'zip';

  // Country-level click → drill into that state. State-level click on a
  // ZIP polygon → open the per-customer drill modal.
  const onStateClick = (code) => {
    state.reportingMapLevel = 'state';
    state.reportingMapState = code;
    // Drop any stale highlight from a prior state so the new map
    // fits the whole state instead of an irrelevant ZIP.
    state.reportingHighlightedZip = null;
    mountApp();
  };
  // FULL-BRANCH DRILLS (per Isaac): offices cross state lines — Savannah
  // covers GA+SC, Myrtle Beach SC+NC — so a state drill includes every ZIP /
  // county belonging to an office with presence in that state, not just the
  // ones inside the border.
  const zipsForState = (code) => {
    const officesIn = new Set();
    for (const z of agg.zips) if (z.state === code) for (const r of z.rows) if (r.office_name) officesIn.add(r.office_name);
    return agg.zips.filter(z => z.state === code || z.rows.some(r => officesIn.has(r.office_name)));
  };
  const countiesForState = (code) => {
    const officesIn = new Set();
    for (const c of agg.counties) if (c.state === code) for (const r of c.rows) if (r.office_name) officesIn.add(r.office_name);
    return agg.counties.filter(c => c.state === code || c.rows.some(r => officesIn.has(r.office_name)));
  };
  // Area click → HIGH-LEVEL COMPARISON first (rank vs peers per metric);
  // the customer table is one click deeper inside that modal.
  const onZipClick = (z) => {
    if (metricKey === 'service') {
      openReportingServicesModal(z, 'ZIP ' + z.zip + ' · ' + (z.state || ''));
      return;
    }
    openReportingAreaStatsModal({
      area: z, kind: 'ZIP',
      peers: (mapLevel === 'state' && drilledState) ? zipsForState(drilledState) : agg.zips,
    });
  };
  const onCountyClick = (c) => {
    if (metricKey === 'service') {
      openReportingServicesModal(c, (c.county || 'Unknown') + ' County · ' + (c.state || ''));
      return;
    }
    openReportingAreaStatsModal({
      area: c, kind: 'County',
      peers: (mapLevel === 'state' && drilledState) ? countiesForState(drilledState) : agg.counties,
    });
  };

  // Defer map init so the canvas is in the DOM. Re-tries every 200ms
  // (up to 1s) in case Leaflet's deferred script hasn't loaded yet.
  let attempt = 0;
  const tryInit = () => {
    if (typeof L === 'undefined' || typeof turf === 'undefined') {
      // First geographic render: pull the map stack now, re-init when it
      // lands. The attempt cap only bounds the DOM-not-ready fallback.
      ensureMapLibs()
        .then(() => { if (attempt++ < 20) tryInit(); })
        .catch((e) => console.warn('[ridd] map libraries unavailable', e && e.message));
      return;
    }
    if (mapLevel === 'state' && drilledState) {
      if (drillBy === 'county') {
        const countiesInState = countiesForState(drilledState);
        initReportingCountyMap(
          mapId, drilledState, countiesInState,
          metricKey, activeMetric.label, activeMetric.fmt,
          onCountyClick,
          state.reportingHighlightedCounty,
          svcAreaZips,
          svcColorMap,
        );
      } else {
        const zipsInState = zipsForState(drilledState);
        initReportingZipMap(
          mapId, drilledState, zipsInState,
          metricKey, activeMetric.label, activeMetric.fmt,
          onZipClick,
          state.reportingHighlightedZip,
          svcAreaZips,
          svcColorMap,
        );
      }
    } else {
      initReportingGeoMap(mapId, agg.states, metricKey, activeMetric.label, activeMetric.fmt, onStateClick, svcColorMap);
    }
  };
  setTimeout(tryInit, 50);

  // Breadcrumb / back button — only visible when drilled into a state.
  // Also includes a "View all customers" shortcut so the user can pull
  // up the per-customer drill modal without first finding the right ZIP
  // on the map. Especially useful for states with only 1-2 subs where
  // the zip-level map is overkill.
  const stateSubsForBreadcrumb = mapLevel === 'state' && drilledState
    ? scopeServiced.filter(r => (r.state || '') === drilledState)
    : [];
  const zipsInDrilledState = mapLevel === 'state' && drilledState
    ? zipsForState(drilledState)
    : [];
  const countiesInDrilledState = mapLevel === 'state' && drilledState
    ? countiesForState(drilledState)
    : [];

  // Segmented By ZIP / By County toggle — only sensible once drilled into a
  // state, where it swaps both the map and the breakdown table below.
  const drillToggle = el('div', {
    class: 'flex items-center gap-0.5 rounded-lg p-0.5',
    style: { background: 'var(--card-2)', border: '1px solid var(--border)' },
  },
    ...[['zip', 'By ZIP'], ['county', 'By County']].map(([key, label]) => {
      const active = drillBy === key;
      return el('button', {
        class: 'px-2.5 py-1 rounded-md text-[11px] font-semibold transition hover:brightness-95',
        style: active
          ? { background: 'var(--accent)', color: 'var(--accent-text)' }
          : { background: 'transparent', color: 'var(--text-muted)' },
        onclick: () => {
          if ((state.reportingDrillBy || 'zip') === key) return;
          state.reportingDrillBy = key;
          // Drop both highlights so the freshly shown map fits the whole
          // state instead of zooming to a stale selection from the other mode.
          state.reportingHighlightedZip = null;
          state.reportingHighlightedCounty = null;
          mountApp();
        },
      }, label);
    }),
  );

  const breadcrumbUnitCount = drillBy === 'county' ? countiesInDrilledState.length : zipsInDrilledState.length;
  const breadcrumbUnitLabel = drillBy === 'county'
    ? (breadcrumbUnitCount === 1 ? ' county' : ' counties')
    : (' ZIP' + (breadcrumbUnitCount === 1 ? '' : 's'));
  const breadcrumb = mapLevel === 'state' && drilledState
    ? el('div', { class: 'card p-3 flex items-center gap-3 flex-wrap' },
        el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
          style: { background: 'var(--accent)', color: 'var(--accent-text)' },
          onclick: () => {
            state.reportingMapLevel = 'country';
            state.reportingMapState = null;
            state.reportingHighlightedZip = null;
            state.reportingHighlightedCounty = null;
            mountApp();
          },
        }, '← Back to USA'),
        el('div', { class: 'text-xs flex-1', style: { color: 'var(--text-muted)', minWidth: '160px' } },
          el('span', { style: { color: 'var(--text-subtle)' } }, 'Viewing '),
          el('span', { class: 'font-semibold', style: { color: 'var(--text)' } }, drilledStateName || drilledState),
          el('span', { style: { color: 'var(--text-subtle)' } },
            ' · ' + breadcrumbUnitCount.toLocaleString() + breadcrumbUnitLabel
            + ' · ' + stateSubsForBreadcrumb.length.toLocaleString() + ' sub'
            + (stateSubsForBreadcrumb.length === 1 ? '' : 's')),
        ),
        drillToggle,
        stateSubsForBreadcrumb.length > 0 && el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
          style: { background: 'var(--card-2)', color: 'var(--text)', border: '1px solid var(--border)' },
          onclick: () => openReportingDrillModal({
            chartTitle: drilledStateName || drilledState,
            sliceLabel: 'All customers',
            rows: stateSubsForBreadcrumb,
            formatValue: fmt.usd0,
          }),
        }, 'View all ' + stateSubsForBreadcrumb.length.toLocaleString() + ' sub'
           + (stateSubsForBreadcrumb.length === 1 ? '' : 's')),
      )
    : null;

  // ── Breakdown table ─────────────────────────────────────────────────
  // Mode-aware: county rows when drilled into a state with By County
  // selected, otherwise ZIP rows. Scoped to the drilled state at state
  // level so the table and map agree on what's being shown.
  const breakdown = drillBy === 'county'
    ? {
        labelCol: 'County', labelKey: 'county',
        title: 'County-level breakdown', nounPlural: 'counties',
        items: countiesInDrilledState,
        cellLabel: (it) => it.county || 'Unknown',
        drillTitle: (it) => (it.county || 'Unknown') + ' County · ' + (it.state || ''),
        applyHighlight: (it) => {
          state.reportingDrillBy = 'county';
          state.reportingHighlightedCounty = it.county;
          state.reportingHighlightedZip = null;
        },
      }
    : {
        labelCol: 'ZIP', labelKey: 'zip',
        title: 'ZIP-level breakdown', nounPlural: 'ZIPs',
        items: (mapLevel === 'state' && drilledState) ? zipsInDrilledState : agg.zips,
        cellLabel: (it) => it.zip,
        drillTitle: (it) => 'ZIP ' + it.zip + ' · ' + (it.state || ''),
        applyHighlight: (it) => {
          state.reportingDrillBy = 'zip';
          state.reportingHighlightedZip = it.zip;
          state.reportingHighlightedCounty = null;
        },
      };

  // Office dropdown on the breakdown (per Isaac): All (default) or one
  // branch. Filtering re-aggregates that branch's rows so a border ZIP shows
  // only the selected office's accounts, not the majority office's.
  const bOffices = [...new Set(scopeServiced.map(r => (r.office_name || '').trim()).filter(Boolean))].sort();
  // Pick any set of offices (per Isaac, Oct 14) — a checklist instead of one branch.
  let bPicked = Array.isArray(state.reportingGeoBreakdownOffices) ? state.reportingGeoBreakdownOffices.filter(o => bOffices.includes(o)) : null;
  if (!bPicked || !bPicked.length || bPicked.length === bOffices.length) bPicked = null;   // null = every office
  const bOffice = bPicked ? (bPicked.length === 1 ? bPicked[0] : 'multi') : 'all';
  if (bPicked) {
    const keep = new Set(bPicked);
    const bAgg = reportingGeoAggregate(scopeServiced.filter(r => keep.has((r.office_name || '').trim())), geoF);
    const inState = (it) => !(mapLevel === 'state' && drilledState) || it.state === drilledState;
    breakdown.items = (breakdown.labelKey === 'county' ? bAgg.counties : bAgg.zips).filter(inState);
  }
  const bOfficeSel = (() => {
    const on = new Set(bPicked || bOffices);
    const label = !bPicked ? 'All offices' : bPicked.length === 1 ? _mktgTC(bPicked[0]) : bPicked.length <= 2 ? bPicked.map(_mktgTC).join(' + ') : _mktgTC(bPicked[0]) + ' + ' + (bPicked.length - 1) + ' more';
    const commit = (next) => { state.reportingGeoBreakdownOffices = (!next.length || next.length === bOffices.length) ? null : next; state._geoBOffOpen = true; mountApp(); };
    const wrapB = el('div', { class: 'relative inline-flex' });
    const btn = el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1.5', title: 'Pick which offices\u2019 accounts the table shows',
      style: { borderColor: bPicked ? 'var(--accent)' : 'var(--border-2)', background: 'var(--card)', color: bPicked ? 'var(--accent)' : 'var(--text)' } },
      label, el('span', { style: { fontSize: '9px', opacity: .7 } }, '\u25bc'));
    const panel = el('div', { class: 'card', style: { position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 60, minWidth: '200px', padding: '6px', display: state._geoBOffOpen ? 'block' : 'none', boxShadow: '0 12px 32px rgba(0,0,0,.18)' }, onclick: (e) => e.stopPropagation() },
      el('div', { class: 'flex items-center justify-between px-2 pb-1 mb-1 border-b', style: { borderColor: 'var(--border)' } },
        el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Offices'),
        el('div', { class: 'flex gap-2' },
          el('button', { class: 'text-[10px] font-semibold', style: { color: 'var(--accent)' }, onclick: () => commit(bOffices.slice()) }, 'Select all'),
          el('button', { class: 'text-[10px] font-semibold', style: { color: 'var(--text-muted)' }, onclick: () => commit([bOffices[0]]) }, 'Clear'))),
      ...bOffices.map(o => { const cb = el('input', { type: 'checkbox' }); cb.checked = on.has(o);
        cb.onchange = () => { const nx = new Set(on); if (cb.checked) nx.add(o); else nx.delete(o); commit(bOffices.filter(x => nx.has(x))); };
        return el('label', { class: 'flex items-center gap-2 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer', style: { color: 'var(--text)' } }, cb, _mktgTC(o)); }));
    btn.onclick = (e) => { e.stopPropagation(); const open = panel.style.display === 'none'; panel.style.display = open ? 'block' : 'none'; state._geoBOffOpen = open; };
    setTimeout(() => document.addEventListener('mousedown', function closer(ev) {
      if (!wrapB.isConnected) { document.removeEventListener('mousedown', closer); return; }
      if (wrapB.contains(ev.target)) return;
      panel.style.display = 'none'; state._geoBOffOpen = false; document.removeEventListener('mousedown', closer);
    }), 0);
    wrapB.append(btn, panel);
    return wrapB;
  })();

  let sortKey = state.reportingZipSort || 'subs';
  const sortDir = state.reportingZipSortDir || 'desc';
  // If the active sort column is the *other* mode's label column, fall back
  // to subs — sorting county rows by a missing 'zip' field (or vice versa)
  // would silently render an unsorted table.
  if ((sortKey === 'zip' || sortKey === 'county') && sortKey !== breakdown.labelKey) sortKey = 'subs';
  const sortedItems = [...breakdown.items].sort((a, b) => {
    const av = a[sortKey];
    const bv = b[sortKey];
    if (av === bv) return 0;
    return (sortDir === 'asc' ? 1 : -1) * (av < bv ? -1 : 1);
  });

  // Hover descriptors for every column (per Isaac).
  const HEADER_TIPS = {
    zip: 'Five-digit ZIP code. Click a row to see how it compares and drill to its customers.',
    county: 'County. Click a row to see how it compares and drill to its customers.',
    state: 'State the area sits in.',
    office: 'The office that services most of this area\u2019s subscriptions.',
    customers: 'Distinct customers with a recurring subscription here.',
    subs: 'Recurring subscriptions (a customer with two plans counts twice) \u2014 the same set the Overview counts.',
    avgContract: 'Average contract value per subscription.',
    arv: 'Active ARR \u2014 annual recurring revenue from the active subscriptions here (same figure as the Overview card).',
    cancellations: 'Real cancels — excludes the cancel reasons marked as not-attrition in Configurations.',
    cancelRate: (isRetention ? 'Retention = 1 \u2212 cancels \u00f7 subs' : 'Attrition = cancels \u00f7 subs') + '. Only shown with 10+ subs so a single cancel can\u2019t swing it.',
    avgTenure: 'Average months each subscription has been on the books \u2014 first service to cancel date, or to today if still active.',
    twoYrPct: 'Share of subscriptions that have lasted 24 months or more. Higher = stickier area.',
    sentriconPct: 'Share of customers here that have a Sentricon (termite) plan on their account.',
    ltv: 'Realized recurring revenue per customer: each sub\u2019s ARV \u00f7 12 \u00d7 months on the books, summed, \u00f7 distinct customers.',
  };
  const tableHeader = (label, key, alignRight) => {
    const isActive = sortKey === key;
    return el('th', {
      class: 'px-3 py-2 font-semibold cursor-pointer select-none' + ' text-left',
      title: (HEADER_TIPS[key] || '') + ' Click to sort.',
      style: { background: 'var(--card-2)', color: isActive ? 'var(--accent)' : undefined, fontWeight: isActive ? '800' : undefined },
      onclick: () => {
        if (state.reportingZipSort === key) {
          state.reportingZipSortDir = state.reportingZipSortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.reportingZipSort = key;
          state.reportingZipSortDir = 'desc';
        }
        mountApp();
      },
    }, label);
  };

  const fmtPctTable = (z) => {
    if (!z.attritionEligible) {
      return el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '< 10 subs');
    }
    const v = isRetention ? (1 - z.cancelRate) : z.cancelRate;
    return el('span', {}, (v * 100).toFixed(1) + '%');
  };

  const exportScopeTag = (mapLevel === 'state' && drilledState) ? drilledState : 'all';
  const breakdownTable = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'p-4 border-b flex items-start justify-between gap-3 flex-wrap', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'min-w-0' },
        el('div', { class: 'flex items-baseline gap-2 flex-wrap' },
          el('h3', { class: 'card-h' }, breakdown.title),
          el('span', { class: 'text-[11px] font-semibold tabular-nums', style: { color: 'var(--accent)' }, title: 'Distinct ' + breakdown.nounPlural + ' with at least one recurring subscription' },
            sortedItems.length.toLocaleString() + ' distinct ' + breakdown.nounPlural)),
      ),
      el('div', { class: 'flex items-center gap-2 shrink-0' },
        bOfficeSel,
        // The full ZIP workbook export is gone (per Isaac, Dec 17 2026: "keep the zips only but get rid of the other export"); counties keep the CSV.
        breakdown.labelKey !== 'county' ? null : el('button', {
          class: 'shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
          style: { background: 'var(--accent)', color: 'var(--accent-text)' },
          // ZIPs export as a workbook — ALL plus a tab per office, 5+ active customers in one block of columns and the
          // rest beside it (per Isaac, Nov 30) — read from every recurring subscription, not the page's date range or
          // office pick. Counties keep the CSV.
          title: breakdown.labelKey === 'county' ? 'Export CSV — every county: state, office, active customers, active subscriptions, all customers' : 'Export Excel — an ALL tab and a tab per office. ZIPs with 5 or more active customers in the first columns, every other ZIP in its own columns beside them. Always every recurring subscription, whatever date range or office is picked here',
          'aria-label': breakdown.labelKey === 'county' ? 'Export CSV' : 'Export Excel',
          onclick: () => breakdown.labelKey === 'county'
            ? exportReportingGeoCsv(sortedItems, breakdown.labelKey, exportScopeTag + (bOffice !== 'all' ? '-' + (bOffice === 'multi' ? bPicked.length + '-offices' : bOffice.toLowerCase().replace(/\s+/g, '_')) : ''))
            : exportReportingGeoZipXlsx((scope.visible || scopeA).filter(r => geoF.isRecurring(r)), geoF.isActive),
        }, '⬇'),
        // A second file to hand out (per Isaac, Dec 8): ZIP code and office only, in the same "5 or more" / "under 5"
        // groups. No customer or subscription figures anywhere in it.
        breakdown.labelKey === 'county' ? null : el('button', {
          class: 'shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95 whitespace-nowrap',
          style: { borderColor: 'var(--border-2)', color: 'var(--text)', background: 'var(--card)' },
          title: 'Export Excel, ZIPs only: the same tabs and the same two groups (5 or more, under 5), but each ZIP shows only its ZIP code and office. No customer or subscription numbers in the file',
          'aria-label': 'Export Excel, ZIPs only',
          onclick: () => exportReportingGeoZipXlsx((scope.visible || scopeA).filter(r => geoF.isRecurring(r)), geoF.isActive, true),
        }, '⬇ ZIPs only')),
    ),
    el('div', { class: 'scroll-x', style: { overflow: 'auto', maxHeight: '500px' } },
      // frozen-table: stays a REAL table on phones so the sticky # / ZIP
      // columns pin properly instead of drifting off a blank gutter (per Isaac).
      _geoStickTotal(el('table', { class: 'w-full text-xs frozen-table' },
        el('thead', { class: 'text-[10px] uppercase tracking-wider sticky top-0', style: { background: 'var(--card-2)', color: 'var(--text-muted)', zIndex: 2 } },
          el('tr', {},
            el('th', { class: 'px-3 py-2 font-semibold text-left', style: { background: 'var(--card-2)', width: '40px', position: 'sticky', left: 0, zIndex: 3 } }, '#'),
            (() => { const h = tableHeader(breakdown.labelCol, breakdown.labelKey); Object.assign(h.style, { position: 'sticky', left: '40px', zIndex: 3, boxShadow: '1px 0 0 var(--border)' }); return h; })(),
            tableHeader('State',       'state'),
            tableHeader('Office',      'office'),
            tableHeader('Customers',   'customers',  true),
            tableHeader('Subs',        'subs',       true),
            tableHeader('ACV',         'avgContract', true),
            tableHeader('Active ARR',  'arv',         true),
            tableHeader('Cancels',     'cancellations', true),
            tableHeader(isRetention ? 'Retention %' : 'Attrition %', 'cancelRate',  true),
            tableHeader('Avg Tenure',  'avgTenure',   true),
            tableHeader('2yr+ %',      'twoYrPct',    true),
            tableHeader('Sentricon %', 'sentriconPct', true),
            tableHeader('LTV / Cust',  'ltv',         true),
          ),
        ),
        el('tbody', {},
          // 𝕽 RIDD — everything in the table rolled up (per Isaac, like the leaderboards).
          (() => {
            const T = reportingGeoTotal(sortedItems);
            if (!T.subs) return null;
            const td = (v, cls) => el('td', { class: 'px-3 py-2 text-left font-black ' + (cls || '') }, v);
            return el('tr', { class: 'tabular-nums', style: { background: 'var(--card-2)' } },
              el('td', { class: 'px-3 py-2 text-base leading-none', style: { fontFamily: 'Georgia, "Times New Roman", serif', position: 'sticky', left: 0, zIndex: 1, background: 'var(--card-2)' } }, '\ud835\udd7d'),
              el('td', { class: 'px-3 py-2 text-left font-black', style: { position: 'sticky', left: '40px', zIndex: 1, background: 'var(--card-2)', boxShadow: '1px 0 0 var(--border)' } }, 'RIDD'), td('All'), td(bOffice !== 'all' ? _mktgTC(bOffice) : 'All'),
              td(T.customers.toLocaleString()), td(T.subs.toLocaleString()),
              td('$' + Math.round(T.avgContract).toLocaleString()), td('$' + Math.round(T.arv).toLocaleString()),
              td(T.cancellations.toLocaleString()),
              td(((isRetention ? 1 - T.cancelRate : T.cancelRate) * 100).toFixed(1) + '%'),
              td(T.avgTenure ? T.avgTenure.toFixed(1) + ' mo' : '\u2014'), td(Math.round(T.twoYrPct * 100) + '%'),
              td(Math.round(T.sentriconPct * 100) + '%'), td('$' + Math.round(T.ltv).toLocaleString()));
          })(),
          ...sortedItems.map((it, i) => el('tr', {
            class: 'border-t cursor-pointer hover:brightness-95 transition tabular-nums',
            style: { borderColor: 'var(--border)' },
            // Row click does three things in order:
            //   1. Drill the map to the row's state (if not already)
            //   2. Highlight that row's polygon (ZIP or county) + zoom to it
            //   3. Open the customer drill modal
            // Re-renders the tab before opening the modal so the map
            // updates underneath are visible when the user closes it.
            onclick: () => {
              if (it.state) {
                state.reportingMapLevel = 'state';
                state.reportingMapState = it.state;
              }
              breakdown.applyHighlight(it);
              mountApp();
              openReportingAreaStatsModal({
                area: it,
                kind: breakdown.labelKey === 'county' ? 'County' : 'ZIP',
                peers: breakdown.items,
              });
            },
          },
            el('td', { class: 'px-3 py-2 text-muted-', style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card)' } }, String(i + 1)),
            el('td', { class: 'px-3 py-2 font-semibold whitespace-nowrap', style: { position: 'sticky', left: '40px', zIndex: 1, background: 'var(--card)', boxShadow: '1px 0 0 var(--border)' } }, breakdown.cellLabel(it)),
            el('td', { class: 'px-3 py-2' }, it.state || '—'),
            el('td', { class: 'px-3 py-2 whitespace-nowrap', title: 'Office servicing most of this area\u2019s subs' }, it.office ? _mktgTC(it.office) : '—'),
            el('td', { class: 'px-3 py-2 text-left' }, it.customers.toLocaleString()),
            el('td', { class: 'px-3 py-2 text-left' }, it.subs.toLocaleString()),
            el('td', { class: 'px-3 py-2 text-left' }, '$' + Math.round(it.avgContract).toLocaleString()),
            el('td', { class: 'px-3 py-2 text-left' }, '$' + Math.round(it.arv).toLocaleString()),
            el('td', { class: 'px-3 py-2 text-left' }, it.cancellations.toLocaleString()),
            el('td', { class: 'px-3 py-2 text-left' }, fmtPctTable(it)),
            el('td', { class: 'px-3 py-2 text-left', title: 'Average months on the books (first service → cancel, or → today if still active)' }, it.avgTenure ? it.avgTenure.toFixed(1) + ' mo' : '—'),
            el('td', { class: 'px-3 py-2 text-left', title: 'Share of subs that have lasted 24+ months' }, it.subs ? Math.round(it.twoYrPct * 100) + '%' : '—'),
            el('td', { class: 'px-3 py-2 text-left', title: 'Share of customers with a Sentricon plan' }, it.customers ? Math.round(it.sentriconPct * 100) + '%' : '—'),
            el('td', { class: 'px-3 py-2 text-left font-semibold', title: 'Realized recurring revenue per customer — ARV ÷ 12 × months on the books' }, it.ltv ? '$' + Math.round(it.ltv).toLocaleString() : '—'),
          )),
        ),
      )),
    ),
  );

  // ── Best ZIP opportunities by office (per Isaac, Dec 17 2026) ─────────────
  // "By office, where are our best opportunities at a zip code level to perform well based on our data". We hold no household or
  // market-size data, so this ranks the ZIPs where RIDD ALREADY performs best and has a real base: inside each office, every ZIP with
  // 10+ subs and 5+ active is scored by its percentile among that office's ZIPs: retention 30%, active subs (density) 25%,
  // LTV per customer 20%, ACV 15%, 2yr+ share 10%. Same rows the breakdown above shows (so the office picker and state drill apply).
  const oppTable = (breakdown.labelKey === 'zip') ? (() => { try {
    const W = [['ret', 0.30], ['act', 0.25], ['ltv', 0.20], ['acv', 0.15], ['two', 0.10]];
    const pool = breakdown.items.filter(z => z.office && z.attritionEligible && z.active >= 5);
    const val = { ret: z => 1 - z.cancelRate, act: z => z.active, ltv: z => z.ltv, acv: z => z.avgContract, two: z => z.twoYrPct };
    // Score a set of ZIPs by percentile within that set (the company for the RIDD view, one office for an office view).
    const scoreSet = (zs) => {
      const pct = {}; for (const [k] of W) { const sorted = zs.map(val[k]).sort((a, b) => a - b); pct[k] = (z) => { if (sorted.length < 2) return 0.5; const v = val[k](z); let lo = 0; while (lo < sorted.length && sorted[lo] < v) lo++; let hi = lo; while (hi < sorted.length && sorted[hi] === v) hi++; return ((lo + hi - 1) / 2) / (sorted.length - 1); }; }
      return zs.map(z => ({ z, score: Math.round(W.reduce((t, [k, w]) => t + w * pct[k](z), 0) * 100) })).sort((a, b) => b.score - a.score || b.z.arv - a.z.arv);
    };
    const byOff = new Map(); for (const z of pool) { if (!byOff.has(z.office)) byOff.set(z.office, []); byOff.get(z.office).push(z); }
    const offices = [...byOff.entries()].map(([office, zs]) => ({ office, zs, arv: zs.reduce((t, z) => t + z.arv, 0) })).sort((a, b) => b.arv - a.arv);
    if (!offices.length) return null;
    const sel = state._geoOppOffice && byOff.has(state._geoOppOffice) ? state._geoOppOffice : 'all';   // RIDD (the company) is the default view
    const scored = sel === 'all' ? scoreSet(pool) : scoreSet(byOff.get(sel));
    const TOP = 10, showAll = state._geoOppAll === true, shown = showAll ? scored : scored.slice(0, TOP);
    const th = (t, tip) => el('th', { class: 'px-3 py-2 font-semibold text-left whitespace-nowrap', title: tip || '', style: { background: 'var(--card-2)' } }, t);
    const rows = shown.map((x, i) => { const z = x.z;
      return el('tr', { class: 'border-t cursor-pointer hover:brightness-95 transition tabular-nums', 'data-geo-opp': z.zip, style: { borderColor: 'var(--border)' }, title: 'Open this ZIP: how it compares and its customers',
        onclick: () => { if (z.state) { state.reportingMapLevel = 'state'; state.reportingMapState = z.state; } breakdown.applyHighlight(z); mountApp(); openReportingAreaStatsModal({ area: z, kind: 'ZIP', peers: breakdown.items }); } },
        el('td', { class: 'px-3 py-2 text-muted-' }, String(i + 1)), el('td', { class: 'px-3 py-2 font-semibold whitespace-nowrap' }, z.zip), el('td', { class: 'px-3 py-2' }, z.state || '\u2014'),
        sel === 'all' ? el('td', { class: 'px-3 py-2 whitespace-nowrap' }, _mktgTC(z.office)) : null,
        el('td', { class: 'px-3 py-2' }, z.active.toLocaleString()), el('td', { class: 'px-3 py-2' }, '$' + Math.round(z.avgContract).toLocaleString()), el('td', { class: 'px-3 py-2' }, '$' + Math.round(z.arv).toLocaleString()),
        el('td', { class: 'px-3 py-2' }, ((isRetention ? 1 - z.cancelRate : z.cancelRate) * 100).toFixed(1) + '%'), el('td', { class: 'px-3 py-2' }, z.ltv ? '$' + Math.round(z.ltv).toLocaleString() : '\u2014'),
        el('td', { class: 'px-3 py-2' }, Math.round(z.twoYrPct * 100) + '%'),
        el('td', { class: 'px-3 py-2', style: { minWidth: '120px' } }, el('div', { class: 'flex items-center gap-2' }, el('div', { style: { flex: '1', height: '8px', background: 'var(--card-2)', borderRadius: '999px', overflow: 'hidden' } }, el('div', { style: { width: x.score + '%', height: '100%', background: 'var(--accent)' } })), el('span', { class: 'font-black', style: { minWidth: '24px' } }, String(x.score)))));
    });
    const picker = el('select', { 'data-geo-opp-office': '1', 'aria-label': 'Office', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      onchange: (e) => { state._geoOppOffice = e.target.value; state._geoOppAll = false; mountApp(); } },
      el('option', { value: 'all', selected: sel === 'all' }, 'RIDD (all offices)'), ...offices.map(o => el('option', { value: o.office, selected: sel === o.office }, _mktgTC(o.office))));
    // Most popular packages and add-ons in the ZIPs shown above (per Isaac, Dec 18 2026). A package is the plan's service type
    // as FieldRoutes holds it today (several are still combined, so it reads messy until the CRM is broken out into base plans
    // plus ticket items); add-ons are the ticket items in the add_ons table, so they fill in as the CRM is updated.
    const popBlock = (() => { try {
      const act = []; for (const x of shown) for (const r of (x.z.rows || [])) if (geoF.isActive(r)) act.push(r);
      if (!act.length) return null;
      const pk = new Map(); for (const r of act) { const k = String(r.subscription || '').trim() || 'Unknown'; const m = pk.get(k) || pk.set(k, { n: 0, arv: 0 }).get(k); m.n += 1; m.arv += Number(r.annual_recurring_value) || 0; }
      const pkgs = [...pk.entries()].map(([k, m]) => ({ k, n: m.n, share: m.n / act.length, acv: m.n ? m.arv / m.n : 0 })).sort((u, v) => v.n - u.n).slice(0, 6);
      const ids = new Set(act.map(r => String(r.subscription_id))); const ao = new Map(); let aoAny = 0;
      for (const a of (Array.isArray(state.addOns) ? state.addOns : [])) { if (a.removed_at || !ids.has(String(a.subscription_id))) continue; const k = String(a.service_name || '').trim() || 'Unknown'; const m = ao.get(k) || ao.set(k, { n: 0, rec: 0, init: 0 }).get(k); m.n += 1; m.rec += Number(a.recurring_amount) || 0; m.init += Number(a.initial_amount) || 0; aoAny += 1; }
      const adds = [...ao.entries()].map(([k, m]) => ({ k, n: m.n, share: m.n / act.length, rec: m.n ? m.rec / m.n : 0, init: m.n ? m.init / m.n : 0 })).sort((u, v) => v.n - u.n).slice(0, 6);
      const pth = (t, r) => el('th', { class: 'px-3 py-2 font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), style: { background: 'var(--card-2)' } }, t), ptd = (v, r) => el('td', { class: 'px-3 py-2 tabular-nums ' + (r ? 'text-right' : 'text-left') }, v);
      const tbl = (title, head, rowsEl, empty) => el('div', { class: 'min-w-0', style: { flex: '1 1 340px' } }, el('div', { class: 'px-4 pt-3 pb-1 text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--text-muted)' } }, title),
        rowsEl.length ? el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs' }, el('thead', { class: 'text-[10px] uppercase tracking-wider', style: { color: 'var(--text-muted)' } }, el('tr', {}, ...head)), el('tbody', {}, ...rowsEl))) : el('div', { class: 'px-4 py-3 text-xs', style: { color: 'var(--text-muted)' } }, empty));
      return el('div', { class: 'border-t flex flex-wrap', 'data-geo-pop': '1', style: { borderColor: 'var(--border)' } },
        tbl('Most popular packages \u00b7 ' + act.length.toLocaleString() + ' active subs', [pth('Package'), pth('Active', 1), pth('Share', 1), pth('ACV', 1)],
          pkgs.map(x => el('tr', { class: 'border-t', 'data-geo-pkg': x.k, style: { borderColor: 'var(--border)' } }, ptd(x.k), ptd(x.n.toLocaleString(), 1), ptd(Math.round(x.share * 100) + '%', 1), ptd('$' + Math.round(x.acv).toLocaleString(), 1))), 'No active subscriptions'),
        tbl('Most popular add-ons', [pth('Add-on'), pth('On', 1), pth('Attach', 1), pth('Recurring', 1)],
          adds.map(x => el('tr', { class: 'border-t', 'data-geo-addon': x.k, style: { borderColor: 'var(--border)' } }, ptd(x.k), ptd(x.n.toLocaleString(), 1), ptd((x.share * 100).toFixed(1) + '%', 1), ptd('$' + Math.round(x.rec).toLocaleString(), 1))), 'No add-on ticket items on these subscriptions yet'));
    } catch (e) { console.warn('[geo] popular packages skipped:', e && e.message); return null; } })();
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'p-4 border-b flex items-center gap-3 flex-wrap', style: { borderColor: 'var(--border)' } }, el('h3', { class: 'card-h flex-1 min-w-0' }, 'Best ZIP opportunities'), picker),
      el('div', { class: 'scroll-x', style: { overflow: 'auto', maxHeight: '620px' } }, el('table', { class: 'w-full text-xs' },
        el('thead', { class: 'text-[10px] uppercase tracking-wider sticky top-0', style: { color: 'var(--text-muted)', zIndex: 2 } }, el('tr', {}, th('#'), th('ZIP'), th('State'), sel === 'all' ? th('Office') : null, th('Active', 'Active subscriptions in the ZIP'), th('ACV', 'Average contract value per subscription'), th('Active ARR'), th(isRetention ? 'Retention %' : 'Attrition %'), th('LTV / Cust', 'Realized recurring revenue per customer'), th('2yr+ %', 'Share of subs that have lasted 24+ months'), th('Score', 'Retention 30%, active accounts 25%, LTV per customer 20%, ACV 15%, 2yr+ share 10%; ZIPs with 10+ subscriptions and 5+ active'))),
        el('tbody', {}, ...rows)),
        scored.length > TOP ? el('div', { class: 'px-3 py-2' }, el('button', { type: 'button', class: 'text-[11px] font-bold underline', style: { color: 'var(--accent)', textUnderlineOffset: '2px' }, onclick: () => { state._geoOppAll = !showAll; mountApp(); } }, showAll ? 'Show top ' + TOP : 'Show all ' + scored.length)) : null), popBlock);
  } catch (e) { console.warn('[geo] opportunity table skipped:', e && e.message); return null; } })() : null;

  // ── State-by-state summary (country level only) ─────────────────────
  // Answers "how does THIS branch do in NC vs SC?" — set the office filter
  // and each row is that branch's book within one state. Attrition/retention
  // uses the same 10-sub floor as everywhere else on the tab.
  const stateSummaryTable = (mapLevel !== 'state') ? (() => {
    // Office (default) ⇄ State — per Isaac. Same columns either way.
    const summaryBy = state.reportingGeoSummaryBy === 'state' ? 'state' : 'office';
    const rows = summaryBy === 'state'
      ? Object.entries(agg.states || {})
          .filter(([code]) => code && code !== 'Unknown')
          .map(([code, s]) => ({ code, name: REPORTING_STATE_CODE_TO_NAME[code] || code, ...s }))
          .sort((a, b) => b.subs - a.subs)
      : Object.entries(agg.offices || {})
          .map(([name, s]) => ({ code: null, name: name === 'Unknown' ? 'No office' : _mktgTC(name), _unknown: name === 'Unknown', ...s }))
          .sort((a, b) => (a._unknown - b._unknown) || (b.subs - a.subs));
    if (rows.length < 1) return null;
    const floor = (agg.attritionMinSubs || 10);
    const byToggle = el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } },
      ...[['office', 'Office'], ['state', 'State']].map(([v, l]) => el('button', {
        class: 'px-2.5 py-1 text-[11px] font-bold transition',
        style: summaryBy === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' },
        onclick: () => { state.reportingGeoSummaryBy = v; mountApp(); },
      }, l)));
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'p-4 border-b flex items-start gap-3 flex-wrap', style: { borderColor: 'var(--border)' } },
        el('div', { class: 'flex-1 min-w-0' },
          el('h3', { class: 'card-h' }, summaryBy === 'state' ? 'State breakdown' : 'Office breakdown')),
        byToggle),
      el('div', { style: { overflow: 'auto', maxHeight: '70vh' } },
        _geoStickTotal(el('table', { class: 'w-full text-xs' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider', style: { background: 'var(--card-2)', color: 'var(--text-muted)', position: 'sticky', top: 0, zIndex: 2 } },
            el('tr', {},
              el('th', { class: 'px-3 py-2 text-left font-semibold', style: { position: 'sticky', left: 0, zIndex: 3, background: 'var(--card-2)', boxShadow: '1px 0 0 var(--border)' }, title: summaryBy === 'state' ? 'Click a row to drill the map into that state' : 'Office' }, summaryBy === 'state' ? 'State' : 'Office'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Distinct customers with a recurring subscription' }, 'Customers'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Recurring subscriptions (same set as the Overview)' }, 'Subs'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Subscriptions currently active (status Active, no cancel date)' }, 'Active'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Average contract value per subscription' }, 'ACV'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Active ARR \u2014 annual recurring revenue from active subs (same figure as the Overview card)' }, 'Active ARR'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Real cancels (excluded reasons from Configurations don\u2019t count)' }, 'Cancels'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: isRetention ? 'Retention = 1 \u2212 cancels \u00f7 subs (10+ subs)' : 'Attrition = cancels \u00f7 subs (10+ subs)' }, isRetention ? 'Retention %' : 'Attrition %'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Active subs ÷ all subs' }, 'Active %'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Average months on the books' }, 'Avg Tenure'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Share of customers with a Sentricon (termite) plan on their account' }, 'Sentricon %'),
              el('th', { class: 'px-3 py-2 text-left font-semibold', title: 'Realized recurring revenue per customer' }, 'LTV / Cust'),
              summaryBy !== 'state' ? null : el('th', { class: 'px-3 py-2 text-left font-semibold', title: summaryBy === 'state' ? 'Offices servicing this state, biggest first' : 'States this office services, biggest first' }, summaryBy === 'state' ? 'Offices' : 'States'))),
          el('tbody', {},
            (() => {
              const T = reportingGeoTotal(rows);
              if (!T.subs) return null;
              const td = (v, o = {}) => el('td', { class: 'px-3 py-2 text-left font-black', style: o.style || {} }, v);
              return el('tr', { class: 'tabular-nums', style: { background: 'var(--card-2)' } },
                td('RIDD', { style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card-2)', boxShadow: '1px 0 0 var(--border)' } }),
                td(T.customers.toLocaleString()), td(T.subs.toLocaleString()), td(T.active.toLocaleString()),
                td('$' + Math.round(T.avgContract).toLocaleString()), td('$' + Math.round(T.arv).toLocaleString()),
                td(T.cancellations.toLocaleString()),
                td(((isRetention ? 1 - T.cancelRate : T.cancelRate) * 100).toFixed(1) + '%'),
                td(T.subs ? Math.round(T.active / T.subs * 100) + '%' : '\u2014'),
                td(T.avgTenure ? T.avgTenure.toFixed(1) + ' mo' : '\u2014'),
                td(Math.round(T.sentriconPct * 100) + '%'), td('$' + Math.round(T.ltv).toLocaleString()),
                summaryBy !== 'state' ? null : td(rows.length + ' states'));
            })(),
            ...rows.map(s => {
              const rated = s.subs >= floor;
              const v = isRetention ? (1 - s.cancelRate) : s.cancelRate;
              return el('tr', {
                class: 'border-t tabular-nums' + ((s.rows || []).length ? ' cursor-pointer' : ''),
                style: { borderColor: 'var(--border)' },
                // Click = the accounts in the row (per Isaac, Oct 14 — e.g. fix the "AC" / "AA" state codes in FieldRoutes).
                title: (s.rows || []).length ? 'Show the ' + (s.rows || []).length.toLocaleString() + ' subscriptions in ' + s.name : '',
                onclick: (s.rows || []).length ? () => openReportingDrillModal({ chartTitle: 'Geographic \u00b7 ' + s.name, sliceLabel: (s.rows || []).length.toLocaleString() + ' subscription' + ((s.rows || []).length === 1 ? '' : 's') + ' \u00b7 ' + s.name, rows: s.rows, formatValue: fmt.usd0 }) : undefined,
              },
                el('td', { class: 'px-3 py-2 font-semibold whitespace-nowrap', style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card)', boxShadow: '1px 0 0 var(--border)' } }, s.name),
                el('td', { class: 'px-3 py-2 text-left' }, s.customers.toLocaleString()),
                el('td', { class: 'px-3 py-2 text-left' }, s.subs.toLocaleString()),
                el('td', { class: 'px-3 py-2 text-left' }, s.active.toLocaleString()),
                el('td', { class: 'px-3 py-2 text-left' }, '$' + Math.round(s.avgContract).toLocaleString()),
                el('td', { class: 'px-3 py-2 text-left' }, '$' + Math.round(s.arv).toLocaleString()),
                el('td', { class: 'px-3 py-2 text-left' }, s.cancellations.toLocaleString()),
                el('td', { class: 'px-3 py-2 text-left font-semibold', style: rated && !isRetention && s.cancelRate > 0.25 ? { color: '#DC2626' } : {} },
                  rated ? (v * 100).toFixed(1) + '%' : el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '< ' + floor + ' subs')),
                el('td', { class: 'px-3 py-2 text-left' }, s.subs ? Math.round(s.active / s.subs * 100) + '%' : '—'),
                el('td', { class: 'px-3 py-2 text-left' }, s.avgTenure ? s.avgTenure.toFixed(1) + ' mo' : '—'),
                el('td', { class: 'px-3 py-2 text-left' }, s.customers ? Math.round((s.sentriconPct || 0) * 100) + '%' : '—'),
                el('td', { class: 'px-3 py-2 text-left font-semibold' }, s.ltv ? '$' + Math.round(s.ltv).toLocaleString() : '—'),
                // (Office view: the States column is gone — mis-sourced states are a Needs-attention check now, per Isaac.)
                summaryBy !== 'state' ? null : el('td', { class: 'px-3 py-2 whitespace-nowrap text-muted-' }, (() => {
                  const c = new Map();
                  for (const r of (s.rows || [])) { const o = summaryBy === 'state' ? r.office_name : (r.state || ''); c.set(o, (c.get(o) || 0) + 1); }
                  const ents = [...c.entries()].sort((a, b) => b[1] - a[1]);
                  if (!ents.length) return '\u2014';
                  // Phones: just the count — tap for a table of the states (each
                  // row opens the customer drill), so the column stays narrow.
                  if (_phone) {
                    return el('button', {
                      class: 'px-1.5 py-0.5 rounded text-[10px] font-semibold',
                      style: { background: 'var(--card-2)', border: '1px solid var(--border-2)', color: 'var(--text)' },
                      onclick: (e) => {
                        e.stopPropagation();
                        const overlay = el('div', { class: 'modal-overlay' });
                        overlay.addEventListener('click', (ev) => { if (ev.target === overlay) overlay.remove(); });
                        const unitLabel = summaryBy === 'state' ? 'office' : 'state';
                        overlay.append(el('div', { class: 'card p-4 flex flex-col gap-3', style: { width: 'min(520px, 94vw)', maxHeight: '85vh', overflow: 'auto' } },
                          el('div', { class: 'flex items-start justify-between gap-3' },
                            el('div', {}, el('div', { class: 'text-[9px] uppercase tracking-widest', style: { color: 'var(--text-subtle)' } }, s.name), el('div', { class: 'text-lg font-black' }, ents.length + ' ' + unitLabel + (ents.length === 1 ? '' : 's'))),
                            el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×')),
                          el('table', { class: 'w-full text-xs' },
                            el('thead', { class: 'text-[10px] uppercase tracking-wider', style: { color: 'var(--text-muted)' } }, el('tr', {}, el('th', { class: 'py-1 text-left' }, unitLabel), el('th', { class: 'py-1 text-right' }, 'Subs'), el('th', { class: 'py-1 text-right' }, 'Active ARR'))),
                            el('tbody', {}, ...ents.map(([o, n]) => {
                              const rs = (s.rows || []).filter(r => (summaryBy === 'state' ? r.office_name : (r.state || '')) === o);
                              const arr = rs.reduce((a, r) => a + ((typeof reportingFilters === 'function' && reportingFilters().isActive(r)) ? (Number(r.annual_recurring_value) || 0) : 0), 0);
                              return el('tr', { class: 'border-t cursor-pointer', style: { borderColor: 'var(--border)' }, onclick: () => openReportingDrillModal({ chartTitle: s.name + ' \u2014 customers filed under ' + (o || 'no ' + unitLabel), sliceLabel: rs.length.toLocaleString() + ' subscription' + (rs.length === 1 ? '' : 's'), rows: rs, formatValue: fmt.usd0 }) },
                                el('td', { class: 'py-1.5 font-semibold' }, o || '??'), el('td', { class: 'py-1.5 text-right tabular-nums' }, n.toLocaleString()), el('td', { class: 'py-1.5 text-right tabular-nums' }, '$' + Math.round(arr).toLocaleString()));
                            })))));
                        document.body.append(overlay);
                      },
                    }, ents.length + ' ' + (summaryBy === 'state' ? 'office' : 'state') + (ents.length === 1 ? '' : 's'));
                  }
                  // Office view: every state is a chip → click for the customers
                  // filed under it (per Isaac — spotting wrong states in the CRM).
                  // State view: offices read as "Myrtle Beach · Charleston" (per
                  // Isaac — the bare run of names was hard to parse).
                  return el('span', { class: 'flex items-center gap-1 flex-wrap' }, ...ents.map(([o, n], i) => summaryBy === 'state'
                    ? el('span', { class: 'whitespace-nowrap', title: n.toLocaleString() + ' sub' + (n === 1 ? '' : 's') }, i ? el('span', { class: 'mx-1', style: { color: 'var(--text-subtle)' } }, '|') : null, _mktgTC(o))
                    : el('button', {
                        class: 'px-1.5 py-0.5 rounded text-[10px] font-semibold transition hover:brightness-95',
                        style: { background: 'var(--card-2)', border: '1px solid var(--border-2)', color: 'var(--text)' },
                        title: n.toLocaleString() + ' sub' + (n === 1 ? '' : 's') + ' filed under ' + (o || 'no state') + ' \u2014 click to see the customers',
                        onclick: (e) => {
                          e.stopPropagation();
                          const rows = (s.rows || []).filter(r => (r.state || '') === o);
                          openReportingDrillModal({ chartTitle: s.name + ' \u2014 customers filed under ' + (o || 'no state'), sliceLabel: rows.length.toLocaleString() + ' subscription' + (rows.length === 1 ? '' : 's'), rows, formatValue: fmt.usd0 });
                        },
                      }, (o || '??') + ' \u00b7 ' + n.toLocaleString())));
                })()));
            }))))));
  })() : null;

  return el('div', { class: 'flex flex-col gap-4' },
    filterBar ? reportingPinBar('geo', filterBar) : null,
    compareNotice,
    svcOutBanner,
    breadcrumb,
    // Metric picker (and service legend) live INSIDE the map card — they only
    // drive the map, so they sit flush on top of it.
    el('div', { class: 'card overflow-hidden' }, metricToggle, svcLegend, mapEl),
    stateSummaryTable,
    breakdownTable,
    oppTable,
  );
}

