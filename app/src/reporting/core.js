// ┌─ src/70-reporting-core.js ─────────────────────────────────────────────────────
// │ Reporting data layer: subscription snapshot loading, recurring/cancel/source rules, retention population rules.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
// Given the active-test, return the ACTIVE subs that data-hygiene says are
// probably stale and should be closed, each stamped with a _flagReason:
//   • retired service, still Active                → "Retired service"
//   • one-time service, Active AND already serviced → "One-time already serviced"
// A one-time sub that's Active but NOT yet serviced (completed = 0) is left
// alone — that's a legit sold-not-started subscription.
function reportingFlaggedActive(rows, isActive) {
  const lc = reportingServiceLifecycleMap();
  const out = [];
  for (const r of rows) {
    if (!isActive(r)) continue;
    const kind = lc.get(r.subscription);
    const completed = Number(r.subscription_completed_services) || 0;
    let reason = null;
    if (kind === 'retired') reason = 'Retired service — should be closed';
    else if (kind === 'onetime' && completed >= 1 && !_oneTimeFollowUpPending(r, completed)) reason = 'One-time already serviced (' + completed + ') — should be closed';
    if (reason) out.push({ ...r, _flagReason: reason });
  }
  return out;
}
// One-time jobs that come with a follow-up visit (per Isaac, Oct 14) stay open
// until it is done: German roach — a follow-up 2 weeks after the initial;
// rodent — 60 days after. Kept while only the initial is completed and the
// follow-up window (plus a week's grace to get it on the schedule) hasn't
// passed; once the follow-up is completed, or the window is long gone, the
// plan should be closed and is flagged again.
const ONE_TIME_FOLLOW_UP_DAYS = [[/german\s*roach|\broach/i, 14], [/rodent|\brats?\b|\bmice\b|\bmouse\b/i, 60]];
function _oneTimeFollowUpDays(r) {
  const name = String(r.subscription || '');
  for (const [re, d] of ONE_TIME_FOLLOW_UP_DAYS) if (re.test(name)) return d;
  return null;
}
function _oneTimeFollowUpPending(r, completed) {
  const days = _oneTimeFollowUpDays(r); if (days == null || completed >= 2) return false;
  const start = String(r.initial_service || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return false;
  const due = new Date(start + 'T00:00'); due.setDate(due.getDate() + days + 7);
  return new Date() <= due;
}

// Cancellation reasons the admin has marked as NOT counting toward attrition
// (Configurations tab). A canceled sub whose reason is in this set is excluded
// from churn everywhere — Overview cancel count/rate AND the Geographic map.
// Null/blank reason normalizes to 'Unspecified' to match the donut grouping.
// Normalize a cancel reason for matching/consolidation — collapse whitespace,
// trim, lowercase. So "Moved", "moved " and "Moved" all reconcile to one.
// Normalize a cancel reason for matching: collapse whitespace, lowercase,
// and strip trailing punctuation — the CRM carries both "Unspecified." and
// "Unspecified", and "Sales Rep Error " with a trailing space. Without this,
// a Configurations choice can silently miss a variant spelling.
// FieldRoutes renamed several cancellation reasons over time; exports keep
// the label as it read when the cancel was logged, so the same reason ID
// shows up under two spellings. Canonicalize the legacy names everywhere.
const _CANCEL_REASON_ALIASES = {
  'inbound renewal': 'renewal - inbound',
  'outbound renewal': 'renewal - outbound',
  'loyalty renewal': 'renewal - loyalty',
  'service pro upsell renewal': 'renewal - service pro upsell',
};
const _CANCEL_REASON_DISPLAY = {
  'inbound renewal': 'Renewal - Inbound',
  'outbound renewal': 'Renewal - Outbound',
  'loyalty renewal': 'Renewal - Loyalty',
  'service pro upsell renewal': 'Renewal - Service Pro Upsell',
};
function _normCancelReason(s) { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '').toLowerCase(); return _CANCEL_REASON_ALIASES[t] || t; }
function reportingExcludedCancelReasons() { return _retenMemoGet('excl', _reportingExcludedCancelReasonsBuild); }
function _reportingExcludedCancelReasonsBuild() {
  if (!_retenWhatIf('exclReasons', true)) return new Set();
  const cfg = state.reportingCancelConfig || [];
  const set = new Set(cfg.filter(c => c.counts_attrition === false).map(c => _normCancelReason(c.reason)));
  // Retention-tab slicers (session only): per-reason include / exclude on
  // top of the saved config — the Settings panel stays the source of truth
  // for the rest of the app.
  const w = state._retenWhatIf;
  if (w && w.reasons && state.reportingSubTab === 'waterfall') for (const k in w.reasons) { if (w.reasons[k]) set.add(k); else set.delete(k); }
  return set;
}
// A cancel reason belongs to a subscription that is cancelled (per Isaac, Dec 15 2026, on #108936: "cancellation
// reasons need to be looked at at the subscription level"). The reason in the data is the subscription's latest
// cancellation note, and a plan that was cancelled once and then reactivated keeps both that note and its old cancel
// date: #108936's plan is Active with 25 services and still carried "Sold Not Started (No Initial)" from a note dated
// Dec 4 2024. RevHawk, Dec 15 2026: 491 Active subscriptions carry an old cancel date and note, and 290 of the 328 rows
// on "Sold, Not Started, but the initial was completed" were these. So an Active subscription has no reason in force,
// whatever its history says. With no status on the row, a cancel date decides.
function reportingSubHasCancel(r) {
  if (!r) return false; const st = String(r.subscription_status || '').trim();
  return st ? !/^active$/i.test(st) : !!String(r.subscription_date_canceled || '').trim();
}
function reportingCancelReasonOf(r) {
  if (!reportingSubHasCancel(r)) return 'Unspecified';
  // Tidy for display/grouping too — otherwise "Unspecified." and
  // "Unspecified" chart as two different reasons.
  const raw = String(r.subscription_cancellation_reason || '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
  if (!raw) return 'Unspecified';
  return _CANCEL_REASON_DISPLAY[raw.toLowerCase()] || raw;
}

// Lead sources the admin marked as NOT counting (Configurations tab). Subs
// from an excluded source (e.g. Miscellaneous) drop out of ALL snapshot-based
// reporting — they're filtered at the shared `visible` set so Overview,
// Geographic, Rep Performance and Waterfall all inherit it, and Inside Sales
// skips them too. Null/blank source normalizes to 'Unspecified'.
function reportingExcludedSources() {
  const cfg = state.reportingSourceConfig || [];
  return new Set(cfg.filter(c => c.included === false).map(c => c.source));
}
function reportingSourceOf(r) {
  return (r.subscription_source || '').trim() || 'Unspecified';
}
// Revenue classification of a lead source — the single source of truth for how
// the app counts revenue from that source: 'new', 'renewal', or 'upsell'.
// Admin override lives in reporting_source_config.revenue_class (Configurations →
// Lead Sources); when unset it falls back to the source NAME (the historical
// rule): "…Renewal…" → renewal, "…Upsell…" → upsell, everything else → new.
// Services that are never a sale / never pay (settings audit, Sep 30): the
// FieldRoutes global exclusions + every service type marked Hidden in
// Settings → Reporting rules → Service types. The server syncs read the
// SAME two sources (netlify/lib/rules.js loadNonSaleServices).
let _hidSvcRef = null, _hidSvcSet = null;
function reportingNonSaleService(name) {
  const n = String(name || '').trim();
  if (typeof FR_GLOBAL_EXCLUDED_SERVICES !== 'undefined' && FR_GLOBAL_EXCLUDED_SERVICES.has(n)) return true;
  const cfg = state.reportingServiceConfig || [];
  if (_hidSvcRef !== cfg) { _hidSvcRef = cfg; _hidSvcSet = new Set(cfg.filter(c => c && c.is_hidden).map(c => String(c.service_name || '').trim())); }
  return _hidSvcSet.has(n);
}
let _srcClassMap = null, _srcClassRef = null;
function reportingSourceClass(sourceName) {
  const name = String(sourceName || '').trim();
  // Map rebuilt only when the config array identity changes — the old
  // Array.find ran per SALE inside 100k-row loops (~8M comparisons/render).
  const cfgArr = state.reportingSourceConfig || [];
  if (_srcClassRef !== cfgArr) {
    _srcClassRef = cfgArr;
    _srcClassMap = new Map();
    for (const c of cfgArr) if (c && c.source && c.revenue_class) _srcClassMap.set(c.source, c.revenue_class);
  }
  const hit = _srcClassMap.get(name);
  if (hit) return hit;
  if (/renewal/i.test(name)) return 'renewal';
  if (/upsell/i.test(name))  return 'upsell';
  return 'new';
}
// Marketing / Inside Sales counts ONLY Office Staff accounts (the call center).
// Door-to-door (Sales Rep) and technician upsells are excluded — rep type comes
// from the Customer Report's "Sold By Type".
function reportingIsOfficeStaff(r) {
  return String((r && r.sold_by_type) || '').trim() === 'Office Staff';
}

// Filters + flag helpers used by every chart. Centralized so the rules
// (hide hidden services, exclude 3-day RORs from churn, etc.) live in
// one place and can't drift between charts.
// A subscription that never became a customer: no completed initial service
// (status not Completed and no serviced date) AND it's either sitting Frozen
// in the CRM (the "removed" cards — e.g. custs 162628 / 178498) or was
// cancelled as Sold-Not-Started / No Initial. Active-but-unscheduled and
// Pending initials are NOT touched — those are still future business.
const _NO_INITIAL_REASON_RE = /sold,?\s*not\s*started|no\s*initial/i;
function reportingNeverStarted(r) {
  if (!r) return false;
  const initDone = String(r.initial_status || '').toLowerCase() === 'completed' || !!r.initial_serviced_date;
  if (initDone) return false;
  const frozen = String(r.subscription_status || '').toLowerCase() === 'frozen';
  const snsReason = _NO_INITIAL_REASON_RE.test(String(reportingCancelReasonOf(r) || ''));
  return frozen || snsReason;
}
function reportingFilters() {
  const cfgByName = new Map((state.reportingServiceConfig || []).map(c => [c.service_name, c]));
  const isHidden    = (r) => !!cfgByName.get(r.subscription)?.is_hidden;
  // Recurring is decided per SERVICE TYPE (admin override, else ARV data
  // guess) — see reportingServiceRecurringMap. This means even a $0-ARV
  // row (e.g. a frozen month) of a recurring service still counts recurring.
  const recurringByName = reportingServiceRecurringMap();
  const isRecurring = (r) => reportingRecurringMode() === 'arv'
    ? (Number(r.annual_recurring_value) || 0) > 0
    : !!recurringByName.get(r.subscription);
  // Active = currently in service. Both the status field and the cancel
  // date have to agree — a row with status=Active but a cancel date is
  // a frozen/lapsed sub, not active.
  const isActive = (r) => {
    const s = (r.subscription_status || '').toLowerCase();
    return s === 'active' && !r.subscription_date_canceled;
  };
  // Cancellation: any canceled recurring sub, UNLESS its reason is config-
  // excluded from attrition (Configurations tab). Non-recurring (one-time)
  // cancels are excluded too — they're not real attrition.
  const excludedReasons = reportingExcludedCancelReasons();
  const isRealCancel = (r) => {
    if (!r.subscription_date_canceled) return false;
    if (!isRecurring(r)) return false;
    if (reportingExcludeRorChurn() && _reporting3dayRor(r)) return false;
    return reportingCancelCountsByReason(r);   // renewals / combines strung together (src/66-scorecards.js)
  };
  // all / visible / recurring are kept while the snapshot and the rules that shape them are unchanged (Dec 28 2026 speed
  // sweep): every call re-filtered 110k rows, and the fresh arrays defeated every cache keyed on them downstream (the
  // Overview branch table, the book cards). Keyed on the snapshot itself, the service and source configs, the branch
  // exclusions and renames, and the app's save / resync counter. The closures above are rebuilt each call (cheap).
  // The hidden service types and excluded sources are keyed by NAME, not only by array identity: Settings flips is_hidden in place.
  const _fk = [state.reportingSubscriptions, (state.reportingServiceConfig || []).filter(c => c && c.is_hidden).map(c => c.service_name).join('|'), [...reportingExcludedSources()].sort().join('|'),
    JSON.stringify([...reportingExcludedBranches()].sort()) + '|' + JSON.stringify(reportingBranchRenames()), window._riddMutRev || 0];
  const _fm = reportingFilters._m;
  if (_fm && _fm.k.length === _fk.length && _fm.k.every((v, i) => v === _fk[i])) return { all: _fm.all, visible: _fm.visible, recurring: _fm.recurring, cfgByName, isHidden, isRecurring, isActive, isRealCancel };
  const all = reportingApplyBranchRules(state.reportingSubscriptions || []);
  // `visible` is the master set every snapshot-based tab reads from. It drops
  // Hidden service types AND subs from excluded lead sources (Configurations),
  // so a source like Miscellaneous falls out of all reporting at once — and
  // (per Isaac) subscriptions that NEVER STARTED: no initial service ever
  // completed AND either frozen/removed in the CRM or cancelled as
  // Sold-Not-Started / No Initial. Those are dead cards, not customers.
  const excludedSources = reportingExcludedSources();
  const visible = all.filter(r => !isHidden(r) && !excludedSources.has(reportingSourceOf(r)) && !reportingNeverStarted(r));
  const recurring = visible.filter(isRecurring);
  reportingFilters._m = { k: _fk, all, visible, recurring };
  return { all, visible, recurring, cfgByName, isHidden, isRecurring, isActive, isRealCancel };
}

// Group rows by key, summing a value. Returns [{ label, value }] sorted desc.
function reportingGroupSum(rows, keyFn, valueFn) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (k == null || k === '') continue;
    map.set(k, (map.get(k) || 0) + (Number(valueFn(r)) || 0));
  }
  return [...map.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}
function reportingGroupCount(rows, keyFn) {
  return reportingGroupSum(rows, keyFn, () => 1);
}

