// ┌─ src/96-retention.js ─────────────────────────────────────────────────────
// │ Reporting → Retention: attrition steps, what-ifs, reconcile tool, cohort waterfall, monthly churn, trends.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
// ── "How attrition is calculated" — step-by-step walkthrough with what-if
// slicers (per Isaac). Every step shows how many subscriptions it removes
// from the book (or how many cancels it strips), and any removable step can
// be switched off for THIS session to see attrition with vs without it.
// The official rules (Settings → Configurations) are untouched.
function _retenWhatIf(key, official) {
  const w = state._retenWhatIf;
  if (!w || state.reportingSubTab !== 'waterfall' || typeof w[key] !== 'boolean') return official;
  return w[key];
}
// "Initial service only" (per Isaac, Dec 28 2026: "a toggle to basically turn off all the stipulations and the only thing
// that really counts is initial serviced … this is really how we look at it from a commission perspective"). Switches
// every optional step OFF for the session, the same as clicking each ON chip, so the book is every subscription with a
// completed initial service (offices picked in 🏢 still apply) and every cancel counts. The official rules are untouched.
function retenInitialOnlyOn() { return !!(state._retenWhatIf && state._retenWhatIf._initialOnly); }
function retenToggleInitialOnly() {
  if (retenInitialOnlyOn()) { const prev = state._retenWhatIf._prev; state._retenWhatIf = prev && typeof prev === 'object' ? prev : null; mountApp(); return; }
  const cur = state._retenWhatIf || null, off = _retenOfficial(), nw = { _initialOnly: true, _prev: cur };
  for (const k in off) if (typeof off[k] === 'boolean' && k !== 'initial' && k !== 'branches') nw[k] = false;
  if (cur && cur.branches) nw.branches = cur.branches;
  state._retenWhatIf = nw; mountApp();
}
function retenWhatIfActive() {
  const w = state._retenWhatIf; if (!w) return false;
  if (w.reasons && Object.keys(w.reasons).length) return true;
  if (w.branches && Object.keys(w.branches).length) return true;
  return Object.keys(w).some(k => typeof w[k] === 'boolean' && w[k] !== _retenOfficial()[k]);
}
// ── GROUND ZERO (per Isaac): every subscription FieldRoutes has, before any
// app rule touches it. Branch renames still apply (cosmetic); nothing is
// excluded. The scope steps below take it down to the reporting population.
const _retenGroundMemo = { subs: null, del: null, ren: '', out: null };
function retenGroundZero() {
  const subs = state.reportingSubscriptions || [], del = state._deletedSubs || [];
  const ren = reportingBranchRenames(); const renKey = JSON.stringify(ren);
  const m = _retenGroundMemo;
  if (m.out && m.subs === subs && m.del === del && m.ren === renKey) return m.out;
  // Deleted-in-FieldRoutes rows are NOT added back (per Isaac, Oct 13): the
  // loader already drops them app-wide, so they were never part of the book
  // and the old "Remove accounts deleted" step is gone.
  let base = subs;
  if (Object.keys(ren).length) base = base.map(r => { const o = (r.office_name || '').trim(); return ren[o] ? { ...r, office_name: ren[o] } : r; });
  m.subs = subs; m.del = del; m.ren = renKey; m.out = base;
  return base;
}
// Scope steps: what stands between "everything in FieldRoutes" and the
// population the rest of Reporting reads. Each is toggleable on the
// Retention tab (session what-ifs); official = the saved Configurations.
// Branches currently OUT of the retention funnel: the saved Configurations
// exclusions plus/minus the session picks made on the step's checklist.
// (Per Isaac: every branch is IN by default on this tab — the Configurations
// branch exclusions apply to the other Reporting tabs, not here.)
function retenBranchesOff() {
  const off = new Set();
  const w = state._retenWhatIf && state._retenWhatIf.branches;
  if (w && typeof w === 'object' && state.reportingSubTab === 'waterfall') for (const k in w) { if (w[k] === false) off.add(k); }
  return off;
}
// Memoized per (ground array, rules) — the waterfall builds the population
// and the steps card walks the same chain, so one pass serves both, and a
// re-render with nothing changed costs nothing.
// Which service types the book keeps. Normally recurring (and retired) types only; with the one-time or hidden step
// switched OFF for the session (Attrition Steps toggles), those types are let back in so the toggle really moves the book.
function retenServiceKeep() {
  const rec = retenRecurringMap();
  if (!_retenWhatIf('onetime', true)) return () => true;
  if (_retenWhatIf('hidden', true)) return (r) => !!rec.get(r.subscription);
  const hid = new Set((state.reportingServiceConfig || []).filter(c => c.is_hidden).map(c => c.service_name));
  return (r) => !!rec.get(r.subscription) || hid.has(r.subscription);
}
const _retenScopeMemo = new WeakMap();
function retenScopeSteps(rows) {
  const key = JSON.stringify([_adminRules() || null, state._retenWhatIf || null, state.reportingSubTab, (state.reportingServiceConfig || []).map(c => c.service_name + ':' + (c.lifecycle || '') + ':' + (c.is_recurring == null ? '' : c.is_recurring)).join('|'), (state.reportingSourceConfig || []).map(c => c.source + ':' + (c.revenue_class || '') + ':' + (c.included === false ? 0 : 1)).join('|'), state._reportingCancelConfigStamp || 0, (state._crmDeletedIds || []).length, (state._stalePendingCustIds || []).length, (state._ghostSubIds || []).length, (state.reportingSubscriptions || []).length]);   // every rule the book depends on (settings audit, Sep 30)
  const hit = _retenScopeMemo.get(rows);
  if (hit && hit.key === key) return hit.res;
  const res = _retenScopeStepsBuild(rows);
  _retenScopeMemo.set(rows, { key, res });
  return res;
}
function _retenScopeStepsBuild(rows) {
  const n = (v) => Number(v || 0).toLocaleString();
  const manual = new Set((state.indicatorDeletedCustIds || []).map(x => String(x).trim()).filter(Boolean));   // (folded into the orphan step — the manual list is empty today)
  const crmDel = new Set((state._crmDeletedIds || []).map(String));
  if (reportingExclStalePending()) for (const id of (state._stalePendingCustIds || [])) crmDel.add(String(id));
  const crmMeta = state._crmDeletedMeta;
  const crmStamp = crmMeta && crmMeta.scanned_at ? ' Last FieldRoutes check: ' + new Date(crmMeta.scanned_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '.' : ' FieldRoutes check has not run yet.';
  const cfgByName = new Map((state.reportingServiceConfig || []).map(c => [c.service_name, c]));
  const exclSrc = reportingExcludedSources();
  const off = _retenOfficial();
  const on = (k) => _retenWhatIf(k, off[k]);
  const steps = [];
  let cur = rows;
  const run = (key, title, detail, test, locked) => {
    const active = locked ? true : on(key);
    const removed = active ? cur.filter(test) : [];
    const left = active ? cur.filter(r => !test(r)) : cur;
    steps.push({ key, title, detail, removed, left, active, locked: !!locked });
    cur = left;
  };
  // Step 1 is LOCKED (per Isaac): a subscription that never received its
  // initial service cannot retain or churn, so the funnel starts from the
  // subs with a completed initial — the same pull he takes from FieldRoutes.
  run('initial', 'Remove subscriptions that have not received an initial service yet', 'No completed initial service yet — never became a customer.', r => !r.initial_service || r.initial_service < '2000-01-01', true);   // (the old "Keep every account status" step only dropped bad pre-2000 dates — folded in here per Isaac, Oct 13)
  // (The branch pick is no longer a step — per Isaac, Sep 21. It scopes
  // "Everything in FieldRoutes" itself, from the 🏢 dropdown on the bar; see
  // _retenOfficeSlice.)
  // Configuration rules run next, LOCKED (per Isaac, Sep 2026 — every
  // number on the Overview already has them applied, so the steps must
  // too or the two tabs drift). Change them in Reporting → Configurations.
  // Always-on steps come first (per Isaac, Sep 2026): the locked ones the
  // sheet does every time, then the toggles.
  const lifecycleByName = reportingServiceLifecycleMap();
  const recurringByName = reportingServiceRecurringMap();
  run('onetime', 'Remove one-time service types', 'One-time service types (Configurations → Service types). Nothing recurring to retain.', r => { const lc = lifecycleByName.get(r.subscription); return !(lc === 'recurring' || lc === 'retired'); });   // toggleable for the session (per Isaac, Nov 24 — anyone who disagrees with a step can switch it back on)
  // Hidden types run AFTER one-time types (per Isaac, Sep 21): the hidden
  // list is mostly performed one-time work that should fall off above.
  run('hidden', 'Remove hidden service types', 'Hidden service types: fees, inspections and billing items, not a plan.', r => !!(cfgByName.get(r.subscription) || {}).is_hidden);
  // Excluded lead sources run AFTER one-time types (per Isaac, Sep 21).
  run('sources', 'Remove excluded lead sources', 'Lead sources switched off in Configurations' + (exclSrc.size ? ': ' + [...exclSrc].join(', ') : ' (none today)') + '.', r => exclSrc.has(reportingSourceOf(r)));
  // ("Remove retired service types" retired per Isaac, Oct 14 — customers still on a plan RIDD no longer sells are
  // paying customers, so they stay in the book; retenRecurringMap counts retired types as recurring.)
  return { steps, out: cur };
}
const _retenOfficeMemo = { g: null, by: new Map() };
function _retenOfficeSlice(office) {
  const g = retenGroundZero();
  if (_retenOfficeMemo.g !== g) { _retenOfficeMemo.g = g; _retenOfficeMemo.by = new Map(); }
  // The 🏢 branch pick scopes the ground itself (per Isaac, Sep 21): untick
  // a branch and it is gone from "Everything in FieldRoutes" down.
  const brOff = retenBranchesOff();
  const k = (office || 'all') + '|' + [...brOff].sort().join(',');
  if (!_retenOfficeMemo.by.has(k)) { let rows = reportingFilterByOffice(g, office || 'all'); if (brOff.size) rows = rows.filter(r => !brOff.has((r.office_name || '').trim())); _retenOfficeMemo.by.set(k, rows); }
  return _retenOfficeMemo.by.get(k);
}
function _retenOfficial() {
  const saved = state._retenWhatIf; state._retenWhatIf = null;
  const o = { initial: true, onetime: true, orphans: reportingAutoExcludeOrphans(), branches: true, hidden: true, sources: reportingExcludedSources().size > 0, popRor: [...retenPopExclReasons()].some(_isRorReason), popRorTiming: true, popRorServiced: true, popNoStart: true, popReplaced: true, popCombined: [...retenPopExclReasons()].some(x => /combined/.test(x)), popRenew: [...retenPopExclReasons()].some(x => !_isRorReason(x) && !/combined/.test(x)), zero: retenExclZeroPay(), oneSvc: retenExclOneSvc(), oneSvcExempt: true, frozenOneSvc: retenExclFrozenOneSvc(), takePay: true, exclReasons: reportingExcludedCancelReasons().size > 0, ror: reportingExcludeRorChurn() };
  state._retenWhatIf = saved;
  return o;
}
// Trailing 12 months: cancels in the last 365 days ÷ the book exactly a year
// ago. The always-comparable operating number (YTD isn't, until December).
function retenTrailing12(book) {
  const A = semMetric('trailing12_attrition')(book);
  return { rate: A.value, c: A.n, boy: A.d, st: A.st, en: A.en, rows: A.rows };
}
// Branch picker on the Attrition Steps bar (per Isaac, Sep 2026 — moved up
// out of step 3). Same state as before: state._retenWhatIf.branches holds
// {name:false} for every branch that is OUT; everything is in by default.
function retenBranchDropdown(g0) {
  const counts = new Map(); g0.forEach(r => { const o = (r.office_name || '').trim() || 'Unknown'; counts.set(o, (counts.get(o) || 0) + 1); });
  const names = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  const off = retenBranchesOff();
  const inN = names.filter(o => !off.has(o)).length;
  const later = (fn) => requestAnimationFrame(() => setTimeout(fn, 0));
  const setBranches = (br) => { const nw = { ...(state._retenWhatIf || {}) }; if (br) nw.branches = br; else delete nw.branches; state._retenWhatIf = nw; later(mountApp); };
  const wrap = el('div', { class: 'relative shrink-0', onclick: (e) => e.stopPropagation() });
  const label = off.size === 0 ? 'RIDD' : inN === 1 ? names.find(o => !off.has(o)) : inN + ' of ' + names.length + ' offices';
  const btn = el('button', {
    class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition hover:brightness-95',
    style: { borderColor: off.size ? 'var(--accent)' : 'var(--border-2)', color: 'var(--text)', background: 'var(--card)' },
    title: 'Which offices are in the retention book',
    onclick: () => { state._retenBranchOpen = !state._retenBranchOpen; place(); panel.style.display = state._retenBranchOpen ? 'block' : 'none'; if (state._retenBranchOpen) clampDropdownPanel(panel); },
  }, '🏢 ' + label + ' ▾');
  // The steps card clips overflow, so the panel floats fixed under the button.
  const place = () => { try { const r = btn.getBoundingClientRect(); panel.style.top = (r.bottom + 4) + 'px'; panel.style.right = Math.max(8, window.innerWidth - r.right) + 'px'; } catch { /* ignore */ } };
  const panel = el('div', { class: 'rounded-xl border shadow-lg p-2', style: { position: 'fixed', zIndex: 60, display: state._retenBranchOpen ? 'block' : 'none', background: 'var(--card)', borderColor: 'var(--border-2)', minWidth: '240px', maxHeight: '60vh', overflowY: 'auto' } },
    el('div', { class: 'flex items-center justify-between gap-2 px-1 pb-1.5 mb-1 border-b', style: { borderColor: 'var(--border)' } },
      el('span', { class: 'text-[9px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, 'Offices'),
      el('span', { class: 'inline-flex items-center gap-1' },
        // None (per Isaac): clear every branch, then tick the one to look at.
        el('button', { class: 'rounded-md border px-1.5 py-0.5 text-[10px] font-bold', style: { borderColor: 'var(--border-2)', color: 'var(--text-subtle)' }, title: 'Take every office out, then tick just the one you want', onclick: () => { const br = {}; names.forEach(o => { br[o] = false; }); setBranches(br); } }, 'None'),
        // Reset puts every branch back in.
        el('button', { class: 'rounded-md border px-1.5 py-0.5 text-[10px] font-bold', style: { borderColor: off.size ? 'var(--accent)' : 'var(--border-2)', color: off.size ? 'var(--accent)' : 'var(--text-subtle)' }, title: 'Every office back in the book', onclick: () => setBranches(null) }, 'Reset'))),
    ...names.map(o => {
      const isOff = off.has(o);
      const cb = el('input', { type: 'checkbox', checked: !isOff, style: { accentColor: 'var(--accent)' }, onchange: (e) => {
        const br = { ...((state._retenWhatIf || {}).branches || {}) };
        if (e.target.checked) delete br[o]; else br[o] = false;
        setBranches(Object.keys(br).length ? br : null); } });
      cb.checked = !isOff; cb.defaultChecked = !isOff;
      return el('label', { class: 'flex items-center gap-2 text-[11px] cursor-pointer rounded px-1.5 py-1 hover:brightness-95' + (isOff ? '' : ' font-semibold'), style: { color: isOff ? 'var(--text-subtle)' : 'var(--text)' } },
        cb, el('span', { class: 'flex-1 truncate' }, o), el('span', { class: 'tabular-nums', style: { color: 'var(--text-subtle)' } }, (counts.get(o) || 0).toLocaleString()));
    }));
  if (state._retenBranchOpen) setTimeout(place, 0);
  if (state._retenBranchOpen) setTimeout(() => document.addEventListener('mousedown', function closer(ev) {
    if (!wrap.isConnected) { document.removeEventListener('mousedown', closer); return; }
    if (wrap.contains(ev.target)) return;
    panel.style.display = 'none'; state._retenBranchOpen = false;
    document.removeEventListener('mousedown', closer);
  }), 0);
  wrap.append(btn, panel);
  return wrap;
}
// ── Raw → official bridge (per Isaac, Oct 14) ───────────────────────────────
// Every judgment step lowers attrition, so the card shows what each one is
// worth: attrition with NO policy adjustments, then each RIDD policy switched
// on in step order, ending at the official rate. Each is stated as company
// policy — anyone who disagrees switches that step OFF above. Computed on
// demand (it rebuilds the book once per policy) and cached per snapshot.
const _retenBridgeMemo = new WeakMap();
function retenPolicyBridge(pop) {
  const rulesKey = JSON.stringify([_adminRules() || null, (state.reportingCancelConfig || []).length, state._reportingCancelConfigStamp || 0, [...retenBranchesOff()].sort()]);
  const hit = _retenBridgeMemo.get(pop); if (hit && hit.key === rulesKey) return hit.rows;
  const saved = state._retenWhatIf;
  const yr = new Date().getFullYear();
  const rows = [];
  try {
    state._retenWhatIf = null;
    const off = _retenOfficial();
    const offReasons = {}; for (const k of reportingExcludedCancelReasons()) offReasons[k] = false;
    const cfg = { popRor: false, popRorTiming: false, popRorServiced: false, popNoStart: false, popCombined: false, popRenew: false, popReplaced: false, takePay: false, reasons: offReasons };
    const seq = [
      ['Raw — no policy adjustments', null],
      ['Remove combined subscriptions', 'popCombined'],
      ['Remove 3-day RORs coded in the CRM', 'popRor'],
      ['Remove 3-day RORs caught by timing', 'popRorTiming'],
      ['Keep timing-RORs with 2+ completed appointments', 'popRorServiced'],
      ['Sold Not Started Cancellation Reasons with a Completed Service', 'popNoStart'],
      ['Link renewals to the customer', 'popRenew'],
      ['Accounts cancelled and reactivated within 30 days', 'popReplaced'],
      ['Take and pay: customers with 2+ services', 'takePay'],
      ['Don’t count these cancel reasons', 'reasons'],
    ];
    const t12 = semMetric('trailing12_attrition');
    const A = semMetric('annual_attrition');
    for (const [label, k] of seq) {
      let applied = true;
      if (k === 'reasons') { applied = Object.keys(offReasons).length > 0; delete cfg.reasons; }
      else if (k) { applied = off[k] !== false; cfg[k] = off[k] !== false; }
      state._retenWhatIf = { ...cfg };
      const book = semRetentionBook(pop);
      rows.push({ label, applied, book: book.length, prev: A(book, yr - 1).value, cur: A(book, yr).value, t12: t12(book).value });
    }
  } finally { state._retenWhatIf = saved; }
  _retenBridgeMemo.set(pop, { key: rulesKey, rows });
  return rows;
}
function retenPolicyBridgeBlock(pop) {
  const open = state._retenBridgeOpen === true;
  const yr = new Date().getFullYear();
  const pct = (v) => v == null ? '—' : (v * 100).toFixed(1) + '%';
  const pts = (a, b) => (a == null || b == null) ? '' : ((b - a) * 100 >= 0 ? '+' : '−') + Math.abs((b - a) * 100).toFixed(1) + ' pts';
  const head = el('div', { class: 'flex items-center justify-between gap-3 py-2 border-t cursor-pointer', style: { borderColor: 'var(--border)' }, onclick: (e) => { e.stopPropagation(); state._retenBridgeOpen = !open; mountApp(); } },
    el('div', {},
      el('div', { class: 'text-sm font-black' }, (open ? '▾ ' : '▸ ') + 'Raw → official attrition'),
      el('div', { class: 'text-[11px] text-muted-' }, 'Attrition with no policies, then each policy switched on in step order, ending at the official rate.')));
  if (!open) return head;
  let rows;
  try { rows = retenPolicyBridge(pop); } catch (e) { return el('div', {}, head, el('div', { class: 'text-[11px] py-2', style: { color: '#DC2626' } }, 'Could not build the bridge: ' + (e && e.message || e))); }
  const th = (t, right) => el('th', { class: 'py-1.5 px-2 text-[9px] uppercase tracking-widest font-semibold' + (right ? ' text-right' : ' text-left'), style: { color: 'var(--text-subtle)' } }, t);
  const td = (v, o = {}) => el('td', { class: 'py-1.5 px-2 text-[11px]' + (o.right ? ' text-right tabular-nums' : ''), style: o.style || {} }, v);
  const cell = (v, prev) => el('div', { class: 'leading-tight' }, el('div', { class: 'font-bold' }, pct(v)), prev !== undefined ? el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, pts(prev, v)) : null);
  const body = rows.map((r, i) => {
    const p = i ? rows[i - 1] : null, last = i === rows.length - 1;
    return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: (i === 0 || last) ? 'var(--card-2)' : '' } },
      td(el('span', { class: (i === 0 || last) ? 'font-black' : 'font-semibold' }, (i ? 'then: ' : '') + r.label + (r.applied ? '' : ' (off today)'))),
      td(r.book.toLocaleString(), { right: true }),
      td(cell(r.prev, p ? p.prev : undefined), { right: true }),
      td(cell(r.cur, p ? p.cur : undefined), { right: true }),
      td(cell(r.t12, p ? p.t12 : undefined), { right: true }));
  });
  const a = rows[0], z = rows[rows.length - 1];
  return el('div', {}, head,
    el('div', { class: 'overflow-x-auto' }, el('table', { class: 'w-full' },
      el('thead', {}, el('tr', {}, th('Policy'), th('Book', true), th((yr - 1) + ' attrition', true), th(yr + ' YTD', true), th('Trailing 12 mo', true))),
      el('tbody', {}, ...body))),
    el('div', { class: 'text-[11px] font-semibold py-1.5', style: { color: 'var(--text-muted)' } },
      'Official ' + (yr - 1) + ' attrition ' + pct(z.prev) + ' vs ' + pct(a.prev) + ' raw (' + pts(a.prev, z.prev) + '); ' + yr + ' YTD ' + pct(z.cur) + ' vs ' + pct(a.cur) + ' raw (' + pts(a.cur, z.cur) + '). The last row is the official rate shown in the tiles.'));
}

// Renewals entered wrong in FieldRoutes (per Isaac, Oct 14). For every
// Renewal-source plan, look at the customer's plan before it (the one closed
// nearest the renewal): closed with a non-Renewal reason → recode it; closed as
// Combined → check it; never closed → close it; no earlier plan at all → the
// source is probably wrong. Plus renewals sold under a non-Renewal source
// (renewalMisSourcedRows). Each row's _flagReason says what to fix.
function retenRenewalsEnteredWrong(rows) {
  const all = Array.isArray(rows) ? rows : [];
  const memo = retenRenewalsEnteredWrong._m;
  if (memo && memo.src === all) return memo.out;
  const d10 = (x) => String(x || '').slice(0, 10);
  const byCust = new Map();
  for (const r of all) { const c = String(r.customer_id || ''); if (c) (byCust.get(c) || byCust.set(c, []).get(c)).push(r); }
  const out = [];
  for (const r of all) {
    if (!/^renewal\s*-/i.test(String(r.subscription_source || '').trim())) continue;
    const c = String(r.customer_id || ''), sold = d10(r.sold_date || r.initial_service); if (!c || !sold) continue;
    const older = (byCust.get(c) || []).filter(o => o !== r && d10(o.sold_date || o.initial_service) && d10(o.sold_date || o.initial_service) < sold);
    const tag = 'Customer #' + c + ' · renewal ' + (r.subscription || '') + ' sold ' + sold + ' (' + (r.subscription_source || '') + ')';
    if (!older.length) { out.push({ ...r, _flagReason: tag + ' — no earlier plan on this customer: likely a new sale under a Renewal source, fix the source' }); continue; }
    const closed = older.filter(o => o.subscription_date_canceled);
    if (!closed.length) { const o = older[older.length - 1]; out.push({ ...o, _flagReason: tag + ' — old plan ' + (o.subscription || '') + ' is still active: close it with the Renewal reason' }); continue; }
    const t = new Date(sold + 'T00:00').getTime();
    const o = closed.slice().sort((a, b) => Math.abs(new Date(d10(a.subscription_date_canceled) + 'T00:00') - t) - Math.abs(new Date(d10(b.subscription_date_canceled) + 'T00:00') - t))[0];
    const why = String(reportingCancelReasonOf(o) || '').trim();
    if (crmReasonIs('renewal', why)) continue;
    out.push({ ...o, _flagReason: tag + ' — old plan ' + (o.subscription || '') + ' closed ' + d10(o.subscription_date_canceled) + ' as “' + (why || 'no reason') + '”' + (crmReasonIs('combined', why) ? ': check it, recode to the Renewal reason if it was a renewal' : ': recode it to the Renewal reason') });
  }
  if (typeof renewalMisSourcedRows === 'function') for (const m of renewalMisSourcedRows(all)) out.push({ ...m, _flagReason: m._flagReason || ('Customer #' + m.customer_id + ' · renewal sold under a non-Renewal source — fix the source') });
  retenRenewalsEnteredWrong._m = { src: all, out };
  return out;
}

