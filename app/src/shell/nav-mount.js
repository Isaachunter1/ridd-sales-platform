// ┌─ src/30-shell-nav-mount.js ─────────────────────────────────────────────────────
// │ App shell: Inside Sales / D2D / Technician tab groups, nav menu, mountApp() view dispatch, My Settings, telemetry.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
// RIDD spider mark — the brand guide's bug vector (same path as favicon.svg). Brand orange in both the header and the favicon — reads on light and dark tabs alike (per Isaac).
const RIDD_SPIDER_PATH = 'M87.36 117.39 L87.36 100.86 C87.35 100.74 87.34 100.59 87.34 100.44 L87.34 94.85 C87.34 94.5 87.08 94.21 86.73 94.17 L81.17 94.17 C80.79 94.2 80.51 94.51 80.51 94.91 L80.51 100.55 C80.51 104.86 77 108.36 72.68 108.36 L37.24 108.36 C32.93 108.36 29.42 104.86 29.42 100.55 L29.42 94.91 C29.42 94.51 29.13 94.2 28.74 94.17 L23.16 94.17 C22.84 94.21 22.59 94.51 22.59 94.85 L22.56 117.39 L0.78 117.39 L0.78 86.91 L4.29 86.81 L14.54 86.81 C14.92 86.81 15.22 86.51 15.22 86.13 L15.22 67.03 L0 67.03 L0 45.64 L28.77 45.64 C29.14 45.64 29.45 45.33 29.45 44.96 L29.45 37.81 L19.38 32.52 C16.97 31.25 15.47 28.77 15.47 26.05 L15.44 0 L37.23 0 L37.23 16.09 L46.07 20.86 C49.01 22.45 50.83 25.5 50.83 28.81 L50.83 45.25 C50.83 49.53 47.34 53.02 43.05 53.02 L37.49 53.02 C37.1 53.02 36.79 53.33 36.79 53.72 L36.78 86.07 C36.78 86.48 37.11 86.81 37.52 86.81 L72.41 86.81 C72.82 86.81 73.15 86.48 73.15 86.07 L73.15 60.41 C73.08 59.96 73.07 59.53 73.07 59.28 L73.07 53.7 C73.07 53.32 72.76 53.02 72.39 53.02 L66.8 53.02 C62.52 53.02 59.03 49.53 59.03 45.25 L59.03 28.81 C59.03 25.5 60.85 22.46 63.77 20.87 L73.01 15.88 L73.01 0 L94.8 0 L94.79 25.83 C94.79 28.56 93.29 31.04 90.88 32.31 L80.41 37.81 L80.41 44.96 C80.41 45.33 80.71 45.64 81.09 45.64 L109.16 45.64 L109.16 67.03 L94.7 67.03 L94.7 86.13 C94.7 86.51 95.01 86.81 95.38 86.81 L109.15 86.81 L109.15 117.39 L87.36 117.39 Z';
// RIDDMADE wordmark — the single-path SVG from Cam's design kit
// (marks/riddmade-wordmark.svg), fill = currentColor so it takes the ink of
// whatever it sits on. Never carries a period as part of the mark.
const RIDDMADE_WORDMARK_PATHS = ["M0,26.72V0h27.66c6.62,0,11.91,2.15,11.91,9.83,0,6.07-3.8,8.93-9.44,9.56l-.71.08,1.88.98,8.31,6.27h-13.21l-8.46-6.66h-7.37v6.66H0ZM10.58,12.23h15.91c1.49,0,2.12-.39,2.12-1.57,0-1.37-.63-1.65-2.12-1.65h-15.91v3.21Z", "M41.77,26.72V0h10.58v26.72h-10.58Z", "M55.48,26.72V0h27.82c8.35,0,15.05,2.82,15.05,13.32s-6.82,13.4-15.05,13.4h-27.82ZM66.06,17.71h16.18c3.49,0,5.13-.35,5.13-4.39s-1.65-4.31-5.13-4.31h-16.18v8.7Z", "M100.69,26.72V0h27.82c8.35,0,15.05,2.82,15.05,13.32s-6.82,13.4-15.05,13.4h-27.82ZM111.27,17.71h16.18c3.49,0,5.13-.35,5.13-4.39s-1.65-4.31-5.13-4.31h-16.18v8.7Z", "M145.91,26.72V0h12.85l13.79,18.06L186.35,0h12.62v26.72h-10.58v-14.15l-10.58,14.15h-10.74l-10.58-14.18v14.18h-10.58Z", "M231.33,22.3h-16.34l-2.55,4.43h-12.7L216.16,0h14.15l16.42,26.72h-12.85l-2.55-4.43ZM227.17,15.05l-4-6.94-4.04,6.94h8.03Z", "M247.5,26.72V0h27.82c8.35,0,15.05,2.82,15.05,13.32s-6.82,13.4-15.05,13.4h-27.82ZM258.08,17.71h16.18c3.49,0,5.13-.35,5.13-4.39s-1.65-4.31-5.13-4.31h-16.18v8.7Z", "M292.72,26.72V0h36.52v8.23h-25.94v1.76h25.2v6.66h-25.2v1.84h25.94v8.23h-36.52Z"];
// Brand (generalization, Sep 22 2026): a company can set RIDD_CONFIG.BRAND =
// { WORDMARK_TEXT, WORDMARK_SVG: { viewBox, paths:[…] }, MARK_SVG: { viewBox, paths:[…] }, EXTERNAL_LINK: { label, url } }.
// Nothing set = the RIDDMADE wordmark and spider mark below, exactly as before.
function _brand() { try { return (window.RIDD_CONFIG && window.RIDD_CONFIG.BRAND) || {}; } catch (e) { return {}; } }
function riddmadeWordmark(width, opts = {}) {
  const NS = 'http://www.w3.org/2000/svg';
  const B = _brand();
  if (B.WORDMARK_TEXT && !B.WORDMARK_SVG) { const d = document.createElement('div'); d.className = 'font-display'; d.style.fontSize = Math.round(width / 6) + 'px'; d.style.lineHeight = '1'; d.textContent = B.WORDMARK_TEXT; return d; }
  const s = document.createElementNS(NS, 'svg');
  if (B.WORDMARK_SVG && Array.isArray(B.WORDMARK_SVG.paths)) {
    const [, , vw, vh] = String(B.WORDMARK_SVG.viewBox || '0 0 329.24 26.72').split(/\s+/).map(Number);
    s.setAttribute('viewBox', B.WORDMARK_SVG.viewBox); s.setAttribute('width', width); s.setAttribute('height', Math.round(width * vh / vw));
    s.setAttribute('fill', 'currentColor'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', opts.label || B.WORDMARK_TEXT || CFG.COMPANY_NAME);
    for (const d of B.WORDMARK_SVG.paths) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); }
    s.style.display = 'block'; return s;
  }
  s.setAttribute('viewBox', '0 0 329.24 26.72'); s.setAttribute('width', width); s.setAttribute('height', Math.round(width * 26.72 / 329.24));
  s.setAttribute('fill', 'currentColor'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', opts.label || 'RIDDMADE');
  for (const d of RIDDMADE_WORDMARK_PATHS) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); }
  s.style.display = 'block';
  return s;
}
function riddSpiderMark(px) { const B = _brand(); if (B.MARK_SVG && Array.isArray(B.MARK_SVG.paths)) { const NS = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', B.MARK_SVG.viewBox || '0 0 100 100'); s.setAttribute('width', px); s.setAttribute('height', px); s.setAttribute('aria-hidden', 'true'); s.setAttribute('fill', 'currentColor'); for (const d of B.MARK_SVG.paths) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); } return s; }
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 109.2 117.4'); s.setAttribute('width', px); s.setAttribute('height', px); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', RIDD_SPIDER_PATH); p.setAttribute('fill', '#DF643A'); s.append(p); s.style.display = 'block'; return s; }
// ── Inside Sales consolidated tab ─────────────────────────────────────────
// The seven rep-facing views live under ONE "Inside Sales" nav entry; the
// individual views render with a Reporting-style sub-tab bar above them.
// Views/hashes/permissions are untouched — this is purely a nav grouping.
const INSIDE_SALES_TABS = [
  ['dashboard',    'Dashboard'],
  // 'sales' moved to the Commissions tab → Sales (per Isaac, Nov 18); the view key still resolves (redirect below) so
  // every #sales deep link, auditor guard and _lastIsTab keeps working.
  // 'pay' moved to the Commissions tab → Office Staff (per Isaac, Nov 18); the view key still resolves (redirect below).
  ['scorecards',   'Scorecards'],
  ['calendar',     'Calendar'],
  ['wallet',       'Wallet'],       // RIDDCOIN balance + history (per Isaac, Nov 16)
  // 'competitions' sub-tab hidden — comps live on the top-level Competitions
  // tab now. The VIEW stays reachable (deep links / legacy hash) via the key
  // set below, it just doesn't render a sub-tab button anymore.
];
const INSIDE_SALES_TAB_KEYS = new Set([...INSIDE_SALES_TABS.map(([k]) => k), 'competitions', 'sales']);
// ── D2D SALES GROUP (per Isaac) — the door-to-door mirror of the Inside
// Sales world: Dashboard (war room on CRM D2D rows) · Sales (accounts list)
// · Pay (the commission calculator / My Commission, now a sub-tab).
// Sales and Pay sub-tabs removed (per Isaac, Nov 19 — pay lives on the Commissions tab; D2D Sales was a placeholder).
// Their keys stay in the group so old links resolve inside the D2D world instead of bouncing.
const D2D_SALES_TABS = [
  ['d2d_dashboard', 'Dashboard'],
  ['wallet',        'Wallet'],
];
const D2D_SALES_TAB_KEYS = new Set([...D2D_SALES_TABS.map(([k]) => k), 'd2d_sales', 'commission']);
// ── TECHNICIAN GROUP (per Isaac, Sep 2026) — same shape: Dashboard + the
// auto-logged Sales queue (Upfront / Pending Backend Lock / Archived / History).
const TECH_TABS = [
  ['techs',      'Dashboard'],
  ['wallet',     'Wallet'],
];
const TECH_TAB_KEYS = new Set([...TECH_TABS.map(([k]) => k), 'tech_sales', 'tech_pay']);   // Sales (a placeholder) and Pay sub-tabs removed (per Isaac, Nov 19 — pay lives on the Commissions tab)
// ── LOYALTY GROUP (per Isaac, Sep 23) — the loyalty team's working tabs:
// Renewals pipeline (the shared drag-and-drop board) and Customer Health.
// Office staff only (Permissions → Loyalty); admins always.
const LOYALTY_TABS = [
  ['loyalty_renewals', 'Renewals'],
  ['loyalty_health',   'Proactive Outreach'],
];
const LOYALTY_TAB_KEYS = new Set(LOYALTY_TABS.map(([k]) => k));
// (The Loyalty tab bar is gone — Renewals and Proactive Outreach ride in insideSalesSubTabs now, Dec 16 2026.)
// Both Loyalty views read the reporting snapshot (same rows the Retention
// tab uses); load it on first visit, then hand off to the section.
function _loyaltyView(build) {
  if (!canOpenLoyalty()) return el('div', { class: 'card p-6 text-center text-sm text-muted-' }, 'The Loyalty tab is for office staff.');
  if (!state.reportingUploads || !state.reportingUploads.length) {
    if (!state._loyaltyMetaKick) { state._loyaltyMetaKick = true; loadReportingMetadata().then(() => mountApp()).catch(() => {}); }
  }
  const activeId = state.reportingActiveUploadId;
  if (activeId && state.reportingSubscriptionsLoadedFor !== activeId) {
    loadReportingSubscriptions(activeId).then(rows => {
      if (state.reportingActiveUploadId !== activeId || rows == null) return;
      state.reportingSubscriptions = rows; state.reportingSubscriptionsLoadedFor = activeId;
      if (typeof _refreshRepTypeMap === 'function') _refreshRepTypeMap();
      mountApp();
    });
  }
  return build();
}
function viewLoyaltyRenewals() { return _loyaltyView(() => reportingRenewals(null, { compact: true })); }
function viewLoyaltyHealth()   { return _loyaltyView(() => reportingCustomerHealth()); }
// Which Sales queue a view shows — rows carry queue_type from the sync
// ('office' | 'd2d' | 'tech'); legacy manual rows (null) are Inside Sales.
const SALES_QUEUE_OF_VIEW = { sales: 'office', d2d_sales: 'd2d', tech_sales: 'tech' };
// Sales access — who gets the full Inside Sales group. Sellers (rep /
// admin_rep, incl. loyalty reps via rep_type) and admins see everything;
// auditors only need the Sales tab so they can audit sales. Everything
// else (Dashboard/leaderboard, Pay, Scorecards, Calendar, Competitions,
// Hall of Fame) is hidden from them.
function insideSalesTabsFor(role) {
  let tabs = INSIDE_SALES_TABS.filter(([k]) => viewFeatureOn(k));   // feature switches (RIDD_CONFIG.FEATURES)
  // Settings → Permissions decides the sub-tabs per role (defaults = the old hardcoded lists).
  if (!isAdminRole(role)) tabs = tabs.filter(([k]) => !VIEW_TAB_PERM[k] || userCan(VIEW_TAB_PERM[k]));
  if (isOfficeOfficeRole(role)) tabs = tabs.filter(([k]) => k !== 'scorecards');   // no scorecard for the non-selling office role (per Isaac, Oct 6)
  // One home for the office team (per Isaac, Dec 16): Renewals and Proactive Outreach ride in this bar, ahead of Wallet,
  // for whoever can open Loyalty (canOpenLoyalty), instead of a Loyalty entry of their own. The tabs are shared, so
  // Scorecards, Calendar and the leaderboard exist once and show a Loyalty rep their own department's numbers.
  if (typeof canOpenLoyalty === 'function' && canOpenLoyalty() && viewFeatureOn('loyalty_renewals') !== false) {
    const wal = tabs.filter(([k]) => k === 'wallet');
    tabs = [...tabs.filter(([k]) => k !== 'wallet'), ...LOYALTY_TABS, ...wal];
  }
  return tabs;
}
// Admin-only segmented toggle between the two halves of "Sales":
// Inside Sales (office) ⇄ D2D Sales (the commission calculator). Reps never
// see it — their rep type decides which half IS their Sales tab.
// User type picker (per Isaac, Oct 9): every option visible and one tap away — Office Staff · D2D Sales ·
// Technicians, plus All (every user type on one dashboard) for admins and developers. Office Staff - Office
// gets the first three. It stays on the bar rather than inside Filters because it switches the whole section
// (its Sales / Pay tabs too), not just the numbers. (Replaces the Oct 7 single click-to-cycle button.)
function canSeeAllWorld(r) { return isAdminRole(r) || (typeof isDeveloperRole === 'function' && isDeveloperRole(r)); }
// The rep types one user can walk between, as [mode, label, short label].
function repWorldOptions(role) {
  if (!canWalkWorlds(role)) return [];   // admins, developers and Office Staff - Office walk the worlds
  const opts = [['inside', 'Office Staff', 'Office'], ['d2d', 'Sales Rep', 'Sales Rep'], ['techs', 'Technician', 'Tech']];   // FieldRoutes' seller types: Office Staff · Sales Rep · Technician (per Isaac, Oct 9)
  if (canSeeAllWorld(role)) opts.push(['all', 'All', 'All']);
  return opts;
}
// Switch rep type: lands on that type's last-used tab (Dashboard by default). Shared by the bar toggle and the
// dashboard Filters' "Rep type" row.
function switchRepWorld(m, toDashboard) {
    const DASH = { inside: 'dashboard', d2d: 'd2d_dashboard', techs: 'techs', all: 'all_dashboard' };
    // Same tab on the other rep type when it has one (per Isaac, Oct 28): Sales → Sales, Pay → Pay.
    const SAME = {
      sales: { inside: 'sales', d2d: 'd2d_sales', techs: 'tech_sales' },
      pay:   { inside: 'pay', d2d: 'commission', techs: 'tech_pay' },
    };
    const kind = ['sales', 'd2d_sales', 'tech_sales'].includes(state.view) ? 'sales' : ['pay', 'commission', 'tech_pay'].includes(state.view) ? 'pay' : '';
    const _r = state.profile?.role;
    const _canTab = (k) => k && !isOfficeOfficeRole(_r) && (typeof viewFeatureOn !== 'function' || viewFeatureOn(k)) && (isAdminRole(_r) || !VIEW_TAB_PERM[k] || userCan(VIEW_TAB_PERM[k]));   // Office Staff - Office only walk the dashboards
    const same = !toDashboard && kind && _canTab(SAME[kind][m]) ? SAME[kind][m] : '';
    const target = same ? same : toDashboard ? DASH[m] : m === 'd2d'
      ? (D2D_SALES_TAB_KEYS.has(state._lastD2dTab) ? state._lastD2dTab : 'd2d_dashboard')
      : m === 'techs' ? 'techs'
      : m === 'all' ? 'all_dashboard'
      : ((INSIDE_SALES_TAB_KEYS.has(state._lastIsTab) || LOYALTY_TAB_KEYS.has(state._lastIsTab)) && state._lastIsTab !== 'competitions' ? state._lastIsTab : 'dashboard');
    state.view = target;
    history.replaceState(null, '', VIEW_TO_HASH[target] || '#' + target);
    mountApp();
}
const REP_TYPE_PICKER_VIEWS = new Set(['dashboard', 'd2d_dashboard', 'techs', 'all_dashboard', 'commission', 'pay', 'sales', 'd2d_sales', 'tech_sales', 'tech_pay', 'nrla', 'competitions']);
function salesModeToggle(mode) {
  const role = state.profile?.role;
  const opts = repWorldOptions(role);
  if (!opts.length) return null;
  // On a dashboard the same picker sits inside the dashboard's Filters panel (indicators: Rep type row, per Isaac
  // Nov 16) — so it isn't drawn twice here.
  if (typeof IND_WORLD !== 'undefined' && IND_WORLD[state.view]) return null;
  // Rep type (per Isaac, Dec 18 2026): only where the page is the same for every rep type: the Dashboards, Commissions and
  // Competitions. Scorecards, Renewals, Proactive Outreach, Calendar and Wallet are not, so the picker is not drawn there.
  if (!REP_TYPE_PICKER_VIEWS.has(state.view)) return null;
  return repWorldPicker(mode, 'sales-mode-toggle flex items-stretch gap-1.5 ml-auto shrink-0 py-1.5');
}
// The Rep type picker + default star (per Isaac, Oct 28) — one control, same look on every tab.
function repWorldPicker(mode, cls) {
  const opts = repWorldOptions(state.profile?.role);
  if (opts.length < 2) return null;  // One compact Rep type picker, right side of the bar, same look on every tab (per Isaac, Oct 28 — the row of
  // Office Staff / Sales Rep / Technician / All buttons is gone). The ★ beside it sets your default dashboard,
  // same as the star in the dashboard's Filters.
  // One joined control (per Isaac, Nov 8): the picker and the default-star share a single border, and the star
  // carries a word — "Default" / "Set default" — so it reads as "this rep type is / isn't my default dashboard"
  // rather than two unrelated buttons sitting next to each other.
  const sel = el('select', {
    class: 'px-2.5 py-1 text-[11px] font-semibold cursor-pointer',
    style: { border: '0', outline: 'none', background: 'var(--card)', color: 'var(--text)', borderRadius: '0' },
    title: 'Rep type — switches the whole section (Dashboard, Sales, Pay…)',
    onchange: (e) => { if (e.target.value !== mode) switchRepWorld(e.target.value); },
  }, ...opts.map(([m, label]) => el('option', { value: m, selected: mode === m }, m === 'all' ? 'All rep types' : label)));
  const on = typeof getFavWorld === 'function' && getFavWorld() === mode;
  const star = typeof setFavWorld === 'function' ? el('button', {
    type: 'button', class: 'text-[11px] font-semibold leading-none transition hover:brightness-95 flex items-center gap-1 shrink-0 whitespace-nowrap',
    style: { padding: '0 10px', alignSelf: 'stretch', borderLeft: '1px solid ' + (on ? 'var(--accent)' : 'var(--border-2)'), color: on ? 'var(--accent)' : 'var(--text-muted)', background: on ? 'rgba(223,100,58,.08)' : 'var(--card)' },
    title: on ? 'This rep type opens by default when you sign in — click to clear' : 'Open on this rep type by default when you sign in',
    onclick: () => {
      setFavWorld(on ? '' : mode);
      const name = (opts.find(o => o[0] === mode) || [])[1] || '';
      if (typeof toast === 'function') toast(on ? 'Default cleared — you’ll open on Office Staff' : (mode === 'all' ? 'All rep types' : name) + ' is now your default dashboard', 'ok');
      mountApp();
    },
  }, el('span', { style: { fontSize: '13px' } }, on ? '★' : '☆'), on ? null : el('span', { class: 'hidden sm:inline' }, 'Set default')) : null;   // once set: just the lit star (per Isaac, Nov 8)
  return el('div', { class: cls || 'flex items-stretch shrink-0', 'data-world-pick': '1' },
    el('div', { class: 'inline-flex items-stretch rounded-xl border overflow-hidden', style: { borderColor: on ? 'var(--accent)' : 'var(--border-2)', background: 'var(--card)' } }, sel, star));
}
// Competitions rides in every sub-tab bar now (per Isaac, Dec 17 2026: "put competitions inside of the home tab too"),
// ahead of Wallet. Same visibility rule the top-level entry had: everyone, unless the feature is off, an auditor without
// view_comps, or a rep without view_comps. The view key stays 'nrla'; it is not in any tab-key set (so no world guards fire).
function _compsSubTab(tabs) {
  const r = state.profile?.role;
  if (!featureOn('competitions')) return tabs;
  if (isAuditorRole(r) ? !userCan('view_comps') : (!isAdminRole(r) && !userCan('view_comps'))) return tabs;
  const out = tabs.filter(([k]) => k !== 'nrla'), at = out.findIndex(([k]) => k === 'wallet');
  out.splice(at < 0 ? out.length : at, 0, ['nrla', 'Competitions']);
  return out;
}
// Commissions, Commission Credit and Market ride in the same bars (per Isaac, Dec 17 2026: "put commissions and
// commission credit inside of it as well", "market inside of the home tab too"). The first two are registered modules
// (they keep their own canView); Market is the whyridd.com link, opened in a new tab like before.
const HOME_MODULE_IDS = ['dashp'];   // Commission Credit (ticketdata) is back on the top bar beside Home and Reporting (per Isaac, Dec 17 2026): it is an admin tool, not a rep tab
const MARKET_URL = 'https://whyridd.com/market';
// Market opens in a new tab; when the browser or the installed phone app blocks the new tab (window.open gives back nothing),
// it opens in this one instead so the tap always goes somewhere (per Isaac, Dec 17 2026: Drew's Market tab did nothing).
function openMarket() { let w = null; try { w = window.open(MARKET_URL, '_blank'); } catch (e) { w = null; } if (w) { try { w.opener = null; } catch (e) {} } else { location.href = MARKET_URL; } }
function _marketInHome() { const e = _brand().EXTERNAL_LINK !== undefined ? _brand().EXTERNAL_LINK : { label: 'RIDDMADE', url: 'https://whyridd.com' }; return !!(e && e.url === 'https://whyridd.com'); }
function _homeExtraTabs(tabs) {
  const mods = _visibleModules().filter(m => HOME_MODULE_IDS.includes(m.id)).sort((a, b) => HOME_MODULE_IDS.indexOf(a.id) - HOME_MODULE_IDS.indexOf(b.id)).map(m => [m.id, m.label || m.id]);
  const extra = [...mods, ..._marketInHome() ? [['__market', 'Market \u2197']] : []];
  if (!extra.length) return tabs;
  const out = tabs.filter(([k]) => !extra.some(([e]) => e === k)), at = out.findIndex(([k]) => k === 'wallet');
  out.splice(at < 0 ? out.length : at, 0, ...extra);
  return out;
}
// The bar's order (per Isaac, Dec 17 2026): Dashboard, Competitions, Commissions, Commission Credit, Scorecards,
// Renewals, Calendar, Market. Proactive Outreach follows Renewals; Wallet sits just above Market, which is last (a desktop shows Wallet on the top bar; per Isaac, Dec 17 2026).
const HOME_TAB_ORDER = ['dashboard', 'd2d_dashboard', 'techs', 'all_dashboard', 'nrla', 'dashp', 'ticketdata', 'scorecards', 'loyalty_renewals', 'loyalty_health', 'calendar', 'wallet', '__market'];
function _homeOrder(tabs) {
  const rank = (k) => { const i = HOME_TAB_ORDER.indexOf(k); return i < 0 ? HOME_TAB_ORDER.indexOf('__market') - 0.5 : i; };
  return tabs.map((t, i) => [t, i]).sort((a, b) => rank(a[0][0]) - rank(b[0][0]) || a[1] - b[1]).map(x => x[0]);
}
// A bar for a registered-module view (Commissions / Commission Credit), wearing the bar you came from.
function _homeBarForModule() {
  const k = _compsBarKind();
  return k === 'techs' ? d2dSalesSubTabs('techs') : k === 'd2d' ? d2dSalesSubTabs() : k === 'all' ? d2dSalesSubTabs('all') : insideSalesSubTabs();
}
// Which bar the Competitions page wears: the one you came from (set when a bar renders), else your rep type's.
function _compsBarKind() {
  if (state._barKind) return state._barKind;
  const g = state.profile ? repTypeGroup(state.profile) : 'office';
  return g === 'tech' ? 'techs' : g === 'd2d' ? 'd2d' : 'inside';
}
function insideSalesSubTabs() {
  const tabs = _homeOrder(_homeExtraTabs(_compsSubTab(insideSalesTabsFor(state.profile?.role))));
  // A one-tab bar is just noise — auditors land straight on Sales.
  if (tabs.length < 2) return null;
  const go = (k) => { if (k === '__market') { openMarket(); return; } state.view = k; state._navChosen = true; history.replaceState(null, '', VIEW_TO_HASH[k] || '#' + k); mountApp(); };
  // Desktop: static tab bar. Mobile: the tabs wrapped onto two cramped rows
  // and fought the Inside/D2D toggle for space — consolidated into ONE
  // dropdown that shows the current tab and jumps on select.
  const tabBar = el('div', { class: 'hidden sm:flex items-center flex-wrap gap-x-1 gap-y-0' },
    ...tabs.map(([k, label]) => {
      const active = state.view === k;
      return el('button', {
        // Wallet is on the top bar on a desktop, so its sub-tab only shows where that bar does not (per Isaac, Dec 15 2026).
        class: 'px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap' + (k === 'wallet' ? ' rm-phone' : ''),
        style: {
          borderBottom: active ? '2px solid var(--accent)' : '2px solid transparent',
          color: active ? 'var(--text)' : 'var(--text-muted)',
          marginBottom: '-1px',
        },
        onclick: () => go(k),
      }, label);
    }));
  const tabSelect = el('div', { class: 'sales-tab-select sm:hidden flex-1 min-w-0 py-1.5' },
    el('select', {
      class: 'w-full rounded-lg border px-2.5 py-1 text-[11px] font-bold',
      style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      onchange: (e) => go(e.target.value),
    }, ...tabs.map(([k, label]) => el('option', { value: k, selected: state.view === k }, label))));
  return el('div', { class: 'sales-subtabs flex items-center flex-wrap gap-x-1 gap-y-0 border-b mb-4', style: { borderColor: 'var(--border)' } },
    tabBar,
    tabSelect,
    salesModeToggle('inside'));
}
// D2D counterpart — same bar, same mobile dropdown consolidation, with the
// admin Inside/D2D/Techs toggle riding in front.
function d2dSalesSubTabs(mode) {
  const tabs = (mode === 'all' ? [['all_dashboard', 'Dashboard']] : mode === 'techs' ? TECH_TABS : D2D_SALES_TABS).filter(([k]) => viewFeatureOn(k))
    .filter(([k]) => isAdminRole(state.profile?.role) || !VIEW_TAB_PERM[k] || userCan(VIEW_TAB_PERM[k]))   // Settings → Permissions
    .filter(([k]) => !isOfficeOfficeRole(state.profile?.role) || k === 'd2d_dashboard' || k === 'techs');   // Office Staff - Office: the other worlds' dashboards only
  tabs.splice(0, tabs.length, ..._homeOrder(_homeExtraTabs(_compsSubTab(tabs))));
  const go = (k) => { if (k === '__market') { openMarket(); return; } state.view = k; state._navChosen = true; history.replaceState(null, '', VIEW_TO_HASH[k] || '#' + k); mountApp(); };
  const tabBar = el('div', { class: 'hidden sm:flex items-center flex-wrap gap-x-1 gap-y-0' },
    ...tabs.map(([k, label]) => {
      const active = state.view === k;
      return el('button', {
        class: 'px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap',
        style: {
          borderBottom: active ? '2px solid var(--accent)' : '2px solid transparent',
          color: active ? 'var(--text)' : 'var(--text-muted)',
          marginBottom: '-1px',
        },
        onclick: () => go(k),
      }, label);
    }));
  const tabSelect = el('div', { class: 'sales-tab-select sm:hidden flex-1 min-w-0 py-1.5' },
    el('select', {
      class: 'w-full rounded-lg border px-2.5 py-1 text-[11px] font-bold',
      style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      onchange: (e) => go(e.target.value),
    }, ...tabs.map(([k, label]) => el('option', { value: k, selected: state.view === k }, label))));
  return el('div', { class: 'sales-subtabs flex items-center flex-wrap gap-x-1 gap-y-0 border-b mb-4', style: { borderColor: 'var(--border)' } },
    tabBar,
    tabSelect,
    salesModeToggle(mode === 'all' ? 'all' : mode === 'techs' ? 'techs' : 'd2d'));
}

