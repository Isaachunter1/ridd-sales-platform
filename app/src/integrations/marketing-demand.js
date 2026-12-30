// ┌─ src/85-marketing-demand.js ───────────────────────────────────────────
// │ Marketing → Demand (per Isaac, Oct 6 2026): the growth read on one page —
// │ leads in, leads converted, what they cost — with a weekly trend and the
// │ conversion rate by provider. Every number is a semantic-layer metric
// │ (src/69-semantic.js): leads from GoHighLevel, sales from FieldRoutes
// │ (matched on phone / email), spend from QuickBooks.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
const MKTG_DEMAND_C = { leads: '#2A78C2', conv: '#DF643A' };   // validated pair (colour-blind safe on light and dark)
function _mktgDemandWeek(iso) { const d = new Date(iso + 'T00:00'); d.setDate(d.getDate() - d.getDay()); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function _mktgDemand() {
  const y = _mktgYearSel();
  if (typeof ghlLoadLeads === 'function') ghlLoadLeads();
  const G = (typeof ghlLeads === 'function') ? ghlLeads() : null;
  const card = (title, sub, body) => el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-4 py-3 border-b', style: { borderColor: 'var(--border)' } }, el('div', { class: 'text-sm font-bold' }, title), sub ? el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, sub) : null), body);
  if (!G) return el('div', { class: 'card p-6 text-sm', style: { color: 'var(--text-muted)' } }, state._ghl === null ? 'Loading GoHighLevel leads…' : 'No GoHighLevel leads yet — the hourly sync fills this in (Settings → Configurations → GoHighLevel sources).');
  const paid = ghlPaidSet();
  const crm = (state.reportingSubscriptions || []).length ? _attrCrmIndex() : null;
  // Memo: the match walks every lead, so keep it per (leads, book, year).
  const M = _mktgDemand._m;
  let L;
  if (M && M.g === G && M.subs === state.reportingSubscriptions && M.y === y) L = M.L;
  else {
    L = semLeadConversions(G.leads.filter(l => l.y === String(y)), crm);
    for (const x of L) { x.paid = paid.has(x.lead.prov); x.week = x.ms == null ? null : _mktgDemandWeek(x.lead.d); }
    _mktgDemand._m = { g: G, subs: state.reportingSubscriptions, y, L };
  }
  // Spend: QuickBooks, every marketing account, months of the picked year.
  const SP = state.reportingIsSpend; let spend = 0, spendMonths = 0;
  if (SP) for (let i = 0; i < 12; i++) { const mm = SP[_mktgYm(y, i)]; if (!mm) continue; let t = 0; for (const k in mm) t += Number(mm[k]) || 0; if (t) { spend += t; spendMonths++; } }
  const hasSpend = spend > 0;
  const conv = semMetric('lead_conversion_rate')(L);
  const cpl = hasSpend ? semMetric('cost_per_lead')(spend, L) : null, cps = hasSpend ? semMetric('cost_per_sale')(spend, L) : null, waste = hasSpend ? semMetric('wasted_spend')(spend, L) : null;
  const pct1 = (v) => v == null ? '—' : (v * 100).toFixed(1) + '%';
  const usdK = (v) => v == null ? '—' : v >= 100000 ? '$' + (v / 1000).toFixed(1) + 'K' : v >= 10000 ? '$' + (v / 1000).toFixed(1) + 'K' : fmt.usd0(v);
  const tile = (value, label, note) => el('div', { class: 'card p-4', title: note || '' },
    el('div', { class: 'text-2xl font-black tabular-nums' }, value),
    el('div', { class: 'text-xs', style: { color: 'var(--text-muted)' } }, label),
    note ? el('div', { class: 'text-[10px] mt-0.5', style: { color: 'var(--text-subtle)' } }, note) : null);
  const noSpend = 'no QuickBooks spend for ' + y;
  const tiles = el('div', { style: { display: 'grid', gap: '12px', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' } },
    tile(fmt.int(conv.d), 'Leads', fmt.int(L.filter(x => x.paid).length) + ' from paid providers'),
    tile(fmt.int(conv.n), 'Converted leads', 'sold within ' + SEM_LEAD_WINDOW_DAYS + ' days'),
    tile(pct1(conv.value), 'Conversion rate'),
    tile(hasSpend ? usdK(spend) : '—', 'Marketing spend', hasSpend ? 'QuickBooks · ' + spendMonths + ' month' + (spendMonths === 1 ? '' : 's') : noSpend),
    tile(cpl ? fmt.usd0(cpl.value) : '—', 'Cost per lead', cpl ? 'spend ÷ ' + fmt.int(cpl.d) + ' paid leads' : noSpend),
    tile(cps ? fmt.usd0(cps.value) : '—', 'Cost per sale', cps ? 'spend ÷ ' + fmt.int(cps.d) + ' converted paid leads' : noSpend),
    tile(waste ? usdK(waste.value) : '—', 'Wasted spend', waste ? fmt.int(waste.n) + ' paid leads did not convert' : noSpend));
  // Weekly series (weeks start Sunday), by the week the LEAD came in.
  // The weekly chart can be narrowed to one provider (per Isaac, Oct 6).
  const _provCount = new Map(); for (const x of L) { const k = x.lead.prov || 'Unknown'; _provCount.set(k, (_provCount.get(k) || 0) + 1); }
  const wkProv = _provCount.has(state._mktDemandProv) ? state._mktDemandProv : '';
  const wk = new Map();
  for (const x of L) { if (!x.week) continue; if (wkProv && (x.lead.prov || 'Unknown') !== wkProv) continue; let w = wk.get(x.week); if (!w) { w = { n: 0, c: 0 }; wk.set(x.week, w); } w.n++; if (x.converted) w.c++; }
  const weeks = [...wk.keys()].sort();
  const wkLabel = (iso) => { const d = new Date(iso + 'T00:00'); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  // By provider: every provider with enough leads to read a rate from.
  const MIN = 20; const byP = new Map();
  for (const x of L) { const k = x.lead.prov || 'Unknown'; let p = byP.get(k); if (!p) { p = { n: 0, c: 0 }; byP.set(k, p); } p.n++; if (x.converted) p.c++; }
  const provs = [...byP.entries()].filter(([, p]) => p.n >= MIN).map(([k, p]) => ({ k, n: p.n, c: p.c, r: p.c / p.n })).sort((a, b) => b.r - a.r);
  const QP = qboSpendByProvider(y);   // QuickBooks charges by payee → provider (null until the refresh has run)
  const idA = 'mktDemandA', idB = 'mktDemandB', idC = 'mktDemandC';
  const isDark = state.theme === 'dark';
  const txt = isDark ? '#C9C9BE' : '#555', grid = isDark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)';
  setTimeout(() => {
    if (typeof Chart === 'undefined') return;
    const mk = (id, cfg) => { const c = document.getElementById(id); if (!c) return; if (_chartInstances[id]) { _chartInstances[id].destroy(); delete _chartInstances[id]; } _chartInstances[id] = new Chart(c.getContext('2d'), cfg); };
    const xAxis = { grid: { display: false }, ticks: { color: txt, font: { size: 10 }, maxTicksLimit: 9, maxRotation: 0 } };
    const line = (label, data, color) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2, tension: 0.3, pointRadius: 0, pointHoverRadius: 5 });
    mk(idB, { type: 'line', data: { labels: weeks.map(wkLabel), datasets: [line('Conversion rate', weeks.map(w => { const x = wk.get(w); return x.n ? Math.round(x.c / x.n * 1000) / 10 : null; }), MKTG_DEMAND_C.leads)] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: (c) => 'Week of ' + c[0].label, label: (c) => { const x = wk.get(weeks[c.dataIndex]); return ' ' + c.parsed.y + '% · ' + fmt.int(x.c) + ' of ' + fmt.int(x.n) + ' leads'; } } } },
        scales: { x: xAxis, y: { beginAtZero: true, grid: { color: grid }, ticks: { color: txt, font: { size: 10 }, callback: (v) => v + '%' } } } } });
    const endLabels = { id: 'endLabels', afterDatasetsDraw(chart) { const ctx = chart.ctx; ctx.save(); ctx.fillStyle = txt; ctx.font = '600 10px "IBM Plex Mono", ui-monospace, monospace'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      chart.getDatasetMeta(0).data.forEach((bar, i) => ctx.fillText((provs[i].r * 100).toFixed(1) + '%', bar.x + 6, bar.y)); ctx.restore(); } };
    mk(idC, { type: 'bar', data: { labels: provs.map(p => p.k), datasets: [{ label: 'Conversion rate', data: provs.map(p => Math.round(p.r * 1000) / 10), backgroundColor: MKTG_DEMAND_C.leads, borderWidth: 0, borderRadius: 3, barThickness: 16 }] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, layout: { padding: { right: 44 } },
        onClick: (evt, els) => { if (!els || !els.length) return; const pk = provs[els[0].index].k; openMktgProviderDrill(pk, L.filter(x => (x.lead.prov || 'Unknown') === pk), y); },
        onHover: (evt, els) => { const t = evt.native && evt.native.target; if (t) t.style.cursor = els && els.length ? 'pointer' : 'default'; },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => { const p = provs[c.dataIndex]; const sp = QP ? (QP.byProv.get(p.k) || 0) : 0; const L1 = ' ' + (p.r * 100).toFixed(1) + '% · ' + fmt.int(p.c) + ' of ' + fmt.int(p.n) + ' leads'; return sp ? [L1, ' ' + fmt.usd0(sp) + ' spend · ' + fmt.usd0(sp / p.n) + ' per lead' + (p.c ? ' · ' + fmt.usd0(sp / p.c) + ' per sale' : '')] : L1; } } } },
        scales: { x: { beginAtZero: true, grid: { color: grid }, ticks: { color: txt, font: { size: 10 }, callback: (v) => v + '%' } }, y: { grid: { display: false }, ticks: { color: txt, font: { size: 11 } } } } },
      plugins: [endLabels] });
  }, 50);
  const canvas = (id, h) => el('div', { class: 'p-3', style: { height: h + 'px' } }, el('canvas', { id }));
  const matchNote = crm ? '' : ' Sales are not loaded yet, so nothing shows as converted — run a sync.';
  return el('div', { class: 'flex flex-col gap-4' },
    el('div', {}, el('div', { class: 'text-lg font-bold' }, 'Growth & marketing · ' + y),
      el('div', { class: 'text-xs', style: { color: 'var(--text-muted)' } }, 'Company-wide. Leads from GoHighLevel, sales matched in FieldRoutes on phone or email, spend from QuickBooks.' + matchNote)),
    tiles,
    el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 border-b flex items-center justify-between gap-3 flex-wrap', style: { borderColor: 'var(--border)' } },
        el('div', {}, el('div', { class: 'text-sm font-bold' }, 'Weekly conversion rate' + (wkProv ? ' · ' + wkProv : '')),
          el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, 'By the week the lead came in. The latest weeks read low until those leads have had time to close. Hover a week for the counts.')),
        el('select', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'Show the weekly rate for one provider',
          onchange: (e) => { state._mktDemandProv = e.target.value; mountApp(); } },
          el('option', { value: '', selected: !wkProv }, 'All providers'),
          ...[..._provCount.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => el('option', { value: k, selected: wkProv === k }, k + ' (' + fmt.int(n) + ')')))),
      weeks.length ? canvas(idB, 320) : el('div', { class: 'p-6 text-xs', style: { color: 'var(--text-muted)' } }, 'No leads in ' + y + (wkProv ? ' for ' + wkProv : '') + '.')),
    card('Conversion rate by provider', 'Providers with at least ' + MIN + ' leads in ' + y + ', best first. Click a bar for its leads and where each one stands in GoHighLevel.', provs.length ? canvas(idC, Math.max(160, provs.length * 30 + 50)) : el('div', { class: 'p-6 text-xs', style: { color: 'var(--text-muted)' } }, 'No provider has ' + MIN + ' leads yet.')),
    // Revenue by provider (rank + monthly trend) — moved here from Metrics (per Isaac, Oct 6). FieldRoutes revenue by the provider that earned the sale.
    (() => { try { return _mktgProviders(true); } catch (e) { console.warn('[demand] revenue by provider skipped', e); return null; } })(),
    // (Provider list table removed per Isaac, Oct 6: the bars carry it; hover a bar for leads, converted, spend and cost.)
    // (Lead flow check table moved into the Lead flow gaps bar at the top of Marketing; click the bar to open it. Per Isaac, Oct 6.)
    null);   // (QuickBooks spend-by-provider mapping card removed from the page per Isaac, Oct 6; names still map to providers automatically)
}

