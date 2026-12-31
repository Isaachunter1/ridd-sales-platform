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
// Only reps with an active app account are tracked (per Isaac, Dec 17 2026: "we only need to track commissions for reps that have
// active accounts in the app"). Flip to true to bring back one row per FieldRoutes seller with no app account.
const DASHP_OFFICE_SHOW_UNLINKED = false;
const OFFICE_PAY_ROLES = new Set(['rep_office', 'rep_office_lead', 'rep_loyalty', 'rep_loyalty_lead']);
// An inactive rep stays on the list while any of their accounts can still pay (per Isaac, Dec 17 2026, on Dylan Kozian: "keep
// inactive reps' accounts that become commissionable on here until they all fall off"). This tool only works out the amounts;
// payroll runs elsewhere, and a rep who quits or is let go is paid everything owed on the next pay period as their last. An
// account is still open when upfront isn't paid or skipped and it isn't parked or dead (cancelled / reschedule / not payable),
// or when upfront is paid and the backend isn't yet (a charged-back account owes nothing). Once none are left the rep drops off.
function dashpOfficeOwes(x) {
  if ((x.queue_type || 'office') !== 'office' || String(x.sold_date || '') < SALES_FEED_START) return false;
  if (typeof isNonCommSale === 'function' && isNonCommSale(x)) return false;
  if (!x.payroll_processed_at) return !x.payroll_skipped_at && !['cancelled', 'reschedule', 'not_payable'].includes(x.audit_status);
  return (x.lock_status || 'pending') !== 'chargeback' && !x.backend_payroll_processed_at;
}
let _dashpOweCache = null;
function dashpOfficeOwedIds() {
  const A = state.allSales || [];
  if (_dashpOweCache && _dashpOweCache.a === A && _dashpOweCache.n === A.length) return _dashpOweCache.ids;   // the feed reloads as a new array
  const ids = new Set(); for (const x of A) if (x.rep_id && !ids.has(x.rep_id) && dashpOfficeOwes(x)) ids.add(x.rep_id);
  _dashpOweCache = { a: A, n: A.length, ids };
  return ids;
}
function dashpOfficeIsRep(p) {
  return !!p && OFFICE_PAY_ROLES.has(String(p.role || '')) && (p.is_active !== false || dashpOfficeOwedIds().has(p.id));
}
// The total-amount poster and tiles are for admins only (per Isaac, Dec 17 2026); auditors see the tables.
function dashpOfficeShowTotals() { const r = state.profile && state.profile.role; return typeof isAdminRole === 'function' && isAdminRole(r); }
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
  const estRev = (list, per) => list.length ? stub(list.map(s => Object.assign({}, s, { audit_status: 'serviced' })), per).revenue : 0;
  // Not window-limited: imported paid accounts sold before the feed start still wait on a lock.
  const backend = all.filter(s => isMine(s) && (s.queue_type || 'office') === 'office' && !(typeof isNonCommSale === 'function' && isNonCommSale(s)))
    .filter(s => s.payroll_processed_at && (s.lock_status || 'pending') === 'pending' && !s.backend_payroll_processed_at);
  const backendPay = backend.reduce((a, s) => a + (typeof getBackendAmount === 'function' ? getBackendAmount(s) : 0), 0);
  const pending = mine.filter(s => unpaid(s) && booked(s) && s.audit_status === 'pending');
  const held = mine.filter(s => unpaid(s) && ((booked(s) && (s.audit_status === 'nsf' || s.audit_status === 're_audit' || dashpOfficeNeedsAuditFlag(s))) || (!booked(s) && ['pending', 'serviced', 'below_minimums'].includes(s.audit_status))));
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
    const ready = mine.filter(s => unpaid(s) && booked(s) && (s.audit_status === 'serviced' || s.audit_status === 'below_minimums') && !dashpOfficeNeedsAuditFlag(s));
    const cur = getPayPeriods(year).find(p => p.id === currentPayPeriodId(year)) || getPayPeriods(year)[0];
    const sold = mine.filter(s => String(s.sold_date || '').slice(0, 4) === String(year));
    return { prof, sold: sold.length, soldRev: sold.reduce((a, s) => a + (Number(s.revenue_amount) || 0), 0), paid, paidN, revenue, backendPaid, ready: est(ready, cur), readyN: ready.length,
      pending: est(pending, cur), pendingN: pending.length, held: est(held, cur), heldN: held.length, heldRev: estRev(held, cur), backend: backendPay, backendN: backend.length, total: paid + backendPaid };
  }
  const ready = mine.filter(s => unpaid(s) && booked(s) && (s.audit_status === 'serviced' || s.audit_status === 'below_minimums') && !dashpOfficeNeedsAuditFlag(s));
  const paidHere = mine.filter(s => s.payroll_processed_at && Number(s.payroll_period_id) === Number(period.id) && new Date(s.payroll_processed_at).getFullYear() === Number(year));
  const stubSales = isCurrent ? ready : paidHere;
  const x = stub(stubSales, period);
  const inPeriod = (s) => { const d = String(s.sold_date || ''); return d >= period.start.toISOString().slice(0, 10) && d <= period.end.toISOString().slice(0, 10); };
  const sold = mine.filter(inPeriod);
  return { prof, sold: sold.length, soldRev: sold.reduce((a, s) => a + (Number(s.revenue_amount) || 0), 0), total: x.total, stubN: stubSales.length, revenue: x.revenue, pct: x.pct, mult: x.mult,
    lines: x.lines || [], readySales: stubSales,
    paidHere: isCurrent && paidHere.length ? stub(paidHere, period).total : 0, paidHereN: paidHere.length,
    pending: est(pending, period), pendingN: pending.length, held: est(held, period), heldN: held.length, heldRev: estRev(held, period), backend: backendPay, backendN: backend.length };
}