// ── Independent section re-render ─────────────────────────────────────────
// Lets a chart/section repaint just itself instead of triggering a full
// mountApp(). A section is wrapped via indSection(id, build): the builder is
// remembered, and refreshIndSection(id) rebuilds only that section's host
// (destroying any Chart.js instances first so canvases don't leak). Inside a
// section's own builder we shadow `mountApp` with refreshIndSection so every
// local control (toggles, pickers, sorts) updates only that card.
const _indSectionBuilders = {};
function indSection(id, build) {
  _indSectionBuilders[id] = build;
  const host = el('div', { 'data-indsection': id });
  host.append(build());
  return host;
}
function refreshIndSection(id) {
  const build = _indSectionBuilders[id];
  const host = document.querySelector('[data-indsection="' + CSS.escape(id) + '"]');
  if (!build || !host) { mountApp(); return; }   // fallback if not mounted
  if (window.Chart && Chart.getChart) {
    host.querySelectorAll('canvas').forEach(c => { const ch = Chart.getChart(c); if (ch) ch.destroy(); });
  }
  host.innerHTML = '';
  host.append(build());
  if (typeof fitCardNumbers === 'function') requestAnimationFrame(fitCardNumbers);
}

// ── Card-only refresh on the Sales dashboards (per Isaac, Oct 16) ─────────
// "Every table should be independent": flipping Sales Mix between Subscriptions
// and Offices used to rebuild the whole page, so the Power Ranking chart redrew
// too. When mountApp() runs from a click / change INSIDE one dashboard card, and
// nothing page-wide moved (date, rep type, lens, filters, grouping, comps,
// exclusions, data, edit mode), the page is rebuilt off-screen and ONLY that card
// is swapped in. Anything else — the top bar, modals, page-wide state — still
// takes the normal full render. Charts only paint their own canvas, so the cards
// left in place are never touched.
let _indGlobalFpAtMount = null;
function _indGlobalFp() {
  const st = state;
  return JSON.stringify([st.view, st.profile && st.profile.id, st.indicatorDept, st.indicatorsRangePreset, st.indicatorsCustomStart, st.indicatorsCustomEnd,
    st.indicatorsGroupBy, st.indicatorAcctStatus, st.indicatorPassedAudit, st._indicatorRepOfficeFilter, st._indicatorRepTeamFilter, st._indicatorRepTierFilter,
    st.indicatorExcl || null, st.indicatorsComps, st._indicatorActiveCompId, st._indicatorRankExclude || null, st._dashLens, !!st._editMode, st.theme,
    (typeof _indCfgRev !== 'undefined') ? _indCfgRev : 0, (st._indicatorRawSales || []).length, st.indicatorsUploadedAt || null]);
}
function _indPartialMount() {
  try {
    const ev = window.event;
    if (!ev || !(ev.target instanceof Element) || !/^(click|change|input|keydown|keyup|submit|pointerup|mouseup)$/.test(ev.type)) return false;
    if (typeof IND_WORLD === 'undefined' || !(IND_WORLD[state.view] || state.view === 'indicators')) return false;
    if (state._editMode || _lastMountedView !== state.view || _indGlobalFpAtMount == null || _indGlobalFp() !== _indGlobalFpAtMount) return false;
    // The OUTERMOST dashboard card the click came from.
    let sec = null;
    for (let n = ev.target; n && n !== document.body; n = n.parentElement) {
      if (n.classList && n.classList.contains('modal-overlay')) return false;
      if (n.id === 'indFixedBar') return false;
      if (n.hasAttribute && (n.hasAttribute('data-section') || n.hasAttribute('data-lazykey'))) sec = n;
    }
    if (!sec || !sec.isConnected) return false;
    const lk = sec.getAttribute('data-lazykey'), ds = sec.getAttribute('data-section');
    const x = window.scrollX || 0, y = window.scrollY || 0;
    const build = state.view === 'indicators' ? viewIndicators : viewWorldDashboard;
    let fresh;
    window._indSyncLazy = new Set(lk ? [lk] : []);
    try { fresh = build(); } finally { window._indSyncLazy = null; }
    if (!fresh || !fresh.querySelector) return false;
    const nn = fresh.querySelector(lk ? '[data-lazykey="' + CSS.escape(lk) + '"]' : '[data-section="' + CSS.escape(ds) + '"]');
    if (!nn || nn.hasAttribute('data-lazy')) return false;
    if (sec.style.order && !nn.style.order) nn.style.order = sec.style.order;
    if (sec.style.display === 'none') nn.style.display = 'none';
    if (window.Chart && Chart.getChart) sec.querySelectorAll('canvas').forEach(c => { try { const ch = Chart.getChart(c); if (ch) ch.destroy(); } catch (e) { /* gone */ } });
    sec.replaceWith(nn);
    requestAnimationFrame(() => { try { if (typeof fitCardNumbers === 'function') fitCardNumbers(nn); } catch (e) { /* nicety */ } if (Math.abs((window.scrollY || 0) - y) > 1) window.scrollTo(x, y); });
    return true;
  } catch (e) { console.warn('[ridd] card-only refresh fell back to a full render', e); window._indSyncLazy = null; return false; }
}