// Like reportingGroupSum but returns the mean per group instead of the
// total. Used by ACV by Service — slice "size" is the avg contract value
// per sub for that service, not the total. Empty groups are dropped.
function reportingGroupAvg(rows, keyFn, valueFn) {
  const groups = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (k == null || k === '') continue;
    const v = Number(valueFn(r)) || 0;
    if (!groups.has(k)) groups.set(k, { sum: 0, count: 0 });
    const g = groups.get(k);
    g.sum += v;
    g.count += 1;
  }
  return [...groups.entries()]
    .map(([label, { sum, count }]) => ({ label, value: count > 0 ? sum / count : 0 }))
    .sort((a, b) => b.value - a.value);
}

// Bucket a days_past_due value into one of five named tiers. Returns
// 'Current' for null / 0 / negative inputs and rolls everything over
// 90 days into a single tail bucket.
function reportingAgingBucket(days) {
  const d = Number(days) || 0;
  if (d <= 30) return 'Current';     // FieldRoutes: ≤30 days is "current"
  if (d <= 60) return '31–60 days';
  if (d <= 90) return '61–90 days';
  return '90+ days';
}
const REPORTING_AGING_ORDER = ['Current', '31–60 days', '61–90 days', '90+ days'];
// Services per Customer slices (per Isaac, Sep 23): bundles (Pest + Mosquito…) are ONE subscription in FieldRoutes, so the split is about Sentricon — no Sentricon · Sentricon + a pest plan · Sentricon only.
const REPORTING_DEPTH_ORDER = ['No Sentricon', 'Sentricon + pest plan', 'Sentricon only'];
const reportingDepthBucket = (n) => n >= 3 ? '3+ services' : n === 2 ? '2 services' : '1 service';

// Initial service for the drills (per Isaac, Oct 17 — Crystal Bennett is scheduled for the 20th but showed "—"):
// FieldRoutes' initial_service only fills in once it's DONE. Not done yet → the booked appointment date, marked
// scheduled. { iso, scheduled }
function _drillInitial(r) {
  const done = String(r.initial_service || r.initial_serviced_date || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(done)) return { iso: done, scheduled: false };
  const st = String(r.initial_status || '').toLowerCase();
  const appt = String(r.initial_appt_date || '').slice(0, 10);
  if (st === 'pending' && /^\d{4}-\d{2}-\d{2}$/.test(appt)) return { iso: appt, scheduled: true };
  return { iso: '', scheduled: false };
}
// Customer tenure bucket from initial_service date — years between then
// and today. Returns 'Unknown' for missing / unparseable dates so the
// chart can still surface them as a separate slice instead of dropping.
function reportingTenureBucket(initialService, today = new Date()) {
  if (!initialService) return 'Unknown';
  const start = new Date(initialService + 'T00:00');
  if (Number.isNaN(start.getTime())) return 'Unknown';
  const years = (today - start) / (365.25 * 86400000);
  if (years < 1) return '<1 year';
  if (years < 2) return '1–2 years';
  if (years < 3) return '2–3 years';
  if (years < 4) return '3–4 years';
  return '4+ years';
}
const REPORTING_TENURE_ORDER = ['<1 year', '1–2 years', '2–3 years', '3–4 years', '4+ years', 'Unknown'];

// Doughnut chart card — title, chart, total, top-N legend with a rolled-up
// "Other" row for the long tail. `key` must be stable across renders so the
// Chart.js instance can be cleanly destroyed before re-creation. When
// `colorMap` is provided (compare mode), labels look up colors there so
// the same service is the same color across both offices' pies.
function reportingPieCard({ key, title, slices, formatValue, totalLabel, subline, top = 6, officeLabel, colorMap, overrideTotal, hidePercent, preserveOrder, onSliceClick, onOtherClick, footerAction, headerRight }) {
  const id = 'rpt-pie-' + key;
  const formatter = formatValue || ((n) => Number(n).toLocaleString());
  // `preserveOrder` keeps the caller's order (used for aging buckets so
  // Current → 90+ stays in time order rather than reshuffling by $).
  const filtered = slices.filter(s => s.value > 0);
  const sorted = preserveOrder ? filtered : [...filtered].sort((a, b) => b.value - a.value);
  // `overrideTotal` lets the caller display a different bottom-line
  // total than the slice sum (used for ACV — slices are per-service
  // averages, total is the weighted overall average across all subs).
  const sliceSum = sorted.reduce((s, x) => s + x.value, 0);
  const overall = overrideTotal != null ? overrideTotal : sliceSum;
  const colorFor = (label, idx) => colorMap?.[label] || (typeof officeColorOf === 'function' && officeColorOf(label)) || REPORTING_PALETTE[idx % REPORTING_PALETTE.length];   // an office slice wears its CRM colour (per Isaac, Dec 15 2026)

  const cvsWrap = el('div', { style: { position: 'relative', height: '220px', width: '100%' } });
  const cvs = el('canvas', { id });
  cvsWrap.append(cvs);

  // Defer Chart.js construction until the canvas is in the DOM. 50ms
  // matches the indicator charts' pattern; long enough for layout to
  // settle, short enough that the UI doesn't feel laggy.
  setTimeout(() => {
    if (typeof Chart === 'undefined') return;
    const cvsEl = document.getElementById(id);
    if (!cvsEl) return;
    if (_chartInstances[id]) { _chartInstances[id].destroy(); delete _chartInstances[id]; }
    const isDark = state.theme === 'dark';
    _chartInstances[id] = new Chart(cvsEl.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: sorted.map(s => s.label),
        datasets: [{
          data: sorted.map(s => s.value),
          backgroundColor: sorted.map((s, i) => colorFor(s.label, i)),
          borderWidth: 1,
          borderColor: isDark ? '#323230' : '#fff',
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '58%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#323230', bodyFont: { size: 11 }, padding: 8, cornerRadius: 6,
            callbacks: {
              // For non-additive metrics (like ACV averages) the percent
              // share is misleading, so hidePercent suppresses it. For
              // additive metrics we use the SLICE SUM as the denominator
              // so percentages add up to 100 regardless of overrideTotal.
              label: (ctx) => hidePercent
                ? ctx.label + ': ' + formatter(ctx.parsed)
                : ctx.label + ': ' + formatter(ctx.parsed) +
                    ' (' + ((ctx.parsed / Math.max(sliceSum, 1)) * 100).toFixed(1) + '%)',
            },
          },
        },
        // Slice click → drill down. The cursor flips to pointer on hover
        // when the chart is clickable so the affordance is discoverable.
        onClick: onSliceClick ? (evt, elements) => {
          if (!elements.length) return;
          const slice = sorted[elements[0].index];
          if (slice) onSliceClick(slice.label, slice.value);
        } : undefined,
        onHover: onSliceClick ? (e, elements) => {
          if (e?.native?.target) e.native.target.style.cursor = elements.length ? 'pointer' : 'default';
        } : undefined,
      },
    });
  }, 50);

  const topSlices  = sorted.slice(0, top);
  const otherCount = Math.max(0, sorted.length - top);
  const otherTotal = sorted.slice(top).reduce((s, x) => s + x.value, 0);

  // Uniform cards (per Isaac): fixed height, one-line title + subline,
  // fixed donut, legend capped at `top` rows + Other, footer slot always
  // reserved — so every chart on the Overview lines up edge to edge.
  return el('div', { class: 'card p-4 flex flex-col gap-3', style: { height: officeLabel ? '556px' : '540px' } },
    el('div', { class: 'shrink-0' },
      officeLabel && el('div', {
        class: 'text-[9px] uppercase tracking-widest font-bold mb-1 truncate',
        style: { color: 'var(--accent)' },
      }, officeLabel),
      el('div', { class: 'flex items-center justify-between gap-2' },
        el('div', { class: 'text-sm font-bold truncate', title }, title),
        headerRight || null),
      el('div', { class: 'text-[10px] text-muted- mt-0.5 truncate', title: subline || '' }, subline || '\u00a0'),
    ),
    sorted.length === 0
      ? el('div', { class: 'p-8 text-center text-xs text-muted- flex-1 flex items-center justify-center' }, 'No data')
      : el('div', { class: 'flex flex-col gap-3 flex-1', style: { minHeight: '0' } },
          cvsWrap,
          el('div', { class: 'flex items-baseline justify-between gap-2 pt-1 border-t', style: { borderColor: 'var(--border)' } },
            el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold pt-2', style: { color: 'var(--text-subtle)' } }, totalLabel || 'Total'),
            el('div', { class: 'text-lg font-bold tabular-nums pt-2' }, formatter(overall)),
          ),
          // Scrolls when the rows don't fit (per Isaac, Sep 29) — was clipped.
          el('div', { class: 'flex flex-col gap-1.5 text-xs flex-1 rpt-legend-scroll', style: { minHeight: '0', overflowY: 'auto', overflowX: 'hidden', paddingRight: '4px' } },
            ...topSlices.map((s, i) => {
              // Legend rows mirror the donut wedges: clicking either opens the
              // same drill table. Rows are the bigger, easier-to-hit target —
              // especially for tiny wedges (e.g. a 1-mo agreement slice).
              const clickable = !!onSliceClick;
              const rowEl = el('div', {
                class: 'flex items-center gap-2 rounded px-1 -mx-1 py-0.5' + (clickable ? ' cursor-pointer transition' : ''),
                title: clickable ? 'Click to see the ' + formatter(s.value) + ' under "' + s.label + '"' : undefined,
                onclick: clickable ? () => onSliceClick(s.label, s.value) : undefined,
                onmouseenter: clickable ? (e) => { e.currentTarget.style.background = 'var(--bg-subtle)'; } : undefined,
                onmouseleave: clickable ? (e) => { e.currentTarget.style.background = 'transparent'; } : undefined,
              },
                el('div', { style: { width: '8px', height: '8px', borderRadius: '0', background: colorFor(s.label, i), flexShrink: '0' } }),
                el('div', { class: 'flex-1 truncate', style: { color: 'var(--text)' } }, s.label),
                // % share of the whole (per Isaac, Sep 23) — skipped where slices aren't parts of a total (hidePercent).
                (!hidePercent && sliceSum > 0) ? el('div', { class: 'tabular-nums text-[10px] w-10 text-right', style: { color: 'var(--text-subtle)' } }, (s.value / sliceSum * 100).toFixed(1) + '%') : null,
                el('div', { class: 'tabular-nums', style: { color: 'var(--text-muted)' } }, formatter(s.value)),
              );
              return rowEl;
            }),
            otherCount > 0 && (() => {
              const otherSlices = sorted.slice(top);   // [{label, value}] — the breakdown modal needs the values
              const otherLabels = otherSlices.map(s => s.label);
              const clickable = !!onOtherClick;
              return el('div', {
                class: 'flex items-center gap-2 rounded px-1 -mx-1 py-0.5' + (clickable ? ' cursor-pointer transition' : ''),
                title: clickable ? 'Click to see the ' + otherCount + ' smaller categories combined' : undefined,
                onclick: clickable ? () => onOtherClick(otherLabels, otherTotal, otherSlices, overall) : undefined,
                onmouseenter: clickable ? (e) => { e.currentTarget.style.background = 'var(--bg-subtle)'; } : undefined,
                onmouseleave: clickable ? (e) => { e.currentTarget.style.background = 'transparent'; } : undefined,
              },
                el('div', { style: { width: '8px', height: '8px', borderRadius: '0', background: 'var(--text-subtle)', flexShrink: '0' } }),
                el('div', { class: 'flex-1', style: { color: 'var(--text-muted)' } }, 'Other (' + otherCount + ')'),
                (!hidePercent && sliceSum > 0) ? el('div', { class: 'tabular-nums text-[10px] w-10 text-right', style: { color: 'var(--text-subtle)' } }, (otherTotal / sliceSum * 100).toFixed(1) + '%') : null,
                el('div', { class: 'tabular-nums', style: { color: 'var(--text-muted)' } }, formatter(otherTotal)),
              );
            })(),
          ),
          footerAction ? el('div', {
            class: 'text-[11px] font-semibold cursor-pointer pt-1 mt-auto border-t hover:brightness-110 transition truncate shrink-0',
            style: { color: 'var(--accent)', borderColor: 'var(--border)', minHeight: '24px' },
            title: footerAction.label,
            onclick: footerAction.onClick,
          }, footerAction.label) : el('div', { class: 'mt-auto shrink-0', style: { minHeight: '24px' } }),
        ),
  );
}

