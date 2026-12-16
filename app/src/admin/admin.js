// ┌─ src/98-admin.js ─────────────────────────────────────────────────────
// │ Settings: Users, Permissions, Configurations, Teams, Admin uploads/activity/integrity.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────
// VIEW: ADMIN — audit queue, competitions editor
// ── Settings → Permissions — role × capability checkbox matrix. ─────────
// Checked = that user type sees it. Changes save instantly, sync to every
// user/device through the config row, and log to Activity. Admins always
// see everything (no admin column on purpose).
function adminPermissions() {
  const overrides = (state._compExtras && state._compExtras.perms) || {};
  const effOf = (role) => ({ ...(PERM_DEFAULTS[role] || {}), ...(overrides[role] || {}) });
  // Per PERMISSION, pick which user types have it (per Isaac, Sep 30) —
  // one multi-select per row instead of flipping one user type at a time.
  // Same storage as before (perms / permScopes overrides per role).
  const scopeOverrides = (state._compExtras && state._compExtras.permScopes) || {};
  const anyChanged = Object.keys(overrides).length > 0 || Object.keys(scopeOverrides).length > 0;
  const rl = (r) => ROLE_LABEL[r] || r;
  // Families from the "Family - Role" labels: Sales Rep · Office Staff · Technician · Auditor.
  const famOf = (r) => rl(r).split(' - ')[0];
  const shortOf = (r) => { const p = rl(r).split(' - '); return p.length > 1 ? p.slice(1).join(' - ') : p[0]; };
  const fams = [...new Set(PERM_ROLES.map(famOf))].map(f => ({ f, roles: PERM_ROLES.filter(r => famOf(r) === f) }));
  // Batch write: every role in one save.
  const setPermMany = (roles, permId, val) => {
    state._compExtras = state._compExtras || {};
    const perms = state._compExtras.perms = state._compExtras.perms || {};
    for (const role of roles) {
      const r = perms[role] = perms[role] || {};
      const def = !!(PERM_DEFAULTS[role] || {})[permId];
      if (!!val === def) delete r[permId]; else r[permId] = val ? 1 : 0;
      if (!Object.keys(r).length) delete perms[role];
    }
    saveIndicatorState();
    logActivity('config_change', { detail: 'Permissions: ' + permId + ' → ' + (val ? 'on' : 'off') + ' for ' + roles.map(rl).join(', ') });
    mountApp();
  };
  const setScope = (role, id, v) => {
    const def = (PERM_SCOPE_DEFAULTS[role] || {})[id] || 'self';
    state._compExtras = state._compExtras || {};
    const ps = state._compExtras.permScopes = state._compExtras.permScopes || {};
    const r = ps[role] = ps[role] || {};
    if (v === def) delete r[id]; else r[id] = v;
    if (!Object.keys(r).length) delete ps[role];
    saveIndicatorState();
    logActivity('config_change', { detail: 'Permissions reach: ' + rl(role) + ' · ' + id + ' → ' + v });
    mountApp();
  };
  const scopeOf = (role, id) => ((scopeOverrides[role] && scopeOverrides[role][id]) || (PERM_SCOPE_DEFAULTS[role] || {})[id] || 'self');
  const scopeDef = (role, id) => (PERM_SCOPE_DEFAULTS[role] || {})[id] || 'self';

  // Dropdown shell: a button with a summary, a checklist panel under it.
  const dropdown = (key, summary, changed, buildBody, desc) => {
    const open = state._permOpen === key;
    const wrap = el('div', { class: 'relative shrink-0', 'data-dd': key });
    const panel = el('div', { class: 'card absolute p-1.5', style: { top: 'calc(100% + 6px)', right: '0', width: '290px', maxWidth: 'calc(100vw - 32px)', maxHeight: '380px', overflowY: 'auto', zIndex: '40', boxShadow: 'var(--shadow-lg)', display: open ? 'block' : 'none' }, onclick: (e) => e.stopPropagation() }, open ? buildBody() : null);
    const btn = el('button', {
      class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer flex items-center justify-between gap-2',
      style: { borderColor: changed ? 'var(--accent)' : 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '240px', minWidth: '240px', maxWidth: '240px', justifyContent: 'space-between', textAlign: 'left' },
      title: (desc || summary) + (changed ? ' · changed from the defaults' : ''),
      onclick: (e) => { e.stopPropagation(); state._permOpen = open ? null : key; mountApp(); },
    }, el('span', { class: 'truncate' }, summary), el('span', { style: { fontSize: '9px', opacity: .7 } }, '▾'));
    wrap.append(btn, panel);
    if (open) {
      try { clampDropdownPanel(panel); } catch (err) { /* optional helper */ }
      setTimeout(() => document.addEventListener('mousedown', function closer(ev) { if (!(ev.target.closest && ev.target.closest('[data-dd="' + key + '"]'))) { document.removeEventListener('mousedown', closer); if (state._permOpen === key) { state._permOpen = null; mountApp(); } } }), 0);
    }
    return wrap;
  };
  // The button shows a plain count (per Isaac, Oct 13: '13/14 users'); the
  // wordy description moves to the hover tooltip.
  const summarize = (on) => on.length + '/' + PERM_ROLES.length + ' users';
  const describe = (on) => {
    if (!on.length) return 'Nobody';
    if (on.length === PERM_ROLES.length) return 'All user types';
    const full = fams.filter(g => g.roles.every(r => on.includes(r)));
    const rest = on.filter(r => !full.some(g => g.roles.includes(r)));
    const plural = (f) => ({ 'Sales Rep': 'Sales Reps', 'Technician': 'Technicians' })[f] || f;
    const parts = [...full.map(g => g.roles.length > 1 ? 'All ' + plural(g.f) : g.f), ...rest.map(r => rl(r))];
    if (parts.length <= 2) return parts.join(' + ');
    const off = PERM_ROLES.filter(r => !on.includes(r));
    const offFull = fams.filter(g => g.roles.every(r => off.includes(r)));
    const offParts = [...offFull.map(g => g.roles.length > 1 ? plural(g.f) : g.f), ...off.filter(r => !offFull.some(g => g.roles.includes(r))).map(r => rl(r))];
    return offParts.length <= 2 ? 'All except ' + offParts.join(' + ') : on.length + ' of ' + PERM_ROLES.length + ' user types';
  };
  const cb = (checked, onChange) => { const c = el('input', { type: 'checkbox', style: { accentColor: 'var(--accent)' }, onchange: (e) => onChange(e.target.checked) }); c.checked = checked; return c; };
  const famHead = (label, control) => el('div', { class: 'flex items-center justify-between gap-2 px-2 pt-2 pb-1 text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, label, control || null);

  // parentId = the tab this one sits under (per Isaac, Dec 9: "the initial permissions to each dropdown tab from the
  // logo icon. Then from there, if they DO have the permissions, I can drill down by type from there on who can see
  // what"). A user type that does not have the tab is listed greyed out and cannot be ticked; the count is out of the
  // types that do have it. What is saved for a type is never changed by this, only what can be ticked here.
  const permRow = (d, parentId, shortLabel) => {
    const pool = parentId ? PERM_ROLES.filter(r => !!effOf(r)[parentId]) : PERM_ROLES, inPool = (r) => pool.includes(r);
    const on = PERM_ROLES.filter(r => !!effOf(r)[d.id]);
    const changed = PERM_ROLES.some(r => overrides[r] && overrides[r][d.id] !== undefined);
    // Sensitive permissions (per Isaac, Sep 22): granting asks first.
    const grant = (roles, val) => {
      const adding = val ? roles.filter(r => !on.includes(r)) : [];
      if (adding.length && d.sensitive && !confirm('Give ' + adding.map(rl).join(', ') + ' access to ' + d.sensitive + '?\n\nThis is sensitive information. Are you sure?')) return;
      setPermMany(roles, d.id, val);
    };
    const body = () => el('div', {},
      el('div', { class: 'flex items-center gap-1 px-1.5 pb-1.5 mb-1', style: { borderBottom: '1px solid var(--border)' } },
        ...[['All', () => grant(pool, true)], ['None', () => grant(pool, false)]].map(([l, fn]) => el('button', { class: 'rounded-lg px-2 py-0.5 text-[10px] font-bold', style: { background: 'var(--card-2)', color: 'var(--text-muted)', border: '1px solid var(--border)' }, onclick: fn }, l)),
        changed ? el('button', { class: 'ml-auto text-[10px] font-semibold', style: { color: 'var(--accent)' }, onclick: () => { for (const r of PERM_ROLES) if (overrides[r]) delete overrides[r][d.id]; for (const r of Object.keys(overrides)) if (!Object.keys(overrides[r]).length) delete overrides[r]; saveIndicatorState(); mountApp(); } }, 'defaults') : null),
      ...fams.flatMap(g => {
        return [
          famHead(g.f),
          ...g.roles.map(r => !inPool(r) ? el('div', { class: 'w-full flex items-center gap-2 px-2.5 py-1 text-[11px]', 'data-perm-notab': r, style: { color: 'var(--text-subtle)' } },
              el('span', { style: { width: '13px', textAlign: 'center' } }, '\u2013'), el('span', { class: 'flex-1' }, g.roles.length > 1 ? shortOf(r) : rl(r)), el('span', { class: 'text-[9px]' }, 'no tab'))
            : el('label', { class: 'w-full flex items-center gap-2 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer', style: { background: on.includes(r) ? 'var(--card-2)' : 'transparent', color: 'var(--text)' } },
            cb(on.includes(r), (v) => grant([r], v)), el('span', { class: 'flex-1' }, g.roles.length > 1 ? shortOf(r) : rl(r)),
            overrides[r] && overrides[r][d.id] !== undefined ? el('span', { class: 'text-[9px]', style: { color: 'var(--accent)' }, title: 'Changed from default' }, '●') : null)),
        ];
      }),
      // Admin (per Isaac, Oct 16): listed so the matrix is complete — always on, can't be unticked.
      famHead('Admin'),
      el('label', { class: 'w-full flex items-center gap-2 px-2.5 py-1 rounded-lg text-[11px] font-semibold', style: { background: 'var(--card-2)', color: 'var(--text)', cursor: 'default', opacity: '.75' }, title: 'Admins can see and do everything' },
        (() => { const c = el('input', { type: 'checkbox', disabled: true, style: { accentColor: 'var(--accent)' } }); c.checked = true; return c; })(),
        el('span', { class: 'flex-1' }, 'Admin'), el('span', { class: 'text-[9px]', style: { color: 'var(--text-subtle)' } }, 'always')));
    const text = shortLabel || d.label;
    const label = d.sensitive
      ? el('span', { class: 'inline-flex items-center gap-1.5 flex-wrap' }, text, el('span', { class: 'text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded', style: { background: 'rgba(220,38,38,.10)', color: '#DC2626' }, title: 'Sensitive — ' + d.sensitive }, 'sensitive'))
      : text;
    return row(label, dropdown('p:' + d.id, parentId ? on.filter(inPool).length + '/' + pool.length + ' users' : summarize(on), changed, body, describe(on)), !!parentId);
  };

  const reachRow = (d) => {
    const vals = PERM_ROLES.map(r => scopeOf(r, d.id));
    const changed = PERM_ROLES.some(r => scopeOf(r, d.id) !== scopeDef(r, d.id));
    const counts = {}; vals.forEach(v => { counts[v] = (counts[v] || 0) + 1; });
    const summary = Object.keys(counts).length === 1 ? PERM_SCOPE_LABELS[vals[0]] + ' · everyone' : Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([v, n]) => PERM_SCOPE_LABELS[v] + ' ' + n).join(' · ');
    const sel = (cur, onChange, hi) => el('select', { class: 'rounded-lg border px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer', style: { borderColor: hi ? 'var(--accent)' : 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => onChange(e.target.value) },
      ...(cur == null ? [el('option', { value: '', selected: true }, 'Mixed')] : []), ...PERM_SCOPES.map(sv => el('option', { value: sv, selected: sv === cur }, PERM_SCOPE_LABELS[sv])));
    const body = () => el('div', {},
      d.help ? el('div', { class: 'px-2 pb-1.5 mb-1 text-[10px]', style: { color: 'var(--text-muted)', borderBottom: '1px solid var(--border)' } }, d.help) : null,
      ...fams.flatMap(g => {
        return [
          famHead(g.f),
          ...g.roles.map(r => el('div', { class: 'flex items-center justify-between gap-2 px-2.5 py-1 text-[11px] font-semibold' },
            el('span', {}, g.roles.length > 1 ? shortOf(r) : rl(r)), sel(scopeOf(r, d.id), (v) => setScope(r, d.id, v), scopeOf(r, d.id) !== scopeDef(r, d.id)))),
        ];
      }),
      famHead('Admin'),
      el('div', { class: 'flex items-center justify-between gap-2 px-2.5 py-1 text-[11px] font-semibold', style: { opacity: '.75' }, title: 'Admins reach everyone' },
        el('span', {}, 'Admin'), el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Everyone · always')));
    return row(el('span', { title: d.help || '' }, d.label), dropdown('s:' + d.id, summary, changed, body));
  };

  const row = (label, control, child) => el('div', { class: 'flex items-center justify-between gap-x-3 gap-y-1 py-1.5 border-t flex-wrap', style: { borderColor: 'var(--border)', paddingLeft: child ? '26px' : '0' } },
    el('div', { class: (child ? 'text-[13px] font-medium' : 'text-sm font-semibold') + ' min-w-0' }, label), control);
  // One row per tab on the logo menu; what sits inside a tab opens under it.
  const byId = (id) => PERM_DEFS.find(d => d.id === id), short = (d) => String(d.label).replace(/^(Sales|Settings|Reporting) \u00b7 /, '');
  const kids = (group, skip) => PERM_DEFS.filter(d => d.group === group && d.id !== skip);
  const SECTIONS = [
    { k: 'sales', label: 'Sales', kids: kids('Sales tabs') },
    { k: 'loyalty', label: 'Loyalty', parent: 'tab_loyalty', kids: [] },
    { k: 'comps', label: 'Competitions', parent: 'view_comps', kids: [] },
    { k: 'indicators', label: 'Indicators', parent: 'view_indicators', kids: kids('Indicators sections') },
    { k: 'reporting', label: 'Reporting', parent: 'view_reporting', kids: [], also: ['rpt_retention'] },
    { k: 'pricing', label: 'Pricing', parent: 'view_pricing', kids: [] },
    { k: 'tv', label: 'TV Display', parent: 'view_tv', kids: [] },
    { k: 'settings', label: 'Settings', parent: 'view_settings', kids: kids('Settings', 'view_settings') },
  ];
  const openSet = state._permExpand || (state._permExpand = {});
  const chev = (k, has) => el('button', { type: 'button', 'data-perm-toggle': k, 'aria-expanded': openSet[k] ? 'true' : 'false', 'aria-label': (openSet[k] ? 'Hide' : 'Show') + ' what is inside', class: 'inline-flex items-center justify-center rounded',
    style: { width: '20px', height: '20px', marginRight: '6px', visibility: has ? 'visible' : 'hidden', color: 'var(--text-muted)', fontSize: '10px' }, onclick: () => { openSet[k] = !openSet[k]; mountApp(); } }, openSet[k] ? '\u25be' : '\u25b8');
  const sectionRows = (S) => { const P = S.parent ? byId(S.parent) : null, inside = [...(S.also || []).map(byId).filter(Boolean), ...S.kids], has = inside.length > 0;
    const name = el('span', { class: 'inline-flex items-center', style: { cursor: has ? 'pointer' : 'default' }, onclick: has ? () => { openSet[S.k] = !openSet[S.k]; mountApp(); } : null }, chev(S.k, has), S.label);
    // Sales has no switch of its own: a user type has it when it has any of the tabs inside.
    const anyOn = PERM_ROLES.filter(r => S.kids.some(d => !!effOf(r)[d.id]));
    const head = P ? (() => { const on = PERM_ROLES.filter(r => !!effOf(r)[P.id]), changed = PERM_ROLES.some(r => overrides[r] && overrides[r][P.id] !== undefined);
        const lab = P.sensitive ? el('span', { class: 'inline-flex items-center gap-1.5 flex-wrap' }, name, el('span', { class: 'text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded', style: { background: 'rgba(220,38,38,.10)', color: '#DC2626' }, title: 'Sensitive \u2014 ' + P.sensitive }, 'sensitive')) : name;
        const r0 = permRow(P); r0.firstChild.replaceChildren(lab); return r0; })()
      : row(name, el('span', { class: 'text-[11px] font-semibold tabular-nums', style: { color: 'var(--text-muted)', width: '240px', paddingLeft: '11px' } }, anyOn.length + '/' + PERM_ROLES.length + ' users'));
    head.setAttribute('data-perm-section', S.k);
    // "Retention only" is its own way in to Reporting, not something inside the Reporting tab, so it is not tied to it.
    return [head, ...(openSet[S.k] ? inside.map(d => permRow(d, (S.also || []).includes(d.id) ? null : S.parent, short(d))).map(r => { r.style.paddingLeft = '26px'; return r; }) : [])]; };
  const groupHead = (t) => el('div', { class: 'pt-3 pb-1 text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, t);
  const groups = [...new Set(PERM_DEFS.map(d => d.group))];
  // The developer sees this page but can't change it (per Isaac, Nov 3): every control
  // disabled after render, and a line saying so, so a role can't widen its own access.
  const readOnly = !isAdminRole(state.profile && state.profile.role);
  const root = el('div', { class: 'flex flex-col gap-4' },
    readOnly ? el('div', { class: 'rounded-lg px-3 py-2 text-[12px]', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } }, 'View only \u2014 only an admin can change permissions.') : null,
    el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-center justify-between gap-3 flex-wrap' },
        el('div', {},
          el('h2', { class: 'text-lg font-bold' }, 'Permissions')),   // the sentence under it is gone (per Isaac, Dec 9)
        anyChanged ? el('button', { class: 'text-[11px] font-semibold', style: { color: 'var(--accent)' }, onclick: () => {
          if (!confirm('Reset every permission for every user type to the defaults?')) return;
          state._compExtras.perms = {}; state._compExtras.permScopes = {};
          saveIndicatorState(); logActivity('config_change', { detail: 'Permissions: all reset to defaults' }); mountApp();
        } }, 'Reset all to defaults') : el('span', { class: 'text-[11px] text-muted-' }, 'defaults')),
      el('div', { class: 'mt-2' },
        ...SECTIONS.flatMap(sectionRows),
        // Anything not placed under a tab above still shows, so a new permission can never go missing from this page.
        ...PERM_DEFS.filter(d => !SECTIONS.some(S => S.parent === d.id || (S.also || []).includes(d.id) || S.kids.includes(d))).map(d => permRow(d)),
        (() => { const r0 = row(el('span', { class: 'inline-flex items-center', style: { cursor: 'pointer' }, onclick: () => { openSet.reach = !openSet.reach; mountApp(); } }, chev('reach', true), 'Reach'), el('span', {})); r0.setAttribute('data-perm-section', 'reach'); return r0; })(),
        ...(openSet.reach ? PERM_SCOPE_DEFS.map(reachRow).map(r => { r.style.paddingLeft = '26px'; return r; }) : []))));
  if (readOnly) root.querySelectorAll('input, button, select').forEach(x => { x.disabled = true; x.style.cursor = 'default'; });
  return root;
}

// ──────────────────────────────────────────────────────────────────────────
function viewAdmin() {
  // Partners / team leads land on Goals (per Isaac, Sep 23) — it's the section they own.
  if (!state.adminSection) state.adminSection = (state.profile && !isAdminRole(state.profile.role) && isPartnerRole(state.profile.role)) ? 'goals' : 'users';

  // One flat list, alphabetical (per Isaac, Sep 2026). Sources now lives
  // inside Configurations; the old 'sources' section key still resolves.
  if (state.adminSection === 'sources') state.adminSection = 'config';
  if (state.adminSection === 'uploads') state.adminSection = 'data';   // Admin section retired (per Isaac, Sep 23) — Data integrity lives under Data sources
  // Non-admins reach this page only through Settings → Permissions, and see
  // only the sections they were granted (Permissions / Admin never).
  const _allowed = (k) => canOpenAdminSection(k);
  // Settings IA (settings audit, Sep 30): grouped by how an admin thinks
  // about the business, not by code module. Section keys are unchanged so
  // saved links / permissions keep working.
  const _groupsAll = [
    { label: 'People & access', items: [
      ['users',     'Users',                'Logins, roles, rep links'],
      ['teams',     'Teams',                'Rosters, tiers, colors'],
      ['perms',     'Permissions',          'What each role can see and do'],
      ['calendar',  'Calendar',             'Team schedules and who works when'],   // per Isaac, Oct 13
    ] },
    { label: 'Pay & goals', items: [
      ['pricing',   'Commissions & payroll', 'Rates by rep type · when sales pay and lock'],
      ['goals',     'Goals',                'Company and rep targets'],
      ['scorecards', 'Scorecards',          'Templates: metrics, weights, attendance penalties'],   // moved off the Scorecards tab (per Isaac, Dec 3)
      ['comps',     'Competitions',         'Schedule and calendar'],
      ['riddcoin',  'RIDDCOIN Wallet',      'Balances, add / subtract, history'],
    ] },
    { label: 'Rules', items: [
      ['config',    'Configurations',       'Book, churn, services, cancel reasons, Indicators'],
      ['marketing', 'Marketing & lead sources', 'Sources, paid channels, ad accounts, GoHighLevel, targets'],
    ] },
    { label: 'System', items: [
      ['slack',     'Notifications',        'Slack & the daily indicators DM'],
      ['data',      'Connections',          'FieldRoutes, data health, setup'],
      ['usage',     'Usage',                'Who uses the app'],
    ] },
  ];
  const groups = _groupsAll.map(g => ({ label: g.label, items: g.items.filter(([k]) => _allowed(k)) })).filter(g => g.items.length);
  if (!_allowed(state.adminSection)) { const first = groups[0] && groups[0].items[0]; state.adminSection = first ? first[0] : 'users'; }

  const navBtn = ([k, label, icon]) => el('button', {
    class: 'flex items-center gap-3 px-2.5 py-1.5 rounded-lg text-[12px] font-medium transition text-left w-full',
    style: state.adminSection === k
      ? { background: 'var(--bg-subtle)', color: 'var(--text)', fontWeight: '600' }
      : { color: 'var(--text-muted)' },
    onmouseenter: (e) => { if (state.adminSection !== k) e.currentTarget.style.background = 'var(--bg-subtle)'; },
    onmouseleave: (e) => { if (state.adminSection !== k) e.currentTarget.style.background = 'transparent'; },
    onclick: () => { state.adminSection = k; mountApp(); },
  }, el('span', { class: 'flex flex-col min-w-0' }, el('span', {}, label),
    icon ? el('span', { class: 'text-[10px] font-normal truncate', style: { color: 'var(--text-subtle)' } }, icon) : null));

  // Desktop keeps the 220px sidebar; phones swap it for a compact section
  // dropdown + Sign out row so the content gets the full width (the sidebar
  // was eating half the screen and truncating every panel).
  const sidebar = el('aside', { class: 'hidden sm:flex rounded-2xl p-2 flex-col gap-1 shrink-0', style: { background: 'var(--card)', border: '1px solid var(--border)', width: '220px' } },
    ...groups.flatMap((g, gi) => [
      el('div', { class: 'px-3 py-2 text-[10px] uppercase tracking-widest font-semibold' + (gi > 0 ? ' mt-2' : ''), style: { color: 'var(--text-subtle)' } }, g.label),
      ...g.items.map(navBtn),
    ]),
    // Sign out — moved from the nav menu; bottom of the Settings sidebar.
    el('div', { class: 'mt-2 pt-2 border-t', style: { borderColor: 'var(--border)' } },
      el('button', {
        class: 'flex items-center gap-3 px-2.5 py-1 rounded-lg text-[11px] font-medium transition text-left w-full',
        style: { color: '#DC2626' },
        onmouseenter: (e) => { e.currentTarget.style.background = 'var(--bg-subtle)'; },
        onmouseleave: (e) => { e.currentTarget.style.background = 'transparent'; },
        onclick: async () => {
          if (typeof DEMO !== 'undefined' && DEMO) { location.href = location.pathname; return; }
          await supabase.auth.signOut();
        },
      }, 'Sign out')),
  );

  const sectionRenderers = {
    goals:   adminGoals,
    users:   adminReps,
    teams:   adminTeams,
    config:  () => adminConfigurations('reporting'),
    marketing: () => adminConfigurations('marketing'),
    perms:   adminPermissions,
    slack:   adminSlack,
    comps:   adminCompetitionSchedule,
    scorecards: adminScorecardTemplates,
    riddcoin: adminRiddcoin,
    calendar: () => (typeof calendarCanManage === 'function' && calendarCanManage(state.profile && state.profile.role)) ? viewCalendarSettings({ embedded: true }) : el('div', { class: 'card p-6 text-sm text-muted-' }, 'Calendar settings are for team leads and admins.'),
    usage:   adminUsage,
    data:    adminDataSources,
    pricing: () => { const auto = adminConfigurations('autolog');   // always built: it loads the Pay automation settings the rulebook boxes read
      const open = !!state._payAutoOpen;
      return el('div', { class: 'flex flex-col gap-4', style: { maxWidth: '880px' } }, adminCommissions(),
        // Folded shut by default (per Isaac, Dec 15 2026: trim the page).
        el('button', { class: 'text-left text-[11px] font-bold uppercase tracking-widest', style: { color: 'var(--text-subtle)', minHeight: '40px' }, onclick: () => { state._payAutoOpen = !open; mountApp(); } }, (open ? '\u25be ' : '\u25b8 ') + 'Pay automation'),
        open ? auto : null); },   // rates + pay automation in ONE place; one left-aligned column so controls sit near their labels (per Isaac, Nov 3)
  };
  const view = _allowed(state.adminSection) ? (sectionRenderers[state.adminSection] || adminReps) : (() => el('div', { class: 'card p-6 text-sm text-muted-' }, 'Nothing here for your role yet \u2014 ask an admin to grant a Settings page in Permissions.'));
  const body = el('div', { class: 'flex-1 min-w-0' }, view());

  const mobileNav = el('div', { class: 'sm:hidden flex items-center gap-2' },
    el('select', {
      class: 'flex-1 rounded-xl px-3 text-[13px] font-semibold cursor-pointer',
      style: { minHeight: '44px' },
      onchange: (e) => { state.adminSection = e.target.value; mountApp(); },
    },
      ...groups.map(g => el('optgroup', { label: g.label },
        ...g.items.map(([k, label]) => {
          const o = el('option', { value: k }, label);
          if (state.adminSection === k) o.selected = true;
          return o;
        }))),
    ),
    el('button', {
      class: 'rounded-xl px-3 text-[12px] font-semibold border shrink-0',
      style: { color: '#DC2626', borderColor: 'var(--border-2)', minHeight: '44px' },
      onclick: async () => {
        if (typeof DEMO !== 'undefined' && DEMO) { location.href = location.pathname; return; }
        await supabase.auth.signOut();
      },
    }, 'Sign out'),
  );

  return el('div', { class: 'flex flex-col sm:flex-row gap-4 w-full' }, mobileNav, sidebar, body);
}

// ═══ Settings ▸ Data Hygiene — the anomaly hunts that used to live in
// one-off spreadsheets, permanent. Each check names the CRM fix; every
// list exports for whoever cleans it up. Runs on the live snapshot.
function adminDataHygiene() {
  if (!isAdminRole(state.profile?.role)) return emptyCard('Admins only.');
  // Lazy-load the snapshot rows (same pattern as Configurations).
  const activeId = state.reportingActiveUploadId;
  if (activeId && state.reportingSubscriptionsLoadedFor !== activeId
      && typeof loadReportingSubscriptions === 'function' && !state._hygRowsLoading) {
    state._hygRowsLoading = true;
    loadReportingSubscriptions(activeId).then(rows => {
      state._hygRowsLoading = false;
      if (state.reportingActiveUploadId !== activeId || rows == null) return;
      state.reportingSubscriptions = rows;
      state.reportingSubscriptionsLoadedFor = activeId;
      if (state.view === 'admin' && state.adminSection === 'hygiene') mountApp();
    }).catch(() => { state._hygRowsLoading = false; });
  }
  if (!(state.reportingSubscriptions || []).length) {
    return emptyCard(state._hygRowsLoading ? 'Loading the snapshot…' : 'No snapshot loaded yet.');
  }
  const { all, isRecurring, isActive } = reportingFilters();
  const _iso = (v) => String(v || '').slice(0, 10);
  const BASE_COLS = ['Customer ID', 'Customer', 'Phone', 'Office', 'Subscription', 'Status', 'Initial Service', 'Date Canceled', 'Cancel Reason', 'ARV', 'Agreement Length'];
  const baseRow = (r) => [r.customer_id, _custDisplayName(r), r.phone || '', r.office_name, r.subscription, r.subscription_status, _iso(r.initial_service), _iso(r.subscription_date_canceled), reportingCancelReasonOf(r), Math.round(Number(r.annual_recurring_value) || 0), r.agreement_length];

  const checks = [];
  // 1. Cancel dated BEFORE the initial service — impossible timeline.
  checks.push({
    id: 'timewarp', icon: '⏱', title: 'Cancelled before initial service',
    fix: 'Impossible dates — someone backdated a cancel or the initial-service date is wrong. Correct the dates in FieldRoutes.',
    rows: all.filter(r => r.subscription_date_canceled && r.initial_service && _iso(r.subscription_date_canceled) < _iso(r.initial_service)),
    sev: 'high',
  });
  // 2. Cancels with no usable reason.
  checks.push({
    id: 'noreason', icon: '❓', title: 'Cancels with blank / Unspecified reason',
    fix: 'Unexplainable churn — make the cancellation reason mandatory in FieldRoutes and backfill these.',
    rows: all.filter(r => r.subscription_date_canceled && /^(unspecified)?$/i.test(reportingCancelReasonOf(r).trim())),
    sev: 'med',
  });
  // 2b + 2c. Cancel Hygiene (moved from the Retention tab, per Isaac):
  // RORs hiding under other reason codes, and 3-day-ROR-coded cancels whose
  // dates say otherwise. Recode the reason (or fix the dates) in FieldRoutes.
  const _quickCxl = (r) => { if (!r.sold_date || !r.subscription_date_canceled) return false; const d = (new Date(r.subscription_date_canceled) - new Date(r.sold_date)) / 86400000; return d >= 0 && d <= crmRorWindowDays(); };
  const _rorReason = (r) => crmVocab().reasons.ror ? crmReasonIs('ror', reportingCancelReasonOf(r)) : /^3\s*day\s*ror$/i.test(reportingCancelReasonOf(r));
  const _salesRepSold = (r) => { const t = String(r.sold_by_type || '').trim(); return !t || crmSellerIs('sales_rep', t); };
  const _cxlOnly = (r) => r.subscription_date_canceled && !/active/i.test(String(r.subscription_status || ''));
  checks.push({
    id: 'miscodedror', icon: '\ud83d\udd01', title: 'ROR hiding under another reason',
    fix: 'Sales-rep sale cancelled within 3 days of sold but coded as something else \u2014 recode the reason to 3 Day ROR in FieldRoutes.',
    rows: all.filter(r => _cxlOnly(r) && String(r.subscription_cancellation_reason || '').trim() && _salesRepSold(r) && _quickCxl(r) && !_rorReason(r)),
    sev: 'med',
  });
  checks.push({
    id: 'rorlate', icon: '\ud83d\udcc5', title: 'Coded 3 Day ROR but cancelled late',
    fix: 'Reason says 3 Day ROR but the cancel is more than 3 days after the sale \u2014 either the reason or the dates are wrong in FieldRoutes.',
    rows: all.filter(r => _cxlOnly(r) && _rorReason(r) && !_quickCxl(r)),
    sev: 'med',
  });
  // 3. Active recurring subs carrying $0 ARV.
  checks.push({
    id: 'zeroarv', icon: '💤', title: 'Active recurring subs with $0 ARV',
    fix: 'A recurring service billing nothing — frozen billing, a bad price, or a sub that should be one-time / closed.',
    rows: all.filter(r => isActive(r) && isRecurring(r) && (Number(r.annual_recurring_value) || 0) <= 0),
    sev: 'med',
  });
  // 4. Nonstandard agreement lengths on recurring subs.
  checks.push({
    id: 'oddterm', icon: '📄', title: 'Nonstandard agreement length (not 12 / 18 / 24)',
    fix: 'Legacy or fat-fingered terms (0, 6, 13, 36…). They pollute term analytics — the products are 12/18/24.',
    rows: all.filter(r => { const m = Number(r.agreement_length) || 0; return isRecurring(r) && isActive(r) && ![12, 18, 24].includes(m); }),
    sev: 'low',
  });
  // 5. Duplicate ACTIVE subs — same customer, same service, twice.
  checks.push({
    id: 'dupes', icon: '👯', title: 'Duplicate active subscriptions',
    fix: 'Same customer, same service type, active twice — usually a re-sign that never closed the old sub. Merge/close in FieldRoutes.',
    rows: (() => {
      const seen = new Map(), dupes = [];
      all.forEach(r => {
        if (!isActive(r) || !r.customer_id) return;
        const k = r.customer_id + '|' + String(r.subscription || '').toLowerCase();
        if (seen.has(k)) { if (seen.get(k) !== 'flagged') { dupes.push(seen.get(k)); seen.set(k, 'flagged'); } dupes.push(r); }
        else seen.set(k, r);
      });
      return dupes;
    })(),
    sev: 'med',
  });
  // 6. Cancel-reason spelling variants (same reason, different strings).
  const variantRows = (() => {
    const byNorm = new Map();
    all.forEach(r => {
      if (!r.subscription_date_canceled) return;
      const raw = String(r.subscription_cancellation_reason || '').trim();
      if (!raw) return;
      const k = _normCancelReason(raw);
      let g = byNorm.get(k); if (!g) { g = new Map(); byNorm.set(k, g); }
      g.set(raw, (g.get(raw) || 0) + 1);
    });
    const out = [];
    byNorm.forEach((g, k) => { if (g.size > 1) out.push({ norm: k, variants: [...g.entries()] }); });
    return out;
  })();
  checks.push({
    id: 'variants', icon: '🔤', title: 'Cancel-reason spelling variants',
    fix: 'The same reason spelled multiple ways in the CRM pick-list (trailing spaces, punctuation). The app normalizes them, but cleaning the source list stops the drift.',
    rows: [], custom: variantRows,
    sev: 'low',
  });

  const SEV = { high: '#DC2626', med: '#A9441F', low: '#7C857A' };
  const total = checks.reduce((a, c) => a + (c.custom ? c.custom.length : c.rows.length), 0);
  return el('div', { class: 'flex flex-col gap-4' },
    el('div', { class: 'card p-4' },
      el('h2', { class: 'text-lg font-bold' }, '🧹 Data Hygiene'),
      el('p', { class: 'text-xs mt-0.5', style: { color: 'var(--text-muted)' } },
        'The anomaly hunts, made permanent — every check runs on the live snapshot each time you open this page. Each card names the fix in FieldRoutes; exports go to whoever cleans it up. Goal: every count reads 0.'),
      el('div', { class: 'text-sm font-black tabular-nums mt-1.5', style: { color: total > 0 ? '#A9441F' : '#DF643A' } },
        total > 0 ? total.toLocaleString() + ' rows need attention across ' + checks.filter(c => (c.custom ? c.custom.length : c.rows.length) > 0).length + ' checks' : '✓ All clean')),
    ...checks.map(c => {
      const n = c.custom ? c.custom.length : c.rows.length;
      const isOpen = state._hygOpen === c.id;
      return el('div', { class: 'card p-4' + (n > 0 && !c.custom ? ' cursor-pointer' : ''), onclick: (n > 0 && !c.custom) ? () => { state._hygOpen = isOpen ? null : c.id; mountApp(); } : undefined },
        el('div', { class: 'flex items-start justify-between gap-3 flex-wrap' },
          el('div', { class: 'min-w-0' },
            el('div', { class: 'flex items-center gap-2' },
              el('span', {}, c.icon),
              el('h3', { class: 'text-base font-bold' }, c.title),
              el('span', { class: 'text-sm font-black tabular-nums px-2 py-0.5 rounded-full', style: { background: n > 0 ? SEV[c.sev] + '18' : 'rgba(223,100,58,.14)', color: n > 0 ? SEV[c.sev] : '#DF643A' } }, n.toLocaleString()),
              (n > 0 && !c.custom) ? el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, isOpen ? '▴ close' : '▾ view rows') : null),
            el('p', { class: 'text-[11px] mt-1', style: { color: 'var(--text-muted)' } }, c.fix))),
        // Inline row table (per Isaac — no exports, just look through them).
        (isOpen && !c.custom && n > 0) ? el('div', { class: 'mt-3 overflow-x-auto', style: { maxHeight: '380px', overflowY: 'auto' }, onclick: (e) => e.stopPropagation() },
          el('table', { class: 'w-full text-[11px] tabular-nums' },
            el('thead', { class: 'text-[9px] uppercase tracking-wider sticky top-0', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } },
              el('tr', {}, ...BASE_COLS.map(h => el('th', { class: 'text-left px-2 py-1.5 font-semibold whitespace-nowrap' }, h)))),
            el('tbody', {},
              ...c.rows.slice(0, 400).map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
                ...baseRow(r).map((v, i) => el('td', { class: 'px-2 py-1.5' + (i === 1 ? ' font-semibold' : '') + ' whitespace-nowrap' }, String(v ?? ''))))),
              c.rows.length > 400 ? el('tr', {}, el('td', { class: 'px-2 py-2 text-center italic', colspan: BASE_COLS.length, style: { color: 'var(--text-subtle)' } }, 'Showing 400 of ' + c.rows.length.toLocaleString())) : null))) : null,
        c.custom && c.custom.length > 0 ? el('div', { class: 'mt-2 flex flex-col gap-1' },
          ...c.custom.slice(0, 12).map(v => el('div', { class: 'text-[11px] tabular-nums', style: { color: 'var(--text-muted)' } },
            v.variants.map(([raw, cnt]) => '"' + raw + '" ×' + cnt).join('  ·  ')))) : null);
    }));
}

