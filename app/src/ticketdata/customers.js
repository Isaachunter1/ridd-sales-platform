// ┌─ ticketdata/customers ────────────────────────────────────────────────────
// │ COMMISSION CREDIT → Customers. Two screens, both read-only:
// │   tdCustomerList     a search box and its results. The search runs on the
// │                      server (50,000 customers), so the box redraws only its
// │                      own results as you type — the cursor stays put.
// │   tdCustomerDetail   one customer: details, credit to review, every
// │                      subscription with its initial and recurring ticket
// │                      items and who each is credited to, recent invoices,
// │                      and the history of what changed.
// │ Data: ticketdata/api.js (tdLoad, tdGet). Pieces: ticketdata/ui.js + dashp/ui.js.
// └────────────────────────────────────────────────────────────────────────

const TD_SEARCH_WAIT_MS = 300;     // after typing stops
const TD_HISTORY_STEP = 50;        // history entries per "Show older"
const TD_HISTORY_MAX = 200;        // the most the API returns in one read

// Opened from an employee's page, Back returns to that employee (from).
function tdOpenCustomer(S, id, name) { S.detail = { kind: 'customer', id: String(id), name: name || '', from: S.detail && S.detail.kind === 'employee' ? S.detail : null }; mountApp(); }

function tdCustomerList(S) {
  const results = el('div', { class: 'card overflow-hidden' });
  const banner = el('div', {});
  let timer = null, asked = 0;
  const show = (q) => {
    const mine = ++asked;
    results.replaceChildren(el('div', { class: 'px-3 py-6 text-center text-sm text-muted-' }, q ? 'Searching…' : 'Loading recently changed customers…'));
    tdGet('customers?limit=50' + (q ? '&q=' + encodeURIComponent(q) : '')).then(slot => {
      if (mine !== asked) return;                              // a newer search has been typed since
      if (slot.status !== 'ok') { results.replaceChildren(el('div', { class: 'px-3 py-6 text-center text-sm text-muted-' }, slot.error || 'Nothing to show.')); return; }
      const stale = tdStaleBanner(slot.data); banner.replaceChildren(...(stale ? [stale] : []));
      const rows = tdArr(tdObj(slot.data).rows);
      const th = (l, right) => el('th', { class: 'text-[9px] uppercase tracking-widest font-semibold py-2 px-3 ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-subtle)' } }, l);
      const more = rows.length >= 50 ? el('div', { class: 'px-3 py-2 text-[10px]', style: { color: 'var(--text-subtle)', borderTop: '1px solid var(--border)' } }, 'Showing the first 50. Add a word to narrow the search.') : null;
      results.replaceChildren(...[el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs' },
        el('thead', {}, el('tr', { style: { borderBottom: '1px solid var(--border)' } }, th('Customer'), th('Subscriptions'), th('Credit'), th('Last changed'), th('', true))),
        el('tbody', {}, ...(rows.length ? rows.map(c => el('tr', { class: 'cursor-pointer', style: { borderBottom: '1px solid var(--border)' }, onclick: () => tdOpenCustomer(S, c.customer_id, c.name) },
          el('td', { class: 'px-3 py-2' }, el('div', { class: 'font-semibold' }, c.name || '—'), dashpSub(['#' + c.customer_id, c.office_name, c.address].filter(Boolean).join(' · '))),
          el('td', { class: 'px-3 py-2' }, ...(tdArr(c.subscriptions).length ? tdArr(c.subscriptions).map(s => el('div', {}, el('span', { class: 'font-semibold' }, s.service), s.active ? null : el('span', { style: { color: 'var(--text-subtle)' } }, ' · ' + (s.status || 'Inactive')))) : [el('span', { style: { color: 'var(--text-subtle)' } }, 'None')]),
            tdNum(c.ticket_items) ? dashpSub(tdInt(c.ticket_items) + ' ticket item' + (tdNum(c.ticket_items) === 1 ? '' : 's')) : null),
          el('td', { class: 'px-3 py-2' }, tdNum(c.to_review) ? tdPill(tdInt(c.to_review) + ' to review', 'bad') : tdNum(c.ticket_items) ? tdPill('All credited', 'ok') : el('span', { style: { color: 'var(--text-subtle)' } }, '—')),
          el('td', { class: 'px-3 py-2 whitespace-nowrap' }, tdWhen(c.last_changed) || '—'),
          el('td', { class: 'px-3 py-2 text-right whitespace-nowrap', style: { color: 'var(--accent)' } }, 'Open →')))
          : [el('tr', {}, el('td', { colspan: 5, class: 'px-3 py-6 text-center text-muted-' }, q ? 'No customer matches “' + q + '”.' : 'No customers yet.'))])))),
        more].filter(Boolean));   // replaceChildren would print a null as the word null
    });
  };
  const input = el('input', { type: 'search', placeholder: 'Search name, customer number, phone or address', value: S.customerQ || '', class: 'rounded-lg border px-3 py-2 text-sm w-full',
    style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', maxWidth: '420px' },
    oninput: (e) => { S.customerQ = e.target.value; clearTimeout(timer); const q = S.customerQ.trim(); timer = setTimeout(() => show(q.length >= 2 ? q : ''), TD_SEARCH_WAIT_MS); } });
  show((S.customerQ || '').trim().length >= 2 ? S.customerQ.trim() : '');
  return el('div', { class: 'flex flex-col gap-3' },
    banner,
    el('div', {}, dashpCaption('Customers'), dashpSub('Search for a customer to see their subscriptions, ticket items, who is credited, and everything that has changed.')),
    input, results);
}