// Drill-down modal — opens when a chart slice is clicked. Shows every
// row that contributed to that slice, sorted by contract value desc by
// default. Columns are chosen to be useful across every chart type
// (customer + office for identity, ARV + contract $ for revenue, past
// due + cancel info for risk). The modal closes on background click,
// the × button, or Escape.
// ── ARR COMBINER (per Isaac) — the "Recurring Annual Value by Service"
// card's drill. Not a customer table: a picker where you check off service
// types (search "sentricon", Select shown) and read their COMBINED active
// ARR, sub count, and share of the book, live.
function openReportingArrCombineModal(data, chartTitle) {
  const slices = (data.slices && data.slices.rarr ? data.slices.rarr : []).filter(s => s.value > 0)
    .slice().sort((a, b) => b.value - a.value);
  const drill = data.drill && data.drill.rarr;
  const subCount = new Map();
  if (drill) drill.source.forEach(r => { const k = drill.key(r); subCount.set(k, (subCount.get(k) || 0) + 1); });
  const totalArr = slices.reduce((a, s) => a + s.value, 0);
  const sel = new Set();
  let q = '';
  let sortKey = 'arr';   // 'arr' (default, biggest first) or 'name' (A→Z)
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const summaryEl = el('div', {});
  const listEl = el('div', { class: 'px-4 pb-2 overflow-y-auto flex-1' });
  const visible = () => {
    const vis = slices.filter(s => !q || s.label.toLowerCase().includes(q));
    return sortKey === 'name'
      ? vis.sort((a, b) => a.label.localeCompare(b.label))
      : vis.sort((a, b) => b.value - a.value);
  };
  // Sortable header row — click Service for A→Z, ARR for biggest-first.
  const headerEl = el('div', {});
  const renderHeader = () => {
    headerEl.innerHTML = '';
    const th = (key, txt, cls) => el('button', {
      class: 'text-[9px] uppercase tracking-widest font-bold cursor-pointer select-none transition hover:brightness-75 ' + (cls || ''),
      style: { color: sortKey === key ? 'var(--accent)' : 'var(--text-subtle)', background: 'none', border: 'none', padding: '0' },
      title: key === 'name' ? 'Sort alphabetically' : 'Sort by ARR (biggest first)',
      onclick: () => { sortKey = key; renderHeader(); renderList(); },
    }, txt + (sortKey === key ? (key === 'name' ? ' ▲' : ' ▼') : ''));
    headerEl.append(el('div', { class: 'px-4 pb-1.5 flex items-center justify-between gap-3' },
      el('div', { class: 'pl-6' }, th('name', 'Service')),
      th('arr', 'Subs · ARR · Share', 'text-right')));
  };
  const renderSummary = () => {
    summaryEl.innerHTML = '';
    const picked = slices.filter(s => sel.has(s.label));
    const arr = picked.reduce((a, s) => a + s.value, 0);
    const subs = picked.reduce((a, s) => a + (subCount.get(s.label) || 0), 0);
    summaryEl.append(el('div', { class: 'mx-4 mb-2 rounded-xl p-3', style: { background: 'var(--card-2)' } },
      el('div', { class: 'flex items-baseline justify-between gap-3 flex-wrap' },
        el('div', {},
          el('div', { class: 'text-[9px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, 'Combined ARR — ' + picked.length + ' service type' + (picked.length === 1 ? '' : 's')),
          el('div', { class: 'text-xl font-bold tabular-nums' }, picked.length ? fmt.usd0(arr) : '—')),
        picked.length > 0 && el('div', { class: 'text-right text-[11px] tabular-nums', style: { color: 'var(--text-muted)' } },
          el('div', {}, fmt.int(subs) + ' active subs'),
          el('div', {}, totalArr > 0 ? (arr / totalArr * 100).toFixed(1) + '% of active ARR' : '')))));
  };
  const renderList = () => {
    listEl.innerHTML = '';
    const vis = visible();
    if (!vis.length) { listEl.append(el('div', { class: 'p-6 text-center text-sm', style: { color: 'var(--text-muted)' } }, 'No service types match.')); return; }
    const maxV = vis.reduce((a, s) => Math.max(a, s.value), 1);
    vis.forEach(s => {
      const on = sel.has(s.label);
      listEl.append(el('div', {
        class: 'py-2 px-2 -mx-2 rounded-lg cursor-pointer transition hover:brightness-95 border-t border-',
        onclick: () => { on ? sel.delete(s.label) : sel.add(s.label); renderSummary(); renderList(); },
      },
        el('div', { class: 'flex items-center gap-2.5 text-xs' },
          el('span', { style: { fontSize: '14px', color: on ? 'var(--accent)' : 'var(--text-subtle)' } }, on ? '☑' : '☐'),
          el('span', { class: 'font-semibold truncate flex-1' }, s.label),
          el('span', { class: 'tabular-nums whitespace-nowrap', style: { color: 'var(--text-muted)' } },
            fmt.int(subCount.get(s.label) || 0) + ' subs · ' + fmt.usd0(s.value)
            + (totalArr > 0 ? ' · ' + (s.value / totalArr * 100).toFixed(1) + '%' : ''))),
        el('div', { class: 'mt-1 ml-6 rounded-full overflow-hidden', style: { height: '3px', background: 'var(--card-2)' } },
          el('div', { style: { width: Math.max(1.5, s.value / Math.max(1, maxV) * 100) + '%', height: '100%', background: on ? 'var(--accent)' : 'var(--text-subtle)', opacity: on ? '.9' : '.35' } }))));
    });
  };
  const searchBox = el('input', {
    class: 'w-full rounded-lg border px-2.5 py-1 text-[11px]',
    style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
    placeholder: 'Search service types — e.g. "sentricon"…',
    oninput: (e) => { q = String(e.target.value || '').toLowerCase().trim(); renderList(); },
  });
  const quickBtn = (labelTxt, fn) => el('button', {
    class: 'rounded-lg border px-2.5 py-1.5 text-[10px] font-bold cursor-pointer transition hover:brightness-95 whitespace-nowrap',
    style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
    onclick: fn,
  }, labelTxt);
  const card = el('div', { class: 'card w-full max-w-lg my-8 overflow-hidden flex flex-col', style: { maxHeight: 'calc(100vh - 64px)' } },
    el('div', { class: 'flex items-start justify-between gap-3 p-4 pb-2' },
      el('div', {},
        el('h2', { class: 'card-h' }, (chartTitle || 'Recurring Annual Value') + ' — combine services'),
        el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } },
          'Check off service types to see their combined active ARR. Search, then "Select shown" to grab a whole family at once.')),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' }, onclick: () => overlay.remove() }, '×')),
    summaryEl,
    el('div', { class: 'px-4 pb-2 flex items-center gap-2' },
      searchBox,
      quickBtn('Select shown', () => { visible().forEach(s => sel.add(s.label)); renderSummary(); renderList(); }),
      quickBtn('Clear', () => { sel.clear(); renderSummary(); renderList(); })),
    headerEl,
    listEl);
  renderSummary();
  renderHeader();
  renderList();
  overlay.append(card);
  document.body.append(overlay);
}

// ── AREA REPORT CARD (per Isaac) — clicking a ZIP/county leads with "how
// does this area COMPARE": each metric's value, rank among peers, and a
// percentile bar, plus a best/worst read at a glance. The raw customer
// table is behind the button at the bottom.
function openReportingAreaStatsModal({ area, peers, kind }) {
  const label = kind === 'County' ? ((area.county || 'Unknown') + ' County') : ('ZIP ' + area.zip);
  const title = label + (area.state ? ' · ' + area.state : '');
  const peerNoun = kind === 'County' ? 'counties' : 'ZIPs';
  const all = (peers && peers.length ? peers : [area]);
  const METRICS = [
    { label: 'Customers',        val: (a) => a.customers,   fmt: (v) => fmt.int(v),   better: 'high' },
    { label: 'Subscriptions',    val: (a) => a.subs,        fmt: (v) => fmt.int(v),   better: 'high' },
    { label: 'Total ARV',        val: (a) => a.arv,         fmt: (v) => fmt.usd0(v),  better: 'high' },
    { label: 'Contract revenue', val: (a) => a.contract,    fmt: (v) => fmt.usd0(v),  better: 'high' },
    { label: 'Weighted ACV',     val: (a) => a.avgContract, fmt: (v) => fmt.usd0(v),  better: 'high' },
    { label: 'Lifetime retention', val: (a) => a.attritionEligible ? (1 - a.cancelRate) : null, fmt: (v) => (v * 100).toFixed(1) + '%', better: 'high' },
    { label: 'Lifetime attrition', val: (a) => a.attritionEligible ? a.cancelRate : null,       fmt: (v) => (v * 100).toFixed(1) + '%', better: 'low' },
  ];
  const rowsEls = [];
  const pcts = [];
  METRICS.forEach(m => {
    const mine = m.val(area);
    const eligible = all.filter(a => m.val(a) != null);
    if (mine == null || eligible.length < 2) {
      rowsEls.push(el('div', { class: 'py-2 border-t border- flex items-center justify-between gap-3 text-xs' },
        el('span', { class: 'font-semibold' }, m.label),
        el('span', { style: { color: 'var(--text-subtle)' } }, mine == null ? '< 10 subs — not rated' : m.fmt(mine))));
      return;
    }
    const sorted = eligible.map(a => m.val(a)).sort((a, b) => m.better === 'low' ? a - b : b - a);
    const rank = sorted.findIndex(v => v === mine) + 1;
    const pct = eligible.length > 1 ? (eligible.length - rank) / (eligible.length - 1) : 1;
    pcts.push(pct);
    const median = sorted[Math.floor(sorted.length / 2)];
    const tone = pct >= 0.67 ? '#DF643A' : pct <= 0.33 ? '#DC2626' : '#A9441F';
    rowsEls.push(el('div', { class: 'py-2 border-t border-' },
      el('div', { class: 'flex items-center justify-between gap-3 text-xs' },
        el('span', { class: 'font-semibold' }, m.label),
        el('span', { class: 'tabular-nums' },
          el('b', {}, m.fmt(mine)),
          el('span', { style: { color: 'var(--text-muted)' } }, '  ·  median ' + m.fmt(median)))),
      el('div', { class: 'flex items-center gap-2 mt-1' },
        el('div', { class: 'flex-1 rounded-full overflow-hidden', style: { height: '4px', background: 'var(--card-2)' } },
          el('div', { style: { width: Math.max(2, pct * 100) + '%', height: '100%', background: tone } })),
        el('span', { class: 'text-[10px] font-bold tabular-nums whitespace-nowrap', style: { color: tone } },
          '#' + rank + ' of ' + eligible.length))));
  });
  const avgPct = pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null;
  const standing = avgPct == null ? null
    : avgPct >= 0.8 ? ['One of your best ' + peerNoun, '#DF643A']
    : avgPct >= 0.55 ? ['Above the pack', '#DF643A']
    : avgPct >= 0.45 ? ['Middle of the pack', '#A9441F']
    : avgPct >= 0.2 ? ['Below the pack', '#A9441F']
    : ['One of your weakest ' + peerNoun, '#DC2626'];
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const card = el('div', { class: 'card w-full max-w-md my-8 overflow-hidden flex flex-col', style: { maxHeight: 'calc(100vh - 64px)' } },
    el('div', { class: 'flex items-start justify-between gap-3 p-4 pb-2' },
      el('div', {},
        el('h2', { class: 'card-h' }, title),
        el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } },
          'vs ' + all.length.toLocaleString() + ' ' + peerNoun + ' in this view · bars = percentile (right = best)'),
        standing && el('div', { class: 'text-[11px] font-bold mt-1', style: { color: standing[1] } },
          (avgPct >= 0.5 ? '▲ ' : '▼ ') + standing[0] + ' — better than ' + Math.round(avgPct * 100) + '% overall')),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' }, onclick: () => overlay.remove() }, '×')),
    el('div', { class: 'px-4 pb-2 overflow-y-auto' }, ...rowsEls),
    el('div', { class: 'p-4 pt-2' },
      el('button', {
        class: 'w-full rounded-xl px-2.5 py-1 text-[11px] font-bold border transition hover:brightness-95',
        style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
        onclick: () => {
          overlay.remove();
          openReportingDrillModal({ chartTitle: title, sliceLabel: label, rows: area.rows || [], formatValue: fmt.usd0 });
        },
      }, 'View all ' + (area.rows || []).length.toLocaleString() + ' customers →')));
  overlay.append(card);
  document.body.append(overlay);
}

function openReportingSliceStatsModal({ chartTitle, sliceLabel, rows, siblings, formatValue }) {
  const fmtV = formatValue || ((v) => fmt.int(v));
  const n = rows.length;
  const excludedReasons = reportingExcludedCancelReasons();
  const isCxl = (r) => !!r.subscription_date_canceled;
  const countedCxl = rows.filter(r => isCxl(r) && reportingCancelCountsByReason(r));
  const activeRows = rows.filter(r => (r.subscription_status || '').toLowerCase() === 'active' && !r.subscription_date_canceled);
  const customers = new Set(rows.map(r => r.customer_id).filter(Boolean)).size;
  const arrActive = activeRows.reduce((a, r) => a + (Number(r.annual_recurring_value) || 0), 0);
  const contract = rows.reduce((a, r) => a + (Number(r.subscription_contract_value) || 0), 0);
  const lifeMo = (r) => {
    const a = new Date(String(r.initial_service) + 'T00:00');
    const b = r.subscription_date_canceled ? new Date(String(r.subscription_date_canceled) + 'T00:00') : new Date();
    return (isNaN(a) || isNaN(b)) ? null : Math.max(0, (b - a) / 2629800000);
  };
  const lives = rows.map(lifeMo).filter(v => v != null).sort((a, b) => a - b);
  const medianLife = lives.length ? lives[Math.floor(lives.length / 2)] : null;
  // Mostly-cancelled slice (e.g. a Cancellation Reasons wedge) → loss framing.
  const cxlSlice = n > 0 && rows.filter(isCxl).length / n > 0.95;
  // Rank among the chart's own slices, on the chart's own metric.
  const sibs = (siblings || []).filter(s => s.value > 0).slice().sort((a, b) => b.value - a.value);
  const myIdx = sibs.findIndex(s => s.label === sliceLabel);
  const sibTotal = sibs.reduce((a, s) => a + s.value, 0);
  const myVal = myIdx >= 0 ? sibs[myIdx].value : null;
  const groupTop = (keyFn) => {
    const m = new Map();
    rows.forEach(r => { const k = keyFn(r) || '—'; m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].map(([k, c]) => ({ k, c })).sort((a, b) => b.c - a.c);
  };
  const byOffice = groupTop(r => _titleCaseWords(r.office_name || '—'));
  const bySvc = groupTop(r => r.subscription);
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const stat = (label, val, sub) => el('div', { class: 'flex-1 px-3 py-2 rounded-xl', style: { background: 'var(--card-2)', minWidth: '105px' } },
    el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, label),
    el('div', { class: 'text-base font-black tabular-nums' }, val),
    sub && el('div', { class: 'text-[10px] tabular-nums', style: { color: 'var(--text-muted)' } }, sub));
  const miniBars = (title, groups) => {
    if (groups.length < 2) return null;
    const top = groups.slice(0, 5);
    const maxC = top[0].c;
    return el('div', { class: 'flex-1', style: { minWidth: '210px' } },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-bold mb-1', style: { color: 'var(--text-subtle)' } }, title),
      ...top.map(g => el('div', { class: 'py-1 border-t border-' },
        el('div', { class: 'flex items-center justify-between text-[11px]' },
          el('span', { class: 'truncate' }, g.k),
          el('span', { class: 'tabular-nums whitespace-nowrap', style: { color: 'var(--text-muted)' } }, fmt.int(g.c) + ' · ' + Math.round(g.c / n * 100) + '%')),
        el('div', { class: 'mt-0.5 rounded-full overflow-hidden', style: { height: '3px', background: 'var(--card-2)' } },
          el('div', { style: { width: Math.max(2, g.c / maxC * 100) + '%', height: '100%', background: 'var(--accent)', opacity: '.7' } })))),
      groups.length > 5 && el('div', { class: 'text-[10px] mt-1', style: { color: 'var(--text-subtle)' } }, '+ ' + (groups.length - 5) + ' more'));
  };
  const card = el('div', { class: 'card w-full max-w-lg my-8 overflow-hidden flex flex-col', style: { maxHeight: 'calc(100vh - 64px)' } },
    el('div', { class: 'flex items-start justify-between gap-3 p-4 pb-2' },
      el('div', {},
        el('h2', { class: 'card-h' }, sliceLabel),
        el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } },
          chartTitle + (myIdx >= 0 ? ' · #' + (myIdx + 1) + ' of ' + sibs.length : '')
          + (myVal != null && sibTotal > 0 ? ' · ' + (myVal / sibTotal * 100).toFixed(1) + '% of the chart (' + fmtV(myVal) + ')' : ''))),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' }, onclick: () => overlay.remove() }, '×')),
    el('div', { class: 'px-4 pb-2 overflow-y-auto' },
      el('div', { class: 'flex gap-2 flex-wrap mb-3' },
        stat('Subs', fmt.int(n), fmt.int(customers) + ' customers'),
        cxlSlice
          ? stat('ARR lost', fmt.usd0(rows.reduce((a, r) => a + (Number(r.annual_recurring_value) || 0), 0)))
          : stat('Active ARR', fmt.usd0(arrActive), fmt.int(activeRows.length) + ' active subs'),
        stat('Weighted ACV', n ? fmt.usd0(contract / n) : '—', fmt.usd0(contract) + ' total contract'),
        cxlSlice
          ? stat('Median lifetime', medianLife != null ? medianLife.toFixed(1) + ' mo' : '—', lives.length ? Math.round(lives.filter(v => v < 12).length / lives.length * 100) + '% left within 12 mo' : '')
          : stat('Attrition', n ? (countedCxl.length / n * 100).toFixed(1) + '%' : '—', fmt.int(countedCxl.length) + ' counted cancels · lifetime' + (medianLife != null ? ' · median ' + medianLife.toFixed(1) + ' mo' : ''))),
      el('div', { class: 'flex gap-5 flex-wrap' },
        miniBars('By office', byOffice),
        miniBars('By service', bySvc))),
    el('div', { class: 'p-4 pt-2' },
      el('button', {
        class: 'w-full rounded-xl px-2.5 py-1 text-[11px] font-bold border transition hover:brightness-95',
        style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
        onclick: () => {
          overlay.remove();
          openReportingDrillModal({ chartTitle, sliceLabel, rows, formatValue });
        },
      }, 'View all ' + fmt.int(n) + ' customers →')));
  overlay.append(card);
  document.body.append(overlay);
}

