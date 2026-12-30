// ┌─ src/40-dashboard-and-rep-data.js ─────────────────────────────────────────────────────
// │ Inside Sales dashboard, war room, indicator sales pool + rep data helpers, player cards, tooltips.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
// Dashboard → the SAME player card the Indicators leaderboard opens (per
// Isaac). Resolves the app profile to its CRM seller name via the bridged
// pool, rebuilds the office-staff rep roster from the raw CRM rows, and
// hands it to openIndicatorRepCard. Falls back to the old profile modal
// only when the person has no CRM sales at all.
function openDashboardPlayerCard(profileIdOrCrmName) {
  const isCrm = typeof profileIdOrCrmName === 'string' && profileIdOrCrmName.startsWith('crm:');
  const p = isCrm ? null : (state.allProfiles || []).find(x => x.id === profileIdOrCrmName);
  let nm = isCrm ? getCanonicalRepName(profileIdOrCrmName.slice(4)) : '';
  if (!nm) {
    const counts = new Map();
    for (const s of dashboardSales()) if (s.rep_id === profileIdOrCrmName && s._crmRep) counts.set(s._crmRep, (counts.get(s._crmRep) || 0) + 1);
    nm = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || getCanonicalRepName(p?.full_name || '');
  }
  const prevDept = state.indicatorDept, prevAcct = state.indicatorAcctStatus, prevAud = state.indicatorPassedAudit;
  let raw = [];
  try { state.indicatorDept = 'office'; state.indicatorAcctStatus = 'pending_serviced'; state.indicatorPassedAudit = false; raw = indicatorSales(); }
  catch (e) { raw = []; }
  finally { state.indicatorDept = prevDept; state.indicatorAcctStatus = prevAcct; state.indicatorPassedAudit = prevAud; }
  if (!nm || !raw.some(x => getCanonicalRepName(x.rep) === nm)) {
    if (p) openRepProfileModal(p.id); else toast('No CRM sales for this rep yet', 'warn');
    return;
  }
  const allReps = _buildAllRepsFromRawSales(raw);
  const rep = allReps.find(r => r.name === nm) || _enrichRepFromRawSales(nm, raw);
  openIndicatorRepCard(rep, allReps);
}

function warRoomCrmSales() {
  const prevDept = state.indicatorDept;
  const prevAcct = state.indicatorAcctStatus, prevAud = state.indicatorPassedAudit;
  let raw = [];
  // PENDING/SERVICED basis (per Isaac, after trying sold-basis): the War
  // Room counts real production — FieldRoutes' own Pending/Serviced gate
  // applies, so accounts that closed before ever being serviced don't
  // count. Pinned explicitly now that the Indicators-page DEFAULT is Total.
  try { state.indicatorDept = 'office'; state.indicatorAcctStatus = 'pending_serviced'; state.indicatorPassedAudit = false; raw = indicatorSales(); }
  catch (e) { raw = []; }
  finally { state.indicatorDept = prevDept; state.indicatorAcctStatus = prevAcct; state.indicatorPassedAudit = prevAud; }
  if (!raw.length) return [];
  if (_wrBridgeCache.src === raw && _wrBridgeCache.roster === state.frRoster
      && _wrBridgeCache.profiles === state.allProfiles) return _wrBridgeCache.out;
  const _sig = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  // CRM employee id → app profile, in layers. A profile's stored id may be a
  // BRANCH id rather than the group master, so every id in the person's
  // roster group indexes to the profile; name-signature and letter-signature
  // (with shared-token guard) mop up unlinked and variant-spelling accounts —
  // the Tyler Trump / Pere LeSueur class of split identities.
  const { map: masterOf, rowByMaster } = _frMasterMaps();
  const profByEmpId = new Map(), profBySig = new Map(), profBySqueeze = new Map();
  (state.allProfiles || []).forEach(p => {
    const pid = String(p.fieldroutes_employee_id || '').trim();
    if (pid) {
      const master = masterOf.get(pid) || pid;
      profByEmpId.set(pid, p.id);
      profByEmpId.set(master, p.id);
      const row = rowByMaster.get(master);
      if (row) String(row.employee_ids || row.employee_id || '').split(',').forEach(x => {
        const t = x.trim(); if (t && !profByEmpId.has(t)) profByEmpId.set(t, p.id);
      });
    }
    if (p.full_name) {
      profBySig.set(_sig(p.full_name), p.id);
      _nameSqueezeSigs(p.full_name).forEach(sg => profBySqueeze.set(sg, p.id));
    }
  });
  const srcIdByName = new Map((state.sources || []).map(o => [String(o.name || '').trim().toLowerCase(), o.id]));
  // CRM office strings vary ('Atlanta' / 'ATLANTA' / 'Atlanta, Detroit') —
  // first comma segment, uppercased, matched against app office names so
  // the admin Office cards keep working on CRM rows.
  const officeIdByName = new Map((state.offices || []).map(o => [String(o.name || '').split(',')[0].trim().toUpperCase(), o.id]));
  const svcIdByName = new Map((state.serviceTypes || []).map(o => [String(o.name || '').trim().toLowerCase(), o.id]));
  const out = [];
  raw.forEach((s, i) => {
    const iso = (typeof dateSoldToIso === 'function' && dateSoldToIso(s.dateSold)) || '';
    if (!iso) return;
    const canonical = getCanonicalRepName(s.rep);
    const empId = String(s.repId || '').trim();
    let rep_id = (empId && (profByEmpId.get(empId) || profByEmpId.get(masterOf.get(empId) || ''))) || profBySig.get(_sig(canonical)) || null;
    if (!rep_id) {
      for (const sg of _nameSqueezeSigs(canonical)) {
        const hit = profBySqueeze.get(sg);
        if (hit) { rep_id = hit; break; }
      }
    }
    const t = (typeof _parseIndicatorTime === 'function') ? _parseIndicatorTime(s) : null;
    const cv = Number(s.contractValue) || 0;
    const initial = Number(s.initialPrice) || 0;
    const months = Number(s.contract) || 0;
    out.push({
      id: 'crm-' + i,
      _crm: true,
      _crmRep: canonical,
      _crmRenewal: (typeof _indicatorIsRenewal === 'function') && _indicatorIsRenewal(s),
      _crmService: String(s.subscription || '').trim(),
      _crmAutoPay: !!(s.autoPay && s.autoPay !== 'No'),
      _crmSource: String(s.source || ''),
      _crmServiced: !!String(s.servicedDate || '').trim() || /^completed$/i.test(String(s.initialStatus || '').trim()),   // the initial has been serviced (RIDDMAS counts a day once its accounts are)
      _crmOffice: String(s.office || ''),
      rep_id,
      logged_by: null,
      customer_name: s.customer || '',
      customer_number: s.customerId != null ? String(s.customerId) : null,
      office_id: officeIdByName.get(String(s.office || '').split(',')[0].trim().toUpperCase()) ?? null,
      service_type_id: svcIdByName.get(String(s.subscription || '').trim().toLowerCase()) ?? null,
      source_id: srcIdByName.get(String(s.source || '').trim().toLowerCase()) ?? null,
      contract_months: months,
      initial_amount: initial,
      // 11 remaining billings after the initial covers month 1 — matches the
      // auto-add sync's math, and initial + 11×monthly reconciles to CV.
      monthly_amount: months > 1 ? Math.max(0, Math.round(((cv - initial) / 11) * 100) / 100) : 0,
      pay_per_service: false,
      revenue_amount: cv,
      sold_date: iso,
      audit_status: 'serviced',
      created_at: iso + 'T' + (t ? String(t.hour).padStart(2, '0') + ':' + String(t.minute).padStart(2, '0') : '12:00') + ':00',
    });
  });
  _wrBridgeCache = { src: raw, roster: state.frRoster, profiles: state.allProfiles, out };
  return out;
}
// FieldRoutes' own Pending/Serviced rule for an app-logged row: the initial
// appointment is on the books (Pending) or done (Completed). Rows without the
// stamp (manual logs, legacy) pass. The CRM feed applies the same gate
// upstream (frPendingServiced), so the dashboard and the TV board agree.
// Oct 28 (per Isaac): a sale isn't fully sold until its initial is scheduled — an auto-logged row the sync hasn't
// stamped yet (no status, no appointment date, not serviced) waits too, instead of showing on the TV board
// (#133680 showed with "No Appointment" in FieldRoutes). Renewals have no new initial and always count, as on
// the Sales tab. Hand-logged rows (no sync columns at all) still pass.
function saleHasAppt(s) {
  if (s.sale_kind !== 'upsell' && typeof isRenewalSource === 'function' && isRenewalSource(s)) return true;
  if (s.crm_initial_status != null) {
    const st = String(s.crm_initial_status).trim().toLowerCase();
    return st === 'pending' || st === 'completed';
  }
  if (s.crm_serviced_at) return true;
  if (s.crm_subscription_id && 'crm_initial_appt_at' in s) return !!s.crm_initial_appt_at;
  return true;
}
// The combined pool every War Room metric reads: CRM rows + app upsells.
// Falls back to the app sales table until the shared dataset has loaded
// (with a one-time cloud kick so the room fills in without a manual refresh).
let _dashSalesCache = { crm: null, all: null, cts: null, srcs: null, out: null };
function dashboardSales() {
  const crm = warRoomCrmSales();
  if (!crm.length) {
    if (!state._dashCrmKick && !(typeof DEMO !== 'undefined' && DEMO)
        && typeof refreshIndicatorsFromCloud === 'function') {
      state._dashCrmKick = true;
      Promise.resolve(refreshIndicatorsFromCloud(true))
        .then(() => { if (state.view === 'dashboard') mountApp(); })
        .catch(() => { /* stamp shows the sync clock; fallback keeps rendering */ });
    }
    return state.allSales;
  }
  if (_dashSalesCache.crm === crm && _dashSalesCache.all === state.allSales && _dashSalesCache.raw === state._indicatorRawSales
      && _dashSalesCache.cts === state.contractTypes && _dashSalesCache.srcs === state.sources
      && _dashSalesCache.day === ((typeof bizTodayIso === 'function') ? bizTodayIso() : _dashSalesCache.day)) return _dashSalesCache.out;
  const upsellCt  = new Set((state.contractTypes || []).filter(c => /upsell/i.test(String(c.name || ''))).map(c => c.id));
  const upsellSrc = new Set((state.sources || []).filter(o => /upsell/i.test(String(o.name || ''))).map(o => o.id));
  // A sale is only an extra "upsell" row when the CRM pool doesn't already
  // carry it (per Isaac, Oct 14 — Jackson Brooks #121939 showed twice: the
  // live pull's own row for a "Renewal - Service Pro Upsell" SUBSCRIPTION
  // matched the upsell source and rode along beside its CRM twin). Rows the
  // FieldRoutes pulls auto-added are CRM subscriptions; manual logs that the
  // CRM has for the same customer on the same day are too. Add-on upsell
  // rows (sale_kind 'upsell') are ticket items the CRM pool never has — kept.
  const _crmCustDay = new Set();
  (state._indicatorRawSales || []).forEach(r => { const d = (typeof dateSoldToIso === 'function' && dateSoldToIso(r.dateSold)) || ''; if (d && r.customerId != null) _crmCustDay.add(String(r.customerId) + '|' + d); });
  const _inCrm = (s) => String(s.sale_kind || '') !== 'upsell'
    && (/auto-added from fieldroutes/i.test(String(s.notes || '')) || (s.customer_number != null && _crmCustDay.has(String(s.customer_number) + '|' + String(s.sold_date || '').slice(0, 10))));
  // Add-on sales (sale_kind 'upsell' — ticket items the add-ons sync logs) count as sales too (per Isaac, Oct 15 —
  // Andrew Peterson's Mole on #143268): the CRM pool never carries them, so they always ride along.
  const ups = (state.allSales || []).filter(s => (s.sale_kind === 'upsell' || upsellCt.has(s.contract_type_id) || upsellSrc.has(s.source_id)) && !_inCrm(s));
  // ── OPTIMISTIC TODAY (bottleneck fix): a sale logged at 2:14 shows on the
  // boards at 2:14 — not at the next hourly sync. Today's app-logged rows
  // with NO CRM counterpart yet ride along flagged _pendingSync; the moment
  // the CRM row lands (matched by customer # or name, same day) the logged
  // row steps aside, so totals never double-count. Scope: TODAY only —
  // yesterday's unmatched logs are data problems, not sync lag.
  const _todayIso = (typeof bizTodayIso === 'function') ? bizTodayIso() : new Date().toISOString().slice(0, 10);
  const _sqz = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const _crmNumsToday = new Set(), _crmNamesToday = new Set();
  crm.forEach(s => { if (s.sold_date === _todayIso) { if (s.customer_number) _crmNumsToday.add(String(s.customer_number)); if (s.customer_name) _crmNamesToday.add(_sqz(s.customer_name)); } });
  // …matched against the RAW CRM feed too (per Isaac, Sep 23 — dashboard ≠
  // TV board): a CRM row that exists but is gated OUT (No Appointment, one of
  // the excluded services) was missing from `crm`, so its app-logged twin
  // rode along as "pending sync" and the board counted a sale FieldRoutes
  // doesn't. Any CRM row for the customer today, counted or not, retires the
  // optimistic row.
  (state._indicatorRawSales || []).forEach(s => {
    if (((typeof dateSoldToIso === 'function' && dateSoldToIso(s.dateSold)) || '') !== _todayIso) return;
    if (s.customerId != null) _crmNumsToday.add(String(s.customerId));
    if (s.customer) _crmNamesToday.add(_sqz(s.customer));
  });
  const _upIds = new Set(ups.map(u => u.id));
  const _EXCL_OPT = new Set(['cancelled', 'nsf', 'not_payable', 'reschedule', 'rejected']);
  const pend = (state.allSales || []).filter(s =>
    s.sold_date === _todayIso
    && !_upIds.has(s.id)
    && !_EXCL_OPT.has(s.audit_status)
    && saleHasAppt(s)   // same appointment rule FieldRoutes' report and the TV board apply
    && !(s.customer_number && _crmNumsToday.has(String(s.customer_number)))
    && !(s.customer_name && _crmNamesToday.has(_sqz(s.customer_name)))
  ).map(s => Object.assign({}, s, { _pendingSync: true }));
  const out = crm.concat(ups, pend);
  _dashSalesCache = { crm, all: state.allSales, raw: state._indicatorRawSales, cts: state.contractTypes, srcs: state.sources, out, day: _todayIso };
  return out;
}

// Is this profile a TECHNICIAN? Same resolution ladder as office staff:
// linked CRM roster row → own CRM type → shared-dataset name-signature map.
// Which half of the Sales world does this person belong to? Drives the
// default landing view AND which sales tab they're allowed to see.
// The ACCESS PROFILE in the sales app decides (per Isaac, Sep 2026): an
// explicit role wins outright — a rep whose CRM type says Technician or
// Office Staff but who was given "Sales Rep - Partner" here IS a partner.
// The CRM type is only consulted for legacy 'rep' / role-less accounts.
const _EXPLICIT_ROLES = new Set(['rep_app_only', 'rep_sales', 'rep_partner', 'rep_team_lead', 'rep_office', 'rep_office_lead', 'rep_loyalty', 'rep_loyalty_lead', 'lifecycle_manager', 'office_staff', 'creative_director']);
function repTypeGroup(p) {
  if (!p) return null;
  if (isAdminRole(p.role)) return 'admin';
  if (isAuditorRole(p.role)) return 'auditor';
  if (isDeveloperRole(p.role)) return 'developer';
  if (_EXPLICIT_ROLES.has(p.role)) return isOfficeStaffProfile(p) ? 'office' : 'd2d';
  if (isTechProfile(p)) return 'tech';
  if (isOfficeStaffProfile(p)) return 'office';
  return 'd2d';
}
// ⭐ Favorite rep type (per Isaac, Oct 28): anyone with the Rep type picker can star one in Filters, and that
// dashboard is where they land. No star = the standard default (Office Staff for admins). Per user, kept on the
// device and synced with the rest of their prefs (user_prefs).
const FAV_WORLD_DASH = { inside: 'dashboard', d2d: 'd2d_dashboard', techs: 'techs', all: 'all_dashboard' };
function _favWorldKey() { return 'ridd_fav_world_v1::' + ((state.profile && state.profile.id) || ''); }
function getFavWorld() {
  try { const v = localStorage.getItem(_favWorldKey()) || ''; return FAV_WORLD_DASH[v] ? v : ''; } catch (e) { return ''; }
}
function setFavWorld(m) {
  try { if (m && FAV_WORLD_DASH[m]) localStorage.setItem(_favWorldKey(), m); else localStorage.removeItem(_favWorldKey()); } catch (e) { /* per-session only */ }
  if (typeof pushUserPrefsSoon === 'function') pushUserPrefsSoon();
}
function defaultViewFor(p) {
  if (p && typeof canWalkWorlds === 'function' && canWalkWorlds(p.role) && state.profile && p.id === state.profile.id) {
    const fav = getFavWorld();
    if (fav && (fav !== 'all' || (typeof canSeeAllWorld === 'function' && canSeeAllWorld(p.role)))) return FAV_WORLD_DASH[fav];
  }
  const g = repTypeGroup(p);
  return g === 'tech' ? 'techs'
    : g === 'd2d' ? 'd2d_dashboard'
    : g === 'auditor' ? 'sales'
    : g === 'office' ? 'dashboard'   // everyone opens on their Sales dashboard (per Isaac, Oct 4)
    : 'dashboard';
}
function isTechProfile(p) {
  if (!p) return false;
  if (isTechRole(p.role)) return true;   // explicit technician roles (per Isaac, Sep 22)
  if (_EXPLICIT_ROLES.has(p.role) || isAdminRole(p.role) || isAuditorRole(p.role)) return false;   // access profile wins over CRM type
  const emp = frRosterRowForProfile(p);
  if (emp && emp.type_label) return crmSellerIs('technician', emp.type_label);
  if (state.profile && p.id === state.profile.id && state.myRepType) return crmSellerIs('technician', state.myRepType);
  try {
    const t = (state._indicatorRepTypeBySig || {})[_repTypeNameSig(getCanonicalRepName(p.full_name || ''))];
    if (t) return crmSellerIs('technician', t);
  } catch (e) { /* fall through */ }
  return false;
}

// ──────────────────────────────────────────────────────────────────────────
// VIEW: TECHNICIANS — Service Pro upsells. CRM rows with source
// "Upsell - Service Pro" are the live production feed (they sync hourly);
// techs manually log their upsells here too — same reasoning as inside
// sales: the manual log is the commission ledger of the original deal.
// ──────────────────────────────────────────────────────────────────────────
const TECH_UPSELL_SRC_RE = /^upsell\s*-\s*service\s*pro$/i;
let _techBridgeCache = { src: null, out: null };
function techUpsellRows() {
  let raw = [];
  const prevDept = state.indicatorDept;
  try { state.indicatorDept = 'all'; raw = indicatorSales(); }
  catch (e) { raw = []; }
  finally { state.indicatorDept = prevDept; }
  if (_techBridgeCache.src === raw && _techBridgeCache.out) return _techBridgeCache.out;
  const out = raw.filter(s => TECH_UPSELL_SRC_RE.test(String(s.source || '').trim()));
  _techBridgeCache = { src: raw, out };
  return out;
}
// (viewTechs removed Oct 4 — the Sales dashboards are Indicators now; see viewWorldDashboard in 64-indicators.js.)

// (viewDashboard removed Oct 4 — the Sales dashboards are Indicators now; see viewWorldDashboard in 64-indicators.js.)


// One card, three stats side by side, divided by hairlines. Replaces the
// old 3-cards-per-row KPI grid on the dashboard — on mobile the three
// numbers share one row instead of stacking three full-width cards.
// stats: array of [label, value, onclick?]
// Dashboard sale rows → the reporting drill's row shape, so one modal
// serves both feeds. Rows with no CRM counterpart yet are flagged.
function dashRevenueDrill(label, sales, total, range) {
  if (typeof openReportingDrillModal !== 'function') return;
  // Guardrail (per Isaac, Sep 22): the headline is the whole room, but the
  // CUSTOMER-level table underneath follows the viewer's Sales-tab reach
  // (Settings → Permissions → Reach). Reps see their own accounts unless
  // widened; admins see everything.
  let scoped = false;
  if (!isAdminRole(state.profile?.role)) {
    const sc = (typeof userScope === 'function') ? userScope('sales_scope') : 'self';
    const nameOf = new Map((state.allProfiles || []).map(p => [String(p.id), p.full_name || '']));
    const mine = (x) => x.rep_id === state.profile.id || (sc !== 'self' && sc !== 'none' && typeof repInReach === 'function' && repInReach(sc, nameOf.get(String(x.rep_id)) || ''));
    const before = sales.length; sales = sales.filter(mine); scoped = sales.length !== before;
  }
  const offById = new Map((state.offices || []).map(o => [o.id, o.name]));
  const svcById = new Map((state.serviceTypes || []).map(o => [o.id, o.name]));
  const srcById = new Map((state.sources || []).map(o => [o.id, o.name]));
  const repById = new Map((state.allProfiles || []).map(p => [p.id, p.full_name]));
  const rows = sales.map(s => {
    const nm = String(s.customer_name || '').trim();
    const parts = nm.includes(',') ? nm.split(',').map(x => x.trim()) : [nm.split(' ').slice(-1)[0] || '', nm.split(' ').slice(0, -1).join(' ')];
    return {
      last_name: parts[0] || '', first_name: parts[1] || '',
      customer_id: s.customer_number || '',
      subscription: s._crmService || svcById.get(s.service_type_id) || '',
      subscription_source: srcById.get(s.source_id) || '',
      subscription_contract_value: Number(s.revenue_amount) || 0,
      sold_date: s.sold_date,
      sold_by: s._crmRep || repById.get(s.rep_id) || '',
      office_name: s._crmOffice || offById.get(s.office_id) || '',
      subscription_status: s._crm ? 'CRM' : ('app · ' + String(s.audit_status || '').replace(/_/g, ' ')),
      _flagReason: s._pendingSync ? 'Logged in the app, not in the CRM dataset yet' : undefined,
    };
  }).sort((a, b) => b.subscription_contract_value - a.subscription_contract_value);
  const win = range && range.start ? (range.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' \u2013 ' + range.end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : '';
  openReportingDrillModal({
    chartTitle: 'Dashboard \u00b7 ' + label + (win ? ' \u00b7 ' + win : '') + (scoped ? ' \u00b7 your accounts' : ''),
    sliceLabel: fmt.usd0(total) + ' \u00b7 ' + fmt.int(rows.length) + ' sale' + (rows.length === 1 ? '' : 's') + ' \u00b7 contract value of sales sold in the window, excluding cancelled / NSF / not payable / reschedule / rejected',
    rows, formatValue: fmt.usd0,
  });
}
function kpiTripleCard(stats) {
  return el('div', { class: 'card p-4 sm:p-5 grid grid-cols-3' },
    ...stats.map(([label, value, onclick], i) => el('div', {
      class: 'min-w-0 flex flex-col justify-center px-2 sm:px-4 text-center'
        + (i > 0 ? ' border-l' : '')
        + (onclick ? ' cursor-pointer hover:brightness-95 transition' : ''),
      style: i > 0 ? { borderColor: 'var(--border)' } : {},
      onclick,
      title: onclick ? label + ' — view all' : undefined,
    },
      el('div', { class: 'text-[9px] sm:text-[10px] text-muted- uppercase tracking-widest font-semibold truncate' }, label),
      el('div', { class: 'font-display text-2xl sm:text-4xl mt-1.5 tabular-nums truncate leading-none' }, value),
    )),
  );
}

function kpiCard(label, value, sub, onclick) {
  return el('div', { class: 'card p-5' + (onclick ? ' cursor-pointer hover:brightness-95 transition' : ''), onclick },
    el('div', { class: 'text-[10px] text-muted- uppercase tracking-widest font-semibold' }, label),
    el('div', { class: 'font-display text-4xl sm:text-5xl mt-1.5 tabular-nums leading-none' }, value),
    el('div', { class: 'text-xs mt-2.5 font-medium', style: { color: onclick ? 'var(--accent)' : 'var(--text-muted)' } },
      onclick ? (sub + ' ↗') : sub,
    ),
  );
}

// ─── Revenue goal helpers ───
function getDateRange(kind) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

  switch (kind) {
    case 'today':     return { start: today, end: endOfDay(today) };
    case 'yesterday': { const y = addDays(today, -1); return { start: y, end: endOfDay(y) }; }
    case 'week': {
      const s = new Date(today); s.setDate(s.getDate() - s.getDay()); // Sunday
      return { start: s, end: endOfDay(today) };
    }
    case 'last_week': {
      const start = new Date(today); start.setDate(start.getDate() - start.getDay() - 7);
      const end   = addDays(start, 6);
      return { start, end: endOfDay(end) };
    }
    case 'month':     return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: endOfDay(today) };
    case 'last_month':{
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end   = new Date(now.getFullYear(), now.getMonth(), 0); // last day of prev month
      return { start, end: endOfDay(end) };
    }
    case 'quarter': {
      const q = Math.floor(now.getMonth() / 3);
      return { start: new Date(now.getFullYear(), q * 3, 1), end: endOfDay(today) };
    }
    case 'year':      return { start: new Date(now.getFullYear(), 0, 1), end: endOfDay(today) };
    case 'last_year': {
      return { start: new Date(now.getFullYear() - 1, 0, 1), end: endOfDay(new Date(now.getFullYear() - 1, 11, 31)) };
    }
    case 'custom': {
      const s = state.dashCustomStart ? new Date(state.dashCustomStart + 'T00:00') : today;
      const e = state.dashCustomEnd   ? new Date(state.dashCustomEnd   + 'T00:00') : today;
      return { start: s, end: endOfDay(e) };
    }
    case 'all':       return { start: new Date(2000, 0, 1), end: endOfDay(today) };
    default:          return { start: today, end: endOfDay(today) };
  }
}
function rangeLabel(range) {
  const fmtOpt = { month: 'short', day: 'numeric', year: 'numeric' };
  const s = range.start.toLocaleDateString('en-US', fmtOpt);
  const e = range.end.toLocaleDateString('en-US', fmtOpt);
  return s === e ? s : (s + ' – ' + e);
}

// Admin sees company-wide; rep sees their own (rolled up from profile target)
function getGoalForContext() {
  const isAdmin = isAdminRole(state.profile?.role);
  if (isAdmin) return state.companyGoal;
  const repGoal = Number(state.profile.annual_revenue_goal || 0);
  return { amount: repGoal > 0 ? repGoal : 250000, period: 'year' };
}
function goalYtdRevenue(isAdmin) {
  const yearStart = new Date(new Date().getFullYear(), 0, 1);
  // Everyone reads the CRM-backed pool; reps see their own slice of it.
  const dash = dashboardSales();
  const scope = isAdmin ? dash : dash.filter(s => s.rep_id === state.profile.id);
  const EXCLUDE_GOAL = new Set(['cancelled', 'nsf', 'not_payable', 'reschedule', 'rejected']);
  const ytd = scope.filter(s => {
    if (EXCLUDE_GOAL.has(s.audit_status)) return false;
    return new Date(s.sold_date + 'T00:00') >= yearStart;
  });
  const renewalIds = new Set(state.sources.filter(s => sourceIsRenewal(s)).map(s => s.id));
  const isR = s => s._crmRenewal ?? renewalIds.has(s.source_id);
  return {
    total: sumRev(ytd),
    new: sumRev(ytd.filter(s => !isR(s))),
    renewal: sumRev(ytd.filter(s =>  isR(s))),
  };
}
function daysLeftInGoalPeriod(goal) {
  const now = new Date();
  const end = new Date(now.getFullYear(), 11, 31);
  return Math.max(0, Math.ceil((end - now) / 86400000));
}
function goalTicks(amount) {
  const step = amount / 5;
  const out = [];
  for (let i = 0; i <= 5; i++) {
    const v = step * i;
    if (v >= 1e6) out.push('$' + (v / 1e6).toFixed(v >= 5e6 ? 0 : 1) + 'M');
    else if (v >= 1000000) out.push('$' + (v / 1000000).toFixed(v % 1000000 === 0 ? 0 : 1) + 'M');
    else if (v >= 1000) out.push('$' + Math.round(v / 1000) + 'K');
    else out.push('$' + Math.round(v));
  }
  return out;
}

function compSummaryCard(comp) {
  const rules = state.compRules.filter(r => r.competition_id === comp.id);
  const myProgress = state.compProgress.filter(p => p.competition_id === comp.id && p.rep_id === state.profile.id);
  const met = myProgress.filter(p => p.met).length;
  const total = rules.length;
  return el('div', {
    class: 'card p-5 cursor-pointer hover:border-lime transition',
    onclick: () => { state.view = 'competitions'; mountApp(); },
  },
    el('div', { class: 'flex items-center justify-between mb-2' },
      el('div', { class: 'text-[10px] text-muted- uppercase tracking-widest' }, comp.category.replace('_', ' ') + ' · ' + comp.type),
      el('div', { class: 'chip chip-pending' }, fmt.dateShort(comp.start_date) + ' → ' + fmt.dateShort(comp.end_date)),
    ),
    el('h3', { class: 'text-xl font-bold text-muted-' }, comp.name),
    el('div', { class: 'text-sm text-muted- mt-1' }, comp.prize_text || ''),
    total > 0 && el('div', { class: 'mt-3' },
      el('div', { class: 'flex items-center justify-between text-xs text-muted- mb-1' },
        el('span', {}, `${met} / ${total} ${comp.type === 'bingo' ? 'squares' : 'rules'}`),
        el('span', {}, fmt.pct(met / total)),
      ),
      el('div', { class: 'h-1.5 rounded-full overflow-hidden', style: { background: 'var(--card-2)' } },
        el('div', { class: 'h-full transition-all', style: { background: 'var(--accent)', width: (total ? (met / total * 100) : 0) + '%' } }),
      ),
    ),
  );
}

function recentSalesTable(rows, opts = {}) {
  if (rows.length === 0) return el('div', { class: (opts.flat ? 'p-6' : 'card p-6') + ' text-center text-muted- text-sm' }, 'No sales yet.');
  const wrapperClass = opts.flat ? 'scroll-x' : 'card overflow-hidden';
  const innerScroll = opts.flat ? '' : 'scroll-x';
  return el('div', { class: wrapperClass },
    el('div', { class: innerScroll || '' },
      el('table', { class: 'w-full text-sm' },
        el('thead', { class: 'text-[10px] uppercase tracking-widest text-muted- bg-card2-' },
          el('tr', {},
            el('th', { class: 'text-left px-4 py-2' }, 'Customer'),
            el('th', { class: 'text-left px-4 py-2 desktop-only' }, 'Service'),
            el('th', { class: 'text-right px-4 py-2' }, 'Revenue'),
            el('th', { class: 'text-left px-4 py-2' }, 'Date'),
            el('th', { class: 'text-left px-4 py-2' }, 'Status'),
          ),
        ),
        el('tbody', {},
          rows.map(s => el('tr', { class: 'border-t border-' },
            el('td', { class: 'px-4 py-2.5 font-medium' }, s.customer_name),
            el('td', { class: 'px-4 py-2.5 text-muted- desktop-only' }, nameFromId(state.serviceTypes, s.service_type_id)),
            el('td', { class: 'px-4 py-2.5 text-right tabular-nums' }, fmt.usd(s.revenue_amount)),
            el('td', { class: 'px-4 py-2.5 text-muted- tabular-nums' }, fmt.dateShort(s.sold_date)),
            el('td', { class: 'px-4 py-2.5' }, statusChip(s.audit_status)),
          )),
        ),
      ),
    ),
  );
}

// ──────────────────────────────────────────────────────────────────────────
// LEADERBOARD — computed live from profiles + sales
// ──────────────────────────────────────────────────────────────────────────
// Is this profile an INSIDE SALES (office staff) person? Best signal first:
// explicit role → linked CRM roster row → own CRM type (self) → name-
// signature map from the shared dataset. Used to scope the whole War Room
// family (leaderboard, individual goals, Hall of Fame) to office staff.
function isOfficeStaffProfile(p) {
  if (!p) return false;
  if (p.role === 'rep_office' || p.role === 'rep_office_lead' || p.role === 'rep_loyalty' || p.role === 'rep_loyalty_lead' || p.role === 'lifecycle_manager' || isOfficeOfficeRole(p.role)) return true;
  if (p.role === 'rep_app_only' || p.role === 'rep_sales' || p.role === 'rep_partner' || p.role === 'rep_team_lead') return false;
  const emp = frRosterRowForProfile(p);   // works even when the profile stores a branch id
  if (emp && emp.type_label) return crmSellerIs('office_staff', emp.type_label);
  if (state.profile && p.id === state.profile.id && state.myRepType) return crmSellerIs('office_staff', state.myRepType);
  try {
    const t = (state._indicatorRepTypeBySig || {})[_repTypeNameSig(getCanonicalRepName(p.full_name || ''))];
    if (t) return crmSellerIs('office_staff', t);
  } catch (e) { /* fall through */ }
  return false; // unknown type — self-heals once their CRM type syncs
}
const _wowMemo = { pool: null, map: null };
function computeLeaderboard(tab = 'total', range = null) {
  // Only people with sales access rank on the leaderboard: sales reps,
  // loyalty reps, and Admin + Sales. Auditors review and Admin (no sales)
  // manages — neither sells, so neither gets a row.
  const profilesAll = state.allProfiles.length ? state.allProfiles : [state.profile].filter(Boolean);
  // OFFICE STAFF ONLY — this is the Inside Sales leaderboard; D2D sales
  // reps have their own boards (Indicators/Competitions) and were showing
  // up here as permanent "No sales" rows. Type resolution, best signal
  // first: explicit role → linked CRM roster row (admins have the full
  // roster) → own CRM type (self) → name-signature map from the shared
  // dataset (available to every role).
  const renewalIds = new Set(state.sources.filter(s => sourceIsRenewal(s)).map(s => s.id));
  const isRenewalSale = s => s._crmRenewal ?? renewalIds.has(s.source_id);

  // Sales to aggregate — counts every sale that isn't cancelled/nsf/not_payable/reschedule.
  // This way the leaderboard ticks up as soon as a rep logs a sale, before audit.
  const yearStart = new Date(new Date().getFullYear(), 0, 1);
  const EXCLUDE = new Set(['cancelled', 'nsf', 'not_payable', 'reschedule', 'rejected']);
  const salesPool = dashboardSales().filter(s => {
    if (EXCLUDE.has(s.audit_status)) return false;
    const d = new Date(s.sold_date + 'T00:00');
    if (range) return d >= range.start && d <= range.end;
    return d >= yearStart;
  });
  // Rank rows: current office-staff sellers PLUS anyone — active or not —
  // who has revenue in the pool (per Isaac: a rep going inactive must not
  // drop their production off the board, or the pinned RIDD totals drift
  // away from the revenue tiles). Disabled/former reps only appear when
  // they actually have sales in the window.
  const _poolRepIds = new Set(salesPool.map(s => s.rep_id).filter(Boolean));
  const _boardScope = (typeof userScope === 'function') ? userScope('board_scope') : 'all';
  const profiles = profilesAll.filter(p => ((isSellerRole(p.role) && isOfficeStaffProfile(p)) || _poolRepIds.has(p.id)) && (_boardScope === 'all' || repInReach(_boardScope, p.full_name)));   // Reach: leaderboard rows

  // Week-over-Week % — this week's revenue vs last week's AT THE SAME POINT
  // in the week (a Wednesday compares against last week through Wednesday),
  // so the number is fair mid-week and converges to full-week by Saturday.
  // Weeks start Sunday, matching the date filter. Computed from the full
  // pool, independent of the selected range.
  let _wowByKey = (_wowMemo.pool === dashboardSales()) ? _wowMemo.map : null;
  if (!_wowByKey) {
    _wowByKey = new Map();
    const _iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const now = new Date();
    const curStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const prevStart = new Date(curStart); prevStart.setDate(prevStart.getDate() - 7);
    const curStartIso = _iso(curStart), prevStartIso = _iso(prevStart);
    const todayIso = _iso(now);
    const prevCut = new Date(prevStart); prevCut.setDate(prevCut.getDate() + now.getDay());
    const prevCutIso = _iso(prevCut);
    dashboardSales().forEach(s => {
      if (EXCLUDE.has(s.audit_status) || !s.sold_date) return;
      const k = s.rep_id || (s._crm && s._crmRep ? 'crm:' + s._crmRep : null);
      if (!k) return;
      let o = _wowByKey.get(k); if (!o) { o = { cur: 0, prev: 0 }; _wowByKey.set(k, o); }
      if (s.sold_date >= curStartIso && s.sold_date <= todayIso) o.cur += Number(s.revenue_amount || 0);
      else if (s.sold_date >= prevStartIso && s.sold_date <= prevCutIso) o.prev += Number(s.revenue_amount || 0);
    });
    _wowMemo.pool = dashboardSales(); _wowMemo.map = _wowByKey;
  }
  const _wowOf = (key) => {
    const o = _wowByKey.get(key);
    if (!o) return null;
    if (o.prev > 0) return (o.cur - o.prev) / o.prev;
    return o.cur > 0 ? Infinity : null;   // no last-week baseline → "New"
  };
  const _bestDayOf = (sales) => {
    const byDay = {};
    sales.forEach(s => { if (s.sold_date) byDay[s.sold_date] = (byDay[s.sold_date] || 0) + Number(s.revenue_amount || 0); });
    return Object.values(byDay).reduce((a, b) => Math.max(a, b), 0);
  };

  const rows = profiles.map(p => {
    let sales = salesPool.filter(s => s.rep_id === p.id);
    if (tab === 'new')      sales = sales.filter(s => !isRenewalSale(s));
    if (tab === 'renewals') sales = sales.filter(s =>  isRenewalSale(s));

    const count    = sales.length;
    const revenue  = sales.reduce((a, s) => a + Number(s.revenue_amount || 0), 0);
    // Initial = AVERAGE initial invoice per sale (not a sum).
    const initial  = count ? sales.reduce((a, s) => a + Number(s.initial_amount || 0), 0) / count : 0;
    // Recurring Rev = contract revenue only — total revenue minus one-time
    // service revenue (a sale is one-time when it carries no contract months).
    const oneTimeRev = sales.reduce((a, s) => {
      const m = Number(s.contract_months);
      if (m > 1) return a;
      // Sentricon is always a 12-month program — a blank agreement length is
      // a data error (flagged in the audit queue), not a one-time service.
      const svc = String(s._crmService || nameFromId(state.serviceTypes, s.service_type_id) || '');
      if (/sentricon/i.test(svc)) return a;
      return a + Number(s.revenue_amount || 0);
    }, 0);
    const recurring = Math.max(0, revenue - oneTimeRev);
    const ots = oneTimeRev;   // one-time service revenue (own column, per Isaac)
    // ACV = average value across ALL sales, one-time services included.
    const acv = count ? revenue / count : 0;

    // MY% = multi-year (≥18mo, includes 36/60mo) / (12mo + multi-year)
    const c12     = sales.filter(s => myBucketOf(s) === 'twelve').length;
    const cMY     = sales.filter(s => myBucketOf(s) === 'multi').length;
    const cTotal  = c12 + cMY;
    const my_pct  = cTotal > 0 ? cMY / cTotal : 0;

    // REC MIX% = contract sales / (contract sales + one-time)
    const cOneTime = sales.filter(s => !Number(s.contract_months) || Number(s.contract_months) <= 1).length;
    const rec_mix_pct = (cTotal + cOneTime) > 0 ? cTotal / (cTotal + cOneTime) : 0;
    // Auto Pay % — CRM rows only (manual upsell logs don't carry the field).
    const _apRows = sales.filter(s => s._crm);
    const auto_pay_pct = _apRows.length ? _apRows.filter(s => s._crmAutoPay).length / _apRows.length : null;

    return {
      rep_id: p.id,
      full_name: p.full_name,
      first_name: (p.full_name || '').split(' ')[0],
      avatar_url: p.avatar_url,
      initials: p.initials,
      office: state.offices.find(o => o.id === p.office_id)?.name || '',
      count, revenue, initial, recurring, ots, acv, my_pct, rec_mix_pct, auto_pay_pct,
      best_day: _bestDayOf(sales), wow: _wowOf(p.id),
      _sales: sales,   // drill-downs (verify against FieldRoutes)
    };
  });

  // CRM office-staff sellers WITHOUT an app account rank too (Isaac: "include
  // all revenue sold by office staff even if they're not active in the app").
  // Bridge rows carry rep_id=null + the seller's canonical CRM name — group
  // by name and build synthetic rows with the same math as profile rows.
  {
    const unmatched = new Map();
    salesPool.forEach(s => {
      if (s.rep_id != null || !s._crm || !s._crmRep) return;
      // System / integration logins (FieldRoutes Admin, RIDD Account, Pest
      // Booker…) rank under their own CRM name too (per Isaac, Sep 23) — the
      // board should read like FieldRoutes' roster and the sales feed.
      let g = unmatched.get(s._crmRep); if (!g) { g = []; unmatched.set(s._crmRep, g); }
      g.push(s);
    });
    unmatched.forEach((sales0, name) => {
      let sales = sales0;
      if (tab === 'new')      sales = sales.filter(s => !isRenewalSale(s));
      if (tab === 'renewals') sales = sales.filter(s =>  isRenewalSale(s));
      if (!sales.length) return;
      const count = sales.length;
      const revenue = sales.reduce((a, s) => a + Number(s.revenue_amount || 0), 0);
      const initial = count ? sales.reduce((a, s) => a + Number(s.initial_amount || 0), 0) / count : 0;
      const oneTimeRev = sales.reduce((a, s) => {
        const m = Number(s.contract_months);
        if (m > 1) return a;
        if (/sentricon/i.test(String(s._crmService || ''))) return a;
        return a + Number(s.revenue_amount || 0);
      }, 0);
      const recurring = Math.max(0, revenue - oneTimeRev);
      const ots = oneTimeRev;
      const acv = count ? revenue / count : 0;
      const c12 = sales.filter(s => myBucketOf(s) === 'twelve').length;
      const cMY = sales.filter(s => myBucketOf(s) === 'multi').length;
      const cTotal = c12 + cMY;
      const my_pct = cTotal > 0 ? cMY / cTotal : 0;
      const cOneTime = sales.filter(s => !Number(s.contract_months) || Number(s.contract_months) <= 1).length;
      const rec_mix_pct = (cTotal + cOneTime) > 0 ? cTotal / (cTotal + cOneTime) : 0;
      const _apRows = sales.filter(s => s._crm);
      const auto_pay_pct = _apRows.length ? _apRows.filter(s => s._crmAutoPay).length / _apRows.length : null;
      const disp = flipLastFirst(name);   // CRM exports "Last, First"
      rows.push({
        rep_id: 'crm:' + name,           // synthetic — no app profile behind it
        _noProfile: true,
        _system: FR_SYSTEM_NAME_RE.test(name),
        full_name: disp,
        first_name: disp,                // leaderboard shows full names for everyone
        avatar_url: null,
        initials: disp.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase(),
        office: (() => { const oid = sales.find(s => s.office_id)?.office_id; return state.offices.find(o => o.id === oid)?.name || ''; })(),
        count, revenue, initial, recurring, ots, acv, my_pct, rec_mix_pct, auto_pay_pct,
        best_day: _bestDayOf(sales), wow: _wowOf('crm:' + name),
        _sales: sales,
      });
    });
  }

  // ── RECONCILIATION ROW — whatever the board still hasn't attributed rolls
  // into ONE "House / System" row: CRM rows sold by system / integration
  // accounts (Referral, Pest Booker, RIDD Account, …) and rows whose app
  // profile was deleted. The tiles count these, so without this row the
  // pinned RIDD totals could never equal the revenue cards (per Isaac:
  // every FieldRoutes dollar has to land somewhere visible).
  {
    const covered = new Set(profiles.map(p => p.id));
    let sales = salesPool.filter(s => {
      if (s.rep_id != null) return !covered.has(s.rep_id);
      return !(s._crm && s._crmRep);   // named CRM sellers (system logins included) have their own row
    });
    if (tab === 'new')      sales = sales.filter(s => !isRenewalSale(s));
    if (tab === 'renewals') sales = sales.filter(s =>  isRenewalSale(s));
    if (sales.length) {
      const count = sales.length;
      const revenue = sales.reduce((a, s) => a + Number(s.revenue_amount || 0), 0);
      const initial = count ? sales.reduce((a, s) => a + Number(s.initial_amount || 0), 0) / count : 0;
      const oneTimeRev = sales.reduce((a, s) => {
        const m = Number(s.contract_months);
        if (m > 1) return a;
        if (/sentricon/i.test(String(s._crmService || ''))) return a;
        return a + Number(s.revenue_amount || 0);
      }, 0);
      const recurring = Math.max(0, revenue - oneTimeRev);
      const acv = count ? revenue / count : 0;
      const c12 = sales.filter(s => myBucketOf(s) === 'twelve').length;
      const cMY = sales.filter(s => myBucketOf(s) === 'multi').length;
      const cTotal = c12 + cMY;
      const cOneTime = sales.filter(s => !Number(s.contract_months) || Number(s.contract_months) <= 1).length;
      const _apRows = sales.filter(s => s._crm);
      rows.push({
        rep_id: 'crm:__house__',
        _noProfile: true,
        full_name: 'House / System',
        first_name: 'House / System',
        avatar_url: null,
        initials: '🔧',
        office: '',
        count, revenue, initial, recurring, ots: oneTimeRev, acv,
        my_pct: cTotal > 0 ? cMY / cTotal : 0,
        rec_mix_pct: (cTotal + cOneTime) > 0 ? cTotal / (cTotal + cOneTime) : 0,
        auto_pay_pct: _apRows.length ? _apRows.filter(s => s._crmAutoPay).length / _apRows.length : null,
        best_day: _bestDayOf(sales), wow: null,
        _sales: sales,
      });
    }
  }

  // Sort by active sort column (default: sales desc)
  const sortKey = state.dashLeaderSort;
  const keyMap = { sales: 'count', revenue: 'revenue', initial: 'initial', recurring: 'recurring', ots: 'ots', acv: 'acv', my_pct: 'my_pct', rec_mix_pct: 'rec_mix_pct', auto_pay: 'auto_pay_pct' };
  const k = keyMap[sortKey] || 'count';
  rows.sort((a, b) => (b[k] || 0) - (a[k] || 0));
  return rows;
}

// ──────────────────────────────────────────────────────────────────────────
// BADGE SYSTEM — gamification chips shown on the leaderboard
// ──────────────────────────────────────────────────────────────────────────
// Two badge families:
//   • First Blood — auto, daily — whoever logs the first sale of the day. Resets at midnight.
//   • Hall of Fame — auto, persistent — whoever currently holds a company-wide record.
//     Transfers automatically when someone beats the record.
const BADGE_DEFS = {
  first_blood: { label: 'First Blood', emoji: '🩸', color: '#DC2626', desc: 'First sale of the day (resets daily)' },
  best_day:    { label: 'Best Day',    emoji: '🏆', color: '#DF643A', desc: 'Holds the company best-day record' },
  best_week:   { label: 'Best Week',   emoji: '🏆', color: '#DF643A', desc: 'Holds the company best-week record' },
  best_month:  { label: 'Best Month',  emoji: '🏆', color: '#DF643A', desc: 'Holds the company best-month record' },
};

// Returns a map { rep_id: Set([...badge codes]) }
const _badgeMemo = { pool: null, day: null, out: null };
function computeBadges() {
  const _pool = dashboardSales();
  const _day = bizTodayIso();
  if (_badgeMemo.pool === _pool && _badgeMemo.day === _day) return _badgeMemo.out;
  const _out = _computeBadgesUncached();
  _badgeMemo.pool = _pool; _badgeMemo.day = _day; _badgeMemo.out = _out;
  return _out;
}
function _computeBadgesUncached() {
  const badges = {};
  const add = (repId, code) => {
    if (!repId) return;
    if (!badges[repId]) badges[repId] = new Set();
    badges[repId].add(code);
  };

  // ── First Blood — first sale of TODAY (resets daily) ──
  const todayKey = bizTodayIso();   // business day, pinned ET
  const salesToday = dashboardSales().filter(s => s.sold_date === todayKey);
  if (salesToday.length) {
    const earliest = salesToday.reduce((a, b) => {
      const ta = new Date(a.created_at || a.sold_date).getTime();
      const tb = new Date(b.created_at || b.sold_date).getTime();
      return ta <= tb ? a : b;
    });
    if (earliest) add(earliest.rep_id, 'first_blood');
  }

  // ── Hall of Fame — company-wide bests persist until someone beats them ──
  const profiles = state.allProfiles.length ? state.allProfiles : [state.profile].filter(Boolean);
  const byRep = groupBy(dashboardSales(), s => s.rep_id);
  let bestDayHolder = null,  bestDayRev = 0;
  let bestWeekHolder = null, bestWeekRev = 0;
  let bestMonthHolder = null, bestMonthRev = 0;
  profiles.forEach(p => {
    const r = computeRepRecords(p.id, byRep[p.id] || []);
    if (r.bestDay.revenue   > bestDayRev)   { bestDayHolder   = p.id; bestDayRev   = r.bestDay.revenue;   }
    if (r.bestWeek.revenue  > bestWeekRev)  { bestWeekHolder  = p.id; bestWeekRev  = r.bestWeek.revenue;  }
    if (r.bestMonth.revenue > bestMonthRev) { bestMonthHolder = p.id; bestMonthRev = r.bestMonth.revenue; }
  });
  if (bestDayRev   > 0) add(bestDayHolder,   'best_day');
  if (bestWeekRev  > 0) add(bestWeekHolder,  'best_week');
  if (bestMonthRev > 0) add(bestMonthHolder, 'best_month');

  return badges;
}

// Compute personal records for a rep across all their history
function computeRepRecords(repId, repSales) {
  const approved = (repSales || []).filter(s => ['serviced','approved'].includes(s.audit_status));
  // Best day
  const byDay = {};
  for (const s of approved) {
    byDay[s.sold_date] = byDay[s.sold_date] || { date: s.sold_date, count: 0, revenue: 0 };
    byDay[s.sold_date].count += 1;
    byDay[s.sold_date].revenue += Number(s.revenue_amount || 0);
  }
  const days = Object.values(byDay);
  const bestDay = days.length ? days.reduce((a, b) => (b.revenue > a.revenue ? b : a)) : { date: null, count: 0, revenue: 0 };

  // Best week
  const byWeek = {};
  for (const s of approved) {
    const d = new Date(s.sold_date + 'T00:00');
    const ws = new Date(d); ws.setDate(ws.getDate() - ws.getDay());
    const key = ws.toISOString().slice(0, 10);
    byWeek[key] = byWeek[key] || { weekStart: key, count: 0, revenue: 0 };
    byWeek[key].count += 1;
    byWeek[key].revenue += Number(s.revenue_amount || 0);
  }
  const weeks = Object.values(byWeek);
  const bestWeek = weeks.length ? weeks.reduce((a, b) => (b.revenue > a.revenue ? b : a)) : { weekStart: null, count: 0, revenue: 0 };

  // Best month
  const byMonth = {};
  for (const s of approved) {
    const key = s.sold_date.slice(0, 7); // YYYY-MM
    byMonth[key] = byMonth[key] || { month: key, count: 0, revenue: 0 };
    byMonth[key].count += 1;
    byMonth[key].revenue += Number(s.revenue_amount || 0);
  }
  const months = Object.values(byMonth);
  const bestMonth = months.length ? months.reduce((a, b) => (b.revenue > a.revenue ? b : a)) : { month: null, count: 0, revenue: 0 };

  return { bestDay, bestWeek, bestMonth };
}


// Renewal detection for uploaded indicator sales. Now reads the SAME source
// revenue classification as reporting (Configurations → Lead Sources): a source
// counts as a renewal when its Revenue Type is Renewal. With no override it
// falls back to the name rule (…Renewal…), so default behavior is unchanged —
// but an admin retag in one place now applies to indicators too.
const _IND_RENEWAL_RE = /renewal/i; // legacy default, retained for reference
function _indicatorIsRenewal(s) { return reportingSourceClass(s && s.source ? String(s.source) : '') === 'renewal'; }
// Page-level exclusions (per Isaac, Sep 2026): one-time services, 3-day RORs
// and renewals can be dropped from every Indicators number + Performance
// Trends. Session-only, off by default. One-time = the service's lifecycle
// in Configurations says so, or the name / cancel reason reads one-time.
// Exclude switches RETIRED (per Isaac, Oct 16): one-time / 3-day ROR / renewal are split out where they matter (the
// revenue metrics, the office New / Renewal lens, attrition's own exclusions), so nothing filters them out page-wide.
// Always off — an old saved view or session can't leave a hidden filter on.
function indicatorExcl() { return (state.indicatorExcl = { oneTime: false, ror: false, renewal: false }); }
function indicatorExclKey() { const x = indicatorExcl(); return (x.oneTime ? 'o' : '') + (x.ror ? 'r' : '') + (x.renewal ? 'n' : ''); }
// One-time is a property of the SERVICE TYPE (per Isaac, Nov 7): Settings → Reporting rules → Service types
// (lifecycle), defaulting to the name ("One Time …"). The cancel reason no longer makes a sale one-time — a
// one-time plan should always close as "One Time Service", and a mismatch is a CRM fix, not a definition.
function _indIsOneTimeSale(s) {
  if (!s) return false;
  const nm = String(s.subscription || '').trim();
  const lc = (typeof reportingServiceLifecycleMap === 'function') ? reportingServiceLifecycleMap().get(nm) : null;
  if (lc) return lc === 'onetime';
  return _ONETIME_SUB_RE.test(nm);
}
// ACV split (per Isaac + Pere, Sep 30): one-time services dragged ACV down.
//   ACV            = recurring NEW sales only (no one-time, no renewals)
//   Weighted ACV   = every sale
//   One-Time ACV   = one-time services only
//   Renewal ACV    = renewal-source sales only
// Contract value ÷ sales in each bucket; a renewal one-time counts as renewal.
function indAcvSplit(sales) {
  const o = { allRev: 0, allN: 0, coreRev: 0, coreN: 0, otsRev: 0, otsN: 0, renRev: 0, renN: 0 };
  for (const s of sales || []) {
    const v = Number(s && s.contractValue) || 0;
    o.allRev += v; o.allN++;
    if (_indicatorIsRenewal(s)) { o.renRev += v; o.renN++; }
    else if (_indIsOneTimeSale(s)) { o.otsRev += v; o.otsN++; }
    else { o.coreRev += v; o.coreN++; }
  }
  const d = (a, b) => b > 0 ? a / b : 0;
  o.acv = d(o.coreRev, o.coreN); o.acvW = d(o.allRev, o.allN); o.acvOts = d(o.otsRev, o.otsN); o.acvRen = d(o.renRev, o.renN);
  return o;
}
function _indExclDrop(s) {
  const x = indicatorExcl();
  if (x.oneTime && _indIsOneTimeSale(s)) return true;
  if (x.ror && _is3DayROR(s)) return true;
  if (x.renewal && _indicatorIsRenewal(s)) return true;
  return false;
}
// Service types RIDD excludes by default from all reporting (mirrors the CRM's
// Global excluded service types) — fees, chargebacks, follow-ups, inspections,
// removals, etc. that aren't real new production. Matched on the subscription
// name (case-insensitive, "(Hidden)" + any leading "Office:" prefix stripped).
// Edit this list to add/remove an excluded service.
const _IND_EXCLUDED_SERVICES = new Set([
  'ach chargeback', 'early cancellation fee', 'german roach initial', 'rodent station removal',
  'sentricon station removal', 'tech follow up', 'box elder treatment', 'german roach follow up',
  'initial interior', 'inspection', 'late fee', 'paid in full',
]);
// Editable in Settings → Configurations → Indicators (per Isaac, Sep 30):
// state.indicatorExclServices (null = the default list above).
function indicatorExcludedServices() {
  const v = state.indicatorExclServices;
  if (Array.isArray(v)) { if (!_indSvcMemo.src || _indSvcMemo.src !== v) { _indSvcMemo.src = v; _indSvcMemo.set = new Set(v.map(x => String(x).toLowerCase().replace(/\(hidden\)/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean)); } return _indSvcMemo.set; }
  return _IND_EXCLUDED_SERVICES;
}
const _indSvcMemo = { src: null, set: null };
function _indicatorServiceExcluded(s) {
  const EX = indicatorExcludedServices();
  const n = String(s && s.subscription || '').toLowerCase().replace(/\(hidden\)/g, '').replace(/\s+/g, ' ').trim();
  if (EX.has(n)) return true;
  const ci = n.indexOf(':'); // strip a leading office prefix, e.g. "salt lake: box elder treatment"
  return ci >= 0 && EX.has(n.slice(ci + 1).trim());
}
// Teams left out of Indicators entirely (per Isaac, Sep 30) — every sale by a
// rep on one of these teams drops from every Indicators metric. Separate from
// a competition's own excluded teams.
function indicatorExcludedTeams() { return new Set(Array.isArray(state.indicatorExclTeams) ? state.indicatorExclTeams : []); }
const INDICATOR_DEPTS = [
  ['all',    'All'],
  ['d2d',    'Sales Rep'],
  ['office', 'Office Staff'],
  ['techs',  'Technician'],
];
const _indSalesCache = { src: null, cfg: '', byKey: new Map() };
// Serviced Revenue (per Isaac, Oct 29): Pending / Serviced minus Pending — only accounts that have had at least
// their initial service. Same evidence the Pending/Serviced gate trusts first: a completed service count or a
// serviced date, else a Completed initial. Manual sheets read their own Status column (Serviced).
function frServiced(s) {
  if (!frPendingServiced(s)) return false;
  if (state._indManualMode) return String(s.status || '').trim().toLowerCase() === 'serviced';
  if ((Number(s.services) || 0) > 0 || String(s.servicedDate || '').trim()) return true;
  return String(s.initialStatus || '').trim().toLowerCase() === 'completed';
}
// The Revenue metric pick (Filters): 'pending_serviced' (default) · 'serviced' · 'all' (= Sold Revenue).
function indAcctOk(s, acct) {
  const a = acct || state.indicatorAcctStatus || 'pending_serviced';
  return a === 'all' ? true : a === 'serviced' ? frServiced(s) : frPendingServiced(s);
}
// The FieldRoutes "Pending / Serviced Accounts" gate as a standalone
// predicate — initial-appointment status Pending or Completed, minus the
// global service exclusions. indicatorSales() applies it to every metric on
// the Indicators tab; consumers that read the raw array directly (My Stats,
// weekly recap) call it themselves so EVERYTHING on that tab reconciles with
// the CRM's Sales Leaderboard. Comp boards keep their own comp rules.
// ── MY% SERVICE EXCLUSIONS ──────────────────────────────────────────────
// Some services are not really sold on term length, so scoring a rep's MY%
// on them just adds noise in whichever direction the CRM happens to default
// the agreement. Those services drop out of BOTH sides of the ratio - they
// still count everywhere else (revenue, ACV, counts, records, KOTH).
// Default: Sentricon. Editable in Settings > Configurations.
// SCOPE: display metric ONLY. commissionCompute keeps its own revenue-
// weighted myPct (see the Multi-Year Bonus/Deduction block) and is
// deliberately untouched - that one is pay, and changing it moves payouts.
const MY_EXCLUDE_DEFAULT = ['sentricon'];
function myExcludeTerms() {
  const v = state.indicatorMyExclServiceTerms;
  return (Array.isArray(v) && v.length) ? v : MY_EXCLUDE_DEFAULT;
}
function _myServiceNameOf(s) {
  if (!s) return '';
  if (s.subscription) return String(s.subscription);              // indicators raw-sales pool
  if (s._crmService) return String(s._crmService);                // app-native pool, CRM-matched
  if (s.service_type_id != null && typeof nameFromId === 'function') {
    return String(nameFromId(state.serviceTypes, s.service_type_id) || '');
  }
  return String(s.service || '');
}
function myExcludedFromPct(s) {
  const n = _myServiceNameOf(s).toLowerCase();
  if (!n) return false;
  return myExcludeTerms().some(t => t && n.includes(String(t).toLowerCase()));
}
// The ONE place that decides which side of the MY% ratio a sale lands on.
// 'multi' | 'twelve' | null, where null means out of the ratio entirely.
// Also unifies the threshold at >=18: the codebase previously ran >=18 in
// some places and >12 in others, so 13-17mo contracts counted as multi-year
// on the Power Ranking and team PDFs but not on the rep leaderboard - the
// same rep read differently screen to screen.
// ── ONE definition per metric, every dashboard (per Isaac, Oct 28 — "consistency, no confusion"). ───────────────
// Renewal = the source's Revenue Type (CRM rows carry the source name, app rows a source id).
function metricIsRenewal(s) {
  if (!s) return false;
  if (typeof _indicatorIsRenewal === 'function' && s.source && _indicatorIsRenewal(s)) return true;
  return typeof isRenewalSource === 'function' && s.sale_kind !== 'upsell' && isRenewalSource(s);
}
// Avg Initial = every NEW sale, one-time services included; renewals out (a re-sign carries no real initial).
function avgInitialEligible(s) { return !!s && !metricIsRenewal(s); }
// The one Avg Initial (and Avg Pest Initial) mean — rows in, average out (0 when none qualify).
function meanInitial(list, pest) {
  let t = 0, n = 0;
  for (const s of (list || [])) { if (!(pest ? avgPestEligible(s) : avgInitialEligible(s))) continue; t += Number(s.initialPrice != null ? s.initialPrice : s.initial_amount) || 0; n++; }
  return n ? t / n : 0;
}
// Avg Pest Initial = Avg Initial minus the configured high-ticket services (Sentricon, German roach, interior
// flea — Configurations). Oct 28 (per Isaac): it "just removes" those — one-time services now count (Oct 16 had
// them out). One rule for every Avg Pest on the dashboards, player cards, trends and PDFs. (Competition rules
// keep their own list.)
function avgPestEligible(s) {
  if (!avgInitialEligible(s)) return false;
  return !(typeof pestInitialExclRe === 'function' && pestInitialExclRe().test(String(s.subscription || '')));
}
// Multi-Year % (per Isaac, Oct 16 + Oct 28): 18+ months ÷ (12 + 18+), one-time services and Sentricon out of both
// sides. The base bucket counts every source — the Inside Sales League still breaks ties on it, so it is kept as
// is for the competition (myBucketOfAllSources).
function myBucketOfAllSources(s) {
  if (!s || myExcludedFromPct(s)) return null;
  if (_indIsOneTimeSale(s) || /sentricon/i.test(_myServiceNameOf(s))) return null;
  const m = Number(s.contract != null ? s.contract : s.contract_months) || 0;
  if (m >= 18) return 'multi';
  if (m === 12) return 'twelve';
  return null;
}
// Dashboards' Multi-Year % = new sales only (renewals out, Oct 28) …
function myBucketOf(s) { return metricIsRenewal(s) ? null : myBucketOfAllSources(s); }
// … and Renewal Multi-Year % = the same split over renewals only: how many re-sign for more than 12 months.
function myBucketOfRenewal(s) { return metricIsRenewal(s) ? myBucketOfAllSources(s) : null; }
// Customers DELETED inside FieldRoutes leave orphan rows in the RevHawk
// mirror (the CRM's live reports drop them, the warehouse keeps them). The
// mirror carries no deletion marker, so this admin-maintained ID list
// (Settings → Configurations) is the source of truth — excluded from EVERY
// dataset so app numbers align with the CRM exactly.
// Server-published deleted-customer list (per Isaac, Oct 29 — Noah Shadix's P/S was $2,056 high on two customers
// deleted in FieldRoutes). The orphan / stale-pending sets below were only ever computed from the Reporting
// snapshot, which reps never load and admins load in the background — so a rep's own dashboard, and anyone's
// before the snapshot arrived, counted deleted customers. The crm-excluded server job publishes the same two
// rules as customer ids (app_settings.crm_excluded); everyone loads it once, and the set uses both sources.
function _loadCrmExcluded() {
  if (state._crmExcludedKick) return; state._crmExcludedKick = true;
  if ((typeof DEMO !== 'undefined' && DEMO) || typeof supabase === 'undefined' || !supabase) return;
  const done = () => { if (typeof _indCfgRev !== 'undefined') _indCfgRev++; try { mountApp(); } catch (e) { /* not mounted yet */ } };
  supabase.from('app_settings').select('value').eq('key', 'crm_excluded').maybeSingle().then(({ data }) => {
    const v = data && data.value;
    state._crmExcluded = v ? { orphans: (v.orphans || []).map(String), stale: (v.stale_pending || []).map(String), at: v.at || null } : null;
    if (state._crmExcluded) done();
  }, () => {});
  // The nightly FieldRoutes scan list too (still behind its Configurations switch).
  if (typeof _loadCrmDeletedIds === 'function') _loadCrmDeletedIds().then(() => { if ((state._crmDeletedIds || []).length) done(); }, () => {});
}
function deletedCustIdSet() {
  _loadCrmExcluded();
  const set = new Set();   // (manual deleted-ID list retired per Isaac, Sep 30 — deletions come from the sync's checks only)
  const _ex = state._crmExcluded;
  if (_ex && reportingAutoExcludeOrphans()) _ex.orphans.forEach(id => set.add(id));
  // Auto-detected orphans: subscriptions whose customer id has NO customer
  // record in FieldRoutes any more (deleted in the CRM). Flagged by the sync
  // as customer_missing; excluded here unless an admin turns the rule off.
  if (reportingAutoExcludeOrphans()) for (const id of (state._orphanCustIds || [])) set.add(id);
  // Nightly FieldRoutes scan: ids the CRM no longer returns (same switch).
  if (reportingAutoExcludeOrphans()) for (const id of (state._crmDeletedIds || [])) set.add(id);
  // Stale pending: no longer excluded automatically (per Isaac, Oct 29). A Pending initial more than a week past
  // goes to Auditing → Possibly deleted customers; the ones an admin marks Deleted are held here for good.
  if (typeof crmDeletedConfirmedIds === 'function') crmDeletedConfirmedIds().forEach(id => set.add(String(id)));
  return set;
}
function reportingAutoExcludeOrphans() {
  const r = _adminRules(); if (r && typeof r.autoExclOrphans === 'boolean') return r.autoExclOrphans;
  return true; }
function setReportingAutoExcludeOrphans(b) { _setAdminRule('autoExclOrphans', !!b); if (typeof _applyLiveDataRules === 'function') _applyLiveDataRules(); }
// Rows the sync flagged as having no CRM customer record. Kept aside (not in
// the working snapshot) so Settings can list them for review.
function orphanSubRows() { return state._orphanSubs || []; }
function indicatorSales() {
  const dept = state.indicatorDept || 'all';
  const src = state._indicatorRawSales || [];
  // CRM-style user filters (session-only; default = unfiltered, so nothing
  // changes until the user opens the Filters panel and picks something).
  if (state.indicatorAcctStatus === 'passed_audit') { state.indicatorAcctStatus = 'pending_serviced'; state.indicatorPassedAudit = true; }   // old Metric value → the toggle
  const _acct       = state.indicatorAcctStatus || 'pending_serviced';   // default = Pending/Serviced (matches the CRM Sales Leaderboard config)
  const _audit      = state.indicatorPassedAudit === true;   // Filters → Passed Audit only (per Isaac, Oct 16 — a toggle, on top of the Metric)
  const _exclSvc    = state.indicatorExclServiceTypes || [];
  const _inclSvc    = state.indicatorInclServiceTypes || [];
  const _inclSrcArr = state.indicatorInclSources || [];
  const _exclSrcArr = state.indicatorExclSources || [];
  // Cache filtered views per dept+comps+filters. A render calls this dozens of
  // times; the cache resets when the upload (array identity), any saved config,
  // or a filter changes.
  const cfg = _indCfgRev + '|' + (state.indicatorsComps ? 1 : 0)
    + '|' + _acct + (_audit ? '+pa' : '') + '#' + _exclSvc.join('~') + '#' + _inclSvc.join('~') + '#' + _inclSrcArr.join('~') + '#' + _exclSrcArr.join('~')
    + '#' + (state.indicatorDeletedCustIds || []).join('~') + '#x' + indicatorExclKey()
    + '#t' + (state.indicatorExclTeams || []).join('~') + '#s' + (Array.isArray(state.indicatorExclServices) ? state.indicatorExclServices.join('~') : 'def');
  if (_indSalesCache.src !== src || _indSalesCache.cfg !== cfg) {
    _indSalesCache.src = src; _indSalesCache.cfg = cfg; _indSalesCache.byKey.clear();
  }
  const hit = _indSalesCache.byKey.get(dept);
  if (hit) return hit;
  // Comps mode — competition exclusions. OFF (default): branch level shows
  // everything, no exclusions at any level. ON: comp rules apply — currently
  // reps on excluded teams (Manage Teams); extend here as comp rules grow.
  // Sold-Not-Started accounts (sold but cancelled before ever receiving a
  // service) are not real customers — their revenue/counts are stripped from
  // EVERY indicator metric so the page reflects pending + serviced production
  // only. Serviced-then-cancelled accounts still count (they got service).
  // Cancel Analysis reads state._indicatorRawSales directly when it needs the
  // raw mix back.
  // Excluded lead sources (Settings → Configurations) now drop from the
  // Indicators tab too, matching Reporting.
  const _exclSrc = (typeof reportingExcludedSources === 'function') ? reportingExcludedSources() : new Set();
  // Sold-Not-Started accounts (no service and not active+pending — closed on
  // the sales-rep side, frozen, no appointment, initial appt cancelled, or sold
  // then cancelled before service) aren't real production, so they're stripped
  // from EVERY indicator metric. Leaves only active-pending + serviced accounts.
  const _exclSvcSet = _exclSvc.length ? new Set(_exclSvc) : null;
  const _inclSvcSet = _inclSvc.length ? new Set(_inclSvc) : null;
  const _inclSrcSet = _inclSrcArr.length ? new Set(_inclSrcArr) : null;
  const _exclSrcSet = _exclSrcArr.length ? new Set(_exclSrcArr) : null;
  const _delSet = deletedCustIdSet();
  const _exTeams = indicatorExcludedTeams();
  const _teamMemo = new Map();
  const _teamOfRep = (r) => { const k = String(r || ''); if (!_teamMemo.has(k)) _teamMemo.set(k, (typeof getRepTeam === 'function' ? getRepTeam(k) : '') || ''); return _teamMemo.get(k); };
  let all = src.filter(s => {
    // Deleted-in-CRM orphans (see deletedCustIdSet above) never count.
    if (_delSet.size && _delSet.has(String(s.customerId != null ? s.customerId : ''))) return false;
    // FieldRoutes' GLOBAL report exclusions — billing artifacts, not sales.
    // Matches the CRM Sales Leaderboard's "Global:" excluded service types so
    // the two reconcile to the penny.
    if (FR_GLOBAL_EXCLUDED_SERVICES.has(String(s.subscription || '').trim())) return false;
    // Filters panel: exclude one-time services / 3-day RORs / renewals.
    if (_indExclDrop(s)) return false;
    // Excluded teams (Configurations → Indicators).
    if (_exTeams.size && _exTeams.has(_teamOfRep(s.rep)) && teamOfSale(s)) return false;   // only the sales made in that team's role (per Isaac, Oct 15)
    // Account status. Default "Pending / Serviced" now uses FIELDROUTES' OWN
    // definition: the account's initial-appointment status is Pending or
    // Completed. Verified against the CRM's Sales Leaderboard to the penny
    // (e.g. Drew Sauer $409,600.97 ✓ — the old heuristic showed $369,579
    // because it also required the subscription to be Active). Older
    // snapshots without the Initial Status column fall back to the legacy
    // sold-not-started heuristic.
    // Manual sheets: the CRM Status column is ALWAYS the gate — Pending /
    // Serviced count, Canceled / Not Serviced never do (per Isaac) — even
    // when the Filters panel is set to "all".
    if (state._indManualMode) { if (!frPendingServiced(s)) return false; }
    else if (!indAcctOk(s, _acct)) return false;
    // Passed Audit only (per Isaac, Oct 16): the Metric's sales AND flagged Passed Audit, page-wide.
    if (_audit && !/passed\s*audit/i.test(String(s.customerFlags || ''))) return false;
    if (_indicatorServiceExcluded(s)) return false;
    const _s = String(s.source || '').trim();
    if (_exclSrc.has(_s)) return false;
    // ── CRM-style filters (Filters panel) ──
    const _sub = (s.subscription || '').trim();
    if (_exclSvcSet && _exclSvcSet.has(_sub)) return false;                      // "exclude these services"
    if (_inclSvcSet && !_inclSvcSet.has(_sub)) return false;                     // "only these services"
    if (_inclSrcSet && !_inclSrcSet.has(_s)) return false;                       // "only these sources"
    if (_exclSrcSet && _exclSrcSet.has(_s)) return false;                        // "exclude these sources"
    return true;
  });
  if (state.indicatorsComps) all = all.filter(s => !isRepExcluded(s.rep));
  const out = dept === 'all' ? all : all.filter(s => _indicatorDeptOf(s) === dept);
  _indSalesCache.byKey.set(dept, out);
  return out;
}

// ── CRM Reconcile (admin) ────────────────────────────────────────────────
// Paste the legacy CRM Sales Leaderboard's SalesReport CSV (one rep's
// account list) and get a row-level diff against the app's own pool: which
// accounts are missing from the synced data entirely, which are excluded and
// by exactly WHICH rule, which are attributed to a different rep, and which
// the app counts that the CRM export doesn't. Ends "the totals are off"
// debates by naming the accounts instead of guessing at rules.
function _crmReconCsv(text) {
  const s = String(text || '').replace(/^﻿/, '');
  const out = []; let field = '', rec = [], inQ = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { rec.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      rec.push(field); field = '';
      if (rec.length > 1 || rec[0] !== '') out.push(rec);
      rec = [];
    } else field += ch;
  }
  rec.push(field);
  if (rec.length > 1 || rec[0] !== '') out.push(rec);
  return out;
}
function openCrmReconcileModal() {
  const nameKey = (n) => String(n || '').toLowerCase().replace(/[^a-z]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  // Alias-aware resolution: "Lex Magaletta" (CSV) and "Magaletta, Alexander"
  // (app canonical) are the same human via the rep-alias store — fold every
  // known spelling's key to its canonical's key so cross-spelling rows don't
  // false-flag as "counted under a different rep" (242 rows of noise in the
  // Jul 2026 run, all one person).
  const _aliasKey = new Map();
  Object.entries(state._indicatorRepAlias || {}).forEach(([from, to]) => {
    _aliasKey.set(nameKey(from), nameKey(getCanonicalRepName(to)));
  });
  const repKeyOf = (n) => {
    const k = nameKey(getCanonicalRepName(n));
    return _aliasKey.get(k) || k;
  };
  // Why is this raw row NOT in the canonical pool? Mirrors the gate order
  // inside indicatorSales() exactly — if that changes, keep this in sync so
  // the report never lies about the reason.
  const _exclSrc = (typeof reportingExcludedSources === 'function') ? reportingExcludedSources() : new Set();
  const _delSet = deletedCustIdSet();
  const _exclSvcSet = (state.indicatorExclServiceTypes || []).length ? new Set(state.indicatorExclServiceTypes) : null;
  const _inclSvcSet = (state.indicatorInclServiceTypes || []).length ? new Set(state.indicatorInclServiceTypes) : null;
  const _inclSrcSet = (state.indicatorInclSources || []).length ? new Set(state.indicatorInclSources) : null;
  const _exclSrcSet = (state.indicatorExclSources || []).length ? new Set(state.indicatorExclSources) : null;
  const gateReason = (s) => {
    if (_delSet.size && _delSet.has(String(s.customerId != null ? s.customerId : ''))) return 'deleted-accounts list (Settings → Configurations)';
    if (FR_GLOBAL_EXCLUDED_SERVICES.has(String(s.subscription || '').trim())) return 'globally excluded service “' + s.subscription + '”';
    // Mirror of the served-evidence early-accept in frPendingServiced.
    if ((Number(s.services) || 0) > 0 || String(s.servicedDate || '').trim()) return null;
    const _alive = String(s.active || '').trim().toLowerCase();
    if (_alive === 'no') return 'cancelled before first service (CRM status Canceled / Not Serviced)';
    if (_isSoldNotStarted(s) && _alive !== 'yes') return 'Sold-Not-Started cancellation reason (sub not active)';
    if (_scInitialStatusHasData()) {
      const ist = String(s.initialStatus || '').trim().toLowerCase();
      if (ist === 'no appointment') return 'not scheduled yet (No Appointment) — Subscription Added, not Pending/Serviced';
      if (ist !== 'pending' && ist !== 'completed') return 'initial appt status “' + (s.initialStatus || '—') + '” (not Pending/Completed)';
    } else if (_scIsSoldNotStarted(s)) return 'Sold-Not-Started (legacy heuristic)';
    if (_indicatorServiceExcluded(s)) return 'excluded service “' + s.subscription + '” (Settings → Configurations)';
    { const _tm = (typeof teamOfSale === 'function') ? teamOfSale(s) : ''; if (_tm && indicatorExcludedTeams().has(_tm)) return 'excluded team “' + _tm + '” (Settings → Configurations → Indicators)'; }
    const _s = String(s.source || '').trim();
    if (_exclSrc.has(_s)) return 'excluded source “' + (_s || '—') + '” (Settings → Configurations)';
    const _sub = String(s.subscription || '').trim();
    if (_exclSvcSet && _exclSvcSet.has(_sub)) return 'session filter: excluded service “' + _sub + '”';
    if (_inclSvcSet && !_inclSvcSet.has(_sub)) return 'session filter: not in included services';
    if (_inclSrcSet && !_inclSrcSet.has(_s)) return 'session filter: not in included sources';
    if (_exclSrcSet && _exclSrcSet.has(_s)) return 'session filter: excluded source “' + _s + '”';
    if (state.indicatorsComps && isRepExcluded(s.rep)) return 'comp exclusion (team excluded)';
    return null;
  };
  const money = fmt.usd;
  const run = (text, resBox, copyBtn) => {
    const recs = _crmReconCsv(text);
    if (recs.length < 2) { resBox.textContent = 'Paste the full CSV, header row included.'; return; }
    const hdr = recs[0].map(h => String(h || '').trim().toLowerCase());
    const col = (n) => hdr.indexOf(n);
    const iId = col('customer id'), iCust = col('customer'), iSub = col('subscription'),
          iRep = col('sales rep'), iDate = col('date sold'), iCv = col('contract value');
    if (iId < 0 || iCv < 0) { resBox.textContent = 'Couldn’t find “Customer ID” / “Contract Value” columns — is this the SalesReport export?'; return; }
    const num = (v) => parseFloat(String(v || '0').replace(/[$,]/g, '')) || 0;
    const crmRows = recs.slice(1).filter(r => String(r[iId] || '').trim()).map(r => ({
      id: String(r[iId]).trim(), customer: iCust >= 0 ? (r[iCust] || '') : '',
      sub: iSub >= 0 ? (r[iSub] || '') : '', rep: iRep >= 0 ? (r[iRep] || '') : '',
      date: iDate >= 0 ? (r[iDate] || '') : '', cv: num(r[iCv]),
    }));
    const crmTotal = crmRows.reduce((a, r) => a + r.cv, 0);
    const repKeys = new Set(crmRows.map(r => repKeyOf(r.rep)).filter(Boolean));
    const raw = state._indicatorRawSales || [];
    const byId = new Map();
    raw.forEach(s => {
      const id = String(s.customerId != null ? s.customerId : '').trim();
      if (!id) return;
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(s);
    });
    const missing = [], excluded = [], otherRep = [], valueDiff = [], extras = [];
    let matchedCv = 0, matchedN = 0;
    const crmIds = new Set(crmRows.map(r => r.id));
    const usedRows = new Set();
    crmRows.forEach(r => {
      const rows = byId.get(r.id) || [];
      if (!rows.length) { missing.push(r); return; }
      const subKey = String(r.sub || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const rowsSub = rows.filter(s => String(s.subscription || '').toLowerCase().replace(/\s+/g, ' ').trim() === subKey && !usedRows.has(s));
      const cand = (rowsSub.length ? rowsSub : rows.filter(s => !usedRows.has(s)));
      if (!cand.length) { missing.push(r); return; }
      const pass = cand.filter(s => !gateReason(s));
      if (!pass.length) { excluded.push({ r, why: gateReason(cand[0]) }); return; }
      const s0 = pass[0];
      usedRows.add(s0);
      if (repKeys.size && !repKeys.has(repKeyOf(s0.rep))) { otherRep.push({ r, appRep: getCanonicalRepName(s0.rep) || '(no rep on the synced row)' }); return; }
      matchedN++; matchedCv += Number(s0.contractValue) || 0;
      if (Math.abs((Number(s0.contractValue) || 0) - r.cv) > 0.5) valueDiff.push({ r, appCv: Number(s0.contractValue) || 0 });
    });
    // Partial exports (a week, a month, one office) are common — only call
    // an app row "extra" when it falls INSIDE the date window the CSV
    // actually covers, otherwise the whole rest of the season shows up as
    // noise and buries the real differences.
    const _soldDay = (str) => {
      const m = String(str || '').trim().split(' ')[0].split('/');
      if (m.length !== 3) return null;
      let y = Number(m[2]); if (y < 100) y += 2000;
      const d = new Date(y, Number(m[0]) - 1, Number(m[1]));
      return isNaN(d) ? null : d.getTime();
    };
    let winLo = Infinity, winHi = -Infinity;
    crmRows.forEach(r => { const t = _soldDay(r.date); if (t != null) { if (t < winLo) winLo = t; if (t > winHi) winHi = t; } });
    const hasWin = winLo <= winHi;
    raw.forEach(s => {
      const id = String(s.customerId != null ? s.customerId : '').trim();
      if (!id || crmIds.has(id)) return;
      if (!repKeys.size || !repKeys.has(repKeyOf(s.rep))) return;
      if (gateReason(s)) return;
      if (hasWin) {
        const t = _soldDay(s.dateSold);
        if (t == null || t < winLo || t > winHi) return;
      }
      extras.push({ id, customer: s.customer || '', sub: s.subscription || '', date: s.dateSold || '', cv: Number(s.contractValue) || 0, rawRep: s.rep });
    });
    const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
    const L = [];
    L.push('CRM export:  ' + crmRows.length + ' accounts · ' + money(crmTotal));
    L.push('App matched: ' + matchedN + ' accounts · ' + money(matchedCv));
    L.push('Delta:       ' + money(crmTotal - matchedCv));
    L.push('');
    if (missing.length) {
      L.push('■ MISSING FROM SYNCED DATA — ' + missing.length + ' accts · ' + money(sum(missing, x => x.cv)));
      L.push('  (in the CRM, but the RevHawk mirror has no row for this customer)');
      missing.forEach(x => L.push('  #' + x.id + '  ' + x.customer + '  · ' + x.sub + ' · sold ' + x.date + ' · ' + money(x.cv)));
      L.push('');
    }
    if (excluded.length) {
      L.push('■ EXCLUDED BY AN APP RULE — ' + excluded.length + ' accts · ' + money(sum(excluded, x => x.r.cv)));
      excluded.forEach(x => L.push('  #' + x.r.id + '  ' + x.r.customer + '  · ' + x.r.sub + ' · ' + money(x.r.cv) + '\n     ↳ ' + x.why));
      L.push('');
    }
    if (otherRep.length) {
      L.push('■ COUNTED UNDER A DIFFERENT REP — ' + otherRep.length + ' accts · ' + money(sum(otherRep, x => x.r.cv)));
      otherRep.forEach(x => L.push('  #' + x.r.id + '  ' + x.r.customer + ' · ' + money(x.r.cv) + '  → app credits: ' + x.appRep));
      L.push('');
    }
    if (valueDiff.length) {
      L.push('■ CONTRACT-VALUE MISMATCH — ' + valueDiff.length + ' accts · net ' + money(sum(valueDiff, x => x.r.cv - x.appCv)));
      valueDiff.forEach(x => L.push('  #' + x.r.id + '  ' + x.r.customer + ' · CRM ' + money(x.r.cv) + ' vs app ' + money(x.appCv)));
      L.push('');
    }
    if (extras.length) {
      L.push('■ IN THE APP, NOT IN THE CRM EXPORT — ' + extras.length + ' accts · ' + money(sum(extras, x => x.cv)));
      L.push('  (usually a second CRM employee record merged under this rep, or a rep-name alias)');
      extras.forEach(x => L.push('  #' + x.id + '  ' + x.customer + '  · ' + x.sub + ' · sold ' + x.date + ' · ' + money(x.cv) + ' · raw rep: ' + x.rawRep));
      L.push('');
    }
    if (!missing.length && !excluded.length && !otherRep.length && !valueDiff.length && !extras.length)
      L.push('✓ Perfect reconciliation — every CRM account is counted, nothing extra.');
    const report = L.join('\n');
    resBox.textContent = report;
    if (copyBtn) { copyBtn.style.display = ''; copyBtn.onclick = () => { navigator.clipboard.writeText(report); copyBtn.textContent = 'Copied ✓'; setTimeout(() => { copyBtn.textContent = 'Copy report'; }, 1500); }; }
  };
  // The card's own date range drives everything (per Isaac, Oct 13). The rep handed in by the leaderboard only carries
  // the sales inside the BOARD's range (e.g. Today), so the card's Year-to-date / All-time picks showed today's sales.
  // Re-source this rep (and the peers used for record ranks) from the full sales pool — same filters, every date —
  // and let the card's range picker do the narrowing.
  try {
    if (typeof indicatorSales === 'function') {
      // Every department's sales (the world dashboards switch state.indicatorDept while they render, so at click
      // time it can point at another department — that is what kept a Sales Rep's card on the board's one-day slice);
      // then keep the departments the board itself showed for this rep.
      const _pd = state.indicatorDept; let pool = [];
      try { state.indicatorDept = 'all'; pool = indicatorSales() || []; } finally { state.indicatorDept = _pd; }
      if (typeof _indicatorDeptOf === 'function' && (rep.sales || []).length) { const ds = new Set(rep.sales.map(_indicatorDeptOf)); pool = pool.filter(x => ds.has(_indicatorDeptOf(x))); }
      // Match on the name's words in any order ("Beaird, Ethan" = "Ethan Beaird"), canonical or raw — the board and
      // the pool don't always spell a rep the same way, and a miss silently kept the board's one-day slice.
      const sig = (v) => String(v || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
      const byName = new Map(); for (const x of pool) { const ks = new Set([sig(getCanonicalRepName(x.rep)), sig(x.rep)]); for (const k of ks) (byName.get(k) || byName.set(k, []).get(k)).push(x); }
      const resource = (r) => {
        const names = Array.isArray(r._members) ? r._members.map(m => m.name) : [r.name];
        const full = [...new Set(names.flatMap(nm => byName.get(sig(nm)) || byName.get(sig(getCanonicalRepName(nm))) || []))];
        return full.length >= (r.sales || []).length ? _scopeRep(Object.assign({}, r, { sales: full }), () => true) : r;
      };
      rep = resource(rep);
      if (Array.isArray(allReps) && allReps.length) allReps = allReps.map(resource);
    }
  } catch (e) { /* keep what the caller passed */ }
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const ta = el('textarea', {
    class: 'w-full rounded-lg border p-2 text-xs', rows: '6',
    style: { borderColor: 'var(--border-2)', fontFamily: 'ui-monospace, Menlo, monospace' },
    placeholder: 'Paste the CRM SalesReport CSV here (straight from the export — header row included)…',
  });
  const resBox = el('div', { class: 'text-xs mt-3', style: { whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, Menlo, monospace', lineHeight: '1.65' } });
  const copyBtn = el('button', {
    class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer border transition hover:brightness-95',
    style: { borderColor: 'var(--border-2)', display: 'none' },
  }, 'Copy report');
  overlay.append(el('div', { class: 'card p-5 w-full', style: { maxWidth: '860px' } },
    el('div', { class: 'flex items-center justify-between mb-1' },
      el('h3', { class: 'text-base font-bold' }, 'Reconcile vs CRM'),
      el('button', { class: 'text-2xl leading-none text-muted- cursor-pointer px-2', 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×')),
    el('p', { class: 'text-xs text-muted- mb-3' },
      'Paste a SalesReport CSV from the CRM’s Sales Leaderboard (one rep or many). Every account is joined on Customer ID against this app’s synced data, and any difference is named account-by-account with the exact rule responsible.'),
    ta,
    el('div', { class: 'flex items-center gap-2 mt-2 flex-wrap' },
      // Big exports won't paste cleanly — a real file picker reads the CSV
      // straight from disk and runs the diff immediately.
      (() => {
        const inp = el('input', { type: 'file', accept: '.csv,text/csv', style: { display: 'none' } });
        inp.addEventListener('change', () => {
          const f = inp.files && inp.files[0];
          if (!f) return;
          const rd = new FileReader();
          rd.onload = () => { ta.value = '(' + f.name + ' loaded — ' + Math.round(f.size / 1024) + ' KB)'; run(String(rd.result || ''), resBox, copyBtn); };
          rd.readAsText(f);
        });
        const pick = el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition hover:brightness-95',
          style: { background: 'var(--brand, #DF643A)', color: '#fff' },
          onclick: () => inp.click(),
        }, 'Choose CSV file…');
        return el('span', {}, inp, pick);
      })(),
      el('button', {
        class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition hover:brightness-95 border',
        style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
        onclick: () => run(ta.value, resBox, copyBtn),
      }, 'Run pasted text'),
      copyBtn),
    resBox));
  document.body.append(overlay);
}

// "MM/DD/YY HH:MM AM/PM" → { hour: 0-23, minute: 0-59 } | null
function _parseIndicatorTime(s) {
  const str = (s.dateSold || '').trim();
  const parts = str.split(' ');
  if (parts.length < 2) return null;
  const tp = parts[1].split(':');
  if (tp.length < 2) return null;
  let h = Number(tp[0]);
  const mn = Number(tp[1]);
  if (!Number.isFinite(h) || !Number.isFinite(mn)) return null;
  const ampm = parts[2] ? parts[2].toUpperCase() : null;
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  if (h < 0 || h > 23) return null;
  // FieldRoutes' dateAdded (pulled via RevHawk) runs ~3 hours behind Eastern —
  // its stored timezone doesn't match the branches — so raw hours make evening
  // knocks look like afternoon. Shift each sale to its OFFICE's local time so
  // Power Hour (and the day/hour heatmap) reflect when reps actually knock.
  h = (h + _saleHourOffset(s.office) + 24) % 24;
  return { hour: h, minute: mn };
}
// Hours to add to the source timestamp to reach the office's local time. The
// source runs ~3h behind Eastern; Destin is Central (+2), every other RIDD
// branch is Eastern (+3). Adjust here if a branch reads an hour off.
// ── User display timezone ─────────────────────────────────────────────────
// 'auto' = role default: office staff see MOUNTAIN (the Utah call center's
// clock, per Isaac); D2D reps see each sale in the SELLING OFFICE's local
// time (unchanged). The per-user override lives in My Settings (gear).
const USER_TZ_KEY = 'ridd_user_tz';
const USER_TZ_CHOICES = [
  ['auto', 'Auto — role default'],
  ['America/New_York', 'Eastern (ET)'],
  ['America/Chicago', 'Central (CT)'],
  ['America/Denver', 'Mountain (MT)'],
  ['America/Phoenix', 'Arizona (AZ)'],
  ['America/Los_Angeles', 'Pacific (PT)'],
];
// No manual choice any more (per Isaac, Dec 17 2026): the zone always follows where the device is. The browser's own zone is matched to the five US zones the clocks know; anywhere else falls back to 'auto' (role default).
const _TZ_BROWSER_MAP = {
  'America/New_York': 'America/New_York', 'America/Detroit': 'America/New_York', 'America/Indiana/Indianapolis': 'America/New_York', 'America/Kentucky/Louisville': 'America/New_York', 'America/Toronto': 'America/New_York',
  'America/Chicago': 'America/Chicago', 'America/Indiana/Knox': 'America/Chicago', 'America/Menominee': 'America/Chicago', 'America/Winnipeg': 'America/Chicago',
  'America/Denver': 'America/Denver', 'America/Boise': 'America/Denver', 'America/Edmonton': 'America/Denver',
  'America/Phoenix': 'America/Phoenix',
  'America/Los_Angeles': 'America/Los_Angeles', 'America/Vancouver': 'America/Los_Angeles',
};
function userTzPref() { try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; return _TZ_BROWSER_MAP[z] || 'auto'; } catch { return 'auto'; } }
function setUserTzPref() { /* retired — the zone is always automatic */ }
// Hours to ADD to the raw FieldRoutes clock per zone — same convention as
// _saleHourOffset below (Mountain = +1), so CRM wall-clocks convert between
// zones by simple offset difference.
const _TZ_RAW_OFFSET = { 'America/New_York': 3, 'America/Chicago': 2, 'America/Denver': 1, 'America/Phoenix': 1, 'America/Los_Angeles': 0 };
const _TZ_SHORT = { 'America/New_York': 'ET', 'America/Chicago': 'CT', 'America/Denver': 'MT', 'America/Phoenix': 'AZ', 'America/Los_Angeles': 'PT' };
// Zone the inside-sales (War Room) clocks display in: user override → Mountain.
function warRoomTz() { const p = userTzPref(); return _TZ_RAW_OFFSET[p] != null ? p : 'America/Denver'; }

// Short zone label for a sale's office — pairs with _saleHourOffset below.
function _officeTzShort(office) {
  const o = String(office || '').toLowerCase();
  if (o.includes('salt lake')) return 'MT';
  if (o.includes('destin') || o.includes('joplin') || o.includes('little rock')) return 'CT';
  return 'ET';
}
function _saleHourOffset(office) {
  const o = String(office || '').toLowerCase();
  if (o.includes('salt lake')) return 1;   // Mountain
  if (o.includes('destin'))    return 2;   // Central
  if (o.includes('joplin'))    return 2;   // Central (Missouri)
  if (o.includes('little rock')) return 2; // Central (Arkansas)
  return 3;                                 // Eastern (Atlanta, Charleston, Detroit, Myrtle Beach, Raleigh, Virginia Beach)
}

// 14 → "2p", 0 → "12a", 12 → "12p"
function _fmtHourLabel(h) {
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  if (h < 12) return h + 'a';
  return (h - 12) + 'p';
}

// { hour, minute } → "7:42 AM"
function _fmtTimeOfDay(t) {
  if (!t) return '—';
  const m = String(t.minute).padStart(2, '0');
  const ampm = t.hour >= 12 ? 'PM' : 'AM';
  const h12 = t.hour % 12 || 12;
  return h12 + ':' + m + ' ' + ampm;
}

// Per-record derived metrics — ACV / MY% / Avg Pest Init / Avg Init /
// Cancel % computed against the sales that fell inside that record period.
// Cached on the record so the leaderboard doesn't re-iterate per render.
function _computeRecordMetrics(sales) {
  if (!sales || sales.length === 0) return { acv: 0, myPct: 0, avgPest: 0, avgInitial: 0, cancelPct: 0 };
  const REP_AVG_PEST_EXCLUDE = pestInitialExclRe();
  const eligible = sales.filter(s => avgPestEligible(s));
  const avgPest    = eligible.length > 0 ? eligible.reduce((a, s) => a + Number(s.initialPrice || 0), 0) / eligible.length : 0;
  const avgInitial = meanInitial(sales);   // new sales, one-time in, renewals out (Oct 28)
  const acv        = sales.reduce((a, s) => a + Number(s.contractValue || 0), 0) / sales.length;
  const multi   = sales.filter(s => myBucketOf(s) === 'multi').length;
  const twelve  = sales.filter(s => myBucketOf(s) === 'twelve').length;
  const ctTotal = multi + twelve;
  const myPct   = ctTotal > 0 ? multi / ctTotal : 0;
  const cancels   = sales.filter(_repCancelCounts).length;
  const cancelPct = cancels / sales.length;
  return { acv, myPct, avgPest, avgInitial, cancelPct };
}

// Player-card scope presets — anchor to the dataset's most recent sale
// date so "today / this week" mean the latest in the data, not the
// system clock (otherwise stale CSV uploads always look empty).
const CARD_SCOPE_PRESETS = [
  { id: 'all',         label: 'All time' },
  { id: 'today',       label: 'Today' },
  { id: 'yesterday',   label: 'Yesterday' },
  { id: 'this_week',   label: 'This week' },
  { id: 'last_week',   label: 'Last week' },
  { id: 'this_month',  label: 'This month' },
  { id: 'last_month',  label: 'Last month' },
  { id: 'last_30',     label: 'Last 30 days' },
  { id: 'last_90',     label: 'Last 90 days' },
  { id: 'ytd',         label: 'Year to date' },
  { id: 'last_year',   label: 'Last year' },   // the whole previous calendar year (per Isaac, Dec 17 2026)
];
function getCardScopeBounds(preset) {
  if (!preset || preset === 'all') return null;
  const rawSales = indicatorSales();
  let latest = null;
  for (const s of rawSales) {
    const d = _parseIndicatorDay(s);
    if (d && (!latest || d > latest)) latest = d;
  }
  if (!latest) return null;
  // Anchor = the latest sale day, but never past today: one future-dated
  // row (a typo'd sold date) dragged every preset months ahead and made
  // "This week" read 11/1–11/3 with zeros everywhere. Stale uploads still
  // anchor to their own last day, live data anchors to today.
  const todayD = new Date(); todayD.setHours(0, 0, 0, 0);
  const anchor = new Date(latest > todayD ? todayD : latest); anchor.setHours(0, 0, 0, 0);
  const endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
  switch (preset) {
    case 'today':      return { start: anchor, end: endOfDay(anchor) };
    case 'yesterday':  { const y = new Date(anchor); y.setDate(y.getDate() - 1); return { start: y, end: endOfDay(y) }; }
    case 'this_week':  { const ws = new Date(anchor); ws.setDate(ws.getDate() - ws.getDay()); return { start: ws, end: endOfDay(anchor) }; }
    case 'last_week':  { const ws = new Date(anchor); ws.setDate(ws.getDate() - ws.getDay() - 7); const we = new Date(ws); we.setDate(we.getDate() + 6); return { start: ws, end: endOfDay(we) }; }
    case 'this_month': { const ms = new Date(anchor.getFullYear(), anchor.getMonth(), 1); return { start: ms, end: endOfDay(anchor) }; }
    case 'last_month': { const ms = new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1); const me = new Date(anchor.getFullYear(), anchor.getMonth(), 0); return { start: ms, end: endOfDay(me) }; }
    case 'last_30':    { const s = new Date(anchor); s.setDate(s.getDate() - 29); return { start: s, end: endOfDay(anchor) }; }
    case 'last_90':    { const s = new Date(anchor); s.setDate(s.getDate() - 89); return { start: s, end: endOfDay(anchor) }; }
    case 'ytd':        { const ys = new Date(anchor.getFullYear(), 0, 1); return { start: ys, end: endOfDay(anchor) }; }
    case 'last_year':  { const ys = new Date(anchor.getFullYear() - 1, 0, 1), ye = new Date(anchor.getFullYear() - 1, 11, 31); return { start: ys, end: endOfDay(ye) }; }
    default: return null;
  }
}
// Wrap a rep into a scoped view — sales filtered by predicate, with the
// aggregate fields (revenue / twelve / multi / autoPay / cancels) recomputed
// so existing block code reads from scopedRep without further changes.
function _scopeRep(rep, filterFn) {
  if (!filterFn) return rep;
  const sales = (rep.sales || []).filter(filterFn);
  let revenue = 0, twelve = 0, multi = 0, autoPay = 0, cancels = 0;
  for (const s of sales) {
    revenue += Number(s.contractValue || 0);
    const _myb = myBucketOf(s);
    if (_myb === 'twelve') twelve++; else if (_myb === 'multi') multi++;
    if (s.autoPay && s.autoPay !== 'No') autoPay++;
    if (_repCancelCounts(s)) cancels++;
  }
  return { ...rep, sales, revenue, twelve, multi, autoPay, cancels };
}

// Build a minimal enriched rep object from rawSales — just enough fields
// to feed openIndicatorRepCard from anywhere (top header icon, etc.) so we
// don't need the full indicatorRepSections closure scope.
function _enrichRepFromRawSales(repName, rawSales) {
  const sales = rawSales.filter(s => getCanonicalRepName(s.rep) === repName);
  let revenue = 0, twelve = 0, multi = 0, autoPay = 0, cancels = 0;
  for (const s of sales) {
    revenue += Number(s.contractValue || 0);
    const _myb = myBucketOf(s);
    if (_myb === 'twelve') twelve++; else if (_myb === 'multi') multi++;
    if (s.autoPay && s.autoPay !== 'No') autoPay++;
    if (_repCancelCounts(s)) cancels++;
  }
  return {
    name: repName, sales,
    team: getRepTeam(repName),
    tier: getRepTier(repName),
    office: sales[0]?.office || '',
    revenue, twelve, multi, autoPay, cancels,
  };
}
function _buildAllRepsFromRawSales(rawSales) {
  // Canonicalize (alias merges + whitespace) so "Karson  Murray" and
  // "Karson Murray" are ONE roster entry, keyed by the clean spelling.
  const names = [...new Set(rawSales.map(s => getCanonicalRepName(s.rep)).filter(Boolean))];
  return names.map(name => _enrichRepFromRawSales(name, rawSales));
}

// Coach Mode flagging — extracted to module scope so it can run from the
// top-header icon. Rules:
//   silent          — no sale in 5+ days (med) / 14+ days (high)
//   inactive_cand   — silent ≥30 days; suggests Manage-Teams cleanup
//                     instead of coaching. Short-circuits other rules
//                     since their averages would be stale.
//   declining       — week-over-week revenue drop
//   cancels         — high cancel rate
//   myPct / autoPayPct / acv / avgInit / avgPest
//                   — recent 14-day window's average underperforms the
//                     prior 14-day window by enough to be a real signal
// Termite Pros stays excluded since their cadence breaks the heuristics.
function computeCoachFlags() {
  const COACH_EXCLUDED_TEAMS = new Set(['Termite Pros']);
  const NO_SALE_DAYS_MED       = 5,    NO_SALE_DAYS_HIGH      = 14;
  const NO_SALE_DAYS_INACTIVE  = 30;
  const TREND_DECLINE_MED      = -0.20, TREND_DECLINE_HIGH    = -0.40;
  const CANCEL_PCT_MED         = 0.15,  CANCEL_PCT_HIGH       = 0.25;
  const AVG_DROP_PCT_MED       = -0.15, AVG_DROP_PCT_HIGH     = -0.30;  // dollar means
  const RATIO_DROP_PP_MED      = -0.10, RATIO_DROP_PP_HIGH    = -0.20;  // ratio metrics (pp)
  const MIN_VOLUME_FOR_RATE_RULES   = 5;
  const MIN_VOLUME_FOR_AVG_WINDOW   = 5;
  const RECENT_WINDOW_DAYS     = 14;
  const PEST_EXCLUDE_RE        = pestInitialExclRe();

  const rawSales = indicatorSales();
  if (rawSales.length === 0) return [];

  // Find the dataset's most recent sale date (anchors WoW + days-since)
  let latest = null;
  for (const s of rawSales) {
    const d = _parseIndicatorDay(s);
    if (d && (!latest || d > latest)) latest = d;
  }
  // Apples-to-apples WoW windows — see _weekToDateWindows. The old
  // approach summed full Sun–Sat weeks via byWeek[], which falsely
  // flagged steady reps as "declining" mid-week (Sun–Wed this week
  // vs Sun–Sat last week is always a partial-to-full mismatch).
  const wow = latest ? _weekToDateWindows(latest) : null;

  // Per-rep aggregation. We cache each sale's parsed day on `_d` so the
  // window helper below can filter without re-parsing dozens of times.
  const byRep = {};
  for (const s of rawSales) {
    const name = s.rep || 'Unknown';
    if (!byRep[name]) byRep[name] = { name, sales: [], cancels: 0, byWeek: {}, lastSale: null };
    const r = byRep[name];
    r.sales.push(s);
    if (_isReportableCancel(s)) r.cancels++;
    const d = _parseIndicatorDay(s);
    if (d) {
      s._d = d;
      if (!r.lastSale || d > r.lastSale) r.lastSale = d;
      const ws = new Date(d); ws.setDate(ws.getDate() - ws.getDay());
      const wk = ws.toISOString().slice(0, 10);
      r.byWeek[wk] = (r.byWeek[wk] || 0) + Number(s.contractValue || 0);
    }
  }

  // Aggregates for a single rep across [start, end] inclusive. Returns
  // null when nothing falls in the window so the caller can short-
  // circuit cleanly.
  const windowStats = (sales, start, end) => {
    const startMs = start.getTime(), endMs = end.getTime();
    let count = 0, revenue = 0, twelve = 0, multi = 0, autoPay = 0;
    let initialSum = 0, pestInitialSum = 0, pestCount = 0;
    for (const s of sales) {
      if (!s._d) continue;
      const ms = s._d.getTime();
      if (ms < startMs || ms > endMs) continue;
      count++;
      revenue += Number(s.contractValue || 0);
      const _myb = myBucketOf(s);
      if (_myb === 'twelve') twelve++; else if (_myb === 'multi') multi++;
      if (s.autoPay && s.autoPay !== 'No') autoPay++;
      const initPrice = Number(s.initialPrice || 0);
      initialSum += initPrice;
      if (avgPestEligible(s)) {
        pestInitialSum += initPrice;
        pestCount++;
      }
    }
    if (count === 0) return null;
    const ctTotal = twelve + multi;
    return {
      count, revenue,
      acv:        revenue / count,
      myPct:      ctTotal > 0 ? multi / ctTotal : 0,
      autoPayPct: autoPay / count,
      avgInitial: initialSum / count,
      avgPest:    pestCount > 0 ? pestInitialSum / pestCount : 0,
    };
  };

  const flagged = [];
  for (const r of Object.values(byRep)) {
    // Manage Teams "Inactive" reps don't need coaching — usually they're
    // off-roster (left, on leave, moved off sales). Same skip lives in
    // the inline buildCoachModeCard path so both surfaces stay in sync.
    if (typeof isRepActive === 'function' && !isRepActive(r.name)) continue;
    const team = getRepTeam(r.name);
    if (COACH_EXCLUDED_TEAMS.has(team)) continue;
    const count = r.sales.length;
    const cancelPct = count > 0 ? r.cancels / count : 0;
    // Sum WTD revenue + matching same-period-last-week from this rep's
    // sales. Walking the array once is cheaper than maintaining a
    // separate byWeek map keyed on partial-week buckets.
    let thisWeek = 0, lastWeek = 0;
    if (wow) {
      for (const s of r.sales) {
        if (!s._d) continue;
        if (s._d >= wow.thisStart && s._d < wow.thisEnd) thisWeek += Number(s.contractValue || 0);
        else if (s._d >= wow.lastStart && s._d < wow.lastEnd) lastWeek += Number(s.contractValue || 0);
      }
    }
    const trendSlope = lastWeek > 0 ? (thisWeek / lastWeek) - 1 : (thisWeek > 0 ? 1 : 0);

    let daysSinceLastSale = null;
    if (latest && r.lastSale) daysSinceLastSale = Math.round((latest - r.lastSale) / 86400000);

    const issues = [];

    // Rule 1A: Long silence → roster-cleanup suggestion. Past 30 days
    // the rep almost certainly isn't on the team anymore; the right
    // action is to flip them Inactive in Manage Teams, not to coach.
    // Short-circuit the other rules — their averages would be stale.
    if (daysSinceLastSale != null && daysSinceLastSale >= NO_SALE_DAYS_INACTIVE) {
      issues.push({
        kind: 'inactive_candidate',
        label: '💤 Mark Inactive? · ' + daysSinceLastSale + ' days silent',
        severity: 'med',
      });
      flagged.push({ repName: r.name, team, issues, worstSeverity: 'med' });
      continue;
    }
    // Rule 1B: Standard silence (5–29 days)
    if (daysSinceLastSale != null && daysSinceLastSale >= NO_SALE_DAYS_MED) {
      issues.push({
        kind: 'silent',
        label: 'No sale in ' + daysSinceLastSale + ' days',
        severity: daysSinceLastSale >= NO_SALE_DAYS_HIGH ? 'high' : 'med',
      });
    }
    // Rule 2: WoW revenue decline — WTD vs same period last week so the
    // signal is honest on partial weeks.
    if (trendSlope <= TREND_DECLINE_MED && count >= MIN_VOLUME_FOR_RATE_RULES) {
      issues.push({
        kind: 'declining',
        label: 'Revenue down ' + Math.abs(trendSlope * 100).toFixed(0) + '% (WTD vs same period last week)',
        severity: trendSlope <= TREND_DECLINE_HIGH ? 'high' : 'med',
      });
    }
    // Rule 3: High cancel rate
    if (cancelPct >= CANCEL_PCT_MED && count >= MIN_VOLUME_FOR_RATE_RULES) {
      issues.push({
        kind: 'cancels',
        label: 'Cancel rate ' + (cancelPct * 100).toFixed(0) + '%',
        severity: cancelPct >= CANCEL_PCT_HIGH ? 'high' : 'med',
      });
    }

    // Rules 4–8: Average-trend declines. Compare last 14 days against
    // the prior 14 days. Both windows need ≥5 sales to file a flag —
    // small samples make averages swing on a single contract. Ratios
    // (MY %, Auto Pay %) use percentage-point delta; dollar means
    // (ACV, Avg Init, Avg Pest) use percent change.
    if (latest && count >= MIN_VOLUME_FOR_RATE_RULES) {
      const recentEnd   = latest;
      const recentStart = new Date(latest);     recentStart.setDate(recentStart.getDate() - RECENT_WINDOW_DAYS + 1);
      const priorEnd    = new Date(recentStart); priorEnd.setDate(priorEnd.getDate() - 1);
      const priorStart  = new Date(priorEnd);    priorStart.setDate(priorStart.getDate() - RECENT_WINDOW_DAYS + 1);
      const recent = windowStats(r.sales, recentStart, recentEnd);
      const prior  = windowStats(r.sales, priorStart,  priorEnd);
      if (recent && prior && recent.count >= MIN_VOLUME_FOR_AVG_WINDOW && prior.count >= MIN_VOLUME_FOR_AVG_WINDOW) {
        const ratioRule = (kind, label, recentVal, priorVal) => {
          const dpp = recentVal - priorVal;
          if (dpp <= RATIO_DROP_PP_MED) {
            issues.push({
              kind, label: label + ' down ' + Math.abs(dpp * 100).toFixed(0) + 'pp (14d vs prior 14d)',
              severity: dpp <= RATIO_DROP_PP_HIGH ? 'high' : 'med',
            });
          }
        };
        const dollarRule = (kind, label, recentVal, priorVal) => {
          if (priorVal <= 0) return;
          const pct = (recentVal - priorVal) / priorVal;
          if (pct <= AVG_DROP_PCT_MED) {
            issues.push({
              kind, label: label + ' down ' + Math.abs(pct * 100).toFixed(0) + '% (14d vs prior 14d)',
              severity: pct <= AVG_DROP_PCT_HIGH ? 'high' : 'med',
            });
          }
        };
        ratioRule('myPct',      'Multi-Year %',          recent.myPct,      prior.myPct);
        ratioRule('autoPayPct', 'Auto Pay %',    recent.autoPayPct, prior.autoPayPct);
        dollarRule('acv',       'Weighted ACV',           recent.acv,        prior.acv);
        dollarRule('avgInit',   'Avg Init',      recent.avgInitial, prior.avgInitial);
        dollarRule('avgPest',   'Avg Pest Init', recent.avgPest,    prior.avgPest);
      }
    }

    if (issues.length > 0) {
      const worstSeverity = issues.some(i => i.severity === 'high') ? 'high' : 'med';
      flagged.push({ repName: r.name, team, issues, worstSeverity });
    }
  }
  flagged.sort((a, b) => {
    if (a.worstSeverity !== b.worstSeverity) return a.worstSeverity === 'high' ? -1 : 1;
    if (a.issues.length !== b.issues.length) return b.issues.length - a.issues.length;
    return a.repName.localeCompare(b.repName);
  });
  return flagged;
}

// Open the Coach Mode panel as a modal overlay. Triggered by the top-bar
// icon; clicking a rep opens that rep's full player card.
function openCoachModeModal() {
  const rawSales = indicatorSales();
  const flagged = computeCoachFlags();
  const allReps = _buildAllRepsFromRawSales(rawSales);
  const repByName = Object.fromEntries(allReps.map(r => [r.name, r]));

  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  const modal = el('div', { class: 'card w-full max-w-5xl p-6 my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)' } });
  overlay.append(modal);

  const highCount = flagged.filter(f => f.worstSeverity === 'high').length;
  const medCount  = flagged.length - highCount;
  // "Inactive candidates" = reps the silence rule short-circuited on
  // because they've been quiet ≥30 days. computeCoachFlags emits ONLY
  // the inactive_candidate chip for those, so we can detect them by
  // checking the kind of their single issue.
  const isInactiveCandidate = (f) =>
    f.issues.length === 1 && f.issues[0].kind === 'inactive_candidate';
  const inactiveCandidates = flagged.filter(isInactiveCandidate);

  // Filter toggle state — closure-scoped so the renderBody re-render
  // can flip it without losing it on each rebuild.
  let inactiveOnly = false;

  function chipFor(issue) {
    const isHigh = issue.severity === 'high';
    return el('span', {
      class: 'text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 whitespace-nowrap',
      style: isHigh
        ? { background: 'rgba(220,38,38,.12)', color: '#DC2626' }
        : { background: 'rgba(223,100,58,.15)', color: '#A9441F' },
    }, issue.label);
  }

  // Bulk-flip every inactive-candidate rep to Inactive in one shot.
  // Sets the state directly + fires a SINGLE saveDemoData rather than
  // calling setRepActive() per rep (which would mirror to Supabase N
  // times). Then closes the modal and remounts so the cleared list +
  // refreshed top-bar Coach badge are immediately visible.
  const bulkMarkInactive = () => {
    if (inactiveCandidates.length === 0) return;
    const ok = confirm('Mark all ' + inactiveCandidates.length
      + ' rep' + (inactiveCandidates.length === 1 ? '' : 's')
      + ' as Inactive in Manage Teams? This is reversible — toggle them back individually under Manage Teams.');
    if (!ok) return;
    if (!state._indicatorRepActive) state._indicatorRepActive = {};
    inactiveCandidates.forEach(f => { state._indicatorRepActive[f.repName] = false; });
    _invalidateRepSigIndex(state._indicatorRepActive);
    saveDemoData(); // single write — mirrors to Supabase once in live mode
    toast('Marked ' + inactiveCandidates.length + ' rep' + (inactiveCandidates.length === 1 ? '' : 's') + ' Inactive', 'success');
    overlay.remove();
    mountApp();
  };

  const renderBody = () => {
    const list = inactiveOnly ? inactiveCandidates : flagged;
    modal.innerHTML = '';
    modal.append(
      el('div', { class: 'flex items-start justify-between gap-4 mb-3' },
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          el('h2', { class: 'text-xl font-bold' }, '🚨 Coach Mode'),
          flagged.length > 0
            ? el('span', { class: 'text-xs text-muted-' }, flagged.length + ' rep' + (flagged.length === 1 ? '' : 's') + ' need attention')
            : el('span', { class: 'text-xs text-muted-' }, 'no reps flagged'),
          highCount > 0 && el('span', { class: 'text-[10px] font-bold px-1.5 py-0.5 rounded', style: { background: 'rgba(220,38,38,.12)', color: '#DC2626' } }, highCount + ' high'),
          medCount > 0 && el('span', { class: 'text-[10px] font-bold px-1.5 py-0.5 rounded', style: { background: 'rgba(223,100,58,.15)', color: '#A9441F' } }, medCount + ' med'),
        ),
        el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×'),
      ),
      // Roster-cleanup toolbar — only renders when there are actually
      // ≥30-day silent reps to act on. Filter pill on the left scopes
      // the table; bulk button on the right flips them all Inactive.
      inactiveCandidates.length > 0 && el('div', {
        class: 'flex items-center justify-between gap-3 mb-3 flex-wrap rounded-lg border px-3 py-2',
        style: { borderColor: 'var(--border)', background: 'var(--card-2)' },
      },
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          el('button', {
            class: 'rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest border transition hover:brightness-95',
            style: inactiveOnly
              ? { borderColor: 'var(--accent)', color: 'var(--accent)', background: 'rgba(223,100,58,.10)' }
              : { borderColor: 'var(--border-2)', color: 'var(--text-muted)' },
            title: inactiveOnly ? 'Show every flagged rep' : 'Show only reps silent ≥30 days',
            onclick: () => { inactiveOnly = !inactiveOnly; renderBody(); },
          }, inactiveOnly ? 'Show all flags' : '💤 Only silent 30+ days'),
          el('span', { class: 'text-[11px] text-muted-' },
            inactiveCandidates.length + ' rep' + (inactiveCandidates.length === 1 ? '' : 's')
              + ' silent ≥30 days · candidates to flip Inactive'),
        ),
        el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
          style: { background: '#DC2626', color: '#fff' },
          title: 'Mark all silent-30+ reps as Inactive in Manage Teams (one undo per rep)',
          onclick: bulkMarkInactive,
        }, 'Mark all ' + inactiveCandidates.length + ' Inactive'),
      ),
      flagged.length === 0
        ? el('div', { class: 'p-6 text-center text-xs text-muted- italic' }, 'Nothing to flag right now. 🎉')
        : list.length === 0
          ? el('div', { class: 'p-6 text-center text-xs text-muted- italic' }, 'No reps match this filter.')
          : el('div', { class: 'rounded-lg border overflow-hidden', style: { borderColor: 'var(--border)' } },
              el('div', { class: 'scroll-x', style: { maxHeight: 'calc(100vh - 260px)', overflowY: 'auto' } },
                el('table', { class: 'w-full text-xs' },
                  el('thead', {
                    class: 'text-[9px] uppercase tracking-wider text-muted-',
                    style: { position: 'sticky', top: '0', background: 'var(--card)', zIndex: 1 },
                  },
                    el('tr', { style: { background: 'var(--card-2)' } },
                      el('th', { class: 'text-left pl-4 pr-2 py-2' }, 'Rep'),
                      el('th', { class: 'text-left px-2 py-2' }, 'Team'),
                      el('th', { class: 'text-left px-2 py-2' }, 'Issues'),
                      el('th', { class: 'text-right pl-2 pr-4 py-2' }, ''),
                    ),
                  ),
                  el('tbody', {},
                    ...list.map(({ repName, team, issues, worstSeverity }) => el('tr', {
                      class: 'border-t border- cursor-pointer hover:brightness-95 transition',
                      style: worstSeverity === 'high' ? { background: 'rgba(220,38,38,.04)' } : {},
                      onclick: () => {
                        overlay.remove();
                        const rep = repByName[repName];
                        if (rep) openIndicatorRepCard(rep, allReps);
                      },
                    },
                      el('td', { class: 'pl-4 pr-2 py-2 font-semibold whitespace-nowrap' }, repName),
                      el('td', { class: 'px-2 py-2 text-muted- whitespace-nowrap' }, team || '—'),
                      el('td', { class: 'px-2 py-2' },
                        el('div', { class: 'flex flex-wrap gap-1.5' },
                          ...issues.map(chipFor),
                        ),
                      ),
                      el('td', { class: 'pl-2 pr-4 py-2 text-right text-[10px] text-muted-' }, 'Open card →'),
                    )),
                  ),
                ),
              ),
            ),
    );
  };

  renderBody();
  document.body.append(overlay);
}

// Tiny 12-week revenue sparkline rendered as an SVG so it scales cleanly
// inside a tabular row. Color follows the trend slope (green up, red down,
// muted flat) so a glance at the column tells you who's hot.
function miniSparkline(values, slope = 0) {
  const W = 80, H = 22;
  const max = Math.max(1, ...values);
  if (values.length === 0) return el('div', { style: { width: W + 'px', height: H + 'px' } });
  const slopePct = slope * 100;
  const stroke = slopePct >= 5 ? '#DF643A' : slopePct <= -5 ? '#DC2626' : 'var(--text-muted)';
  const step = values.length > 1 ? W / (values.length - 1) : W;
  const points = values.map((v, i) => {
    const x = i * step;
    const y = H - 2 - ((v / max) * (H - 4));
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
  const last = values[values.length - 1];
  const lastX = (values.length - 1) * step;
  const lastY = H - 2 - ((last / max) * (H - 4));
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.style.display = 'block';
  const line = document.createElementNS(ns, 'polyline');
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', stroke);
  line.setAttribute('stroke-width', '1.5');
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('stroke-linejoin', 'round');
  line.setAttribute('points', points);
  svg.appendChild(line);
  if (last > 0) {
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', lastX.toFixed(1));
    dot.setAttribute('cy', lastY.toFixed(1));
    dot.setAttribute('r', '2');
    dot.setAttribute('fill', stroke);
    svg.appendChild(dot);
  }
  return svg;
}

// Aggregate records over an arbitrary sales slice. Used for company /
// branch / team rollups and for snapshotting on each CSV upload.
// `by` controls which field decides the winner: 'revenue' or 'count'.
// Records (best day / week / month / PRA) count PENDING/SERVICED accounts
// ONLY — per Isaac: a "best day" should not be built on accounts that never
// scheduled an initial service and never signed. Same gate King of the Hill
// uses, so a rep's records and their crown day tell the same story.
// DELIBERATE divergence from the leaderboard, which still counts everything
// so it reconciles 1:1 with the CRM's rep revenue cards — records are a
// claim about a real day, the leaderboard is a mirror of the CRM.
function _recordEligible(s) {
  return (typeof frPendingServiced !== 'function') || frPendingServiced(s);
}
function aggregateRecords(sales, by = 'revenue') {
  const byDay = {}, byWeek = {}, byMonth = {}, byYear = {};
  for (const s of sales) {
    if (!_recordEligible(s)) continue;
    const d = _parseIndicatorDay(s);
    if (!d) continue;
    const dayKey = (s.dateSold || '').split(' ')[0].trim();
    const ws = new Date(d); ws.setDate(ws.getDate() - ws.getDay());
    const weekKey = ws.toISOString().slice(0, 10);
    const monthKey = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    const v = Number(s.contractValue || 0);
    if (!byDay[dayKey])     byDay[dayKey]     = { date: dayKey, count: 0, revenue: 0, _reps: new Set() };
    if (!byWeek[weekKey])   byWeek[weekKey]   = { weekStart: weekKey, count: 0, revenue: 0, _reps: new Set() };
    if (!byMonth[monthKey]) byMonth[monthKey] = { month: monthKey, count: 0, revenue: 0, _reps: new Set() };
    byDay[dayKey].count++;     byDay[dayKey].revenue     += v;     if (s.rep) byDay[dayKey]._reps.add(s.rep);
    byWeek[weekKey].count++;   byWeek[weekKey].revenue   += v;     if (s.rep) byWeek[weekKey]._reps.add(s.rep);
    const yearKey = String(d.getFullYear());
    if (!byYear[yearKey]) byYear[yearKey] = { year: yearKey, count: 0, revenue: 0, _reps: new Set() };
    byYear[yearKey].count++; byYear[yearKey].revenue += v; if (s.rep) byYear[yearKey]._reps.add(s.rep);
    byMonth[monthKey].count++; byMonth[monthKey].revenue += v;     if (s.rep) byMonth[monthKey]._reps.add(s.rep);
  }
  // Materialize the Set into a plain `reps` count and drop the temp
  // field so callers / snapshots don't accidentally serialize a Set.
  const finalize = (obj) => Object.values(obj).map(r => {
    const reps = r._reps.size;
    const { _reps, ...rest } = r;
    return { ...rest, reps };
  });
  const pick = (arr) => arr.length ? arr.reduce((a, b) => b[by] > a[by] ? b : a) : null;
  return {
    bestDay:   pick(finalize(byDay)),
    bestWeek:  pick(finalize(byWeek)),
    bestMonth: pick(finalize(byMonth)),
    // Best Year only counts 2026 onward (per Isaac, Oct 4): earlier years in the CRM aren't trusted for a year total.
    bestYear:  pick(finalize(byYear).filter(r => Number(r.year) >= 2026)),
  };
}

// Like aggregateRecords but returns the top N records per category
// rather than just the single best. Used by the records-card drill-down
// when a user expands the Company row — they see the top 10 days /
// weeks / months in the dataset, not just the winner.
function topRecords(sales, n = 10, byMetric = 'revenue') {
  const byDay = {}, byWeek = {}, byMonth = {};
  for (const s of sales) {
    if (!_recordEligible(s)) continue;
    const d = _parseIndicatorDay(s);
    if (!d) continue;
    const dayKey = (s.dateSold || '').split(' ')[0].trim();
    const ws = new Date(d); ws.setDate(ws.getDate() - ws.getDay());
    const weekKey = ws.toISOString().slice(0, 10);
    const monthKey = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    const v = Number(s.contractValue || 0);
    if (!byDay[dayKey])     byDay[dayKey]     = { date: dayKey, count: 0, revenue: 0, _reps: new Set() };
    if (!byWeek[weekKey])   byWeek[weekKey]   = { weekStart: weekKey, count: 0, revenue: 0, _reps: new Set() };
    if (!byMonth[monthKey]) byMonth[monthKey] = { month: monthKey, count: 0, revenue: 0, _reps: new Set() };
    byDay[dayKey].count++;     byDay[dayKey].revenue     += v;     if (s.rep) byDay[dayKey]._reps.add(s.rep);
    byWeek[weekKey].count++;   byWeek[weekKey].revenue   += v;     if (s.rep) byWeek[weekKey]._reps.add(s.rep);
    byMonth[monthKey].count++; byMonth[monthKey].revenue += v;     if (s.rep) byMonth[monthKey]._reps.add(s.rep);
  }
  const slice = (obj) => Object.values(obj)
    .map(r => {
      const reps = r._reps.size;
      const { _reps, ...rest } = r;
      return { ...rest, reps };
    })
    .sort((a, b) => (b[byMetric] || 0) - (a[byMetric] || 0))
    .slice(0, n);
  return { topDays: slice(byDay), topWeeks: slice(byWeek), topMonths: slice(byMonth) };
}

// Top N PRA days for an arbitrary sales slice. Same season gate as
// bestPRADayRecord — sales before May 1 are excluded so the leaderboard
// doesn't fill with off-season days that had two reps knocking.
function topPRADays(sales, n = 10, minReps = 1, byMetric = 'revenue') {
  const byDay = {};
  for (const s of sales) {
    if (!s.rep) continue;
    if (!_recordEligible(s)) continue;
    const key = (s.dateSold || '').split(' ')[0].trim();
    if (!key || !_isPraSeasonDay(key)) continue;
    if (!byDay[key]) byDay[key] = { revenue: 0, count: 0, reps: new Set() };
    byDay[key].revenue += Number(s.contractValue || 0);
    byDay[key].count   += 1;
    byDay[key].reps.add(s.rep);
  }
  return Object.entries(byDay)
    .map(([date, agg]) => {
      const reps = agg.reps.size;
      const denom = Math.max(reps, 1);
      return {
        date,
        pra: (byMetric === 'count' ? agg.count : agg.revenue) / denom,
        revenue: agg.revenue,
        count: agg.count,
        reps,
      };
    })
    .filter(r => r.reps >= minReps)
    .sort((a, b) => b.pra - a.pra)
    .slice(0, n);
}

// PRA-season gate. Sales rows whose date is before May 1 (any year)
// don't count toward Best PRA Day records — RIDD's official knocking
// season starts then. Accepts "MM/DD/YYYY" or "MM/DD/YY" (the CSV's
// native format); returns true for anything we can't parse so we err on
// the side of including data rather than silently dropping it.
const PRA_SEASON_START_MONTH = 5; // May
function _isPraSeasonDay(dayKey) {
  if (!dayKey) return false;
  const parts = String(dayKey).split('/');
  if (parts.length < 2) return true;
  const m = Number(parts[0]);
  if (!Number.isFinite(m)) return true;
  return m >= PRA_SEASON_START_MONTH;
}

// Shared debounce timer for the rep-leaderboard search input. Lives at
// module scope because indicatorRepSections rebuilds the input per
// render — without this, each keystroke would have to chase its own
// timeout. Holding it here lets every fresh oninput cancel the previous
// pending render and schedule a new one ~150ms after the user pauses.
let _repLeaderboardSearchTimer = null;

// "Reportable cancel" gate. RIDD treats 3-day RORs (Right of Rescission)
// and Sold-Not-Started ("Sold, Not Started (No Initial)") as data we
// want to KEEP in the dataset (the Cancel Analysis card surfaces them
// for the analyst) but DON'T want counted as cancels anywhere else —
// they're not real post-service attrition, just paperwork churn /
// install failures. Every cancel count, cancel rate, and cancel drill
// outside Cancel Analysis should call _isReportableCancel(s) instead of
// the raw `(s.cancelDate || s.active === 'No')` predicate.
const _ROR_REASON_RE = /\bror\b|rescission|\b3[-\s]*day/i;   // same as CRM_VOCAB_DEFAULTS.reasons.ror
// Vocabulary-aware (src/12-crm-vocab.js): a company that has TAGGED its cancel
// reasons is matched by its list; otherwise the legacy pattern above applies.
function _rorReasonHit(x) { return (typeof crmVocab === 'function' && crmVocab().reasons.ror) ? crmReasonIs('ror', x) : _ROR_REASON_RE.test(String(x || '')); }
// Combined subscriptions — the account was merged into another account, not
// lost. Matches "Combined", "Combined Subscriptions", "combined with #102084",
// etc. Not real attrition, so it never counts as a cancel.
const _COMBINED_REASON_RE = /combin/i;
function _snsReasonHit(x) { return (typeof crmVocab === 'function' && crmVocab().reasons.sns) ? crmReasonIs('sns', x) : _SNS_REASON_RE.test(String(x || '')); }
function _combinedReasonHit(x) { return (typeof crmVocab === 'function' && crmVocab().reasons.combined) ? crmReasonIs('combined', x) : _COMBINED_REASON_RE.test(String(x || '')); }
// One-time services — the job ran its course and the subscription closed out.
// Matched by cancel reason ("One Time Service", "One-Time", "OTS") OR by the
// subscription name itself ("One Time Pest Control", "One Time Mosquito", …)
// because the CSV export often drops the cancel reason on these even when
// the CRM has it. A completed one-time job is not attrition — never a cancel.
const _ONETIME_REASON_RE = /\b(one[\s-]?time|ots)\b/i;
const _ONETIME_SUB_RE    = /^\s*one[\s-]?time/i;
// Renewals — the old subscription closes out because the customer renewed
// onto a new one. Matches "Renewal", "Renewed", "Renewal - Loyalty", etc.
// That's a kept customer, not attrition — never counts as a cancel.
const _RENEWAL_REASON_RE = /\brenew/i;
function _parseSlashDate(str) {
  if (!str) return null;
  const parts = String(str).split(' ')[0].split('/');
  if (parts.length !== 3) return null;
  let m = Number(parts[0]), d = Number(parts[1]), y = Number(parts[2]);
  if (!Number.isFinite(m) || !Number.isFinite(d) || !Number.isFinite(y)) return null;
  if (y < 100) y += 2000;
  return new Date(y, m - 1, d);
}
function _is3DayROR(s) {
  if (!s) return false;
  // Asked several times per sale on every render — remembered for the length
  // of ONE render (the rules behind it can change between renders). Kept
  // inside the function so it stays self-contained for the attrition tests.
  const _q = (typeof window !== 'undefined' && window._riddSeq) || 0;
  let _M = null;
  if (_q && typeof s === 'object') {
    _M = _is3DayROR._m; if (!_M || _M.seq !== _q) _M = _is3DayROR._m = { seq: _q, map: new WeakMap() };
    const c = _M.map.get(s); if (c !== undefined) return c;
  }
  const _v = (() => {
    // A 3-day ROR is a door-to-door contract right (per Isaac, Nov 7 — same rule Reporting has had since Oct 13):
    // only a Sales Rep's sale can be one. An office-staff or technician cancel coded ROR, or inside 3 days, is a
    // REAL cancel here and a reason to re-code in FieldRoutes (Needs attention → CRM fixes → Cancellation).
    // Blank seller type: Door to Door source only, benefit of the doubt for legacy rows.
    if (!_rorSellerOkSale(s)) return false;
    if (_rorReasonHit(s.cancelReason || '')) return true;
    // Date-based fallback: cancel within 3 days of sale, regardless of
    // what's typed in the reason field — confirmed rule: a quick cancel is
    // ROR even when the reason is mistagged (those get cleaned up in
    // FieldRoutes instead).
    const sold   = _parseSlashDate(s.dateSold);
    const cancel = _parseSlashDate(s.cancelDate);
    if (!sold || !cancel) return false;
    const diff = Math.round((cancel.getTime() - sold.getTime()) / 86400000);
    return diff >= 0 && diff <= ((typeof crmRorWindowDays === 'function') ? crmRorWindowDays() : 3);
  })();
  if (_M) _M.map.set(s, _v);
  return _v;
}
// Who gets a rescission window on the indicators pool: Sales Rep CRM type, or (no type) a Door to Door source.
function _rorSellerOkSale(s) {
  const t = String(s.repType || '').trim().toLowerCase();
  if (t) return t === 'sales rep';
  return String(s.source || '').trim().toLowerCase() === 'door to door';
}
function _isCombinedSub(s) {
  return !!s && _combinedReasonHit(s.cancelReason || '');
}
function _isOneTimeCancel(s) {
  if (!s) return false;
  return _indIsOneTimeSale(s);   // the service type decides (per Isaac, Nov 7); a one-time reason on a recurring plan is a CRM fix
}
function _isRenewalCancel(s) {
  return !!s && _RENEWAL_REASON_RE.test(s.cancelReason || '');
}
// Combined ROR + SNS + Combined-subscription + One-Time + Renewal check —
// the kinds of cancels we strip from reporting metrics (paperwork churn /
// install failures / account merges / completed one-time jobs / renewals
// onto a new subscription — none of it real attrition). Cancel Analysis
// intentionally bypasses this so the analyst can still see them.
// Cancel reasons the admin marked "doesn't count as attrition" in the shared
// Cancel Reasons config (Settings → Configurations). The SAME exclusions now
// apply to the indicators tab so the two reconcile. Cached on the config
// array's identity (rebuilt only when the config is edited).
let _indCancelReasonSet = null, _indCancelReasonSrc = null;
function _indConfigCancelExcluded(s) {
  const cfg = state.reportingCancelConfig || [];
  if (_indCancelReasonSrc !== cfg) {
    _indCancelReasonSrc = cfg;
    _indCancelReasonSet = new Set(cfg.filter(c => c.counts_attrition === false).map(c => _normCancelReason(c.reason)));
  }
  return _indCancelReasonSet.has(_normCancelReason((s && s.cancelReason) || ''));
}
// ── SAVE-BACK RULE (per Isaac, Aug 2026) ────────────────────────────────
// "If they're active, that trumps any cancel date logged." A subscription
// the retention desk saved keeps its FieldRoutes cancel date forever, but
// it is alive and being serviced - it is not attrition. Current status
// wins. Robust across formats: RevHawk sends active as "Active"/"Frozen",
// old CSVs sent "Yes"/"No"; some snapshots carry the live status under
// `status` instead.
function _subAliveNow(s) {
  const a = String(s.active || '').trim().toLowerCase();
  if (a === 'yes' || a === 'active') return true;
  if (a === 'no' || a === 'frozen' || a === 'inactive') return false;
  const st = String(s.status || '').trim().toLowerCase();
  if (st === 'active') return true;
  if (st === 'frozen' || st === 'inactive' || st === 'canceled' || st === 'cancelled') return false;
  return null;   // unknown format - callers fall back to the cancel date
}
function _subCancelledNow(s) {
  if (!s) return false;
  if (!(s.cancelDate || s.active === 'No')) return false;
  return _subAliveNow(s) !== true;   // save-back: alive now -> not a cancel
}
function _isExcludableCancel(s) {
  return _is3DayROR(s) || _isSoldNotStarted(s) || _isCombinedSub(s) || _isOneTimeCancel(s) || _isRenewalCancel(s) || _indConfigCancelExcluded(s);
}
// "Counts as a cancel for reporting purposes." Use in place of the
// `(s.cancelDate || s.active === 'No')` literal everywhere outside
// Cancel Analysis. ROR / SNS rows are still in the dataset; they just
// don't tally as cancels here.
function _isReportableCancel(s) {
  if (!s) return false;
  if (!_subCancelledNow(s)) return false;
  return !_isExcludableCancel(s);
}

// ── Rep Leaderboard ROR toggle ──────────────────────────────────────────
// One global toggle on the Rep Leaderboard header ("Count 3-Day RORs").
// When ON, 3-day ROR cancels count as cancels again on the leaderboard AND
// every rep player card opened from it. Sold-Not-Started and Combined-
// subscription rows stay excluded either way — those are never attrition.
// Persisted with the rest of the indicator settings (per browser).
// 3-day RORs are OUT of attrition and cancel counts by default (per Isaac, Dec 29 2026: "Out by default, toggle in").
// The old saved leaderboard setting (_indicatorRepIncludeRor) was switched ON for everyone by the _repFiltersV2
// migration and has had no switch on screen since Sep 24, so it no longer decides. Overall Attrition shows the number
// with RORs in, next to the headline. state._metricRorIn (this session only, off) is the one switch.
function _metricRorIn() { return !!(typeof state !== 'undefined' && state && state._metricRorIn); }
function _repCancelExcluded(s) {
  // Three cancel kinds are governed by the leaderboard's "Cancel filters"
  // dropdown — each toggle OVERRIDES any "not attrition" config marking for
  // its kind, so flipping it actually moves Cancels / Cancel %:
  //   · 3-Day RORs        (cancel within 3 days of sale / ROR reason)
  //   · One-time services (the ~8 "One Time …" service types closing out)
  //   · Renewals          (the 4 "Renewal - …" closes onto a new subscription)
  // Sold-Not-Started and Combined-subscription rows are NEVER attrition and
  // stay excluded regardless.
  if (_is3DayROR(s)) return !_metricRorIn();
  // One-time services NEVER count as cancels, for anyone (per Isaac, Oct 18): we close them on purpose once the job
  // is done. (The old leaderboard toggle — defaulted ON by the _repFiltersV2 migration — no longer applies.)
  if (_isOneTimeCancel(s)) return true;
  // A plan cancelled because it renewed onto a new plan is never a cancel (per Isaac, Dec 29 2026: "the plan is still
  // active"), and sold-not-started accounts never are ("should never count towards attrition"). Every other reason
  // counts (Dec 29: "attritition is attrition no matter the reason"), so the admin's "not attrition" cancel reasons no
  // longer remove rep cancels. METRIC_DEFS cancels. (Reporting's Attrition Steps keep their own step toggles.)
  if (_isRenewalCancel(s)) return true;
  if (_isSoldNotStarted(s) || _isCombinedSub(s)) return true;
  return false;
}
// ── Attrition by REVENUE (per Isaac, Sep 2026) — the ONE definition the
// rep leaderboard's Attrition % column and the player card's headline
// number share: cancelled $ ÷ serviced $, with 3-day RORs and one-time
// services removed from both sides. Saved accounts (status Active with a
// logged cancel) count as kept, same as the card. ──
function _attrRevIsSvc(x) { return (Number(x.services) || 0) > 0 || !!x.servicedDate; }
function _attrRevIsAct(x) { return (x.status || '').toLowerCase() === 'active' || ((x.status || '') === '' && _subAliveNow(x) === true); }
// Same rule as every other one-time read (per Isaac, Nov 7): the service type. (Was: name, or a contract of 1
// that isn't Sentricon — a second definition that could disagree with the Sales Mix and ACV.)
function _attrRevIsOTS(x) { return _indIsOneTimeSale(x); }
// Returns { serv, cxl } contract-value contributions of ONE sale to the
// attrition fraction (zeros when the sale doesn't count).
// ATTRITION FREEZE POINTS, Sales Reps only (per Isaac, Dec 17 2026): "one on the last day of August every year, the end of
// the summer block; then the last day of January is the official lock date." Office Staff stay on plain YTD attrition, and
// Sales Reps keep the live YTD number too: `_attrRevParts` below is unchanged and live. The frozen read is separate.
//   Aug 31 of year Y freezes every sale sold Jan 1 - Aug 31 of Y (the provisional number);
//   Jan 31 of year Y+1 freezes every sale sold in Y (the official number, which replaces the August one).
// Once a sale's freeze point has passed, a cancel dated AFTER it no longer counts against it (the sale still counts as
// serviced). Before its first freeze point a sale has no frozen number. Limit: the dollar value is the subscription's
// value today (an upgrade or downgrade after the freeze is not rolled back; that needs a stored snapshot).
function attrFreezeDate(sold, today) {
  if (!sold || isNaN(sold)) return null;
  const t = today || new Date(), y = sold.getFullYear();
  const jan = new Date(y + 1, 0, 31), aug = new Date(y, 7, 31);
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (day(t) > jan) return jan;
  if (day(t) > aug && day(sold) <= aug) return aug;
  return null;
}
// The rules (METRIC_DEFS attrition / attrition_overall / attrition_renewal, agreed with Isaac Dec 29 2026):
//   · serviced accounts only; one-time services never count, on either side
//   · every cancel reason counts ("attritition is attrition no matter the reason")
//   · a plan cancelled because it RENEWED onto a new plan is not a cancel ("renewals shouldnt count towards attrition
//     for reps anywhere because the plan is still active"): FieldRoutes' cancel reason reads Renewal
//   · new sales and renewals are separate numbers: opts.kind 'new' (default) | 'renewal' | 'all'
//   · 3-day RORs are out unless opts.ror (Overall Attrition); with no opts.ror the leaderboard's Count 3-Day RORs
//     session switch (_metricRorIn) decides, off by default
//   · opts.isServiced / opts.isActive let a caller replay to an as-of date (the player card's As of)
function _attrRevParts(x, opts) {
  const o = opts || {}, Z = { serv: 0, cxl: 0 };
  if (!x || !(o.isServiced ? o.isServiced(x) : _attrRevIsSvc(x))) return Z;
  if (_attrRevIsOTS(x)) return Z;
  const kind = o.kind || 'new';
  if (kind !== 'all') { const ren = typeof _indicatorIsRenewal === 'function' && _indicatorIsRenewal(x); if ((kind === 'renewal') !== !!ren) return Z; }
  const withRor = o.ror != null ? !!o.ror : (typeof _metricRorIn === 'function' && _metricRorIn());
  if (!withRor && _is3DayROR(x) && !_isSoldNotStarted(x)) return Z;
  const cv = Number(x.contractValue) || 0;
  const renewedAway = /\brenew/i.test(String(x.cancelReason || ''));
  const cxl = !!x.cancelDate && !(o.isActive ? o.isActive(x) : _attrRevIsAct(x)) && !renewedAway;
  return { serv: cv, cxl: cxl ? cv : 0 };
}
// The frozen read of one sale: { serv, cxl, frozen } where frozen = its freeze point has passed (otherwise zeros).
function _attrRevPartsFrozen(x, today) {
  const p = _attrRevParts(x);
  if (!(p.serv > 0)) return { serv: 0, cxl: 0, frozen: false };
  const fz = attrFreezeDate(_parseSlashDate(x.dateSold), today);
  if (!fz) return { serv: 0, cxl: 0, frozen: false };
  const cd = p.cxl > 0 ? _parseSlashDate(x.cancelDate) : null;
  return { serv: p.serv, cxl: (p.cxl > 0 && !(cd && cd > fz)) ? p.cxl : 0, frozen: true };
}
function _repCancelCounts(s) {
  if (!s) return false;
  if (!_subCancelledNow(s)) return false;
  return !_repCancelExcluded(s);
}

// Apples-to-apples week-over-week windows. Given an anchor Date — the
// latest sale day in the dataset — returns:
//   { thisStart, thisEnd, lastStart, lastEnd, daysElapsed }
// where `thisStart` is the Sunday of the anchor's week, `thisEnd` is
// midnight after the anchor (exclusive), and `lastStart` / `lastEnd`
// are the matching slice exactly 7 days earlier. This keeps a Wednesday
// upload from comparing 4 days of "this week" against 7 days of "last
// week" — both windows always cover the same elapsed days. Use this
// whenever a WoW trend signal is being computed; raw Sunday-to-Sunday
// week sums are wrong mid-week.
function _weekToDateWindows(anchor) {
  if (!anchor) return null;
  const thisStart = new Date(anchor);
  thisStart.setDate(thisStart.getDate() - thisStart.getDay());
  thisStart.setHours(0, 0, 0, 0);
  const thisEnd = new Date(anchor);
  thisEnd.setHours(0, 0, 0, 0);
  thisEnd.setDate(thisEnd.getDate() + 1); // exclusive — covers full anchor day
  const lastStart = new Date(thisStart); lastStart.setDate(lastStart.getDate() - 7);
  const lastEnd   = new Date(thisEnd);   lastEnd.setDate(lastEnd.getDate()   - 7);
  const daysElapsed = Math.round((thisEnd.getTime() - thisStart.getTime()) / 86400000);
  return { thisStart, thisEnd, lastStart, lastEnd, daysElapsed };
}

// Best PRA Day — the single day with the highest Per Rep Average at the
// given scope. PRA = (revenue or sales count) ÷ active reps, depending on
// `byMetric`. `minReps` filters out degenerate days (e.g., one rep selling
// alone where PRA = full revenue). Returns
// { date, pra, revenue, count, reps } or null. `pra` is in the active
// metric so callers can format it directly.
//
// PRA only considers days from PRA_SEASON_START_MONTH onward — RIDD's
// season begins May 1 each year, and earlier days have such sparse rep
// activity that the PRA spikes are misleading (one or two reps on a
// quiet April day produces a "record" that nobody actually competed
// against). Tweak PRA_SEASON_START_MONTH if the season ever shifts.
function bestPRADayRecord(sales, minReps = 1, byMetric = 'revenue') {
  const byDay = {};
  for (const s of sales) {
    if (!s.rep) continue;
    if (!_recordEligible(s)) continue;
    const key = (s.dateSold || '').split(' ')[0].trim();
    if (!key) continue;
    if (!_isPraSeasonDay(key)) continue;
    if (!byDay[key]) byDay[key] = { revenue: 0, count: 0, reps: new Set() };
    byDay[key].revenue += Number(s.contractValue || 0);
    byDay[key].count   += 1;
    byDay[key].reps.add(s.rep);
  }
  let best = null;
  for (const [date, agg] of Object.entries(byDay)) {
    const reps = agg.reps.size;
    if (reps < minReps) continue;
    const pra = (byMetric === 'count' ? agg.count : agg.revenue) / reps;
    const candidate = { date, pra, revenue: agg.revenue, count: agg.count, reps };
    if (!best || candidate.pra > best.pra) best = candidate;
  }
  return best;
}

// Snapshot per-rep + company records on each CSV upload. Future uploads
// diff against the most recent snapshot to fire "broken record"
// notifications. We strip any sales arrays so the snapshot stays compact
// for localStorage.
function captureIndicatorSnapshot() {
  const rawSales = indicatorSales();
  if (rawSales.length === 0) return;
  const byRep = {};
  for (const s of rawSales) {
    const rep = s.rep || 'Unknown';
    if (!byRep[rep]) byRep[rep] = [];
    byRep[rep].push(s);
  }
  const reps = {};
  for (const [name, sales] of Object.entries(byRep)) {
    const recs = aggregateRecords(sales);
    const trim = (r) => r ? { ...r, count: r.count, revenue: r.revenue } : null;
    reps[name] = {
      bestDay:   trim(recs.bestDay),
      bestWeek:  trim(recs.bestWeek),
      bestMonth: trim(recs.bestMonth),
    };
  }
  const company = aggregateRecords(rawSales);
  const snap = {
    uploadedAt: state.indicatorsUploadedAt || new Date().toISOString(),
    fileName:   state.indicatorsFileName || '',
    company:    { bestDay: company.bestDay, bestWeek: company.bestWeek, bestMonth: company.bestMonth },
    reps,
  };
  if (!Array.isArray(state._indicatorSnapshots)) state._indicatorSnapshots = [];
  // De-dupe back-to-back uploads with identical fileName + uploadedAt so a
  // re-upload of the same file doesn't bloat history.
  const last = state._indicatorSnapshots[state._indicatorSnapshots.length - 1];
  if (last && last.uploadedAt === snap.uploadedAt && last.fileName === snap.fileName) return;

  // "Records broken" notifications RETIRED. They were built for weekly CSV
  // uploads (complete data → meaningful diffs). With the 30-min RevHawk
  // auto-sync every snapshot is a partial-day picture, so the diff fired
  // false "record broken" alerts on every refresh. Live records + Hall of
  // Fame stay — they're computed from the full dataset, not from diffs.
  // (detectRecordBreaks kept below in case this returns post-season with
  // completed-period + audit-settled logic.)

  state._indicatorSnapshots.push(snap);
  // Cap snapshot history. Each snapshot stores per-rep best day / week
  // / month — for a 200-rep org that's ~50KB × N snapshots. 30 covers
  // ~6 months of weekly uploads, which is enough horizon for "records
  // broken since last upload" diffs without blowing localStorage quota.
  if (state._indicatorSnapshots.length > 30) {
    state._indicatorSnapshots = state._indicatorSnapshots.slice(-30);
  }
}

// Compare a prior snapshot against the current one and emit an audit-log
// entry per record-broken event. These ride on the same channel as audit
// status changes so the existing bell dropdown picks them up.
function detectRecordBreaks(prior, current) {
  const entries = [];
  const labelOf = (rec) => rec?.date || rec?.weekStart || rec?.month || '';
  const fmtMonthLabel = (m) => {
    if (!m) return '';
    const [y, mo] = m.split('-');
    return new Date(Number(y), Number(mo) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  };
  const periodLabel = (kind, dateStr) => {
    if (kind === 'bestDay')   return dateStr;
    if (kind === 'bestWeek')  return 'Week of ' + dateStr;
    if (kind === 'bestMonth') return fmtMonthLabel(dateStr);
    return dateStr;
  };
  const mkEntry = (scope, kind, old, cur) => ({
    id:           'rec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
    action:       'record_broken',
    timestamp:    current.uploadedAt,
    rep_name:     scope === '__company__' ? 'Company' : scope,
    is_company:   scope === '__company__',
    record_kind:  kind,
    period_label: periodLabel(kind, labelOf(cur)),
    old_revenue:  old?.revenue || 0,
    new_revenue:  cur.revenue,
    new_count:    cur.count,
  });

  // Per-rep breaks
  for (const [name, curReps] of Object.entries(current.reps || {})) {
    const oldReps = (prior.reps && prior.reps[name]) || {};
    for (const kind of ['bestDay', 'bestWeek', 'bestMonth']) {
      const cur = curReps[kind];
      const old = oldReps[kind];
      if (!cur || cur.revenue === 0) continue;
      if (!old || cur.revenue > old.revenue) entries.push(mkEntry(name, kind, old, cur));
    }
  }
  // Company-level breaks
  for (const kind of ['bestDay', 'bestWeek', 'bestMonth']) {
    const cur = current.company?.[kind];
    const old = prior.company?.[kind];
    if (!cur || cur.revenue === 0) continue;
    if (!old || cur.revenue > old.revenue) entries.push(mkEntry('__company__', kind, old, cur));
  }
  return entries;
}

// Build a high-level "what changed in this upload" report — driven by
// raw sales (this week vs last week) plus the snapshot history (broken
// records). Returns null if there's nothing useful to show; otherwise
// the openImportInsightsModal renderer expects this exact shape.
function computeImportInsights() {
  const rawSales = indicatorSales();
  if (rawSales.length === 0) return null;

  // Anchor everything to the latest sale date in the dataset so the
  // popup makes sense even if the upload happens days after the data.
  // _weekToDateWindows then clips "last week" to the same elapsed
  // days — a Wednesday-anchored window compares Sun–Wed against
  // Sun–Wed of the prior week, not Sun–Sat.
  let latest = null;
  for (const s of rawSales) {
    const d = _parseIndicatorDay(s);
    if (d && (!latest || d > latest)) latest = d;
  }
  if (!latest) return null;
  const w = _weekToDateWindows(latest);
  const { thisStart, thisEnd, lastStart, lastEnd, daysElapsed } = w;

  const inRange = (s, start, end) => {
    const d = _parseIndicatorDay(s);
    return d && d >= start && d < end;
  };
  const thisWeek = rawSales.filter(s => inRange(s, thisStart, thisEnd));
  const lastWeek = rawSales.filter(s => inRange(s, lastStart, lastEnd));

  // Group helper — sums revenue + sale count by an arbitrary key.
  const aggBy = (sales, keyFn) => {
    const out = {};
    for (const s of sales) {
      const k = keyFn(s);
      if (!k) continue;
      if (!out[k]) out[k] = { revenue: 0, count: 0 };
      out[k].revenue += Number(s.contractValue || 0);
      out[k].count++;
    }
    return out;
  };
  const thisByRep    = aggBy(thisWeek, s => s.rep);
  const lastByRep    = aggBy(lastWeek, s => s.rep);
  const thisByBranch = aggBy(thisWeek, s => s.office);
  const lastByBranch = aggBy(lastWeek, s => s.office);
  const thisByTeam   = aggBy(thisWeek, s => teamOfSale(s) || 'Unassigned');   // a sale counts for the team only in that team's role (per Isaac, Oct 15)
  const lastByTeam   = aggBy(lastWeek, s => teamOfSale(s) || 'Unassigned');

  // Mover = (name, thisRev, lastRev, delta, pct). pct uses lastRev as
  // the denominator; new entries (no prior week) get Infinity so they
  // bubble to the top of the trending-up list but are clearly tagged.
  const movers = (thisM, lastM) => {
    const names = new Set([...Object.keys(thisM), ...Object.keys(lastM)]);
    const out = [];
    for (const name of names) {
      const tRev = thisM[name]?.revenue || 0;
      const lRev = lastM[name]?.revenue || 0;
      const tCnt = thisM[name]?.count   || 0;
      const lCnt = lastM[name]?.count   || 0;
      const delta = tRev - lRev;
      const pct = lRev > 0 ? delta / lRev : (tRev > 0 ? Infinity : 0);
      out.push({ name, thisRev: tRev, lastRev: lRev, thisCount: tCnt, lastCount: lCnt, delta, pct });
    }
    return out;
  };
  // Volume floor on movers keeps "1 sale → 2 sales = 100%!" noise out.
  const MIN_REV_FOR_REP_MOVER = 1000;
  const repMovers = movers(thisByRep, lastByRep);
  const trendingUp = repMovers
    .filter(m => m.thisRev >= MIN_REV_FOR_REP_MOVER && (m.pct > 0 || m.pct === Infinity))
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 5);
  const trendingDown = repMovers
    .filter(m => m.lastRev >= MIN_REV_FOR_REP_MOVER && m.pct < 0)
    .sort((a, b) => a.delta - b.delta)
    .slice(0, 5);

  const branchMovers = movers(thisByBranch, lastByBranch).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 5);
  const teamMovers   = movers(thisByTeam,   lastByTeam  ).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 5);

  // Company totals
  const sumOf = (arr) => arr.reduce((acc, s) => { acc.revenue += Number(s.contractValue || 0); acc.count++; return acc; }, { revenue: 0, count: 0 });
  const cThis = sumOf(thisWeek), cLast = sumOf(lastWeek);
  const company = {
    thisRev: cThis.revenue,
    lastRev: cLast.revenue,
    thisCount: cThis.count,
    lastCount: cLast.count,
    delta: cThis.revenue - cLast.revenue,
    pct: cLast.revenue > 0 ? (cThis.revenue - cLast.revenue) / cLast.revenue : 0,
  };

  // YTD comparison — Jan 1 of latest's year through the anchor day,
  // matched against the same window in the prior year (so the manager
  // sees season-level pace, not just week-over-week noise). Same
  // apples-to-apples principle as _weekToDateWindows but stretched to
  // a calendar year. Will show as "no prior-year data" when the CSV
  // doesn't reach back that far, which is the honest answer.
  const ytdStart = new Date(latest.getFullYear(), 0, 1);
  const ytdEnd   = new Date(latest); ytdEnd.setHours(0, 0, 0, 0); ytdEnd.setDate(ytdEnd.getDate() + 1);
  const lyStart  = new Date(latest.getFullYear() - 1, 0, 1);
  const lyEnd    = new Date(latest); lyEnd.setHours(0, 0, 0, 0); lyEnd.setFullYear(lyEnd.getFullYear() - 1); lyEnd.setDate(lyEnd.getDate() + 1);
  const ytdSales = rawSales.filter(s => inRange(s, ytdStart, ytdEnd));
  const lySales  = rawSales.filter(s => inRange(s, lyStart,  lyEnd));
  const yThis = sumOf(ytdSales), yLast = sumOf(lySales);
  const ytd = {
    year:      latest.getFullYear(),
    thisRev:   yThis.revenue,
    lastRev:   yLast.revenue,
    thisCount: yThis.count,
    lastCount: yLast.count,
    delta:     yThis.revenue - yLast.revenue,
    pct:       yLast.revenue > 0 ? (yThis.revenue - yLast.revenue) / yLast.revenue : 0,
  };

  // ── Same-period YoY windows ───────────────────────────────────────────
  // Each current window matched against the IDENTICAL calendar dates one
  // year earlier — only meaningful now that uploads carry multi-year data.
  const shiftYear = (d) => { const x = new Date(d); x.setFullYear(x.getFullYear() - 1); return x; };
  const cmp = (curArr, prevArr) => {
    const a = sumOf(curArr), b = sumOf(prevArr);
    return { thisRev: a.revenue, lastRev: b.revenue, thisCount: a.count, lastCount: b.count,
             delta: a.revenue - b.revenue, pct: b.revenue > 0 ? (a.revenue - b.revenue) / b.revenue : 0 };
  };
  const mtdStart = new Date(latest.getFullYear(), latest.getMonth(), 1);
  const yoy = {
    week: cmp(thisWeek, rawSales.filter(s => inRange(s, shiftYear(thisStart), shiftYear(thisEnd)))),
    mtd:  cmp(rawSales.filter(s => inRange(s, mtdStart, ytdEnd)),
              rawSales.filter(s => inRange(s, shiftYear(mtdStart), shiftYear(ytdEnd)))),
    mtdLabel: latest.toLocaleDateString('en-US', { month: 'short' }),
  };

  // ── Reps Knocking — distinct DOOR-TO-DOOR reps with at least one sale
  // (serviced or not) in the trailing 14 days, anchored at the latest sale
  // in the dataset. Broken out by branch and by team.
  const knockStart = new Date(latest); knockStart.setHours(0, 0, 0, 0); knockStart.setDate(knockStart.getDate() - 13);
  const knockEnd   = new Date(latest); knockEnd.setHours(0, 0, 0, 0); knockEnd.setDate(knockEnd.getDate() + 1);
  const knockAll = new Set(), knockBranch = {}, knockTeam = {};
  for (const s of rawSales) {
    if (!s.rep) continue;
    if (typeof _indicatorDeptOf === 'function' && _indicatorDeptOf(s) !== 'd2d') continue;
    const d = _parseIndicatorDay(s);
    if (!d || d < knockStart || d >= knockEnd) continue;
    const rep = (typeof getCanonicalRepName === 'function') ? getCanonicalRepName(s.rep) : s.rep;
    knockAll.add(rep);
    const b = s.office || 'UNKNOWN';
    (knockBranch[b] = knockBranch[b] || new Set()).add(rep);
    const t = ((typeof getRepTeam === 'function') ? getRepTeam(rep) : '') || 'Unassigned';
    (knockTeam[t] = knockTeam[t] || new Set()).add(rep);
  }
  const knockSort = (m) => Object.entries(m).map(([k, v]) => [k, v.size]).sort((a, b) => b[1] - a[1]);
  const repsKnocking = {
    total: knockAll.size,
    windowLabel: knockStart.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })
      + '–' + new Date(knockEnd.getTime() - 86400000).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }),
    byBranch: knockSort(knockBranch),
    byTeam: knockSort(knockTeam),
  };

  // Revenue by calendar year — the all-time context strip.
  const yearTotals = {};
  for (const s of rawSales) {
    const d = _parseIndicatorDay(s); if (!d) continue;
    const y = d.getFullYear();
    if (!yearTotals[y]) yearTotals[y] = { revenue: 0, count: 0 };
    yearTotals[y].revenue += Number(s.contractValue || 0);
    yearTotals[y].count++;
  }

  // Branch YTD vs same period last year (mover-shaped so the modal can
  // reuse moverRow). Sorted biggest gain → biggest loss.
  const ytdByBranch = aggBy(ytdSales, s => s.office);
  const lyByBranch  = aggBy(lySales,  s => s.office);
  const branchYoY = movers(ytdByBranch, lyByBranch)
    .filter(m => m.thisRev > 0 || m.lastRev > 0)
    .sort((a, b) => b.delta - a.delta);

  // Personal records broken since last upload — diff the last two
  // snapshots (the current snapshot was just pushed by the upload, so
  // it lives at the tail; prior is the one before it).
  const snaps = state._indicatorSnapshots || [];
  const prev  = snaps.length >= 2 ? snaps[snaps.length - 2] : null;
  const cur   = snaps.length >= 1 ? snaps[snaps.length - 1] : null;
  const newRecords = [];
  if (prev && cur) {
    const prevReps = prev.reps || {};
    const curReps  = cur.reps  || {};
    for (const [name, recs] of Object.entries(curReps)) {
      const old = prevReps[name] || {};
      for (const kind of ['bestDay', 'bestWeek', 'bestMonth']) {
        const newR = recs[kind];
        const oldR = old[kind];
        if (newR && newR.revenue > 0 && (!oldR || newR.revenue > (oldR.revenue || 0))) {
          newRecords.push({ rep: name, kind, newRev: newR.revenue, oldRev: oldR?.revenue || 0 });
        }
      }
    }
  }
  newRecords.sort((a, b) => b.newRev - a.newRev);

  // Single biggest contract written in the upload window — the kind
  // of number an admin notices on a leaderboard scroll. Limited to the
  // active week so it doesn't surface a year-old whale.
  let topSale = null;
  for (const s of thisWeek) {
    const v = Number(s.contractValue || 0);
    if (!topSale || v > Number(topSale.contractValue || 0)) topSale = s;
  }

  return {
    weekLabel: {
      thisStart: thisStart.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }),
      thisEnd:   new Date(thisEnd.getTime() - 86400000).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }),
      lastStart: lastStart.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }),
      lastEnd:   new Date(lastEnd.getTime() - 86400000).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }),
      daysElapsed,
    },
    company,
    ytd,
    yoy,
    yearTotals,
    repsKnocking,
    branchYoY,
    trendingUp,
    trendingDown,
    branchMovers,
    teamMovers,
    newRecords: newRecords.slice(0, 8),
    topSale,
    importedRows: rawSales.length,
    fileName: state.indicatorsFileName || '',
  };
}

// Modal that renders the output of computeImportInsights(). Auto-
// surfaced after every successful indicator upload so the manager
// sees the highlights without having to dig through pages.
function openImportInsightsModal(insights) {
  if (!insights) return;
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  const modal = el('div', {
    class: 'card w-full max-w-3xl p-6 my-8 overflow-y-auto',
    style: { maxHeight: 'calc(100vh - 64px)' },
  });
  overlay.append(modal);

  const pctBadge = (pct, opts = {}) => {
    const v = pct === Infinity ? 'NEW' : ((pct >= 0 ? '+' : '') + (pct * 100).toFixed(0) + '%');
    const color = pct === Infinity ? '#DF643A' : (pct >= 0 ? '#DF643A' : '#DC2626');
    return el('span', {
      class: 'tabular-nums font-bold ' + (opts.big ? 'text-base' : 'text-xs'),
      style: { color },
    }, v);
  };
  const sectionHeader = (text, sub) => el('div', { class: 'flex items-baseline justify-between mb-2 mt-4 first:mt-0' },
    el('h3', { class: 'text-xs uppercase tracking-widest font-bold' }, text),
    sub && el('span', { class: 'text-[10px] text-muted-' }, sub),
  );
  const moverRow = (m, opts) => el('div', { class: 'flex items-center justify-between gap-3 py-1.5 border-t border-' },
    el('div', { class: 'flex items-center gap-2 min-w-0' },
      el('span', { class: 'font-semibold truncate' }, m.name),
      el('span', { class: 'text-[10px] text-muted- tabular-nums' },
        fmt.usd0(m.thisRev) + (m.lastRev > 0 ? ' vs ' + fmt.usd0(m.lastRev) : ' ' + ((opts && opts.newText) || '(new this week)'))),
    ),
    el('div', { class: 'flex items-center gap-2 shrink-0' },
      el('span', { class: 'text-[10px] text-muted- tabular-nums' },
        (m.delta >= 0 ? '+' : '') + fmt.usd0(m.delta)),
      pctBadge(m.pct),
    ),
  );

  // ── Header
  modal.append(
    el('div', { class: 'flex items-start justify-between gap-4 mb-4' },
      el('div', {},
        el('h2', { class: 'text-xl font-bold' }, '📊 Import Highlights'),
        el('div', { class: 'text-[11px] text-muted- mt-1' },
          insights.fileName + ' · ' + fmt.int(insights.importedRows) + ' rows · '
            + insights.weekLabel.thisStart + '–' + insights.weekLabel.thisEnd
            + ' vs ' + insights.weekLabel.lastStart + '–' + insights.weekLabel.lastEnd
            + ' · ' + insights.weekLabel.daysElapsed + ' day' + (insights.weekLabel.daysElapsed === 1 ? '' : 's') + ' each (apples-to-apples)'),
      ),
      el('button', {
        class: 'text-2xl leading-none text-muted- -mr-1', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' },
        onclick: () => overlay.remove(),
      }, '×'),
    ),
  );

  // YoY context (the scoreboard table was removed; `y` is still used by
  // the Revenue-by-year strip and Branch YoY section below).
  const y = insights.ytd;

  // ── Reps Knocking — D2D reps with a sale in the trailing 2 weeks, with
  // branch + team breakdowns. One of the headline numbers of the popup.
  const rk = insights.repsKnocking;
  if (rk && rk.total > 0) {
    const tc = (s) => (s || '').split(' ').map(w => w[0]?.toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    const knockTable = (title, rows, labelFmt) => el('div', {},
      el('div', { class: 'text-[9px] uppercase tracking-widest font-bold mb-1', style: { color: 'var(--text-subtle)' } }, title),
      el('table', { class: 'w-full', style: { borderCollapse: 'collapse' } },
        el('tbody', {},
          ...rows.map(([k, n], i) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
            el('td', { class: 'py-1 pr-2 text-[10px] tabular-nums', style: { color: 'var(--text-subtle)', width: '24px' } }, '#' + (i + 1)),
            el('td', { class: 'py-1 text-xs font-semibold' }, labelFmt(k)),
            el('td', { class: 'py-1 text-xs text-right tabular-nums font-bold' }, fmt.int(n)))))));
    modal.append(el('div', {
      class: 'rounded-lg border p-4 mb-3',
      style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' },
    },
      el('div', { class: 'flex items-baseline gap-3 flex-wrap mb-2' },
        el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, '🚪 Reps Knocking'),
        el('div', { class: 'text-2xl font-bold tabular-nums' }, fmt.int(rk.total)),
        el('div', { class: 'text-[11px] text-muted-' },
          'D2D reps with a sale in the last 2 weeks (' + rk.windowLabel + ')'),
      ),
      el('div', { class: 'grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3' },
        rk.byBranch.length > 0 ? knockTable('By Office', rk.byBranch, tc) : el('span'),
        rk.byTeam.length > 0 ? knockTable('By Team', rk.byTeam, (t) => t) : el('span')),
    ));
  }

  // ── Branch YTD vs same period last year
  if ((insights.branchYoY || []).some(m => m.lastRev > 0)) {
    modal.append(el('div', { class: 'mb-2' },
      sectionHeader('Offices · YTD vs ' + (y.year - 1), 'same period both years'),
      el('div', {}, ...insights.branchYoY.slice(0, 8).map(m => moverRow(m, { newText: '(new this year)' })))));
  }

  // Branch Movers, Team Movers, and New Personal Records intentionally removed
  // from the rep-facing Import Highlights box.

  // ── Footer dismiss
  modal.append(
    el('div', { class: 'flex justify-end mt-5' },
      el('button', {
        class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer',
        style: { background: 'var(--accent)', color: 'var(--accent-text)' },
        onclick: () => overlay.remove(),
      }, 'Got it'),
    ),
  );

  document.body.append(overlay);
}

function computeIndicatorRecords(rep) {
  const sales = rep?.sales || [];
  const byDay = {}, byWeek = {}, byMonth = {};
  for (const s of sales) {
    const d = _parseIndicatorDay(s);
    if (!d) continue;
    const dayKey = (s.dateSold || '').split(' ')[0].trim();
    const ws = new Date(d); ws.setDate(ws.getDate() - ws.getDay());
    const weekKey = ws.toISOString().slice(0, 10);
    const monthKey = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    const v = Number(s.contractValue || 0);
    if (!byDay[dayKey])     byDay[dayKey]     = { date: dayKey, count: 0, revenue: 0, sales: [] };
    if (!byWeek[weekKey])   byWeek[weekKey]   = { weekStart: weekKey, count: 0, revenue: 0, sales: [] };
    if (!byMonth[monthKey]) byMonth[monthKey] = { month: monthKey, count: 0, revenue: 0, sales: [] };
    byDay[dayKey].count++;     byDay[dayKey].revenue     += v; byDay[dayKey].sales.push(s);
    byWeek[weekKey].count++;   byWeek[weekKey].revenue   += v; byWeek[weekKey].sales.push(s);
    byMonth[monthKey].count++; byMonth[monthKey].revenue += v; byMonth[monthKey].sales.push(s);
  }
  const pick = (obj) => {
    const arr = Object.values(obj);
    if (!arr.length) return null;
    const best = arr.reduce((a, b) => b.revenue > a.revenue ? b : a);
    return Object.assign(best, _computeRecordMetrics(best.sales));
  };
  return { bestDay: pick(byDay), bestWeek: pick(byWeek), bestMonth: pick(byMonth) };
}

let _indTrendsCache = { rep: null, byOff: new Map() };
function computeIndicatorTrends(rep, weekOffset = 0) {
  // weekOffset pages the 12-week window back in time: 0 = the latest 12
  // weeks, 1 = the 12 before those, etc. weeksHasOlder tells the caller
  // whether another page exists so the ‹ arrow can disable at the edge.
  //
  // Memoized on the rep OBJECT's identity: the player card rebuilds
  // scopedRep once per render, then four blocks (trends / power hour /
  // heatmap / top subs) all call this — without the cache the entity
  // cards (an office or all of RIDD = tens of thousands of sales) did
  // the full multi-pass crunch 4× on every tap.
  if (_indTrendsCache.rep !== rep) { _indTrendsCache.rep = rep; _indTrendsCache.byOff.clear(); }
  const _memo = _indTrendsCache.byOff.get(weekOffset);
  if (_memo) return _memo;
  const sales = rep?.sales || [];
  // Weekly buckets — last 12 weeks ending at the rep's most recent sale week
  const byWeek = {};
  let maxDate = null;
  for (const s of sales) {
    const d = _parseIndicatorDay(s);
    if (!d) continue;
    if (!maxDate || d > maxDate) maxDate = d;
    const ws = new Date(d); ws.setDate(ws.getDate() - ws.getDay());
    const key = ws.toISOString().slice(0, 10);
    byWeek[key] = byWeek[key] || { weekStart: key, count: 0, revenue: 0 };
    byWeek[key].count++;
    byWeek[key].revenue += Number(s.contractValue || 0);
  }
  const weeks12 = [];
  let weeksHasOlder = false;
  if (maxDate) {
    const lastWs = new Date(maxDate); lastWs.setDate(lastWs.getDate() - lastWs.getDay() - weekOffset * 12 * 7);
    for (let i = 11; i >= 0; i--) {
      const ws = new Date(lastWs); ws.setDate(ws.getDate() - i * 7);
      const key = ws.toISOString().slice(0, 10);
      weeks12.push(byWeek[key] || { weekStart: key, count: 0, revenue: 0 });
    }
    const firstKey = weeks12[0].weekStart;
    weeksHasOlder = Object.keys(byWeek).some(k => k < firstKey);
  }
  // Day of week — Sun..Sat
  const dow = [0, 0, 0, 0, 0, 0, 0];
  for (const s of sales) {
    const d = _parseIndicatorDay(s);
    if (!d) continue;
    dow[d.getDay()]++;
  }
  // Power Hour — sales bucketed by hour of day. Track earliest/latest deal
  // times so we can show the rep's working window alongside the chart.
  // hoursRev tracks total contract value per hour so the tooltip can show
  // both volume (count) and dollars + ACV.
  const hours    = Array.from({ length: 24 }, () => 0);
  const hoursRev = Array.from({ length: 24 }, () => 0);
  let earliest = null, latest = null;
  for (const s of sales) {
    const t = _parseIndicatorTime(s);
    if (!t) continue;
    hours[t.hour]++;
    hoursRev[t.hour] += Number(s.contractValue || 0);
    const minOfDay = t.hour * 60 + t.minute;
    if (!earliest || minOfDay < earliest.minOfDay) earliest = { ...t, minOfDay, dateSold: s.dateSold };
    if (!latest   || minOfDay > latest.minOfDay)   latest   = { ...t, minOfDay, dateSold: s.dateSold };
  }
  // Auto-trim to the active hour range, but always show 8a → 11p so the
  // chart consistently spans the full sales window. Earlier sales (e.g.
  // 6am) extend the start; later sales (past 11pm) extend the end.
  let firstHour = 0, lastHour = 23;
  while (firstHour < 23 && hours[firstHour] === 0) firstHour++;
  while (lastHour > firstHour && hours[lastHour] === 0) lastHour--;
  if (hours.every(h => h === 0)) { firstHour = 8; lastHour = 23; }
  firstHour = Math.min(firstHour, 8);
  lastHour  = Math.max(lastHour, 23);
  const peakHour = hours.reduce((a, c, i) => c > hours[a] ? i : a, firstHour);
  // Day × Hour heatmap — Sun..Sat × 0..23. Each cell holds the sales count
  // and revenue for that day-of-week + hour combo. Pairs the existing Day
  // of Week and Power Hour charts into one grid that surfaces patterns
  // neither shows alone (e.g. "Tuesdays at 6p crush").
  const dayHourCount = Array.from({ length: 7 }, () => Array(24).fill(0));
  const dayHourRev   = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const s of sales) {
    const d = _parseIndicatorDay(s);
    const t = _parseIndicatorTime(s);
    if (!d || !t) continue;
    dayHourCount[d.getDay()][t.hour]++;
    dayHourRev[d.getDay()][t.hour] += Number(s.contractValue || 0);
  }
  // Top subscriptions by count (with cancel rate)
  const subStats = {};
  for (const s of sales) {
    const sub = ((s.subscription || '').trim()) || 'Unknown';
    if (!subStats[sub]) subStats[sub] = { name: sub, count: 0, revenue: 0, cancels: 0 };
    subStats[sub].count++;
    subStats[sub].revenue += Number(s.contractValue || 0);
    if (_isReportableCancel(s)) subStats[sub].cancels++;
  }
  // All subs ranked by count — UI scrolls within a fixed height so the
  // visible list stays compact (~5 rows) but every subscription is reachable.
  const topSubs = Object.values(subStats).sort((a, b) => b.count - a.count);
  // Streaks — consecutive calendar days with at least one sale
  const dayKeys = [...new Set(sales.map(s => (s.dateSold || '').split(' ')[0].trim()).filter(Boolean))];
  const days = dayKeys.map(k => {
    const [m, d, y] = k.split('/').map(Number);
    const yy = y < 100 ? y + 2000 : y;
    return new Date(yy, m - 1, d);
  }).filter(d => Number.isFinite(d.getTime())).sort((a, b) => a - b);
  let longestStreak = days.length > 0 ? 1 : 0;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    const diff = Math.round((days[i] - days[i - 1]) / 86400000);
    if (diff === 1) { run++; if (run > longestStreak) longestStreak = run; }
    else if (diff > 1) { run = 1; }
  }
  // Current streak: count back from the most recent sale day
  let currentStreak = 0;
  if (days.length > 0) {
    currentStreak = 1;
    for (let i = days.length - 2; i >= 0; i--) {
      const diff = Math.round((days[i + 1] - days[i]) / 86400000);
      if (diff === 1) currentStreak++;
      else break;
    }
  }
  const _out = { weeks12, weeksHasOlder, dow, hours, hoursRev, firstHour, lastHour, peakHour, earliest, latest, dayHourCount, dayHourRev, topSubs, currentStreak, longestStreak };
  _indTrendsCache.byOff.set(weekOffset, _out);
  return _out;
}

// ── Rep home-page layout prefs — PER DEVICE (view preference, not shared
// config): which sections show on the rep Indicators page, in what order,
// plus an optional personal default date range. ──
const REP_LAYOUT_KEY = 'ridd_rep_layout_v1';
const _repLayoutKeyForMe = () => REP_LAYOUT_KEY + '::' + ((state.profile && state.profile.id) || 'anon');
// Nov 7 (per Isaac): player card → Trends → Leaderboard for every user type.
const REP_LAYOUT_SECTIONS = [
  ['card',  'My Player Card'],
  ['yoy',   'Trends'],
  ['trend', 'Your Metric Trends'],
  ['board', 'Leaderboard'],
];
// Rep - Partner / Office Team Lead page order (per Isaac): player card
// pinned at top, then Indicators table + Power Ranking chart (fixed
// positions above the stack), then this stack DEFAULT order: Rep
// Leaderboard, Performance Trends, Metric Trends, 🏅 Records, 🎓 Class
// Metrics. Saved Customize orders still win on that device.
// Partner / lead order (per Isaac, Sep 2026): trends above the leaderboard,
// Sales Mix after it.
// Sales Mix sits right under Class Metrics, like the admin page (per Isaac, Sep 24).
const PARTNER_LAYOUT_SECTIONS = [
  ['card',    'My Player Card'],
  ['yoy',     'Trends'],
  ['trend',   'Your Metric Trends'],
  ['board',   'Leaderboard'],
  ['records', 'Records'],
  ['class',   'Class Metrics'],
  ['mix',     'Sales Mix'],
];
// (the 'class' key is quoted so the CI class-token scanner skips it)
// Player card rule (per Isaac, Oct 16): shown for anyone whose app login is linked to a FieldRoutes employee
// (Settings → Users), any user type; hidden for app-only accounts with no FieldRoutes rep behind them.
// …and (per Isaac, Nov 7) only once they have a SERVICED account this year — a card with nothing on it stays off.
// While the dataset is still loading the card is allowed, so it never flashes away on a slow load.
function indShowMyCard(profile) {
  const p = profile || state.profile;
  if (!(p && String(p.fieldroutes_employee_id || '').trim())) return false;
  return _repHasServicedThisYear(p);
}
function _repHasServicedThisYear(p) {
  const raw = state._indicatorRawSales;
  if (!Array.isArray(raw) || !raw.length) return true;
  const C = _repHasServicedThisYear._c || (_repHasServicedThisYear._c = { raw: null, by: new Map() });
  if (C.raw !== raw) { C.raw = raw; C.by.clear(); }
  const key = String(p.id || p.full_name || '');
  if (C.by.has(key)) return C.by.get(key);
  const yr = String(new Date().getFullYear());
  const self = state.profile && p.id === state.profile.id;
  const sig = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const pSig = sig(p.full_name);
  const mine = (s) => (self && typeof isMyRepName === 'function' ? isMyRepName(s.rep) : sig(s.rep) === pSig) || String(s.repId || '') === String(p.fieldroutes_employee_id);
  const iso = (d) => (typeof dateSoldToIso === 'function' && dateSoldToIso(d)) || String(d || '').slice(0, 10);
  let ok = false;
  for (const s of raw) { if (!mine(s)) continue; if (iso(s.dateSold).slice(0, 4) !== yr) continue; if (typeof frServiced === 'function' ? frServiced(s) : true) { ok = true; break; } }
  C.by.set(key, ok);
  return ok;
}
const _REP_SECTION_PERM = { 'card': 'ind_card', 'yoy': 'ind_yoy', 'trend': 'ind_trend', 'board': 'ind_board', 'records': 'ind_records', 'class': 'ind_class', 'mix': 'ind_mix' };
const _repLayoutSections = () => {
  const partnerish = (typeof isPartnerRole === 'function' && isPartnerRole(state.profile?.role))
    || (typeof isOfficeLeadRole === 'function' && isOfficeLeadRole(state.profile?.role));
  const ordered = partnerish ? PARTNER_LAYOUT_SECTIONS
    : [...REP_LAYOUT_SECTIONS, ['records', 'Records'], ['class', 'Class Metrics']];
  return ordered.filter(([id]) => id === 'card' ? indShowMyCard() : ((typeof userCan !== 'function') || userCan(_REP_SECTION_PERM[id] || '')));
};
function _repLayoutPrefs() {
  try {
    // Per-user key first; fall back to the old shared-device key once.
    const p = JSON.parse(localStorage.getItem(_repLayoutKeyForMe()) || localStorage.getItem(REP_LAYOUT_KEY) || 'null');
    if (p && Array.isArray(p.order)) {
      // heal: every known section appears exactly once
      p.order = [...new Set([...p.order.filter(k => _repLayoutSections().some(([id]) => id === k)), ..._repLayoutSections().map(([id]) => id)])];
      // One-time: partner/lead layouts saved before Sep 2026 had the leaderboard above the trends — flip them to the new default once.
      if (!p._v2 && _repLayoutSections()[0] && _repLayoutSections().some(([id]) => id === 'mix')) { p.order = _repLayoutSections().map(([id]) => id).filter(k => p.order.includes(k) || true); p._v2 = true; }
      // One-time (Sep 24): Sales Mix moves to sit right after Class Metrics on partner/lead layouts.
      if (!p._v3 && p.order.includes('mix') && p.order.includes('class')) { p.order = p.order.filter(k => k !== 'mix'); p.order.splice(p.order.indexOf('class') + 1, 0, 'mix'); p._v3 = true; }
      // One-time (Oct 16): Class Metrics above Sales Mix for every user type (per Isaac) — saved layouts follow once.
      if (!p._v4 && p.order.includes('mix') && p.order.includes('class') && p.order.indexOf('mix') < p.order.indexOf('class')) { p.order = p.order.filter(k => k !== 'mix'); p.order.splice(p.order.indexOf('class') + 1, 0, 'mix'); }
      p._v4 = true;
      // One-time (Nov 7, per Isaac): Trends above the Leaderboard for every user type — saved layouts follow once.
      if (!p._v5) { const b = p.order.indexOf('board'); for (const k of ['yoy', 'trend']) { const i = p.order.indexOf(k); if (i > b && b >= 0) { p.order.splice(i, 1); p.order.splice(p.order.indexOf('board'), 0, k); } } p._v5 = true; }
      p.hidden = Array.isArray(p.hidden) ? p.hidden : [];
      return p;
    }
  } catch { /* fresh */ }
  return { order: _repLayoutSections().map(([id]) => id), hidden: [], dateDefault: '' };
}
function _saveRepLayoutPrefs(p) {
  try { localStorage.setItem(_repLayoutKeyForMe(), JSON.stringify(p)); } catch { /* private mode */ }
  if (typeof pushUserPrefsSoon === 'function') pushUserPrefsSoon();
}

// ── CROSS-DEVICE USER PREFS (user_prefs table, own-row RLS) ──────────────
// localStorage stays the fast cache; the server copy follows the user to any
// device (customize on the phone, see it on the laptop). Best-effort: until
// user_prefs.sql runs, everything silently degrades to per-device.
let _userPrefsPushTimer = null;
function _collectUserPrefs() {
  const uid = state.profile && state.profile.id;
  if (!uid) return null;
  const out = { repLayout: null, indPresets: null, viewLayouts: {}, favWorld: getFavWorld() || null };
  try { out.repLayout = JSON.parse(localStorage.getItem(_repLayoutKeyForMe()) || 'null'); } catch (e) { /* skip */ }
  try { out.indPresets = JSON.parse(localStorage.getItem(_indPresetsKey()) || 'null'); } catch (e) { /* skip */ }
  try {
    const pre = 'ridd_layout_v1::' + uid + '::';
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(pre)) { try { out.viewLayouts[k.slice(pre.length)] = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e2) { /* skip */ } }
    }
  } catch (e) { /* skip */ }
  return out;
}
function pushUserPrefsSoon() {
  clearTimeout(_userPrefsPushTimer);
  _userPrefsPushTimer = setTimeout(() => { pushUserPrefsNow().catch(() => { /* degrade */ }); }, 1500);
}
async function pushUserPrefsNow() {
  if (typeof DEMO !== 'undefined' && DEMO) return;
  const uid = state.profile && state.profile.id;
  if (!uid) return;
  const prefs = _collectUserPrefs();
  if (!prefs) return;
  try { await supabase.from('user_prefs').upsert({ user_id: uid, prefs, updated_at: new Date().toISOString() }); }
  catch (e) { /* table may not exist yet — per-device until the SQL runs */ }
}
async function loadUserPrefs() {
  if (typeof DEMO !== 'undefined' && DEMO) return;
  const uid = state.profile && state.profile.id;
  if (!uid) return;
  try {
    const { data, error } = await supabase.from('user_prefs').select('prefs').eq('user_id', uid).maybeSingle();
    if (error || !data || !data.prefs) return;
    const p = data.prefs;
    // Server copy wins on load — every local edit pushes within ~2s, so the
    // server is the freshest cross-device truth.
    try { if (p.repLayout && Array.isArray(p.repLayout.order)) localStorage.setItem(_repLayoutKeyForMe(), JSON.stringify(p.repLayout)); } catch (e) { /* skip */ }
    try { if (Array.isArray(p.indPresets)) localStorage.setItem(_indPresetsKey(), JSON.stringify(p.indPresets)); } catch (e) { /* skip */ }
    // Favorite rep type from another device: land there if nothing has been picked yet this session.
    try {
      if ('favWorld' in p && (p.favWorld || '') !== getFavWorld()) {
        if (p.favWorld) localStorage.setItem(_favWorldKey(), p.favWorld); else localStorage.removeItem(_favWorldKey());
        if (!state._navChosen && typeof IND_WORLD !== 'undefined' && IND_WORLD[state.view]) state.view = defaultViewFor(state.profile);
      }
    } catch (e) { /* skip */ }
    try {
      if (p.viewLayouts && typeof p.viewLayouts === 'object') {
        const pre = 'ridd_layout_v1::' + uid + '::';
        for (const [view, v] of Object.entries(p.viewLayouts)) { if (v) localStorage.setItem(pre + view, JSON.stringify(v)); }
      }
    } catch (e) { /* skip */ }
    if (typeof scheduleBackgroundRemount === 'function') scheduleBackgroundRemount();
  } catch (e) { /* degrade to per-device */ }
}

// ✏️ Customize sheet — reorder / show-hide the rep page sections and pick a
// personal default date range. Edits apply LIVE (page re-renders behind the
// sheet); everything is per-device so reps can't affect each other.
function openRepCustomizeModal() {
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const card = el('div', { class: 'card w-full max-w-sm my-8 flex flex-col overflow-hidden', style: { maxHeight: 'calc(100vh - 64px)' } });
  overlay.append(card); document.body.append(overlay);
  const render = () => {
    const p = _repLayoutPrefs();
    card.innerHTML = '';
    const arrow = (glyph, disabled, onclick) => el('button', {
      class: 'w-7 h-7 rounded-lg border text-xs font-bold transition' + (disabled ? '' : ' hover:brightness-95 cursor-pointer'),
      style: { borderColor: 'var(--border-2)', color: disabled ? 'var(--text-subtle)' : 'var(--text)', opacity: disabled ? .4 : 1 },
      disabled, onclick: disabled ? undefined : onclick,
    }, glyph);
    const commit = (np) => { _saveRepLayoutPrefs(np); render(); mountApp(); };
    card.append(
      el('div', { class: 'px-5 py-3 flex items-center justify-between border-b', style: { borderColor: 'var(--border)' } },
        el('div', {},
          el('h2', { class: 'text-lg font-bold' }, '✏️ Customize My Page'),
          el('div', { class: 'text-[11px] text-muted- mt-0.5' }, 'Just for you, on this device.')),
        el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { lineHeight: '1' }, onclick: () => overlay.remove() }, '×')),
      el('div', { class: 'p-4 flex flex-col gap-2 overflow-auto' },
        el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Sections · order & visibility'),
        ...p.order.map((k, i) => {
          const label = (_repLayoutSections().find(([id]) => id === k) || [k, k])[1];
          const hidden = p.hidden.includes(k);
          return el('div', { class: 'flex items-center gap-2 rounded-lg border px-3 py-2', style: { borderColor: 'var(--border)', background: hidden ? 'transparent' : 'var(--card-2)', opacity: hidden ? .55 : 1 } },
            arrow('▲', i === 0, () => { const o = [...p.order]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; commit({ ...p, order: o }); }),
            arrow('▼', i === p.order.length - 1, () => { const o = [...p.order]; [o[i + 1], o[i]] = [o[i], o[i + 1]]; commit({ ...p, order: o }); }),
            el('span', { class: 'text-sm font-semibold flex-1 min-w-0 truncate' }, label),
            el('button', {
              class: 'text-[11px] font-bold px-2.5 py-1 rounded-lg border transition hover:brightness-95',
              style: hidden ? { borderColor: 'var(--border-2)', color: 'var(--text-muted)' } : { borderColor: 'var(--accent)', color: 'var(--accent)' },
              onclick: () => {
                const nh = hidden ? p.hidden.filter(x => x !== k) : [...p.hidden, k];
                if (nh.length >= p.order.length) { toast('Keep at least one section visible', 'warn'); return; }
                commit({ ...p, hidden: nh });
              },
            }, hidden ? 'Hidden' : 'Shown'));
        }),
        el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mt-2', style: { color: 'var(--text-subtle)' } }, 'My default date range'),
        el('select', {
          class: 'rounded-xl px-2.5 py-1 text-[11px] font-medium cursor-pointer w-full',
          onchange: (e) => {
            const v = e.target.value;
            const np = { ..._repLayoutPrefs(), dateDefault: v };
            _saveRepLayoutPrefs(np);
            if (v) { state.indicatorsRangePreset = v; }
            mountApp();
          },
        },
          el('option', { value: '', selected: !p.dateDefault }, 'App default (This Year)'),
          ...INDICATOR_RANGE_PRESETS.filter(x => x.id !== 'custom').map(x =>
            el('option', { value: x.id, selected: p.dateDefault === x.id }, x.label))),
        el('button', {
          class: 'mt-2 rounded-xl px-2.5 py-1 text-[11px] font-bold border transition hover:brightness-95',
          style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' },
          onclick: () => { try { localStorage.removeItem(REP_LAYOUT_KEY); } catch { } state._repDateDefaultApplied = false; render(); mountApp(); },
        }, '↺ Reset to default layout')));
  };
  render();
}

// Modal player card — opened from the Indicators rep-leaderboard row click.
// Mirrors the dashboard's openRepProfileModal layout (avatar/header, stats
// grid, records strip) but works off the raw-CSV-derived rep object and
// preserves the full drill-down behavior the inline section had.
// ── "Who am I in the CRM?" — ONE resolver for every rep-facing self filter
// (player card, leaderboard pin, weekly recap, YoY chart, D2D boards, Kobe,
// trend default). ID-FIRST: the fieldroutes_employee_id link (+ its merged
// master-ID group) beats name matching, then exact name signature, then
// squeezed signatures (spelling variants). Fixes the "profile says Michael
// Torres, CRM says Torres, Mike → empty app" class: linking a profile in
// Users now fixes the rep's whole experience, not just Commission.
let _myRepNamesCache = { src: null, pid: null, emp: null, set: null };
function myRepNameSet() {
  const prof = state.profile;
  if (!prof) return new Set();
  const src = state._indicatorRawSales || [];
  const emp = String(prof.fieldroutes_employee_id || '').trim();
  const c = _myRepNamesCache;
  if (c.src === src && c.pid === prof.id && c.emp === emp && c.set) return c.set;
  const _s = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const set = new Set();
  const mySig = _s(prof.full_name);
  const squeeze = (typeof _nameSqueezeSigs === 'function' && prof.full_name) ? new Set(_nameSqueezeSigs(prof.full_name)) : new Set();
  let masterOf = null;
  try { masterOf = _frMasterMaps().map; } catch (e) { masterOf = null; }
  const myMaster = (emp && masterOf) ? (masterOf.get(emp) || emp) : emp;
  // Unique canonical names first (few hundred), not per-row work (100k+).
  const uniq = new Map();
  for (const s of src) {
    if (!s || !s.rep) continue;
    const canon = getCanonicalRepName(s.rep);
    let ids = uniq.get(canon);
    if (!ids) uniq.set(canon, ids = new Set());
    const id = String(s.repId || '').trim();
    if (id) ids.add(id);
  }
  for (const [canon, ids] of uniq) {
    let hit = false;
    if (emp) for (const id of ids) {
      if (id === emp || (masterOf && (masterOf.get(id) || id) === myMaster)) { hit = true; break; }
    }
    if (!hit && mySig && _s(canon) === mySig) hit = true;
    if (!hit && squeeze.size && typeof _nameSqueezeSigs === 'function') {
      for (const sg of _nameSqueezeSigs(canon)) if (squeeze.has(sg)) { hit = true; break; }
    }
    if (hit) set.add(canon);
  }
  _myRepNamesCache = { src, pid: prof.id, emp, set };
  return set;
}
// Row/board-level: is this rep name mine? (canonicalizes internally)
const isMyRepName = (name) => !!name && myRepNameSet().has(getCanonicalRepName(name));

// ── Rep-detail visibility — one gate for player cards + record expansions.
// Admin: anyone. Self: always. Rep - Partner: also reps on THEIR OWN team.
// Everyone else: self only.
// App profile behind a dataset rep name (name signature match) — gives the
// player card its real profile photo and the rep's department.
function profileForRepName(repName) {
  const sig = _repTypeNameSig(typeof getCanonicalRepName === 'function' ? getCanonicalRepName(repName) : repName);
  if (!sig) return null;
  return (state.allProfiles || []).find(p => _repTypeNameSig(p.full_name) === sig) || null;
}
function canViewRepDetails(repName, repTeam) {
  const me = state.profile;
  if (!me) return false;
  if (isAdminRole(me.role)) return true;
  // Team leads (per Isaac): every card in their OWN department — an
  // Inside Sales lead reaches Inside Sales agents, a Loyalty lead reaches
  // Loyalty agents. Office-staff names without an app profile count as
  // the lead's department only when the viewer is Inside Sales.
  if (typeof isOfficeLeadRole === 'function' && isOfficeLeadRole(me.role)) {
    const target = profileForRepName(repName);
    if (target) return isOfficeStaffProfile(target) && scorecardDeptOf(target) === scorecardDeptOf(me);
    try {
      const t = (state._indicatorRepTypeBySig || {})[_repTypeNameSig(getCanonicalRepName(repName))];
      if (t && crmSellerIs('office_staff', t)) return scorecardDeptOf(me) === 'inside_sales';
    } catch (e) { /* fall through */ }
  }
  return repInReach(userScope('drill_scope'), repName, repTeam);
}
// Is `repName` inside `scope` (self / team / dept / all) for the signed-in
// user? Shared by the player-card drill (above), the leaderboard-row reach
// and the Sales-tab reach (Settings → Permissions → Reach). Self always.
function repInReach(scope, repName, repTeam) {
  const me = state.profile;
  if (!me) return false;
  if (isAdminRole(me.role)) return true;
  const _sigG = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  if (_sigG(repName) === _sigG(me.full_name) || isMyRepName(repName)) return true;
  if (scope === 'all') return true;
  if (scope === 'dept') {
    // Same department as the viewer: office-staff viewers reach office
    // staff; D2D viewers reach non-office (their world).
    try {
      const t = (state._indicatorRepTypeBySig || {})[_repTypeNameSig(getCanonicalRepName(repName))];
      const targetIsOffice = !!(t && crmSellerIs('office_staff', t));
      return isOfficeStaffProfile(me) ? targetIsOffice : !targetIsOffice;
    } catch (e) { return false; }
  }
  if (scope === 'team' && typeof getRepTeam === 'function') {
    // Viewer's reach: the teams they lead (Settings → Users → Teams led)
    // plus their own Manage Teams assignment.
    const mine = myReachTeams();
    const theirTeam = repTeam || getRepTeam(repName) || (typeof getCanonicalRepName === 'function' ? getRepTeam(getCanonicalRepName(repName)) : '');
    return !!(theirTeam && mine.has(theirTeam));
  }
  return false;   // 'self' / 'none' — self was already allowed above
}
// Popover helper: cards use overflow-hidden / scroll-x, which clips an
// absolutely-positioned dropdown (the rep pickers were getting cut off after
// two rows). Fix by pinning the panel to the viewport under its button once
// it's in the DOM; re-pinned on scroll/resize while it's open.
function _anchorPopover(panel, btn, align = 'left') {
  panel.style.position = 'fixed';
  panel.style.zIndex = '1000';
  const place = () => {
    if (!panel.isConnected) { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); return; }
    const r = btn.getBoundingClientRect();
    const w = panel.offsetWidth || 260;
    let left = align === 'right' ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    panel.style.left = left + 'px';
    panel.style.top = (r.bottom + 6) + 'px';
    panel.style.maxHeight = Math.max(160, window.innerHeight - r.bottom - 16) + 'px';
    panel.style.overflowY = 'auto';
  };
  requestAnimationFrame(place);
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
}
// A combined (Total / RIDD) card is viewable when EVERY rep it rolls up is
// viewable by this user — so a partner who filtered the board down to their
// own team (or a preset of their reps) can open the Total card with the
// sales + retention views, while a company-wide Total stays admin-only.
function canViewAggregate(reps) {
  const list = (reps || []).filter(r => r && r.name);
  if (!list.length) return false;
  return list.every(r => canViewRepDetails(r.name, r.team));
}
function _indAccountsTable(sales, sort, onSort, opts) {
  const isAutoPayOn = (s) => s.autoPay && s.autoPay !== 'No' && String(s.autoPay).trim() !== '';
const showRep = !!(opts && opts.showRep);
  // Audit columns (per Isaac, Oct 16 — Sales Mix drills): Passed / Failed / Not audited + the FieldRoutes flags.
  const showAudit = !!(opts && opts.showAudit);
  const _aud = (x) => (typeof auditBucketOf === 'function') ? auditBucketOf(x) : '';
  // Sortable headers — click cycles desc → asc. State lives on the modal
  // instance so it survives re-renders while the card is open.
  const iso = (x) => (typeof dateSoldToIso === 'function' && dateSoldToIso(x.dateSold)) || '';
  const SORTERS = {
    customer:     (x) => (x.customer || '').toLowerCase(),
    customerId:   (x) => Number(x.customerId) || 0,
    subscription: (x) => (x.subscription || '').toLowerCase(),
    value:        (x) => Number(x.contractValue) || 0,
    initial:      (x) => Number(x.initialPrice) || 0,
    recurring:    (x) => (Number(x.recurring) || 0) / 12,
    autopay:      (x) => isAutoPayOn(x) ? 1 : 0,
    status:       (x) => (x.status || '').toLowerCase(),
    sold:         (x) => iso(x),
    aged:         (x) => Number(x.age) || 0,
    cancelDate:   (x) => x.cancelDate || '',
    cancelReason: (x) => (x.cancelReason || '').toLowerCase(),
    rep:          (x) => (typeof getCanonicalRepName === 'function' ? getCanonicalRepName(x.rep) : (x.rep || '')).toLowerCase(),
    audit:        (x) => ({ failed: 0, pending: 1, passed: 2 })[_aud(x)] ?? 1,
    flags:        (x) => String(x.customerFlags || '').toLowerCase(),
  };
  const keyFn = SORTERS[sort.key] || SORTERS.sold;
  const dirMul = sort.dir === 'asc' ? 1 : -1;
  // opts.limit (per Isaac, Oct 29): sort EVERY row first, then show the top N — a header click on the player
  // card's Sales list re-orders the whole list, not just the 25 already showing.
  const _lim = opts && Number(opts.limit) > 0 ? Number(opts.limit) : Infinity;
  const sorted = [...sales].sort((a, b) => {
    const va = keyFn(a), vb = keyFn(b);
    return (va < vb ? -1 : va > vb ? 1 : 0) * dirMul;
  }).slice(0, _lim);
  const hSort = (key, label, cls) => el('th', {
    class: cls + ' cursor-pointer select-none hover:underline',
    style: sort.key === key ? { color: 'var(--accent)', fontWeight: '800' } : {},
    title: 'Sort by ' + label,
    onclick: () => {
      onSort({ key, dir: sort.key === key && sort.dir === 'desc' ? 'asc' : 'desc' });
    },
  }, label);
  // The table scrolls inside its own box and the header row stays pinned (per Isaac, Dec 17, 2026). A caller that
  // already sits in a scroll box passes opts.maxHeight instead of wrapping it again, so the header sticks to the right one.
  // On a phone the rows stack into cards (ph-stack) and the page scrolls as usual (see .acct-scroll in app.css).
  return el('div', { class: 'acct-scroll rounded border', style: { borderColor: 'var(--border)', background: 'var(--card)', maxHeight: (opts && opts.maxHeight) || 'min(70vh, 640px)' } },
    el('table', { class: 'w-full text-[11px] ph-stack', style: { minWidth: '880px' } },   // ph-stack: one card per account on phones (Dec 12 review)
      el('thead', { class: 'text-[9px] uppercase tracking-wider text-muted-' },
        el('tr', { style: { background: 'var(--card-2)' } },
          showRep ? hSort('rep', 'Rep', 'text-left px-2 py-1.5 whitespace-nowrap') : null,
          hSort('customer',     'Customer',      'text-left px-2 py-1.5 whitespace-nowrap'),
          hSort('customerId',   'Customer ID',   'text-left px-2 py-1.5 whitespace-nowrap'),
          hSort('subscription', 'Subscription',  'text-left px-2 py-1.5 whitespace-nowrap'),
          // Initial + Recurring columns hidden (per Isaac, Nov 18 — were added Oct 15); ACV carries the money. The sort keys stay.
          hSort('value',        'Recurring ACV', 'text-right px-2 py-1.5'),
          hSort('autopay',      'Auto Pay',      'text-center px-2 py-1.5'),
          hSort('status',       'Status',        'text-center px-2 py-1.5'),
          hSort('sold',         'Sold',          'text-left px-2 py-1.5 whitespace-nowrap'),
          hSort('aged',         'Aged',          'text-right px-2 py-1.5'),
          hSort('cancelDate',   'Cancel Date',   'text-left px-2 py-1.5 whitespace-nowrap'),
          hSort('cancelReason', 'Cancel Reason', 'text-left px-2 py-1.5'),
          showAudit ? hSort('audit', 'Audit', 'text-center px-2 py-1.5') : null,
          showAudit ? hSort('flags', 'FieldRoutes flags', 'text-left px-2 py-1.5 whitespace-nowrap') : null,
        ),
      ),
      el('tbody', {},
        ...sorted.map(s => {
          // Tint counted cancels red so they stand out in the detail
          // list; excluded rows (per the ROR toggle) stay neutral.
          const cancelled = _repCancelCounts(s);
          // A one-time job we closed out on purpose reads "Completed", not Cancelled / Active (per Isaac, Oct 18).
          const otsDone = !cancelled && _subCancelledNow(s) && _isOneTimeCancel(s);
          const on = isAutoPayOn(s);
          return el('tr', {
            class: 'border-t border-',
            style: cancelled ? { background: 'rgba(220,38,38,.04)' } : {},
          },
            showRep ? el('td', { class: 'px-2 py-1.5 whitespace-nowrap text-muted-' }, (typeof getCanonicalRepName === 'function' ? getCanonicalRepName(s.rep) : s.rep) || '—') : null,
            el('td', { class: 'px-2 py-1.5 font-medium whitespace-nowrap', title: s.customer || '' }, s.customer || '—'),
            el('td', { class: 'px-2 py-1.5 text-muted- tabular-nums' }, s.customerId || '—'),
            el('td', { class: 'px-2 py-1.5 text-muted- max-w-[200px] truncate', title: s.subscription || '' }, s.subscription || '—'),
            el('td', { class: 'px-2 py-1.5 text-right tabular-nums font-semibold', title: (s.initialPrice != null && s.initialPrice !== '' ? 'Initial ' + fmt.usd(Number(s.initialPrice) || 0) : '') + ((Number(s.recurring) || 0) > 0 ? ' · Recurring ' + fmt.usd((Number(s.recurring) || 0) / 12) : '') }, fmt.usd0(s.contractValue)),
            el('td', { class: 'px-2 py-1.5 text-center' },
              el('span', {
                class: 'text-[10px] font-semibold px-1.5 py-0.5 rounded',
                style: on
                  ? { background: 'rgba(223,100,58,.16)', color: '#DF643A' }
                  : { background: 'rgba(220,38,38,.12)', color: '#DC2626' },
              }, on ? 'On' : 'Off'),
            ),
            el('td', { class: 'px-2 py-1.5 text-center' },
              el('span', {
                class: 'text-[10px] font-semibold px-1.5 py-0.5 rounded',
                style: cancelled
                  ? { background: 'rgba(220,38,38,.12)', color: '#DC2626' }
                  : otsDone ? { background: 'var(--card-2)', color: 'var(--text-muted)' }
                  : { background: 'rgba(223,100,58,.16)', color: '#DF643A' },
              }, cancelled ? 'Cancelled' : otsDone ? 'Completed' : 'Active'),
            ),
            el('td', { class: 'px-2 py-1.5 text-muted- tabular-nums whitespace-nowrap' }, (typeof dateSoldToIso === 'function' && dateSoldToIso(s.dateSold)) || (s.dateSold || '—').split(' ')[0]),
            // Days past due - the same field the Aging tile thresholds on,
            // so the drill shows exactly how far gone each account is.
            (() => {
              const d = Number(s.age) || 0;
              const hot = d >= ((typeof reportingAgingDays === 'function') ? reportingAgingDays() : 7);
              return el('td', { class: 'px-2 py-1.5 text-right tabular-nums' + (hot ? ' font-bold' : ''), style: hot ? { color: '#DC2626' } : { color: 'var(--text-muted)' } }, d > 0 ? d + 'd' : '—');
            })(),
            // Reactivated (per Isaac, Oct 16 — Denise Jackson: Sold Not Started, then reactivated and sold): the account is
            // active again, so the old cancel no longer applies. Don't show a live-looking cancel date / reason on an
            // active account; say "Reactivated" and keep the history in the tooltip. (Counts already treat it as alive.)
            ...(() => {
              const _was = !!(s.cancelDate || s.cancelReason);
              if (_was && _subAliveNow(s) === true) {
                const tip = 'Reactivated — the account is active again. Earlier cancel' + (s.cancelDate ? ' on ' + s.cancelDate : '') + (s.cancelReason ? ' (' + s.cancelReason + ')' : '') + ' no longer applies.';
                return [el('td', { class: 'px-2 py-1.5 text-muted- tabular-nums whitespace-nowrap', title: tip }, '—'),
                  el('td', { class: 'px-2 py-1.5', style: { minWidth: '150px', maxWidth: '260px' }, title: tip },
                    el('span', { class: 'text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap', style: { background: 'rgba(95,108,91,.10)', color: '#5F6C5B' } }, 'Reactivated'))];
              }
              return [el('td', { class: 'px-2 py-1.5 text-muted- tabular-nums whitespace-nowrap' }, s.cancelDate || '—'),
                el('td', { class: 'px-2 py-1.5 text-muted-', style: { minWidth: '150px', maxWidth: '260px', whiteSpace: 'normal', lineHeight: '1.35' }, title: s.cancelReason || '' }, s.cancelReason || '—')];
            })(),
            showAudit ? (() => { const a = _aud(s);
              return el('td', { class: 'px-2 py-1.5 text-center' }, el('span', { class: 'text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap',
                style: a === 'failed' ? { background: 'rgba(220,38,38,.12)', color: '#DC2626' } : a === 'passed' ? { background: 'rgba(95,108,91,.12)', color: '#5F6C5B' } : { background: 'var(--card-2)', color: 'var(--text-muted)' } },
                a === 'failed' ? 'Failed' : a === 'passed' ? 'Passed' : 'Not audited')); })() : null,
            showAudit ? el('td', { class: 'px-2 py-1.5 text-muted-', style: { minWidth: '160px', maxWidth: '280px', whiteSpace: 'normal', lineHeight: '1.35' }, title: s.customerFlags || '' }, s.customerFlags || '—') : null,
          );
        }),
      ),
    ),
  );
}


// Landing-card tile drill (partners / reps): a modal with the accounts behind
// one tile, using the same sortable table as the player card's retention drills.
function openLandingTileDrill(title, subtitle, rows, opts) {
  const isAutoPayOn = (s) => s.autoPay && s.autoPay !== 'No' && String(s.autoPay).trim() !== '';
  let sort = { key: 'sold', dir: 'desc' };
  const overlay = el('div', { class: 'modal-overlay', style: { zIndex: '1200' } });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const body = el('div', { style: { maxHeight: '70vh', overflowY: 'auto' } });
  const paint = () => body.replaceChildren(rows.length
    ? _indAccountsTable(rows, sort, (st) => { sort = st; paint(); }, opts)
    : el('div', { class: 'p-6 text-center text-xs text-muted- italic' }, 'No accounts in this bucket.'));
  paint();
  // Export carries the account's FieldRoutes notes too (per Isaac, Nov 18): general notes and cancellation notes, newest
  // first, so a rep can see what is going on with a customer. Fetched from the server (POST /api/crm/customer-notes)
  // in batches of 400 ids; if that call fails the export still goes out, with the two columns empty and a toast.
  const csv = async (ev) => {
    const btn = ev && ev.currentTarget; const orig = btn ? btn.textContent : '';
    if (btn) { btn.textContent = 'Fetching notes…'; btn.disabled = true; }
    const notes = {};
    try {
      if (!DEMO) {
        const ids = [...new Set(rows.map(s => String(s.customerId || '').replace(/\D/g, '')).filter(Boolean))];
        const headers = typeof _apiAuthHeaders === 'function' ? await _apiAuthHeaders({ 'Content-Type': 'application/json' }) : { 'Content-Type': 'application/json' };
        for (let i = 0; i < ids.length; i += 400) {
          const r = await fetch('/api/crm/customer-notes', { method: 'POST', headers, body: JSON.stringify({ customer_ids: ids.slice(i, i + 400) }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
          Object.assign(notes, j.notes || {});
        }
      }
    } catch (e) { toast('Notes not included: ' + (e && e.message || e), 'warn'); }
    const noteText = (list) => (list || []).map(n => [n.d, n.who, n.reason ? '[' + n.reason + ']' : '', n.text].filter(Boolean).join(' · ')).join(' | ');
    try {
      const cols = ['Rep', 'Customer', 'Cust ID', 'Subscription', 'Value', 'Auto Pay', 'Status', 'Sold', 'Aged', 'Cancel Date', 'Cancel Reason', 'General Notes', 'Cancellation Notes'];
      const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const lines = [cols.map(q).join(',')].concat(rows.map(s => { const N = notes[String(s.customerId || '').replace(/\D/g, '')] || {}; return [
        (typeof getCanonicalRepName === 'function' ? getCanonicalRepName(s.rep) : s.rep) || '', s.customer || '', s.customerId || '', s.subscription || '',
        Number(s.contractValue) || 0, isAutoPayOn(s) ? 'On' : 'Off', _repCancelCounts(s) ? 'Cancelled' : (_subCancelledNow(s) && _isOneTimeCancel(s)) ? 'Completed' : 'Active',
        (typeof dateSoldToIso === 'function' && dateSoldToIso(s.dateSold)) || s.dateSold || '', Number(s.age) || 0, s.cancelDate || '', s.cancelReason || '',
        noteText(N.general), noteText(N.cancel),
      ].map(q).join(','); }));
      const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
      const a = el('a', { href: URL.createObjectURL(blob), download: title.replace(/[^a-z0-9]+/gi, '_').toLowerCase() + '.csv' });
      document.body.append(a); a.click(); a.remove();
    } catch (e) { toast('Export failed', 'error'); }
    if (btn) { btn.textContent = orig; btn.disabled = false; }
  };
  overlay.append(el('div', { class: 'card w-full max-w-5xl overflow-hidden flex flex-col', onclick: (e) => e.stopPropagation() },
    el('div', { class: 'flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'min-w-0' },
        el('div', { class: 'text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--accent)' } }, title),
        el('div', { class: 'text-[11px] mt-0.5 text-muted-' }, rows.length + ' account' + (rows.length === 1 ? '' : 's') + (subtitle ? ' \u00b7 ' + subtitle : ''))),
      el('div', { class: 'flex items-center gap-2 shrink-0' },
        el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)' }, onclick: csv }, 'Export CSV'),
        el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' }, onclick: close }, '\u00d7'))),
    el('div', { class: 'p-3' }, body)));
  document.body.append(overlay);
}

// Peak value per account (per Isaac + CSO, Oct 15; rule settled Nov 19): what the subscription was worth right
// AFTER its initial service was completed — before any later change, a rate lowered to save the customer OR an
// upsell added later (so peak can sit below today's value). Same-day changes by the tech are part of the sale.
// customer # + current plan name → peak contract value, from the server's indicators/peak-values-v2.json
// (services/indicators/jobs/peak-values.js over FieldRoutes' change history, backfilled to Jan 2026). Only
// accounts that changed are in the file; anything else is worth what it is today.
let _cardPeak = { file: null, map: new Map() };
let _peakFile = null, _peakFileAt = 0;
let _peakFileCb = null;   // the open card re-renders when the file lands
function _loadPeakFile(cb) {
  if (cb) _peakFileCb = cb;
  if (Date.now() - _peakFileAt < 10 * 60000 || typeof supabase === 'undefined' || !supabase || (typeof DEMO !== 'undefined' && DEMO)) return;
  _peakFileAt = Date.now();
  Promise.resolve(supabase.storage.from('reporting').download('indicators/peak-values-v2.json?t=' + Date.now()))
    .then(async ({ data }) => { if (!data) return; const j = JSON.parse(await data.text()); if (j && j.peaks) { _peakFile = j; try { if (_peakFileCb) _peakFileCb(); } catch (e) { /* card closed */ } try { if (typeof mountApp === 'function') mountApp(); } catch (e) { /* the leaderboard's Peak column fills in */ } } })
    .catch(() => { /* no file yet — Peak reads as today's value */ });
}
function _peakSinceLabel() {
  const d = _peakFile && _peakFile.changelog_since;
  return d && typeof fmt !== 'undefined' && fmt.dateShortYear ? fmt.dateShortYear(String(d).slice(0, 10)) : '1/1/26';
}
function _cardPeakIdx() {
  _loadPeakFile();
  if (_cardPeak.file !== _peakFile) _cardPeak = { file: _peakFile, map: new Map(Object.entries((_peakFile && _peakFile.peaks) || {}).map(([k, v]) => [k, Number(v) || 0])) };
  return _cardPeak.map;
}
function openIndicatorRepCard(rep, allReps = []) {
  if (typeof trackAction === 'function') trackAction('player_card', 'open');
  try { _loadPeakFile(() => { try { if (overlay.isConnected && cardRevMode === 'peak') renderBody(); } catch (e) { /* not ready */ } }); } catch (e) { /* optional */ }   // so Peak is ready by the time the toggle is clicked
  if (!rep) return;
  // The card's own date range is independent of the page's (per Isaac, Oct 15): the board hands over a rep
  // whose sales are already cut to the page's range, so rebuild the rep (and the peers the records rank
  // against) from the full sales feed — the card's dropdown (YTD default) does the scoping from there.
  // Aggregate rows (Total / RIDD / team totals) keep what they were given.
  try {
    // The board's own pool: department + the Pending/Serviced gate + the Filters panel — just not the date
    // range (per Isaac, Oct 15 — rebuilt from the raw feed, #Andrew Peterson counted No Appointment /
    // cancelled-before-service sales the CRM leaderboard leaves out: $45.5k vs $28.5k).
    const raw = (typeof indicatorSales === 'function') ? indicatorSales() : state._indicatorRawSales;
    const named = (r) => r && !Array.isArray(r._members) && r.name && typeof getCanonicalRepName === 'function' && getCanonicalRepName(r.name) === r.name;
    if (Array.isArray(raw) && raw.length && typeof _enrichRepFromRawSales === 'function') {
      const full = (r) => { if (!named(r)) return r; const f = _enrichRepFromRawSales(r.name, raw); return f.sales.length >= (r.sales || []).length ? Object.assign({}, r, f) : r; };
      rep = full(rep);
      allReps = (allReps || []).map(full);
    }
  } catch (e) { /* fall back to the page-scoped rep */ }
  // PRIVACY GATE — admin: anyone · self: always · Rep - Partner: their own
  // team's reps too (they manage them) · everyone else: self only. The
  // leaderboard still shows headline numbers for all; the full card
  // (accounts, drill-downs, retention) is what's gated. Aggregates pass
  // when every member rep does (rep._members set by the Total rows).
  // Per Isaac: any rep may open another agent's card and read the SALES
  // view; the Retention toggle (audits, attrition, account drill) needs
  // full access — admin, own card, or a lead inside their department.
  const fullAccess = Array.isArray(rep._members) ? canViewAggregate(rep._members) : canViewRepDetails(rep.name, rep.team);
  // Per Isaac (Sep 2026): outside the viewer's reach the card doesn't open
  // at all — a sales rep sees the leaderboard numbers, not other reps' cards.
  if (!fullAccess) {
    const lead = typeof myReachTeams === 'function' && myReachTeams().size > 0;
    try { toast(lead ? 'You can open your own player card and the cards of reps on your team \u2014 this rep isn\u2019t on it.' : 'You can open your own player card here \u2014 other reps\u2019 cards are for leads and admins.', 'info'); } catch (e) { /* pre-boot */ }
    return;
  }
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

  const modal = el('div', {
    class: 'card w-full max-w-5xl p-6 my-8 overflow-y-auto',
    style: { maxHeight: 'calc(100vh - 64px)' },
  });
  overlay.append(modal);

  // Avg Pest Initial mirrors the leaderboard / D2D-comp formula: exclude
  // termite (Sentricon) and pure-spray packages (German Roach, Interior
  // Flea) from the average so the figure reflects door-knocked pest
  // sales, not maintenance work that comes in at a different price tier.
  const REP_AVG_PEST_EXCLUDE = pestInitialExclRe();

  // Drill state — local to this modal instance
  let drillKey = null, drillSub = null;
  let recordsLeaderKey = null;       // 'bestDay' | 'bestWeek' | 'bestMonth' | null
  let recordsLeaderExpanded = null;  // name of the rep whose accounts are expanded inline
  let cardScope = 'ytd';             // CARD_SCOPE_PRESETS id — scopes ALL stats/charts in this card (YTD default)
  let _trendWkOff = 0;               // 12-week trend paging (0 = latest window)
  let _salesShowAll = false;          // Sales list: latest 25 until Show more
  let cardView = 'sales';            // 'sales' | 'retention' — retention mirrors the Auditing player card
  // Revenue tile mode (per Isaac, Oct 15): Office Staff default New (renewal-source sales out), toggle Total / Renewal.
  let cardRevMode = 'total';   // the Office Staff New / Total / Renewal switch is retired (per Isaac, Oct 16) — every board counts total
  let retDrill = null;               // retention tile drill { label, pred }
  let retAsOf = '';                  // retention card 'as of' date (YYYY-MM-DD) — blank = today (per Isaac, Nov 17)
  const isAutoPayOn = (s) => s.autoPay && s.autoPay !== 'No' && String(s.autoPay).trim() !== '';

  // Scoped views — recomputed on every render via applyScope() so the
  // scope dropdown can change them without re-opening the modal. Other
  // blocks read from scopedRep / scopedAllRepRecords / scopedStats.
  let scopedRep = rep;
  let scopedAllRepRecords = (allReps && allReps.length > 0)
    ? allReps.map(r => ({ name: r.name, recs: computeIndicatorRecords(r) }))
    : [];
  let scopedStats = [];
  function applyScope() {
    const bounds = getCardScopeBounds(cardScope);
    const filterFn = bounds
      ? (s) => { const d = _parseIndicatorDay(s); return d && d >= bounds.start && d <= bounds.end; }
      : null;
    scopedRep = _scopeRep(rep, filterFn);
    scopedAllRepRecords = (allReps && allReps.length > 0)
      ? allReps.map(r => {
          const sr = _scopeRep(r, filterFn);
          return { name: r.name, recs: computeIndicatorRecords(sr) };
        })
      : [];
    // Metric rules (Configurations → Indicators) — same overrides as the board.
    if (typeof indMetricOverride === 'function' && Object.keys(indMetricRules()).length) {
      const _p = indMetricOverride(scopedRep, state.indicatorDept || 'all', bounds);
      if (Object.keys(_p).length) scopedRep = Object.assign({}, scopedRep, _p, { _mo: _p });
    }
    const _mo = scopedRep._mo || {};
    const count = _mo.count != null ? _mo.count : (scopedRep.sales?.length || 0);
    const acv = _mo.acv != null ? _mo.acv : indAcvSplit(scopedRep.sales).acv;   // recurring new only (same as the leaderboard)
    const ctTotal = (scopedRep.twelve || 0) + (scopedRep.multi || 0);
    const myPct = _mo.myPct != null ? _mo.myPct : (ctTotal > 0 ? scopedRep.multi / ctTotal : 0);
    const autoPayPct = _mo.autoPayPct != null ? _mo.autoPayPct : (count > 0 ? (scopedRep.autoPay || 0) / count : 0);
    // Avg Initial: simple mean of every sale's initialPrice.
    // Avg Pest Initial: same mean but with Sentricon / German Roach /
    // Interior Flea filtered out (mirrors the comp + leaderboard).
    const allSales      = scopedRep.sales || [];
    const pestEligible  = allSales.filter(s => avgPestEligible(s));
    const avgInitial    = _mo.avgInitial != null ? _mo.avgInitial : meanInitial(allSales);   // same rule as every board (Oct 28)
    const avgPest       = _mo.avgPest != null ? _mo.avgPest : (pestEligible.length > 0 ? pestEligible.reduce((a, s) => a + Number(s.initialPrice || 0), 0) / pestEligible.length : 0);
    // Personal PRA — denominators are SELLING days (days with ≥1 sale), so
    // days off don't drag the averages down.
    const sellDays = new Set(allSales.map(s => dateSoldToIso(s.dateSold)).filter(Boolean)).size;
    const _isRen = (x) => typeof _indicatorIsRenewal === 'function' && _indicatorIsRenewal(x);
    const revSales = (cardRevMode === 'total' || cardRevMode === 'peak') ? allSales : allSales.filter(x => cardRevMode === 'renewal' ? _isRen(x) : !_isRen(x));
    // Peak (per Isaac + CSO, Oct 15; Dec 17): each account as it stood when signed + the $4.87 service fee —
    // every later change (office, tech or the rep's own, up or down) doesn't count. No entry = unchanged = today's value.
    const _peakOf = (x) => { const v = Number(x.contractValue) || 0; const hit = _cardPeakIdx().get(String(x.customerId || '') + '|' + String(x.subscription || '').trim().toLowerCase()); return hit != null ? hit : v; };
    const revAmt = cardRevMode === 'peak' ? revSales.reduce((a, x) => a + _peakOf(x), 0)
      : cardRevMode === 'total' && _mo.revenue == null ? (scopedRep.revenue || 0) : revSales.reduce((a, x) => a + (Number(x.contractValue) || 0), 0);
    const _nowAmt = revSales.reduce((a, x) => a + (Number(x.contractValue) || 0), 0);
    const revDays = new Set(revSales.map(x => dateSoldToIso(x.dateSold)).filter(Boolean)).size;
    // One row (per Isaac, Oct 28, reversing the Oct 17 2×2 grid): New / Total / Renewal / Peak side by side with
    // tighter buttons, so the revenue tile stays the same height as the others.
    // Arrows instead of a button row (per Isaac, Dec 17 2026: "make this one card have arrows where reps can click through
    // their different revenue numbers"): the label above the number names the one on show; the arrows step through them.
    const _revModes = state.indicatorDept === 'office' ? [['new', 'New'], ['total', 'Total'], ['renewal', 'Renewal'], ['peak', 'Peak']] : [['total', 'Revenue'], ['peak', 'Peak']];
    const _revIdx = Math.max(0, _revModes.findIndex(m => m[0] === cardRevMode));
    const _revStep = (d) => (e) => { e.stopPropagation(); cardRevMode = _revModes[(_revIdx + d + _revModes.length) % _revModes.length][0]; renderBody(); };
    const _arrowBtn = (glyph, d, tip) => el('button', { type: 'button', title: tip, 'aria-label': tip, onclick: _revStep(d),
      style: { border: '1px solid var(--border-2)', background: 'transparent', color: 'var(--text)', borderRadius: '0', cursor: 'pointer', fontSize: '13px', fontWeight: '800', lineHeight: '16px', width: '26px', height: '18px', padding: '0' } }, glyph);
    const revToggle = el('span', { class: 'inline-flex items-center justify-center', style: { gap: '8px', maxWidth: '100%' }, onclick: (e) => e.stopPropagation() },
      _arrowBtn('\u2039', -1, 'Previous revenue number'),
      el('span', { class: 'tabular-nums', style: { fontSize: '9px', fontWeight: '700', color: 'var(--text-muted)', minWidth: '22px', textAlign: 'center' } }, (_revIdx + 1) + '/' + _revModes.length),
      _arrowBtn('\u203a', 1, 'Next revenue number'));
    scopedStats = [
      { key: 'sales',      label: 'Subscriptions',      value: fmt.int(count) },
      { key: 'revenue',    label: cardRevMode === 'new' ? 'New Revenue' : cardRevMode === 'renewal' ? 'Renewal Revenue' : cardRevMode === 'peak' ? 'Peak Revenue' : 'Total Revenue', value: fmt.usd0(revAmt), sub: revToggle,
        title: cardRevMode === 'peak' ? 'Peak ' + fmt.usd0(revAmt) + ' = every account as signed + the service fee \u00b7 today ' + fmt.usd0(_nowAmt) + ' (' + (_nowAmt >= revAmt ? '+' : '\u2212') + fmt.usd0(Math.abs(_nowAmt - revAmt)) + ' from later changes) \u00b7 change history from ' + _peakSinceLabel() : 'Sales sold in this window · New = renewal-source sales out (the leaderboard default for Office Staff) · Production/Day follows this toggle' },
      { key: 'revPerDay',  label: 'Production/Day',
        value: _mo.revPerDay != null && cardRevMode === 'total' ? fmt.usd0(_mo.revPerDay) + (_mo.acctsPerDay != null ? ' / ' + Math.round(_mo.acctsPerDay) : '') : revDays > 0 ? fmt.usd0(revAmt / revDays) + ' / ' + Math.round(revSales.length / revDays) : '—' },   // whole accounts/day — decimals clipped the tile (per Isaac)
      { key: 'acv',        label: 'Recurring ACV', value: fmt.usd(acv), title: metricDefTip('recurring_acv') },
      // Sales Rep dept → Avg Pest Initial (excludes Sentricon / German Roach /
      // Interior Flea). Office Staff, Technician, and All → plain Avg Initial.
      (state.indicatorDept === 'd2d'
        ? { key: 'avgPest',    label: 'Avg Pest', value: avgPest    > 0 ? fmt.usd(avgPest)    : '—' }
        : { key: 'avgInitial', label: 'Avg Initial',      value: avgInitial > 0 ? fmt.usd(avgInitial) : '—' }),
      { key: 'myPct',      label: 'Multi-Year %',       value: (myPct * 100).toFixed(1) + '%', title: metricDefTip('multi_year') },
      { key: 'autoPay',    label: 'Auto Pay %', value: (autoPayPct * 100).toFixed(1) + '%' },
      // Audit % (per Isaac, Oct 8 — asked for by the office lead): accounts NOT flagged Failed Audit ÷ all
      // accounts, every user type, same number as the leaderboard. Click it for the accounts behind it.
      (() => { let f = 0, p = 0; for (const x of allSales) { const b = auditBucketOf(x); if (b === 'failed') f++; else if (b === 'pending') p++; }
        const n = allSales.length;
        return { key: 'audit', label: 'Audit %', value: n > 0 ? ((n - f) / n * 100).toFixed(1) + '%' : '\u2014', color: auditPctColor(n > 0 ? (n - f) / n : null), sub: fmt.int(f) + ' failed \u00b7 ' + fmt.int(p) + ' awaiting',
          title: 'Accounts NOT flagged Failed Audit \u00f7 all accounts \u00b7 passed, no-audit and awaiting all count as good \u00b7 same as the leaderboard\u2019s Audit % \u00b7 click for the accounts' }; })(),
      { key: 'cancels',    label: 'Cancels',    value: fmt.int(_mo.cancels != null ? _mo.cancels : (scopedRep.cancels || 0)) },
      // Ninth tile (per Isaac): the SAME attrition the leaderboard's Attrition %
      // column shows — cancelled $ ÷ serviced $, 3-day RORs + one-time out of
      // both sides (_attrRevParts) — so the card and the board never disagree.
      // Tenth tile (per Isaac, Sep 22): Sold/Serviced — moved here from the
      // Retention tab. Serviced (≥1 completed service or a serviced date) ÷ the
      // Sold count above; same number as the leaderboard's Serviced % column.
      (() => { if (_mo.servicedPct != null) return { key: 'soldSvc', label: 'Sold/Serviced', value: (_mo.servicedPct * 100).toFixed(1) + '%', sub: fmt.int(_mo.servicedN || 0) + ' serviced', title: 'Metric rules applied (Configurations → Indicators)' };
        const svc = allSales.filter(x => (Number(x.services) || 0) > 0 || !!x.servicedDate).length;
        return { key: 'soldSvc', label: 'Sold/Serviced', value: count > 0 ? ((svc / count) * 100).toFixed(1) + '%' : '\u2014', sub: fmt.int(svc) + ' of ' + fmt.int(count), title: 'Serviced accounts \u00f7 sold \u00b7 same as the leaderboard\u2019s Serviced %' }; })(),
      // (Attrition % tile removed per Isaac, Oct 14 — 10 tiles, 5 + 5; it lives on the Retention tab.)
    ];
  }

  // (stats are computed per-render inside applyScope() so the scope filter
  // can update them — see scopedStats above)

  const drillSubs = {
    audit: [
      { id: null,      label: 'Not passing' },
      { id: 'failed',  label: 'Failed audit' },
      { id: 'pending', label: 'Awaiting audit' },
      { id: 'passed',  label: 'Passed / no audit' },
      { id: 'all',     label: 'All' },
    ],
    autoPay: [
      { id: null,  label: 'All' },
      { id: 'on',  label: 'On Auto Pay' },
      { id: 'off', label: 'Not on Auto Pay' },
    ],
    myPct: [
      { id: null,    label: 'All Contracts' },
      { id: 'multi', label: 'Multi-Year (18+ mo)' },
      { id: '12mo',  label: '12-Month' },
      { id: 'other', label: 'Other' },
    ],
  };

  function buildDrillSales() {
    const all = scopedRep.sales || [];
    switch (drillKey) {
      case 'revenue':
        return all.slice().sort((a, b) => Number(b.contractValue || 0) - Number(a.contractValue || 0));
      case 'acv':
        return all.slice().sort((a, b) =>
          ((Number(b.initialPrice || 0)) + (Number(b.recurring || 0)) * 11) -
          ((Number(a.initialPrice || 0)) + (Number(a.recurring || 0)) * 11));
      case 'avgInitial':
        // Every sale contributes to the average; sort by initial so the
        // user sees the high-end pricing that's pulling the figure up.
        return all.slice().sort((a, b) => Number(b.initialPrice || 0) - Number(a.initialPrice || 0));
      case 'avgPest':
        // Same as Avg Init but drop Sentricon / German Roach / Interior
        // Flea so the drill matches the stat card's filtered formula.
        return all.filter(s => avgPestEligible(s))
          .sort((a, b) => Number(b.initialPrice || 0) - Number(a.initialPrice || 0));
      case 'myPct':
        // Multi-year = anything ≥18mo (includes 36/60mo). All Contracts =
        // 12mo + multi-year. Other surfaces sales that don't fit either
        // bucket — missing contract length, 6mo, 13–17mo, etc. — so the
        // numbers always reconcile with the headline Sales count.
        return all.filter(s => {
          const _b = myBucketOf(s);
          if (drillSub === '12mo')  return _b === 'twelve';
          if (drillSub === 'multi') return _b === 'multi';
          if (drillSub === 'other') return _b === null;
          return _b !== null;
        }).sort((a, b) => (b.dateSold || '').localeCompare(a.dateSold || ''));
      case 'autoPay':
        return all.filter(s => {
          const on = isAutoPayOn(s);
          if (drillSub === 'on')  return on;
          if (drillSub === 'off') return !on;
          return true;
        }).sort((a, b) => (b.dateSold || '').localeCompare(a.dateSold || ''));
      case 'audit': {
        // Opens on the accounts that are NOT passing (failed first, then still awaiting) — the ones to chase.
        const rank = { failed: 0, pending: 1, passed: 2 };
        return all.filter(s => { const b = auditBucketOf(s); return drillSub === 'all' ? true : drillSub ? b === drillSub : b !== 'passed'; })
          .sort((a, b) => (rank[auditBucketOf(a)] - rank[auditBucketOf(b)]) || (b.dateSold || '').localeCompare(a.dateSold || ''));
      }
      case 'soldSvc':
        // Sold/Serviced drill: the NOT-yet-serviced accounts (the gap), newest first — the ones to chase.
        return all.filter(s => !((Number(s.services) || 0) > 0 || !!s.servicedDate))
          .sort((a, b) => (b.dateSold || '').localeCompare(a.dateSold || ''));
      case 'cancels':
      case 'cancelPct':
        // Follows the leaderboard's ROR toggle: RORs show here when the
        // toggle is on; Sold-Not-Started / Combined rows never do. They
        // all live in the dataset for Cancel Analysis either way.
        return all.filter(_repCancelCounts)
          .sort((a, b) => (b.cancelDate || '').localeCompare(a.cancelDate || ''));
      case 'sales':
      default:
        return all.slice().sort((a, b) => (b.dateSold || '').localeCompare(a.dateSold || ''));
    }
  }

  function exportDrillCsv(drillSales) {
    if (drillSales.length === 0) return toast('Nothing to export', 'warn');
    const headers = ['customer','customer_id','subscription','sold_date','contract_months','initial','recurring_per_service','acv','auto_pay','status','cancel_date','cancel_reason','audit'];
    const lines = [headers.join(',')];
    drillSales.forEach(s => lines.push([
      csvEsc(s.customer || ''),
      csvEsc(s.customerId || ''),
      csvEsc(s.subscription || ''),
      csvEsc(s.dateSold || ''),
      s.contract || '',
      Number(s.initialPrice || 0).toFixed(2),
      (Number(s.recurring || 0) / 12).toFixed(2),   // per-service charge (the feed's ARV is charge × 12)
      Number(s.contractValue || 0).toFixed(2),
      csvEsc(s.autoPay || ''),
      csvEsc(s.status || ''),
      // Reactivated accounts: no live cancel — the old one is noted as history (same as the table).
      csvEsc((s.cancelDate || s.cancelReason) && _subAliveNow(s) === true ? '' : (s.cancelDate || '')),
      csvEsc((s.cancelDate || s.cancelReason) && _subAliveNow(s) === true ? 'Reactivated (earlier cancel' + (s.cancelDate ? ' ' + s.cancelDate : '') + (s.cancelReason ? ': ' + s.cancelReason : '') + ')' : (s.cancelReason || '')),
      auditBucketOf(s) === 'pending' ? 'awaiting' : auditBucketOf(s),
    ].join(',')));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const subTag = drillSub ? '-' + drillSub : '';
    const a = el('a', { href: url, download: `ridd-${rep.name.replace(/\s+/g, '-')}-${drillKey}${subTag}-${new Date().toISOString().slice(0,10)}.csv` });
    document.body.append(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    toast('Exported ' + drillSales.length + ' account' + (drillSales.length === 1 ? '' : 's'), 'success');
  }

  // ── Sub-renderers ───────────────────────────────────────────────────────
  function statsGrid() {
    // auto-fit grid: 9 tiles flow 3-up on phones and up to 9-up on wide
    // desktops without needing a grid-cols-9 utility in the static CSS.
    // 3 × 3 on phones, 5 + 4 on desktop (wider tiles, two rows — per Isaac); columns come from .rep-stats-grid in index.html.
    // 11 tiles since Audit % (Oct 8): 6 + 5 on desktop instead of 5 + 5 + a stray one; phones stay 3-up.
    let _wide = false; try { _wide = window.matchMedia('(min-width: 640px)').matches; } catch (e) { /* phones */ }
    const _maxLen = Math.max(0, ...scopedStats.map(x => String(x.value).length));
    const _valCls = _wide ? (_maxLen > 13 ? 'text-sm' : 'text-lg') : (_maxLen > 11 ? 'text-xs' : _maxLen > 7 ? 'text-sm' : 'text-lg');   // phones step down a size sooner ("$986 / 1" clipped)
    // Phone (per Isaac, Dec 12 2026, from the "Player card on a phone" mockups: the headline-then-rows layout, "I want
    // to make sure we still bring in all the same data"): revenue with its switch across the top, Subscriptions and
    // Audit % under it, then every other stat as a row, label left and value right, sub line kept. Same stats, same order.
    if (!_wide) { const byKey = (k) => scopedStats.find(x => x.key === k) || null, rev = byKey('revenue'), two = [byKey('sales'), byKey('audit')].filter(Boolean), used = new Set([rev].concat(two).filter(Boolean));
      const big = (stat, full) => el('div', { class: 'rounded-lg border p-3 text-center', 'data-pc-hero': stat.key || '', title: stat.title || '', style: Object.assign({ borderColor: 'var(--border)', background: 'var(--card-2)', minWidth: '0' }, full ? { gridColumn: 'span 2' } : {}) },
        el('div', { class: 'text-[9px] uppercase tracking-widest text-muted- font-semibold whitespace-nowrap' }, stat.label),
        el('div', { class: 'text-lg font-bold tabular-nums mt-1 whitespace-nowrap overflow-hidden', style: stat.color ? { color: stat.color } : {} }, stat.value),
        stat.sub ? el('div', { class: 'text-[9px] whitespace-nowrap overflow-hidden', style: { color: 'var(--text-subtle)' } }, stat.sub) : null);
      const row = (stat) => el('div', { 'data-pc-row': stat.key || stat.label, title: stat.title || '', style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px', padding: '9px 2px', borderTop: '1px solid var(--border)' } },
        el('span', { style: { fontSize: '12px', fontWeight: '600', color: 'var(--text-muted)' } }, stat.label),
        el('span', { style: { textAlign: 'right', flexShrink: '0' } }, el('span', { class: 'font-bold tabular-nums', style: { fontSize: '14px', color: stat.color || undefined } }, stat.value), stat.sub ? el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, stat.sub) : null));
      return el('div', { class: 'mb-5', 'data-pc-stats-ph': '1', 'data-tip-below': '1' },
        el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px', marginBottom: '6px' } }, rev ? big(rev, true) : null, ...two.map((x, i) => big(x, two.length === 1))),
        ...scopedStats.filter(x => !used.has(x)).map(row)); }
    return el('div', { class: 'grid gap-2 sm:gap-3 mb-5 rep-stats-grid', 'data-tip-below': '1', style: (_wide && scopedStats.length === 11) ? { gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' } : {} },
      ...[...scopedStats.filter(x => x.key === 'revenue'), ...scopedStats.filter(x => x.key !== 'revenue')].map(stat => {   // revenue first on desktop too (per Isaac, Dec 17 2026)
        // Not clickable any more (per Isaac, Oct 16): the Sales table under the card has every account and exports.
        return el('div', {
          class: 'rounded-lg border p-3 text-center',
          title: stat.title || '',
          // Phones (per Isaac, Oct 17): Revenue (with its New / Total / Renewal / Peak switch) takes the whole first row,
          // Sales drops to the next, so the rest fill even rows of three.
          style: Object.assign({ borderColor: 'var(--border)', background: 'var(--card-2)' }, (!_wide && stat.key === 'revenue' && (scopedStats.length - 1) % 3 === 0) ? { gridColumn: 'span 3' } : {}),
        },
          el('div', { class: 'text-[9px] uppercase tracking-widest text-muted- font-semibold whitespace-nowrap' }, stat.label),
          // Font scales down with value length so long figures (entity cards
          // pool big revenue + Production/Day pairs) never clip in the tile.
          el('div', {
            // Plex Mono is wide: 9 mono characters ("$1,091 / 2") overflowed a
            // 100px tile at text-lg (per Isaac) — step down sooner.
            // One size for every tile (per Isaac, Oct 15) — the longest value on the card picks it, so nothing clips.
            class: _valCls
              + ' font-bold tabular-nums mt-1 whitespace-nowrap overflow-hidden',
            style: stat.color ? { color: stat.color } : {},
          }, stat.value),
          // Every tile carries the sub line (blank when it has none) so both rows are the same height (per Isaac, Oct 14).
          el('div', { class: 'text-[9px] whitespace-nowrap overflow-hidden', style: { color: 'var(--text-subtle)' } }, stat.sub || '\u00a0'),
        );
      }),
    );
  }

  // ── Why accounts cancelled (per Isaac, Dec 17 2026, "option A"): the rep's attrition by cancellation reason, ranked.
  // Same accounts and dollars as the Attrition tile (cancelled $ in `_attrRevParts`), grouped by the cancel reason on the
  // sale. The card's date scope applies. No "controllable" tags yet: which reasons are the rep's to fix is Isaac's call.
  // Benchmark (per Isaac, Dec 17 2026, mockup option E): for each cancel reason, where this rep sits among the OTHER reps of
  // the SAME rep type (the page's department, never mixed), over the card's date range, on the same live attrition
  // definition. The number compared is a RATE: dollars lost to that reason / the rep's serviced dollars. Peers = active
  // reps with more than CXL_PEER_FLOOR of SERVICED revenue (the rate's own denominator, renewals included) in the range, at least CXL_PEER_MIN of them; reps see only their
  // own position (percent of reps, the middle half, the type's pooled average), never another rep's name or number.
  const CXL_PEER_FLOOR = 20000, CXL_PEER_MIN = 5;   // floor = SERVICED revenue in the range, everything counted (per Isaac, Dec 17 2026: "just count everything"); the rate's own denominator
  let _cxlPeerMemo = null;
  function cancelPeerStats() {
    try {
      const dept = state.indicatorDept;
      if (rep._entity || Array.isArray(rep._members)) return null;
      // Rep type: the page's department when it is one; on the All view (or a card opened from anywhere else) the type
      // the rep's own sales carry in the CRM, so a card never silently loses its benchmark (per Isaac, Dec 17 2026).
      const _kindOf = (x) => ['office_staff', 'technician', 'sales_rep'].find(k => typeof crmSellerIs === 'function' && crmSellerIs(k, x.repType)) || '';
      let want = '';
      if (!dept || dept === 'all') {
        const tally = {}; for (const x of (rep.sales || [])) { const k = _kindOf(x); if (k) tally[k] = (tally[k] || 0) + 1; }
        want = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0] || '';
        if (!want) return null;
      }
      const src = (typeof indicatorSales === 'function') ? indicatorSales() : null;
      if (!src) return null;
      const bounds = getCardScopeBounds(cardScope);
      const mk = dept + '|' + want + '|' + cardScope + '|' + (bounds ? +bounds.start + '-' + +bounds.end : '') + '|' + rep.name;
      if (_cxlPeerMemo && _cxlPeerMemo.src === src && _cxlPeerMemo.key === mk) return _cxlPeerMemo.out;
      const me = (typeof getCanonicalRepName === 'function') ? getCanonicalRepName(rep.name) : rep.name;
      const per = new Map();
      for (const x of src) {
        if (bounds) { const d = _parseIndicatorDay(x); if (!d || d < bounds.start || d > bounds.end) continue; }
        const nm = (typeof getCanonicalRepName === 'function') ? getCanonicalRepName(x.rep) : x.rep;
        if (!nm || nm === me) continue;
        if (want && _kindOf(x) !== want) continue;
        const p = _attrRevParts(x);
        let r = per.get(nm); if (!r) { r = { serv: 0, sold: 0, by: new Map() }; per.set(nm, r); }
        if (!(p.serv > 0)) continue;
        r.serv += p.serv;
        if (p.cxl > 0) {
          const raw = String(x.cancelReason || '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '') || 'Unspecified';
          const k = (typeof _normCancelReason === 'function' ? _normCancelReason(raw) : raw.toLowerCase()) || 'unspecified';
          r.by.set(k, (r.by.get(k) || 0) + p.cxl);
        }
      }
      const peers = [...per.entries()].filter(([nm, r]) => r.serv > CXL_PEER_FLOOR && (typeof isRepActive !== 'function' || isRepActive(nm))).map(([, r]) => r);
      const out = peers.length >= CXL_PEER_MIN ? { n: peers.length, peers, want } : { n: peers.length, peers: null, want };
      _cxlPeerMemo = { src, key: mk, out };
      return out;
    } catch (e) { return null; }
  }
  // One reason: the peers' rates sorted, the pooled average, and where `rate` falls.
  function cancelPeerPos(stats, k, rate) {
    const rates = stats.peers.map(r => (r.by.get(k) || 0) / r.serv).sort((a, b) => a - b);
    const q = (f) => rates[Math.min(rates.length - 1, Math.max(0, Math.round((rates.length - 1) * f)))];
    // Average rep = the mean of the reps' RATES (per Isaac, Dec 17 2026: "based on the %, not the total amount"), so a rep who
    // services a lot of dollars no longer pulls the average toward their own rate.
    const pool = rates.reduce((t, v) => t + v, 0) / (rates.length || 1);
    const lower = rates.filter(v => v < rate - 1e-12).length / rates.length, higher = rates.filter(v => v > rate + 1e-12).length / rates.length;
    const max = Math.max(q(0.95), rate, pool, 1e-9) * 1.08;
    return { p25: q(0.25), p75: q(0.75), pool, lower, higher, max, worse: rate > q(0.5) };
  }
  function cancelReasonsBlock() {
    try {
      let serv = 0, lost = 0; const by = new Map();
      for (const x of (scopedRep.sales || [])) {
        const p = _attrRevParts(x); serv += p.serv;
        if (!(p.cxl > 0)) continue;
        lost += p.cxl;
        const raw = String(x.cancelReason || '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '') || 'Unspecified';
        const k = (typeof _normCancelReason === 'function' ? _normCancelReason(raw) : raw.toLowerCase()) || 'unspecified';
        const g = by.get(k) || { label: raw, amt: 0, n: 0 };
        g.amt += p.cxl; g.n += 1; by.set(k, g);
      }
      if (!(lost > 0)) return null;
      const all = [...by.entries()].map(([k, g]) => Object.assign(g, { k })).sort((a, b) => b.amt - a.amt);
      const _peerStats = cancelPeerStats();
      const shown = _cxlMore ? all : all.slice(0, 6), hiddenN = all.length - 6;   // the rest sit behind a "more" button (per Isaac, Dec 17 2026)
      const k1 = (v) => v >= 1000 ? '$' + (v / 1000).toFixed(1) + 'k' : fmt.usd0(v);
      return el('div', { class: 'mb-5', style: { border: '1px solid var(--border)', background: 'var(--card-2)', padding: '12px 14px' } },
        el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' } },
          el('span', { style: { fontSize: '10px', fontWeight: '800', letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--text)' } }, 'Why accounts cancelled'),
          el('span', { style: { fontSize: '10px', color: 'var(--text-muted)' } }, ((CARD_SCOPE_PRESETS.find(p => p.id === cardScope) || {}).label || ''))),
        el('div', { style: { margin: '6px 0 2px', display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' } },
          el('span', { class: 'tabular-nums', style: { fontSize: '24px', fontWeight: '800' } }, serv > 0 ? (lost / serv * 100).toFixed(1) + '%' : '\u2014'),
          el('span', { style: { fontSize: '11px', color: 'var(--text-muted)' } }, 'attrition \u00b7 ' + k1(lost) + ' of ' + k1(serv))),
        ...shown.map(g => el('div', { style: { margin: '9px 0 0' }, title: g.n + ' account' + (g.n === 1 ? '' : 's') + ' \u00b7 ' + fmt.usd0(g.amt) + ' \u00b7 ' + Math.round(g.amt / lost * 100) + '% of this rep\u2019s cancellations' },
          el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '12px' } },
            el('b', { style: { fontWeight: '700', minWidth: '0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, g.label),
            el('span', { class: 'tabular-nums', style: { whiteSpace: 'nowrap' } }, (serv > 0 ? (g.amt / serv * 100).toFixed(1) : '0.0') + '% \u00b7 ' + k1(g.amt))),
          el('div', { style: { height: '14px', background: 'var(--border)', marginTop: '3px' } },
            el('div', { style: { height: '100%', width: Math.max(2, Math.round(g.amt / lost * 100)) + '%', background: 'var(--accent)' } })),
          (_peerStats && _peerStats.peers && serv > 0) ? (() => {
            const rate = g.amt / serv, P = cancelPeerPos(_peerStats, g.k, rate), pos = (v) => Math.min(100, Math.max(0, v / P.max * 100)) + '%';
            const who = (_peerStats.want === 'sales_rep' || (!_peerStats.want && state.indicatorDept === 'd2d')) ? 'Sales Reps' : (_peerStats.want === 'office_staff' || (!_peerStats.want && state.indicatorDept === 'office')) ? 'Office Staff reps' : (_peerStats.want === 'technician' || (!_peerStats.want && state.indicatorDept === 'techs')) ? 'technicians' : 'reps';
            const txt = P.worse ? 'worse than ' + Math.round(P.lower * 100) + '% of reps' : 'better than ' + Math.round(P.higher * 100) + '% of reps';
            const pc = (v) => (v * 100).toFixed(1) + '%';
            // Hover / tap box (per Isaac, Dec 17 2026, mockup option B): verdict, then You / Average / Middle half.
            const node = el('div', { style: { marginTop: '5px', cursor: 'help' } },
              el('div', { style: { fontSize: '10px', fontWeight: '800', color: P.worse ? 'var(--accent)' : 'var(--sage)', textAlign: 'right' } }, txt),
              el('div', { style: { position: 'relative', height: '18px' } },
                el('div', { style: { position: 'absolute', left: '0', right: '0', top: '8px', height: '2px', background: 'var(--border)' } }),
                el('div', { style: { position: 'absolute', top: '5px', height: '8px', left: pos(P.p25), width: 'calc(' + pos(P.p75) + ' - ' + pos(P.p25) + ')', background: 'var(--card)', border: '1px solid var(--border-2)' } }),
                el('div', { style: { position: 'absolute', top: '2px', bottom: '2px', width: '2px', left: pos(P.pool), background: 'var(--text)' } }),
                el('div', { style: { position: 'absolute', top: '2px', width: '14px', height: '14px', left: pos(rate), marginLeft: '-7px', borderRadius: '50%', background: 'var(--accent)', border: '2px solid var(--card-2)', boxSizing: 'border-box' } })));
            attachExplainer(node, { title: txt.charAt(0).toUpperCase() + txt.slice(1).replace(/of reps$/, 'of ' + who), desc: ['You: ' + pc(rate), 'Average rep: ' + pc(P.pool), 'Most reps (middle half): ' + pc(P.p25) + ' \u2013 ' + pc(P.p75)] });
            return node;
          })() : null)),
        (_peerStats && !_peerStats.peers) ? el('div', { style: { marginTop: '10px', fontSize: '10px', color: 'var(--text-muted)' } },
          'Rep comparison needs ' + CXL_PEER_MIN + ' other reps of your type with more than ' + fmt.usd0(CXL_PEER_FLOOR) + ' of serviced revenue in this range \u00b7 ' + _peerStats.n + ' so far') : null,
        (_peerStats && _peerStats.peers) ? el('div', { style: { marginTop: '10px', fontSize: '10px', color: 'var(--text-muted)' } },
          'Strip: you (dot) vs ' + _peerStats.n + ' other ' + (_peerStats.want === 'sales_rep' || (!_peerStats.want && state.indicatorDept === 'd2d') ? 'Sales Reps' : _peerStats.want === 'office_staff' || (!_peerStats.want && state.indicatorDept === 'office') ? 'Office Staff reps' : _peerStats.want === 'technician' || (!_peerStats.want && state.indicatorDept === 'techs') ? 'technicians' : 'reps') + ' who each have over ' + fmt.usd0(CXL_PEER_FLOOR) + ' of serviced revenue in this range \u00b7 shaded = the middle half \u00b7 black line = the average \u00b7 further left is fewer losses') : null,
        hiddenN > 0 ? el('button', { type: 'button', onclick: (e) => { e.stopPropagation(); _cxlMore = !_cxlMore; renderBody(); },
          style: { marginTop: '10px', width: '100%', border: '1px solid var(--border-2)', background: 'transparent', color: 'var(--text)', fontSize: '11px', fontWeight: '800', padding: '5px 0', cursor: 'pointer' } },
          _cxlMore ? 'Show fewer' : hiddenN + ' more reason' + (hiddenN === 1 ? '' : 's') + ' \u203a') : null);
    } catch (e) { console.warn('[ridd] cancel reasons block skipped', e); return null; }
  }

  // ── Selling-days calendar ────────────────────────────────────────────────
  // A real month calendar, defaulting to the CURRENT month, with ‹ › arrows.
  // Each day is shaded by accounts sold that day (tooltip: count + revenue),
  // so "Days w/ a Sale" is verifiable at a glance. Bounded to the dataset's
  // 3-year window; can't navigate into the future.
  let _calY = new Date().getFullYear();
  let _calM = new Date().getMonth();
  let _acctSort = { key: 'sold', dir: 'desc' };   // accounts-table sort (click headers)
  let _calMode = 'calendar';          // 'calendar' | 'clock' — one card, two views
  let _calDrillIso = null;            // tapped day → inline account list
  let _cxlMore = false;               // Why accounts cancelled: show every reason, not just the top six
  const _isPhoneCard = () => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } };
  const _whenToggle = () => el('div', { class: 'inline-flex rounded-lg border overflow-hidden shrink-0', style: { borderColor: 'var(--border-2)' } },
    // Phones (per Isaac, Oct 17): shorter labels so the switch fits top-right beside the month.
    ...(_isPhoneCard() ? [['calendar', 'Calendar'], ['clock', 'Time']] : [['calendar', 'Calendar'], ['clock', 'Time of day']]).map(([m, label]) => el('button', {
      class: (_isPhoneCard() ? 'px-1.5' : 'px-2.5') + ' py-1 text-[10px] font-bold transition cursor-pointer whitespace-nowrap',
      style: _calMode === m ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)', background: 'var(--card)' },
      onclick: () => { if (_calMode !== m) { _calMode = m; _calDrillIso = null; renderBody(); } },
    }, label)));
  function sellDaysCalendarBlock() {
    try {
      const byDay = new Map();   // iso → { n, rev }
      for (const sale of (scopedRep.sales || [])) {
        const iso = (typeof dateSoldToIso === 'function') ? dateSoldToIso(sale.dateSold) : '';
        if (!iso) continue;
        const rec = byDay.get(iso) || { n: 0, rev: 0 };
        rec.n += 1; rec.rev += Number(sale.contractValue) || 0;
        byDay.set(iso, rec);
      }
      const now = new Date(); now.setHours(0, 0, 0, 0);
      const minY = now.getFullYear() - 2;
      const atMin = _calY === minY && _calM === 0;
      const atMax = _calY === now.getFullYear() && _calM === now.getMonth();
      const nav = (dir) => {
        let m = _calM + dir, y = _calY;
        if (m < 0) { m = 11; y--; }
        if (m > 11) { m = 0; y++; }
        if (y < minY || (y === now.getFullYear() && m > now.getMonth()) || y > now.getFullYear()) return;
        _calY = y; _calM = m; renderBody();
      };
      const first = new Date(_calY, _calM, 1);
      const daysInMonth = new Date(_calY, _calM + 1, 0).getDate();
      // month stats + shade scale relative to the rep's best day THIS month
      let monthDays = 0, monthAccts = 0, monthRev = 0, maxN = 1;
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = _calY + '-' + String(_calM + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        const rec = byDay.get(iso);
        if (rec) { monthDays++; monthAccts += rec.n; monthRev += rec.rev; if (rec.n > maxN) maxN = rec.n; }
      }
      const shade = (n) => 'rgba(223,100,58,' + Math.min(1, 0.3 + 0.7 * (n / maxN)).toFixed(2) + ')';
      const arrow = (dir, disabled) => el('button', {
        class: 'rounded-lg border font-bold cursor-pointer transition hover:brightness-95',
        style: { width: '26px', height: '26px', lineHeight: '1', borderColor: 'var(--border-2)',
                 color: disabled ? 'var(--text-subtle)' : 'var(--text)', opacity: disabled ? '.4' : '1',
                 cursor: disabled ? 'default' : 'pointer', background: 'var(--card)' },
        onclick: () => { if (!disabled) nav(dir); },
      }, dir < 0 ? '‹' : '›');
      const cells = [];
      for (let i = 0; i < first.getDay(); i++) cells.push(el('div', {}));   // leading blanks
      for (let d = 1; d <= daysInMonth; d++) {
        const day = new Date(_calY, _calM, d);
        const iso = _calY + '-' + String(_calM + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        const rec = byDay.get(iso);
        const future = day > now;
        const isToday = day.getTime() === now.getTime();
        const selected = _calDrillIso === iso;
        cells.push(el('div', {
          class: 'flex items-center justify-center tabular-nums' + (rec ? ' font-bold' : ''),
          title: day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
            + (rec ? ' — ' + rec.n + ' account' + (rec.n === 1 ? '' : 's') + ' · $' + Math.round(rec.rev).toLocaleString() + ' · tap for the accounts' : (future ? '' : ' — no sale')),
          onclick: rec ? (() => { _calDrillIso = selected ? null : iso; renderBody(); }) : undefined,
          style: {
            height: 'clamp(30px, 7vw, 40px)', borderRadius: '0', fontSize: '12px',
            background: rec ? shade(rec.n) : 'var(--card)',
            color: rec ? '#3A1D12' : (future ? 'var(--text-subtle)' : 'var(--text-muted)'),
            border: selected ? '2px solid var(--text)' : (isToday ? '2px solid var(--accent)' : '1px solid var(--border)'),
            opacity: future ? '.45' : '1',
            cursor: rec ? 'pointer' : 'default',
          },
        }, String(d)));
      }
      return el('div', { class: 'rounded-lg border p-4 mb-5', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
        // Toggle pinned top-right beside the month nav (it used to wrap
        // under the stats line on mobile); the month stats get their own
        // line below.
        el('div', { class: 'flex items-center justify-between gap-2 mb-1.5', style: { flexWrap: _isPhoneCard() ? 'nowrap' : 'wrap' } },
          el('div', { class: 'flex items-center gap-1.5 min-w-0' },
            arrow(-1, atMin),
            el('div', { class: 'font-bold whitespace-nowrap', style: { minWidth: _isPhoneCard() ? '0' : '110px', textAlign: 'center', fontSize: _isPhoneCard() ? '13px' : '14px' } },
              first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })),
            arrow(1, atMax)),
          _whenToggle()),
        el('div', { class: 'text-[11px] font-bold mb-2.5' },
          monthDays + ' day' + (monthDays === 1 ? '' : 's') + ' w/ a sale',
          el('span', { class: 'font-normal', style: { color: 'var(--text-muted)' } },
            monthAccts ? ' · ' + monthAccts + ' accts · $' + Math.round(monthRev).toLocaleString() : '')),
        el('div', { class: 'grid grid-cols-7 gap-1' },
          ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => el('div', { class: 'text-[9px] text-muted- font-semibold text-center' }, d)),
          ...cells),
        // Tapped day → the receipts: every account sold that day.
        _calDrillIso && (() => {
          const daySales = (scopedRep.sales || []).filter(x =>
            (typeof dateSoldToIso === 'function' ? dateSoldToIso(x.dateSold) : '') === _calDrillIso)
            .sort((a, b) => (Number(b.contractValue) || 0) - (Number(a.contractValue) || 0));
          if (!daySales.length) return null;
          const dTitle = new Date(_calDrillIso + 'T00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
          return el('div', { class: 'mt-3 pt-3 border-t', style: { borderColor: 'var(--border)' } },
            el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mb-1.5', style: { color: 'var(--text-muted)' } },
              dTitle + ' — ' + daySales.length + ' account' + (daySales.length === 1 ? '' : 's')),
            ...daySales.map(x => {
              // Audit chip: Passed / No Audit → green, Failed → red, else Pending.
              const _fl = x.customerFlags || '';
              const _audit = SC_FAIL_RE.test(_fl) ? ['Failed', '#DC2626', 'rgba(220,38,38,.12)']
                : SC_PASS_RE.test(_fl) ? ['Passed', '#DF643A', 'rgba(223,100,58,.18)']
                : SC_NOAUDIT_RE.test(_fl) ? ['No Audit', '#DF643A', 'rgba(223,100,58,.14)']
                : ['Pending', '#A9441F', 'rgba(223,100,58,.14)'];
              const _ct = Number(x.contract) || 0;
              const _init = Number(x.initialPrice) || 0;
              return el('div', { class: 'flex items-center justify-between gap-2 text-[11px] py-1.5 border-b', style: { borderColor: 'var(--border)' } },
                el('div', { class: 'min-w-0 flex-1' },
                  el('div', { class: 'truncate' }, (x.customer || '—') + (x.customerId ? ' ' : ''),
                    x.customerId ? el('span', { class: 'tabular-nums', style: { color: 'var(--text-subtle)' } }, '#' + x.customerId) : null),
                  el('div', { class: 'truncate text-[10px]', style: { color: 'var(--text-muted)' } }, x.subscription || '')),
                el('div', { class: 'flex items-center gap-2 shrink-0 tabular-nums' },
                  el('span', { class: 'text-[10px]', style: { color: 'var(--text-muted)' }, title: 'Contract length' }, _ct ? _ct + ' mo' : '—'),
                  el('span', { class: 'text-[10px]', style: { color: 'var(--text-muted)' }, title: 'Initial service price' }, _init ? fmt.usd0(_init) + ' init' : '—'),
                  el('span', {
                    class: 'text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full',
                    style: { color: _audit[1], background: _audit[2] },
                    title: 'Audit status' + (x.customerFlags ? ' · flags: ' + x.customerFlags : ''),
                  }, 'Audit · ' + _audit[0]),
                  // Account status beside it (per Isaac, Oct 13) so audit and account state read separately.
                  x.status ? el('span', { class: 'text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full', title: 'Account status in FieldRoutes',
                    style: /cancel|inactive|frozen/i.test(String(x.status)) ? { color: '#DC2626', background: 'rgba(220,38,38,.12)' } : { color: 'var(--text-muted)', background: 'var(--card-2)' } }, String(x.status)) : null,
                  el('span', { class: 'font-bold' }, fmt.usd0(x.contractValue))));
            }));
        })());
    } catch (e) { console.warn('[ridd] sell-days calendar failed', e); return el('div', {}); }
  }

  function recordCard(label, rec, formatLabel, rank, recordKey) {
    const isOpen = recordsLeaderKey === recordKey;
    const rankBadge = rank
      ? el('button', {
          class: 'text-[10px] tabular-nums font-bold px-1.5 py-0.5 rounded shrink-0 transition hover:brightness-95 cursor-pointer',
          style: isOpen
            ? { background: 'var(--accent)', color: 'var(--accent-text)', boxShadow: '0 0 0 2px var(--accent)' }
            : (rank.rank === 1
              ? { background: 'var(--accent)', color: 'var(--accent-text)' }
              : { background: 'var(--card)', color: 'var(--text-muted)', border: '1px solid var(--border)' }),
          title: 'Click to see the leaderboard for this record',
          onclick: () => { recordsLeaderKey = isOpen ? null : recordKey; renderBody(); },
        }, '#' + rank.rank + ' of ' + rank.total)
      : null;
    if (!rec || rec.revenue === 0) {
      return el('div', { class: 'rounded-lg border p-3', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
        el('div', { class: 'flex items-start justify-between gap-2 rec-head' },
          el('div', { class: 'text-[9px] uppercase tracking-widest text-muted- font-semibold' }, label),
          rankBadge),
        el('div', { class: 'text-base font-bold tabular-nums mt-1 text-muted-' }, '—'),
      );
    }
    return el('div', { class: 'rounded-lg border p-3', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
      // Desktop: label left, rank badge top-right. Phones: badge drops under the label (side by side bled out of the box — per Isaac).
      el('div', { class: 'flex items-start justify-between gap-2 rec-head' },
        el('div', { class: 'text-[9px] uppercase tracking-widest text-muted- font-semibold' }, label),
        rankBadge),
      el('div', { class: 'text-lg font-bold tabular-nums mt-1' }, fmt.usd0(rec.revenue)),
      el('div', { class: 'text-[10px] text-muted- mt-0.5' },
        rec.count + ' sale' + (rec.count === 1 ? '' : 's') + ' · ' + formatLabel(rec),
      ),
    );
  }

  function rankFor(key) {
    if (scopedAllRepRecords.length < 2) return null;
    const valid = scopedAllRepRecords.filter(x => (x.recs[key]?.revenue || 0) > 0);
    valid.sort((a, b) => b.recs[key].revenue - a.recs[key].revenue);
    const idx = valid.findIndex(x => x.name === rep.name);
    return idx >= 0 ? { rank: idx + 1, total: valid.length } : null;
  }

  function recordsStrip() {
    const recs = computeIndicatorRecords(scopedRep);
    return el('div', { class: 'mb-5' },
      el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-2' }, 'Records'),
      el('div', { class: 'grid grid-cols-3 gap-3' },
        recordCard('Best Day',   recs.bestDay,   r => r.date,                    rankFor('bestDay'),   'bestDay'),
        // Just the date, in Best Day's M/D/YYYY (per Isaac, Oct 18) — no 'Week of', no ISO.
        recordCard('Best Week',  recs.bestWeek,  r => _isoToMdy(r.weekStart),     rankFor('bestWeek'),  'bestWeek'),
        recordCard('Best Month', recs.bestMonth, r => {
          const [y, m] = r.month.split('-');
          return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        }, rankFor('bestMonth'), 'bestMonth'),
      ),
      recordsLeaderboardBlock(),
    );
  }

  // Render the full account list for an expanded leaderboard row. Pulls
  // every CSV-derived field so the user can investigate why each account
  // is active vs cancelled (cancel date, cancel reason, autopay, etc.).
  function accountsTable(sales, opts) {
    return _indAccountsTable(sales, _acctSort, (st) => { _acctSort = st; renderBody(); }, opts);
  }

  // '2026-10-04' → '10/4/2026' (Best Day's format).
  function _isoToMdy(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? Number(m[2]) + '/' + Number(m[3]) + '/' + m[1] : String(iso || ''); }
  function recordsLeaderboardBlock() {
    if (!recordsLeaderKey || scopedAllRepRecords.length === 0) return null;
    const labelMap = { bestDay: 'Best Day', bestWeek: 'Best Week', bestMonth: 'Best Month' };
    const subLabel = (r) => {
      if (recordsLeaderKey === 'bestDay')   return r.date;
      if (recordsLeaderKey === 'bestWeek')  return _isoToMdy(r.weekStart);
      if (recordsLeaderKey === 'bestMonth') {
        const [y, m] = r.month.split('-');
        return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      }
    };
    const sorted = scopedAllRepRecords
      .filter(x => (x.recs[recordsLeaderKey]?.revenue || 0) > 0)
      .map(x => ({ name: x.name, rec: x.recs[recordsLeaderKey] }))
      .sort((a, b) => b.rec.revenue - a.rec.revenue);
    return el('div', {
      class: 'rounded-lg border mt-3',
      style: { borderColor: 'var(--accent)', background: 'rgba(223,100,58,.04)' },
    },
      el('div', { class: 'flex items-center justify-between px-4 py-2.5 border-b', style: { borderColor: 'var(--border)' } },
        el('div', {},
          el('div', { class: 'text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--accent)' } }, labelMap[recordsLeaderKey] + ' · Leaderboard'),
          el('div', { class: 'text-[10px] text-muted- mt-0.5' }, sorted.length + ' rep' + (sorted.length === 1 ? '' : 's') + ' with a record'),
        ),
        el('button', {
          class: 'text-xs text-muted- hover:text-default',
          onclick: () => { recordsLeaderKey = null; renderBody(); },
        }, '✕'),
      ),
      el('div', { class: 'scroll-x', style: { maxHeight: '320px', overflowY: 'auto' } },
        el('table', { class: 'w-full text-[11px]' },
          el('thead', {
            class: 'text-[9px] uppercase tracking-wider text-muted-',
            style: { position: 'sticky', top: '0', background: 'var(--card)', zIndex: 1 },
          },
            el('tr', {},
              el('th', { class: 'text-left pl-4 pr-2 py-2 w-10' }, '#'),
              el('th', { class: 'text-left px-2 py-2' }, 'Rep'),
              el('th', { class: 'text-right px-2 py-2' }, 'Revenue'),
              el('th', { class: 'text-right px-2 py-2' }, 'Sales'),
              el('th', { class: 'text-right px-2 py-2' }, 'Recurring ACV'),
              el('th', { class: 'text-right px-2 py-2', title: 'Multi-year (≥18mo) / (12mo + multi-year)' }, 'Multi-Year %'),
              el('th', { class: 'text-right px-2 py-2', title: 'Avg initial price excluding Sentricon / German Roach / Interior Flea' }, 'Avg Pest Init'),
              el('th', { class: 'text-right px-2 py-2', title: 'Avg initial price across all sales' }, 'Avg Init'),
              el('th', { class: 'text-right px-2 py-2', title: 'Cancelled sales / sales in this period' }, 'Cncl %'),
              el('th', { class: 'text-left pl-2 pr-4 py-2' }, recordsLeaderKey === 'bestDay' ? 'Date' : recordsLeaderKey === 'bestWeek' ? 'Week' : 'Month'),
            ),
          ),
          el('tbody', {},
            ...sorted.flatMap((row, i) => {
              const isMe = row.name === rep.name;
              const isExpanded = recordsLeaderExpanded === row.name;
              const r = row.rec;
              // PRIVACY: same gate as the player card — admin: anyone,
              // self: always, Rep - Partner: their own team's reps.
              const canExpand = canViewRepDetails(row.name, row.team);
              const tr = el('tr', {
                class: 'border-t border- transition' + (isMe ? ' js-leader-current' : '') + (canExpand ? ' cursor-pointer hover:brightness-95' : ''),
                style: isExpanded
                  ? { background: 'rgba(223,100,58,.10)', fontWeight: isMe ? '600' : '500' }
                  : (isMe ? { background: 'rgba(223,100,58,.18)', fontWeight: '600' } : {}),
                onclick: canExpand ? (() => { recordsLeaderExpanded = isExpanded ? null : row.name; renderBody(); }) : undefined,
              },
                el('td', { class: 'pl-4 pr-2 py-2 font-bold tabular-nums', style: i === 0 ? { color: 'var(--accent)' } : {} }, '#' + (i + 1)),
                el('td', { class: 'px-2 py-2 whitespace-nowrap' },
                  el('span', { class: 'inline-block w-3 text-muted- mr-1', style: { transition: 'transform .15s ease', transform: isExpanded ? 'rotate(90deg)' : 'none', display: 'inline-block' } }, canExpand ? '▸' : ''),
                  row.name + (isMe ? '  (this rep)' : ''),
                ),
                el('td', { class: 'px-2 py-2 text-right tabular-nums font-semibold' }, fmt.usd0(r.revenue)),
                el('td', { class: 'px-2 py-2 text-right tabular-nums text-muted-' }, r.count),
                el('td', { class: 'px-2 py-2 text-right tabular-nums' }, fmt.usd0(r.acv)),
                el('td', { class: 'px-2 py-2 text-right tabular-nums' }, (r.myPct * 100).toFixed(1) + '%'),
                el('td', { class: 'px-2 py-2 text-right tabular-nums' }, r.avgPest > 0 ? fmt.usd0(r.avgPest) : '—'),
                el('td', { class: 'px-2 py-2 text-right tabular-nums' }, r.avgInitial > 0 ? fmt.usd0(r.avgInitial) : '—'),
                el('td', {
                  class: 'px-2 py-2 text-right tabular-nums',
                  style: r.cancelPct > 0.1 ? { color: '#DC2626', fontWeight: '600' } : {},
                }, r.cancelPct > 0 ? (r.cancelPct * 100).toFixed(1) + '%' : '—'),
                el('td', { class: 'pl-2 pr-4 py-2 text-muted- tabular-nums whitespace-nowrap' }, subLabel(r)),
              );
              if (!isExpanded) return [tr];
              const periodLabel = recordsLeaderKey === 'bestDay' ? 'day' : recordsLeaderKey === 'bestWeek' ? 'week' : 'month';
              const subRow = el('tr', { class: 'border-t border-' },
                el('td', { class: 'p-0', colspan: 10 },
                  el('div', { class: 'p-3', style: { background: 'var(--card-2)' } },
                    el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-2' },
                      r.sales.length + ' account' + (r.sales.length === 1 ? '' : 's') + ' from ' + row.name + "'s best " + periodLabel + ' · ' + subLabel(r),
                    ),
                    accountsTable(r.sales),
                  ),
                ),
              );
              return [tr, subRow];
            }),
          ),
        ),
      ),
    );
  }

  // ── Chart drill popup — tap any bar / label / heatmap cell to see the
  // actual accounts behind that number (stacks above the player card).
  const openChartDrill = (title, list) => {
    if (!list || !list.length) return;
    const ov = el('div', { class: 'modal-overlay' });
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
    const rev = list.reduce((a, x) => a + (Number(x.contractValue) || 0), 0);
    ov.append(el('div', { class: 'card w-full max-w-3xl my-8 flex flex-col overflow-hidden', style: { maxHeight: 'calc(100vh - 64px)' } },
      el('div', { class: 'px-5 py-3 flex items-start justify-between gap-3 border-b', style: { borderColor: 'var(--border)' } },
        el('div', {},
          el('div', { class: 'text-sm font-bold' }, title),
          el('div', { class: 'text-[11px] text-muted- mt-0.5 tabular-nums' },
            list.length + ' account' + (list.length === 1 ? '' : 's') + ' · ' + fmt.usd0(rev))),
        el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { lineHeight: '1' }, onclick: () => ov.remove() }, '×')),
      el('div', { class: 'overflow-auto' },
        accountsTable(list.slice().sort((a, b) => (b.dateSold || '').localeCompare(a.dateSold || ''))))));
    document.body.append(ov);
  };
  const _salesInWeek = (weekStart) => (scopedRep.sales || []).filter(x => {
    const d = _parseIndicatorDay(x); if (!d) return false;
    const ws = new Date(d); ws.setDate(ws.getDate() - ws.getDay());
    return ws.toISOString().slice(0, 10) === weekStart;
  });
  const _salesOnDow = (dow) => (scopedRep.sales || []).filter(x => { const d = _parseIndicatorDay(x); return d && d.getDay() === dow; });
  const _salesAtHour = (h) => (scopedRep.sales || []).filter(x => { const t = _parseIndicatorTime(x); return t && t.hour === h; });
  const _salesDowHour = (dow, h) => (scopedRep.sales || []).filter(x => {
    const d = _parseIndicatorDay(x); const t = _parseIndicatorTime(x);
    return d && t && d.getDay() === dow && t.hour === h;
  });

  function trendsBlock() {
    const tr = computeIndicatorTrends(scopedRep, _trendWkOff);
    const maxWeek = Math.max(1, ...tr.weeks12.map(w => w.revenue));
    const maxDow  = Math.max(1, ...tr.dow);
    const maxSub  = Math.max(1, ...tr.topSubs.map(s => s.count));
    const dowLabels = ['S','M','T','W','T','F','S'];
    const accent = 'var(--accent)';
    // Compact cash label under each bar: $850 / $4.5K / $45K
    const cash = (v) => v <= 0 ? '' : v >= 1000000 ? '$' + (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'M'
      : v >= 100000 ? '$' + Math.round(v / 1000) + 'K'
      : v >= 1000 ? '$' + (v / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : '$' + Math.round(v);
    // ‹ › page the window in 12-week steps; ‹ disables at the oldest data,
    // › disables back at the live window.
    const wkArrow = (glyph, disabled, onclick) => el('button', {
      class: 'w-6 h-6 rounded-full border flex items-center justify-center text-xs font-bold transition' + (disabled ? '' : ' hover:brightness-95 cursor-pointer'),
      style: { borderColor: 'var(--border-2)', color: disabled ? 'var(--text-subtle)' : 'var(--text)', opacity: disabled ? .45 : 1 },
      disabled, onclick: disabled ? undefined : onclick,
    }, glyph);

    return el('div', { class: 'grid grid-cols-1 md:grid-cols-2 gap-4 mb-5' },
      // Weekly trend (12 weeks, revenue bars, pageable)
      el('div', { class: 'rounded-lg border p-4', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
        // One row on phones too (per Isaac, Oct 17): shorter title + M/D dates so the arrows fit beside it.
        el('div', { class: 'flex items-center justify-between gap-2 mb-3', style: { flexWrap: _isPhoneCard() ? 'nowrap' : 'wrap' } },
          el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold whitespace-nowrap' },
            _trendWkOff === 0 && !_isPhoneCard() ? 'Last 12 Weeks · Revenue' : '12 Weeks · Revenue'),
          el('div', { class: 'flex items-center gap-1.5 shrink-0' },
            wkArrow('‹', !tr.weeksHasOlder, () => { _trendWkOff++; renderBody(); }),
            el('div', { class: 'text-[10px] text-muted- tabular-nums whitespace-nowrap' }, tr.weeks12.length === 0 ? '' : (() => { const f = (iso) => _isPhoneCard() ? Number(iso.slice(5, 7)) + '/' + Number(iso.slice(8, 10)) : iso; return f(tr.weeks12[0].weekStart) + ' → ' + f(tr.weeks12[tr.weeks12.length - 1].weekStart); })()),
            wkArrow('›', _trendWkOff === 0, () => { _trendWkOff--; renderBody(); }),
          ),
        ),
        tr.weeks12.length === 0
          ? el('div', { class: 'text-xs text-muted- italic py-6 text-center' }, 'No date-stamped sales yet.')
          : el('div', {},
              el('div', { class: 'flex items-end gap-1', style: { height: '90px' } },
                ...tr.weeks12.map(w => {
                  const h = Math.max(2, Math.round((w.revenue / maxWeek) * 90));
                  const bar = el('div', {
                    class: 'flex-1 rounded-t transition ' + (w.count > 0 ? 'cursor-pointer' : ''),
                    style: { height: h + 'px', background: w.revenue > 0 ? accent : 'var(--border)', opacity: w.revenue > 0 ? 1 : 0.5 },
                    onclick: w.count > 0 ? () => openChartDrill('Week of ' + w.weekStart, _salesInWeek(w.weekStart)) : undefined,
                  });
                  attachTooltip(bar, {
                    title: w.revenue > 0 ? fmt.usd0(w.revenue) : 'No sales',
                    desc: 'Week of ' + w.weekStart + (w.count > 0 ? ' · ' + w.count + ' sale' + (w.count === 1 ? '' : 's') : ''),
                  });
                  return bar;
                }),
              ),
              // Revenue figure under every bar, compact ($4.5K) so 12 fit.
              el('div', { class: 'flex gap-1 mt-1' },
                // Phones: 12 labels share ~330px, so drop the decimal ($25K) and let a cell clip rather than push past the card (per Isaac).
                ...tr.weeks12.map(w => el('div', {
                  class: 'flex-1 text-center tabular-nums font-semibold min-w-0 overflow-hidden' + (w.count > 0 ? ' cursor-pointer' : ''),
                  style: { fontSize: '8px', color: w.revenue > 0 ? 'var(--text-muted)' : 'var(--text-subtle)' },
                  title: fmt.usd0(w.revenue),
                  onclick: w.count > 0 ? () => openChartDrill('Week of ' + w.weekStart, _salesInWeek(w.weekStart)) : undefined,
                }, ((() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })() ? String(cash(w.revenue) || '').replace(/\.\d(?=[KM])/, '') : cash(w.revenue)) || '\u00b7')),
              ),
            ),
      ),
      // Day of week distribution — bars share a baseline (separate bar +
      // label zones) so a tall Mon doesn't overflow above a short Sun.
      el('div', { class: 'rounded-lg border p-4', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
        el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-3' }, 'By Day of Week · Sales Count'),
        tr.dow.every(c => c === 0)
          ? el('div', { class: 'text-xs text-muted- italic py-6 text-center' }, 'No date-stamped sales yet.')
          : el('div', {},
              el('div', { class: 'flex items-end gap-2', style: { height: '70px' } },
                ...tr.dow.map((c, i) => {
                  const dayName = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][i];
                  const bar = el('div', {
                    class: 'flex-1 rounded-t transition ' + (c > 0 ? 'cursor-pointer' : ''),
                    style: {
                      height: Math.max(2, Math.round((c / maxDow) * 70)) + 'px',
                      background: c > 0 ? accent : 'var(--border)',
                      opacity: c > 0 ? 1 : 0.4,
                    },
                    onclick: c > 0 ? () => openChartDrill(dayName + 's', _salesOnDow(i)) : undefined,
                  });
                  attachTooltip(bar, { title: dayName, desc: c + ' sale' + (c === 1 ? '' : 's') });
                  return bar;
                }),
              ),
              el('div', { class: 'flex gap-2 mt-1.5' },
                ...tr.dow.map((c, i) => el('div', {
                  class: 'flex-1 flex flex-col items-center' + (c > 0 ? ' cursor-pointer' : ''),
                  onclick: c > 0 ? () => openChartDrill(['Sundays','Mondays','Tuesdays','Wednesdays','Thursdays','Fridays','Saturdays'][i], _salesOnDow(i)) : undefined,
                },
                  el('div', { class: 'text-[9px] text-muted- font-semibold' }, dowLabels[i]),
                  el('div', { class: 'text-[10px] tabular-nums font-semibold', style: { minWidth: '0', maxWidth: '100%', overflow: 'hidden', textOverflow: 'clip' } }, c),
                )),
              ),
            ),
      ),
    );
  }

  function powerHourBlock() {
    const tr = computeIndicatorTrends(scopedRep);
    const hasData = tr.hours.some(h => h > 0);
    const visible = [];
    for (let h = tr.firstHour; h <= tr.lastHour; h++) visible.push({ hour: h, count: tr.hours[h], revenue: tr.hoursRev[h] });
    const max = Math.max(1, ...visible.map(v => v.count));
    const accent = 'var(--accent)';
    // Phones: 16+ hour columns can't each carry a 3-digit count, so the
    // labels thin out (every other hour) and the counts ride the tap tooltip.
    const _phoneH = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch { return false; } })();

    return el('div', { class: 'rounded-lg border p-4 mb-5', style: { borderColor: 'var(--border)', background: 'var(--card-2)', overflow: 'hidden' } },
      el('div', { class: 'flex items-center justify-between mb-3 flex-wrap gap-2' },
        el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, 'Power Hour · Sales by Hour of Day'),
      ),
      !hasData
        ? el('div', { class: 'text-xs text-muted- italic py-6 text-center' }, 'No timestamped sales yet.')
        : el('div', {},
            el('div', { class: 'flex items-end gap-1', style: { height: '90px' } },
              ...visible.map(v => {
                const bar = el('div', {
                  class: 'flex-1 rounded-t transition ' + (v.count > 0 ? 'cursor-pointer' : ''),
                  style: {
                    height: Math.max(2, Math.round((v.count / max) * 90)) + 'px',
                    background: v.count > 0 ? accent : 'var(--border)',
                    opacity: v.count > 0 ? (v.hour === tr.peakHour ? 1 : 0.85) : 0.4,
                    // (No outline on the peak bar — it drew 2px outside the bar, so the peak sat lower/taller than the rest; per Isaac, Oct 15.)
                  },
                  onclick: v.count > 0 ? () => openChartDrill(_fmtHourLabel(v.hour) + '–' + _fmtHourLabel((v.hour + 1) % 24), _salesAtHour(v.hour)) : undefined,
                });
                const acv = v.count > 0 ? v.revenue / v.count : 0;
                const descLines = ['Accounts: ' + v.count];
                if (v.count > 0) { descLines.push('Revenue: ' + fmt.usd0(v.revenue)); descLines.push('ACV: ' + fmt.usd0(acv)); }
                attachTooltip(bar, {
                  title: _fmtHourLabel(v.hour) + '–' + _fmtHourLabel((v.hour + 1) % 24) + (v.hour === tr.peakHour ? ' · Peak' : ''),
                  desc: descLines,
                });
                return bar;
              }),
            ),
            el('div', { class: 'flex gap-1 mt-1.5' },
              ...visible.map((v, i) => el('div', {
                class: 'flex-1 flex flex-col items-center' + (v.count > 0 ? ' cursor-pointer' : ''),
                style: { minWidth: '0', overflow: 'hidden' },
                onclick: v.count > 0 ? () => openChartDrill(_fmtHourLabel(v.hour) + '–' + _fmtHourLabel((v.hour + 1) % 24), _salesAtHour(v.hour)) : undefined,
              },
                el('div', { class: 'text-[9px] text-muted- font-semibold', style: { fontSize: _phoneH ? '8px' : '' } }, (_phoneH && i % 2) ? '\u00a0' : _fmtHourLabel(v.hour)),
                _phoneH ? null : el('div', { class: 'text-[10px] tabular-nums font-semibold' }, v.count),
              )),
            ),
          ),
      hasData && el('div', { class: 'flex items-center gap-5 mt-3 text-[11px] flex-wrap' },
        el('div', {},
          el('span', { class: 'text-muted-' }, 'Earliest: '),
          el('span', { class: 'font-bold tabular-nums' }, _fmtTimeOfDay(tr.earliest)),
        ),
        el('div', {},
          el('span', { class: 'text-muted-' }, 'Latest: '),
          el('span', { class: 'font-bold tabular-nums' }, _fmtTimeOfDay(tr.latest)),
        ),
      ),
    );
  }

  function dayHourHeatmapBlock() {
    const tr = computeIndicatorTrends(scopedRep);
    // Find the max count across the visible window so cell intensity is
    // normalized. We only consider the firstHour..lastHour range (same as
    // Power Hour) so off-hours don't squash the scale.
    let maxCell = 0, totalCells = 0;
    for (let dow = 0; dow < 7; dow++) {
      for (let h = tr.firstHour; h <= tr.lastHour; h++) {
        if (tr.dayHourCount[dow][h] > maxCell) maxCell = tr.dayHourCount[dow][h];
        totalCells++;
      }
    }
    if (maxCell === 0) {
      return el('div', { class: 'rounded-lg border p-4 mb-5', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
        el('div', { class: 'flex items-center justify-between gap-2 mb-3' },
          el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, 'Time of day'),
          _whenToggle()),
        el('div', { class: 'text-xs text-muted- italic py-6 text-center' }, 'No timestamped sales yet.'),
      );
    }
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const hourCols = [];
    for (let h = tr.firstHour; h <= tr.lastHour; h++) hourCols.push(h);

    // Find the single hottest cell so we can crown it.
    let hotDow = 0, hotHour = tr.firstHour;
    for (let dow = 0; dow < 7; dow++) {
      for (const h of hourCols) {
        if (tr.dayHourCount[dow][h] > tr.dayHourCount[hotDow][hotHour]) { hotDow = dow; hotHour = h; }
      }
    }

    // Grid columns: a fixed-width day-label column + one fr per hour so the
    // heatmap fills the card. Cell height is bounded so a wide grid doesn't
    // turn into giant squares — a 28-44px range keeps it scannable on both
    // narrow modals and full-width layouts.
    const gridCols = '36px repeat(' + hourCols.length + ', minmax(0, 1fr))';
    const _phoneHm = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch { return false; } })();
    return el('div', { class: 'rounded-lg border p-4 mb-5', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
      el('div', { class: 'flex items-center justify-between mb-3 flex-wrap gap-2' },
        el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, 'Time of day'),
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          el('div', { class: 'text-[10px] text-muted-' }, 'Hottest: ',
            el('span', { style: { color: 'var(--text)', fontWeight: '600' } },
              dayLabels[hotDow] + ' ' + _fmtHourLabel(hotHour) + ' · ' + tr.dayHourCount[hotDow][hotHour] + ' sale' + (tr.dayHourCount[hotDow][hotHour] === 1 ? '' : 's')),
          ),
          _whenToggle()),
      ),
      el('div', { class: 'w-full' },
        // Header row: empty corner + hour labels (same grid template as body
        // rows so labels line up with their column on every viewport width).
        el('div', { style: { display: 'grid', gridTemplateColumns: gridCols, gap: '2px' } },
          el('div', {}),
          ...hourCols.map((h, i) => el('div', {
            class: 'text-[9px] text-muted- font-semibold text-center',
            style: { minWidth: '0', overflow: 'hidden', fontSize: _phoneHm ? '8px' : '' },
          }, (_phoneHm && i % 2) ? '\u00a0' : _fmtHourLabel(h))),
        ),
        // Day rows
        ...dayLabels.map((dayLabel, dow) => el('div', {
          style: { display: 'grid', gridTemplateColumns: gridCols, gap: '2px', marginTop: '2px', alignItems: 'center' },
        },
          el('div', { class: 'text-[9px] text-muted- font-semibold pr-2 text-right' }, dayLabel),
          ...hourCols.map(h => {
            const count = tr.dayHourCount[dow][h];
            const rev = tr.dayHourRev[dow][h];
            const intensity = maxCell > 0 ? count / maxCell : 0;
            const isHot = (dow === hotDow && h === hotHour);
            const cell = el('div', {
              class: 'rounded transition ' + (count > 0 ? 'cursor-pointer' : ''),
              style: {
                height: 'clamp(22px, 4vw, 44px)',
                background: count > 0
                  ? 'rgba(223,100,58,' + (0.12 + intensity * 0.85).toFixed(3) + ')'
                  : 'var(--border)',
                outline: isHot ? '2px solid var(--accent)' : 'none',
                outlineOffset: '-1px',
              },
              onclick: count > 0 ? () => openChartDrill(dayLabel + 's · ' + _fmtHourLabel(h) + '–' + _fmtHourLabel((h + 1) % 24), _salesDowHour(dow, h)) : undefined,
            });
            attachTooltip(cell, {
              title: dayLabel + ' ' + _fmtHourLabel(h) + (isHot ? ' · Hottest' : ''),
              desc: count + ' sale' + (count === 1 ? '' : 's') + (count > 0 ? ' · ' + fmt.usd0(rev) : ''),
            });
            return cell;
          }),
        )),
      ),
      // Legend
      el('div', { class: 'flex items-center gap-2 mt-3 text-[10px] text-muted-' },
        el('span', {}, 'Less'),
        ...[0.15, 0.35, 0.55, 0.75, 0.95].map(intensity => el('div', {
          class: 'rounded',
          style: { width: '14px', height: '14px', background: 'rgba(223,100,58,' + intensity.toFixed(2) + ')' },
        })),
        el('span', {}, 'More'),
        el('span', { class: 'ml-3' }, 'max ', el('span', { style: { color: 'var(--text)', fontWeight: '600' } }, maxCell + ' sale' + (maxCell === 1 ? '' : 's'))),
      ),
    );
  }

  function topSubsBlock() {
    const tr = computeIndicatorTrends(scopedRep);
    if (tr.topSubs.length === 0) return el('div', {});
    const maxCount = Math.max(1, ...tr.topSubs.map(s => s.count));
    // Each row is ~28px tall (text + gap-2). Show 5 rows worth, then scroll.
    const ROWS_VISIBLE = 5;
    const ROW_HEIGHT = 28;
    const maxHeight = (tr.topSubs.length > ROWS_VISIBLE)
      ? (ROWS_VISIBLE * ROW_HEIGHT + (ROWS_VISIBLE - 1) * 8) + 'px'
      : null;
    return el('div', { class: 'rounded-lg border p-4 mb-5', style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
      el('div', { class: 'flex items-center justify-between mb-3' },
        el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, 'Subscriptions'),
        el('div', { class: 'text-[10px] text-muted-' }, tr.topSubs.length + ' service type' + (tr.topSubs.length === 1 ? '' : 's') + (tr.topSubs.length > ROWS_VISIBLE ? ' · scroll for more' : '')),
      ),
      el('div', {
        class: 'flex flex-col gap-2',
        style: maxHeight ? { maxHeight, overflowY: 'auto', paddingRight: '6px' } : {},
      },
        ...tr.topSubs.flatMap(sub => {
          const pct = sub.count / maxCount;
          const cancelRate = sub.count > 0 ? sub.cancels / sub.count : 0;
          // Fixed grid so every column lines up: caret · name · bar · accts ·
          // revenue · cancels. The bar always starts at the same x.
          const SUB_GRID = '12px minmax(0, 1fr) clamp(110px, 24vw, 240px) 44px 84px 112px';
          const row = el('div', {
            class: 'text-xs cursor-pointer rounded transition hover:brightness-95',
            style: {
              display: 'grid', gridTemplateColumns: SUB_GRID, alignItems: 'center', columnGap: '10px',
              minHeight: ROW_HEIGHT + 'px',
              padding: '2px 4px',
            },
            title: 'Click to see all ' + sub.count + ' account' + (sub.count === 1 ? '' : 's') + ' for ' + sub.name,
            // Accounts open in the same drill POPUP the charts use — the old
            // inline expansion rendered a tall table inside this block's
            // 5-row scrollbox, which trapped the scroll on mobile.
            onclick: () => openChartDrill(sub.name, (scopedRep.sales || []).filter(x => ((x.subscription || '').trim() || 'Unknown') === sub.name)),
          },
            el('span', { class: 'inline-block text-muted-', style: { width: '10px' } }, '▸'),
            el('div', { class: 'truncate min-w-0', title: sub.name }, sub.name),
            el('div', { style: { background: 'var(--border)', height: '8px', borderRadius: '0', overflow: 'hidden' } },
              el('div', {
                style: { width: (pct * 100).toFixed(1) + '%', height: '100%', background: 'var(--accent)' },
              }),
            ),
            el('div', { class: 'tabular-nums font-semibold text-right' }, sub.count),
            el('div', { class: 'tabular-nums text-muted- text-right' }, fmt.usd0(sub.revenue)),
            sub.cancels > 0
              ? el('span', {
                  class: 'text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums text-center',
                  style: { background: 'rgba(220,38,38,.10)', color: '#DC2626', justifySelf: 'end' },
                  title: sub.cancels + ' cancelled · ' + (cancelRate * 100).toFixed(1) + '% cancel rate',
                }, sub.cancels + ' cncl · ' + (cancelRate * 100).toFixed(1) + '%')
              : el('span', { class: 'text-[10px] text-muted- text-right', style: { justifySelf: 'end' } }, '0 cncl'),
          );
          return [row];
        }),
      ),
    );
  }

  function drillBlock() {
    if (!drillKey) return null;
    const drillSales = buildDrillSales();
    const drillLabel = scopedStats.find(s => s.key === drillKey)?.label || '';
    const subPills = drillSubs[drillKey];
    return el('div', { class: 'rounded-lg border', style: { borderColor: 'var(--accent)', background: 'rgba(223,100,58,.04)' } },
      el('div', { class: 'px-4 py-3 flex items-start justify-between gap-3 flex-wrap border-b', style: { borderColor: 'var(--border)' } },
        el('div', { class: 'flex items-center gap-3 flex-wrap' },
          el('div', {},
            el('div', { class: 'text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--accent)' } }, drillLabel),
            el('div', { class: 'text-[10px] text-muted- mt-0.5' }, drillSales.length + ' account' + (drillSales.length === 1 ? '' : 's')),
          ),
          subPills && el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } },
            ...subPills.map(p => el('button', {
              class: 'px-2.5 py-1 text-[11px] font-semibold transition',
              style: drillSub === p.id
                ? { background: 'var(--accent)', color: 'var(--accent-text)' }
                : { background: 'transparent', color: 'var(--text)' },
              onclick: () => { drillSub = p.id; renderBody(); },
            }, p.label)),
          ),
        ),
        el('button', {
          class: 'px-2.5 py-1 rounded border text-[11px] font-semibold transition hover:brightness-95',
          style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' },
          onclick: () => exportDrillCsv(drillSales),
        }, '↓ Export'),
      ),
      drillSales.length === 0
        ? el('div', { class: 'p-4 text-center text-xs text-muted- italic' }, 'No accounts match this filter.')
        : el('div', { class: 'scroll-x', style: { maxHeight: '420px', overflowY: 'auto' } },
            el('table', { class: 'w-full text-xs' },
              el('thead', {
                class: 'text-[9px] uppercase tracking-wider text-muted-',
                style: { position: 'sticky', top: '0', background: 'var(--card)', zIndex: 1 },
              },
                el('tr', {},
                  el('th', { class: 'text-left pl-4 pr-2 py-2' }, 'Customer'),
                  el('th', { class: 'text-left px-2 py-2 desktop-only whitespace-nowrap' }, 'Customer ID'),
                  el('th', { class: 'text-left px-2 py-2' }, 'Subscription'),
                  el('th', { class: 'text-left px-2 py-2 desktop-only' }, 'Sold'),
                  el('th', { class: 'text-right px-2 py-2 desktop-only' }, 'Contract'),
                  // Avg Init / Avg Pest drills swap the headline number
                  // from contract value to initial price — that's the
                  // figure being averaged, so showing it lets the user
                  // see exactly which sales are pulling the avg.
                  el('th', { class: 'text-right px-2 py-2' },
                    (drillKey === 'avgInitial' || drillKey === 'avgPest') ? 'Initial' : 'Value'),
                  (drillKey === 'cancels' || drillKey === 'cancelPct')
                    ? el('th', { class: 'text-left px-2 py-2' }, 'Reason')
                    : drillKey === 'audit' ? el('th', { class: 'text-center px-2 py-2' }, 'Audit')
                    : el('th', { class: 'text-center px-2 py-2' }, 'Auto Pay'),
                ),
              ),
              el('tbody', {},
                ...drillSales.map(s => {
                  const on = isAutoPayOn(s);
                  const headlineValue = (drillKey === 'avgInitial' || drillKey === 'avgPest')
                    ? fmt.usd(s.initialPrice || 0)
                    : fmt.usd0(s.contractValue);
                  return el('tr', { class: 'border-t border-' },
                    el('td', { class: 'pl-4 pr-2 py-2 font-medium', title: s.customer || '' },
                      s.customer || '—',
                      // Mobile: no room for a Cust ID column — show the ID as a
                      // small sub-line under the name instead (hidden on ≥sm
                      // where the dedicated column takes over).
                      s.customerId && el('div', { class: 'sm:hidden text-[10px] font-normal tabular-nums', style: { color: 'var(--text-muted)' } }, '#' + s.customerId),
                    ),
                    el('td', { class: 'px-2 py-2 text-muted- tabular-nums desktop-only' }, s.customerId || '—'),
                    el('td', { class: 'px-2 py-2 text-muted- max-w-[200px] truncate', title: s.subscription || '' }, s.subscription || '—'),
                    el('td', { class: 'px-2 py-2 text-muted- tabular-nums desktop-only whitespace-nowrap' }, s.dateSold || '—'),
                    el('td', { class: 'px-2 py-2 text-right text-muted- tabular-nums desktop-only' }, s.contract ? s.contract + 'mo' : '—'),
                    el('td', { class: 'px-2 py-2 text-right tabular-nums font-semibold' }, headlineValue),
                    (drillKey === 'cancels' || drillKey === 'cancelPct')
                      ? el('td', { class: 'px-2 py-2 text-muted-' }, s.cancelReason || '—')
                      : drillKey === 'audit' ? (() => { const b = auditBucketOf(s);
                          return el('td', { class: 'px-2 py-2 text-center', title: s.customerFlags || 'No flags on the account' }, el('span', { class: 'text-[10px] font-semibold px-2 py-0.5 rounded whitespace-nowrap',
                            style: b === 'failed' ? { background: 'rgba(220,38,38,.12)', color: '#DC2626' } : b === 'pending' ? { background: 'rgba(169,68,31,.14)', color: '#A9441F' } : { background: 'rgba(95,108,91,.16)', color: '#5F6C5B' } },
                            b === 'failed' ? 'Failed' : b === 'pending' ? 'Awaiting' : 'Passed')); })()
                      : el('td', { class: 'px-2 py-2 text-center' },
                          el('span', {
                            class: 'text-[10px] font-semibold px-2 py-0.5 rounded',
                            style: on
                              ? { background: 'rgba(223,100,58,.16)', color: '#DF643A' }
                              : { background: 'rgba(220,38,38,.12)', color: '#DC2626' },
                          }, on ? 'On' : 'Off'),
                        ),
                  );
                }),
              ),
            ),
          ),
    );
  }

  // ── RETENTION VIEW — mirrors the Auditing player card (Reporting →
  // Auditing) but computed from this rep's sales in the shared indicators
  // dataset, so reps can open it without the admin-only snapshot. Same
  // definitions: Serviced = received an initial service (completed services
  // > 0 or a serviced date); Active = serviced, status Active, no cancel;
  // Aging = active & past-due beyond the configured threshold; Cancelled =
  // serviced then cancelled (incl. 3-day ROR, split out separately); audit
  // buckets come from Customer Flags (No Audit counts as passed). All tiles
  // respect the scope dropdown, and clicking one drills to its accounts.
  function retentionBlock() {
    // "As of" (per Isaac, Nov 17 — the Holcombs' peak active revenue after Oct 1): replay the card to a past date.
    // Sold, serviced and cancelled follow their dates (a cancel after the date hasn't happened yet, so the account is
    // still Active); status Active today still wins (a saved account was never lost). Audit flags and aging have no
    // history in FieldRoutes, so they read as of now. Blank = today, exactly as before.
    const asOf = retAsOf || null;
    const _day = (v) => { const t = String(v || '').trim(); if (!t) return ''; let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3]; m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0'); } const d = new Date(t); return isNaN(d) ? '' : d.toISOString().slice(0, 10); };
    const all = (scopedRep.sales || []).filter(x => !asOf || !_day(x.dateSold) || _day(x.dateSold) <= asOf);
    const _svcR = (x) => asOf
      ? (!!x.servicedDate ? _day(x.servicedDate) <= asOf : (Number(x.services) || 0) > 0)
      : ((Number(x.services) || 0) > 0 || !!x.servicedDate);
    // Save-back rule: status Active wins over a logged cancel date, so a
    // saved account sits in Active (and can age), never in Cancelled.
    const _actR = (x) => (x.status || '').toLowerCase() === 'active'
      || ((x.status || '') === '' && _subAliveNow(x) === true)
      || (!!asOf && !!x.cancelDate && _day(x.cancelDate) > asOf);   // cancelled after the as-of date → still on the books then
    const _cxlR = (x) => !!x.cancelDate && !_actR(x);
    const _agingDays = (typeof reportingAgingDays === 'function') ? reportingAgingDays() : 7;
    const _isAging = (x) => _actR(x) && (Number(x.age) || 0) >= _agingDays;
    const _stat = (x) => _auditStatusOf(x.customerFlags);
    const _ror = (x) => _is3DayROR(x) && !_isSoldNotStarted(x);
    // One-time service: "One Time …" name, or no contract months (Sentricon
    // exempt — always a 12-month program even when the field is blank).
    const _isOTS = (x) => {
      if (/^\\s*one[\\s-]?time/i.test(String(x.subscription || ''))) return true;
      const m = Number(x.contract);
      return !(m > 1) && !/sentricon/i.test(String(x.subscription || ''));
    };
    const _realCancel = (x) => _cxlR(x) && !_isExcludableCancel(x);
    let sold = 0, serviced = 0, activeN = 0, soldRev = 0, servicedRev = 0, activeRev = 0, agingRev = 0, cancelledRev = 0, frozenRev = 0, rorRev = 0, exclRev = 0, exclCancelRev = 0, otsCancelRev = 0, otsSvcRev = 0, otsAgingRev = 0;
    const audit = { passed: 0, failed: 0, noaudit: 0, pending: 0 };
    const attr = { passed: [0, 0], failed: [0, 0] };
    for (const x of all) {
      const cv = Number(x.contractValue) || 0;
      sold++; soldRev += cv;
      const svc = _svcR(x);
      if (svc) {
        serviced++; servicedRev += cv;
        if (_cxlR(x)) cancelledRev += cv;
        else if (_actR(x)) { activeN++; activeRev += cv; if (_isAging(x)) agingRev += cv; }
        else frozenRev += cv;
        if (_ror(x)) rorRev += cv;
        if (_ror(x) || _isOTS(x)) {
          exclRev += cv;
          if (_cxlR(x)) exclCancelRev += cv;
        }
        if (_isOTS(x)) { otsSvcRev += cv; if (_cxlR(x)) otsCancelRev += cv; else if (_actR(x) && _isAging(x)) otsAgingRev += cv; }
      }
      const st = _stat(x);
      if (st === 'pending') { if ((x.status || '').toLowerCase() !== 'frozen' && !(x.cancelDate && !svc)) audit.pending++; }
      else audit[st]++;
      // Attrition by audit status (per Isaac, Nov 10): serviced revenue, ROR + one-time out of both sides — the same
      // basis as the Excl. 3-day ROR card, so the two agree (it used to count every account, serviced or not).
      if ((st === 'passed' || st === 'failed') && svc && !_ror(x) && !_isOTS(x)) { attr[st][1] += cv; if (_cxlR(x)) attr[st][0] += cv; }
    }
    const passBase = audit.passed + audit.failed + audit.noaudit;
    const passPct = passBase > 0 ? (audit.passed + audit.noaudit) / passBase : null;
    // Attrition reads the ONE rule (_attrRevParts / METRIC_DEFS), replayed to the As of date when one is set.
    const _attrSum = (o) => { let sv = 0, cx = 0; for (const x of all) { const p = _attrRevParts(x, Object.assign({ isServiced: _svcR, isActive: _actR }, o)); sv += p.serv; cx += p.cxl; } return sv > 0 ? cx / sv : null; };
    const attrExclRor = _attrSum({ ror: false }), attrRenewal = _attrSum({ ror: false, kind: 'renewal' });
    // One-time services are never recurring, so they never count toward
    // attrition — on EITHER side, in EVERY read on this card (per Isaac, Sep 22).
    // "Incl. 3-day ROR" keeps the RORs in; it still drops OTS.
    const svcNoOts = servicedRev - otsSvcRev, cxlNoOts = cancelledRev - otsCancelRev;
    const attrInclRor = _attrSum({ ror: true });
    const cancelIfAging = svcNoOts > 0 ? (cxlNoOts + (agingRev - otsAgingRev)) / svcNoOts : null;
    const activeRetention = servicedRev > 0 ? activeRev / servicedRev : null;
    const soldSvc = sold > 0 ? serviced / sold : null;
    const rateOf = (pair) => pair[1] > 0 ? pair[0] / pair[1] : null;
    const pctS = (p) => p == null ? '—' : (p * 100).toFixed(1) + '%';
    const money = (v) => v ? '$' + Math.round(v).toLocaleString() : '—';
    const good = '#DF643A', bad = '#DC2626';
    const drill = (label, pred) => () => { retDrill = (retDrill && retDrill.label === label) ? null : { label, pred }; renderBody(); };
    const _retPh = (() => { try { return !window.matchMedia('(min-width: 640px)').matches; } catch (e) { return false; } })();
    const tile = (label, val, sub, color, onClick) => _retPh ? el('div', { 'data-ret-row': label, class: onClick ? 'cursor-pointer' : '', onclick: onClick || undefined, title: onClick ? 'Click to see these accounts' : undefined,
        style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px', padding: '9px 2px', borderTop: '1px solid var(--border)', outline: onClick && retDrill && retDrill.label === label ? '2px solid var(--accent)' : 'none' } },
      el('span', { style: { minWidth: '0' } }, el('div', { style: { fontSize: '12px', fontWeight: '600', color: 'var(--text-muted)' } }, label), sub ? el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, sub) : null),
      el('span', { class: 'font-black tabular-nums', style: Object.assign({ fontSize: '15px', flexShrink: '0' }, color ? { color } : {}) }, val))
    : el('div', {
        class: 'rounded-xl p-3' + (onClick ? ' cursor-pointer hover:brightness-95 transition' : ''),
        style: { background: 'var(--card-2)', ...(onClick && retDrill && retDrill.label === label ? { outline: '2px solid var(--accent)' } : {}) },
        onclick: onClick || undefined,
        title: onClick ? 'Click to see these accounts' : undefined,
      },
      el('div', { class: 'text-[9px] uppercase tracking-widest', style: { color: 'var(--text-subtle)' } }, label),
      el('div', { class: 'text-xl font-black tabular-nums mt-0.5', style: color ? { color } : {} }, val),
      sub ? el('div', { class: 'text-[10px] text-muted- mt-0.5' }, sub) : null);
    const group = (title, tiles) => el('div', {},
      el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-2' }, title),
      el('div', { class: _retPh ? 'flex flex-col' : 'grid grid-cols-2 sm:grid-cols-3 gap-2' }, ...tiles));
    // Attrition pair in ONE tile — excl. ROR + OTS on the left, incl. on the
    // right — so the group is two cards wide and fills a phone row.
    // Two columns wide on desktop (per Isaac, Sep 22) so 'If aging churns' sits on the right of the row.
    const attrTile = (excl, incl) => el('div', { class: 'rounded-xl p-3 sm:col-span-2', style: { background: 'var(--card-2)', gridColumn: (() => { try { return window.matchMedia('(min-width: 640px)').matches ? 'span 2 / span 2' : 'auto'; } catch (e) { return 'auto'; } })() } },
      el('div', { class: 'text-[9px] uppercase tracking-widest', style: { color: 'var(--text-subtle)' } }, 'Attrition'),
      el('div', { class: 'grid grid-cols-2 gap-3 mt-1.5' },
        el('div', {},
          el('div', { class: 'text-[10px] font-semibold', style: { color: 'var(--text-muted)' } }, 'Excl. 3-day ROR \u2212 OTS'),
          el('div', { class: 'text-xl font-black tabular-nums', style: { color: good } }, pctS(excl))),
        el('div', {},
          el('div', { class: 'text-[10px] font-semibold', style: { color: 'var(--text-muted)' } }, 'Incl. 3-day ROR \u2212 OTS'),
          el('div', { class: 'text-xl font-black tabular-nums' }, pctS(incl)))),
      el('div', { class: 'text-[10px] text-muted- mt-1' }, 'cancelled \u00f7 serviced \u00b7 one-time services never count, on either side'));
    const drillPanel = () => {
      if (!retDrill) return null;
      const rows = all.filter(retDrill.pred).sort((a, b) => (b.dateSold || '').localeCompare(a.dateSold || ''));
      return el('div', { class: 'rounded-lg border', style: { borderColor: 'var(--accent)', background: 'rgba(223,100,58,.04)' } },
        el('div', { class: 'px-4 py-3 flex items-center justify-between gap-3 border-b', style: { borderColor: 'var(--border)' } },
          el('div', {},
            el('div', { class: 'text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--accent)' } }, retDrill.label),
            el('div', { class: 'text-[10px] text-muted- mt-0.5' }, rows.length + ' account' + (rows.length === 1 ? '' : 's'))),
          el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: () => { retDrill = null; renderBody(); } }, '×')),
        rows.length === 0
          ? el('div', { class: 'p-4 text-center text-xs text-muted- italic' }, 'No accounts in this bucket.')
          : accountsTable(rows, { maxHeight: '420px' }));
    };
    // ── Cancellation reasons (per Isaac, Dec 12 2026: "under retention with any of the attrition numbers ... another
    // little table on the retention card showing their cancellation reason breakdown just super simply"). The same
    // accounts as the Cancelled tile (serviced, then cancelled), grouped by the FieldRoutes cancellation reason, so the
    // dollars add up to that tile. A row opens its accounts in the same panel the tiles use.
    const _rsn = (x) => String(x.cancelReason || '').trim() || 'No reason given';
    const reasonRows = (() => { const by = new Map(); for (const x of all) { if (!_svcR(x) || !_cxlR(x)) continue; const k = _rsn(x), o = by.get(k) || by.set(k, { k, n: 0, rev: 0 }).get(k); o.n++; o.rev += Number(x.contractValue) || 0; }
      return [...by.values()].sort((a, b) => b.rev - a.rev || b.n - a.n); })();
    const reasonsCard = !reasonRows.length ? null : (() => { const mx = Math.max(1, ...reasonRows.map(r => r.rev)), nT = reasonRows.reduce((t, r) => t + r.n, 0);
      return el('div', { 'data-ret-reasons': '1' },
        el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-2' }, 'Cancellation reasons · ' + fmt.int(nT) + ' account' + (nT === 1 ? '' : 's') + ' · ' + money(cancelledRev)),
        el('div', { class: 'rounded-xl', style: { background: 'var(--card-2)', padding: '2px 12px' } }, ...reasonRows.map((r, i) => { const label = 'Cancelled · ' + r.k, on = retDrill && retDrill.label === label;
          return el('div', { 'data-ret-reason': r.k, class: 'cursor-pointer hover:brightness-95 transition', title: 'Click to see these accounts', onclick: drill(label, x => _svcR(x) && _cxlR(x) && _rsn(x) === r.k),
            style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 0', borderTop: i ? '1px solid var(--border)' : 'none', outline: on ? '2px solid var(--accent)' : 'none' } },
            el('span', { style: { flex: '1 1 0', minWidth: '0', fontSize: '12px', fontWeight: '700' } }, r.k),
            el('div', { style: { width: '72px', height: '6px', borderRadius: '999px', background: 'var(--border)', overflow: 'hidden', flexShrink: '0' } }, el('div', { style: { width: Math.round(r.rev / mx * 100) + '%', height: '100%', background: bad, borderRadius: '999px' } })),
            el('span', { class: 'tabular-nums', style: { fontSize: '12px', width: '24px', textAlign: 'right', flexShrink: '0' } }, fmt.int(r.n)),
            el('span', { class: 'tabular-nums font-bold', style: { fontSize: '12px', width: '64px', textAlign: 'right', flexShrink: '0' } }, money(r.rev))); }))); })();
    // Phone: three headline numbers on top, the reasons under them, then every tile as a row (label and note left,
    // value right). Nothing is dropped: the same tiles, in the same groups and order, each still opening its accounts.
    const phHero = !_retPh ? null : el('div', { 'data-ret-hero': '1', style: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '6px' } },
      ...[['Attrition', pctS(attrExclRor), good], ['Retained', fmt.int(activeN) + ' of ' + fmt.int(serviced), null], ['Cancelled', money(cancelledRev), cancelledRev > 0 ? bad : null]].map(([l, v, c]) => el('div', { class: 'rounded-xl p-3', style: { background: 'var(--card-2)', minWidth: '0' } },
        el('div', { class: 'text-[9px] uppercase tracking-widest', style: { color: 'var(--text-subtle)' } }, l), el('div', { class: 'font-black tabular-nums mt-0.5 whitespace-nowrap', style: Object.assign({ fontSize: '17px' }, c ? { color: c } : {}) }, v))));
    return el('div', { class: 'flex flex-col gap-4' },
      phHero, _retPh ? reasonsCard : null,
      // "Active" reads "Retained" on this card (per Isaac, Dec 30 2026). Same accounts and math: serviced and still on the
      // books. An account's own status chip still says Active — that is the FieldRoutes status, not this metric.
      group('Production', [
        tile('Sold', fmt.int(sold), null, null, drill('Sold', () => true)),
        tile('Serviced', fmt.int(serviced), null, null, drill('Serviced', _svcR)),
        tile('Retained', fmt.int(activeN), 'still on the books', activeN > 0 ? good : null, drill('Retained accounts', x => _svcR(x) && _actR(x))),
        // (Sold/Serviced moved to the Sales tab's stat tiles — per Isaac, Sep 22.)
      ]),
      group('Audit', [
        tile('Pass %', pctS(passPct), passBase + ' audited (incl. no-audit)', passPct == null ? null : (passPct >= 0.85 ? good : passPct < 0.65 ? bad : null)),
        tile('Passed', fmt.int(audit.passed), null, good, drill('Passed', x => _stat(x) === 'passed')),
        tile('Failed', fmt.int(audit.failed), null, audit.failed > 0 ? bad : null, drill('Failed', x => _stat(x) === 'failed')),
        tile('No Audit', fmt.int(audit.noaudit), 'counts as passed', null, drill('No Audit', x => _stat(x) === 'noaudit')),
        tile('Pending', fmt.int(audit.pending), null, null, drill('Pending', x => _stat(x) === 'pending' && (x.status || '').toLowerCase() !== 'frozen' && !(x.cancelDate && !_svcR(x)))),
        tile('Attrition on Audits: Pass / Fail', pctS(rateOf(attr.passed)) + ' / ' + pctS(rateOf(attr.failed)), 'cancelled ÷ serviced revenue · excl. 3-day ROR & one-time'),
      ]),
      group('Revenue · contract value  (Serviced = Retained + Cancelled)', [
        tile('Sold', money(soldRev), 'all sold (incl. pre-service)', null, drill('Sold revenue', () => true)),
        tile('Serviced', money(servicedRev), 'received an initial service', null, drill('Serviced revenue', _svcR)),
        tile('Retained', money(activeRev), 'serviced & still on the books · incl. aging', null, drill('Retained revenue', x => _svcR(x) && _actR(x))),
        tile('Cancelled', money(cancelledRev), 'serviced then cancelled · incl. 3-day ROR · saved accounts count as Retained', cancelledRev > 0 ? bad : null, drill('Cancelled', x => _svcR(x) && _cxlR(x))),
        tile('Cancelled · ROR + One-Time', money(rorRev + otsCancelRev), '3-day ROR ' + money(rorRev) + ' · one-time ' + money(otsCancelRev) + ' — not attrition', (rorRev + otsCancelRev) > 0 ? bad : null, drill('3-Day ROR + one-time (cancelled)', x => _svcR(x) && (_ror(x) || (_cxlR(x) && _isOTS(x))))),
        tile('Aging', money(agingRev), 'at-risk slice of Retained', agingRev > 0 ? bad : null, drill('Aging', x => _svcR(x) && _isAging(x))),
      ]),
      // Three attrition reads + retention (per Isaac, Nov 10 — the True attrition bar is retired).
      group('Attrition · of serviced', [
        el('div', { title: metricDefTip('attrition') }, tile('Attrition (no 3-day ROR)', pctS(attrExclRor), 'new sales · cancelled ÷ serviced', good)),
        el('div', { title: metricDefTip('attrition_overall') }, tile('Overall Attrition', pctS(attrInclRor), 'new sales · 3-day RORs in')),
        el('div', { title: metricDefTip('attrition_renewal') }, tile('Renewal Attrition', pctS(attrRenewal), 'renewals only')),
        tile('3-day ROR + aging', pctS(cancelIfAging), '(cancelled + aging) ÷ serviced', '#A9441F'),
        tile('Retention', pctS(activeRetention), 'retained ÷ serviced', activeRetention == null ? null : (activeRetention >= 0.85 ? good : activeRetention < 0.65 ? bad : null)),
      ]),
      _retPh ? null : reasonsCard,
      drillPanel() || el('div', {}),
    );
  }

  function header() {
    const _hPh = (() => { try { return !window.matchMedia('(min-width: 640px)').matches; } catch (e) { return false; } })();
    const tierMeta = rep.tier === 'na' ? null : repTierMeta(rep.tier);   // no N/A chip by the name (per Isaac, Oct 17)
    const teamColor = rep.team ? getTeamColor(rep.team) : null;
    const officeName = (rep.office || '').split(' ').map(w => w[0]?.toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    const initials = (rep.name || '?').split(/\s+/).map(p => p[0] || '').join('').slice(0, 2).toUpperCase();
    const bounds = getCardScopeBounds(cardScope);
    const scopeRangeLabel = bounds
      ? bounds.start.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }) + ' – ' + bounds.end.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })
      : null;
    // Mobile: identity row first (with its own ×), controls wrap onto their
    // own full-width row below — the side-by-side desktop layout squeezed
    // the name into a one-word-per-line column on phones.
    // Sticky (per Isaac, Sep 2026): the rep's name stays pinned to the top
    // of the card while the body scrolls, so any screenshot says who it is.
    // The modal is the scroll container, so sticky works here; the negative
    // margins let it span the card's padding edge to edge.
    // Option B (per Isaac, Dec 17 2026): light header. Photo, name + tier, one muted line (selling days, last sale), then
    // Sales | Retention as underlined tabs on the header's bottom edge. The date controls sit top right on desktop and to
    // the right of the tabs on phones. Selling days / last sale follow the card's date window.
    const _scopeWrap = (() => {
          const cur = CARD_SCOPE_PRESETS.find(p => p.id === cardScope) || CARD_SCOPE_PRESETS[0];
          const panel = el('div', { class: 'card', style: { position: 'absolute', background: 'var(--card)', top: 'calc(100% + 4px)', right: '0', zIndex: '60', minWidth: '100%', padding: '4px', display: 'none', boxShadow: '0 8px 24px rgba(0,0,0,.14)' } },
            ...CARD_SCOPE_PRESETS.map(p => el('button', { type: 'button', class: 'w-full text-left rounded px-2.5 py-1.5 text-[11px] whitespace-nowrap transition hover:brightness-95',
              style: p.id === cardScope ? { background: 'var(--accent)', color: 'var(--accent-text)', fontWeight: '700' } : { background: 'transparent', color: 'var(--text)', fontWeight: '500' },
              onclick: (e) => { e.stopPropagation(); cardScope = p.id; _trendWkOff = 0; renderBody(); } }, p.label)));
          const close = (ev) => { if (!wrap.contains(ev.target)) { panel.style.display = 'none'; document.removeEventListener('mousedown', close); } };
          const btn = el('button', { type: 'button', class: 'rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer bg-transparent inline-flex items-center gap-1.5', style: { borderColor: 'var(--border-2)', height: '28px', boxSizing: 'border-box', borderRadius: 'var(--r-ctl)' },
            onclick: () => { const open = panel.style.display === 'none'; panel.style.display = open ? 'block' : 'none'; if (open) document.addEventListener('mousedown', close); else document.removeEventListener('mousedown', close); } },
            cur.label, el('span', { style: { fontSize: '9px', color: 'var(--text-muted)' } }, '\u25BE'));
          const wrap = el('span', { 'data-pc-scope': '1', style: { position: 'relative', display: 'inline-block' } }, btn, panel);
          return wrap;
        })();
    const _rangeChip = scopeRangeLabel && el('span', { 'data-pc-range': '1',
      class: 'text-[10px] text-muted- tabular-nums whitespace-nowrap px-2 rounded inline-flex items-center',
      style: { background: 'var(--card-2)', border: '1px solid var(--border)', height: '28px', boxSizing: 'border-box', borderRadius: 'var(--r-ctl)' },
    }, scopeRangeLabel);
    // "As of" sits to the left of the period button (per Isaac, Dec 30 2026), same height as it. Retention tab only.
    const _asOf = cardView === 'retention' ? el('label', { class: 'text-[10px] text-muted- whitespace-nowrap inline-flex items-center gap-1', title: 'Read the Retention card as it stood on this date: sales sold by then, serviced by then, cancels after it not yet counted. Retained revenue on that date is the Retained tile under Revenue. Audit and aging are as of today.' },
          'as of', el('input', { type: 'date', value: retAsOf, max: new Date().toISOString().slice(0, 10), class: 'rounded border px-1.5 text-[11px] tabular-nums', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', height: '28px', boxSizing: 'border-box', borderRadius: 'var(--r-ctl)' },
            onchange: (e) => { retAsOf = e.target.value || ''; retDrill = null; renderBody(); } })) : null;
    const _days = new Set((scopedRep.sales || []).map(x => dateSoldToIso(x.dateSold)).filter(Boolean));
    const _lastIso = [..._days].sort().pop();
    const _lastLabel = _lastIso ? new Date(_lastIso + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '\u2014';
    const _closeBtn = el('button', { class: 'text-2xl leading-none text-muted- hover:text-default transition', 'aria-label': 'Close', title: 'Close', style: { lineHeight: '1', alignSelf: 'flex-start' }, onclick: () => overlay.remove() }, '\u00d7');
    const _tab = (vid, lab) => el('button', { type: 'button', 'data-pc-tab': vid,
      style: { padding: '8px 2px', marginRight: '18px', marginBottom: '-1px', fontSize: '13px', fontWeight: '600', background: 'transparent', cursor: 'pointer',
        color: cardView === vid ? 'var(--text)' : 'var(--text-muted)', borderBottom: '2px solid ' + (cardView === vid ? 'var(--accent)' : 'transparent') },
      onclick: () => { if (cardView !== vid) { cardView = vid; retDrill = null; renderBody(); } } }, lab);
    const _hdr = el('div', { class: 'flex flex-col mb-5', style: { position: 'sticky', top: 'calc(-1 * var(--pc-pt, 24px))', zIndex: 20, background: 'var(--card)', margin: 'calc(-1 * var(--pc-pt, 24px)) -24px 20px', padding: '0', borderBottom: '1px solid var(--border)' } },   // --pc-pt = the modal's real top padding, so no gap shows above the pinned header (per Isaac, Oct 18)
      el('div', { 'data-pc-band': '1', style: { display: 'flex', alignItems: 'flex-start', gap: '14px', padding: 'calc(var(--pc-pt, 24px) - 8px) 24px ' + (fullAccess ? '0' : '12px') } },
        avatarNode((profileForRepName(rep.name) || {}).avatar_url || null, initials, _hPh ? 'w-11 h-11 text-sm' : 'w-14 h-14 text-base'),
        el('div', { style: { flex: '1 1 0', minWidth: '0' } },
          el('div', { class: 'font-bold flex items-center gap-2 flex-wrap', style: { fontSize: _hPh ? '17px' : '20px', lineHeight: '1.2' } },
            rep.name,
            tierMeta && el('span', { class: 'text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded', style: { background: tierMeta.color + '22', color: tierMeta.color } }, tierMeta.label)),
          el('div', { class: 'tabular-nums', style: { fontSize: _hPh ? '11px' : '12px', color: 'var(--text-muted)', marginTop: '3px', fontFamily: 'var(--font-mono, ui-monospace, Menlo, monospace)' } },
            el('b', { style: { color: 'var(--text)' } }, fmt.int(_days.size)), _hPh ? ' days' : ' selling days', ' \u00b7 ', _hPh ? 'last ' : 'last sale ', el('b', { style: { color: 'var(--text)' } }, _lastLabel))),
        // Desktop: the date controls sit here; phones put them on the tab row below (or here when there are no tabs).
        (!_hPh || !fullAccess) ? el('div', { 'data-pc-dates': '1', class: 'flex items-center gap-2', style: { flexShrink: '0', alignSelf: 'flex-start' } }, _asOf, _scopeWrap, !_hPh ? _rangeChip : null) : null,
        _closeBtn),
      fullAccess ? el('div', { 'data-pc-controls': '1', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', padding: '6px 24px 0' } },
        el('div', { style: { display: 'flex' } }, _tab('sales', 'Sales'), _tab('retention', 'Retention')),
        el('div', { class: 'flex items-center gap-2 flex-wrap', style: { paddingBottom: '4px' } }, _hPh ? _asOf : null, _hPh ? _scopeWrap : null, _hPh ? _rangeChip : null)) : null,
    );
    return _hdr;
  }

  // ── Render & re-render ──────────────────────────────────────────────────
  // Every sale in the card's date range (per Isaac, Oct 13) — always at the bottom, newest first, sortable, same
  // columns as the account drills. Follows the range picker at the top of the card.
  // Add-ons this rep sold in the window (per Isaac, Oct 15) — FieldRoutes ticket-item add-ons credited to them,
  // shown in the sales table as their own rows (the tiles keep the leaderboard's plan-only numbers).
  function cardAddOnRows() {
    const ids = new Set((rep.sales || []).map(x => String(x.repId || '')).filter(Boolean));
    if (!ids.size) return [];
    const b = getCardScopeBounds(cardScope);
    const byCust = new Map((rep.sales || []).map(x => [String(x.customerId || ''), x]));
    const src = (Array.isArray(state.addOns) && state.addOns.length) ? state.addOns : (state._tvAddOns || []);
    return src.filter(a => a && !a.removed_at && ids.has(String(a.credited_employee_id || '')) && a.added_at).filter(a => {
      if (!b) return true;
      const d = new Date(String(a.added_at).slice(0, 10) + 'T00:00');
      return d >= b.start && d <= b.end;
    }).map(a => {
      const parent = byCust.get(String(a.customer_id || '')) || {};
      const [y, m, d] = String(a.added_at).slice(0, 10).split('-');
      const rec = Number(a.recurring_amount) || 0;
      return { _addOn: true, _aoBase: a.base_service || '', _aoName: a.service_name || 'Add-on', customer: parent.customer || '', customerId: a.customer_id || '', rep: parent.rep || rep.name,
        subscription: 'ADD ON \u00b7 ' + (a.base_service ? a.base_service + ' + ' : '+ ') + (a.service_name || 'Add-on'),
        dateSold: Number(m) + '/' + Number(d) + '/' + y + ' 00:00:00', initialPrice: a.initial_amount != null ? Number(a.initial_amount) || 0 : null,
        recurring: rec * 12, contractValue: typeof addOnAnnualValue === 'function' ? addOnAnnualValue(a) : rec * 12,
        autoPay: parent.autoPay || '', status: 'Active', age: null, cancelDate: '', cancelReason: '' };
    });
  }
  function salesListBlock() {
    // Add-ons ride ON their base plan's row — "Pest 4 + Interior Flea" — like the Sales tab (per Isaac, Oct 28):
    // FieldRoutes already folded the add-on's $ into the plan's recurring / CV, so the row's value IS the sum.
    // An add-on only keeps its own ADD ON line when it was the ONLY thing added — sold onto an account that
    // already had its base plan (no plan row for that customer within a day, the Sales tab's own tolerance).
    const _aoAll = cardAddOnRows();
    const _plan = (scopedRep.sales || []).slice();
    const _ao = [];
    {
      const _dayMs = (v) => { const iso = (typeof dateSoldToIso === 'function' && dateSoldToIso(v)) || String(v || '').slice(0, 10); const t = Date.parse(iso + 'T00:00'); return Number.isFinite(t) ? t : null; };
      const byCust = new Map();
      _plan.forEach((x, i) => { const k = String(x.customerId || ''); (byCust.get(k) || byCust.set(k, []).get(k)).push(i); });
      for (const a of _aoAll) {
        const t = _dayMs(a.dateSold);
        const cand = (byCust.get(String(a.customerId || '')) || []).filter(i => { const d = _dayMs(_plan[i].dateSold); return t != null && d != null && Math.abs(d - t) <= 86400000; });
        // Prefer the row whose plan the add-on names as its base.
        const base = String(a._aoBase || '').trim().toLowerCase();
        const i = cand.find(j => String((scopedRep.sales || [])[j].subscription || '').trim().toLowerCase() === base) ?? cand[0];
        if (i == null) { _ao.push(a); continue; }
        const x = _plan[i];
        _plan[i] = Object.assign({}, x, { subscription: x.subscription + ' + ' + a._aoName, _aoMerged: (x._aoMerged || 0) + 1 });
      }
    }
    const list = [..._plan, ..._ao].sort((a, b) => ((typeof dateSoldToIso === 'function' && dateSoldToIso(b.dateSold)) || '').localeCompare((typeof dateSoldToIso === 'function' && dateSoldToIso(a.dateSold)) || ''));
    const total = _plan.reduce((a, x) => a + (Number(x.contractValue) || 0), 0);   // add-on $ folded into the plan rows already
    const aoTotal = _ao.reduce((a, x) => a + (Number(x.contractValue) || 0), 0);
    return el('div', { class: 'card overflow-hidden mt-5 pc-tint' },
      el('div', { class: 'px-4 py-2.5 border-b flex items-center justify-between gap-2', style: { borderColor: 'var(--border)', flexWrap: 'nowrap' } },
        // Just "Sales" + Export on one row (per Isaac, Oct 18) — the counts live in the title's tooltip.
        el('div', { class: 'text-sm font-bold', title: (scopedRep.sales || []).length.toLocaleString() + ' sale' + ((scopedRep.sales || []).length === 1 ? '' : 's') + ' · ' + fmt.usd0(total) + (_ao.length ? ' + ' + _ao.length + ' add-on' + (_ao.length === 1 ? '' : 's') + ' · ' + fmt.usd0(aoTotal) : '') }, 'Sales'),
        list.length ? el('button', { class: 'px-2.5 py-1 rounded border text-[11px] font-semibold transition hover:brightness-95 shrink-0', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, onclick: () => exportDrillCsv(list) }, '↓ Export') : null),
      list.length ? (() => {
        // Latest 25, then Show more (per Isaac, Oct 16); Export still takes every row.
        const SHOW = 25, host = el('div');
        const paint = () => {
          const tblNode = accountsTable(list, { limit: _salesShowAll ? 0 : SHOW });   // sorted over all rows, then cut
          host.replaceChildren(tblNode,
            list.length > SHOW ? el('button', {
              class: 'w-full text-[11px] font-bold py-2 border-t transition hover:brightness-95',
              style: { color: 'var(--accent)', background: 'var(--card-2)', borderColor: 'var(--border)' },
              onclick: (e) => { e.stopPropagation(); _salesShowAll = !_salesShowAll; paint(); },
            }, _salesShowAll ? '\u25B4 Show first ' + SHOW : '\u25BE Show more (' + fmt.int(list.length - SHOW) + ' more)') : null);
          _freezeFirstCols(tblNode, 2);   // Customer + Cust ID stay put
        };
        paint();
        return host;
      })()
        : el('div', { class: 'p-4 text-center text-xs italic', style: { color: 'var(--text-muted)' } }, 'No sales in this range.'));
  }
  // Freeze the first N columns (Customer + Cust ID) of a table while the rest scrolls sideways (per Isaac, Oct 18).
  // Offsets are measured after layout; rows with a colspan'd first cell (sub-rows) are left alone.
  function _freezeFirstCols(node, n) {
    requestAnimationFrame(() => {
      const t = node && (node.tagName === 'TABLE' ? node : node.querySelector('table'));
      if (!t || !t.isConnected) return;
      const rows = [...t.rows].filter(tr => tr.cells.length > n && [...tr.cells].slice(0, n).every(c => c.colSpan === 1));
      if (!rows.length) return;
      const ref = rows.find(tr => tr.parentElement && tr.parentElement.tagName === 'TBODY') || rows[0];
      const offs = []; let acc = 0;
      for (let i = 0; i < n; i++) { offs.push(acc); acc += ref.cells[i].getBoundingClientRect().width; }
      const clear = (bg) => !bg || bg === 'transparent' || /rgba\(0, 0, 0, 0\)/.test(bg);
      for (const tr of rows) {
        const head = tr.parentElement && tr.parentElement.tagName === 'THEAD';
        let bg = getComputedStyle(tr).backgroundColor;
        if (clear(bg) && head) bg = getComputedStyle(tr.parentElement).backgroundColor;
        for (let i = 0; i < n; i++) {
          const c = tr.cells[i]; let cbg = getComputedStyle(c).backgroundColor;
          if (clear(cbg)) cbg = clear(bg) ? 'var(--card)' : bg;
          // Tinted rows (cancels) use translucent fills — layer them over the card so scrolled text can't show through.
          if (/^rgba\(/.test(cbg)) cbg = 'linear-gradient(' + cbg + ', ' + cbg + '), var(--card)';
          Object.assign(c.style, { position: 'sticky', left: offs[i] + 'px', zIndex: head ? '4' : '2', background: cbg });
          if (i === n - 1) c.style.boxShadow = '1px 0 0 var(--border)';
        }
      }
    });
  }
  // Peak vs current (per Isaac, Oct 15; Nov 23): with Peak on, the accounts whose value came DOWN from the rep's
  // contract — peak, today, and the reduction — so leads and reps can see every save / downgrade.
  // (Accounts upsold since the initial sit above their peak and are not a reduction, so they are not listed.)
  function peakTable() {
    const idx = _cardPeakIdx();
    const rows = (scopedRep.sales || []).map(x => {
      const now = Number(x.contractValue) || 0;
      const hit = idx.get(String(x.customerId || '') + '|' + String(x.subscription || '').trim().toLowerCase());
      const pk = hit != null ? hit : now;
      return { x, now, pk, cut: pk - now };
    }).filter(r => r.cut > 0.5).sort((a, b) => b.cut - a.cut);
    const T = rows.reduce((a, r) => ({ pk: a.pk + r.pk, now: a.now + r.now, cut: a.cut + r.cut }), { pk: 0, now: 0, cut: 0 });
    const th = (t, right) => el('th', { class: 'px-2 py-1.5 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
    const td = (t, right, extra) => el('td', { class: 'px-2 py-1.5 tabular-nums whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: extra || {} }, t);
    const pctS = (a, b) => b > 0 ? Math.round(a / b * 100) + '%' : '\u2014';
    return el('div', { class: 'rounded-xl border mb-5 overflow-hidden', style: { borderColor: 'var(--border)' } },
      el('div', { class: 'flex items-baseline justify-between gap-3 flex-wrap px-3 pt-3 pb-2' },
        el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, 'Peak vs current \u00b7 ' + rows.length + ' account' + (rows.length === 1 ? '' : 's') + ' reduced'),
        el('div', { class: 'text-[11px] tabular-nums text-muted-' }, rows.length ? 'Peak ' + fmt.usd0(T.pk) + ' \u2192 now ' + fmt.usd0(T.now) + ' \u00b7 ' : '',
          rows.length ? el('span', { style: { color: '#DC2626', fontWeight: '700' } }, '\u2212' + fmt.usd0(T.cut) + ' (' + pctS(T.cut, T.pk) + ')') : 'No reductions in this range')),
      rows.length ? el('div', { class: 'scroll-x', style: { maxHeight: '360px', overflowY: 'auto' } }, el('table', { class: 'w-full text-xs' },
        el('thead', {}, el('tr', {}, th('Customer'), th('Plan now'), th('Sold'), th('Peak', 1), th('Current', 1), th('Reduction', 1), th('%', 1))),
        el('tbody', {}, ...rows.map(r => el('tr', { class: 'border-t border-' },
          td(el('span', {}, el('span', { class: 'text-muted-' }, '#' + (r.x.customerId || '')), ' ', r.x.customer || '')),
          td(r.x.subscription || '\u2014'),
          td(dateSoldToIso(r.x.dateSold) ? fmt.dateShortYear(dateSoldToIso(r.x.dateSold)) : '\u2014'),
          td(fmt.usd0(r.pk), 1),
          td(fmt.usd0(r.now), 1),
          td('\u2212' + fmt.usd0(r.cut), 1, { color: '#DC2626', fontWeight: '700' }),
          td(pctS(r.cut, r.pk), 1, { color: 'var(--text-muted)' }))),
          el('tr', { class: 'border-t', style: { borderColor: 'var(--text)' } }, td('Total', 0, { fontWeight: '800' }), td(''), td(''),
            td(fmt.usd0(T.pk), 1, { fontWeight: '800' }), td(fmt.usd0(T.now), 1, { fontWeight: '800' }), td('\u2212' + fmt.usd0(T.cut), 1, { fontWeight: '800', color: '#DC2626' }), td(pctS(T.cut, T.pk), 1))))) : null,
      /* (description line removed per Isaac, Oct 15) */ null);
  }
  function renderBody() {
    applyScope();  // refresh scopedRep / scopedAllRepRecords / scopedStats
    modal.innerHTML = '';
    if (cardView === 'retention' && fullAccess) { modal.append(header(), retentionBlock()); return; }
    modal.append(
      header(),
      // Records first (per Isaac, Oct 16), then the stat tiles under a label naming the card's date range.
      recordsStrip(),
      el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold mb-2' }, ((CARD_SCOPE_PRESETS.find(p => p.id === cardScope) || {}).label || 'Stats')),
      statsGrid(),
      ...(cardRevMode === 'peak' ? [peakTable()] : []),   // (modal.append prints a bare null as the text "null")
      (_calMode === 'calendar' ? sellDaysCalendarBlock() : dayHourHeatmapBlock()),
      trendsBlock(),
      powerHourBlock(),
      ...(() => { const c = cancelReasonsBlock(); return c ? [c] : []; })(),   // under Power Hour (per Isaac, Dec 17 2026)
      // Full Subscription Mix table (same one as the Indicators page),
      // scoped to this rep's accounts in the current date scope.
      (scopedRep.sales && scopedRep.sales.length)
        ? el('div', { class: 'mb-5 pc-tint' }, indicatorSubscriptionMixCard(scopedRep.sales, { subtitleSuffix: ' · ' + (rep.name || 'this rep'), noBars: true }))
        : topSubsBlock(),
      drillBlock() || el('div', {}),
      salesListBlock(),
    );
    // When the records leaderboard is open, scroll the current rep's row
    // into view inside the leaderboard's scroll container so the user
    // immediately sees their position in context.
    if (recordsLeaderKey) {
      requestAnimationFrame(() => {
        const me = modal.querySelector('.js-leader-current');
        const scroller = me?.closest('.scroll-x');
        if (me && scroller) {
          const meTop = me.offsetTop - scroller.offsetTop;
          scroller.scrollTop = Math.max(0, meTop - scroller.clientHeight / 2 + me.clientHeight / 2);
        }
      });
    }
  }

  renderBody();
  document.body.append(overlay);
  try { modal.style.setProperty('--pc-pt', getComputedStyle(modal).paddingTop || '24px'); } catch (e) { /* keep 24px */ }
}

function badgeChip(code) {
  const def = BADGE_DEFS[code];
  if (!def) return null;
  const chip = el('span', {
    class: 'inline-flex items-center justify-center rounded-full text-[11px] leading-none tooltip-trigger',
    style: {
      width: '20px',
      height: '20px',
      background: def.color + '22',
      border: '1px solid ' + def.color + '55',
    },
  }, def.emoji);
  attachTooltip(chip, {
    title: def.label,
    desc: def.desc,
  });
  return chip;
}

// Keep an absolutely-positioned dropdown panel INSIDE the viewport. Panels
// anchor left/right of their button; near a screen edge that pushed them
// off-screen (mobile especially). Call after the panel opens (or renders
// open) — measures after paint and shifts via transform, anchor-agnostic.
function clampDropdownPanel(panel) {
  if (!panel) return;
  panel.style.maxWidth = 'calc(100vw - 16px)';
  requestAnimationFrame(() => {
    try {
      if (!panel.isConnected || panel.style.display === 'none') return;
      panel.style.transform = '';
      const r = panel.getBoundingClientRect();
      const vw = window.innerWidth;
      if (r.left < 8) panel.style.transform = 'translateX(' + (8 - r.left) + 'px)';
      else if (r.right > vw - 8) panel.style.transform = 'translateX(' + ((vw - 8) - r.right) + 'px)';
    } catch (e) { /* measurement only — never break the render */ }
  });
}

// ──────────────────────────────────────────────────────────────────────────
// Floating tooltip — one shared element pooled on the body
// ──────────────────────────────────────────────────────────────────────────
let _tooltipEl = null;
function ensureTooltipEl() {
  if (_tooltipEl) return _tooltipEl;
  _tooltipEl = el('div', { class: 'ridd-tooltip' });
  document.body.append(_tooltipEl);
  return _tooltipEl;
}

function attachTooltip(target, { title, desc }) {
  const showTip = () => {
    const tip = ensureTooltipEl();
    tip.innerHTML = '';
    if (title) tip.append(el('strong', {}, title));
    if (desc) {
      if (Array.isArray(desc)) desc.forEach(line => tip.append(el('div', { class: 'desc' }, line)));
      else tip.append(el('span', { class: 'desc' }, desc));
    }
    tip.classList.add('show');

    // Position above the target, centered horizontally
    const rect = target.getBoundingClientRect();
    // We need the tooltip size after content is set
    tip.style.left = '0px';
    tip.style.top  = '0px';
    const tRect = tip.getBoundingClientRect();
    const left = rect.left + rect.width / 2 - tRect.width / 2;
    let top  = rect.top - tRect.height - 10;
    // Flip below the target when there's no room above — triggers near the
    // top of the viewport were pushing the tip off-screen.
    tip.classList.remove('below');
    if (top < 8) { top = rect.bottom + 10; tip.classList.add('below'); }
    // Clamp to viewport
    const clampedLeft = Math.max(8, Math.min(left, window.innerWidth - tRect.width - 8));
    tip.style.left = clampedLeft + 'px';
    tip.style.top  = Math.max(8, Math.min(top, window.innerHeight - tRect.height - 8)) + 'px';
  };
  const hideTip = () => {
    if (_tooltipEl) _tooltipEl.classList.remove('show');
  };
  target.addEventListener('mouseenter', showTip);
  target.addEventListener('mouseleave', hideTip);
  target.addEventListener('focus', showTip);
  target.addEventListener('blur', hideTip);
}

// Hover (desktop) + tap-to-toggle (mobile) explainer. Same floating tooltip
// as attachTooltip, but a click/tap pins it open and tapping anywhere else
// dismisses — so touch users can read the calculation breakdowns too.
function attachExplainer(target, opts) {
  attachTooltip(target, opts);
  // Stamp show-time so a mobile tap (which fires mouseenter + click together)
  // doesn't immediately toggle the tip back off. Explainers also widen the
  // shared tooltip so multi-line calculation breakdowns stay readable.
  target.addEventListener('mouseenter', () => { const t = ensureTooltipEl(); t.classList.add('wide'); t._shownAt = Date.now(); });
  target.addEventListener('mouseleave', () => { ensureTooltipEl().classList.remove('wide'); });
  target.addEventListener('click', (e) => {
    e.stopPropagation();
    const tip = ensureTooltipEl();
    if (tip.classList.contains('show') && Date.now() - (tip._shownAt || 0) > 400) {
      tip.classList.remove('show', 'wide');
    } else {
      target.dispatchEvent(new Event('mouseenter'));
      tip._shownAt = Date.now();
    }
  });
  if (!window._explainerDismissBound) {
    window._explainerDismissBound = true;
    document.addEventListener('click', () => { if (_tooltipEl) _tooltipEl.classList.remove('show', 'wide'); });
  }
}

// ──────────────────────────────────────────────────────────────────────────
// REP PROFILE MODAL — click a rep name on the leaderboard
// ──────────────────────────────────────────────────────────────────────────
function openRepProfileModal(repId) {
  const profile = state.allProfiles.find(p => p.id === repId) || state.profile;
  const repSales = dashboardSales().filter(s => s.rep_id === repId);
  const records = computeRepRecords(repId, repSales);
  const badges = computeBadges();
  const repBadges = [...(badges[repId] || [])];
  const leaderRow = computeLeaderboard('total').find(r => r.rep_id === repId);

  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

  const EXCLUDE = new Set(['cancelled', 'nsf', 'not_payable', 'reschedule', 'rejected']);
  const ytdSales = repSales.filter(s => !EXCLUDE.has(s.audit_status) && new Date(s.sold_date + 'T00:00') >= new Date(new Date().getFullYear(), 0, 1));
  const ytdRevenue = ytdSales.reduce((a, s) => a + Number(s.revenue_amount || 0), 0);

  // overflow-x clipped (per Isaac): a wide block inside must never let the
  // whole card pan sideways on a phone.
  const modal = el('div', { class: 'card w-full max-w-2xl p-6 my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)', overflowX: 'hidden' } },
    // Header
    el('div', { class: 'flex items-center justify-between mb-5' },
      el('button', { class: 'text-xs text-muted- hover:text-default transition', onclick: () => overlay.remove() }, '← Back'),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', onclick: () => overlay.remove() }, '×'),
    ),

    // Avatar + name + badges. No email here (kept private to the Users tab).
    // Clicking the avatar blows it up in a lightbox.
    el('div', { class: 'flex items-center gap-4 mb-5' },
      (() => {
        const av = el('button', {
          class: 'shrink-0 rounded-full transition',
          style: { lineHeight: '0', cursor: profile.avatar_url ? 'zoom-in' : 'default' },
          title: profile.avatar_url ? 'Click to enlarge' : undefined,
          onclick: () => {
            if (!profile.avatar_url) return;
            const lb = el('div', {
              class: 'modal-overlay',
              style: { zIndex: '10001', cursor: 'zoom-out' },
              onclick: () => lb.remove(),
            },
              el('img', {
                src: profile.avatar_url, alt: profile.full_name || 'Profile photo',
                style: { width: 'min(70vw, 420px)', height: 'min(70vw, 420px)', objectFit: 'cover',
                         borderRadius: '50%', boxShadow: '0 24px 80px rgba(0,0,0,.5)', border: '4px solid rgba(255,255,255,.9)' },
              }),
            );
            document.body.append(lb);
          },
        }, avatarNode(profile.avatar_url, profile.initials, 'w-16 h-16 text-lg'));
        return av;
      })(),
      el('div', { class: 'flex-1' },
        el('div', { class: 'text-xl font-bold flex items-center gap-2 flex-wrap' },
          profile.full_name,
          ...repBadges.map(code => badgeChip(code)),
        ),
        el('div', { class: 'text-xs text-muted- mt-0.5' }, roleLabel(profile.role)),
      ),
    ),

    // YTD Stats grid
    el('div', { class: 'grid grid-cols-3 sm:grid-cols-5 gap-3 mb-5' },
      ...([
        ['Sales', fmt.int(leaderRow?.count || 0)],
        ['Revenue', fmt.usd0(leaderRow?.revenue || 0)],
        ['Recurring ACV', fmt.usd0(leaderRow?.acv || 0)],
        ['MY %', fmt.pct(leaderRow?.my_pct || 0)],
        ['Rec Mix', fmt.pct(leaderRow?.rec_mix_pct || 0)],
      ].map(([label, value]) => el('div', { class: 'card-2 rounded-xl p-3 text-center border border-' },
        el('div', { class: 'text-[9px] uppercase tracking-widest text-muted- font-semibold' }, label),
        el('div', { class: 'text-lg font-bold tabular-nums mt-1' }, value),
      ))),
    ),

    // Personal records
    el('div', { class: 'mb-5' },
      el('h3', { class: 'text-base font-bold mb-2' }, 'Personal Records'),
      el('div', { class: 'grid grid-cols-3 gap-3' },
        recordStat('Best Day',   records.bestDay.revenue,   records.bestDay.count,   records.bestDay.date),
        recordStat('Best Week',  records.bestWeek.revenue,  records.bestWeek.count,  records.bestWeek.weekStart),
        recordStat('Best Month', records.bestMonth.revenue, records.bestMonth.count, records.bestMonth.month),
      ),
    ),

    // Badge collection
    repBadges.length > 0 && el('div', { class: 'mb-5' },
      el('h3', { class: 'text-base font-bold mb-2' }, 'Badges'),
      el('div', { class: 'flex flex-wrap gap-2' },
        ...repBadges.map(code => {
          const def = BADGE_DEFS[code];
          return def ? el('div', { class: 'flex items-center gap-2 px-3 py-2 rounded-xl border border-', style: { background: def.color + '10' } },
            el('span', { class: 'text-lg' }, def.emoji),
            el('div', {},
              el('div', { class: 'text-xs font-semibold' }, def.label),
              el('div', { class: 'text-[10px] text-muted-' }, def.desc),
            ),
          ) : null;
        }),
      ),
    ),

    // Recent sales
    el('div', {},
      el('h3', { class: 'text-base font-bold mb-2' }, 'Recent Sales'),
      repSales.length === 0
        ? el('div', { class: 'text-sm text-muted- italic' }, 'No sales logged yet.')
        : el('div', { class: 'scroll-x' },
            el('table', { class: 'w-full text-xs' },
              el('thead', { class: 'text-[9px] uppercase tracking-wider text-muted-' },
                el('tr', {},
                  el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Customer'),
                  el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Service'),
                  el('th', { class: 'text-right px-2 py-2 font-semibold' }, 'Revenue'),
                  el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Date'),
                  el('th', { class: 'text-left px-2 py-2 font-semibold' }, 'Status'),
                ),
              ),
              el('tbody', {},
                repSales.slice(0, 10).map(s => el('tr', { class: 'border-t border-' },
                  el('td', { class: 'px-2 py-2 font-medium' }, s.customer_name),
                  el('td', { class: 'px-2 py-2 text-muted-' }, nameFromId(state.serviceTypes, s.service_type_id)),
                  el('td', { class: 'px-2 py-2 text-right tabular-nums' }, fmt.usd(s.revenue_amount)),
                  el('td', { class: 'px-2 py-2 text-muted- tabular-nums' }, fmt.dateShort(s.sold_date)),
                  el('td', { class: 'px-2 py-2' }, statusChip(s.audit_status)),
                )),
              ),
            ),
          ),
    ),
  );

  overlay.append(modal);
  document.body.append(overlay);
}

function avatarNode(url, initials, sizeClass = 'w-10 h-10 text-xs') {
  if (url) {
    return el('img', {
      src: url, alt: initials || '',
      class: `${sizeClass} rounded-full object-cover shrink-0 border border-`,
      onerror: "this.style.display='none';this.nextSibling&&(this.nextSibling.style.display='flex')",
    });
  }
  return el('div', {
    class: `${sizeClass} rounded-full shrink-0 flex items-center justify-center font-bold uppercase`,
    style: { background: 'var(--accent)', color: 'var(--accent-text)' },
  }, (initials || '?').slice(0, 2));
}

// ──────────────────────────────────────────────────────────────────────────
// TODAY'S SALES PANEL — left side of the dashboard split
// Columns: TIME · REP · CUSTOMER · SALE TYPE · REVENUE
// ──────────────────────────────────────────────────────────────────────────
function todaysSalesPanel(windowSales, range) {
  // Most recent first — ALWAYS (per Isaac). CRM rows carry a floating
  // office-local wall clock while app-logged rows carry real UTC, so a naive
  // Date() compare interleaved them wrong. Put both on the display zone's
  // wall clock (the same clock the Time column shows) before comparing.
  const _dispTz0 = warRoomTz();
  const _wallMs = (s) => {
    if (s._crm && s.created_at) {
      const m = String(s.created_at).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      if (m) {
        const shift = (_TZ_RAW_OFFSET[_dispTz0] ?? 1) - _saleHourOffset(s._crmOffice);
        return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + shift, +m[5]);
      }
    }
    if (s.created_at) {
      try {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: _dispTz0, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(s.created_at)).map(x => [x.type, x.value]));
        return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
      } catch (e) { return new Date(s.created_at).getTime(); }
    }
    const d = String(s.sold_date || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return d ? Date.UTC(+d[1], +d[2] - 1, +d[3]) : 0;
  };
  const rows = [...windowSales].sort((a, b) => _wallMs(b) - _wallMs(a));

  const titleByRange = {
    today:      "Latest Sales",   // matches the TV Display (per Isaac)
    yesterday:  "Yesterday's Sales",
    week:       "This Week's Sales",
    last_week:  "Last Week's Sales",
    month:      "This Month's Sales",
    last_month: "Last Month's Sales",
    year:       "This Year's Sales",
    last_year:  "Last Year's Sales",
    all:        "All Sales",
    custom:     "Custom Range",
  };
  const title = titleByRange[state.dashDateRange] || "Sales";

  const header = el('div', { class: 'px-5 py-3 flex items-center justify-between border-b', style: { borderColor: 'var(--border)' } },
    el('h3', { class: 'text-base font-bold' }, title),
    rows.length > 0 && el('span', { class: 'text-xs text-muted-' }, rows.length + ''),
  );

  if (rows.length === 0) {
    return el('div', { class: 'card overflow-hidden flex flex-col' },
      header,
      el('div', { class: 'flex-1 flex items-center justify-center py-16 text-muted- text-sm' }, 'No sales'),
    );
  }

  // ACV helper
  const saleAcv = (s) => {
    if (s._crm) return Number(s.revenue_amount || 0); // CRM contract value is exact
    const init = Number(s.initial_amount || 0);
    const rec  = Number(s.monthly_amount || 0);
    if (s.pay_per_service) {
      return init + Number(s.num_services || 0) * rec;
    }
    return init + rec * 12;
  };

  // Resolve contract type name — prefer contract_type_id, fallback to contract_months
  // Four buckets only — 12 Mo / 18 Mo / 24 Mo / One-Time — for EVERY row,
  // CRM-synced and manually logged upsells alike.
  const _ctBucket = (m) => m >= 21 ? '24 Mo' : m >= 15 ? '18 Mo' : '12 Mo';
  const contractTypeName = (s) => {
    const svcNm = String(s._crmService || nameFromId(state.serviceTypes, s.service_type_id) || '').trim();
    // Sentricon is ALWAYS a 12-month program (per Isaac). Anything else on a
    // Sentricon account is a data error — the audit queue flags it.
    if (/sentricon/i.test(svcNm)) return '12 Mo';
    const m = Number(s.contract_months);
    if (m > 1) return _ctBucket(m);
    if (s._crm) {
      // CRM has no agreement length on this subscription. Before calling it
      // One-Time, check the service Lifecycle config — recurring services
      // default to the 12 Mo bucket. Durable fix: set the agreement length
      // on the sub in FieldRoutes.
      try {
        const rec = (typeof reportingServiceRecurringMap === 'function') ? reportingServiceRecurringMap() : null;
        if (rec && svcNm && rec.get(svcNm)) return '12 Mo';
      } catch (e) { /* fall through */ }
    }
    return 'One-Time';
  };

  return el('div', { class: 'card overflow-hidden flex flex-col flex-1', style: { maxHeight: '480px' } },
    header,
    // ~10 rows visible, the rest scroll in place (per Isaac).
    // Fixed column layout so the feed never needs a sideways scroll (per
    // Isaac): Time / Contract / ACV get fixed widths, Rep + Service share
    // the rest and ellipsize.
    el('div', { class: 'flex-1', style: { minHeight: '0', overflowY: 'auto', overflowX: 'hidden' } },
      el('table', { class: 'w-full text-[11px]', style: { tableLayout: 'fixed' } },
        el('colgroup', {},
          el('col', { style: { width: '58px' } }), el('col', { style: { width: '30%' } }), el('col', {}),
          el('col', { style: { width: '54px' } }), el('col', { style: { width: '62px' } })),
        el('thead', { class: 'text-[9px] uppercase tracking-wider text-muted-', style: { position: 'sticky', top: '0', background: 'var(--card)', zIndex: '1' } },
          el('tr', {},
            el('th', { class: 'text-left pl-3 pr-1 py-1.5 font-semibold', title: 'Shown in ' + (_TZ_SHORT[warRoomTz()] || 'MT') + ' — change your time zone under the gear → My Settings' }, 'Time'),
            el('th', { class: 'text-left px-1 py-1.5 font-semibold' }, 'Rep'),
            el('th', { class: 'text-left px-1 py-1.5 font-semibold' }, 'Service'),
            el('th', { class: 'text-left px-1 py-1.5 font-semibold' }, 'Contract'),
            el('th', { class: 'text-right pr-3 py-1.5 font-semibold' }, 'Contract value'),
          ),
        ),
        el('tbody', {},
          // First 25 by default; Show more reveals in batches. Totals above
          // always count every row regardless of what's rendered.
          rows.slice(0, state._dashFeedLimit || 25).map(s => {
            const rep = state.allProfiles.find(p => p.id === s.rep_id)
              || (s._crm ? null : state.profile);
            const crmName = flipLastFirst(s._crmRep || '');   // CRM exports "Last, First"
            const first = rep ? (rep.full_name || '').split(' ')[0] : (crmName.split(' ')[0] || '—');
            const crmInitials = crmName ? crmName.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?';
            // CRM rows carry a FLOATING office-local wall-clock (built in the
            // bridge) — shift it into the display zone by offset difference.
            // App-logged rows carry a real UTC timestamp — format directly.
            const _dispTz = warRoomTz();
            let timeStr = '—';
            if (s._crm && s.created_at) {
              const m = String(s.created_at).match(/T(\d{2}):(\d{2})/);
              if (m) {
                const shift = (_TZ_RAW_OFFSET[_dispTz] ?? 1) - _saleHourOffset(s._crmOffice);
                const h = (Number(m[1]) + shift + 24) % 24;
                timeStr = (h % 12 || 12) + ':' + m[2] + (h >= 12 ? 'p' : 'a');
              }
            } else if (s.created_at) {
              try { timeStr = new Date(s.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: _dispTz }); }
              catch (e) { timeStr = new Date(s.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
              timeStr = timeStr.replace(/\s*AM$/i, 'a').replace(/\s*PM$/i, 'p');
            }
            const svcName = nameFromId(state.serviceTypes, s.service_type_id);
            // (The "⏳ syncing" chip is retired here — per Isaac. The row is
            // counted immediately either way; the CRM copy replaces it on sync.)
            const pendingChip = null;
            const ctName  = contractTypeName(s);
            const _ell = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
            return el('tr', { class: 'border-t border-' },
              el('td', { class: 'pl-3 pr-1 py-2 text-muted- tabular-nums whitespace-nowrap' }, timeStr),
              el('td', { class: 'px-1 py-2', style: _ell },
                el('div', { class: 'flex items-center gap-1.5 min-w-0' },
                  avatarNode(rep?.avatar_url, rep?.initials || crmInitials, 'w-5 h-5 text-[8px]'),
                  el('span', { class: 'font-medium', style: _ell }, first),
                ),
              ),
              el('td', { class: 'px-1 py-2 text-muted-', style: _ell, title: (svcName && svcName !== '—') ? svcName : (s._crmService || '') }, (svcName && svcName !== '—') ? svcName : (s._crmService || '—'), pendingChip),
              el('td', { class: 'px-1 py-2 text-muted- whitespace-nowrap' }, ctName),
              el('td', { class: 'pr-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap' }, fmt.usd0(saleAcv(s))),
            );
          }),
        ),
      ),
      rows.length > (state._dashFeedLimit || 25) && el('button', {
        class: 'w-full px-2.5 py-1 text-center text-[11px] font-semibold border-t border- cursor-pointer transition hover:brightness-95',
        style: { color: 'var(--accent)' },
        onclick: () => { state._dashFeedLimit = (state._dashFeedLimit || 25) + 50; mountApp(); },
      }, 'Show more · ' + fmt.int(rows.length - (state._dashFeedLimit || 25)) + ' remaining'),
    ),
  );
}

function leaderboardSection(range) {
  // Loyalty reps sell renewals — their board opens on Renewals (once per
  // session; the pill still switches).
  if (!state._lbTabInit) { state._lbTabInit = true; if (typeof scorecardDeptOf === 'function' && scorecardDeptOf(state.profile) === 'loyalty' && !isAdminRole(state.profile?.role)) state.dashLeaderTab = 'renewals'; }
  // Scoped to the dashboard's date filter (defaults to Today) — one filter
  // drives the whole page: cards, feed, and leaderboard.
  // Only reps with a recorded sale in the selected window rank — no
  // "No sales" filler rows (on Today that's usually just a name or two).
  const rowsAll = computeLeaderboard(state.dashLeaderTab, range || getDateRange(state.dashDateRange)).filter(r => r.count > 0);
  // Per-rep show/hide for this board. Session-only on purpose: a filter you
  // set and forget is how a rep goes missing without anyone noticing, so it
  // resets on reload and the button reads "N/M" the whole time it is on.
  // Keyed on rep_id, falling back to the name for CRM sellers with no app
  // account (r._noProfile), whose rep_id is synthetic.
  const _lbKey = (r) => String(r.rep_id || r.full_name || '');
  // Inclusion model (per Isaac): nothing ticked = everyone shows; tick reps
  // and ONLY those reps show. Session-only so a forgotten filter can't
  // quietly hide someone across reloads.
  if (!(state.dashLeaderOnly instanceof Set)) state.dashLeaderOnly = new Set();
  const lbOnly = state.dashLeaderOnly;
  const rows = lbOnly.size ? rowsAll.filter(r => lbOnly.has(_lbKey(r))) : rowsAll;
  const empty = rows.length === 0;
  const repBadges = computeBadges();

  const setSort = (k) => { state.dashLeaderSort = k; mountApp(); };
  const sortIndicator = () => '';   // arrows retired app-wide — active header is highlighted instead
  const sortHl = (k) => state.dashLeaderSort === k ? { color: 'var(--accent)', fontWeight: '800' } : {};

  return el('div', { class: 'card overflow-hidden flex flex-col flex-1', style: { maxHeight: '480px' } },
    // Header with tabs
    el('div', { class: 'flex items-center justify-between px-4 py-3 flex-wrap gap-3 border-b border-' },
      el('h2', { class: 'text-base font-bold' }, 'Leaderboard'),
      el('div', { class: 'flex items-center gap-2 flex-wrap', style: { flex: '1 1 auto' } },
        // All three header controls share one 26px box (per Isaac).
        el('div', { class: 'pill-tabs lb-pills', style: { height: '26px', boxSizing: 'border-box', alignItems: 'center' } },
          ...[['total','Total'],['new','New'],['renewals','Renewals']].map(([k, label]) =>
            el('button', {
              'data-active': state.dashLeaderTab === k,
              onclick: () => { state.dashLeaderTab = k; mountApp(); },
            }, label),
          ),
        ),
        // Phone metric picker rides in the header with the tabs (per Isaac).
        (() => {
          const ph = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
          if (!ph) return null;
          const opts = [['sales', 'Sales'], ['initial', 'Initial'], ['revenue', 'Revenue'], ['recurring', 'Rec. Rev'], ['ots', 'OTS Rev'], ['acv', 'Weighted ACV'], ['auto_pay', 'Auto Pay %'], ['my_pct', 'Multi-Year %'], ['rec_mix_pct', 'Rec Mix %']];
          const cur = state._lbMobileCol || 'revenue';
          // Same 26px box as the pills + Reps button; sits LAST (far right,
          // per Isaac) via flex order so Reps lands between the tabs and it.
          return el('select', {
            class: 'border px-2 text-[11px] font-semibold',
            style: { borderColor: 'var(--border-2)', background: 'var(--card-2)', color: 'var(--text)', height: '26px', lineHeight: '26px', padding: '0 22px 0 8px', borderRadius: '0', order: '3', boxSizing: 'border-box', margin: '0 0 0 auto' },
            onchange: (e) => { state._lbMobileCol = e.target.value; mountApp(); },
          }, ...opts.map(([k, l]) => el('option', { value: k, selected: cur === k }, l)));
        })(),
        // Rep filter — add/remove individual reps from the board. Same box
        // as the pill group beside it (square, 26px tall).
        (() => {
          const on = lbOnly.size > 0;
          const btn = el('button', {
            class: 'border px-2.5 font-semibold transition hover:brightness-95 whitespace-nowrap',
            style: { fontSize: '11px', borderColor: on ? 'var(--accent)' : 'var(--border-2)', color: on ? 'var(--accent)' : 'var(--text-muted)', height: '26px', lineHeight: '24px', borderRadius: '0', background: 'var(--card-2)', boxSizing: 'border-box' },
            title: 'Tick reps to show only them on this leaderboard',
            onclick: (e) => { e.stopPropagation(); state.dashLeaderFilterOpen = !state.dashLeaderFilterOpen; mountApp(); },
          }, on ? ('Reps ' + rows.length + '/' + rowsAll.length) : 'Reps');
          if (!state.dashLeaderFilterOpen) return el('span', { style: { position: 'relative' } }, btn);
          const bulk = (label, color, fn) => el('button', {
            class: 'text-[10px] font-bold transition hover:brightness-95',
            style: { color: color, background: 'transparent' },
            onclick: () => { fn(); mountApp(); },
          }, label);
          const panel = el('div', {
            class: 'card',
            style: { minWidth: '210px', padding: '8px', boxShadow: 'var(--shadow-lg)' },
          },
            el('div', { class: 'flex items-center justify-between gap-2 px-1 pb-2' },
              el('span', { class: 'text-[10px] uppercase tracking-widest text-muted- font-bold' }, 'Show reps'),
              el('div', { class: 'flex items-center gap-2' },
                bulk('All', 'var(--accent)', () => rowsAll.forEach(r => lbOnly.add(_lbKey(r)))),
                bulk('Clear', 'var(--text-muted)', () => lbOnly.clear()))),
            rowsAll.length === 0
              ? el('div', { class: 'px-1 py-2 text-[11px] text-muted-' }, 'No reps with sales in this window.')
              : el('div', { class: 'flex flex-col', style: { maxHeight: '260px', overflowY: 'auto' } },
                  ...rowsAll.map(r => {
                    const k = _lbKey(r);
                    const isOn = lbOnly.has(k);
                    const cb = el('input', { type: 'checkbox', style: { cursor: 'pointer', flexShrink: '0', accentColor: 'var(--accent)' } });
                    if (isOn) cb.setAttribute('checked', '');
                    cb.checked = isOn;
                    cb.onchange = () => { if (cb.checked) lbOnly.add(k); else lbOnly.delete(k); mountApp(); };
                    return el('label', { class: 'flex items-center gap-2 px-1 py-1.5 rounded-lg cursor-pointer text-xs' },
                      cb, el('span', { class: 'truncate' }, r.full_name || r.first_name));
                  })));
          _anchorPopover(panel, btn, 'right');
          return el('span', { style: { position: 'relative' } }, btn, panel);
        })(),
      ),
    ),
    // Table — one column definition drives desktop (all columns) and phones
    // (Revenue by default, every other metric behind a dropdown — per Isaac).
    (() => {
      const th = (key, label, title, cls) => el('th', { class: (cls || 'text-right px-2 py-2') + ' cursor-pointer select-none hover:text-default', style: sortHl(key), title: title || undefined, onclick: () => setSort(key) }, label);
      const td = (v, cls) => el('td', { class: 'px-2 py-2 text-right tabular-nums ' + (cls || '') }, v);
      // Drill-down (per Isaac, Sep 23): click a rep's Sales count (or the
      // RIDD total) to list every sale behind it — customer #, term, service,
      // office, source, value — so the board reconciles against FieldRoutes.
      // r = a rep row; null = the pinned RIDD total (every row pooled).
      const tdDrill = (v, r, key, cls) => el('td', {
        class: 'px-2 py-2 text-right tabular-nums cursor-pointer hover:underline ' + (cls || ''),
        title: 'See the sales behind this number',
        onclick: (e) => { e.stopPropagation(); openLeaderDrill(r ? r : { full_name: lbOnly.size ? 'Total' : 'RIDD', _sales: rows.flatMap(x => x._sales || []) }); },
      }, v);
      const LB_COLS = [
        { key: 'sales',       label: 'Sales',     total: (t) => tdDrill(fmt.int(t.count), null, 'sales'),                   row: (r) => tdDrill(fmt.int(r.count), r, 'sales') },
        { key: 'initial',     label: 'Initial',   title: 'Average initial invoice per sale', total: (t) => td(t.count ? fmt.usd0(t.initSum / t.count) : '—'), row: (r) => td(fmt.usd0(r.initial), 'text-muted-') },
        { key: 'revenue',     label: 'Revenue',   total: (t) => td(fmt.usd0(t.revenue)),                                   row: (r) => td(fmt.usd0(r.revenue), 'font-semibold') },
        { key: 'recurring',   label: 'Rec. Rev',  title: 'Contract revenue only — total revenue minus one-time service revenue', total: (t) => td(fmt.usd0(t.recurring)), row: (r) => td(fmt.usd0(r.recurring), 'text-muted-') },
        { key: 'ots',         label: 'OTS Rev',   title: 'One-time service revenue (no contract months)', total: (t) => td(t.ots > 0 ? fmt.usd0(t.ots) : '—'), row: (r) => td(r.ots > 0 ? fmt.usd0(r.ots) : '—', 'text-muted-') },
        { key: 'acv',         label: 'Weighted ACV', title: 'Average contract value across ALL sales, one-time services included', total: (t) => td(t.count ? fmt.usd0(t.revenue / t.count) : '—'), row: (r) => td(fmt.usd0(r.acv), 'text-muted-') },
        { key: 'auto_pay',    label: 'APay %',    title: 'Sales on auto-pay ÷ CRM-synced sales (manual upsell logs don’t carry the field)', total: (t) => td(t.apN ? fmt.pct(t.apW / t.apN) : '—'), row: (r) => td(r.auto_pay_pct == null ? '—' : fmt.pct(r.auto_pay_pct), 'text-muted-') },
        { key: 'my_pct',      label: 'MY %',      title: 'Multi-year contracts (18+ mo) / all contract sales', total: (t) => td(t.count ? fmt.pct(t.myW / t.count) : '—'), row: (r) => td(fmt.pct(r.my_pct)) },
        { key: 'rec_mix_pct', label: 'Rec Mix %', title: '12/18/24-mo contracts / (contracts + one-time services)', cls: 'text-right pl-2 pr-4 py-2', total: (t) => td(t.count ? fmt.pct(t.mixW / t.count) : '—', 'pr-4'), row: (r) => td(fmt.pct(r.rec_mix_pct), 'pr-4') },
      ];
      const phone = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch { return false; } })();
      const pick = phone ? (LB_COLS.find(c => c.key === state._lbMobileCol) || LB_COLS.find(c => c.key === 'revenue')) : null;
      const cols = pick ? [pick] : LB_COLS;
      const totals = rows.reduce((a, r) => ({
        count: a.count + (r.count || 0), revenue: a.revenue + (r.revenue || 0),
        recurring: a.recurring + (r.recurring || 0), ots: a.ots + (r.ots || 0),
        initSum: a.initSum + (r.initial || 0) * (r.count || 0),
        myW: a.myW + (r.my_pct || 0) * (r.count || 0), mixW: a.mixW + (r.rec_mix_pct || 0) * (r.count || 0),
        apW: a.apW + (r.auto_pay_pct != null ? r.auto_pay_pct * (r.count || 0) : 0),
        apN: a.apN + (r.auto_pay_pct != null ? (r.count || 0) : 0),
      }), { count: 0, revenue: 0, recurring: 0, ots: 0, initSum: 0, myW: 0, mixW: 0, apW: 0, apN: 0 });
      const stick = (left) => ({ position: 'sticky', left, background: 'var(--card-2)', zIndex: 1 });
      return el('div', {},
        // Past ~6 reps the board scrolls inside a fixed-height box (per
        // Isaac) so the card stays the same size as the Latest Sales feed.
        // Phones: iOS Safari doesn't pass the card's max-height down through the
        // flex column, so the box grew to the full table and the card clipped it
        // — nothing scrolled (per Isaac, Sep 22). Cap the scroll box itself.
        el('div', { class: (phone ? '' : 'scroll-x ') + 'flex-1', style: { minHeight: '0', overflowY: 'auto', overflowX: phone ? 'hidden' : undefined, maxHeight: phone ? '400px' : undefined, WebkitOverflowScrolling: 'touch', overscrollBehaviorY: 'contain' } },
          // Phones: one metric column, so the table fits the card exactly
          // (fit-table keeps it a real fixed-layout table — no sideways drift).
          el('table', { class: 'w-full text-xs' + (phone ? ' fit-table' : ''), style: phone ? { tableLayout: 'fixed' } : {} },
            el('thead', { class: 'text-[9px] uppercase tracking-wider text-muted-', style: { position: 'sticky', top: '0', background: 'var(--card)', zIndex: '3' } },
              el('tr', {},
                el('th', { class: 'text-left pl-4 pr-1 py-2', style: { position: 'sticky', left: '0', background: 'var(--card)', zIndex: 2, minWidth: '40px', width: '40px' } }, '#'),
                el('th', { class: 'text-left px-2 py-2', style: { position: 'sticky', left: '40px', background: 'var(--card)', zIndex: 2 } }, 'Rep'),
                ...cols.map(c => th(c.key, c.label, c.title, c.cls)))),
            el('tbody', {},
              rows.length ? el('tr', { class: 'border-b-2 tabular-nums font-black', style: { borderColor: 'var(--border-2)', background: 'var(--card-2)' } },
                el('td', { class: 'pl-4 pr-1 py-2 text-base leading-none', style: Object.assign({ minWidth: '40px', fontFamily: 'Georgia, "Times New Roman", serif' }, stick('0')) }, '𝕽'),
                el('td', { class: 'px-2 py-2 whitespace-nowrap', style: stick('40px') },
                  lbOnly.size ? 'Total' : 'RIDD',
                  el('span', { class: 'text-[10px] text-muted- ml-1.5 font-normal' }, rows.length + ' rep' + (rows.length === 1 ? '' : 's'))),
                ...cols.map(c => c.total(totals))) : null,
              rows.map((r, i) => {
                const isMe = r.rep_id === state.profile.id;
                return el('tr', {
                  class: 'border-t border- hover:brightness-95 transition',
                  style: isMe ? { background: 'rgba(223,100,58,.08)' } : {},
                },
                  el('td', {
                    class: 'pl-4 pr-1 py-2 font-bold tabular-nums' + (i === 0 && r.count > 0 ? ' text-base' : ''),
                    style: Object.assign({ position: 'sticky', left: '0', background: 'var(--card)', zIndex: 1, minWidth: '40px' }, i === 0 && r.count > 0 ? { color: 'var(--accent)' } : {}),
                  }, i + 1),
                  el('td', { class: 'px-2 py-2', style: { position: 'sticky', left: '40px', background: 'var(--card)', zIndex: 1 } },
                    el('div', {
                      class: 'flex items-center gap-2 cursor-pointer',
                      onclick: () => openDashboardPlayerCard(r.rep_id),
                      title: 'Open ' + (r.full_name || r.first_name) + '\'s player card',
                    },
                      avatarNode(r.avatar_url, r.initials, 'w-7 h-7 text-[9px]'),
                      el('div', { class: 'flex-1 min-w-0' },
                        el('div', { class: 'font-semibold' + (r._noProfile ? '' : ' hover:underline') }, r.full_name || r.first_name),
                        (repBadges[r.rep_id] || []).length > 0 && el('div', { class: 'flex items-center gap-1 flex-wrap mt-0.5' },
                          ...[...(repBadges[r.rep_id] || [])].map(code => badgeChip(code)))))),
                  r.count === 0
                    ? el('td', { class: 'px-2 py-2 text-subtle- italic', colspan: String(cols.length) }, 'No sales')
                    : cols.map(c => c.row(r)));
              })))));
    })(),
    empty && el('div', { class: 'px-5 py-3 text-xs text-muted- border-t border-' }, 'No sales in this window yet — first one on the board takes #1'),
  );
}

function leaderboardTable(rows) {
  // Legacy wrapper for any old callers. New code should call leaderboardSection().
  return leaderboardSection();
  // unreachable old code kept for reference
  if (!rows.length) return el('div', { class: 'card p-6 text-center text-muted- text-sm' }, 'Leaderboard will show up once sales are approved this month.');
  const sorted = [...rows].sort((a, b) => Number(b.approved_revenue) - Number(a.approved_revenue));
  return el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'scroll-x' },
      el('table', { class: 'w-full text-sm' },
        el('thead', { class: 'text-[10px] uppercase tracking-widest text-muted-', style: { background: 'var(--card-2)' } },
          el('tr', {},
            el('th', { class: 'text-left px-4 py-2 w-10' }, '#'),
            el('th', { class: 'text-left px-4 py-2' }, 'Rep'),
            el('th', { class: 'text-left px-4 py-2 desktop-only' }, 'Office'),
            el('th', { class: 'text-right px-4 py-2' }, 'Sales'),
            el('th', { class: 'text-right px-4 py-2' }, 'Revenue'),
          ),
        ),
        el('tbody', {},
          sorted.map((r, i) => {
            const isMe = r.rep_id === state.profile.id;
            return el('tr', { class: 'border-t', style: isMe ? { borderColor: 'var(--border)', background: 'rgba(223,100,58,.10)' } : { borderColor: 'var(--border)' } },
              el('td', { class: 'px-4 py-2.5 font-bold tabular-nums', style: i === 0 ? { color: 'var(--accent)' } : {} }, i + 1),
              el('td', { class: 'px-4 py-2.5 font-medium' }, r.full_name + (isMe ? ' (you)' : '')),
              el('td', { class: 'px-4 py-2.5 text-muted- desktop-only' }, r.office || '—'),
              el('td', { class: 'px-4 py-2.5 text-right tabular-nums' }, fmt.int(r.approved_sales)),
              el('td', { class: 'px-4 py-2.5 text-right tabular-nums font-medium' }, fmt.usd0(r.approved_revenue)),
            );
          }),
        ),
      ),
    ),
  );
}

function statusChip(s) {
  const cls = {
    pending:        'chip-pending',
    serviced:       'chip-serviced',
    cancelled:      'chip-rejected',
    below_minimums: 'chip-below',
    nsf:            'chip-nsf',
    not_payable:    'chip-below',
    reschedule:     'chip-pending',
    re_audit:       'chip-below',
    // Legacy aliases
    approved:       'chip-approved',
    rejected:       'chip-rejected',
  }[s] || 'chip-pending';
  const label = {
    below_minimums: 'Below Min',
    nsf:            'NSF',
    not_payable:    'Not Payable',
    reschedule:     'Reschedule',
    re_audit:       'Re-Audit',
  }[s] || (s || '').replace('_', ' ');
  return el('span', { class: 'chip ' + cls }, label);
}

function nameFromId(list, id) { return list.find(x => x.id === id)?.name || '—'; }
function idFromName(list, name) { return list.find(x => x.name === name)?.id; }

// ── Revenue Goal / pacer card (Department ⇄ Individual). Shared by the
// Office Staff dashboard and the Loyalty dashboard (per Isaac, Sep 23):
// opts.loyalty = loyalty reps only, RENEWAL revenue vs the renewal goal.
function dashboardGoalCard(range, opts) {
  opts = opts || {}; const LOY = !!opts.loyalty;
    // These were viewDashboard's locals before the card was extracted:
    const daysLeft = daysLeftInGoalPeriod(getGoalForContext());
    const { newRevenue, renewalRevenue } = (() => {
      const EX = new Set(['cancelled', 'nsf', 'not_payable', 'reschedule', 'rejected']);
      const rIds = new Set((state.sources || []).filter(x => sourceIsRenewal(x)).map(x => x.id));
      const isR = (x) => x._crmRenewal ?? rIds.has(x.source_id);
      let n = 0, r = 0;
      for (const x of dashboardSales()) {
        if (EX.has(x.audit_status)) continue;
        const d = new Date(x.sold_date + 'T00:00');
        if (isNaN(d) || d < range.start || d > range.end) continue;
        if (isR(x)) r += Number(x.revenue_amount || 0); else n += Number(x.revenue_amount || 0);
      }
      return { newRevenue: n, renewalRevenue: r };
    })();
    const now2 = new Date();
    const dayOfYear = Math.floor((now2 - new Date(now2.getFullYear(), 0, 0)) / 86400000);
    const expectedPct = dayOfYear / 365;   // even time — no longer drives the bars (seasonal pace below); kept for reference
    const paceMarkerPct = Math.min(100, expectedPct * 100);

    // Targets from Goals settings
    const g = state.companyGoal;
    const newTarget     = g.new_amount     || Math.round(g.amount * 0.75);
    const renewalTarget = g.renewal_amount || Math.round(g.amount * 0.25);

    // ── Seasonal year-shape (per Isaac): July carries ~5× January, so an
    // even-time marker calls September "ahead" on seasonality alone. Both
    // the Department bars and the Individual view now judge pace against
    // the Goals tab's monthly allocation (falls back to the IS curve).
    const _shapeOf = (monthly) => {
      const m = Array.isArray(monthly) && monthly.length === 12 ? monthly.map(Number) : null;
      const arr = (m && m.some(v => v > 0)) ? m : (typeof IS_SEASONAL !== 'undefined' ? IS_SEASONAL : Array(12).fill(1));
      const tot = arr.reduce((a, b) => a + (b || 0), 0) || 1;
      return arr.map(v => (v || 0) / tot);
    };
    const _dimOf = (y, mi) => new Date(y, mi + 1, 0).getDate();
    const _isoOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    // Selling day = Mon–Fri, company holidays off (weekends are bonus — same rule as the weekday goal).
    const _isSellingDay = (d) => { const w = d.getDay(); if (w === 0 || w === 6) return false; return !(typeof companyHolidayFor === 'function' && companyHolidayFor(_isoOf(d))); };
    const _sellingDaysInMonth = (y, mi) => { let n = 0; for (let d = 1; d <= _dimOf(y, mi); d++) if (_isSellingDay(new Date(y, mi, d))) n++; return n; };
    const _sellingDaysBetween = (a, b) => { let n = 0; const d = new Date(a.getFullYear(), a.getMonth(), a.getDate()); const end = new Date(b.getFullYear(), b.getMonth(), b.getDate()); while (d <= end) { if (_isSellingDay(d)) n++; d.setDate(d.getDate() + 1); } return n; };
    // Seasonal share of the year that "should" be sold by a date (whole months before it + this month pro-rated by selling days).
    const _seasonalPctAt = (shape, d) => {
      const mi = d.getMonth(), y = d.getFullYear();
      const done = _sellingDaysBetween(new Date(y, mi, 1), d), tot = _sellingDaysInMonth(y, mi) || 1;
      return shape.slice(0, mi).reduce((a, b) => a + b, 0) + shape[mi] * Math.min(1, done / tot);
    };
    const _hasMonthly = (monthly) => Array.isArray(monthly) && monthly.length === 12 && monthly.some(v => Number(v) > 0);
    const _monthTargetOf = (monthly, annual, mi) => _hasMonthly(monthly) ? Number(monthly[mi]) || 0 : annual * _shapeOf(monthly)[mi];
    // Goal dollars for one calendar day: the month's allocation spread over its selling days (weekends/holidays = $0).
    const _dayGoal = (monthly, annual, d) => _isSellingDay(d) ? _monthTargetOf(monthly, annual, d.getMonth()) / (_sellingDaysInMonth(d.getFullYear(), d.getMonth()) || 1) : 0;
    const _goalBetween = (monthly, annual, a, b) => { let t = 0; const d = new Date(a.getFullYear(), a.getMonth(), a.getDate()); const end = new Date(b.getFullYear(), b.getMonth(), b.getDate()); while (d <= end) { t += _dayGoal(monthly, annual, d); d.setDate(d.getDate() + 1); } return t; };
    // Month-to-date actuals by bucket (the annual bars are YTD; the catch-up and projection need MTD).
    const _mtd = (() => {
      const EX = new Set(['cancelled', 'nsf', 'not_payable', 'reschedule', 'rejected']);
      const m0 = new Date(now2.getFullYear(), now2.getMonth(), 1);
      const rIds = new Set((state.sources || []).filter(x => sourceIsRenewal(x)).map(x => x.id));
      const isR = (x) => x._crmRenewal ?? rIds.has(x.source_id);
      const t = { new: 0, renewal: 0 };
      for (const x of dashboardSales()) { if (EX.has(x.audit_status)) continue; const d = new Date(x.sold_date + 'T00:00'); if (isNaN(d) || d < m0) continue; t[isR(x) ? 'renewal' : 'new'] += Number(x.revenue_amount || 0); }
      return t;
    })();

    // DEPARTMENT numbers for everyone (per Isaac): reps were seeing their
    // PERSONAL YTD racing the department's $4M goal (-98% "behind"). The
    // Department pacer always shows the whole department; personal numbers
    // live in the Individual toggle.
    const ytdDept = goalYtdRevenue(true);

    // Progress bars for New and Renewal
    const progressBars = [
      { label: 'New Revenue',     actual: ytdDept.new,     target: newTarget,     color: '#DF643A' },
      { label: 'Renewal Revenue', actual: ytdDept.renewal, target: renewalTarget, color: '#5F6C5B' },
    ];

    // Total Revenue distribution bar (stacked: New | Renewal)
    const totalActual = ytdDept.total;
    const newPctOfTotal = totalActual > 0 ? (ytdDept.new / totalActual * 100) : 50;
    const renewalPctOfTotal = totalActual > 0 ? (ytdDept.renewal / totalActual * 100) : 50;

    // ── Department ⇄ Individual toggle — Individual shows every rep's YTD
    // against the personal goal they set (⚙ My Settings) or an admin set
    // for them, with the same year-pace marker as the department bars. ──
    // opts.streams (Oct 6): another dashboard hands in its own stream(s) — D2D Sales and Technicians reuse this card with their own revenue + goal, no Individual view.
    // opts.simple (per Isaac, Oct 16 — the Indicators dashboards): just the two goal bars, no Individual table, no stats row.
    const _simple = !!opts.simple && !LOY;
    const goalMode = (opts.streams || _simple) ? 'dept' : LOY ? 'reps' : (state.dashGoalMode === 'reps' ? 'reps' : 'dept');
    // Toggle stays pinned right on phones too (per Isaac): the longer
    // Individual title gets flex-1 / min-w-0 so it wraps instead of
    // shoving the toggle around.
    const goalHeader = el('div', { class: 'flex items-center justify-between gap-2 mb-2' },
      el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold flex-1 min-w-0', style: { color: 'var(--text-subtle)' } },
        LOY ? 'Loyalty Revenue Pacer · YTD renewal revenue' : goalMode === 'reps' ? 'Individual Revenue Pacer · YTD new revenue' : 'Revenue Pacer'),
      LOY ? null : el('div', { class: 'inline-flex rounded-lg border overflow-hidden shrink-0 ml-auto', style: { borderColor: 'var(--border-2)' } },
        ...[['dept', 'Department'], ['reps', 'Individual']].map(([v, l]) => el('button', {
          class: 'px-2.5 py-1 text-[11px] font-semibold transition',
          style: goalMode === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' },
          title: v === 'reps' ? 'Each rep\'s YTD revenue vs their individual goal' : 'Department totals vs the company goal',
          onclick: () => { state.dashGoalMode = v; mountApp(); },
        }, l))));

    if (goalMode === 'reps') {
      // ── Seasonal pace (per Isaac): "even pace" is wrong for this
      // business — July carries ~5× January. The year-shape comes from
      // the Goals tab's monthly NEW allocation (falls back to the IS
      // seasonal curve), so a rep is judged against the months as
      // they're actually weighted, and today's catch-up number asks for
      // more during the busy season.
      const _shape = _shapeOf(LOY ? g.monthly_renewal : g.monthly_new);
      const _mi = now2.getMonth();
      const seasonalPct = _seasonalPctAt(_shape, now2);   // same math as the Department bars
      const seasonalPctMonthEnd = _shape.slice(0, _mi + 1).reduce((a, b) => a + b, 0);
      const seasonalMarkerPct = Math.min(100, seasonalPct * 100);
      const EXCLUDE2 = new Set(['cancelled', 'nsf', 'not_payable', 'reschedule', 'rejected']);
      const jan1 = new Date(now2.getFullYear(), 0, 1);
      // Goals are NEW-revenue goals (per Isaac) — split each rep's YTD so
      // the bar races new business only; renewal production shows as a
      // muted "+$X renewal" so it isn't invisible, just not goal credit.
      const _renIds = new Set((state.sources || []).filter(s => sourceIsRenewal(s)).map(s => s.id));
      const _isRenS = (s) => s._crmRenewal ?? _renIds.has(s.source_id);
      // Quarterly quota (per Isaac, Sep 23): each rep's share of THIS quarter
      // = annual goal × the quarter's weight in the seasonal shape (the same
      // numbers the Goals tab's Quarterly quotas table shows), raced by
      // quarter-to-date new revenue with its own pace marker.
      const _qi = Math.floor(_mi / 3), _qStart = new Date(now2.getFullYear(), _qi * 3, 1), _qEnd = new Date(now2.getFullYear(), _qi * 3 + 3, 0);
      const _qShare = _shape.slice(_qi * 3, _qi * 3 + 3).reduce((a, b) => a + b, 0);
      const _qBefore = _shape.slice(0, _qi * 3).reduce((a, b) => a + b, 0);
      const _qPace = _qShare > 0 ? Math.max(0, Math.min(1, (seasonalPct - _qBefore) / _qShare)) : 0;   // how far through the quarter's weighted goal today sits
      const _qLabel = 'Q' + (_qi + 1);
      const ytdByRep = {}, renByRep = {}, qtdByRep = {};
      for (const s of dashboardSales()) {
        if (EXCLUDE2.has(s.audit_status)) continue;
        const d = s.sold_date ? new Date(s.sold_date + 'T00:00') : null;
        if (!d || isNaN(d) || d < jan1) continue;
        const amt = Number(s.revenue_amount || 0);
        const _counts = LOY ? _isRenS(s) : !_isRenS(s);   // loyalty pacer = renewal revenue; inside sales = new revenue
        if (!_counts) renByRep[s.rep_id] = (renByRep[s.rep_id] || 0) + amt;
        else { ytdByRep[s.rep_id] = (ytdByRep[s.rep_id] || 0) + amt; if (d >= _qStart) qtdByRep[s.rep_id] = (qtdByRep[s.rep_id] || 0) + amt; }
      }
      // Quarterly quota — the SAME number for every agent (per Isaac, Sep 23):
      // the Goals grid's quarterly amount ÷ that quarter's head count. Falls
      // back to the rep's own goal × the quarter's seasonal weight.
      const quotaOf = (goal) => {
        const _qAmt = LOY ? (Array.isArray(g.quarterly_renewal) ? Number(g.quarterly_renewal[_qi]) || 0 : 0) : (Array.isArray(g.quarterly_new) ? Number(g.quarterly_new[_qi]) || 0 : 0);
        const _qReps = Math.max(1, Number(((LOY ? g.loyalty_reps_q : g.is_reps_q) || [])[_qi]) || Number(LOY ? g.loyalty_reps : g.is_reps) || 1);
        return _qAmt > 0 ? _qAmt / _qReps : goal * _qShare;
      };
      // Two bars stacked tight, labels on the left (per Isaac, Sep 23):
      //   YTD      ████████|░░░░   $rev / $goal · 62%
      //   Quarter  █████|░░░░░░░   $qtd / $quota · 40%
      const pacerBars = (goal, rev, qtd, big) => {
        const quota = quotaOf(goal);
        const qPct = quota > 0 ? Math.min(100, qtd / quota * 100) : 0, qDelta = qtd - quota * _qPace;
        const yPct = goal > 0 ? Math.min(100, rev / goal * 100) : 0, yDelta = rev - goal * seasonalPct;
        const h = big ? '10px' : '7px';
        const row = (label, pct, markerPct, delta, hasGoal, text, tipBar, tipDelta, color) => [
          el('span', { class: 'text-[10px] font-semibold uppercase tracking-wider', style: { color: 'var(--text-muted)' } }, label),
          el('div', { class: 'goal-track', style: { position: 'relative', height: h } },
            el('div', { style: { background: color, height: '100%', width: pct.toFixed(1) + '%', borderRadius: '0', transition: 'width .3s' } }),
            hasGoal ? el('div', { title: tipBar, style: { position: 'absolute', top: '-2px', bottom: '-2px', left: markerPct.toFixed(1) + '%', width: '2px', background: 'var(--text)', opacity: '.6' } }) : null),
          el('span', { class: 'text-[10px] font-bold tabular-nums whitespace-nowrap flex items-center gap-1.5 justify-end' },
            hasGoal ? el('span', { style: { color: delta >= 0 ? '#5F6C5B' : '#DC2626' }, title: tipDelta }, delta >= 0 ? '▲' : '▼') : null,
            text),
        ];
        return el('div', { class: 'grid items-center gap-x-2 gap-y-1 ' + (big ? 'mt-2' : 'mt-1'), style: { gridTemplateColumns: '52px minmax(0,1fr) auto' } },
          ...row('YTD', yPct, seasonalMarkerPct, yDelta, goal > 0, goal > 0 ? fmt.usd0(rev) + ' / ' + fmt.usd0(goal) + ' · ' + Math.round(rev / goal * 100) + '%' : fmt.usd0(rev),
            'Where today sits on the seasonal plan — ' + (seasonalPct * 100).toFixed(1) + '% of the year\'s weighted goal should be sold by today',
            (yDelta >= 0 ? fmt.usd0(yDelta) + ' ahead of' : fmt.usd0(-yDelta) + ' behind') + ' the seasonal pace', 'var(--accent)'),
          ...(quota > 0 ? row('Quarter', qPct, _qPace * 100, qDelta, true, fmt.usd0(qtd) + ' / ' + fmt.usd0(quota) + ' · ' + Math.round(qtd / quota * 100) + '%',
            'Where today sits on the quarter\'s seasonal plan — ' + (_qPace * 100).toFixed(1) + '% of the ' + _qLabel + ' quota should be sold by today',
            (qDelta >= 0 ? fmt.usd0(qDelta) + ' ahead of' : fmt.usd0(-qDelta) + ' behind') + ' the quarter\'s pace · quota is the same for every agent', '#5F6C5B') : []));
      };
      const sellers = (state.allProfiles || [])
        .filter(p => isSellerRole(p.role) && p.is_active !== false && isOfficeStaffProfile(p) && (LOY ? _isLoyaltyProfile(p) : !_isLoyaltyProfile(p)))
        .map(p => ({ p, goal: Number(p.annual_revenue_goal) || 0, rev: ytdByRep[p.id] || 0 }))
        .filter(x => LOY || x.goal > 0 || x.rev > 0)
        .sort((a, b) => b.rev - a.rev);   // most YTD revenue first (per Isaac, Sep 22 — was % of goal)
      // ── Personal pacer (per Isaac): a rep doesn't need the whole
      // room's bars. Sellers see ONLY their own card, with the same
      // seasonal pace / catch-up / projection / period-window numbers the
      // Department view carries. Admins keep the full roster below.
      const me = state.profile;
      const mine = me && !isAdminRole(me.role) ? sellers.find(x => x.p.id === me.id) : null;
      if (mine || (me && !isAdminRole(me.role) && isSellerRole(me.role))) {
        const goal = mine ? mine.goal : Number(me.annual_revenue_goal) || 0;
        const rev = mine ? mine.rev : (ytdByRep[me.id] || 0);
        const ren = renByRep[me.id] || 0;   // (on the loyalty pacer this is the rep's NEW revenue)
        const _y = now2.getFullYear();
        const monthTarget = (mi) => goal * _shape[mi];
        const dayGoal = (d) => _isSellingDay(d) ? monthTarget(d.getMonth()) / (_sellingDaysInMonth(d.getFullYear(), d.getMonth()) || 1) : 0;
        const goalBetween = (a, b) => { let t = 0; const d = new Date(a.getFullYear(), a.getMonth(), a.getDate()); const end = new Date(b.getFullYear(), b.getMonth(), b.getDate()); while (d <= end) { t += dayGoal(d); d.setDate(d.getDate() + 1); } return t; };
        const today0 = new Date(_y, _mi, now2.getDate());
        const tom = new Date(_y, _mi, now2.getDate() + 1);
        const m0 = new Date(_y, _mi, 1), mEnd = new Date(_y, _mi, _dimOf(_y, _mi));
        const mtd = (() => { let t = 0; for (const x of dashboardSales()) { if (x.rep_id !== me.id || EXCLUDE2.has(x.audit_status) || _isRenS(x)) continue; const d = new Date(x.sold_date + 'T00:00'); if (!isNaN(d) && d >= m0) t += Number(x.revenue_amount || 0); } return t; })();
        const daysDoneM = _sellingDaysBetween(m0, today0), daysTotM = _sellingDaysInMonth(_y, _mi) || 1;
        const daysLeftM = _sellingDaysBetween(tom, mEnd), daysLeftY = _sellingDaysBetween(tom, new Date(_y, 11, 31));
        const monTarget = monthTarget(_mi);
        const needMonth = daysLeftM > 0 ? Math.max(0, (monTarget - mtd) / daysLeftM) : null;
        const needYear = daysLeftY > 0 ? Math.max(0, (goal - rev) / daysLeftY) : null;
        const projMonth = daysDoneM > 0 ? mtd / daysDoneM * daysTotM : null;
        const projYear = seasonalPct > 0.02 ? rev / seasonalPct : null;
        const delta = rev - goal * seasonalPct;
        const pct = goal > 0 ? Math.min(100, rev / goal * 100) : 0;
        const monName = now2.toLocaleDateString('en-US', { month: 'short' });
        // Window (follows the date filter): this rep's NEW revenue in the window vs their share of the goal for it.
        const kind = state.dashDateRange || 'today';
        const natEnd = kind === 'today' ? today0 : kind === 'week' ? (() => { const d = new Date(today0); d.setDate(d.getDate() + (6 - d.getDay())); return d; })() : kind === 'month' ? mEnd : kind === 'quarter' ? new Date(_y, Math.floor(_mi / 3) * 3 + 3, 0) : kind === 'year' ? new Date(_y, 11, 31) : new Date(range.end.getFullYear(), range.end.getMonth(), range.end.getDate());
        const open = natEnd >= today0 && range.end >= today0;
        const winEnd = open ? natEnd : range.end;
        const winLabel = ({ today: 'Today', yesterday: 'Yesterday', week: 'This week', last_week: 'Last week', month: 'This month', last_month: 'Last month', quarter: 'This quarter', year: 'This year', last_year: 'Last year' })[kind] || 'Custom range';
        const winActual = (() => { let t = 0; for (const x of dashboardSales()) { if (x.rep_id !== me.id || EXCLUDE2.has(x.audit_status) || _isRenS(x)) continue; const d = new Date(x.sold_date + 'T00:00'); if (!isNaN(d) && d >= range.start && d <= range.end) t += Number(x.revenue_amount || 0); } return t; })();
        const winGoal = goal > 0 ? goalBetween(range.start, winEnd) : 0;
        const winLeft = open ? _sellingDaysBetween(tom, winEnd) : 0;
        const winNeed = open && winLeft > 0 ? Math.max(0, (winGoal - winActual) / winLeft) : null;
        const tile = (label, value, sub, o = {}) => el('div', { class: 'rounded-lg border p-3', style: { borderColor: 'var(--border)', background: 'var(--card-2)' }, title: o.tip || '' },
          el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, label),
          el('div', { class: 'text-lg font-black tabular-nums mt-0.5', style: o.color ? { color: o.color } : {} }, value),
          sub ? el('div', { class: 'text-[10px] mt-0.5', style: { color: 'var(--text-muted)' } }, sub) : null);
        const hit = (v, t) => v != null && t > 0 && v >= t;
        return el('div', { class: 'card p-5 rev-goal-card' },
          goalHeader,
          el('div', { class: 'flex items-center justify-between gap-3 flex-wrap mb-2' },
            el('div', { class: 'flex items-center gap-2 min-w-0' },
              avatarNode(me.avatar_url, me.initials, 'w-8 h-8 text-[10px]'),
              el('div', {}, el('div', { class: 'text-sm font-bold' }, 'My Pacer'),
                el('div', { class: 'text-[10px]', style: { color: 'var(--text-muted)' } }, goal > 0 ? 'YTD ' + (LOY ? 'renewal' : 'new') + ' revenue vs your annual goal · seasonal pace' : 'No annual goal set'))),
            el('div', { class: 'text-right' },
              el('div', { class: 'text-2xl font-black tabular-nums' }, fmt.usd0(rev), goal > 0 ? el('span', { class: 'text-sm font-semibold', style: { color: 'var(--text-muted)' } }, ' / ' + fmt.usd0(goal) + ' · ' + Math.round(rev / goal * 100) + '%') : null),
              goal > 0 ? el('div', { class: 'text-[11px] font-bold', style: { color: delta >= 0 ? '#DF643A' : '#DC2626' } }, (delta >= 0 ? '▲ ' + fmt.usd0(delta) + ' ahead of' : '▼ ' + fmt.usd0(-delta) + ' behind') + ' seasonal pace') : null,
              ren > 0 ? el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' }, title: 'Renewal production — real revenue, but goals are NEW-revenue goals' }, '+' + fmt.usd0(ren) + ' renewal') : null)),
          pacerBars(goal, rev, qtdByRep[me.id] || 0, true),
          goal > 0 ? el('div', { class: 'grid gap-2 mt-3', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' } },
            tile(monName + ' so far', fmt.usd0(mtd) + ' / ' + fmt.usd0(monTarget), daysDoneM + ' of ' + daysTotM + ' selling days', { tip: 'Month-to-date new revenue vs this month\'s share of your annual goal (' + (_shape[_mi] * 100).toFixed(1) + '% of the year)' }),
            tile('Need / day · rest of ' + monName, needMonth == null ? '—' : needMonth > 0 ? fmt.usd0(needMonth) : '✓ hit', daysLeftM + ' selling days left', { color: needMonth > 0 ? undefined : 'var(--ok)', tip: fmt.usd0(Math.max(0, monTarget - mtd)) + ' left on ' + monName + ' ÷ ' + daysLeftM + ' selling days (Mon–Fri, holidays off)' }),
            tile('Need / day · rest of year', needYear == null ? '—' : needYear > 0 ? fmt.usd0(needYear) : '✓ hit', daysLeftY + ' selling days left', { color: needYear > 0 ? undefined : 'var(--ok)', tip: fmt.usd0(Math.max(0, goal - rev)) + ' left on the annual goal ÷ ' + daysLeftY + ' selling days' }),
            tile('Projected ' + monName, projMonth == null ? '—' : fmt.usd0(projMonth), 'of ' + fmt.usd0(monTarget), { color: projMonth == null ? undefined : hit(projMonth, monTarget) ? 'var(--ok)' : '#DC2626', tip: 'This month\'s run-rate carried to month end' }),
            tile('Projected year', projYear == null ? '—' : fmt.usd0(projYear), 'of ' + fmt.usd0(goal), { color: projYear == null ? undefined : hit(projYear, goal) ? 'var(--ok)' : '#DC2626', tip: 'YTD ÷ the seasonal share of the year that should be sold by today' }),
            tile(winLabel, fmt.usd0(winActual) + ' / ' + fmt.usd0(winGoal), !open ? (winActual >= winGoal ? '✓ hit · +' + fmt.usd0(winActual - winGoal) : 'missed by ' + fmt.usd0(winGoal - winActual)) : kind === 'today' ? (winActual >= winGoal ? '✓ day goal hit' : fmt.usd0(Math.max(0, winGoal - winActual)) + ' to go today') : winNeed == null ? (winActual >= winGoal ? '✓ hit' : 'no selling days left') : winNeed > 0 ? 'need ' + fmt.usd0(winNeed) + '/day · ' + winLeft + ' days left' : '✓ window goal hit', { color: (!open || winNeed === 0 || (kind === 'today' && winActual >= winGoal)) && winActual >= winGoal ? 'var(--ok)' : (!open && winActual < winGoal ? '#DC2626' : undefined), tip: 'Follows the date filter at the top. Window goal = your annual goal spread by the seasonal month shape over that month\'s selling days.' }),
          ) : null);
      }
      return el('div', { class: 'card p-5 rev-goal-card' },
        goalHeader,
        sellers.length === 0
          ? el('div', { class: 'text-xs py-4 text-center', style: { color: 'var(--text-muted)' } },
              'No individual goals set.')
          : el('div', { class: 'flex flex-col gap-3' },
              ...sellers.map(({ p, goal, rev }) => {
                const pct = goal > 0 ? Math.min(100, rev / goal * 100) : 0;
                // Seasonal pace: where this rep SHOULD be given how the
                // year is weighted (not day-of-year ÷ 365).
                const delta = rev - goal * seasonalPct;
                // The number that matters (per Isaac): what to sell each
                // remaining SELLING DAY of the YEAR (Mon–Sat, company
                // holidays off) to land the ANNUAL goal — not a get-back-
                // on-pace-by-month-end figure.
                const _daysLeftYear = (() => {
                  let n = 0;
                  const d = new Date(now2); d.setHours(12, 0, 0, 0);
                  while (d.getFullYear() === now2.getFullYear()) {
                    const iso = d.toISOString().slice(0, 10);
                    if (d.getDay() !== 0 && !(typeof companyHolidayFor === 'function' && companyHolidayFor(iso))) n++;
                    d.setDate(d.getDate() + 1);
                  }
                  return Math.max(1, n);
                })();
                const todayNeed = goal > 0 ? Math.max(0, (goal - rev) / _daysLeftYear) : 0;
                return el('div', {},
                  el('div', { class: 'flex items-center justify-between mb-1 gap-2' },
                    el('div', {
                      class: 'flex items-center gap-2 min-w-0 cursor-pointer group',
                      title: 'Open ' + (p.full_name || 'this rep') + '\'s player card',
                      onclick: () => openDashboardPlayerCard(p.id),
                    },
                      avatarNode(p.avatar_url, p.initials, 'w-6 h-6 text-[9px]'),
                      el('span', { class: 'text-xs font-semibold truncate group-hover:underline' }, p.full_name),
                      goal > 0
                        ? el('span', { class: 'text-[10px] font-bold whitespace-nowrap', style: { color: delta >= 0 ? '#DF643A' : '#DC2626' },
                            title: (delta >= 0 ? fmt.usd0(delta) + ' ahead of' : fmt.usd0(-delta) + ' behind') + ' the seasonal pace (year shape from the Goals tab\'s monthly allocation)' },
                            delta >= 0 ? '▲ ahead' : '▼ behind')
                        : el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'no goal set'),
                      // Month-end seasonal target (per Isaac) — the number
                      // this rep should have banked by the end of THIS month.
                      goal > 0 ? el('span', { class: 'text-[10px] tabular-nums whitespace-nowrap', style: { color: 'var(--text-muted)' },
                          title: 'Where the seasonal plan says this rep should be by month-end (' + (seasonalPctMonthEnd * 100).toFixed(1) + '% of the annual goal)' },
                        'target ' + fmt.usd0(goal * seasonalPctMonthEnd) + ' by ' + now2.toLocaleDateString('en-US', { month: 'short' }) + ' end') : null),
                    (renByRep[p.id] || 0) > 0 ? el('span', { class: 'text-[10px] tabular-nums whitespace-nowrap', style: { color: 'var(--text-subtle)' }, title: LOY ? 'New-business production — real revenue, but the loyalty pacer races RENEWAL revenue' : 'Renewal production — real revenue, but individual goals are NEW-revenue goals' }, '+' + fmt.usd0(renByRep[p.id]) + (LOY ? ' new' : ' renewal')) : null),
                  pacerBars(goal, rev, qtdByRep[p.id] || 0, false),
                  goal > 0 && el('div', {
                    class: 'text-[10px] mt-0.5 tabular-nums', style: { color: delta >= 0 ? 'var(--text-muted)' : '#DC2626' },
                    title: fmt.usd0(Math.max(0, goal - rev)) + ' left to the annual goal \u00f7 ' + _daysLeftYear + ' selling days (Mon\u2013Sat, holidays off) left this year',
                  },
                    todayNeed > 0
                      ? fmt.usd0(todayNeed) + '/day rest of year to hit the annual goal'
                      : '\u2713 annual goal hit \u2014 everything from here is gravy'));
              })));
    }

    // ── Department pacer, simplified (per Isaac, Oct 6). One block per
    // stream that answers three things and nothing else: are we on pace,
    // what do we need per day, how is today going. Dropped from view: the
    // Total stacked bar + legend, the axis ticks, the weekday-goal caption
    // and the four-sentence outlook line. The month figures (need per day
    // for the rest of the month, projected month) moved into the hover
    // text; the separate Today section folded into each block.
    const _shortUsd = (v) => { v = Number(v) || 0; return v >= 1e6 ? '$' + (v / 1e6).toFixed(v % 1e5 === 0 ? 1 : 2) + 'M' : v >= 1e5 ? '$' + Math.round(v / 1e3) + 'K' : fmt.usd0(v); };
    const _kUsd = (v) => { v = Number(v) || 0; return v >= 1e6 ? _shortUsd(v) : v >= 1000 ? '$' + (v / 1000).toFixed(1) + 'K' : fmt.usd0(v); };   // phone: fits three stats across
    const _phoneP = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
    const _wideP = (() => { try { return window.matchMedia('(min-width: 1024px)').matches; } catch (e) { return true; } })();   // New and Renewal side by side when there is room
    const _y3 = now2.getFullYear(), _m3 = now2.getMonth();
    const _today0 = new Date(_y3, _m3, now2.getDate());
    const _tom3 = new Date(_y3, _m3, now2.getDate() + 1);
    const _monName = now2.toLocaleDateString('en-US', { month: 'short' });
    // The window stat follows the date filter (Today unless another range is picked).
    const _kind = state.dashDateRange || 'today';
    const _natEnd = _kind === 'today' ? _today0
      : _kind === 'week' ? (() => { const d = new Date(_today0); d.setDate(d.getDate() + (6 - d.getDay())); return d; })()
      : _kind === 'month' ? new Date(_y3, _m3 + 1, 0)
      : _kind === 'quarter' ? new Date(_y3, Math.floor(_m3 / 3) * 3 + 3, 0)
      : _kind === 'year' ? new Date(_y3, 11, 31)
      : new Date(range.end.getFullYear(), range.end.getMonth(), range.end.getDate());
    const _winOpen = _natEnd >= _today0 && range.end >= _today0;
    const _winEnd = _winOpen ? _natEnd : range.end;
    const _winLabel = ({ today: 'Today', yesterday: 'Yesterday', week: 'This week', last_week: 'Last week', month: 'This month', last_month: 'Last month', quarter: 'This quarter', year: 'This year', last_year: 'Last year' })[_kind]
      || (range.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' – ' + range.end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    const _GREEN = '#5F6C5B', _RED = '#DC2626';
    const _stat = (label, value, color, tip) => el('div', { class: 'min-w-0', title: tip || '' },
      el('div', { class: 'uppercase font-semibold truncate', style: { fontSize: '9px', letterSpacing: '.1em', color: 'var(--text-subtle)' } }, label),
      el('div', { class: 'font-bold tabular-nums truncate', style: { fontSize: _phoneP ? '13px' : '15px', lineHeight: '1.3', color: color || 'var(--text)' } }, value));
    const _stream = (s) => {
      // A stream can carry its own work-day plan (the Me pacer — per Isaac, Oct 16); otherwise the seasonal shape.
      const sp = s.plan && typeof s.plan.sp === 'number' ? s.plan.sp : _seasonalPctAt(_shapeOf(s.monthly), now2);   // share that should be sold by today
      const pct = s.target > 0 ? Math.min(1, s.actual / s.target) : 0;
      const paceDiff = s.target > 0 ? ((s.actual / s.target) - sp) / (sp || 0.01) * 100 : 0;
      const gap = s.actual - s.target * sp;                                       // dollars ahead (+) or behind (−) the seasonal plan
      const ahead = paceDiff >= 0;
      const daysLeftY = _sellingDaysBetween(_tom3, new Date(_y3, 11, 31));
      const needYear = s.target > 0 && daysLeftY > 0 ? Math.max(0, (s.target - s.actual) / daysLeftY) : null;
      const projYear = sp > 0.02 ? s.actual / sp : null;
      // Month figures — hover only.
      const monTarget = _monthTargetOf(s.monthly, s.target, _m3);
      const mtdActual = s.mtd != null ? s.mtd : _mtd[s.key];
      const daysDoneM = _sellingDaysBetween(new Date(_y3, _m3, 1), now2), daysTotM = _sellingDaysInMonth(_y3, _m3) || 1;
      const daysLeftM = _sellingDaysBetween(_tom3, new Date(_y3, _m3, _dimOf(_y3, _m3)));
      const needMonth = monTarget > 0 && daysLeftM > 0 ? Math.max(0, (monTarget - mtdActual) / daysLeftM) : null;
      const projMonth = daysDoneM > 0 ? mtdActual / daysDoneM * daysTotM : null;
      // Window (Today by default).
      const goalWin = _goalBetween(s.monthly, s.target, range.start, _winEnd);
      const winHit = goalWin > 0 && s.win >= goalWin;
      // Per Isaac (Oct 28): no ahead/behind-pace chip on the pacer — the tick on the bar shows the pace (hover for $).
      const chip = null;
      return el('div', { class: 'min-w-0' },
        el('div', { class: 'flex items-center justify-between gap-2', style: { minWidth: 0, marginBottom: '6px' } },
          el('div', { class: 'flex items-baseline gap-2 min-w-0' },
            el('span', { style: { width: '8px', height: '8px', borderRadius: '50%', background: s.color, flexShrink: 0, alignSelf: 'center' } }),
            el('span', { class: 'text-sm font-bold whitespace-nowrap' }, s.label + (s.noSuffix || _phoneP ? '' : ' Revenue')),
            el('span', { class: 'font-black tabular-nums whitespace-nowrap', style: { fontSize: _phoneP ? '15px' : '18px', lineHeight: '1' } }, _phoneP ? _shortUsd(s.actual) : fmt.usd0(s.actual)),
            s.target > 0 ? el('span', { class: 'text-[11px] tabular-nums whitespace-nowrap truncate', style: { color: 'var(--text-muted)' } }, 'of ' + _shortUsd(s.target) + ' · ' + Math.round(s.actual / s.target * 100) + '%') : null),
          chip),
        el('div', { class: 'goal-track', style: { position: 'relative' } },
          el('div', { style: { background: s.color, height: '100%', borderRadius: '0', transition: 'width .3s', width: (pct * 100).toFixed(2) + '%' } }),
          s.target > 0 ? el('div', { title: 'Seasonal pace — ' + fmt.usd0(s.target * sp) + ' should be sold by today', style: { position: 'absolute', top: '-3px', bottom: '-3px', left: Math.min(100, sp * 100).toFixed(1) + '%', width: '2px', background: 'var(--text)', opacity: '.65' } }) : null),
        // Simple pacer (the dashboards' first screen — per Isaac, Oct 17: no header line, just what a rep acts on):
        // one quiet line under the bar — what's needed per day and how many days are left. Always present, so the
        // card is the same height on every lens.
        _simple ? el('div', { class: 'text-[11px] tabular-nums whitespace-nowrap overflow-hidden', style: { color: 'var(--text-muted)', marginTop: '7px', height: '16px', textOverflow: 'ellipsis' }, title: (s.plan && s.plan.tip) || '' },
          s.plan && s.plan.text != null ? s.plan.text
          : s.plan && s.plan.left != null
            ? (s.plan.left > 0 ? (s.plan.need > 0 ? el('span', {}, el('strong', { style: { color: 'var(--text)' } }, fmt.usd0(s.plan.need)), ' / work day needed \u00b7 ' + s.plan.left + ' work days left') : '') : 'Selling window ended')
            : s.target > 0 && needYear != null
              ? (needYear > 0 ? el('span', {}, el('strong', { style: { color: 'var(--text)' } }, fmt.usd0(needYear)), ' / day needed \u00b7 ' + daysLeftY + ' selling days left') : '')
              : (!(s.target > 0) && opts.hint && s === _streams[0] ? el('span', { style: { color: 'var(--accent)', fontWeight: '600' } }, opts.hint)
                : !(s.target > 0) && s.win != null ? el('span', {}, 'Today ', el('strong', { style: { color: 'var(--text)' } }, fmt.usd0(s.win))) : '\u00a0')) : null,
        // Annual-goal reminder (per Isaac, Oct 18): the bar above follows the date range; this thin line always shows
        // the year's progress toward the full goal.
        s.annual && s.annual.target > 0 ? el('div', { style: { marginTop: '8px' }, title: fmt.usd0(s.annual.actual) + ' of the ' + fmt.usd0(s.annual.target) + ' annual goal so far this year' },
          el('div', { class: 'flex items-baseline gap-2 text-[11px] tabular-nums whitespace-nowrap', style: { color: 'var(--text-muted)', marginBottom: '4px' } },
            el('span', { class: 'uppercase font-semibold', style: { fontSize: '9px', letterSpacing: '.1em', color: 'var(--text-subtle)' } }, 'Annual goal'),
            el('strong', { style: { color: 'var(--text)' } }, _phoneP ? _shortUsd(s.annual.actual) : fmt.usd0(s.annual.actual)),
            el('span', {}, 'of ' + _shortUsd(s.annual.target) + ' \u00b7 ' + Math.round(s.annual.actual / s.annual.target * 100) + '%')),
          el('div', { style: { height: '4px', background: 'var(--border)', position: 'relative' } },
            el('div', { style: { height: '100%', background: s.color, opacity: '.55', width: (Math.min(1, s.annual.actual / s.annual.target) * 100).toFixed(2) + '%' } }))) : null,
        _simple ? null : el('div', { class: 'grid', style: { gridTemplateColumns: _phoneP ? 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.35fr)' : 'repeat(3, minmax(0, 1fr))', gap: _phoneP ? '8px' : '12px', marginTop: '8px' } },
          _stat('Need per day', needYear == null ? '—' : needYear > 0 ? fmt.usd0(needYear) : '✓ goal hit', needYear === 0 ? _GREEN : null,
            needYear == null ? '' : fmt.usd0(Math.max(0, s.target - s.actual)) + ' left on the annual goal ÷ ' + daysLeftY + ' selling days left this year (Mon–Fri, holidays off).'
              + (needMonth != null ? ' To land ' + _monName + ' alone: ' + (needMonth > 0 ? fmt.usd0(needMonth) + '/day over ' + daysLeftM + ' selling days.' : 'already hit.') : '')),
          _stat('On track for', projYear == null ? '—' : _shortUsd(projYear), projYear == null || !(s.target > 0) ? null : projYear >= s.target ? _GREEN : _RED,
            projYear == null ? 'Too early in the year to project' : 'Year-end at today’s pace against the seasonal plan: ' + fmt.usd0(projYear) + ' of ' + fmt.usd0(s.target) + '.'
              + (projMonth != null && monTarget > 0 ? ' ' + _monName + ' is running at ' + fmt.usd0(projMonth) + ' of ' + fmt.usd0(monTarget) + '.' : '')),
          _stat(_winLabel, (winHit ? '✓ ' : '') + (_phoneP ? _kUsd(s.win) : fmt.usd0(s.win)) + (goalWin > 0 ? (_phoneP ? '/' + _kUsd(goalWin) : ' / ' + _shortUsd(goalWin)) : ''), winHit ? _GREEN : (!_winOpen && goalWin > 0 ? _RED : null),
            goalWin > 0 ? (winHit ? 'Goal for ' + _winLabel.toLowerCase() + ' hit — ' + fmt.usd0(s.win - goalWin) + ' over.' : fmt.usd0(goalWin - s.win) + (_winOpen ? ' to go' : ' short') + ' against ' + fmt.usd0(goalWin) + ' — the month’s allocation spread over its selling days.') : '')));
    };
    const _streams = opts.streams || [
      { key: 'new', label: 'New', color: '#DF643A', actual: ytdDept.new, target: newTarget, monthly: g.monthly_new, win: newRevenue },
      { key: 'renewal', label: 'Renewal', color: '#5F6C5B', actual: ytdDept.renewal, target: renewalTarget, monthly: g.monthly_renewal, win: renewalRevenue },
    ];
    const _one = _streams.length === 1;
    const _totalShown = opts.streams ? _streams.reduce((a, x) => a + (Number(x.actual) || 0), 0) : totalActual;
    return el('div', { class: 'card rev-goal-card', style: { padding: _phoneP ? '14px' : '18px 20px' } },
      // Fixed header height (per Isaac, Oct 16): the Me pacer's Edit goal button must not make it taller than the department one.
      // Simple pacers have no header at all (per Isaac, Oct 17) — the bars speak for themselves.
      _simple ? null : el('div', { class: 'flex items-center justify-between gap-2 mb-3', style: { minHeight: '28px' } },
        el('div', { class: 'flex items-baseline gap-2 flex-1 min-w-0 flex-wrap' },
          el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, opts.title || 'Revenue Pacer'),
          el('span', { class: 'text-[11px] tabular-nums', style: { color: 'var(--text-muted)' }, title: opts.sublineTip ? opts.sublineTip : opts.streams ? '' : 'New ' + fmt.usd0(ytdDept.new) + ' (' + newPctOfTotal.toFixed(0) + '%) + Renewal ' + fmt.usd0(ytdDept.renewal) + ' (' + renewalPctOfTotal.toFixed(0) + '%)' },
            (_one ? '' : (_phoneP ? _shortUsd(_totalShown) : fmt.usd0(_totalShown) + ' total') + ' · ') + (opts.subline || (daysLeft + ' days left'))),
          opts.hint ? el('span', { class: 'text-[11px] font-semibold', style: { color: 'var(--accent)' } }, opts.hint) : null,
          opts.headerExtra || null),
        (opts.streams || _simple) ? null : el('div', { class: 'inline-flex rounded-lg border overflow-hidden shrink-0 ml-auto', style: { borderColor: 'var(--border-2)' } },
          ...[['dept', 'Department'], ['reps', 'Individual']].map(([v, l]) => el('button', {
            class: 'px-2.5 py-1 text-[11px] font-semibold transition',
            style: goalMode === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' },
            title: v === 'reps' ? 'Each rep\'s YTD revenue vs their individual goal' : 'Department totals vs the company goal',
            onclick: () => { state.dashGoalMode = v; mountApp(); },
          }, l)))),
      el('div', { class: 'grid', style: { gridTemplateColumns: (_wideP && !_one) ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)', columnGap: '32px', rowGap: '18px' } }, ..._streams.map(_stream)));
}

// Loyalty rep? Role first (rep_loyalty / lead), else the FieldRoutes rep type / profile rep_type.
function _isLoyaltyProfile(p) {
  if (!p) return false;
  if (p.role === 'rep_loyalty' || p.role === 'rep_loyalty_lead') return true;
  return /loyalty/i.test(String(p.rep_type || ''));
}
// Loyalty → Dashboard (per Isaac, Sep 23): the revenue pacer for loyalty reps, nothing else.
function viewLoyaltyDashboard() {
  const range = getDateRange(state.dashDateRange);
  return el('div', { class: 'flex flex-col gap-4 w-full' }, dashboardGoalCard(range, { loyalty: true }));
}


// ── Leaderboard drill-down (per Isaac, Sep 23) ──────────────────────────
// Every sale behind a rep's Sales count — customer #, term, service, office,
// source, sold date and value — so the board reconciles line-by-line against
// a FieldRoutes report. Only the Sales cell drills (per Isaac).
function openLeaderDrill(row) {
  const sales = row._sales || [];
  const svcOf = (s) => String(s._crmService || nameFromId(state.serviceTypes || [], s.service_type_id) || '—');
  const srcOf = (s) => { const o = (state.sources || []).find(x => x.id === s.source_id); return o ? o.name : (s._crmSource || ''); };
  const offOf = (s) => { const o = (state.offices || []).find(x => x.id === s.office_id); return o ? o.name : (s._crmOffice || ''); };
  const money = (n) => fmt.usd0(n);
  const bySold = (a, b) => String(b.sold_date || '').localeCompare(String(a.sold_date || '')) || String(b.created_at || '').localeCompare(String(a.created_at || ''));
  const title = sales.length + ' sale' + (sales.length === 1 ? '' : 's') + ' · ' + money(sales.reduce((a, s) => a + Number(s.revenue_amount || 0), 0));
  const groups = [['All sales in the window', [...sales].sort(bySold), true]];
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const line = (s, i) => el('div', { class: 'grid gap-2 items-baseline py-1.5' + (i ? ' border-t' : ''), style: { gridTemplateColumns: 'minmax(0,1fr) auto', borderColor: 'var(--border)' } },
    el('div', { class: 'min-w-0' },
      el('div', { class: 'text-xs font-semibold truncate' }, s.customer_name || 'Customer', s.customer_number ? el('span', { class: 'font-mono font-normal ml-1.5', style: { color: 'var(--text-subtle)' }, title: 'FieldRoutes customer ID' }, '#' + s.customer_number) : null),
      el('div', { class: 'text-[10px] truncate', style: { color: 'var(--text-muted)' } },
        el('b', {}, Number(s.contract_months) > 1 ? Number(s.contract_months) + ' MO' : 'ONE-TIME'), ' · ' + svcOf(s) + (offOf(s) ? ' · ' + offOf(s) : '') + (srcOf(s) ? ' · ' + srcOf(s) : '') + (s.sold_date ? ' · ' + s.sold_date : '') + (s._pendingSync ? ' · logged, not in CRM yet' : ''))),
    el('div', { class: 'text-xs font-bold tabular-nums whitespace-nowrap' }, money(Number(s.revenue_amount) || 0)));
  const col = ([label, xs, hot]) => el('div', { class: 'min-w-0 flex flex-col' },
    el('div', { class: 'flex items-baseline justify-between gap-2 mb-1' },
      el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: hot ? 'var(--accent)' : 'var(--text-subtle)' } }, label),
      el('span', { class: 'text-[10px] font-semibold tabular-nums', style: { color: 'var(--text-muted)' } }, xs.length + ' sale' + (xs.length === 1 ? '' : 's') + ' · ' + money(xs.reduce((a, s) => a + Number(s.revenue_amount || 0), 0)))),
    el('div', { class: 'overflow-auto', style: { maxHeight: '60vh' } }, xs.length ? xs.map(line) : el('div', { class: 'text-xs py-2', style: { color: 'var(--text-subtle)' } }, 'None.')));
  overlay.append(el('div', { class: 'card p-5 w-full', style: { maxWidth: groups.length > 2 ? '1100px' : groups.length > 1 ? '820px' : '560px' } },
    el('div', { class: 'flex items-center justify-between gap-3 mb-3' },
      el('div', {},
        el('div', { class: 'font-display text-lg' }, row.full_name || row.first_name || 'Rep'),
        el('div', { class: 'text-xs', style: { color: 'var(--text-muted)' } }, title)),
      el('button', { class: 'rounded-lg border text-base', style: { width: '32px', height: '32px', borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, onclick: close }, '×')),
    el('div', { class: 'grid gap-5', style: { gridTemplateColumns: 'repeat(' + groups.length + ', minmax(0, 1fr))' } }, ...groups.map(col))));
  document.body.append(overlay);
}
