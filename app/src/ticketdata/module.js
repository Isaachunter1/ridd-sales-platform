// ┌─ ticketdata/module ───────────────────────────────────────────────────────
// │ COMMISSION CREDIT — the page itself: the top bar (Overview / Customers /
// │ Employees / Credit changes / Mirror status, how fresh the data is,
// │ Refresh), which screen is showing, and the registration that puts
// │ "Commission Credit" in the nav (registerRiddModule — the same hook
// │ Commissions and Pricing use, so app-shell and nav-mount are untouched).
// │
// │ What it is for: from 2027 each product on a subscription (a "ticket item")
// │ is credited to a rep in FieldRoutes (Commission To), and commission follows
// │ the credit. This page shows who is credited for what, what no one is
// │ credited for, and every change of credit.
// │
// │ Who sees it: admins and developers — the same people the server lets read
// │ /api/ticket-data/* (server/services/ticket-data/index.js). Widen one, widen
// │ the other.
// │
// │ The folder, top to bottom:
// │   api.js        fetch + cache + error wording + small text helpers
// │   ui.js         pill, person, credit cell, field, plain rows, stale banner
// │   overview.js   headline counts, unaccredited list, chart, ticket items
// │   customers.js  search + one customer (subscriptions, credit, history)
// │   employees.js  list + one person (credited, potential, their changes)
// │   changes.js    the credit-change audit
// │   status.js     the copy of FieldRoutes: freshness, requests used, runs
// │   module.js     this file
// │ It borrows the table and tiles from dashp/ui.js (so that file loads first)
// │ and calls out only to el, state, mountApp, svg, _apiAuthHeaders,
// │ isAdminRole, isDeveloperRole, registerRiddModule.
// │ Read-only: nothing here writes anywhere.
// └────────────────────────────────────────────────────────────────────────

const TD_TABS = [['overview', 'Overview'], ['customers', 'Customers'], ['employees', 'Employees'], ['changes', 'Credit changes'], ['status', 'Mirror status']];

function tdView() {
  const S = tdStore();
  if (!TD_TABS.some(([k]) => k === S.tab)) S.tab = 'overview';
  // How fresh: read off whichever answer has already landed (every response carries as_of).
  const any = Object.keys(S.cache).map(k => S.cache[k]).find(s => s.status === 'ok' && s.data && s.data.as_of);
  const fresh = any ? tdFreshness(any.data).text : 'Read-only · a copy of FieldRoutes, refreshed every few minutes';
  const refresh = el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: () => tdRefresh() }, '↻ Refresh');

  // Detail open: a back link instead of the tabs, to wherever it was opened from (a tab, or an employee's page).
  if (S.detail) {
    const d = S.detail;
    const back = () => { S.detail = d.from || null; mountApp(); };
    const here = (TD_TABS.find(([k]) => k === S.tab) || TD_TABS[0])[1];
    const backLabel = '← ' + (d.from ? (d.from.name || 'Back') : here);
    return el('div', { class: 'flex flex-col gap-4' },
      el('div', { class: 'card p-3 flex items-center gap-3 flex-wrap' },
        el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)', color: 'var(--text)' }, onclick: back }, backLabel),
        el('div', { class: 'text-[10px] flex-1 text-right', style: { color: 'var(--text-subtle)' } }, fresh), refresh),
      d.kind === 'employee' ? tdEmployeeDetail(S) : tdCustomerDetail(S));
  }

  const body = S.tab === 'customers' ? tdCustomerList(S) : S.tab === 'employees' ? tdEmployeeList(S) : S.tab === 'changes' ? tdChangeList(S) : S.tab === 'status' ? tdStatus(S) : tdOverview(S);
  return el('div', { class: 'flex flex-col gap-4' },
    el('div', { class: 'card p-3 flex items-center gap-3 flex-wrap' },
      dashpTabs(TD_TABS, S.tab, (v) => { S.tab = v; S.detail = null; mountApp(); }),
      el('div', { class: 'text-[10px] flex-1 text-right', style: { color: 'var(--text-subtle)' } }, fresh), refresh),
    body);
}

registerRiddModule({
  id: 'ticketdata',            // the view key and the URL hash (#ticketdata)
  label: 'Commission Credit',
  title: 'COMMISSION CREDIT',
  icon: () => (typeof svg === 'function' ? svg('<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>') : el('span', {}, '✓')),
  canView: () => { const r = state.profile && state.profile.role; return isAdminRole(r) || isDeveloperRole(r); },
  render: () => tdView(),
});
