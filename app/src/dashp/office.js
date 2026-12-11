// ┌─ dashp/office ────────────────────────────────────────────────────────────
// │ COMMISSIONS → Office Staff (per Isaac, Nov 18): the Inside Sales / Loyalty
// │ pay, moved here from the Sales tab's Pay sub-tab, in the same two-screen
// │ shape as Technicians and Sales Reps:
// │   dashpOfficeList         one row per office rep for a pay period (or the
// │                           full year): what pays now, what is on its way,
// │                           what is building backend. A row opens the detail.
// │   dashpOfficeDetailView   one rep, one period — the live pay stub itself
// │                           (pay/pay-live.js), untouched, so the number here
// │                           is the number payroll pays.
// │ Data: the app's own sales + FieldRoutes sync (RevHawk) through the existing
// │ pay engine (payrollRunStub, getBackendAmount, payRunsFor). Nothing from
// │ DASHP, and nothing here changes a rate or a rule.
// │ Who: admins / developers see everyone; an office rep sees only themselves
// │ (the list collapses straight to their stub).
// └────────────────────────────────────────────────────────────────────────

// Inside Sales + Loyalty reps only (per Isaac, Nov 23): the Office Staff pay is theirs. Office-office staff
// (role office_staff, e.g. Cameron Prymak) aren't paid on it, so they stay off the list and the rep picker.
const OFFICE_PAY_ROLES = new Set(['rep_office', 'rep_office_lead', 'rep_loyalty', 'rep_loyalty_lead']);
function dashpOfficeIsRep(p) {
  return !!p && OFFICE_PAY_ROLES.has(String(p.role || '')) && p.is_active !== false;
}
function dashpOfficeCanSeeAll() { const r = state.profile && state.profile.role; return isAdminRole(r) || (typeof isDeveloperRole === 'function' && isDeveloperRole(r)); }

// One rep's numbers for a period (or 'year'), through the same engine as the Pay tab (pay-live.js buckets).
function dashpOfficeFigures(prof, year, period, isCurrent) {
  const repId = prof.id;
  const all = (dashpOfficeCanSeeAll() ? state.allSales : state.mySales) || [];
  // Unlinked sellers (per Isaac, Nov 23): a FieldRoutes seller with no app account is a pseudo-rep keyed by
  // their FieldRoutes employee id, so their payable accounts still show here until the account is linked.
  const isMine = prof._unlinked ? (s => !s.rep_id && String(s.crm_seller_id || '') === prof._seller) : (s => s.rep_id === repId);
  const mine = all.filter(s => isMine(s) && (s.queue_type || 'office') === 'office' && String(s.sold_date || '') >= SALES_FEED_START
    && !(typeof isNonCommSale === 'function' && isNonCommSale(s)));
  const unpaid = (s) => !s.payroll_processed_at && (s.lock_status || 'pending') === 'pending';
  const booked = (s) => typeof saleHasInitialScheduled !== 'function' || saleHasInitialScheduled(s);
  const stub = (list, per) => list.length ? payrollRunStub(repId, list, per) : { total: 0, salesPay: 0, revenue: 0, lines: [] };
  const est = (list, per) => list.length ? stub(list.map(s => Object.assign({}, s, { audit_status: 'serviced' })), per).salesPay : 0;
  const backend = mine.filter(s => s.payroll_processed_at && (s.lock_status || 'pending') === 'pending' && !s.backend_payroll_processed_at);
  const backendPay = backend.reduce((a, s) => a + (typeof getBackendAmount === 'function' ? getBackendAmount(s) : 0), 0);
  const pending = mine.filter(s => unpaid(s) && booked(s) && s.audit_status === 'pending');
  const held = mine.filter(s => unpaid(s) && ((booked(s) && (s.audit_status === 'nsf' || s.audit_status === 're_audit')) || (!booked(s) && ['pending', 'serviced', 'below_minimums'].includes(s.audit_status))));
  if (period === 'year') {
    // Full year: every period's paid stub, recomputed with today's settings (same as the Pay tab's past periods).
    const periods = getPayPeriods(year);
    let paid = 0, paidN = 0, revenue = 0;
    for (const per of periods) {
      const ph = mine.filter(s => s.payroll_processed_at && Number(s.payroll_period_id) === Number(per.id) && new Date(s.payroll_processed_at).getFullYear() === Number(year));
      if (!ph.length) continue;
      const x = stub(ph, per); paid += x.total; paidN += ph.length; revenue += x.revenue;
    }
    const runs = typeof payRunsFor === 'function' ? payRunsFor(repId, year) : [];
    const backendPaid = (runs || []).filter(r => r.kind === 'backend').reduce((a, r) => a + (Number((r.totals || {}).backend_pay) || 0), 0);
    const ready = mine.filter(s => unpaid(s) && booked(s) && (s.audit_status === 'serviced' || s.audit_status === 'below_minimums'));
    const cur = getPayPeriods(year).find(p => p.id === currentPayPeriodId(year)) || getPayPeriods(year)[0];
    const sold = mine.filter(s => String(s.sold_date || '').slice(0, 4) === String(year));
    return { prof, sold: sold.length, soldRev: sold.reduce((a, s) => a + (Number(s.revenue_amount) || 0), 0), paid, paidN, revenue, backendPaid, ready: est(ready, cur), readyN: ready.length,
      pending: est(pending, cur), pendingN: pending.length, held: est(held, cur), heldN: held.length, backend: backendPay, backendN: backend.length, total: paid + backendPaid };
  }
  const ready = mine.filter(s => unpaid(s) && booked(s) && (s.audit_status === 'serviced' || s.audit_status === 'below_minimums'));
  const paidHere = mine.filter(s => s.payroll_processed_at && Number(s.payroll_period_id) === Number(period.id) && new Date(s.payroll_processed_at).getFullYear() === Number(year));
  const stubSales = isCurrent ? ready : paidHere;
  const x = stub(stubSales, period);
  const inPeriod = (s) => { const d = String(s.sold_date || ''); return d >= period.start.toISOString().slice(0, 10) && d <= period.end.toISOString().slice(0, 10); };
  const sold = mine.filter(inPeriod);
  return { prof, sold: sold.length, soldRev: sold.reduce((a, s) => a + (Number(s.revenue_amount) || 0), 0), total: x.total, stubN: stubSales.length, revenue: x.revenue, pct: x.pct, mult: x.mult,
    paidHere: isCurrent && paidHere.length ? stub(paidHere, period).total : 0, paidHereN: paidHere.length,
    pending: est(pending, period), pendingN: pending.length, held: est(held, period), heldN: held.length, backend: backendPay, backendN: backend.length };
}