// Recurring $ per service for a drill row: the CRM's recurring charge when
// the snapshot carries it, else ARR spread over the services a year implied
// by the frequency (days between services). -1 / 0 frequency = billed per
// service with no fixed cadence → no estimate.
function _drillRecurring(r) {
  const rc = Number(r.recurring_charge);
  if (r.recurring_charge != null && r.recurring_charge !== '' && !isNaN(rc) && rc > 0) return rc;
  const arr = Number(r.annual_recurring_value) || 0, f = Number(r.recurring_frequency) || 0;
  if (arr > 0 && f > 0) return arr / (365 / f);
  return null;
}
function _drillAutopay(r) { const a = String(r.customer_auto_pay || '').trim().toLowerCase(); return !!a && !['no', '0', 'false', 'none', 'null'].includes(a); }
// ── Pinned toolbar (per Isaac, Sep 2026): the filter bar every table below
// depends on freezes under the page header once you scroll past it — same
// pattern as Retention / P&L (main is overflow-x:hidden, so position:sticky
// can't work; we flip to position:fixed and leave a spacer in the flow).
// Phones never pin (the bar is a third of the screen there).
// Where a pinned Reporting bar sits: under the page header, and under the
// frozen sub-tab row once that has pinned (per Isaac, Oct 14 — the tab row
// with its filters stays at the top on every Reporting tab).
function reportingPinTop(skipTabs) {
  const hdr = document.querySelector('header.page-header');
  const top = hdr ? Math.round(hdr.getBoundingClientRect().bottom) : 60;
  if (skipTabs) return top;
  const tb = document.getElementById('pinBar-rpttabs');
  return (tb && tb.isConnected && tb._pinned) ? Math.round(tb.getBoundingClientRect().bottom) : top;
}
function reportingPinBar(key, bar) {
  const spId = 'pinSp-' + key, barId = 'pinBar-' + key;
  bar.id = barId;
  const spacer = el('div', { id: spId }, bar);
  const sync = () => {
    const sp = document.getElementById(spId), b = document.getElementById(barId);
    if (!sp || !b || !b.isConnected) return;
    // Phones pin too (per Isaac, Sep 2026) — the Office / Time range bar
    // stays under the header while the Overview scrolls.
    const top = reportingPinTop(key === 'rpttabs');
    if (!sp.style.height) sp.style.height = b.offsetHeight + 'px';
    // Pin at the exact scroll point where the bar's content would reach its
    // pinned spot (header bottom + the 14px top padding). Pinning at the
    // header's bottom instead made the content jump 14px down the moment it
    // pinned, and flicker back and forth across that line while scrolling
    // (per Isaac, Sep 29).
    const PAD_TOP = key === 'rpttabs' ? 6 : 14;   // the tab row sits tight under the header (per Isaac, Oct 14)
    const PAD_BOT = key === 'rpttabs' ? 0 : 8;
    const pin = sp.getBoundingClientRect().top < top + PAD_TOP;
    if (pin && !b._pinned) {
      b._pinned = true;
      const r = sp.getBoundingClientRect();
      // Same spacing as the Retention Attrition Steps header (per Isaac, Sep 23): 14px under the header rule, 8px below, page background.
      Object.assign(b.style, { position: 'fixed', top: top + 'px', left: r.left + 'px', width: r.width + 'px', zIndex: '15', background: 'var(--bg)', boxShadow: '-48px 0 0 var(--bg), 48px 0 0 var(--bg)', paddingTop: PAD_TOP + 'px', paddingBottom: PAD_BOT + 'px' });   // the shadow carries the page colour into the side gutters so nothing shows beside the bar
    } else if (!pin && b._pinned) {
      b._pinned = false;
      Object.assign(b.style, { position: '', top: '', left: '', width: '', zIndex: '', background: '', boxShadow: '', paddingTop: '', paddingBottom: '' });
    } else if (pin) { const r = sp.getBoundingClientRect(); b.style.left = r.left + 'px'; b.style.width = r.width + 'px'; b.style.top = top + 'px'; }
  };
  window._rptPinSyncs = window._rptPinSyncs || {};
  window._rptPinSyncs[key] = sync;
  if (!window._rptPinBound) {
    window._rptPinBound = true;
    const all = () => { for (const f of Object.values(window._rptPinSyncs || {})) { try { f(); } catch (e) { /* torn down */ } } };
    window.addEventListener('scroll', all, { passive: true });
    window.addEventListener('resize', () => { for (const k of Object.keys(window._rptPinSyncs || {})) { const sp = document.getElementById('pinSp-' + k); if (sp) sp.style.height = ''; } all(); });
  }
  requestAnimationFrame(() => { sync(); setTimeout(sync, 200); });
  return spacer;
}