// ── QuickBooks spend by provider (per Isaac, Oct 6) ──────────────────────
// QuickBooks books every marketing charge under a Name (Google, Facebook,
// PESTNET.COM …). Each Name maps to a lead provider: the same auto rules the
// GoHighLevel labels use, or an admin's pick (adminRules.qboPayeeMap). The
// branch split still comes from the controller's allocation after close.
const QBO_PAYEE_SKIP = '__skip';
function qboPayeeMap() { const R = (typeof _adminRules === 'function') ? _adminRules() : null; return (R && R.qboPayeeMap) || {}; }
function setQboPayee(payee, val) { const m = Object.assign({}, qboPayeeMap()); const k = String(payee).trim().toLowerCase(); if (val == null || val === '') delete m[k]; else m[k] = val; _setAdminRule('qboPayeeMap', m); }
// → provider name, QBO_PAYEE_SKIP (not marketing spend on leads), or '' (not mapped yet).
function qboPayeeProvider(payee) {
  const k = String(payee || '').trim().toLowerCase(); if (!k) return '';
  const o = qboPayeeMap()[k]; if (o) return o;
  const a = (typeof ghlAutoProvider === 'function') ? ghlAutoProvider(k.replace(/\.com\b/, '')) : '';
  return (a && a !== GHL_NOT_LEAD && a !== 'Organic' && a !== 'Referral') ? a : '';
}
// One year of QuickBooks spend rolled up: by provider, what is unmapped, and every payee with its total.
function qboSpendByProvider(year) {
  const P = state.reportingIsSpendPayee; if (!P || !P.months) return null;
  const byProv = new Map(), payees = new Map(); let unmapped = 0, skipped = 0, total = 0, journal = 0;
  for (let i = 0; i < 12; i++) {
    const ym = _mktgYm(year, i); journal += Number((P.journal || {})[ym]) || 0;
    const M = P.months[ym]; if (!M) continue;
    for (const name in M) { const amt = Number(M[name]) || 0; if (!amt) continue; payees.set(name, (payees.get(name) || 0) + amt);
      const pv = qboPayeeProvider(name);
      if (pv === QBO_PAYEE_SKIP) { skipped += amt; continue; }
      total += amt;
      if (!pv) unmapped += amt; else byProv.set(pv, (byProv.get(pv) || 0) + amt); }
  }
  return { byProv, payees, unmapped, skipped, total, journal, memo: P.memo || {}, pulledAt: P.pulledAt };
}
// The mapping card: every QuickBooks payee this year, biggest first, with the provider it counts toward.
function _mktgPayeeCard(year, providers) {
  const Q = qboSpendByProvider(year);
  const head = (t, s) => el('div', { class: 'px-4 py-3 border-b', style: { borderColor: 'var(--border)' } }, el('div', { class: 'text-sm font-bold' }, t), el('div', { class: 'text-[11px] mt-0.5', style: { color: 'var(--text-muted)' } }, s));
  if (!Q) return el('div', { class: 'card overflow-hidden' }, head('QuickBooks spend by provider', 'Arrives with the next QuickBooks refresh (it runs nightly, and whenever the cached copy is more than a few hours old). Until then cost per lead is company-wide only.'));
  const canEdit = isAdminRole(state.profile && state.profile.role);
  const opts = [...new Set([...providers, ...(typeof MKTG_DEFAULT_CHANNELS !== 'undefined' ? MKTG_DEFAULT_CHANNELS : []), ...Q.byProv.keys()])].filter(Boolean).sort();
  const rows = [...Q.payees.entries()].sort((a, b) => b[1] - a[1]);
  const th = (t, right) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  return el('div', { class: 'card overflow-hidden' },
    head('QuickBooks spend by provider · ' + year, fmt.usd0(Q.total) + ' in marketing charges, ' + (Q.unmapped > 0 ? fmt.usd0(Q.unmapped) + ' not mapped to a provider yet' : 'all mapped') + '. Each QuickBooks name counts toward the provider picked here; journal entries (the office allocation at close) are left out so nothing is counted twice.'),
    el('div', { style: { overflow: 'auto', maxHeight: '420px' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', { style: { position: 'sticky', top: 0 } }, el('tr', {}, th('QuickBooks name'), th('Example description'), th('Spend', true), th('Counts toward'))),
      el('tbody', {}, ...rows.map(([name, amt]) => { const pv = qboPayeeProvider(name), manual = !!qboPayeeMap()[String(name).trim().toLowerCase()];
        return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'px-3 py-2 font-semibold whitespace-nowrap' }, name),
          el('td', { class: 'px-3 py-2', style: { color: 'var(--text-muted)' } }, Q.memo[name] || ''),
          el('td', { class: 'px-3 py-2 text-right tabular-nums' }, fmt.usd0(amt)),
          el('td', { class: 'px-3 py-2' }, canEdit
            ? el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: pv ? 'var(--border-2)' : '#DC2626', background: 'var(--card)', color: 'var(--text)' }, title: manual ? 'Picked by an admin' : (pv ? 'Matched automatically by name' : 'Not mapped yet'),
                onchange: (e) => { setQboPayee(name, e.target.value); _mktgDemand._m = null; mountApp(); } },
                el('option', { value: '', selected: !pv }, manual ? '↺ Back to automatic' : 'Not mapped'),
                ...opts.map(o => el('option', { value: o, selected: pv === o }, o)),
                el('option', { value: QBO_PAYEE_SKIP, selected: pv === QBO_PAYEE_SKIP }, 'Not lead spend (leave out)'))
            : el('span', {}, pv === QBO_PAYEE_SKIP ? 'Left out' : (pv || 'Not mapped')))); })))));
}

// ── Provider drilldown (per Isaac, Oct 6): every GoHighLevel lead credited to one provider, with where it stands —
// its GoHighLevel opportunity status and pipeline stage, and whether the same person became a sale in FieldRoutes.
// GoHighLevel opportunities by person (phone / email), built once per loaded file.
function _mktgOppIndex() {
  const G = state._ghl; if (!G || !G.opps) return null;
  if (_mktgOppIndex._m && _mktgOppIndex._m.src === G.opps) return _mktgOppIndex._m;
  const byPhone = new Map(), byEmail = new Map(); const stages = G.stages || [];
  for (const o of G.opps) { const rec = { d: o[0], status: String(o[5] || '').toLowerCase(), stage: (o[6] != null && o[6] >= 0 && stages[o[6]]) || '' };
    if (o[2]) { if (!byPhone.has(o[2])) byPhone.set(o[2], []); byPhone.get(o[2]).push(rec); }
    if (o[3]) { if (!byEmail.has(o[3])) byEmail.set(o[3], []); byEmail.get(o[3]).push(rec); } }
  return (_mktgOppIndex._m = { src: G.opps, byPhone, byEmail, hasStages: stages.length > 0 });
}
// The opportunity that belongs to a lead: the first one opened on or after the lead came in, else the person's latest.
function _mktgOppFor(lead, IX) {
  if (!IX) return null;
  const L = (lead.p && IX.byPhone.get(lead.p)) || (lead.e && IX.byEmail.get(lead.e)); if (!L || !L.length) return null;
  let after = null, last = null;
  for (const o of L) { if (!last || o.d > last.d) last = o; if (o.d >= lead.d && (!after || o.d < after.d)) after = o; }
  return after || last;
}
function openMktgProviderDrill(provider, list, year) {
  const IX = _mktgOppIndex();
  const STATUS = { open: 'Open', won: 'Won', lost: 'Lost', abandoned: 'Abandoned' };
  const rows = list.map(x => { const o = _mktgOppFor(x.lead, IX); const s = x.sale;
    return { d: x.lead.d, phone: x.lead.p || '', email: x.lead.e || '', own: x.lead.own || '', how: x.lead.how || '', office: x.lead.office || '',
      status: o ? (STATUS[o.status] || (o.status ? o.status.charAt(0).toUpperCase() + o.status.slice(1) : 'Open')) : 'No opportunity', stage: o ? o.stage : '',
      converted: !!x.converted, cust: s ? [String(s.first_name || '').trim(), String(s.last_name || '').trim()].filter(Boolean).join(' ') : '', svc: s ? String(s.subscription || '') : '', sold: s ? String(s.sold_date || '').slice(0, 10) : '', subStatus: s ? String(s.subscription_status || '') : '' }; })
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  let filt = null;   // { k: 'status' | 'stage' | 'conv', v }
  const tally = (key) => { const m = new Map(); for (const r of rows) { const k = r[key] || '—'; m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
  const conv = rows.filter(r => r.converted).length;
  const body = el('div', {});
  const SHOW = 400;
  const paint = () => {
    const shown = rows.filter(r => !filt || (filt.k === 'conv' ? r.converted === filt.v : (r[filt.k] || '—') === filt.v));
    const chip = (label, n, f) => { const on = filt && f && filt.k === f.k && filt.v === f.v;
      return el('button', { class: 'rounded-xl px-3 py-2 text-left transition hover:brightness-95', style: { background: on ? 'var(--accent)' : 'var(--card-2)', color: on ? 'var(--accent-text)' : 'var(--text)', minWidth: '104px', border: '1px solid var(--border)' }, title: f ? 'Click to show only these leads' : '', onclick: () => { filt = on || !f ? null : f; paint(); } },
        el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { opacity: '.75' } }, label), el('div', { class: 'text-lg font-black tabular-nums leading-tight' }, fmt.int(n)),
        el('div', { class: 'text-[10px] tabular-nums', style: { opacity: '.75' } }, rows.length ? (n / rows.length * 100).toFixed(1) + '%' : '')); };
    const lab = (t) => el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold mt-3 mb-1', style: { color: 'var(--text-subtle)' } }, t);
    const th = (t) => el('th', { class: 'px-3 py-2 text-left text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 } }, t);
    const td = (t, o = {}) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap' + (o.bold ? ' font-semibold' : ''), style: { color: o.color } }, t);
    const stCol = (s) => s === 'Won' ? '#5F6C5B' : s === 'Lost' || s === 'Abandoned' ? '#DC2626' : s === 'No opportunity' ? 'var(--text-subtle)' : undefined;
    body.replaceChildren(...[
      el('div', { class: 'px-6 pb-4' },
        lab('Outcome in FieldRoutes (this is what the conversion rate counts)'),
        el('div', { class: 'flex gap-2 flex-wrap' }, chip('All leads', rows.length, null), chip('Became a sale', conv, { k: 'conv', v: true }), chip('No sale yet', rows.length - conv, { k: 'conv', v: false })),
        lab('Status in GoHighLevel'),
        el('div', { class: 'flex gap-2 flex-wrap' }, ...tally('status').map(([k, n]) => chip(k, n, { k: 'status', v: k }))),
        IX && IX.hasStages ? lab('Pipeline stage in GoHighLevel') : null,
        IX && IX.hasStages ? el('div', { class: 'flex gap-2 flex-wrap' }, ...tally('stage').slice(0, 12).map(([k, n]) => chip(k === '—' ? 'No stage' : k, n, { k: 'stage', v: k }))) : el('div', { class: 'text-[11px] mt-2', style: { color: 'var(--text-muted)' } }, 'Pipeline stages arrive with the next GoHighLevel sync after this update is deployed.')),
      el('div', { class: 'overflow-auto', style: { borderTop: '1px solid var(--border)', maxHeight: '46vh' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, ...['Lead date', 'Phone', 'Email', 'GoHighLevel source', 'Credited by', 'GHL status', 'GHL stage', 'FieldRoutes sale', 'Sold', 'Service', 'Account'].map(th))),
        el('tbody', {}, ...shown.slice(0, SHOW).map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          td(r.d), td(r.phone ? r.phone.replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3') : ''), td(r.email), td(r.own), td(r.how), td(r.status, { bold: true, color: stCol(r.status) }), td(r.stage),
          td(r.converted ? (r.cust || 'Yes') : 'No', { bold: r.converted, color: r.converted ? '#5F6C5B' : 'var(--text-subtle)' }), td(r.sold), td(r.svc), td(r.subStatus)))))),
      shown.length > SHOW ? el('div', { class: 'px-6 py-2 text-[11px]', style: { color: 'var(--text-muted)' } }, 'Showing the newest ' + SHOW + ' of ' + fmt.int(shown.length) + '. Export for all of them.') : null].filter(Boolean));
  };
  const exportCsv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [['Lead date', 'Phone', 'Email', 'GoHighLevel source', 'Credited by', 'GHL status', 'GHL stage', 'Became a sale', 'Customer', 'Sold', 'Service', 'Account status'].join(',')];
    for (const r of rows) lines.push([r.d, r.phone, r.email, r.own, r.how, r.status, r.stage, r.converted ? 'Yes' : 'No', r.cust, r.sold, r.svc, r.subStatus].map(esc).join(','));
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })); const a = el('a', { href: url, download: ('ridd-leads-' + provider + '-' + year).replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.csv' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url); };
  paint();
  overlay.append(el('div', { class: 'card w-full my-8 overflow-hidden flex flex-col', style: { maxHeight: 'calc(100vh - 64px)', overflowY: 'auto' } },
    el('div', { class: 'flex items-start justify-between p-6 pb-2' },
      el('div', {}, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Leads in GoHighLevel · ' + year),
        el('h2', { class: 'text-xl font-bold mt-0.5' }, provider),
        el('div', { class: 'text-xs mt-1', style: { color: 'var(--text-muted)' } }, fmt.int(rows.length) + ' leads credited to this provider · ' + fmt.int(conv) + ' became a sale (' + (rows.length ? (conv / rows.length * 100).toFixed(1) : '0') + '%). Click a tile to filter.')),
      el('div', { class: 'flex items-center gap-2 shrink-0' },
        el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-semibold border cursor-pointer', style: { background: 'var(--card-2)', color: 'var(--text)', borderColor: 'var(--border)' }, onclick: exportCsv }, '↓ Export CSV'),
        el('button', { class: 'text-2xl leading-none', style: { color: 'var(--text-muted)' }, 'aria-label': 'Close', onclick: close }, '×'))),
    body));
  document.body.append(overlay);
  if (typeof trackAction === 'function') trackAction('drill', 'Marketing demand · provider', { rows: rows.length });
}

// ── Marketing task: lead flow gaps (per Isaac, Oct 6) ────────────────────
// One line at the top of every Marketing sub-tab: any ad platform whose own lead count is well above what GoHighLevel
// holds for it this year (GoHighLevel captured under 80%). Click the bar and the full Lead flow check opens right under it
// (GoHighLevel is the source of truth for leads; the ad platforms' own counts are the second opinion).
const MKTG_FLOW_MIN = 0.8;
function mktgLeadFlowTask(opts) {
  opts = opts || {};
  const y = _mktgYearSel();
  if (typeof reportingLoadAdSpend === 'function') reportingLoadAdSpend(y);
  if (typeof ghlLoadLeads === 'function') ghlLoadLeads();
  const G = (typeof ghlLeads === 'function') ? ghlLeads() : null;
  const AP = (typeof adPlatformIndex === 'function') ? adPlatformIndex(y, _mktgBranchList(y).all) : null;
  if (!G || !AP) return null;
  const ghlN = new Map(); for (const l of G.leads) if (l.y === String(y)) ghlN.set(l.prov, (ghlN.get(l.prov) || 0) + 1);
  const all = [...AP.has].map(pv => { let plat = 0; for (let i = 0; i < 12; i++) plat += AP.cell([pv], null, i, 'leads') || 0; const g = ghlN.get(pv) || 0; return { pv, plat, g, cap: plat > 0 ? g / plat : null }; })
    .filter(r => r.plat > 0 || r.g > 0).sort((a, b) => b.plat - a.plat);
  const gaps = all.filter(r => r.plat >= 20 && r.cap != null && r.cap < MKTG_FLOW_MIN).sort((a, b) => a.cap - b.cap);
  const n = gaps.length, open = opts.embed ? true : !!state._mktFlowOpen;
  if (opts.info) return { n, text: gaps.map(r => r.pv + ': GoHighLevel has ' + fmt.int(r.g) + ' of the ' + fmt.int(r.plat) + ' leads the platform reports (' + (r.cap * 100).toFixed(0) + '%)').join(' · ') };
  const th = (t, right) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const table = !open ? null : el('div', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    el('div', { class: 'px-4 py-2 text-[11px]', style: { color: 'var(--text-muted)' } }, 'Lead flow check for ' + y + '. GoHighLevel is where every lead should land. This compares it with what each ad platform says it delivered. A platform reporting far more than GoHighLevel holds means leads are being lost on the way in.'),
    all.length ? el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Provider'), th('Platform says', true), th('In GoHighLevel', true), th('Difference', true), th('Captured', true))),
      el('tbody', {}, ...all.map(r => { const low = r.cap != null && r.cap < MKTG_FLOW_MIN;
        return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'px-3 py-2 font-semibold' }, r.pv), el('td', { class: 'px-3 py-2 text-right tabular-nums' }, fmt.int(r.plat)), el('td', { class: 'px-3 py-2 text-right tabular-nums' }, fmt.int(r.g)),
          el('td', { class: 'px-3 py-2 text-right tabular-nums' }, (r.g - r.plat > 0 ? '+' : r.g - r.plat < 0 ? '−' : '') + fmt.int(Math.abs(r.g - r.plat))),
          el('td', { class: 'px-3 py-2 text-right tabular-nums font-bold', style: low ? { color: '#DC2626' } : {} }, r.cap == null ? '—' : (r.cap * 100).toFixed(0) + '%' + (low ? ' ⚠' : ''))); }))))
      : el('div', { class: 'px-4 py-3 text-xs', style: { color: 'var(--text-muted)' } }, 'No ad platform has reported leads for ' + y + ' yet.'));
  if (opts.embed) return table;
  return el('div', { class: 'card overflow-hidden' },
    el('button', { class: 'w-full flex items-center gap-2 px-4 py-2.5 text-left', title: open ? 'Hide the lead flow check' : 'Show the lead flow check', onclick: () => { state._mktFlowOpen = !open; mountApp(); } },
      el('span', { class: 'inline-block rounded-full shrink-0', style: { width: '8px', height: '8px', background: n ? '#DC2626' : 'var(--ok)' } }),
      el('span', { class: 'text-[11px] uppercase tracking-widest font-bold shrink-0' }, 'To do · Lead flow gaps'),
      el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, n
        ? gaps.map(r => r.pv + ': GoHighLevel has ' + fmt.int(r.g) + ' of the ' + fmt.int(r.plat) + ' leads the platform reports (' + (r.cap * 100).toFixed(0) + '%)').join(' · ') + '. Check the form or integration that sends these leads in.'
        : 'All clear — GoHighLevel holds at least ' + (MKTG_FLOW_MIN * 100).toFixed(0) + '% of the leads each ad platform reports for ' + y + '.'),
      n ? el('span', { class: 'ml-auto text-sm font-black tabular-nums', style: { color: '#DC2626' } }, String(n)) : null,
      el('span', { class: n ? 'text-[11px]' : 'ml-auto text-[11px]', style: { color: 'var(--text-muted)' } }, open ? '▴' : '▾')),
    table);
}