// Settings ▸ Teams — the Manage Teams roster (teams, branches, tier, active)
// embedded as a tab. Same UI as the modal launched from the Audit view; both
// share manageTeamsPanel(). Editing here writes through to the same per-year
// team map and tier map the Users tab reads.
function adminTeams() {
  if (!isAdminRole(state.profile?.role)) return emptyCard('Admins only.');
  return el('div', { class: 'flex flex-col gap-3' }, manageTeamsPanel({ embedded: true }));
}

// Global Configurations — service lifecycle, lead sources, and cancel-reason
// rules. Moved here from the Reporting gear so it's one shared place; these
// rules now drive BOTH Reporting and the Indicators tab.
function adminConfigurations(part) {
  part = part || 'reporting';
  // The config panels show per-row counts (subs per service/source, cancels per
  // reason) sourced from state.reportingSubscriptions. Those rows are lazy-loaded
  // by the Reporting tab — but a user landing straight on Settings → Configurations
  // never trips that load, so every count comes back 0. Trigger the same load here
  // so the counts populate without having to visit Reporting first.
  const activeId = state.reportingActiveUploadId;
  if (activeId && state.reportingSubscriptionsLoadedFor !== activeId
      && typeof loadReportingSubscriptions === 'function') {
    loadReportingSubscriptions(activeId).then(rows => {
      if (state.reportingActiveUploadId !== activeId) return; // snapshot switched mid-flight
      if (rows == null) return;                               // aborted/superseded load
      state.reportingSubscriptions = rows;
      state.reportingSubscriptionsLoadedFor = activeId;
      _refreshRepTypeMap();
      mountApp();
    });
  }

  // ── Rebuilt (per Isaac, Sep 2026): labels + controls only, no prose on the
  // page. Every explanation lives behind the ⓘ. Five cards: Reporting rules,
  // Attrition steps (same 1–9 as the Retention tab), Branch ↔ QuickBooks,
  // Indicators, and the three lists (Service Types / Sources / Cancel
  // reasons) collapsed behind one-line headers.
  const defRow = (term, def) => el('div', { class: 'flex gap-3 text-xs' },
    el('div', { class: 'font-semibold shrink-0', style: { color: 'var(--text)', width: '180px' } }, term),
    el('div', { class: 'text-muted- leading-relaxed' }, def));
  const howItWorks = () => el('div', { class: 'flex flex-col gap-1.5' },
    defRow('Data source', 'A live mirror of FieldRoutes (RevHawk), re-synced hourly during the day — no manual uploads.'),
    defRow('Aging threshold', 'A sub counts as aging / at-risk when its days past due is greater than or equal to this number (default 7).'),
    defRow('Deleted CRM accounts', 'Customer IDs deleted inside FieldRoutes. The warehouse keeps their rows, so they are excluded from every dataset — automatically when the sync flags them.'),
    defRow('Commission Rules', 'The hourly sync (and the 15-minute FieldRoutes live pull) creates one sale per CRM subscription sold by a linked rep (Inside Sales, D2D, Technicians) the moment it exists. Each row shows whether it is commission-eligible — initial appointment on the books, billing on file, signed agreement — and auto-approval waits for the required ones. It then moves Upfront → Pending Backend Lock → Archived / History from the account’s live state. Revenue is frozen at first sight; the Log Sale form is for upsells only. Payroll runs stay the admin’s click.'),
    defRow('Indicators · MY % exclusions', 'Service terms left out of the MY % (multi-year) calculation on Indicators.'),
    defRow('Marketing / IS', 'Counts Office-Staff-sold accounts only; Renewal sources are excluded from new-business pace.'),
  );

  // ── tiny controls ──
  const sw = (on, onToggle) => el('button', { type: 'button', class: 'shrink-0', role: 'switch', 'aria-checked': String(!!on), style: { width: '44px', height: '32px', padding: '6px 4px', background: 'transparent', border: 'none', cursor: 'pointer' }, onclick: onToggle },
    el('span', { style: { display: 'block', position: 'relative', width: '36px', height: '20px', borderRadius: '10px', background: on ? 'var(--accent)' : 'var(--border-2)' } },
      el('span', { style: { position: 'absolute', top: '2px', left: on ? '18px' : '2px', width: '16px', height: '16px', borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.3)', transition: 'left .12s' } })));
  const sub = (t) => el('div', { class: 'text-[10px] uppercase tracking-widest font-bold pt-3 pb-1', style: { color: 'var(--text-subtle)' } }, t);
  // Rows wrap on phones (controls drop under the label instead of pushing
  // off-screen); o.desc is a visible one-liner, o.tip stays a hover detail.
  const row = (label, control, o = {}) => el('div', { class: 'flex items-center justify-between gap-x-3 gap-y-1 py-1.5 border-t flex-wrap', style: { borderColor: 'var(--border)', paddingLeft: o.indent ? '18px' : '0' }, title: o.tip || '' },
    el('div', { class: 'min-w-0', style: { flex: o.stack ? '1 1 100%' : '1 1 200px' } },
      el('div', { class: (o.small ? 'text-xs' : 'text-sm') + ' font-semibold', style: o.muted ? { color: 'var(--text-muted)' } : {} }, label),
      o.desc ? el('div', { class: 'text-[11px]', style: { color: 'var(--text-subtle)', lineHeight: '1.35' } }, o.desc) : null),
    el('div', { class: 'flex items-center gap-2 flex-wrap justify-end', style: o.stack ? { flex: '1 1 100%', justifyContent: 'flex-start', paddingTop: '4px' } : {} }, ...[].concat(control).filter(Boolean)));
  const sel = (value, opts, onChange, w) => el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', minWidth: w || '0' }, onchange: (e) => onChange(e.target.value) },
    ...opts.map(([v, l]) => el('option', { value: v, selected: v === value }, l)));
  const txt = (value, onSave, o = {}) => el('input', { type: 'text', value, placeholder: o.placeholder || '', class: 'rounded-lg border px-2.5 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: o.width || '260px' },
    onchange: (e) => onSave(e.target.value) });
  // Service picker: chips for the selected terms (× removes) + a dropdown of
  // every service in the Service Types list not yet covered. Terms match by
  // substring, so picking a service stores its full name.
  const svcNames = (() => { try { return [...reportingServiceRecurringMap().keys()].sort((a, b) => a.localeCompare(b)); } catch (e) { return []; } })();
  const svcPicker = (terms, onChange) => {
    const cur = terms.map(t => String(t).toLowerCase());
    const covered = (name) => cur.some(t => name.toLowerCase().includes(t));
    return el('div', { class: 'flex items-center gap-1.5 flex-wrap', style: { justifyContent: 'flex-start' } },
      ...terms.map(t => el('span', { class: 'inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full', style: { background: 'rgba(223,100,58,.10)', color: 'var(--text)' } }, t,
        el('button', { class: 'text-[13px] leading-none', 'aria-label': 'Remove ' + t, style: { color: 'var(--text-muted)', minWidth: '28px', minHeight: '28px', margin: '-6px -8px -6px 0' }, onclick: () => onChange(terms.filter(x => x !== t)) }, '×'))),
      // Type to find a service (per Isaac, Nov 9 — the 260-option dropdown was the jumble); Enter or pick from the list adds it.
      (() => { const id = 'svc-dl-' + Math.random().toString(36).slice(2, 8); const opts = svcNames.filter(nm => !covered(nm));
        const inp = el('input', { type: 'text', list: id, placeholder: '+ add service…', class: 'rounded-lg border px-2 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '170px' },
          onchange: (e) => { const v = String(e.target.value || '').trim(); if (!v) return; const hit = opts.find(nm => nm.toLowerCase() === v.toLowerCase()) || v; onChange([...terms, hit.toLowerCase()]); e.target.value = ''; },
          onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.dispatchEvent(new Event('change')); } } });
        return el('span', { class: 'inline-flex' }, inp, el('datalist', { id }, ...opts.map(nm => el('option', { value: nm })))); })());
  };
  const num = (value, onSave) => el('input', { type: 'number', min: '0', value: String(value), class: 'rounded-lg border px-2 py-1 text-[11px] tabular-nums', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '64px', textAlign: 'right' }, onchange: (e) => onSave(e.target.value) });
  const pill = (t, color) => el('span', { class: 'text-[10px] font-semibold px-2 py-0.5 rounded-full', style: color ? { background: color + '18', color } : { background: 'var(--card-2)', color: 'var(--text-muted)' } }, t);
  const lbtn = (t, onclick, primary) => el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold transition hover:brightness-95', style: primary ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { border: '1px solid var(--border-2)', color: 'var(--text)' }, onclick }, t);
  // card(title, right, ...body) — `right` may be { sub, right } for a one-line
  // "what this affects" subtitle under the title (Configurations cleanup, Oct 16).
  const card = (title, right, ...body) => {
    const o = (right && right.sub !== undefined && !(right instanceof Node)) ? right : { right };
    return el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-start justify-between gap-3 mb-1' },
        el('div', {}, el('div', { class: 'text-sm font-bold' }, title),
          o.sub ? el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, o.sub) : null),
        o.right || null),
      ...body);
  };
  const splitList = (s) => [...new Set(String(s || '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean))];
  const n = (v) => Number(v || 0).toLocaleString();

  // ── 1. Reporting rules ──
  const orphans = orphanSubRows();
  const orphanCust = new Set(orphans.map(r => String(r.customer_id || ''))).size;
  const autoOrph = reportingAutoExcludeOrphans();
  const delIds = state.indicatorDeletedCustIds || [];
  const crmDelN = (state._crmDeletedIdsRaw || state._crmDeletedIds || []).length;
  const useScan = reportingUseCrmDeletedScan();
  const crmMeta = state._crmDeletedMeta;
  // Nested option under the row above (per Isaac): indented behind a guide
  // line with a ↳ marker, smaller + lighter than a top-level rule.
  const sub2 = (label, control, o = {}) => el('div', { class: 'flex items-center justify-between gap-x-3 gap-y-1 py-1.5 flex-wrap', style: { marginLeft: '10px', paddingLeft: '14px', borderLeft: '2px solid var(--border-2)' }, title: o.tip || '' },
    el('div', { style: { flex: '1 1 200px', minWidth: '0' } },
      el('div', { class: 'text-xs font-semibold' }, label),
      o.desc ? el('div', { class: 'text-[11px]', style: { color: 'var(--text-subtle)', lineHeight: '1.35' } }, o.desc) : null),
    el('div', { class: 'flex items-center gap-2 flex-wrap justify-end' }, ...[].concat(control).filter(Boolean)));
  // Customer book (Configurations cleanup, Oct 16): same controls, plain-English
  // labels; the deleted-account rules read as one rule plus two refinements.
  const _stalePend = (state._stalePendingCustIds || []).length;
  const _scanDate = crmMeta && crmMeta.scanned_at ? new Date(crmMeta.scanned_at).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '';
  const reportingRules = card('Customer book & churn', { sub: 'How the active book, churn and retention are counted on Reporting, Retention and the dashboards.' },
    row('Reinstatement grace', [num(reportingReinstateGraceDays(), (v) => { setReportingReinstateGraceDays(v); mountApp(); }), el('span', { class: 'text-[11px] text-muted-' }, 'days')],
      { desc: 'Reactivated within this many days = never churned.', tip: 'A cancelled account that is active again within this many days is treated as retained. Reactivated later than this, the cancel stands as churn (revenue was missed) and the reactivation counts as a win-back. Needs the reactivation date from the CRM feed; until it arrives, an active account with an old cancel date is treated as reinstated in time.' }),
    row('At-risk after', [num(reportingAgingDays(), (v) => { setReportingAgingDays(v); mountApp(); }), el('span', { class: 'text-[11px] text-muted-' }, 'days past due')],
      { desc: 'Past due this long = at-risk.', tip: 'A sub counts as aging / at-risk when its days past due is greater than or equal to this number.' }),
    sub('Deleted accounts'),
    row('Leave out accounts deleted in FieldRoutes', sw(autoOrph, () => { setReportingAutoExcludeOrphans(!autoOrph); mountApp(); }),
      { desc: el('span', {}, orphans.length
          ? [n(orphanCust) + ' customer' + (orphanCust === 1 ? '' : 's') + ' with no FieldRoutes record · ',
             el('button', { class: 'font-semibold underline', style: { color: 'var(--accent)' }, onclick: () => openReportingDrillModal({ chartTitle: 'Subscriptions with no FieldRoutes customer record', sliceLabel: n(orphans.length) + ' subscriptions · deleted in the CRM', rows: orphans, formatValue: fmt.usd0 }) }, 'View them'),
             '']
          : 'None right now.') }),
    sub2('Treat never-started signups as deleted', [reportingExclStalePending() ? num(reportingStalePendingDays(), (v) => { setReportingStalePendingDays(v); mountApp(); }) : null, reportingExclStalePending() ? el('span', { class: 'text-[11px] text-muted-' }, 'days') : null, sw(reportingExclStalePending(), () => { setReportingExclStalePending(!reportingExclStalePending()); mountApp(); })],
      { desc: n(_stalePend) + ' customer' + (_stalePend === 1 ? '' : 's') + ' right now — active, never serviced, initial appointment ' + reportingStalePendingDays() + ' days past.',
        tip: 'Accounts deleted in FieldRoutes right after signup stay Active + Pending in the mirror forever. Customers whose every subscription is active, never serviced, and whose initial appointment passed this many days ago (or has no appointment and was sold 14+ days ago) are treated as deleted and left out of every report.' }));
  // Off by default and known to over-flag — lives under Advanced (per Isaac, Nov 9).
  const nightlyCheck = card('Nightly FieldRoutes deleted-customer check', { sub: 'Off by default — it flagged live customers in September. On = customers the nightly check can’t find are removed app-wide.' },
    sub2('Use the nightly check', [isAdminRole(state.profile?.role) ? (() => { const btn = el('button', { class: 'rounded-lg border px-2 py-0.5 text-[11px] font-bold transition hover:brightness-95', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, title: 'Ask FieldRoutes which customer ids still exist (about two minutes), then reload',
        onclick: async (e) => { e.stopPropagation(); btn.disabled = true; btn.textContent = 'Starting\u2026';
          try { const h = await _apiAuthHeaders({ 'Content-Type': 'application/json' }); const r = await fetch('/api/crm-deleted-scan-now', { method: 'POST', headers: h }); const j = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); toast(j.message || 'FieldRoutes check started', 'success'); btn.textContent = 'Running \u2014 reload in ~2 min';
          } catch (err) { toast('Could not start the check: ' + (err && err.message || err), 'error'); btn.disabled = false; btn.textContent = '\u21bb Run check now'; } } }, '\u21bb Run check now'); return btn; })() : null, sw(useScan, () => { setReportingUseCrmDeletedScan(!useScan); mountApp(); })],
      { desc: (crmDelN ? n(crmDelN) + ' customer IDs the check couldn’t find' + (_scanDate ? ' (' + _scanDate + ')' : '') : 'The check hasn’t run yet') + '. Off by default — it flagged live customers in September.',
        tip: 'Off by default. When on, customers the nightly FieldRoutes check could not find are removed app-wide (leaderboard, reporting, retention). Turned off Sep 29 after the check flagged 2,355 live customers.' }),
  );

  // (Attrition steps card retired Sep 23 per Isaac — the Retention tab's own
  // switches are the place to reason about the retention book.)

  // ── Auto-log from FieldRoutes (app_settings.autolog) ──
  if (state._autolog === undefined) {
    state._autolog = null;
    supabase.from('app_settings').select('value, updated_at').eq('key', 'autolog').maybeSingle().then(({ data }) => {
      (state._settingsSeen = state._settingsSeen || {}).autolog = (data && data.updated_at) || null;
      state._autolog = Object.assign({ enabled: false, start: '2026-01-01', types: ['Office Staff', 'Sales Rep', 'Technician'], auto_approve: true, lock_days: 90, lock_min_services: 2 }, (data && data.value) || {});
      mountApp();
    });
  }
  const AL = state._autolog;
  const saveAL = async (patch) => {
    Object.assign(AL, patch);
    if ('audit_fail_flag' in patch && typeof _setAdminRule === 'function') _setAdminRule('auditFailFlag', patch.audit_fail_flag);   // Audit % / comps read the same flag
    // Compare-and-swap (per Sep 30 audit): if another admin saved Pay
    // automation since this page loaded, re-read theirs, re-apply ONLY this
    // edit on top, and save again — nobody's change is silently lost.
    let r = await saveAppSettingCas('autolog', AL);
    if (r.conflict) {
      const { data } = await supabase.from('app_settings').select('value, updated_at').eq('key', 'autolog').maybeSingle();
      state._autolog = Object.assign({}, (data && data.value) || {}, patch);
      (state._settingsSeen = state._settingsSeen || {}).autolog = (data && data.updated_at) || null;
      r = await saveAppSettingCas('autolog', state._autolog);
    }
    state._autologCache = state._autolog;
    if (!r.ok) toast('Could not save: ' + ((r.error && r.error.message) || 'another admin is editing — reload and retry'), 'error'); else { logActivity('config_change', { detail: 'Auto-log: ' + JSON.stringify(patch) }); toast('Saved — applies on the next sync', 'success'); }
    mountApp();
  };
  const TYPE_LABELS = [['Office Staff', 'Inside Sales'], ['Sales Rep', 'D2D'], ['Technician', 'Technicians']];
  const autolog = card('Pay automation · when a sale is created, approved and locked', AL ? pill(AL.enabled ? 'on · every sync' : 'off') : pill('loading…'),
    ...(!AL ? [] : [
      sub('What gets logged'),
      row('Create sales from CRM subscriptions', sw(!!AL.enabled, () => saveAL({ enabled: !AL.enabled })), { desc: 'Every sync turns new FieldRoutes subscriptions sold by linked reps into sales.', tip: 'Every sync creates one sale per FieldRoutes subscription — recurring plans AND one-time services — sold by a linked rep, with the revenue frozen at first sight. Off = reps log by hand.' }),
      row('Rep types', el('div', { class: 'flex items-center gap-3', title: 'Untick a type and the sync stops creating sales (and pay) for those reps from the next run on; sales already logged stay.' }, ...TYPE_LABELS.map(([k, l]) => {
        const on = (AL.types || []).includes(k);
        return el('label', { class: 'inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer' },
          el('input', { type: 'checkbox', checked: on, onchange: () => saveAL({ types: on ? (AL.types || []).filter(x => x !== k) : [...(AL.types || []), k] }) }), l);
      })), { indent: true, small: true }),
      row('Effective date', el('input', { type: 'date', value: String(AL.start || '').slice(0, 10), class: 'rounded-lg border px-2 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => { if (e.target.value) saveAL({ start: e.target.value }); } }), { indent: true, small: true, tip: 'Subscriptions sold on or after this date are logged, ongoing, until the switch above is turned off. Earlier ones are never backfilled.' }),
      sub('Upfront Commission Approval'),
      // One row per rep type (per Isaac, Sep 23): each type has its own guard
      // rails before a sale auto-approves for upfront pay. Stored as
      // AL.approval[office|d2d|tech] = { appt, autopay, signed }; the old
      // company-wide require_* flags are the fallback for anything unset.
      (() => {
        const AP = AL.approval || {};
        const ruleOf = (k, f) => { const a = AP[k] || {}; if (a[f] != null) return !!a[f]; return f === 'appt' ? AL.require_appt !== false : f === 'autopay' ? AL.require_billing !== false : AL.require_signed !== false; };
        const setRule = (k, f, v) => saveAL({ approval: Object.assign({}, AP, { [k]: Object.assign({ appt: ruleOf(k, 'appt'), autopay: ruleOf(k, 'autopay'), signed: ruleOf(k, 'signed') }, AP[k] || {}, { [f]: v }) }) });
        const RULES = [
          ['appt',    'Initial appointment scheduled OR completed', 'The subscription\u2019s initial appointment is Pending or Completed in FieldRoutes.'],
          ['autopay', 'Autopay on file',                            'Customer has autopay (card or ACH) on file in FieldRoutes.'],
          ['signed',  'Signed agreement',                           'A completed e-sign agreement on the subscription or the customer (one-time services exempt).'],
        ];
        const TYPES = [['office', 'Inside Sales'], ['d2d', 'D2D'], ['tech', 'Technicians']];
        const th = (t, cls) => el('th', { class: (cls || 'text-left') + ' px-2 py-1.5 text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, t);
        return el('div', { class: 'rounded-lg border mb-2 overflow-x-auto', style: { borderColor: 'var(--border)' } },
          el('table', { class: 'text-xs', style: { width: '100%', borderCollapse: 'collapse' } },
            el('thead', {}, el('tr', { style: { background: 'var(--card-2)' } }, th('Auto-approval requires'), ...TYPES.map(([, l]) => th(l, 'text-center')))),
            el('tbody', {}, ...RULES.map(([f, label, tip]) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' }, title: tip },
              el('td', { class: 'px-2 py-1.5 font-semibold' }, label),
              ...TYPES.map(([k]) => el('td', { class: 'px-2 py-1.5 text-center' }, sw(ruleOf(k, f), () => setRule(k, f, !ruleOf(k, f))))))))));
      })(),
      sub('FieldRoutes audit flags'),
      row('Passed Audit % tier counts accounts flagged', txt(AL.upfront_flag == null ? 'Passed Audit' : AL.upfront_flag, (v) => saveAL({ upfront_flag: String(v || '').trim() }), { placeholder: 'FieldRoutes customer flag', width: '180px' }), { tip: 'The FieldRoutes customer flag that marks an account as passed the office audit (signed agreement, autopay on file, charged upfront). Accounts carrying it count toward the Passed Audit % on the Pay tab (70%+ pays 100% of upfront commission; 50–69.9% 95%; 35–49.9% 90%; under 35% 85%). Re-checked every sync, so a flag added later still counts.' }),
      row('Failed-audit flag holds auto-approval', txt(AL.audit_fail_flag == null ? 'Failed Audit' : AL.audit_fail_flag, (v) => saveAL({ audit_fail_flag: String(v || '').trim() }), { placeholder: 'FieldRoutes customer flag', width: '180px' }), { indent: true, small: true, tip: 'Accounts carrying this flag stay in Upfront Sales for manual review instead of auto-approving. Clear the flag (or re-flag Passed) in FieldRoutes and the next sync continues the automated upfront-pay flow. Blank = no hold.' }),
      sub('Upsells'),
      row('Upsells', el('span', { class: 'text-[11px] font-semibold' }, 'Automatic \u2014 add-on ticket items in FieldRoutes'), { tip: 'Every add-on sold as a ticket item in FieldRoutes (Invoices \u2192 Add Ticket Item) becomes an upsell sale for the rep it is assigned to (or the person who added it). No manual logging (per Isaac).' }),
      addonItemsTable(AL, saveAL, sw, pill),
      // Add-on commission by rep type (per Isaac, Oct 6). Base plans keep each type's normal structure.
      ...(() => { const R = addonPayRules(); const pctIn = (k, tip) => txt(String(R[k]), (v) => { const n = parseFloat(String(v).replace(/[^0-9.]/g, '')); if (!isNaN(n)) { setAddonPayRules({ [k]: n }); logActivity('config_change', { detail: 'Add-on pay ' + k + ': ' + n + '%' }); toast('Saved', 'success'); mountApp(); } }, { placeholder: '%', width: '70px' });
        return [
          row('Add-on pay \u2014 Inside Sales', pctIn('office_rate'), { desc: '% of the add-on\u2019s value, paid upfront only. No backend, no close-rate bonus.', indent: true }),
          row('Add-on pay \u2014 D2D Sales', pctIn('d2d_share'), { desc: '% OF the rep\u2019s own commission rate (50 = half their normal rate).', indent: true }),
          row('Add-on pay \u2014 Technicians', pctIn('tech_rate'), { desc: '% of the add-on\u2019s value.', indent: true }),
          row('Add-on locks after', txt(String(R.lock_invoices), (v) => { const n = parseInt(String(v).replace(/[^0-9]/g, ''), 10); if (n > 0) { setAddonPayRules({ lock_invoices: n }); logActivity('config_change', { detail: 'Add-on lock: ' + n + ' paid invoices' }); toast('Saved', 'success'); mountApp(); } }, { placeholder: '4', width: '70px' }), { desc: 'Paid invoices carrying the add-on before it locks (Inside Sales and Technicians). Dropped sooner = the upfront pay is owed back. D2D add-ons use the season lock date instead.', indent: true }) ]; })(),
      sub('Backend lock'),
      // Per rep type + a start date (per Isaac, Oct 14): Office Staff from Oct 12 while the flow is built out.
      (() => {
        const Q = Array.isArray(AL.auto_approve_queues) ? AL.auto_approve_queues : (AL.auto_approve ? ['office', 'd2d', 'tech'] : []);
        const tog = (q) => { const next = Q.includes(q) ? Q.filter(x => x !== q) : Q.concat(q); saveAL({ auto_approve_queues: next, auto_approve: next.length > 0 }); };
        const lab = (t) => el('span', { class: 'text-[11px] text-muted-' }, t);
        return row('Auto-approve upfront commission by rep type', [lab('Office'), sw(Q.includes('office'), () => tog('office')), lab('Sales Reps'), sw(Q.includes('d2d'), () => tog('d2d')), lab('Techs'), sw(Q.includes('tech'), () => tog('tech')),
          lab('sold on/after'), txt(AL.auto_approve_from || '', (v) => { const t = String(v || '').trim(); if (!t || /^\d{4}-\d{2}-\d{2}$/.test(t)) saveAL({ auto_approve_from: t }); }, { placeholder: 'YYYY-MM-DD', width: '100px' })],
          { desc: 'Approve upfront pay automatically for these rep types once the rules below hold.', tip: 'Runs with the RevHawk sync. A rep type that is off waits for an auditor to click Approve. Sales sold before the date are left for an auditor.' });
      })(),
      // Non-commissionable sellers (per Isaac, Oct 15): their sales never show on the Sales tab.
      row('Non-commissionable sellers', txt((typeof nonCommSellers === 'function' ? nonCommSellers() : ['RIDD Account']).join(', '), (v) => { const list = String(v || '').split(',').map(x => x.trim()).filter(Boolean); if (typeof setNonCommSellers === 'function') setNonCommSellers(list); mountApp(); }, { placeholder: 'RIDD Account, …', width: '220px' }),
        { desc: 'House or system logins that never earn commission — their sales stay off the Sales tab. Comma-separated names, any order (Account, RIDD = RIDD Account).' }),
      // Pricing minimums (per Isaac, Oct 15): a sale is Below Minimums when its initial OR recurring
      // price is a cent under these. Promotions change them, so they live here (autolog.pricing).
      sub('Pricing minimums'),
      ...(() => {
        const PR = Object.assign({ initial_min: 39, fee: 4.87 }, AL.pricing || {}); PR.auto = PR.auto !== false;
        const PL = Object.assign({ pest: [49, 69, 119], rodent: [49, 69, 119], mole: [69, 89, 139], mosquito: [69, 89, 139] }, PR.plans || {});
        const TM = Object.assign({ initial: 399, recurring: 29 }, PR.termite || {});
        const OT = Object.assign({ 'mosquito': [199, 99], 'pest': [199, 99], 'termite inspection': [199, 99], 'rodent': [249, 149], 'german roach': [299, 199], 'interior flea': [299, 199], 'vehicle': [199, 199] }, PR.one_time || {});
        const savePR = (patch, what) => { saveAL({ pricing: Object.assign({}, PR, patch) }); logActivity('config_change', { detail: 'Pricing minimums: ' + what }); };
        const money = (v, onSave) => el('span', { class: 'inline-flex items-center text-[11px]', style: { gap: '3px' } }, '$',
          el('input', { type: 'text', inputmode: 'decimal', value: String(v), class: 'rounded-lg border px-2 py-1 text-[11px] tabular-nums', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '64px', textAlign: 'right' },
            onchange: (e) => { const n = parseFloat(String(e.target.value).replace(/[^0-9.]/g, '')); if (!isNaN(n) && n >= 0) onSave(n); } }));
        const cellTh = (t, al) => el('th', { class: 'px-2 py-1.5 text-[10px] uppercase tracking-wider font-semibold ' + (al || 'text-left'), style: { color: 'var(--text-muted)' } }, t);
        const plansGrid = (P, onSet, head) => el('div', { class: 'overflow-x-auto py-1.5' }, el('table', { class: 'w-full text-[11px]' },
          el('thead', {}, el('tr', { style: { background: 'var(--card-2)' } }, cellTh(head), cellTh('4 \u00b7 Quarterly', 'text-right'), cellTh('6 \u00b7 Bi-monthly', 'text-right'), cellTh('12 \u00b7 Monthly', 'text-right'))),
          el('tbody', {}, ...[['pest', 'Pest'], ['rodent', 'Rodent'], ['mole', 'Mole'], ['mosquito', 'Mosquito']].map(([k, lbl]) => el('tr', { style: { borderTop: '1px solid var(--border)' } },
            el('td', { class: 'px-2 py-1.5 font-semibold' }, lbl),
            ...[0, 1, 2].map(i => el('td', { class: 'px-2 py-1 text-right' }, money(P[k][i], (n) => { const row = P[k].slice(); row[i] = n; onSet(Object.assign({}, P, { [k]: row }), lbl + ' ' + [4, 6, 12][i] + ' = $' + n); }))))))));
        const plansTable = plansGrid(PL, (next, what) => savePR({ plans: next }, what), 'Base plan (recurring, per service)');
        // Renewals (per Isaac, Oct 15): initial minimum $0; recurring from the Loyalty pricing sheet.
        const RN = Object.assign({ initial_min: 0 }, PR.renewal || {});
        const RNP = Object.assign({ pest: [29, 49, 99], rodent: [29, 49, 99], mole: [49, 69, 119], mosquito: [49, 69, 119] }, RN.plans || {});
        const RNT = Object.assign({ initial: 399, recurring: 29 }, RN.termite || {});
        const saveRN = (patch, what) => savePR({ renewal: Object.assign({}, RN, patch) }, 'renewals ' + what);
        const renewalRows = [
          row('Renewals \u2014 initial minimum', money(RN.initial_min, (n) => saveRN({ initial_min: n }, 'initial = $' + n)), { desc: 'Renewal sales (source starts with Renewal) are checked against these Loyalty minimums instead.' }),
          plansGrid(RNP, (next, what) => saveRN({ plans: next }, what), 'Renewal plan (recurring, per service)'),
          row('Renewals \u2014 Termite (annual)', [el('span', { class: 'text-[11px] text-muted-' }, 'initial'), money(RNT.initial, (n) => saveRN({ termite: Object.assign({}, RNT, { initial: n }) }, 'termite initial = $' + n)),
            el('span', { class: 'text-[11px] text-muted-' }, 'recurring'), money(RNT.recurring, (n) => saveRN({ termite: Object.assign({}, RNT, { recurring: n }) }, 'termite recurring = $' + n))]),
        ];
        const otTable = el('div', { class: 'overflow-x-auto py-1.5' }, el('table', { class: 'w-full text-[11px]' },
          el('thead', {}, el('tr', { style: { background: 'var(--card-2)' } }, cellTh('One-time service'), cellTh('New customer', 'text-right'), cellTh('Current customer', 'text-right'))),
          el('tbody', {}, ...Object.keys(OT).map(k => el('tr', { style: { borderTop: '1px solid var(--border)' } },
            el('td', { class: 'px-2 py-1.5 font-semibold', style: { textTransform: 'capitalize' } }, 'One Time ' + k),
            ...[0, 1].map(i => el('td', { class: 'px-2 py-1 text-right' }, money(OT[k][i], (n) => { const row = OT[k].slice(); row[i] = n; savePR({ one_time: Object.assign({}, OT, { [k]: row }) }, 'One Time ' + k + (i ? ' current' : ' new') + ' = $' + n); }))))))));
        return [
          row('Set Below Minimums automatically', sw(!!PR.auto, () => savePR({ auto: !PR.auto }, PR.auto ? 'auto off' : 'auto on')),
            { desc: 'A sale under any minimum here is approved as Below Minimums instead of Commissionable (an approved one not yet paid flips too). Off = an auditor decides. Checked for sales from the auto-approve start date.' }),
          row('Initial minimum (base plans)', money(PR.initial_min, (n) => savePR({ initial_min: n }, 'initial = $' + n)), { desc: 'Changes with promotions. Applies to Pest, Rodent, Mole and Mosquito plans.' }),
          plansTable,
          row('Termite (annual)', [el('span', { class: 'text-[11px] text-muted-' }, 'initial'), money(TM.initial, (n) => savePR({ termite: Object.assign({}, TM, { initial: n }) }, 'termite initial = $' + n)),
            el('span', { class: 'text-[11px] text-muted-' }, 'recurring'), money(TM.recurring, (n) => savePR({ termite: Object.assign({}, TM, { recurring: n }) }, 'termite recurring = $' + n))]),
          otTable,
          // Pricing floors (per Isaac, Nov 7): the server job (pricing-floors) scores every open sale sold on/after
          // the start date — under Standard = Below Minimums, under Loyalty (the renewal sheet below) = Not Payable,
          // no signed contract = Not Payable until it's signed. Add-on floors are the Pricing tab's Standard / Loyalty.
          ...(() => {
            const FL = Object.assign({ start: '2027-01-01', unsigned_grace_days: 0 }, PR.floors || {});
            const saveFL = (patch, what) => savePR({ floors: Object.assign({}, FL, patch) }, 'floors ' + what);
            const AD = [['mole', 'Mole', [40, 30]], ['tfm', 'Tick, Flea & Mosquito', [40, 30]], ['seasonal', 'Seasonal TF&M', [30, 15]], ['roach', 'German Roach', [20, 10]], ['flea', 'Interior Flea', [20, 10]], ['pest', 'Pest', [20, 10]], ['snake', 'Snake', [20, 10]], ['cbee', 'Carpenter Bee', [20, 10]], ['rodent', 'Rodent', [20, 10]]];
            const adVal = (k, d) => { const v = (FL.addons || {})[k]; return Array.isArray(v) && v.length === 2 ? v : d; };
            const adTable = el('div', { class: 'overflow-x-auto py-1.5' }, el('table', { class: 'w-full text-[11px]' },
              el('thead', {}, el('tr', { style: { background: 'var(--card-2)' } }, cellTh('Add-on (per service)'), cellTh('Standard → Below Minimums under', 'text-right'), cellTh('Loyalty → Not Payable under', 'text-right'))),
              el('tbody', {}, ...AD.map(([k, lbl, d]) => el('tr', { style: { borderTop: '1px solid var(--border)' } },
                el('td', { class: 'px-2 py-1.5 font-semibold' }, lbl),
                ...[0, 1].map(i => el('td', { class: 'px-2 py-1 text-right' }, money(adVal(k, d)[i], (n) => { const row = adVal(k, d).slice(); row[i] = n; saveFL({ addons: Object.assign({}, FL.addons || {}, { [k]: row }) }, lbl + (i ? ' loyalty' : ' standard') + ' = $' + n); }))))))));
            return [
              sub('Pricing floors — Standard / Loyalty (server job)'),
              row('Pricing floors start', txt(FL.start, (v) => { const t = String(v || '').trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) saveFL({ start: t }, 'start ' + t); }, { placeholder: 'YYYY-MM-DD', width: '110px' }),
                { desc: 'Sales sold on/after this date are scored: under Standard = Below Minimums (half upfront, full backend); under Loyalty = Not Payable; no signed contract = Not Payable until signed; Sales Reps and Technicians must sell at Standard. Before it, the sheets rule.' }),
              row('Unsigned grace (days)', num(FL.unsigned_grace_days, (v) => saveFL({ unsigned_grace_days: Math.max(0, parseInt(v, 10) || 0) }, 'unsigned grace ' + v)),
                { desc: '0 = an unsigned sale is Not Payable right away (it comes back the moment the e-sign completes). The red "scheduled, unsigned" row shows either way.' }),
              adTable,
              el('div', { class: 'text-[11px] py-1.5', style: { color: 'var(--text-subtle)', lineHeight: '1.4' } }, 'Base-plan Loyalty floors are the Renewal plan table below (one sheet, one place). Termite has no Loyalty price: under Standard is Not Payable. Add-ons sold the SAME DAY as the plan pull the plan down with them; an add-on sold later is scored on its own. Renewals under Loyalty, and plans or add-ons with no sheet, are Flagged for Audit.'),
            ];
          })(),
          ...renewalRows,
          row('Fee included in the recurring charge', money(PR.fee, (n) => savePR({ fee: n }, 'fee = $' + n)),
            { desc: 'The service fee FieldRoutes adds to the recurring charge — taken off before comparing when the charge carries it (0 = compare the charge as-is).' }),
          el('div', { class: 'text-[11px] py-1.5', style: { color: 'var(--text-subtle)', lineHeight: '1.4' } }, 'Checked: Pest / Rodent / Mole / Mosquito 4 · 6 · 12, Termite, and one-time services (the Current Customer price needs a completed service on the account before the sale). Renewals use the renewal minimums. Not checked: legacy bundles, Sentricon and add-ons.'),
        ];
      })(),
      false && row('Auto-approve upfront commission', sw(!!AL.auto_approve, () => saveAL({ auto_approve: !AL.auto_approve })), { desc: 'Approve upfront pay automatically once the rules below hold.', tip: 'Approved automatically once the Upfront Commission Approval guard rails for the rep type hold (and no Failed Audit flag). Off = an auditor clicks Approve.' }),
      // Backend lock guard rails per rep type (per Isaac, Sep 23): the account
      // stays pending until every indication holds. AL.backend[office|tech].
      (() => {
        const BK = AL.backend || {};
        // Sales Reps (D2D, per Isaac Sep 30): always wait for Jan 31 of the
        // following year, plus whatever indications are set here — defaults
        // off, so today's rule (Jan 31 only) holds until an admin adds one.
        const D2D_DEF = { min_days: 0, min_services: 0, max_dpd: 0, autopay: false, signed: false };
        const get = (k, f) => { const b = BK[k] || {}; if (b[f] != null) return b[f]; if (f === 'paid_invoices') return 4; if (f === 'paid_invoices_renewal' || f === 'paid_invoices_per_service') return 2; if (k === 'd2d') return D2D_DEF[f]; return f === 'min_days' ? (AL.lock_days ?? 90) : f === 'min_services' ? Math.max(0, (AL.lock_min_services ?? 2) - 1) : f === 'max_dpd' ? 7 : true; };
        const set = (k, f, v) => saveAL({ backend: Object.assign({}, BK, { [k]: Object.assign({}, BK[k] || {}, { [f]: v }) }) });
        const TYPES = [['office', 'Inside Sales'], ['tech', 'Technicians'], ['d2d', 'Sales Reps (D2D)']];
        const th = (t, cls) => el('th', { class: (cls || 'text-left') + ' px-2 py-1.5 text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, t);
        const ROWS = [
          ['_jan31',       'Not before Jan 31 of the following year',   'fixed',  'Sales Reps only (fixed rule): an account sold in a year never locks before Jan 31 of the next year. Cancelled before then = chargeback.'],
          // Inside Sales (per Isaac, Oct 14): N paid invoices on the subscription — the initial's invoice counts — and
          // nothing else; the indications below no longer apply to Inside Sales. Add-ons lock on their own after the
          // same number of paid invoices with the add-on on them (Add-on locks after, above).
          ['paid_invoices', 'Paid invoices on the plan \u2265 (initial counts)', 'office', 'Inside Sales only: invoices on the subscription dated on/after the sale with a $0 balance (voided and $0 tickets don\u2019t count). This is the whole Inside Sales rule.'],
          // Renewals and plans billed per service lock sooner (per Isaac, Dec 14 2026): 2 paid invoices each.
          ['paid_invoices_renewal', 'Renewals: paid invoices \u2265', 'office', 'Inside Sales only: a renewal locks at this many paid invoices since the renewal. 2 unless changed.'],
          ['paid_invoices_per_service', 'Billed per service: paid invoices \u2265', 'office', 'Inside Sales only: a plan billed after each service (not monthly) locks at this many paid invoices. 2 unless changed.'],
          ['min_days',     'Days since sale \u2265',                    'num',    'How old the sale must be before the backend can lock.'],
          ['min_services', 'Services completed after the initial \u2265', 'num',   'Regular appointments completed since the initial service (the initial itself does not count).'],
          ['max_dpd',      'No balance past due \u2265 (days)',           'num',    'A balance past due this many days or more holds the backend. 0 = ignore balances.'],
          ['autopay',      'Autopay still on file',                     'switch', 'Customer still has a card or ACH on file in FieldRoutes.'],
          ['signed',       'Signed agreement',                          'switch', 'A completed e-sign agreement (one-time services exempt).'],
        ];
        return el('div', { class: 'rounded-lg border mb-2 overflow-x-auto', style: { borderColor: 'var(--border)' } },
          el('table', { class: 'text-xs', style: { width: '100%', borderCollapse: 'collapse' } },
            el('thead', {}, el('tr', { style: { background: 'var(--card-2)' } }, th('Backend locks when'), ...TYPES.map(([, l]) => th(l, 'text-center')))),
            el('tbody', {}, ...ROWS.map(([f, label, kind, tip]) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' }, title: tip },
              el('td', { class: 'px-2 py-1.5 font-semibold' }, label),
              ...TYPES.map(([k]) => el('td', { class: 'px-2 py-1.5 text-center' },
                kind === 'fixed' ? (k === 'd2d' ? pill('Always') : el('span', { class: 'text-[11px]', style: { color: 'var(--text-subtle)' } }, '—')) :
                kind === 'office' ? (k === 'office' ? num(get(k, f), (v) => set(k, f, Math.max(1, parseInt(v, 10) || (f === 'paid_invoices' ? 4 : 2)))) : el('span', { class: 'text-[11px]', style: { color: 'var(--text-subtle)' } }, '—')) :
                k === 'office' ? el('span', { class: 'text-[11px]', style: { color: 'var(--text-subtle)' }, title: 'Inside Sales locks on paid invoices only (per Isaac, Oct 14)' }, '—') :
                kind === 'num' ? num(get(k, f), (v) => set(k, f, Math.max(0, parseInt(v, 10) || 0))) : sw(!!get(k, f), () => set(k, f, !get(k, f))))))))));
      })(),
    ]));

  // ── 4. Indicators ──
  // (Slack notifications per rep type moved to the Slack tab, per Isaac Sep 30 — slackTypesCard().)

  // Indicators exclusions (per Isaac, Sep 30): MY %, services left out
  // entirely, and whole teams left out of every Indicators metric.
  const _exSvc = Array.isArray(state.indicatorExclServices) ? state.indicatorExclServices : [..._IND_EXCLUDED_SERVICES];
  const _exTeams = Array.isArray(state.indicatorExclTeams) ? state.indicatorExclTeams : [];
  const _exSvcTip = 'Services left out of every Indicators metric (fees, chargebacks, follow-ups, inspections, removals — not real new production). Starts from the built-in list.';
  // One grid for the three exclusion lists (Configurations cleanup, Dec 16): each column still
  // saves to its own list and matches names exactly as before.
  const _exLists = [
    { get: () => (Array.isArray(state.indicatorExclServices) ? state.indicatorExclServices : [..._IND_EXCLUDED_SERVICES]), set: (l) => { state.indicatorExclServices = l; saveIndicatorState(); } },
    { get: () => myExcludeTerms(), set: (l) => { state.indicatorMyExclServiceTerms = l.length ? l : null; saveIndicatorState(); } },
    { get: () => pestInitialExclList(), set: (l) => { _setAdminRule('pestInitialExcl', l.length ? l : []); } },
  ];
  const exclMatrix = () => {
    const lists = _exLists.map(x => x.get());
    const has = (l, nm) => l.some(t => String(t).toLowerCase() === nm.toLowerCase());
    const names = []; const seen = new Set();
    lists.forEach(l => l.forEach(t => { const k = String(t).toLowerCase(); if (!seen.has(k)) { seen.add(k); names.push(String(t)); } }));
    const toggle = (ci, nm) => { const l = _exLists[ci].get(); const on = has(l, nm); _exLists[ci].set(on ? l.filter(t => String(t).toLowerCase() !== nm.toLowerCase()) : [...l, nm]); if (ci === 1 && on && l.length === 1) toast('MY % back to the default (sentricon)', 'success'); mountApp(); };
    const th = (t, c) => el('th', { class: (c || 'text-center') + ' px-2 py-1.5 text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, t);
    const dlId = 'excl-dl-' + Math.random().toString(36).slice(2, 8);
    const addable = svcNames.filter(nm => !seen.has(nm.toLowerCase()));
    return el('div', { class: 'flex flex-col gap-2' },
      el('div', { class: 'rounded-lg border overflow-x-auto', style: { borderColor: 'var(--border)' } },
        el('table', { class: 'text-xs', style: { width: '100%', borderCollapse: 'collapse' } },
          el('thead', {}, el('tr', { style: { background: 'var(--card-2)' } }, th('Service', 'text-left'), th('Every number'), th('MY %'), th('Pest init'))),
          el('tbody', {}, ...names.map(nm => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
            el('td', { class: 'px-2 py-1.5 font-semibold' }, nm),
            ...[0, 1, 2].map(ci => el('td', { class: 'px-2 py-1.5 text-center' }, el('input', { type: 'checkbox', checked: has(lists[ci], nm), style: { width: '16px', height: '16px', accentColor: 'var(--accent)', cursor: 'pointer' }, onchange: () => toggle(ci, nm) }))))))),
      ),
      el('span', { class: 'inline-flex' },
        el('input', { type: 'text', list: dlId, placeholder: '+ add service…', class: 'rounded-lg border px-2 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '200px' },
          onchange: (e) => { const v = String(e.target.value || '').trim(); if (!v) return; const hit = (addable.find(nm => nm.toLowerCase() === v.toLowerCase()) || v).toLowerCase(); const l = _exLists[0].get(); if (!has(l, hit)) _exLists[0].set([...l, hit]); e.target.value = ''; mountApp(); },
          onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.dispatchEvent(new Event('change')); } } }),
        el('datalist', { id: dlId }, ...addable.map(nm => el('option', { value: nm })))));
  };
  const indicators = card('Indicators', { sub: 'What the leaderboard, player cards, TV boards and competitions count.' },
    sub('Services left out of the numbers'),
    exclMatrix(),
    sub('Thresholds'),
    row('Last Resort · initial under', el('span', { class: 'inline-flex items-center gap-1 text-[11px]' }, '$', num(lastResortMin(), (v) => { const n = Number(v); _setAdminRule('lastResortMin', Number.isFinite(n) && n >= 0 && n !== LAST_RESORT_MIN_DEFAULT ? n : null); toast('Last Resort = initial under $' + lastResortMin(), 'success'); mountApp(); })),
      { desc: 'Last Resort % and every competition’s Failed bucket.', tip: 'Sales whose initial price is under this are “Last Resort”: shown in Last Resort %, and out of every competition (PRA, King of the Hill, Top Gun, raffles). Default $' + LAST_RESORT_MIN_DEFAULT + '. 0 turns it off.' }),
  );   // (Failed-audit flag pointer removed Nov 9 — it is set in Commissions & payroll → Pay automation.)

  // ── 5. Lists — collapsed one-liners ──
  // A panel built for its own page arrives as a card with its own title —
  // inside a list card that's a box-in-a-box with the title twice. Flatten it.
  const _cfgNorm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const _embed = (node, titles) => {
    if (!(node instanceof Element)) return node;
    if (node.classList.contains('card')) { node.classList.remove('card', 'p-3', 'p-4', 'p-5'); node.style.boxShadow = 'none'; node.style.border = 'none'; node.style.background = 'transparent'; node.style.padding = '0'; }
    const want = new Set(titles.map(_cfgNorm));
    const h = [...node.querySelectorAll('h2, h3, .text-sm.font-bold, .text-base.font-bold')].slice(0, 3).find(x => want.has(_cfgNorm(x.textContent)));
    if (h) h.remove();
    return node;
  };
  const listCard = (key, title, count, build, desc, aliases) => {
    const open = state._cfgOpen === key;
    return el('div', { class: 'card', id: 'cfg-list-' + key },
      el('button', { class: 'w-full flex items-center justify-between gap-3 px-4 py-3 text-left', onclick: () => { state._cfgOpen = open ? null : key; mountApp(); } },
        el('span', { class: 'min-w-0' }, el('span', { class: 'text-sm font-bold block' }, title),
          desc ? el('span', { class: 'text-[11px] block mt-0.5', style: { color: 'var(--text-muted)', fontWeight: '400' } }, desc) : null),
        el('span', { class: 'flex items-center gap-2 shrink-0' }, count ? pill(count) : null, el('span', { class: 'text-[11px] text-muted-' }, open ? '▲' : '▼'))),
      open ? el('div', { class: 'px-4 pb-4 pt-1 border-t', style: { borderColor: 'var(--border)' } }, _embed(build(), [title].concat(aliases || []))) : null);
  };
  // Section label + jump links so the page reads top to bottom.
  const section = (id, label, ...items) => el('div', { class: 'flex flex-col gap-3', id: 'cfg-sec-' + id, style: { scrollMarginTop: '16px' } },
    label ? el('div', { class: 'text-[10px] uppercase tracking-widest font-bold pt-2', style: { color: 'var(--text-subtle)' } }, label) : null, ...items.filter(Boolean));
  const jump = (pairs) => el('div', { class: 'flex items-center gap-1.5 flex-wrap' },
    el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold mr-1', style: { color: 'var(--text-subtle)' } }, 'Jump to'),
    ...pairs.map(([id, l]) => el('button', { class: 'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition hover:brightness-95', style: { borderColor: 'var(--border-2)', color: 'var(--text)', background: 'var(--card)' },
      onclick: () => { const t = document.getElementById('cfg-sec-' + id); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, l)));
  const svcCount = (() => { try { const m = reportingServiceRecurringMap(); return n(m.size) + ' services'; } catch (e) { return ''; } })();
  const cxlCount = (() => { try { return n(reportingExcludedCancelReasons().size) + ' excluded'; } catch (e) { return ''; } })();

  const head = (title, desc, extra) => el('div', {},
    el('div', { class: 'flex items-center gap-2' }, el('h2', { class: 'text-lg font-bold' }, title), extra || null),
    desc ? el('p', { class: 'text-xs text-muted- mt-0.5' }, desc) : null);
  // Pay automation lives with Commissions (Settings → Commissions & payroll).
  if (part === 'autolog') return autolog;
  // ── Marketing & lead sources (cleanup, Oct 16): one line per card saying what it's for.
  const _srcN = (state.sources || []).length;
  if (part === 'marketing') return el('div', { class: 'flex flex-col gap-4' },
    head('Marketing & lead sources', 'How every lead, sale and dollar of spend is credited to a marketing channel and an office. Marketing, Pulse and the Inside Sales P&L all read these.'),
    section('sources', null,
      listCard('source', 'Lead sources', _srcN ? n(_srcN) + ' sources' : '', reportingSourceConfigPanel,
        'Each FieldRoutes source: new, renewal or upsell; paid or not; how a sale gets credited; and where it shows.')),
    section('spend', 'Where spend and leads land',
      typeof reportingProviderIdsPanel === 'function' ? listCard('provids', 'Location IDs → office', 'Angi · Google LSA · campaigns', reportingProviderIdsPanel,
        'Angi company IDs, Google Local Services account IDs, campaigns and uploaded-report locations, each with its office (per Isaac, Nov 9).') : null,
      typeof reportingAdAccountsPanel === 'function' ? listCard('adacc', 'Ad accounts → office', 'Facebook + Google', reportingAdAccountsPanel,
        'Which office each Facebook and Google Ads account’s spend belongs to.') : null,
      typeof reportingGhlSourcesPanel === 'function' ? listCard('ghl', 'GoHighLevel sources → provider', (state._ghl && state._ghl.rows && state._ghl.rows.length) ? n(state._ghl.rows.length) + ' contacts' : 'sync', reportingGhlSourcesPanel,
        'Which provider each GoHighLevel lead source counts as, so new leads roll up by channel.') : null,
      typeof reportingFrSourcesPanel === 'function' ? listCard('frsrc', 'FieldRoutes sources → channel', 'match GoHighLevel', reportingFrSourcesPanel,
        'Which channel each FieldRoutes account source counts as, so sales and leads land on the same row (per Isaac, Nov 9).') : null),
    section('targets', null,
      typeof reportingMarketingGoalsPanel === 'function' ? listCard('mgoals', 'Marketing goals & targets', 'CAC · ROAS · spend mix', reportingMarketingGoalsPanel,
        'The CAC, ROAS and spend-mix targets behind the Marketing report’s projections.', ['Marketing targets']) : null),
    section('brand', null, brandAssetsCard()));
  // ── Configurations (cleanup, Oct 16): sections top to bottom, the big lists collapsed.
  return el('div', { class: 'flex flex-col gap-4' },
    head('Configurations', 'How the customer book, churn and the Indicators are counted.', el('button', {
      class: 'shrink-0 rounded-full flex items-center justify-center cursor-pointer transition hover:brightness-110',
      style: { width: '20px', height: '20px', background: 'var(--card-2)', color: 'var(--text-muted)', border: '1px solid var(--border)', fontSize: '11px', fontWeight: '900' }, title: 'How reporting works · Definitions',
      onclick: () => openInfoModal('How reporting works', el('div', { class: 'flex flex-col gap-4' }, howItWorks(),
        typeof viewSemanticDefinitions === 'function' ? el('div', {}, el('div', { class: 'text-sm font-bold mb-2' }, 'Definitions'), viewSemanticDefinitions({ embedded: true })) : null)) }, 'ⓘ')),
    jump([['book', 'Customer book'], ['ind', 'Indicators'], ['lists', 'Services & cancels'], ['adv', 'Advanced']]),
    section('book', null, reportingRules),
    section('ind', null, indicators,
      typeof indicatorMetricRulesTable === 'function' ? listCard('metrics', 'Metric rules by user type', 'per metric', indicatorMetricRulesTable,
        'Which sales each Indicators metric counts (renewals, one-time, 3-day RORs, not serviced yet, add-ons) for Sales Reps, Office Staff and Technicians.') : null),
    section('lists', 'Services & cancels',
      listCard('service', 'Service types', svcCount, reportingServiceConfigPanel,
        'Recurring, one-time or retired for each service — drives churn, ARR and retention.', ['Service Types']),
      listCard('cancel', 'Cancel reasons', cxlCount, reportingCancelConfigPanel,
        'Which cancel reasons count as real attrition (duplicates and moves don’t).', ['Cancellation Reasons'])),
    // (Shift templates + swap rules back on Settings → Calendar, Nov 9 — they are calendar settings, not reporting rules.)
    section('adv', 'Advanced — rarely changed',
      typeof reportingCrmVocabPanel === 'function' ? listCard('vocab', 'CRM vocabulary', 'seller types · reasons · ROR window', reportingCrmVocabPanel,
        'How FieldRoutes words map into the app: seller types, cancel reasons, the right-of-rescission window.') : null,
      typeof reportingOpsBaselinePanel === 'function' ? listCard('ops', 'Operations baseline', 'benchmarks', reportingOpsBaselinePanel,
        'Benchmarks the Operations tab compares against.') : null));
}

// Global Admin — toggles between two views:
//   • Upload History — the two CSVs that drive the dashboards (Reporting
//     snapshot + Indicators export), side by side. They're separate files and
//     should generally be uploaded together so every tab reflects the same
//     week. Reporting snapshots are switchable/deletable; indicators history
//     is read-only (kept for record-break comparisons).
//   • App Activity — the full activity log (every logged action).
// (adminUploads removed — unreferenced; settings audit, Sep 30)

// ── 🧪 DATA INTEGRITY — every judgment call the app makes, quantified. ──
// Bridging a CRM means fallbacks and text-matching; this panel makes each
// one VISIBLE with a count and the actual rows behind it, so "why does this
// number look off" always has a checkable answer.
function dataIntegrityPanel() {
  const raw = state._indicatorRawSales || [];
  if (!raw.length) return emptyCard('No dataset loaded — hit ↻ sync first.');
  const _sig = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const typeMap = state._indicatorRepTypeBySig || {};
  const rosterSigs = new Set();
  (state.frRoster || []).forEach(e => {
    [(typeof _frEmpName === 'function') ? _frEmpName(e) : '', (typeof _frRealName === 'function') ? _frRealName(e) : '']
      .forEach(nm => { const g = _sig(nm); if (g) rosterSigs.add(g); });
  });

  // ── compute all checks in one pass ──
  const typeCls = { crm: 0, map: 0, fallback: 0 };
  const fallbackRows = [];
  const sigInfo = new Map();          // sig → { names:Set, ids:Set, n }
  const blankRows = [];
  let blankRev = 0;
  const cancelCls = { explicitRor: 0, dateFallbackRor: 0, mistagSuspect: 0, unspecified: 0, total: 0 };
  const mistagRows = [], unspecRows = [];
  for (const x of raw) {
    if (!x) continue;
    if (!x.rep) { blankRows.push(x); blankRev += Number(x.contractValue) || 0; continue; }
    // type classification source
    if (String(x.repType || '').trim()) typeCls.crm++;
    else if (typeMap[_sig(getCanonicalRepName(x.rep))]) typeCls.map++;
    else { typeCls.fallback++; if (fallbackRows.length < 120) fallbackRows.push(x); }
    // name/id collisions
    const g = _sig(getCanonicalRepName(x.rep));
    const inf = sigInfo.get(g) || { names: new Set(), ids: new Set(), n: 0 };
    inf.names.add(getCanonicalRepName(x.rep)); if (String(x.repId || '').trim()) inf.ids.add(String(x.repId).trim());
    inf.n++; sigInfo.set(g, inf);
    // cancel classification
    if (x.cancelDate) {
      cancelCls.total++;
      const reason = (x.cancelReason || '').trim();
      const dateRor = (typeof _is3DayROR === 'function') && _is3DayROR({ ...x, cancelReason: '' });
      if (_rorReasonHit(reason)) cancelCls.explicitRor++;
      else if (!reason && dateRor) cancelCls.dateFallbackRor++;
      else if (reason && dateRor && !_snsReasonHit(reason)) { cancelCls.mistagSuspect++; if (mistagRows.length < 120) mistagRows.push(x); }
      if (!reason) { cancelCls.unspecified++; if (unspecRows.length < 120) unspecRows.push(x); }
    }
  }
  // unmatched rep names (no CRM type AND not in roster)
  const repTotals = new Map();
  raw.forEach(x => { if (!x.rep) return; const k = getCanonicalRepName(x.rep); const t = repTotals.get(k) || { n: 0, rev: 0, hasType: false }; t.n++; t.rev += Number(x.contractValue) || 0; if (String(x.repType || '').trim()) t.hasType = true; repTotals.set(k, t); });
  const unmatched = [...repTotals.entries()].filter(([name, t]) => !t.hasType && !typeMap[_sig(name)] && !rosterSigs.has(_sig(name)))
    .sort((a, b) => b[1].rev - a[1].rev);
  // same-sig, multiple CRM ids = two different people sharing a name
  const collisions = [...sigInfo.entries()].filter(([, v]) => v.ids.size > 1)
    .map(([g, v]) => ({ names: [...v.names].join(' / '), ids: [...v.ids].join(', '), n: v.n }));
  // multi-office reps
  const officeBySig = new Map();
  raw.forEach(x => { if (!x.rep || !x.office) return; const g = _sig(getCanonicalRepName(x.rep)); const st = officeBySig.get(g) || { name: getCanonicalRepName(x.rep), offices: new Map() }; st.offices.set(x.office, (st.offices.get(x.office) || 0) + 1); officeBySig.set(g, st); });
  const multiOffice = [...officeBySig.values()].filter(v => v.offices.size > 1)
    .map(v => ({ name: v.name, offices: [...v.offices.entries()].sort((a, b) => b[1] - a[1]).map(([o, n]) => o + ' (' + n + ')').join(' · '), n: [...v.offices.values()].reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.n - a.n);

  // ── render helpers ──
  if (!state._integrityOpen) state._integrityOpen = {};
  const money0 = (v) => '$' + Math.round(v || 0).toLocaleString();
  const listTable = (cols, rows) => el('div', { class: 'scroll-x rounded-lg border mt-2', style: { borderColor: 'var(--border)', maxHeight: '320px', overflowY: 'auto' } },
    el('table', { class: 'w-full text-[11px]' },
      el('thead', { style: { position: 'sticky', top: 0, background: 'var(--card-2)' } }, el('tr', {},
        ...cols.map((c, i) => el('th', { class: (i === 0 ? 'text-left pl-3 pr-2' : 'text-left px-2') + ' py-1.5 text-[9px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, c)))),
      el('tbody', {}, ...rows.map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
        ...r.map((v, i) => el('td', { class: (i === 0 ? 'pl-3 pr-2' : 'px-2') + ' py-1.5 whitespace-nowrap' }, v)))))));
  const saleRow = (x) => [getCanonicalRepName(x.rep || '—'), x.customerId || '—', x.customer || '—', x.office || '—', x.source || '—', money0(x.contractValue), x.dateSold || '—'];
  const SALE_COLS = ['Rep', 'Cust ID', 'Customer', 'Office', 'Source', 'Contract', 'Sold'];
  const check = (key, title, count, tone, note, detail) => {
    const open = !!state._integrityOpen[key];
    const color = tone === 'bad' ? '#DC2626' : tone === 'warn' ? '#A9441F' : '#DF643A';
    return el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-center gap-2.5 flex-wrap' + (detail ? ' cursor-pointer' : ''),
        onclick: detail ? (() => { state._integrityOpen[key] = !open; mountApp(); }) : undefined },
        el('span', { class: 'inline-block w-2.5 h-2.5 rounded-full shrink-0', style: { background: color } }),
        el('span', { class: 'text-sm font-bold' }, title),
        el('span', { class: 'text-sm font-black tabular-nums', style: { color } }, typeof count === 'number' ? count.toLocaleString() : count),
        detail ? el('span', { class: 'text-[10px] ml-auto', style: { color: 'var(--text-muted)' } }, open ? '▴ hide rows' : '▾ see rows') : null),
      el('div', { class: 'text-[11px] mt-1', style: { color: 'var(--text-muted)' } }, note),
      open && detail ? detail() : null);
  };
  const pct = (n, d) => d > 0 ? ' (' + (n / d * 100).toFixed(1) + '% of dataset)' : '';

  return el('div', { class: 'flex flex-col gap-3' },
    el('div', { class: 'text-xs text-muted-' },
      'Every judgment call quantified against the current dataset (' + raw.length.toLocaleString() + ' rows). Green = clean, amber = worth a look, red = actively skewing numbers.'),
    check('fallback', 'Rep type guessed from lead source', typeCls.fallback,
      typeCls.fallback === 0 ? 'good' : (typeCls.fallback / raw.length > 0.02 ? 'bad' : 'warn'),
      'CRM per-sale type: ' + typeCls.crm.toLocaleString() + ' · name-map: ' + typeCls.map.toLocaleString() + ' · source-guess: ' + typeCls.fallback.toLocaleString() + pct(typeCls.fallback, raw.length) + '. Guessed rows are the crack technicians slipped through — fix by getting the name matched to the CRM.',
      typeCls.fallback ? (() => listTable(SALE_COLS, fallbackRows.map(saleRow))) : null),
    check('unmatched', 'Rep names with no CRM match', unmatched.length,
      unmatched.length === 0 ? 'good' : (unmatched.length > 50 ? 'bad' : 'warn'),
      'Names in the sales data that match nobody in the FieldRoutes roster — usually spelling differences or departed reps. Resolve in Manage Teams → Link Names to CRM.' + (!(state.frRoster || []).length ? ' (Roster not loaded this session — open Settings → Users once to load it, then revisit.)' : ''),
      unmatched.length ? (() => listTable(['Rep name', 'Sales', 'Revenue'], unmatched.slice(0, 120).map(([n, t]) => [n, String(t.n), money0(t.rev)]))) : null),
    check('collision', 'Same name, multiple CRM employee IDs', collisions.length,
      collisions.length === 0 ? 'good' : 'bad',
      'Two different people may be sharing one stat line — the name signature matches but the CRM employee IDs differ. Verify and split/alias these deliberately.',
      collisions.length ? (() => listTable(['Name variants', 'Employee IDs', 'Sales pooled'], collisions.map(c => [c.names, c.ids, String(c.n)]))) : null),
    check('mistag', 'Quick cancels with a non-ROR reason', cancelCls.mistagSuspect,
      cancelCls.mistagSuspect === 0 ? 'good' : 'warn',
      'Cancelled within 3 days of sale but the typed reason says something else. The app counts these as RORs (confirmed rule: quick cancel = ROR even when mistagged) — this is the list to clean up in FieldRoutes. Cancels overall: ' + cancelCls.total.toLocaleString() + ' · explicit ROR reason: ' + cancelCls.explicitRor.toLocaleString() + ' · date-inferred ROR: ' + cancelCls.dateFallbackRor.toLocaleString() + '.',
      cancelCls.mistagSuspect ? (() => listTable(SALE_COLS.concat('Reason'), mistagRows.map(x => saleRow(x).concat(x.cancelReason || '—')))) : null),
    check('unspec', 'Cancels with no reason at all', cancelCls.unspecified,
      cancelCls.unspecified === 0 ? 'good' : (cancelCls.unspecified / Math.max(1, cancelCls.total) > 0.1 ? 'bad' : 'warn'),
      'Blank cancel reasons land in "Unspecified" on Cancel Analysis and can\u2019t be classified as ROR/renewal/etc. beyond the 3-day date rule.',
      cancelCls.unspecified ? (() => listTable(SALE_COLS, unspecRows.map(saleRow))) : null),
    check('blank', 'Rows with a blank rep name', blankRows.length,
      blankRows.length === 0 ? 'good' : 'warn',
      'Never counted in any rep metric (' + money0(blankRev) + ' of contract value sits here). Office totals still include them.',
      blankRows.length ? (() => listTable(SALE_COLS, blankRows.slice(0, 120).map(saleRow))) : null),
    check('multioffice', 'Reps selling across multiple offices', multiOffice.length,
      'good',
      'Not an error — but their "primary office" label (leaderboard filters, Manage Teams) is a judgment call: sales count under the account\u2019s office, the rep label follows their biggest market.',
      multiOffice.length ? (() => listTable(['Rep', 'Offices (sales)', 'Total sales'], multiOffice.slice(0, 120).map(m => [m.name, m.offices, String(m.n)]))) : null),
  );
}

// ── 📚 Monthly Archive — the sync job writes one immutable rollup per
// closed month (snapshots/metrics-YYYY-MM.json.gz): company, per-office,
// per-department, and per-rep sales/revenue metrics. These files are never
// pruned, so history survives the app's 3-year data fence.
// (monthlyArchivePanel removed — unreferenced; settings audit, Sep 30)

// Indicators upload history — each row is one Indicators CSV import. The most
// recent is the live data behind the Indicators tab; older entries are kept
// for "records broken since last upload" comparisons. Read-only (no per-row
// activate/delete — there's a single live indicators dataset, not switchable
// snapshots like the reporting side).
// (indicatorsUploadsPanel removed — unreferenced; settings audit, Sep 30)

// ── Goal curve helpers (per Isaac, Oct 15) ───────────────────────────────────
// Whole-dollar months that add up EXACTLY to the goal (largest remainder) — plain rounding of each month
// turned a $25,000,000 goal into $25,000,001.
function goalSpreadExact(total, curve) {
  const exact = curve.map(c => (Number(total) || 0) * (Number(c) || 0));
  const out = exact.map(Math.floor);
  let left = Math.round(exact.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k][1]]++;
  return out;
}
// Curve held at the 0.01% the boxes show; norm = nudge the biggest month so a seeded curve totals exactly 100.00%.
function goalSnapCurve(curve, norm) {
  const c = curve.map(v => Math.round((Number(v) || 0) * 10000) / 10000);
  if (norm) { const off = 10000 - c.reduce((a, v) => a + Math.round(v * 10000), 0); if (off) { const i = c.indexOf(Math.max(...c)); c[i] = Math.round(c[i] * 10000 + off) / 10000; } }
  return c;
}
const goalCurveSumPct = (curve) => curve.reduce((a, c) => a + Math.round((Number(c) || 0) * 10000), 0) / 100;   // 0.01% steps, no float drift
function goalCurveSumCell(pct) { const off = Math.abs(pct - 100) >= 0.005;
  return el('span', { style: off ? { color: '#DC2626' } : {}, title: off ? 'The months add up to ' + pct.toFixed(2) + '% — they need to total 100%' : 'Adds up to 100%' }, pct.toFixed(2) + '%'); }
function goalCurveInput(curve, m, onDone, cls) {
  return el('input', { type: 'text', inputmode: 'decimal', value: ((Number(curve[m]) || 0) * 100).toFixed(2) + '%',
    class: cls || 'text-right text-[11px] rounded border px-1.5 py-1 tabular-nums', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '100%', minWidth: '0' },
    onchange: (e) => { const v = parseFloat(String(e.target.value).replace(/[^0-9.]/g, '')); curve[m] = Math.round(Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0)) * 100) / 10000; onDone(); } });
}

// ── Department revenue goal (per Isaac, Oct 6) — the annual number + monthly
// allocation the D2D Sales / Technicians Revenue Pacer races. Stored on the
// department's own goal object (app_settings company_goal_d2d / _tech).
function deptRevenueGoalCard(dept) {
  const g = deptGoalObj(dept.id);
  const world = dept.id === 'tech' ? 'techs' : 'd2d';
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const lastYear = () => goalSnapCurve((typeof worldDeptCurve === 'function') ? worldDeptCurve(world) : Array(12).fill(1 / 12), true);
  // Same model as the Office Staff grid (per Isaac, Oct 15): the annual goal and the 12 month % are the inputs;
  // the month dollars are derived (exact to the dollar) for the Revenue Pacer, which reads g.monthly.
  const has = Array.isArray(g.monthly) && g.monthly.length === 12;
  if (has && (!Array.isArray(g.curve) || g.curve.length !== 12)) {
    const s = g.monthly.reduce((a, b) => a + (Number(b) || 0), 0);
    g.amount = s || Number(g.amount) || 0;
    g.curve = goalSnapCurve(s > 0 ? g.monthly.map(v => (Number(v) || 0) / s) : lastYear(), true);
  }
  const annual = Number(g.amount) || 0;
  const persist = () => { g.curve = goalSnapCurve(g.curve || lastYear()); g.monthly = goalSpreadExact(g.amount, g.curve); saveDemoData(); saveDeptGoal(dept.id); mountApp(); };
  const num = (v) => parseFloat(String(v).replace(/[^0-9.]/g, '')) || 0;
  const inCls = 'text-left text-[11px] rounded border px-1.5 py-1 tabular-nums';
  const curve = g.curve || [];
  const sum = has ? goalCurveSumPct(curve) : 100;
  return el('div', { class: 'card p-5' },
    el('div', { class: 'flex items-center justify-between gap-3 flex-wrap mb-3' },
      el('div', {},
        el('h3', { class: 'text-base font-bold' }, dept.label + ' revenue goal'),
        el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, 'Drives the Revenue Pacer on the ' + (dept.id === 'tech' ? 'Technicians' : 'D2D Sales') + ' dashboard. Enter the year and it is spread across the months by ' + (new Date().getFullYear() - 1) + '’s actual ' + (dept.id === 'tech' ? 'technician' : 'door-to-door') + ' sales by month (Reset months goes back to that pattern). Edit the month % to reshape it — they need to total 100%.')),
      el('div', { class: 'flex items-center gap-2' },
        el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-muted)' } }, 'Annual goal'),
        el('input', { type: 'text', inputmode: 'decimal', value: annual ? '$' + Math.round(annual).toLocaleString() : '', placeholder: '$0', class: inCls + ' font-bold', style: { borderColor: 'var(--border-2)', width: '130px' },
          onchange: (e) => { g.amount = Math.round(num(e.target.value)); if (!Array.isArray(g.curve) || g.curve.length !== 12) g.curve = lastYear(); persist(); } }),
        has ? el('button', { class: 'text-[11px] rounded px-2.5 py-1 border', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, title: 'Back to last year’s actual month-by-month pattern', onclick: () => { g.curve = lastYear(); persist(); } }, '↻ Reset months') : null)),
    has ? el('div', { class: 'flex flex-col gap-2' },
      el('div', { class: 'grid gap-2', style: { gridTemplateColumns: window.matchMedia('(max-width: 767px)').matches ? 'repeat(3, minmax(0, 1fr))' : 'repeat(12, minmax(0, 1fr))' } },
        ...M.map((lbl, m) => el('label', { class: 'flex flex-col gap-1' },
          el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { color: m === new Date().getMonth() ? 'var(--accent)' : 'var(--text-muted)' } }, lbl),
          goalCurveInput(curve, m, persist, inCls),
          el('span', { class: 'text-[11px] tabular-nums', style: { color: 'var(--text-muted)' } }, '$' + Math.round(Number(g.monthly[m]) || 0).toLocaleString())))),
      el('div', { class: 'flex items-center gap-3 text-[11px] tabular-nums', style: { color: 'var(--text-muted)' } },
        el('span', {}, 'Year: ', goalCurveSumCell(sum)),
        el('span', {}, '$' + g.monthly.reduce((a, b) => a + (Number(b) || 0), 0).toLocaleString())))
      : el('div', { class: 'text-[11px] italic', style: { color: 'var(--text-subtle)' } }, 'No goal yet — type the annual number above.'));
}
// ── Placeholder settings sections (filled in later as needed) ──
// Pacer hours (per Isaac, Nov 7): the clock the Revenue Pacer's live tick runs on, per rep type — how much of
// today's goal should be in by now. Shared admin rule (adminRules.pacerHours), so every device paces the same.
function pacerHoursCard(type) {
  if (!isAdminRole(state.profile?.role)) return null;
  const label = type === 'd2d' ? 'Sales Reps' : type === 'techs' ? 'Technicians' : 'Office Staff';
  const cur = (typeof pacerDayHours === 'function') ? pacerDayHours(type) : [7, 17];
  const hhmm = (h) => String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0');
  const toH = (v) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '')); return m ? Number(m[1]) + Number(m[2]) / 60 : NaN; };
  const field = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const a = el('input', { type: 'time', value: hhmm(cur[0]), class: 'rounded-lg border px-2 py-1 text-[12px]', style: field });
  const b = el('input', { type: 'time', value: hhmm(cur[1]), class: 'rounded-lg border px-2 py-1 text-[12px]', style: field });
  const note = el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } });
  const paint = () => { const x = toH(a.value), y = toH(b.value); note.textContent = (Number.isFinite(x) && Number.isFinite(y) && y > x) ? 'At ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + ' the pacer expects ' + Math.round(Math.max(0, Math.min(1, ((new Date().getHours() + new Date().getMinutes() / 60) - x) / (y - x))) * 100) + '% of today\u2019s goal in.' : 'End must be after start.'; };
  paint(); a.oninput = paint; b.oninput = paint;
  const save = el('button', { class: 'rounded-lg px-3 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' },
    onclick: () => { const x = toH(a.value), y = toH(b.value); if (!(Number.isFinite(x) && Number.isFinite(y) && y > x)) { toast('End must be after start', 'error'); return; }
      const r = _adminRules() || {}; const ph = Object.assign({}, r.pacerHours || {}); ph[type] = [Math.round(x * 100) / 100, Math.round(y * 100) / 100]; _setAdminRule('pacerHours', ph);
      toast(label + ' pacer hours saved \u2014 ' + a.value + '\u2013' + b.value, 'success'); mountApp(); } }, 'Save');
  // Compact (per Isaac, Nov 18): one row — title and note on the left, the two times and Save on the right.
  return el('div', { class: 'card p-4 flex items-center gap-4 flex-wrap bar-none' },
    el('div', { class: 'min-w-0 flex-1' },
      el('h3', { class: 'text-sm font-bold' }, 'Pacer hours \u00b7 ' + label),
      el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'The work day the Revenue Pacer paces against. ', note)),
    el('div', { class: 'flex items-center gap-2 flex-wrap' }, a, el('span', { class: 'text-[12px]' }, 'to'), b, save));
}
function adminGoals() {
  // My Goal on top for anyone with a player card (per Isaac, Oct 16 — moved off the Revenue Pacer).
  const node = _adminGoalsBody();
  try { const mine = typeof myGoalCard === 'function' ? myGoalCard() : null; if (mine && node && node.prepend) { const h = node.firstElementChild; if (h && h.nextSibling) node.insertBefore(mine, h.nextSibling); else node.prepend(mine); } } catch (e) { /* optional */ }
  return node;
}
function _adminGoalsBody() {
  // One set of goals per department (per Isaac, Sep 22): Office Staff is the
  // company goal everything already reads; Door to Door and Technicians are
  // their own objects (same cards, own storage) to be configured from here.
  // Sep 23: Door to Door = per-rep goals set by partners (their own teams);
  // Technicians cleared — Isaac builds that out with the COO.
  const _partnerOnly = !isAdminRole(state.profile?.role) && isPartnerRole(state.profile?.role);
  if (_partnerOnly) state._goalDept = 'd2d';
  const dept = GOAL_DEPTS.find(d => d.id === state._goalDept) || GOAL_DEPTS[0];
  if (dept.id === 'd2d' || dept.id === 'tech') {
    const tabs = _partnerOnly ? null : el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } },
      ...GOAL_DEPTS.map(d => el('button', { class: 'px-3 py-1.5 text-[11px] font-bold transition', style: d.id === dept.id ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { state._goalDept = d.id; mountApp(); } }, d.label)));
    return el('div', { class: 'flex flex-col gap-5' },
      el('div', { class: 'flex items-center justify-between gap-3 flex-wrap' }, el('h2', { class: 'text-xl font-bold' }, 'Goals'), tabs),
      _partnerOnly ? null : deptRevenueGoalCard(dept),
      dept.id === 'tech' ? null : d2dRepGoalsCard(_partnerOnly),
      _partnerOnly ? myTeamInviteCard() : null,
      _partnerOnly ? null : pacerHoursCard(dept.id === 'tech' ? 'techs' : 'd2d'));
  }
  const g = deptGoalObj(dept.id);
  g.amount         = g.amount         ?? 0;
  g.new_amount     = g.new_amount     ?? Math.round(g.amount * 0.75);
  g.renewal_amount = g.renewal_amount ?? Math.round(g.amount * 0.25);
  g.is_reps        = g.is_reps        ?? 5;   // Inside Sales reps (carry the NEW quota)
  g.loyalty_reps   = g.loyalty_reps   ?? 4;   // Loyalty reps (carry the RENEWAL quota)
  // Per-quarter head counts (per Isaac, Sep 23): the /rep quota is the
  // quarter's revenue ÷ the reps on the floor THAT quarter. Seeded from the
  // old single number; edited inside the quota grid.
  if (!Array.isArray(g.is_reps_q)      || g.is_reps_q.length      !== 4) g.is_reps_q      = [0, 1, 2, 3].map(() => Math.max(1, g.is_reps || 1));
  if (!Array.isArray(g.loyalty_reps_q) || g.loyalty_reps_q.length !== 4) g.loyalty_reps_q = [0, 1, 2, 3].map(() => Math.max(1, g.loyalty_reps || 1));
  // Monthly allocation is the source of truth — seeded from the seasonal curve,
  // editable per month, and feeds the IS pacer, dashboard, and Marketing tab.
  if (!Array.isArray(g.monthly_new)     || g.monthly_new.length     !== 12) g.monthly_new     = IS_SEASONAL.map(s => Math.round(g.new_amount * s));
  if (!Array.isArray(g.monthly_renewal) || g.monthly_renewal.length !== 12) g.monthly_renewal = IS_RENEWAL_SEASONAL.map(s => Math.round(g.renewal_amount * s));
  // Seasonal curves are the only monthly input (per Isaac, Oct 15): each month's % of the line's annual target.
  // Monthly dollars = annual target × that month's % — derived, never typed. Seeded once from the stored
  // monthly grid so today's curve carries over exactly.
  const _seedCurve = (arr, def) => { const s = arr.reduce((a, b) => a + (b || 0), 0); return s > 0 ? arr.map(v => (v || 0) / s) : def.slice(); };
  if (!Array.isArray(g.curve_new) || g.curve_new.length !== 12) { g.new_amount = g.monthly_new.reduce((a, b) => a + (b || 0), 0) || g.new_amount || 0; g.curve_new = goalSnapCurve(_seedCurve(g.monthly_new, IS_SEASONAL), true); }
  if (!Array.isArray(g.curve_renewal) || g.curve_renewal.length !== 12) { g.renewal_amount = g.monthly_renewal.reduce((a, b) => a + (b || 0), 0) || g.renewal_amount || 0; g.curve_renewal = goalSnapCurve(_seedCurve(g.monthly_renewal, IS_RENEWAL_SEASONAL), true); }
  // Annual targets stay as set; the monthly grid + quarterly roll-ups follow the curves so existing
  // consumers (IS pacer, dashboard war-room, per-rep math, Marketing) keep reading monthly_new / monthly_renewal.
  const syncDerived = () => {
    g.new_amount = Number(g.new_amount) || 0; g.renewal_amount = Number(g.renewal_amount) || 0;
    // Curves hold exactly what the boxes show (0.1% steps), so the Year sum is the sum you can see
    // (per Isaac, Oct 15 — a seeded 1.96% showed as 2.0% but summed as 99.9%).
    g.curve_new = goalSnapCurve(g.curve_new); g.curve_renewal = goalSnapCurve(g.curve_renewal);   // 0.01% steps
    g.monthly_new     = goalSpreadExact(g.new_amount, g.curve_new);       // whole dollars that add up exactly
    g.monthly_renewal = goalSpreadExact(g.renewal_amount, g.curve_renewal);
    g.amount = g.new_amount + g.renewal_amount;
    const qsum = (arr, q) => (arr[q*3]||0) + (arr[q*3+1]||0) + (arr[q*3+2]||0);
    g.quarterly_new     = [0,1,2,3].map(q => qsum(g.monthly_new, q));
    g.quarterly_renewal = [0,1,2,3].map(q => qsum(g.monthly_renewal, q));
    g.quarterly         = [0,1,2,3].map(q => g.quarterly_new[q] + g.quarterly_renewal[q]);
    const cq = Math.floor(new Date().getMonth() / 3);
    g.is_reps = Math.max(1, g.is_reps_q[cq] || 1); g.loyalty_reps = Math.max(1, g.loyalty_reps_q[cq] || 1);   // legacy single numbers = this quarter
  };
  syncDerived();
  const persist = () => { syncDerived(); saveDemoData(); saveDeptGoal(dept.id); };
  // New annual target → the months re-spread on the line's own curve (its shape is kept).
  const reseed = (which, annual) => {
    if (which === 'new') g.new_amount = Number(annual) || 0; else g.renewal_amount = Number(annual) || 0;
    persist(); mountApp();
  };
  // YTD actuals only exist for the office-staff goal today (the CRM pool the
  // dashboard reads); the other departments show targets without progress.
  const ytd = dept.id === 'office' ? goalYtdRevenue(true) : { total: 0, new: 0, renewal: 0 };
  const tabs = el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } },
    ...GOAL_DEPTS.map(d => el('button', { class: 'px-3 py-1.5 text-[11px] font-bold transition', style: d.id === dept.id ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { state._goalDept = d.id; mountApp(); } }, d.label)));

  // Cleaned up (per Isaac, Nov 18): targets first, the quota grid in two labelled sections, pacer hours last and small.
  return el('div', { class: 'flex flex-col gap-5' },
    el('div', { class: 'flex items-center justify-between gap-3 flex-wrap' }, el('h2', { class: 'text-xl font-bold' }, 'Goals'), tabs),

    // ── Annual targets ──
    el('div', { class: 'card p-5' },
      el('div', { class: 'mb-4' }, el('h3', { class: 'text-base font-bold' }, 'Annual targets · ' + new Date().getFullYear()),
        el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, 'Type the two lines; Total is their sum. Months and quarters below follow each line’s seasonal curve.')),
      el('div', { class: 'grid grid-cols-1 sm:grid-cols-3 gap-4' },
        goalTargetCard(dept.lines.a, g.new_amount, ytd.new, (val) => reseed('new', val)),
        goalTargetCard(dept.lines.b, g.renewal_amount, ytd.renewal, (val) => reseed('renewal', val)),
        goalTargetCard('Total Revenue', g.amount, ytd.total, null, true))),

    // ── Quota grid: monthly allocation + quarterly rollup (per Isaac, Sep 23) ──
    goalMonthlyCard(g, persist, dept),
    pacerHoursCard('office'),
  );
}