// One subscription: who sold it, then its initial and recurring ticket items.
function tdSubscriptionCard(s) {
  const lineRow = (l) => [el('span', { class: 'font-semibold' }, l.item), tdCredit(l), tdUsd(l.amount)];
  const head = (first) => [[first, 'left', '42%'], ['Credited to', 'left', '38%'], ['Amount', 'right', '20%']];
  const initial = tdArr(s.initial_lines), recurring = tdArr(s.recurring_lines);
  return el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'flex items-center justify-between gap-2 flex-wrap px-4 py-3', style: { borderBottom: '1px solid var(--border)' } },
      el('div', { class: 'flex items-center gap-2' }, el('span', { class: 'text-sm font-black' }, s.service), tdPill(s.status || (s.active ? 'Active' : 'Inactive'), s.active ? 'ok' : 'plain')),
      el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Subscription ' + s.subscription_id)),
    el('div', { class: 'grid grid-cols-2 gap-3 px-4 py-3' }, tdField('Sold by', s.sold_by ? tdPerson(s.sold_by) : '—'), tdField('Started', tdDay(s.started))),
    tdRows(head('Initial'), initial.length ? initial.map(lineRow) : [[el('span', { style: { color: 'var(--text-subtle)' } }, 'No ticket items'), '', '']]),
    tdRows(head('Recurring'), [
      [el('span', { class: 'font-semibold' }, 'Service charge'), '', tdUsd(s.service_charge)],
      ...recurring.map(lineRow),
      ['Recurring charge', '', tdUsd(s.recurring_charge), { strong: true }]]));
}

const TD_HISTORY_GROUPS = [['all', 'All changes'], ['credit', 'Credit'], ['ticket_items', 'Ticket items'], ['subscriptions', 'Subscriptions and account'], ['billing', 'Services and billing']];
const TD_TONE = { added: '#16A34A', removed: '#DC2626', credit: '#2563EB', neutral: 'var(--text-subtle)' };

function tdHistoryCard(S, id, data) {
  const group = S.historyGroup || 'all';
  const all = tdArr(data.history);
  const list = all.filter(e => group === 'all' || e.group === group);
  const limit = S.historyLimit && S.historyLimit.id === id ? S.historyLimit.n : TD_HISTORY_STEP;
  return el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'flex items-center justify-between gap-2 flex-wrap px-4 py-3', style: { borderBottom: '1px solid var(--border)' } },
      el('span', { class: 'text-sm font-black' }, 'History'),
      dashpSelect('', group, TD_HISTORY_GROUPS, (v) => { S.historyGroup = v; mountApp(); })),
    el('div', { class: 'px-4' }, ...(list.length ? list.map(e => el('div', { class: 'flex gap-3 py-3', style: { borderBottom: '1px solid var(--border)' } },
      el('span', { style: { width: '8px', height: '8px', borderRadius: '999px', background: TD_TONE[e.tone] || TD_TONE.neutral, marginTop: '5px', flexShrink: '0' } }),
      el('div', { style: { minWidth: '0' } },
        el('div', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, tdWhen(e.at) + (e.silent ? ' · found by the overnight check' : '')),
        el('div', { class: 'text-xs font-semibold' }, e.text),
        e.detail ? dashpSub(e.detail) : null,
        e.from != null || e.to != null ? el('div', { class: 'text-[11px] mt-0.5' }, el('span', { style: { color: 'var(--text-subtle)' } }, tdStr(e.from) + ' → '), el('span', { class: 'font-bold' }, tdStr(e.to))) : null)))
      : [el('div', { class: 'py-6 text-center text-sm text-muted-' }, 'Nothing of this kind yet.')])),
    data.history_next_before
      ? (limit < TD_HISTORY_MAX
        ? el('button', { class: 'w-full px-4 py-2 text-[11px] font-semibold text-left', style: { color: 'var(--accent)' }, onclick: () => { S.historyLimit = { id, n: Math.min(TD_HISTORY_MAX, limit + TD_HISTORY_STEP) }; mountApp(); } }, 'Show older changes')
        : el('div', { class: 'px-4 py-2 text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Showing the newest ' + TD_HISTORY_MAX + ' changes.'))
      : null);
}

