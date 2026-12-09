// ┌─ ticketdata/status ───────────────────────────────────────────────────────
// │ COMMISSION CREDIT → Mirror status. Internal: whether the copy of
// │ FieldRoutes is current, how much of FieldRoutes' daily request allowance
// │ has been used (by every system that shares it, and by the copy itself),
// │ the copy's recent runs, and how much it holds.
// │ Data: ticketdata/api.js. Pieces: ticketdata/ui.js + dashp/ui.js.
// └────────────────────────────────────────────────────────────────────────

const TD_JOBS = { recent: 'Sync', sweep: 'Overnight check', digest: 'Daily summary', watchdog: 'Health check' };
const TD_TABLES = { fr_customers: 'Customers', fr_subscriptions: 'Subscriptions', fr_subscription_items: 'Recurring ticket items', fr_subscription_addons: 'Initial ticket items',
  fr_tickets: 'Invoices', fr_ticket_items: 'Invoice items', fr_appointments: 'Appointments', fr_employees: 'Employees', fr_change_log: 'Change log entries' };

function tdStatus(S) {
  const slot = tdLoad('status');
  if (slot.status === 'loading') return dashpNotice('Loading mirror status…');
  if (slot.status !== 'ok') return dashpNotice(slot.error || 'Nothing to show.');
  const data = tdObj(slot.data), fr = data.fieldroutes_reads ? tdObj(data.fieldroutes_reads) : null, runs = tdArr(data.runs), tables = tdArr(data.tables);
  const pct = fr && tdNum(fr.daily_limit) ? Math.min(100, Math.round(tdNum(fr.used_today) / tdNum(fr.daily_limit) * 100)) : 0;
  const log = tables.find(t => t.table === 'fr_change_log');
  return el('div', { class: 'flex flex-col gap-4' },
    tdStaleBanner(data),
    dashpStatRow(
      el('div', { class: 'card p-4' }, dashpCaption('FieldRoutes requests today · all systems'),
        el('div', { class: 'text-xl font-black tabular-nums' }, fr ? tdInt(fr.used_today) : 'Not reported'),
        dashpSub(fr ? 'of ' + tdInt(fr.daily_limit) + ' allowed · as of ' + tdWhen(fr.reported_at) : 'no run has reported it yet'),
        fr ? el('div', { style: { height: '5px', borderRadius: '999px', background: 'var(--border)', marginTop: '6px', overflow: 'hidden' } },
          el('div', { style: { width: pct + '%', height: '100%', borderRadius: '999px', background: pct >= 90 ? '#DC2626' : pct >= 75 ? '#B45309' : '#16A34A' } })) : null),
      dashpStat('Requests by the copy today', tdInt(data.mirror_reads_today), tdInt(data.runs_today) + ' run' + (tdNum(data.runs_today) === 1 ? '' : 's') + ' · since midnight UTC'),
      dashpStat('Last successful sync', data.as_of ? tdWhen(data.as_of) : 'None yet', tdInt(data.runs_ok_today) + ' of ' + tdInt(data.runs_today) + ' runs succeeded today'),
      dashpStat('Change log', log && log.rows != null ? tdInt(log.rows) : '—', 'changes recorded since 2026-11-30')),
    dashpTable(S, 'td-runs', {
      title: 'Recent runs · one request is one read from FieldRoutes', rows: runs, defaultSort: { id: 'at', dir: 'desc' },
      filters: [['all', 'All'], ['failed', 'Failed', r => r.ok !== true]], empty: 'No runs recorded yet.',
      columns: [
        { id: 'at', label: 'Started', value: r => tdStr(r.started_at), cell: r => el('span', { class: 'whitespace-nowrap' }, tdWhen(r.started_at)) },
        { id: 'job', label: 'Run', value: r => TD_JOBS[r.job] || r.job, cell: r => TD_JOBS[r.job] || r.job },
        { id: 'reads', label: 'FieldRoutes requests', align: 'right', value: r => tdNum(r.fr_requests), cell: r => el('span', { class: 'font-black' }, tdInt(r.fr_requests)) },
        { id: 'fetched', label: 'Records checked', align: 'right', value: r => tdNum(r.records_fetched), cell: r => tdInt(r.records_fetched) },
        { id: 'written', label: 'Records written', align: 'right', value: r => tdNum(r.records_written), cell: r => tdInt(r.records_written) },
        { id: 'log', label: 'Change log entries', align: 'right', value: r => tdNum(r.history_rows), cell: r => tdInt(r.history_rows) },
        { id: 'ok', label: 'Result', value: r => (r.ok ? 1 : 0), cell: r => tdPill(r.ok ? 'OK' : 'Failed', r.ok ? 'ok' : 'bad'), sub: r => (r.ok ? '' : tdStr(r.error).slice(0, 140)) }],
    }),
    el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-4 py-3 text-sm font-black', style: { borderBottom: '1px solid var(--border)' } }, 'What the copy holds'),
      tdRows([['Records'], ['Count', 'right']], tables.map(t => [TD_TABLES[t.table] || t.table, t.rows == null ? '—' : tdInt(t.rows)]))));
}