// (goalRepCountField removed — unreferenced; settings audit, Sep 30)

// Quarterly rollup with per-rep quota (quarterly amount ÷ rep count) — matches
// the Inside Sales / Loyalty quota blocks in the RIDD quota sheet.
// (goalQuarterlyCard removed — unreferenced; settings audit, Sep 30)

// Monthly allocation grid — New + Renewal editable per month, Total computed.
// This is what the IS pacer / dashboard / Marketing read for projections.
function goalMonthlyCard(g, persist, dept) {
  dept = dept || GOAL_DEPTS[0];
  const lineA = dept.blocks.a, lineB = dept.blocks.b;
  const N = dept.names || {};   // explicit row labels (Office Staff); other depts fall back to the block names
  const M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const usd = (n) => '$' + Math.round(n || 0).toLocaleString();
  const curM = new Date().getMonth();
  // Phone (per Isaac, Sep 23): one month at a time behind a dropdown, defaulting
  // to the current month; the quarterly band shows that month's quarter.
  // Desktop: all 12 months fit the card width — no horizontal scrolling.
  const phone = window.matchMedia('(max-width: 767px)').matches;
  if (state._goalMonth == null) state._goalMonth = curM;
  const months = phone ? [state._goalMonth] : M.map((_, i) => i);
  const quarters = phone ? [Math.floor(state._goalMonth / 3)] : [0, 1, 2, 3];
  if (!window.__goalGridResize) { window.__goalGridResize = true; let _t; window.addEventListener('resize', () => { clearTimeout(_t); _t = setTimeout(() => { if (state.view === 'admin') mountApp(); }, 200); }); }
  // (Monthly $ inputs retired — per Isaac, Oct 15: the curves are the only monthly input.)
  // Editable seasonal curve %: each month's share of its line's annual total.
  // Editing reshapes the curve while HOLDING that line's annual total fixed —
  // the edited month takes the new %, the other months rescale proportionally.
  const reshapeCurve = (arr, m, frac) => {
    frac = Math.max(0, Math.min(1, frac || 0));
    const annual = arr.reduce((a, b) => a + (b || 0), 0);
    if (annual <= 0) return;
    const otherSum = annual - (arr[m] || 0);
    arr[m] = annual * frac;
    const remain = annual * (1 - frac);
    if (otherSum > 0) { const f = remain / otherSum; for (let i = 0; i < arr.length; i++) if (i !== m) arr[i] = (arr[i] || 0) * f; }
    else { const each = remain / (arr.length - 1); for (let i = 0; i < arr.length; i++) if (i !== m) arr[i] = each; }
  };
  // Curve % input (per Isaac, Oct 15): sets just that month — nothing else rescales, so the Year column is the
  // plain sum of the twelve and turns red until it's back to 100%.
  // Curve % input (per Isaac, Oct 15): sets just that month (0.01% steps) — nothing else rescales, so the
  // Year column is the plain sum of the twelve and turns red until it's back to 100%.
  const curveCell = (curve, m) => goalCurveInput(curve, m, () => { persist(); mountApp(); });
  const curveSum = goalCurveSumPct, sumCell = goalCurveSumCell;
  const totNew = g.monthly_new.reduce((a, b) => a + (b || 0), 0);
  const totRen = g.monthly_renewal.reduce((a, b) => a + (b || 0), 0);
  const repsA = (q) => Math.max(1, Number(g.is_reps_q[q]) || 1), repsB = (q) => Math.max(1, Number(g.loyalty_reps_q[q]) || 1);
  const qOf = (m) => Math.floor(m / 3);
  const yrA = [0, 1, 2, 3].reduce((a, q) => a + repsA(q), 0) / 4, yrB = [0, 1, 2, 3].reduce((a, q) => a + repsB(q), 0) / 4;   // year /rep = avg head count
  const repCell = (arr, q) => el('input', {
    type: 'number', min: '1', step: '1', value: Math.max(1, Number(arr[q]) || 1), title: 'Reps on the floor this quarter',
    class: 'text-right text-[11px] rounded border px-1.5 py-1 tabular-nums', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '56px' },
    onchange: (e) => { arr[q] = Math.max(1, parseInt(e.target.value, 10) || 1); persist(); mountApp(); },
  });
  return el('div', { class: 'card p-4' },
    el('div', { class: 'flex items-center justify-between flex-wrap gap-2 mb-3' },
      el('div', {}, el('h3', { class: 'text-base font-bold' }, dept.label + ' quota'),
        el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, 'Type each month’s share of the year (the boxes) and the reps on the floor each quarter; every dollar figure follows from the annual targets above.')),
      phone ? el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
        onchange: (e) => { state._goalMonth = Number(e.target.value); mountApp(); } },
        ...M.map((lbl, m) => el('option', { value: m, selected: m === state._goalMonth }, lbl + (m === curM ? ' (current)' : '')))) : null,
      el('button', { class: 'text-[11px] rounded px-2.5 py-1 border', style: { borderColor: 'var(--border-2)', color: 'var(--text-muted)' },
        onclick: () => { g.curve_new = IS_SEASONAL.slice(); g.curve_renewal = IS_RENEWAL_SEASONAL.slice(); persist(); mountApp(); } },
        '↻ Reset to default curve')),
    // Transposed (per Isaac, Sep 22): months across the top, one row per line
    // — the curve reads left-to-right as a curve. Inputs stay editable in place.
    el('div', { class: 'rounded-lg border', style: { borderColor: 'var(--border)', overflow: 'hidden' } },
      el('table', { class: 'text-xs', style: { width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' } },
        el('colgroup', {}, el('col', { style: { width: phone ? '44%' : '15.5%' } }), ...months.map(() => el('col', {})), el('col', { style: { width: phone ? '28%' : '8%' } })),
        el('thead', { class: 'text-[10px] uppercase tracking-wider text-left', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } },
          el('tr', {}, el('th', { class: 'text-left px-2 py-2 font-semibold whitespace-nowrap' }, ''),
            ...months.map((m) => el('th', { class: 'text-left px-1.5 py-2 font-semibold whitespace-nowrap', style: m === curM ? { color: 'var(--accent)' } : {} }, M[m] + (m === curM ? ' ·' : ''))),
            el('th', { class: 'text-left px-2 py-2 font-semibold whitespace-nowrap', style: { borderLeft: '2px solid var(--border)' } }, 'Year'))),
        el('tbody', {},
          // Grouped rows with short labels (per Isaac, Nov 18): a section line per revenue line, then curve / revenue / per rep.
          ...(() => {
            const groupA = N.curveA ? 'Inside Sales' : lineA, groupB = N.curveB ? 'Loyalty' : lineB;
            const sect = (t) => el('tr', { style: { background: 'var(--card-2)' } }, el('td', { colspan: String(months.length + 2), class: 'px-2 py-1 text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, t));
            const row = ([label, cellOf, yearVal, kind]) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: kind === 'total' ? 'var(--card-2)' : 'transparent', borderTop: kind === 'total' ? '2px solid var(--text)' : undefined } },
              el('td', { class: 'px-2 py-1.5 text-left' + (kind === 'total' ? ' font-black' : kind === 'derived' ? ' font-medium' : ' font-semibold'), style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: kind === 'derived' ? 'var(--text-muted)' : 'var(--text)' } }, label),
              ...months.map((m) => el('td', { class: 'px-1.5 py-1.5 text-left tabular-nums whitespace-nowrap' + (kind === 'total' ? ' font-bold' : ''), style: Object.assign({ overflow: 'hidden', color: kind === 'derived' ? 'var(--text-muted)' : 'var(--text)' }, m === curM ? { background: 'rgba(223,100,58,.06)' } : {}) }, cellOf(m))),
              el('td', { class: 'px-2 py-1.5 text-left tabular-nums font-bold whitespace-nowrap', style: { borderLeft: '2px solid var(--border)', overflow: 'hidden' } }, yearVal));
            return [
              sect(groupA),
              row(['Seasonal curve', (m) => curveCell(g.curve_new, m), sumCell(curveSum(g.curve_new)), 'input']),
              row(['Revenue', (m) => usd(g.monthly_new[m] || 0), usd(totNew), 'value']),
              row(['Per rep', (m) => usd((g.monthly_new[m] || 0) / repsA(qOf(m))), usd(totNew / yrA), 'derived']),
              sect(groupB),
              row(['Seasonal curve', (m) => curveCell(g.curve_renewal, m), sumCell(curveSum(g.curve_renewal)), 'input']),
              row(['Revenue', (m) => usd(g.monthly_renewal[m] || 0), usd(totRen), 'value']),
              row(['Per rep', (m) => usd((g.monthly_renewal[m] || 0) / repsB(qOf(m))), usd(totRen / yrB), 'derived']),
              row(['Total revenue', (m) => usd((g.monthly_new[m] || 0) + (g.monthly_renewal[m] || 0)), usd(totNew + totRen), 'total']),
            ];
          })(),
          // ── Quarterly rollup — each quarter cell spans its three months (3× box) ──
          el('tr', { style: { background: 'var(--card-2)', borderTop: '2px solid var(--border)' } },
            el('th', { class: 'text-left px-2 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: { color: 'var(--text-muted)' } }, 'Quarterly'),
            ...quarters.map(q => el('th', { colspan: phone ? '1' : '3', class: 'text-left px-1.5 py-2 text-[10px] uppercase tracking-wider font-semibold', style: Object.assign({ color: 'var(--text-muted)' }, Math.floor(curM / 3) === q ? { color: 'var(--accent)' } : {}) }, 'Q' + (q + 1) + (Math.floor(curM / 3) === q ? ' ·' : ''))),
            el('th', { class: 'text-left px-2 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: { borderLeft: '2px solid var(--border)', color: 'var(--text-muted)' } }, 'Year')),
          ...(() => {
            const qsum = (arr, q) => (arr[q * 3] || 0) + (arr[q * 3 + 1] || 0) + (arr[q * 3 + 2] || 0);
            const qn = [0, 1, 2, 3].map(q => qsum(g.monthly_new, q)), qr = [0, 1, 2, 3].map(q => qsum(g.monthly_renewal, q));
            const pctOf = (a, t) => (t > 0 ? (a / t * 100).toFixed(1) : '0.0') + '%';   // = the three months' curve % added up
            const groupA = N.curveA ? 'Inside Sales' : lineA, groupB = N.curveB ? 'Loyalty' : lineB;
            const qpct = (curve, q) => (((Number(curve[q * 3]) || 0) + (Number(curve[q * 3 + 1]) || 0) + (Number(curve[q * 3 + 2]) || 0)) * 100).toFixed(1) + '%';
            const sect = (t) => el('tr', { style: { background: 'var(--card-2)' } }, el('td', { colspan: String((phone ? 1 : 12) + 2), class: 'px-2 py-1 text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, t));
            const rows = [
              ['sect', groupA],
              ['Share of year', q => qpct(g.curve_new, q), sumCell(curveSum(g.curve_new)), 'derived'],
              ['Revenue', q => usd(qn[q]), usd(totNew), 'value'],
              ['Reps on the floor', q => repCell(g.is_reps_q, q), (Math.round(yrA * 10) / 10) + ' avg', 'input'],
              ['Quota per rep', q => usd(qn[q] / repsA(q)), usd(totNew / yrA), 'quota'],
              ['sect', groupB],
              ['Share of year', q => qpct(g.curve_renewal, q), sumCell(curveSum(g.curve_renewal)), 'derived'],
              ['Revenue', q => usd(qr[q]), usd(totRen), 'value'],
              ['Reps on the floor', q => repCell(g.loyalty_reps_q, q), (Math.round(yrB * 10) / 10) + ' avg', 'input'],
              ['Quota per rep', q => usd(qr[q] / repsB(q)), usd(totRen / yrB), 'quota'],
              ['Total revenue', q => usd(qn[q] + qr[q]), usd(totNew + totRen), 'total'],
            ];
            return rows.map(([label, cellOf, yearVal, kind]) => label === 'sect' ? sect(cellOf) : el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: kind === 'total' ? 'var(--card-2)' : 'transparent', borderTop: kind === 'total' ? '2px solid var(--text)' : undefined } },
              el('td', { class: 'px-2 py-1.5 text-left' + (kind === 'total' || kind === 'quota' ? ' font-black' : kind === 'derived' ? ' font-medium' : ' font-semibold'), style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: kind === 'derived' ? 'var(--text-muted)' : kind === 'quota' ? 'var(--accent)' : 'var(--text)' } }, label),
              ...quarters.map(q => el('td', { colspan: phone ? '1' : '3', class: 'px-1.5 py-1.5 text-left tabular-nums whitespace-nowrap' + (kind === 'total' || kind === 'quota' ? ' font-bold' : ''), style: Object.assign({ color: kind === 'derived' ? 'var(--text-muted)' : kind === 'quota' ? 'var(--accent)' : 'var(--text)' }, Math.floor(curM / 3) === q ? { background: 'rgba(223,100,58,.06)' } : {}) }, cellOf(q))),
              el('td', { class: 'px-2 py-1.5 text-left tabular-nums font-bold whitespace-nowrap', style: { borderLeft: '2px solid var(--border)' } }, yearVal)));
          })()))));
}

// Helper card for the Goals section — shows target, YTD actual, and a mini progress bar
function goalTargetCard(label, target, actual, onInput, readOnly = false) {
  const pct = target > 0 ? Math.min(1, actual / target) : 0;
  const withCommas = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
  return el('div', { class: 'card-2 rounded-xl border border- p-4 flex flex-col gap-2' },
    el('div', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold' }, label + (readOnly ? '' : ' · annual')),
    readOnly
      ? el('div', { class: 'text-2xl font-black tabular-nums', style: { padding: '6px 0' } }, fmt.usd0(target))
      : el('div', { class: 'relative' },
          el('span', { class: 'absolute left-3 top-1/2 -translate-y-1/2 text-muted- text-base font-bold' }, '$'),
          el('input', {
            type: 'text', inputmode: 'numeric', value: withCommas(target), title: 'Annual target — months and quarters re-spread on this line’s curve',
            class: 'w-full rounded-lg border pl-7 pr-3 py-2 text-xl font-black text-left tabular-nums',
            style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
            onfocus: (e) => { e.target.value = String(Math.round(Number(String(e.target.value).replace(/[^0-9.]/g, '')) || 0)); e.target.select(); },
            onblur: (e) => { e.target.value = withCommas(String(e.target.value).replace(/[^0-9.]/g, '')); },
            onchange: (e) => onInput(parseFloat(String(e.target.value).replace(/[^0-9.]/g, '')) || 0),
          })),
    el('div', { class: 'goal-track', style: { height: '6px' } },
      el('div', { class: 'goal-fill', style: { width: (pct * 100).toFixed(1) + '%' } })),
    el('div', { class: 'flex items-center justify-between text-[11px] tabular-nums' },
      el('span', { class: 'text-muted-' }, fmt.usd0(actual) + ' so far this year'),
      el('span', { class: 'font-bold', style: { color: 'var(--accent)' } }, fmt.pct(pct) + ' of goal')));
}

// (quarterlyMilestonesCard removed — unreferenced; settings audit, Sep 30)

// Sources admin — add a new lead/renewal source, hide one without losing
// the history it produced. Hidden sources drop out of the Sales Log
// dropdown but still resolve on existing sales (so old rows keep showing
// their source name). No delete on purpose — hide is the safe equivalent.
// (adminSources removed — unreferenced; settings audit, Sep 30)

// ── Sales Rep payscales (per Isaac, Sep 2026) ────────────────────────────
// Four ladders — Rookie / Veteran / Elite / Pro — each a list of tiers
// (rate % · retained revenue threshold · what it unlocks). Defaults below
// mirror the whyridd.com payscale pages; admins edit them in place and the
// result syncs through commission_config.d2dPayscales. A rep is put on a
// ladder (or given their own tiers) via profiles.pay_overrides.d2d.
const D2D_PAYSCALE_DEFAULTS = {
  deadline: 'Jan. 31, 2028',
  order: ['rookie', 'veteran', 'elite', 'pro'],
  scales: {
    rookie:  { label: 'Rookie',  requirement: 'Year 1',   tiers: [[22, 30000, ''], [24, 50000, ''], [26, 75000, ''], [28, 110000, 'Half company trip'], [30, 130000, 'Rent covered (single housing) · Company trip'], [32, 150000, 'LDRSHP Retreat'], [34, 200000, 'Ridd Raider Club'], [38, 260000, 'Rent covered (married housing)'], [40, 350000, ''], [45, 450000, ''], [50, 650000, '']] },
    veteran: { label: 'Veteran', requirement: 'Year 2',   tiers: [[30, 50000, ''], [32, 75000, ''], [34, 110000, 'Half company trip'], [36, 130000, 'Rent covered (single housing) · Company trip'], [38, 200000, 'LDRSHP Retreat'], [40, 260000, 'Rent covered (married housing)'], [42, 300000, ''], [46, 350000, 'Ridd Raider Club'], [50, 400000, ''], [55, 500000, ''], [60, 650000, '']] },
    elite:   { label: 'Elite',   requirement: '$150,000', tiers: [[40, 50000, ''], [42, 110000, 'Half company trip'], [44, 130000, 'Rent covered (single housing) · Company trip'], [46, 200000, 'LDRSHP Retreat'], [48, 260000, 'Rent covered (married housing)'], [50, 300000, ''], [54, 400000, 'Ridd Raider Club'], [58, 500000, ''], [60, 650000, ''], [62, 800000, ''], [65, 1000000, '']] },
    pro:     { label: 'Pro',     requirement: '$300,000', tiers: [[45, 50000, ''], [47, 110000, 'Half company trip'], [49, 130000, 'Rent covered (single housing) · Company trip'], [51, 200000, 'LDRSHP Retreat'], [53, 260000, 'Rent covered (married housing)'], [55, 300000, ''], [57, 400000, 'Ridd Raider Club'], [59, 500000, ''], [62, 650000, ''], [64, 800000, ''], [68, 1000000, '']] },
  },
};
function d2dPayscales() {
  const c = commissionConfig();
  if (c.d2dPayscales && c.d2dPayscales.scales) return c.d2dPayscales;
  return JSON.parse(JSON.stringify(D2D_PAYSCALE_DEFAULTS));
}
function saveD2dPayscales(ps) { const c = commissionConfig(); c.d2dPayscales = ps; saveCommissionConfig(c); }
// The ladder a rep is actually on: their own tiers if they have them, else
// the scale they're assigned to, else nothing (admin hasn't placed them).
function d2dLadderFor(profile) {
  const ps = d2dPayscales();
  const o = (profile && profile.pay_overrides && profile.pay_overrides.d2d) || null;
  const scaleId = (o && o.scale) || null;
  const base = scaleId && ps.scales[scaleId] ? ps.scales[scaleId] : null;
  if (!base) return null;
  return { scale: scaleId, label: base.label, requirement: base.requirement, custom: !!(o && Array.isArray(o.tiers) && o.tiers.length), tiers: (o && Array.isArray(o.tiers) && o.tiers.length) ? o.tiers : base.tiers };
}
function adminD2dPayscales() {
  const ps = d2dPayscales();
  const money = (n) => '$' + Math.round(Number(n) || 0).toLocaleString();
  const num = (v) => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; };
  const reps = (state.allProfiles || []).filter(p => p && p.is_active !== false && ['rep_sales', 'rep_partner', 'rep_team_lead'].includes(String(p.role || '')))
    .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
  const repId = state._d2dPayRep || '';
  const rep = repId ? (state.allProfiles || []).find(p => p.id === repId) : null;
  const placed = (state.allProfiles || []).filter(p => p && p.pay_overrides && p.pay_overrides.d2d && p.pay_overrides.d2d.scale);
  if (!ps.order.includes(state._d2dScaleTab)) state._d2dScaleTab = ps.order[0];
  const saveRep = async (d2d) => {
    if (!rep) return;
    const po = Object.assign({}, rep.pay_overrides || {});
    if (d2d && (d2d.scale || (d2d.tiers && d2d.tiers.length))) po.d2d = d2d; else delete po.d2d;
    rep.pay_overrides = Object.keys(po).length ? po : null;
    if (typeof DEMO !== 'undefined' && DEMO) { saveDemoData(); return; }
    const { error } = await supabase.from('profiles').update({ pay_overrides: rep.pay_overrides }).eq('id', rep.id);
    if (error) toast(/pay_overrides/i.test(error.message || '') ? 'Run migrations/20260917_pay_overrides.sql first' : 'Could not save: ' + error.message, 'error');
    else { try { logActivity('pay_override', { detail: rep.full_name + ' payscale: ' + JSON.stringify(d2d || null) }); } catch (e) { /* optional */ } }
  };
  // ── ladder table (shared by the defaults view and the rep view) ──
  const cell = (val, onCommit, o = {}) => el('input', { type: 'text', inputmode: o.text ? 'text' : 'decimal', value: val == null ? '' : String(val), placeholder: o.placeholder || '',
    class: 'rounded-lg border px-2 py-1 text-xs w-full ' + (o.text ? '' : 'text-left tabular-nums font-semibold'),
    style: { borderColor: 'transparent', background: 'transparent', color: o.muted ? 'var(--text-muted)' : 'var(--text)' },
    onfocus: (e) => { e.target.style.borderColor = 'var(--accent)'; e.target.style.background = 'var(--card)'; },
    onblur: (e) => { e.target.style.borderColor = 'transparent'; e.target.style.background = 'transparent'; onCommit(e.target.value); },
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
  const ladderTable = (tiers, onChange, opts = {}) => {
    const body = el('tbody');
    const draw = () => body.replaceChildren(...tiers.map((t, i) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
      el('td', { class: 'px-3 py-1', style: { width: '90px' } }, cell((Number(t[0]) || 0) + '%', (v) => { t[0] = num(v); onChange(); draw(); })),
      el('td', { class: 'px-3 py-1', style: { width: '150px' } }, cell(money(t[1]), (v) => { t[1] = num(v); onChange(); draw(); })),
      el('td', { class: 'px-3 py-1' }, cell(t[2] || '', (v) => { t[2] = v.trim(); onChange(); }, { text: true, placeholder: '—', muted: true })),
      el('td', { class: 'px-3 py-1 text-left tabular-nums font-bold text-[13px]', style: { width: '140px' } }, money(t[0] / 100 * t[1])),
      el('td', { class: 'px-1 py-1 text-right', style: { width: '32px' } }, opts.readonly ? null : el('button', { class: 'text-xs px-1.5', style: { color: 'var(--text-subtle)' }, title: 'Remove tier', onclick: () => { tiers.splice(i, 1); onChange(); draw(); } }, '×')))));
    draw();
    return el('div', { class: 'card overflow-hidden' },
      el('table', { class: 'w-full' },
        el('thead', {}, el('tr', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)', background: 'var(--card-2)' } },
          el('th', { class: 'px-3 py-2 text-left' }, 'Rate %'), el('th', { class: 'px-3 py-2 text-left' }, 'Retained revenue'), el('th', { class: 'px-3 py-2 text-left' }, 'Unlocks'), el('th', { class: 'px-3 py-2 text-left' }, 'Est. earnings'), el('th', {}))),
        body),
      opts.readonly ? null : el('div', { class: 'px-3 py-2 border-t flex items-center gap-2', style: { borderColor: 'var(--border)' } },
        el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => { const last = tiers[tiers.length - 1] || [20, 25000, '']; tiers.push([last[0] + 2, Math.round(last[1] * 1.25 / 1000) * 1000, '']); onChange(); draw(); } }, '+ Add tier'),
        el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Rate applies to retained revenue at or above the threshold. Est. earnings = rate × threshold.')));
  };
  // ── rep picker ──
  const picker = el('div', { class: 'card p-3 flex items-center gap-3 flex-wrap' },
    el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Individual reps'),
    el('select', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', minWidth: '240px' },
      onchange: (e) => { state._d2dPayRep = e.target.value; mountApp(); } },
      el('option', { value: '', selected: !repId }, 'Default ladders — pick a rep to place them…'),
      ...reps.map(p => { const L = d2dLadderFor(p); return el('option', { value: p.id, selected: p.id === repId }, p.full_name + (L ? ' · ' + L.label + (L.custom ? ' (custom)' : '') : ' · not placed')); })),
    el('span', { class: 'text-[10px] ml-auto', style: { color: 'var(--text-subtle)' } }, placed.length + ' of ' + reps.length + ' sales reps placed on a ladder'));
  if (rep) {
    const L = d2dLadderFor(rep);
    const o = Object.assign({}, (rep.pay_overrides && rep.pay_overrides.d2d) || {});
    const scaleSel = el('select', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
      onchange: (e) => { const v = e.target.value; saveRep(v ? { scale: v } : null).then(mountApp); } },
      el('option', { value: '', selected: !L }, '— not placed —'),
      ...ps.order.map(id => el('option', { value: id, selected: L && L.scale === id }, ps.scales[id].label)));
    const head = el('div', { class: 'card p-3 flex items-center gap-3 flex-wrap' },
      el('div', {}, el('div', { class: 'text-sm font-bold' }, rep.full_name), el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, (typeof ROLE_LABEL !== 'undefined' && ROLE_LABEL[rep.role]) || rep.role)),
      el('label', { class: 'flex items-center gap-2 text-[11px] font-semibold' }, 'Payscale', scaleSel),
      L && L.custom ? el('span', { class: 'rounded-full px-2 py-0.5 text-[10px] font-bold', style: { background: 'rgba(223,100,58,.12)', color: 'var(--accent)' } }, 'custom ladder') : null,
      L && L.custom ? el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => { if (confirm('Drop ' + rep.full_name + '’s custom tiers and put them back on the standard ' + L.label + ' ladder?')) saveRep({ scale: L.scale }).then(mountApp); } }, 'Reset to ' + L.label) : null,
      L && !L.custom ? el('span', { class: 'text-[10px] ml-auto', style: { color: 'var(--text-subtle)' } }, 'On the standard ' + L.label + ' ladder — edit any cell below to give them their own.') : null);
    if (!L) return el('div', { class: 'flex flex-col gap-3' }, picker, head, el('div', { class: 'card p-6 text-center text-xs', style: { color: 'var(--text-muted)' } }, 'Pick a payscale above to place ' + rep.full_name + '.'));
    // Editing a cell forks the standard ladder into the rep's own tiers.
    const mine = L.custom ? o.tiers : JSON.parse(JSON.stringify(L.tiers));
    const table = ladderTable(mine, () => { saveRep({ scale: L.scale, tiers: mine }); });
    return el('div', { class: 'flex flex-col gap-3' }, picker, head, table);
  }
  // ── defaults: one tab per scale ──
  const cur = ps.scales[state._d2dScaleTab];
  const tabs = el('div', { class: 'flex items-center gap-1 flex-wrap' },
    ...ps.order.map(id => el('button', { class: 'rounded-full px-3 py-1 text-[11px] font-bold border transition', style: id === state._d2dScaleTab ? { background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'var(--accent)' } : { borderColor: 'var(--border-2)', color: 'var(--text-muted)' }, onclick: () => { state._d2dScaleTab = id; mountApp(); } }, ps.scales[id].label)));
  const meta = el('div', { class: 'card p-3 flex items-center gap-4 flex-wrap' },
    tabs,
    el('span', { class: 'text-[10px] ml-auto', style: { color: 'var(--text-subtle)' } }, placed.filter(p => p.pay_overrides.d2d.scale === state._d2dScaleTab).length + ' reps on ' + cur.label));
  const table = ladderTable(cur.tiers, () => saveD2dPayscales(ps));
  return el('div', { class: 'flex flex-col gap-3 max-w-4xl w-full' }, picker, meta, table);
}

