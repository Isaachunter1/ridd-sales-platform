// ┌─ ticketdata/employees ────────────────────────────────────────────────────
// │ COMMISSION CREDIT → Employees. Two screens, both read-only:
// │   tdEmployeeList     one row per person with credited or potential ticket
// │                      items. A row opens the detail.
// │   tdEmployeeDetail   one person: what is credited to them, what no one is
// │                      credited for on subscriptions they sold ("potential"),
// │                      and every credit change involving them.
// │ A person is every FieldRoutes employee ID that belongs to the same human
// │ (one per branch), or a third-party seller such as Pest Booker.
// │ Credited and potential are never added together: potential is a best guess.
// │ Amounts are ticket item prices per service, not commission.
// │ Data: ticketdata/api.js. Pieces: ticketdata/ui.js + dashp/ui.js.
// └────────────────────────────────────────────────────────────────────────

function tdOpenEmployee(S, id, name) { S.detail = { kind: 'employee', id: String(id), name: name || '' }; mountApp(); }

function tdEmployeeList(S) {
  const slot = tdLoad('employees?limit=200');
  if (slot.status === 'loading') return dashpNotice('Loading employees… (this one adds up every ticket item, so it takes a few seconds)');
  if (slot.status !== 'ok') return dashpNotice(slot.error || 'Nothing to show.');
  const data = tdObj(slot.data), sum = tdObj(data.summary), rows = tdArr(data.rows);
  return el('div', { class: 'flex flex-col gap-4' },
    tdStaleBanner(data),
    dashpStatRow(
      dashpStat('People', tdInt(sum.people), 'with credited or potential items'),
      dashpStat('Credited items', tdInt(sum.credited_lines), tdUsd(sum.credited_amount) + ' per service'),
      dashpStat('Potential items', tdInt(sum.potential_lines), tdUsd(sum.potential_amount) + ' · no one credited yet')),
    dashpTable(S, 'td-employees', {
      title: 'Employees', rows, defaultSort: { id: 'credited', dir: 'desc' },
      search: r => [r.name, r.department, tdArr(r.employee_ids).join(' ')].join(' '), placeholder: 'Search name, ID or department',
      filters: [['all', 'All'], ['potential', 'With potential', r => tdNum(r.potential_lines) > 0], ['inactive', 'Inactive', r => r.active === false]],
      onRow: r => tdOpenEmployee(S, r.person_id, r.name),
      empty: 'No one has credited or potential ticket items yet.',
      columns: [
        { id: 'name', label: 'Person', value: r => r.name, cell: r => el('span', { class: 'font-semibold' }, tdPerson(r)),
          sub: r => (r.department || 'No department') + ' · ' + tdArr(r.employee_ids).length + ' employee ID' + (tdArr(r.employee_ids).length === 1 ? '' : 's') },
        { id: 'credited', label: 'Credited items', align: 'right', value: r => tdNum(r.credited_lines), cell: r => tdInt(r.credited_lines) },
        { id: 'creditedAmt', label: 'Credited amount', align: 'right', value: r => tdNum(r.credited_amount), cell: r => tdUsd(r.credited_amount) },
        { id: 'potential', label: 'Potential items', align: 'right', value: r => tdNum(r.potential_lines), cell: r => (tdNum(r.potential_lines) ? tdInt(r.potential_lines) : '—') },
        { id: 'potentialAmt', label: 'Potential amount', align: 'right', value: r => tdNum(r.potential_amount), cell: r => (tdNum(r.potential_lines) ? tdUsd(r.potential_amount) : '—') },
        { id: 'go', label: '', align: 'right', cell: () => el('span', { style: { color: 'var(--accent)' } }, 'Details →') }],
    }),
    dashpSub('Amounts are the price of each ticket item per service, added up — not commission. Items marked not commissionable, such as fees, are left out. Potential is a best guess and is never included in credited.'));
}

// Credited or potential lines, one row each. why = the potential list (says why it is a guess).
function tdLineTable(S, key, title, entries, why, empty) {
  return dashpTable(S, key, {
    title, rows: entries, defaultSort: { id: 'customer', dir: 'asc' },
    search: e => [e.customer_name, e.customer_id, e.service, tdObj(e.line).item].join(' '), placeholder: 'Search customer or item',
    onRow: e => tdOpenCustomer(S, e.customer_id, e.customer_name), empty,
    columns: [
      { id: 'customer', label: 'Customer', value: e => e.customer_name, cell: e => el('span', { class: 'font-semibold' }, e.customer_name || '—'), sub: e => '#' + e.customer_id },
      { id: 'service', label: 'Subscription', value: e => e.service, cell: e => e.service || '—', sub: e => tdObj(e.line).phase },
      { id: 'item', label: 'Ticket item', value: e => tdObj(e.line).item, cell: e => tdObj(e.line).item },
      { id: 'amount', label: 'Amount', align: 'right', value: e => tdNum(tdObj(e.line).amount), cell: e => tdUsd(tdObj(e.line).amount) },
      { id: 'how', label: why ? 'Why' : 'How credited', cell: e => el('span', { style: { color: 'var(--text-subtle)' } },
        why ? 'Sold the subscription; no one is credited' : tdObj(tdObj(e.line).credit).reason === 'third_party_seller' ? 'Sold it; credit left blank' : 'Credited on the item') },
      { id: 'added', label: 'Added', value: e => tdStr(tdObj(e.line).added_at), cell: e => (tdObj(e.line).added_at ? tdWhen(tdObj(e.line).added_at) : '—') }],
  });
}

function tdEmployeeDetail(S) {
  const d = S.detail;
  const slot = tdLoad('employee?employee_id=' + encodeURIComponent(d.id));
  if (slot.status === 'loading') return dashpNotice('Loading ' + (d.name || 'employee') + '…');
  if (slot.status === 'empty') return dashpNotice('We don’t have this employee yet.');
  if (slot.status === 'error') return dashpNotice(slot.error);
  const data = tdObj(slot.data), P = tdObj(data.person), T = tdObj(data.totals), ids = tdArr(P.employee_ids);
  return el('div', { class: 'flex flex-col gap-4' },
    tdStaleBanner(data),
    el('div', {},
      el('h3', { class: 'text-base font-black' }, tdPerson(P)),
      dashpSub([P.department || 'No department', 'employee ID' + (ids.length === 1 ? ' ' : 's ') + ids.join(', ')].join(' · '))),
    dashpStatRow(
      dashpStat('Credited items', tdInt(T.credited_lines), 'on active subscriptions today'),
      dashpStat('Credited amount', tdUsd(T.credited_amount), 'item prices per service, not commission'),
      dashpStat('Potential items', tdInt(T.potential_lines), 'no one credited, on subscriptions they sold'),
      dashpStat('Potential amount', tdUsd(T.potential_amount), 'a best guess, kept separate')),
    tdLineTable(S, 'td-emp-credited', 'Credited · ' + tdInt(T.credited_lines), tdArr(data.credited), false, 'Nothing is credited to this person on an active subscription.'),
    tdLineTable(S, 'td-emp-potential', 'Potential · ' + tdInt(T.potential_lines), tdArr(data.potential), true, 'No uncredited items on subscriptions this person sold.'),
    tdChangeTable(S, 'td-emp-changes', 'Credit changes involving this person', tdArr(data.credit_changes), 'No credit has moved to or from this person.'));
}