// ── Lead flow, as a table on the Marketing Dashboard (per Isaac, Dec 15 2026: "this isnt really an audit task but this
// should be a table on the marketing dashboard", then "make that a bit more comprehensive too for all channels").
// One row per channel for the year on the page: what the ad platform says it delivered (only Facebook, Google Ads and
// Google Local Services report a count; the rest read "no platform count"), what Pest AI (GoHighLevel) holds, the
// difference and the share captured, then the new sales FieldRoutes has for the channel and Lead → Serviced (new sales ÷
// Pest AI leads, on the Dashboard's own lead and sale counts). The capture figures are the Auditing task's, unchanged.
// It follows the period picked at the top of the Dashboard (per Isaac, Dec 15 2026: "lead flow table should follow the
// same date range filter on the top of the marketing table, not just default to ytd"): one month, or the months of a
// range. Platform counts come by whole month, so a range cut off mid-month (the "same stretch" of a prior year) shows
// the platform's whole last month against Pest AI leads up to the cut-off day.
// Export (per Isaac, Dec 15 2026: "give me a table export button. This is what im going to use to feed pest ai for
// fixing attribution issues. EVERYTHING should be Source | Office. If no Office is available or we cant tie anything
// to an office, we should do Source | Unknown"). One row per Source | Office. Pure: chans = the table's channels in
// order; xs = one office -> channel -> { leads, s } map per month of the period (the Dashboard's own lead and sale
// counts; a lead's office is the one in its source label, then Pest AI's office tag, then its ZIP); plat(channel) =
// the platform's total or null when it reports none; platBy(channel, office) = the part tied to that office.
function mktgLeadFlowExportRows(chans, xs, offices, plat, platBy) {
  const UNK = 'Unknown', norm = (o) => { const t = String(o || '').trim(); return !t || /^(no branch|unknown|n\/?a)$/i.test(t) ? UNK : t; };
  const out = [];
  for (const pv of chans) {
    const by = new Map(); const get = (o) => by.get(o) || by.set(o, { leads: 0, s: 0, plat: null }).get(o);
    for (const x of xs) for (const o in (x || {})) { const c = x[o][pv]; if (!c) continue; const g = get(norm(o)); g.leads += c.leads || 0; g.s += c.s || 0; }
    const pt = plat(pv);
    if (pt != null) { let tied = 0; for (const o of offices) { const v = platBy(pv, o) || 0; if (v > 0) { get(norm(o)).plat = (get(norm(o)).plat || 0) + v; tied += v; } }
      const rest = pt - tied; if (rest > 0.5) get(UNK).plat = (get(UNK).plat || 0) + rest;
      for (const g of by.values()) if (g.plat == null) g.plat = 0; }
    const keys = [...by.keys()].filter(o => by.get(o).leads || by.get(o).s || by.get(o).plat).sort((a, b) => ((a === UNK) - (b === UNK)) || (by.get(b).leads - by.get(a).leads) || a.localeCompare(b));
    for (const o of keys) { const g = by.get(o), pl = g.plat == null ? null : Math.round(g.plat);
      out.push({ key: pv + ' | ' + o, source: pv, office: o, plat: pl, leads: g.leads, diff: pl == null ? null : g.leads - pl, cap: pl > 0 ? g.leads / pl : null, s: g.s, l2b: g.leads > 0 ? g.s / g.leads : null }); }
  }
  return out;
}
function mktgLeadFlowCsv(rows, label) {
  if (!rows.length) return toast('Nothing to export', 'warn');
  const pc = (v) => v == null ? '' : (v * 100).toFixed(1) + '%', n = (v) => v == null ? '' : v;
  const lines = [['Source | Office', 'Source', 'Office', 'Platform says', 'In Pest AI', 'Difference', 'Captured', 'New sales', 'Lead to Serviced'].join(',')]
    .concat(rows.map(r => [csvEsc(r.key), csvEsc(r.source), csvEsc(r.office), n(r.plat), r.leads, n(r.diff), pc(r.cap), r.s, pc(r.l2b)].join(',')));
  const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
  const a = el('a', { href: url, download: 'lead-flow-' + String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.csv' });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
// Lead flow table (per Isaac, Dec 15 2026: "lead flow here should follow the opportunity process we have with pest ai
// where all the leads should hypothetically all be Source | Office ... just pest ai data on leads coming in").
// One row per Source | Office from the Pest AI opportunities the Dashboard counts as leads (the same list behind the
// Lead flow export): source = the opportunity's channel, office = source label, then Pest AI's office tag, then ZIP;
// no office = Unknown. Pure: leads = mkpAllLeads().leads ({ d: 'YYYY-MM-DD', prov, market }).
function mktgLeadFlowPaRows(leads, y, first, last, cap) {
  const by = new Map(), UNK = 'Unknown'; let total = 0;
  for (const l of (leads || [])) {
    const d = String(l.d || ''); if (d.slice(0, 4) !== String(y)) continue;
    const mi = Number(d.slice(5, 7)) - 1; if (mi < first || mi > last) continue;
    if (cap > 0 && mi === last && Number(d.slice(8, 10)) > cap) continue;
    const o = String(l.market || '').trim(), office = !o || /^(no branch|unknown|n\/?a)$/i.test(o) ? UNK : o, src = l.prov === 'Unmapped' ? 'Unmapped' : l.prov;
    const k = src + ' | ' + office; const r = by.get(k) || by.set(k, { key: k, source: src, office, leads: 0 }).get(k); r.leads++; total++;
  }
  const st = new Map(); for (const r of by.values()) st.set(r.source, (st.get(r.source) || 0) + r.leads);
  const rows = [...by.values()].sort((a, b) => (st.get(b.source) - st.get(a.source)) || a.source.localeCompare(b.source) || ((a.office === UNK) - (b.office === UNK)) || (b.leads - a.leads) || a.office.localeCompare(b.office));
  return { rows, total };
}
// The leads behind one Source (and optionally one Office) row of the Lead flow table, for the contact list and its export
// (per Isaac, Dec 17 2026: "contact information inside of Pest AI so I can go look at them ... find or send or upload to Pest AI
// and fix the misattributed ones", and "include the reason for why we are attributing the lead to that source and location").
// Same filter as mktgLeadFlowPaRows, so the rows add up to the table's counts. Pure.
function mktgLeadFlowPick(leads, y, first, last, cap, source, office, stage) {
  const UNK = 'Unknown', out = [];
  for (const l of (leads || [])) {
    const d = String(l.d || ''); if (d.slice(0, 4) !== String(y)) continue;
    const mi = Number(d.slice(5, 7)) - 1; if (mi < first || mi > last) continue;
    if (cap > 0 && mi === last && Number(d.slice(8, 10)) > cap) continue;
    const o = String(l.market || '').trim(), off = !o || /^(no branch|unknown|n\/?a)$/i.test(o) ? UNK : o, src = l.prov === 'Unmapped' ? 'Unmapped' : l.prov;
    if (source != null && src !== source) continue; if (office != null && off !== office) continue; if (stage != null && _lfStageName(l.stage) !== stage) continue;
    out.push(Object.assign({}, l, { _src: src, _off: off }));
  }
  return out.sort((a, b) => String(b.d).localeCompare(String(a.d)) || String(b.t || '').localeCompare(String(a.t || '')));
}
function _lfPhone(p) { const t = String(p || '').replace(/\D/g, ''), m = /^1?(\d{3})(\d{3})(\d{4})$/.exec(t); return m ? '(' + m[1] + ') ' + m[2] + '-' + m[3] : String(p || ''); }
function _lfWhyOffice(l) { return l.mktBy ? 'Office from the ' + l.mktBy : 'No office in the Pest AI source label, the contact\u2019s office tag or its ZIP: Unknown'; }
const _LF_COLS = [['Lead date', (l) => l.d || ''], ['Phone', (l) => _lfPhone(l.p)], ['Email', (l) => l.e || ''], ['Pest AI source', (l) => l.label || ''], ['Channel', (l) => l._src], ['Why this channel', (l) => l.provBy || ''],
  ['Office', (l) => l._off], ['Why this office', _lfWhyOffice], ['Campaign', (l) => l.campaign || ''], ['Pest AI stage', (l) => l.stage || ''], ['Came in as', (l) => ({ ai: 'AI call', call: 'Call', form: 'Form' })[l.type] || '']];
function mktgLeadFlowContactsCsv(list, label) {
  if (!list.length) return toast('Nothing to export', 'warn');
  const lines = [_LF_COLS.map(c => csvEsc(c[0])).join(',')].concat(list.map(l => _LF_COLS.map(c => csvEsc(c[1](l))).join(',')));
  const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
  const a = el('a', { href: url, download: 'lead-flow-contacts-' + String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.csv' });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function mktgLeadFlowContactsModal(title, list, label) {
  const overlay = el('div', { class: 'modal-overlay' }), close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const q = el('input', { type: 'search', placeholder: 'Search phone, email, source, reason\u2026', class: 'rounded-lg border px-2.5 text-[12px]', style: { height: '30px', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', minWidth: '220px', flex: '1 1 220px' } });
  const count = el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }), tbody = el('tbody', {});
  const cap = 300; let view = list;
  const paint = () => {
    const t = q.value.trim().toLowerCase(); view = t ? list.filter(l => _LF_COLS.some(c => String(c[1](l)).toLowerCase().includes(t))) : list;
    count.textContent = fmt.int(view.length) + ' lead' + (view.length === 1 ? '' : 's') + (view.length > cap ? ' \u00b7 showing the first ' + cap + ', export for all' : '');
    tbody.replaceChildren(...view.slice(0, cap).map(l => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, ..._LF_COLS.map(([h, f]) => el('td', { class: 'px-3 py-1.5 align-top ' + (h === 'Why this channel' || h === 'Why this office' ? '' : 'whitespace-nowrap'), style: { fontSize: '11.5px', minWidth: h.startsWith('Why') ? '220px' : undefined, color: h.startsWith('Why') ? 'var(--text-muted)' : undefined } }, f(l) || '\u2014')))));
  };
  q.oninput = paint; paint();
  overlay.append(el('div', { class: 'card', style: { width: 'min(1280px, 98vw)', maxHeight: '88vh', display: 'flex', flexDirection: 'column', margin: '6vh auto 0' }, onclick: (e) => e.stopPropagation() },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, title), count, el('span', { class: 'flex-1' }), q,
      el('button', { type: 'button', class: 'text-[11px] font-bold underline', style: { color: 'var(--accent)', textUnderlineOffset: '2px' }, onclick: () => mktgLeadFlowContactsCsv(view, label + ' ' + title) }, '\u2193 Export these (CSV)'),
      el('button', { type: 'button', class: 'text-[12px] font-bold px-2', 'aria-label': 'Close', onclick: close }, '\u2715')),
    el('div', { class: 'text-[11px] px-5 pb-2', style: { color: 'var(--text-muted)' } }, 'Phone and email are how to find the contact in Pest AI. Names are not kept in the app. \u201cWhy\u201d says which rule put the lead on that channel and office.'),
    el('div', { class: 'scroll-x', style: { overflow: 'auto', borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, ..._LF_COLS.map(c => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 } }, c[0])))), tbody))));
  document.body.append(overlay);
}
// Pipeline view helpers (per Isaac, Dec 17 2026): where each channel's leads sit in the Pest AI pipeline right now.
// Only the CURRENT stage is kept per opportunity (plus the first stage it was seen in), so this shows where leads are, not
// how far each one got. Stage order follows the pipeline's own flow; names are whatever the pipeline calls them.
// Pest AI's own pipeline, left to right (per Isaac, Dec 17 2026, from the board): New Lead (Calls and Forms are one stage here),
// AI Calls, Text Preferred, No Contact, Needs Follow Up, Sold, Lost, Current Customers. Colours are the board's column colours.
// Any stage name not listed sorts after them, so an unexpected one shows in the legend instead of vanishing.
const _LF_STAGES = [[/new lead/i, 'New Lead', '#8E96A8'], [/\bai\b.*calls?|ai calls?/i, 'AI Calls', '#B3AB9B'], [/text pref/i, 'Text Preferred', '#8FA3BF'], [/no contact/i, 'No Contact', '#7C7A75'],
  [/follow ?up/i, 'Needs Follow Up', '#F0A868'], [/sold|won/i, 'Sold', '#3FA66B'], [/lost|abandon|dead|dnc|do not/i, 'Lost', '#E5656A'], [/current customer/i, 'Current Customers', '#9A94E0']];