function tdCustomerDetail(S) {
  const d = S.detail;
  const limit = S.historyLimit && S.historyLimit.id === d.id ? S.historyLimit.n : TD_HISTORY_STEP;
  const slot = tdLoad('customer?customer_id=' + encodeURIComponent(d.id) + '&history_limit=' + limit);
  if (slot.status === 'loading') return dashpNotice('Loading ' + (d.name || 'customer #' + d.id) + '…');
  if (slot.status === 'empty') return dashpNotice('We don’t have customer #' + d.id + ' yet.');
  if (slot.status === 'error') return dashpNotice(slot.error);
  const data = tdObj(slot.data), c = tdObj(data.customer), subs = tdArr(data.subscriptions), review = tdArr(data.to_review), invoices = tdArr(data.invoices);
  const active = subs.filter(s => s.active).length;
  return el('div', { class: 'flex flex-col gap-4' },
    tdStaleBanner(data),
    el('div', {},
      el('h3', { class: 'text-base font-black' }, c.name || 'Customer #' + d.id),
      dashpSub(['Customer #' + c.customer_id, c.office_name, active + ' active subscription' + (active === 1 ? '' : 's')].filter(Boolean).join(' · '))),
    // Two columns (2:1) that fall to one on a phone. Inline so it needs no class the prebuilt Tailwind sheet may lack.
    el('div', { class: 'flex flex-wrap gap-4 items-start' },
      el('div', { class: 'flex flex-col gap-4', style: { flex: '2 1 520px', minWidth: '0' } },
        el('div', { class: 'card p-4' },
          el('div', { class: 'flex items-center justify-between gap-2 mb-3' }, el('span', { class: 'text-sm font-black' }, 'Customer details'), tdPill(active + ' active subscription' + (active === 1 ? '' : 's'), active ? 'ok' : 'plain')),
          c.details_copied === false ? dashpSub('This customer’s own record has not been copied yet; their subscriptions have.') : null,
          el('div', { class: 'grid gap-3', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' } },
            tdField('Address', c.address), tdField('Phone', c.phone), tdField('Office', c.office_name), tdField('Customer since', tdDay(c.since)),
            tdField('Status', c.status), tdField('Autopay', c.autopay), tdField('Balance', tdUsd(c.balance)))),
        review.length ? el('div', { class: 'card overflow-hidden', style: { border: '1.5px solid #DC2626' } },
          el('div', { class: 'px-4 py-3', style: { borderBottom: '1px solid var(--border)' } },
            el('div', { class: 'text-sm font-black' }, 'Credit to review'),
            dashpSub(review.length + ' ticket item' + (review.length === 1 ? ' has' : 's have') + ' no one credited. No commission is paid on an item until Commission To is set on it in FieldRoutes.')),
          tdRows([['Ticket item'], ['On'], ['Amount', 'right'], ['Likely candidate']], review.map(r => [
            el('span', { class: 'font-semibold' }, tdObj(r.line).item), r.service + ' (' + tdObj(r.line).phase + ')', tdUsd(tdObj(r.line).amount),
            r.likely_seller ? el('div', {}, tdPerson(r.likely_seller), dashpSub('sold the subscription')) : el('span', { style: { color: 'var(--text-subtle)' } }, 'No clear candidate')]))) : null,
        ...(subs.length ? subs.map(tdSubscriptionCard) : [dashpNotice('No subscriptions for this customer in the copy of FieldRoutes yet.')]),
        el('div', { class: 'card overflow-hidden' },
          el('div', { class: 'px-4 py-3', style: { borderBottom: '1px solid var(--border)' } }, el('div', { class: 'text-sm font-black' }, 'Services and invoices'), dashpSub('The latest ' + invoices.length + (invoices.length === 50 ? ' (older ones are not listed)' : ''))),
          invoices.length ? tdRows([['Date'], ['Invoice'], ['Serviced by'], ['Total', 'right'], ['Balance', 'right']], invoices.map(t => [
            el('span', { class: 'whitespace-nowrap' }, tdDay(t.date)),
            el('div', {}, el('span', { class: 'font-semibold' }, t.kind + (t.service ? ' · ' + t.service : '')), dashpSub(tdArr(t.items).map(i => i.item + ' ' + tdUsd(i.amount)).join(', '))),
            t.serviced_by ? tdName(t.serviced_by) : '—', tdUsd(t.total), tdNum(t.balance) ? tdUsd(t.balance) : '—']))
            : el('div', { class: 'px-4 py-6 text-center text-sm text-muted-' }, 'No invoices copied yet.'))),
      el('div', { style: { flex: '1 1 300px', minWidth: '0' } }, tdHistoryCard(S, d.id, data))));
}