// Admin → Commissions: the rule set behind the Commission Calculator, set per
// REP TYPE (Office Staff / Sales Reps / Technicians). A specific rep's rates can
// still be overridden on the calculator; this is the default for everyone of a
// type. The service→category map is global (one taxonomy for all).
// Save one Pay automation (app_settings.autolog) setting from outside that card — same compare-and-swap as saveAL.
async function _saveAutologPatch(patch) {
  const AL = state._autolog; if (!AL) return;
  Object.assign(AL, patch);
  let r = await saveAppSettingCas('autolog', AL);
  if (r.conflict) {
    const { data } = await supabase.from('app_settings').select('value, updated_at').eq('key', 'autolog').maybeSingle();
    state._autolog = Object.assign({}, (data && data.value) || {}, patch);
    (state._settingsSeen = state._settingsSeen || {}).autolog = (data && data.updated_at) || null;
    r = await saveAppSettingCas('autolog', state._autolog);
  }
  state._autologCache = state._autolog;
  if (!r.ok) toast('Could not save: ' + ((r.error && r.error.message) || 'another admin is editing \u2014 reload and retry'), 'error');
  else { logActivity('config_change', { detail: 'Pay automation: ' + JSON.stringify(patch) }); toast('Saved \u2014 applies on the next sync', 'success'); }
  mountApp();
}
// Service fee commissions (per Isaac, Oct 17): one On / Off for whether reps are paid on service-fee revenue.
function serviceFeeCommissionCard() {
  const AL = state._autolog;
  const on = !AL || AL.pay_service_fees !== false;
  const seg = (v, l) => el('button', { type: 'button', class: 'px-3 py-1 text-[11px] font-bold transition',
    style: (on === v) ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)', background: 'var(--card)' },
    disabled: !AL, onclick: () => { if (on !== v) _saveAutologPatch({ pay_service_fees: v }); } }, l);
  return el('div', { class: 'card p-4 flex items-center justify-between gap-4 flex-wrap' },
    el('div', { class: 'min-w-0' },
      el('div', { class: 'text-sm font-bold' }, 'Pay reps on service fees'),
      el('div', { class: 'text-[11px] text-muted- mt-0.5' }, 'On: the Service Fee on a plan counts toward the seller\u2019s commissionable revenue at the plan rate (it still stays unassigned in FieldRoutes). Off: service fees pay nobody. Either way they count toward ACV. Applies to sales not yet paid out, from the next sync.')),
    AL ? el('div', { class: 'inline-flex rounded-lg border overflow-hidden shrink-0', style: { borderColor: 'var(--border-2)' } }, seg(true, 'On'), seg(false, 'Off'))
       : el('span', { class: 'text-[11px] text-muted-' }, 'loading\u2026'));
}
function adminCommissions() {
  if (!isAdminRole(state.profile?.role)) return emptyCard('Admins only.');
  const pct = (n) => (Math.round((n || 0) * 100) / 100).toFixed(2) + '%';
  const money = (n) => '$' + Math.round(n || 0).toLocaleString();
  if (!COMMISSION_REP_TYPES.includes(state._commRulesTab)) state._commRulesTab = 'Sales Rep';
  const type = state._commRulesTab;
  const cfg = commissionConfig();
  const rules = commissionRulesForType(type);

  const saveTypeRule = (patch) => { const c = commissionConfig(); c.typeRules = Object.assign({}, c.typeRules); c.typeRules[type] = Object.assign({}, c.typeRules[type], patch); saveCommissionConfig(c); mountApp(); };
  const saveTypeMY = (patch) => { const c = commissionConfig(); c.typeRules = Object.assign({}, c.typeRules); const cur = Object.assign({}, c.typeRules[type]); cur.multiYear = Object.assign({}, COMMISSION_MY_DEFAULT, c.multiYear, cur.multiYear, patch); c.typeRules[type] = cur; saveCommissionConfig(c); mountApp(); };
  const saveCat = (svc, val) => { const c = commissionConfig(); c.serviceCategories = Object.assign({}, c.serviceCategories); c.serviceCategories[svc] = val; saveCommissionConfig(c); mountApp(); };

  const lbl = (t) => el('span', { class: 'text-[10px] uppercase tracking-widest text-muted- font-semibold block mb-1' }, t);
  const numField = (label, val, onCommit, opts = {}) => el('label', { class: 'block' }, lbl(label),
    el('input', { type: 'number', step: opts.step || '0.01', value: (val == null ? '' : val),
      class: 'w-full rounded-lg border px-2.5 py-1 text-[11px] text-left tabular-nums', style: { borderColor: 'var(--border-2)' },
      onchange: (e) => onCommit(e.target.value) }));

  const tabs = el('div', { class: 'flex items-center gap-1 border-b flex-wrap', style: { borderColor: 'var(--border)' } },
    ...COMMISSION_REP_TYPES.map(t => {
      const on = type === t;
      return el('button', { class: 'px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap',
        style: { borderBottom: on ? '2px solid var(--accent)' : '2px solid transparent', color: on ? 'var(--text)' : 'var(--text-muted)', marginBottom: '-1px', minHeight: '40px' },
        onclick: () => { state._commRulesTab = t; mountApp(); } }, t === 'Sales Rep' ? 'Sales Reps' : t === 'Technician' ? 'Technicians' : t);
    }));

  const ratesPanel = el('div', { class: 'card p-4' },
    el('div', { class: 'text-sm font-bold mb-1' }, 'Commission rates · ' + type),
    el('div', { class: 'text-[11px] text-muted- mb-3' }, 'Default for every ' + type + '. Pest % is the base; Ancillary and Bundle are multiples of it. Company default: 20% · 0.5× · 1× (every service type pays the full rate; add-ons pay half).'),
    el('div', { class: 'grid grid-cols-3 gap-3' },
      numField('Pest Commission %', rules.pest * 100, v => saveTypeRule({ pest: (parseFloat(v) || 0) / 100 }), { step: '0.5' }),
      numField('Ancillary Multiplier', rules.ancMult, v => saveTypeRule({ ancMult: parseFloat(v) || 0 }), { step: '0.1' }),
      numField('Bundle Multiplier', rules.bundleMult, v => saveTypeRule({ bundleMult: parseFloat(v) || 0 }), { step: '0.1' })),
    el('div', { class: 'text-[11px] text-muted- mt-2' }, '→ Ancillary ' + pct(rules.pest * rules.ancMult * 100) + ' · Bundle ' + pct(rules.pest * rules.bundleMult * 100)));

  const my = rules.multiYear;
  const myPanel = el('div', { class: 'card p-4' },
    el('div', { class: 'text-sm font-bold mb-1' }, 'Multi-year bonus · ' + type),
    el('div', { class: 'text-[11px] text-muted- mb-3' }, 'Above the high threshold: +18mo% on 18-month revenue and +24mo% on 24-month. Below the low threshold: a penalty on all revenue.'),
    el('div', { class: 'grid grid-cols-2 sm:grid-cols-5 gap-3' },
      numField('High % >', my.hiPct, v => saveTypeMY({ hiPct: parseFloat(v) || 0 }), { step: '1' }),
      numField('Low % ≥', my.loPct, v => saveTypeMY({ loPct: parseFloat(v) || 0 }), { step: '1' }),
      numField('18mo +%', my.rate18, v => saveTypeMY({ rate18: parseFloat(v) || 0 }), { step: '0.5' }),
      numField('24mo +%', my.rate24, v => saveTypeMY({ rate24: parseFloat(v) || 0 }), { step: '0.5' }),
      numField('Penalty %', my.penalty, v => saveTypeMY({ penalty: parseFloat(v) || 0 }), { step: '0.5' })));

  // Global service → category map (one taxonomy for everyone).
  const svcAgg = new Map();
  for (const r of (state.reportingSubscriptions || [])) { const s = r.subscription || '(blank)'; svcAgg.set(s, (svcAgg.get(s) || 0) + (Number(r.subscription_contract_value) || 0)); }
  const svcList = [...svcAgg.entries()].sort((a, b) => (cfg.serviceCategories[a[0]] ? 1 : 0) - (cfg.serviceCategories[b[0]] ? 1 : 0) || b[1] - a[1]);
  const catSelect = (svc) => { const cur = cfg.serviceCategories[svc] || ''; return el('select', { class: 'rounded-lg border px-2.5 py-1 text-[11px]', style: { borderColor: 'var(--border-2)' }, onchange: (e) => saveCat(svc, e.target.value) },
    ...[['', 'Unclassified'], ['pest', 'Pest'], ['bundle', 'Bundle'], ['ancillary', 'Ancillary'], ['exclude', 'Exclude']].map(([v, t]) => el('option', { value: v, selected: cur === v }, t))); };
  const svcPanel = el('div', { class: 'card p-4' },
    el('div', { class: 'text-sm font-bold mb-1' }, 'Service → category map (global)'),
    el('div', { class: 'text-[11px] text-muted- mb-3' }, 'Tag each service so its revenue lands in Pest, Bundle, or Ancillary. Applies to every rep type.'),
    svcList.length === 0
      ? el('div', { class: 'rounded-lg border border-dashed p-6 text-center text-xs text-muted-', style: { borderColor: 'var(--border-2)' } }, 'No services loaded yet — open the Reporting tab once so the snapshot loads, then come back.')
      : el('div', { class: 'flex flex-col divide-y', style: { borderColor: 'var(--border)' } },
          ...svcList.slice(0, 80).map(([svc, rev]) => el('div', { class: 'flex items-center gap-4 gap-3 py-2' },
            el('div', { class: 'min-w-0' }, el('div', { class: 'text-sm font-medium truncate' }, svc), el('div', { class: 'text-[11px] text-muted-' }, money(rev))),
            catSelect(svc)))));

  // Office Staff = Inside Sales reps, who log accounts in-app and are paid on
  // the Inside Sales Pay-Tab model (upfront % by contract type, below-min,
  // PIF/commercial overrides, flat renewal $, quarter-end backend + close-rate
  // bonus). That's a different animal from the CRM pest/bundle model the D2D
  // Sales Reps and Technicians use, so this tab renders the pay-settings editor.
  const isOfficeStaff = (type === 'Office Staff');
  const isTechnician  = (type === 'Technician');
  const body = isOfficeStaff
    ? adminPricingSimple()
    : isTechnician
      ? el('div', { class: 'card p-10 text-center' },
          el('div', { class: 'text-sm font-semibold mb-1' }, 'No Technician commission rules yet'),
          el('div', { class: 'text-xs text-muted-' }, 'Rules for Technicians haven’t been set up. They’ll be added here later.'))
      : el('div', { class: 'flex flex-col gap-4' }, adminD2dPayscales(), (() => {
          // Backend pay-stub rules (settings audit, Sep 30): the D2D Pay tab's
          // stub reads these (rates, multi-year, attrition, service categories)
          // but their editors were never shown — values were frozen.
          const open = !!state._commAdvOpen;
          const attr = el('div', { class: 'card p-4' },
            el('div', { class: 'text-sm font-bold mb-1' }, 'Estimated attrition'),
            el('div', { class: 'text-[11px] text-muted- mb-3' }, 'Held back from Total Commission on the D2D pay stub until the Jan 31 lock; after it, the actual canceled accounts replace the estimate. A rep can be set differently on their stub.'),
            el('div', { class: 'grid grid-cols-2 sm:grid-cols-4 gap-3' }, numField('Attrition %', cfg.attritionPct, v => { const c = commissionConfig(); c.attritionPct = Math.max(0, parseFloat(v) || 0); saveCommissionConfig(c); mountApp(); }, { step: '0.5' })));
          return el('div', { class: 'flex flex-col gap-3' },
            el('button', { class: 'text-left text-[11px] font-bold uppercase tracking-widest', style: { color: 'var(--text-subtle)', minHeight: '40px' }, onclick: () => { state._commAdvOpen = !open; mountApp(); } }, (open ? '▾ ' : '▸ ') + 'Advanced · backend pay stub (rates, multi-year, attrition, service categories)'),
            ...(open ? [ratesPanel, myPanel, attr, svcPanel] : []));
        })());   // Sales Reps: the four payscale ladders + per-rep assignment (per Isaac)

  return el('div', { class: 'flex flex-col gap-4' },
    el('div', {},
      el('h2', { class: 'text-lg font-bold' }, 'Commissions & payroll'),
      isOfficeStaff ? null : el('p', { class: 'text-xs text-muted-' }, type === 'Sales Rep'
          ? 'Sales Rep payscales \u2014 the Rookie / Veteran / Elite / Pro ladders (rate by retained revenue). Pick a rep to put them on a ladder or give them their own. Backend pay-stub rules are under Advanced.'
          : 'Commission rules by rep type. The Commission Calculator uses these; a specific rep can still be overridden there.')),
    serviceFeeCommissionCard(),   // every rep type (per Isaac, Oct 17)
    tabs,
    body,
    // Plaibook close rates by rep + the user ↔ Plaibook match (per Isaac, Nov 11). Folded shut by default (Dec 15 2026).
    !(isOfficeStaff && typeof closeRatesCard === 'function') ? null : el('button', { class: 'text-left text-[11px] font-bold uppercase tracking-widest', style: { color: 'var(--text-subtle)', minHeight: '40px' }, onclick: () => { state._payCloseOpen = !state._payCloseOpen; mountApp(); } }, (state._payCloseOpen ? '\u25be ' : '\u25b8 ') + 'Close rates by rep'),
    isOfficeStaff && state._payCloseOpen && typeof closeRatesCard === 'function' ? closeRatesCard() : null);
}