function _lfStageName(n) { const t = String(n || '').trim(); if (!t) return '(no stage)'; for (const [rx, nm] of _LF_STAGES) if (rx.test(t)) return nm; return t; }
function _lfStageRank(n) { const k = _LF_STAGES.findIndex(x => x[1] === n); return k < 0 ? 20 : k; }
function _lfStageColor(n, i) { const f = _LF_STAGES.find(x => x[1] === n); return f ? f[2] : n === '(no stage)' ? '#C9C4BA' : ['#2F4858', '#566579', '#1D5FB8'][i % 3]; }
function mktgLeadFlowCard(_ym0, _RNG0, _cur0) {
  // Follows the Marketing page's own date range (per Isaac, Dec 17 2026: "it should be tied to the daterange at the top of the page"),
  // with a Month | Year toggle: Month = the page's month (the last month of a range), Year = January through that month, or the
  // page's range itself when it already is one, so a channel's year to date sits one click away.
  const _base = _RNG0 ? _RNG0.through : _ym0;
  const _span = _RNG0 ? 'year' : 'month';   // the page's own range drives everything; the old Month | Year toggle is gone (per Isaac, Dec 17 2026)
  const ym = _base, _by = Number(String(_base).slice(0, 4)), _bmi = Number(String(_base).slice(5, 7)) - 1;
  const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const RNG = _span === 'year' ? (_RNG0 || { year: _by, last: _bmi, cap: 0, kind: 'ytd', through: _base, label: 'Jan\u2013' + MONS[_bmi] + ' ' + _by }) : null;
  let cur = null;
  try { cur = _span === 'year' ? (_RNG0 ? _cur0 : (typeof mklRange === 'function' ? mklRange(_by, _bmi, 0) : null)) : (_RNG0 ? (typeof mklMonth === 'function' ? mklMonth(_base) : null) : _cur0); } catch (e) { cur = null; }
  const _per = ym ? { year: RNG ? RNG.year : Number(String(ym).slice(0, 4)), first: RNG ? 0 : Number(String(ym).slice(5, 7)) - 1, last: RNG ? RNG.last : Number(String(ym).slice(5, 7)) - 1, cap: RNG ? (RNG.cap || 0) : 0,
    label: RNG ? (RNG.label || String(RNG.year)) : (typeof _mklLblS === 'function' ? _mklLblS(ym) : ym) } : null;
  const y = _per ? _per.year : _mktgYearSel();
  if (typeof reportingLoadAdSpend === 'function') reportingLoadAdSpend(y);
  if (typeof ghlLoadLeads === 'function') ghlLoadLeads();
  const G = (typeof ghlLeads === 'function') ? ghlLeads() : null;
  const AP = (typeof adPlatformIndex === 'function') ? adPlatformIndex(y, _mktgBranchList(y).all) : null;
  if (!G) return null;
  const _inPer = (l) => l.y === String(y) && (!_per || (l.mi >= _per.first && l.mi <= _per.last && !(_per.cap > 0 && l.mi === _per.last && Number(String(l.d).slice(8, 10)) > _per.cap)));
  const ghlN = new Map(); for (const l of G.leads) if (_inPer(l)) ghlN.set(l.prov, (ghlN.get(l.prov) || 0) + 1);
  const platOf = (pv) => { if (!AP || !AP.has.has(pv)) return null; let t = 0; for (let i = (_per ? _per.first : 0); i <= (_per ? _per.last : 11); i++) t += AP.cell([pv], null, i, 'leads') || 0; return t; };
  const now = new Date(), last = Number(y) === now.getFullYear() ? now.getMonth() : 11;
  let CH = {}, XO = {}; try { const _rg = (cur && cur.ch && cur.x) ? cur : (typeof mklRange === 'function' ? (mklRange(Number(y), last, 0) || {}) : {}); CH = (cur && cur.ch) || _rg.ch || {}; XO = (cur && cur.x) || _rg.x || {}; } catch (e) { CH = {}; XO = {}; }
  const _xk = new Map(Object.keys(XO).map(k => [String(k).trim().toLowerCase(), k]));
  const xOf = (off, src) => { const k = _xk.get(String(off || '').trim().toLowerCase()); return k && XO[k] && XO[k][src] ? XO[k][src] : null; };
  const shown = (k) => typeof _mkxShown !== 'function' || _mkxShown(k);
  const names = [...new Set([...(AP ? [...AP.has] : []), ...ghlN.keys(), ...Object.keys(CH).filter(k => (CH[k].leads || 0) > 0)])].filter(shown);
  const rows = names.map(pv => { const plat = platOf(pv), g = ghlN.get(pv) || 0, c = CH[pv] || {};
    return { pv, plat, g, cap: plat > 0 ? g / plat : null, leads: c.leads || 0, s: c.s || 0 }; })
    .filter(r => (r.plat || 0) > 0 || r.g > 0).sort((a, b) => ((b.plat != null) - (a.plat != null)) || (b.g - a.g));
  if (!rows.length) return null;
  const _AL = typeof mkpAllLeads === 'function' ? mkpAllLeads() : null;
  const PA = mktgLeadFlowPaRows(_AL ? _AL.leads : [], y, _per ? _per.first : 0, _per ? _per.last : 11, _per ? _per.cap : 0);
  if (!PA.rows.length) return null;
  const th = (t, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (v, st) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap text-left', style: Object.assign({ borderLeft: '1px solid var(--border)' }, st || {}) }, v);
  // One row per SOURCE (the channel), with its Source | Office rows folded underneath (per Isaac, Dec 17 2026: "Facebook would be the
  // main tab, then within that Facebook | Detroit, Facebook | Atlanta ... what I'm really looking for is all sources coming through
  // in Pest AI correct, and do they tie to a source inside FieldRoutes"). The FieldRoutes column answers the second half: the
  // FieldRoutes sources (Configurations > FieldRoutes sources, mapped to channels by frChannelOf) that land on this channel, and the
  // new sales FieldRoutes booked on it in the period. No FieldRoutes source = leads that can never tie to a sale; Unmapped = Pest AI
  // source no channel claims. Top 15 sources, then "Show more" adds 15 at a time; the All sources total stays at the bottom.
  // FieldRoutes sources INCLUDING hidden ones (Pest Net is hidden in FieldRoutes but still books sales; per Isaac, Dec 17 2026).
  // mkpFrSources() skips fr_visible === false, so it is not used here. The sync marks hidden FieldRoutes sources is_active=false, so is_active is not tested either.
  const frNames = (() => { const o = new Set(); for (const x of (state.sources || [])) { if (!x || !x.fr_source_id) continue; if (typeof sourceIsRenewal === 'function' && sourceIsRenewal(x)) continue; const n = String(x.name || '').trim(); if (n) o.add(n); } return [...o].sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1); })();
  const _nk = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const frOf = (prov) => frNames.filter(n => { try { return frChannelOf(n) === prov || _nk(n) === _nk(prov); } catch (e) { return false; } });
  const groups = new Map();
  for (const r of PA.rows) { const g = groups.get(r.source) || groups.set(r.source, { source: r.source, leads: 0, kids: [] }).get(r.source); g.leads += r.leads; g.kids.push(r); }
  const GR = [...groups.values()];   // already in source-size order (mktgLeadFlowPaRows sorts by source total)
  const STEP = 15; const openPipe = new Set();
  const tie = (g) => {
    const fr = g.source === 'Unmapped' ? [] : frOf(g.source), sold = (CH[g.source] && CH[g.source].s) || 0;
    const bad = g.source === 'Unmapped' ? ['Not mapped to a channel', '#DC2626'] : !fr.length ? ['No FieldRoutes source', '#A9441F'] : null;
    return { fr, sold, label: bad ? bad[0] : fr.length === 1 ? fr[0] : fr[0] + ' +' + (fr.length - 1), color: bad ? bad[1] : '#5F6C5B', ok: !bad,
      tip: bad ? (g.source === 'Unmapped' ? 'Pest AI sources that no channel claims yet \u2014 map them on the Marketing to-do card' : 'No active FieldRoutes source is mapped to the ' + g.source + ' channel, so these leads cannot tie to a booked sale') : 'FieldRoutes sources on this channel: ' + fr.join(', ') };
  };
  const _pf = _per ? _per.first : 0, _pl = _per ? _per.last : last, _pc = _per ? _per.cap : 0, _plab = _per ? _per.label : String(y);
  const pick = (src, off) => mktgLeadFlowPick(_AL ? _AL.leads : [], y, _pf, _pl, _pc, src, off);
  // Lead -> Serviced is a COHORT rate (per Isaac, Dec 17 2026): of the leads that landed in this month, how many have booked (initial
  // pending or serviced) within the conversion window, matched by phone / email like the Marketing dashboard. A lead stays in the
  // month it landed, so a later booking raises that earlier month's rate. null when the FieldRoutes subscriptions are not loaded.
  const pcell0 = (v, st) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap text-left', style: Object.assign({ borderLeft: '1px solid var(--border)' }, st || {}) }, v);
  const _win = (() => { try { return Number(mkpFilters().win) || 30; } catch (e) { return 30; } })();
  const COH = (() => {
    try {
      if (!_AL || typeof semLeadConversions !== 'function' || typeof _mkmOfficeCrmIndex !== 'function' || !(state.reportingSubscriptions || []).length) return null;
      const crm = _mkmOfficeCrmIndex(); if (!crm) return null;
      const start = y + '-' + String(_pf + 1).padStart(2, '0') + '-01', UNKO = /^(no branch|unknown|n\/?a)$/i;
      const conv = semLeadConversions(_AL.leads.filter(l => String(l.d || '') >= start), crm, _win);
      const bySrc = new Map(), byKey = new Map(), byMo = new Map(), moAll = new Map(); let n = 0;
      for (const x of conv) {
        const l = x.lead, ld = String(l.d || ''), lmi = Number(ld.slice(5, 7)) - 1;
        if (ld.slice(0, 4) !== String(y) || lmi < _pf || lmi > _pl || (_pc > 0 && lmi === _pl && Number(ld.slice(8, 10)) > _pc)) continue;
        const sl = x.sale, ist = sl ? String(sl.initial_status || '').trim().toLowerCase() : '';
        if (!x.converted || !sl || !(sl.initial_serviced_date || ist === 'completed' || ist === 'pending')) continue;
        const o = String(l.market || '').trim(), off = !o || UNKO.test(o) ? 'Unknown' : o, src = l.prov === 'Unmapped' ? 'Unmapped' : l.prov;
        bySrc.set(src, (bySrc.get(src) || 0) + 1); byKey.set(src + '|' + off, (byKey.get(src + '|' + off) || 0) + 1); byMo.set(src + '|' + lmi, (byMo.get(src + '|' + lmi) || 0) + 1); moAll.set(lmi, (moAll.get(lmi) || 0) + 1); n++;
      }
      return { bySrc, byKey, byMo, moAll, n };
    } catch (e) { return null; }
  })();
  // Month by month (per Isaac, Dec 17 2026): leads per channel per month of the page range (same counting as the table), and the
  // FieldRoutes month (bookings, revenue) for each, so the grid and the month rows under each channel read the same numbers.
  const MIDX = []; for (let i = _pf; i <= _pl; i++) MIDX.push(i);
  const ML = new Map();
  for (const l of (_AL ? _AL.leads : [])) {
    const d = String(l.d || ''); if (d.slice(0, 4) !== String(y)) continue;
    const mi = Number(d.slice(5, 7)) - 1; if (mi < _pf || mi > _pl) continue;
    if (_pc > 0 && mi === _pl && Number(d.slice(8, 10)) > _pc) continue;
    const src = l.prov === 'Unmapped' ? 'Unmapped' : l.prov; ML.set(src + '|' + mi, (ML.get(src + '|' + mi) || 0) + 1); ML.set('*|' + mi, (ML.get('*|' + mi) || 0) + 1);
  }
  const MO = MIDX.map(mi => { try { return typeof mklMonth === 'function' ? mklMonth(y + '-' + String(mi + 1).padStart(2, '0'), mi === _pl ? _pc : 0) : null; } catch (e) { return null; } });
  const moLbl = (mi) => MONS[mi] + ' ' + y + (mi === _pl && (_pc > 0 || (Number(y) === now.getFullYear() && mi === now.getMonth())) ? ' (to date)' : '');
  const dlt = (a, b, pp) => !(b > 0) && !pp ? null : el('span', { class: 'text-[10px] ml-1', style: { color: a >= b ? '#1F9D5C' : '#DC2626' } }, (a >= b ? '\u25B2 ' : '\u25BC ') + (pp ? Math.abs((a - b) * 100).toFixed(1) + ' pt' : Math.abs(Math.round((a - b) / b * 100)) + '%'));
  const rateCell = (b, n, st) => pcell0(b == null || !(n > 0) ? '\u2014' : el('span', { title: b + ' of ' + n + ' leads in this period: pending / serviced \u00f7 leads' }, (b / n * 100).toFixed(1) + '%'), Object.assign({ fontWeight: '800' }, st || {}));
  // Pipeline = one row per channel (▸ opens its office breakdown): a bar of where its leads sit now, the share in a Sold stage,
  // and the lead to serviced rate from FieldRoutes (the channel's new sales, same figure as Channel metrics, over its Pest AI leads).
  const pipeView = el('div', { 'data-lf-view': 'pipeline' });
  let pipeShown = STEP;
  const drawPipe = () => {
    const all = pick(null, null), names = new Map();
    for (const l of all) { const k = _lfStageName(l.stage); names.set(k, (names.get(k) || 0) + 1); }
    const order = [...names.keys()].sort((a, b) => (_lfStageRank(a) - _lfStageRank(b)) || (names.get(b) - names.get(a)) || a.localeCompare(b));
    const col = new Map(order.map((n, i) => [n, _lfStageColor(n, i)]));
    const by = new Map(); for (const l of all) { const g = by.get(l._src) || by.set(l._src, { src: l._src, n: 0, st: new Map() }).get(l._src); g.n++; const k = _lfStageName(l.stage); g.st.set(k, (g.st.get(k) || 0) + 1); }
    const chans = [...by.values()].sort((a, b) => b.n - a.n), soldRx = /sold|won|book/i, lostRx = /lost|abandon|dead|dnc|do not/i, ncRx = /no contact/i;
    const cnt = (g, rx) => [...g.st].filter(([k]) => rx.test(k)).reduce((t, [, v]) => t + v, 0), tot = chans.reduce((t, g) => t + g.n, 0);
    const avgLost = tot ? chans.reduce((t, g) => t + cnt(g, lostRx), 0) / tot : 0, avgNc = tot ? chans.reduce((t, g) => t + cnt(g, ncRx), 0) / tot : 0;
    const lossCell = (g, rx, avg) => { const n = cnt(g, rx), sh = g.n ? n / g.n : 0, bad = g.n >= 20 && sh > avg * 1.15; return el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap text-left', title: n + ' of ' + g.n + ' leads (all channels: ' + (avg * 100).toFixed(1) + '%)', style: { borderLeft: '1px solid var(--border)', color: bad ? '#DC2626' : undefined, fontWeight: bad ? '800' : undefined } }, n ? fmt.int(n) + ' \u00b7 ' + (sh * 100).toFixed(1) + '%' : '\u2014'); };
    const legend = el('div', { class: 'px-5 py-2 flex gap-x-4 gap-y-1 flex-wrap', style: { borderTop: '1px solid var(--border)' } }, ...order.map(n => el('span', { class: 'text-[11px] inline-flex items-center gap-1.5', style: { color: 'var(--text-muted)' } },
      el('span', { style: { width: '10px', height: '10px', background: col.get(n), display: 'inline-block' } }), n + ' \u00b7 ' + fmt.int(names.get(n)))));
    const pcell = (v, st) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap text-left', style: Object.assign({ borderLeft: '1px solid var(--border)' }, st || {}) }, v);
    const sub = (t) => el('tr', {}, el('td', { colspan: _spOn ? '14' : '13', class: 'px-3 py-1 text-[10px] uppercase tracking-wider font-semibold', style: { paddingLeft: '34px', background: 'var(--card-2)', color: 'var(--text-muted)', borderTop: '1px solid var(--border)' } }, t));
    // Cost columns (per Isaac, Dec 18 2026): spend from QuickBooks (allocated), cost per lead = spend ÷ leads, CAC $ = spend ÷ new sales (cost per job),
    // CAC % = spend ÷ new revenue. A dash where spend is not loaded, or where the divisor is zero or not tied to FieldRoutes.
    // The plan's typed cost per lead for the channel (Media Plan, the page's year) is the target the Cost / lead cell is read
    // against: green at or under it, amber up to 25% over, red above (the same colours as the Media Plan's Cost per lead card).
    const _PL = (() => { try { const P = typeof mkpPlan === 'function' ? mkpPlan(y) : null, o = {}; if (!P) return o; for (const r of (P.mix || [])) { const c = Number(r.cpl); if (r.ch && c > 0 && r.per !== 'job' && !(r.ch in o)) o[r.ch] = c; } if (Number(P.lsaCpl) > 0 && typeof MKP_LSA_CH !== 'undefined') o[MKP_LSA_CH] = Number(P.lsaCpl); return o; } catch (e) { return {}; } })();
    const costCells = (sp, leads, bk, cv, tie, proj, chn) => { const hasSp = sp > 0, dash = { color: 'var(--text-subtle)' }, one = (ok, v) => pcell(ok ? v : '\u2014', ok ? {} : dash);
      const tgt = chn && _PL[chn], cpl = hasSp && leads > 0 ? sp / leads : null, cplCell = cpl != null && tgt ? pcell(el('span', { 'data-lf-cplvs': '1', title: 'Plan cost per lead ' + fmt.usd0(tgt) + ' (Media Plan ' + y + ')' }, fmt.usd0(cpl)), { fontWeight: '700', color: cpl <= tgt * 1.005 ? '#5F6C5B' : cpl <= tgt * 1.25 ? '#A9441F' : '#DC2626' }) : one(cpl != null, fmt.usd0(cpl || 0));
      // proj = the part of the spend that is projected (leads \u00d7 cost per lead, not billed yet): shown in the accent colour with a note.
      return [one(hasSp, proj > 0.5 ? el('span', { 'data-lf-proj': '1', title: fmt.usd0(proj) + ' of this is projected (Pest AI leads \u00d7 cost per lead) until the provider\u2019s charge is booked in QuickBooks', style: { color: 'var(--accent)' } }, fmt.usd0(sp) + '*') : fmt.usd0(sp)), cplCell, one(hasSp && tie && bk > 0, fmt.usd0(sp / bk)), one(hasSp && tie && cv > 0, (sp / cv * 100).toFixed(1) + '%')]; };
    // Speed to lead (per Isaac, Dec 21 2026): minutes from the opportunity opening to its first stage move, for leads that
    // opened after the sync began keeping stage moves (G.movesFrom); earlier leads are not timed. The sync runs hourly and
    // dates a move by GoHighLevel's own lastStageChangeAt, so a single move is exact; two moves inside one hour keep the later.
    // Not worked = still in the stage it came in on after a day.
    const _mvFrom = (state._ghl && state._ghl.movesFrom) || '', _mvT = (m) => Date.parse(m[0] + 'T' + (m[1] || '00:00') + ':00Z') || 0;
    // Hidden until at least one lead has been timed (per Isaac, Dec 21 2026: "we dont have any data for speed to lead"); it appears on its own once the new sync has stage moves.
    const _spOn = !!_mvFrom && (_AL ? _AL.leads : []).some(l => l && Array.isArray(l.mv) && l.mv.length > 1 && _mvT(l.mv[0]) >= Date.parse(_mvFrom));
    const speedCell = (ls, st) => { if (!_spOn) return null; const el0 = (ls || []).filter(l => l && Array.isArray(l.mv) && l.mv.length && _mvFrom && _mvT(l.mv[0]) >= Date.parse(_mvFrom)); const dash = { color: 'var(--text-subtle)' };
      if (!el0.length) return pcell(el('span', { title: _mvFrom ? 'No leads timed yet: speed to lead counts leads that opened after ' + String(_mvFrom).slice(0, 10) : 'Speed to lead starts once the updated GoHighLevel sync is live' }, '\u2014'), Object.assign({}, dash, st || {}));
      const now = Date.now(), mins = [], open = []; for (const l of el0) { const nx = l.mv.find((m, i) => i > 0 && m[2] !== l.mv[0][2]); if (nx) mins.push((_mvT(nx) - _mvT(l.mv[0])) / 60000); else if (now - _mvT(l.mv[0]) > 86400000) open.push(l); }
      if (!mins.length) return pcell(el('span', { title: open.length + ' of ' + el0.length + ' timed leads still in the stage they came in on' }, '\u2014'), Object.assign({}, dash, st || {}));
      mins.sort((a, b) => a - b); const med = mins[Math.floor(mins.length / 2)], fm = (m) => m < 60 ? Math.max(0, Math.round(m)) + 'm' : m < 1440 ? (m / 60).toFixed(1) + 'h' : (m / 1440).toFixed(1) + 'd';
      const w5 = mins.filter(m => m <= 5).length, w60 = mins.filter(m => m <= 60).length, T = el0.length;
      return pcell(el('span', { 'data-lf-speed': '1', title: 'Median time from the lead opening to its first stage move, ' + T + ' leads timed since ' + String(_mvFrom).slice(0, 10) + ': ' + Math.round(w5 / T * 100) + '% within 5 min, ' + Math.round(w60 / T * 100) + '% within an hour, ' + Math.round(open.length / T * 100) + '% not worked after a day' }, fm(med)), Object.assign({ color: med <= 5 ? '#5F6C5B' : med <= 60 ? '#A9441F' : '#DC2626', fontWeight: '700' }, st || {})); };
    // Customer quality (per Isaac, Dec 21 2026, mklRetentionIdx): early cancels and LTV : CAC. LTV is the channel's (or the
    // channel × office's) own over the last 24 months of sales, so it does not change with the month picked; CAC is the row's.
    const RET = typeof mklRetentionIdx === 'function' ? mklRetentionIdx() : null;
    // LTV is ONE baseline, every Office Staff account together (per Isaac, Dec 21 2026: new channels have too little history for
    // their own), set against each row's own CAC; early cancels stay the row's own.
    // Once a channel (or a channel in an office) has enough history of its own (mklRetentionIdx .ready), its OWN LTV takes over
    // from the baseline automatically; an office without enough uses its channel's own when the channel is ready.
    const qualCells = (key, sp, bk, tie, st) => { const q = RET && RET[key], chq = RET && key.includes('|') ? RET[key.split('|')[0]] : null, base = RET && RET['*'], L0 = q && q.ready && key !== '*' ? q : chq && chq.ready ? chq : base, own = L0 !== base, dash = Object.assign({ color: 'var(--text-subtle)' }, st || {}), pct1 = (v) => (v * 100).toFixed(1) + '%';
      const early = q && q.early != null ? pcell(el('span', { 'data-lf-early': '1', title: fmt.int(q.c90) + ' of ' + fmt.int(q.n90) + ' customers with a completed initial (90+ days ago) cancelled within 90 days of it (last 24 months)' }, pct1(q.early)), st || {}) : pcell(el('span', { title: q ? 'Fewer than 10 serviced customers old enough to judge' : 'No serviced FieldRoutes customers for this row' }, '\u2014'), dash);
      const cac = tie && sp > 0 && bk > 0 ? sp / bk : null, r = L0 && L0.ltv != null && cac ? L0.ltv / cac : null;
      const why = L0 && L0.ltv != null ? (own ? (L0 === q ? 'This row\u2019s own LTV ' : 'The channel\u2019s own LTV ') + fmt.usd0(L0.ltv) + ' (enough history of its own)' : 'Office Staff LTV ' + fmt.usd0(L0.ltv) + ' (every channel together; switches to this row\u2019s own once it has ' + MKL_OWN_MIN + ' serviced customers and ' + MKL_OWN_CX + ' cancels)') + ' = average annual value ' + fmt.usd0(L0.arv) + ' \u00d7 ' + L0.life.toFixed(1) + ' years' + (L0.life >= MKL_LIFE_CAP ? ' (capped)' : '') + ' (' + (L0.churn != null ? pct1(L0.churn) : '\u2014') + ' cancel a year; ' + fmt.int(L0.n) + ' serviced customers in 24 months). Revenue, not margin.' + (cac ? ' This row\u2019s CAC ' + fmt.usd0(cac) + '.' : ' No CAC for this row.') : 'No LTV: no serviced Office Staff customers loaded';
      const ltv = r != null ? pcell(el('span', { 'data-lf-ltv': own ? 'own' : 'base', title: why }, r.toFixed(1) + 'x', own ? el('span', { style: { fontSize: '9px', fontWeight: '800', marginLeft: '4px', color: 'var(--accent)' } }, 'OWN') : null), Object.assign({ fontWeight: '700', color: r < 1 ? '#DC2626' : 'var(--text)' }, st || {})) : pcell(el('span', { title: why }, '\u2014'), dash);
      return [early, ltv]; };
    const moRows = (g, frOk) => MIDX.slice().reverse().map(mi => {
      const k = MIDX.indexOf(mi), ls = mktgLeadFlowPick(_AL ? _AL.leads : [], y, mi, mi, mi === _pl ? _pc : 0, g.src, null), st = new Map();
      for (const l of ls) { const nm = _lfStageName(l.stage); st.set(nm, (st.get(nm) || 0) + 1); }
      const n = ls.length, osold = [...st].filter(([nm]) => soldRx.test(nm)).reduce((t, [, v]) => t + v, 0), o = { n, st };
      const mc = (MO[k] && MO[k].ch && MO[k].ch[g.src]) || {}, has = frOk && mc.s > 0, dash = { color: 'var(--text-subtle)' }, pn = k > 0 ? (ML.get(g.src + '|' + MIDX[k - 1]) || 0) : 0;
      const mbar = el('div', { style: { display: 'flex', height: '14px', width: '100%', minWidth: '320px', background: 'var(--card)' } },
        ...order.filter(nm => st.get(nm)).map(nm => el('div', { title: moLbl(mi) + ' \u00b7 ' + nm + ': ' + st.get(nm), style: { flex: String(st.get(nm)) + ' 1 0', background: col.get(nm), minWidth: '2px', borderRight: '1px solid var(--card-2)', cursor: 'pointer' },
          onclick: () => mktgLeadFlowContactsModal(g.src + ' \u00b7 ' + moLbl(mi) + ' \u00b7 ' + nm, mktgLeadFlowPick(_AL ? _AL.leads : [], y, mi, mi, mi === _pl ? _pc : 0, g.src, null, nm), moLbl(mi)) })));
      return el('tr', { class: 'border-t', 'data-flow-month': g.src + '|' + mi, style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
        el('td', { class: 'px-3 py-1.5 whitespace-nowrap', style: { paddingLeft: '34px' } }, el('button', { type: 'button', class: 'underline text-left', style: { color: 'var(--accent)', textUnderlineOffset: '2px' }, title: 'Open this month\u2019s contacts', onclick: () => mktgLeadFlowContactsModal(g.src + ' \u00b7 ' + moLbl(mi), ls, moLbl(mi)) }, moLbl(mi))),
        pcell(el('span', {}, fmt.int(n), k > 0 ? dlt(n, pn) : null)), el('td', { class: 'px-3 py-1.5', style: { borderLeft: '1px solid var(--border)' } }, mbar), speedCell(ls),
        pcell(has ? el('span', { title: fmt.int(mc.sd || 0) + ' serviced \u00b7 ' + fmt.int(Math.max(0, mc.s - (mc.sd || 0))) + ' pending' }, fmt.int(mc.s)) : '\u2014', has ? {} : dash), rateCell(frOk ? (mc.s || 0) : null, n),
        pcell(has ? fmt.usd0((Number(mc.cv) || 0) / mc.s) : '\u2014', has ? {} : dash), pcell(has ? fmt.usd0(Number(mc.cv) || 0) : '\u2014', has ? {} : dash),
        ...costCells(MO[k] && MO[k].hasSpend ? (mc.spend || 0) : 0, n, mc.s || 0, Number(mc.cv) || 0, frOk, mc.proj || 0, g.src), ...qualCells(g.src, MO[k] && MO[k].hasSpend ? (mc.spend || 0) : 0, mc.s || 0, frOk));
    });
    const bodyRows = chans.slice(0, pipeShown).flatMap(g => {
      const sold = [...g.st].filter(([k]) => soldRx.test(k)).reduce((t, [, v]) => t + v, 0), fr = (CH[g.src] && CH[g.src].s) || 0, frOk = g.src !== 'Unmapped' && frOf(g.src).length > 0;
      const bar = el('div', { 'data-lf-bar': g.src, style: { display: 'flex', height: '20px', width: '100%', minWidth: '320px', background: 'var(--card-2)' } },
        ...order.filter(n => g.st.get(n)).map(n => el('div', { title: g.src + ' \u00b7 ' + n + ': ' + g.st.get(n) + ' (' + (g.st.get(n) / g.n * 100).toFixed(0) + '%)', style: { flex: String(g.st.get(n)) + ' 1 0', background: col.get(n), cursor: 'pointer', minWidth: '2px', borderRight: '1px solid var(--card)' },
          onclick: () => mktgLeadFlowContactsModal(g.src + ' \u00b7 ' + n + ' \u00b7 ' + _plab, mktgLeadFlowPick(_AL ? _AL.leads : [], y, _pf, _pl, _pc, g.src, null, n), _plab) })));
      const main = el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: 'px-3 py-2 whitespace-nowrap font-bold' }, el('button', { type: 'button', 'data-flow-toggle': g.src, 'aria-label': 'Show offices', class: 'inline-block text-center', style: { width: '16px', color: 'var(--text-muted)' }, title: 'Break this channel down by office', onclick: () => { if (openPipe.has(g.src)) openPipe.delete(g.src); else openPipe.add(g.src); drawPipe(); } }, openPipe.has(g.src) ? '\u25BE' : '\u25B8'), el('button', { type: 'button', 'data-flow-contacts': '1', class: 'font-bold underline text-left', style: { color: 'var(--accent)', textUnderlineOffset: '2px' }, title: 'Open this channel\u2019s contacts: phone, email and why each was put here', onclick: () => mktgLeadFlowContactsModal(g.src + ' \u00b7 ' + _plab, pick(g.src, null), _plab) }, g.src), (() => { const t = tie({ source: g.src }); return t.ok ? null : el('span', { class: 'text-[10px] font-semibold ml-2', title: t.tip, style: { color: t.color } }, '\u26A0 ' + t.label); })()), pcell(fmt.int(g.n), { fontWeight: '700' }),
        el('td', { class: 'px-3 py-2', style: { borderLeft: '1px solid var(--border)', width: '46%' } }, bar), speedCell(pick(g.src, null)),
        pcell(frOk ? el('span', { title: fmt.int((CH[g.src] || {}).sd || 0) + ' serviced \u00b7 ' + fmt.int(Math.max(0, fr - ((CH[g.src] || {}).sd || 0))) + ' pending' }, fmt.int(fr)) : '\u2014', frOk ? {} : { color: 'var(--text-subtle)' }),
        rateCell(frOk ? fr : null, g.n),
        pcell(frOk && fr ? fmt.usd0((Number((CH[g.src] || {}).cv) || 0) / fr) : '\u2014', frOk ? {} : { color: 'var(--text-subtle)' }), pcell(frOk && fr ? fmt.usd0(Number((CH[g.src] || {}).cv) || 0) : '\u2014', frOk ? {} : { color: 'var(--text-subtle)' }),
        ...costCells(Number((CH[g.src] || {}).spend) || 0, g.n, fr, Number((CH[g.src] || {}).cv) || 0, frOk, Number((CH[g.src] || {}).proj) || 0, g.src), ...qualCells(g.src, Number((CH[g.src] || {}).spend) || 0, fr, frOk));
      if (!openPipe.has(g.src)) return [main];
      const grp = groups.get(g.src), kidRows = ((grp && grp.kids) || []).map(r => {
        const ls = pick(g.src, r.office), st = new Map(); for (const l of ls) { const k = _lfStageName(l.stage); st.set(k, (st.get(k) || 0) + 1); }
        const o = { n: ls.length, st }, osold = [...st].filter(([k]) => soldRx.test(k)).reduce((t, [, v]) => t + v, 0);
        const obar = el('div', { style: { display: 'flex', height: '14px', width: '100%', minWidth: '320px', background: 'var(--card)' } },
          ...order.filter(n => st.get(n)).map(n => el('div', { title: r.key + ' \u00b7 ' + n + ': ' + st.get(n) + ' (' + (st.get(n) / o.n * 100).toFixed(0) + '%)', style: { flex: String(st.get(n)) + ' 1 0', background: col.get(n), cursor: 'pointer', minWidth: '2px', borderRight: '1px solid var(--card-2)' },
            onclick: () => mktgLeadFlowContactsModal(g.src + ' \u00b7 ' + r.key + ' \u00b7 ' + n + ' \u00b7 ' + _plab, mktgLeadFlowPick(_AL ? _AL.leads : [], y, _pf, _pl, _pc, g.src, r.office, n), _plab) })));
        return el('tr', { class: 'border-t', 'data-flow-row': r.key, style: { borderColor: 'var(--border)', background: 'var(--card-2)' } },
          el('td', { class: 'px-3 py-1.5 whitespace-nowrap', style: { paddingLeft: '34px' } }, el('button', { type: 'button', class: 'underline text-left', style: { color: 'var(--accent)', textUnderlineOffset: '2px' }, title: 'Open these contacts: phone, email and why each was put on this office', onclick: () => mktgLeadFlowContactsModal(g.src + ' \u00b7 ' + r.key + ' \u00b7 ' + _plab, ls, _plab) }, r.key)),
          pcell(fmt.int(o.n)), el('td', { class: 'px-3 py-1.5', style: { borderLeft: '1px solid var(--border)' } }, obar), speedCell(ls),
          ...(() => { const xc = r.office === 'Unknown' ? null : xOf(r.office, g.src), has = frOk && xc && xc.s > 0, dash = { color: 'var(--text-subtle)' };
            return [pcell(has ? el('span', { title: fmt.int(xc.sd || 0) + ' serviced \u00b7 ' + fmt.int(Math.max(0, xc.s - (xc.sd || 0))) + ' pending' }, fmt.int(xc.s)) : '\u2014', has ? {} : dash), rateCell(frOk && r.office !== 'Unknown' ? (xc ? xc.s || 0 : 0) : null, o.n),
              pcell(has ? fmt.usd0((xc.cv || 0) / xc.s) : '\u2014', has ? {} : dash), pcell(has ? fmt.usd0(xc.cv || 0) : '\u2014', has ? {} : dash),
              ...costCells(xc ? Number(xc.spend) || 0 : 0, o.n, xc ? xc.s || 0 : 0, xc ? xc.cv || 0 : 0, frOk, xc ? Number(xc.proj) || 0 : 0, g.src), ...qualCells(g.src + '|' + String(r.office || '').trim().toLowerCase(), xc ? Number(xc.spend) || 0 : 0, xc ? xc.s || 0 : 0, frOk && r.office !== 'Unknown')]; })());
      });
      return MIDX.length > 1 ? [main, sub('By month'), ...moRows(g, frOk), sub('By office'), ...kidRows] : [main, ...kidRows];
    });
    const tb = chans.filter(g => g.src !== 'Unmapped' && frOf(g.src).length > 0), tBk = tb.reduce((t, g) => t + ((CH[g.src] && CH[g.src].s) || 0), 0), tRev = tb.reduce((t, g) => t + ((CH[g.src] && CH[g.src].cv) || 0), 0), tBkLeads = tb.reduce((t, g) => t + g.n, 0), tSold = [...names].filter(([k]) => soldRx.test(k)).reduce((t, [, v]) => t + v, 0);
    const totalRow = el('tr', { 'data-flow-row': 'All', style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
      el('td', { class: 'px-3 py-2 whitespace-nowrap font-black' }, 'Total'), pcell(fmt.int(tot), { fontWeight: '800' }),
      el('td', { class: 'px-3 py-2', style: { borderLeft: '1px solid var(--border)' } }, el('div', { style: { display: 'flex', height: '20px', width: '100%', minWidth: '320px', background: 'var(--card)' } },
        ...order.map(n => el('div', { title: 'All channels \u00b7 ' + n + ': ' + names.get(n) + ' (' + (tot ? names.get(n) / tot * 100 : 0).toFixed(0) + '%)', style: { flex: String(names.get(n)) + ' 1 0', background: col.get(n), minWidth: '2px', borderRight: '1px solid var(--card-2)' } })))), speedCell(all, { fontWeight: '800' }),
      pcell(tBk ? el('span', { title: fmt.int(tb.reduce((t, g) => t + ((CH[g.src] && CH[g.src].sd) || 0), 0)) + ' serviced \u00b7 ' + fmt.int(Math.max(0, tBk - tb.reduce((t, g) => t + ((CH[g.src] && CH[g.src].sd) || 0), 0))) + ' pending' }, fmt.int(tBk)) : '\u2014', { fontWeight: '800' }), rateCell(tBk, tBkLeads),
      pcell(tBk ? fmt.usd0(tRev / tBk) : '\u2014', { fontWeight: '800' }), pcell(tBk ? fmt.usd0(tRev) : '\u2014', { fontWeight: '800' }),
      ...costCells(chans.reduce((t, g) => t + (Number((CH[g.src] || {}).spend) || 0), 0), tot, tBk, tRev, true, chans.reduce((t, g) => t + (Number((CH[g.src] || {}).proj) || 0), 0)).map((c, i) => { c.style.fontWeight = '800'; if (i > 1) { const sp2 = tb.reduce((t, g) => t + (Number((CH[g.src] || {}).spend) || 0), 0); c.textContent = i === 2 ? (sp2 > 0 && tBk > 0 ? fmt.usd0(sp2 / tBk) : '\u2014') : (sp2 > 0 && tRev > 0 ? (sp2 / tRev * 100).toFixed(1) + '%' : '\u2014'); } return c; }), ...qualCells('*', tb.reduce((t, g) => t + (Number((CH[g.src] || {}).spend) || 0), 0), tBk, true, { fontWeight: '800' }));
    const left = chans.length - pipeShown;
    pipeView.replaceChildren(legend, el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Channel'), th('Leads', 'Pest AI leads counted in the period'), th('Where they are in the pipeline now', 'Each segment is a stage; width = share of the channel\u2019s leads sitting there today. Click a segment, or the channel name, for the contacts. Only the current stage is kept, not how far a lead got'),
        _spOn ? th('Speed to lead', 'Median time from a lead opening in Pest AI to its first stage move (a rep working it). Hover for the share worked within 5 minutes and an hour, and the share not worked after a day. Counts leads opened after the sync began keeping stage moves') : null, th('Pending / serviced', 'FieldRoutes accounts sold on this channel in the period (last touch) whose initial is serviced or still pending. Hover a number for the split. Moves a little as pending accounts are serviced or cancel'),
        th('Lead \u2192 Serviced', 'Pending / serviced \u00f7 Leads, on the row\u2019s own two columns. Pending / serviced counts sales sold in the period on this channel (last touch); Leads are the leads that landed in the period'),
        th('Weighted ACV', 'Revenue \u00f7 Pending / serviced: the average contract value on this channel'), th('Revenue', 'Contract value of the pending and serviced accounts. Moves a little as pending accounts are serviced or cancel'),
        th('Spend', 'QuickBooks spend on the channel in the period (allocated to offices where the office split is set). A dash = no spend loaded'), th('Cost / lead', 'Spend \u00f7 leads in the period'), th('CAC $', 'Spend \u00f7 Pending / serviced: what a new customer cost on this channel (last touch)'), th('CAC %', 'Spend \u00f7 Revenue: marketing spend as a share of the new revenue the channel brought in'), th('Early cancel', 'Of customers whose initial service was completed at least 90 days ago (last 24 months), the share that cancelled within 90 days of it'), th('LTV : CAC', 'LTV \u00f7 this row\u2019s CAC $. LTV is the Office Staff baseline (every channel together) until the channel has enough history of its own (' + MKL_OWN_MIN + ' serviced customers, ' + MKL_OWN_CX + ' cancels); then its own LTV takes over and the number is marked OWN. LTV = average annual value \u00d7 expected years (1 \u00f7 the yearly cancel rate, capped at 5), from customers whose initial was completed in the last 24 months; revenue, not margin. Red = under 1x. Hover a number for the working'))),
      el('tbody', {}, ...bodyRows, totalRow)),
      left > 0 ? el('div', { class: 'px-5 py-2.5 border-t', style: { borderColor: 'var(--border)' } }, el('button', { type: 'button', class: 'text-[11px] font-bold underline', style: { color: 'var(--accent)', textUnderlineOffset: '2px' }, onclick: () => { pipeShown += STEP; drawPipe(); } }, 'Show ' + Math.min(STEP, left) + ' more'), el('span', { class: 'text-[11px] ml-2', style: { color: 'var(--text-muted)' } }, 'Showing ' + Math.min(pipeShown, chans.length) + ' of ' + chans.length + ' channels')) : null));
  };
  const pipeCard = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3 flex items-center gap-2 flex-wrap' }, el('h3', { class: 'card-h' }, MIDX.length > 1 ? 'Lead flow \u00b7 pipeline' : 'Lead flow'), el('span', { class: 'flex-1' }),
      // Attribution check (per Isaac, Dec 18 2026): every Pest AI opportunity, the source it carries and what it should be (auditPestAiSourceListExport), beside the contacts export.
      typeof auditPestAiSourceListExport === 'function' ? el('button', { type: 'button', 'data-lf-attr-export': '1', class: 'inline-flex items-center justify-center border text-[11px] font-bold px-2.5 gap-1.5', style: { borderColor: 'var(--border-2)', height: '28px', color: 'var(--text)' }, title: 'Download the attribution check (CSV): every Pest AI opportunity, the source it has today and what it should be', onclick: () => auditPestAiSourceListExport() }, 'Attribution check', el('span', { class: 'text-sm' }, '\u2193')) : null,
      el('button', { type: 'button', 'data-flow-export-contacts': '1', 'aria-label': 'Export contacts (CSV)', class: 'inline-flex items-center justify-center border text-sm font-bold', style: { borderColor: 'var(--border-2)', height: '28px', width: '28px', color: 'var(--text)' }, title: 'Export contacts (CSV): one row per lead with phone, email, Pest AI source, channel, office and why each was put there',
        onclick: () => mktgLeadFlowContactsCsv(pick(null, null), _plab) }, '\u2193')),
    pipeView);
  // By-month grid (per Isaac, Dec 17 2026, "A + B"): one metric at a time, channels down, months of the page range across, the range
  // on the right. Clicking a channel opens its months in the pipeline table underneath.
  const GM = ['Leads', 'Bookings', 'Lead \u2192 Serviced', 'Weighted ACV', 'Revenue', 'Cost / lead', 'CAC $', 'CAC %'];
  const GM_LBL = { 'Bookings': 'Pending / serviced' };   // display names (per Isaac, Dec 18 2026); the keys stay
  let gridMet = 'Leads', gridAll = false;
  const gridView = el('div', { 'data-lf-grid': '1' });
  const drawGrid = () => {
    const ok = (src) => src !== 'Unmapped' && frOf(src).length > 0;
    const srcs = [...new Set([...ML.keys()].map(k => k.split('|')[0]).filter(k => k !== '*'))].map(k => [k, MIDX.reduce((t, mi) => t + (ML.get(k + '|' + mi) || 0), 0)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    const val = (src, k, m) => { const mi = MIDX[k], n = ML.get(src + '|' + mi) || 0, mc = (MO[k] && MO[k].ch && MO[k].ch[src]) || {};
      if (m === 'Leads') return n;
      if (m === 'Cost / lead') return MO[k] && MO[k].hasSpend && mc.spend > 0 && n > 0 ? mc.spend / n : null;
      if (!ok(src)) return null;
      if (m === 'CAC $') return MO[k] && MO[k].hasSpend && mc.spend > 0 && mc.s > 0 ? mc.spend / mc.s : null;
      if (m === 'CAC %') return MO[k] && MO[k].hasSpend && mc.spend > 0 && Number(mc.cv) > 0 ? mc.spend / Number(mc.cv) : null;
      if (m === 'Bookings') return mc.s || 0; if (m === 'Revenue') return Number(mc.cv) || 0;
      if (m === 'Weighted ACV') return mc.s > 0 ? (Number(mc.cv) || 0) / mc.s : null;
      return n > 0 ? (mc.s || 0) / n : null; };
    const rng = (src, m) => { const ks = MIDX.map((_, k) => k), sum = (f) => ks.reduce((t, k) => t + (f(k) || 0), 0);
      if (m === 'Leads' || m === 'Bookings' || m === 'Revenue') return !ok(src) && m !== 'Leads' ? null : sum(k => val(src, k, m));
      if (m === 'Cost / lead' || m === 'CAC $' || m === 'CAC %') { if (m !== 'Cost / lead' && !ok(src)) return null;
        const spk = ks.filter(k => MO[k] && MO[k].hasSpend), sp = spk.reduce((t, k) => t + ((((MO[k].ch || {})[src] || {}).spend) || 0), 0), den = m === 'Cost / lead' ? spk.reduce((t, k) => t + (ML.get(src + '|' + MIDX[k]) || 0), 0) : spk.reduce((t, k) => t + ((((MO[k].ch || {})[src] || {})[m === 'CAC $' ? 's' : 'cv']) || 0), 0);
        return sp > 0 && den > 0 ? sp / den : null; }
      if (!ok(src)) return null;
      if (m === 'Weighted ACV') { const b = sum(k => val(src, k, 'Bookings')); return b > 0 ? sum(k => val(src, k, 'Revenue')) / b : null; }
      const n = sum(k => ML.get(src + '|' + MIDX[k])); return n > 0 ? sum(k => val(src, k, 'Bookings')) / n : null; };
    const F = m => m === 'Leads' || m === 'Bookings' ? fmt.int : m === 'Lead \u2192 Serviced' || m === 'CAC %' ? (v => (v * 100).toFixed(1) + '%') : fmt.usd0, f = F(gridMet);
    const shownS = gridAll ? srcs : srcs.slice(0, STEP);
    const gh = (t, st) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-right', style: Object.assign({ color: 'var(--text-muted)', background: 'var(--card-2)' }, st || {}) }, t);
    const cellTd = (v, st) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap text-right', style: Object.assign({ borderLeft: '1px solid var(--border)' }, st || {}) }, v == null ? '\u2014' : f(v));
    const L1 = MIDX.length - 1;
    const body = shownS.map(src => { const vs = MIDX.map((_, k) => val(src, k, gridMet)), nn = vs.filter(v => v != null), mx = Math.max(...nn), mn = Math.min(...nn);
      return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: 'px-3 py-2 whitespace-nowrap font-bold' }, el('button', { type: 'button', 'data-lf-open': src, class: 'font-bold underline text-left', style: { color: 'var(--accent)', textUnderlineOffset: '2px' }, title: 'Open this channel\u2019s months in the pipeline table below',
        onclick: () => { openPipe.add(src); let g = 0; drawPipe(); while (g++ < 40 && !pipeView.querySelector('[data-flow-toggle="' + src.replace(/"/g, '\\"') + '"]')) { pipeShown += STEP; drawPipe(); } const t = pipeView.querySelector('[data-flow-toggle="' + src.replace(/"/g, '\\"') + '"]'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, src)),
        ...vs.map((v, k) => cellTd(v, { fontWeight: k === L1 ? '800' : undefined, background: v == null || mx === mn ? undefined : (/^(Cost|CAC)/.test(gridMet) ? 'rgba(220,38,38,' : 'rgba(63,166,107,') + (0.05 + 0.2 * (v - mn) / (mx - mn)).toFixed(2) + ')' })),   // a cost reads red when high
        cellTd(rng(src, gridMet), { fontWeight: '800' })); });
    const allV = (k, m) => { const mi = MIDX[k], n = ML.get('*|' + mi) || 0, tb = srcs.filter(ok), bk = tb.reduce((t, c) => t + (val(c, k, 'Bookings') || 0), 0), rv = tb.reduce((t, c) => t + (val(c, k, 'Revenue') || 0), 0);
      if (m === 'Cost / lead' || m === 'CAC $' || m === 'CAC %') { if (!(MO[k] && MO[k].hasSpend)) return null; const pool = m === 'Cost / lead' ? srcs : tb, sp = pool.reduce((t, c) => t + ((((MO[k].ch || {})[c] || {}).spend) || 0), 0), den = m === 'Cost / lead' ? pool.reduce((t, c) => t + (ML.get(c + '|' + mi) || 0), 0) : m === 'CAC $' ? bk : rv; return sp > 0 && den > 0 ? sp / den : null; }
      return m === 'Leads' ? n : m === 'Bookings' ? bk : m === 'Revenue' ? rv : m === 'Weighted ACV' ? (bk > 0 ? rv / bk : null) : (() => { const tl = tb.reduce((t, c) => t + (ML.get(c + '|' + mi) || 0), 0); return tl > 0 ? bk / tl : null; })(); };
    const av = MIDX.map((_, k) => allV(k, gridMet));
    const allRng = (() => { if (gridMet === 'Leads' || gridMet === 'Bookings' || gridMet === 'Revenue') return av.reduce((t, v) => t + (v || 0), 0);
      if (gridMet === 'Cost / lead' || gridMet === 'CAC $' || gridMet === 'CAC %') { const ks = MIDX.map((_, k) => k).filter(k => MO[k] && MO[k].hasSpend), pool = gridMet === 'Cost / lead' ? srcs : srcs.filter(ok), sp = ks.reduce((t, k) => t + pool.reduce((u, c) => u + ((((MO[k].ch || {})[c] || {}).spend) || 0), 0), 0), den = ks.reduce((t, k) => t + pool.reduce((u, c) => u + (gridMet === 'Cost / lead' ? (ML.get(c + '|' + MIDX[k]) || 0) : ((((MO[k].ch || {})[c] || {})[gridMet === 'CAC $' ? 's' : 'cv']) || 0)), 0), 0); return sp > 0 && den > 0 ? sp / den : null; }
      if (gridMet === 'Weighted ACV') { const b = MIDX.reduce((t, _, k) => t + allV(k, 'Bookings'), 0); return b > 0 ? MIDX.reduce((t, _, k) => t + allV(k, 'Revenue'), 0) / b : null; }
      const tb = srcs.filter(ok), n = MIDX.reduce((t, mi) => t + tb.reduce((u, c) => u + (ML.get(c + '|' + mi) || 0), 0), 0), bk = MIDX.reduce((t, _, k) => t + allV(k, 'Bookings'), 0); return n > 0 ? bk / n : null; })();
    const totalTr = el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } }, el('td', { class: 'px-3 py-2 font-black whitespace-nowrap' }, 'All channels'), ...av.map(v => cellTd(v, { fontWeight: '800' })),
      cellTd(allRng, { fontWeight: '800' }));
    const more = srcs.length > STEP ? el('div', { class: 'px-5 py-2.5 border-t', style: { borderColor: 'var(--border)' } }, el('button', { type: 'button', class: 'text-[11px] font-bold underline', style: { color: 'var(--accent)', textUnderlineOffset: '2px' }, onclick: () => { gridAll = !gridAll; drawGrid(); } }, gridAll ? 'Show top ' + STEP : 'Show all ' + srcs.length + ' channels')) : null;
    gridView.replaceChildren(el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, 'Channel'), ...MIDX.map((mi, k) => gh(MONS[mi] + (k === L1 && (_pc > 0 || (Number(y) === now.getFullYear() && mi === now.getMonth())) ? ' *' : ''), { borderLeft: '1px solid var(--border)' })), gh('Range', { borderLeft: '1px solid var(--border)' }))),
      el('tbody', {}, ...body, totalTr)), more));
  };
  const gridCard = MIDX.length > 1 ? el('div', { class: 'card overflow-hidden', 'data-lf-gridcard': '1' },
    el('div', { class: 'px-5 py-3 flex items-center gap-2 flex-wrap' }, el('h3', { class: 'card-h' }, 'Lead flow \u00b7 by month'), el('span', { class: 'flex-1' }),
      el('div', { class: 'inline-flex border', 'data-lf-metric': '1', style: { borderColor: 'var(--border-2)', height: '28px', width: 'fit-content' } },
        ...GM.map(m => el('button', { type: 'button', 'data-m': m, 'data-lbl': GM_LBL[m] || m, class: 'text-[11px] font-bold px-3', style: { background: gridMet === m ? 'var(--text)' : 'transparent', color: gridMet === m ? 'var(--card)' : 'var(--text)' }, onclick: () => { gridMet = m; for (const b of gridCard.querySelectorAll('[data-lf-metric] button')) { const on = b.getAttribute('data-m') === m; b.style.background = on ? 'var(--text)' : 'transparent'; b.style.color = on ? 'var(--card)' : 'var(--text)'; } drawGrid(); } }, GM_LBL[m] || m)))),
    gridView) : null;
  // Data health for the page's period (per Isaac, Dec 21 2026: know when the numbers are safe to act on). Spend placed = QuickBooks
  // dollars with a provider; projected = leads × cost per lead not billed yet; leads on a channel = Pest AI leads whose source maps
  // to a channel; sales on a source = FieldRoutes sales with a source set; stage moves = when speed to lead and exact Sold dates start.
  const healthCard = (() => { const D = (cur && cur.ch ? cur : null) || (() => { try { return typeof mklRange === 'function' ? mklRange(Number(y), last, 0) : null; } catch (e) { return null; } })() || {}, pc = (v) => Math.round(v * 100) + '%', tone = (v) => v == null ? 'var(--text-muted)' : v >= 0.95 ? '#5F6C5B' : v >= 0.85 ? '#A9441F' : '#DC2626';
    const sp = D.hasSpend && D.spend > 0 ? (D.spend - (D.spendUnassigned || 0) - (D.spendProj || 0)) / (D.spend - (D.spendProj || 0)) : null;
    const al = pick(null, null), um = al.filter(l => l._src === 'Unmapped').length, lm = al.length ? 1 - um / al.length : null;
    const chs = D.ch || {}, un = ['Unspecified', 'Unmapped', 'Unknown'].reduce((t, k) => t + ((chs[k] && chs[k].s) || 0), 0), sm = D.s > 0 ? 1 - un / D.s : null;
    const item = (label, v, tip) => el('span', { class: 'inline-flex items-baseline', title: tip, style: { gap: '6px' } }, el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, label), el('span', { class: 'text-sm font-black tabular-nums', style: { color: tone(v) } }, v == null ? '\u2014' : pc(v)));
    const mvFrom = state._ghl && state._ghl.movesFrom;
    // Sits in the Lead flow header, right of the title (per Isaac, Dec 21 2026: no card of its own).
    return el('div', { class: 'flex items-center flex-wrap', 'data-lf-health': '1', style: { gap: '4px 18px', marginLeft: '14px' } },
      item('Spend placed', sp, D.hasSpend ? fmt.usd0((D.spendUnassigned || 0)) + ' of QuickBooks spend has no provider yet (QuickBooks tab)' : 'QuickBooks spend is not loaded for this period'),
      D.spendProj > 0 ? el('span', { class: 'text-[11px]', style: { color: 'var(--accent)' }, title: 'Leads \u00d7 cost per lead for providers billed after the month (QuickBooks tab, card 5)' }, fmt.usd0(D.spendProj) + ' projected') : null,
      item('Leads on a channel', lm, fmt.int(um) + ' of ' + fmt.int(al.length) + ' Pest AI leads have a source no channel claims (Unmapped)'),
      item('Sales with a source', sm, fmt.int(un) + ' of ' + fmt.int(D.s || 0) + ' FieldRoutes sales have no source a channel maps to')); })();
  void 0;   // (the "stage moves since" note is gone; Speed to lead shows itself once there is data)
  try { const hd = pipeCard.firstChild; if (hd && hd.children && hd.children.length > 1) hd.insertBefore(healthCard, hd.children[1]); else if (hd) hd.appendChild(healthCard); } catch (e) { /* header not built: leave it out */ }
  const root = el('div', { class: 'flex flex-col gap-4', 'data-arrange-id': 'mkt-leadflow' }, gridCard, pipeCard);
  if (gridCard) drawGrid();
  drawPipe();
  return root;
}