function retenMethodCard(pop, _retenEff, ground, infoBtn) {
  const year = new Date().getFullYear();
  const yStart = year + '-01-01', pStart = (year - 1) + '-01-01';
  const recurringByName = retenRecurringMap();
  // `ground` = everything FieldRoutes has for this office (retenGroundZero);
  // `pop` = what is left after the scope steps (what the tab reads).
  const g0 = Array.isArray(ground) ? ground : pop;
  const scopeSteps = Array.isArray(ground) ? retenScopeSteps(ground).steps : [];
  const n0 = pop.length;
  const lifecycleByName = reportingServiceLifecycleMap();
  // Sheet Step 1 "take out all one-time services" is two things in the app:
  // service types whose lifecycle is one-time (or unknown), then retired types.
  // The step chain is only built when the card is OPEN (speed pass, Nov 2): collapsed — the default — the header
  // needs the book and the attrition rates, not the thirteen filtered copies of the population (~7s on live data).
  const _chain = () => {
    const _keepSvc = retenServiceKeep();
    const s1o = pop.filter(_keepSvc);
    const s1 = s1o;
    const s2 = s1.filter(r => !!r.initial_service && r.initial_service >= '2000-01-01');
    // Population steps, applied in order so each count is "removed at this step".
    const popSet = retenPopExclReasons();
    const rorOn = [...popSet].some(_isRorReason);
    const rorTimingOn = _retenWhatIf('popRorTiming', true);
    const closedBy = (r, kind) => r.subscription_date_canceled && popSet.has(_normCancelReason(reportingCancelReasonOf(r))) && crmReasonIs(kind, reportingCancelReasonOf(r));   // kind: 'combined' | 'renewal' (src/12-crm-vocab.js)
    const rorCoded = (r) => !!r.subscription_date_canceled && _isRorReason(_normCancelReason(reportingCancelReasonOf(r)));
    const rorByReason = (r) => rorCoded(r) && _rorCodedOk(r);   // office staff / technician sales get no ROR from 2026 (per Isaac, Oct 13)
    // Order (per Isaac, Oct 14 — a clean story): trust what was CODED first (ROR,
    // never started, combined, renewals), then the two inferences (replaced within
    // 30 days, RORs by timing + its 2+ appointment exemption), then the $0 catch-all.
    // The final book is the same in any order; the order decides which step gets
    // credit, so the fix-it lists and the raw → official bridge read cleanly.
    // Order (per Isaac, Nov 2): combined first (step 5), then coded RORs (6) with the timing RORs right under them (6a),
    // then never started, renewals, replaced, $0 ARR, take and pay. The book is the same in any order.
    // Order (per Isaac, Nov 19): combined subscriptions come OUT before the $0-ARR step — nearly every $0 sub is a
    // plan merged into another on the account, so taking combined first leaves the $0 step holding only what matters:
    // subscriptions billing nothing that are NOT a merge, i.e. someone possibly getting pest control for free.
    const sCb = s2.filter(r => !closedBy(r, 'combined'));                          // minus combined — step 5
    const zeroOn = retenExclZeroPay();
    const sZ = sCb.filter(r => !zeroOn || _retenPaying(r));                                   // minus $0 ARR — step 6, always on (per Isaac, Nov 2)
    const s2r = sZ.filter(r => !(rorOn && rorByReason(r)));                       // minus RORs coded as such (the sheet's rule)
    const s2t = s2r.filter(r => !(rorOn && rorTimingOn && _reporting3dayRor(r)));   // minus RORs caught by timing (6a)
    const noStartOn = _retenWhatIf('popNoStart', true);
    const stepNS = s2t.filter(r => !(noStartOn && retenNotStartedSub(r)));      // minus “never started” cancels (all have a completed initial)
    const step1b = stepNS;                                                        // (combined already out — kept as a name for the renewal lines below)
    // Linked by the old plan's Renewal REASON (as before) OR by the customer's Renewal-SOURCE plan (per Isaac, Nov 19 —
    // 42% of 2026 renewals had the old plan closed as Finances / Combined / Sold-Not-Started / nothing).
    const renOn = _retenWhatIf('popRenew', true);
    const renLinked = (r) => (closedBy(r, 'renewal') && _renewalLinked(r)) || (renOn && !!r.subscription_date_canceled && _renewalBySource(r));
    const renUnlinked = step1b.filter(r => closedBy(r, 'renewal') && !_renewalLinked(r));   // renewal-coded but no later plan = real loss
    const step1 = step1b.filter(r => !renLinked(r));                             // minus renewals linked at the customer level
    const byReason1 = {}; step1b.forEach(r => { if (renLinked(r)) { const k = String(reportingCancelReasonOf(r) || '').trim(); byReason1[k] = (byReason1[k] || 0) + 1; } });
    const replOn = _retenWhatIf('popReplaced', true);
    const stepRp = step1.filter(r => !(replOn && _replacedLinked(r)));            // minus cancels replaced by a new plan within 30 days
    const stepZ = stepRp;                                                          // ($0 ARR already out at step 5)
    const step2 = stepZ.filter(r => !retenTakePayOut(r));                          // minus take-and-pay (customer < 2 services)   // (a per-visit charge counts as paying)
    const svcOf = (r) => Number(r.subscription_completed_services) || 0;
    const sentricon = (r) => retenOneSvcExemptTerms().some(t => String(r.subscription || '').toLowerCase().includes(t));
    const soldThisYear = (r) => { const y = ymdYear(r.sold_date || r.initial_service); return y != null && y >= year; };
    const oneSvcAll = step2.filter(r => svcOf(r) <= 1);
    const oneSvcKept = oneSvcAll.filter(r => _retenOneSvcExempt(r));
    // 7: never got a 2nd treatment — prior-year one-service subs (Sentricon exempt)
    const step2b = step2.filter(r => !(retenExclOneSvc() && svcOf(r) <= 1 && !sentricon(r) && !soldThisYear(r)));
    // 8: sold this year but already frozen after one treatment
    const step3 = step2b.filter(r => !retenPopulationExcluded(r));
    return { s1o, s1, s2, popSet, rorOn, rorTimingOn, closedBy, rorCoded, rorByReason, sZ, sCb, s2r, s2t, noStartOn, stepNS, step1b, renLinked, renUnlinked, step1, byReason1, replOn, stepRp, stepZ, step2, svcOf, sentricon, soldThisYear, oneSvcAll, oneSvcKept, step2b, step3 };
  };
  const book = _retenEff(pop);   // the real thing — should equal step3 in size
  // Cancel steps for the current year (YTD) and last year.
  const excl = reportingExcludedCancelReasons();
  const cancelSteps = (yr) => {
    const st = yr + '-01-01', en = yr + '-12-31';
    const A = semMetric('annual_attrition')(book, yr);   // the definition lives in the semantic layer
    const boy = A.rows.boy;
    const raw = boy.filter(r => r.subscription_date_canceled && r.subscription_date_canceled >= st && r.subscription_date_canceled <= en);
    const exclRows = raw.filter(r => !reportingCancelCountsByReason(r));
    const rorRows = raw.filter(r => reportingCancelCountsByReason(r) && reportingExcludeRorChurn() && _reporting3dayRor(r));
    const countedRows = A.rows.counted;
    return { boy: boy.length, raw: raw.length, exclN: exclRows.length, rorN: rorRows.length, counted: countedRows.length, rate: A.value,
      rows: { boy, raw, excl: exclRows, ror: rorRows, counted: countedRows } };
  };
  // Cohort read (per Isaac, Sep 22): Blended = the book on Jan 1 followed
  // through the year (what the steps always showed); Same-year = accounts
  // first serviced IN the year that cancelled in the same year ÷ everything
  // first serviced in the year. Toggle on the header; the waterfall shows both.
  // (Same-year attrition lives on the Cohort Waterfall's diagonal — per Isaac, Sep 22.)
  const cur = cancelSteps(year), prev = cancelSteps(year - 1);
  // Projected full-year attrition: this year's YTD cancels scaled by the
  // share of last year's cancels that had happened by today's date.
  const projected = (() => {
    const t = new Date();
    const cutoff = (year - 1) + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    const byNow = prev.rows.counted.filter(r => r._effCancel <= cutoff).length;
    const share = prev.counted ? byNow / prev.counted : null;
    return share && share > 0.05 && cur.boy ? (cur.counted / share) / cur.boy : null;
  })();
  // Official numbers (rules exactly as saved) for the with-vs-without read.
  let official = null;
  if (retenWhatIfActive()) { const saved = state._retenWhatIf; state._retenWhatIf = null; try { const b = _retenEff(pop); const cs = (yr) => { const st = yr + '-01-01', en = yr + '-12-31'; const boy = b.filter(r => r.initial_service < st && (!r._effCancel || r._effCancel >= st)); const c = boy.filter(r => r._effCancel && r._effCancel >= st && r._effCancel <= en).length; return boy.length ? c / boy.length : null; }; official = { book: b.length, cur: cs(year), prev: cs(year - 1) }; } finally { state._retenWhatIf = saved; } }
  const pct = (v) => v == null ? '—' : (v * 100).toFixed(1) + '%';
  const n = (v) => Number(v || 0).toLocaleString();
  const w = state._retenWhatIf || {};
  const off = _retenOfficial();
  const isOn = (k) => typeof w[k] === 'boolean' ? w[k] : off[k];
  const chip = (k) => el('button', {
    class: 'rounded-full px-2 py-0.5 text-[10px] font-bold transition hover:brightness-95 shrink-0',
    style: isOn(k) ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card-2)', color: 'var(--text-muted)', border: '1px solid var(--border)' },
    title: isOn(k) ? 'Applied — click to switch OFF for this session and see attrition without it' : 'Switched off for this session — click to apply again',
    onclick: () => { const nw = { ...(state._retenWhatIf || {}) }; delete nw._initialOnly; delete nw._prev; nw[k] = !isOn(k); state._retenWhatIf = nw; mountApp(); },
  }, isOn(k) ? 'ON' : 'OFF');
  // Every count is a drill: the exact subscriptions removed at that step (or
  // included in that total), so the math can be followed down to accounts.
  const drill = (title, rows, what) => rows && rows.length ? () => openReportingDrillModal({ chartTitle: 'Attrition steps · ' + title, sliceLabel: n(rows.length) + ' subscription' + (rows.length === 1 ? '' : 's') + (what ? ' · ' + what : ''), rows, formatValue: fmt.usd0 }) : null;
  const clickable = (node, fn) => { if (fn) { node.classList.add('cursor-pointer', 'hover:underline'); node.title = 'Click to see the subscriptions'; node.onclick = (e) => { e.stopPropagation(); fn(); }; } return node; };
  // Each step shows what it removes AND the running book after it (both drillable).
  const step = (num, title, detail, removed, chipKey, fixedNote, rowsRemoved, rowsLeft, noteRows) => el('div', { class: 'flex items-start gap-3 py-2 border-t border-' },
    el('div', { class: 'h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0', style: { background: 'var(--card-2)', color: 'var(--text)', minWidth: '24px', padding: '0 4px' } }, String(num)),
    el('div', { class: 'flex-1 min-w-0' },
      el('div', { class: 'text-sm font-semibold' }, title),
      el('div', { class: 'text-[11px] text-muted-' }, detail)),
    el('div', { class: 'text-right shrink-0 tabular-nums' },
      removed != null ? clickable(el('div', { class: 'text-sm font-bold', style: { color: removed ? '#DC2626' : 'var(--text-subtle)' } }, removed ? '−' + n(removed) : '0'), drill(title, rowsRemoved, 'removed at this step')) : null,
      fixedNote ? clickable(el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, fixedNote), drill(title, noteRows, 'kept by this step')) : null,
      rowsLeft ? clickable(el('div', { class: 'text-[10px] font-semibold', style: { color: 'var(--text-muted)' } }, n(rowsLeft.length) + ' remain'), drill(title + ' · remaining', rowsLeft, 'still in the book after this step')) : null),
    chipKey ? chip(chipKey) : el('span', { class: 'text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0', style: { color: 'var(--text-subtle)', border: '1px solid var(--border)' }, title: 'Always applied' }, 'ALWAYS'));
  const total = (label, val, sub, rowsIn) => el('div', { class: 'flex items-center justify-between py-2 border-t-2 border-', style: { borderColor: 'var(--border-2)' } },
    el('div', {}, el('div', { class: 'text-sm font-black' }, label), sub ? el('div', { class: 'text-[11px] text-muted-' }, sub) : null),
    clickable(el('div', { class: 'text-lg font-black tabular-nums' }, val), drill(label, rowsIn, 'included')));
  const notIn = (a, b) => { const set = new Set(b); return a.filter(r => !set.has(r)); };
  const reasonList = () => Object.entries(C.byReason1).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + n(v)).join(' · ');
  const open = state._retenMethodOpen === true;   // collapsed by default (per Isaac)
  const whatIf = retenWhatIfActive();
  const card = el('div', { class: 'card overflow-hidden', style: whatIf ? { outline: '2px solid var(--accent)' } : {} },
    // One row (per Isaac, Oct 14): title, the four attrition numbers, then
    // the controls — wraps on narrow screens.
    el('div', { class: 'px-5 py-3 flex flex-col gap-2 cursor-pointer', onclick: () => { state._retenMethodOpen = !open; mountApp(); } },
      el('div', { class: 'flex items-center gap-2 flex-wrap' },
        el('h3', { class: 'card-h flex-1 min-w-0' }, (open ? '▾ ' : '▸ ') + 'Attrition Steps'),
        // The four attrition numbers sit left of Insights on the same row (per Isaac, Oct 14).
      el('div', { class: 'flex items-center gap-4 tabular-nums reten-tiles mr-2' },
        // Last year's full-year attrition first (per Isaac) — same rules, whole year, drillable to the counted cancels.
        // Book attrition, rolling 12 months, is the headline (per Isaac, Dec 29 2026; METRIC_DEFS attrition_book).
        (() => { const t = retenTrailing12(book); const fn = drill('Trailing 12 months · counted cancels', t.rows.counted, 'counted as churn'); return el('div', { class: 'text-right', 'data-reten-headline': 't12', title: (typeof metricDefTip === 'function' ? metricDefTip('attrition_book') + ' \u00b7 ' : '') + n(t.c) + ' cancels ' + t.st + ' → ' + t.en + ' ÷ ' + n(t.boy) + ' on the books a year ago' }, el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Book attrition \u00b7 12 mo'), el('div', { class: 'text-lg font-black', style: fn ? { cursor: 'pointer' } : {}, onclick: fn ? (e) => { e.stopPropagation(); fn(); } : null }, pct(t.rate))); })(),
        (() => { const fn = drill((year - 1) + ' \u00b7 counted cancels', prev.rows.counted, 'counted as churn'); return el('div', { class: 'text-right', title: n(prev.counted) + ' counted cancels in ' + (year - 1) + ' \u00f7 ' + n(prev.boy) + ' on the books Jan 1, ' + (year - 1) }, el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, (year - 1) + ' attrition'), el('div', { class: 'text-base font-black', style: fn ? { cursor: 'pointer' } : {}, onclick: fn ? (e) => { e.stopPropagation(); fn(); } : null }, pct(prev.rate), official ? el('span', { class: 'text-[10px] font-semibold ml-1', style: { color: 'var(--text-muted)' } }, 'official ' + pct(official.prev)) : null)); })(),
        el('div', { class: 'text-right' }, el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, year + ' YTD attrition'), el('div', { class: 'text-base font-black' }, pct(cur.rate), official ? el('span', { class: 'text-[10px] font-semibold ml-1', style: { color: 'var(--text-muted)' } }, 'official ' + pct(official.cur)) : null)),
        el('div', { class: 'text-right' }, el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, year + ' projected attrition'), el('div', { class: 'text-base font-black' }, pct(projected), el('span', { class: 'text-[10px] font-semibold ml-1', style: { color: 'var(--text-muted)' } }, 'seasonal pace')))),
        // Insights › (per Isaac, Oct 13) — beside the branch button (moved up a row, same day).
        el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
          title: 'Compare offices: who loses more, why, and when', onclick: (e) => { e.stopPropagation(); if (typeof openRetenInsights === 'function') openRetenInsights(); } }, 'Insights ›'),
        el('span', { class: 'inline-flex' }, retenBranchDropdown(retenGroundZero())),
        // Step 0 lives in the steps list now (per Isaac, Dec 28 2026: "a step 0 option that's turned off and we can turn it on");
        // while it is on, this tag says so even with the steps collapsed.
        retenInitialOnlyOn() ? el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' },
          title: 'Step 0 is ON: every subscription with a completed initial service is in the book and every cancel counts. Click to turn it off.',
          onclick: (e) => { e.stopPropagation(); retenToggleInitialOnly(); } }, 'Step 0 · Initial service only ✕') : null,
        whatIf && !retenInitialOnlyOn() ? el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: (e) => { e.stopPropagation(); state._retenWhatIf = null; mountApp(); } }, 'Reset to official') : null,
        // (Reconcile button removed from the Attrition Steps header — per Isaac, Dec 17 2026. openRetenReconcileModal / retenReconcile stay in the code.)
        infoBtn ? el('span', { class: 'inline-flex', onclick: (e) => e.stopPropagation() }, infoBtn) : null)));

  if (!open) return card;
  const C = _chain();
  const { s1o, s1, s2, popSet, rorOn, rorTimingOn, closedBy, rorCoded, rorByReason, sZ, sCb, s2r, s2t, noStartOn, stepNS, step1b, renLinked, renUnlinked, step1, byReason1, replOn, stepRp, stepZ, step2, svcOf, sentricon, soldThisYear, oneSvcAll, oneSvcKept, step2b, step3 } = C;
  const loadDrops = state._snapshotLoadDrops || null;
  let stepNo = 0;
  const next = () => ++stepNo;
  card.append(el('div', { class: 'px-5 pb-4' },
    // ── GROUND ZERO — every subscription in FieldRoutes, nothing removed.
    el('div', { class: 'flex items-center justify-between py-2 gap-3' },
      el('div', {}, el('div', { class: 'text-sm font-black' }, 'Everything in FieldRoutes'),
        el('div', { class: 'text-[11px] text-muted-' }, 'Every subscription in the synced snapshot, any status, any service type — the top of the funnel.'
          + (retenBranchesOff().size ? ' Offices out (🏢 dropdown above): ' + [...retenBranchesOff()].join(', ') + '.' : '')
          + (loadDrops && (loadDrops.phantom || loadDrops.dupes) ? ' The loader itself set aside ' + n(loadDrops.phantom) + ' phantom-office row' + (loadDrops.phantom === 1 ? '' : 's') + ' and ' + n(loadDrops.dupes) + ' duplicate' + (loadDrops.dupes === 1 ? '' : 's') + ' of the same subscription id (' + n(loadDrops.raw) + ' raw rows).' : ''))),
      clickable(el('div', { class: 'text-lg font-black tabular-nums' }, n(g0.length)), drill('Everything in FieldRoutes', g0, 'the whole snapshot'))),
    // Step 0 (per Isaac, Dec 28 2026): OFF by default; ON switches every step below except step 1 off for the session.
    el('div', { class: 'flex items-start gap-3 py-2 border-t border-', style: retenInitialOnlyOn() ? { background: 'rgba(223,100,58,.06)' } : {} },
      el('div', { class: 'h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0', style: { background: 'var(--card-2)', color: 'var(--text)', minWidth: '24px', padding: '0 4px' } }, '0'),
      el('div', { class: 'flex-1 min-w-0' },
        el('div', { class: 'text-sm font-semibold' }, 'Initial service only (the commission view)'),
        el('div', { class: 'text-[11px] text-muted-' }, 'Turn on to switch off every rule below except step 1: every subscription with a completed initial service is in the book and every cancel counts. Turn off to go back to what was set before. Saved rules don’t change.')),
      el('button', { class: 'rounded-full px-2 py-0.5 text-[10px] font-bold transition hover:brightness-95 shrink-0',
        style: retenInitialOnlyOn() ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card-2)', color: 'var(--text-muted)', border: '1px solid var(--border)' },
        title: retenInitialOnlyOn() ? 'On — click to turn it off' : 'Off — click to turn it on',
        onclick: (e) => { e.stopPropagation(); retenToggleInitialOnly(); } }, retenInitialOnlyOn() ? 'ON' : 'OFF')),
    ...scopeSteps.map(st => {
      const node = step(next(), st.title, st.detail, st.removed.length, st.locked ? null : st.key, null, st.removed, st.left);
      return node;
    }),
    // (one-time / retired / status steps now run in the locked scope chain above)
    step(next(), 'Remove combined subscriptions', 'Cancelled as “Combined Subscriptions” — merged into another plan on the account.', s2.length - sCb.length, 'popCombined', null, notIn(s2, sCb), sCb),
    (() => {
      // What is left here after combined are out is the list Isaac wants watched (Nov 19): subs that bill nothing and are
      // not a merge. The ACTIVE ones are the risk — a customer being serviced for free — so they get their own flag.
      const zero = notIn(sCb, sZ);
      const freeActive = zero.filter(r => !r.subscription_date_canceled && !/cancel|inactive|frozen/i.test(String(r.subscription_status || r.status || '')));
      const node = step(next(), 'Remove subs with no ARR', '$0 ARR and no per-visit charge — bills nothing. Combined plans are already out, so anything left here is either a data fix (ARR above $0) or a plan being serviced for nothing.', sCb.length - sZ.length, 'zero', null, zero, sZ);
      if (freeActive.length) node.children[1].append(el('button', {
        class: 'mt-1.5 rounded-lg px-2 py-0.5 text-[11px] font-bold', style: { background: 'rgba(220,38,38,.10)', color: '#DC2626', border: '1px solid rgba(220,38,38,.3)' },
        title: 'Active subscriptions with $0 ARR and no per-visit charge that were not combined into another plan — check each one is meant to be free (Sentricon add-on, house account) and fix the rest in FieldRoutes.',
        onclick: (e) => { e.stopPropagation(); openReportingDrillModal({ chartTitle: 'Attrition steps · active subs billing nothing', sliceLabel: n(freeActive.length) + ' active subscription' + (freeActive.length === 1 ? '' : 's') + ' · $0 ARR, not a combined plan — is anyone getting service for free?', rows: freeActive, formatValue: fmt.usd0 }); },
      }, '⚑ ' + n(freeActive.length) + ' active and billing nothing — check nobody is serviced for free'));
      return node;
    })(),
    (() => {
      // Coded "3 Day ROR" on an office-staff / technician sale (per Isaac, Oct 13):
      // those sales never get a rescission, so they stay in as real cancels — fix the reason in FieldRoutes.
      const badRor = rorOn ? sZ.filter(r => rorCoded(r) && !_rorCodedOk(r)) : [];
      const node = step(next(), 'Remove 3-day RORs coded in the CRM', 'Cancelled as “3 Day ROR” — rescinded before service.', sZ.length - s2r.length, 'popRor', null, notIn(sZ, s2r), s2r);
      if (badRor.length) node.children[1].append(el('button', {
        class: 'mt-1.5 rounded-lg px-2 py-0.5 text-[11px] font-bold', style: { background: 'rgba(220,38,38,.10)', color: '#DC2626', border: '1px solid rgba(220,38,38,.3)' },
        title: 'Coded “3 Day ROR” but sold by office staff or a technician — no rescission right, so these count as real cancels. Fix the reason in the CRM.',
        onclick: (e) => { e.stopPropagation(); openReportingDrillModal({ chartTitle: 'Attrition steps · ROR coded on a non-rep sale', sliceLabel: n(badRor.length) + ' subscription' + (badRor.length === 1 ? '' : 's') + ' · office staff / technician sales coded “3 Day ROR”', rows: badRor, formatValue: fmt.usd0 }); },
      }, '⚑ ' + n(badRor.length) + ' coded on 2026 office / tech sales — kept as cancels'));
      return node;
    })(),
    (() => {
      const removed = notIn(s2r, s2t);
      // RORs caught by TIMING whose reason isn't coded "3 Day ROR" — fix these in FieldRoutes.
      const miscoded = removed;
      const node = step('7a', 'Remove 3-day RORs caught by timing', 'Door-to-door cancels within 3 days of the sale, whatever the reason. Subs with 2+ completed appointments stay in.', s2r.length - s2t.length, rorOn ? 'popRorTiming' : null, rorOn ? null : 'needs the ROR step on', removed, s2t);
      if (miscoded.length) node.children[1].append(el('button', {
        class: 'mt-1.5 rounded-lg px-2 py-0.5 text-[11px] font-bold', style: { background: 'rgba(220,38,38,.10)', color: '#DC2626', border: '1px solid rgba(220,38,38,.3)' },
        title: 'Cancelled within 3 days of the sale but the reason in FieldRoutes is not “3 Day ROR” — open the list and correct them in the CRM',
        onclick: (e) => { e.stopPropagation(); openReportingDrillModal({ chartTitle: 'Attrition steps · RORs miscoded in the CRM', sliceLabel: n(miscoded.length) + ' subscription' + (miscoded.length === 1 ? '' : 's') + ' · cancelled within 3 days but reason ≠ “3 Day ROR”', rows: miscoded, formatValue: fmt.usd0 }); },
      }, '⚑ ' + n(miscoded.length) + ' miscoded — fix the reason in the CRM'));
      return node;
    })(),
    step(next(), 'Sold Not Started Cancellation Reasons with a Completed Service',   // renamed per Isaac, Nov 2
      'Cancelled as “Sold, Not Started” or “Initial Appointment Canceled.”', s2t.length - stepNS.length, 'popNoStart', null, notIn(s2t, stepNS), stepNS),
    (() => {
      const node = step(next(), 'Link renewals to the customer', 'A plan is folded into the customer’s newer plan — and counts as retained — when it was closed for a renewal reason, OR when the customer bought a Renewal-source plan after it (sold by 45 days after the close, still running at the close), whatever reason the old plan carries.' + (reasonList() ? ' Removed: ' + reasonList() + '.' : ''), step1b.length - step1.length, 'popRenew', null, notIn(step1b, step1), step1);
      if (renUnlinked.length) node.children[1].append(el('button', {
        class: 'mt-1.5 rounded-lg px-2 py-0.5 text-[11px] font-bold', style: { background: 'rgba(220,38,38,.10)', color: '#DC2626', border: '1px solid rgba(220,38,38,.3)' },
        title: 'Cancelled with a Renewal reason but the customer has no newer plan — counted as a real cancel. Fix the reason in the CRM if it was not a renewal.',
        onclick: (e) => { e.stopPropagation(); openReportingDrillModal({ chartTitle: 'Attrition steps · Renewal reason, no renewed plan', sliceLabel: n(renUnlinked.length) + ' subscription' + (renUnlinked.length === 1 ? '' : 's') + ' · no newer plan on the customer', rows: renUnlinked, formatValue: fmt.usd0 }); },
      }, '⚑ ' + n(renUnlinked.length) + ' with no renewed plan — kept as cancels'));
      // Renewals entered wrong (per Isaac, Oct 14 — same red flag as the miscoded RORs):
      // a Renewal-source plan whose old plan was closed with another reason, never
      // closed, or doesn't exist; and renewals sold under a non-Renewal source.
      const wrong = retenRenewalsEnteredWrong(g0);
      if (wrong.length) node.children[1].append(el('button', {
        class: 'mt-1.5 ml-1.5 rounded-lg px-2 py-0.5 text-[11px] font-bold', style: { background: 'rgba(220,38,38,.10)', color: '#DC2626', border: '1px solid rgba(220,38,38,.3)' },
        title: 'Renewals entered wrong in FieldRoutes — the Flag column on each row says what to fix',
        onclick: (e) => { e.stopPropagation(); openReportingDrillModal({ chartTitle: 'Attrition steps · Renewals entered wrong in the CRM', sliceLabel: n(wrong.length) + ' subscription' + (wrong.length === 1 ? '' : 's') + ' · the Flag column says what to fix', rows: wrong, formatValue: fmt.usd0 }); },
      }, '⚑ ' + n(wrong.length) + ' renewals entered wrong — fix in the CRM'));
      return node;
    })(),
    step(next(), 'Accounts cancelled and reactivated within 30 days',   // renamed per Isaac, Nov 2
      'Cancelled, but the customer bought another plan within 30 days — counted as retained.', step1.length - stepRp.length, 'popReplaced', null, notIn(step1, stepRp), stepRp),
    // Step 12 — Take and pay, ON by default (per Isaac, Nov 2; replaced "Keep timing-RORs with 2+ completed appointments", whose
    // exemption still applies inside step 10 so the official book is unchanged).
    (() => {
      // Who this step takes out (per Isaac, Nov 24): still-active customers who are simply new, vs customers who had one
      // service and were lost. The second group is the "serviced once, then lost" number — it appears nowhere else on the tab.
      const out = notIn(stepZ, step2), lostOne = out.filter(r => !!r.subscription_date_canceled), stillOn = out.length - lostOne.length;
      const rs = new Map(); lostOne.forEach(r => { const k = String(reportingCancelReasonOf(r) || '').trim() || 'No reason logged'; rs.set(k, (rs.get(k) || 0) + 1); });
      const top = [...rs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + ' ' + n(v)).join(' \u00b7 ');
      const node = step(next(), 'Take and pay: only customers with 2+ services', 'Only customers with 2+ completed services, counted across all their plans.'
        + (out.length ? ' Of the ' + n(out.length) + ' removed: ' + n(stillOn) + ' are still active (one service so far) and ' + n(lostOne.length) + ' were serviced once, then lost' + (top ? ' (' + top + ')' : '') + '.' : ''), stepZ.length - step2.length, 'takePay', null, out, step2);
      if (lostOne.length) node.children[1].append(el('button', { class: 'mt-1.5 rounded-lg px-2 py-0.5 text-[11px] font-bold', style: { background: 'var(--card-2)', color: 'var(--text)', border: '1px solid var(--border-2)' },
        onclick: (e) => { e.stopPropagation(); openReportingDrillModal({ chartTitle: 'Attrition steps \u00b7 serviced once, then lost', sliceLabel: n(lostOne.length) + ' subscriptions \u00b7 removed by take and pay, cancelled', rows: lostOne, formatValue: fmt.usd0 }); } }, n(lostOne.length) + ' serviced once, then lost \u2192'));
      return node;
    })(),
    // (The one-visit steps — prior-year never-2nd-treatment, the Sentricon exemption,
    // and this-year frozen-after-one — were retired per Isaac, Oct 13: cancelling
    // after the initial is real churn.)
    total('Retention book', n(book.length), 'Subscriptions the rest of this tab counts', book),
    // Tie-out (per Isaac, Oct 14 — "every account down to the book is accounted
    // for"): everything in FieldRoutes minus what the steps above removed must
    // equal the book. Anything that fell out without a step shows here in red.
    (() => {
      const key = (r) => String(r.subscription_id) + '|' + String(r.customer_id);
      const removedLists = [...scopeSteps.map(st => st.removed), notIn(s2, sCb), notIn(sCb, sZ), notIn(sZ, s2r), notIn(s2r, s2t), notIn(s2t, stepNS), notIn(step1b, step1), notIn(step1, stepRp), notIn(stepZ, step2)];
      const gone = new Set(); let removedN = 0;
      for (const L of removedLists) for (const r of L) { const k = key(r); if (!gone.has(k)) { gone.add(k); removedN++; } }
      const inBook = new Set(book.map(key));
      const ground = new Set(g0.map(key));
      const unaccounted = g0.filter(r => !inBook.has(key(r)) && !gone.has(key(r)));
      const extra = book.filter(r => !ground.has(key(r)));
      const ok = !unaccounted.length && !extra.length;
      const msg = ok
        ? '✓ Ties out: ' + n(g0.length) + ' in FieldRoutes − ' + n(removedN) + ' removed by the steps above = ' + n(book.length) + ' in the book.'
        : '⚑ Does not tie out: ' + n(g0.length) + ' in FieldRoutes − ' + n(removedN) + ' removed by the steps = ' + n(g0.length - removedN) + ', but the book has ' + n(book.length) + '.'
          + (unaccounted.length ? ' ' + n(unaccounted.length) + ' subscription' + (unaccounted.length === 1 ? '' : 's') + ' left the book without a step — click to see them.' : '')
          + (extra.length ? ' ' + n(extra.length) + ' in the book are not in FieldRoutes.' : '');
      const node = el('div', { class: 'text-[11px] font-semibold py-1.5', style: { color: ok ? '#5F6C5B' : '#DC2626' } }, msg);
      if (unaccounted.length) clickable(node, drill('Left the book without a step', unaccounted, 'not removed by any step above'));
      return node;
    })(),
    retenPolicyBridgeBlock(pop),
    // ── 9 · Excluded cancel reasons — configured RIGHT HERE (per Isaac) so
    // the card shows exactly what counts. A checked reason means a sub that
    // cancelled for it stays in the book as RETAINED (not a lost customer).
    (() => {
      const model = reportingCancelReasonModel();
      const cancelled = book.filter(r => r.subscription_date_canceled);
      const byKey = new Map(); cancelled.forEach(r => { const k = _normCancelReason(reportingCancelReasonOf(r)); byKey.set(k, (byKey.get(k) || []).concat([r])); });
      const neutralised = cancelled.filter(r => excl.has(_normCancelReason(reportingCancelReasonOf(r))) && !reportingCancelCountsByReason(r));   // a ticked Renewal reason with no later plan still counts (per Isaac)
      const rowsFor = model.list.filter(g => (byKey.get(g.key) || []).length || model.excludedSet.has(g.key));
      const listEl = el('div', { class: 'grid gap-x-4 gap-y-1 mt-2', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' } },
        ...rowsFor.map(g => {
          const rs = byKey.get(g.key) || [];
          const isEx = model.excludedSet.has(g.key);
          const cb = el('input', { type: 'checkbox', checked: excl.has(g.key), style: { accentColor: 'var(--accent)' }, onclick: (e) => e.stopPropagation(), onchange: (e) => {
            // Slicer, not a setting: overrides live in state._retenWhatIf.reasons for this session only.
            const nw = { ...(state._retenWhatIf || {}) }; const rs = { ...(nw.reasons || {}) };
            if (e.target.checked === model.excludedSet.has(g.key)) delete rs[g.key]; else rs[g.key] = e.target.checked;
            nw.reasons = rs; state._retenWhatIf = nw; mountApp(); } });
          cb.checked = excl.has(g.key); cb.defaultChecked = cb.checked;   // property AND default — a re-serialised node keeps only one of them
          const nowEx = excl.has(g.key);
          if (nowEx) cb.style.accentColor = '#DC2626';
          // Red = being removed from churn (treated as retained); grey = counts as churn.
          return el('label', { class: 'flex items-center gap-2 text-[11px] cursor-pointer rounded px-1' + (nowEx ? ' font-semibold' : ''), style: nowEx ? { color: '#DC2626', background: 'rgba(220,38,38,.06)' } : { color: 'var(--text-muted)' }, onclick: (e) => e.stopPropagation() },
            cb, el('span', { class: 'flex-1 truncate' + (rs.length ? ' cursor-pointer hover:underline' : ''), title: g.display + (nowEx ? ' · not counted as churn' : ' · counts as churn') + (nowEx !== isEx ? ' · differs from the saved setting' : '') + (rs.length ? ' · click for the accounts' : ''),
              // The reason name opens the accounts (per Isaac, Oct 13); the box still ticks it.
              onclick: rs.length ? (e) => { e.preventDefault(); e.stopPropagation(); openReportingDrillModal({ chartTitle: 'Attrition steps · ' + g.display, sliceLabel: n(rs.length) + ' subscription' + (rs.length === 1 ? '' : 's') + ' cancelled for this reason' + (nowEx ? ' · not counted as churn' : ' · counted as churn'), rows: rs, formatValue: fmt.usd0 }); } : null }, g.display, nowEx !== isEx ? el('span', { style: { color: 'var(--accent)' } }, ' *') : null),
            clickable(el('span', { class: 'tabular-nums' }, n(rs.length)), rs.length ? drill(g.display, rs, 'cancelled for this reason') : null));
        }));
      // Sits AFTER the Retention book on purpose: it does not shrink the
      // book — these subs stay in it as retained — it takes them out of the
      // CHURN count. The number is labelled so it can't read as a book step.
      const node = step(next(), 'Don\u2019t count these cancel reasons', 'Ticked reasons count as retained, not churn (the book stays at ' + n(book.length) + '). Saved list: Configurations → Cancellation reasons.', neutralised.length, 'exclReasons', n(neutralised.length) + ' cancels moved from churn to retained', neutralised, null, neutralised);
      node.children[1].append(listEl);
      return node;
    })(),
    // (Attrition + pacing tiles retired per Isaac, Sep 2026 — the bar at the top carries YTD / projected / trailing 12.)
    null));
  return card;
}