// ── White-screen safety net ────────────────────────────────────────────────
// A crash anywhere inside a render used to leave the page blank with the only
// clue buried in the console. Wrap every mountApp call: log the crash and show
// the standard error screen (with its reload path) instead of a white page.
// (Function declarations hoist, so `mountApp` is already bound here; rebinding
// the name routes every later call site through the guard.)
{
  const _mountAppInner = () => mountApp; // capture lazily to dodge TDZ ordering
  let _wrapped = false;
  setTimeout(() => {
    if (_wrapped) return; _wrapped = true;
    const inner = _mountAppInner();
    mountApp = function () {
      if (_indPartialMount()) return;   // a toggle inside one dashboard card repaints only that card (per Isaac, Oct 16)
      try { return inner.apply(this, arguments); }
      catch (err) {
        console.error('[ridd] render crashed', err);
        try { mountError(err); }
        catch (e2) {
          document.body.innerHTML = '<div style="padding:32px;font-family:system-ui,sans-serif"><h2 style="margin:0 0 8px">Something broke while rendering</h2><pre style="white-space:pre-wrap;color:#DC2626">' + String((err && err.message) || err).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) + '</pre><button onclick="location.reload()" style="margin-top:12px;padding:8px 14px;cursor:pointer">Reload</button></div>';
        }
      }
    };
  }, 0);
}
// ── My Settings (non-admin gear) ──────────────────────────────────────────
// The gear sits in the SAME header spot for every role — admins land on the
// full Settings page, everyone else gets this focused sheet: personal goal
// (sellers only), change password, sign out.
// Fire-and-forget Slack DM to a user (their ⚙ My Settings opt-in decides
// whether it actually sends). Callers never await or block on this.
function notifySlack(userId, text) {
  try {
    if (DEMO || !userId || !text || !state.session) return;
    const _p = (state.allProfiles || []).find(x => x.id === userId) || (state.profile && state.profile.id === userId ? state.profile : null);
    if (_p && !slackAllowedFor(_p)) return;   // Slack is off for this rep type (Configurations)
    fetch('/api/slack-dm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (state.session.access_token || '') },
      body: JSON.stringify({ user_id: userId, text }),
    }).catch(() => { /* best-effort */ });
  } catch (e) { /* never block the caller */ }
}
function openMySettingsModal() {
  const p = state.profile || {};
  // Annual goal: Goals section below for anyone with a player card (per Isaac, Oct 16); Slack DMs are an
  // office-staff feature — sellers and partners don't see either section.
  const officeStaff = (typeof isOfficeStaffProfile === 'function') ? isOfficeStaffProfile(p) : (typeof isOfficeStaffRole === 'function' && isOfficeStaffRole(p.role));
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const secLabel = (t) => el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, t);

  // ── Slack notifications (per Isaac) — every user can opt in. Member ID
  // comes from Slack: profile → ⋮ → Copy member ID. Writes own row only
  // via the set_my_slack RPC (slack_notify.sql). ──
  const slackId = el('input', {
    type: 'text', value: p.slack_member_id || '', placeholder: 'Slack Member ID, e.g. U0123ABCD', title: 'Slack: your profile \u2192 \u22ee \u2192 Copy member ID',
    class: 'flex-1 rounded-lg border px-2.5 py-1 text-[11px]', style: { minWidth: '0' },
  });
  const slackOn = el('input', { type: 'checkbox', class: 'cursor-pointer' });
  slackOn.checked = !!p.slack_notify;
  const slackBtn = el('button', {
    class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95 whitespace-nowrap',
    style: { background: 'var(--accent)', color: 'var(--accent-text)' },
    onclick: async () => {
      try {
        const { error } = await supabase.rpc('set_my_slack', { member_id: slackId.value.trim(), notify: !!slackOn.checked });
        if (error) throw error;
        state.profile.slack_member_id = slackId.value.trim() || null;
        state.profile.slack_notify = !!slackOn.checked;
        toast(slackOn.checked ? 'Slack notifications ON' : 'Slack notifications off', 'success');
        if (slackOn.checked && slackId.value.trim()) notifySlack(p.id, '\ud83d\udc4b You\u2019re wired up \u2014 RIDD app notifications will land here.');
      } catch (err) {
        toast(/set_my_slack/.test(String(err.message)) ? 'An admin needs to run slack_notify.sql in Supabase first' : (err.message || 'Save failed'), 'error');
      }
    },
  }, 'Save');
  const slackSection = el('div', { class: 'flex flex-col gap-2' },
    secLabel('Slack notifications'),
    el('label', { class: 'flex items-center gap-2 text-sm cursor-pointer' }, slackOn,
      el('span', {}, 'DM me app notifications (audit results and more)')),
    el('div', { class: 'flex items-center gap-2' }, slackId, slackBtn));   // (how-to caption dropped per Isaac, Nov 7 — the input's placeholder + title carry it)

  // ── Change password — same policy + live checklist as the reset screen. ──
  const pwCur = el('input', { type: 'password', placeholder: 'Current password', autocomplete: 'current-password', class: 'w-full rounded-lg border px-2.5 py-1 text-[12px]', style: { height: '34px', boxSizing: 'border-box' } });   // the old password comes first (per Isaac, Dec 17 2026)
  const pw1 = el('input', { type: 'password', placeholder: 'New password', autocomplete: 'new-password', class: 'w-full rounded-lg border px-2.5 py-1 text-[12px]', style: { height: '34px', boxSizing: 'border-box' } });
  const pw2 = el('input', { type: 'password', placeholder: 'Confirm new password', autocomplete: 'new-password', class: 'w-full rounded-lg border px-2.5 py-1 text-[12px]', style: { height: '34px', boxSizing: 'border-box' } });
  const policyList = el('div', { class: 'flex flex-col gap-1 text-[11px]' },
    ...PASSWORD_POLICY.map(r => el('div', { 'data-req': r.label, style: { color: 'var(--text-subtle)', transition: 'color .15s' } }, '○ ' + r.label)));
  pw1.addEventListener('input', () => {
    PASSWORD_POLICY.forEach(r => {
      const row = policyList.querySelector('[data-req="' + r.label + '"]');
      if (!row) return;
      const ok = r.test(pw1.value);
      row.textContent = (ok ? '✓ ' : '○ ') + r.label;
      row.style.color = ok ? '#DF643A' : 'var(--text-subtle)';
    });
  });
  const pwBtn = el('button', {
    class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border transition hover:brightness-95',
    style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
    onclick: async (e) => {
      const btn = e.currentTarget;
      const missing = passwordPolicyErrors(pw1.value);
      if (!DEMO && !pwCur.value) { toast('Enter your current password first', 'error'); return; }
      if (missing.length) { toast('Password needs: ' + missing.join(' · ').toLowerCase(), 'error'); return; }
      if (pw1.value !== pw2.value) { toast('Passwords don\'t match', 'error'); return; }
      if (DEMO) { toast('Demo mode — password would be updated in production', 'info'); return; }
      btn.disabled = true; btn.textContent = 'Updating…';
      try {
        // The current password has to be right before anything changes (per Isaac, Dec 17 2026): the same sign-in the login screen uses, for this account only.
        let mail = String((p && p.email) || ''); if (!mail) { try { const u = await supabase.auth.getUser(); mail = String((u && u.data && u.data.user && u.data.user.email) || ''); } catch (e1) { /* below */ } }
        if (!mail) throw new Error('Could not confirm who you are \u2014 sign out and back in, then try again.');
        const chk = await Promise.race([supabase.auth.signInWithPassword({ email: mail, password: pwCur.value }), new Promise((_, rej) => setTimeout(() => rej(new Error('Taking too long \u2014 close other tabs with the app open and try again.')), 12000))]);
        if (chk.error) throw new Error('Current password is incorrect');
        // Same guard as the reset screen: the SDK's cross-tab auth lock can
        // stall updateUser silently (app open in another tab) — surface a
        // clear retry message instead of an eternal "Updating…".
        const { error } = await Promise.race([
          supabase.auth.updateUser({ password: pw1.value }),
          new Promise((_, rej) => setTimeout(
            () => rej(new Error('Taking too long — close other tabs with the app open and try again.')), 12000)),
        ]);
        if (error) throw error;
        pwCur.value = ''; pw1.value = ''; pw2.value = '';
        pw1.dispatchEvent(new Event('input'));
        toast('Password updated', 'success');
      } catch (err) {
        toast(err.message || 'Password update failed', 'error');
      } finally { btn.disabled = false; btn.textContent = 'Update Password'; }
    },
  }, 'Update Password');

  // Get the app on your phone (per Isaac, Nov 7): a banner at the top, one tap. Hidden once the app is installed.
  const installBanner = (() => {
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    if (standalone) return null;
    const canPrompt = !!window._riddInstallEvt;
    const sub = canPrompt ? 'One tap \u2014 opens like a real app, no app store.'
      : isIOS ? 'Safari \u2192 Share \u2192 Add to Home Screen' : 'Chrome or Edge \u2192 \u22ee menu \u2192 Install app';
    const btn = canPrompt ? el('button', {
      class: 'rounded-lg px-3 py-1.5 text-[11px] font-bold whitespace-nowrap transition hover:brightness-95',
      style: { background: 'var(--accent)', color: 'var(--accent-text, #fff)' },
      onclick: async (e) => { const evt = window._riddInstallEvt; window._riddInstallEvt = null; e.currentTarget.disabled = true; try { evt.prompt(); } catch { /* dismissed */ } },
    }, 'Install') : null;
    return el('div', { class: 'rounded-xl px-3 py-2.5 flex items-center gap-2.5 flex-wrap', style: { flex: '1 1 0', minWidth: '0', background: 'rgba(223,100,58,.10)', border: '1px solid rgba(223,100,58,.35)' } },   // sits to the right of the photo (per Isaac, Dec 17 2026)
      el('div', { class: 'flex-1 text-[12px] font-bold', style: { minWidth: '0' }, title: sub }, 'Install RIDD Sales App on your phone'),   // no icon or description (per Isaac, Dec 17 2026); the how-to is the hover text
      btn);
  })();
  const card = el('div', { class: 'card w-full max-w-sm overflow-hidden flex flex-col' },
    el('div', { class: 'flex items-center justify-between px-5 pt-5 pb-3' },
      el('div', {},
        el('h2', { class: 'text-lg font-bold' }, 'My Settings'),
        el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } },
          (p.full_name || '') + ' · ' + roleLabel(p.role))),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' }, onclick: close }, '×')),
    el('div', { class: 'px-5 pb-5 flex flex-col gap-5' },
      // Profile (per Isaac, Dec 17 2026: Account = the user's own account): photo, name, email. The photo uses the same
      // crop-and-save the admin user editor has; profiles.avatar_url is the one column the self-update guard lets a user write.
      el('div', { class: 'flex items-stretch gap-3' },   // photo column and install card share one height (per Isaac, Dec 17 2026)
        el('div', { class: 'flex flex-col items-center justify-between gap-1.5 shrink-0' },
          (typeof avatarNode === 'function') ? avatarNode(p.avatar_url || null, String(p.full_name || '?').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase(), 'w-16 h-16 text-lg') : null,
          el('button', { class: 'text-[11px] font-bold whitespace-nowrap transition hover:underline', style: { color: 'var(--accent)' },
            onclick: () => { if (typeof changeProfileAvatar === 'function') { close(); changeProfileAvatar(state.profile); } } }, p.avatar_url ? 'Change photo' : 'Add a photo')),
        // The phone-install card rides to the right of the photo; no email shown (per Isaac, Dec 17 2026).
        installBanner),
      // (Time zone option removed — per Isaac, Dec 17 2026: always automatic from the device's location.)
      // (Slack notifications are no longer a user option — per Isaac, Dec 17 2026: mandatory for reps, and admins decide who gets Slacks.)
      // Goals (per Isaac, Oct 16): anyone with a player card sets their own annual goal here.
      (typeof myGoalCard === 'function' && myGoalCard(true)) ? el('div', { class: 'flex flex-col gap-2' }, myGoalCard(true)) : null,
      el('div', { class: 'flex flex-col gap-2' },
        secLabel('Change Password'),
        pwCur, pw1, pw2, policyList, pwBtn),
      el('div', { class: 'pt-3 border-t flex items-center justify-between', style: { borderColor: 'var(--border)' } },
        el('button', {
          class: 'text-xs font-semibold transition hover:underline',
          style: { color: '#DC2626' },
          onclick: async () => { if (DEMO) { location.href = location.pathname; return; } await supabase.auth.signOut(); },
        }, 'Sign out'),
        // Forgot password (per Isaac, Dec 17 2026): sends the reset link to the account's own email, the same link the login screen sends.
        el('button', { class: 'text-xs font-semibold transition hover:underline', style: { color: 'var(--text-muted)' },
          onclick: async (e) => {
            if (DEMO) { toast('Demo mode \u2014 a reset link would be emailed', 'info'); return; }
            const b = e.currentTarget; b.disabled = true;
            try {
              let mail = String((p && p.email) || ''); if (!mail) { const u = await supabase.auth.getUser(); mail = String((u && u.data && u.data.user && u.data.user.email) || ''); }
              if (!mail) throw new Error('No email on this account');
              const { error } = await supabase.auth.resetPasswordForEmail(mail, { redirectTo: authEmailRedirectUrl() });
              if (error) throw error;
              toast('Reset link sent \u2014 check your email', 'success');
            } catch (err) { toast(err.message || 'Could not send the link', 'error'); } finally { b.disabled = false; }
          } }, 'Forgot password?'))));
  overlay.append(card);
  document.body.append(overlay);
}

// ═══ PER-USER PAGE LAYOUT — 🔧 edit mode (per Isaac) ═══════════════════
// EVERY user can reshape ANY tab into their own view: in edit mode each
// top-level section grows a handle (↑ move up · ↓ move down · ✕ hide, ＋
// bring back). Layouts persist per user + per tab on this device and apply
// on every render. Fixed bars (and their spacers) are locked in place.
function _userLayoutKey() {
  const uid = (state.profile && state.profile.id) || 'anon';
  // The three world dashboards are all Indicators — one saved layout, the one reps already had on the Indicators tab.
  return 'ridd_layout_v1::' + uid + '::' + ((typeof IND_WORLD !== 'undefined' && IND_WORLD[state.view]) ? 'indicators2' : state.view);   // 'indicators2' (Oct 5): the page order was reworked, so layouts saved against the old order start fresh
}
function _userLayoutPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(_userLayoutKey()) || 'null');
    if (p && typeof p === 'object') return { order: Array.isArray(p.order) ? p.order : [], hidden: Array.isArray(p.hidden) ? p.hidden : [] };
  } catch { /* fresh */ }
  return { order: [], hidden: [] };
}
function _saveUserLayoutPrefs(p) {
  try { localStorage.setItem(_userLayoutKey(), JSON.stringify(p)); } catch { /* private mode */ }
  if (typeof pushUserPrefsSoon === 'function') pushUserPrefsSoon();
}
function applyUserLayout(root) {
  const kids = [...root.children];
  if (!kids.length) return;
  // Stable-ish keys: explicit data-section / id wins, else the position.
  const keyOf = (n, i) => (n.dataset && n.dataset.section) ? 's:' + n.dataset.section : (n.id ? 'i:' + n.id : 'n:' + i);
  const isLocked = (n) => !!(n.querySelector && (n.querySelector('#indFixedBar') || n.querySelector('#indBarSpacer')));
  const entries = kids.map((n, i) => ({ n, key: keyOf(n, i), locked: isLocked(n) }));
  const editable = entries.filter(e => !e.locked);
  if (!editable.length) return;
  const prefs = _userLayoutPrefs();
  const byKey = new Map(editable.map(e => [e.key, e]));
  const orderedEditable = [
    ...prefs.order.map(k => byKey.get(k)).filter(Boolean),
    ...editable.filter(e => !prefs.order.includes(e.key)),
  ];
  // Locked nodes hold their slots; editable slots refill from the queue.
  let qi = 0;
  entries.map(e => e.locked ? e.n : orderedEditable[qi++].n).forEach(n => root.append(n));
  const finalKeys = orderedEditable.map(e => e.key);
  const hidden = new Set(prefs.hidden.filter(k => byKey.has(k)));
  const save = (order, hiddenArr) => { _saveUserLayoutPrefs({ order, hidden: hiddenArr }); mountApp(); };
  orderedEditable.forEach((e, idx) => {
    const isHid = hidden.has(e.key);
    if (!state._editMode) {
      if (isHid) e.n.style.display = 'none';
      return;
    }
    if (!e.n.style.position) e.n.style.position = 'relative';
    e.n.style.outline = '2px dashed ' + (isHid ? '#A9441F' : 'var(--accent)');
    e.n.style.outlineOffset = '2px';
    e.n.style.opacity = isHid ? '.35' : '';
    const mk = (glyph, title, onclick, disabled) => el('button', {
      class: 'cursor-pointer',
      style: { minWidth: '26px', height: '26px', borderRadius: '0', border: 'none', background: 'var(--text)', color: 'var(--bg)', fontSize: glyph.length > 1 ? '10px' : '12px', fontWeight: '900', opacity: disabled ? '.35' : '1', boxShadow: 'var(--shadow-lg)', display: 'grid', placeItems: 'center', padding: glyph.length > 1 ? '0 8px' : '0' },
      title, onclick: disabled ? undefined : (ev) => { ev.stopPropagation(); onclick(); },
    }, glyph);
    e.n.append(el('div', { style: { position: 'absolute', top: '6px', right: '6px', zIndex: 35, display: 'flex', gap: '4px' } },
      mk('\u2191', 'Move this section up', () => { const ks = [...finalKeys]; ks.splice(idx - 1, 0, ks.splice(idx, 1)[0]); save(ks, [...hidden]); }, idx === 0),
      mk('\u2193', 'Move this section down', () => { const ks = [...finalKeys]; ks.splice(idx + 1, 0, ks.splice(idx, 1)[0]); save(ks, [...hidden]); }, idx === orderedEditable.length - 1),
      mk(isHid ? 'Show' : 'Hide', isHid ? 'Show this section again' : 'Hide this section (your view only \u2014 nothing is deleted)', () => {
        const h = new Set(hidden);
        if (isHid) h.delete(e.key); else h.add(e.key);
        save(finalKeys, [...h]);
      })));
  });
}
// ── ADOPTION TELEMETRY (per Isaac) — tiny fire-and-forget pings: one
// 'login' per session, one 'view' per tab per 10 minutes. Silent until
// usage_telemetry.sql runs; can never break the app.
const _usagePinged = { login: false, views: {} };
function usagePing(event, detail) {
  try {
    if ((typeof DEMO !== 'undefined' && DEMO) || !state.profile || !state.session) return;
    const now = Date.now();
    if (event === 'login') {
      if (_usagePinged.login) return;
      _usagePinged.login = true;
    } else if (event === 'view') {
      const last = _usagePinged.views[detail] || 0;
      if (now - last < 10 * 60000) return;
      _usagePinged.views[detail] = now;
    }
    supabase.from('usage_events').insert({ profile_id: state.profile.id, event, detail: detail || null })
      .then(() => { /* ok */ }, () => { /* table not created yet — fine */ });
  } catch (e) { /* telemetry must never break the app */ }
}

