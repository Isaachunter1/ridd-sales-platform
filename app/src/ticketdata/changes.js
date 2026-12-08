// ┌─ ticketdata/changes ──────────────────────────────────────────────────────
// │ COMMISSION CREDIT → Credit changes. The audit: every time the credit on a
// │ ticket item, or the seller on a subscription, changed.
// │   tdChangeList    tiles by kind + the table, for a date range.
// │   tdChangeTable   the table itself, also used on the employee detail.
// │ What a row cannot say: who made the edit — FieldRoutes does not record it.
// │ The time is when the copy of FieldRoutes saw the change. History starts
// │ 2026-11-30, the day the copy began.
// │ Data: ticketdata/api.js. Pieces: ticketdata/ui.js + dashp/ui.js.
// └────────────────────────────────────────────────────────────────────────

const TD_HISTORY_STARTS = '2026-11-30';
const TD_RANGES = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['all', 'Since ' + TD_HISTORY_STARTS]];

function tdChangeTable(S, key, title, rows, empty) {
  return dashpTable(S, key, {
    title, rows, defaultSort: { id: 'at', dir: 'desc' }, empty,
    search: c => [c.customer_name, c.customer_id, c.service, c.item, tdName(c.from, ''), tdName(c.to, '')].join(' '), placeholder: 'Search customer, item or person',
    filters: [['moved', 'Moved between people', c => !!TD_MOVED[c.kind]], ['all', 'All changes']], defaultFilter: 'moved',
    onRow: c => tdOpenCustomer(S, c.customer_id, c.customer_name), canOpen: c => !!c.customer_id,
    columns: [
      { id: 'at', label: 'Seen', value: c => tdStr(c.at), cell: c => el('span', { class: 'whitespace-nowrap' }, tdWhen(c.at)), sub: c => (c.silent ? 'found by the overnight check' : '') },
      { id: 'kind', label: 'What happened', value: c => TD_KINDS[c.kind] || c.kind, cell: c => tdPill(TD_KINDS[c.kind] || c.kind, TD_MOVED[c.kind] ? 'bad' : 'plain') },
      { id: 'customer', label: 'Customer', value: c => c.customer_name, cell: c => el('span', { class: 'font-semibold' }, c.customer_name || '—'), sub: c => (c.customer_id ? '#' + c.customer_id : '') },
      { id: 'item', label: 'Subscription and item', value: c => c.service, cell: c => c.service || '—', sub: c => [c.item, c.amount == null ? '' : tdUsd(c.amount), c.phase].filter(Boolean).join(' · ') },
      { id: 'from', label: 'From', value: c => tdName(c.from, ''), cell: c => tdPerson(c.from) },
      { id: 'to', label: 'To', value: c => tdName(c.to, ''), cell: c => el('span', { class: 'font-bold' }, tdPerson(c.to)) }],
  });
}

function tdChangeList(S) {
  const range = S.changeRange || '30';
  const today = new Date().toISOString().slice(0, 10);
  const from = range === 'all' ? TD_HISTORY_STARTS : new Date(Date.now() - Number(range) * 86400000).toISOString().slice(0, 10);
  const slot = tdLoad('credit-changes?kind=all&limit=1000&from=' + (from < TD_HISTORY_STARTS ? TD_HISTORY_STARTS : from) + '&to=' + today);
  if (slot.status === 'loading') return dashpNotice('Loading credit changes…');
  if (slot.status !== 'ok') return dashpNotice(slot.error || 'Nothing to show.');
  const data = tdObj(slot.data), by = tdObj(tdObj(data.summary).by_kind), rows = tdArr(data.rows);
  const moved = tdNum(by.reassigned) + tdNum(by.replaced) + tdNum(by.seller_changed);
  return el('div', { class: 'flex flex-col gap-4' },
    tdStaleBanner(data),
    dashpStatRow(
      dashpStat('Moved between people', tdInt(moved), 'credit or seller went from one person to another'),
      dashpStat('Credit given', tdInt(by.assigned), 'a blank credit was filled in'),
      dashpStat('Credit removed', tdInt(by.removed), 'a credit was blanked'),
      dashpStat('Same person, other ID', tdInt(by.same_person), 'not a real change of person')),
    el('div', { class: 'flex items-center justify-between gap-2 flex-wrap' },
      dashpSub('What changed and when the copy of FieldRoutes saw it. FieldRoutes does not record who made a change.'),
      dashpSelect('Period', range, TD_RANGES, (v) => { S.changeRange = v; mountApp(); })),
    tdChangeTable(S, 'td-changes', 'Credit changes · ' + data.from + ' to ' + data.to, rows, 'No changes of this kind in this period.'),
    rows.length >= 1000 ? dashpSub('Showing the newest 1,000. Pick a shorter period to see everything in it.') : null);
}