// review (optional, per Isaac, Nov 16): { key, idOf } — the Auditing task this list belongs to. Each row gets a
// "Fixed" box; ticking it checks that account off the task (shared with every admin, review-marks.js). The task's
// count on the Auditing tab is what's left unticked; the list re-renders when the modal closes.
// One plan, one row (per Isaac, Dec 7: "it really is just One plan under the renewal"). A renewal closes the old
// subscription and opens a new one, so a customer who renewed once read as two rows and their ARR counted twice in the
// table's totals. Where a table holds BOTH the renewal and the subscription it replaced (the loader's renewed_into
// link), the earlier row folds into the renewal's row: the renewal's own figures stand, completed services add up
// across the plan, and the first sale (date, source, rep) rides along for the cells to show. An earlier subscription
// whose renewal is NOT in the table stays as its own row, so nothing drops out of a list it was counted in.
function drillMergeRenewalRows(rows) {
  const list = rows || [], byId = new Map();
  for (const r of list) if (r && r.subscription_id != null) byId.set(String(r.subscription_id), r);
  const nextOf = (r) => { if (!r || !r.renewed_into || r.renewed_into === true) return null; const n = byId.get(String(r.renewed_into)); return n && n !== r ? n : null; };
  const finalOf = (r) => { let x = r, n, hops = 0; while ((n = nextOf(x)) && hops++ < 12) x = n; return x; };
  const groups = new Map();
  for (const r of list) { const f = finalOf(r); (groups.get(f) || groups.set(f, []).get(f)).push(r); }
  const out = []; let folded = 0;
  for (const r of list) {
    const g = groups.get(r); if (!g) continue;                 // an earlier plan: it shows on its renewal's row
    if (g.length < 2) { out.push(r); continue; }
    const olds = g.filter(x => x !== r).sort((a, b) => String(a.sold_date || '').localeCompare(String(b.sold_date || '')));
    const prior = olds.reduce((s, x) => s + (Number(x.subscription_completed_services) || 0), 0);
    folded += olds.length;
    out.push(Object.assign({}, r, { _plan_first: olds[0], _plan_rows: olds.length + 1, _plan_prior_services: prior, subscription_completed_services: (Number(r.subscription_completed_services) || 0) + prior }));
  }
  return { rows: out, folded };
}
function openReportingDrillModal({ chartTitle, sliceLabel, rows, formatValue, summary, review, mergeRenewals }) {
  let _planFolded = 0;
  if (mergeRenewals) { const mm = drillMergeRenewalRows(rows); rows = mm.rows; _planFolded = mm.folded; }
  if (typeof trackAction === 'function') trackAction('drill', String(chartTitle || '').split(' · ')[0].slice(0, 60), { rows: (rows || []).length });
  const overlay = el('div', { class: 'modal-overlay' });
  let closeMenu = null;   // set while a column filter menu is open
  const closeKey = (e) => { if (e.key === 'Escape') { if (closeMenu) { closeMenu(); return; } overlay.remove(); document.removeEventListener('keydown', closeKey); } };
  document.addEventListener('keydown', closeKey);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) { overlay.remove(); document.removeEventListener('keydown', closeKey); }
  });
  const rv = review && review.key && typeof rvHasId === 'function' ? review : null;
  if (rv) { let _touched = false; rv._touch = () => { _touched = true; }; const _obs = new MutationObserver(() => { if (!overlay.isConnected) { _obs.disconnect(); if (_touched && typeof mountApp === 'function') mountApp(); } }); _obs.observe(document.body, { childList: true }); }
  // Reviewed by, row by row (per Isaac, Dec 1 — "we just need it inside of the tables"): the tick box became a pick of
  // the admin or auditor who reviewed the account. Picking a name checks the row off exactly as the box did (it greys,
  // and the task drops it from its count); "Clear" brings it back. Only admins and auditors can pick; others read it.
  const _rvMe = String((state.profile && state.profile.id) || '');   // the signed-in reviewer leads the list, so their own pick is one click down
  const _rvPeople = (typeof asReviewers === 'function' ? asReviewers() : []).slice().sort((x, y) => (String(y.id) === _rvMe) - (String(x.id) === _rvMe)), _rvCan = typeof asCanSign === 'function' ? asCanSign() : true;
  const rvCell = (r) => { if (!rv) return null; const id = String(rv.idOf(r)); const on = rvHasId(rv.key, id); const who = typeof rvWhoOf === 'function' ? rvWhoOf(rv.key, id) : null;
    const tip = on ? 'Reviewed' + (who ? ' by ' + who.n + ' on ' + fmt.dateShort(String(who.at).slice(0, 10)) + (who.setBy ? ' (entered by ' + who.setBy + ')' : '') : '') : 'Not reviewed yet';
    if (!_rvCan) return el('td', { class: 'px-2 py-2 text-[11px] whitespace-nowrap', title: tip, style: { color: on ? 'var(--text)' : 'var(--text-subtle)' } }, on ? '\u2713 ' + (who ? who.n : 'Reviewed') : '\u2014');
    const known = who && _rvPeople.some(p => String(p.id) === String(who.id));
    return el('td', { class: 'px-2 py-2' }, el('select', { class: 'rounded-md border px-1 py-0.5 text-[11px] cursor-pointer', title: tip, style: { borderColor: on ? 'var(--ok)' : 'var(--border-2)', background: 'var(--card)', color: on ? 'var(--text)' : 'var(--text-muted)', maxWidth: '128px' },
      onchange: (e) => { const v = e.target.value, p = _rvPeople.find(x => String(x.id) === String(v));
        if (v === '__keep') return;
        rvSetId(rv.key, id, !!v, p ? { id: p.id, n: p.full_name } : null); rv._touch();
        const tr = e.target.closest('tr'); if (tr) { tr.style.opacity = v ? '.45' : '1'; const nx = tr.nextElementSibling; if (nx && !nx.classList.contains('border-t')) nx.style.opacity = v ? '.45' : '1'; }
        e.target.style.borderColor = v ? 'var(--ok)' : 'var(--border-2)'; e.target.options[0].textContent = v ? 'Clear' : 'Reviewed by\u2026'; } },
      el('option', { value: '', selected: !on }, on ? 'Clear' : 'Reviewed by\u2026'),
      on && !known ? el('option', { value: '__keep', selected: true }, '\u2713 ' + (who ? who.n : 'Reviewed')) : null,
      ..._rvPeople.map(p => el('option', { value: p.id, selected: !!known && String(who.id) === String(p.id) }, p.full_name)))); };

  const hasFlags = rows.some(r => r._flagReason);
  // Fit the pop-up without a sideways slider (per Isaac, Dec 1): columns that are empty for every row are left out
  // (cancel date + reason when nothing is cancelled, past due + balance when nobody owes), cells sit closer together,
  // and the flag is one red line under its row instead of a narrow column that wrapped to six lines.
  const hasCancel = rows.some(r => r.subscription_date_canceled || String(r.subscription_cancellation_reason || '').trim());
  const hasDue = rows.some(r => (Number(r.days_past_due) || 0) > 0 || (Number(r.responsible_balance) || 0) > 0);
  const hasLoc = rows.some(r => r.state || r.zip_code);   // location columns (fixing CRM addresses)
  const totalContract = rows.reduce((s, r) => s + (Number(r.subscription_contract_value) || 0), 0);
  const totalArv      = rows.reduce((s, r) => s + (Number(r.annual_recurring_value) || 0), 0);
  const formatter = formatValue || fmt.usd0;

  // Customer "Last, First" with a graceful fall-back to ID if names are missing.
  const customerName = (r) => {
    const last = (r.last_name || '').trim();
    const first = (r.first_name || '').trim();
    if (last && first) return last + ', ' + first;
    return last || first || r.customer_id || '—';
  };
  const fmtDate = (d) => d ? new Date(d + 'T00:00').toLocaleDateString() : '—';

  // Column model — drives both the (sortable) header and the body cells, so
  // they can never drift out of order. `get` returns a comparable value used
  // for sorting; `type` decides the default sort direction on first click.
  const cols = [
    ...(rv ? [{ key: 'rv', label: 'Reviewed by', align: 'left', type: 'num', get: r => rvHasId(rv.key, String(rv.idOf(r))) ? 1 : 0 }] : []),
    { key: 'num',          label: '#',               align: 'right', type: 'num', get: () => 0, noSort: true },   // row number (per Isaac) — follows the current sort
    { key: 'customer',     label: 'Customer',        align: 'left',  type: 'str', get: r => customerName(r).toLowerCase() },
    { key: 'office',       label: 'Office',          align: 'left',  type: 'str', get: r => (r.office_name || '').toLowerCase() },
    { key: 'rep',          label: 'Sold by',         align: 'left',  type: 'str', get: r => String(r.sold_by || '').toLowerCase() },
    // (State and County dropped per Isaac, Oct 14 — ZIP stays; both are still in the CSV.)
    ...(hasLoc ? [
      { key: 'zip',        label: 'ZIP',             align: 'left',  type: 'str', get: r => String(r.zip_code || '') },
    ] : []),
    { key: 'subscription', label: 'Subscription',    align: 'left',  type: 'str', get: r => (r.subscription || '').toLowerCase() },
    { key: 'source',       label: 'Source',          align: 'left',  type: 'str', get: r => (r.subscription_source || '').toLowerCase() },
    { key: 'status',       label: 'Status',          align: 'left',  type: 'str', get: r => (r.subscription_status || '').toLowerCase() },
    // Cancel date + reason sit right after Status (per Isaac, Oct 14) so they
    // show without scrolling. (Svcs dropped — the same number as Appts.)
    ...(hasCancel ? [
    { key: 'canceled',     label: 'Canceled',        align: 'left',  type: 'str', get: r => r.subscription_date_canceled || '' },
    { key: 'reason',       label: 'Cancel Reason',   align: 'left',  type: 'str', get: r => String(r.subscription_cancellation_reason || '').toLowerCase() },
    ] : []),
    // Money + tenure block (per Isaac, Sep 2026): ARR (FieldRoutes' annual
    // recurring value), contract, initial $, recurring $ per service (from
    // the CRM once synced, else ARR ÷ services-per-year from the frequency),
    // term, completed appointments, autopay, sold and initial dates.
    { key: 'arv',          label: 'ARR',             align: 'right', type: 'num', get: r => Number(r.annual_recurring_value) || 0 },
    { key: 'initialPrice', label: 'Initial $',       align: 'right', type: 'num', get: r => Number(r.initial_price) || 0 },
    { key: 'recurring',    label: 'Recurring $',     align: 'right', type: 'num', get: r => _drillRecurring(r) || 0 },
    { key: 'term',         label: 'Term',            align: 'right', type: 'num', get: r => Number(r.agreement_length) || 0 },
    { key: 'appts',        label: 'Appts',           align: 'right', type: 'num', get: r => Number(r.subscription_completed_services) || 0 },
    { key: 'autopay',      label: 'Autopay',         align: 'left',  type: 'str', get: r => _drillAutopay(r) ? 'yes' : 'no' },
    { key: 'sold',         label: 'Sold',            align: 'left',  type: 'str', get: r => r.sold_date || '' },
    { key: 'initial',      label: 'Initial Service', align: 'left',  type: 'str', get: r => _drillInitial(r).iso },
    ...(hasDue ? [
    { key: 'pastdue',      label: 'Past Due',        align: 'right', type: 'num', get: r => Number(r.days_past_due) || 0 },
    { key: 'balance',      label: 'Balance',         align: 'right', type: 'num', get: r => Number(r.responsible_balance) || 0 },
    ] : []),
  ];

  let sortKey = 'arv';   // default: largest ARR first
  let sortDir = 'desc';
  // ── Excel-style column filters (per Isaac, Oct 14): click a header for
  // sort A→Z / Z→A plus a checklist of every value in the column — untick
  // values to hide them, (Select all) to bring them back. Values are matched
  // as SHOWN in the cell, so the list reads like the table. Several columns
  // can be filtered at once; the count line and Export CSV follow the filter.
  const money0 = (v) => '$' + Math.round(Number(v) || 0).toLocaleString();
  const DISP = {
    customer: r => customerName(r), office: r => r.office_name || '', rep: r => r.sold_by || '',
    state: r => (r.state || '').toUpperCase(), zip: r => String(r.zip_code || ''), county: r => r.county || '',
    subscription: r => r.subscription || '', source: r => r.subscription_source || '', status: r => r.subscription_status || '',
    svcs: r => String(Number(r.subscription_completed_services) || 0), flag: r => r._flagReason || '',
    arv: r => r.annual_recurring_value != null ? money0(r.annual_recurring_value) : '',
    initialPrice: r => r.initial_price != null && r.initial_price !== '' ? money0(r.initial_price) : '',
    recurring: r => { const v = _drillRecurring(r); return v ? money0(v) : ''; },
    term: r => Number(r.agreement_length) ? r.agreement_length + ' mo' : '',
    appts: r => String(Number(r.subscription_completed_services) || 0), autopay: r => _drillAutopay(r) ? 'Yes' : 'No',
    sold: r => r.sold_date ? fmtDate(r.sold_date) : '', initial: r => { const x = _drillInitial(r); return x.iso ? fmtDate(x.iso) + (x.scheduled ? ' (scheduled)' : '') : ''; },
    pastdue: r => r.days_past_due ? r.days_past_due + 'd' : '', balance: r => (Number(r.responsible_balance) || 0) > 0 ? money0(r.responsible_balance) : '',
    canceled: r => r.subscription_date_canceled ? fmtDate(r.subscription_date_canceled) : '', reason: r => r.subscription_cancellation_reason || '',
  };
  const BLANK = '(Blanks)';
  const colByKey = Object.fromEntries(cols.map(c => [c.key, c]));
  const dispOf = (c, r) => { const v = DISP[c.key] ? DISP[c.key](r) : String(c.get(r)); return v === '' || v == null ? BLANK : String(v); };
  const filters = new Map();   // column key → Set of HIDDEN display values
  const passesExcept = (r, skip) => { for (const [k, hid] of filters) { if (k === skip) continue; if (hid.has(dispOf(colByKey[k], r))) return false; } return true; };
  let filteredCache = null;
  const filteredRows = () => filteredCache || (filteredCache = filters.size ? rows.filter(r => passesExcept(r, null)) : rows);
  // Render is WINDOWED: a big slice (e.g. the whole snapshot behind the
  // Subscriptions card) is tens of thousands of rows × 11 cells — building
  // that many DOM nodes at once freezes then crashes the tab. We render a page
  // at a time and cache the sort so "Show more" doesn't re-sort every click.
  const RENDER_PAGE = 200;
  let renderLimit = RENDER_PAGE;
  let sortedCache = null;

  const computeSorted = () => {
    const col = cols.find(c => c.key === sortKey) || cols[0];
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filteredRows()].sort((a, b) => {
      const av = col.get(a), bv = col.get(b);
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  };

  const rowFor = (r, i) => [el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', opacity: rv && rvHasId(rv.key, String(rv.idOf(r))) ? '.45' : '1' } },
    rvCell(r),
    el('td', { class: 'px-3 py-2 text-right tabular-nums', style: { color: 'var(--text-subtle)' } }, String((i || 0) + 1)),
    el('td', { class: 'px-3 py-2' },
      el('div', { class: 'font-medium' }, customerName(r)),
      r.customer_id && el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, '#' + r.customer_id),
    ),
    el('td', { class: 'px-3 py-2' }, r.office_name || '—'),
    el('td', { class: 'px-3 py-2' }, r.sold_by ? el('div', {}, el('div', {}, r.sold_by), r.sold_by_type ? el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, r.sold_by_type) : null) : '—'),
    hasLoc && el('td', { class: 'px-3 py-2 tabular-nums' }, r.zip_code || '—'),
    el('td', { class: 'px-3 py-2' }, r.subscription || '—'),
    el('td', { class: 'px-3 py-2' }, r._plan_first && r._plan_first.subscription_source ? el('div', {}, el('div', {}, r.subscription_source || '—'), el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' }, title: 'The source on the plan this renewal replaced' + (r._plan_first.sold_by ? ' \u00b7 sold by ' + r._plan_first.sold_by : '') }, 'first sold: ' + r._plan_first.subscription_source)) : (r.subscription_source || '—')),
    el('td', { class: 'px-3 py-2' }, r.subscription_status || '—'),
    hasCancel && el('td', { class: 'px-3 py-2 whitespace-nowrap' }, r.subscription_date_canceled ? fmtDate(r.subscription_date_canceled) : '—'),
    hasCancel && el('td', { class: 'px-3 py-2', style: { minWidth: '120px', maxWidth: '220px', whiteSpace: 'normal', lineHeight: '1.3' } }, r.subscription_cancellation_reason || '—'),
    el('td', { class: 'px-3 py-2 text-right tabular-nums' },
      r.annual_recurring_value != null ? '$' + Math.round(r.annual_recurring_value).toLocaleString() : '—'),
    el('td', { class: 'px-3 py-2 text-right tabular-nums' }, r.initial_price != null && r.initial_price !== '' ? '$' + Math.round(Number(r.initial_price)).toLocaleString() : '—'),
    el('td', { class: 'px-3 py-2 text-right tabular-nums' }, (() => { const v = _drillRecurring(r); return v ? el('span', { title: r.recurring_charge != null ? 'Recurring charge in FieldRoutes' + (r.recurring_frequency ? ' · every ' + r.recurring_frequency + ' days' : '') : 'ARR ÷ services per year (frequency ' + (r.recurring_frequency || '?') + ' days)' }, '$' + Math.round(v).toLocaleString()) : '—'; })()),
    el('td', { class: 'px-3 py-2 text-right tabular-nums' }, Number(r.agreement_length) ? r.agreement_length + ' mo' : '—'),
    el('td', { class: 'px-3 py-2 text-right tabular-nums', title: r._plan_first ? fmt.int(r._plan_prior_services || 0) + ' before the renewal + ' + fmt.int((Number(r.subscription_completed_services) || 0) - (r._plan_prior_services || 0)) + ' since' : '' }, String(Number(r.subscription_completed_services) || 0)),
    el('td', { class: 'px-3 py-2' }, _drillAutopay(r) ? el('span', { style: { color: 'var(--ok)' } }, 'Yes') : el('span', { style: { color: 'var(--text-subtle)' } }, 'No')),
    el('td', { class: 'px-3 py-2' }, r._plan_first && r._plan_first.sold_date ? el('div', {}, el('div', {}, fmtDate(r.sold_date)), el('div', { class: 'text-[10px] whitespace-nowrap', style: { color: 'var(--text-subtle)' }, title: 'When the plan this renewal replaced was first sold' }, 'since ' + fmtDate(r._plan_first.sold_date))) : fmtDate(r.sold_date)),
    (() => { const x = _drillInitial(r); return el('td', { class: 'px-3 py-2 whitespace-nowrap', title: x.scheduled ? 'Initial booked for this date \u2014 not done yet' : '' }, x.iso ? (x.scheduled ? el('span', { style: { color: 'var(--accent)' } }, fmtDate(x.iso), el('span', { class: 'text-[10px] font-semibold ml-1', style: { color: 'var(--text-muted)' } }, 'scheduled')) : fmtDate(x.iso)) : '\u2014'); })(),
    hasDue && el('td', {
      class: 'px-3 py-2 text-right tabular-nums',
      style: { color: (Number(r.days_past_due) || 0) > 0 ? '#DC2626' : 'var(--text-muted)' },
    }, r.days_past_due ? r.days_past_due + 'd' : '—'),
    hasDue && el('td', { class: 'px-3 py-2 text-right tabular-nums', style: { color: (Number(r.responsible_balance) || 0) > 0 ? '#DC2626' : 'var(--text-muted)' } }, (Number(r.responsible_balance) || 0) > 0 ? '$' + Math.round(Number(r.responsible_balance)).toLocaleString() : '—'),
  ),
  // The flag, on its own line under the row it belongs to.
  hasFlags && r._flagReason ? el('tr', { style: { opacity: rv && rvHasId(rv.key, String(rv.idOf(r))) ? '.45' : '1' } },
    el('td', { colspan: cols.length, class: 'pb-2 text-[11px] font-semibold', style: { color: '#DC2626', paddingTop: '0', paddingLeft: rv ? '170px' : '44px', whiteSpace: 'normal', lineHeight: '1.3' } }, '\u2691 ' + r._flagReason)) : null,
  ].filter(Boolean);

  const tbody = el('tbody', {});
  const moreBar = el('div', { class: 'flex items-center justify-center gap-3 p-3 text-xs', style: { borderTop: '1px solid var(--border)', display: 'none' } });

  const renderRows = () => {
    if (!sortedCache) sortedCache = computeSorted();
    const shown = Math.min(renderLimit, sortedCache.length);
    tbody.replaceChildren(...sortedCache.slice(0, shown).flatMap((r, i) => rowFor(r, i)));
    moreBar.replaceChildren();
    moreBar.style.display = (sortedCache.length > RENDER_PAGE) ? 'flex' : 'none';
    if (sortedCache.length > shown) {
      const remaining = sortedCache.length - shown;
      moreBar.append(
        el('span', { style: { color: 'var(--text-muted)' } }, 'Showing ' + shown.toLocaleString() + ' of ' + sortedCache.length.toLocaleString() + ' rows'),
        el('button', {
          class: 'rounded-full px-2.5 py-1 font-semibold border cursor-pointer transition hover:brightness-110 text-[11px]',
          style: { background: 'var(--accent)', color: '#3A1D12', borderColor: 'var(--accent)' },
          onclick: () => { renderLimit += RENDER_PAGE * 2; renderRows(); },
        }, 'Show ' + Math.min(RENDER_PAGE * 2, remaining).toLocaleString() + ' more'),
        el('button', {
          class: 'rounded-full px-2.5 py-1 font-semibold border cursor-pointer transition hover:brightness-110 text-[11px]',
          style: { background: 'transparent', color: 'var(--text)', borderColor: 'var(--border-2)' },
          title: 'May be slow for very large lists',
          onclick: () => { renderLimit = sortedCache.length; renderRows(); },
        }, 'Show all ' + sortedCache.length.toLocaleString()),
      );
    } else if (sortedCache.length > RENDER_PAGE) {
      moreBar.append(el('span', { style: { color: 'var(--text-muted)' } }, 'Showing all ' + sortedCache.length.toLocaleString() + ' rows'));
    }
  };
  // A new sort invalidates the cache and snaps back to the first page so we
  // never sort-then-build the whole list in one frame.
  const resort = () => { sortedCache = null; renderLimit = RENDER_PAGE; renderRows(); };

  const headRow = el('tr', {});
  const countLine = el('div', { class: 'text-xs text-muted- mt-1' });
  const paintCount = () => {
    const f = filteredRows();
    const base = (f.length === rows.length ? rows.length.toLocaleString() + ' row' + (rows.length === 1 ? '' : 's') : f.length.toLocaleString() + ' of ' + rows.length.toLocaleString() + ' rows (filtered)');
    const tc = f.reduce((t, r) => t + (Number(r.subscription_contract_value) || 0), 0), ta = f.reduce((t, r) => t + (Number(r.annual_recurring_value) || 0), 0);
    countLine.replaceChildren(base + ' · ' + formatter(tc) + ' contract' + (ta > 0 ? ' · ' + formatter(ta) + ' ARV' : '') + ' · click a column to sort or filter',
      ...(filters.size ? [el('button', { class: 'ml-2 underline font-semibold', style: { color: 'var(--accent)', background: 'transparent', border: 'none', cursor: 'pointer' }, onclick: () => { filters.clear(); applyFilters(); } }, 'Clear all filters')] : []));
  };
  const applyFilters = () => { filteredCache = null; paintHeaders(); paintCount(); resort(); };
  const openMenu = (c, th) => {
    if (closeMenu) closeMenu();
    const hidden = new Set(filters.get(c.key) || []);
    // Values available given the OTHER columns' filters (like Excel).
    const seen = new Map();
    for (const r of rows) { if (!passesExcept(r, c.key)) continue; const d = dispOf(c, r); const e = seen.get(d); if (e) e.n++; else seen.set(d, { n: 1, o: c.get(r) }); }
    const vals = [...seen.entries()].sort((a, b) => a[0] === BLANK ? 1 : b[0] === BLANK ? -1 : (a[1].o < b[1].o ? -1 : a[1].o > b[1].o ? 1 : a[0].localeCompare(b[0])));
    const MAXV = 1000;
    let q = '';
    const list = el('div', { style: { maxHeight: '260px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 0', background: 'var(--card)' } });
    const visible = () => vals.filter(([d]) => !q || d.toLowerCase().includes(q));
    const paintList = () => {
      const vis = visible(), shown = vis.slice(0, MAXV);
      const allOn = vis.every(([d]) => !hidden.has(d));
      const line = (label, checked, onToggle, count, bold) => { const cb = el('input', { type: 'checkbox' }); cb.checked = checked; cb.onchange = onToggle;
        return el('label', { class: 'flex items-center gap-2 px-2 py-0.5 text-[11px] cursor-pointer hover:brightness-95', style: { fontWeight: bold ? '700' : '400' } }, cb, el('span', { class: 'flex-1 truncate', title: label }, label), count != null ? el('span', { class: 'tabular-nums', style: { color: 'var(--text-subtle)' } }, count.toLocaleString()) : null); };
      list.replaceChildren(...[
        line(q ? '(Select all search results)' : '(Select all)', allOn, () => { if (allOn) vis.forEach(([d]) => hidden.add(d)); else vis.forEach(([d]) => hidden.delete(d)); paintList(); }, null, true),
        ...shown.map(([d, e]) => line(d, !hidden.has(d), () => { if (hidden.has(d)) hidden.delete(d); else hidden.add(d); paintList(); }, e.n)),
        vis.length > MAXV ? el('div', { class: 'px-2 py-1 text-[10px]', style: { color: 'var(--text-subtle)' } }, (vis.length - MAXV).toLocaleString() + ' more — type to search') : null,
        !vis.length ? el('div', { class: 'px-2 py-1 text-[11px]', style: { color: 'var(--text-subtle)' } }, 'No matches') : null].filter(Boolean));
    };
    const search = el('input', { type: 'text', placeholder: 'Search ' + c.label.toLowerCase() + '…', class: 'w-full rounded-lg border px-2 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      oninput: (e) => { q = e.target.value.trim().toLowerCase(); paintList(); } });
    const isNum = c.type === 'num';
    const sortBtn = (dir, label) => el('button', { class: 'w-full text-left px-2 py-1 rounded text-[11px] font-semibold hover:brightness-95', style: { background: sortKey === c.key && sortDir === dir ? 'var(--card-2)' : 'transparent', color: 'var(--text)', border: 'none', cursor: 'pointer' },
      onclick: () => { sortKey = c.key; sortDir = dir; done(); paintHeaders(); resort(); } }, label);
    const btn = (label, primary, fn) => el('button', { class: 'rounded-lg px-3 py-1 text-[11px] font-bold', style: primary ? { background: 'var(--accent)', color: 'var(--accent-text, #3A1D12)', border: 'none', cursor: 'pointer' } : { background: 'var(--card-2)', color: 'var(--text)', border: '1px solid var(--border)', cursor: 'pointer' }, onclick: fn }, label);
    const menu = el('div', { class: 'rounded-xl p-2 flex flex-col gap-1.5', style: { position: 'fixed', zIndex: '2100', boxShadow: '0 12px 32px rgba(0,0,0,.25)', width: '260px', background: 'var(--card)', border: '1px solid var(--border-2)', textTransform: 'none', letterSpacing: 'normal' }, onclick: (e) => e.stopPropagation() },
      sortBtn('asc', isNum ? 'Sort smallest → largest' : 'Sort A → Z'),
      sortBtn('desc', isNum ? 'Sort largest → smallest' : 'Sort Z → A'),
      filters.has(c.key) ? el('button', { class: 'w-full text-left px-2 py-1 rounded text-[11px] font-semibold', style: { background: 'transparent', color: 'var(--accent)', border: 'none', cursor: 'pointer' }, onclick: () => { filters.delete(c.key); done(); applyFilters(); } }, 'Clear filter from ' + c.label) : null,
      el('div', { style: { borderTop: '1px solid var(--border)', margin: '2px 0' } }),
      search, list,
      el('div', { class: 'flex justify-end gap-2 pt-1' },
        btn('Cancel', false, () => done()),
        btn('OK', true, () => { if (hidden.size) filters.set(c.key, hidden); else filters.delete(c.key); done(); applyFilters(); })));
    const outside = (e) => { if (!menu.contains(e.target)) done(); };
    const done = () => { menu.remove(); document.removeEventListener('mousedown', outside, true); closeMenu = null; };
    closeMenu = done;
    paintList();
    card.append(menu);
    const rc = th.getBoundingClientRect();
    menu.style.top = Math.min(rc.bottom + 4, window.innerHeight - menu.offsetHeight - 8) + 'px';
    menu.style.left = Math.max(8, Math.min(rc.left, window.innerWidth - 268)) + 'px';
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    search.focus();
  };
  const paintHeaders = () => {
    headRow.replaceChildren(...cols.map(c => {
      const active = c.key === sortKey;
      const filtered = filters.has(c.key);
      if (c.noSort) return el('th', { class: 'text-right px-3 py-2 font-semibold whitespace-nowrap' }, c.label);
      const th = el('th', {
        class: (c.align === 'right' ? 'text-right' : 'text-left') + ' px-3 py-2 font-semibold cursor-pointer select-none whitespace-nowrap hover:text-default transition',
        style: (active || filtered) ? { color: 'var(--accent)', fontWeight: '800' } : undefined,
        title: 'Sort or filter ' + c.label,
      }, c.label + (active ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '') + (filtered ? ' ⧩' : ' ▾'));
      th.onclick = (e) => { e.stopPropagation(); openMenu(c, th); };
      return th;
    }));
  };

  // Export the FULL slice (all rows, current sort) so nothing is lost to the
  // render window — the workflow for hunting CRM errors needs every row.
  const exportCsv = () => {
    const data = sortedCache || computeSorted();
    const head = ['Customer', 'Customer ID', 'Office', 'Sold By', 'Sold By Type', 'State', 'ZIP', 'County', 'Subscription', 'Source', 'Status', 'Completed Services', 'Flag', 'ARR', 'Contract', 'Initial $', 'Recurring $', 'Term (mo)', 'Autopay', 'Sold', 'Initial Service', 'Days Past Due', 'Balance', 'Canceled', 'Cancel Reason'];
    const lines = [head.map(csvEsc).join(',')];
    for (const r of data) {
      lines.push([
        csvEsc(customerName(r)),
        csvEsc(r.customer_id || ''),
        csvEsc(r.office_name || ''),
        csvEsc(r.sold_by || ''),
        csvEsc(r.sold_by_type || ''),
        csvEsc(r.state || ''), csvEsc(r.zip_code || ''), csvEsc(r.county || ''),
        csvEsc(r.subscription || ''),
        csvEsc(r.subscription_source || ''),
        csvEsc(r.subscription_status || ''),
        Number(r.subscription_completed_services) || 0,
        csvEsc(r._flagReason || ''),
        Number(r.annual_recurring_value) || 0,
        Number(r.subscription_contract_value) || 0,
        Number(r.initial_price) || 0,
        Math.round((_drillRecurring(r) || 0) * 100) / 100,
        Number(r.agreement_length) || 0,
        _drillAutopay(r) ? 'Yes' : 'No',
        csvEsc(r.sold_date || ''),
        csvEsc((() => { const x = _drillInitial(r); return x.iso ? x.iso + (x.scheduled ? ' (scheduled)' : '') : ''; })()),
        Number(r.days_past_due) || 0,
        Number(r.responsible_balance) || 0,
        csvEsc(r.subscription_date_canceled || ''),
        csvEsc(r.subscription_cancellation_reason || ''),
      ].join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const fname = ('ridd-' + (chartTitle || 'drill') + '-' + (sliceLabel || '')).replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 80) + '.csv';
    const a = el('a', { href: url, download: fname });
    document.body.append(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  const card = el('div', {
    class: 'card w-full w-full my-8 overflow-hidden flex flex-col',
    style: { maxHeight: 'calc(100vh - 64px)' },
  },
    el('div', { class: 'flex items-start justify-between p-6 pb-3' },
      el('div', {},
        el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, chartTitle),
        el('h2', { class: 'text-xl font-bold mt-0.5' }, sliceLabel),
        countLine,
      ),
      el('div', { class: 'flex items-center gap-2 shrink-0' },
        rows.length > 0 && el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-semibold border cursor-pointer transition hover:brightness-110',
          style: { background: 'var(--card-2)', color: 'var(--text)', borderColor: 'var(--border)' },
          title: 'Download all ' + rows.length.toLocaleString() + ' rows as CSV',
          onclick: exportCsv,
        }, '↓ Export CSV'),
        el('button', {
          class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close',
          style: { color: 'var(--text-muted)' },
          onclick: () => { overlay.remove(); document.removeEventListener('keydown', closeKey); },
        }, '×'),
      ),
    ),
    // Optional summary block (tiles / mini tables) between the header and
    // the accounts table — the Attrition by Rep drill uses it.
    summary ? el('div', { class: 'px-6 pb-4' }, summary) : null,
    rows.length === 0
      ? el('div', { class: 'p-12 text-center text-sm text-muted-' }, 'No rows in this slice.')
      : el('div', { class: 'overflow-auto flex-1', style: { borderTop: '1px solid var(--border)' } },
          el('style', {}, '.drill-tight th, .drill-tight td { padding-left: 7px; padding-right: 7px; }'),
          el('table', { class: 'w-full text-xs drill-tight' },
            el('thead', { class: 'text-[10px] uppercase tracking-wider sticky top-0', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } },
              headRow,
            ),
            tbody,
          ),
        ),
    moreBar,
  );

  paintHeaders();
  paintCount();
  renderRows();
  overlay.append(card);
  document.body.append(overlay);
}