// 📣 Feedback — from the gear menu on any page (per Isaac): a note plus
// screenshots / screen recordings. Files go to the private "feedback"
// bucket under the sender's folder, the note + attachment list hit
// /api/feedback (Slack + usage_events.meta), and admins see it all under
// Settings → Usage → Adoption → Feedback.
function openFeedbackModal() {
  const overlay = el('div', { class: 'modal-overlay' });
  const _escClose = (e) => { if (e.key === 'Escape' || !overlay.isConnected) { overlay.remove(); document.removeEventListener('keydown', _escClose); } };
  document.addEventListener('keydown', _escClose);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const MAX_FILES = 6, MAX_MB = 50;
  const files = [];   // File objects picked so far
  const ta = el('textarea', {
    class: 'w-full rounded-lg border px-3 py-2 text-sm',
    style: { borderColor: 'var(--border-2)', background: 'var(--input-bg)', minHeight: '110px', resize: 'vertical' },
    placeholder: 'Bug, idea, confusing screen, wrong number — anything. Add a screenshot or a screen recording below if it helps.',
  });
  const list = el('div', { class: 'flex flex-col gap-1.5' });
  const drawList = () => {
    list.replaceChildren(...files.map((f, i) => {
      const isImg = /^image\//.test(f.type);
      const thumb = isImg ? el('img', { src: URL.createObjectURL(f), style: { width: '36px', height: '36px', objectFit: 'cover', borderRadius: '6px', flexShrink: 0 } })
        : el('span', { class: 'inline-flex items-center justify-center', style: { fontSize: '14px', width: '36px', height: '36px', borderRadius: '6px', background: 'var(--card-2)', flexShrink: 0 } }, /^video\//.test(f.type) ? '🎥' : '📄');
      return el('div', { class: 'flex items-center gap-2 rounded-lg border px-2 py-1.5', style: { borderColor: 'var(--border)' } },
        thumb,
        el('div', { class: 'min-w-0 flex-1' },
          el('div', { class: 'text-[11px] font-semibold truncate' }, f.name),
          el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, (f.size / 1048576).toFixed(1) + ' MB · ' + (f.type || 'file'))),
        el('button', { class: 'text-[11px] px-2 py-0.5 rounded-lg border', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, onclick: () => { files.splice(i, 1); drawList(); } }, 'Remove'));
    }));
  };
  const addFiles = (fl) => {
    for (const f of Array.from(fl || [])) {
      if (files.length >= MAX_FILES) { toast('Up to ' + MAX_FILES + ' files per message', 'warn'); break; }
      if (f.size > MAX_MB * 1048576) { toast(f.name + ' is over ' + MAX_MB + ' MB — trim the recording or send a shorter clip', 'warn'); continue; }
      if (!/^(image|video)\//.test(f.type) && f.type !== 'text/plain') { toast(f.name + ': images, videos or .txt only', 'warn'); continue; }
      files.push(f);
    }
    drawList();
  };
  const picker = el('input', { type: 'file', multiple: true, accept: 'image/*,video/*,.txt', style: { display: 'none' }, onchange: (e) => { addFiles(e.target.files); e.target.value = ''; } });
  const drop = el('div', {
    class: 'rounded-lg border-dashed border text-center px-3 py-3 text-[11px] cursor-pointer transition',
    style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)', borderWidth: '1.5px' },
    onclick: () => picker.click(),
    ondragover: (e) => { e.preventDefault(); drop.style.borderColor = 'var(--accent)'; },
    ondragleave: () => { drop.style.borderColor = 'var(--border-2)'; },
    ondrop: (e) => { e.preventDefault(); drop.style.borderColor = 'var(--border-2)'; addFiles(e.dataTransfer.files); },
  }, el('span', { class: 'font-semibold', style: { color: 'var(--text)' } }, '📎 Add screenshots or a screen recording'), el('br'), 'tap to pick · drag & drop · paste an image into the note · up to ' + MAX_FILES + ' files, ' + MAX_MB + ' MB each');
  // Paste a screenshot straight into the note box (Cmd/Ctrl+V).
  ta.addEventListener('paste', (e) => {
    const its = Array.from((e.clipboardData && e.clipboardData.items) || []).filter(it => it.kind === 'file');
    if (!its.length) return;
    addFiles(its.map(it => it.getAsFile()).filter(Boolean));
  });
  const send = el('button', {
    class: 'rounded-xl px-2.5 py-1 text-[11px] font-bold cursor-pointer',
    style: { background: 'var(--accent)', color: 'var(--accent-text)' },
    onclick: async () => {
      const text = ta.value.trim();
      if (!text && !files.length) { toast('Write a note or attach something first', 'warn'); return; }
      send.disabled = true;
      try {
        // 1. Upload attachments to the private bucket under <uid>/<stamp>-<n>-<name>.
        const uid = (state.profile && state.profile.id) || (state.session && state.session.user && state.session.user.id) || '';
        const attachments = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          send.textContent = 'Uploading ' + (i + 1) + ' of ' + files.length + '…';
          const safe = String(f.name || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);
          const path = uid + '/' + Date.now() + '-' + i + '-' + safe;
          const { error } = await supabase.storage.from('feedback').upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
          if (error) throw new Error(/bucket/i.test(error.message || '') ? 'Attachments aren’t set up yet (run migrations/20260917_feedback_attachments.sql)' : 'Upload failed: ' + error.message);
          attachments.push({ path, name: f.name, type: f.type, size: f.size });
        }
        // 2. Send the note + attachment list.
        send.textContent = 'Sending…';
        const res = await fetch('/api/feedback', {
          method: 'POST',
          headers: await _apiAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ text, view: state.view || '', attachments }),
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        overlay.remove();
        toast('Sent — thank you', 'success');
        state._usageStats = null;   // Adoption card re-pulls next time it renders
      } catch (err) {
        send.disabled = false; send.textContent = 'Send';
        toast(err.message || 'Could not send — try again in a moment', 'error');
      }
    },
  }, 'Send');
  overlay.append(el('div', { class: 'card w-full max-w-md p-5 flex flex-col gap-3' },
    el('div', { class: 'flex items-center justify-between' },
      el('h2', { class: 'text-lg font-bold' }, 'Feedback'),
      el('button', { class: 'text-2xl leading-none text-muted-', 'aria-label': 'Close', title: 'Close', style: { color: 'var(--text-muted)' }, onclick: () => overlay.remove() }, '×')),
    ta, drop, picker, list,
    el('div', { class: 'flex items-center justify-end gap-2' }, send)));
  document.body.append(overlay);
  setTimeout(() => ta.focus(), 50);
}