// ── Marketing task: CRM ZIP / office fixes (per Isaac, Oct 9) ────────────
// A ZIP belongs to one market. Active accounts that disagree with that in FieldRoutes — coded to another office
// than the ZIP's market, a state that doesn't match the ZIP, or a ZIP that isn't 5 digits — are listed here to fix in
// the CRM. (The ZIP report and the Geographic tab already normalize them, so this is clean-up, not a blocker.)
function _zipFixRows() {
  const subs = state.reportingSubscriptions || [];
  if (_zipFixRows._m && _zipFixRows._m.src === subs) return _zipFixRows._m.rows;
  const isAct = (r) => String(r.subscription_status || '').trim().toLowerCase() === 'active';
  const z5 = (r) => String(r.zip_code == null ? '' : r.zip_code).trim().slice(0, 5);
  const off = new Map(), st = new Map();   // zip → Map(office → [active, all]) / Map(state → n)
  for (const r of subs) {
    const z = z5(r); if (!/^\d{5}$/.test(z)) continue;
    const o = String(r.office_name || '').trim();
    if (o) { const m = off.get(z) || off.set(z, new Map()).get(z); const v = m.get(o) || [0, 0]; v[1]++; if (isAct(r)) v[0]++; m.set(o, v); }
    const s2 = String(r.state || '').trim().toUpperCase(); if (s2) { const m = st.get(z) || st.set(z, new Map()).get(z); m.set(s2, (m.get(s2) || 0) + 1); }
  }
  const top = (m, cmp) => m ? [...m.entries()].sort(cmp)[0] : null;
  const market = new Map(), zState = new Map();
  for (const [z, m] of off) market.set(z, top(m, (a, b) => (b[1][0] - a[1][0]) || (b[1][1] - a[1][1]))[0]);
  for (const [z, m] of st) zState.set(z, top(m, (a, b) => b[1] - a[1])[0]);
  const byCust = new Map();
  for (const r of subs) {
    if (!isAct(r)) continue;
    const id = String(r.customer_id == null ? '' : r.customer_id); if (!id) continue;
    const raw = String(r.zip_code == null ? '' : r.zip_code).trim(), z = z5(r), issues = [];
    const o = String(r.office_name || '').trim(), s2 = String(r.state || '').trim().toUpperCase();
    if (!/^\d{5}$/.test(z)) issues.push(raw ? 'ZIP isn’t 5 digits (“' + raw + '”)' : 'No ZIP');
    else {
      if (!/^\d{5}(-\d{4})?$/.test(raw)) issues.push('ZIP typed as “' + raw + '”');
      const mk = market.get(z); if (mk && o && o !== mk) issues.push('Office ' + o + ' — ZIP ' + z + ' is ' + mk);
      // (State vs ZIP is already its own Needs attention item — Location — so it isn't repeated here.)
    }
    if (!issues.length) continue;
    const cur = byCust.get(id) || { id, name: [r.first_name, r.last_name].filter(Boolean).join(' '), zip: raw, state: s2, office: o, fix: market.get(z) || '', issues: new Set() };
    issues.forEach(i => cur.issues.add(i)); byCust.set(id, cur);
  }
  const rows = [...byCust.values()].map(x => Object.assign(x, { issues: [...x.issues] })).sort((a, b) => a.zip.localeCompare(b.zip));
  _zipFixRows._m = { src: subs, rows };
  return rows;
}
function mktgZipFixTask(opts) {
  opts = opts || {};
  if (!(state.reportingSubscriptions || []).length) return null;
  const rows = _zipFixRows(), n = rows.length, open = opts.embed ? true : !!state._mktZipFixOpen;
  if (opts.info) return { n };
  const th = (t) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold text-left', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (t, st2) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap', style: st2 || {} }, t == null || t === '' ? '—' : t);
  const exportCsv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [['Customer ID', 'Name', 'ZIP in CRM', 'State in CRM', 'Office in CRM', 'ZIP market', 'Fix'].join(',')];
    for (const r of rows) lines.push([r.id, r.name, r.zip, r.state, r.office, r.fix, r.issues.join('; ')].map(esc).join(','));
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })); const a = el('a', { href: url, download: 'ridd-crm-zip-fixes-' + new Date().toISOString().slice(0, 10) + '.csv' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url); };
  const table = !open ? null : el('div', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    el('div', { class: 'px-4 py-2 text-[11px] flex items-center gap-3 flex-wrap', style: { color: 'var(--text-muted)' } },
      el('span', {}, 'Active accounts coded to another office than their ZIP’s market, or with a missing / malformed ZIP, in FieldRoutes. A ZIP’s market is the office with the most active accounts in it. The ZIP report and the Geographic tab already correct for these — fix them in the CRM so the data matches.'),
      n ? el('button', { class: 'ml-auto rounded-lg px-2.5 py-1 text-[11px] font-semibold border', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: exportCsv }, '↓ Export CSV') : null),
    n ? el('div', { class: 'scroll-x', style: { maxHeight: '50vh', overflowY: 'auto' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Customer'), th('Name'), th('ZIP'), th('State'), th('Office in CRM'), th('ZIP market'), th('Fix'))),
      el('tbody', {}, ...rows.slice(0, 500).map(r => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
        td('#' + r.id, { fontWeight: '700' }), td(r.name), td(r.zip), td(r.state), td(r.office), td(r.fix, { fontWeight: '600' }), td(r.issues.join(' · '), { color: '#DC2626', whiteSpace: 'normal', minWidth: '260px' })))))) : null);
  if (opts.embed) return table;
  return el('div', { class: 'card overflow-hidden' },
    el('button', { class: 'w-full flex items-center gap-2 px-4 py-2.5 text-left', onclick: () => { state._mktZipFixOpen = !open; mountApp(); } },
      el('span', { class: 'inline-block rounded-full shrink-0', style: { width: '8px', height: '8px', background: n ? '#DC2626' : 'var(--ok)' } }),
      el('span', { class: 'text-[11px] uppercase tracking-widest font-bold shrink-0' }, 'To do · CRM ZIP fixes'),
      el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, n
        ? fmt.int(n) + ' active account' + (n === 1 ? '' : 's') + ' coded to another office than its ZIP’s market, or with no valid ZIP — fix in FieldRoutes.'
        : 'All clear — every active account’s ZIP, state and office line up.'),
      n ? el('span', { class: 'ml-auto text-sm font-black tabular-nums', style: { color: '#DC2626' } }, fmt.int(n)) : null,
      el('span', { class: n ? 'text-[11px]' : 'ml-auto text-[11px]', style: { color: 'var(--text-muted)' } }, open ? '▴' : '▾')),
    table);
}