// Filter visible subs to a single office. 'all' means no filter.
// 'all' = everything; a name = that office; 'multi' = the branches ticked in
// state.reportingOffices (the Office checklist, per Isaac, Sep 2026).
function reportingFilterByOffice(rows, office) {
  if (!office || office === 'all') return rows;
  if (office === 'multi') {
    const set = new Set(Array.isArray(state.reportingOffices) ? state.reportingOffices : []);
    if (!set.size) return rows;
    return rows.filter(r => set.has((r.office_name || '').trim()));
  }
  return rows.filter(r => (r.office_name || '') === office);
}

// Resolve a date-range preset into { start, end } ISO yyyy-mm-dd bounds.
// `null` ends mean "open" on that side. Custom mode falls back to the
// explicit start/end values from state.
function reportingDateBounds(preset, customStart, customEnd) {
  const today = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  // Short windows (per Isaac, Sep 30 — they drive the Daily Pulse too), in
  // local days so "Today" is today where the viewer is.
  const loc = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const back = (n) => { const d = new Date(today); d.setDate(d.getDate() - n); return loc(d); };
  if (preset === 'today') return { start: loc(today), end: loc(today) };
  if (preset === 'yesterday') return { start: back(1), end: back(1) };
  // The sales dashboard's presets (per Isaac, Oct 15 — every date picker matches it).
  if (preset === 'all_time') return { start: null, end: null };
  if (/^(this_week|last_week|this_month|last_month|this_year|year:\d{4})$/.test(String(preset)) && typeof indicatorRangeBounds === 'function') return indicatorRangeBounds(preset);
  if (preset === 'last_7' || preset === 'last_30' || preset === 'last_90') return { start: back(Number(preset.slice(5)) - 1), end: loc(today) };
  if (preset === 'ytd') {
    return { start: today.getFullYear() + '-01-01', end: iso(today) };
  }
  if (preset === 'last_12_months') {
    const d = new Date(today); d.setFullYear(d.getFullYear() - 1);
    return { start: iso(d), end: iso(today) };
  }
  if (preset === 'last_year') {
    const y = today.getFullYear() - 1;
    return { start: y + '-01-01', end: y + '-12-31' };
  }
  if (preset === 'custom') {
    return { start: customStart || null, end: customEnd || null };
  }
  return { start: null, end: null };
}