function _ensureEditBanner() {
  document.getElementById('editModeBanner')?.remove();
  if (!state._editMode) return;
  document.body.append(el('div', {
    id: 'editModeBanner',
    style: { position: 'fixed', bottom: '18px', left: '50%', transform: 'translateX(-50%)', zIndex: 80, display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--text)', color: 'var(--bg)', borderRadius: '0', padding: '8px 14px', boxShadow: 'var(--shadow-lg)', fontSize: '12px', fontWeight: '700', whiteSpace: 'nowrap', maxWidth: 'calc(100vw - 24px)' } },
    '\u270f\ufe0f Edit mode \u2014 \u2191\u2193 move \u00b7 Hide/Show \u00b7 your view only',
    el('button', {
      class: 'cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-black',
      style: { background: 'rgba(255,255,255,.18)', color: 'var(--bg)', border: 'none' },
      title: 'Reset THIS tab back to the default layout',
      onclick: () => { try { localStorage.removeItem(_userLayoutKey()); } catch { /* private */ } mountApp(); },
    }, 'Reset page'),
    el('button', {
      class: 'cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-black',
      style: { background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' },
      onclick: () => { state._editMode = false; mountApp(); },
    }, 'Done')));
}

// ── VIEW CACHE (performance pass, Oct 13) ─────────────────────────────────
// Every mountApp() used to rebuild the whole page — header, nav, tables,
// charts and every calculation behind them — even when you just came back
// to a screen you'd left a moment ago (Dashboard ~0.4–0.6s, D2D ~0.5–0.75s,
// Sales ~1.2s / 36k elements). Now the finished page of a read-mostly
// screen is kept when you leave it, and coming back re-attaches it as-is
// (scroll position included) IF nothing it depends on has changed:
//   · the fingerprint covers every value in `state` (primitives by value,
//     arrays / maps / big objects by identity + size), so a data refresh,
//     filter change, role / view-as switch or new profile all miss;
//   · any save (saveDemoData / saveAppSettings / _setAdminRule) bumps
//     _riddMutRev, the settings rev (_indCfgRev) is in the key too;
//   · the calendar day and phone/desktop width are in the key;
//   · entries expire after 3 minutes, a page still showing "Loading…" is
//     never kept, and in-place re-renders (clicks on the same screen) always
//     rebuild exactly as before.
// Pay, commission, settings, renewals (presence), competitions (live timers)
// and the calendar are NOT cached — they always rebuild.
const _VC_VIEWS = new Set(['dashboard', 'd2d_dashboard', 'techs', 'all_dashboard', 'reporting', 'marketing', 'sales', 'd2d_sales', 'tech_sales', 'scorecards', 'loyalty_dashboard', 'loyalty_health']);
const _VC_TTL = 180000, _VC_MAX = 12;
const _vc = new Map();   // key → { shell, fp, at, scrollY, builders }
// One kept page per Reporting sub-tab (Dec 8 2026): Overview ⇄ Marketing ⇄ Retention each rebuilt from nothing on
// every switch (0.3–1.0s frozen on a fast laptop). Every other view keeps one page, keyed by the view as before.
const _vcKeyOf = (view) => view === 'reporting' ? 'reporting|' + (state.reportingSubTab || 'overview') + (state.reportingSubTab === 'marketing' ? '|' + (state._mktSub || '') : '') : view;
let _vcLastKey = null;
// Navigation bookkeeping + values every render rewrites (measured on live):
// not inputs to what a screen shows.
// _lastPaintKey / _deferPaint (the skeleton-first bookkeeping) name the screen last painted, so with them in the
// fingerprint a kept page could never match on the way back: the cache had been dead since that change (found Dec 8).
const _VC_SKIP = new Set(['_lastPaintKey', '_deferPaint', 'view', '_lastAnimView', '_prevAnimView', '_lastIsTab', '_lastD2dTab', '_lastLoyaltyTab', '_lastModuleView', '_indLbAllReps', '_compsLanding', '_navChosen']);
const _vcIds = new WeakMap(); let _vcN = 1;
const _vcId = (o) => { let v = _vcIds.get(o); if (!v) { v = _vcN++; _vcIds.set(o, v); } return v; };
const _vcPrim = (v) => v == null || (typeof v !== 'object' && typeof v !== 'function');
function _vcFp(view) {
  // World dashboards set the department / world from the view itself.
  const world = typeof IND_WORLD !== 'undefined' && IND_WORLD[view];
  let w = 0; try { w = window.innerWidth <= 640 ? 1 : window.innerWidth <= 900 ? 2 : 3; } catch (e) { /* no window */ }
  const out = [view, new Date().toDateString(), w, window._riddMutRev || 0, typeof _indCfgRev !== 'undefined' ? _indCfgRev : ''];
  for (const k of Object.keys(state)) {
    if (_VC_SKIP.has(k) || (world && (k === 'indicatorDept' || k === '_indWorld'))) continue;
    const v = state[k];
    if (typeof v === 'function') continue;
    if (_vcPrim(v)) { out.push(k + '=' + v); continue; }
    if (Array.isArray(v)) { out.push(k + '=A' + _vcId(v) + ':' + v.length); continue; }
    if (v instanceof Map || v instanceof Set) { out.push(k + '=M' + _vcId(v) + ':' + v.size); continue; }
    const ks = Object.keys(v);
    out.push(k + '=' + (ks.length <= 40 && ks.every(x => _vcPrim(v[x])) ? ks.map(x => x + ':' + v[x]).join('&') : 'O' + _vcId(v) + ':' + ks.length));
  }
  return out.join('|');
}
function _vcStore(view, shell) {
  try {
    if (!_VC_VIEWS.has(view) || !shell) return;
    const cw = shell.querySelector('.content-wrap');
    const key = _vcKeyOf(view);
    if (!cw || /Loading…|Loading\.\.\.|Loading snapshot/.test(cw.textContent || '') || cw.querySelector('[aria-busy="true"]')) { _vc.delete(key); return; }
    _vc.delete(key);
    _vc.set(key, { shell, fp: _vcFp(view), at: Date.now(), scrollY: 0, builders: Object.assign({}, typeof _indSectionBuilders !== 'undefined' ? _indSectionBuilders : {}) });
    while (_vc.size > _VC_MAX) _vc.delete(_vc.keys().next().value);
  } catch (e) { try { _vc.delete(_vcKeyOf(view)); } catch (e2) { /* no state yet */ } }
}
function _vcClear() { _vc.clear(); }
// The + FAB (office staff only) — shared by a full render and a cache hit.
function _mountFab() {
  const FAB_HIDDEN_VIEWS = new Set(['admin', 'indicators', 'nrla', 'calendar', 'scorecards', 'reporting', 'marketing', 'commission', 'd2d_dashboard', 'd2d_sales', 'techs', 'all_dashboard', 'tech_sales', 'tech_pay', 'auditing']);
  document.querySelector('.fab')?.remove();
  // + FAB is OFFICE STAFF only (per Isaac) — admins don't log sales from a
  // floating button, and the retired AI speed-dial no longer replaces it.
  // The New Sale button is retired (per Isaac, Dec 17 2026: "get rid of logging a sale that shouldnt ever happen any longer"): sales come from FieldRoutes.
  const _showFab = false;
  if (!FAB_HIDDEN_VIEWS.has(state.view) && _showFab && manualUpsellsOn()) {
    // Icon-only FAB — a lone + reads instantly and stops covering table
    // rows / the pinned leaderboard footer on phones.
    const fab = el('button', {
      class: 'fab',
      title: 'New Sale',
      style: { width: '56px', height: '56px', borderRadius: '0', padding: '0', justifyContent: 'center' },
      onclick: () => openNewSaleModal(),
    },
      el('span', { class: 'text-3xl leading-none', style: { marginTop: '-2px' } }, '+'),
    );
    document.body.append(fab);
  }
}
// Returning to a cached screen: re-attach it and replay only the cheap
// bookkeeping a full render does. Returns true when it handled the mount.
function _vcTryRestore(keepY) {
  const key = _vcKeyOf(state.view), sameView = _lastMountedView === state.view;
  if (_vcLastKey && _vcLastKey !== key && _vc.has(_vcLastKey)) _vc.get(_vcLastKey).scrollY = keepY;
  // The same page again (a filter, a toggle, a background refresh) always rebuilds; only a move to another view or
  // another Reporting sub-tab may reuse a kept page. Never while a pop-up or the page editor is open.
  if (_vcLastKey === key || !_VC_VIEWS.has(state.view) || state._editMode) return false;
  const hit = _vc.get(key);
  if (!hit) return false;
  if (Date.now() - hit.at > _VC_TTL || hit.fp !== _vcFp(state.view)) { _vc.delete(key); return false; }
  const t0 = performance.now();
  const _isWorld = (v) => typeof IND_WORLD !== 'undefined' && !!IND_WORLD[v];
  const worldHop = _isWorld(state.view) && _isWorld(state._prevAnimView);
  state._lastAnimView = state.view; state._prevAnimView = state.view;
  if (INSIDE_SALES_TAB_KEYS.has(state.view) || LOYALTY_TAB_KEYS.has(state.view)) state._lastIsTab = state.view;
  if (D2D_SALES_TAB_KEYS.has(state.view)) state._lastD2dTab = state.view;
  if (LOYALTY_TAB_KEYS.has(state.view)) state._lastLoyaltyTab = state.view;
  if (hit.builders && typeof _indSectionBuilders !== 'undefined') Object.assign(_indSectionBuilders, hit.builders);
  const cw = hit.shell.querySelector('.content-wrap');
  if (cw) { cw.classList.remove('view-enter'); if (!worldHop && !sameView) { void cw.offsetWidth; cw.classList.add('view-enter'); } }
  usagePing('view', state.view);
  mount(hit.shell);
  try { _mountFab(); } catch (e) { /* never block a render */ }
  try {
    const _sub = state.view === 'reporting' ? (state.reportingSubTab || 'overview') : /^(sales|d2d_sales|tech_sales)$/.test(state.view) ? (state._salesQueueFilter || 'upfront') : null;
    _trkView(state.view, _sub, Math.round(performance.now() - t0));
  } catch (e) { /* noop */ }
  const y = hit.scrollY || 0;
  requestAnimationFrame(() => { try { fitCardNumbers(); } catch (e) { /* noop */ } window.scrollTo(0, y); });
  _lastMountedView = state.view; _vcLastKey = key;
  // The kept page IS this screen's paint: without this the next click on it painted the loading skeleton first.
  state._lastPaintKey = state.view + (state.view === 'reporting' ? ':' + (state.reportingSubTab || 'overview') : ''); state._deferPaint = null;
  try { _indGlobalFpAtMount = _indGlobalFp(); } catch (e) { _indGlobalFpAtMount = null; }
  _vc.delete(key); _vc.set(key, hit);   // most recently used
  return true;
}

const _L2_SKIP_VIEWS = new Set(['admin', 'comp_landing', 'tv']);
// Screens heavy enough to paint a skeleton first (see "Paint first, build second" in mountApp).
const _DEFER_PAINT_VIEWS = new Set(['dashboard', 'd2d_dashboard', 'techs', 'all_dashboard', 'indicators', 'reporting', 'marketing', 'sales', 'd2d_sales', 'tech_sales', 'loyalty_renewals', 'loyalty_health', 'loyalty_dashboard', 'queues', 'pay']);
let _deferPaintTok = 0;
function _paintSkeleton() {
  const bar = (w, h) => el('div', { class: 'ridd-skel', style: { width: w, height: h } });
  const card = () => el('div', { class: 'card p-4 flex flex-col gap-2' }, bar('40%', '10px'), bar('60%', '22px'), bar('80%', '10px'));
  return el('div', { class: 'flex flex-col gap-4', 'aria-busy': 'true', 'aria-label': 'Loading' },
    el('div', { style: { display: 'grid', gap: '12px', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' } }, card(), card(), card(), card()),
    el('div', { class: 'card p-4 flex flex-col gap-3' }, bar('30%', '14px'), bar('100%', '180px')),
    el('div', { class: 'card p-4 flex flex-col gap-2' }, bar('25%', '14px'), bar('100%', '12px'), bar('100%', '12px'), bar('100%', '12px'), bar('70%', '12px')));
}
// ── Background re-renders are coalesced (per Isaac, Nov 2 — "tables and graphs refresh 5–10 times before they
// stabilize"). At boot a dozen loaders each call mountApp() as their data lands, and every call rebuilt the whole
// page. A call that is NOT a direct user action (no click / key / scroll in the last 300ms, same view) and comes
// within 500ms of the previous render is held and merged into one trailing render (never later than 2s after the
// first held call). Clicks, taps and view changes still render at once, exactly as before.
const _mountGate = { at: 0, timer: null, since: 0 };
function _mountCoalesce() {
  if (typeof window === 'undefined') return false;
  const now = Date.now();
  const userNow = (typeof _lastUserActivity !== 'undefined') && now - _lastUserActivity < 300;
  const viewChange = (typeof _lastMountedView !== 'undefined') && _lastMountedView !== state.view;
  if (userNow || viewChange || !state.profile || now - _mountGate.at >= 500) { _mountGate.since = 0; return false; }
  if (!_mountGate.since) _mountGate.since = now;
  const wait = Math.min(500, Math.max(0, _mountGate.since + 2000 - now));
  clearTimeout(_mountGate.timer);
  _mountGate.timer = setTimeout(() => { _mountGate.timer = null; _mountGate.since = 0; _mountGate.at = 0; mountApp(); }, wait);
  return true;
}
function mountApp() {
  // Scorecards always open on the current month (per Isaac, Dec 3): arriving on the tab from anywhere else resets the
  // period picker, and drops the tab's cached copy so an older month is never shown first.
  if (state.view === 'scorecards' && typeof _lastMountedView !== 'undefined' && _lastMountedView !== 'scorecards') {
    const _d = new Date(), _cur = _d.getFullYear() + '-' + String(_d.getMonth() + 1).padStart(2, '0');
    if (state._scorecardPeriod !== _cur) { state._scorecardPeriod = _cur; try { if (typeof _vc !== 'undefined') _vc.delete('scorecards'); } catch (e) { /* no cache */ } }
  }
  if (typeof pageKeepNav === 'function' && pageKeepNav()) return;   // the tab's kept copy goes up first; the build follows (core/page-keep.js)
  if (_mountCoalesce()) return;
  clearTimeout(_mountGate.timer); _mountGate.timer = null; _mountGate.since = 0;
  _mountGate.at = Date.now();
  try { return _mountAppRender(); } finally { _mountGate.at = Date.now(); if (typeof arrangeSchedule === 'function') arrangeSchedule(); if (typeof pageKeepAfterMount === 'function') pageKeepAfterMount(); }   // stamped after the render too, so a slow one still holds the next burst · owner's card order applied after every render (shell/arrange.js)
}
function _mountAppRender() {
  window._riddSeq = (window._riddSeq || 0) + 1;   // one render = one tick (per-render memos key on it)
  // Hall of Fame retired (per Isaac, Oct 13 — Records covers it): an old link or saved view opens that world's dashboard.
  // Loyalty Dashboard retired the same day — Loyalty opens on Renewals.
  { const _hof = { hall_of_fame: 'dashboard', d2d_hof: 'd2d_dashboard', tech_hof: 'techs', loyalty_dashboard: 'loyalty_renewals' }[state.view]; if (_hof) state.view = _hof; }
  // Leaving the renewal queue releases the customer this rep had up (presence claim).
  if (!['loyalty_renewals', 'queues', 'reporting'].includes(state.view) && state._renewalClaimSent && typeof _renewalClaimTrack === 'function') _renewalClaimTrack(null);
  // Competitions landing paints the whole page orange (set again below
  // by the landing renderer when it's the view being drawn).
  try { document.body.classList.remove('comp-landing'); } catch (e) { /* pre-DOM */ }
  const _mountKeepX = window.scrollX || 0, _mountKeepY = window.scrollY || 0;
  // ── Shared-dataset freshness watch — EVERY view, not just Indicators. ──
  // PWAs essentially never reboot, so before this a device that sat on the
  // War Room (or anywhere else) NEVER re-checked the cloud: the Last-upload
  // stamp — and every CRM-backed number — froze at whatever it pulled last.
  // The refresh itself is cheap (throttled to one conditional request per
  // 2 minutes; 304 when nothing new landed) and re-renders only on new data.
  if (state.profile && !DEMO && !state._indCloudWatch) {
    state._indCloudWatch = true;
    // APP-TABLE refresher rides the same clock: the Sales/Pay/audit views
    // read the app database (logged sales, audit statuses, auto-added rows),
    // which only updated on explicit actions — the CRM dataset auto-synced
    // but the sales table sat stale. Throttled to one pull per 2 minutes,
    // hidden tabs skip, and it only re-renders when the data actually
    // changed (fingerprint) so it can never eat what you're typing.
    let _appDataAt = 0, _appDataBusy = false;
    const _appDataFp = () => {
      const rows = state.allSales || [];
      let latest = '';
      const byStatus = {};
      for (const s of rows) {
        const k = (s.updated_at || s.created_at || '');
        if (k > latest) latest = k;
        byStatus[s.audit_status] = (byStatus[s.audit_status] || 0) + 1;   // catches an OLD row's audit flip too
      }
      return rows.length + '|' + latest + '|' + Object.entries(byStatus).sort().map(([k, v]) => k + v).join(',');
    };
    const _refreshAppData = async () => {
      if (_appDataBusy || document.hidden || (typeof DEMO !== 'undefined' && !DEMO && !state.session)) return;
      if (Date.now() - _appDataAt < 120000) return;
      _appDataAt = Date.now(); _appDataBusy = true;
      try {
        const before = _appDataFp();
        await refreshSalesData();
        if (_appDataFp() !== before) {
          // Data moved — repaint unless the user is mid-modal or typing;
          // the scheduler also waits out active scrolling (render stability).
          const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
          const modalOpen = !!document.querySelector('.modal-overlay');
          if (!typing && !modalOpen) scheduleBackgroundRemount();
        }
      } catch (e) { /* next tick retries */ }
      finally { _appDataBusy = false; }
    };
    const _freshKick = () => {
      try { refreshIndicatorsFromCloud(); } catch { /* next tick retries */ }
      try { _refreshAppData(); } catch { /* next tick retries */ }
    };
    window.addEventListener('focus', _freshKick);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) _freshKick(); });
    // Same clock as the TV board (per Isaac, Sep 23: the dashboard and the
    // board must show the same numbers at the same time): 2-minute poll plus
    // realtime on `sales` — the live FieldRoutes pull and the sync both write
    // there — so an insert repaints the dashboard within seconds, throttle
    // bypassed.
    setInterval(_freshKick, 120000);
    // Broadcast topic, not postgres_changes (Nov 5 2026 — db/migrations/20261105_realtime_broadcast.sql):
    // a trigger on `sales` publishes {table, op, id} to ridd:sales, so Realtime never decodes the WAL
    // or runs RLS per subscriber. Until that migration runs nothing arrives here and the poll carries it.
    try {
      let _rtT = null;
      state._salesRtSub = supabase.channel('ridd:sales', { config: { private: true } })
        .on('broadcast', { event: 'change' }, () => {
          clearTimeout(_rtT);
          _rtT = setTimeout(() => { _appDataAt = 0; _freshKick(); }, 1500);
        })
        .subscribe();
    } catch (e) { /* realtime unavailable — the poll still runs */ }
  }
  // Access revoked (CRM marked the rep inactive → sync set role='disabled'):
  // full-stop screen, nothing else renders. Admins restore access from
  // Settings → Users by assigning a role again.
  if (state.profile && state.profile?.role === 'disabled') {
    mount(el('div', { class: 'min-h-screen flex items-center justify-center p-6' },
      el('div', { class: 'card p-8 max-w-sm w-full text-center flex flex-col items-center gap-3' },
        el('div', { class: 'text-4xl' }, '🔒'),
        el('div', { class: 'text-lg font-bold' }, 'Access deactivated'),
        el('div', { class: 'text-sm text-muted-' }, 'This account is no longer active. If that\u2019s a mistake, reach out to your admin.'),
        el('button', {
          class: 'mt-2 rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition hover:brightness-95',
          style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
          onclick: async () => { if (typeof DEMO !== 'undefined' && DEMO) { location.href = location.pathname; return; } await supabase.auth.signOut(); },
        }, 'Sign out'))));
    return;
  }
  try { _saveResume(); } catch { /* never block a render */ }
  const isAdmin = isAdminRole(state.profile?.role);
  const isAuditor = isAuditorRole(state.profile?.role);

  // Route guard — auditors only get the Sales tab of the Inside Sales
  // group (they audit sales, they don't sell). Any other Inside Sales
  // view (deep-link hash, stale _lastIsTab, default 'dashboard' on boot)
  // is coerced to Sales before render.
  if (isAuditor && ((INSIDE_SALES_TAB_KEYS.has(state.view) && state.view !== 'sales') || state.view === 'queues' || D2D_SALES_TAB_KEYS.has(state.view))) {
    state.view = 'sales';
    history.replaceState(null, '', VIEW_TO_HASH.sales || '#sales');
  }
  // ── ONE SALES WORLD PER REP TYPE (per Isaac): office staff live in the
  // Inside Sales group only, technicians in Technicians only, D2D reps in
  // D2D Sales only. Switching between them stays an admin function (the
  // toggle already renders admin-only); this guard enforces it on deep
  // links and stale resumes too. Competitions stays open to everyone.
  // Office Staff - Office may open the OTHER worlds' dashboards only (deep links to their Sales / Pay bounce to the dashboard).
  // The All dashboard is for admins and developers; anyone else lands on their own home.
  if (state.view === 'all_dashboard' && state.profile && !canSeeAllWorld(state.profile.role)) {
    state.view = isAuditor ? 'sales' : (typeof indHomeView === 'function' ? indHomeView() : 'dashboard');
    history.replaceState(null, '', VIEW_TO_HASH[state.view] || '#' + state.view);
  }
  // Wallet sits in every world's tab group (Inside Sales, D2D, Technicians), so it's never a "wrong world" view — the
  // cross-world bounces below skip it (per Isaac, Nov 19: Sales Reps clicking Wallet landed back on their dashboard).
  if (state.profile && isOfficeOfficeRole(state.profile.role) && state.view !== 'wallet') {
    if (D2D_SALES_TAB_KEYS.has(state.view) && state.view !== 'd2d_dashboard') { state.view = 'd2d_dashboard'; history.replaceState(null, '', VIEW_TO_HASH.d2d_dashboard || '#d2d_dashboard'); }
    else if (TECH_TAB_KEYS.has(state.view) && state.view !== 'techs') { state.view = 'techs'; history.replaceState(null, '', VIEW_TO_HASH.techs || '#techs'); }
  }
  if (!isAdmin && !isAuditor && state.profile && !canWalkWorlds(state.profile.role) && state.view !== 'wallet') {
    const _grp = repTypeGroup(state.profile);
    const _isTabNotComp = INSIDE_SALES_TAB_KEYS.has(state.view) && state.view !== 'competitions';
    const _isD2dTab = D2D_SALES_TAB_KEYS.has(state.view);
    const _d2dHome = D2D_SALES_TAB_KEYS.has(state._lastD2dTab) ? state._lastD2dTab : 'd2d_dashboard';
    let _redir = null;
    if (_grp === 'office' && (TECH_TAB_KEYS.has(state.view) || _isD2dTab)) _redir = 'dashboard';
    else if (_grp === 'tech' && (_isTabNotComp || _isD2dTab)) _redir = 'techs';
    else if (_grp === 'd2d' && (_isTabNotComp || TECH_TAB_KEYS.has(state.view))) _redir = _d2dHome;
    // Work Queues is an OFFICE STAFF tool (call lists carry customer identity).
    if (state.view === 'queues' && _grp !== 'office') _redir = _grp === 'tech' ? 'techs' : _d2dHome;
    if (_redir) {
      state.view = _redir;
      history.replaceState(null, '', VIEW_TO_HASH[_redir] || '#' + _redir);
    }
  }
  // Route guard — admin-only tabs. These were only ever hidden from the nav
  // MENU; a deep-link hash could still render them. Any non-admin landing
  // on an admin view is coerced to Indicators — the same home a rep gets on
  // a fresh login (this also fixes admin "View as Rep" from an admin page
  // dumping the preview onto the NRLA board instead of the rep landing).
  // Queues tab RETIRED (Jul 2026, per Isaac — may return redesigned).
  // Bookmarks / saved sessions pointing at it heal to Indicators; the
  // role guards below re-route reps and auditors to their own homes.
  if (state.view === 'queues') {
    state.view = 'indicators';
    history.replaceState(null, '', VIEW_TO_HASH.indicators || '#indicators');
  }
  // Indicators lives inside Sales now (per Isaac, Oct 4): an old Indicators
  // link / bookmark / saved view opens the Dashboard of the user's own
  // world. Auditors keep the standalone view (they have no Sales dashboard).
  const _normInd = () => { if (state.view === 'indicators' && !isAuditor && typeof indHomeView === 'function') { state.view = indHomeView(); history.replaceState(null, '', VIEW_TO_HASH[state.view] || '#' + state.view); } };
  _normInd();
  const ADMIN_ONLY_VIEWS = new Set(['reporting', 'marketing', 'admin']);
  // Permissions can open Reporting / Settings to a non-admin (per Isaac, Sep 22).
  const _grantedView = (v) => (v === 'reporting' && canOpenReporting()) || (v === 'admin' && canOpenSettings());
  if (!isAdmin && ADMIN_ONLY_VIEWS.has(state.view) && !_grantedView(state.view)) {
    state.view = 'indicators';
    history.replaceState(null, '', VIEW_TO_HASH.indicators || '#indicators');
  }
  _normInd();
  // Route guard — rep accounts, shaped by their CRM rep TYPE:
  //   · Sales Rep (or unknown type) → Competitions + Indicators (rep-lite:
  //                                   power-ranking metrics + Rep Leaderboard)
  //   · Office Staff               → Competitions + the Inside Sales group
  // Auditors keep their Sales tab; admins keep everything.
  const isRepOnly = !isAdmin && !isAuditor;
  // One resolver for office staff (rep-UX audit): the profile-based check
  // (role → CRM roster → rep-type map) — the role-only check bounced legacy
  // 'rep' office staff into the D2D world every render.
  const _repGrp = isRepOnly ? repTypeGroup(state.profile) : null;
  const isOfficeStaff = isRepOnly && _repGrp === 'office';
  const isTechType = isRepOnly && _repGrp === 'tech';
  // The Director of Inside Sales passes the admin test but never opens Reporting or Marketing (Dec 10 2026).
  if ((state.view === 'reporting' || state.view === 'marketing') && !canOpenReporting()) {
    state.view = 'indicators';
    history.replaceState(null, '', VIEW_TO_HASH.indicators || '#indicators');
  }
  const _isDev = isRepOnly && isDeveloperRole(state.profile?.role);
  const isSalesRepType = isRepOnly && !isOfficeStaff && !isTechType && !_isDev;
  // Tab visibility now reads the Settings → Permissions matrix (userCan);
  // defaults match the old hardcoded list exactly.
  const _tabOk = (v) => !VIEW_TAB_PERM[v] || userCan(VIEW_TAB_PERM[v]);
  const repCanSee = (v) => (v === 'nrla' && userCan('view_comps'))
    || (v === 'indicators' && userCan('view_indicators'))
    || (v === 'reporting' && canOpenReporting())
    || (v === 'admin' && canOpenSettings())
    || _visibleModules().some(m => m.id === v)             // registered modules (Pricing, riddmarket…) the module itself allows
    || (isTechType && TECH_TAB_KEYS.has(v) && _tabOk(v))                // Technicians: Dashboard + Sales queue
    || (isSalesRepType && D2D_SALES_TAB_KEYS.has(v) && _tabOk(v))       // Sales Reps: the D2D Sales group
    || (isOfficeStaff && INSIDE_SALES_TAB_KEYS.has(v) && _tabOk(v))
    || (isOfficeStaff && LOYALTY_TAB_KEYS.has(v) && _tabOk(v))
    || (isRepOnly && isOfficeOfficeRole(state.profile?.role) && (v === 'd2d_dashboard' || v === 'techs'))   // Office Staff - Office: the other worlds' dashboards (per Isaac, Oct 6)
    || (_isDev && (INSIDE_SALES_TAB_KEYS.has(v) || D2D_SALES_TAB_KEYS.has(v) || TECH_TAB_KEYS.has(v) || LOYALTY_TAB_KEYS.has(v) || v === 'all_dashboard') && _tabOk(v));   // Developer: every world            // Office staff: the Loyalty group
  if (isRepOnly && !repCanSee(state.view)) {
    // Home per rep type (per Isaac): Sales Reps land in their D2D Sales
    // group; office staff on their Sales world; others keep Indicators.
    const _home = isTechType ? 'techs'
      : isSalesRepType
      ? (D2D_SALES_TAB_KEYS.has(state._lastD2dTab) ? state._lastD2dTab : 'd2d_dashboard')
      : isOfficeStaff ? 'sales' : _isDev ? 'dashboard' : 'indicators';
    state.view = _home;
    history.replaceState(null, '', VIEW_TO_HASH[_home] || '#' + _home);
  }
  _normInd();
  // Auditor tab access reads the Permissions matrix (all off by default —
  // grant Indicators/Competitions/etc. from Settings → Permissions).
  if (isAuditor) {
    const _audBlocked = (state.view === 'indicators' && !userCan('view_indicators'))
      || (state.view === 'nrla' && !userCan('view_comps'));
    if (_audBlocked) {
      state.view = 'sales';
      history.replaceState(null, '', VIEW_TO_HASH.sales || '#sales');
    }
  }

  // Coming back to a screen whose inputs haven't changed: re-attach it.
  if (_vcTryRestore(_mountKeepY)) return;

  // ── Single-column layout. The grid icon in the header is the nav menu. ──
  const shell = el('div', { class: 'min-h-screen flex flex-col' });

  // Nav items (admin reaches Settings via the gear icon, not the nav menu).
  // 'inside_sales' is a virtual entry — clicking it lands on the last-used
  // Inside Sales sub-tab (default Dashboard).
  const navItems = (!isAdmin && !isAuditor) ? [
    // Rep accounts: everyone gets Competitions + rep-lite Indicators.
    // Office Staff get the Inside Sales group; Sales Reps get "Sales" —
    // their commission home, the D2D counterpart to Inside Sales.
    ...((isOfficeStaff || _isDev) ? [['inside_sales', 'Home', iconSales()]]
      : isTechType ? [['techs', 'Sales', iconSales()]]
      : [['d2d_group', 'Sales', iconDollar()]]),
    // (Competitions moved into the Home / Sales sub-tab bar — Dec 17 2026.)
    // (Indicators entry removed Oct 4 — it is the Dashboard inside Sales now.)
    ...(canOpenReporting() ? [['reporting', 'Reporting', iconPie()]] : []),   // granted in Settings → Permissions (the whole tab, or Retention only)
  ] : [
    // Auditors only have the Sales tab, so call the entry what it is.
    // ONE "Sales" entry for every role — admins toggle Inside Sales ⇄ D2D
    // Sales inside the view itself (salesModeToggle).
    ['inside_sales', isAuditor ? 'Sales' : 'Home', iconSales()],
    // Competitions — every comp (NRLA, Spring Cleaning, Top Gun, …) on its
    // own tab, visible to EVERYONE. Read-only for non-admins.
    ...((isAuditor && userCan('view_indicators')) ? [['indicators', 'Indicators', iconChart()]] : []),   // admins: it's the Sales dashboard now
    ...(canOpenReporting() ? [['reporting',     'Reporting',     iconPie()]]       : []),   // canOpenReporting is true for every admin except the Director of Inside Sales
  ];
  // Registered modules (riddmarket etc.) join the nav for whoever they allow.
  for (const m of _visibleModules()) if (!HOME_MODULE_IDS.includes(m.id)) navItems.push([m.id, m.label || m.id, typeof m.icon === 'function' ? m.icon() : (m.icon || el('span', {}, '▦'))]);
  // External brand link in the app menu for everyone (per Isaac): RIDDMADE → whyridd.com,
  // or whatever RIDD_CONFIG.BRAND.EXTERNAL_LINK names; none set on a brand = no entry.
  const _extLink = _brand().EXTERNAL_LINK !== undefined ? _brand().EXTERNAL_LINK : { label: 'RIDDMADE', url: 'https://whyridd.com' };
  if (_extLink && _extLink.url && !_marketInHome()) navItems.push(['__whyridd', _extLink.label || _extLink.url, svg('<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>')]);

  // One "is this entry the open one" and one "go there", shared by the dropdown menu and the top bar's row of links.
  const _nrlaIn = (b) => (state.view === 'nrla' || HOME_MODULE_IDS.includes(state.view)) && _compsBarKind() === b;
  const navActive = (k) => k === 'inside_sales' ? (_nrlaIn('inside') || (INSIDE_SALES_TAB_KEYS.has(state.view) && state.view !== 'competitions') || LOYALTY_TAB_KEYS.has(state.view) || state.view === 'all_dashboard')
    : k === 'd2d_group' ? (D2D_SALES_TAB_KEYS.has(state.view) || _nrlaIn('d2d'))
    : k === 'loyalty_group' ? LOYALTY_TAB_KEYS.has(state.view)
    : k === 'nrla' ? (state.view === 'nrla' || state.view === 'competitions')
    : k === 'techs' ? (state.view === 'techs' || _nrlaIn('techs'))
    : state.view === k;
  const navGo = (k) => {
    if (k === '__whyridd') { window.open(_extLink.url, '_blank', 'noopener'); return; }
    const target = k === 'inside_sales'
      ? (isAuditor ? 'sales' : ((INSIDE_SALES_TAB_KEYS.has(state._lastIsTab) || LOYALTY_TAB_KEYS.has(state._lastIsTab)) ? state._lastIsTab : 'dashboard'))
      : k === 'd2d_group'
        ? (D2D_SALES_TAB_KEYS.has(state._lastD2dTab) ? state._lastD2dTab : 'd2d_dashboard')
        : k === 'loyalty_group'
          ? (LOYALTY_TAB_KEYS.has(state._lastLoyaltyTab) ? state._lastLoyaltyTab : 'loyalty_renewals')
          : k;
    state.view = target;
    history.replaceState(null, '', VIEW_TO_HASH[target] || '#' + target);
    mountApp();
  };
  // ── Nav dropdown menu (anchored to the grid icon) ──
  const navMenu = el('div', {
    class: 'nav-menu card',
    style: {
      position: 'absolute',
      top: 'calc(100% + 8px)',
      left: '0',
      minWidth: '240px',
      padding: '8px',
      display: 'none',
      zIndex: '40',
      boxShadow: 'var(--shadow-lg)',
    },
  },
    // Brand block at the top
    el('div', {
      class: 'px-3 py-2.5 mb-1 border-b flex items-baseline gap-2',
      style: { borderColor: 'var(--border)' },
    },
      el('img', { class: 'ridd-menu-logo', src: 'ridd-logo.png', alt: CFG.COMPANY_NAME, style: { height: '22px', width: 'auto', display: 'block', alignSelf: 'center' } }),   // the real RIDD logo (per Isaac, Dec 17 2026), not the typed word
      // Tagline beside the wordmark, not under it (per Isaac).
      el('div', { class: 'text-[9px] tracking-[.22em] whitespace-nowrap', style: { color: 'var(--text-subtle)' } }, CFG.COMPANY_TAGLINE),
    ),
    // Nav items
    ...navItems.map(([k, label, icon]) => {
      const active = navActive(k);
      return el('button', {
        class: 'w-full flex items-center gap-3 px-2.5 py-1 rounded-lg text-[11px] font-medium transition',
        style: active
          ? { background: 'var(--accent)', color: 'var(--accent-text)' }
          : { color: 'var(--text)' },
        onmouseenter: (e) => { if (!active) e.currentTarget.style.background = 'var(--card-2)'; },
        onmouseleave: (e) => { if (!active) e.currentTarget.style.background = 'transparent'; },
        onclick: () => navGo(k),
      }, icon, el('span', {}, label));
    }),
    // Footer: current user + sign out
    el('div', {
      class: 'px-3 pt-2 mt-1 border-t',
      style: { borderColor: 'var(--border)' },
    },
      el('div', { class: 'text-[11px] font-medium', style: { color: 'var(--text-muted)' } }, state.profile.full_name),
      el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } },
        roleLabel(state.profile?.role) + (isAdmin ? '' : ' · ' + (state.offices.find(o => o.id === state.profile.office_id)?.name || 'no office'))),
      // Sign out lives under the ⚙ gear: non-admins → My Settings sheet,
      // admins → bottom of the Settings sidebar. The nav menu stays purely
      // navigation (demo keeps its exit button here).
      DEMO ? el('button', {
        class: 'mt-2 mb-1 text-xs transition hover:underline',
        style: { color: 'var(--text-muted)' },
        onclick: () => { location.href = location.pathname; },
      }, 'Exit demo') : null,
    ),
  );

  function toggleNavMenu() {
    const isOpen = navMenu.style.display === 'block';
    navMenu.style.display = isOpen ? 'none' : 'block';
    if (!isOpen) {
      // Close on outside click
      const closer = (e) => {
        if (!navMenu.contains(e.target) && !gridBtn.contains(e.target)) {
          navMenu.style.display = 'none';
          document.removeEventListener('mousedown', closer);
        }
      };
      setTimeout(() => document.addEventListener('mousedown', closer), 0);
    }
  }

  // Brand mark (per Isaac): the RIDD spider from the brand guide is the
  // menu button, replacing the generic ⊞ grid icon.
  // Bare header icons (per Isaac, Oct 16): no grey box behind the spider or the gear — just the icon; the spider
  // a touch bigger with a very soft pulse. Injected once so it beats the .page-header .icon-btn theme rules.
  if (!document.getElementById('hb-bare-css')) { const st = document.createElement('style'); st.id = 'hb-bare-css';
    st.textContent = '.page-header .icon-btn.hb-bare, :root[data-theme="light"] .page-header .icon-btn.hb-bare { background: transparent !important; }'
      + '.page-header .icon-btn.hb-bare:hover { background: transparent !important; opacity: .7; }'
      ;   // the pulse is gone (per Isaac, Dec 10 2026: "have it steady as black instead of orange")
    document.head.appendChild(st); }
  const gridBtn = el('button', {
    class: 'icon-btn show hb-bare',
    // With one place to go (a Sales Rep sees only Home) the menu has nothing to offer, so the mark just takes you Home (per Isaac, Dec 17 2026).
    onclick: navItems.length < 2 ? () => { if (navItems[0]) navGo(navItems[0][0]); } : toggleNavMenu,
    title: navItems.length < 2 ? 'Home' : 'Menu',
  }, (() => { const m = riddSpiderMark(26);   // steady, in the palette's ink (var(--text): near-black on light, light on dark); the favicon keeps the orange
    try { m.querySelectorAll('path').forEach(p => p.setAttribute('fill', 'currentColor')); m.setAttribute('fill', 'currentColor'); m.style.color = 'var(--text)'; } catch (e) { /* keeps its own colour */ } return m; })());

  // ── Page header bar ──
  // Position: fixed so it always pins to the top of the viewport regardless
  // of flex / overflow quirks in the parent shell that broke the previous
  // sticky implementation. Main gets a matching top-padding below so the
  // first view-content line starts under the header instead of being
  // hidden behind it.
  // Freshness stamp — sits on the RIGHT beside the gear (per Isaac).
  const syncStamp = (() => {
        // 'dashboard' (Sales War Room) + 'sales' joined the list now that the
        // Inside Sales queue is CRM-fed — the stamp says how live it is.
        // Shown on EVERY tab (per Isaac) — the whole app rides the same
        // hourly sync, so freshness is always relevant.
        const _phone = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch { return false; } })();
        // Phone (per Isaac): the title is wide, so the stamp is just the
        // time ("12:31 PM") — full date + zone stays in the tooltip.
        const txtFull = (typeof appSyncStampStr === 'function') ? appSyncStampStr() : '';
        const txt = (_phone && txtFull) ? (txtFull.match(/\d{1,2}:\d{2}\s*[AP]M/i) || [txtFull])[0] : txtFull;
        // Device-unreachable beats server age: a rep whose downloads 403 or
        // time out must never read a green stamp over stale numbers.
        const pullErr = state._indPullError && (Date.now() - state._indPullError.at) < 3 * 3600000;
        // Any OTHER source in error (QuickBooks, pay settings, calendar save…)
        // turns the pill amber and lists itself in the tooltip (P1-7).
        const _bad = (typeof healthWorst === 'function') ? healthWorst().filter(b => b.source !== 'indicators') : [];
        const lvl0 = pullErr ? 'red' : (typeof indicatorsSyncStaleness === 'function') ? indicatorsSyncStaleness() : null;
        const lvl = lvl0 || (_bad.length ? 'amber' : null);
        const c = lvl === 'red' ? '#DC2626' : lvl === 'amber' ? '#A9441F' : null;
        return txt ? el('span', {
          class: 'block text-[11px] whitespace-nowrap cursor-pointer truncate min-w-0',
          onclick: () => { if (typeof openHealthSheet === 'function') openHealthSheet(); else if (pullErr) { try { refreshIndicatorsFromCloud(true); toast('Retrying\u2026', 'success'); } catch (e) { /* poll retries */ } } },
          style: { color: c || 'var(--text-muted)', marginRight: '6px', alignSelf: 'center', textAlign: 'right', fontWeight: lvl === 'red' ? '700' : '' },
          title: pullErr ? 'THIS DEVICE can\u2019t reach the server (' + state._indPullError.msg + ') — showing older data. Tap to retry.'
            : lvl === 'red' ? (crmDataAgeLevel() === 'red' ? 'RevHawk\u2019s copy of FieldRoutes hasn\u2019t updated in over 6 hours — the app keeps syncing but there\u2019s nothing new to pull. Check with RevHawk.' : 'Data is over 4 hours old during selling hours — multiple syncs have failed. Check /api/sync-status and Netlify logs.')
            : lvl === 'amber' && !lvl0 ? 'Problem with: ' + _bad.map(b => b.label).join(', ') + ' — tap for details'
            : lvl === 'amber' ? (crmDataAgeLevel() ? 'RevHawk\u2019s copy of FieldRoutes is over 2 hours behind — new sales won\u2019t show until it catches up.' : 'Data is older than the sync cadence — a run may have failed (check Netlify logs)')
            : SYNC_CADENCE_TEXT,
        },
          // ONE figure (per Isaac, Oct 4): when data last came INTO the app — the
          // newest FieldRoutes change the app holds. No "last sync" time and no
          // status words: a stale time says it's down, the colour backs it up,
          // and the detail is a tap away. Falls back to the sync time only
          // when the data-as-of stamp isn't available yet.
          (() => { const d = (typeof crmDataAsOfStr === 'function') ? crmDataAsOfStr(false) : ''; return [_phone ? 'Sync ' : 'Last Sync: ', el('span', { class: 'font-semibold', style: { color: c || 'var(--text)' } }, d || txt),
            // A newer snapshot downloading behind the rows on screen (per Isaac, Nov 18) — say so instead of blanking the tab.
            (state.view === 'reporting' && state._reportingRefreshing) ? el('span', { class: 'ml-2 text-[10px] font-semibold', style: { color: 'var(--text-muted)' }, title: 'The tables show the previous snapshot while the newest one downloads; they refresh on their own when it lands.' }, '\u21bb updating\u2026') : null]; })()) : null;
      })();
  const pageHeader = el('header', {
    class: 'page-header px-4 sm:px-6 py-4',
    style: { position: 'fixed', top: '0', left: '0', right: '0', zIndex: 30 },
  },
   el('div', { class: 'flex items-center justify-between gap-3 w-full max-w-[1600px] mx-auto' },
    el('div', { class: 'flex items-center gap-3 relative min-w-0' },
      // THE SHARED TOP BAR (per Isaac, Dec 15 2026 — whyridd.com's header): on a desktop the wordmark and the tabs as a
      // row of mono links, the open one in ink. A phone keeps the menu button and the page title (rm-phone).
      el('span', { class: 'rm-phone inline-flex' }, gridBtn),
      navItems.length < 2 ? null : navMenu,
      el('button', { class: 'rm-desk items-center', title: 'Home', style: { background: 'transparent', border: 0, padding: 0, cursor: 'pointer', color: 'var(--text)' }, onclick: () => { if (navItems[0]) navGo(navItems[0][0]); } }, riddmadeWordmark(124)),
      el('nav', { class: 'rm-desk rm-nav', style: { marginLeft: '14px' } }, ...navItems.flatMap(([k, label], i) => [i ? el('i', {}, '|') : null,
        // The link out to whyridd.com reads "Market" here and opens its Market page: the wordmark beside it already says RIDDMADE.
        (k === '__whyridd' && _extLink.url === 'https://whyridd.com') ? el('button', { title: 'whyridd.com', onclick: () => openMarket() }, 'Market')
          : el('button', { class: navActive(k) ? 'on' : '', onclick: () => navGo(k) }, label)]).filter(Boolean)),
      el('h1', { class: 'hb-topbar-title font-display rm-phone' },   /* the display face, like the competition posters (per Isaac, Dec 11 2026); 'tracking-wider' was putting it in the mono face */ ((t) => t === 'SALES' && !isAuditor && (isAdmin || isOfficeStaff || _isDev) ? 'HOME' : t)(TAB_TITLES[state.view]) ||   /* the main tab is Home for everyone who sees it as Home in the menu (per Isaac, Dec 17 2026); Sales Reps, techs and auditors keep SALES */ (() => { const m = (window.RIDD_MODULES || []).find(x => x.id === state.view); return m ? String(m.title || m.label || m.id).toUpperCase() : ''; })()),
    ),
    // (Top-bar customer search retired — the Sales tab has its own search row, per Isaac.)
    el('div', { class: 'flex-1' }),
    el('div', { class: 'flex items-center gap-2' },
      // Balance and Account, as on whyridd.com's header (desktop). The balance is the user's own RIDDCOIN, shown only
      // once the ledger has loaded; before that the link just says Wallet. Both open what the app already has.
      syncStamp,   // left of Balance and Account (per Isaac, Dec 15 2026)
      el('div', { class: 'rm-desk rm-right', style: { marginRight: '10px' } },
        (INSIDE_SALES_TABS.some(([k]) => k === 'wallet') && (isAdmin || isOfficeStaff)) ? el('button', { title: 'Your RIDDCOIN wallet', onclick: () => { state.view = 'wallet'; history.replaceState(null, '', VIEW_TO_HASH.wallet || '#wallet'); mountApp(); } },
          (state._rcLoadedAt && typeof _rcBalanceOf === 'function') ? 'Balance \u00ae' + Math.round(_rcBalanceOf(state.profile.id)).toLocaleString('en-US') : 'Wallet') : null,
        el('button', { title: state.profile.full_name || '', onclick: () => openMySettingsModal() }, 'Account')),   // Account is always YOUR account now (per Isaac, Dec 17 2026); admins reach Settings from the gear
      // (📣 Feedback · ✏️ Edit layout · 📺 TV · theme now live under the
      // ⚙ gear menu — the icon row was getting messy, per Isaac.)
      // Coach Mode icon — REMOVED from the top bar for now (per Isaac, Jul
      // 2026). The feature itself (computeCoachFlags / openCoachModeModal)
      // is intact — restore by re-adding the icon button here.
      // ⚙ ONE menu for the meta actions (per Isaac — the icon row got
      // messy): Notifications, Sync, Settings/My Settings, Edit layout,
      // Feedback, Theme and TV Display ALL live here now - the icon row is
      // a single gear. The unread badge rides the gear itself.
      // Theme toggle as its own icon beside the gear (per Isaac, Nov 9) — sun in dark mode, moon in light mode.
      (() => {
        const light = state.theme === 'light';
        const b = el('button', { class: 'icon-btn show hb-bare', title: light ? 'Dark mode' : 'Light mode', 'aria-label': light ? 'Switch to dark mode' : 'Switch to light mode', onclick: () => toggleTheme() });
        b.innerHTML = light
          ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
          : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
        return b;
      })(),
      (() => {
        const wrap = el('div', { class: 'relative' });
        const gearBtn = el('button', {
          class: 'icon-btn show' + (state._editMode ? '' : ' hb-bare'),
          style: state._editMode ? { background: 'var(--accent)', color: 'var(--accent-text)' } : {},
          title: 'Settings & tools',
        }, iconGear(18));
        // The bell moved in here, so its unread badge rides the gear -
        // otherwise folding notifications into a menu would hide the only
        // signal that there ARE any.
        // (Notifications, Edit layout and Feedback retired from this menu — per Isaac.)
        const dd = el('div', {
          class: 'card',
          style: { position: 'absolute', top: 'calc(100% + 8px)', right: '0', minWidth: '210px', padding: '6px', display: 'none', zIndex: 60, boxShadow: 'var(--shadow-lg)' },
        });
        // One icon set, one size (16px SVG in an 18px slot) so the rows line up.
        const ICO = {
          resync:   '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
          moon:     '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
          sun:      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>',
          settings: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
          power:    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>',
          feedback: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
          tv:       '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="14" rx="1"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="18" x2="12" y2="21"/></svg>',
        };
        const item = (icon, label, onclick) => {
          const ic = el('span', { class: 'inline-flex items-center justify-center shrink-0', style: { width: '18px', height: '18px', color: 'var(--text-muted)' } });
          ic.innerHTML = ICO[icon] || '';
          return el('button', {
            class: 'w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition flex items-center gap-2',
            style: { background: 'transparent', border: 'none', color: 'var(--text)' },
            onmouseenter: (e) => { e.currentTarget.style.background = 'var(--bg-subtle)'; },
            onmouseleave: (e) => { e.currentTarget.style.background = 'transparent'; },
            onclick: () => { dd.style.display = 'none'; onclick(); },
          }, ic, el('span', {}, label));
        };
        // Order (per Isaac, Oct 16): Dark Mode · Feedback · TV Display · Settings · Sign out.
        // (Resync / Refresh data retired — the app keeps itself synced.)
        [
          // (Light / Dark Mode moved out to its own icon beside the gear — per Isaac, Nov 9.)
          item('feedback', 'Feedback', () => openFeedbackModal()),
          // Owner only (per Isaac, Dec 10): arrows, hide / show, the page's opening date range, saved per user type.
          (typeof isOwnerUser === 'function' && isOwnerUser() && typeof arrEditStart === 'function') ? item('settings', state._viewEdit ? 'Editing this view\u2026' : 'Edit this view', () => { if (!state._viewEdit) arrEditStart(); }) : null,
          // TV Display (per Isaac, Sep 2026): the inside-sales floor board.
          // Admins + office-staff reps only (per Isaac) — it is the inside-sales floor board.
          // Desktop only (per Isaac) — a wall board has no business on a phone.
          (typeof openTvBoard === 'function' && !(() => { try { return window.matchMedia('(max-width: 900px)').matches; } catch (e) { return false; } })() && (isAdmin || userCan('view_tv'))) ? item('tv', 'TV Display', () => { state._tvRange = 'today'; openTvBoard(); }) : null,   // always opens on Today, whatever it was left on and whatever the dashboard's date range is (per Isaac, Dec 12 2026); its own range picker still changes it   // Settings → Permissions (default: office staff)
          item('settings', (isAdmin || canOpenSettings()) ? 'Settings' : 'My Settings', () => {
            if (isAdmin || canOpenSettings()) { state.view = 'admin'; history.replaceState(null, '', VIEW_TO_HASH['admin'] || '#admin'); mountApp(); }
            else openMySettingsModal();
          }),
          el('div', { style: { borderTop: '1px solid var(--border)', margin: '4px 2px' } }),
          item('power', 'Sign out', async () => {
            if (typeof DEMO !== 'undefined' && DEMO) { location.href = location.pathname; return; }
            try { localStorage.removeItem('ridd_last_auth_v1'); } catch { /* private mode */ }
            // signOut with a cap — the SDK's cross-tab lock can stall it; the
            // reload lands on the sign-in screen either way once storage is clear.
            try { await Promise.race([supabase.auth.signOut(), new Promise(r => setTimeout(r, 3000))]); } catch { /* best effort */ }
            try { const k = typeof authStorageKey === 'function' && authStorageKey(); if (k) localStorage.removeItem(k); } catch { /* ignore */ }
            history.replaceState(null, '', location.pathname);
            location.reload();
          }),
        ].forEach(n => { if (n) dd.append(n); });
        gearBtn.onclick = () => {
          const willOpen = dd.style.display !== 'block';
          dd.style.display = willOpen ? 'block' : 'none';
          if (willOpen) setTimeout(() => document.addEventListener('mousedown', function closer(e) {
            if (!dd.contains(e.target) && !gearBtn.contains(e.target)) { dd.style.display = 'none'; document.removeEventListener('mousedown', closer); }
          }), 0);
        };
        wrap.append(gearBtn, dd);
        return wrap;
      })(),
    ),
  ));

  // ── Main content area ──
  // pt-[60px] reserves space at the top of main equal to the fixed page
  // header's height (~60px = py-3 padding + 36px icon-btn). The page header
  // floats over this padding via position:fixed; main's in-flow children
  // (contentWrap) start below it cleanly.
  // main clips horizontal overflow so the document never grows wider than the
  // window — that keeps the fixed header/indicator bars aligned to the viewport
  // (a wider document would shove their right-aligned content off-screen). Wide
  // content (tables, toolbars) instead scrolls inside contentWrap, so nothing
  // is hidden.
  // Side gutter lives on <main> (not the content wrapper) so it matches the
  // header exactly: both are gutter → max-w-[1600px] centred box (per Isaac —
  // the spider and gear sat 24px outside the content edge on wide screens).
  // overflow-x: CLIP, not hidden — hidden turns <main> into a scroll
  // container, which silently breaks every position: sticky inside it
  // (the Pricing quote stuck to <main>'s top instead of the viewport).
  const main = el('main', { class: 'flex-1 overflow-x-clip- pt-[76px] px-4 sm:px-6' });
  // Level 2 of the RIDDMADE surface (no boxes; see the end of app.css) on the Sales tab and Competitions (per Isaac, Dec 15 2026).
  // One look for every user type (per Isaac, Jan 1 2027: "make sure the experience feels the same across users"): Level 2 was on the
  // Inside Sales tabs only, so Sales Reps, Technicians and Loyalty saw the older boxed cards. It's now on every page but Settings,
  // the Competitions landing (its own orange page) and the TV board.
  if (!_L2_SKIP_VIEWS.has(state.view)) main.setAttribute('data-skin', 'l2');   // 'indicators' = the Sales dashboard before it is mapped to the user's home view; without it the first paint on a refresh had no skin (RIDDMAS green, then black) — Dec 17 2026   // Reporting wears Level 2 too (Dec 17 2026)
  // Apple-feel: crossfade + rise ONLY when the view actually changes —
  // in-place re-renders (filters, toggles) stay instant and steady.
  const _viewChanged = state._lastAnimView !== state.view;
  state._lastAnimView = state.view;
  // Charts grow in when you open a screen, not on every in-place re-render
  // (perf pass, Oct 13 — a toggle or background refresh replayed every chart from zero).
  try { if (window.Chart && Chart.defaults) { if (!window._riddChartAnim) window._riddChartAnim = Chart.defaults.animation; Chart.defaults.animation = _viewChanged ? window._riddChartAnim : false; } } catch (e) { /* charts optional */ }
  // Competitions always opens on its landing page (per Isaac).
  if (_viewChanged && state.view === 'nrla') { state._compsLanding = !state._compsDirect; state._compsDirect = false; }   // _compsDirect: the dashboard's League card opens the League page itself (Dec 10 2026)
  // Pay always opens on the CURRENT pay period (per Isaac).
  if (_viewChanged && state.view === 'pay') { state.payYear = null; state.payPeriodId = null; }
  // Sales tab's Latest sales opens newest first every visit (per Isaac, Oct 15).
  if (_viewChanged && typeof SALES_QUEUE_OF_VIEW !== 'undefined' && SALES_QUEUE_OF_VIEW[state.view]) state._salesFeedSort = { key: 'sold', dir: 'desc' };
  // Pricing pins its quote with position: sticky. `overflow-x: auto` here
  // would make THIS wrapper the sticky's scroll container (a 60px+ blank
  // band above the quote, and the quote painting over the first program on
  // phones) — so that view clips instead of scrolls.
  // No rise between the user-type dashboards (per Isaac, Oct 9 — "the screen moves and glitches"): they are one
  // page with a different rep type, and the rise animation (a transform) dragged the pinned date / Filters bar
  // along with it, since a fixed bar inside a transformed parent moves with the parent.
  const _isWorld = (v) => typeof IND_WORLD !== 'undefined' && !!IND_WORLD[v];
  const _worldHop = _viewChanged && _isWorld(state.view) && _isWorld(state._prevAnimView);
  state._prevAnimView = state.view;
  const contentWrap = el('div', { class: 'content-wrap py-4 sm:py-6 w-full max-w-[1600px] mx-auto ' + (state.view === 'pricing' ? 'overflow-x-clip-' : 'overflow-x-auto') + (_viewChanged && !_worldHop ? ' view-enter' : '') });
  // (Mobile freshness line retired — the header stamp shows on phones now, per Isaac.)
  usagePing('view', state.view);
  main.append(pageHeader, contentWrap);
  // Live header height for anything that pins under it (Pricing quote):
  // measured, so the phone safe-area and the update banner are included.
  try { requestAnimationFrame(() => { const h = pageHeader.getBoundingClientRect().bottom; if (h > 0) document.documentElement.style.setProperty('--hdr-h', Math.round(h) + 'px'); }); } catch (e) { /* noop */ }
  _profMark('dom-attach');

  shell.append(main);
  // Mobile bottom tab bar RETIRED — the ⊞ nav menu top-left is navigation
  // on every screen size (per Isaac: duplicate nav looked cluttered).
  mount(shell);

  // Shared-calendar sync — every shift/swap mutation ends in a mountApp(),
  // so this one hook catches them all (fingerprint no-ops when unchanged).
  try { _calendarCloudAutoSync(); } catch { /* best-effort */ }

  // View-as pill — while previewing another role the admin tabs are hidden,
  // so this floating pill is the way back. Lives on <body>, above everything.
  const _oldViewAsPill = document.getElementById('viewAsPill');
  if (_oldViewAsPill) _oldViewAsPill.remove();
  if (viewAsRole() && state._realProfile && isAdminRole(state._realProfile.role)) {
    document.body.append(el('div', {
      id: 'viewAsPill',
      class: 'card',
      style: { position: 'fixed', bottom: '18px', left: '50%', transform: 'translateX(-50%)', zIndex: '9998',
               padding: '8px 14px', display: 'flex', alignItems: 'center', gap: '10px',
               boxShadow: 'var(--shadow-lg)', border: '1px solid var(--accent)' },
    },
      el('span', { class: 'text-xs font-semibold', style: { display: 'inline-flex', alignItems: 'center', gap: '4px' }, title: 'Every screen, tab, button and data pull runs exactly as this user type — the only thing not mimicked is the database\u2019s row-level security, since your login is still an admin.' }, svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', 14), ' Viewing as ' + (state.profile && state.profile._viewAs ? (state.profile.full_name + ' \u00b7 ') : '') + ((typeof ROLE_LABEL !== 'undefined' && ROLE_LABEL[viewAsRole()]) || viewAsRole())),
      el('button', {
        class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95 whitespace-nowrap shrink-0',
        style: { background: 'var(--accent)', color: 'var(--accent-text)' },
        onclick: () => setViewAsRole(''),
      }, 'Back to Admin'),
      // Another random person with the same role (per Isaac, Dec 21 2026: the menu now picks a random real user per role).
      (() => { const r = viewAsRole(), cur = typeof viewAsProfileId === 'function' ? viewAsProfileId() : '';
        const pool = (state.allProfiles || []).filter(p => p && p.id && p.is_active !== false && p.role === r && p.id !== cur);
        return cur && pool.length && typeof setViewAsProfile === 'function' ? el('button', { 'data-viewas-shuffle': '1',
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border whitespace-nowrap shrink-0', style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
          title: 'View as another random ' + ((typeof ROLE_LABEL !== 'undefined' && ROLE_LABEL[r]) || r) + ' (' + pool.length + ' others)',
          onclick: () => { let back = null; try { back = sessionStorage.getItem('ridd_view_as_return'); } catch (e) { /* none */ }
            setViewAsProfile(pool[Math.floor(Math.random() * pool.length)]); try { if (back) sessionStorage.setItem('ridd_view_as_return', back); } catch (e) { /* none */ } } }, 'Another') : null; })(),
      (typeof isOwnerUser === 'function' && isOwnerUser() && typeof arrEditStart === 'function' && !state._viewEdit) ? el('button', {
        class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border whitespace-nowrap shrink-0', style: { borderColor: 'var(--border-2)', color: 'var(--text)' },
        title: 'Move, hide and show the cards this user type sees, and set the date range their dashboard opens on',
        onclick: () => arrEditStart(),
      }, 'Edit this view') : null,
    ));
  }
  // Sandbox pill — always visible while sandboxed so there's never a doubt
  // about whether a change was real. Stacks above the view-as pill when
  // both are active (sandbox + previewing a role is a supported combo).
  const _oldSandboxPill = document.getElementById('sandboxPill');
  if (_oldSandboxPill) _oldSandboxPill.remove();
  if (typeof sandboxOn === 'function' && sandboxOn()) {
    const _stacked = !!document.getElementById('viewAsPill');
    document.body.append(el('div', {
      id: 'sandboxPill',
      class: 'card',
      style: { position: 'fixed', bottom: _stacked ? '64px' : '18px', left: '50%', transform: 'translateX(-50%)', zIndex: '9998',
               padding: '8px 14px', display: 'flex', alignItems: 'center', gap: '10px',
               boxShadow: 'var(--shadow-lg)', border: '1px solid #DF643A', background: 'rgba(223,100,58,.10)' },
    },
      // On localhost the sandbox is the default (per Isaac, Dec 2): the pill says so, and the button is the way to
      // save for real. Refreshing the page throws away whatever was tried.
      ...(typeof sandboxIsLocal === 'function' && sandboxIsLocal() && sessionStorage.getItem('ridd_sandbox_mode') !== '1' ? [
        el('span', { class: 'text-xs font-semibold' }, '\ud83e\uddea Localhost test mode \u2014 changes are NOT saved'),
        el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
          style: { background: '#DF643A', color: '#fff' }, title: 'Reloads, then everything you change here saves to the live company database until you close this tab',
          onclick: () => sandboxLocalSaveLive(),
        }, 'Save for real'),
      ] : [
        el('span', { class: 'text-xs font-semibold' }, '\ud83e\uddea Sandbox \u2014 changes are NOT being saved'),
        el('button', {
          class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95',
          style: { background: '#DF643A', color: '#fff' },
          onclick: () => sandboxExit(),
        }, 'Exit & discard'),
      ]),
    ));
  } else if (typeof sandboxIsLocal === 'function' && sandboxIsLocal()) {
    // Localhost with saving turned on: say so just as loudly, with the way back.
    document.body.append(el('div', {
      id: 'sandboxPill', class: 'card',
      style: { position: 'fixed', bottom: document.getElementById('viewAsPill') ? '64px' : '18px', left: '50%', transform: 'translateX(-50%)', zIndex: '9998', padding: '8px 14px', display: 'flex', alignItems: 'center', gap: '10px', boxShadow: 'var(--shadow-lg)', border: '1px solid #DC2626', background: 'rgba(220,38,38,.10)' },
    },
      el('span', { class: 'text-xs font-semibold' }, '\u26a0 Localhost \u2014 saving to the LIVE company database'),
      el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95', style: { background: '#DC2626', color: '#fff' }, onclick: () => sandboxExit() }, 'Back to test mode')));
  }

  // Data Assistant 💬 — admin-only, created once (never re-rendered by
  // mountApp, so a mid-question re-render can't eat what you're typing).
  try { _ensureAskWidget(); } catch (e) { /* never block a render */ }

  // Render the view's body
  const view = {
    dashboard:    viewWorldDashboard,     // Indicators preset to Office Staff (+ revenue-goal pacer)
    sales:        () => { const S = (typeof dashpStore === 'function') ? dashpStore() : null; const mod = (window.RIDD_MODULES || []).find(m => m.id === 'dashp'); if (S && mod && mod.canView()) { S.tab = 'office'; S.salesOpen = true; S.detail = null; state.view = 'dashp'; try { history.replaceState(null, '', '#dashp'); } catch (e) {} return mod.render(); } return viewSales(); },   // Sales lives at the foot of Commissions → Office Staff now (per Isaac, Nov 18 / 23) — a #sales link opens it unfolded; anyone without Commissions still gets the page itself
    pay:          () => { const S = (typeof dashpStore === 'function') ? dashpStore() : null; const mod = (window.RIDD_MODULES || []).find(m => m.id === 'dashp'); if (S && mod && mod.canView()) { S.tab = 'office'; S.detail = null; state.view = 'dashp'; try { history.replaceState(null, '', '#dashp'); } catch (e) {} return mod.render(); } return viewPay(); },   // Pay lives on Commissions → Office Staff now (per Isaac, Nov 18)
    calendar:     viewCalendar,
    competitions: viewCompetitions,
    // Hall of Fame retired (per Isaac, Oct 13 — the Records table covers it). Old links land on that world's dashboard.
    hall_of_fame: () => { state.view = 'dashboard'; return viewWorldDashboard(); },
    d2d_hof:      () => { state.view = 'd2d_dashboard'; return viewWorldDashboard(); },
    tech_hof:     () => { state.view = 'techs'; return viewWorldDashboard(); },
    loyalty_dashboard: viewLoyaltyDashboard,
    loyalty_renewals: viewLoyaltyRenewals,
    loyalty_health: viewLoyaltyHealth,
    queues: viewQueues,
    indicators:   viewIndicators,
    nrla:         viewNrlaPublic,
    scorecards:   viewScorecards,
    wallet:       viewWallet,             // RIDDCOIN (per Isaac, Nov 16)
    reporting:    viewReporting,
    marketing:    viewMarketing,
    // dashpPayTab was never written (Nov 16), so opening Pay threw and — the view being remembered — the app wouldn't
    // load again (per Isaac, Nov 19). Pay lives on the Commissions tab; these keys fall back instead of crashing.
    commission:   () => (typeof dashpPayTab === 'function' ? dashpPayTab('d2d', 'Sales Rep pay') : viewUnderConstruction('Sales Rep pay — open the Commissions tab')),
    d2d_dashboard: viewWorldDashboard,    // Indicators preset to D2D Sales
    d2d_sales:    viewSales,
    all_dashboard: viewWorldDashboard,    // Indicators with every user type (admins / developers)
    techs:        viewWorldDashboard,     // Indicators preset to Technicians
    tech_sales:   viewSales,
    tech_pay:     () => (typeof dashpPayTab === 'function' ? dashpPayTab('tech', 'Technician pay') : viewUnderConstruction('Technician pay — open the Commissions tab')),
    admin:        viewAdmin,
  }[state.view];
      
    
  // Registered module views render through their own render(ctx).
  const _mod = typeof view !== 'function' ? _visibleModules().find(m => m.id === state.view) : null;
  if (_mod) {
    const ctx = _moduleCtx();
    if (state._lastModuleView !== _mod.id && typeof _mod.onEnter === 'function') { try { _mod.onEnter(ctx); } catch (e) { console.warn('[ridd] module onEnter', e); } }
    state._lastModuleView = _mod.id;
    let node; try { node = _mod.render(ctx); } catch (e) { console.error('[ridd] module render failed', _mod.id, e); node = emptyCard((_mod.label || _mod.id) + ' failed to render — check the console.'); }
    if (!(node instanceof Node)) node = emptyCard('Module returned nothing.');
    if (_viewChanged) node.classList.add('fade-in');   // in-place re-renders don't fade (perf pass, Oct 13)
    if (HOME_MODULE_IDS.includes(_mod.id)) { try { const _hb = _homeBarForModule(); if (_hb) { const _sp = (typeof reportingPinBar === 'function') ? reportingPinBar('subtabs', _hb) : _hb; _sp.style.marginTop = '-8px'; _sp.style.marginBottom = '20px'; _hb.classList.remove('mb-4'); contentWrap.append(_sp); } } catch (e) { console.warn('[ridd] home bar skipped', e); } }
    contentWrap.append(node);
    return;
  }
  // Retired tabs (Training, Marketplace) — a stale saved view or old
  // bookmark lands on Sales instead of crashing the render.
  if (typeof view !== 'function') {
    state.view = 'sales';
    try { history.replaceState(null, '', VIEW_TO_HASH.sales || '#sales'); } catch (e) {}
    return mountApp();
  }
  if (INSIDE_SALES_TAB_KEYS.has(state.view) || LOYALTY_TAB_KEYS.has(state.view)) state._lastIsTab = state.view;
  if (D2D_SALES_TAB_KEYS.has(state.view)) state._lastD2dTab = state.view;
  if (LOYALTY_TAB_KEYS.has(state.view)) state._lastLoyaltyTab = state.view;
  // ── Paint first, build second (per Isaac, Nov 2 — "glitchy every time I first open a tab") ──
  // Opening a heavy screen used to freeze the old page for 1–9s (real-user render times on app_events,
  // last 7 days: D2D dashboard p90 3.7s, Retention median 2.8s, Renewals p90 6s) before anything moved.
  // Now the click paints the page header and a skeleton straight away, and the screen itself is
  // built on the next frame. Same data, same rules, same render — only the order changes. In-place
  // re-renders (filters, toggles, background refreshes) and cached screens are untouched.
  const _paintKey = state.view + (state.view === 'reporting' ? ':' + (state.reportingSubTab || 'overview') : '');
  const _keyChanged = state._lastPaintKey !== _paintKey;
  state._lastPaintKey = _paintKey;
  if (_keyChanged && _DEFER_PAINT_VIEWS.has(state.view) && state._deferPaint !== _paintKey) {
    state._deferPaint = _paintKey;
    const tok = ++_deferPaintTok;
    contentWrap.append(_paintSkeleton());
    requestAnimationFrame(() => setTimeout(() => {
      // Skip if another render already built it (a data loader) or the user moved on.
      if (tok !== _deferPaintTok || state._deferPaint !== _paintKey) return;
      mountApp();
    }, 0));
    return;
  }
  const _wasDeferred = state._deferPaint === _paintKey;
  state._deferPaint = null;
  _profStart(state.view);
  const _t0 = performance.now();
  const node = view();
  _profMark('view()');
  try {
    const _sub = state.view === 'reporting' ? (state.reportingSubTab || 'overview') : /^(sales|d2d_sales|tech_sales)$/.test(state.view) ? (state._salesQueueFilter || 'upfront') : state.view === 'admin' ? (state.adminSection || null) : null;
    _trkView(state.view, _sub, Math.round(performance.now() - _t0));
  } catch (e) { /* noop */ }
  // Fade only when the screen changes (perf pass, Oct 13): every in-place
  // re-render — a sort, a toggle, the 2-minute background refresh — used to
  // fade the whole page from transparent, which read as flicker.
  if (_viewChanged || _wasDeferred) node.classList.add('fade-in');
  // Per-user layout (🔧): reorder / hide sections on every tab.
  try { applyUserLayout(node); } catch (e) { console.warn('[ridd] user layout skipped', e); }
  try { _ensureEditBanner(); } catch (e) { /* never block a render */ }
  // Inside Sales views get the consolidated sub-tab bar above the content
  // (auditors get no bar — their only tab is Sales).
  // The bar (rep-type toggle + tabs + date filter) freezes under the page
  // header on scroll, same pin as the Reporting toolbars (per Isaac, Sep 23).
  // Spacing (per Isaac, Sep 24): the bar sits a touch higher under the page
  // header and leaves a clear gap above the Revenue Pacer — the gap lives on
  // the pin SPACER (not the bar) so it survives the bar going fixed on scroll.
  // On an Indicators dashboard the sub-tab bar rides INSIDE Indicators' own
  // fixed filter bar (first row) — two separately pinned bars would sit on
  // top of each other under the page header.
  const _indBarCol = (() => { const fb = node.querySelector && node.querySelector('#indFixedBar'); return fb && fb.firstElementChild && fb.firstElementChild.firstElementChild; })();
  const _placeBar = (bar) => {
    if (!bar) return;
    if (!_indBarCol) { contentWrap.append(_pinBar(bar)); return; }
    bar.classList.remove('mb-4', 'border-b');   // no rule under the tab row here (per Isaac, Oct 4) — the header rule above it stays
    bar.style.borderBottom = 'none';
    // Presets · Filters · trophy ride on the SAME row as the tabs, right-justified (per Isaac, Oct 4).
    const ctl = _indBarCol.firstElementChild;
    _indBarCol.insertBefore(bar, _indBarCol.firstChild);
    if (ctl && ctl !== bar) {
      ctl.classList.remove('justify-between'); ctl.classList.add('ml-auto');
      ctl.style.justifyContent = 'flex-end'; ctl.style.paddingBottom = '6px';
      [...ctl.children].forEach(c => c.classList.remove('ml-auto'));
      bar.append(ctl);
      // Phones (per Isaac, Oct 4): the tab dropdown takes a full row of its own,
      // then Today/Week/Month/Year · Presets · Filters · trophy share ONE row —
      // the range buttons stretch, nothing wraps or gets squeezed off the edge.
      let _phone = false; try { _phone = window.matchMedia('(max-width: 640px)').matches; } catch (e) { /* desktop */ }
      if (_phone) {
        const sel = bar.querySelector('.sales-tab-select');
        // Rep type picker used to share the tab row on phones (Oct 28); it lives in Filters since Nov 16, so the
        // Dashboard dropdown stretches across the whole row (per Isaac). The `wp` branch stays for any tab that still draws it.
        const wp = ctl.querySelector('[data-world-pick]');
        if (sel && wp) { sel.style.flex = '1 1 0'; wp.style.flex = '1 1 0'; wp.style.minWidth = '0'; const s2 = wp.querySelector('select'); if (s2) { s2.style.flex = '1 1 auto'; s2.style.minWidth = '0'; } sel.after(wp); }
        else if (sel) sel.style.flex = '1 1 100%';
        // Even spacing (per Isaac, Oct 4): the gap under the second row matches the 12px gap between the two rows.
        bar.style.setProperty('margin-bottom', '0', 'important');
        bar.style.setProperty('row-gap', '12px', 'important');
        const _fb = node.querySelector('#indFixedBar'); if (_fb) { _fb.style.paddingTop = '12px'; _fb.style.paddingBottom = '12px'; }
        ctl.classList.remove('ml-auto', 'gap-2', 'flex-wrap');
        Object.assign(ctl.style, { flex: '1 1 100%', flexWrap: 'nowrap', gap: '6px', justifyContent: 'space-between', paddingBottom: '0', minWidth: '0' });
        const qr = ctl.querySelector('[data-quick-range]');
        if (qr) { Object.assign(qr.style, { display: 'flex', flex: '1 1 auto', minWidth: '0' }); [...qr.children].forEach(b => { b.style.flex = '1 1 0'; b.style.padding = '5px 2px'; }); }
        [...ctl.children].forEach(c => { if (c !== qr) { c.style.flex = '0 0 auto'; c.classList.remove('flex-wrap'); if (c.style) { c.style.flexWrap = 'nowrap'; c.style.gap = '6px'; } } });
      }
    }
  };
  const _pinBar = (bar) => { const sp = (typeof reportingPinBar === 'function') ? reportingPinBar('subtabs', bar) : bar; sp.style.marginTop = '-8px'; sp.style.marginBottom = '20px'; bar.classList.remove('mb-4'); return sp; };
  const _bk = (INSIDE_SALES_TAB_KEYS.has(state.view) || LOYALTY_TAB_KEYS.has(state.view)) ? 'inside'
    : D2D_SALES_TAB_KEYS.has(state.view) ? 'd2d' : TECH_TAB_KEYS.has(state.view) ? 'techs' : state.view === 'all_dashboard' ? 'all'
    : state.view === 'nrla' ? _compsBarKind() : '';
  if (_bk && state.view !== 'nrla') state._barKind = _bk;
  if (_bk === 'inside') {
    const subTabBar = insideSalesSubTabs();
    _placeBar(subTabBar);
  } else if (_bk === 'd2d') {
    // D2D Sales group — its own sub-tab bar (admin toggle rides in front).
    const subTabBar = d2dSalesSubTabs();
    _placeBar(subTabBar);
  } else if (_bk === 'techs') {
    const subTabBar = d2dSalesSubTabs('techs');
    _placeBar(subTabBar);
  } else if (_bk === 'all') {
    _placeBar(d2dSalesSubTabs('all'));
  }
  contentWrap.append(node);
  // The date-range dropdown rides in the sub-tab row (per Isaac, Sep 23) —
  // right of the tabs on desktop, beside the "Dashboard" dropdown on phones —
  // instead of taking a row of its own above the Revenue Pacer.
  try {
    const bar = contentWrap.querySelector('.sales-subtabs'), tb = node.querySelector('.dash-toolbar');
    if (bar && tb) { tb.classList.add('ml-auto'); bar.append(tb); }
  } catch (e) { /* layout nicety only */ }

  // Floating action button — hidden on admin/settings, indicators, and calendar
  // (those tabs aren't sales-input contexts)
  try { _mountFab(); } catch (e) { /* never block a render */ }

  // Big-number overflow guard — synchronous, so oversized figures never
  // paint full-size for a frame before shrinking.
  // After the paint, not before it: measuring forces a full layout of the page.
  requestAnimationFrame(() => { try { fitCardNumbers(); } catch (e) { /* never block a render */ } });
  // RENDER STABILITY (per Isaac): background remounts used to yank the page
  // back to the top. Same view → restore the exact scroll spot; a real
  // navigation still starts at the top like it should.
  if (_lastMountedView === state.view && (_mountKeepX || _mountKeepY)) {
    const kx = _mountKeepX, ky = _mountKeepY;
    requestAnimationFrame(() => window.scrollTo(kx, ky));
  }
  _lastMountedView = state.view; _vcLastKey = _vcKeyOf(state.view);
  try { _indGlobalFpAtMount = _indGlobalFp(); } catch (e) { _indGlobalFpAtMount = null; }
  _vcStore(state.view, shell);
  _profEnd();
}

// ── Overflow guard for display numbers ─────────────────────────────────────
// On squeezed desktop widths (and small phones) a long figure like
// "$34,928,722" in a stat card can bleed past the card edge — the display
// font doesn't wrap (no spaces) and the tiles are width-constrained. Rather
// than hand-tuning every card, this pass measures every display-font number
// inside a card after each render and shrinks just the overflowing ones
// until they fit (floor 11px). Reset-first so growing the window restores
// full size. Wired to mountApp + debounced window resize.
function fitCardNumbers(root) {
  try {
    const els = (root && root.querySelectorAll ? root : document).querySelectorAll('.card .font-display, .stat-tile .font-display');
    // Pass 1: undo anything a previous pass shrank (so resizes can re-grow).
    els.forEach(n => {
      if (n.dataset.fitPrev != null) { n.style.fontSize = n.dataset.fitPrev; delete n.dataset.fitPrev; }
    });
    // Pass 2: shrink whatever overflows now.
    els.forEach(n => {
      if (!n.clientWidth) return;                       // hidden / display:none
      if (n.scrollWidth <= n.clientWidth + 1) return;   // fits fine
      const prev = n.style.fontSize || '';
      let size = parseFloat(getComputedStyle(n).fontSize) || 16;
      let guard = 0;
      while (n.scrollWidth > n.clientWidth + 1 && size > 11 && guard++ < 14) {
        size *= 0.93;
        n.style.fontSize = size.toFixed(1) + 'px';
      }
      n.dataset.fitPrev = prev;
    });
  } catch (e) { /* a measurement hiccup must never break a render */ }
}
if (!window._riddFitWired) {
  window._riddFitWired = true;
  let _fitT;
  window.addEventListener('resize', () => { clearTimeout(_fitT); _fitT = setTimeout(fitCardNumbers, 150); });
}

// ──────────────────────────────────────────────────────────────────────────
// VIEW: DASHBOARD — "SALES WAR ROOM" (matches mockup)
// ──────────────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────
// WAR ROOM DATA BRIDGE — the Inside Sales dashboard runs on CRM data.
// ──────────────────────────────────────────────────────────────────────────
// Source of truth: the FieldRoutes shared dataset (hourly server sync),
// filtered to the OFFICE department, mapped into app-sale shape. On top of
// that ride app-logged UPSELLS — the one revenue stream the CRM can't
// express (they deduct from existing contracts). Regular app-logged rows
// are intentionally IGNORED here: office staff historically double-logged
// them in the CRM, and the auto-add sync now inserts the rest, so counting
// both sides would double revenue. Upsells count as NEW revenue.
// CRM sales by office staff without an app account carry rep_id=null and
// rank on the leaderboard under their CRM name (synthetic rows).
let _wrBridgeCache = { src: null, roster: null, profiles: null, out: null };