const _startCohortPre = new WeakMap();   // book array → per-row horizon / cancel times (startCohortCard)
function reportingWaterfall() {
  const gate = reportingDataGate();
  if (gate) return gate;
  // Retention hosts three sections now (per Isaac): the retention analytics
  // suite, Customer Health (churn defense), and Next Best Service (attach).
  // Sep 23 (per Isaac): Retention is the whole tab — Renewals and Customer
  // Health moved to the Loyalty group; Contract Length is folded in below.
  state._retenSection = 'retention';
  const scope = reportingScope();
  // Office + Metrics filters retired (per Isaac, Sep 2026): the branch pick
  // on Attrition Steps is the office scope now, Contract Length and Rep are
  // their own tables below, and Accounts / ARR is a toggle on the waterfall.
  const office = 'all', compareOffice = 'all', inCompare = false;
  const officeLabel = scope.officeLabel;
  const mode = state._rtWaterfallArr ? 'arv' : 'subscription';
  // Time range only matters for Contract Length / Rep (it scopes which subs
  // qualify); the cohort modes are inherently all-time. Compare offices is
  // a Waterfall-only tool — side-by-side retention matrices.
  // (Standalone filter bar retired — Office + Compare live on the matrix
  // card itself now, the methodology ⓘ rides the Group-rows-by bar, and
  // Contract/Rep keep a compact time-range select there too.)
  // Cohort modes are all-time BY DEFINITION — and their time-range picker is
  // hidden, so a range set on another tab must not silently shrink them.
  // Contract/Rep modes keep the visible, user-controlled range.
  // ALL modes are all-time (per Isaac: "cohorts are by year — that's how we
  // look at them"). The shared Time-range picker no longer applies here; it
  // was collapsing Contract Length to one column when another tab sat on YTD.
  // Populations walk down from EVERYTHING in FieldRoutes (per Isaac) through
  // the scope steps — so a step switched off on the Attrition Steps card
  // changes every card on this tab, not just the walkthrough.
  const groundA = _retenOfficeSlice(office);
  const groundB = inCompare ? _retenOfficeSlice(compareOffice) : null;
  const popA = retenScopeSteps(groundA).out;
  const popB = inCompare ? retenScopeSteps(groundB).out : null;
  if (!state.reportingWaterfallCohort) state.reportingWaterfallCohort = 'all';
  const cohortSel = (mode === 'contract' || mode === 'rep') ? state.reportingWaterfallCohort : 'all';
  // The #/Attrition-% toggle is retired — cells show the count AND the
  // %-of-cohort together, with the step attrition rate on hover.

  const modes = [
    ['subscription',    'Subscription'],
    ['arv',             'ARR'],
    ['contract',        'Contract Length'],
    ['rep',             'Rep'],
  ];

  _profMark('ret:scope');
  const waterfallA = buildReportingWaterfall(popA, mode, cohortSel);
  _profMark('ret:waterfall');
  const waterfallB = inCompare ? buildReportingWaterfall(popB, mode, cohortSel) : null;

  const _methodologyInfo = (typeof reportingMethodologyInfoBtn === 'function') ? reportingMethodologyInfoBtn() : null;
  // (Office / Metrics bar retired — see above.)

  // Cell color = retention % vs cohort total. Green → red gradient.
  // For Subscription/ARV (cohort) we compare each cell to that row's
  // total; for Contract Length / Rep modes the row total isn't a true
  // starting cohort, so we compare to the row's max cell instead.
  const cellColor = (rowDef, value) => {
    if (!value) return 'transparent';   // blank cell (e.g. before the cohort existed) → white, not red
    const baseline = (mode === 'subscription' || mode === 'arv' || cohortSel !== 'all')
      ? rowDef.total
      : Math.max(...Object.values(rowDef.byYear));
    if (!baseline) return 'transparent';
    const pct = value / baseline;
    const hue = Math.max(0, Math.min(120, pct * 120));
    return `hsl(${hue}, 70%, 88%)`;
  };

  const fmtCell = (v, isTotal) => {
    if (mode === 'arv') return v > 0 ? '$' + Math.round(v).toLocaleString() : (isTotal ? '$0' : '');
    return v > 0 ? v.toLocaleString() : (isTotal ? '0' : '');
  };

  const renderMatrix = (data, sideLabel) => {
    // (empty-data handling moved below the header so the Office/Compare
    // controls never vanish — an empty office must still offer the exit)
    const rowLabel = (id) => {
      if (mode === 'subscription' || mode === 'arv') return String(id);
      if (mode === 'contract') return id === 'other' ? 'Other' : id + ' mo';
      return id; // rep name
    };
    const _isB = sideLabel === '__B__';
    const _officeSel = el('select', {
      class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer',
      style: { borderColor: 'var(--border-2)', background: 'var(--card)', minWidth: '150px' },
      onchange: (e) => { state[_isB ? 'reportingCompareOffice' : 'reportingOffice'] = e.target.value; mountApp(); },
    },
      el('option', { value: 'all', selected: (_isB ? compareOffice : office) === 'all' }, 'All Offices'),
      ...scope.offices.map(o => el('option', { value: o, selected: (_isB ? compareOffice : office) === o }, o)));
    const _cmpBtn = el('button', {
      class: 'rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition hover:brightness-95',
      style: inCompare
        ? { background: 'var(--card-2)', color: 'var(--text)', border: '1px solid var(--border)' }
        : { background: 'var(--accent)', color: 'var(--accent-text)' },
      onclick: () => {
        state.reportingCompareMode = !inCompare;
        if (!inCompare && state.reportingCompareOffice === office) {
          state.reportingCompareOffice = scope.offices.find(o => o !== office) || 'all';
        }
        mountApp();
      },
    }, inCompare ? '✕ Exit compare' : 'Compare');
    return el('div', { class: 'card overflow-hidden flex flex-col' },
      el('div', { class: 'px-3 py-2 flex items-center gap-2 flex-wrap', style: { borderBottom: '1px solid var(--border)' } },
        _isB && el('span', { class: 'text-[10px] uppercase tracking-widest font-black', style: { color: 'var(--accent)' } }, 'vs'),
        _officeSel,
        !_isB && _cmpBtn),
      data.rowDefs.length === 0
        ? el('div', { class: 'p-8 text-center text-sm text-muted-' }, 'No data for this mode.')
        : el('div', { class: 'overflow-auto' },
        el('table', { class: 'w-full text-xs tabular-nums' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } },
            el('tr', {},
              el('th', { class: 'text-left px-3 py-2 font-semibold sticky left-0', style: { background: 'var(--card-2)' } },
                mode === 'subscription' || mode === 'arv' ? 'Cohort Year' :
                mode === 'contract' ? 'Contract Length' : 'Rep'),
              el('th', { class: 'text-left px-2 py-2 font-semibold' }, mode === 'arv' ? 'Total ARR' : 'Total'),
              ...data.years.map(y => el('th', { class: 'text-left px-2 py-2 font-semibold' }, String(y))),
            ),
          ),
          el('tbody', {},
            ...data.rowDefs.map(row => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
              el('td', { class: 'text-left px-3 py-2 font-semibold sticky left-0', style: { background: 'var(--card)' } }, rowLabel(row.id)),
              el('td', { class: 'text-left px-2 py-2 font-bold' }, fmtCell(row.total, true)),
              ...data.years.map(y => {
                const v = row.byYear[y] || 0;
                // Count AND % together (the old toggle is gone): the small %
                // is the cell ÷ the row's all-time total — on cohort views
                // that's "share of the cohort still active"; on Contract/Rep
                // book views it's "share of everything this row ever had
                // still active at that year-end". Hover = step attrition.
                const cohortBase = row.total;
                // The inline % is the STEP ATTRITION vs the prior year-end
                // (per Isaac — "attrition on the BOY cohort"); the share of
                // the cohort still active moved into the hover.
                let stepTitle = '';
                let stepPct = null;
                if (cohortBase && (mode === 'subscription' || mode === 'arv' || cohortSel !== 'all')) {
                  const firstYear = (mode === 'subscription' || mode === 'arv') ? Number(row.id) : Number(cohortSel);
                  if (y >= firstYear) {
                    const prev = y === firstYear ? row.total : (row.byYear[y - 1] || 0);
                    if (prev) {
                      stepPct = (1 - v / prev) * 100;
                      stepTitle = stepPct.toFixed(1) + '% attrition vs prior year — ' + fmtCell(v) + ' of ' + fmtCell(prev) + ' retained'
                        + (v > 0 ? ' · ' + Math.round(v / cohortBase * 100) + '% of the original cohort still active' : '');
                    }
                  }
                }
                const _bg = cellColor(row, v);
                return el('td', {
                  class: 'text-left px-2 py-2 tabular-nums',
                  style: _bg === 'transparent' ? {} : { background: _bg, color: '#323230', fontWeight: '600' },
                  title: stepTitle,
                }, fmtCell(v),
                  stepPct != null && v > 0
                    ? el('span', { style: { fontSize: '9px', marginLeft: '4px', fontWeight: '700', color: stepPct > 0 ? '#DC2626' : '#DF643A', opacity: '.85' } },
                        (stepPct >= 0 ? '−' : '+') + Math.abs(stepPct).toFixed(1) + '%')
                    : (cohortBase > 0 && v > 0) ? el('span', { style: { fontSize: '9px', opacity: '.65', marginLeft: '4px' } }, Math.round(v / cohortBase * 100) + '%') : null);
              }),
            )),
            // ── TOTAL row ──
            // Counts view: column sums (whole-book survivors per year-end).
            // Rate view: WEIGHTED attrition per year — 1 − Σ survivors ÷
            // Σ prior-year survivors across every cohort active that year,
            // so big cohorts pull the blend exactly by their size.
            (() => {
              const cells = data.years.map(y => {
                const sum = data.rowDefs.reduce((a, row) => a + (row.byYear[y] || 0), 0);
                return el('td', { class: 'text-left px-2 py-2 font-bold' }, fmtCell(sum, true));
              });
              const grandTotal = data.rowDefs.reduce((a, row) => a + (row.total || 0), 0);
              const lastY = data.years[data.years.length - 1];
              const surviving = data.rowDefs.reduce((a, row) => a + (row.byYear[lastY] || 0), 0);
              const totalCell = el('td', {
                class: 'text-left px-2 py-2 font-bold',
                title: grandTotal > 0 ? 'Lifetime: ' + fmtCell(surviving) + ' of ' + fmtCell(grandTotal) + ' still active (' + Math.round(surviving / grandTotal * 100) + '%)' : '',
              }, fmtCell(grandTotal, true));
              return el('tr', { class: 'border-t-2', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } },
                el('td', { class: 'text-left px-3 py-2 font-black sticky left-0', style: { background: 'var(--card-2)' } }, 'TOTAL'),
                totalCell,
                ...cells);
            })(),
          ),
        ),
      ),
    );
  };

  // Blended Attrition (workbook: B.O.Y. survivors of existing cohorts vs
  // the same subs at E.O.Y. — new sales during the year never enter).
  const money0 = (v) => '$' + Math.round(v || 0).toLocaleString();
  // ── Attrition drill — click a year: WHO left and WHY. Same population,
  // same effective-cancel rules as the table itself, so counts reconcile. ──
  // Shared prep — recurring + serviced subs with the EFFECTIVE cancel date
  // (excluded reasons / 3-day ROR don't count), identical to the waterfall.
  // The retention book is a semantic-layer entity now (src/69-semantic.js) — one definition, shared by every card.
  const _retenEff = semRetentionBook;
  const MONTHS_S = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Period-aware drill: a YEAR (blended table rows) or a single MONTH
  // (seasonality cells). Same book/churn construction either way.
  const openAttritionDrill = (pop, year, month) => {
    const rows = _retenEff(pop);
    const pad2 = (n) => String(n).padStart(2, '0');
    const periodStart = month ? year + '-' + pad2(month) + '-01' : year + '-01-01';
    const inPeriod = (iso) => month ? String(iso).slice(0, 7) === year + '-' + pad2(month) : String(iso).slice(0, 4) === String(year);
    const periodLabel = month ? MONTHS_S[month - 1] + ' ' + year : String(year);
    const prevLabel = month ? MONTHS_S[month - 1] + ' ' + (year - 1) : String(year - 1);
    const boyRows = rows.filter(r => r.initial_service < periodStart && (!r._effCancel || r._effCancel >= periodStart));
    const attr = boyRows.filter(r => r._effCancel && inPeriod(r._effCancel));
    const excluded = boyRows.filter(r => !r._effCancel && r.subscription_date_canceled && inPeriod(r.subscription_date_canceled));
    const arrOf = (rs) => rs.reduce((a, r) => a + (Number(r.annual_recurring_value) || 0), 0);
    const lifeMonths = (r) => {
      const a = new Date(r.initial_service + 'T00:00'), b = new Date(String(r._effCancel || r.subscription_date_canceled) + 'T00:00');
      return (isNaN(a) || isNaN(b)) ? null : Math.max(0, (b - a) / 2629800000);
    };
    const groupBy2 = (rs, keyFn) => {
      const m = new Map();
      rs.forEach(r => { const k = keyFn(r) || '—'; let g = m.get(k); if (!g) { g = []; m.set(k, g); } g.push(r); });
      return [...m.entries()].map(([k, g]) => ({ key: k, n: g.length, arr: arrOf(g), lives: g.map(lifeMonths).filter(v => v != null) }))
        .sort((a, b) => b.n - a.n);
    };
    const byReason  = groupBy2(attr, r => reportingCancelReasonOf(r));
    // Prior-period comparison — same construction one year back (same month
    // for month drills), so each reason shows whether its BITE of the book
    // is improving or worsening.
    const prevStart = month ? (year - 1) + '-' + pad2(month) + '-01' : (year - 1) + '-01-01';
    const inPrev = (iso) => month ? String(iso).slice(0, 7) === (year - 1) + '-' + pad2(month) : String(iso).slice(0, 4) === String(year - 1);
    const boyPrev = rows.filter(r => r.initial_service < prevStart && (!r._effCancel || r._effCancel >= prevStart));
    const attrPrev = boyPrev.filter(r => r._effCancel && inPrev(r._effCancel));
    const prevPtsByReason = new Map(groupBy2(attrPrev, r => reportingCancelReasonOf(r))
      .map(g => [g.key, boyPrev.length ? g.n / boyPrev.length * 100 : 0]));
    const byService = groupBy2(attr, r => r.subscription).slice(0, 6);
    const byOffice  = groupBy2(attr, r => r.office_name).slice(0, 6);
    const lives = attr.map(lifeMonths).filter(v => v != null).sort((a, b) => a - b);
    const median = lives.length ? lives[Math.floor(lives.length / 2)] : 0;
    const under12 = lives.length ? lives.filter(v => v < 12).length / lives.length : 0;
    const rate = boyRows.length ? attr.length / boyRows.length : 0;
    // Early losses — acquired AND lost inside this period. A PE analyst
    // wants this visible next to (never inside) the churn rate: it's the
    // sales-quality bridge between our BoY churn and a BI tool's raw
    // "total ARR lost" number.

    const overlay = el('div', { class: 'modal-overlay' });
    const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
    document.addEventListener('keydown', _escClose);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
    // Stat tiles drill to their accounts (per Isaac, Sep 2026).
    const stat = (label, val, sub, drillRows) => el('div', { class: 'flex-1 px-3 py-2 rounded-xl' + (drillRows && drillRows.length ? ' cursor-pointer transition hover:brightness-95' : ''), style: { background: 'var(--card-2)', minWidth: '110px' },
      title: drillRows && drillRows.length ? 'Click for the accounts' : '',
      onclick: drillRows && drillRows.length ? () => openReportingDrillModal({ chartTitle: periodLabel + ' attrition · ' + label, sliceLabel: fmt.int(drillRows.length) + ' accounts · ' + money0(arrOf(drillRows)) + ' ARR', rows: drillRows, formatValue: (v) => fmt.usd0(v) }) : undefined },
      el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, label),
      el('div', { class: 'text-lg font-black tabular-nums' }, val),
      sub && el('div', { class: 'text-[10px] tabular-nums', style: { color: 'var(--text-muted)' } }, sub));
    const maxN = byReason.length ? byReason[0].n : 1;
    const reasonRow = (g) => {
      const avgLife = g.lives.length ? g.lives.reduce((a, b) => a + b, 0) / g.lives.length : null;
      return el('div', { class: 'py-2 border-t border-' },
        el('div', { class: 'flex items-center justify-between gap-2 text-xs' },
          el('span', { class: 'font-semibold truncate' }, g.key),
          el('span', { class: 'tabular-nums whitespace-nowrap', style: { color: 'var(--text-muted)' } },
            fmt.int(g.n) + ' · ' + (attr.length ? (g.n / attr.length * 100).toFixed(1) : '0') + '% of churn · '
            + (boyRows.length ? (g.n / boyRows.length * 100).toFixed(2) : '0') + ' pts of rate')),
        el('div', { class: 'mt-1 rounded-full overflow-hidden', style: { height: '5px', background: 'var(--card-2)' } },
          el('div', { style: { width: Math.max(2, g.n / maxN * 100) + '%', height: '100%', background: '#DC2626', opacity: '.75' } })),
        el('div', { class: 'mt-0.5 text-[10px] tabular-nums flex items-center gap-2 flex-wrap', style: { color: 'var(--text-subtle)' } },
          el('span', {}, money0(g.arr) + ' ARR lost' + (avgLife != null ? ' · avg lifetime ' + avgLife.toFixed(1) + ' mo' : '')),
          // YoY: this reason's contribution to the attrition RATE (pts of
          // BOY book) vs last year — normalized, so book growth can't hide
          // a worsening reason. Red = biting harder, green = improving.
          (() => {
            if (!boyPrev.length) return null;
            const nowPts = boyRows.length ? g.n / boyRows.length * 100 : 0;
            const prevPts = prevPtsByReason.get(g.key);
            if (prevPts == null) return el('span', { class: 'font-bold', style: { color: '#A9441F' } }, 'new vs ' + prevLabel);
            const d = nowPts - prevPts;
            if (Math.abs(d) < 0.005) return el('span', { class: 'font-bold' }, 'flat vs ' + prevLabel);
            return el('span', { class: 'font-bold', style: { color: d > 0 ? '#DC2626' : '#DF643A' } },
              (d > 0 ? '▲ +' : '▼ −') + Math.abs(d).toFixed(2) + ' pts vs ' + prevLabel);
          })()));
    };
    const miniTable = (title, groups) => el('div', { class: 'flex-1 min-w-[220px]' },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-bold mb-1', style: { color: 'var(--text-subtle)' } }, title),
      ...groups.map(g => el('div', { class: 'flex items-center justify-between text-[11px] py-1 border-t border-' },
        el('span', { class: 'truncate' }, g.key),
        el('span', { class: 'tabular-nums whitespace-nowrap', style: { color: 'var(--text-muted)' } },
          fmt.int(g.n) + ' · ' + (attr.length ? (g.n / attr.length * 100).toFixed(0) : '0') + '%'))));
    // ⬇ Reconciliation export — EVERY sub with a cancel date in this period,
    // flagged counted / not-counted-and-why. Built to line up row-by-row
    // against an external BI's churn widget (RevHawk) via Customer ID.
    const exportPeriodCsv = () => {
      const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const countedIds = new Set(attr);
      const L = [['Customer ID', 'Subscription', 'Office', 'State', 'Cancellation Reason', 'Initial Service', 'Date Canceled', 'Effective Cancel', 'ARV', 'Counted As Churn', 'Why Not'].map(esc).join(',')];
      let n = 0;
      rows.forEach(r => {
        const rawCxl = r.subscription_date_canceled;
        const eff = r._effCancel;
        const inP = (eff && inPeriod(eff)) || (rawCxl && inPeriod(rawCxl));
        if (!inP) return;
        let counted = countedIds.has(r), why = '';
        if (!counted) {
          if (!eff) why = 'reason excluded from attrition (or ROR)';
          else if (r.initial_service >= periodStart) why = 'started inside the period (not in the BoY book)';
          else if (eff && !inPeriod(eff) && rawCxl && inPeriod(rawCxl)) why = 'effective cancel falls in a different period';
          else why = 'outside this drill\u2019s population';
        }
        n++;
        L.push([r.customer_id, r.subscription, r.office_name, r.state, reportingCancelReasonOf(r), r.initial_service, rawCxl || '', eff || '', Math.round(Number(r.annual_recurring_value) || 0), counted ? 'YES' : 'no', why].map(esc).join(','));
      });
      if (!n) return toast('No cancels found in ' + periodLabel, 'warn');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + L.join('\n')], { type: 'text/csv' }));
      a.download = ('churn-reconciliation-' + periodLabel).replace(/\s+/g, '-').toLowerCase() + '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
    const card = el('div', { class: 'card w-full max-w-2xl my-8 overflow-hidden flex flex-col', style: { maxHeight: 'calc(100vh - 64px)' } },
      el('div', { class: 'flex items-start justify-between gap-3 p-4 pb-2' },
        el('div', {},
          el('h2', { class: 'card-h' }, periodLabel + ' Attrition — who left and why')),
        el('div', { class: 'flex items-center gap-2' },
          el('button', {
            class: 'rounded-lg border px-2.5 py-1.5 text-[10px] font-bold cursor-pointer transition hover:brightness-95 whitespace-nowrap',
            style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
            title: 'CSV of EVERY cancel dated in this period — counted or not, with the reason it was excluded. XLOOKUP it against RevHawk / the CRM by Customer ID.',
            onclick: exportPeriodCsv,
          }, '⬇ Reconcile CSV'),
          el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' }, onclick: () => overlay.remove() }, '×'))),
      el('div', { class: 'px-4 pb-4 overflow-y-auto' },
        el('div', { class: 'flex gap-2 flex-wrap mb-3' },
          // Book at the START of the period (BOM for a month, BOY for a year)
          // and at its END — EOM/EOY, or MTD/YTD while the period is still
          // running (per Isaac, Sep 24; replaces Median lifetime).
          (() => {
            const _todayIso = new Date().toISOString().slice(0, 10);
            const periodEndExcl = month ? (month === 12 ? (year + 1) + '-01-01' : year + '-' + pad2(month + 1) + '-01') : (year + 1) + '-01-01';
            const running = periodEndExcl > _todayIso;
            const endRows = rows.filter(r => r.initial_service < periodEndExcl && (!r._effCancel || r._effCancel >= periodEndExcl));
            const startLbl = month ? 'B.O.M. book' : 'B.O.Y. book';
            const endLbl = running ? (month ? 'M.T.D. book' : 'Y.T.D. book') : (month ? 'E.O.M. book' : 'E.O.Y. book');
            const net = endRows.length - boyRows.length;
            return [
              stat(startLbl, fmt.int(boyRows.length), null, boyRows),
              stat('Churned', fmt.int(attr.length), (rate * 100).toFixed(2) + '% attrition', attr),
              stat('ARR lost', money0(arrOf(attr)), null, [...attr].sort((a, b) => (Number(b.annual_recurring_value) || 0) - (Number(a.annual_recurring_value) || 0))),
              stat(endLbl, fmt.int(endRows.length), (net >= 0 ? '+' : '\u2212') + fmt.int(Math.abs(net)) + ' net vs start' + (running ? ' · so far' : ''), endRows),
            ];
          })(),
          ),   // (Early losses tile retired per Isaac, Sep 24)
        el('div', { class: 'text-[10px] uppercase tracking-widest font-bold mb-1', style: { color: 'var(--text-subtle)' } }, 'By cancellation reason'),
        // Donut (per Isaac, Sep 2026) — replaces the bar list. Legend rows
        // and slices both drill to the accounts behind that reason.
        (() => {
          if (!byReason.length) return el('div', { class: 'text-xs py-4 text-center', style: { color: 'var(--text-muted)' } }, 'No counted cancels in ' + periodLabel + '.');
          const PAL = (typeof REPORTING_PALETTE !== 'undefined' && REPORTING_PALETTE.length) ? REPORTING_PALETTE : ['#DF643A', '#2F4F4F', '#A9441F', '#5F6C5B', '#DC2626', '#C9B79C', '#8B5E3C', '#6B8E9F'];
          const colorOf = (i) => PAL[i % PAL.length];
          const rowsOf = (key) => attr.filter(r => (reportingCancelReasonOf(r) || '—') === key);
          const drillReason = (g) => openReportingDrillModal({ chartTitle: periodLabel + ' attrition · ' + g.key, sliceLabel: fmt.int(g.n) + ' accounts · ' + money0(g.arr) + ' ARR lost', rows: rowsOf(g.key), formatValue: (v) => fmt.usd0(v) });
          const cid = 'attrReasonPie_' + Math.random().toString(36).slice(2, 8);
          const cvs = el('canvas', { id: cid });
          setTimeout(() => {
            if (typeof Chart === 'undefined' || !document.getElementById(cid)) return;
            new Chart(cvs.getContext('2d'), {
              type: 'doughnut',
              data: { labels: byReason.map(g => g.key), datasets: [{ data: byReason.map(g => g.n), backgroundColor: byReason.map((_, i) => colorOf(i)), borderWidth: 1, borderColor: state.theme === 'dark' ? '#0A0B0D' : '#FFFFFF' }] },
              options: { responsive: true, maintainAspectRatio: false, cutout: '58%',
                onClick: (evt, els) => { if (els && els.length) drillReason(byReason[els[0].index]); },
                plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ' ' + fmt.int(c.parsed) + ' · ' + (attr.length ? (c.parsed / attr.length * 100).toFixed(1) : '0') + '% of churn' } } } },
            });
          }, 30);
          const legendRow = (g, i) => { const avgLife = g.lives.length ? g.lives.reduce((a, b) => a + b, 0) / g.lives.length : null; return el('div', {
            class: 'flex items-center gap-2 py-1 text-xs cursor-pointer transition hover:brightness-95 border-t border-', title: 'Click for the accounts', onclick: () => drillReason(g) },
            el('span', { class: 'shrink-0', style: { width: '10px', height: '10px', background: colorOf(i), borderRadius: '2px' } }),
            el('span', { class: 'font-semibold truncate flex-1' }, g.key),
            el('span', { class: 'tabular-nums whitespace-nowrap text-[11px]', style: { color: 'var(--text-muted)' } }, fmt.int(g.n) + ' · ' + (attr.length ? (g.n / attr.length * 100).toFixed(1) : '0') + '%'),
            el('span', { class: 'tabular-nums whitespace-nowrap text-[10px] hidden sm:inline', style: { color: 'var(--text-subtle)' } }, money0(g.arr) + (avgLife != null ? ' · ' + avgLife.toFixed(1) + ' mo' : ''))); };
          return el('div', { class: 'flex flex-col sm:flex-row gap-4 items-center sm:items-start' },
            el('div', { class: 'shrink-0', style: { position: 'relative', width: '220px', height: '220px' } }, cvs),
            el('div', { class: 'flex-1 min-w-0 w-full' }, ...byReason.map(legendRow)));
        })(),
        el('div', { class: 'flex gap-5 flex-wrap mt-4' },
          miniTable('Top services', byService),
          miniTable('Top offices', byOffice)),
        excluded.length > 0 && el('div', { class: 'mt-4 text-[11px] px-3 py-2 rounded-lg', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } },
          '+ ' + fmt.int(excluded.length) + ' cancel(s) in ' + periodLabel + ' did NOT count as churn (config-excluded reasons or 3-day ROR): '
          + groupBy2(excluded, r => reportingCancelReasonOf(r)).slice(0, 5).map(g => g.key + ' ×' + g.n).join(' · ')),
      ));
    overlay.append(card);
    document.body.append(overlay);
  };
  // ── Cohort waterfall (Isaac's sheet): rows = first-service year, columns
  // = year-end, cells = accounts from that cohort still active at that
  // year-end. Built from the SAME retention book as Attrition Steps, with an
  // office dropdown (RIDD = every office).
  // Cohort-age palette (per Isaac, Sep 22): every cohort's year 1 is the same
  // colour, year 2 the same, and so on — so the same-age cells line up
  // visually down the diagonals instead of colouring by survival.
  const COHORT_AGE_BG = ['#DCEFD6', '#E4EED0', '#F1EBC7', '#F7E3C2', '#F7D9C4', '#F3CFC9', '#EBC9D3', '#E2CCE0'];
  // ── Retention curves (per Isaac, Nov 24): the Cohort Waterfall's book, drawn. One line per start year — the share of
  // that year's subscriptions still here N months after their first service (Kaplan–Meier over the retention book,
  // so young cohorts stop where their data stops and a line never climbs). Steeper = losing customers faster.
  const retentionCurvesCard = (pop) => {
    const rows = _retenEff(pop); if (!rows || !rows.length) return null;
    const nowMs = Date.now(), MAXM = 36, MIN_D = 100;
    const by = new Map();
    for (const r of rows) {
      const y = Number(String(r.initial_service || '').slice(0, 4)); if (!(y >= 2000)) continue;
      const age = semAgeMonths(r, nowMs); if (age == null || age < 1) continue;
      const life = semLifeMonths(r);
      let g = by.get(y); if (!g) { g = { y, d: new Array(MAXM + 2).fill(0), n: new Array(MAXM + 2).fill(0), total: 0 }; by.set(y, g); }
      g.total++;
      // Kaplan–Meier inputs: at risk in month k = still here entering it and observed through it. A cancelled
      // subscription's event month is floor(life) + 1; an active one is at risk through floor(age) and then leaves
      // the count without counting as a loss.
      const obs = Math.floor(age);
      if (life == null) { const e = Math.min(MAXM, obs); if (e >= 1) { g.d[1]++; g.d[e + 1]--; } }
      else { const e = Math.floor(life) + 1; if (e <= MAXM) { g.d[1]++; g.d[e + 1]--; g.n[e]++; } else { g.d[1]++; g.d[MAXM + 1]--; } }
    }
    // Survival = the running product of (1 − cancelled that month ÷ at risk that month): the standard way to read
    // retention when cohorts are still young — every subscription counts for the months it has been watched, and the
    // line can only go down. Drawn while at least MIN_D are still at risk.
    const series = [...by.values()].sort((p, q) => q.y - p.y).map(g => {
      let risk = 0, surv = 1; const pts = [[0, 1]];
      for (let m = 1; m <= MAXM; m++) { risk += g.d[m]; if (risk < MIN_D) break; surv *= 1 - g.n[m] / risk; pts.push([m, surv]); }
      return { y: g.y, pts, total: g.total };
    }).filter(s => s.pts.length > 3);
    if (!series.length) return null;
    const W = 920, H = 300, L = 44, R = 64, T = 12, B = 30;
    const sx = (m) => L + (W - L - R) * m / MAXM, sy = (v) => T + (H - T - B) * (1 - v);
    const PAL = ['#DF643A', '#5F6C5B', '#8E9C8A', '#A9441F', '#7C3AED', '#0E7490', '#9A988F', '#323230'];
    const NS = 'http://www.w3.org/2000/svg';
    const svgEl = document.createElementNS(NS, 'svg'); svgEl.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svgEl.setAttribute('width', '100%'); svgEl.style.display = 'block'; svgEl.style.minWidth = '560px';
    const add = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; svgEl.append(e); return e; };
    for (const v of [0, 0.25, 0.5, 0.75, 1]) { add('line', { x1: L, x2: W - R, y1: sy(v), y2: sy(v), stroke: 'var(--border)', 'stroke-width': 1 }); add('text', { x: L - 6, y: sy(v) + 3, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--text-muted)' }, Math.round(v * 100) + '%'); }
    for (const m of [0, 3, 6, 12, 18, 24, 30, 36]) { add('line', { x1: sx(m), x2: sx(m), y1: sy(0), y2: sy(0) + 4, stroke: 'var(--border-2)', 'stroke-width': 1 }); add('text', { x: sx(m), y: H - 10, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--text-muted)' }, m ? m + ' mo' : 'Start'); }
    add('line', { x1: sx(12), x2: sx(12), y1: T, y2: sy(0), stroke: 'var(--border-2)', 'stroke-width': 1, 'stroke-dasharray': '3 4' });
    const ends = [];
    series.forEach((s, i) => {
      const col = PAL[i % PAL.length];
      add('path', { d: s.pts.map(([m, v], k) => (k ? 'L' : 'M') + sx(m).toFixed(1) + ' ' + sy(v).toFixed(1)).join(' '), fill: 'none', stroke: col, 'stroke-width': i === 0 ? 2.6 : 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
      const [lm, lv] = s.pts[s.pts.length - 1];
      ends.push({ x: sx(lm), y: sy(lv), col, mid: lm < MAXM, text: s.y + ' · ' + Math.round(lv * 100) + '%' });
      for (const [m, v] of s.pts) { if (!m || m % 3) continue; const c = add('circle', { cx: sx(m), cy: sy(v), r: 6, fill: 'transparent' }); const t = document.createElementNS(NS, 'title'); t.textContent = s.y + ' starts · ' + (v * 100).toFixed(1) + '% still here at ' + m + ' months'; c.append(t); }
    });
    // End labels go on last, above every line, so no curve runs through them. A curve that stops mid-chart gets its
    // label above its last point (other years keep running to the right of it); labels that would touch are spread apart.
    ends.forEach(e => { e.lx = e.x + 7; e.ly = e.mid ? e.y - 9 : e.y + 3.5; });
    const sortedEnds = ends.slice().sort((a, b2) => a.ly - b2.ly);
    for (let pass = 0; pass < 6; pass++) for (let k = 1; k < sortedEnds.length; k++) { const a = sortedEnds[k - 1], b2 = sortedEnds[k]; if (Math.abs(a.lx - b2.lx) < 66 && b2.ly - a.ly < 12) { const push = (12 - (b2.ly - a.ly)) / 2; a.ly -= push; b2.ly += push; } }
    ends.forEach(e => {
      add('circle', { cx: e.x, cy: e.y, r: 3.2, fill: e.col, stroke: 'var(--card)', 'stroke-width': 1.5 });
      add('text', { x: e.lx, y: Math.max(T + 8, e.ly), 'font-size': 10.5, 'font-weight': 700, fill: e.col, stroke: 'var(--card)', 'stroke-width': 4, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, e.text);
    });
    const at = (s, m) => { const p = s.pts.find(x => x[0] === m); return p ? (p[1] * 100).toFixed(0) + '%' : '—'; };
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b flex items-baseline gap-3 flex-wrap', style: { borderColor: 'var(--border)' } },
        el('h3', { class: 'card-h' }, 'Retention Curves' + (office !== 'all' ? ' \u00b7 ' + (typeof officeLabel === 'function' ? officeLabel(office) : officeLabel) : '')),
        el('span', { class: 'text-xs', style: { color: 'var(--text-muted)' } }, 'Share of each start year still here, by months since first service')),
      el('div', { class: 'scroll-x px-2 pt-3' }, svgEl),
      el('div', { class: 'px-4 pb-3 flex flex-wrap gap-x-6 gap-y-1 text-[11px]', style: { color: 'var(--text-muted)' } },
        ...series.map((s, i) => el('span', { class: 'inline-flex items-center gap-1.5 tabular-nums' }, el('span', { style: { width: '10px', height: '3px', borderRadius: '2px', background: PAL[i % PAL.length], display: 'inline-block' } }),
          el('b', { style: { color: 'var(--text)' } }, String(s.y)), ' 6 mo ' + at(s, 6) + ' · 12 mo ' + at(s, 12) + ' · 24 mo ' + at(s, 24)))));
  };
  const renderBlended = (pop) => {
    const scoped = pop;   // office scope comes from the tab's top filter
    const rows = _retenEff(scoped);
    const yearOf = (iso) => Number(String(iso || '').slice(0, 4));
    const thisYear = new Date().getFullYear();
    const cohorts = [...new Set(rows.map(r => yearOf(r.initial_service)).filter(y => y >= 2000))].sort();
    if (!cohorts.length) return null;
    const years = []; for (let y = cohorts[0]; y <= thisYear; y++) years.push(y);
    const todayIso = new Date().toISOString().slice(0, 10);
    const endOf = (y) => y >= thisYear ? todayIso : y + '-12-31';
    const isArr = mode === 'arv';
    const val = (rs) => isArr ? rs.reduce((a, r) => a + (Number(r.annual_recurring_value) || 0), 0) : rs.length;
    const num = isArr ? money0 : (v) => Math.round(v).toLocaleString();
    const byCohort = new Map(); rows.forEach(r => { const y = yearOf(r.initial_service); if (!byCohort.has(y)) byCohort.set(y, []); byCohort.get(y).push(r); });
    const cell = (c, y) => { const rs = byCohort.get(c) || []; const en = endOf(y); return rs.filter(r => r.initial_service <= en && (!r._effCancel || r._effCancel > en)); };
    // ── What drove a cell (per Isaac, Dec 31 2026: "i would love if on those individual years, i could click into each of those
    // and get information like that for each cohort"). Clicking a year cell opens its lost accounts with a read of WHY above
    // them: this cohort at this age against every other cohort at the same age (complete years only, 50+ in the book), on the
    // same book and the same Attrition Steps. Reason and tenure show how much of the cohort each took (points of the base);
    // office, rep type, channel, service, contract and first-service month show each group's size, its loss rate and the
    // peers' rate for that group. Sorted by how much of the gap each row explains.
    const lostOf = (c, y) => { const all = byCohort.get(c) || [], prev = y === c ? all : cell(c, y - 1), en = endOf(y), pen = (y - 1) + '-12-31';
      return { prev, lost: prev.filter(r => r._effCancel && r._effCancel <= en && (y === c || r._effCancel > pen)) }; };
    const _mo = (a, b) => { const x = new Date(String(a).slice(0, 10) + 'T00:00'), z = new Date(String(b).slice(0, 10) + 'T00:00'); return (z - x) / (86400000 * 30.44); };
    const tenureOf = (r) => { const m = _mo(r.initial_service, r._effCancel); return m < 1 ? '1 · under 1 month' : m < 3 ? '2 · 1\u20133 months' : m < 6 ? '3 · 3\u20136 months' : m < 12 ? '4 · 6\u201312 months' : m < 24 ? '5 · 12\u201324 months' : '6 · 24+ months'; };
    const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const cellInsight = (c, y) => () => {
      const age = y - c, me = lostOf(c, y), rate = (o) => val(o.prev) > 0 ? val(o.lost) / val(o.prev) : null;
      const peerYrs = cohorts.filter(k => k !== c && k + age < thisYear && val(byCohort.get(k) || []) >= 50);
      const P = peerYrs.map(k => lostOf(k, k + age)), pool = { prev: [].concat(...P.map(o => o.prev)), lost: [].concat(...P.map(o => o.lost)) };
      const a = rate(me), b = rate(pool), pts = (v) => v == null ? '\u2014' : (v >= 0 ? '+' : '\u2212') + Math.abs(v * 100).toFixed(1);
      const pc = (v) => v == null ? '\u2014' : (v * 100).toFixed(1) + '%';
      const muted = { color: 'var(--text-muted)' };
      const chip = (l, v, sub, col) => el('div', { class: 'flex-1 px-3 py-2 rounded-xl', style: { background: 'var(--card-2)', minWidth: '130px' } }, el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, l), el('div', { class: 'text-lg font-black tabular-nums leading-tight', style: col ? { color: col } : {} }, v), sub ? el('div', { class: 'text-[10px]', style: muted }, sub) : null);
      const ageLbl = age === 0 ? 'first year' : 'year ' + (age + 1);
      const avgStart = (rs) => rs.length ? rs.reduce((t, r) => t + Number(String(r.initial_service).slice(5, 7)), 0) / rs.length : null;
      const chips = el('div', { class: 'flex gap-2 flex-wrap mb-3' },
        chip(c + ' cohort \u00b7 ' + ageLbl, pc(a), num(val(me.lost)) + ' of ' + num(val(me.prev)) + (y >= thisYear ? ' \u00b7 to date' : '')),
        chip('Other cohorts \u00b7 ' + ageLbl, pc(b), peerYrs.length ? peerYrs.join(', ') : 'no complete years to compare'),
        chip('Gap', a != null && b != null ? pts(a - b) + ' pts' : '\u2014', a != null && b != null ? (a > b ? 'worse than the others' : 'better than the others') : '', a != null && b != null ? (a > b ? '#DC2626' : '#5F6C5B') : null),
        age === 0 ? chip('Average first service', (() => { const m = avgStart(byCohort.get(c) || []); return m ? MONS[Math.round(m) - 1] + ' (' + m.toFixed(1) + ')' : '\u2014'; })(), (() => { const m = avgStart(pool.prev); return m ? 'others ' + MONS[Math.round(m) - 1] + ' (' + m.toFixed(1) + ')' : ''; })()) : null);
      const th = (t, r) => el('th', { class: 'px-2 py-1 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
      const td = (t, r, st) => el('td', { class: 'px-2 py-1 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: st || {} }, t);
      const dcol = (v) => v == null ? {} : { color: v > 0.0005 ? '#DC2626' : v < -0.0005 ? '#5F6C5B' : 'var(--text-muted)', fontWeight: '700' };
      const grp = (rs, f) => { const m = new Map(); for (const r of rs) { const k = f(r) || 'Unspecified'; (m.get(k) || m.set(k, []).get(k)).push(r); } return m; };
      // Taken by: reason / tenure — points of the starting book this cohort lost to each, against the peers.
      const takenBy = (title, f, keepOrder) => { const A = grp(me.lost, f), B = grp(pool.lost, f), keys = new Set([...A.keys(), ...B.keys()]);
        const base = val(me.prev), pbase = val(pool.prev);
        const rows = [...keys].map(k => { const x = base ? val(A.get(k) || []) / base : 0, z = pbase ? val(B.get(k) || []) / pbase : null; return { k, n: (A.get(k) || []).length, x, z, d: z == null ? null : x - z }; }).filter(o => o.n || (o.z || 0) >= 0.002);
        rows.sort(keepOrder ? (p, q) => p.k.localeCompare(q.k) : (p, q) => (q.d || 0) - (p.d || 0) || q.x - p.x);
        return el('div', { class: 'rounded-lg border overflow-hidden', style: { borderColor: 'var(--border)' } },
          el('div', { class: 'px-2 py-1.5 text-[11px] font-bold' }, title, el('span', { class: 'font-normal', style: muted }, ' \u00b7 % of the cohort lost to each')),
          el('table', { class: 'w-full text-[11px]', style: { borderCollapse: 'collapse' } }, el('thead', {}, el('tr', {}, th(''), th('Lost', true), th(c, true), th('Others', true), th('Gap', true))),
            el('tbody', {}, ...rows.slice(0, keepOrder ? 12 : 8).map(o => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, td(keepOrder ? o.k.replace(/^\d · /, '') : o.k), td(o.n.toLocaleString('en-US'), true), td(pc(o.x), true), td(pc(o.z), true, muted), td(pts(o.d), true, dcol(o.d)))))));
      };
      // Mix: office / rep type / channel / service / contract / start month — each group's size, its loss rate and the peers'.
      const mix = (title, f) => { const A = grp(me.prev, f), AL = grp(me.lost, f), B = grp(pool.prev, f), BL = grp(pool.lost, f), base = val(me.prev);
        const rows = [...A.keys()].map(k => { const sz = base ? val(A.get(k)) / base : 0, ra = val(A.get(k)) ? val(AL.get(k) || []) / val(A.get(k)) : null, rb = B.get(k) && val(B.get(k)) >= 20 ? val(BL.get(k) || []) / val(B.get(k)) : null;
          return { k, n: (A.get(k) || []).length, sz, ra, rb, imp: rb == null || ra == null ? 0 : sz * (ra - rb) }; }).filter(o => o.sz >= 0.01);
        rows.sort((p, q) => Math.abs(q.imp) - Math.abs(p.imp) || q.sz - p.sz);
        return el('div', { class: 'rounded-lg border overflow-hidden', style: { borderColor: 'var(--border)' } },
          el('div', { class: 'px-2 py-1.5 text-[11px] font-bold' }, title, el('span', { class: 'font-normal', style: muted }, ' \u00b7 size, loss rate, others\u2019 rate')),
          el('table', { class: 'w-full text-[11px]', style: { borderCollapse: 'collapse' } }, el('thead', {}, el('tr', {}, th(''), th('Share', true), th('Lost', true), th('Others', true), th('Gap', true))),
            el('tbody', {}, ...rows.slice(0, 8).map(o => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, td(o.k), td(pc(o.sz), true), td(pc(o.ra), true), td(pc(o.rb), true, muted), td(o.rb == null || o.ra == null ? '\u2014' : pts(o.ra - o.rb), true, dcol(o.rb == null || o.ra == null ? null : o.ra - o.rb)))))));
      };
      const reasonOf = (r) => { try { return reportingCancelReasonOf(r); } catch (e) { return 'Unspecified'; } };
      const D = typeof SEM_DIMENSIONS !== 'undefined' ? SEM_DIMENSIONS : {};
      const blocks = [takenBy('Cancel reason', reasonOf), takenBy('Months since first service at cancel', tenureOf, true),
        mix('Office', r => String(r.office_name || '').trim() || 'No office'),
        D.type ? mix('Rep type', D.type.of) : null, D.source ? mix('Channel', D.source.of) : null,
        D.service ? mix('Service type', D.service.of) : null, D.contract ? mix('Contract', D.contract.of) : null,
        age === 0 ? mix('First-service month', r => MONS[Number(String(r.initial_service).slice(5, 7)) - 1] || '?') : null].filter(Boolean);
      return el('div', { 'data-wf-insight': c + '-' + y, class: 'mb-3' }, chips,
        el('div', { class: 'text-[11px] mb-2', style: muted }, 'Same book and the same Attrition Steps as the waterfall. Others = every other cohort at the same age, complete years only. Gap = points worse (red) or better (green) than the others.'),
        el('div', { class: 'grid gap-2', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' } }, ...blocks));
    };
    const colTotal = (y) => cohorts.filter(c => c <= y).reduce((a, c) => a + val(cell(c, y)), 0);
    // Blended attrition per year-end column: cohorts that existed at the prior
    // year-end, followed to this year-end.
    const blended = (y) => { if (!isArr) return semMetric('annual_attrition')(rows, y).value;   // Subs: the same definition as the Attrition Steps tiles
      const prior = cohorts.filter(c => c < y); const boy = prior.reduce((a, c) => a + val(cell(c, y - 1)), 0); const eoy = prior.reduce((a, c) => a + val(cell(c, y)), 0); return boy ? 1 - eoy / boy : null; };
    const th = (t, o = {}) => el('th', { class: 'px-2.5 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (o.left ? 'text-left' : 'text-right'), style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0, left: o.corner ? 0 : undefined, zIndex: o.corner ? 3 : 2 } }, t);
    const td = (t, o = {}) => el('td', { class: 'px-2.5 py-1.5 tabular-nums whitespace-nowrap ' + (o.left ? 'text-left font-semibold' : 'text-right') + (o.bold ? ' font-black' : ''), style: { color: o.muted ? 'var(--text-subtle)' : undefined, background: o.sticky ? (o.bg || 'var(--card)') : (o.bg || undefined), position: o.sticky ? 'sticky' : undefined, left: o.sticky ? 0 : undefined, zIndex: o.sticky ? 1 : undefined, boxShadow: o.sticky ? '1px 0 0 var(--border)' : undefined, cursor: o.onclick ? 'pointer' : undefined }, onclick: o.onclick, title: o.title || undefined }, t);
    // ── What the cohorts LEAVE OUT (per Isaac, Oct 6): every subscription in
    // scope that never enters a cohort, by year and by the rule that dropped
    // it. Same rules, same order as _retenEff, so cohort + excluded = the
    // whole book. Year = first-service year, else the year it was sold.
    const exclTable = (() => {
      const recurringByName = retenRecurringMap();
      // First the Attrition Steps scope rules (never serviced, deleted, one-time, hidden, excluded source, retired …),
      // then the retention-population rules — so In cohort + Excluded = everything in FieldRoutes for the branch pick.
      const _ground = scoped === popA ? groundA : (popB && scoped === popB) ? groundB : null;
      const _steps = _ground ? (retenScopeSteps(_ground).steps || []).filter(st => st.active && st.removed && st.removed.length) : [];
      const _STEP_LBL = { initial: 'Never serviced', orphans: 'Deleted in FieldRoutes', onetime: 'One-time service', hidden: 'Hidden service', sources: 'Excluded source', retired: 'Retired service', status: 'Account status' };
      const BUCKETS = [..._steps.map(st => ['step:' + st.key, _STEP_LBL[st.key] || String(st.title || st.key).replace(/^Remove\s+/i, '')]),
        // Then the Attrition Steps population rules, in step order (per Isaac, Oct 14 — read left to right like the steps read top to bottom).
        ['onetime', 'Not a recurring service'], ['unserviced', 'No service date'], ['ror', '3-day ROR'], ['nostart', 'Coded never started'], ['combined', 'Combined'], ['renewal', 'Renewal linked'], ['replaced', 'Replaced within 30 days'], ['rensub', 'Renewal sub'], ['zero', 'No ARR'], ['undertwo', 'Under 2 services'], ['frozen', 'Frozen, 1 service'], ['other', 'Other']];
      const bucketOf = (why) => /3 day ror/i.test(why) ? 'ror' : /never started/i.test(why) ? 'nostart' : /^closed by/i.test(why) ? (/combined/i.test(why) ? 'combined' : 'renewal') : /replaced/i.test(why) ? 'replaced' : /renewal sub/i.test(why) ? 'rensub' : /\$0/.test(why) ? 'zero' : /under 2/i.test(why) ? 'undertwo' : /frozen/i.test(why) ? 'frozen' : 'other';
      // Remembered per book + rules, like _retenEff — the Subs / ARR flip and re-renders reuse it.
      const _mk = rows._rulesKey || '';
      const _hit = (renderBlended._excl && renderBlended._excl.src === scoped && renderBlended._excl.key === _mk) ? renderBlended._excl : null;
      const grid = _hit ? _hit.grid : new Map();   // year -> bucket -> rows
      let any = _hit ? _hit.any : 0;
      const _yr = (r) => yearOf(retenCohortStart(r)) >= 2000 ? yearOf(retenCohortStart(r)) : (yearOf(r.sold_date) >= 2000 ? yearOf(r.sold_date) : 0);
      if (!_hit) for (const st of _steps) for (const r of st.removed) {
        const y = _yr(r); if (!grid.has(y)) grid.set(y, {});
        const g = grid.get(y), k = 'step:' + st.key; (g[k] = g[k] || []).push({ ...r, _flagReason: (_STEP_LBL[st.key] || st.key).toLowerCase() }); any++;
      }
      for (const r of (_hit ? [] : scoped)) {
        let b = null, why = '';
        if (!recurringByName.get(r.subscription)) { b = 'onetime'; why = 'one-time / non-recurring service'; }
        else if (!r.initial_service || r.initial_service < '2000-01-01') { b = 'unserviced'; why = 'never serviced'; }
        else { const w = retenPopulationExcluded(r); if (w) { b = bucketOf(w); why = w; } }
        if (!b) continue;
        const y = _yr(r);
        if (!grid.has(y)) grid.set(y, {});
        const g = grid.get(y); (g[b] = g[b] || []).push({ ...r, _flagReason: why }); any++;
      }
      renderBlended._excl = { src: scoped, key: _mk, grid, any };
      if (!any) return () => null;
      const ys = [...grid.keys()].sort((a, b) => (a || 9999) - (b || 9999));
      const used = BUCKETS.filter(([k]) => ys.some(y => (grid.get(y)[k] || []).length));
      const rowsOf = (y, k) => (grid.get(y) || {})[k] || [];
      const allOf = (y) => used.flatMap(([k]) => rowsOf(y, k));
      const colOf = (k) => ys.flatMap(y => rowsOf(y, k));
      const open = (title, rs) => rs.length ? () => openReportingDrillModal({ chartTitle: 'Excluded from the cohorts \u00b7 ' + title, sliceLabel: rs.length.toLocaleString() + ' subscription' + (rs.length === 1 ? '' : 's'), rows: rs, formatValue: fmt.usd0 }) : undefined;
      const cellTd = (rs, title, o = {}) => td(rs.length ? num(val(rs)) : '', Object.assign({ onclick: open(title, rs) }, o));
      // Shown INSIDE the cohort drill (per Isaac, Oct 6) — one year for a cohort's drill, every year for the Total's.
      return (onlyYear) => {
        const yy = onlyYear == null ? ys : ys.filter(y => y === onlyYear);
        if (!yy.length || !yy.some(y => allOf(y).length)) return null;
        const cols = onlyYear == null ? used : used.filter(([k]) => rowsOf(onlyYear, k).length);
        return el('div', { class: 'card overflow-hidden' },
          el('div', { class: 'px-3 py-2 border-b', style: { borderColor: 'var(--border)' } },
            el('div', { class: 'text-xs font-bold' }, 'Excluded from ' + (onlyYear == null ? 'the cohorts' : 'the ' + onlyYear + ' cohort')),
            el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, 'Left to right like the Attrition Steps: every subscription, what was taken out and why (same rules, same order), and what is left in the cohort. Total subs \u2212 Excluded = In cohort. Click a number for those accounts.')),
          el('div', { style: { overflow: 'auto', maxHeight: '40vh' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
            // Left to right like the Attrition Steps top to bottom (per Isaac, Oct 14): total subs → excluded → why → in cohort.
            el('thead', {}, el('tr', {}, th('Year', { left: true, corner: true }), th('Total subs', { left: true }), th('Excluded', { left: true }), ...cols.map(([, l]) => th(l, { left: true })), th('In cohort', { left: true }))),
            el('tbody', {},
              ...yy.map(y => { const inC = (y && byCohort.get(y)) || []; const ex = allOf(y);
                return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
                  td(y ? String(y) : 'No date', { left: true, sticky: true }),
                  td(num(val(inC) + val(ex)), { left: true, bold: true }),
                  cellTd(ex, (y || 'no date') + ' \u00b7 all excluded', { bold: true, left: true }),
                  ...cols.map(([k, l]) => cellTd(rowsOf(y, k), (y || 'no date') + ' \u00b7 ' + l, { left: true })),
                  td(inC.length ? num(val(inC)) : '', { left: true, bold: true })); }),
              onlyYear != null ? null : el('tr', { class: 'border-t-2 font-black', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } },
                td('Total', { left: true, sticky: true, bg: 'var(--card-2)' }),
                td(num(val(rows) + val(ys.flatMap(allOf))), { bold: true, left: true }),
                cellTd(ys.flatMap(allOf), 'all years', { bold: true, left: true }),
                ...cols.map(([k, l]) => cellTd(colOf(k), 'all years \u00b7 ' + l, { bold: true, left: true })),
                td(num(val(rows)), { bold: true, left: true }))))));
      };
    })();
    // ── Rows picker (per Isaac, Oct 6): the same year columns, with the rows split by cohort year (default) or by a
    // semantic-layer dimension. A dimension row reads: how many of that group are in the book and their lifetime
    // attrition; then, per year, how many were active at year-end and the share of that year's opening book that left.
    const wfDim = SEM_DIMENSIONS[state._rtWfDim] ? state._rtWfDim : 'year';
    // Cohort picker for dimension rows (per Isaac, Oct 6): "All years" = the whole book per group; a year = only the
    // subscriptions first serviced that year, so each row is that group's cohort and reads exactly like a cohort-year row.
    const wfCohort = (wfDim !== 'year' && cohorts.includes(Number(state._rtWfCohort))) ? Number(state._rtWfCohort) : null;
    const wfBase = wfCohort == null ? rows : (byCohort.get(wfCohort) || []);
    const prevCohortBy = (wfCohort != null && SEM_DIMENSIONS[wfDim]) ? (() => { const m = new Map(); for (const r of (byCohort.get(wfCohort - 1) || [])) { const k = SEM_DIMENSIONS[wfDim].of(r); m.set(k, (m.get(k) || 0) + (isArr ? (Number(r.annual_recurring_value) || 0) : 1)); } return m; })() : null;
    const dimRows = () => semGroupBy(wfBase, wfDim).map(g => {
      const all = g.rows;
      const firstY = wfCohort != null ? wfCohort : all.reduce((m, r) => { const y = yearOf(r.initial_service); return y >= 2000 && y < m ? y : m; }, 9999);
      const ageBg = (y) => COHORT_AGE_BG[Math.max(0, Math.min(y - firstY, COHORT_AGE_BG.length - 1))];
      const A = semMetric(isArr ? 'arr_attrition_rate' : 'attrition_rate')(all);
      const cxl = all.filter(r => r._effCancel);
      const sumArr = (rs) => rs.reduce((a, r) => a + (Number(r.annual_recurring_value) || 0), 0);
      const t = { subs: all.length, active: all.length - cxl.length, cancelled: cxl.length, arv: sumArr(all), arvCxl: sumArr(cxl), rows: all, cxlRows: cxl };
      const summary = () => {
        const extra = wfDim === 'contract' ? (() => { const term = /^(12|18|24) mo$/.test(g.label) ? Number(g.label.slice(0, 2)) : null; const p1 = (m) => m.d ? (m.n / m.d * 100).toFixed(1) + '%' : '\u2014';
          const S = semMetric('survival_at')(all, 12, Date.now()), F = term ? semMetric('finished_term_rate')(all, term, Date.now()) : null, M = semMetric('median_cancel_life')(all), D = semMetric('delinquent_share')(all);
          const chip = (l, v) => el('div', { class: 'flex-1 px-3 py-2 rounded-xl', style: { background: 'var(--card-2)', minWidth: '120px' } }, el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, l), el('div', { class: 'text-lg font-black tabular-nums leading-tight' }, v));
          return el('div', { class: 'flex gap-2 flex-wrap mb-2' }, chip('Here at 12 mo', p1(S)), chip('Finished term', F ? p1(F) : '\u2014'), chip('Median life of cancels', M.value != null ? M.value.toFixed(1) + ' mo' : '\u2014'), chip('Delinquent % of cancels', p1(D))); })() : null;
        const base = _attrDrillSummary(g.label, t);
        return extra ? el('div', {}, extra, base) : base;
      };
      return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
        td(g.label, { left: true, sticky: true }),
        td(el('div', { class: 'flex flex-col items-end leading-tight', title: num(val(all)) + ' in the book \u00b7 ' + (A.value == null ? 'no' : (A.value * 100).toFixed(1) + '%') + ' have cancelled (all time). Click for the cancels and the breakdown.' },
          el('span', {}, num(val(all))),
          wfCohort != null
            ? (() => { const pv = prevCohortBy.get(g.label) || 0, gr = pv > 0 ? val(all) / pv - 1 : null; const ytd = wfCohort >= thisYear;
                return el('span', { class: 'text-[10px] font-semibold', title: gr == null ? 'Nothing in the ' + (wfCohort - 1) + ' cohort to compare with' : num(val(all)) + ' vs ' + num(pv) + ' in the ' + (wfCohort - 1) + ' cohort', style: { color: gr == null ? 'var(--text-subtle)' : gr >= 0 ? '#5F6C5B' : '#DC2626' } }, gr == null ? '\u2014' : (gr >= 0 ? '+' : '\u2212') + Math.abs(gr * 100).toFixed(1) + '%' + (ytd ? ' YTD' : '')); })()
            : el('span', { class: 'text-[10px] font-semibold', style: { color: A.value == null ? 'var(--text-subtle)' : A.value >= 0.15 ? '#DC2626' : 'var(--text-subtle)' } }, A.value == null ? '\u2014' : '\u2212' + (A.value * 100).toFixed(1) + '%')),
          { bold: true, onclick: all.length ? () => openReportingDrillModal({ chartTitle: 'Cohort waterfall \u00b7 ' + SEM_DIMENSIONS[wfDim].label + ' \u00b7 ' + g.label, sliceLabel: cxl.length.toLocaleString() + ' counted cancels of ' + all.length.toLocaleString(), rows: cxl, formatValue: fmt.usd0, summary: summary() }) : undefined }),
        ...years.map(y => { const en = endOf(y);
          const alive = all.filter(r => r.initial_service <= en && (!r._effCancel || r._effCancel > en));
          if (wfCohort != null) {
            // One cohort: the cohort-year read — alive at year-end, and the share of the prior year-end (the whole cohort in its first year) that left.
            if (y < wfCohort) return td('', {});
            const pen = (y - 1) + '-12-31';
            const prevRs = y === wfCohort ? all : all.filter(r => r.initial_service <= pen && (!r._effCancel || r._effCancel > pen));
            const lost = prevRs.filter(r => r._effCancel && r._effCancel <= en && (y === wfCohort || r._effCancel > pen));
            const a = val(prevRs) > 0 ? 1 - val(alive) / val(prevRs) : null;
            return td(el('div', { class: 'flex flex-col items-end leading-tight' }, el('span', {}, num(val(alive))), el('span', { class: 'text-[10px] font-semibold', style: { color: a == null ? 'var(--text-subtle)' : a > 0 ? '#DC2626' : 'var(--text-subtle)' } }, a == null ? '\u2014' : '\u2212' + (a * 100).toFixed(1) + '%')),
              { title: num(val(lost)) + ' of ' + num(val(prevRs)) + ' lost in ' + (y >= thisYear ? y + ' to date' : y) + ' \u00b7 ' + num(val(alive)) + ' still active', onclick: lost.length ? drillRows(g.label + ' \u00b7 ' + wfCohort + ' cohort \u00b7 cancelled in ' + y, lost) : undefined, bg: ageBg(y) });
          }
          const Y = semMetric('annual_attrition')(all, y);
          if (!alive.length && !Y.d) return td('', {});
          const a = val(Y.rows.boy) > 0 ? val(Y.rows.counted) / val(Y.rows.boy) : null;
          return td(el('div', { class: 'flex flex-col items-end leading-tight' }, el('span', {}, num(val(alive))), el('span', { class: 'text-[10px] font-semibold', style: { color: a == null ? 'var(--text-subtle)' : a > 0 ? '#DC2626' : 'var(--text-subtle)' } }, a == null ? '\u2014' : '\u2212' + (a * 100).toFixed(1) + '%')),
            { title: a == null ? num(val(alive)) + ' active at the end of ' + y + ' \u00b7 nothing in the book on Jan 1 to measure' : num(val(Y.rows.counted)) + ' of the ' + num(val(Y.rows.boy)) + ' in the book on Jan 1 left in ' + (y >= thisYear ? y + ' to date' : y) + ' \u00b7 ' + num(val(alive)) + ' active at year-end',
              onclick: Y.rows.counted.length ? drillRows(g.label + ' \u00b7 lost in ' + y, Y.rows.counted) : undefined, bg: ageBg(y) }); }));
    });
    const rowsSel = el('select', { class: 'px-2.5 py-1 text-[11px] font-bold cursor-pointer', style: { border: '1px solid var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'What each row of the waterfall is',
      onchange: (e) => { state._rtWfDim = e.target.value; mountApp(); } },
      el('option', { value: 'year', selected: wfDim === 'year' }, 'Cohorts by Year'),   // labels per Isaac, Oct 29
      ...Object.entries(SEM_DIMENSIONS).map(([k, d]) => el('option', { value: k, selected: wfDim === k }, 'Cohorts by ' + d.label)));
    const cohortSel = wfDim === 'year' ? null : el('select', { class: 'px-2.5 py-1 text-[11px] font-bold cursor-pointer', style: { border: '1px solid var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'Show every year together, or only the subscriptions first serviced in one year',
      onchange: (e) => { state._rtWfCohort = e.target.value === 'all' ? null : Number(e.target.value); mountApp(); } },
      el('option', { value: 'all', selected: wfCohort == null }, 'Cohort: All years'),
      ...cohorts.slice().reverse().map(c => el('option', { value: String(c), selected: wfCohort === c }, 'Cohort: ' + c)));
    const drillRows = (title, rs, summary) => rs.length ? () => openReportingDrillModal({ chartTitle: 'Cohort waterfall · ' + title, sliceLabel: rs.length.toLocaleString() + ' subscription' + (rs.length === 1 ? '' : 's'), rows: rs, formatValue: fmt.usd0, summary: summary ? summary() : null }) : undefined;
    return el('div', { class: 'flex flex-col gap-4' }, el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b flex items-center justify-between gap-3 flex-wrap', style: { borderColor: 'var(--border)' } },
        el('div', {}, el('h3', { class: 'card-h' }, 'Cohort Waterfall' + (office !== 'all' ? ' · ' + office : '')),
          el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, wfDim === 'year' ? 'Click a cohort\u2019s size for its accounts and what was excluded from it; click the Total for every year.' : (wfCohort != null ? 'Each row is one ' + SEM_DIMENSIONS[wfDim].label.toLowerCase() + ' within the ' + wfCohort + ' cohort (first serviced in ' + wfCohort + '). Under the size: growth against the ' + (wfCohort - 1) + ' cohort. Each year: still active, and the share lost that year. Click any number for the accounts.' : 'Each row is one ' + SEM_DIMENSIONS[wfDim].label.toLowerCase() + '. Under the size: the share that has ever cancelled. Each year: active at year-end, and the share of that January\u2019s book that left. Click any number for the accounts.'))),
        el('div', { class: 'flex items-center gap-2 flex-wrap' }, rowsSel, cohortSel,
          // (Renewal cohort picker removed per Isaac, Oct 13: a renewal ALWAYS counts in the year we acquired the customer.)
          el('div', { class: 'inline-flex', style: { border: '1px solid var(--border-2)' } },
          ...[[false, 'Subs'], [true, 'ARR']].map(([v, l]) => el('button', {
            class: 'px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
            style: !!state._rtWaterfallArr === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card)', color: 'var(--text-muted)' },
            onclick: () => { state._rtWaterfallArr = v; mountApp(); },
          }, l)))),
        null),
      el('div', { style: { overflow: 'auto', maxHeight: '70vh' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, th(wfDim === 'year' ? 'Year' : SEM_DIMENSIONS[wfDim].label, { left: true, corner: true }), th((isArr ? 'ARR' : 'Subs') + (wfDim === 'year' || wfCohort != null ? ' \u00b7 YoY' : ' \u00b7 Attrition')), ...years.map(y => th(String(y))))),
        el('tbody', {},
          ...(wfDim !== 'year' ? dimRows() : []),
          ...(wfDim !== 'year' ? [] : cohorts).map(c => { const all = byCohort.get(c) || []; return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
            td(String(c), { left: true, sticky: true }),
            // Cohort size with YoY growth vs the prior year's cohort underneath (per Isaac, Oct 6).
            (() => {
              const prev = byCohort.get(c - 1) || []; const pv = val(prev), cv = val(all);
              const g = pv > 0 ? cv / pv - 1 : null;
              const ytd = c >= thisYear;
              return td(el('div', { class: 'flex flex-col items-end leading-tight', title: g == null ? 'No cohort the year before to compare with' : (num(cv) + ' vs ' + num(pv) + ' in ' + (c - 1) + (ytd ? ' \u2014 ' + c + ' is year to date against a full ' + (c - 1) : '')) },
                el('span', {}, num(cv)),
                el('span', { class: 'text-[10px] font-semibold', style: { color: g == null ? 'var(--text-subtle)' : g >= 0 ? '#5F6C5B' : '#DC2626' } },
                  g == null ? '\u2014' : (g >= 0 ? '+' : '\u2212') + Math.abs(g * 100).toFixed(1) + '%' + (ytd ? ' YTD' : ''))),
                { bold: true, onclick: drillRows(c + ' cohort', all, () => exclTable(c)) });
            })(),
            ...years.map(y => { if (y < c) return td('', {}); const rs = cell(c, y);
              // Cell = share of the cohort lost IN this year (per Isaac, Sep 22): alive at the
              // prior year-end (the whole cohort in its first year) minus alive now, over the
              // prior figure. The diagonal is same-year / first-year attrition. Hover = counts;
              // click = the cancelled accounts.
              const prevRs = y === c ? all : cell(c, y - 1); const en = endOf(y);
              const lost = prevRs.filter(r => r._effCancel && r._effCancel <= en && (y === c || r._effCancel > (y - 1) + '-12-31'));
              const a = val(prevRs) > 0 ? 1 - val(rs) / val(prevRs) : null;
              // Both reads in the cell (per Isaac): what's still active, and the % lost that year underneath.
              return td(el('div', { class: 'flex flex-col items-end leading-tight' }, el('span', {}, num(val(rs))), el('span', { class: 'text-[10px] font-semibold', style: { color: a == null ? 'var(--text-subtle)' : a > 0 ? '#DC2626' : 'var(--text-subtle)' } }, a == null ? '\u2014' : '\u2212' + (a * 100).toFixed(1) + '%')), { title: num(val(lost)) + ' of ' + num(val(prevRs)) + ' lost in ' + (y >= thisYear ? y + ' to date' : y) + ' \u00b7 ' + num(val(rs)) + ' still active', onclick: lost.length ? drillRows(c + ' cohort \u00b7 cancelled in ' + y + ' (' + num(val(lost)) + ' of ' + num(val(prevRs)) + ')', lost, cellInsight(c, y)) : undefined, bg: COHORT_AGE_BG[Math.min(y - c, COHORT_AGE_BG.length - 1)] }); })); }),
          el('tr', { class: 'border-t-2 font-black', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } },
            td(wfCohort != null ? wfCohort + ' cohort' : 'Total', { left: true, sticky: true, bg: 'var(--card-2)' }), wfCohort != null ? td(num(val(wfBase)), { bold: true, onclick: drillRows(wfCohort + ' cohort', wfBase, () => exclTable(wfCohort)) }) : td(num(val(rows)), { bold: true, onclick: drillRows('all cohorts', rows, () => exclTable(null)) }),
            ...years.map(y => wfCohort != null ? td(y < wfCohort ? '' : num(val(cell(wfCohort, y))), { bold: true }) : td(num(colTotal(y)), { bold: true }))),
          wfCohort != null ? null : el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
            td('Blended attrition', { left: true, sticky: true, muted: true }), td('', {}),
            ...years.map(y => { const a = blended(y); return td(a == null ? '—' : (a * 100).toFixed(1) + '%', { bold: true, muted: a == null, onclick: a == null ? undefined : () => openAttritionDrill(scoped, y) }); })))))));
  };
  // ── SEASONALITY — monthly churn rate, months × years. Finds the "do we
  // bleed customers at certain points of the year" pattern. Cell = churn ÷
  // book at month start; click any cell for that month's reason breakdown. ──
  const seasonalityCard = (pop, label) => {
    const rows = _retenEff(pop);
    if (!rows.length) return null;
    const pad2 = (n) => String(n).padStart(2, '0');
    const startsByYm = {}, cancelsByYm = {}, reasonsByYm = {};
    // Per-reason view (per Isaac, Sep 24): pick one cancellation reason and
    // the grid shows THAT reason's churn month by month / year by year —
    // numerator = cancels with the reason, denominator = the whole book.
    const R = state._churnSeasonReason || '';
    const reasonCounts = {};
    let minY = 9999;
    rows.forEach(r => {
      const sYm = String(r.initial_service).slice(0, 7);
      startsByYm[sYm] = (startsByYm[sYm] || 0) + 1;
      minY = Math.min(minY, Number(sYm.slice(0, 4)) || 9999);
      if (r._effCancel) {
        const cYm = String(r._effCancel).slice(0, 7);
        const reason = reportingCancelReasonOf(r);
        // PE-standard churn: only subs that EXISTED at the month's start
        // count — an account acquired and lost inside the same month is a
        // sales-quality event, not book erosion. (The denominator already
        // excluded same-month starts; the numerator now matches, so these
        // cells agree exactly with the click-through drill.)
        if (sYm < cYm) {
          reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
          if (R && reason !== R) return;
          cancelsByYm[cYm] = (cancelsByYm[cYm] || 0) + 1;
          const rs = reasonsByYm[cYm] || (reasonsByYm[cYm] = {});
          rs[reason] = (rs[reason] || 0) + 1;
        }
      }
    });
    const reasonSel = el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', maxWidth: '220px' },
      title: 'Show churn for one cancellation reason (cancels with that reason ÷ the whole book)',
      onchange: (e) => { state._churnSeasonReason = e.target.value; mountApp(); } },
      el('option', { value: '', selected: !R }, 'All reasons'),
      ...Object.entries(reasonCounts).sort((a, b) => b[1] - a[1]).map(([k, n]) => el('option', { value: k, selected: k === R }, k + ' (' + fmt.int(n) + ')')));
    const now = new Date();
    const curY = now.getFullYear(), curM = now.getMonth() + 1;
    // Walk the whole book month by month so each cell's denominator is the
    // TRUE book at that month's start (same-month starts excluded). The walk
    // subtracts ALL cancels (including same-month acquire-lose, which the
    // churn numerator excludes) so the running book stays honest.
    const allCancelsByYm = {};
    rows.forEach(r => { if (r._effCancel) { const k = String(r._effCancel).slice(0, 7); allCancelsByYm[k] = (allCancelsByYm[k] || 0) + 1; } });
    const bookAt = {};
    let book = 0;
    for (let y = minY; y <= curY; y++) for (let m = 1; m <= 12; m++) {
      const ym = y + '-' + pad2(m);
      bookAt[ym] = book;
      book += (startsByYm[ym] || 0) - (allCancelsByYm[ym] || 0);
    }
    const yearsAvail = [];
    for (let y = minY; y <= curY; y++) yearsAvail.push(y);
    // Always the rolling last 5 years (per Isaac) — no year picker.
    let yearsShown = yearsAvail.slice(-5);
    yearsShown = [...yearsShown].sort((a, b) => a - b);
    const rateOf = (y, m) => {
      const ym = y + '-' + pad2(m);
      const den = bookAt[ym] || 0;
      if (!den) return null;
      return { rate: (cancelsByYm[ym] || 0) / den, n: cancelsByYm[ym] || 0, den };
    };
    const heat = (rate) => {
      const t = Math.max(0, Math.min(1, rate / 0.05));   // 5%/mo = full red
      return `hsl(${120 * (1 - t)}, 70%, 88%)`;
    };
    const topReasons = (y, m) => {
      const rs = reasonsByYm[y + '-' + pad2(m)] || {};
      return Object.entries(rs).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => k + ' ×' + n).join(' · ');
    };
    const monthRow = (m) => {
      const cells = yearsShown.map(y => {
        if (y === curY && m > curM) return el('td', { class: 'px-2 py-1.5' }, '');
        const v = rateOf(y, m);
        if (!v) return el('td', { class: 'px-2 py-1.5', style: { color: 'var(--text-subtle)' } }, '—');
        // Current month is PARTIAL — project the full-month pace so it reads
        // against complete months: cancels ÷ days elapsed × days in month.
        let pace = null;
        if (y === curY && m === curM) {
          const nowNY = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
          const dayNum = nowNY.getDate();
          const daysInM = new Date(y, m, 0).getDate();
          if (dayNum >= 3 && dayNum < daysInM) pace = (v.n / dayNum * daysInM) / v.den;   // too noisy the first couple days
        }
        return el('td', {
          class: 'px-2 py-1.5 tabular-nums cursor-pointer transition hover:brightness-95',
          style: { background: heat(pace != null ? pace : v.rate), color: '#323230', fontWeight: '600' },
          title: MONTHS_S[m - 1] + ' ' + y + ': ' + v.n + ' of ' + fmt.int(v.den) + ' churned'
            + (pace != null ? ' so far — trending to ' + (pace * 100).toFixed(2) + '% at the current pace (~' + Math.round(pace * v.den) + ' cancels by month-end)' : '')
            + (topReasons(y, m) ? ' — ' + topReasons(y, m) : '') + '. Click for the full breakdown.',
          onclick: () => openAttritionDrill(pop, y, m),
        }, (v.rate * 100).toFixed(2) + '%', el('span', { class: 'text-[9px] ml-1 whitespace-nowrap', style: { opacity: '.65' } }, '(' + fmt.int(v.n) + ' of ' + fmt.int(v.den) + ')'),
          pace != null && el('div', { class: 'text-[9px] font-bold', style: { opacity: '.75', marginTop: '1px' } },
            '→ ' + (pace * 100).toFixed(2) + '% pace'));
      });
      return el('tr', { class: 'border-t border-' },
        el('td', { class: 'px-2.5 py-1.5 font-semibold', style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card)', boxShadow: '1px 0 0 var(--border)' } }, MONTHS_S[m - 1]), ...cells);
    };
    // Header controls: every history year as a toggle chip + Table/Graph view.
    // Overlay + Timeline merged into one Graph view — any legacy stored
    // value ('graph' was Overlay, 'reasons' pre-merge) lands on it.
    const view = ['graph', 'timeline', 'reasons'].includes(state._churnSeasonView) ? 'timeline' : 'table';
    const yearsDrop = (() => {
      const wrap = el('div', { class: 'relative' });
      const panel = el('div', {
        class: 'card absolute p-1.5',
        style: { top: 'calc(100% + 6px)', right: '0', minWidth: '130px', maxHeight: '260px', overflowY: 'auto', zIndex: '40', boxShadow: 'var(--shadow-lg)', display: state._churnYearsOpen ? 'block' : 'none' },
      },
        ...yearsAvail.slice().sort((a, b) => b - a).map(y => {
          const on = yearsShown.includes(y);
          return el('button', {
            class: 'w-full flex items-center gap-2 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer text-left transition hover:brightness-95',
            style: { color: 'var(--text)', background: on ? 'var(--card-2)' : 'transparent' },
            onclick: (e) => {
              e.stopPropagation();
              const next = on ? yearsShown.filter(x => x !== y) : [...yearsShown, y];
              state._churnSeasonYears = next.length ? next : [y];
              state._churnYearsOpen = true;   // keep the panel open while picking
              mountApp();
            },
          }, el('span', { style: { fontSize: '13px' } }, on ? '☑' : '☐'), el('span', {}, String(y)));
        }));
      const btn = el('button', {
        class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer border flex items-center gap-1.5 transition hover:brightness-95',
        style: yearsShown.length > 1
          ? { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--accent)' }
          : { borderColor: 'var(--border-2)', color: 'var(--text)' },
        title: 'Pick which years show as columns / overlay lines',
        onclick: (e) => {
          e.stopPropagation();
          const open = panel.style.display === 'block';
          panel.style.display = open ? 'none' : 'block';
          state._churnYearsOpen = !open;
          if (!open) { clampDropdownPanel(panel); setTimeout(() => document.addEventListener('mousedown', function closer(ev) {
            if (wrap.contains(ev.target)) return;
            panel.style.display = 'none'; state._churnYearsOpen = false;
            document.removeEventListener('mousedown', closer);
          }), 0); }
        },
      }, 'Years · ' + yearsShown.length);
      if (state._churnYearsOpen) { clampDropdownPanel(panel); setTimeout(() => document.addEventListener('mousedown', function closer(ev) {
        if (!wrap.isConnected) { document.removeEventListener('mousedown', closer); return; }
        if (wrap.contains(ev.target)) return;
        panel.style.display = 'none'; state._churnYearsOpen = false;
        document.removeEventListener('mousedown', closer);
      }), 0); }
      wrap.append(btn, panel);
      return wrap;
    })();
    const viewToggle = el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } },
      ...[['table', 'Table'], ['timeline', 'Graph']].map(([v, l]) => el('button', {
        class: 'px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition',
        style: view === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' },
        onclick: () => { state._churnSeasonView = v; mountApp(); },
      }, l)));
    // Month column frozen while the years swipe (per Isaac) — frozen-table
    // keeps it a real table on phones.
    const tableEl = () => el('div', { class: 'scroll-x' },
      el('table', { class: 'w-full text-xs frozen-table' },
        el('thead', { class: 'text-[10px] uppercase tracking-wider text-muted-' },
          el('tr', {},
            el('th', { class: 'text-left px-2.5 py-2 font-semibold', style: { position: 'sticky', left: 0, zIndex: 2, background: 'var(--card)', boxShadow: '1px 0 0 var(--border)' } }, 'Month'),
            ...yearsShown.map(y => el('th', { class: 'text-left px-2 py-2 font-semibold' }, String(y))))),
        el('tbody', {}, ...Array.from({ length: 12 }, (_, i) => monthRow(i + 1)),
          // ── TOTAL row (per Isaac): the year's monthly rates added up (≈ the
          // annual attrition the months compound to) with the cancels behind it.
          (() => {
            const tot = yearsShown.map(y => {
              let n = 0, rate = 0, months = 0;
              for (let m = 1; m <= 12; m++) { if (y === curY && m > curM) break; const v = rateOf(y, m); if (!v) continue; n += v.n; rate += v.rate; months++; }
              return months ? { n, rate, months, partial: y === curY } : null;
            });
            return el('tr', { class: 'border-t-2', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } },
              el('td', { class: 'px-2.5 py-2 font-black', style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card-2)', boxShadow: '1px 0 0 var(--border)' } }, 'Total'),
              ...tot.map((t, i) => t ? el('td', { class: 'px-2 py-2 tabular-nums font-black', title: MONTHS_S[0] + '–' + MONTHS_S[t.months - 1] + ' ' + yearsShown[i] + ': ' + fmt.int(t.n) + ' cancels · monthly rates added up' + (t.partial ? ' (year to date)' : '') },
                (t.rate * 100).toFixed(1) + '%', el('span', { class: 'text-[9px] ml-1', style: { opacity: '.65' } }, '(' + fmt.int(t.n) + ')'),
                t.partial ? el('div', { class: 'text-[9px] font-bold', style: { opacity: '.6', marginTop: '1px' } }, 'YTD') : null)
                : el('td', { class: 'px-2 py-2', style: { color: 'var(--text-subtle)' } }, '—')));
          })())));
    // ── TIMELINE — one continuous monthly churn line across all history,
    // draggable: grab the chart and pull forwards/backwards through time. ──
    // ── REASONS — MoM churn-rate contribution per cancellation reason:
    // each line = that reason's cancels ÷ book at month start, so lines are
    // comparable as the book grows and they SUM to the total monthly rate. ──
    const reasonTotals = (() => {
      const t = new Map();
      Object.values(reasonsByYm).forEach(rs => Object.entries(rs).forEach(([k, n]) => t.set(k, (t.get(k) || 0) + n)));
      return [...t.entries()].sort((a, b) => b[1] - a[1]);
    })();
    const selReasons = (() => {
      const all = reasonTotals.map(([k]) => k);
      const sel = Array.isArray(state._churnReasonSel) ? state._churnReasonSel.filter(r => all.includes(r)) : [];
      return sel.length ? sel : all.slice(0, 5);   // default: top 5 by volume
    })();
    const seriesDrop = (() => {
      const TOTAL_KEY = '__total__';
      const wrap = el('div', { class: 'relative' });
      const selNow = (Array.isArray(state._churnSeries) && state._churnSeries.length)
        ? state._churnSeries.filter(k => k === TOTAL_KEY || reasonTotals.some(([r]) => r === k))
        : [TOTAL_KEY];
      const rowFor = (key, labelTxt, count) => {
        const on = selNow.includes(key);
        return el('button', {
          class: 'w-full flex items-center gap-2 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer text-left transition hover:brightness-95',
          style: { color: 'var(--text)', background: on ? 'var(--card-2)' : 'transparent' },
          onclick: (e) => {
            e.stopPropagation();
            const next = on ? selNow.filter(x => x !== key) : [...selNow, key];
            state._churnSeries = next.length ? next : [TOTAL_KEY];
            state._churnSeriesOpen = true;
            mountApp();
          },
        }, el('span', { style: { fontSize: '13px' } }, on ? '☑' : '☐'),
           el('span', { class: 'flex-1 truncate' }, labelTxt),
           count != null && el('span', { class: 'tabular-nums', style: { color: 'var(--text-subtle)' } }, fmt.int(count)));
      };
      const panel = el('div', {
        class: 'card absolute p-1.5',
        style: { top: 'calc(100% + 6px)', right: '0', minWidth: '250px', maxHeight: '320px', overflowY: 'auto', zIndex: '40', boxShadow: 'var(--shadow-lg)', display: state._churnSeriesOpen ? 'block' : 'none' },
      },
        rowFor(TOTAL_KEY, 'Total churn rate', null),
        el('div', { class: 'px-2.5 pt-2 pb-0.5 text-[9px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, 'By cancellation reason'),
        ...reasonTotals.map(([r, n]) => rowFor(r, r, n)));
      const btn = el('button', {
        class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer border flex items-center gap-1.5 transition hover:brightness-95',
        style: selNow.length > 1 || selNow[0] !== TOTAL_KEY
          ? { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--accent)' }
          : { borderColor: 'var(--border-2)', color: 'var(--text)' },
        title: 'Pick what plots: the total churn rate and/or individual cancellation reasons (reason lines sum to the total)',
        onclick: (e) => {
          e.stopPropagation();
          const open = panel.style.display === 'block';
          panel.style.display = open ? 'none' : 'block';
          state._churnSeriesOpen = !open;
          if (!open) { clampDropdownPanel(panel); setTimeout(() => document.addEventListener('mousedown', function closer(ev) {
            if (wrap.contains(ev.target)) return;
            panel.style.display = 'none'; state._churnSeriesOpen = false;
            document.removeEventListener('mousedown', closer);
          }), 0); }
        },
      }, 'Series · ' + selNow.length);
      if (state._churnSeriesOpen) { clampDropdownPanel(panel); setTimeout(() => document.addEventListener('mousedown', function closer(ev) {
        if (!wrap.isConnected) { document.removeEventListener('mousedown', closer); return; }
        if (wrap.contains(ev.target)) return;
        panel.style.display = 'none'; state._churnSeriesOpen = false;
        document.removeEventListener('mousedown', closer);
      }), 0); }
      wrap.append(btn, panel);
      return wrap;
    })();
    // Window (zoom) — widen to 36mo/All and the seasonal humps stack up for
    // YoY reading; drag still pans within the window.
    const windowSel = el('select', {
      class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer',
      style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      title: 'How many months are visible at once',
      onchange: (e) => { state._churnWindow = e.target.value; state._churnPanStart = null; mountApp(); },
    }, ...[['12', '12 mo'], ['24', '24 mo'], ['36', '36 mo'], ['all', 'All']]
      .map(([v, l]) => { const o = el('option', { value: v }, l); if (String(state._churnWindow || 'all') === v) o.selected = true; return o; }));
    // (Trend overlay button removed, per Isaac — state._churnTrend stays off.)
    state._churnTrend = false;
    // Years filter for the Graph view — restrict the timeline to specific
    // years (empty = all history). Selected years plot back-to-back.
    const graphYearsSel = (Array.isArray(state._churnGraphYears) ? state._churnGraphYears.filter(y => yearsAvail.includes(y)) : []);
    const graphYearsDrop = (() => {
      const wrap = el('div', { class: 'relative' });
      const isAll = graphYearsSel.length === 0;
      const rowFor = (y) => {
        const on = isAll || graphYearsSel.includes(y);
        return el('button', {
          class: 'w-full flex items-center gap-2 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer text-left transition hover:brightness-95',
          style: { color: 'var(--text)', background: (!isAll && on) ? 'var(--card-2)' : 'transparent' },
          onclick: (e) => {
            e.stopPropagation();
            // From "All": clicking a year narrows to just that year.
            // Otherwise toggle; emptying the list goes back to All.
            const next = isAll ? [y] : (on ? graphYearsSel.filter(x => x !== y) : [...graphYearsSel, y]);
            state._churnGraphYears = next;
            state._churnGraphYearsOpen = true;
            state._churnPanStart = null;
            mountApp();
          },
        }, el('span', { style: { fontSize: '13px' } }, on ? '☑' : '☐'), el('span', {}, String(y)));
      };
      const panel = el('div', {
        class: 'card absolute p-1.5',
        style: { top: 'calc(100% + 6px)', right: '0', minWidth: '140px', maxHeight: '280px', overflowY: 'auto', zIndex: '40', boxShadow: 'var(--shadow-lg)', display: state._churnGraphYearsOpen ? 'block' : 'none' },
      },
        el('button', {
          class: 'w-full flex items-center gap-2 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer text-left transition hover:brightness-95',
          style: { color: 'var(--text)', background: isAll ? 'var(--card-2)' : 'transparent' },
          onclick: (e) => { e.stopPropagation(); state._churnGraphYears = []; state._churnGraphYearsOpen = true; state._churnPanStart = null; mountApp(); },
        }, el('span', { style: { fontSize: '13px' } }, isAll ? '☑' : '☐'), el('span', {}, 'All years')),
        el('div', { class: 'px-2.5 pt-2 pb-0.5 text-[9px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, 'Specific years'),
        ...yearsAvail.slice().sort((a, b) => b - a).map(rowFor));
      const btn = el('button', {
        class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer border flex items-center gap-1.5 transition hover:brightness-95',
        style: !isAll
          ? { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--accent)' }
          : { borderColor: 'var(--border-2)', color: 'var(--text)' },
        title: 'Restrict the graph to specific years (they plot back-to-back); All = the full history',
        onclick: (e) => {
          e.stopPropagation();
          const open = panel.style.display === 'block';
          panel.style.display = open ? 'none' : 'block';
          state._churnGraphYearsOpen = !open;
          if (!open) { clampDropdownPanel(panel); setTimeout(() => document.addEventListener('mousedown', function closer(ev) {
            if (wrap.contains(ev.target)) return;
            panel.style.display = 'none'; state._churnGraphYearsOpen = false;
            document.removeEventListener('mousedown', closer);
          }), 0); }
        },
      }, 'Years · ' + (isAll ? 'All' : graphYearsSel.length));
      if (state._churnGraphYearsOpen) { clampDropdownPanel(panel); setTimeout(() => document.addEventListener('mousedown', function closer(ev) {
        if (!wrap.isConnected) { document.removeEventListener('mousedown', closer); return; }
        if (wrap.contains(ev.target)) return;
        panel.style.display = 'none'; state._churnGraphYearsOpen = false;
        document.removeEventListener('mousedown', closer);
      }), 0); }
      wrap.append(btn, panel);
      return wrap;
    })();
    // YoY — stack the selected years Jan–Dec on ONE axis so the same months
    // line up (this is the old Overlay, reborn inside the Graph view). Color
    // = year; when multiple series are picked, dash pattern = series.
    const yoyOn = !!state._churnYoY;
    const yoyBtn = el('button', {
      class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer border transition hover:brightness-95',
      style: yoyOn
        ? { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--accent)' }
        : { borderColor: 'var(--border-2)', color: 'var(--text)' },
      title: 'Overlay the selected years Jan–Dec on the same axis — same months stack for year-over-year reading',
      onclick: () => { state._churnYoY = !state._churnYoY; mountApp(); },
    }, 'YoY');
    const yoyEl = () => (() => {
      const TOTAL_KEY = '__total__';
      const selSeries = (Array.isArray(state._churnSeries) && state._churnSeries.length)
        ? state._churnSeries.filter(k => k === TOTAL_KEY || reasonTotals.some(([r]) => r === k))
        : [TOTAL_KEY];
      const yrs = yearsAvail.slice(-5).slice().sort((a, b) => a - b);
      const nameOf = (k) => k === TOTAL_KEY ? 'Total churn' : k;
      const valOf = (key, y, m) => {
        if (y === curY && m > curM) return null;
        const ym = y + '-' + pad2(m);
        const den = bookAt[ym] || 0;
        if (den < 10) return null;
        return (key === TOTAL_KEY ? (cancelsByYm[ym] || 0) : ((reasonsByYm[ym] || {})[key] || 0)) / den;
      };
      const cid = 'chart-churn-yoy-' + String(label || 'main').replace(/[^a-z0-9]/gi, '-') + (inCompare ? '-cmp' : '');
      const palette2 = ['#DF643A', '#5F6C5B', '#323230', '#A78256', '#9C3F1E', '#8E9C8A', '#FFB899', '#C9B98A', '#3F4A3C', '#E8A06B', '#7C857A', '#6B2A12'];
      const DASHES = [[], [6, 4], [2, 3], [10, 4, 2, 4]];
      const hint = el('div', { class: 'px-4 pt-2 text-[10px]', style: { color: 'var(--text-subtle)' } },
        'Jan–Dec, one line per year — same months stack for YoY' + (selSeries.length > 1 ? ' · dash pattern = series' : ' · ' + nameOf(selSeries[0])));
      const wrapEl = el('div', { class: 'px-4 pb-4 pt-1', style: { position: 'relative', height: '280px' } }, el('canvas', { id: cid }));
      setTimeout(() => {
        if (typeof Chart === 'undefined') return;
        const cvs = document.getElementById(cid);
        if (!cvs) return;
        if (_chartInstances[cid]) { _chartInstances[cid].destroy(); delete _chartInstances[cid]; }
        const isDark = state.theme === 'dark';
        const txt = isDark ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.5)';
        const grid = isDark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)';
        const dsets = [];
        yrs.forEach((y, yi) => selSeries.forEach((key, si) => dsets.push({
          label: String(y) + (selSeries.length > 1 ? ' · ' + nameOf(key) : ''),
          data: Array.from({ length: 12 }, (_, mi) => valOf(key, y, mi + 1)),
          borderColor: y === curY ? '#DF643A' : palette2[yi % palette2.length],
          backgroundColor: 'transparent',
          borderWidth: y === curY ? 3 : 2,
          borderDash: DASHES[si % DASHES.length],
          spanGaps: true, tension: 0.3, pointRadius: 2.5, pointHoverRadius: 5, pointHitRadius: 10,
          _year: y, _key: key,
        })));
        _chartInstances[cid] = new Chart(cvs.getContext('2d'), {
          type: 'line',
          data: { labels: MONTHS_S, datasets: dsets },
          options: {
            responsive: true, maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: true },
            plugins: {
              legend: { position: 'bottom', labels: { color: txt, boxWidth: 10, font: { size: 10 }, usePointStyle: true } },
              tooltip: { callbacks: { label: (ctx) => {
                const y = ctx.dataset._year, key = ctx.dataset._key, m = ctx.dataIndex + 1;
                const ym = y + '-' + pad2(m);
                const den = bookAt[ym] || 0;
                const n = key === TOTAL_KEY ? (cancelsByYm[ym] || 0) : ((reasonsByYm[ym] || {})[key] || 0);
                return ctx.dataset.label + ': ' + (ctx.parsed.y * 100).toFixed(2) + '% (' + n + ' of ' + fmt.int(den) + ')';
              } } },
            },
            scales: {
              y: { beginAtZero: true, grid: { color: grid }, ticks: { color: txt, font: { size: 10 }, callback: (v) => (v * 100).toFixed(1) + '%' } },
              x: { grid: { display: false }, ticks: { color: txt, font: { size: 10 } } },
            },
          },
        });
      }, 50);
      return el('div', {}, hint, wrapEl);
    })();
    const timelineEl = () => (() => {
      const TOTAL_KEY = '__total__';
      const selSeries = (Array.isArray(state._churnSeries) && state._churnSeries.length)
        ? state._churnSeries.filter(k => k === TOTAL_KEY || reasonTotals.some(([r]) => r === k))
        : [TOTAL_KEY];
      const pad2b = (n) => String(n).padStart(2, '0');
      const seq = [];
      const _yrsFilter = graphYearsSel.length ? graphYearsSel : null;
      for (let y = minY; y <= curY; y++) for (let m = 1; m <= 12; m++) {
        if (y === curY && m > curM) break;
        if (_yrsFilter && !_yrsFilter.includes(y)) continue;
        const ym = y + '-' + pad2b(m);
        const den = bookAt[ym] || 0;
        seq.push({ ym, label: MONTHS_S[m - 1] + ' ' + String(y).slice(2), den, n: cancelsByYm[ym] || 0 });
      }
      let _first = 0;
      while (_first < seq.length && (seq[_first].den || 0) < 10) _first++;
      if (_first > 0) seq.splice(0, _first);
      const winPref = state._churnWindow || 'all';
      const VISIBLE = winPref === 'all' ? Math.max(6, seq.length) : Math.min(Number(winPref) || 24, Math.max(6, seq.length));
      const maxStart = Math.max(0, seq.length - VISIBLE);
      if (state._churnPanStart == null || state._churnPanStart > maxStart) state._churnPanStart = maxStart;
      const cid = 'chart-churn-timeline-' + String(label || 'main').replace(/[^a-z0-9]/gi, '-') + (inCompare ? '-cmp' : '');
      const palette = ['#DF643A', '#5F6C5B', '#323230', '#A78256', '#9C3F1E', '#8E9C8A', '#FFB899', '#C9B98A', '#3F4A3C', '#E8A06B', '#7C857A', '#6B2A12'];
      const hint = el('div', { class: 'px-4 pt-2 text-[10px]', style: { color: 'var(--text-subtle)' } },
        '↔ Drag to move through time · showing ' + VISIBLE + ' of ' + seq.length + ' months · reason lines are their share of the monthly rate and sum to the total');
      const wrapEl = el('div', { class: 'px-4 pb-4 pt-1', style: { position: 'relative', height: '280px' } },
        el('canvas', { id: cid, style: { cursor: 'grab', touchAction: 'pan-y' } }));
      setTimeout(() => {
        if (typeof Chart === 'undefined') return;
        const cvs = document.getElementById(cid);
        if (!cvs) return;
        if (_chartInstances[cid]) { _chartInstances[cid].destroy(); delete _chartInstances[cid]; }
        const isDark = state.theme === 'dark';
        const txt = isDark ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.5)';
        const grid = isDark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)';
        const windowOf = (start) => seq.slice(start, start + VISIBLE);
        // Least-squares fit over the visible window's non-null points →
        // a straight dashed line showing the direction of travel.
        const trendOf = (vals) => {
          const pts = vals.map((v, x) => [x, v]).filter(([, v]) => v != null);
          if (pts.length < 3) return null;
          const n = pts.length;
          const sx = pts.reduce((a, [x]) => a + x, 0), sy = pts.reduce((a, [, v]) => a + v, 0);
          const sxx = pts.reduce((a, [x]) => a + x * x, 0), sxy = pts.reduce((a, [x, v]) => a + x * v, 0);
          const den = n * sxx - sx * sx;
          if (!den) return null;
          const m = (n * sxy - sx * sy) / den, b = (sy - m * sx) / n;
          return { line: vals.map((_, x) => m * x + b), slope: m };
        };
        const dsBase = (start) => selSeries.map((key, i) => key === TOTAL_KEY
          ? {
              label: 'Total churn',
              data: windowOf(start).map(p => p.den >= 10 ? p.n / p.den : null),
              borderColor: '#DC2626', backgroundColor: 'rgba(220,38,38,.10)', fill: selSeries.length === 1,
              spanGaps: true, tension: 0.3, borderWidth: 2.5, pointRadius: 2, pointHoverRadius: 5, pointHitRadius: 10, order: 0,
            }
          : {
              label: key,
              data: windowOf(start).map(p => p.den >= 10 ? ((reasonsByYm[p.ym] || {})[key] || 0) / p.den : null),
              borderColor: palette[i % palette.length], backgroundColor: 'transparent',
              spanGaps: true, tension: 0.3, borderWidth: 2, pointRadius: 1.5, pointHoverRadius: 5, pointHitRadius: 10, order: 1,
            });
        const dsFor = (start) => {
          const base = dsBase(start);
          if (!state._churnTrend) return base;
          const trends = [];
          base.forEach(d => {
            const t = trendOf(d.data);
            if (!t) return;
            trends.push({
              label: d.label + ' trend',
              data: t.line,
              borderColor: d.borderColor, backgroundColor: 'transparent',
              borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 0,
              fill: false, tension: 0, order: 2, _slope: t.slope,
            });
          });
          return base.concat(trends);
        };
        const ch = new Chart(cvs.getContext('2d'), {
          type: 'line',
          data: { labels: windowOf(state._churnPanStart).map(p => p.label), datasets: dsFor(state._churnPanStart) },
          options: {
            responsive: true, maintainAspectRatio: false, animation: false,
            // Tooltip only when the cursor (or a tap) is ON a dot — not
            // anywhere in the plot. mode stays 'index' so hitting one dot
            // still shows every series for that month.
            interaction: { mode: 'index', intersect: true },
            plugins: {
              legend: { position: 'bottom', labels: { color: txt, boxWidth: 10, font: { size: 10 }, usePointStyle: true, filter: (item) => !/ trend$/.test(item.text) } },
              tooltip: { callbacks: { label: (ctx) => {
                if (/ trend$/.test(ctx.dataset.label)) {
                  const sl = (ctx.dataset._slope || 0) * 100;
                  return ctx.dataset.label + ': ' + (sl >= 0 ? '▲ +' : '▼ −') + Math.abs(sl).toFixed(3) + ' pts/mo';
                }
                const p = windowOf(state._churnPanStart)[ctx.dataIndex];
                if (!p) return ctx.dataset.label + ': ' + (ctx.parsed.y * 100).toFixed(2) + '%';
                const n = ctx.dataset.label === 'Total churn' ? p.n : ((reasonsByYm[p.ym] || {})[ctx.dataset.label] || 0);
                return ctx.dataset.label + ': ' + (ctx.parsed.y * 100).toFixed(2) + '% (' + n + ' of ' + fmt.int(p.den) + ')';
              } } },
            },
            scales: {
              y: { beginAtZero: true, grid: { color: grid }, ticks: { color: txt, font: { size: 10 }, callback: (v) => (v * 100).toFixed(1) + '%' } },
              x: { grid: { display: false }, ticks: { color: txt, font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: VISIBLE > 30 ? 24 : 12 } },
            },
          },
        });
        _chartInstances[cid] = ch;
        let dragging = false, startX = 0, startPan = 0;
        const repaint = () => {
          const w = windowOf(state._churnPanStart);
          ch.data.labels = w.map(p => p.label);
          ch.data.datasets = dsFor(state._churnPanStart);
          ch.update('none');
        };
        cvs.addEventListener('pointerdown', (e) => {
          dragging = true; startX = e.clientX; startPan = state._churnPanStart;
          cvs.style.cursor = 'grabbing';
          try { cvs.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
        });
        cvs.addEventListener('pointermove', (e) => {
          if (!dragging) return;
          const pxPerMonth = (ch.chartArea ? (ch.chartArea.right - ch.chartArea.left) : cvs.clientWidth) / VISIBLE;
          const delta = Math.round((startX - e.clientX) / Math.max(4, pxPerMonth));
          const next = Math.max(0, Math.min(maxStart, startPan + delta));
          if (next !== state._churnPanStart) { state._churnPanStart = next; repaint(); }
        });
        const endDrag = () => { dragging = false; cvs.style.cursor = 'grab'; };
        cvs.addEventListener('pointerup', endDrag);
        cvs.addEventListener('pointercancel', endDrag);
        cvs.addEventListener('pointerleave', endDrag);
      }, 50);
      return el('div', {}, hint, wrapEl);
    })();
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b border- flex items-center justify-between gap-2 flex-wrap' },
        el('div', {},
          el('h3', { class: 'card-h' }, 'Monthly Churn' + (label ? ' — ' + label : '') + (R ? ' · ' + R : ''))),
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          view === 'table' ? reasonSel : null,
          view === 'timeline' ? seriesDrop : null,
          (view === 'timeline' && !yoyOn) ? windowSel : null,
          view === 'timeline' ? yoyBtn : null,
          viewToggle,
          )),
      view === 'timeline' ? (yoyOn ? yoyEl() : timelineEl()) : tableEl(),
      // Why these totals differ from Blended attrition (per Isaac, Nov 24 — replaces the waterfall tie-out line). Same
      // book, same cancels, two different questions; the numbers below are computed, not typed.
      (!R && view === 'table') ? (() => {
        const explain = (y) => {
          const A = semMetric('annual_attrition')(rows, y); if (!A || !A.d) return null;
          let n = 0, rate = 0, first = null, last = null;
          for (let m = 1; m <= 12; m++) { if (y === curY && m > curM) break; const v = rateOf(y, m); if (!v) continue; n += v.n; rate += v.rate; const bk = v.den || null; if (bk) { if (first == null) first = bk; last = bk; } }
          if (!n) return null;
          const ytd = y === curY ? ' so far' : '';
          return el('div', {},
            el('b', { style: { color: 'var(--text)' } }, y + ytd + ': ' + (rate * 100).toFixed(1) + '% here vs ' + (A.value * 100).toFixed(1) + '% blended. '),
            'Blended follows only the ' + fmt.int(A.d) + ' subscriptions on the book Jan 1: ' + fmt.int(A.n) + ' of them left' + ytd + ' = ' + (A.value * 100).toFixed(1) + '%. ',
            'This table counts every cancel in the year, ' + fmt.int(n) + ', so it also has ' + fmt.int(Math.max(0, n - A.n)) + ' from customers who started during ' + y + '. ',
            (first && last ? 'And each month is divided by that month’s book, which went from ' + fmt.int(first) + ' to ' + fmt.int(last) + ' as new customers were added, then the monthly rates are added up.' : 'And each month is divided by that month’s book, then the monthly rates are added up.'));
        };
        const lines = [curY - 1, curY].map(explain).filter(Boolean);
        if (!lines.length) return null;
        return el('div', { class: 'px-4 py-2 border-t text-[11px] flex flex-col gap-1', style: { borderColor: 'var(--border)', color: 'var(--text-muted)' } },
          el('div', {}, el('span', { class: 'font-semibold', style: { color: 'var(--text)' } }, 'Why the totals here are not the Blended attrition numbers: '),
            'Blended attrition asks “of the customers we had on Jan 1, how many did we lose this year?” Monthly churn asks “each month, what share of that month’s customers left?” More cancels counted, on a base that grows all year.'),
          ...lines);
      })() : null);
  };

  // ── START-MONTH COHORTS — the retention side: do customers signed in
  // April stick better than October signups? Rows = the month a customer
  // STARTED (all years pooled); columns = survival at 3/12/24 months. ──
  const startCohortCard = (pop, label) => {
    const rows = _retenEff(pop);
    if (!rows.length) return null;
    // % still active (default) or the subscriptions LEFT at each horizon (per Isaac).
    const smMode = state._rtStartMonthMode === 'count' ? 'count' : 'pct';
    const smCell = (kept, eligible) => smMode === 'count' ? fmt.int(kept) : ((kept / eligible) * 100).toFixed(1) + '%';
    const today = new Date();
    const addM = (iso, n) => { const d = new Date(iso + 'T00:00'); d.setMonth(d.getMonth() + n); return d; };
    const HORIZONS = [3, 6, 9, 12, 18, 24];   // (6, 9, 18 added per Isaac, Sep 2026)
    // Per-row dates worked out ONCE per book (speed pass, Nov 2): the old code parsed the start date six times per
    // row for every horizon, twice over — ~1.3M Date objects a render. Same addM / setMonth arithmetic, same tests.
    const todayMs = today.getTime();
    let SC = _startCohortPre.get(rows);
    if (!SC || SC.day !== today.toDateString()) {
      const hz = new Map(), cx = new Map(); const byMonth = Array.from({ length: 12 }, () => []);
      for (const r of rows) {
        const d = new Date(r.initial_service + 'T00:00');
        if (isNaN(d)) continue;
        byMonth[d.getMonth()].push(r);
        hz.set(r, HORIZONS.map(h => { const x = new Date(d); x.setMonth(x.getMonth() + h); return x.getTime(); }));
        if (r._effCancel) cx.set(r, new Date(r._effCancel + 'T00:00').getTime());
      }
      SC = { day: today.toDateString(), hz, cx, byMonth }; _startCohortPre.set(rows, SC);
    }
    const { hz, cx, byMonth } = SC;
    const _elig = (r, i) => hz.get(r)[i] <= todayMs;
    const _kept = (r, i) => { const c = cx.get(r); return c === undefined || c >= hz.get(r)[i]; };
    const greenHeat = (pct) => `hsl(${Math.max(0, Math.min(120, pct * 120))}, 70%, 88%)`;
    // Rows (per Isaac, Nov 25 — "a pulse of how our accounts are doing by channel over time"): the month a customer
    // started, or the CHANNEL that brought them in. Channel = the Marketing tab's channel for the plan's FieldRoutes
    // source; a renewal plan counts under the channel of the customer's ORIGINAL plan (it is the same customer,
    // continuing), so "Renewal - Loyalty" is not a channel here. Channels with under 25 subs pool into one row.
    // Start year narrows both views to customers first serviced that year, to compare one year's intake with another.
    const smRows = state._rtStartRows === 'channel' ? 'channel' : 'month';
    const yearsAvail = [...new Set(rows.map(r => String(r.initial_service || '').slice(0, 4)).filter(y => /^20\d\d$/.test(y)))].sort().reverse();
    const smYear = yearsAvail.includes(String(state._rtStartYear || '')) ? String(state._rtStartYear) : '';
    const scoped = (smYear ? rows.filter(r => String(r.initial_service || '').slice(0, 4) === smYear) : rows).filter(r => hz.has(r));
    const chanOf = (r) => {
      if (typeof _mklChannelOfSource !== 'function') return reportingSourceOf(r);
      if (r.is_renewal_cont && r.origin_source) return (typeof _mklSaleChannel === 'function') ? _mklSaleChannel({ sold_by: r.origin_sold_by || '', subscription_source: (typeof retiredSourceName === 'function' ? retiredSourceName(r.origin_source) : r.origin_source) }) : _mklChannelOfSource(r.origin_source);
      return (typeof _mklSaleChannel === 'function') ? _mklSaleChannel(r) : _mklChannelOfSource(reportingSourceOf(r));
    };
    const medLifeOf = (cohort) => {
      const lives = cohort.filter(r => r._effCancel).map(r => { const a = new Date(r.initial_service + 'T00:00'), b = new Date(r._effCancel + 'T00:00'); return (isNaN(a) || isNaN(b)) ? null : Math.max(0, (b - a) / 2629800000); }).filter(v => v != null).sort((a, b) => a - b);
      return lives.length ? lives[Math.floor(lives.length / 2)] : null;
    };
    const what = (name) => smRows === 'channel' ? 'subs from ' + name : 'subs starting in ' + name;
    const groupRow = (name, cohort, total) => {
      const cells = HORIZONS.map((h, hi) => {
        const eligible = cohort.filter(r => _elig(r, hi));
        if (eligible.length < 25) return el('td', { class: total ? 'px-2 py-2' : 'px-2 py-1.5', style: { color: 'var(--text-subtle)' }, title: 'Fewer than 25 subs old enough for this horizon' }, '—');
        const kept = eligible.filter(r => _kept(r, hi));
        const pct = kept.length / eligible.length;
        return el('td', {
          class: total ? 'px-2 py-2 tabular-nums font-black' : 'px-2 py-1.5 tabular-nums',
          style: { background: greenHeat(pct), color: '#323230', fontWeight: total ? undefined : '600' },
          title: fmt.int(kept.length) + ' of ' + fmt.int(eligible.length) + ' ' + (total ? 'subs (all rows pooled)' : what(name)) + (smYear ? ', first serviced in ' + smYear + ',' : smRows === 'month' && !total ? ' (any year)' : '') + ' still active ' + h + ' months in',
        }, smCell(kept.length, eligible.length), smMode === 'count' ? el('span', { class: 'text-[9px] ml-1' + (total ? ' font-normal' : ''), style: { opacity: '.6' } }, '/ ' + fmt.int(eligible.length)) : null);
      });
      const medLife = medLifeOf(cohort);
      const drill = cohort.length && typeof openReportingDrillModal === 'function' ? () => openReportingDrillModal({ chartTitle: 'Retention · ' + name + (smYear ? ' · started ' + smYear : ''), sliceLabel: fmt.int(cohort.length) + ' subscription' + (cohort.length === 1 ? '' : 's'), rows: cohort, formatValue: fmt.usd0 }) : null;
      return el('tr', total ? { class: 'border-t-2', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } } : { class: 'border-t border-' },
        el('td', { class: total ? 'px-2.5 py-2 font-black' : 'px-2.5 py-1.5 font-semibold whitespace-nowrap' }, name),
        el('td', { class: (total ? 'px-2 py-2 tabular-nums font-bold' : 'px-2 py-1.5 tabular-nums') + (drill ? ' cursor-pointer underline' : ''), style: total ? {} : { color: 'var(--text-muted)' }, title: drill ? 'Click for the subscriptions' : '', onclick: drill }, fmt.int(cohort.length)),
        ...cells,
        el('td', { class: total ? 'px-2 py-2 tabular-nums' : 'px-2 py-1.5 tabular-nums', style: { color: 'var(--text-muted)' } }, medLife == null ? '—' : medLife.toFixed(1) + ' mo'));
    };
    let groups;
    if (smRows === 'channel') {
      const m = new Map(); for (const r of scoped) { const k = chanOf(r) || 'Unspecified'; (m.get(k) || m.set(k, []).get(k)).push(r); }
      const big = [...m.entries()].filter(([, v]) => v.length >= 25).sort((a, b) => b[1].length - a[1].length);
      const small = [...m.entries()].filter(([, v]) => v.length < 25);
      groups = big.map(([k, v]) => [k, v]);
      if (small.length) groups.push(['Other channels (' + small.length + ', under 25 subs each)', small.flatMap(([, v]) => v)]);
    } else {
      const bm = Array.from({ length: 12 }, () => []);
      for (const r of scoped) { const d = new Date(r.initial_service + 'T00:00'); if (!isNaN(d)) bm[d.getMonth()].push(r); }
      groups = bm.map((v, i) => [MONTHS_S[i], v]);
    }
    const seg = (opts, cur, set) => el('div', { class: 'inline-flex', style: { border: '1px solid var(--border-2)' } },
      ...opts.map(([k, l]) => el('button', { class: 'px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
        style: cur === k ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card)', color: 'var(--text-muted)' }, onclick: () => { set(k); mountApp(); } }, l)));
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b border- flex items-center justify-between gap-2 flex-wrap' },
        el('div', {},
          el('h3', { class: 'card-h' }, (smRows === 'channel' ? 'Retention by Channel' : 'Retention by Start Month') + (smYear ? ' · started ' + smYear : '') + (label ? ' — ' + label : '')),
          el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'Share of customers still active 3 to 24 months after their first service' + (smRows === 'channel' ? ' · by the channel that brought them in' : ''))),
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          seg([['month', 'Start month'], ['channel', 'Channel']], smRows, (k) => { state._rtStartRows = k; }),
          el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'Only customers first serviced in this year',
            onchange: (e) => { state._rtStartYear = e.target.value; mountApp(); } },
            el('option', { value: '', selected: !smYear }, 'All start years'), ...yearsAvail.map(y => el('option', { value: y, selected: smYear === y }, 'Started ' + y))),
          seg([['pct', '% kept'], ['count', 'Subs left']], smMode, (k) => { state._rtStartMonthMode = k; }),
          configInfoBtn('Retention by Start Month or Channel',
          'Rows are the calendar month a customer started, or the channel that brought them in (the Marketing tab’s channel for the plan’s FieldRoutes source; a renewal plan counts under the channel of the customer’s original plan). The 3 to 24 month columns show the share still active that long after their first service (or, with “Subs left”, how many of the eligible subs are still active) — only subs old enough for the horizon count, and a cell with fewer than 25 eligible subs shows a dash. “Started YYYY” keeps only customers first serviced that year. Median lifetime is measured on churned subs only (survivors would push it higher). Same attrition rules as everywhere: excluded reasons and 3-day ROR count as retained.'))),
      el('div', { class: 'scroll-x' },
        el('table', { class: 'w-full text-xs' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider text-muted-' },
            el('tr', {},
              el('th', { class: 'text-left px-2.5 py-2 font-semibold' }, smRows === 'channel' ? 'Channel' : 'Start Month'),
              el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Subs'),
              ...HORIZONS.map(h => el('th', { class: 'text-left px-2 py-2 font-semibold' }, h + ' Mo')),
              el('th', { class: 'text-left px-2 py-2 font-semibold', title: 'Median lifetime of the subs that churned' }, 'Med Life'))),
          el('tbody', {},
            ...groups.map(([k, v]) => groupRow(k, v, false)),
            // ALL row — everything shown, pooled, so each column is the true weighted average.
            groupRow('ALL', scoped, true)))));
  };

  // ── LTV — lifetime value by segment. LTV = monthly ARPU ÷ monthly churn
  // (trailing 24 months), i.e. avg monthly recurring $ × implied lifetime.
  // Segments: overall, contract lengths, top services, offices. ──
  const ltvCard = (pop, label) => {
    const rows = _retenEff(pop);
    if (!rows.length) return null;
    const pad2 = (n) => String(n).padStart(2, '0');
    const now = new Date();
    const curYL = now.getFullYear();
    const trailing = [];
    for (let i = 24; i >= 1; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); trailing.push(d.getFullYear() + '-' + pad2(d.getMonth() + 1)); }
    const segStats = (subset) => {
      if (!subset.length) return null;
      const startsByYm = {}, cancelsByYm = {};
      let minY = 9999;
      subset.forEach(r => {
        const s = String(r.initial_service).slice(0, 7);
        startsByYm[s] = (startsByYm[s] || 0) + 1;
        minY = Math.min(minY, Number(s.slice(0, 4)) || 9999);
        if (r._effCancel) { const c = String(r._effCancel).slice(0, 7); cancelsByYm[c] = (cancelsByYm[c] || 0) + 1; }
      });
      const bookAt = {};
      let book = 0;
      for (let y = minY; y <= curYL; y++) for (let m = 1; m <= 12; m++) {
        const ym = y + '-' + pad2(m);
        bookAt[ym] = book;
        book += (startsByYm[ym] || 0) - (cancelsByYm[ym] || 0);
      }
      let bm = 0, cc = 0;
      trailing.forEach(ym => { bm += bookAt[ym] || 0; cc += cancelsByYm[ym] || 0; });
      const arvSubs = subset.filter(r => Number(r.annual_recurring_value) > 0);
      const avgArv = arvSubs.length ? arvSubs.reduce((a, r) => a + Number(r.annual_recurring_value), 0) / arvSubs.length : 0;
      const churned = subset.filter(r => r._effCancel);
      const lives = churned.map(r => {
        const a = new Date(r.initial_service + 'T00:00'), b = new Date(r._effCancel + 'T00:00');
        return (isNaN(a) || isNaN(b)) ? null : Math.max(0, (b - a) / 2629800000);
      }).filter(v => v != null).sort((a, b) => a - b);
      const medLife = lives.length ? lives[Math.floor(lives.length / 2)] : null;
      const churn = bm > 0 ? cc / bm : null;
      // Implied lifetime capped at 10 years — a near-zero churn segment
      // otherwise prints a comedy LTV.
      const lifeMo = churn > 0 ? Math.min(120, 1 / churn) : (churn === 0 ? 120 : null);
      return {
        n: subset.length, avgArv, churn, bookMonths: bm, medLife,
        lifeMo, ltv: (lifeMo != null && avgArv > 0) ? (avgArv / 12) * lifeMo : null,
      };
    };
    const segs = [];
    segs.push({ section: 'Overall' });
    segs.push({ name: 'All recurring subs', s: segStats(rows) });
    segs.push({ section: 'By contract length' });
    [12, 18, 24].forEach(L => segs.push({ name: L + ' Months', s: segStats(rows.filter(r => (Number(r.agreement_length) || 0) === L)) }));
    segs.push({ section: 'By service (top 8 by subs)' });
    const svcCounts = new Map();
    rows.forEach(r => svcCounts.set(r.subscription, (svcCounts.get(r.subscription) || 0) + 1));
    [...svcCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
      .forEach(([svc]) => segs.push({ name: svc, s: segStats(rows.filter(r => r.subscription === svc)) }));
    segs.push({ section: 'By office' });
    const offCounts = new Map();
    rows.forEach(r => { const o = r.office_name || '—'; offCounts.set(o, (offCounts.get(o) || 0) + 1); });
    [...offCounts.entries()].sort((a, b) => b[1] - a[1])
      .forEach(([o]) => segs.push({ name: o, s: segStats(rows.filter(r => (r.office_name || '—') === o)) }));
    const money2 = fmt.usd0;
    // Column sort (click a header) — rows re-order WITHIN their section so
    // Overall / contract / service / office groups stay intact.
    const _sort = state._ltvSort || null;
    let segsSorted = segs;
    if (_sort && _sort.key) {
      const valFor = (g) => {
        if (!g.s) return _sort.key === 'name' ? g.name : -Infinity;
        switch (_sort.key) {
          case 'name':  return g.name;
          case 'n':     return g.s.n;
          case 'arv':   return g.s.avgArv || 0;
          case 'churn': return g.s.churn == null ? -Infinity : g.s.churn;
          case 'life':  return g.s.lifeMo == null ? -Infinity : g.s.lifeMo;
          case 'med':   return g.s.medLife == null ? -Infinity : g.s.medLife;
          case 'ltv':   return g.s.ltv == null ? -Infinity : g.s.ltv;
          default: return 0;
        }
      };
      const out = [];
      let buf = [];
      const flush = () => {
        if (!buf.length) return;
        buf.sort((a, b) => {
          const va = valFor(a), vb = valFor(b);
          const c = (typeof va === 'string' || typeof vb === 'string') ? String(va).localeCompare(String(vb)) : (va - vb);
          return _sort.dir === 'asc' ? c : -c;
        });
        for (const x of buf) out.push(x); buf = [];
      };
      segs.forEach(g => { if (g.section) { flush(); out.push(g); } else buf.push(g); });
      flush();
      segsSorted = out;
    }
    const bodyRows = segsSorted.map(g => {
      if (g.section) return el('tr', {}, el('td', { colspan: 7, class: 'px-2.5 pt-3 pb-1 text-[9px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, g.section));
      const s = g.s;
      const small = !s || s.n < 50 || s.bookMonths < 300;
      return el('tr', { class: 'border-t border-', style: { borderColor: 'var(--border)' } },
        el('td', { class: 'px-2.5 py-1.5 font-semibold truncate', style: { maxWidth: '220px' } }, g.name),
        el('td', { class: 'px-2 py-1.5 tabular-nums', style: { color: 'var(--text-muted)' } }, s ? fmt.int(s.n) : '—'),
        el('td', { class: 'px-2 py-1.5 tabular-nums', style: { color: 'var(--text-muted)' } }, s && s.avgArv ? money2(s.avgArv) : '—'),
        el('td', { class: 'px-2 py-1.5 tabular-nums' }, (s && s.churn != null && !small) ? (s.churn * 100).toFixed(2) + '%' : '—'),
        el('td', { class: 'px-2 py-1.5 tabular-nums' }, (s && s.lifeMo != null && !small) ? s.lifeMo.toFixed(0) + ' mo' + (s.lifeMo >= 120 ? '+' : '') : '—'),
        el('td', { class: 'px-2 py-1.5 tabular-nums', style: { color: 'var(--text-muted)' } }, (s && s.medLife != null) ? s.medLife.toFixed(1) + ' mo' : '—'),
        el('td', { class: 'px-2 py-1.5 tabular-nums font-black', style: (s && s.ltv != null && !small) ? { color: 'var(--accent)' } : { color: 'var(--text-subtle)' } },
          (s && s.ltv != null && !small) ? money2(s.ltv) : (small && s && s.n ? 'small sample' : '—')));
    });
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b border- flex items-center justify-between gap-2 flex-wrap' },
        el('div', {},
          el('h3', { class: 'card-h' }, '💎 LTV' + (label ? ' — ' + label : ''))),
        configInfoBtn('Lifetime Value',
          'Same population and churn rules as everything on this tab (recurring + serviced subs; excluded reasons and 3-day ROR count as retained). Monthly churn = countable cancels ÷ book-months over the TRAILING 24 MONTHS, per segment — so LTV reflects how the segment retains TODAY, not its whole history. Implied lifetime = 1 ÷ monthly churn, capped at 120 months. Avg ARV averages subs with a recurring value; LTV = monthly ARPU × implied lifetime. Median lifetime (churned subs only) is shown as the observed sanity check. Segments under 50 subs or 300 book-months show "small sample" — don\u2019t price a deal off those.')),
      el('div', { class: 'scroll-x' },
        el('table', { class: 'w-full text-xs' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider text-muted-' },
            el('tr', {},
              ...[['name', 'Segment'], ['n', 'Subs'], ['arv', 'Avg ARV'], ['churn', 'Mo Churn'], ['life', 'Implied Life'], ['med', 'Med Life (churned)'], ['ltv', 'LTV']].map(([k, h], i) => el('th', {
                class: 'text-left py-2 font-semibold cursor-pointer select-none hover:text-default ' + (i === 0 ? 'px-2.5' : 'px-2'),
                style: (_sort && _sort.key === k) ? { color: 'var(--accent)', fontWeight: '800' } : {},
                title: 'Sort by ' + h + ' (within each section)',
                onclick: () => {
                  const cur = state._ltvSort || {};
                  state._ltvSort = { key: k, dir: cur.key === k ? (cur.dir === 'desc' ? 'asc' : 'desc') : (k === 'name' ? 'asc' : 'desc') };
                  mountApp();
                },
              }, h)))),
          el('tbody', {}, ...bodyRows))));
  };

  // ── LAST RESORT RETENTION — do <$99-initial accounts stick worse? Same
  // population + effective-cancel rules as everything else on this tab.
  // Cohort-year rows keep the comparison honest (Last Resort sales skew
  // recent, so a single blended % would flatter them).
  // ── ATTRITION TRENDS — Performance-Trends-style chart for churn (per
  // Isaac): monthly attrition rate, year-over-year lines, with a metric
  // picker where Last Resort is one of the views. Same math as the
  // seasonality grid (cancels ÷ true book at month start, same-month
  // acquire-lose excluded), just drawn as lines.
  const LAST_RESORT_START = '2026-06-05';
  // Churn-timing drill (per Isaac): a breakdown by cancellation reason,
  // not a customer table — subs, ARR and share of each; a row opens the
  // accounts behind that reason.
  const openChurnReasonModal = (title, rs) => {
    const reasonOf = (r) => String(reportingCancelReasonOf(r) || 'Unspecified').trim() || 'Unspecified';
    const by = new Map();
    for (const r of rs) { const k = reasonOf(r); const g = by.get(k) || (by.set(k, { k, n: 0, arr: 0, rows: [] }), by.get(k)); g.n++; g.arr += Number(r.annual_recurring_value) || 0; g.rows.push(r); }
    const list = [...by.values()].sort((a, b) => b.n - a.n);
    const totN = rs.length, totArr = list.reduce((a, g) => a + g.arr, 0);
    const overlay = el('div', { class: 'modal-overlay' });
    const close = () => { overlay.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    const th = (t, right) => el('th', { class: 'px-3 py-1.5 text-[9px] uppercase tracking-widest font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)' } }, t);
    const td = (t, right, cls = '') => el('td', { class: 'px-3 py-1.5 text-xs ' + (right ? 'text-right tabular-nums ' : '') + cls }, t);
    const pctOf = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '—';
    const bar = (p) => el('span', { class: 'inline-block align-middle mr-2 rounded-full overflow-hidden', style: { width: '70px', height: '6px', background: 'var(--card-2)' } }, el('span', { class: 'block h-full', style: { width: Math.max(2, p) + '%', background: 'var(--accent)' } }));
    const modal = el('div', { class: 'card w-full max-w-3xl p-5 my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)' } },
      el('div', { class: 'flex items-start justify-between gap-3' },
        el('div', {}, el('h3', { class: 'card-h' }, title)),
        el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: close }, 'Close')),
      el('div', { class: 'overflow-x-auto mt-3' }, el('table', { class: 'w-full' },
        el('thead', { style: { background: 'var(--card-2)' } }, el('tr', {}, th('Reason'), th('Share'), th('Subs', true), th('% subs', true), th('ARR', true), th('% ARR', true))),
        el('tbody', {}, ...list.map(g => el('tr', { class: 'border-t cursor-pointer hover:brightness-95 transition', style: { borderColor: 'var(--border)' }, title: 'Click for the ' + g.n + ' account' + (g.n === 1 ? '' : 's'),
            onclick: () => openReportingDrillModal({ chartTitle: title + ' · ' + g.k, sliceLabel: g.n + ' counted cancel' + (g.n === 1 ? '' : 's'), rows: g.rows, formatValue: fmt.usd0 }) },
          td(el('span', { class: 'font-semibold' }, g.k)),
          td(bar(totN ? 100 * g.n / totN : 0)),
          td(fmt.int(g.n), true), td(pctOf(g.n, totN), true), td(fmt.usd0(g.arr), true), td(pctOf(g.arr, totArr), true))),
          el('tr', { class: 'border-t font-bold', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } }, td('Total'), td(''), td(fmt.int(totN), true), td('100%', true), td(fmt.usd0(totArr), true), td('100%', true))))));
    overlay.append(modal);
    document.body.append(overlay);
  };
  // ── CHURN TIMING (per Isaac, Sep 2026) — WHEN cancels get keyed in:
  // day-of-week × hour heatmap of counted cancels, with the two marginals
  // (by weekday, by hour). Hours are the branch's local clock (the sync
  // stamps canceled_at on the company clock, shifted per office the same
  // way sold_at is on the War Room). Window + reason pills; Subs / ARR.
  // Automated cancels (collections runs) show up as a single hot hour —
  // the reason pill lets you take them out to see the human pattern. ──
  const churnTimingCard = (pop, label) => {
    const rows = _retenEff(pop).filter(r => r._effCancel);
    const stamped = rows.filter(r => r.canceled_at && /^\d{4}-\d{2}-\d{2} \d{2}/.test(String(r.canceled_at)));
    const title = el('h3', { class: 'card-h' }, 'Churn Timing' + (label ? ' — ' + label : ''));
    if (!stamped.length) {
      return el('div', { class: 'card overflow-hidden' },
        el('div', { class: 'px-4 py-3 border-b', style: { borderColor: 'var(--border)' } }, title),
        el('div', { class: 'px-4 py-6 text-center text-[11px]', style: { color: 'var(--text-muted)' } }, 'Cancel times arrive with the next FieldRoutes sync (the snapshot only carried the cancel date until now).'));
    }
    // Window (per Isaac, Sep 23): one dropdown — today · this week · last
    // week · this month · last month · last 90 · last 12 months · YTD · all ·
    // custom (start / end). Weeks run Sun–Sat like the rest of the app.
    const WIN = [['today', 'Today'], ['week', 'This week'], ['lastweek', 'Last week'], ['month', 'This month'], ['lastmonth', 'Last month'], [90, 'Last 90 days'], [365, 'Last 12 months'], ['ytd', 'YTD'], ['all', 'All time'], ['custom', 'Custom…']];
    // Same presets as the sales dashboard (per Isaac, Oct 15); the older picks keep working if one is saved.
    if (typeof appRangeOptions === 'function') { const _o = appRangeOptions(); WIN.length = 0; for (const o of _o) WIN.push([o.id === 'all_time' ? 'all' : o.id === 'this_week' ? 'week' : o.id === 'last_week' ? 'lastweek' : o.id === 'this_month' ? 'month' : o.id === 'last_month' ? 'lastmonth' : o.id, o.label]); }
    const win = WIN.some(w => String(w[0]) === String(state._rtChurnWin)) ? state._rtChurnWin : 'month';
    const mode = state._rtChurnMode === 'arr' ? 'arr' : 'subs';
    const today = new Date(); const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const shift = (d, fn) => { const x = new Date(d); fn(x); return x; };
    const range = (() => {
      const t = iso(today);
      if (win === 'today') return [t, t];
      if (win === 'week') return [iso(shift(today, x => x.setDate(x.getDate() - x.getDay()))), t];
      if (win === 'lastweek') { const s0 = shift(today, x => x.setDate(x.getDate() - x.getDay() - 7)); return [iso(s0), iso(shift(s0, x => x.setDate(x.getDate() + 6)))]; }
      if (win === 'month') return [iso(new Date(today.getFullYear(), today.getMonth(), 1)), t];
      if (win === 'lastmonth') return [iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)), iso(new Date(today.getFullYear(), today.getMonth(), 0))];
      if (win === 'ytd') return [today.getFullYear() + '-01-01', t];
      if (win === 'all') return ['0000', '9999'];
      if ((win === 'yesterday' || win === 'this_year' || win === 'last_year' || /^year:\d{4}$/.test(String(win))) && typeof indicatorRangeBounds === 'function') { const b = indicatorRangeBounds(win); return [b.start, b.end]; }
      if (win === 'custom') return [state._rtChurnFrom || iso(shift(today, x => x.setDate(x.getDate() - 29))), state._rtChurnTo || t];
      return [iso(new Date(today.getTime() - (Number(win) - 1) * 86400000)), t];
    })();
    const inWin = stamped.filter(r => r._effCancel >= range[0] && r._effCancel <= range[1]);
    // Reason pills: every reason in the window, biggest first; "All" plus one-click exclude of the top automated one.
    const reasonOf = (r) => String(reportingCancelReasonOf(r) || 'Unspecified').trim() || 'Unspecified';
    const byReason = new Map(); inWin.forEach(r => byReason.set(reasonOf(r), (byReason.get(reasonOf(r)) || 0) + 1));
    const reasons = [...byReason.entries()].sort((a, b) => b[1] - a[1]);
    const rsel = state._rtChurnReason || 'all';
    const excl = state._rtChurnExcl || null;   // one reason hidden (e.g. collections)
    const use = inWin.filter(r => (rsel === 'all' || reasonOf(r) === rsel) && (!excl || reasonOf(r) !== excl));
    const val = (r) => mode === 'arr' ? (Number(r.annual_recurring_value) || 0) : 1;
    const fmtV = (v) => mode === 'arr' ? fmt.usdShort(v) : fmt.int(v);
    // Local day/hour.
    const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const local = (r) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(String(r.canceled_at)); if (!m) return null; const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]) + ((typeof _saleHourOffset === 'function') ? _saleHourOffset(r.office_name) : 0), Number(m[5])); return { day: (d.getDay() + 6) % 7, hour: d.getHours() }; };
    const grid = DAYS.map(() => Array(24).fill(0)), gridRows = DAYS.map(() => Array.from({ length: 24 }, () => []));
    const byDay = Array(7).fill(0), byHour = Array(24).fill(0);
    let tot = 0;
    for (const r of use) { const l = local(r); if (!l) continue; const v = val(r); grid[l.day][l.hour] += v; gridRows[l.day][l.hour].push(r); byDay[l.day] += v; byHour[l.hour] += v; tot += v; }
    const max = Math.max(1, ...grid.map(a => Math.max(...a)));
    // Hours shown: 6a–9p always; earlier/later only when something landed there.
    const hours = []; for (let h = 0; h < 24; h++) if ((h >= 6 && h <= 21) || byHour[h] > 0) hours.push(h);
    const hl = (h) => h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? h + 'a' : (h - 12) + 'p';
    const isDark = state.theme === 'dark';
    const cellBg = (v) => { if (!v) return 'transparent'; const t = Math.pow(v / max, 0.6); return 'rgba(223,100,58,' + (0.12 + 0.78 * t).toFixed(3) + ')'; };
    const cellFg = (v) => (v / max) > 0.55 ? '#fff' : 'var(--text)';
    const drill = (title2, rs) => rs.length ? () => openChurnReasonModal('Churn timing \u00b7 ' + title2, rs) : null;
    const pill = (on, txt, fn, ttl) => el('button', { class: 'rounded-full px-2 py-0.5 text-[10px] font-bold transition hover:brightness-95 shrink-0', title: ttl || '', style: on ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { background: 'var(--card-2)', color: 'var(--text-muted)', border: '1px solid var(--border)' }, onclick: fn }, txt);
    const winSel = el('select', { class: 'rounded-lg border px-2 py-0.5 text-[10px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      onchange: (e) => { const v = e.target.value; state._rtChurnWin = /^\d+$/.test(v) ? Number(v) : v; mountApp(); } },
      ...WIN.map(([k, l]) => el('option', { value: String(k), selected: String(win) === String(k) }, l)));
    const dateIn = (key, val) => el('input', { type: 'date', value: val, class: 'rounded-lg border px-1.5 py-0.5 text-[10px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      onchange: (e) => { if (e.target.value) { state[key] = e.target.value; mountApp(); } } });
    const controls = el('div', { class: 'flex items-center gap-1.5 flex-wrap' },
      pill(mode === 'subs', 'Subs', () => { state._rtChurnMode = 'subs'; mountApp(); }), pill(mode === 'arr', 'ARR', () => { state._rtChurnMode = 'arr'; mountApp(); }),
      el('span', { style: { width: '6px' } }),
      winSel,
      win === 'custom' ? dateIn('_rtChurnFrom', range[0]) : null, win === 'custom' ? el('span', { class: 'text-[10px] text-muted-' }, '–') : null, win === 'custom' ? dateIn('_rtChurnTo', range[1]) : null);
    const reasonSel = el('select', { class: 'rounded-lg border px-2 py-0.5 text-[10px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', maxWidth: '220px' },
      onchange: (e) => { state._rtChurnReason = e.target.value; state._rtChurnExcl = null; mountApp(); } },
      el('option', { value: 'all', selected: rsel === 'all' }, 'All reasons (' + inWin.length + ')'),
      ...reasons.map(([k, n]) => el('option', { value: k, selected: rsel === k }, k + ' (' + n + ')')));
    const topReason = reasons[0] ? reasons[0][0] : null;
    const exclBtn = rsel === 'all' && topReason ? pill(excl === topReason, (excl === topReason ? 'Showing without ' : 'Hide ') + topReason, () => { state._rtChurnExcl = excl === topReason ? null : topReason; mountApp(); }, 'Automated cancel runs land on one hour — take the biggest reason out to see the human pattern') : null;
    const th = (t) => el('th', { class: 'px-1 py-1 text-[9px] uppercase tracking-wider font-semibold text-center', style: { color: 'var(--text-muted)' } }, t);
    const heat = el('div', { class: 'overflow-x-auto' }, el('table', { class: 'w-full', style: { borderCollapse: 'separate', borderSpacing: '2px', fontSize: '10px' } },
      el('thead', {}, el('tr', {}, el('th', {}), ...hours.map(h => th(hl(h))), th('Total'))),
      el('tbody', {}, ...DAYS.map((d, di) => el('tr', {},
        el('td', { class: 'px-1 text-[10px] font-semibold whitespace-nowrap', style: { color: 'var(--text-muted)' } }, d),
        ...hours.map(h => { const v = grid[di][h], fn = drill(d + ' ' + hl(h), gridRows[di][h]); return el('td', { class: 'text-center tabular-nums', title: d + ' ' + hl(h) + ' · ' + fmtV(v) + (tot ? ' · ' + (100 * v / tot).toFixed(1) + '% of the window' : ''), style: { background: cellBg(v), color: cellFg(v), borderRadius: '3px', height: '26px', minWidth: '30px', cursor: fn ? 'pointer' : 'default', border: '1px solid ' + (v ? 'transparent' : 'var(--border)') }, onclick: fn }, v ? fmtV(v) : ''); }),
        (() => { const v = byDay[di], fn = drill(d, gridRows[di].flat()); return el('td', { class: 'text-center tabular-nums font-bold', style: { cursor: fn ? 'pointer' : 'default', color: 'var(--text)' }, onclick: fn }, v ? fmtV(v) : ''); })())),
        el('tr', {}, el('td', { class: 'px-1 text-[10px] font-bold', style: { color: 'var(--text-muted)' } }, 'Total'),
          ...hours.map(h => { const v = byHour[h], fn = drill(hl(h), gridRows.map(a => a[h]).flat()); return el('td', { class: 'text-center tabular-nums font-bold', style: { cursor: fn ? 'pointer' : 'default' }, onclick: fn }, v ? fmtV(v) : ''); }),
          el('td', { class: 'text-center tabular-nums font-black' }, fmtV(tot))))));
    // Marginal bars (Chart.js): share by weekday and by hour.
    const idD = 'churn-dow-' + (label || 'a').replace(/\W+/g, ''), idH = 'churn-hour-' + (label || 'a').replace(/\W+/g, '');
    const bars = (id, ttl) => el('div', {}, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mb-1', style: { color: 'var(--text-subtle)' } }, ttl), el('div', { style: { height: '120px' } }, el('canvas', { id })));
    setTimeout(() => {
      if (typeof Chart === 'undefined') return;
      const txt = isDark ? '#C9C9BE' : '#555', gridc = isDark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)';
      const mk = (id, labels, data, onIdx) => { const c = document.getElementById(id); if (!c) return; if (_chartInstances[id]) { _chartInstances[id].destroy(); delete _chartInstances[id]; }
        const mx = Math.max(...data), hi = data.map(v => v === mx && mx > 0 ? '#DF643A' : (isDark ? '#7C857A' : '#5F6C5B'));
        _chartInstances[id] = new Chart(c.getContext('2d'), { type: 'bar', data: { labels, datasets: [{ data, backgroundColor: hi, borderWidth: 0, borderRadius: 3, maxBarThickness: 22 }] },
          options: { responsive: true, maintainAspectRatio: false, onClick: (e, els) => { if (els && els.length) onIdx(els[0].index); },
            plugins: { legend: { display: false }, tooltip: { callbacks: { label: (x) => ' ' + fmtV(x.parsed.y) + (tot ? ' · ' + (100 * x.parsed.y / tot).toFixed(1) + '%' : '') } } },
            scales: { x: { grid: { display: false }, ticks: { color: txt, font: { size: 9 }, autoSkip: false, maxRotation: 0 } }, y: { beginAtZero: true, grid: { color: gridc }, ticks: { color: txt, font: { size: 9 }, callback: (v) => fmtV(v), maxTicksLimit: 4 } } } } }); };
      mk(idD, DAYS, byDay, (i) => { const fn = drill(DAYS[i], gridRows[i].flat()); if (fn) fn(); });
      mk(idH, hours.map(hl), hours.map(h => byHour[h]), (i) => { const h = hours[i]; const fn = drill(hl(h), gridRows.map(a => a[h]).flat()); if (fn) fn(); });
    }, 50);
    // One-line read: the busiest day and hour.
    const bd = byDay.indexOf(Math.max(...byDay)), bh = byHour.indexOf(Math.max(...byHour));
    const read = tot ? DAYS[bd] + ' is the heaviest day (' + (100 * byDay[bd] / tot).toFixed(0) + '%) and ' + hl(bh) + ' the heaviest hour (' + (100 * byHour[bh] / tot).toFixed(0) + '%)' + (excl ? ' · ' + excl + ' hidden' : '') : 'Nothing in this window.';
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b flex items-center justify-between gap-3 flex-wrap', style: { borderColor: 'var(--border)' } },
        el('div', {}, title),
        el('div', { class: 'flex items-center gap-2 flex-wrap' }, controls, reasonSel)),
      el('div', { class: 'grid grid-cols-1 lg:grid-cols-3 gap-4 p-4 items-start' },
        el('div', { style: { gridColumn: 'span 2 / span 2' }, class: 'churn-heat-col' }, heat),
        el('div', { class: 'flex flex-col gap-3' }, bars(idD, 'By weekday'), bars(idH, 'By hour'))));
  };
  const attritionTrendsCard = (pop, label) => {
    const rows = _retenEff(pop);
    if (!rows.length) return null;
    const pad2 = (n) => String(n).padStart(2, '0');
    const _isLR = (r) => Number(r.initial_price) < lastResortMin() && String(r.sold_date || r.initial_service || '') >= LAST_RESORT_START;
    // Metric pills — MULTI-SELECT (per Isaac): overlay any mix of series.
    // Color = metric, dash = year. Baseline = avg monthly attrition across
    // the selected PRIOR years, all accounts.
    const METRICS = [
      ['all',  'All',         (r) => true],
      ['lr',   'Last Resort', _isLR],
      ['std',  'Standard',    (r) => !_isLR(r)],
      ['base', 'Baseline'],
    ];
    const _validSegs = new Set(METRICS.map(([k]) => k));
    let segsSel = ['all'];
    // Monthly churn-rate lookup for an arbitrary subset — book-walk identical
    // to the seasonality card.
    const rateFnFor = (subsetFn) => {
      const rs = rows.filter(subsetFn);
      if (!rs.length) return () => null;
      const startsByYm = {}, cancelsByYm = {}, allCancelsByYm = {};
      let minY = 9999;
      rs.forEach(r => {
        const sYm = String(r.initial_service).slice(0, 7);
        startsByYm[sYm] = (startsByYm[sYm] || 0) + 1;
        minY = Math.min(minY, Number(sYm.slice(0, 4)) || 9999);
        if (r._effCancel) {
          const cYm = String(r._effCancel).slice(0, 7);
          allCancelsByYm[cYm] = (allCancelsByYm[cYm] || 0) + 1;
          if (sYm < cYm) cancelsByYm[cYm] = (cancelsByYm[cYm] || 0) + 1;
        }
      });
      if (minY === 9999) return () => null;
      const bookAt = {};
      let book = 0;
      const curY0 = new Date().getFullYear();
      for (let y = minY; y <= curY0; y++) for (let m = 1; m <= 12; m++) {
        const ym = y + '-' + pad2(m);
        bookAt[ym] = book;
        book += (startsByYm[ym] || 0) - (allCancelsByYm[ym] || 0);
      }
      return (y, m) => {
        const ym = y + '-' + pad2(m);
        const den = bookAt[ym] || 0;
        if (den < 10) return null;                       // tiny book = noise
        return (cancelsByYm[ym] || 0) / den * 100;
      };
    };
    const now = new Date(), curY = now.getFullYear(), curM = now.getMonth() + 1;
    const clip = (y, m, v) => (y === curY && m >= curM) ? null : v;   // current month partial → drop
    const MONTH_LBL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    // Year picker — every year the population has first-service data for.
    let _minY = 9999;
    rows.forEach(r => { const y = Number(String(r.initial_service).slice(0, 4)); if (y > 2000) _minY = Math.min(_minY, y); });
    const yearsAvail = [];
    for (let y = _minY; y <= curY; y++) yearsAvail.push(y);
    // Span dropdown (per Isaac): this year vs last year by default, or the
    // last 3 / 5 years. All accounts only — the Last Resort / Standard /
    // Baseline series are retired for now.
    const span = [2, 3, 5].includes(Number(state._retTrendSpan)) ? Number(state._retTrendSpan) : 2;
    let yearsSel = yearsAvail.slice(-span);
    yearsSel = [...yearsSel].sort((a, b) => a - b);
    let datasets = [];
    const isDark = state.theme === 'dark';
    const gray = isDark ? '#6b6b63' : '#B8B8AE';
    const SEG_COLORS = { all: isDark ? '#E6E6DC' : '#323230', lr: '#DC2626', std: '#DF643A' };
    // One colour per year (per Isaac — five dotted black lines were unreadable):
    // this year = charcoal, then orange, sage, blue, purple, teal going back.
    const YEAR_PALETTE = [isDark ? '#E6E6DC' : '#323230', '#DF643A', '#5F6C5B', '#2563EB', '#7C3AED', '#0D9488', '#CA8A04'];
    const _colorFor = (y) => YEAR_PALETTE[Math.min(YEAR_PALETTE.length - 1, Math.max(0, curY - y))];
    const _dashFor = (y) => y === curY ? [] : [];
    // Baseline: one dashed gray line — the selected PRIOR years averaged
    // (all accounts). Needs at least one pre-current year selected.
    if (segsSel.includes('base')) {
      const fAll = rateFnFor(() => true);
      const baseYears = yearsSel.filter(y => y < curY);
      if (baseYears.length) {
        const baseline = MONTH_LBL.map((_, i) => {
          const vals = baseYears.map(y => fAll(y, i + 1)).filter(v => v != null);
          return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
        });
        datasets.push({ label: 'Baseline avg ' + baseYears[0] + (baseYears.length > 1 ? '–' + baseYears[baseYears.length - 1] : ''), data: baseline, borderColor: gray, backgroundColor: gray, borderDash: [6, 4], borderWidth: 3 });
      }
    }
    METRICS.forEach(([k, lbl, fn]) => {
      if (k === 'base' || !segsSel.includes(k)) return;
      const f = rateFnFor(fn);
      yearsSel.forEach(y => {
        const data = MONTH_LBL.map((_, i) => clip(y, i + 1, f(y, i + 1)));
        if (!data.some(v => v != null)) return;
        const col = k === 'all' ? _colorFor(y) : SEG_COLORS[k];
        datasets.push({ label: lbl + ' ' + y, data, borderColor: col, backgroundColor: col, borderDash: _dashFor(y), borderWidth: y === curY ? 3 : 2 });
        // The month in progress (per Isaac, Oct 9): its rate so far as a lone dot, not joined to the line — the
        // line picks it up once the month closes.
        if (y === curY) { const v = f(curY, curM); if (v != null) {
          const pt = MONTH_LBL.map((_, i) => i === curM - 1 ? v : null);
          datasets.push({ label: lbl + ' ' + y + ' \u00b7 ' + MONTH_LBL[curM - 1] + ' so far', data: pt, borderColor: col, backgroundColor: isDark ? '#1f1f1d' : '#ffffff', borderWidth: 2, showLine: false, pointRadius: 5, pointHoverRadius: 7, _partial: true });
        } }
      });
    });
    const id = 'retAttrTrends' + (label ? '_' + String(label).replace(/\W/g, '') : '');
    const cvsWrap = el('div', { style: { position: 'relative', height: '240px', width: '100%' } });
    cvsWrap.append(el('canvas', { id }));
    setTimeout(() => {
      if (typeof Chart === 'undefined') return;
      const cvsEl = document.getElementById(id); if (!cvsEl) return;
      if (_chartInstances[id]) { _chartInstances[id].destroy(); delete _chartInstances[id]; }
      const txt = isDark ? '#C9C9BE' : '#555', grid = isDark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)';
      _chartInstances[id] = new Chart(cvsEl.getContext('2d'), {
        type: 'line',
        data: { labels: MONTH_LBL, datasets: datasets.map(d => ({ ...d, borderWidth: d.borderWidth || 2, tension: 0.3, fill: false, pointRadius: d.pointRadius != null ? d.pointRadius : 2, spanGaps: false })) },
        options: { responsive: true, maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: txt, boxWidth: 10, font: { size: 10 }, filter: (it, data) => !(data.datasets[it.datasetIndex] || {})._partial } },
            tooltip: { callbacks: { label: (c) => ' ' + c.dataset.label + ': ' + (c.parsed.y == null ? '—' : c.parsed.y.toFixed(2) + '%') } } },
          scales: { x: { ticks: { color: txt }, grid: { color: grid } },
                    y: { beginAtZero: true, ticks: { color: txt, callback: v => v + '%' }, grid: { color: grid } } } },
      });
    }, 50);
    return el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-center justify-between gap-2 flex-wrap mb-1' },
        el('div', {},
          el('h3', { class: 'card-h' }, 'Attrition Trends' + (label ? ' — ' + label : ''))),
        el('select', {
          class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer',
          style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
          onchange: (e) => { state._retTrendSpan = Number(e.target.value); mountApp(); },
        }, ...[[2, curY + ' vs ' + (curY - 1)], [3, 'Last 3 years'], [5, 'Last 5 years']].map(([v, l]) => el('option', { value: String(v), selected: span === v }, l)))),
      cvsWrap);
  };

  const lifetimeCard = (() => {
    // Reads the retention book and its COUNTED cancels (per Isaac) — the
    // steps card decides what is in; no card-level chips.
    const _yrL = state._rtAttrYear || 'all';
    const _yOfL = (r) => ymdYear(r.sold_date);
    const _isRenewL = (r) => reportingSourceClass(r.subscription_source) === 'renewal'
      || /^renewal\b/i.test(_normCancelReason(r.subscription_cancellation_reason));
    const _isOneL = (r) => /^\s*one[\s-]?time/i.test(String(r.subscription || ''))
      || ((Number(r.agreement_length) || 0) <= 1 && !/sentricon/i.test(String(r.subscription || '')));
    const rowsL = [];
    for (const r of _retenEff(popA)) {
      if (_yrL !== 'all' && _yOfL(r) !== _yrL) continue;
      if (!r.sold_date || !r._effCancel) continue;
      const t = Math.round((new Date(r._effCancel) - new Date(r.sold_date)) / 86400000);
      if (!(t >= 0 && t <= 4000)) continue;
      rowsL.push({ r, t });
    }
    if (!rowsL.length) return null;
    const _med = (arr) => { const s2 = [...arr].sort((a, b) => a - b); return s2[Math.floor((s2.length - 1) / 2)]; };
    const allT = rowsL.map(x => x.t);
    const medAll = _med(allT);
    const avgAll = allT.reduce((a, b) => a + b, 0) / allT.length;
    const moTxt = (d) => (d / 30.44).toFixed(1) + ' mo';
    // month-of-life histogram: every month out to the longest life in the
    // book (per Isaac, Sep 2026 — no 24+ bucket; the strip scrolls / drags
    // / swipes sideways instead).
    const lastMo = rowsL.reduce((m, x) => Math.max(m, Math.floor(x.t / 30)), 24);   // reduce, not Math.max(...rows) — Safari stack limit
    const buckets = Array.from({ length: lastMo + 1 }, () => []);
    for (const x of rowsL) buckets[Math.floor(x.t / 30)].push(x.r);
    const maxB = Math.max(...buckets.map(b => b.length), 1);
    const BAR_W = 26;   // px per month — 24 months ≈ one card width, the rest scrolls
    // ── Month insights (per Isaac, Oct 13): clicking a month explains WHY that
    // month loses customers — its cancel reasons and customer traits set
    // against every OTHER month of life — above the account list.
    const _lifeInsights = (i, b) => {
      const inM = new Set(b);
      const rest = rowsL.filter(x => !inM.has(x.r)).map(x => x.r);
      const pct = (a, d) => d ? a / d : 0;
      const P = (v) => (v * 100).toFixed(0) + '%';
      const pts = (d) => (d >= 0 ? '+' : '\u2212') + Math.abs(d * 100).toFixed(0) + ' pts';
      const avgMonth = rowsL.length / buckets.length;
      const reasonOf = (r) => String(r.subscription_cancellation_reason || '').trim() ? reportingCancelReasonOf(r) : '(no reason logged)';
      const tally = (rows, f) => { const m = new Map(); rows.forEach(r => { const k = f(r); m.set(k, (m.get(k) || 0) + 1); }); return m; };
      // Over / under-index: share in this month vs share in every other month.
      const lifts = (f, minN) => {
        const a = tally(b, f), o = tally(rest, f);
        return [...a.entries()].filter(([, n]) => n >= minN).map(([k, n]) => ({ k, n, sa: n / b.length, so: (o.get(k) || 0) / (rest.length || 1) }))
          .map(x => ({ ...x, d: x.sa - x.so })).sort((x, y) => y.d - x.d);
      };
      const minN = Math.max(3, Math.round(b.length * 0.02));
      const rs = lifts(reasonOf, minN);
      const isAp = (r) => { const v = String(r.customer_auto_pay == null ? '' : r.customer_auto_pay).trim(); return !!v && !/^(no|0|false|none)$/i.test(v); };
      const len = (r) => Number(r.agreement_length) || 0;
      const lifeD = (r) => (new Date(r._effCancel) - new Date(r.sold_date)) / 86400000;
      const traits = [
        ['On autopay', isAp],
        ['12-month contract', (r) => len(r) > 1 && len(r) < 18],
        ['18–24+ month contract', (r) => len(r) >= 18],
        ['Left inside their contract', (r) => len(r) > 1 && lifeD(r) < len(r) * 30.44],
        ['Door-to-door sale', (r) => /door\s*to\s*door/i.test(String(r.subscription_source || ''))],
        ['Sold by a sales rep', (r) => /sales\s*rep/i.test(String(r.sold_by_type || ''))],
        ['Still owes a balance', (r) => (Number(r.responsible_balance) || 0) > 0],
        ['Had 2+ services', (r) => (Number(r.subscription_completed_services) || 0) >= 2],
      ].map(([label, f]) => { const a = pct(b.filter(f).length, b.length), o = pct(rest.filter(f).length, rest.length); return { label, a, o, d: a - o }; });
      const arv = (rows) => rows.reduce((t, r) => t + (Number(r.annual_recurring_value) || 0), 0) / (rows.length || 1);
      const brs = lifts((r) => String(r.office_name || '\u2014'), minN).filter(x => x.d > 0.02).slice(0, 3);
      const svs = lifts((r) => String(r.subscription || '\u2014'), minN).filter(x => x.d > 0.02).slice(0, 3);
      // Plain-English read: the reasons and traits that most set this month apart.
      const say = [];
      const upR = rs.filter(x => x.d >= 0.03).slice(0, 2);
      if (upR.length) say.push(upR.map(x => '\u201c' + x.k + '\u201d is ' + P(x.sa) + ' of this month\u2019s cancels vs ' + P(x.so) + ' in other months').join('; ') + '.');
      const bigT = traits.filter(t => Math.abs(t.d) >= 0.05).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 2);
      bigT.forEach(t => say.push(t.label + ': ' + P(t.a) + ' of these cancels vs ' + P(t.o) + ' elsewhere (' + pts(t.d) + ').'));
      if (i >= 2 && i <= 5 && rs.some(x => /delinq|collect|financ|non.?pay/i.test(x.k) && x.d > 0)) say.push('This is the collections cliff: payment-driven reasons over-index here.');
      if (i >= 11 && i <= 13) say.push('Contract-end window: customers whose first agreement just ran out are free to leave.');
      if (!say.length) say.push('No reason or trait stands out much here \u2014 this month looks like the rest of the book.');
      const H = (t) => el('div', { class: 'text-[10px] uppercase tracking-widest font-bold mt-3 mb-1', style: { color: 'var(--text-muted)' } }, t);
      const bar = (d) => el('span', { style: { display: 'inline-block', height: '6px', width: Math.min(60, Math.abs(d) * 300) + 'px', background: d > 0 ? '#DC2626' : '#5F6C5B', verticalAlign: 'middle', marginLeft: '6px' } });
      const rowT = (cells, bold) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', fontWeight: bold ? '700' : '' } }, ...cells.map((c, j) => el('td', { class: 'px-2 py-1 tabular-nums' + (j ? ' text-right whitespace-nowrap' : ''), style: j === 3 ? { color: 'var(--text-muted)' } : {} }, c)));
      const tbl = (head, rows) => el('div', { class: 'overflow-x-auto' }, el('table', { class: 'w-full text-[11px]' },
        el('thead', {}, el('tr', { class: 'text-[9px] uppercase tracking-wider', style: { color: 'var(--text-muted)' } }, ...head.map((h, j) => el('th', { class: 'px-2 py-1 font-semibold ' + (j ? 'text-right' : 'text-left') }, h)))),
        el('tbody', {}, ...rows)));
      const reasonRows = rs.filter(x => Math.abs(x.d) >= 0.01).slice(0, 6).concat(rs.filter(x => x.d <= -0.02).slice(-2)).filter((x, k, a) => a.indexOf(x) === k)
        .map(x => rowT([x.k, fmt.int(x.n), P(x.sa), P(x.so), el('span', { style: { color: x.d > 0 ? '#DC2626' : '#5F6C5B', fontWeight: '700' } }, pts(x.d), bar(x.d))]));
      const traitRows = traits.map(t => rowT([t.label, P(t.a), P(t.o), '', el('span', { style: { color: Math.abs(t.d) < 0.02 ? 'var(--text-muted)' : t.d > 0 ? '#A9441F' : '#1D4ED8', fontWeight: '700' } }, pts(t.d))]))
        .concat([rowT(['Average ARR', fmt.usd0(arv(b)), fmt.usd0(arv(rest)), '', ''])]);
      // ── The story (per Isaac, Nov 24 — "what decisions do I need to make for the months where we have drop-off, and
      // are there trends"): what is driving this month, whether it is getting better or worse by start year, the plays
      // the data points to, and the active customers walking into this month right now. The comparison tables stay,
      // folded under "The detail".
      const bookAll = _retenEff(popA);
      const dayOf = (r) => r.sold_date ? Math.round(((r._effCancel ? new Date(r._effCancel) : new Date()) - new Date(r.sold_date)) / 86400000) : null;
      const arrSum = (rows) => rows.reduce((t, r) => t + (Number(r.annual_recurring_value) || 0), 0);
      // Trend: of the customers from each start year who REACHED this month of life, the share who cancelled in it.
      const byYear = new Map();
      for (const r of bookAll) {
        if (!r.sold_date) continue; const y = ymdYear(r.sold_date); if (!(y > 2000)) continue;
        const d = dayOf(r); if (d == null || d < 0) continue;
        const g = byYear.get(y) || byYear.set(y, { y, risk: 0, lost: 0 }).get(y);
        if (r._effCancel) { if (d >= i * 30) { g.risk++; if (d < (i + 1) * 30) g.lost++; } }
        else if (d >= (i + 1) * 30) g.risk++;   // still active and already past this month
      }
      const trend = [...byYear.values()].filter(g => g.risk >= 200).sort((a, b2) => a.y - b2.y).slice(-4).map(g => Object.assign(g, { rate: g.lost / g.risk }));
      const tFirst = trend[0], tLast = trend[trend.length - 1];
      const tDelta = trend.length >= 2 ? tLast.rate - trend[trend.length - 2].rate : null;
      const verdict = tDelta == null ? null : Math.abs(tDelta) < 0.002 ? ['Holding steady', 'var(--text-muted)'] : tDelta > 0 ? ['Getting worse', '#DC2626'] : ['Getting better', '#5F6C5B'];
      // Walking into this month now: active customers whose life is in the month before it or in it.
      const nowIn = bookAll.filter(r => !r._effCancel && r.sold_date && /active/i.test(String(r.subscription_status || '')) && (() => { const d = dayOf(r); return d >= (i - 1) * 30 && d < (i + 1) * 30; })());
      const owes = (r) => (Number(r.responsible_balance) || 0) > 0;
      const nowOwe = nowIn.filter(owes), nowNoAp = nowIn.filter(r => !isAp(r));
      // When in the year these cancels land (the busiest three-month stretch).
      const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const cal = new Array(12).fill(0); b.forEach(r => { const m = new Date(r._effCancel).getMonth(); if (m >= 0) cal[m]++; });
      let season = { s: 0, n: 0 }; for (let m = 0; m < 12; m++) { const n3 = cal[m] + cal[(m + 1) % 12] + cal[(m + 2) % 12]; if (n3 > season.n) season = { s: m, n: n3 }; }
      const seasonShare = b.length ? season.n / b.length : 0, seasonLbl = MN[season.s] + '–' + MN[(season.s + 2) % 12];
      // Plays the data points to (suggestions — each one says what triggered it).
      const T = (label) => traits.find(t => t.label === label) || { a: 0, o: 0, d: 0 };
      const R = (re) => rs.find(x => re.test(x.k));
      const plays = [];
      const rDel = R(/delinq|collect|non.?pay/i);
      if (rDel && rDel.sa >= 0.25) plays.push({ t: 'Catch missed payments before they become cancels',
        why: fmt.int(rDel.n) + ' of the ' + fmt.int(b.length) + ' cancels here (' + P(rDel.sa) + ') are ' + rDel.k + ' — ' + (rDel.d > 0.03 ? pts(rDel.d) + ' above other months. ' : '') + P(T('Still owes a balance').a) + ' still owe a balance, and ' + P(T('On autopay').a) + ' were on autopay, so most of them had a card on file that stopped working.',
        decide: 'Non-payment starts before the cancel date, so the save window is month ' + Math.max(1, i - 3) + '–' + Math.max(1, i - 1) + ' of life: a call or text at the first failed payment with a card-update link, and a set rule for when service pauses.' });
      if (T('Door-to-door sale').a >= 0.75 && seasonShare >= 0.45) plays.push({ t: 'Give door-to-door customers a reason to stay through ' + seasonLbl,
        why: P(T('Door-to-door sale').a) + ' of these cancels were door-to-door sales and ' + P(seasonShare) + ' of them landed in ' + seasonLbl + ' — month ' + i + ' of a summer sale falls there.',
        decide: 'Plan a touch before ' + MN[season.s] + ' for accounts sold the previous summer: what the off-season service covers, and an option to pause instead of cancel.' });
      if (i < 11 && T('Left inside their contract').a >= 0.8) plays.push({ t: 'Decide how mid-contract exits are handled',
        why: P(T('Left inside their contract').a) + ' of these customers left inside their agreement' + (T('18–24+ month contract').d > 0.05 ? ', and 18–24 month contracts are over-represented (' + P(T('18–24+ month contract').a) + ' vs ' + P(T('18–24+ month contract').o) + ' in other months) — the longer term is not holding them' : '') + '.',
        decide: 'Whether the early-cancel terms are enforced, offered as a save (downgrade or pause), or waived — and that the office applies it the same way every time.' });
      const rMoved = R(/^moved|moving|relocat/i);
      if (rMoved && rMoved.sa >= 0.1) plays.push({ t: 'Keep movers when the new address is in a branch area', why: fmt.int(rMoved.n) + ' cancels (' + P(rMoved.sa) + ') were customers moving.', decide: 'A transfer-of-service offer on the cancel call, and asking for the new address before the account is closed.' });
      const rSvc = rs.find(x => /not working|poor service|unhappy|dissatisf|service issue/i.test(x.k) && x.d > 0.02);
      if (rSvc) plays.push({ t: 'Fix service complaints before month ' + i, why: '“' + rSvc.k + '” is ' + P(rSvc.sa) + ' of these cancels vs ' + P(rSvc.so) + ' in other months.', decide: 'A free re-service and a manager call when a customer reports the product is not working in the two months before.' });
      if (i >= 11 && i <= 13) plays.push({ t: 'Work the renewal before the contract ends', why: 'This is the first-contract-ending window: customers are free to leave.', decide: 'Loyalty outreach 60 days before the term ends, on every account not yet renewed.' });
      if (brs.length) plays.push({ t: 'Start with ' + brs.map(x => x.k).join(' and '), why: brs.map(x => x.k + ' is ' + P(x.sa) + ' of these cancels vs ' + P(x.so) + ' of the rest').join('; ') + '.', decide: 'Pilot the plays above in ' + (brs.length > 1 ? 'these offices' : 'this office') + ' first, where the month-' + i + ' loss is heaviest.' });
      const stat = (k, v, sub, color) => el('div', { style: { flex: '1 1 150px', minWidth: 0, borderRadius: '10px', padding: '10px 12px', background: 'var(--card)' } },
        el('div', { class: 'text-[9px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, k),
        el('div', { class: 'text-xl font-black tabular-nums', style: { color: color || 'var(--text)' } }, v),
        el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, sub));
      const openNow = (title, rows2) => rows2.length ? () => openReportingDrillModal({ chartTitle: title, sliceLabel: fmt.int(rows2.length) + ' active account' + (rows2.length === 1 ? '' : 's'), rows: rows2, formatValue: (v) => fmt.usd0(v) }) : null;
      const nowBtn = (label, rows2, title) => el('button', { class: 'rounded-lg border px-3 py-1.5 text-[11px] font-bold', disabled: rows2.length ? null : true, style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', opacity: rows2.length ? '1' : '.5' }, onclick: openNow(title, rows2) }, label + ' →');
      // Is this a drop-off month at all? (per Isaac, Nov 24 — a month with one cancel was getting a full "decision"
      // write-up.) A drop-off = clearly above the months around it (three either side) AND enough cancels to read.
      const MIN_READ = 30;
      const nbOf = (m) => { let t = 0, k = 0; for (let j = m - 3; j <= m + 3; j++) { if (j === m || j < 0 || j >= buckets.length) continue; t += buckets[j].length; k++; } return k ? t / k : 0; };
      const nb = nbOf(i), mult = nb > 0 ? b.length / nb : null;
      const isDrop = b.length >= 50 && mult != null && mult >= 1.25;
      const drops = buckets.map((x, m) => ({ m, n: x.length, nb: nbOf(m) })).filter(x => x.n >= 50 && x.nb > 0 && x.n / x.nb >= 1.25).sort((a, c) => (c.n - c.nb) - (a.n - a.nb)).slice(0, 5).sort((a, c) => a.m - c.m);
      const dropLine = drops.length ? 'The drop-off months are ' + drops.map(x => 'month ' + x.m + ' (' + fmt.int(x.n) + ' cancels, ' + (x.n / x.nb).toFixed(1) + '\u00d7 the months around it)').join(', ') + '. Click one of those bars for what is driving it.' : '';
      if (b.length < MIN_READ) return el('div', { class: 'rounded-xl p-4 text-[13px]', style: { background: 'var(--card-2)' } },
        el('b', {}, fmt.int(b.length) + ' cancel' + (b.length === 1 ? '' : 's') + ' in month ' + i + ' \u2014 too few to read a pattern. '),
        el('span', { style: { color: 'var(--text-muted)' } }, 'The account' + (b.length === 1 ? ' is' : 's are') + ' listed below. ' + dropLine));
      const story = el('div', { class: 'flex flex-col gap-3' },
        el('div', { class: 'flex flex-wrap gap-2' },
          stat('Cancels in month ' + i, fmt.int(b.length), (mult != null ? mult.toFixed(1) + '\u00d7 the months around it \u00b7 ' : '') + (b.length / rowsL.length * 100).toFixed(1) + '% of all cancels', isDrop ? '#DC2626' : undefined),
          stat('ARR lost here', fmt.usd0(arrSum(b)), 'average ' + fmt.usd0(arv(b)) + ' per account'),
          tLast ? stat('Leave in this month', (tLast.rate * 100).toFixed(1) + '%', 'of ' + tLast.y + ' starts who reached it' + (verdict ? ' · ' + verdict[0].toLowerCase() : ''), verdict ? verdict[1] : undefined) : null,
          stat('In this window now', fmt.int(nowIn.length), 'active customers in month ' + Math.max(0, i - 1) + '–' + i + ' · ' + fmt.usd0(arrSum(nowIn)) + ' ARR')),
        el('div', {},
          H('What is driving it'),
          el('ul', { class: 'text-[12px] flex flex-col gap-1', style: { listStyle: 'disc', paddingLeft: '18px' } }, ...say.slice(0, 3).map(t => el('li', {}, t)),
            seasonShare >= 0.45 ? el('li', {}, P(seasonShare) + ' of these cancels happened in ' + seasonLbl + '.') : null)),
        trend.length >= 2 ? el('div', {},
          H('Trend · share of customers who reached month ' + i + ' and cancelled in it'),
          el('div', { class: 'flex flex-wrap items-end gap-3' },
            ...trend.map(g => el('div', { class: 'flex flex-col items-center', title: fmt.int(g.lost) + ' of ' + fmt.int(g.risk) + ' customers from ' + g.y + ' who reached month ' + i },
              el('div', { class: 'text-[11px] font-bold tabular-nums' }, (g.rate * 100).toFixed(1) + '%'),
              el('div', { style: { width: '46px', height: Math.max(3, Math.round(g.rate / Math.max(...trend.map(x => x.rate), 0.0001) * 46)) + 'px', background: g === tLast ? (verdict ? verdict[1] : 'var(--accent)') : 'var(--border-2)', borderRadius: '4px 4px 0 0' } }),
              el('div', { class: 'text-[10px] tabular-nums', style: { color: 'var(--text-muted)' } }, String(g.y)))),
            verdict ? el('div', { class: 'text-[12px] font-bold pb-3', style: { color: verdict[1] } }, verdict[0] + ': ' + (trend[trend.length - 2].rate * 100).toFixed(1) + '% → ' + (tLast.rate * 100).toFixed(1) + '% from ' + trend[trend.length - 2].y + ' to ' + tLast.y + ' starts'
              + (tLast.y === new Date().getFullYear() ? ' (' + tLast.y + ' is still filling in)' : '')) : null)) : null,
        !isDrop ? el('div', { class: 'text-[12px]', style: { borderRadius: '10px', padding: '10px 12px', background: 'var(--card)' } }, el('b', {}, 'Not a drop-off month. '), 'Month ' + i + ' loses about what the months around it lose, so there is no specific decision here. ' + dropLine) : null,
        (isDrop && plays.length) ? el('div', {},
          H('Decisions this points to'),
          el('div', { class: 'flex flex-col gap-2' }, ...plays.slice(0, 4).map((p, k) => el('div', { style: { borderRadius: '10px', padding: '10px 12px', background: 'var(--card)', borderLeft: '3px solid var(--accent)' } },
            el('div', { class: 'text-[13px] font-bold' }, (k + 1) + '. ' + p.t),
            el('div', { class: 'text-[12px] mt-0.5', style: { color: 'var(--text-muted)' } }, p.why),
            el('div', { class: 'text-[12px] mt-1' }, el('b', {}, 'Decide: '), p.decide))))) : null,
        el('div', {},
          H('Act now · active customers in month ' + Math.max(0, i - 1) + '–' + i + ' of life'),
          el('div', { class: 'flex flex-wrap gap-2 items-center' },
            nowBtn(fmt.int(nowOwe.length) + ' owe a balance', nowOwe, 'Active · month ' + Math.max(0, i - 1) + '–' + i + ' of life · owe a balance'),
            nowBtn(fmt.int(nowNoAp.length) + ' not on autopay', nowNoAp, 'Active · month ' + Math.max(0, i - 1) + '–' + i + ' of life · not on autopay'),
            nowBtn('All ' + fmt.int(nowIn.length), nowIn, 'Active · month ' + Math.max(0, i - 1) + '–' + i + ' of life'))));
      const detail = el('details', { class: 'mt-3' },
        el('summary', { class: 'text-[11px] font-bold cursor-pointer', style: { color: 'var(--text-muted)' } }, 'The detail · reasons and customer traits vs every other month'),
        H('Why they left · reasons vs every other month'),
        reasonRows.length ? tbl(['Reason', 'Cancels', 'This month', 'Other months', 'Gap'], reasonRows) : el('div', { class: 'text-[11px] text-muted-' }, 'Too few cancels to compare reasons.'),
        H('Who left · traits vs every other month'),
        tbl(['Trait', 'This month', 'Other months', '', 'Gap'], traitRows),
        (brs.length || svs.length) ? H('Over-represented this month') : null,
        (brs.length || svs.length) ? el('div', { class: 'text-[11px] flex flex-col gap-0.5' },
          brs.length ? el('div', {}, el('b', {}, 'Offices: '), brs.map(x => x.k + ' ' + P(x.sa) + ' (vs ' + P(x.so) + ')').join(' · ')) : null,
          svs.length ? el('div', {}, el('b', {}, 'Services: '), svs.map(x => x.k + ' ' + P(x.sa) + ' (vs ' + P(x.so) + ')').join(' · ')) : null) : null,
        el('div', { class: 'text-[10px] mt-3', style: { color: 'var(--text-muted)' } }, 'Shares are of the cancels in that month vs the cancels in every other month, same filters as the chart. Reasons need at least ' + minN + ' cancels to list.'));
      return el('div', { class: 'rounded-xl p-4', style: { background: 'var(--card-2)' } }, story, detail);
    };
    const barL = (b, i) => el('button', {
      class: 'flex flex-col shrink-0 cursor-pointer transition hover:brightness-110',
      style: { width: BAR_W + 'px', background: 'transparent', border: 'none', padding: '0 2px', height: '100%' },
      title: 'Month ' + i + ' of life — ' + fmt.int(b.length) + ' cancel' + (b.length === 1 ? '' : 's'),
      onclick: () => b.length && openReportingDrillModal({
        chartTitle: 'Cancelled in month ' + i + ' of customer life',
        sliceLabel: fmt.int(b.length) + ' account' + (b.length === 1 ? '' : 's'),
        summary: (() => { try { return _lifeInsights(i, b); } catch (e) { console.warn('[ridd] month insights', e); return null; } })(),
        rows: b, formatValue: (v) => fmt.usd0(v) }),
    }, el('div', {
      style: {
        height: (b.length ? Math.max(2, b.length / maxB * 84) : 0) + 'px',
        background: (i >= 2 && i <= 5) ? '#DC2626' : (i >= 11 && i <= 13) ? '#A9441F' : 'var(--accent)',
      } }));
    // by-reason lifetime table (merges trailing-period label variants)
    const byReason = {};
    for (const x of rowsL) {
      const k = String(x.r.subscription_cancellation_reason || '').trim() ? reportingCancelReasonOf(x.r) : '(no reason logged)';
      (byReason[k] = byReason[k] || []).push(x);
    }
    // Year-1 / year-2 weight (per Isaac, Sep 24): of every cancel that
    // happened in the first year of life, what share was THIS reason — and
    // the same for the second year (months 13–24).
    const _allY1 = rowsL.filter(x => x.t <= 365).length || 1;
    const _allY2 = rowsL.filter(x => x.t > 365 && x.t <= 730).length || 1;
    // Per-reason stats up front so the headers can sort on any of them.
    const statsOf = (k) => {
      const xs = byReason[k];
      const ts = xs.map(x => x.t);
      const med = _med(ts);
      const avg = ts.reduce((a, b) => a + b, 0) / ts.length;
      const in90 = ts.filter(t => t <= 90).length / ts.length;
      const in365 = ts.filter(t => t <= 365).length / _allY1;                 // this reason's share of ALL year-1 cancels
      const in730 = ts.filter(t => t > 365 && t <= 730).length / _allY2;      // …and of all year-2 cancels
      const arvs = xs.map(x => Number(x.r.annual_recurring_value) || 0);
      const avgArv = arvs.reduce((a, b) => a + b, 0) / (arvs.length || 1);
      const arrLost = arvs.reduce((a, b) => a + b, 0);
      // Where in the customer's life this reason strikes: month-of-life
      // histogram (0..35, 36+), its peak, and the share that left while
      // still inside their contract term (agreement_length months).
      const hist = new Array(37).fill(0);
      for (const t of ts) hist[Math.min(36, Math.floor(t / 30))]++;
      let peak = 0; for (let i = 1; i < hist.length; i++) if (hist[i] > hist[peak]) peak = i;
      let termN = 0, inTerm = 0;
      for (const x of xs) { const m = Number(x.r.agreement_length) || 0; if (m <= 1) continue; termN++; if (x.t < m * 30.44) inTerm++; }
      const inTermPct = termN ? inTerm / termN : null;
      return { xs, med, avg, in90, in365, in730, avgArv, arrLost, hist, peak, inTermPct, n: xs.length, share: xs.length / rowsL.length };
    };
    const _statCache = new Map();
    const S = (k) => { if (!_statCache.has(k)) _statCache.set(k, statsOf(k)); return _statCache.get(k); };
    const LCOLS = [
      { key: 'reason', label: 'Cancellation Reason', str: true, get: (k) => k.toLowerCase() },
      { key: 'n',      label: 'Cancels',      get: (k) => S(k).n,        tip: 'Counted cancels with this reason' },
      { key: 'share',  label: 'Share',        get: (k) => S(k).share,    tip: 'Share of every counted cancel' },
      { key: 'lost',   label: 'ARR lost',     get: (k) => S(k).arrLost,  tip: 'Annual recurring value that walked out with this reason' },
      { key: 'med',    label: 'Median Life',  get: (k) => S(k).med,      tip: 'Half left sooner, half later' },
      { key: 'peak',   label: 'Peak month',   get: (k) => S(k).peak,     tip: 'Month of customer life where this reason strikes most often' },
      { key: 'in365',  label: 'Yr 1 weight',  get: (k) => S(k).in365,    tip: 'Of every cancel in the first year of life, the share with this reason' },
      { key: 'in730',  label: 'Yr 2 weight',  get: (k) => S(k).in730,    tip: 'Of every cancel in the second year of life (months 13–24), the share with this reason' },
      { key: 'arv',    label: 'Avg ARV',      get: (k) => S(k).avgArv },
    ];
    if (!state._rtLifeSort) state._rtLifeSort = { key: 'n', dir: 'desc' };
    // Sort + expand/collapse repaint ONLY this table (per Isaac, Sep 24): a
    // full remount redrew every chart on the tab and the page jumped.
    let _tableRepaint = null;
    const sortedReasons = () => { const ls = state._rtLifeSort; const lc = LCOLS.find(c => c.key === ls.key) || LCOLS[1];
      return Object.keys(byReason).filter(k => byReason[k].length >= 10)
        .sort((a, b) => { const av = lc.get(a), bv = lc.get(b); const d = lc.str ? String(av).localeCompare(String(bv)) : av - bv; return ls.dir === 'asc' ? d : -d; }); };
    const rks = sortedReasons();
    const thL = (lab) => { const lsort = state._rtLifeSort; const c = LCOLS.find(x => x.label === lab); const on = c && lsort.key === c.key; return el('th', {
      class: 'text-left px-3 py-2 whitespace-nowrap cursor-pointer select-none' + (on ? ' font-black' : ''),
      style: on ? { color: 'var(--accent)' } : {}, title: ((c && c.tip) ? c.tip + ' · ' : '') + 'click to sort',
      onclick: () => { if (!c) return; state._rtLifeSort = on ? { key: c.key, dir: lsort.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: c.str ? 'asc' : 'desc' }; if (_tableRepaint) _tableRepaint(); else mountApp(); },
    }, lab + (on ? (lsort.dir === 'asc' ? ' ▲' : ' ▼') : '')); };
    const reasonRow = (k) => {
      const { xs, med, in365, in730, avgArv, arrLost, hist, peak, share } = S(k);
      return el('tr', {
        class: 'border-t cursor-pointer transition hover:brightness-95',
        style: { borderColor: 'var(--border)' },
        onclick: () => openReportingDrillModal({
          chartTitle: 'Customer lifetime — ' + k,
          sliceLabel: fmt.int(xs.length) + ' cancels · median ' + fmt.int(med) + ' days',
          rows: xs.map(x => x.r), formatValue: (v) => fmt.usd0(v) }),
      },
        el('td', { class: 'px-3 py-2 whitespace-nowrap font-semibold' }, k),
        el('td', { class: 'px-3 py-2 text-left tabular-nums' }, fmt.int(xs.length)),
        el('td', { class: 'px-3 py-2 text-left tabular-nums' }, (share * 100).toFixed(1) + '%'),
        el('td', { class: 'px-3 py-2 text-left tabular-nums font-bold' }, fmt.usd0(arrLost)),
        el('td', { class: 'px-3 py-2 text-left tabular-nums' }, fmt.int(med) + 'd',
          el('span', { class: 'text-[10px] font-normal text-muted-' }, ' · ' + moTxt(med))),
        el('td', { class: 'px-3 py-2 text-left tabular-nums font-bold', style: (peak >= 2 && peak <= 5) ? { color: '#DC2626' } : (peak >= 11 && peak <= 13) ? { color: '#A9441F' } : {} }, peak >= 36 ? '36+' : 'mo ' + peak),
        el('td', { class: 'px-3 py-2 text-left tabular-nums' }, (in365 * 100).toFixed(1) + '%'),
        el('td', { class: 'px-3 py-2 text-left tabular-nums' }, (in730 * 100).toFixed(1) + '%'),
        el('td', { class: 'px-3 py-2 text-left tabular-nums' }, fmt.usd0(avgArv)));
    };
    const statL = (lab, val, sub) => el('div', { class: 'text-left' },
      el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-bold' }, lab),
      el('div', { class: 'text-sm font-bold tabular-nums' }, val,
        sub ? el('span', { class: 'text-[10px] font-normal text-muted-' }, ' · ' + sub) : null));
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 flex items-center justify-between flex-wrap gap-3' },
        el('div', {},
          el('div', { class: 'font-display text-lg' }, 'Customer Lifetime'),
          el('div', { class: 'text-[11px] text-muted-' },
            'Sold date → cancel date for cancelled accounts · '
            + (_yrL === 'all' ? 'all years in the book' : 'sold ' + _yrL)
            + (office !== 'all' ? ' · ' + officeLabel(office) : '')
            + ' · click a month for why customers leave then, or a reason for its accounts.')),
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          statL('Median life', fmt.int(medAll) + 'd', moTxt(medAll)),
          statL('Average', fmt.int(Math.round(avgAll)) + 'd', moTxt(avgAll)),
          statL('Cancels', fmt.int(rowsL.length), null))),
      el('div', { class: 'px-4 pb-2' },
        // Scroll strip: native swipe on touch, click-and-drag with a mouse.
        (() => {
          const strip = el('div', { class: 'overflow-x-auto', style: { cursor: 'grab', scrollbarWidth: 'thin', WebkitOverflowScrolling: 'touch', overscrollBehaviorX: 'contain' } },
            el('div', { class: 'flex items-end', style: { height: '92px', width: (buckets.length * BAR_W) + 'px' } }, ...buckets.map(barL)),
            el('div', { class: 'flex pt-1', style: { width: (buckets.length * BAR_W) + 'px' } }, ...buckets.map((b, i) => el('div', {
              class: 'shrink-0 text-center text-[9px] text-muted- tabular-nums',
              style: { width: BAR_W + 'px' } }, (i % 3 === 0) ? String(i) : ''))));
          let down = false, sx = 0, sl = 0, moved = false;
          strip.addEventListener('mousedown', (e) => { down = true; moved = false; sx = e.pageX; sl = strip.scrollLeft; strip.style.cursor = 'grabbing'; });
          const end = () => { down = false; strip.style.cursor = 'grab'; };
          strip.addEventListener('mouseleave', end); strip.addEventListener('mouseup', end);
          strip.addEventListener('mousemove', (e) => { if (!down) return; const dx = e.pageX - sx; if (Math.abs(dx) > 3) moved = true; strip.scrollLeft = sl - dx; e.preventDefault(); });
          // A drag must not fire the bar's click at the end of it.
          strip.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
          return strip;
        })(),
        el('div', { class: 'flex items-center justify-between pt-1 text-[10px] text-muted-' },
          el('span', {}, 'Month of customer life at cancel \u00b7 drag or swipe for later months (to month ' + lastMo + ')'),
          el('span', { class: 'flex items-center gap-3' },
            el('span', { class: 'flex items-center gap-1' }, el('span', { style: { width: '8px', height: '8px', background: '#DC2626', display: 'inline-block' } }), 'collections cliff (mo 2–5)'),
            el('span', { class: 'flex items-center gap-1' }, el('span', { style: { width: '8px', height: '8px', background: '#A9441F', display: 'inline-block' } }), 'contract end (mo 11–13)')))),
      // By-reason table is collapsed by default (per Isaac, Sep 2026) —
      // click the bar to expand it under the chart.
      (() => {
        // Expand / collapse in the DOM (per Isaac, Sep 24 — a full remount
        // redrew every chart on the tab and the page jumped).
        let openR = state._rtLifeReasonsOpen === true;
        const tableWrap = el('div', { class: 'overflow-x-auto border-t', style: { borderColor: 'var(--border)', display: openR ? '' : 'none' } });
        let built = false;
        const build = (force) => { if (built && !force) return; built = true; tableWrap.replaceChildren(el('table', { class: 'w-full text-xs' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider text-muted-' }, el('tr', { style: { background: 'var(--card-2)' } }, ...LCOLS.map(c => thL(c.label)))),
          el('tbody', {}, ...sortedReasons().map(reasonRow)))); };
        _tableRepaint = () => build(true);
        if (openR) build();
        const arrow = el('span', { class: 'text-[10px] uppercase tracking-widest font-bold' }, (openR ? '\u25be ' : '\u25b8 ') + 'Lifetime by cancellation reason');
        const hint = el('span', { class: 'text-[10px] tabular-nums', style: { color: 'var(--text-muted)' } }, rks.length + ' reasons · ' + (openR ? 'click to collapse' : 'click to expand'));
        const bar = el('button', {
          class: 'w-full flex items-center justify-between gap-3 px-4 py-2.5 border-t text-left transition hover:brightness-95',
          style: { borderColor: 'var(--border)', background: 'var(--card-2)', color: 'var(--text)' },
          onclick: () => {
            openR = !openR; state._rtLifeReasonsOpen = openR;
            if (openR) build();
            tableWrap.style.display = openR ? '' : 'none';
            arrow.textContent = (openR ? '\u25be ' : '\u25b8 ') + 'Lifetime by cancellation reason';
            hint.textContent = rks.length + ' reasons · ' + (openR ? 'click to collapse' : 'click to expand');
          },
        }, arrow, hint);
        return el('div', {}, bar, tableWrap);
      })());
  })();

  const _pm = (l, f) => { const r = f(); _profMark(l); return r; };
  // "None" in the branch picker empties the book. Every card returns null on
  // an empty population, which made the tab look broken — so (per Isaac) the
  // cards stay put as blank shells until a branch is ticked again.
  const _bookEmpty = !popA.length;
  const _shell = (title, node) => node || (!_bookEmpty ? null : el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-4 py-3 border-b flex items-center justify-between gap-3', style: { borderColor: 'var(--border)' } },
      el('h3', { class: 'card-h' }, title),
      el('span', { class: 'text-[10px] tabular-nums', style: { color: 'var(--text-subtle)' } }, '0 subscriptions')),
    el('div', { class: 'px-4 py-6 text-center text-[11px]', style: { color: 'var(--text-subtle)' } }, 'No offices selected \u2014 tick an office on Attrition Steps.')));
  const renderSide = (data, pop, label, sideMark) => el('div', { class: 'flex flex-col gap-4' },
    // Matrix wants ~560px; when it can't have it (phones) the blended table
    // wraps underneath instead of both squeezing side by side.
    // (Cohort matrix hidden per Isaac, Sep 2026 — renderMatrix stays for when it comes back.)
    _shell('Attrition Trends', _pm('ret:trends', () => attritionTrendsCard(pop, label))),   // right under Attrition Steps (per Isaac, Sep 2026)
    // (Churn Timing moved to the bottom of the page, per Isaac, Nov 25.)
    _shell('Customer Lifetime', lifetimeCard),                       // Customer Lifetime follows the trends chart (per Isaac)
    _shell('Cohort Waterfall', _pm('ret:blended', () => renderBlended(pop))),
    _shell('Retention Curves', _pm('ret:curves', () => retentionCurvesCard(pop))),
    _shell('Monthly Churn', _pm('ret:seasonality', () => seasonalityCard(pop, label))),
    _shell('Retention by Start Month', _pm('ret:cohorts', () => startCohortCard(pop, label))));   // (LTV card retired per Isaac, Sep 2026)

  const body = inCompare
    ? el('div', { class: 'flex flex-col gap-4' },
        renderSide(waterfallA, popA, officeLabel(office), '__A__'),
        renderSide(waterfallB, popB, officeLabel(compareOffice), '__B__'))
    : renderSide(waterfallA, popA, null, '__A__');


  // ── ATTRITION BY REP TYPE (per Isaac) — who sold it: Door to Door,
  // Office Staff, Technician. Same population as the tab (office scope,
  // hidden-service/source filters, Steps 4-6 exclusions, serviced-only),
  // same cancel semantics: save-backs count Active, reason-excluded cancels
  // and (per the Overview toggle) 3-day RORs count as retained.
  // One card builder, two groupings (per Isaac, Sep 2026): by rep TYPE and by
  // SOURCE. Same population, same chips, same year picker — only the grouping
  // and the title change.
  // Drill summary (per Isaac, Sep 2026): more than a list of accounts —
  // the headline numbers, then where / when / why, each row drilling to
  // its own accounts.
  const _attrDrillSummary = (label, t) => {
    const arvOf = (rs) => rs.reduce((a, r) => a + (Number(r.annual_recurring_value) || 0), 0);
    const attr = t.subs ? t.cancelled / t.subs : null;
    const MS_D = 86400000;
    const lives = t.cxlRows.map(r => { const sd = r.sold_date ? new Date(r.sold_date) : null, cd = r._effCancel ? new Date(r._effCancel) : null; return sd && cd && !isNaN(sd) && !isNaN(cd) && cd >= sd ? (cd - sd) / MS_D : null; }).filter(v => v != null).sort((a, b) => a - b);
    const medLife = lives.length ? lives[Math.floor((lives.length - 1) / 2)] : null;
    const tile = (lab, val, sub, color) => el('div', { class: 'flex-1 px-3 py-2 rounded-xl', style: { background: 'var(--card-2)', minWidth: '120px' } },
      el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, lab),
      el('div', { class: 'text-lg font-black tabular-nums leading-tight', style: color ? { color } : {} }, val),
      sub ? el('div', { class: 'text-[10px] tabular-nums', style: { color: 'var(--text-muted)' } }, sub) : null);
    const group = (keyOf) => { const m = new Map(); for (const r of t.rows) { const k = keyOf(r); if (!m.has(k)) m.set(k, { subs: 0, cxl: 0, arv: 0, arvCxl: 0, rows: [], cxlRows: [] }); const g = m.get(k); g.subs++; g.arv += Number(r.annual_recurring_value) || 0; g.rows.push(r); if (r._effCancel) { g.cxl++; g.arvCxl += Number(r.annual_recurring_value) || 0; g.cxlRows.push(r); } } return [...m.entries()]; };
    const mini = (title, entries, opts = {}) => {
      const list = entries.sort((a, b) => (opts.sortKey ? String(b[0]).localeCompare(String(a[0])) : b[1].subs - a[1].subs)).slice(0, opts.limit || 8);
      const th = (x) => el('th', { class: 'px-2 py-1 text-[9px] uppercase tracking-wider font-semibold text-left whitespace-nowrap', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, x);
      const td = (x, o = {}) => el('td', { class: 'px-2 py-1 tabular-nums whitespace-nowrap text-left' + (o.bold ? ' font-bold' : ''), style: o.style || {} }, x);
      return el('div', { class: 'flex-1 min-w-0 rounded-xl border overflow-hidden', style: { borderColor: 'var(--border)', minWidth: '220px' } },
        el('div', { class: 'px-2 py-1.5 text-[10px] uppercase tracking-widest font-bold border-b', style: { color: 'var(--text-subtle)', borderColor: 'var(--border)' } }, title),
        el('table', { class: 'w-full text-[11px]' },
          el('thead', {}, el('tr', {}, th(opts.col || ''), th(opts.cxlOnly ? 'Cancels' : 'Subs'), opts.cxlOnly ? th('Share') : th('Cancelled'), opts.cxlOnly ? th('ARR lost') : th('Attrition'))),
          el('tbody', {}, ...list.map(([k, g]) => { const a = g.subs ? g.cxl / g.subs : null; return el('tr', { class: 'border-t cursor-pointer transition hover:brightness-95', style: { borderColor: 'var(--border)' }, title: 'Click for the accounts',
            onclick: (e) => { e.stopPropagation(); openReportingDrillModal({ chartTitle: label + ' · ' + title + ' · ' + k, sliceLabel: fmt.int((opts.cxlOnly ? g.cxlRows : g.rows).length) + ' accounts', rows: opts.cxlOnly ? g.cxlRows : g.rows, formatValue: (v) => fmt.usd0(v) }); } },
            td(k, { bold: true }),
            td(fmt.int(opts.cxlOnly ? g.cxl : g.subs)),
            opts.cxlOnly ? td(t.cancelled ? (g.cxl / t.cancelled * 100).toFixed(0) + '%' : '—') : td(fmt.int(g.cxl)),
            opts.cxlOnly ? td(fmt.usd0(g.arvCxl)) : td(a == null ? '—' : (a * 100).toFixed(1) + '%', { bold: true, style: a != null && a >= 0.35 ? { color: '#DC2626' } : a != null && a < 0.2 ? { color: 'var(--ok)' } : {} })); }))));
    };
    const yearOf = (r) => { const y = ymdYear(r.sold_date); return y != null ? String(y) : '—'; };
    const reasonOf = (r) => reportingCancelReasonOf(r) || 'Unspecified';
    const byReason = group(reasonOf).filter(([, g]) => g.cxl > 0).map(([k, g]) => [k, { ...g, subs: g.cxl }]);
    return el('div', { class: 'flex flex-col gap-3' },
      el('div', { class: 'flex gap-2 flex-wrap' },
        tile('Subs in the book', fmt.int(t.subs), fmt.usd0(arvOf(t.rows)) + ' ARR sold'),
        tile('Active', fmt.int(t.active), fmt.usd0(arvOf(t.rows.filter(r => !r._effCancel))) + ' ARR retained', 'var(--ok)'),
        tile('Cancelled', fmt.int(t.cancelled), fmt.usd0(arvOf(t.cxlRows)) + ' ARR lost', '#DC2626'),
        tile('Attrition', attr == null ? '—' : (attr * 100).toFixed(1) + '%', 'cancelled ÷ subs', attr != null && attr >= 0.35 ? '#DC2626' : undefined),
        tile('Median life', medLife == null ? '—' : (medLife / 30.44).toFixed(1) + ' mo', 'sold → cancel, cancelled subs')),
      el('div', { class: 'flex gap-3 flex-wrap' },
        mini('By office', group(r => (r.office_name || '').trim() || 'Unknown'), { col: 'Office' }),
        mini('By year sold', group(yearOf), { col: 'Year', sortKey: true }),
        mini('Why they left', byReason, { col: 'Reason', cxlOnly: true })));
  };
  // (Attrition Indicators card retired per Isaac, Oct 6: its groupings — Contract Length, Service Type, Source,
  // Rep Type, Rep — are a 'Rows' picker on the Cohort Waterfall now.)
  // the ones that renewed against the ones riding month-to-month.
  // -- Renewal Retention (per Isaac, rebuilt Sep 2026 as one plain table) --
  // Rows = each renewal type, all renewals, and the accounts that reached
  // contract end and rode month-to-month instead. Columns = the counts the
  // rate is built from, so every number can be checked. Group by type or by
  // the year the renewal was sold. Sentricon excluded (never renews).
  // -- Renewal Retention (per Isaac, Sep 2026: rebuilt as a survival
  // waterfall). Lifetime "cancelled ÷ subs" punished the older cohorts, so
  // every row now reads at the SAME horizons — % still active 3 / 6 / 9 /
  // 12 / 18 / 24 months after the renewal was sold. Month-to-month rides
  // the same horizons measured from contract end, so the comparison is
  // fair. Sentricon excluded.
  _profMark('ret:pre-renewalRet');
  const renewalRetentionCard = (() => {
    // Rebuilt at the CUSTOMER level (per Isaac, Oct 6 2026). A renewal is a
    // NEW subscription on a customer who was already with us on another plan
    // (the old plan is cancelled as the renewal starts), so judging the
    // renewal subscription alone hides the real question: do customers who
    // renew STAY LONGER than customers who reach the same point and don't?
    // Every subscription is linked by customer_id into one customer life:
    //   start  = their first service (or first sale)
    //   end    = the day their LAST subscription ended (still a customer
    //            while any subscription is active)
    //   Renewed       = bought at least one renewal-source subscription;
    //                   decision point = the day the first renewal was sold
    //   Did not renew = reached the end of their first contract still a
    //                   customer and never bought a renewal;
    //                   decision point = that contract end
    // Both groups are then read the same way: still a customer today, and
    // still a customer 12 / 24 months after the decision point (only counting
    // customers whose decision point is at least that old). Sentricon excluded.
    const nowMs = Date.now();
    const grp = 'type';   // By year retired per Isaac, Oct 14 — Renewals by cohort covers the year view
    const _sentR = (r) => /sentricon/i.test(String(r.subscription || ''));
    const _typeOf = (r) => { const src = String(r.subscription_source || '').trim(); const m = src.match(/renewal\s*[-–]\s*(.+)$/i) || src.match(/^(.+?)\s+renewal$/i); return m ? m[1].trim() : (src || 'Renewal'); };
    // Entity: the customer life (semantic layer) — serviced, non-Sentricon subscriptions linked by customer.
    const lives = semCustomerLives(popA, { include: (r) => !_sentR(r) && (Number(r.subscription_completed_services) || 0) > 0 });
    const renAnchor = (c) => c.firstRenewal.at, endAnchor = (c) => c.firstContract.end;
    // One group's numbers — every one a semantic-layer metric over the group's customers.
    const stat = (L, anchorOf) => {
      const K = semMetric('customer_retention')(L), H12 = semMetric('customer_survival_after')(L, anchorOf, 12, nowMs), H24 = semMetric('customer_survival_after')(L, anchorOf, 24, nowMs);
      const T = semMetric('customer_tenure');
      const gone = L.filter(c => !c.alive);
      return { n: K.d, here: K.n, left: K.d - K.n, h12n: H12.d, h12k: H12.n, h24n: H24.d, h24k: H24.n,
        tenure: T(L, nowMs).value, ageAt: T(L, nowMs, null, anchorOf).value, after: T(L, nowMs, anchorOf).value,
        rows: L.flatMap(c => c.subs), leftRows: gone.flatMap(c => c.subs) };
    };
    const gL = new Map(); const allL = [], m2mL = []; let noLink = 0;
    for (const c of lives.values()) {
      if (c.firstRenewal) {
        if (c.subs.length < 2) noLink++;
        const k = grp === 'year' ? String(new Date(c.firstRenewal.at).getFullYear()) : _typeOf(c.firstRenewal.row);
        if (!gL.has(k)) gL.set(k, []);
        gL.get(k).push(c); allL.push(c);
      } else if (semReachedContractEnd(c, nowMs)) m2mL.push(c);
    }
    const groups = new Map([...gL].map(([k, L]) => [k, stat(L, renAnchor)]));
    const all = stat(allL, renAnchor), m2m = stat(m2mL, endAnchor);
    // Renewal type picker (per Isaac, Nov 30): all renewals, or one renewal source at a time (Inbound, Loyalty,
    // Outbound, Service Pro Upsell). A customer belongs to the type of their FIRST renewal — the same renewal the
    // decision point is read from. Only the renewed side narrows; in-contract and month-to-month customers are the
    // comparison and stay whole. The Today mix is for every customer, so it is hidden while a type is picked.
    const renTypes = [...gL.entries()].map(([k, L]) => [k, L.length]).sort((a, b) => b[1] - a[1]);
    const selType = state._renRetType && gL.has(state._renRetType) ? state._renRetType : '';
    const renL = selType ? gL.get(selType) : allL;
    // Same-cohort comparison (per Isaac, Nov 19): the type rows above compare renewers with EVERY month-to-month
    // customer, which mixes 2021 lifers with 2025 sign-ups. Here each START YEAR (first service) is its own cohort:
    // the customers from that year who renewed vs the ones from the same year who reached contract end and rode
    // month-to-month — read at the same horizons, so the renewal's effect on attrition is apples to apples.
    // Four stages that together cover every contract customer (per Isaac, Nov 24). A customer is counted in each
    // stage they ENTERED, and "churned" is leaving DURING that stage, so the four rates read the same way:
    //   In contract  = signed a first contract; churned = left before that contract ended, without renewing
    //   M2M          = reached the end of the first contract still a customer, never renewed; churned = left since
    //   Renewed      = bought a renewal; churned = left before the renewal term ended
    //   Renewed M2M  = renewed, and outlived the renewal term; churned = left since
    // The Gap chip and the headline still compare ALL renewers (in term or after) with month-to-month.
    const _termEnd = (r) => { const len = Number(r.agreement_length) || 0; if (len <= 1) return null; const d = new Date(String(r.contract_signed_at || r.initial_service || r.sold_date || '').slice(0, 10) + 'T00:00'); if (isNaN(d)) return null; d.setMonth(d.getMonth() + len); return d.getTime(); };
    const _renEnd = (c) => { if (c._renEnd !== undefined) return c._renEnd; let e = null; for (const r of c.subs) { if (reportingSourceClass(r.subscription_source) !== 'renewal' && !r.is_renewal_cont) continue; const t = _termEnd(r); if (t != null && (e == null || t > e)) e = t; } return (c._renEnd = e != null ? e : c.firstRenewal.at); };
    const stage = (L, anchorOf, leftOf) => { const o = stat(L, anchorOf); const gone = L.filter(leftOf); o.left = gone.length; o.here = o.n - o.left; o.leftRows = gone.flatMap(c => c.subs); return o; };
    const icL = [...lives.values()].filter(c => c.firstContract);
    const rmL = renL.filter(c => { const e = _renEnd(c); return e <= nowMs && (c.alive || c.end == null || c.end > e); });
    const icStat = (L) => stage(L, (c) => c.start, (c) => !c.alive && !c.firstRenewal && c.end != null && c.end <= c.firstContract.end);
    const rtStat = (L) => stage(L, renAnchor, (c) => !c.alive && c.end != null && c.end <= _renEnd(c));
    const rmStat = (L) => stage(L, _renEnd, (c) => !c.alive);
    const byYear = new Map();
    const _yr = (c) => c.start != null ? String(new Date(c.start).getFullYear()) : null;
    const _put = (L, k) => { for (const c of L) { const y = _yr(c); if (!y) continue; (byYear.get(y) || byYear.set(y, { ren: [], m2m: [], ic: [], rm: [] }).get(y))[k].push(c); } };
    _put(renL, 'ren'); _put(m2mL, 'm2m'); _put(icL, 'ic'); _put(rmL, 'rm');
    const _four = (g) => ({ ren: stat(g.ren, renAnchor), m2m: stat(g.m2m, endAnchor), ic: icStat(g.ic), rt: rtStat(g.ren), rm: rmStat(g.rm) });
    const yearRows = [...byYear.keys()].sort((a, b) => b.localeCompare(a)).map(y => Object.assign({ y }, _four(byYear.get(y)))).filter(x => x.ren.n || x.m2m.n || x.ic.n);
    if (!all.n && !m2m.n) return null;
    const pct = (n, d) => d ? (n / d * 100).toFixed(1) + '%' : '—';
    const mo = (v) => v == null ? '—' : v.toFixed(1) + ' mo';
    const th = (t, right, help) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', /* left-justified (per Isaac, Oct 14) */ style: { color: 'var(--text-muted)', background: 'var(--card-2)' }, title: help || '' }, t);
    const td = (t, o = {}) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap text-left' + (o.left ? ' font-semibold' : '') + (o.bold ? ' font-black' : ''), style: { color: o.color, cursor: o.onclick ? 'pointer' : undefined }, onclick: o.onclick, title: o.title || '' }, t);
    const open = (title, n, rs) => rs.length ? () => openReportingDrillModal({ chartTitle: 'Renewal Retention · ' + title, sliceLabel: fmt.int(n) + ' customer' + (n === 1 ? '' : 's') + ' · one row per plan (a renewal and the plan it replaced are one row)', rows: rs, mergeRenewals: true, formatValue: (v) => fmt.usd0(v) }) : undefined;
    // One table (per Isaac, Nov 24 — Renewal Retention + Renewals by Cohort combined): one row per START YEAR. Renewed
    // vs month-to-month from the same year, as paired bars (churned · still here 12 months on) with the gap, and where
    // that cohort's active customers sit today (first contract / renewed under contract / renewed now M2M / never
    // renewed / no contract). Small groups are greyed (too few to read) and a horizon a cohort hasn't reached reads —.
    // Click a row for +24 mo, tenure and the mix counts; click any bar for the customers behind it.
    const MIN_N = 30, MIN_H = 20;
    const attr = (o) => o.n ? o.left / o.n : null;
    const sep = { borderLeft: '1px solid var(--border)' };
    const mix = typeof retenRenewalCohortCard === 'function' ? (() => { try { return retenRenewalCohortCard(popA, { dataOnly: true }); } catch (e) { return null; } })() : null;
    const mixOf = (y) => mix && !selType ? (y === 'All years' ? mix.tot : mix.years.find(g => String(g.yr) === String(y)) || null) : null;
    const C_REN = '#5F6C5B', C_M2M = '#DC2626', C_IC = '#4B5563', C_RM = '#A9441F';   // same colours as the Today bar
    const bar = (v, color, label, n, d, onclick, dim) => el('div', { class: 'flex items-center gap-2', style: { cursor: onclick ? 'pointer' : 'default', opacity: dim ? '.45' : '1' }, onclick, title: label + (d ? ' · ' + fmt.int(n) + ' of ' + fmt.int(d) : '') + (onclick ? ' · click for them' : '') },
      el('span', { class: 'text-[9px] font-bold whitespace-nowrap', style: { color, width: '70px' } }, label === 'Month-to-month' ? 'M2M' : label.toUpperCase()),
      el('span', { style: { position: 'relative', display: 'inline-block', width: '110px', height: '8px', background: 'var(--card-2)', borderRadius: '4px', overflow: 'hidden' } },
        v == null ? null : el('span', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: Math.max(1, Math.min(100, v * 100)) + '%', background: color, borderRadius: '4px' } })),
      el('span', { class: 'tabular-nums text-[11px] font-semibold', style: { minWidth: '44px' } }, v == null ? '—' : (v * 100).toFixed(1) + '%'));
    const gapChip = (d) => d == null ? el('span', { style: { color: 'var(--text-subtle)' } }, '—')
      : el('span', { class: 'rounded-full px-2 py-0.5 text-[11px] font-black tabular-nums', style: { background: d <= 0 ? 'rgba(95,108,91,.12)' : 'rgba(220,38,38,.12)', color: d <= 0 ? '#5F6C5B' : '#DC2626' }, title: 'Renewed churn minus month-to-month churn — green = renewers churn less' }, (d <= 0 ? '−' : '+') + Math.abs(d * 100).toFixed(1) + ' pts');
    const todayBar = (g, label) => {
      if (!g || !g.n) return el('span', { style: { color: 'var(--text-subtle)' } }, '—');
      return el('div', { class: 'flex items-center gap-2' },
        el('div', { style: { display: 'flex', width: '180px', height: '12px', borderRadius: '4px', overflow: 'hidden', background: 'var(--card-2)' } },
          ...mix.KEYS.filter(k => g.cnt[k]).map(k => el('span', { title: mix.LABEL[k] + ' · ' + fmt.int(g.cnt[k]) + ' (' + (g.cnt[k] / g.n * 100).toFixed(1) + '%) · click for them', style: { width: (g.cnt[k] / g.n * 100) + '%', background: mix.COLOR[k] === 'var(--text)' ? '#4B5563' : mix.COLOR[k], cursor: 'pointer' },
            onclick: (e) => { e.stopPropagation(); openReportingDrillModal({ chartTitle: 'Renewal Retention · ' + label + ' · ' + mix.LABEL[k], sliceLabel: fmt.int(g.rows[k].length) + ' subscriptions', rows: g.rows[k], formatValue: fmt.usd0 }); } }))),
        el('span', { class: 'tabular-nums text-[11px]', style: { color: 'var(--text-muted)' } }, fmt.int(g.n) + ' active'));
    };
    const h = (k, d) => d >= MIN_H ? k / d : null;
    const openKey = '_renRetOpen';
    const line = (label, X, strong) => {
      const R = X.ren, M = X.m2m, IC = X.ic, RT = X.rt, RM = X.rm;
      const a = attr(R), b = attr(M), d = (a != null && b != null && R.n >= MIN_N && M.n >= MIN_N) ? a - b : null;
      const small = !strong && (R.n < MIN_N || M.n < MIN_N);
      const isOpen = !!(state[openKey] || {})[label];
      const toggle = () => { state[openKey] = Object.assign({}, state[openKey] || {}, { [label]: !isOpen }); mountApp(); };
      const g = mixOf(label);
      const tr = el('tr', { class: 'border-t cursor-pointer', style: { borderColor: strong ? 'var(--border-2)' : 'var(--border)', background: strong ? 'var(--card-2)' : undefined, borderTopWidth: strong ? '2px' : undefined }, onclick: toggle, title: small ? 'Small cohort — fewer than ' + MIN_N + ' customers in a group, read with care' : 'Click for +24 months, tenure and today’s mix' },
        el('td', { class: 'px-3 py-2 whitespace-nowrap ' + (strong ? 'font-black' : 'font-semibold') }, (isOpen ? '▾ ' : '▸ ') + label),
        el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap', style: Object.assign({ opacity: small ? '.55' : '1' }, sep) },
          ...[[IC, C_IC, ' in contract'], [M, C_M2M, ' month-to-month'], [RT, C_REN, ' renewed'], [RM, C_RM, ' renewed, now M2M']].map(([o, c2, t]) => el('div', {}, el('span', { class: 'font-semibold', style: { color: c2 } }, fmt.int(o.n)), el('span', { style: { color: 'var(--text-muted)' } }, t)))),
        el('td', { class: 'px-3 py-2', style: sep },
          ...[[IC, C_IC, 'In contract'], [M, C_M2M, 'Month-to-month'], [RT, C_REN, 'Renewed'], [RM, C_RM, 'Renewed M2M']].map(([o, c2, t]) => bar(attr(o), c2, t, o.left, o.n, open(label + ' · ' + t.toLowerCase() + ' · churned', o.left, o.leftRows), !strong && o.n < MIN_N))),
        el('td', { class: 'px-3 py-2' }, gapChip(d)),
        el('td', { class: 'px-3 py-2', style: sep },
          ...[[IC, C_IC, 'In contract'], [M, C_M2M, 'Month-to-month'], [RT, C_REN, 'Renewed'], [RM, C_RM, 'Renewed M2M']].map(([o, c2, t]) => bar(h(o.h12k, o.h12n), c2, t, o.h12k, o.h12n, null, !strong && o.n < MIN_N))),
        selType ? null : el('td', { class: 'px-3 py-2', style: sep }, todayBar(g, label)));
      if (!isOpen) return [tr];
      const kv = (k, v) => el('div', { class: 'flex flex-col gap-0.5' }, el('span', { class: 'text-[9px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, k), el('span', { class: 'tabular-nums text-[12px] font-semibold' }, v));
      const p = (k, d0) => d0 >= MIN_H ? (k / d0 * 100).toFixed(1) + '%' : '—';
      const mo = (v) => v == null ? '—' : v.toFixed(1) + ' mo';
      const detail = el('tr', { style: { background: 'var(--card-2)' } }, el('td', { colspan: selType ? '5' : '6', class: 'px-6 py-3' },
        el('div', { class: 'flex flex-wrap gap-x-6 gap-y-3' },
          kv('Still here +24 mo · renewed / M2M', p(R.h24k, R.h24n) + ' / ' + p(M.h24k, M.h24n)),
          kv('Tenure · renewed / M2M', mo(R.tenure) + ' / ' + mo(M.tenure)),
          kv('Churned · in contract / M2M / renewed / renewed M2M', [IC, M, RT, RM].map(o => fmt.int(o.left)).join(' / ')),
          kv('All renewers churned (in term or after)', fmt.int(R.left) + ' of ' + fmt.int(R.n)),
          ...(g ? mix.KEYS.map(k => kv(mix.LABEL[k], fmt.int(g.cnt[k]) + ' · ' + (g.n ? (g.cnt[k] / g.n * 100).toFixed(1) : '0') + '%')) : []),
          g && g.past ? kv('Renewed · past 1st term', (g.pastRen / g.past * 100).toFixed(1) + '%') : null)));
      return [tr, detail];
    };
    const tot = _four({ ren: yearRows.flatMap(x => byYear.get(x.y).ren), m2m: yearRows.flatMap(x => byYear.get(x.y).m2m), ic: yearRows.flatMap(x => byYear.get(x.y).ic), rm: yearRows.flatMap(x => byYear.get(x.y).rm) });
    const ta = attr(tot.ren), tb = attr(tot.m2m);
    const legend = mix ? el('div', { class: 'flex flex-wrap gap-x-3 gap-y-1 text-[10px]', style: { color: 'var(--text-muted)' } },
      ...mix.KEYS.map(k => el('span', { class: 'inline-flex items-center gap-1' }, el('span', { style: { width: '8px', height: '8px', borderRadius: '2px', background: mix.COLOR[k] === 'var(--text)' ? '#4B5563' : mix.COLOR[k], display: 'inline-block' } }), mix.LABEL[k]))) : null;
    const th2 = (t, help, withSep) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', style: Object.assign({ color: 'var(--text-muted)', background: 'var(--card-2)' }, withSep ? sep : {}), title: help || '' }, t);
    // The table (per Isaac, Nov 30). First cut: Renewed vs Not renewed over the whole start-year cohort. His note on
    // seeing it: "are we accurately measuring the cohorts in the same way? We should be measuring the customers that
    // have renewed and their LTV and tenure versus customers that don't renew… for the same year cohorts."
    // The whole-cohort cut was not like for like: "not renewed" held everyone still inside a first contract (who has
    // not had the chance to renew) and everyone who left before one ended, so a 2026 row read 0% renewed and the
    // renewers always looked better simply for having lasted long enough to renew. Now the comparison is only between
    // customers who REACHED THE RENEWAL POINT, from the same start year:
    //   Renewed       = bought a renewal (with a type picked: of that type, by their first renewal)
    //   Did not renew = reached the end of their first contract still a customer and never renewed
    // Everyone else in the cohort is counted but kept out of the comparison: still inside a first contract, left
    // before it ended, or never on a contract. Each side then reads the same way: still here today, cancelled,
    // average tenure (first service to today, or to their last day), months stayed after the decision (renewal date /
    // contract end), and an ESTIMATED lifetime value — each plan's yearly price × the years it ran, summed per
    // customer. That is plan price over time, not dollars collected (payments are not in this data).
    const simple = (() => {
      const YR = 365.25 * 86400000, ms = (d) => { if (!d) return null; const x = new Date(String(d).slice(0, 10) + 'T00:00').getTime(); return isNaN(x) ? null : x; };
      const ltvOf = (c) => { let t = 0; for (const r of c.subs) { const a = ms(r.initial_service || r.sold_date); if (a == null) continue; const b = r.subscription_date_canceled ? ms(r.subscription_date_canceled) : nowMs; if (b == null || b <= a) continue; t += (Number(r.annual_recurring_value) || 0) * (b - a) / YR; } return t; };
      const by = new Map();
      for (const c of lives.values()) { const y = _yr(c); if (!y) continue;
        const g = by.get(y) || by.set(y, { ren: [], non: [], inC: [], early: [], noC: [], other: [] }).get(y);
        if (c.firstRenewal) { (selType && _typeOf(c.firstRenewal.row) !== selType ? g.other : g.ren).push(c); continue; }
        if (!c.firstContract) { g.noC.push(c); continue; }
        if (semReachedContractEnd(c, nowMs)) g.non.push(c); else if (c.alive) g.inC.push(c); else g.early.push(c); }
      const pc = (n, d) => d ? (n / d * 100).toFixed(1) + '%' : '—';
      const mo1 = (v) => v == null ? '—' : v.toFixed(1) + ' mo';
      const subsOf = (L) => L.flatMap(c => c.subs);
      const S2 = (L, anchorOf) => { const o = stat(L, anchorOf); o.ltv = L.length ? L.reduce((t, c) => t + ltvOf(c), 0) / L.length : null; o.L = L; return o; };
      // Option A layout (per Isaac, Dec 31 — "lets roll with option a and then we might need to iterate on that"):
      // one bar per start year showing where every customer ended up (still in first contract / left before it
      // ended / never on a contract / renewed / did not renew), three headline reads on the right (renewal rate,
      // still-here lift, extra tenure) plus lifetime value, and every number still clickable to its customers.
      // Click the year for the full renewed vs did-not-renew numbers (the old table's cells), for checking.
      const C_INC = '#CFCAC0', C_EARLY = '#F2B8B1', C_NOC = '#E8E4DC', C_NON = '#E0662B', C_OTH = '#A7B3A3';
      const num = (n, onclick, color) => el('span', { class: 'font-semibold' + (onclick ? ' cursor-pointer underline' : ''), style: { color: color || undefined, textDecorationColor: 'var(--border-2)' }, onclick: onclick ? (e) => { e.stopPropagation(); onclick(); } : null, title: onclick ? 'Click for the customers' : '' }, fmt.int(n));
      const withPct = (n, d, onclick, color) => el('span', {}, num(n, onclick, color), el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, ' · ' + pc(n, d)));
      const kpi = (k, v, color, title) => el('div', { class: 'flex flex-col gap-0.5', style: { minWidth: '78px' }, title: title || '' },
        el('span', { class: 'text-[9px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, k),
        el('span', { class: 'tabular-nums text-base font-black', style: { color: color || 'var(--text)' } }, v));
      const openKeyA = '_renRetOpenA';
      const row = (label, g, strong) => { const all = g.ren.length + g.non.length + g.inC.length + g.early.length + g.noC.length + g.other.length; if (!all) return null;
        const R = S2(g.ren, renAnchor), N = S2(g.non, endAnchor), elig = R.n + N.n, small = !strong && (R.n < MIN_N || N.n < MIN_N);
        const o = (t, L) => open(label + ' · ' + t, L.length, subsOf(L));
        const segs = [[g.inC, C_INC, 'Still in first contract'], [g.early, C_EARLY, 'Left before it ended'], [g.noC, C_NOC, 'Never on a contract'], [g.ren, C_REN, 'Reached renewal · renewed'], [g.other, C_OTH, 'Renewed another way'], [g.non, C_NON, 'Reached renewal · did not renew']].filter(([L]) => L.length);
        const bar = el('div', { style: { display: 'flex', width: '100%', height: '24px', background: 'var(--card-2)', overflow: 'hidden', borderRadius: '3px' } },
          ...segs.map(([L, c, t]) => el('span', { style: { width: (L.length / all * 100) + '%', background: c, cursor: 'pointer' }, title: t + ' · ' + fmt.int(L.length) + ' (' + pc(L.length, all) + ') · click for them', onclick: (e) => { e.stopPropagation(); const f = o(t.toLowerCase(), L); if (f) f(); } })));
        const cap = el('div', { class: 'text-[11px] tabular-nums mt-1 leading-relaxed', style: { color: 'var(--text-muted)' } },
          num(all, o('all customers', [].concat(g.ren, g.non, g.inC, g.early, g.noC, g.other))), ' customers',
          g.inC.length ? [' · ', num(g.inC.length, o('still in first contract', g.inC)), ' in first contract'] : null,
          g.early.length ? [' · ', num(g.early.length, o('left before it ended', g.early)), ' left early'] : null,
          g.noC.length ? [' · ', num(g.noC.length, o('never on a contract', g.noC)), ' never on a contract'] : null,
          ' · ', elig ? num(elig, o('reached the renewal point', g.ren.concat(g.non))) : '0', ' reached renewal',
          elig ? [' → ', num(R.n, o('renewed', g.ren), C_REN), el('span', { style: { color: C_REN } }, ' renewed'), ', ', num(N.n, o('did not renew', g.non), C_NON), el('span', { style: { color: C_NON } }, ' didn’t')] : null,
          g.other.length ? [' · ', num(g.other.length, o('renewed another way', g.other)), ' renewed another way'] : null);
        const lift = (!small && R.n && N.n) ? (R.here / R.n - N.here / N.n) * 100 : null;
        const tl = (!small && R.tenure != null && N.tenure != null) ? R.tenure - N.tenure : null;
        const lv = (!small && R.ltv != null && N.ltv != null) ? R.ltv - N.ltv : null;
        const sgn = (v, d, u) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d) + u;
        const few = el('span', { style: { color: 'var(--text-subtle)' } }, elig ? 'too few' : '—');
        const kpis = el('div', { class: 'flex flex-wrap gap-x-4 gap-y-2', style: { flex: '0 1 380px' } },
          kpi('Renewal rate', elig ? pc(R.n, elig) : '—', null, elig ? fmt.int(R.n) + ' of ' + fmt.int(elig) + ' who reached the renewal point renewed' : 'Nobody has reached the end of a first contract yet'),
          kpi('Still-here lift', lift == null ? few : sgn(lift, 0, ' pts'), lift == null ? null : (lift >= 0 ? C_REN : C_M2M), 'Still here today · renewed ' + pc(R.here, R.n) + ' vs did not renew ' + pc(N.here, N.n)),
          kpi('Extra tenure', tl == null ? few : sgn(tl, 1, ' mo'), null, 'Average tenure · renewed ' + mo1(R.tenure) + ' vs did not renew ' + mo1(N.tenure)),
          kpi('Extra lifetime', lv == null ? few : (lv >= 0 ? '+' : '−') + fmt.usd0(Math.abs(lv)), null, 'Est. lifetime value · renewed ' + (R.ltv == null ? '—' : fmt.usd0(R.ltv)) + ' vs did not renew ' + (N.ltv == null ? '—' : fmt.usd0(N.ltv)) + ' (plan price over time, not dollars collected)'));
        const isOpen = !!(state[openKeyA] || {})[label];
        const toggle = () => { state[openKeyA] = Object.assign({}, state[openKeyA] || {}, { [label]: !isOpen }); mountApp(); };
        const pair = (k, a2, b2) => el('div', { class: 'flex flex-col gap-0.5', style: { minWidth: '150px' } },
          el('span', { class: 'text-[9px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, k),
          el('div', { class: 'tabular-nums text-[12px]' }, el('span', { class: 'text-[10px] font-bold', style: { color: C_REN, display: 'inline-block', width: '62px' } }, 'RENEWED'), a2),
          el('div', { class: 'tabular-nums text-[12px]' }, el('span', { class: 'text-[10px] font-bold', style: { color: C_NON, display: 'inline-block', width: '62px' } }, 'DIDN’T'), b2));
        const detail = isOpen && elig ? el('div', { class: 'flex flex-wrap gap-x-6 gap-y-3 px-3 py-3 mt-2', style: { background: 'var(--card-2)', borderRadius: '4px' } },
          pair('Customers', num(R.n, o('renewed', g.ren)), num(N.n, o('did not renew', g.non))),
          pair('Still here', withPct(R.here, R.n, o('renewed · still here', g.ren.filter(c => c.alive))), withPct(N.here, N.n, o('did not renew · still here', g.non.filter(c => c.alive)))),
          pair('Cancelled', withPct(R.left, R.n, o('renewed · cancelled', g.ren.filter(c => !c.alive))), withPct(N.left, N.n, o('did not renew · cancelled', g.non.filter(c => !c.alive)))),
          pair('Avg tenure', mo1(R.tenure), mo1(N.tenure)), pair('Stayed after', mo1(R.after), mo1(N.after)),
          pair('Est. lifetime value', R.ltv == null ? '—' : fmt.usd0(R.ltv), N.ltv == null ? '—' : fmt.usd0(N.ltv))) : null;
        return el('div', { class: 'px-4 py-3 border-t', style: { borderColor: strong ? 'var(--border-2)' : 'var(--border)', borderTopWidth: strong ? '2px' : undefined, background: strong ? 'var(--card-2)' : undefined, opacity: small && elig ? '.8' : '1' }, title: small && elig ? 'Fewer than ' + MIN_N + ' customers on one side — read with care' : '' },
          el('div', { class: 'flex flex-wrap items-center gap-x-4 gap-y-2' },
            el('div', { class: 'tabular-nums whitespace-nowrap cursor-pointer ' + (strong ? 'font-black' : 'font-bold'), style: { width: '92px' }, onclick: toggle, title: elig ? 'Click for the full renewed vs did-not-renew numbers' : '' }, (elig ? (isOpen ? '▾ ' : '▸ ') : '') + label),
            el('div', { style: { flex: '1 1 300px', minWidth: '0' } }, bar, cap),
            kpis),
          detail); };
      const years = [...by.keys()].sort((a, b) => b.localeCompare(a));
      const totG = { ren: [], non: [], inC: [], early: [], noC: [], other: [] }; for (const y of years) for (const k in totG) for (const c of by.get(y)[k]) totG[k].push(c);
      return [...years.map(y => row(y, by.get(y), false)), row('All years', totG, true)].filter(Boolean);
    })();
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b flex items-start justify-between flex-wrap gap-3', style: { borderColor: 'var(--border)' } },
        el('div', { class: 'flex flex-col gap-1' },
          el('h3', { class: 'card-h' }, 'Renewal Retention' + (office !== 'all' ? ' \u00b7 ' + (typeof officeLabel === 'function' ? officeLabel(office) : officeLabel) : '')),
          // (The one-line read under the title was removed per Isaac, Nov 30.)
          null),
        el('div', { class: 'flex items-center gap-2' },
          el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: selType ? 'var(--accent)' : 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'Which renewals to read: all of them, or one renewal type (by the customer’s first renewal)',
            onchange: (e) => { state._renRetType = e.target.value; mountApp(); } },
            el('option', { value: '', selected: !selType }, 'All renewals · ' + fmt.int(allL.length)),
            ...renTypes.map(([k, n2]) => el('option', { value: k, selected: selType === k }, k + ' · ' + fmt.int(n2)))),
        configInfoBtn('Renewal Retention', 'Each row is a start year: customers whose first service was in that year. The comparison is only between customers who reached the renewal point. Renewed = bought a renewal. Did not renew = reached the end of their first contract still a customer and never renewed. Customers still inside a first contract, who left before it ended, or who were never on a contract are counted under Customers but kept out of the comparison, since they have not faced the choice. Each side reads the same way: still here today, cancelled, average tenure (first service to today or to their last day), months stayed after the decision (renewal date, or contract end), and estimated lifetime value (each plan’s yearly price × the years it ran, summed per customer — plan price over time, not dollars collected). A side with fewer than ' + MIN_N + ' customers is greyed. The picker reads one renewal type at a time, by the customer’s first renewal. Sentricon is left out, and a customer counts once they have had a completed service.'))),
      el('div', { class: 'px-4 py-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] border-b', style: { color: 'var(--text-muted)', borderColor: 'var(--border)' } },
        ...[['#CFCAC0', 'Still in first contract'], ['#F2B8B1', 'Left before it ended'], ['#E8E4DC', 'Never on a contract'], [C_REN, 'Reached renewal · renewed'], ['#E0662B', 'Reached renewal · did not renew']].concat(selType ? [['#A7B3A3', 'Renewed another way']] : [])
          .map(([c, t]) => el('span', { class: 'inline-flex items-center gap-1' }, el('span', { style: { width: '10px', height: '10px', borderRadius: '2px', background: c, display: 'inline-block' } }), t))),
      el('div', {}, ...simple));
  })();

  // (Renewal Timing card retired per Isaac, Sep 2026.)

  // -- Renewal Outreach queue (per Isaac) -- who to call. Eligible = active,
  // never renewed (source is not Renewal), not Sentricon, real 12/18/24-mo
  // term, and within 2 months of contract end OR already month-to-month.
  // 61-120 days out shows as a planning bucket. Sorted most-overdue first.
  _profMark('ret:renewalRet');
  const renewalQueueCard = () => {   // retired (per Isaac, Sep 2026) — kept as a function, no longer built on every render (speed pass, Nov 2)
    const MS_D = 86400000;
    const now = new Date();
    const rowsQ = [];
    for (const r of popA) {
      if (!/active/i.test(String(r.subscription_status || ''))) continue;
      if (r.subscription_date_canceled) continue;
      if (/sentricon/i.test(String(r.subscription || ''))) continue;          // never renew Sentricon
      if (reportingSourceClass(r.subscription_source) === 'renewal') continue; // never renew twice
      const m = Number(r.agreement_length) || 0;
      if (m < 12) continue;
      const sd = r.sold_date ? new Date(r.sold_date) : null;
      if (!sd || isNaN(sd)) continue;
      const end = new Date(sd); end.setMonth(end.getMonth() + m);
      const days = Math.round((end - now) / MS_D);   // + = days until term end, - = days past
      if (days > 120) continue;
      rowsQ.push({ r, end, days, bucket: days < 0 ? 'm2m' : days <= 60 ? 'open' : 'soon' });
    }
    if (!rowsQ.length) return null;
    rowsQ.sort((a, b) => a.days - b.days);
    if (!state._rtRenewQ) state._rtRenewQ = { m2m: true, open: true, soon: false };
    const _qf = state._rtRenewQ;
    const shown = rowsQ.filter(x => _qf[x.bucket]);
    const sumArv = (xs) => xs.reduce((t, x) => t + (Number(x.r.annual_recurring_value) || 0), 0);
    const BUCKETS = [
      ['m2m',  'Month-to-month', 'past contract end — renew now', '#DC2626'],
      ['open', 'Window open',    '≤60 days to contract end — eligible', '#DF643A'],
      ['soon', 'Approaching',    '61–120 days out — planning only', 'var(--text-muted)'],
    ];
    const _fmtDt = (d) => (d.getMonth() + 1) + '/' + d.getDate() + '/' + String(d.getFullYear()).slice(2);
    const daysLbl = (x) => x.days < 0
      ? el('span', { class: 'font-bold', style: { color: '#DC2626' } }, 'M2M ' + fmt.int(-x.days) + 'd')
      : el('span', { class: 'font-bold', style: { color: x.days <= 60 ? '#DF643A' : 'var(--text-muted)' } }, 'in ' + fmt.int(x.days) + 'd');
    const thQ = (lab, right) => el('th', { class: (right ? 'text-left' : 'text-left') + ' px-3 py-2 whitespace-nowrap' }, lab);
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b flex items-center justify-between flex-wrap gap-2', style: { borderColor: 'var(--border)' } },
        el('div', {},
          el('div', { class: 'font-display text-lg' }, 'Renewal Outreach'),
          el('div', { class: 'text-[11px] text-muted-' },
            'Active accounts at or near contract end · never renewed · no Sentricon · eligible within 60 days of expiry or month-to-month'
            + (office !== 'all' ? ' · ' + officeLabel(office) : '') + '.')),
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          ...BUCKETS.map(([k, lab, desc, color]) => {
            const xs = rowsQ.filter(x => x.bucket === k);
            return el('button', {
              class: 'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition hover:brightness-95 whitespace-nowrap',
              style: _qf[k]
                ? { borderColor: 'var(--accent)', color: 'var(--accent-text)', background: 'var(--accent)' }
                : { borderColor: 'var(--border-2)', color: 'var(--text-muted)', background: 'transparent' },
              title: desc + ' · ' + fmt.usd0(sumArv(xs)) + ' ARR',
              onclick: () => { _qf[k] = !_qf[k]; mountApp(); },
            }, lab + ' · ' + fmt.int(xs.length));
          }),
          el('button', {
            class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap',
            style: { borderColor: 'var(--border-2)', background: 'var(--card)' },
            onclick: () => openReportingDrillModal({
              chartTitle: 'Renewal Outreach queue',
              sliceLabel: fmt.int(shown.length) + ' accounts · ' + fmt.usd0(sumArv(shown)) + ' ARR at stake',
              rows: shown.map(x => x.r), formatValue: (v) => fmt.usd0(v) }),
          }, 'Inspect / export →'))),
      el('div', { class: 'px-4 py-2 text-[11px] text-muted- border-b flex items-center justify-between flex-wrap gap-2', style: { borderColor: 'var(--border)' } },
        el('span', {}, fmt.int(shown.length) + ' in the queue · ' + fmt.usd0(sumArv(shown)) + ' ARR at stake'),
        el('span', {}, 'sorted most overdue first')),
      !shown.length ? el('div', { class: 'p-6 text-center text-xs text-muted-' }, 'Nothing in the selected buckets.') :
      el('div', { class: 'overflow-x-auto', style: { maxHeight: '440px', overflowY: 'auto' } },
        el('table', { class: 'w-full text-xs' },
          el('thead', { class: 'text-[10px] uppercase tracking-wider text-muted-', style: { position: 'sticky', top: 0, zIndex: 1 } }, el('tr', { style: { background: 'var(--card-2)' } },
            thQ('Renewal'), thQ('Customer'), thQ('Phone'), thQ('Office'), thQ('Subscription'), thQ('Source'), thQ('Sold', 1), thQ('Term', 1), thQ('Contract End', 1), thQ('ARV', 1))),
          el('tbody', {}, ...shown.map(x => el('tr', {
            class: 'border-t cursor-pointer transition hover:brightness-95', style: { borderColor: 'var(--border)' },
            onclick: () => openReportingDrillModal({ chartTitle: _custDisplayName(x.r), sliceLabel: 'Renewal ' + (x.days < 0 ? fmt.int(-x.days) + ' days month-to-month' : 'window in ' + fmt.int(x.days) + ' days'), rows: [x.r], formatValue: (v) => fmt.usd0(v) }),
          },
            el('td', { class: 'px-3 py-2 whitespace-nowrap tabular-nums' }, daysLbl(x)),
            el('td', { class: 'px-3 py-2 whitespace-nowrap font-semibold' }, _custDisplayName(x.r),
              el('span', { class: 'text-[10px] font-normal text-muted-' }, x.r.customer_id ? ' #' + x.r.customer_id : '')),
            el('td', { class: 'px-3 py-2 whitespace-nowrap tabular-nums' }, x.r.phone || '—'),
            el('td', { class: 'px-3 py-2 whitespace-nowrap' }, x.r.office_name || '—'),
            el('td', { class: 'px-3 py-2 whitespace-nowrap' }, x.r.subscription || '—'),
            el('td', { class: 'px-3 py-2 whitespace-nowrap' }, x.r.subscription_source || '—'),
            el('td', { class: 'px-3 py-2 text-left whitespace-nowrap tabular-nums' }, x.r.sold_date ? _fmtDt(new Date(x.r.sold_date)) : '—'),
            el('td', { class: 'px-3 py-2 text-left tabular-nums' }, (Number(x.r.agreement_length) || 0) + ' mo'),
            el('td', { class: 'px-3 py-2 text-left whitespace-nowrap tabular-nums font-semibold' }, _fmtDt(x.end)),
            el('td', { class: 'px-3 py-2 text-left tabular-nums' }, fmt.usd0(Number(x.r.annual_recurring_value) || 0))))))));
  };


  // (Source Quality Ledger folded into Attrition by Source — per Isaac, Sep 2026.)

  // Cancel Hygiene moved to Settings > Admin > Data Integrity (per Isaac).
  // (Renewal Outreach queue retired per Isaac, Sep 2026 — renewalQueueCard stays defined.)
  // The section tabs AND the Office / Metrics bar freeze together under the
  // page header (per Isaac) so both travel down the tab.
  // Attrition Steps is ATTACHED to the Office / Metrics bar (per Isaac): one
  // joined block — tabs, bar, steps header — frozen under the page header.
  // When the steps card is expanded the block stops being sticky (it would
  // be a screen tall), and comes back the moment it is collapsed.
  _profMark('ret:pre-steps');
  const stepsCard = retenMethodCard(popA, _retenEff, groundA, _methodologyInfo);
  _profMark('ret:steps');
  const joined = stepsCard;
  const stepsOpen = state._retenMethodOpen === true;
  // position: sticky cannot work here — <main> is overflow-x:hidden and the
  // content wrapper is overflow-x:auto, so the nearest "scroll container" is
  // a box that never scrolls and the block just sat displaced (overlapping
  // the next card). Same answer as the Indicators toolbar: pin with
  // position: fixed once the block's natural spot scrolls under the page
  // header, and leave a spacer of its height behind so nothing jumps.
  const frozen = el('div', { id: 'retenFrozen', class: 'flex flex-col gap-3', style: { marginTop: '-4px', background: 'var(--bg)', paddingTop: '6px', paddingBottom: '8px' } }, joined);
  const spacer = el('div', { id: 'retenFrozenSpacer', style: { display: 'none' } });
  const _pinTop = () => { try { if (typeof reportingPinTop === 'function') return reportingPinTop(); const h = document.querySelector('header.page-header'); return h ? Math.round(h.getBoundingClientRect().bottom) : 60; } catch (e) { return 60; } };
  const syncPin = () => {
    const f = document.getElementById('retenFrozen'), sp = document.getElementById('retenFrozenSpacer');
    if (!f || !sp || !f.isConnected) return;
    // Phones: the block is a third of the screen — never pin it there.
    const _narrow = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
    if (state._retenMethodOpen === true || _narrow) { f.style.position = ''; f.style.top = ''; f.style.left = ''; f.style.width = ''; f.style.zIndex = ''; f.style.boxShadow = ''; f.style.paddingTop = '6px'; sp.style.display = 'none'; sp.style.marginTop = ''; return; }
    const pinned = f.style.position === 'fixed';
    const anchor = pinned ? sp : f;
    const natTop = anchor.getBoundingClientRect().top;
    const top = _pinTop();
    if (natTop <= top) {
      if (!pinned) { sp.style.height = f.offsetHeight + 'px'; sp.style.display = 'block'; }
      const r = sp.getBoundingClientRect();
      f.style.position = 'fixed'; f.style.top = top + 'px'; f.style.left = r.left + 'px'; f.style.width = r.width + 'px'; f.style.zIndex = 25; f.style.boxShadow = '-48px 0 0 var(--bg), 48px 0 0 var(--bg)';
      f.style.paddingTop = '14px';   // breathing room under the header rule (the tabs were clipping)
      // spacer keeps the block's flow height (marginTop -14 included)
      sp.style.marginTop = '-4px'; sp.style.height = f.offsetHeight + 'px';
    } else if (pinned) {
      f.style.position = ''; f.style.top = ''; f.style.left = ''; f.style.width = ''; f.style.zIndex = ''; f.style.boxShadow = ''; f.style.paddingTop = '6px'; sp.style.display = 'none'; sp.style.marginTop = '';
    }
  };
  if (!window._retenPinBound) {
    window._retenPinBound = true;
    window.addEventListener('scroll', () => { try { syncPin(); } catch (e) { /* torn down */ } }, { passive: true });
    window.addEventListener('resize', () => { try { syncPin(); } catch (e) { /* torn down */ } });
  }
  requestAnimationFrame(() => { syncPin(); setTimeout(syncPin, 200); });
  _profMark('ret:pin');
  // Contract Length (12 vs 18 vs 24) rides at the bottom of Retention now
  // (per Isaac, Sep 23) instead of being its own section.
  const contractLen = null;   // folded into Attrition Indicators → Contract Length (per Isaac, Oct 6)
  const insights = null;   // Insights is a pop-up now (per Isaac, Nov 25) — openRetenInsights()
  return el('div', { class: 'flex flex-col gap-4' }, spacer, frozen, insights, body, _shell('Renewal Retention', renewalRetentionCard), contractLen,
    _shell('Churn Timing', _pm('ret:timing', () => churnTimingCard(popA, inCompare ? officeLabel(office) : null))),   // last on the page (per Isaac, Nov 25)
    inCompare ? _shell('Churn Timing', _pm('ret:timingB', () => churnTimingCard(popB, officeLabel(compareOffice)))) : null);   // Renewals by Cohort folded into Renewal Retention (per Isaac, Nov 24)   // (True Attrition bar + "Who produces the customers that leave" retired per Isaac, Sep 2026)
}