// Filter subs by initial_service date. Both bounds are inclusive. null
// bounds mean "open" on that side. Rows missing initial_service are
// dropped whenever any bound is set (they can't be placed in time).
function reportingFilterByDate(rows, start, end) {
  if (!start && !end) return rows;
  return rows.filter(r => {
    if (!r.initial_service) return false;
    if (start && r.initial_service < start) return false;
    if (end   && r.initial_service > end)   return false;
    return true;
  });
}

// Pretty label for the active date-range preset. Used in chart sublines
// and the comparison table header so the reader knows the time scope.
function reportingDateRangeLabel(preset, start, end) {
  if (preset === 'all' || preset === 'all_time' || !preset) return 'All time';
  if (/^(this_week|last_week|this_month|last_month|this_year|year:\d{4})$/.test(String(preset)) && typeof indicatorPresetLabel === 'function') return indicatorPresetLabel(preset);
  if (preset === 'today')          return 'Today';
  if (preset === 'yesterday')      return 'Yesterday';
  if (/^last_(7|30|90)$/.test(preset)) return 'Last ' + preset.slice(5) + ' days';
  if (preset === 'ytd')            return 'This year';
  if (preset === 'last_12_months') return 'Last 12 months';
  if (preset === 'last_year')      return 'Last year';
  if (preset === 'custom') {
    if (start && end) return start + ' → ' + end;
    if (start)        return 'From ' + start;
    if (end)          return 'Through ' + end;
    return 'Custom range';
  }
  return 'All time';
}