// ── Office Staff commissions — ONE plain metrics table (per Isaac): every
// rule the pay engine reads, as a label + value, edited in place. Modifiers
// are shown RELATIVE to the base Upfront % (commercial −3.5, OTS −2, upsell
// +3) exactly like the comp sheet, and written back to the absolute rates
// the engine stores. The old sectioned editor (adminPricing) is kept for
// reference but no longer rendered.
function adminPricingSimple() {
  const s = ensurePaySettings();
  const validCtIds = new Set(state.contractTypes.map(ct => ct.id));
  if (!s.contract_commissions) s.contract_commissions = state.contractTypes.map(ct => ({ contract_type_id: ct.id, name: ct.name, rate: 7.0 }));
  else s.contract_commissions = s.contract_commissions.filter(cc => validCtIds.has(cc.contract_type_id));
  s.below_min_multiplier = s.below_min_multiplier ?? 50;
  s.commercial_multiplier = s.commercial_multiplier ?? 50;
  if (!Array.isArray(s.close_rate_tiers) || !s.close_rate_tiers.length) s.close_rate_tiers = [{ min_close_rate: 60, rate: 3.0 }, { min_close_rate: 50, rate: 2.0 }];
  if (s.close_rate_tiers.length < 2) s.close_rate_tiers.push({ min_close_rate: 50, rate: 2.0 });
  const persist = () => { saveDemoData(); saveAppSettings(); };
  const isStd = (cc) => /month/i.test(cc.name) && !/upsell|one\s*time/i.test(cc.name);
  const num = (v) => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; };
  const r2 = (n) => Math.round(n * 100) / 100;

  // ── Per-rep overrides (per Isaac): pick a rep, edit THEIR column; blank
  // = inherits the default live. Stored on profiles.pay_overrides, read by
  // effectivePaySettings() everywhere pay is computed.
  // Only the selling office-staff user types (per Isaac, Nov 3): Inside Sales and Loyalty, incl. leads —
  // no admins, no 'Office Staff - Office' (non-selling), active only.
  const reps = (state.allProfiles || []).filter(p => p && p.is_active !== false && ['rep_office', 'rep_office_lead', 'rep_loyalty', 'rep_loyalty_lead'].includes(String(p.role || '')))
    .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
  const withOverrides = (state.allProfiles || []).filter(p => p && p.pay_overrides && typeof p.pay_overrides === 'object' && Object.keys(p.pay_overrides).length);
  const repId = state._payOverrideRep || '';
  const rep = repId ? (state.allProfiles || []).find(p => p.id === repId) : null;
  const ov = rep ? ((rep.pay_overrides && typeof rep.pay_overrides === 'object') ? rep.pay_overrides : {}) : null;
  const saveOverrides = async (next) => {
    if (!rep) return;
    const clean = {};
    for (const [k, v] of Object.entries(next || {})) { if (v == null) continue; if (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length) continue; clean[k] = v; }
    rep.pay_overrides = Object.keys(clean).length ? clean : null;
    // Upfront % override also lands on the legacy per-profile rate so the
    // commercial path (half of the rep's OWN upfront) follows it.
    if (clean.upfront_pct != null) rep.upfront_commission_rate = Number(clean.upfront_pct) / 100;
    if (typeof DEMO !== 'undefined' && DEMO) { saveDemoData(); return; }
    const patch = { pay_overrides: rep.pay_overrides };
    if (clean.upfront_pct != null) patch.upfront_commission_rate = rep.upfront_commission_rate;
    const { error } = await supabase.from('profiles').update(patch).eq('id', rep.id);
    if (error) toast(/pay_overrides/i.test(error.message || '') ? 'Run migrations/20260917_pay_overrides.sql first' : 'Could not save: ' + error.message, 'error');
    else { try { logActivity('pay_override', { detail: rep.full_name + ': ' + JSON.stringify(clean) }); } catch (e) { /* optional */ } }
  };
  // Effective (default + rep) view, so the rep column shows what they actually get.
  const eff = () => (rep && typeof effectivePaySettings === 'function') ? effectivePaySettings(rep.id) : s;
  const stdOf = (S) => { const c = (S.contract_commissions || []).find(isStd); return c ? Number(c.rate) : 7; };
  const ccOf = (S, re) => { const c = (S.contract_commissions || []).find(cc => re.test(cc.name)); return c ? Number(c.rate) : null; };

  // Row spec: label · unit · hint · default get/set (writes appSettings) ·
  // override key + get/set on the override object (relative values are
  // converted to the absolute rate the engine stores).
  const rows = [
    ['section', 'Base pay'],
    { label: 'Upfront %', unit: '%', hint: 'Base upfront commission on 12 / 18 / 24-month contracts.',
      get: () => stdOf(s), set: (v) => { for (const cc of s.contract_commissions) if (isStd(cc)) cc.rate = v; },
      oget: () => ov.upfront_pct, oset: (v) => { ov.upfront_pct = v; }, oeff: () => stdOf(eff()) },
    { label: 'Close Rate %', unit: '%', hint: 'Close rate needed for the full close-rate bonus.',
      get: () => s.close_rate_tiers[0].min_close_rate, set: (v) => { s.close_rate_tiers[0].min_close_rate = v; },
      oget: () => ov.close_min, oset: (v) => { ov.close_min = v; }, oeff: () => eff().close_rate_tiers[0].min_close_rate },
    ['section', 'Passed Audit tiers'],
    { label: 'Passed Audit Pay %', unit: '%', hint: 'Share of the upfront commission paid at the top Passed Audit % tier.',
      get: () => (s.upfront_tiers[0] || {}).pay, set: (v) => { if (s.upfront_tiers[0]) s.upfront_tiers[0].pay = v; },
      oget: () => (ov.upfront_tiers || [])[0] && ov.upfront_tiers[0].pay, oset: (v) => { ov.upfront_tiers = (ov.upfront_tiers || s.upfront_tiers.map(t => ({ ...t }))); ov.upfront_tiers[0].pay = v; }, oeff: () => (eff().upfront_tiers[0] || {}).pay },
    { label: 'Passed Audit Tier', unit: '%+', hint: '% of commissionable accounts flagged Passed Audit to reach the top tier.',
      get: () => (s.upfront_tiers[0] || {}).min, set: (v) => { if (s.upfront_tiers[0]) s.upfront_tiers[0].min = v; },
      oget: () => (ov.upfront_tiers || [])[0] && ov.upfront_tiers[0].min, oset: (v) => { ov.upfront_tiers = (ov.upfront_tiers || s.upfront_tiers.map(t => ({ ...t }))); ov.upfront_tiers[0].min = v; }, oeff: () => (eff().upfront_tiers[0] || {}).min },
    ...((s.upfront_tiers || []).slice(1).map((t, i) => ({ label: 'Passed Audit Tier ' + (i + 2) + ' (≥ ' + t.min + '%)', unit: '%', hint: 'Pays this % of the upfront commission at ≥ ' + t.min + '% passed audit.',
      get: () => t.pay, set: (v) => { t.pay = v; },
      oget: () => (ov.upfront_tiers || [])[i + 1] && ov.upfront_tiers[i + 1].pay, oset: (v) => { ov.upfront_tiers = (ov.upfront_tiers || s.upfront_tiers.map(x => ({ ...x }))); if (ov.upfront_tiers[i + 1]) ov.upfront_tiers[i + 1].pay = v; }, oeff: () => ((eff().upfront_tiers || [])[i + 1] || {}).pay }))),
    ['section', 'Rate modifiers \u00b7 points on top of Upfront %'],
    { label: 'PIF Modifier', unit: 'pts', hint: 'Added to the base rate when the customer pays in full (7 + 5 = 12%).',
      get: () => s.pif_modifier ?? 5, set: (v) => { s.pif_modifier = v; }, oget: () => ov.pif_modifier, oset: (v) => { ov.pif_modifier = v; }, oeff: () => eff().pif_modifier ?? 5 },
    { label: 'Commercial Modifier', unit: 'pts', hint: 'Relative to Upfront %. −3.5 means commercial pays 3.5% on a 7% base (half).',
      get: () => r2(stdOf(s) * ((s.commercial_multiplier ?? 50) / 100) - stdOf(s)), set: (v) => { const b = stdOf(s) || 7; s.commercial_multiplier = r2(((b + v) / b) * 100); },
      oget: () => ov.commercial_multiplier == null ? undefined : r2(stdOf(eff()) * (ov.commercial_multiplier / 100) - stdOf(eff())), oset: (v) => { const b = stdOf(eff()) || 7; ov.commercial_multiplier = r2(((b + v) / b) * 100); }, oeff: () => r2(stdOf(eff()) * ((eff().commercial_multiplier ?? 50) / 100) - stdOf(eff())) },
    { label: 'OTS Modifier', unit: 'pts', hint: 'Relative to Upfront %. One-time services: −2 = 5%.',
      get: () => r2((ccOf(s, /one\s*time/i) ?? 5) - stdOf(s)), set: (v) => { for (const cc of s.contract_commissions) if (/one\s*time/i.test(cc.name)) cc.rate = r2(stdOf(s) + v); },
      oget: () => ov.ots_rate == null ? undefined : r2(ov.ots_rate - stdOf(eff())), oset: (v) => { ov.ots_rate = r2(stdOf(eff()) + v); }, oeff: () => r2((ccOf(eff(), /one\s*time/i) ?? 5) - stdOf(eff())) },
    { label: 'Upsell Modifier', unit: 'pts', hint: 'Relative to Upfront %. Upsells: +3 = 10%.',
      get: () => r2((ccOf(s, /upsell/i) ?? 10) - stdOf(s)), set: (v) => { for (const cc of s.contract_commissions) if (/upsell/i.test(cc.name)) cc.rate = r2(stdOf(s) + v); },
      oget: () => ov.upsell_rate == null ? undefined : r2(ov.upsell_rate - stdOf(eff())), oset: (v) => { ov.upsell_rate = r2(stdOf(eff()) + v); }, oeff: () => r2((ccOf(eff(), /upsell/i) ?? 10) - stdOf(eff())) },
    { label: 'Below Min Pay Modifier', unit: '%', hint: 'Below-minimum accounts pay this % of the normal commission.',
      get: () => s.below_min_multiplier, set: (v) => { s.below_min_multiplier = v; }, oget: () => ov.below_min_multiplier, oset: (v) => { ov.below_min_multiplier = v; }, oeff: () => eff().below_min_multiplier },
    ['section', 'Close-rate bonus'],
    { label: 'Close Rate Bonus %', unit: '%', hint: 'Bonus on subscription revenue at the full close rate.',
      get: () => s.close_rate_tiers[0].rate, set: (v) => { s.close_rate_tiers[0].rate = v; }, oget: () => ov.close_rate, oset: (v) => { ov.close_rate = v; }, oeff: () => eff().close_rate_tiers[0].rate },
    { label: 'Close Rate Tier 2 (≥ ' + s.close_rate_tiers[1].min_close_rate + '%)', unit: '%', hint: 'Bonus at the second close-rate tier.',
      get: () => s.close_rate_tiers[1].rate, set: (v) => { s.close_rate_tiers[1].rate = v; }, oget: () => ov.close2_rate, oset: (v) => { ov.close2_rate = v; }, oeff: () => (eff().close_rate_tiers[1] || {}).rate },
    ['section', 'Quarter-end backend'],
    { label: '18 Mo Backend Bonus %', unit: '%', hint: 'Quarter-end backend on 18-month revenue.',
      get: () => s.multi_year_rate_18, set: (v) => { s.multi_year_rate_18 = v; }, oget: () => ov.multi_year_rate_18, oset: (v) => { ov.multi_year_rate_18 = v; }, oeff: () => eff().multi_year_rate_18 },
    { label: '24 Mo Backend Bonus %', unit: '%', hint: 'Quarter-end backend on 24-month revenue.',
      get: () => s.multi_year_rate_24, set: (v) => { s.multi_year_rate_24 = v; }, oget: () => ov.multi_year_rate_24, oset: (v) => { ov.multi_year_rate_24 = v; }, oeff: () => eff().multi_year_rate_24 },
    { label: 'Renewal Backend Bonus', unit: '%', hint: 'Quarter-end backend on renewal revenue.',
      get: () => s.renewal_backend_rate, set: (v) => { s.renewal_backend_rate = v; }, oget: () => ov.renewal_backend_rate, oset: (v) => { ov.renewal_backend_rate = v; }, oeff: () => eff().renewal_backend_rate },
    ['section', 'Renewal flat pay'],
    ...([['m12', 'Upfront 12-Mo Pay', '12-month'], ['m18', 'Upfront 18-Mo Pay', '18-month'], ['m24', 'Upfront 24-Mo Pay', '24-month'], ['pif', 'Upfront PIF Pay', 'paid in full']].map(([k, label, what]) => ({ label, unit: '$', hint: 'Flat pay per serviced renewal-source account, ' + what + '.',
      get: () => s.renewal_flat[k], set: (v) => { s.renewal_flat[k] = v; },
      oget: () => (ov.renewal_flat || {})[k], oset: (v) => { ov.renewal_flat = ov.renewal_flat || {}; ov.renewal_flat[k] = v; }, oeff: () => (eff().renewal_flat || {})[k] }))),
  ];
  const fmt = (v, unit) => v == null || v === '' ? '' : unit === 'n' ? String(Math.round(Number(v))) : unit === '$' ? '$' + Number(v).toFixed(2) : (unit === 'pts' ? (v > 0 ? '+' : '') + Number(v).toFixed(2) + '%' : Number(v).toFixed(2) + (unit === '%+' ? '% +' : '%'));
  const cellInput = (get, set, unit, hint, placeholder) => el('input', { type: 'text', inputmode: 'decimal', value: fmt(get(), unit), placeholder: placeholder || '', title: hint,
    class: 'text-right tabular-nums font-semibold rounded-lg border px-2 py-1 text-xs w-full',
    style: { borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)', maxWidth: '120px' },
    onfocus: (e) => { e.target.style.borderColor = 'var(--accent)'; e.target.style.background = 'var(--card)'; const v = get(); e.target.value = v == null ? '' : String(v); e.target.select(); },
    onblur: (e) => { set(e.target.value.trim() === '' ? null : num(e.target.value)); e.target.style.borderColor = 'transparent'; e.target.style.background = 'transparent'; },
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = fmt(get(), unit); e.target.blur(); } },
  });
  const body = el('tbody');
  const draw = () => {
    body.replaceChildren(...rows.map(r => {
      if (Array.isArray(r)) return el('tr', {}, el('td', { colspan: rep ? '4' : '3', class: 'px-3 pt-3 pb-1.5 text-[10px] uppercase tracking-widest font-bold', style: { background: 'var(--card-2)', color: 'var(--text-muted)', borderTop: '1px solid var(--border)' } }, r[1]));
      const defIn = cellInput(r.get, (v) => { if (v != null) { r.set(v); persist(); } draw(); }, r.unit, r.hint);
      // Label + its hint in sentence case, then the value boxes right beside it (left-justified; the last
      // column is a filler so nothing is pushed to the far edge of the card) — per Isaac, Nov 3.
      const cells = [
        el('td', { class: 'px-3 py-1.5', style: { width: '320px' } },
          el('div', { class: 'text-xs font-semibold' }, r.label),
          r.hint ? el('div', { class: 'text-[11px]', style: { color: 'var(--text-subtle)', lineHeight: '1.3' } }, r.hint) : null),
        el('td', { class: 'px-3 py-1 text-left', style: { width: '130px' } }, defIn),
      ];
      if (rep) {
        const has = r.oget() != null;
        const ovIn = cellInput(r.oget, (v) => {
          if (v == null) { r.oset(undefined); for (const k of Object.keys(ov)) if (ov[k] === undefined) delete ov[k]; }
          else r.oset(v);
          saveOverrides(ov).then(draw);
        }, r.unit, r.hint, fmt(r.oeff(), r.unit));
        if (has) { ovIn.style.color = 'var(--accent)'; ovIn.style.background = 'rgba(223,100,58,.08)'; }
        cells.push(el('td', { class: 'px-3 py-1 text-left', style: { width: '150px' } },
          el('div', { class: 'flex items-center gap-1' },
            ovIn,
            has ? el('button', { class: 'text-[10px] px-1.5 rounded', style: { color: 'var(--text-muted)' }, title: 'Back to default', onclick: () => { r.oset(undefined); for (const k of Object.keys(ov)) if (ov[k] === undefined) delete ov[k]; if (ov.renewal_flat && !Object.keys(ov.renewal_flat).length) delete ov.renewal_flat; saveOverrides(ov).then(draw); } }, '×') : null)));
      }
      cells.push(el('td', {}));   // filler
      return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, ...cells);
    }));
  };
  draw();
  // ── Per-rep pay-stub amounts (moved here from Edit User, per Isaac):
  // fixed additives stored straight on the profile, no company default.
  const stubFields = [
    ['other_pay_amount',       'Other Pay',       'Fixed extra pay added to Total Upfront Pay each period.'],
    ['loyalty_pay_amount',     'Loyalty Pay',     'Fixed loyalty pay added each period.'],
    ['golden_phone_amount',    'Golden Phone',    'Office-staff Golden Phone royalty (sales-rep typed users only).'],
    ['loyalty_royalty_amount', 'Loyalty Royalty', 'Loyalty Royalty (loyalty-rep typed users only).'],
  ];
  const stubTable = rep ? (() => {
    const saveField = async (k, v) => {
      rep[k] = v == null ? 0 : v;
      if (typeof DEMO !== 'undefined' && DEMO) { saveDemoData(); return; }
      const { error } = await supabase.from('profiles').update({ [k]: rep[k] }).eq('id', rep.id);
      if (error) toast('Could not save: ' + error.message, 'error');
      else { try { logActivity('pay_override', { detail: rep.full_name + ': ' + k + ' = ' + rep[k] }); } catch (e) { /* optional */ } }
    };
    // Close rate comes from Plaibook now (per Isaac, Nov 7) — read-only here; Configurations → Close rates to refresh.
    const closeIn = el('span', { class: 'text-[11px] tabular-nums', style: typeof repCloseRate === 'function' && repCloseRate(rep) ? { fontWeight: '600' } : { color: '#DC2626' }, title: 'Plaibook\u2019s close rate for this rep (sold \u00f7 qualified). No seat in Plaibook = No Close Rate, no close-rate bonus.' },
      typeof closeRateLabel === 'function' ? closeRateLabel(rep) : '\u2014');
    return el('div', { class: 'card overflow-hidden' }, el('table', { class: 'w-full' },
      el('thead', {}, el('tr', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } },
        el('th', { class: 'px-3 py-2 text-left', style: { width: '320px' } }, 'Pay stub \u00b7 ' + rep.full_name),
        el('th', { class: 'px-3 py-2 text-left' }, 'Amount'))),
      el('tbody', {},
        el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'px-3 py-1.5 text-xs font-semibold whitespace-nowrap' }, 'Close rate'),
          el('td', { class: 'px-3 py-1 text-left' }, closeIn)),
        ...stubFields.map(([k, label, hint]) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'px-3 py-1.5' }, el('div', { class: 'text-xs font-semibold' }, label), el('div', { class: 'text-[11px]', style: { color: 'var(--text-subtle)' } }, hint)),
          el('td', { class: 'px-3 py-1 text-left' },
            cellInput(() => (Number(rep[k]) || 0) === 0 ? null : Number(rep[k]), (v) => saveField(k, v), '$', hint, '$0.00')))))));
  })() : null;
  // ── The rulebook (per Isaac, Dec 15 2026: Option A of the mockups) — one row per KIND OF SALE, and the columns
  // answer what it pays upfront, what it pays on the backend, when it becomes payable and when the backend locks.
  // Every box edits the SAME stored setting the old one-row-per-setting table edits (that table is kept, folded
  // shut, under "All settings"); nothing about how pay is calculated changes here. With a rep picked, a box with a
  // per-rep version edits that rep's override (orange = custom) and the rest read as plain numbers.
  const R = (label) => rows.find(x => !Array.isArray(x) && (x.label === label || x.label.indexOf(label) === 0));
  const AL = state._autolog || null;
  const BKO = ((AL && AL.backend) || {}).office || {};
  const saveLock = (f, d) => (v) => { const n = Math.max(1, parseInt(v, 10) || d); _saveAutologPatch({ backend: Object.assign({}, (state._autolog || {}).backend || {}, { office: Object.assign({}, ((state._autolog || {}).backend || {}).office || {}, { [f]: n }) }) }); };
  const X = {
    commercial: { unit: '%', get: () => s.commercial_multiplier ?? 50, set: (v) => { s.commercial_multiplier = v; }, oget: () => ov.commercial_multiplier, oset: (v) => { ov.commercial_multiplier = v; }, oeff: () => eff().commercial_multiplier ?? 50 },
    oneTime:    { unit: '%', get: () => s.one_time_multiplier ?? 50, set: (v) => { s.one_time_multiplier = v; } },
    addon:      { unit: '%', get: () => addonPayRules().office_rate, set: (v) => { setAddonPayRules({ office_rate: v }); logActivity('config_change', { detail: 'Add-on pay, Inside Sales: ' + v + '%' }); }, save: () => {} },
    addonLock:  { unit: 'n', get: () => addonPayRules().lock_invoices, set: (v) => { const n = Math.max(1, parseInt(v, 10) || 4); setAddonPayRules({ lock_invoices: n }); logActivity('config_change', { detail: 'Add-on lock: ' + n + ' paid invoices' }); }, save: () => {} },
    minPaid:    AL ? { unit: '$', get: () => Number(AL.office_min_paid ?? 39), set: (v) => { _saveAutologPatch({ office_min_paid: Math.max(0, Number(v) || 0) }); }, save: () => {}, remount: false } : null,
    lockNew:    AL ? { unit: 'n', get: () => BKO.paid_invoices ?? 4, set: saveLock('paid_invoices', 4), save: () => {}, remount: false } : null,
    lockRen:    AL ? { unit: 'n', get: () => BKO.paid_invoices_renewal ?? 2, set: saveLock('paid_invoices_renewal', 2), save: () => {}, remount: false } : null,
    lockPps:    AL ? { unit: 'n', get: () => BKO.paid_invoices_per_service ?? 2, set: saveLock('paid_invoices_per_service', 2), save: () => {}, remount: false } : null,
  };
  const dimS = { color: 'var(--text-muted)' }, noneS = { color: 'var(--text-subtle)' };
  const bx = (r, w, fallback) => {
    if (!r) return el('span', { class: 'text-xs font-semibold tabular-nums' }, fallback || '');
    let i;
    if (rep && r.oget) {
      const has = r.oget() != null;
      i = cellInput(r.oget, (v) => { if (v == null) { r.oset(undefined); for (const k of Object.keys(ov)) if (ov[k] === undefined) delete ov[k]; if (ov.renewal_flat && !Object.keys(ov.renewal_flat).length) delete ov.renewal_flat; } else r.oset(v); saveOverrides(ov).then(() => mountApp()); }, r.unit, '', fmt(r.oeff(), r.unit));
      if (has) { i.style.color = 'var(--accent)'; i.style.background = 'rgba(223,100,58,.08)'; i.style.borderColor = 'var(--accent)'; }
    } else if (rep) {
      return el('span', { class: 'text-xs font-semibold tabular-nums', title: 'Same for every rep' }, fmt(r.get(), r.unit));
    } else {
      const was = Number(r.get());
      i = cellInput(r.get, (v) => { if (v == null || Number(v) === was) { i.value = fmt(r.get(), r.unit); i.style.borderColor = 'var(--border)'; i.style.background = 'var(--card)'; return; }   // untouched: nothing is saved
        r.set(v); (r.save || persist)(); if (r.remount !== false) mountApp(); }, r.unit, '');
    }
    i.style.width = (w || 70) + 'px'; i.style.textAlign = 'center'; i.classList.remove('w-full');
    return i;
  };
  const tx = (t, st) => el('span', { class: 'text-xs', style: st || dimS }, t);
  const grp = (...kids) => el('span', { class: 'inline-flex items-center', style: { gap: '6px', whiteSpace: 'nowrap' } }, ...kids);
  const grpW = (...kids) => el('span', { class: 'inline-flex items-center flex-wrap', style: { gap: '6px' } }, ...kids);
  const kd = (t) => el('td', { class: 'px-3 py-2 text-xs font-bold whitespace-nowrap' }, t);
  const td = (kid, extra) => el('td', Object.assign({ class: 'px-3 py-2' }, extra || {}), kid);
  const rtr = (...cells) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, ...cells);
  const RF = (k) => R({ m12: 'Upfront 12-Mo Pay', m18: 'Upfront 18-Mo Pay', m24: 'Upfront 24-Mo Pay', pif: 'Upfront PIF Pay' }[k]);
  const rulebook = el('div', { class: 'card overflow-hidden' }, el('div', { class: 'scroll-x' }, el('table', { class: 'w-full', style: { minWidth: '720px' } },
    el('thead', {}, el('tr', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } },
      ...['Kind of sale', 'Upfront', 'Backend', 'Payable when', 'Backend locks after'].map(t => el('th', { class: 'px-3 py-2 text-left whitespace-nowrap' }, t)))),
    el('tbody', {},
      rtr(kd('New account \u00b7 12 mo'), td(bx(R('Upfront %'))), td(tx('\u2014', noneS)),
        td(grp(tx('Initial of'), bx(X.minPaid, 70, '$39.00'), tx('paid')), { rowspan: '3' }), td(grp(bx(X.lockNew, 44, '4'), tx('paid invoices')), { rowspan: '3' })),
      rtr(kd('New account \u00b7 18 mo'), td(tx('same')), td(bx(R('18 Mo Backend Bonus %')))),
      rtr(kd('New account \u00b7 24 mo+'), td(tx('same')), td(bx(R('24 Mo Backend Bonus %')))),
      rtr(kd('Paid in full'), td(grp(tx('rate'), bx(R('PIF Modifier')))), td(tx('none', noneS)), td(tx('Paid in Full box checked')), td(tx('\u2014', noneS))),
      rtr(kd('Commercial'), td(grp(bx(X.commercial), tx('of rate'))), td(tx('as its term')), td(tx('as a new account')), td(tx('as a new account'))),
      rtr(kd('One-time service'), td(grp(bx(X.oneTime), tx('of rate'))), td(tx('none', noneS)), td(tx('as a new account')), td(tx('\u2014 straight to History', noneS))),
      rtr(kd('Below minimums'), td(grp(bx(R('Below Min Pay Modifier')), tx('of normal'))), td(tx('full')), td(tx('as a new account')), td(tx('as its term'))),
      rtr(kd('Upsell / add-on'), td(grp(bx(X.addon), tx('at the base rate'))), td(tx('none', noneS)), td(tx('Rep assigned on the add-on')), td(grp(bx(X.addonLock, 44), tx('paid invoices')))),
      rtr(kd('Renewal'), td(grpW(bx(RF('m12'), 64), bx(RF('m18'), 64), bx(RF('m24'), 64), bx(RF('pif'), 64), tx('12 / 18 / 24 / PIF'))), td(bx(R('Renewal Backend Bonus'))), td(tx('Next service or invoice paid')), td(grp(bx(X.lockRen, 44, '2'), tx('paid invoices')))),
      rtr(kd('Pay per service'), td(tx('as a new account')), td(tx('as its term')), td(tx('as a new account')), td(grp(bx(X.lockPps, 44, '2'), tx('paid invoices'))))))));
  // Tier strips: Passed Audit (share of the upfront paid) and the backend bonus (close rate for Inside Sales from
  // Plaibook, save rate for Loyalty from RevHawk; same tiers).
  const chipS = { border: '1px solid var(--border-2)', borderRadius: '999px', padding: '3px 10px', background: 'var(--card)', gap: '6px' };
  const chip = (...kids) => el('span', { class: 'inline-flex items-center text-xs', style: chipS }, ...kids);
  const mini = (title, ...kids) => el('div', { class: 'card p-3 flex flex-col gap-2', style: { flex: '1 1 300px', minWidth: '0' } },
    el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, title),
    el('div', { class: 'flex items-center flex-wrap', style: { gap: '6px' } }, ...kids));
  const _ut = s.upfront_tiers || [];
  const tierStrip = el('div', { class: 'flex flex-wrap gap-3' },
    mini('Passed Audit tier \u00b7 share of upfront paid',
      ...(_ut[0] ? [chip(tx('\u2265'), bx(R('Passed Audit Tier'), 64), tx('\u2192'), bx(R('Passed Audit Pay %'), 70))] : []),
      ..._ut.slice(1).map((t, i) => chip(tx(Number(t.min) > 0 ? '\u2265 ' + t.min + '% \u2192' : 'below \u2192', { color: 'var(--text)' }), bx(R('Passed Audit Tier ' + (i + 2)), 70)))),
    mini('Backend bonus \u00b7 close rate (Inside Sales) \u00b7 save rate (Loyalty)',
      chip(tx('\u2265'), bx(R('Close Rate %'), 64), tx('\u2192'), bx(R('Close Rate Bonus %'), 64)),
      chip(tx('\u2265 ' + s.close_rate_tiers[1].min_close_rate + '% \u2192', { color: 'var(--text)' }), bx(R('Close Rate Tier 2'), 64)),
      chip(tx('below \u2192 none'))));
  const advOpen = !!state._payAdvOpen;
  const head = el('thead', {}, el('tr', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } },
    el('th', { class: 'px-3 py-2 text-left' }, 'Metric'),
    el('th', { class: 'px-3 py-2 text-left' }, 'Default'),
    rep ? el('th', { class: 'px-3 py-2 text-left', style: { color: 'var(--accent)' } }, rep.full_name) : null,
    el('th', {})));
  const picker = el('div', { class: 'card p-3 flex items-center gap-3 flex-wrap' },
    el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Individual overrides'),
    el('select', {
      class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer',
      style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', minWidth: '220px' },
      onchange: (e) => { state._payOverrideRep = e.target.value; mountApp(); },
    },
      el('option', { value: '', selected: !repId }, 'Defaults only — pick a rep to customize…'),
      ...reps.map(p => el('option', { value: p.id, selected: p.id === repId }, p.full_name + (p.pay_overrides && Object.keys(p.pay_overrides || {}).length ? ' · custom' : '')))),
    withOverrides.length ? el('div', { class: 'flex items-center gap-1.5 flex-wrap ml-auto' },
      el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, withOverrides.length + ' with custom pay:'),
      ...withOverrides.map(p => el('button', { class: 'rounded-full px-2 py-0.5 text-[10px] font-semibold border', style: { borderColor: p.id === repId ? 'var(--accent)' : 'var(--border-2)', color: p.id === repId ? 'var(--accent)' : 'var(--text)' }, onclick: () => { state._payOverrideRep = p.id; mountApp(); } }, p.full_name)))
      : el('span', { class: 'text-[10px] ml-auto', style: { color: 'var(--text-subtle)' } }, 'No rep has custom pay — everyone is on the defaults.'));
  return el('div', { class: 'flex flex-col gap-3 w-full commission-config' },
    picker,
    rulebook,
    tierStrip,
    stubTable,
    el('button', { class: 'text-left text-[11px] font-bold uppercase tracking-widest', style: { color: 'var(--text-subtle)', minHeight: '40px' }, onclick: () => { state._payAdvOpen = !advOpen; mountApp(); } }, (advOpen ? '\u25be ' : '\u25b8 ') + 'All settings'),
    !advOpen ? null : el('div', { class: 'card overflow-hidden' }, el('table', { class: 'w-full' }, head, body)),
    !advOpen ? null : el('div', { class: 'text-[11px]', style: { color: 'var(--text-subtle)' } },
      rep ? 'Type in ' + rep.full_name + '’s column to override a metric (orange = custom). Clear it or hit × to fall back to the default. Blank cells show the default they inherit.'
          : 'Click a default to edit; saves when you tab or click away. Modifiers are points relative to Upfront %. Pick a rep above to give them different numbers.'));
}