function dashpOfficeListRun(S) {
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
  if (all && DASHP_OFFICE_SHOW_UNLINKED) {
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
    // to right. Same numbers the tiles showed; the stage that pays is the dark one. Admins only (per Isaac, Dec 17 2026): auditors just need the table.
    !dashpOfficeShowTotals() ? null : (() => {
      const stages = isCurrent
        ? (() => {
          // Cards follow the tabs below (per Isaac, Dec 17 2026): what is held for audit, what is waiting on the lock, what the next backend run pays, what comes back as chargebacks.
          const Bk = dashpOfficeBuckets(), ba = (x) => (typeof getBackendAmount === 'function' ? Number(getBackendAmount(x)) || 0 : 0);
          const lockedWait = Bk.pendingBackend.filter(x => (x.lock_status || 'pending') === 'lock'), waiting = Bk.pendingBackend.filter(x => (x.lock_status || 'pending') === 'pending');
          const cbOpen = Bk.chargebacks.filter(x => !x.backend_payroll_processed_at);
          const cbAmt = cbOpen.reduce((a, x) => a + (typeof backendFigures === 'function' && x.rep_id ? Number(backendFigures(x.rep_id, [x]).chargebacks) || 0 : 0), 0);
          const pendUp = (Bk.waiting || []).length + (Bk.held || []).length;
          return [['Pending upfront', sum('pending') + sum('held'), fmt.int(pendUp) + ' accounts coming \u00b7 waiting on the first service or an audit', '#B45309'],
            ['Eligible upfront', sum('total'), fmt.int(sum('stubN')) + ' accounts \u00b7 if payroll ran today', '#5F6C5B', true],
            ['Pending backend', waiting.reduce((a, x) => a + ba(x), 0), fmt.int(waiting.length) + ' accounts coming \u00b7 earning paid invoices', '#2F5D62'],
            ['Eligible backend', lockedWait.reduce((a, x) => a + ba(x), 0), fmt.int(lockedWait.length) + ' locked accounts coming \u00b7 waiting on the monthly run', '#3E5A3A'],
            ['Chargebacks', cbAmt, fmt.int(cbOpen.length) + ' to take back at the next backend run', cbOpen.length ? '#9A3A15' : '#8F9A8C']];
        })()
        : [['Paid', sum('total'), fmt.int(sum('stubN')) + ' accounts \u00b7 ' + period.label, '#5F6C5B', true],
           ['Still pending', sum('pending'), fmt.int(sum('pendingN')) + ' accounts', '#8F9A8C'],
           ['Held', sum('held'), fmt.int(sum('heldN')) + ' accounts', '#B45309'],
           ['Building backend', sum('backend'), fmt.int(sum('backendN')) + ' waiting on the lock', '#2F5D62']];
      const max = Math.max(1, ...stages.map(x => Number(x[5] != null ? x[5] : x[1]) || 0));
      // The poster look of the Sales dashboard and Competitions (per Isaac, Dec 11 2026: "i like the poster look go ahead
      // ... and make changes where you can"): the stage that pays is a dark poster with its figure set big; the other
      // stages are rounded tiles beside it. Same figures and the same bars as the strip this replaces; the two small
      // "Office reps" and "Sales" boxes are now the line under the big figure.
      const DISP = { fontFamily: 'var(--font-display)', fontWeight: '400', letterSpacing: '.01em', textTransform: 'uppercase' }, MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
      const main = stages.find(x => x[4]) || stages[0], rest = stages.filter(x => x !== main), nReps = rows.filter(r => r.has && !r.prof._unlinked).length;
      const barOf = (v, color, track) => el('div', { style: { height: '8px', borderRadius: '999px', background: track, overflow: 'hidden' } }, el('div', { style: { width: Math.max(2, (Number(v) || 0) / max * 100) + '%', height: '100%', background: color, borderRadius: '999px' } }));
      return el('div', { class: 'office-pipe', 'data-pay-poster': '1', style: { display: 'flex', flexWrap: 'wrap', gap: '12px' } },
        el('div', { style: { flex: '1 1 320px', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '8px', borderRadius: 'var(--r-card)', padding: '18px 20px', background: '#21221F', color: '#FFFFFF' } },
          el('span', { class: 'font-bold whitespace-nowrap', style: Object.assign({ alignSelf: 'flex-start', borderRadius: '999px', padding: '2px 9px', fontSize: '10px', letterSpacing: '.14em', background: '#5F6C5B', color: '#FFFFFF', textTransform: 'uppercase' }, MONO) }, main[0] + ' \u00b7 ' + label),
          el('span', { class: 'tabular-nums', 'data-pay-main': '1', style: Object.assign({ fontSize: 'clamp(44px, 6vw, 76px)', lineHeight: '.95', color: '#5F6C5B' }, DISP) }, money(main[1])),
          el('span', { class: 'font-bold', style: { fontSize: '13px', lineHeight: '1.3' } }, main[2]),
          el('span', { style: { fontSize: '12px', opacity: '.9' } }, fmt.int(nReps) + ' rep' + (nReps === 1 ? '' : 's') + (nUnlinked ? ' \u00b7 +' + nUnlinked + ' with no app account' : '') + ' \u00b7 ' + fmt.int(sum('sold')) + ' sale' + (sum('sold') === 1 ? '' : 's') + ' \u00b7 ' + money(sum('soldRev')) + ' sold'),
          el('div', { style: { marginTop: 'auto', paddingTop: '6px' } }, barOf(main[1], '#5F6C5B', 'rgba(255,255,255,.22)'))),
        el('div', { style: { flex: '2 1 420px', minWidth: '0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' } },
          ...rest.map(([name, v, sub, color]) => el('div', { class: 'card', 'data-pay-stage': name, style: { minWidth: '0', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '6px' } },
            el('span', { class: 'uppercase', style: Object.assign({ fontSize: '10px', letterSpacing: '.14em', color: 'var(--text-muted)' }, MONO) }, name),
            el('span', { class: 'tabular-nums', style: Object.assign({ fontSize: '26px', lineHeight: '1' }, MONO) }, typeof v === 'string' ? v : money(v)),
            el('span', { style: { fontSize: '12px', color: 'var(--text-muted)' } }, sub),
            el('div', { style: { marginTop: 'auto', paddingTop: '4px' } }, barOf(typeof v === 'string' ? (Number(stages.find(x => x[0] === name)[5]) || 0) : v, color, 'var(--border)'))))));
    })(),
    (period !== 'year' && S.tab === 'office' && !S.officeOnly) ? dashpOfficePayRun(S, rows, period, label, open, isCurrent) : dashpTable(S, 'office-period', {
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

// Held, Archived and History accounts (per Isaac, Dec 17 2026: "if that has things that are important ... incorporate that into what we
// have with the revhawk style"): the three lists the Sales & audit queue held that the new tabs did not. A flat table of FieldRoutes ID,
// rep, customer, package, sold, status and reason. The status is the SAME dropdown the queue uses (statusSelect / lockStatusSelect:
// admins and auditors only, manual changes flagged for audit exactly as before), so an account can be recovered or parked from here.
// Accounts sold before the feed start that were already paid upfront (the Commission Calculator import) still wait on
// their backend lock, so they belong on the backend tabs even though they sit before the window (per Isaac, Dec 17 2026:
// "they should show cause those accounts are still pending a backend lock"). Unpaid old sales stay out.
function dashpOfficeInFeed(s) { return String(s.sold_date || '') >= SALES_FEED_START || (!!s.payroll_processed_at && !s.backend_payroll_processed_at); }
function dashpOfficeActive() {
  const ids = new Set((state.allProfiles || []).filter(dashpOfficeIsRep).map(p => p.id));
  return (state.allSales || []).filter(x => x.rep_id && ids.has(x.rep_id) && (x.queue_type || 'office') === 'office' && dashpOfficeInFeed(x)
    && !(typeof isNonCommSale === 'function' && isNonCommSale(x)));
}
function dashpOfficeInitialCancelled(x) { return /cancel/i.test(String((x && x.crm_initial_status) || '')); }
// Initial cancelled before any service = a cancelled account, whatever stale status it carries (pending, NSF, re-audit) — per Isaac, Dec 17 2026: an NSF needs a card that declined, not a cancelled appointment.
function dashpOfficeCancelledBeforeService(x) { return !!x && dashpOfficeInitialCancelled(x) && !x.crm_serviced_at && ['pending', 'nsf', 're_audit'].includes(x.audit_status); }
// NSF means an invoice is overdue (per Isaac, Dec 17 2026: acct 186109 had a declined card attempt that was reversed, with no overdue invoice).
// The sync's auto-NSF fires on any declined payment since the sale, so on this screen an AUTO NSF with no open balance and no days past due is shown as
// still pending. A hand-set NSF is never second-guessed. Display only — the stored status is unchanged until the sync rule is changed.
function dashpOfficeNsfNotReal(x) { return !!x && x.audit_status === 'nsf' && /Auto: NSF/.test(String(x.notes || '')) && !(Number(x.crm_balance) > 0) && !(Number(x.crm_days_past_due) > 0); }
// The audit-flag hold is retired (per Isaac, Dec 31 2026: "we can get rid of this step now if we are going to automate commissions so we dont need
// to hold commissions until its flagged"). A commissionable account no longer waits in Pending for the Passed/Failed flag; a paid initial of $39+
// is enough. The flag still shows in the Audit column, and the Passed Audit tier still keys off paid-since-sale as before.
// Kept as a function (always false) so every caller stays as it was; to bring the hold back, restore the body below.
//   if (!x || !['serviced', 'below_minimums'].includes(x.audit_status)) return false;
//   if (typeof passedAuditExempt === 'function' && passedAuditExempt(x)) return false;
//   return x.crm_audit !== 'passed' && x.crm_audit !== 'failed';
function dashpOfficeNeedsAuditFlag(x) { return false; }
// Sold-date range on the Pay run tabs (per Isaac, Dec 17 2026). Display only: accounts that payroll pays (Upfront eligible, Backend decided) are never hidden by it.
function dashpOfficeSoldTest(S) {
  const f = String(S.prSoldFrom || ''), t = String(S.prSoldTo || '');
  return (x) => { const d = String((x && x.sold_date) || '').slice(0, 10); return (!f || d >= f) && (!t || d <= t); };
}
function dashpOfficeSoldControl(S) {
  const inp = (key, aria) => el('input', { type: 'date', 'aria-label': aria, value: S[key] || '', class: 'rounded-lg border px-2 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' },
    onchange: (e) => { S[key] = e.target.value || ''; mountApp(); } });
  return el('div', { class: 'flex items-center gap-2 flex-wrap', style: { marginLeft: 'auto' } },
    el('span', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Sold'),
    inp('prSoldFrom', 'Sold from'), el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'to'), inp('prSoldTo', 'Sold to'),
    (S.prSoldFrom || S.prSoldTo) ? el('button', { class: 'text-[11px] font-semibold', style: { color: 'var(--accent)' }, onclick: () => { S.prSoldFrom = ''; S.prSoldTo = ''; mountApp(); } }, 'Clear') : null);
}
function dashpOfficeBuckets() {
  const A = dashpOfficeActive(), lockOf = (x) => x.lock_status || 'pending';
  // The life of an account (per Isaac, Dec 17 2026): sold, not started -> Upfront (paid) -> Pending backend -> locks (Sales history) or is charged back (Chargebacks).
  const open0 = (x) => !x.payroll_processed_at && !x.payroll_skipped_at;
  const notStarted = A.filter(x => open0(x) && (x.audit_status === 'pending' || dashpOfficeNsfNotReal(x)) && !x.crm_serviced_at);
  // An initial that FieldRoutes shows as cancelled is a cancelled account, not one waiting for service (per Isaac, Dec 17 2026: acct 186996). `waiting` is the rest: sold, initial booked or not yet booked, waiting on the first service.
  const waiting = notStarted.filter(x => !dashpOfficeInitialCancelled(x));
  // Held stays on the Upfront tab as a group for manual audit; Archived is everything parked or dead (sold not started, not payable, cancelled, reschedule, skipped).
  const held = A.filter(x => open0(x) && !dashpOfficeCancelledBeforeService(x) && !(dashpOfficeNsfNotReal(x) && !x.crm_serviced_at) && (['nsf', 're_audit'].includes(x.audit_status) || (x.audit_status === 'pending' && !!x.crm_serviced_at) || dashpOfficeNeedsAuditFlag(x)));
  // Pending is its own tab (per Isaac, Dec 31 2026: "pending accounts sit on their own sheet and then once theyre eligible, they move to upfront or
  // if they pre service cancel to archived"). So Archived no longer holds accounts still waiting on their first service; they sit in Pending.
  const archived = A.filter(x => !x.payroll_processed_at && (dashpOfficeCancelledBeforeService(x) || (notStarted.includes(x) && dashpOfficeInitialCancelled(x)) || ['cancelled', 'reschedule', 'not_payable'].includes(x.audit_status)));
  const _arch = new Set(archived);
  const pending = [...new Set([...waiting, ...held])].filter(x => !_arch.has(x));
  const pendingBackend = A.filter(x => !!x.payroll_processed_at && lockOf(x) !== 'chargeback' && !x.backend_payroll_processed_at);
  const chargebacks = A.filter(x => lockOf(x) === 'chargeback');
  const history = A.filter(x => lockOf(x) === 'lock' && !!x.backend_payroll_processed_at);
  // Chargebacks tab = only the ones already taken back in a backend run (per Isaac, Dec 17 2026: chargebacks and Sales history are fixed commission
  // tables). A charged-back account still waiting on the run lives in Pending backend until the run happens. Archived stays live: a customer can cancel
  // before service and come back.
  const chargebacksSettled = chargebacks.filter(x => !!x.backend_payroll_processed_at);
  return { notStarted, waiting, held, pending, archived, pendingBackend, chargebacks, chargebacksSettled, history };
}

// Red flags on an account (per Isaac, Dec 17 2026: "do the same thing we do on the tv display for reps, they'll be looking here often").
// Same rules as the TV board's Latest sales: an add-on on this account (its own plan, or the same customer within a day of the sale) that is
// credited to nobody in FieldRoutes, and a sale with no source. Plus one the TV doesn't have: a Renewal contract that isn't under a Renewal
// source, or the reverse. A sale that IS an add-on needs no source (Dec 14 2026). Fees, taxes and discounts are never add-ons.
const _dashpFeeLike = /\bfee\b|\btax\b|discount|surcharge/i;
const _dashpCredited = (a) => { const e = String(a.credited_employee_id == null ? '' : a.credited_employee_id).trim(); return ('credited_employee_id' in a) ? (!!e && e !== '0' && e !== '-1') : !!a.credited_profile_id; };
let _dashpAoIdx = null, _dashpAoAt = 0;
function dashpOfficePullAddOns() {
  // Same call and same state key as the TV board, so either one feeds the other; the rep sees add-ons nobody is credited with.
  if (typeof supabase === 'undefined' || Date.now() - _dashpAoAt < 120000) return;
  _dashpAoAt = Date.now();
  const since = new Date(); since.setDate(since.getDate() - 400);
  supabase.rpc('tv_add_ons', { since: since.toISOString().slice(0, 10) }).then(({ data, error }) => {
    if (!error && Array.isArray(data)) { const first = !Array.isArray(state._tvAddOns); state._tvAddOns = data; if (first && typeof mountApp === 'function') mountApp(); }
  }, () => {});
}
function dashpOfficeAddOnsFor(sale) {
  const src = Array.isArray(state._tvAddOns) ? state._tvAddOns : Array.isArray(state.addOns) ? state.addOns : [];
  if (!_dashpAoIdx || _dashpAoIdx.src !== src || _dashpAoIdx.n !== src.length) {
    const bySub = new Map(), byCust = new Map(), push = (m, k, a) => { if (!m.has(k)) m.set(k, []); m.get(k).push(a); };
    for (const a of src) {
      if (!a || a.removed_at || _dashpFeeLike.test(String(a.service_name || ''))) continue;
      if (a.subscription_id) push(bySub, String(a.subscription_id), a);
      if (a.customer_id) push(byCust, String(a.customer_id), a);
    }
    _dashpAoIdx = { src, n: src.length, bySub, byCust };
  }
  const out = new Set(_dashpAoIdx.bySub.get(String(sale.crm_subscription_id || '')) || []);
  const day = String(sale.sold_date || '').slice(0, 10);
  if (day && sale.customer_number) {
    const d0 = new Date(day + 'T00:00').getTime();
    for (const a of (_dashpAoIdx.byCust.get(String(sale.customer_number)) || [])) { const t = new Date(String(a.added_at || '').slice(0, 10) + 'T00:00').getTime(); if (Math.abs(t - d0) <= 86400000) out.add(a); }
  }
  return [...out];
}
function dashpOfficeFlags(x) {
  const out = [];
  const un = dashpOfficeAddOnsFor(x).filter(a => !_dashpCredited(a));
  if (un.length) out.push('Add-on not assigned to a rep: ' + un.map(a => a.service_name || 'Add-on').join(', '));
  if (x.sale_kind !== 'upsell') {
    const byId = x.source_id != null ? (state.sources || []).find(o => o.id === x.source_id) : null;
    if (!(byId && byId.name) && !String(x.source || '').trim()) out.push('No source');
    else if (typeof isRenewalSource === 'function' && typeof contractTypeLabelForSale === 'function' && byId) {
      const asRenewal = /^renewal/i.test(String(contractTypeLabelForSale(x) || '')), srcRenewal = isRenewalSource(x);
      if (asRenewal && !srcRenewal) out.push('Renewal contract under a new-sale source');
      else if (!asRenewal && srcRenewal) out.push('Renewal source on a new-sale contract');
    }
  }
  return out;
}

// One account as two lines (the Upfront pattern, per Isaac, Dec 17 2026: every tab follows it): FR ID, customer + package, a small line of facts,
// an amount and a status control on the right. o = { amount, amountSub, sub, status, tone }.
// One line per account, the same on every Pay run tab (per Isaac, Dec 17 2026): Cust ID, Package, Contract, Source, Initial, Monthly, ACV, Sold,
// Service, Amount, Status, with a thin line between columns. IDs only. Cust ID opens the commission breakdown.
const DASHP_OL = '76px minmax(110px,1.4fr) 70px minmax(80px,1fr) 78px 78px 112px 64px 72px 92px 96px 150px';
// The audit column on every Pay run tab (per Isaac, Dec 17 2026): Passed audit / Failed audit / No audit yet, from the audit flag
// on the FieldRoutes customer card (crm_audit). It does not apply to add-ons, renewals or Sentricon accounts (the same exemption
// the Passed Audit pay tier uses, passedAuditExempt), which show a dash. Display only.
function dashpOfficeAuditText(x) {
  if (!x) return '\u2014';
  const exempt = typeof passedAuditExempt === 'function' ? passedAuditExempt(x) : (x.sale_kind === 'upsell');
  if (exempt) return el('span', { style: { color: 'var(--text-subtle)' }, title: 'Add-ons, renewals and Sentricon accounts are not audited' }, '\u2014');
  const v = x.crm_audit;
  if (v === 'passed') return el('span', { class: 'font-semibold', style: { color: '#2E4A2B' }, title: 'Passed Audit flag on the customer card in FieldRoutes' }, 'Passed audit');
  if (v === 'failed') return el('span', { class: 'font-semibold', style: { color: '#9A3A15' }, title: 'Failed Audit flag on the customer card in FieldRoutes' }, 'Failed audit');
  return el('span', { style: { color: 'var(--text-muted)' }, title: 'No audit flag on the customer card yet' }, 'No audit');
}
function dashpOfficeOneLineHead() {
  return el('div', { style: { display: 'grid', gridTemplateColumns: DASHP_OL, gap: '8px', padding: '10px 0 6px 16px' } },
    ...[['Cust ID'], ['Package'], ['Contract', 1], ['Source'], ['Initial', 1], ['Monthly', 1], ['Contract value', 1], ['Sold', 1], ['Service', 1], ['Audit'], ['Amount', 1], ['Status']].map(([t, rr], ix) => el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold ' + (rr ? 'text-right' : ''), style: { color: 'var(--text-subtle)', paddingLeft: ix ? '8px' : '0' } }, t)));
}
function dashpOfficeOneLine(x, o) {
  o = o || {};
  const MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
  const m2 = (v) => (Number(v) < 0 ? '\u2212$' : '$') + Math.abs(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dt = (v) => { const d = String(v || '').slice(0, 10); if (d.length < 10) return '\u2014'; const t = new Date(d + 'T00:00:00'); return isNaN(t) ? '\u2014' : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  const l = o.l || null, sx = x || {};
  const pk = sx.crm_subscription || (x && typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, sx.service_type_id) : '');
  const pkg = pk && pk !== '\u2014' ? pk : (x && typeof contractTypeLabelForSale === 'function' ? contractTypeLabelForSale(sx) : ((l && l.contract) || 'Sale'));
  // An add-on sold on its own: Package names the add-on, Contract just says "Add On" (per Isaac, Dec 17 2026).
  const _isAddOn = !!(x && sx.sale_kind === 'upsell');
  let _aoName = '';
  if (_isAddOn) { try { const ao = (typeof addOnOfSale === 'function' && addOnOfSale(sx)) || (typeof saleAddOnsFor === 'function' && saleAddOnsFor(sx)[0]) || null; _aoName = (ao && ao.service_name) || sx.crm_subscription || ''; } catch (e) { _aoName = sx.crm_subscription || ''; } }
  const mo = Number(sx.contract_months || (l && l.months)) || 0;
  const so = sx.source_id ? (state.sources || []).find(q => q.id === sx.source_id) : null;
  const cur = (v) => (v == null || v === '' ? '\u2014' : m2(v));
  const cell = (child, c) => el('div', { class: c && c.r ? 'text-right' : '', style: Object.assign({ minWidth: '0', borderLeft: '1px solid var(--border)', paddingLeft: '8px', alignSelf: 'stretch', display: 'flex', alignItems: 'center', justifyContent: c && c.r ? 'flex-end' : 'flex-start', fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, c && c.mono ? MONO : {}, c && c.bold ? { fontWeight: '700' } : {}, c && c.color ? { color: c.color } : {}) }, child);
  if (x && !o.noFlags) dashpOfficePullAddOns();
  const flags = x && !o.noFlags ? dashpOfficeFlags(x) : [];   // red = something to fix in FieldRoutes (see dashpOfficeFlags)
  return el('div', { title: o.why || o.sub || '', 'data-office-flagged': flags.length ? '1' : null, style: Object.assign({ display: 'grid', gridTemplateColumns: DASHP_OL, gap: '8px', padding: '8px 0 8px 16px', borderTop: '1px solid var(--border)', alignItems: 'center' }, flags.length ? { background: 'rgba(220,38,38,.07)', boxShadow: 'inset 3px 0 0 #DC2626' } : {}) },
    el('button', { class: 'text-left font-semibold', style: Object.assign({ fontSize: '12px', color: 'var(--text)' }, MONO), title: 'Open the commission breakdown', onclick: () => { if (x && typeof openSaleCommissionCard === 'function') openSaleCommissionCard(x, { isAdmin: true, backend: !!o.backend }); } }, String((l && l.customer_number) || sx.customer_number || '\u2014')),
    cell(_isAddOn && _aoName ? _aoName : pkg),
    cell(_isAddOn ? 'Add On' : mo ? mo + ' mo' : '\u2014', { r: true, mono: true }),
    cell(so ? String(so.name || '\u2014') : '\u2014'),
    cell(cur(sx.initial_amount), { r: true, mono: true }),
    cell(cur(sx.monthly_amount), { r: true, mono: true }),
    cell(cur(sx.revenue_amount != null ? sx.revenue_amount : (l && l.revenue)), { r: true, mono: true }),
    cell(dt((l && l.sold_date) || sx.sold_date), { r: true }),
    cell(sx.crm_serviced_at ? dt(sx.crm_serviced_at) : '\u2014', { r: true }),
    cell(dashpOfficeAuditText(x)),
    cell(o.amount != null ? m2(o.amount) : '\u2014', { r: true, mono: true, bold: true, color: Number(o.amount) < 0 ? '#9A3A15' : null }),
    cell(o.status || null),
    flags.length ? el('div', { 'data-office-flag': '1', style: { gridColumn: '1 / -1', fontSize: '11px', fontWeight: '700', color: '#DC2626', whiteSpace: 'normal', overflowWrap: 'anywhere' } }, flags.join(' \u00b7 ')) : null);
}
function dashpOfficeTwoLine(x, o) { return dashpOfficeOneLine(x, o); }   // kept for the Backend tab's name

// One flat table per rep, every header on one row and sortable (per Isaac, Dec 31 2026: "put all headers here on the same row and make them
// filterable ascending descending instead of breaking these out into different statuses ... default to sold date but then i can filter it by status").
// items = [{ x, o, statusKey }] where o is what dashpOfficeOneLine takes and statusKey is what the Status column sorts by. Click a header to sort
// by it; click again to flip. Sort is remembered per table (key).
function dashpOfficeSortTable(S, key, items) {
  S.olSort = S.olSort || {};
  const st = S.olSort[key] || { col: 'sold', dir: 'desc' };
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : -Infinity; };
  const day = (v) => String(v || '').slice(0, 10);
  const pkgOf = (x) => { const sx = x || {}; const pk = sx.crm_subscription || (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, sx.service_type_id) : ''); return String(pk && pk !== '\u2014' ? pk : (typeof contractTypeLabelForSale === 'function' ? contractTypeLabelForSale(sx) : '')).toLowerCase(); };
  const srcOf = (x) => { const so = x && x.source_id ? (state.sources || []).find(q => q.id === x.source_id) : null; return String((so && so.name) || '').toLowerCase(); };
  const auditOf = (x) => (x && x.crm_audit) || '';
  const COLS = [
    ['cust', 'Cust ID', 0, (it) => num((it.o.l && it.o.l.customer_number) || (it.x || {}).customer_number)],
    ['pkg', 'Package', 0, (it) => pkgOf(it.x)],
    ['months', 'Contract', 1, (it) => num((it.x || {}).contract_months || (it.o.l && it.o.l.months))],
    ['src', 'Source', 0, (it) => srcOf(it.x)],
    ['init', 'Initial', 1, (it) => num((it.x || {}).initial_amount)],
    ['mon', 'Monthly', 1, (it) => num((it.x || {}).monthly_amount)],
    ['val', 'Contract value', 1, (it) => num((it.x || {}).revenue_amount != null ? it.x.revenue_amount : (it.o.l && it.o.l.revenue))],
    ['sold', 'Sold', 1, (it) => day((it.o.l && it.o.l.sold_date) || (it.x || {}).sold_date)],
    ['svc', 'Service', 1, (it) => day((it.x || {}).crm_serviced_at)],
    ['audit', 'Audit', 0, (it) => auditOf(it.x)],
    ['amt', 'Amount', 1, (it) => num(it.o.amount)],
    ['status', 'Status', 0, (it) => String(it.statusKey || (it.x || {}).audit_status || '').toLowerCase()]];
  const c = COLS.find(k => k[0] === st.col) || COLS[7], f = c[3], sign = st.dir === 'asc' ? 1 : -1;
  const sorted = items.slice().sort((a, b) => { const va = f(a), vb = f(b); if (va < vb) return -1 * sign; if (va > vb) return 1 * sign;
    return String(day((b.x || {}).sold_date)).localeCompare(String(day((a.x || {}).sold_date))); });
  const pick = (col, numeric) => { const cur = S.olSort[key] || { col: 'sold', dir: 'desc' }; S.olSort[key] = cur.col === col ? { col, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: numeric ? 'desc' : 'asc' }; mountApp(); };
  const head = el('div', { style: { display: 'grid', gridTemplateColumns: DASHP_OL, gap: '8px', padding: '10px 0 6px 16px' } },
    ...COLS.map(([id, t, r], ix) => el('button', { class: 'text-[9px] uppercase tracking-widest font-semibold ' + (r ? 'text-right' : 'text-left'), 'aria-label': 'Sort by ' + t,
      style: { color: st.col === id ? 'var(--text)' : 'var(--text-subtle)', paddingLeft: ix ? '8px' : '0', whiteSpace: 'nowrap', background: 'none', border: '0', cursor: 'pointer' },
      onclick: () => pick(id, !!r && id !== 'status') }, t + (st.col === id ? (st.dir === 'asc' ? ' \u25b4' : ' \u25be') : ''))));
  return [head, ...sorted.map(it => dashpOfficeOneLine(it.x, it.o))];
}
function dashpOfficeGroupHead(g, n, total) {
  const MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
  const m2 = (v) => (Number(v) < 0 ? '\u2212$' : '$') + Math.abs(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return el('div', { class: 'flex items-center gap-2', style: { padding: '12px 0 6px' } }, el('span', { class: 'font-semibold', style: { fontSize: '13px' } }, g.label),
    el('span', { class: 'font-semibold whitespace-nowrap', style: { display: 'inline-block', borderRadius: '999px', padding: '3px 9px', fontSize: '11px', background: g.bg, color: g.fg } }, String(n)),
    el('span', { class: 'flex-1 text-[11px]', style: { color: 'var(--text-muted)' } }, g.note || ''),
    total == null ? null : el('span', { class: 'font-bold tabular-nums', style: Object.assign({ fontSize: '13px' }, MONO) }, m2(total)));
}
// Rep rows that open to grouped two-line accounts. cfg = { groups: [{ label, bg, fg, note, test }], amount(x), amountSub(x), sub(x), status(x), tone(x), colLabel, empty, backend }.
function dashpOfficeRepList(S, key, list, cfg) {
  S.rgOpen = S.rgOpen || {};
  const MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
  const m2 = (v) => (Number(v) < 0 ? '\u2212$' : '$') + Math.abs(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const th = (t, right) => el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold ' + (right ? 'text-right' : ''), style: { color: 'var(--text-subtle)' } }, t);
  const MUTED = { color: 'var(--text-muted)' };
  const chip = (txt, bg, fg) => el('span', { class: 'font-semibold whitespace-nowrap', style: { display: 'inline-block', borderRadius: '999px', padding: '3px 9px', fontSize: '11px', background: bg, color: fg } }, txt);
  const cellR = (t, extra) => el('div', { class: 'tabular-nums text-right', style: Object.assign({}, MONO, extra || {}) }, t);
  // The Upfront table's look on every tab (per Isaac, Dec 17 2026): rep name over its team, right-aligned mono figures
  // (accounts, revenue, a count per group, the amount), a Status chip, and a chevron. cfg.groupCols adds a count per group; cfg.repStatus(r, chip) draws the chip.
  const colsOf = () => [{ label: 'Accounts', v: (r) => fmt.int(r.L.length) }, { label: 'Revenue', v: (r) => (r.rev ? m2(r.rev) : '\u2014'), muted: true },
    ...(cfg.groupCols ? cfg.groups.map(g => ({ label: g.label, v: (r) => { const n = r.L.filter(g.test).length; return n ? fmt.int(n) : '\u2014'; }, muted: true })) : []),
    ...(cfg.amount ? [{ label: cfg.colLabel || 'Amount', v: (r) => m2(r.total), bold: true }] : [])];
  const COLS = colsOf();
  const GRID = 'minmax(150px,1.5fr) repeat(' + COLS.length + ', minmax(76px,1fr))' + (cfg.repStatus ? ' 1.2fr' : '') + ' 28px';
  const byRep = new Map(); list.forEach(x => { const k = x.rep_id || '?'; if (!byRep.has(k)) byRep.set(k, []); byRep.get(k).push(x); });
  const reps = [...byRep.entries()].map(([id, L]) => { const p = (state.allProfiles || []).find(q => q.id === id) || {}; return { id, L, name: p.full_name || '\u2014', team: p.rep_type === 'loyalty_rep' ? 'Loyalty' : 'Inside Sales', rev: L.reduce((a, x) => a + (Number(x.revenue_amount) || 0), 0), total: L.reduce((a, x) => a + (Number(cfg.amount ? cfg.amount(x) : 0) || 0), 0) }; })
    .sort((a, b) => b.L.length - a.L.length);
  const block = (r) => {
    const k = key + ':' + r.id, isOpen = !!S.rgOpen[k];
    const parts = cfg.groups.map(g => [g, r.L.filter(g.test)]).filter(([g, L]) => L.length);
    const top = el('div', { class: 'cursor-pointer', onclick: () => { S.rgOpen[k] = !isOpen; mountApp(); }, style: { display: 'grid', gridTemplateColumns: GRID, gap: '8px', alignItems: 'center', padding: '11px 14px' } },
      el('div', {}, el('div', { class: 'font-semibold' }, r.name), el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, parts.map(([g, L]) => L.length + ' ' + g.label.toLowerCase()).join(' \u00b7 ') || r.team)),
      ...COLS.map(c => cellR(c.v(r), Object.assign({}, c.muted ? MUTED : {}, c.bold ? { fontWeight: '700' } : {}))),
      ...(cfg.repStatus ? [el('div', {}, cfg.repStatus(r, chip))] : []),
      el('div', { class: 'text-right', style: { color: 'var(--text-muted)' } }, isOpen ? '\u25b4' : '\u25be'));
    if (!isOpen) return el('div', { style: { borderTop: '1px solid var(--border)' } }, top);
    const detail = el('div', { style: { background: 'var(--card-2)', padding: '6px 14px 14px 28px' } }, el('div', { class: 'scroll-x' }, el('div', { style: { minWidth: '1150px' } },
      ...dashpOfficeSortTable(S, k, parts.flatMap(([g, L]) => L.slice(0, 300).map(x => ({ x, statusKey: g.label + ' ' + (x.audit_status || ''),
        o: { amount: cfg.amount ? cfg.amount(x) : null, amountSub: cfg.amountSub ? cfg.amountSub(x) : '', sub: g.label + ' \u00b7 ' + cfg.sub(x), status: cfg.status(x), tone: cfg.tone ? cfg.tone(x) : null, backend: cfg.backend, noFlags: cfg.noFlags } })))))));
    return el('div', { style: { borderTop: '1px solid var(--border)' } }, top, detail);
  };
  return el('div', { class: 'card overflow-hidden' }, el('div', { class: 'scroll-x' }, el('div', { style: { minWidth: Math.max(640, 190 + COLS.length * 92 + (cfg.repStatus ? 150 : 0)) + 'px' } },
    el('div', { style: { display: 'grid', gridTemplateColumns: GRID, gap: '8px', padding: '10px 14px', background: 'var(--card-2)' } }, th('Rep'), ...COLS.map(c => th(c.label, 1)), ...(cfg.repStatus ? [th('Status')] : []), el('div', {})),
    ...(reps.length ? reps.map(block) : [el('div', { class: 'px-3 py-6 text-center', style: { color: 'var(--text-subtle)' } }, cfg.empty || 'Nothing here.')]))));
}
function dashpOfficeAcctTable(S, key, list, opts) {
  const MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
  const dt = (v) => { const d = String(v || '').slice(0, 10); if (d.length < 10) return '\u2014'; const t = new Date(d + 'T00:00:00'); return isNaN(t) ? '\u2014' : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }); };
  const pkg = (x) => { const n = x.crm_subscription || (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, x.service_type_id) : ''); return (n && n !== '\u2014' ? n : (typeof contractTypeLabelForSale === 'function' ? contractTypeLabelForSale(x) : 'Sale')) + (x.contract_months ? ' \u00b7 ' + x.contract_months + ' mo' : ''); };
  const repName = (x) => { const p = (state.allProfiles || []).find(q => q.id === x.rep_id); return p ? (p.full_name || '\u2014') : '\u2014'; };
  const GRID = '84px minmax(120px,1fr) minmax(130px,1.2fr) minmax(130px,1.2fr) 80px 150px minmax(160px,1.3fr)';
  const th = (t) => el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, t);
  const host = el('div', {});
  S.acctQ = S.acctQ || {};
  const draw = () => {
    const q = String(S.acctQ[key] || '').trim().toLowerCase();
    const rows = list.filter(x => !q || (String(x.customer_number || '') + ' ' + (x.customer_name || '') + ' ' + repName(x)).toLowerCase().includes(q))
      .sort((a, b) => String(b.sold_date || '').localeCompare(String(a.sold_date || ''))).slice(0, 300);
    host.replaceChildren(el('div', { class: 'card overflow-hidden' }, el('div', { class: 'scroll-x' }, el('div', { style: { minWidth: '980px' } },
      el('div', { style: { display: 'grid', gridTemplateColumns: GRID, gap: '8px', padding: '10px 14px', background: 'var(--card-2)' } }, th('FR ID'), th('Rep'), th('Customer'), th('Package'), th('Sold'), th('Status'), th('Reason')),
      ...(rows.length ? rows.map(x => el('div', { style: { display: 'grid', gridTemplateColumns: GRID, gap: '8px', padding: '9px 14px', borderTop: '1px solid var(--border)', alignItems: 'center', fontSize: '12px' } },
        el('div', { style: MONO }, String(x.customer_number || '\u2014')),
        el('div', { class: 'font-semibold' }, repName(x)),
        el('button', { class: 'text-left font-semibold', style: { overflowWrap: 'anywhere', color: 'var(--text)' }, title: 'Open the commission breakdown',
          onclick: () => { if (typeof openSaleCommissionCard === 'function') openSaleCommissionCard(x, { isAdmin: true, backend: !!opts.backend }); } }, x.customer_name || '\u2014'),
        el('div', { style: { overflowWrap: 'anywhere' } }, pkg(x)),
        el('div', {}, dt(x.sold_date)),
        el('div', {}, opts.statusCell(x)),
        el('div', { style: { color: 'var(--text-muted)', overflowWrap: 'anywhere' } }, opts.reason(x)))) : [el('div', { class: 'px-3 py-6 text-center', style: { color: 'var(--text-subtle)' } }, q ? 'Nothing matches.' : opts.empty)]),
      list.length > 300 ? el('div', { class: 'px-3 py-2 text-[11px]', style: { color: 'var(--text-subtle)' } }, 'Showing the 300 most recent of ' + fmt.int(list.length) + ' \u2014 search to narrow.') : null))));
  };
  draw();
  return el('div', { class: 'flex flex-col gap-2' },
    el('input', { type: 'search', placeholder: 'Search ID, customer or rep', value: S.acctQ[key] || '', class: 'rounded-lg border px-2.5 py-1 text-[11px]', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', width: '260px' },
      oninput: (e) => { S.acctQ[key] = e.target.value; draw(); } }), host);
}
const DASHP_REASON = { pending: 'Waiting on a paid initial of $39+', nsf: 'Card declined (NSF)', re_audit: 'Sent back for re-audit', not_payable: 'Priced below loyalty or no signed contract', cancelled: 'Cancelled', reschedule: 'Parked for reschedule' };

// Backend accounts decided (locked or charged back) before this run's cut-off — the same set the Backend tab shows as "this run".
function dashpOfficeBackendDecided() {
  const today = new Date();
  const monthly = typeof backendIsMonthly === 'function' && typeof BACKEND_MONTHLY_FIRST_RUN !== 'undefined' && today.toISOString().slice(0, 10) >= BACKEND_MONTHLY_FIRST_RUN;
  const bm = monthly ? backendRunMonth(today) : null;
  const activeIds = new Set((state.allProfiles || []).filter(dashpOfficeIsRep).map(p => p.id));
  return (state.allSales || []).filter(x => x.rep_id && activeIds.has(x.rep_id) && (x.queue_type || 'office') === 'office' && dashpOfficeInFeed(x)
    && !(typeof isNonCommSale === 'function' && isNonCommSale(x)) && x.audit_status !== 'pending' && !!x.payroll_processed_at && !x.backend_payroll_processed_at
    && (x.lock_status === 'lock' || x.lock_status === 'chargeback') && (!monthly || String(x.audit_2_at || '').slice(0, 10) < bm.end));
}
// One payroll run for whatever is ticked (per Isaac, Dec 17 2026): ticked upfront reps and ticked backend reps go through the SAME
// review screen (openPayrollRun with includeBackend) so they are confirmed and processed together. Only upfront ticked keeps the
// existing direct processPayroll path; only backend ticked is the backend-only run.
function dashpOfficeRunTicked(S, upfrontSales, period) {
  const bk = S.bkAppr || {};
  const backend = dashpOfficeBackendDecided().filter(x => bk[x.rep_id]);
  S.prAppr = {}; S.bkAppr = {};
  if (backend.length) { openPayrollRun(upfrontSales || [], { backend, includeBackend: true }); return; }
  if ((upfrontSales || []).length) processPayroll(upfrontSales, period);
}

// The pay run (per Isaac, Dec 17 2026: "lets do revhawk style"): the current period as a run, not a summary. One row per rep
// that expands to the accounts behind the number (FieldRoutes IDs only), a tick to approve each rep, Approve all, and Run
// payroll at the top right that pays only the approved reps. Run payroll is the SAME processPayroll the live stub's button
// calls (confirm, flags the sales paid, snapshots the run into pay_runs, Slacks the stubs) — no rate, rule or amount here
// is new; reps with no app account stay held, exactly as before.
function dashpOfficePayRun(S, rows, period, label, open, isCurrent) {
  S.prAppr = S.prAppr || {}; S.prOpen = S.prOpen || {};
  const m2 = (v) => (Number(v) < 0 ? '\u2212$' : '$') + Math.abs(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
  const _heldBy = {}; (isCurrent ? dashpOfficeBuckets().held : []).forEach(x => { (_heldBy[x.rep_id] = _heldBy[x.rep_id] || []).push(x); });
  // Upfront only lists what is eligible (per Isaac, Dec 31 2026): pending accounts moved to their own Pending tab.
  const list = rows.filter(r => (isCurrent ? r.stubN > 0 : r.has)).sort((a, b) => (b.total || 0) - (a.total || 0));
  const payable = (r) => !!isCurrent && !r.prof._unlinked && r.stubN > 0;
  const approved = list.filter(r => payable(r) && S.prAppr[r.prof.id]);
  const approvedTotal = approved.reduce((a, r) => a + (r.total || 0), 0);
  const nBkTicked = Object.keys(S.bkAppr || {}).filter(k => S.bkAppr[k]).length;   // reps ticked on the Pending backend tab ride along in this run
  const nClean = list.filter(payable).length;
  const chip = (txt, bg, fg) => el('span', { class: 'font-semibold whitespace-nowrap', style: { display: 'inline-block', borderRadius: '999px', padding: '3px 9px', fontSize: '11px', background: bg, color: fg } }, txt);
  const GRID = '34px minmax(150px,1.5fr) repeat(4, minmax(76px,1fr)) 1.1fr 28px';
  const cellR = (t, extra) => el('div', { class: 'tabular-nums text-right', style: Object.assign({}, MONO, extra || {}) }, t);
  const run = () => {
    const sales = approved.flatMap(r => r.readySales || []);
    if (!sales.length && !nBkTicked) return;
    dashpOfficeRunTicked(S, sales, period);
  };
  const btn = (txt, fn, primary, off) => el('button', { class: 'font-semibold', disabled: !!off, onclick: off ? null : fn,
    style: { borderRadius: '0', padding: '9px 16px', fontSize: '13px', border: primary ? '0' : '1px solid var(--border-2)', background: primary ? 'var(--accent)' : 'var(--card)', color: primary ? '#1D1D1B' : 'var(--text)', opacity: off ? '.45' : '1', cursor: off ? 'default' : 'pointer' } }, txt);
  const head = el('div', { class: 'flex items-center gap-3 flex-wrap' },
    el('div', { class: 'flex-1', style: { minWidth: '200px' } },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, 'Upfront pay run'),
      el('div', { class: 'font-black', style: { fontSize: '22px' } }, label)),
    ...(!isCurrent ? [el('div', { class: 'text-right' },
        el('div', { class: 'text-[10px] uppercase tracking-widest', style: { color: 'var(--text-subtle)' } }, 'Paid in this run'),
        el('div', { class: 'font-black tabular-nums', style: Object.assign({ fontSize: '20px' }, MONO) }, m2(list.reduce((a, r) => a + (r.total || 0), 0)))),
      chip('Paid', '#E3EBDF', '#2E4A2B')] : [
    el('div', { class: 'text-right' },
      el('div', { class: 'text-[10px] uppercase tracking-widest', style: { color: 'var(--text-subtle)' } }, 'Approved to pay'),
      el('div', { class: 'font-black tabular-nums', style: Object.assign({ fontSize: '20px' }, MONO) }, m2(approvedTotal))),
    btn(approved.length === nClean && nClean ? 'Clear approvals' : 'Approve all (' + nClean + ')', () => {
      if (approved.length === nClean) S.prAppr = {}; else list.filter(payable).forEach(r => { S.prAppr[r.prof.id] = true; });
      mountApp(); }, false, !nClean),
    btn('Run payroll \u00b7 ' + approved.length + ' rep' + (approved.length === 1 ? '' : 's') + (nBkTicked ? ' + ' + nBkTicked + ' backend' : ''), run, true, !approved.length && !nBkTicked)]));
  const th = (t, right, pr) => el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold ' + (right ? 'text-right' : ''), style: { color: 'var(--text-subtle)', paddingRight: pr || '0' } }, t);
  const repRow = (r) => {
    const id = r.prof.id, can = payable(r), on = can && !!S.prAppr[id], isOpen = !!S.prOpen[id];
    const lines = r.lines || [];
    // Pending backend (per Isaac, Dec 17 2026): the backend these accounts would pay if every one becomes commissionable — what moves to the Pending backend tab once this payroll runs.
    const pendBk = (r.readySales || []).reduce((a, x) => a + (typeof getBackendAmount === 'function' ? (Number(getBackendAmount(x)) || 0) : 0), 0);
    const box = el('button', { 'aria-label': 'Approve ' + r.name, disabled: !can, onclick: (e) => { e.stopPropagation(); if (can) { S.prAppr[id] = !S.prAppr[id]; mountApp(); } },
      style: { width: '22px', height: '22px', borderRadius: '6px', border: '2px solid ' + (can ? (on ? 'var(--accent)' : 'var(--text-subtle)') : 'var(--border)'), background: on ? 'var(--accent)' : 'transparent', color: '#1D1D1B', fontSize: '13px', lineHeight: '1', padding: '0', cursor: can ? 'pointer' : 'default' } }, on ? '\u2713' : '');
    const status = r.prof._unlinked ? chip('No app account \u00b7 held', '#FBDCCF', '#7A2E12')
      : !isCurrent ? chip(r.stubN ? 'Paid' : 'Nothing paid', r.stubN ? '#E3EBDF' : 'var(--card-2)', r.stubN ? '#2E4A2B' : 'var(--text-muted)')
      : !r.stubN ? chip('Nothing ready', 'var(--card-2)', 'var(--text-muted)')
      : on ? chip('Approved', '#E3EBDF', '#2E4A2B')
      : (_heldBy[id] || []).length ? chip((_heldBy[id] || []).length + ' in Pending need audit', '#FBDCCF', '#7A2E12')   // not Ready until every manual-audit account is changed (per Isaac, Dec 17 2026)
      : chip('Ready', 'var(--card-2)', 'var(--text)');
    const top = el('div', { class: 'cursor-pointer', onclick: () => { S.prOpen[id] = !isOpen; mountApp(); },
      style: { display: 'grid', gridTemplateColumns: GRID, gap: '8px', alignItems: 'center', padding: '11px 14px', background: on ? 'rgba(95,108,91,.10)' : 'transparent' } },
      box,
      el('div', {}, el('div', { class: 'font-semibold' }, r.name), el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, r.prof._unlinked ? (r.prof._seller ? 'FieldRoutes #' + r.prof._seller : 'No seller in FieldRoutes') : (r.prof.rep_type === 'loyalty_rep' ? 'Loyalty' : 'Inside Sales'))),
      cellR(fmt.int(r.stubN)),
      cellR(r.revenue ? m2(r.revenue) : '\u2014'),
      cellR(m2(r.total), { fontWeight: '700' }),
      cellR(pendBk ? m2(pendBk) : '\u2014', { color: 'var(--text-muted)' }),
      el('div', {}, status),
      el('div', { class: 'text-right', style: { color: 'var(--text-muted)' } }, isOpen ? '\u25b4' : '\u25be'));
    if (!isOpen) return el('div', { style: { borderTop: '1px solid var(--border)' } }, top);
    const byId = new Map((r.readySales || []).map(x => [x.id, x]));
    const dt = (v) => { const d = String(v || '').slice(0, 10); if (d.length < 10) return '\u2014'; const t = new Date(d + 'T00:00:00'); return isNaN(t) ? '\u2014' : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
    const pkg = (x) => (x && (x.crm_subscription || (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, x.service_type_id) : ''))) || '\u2014';
    const addons = (x) => (x && Array.isArray(x.commission_split) ? x.commission_split.filter(c => c && c.kind === 'addon') : []).map(c => String(c.name || 'Add-on') + (typeof addonLineIsPlan === 'function' && !addonLineIsPlan(c, x) ? ' (upsell)' : ''));
    // Grouped by check, two lines per account (per Isaac, Dec 17 2026: "D's look, F's grouping"): problems first, each group with its count and subtotal.
    const oneTime = (x) => !!x && typeof _indIsOneTimeSale === 'function' && _indIsOneTimeSale(x);
    const groupOf = (l, x) => (!(Number(l.amount) > 0) ? 'fix' : l.status === 'below_minimums' ? 'below' : l.renewal ? 'renewal' : oneTime(x) ? 'onetime' : 'comm');
    const G = [['fix', 'Needs a fix', '#FBDCCF', '#7A2E12', 'Commission is $0 \u00b7 check the add-ons and who they are credited to'], ['below', 'Below minimums', '#F4EBC2', '#5C4A00', 'half upfront \u00b7 backend pays in full'],
      ['comm', 'Commissionable', '#E3EBDF', '#2E4A2B', ''], ['renewal', 'Renewals', '#E3EBDF', '#2E4A2B', 'flat rate'], ['onetime', 'One-time', 'var(--card)', 'var(--text)', 'half rate \u00b7 no backend']];
    const buckets = {}; lines.forEach(l => { const x = byId.get(l.sale_id), k = groupOf(l, x); (buckets[k] = buckets[k] || []).push({ l, x }); });
    // One line per account (per Isaac, Dec 17 2026, "option B"): Cust ID, Package, Contract length, Source, Initial, Monthly, ACV, Sold, Service, Status,
    // with a thin line between each column. IDs only, no customer names. Cust ID opens the commission breakdown.
    const oneLine = (x, l, why) => dashpOfficeOneLine(x, { l, amount: l && l.amount != null ? l.amount : null, why, status: dashpOfficeNsfNotReal(x) ? chip('Pending \u00b7 no overdue invoice', '#EFEBDA', '#323230') : (typeof statusSelect === 'function' && x ? statusSelect(x.id) : null) });
    // One flat sortable table (per Isaac, Dec 31 2026), not split into groups; the group is what the Status column sorts by.
    const gLabel = Object.fromEntries(G.map(g => [g[0], g[1]]));
    const items = G.flatMap(g => (buckets[g[0]] || []).map(({ l, x }) => ({ x, statusKey: gLabel[g[0]] + ' ' + ((x && x.audit_status) || ''),
      o: { l, amount: l && l.amount != null ? l.amount : null, why: gLabel[g[0]] + (g[4] ? ' \u00b7 ' + g[4] : ''), status: dashpOfficeNsfNotReal(x) ? chip('Pending \u00b7 no overdue invoice', '#EFEBDA', '#323230') : (typeof statusSelect === 'function' && x ? statusSelect(x.id) : null) } })));
    const sections = items.length ? dashpOfficeSortTable(S, 'up:' + id, items) : [];
    const detail = el('div', { style: { background: 'var(--card-2)', padding: '6px 14px 14px 48px' } },
      el('div', { class: 'scroll-x' }, el('div', { style: { minWidth: '1150px' } },
        ...(sections.length ? sections : [el('div', { class: 'text-[11px] py-2', style: { color: 'var(--text-subtle)' } }, 'No accounts ready in this run.')]))),
      );   // no "Open full pay stub" link (per Isaac, Dec 17 2026): everything is in the expanded rep
    return el('div', { style: { borderTop: '1px solid var(--border)' } }, top, detail);
  };
  const B = dashpOfficeBuckets(), view = (['held', 'notstarted'].includes(S.prView) ? 'ready' : S.prView) || 'ready';
  // Two flows (per Isaac, Dec 31 2026): paid = Pending -> Upfront -> Pending backend -> Sales history or Chargebacks; never paid = Pending -> Archived
  // (and back to Pending if it recovers). The paid flow reads left to right, Archived sits at the end.
  const viewTabs = dashpTabs([['pending', 'Pending ' + B.pending.length], ['ready', 'Upfront ' + list.filter(payable).length],
    ['pendingbackend', 'Pending backend ' + B.pendingBackend.length], ['history', 'Sales history ' + B.history.length], ['chargebacks', 'Chargebacks ' + B.chargebacksSettled.length], ['archived', 'Archived ' + B.archived.length]], view, (v) => { S.prView = v; mountApp(); }, true);
  const tabsRow = el('div', { class: 'flex items-center gap-3 flex-wrap' }, viewTabs, dashpOfficeSoldControl(S));
  if (view === 'pendingbackend') return el('div', { class: 'flex flex-col gap-3' }, head, tabsRow, dashpOfficeBackend(S));
  if (view !== 'ready') {
    const lockCell = (x) => (typeof lockStatusSelect === 'function' ? lockStatusSelect(x.id) : (x.lock_status || ''));
    const stCell = (x) => (dashpOfficeCancelledBeforeService(x) ? chip('Initial cancelled', '#FBDCCF', '#7A2E12') : dashpOfficeNsfNotReal(x) ? chip('Pending \u00b7 no overdue invoice', '#EFEBDA', '#323230') : (typeof statusSelect === 'function' ? statusSelect(x.id) : (x.audit_status || '')));
    const dd = (v) => String(v || '').slice(0, 10) || '\u2014';
    const sold = (x) => 'sold ' + dd(x.sold_date);
    const ba = (x) => (typeof getBackendAmount === 'function' ? Number(getBackendAmount(x)) || 0 : 0);
    const cbOf = (x) => (typeof backendFigures === 'function' && x.rep_id ? -(Number(backendFigures(x.rep_id, [x]).chargebacks) || 0) : 0);
    const GR = (label, bg, fg, note, test) => ({ label, bg, fg, note, test });
    const _heldSet = new Set(B.held), _estCache = new Map();
    const _per = isCurrent ? period : null;
    // Pending pay per account: the same estimate the old Pending pay column used (the account's upfront as if it were serviced today).
    const estUp = (x) => { if (!_per || typeof payrollRunStub !== 'function' || !x.rep_id) return 0; if (!_estCache.has(x.id)) { let v = 0; try { v = Number(payrollRunStub(x.rep_id, [Object.assign({}, x, { audit_status: 'serviced' })], _per).salesPay) || 0; } catch (e) { v = 0; } _estCache.set(x.id, v); } return _estCache.get(x.id); };
    const dateShort = (v) => { const d = String(v || '').slice(0, 10); if (d.length < 10) return '\u2014'; const t = new Date(d + 'T00:00:00'); return isNaN(t) ? '\u2014' : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
    const heldWhyP = (x) => (dashpOfficeNeedsAuditFlag(x) ? 'Commissionable, waiting on the audit flag in FieldRoutes' : x.audit_status === 'pending' ? 'Serviced, waiting on a paid initial of $39+' : (DASHP_REASON[x.audit_status] || x.audit_status || ''));
    const CFG = {
      pending: { colLabel: 'Pending pay', groupCols: true, empty: 'Nothing pending.', status: stCell, amount: estUp, amountSub: () => 'est. upfront',
        repStatus: (r, chip) => { const n = r.L.filter(x => _heldSet.has(x)).length; return n ? chip('Needs audit \u00b7 ' + n, '#FBDCCF', '#7A2E12') : chip('Waiting on service', '#EFEBDA', '#323230'); },
        sub: (x) => (_heldSet.has(x) ? heldWhyP(x) : 'Waiting on the first service') + ' \u00b7 sold ' + dateShort(x.sold_date),
        groups: [GR('Needs audit', '#FBDCCF', '#7A2E12', 'not paid until fixed \u2014 change the status when it is sorted', (x) => _heldSet.has(x)),
          GR('Waiting on initial service', '#EFEBDA', '#323230', 'sold, first service not done yet \u2014 moves to Upfront once serviced and paid', (x) => !_heldSet.has(x))] },
      archived: { colLabel: '', groupCols: true, empty: 'Nothing archived.', status: stCell, sub: (x) => (x.audit_status === 'pending' ? 'Sold, service not started yet' : (DASHP_REASON[x.audit_status] || x.audit_status || '')) + ' \u00b7 ' + sold(x),
        groups: [GR('Not payable', '#FBDCCF', '#7A2E12', 'priced below loyalty or no signed contract \u2014 no upfront, no backend', (x) => x.audit_status === 'not_payable'),
          GR('Cancelled', '#FBDCCF', '#7A2E12', 'includes accounts whose initial appointment was cancelled', (x) => x.audit_status === 'cancelled' || dashpOfficeCancelledBeforeService(x)), GR('Parked for reschedule', '#F4EBC2', '#5C4A00', '', (x) => x.audit_status === 'reschedule')] },
      chargebacks: { colLabel: 'Upfront to take back', groupCols: true, empty: 'No chargebacks.', repStatus: (r, chip) => chip('Taken back', '#E3EBDF', '#2E4A2B'), status: lockCell, amount: cbOf, amountSub: () => 'est. upfront', backend: true, tone: () => '#7A2E12',
        sub: (x) => 'Cancelled before locking \u00b7 taken back ' + dd(x.backend_payroll_processed_at) + ' \u00b7 ' + sold(x) + ' \u00b7 ' + (Number(x.crm_paid_invoices) || 0) + ' of ' + (typeof backendLockInvoicesFor === 'function' ? backendLockInvoicesFor(x) : 4) + ' paid invoices',
        noFlags: true, groups: [GR('Taken back', '#FBDCCF', '#7A2E12', 'settled in a past backend run', () => true)] },
      history: { colLabel: 'Backend paid', empty: 'No locked accounts have been paid yet.', repStatus: (r, chip) => chip('Paid', '#E3EBDF', '#2E4A2B'), status: (x) => lockStatusChipOf(x), amount: ba, amountSub: () => 'backend', backend: true, noFlags: true,
        sub: (x) => 'Locked \u00b7 backend paid ' + dd(x.backend_payroll_processed_at) + ' \u00b7 ' + sold(x),
        groups: [...new Set(B.history.map(x => dd(x.backend_payroll_processed_at).slice(0, 7)))].sort().reverse().map(mo => GR('Paid ' + (mo.length === 7 ? new Date(mo + '-15T00:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : mo), '#E3EBDF', '#2E4A2B', '', (x) => dd(x.backend_payroll_processed_at).slice(0, 7) === mo)) } };
    const lockStatusChipOf = (x) => (typeof lockStatusChip === 'function' ? lockStatusChip('lock') : 'Locked');
    const LIST = { pending: B.pending, archived: B.archived, chargebacks: B.chargebacksSettled, history: B.history }[view] || [];
    return el('div', { class: 'flex flex-col gap-3' }, head, tabsRow, dashpOfficeRepList(S, 'pr-' + view, LIST.filter(dashpOfficeSoldTest(S)), CFG[view] || CFG.archived));
  }
  return el('div', { class: 'flex flex-col gap-3' }, head, tabsRow,
    el('div', { class: 'card overflow-hidden' }, el('div', { class: 'scroll-x' }, el('div', { style: { minWidth: '820px' } },
      el('div', { style: { display: 'grid', gridTemplateColumns: GRID, gap: '8px', padding: '10px 14px', background: 'var(--card-2)' } },
        el('div', {}), th('Rep'), th(isCurrent ? 'Eligible accounts' : 'Paid accounts', 1), th(isCurrent ? 'Eligible revenue' : 'Paid revenue', 1), th('Sales pay', 1), th('Backend pay', 1), th('Status'), el('div', {})),
      ...(list.length ? list.map(repRow) : [el('div', { class: 'px-3 py-6 text-center', style: { color: 'var(--text-subtle)' } }, 'No office staff pay for ' + label + ' yet.')])))));
}

// Office Staff, Pay run and Backend are three tabs in the Commissions bar (per Isaac, Dec 17 2026). Pay run is the current period as a run;
// Office Staff stays the rep summary for any period.
function dashpOfficeList(S) { return dashpOfficeListRun(S); }

// The Backend (per Isaac, Dec 17 2026): from Jan 1 it is monthly — the accounts that locked (4 paid invoices; 2 for renewals
// and pay-per-service) pay, and cancelled ones charge back, on the first run of the next month. This view READS the same
// lock_status the sync sets and the same engine figures (backendFigures / getBackendAmount) the payroll run uses, and "Run
// backend payroll" opens the existing payroll run screen (review, then confirm) with just the decided accounts. Nothing here
// decides a lock or changes an amount. Chargebacks only ever settle here, never in the upfront pay run.
function dashpOfficeBackend(S) {
  S.bkOpen = S.bkOpen || {}; S.bkAppr = S.bkAppr || {};
  const today = new Date();
  const m2 = (v) => (Number(v) < 0 ? '\u2212$' : '$') + Math.abs(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const MONO = { fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace" };
  const lockOf = (x) => x.lock_status || 'pending';
  const monthly = typeof backendIsMonthly === 'function' && typeof BACKEND_MONTHLY_FIRST_RUN !== 'undefined' && today.toISOString().slice(0, 10) >= BACKEND_MONTHLY_FIRST_RUN;
  const bm = monthly ? backendRunMonth(today) : null;
  const decidedByNow = (x) => !monthly || String(x.audit_2_at || '').slice(0, 10) < bm.end;
  const _activeIds = new Set((state.allProfiles || []).filter(dashpOfficeIsRep).map(p => p.id));
  const all = (state.allSales || []).filter(x => x.rep_id && _activeIds.has(x.rep_id) && (x.queue_type || 'office') === 'office' && dashpOfficeInFeed(x)
    && !(typeof isNonCommSale === 'function' && isNonCommSale(x)) && x.audit_status !== 'pending' && !!x.payroll_processed_at && !x.backend_payroll_processed_at);
  const decided = all.filter(x => lockOf(x) === 'lock' || lockOf(x) === 'chargeback');
  const thisRun = decided.filter(decidedByNow), nextRun = decided.filter(x => !decidedByNow(x));
  const building = all.filter(x => lockOf(x) === 'pending').filter(dashpOfficeSoldTest(S));
  const bal = (x) => Number(x.crm_balance) || 0;
  const byRep = new Map();
  const slot = (id) => { if (!byRep.has(id)) byRep.set(id, { id, run: [], next: [], build: [] }); return byRep.get(id); };
  thisRun.forEach(x => slot(x.rep_id).run.push(x)); nextRun.forEach(x => slot(x.rep_id).next.push(x)); building.forEach(x => slot(x.rep_id).build.push(x));
  const amt = (x) => (typeof getBackendAmount === 'function' ? getBackendAmount(x) : 0);
  // An add-on sold on its own (an 'upsell' row tied to an add_on record) has no backend: it is paid upfront and only has to
  // stay on the account (per Isaac, Dec 17 2026). Recurring accounts carry the backend amount. Add-ons stay in the lists the
  // run stamps from, so nothing about what the run clears changes; they are only shown apart here.
  const isAdd = (x) => x.sale_kind === 'upsell' && x.add_on_id != null;
  const reps = [...byRep.values()].map(g => {
    const prof = (state.allProfiles || []).find(p => p.id === g.id) || {};
    const f = typeof backendFigures === 'function' ? backendFigures(g.id, g.run) : { pending: 0, chargebacks: 0, closeBonus: 0 };
    const buildAmt = g.build.reduce((a, x) => a + amt(x), 0), stuck = g.build.filter(x => !isAdd(x) && bal(x) > 0);
    return Object.assign(g, { name: prof.full_name || '\u2014', team: prof.rep_type === 'loyalty_rep' ? 'Loyalty' : 'Inside Sales', pays: Number(f.pending) || 0, cb: Number(f.chargebacks) || 0, bonus: Number(f.closeBonus) || 0,
      nLock: g.run.filter(x => !isAdd(x) && lockOf(x) === 'lock').length, nCb: g.run.filter(x => !isAdd(x) && lockOf(x) === 'chargeback').length, buildAmt, stuckN: stuck.length,
      adds: [...g.run, ...g.next, ...g.build].filter(isAdd), nRec: g.run.filter(x => !isAdd(x)).length, nBuildRec: g.build.filter(x => !isAdd(x)).length });
  }).filter(r => r.run.length || r.next.length || r.build.length).sort((a, b) => (b.pays + b.buildAmt) - (a.pays + a.buildAmt));
  const sum = (k) => reps.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const nStuck = sum('stuckN');
  const chip = (txt, bg, fg) => el('span', { class: 'font-semibold whitespace-nowrap', style: { display: 'inline-block', borderRadius: '999px', padding: '3px 9px', fontSize: '11px', background: bg, color: fg } }, txt);
  const th = (t, right) => el('div', { class: 'text-[9px] uppercase tracking-widest font-semibold ' + (right ? 'text-right' : ''), style: { color: 'var(--text-subtle)' } }, t);
  const cellR = (t, extra) => el('div', { class: 'tabular-nums text-right', style: Object.assign({}, MONO, extra || {}) }, t);
  const dt = (v) => { const d = String(v || '').slice(0, 10); if (d.length < 10) return '\u2014'; const t = new Date(d + 'T00:00:00'); return isNaN(t) ? '\u2014' : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  const pkg = (x) => { const n = x.crm_subscription || (typeof nameFromId === 'function' ? nameFromId(state.serviceTypes, x.service_type_id) : ''); return (n && n !== '\u2014' ? n : (typeof contractTypeLabelForSale === 'function' ? contractTypeLabelForSale(x) : 'Sale')); };
  const need = (x) => (typeof backendLockInvoicesFor === 'function' ? backendLockInvoicesFor(x) : 4);
  const tickable = (r) => r.run.length > 0;
  const ticked = reps.filter(r => tickable(r) && S.bkAppr[r.id]);
  const nTickable = reps.filter(tickable).length;
  const tickedSales = ticked.flatMap(r => r.run);
  const upIds = Object.keys(S.prAppr || {}).filter(k => S.prAppr[k]);   // upfront reps ticked on the Upfront tab ride along
  const canRun = tickedSales.length > 0;
  const curPeriod = () => { const yr = today.getFullYear(); return getPayPeriods(yr).find(q => q.id === currentPayPeriodId(yr)) || getPayPeriods(yr)[0]; };
  const upfrontTicked = () => (state.allProfiles || []).filter(pp => upIds.includes(pp.id)).flatMap(pp => { try { return dashpOfficeFigures(pp, today.getFullYear(), curPeriod(), true).readySales || []; } catch (e) { return []; } });
  const runBtn = el('button', { class: 'font-semibold', disabled: !canRun, onclick: canRun ? () => dashpOfficeRunTicked(S, upfrontTicked(), curPeriod()) : null,
    style: { borderRadius: '0', padding: '9px 16px', fontSize: '13px', border: '0', background: 'var(--accent)', color: '#1D1D1B', opacity: canRun ? '1' : '.45', cursor: canRun ? 'pointer' : 'default' } }, 'Run backend payroll \u00b7 ' + fmt.int(ticked.length) + ' rep' + (ticked.length === 1 ? '' : 's') + (upIds.length ? ' + ' + upIds.length + ' upfront' : ''));
  const head = el('div', { class: 'flex items-center gap-3 flex-wrap' },
    el('div', { class: 'flex-1', style: { minWidth: '200px' } },
      el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold', style: { color: 'var(--text-subtle)' } }, monthly ? 'Backend \u00b7 monthly' : 'Backend \u00b7 quarterly until Jan 1 2027'),
      el('div', { class: 'font-black', style: { fontSize: '22px' } }, monthly ? bm.label + ' run' : 'Decided accounts waiting on the run'),
      nextRun.length ? el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, fmt.int(nextRun.length) + ' locked this month wait for next month') : null),
    el('button', { class: 'font-semibold', disabled: !nTickable, onclick: nTickable ? () => { if (ticked.length === nTickable) S.bkAppr = {}; else reps.filter(tickable).forEach(r => { S.bkAppr[r.id] = true; }); mountApp(); } : null,
      style: { borderRadius: '0', padding: '9px 16px', fontSize: '13px', border: '1px solid var(--border-2)', background: 'var(--card)', color: 'var(--text)', opacity: nTickable ? '1' : '.45', cursor: nTickable ? 'pointer' : 'default' } }, ticked.length === nTickable && nTickable ? 'Clear approvals' : 'Approve all (' + nTickable + ')'),
    runBtn);
  const tile = (label, value, sub, color) => el('div', { class: 'card', style: { padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '4px', minWidth: '0' } },
    el('span', { class: 'uppercase', style: Object.assign({ fontSize: '10px', letterSpacing: '.14em', color: 'var(--text-muted)' }, MONO) }, label),
    el('span', { class: 'tabular-nums', style: Object.assign({ fontSize: '24px', lineHeight: '1', color: color || 'var(--text)' }, MONO) }, value),
    el('span', { style: { fontSize: '12px', color: 'var(--text-muted)' } }, sub));
  const tiles = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' } },
    tile('Pays this run', m2(sum('pays')), fmt.int(reps.reduce((a, r) => a + r.nLock, 0)) + ' locked \u00b7 incl. ' + m2(sum('bonus')) + ' close-rate bonus'),
    tile('Chargebacks (est.)', m2(-sum('cb')), fmt.int(reps.reduce((a, r) => a + r.nCb, 0)) + ' cancelled before locking', sum('cb') ? '#9A3A15' : null),
    tile('Building toward lock', m2(sum('buildAmt')), fmt.int(building.filter(x => !isAdd(x)).length) + ' recurring accounts still earning paid invoices' + (building.some(isAdd) ? ' \u00b7 ' + fmt.int(building.filter(isAdd).length) + ' add-ons staying active' : '')),
    tile('With a balance', fmt.int(nStuck), 'building accounts with an open balance', nStuck ? '#9A3A15' : null));
  const GRID = '34px minmax(150px,1.5fr) 1fr 1fr 1fr 1fr 1.1fr 28px';
  const AG = '84px minmax(130px,1.2fr) minmax(120px,1.1fr) 62px 90px 90px minmax(150px,1fr) 130px';
  const acctRow = (x, kind) => {
    const n = Number(x.crm_paid_invoices) || 0, nd = need(x), b = bal(x);
    let a = 0, st = null;
    if (kind === 'lock') { a = amt(x); st = chip(a > 0 ? 'Locked \u00b7 pays' : 'Locked \u00b7 no backend', '#E3EBDF', '#2E4A2B'); }
    else if (kind === 'cb') { a = typeof backendFigures === 'function' ? -(Number(backendFigures(x.rep_id, [x]).chargebacks) || 0) : 0; st = chip('Chargeback \u00b7 upfront taken back', '#FBDCCF', '#7A2E12'); }
    else if (kind === 'next') { a = lockOf(x) === 'lock' ? amt(x) : 0; st = chip('Locked this month \u00b7 next run', 'var(--card)', 'var(--text-muted)'); }
    else { a = amt(x); st = b > 0 ? chip('Open balance ' + m2(b), '#FBDCCF', '#7A2E12') : chip(Math.max(0, nd - n) + ' more paid invoice' + (nd - n === 1 ? '' : 's'), 'var(--card)', 'var(--text)'); }
    return el('div', { style: { display: 'grid', gridTemplateColumns: AG, gap: '8px', padding: '7px 0', borderTop: '1px solid var(--border)', alignItems: 'center', fontSize: '12px' } },
      el('div', { style: MONO }, String(x.customer_number || x.crm_customer_id || '\u2014')),
      el('div', { style: { fontWeight: '600', overflowWrap: 'anywhere' } }, x.customer_name || '\u2014'),
      el('div', { style: { overflowWrap: 'anywhere' } }, pkg(x) + (x.contract_months ? ' \u00b7 ' + x.contract_months + ' mo' : '')),
      el('div', {}, dt(x.sold_date)),
      cellR(n + ' / ' + nd), cellR(m2(a), { fontWeight: '600', color: a < 0 ? '#9A3A15' : 'var(--text)' }), el('div', {}, st),
      el('div', {}, typeof lockStatusSelect === 'function' ? lockStatusSelect(x.id) : null));
  };
  const repBlock = (r) => {
    const isOpen = !!S.bkOpen[r.id];
    const can = tickable(r), on = can && !!S.bkAppr[r.id];
    const box = el('button', { 'aria-label': 'Approve ' + r.name, disabled: !can, onclick: (e) => { e.stopPropagation(); if (can) { S.bkAppr[r.id] = !S.bkAppr[r.id]; mountApp(); } },
      style: { width: '22px', height: '22px', borderRadius: '6px', border: '2px solid ' + (can ? (on ? 'var(--accent)' : 'var(--text-subtle)') : 'var(--border)'), background: on ? 'var(--accent)' : 'transparent', color: '#1D1D1B', fontSize: '13px', lineHeight: '1', padding: '0', cursor: can ? 'pointer' : 'default' } }, on ? '\u2713' : '');
    const top = el('div', { class: 'cursor-pointer', onclick: () => { S.bkOpen[r.id] = !isOpen; mountApp(); }, style: { display: 'grid', gridTemplateColumns: GRID, gap: '8px', alignItems: 'center', padding: '11px 14px', background: on ? 'rgba(95,108,91,.10)' : 'transparent' } },
      box,
      el('div', {}, el('div', { class: 'font-semibold' }, r.name), el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, r.team + (r.adds.length ? ' \u00b7 ' + r.adds.length + ' add-on' + (r.adds.length === 1 ? '' : 's') : ''))),
      cellR(m2(r.pays), { fontWeight: '700' }), cellR(r.cb ? m2(-r.cb) : '\u2014', { color: r.cb ? '#9A3A15' : 'var(--text-subtle)' }),
      cellR(m2(r.buildAmt), { color: 'var(--text-muted)' }), cellR(fmt.int(r.nBuildRec), { color: 'var(--text-muted)' }),
      el('div', {}, r.stuckN ? chip(r.stuckN + ' with a balance', '#FBDCCF', '#7A2E12') : r.nRec ? chip(r.nRec + ' in this run', '#E3EBDF', '#2E4A2B') : chip('Nothing decided', 'var(--card-2)', 'var(--text-muted)')),
      el('div', { class: 'text-right', style: { color: 'var(--text-muted)' } }, isOpen ? '\u25b4' : '\u25be'));
    if (!isOpen) return el('div', { style: { borderTop: '1px solid var(--border)' } }, top);
    // Same two-line pattern as the Upfront tab (per Isaac, Dec 17 2026); the building accounts are grouped by how close they are, since this tab is for watching them lock or charge back.
    const lockSel = (x) => (typeof lockStatusSelect === 'function' ? lockStatusSelect(x.id) : null);
    const inv = (x) => (Number(x.crm_paid_invoices) || 0), left = (x) => Math.max(0, need(x) - inv(x));
    const soldOn = (x) => 'sold ' + (String(x.sold_date || '').slice(0, 10) || '\u2014');
    const runLock = r.run.filter(x => !isAdd(x) && lockOf(x) === 'lock'), runCb = r.run.filter(x => !isAdd(x) && lockOf(x) !== 'lock');
    const sortB = (L) => L.slice().sort((a, b) => left(a) - left(b));
    const bRec = r.build.filter(x => !isAdd(x)), bBal = bRec.filter(x => bal(x) > 0), bNear = sortB(bRec.filter(x => !(bal(x) > 0) && left(x) <= 1)), bRest = sortB(bRec.filter(x => !(bal(x) > 0) && left(x) > 1));
    const addState = (x) => { const ao = typeof addOnOfSale === 'function' ? addOnOfSale(x) : null; return ao && typeof addOnDropped === 'function' && addOnDropped(ao) ? 'dropped' : 'on'; };
    const blocks = [
      [runLock, 'Locked \u00b7 in this run', '#E3EBDF', '#2E4A2B', 'pays in the monthly run', (x) => ({ amount: amt(x), amountSub: 'backend', sub: inv(x) + ' of ' + need(x) + ' paid invoices \u00b7 ' + soldOn(x) })],
      [runCb, 'Chargebacks \u00b7 in this run', '#FBDCCF', '#7A2E12', 'upfront taken back', (x) => ({ amount: typeof backendFigures === 'function' ? -(Number(backendFigures(x.rep_id, [x]).chargebacks) || 0) : 0, amountSub: 'upfront', tone: '#7A2E12', sub: 'Cancelled before locking \u00b7 ' + inv(x) + ' of ' + need(x) + ' paid invoices \u00b7 ' + soldOn(x) })],
      [r.next.filter(x => !isAdd(x)), 'Locked this month \u00b7 next run', 'var(--card)', 'var(--text-muted)', 'decided after this run\u2019s cut-off', (x) => ({ amount: lockOf(x) === 'lock' ? amt(x) : null, amountSub: 'backend', sub: inv(x) + ' of ' + need(x) + ' paid invoices \u00b7 ' + soldOn(x) })],
      [bNear, 'One invoice from locking', '#E3EBDF', '#2E4A2B', 'about to lock', (x) => ({ amount: amt(x), amountSub: 'when it locks', sub: inv(x) + ' of ' + need(x) + ' paid invoices \u00b7 ' + left(x) + ' more \u00b7 ' + soldOn(x) })],
      [bBal, 'Open balance', '#FBDCCF', '#7A2E12', 'watch \u2014 not earning invoices until it is paid', (x) => ({ amount: amt(x), amountSub: 'when it locks', tone: '#7A2E12', sub: inv(x) + ' of ' + need(x) + ' paid invoices \u00b7 open balance ' + m2(bal(x)) + ' \u00b7 ' + soldOn(x) })],
      [bRest, 'Building toward lock', '#EFEBDA', '#323230', 'earning paid invoices', (x) => ({ amount: amt(x), amountSub: 'when it locks', sub: inv(x) + ' of ' + need(x) + ' paid invoices \u00b7 ' + left(x) + ' more \u00b7 ' + soldOn(x) })],
      [r.adds, 'Add-ons \u00b7 stay active', '#EFEBDA', '#323230', 'no backend \u2014 it only has to stay on the account', (x) => ({ amount: null, amountSub: '', tone: addState(x) === 'dropped' ? '#7A2E12' : null, sub: (addState(x) === 'dropped' ? 'Dropped off the account' : 'Still on the account') + ' \u00b7 ' + soldOn(x) })]];
    const detail = el('div', { style: { background: 'var(--card-2)', padding: '6px 14px 14px 28px' } }, el('div', { class: 'scroll-x' }, el('div', { style: { minWidth: '1150px' } },
      ...dashpOfficeSortTable(S, 'bk:' + r.id, blocks.filter(b => b[0].length).flatMap(b => b[0].map(x => { const f = b[5](x); return { x, statusKey: b[1] + ' ' + (x.lock_status || ''),
        o: Object.assign({ backend: true, status: lockSel(x) }, f, { sub: b[1] + ' \u00b7 ' + (f.sub || '') }) }; }))))));
    return el('div', { style: { borderTop: '1px solid var(--border)' } }, top, detail);
  };
  // Backend is the "Pending backend" tab under Office Staff (per Isaac, Dec 17 2026); settled accounts live in Sales history.
  return el('div', { class: 'flex flex-col gap-3' }, head, dashpOfficeShowTotals() ? tiles : null,
    el('div', { class: 'card overflow-hidden' }, el('div', { class: 'scroll-x' }, el('div', { style: { minWidth: '800px' } },
      el('div', { style: { display: 'grid', gridTemplateColumns: GRID, gap: '8px', padding: '10px 14px', background: 'var(--card-2)' } },
        el('div', {}), th('Rep'), th('Pays this run', 1), th('Chargebacks', 1), th('Building', 1), th('Accounts', 1), th('Status'), el('div', {})),
      ...(reps.length ? reps.map(repBlock) : [el('div', { class: 'px-3 py-6 text-center', style: { color: 'var(--text-subtle)' } }, 'No accounts waiting on the backend.')])))));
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