// Distinct office names from a row set, sorted alphabetically. Used to
// populate the office picker(s) in the filter bar.
function reportingOfficeList(rows) {
  return [...new Set((rows || []).map(r => r.office_name).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
}

// Compute every chart's slice data + summary stats for a given row scope.
// Pulling this into a helper means single-mode and compare-mode call the
// exact same code path — no risk of one going stale relative to the other.
function reportingChartData(scopeRows, serviceConfig) {
  scopeRows = reportingApplyBranchRules(scopeRows); // branch excludes + renames
  const cfgByName = new Map((serviceConfig || []).map(c => [c.service_name, c]));
  // Recurring is decided per SERVICE TYPE (admin override in Configurations,
  // else "any row of this service has ARV > 0"). See
  // reportingServiceRecurringMap — this is why a frozen recurring sub still
  // classifies as recurring instead of falling into "Other active".
  const recurringByName = reportingServiceRecurringMap();
  const isRecurring = (r) => reportingRecurringMode() === 'arv'
    ? (Number(r.annual_recurring_value) || 0) > 0
    : !!recurringByName.get(r.subscription);
  const isActive = (r) => {
    const s = (r.subscription_status || '').toLowerCase();
    return s === 'active' && !r.subscription_date_canceled;
  };
  // Cancellation: any canceled recurring sub, UNLESS its reason is config-
  // excluded from attrition (Configurations tab). Non-recurring (one-time)
  // cancels are excluded too — they're not real attrition.
  const excludedReasons = reportingExcludedCancelReasons();
  const isRealCancel = (r) => {
    if (!r.subscription_date_canceled) return false;
    if (!isRecurring(r)) return false;
    if (reportingExcludeRorChurn() && _reporting3dayRor(r)) return false;
    return reportingCancelCountsByReason(r);   // renewals / combines strung together (src/66-scorecards.js)
  };

  // Serviced: subs that have received at least one service. Since the
  // current CSV export only includes serviced accounts, this generally
  // matches the full row set — kept as its own filter so it stays
  // accurate if a future upload starts including pre-service rows.
  const isServiced = (r) => (Number(r.subscription_completed_services) || 0) > 0;

  const recurringRows   = scopeRows.filter(isRecurring);
  // One-time = an actual one-time SERVICE TYPE, not merely any $0-ARV row.
  // RIDD's one-time services are all named "One Time <something>" in the
  // Subscription column (8 of them: One Time Pest Control, German Roach,
  // Interior Flea, Rodent, Mosquito, Termite Inspection, Fire Ant, Vehicle
  // Infestation). Matching the "One Time" prefix auto-includes any future
  // ones and excludes "Initial" rows of recurring plans / internal services.
  // To hand-pin instead, fill ONE_TIME_SERVICES below and it takes priority.
  const ONE_TIME_SERVICES = [/* 'Exclusion', */];
  const otSet = new Set(ONE_TIME_SERVICES.map(s => s.toLowerCase()));
  const isOneTimeService = (r) => {
    const name = (r.subscription || '').trim().toLowerCase();
    if (otSet.size) return otSet.has(name);
    return name.startsWith('one time') || name.startsWith('one-time');
  };
  // Align with Retention → Attrition Steps (per Isaac, Sep 2026): the
  // one-time and retired cards count subs that RECEIVED an initial service,
  // the same population the steps start from. Not-yet-serviced one-time
  // bookings are still in the funnel top ("in FieldRoutes"), just not here.
  const _servicedInit = (r) => !!r.initial_service;
  const oneTimeRows     = scopeRows.filter(r => isOneTimeService(r) && _servicedInit(r));
  // Retired services (config Lifecycle = Retired): the active subs still
  // sitting on discontinued services — the cleanup backlog, by service type.
  const lifecycleByName  = reportingServiceLifecycleMap();
  const retiredActiveRows = scopeRows.filter(r => isActive(r) && lifecycleByName.get(r.subscription) === 'retired');
  const activeRecurring = recurringRows.filter(isActive);
  const activeSubs      = scopeRows.filter(isActive);
  // The Active Subscriptions CHART follows the same "include one-time"
  // toggle as the headline KPI — otherwise the KPI (recurring-only) and the
  // donut total (all active) sit 50–100 apart on the same page.
  const activeForCharts = (typeof reportingActiveInclOneTime === 'function' && reportingActiveInclOneTime())
    ? activeSubs : activeRecurring;
  const realCancels     = scopeRows.filter(isRealCancel);
  // Cancelled for a good reason (per Isaac, Oct 14): renewed, combined or replaced — the customer carried on.
  const carriedOn       = scopeRows.filter(r => isRecurring(r) && typeof reportingCancelCarriedOn === 'function' && reportingCancelCarriedOn(r));
  const servicedRows    = scopeRows.filter(isServiced);
  // Past due = any sub with days_past_due > 0, regardless of status.
  // ── Receivables = REAL balances (per Isaac, fact-checked against the
  // FieldRoutes Receivables Aging card). The balance + its age live on the
  // CUSTOMER, so count each customer once; "Current" = 30 days or less,
  // past due = older than 30 (that's how FieldRoutes splits $2.13M into
  // $144K current / $1.98M past due). Contract value is NOT a receivable —
  // the old card summed it and called it AR.
  const arByCust = new Map();
  for (const r of scopeRows) {
    const cid = r.customer_id; if (!cid || arByCust.has(cid)) continue;
    const bal = Math.max(0, Number(r.responsible_balance) || 0);
    arByCust.set(cid, { balance: bal, dpd: Number(r.days_past_due) || 0, office: r.office_name || 'Unspecified', row: r });
  }
  const arCusts         = [...arByCust.values()];
  const pastDueCusts    = arCusts.filter(c => c.balance > 0 && c.dpd > 30);
  const pastDueRows     = pastDueCusts.map(c => c.row);
  const pastDueAmount   = pastDueCusts.reduce((sum, c) => sum + c.balance, 0);
  const totalAR         = arCusts.reduce((sum, c) => sum + c.balance, 0);
  const pastDuePct      = totalAR > 0 ? (pastDueAmount / totalAR) * 100 : 0;
  const totalContract   = scopeRows.reduce((sum, r) => sum + (Number(r.subscription_contract_value) || 0), 0);
  // Weighted average contract value across the entire scope — used as
  // the bottom-line total on the ACV pie since summing per-service
  // averages doesn't produce a meaningful overall number.
  const weightedAvgACV  = scopeRows.length > 0 ? totalContract / scopeRows.length : 0;

  // Customer "recurring vs other" split — a customer counts as recurring
  // if any of their active subs is on a recurring service.
  const customerMap = new Map();
  for (const r of scopeRows) {
    if (!r.customer_id) continue;
    if (!customerMap.has(r.customer_id)) customerMap.set(r.customer_id, { recurring: false, active: false });
    const m = customerMap.get(r.customer_id);
    if (isActive(r)) m.active = true;
    // A customer counts as "recurring" if they hold ANY recurring sub —
    // active OR frozen. Without this, someone with an active one-time sub
    // and a frozen recurring package was mislabeled "Other active" even
    // though they're clearly a recurring customer. "Other active" should
    // only be customers whose subs are ALL one-time / non-recurring.
    if (isRecurring(r)) m.recurring = true;
  }
  let recurringCustomers = 0, otherActiveCustomers = 0;
  // Track which customer IDs land in each bucket so the Active Customers
  // chart can drill into the underlying rows.
  const recurringCustIds   = new Set();
  const otherActiveCustIds = new Set();
  for (const [cid, v] of customerMap.entries()) {
    if (!v.active) continue;
    if (v.recurring) { recurringCustomers++;    recurringCustIds.add(cid); }
    else             { otherActiveCustomers++;  otherActiveCustIds.add(cid); }
  }

  // Active ARR (per Isaac, Sep 24): only subs that have COMPLETED their
  // initial service — revenue isn't recurring until the first visit happens.
  // Sold-but-not-yet-serviced actives are the PENDING ARR shown beside it.
  const _pdCut = (typeof reportingArrExclPastDue === 'function' && reportingArrExclPastDue()) ? reportingAgingDays() : null;
  const _pastDue = (r) => _pdCut != null && (Number(r.days_past_due) || 0) >= _pdCut;
  const _svcOnly = (typeof reportingArrServicedOnly === 'function') ? reportingArrServicedOnly() : true;
  const _served = (r) => (!_svcOnly || !!r.initial_service) && !_pastDue(r);   // step 8 (serviced only, default on) + step 9 (past due, default off)
  const activeArr = activeRecurring.reduce((s, r) => s + (_served(r) ? (Number(r.annual_recurring_value) || 0) : 0), 0);
  const pendingArr = activeRecurring.reduce((s, r) => s + (!r.initial_service ? (Number(r.annual_recurring_value) || 0) : 0), 0);
  const pendingArrSubs = activeRecurring.filter(r => !r.initial_service).length;
  const activeArrSubs = activeRecurring.filter(_served).length;
  // Rate over RECURRING subs (the card says "recurring subs only") — it used
  // to divide by every row incl. one-time services, so it read low.
  const cancelRate = recurringRows.length > 0
    ? ((realCancels.length / recurringRows.length) * 100)
    : 0;

  // Receivables aging slices in stable bucket order (Current → 90+).
  // Empty buckets are kept at value 0 so the pie filters them out but
  // the legend order stays predictable across snapshots.
  const agingTotals = new Map(REPORTING_AGING_ORDER.map(k => [k, 0]));
  for (const c of arCusts) {
    if (!c.balance) continue;
    const bucket = reportingAgingBucket(c.dpd);
    agingTotals.set(bucket, (agingTotals.get(bucket) || 0) + c.balance);
  }
  const receivablesSlices = REPORTING_AGING_ORDER.map(k => ({ label: k, value: agingTotals.get(k) || 0 }));

  // Customers Active, second lens (per Isaac, Sep 2026): how DEEP each
  // active customer is — 1, 2 or 3+ active services — and where they are.
  // Counted once per customer over the same active pool as the Subscriptions
  // Active donut; the office is whichever branch holds their active subs.
  const activePerCust = new Map(), custOffice = new Map(), custSentricon = new Map();
  for (const r of activeForCharts) {
    if (!r.customer_id) continue;
    activePerCust.set(r.customer_id, (activePerCust.get(r.customer_id) || 0) + 1);
    if (/sentricon/i.test(String(r.subscription || ''))) custSentricon.set(r.customer_id, (custSentricon.get(r.customer_id) || 0) + 1);
    if (!custOffice.has(r.customer_id)) custOffice.set(r.customer_id, r.office_name || 'Unspecified');
  }
  // The bucket reads the customer's WHOLE account, not just the rows the
  // filters left in scope (per Isaac, Oct 3 — customer 133085 has Pest 4 AND
  // Sentricon; a date / source filter hid the Pest 4 row and they showed as
  // "Sentricon only"). In FieldRoutes a customer's services are separate
  // subscription IDs tied together by the customer ID, so every active
  // recurring subscription under that customer ID counts, in or out of scope.
  const _allSubs = state.reportingSubscriptions || [];
  let _acct = state._custAcctMemo;
  if (!_acct || _acct.src !== _allSubs || _acct.mode !== reportingRecurringMode() || _acct.rec !== recurringByName) {
    const all = new Map(), sen = new Map();
    for (const r of _allSubs) {
      if (!r.customer_id || !isActive(r)) continue;
      const isSen = /sentricon/i.test(String(r.subscription || ''));
      if (!isSen && !isRecurring(r)) continue;   // an active one-time job is not "a pest plan"
      const k = String(r.customer_id);
      all.set(k, (all.get(k) || 0) + 1);
      if (isSen) sen.set(k, (sen.get(k) || 0) + 1);
    }
    _acct = state._custAcctMemo = { src: _allSubs, mode: reportingRecurringMode(), rec: recurringByName, all, sen };
  }
  const custBucket = (cid) => {
    const k = String(cid);
    const sn = Math.max(_acct.sen.get(k) || 0, custSentricon.get(cid) || 0), n = Math.max(_acct.all.get(k) || 0, activePerCust.get(cid) || 0);
    return sn === 0 ? REPORTING_DEPTH_ORDER[0] : (n === sn ? REPORTING_DEPTH_ORDER[2] : REPORTING_DEPTH_ORDER[1]);
  };
  const depthCount = new Map(), custOfficeCount = new Map();
  for (const [cid, n] of activePerCust) {
    const b = custBucket(cid); depthCount.set(b, (depthCount.get(b) || 0) + 1);
    const o = custOffice.get(cid) || 'Unspecified'; custOfficeCount.set(o, (custOfficeCount.get(o) || 0) + 1);
  }

  // Customer tenure: count subs per tenure bucket. Stable order so the
  // legend reads <1yr → 4+yr → Unknown across every snapshot.
  const today = new Date();
  // Two lenses (per Isaac, Sep 23):
  //   lifetime — every sub (active, frozen, cancelled): how long it made it,
  //              initial service → cancel date, or → today while still active;
  //   active   — one per CUSTOMER with at least one active sub: years since
  //              the account's earliest initial service.
  const _lifeBucket = (r) => reportingTenureBucket(r.initial_service, r.subscription_date_canceled ? new Date(String(r.subscription_date_canceled) + 'T00:00') : today);
  const tenureCounts = new Map(REPORTING_TENURE_ORDER.map(k => [k, 0]));
  for (const r of scopeRows) { const b = _lifeBucket(r); tenureCounts.set(b, (tenureCounts.get(b) || 0) + 1); }
  const tenureSlices = REPORTING_TENURE_ORDER.map(k => ({ label: k, value: tenureCounts.get(k) || 0 }));
  const _custStart = new Map();
  for (const r of activeForCharts) { if (!r.customer_id || !r.initial_service) continue; const cur = _custStart.get(r.customer_id); if (!cur || String(r.initial_service) < cur) _custStart.set(r.customer_id, String(r.initial_service)); }
  const _custTenure = (cid) => reportingTenureBucket(_custStart.get(cid) || '', today);
  const tenureActiveCounts = new Map(REPORTING_TENURE_ORDER.map(k => [k, 0]));
  for (const cid of new Set(activeForCharts.filter(r => r.customer_id).map(r => r.customer_id))) { const b = _custTenure(cid); tenureActiveCounts.set(b, (tenureActiveCounts.get(b) || 0) + 1); }
  const tenureActiveSlices = REPORTING_TENURE_ORDER.map(k => ({ label: k, value: tenureActiveCounts.get(k) || 0 }));

  // Agreement length mix: 12 / 18 / 24 are the real products — everything
  // else (6, 13, 36, legacy oddballs) rolls into one "Other" slice (per
  // Isaac; matches the retention waterfall's contract buckets). Zero/null
  // lengths are dropped — they don't represent a real contract term.
  const agreementMap = new Map([['12 mo', 0], ['18 mo', 0], ['24 mo', 0], ['Other', 0]]);
  for (const r of scopeRows) {
    const months = Number(r.agreement_length) || 0;
    if (months <= 0) continue;
    const key = (months === 12 || months === 18 || months === 24) ? months + ' mo' : 'Other';
    agreementMap.set(key, (agreementMap.get(key) || 0) + 1);
  }
  const agreementSlices = [...agreementMap.entries()]
    .filter(([, count]) => count > 0)
    .map(([label, count]) => ({ label, value: count }));

  return {
    stats: {
      subs:             scopeRows.length,
      servicedSubs:     servicedRows.length,
      recurring:        recurringRows.length,
      activeRecurring:  activeRecurring.length,
      activeSubs:       activeSubs.length,
      activeArr, activeArrSubs, pendingArr, pendingArrSubs, pendingInArr: !_svcOnly,
      uniqueCustomers:  new Set(scopeRows.map(r => r.customer_id).filter(Boolean)).size,
      // Customers with ≥1 ACTIVE sub — matches the Active Customers donut
      // (recurring + other-active). The old KPI used uniqueCustomers, which
      // counts every customer EVER (canceled included) under an "Active" label.
      activeCustomers:  recurringCustomers + otherActiveCustomers,
      distinctServices: new Set(scopeRows.map(r => r.subscription).filter(Boolean)).size,
      distinctActiveServices: new Set(activeSubs.map(r => r.subscription).filter(Boolean)).size,
      realCancels:      realCancels.length,
      carriedOn:        carriedOn.length,
      carriedOnRows:    carriedOn,
      cancelRate,
      pastDueAmount,
      pastDuePct,
      pastDueCount:     pastDueRows.length,
      totalAR,
      weightedAvgACV,
    },
    slices: {
      custDepth:   REPORTING_DEPTH_ORDER.map(k => ({ label: k, value: depthCount.get(k) || 0 })),
      custOffice:  [...custOfficeCount.entries()].map(([label, value]) => ({ label, value })),
      rarr:        reportingGroupSum(activeRecurring.filter(_served), r => r.subscription,                r => r.annual_recurring_value),   // serviced only — ties to the Active ARR card
      rarrOffice:  reportingGroupSum(activeRecurring.filter(_served), r => r.office_name || 'Unspecified', r => r.annual_recurring_value),
      customers:   [
        { label: 'Recurring customers', value: recurringCustomers },
        { label: 'Other active',        value: otherActiveCustomers },
      ],
      activeSubs:  reportingGroupCount(activeForCharts, r => r.subscription),
      serviced:    reportingGroupSum(servicedRows,  r => r.subscription, r => r.subscription_contract_value),
      aging:       receivablesSlices,
      pastDueOffice: reportingGroupSum(pastDueCusts, c => c.office, c => c.balance),
      tenure:      tenureSlices,
      tenureActive: tenureActiveSlices,
      agreement:   agreementSlices,
      cancels:     reportingGroupCount(realCancels, r => reportingCancelReasonOf(r)),
      sources:     reportingGroupCount(scopeRows,   r => r.subscription_source || 'Unspecified'),
      onetimeSubs: reportingGroupCount(oneTimeRows, r => r.subscription || 'Unspecified'),
      onetimeRev:  reportingGroupSum(oneTimeRows,   r => r.subscription || 'Unspecified', r => r.subscription_contract_value),
      retiredSubs: reportingGroupCount(retiredActiveRows, r => r.subscription || 'Unspecified'),
    },
    // Per-chart drill spec: given a slice label, source.filter(r => key(r) === label)
    // returns every row that contributed to that slice. Used by the drill
    // modal so a user can click into any wedge and see the underlying subs.
    drill: {
      // Sentricon Watch is CUSTOMERS, not subscriptions (per Isaac, Sep 24):
      // one row per active customer (their first active sub stands in for
      // them in the drill), bucketed by whether ANY active sub is Sentricon.
      custDepth:     { source: (() => { const seen = new Set(); return activeForCharts.filter(r => r.customer_id && !seen.has(r.customer_id) && seen.add(r.customer_id)); })(), key: r => custBucket(r.customer_id) },
      custOffice:    { source: activeForCharts.filter(r => r.customer_id), key: r => custOffice.get(r.customer_id) || 'Unspecified' },
      rarr:          { source: activeRecurring.filter(_served), key: r => r.subscription },
      rarrOffice:    { source: activeRecurring.filter(_served), key: r => r.office_name || 'Unspecified' },
      customers:     {
        source: scopeRows.filter(r => r.customer_id && (recurringCustIds.has(r.customer_id) || otherActiveCustIds.has(r.customer_id))),
        key: r => recurringCustIds.has(r.customer_id) ? 'Recurring customers' : 'Other active',
      },
      activeSubs:    { source: activeForCharts, key: r => r.subscription },
      serviced:      { source: servicedRows,  key: r => r.subscription },
      aging:         { source: scopeRows,     key: r => reportingAgingBucket(r.days_past_due) },
      pastDueOffice: { source: pastDueRows,   key: r => r.office_name || 'Unspecified' },
      tenure:        { source: scopeRows,     key: r => _lifeBucket(r) },
      tenureActive:  { source: activeForCharts.filter(r => r.customer_id), key: r => _custTenure(r.customer_id) },
      agreement:     { source: scopeRows.filter(r => (Number(r.agreement_length) || 0) > 0), key: r => { const m = Number(r.agreement_length) || 0; return (m === 12 || m === 18 || m === 24) ? m + ' mo' : 'Other'; } },
      cancels:       { source: realCancels,   key: r => reportingCancelReasonOf(r) },
      sources:       { source: scopeRows,     key: r => r.subscription_source || 'Unspecified' },
      onetimeSubs:   { source: oneTimeRows,   key: r => r.subscription || 'Unspecified' },
      onetimeRev:    { source: oneTimeRows,   key: r => r.subscription || 'Unspecified' },
      retiredSubs:   { source: retiredActiveRows, key: r => r.subscription || 'Unspecified' },
      // Every ACTIVE one-time sub in one bucket (single synthetic slice) so
      // the One-Time Subscriptions card can offer a "show all active" inspect
      // link for flagging mis-categorized or stale one-time subscriptions.
      onetimeActive: { source: oneTimeRows.filter(isActive), key: () => 'Active one-time' },
      // Data-hygiene: active subs that probably should be closed (config-driven
      // lifecycle rules). Each row carries _flagReason.
      flaggedActive: { source: reportingFlaggedActive(scopeRows, isActive), key: () => 'Should be closed' },
    },
  };
}

// Build a stable label-to-color map from the union of two slice sets.
// Used in compare mode so "Pest 4" is the same color in both offices'
// pies. Labels are ordered by combined value so the dominant service
// always lands on the first palette color.
function reportingColorMap(slicesA, slicesB) {
  const totals = new Map();
  for (const s of slicesA) totals.set(s.label, (totals.get(s.label) || 0) + s.value);
  for (const s of slicesB) totals.set(s.label, (totals.get(s.label) || 0) + s.value);
  const ordered = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([label]) => label);
  const map = {};
  ordered.forEach((label, i) => { map[label] = (typeof officeColorOf === 'function' && officeColorOf(label)) || REPORTING_PALETTE[i % REPORTING_PALETTE.length]; });
  return map;
}

// ═══════════════════════════════════════════════════════════════════════════
// MARKETING — the CMO command center. One page that fuses four systems:
//   · Revenue & accounts by lead source — LIVE FieldRoutes data (the same
//     30-min pipeline as everything else; FR Pending/Serviced gate)
//   · Ad spend — Windsor.ai (Meta + Google daily) via /api/marketing-spend
//   · Leads — GoHighLevel by source/month via /api/ghl-leads
//   · Books — QuickBooks "Advertising & Marketing" by month via /api/qbo-spend
// Each feed degrades gracefully: a missing key/env shows a setup hint on its
// card while the rest of the page keeps working. Replaced the old iframe page
// whose FieldRoutes data was BAKED IN (stale since June).
// ═══════════════════════════════════════════════════════════════════════════
const MK_CACHE_MS = 30 * 60 * 1000;
// Session bearer token for the app's own /api endpoints (they're all
// auth-gated server-side now — closed by default, Apple style).
// The API answered 401/403: the Supabase session is gone (expired, or signed in elsewhere). Shown once per load;
// the Spend / Metrics pages and the Connections page read state._authExpired.
function _apiAuthExpired(status) {
  if (state._authExpired) return;
  state._authExpired = status || 401;
  try { toast('Your sign-in has expired — reload the app and sign in again to load QuickBooks and Windsor data', 'error'); } catch (e) { /* noop */ }
  mountApp();
}
async function _apiAuthHeaders(extra) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return Object.assign({ Authorization: 'Bearer ' + ((session && session.access_token) || '') }, extra || {});
  } catch (e) { return extra || {}; }
}
function _mkFetch(key, url) {
  const slot = state[key] || (state[key] = { data: null, err: null, at: 0, inflight: false });
  // Developer: QuickBooks spend is sample data; the other admin-only feeds stay empty.
  if (typeof devSampleData === 'function' && devSampleData()) { if (!slot.devSample) { slot.at = Date.now(); slot.devSample = true; slot.data = /qbo-spend/.test(url) ? { bySourceMonth: devSampleQboSpend(), sample: true } : null; slot.err = /qbo-spend/.test(url) ? null : 'admin-only'; } return slot; }
  if (slot.devSample) { slot.devSample = false; slot.data = null; slot.err = null; slot.at = 0; }
  if (slot.inflight || (slot.at && Date.now() - slot.at < MK_CACHE_MS)) return slot;
  slot.inflight = true;
  _apiAuthHeaders({ accept: 'application/json' })
    .then(h => fetch(url, { headers: h }))
    .then(r => r.json().then(j => ({ ok: r.ok, j })))
    .then(({ ok, j }) => {
      slot.at = Date.now(); slot.inflight = false;
      if (ok && j && !j.error) { slot.data = j; slot.err = null; }
      else slot.err = (j && j.error) || 'unavailable';
      if (state.view === 'marketing') mountApp();
    })
    .catch(e => { slot.at = Date.now(); slot.inflight = false; slot.err = String(e && e.message || e); if (state.view === 'marketing') mountApp(); });
  return slot;
}