// (adminPricing removed — unreferenced; settings audit, Sep 30)



// ── Usage (Sep 2026): how people actually use the app ─────────────────────
// Reads usage_summary() (migrations/20260921_app_events.sql). Page usage,
// time on page, render speed, actions, feature adoption, errors, abandoned
// modals, searches, time-to-complete — so the next improvements come from
// behaviour, not intuition.
function adminUsage() {
  if (!isAdminRole(state.profile?.role)) return emptyCard('Admins only.');
  const days = [7, 30, 90].includes(Number(state._usageDays)) ? Number(state._usageDays) : 30;
  const key = 'd' + days;
  state._usage = state._usage || {};
  const cached = state._usage[key];
  if (!cached && !state._usageLoading && typeof supabase !== 'undefined' && supabase) {
    state._usageLoading = true;
    supabase.rpc('usage_summary', { days }).then(({ data, error }) => {
      state._usageLoading = false;
      state._usage[key] = error ? { error: error.message } : (data || {});
      if (state.view === 'admin' && state.adminSection === 'usage') mountApp();
    });
  }
  // usage_events (30 days) feeds Not seen in 7 days and the feedback notes. adoptionCard
  // owns the cached load, so call it into a throwaway host to trigger it (Dec 2026 cleanup).
  try { if (typeof adoptionCard === 'function') adoptionCard(document.createElement('div')); } catch (e) { /* best-effort */ }
  const evRows = (state._usageStats && state._usageStats.rows) || [];
  const wrap = el('div', { class: 'flex flex-col gap-4' });
  wrap.append(el('div', { class: 'flex items-center justify-between gap-3 flex-wrap' },
    el('div', {}, el('h2', { class: 'text-lg font-bold' }, 'Usage'), el('div', { class: 'text-[11px] text-muted-' }, 'Recorded by the app itself. Rows older than 90 days are pruned.')),
    el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } },
      ...[7, 30, 90].map(d => el('button', { class: 'px-2.5 py-1 text-[11px] font-bold transition', style: d === days ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { state._usageDays = d; mountApp(); } }, 'Last ' + d + ' days')))));
  if (!cached) { wrap.append(emptyCard('Loading usage…')); return wrap; }
  if (cached.error) {
    wrap.append(el('div', { class: 'card p-6 text-sm' }, el('div', { class: 'font-bold mb-1' }, 'Usage data is not available yet'),
      el('div', { class: 'text-[11px] text-muted-' }, /usage_summary|app_events/.test(cached.error) ? 'Run migrations/20260921_app_events.sql in Supabase — the app starts recording the moment the table exists.' : cached.error)));
    return wrap;
  }
  const u = cached;
  const secs = (n) => { n = Number(n) || 0; return n >= 60 ? Math.round(n / 60) + ' min' : n + ' s'; };
  const pageName = (v) => (v.name || '?') + (v.sub ? ' · ' + v.sub : '');
  const totalErrors = (u.errors || []).reduce((a, v) => a + (Number(v.n) || 0), 0);
  const todayIso = new Date().toISOString().slice(0, 10);
  const daily = u.daily || [];
  const todayRow = daily.find(d => String(d.d || '').slice(0, 10) === todayIso);
  const dayAgo = Date.now() - 86400000;
  const activeToday = todayRow ? Number(todayRow.users) || 0 : (evRows.length ? new Set(evRows.filter(r => new Date(r.at).getTime() >= dayAgo).map(r => r.profile_id)).size : null);

  // ── Top: chart + tiles ──
  const tile = (label, v, sub) => el('div', { class: 'card p-4' }, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, label), el('div', { class: 'font-display text-2xl sm:text-3xl mt-1 tabular-nums' }, v), sub ? el('div', { class: 'text-[11px] text-muted- mt-0.5' }, sub) : null);
  const mx = Math.max(1, ...daily.map(d => Number(d.users) || 0));
  const chart = el('div', { class: 'card p-4 flex flex-col gap-2', style: { flex: '1.5 1 360px', minWidth: 0 } },
    el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, 'Active users by day'),
    daily.length ? el('div', { class: 'flex items-end gap-1', style: { height: '130px', borderBottom: '1px solid var(--border)' } }, ...daily.map(d => {
      const dt = new Date(String(d.d).slice(0, 10) + 'T12:00:00'); const wk = dt.getDay() === 0 || dt.getDay() === 6;
      return el('div', { class: 'flex-1', title: d.d + ' · ' + d.users + ' users · ' + d.views + ' views', style: { height: Math.max(2, Math.round((Number(d.users) || 0) / mx * 126)) + 'px', background: 'var(--accent)', opacity: wk ? 0.4 : 1, minWidth: '3px' } });
    })) : el('div', { class: 'text-xs text-muted- italic py-8 text-center' }, 'Nothing recorded yet.'),
    daily.length ? el('div', { class: 'flex justify-between text-[10px] text-muted-' }, el('span', {}, String(daily[0].d).slice(5, 10)), el('span', {}, 'weekends in a lighter bar'), el('span', {}, String(daily[daily.length - 1].d).slice(5, 10))) : null);
  wrap.append(el('div', { class: 'flex gap-4 flex-wrap' }, chart,
    el('div', { class: 'grid gap-3 grid-cols-2', style: { flex: '1 1 300px' } },
      tile('Active today', activeToday == null ? '—' : fmt.int(activeToday)),
      tile('Active · 7 days', fmt.int(u.active_users_7d || 0)),
      tile('Active · ' + days + ' days', fmt.int(u.active_users || 0)),
      tile('Sessions', fmt.int(u.sessions || 0), 'sign-ins / app opens'))));

  // ── Needs attention: ranked from this period's data, no thresholds ──
  const att = [];
  const topErr = (u.errors || [])[0];
  if (topErr) att.push(['Most frequent error', (topErr.name || '?') + ' · ' + fmt.int(topErr.n) + ' times · ' + fmt.int(topErr.users) + ' users' + (topErr.last ? ' · last ' + new Date(topErr.last).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')]);
  const modalsAb = (u.modals || []).filter(m => (m.opened || 0) > 0).map(m => Object.assign({}, m, { ab: Math.max(0, (m.opened || 0) - (m.completed || 0)) })).filter(m => m.ab > 0).sort((a2, b2) => (b2.ab / b2.opened) - (a2.ab / a2.opened) || b2.ab - a2.ab);
  if (modalsAb[0]) att.push(['Leakiest flow', modalsAb[0].name + ' · ' + Math.round(modalsAb[0].ab / modalsAb[0].opened * 100) + '% abandoned · ' + fmt.int(modalsAb[0].opened) + ' opened']);
  const slow = (u.views || []).filter(v => (Number(v.n) || 0) >= 2 && Number(v.render_ms) > 0).sort((a2, b2) => Number(b2.render_ms) - Number(a2.render_ms))[0];
  if (slow) att.push(['Slowest page', pageName(slow) + ' · ' + (Number(slow.render_ms) || 0) + ' ms median render · ' + fmt.int(slow.n) + ' views']);
  const rare = (u.views || []).slice().sort((a2, b2) => (Number(a2.n) || 0) - (Number(b2.n) || 0) || (Number(a2.users) || 0) - (Number(b2.users) || 0))[0];
  if (rare) att.push(['Barely opened', pageName(rare) + ' · ' + fmt.int(rare.n) + ' views · ' + fmt.int(rare.users) + ' users']);
  wrap.append(el('div', { class: 'card p-4', style: { background: 'var(--card-2)' } },
    el('div', { class: 'flex items-center justify-between gap-2' }, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, 'Needs attention · ranked from this period’s data'), el('div', { class: 'text-[11px] text-muted-' }, 'Errors: ' + fmt.int(totalErrors))),
    att.length ? el('div', { class: 'mt-2' }, ...att.map(([k, v]) => el('div', { class: 'flex gap-3 py-1.5 border-t text-[12px]', style: { borderColor: 'var(--border)' } }, el('b', { style: { flex: '0 0 130px' } }, k), el('span', { style: { overflowWrap: 'anywhere' } }, v))))
      : el('div', { class: 'text-xs text-muted- italic mt-2' }, 'Nothing to flag yet.')));

  // ── Tables ──
  const th = (t, right) => el('th', { class: 'px-2 py-1.5 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (t, right) => el('td', { class: 'px-2 py-1.5 tabular-nums ' + (right ? 'text-right whitespace-nowrap' : 'text-left'), style: right ? {} : { overflowWrap: 'anywhere' } }, t);
  const table = (title, sub, heads, rows, empty, extra) => el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-4 py-3 border-b flex items-center justify-between gap-2 flex-wrap', style: { borderColor: 'var(--border)' } }, el('div', {}, el('h3', { class: 'text-base font-bold' }, title), sub ? el('div', { class: 'text-[11px] text-muted-' }, sub) : null), extra || null),
    rows.length ? el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs frozen-table', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, ...heads.map(([h, r]) => th(h, r)))),
      el('tbody', {}, ...rows.map(r => el('tr', { class: 'border-t', 'data-name': String(r[0][0] || '').toLowerCase(), style: { borderColor: 'var(--border)' } }, ...r.map(([v, right]) => td(v, right)))))))
      : el('div', { class: 'px-4 py-6 text-center text-xs text-muted- italic' }, empty || 'Nothing recorded yet.'));
  const tab = state._usageTab || 'pages';
  const tabs = [['pages', 'Pages & features'], ['people', 'People'], ['workflows', 'Workflows'], ['problems', 'Problems']];
  wrap.append(el('div', { class: 'flex gap-1 flex-wrap border-b', style: { borderColor: 'var(--border)' } }, ...tabs.map(([id, l]) => el('button', {
    class: 'px-4 py-2 text-[13px] font-semibold', style: { borderBottom: '3px solid ' + (tab === id ? 'var(--accent)' : 'transparent'), color: tab === id ? 'var(--text)' : 'var(--text-muted)', marginBottom: '-1px' },
    onclick: () => { state._usageTab = id; mountApp(); } }, l, id === 'problems' && totalErrors ? el('span', { class: 'ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded-full', style: { background: 'rgba(220,38,38,.12)', color: '#DC2626' } }, String(fmt.int(totalErrors))) : null))));

  if (tab === 'pages') {
    const sortKey = state._usagePageSort || 'n';
    const allPages = (u.views || []).slice().sort((a2, b2) => sortKey === 'name' ? pageName(a2).localeCompare(pageName(b2)) : (Number(b2[sortKey]) || 0) - (Number(a2[sortKey]) || 0));
    const showAll = state._usagePagesAll === true;
    const shown = showAll ? allPages : allPages.slice(0, 12);
    const search = el('input', { type: 'search', placeholder: 'Search pages', class: 'rounded-lg border px-2.5 py-1 text-[12px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', minWidth: '160px' },
      oninput: (e) => { const q = e.target.value.trim().toLowerCase(); wrap.querySelectorAll('tr[data-name]').forEach(tr => { if (tr.closest('[data-pages]')) tr.style.display = !q || tr.getAttribute('data-name').includes(q) ? '' : 'none'; }); } });
    const sortSel = el('select', { class: 'rounded-lg border px-2 py-1 text-[12px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (e) => { state._usagePageSort = e.target.value; mountApp(); } },
      ...[['n', 'Views'], ['users', 'Users'], ['sec', 'Avg time'], ['render_ms', 'Render'], ['name', 'Name']].map(([v, l]) => el('option', { value: v, selected: v === sortKey }, 'Sort: ' + l)));
    const pages = table('Pages', 'Views, distinct users, average time on page and median render time.', [['Page'], ['Views', 1], ['Users', 1], ['Avg time', 1], ['Render', 1]],
      shown.map(v => [[pageName(v)], [fmt.int(v.n), 1], [fmt.int(v.users), 1], [secs(v.sec), 1], [(Number(v.render_ms) || 0) + ' ms', 1]]), null, el('div', { class: 'flex items-center gap-2 flex-wrap' }, search, sortSel));
    pages.setAttribute('data-pages', '1');
    wrap.append(pages);
    if (allPages.length > 12) wrap.append(el('button', { class: 'self-start rounded-lg border px-3 py-1.5 text-[11px] font-bold', style: { borderColor: 'var(--border-2)' }, onclick: () => { state._usagePagesAll = !showAll; mountApp(); } }, showAll ? 'Show 12' : 'Show all ' + allPages.length + ' pages'));
    // Feature adoption: bar per feature (share of active users who used it at least once).
    wrap.append(el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b', style: { borderColor: 'var(--border)' } }, el('h3', { class: 'text-base font-bold' }, 'Feature adoption'), el('div', { class: 'text-[11px] text-muted-' }, 'Share of active users who used each feature at least once.')),
      (u.adoption || []).length ? el('div', {}, ...(u.adoption || []).map(a => el('div', { class: 'px-4 py-2 border-t flex items-center gap-3 text-xs', style: { borderColor: 'var(--border)' } },
        el('div', { style: { flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' } }, a.name),
        el('div', { style: { flex: '1 1 160px', height: '8px', borderRadius: '4px', background: 'var(--card-2)', overflow: 'hidden' } }, el('div', { style: { width: Math.min(100, Number(a.pct) || 0) + '%', height: '100%', background: 'var(--accent)' } })),
        el('div', { class: 'tabular-nums text-right', style: { flex: '0 0 90px' } }, fmt.int(a.users) + ' · ' + (Number(a.pct) || 0) + '%')))) : el('div', { class: 'px-4 py-6 text-center text-xs text-muted- italic' }, 'Nothing recorded yet.')));
    const sOpen = state._usageSearchOpen === true;
    wrap.append(el('div', { class: 'card overflow-hidden' },
      el('button', { class: 'w-full flex items-center justify-between gap-3 px-4 py-3 text-left', onclick: () => { state._usageSearchOpen = !sOpen; mountApp(); } },
        el('div', {}, el('div', { class: 'text-sm font-bold' }, 'Searches'), el('div', { class: 'text-[11px] text-muted-' }, 'Where people type to find things.')), el('span', { class: 'text-[11px] text-muted-' }, sOpen ? '▲' : '▼')),
      sOpen ? el('div', { class: 'px-4 pb-4' }, table('', null, [['Search box'], ['Searches', 1], ['Users', 1]], (u.searches || []).map(a => [[String(a.name || '').replace(/^search:/, '')], [fmt.int(a.n), 1], [fmt.int(a.users), 1]]))) : null));
  }

  if (tab === 'people') {
    wrap.append(table('By role', 'Who is using the app.', [['Role'], ['Users', 1], ['Views', 1]],
      (u.by_role || []).map(r => [[(typeof ROLE_LABEL !== 'undefined' && ROLE_LABEL[r.role]) || r.role], [fmt.int(r.users), 1], [fmt.int(r.views), 1]])));
    // Not seen in 7 days: active profiles with no usage_events row in the last 7 days (events cover the last 30).
    if (!evRows.length) wrap.append(emptyCard('Loading who has been active…'));
    else {
      const wk = Date.now() - 7 * 86400000, last = new Map();
      evRows.forEach(r => { const t = new Date(r.at).getTime(); if (!last.has(r.profile_id) || t > last.get(r.profile_id)) last.set(r.profile_id, t); });
      const quiet = (state.allProfiles || []).filter(p => p.is_active !== false && p.full_name && !((last.get(p.id) || 0) >= wk))
        .sort((a2, b2) => (last.get(a2.id) || 0) - (last.get(b2.id) || 0) || a2.full_name.localeCompare(b2.full_name));
      wrap.append(table('Not seen in 7 days', 'Active accounts with no activity in the last 7 days (activity is checked over the last 30).', [['Name'], ['Role'], ['Last seen', 1]],
        quiet.map(p => [[p.full_name], [(typeof ROLE_LABEL !== 'undefined' && ROLE_LABEL[p.role]) || p.role || '—'], [last.get(p.id) ? new Date(last.get(p.id)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'over 30 days ago', 1]]), 'Everyone active has been seen this week.'));
    }
  }

  if (tab === 'workflows') {
    wrap.append(el('div', { class: 'grid gap-4', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' } },
      table('Actions', 'Workflow completions: audits, staging, payroll runs, save attempts, exports, drills, filters.', [['Action'], ['Times', 1], ['Users', 1]],
        (u.actions || []).slice(0, 40).map(a => [[(a.name || '?') + (a.sub ? ' · ' + a.sub : '')], [fmt.int(a.n), 1], [fmt.int(a.users), 1]])),
      table('Time to complete', 'Median seconds from opening the page to completing the action on it.', [['Action'], ['Median', 1], ['Samples', 1]],
        (u.time_to || []).map(a => [[a.name], [secs(a.median_sec), 1], [fmt.int(a.n), 1]]))));
    const mrows = (u.modals || []).map(m => { const ab = Math.max(0, (m.opened || 0) - (m.completed || 0)); return { m, ab, pct: m.opened ? Math.round(ab / m.opened * 100) : 0 }; }).sort((a2, b2) => b2.pct - a2.pct || b2.ab - a2.ab);
    wrap.append(table('Modals', 'Opened vs completed, leakiest first — the gap is abandonment.', [['Modal'], ['Opened', 1], ['Completed', 1], ['Abandoned', 1], ['Abandoned %', 1], ['Avg open', 1]],
      mrows.map(({ m, ab, pct }) => [[m.name], [fmt.int(m.opened), 1], [fmt.int(m.completed), 1], [fmt.int(ab), 1], [pct + '%', 1], [secs(m.sec), 1]])));
  }

  if (tab === 'problems') {
    wrap.append(table('Errors', 'Uncaught errors and failed renders, most frequent first.', [['Error'], ['Times', 1], ['Users', 1], ['Last', 1]],
      (u.errors || []).map(e => [[e.name], [fmt.int(e.n), 1], [fmt.int(e.users), 1], [e.last ? new Date(e.last).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—', 1]]), 'No errors recorded.'));
  }

  // ── Feedback notes (usage_events, last 30 days) ──
  const fbRows = evRows.filter(r => r.event === 'feedback');
  if (fbRows.length) {
    const nameOf = (id) => ((state.allProfiles || []).find(p => p.id === id) || {}).full_name || 'Unknown';
    wrap.append(el('div', { class: 'card p-4' },
      el('div', { class: 'flex items-center justify-between gap-2' }, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold text-muted-' }, 'Feedback · last three'),
        typeof openAdoptionDrill === 'function' ? el('button', { class: 'text-[11px] font-bold', style: { color: 'var(--accent)' }, onclick: () => openAdoptionDrill('feedback', evRows, { since: 0, title: 'Feedback · last 30 days', sub: 'everything sent through the feedback button' }) }, 'See all 30 days (' + fbRows.length + ')') : null),
      ...fbRows.slice(0, 3).map(r => el('div', { class: 'mt-2 text-[11px] rounded-lg border px-3 py-2', style: { borderColor: 'var(--border)' } }, el('span', { class: 'font-bold' }, nameOf(r.profile_id) + ': '), r.detail || ''))));
  }
  return wrap;
}


// ── Door to Door goals (per Isaac, Sep 23): a table of every sales rep on the
// viewer's teams — partners / team leads see the teams they lead (Settings →
// Users → Teams led + their own Manage Teams team), admins see everyone
// grouped by team. Revenue goal feeds the Individual pacer
// (profiles.annual_revenue_goal); the other goals live in profiles.year_goals
// {accounts, acv, retained_pct, other}. Saved through the set_rep_goals RPC so
// a partner can write their reps' rows without profile-wide update rights.
function d2dRepGoalsCard(partnerOnly) {
  const year = new Date().getFullYear();
  // Goals sit behind the profiles self-read policy, so a partner's roster
  // rows don't carry them — pull them once through rep_goals_all() and merge.
  if (state._repGoalsLoaded === undefined && !DEMO && supabase) {
    state._repGoalsLoaded = false;
    supabase.rpc('rep_goals_all').then(({ data }) => {
      state._repGoalsLoaded = true;
      if (!data) return;
      const by = new Map(data.map(r => [r.id, r]));
      (state.allProfiles || []).forEach(p => { const r = by.get(p.id); if (r) { p.annual_revenue_goal = r.annual_revenue_goal; p.year_goals = r.year_goals || {}; } });
      mountApp();
    }).catch(() => { state._repGoalsLoaded = true; });
  }
  // Goals for roster reps WITHOUT an app account (rep_name_goals, by name).
  if (state._repNameGoalsYear !== year && !DEMO && supabase) {
    state._repNameGoalsYear = year; state._repNameGoals = state._repNameGoals || {};
    supabase.from('rep_name_goals').select('name,revenue,goals').eq('year', year).then(({ data }) => {
      state._repNameGoals = {}; (data || []).forEach(r => { state._repNameGoals[r.name] = { annual_revenue_goal: r.revenue, year_goals: r.goals || {} }; });
      mountApp();
    }).catch(() => {});
  }
  const reach = partnerOnly ? myReachTeams() : null;
  const _sig = (n) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const _teamOf = (n) => (typeof getRepTeam === 'function' && (getRepTeam(n) || (typeof getCanonicalRepName === 'function' ? getRepTeam(getCanonicalRepName(n)) : ''))) || '';
  // Active in the app AND active in Manage Teams (per Isaac, Sep 23).
  const _mtActive = (n) => { if (typeof isRepActive !== 'function') return true; const c = (typeof getCanonicalRepName === 'function') ? getCanonicalRepName(n) : n; return isRepActive(n) || (c !== n && isRepActive(c)); };
  const profBySig = new Map();
  (state.allProfiles || []).forEach(p => { if (p.full_name) profBySig.set(_sig(p.full_name), p); });
  // Every rep Manage Teams assigns to a team (per Isaac, Sep 24 — Grayson
  // sees ALL of the Dawgs, not just the ones with an app login) + any app
  // D2D profile. A profile row carries its goals on the profile; a
  // roster-only row keeps them in rep_name_goals under the CRM name.
  const seen = new Set(), reps = [];
  const push = (name, p) => {
    const key = _sig(name); if (!key || seen.has(key)) return; seen.add(key);
    const team = _teamOf(name) || (p ? _teamOf(p.full_name) : '');
    if (reach && !(team && reach.has(team))) return;
    const disp = p ? p.full_name : (typeof flipLastFirst === 'function' ? flipLastFirst(name) : name);
    const g = p ? p : ((state._repNameGoals || {})[name] || { annual_revenue_goal: 0, year_goals: {} });
    reps.push({ p, name, disp, team, g });
  };
  Object.keys(state._indicatorRepTeam || {}).forEach(n => { if (_mtActive(n)) push(n, profBySig.get(_sig(n)) || null); });
  (state.allProfiles || []).filter(p => p.is_active !== false && slackTypeOfProfile(p) === 'd2d' && _mtActive(p.full_name)).forEach(p => push(p.full_name, p));
  reps.sort((a, b) => (a.team || 'zzz').localeCompare(b.team || 'zzz') || a.disp.localeCompare(b.disp));
  const usd = (n) => '$' + Math.round(n || 0).toLocaleString();
  const save = async (r, patch) => {
    const g = r.g;
    const yg = Object.assign({}, g.year_goals || {}, patch.year_goals || {});
    const rev = patch.annual_revenue_goal != null ? patch.annual_revenue_goal : (Number(g.annual_revenue_goal) || 0);
    if (DEMO || !supabase) { g.annual_revenue_goal = rev; g.year_goals = yg; saveDemoData(); return; }
    const { error } = r.p
      ? await supabase.rpc('set_rep_goals', { target: r.p.id, revenue: rev, goals: yg })
      : await supabase.rpc('set_rep_name_goals', { yr: year, nm: r.name, revenue: rev, goals: yg });
    if (error) { toast(/set_rep_goals|set_rep_name_goals|rep_name_goals/.test(String(error.message)) ? 'Run migrations/20260924_rep_name_goals.sql in Supabase first' : ('Could not save: ' + error.message), 'error'); return; }
    g.annual_revenue_goal = rev; g.year_goals = yg;
    if (!r.p) (state._repNameGoals = state._repNameGoals || {})[r.name] = g;
    logActivity('config_change', { detail: 'Rep goals · ' + r.disp + ' · ' + JSON.stringify(patch) });
    toast('Saved', 'success');
  };
  const inp = (val, onSave, o = {}) => el('input', Object.assign({
    type: 'text', inputmode: o.text ? 'text' : 'decimal', value: val == null || val === '' ? '' : String(val), placeholder: o.placeholder || '',
    class: 'text-left text-[11px] rounded border px-1.5 py-1 tabular-nums', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '100%', minWidth: '0' },
    onchange: (e) => onSave(o.text ? e.target.value.trim() : (parseFloat(e.target.value.replace(/[^0-9.]/g, '')) || 0)),
  }));
  const th = (t) => el('th', { class: 'text-left px-2 py-2 text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, t);
  // Revenue goal = Accounts × ACV (per Isaac, Oct 15): type any two, the third fills in. Retained % and
  // Other goal retired (any stored values are kept). The derived one shows in grey and stays editable —
  // typing in it makes it one of the two you set, and the oldest of the other two becomes the derived one.
  const COLS = [['Revenue goal', 'annual_revenue_goal'], ['Accounts', 'accounts'], ['ACV', 'acv']];
  const repRow = (r) => {
    const g = r.g;
    const cur = () => { const yg = g.year_goals || {}; return { rev: Number(g.annual_revenue_goal) || 0, accounts: Number(yg.accounts) || 0, acv: Number(yg.acv) || 0 }; };
    const entered = () => { const yg = g.year_goals || {}; if (Array.isArray(yg.goal_set)) return yg.goal_set.slice(0, 2);
      const v = cur(); return ['rev', 'accounts', 'acv'].filter(k => v[k] > 0).slice(0, 2); };
    const fmtV = (k, v) => !v ? '' : k === 'accounts' ? String(Math.round(v * 10) / 10) : Math.round(v).toLocaleString();
    const boxes = {};
    const paint = () => { const v = cur(), set = entered(); const der = set.length === 2 ? ['rev', 'accounts', 'acv'].find(k => !set.includes(k)) : null;
      for (const k of ['rev', 'accounts', 'acv']) { const b = boxes[k]; b.value = fmtV(k, v[k]); const d = k === der && v[k] > 0;
        b.style.color = d ? 'var(--text-muted)' : 'var(--text)'; b.style.fontStyle = d ? 'italic' : 'normal'; b.style.background = d ? 'var(--card-2)' : 'var(--card)';
        b.title = d ? 'Worked out from the other two (Revenue goal = Accounts × ACV) — type here to set it instead' : ''; } };
    const edit = (k, val) => {
      const v = cur(); v[k] = Number(val) || 0;
      let set = entered().filter(x => x !== k); if (v[k] > 0) set = [k, ...set]; set = set.slice(0, 2);
      if (set.length === 2) { const der = ['rev', 'accounts', 'acv'].find(x => !set.includes(x));
        if (der === 'rev') v.rev = v.accounts * v.acv;
        else if (der === 'accounts') v.accounts = v.acv > 0 ? Math.round(v.rev / v.acv * 10) / 10 : 0;
        else v.acv = v.accounts > 0 ? Math.round(v.rev / v.accounts * 100) / 100 : 0; }
      Promise.resolve(save(r, { annual_revenue_goal: Math.round(v.rev * 100) / 100, year_goals: { accounts: v.accounts || null, acv: v.acv || null, goal_set: set } })).then(paint, paint);
    };
    const box = (k, ph) => (boxes[k] = inp('', (val) => edit(k, val), { placeholder: ph }));
    const row = el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
      el('td', { class: 'px-2 py-1.5 font-semibold whitespace-nowrap' }, r.disp, r.p ? null : el('span', { class: 'ml-1.5 text-[9px] font-normal', style: { color: 'var(--text-subtle)' }, title: 'No app login yet — goals are kept under the CRM name and carry over when they sign up' }, 'no login')),
      el('td', { class: 'px-2 py-1' }, box('rev', '$')),
      el('td', { class: 'px-2 py-1' }, box('accounts', '#')),
      el('td', { class: 'px-2 py-1' }, box('acv', '$')));
    paint();
    return row;
  };
  // Broken out by team like Manage Teams (per Isaac, Sep 23): one accordion
  // section per team — logo / colour dot, name, rep count, goals total —
  // toggled in the DOM. Partners' own teams start open; admins start closed.
  const byTeam = new Map();
  for (const r of reps) { const k = r.team || '(unassigned)'; if (!byTeam.has(k)) byTeam.set(k, []); byTeam.get(k).push(r); }
  if (!(state._goalTeamsOpen instanceof Set)) state._goalTeamsOpen = new Set(partnerOnly ? [...byTeam.keys()] : []);
  const openSet = state._goalTeamsOpen;
  const colgroup = () => el('colgroup', {}, el('col', { style: { width: '22%' } }), el('col', { style: { width: '16%' } }), el('col', { style: { width: '12%' } }), el('col', { style: { width: '14%' } }), el('col', { style: { width: '12%' } }), el('col', {}));
  const sections = [...byTeam.entries()].map(([t, ps]) => {
    const real = t !== '(unassigned)';
    const logo = real && typeof getTeamLogo === 'function' ? getTeamLogo(t) : '';
    const color = real && typeof getTeamColor === 'function' ? getTeamColor(t) : 'var(--border-2)';
    const tTotal = ps.reduce((a, r) => a + (Number(r.g.annual_revenue_goal) || 0), 0);
    const open = openSet.has(t);
    const body = el('div', { style: { display: open ? '' : 'none' } },
      el('table', { class: 'text-xs', style: { width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' } },
        colgroup(),
        el('thead', {}, el('tr', { style: { background: 'var(--card)' } }, th('Rep'), ...COLS.map(([l]) => th(l)))),
        el('tbody', {}, ...ps.map(repRow))));
    const head = el('div', { class: 'flex items-center gap-2.5 px-3 py-2 border-t cursor-pointer hover:brightness-95 select-none',
      style: { borderColor: 'var(--border)', background: open ? 'rgba(223,100,58,.06)' : 'var(--card-2)' },
      onclick: () => { const on = !openSet.has(t); if (on) openSet.add(t); else openSet.delete(t); body.style.display = on ? '' : 'none'; head.style.background = on ? 'rgba(223,100,58,.06)' : 'var(--card-2)'; head.lastElementChild.textContent = on ? '\u25b2' : '\u25bc'; } },
      logo ? el('img', { src: logo, alt: '', style: { width: '18px', height: '18px', borderRadius: '50%', objectFit: 'cover', background: '#fff' } })
           : el('span', { style: { width: '10px', height: '10px', borderRadius: '50%', background: color, display: 'inline-block', flex: 'none' } }),
      el('span', { class: 'text-sm font-bold flex-1 min-w-0 truncate' }, real ? t : 'Unassigned'),
      el('span', { class: 'text-[11px] tabular-nums text-muted-' }, ps.length + ' rep' + (ps.length === 1 ? '' : 's') + ' · ' + usd(tTotal)),
      el('span', { class: 'text-[11px] text-muted-' }, open ? '\u25b2' : '\u25bc'));
    return [head, body];
  }).flat();
  const total = reps.reduce((a, x) => a + (Number(x.g.annual_revenue_goal) || 0), 0);
  return el('div', { class: 'card p-4' },
    el('div', { class: 'flex items-center justify-between flex-wrap gap-2 mb-3' },
      el('h3', { class: 'text-base font-bold' }, (partnerOnly ? 'My team' : 'Door to Door') + ' · ' + year + ' rep goals'),
      el('span', { class: 'text-[11px] text-muted-' }, reps.length + ' rep' + (reps.length === 1 ? '' : 's') + ' · revenue goals total ' + usd(total))),
    reps.length
      ? el('div', { class: 'rounded-lg border', style: { borderColor: 'var(--border)', overflow: 'hidden' } }, ...sections)
      : el('div', { class: 'p-6 text-center text-sm text-muted-' }, partnerOnly ? 'No reps are assigned to your team yet — assignments come from Manage Teams.' : 'No active sales reps yet.'),
    el('div', { class: 'text-[10px] mt-2', style: { color: 'var(--text-subtle)' } }, 'Revenue goal drives each rep’s Individual pacer on the Dashboard. Revenue goal = Accounts × ACV — type any two and the third fills in (shown in grey).'));
}


// Brand assets (moved from Connections, Dec 2026): the RIDD logo as hosted files. Collapsed.
function brandAssetsCard() {
  // Brand assets (per Isaac, Oct 2): the RIDD wordmark as a hosted PNG —
  // charcoal on white — for outside flows that need an image URL
  // (the Gmail API signature flow). Collapsed; tucked at the bottom.
  const baOpen = state._dsBrandOpen === true;
  const brandAsset = (file, desc, bg, h) => {
    const url = location.origin + '/' + file;
    return el('div', { class: 'flex items-center gap-4 flex-wrap' },
      el('div', { class: 'rounded-lg border overflow-hidden', style: { borderColor: 'var(--border)', background: bg, padding: bg === '#FFFFFF' ? '12px' : '0' } },
        el('img', { src: '/' + file, alt: 'RIDD logo', style: { height: h, display: 'block' }, onerror: (e) => { e.target.replaceWith(el('div', { class: 'text-[11px] px-3 py-2', style: { color: 'var(--text-muted)' } }, file + ' not uploaded yet')); } })),
      el('div', { class: 'flex flex-col gap-2 min-w-0' },
        el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, desc),
        el('code', { class: 'text-[11px]', style: { wordBreak: 'break-all' } }, url),
        el('div', { class: 'flex items-center gap-2 flex-wrap' },
          el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: () => { try { navigator.clipboard.writeText(url); toast('Logo URL copied', 'success'); } catch (e) { toast('Copy failed — select the URL above', 'warn'); } } }, 'Copy URL'),
          el('a', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, href: '/' + file, download: file }, 'Download ' + (/\.svg$/i.test(file) ? 'SVG' : /\.gif$/i.test(file) ? 'GIF' : 'PNG')))));
  };
  const baCard = el('div', { class: 'card overflow-hidden' },
    el('button', { class: 'w-full flex items-center justify-between gap-3 px-5 py-3 text-left', onclick: () => { state._dsBrandOpen = !baOpen; mountApp(); } },
      el('div', {}, el('div', { class: 'text-sm font-bold' }, 'Brand assets'), el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'The RIDD logo as hosted PNGs, SVG and GIF, for email signatures, profile pictures and API flows.')),
      el('span', { class: 'text-[11px] text-muted-' }, baOpen ? '▲' : '▼')),
    baOpen ? el('div', { class: 'px-5 pb-5 flex flex-col gap-4' },
      brandAsset('ridd-logo.png', 'PNG · charcoal on white · 888 × 252', '#FFFFFF', '44px'),
      brandAsset('ridd-logo-dark.png', 'PNG · cream on charcoal, padded · 1191 × 966', '#2D2C2A', '96px'),
      brandAsset('ridd-mark-v2.gif', 'GIF · animated RIDD mark v2, orange on transparent — the email-signature version: full logo 10s, then the spider dissolves (~2.6s) while RIDD stays, loops · 245 × 340', '#FFFFFF', '96px')) : null);
  return baCard;
}

// ── Settings → Data sources (per Isaac, Sep 23) ──────────────────────────
// The product is being built to be sold: every external system it reads is
// connected from here, per company, with a test button and live health —
// no Netlify env vars needed for a new customer. Secrets are write-only from
// the browser (saved through /api/integrations-admin; the masked view
// integrations_public only says whether each one is set).
function adminDataSources() {
  if (!isAdminRole(state.profile?.role)) return el('div', { class: 'card p-6 text-sm text-muted-' }, 'Admins only.');
  if (state._integrations === undefined) {
    state._integrations = null;
    Promise.all([
      supabase.from('integrations_public').select('*'),
      fetch('/api/sync-status').then(r => r.json()).catch(() => null),
    ]).then(([q, st]) => {
      state._integrations = {}; (q.data || []).forEach(r => { state._integrations[r.id] = r; });
      state._integrationsErr = q.error ? q.error.message : null;
      state._syncStatus = st; mountApp();
    });
  }
  const I = state._integrations || {}, fr = I.fieldroutes || { config: {}, status: {}, secrets_set: {} }, st = state._syncStatus || {};
  const cfg = fr.config || {}, fst = fr.status || {}, set = fr.secrets_set || {};
  const when = (iso) => iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
  const ago = (iso) => { if (!iso) return 'never'; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
  const pill = (ok, txt) => el('span', { class: 'text-[10px] font-bold px-2 py-0.5 rounded-full', style: ok === true ? { background: 'rgba(95,108,91,.16)', color: '#5F6C5B' } : ok === false ? { background: 'rgba(220,38,38,.12)', color: '#DC2626' } : { background: 'var(--card-2)', color: 'var(--text-muted)' } }, txt);
  const field = (label, node, hint) => el('label', { class: 'block' },
    el('span', { class: 'text-[10px] uppercase tracking-widest font-semibold block mb-1', style: { color: 'var(--text-subtle)' } }, label), node,
    hint ? el('span', { class: 'text-[10px] block mt-0.5', style: { color: 'var(--text-subtle)' } }, hint) : null);
  const inp = (attrs) => el('input', Object.assign({ class: 'w-full rounded-lg border px-2.5 py-1.5 text-[12px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' } }, attrs));
  const subIn = inp({ type: 'text', value: cfg.subdomain || '', placeholder: 'riddpest', autocomplete: 'off' });
  const domSel = el('select', { class: 'w-full rounded-lg border px-2.5 py-1.5 text-[12px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' } },
    ...['pestroutes.com', 'fieldroutes.com'].map(d => el('option', { value: d, selected: (cfg.domain || 'pestroutes.com') === d }, d)));
  const keyIn = inp({ type: 'password', placeholder: set.auth_key ? '•••••••• (saved — leave blank to keep)' : 'Authentication Key', autocomplete: 'new-password' });
  const tokIn = inp({ type: 'password', placeholder: set.auth_token ? '•••••••• (saved — leave blank to keep)' : 'Authentication Token', autocomplete: 'new-password' });
  const call = async (action) => {
    const { data } = await supabase.auth.getSession();
    const body = { id: 'fieldroutes', action, config: { subdomain: subIn.value.trim(), domain: domSel.value, enabled: true }, secrets: { auth_key: keyIn.value, auth_token: tokIn.value } };
    const r = await fetch('/api/integrations-admin', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + (data.session && data.session.access_token || '') }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || ('HTTP ' + r.status), 'error'); return; }
    if (j.test) toast(j.test.ok ? '✓ ' + j.test.message : '✗ ' + j.test.message, j.test.ok ? 'success' : 'error');
    else toast('Saved', 'success');
    logActivity('config_change', { detail: 'Data sources · FieldRoutes · ' + action });
    state._integrations = undefined; mountApp();
  };
  const btn = (label, fn, primary) => el('button', { class: 'rounded-lg px-3 py-1.5 text-[11px] font-bold transition hover:brightness-95', style: primary ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { border: '1px solid var(--border-2)', color: 'var(--text)' }, onclick: fn }, label);
  const row = (k, v) => el('div', { class: 'flex items-center justify-between gap-3 py-1 border-t text-[11px]', style: { borderColor: 'var(--border)' } }, el('span', { style: { color: 'var(--text-muted)' } }, k), el('span', { class: 'tabular-nums text-right' }, v));
  const connected = fst.last_test_ok === true && set.auth_key && set.auth_token;
  // FieldRoutes credentials open only on Edit credentials (Connections cleanup, Dec 2026).
  const frEditOpen = state._dsFrEdit === true;
  const frEditCard = frEditOpen ? el('div', { class: 'card p-5' },
    el('div', { class: 'grid gap-3', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' } },
      field('Subdomain', subIn, 'The first part of the address you sign in at — riddpest for riddpest.pestroutes.com.'),
      field('Domain', domSel),
      field('Authentication key', keyIn, 'FieldRoutes → Settings → API. Use a global key (all offices) with read access to subscriptions, customers, contracts and offices.'),
      field('Authentication token', tokIn)),
    el('div', { class: 'flex items-center gap-2 mt-3 flex-wrap' }, btn('Save & test', () => call('save'), true), btn('Test connection', () => call('test')),
      btn('Close', () => { state._dsFrEdit = false; mountApp(); }),
      el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Saved here overrides the Netlify environment variables; leave a secret blank to keep the saved one.'))) : null;
  const rvOk = !!(st && st.lastRun && st.lastRun.ok);
  const rvOpen = state._dsRvOpen === true;
  const rvDetail = rvOpen ? el('div', { class: 'card p-4' },
    row('Last run', st && st.lastRun ? (st.lastRun.stage || '') + (st.lastRun.ms ? ' · ' + Math.round(st.lastRun.ms / 1000) + 's' : '') : '—'),
    row('Derive worker', st && st.lastDerive ? (st.lastDerive.ok ? '✓ ' : '') + (st.lastDerive.stage || '') + ' · ' + ago(st.lastDerive.at) : '—')) : null;
  // Data integrity (per Isaac, Sep 23): moved here from the retired Admin
  // section — collapsed, since it is a diagnostic, not a setting.
  const diOpen = state._dsIntegrityOpen === true;
  const diCard = el('div', { class: 'card overflow-hidden' },
    el('button', { class: 'w-full flex items-center justify-between gap-3 px-5 py-3 text-left', onclick: () => { state._dsIntegrityOpen = !diOpen; mountApp(); } },
      el('div', {}, el('div', { class: 'text-sm font-bold' }, 'Data integrity'), el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'Every judgment call the bridge makes — fallbacks, name matching, cancel tagging — with the rows behind each count.')),
      el('span', { class: 'text-[11px] text-muted-' }, diOpen ? '▲' : '▼')),
    diOpen ? el('div', { class: 'px-5 pb-5 flex flex-col gap-4' }, dataIntegrityPanel(), adminDataHygiene()) : null);
  // ── Marketing feeds (per Isaac, Nov 10): QuickBooks via Windsor, the Windsor ad accounts, GoHighLevel, Plaibook —
  //    what each last pulled, and a Pull now. A 401 anywhere means the sign-in expired, not the feed.
  const y = new Date().getFullYear();
  if (typeof reportingLoadQboSpend === 'function') reportingLoadQboSpend();
  if (typeof reportingLoadAdSpend === 'function') reportingLoadAdSpend(y);
  if (typeof ghlLoadLeads === 'function' && state._ghl === undefined) ghlLoadLeads();
  const CR = typeof _closeRatesStore === 'function' ? _closeRatesStore() : null;
  const authNote = state._authExpired ? el('div', { class: 'card p-4 flex items-center gap-3 flex-wrap', style: { borderColor: 'rgba(220,38,38,.5)' } },
    el('div', { class: 'text-sm' }, el('span', { class: 'font-bold', style: { color: '#DC2626' } }, 'Your sign-in has expired (HTTP ' + state._authExpired + '). '), 'Every API feed below will fail until you sign in again.'),
    el('button', { class: 'ml-auto rounded-lg px-3 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: () => location.reload() }, 'Reload & sign in')) : null;
  const P = state.reportingIsSpendPayee, qboMonths = P && P.lines ? Object.keys(P.lines).sort() : [];
  const qboOk = state._isSpendSource === 'QuickBooks';
  const AS = (state._adSpend || {})[y] || {};
  const adOk = !!(AS.rows && AS.rows.length);
  const adAcctN = (() => { const m = new Set(); for (const r of AS.rows || []) m.add(r.platform + '|' + r.acct); return m.size; })();
  const G = state._ghl;
  const ghlOk = G === null || G === undefined ? null : !!(G && G.opps && G.opps.length);
  const crReps = CR && CR.reps ? Object.keys(CR.reps).length : 0;
  const note = (t) => el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, t);
  // One row per connection: name, status, last pull, rows, buttons. `problem` explains a red/grey status.
  const feeds = [
    { name: 'FieldRoutes', sub: 'CRM · new subscriptions, add-on tickets, deleted-account scan',
      ok: connected ? true : (fst.last_test_ok === false ? false : null), txt: connected ? 'Connected' : fst.last_test_ok === false ? 'Not connected' : (set.auth_key ? 'Saved · untested' : 'Not set up'),
      at: fst.last_run_at || fst.last_test_at || null, rows: fst.last_run_at ? (fst.last_run_message || '') : 'runs every 5 min once connected',
      problem: fst.last_test_ok === false ? fst.last_test_message : (fst.rate_limited ? 'Rate-limited retries last run: ' + fst.rate_limited : ''),
      actions: [btn('Test connection', () => call('test')), btn(frEditOpen ? 'Hide credentials' : 'Edit credentials', () => { state._dsFrEdit = !frEditOpen; mountApp(); })] },
    { name: 'RevHawk', sub: 'Data warehouse · full-book snapshot every 30 min',
      ok: st && st.lastRun ? rvOk : null, txt: st && st.lastRun ? (rvOk ? 'Healthy' : 'Last run failed') : 'checking…',
      at: st && st.recentSnapshots && st.recentSnapshots[0] ? st.recentSnapshots[0].uploaded_at : null,
      rows: st && st.recentSnapshots && st.recentSnapshots[0] ? Number(st.recentSnapshots[0].rows || 0).toLocaleString() + ' rows' : '—',
      problem: '', actions: [btn(rvOpen ? 'Hide details' : 'Run details', () => { state._dsRvOpen = !rvOpen; mountApp(); })] },
    { name: 'QuickBooks', sub: 'via Windsor · Advertising & Marketing expense lines',
      ok: state._isSpendLoading ? null : qboOk, txt: state._isSpendLoading ? 'pulling…' : qboOk ? 'Connected' : state._authExpired ? 'Sign-in expired' : state._isSpendSource === 'none' ? 'Not loading' : 'checking…',
      at: state._isSpendPulledAt || null, rows: qboMonths.length ? qboMonths.length + ' months on file' : '—',
      problem: !qboOk && !state._isSpendLoading ? (state._authExpired ? 'HTTP ' + state._authExpired + ' — sign-in expired' : state._qboHttp ? 'HTTP ' + state._qboHttp : '') : '',
      actions: [btn('Pull now', () => { state._isSpendRepoll = false; reportingLoadQboSpend(true); toast('Pulling QuickBooks…', 'success'); }, true)] },
    { name: 'Google Ads · LSA · Facebook', sub: 'via Windsor · spend, clicks, leads by account and month',
      ok: AS.loading ? null : adOk, txt: AS.loading ? 'loading…' : adOk ? 'Connected' : AS.error ? 'Failed' : 'checking…',
      at: AS.pulledAt || null, rows: AS.rows ? Number(AS.rows.length).toLocaleString() + ' campaign-months · ' + adAcctN + ' accounts' : '—',
      problem: [AS.error ? String(AS.error) : '', ...(AS.errors || []).map(e => typeof e === 'string' ? e : (e.source || '') + ' ' + (e.message || e.error || ''))].filter(Boolean).join(' · '),
      actions: [btn('Pull now', () => { reportingLoadAdSpend(y, true); toast('Pulling Windsor ad feeds…', 'success'); }, true), note('Accounts: Marketing & lead sources → Ad accounts')] },
    { name: 'GoHighLevel', sub: 'Leads by source — lead counts and close rates by channel',
      ok: ghlOk, txt: ghlOk === null ? 'loading…' : ghlOk ? 'Connected' : G && G.missing ? 'No sync yet' : G && G.error ? 'Failed' : 'Empty',
      at: G && G.at || null, rows: G && G.rows ? Number(G.rows.length).toLocaleString() + ' contacts · ' + Number((G.opps || []).length).toLocaleString() + ' opps' + (G.backfillDone ? '' : ' · history loading') : '—',
      problem: G && G.error ? String(G.error) : '',
      actions: [typeof ghlSyncNow === 'function' ? btn('Sync now', () => ghlSyncNow(), true) : null, btn('Reload', () => { state._ghl = undefined; ghlLoadLeads(true); })] },
    { name: 'Plaibook', sub: 'Close rates by rep · hourly server job',
      ok: CR === null ? null : crReps > 0, txt: CR === null ? 'loading…' : crReps ? 'Loaded' : 'Nothing yet',
      at: CR && CR.pulled_at || null, rows: crReps ? crReps + ' reps' + (CR.window && CR.window.label ? ' · ' + CR.window.label : '') : '—',
      problem: crReps ? '' : 'Server job plaibook-close-rates needs PLAIBOOK_MCP_TOKEN on Cloud Run.', actions: [] },
  ];
  const bad = feeds.filter(f => f.ok !== true);
  const summary = el('div', { class: 'card p-4 flex items-center gap-3 flex-wrap', style: bad.length ? { borderColor: 'rgba(223,100,58,.5)' } : {} },
    pill(bad.length ? false : true, bad.length ? 'Needs attention' : 'All healthy'),
    el('span', { class: 'text-[12px]', style: { color: 'var(--text-muted)' } }, bad.length ? bad.map(f => f.name + ' · ' + f.txt).join('  ·  ') : 'Every connection below reports fine.'));
  const feedRow = (f) => el('div', { class: 'px-5 py-3 border-t flex items-center gap-x-4 gap-y-2 flex-wrap', style: { borderColor: 'var(--border)' } },
    el('div', { style: { flex: '1 1 220px', minWidth: 0 } }, el('div', { class: 'text-[13px] font-bold' }, f.name), el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, f.sub),
      f.problem ? el('div', { class: 'text-[11px] mt-1', style: { color: '#DC2626', overflowWrap: 'anywhere' } }, f.problem) : null),
    el('div', { style: { flex: '0 0 110px' } }, pill(f.ok, f.txt)),
    el('div', { class: 'text-[11px] tabular-nums', style: { flex: '1 1 180px', color: 'var(--text-muted)' } }, f.at ? ago(f.at) + ' · ' + when(f.at) : 'never pulled', el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, f.rows || '')),
    el('div', { class: 'flex items-center gap-2 flex-wrap', style: { flex: '1 1 200px', justifyContent: 'flex-end' } }, ...f.actions.filter(Boolean)));
  const feedsCard = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3' }, el('h3', { class: 'text-base font-bold' }, 'Data feeds'), el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'One row per connection. A 401 anywhere means your sign-in expired, not the feed.')),
    ...feeds.map(feedRow));
  return el('div', { class: 'flex flex-col gap-4' },
    el('div', { class: 'flex items-center gap-2' }, el('h2', { class: 'text-lg font-bold' }, 'Connections'), state._integrationsErr ? pill(false, 'run migrations/20260923_integrations.sql') : null),
    authNote, summary, feedsCard, frEditCard, rvDetail,
    el('div', { class: 'text-[10px] uppercase tracking-widest font-bold pt-2', style: { color: 'var(--text-subtle)' } }, 'Diagnostics'),
    diCard);
}

// ── Upsells → ticket items (per Isaac, Sep 30) ───────────────────────────
// Every ticket item FieldRoutes has on a recurring ticket (catalogued by the
// add-ons sync), each with a Commissionable switch. Commissionable items are
// "Eligible Revenue": their value (per-service charge × 12) is added to — or,
// for a negative line like a discount, subtracted from — the account's
// commissionable ARV; everything else (service fees, tax) is left out.
// Stored as autolog.addon_items { [name lower-case]: true|false }.
const ADDON_NOT_DEFAULT = /^(service fee|tax|nsf fee|late fee|finance charge|credit card fee)\b|discount/i;
function _addonAutoRule(AL, name) {
  const n = String(name || '').trim().toLowerCase();
  const terms = (AL.upsell_services || []).map(x => String(x).toLowerCase()).filter(Boolean);
  return terms.length ? terms.some(t => n.includes(t)) : !ADDON_NOT_DEFAULT.test(n);
}
function _loadAddonCatalog() {
  if (state._addonCatalog !== undefined) return;
  state._addonCatalog = null;
  supabase.from('app_settings').select('value').eq('key', 'addon_item_catalog').maybeSingle().then(async ({ data }) => {
    let items = (data && data.value && data.value.items) || {};
    let at = data && data.value && data.value.at;
    // Before the first catalogue run: names from the revenue split lines.
    if (!Object.keys(items).length) {
      try {
        // Supabase caps a read at 1,000 rows — page through every account.
        const rv = [];
        for (let off = 0; off < 60000; off += 1000) {
          const { data: pg } = await supabase.from('subscription_revenue').select('lines').eq('active', true).range(off, off + 999);
          if (pg) rv.push(...pg);
          if (!pg || pg.length < 1000) break;
        }
        for (const r of rv) for (const l of (r.lines || [])) {
          if (!l || l.kind === 'base' || !l.name || l.name === 'Initial extras') continue;
          const x = items[l.name] || (items[l.name] = { n: 0, avg: 0, _t: 0 }); x.n++; x._t += Number(l.per_service) || 0; x.avg = Math.round(x._t / x.n * 100) / 100;
        }
        at = null;
      } catch (e) { /* table may not exist yet */ }
    }
    state._addonCatalog = { items, at };
    mountApp();
  });
}
function addonItemsTable(AL, saveAL, sw, pill) {
  _loadAddonCatalog();
  const C = state._addonCatalog;
  const map = AL.addon_items || {};
  const muted = { color: 'var(--text-muted)' };
  const th = (t, cls) => el('th', { class: (cls || 'text-left') + ' px-2 py-1.5 text-[10px] uppercase tracking-wider font-semibold', style: muted }, t);
  if (!C) return el('div', { class: 'text-[11px] py-2', style: muted }, 'Loading ticket items…');
  const names = Object.keys(C.items).sort((a, b) => (C.items[b].n || 0) - (C.items[a].n || 0) || a.localeCompare(b));
  const list = names;
  const setItem = (nm, v) => { const m = Object.assign({}, map); const k = nm.trim().toLowerCase(); if (v == null) delete m[k]; else m[k] = v; saveAL({ addon_items: m }); };
  const eligibleN = names.filter(nm => { const v = map[nm.trim().toLowerCase()]; return typeof v === 'boolean' ? v : _addonAutoRule(AL, nm); }).length;
  const open = state._addonItemsOpen !== false;
  return el('div', { class: 'rounded-lg border mb-2', style: { borderColor: 'var(--border)' } },
    el('div', { class: 'flex items-center gap-2 flex-wrap px-2 py-2', style: { background: 'var(--card-2)' } },
      el('button', { class: 'text-[11px] font-bold', onclick: () => { state._addonItemsOpen = !open; mountApp(); } }, (open ? '▾ ' : '▸ ') + 'Ticket items · Eligible Revenue'),
      pill(eligibleN + ' of ' + names.length + ' commissionable'),
      el('span', { class: 'text-[10px] flex-1', style: { color: 'var(--text-subtle)' } }, 'Commissionable items are Eligible Revenue: per-service charge × 12 added to the account’s commissionable ARV (a negative line such as a discount subtracts). Off = left out, like service fees. Items nobody is credited with ride the base seller.' + (C.at ? ' · catalog ' + new Date(C.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ' · full list fills in after tonight’s 2am sweep')),
),
    !open ? null : !names.length ? el('div', { class: 'px-3 py-4 text-[11px]', style: muted }, 'No ticket items yet — the add-ons sync lists them after its next run.') :
      el('div', { style: { maxHeight: '360px', overflowY: 'auto' } }, el('table', { class: 'text-xs', style: { width: '100%', borderCollapse: 'collapse' } },
        el('thead', { style: { position: 'sticky', top: 0, background: 'var(--card)', zIndex: 1 } }, el('tr', {}, th('Ticket item'), th('On recurring tickets', 'text-right'), th('Commissionable', 'text-center'), th(''))),
        el('tbody', {}, ...list.map(nm => {
          const x = C.items[nm] || {}; const k = nm.trim().toLowerCase(); const set = typeof map[k] === 'boolean'; const on = set ? map[k] : _addonAutoRule(AL, nm);
          return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
            el('td', { class: 'px-2 py-1.5 font-semibold' }, nm),
            el('td', { class: 'px-2 py-1.5 text-right tabular-nums' }, Number(x.n || 0).toLocaleString()),
            el('td', { class: 'px-2 py-1.5 text-center' }, sw(on, () => setItem(nm, !on))),
            el('td', { class: 'px-2 py-1.5 text-[10px]', style: { color: 'var(--text-subtle)' } }, set ? el('button', { class: 'underline', onclick: () => setItem(nm, null) }, 'reset to auto') : 'auto'));
        })))));
}

// Slack notifications per rep type (pay_settings.slack_types) — lives on
// Settings → Slack (moved from Configurations, per Isaac Sep 30).
function slackTypesCard() {
  const SL = Object.assign({}, SLACK_TYPE_DEFAULTS, (state.appSettings && state.appSettings.slack_types) || {});
  const saveSL = (k, v) => { state.appSettings.slack_types = Object.assign({}, SL, { [k]: v }); saveAppSettings(); logActivity('config_change', { detail: 'Slack ' + k + ': ' + (v ? 'on' : 'off') }); toast('Saved', 'success'); mountApp(); };
  const sw = (on, onToggle) => el('button', { type: 'button', class: 'shrink-0', role: 'switch', 'aria-checked': String(!!on), style: { width: '44px', height: '32px', padding: '6px 4px', background: 'transparent', border: 'none', cursor: 'pointer' }, onclick: onToggle },
    el('span', { style: { display: 'block', position: 'relative', width: '36px', height: '20px', borderRadius: '10px', background: on ? 'var(--accent)' : 'var(--border-2)' } },
      el('span', { style: { position: 'absolute', top: '2px', left: on ? '18px' : '2px', width: '16px', height: '16px', borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.3)', transition: 'left .12s' } })));
  const row = (label, control, tip) => el('div', { class: 'flex items-center justify-between gap-3 py-1.5 border-t', style: { borderColor: 'var(--border)' }, title: tip || '' },
    el('div', { class: 'text-sm font-semibold' }, label), control);
  const on = [['office', 'Inside Sales'], ['loyalty', 'Loyalty'], ['d2d', 'D2D'], ['tech', 'Technicians']].filter(([k]) => SL[k] !== false && !((k === 'd2d' || k === 'tech') && SL[k] !== true)).map(([, l]) => l).join(' · ') || 'off';
  return el('div', { class: 'card p-4' },
    el('div', { class: 'flex items-center justify-between gap-3 mb-1' }, el('div', { class: 'text-sm font-bold' }, 'Slack notifications by department'),
      el('span', { class: 'text-[10px] font-semibold px-2 py-0.5 rounded-full', style: { background: 'var(--card-2)', color: 'var(--text-muted)' } }, on)),
    row('Inside Sales', sw(SL.office !== false, () => saveSL('office', !(SL.office !== false))), 'Inside Sales and other office staff: a Slack Member ID in ⚙ My Settings gets DMs (daily indicators, audit results, pay stubs and more). Default on.'),
    row('Loyalty', sw(SL.loyalty !== false, () => saveSL('loyalty', !(SL.loyalty !== false))), 'Loyalty reps get their own daily DM (save rate, saves, saved ARR, cancels) and the same audit and pay DMs. Default on.'),
    row('D2D sales reps', sw(SL.d2d === true, () => saveSL('d2d', !(SL.d2d === true))), 'Sales reps, partners and team leads. Off hides the Slack section from their settings and mutes DMs to them. Default off.'),
    row('Technicians', sw(SL.tech === true, () => saveSL('tech', !(SL.tech === true))), 'All technician roles. Default off.'));
}