function dashpOfficeList(S) {
  const year = S.year, today = new Date();
  const periods = getPayPeriods(year);
  const nowPid = currentPayPeriodId(today.getFullYear());
  const sel = S.osPeriod == null ? (year === today.getFullYear() ? nowPid : 'year') : S.osPeriod;
  S.osPeriodShown = sel;   // the top bar's Period select reads this
  const period = sel === 'year' ? 'year' : (periods.find(p => p.id === Number(sel)) || periods[0]);
  const isCurrent = period !== 'year' && year === today.getFullYear() && period.id === nowPid;
  const all = dashpOfficeCanSeeAll();
  let reps = (state.allProfiles || []).filter(dashpOfficeIsRep);
  if (!all) reps = reps.filter(p => p.id === state.profile.id);
  if (!all && !reps.length && state.profile) reps = [state.profile];
  // Sellers with Office Staff sales but no app account (admins only): one row each, flagged, so a payable account
  // never hides because the login isn't set up. Payroll still holds them until the account is linked.
  if (all) {
    const seen = new Map();
    for (const s of (state.allSales || [])) {
      if (s.rep_id || (s.queue_type || 'office') !== 'office' || String(s.sold_date || '') < SALES_FEED_START) continue;
      const k = String(s.crm_seller_id || '');
      if (!seen.has(k)) {
        const raw = String(s.crm_seller_name || '').trim();
        const nm = raw.includes(',') ? raw.split(',').map(x => x.trim()).reverse().join(' ') : raw;
        seen.set(k, { id: 'fr:' + (k || 'none'), full_name: nm || (k ? 'FieldRoutes #' + k : 'No seller in FieldRoutes'), _unlinked: true, _seller: k, is_active: true });
      }
    }
    reps = reps.concat([...seen.values()]);
  }
  // Reps with no sales in the feed stay out unless "Everyone" is picked (inactive logins drop off the same way).
  const rows = reps.map(p => { try { return dashpOfficeFigures(p, year, period, isCurrent); } catch (e) { console.warn('[commissions] office figures', p.id, e); return null; } }).filter(Boolean)
    .map(r => Object.assign(r, { name: r.prof.full_name || '—', active: r.prof.is_active !== false, has: !!(r.sold || r.total || r.pending || r.held || r.backend || r.paid) }));
  const open = (r) => { if (r.prof._unlinked) { if (typeof toast === 'function') toast(r.name + ' has no app account \u2014 add them with FieldRoutes ID ' + (r.prof._seller || '?') + ' and their sales attach on the next sync', 'info'); return; } S.detail = { kind: 'office', id: r.prof.id, name: r.name, year, period: period === 'year' ? (periods.find(p => p.id === nowPid) || periods[0]).id : period.id }; mountApp(); };
  if (!all && rows.length === 1) { open(rows[0]); return dashpNotice('Opening your pay…'); }
  const who = { id: 'name', label: 'Rep', value: r => r.name, cell: r => r.prof._unlinked ? el('span', { class: 'inline-flex items-center gap-1.5' }, el('span', { class: 'font-semibold' }, r.name), el('span', { class: 'rounded-full px-1.5 py-0.5 text-[9px] font-bold whitespace-nowrap', style: { background: 'rgba(184,134,43,.16)', color: '#8A5F12' }, title: 'Sales come in under this FieldRoutes seller, but there is no app account linked to them. The amounts use base rates and payroll holds them until the account is added.' }, 'No app account')) : el('span', { class: 'font-semibold' }, r.name),
    sub: r => r.prof._unlinked ? (r.prof._seller ? 'FieldRoutes #' + r.prof._seller + ' \u00b7 est. at base rates' : 'Seller missing in FieldRoutes') : (r.prof.rep_type === 'loyalty_rep' ? 'Loyalty' : 'Inside Sales') + (r.active ? '' : ' · inactive') };
  const search = r => r.name;
  const money = (v) => fmt.usd0(Math.round(Number(v) || 0));
  // Tiles total the reps payroll can pay. Sellers with no app account are listed below but held by payroll, so their
  // estimates stay out of 'Pays now' and the rep count (found in the Nov 24 sweep — the tiles had started including them).
  const sum = (k) => rows.reduce((a, r) => a + (r.prof._unlinked ? 0 : (Number(r[k]) || 0)), 0);
  const nUnlinked = rows.filter(r => r.prof._unlinked && r.has).length;
  const label = period === 'year' ? String(year) : period.label + (isCurrent ? ' (current)' : '');

  if (period === 'year') {
    return el('div', { class: 'flex flex-col gap-4' },
      dashpStatRow(
        dashpStat('Office reps', fmt.int(rows.filter(r => r.has && !r.prof._unlinked).length), year + ' · with pay activity' + (nUnlinked ? ' · +' + nUnlinked + ' with no app account' : '')),
        dashpStat('Sales', fmt.int(sum('sold')), money(sum('soldRev')) + ' sold'),
        dashpStat('Upfront paid', money(sum('paid')), fmt.int(sum('paidN')) + ' accounts · ' + year),
        dashpStat('Backend paid', money(sum('backendPaid')), (typeof backendCadenceWord === 'function' ? backendCadenceWord() : 'quarterly') + ' runs'),
        dashpStat('Ready now', money(sum('ready')), fmt.int(sum('readyN')) + ' accounts · if payroll ran today'),
        dashpStat('Building backend', money(sum('backend')), fmt.int(sum('backendN')) + ' accounts waiting on the lock'),
        dashpStat('Total paid', money(sum('total')), year)),
      dashpTable(S, 'office-year', {
        title: 'Office Staff · ' + year, rows, search, placeholder: 'Search name', defaultSort: { id: 'total', dir: 'desc' },
        filters: [['has', 'With pay activity', r => r.has], ['all', 'Everyone']], defaultFilter: 'has',
        onRow: open, empty: 'No office staff pay for ' + year + ' yet.',
        columns: [who,
          { id: 'sold', label: 'Sales', align: 'right', value: r => r.sold, cell: r => fmt.int(r.sold), sub: r => money(r.soldRev) + ' sold' },
          { id: 'paid', label: 'Upfront paid', align: 'right', value: r => r.paid, cell: r => money(r.paid), sub: r => fmt.int(r.paidN) + ' accounts' },
          { id: 'bpaid', label: 'Backend paid', align: 'right', value: r => r.backendPaid, cell: r => money(r.backendPaid) },
          { id: 'ready', label: 'Ready now', align: 'right', value: r => r.ready, cell: r => money(r.ready), sub: r => fmt.int(r.readyN) + ' accounts' },
          { id: 'pend', label: 'On its way', align: 'right', value: r => r.pending + r.held, cell: r => money(r.pending + r.held), sub: r => fmt.int(r.pendingN) + ' pending · ' + fmt.int(r.heldN) + ' held' },
          { id: 'backend', label: 'Building backend', align: 'right', value: r => r.backend, cell: r => money(r.backend), sub: r => fmt.int(r.backendN) + ' accounts' },
          { id: 'total', label: year + ' paid', align: 'right', value: r => r.total, cell: r => el('span', { class: 'font-black' }, money(r.total)) },
          { id: 'go', label: '', align: 'right', cell: () => el('span', { style: { color: 'var(--accent)' } }, 'Details →') }],
      }));
  }
  return el('div', { class: 'flex flex-col gap-4' },
    // Pay as a pipeline (per Isaac, Nov 24 — in place of the separate tiles): where the period's commission sits, left
    // to right. Same numbers the tiles showed; the stage that pays is the dark one.
    (() => {
      const stages = isCurrent
        ? [['Pending', sum('pending'), fmt.int(sum('pendingN')) + ' waiting on Passed Audit', '#8F9A8C'],
           ['Held', sum('held'), fmt.int(sum('heldN')) + ' \u00b7 NSF / re-audit / no initial', '#B45309'],
           ['Pays now', sum('total'), fmt.int(sum('stubN')) + ' accounts \u00b7 if payroll ran today', '#15803D', true],
           ['Paid this period', sum('paidHere'), fmt.int(sum('paidHereN')) + ' accounts', '#3E5A3A'],
           ['Building backend', sum('backend'), fmt.int(sum('backendN')) + ' waiting on the lock', '#2F5D62']]
        : [['Paid', sum('total'), fmt.int(sum('stubN')) + ' accounts \u00b7 ' + period.label, '#15803D', true],
           ['Still pending', sum('pending'), fmt.int(sum('pendingN')) + ' accounts', '#8F9A8C'],
           ['Held', sum('held'), fmt.int(sum('heldN')) + ' accounts', '#B45309'],
           ['Building backend', sum('backend'), fmt.int(sum('backendN')) + ' waiting on the lock', '#2F5D62']];
      const max = Math.max(1, ...stages.map(x => Number(x[1]) || 0));
      // The poster look of the Sales dashboard and Competitions (per Isaac, Dec 11 2026: "i like the poster look go ahead
      // ... and make changes where you can"): the stage that pays is a dark poster with its figure set big; the other
      // stages are rounded tiles beside it. Same figures and the same bars as the strip this replaces; the two small
      // "Office reps" and "Sales" boxes are now the line under the big figure.
      const DISP = { fontFamily: 'var(--font-display)', fontWeight: '400', letterSpacing: '.01em', textTransform: 'uppercase' }, MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
      const main = stages.find(x => x[4]) || stages[0], rest = stages.filter(x => x !== main), nReps = rows.filter(r => r.has && !r.prof._unlinked).length;
      const barOf = (v, color, track) => el('div', { style: { height: '8px', borderRadius: '999px', background: track, overflow: 'hidden' } }, el('div', { style: { width: Math.max(2, (Number(v) || 0) / max * 100) + '%', height: '100%', background: color, borderRadius: '999px' } }));
      return el('div', { class: 'office-pipe', 'data-pay-poster': '1', style: { display: 'flex', flexWrap: 'wrap', gap: '12px' } },
        el('div', { style: { flex: '1 1 320px', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '8px', borderRadius: 'var(--r-card)', padding: '18px 20px', background: '#21221F', color: '#FFFFFF' } },
          el('span', { class: 'font-bold whitespace-nowrap', style: Object.assign({ alignSelf: 'flex-start', borderRadius: '999px', padding: '2px 9px', fontSize: '10px', letterSpacing: '.14em', background: '#F6C915', color: '#21221F', textTransform: 'uppercase' }, MONO) }, main[0] + ' \u00b7 ' + label),
          el('span', { class: 'tabular-nums', 'data-pay-main': '1', style: Object.assign({ fontSize: 'clamp(44px, 6vw, 76px)', lineHeight: '.95', color: '#F6C915' }, DISP) }, money(main[1])),
          el('span', { class: 'font-bold', style: { fontSize: '13px', lineHeight: '1.3' } }, main[2]),
          el('span', { style: { fontSize: '12px', opacity: '.9' } }, fmt.int(nReps) + ' rep' + (nReps === 1 ? '' : 's') + (nUnlinked ? ' \u00b7 +' + nUnlinked + ' with no app account' : '') + ' \u00b7 ' + fmt.int(sum('sold')) + ' sale' + (sum('sold') === 1 ? '' : 's') + ' \u00b7 ' + money(sum('soldRev')) + ' sold'),
          el('div', { style: { marginTop: 'auto', paddingTop: '6px' } }, barOf(main[1], '#F6C915', 'rgba(255,255,255,.22)'))),
        el('div', { style: { flex: '2 1 420px', minWidth: '0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' } },
          ...rest.map(([name, v, sub, color]) => el('div', { class: 'card', 'data-pay-stage': name, style: { minWidth: '0', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '6px' } },
            el('span', { class: 'uppercase', style: Object.assign({ fontSize: '10px', letterSpacing: '.14em', color: 'var(--text-muted)' }, MONO) }, name),
            el('span', { class: 'tabular-nums', style: Object.assign({ fontSize: '26px', lineHeight: '1' }, MONO) }, money(v)),
            el('span', { style: { fontSize: '12px', color: 'var(--text-muted)' } }, sub),
            el('div', { style: { marginTop: 'auto', paddingTop: '4px' } }, barOf(v, color, 'var(--border)'))))));
    })(),
    dashpTable(S, 'office-period', {
      title: 'Office Staff · ' + label, rows, search, placeholder: 'Search name', defaultSort: { id: 'total', dir: 'desc' },
      filters: [['has', 'With pay activity', r => r.has], ['all', 'Everyone']], defaultFilter: 'has',
      onRow: open, empty: 'No office staff pay for ' + label + ' yet.',
      columns: [who,
        { id: 'sold', label: 'Sales', align: 'right', value: r => r.sold, cell: r => fmt.int(r.sold), sub: r => money(r.soldRev) + ' sold' },
        { id: 'total', label: isCurrent ? 'Pays now' : 'Paid', align: 'right', value: r => r.total, cell: r => el('span', { class: 'font-black' }, money(r.total)), sub: r => fmt.int(r.stubN) + ' accounts' + (r.pct != null ? ' · passed audit ' + Math.round(r.pct * 100) + '%' : '') },
        { id: 'pend', label: 'On its way', align: 'right', value: r => r.pending + r.held, cell: r => money(r.pending + r.held), sub: r => fmt.int(r.pendingN) + ' pending · ' + fmt.int(r.heldN) + ' held' },
        { id: 'backend', label: 'Building backend', align: 'right', value: r => r.backend, cell: r => money(r.backend), sub: r => fmt.int(r.backendN) + ' accounts' },
        { id: 'go', label: '', align: 'right', cell: () => el('span', { style: { color: 'var(--accent)' } }, 'Details →') }],
    }));
}

// The detail IS the live pay stub: pay-live.js reads state.payViewRepId / payYear / payPeriodId, so point those
// at the row that was clicked and render it. The stub's own rep + period pickers keep working inside.
function dashpOfficeDetailView(S) {
  const d = S.detail;
  // Seed the stub from the row that was opened ONCE — re-applying it every render undid the stub's own rep and
  // period pickers (per Isaac, Nov 23: "nothing happens when i switch from rep to rep").
  if (!d._seeded) {
    if (dashpOfficeCanSeeAll()) state.payViewRepId = d.id;
    if (d.year) state.payYear = d.year;
    if (d.period) state.payPeriodId = Number(d.period);
    d._seeded = true;
  }
  if (typeof viewPayLive !== 'function') return dashpNotice('The pay stub is not available in this build.');
  try { return viewPayLive(); } catch (e) { console.warn('[commissions] office detail', e); return dashpNotice('The pay stub hit an error: ' + (e.message || e)); }
}
