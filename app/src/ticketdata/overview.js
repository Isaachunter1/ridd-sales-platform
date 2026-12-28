// ┌─ ticketdata/overview ─────────────────────────────────────────────────────
// │ COMMISSION CREDIT → Overview. One screen, read-only, top to bottom:
// │   the headline counts
// │   "N unaccredited ticket items" — folded; opens to the list, each row with
// │      the person who sold the subscription as the likely candidate
// │   the chart — ticket items per month, by item or by department, for the
// │      quarters picked; total in place or newly added; all / active /
// │      inactive reps
// │   the ticket items table — one row per item name
// │ Whether an item is commissionable is set in the database for now (a table
// │ edited by hand), so it is shown here, not switched here.
// │ "In chart" is this browser's own choice (localStorage), nothing shared.
// │ Data: ticketdata/api.js. Pieces: ticketdata/ui.js + dashp/ui.js.
// └────────────────────────────────────────────────────────────────────────

const TD_FIRST_QUARTER = '2026-Q4';     // chart history starts here
const TD_CHART_TOP = 5;                 // items drawn on their own; the rest fold into "Other"
const TD_CHART_COLORS = ['#2563EB', '#16A34A', '#D97706', '#7C3AED', '#0D9488', '#DB2777'];
const TD_CHART_OTHER = '#9CA3AF';
const TD_HIDE_KEY = 'ticketdata.chartHide';

// Every quarter from the start of history to today, oldest first.
function tdQuarterList() {
  const out = [], now = new Date(), endY = now.getFullYear(), endQ = Math.floor(now.getMonth() / 3) + 1;
  let y = Number(TD_FIRST_QUARTER.slice(0, 4)), q = Number(TD_FIRST_QUARTER.slice(6));
  while (y < endY || (y === endY && q <= endQ)) { out.push(y + '-Q' + q); q += 1; if (q > 4) { q = 1; y += 1; } }
  return out;
}
function tdQuarterLabel(q) { return q.slice(5) + ' ' + q.slice(0, 4); }
// Item names this browser has switched out of the chart. Best-effort: storage can be unavailable.
function tdChartHidden(S) {
  if (!S.chartHide) { S.chartHide = {}; try { S.chartHide = JSON.parse(localStorage.getItem(TD_HIDE_KEY) || '{}') || {}; } catch (e) { /* keep the empty set */ } }
  return S.chartHide;
}
function tdChartToggle(S, item) {
  const h = tdChartHidden(S);
  if (h[item]) delete h[item]; else h[item] = 1;
  try { localStorage.setItem(TD_HIDE_KEY, JSON.stringify(h)); } catch (e) { /* stays for this visit only */ }
  mountApp();
}

// The chart: one stacked bar per month. series = [{ name, color, values: [per month] }].
function tdStackedBars(months, series) {
  const W = 900, H = 260, L = 44, R = 12, T = 12, B = 30, plotW = W - L - R, plotH = H - T - B;
  const totals = months.map((_, i) => series.reduce((a, s) => a + s.values[i], 0));
  const max = Math.max(1, ...totals);
  // Four even gridlines on round numbers: the step is 1, 2 or 5 times a power of ten.
  const rough = max / 4, pow = Math.pow(10, Math.floor(Math.log10(rough))), unit = rough / pow;
  const step = Math.max(1, (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * pow), top = step * 4;
  const y = (v) => T + plotH - (v / top) * plotH;
  const slot = plotW / months.length, bw = Math.min(72, slot * 0.6);
  const esc = (s) => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  let svgText = '';
  for (let g = 0; g <= 4; g++) {
    const v = top * g / 4, yy = y(v);
    svgText += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--border)" stroke-width="1"/>'
      + '<text x="' + (L - 6) + '" y="' + (yy + 3) + '" text-anchor="end" font-size="10" fill="var(--text-subtle)">' + Math.round(v).toLocaleString('en-US') + '</text>';
  }
  months.forEach((m, i) => {
    const x = L + slot * i + (slot - bw) / 2;
    let acc = 0;
    series.forEach(s => {
      const v = s.values[i]; if (!v) return;
      const y1 = y(acc + v), h = y(acc) - y1;
      svgText += '<rect x="' + x + '" y="' + (y1 + 1) + '" width="' + bw + '" height="' + Math.max(0, h - 2) + '" rx="3" fill="' + s.color + '"><title>' + esc(s.name + ' · ' + m.label + ': ' + v.toLocaleString('en-US')) + '</title></rect>';
      acc += v;
    });
    svgText += '<text x="' + (x + bw / 2) + '" y="' + (y(totals[i]) - 5) + '" text-anchor="middle" font-size="10" font-weight="700" fill="var(--text)">' + (totals[i] ? totals[i].toLocaleString('en-US') : '') + '</text>'
      + '<text x="' + (x + bw / 2) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10" fill="var(--text-subtle)">' + esc(m.label) + '</text>';
  });
  const box = el('div', { style: { width: '100%', overflowX: 'auto' } });
  box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Ticket items per month" style="width:100%;min-width:520px;height:auto;display:block">' + svgText + '</svg>';
  return box;
}

function tdChartCard(S, quarters) {
  const measure = S.chartMeasure || 'total', by = S.chartBy || 'item', reps = S.chartReps || 'all';
  const controls = el('div', { class: 'flex items-center gap-3 flex-wrap' },
    el('div', { class: 'flex items-center gap-2' }, dashpCaption('Quarters'),
      dashpTabs(tdQuarterList().map(q => [q, tdQuarterLabel(q)]), null, (q) => {
        const cur = S.quarters.slice(), i = cur.indexOf(q);
        if (i === -1) cur.push(q); else if (cur.length > 1) cur.splice(i, 1);
        S.quarters = cur.sort(); mountApp();
      })),
    dashpSelect('Show', measure, [['total', 'Total items'], ['added', 'New items']], (v) => { S.chartMeasure = v; mountApp(); }),
    dashpSelect('By', by, [['item', 'By item'], ['department', 'By department']], (v) => { S.chartBy = v; mountApp(); }),
    dashpSelect('Reps', reps, [['all', 'All reps'], ['active', 'Active reps'], ['inactive', 'Inactive reps']], (v) => { S.chartReps = v; mountApp(); }));
  // dashpTabs highlights one value; here several quarters can be on, so mark them after the fact.
  Array.prototype.forEach.call(controls.querySelectorAll('button'), (b) => {
    const q = tdQuarterList().find(x => tdQuarterLabel(x) === b.textContent);
    if (q && quarters.indexOf(q) !== -1) { b.style.background = 'var(--accent)'; b.style.color = 'var(--accent-text)'; }
  });
  const slot = tdLoad('ticket-items-chart?quarters=' + encodeURIComponent(quarters.join(',')));
  let body;
  if (slot.status === 'loading') body = el('div', { class: 'py-6 text-center text-sm text-muted-' }, 'Loading the chart…');
  else if (slot.status !== 'ok') body = el('div', { class: 'py-6 text-center text-sm text-muted-' }, slot.error || 'Nothing to show.');
  else {
    const data = tdObj(slot.data), hidden = tdChartHidden(S);
    const months = tdArr(data.months).map(m => ({ key: m.month, label: new Date(m.month + '-15T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) }));
    const rows = tdArr(data.rows).filter(r => r.commissionable && !hidden[r.item]
      && (reps === 'all' || (reps === 'active' ? r.rep_active === true : r.rep_active === false)));
    const nameOf = (r) => (by === 'item' ? r.item : (r.department || (r.rep_active == null ? 'No one credited' : 'No department')));
    const sums = {};
    rows.forEach(r => { sums[nameOf(r)] = (sums[nameOf(r)] || 0) + tdNum(r[measure]); });
    const names = Object.keys(sums).sort((a, b) => sums[b] - sums[a]);
    const top = by === 'item' ? names.slice(0, TD_CHART_TOP) : names;
    const series = top.map((n, i) => ({ name: n, color: TD_CHART_COLORS[i % TD_CHART_COLORS.length], values: months.map(() => 0) }));
    const other = { name: 'Other items', color: TD_CHART_OTHER, values: months.map(() => 0) };
    rows.forEach(r => {
      const mi = months.findIndex(m => m.key === r.month); if (mi === -1) return;
      const s = series[top.indexOf(nameOf(r))] || other;
      s.values[mi] += tdNum(r[measure]);
    });
    if (other.values.some(v => v)) series.push(other);
    body = !months.length || !series.length ? el('div', { class: 'py-6 text-center text-sm text-muted-' }, 'No ticket items to chart for these choices yet.')
      : el('div', {}, tdStackedBars(months, series),
        el('div', { class: 'flex items-center gap-3 flex-wrap mt-2' }, ...series.map(s => el('span', { class: 'inline-flex items-center gap-1.5 text-[11px]' },
          el('span', { style: { width: '10px', height: '10px', borderRadius: '3px', background: s.color, display: 'inline-block' } }), s.name))));
  }
  return el('div', { class: 'card p-4 flex flex-col gap-3' },
    el('div', { class: 'flex items-center justify-between gap-3 flex-wrap' },
      el('div', {}, el('div', { class: 'text-sm font-black' }, measure === 'total' ? 'Ticket items on subscriptions, end of each month' : 'Ticket items added each month'),
        dashpSub('Commissionable items on active subscriptions. History starts ' + tdQuarterLabel(TD_FIRST_QUARTER) + '.')),
      controls),
    body);
}

function tdOverview(S) {
  const all = tdQuarterList();
  if (!S.quarters || !S.quarters.length) S.quarters = all.slice(-2);
  const quarters = S.quarters.filter(q => all.indexOf(q) !== -1);
  const qLabel = quarters.map(tdQuarterLabel).join(', ');
  const head = tdLoad('overview'), open = tdLoad('unaccredited-items?limit=500'), items = tdLoad('ticket-items?quarters=' + encodeURIComponent(quarters.join(',')));
  if (head.status === 'loading') return dashpNotice('Loading the overview… (it adds up every ticket item, so the first load takes a few seconds)');
  if (head.status !== 'ok') return dashpNotice(head.error || 'Nothing to show.');
  const H = tdObj(head.data), U = tdObj(open.data), usum = tdObj(U.summary), hidden = tdChartHidden(S);
  const unText = open.status === 'ok' ? tdUsd(usum.amount) + ' per service · ' + tdInt(usum.customers) + ' customer' + (tdNum(usum.customers) === 1 ? '' : 's') : open.status === 'loading' ? 'Loading…' : (open.error || '');
  return el('div', { class: 'flex flex-col gap-4' },
    tdStaleBanner(H),
    dashpStatRow(
      dashpStat('Unaccredited ticket items', tdInt(H.unaccredited_lines), tdInt(H.customers_with_unaccredited) + ' customer' + (tdNum(H.customers_with_unaccredited) === 1 ? '' : 's') + ' · no one is credited'),
      dashpStat('Credited ticket items', tdInt(H.credited_lines), 'of ' + tdInt(H.commissionable_lines) + ' commissionable'),
      dashpStat('Credited by sale', tdInt(H.third_party_lines), 'third-party seller, credit left blank'),
      dashpStat('All ticket items', tdInt(H.active_subscription_lines), 'on active subscriptions, fees included')),
    dashpExpand(S, 'td-unaccredited', tdInt(H.unaccredited_lines) + ' Unaccredited ticket items', unText,
      open.status === 'ok' && tdArr(U.rows).length ? () => el('div', { style: { paddingTop: '8px' } },
        dashpTable(S, 'td-unaccredited', {
          title: tdArr(U.rows).length < tdNum(usum.total) ? 'Newest ' + tdArr(U.rows).length + ' of ' + tdInt(usum.total) : 'All ' + tdInt(usum.total),
          rows: tdArr(U.rows), defaultSort: { id: 'added', dir: 'desc' },
          search: r => [r.customer_name, r.customer_id, r.service, tdObj(r.line).item, tdName(r.likely_seller, '')].join(' '), placeholder: 'Search customer, item or seller',
          onRow: r => tdOpenCustomer(S, r.customer_id, r.customer_name), empty: 'Every commissionable ticket item has someone credited.',
          columns: [
            { id: 'customer', label: 'Customer', value: r => r.customer_name, cell: r => el('span', { class: 'font-semibold' }, r.customer_name || '—'), sub: r => '#' + r.customer_id },
            { id: 'service', label: 'Subscription', value: r => r.service, cell: r => r.service || '—', sub: r => tdObj(r.line).phase },
            { id: 'item', label: 'Ticket item', value: r => tdObj(r.line).item, cell: r => tdObj(r.line).item },
            { id: 'amount', label: 'Amount', align: 'right', value: r => tdNum(tdObj(r.line).amount), cell: r => tdUsd(tdObj(r.line).amount) },
            { id: 'seller', label: 'Likely candidate', value: r => tdName(r.likely_seller, ''), cell: r => (r.likely_seller ? tdPerson(r.likely_seller) : el('span', { style: { color: 'var(--text-subtle)' } }, 'No clear candidate')), sub: r => (r.likely_seller ? 'sold the subscription' : '') },
            { id: 'added', label: 'Added', value: r => tdStr(tdObj(r.line).added_at || tdObj(r.line).first_seen), cell: r => (tdObj(r.line).added_at ? tdWhen(tdObj(r.line).added_at) : 'Before the copy began') }],
        })) : null),
    tdChartCard(S, quarters),
    items.status === 'loading' ? dashpNotice('Loading ticket items…') : items.status !== 'ok' ? dashpNotice(items.error || 'Nothing to show.')
      : dashpTable(S, 'td-items', {
        title: 'Ticket items', rows: tdArr(tdObj(items.data).rows), defaultSort: { id: 'on', dir: 'desc' },
        search: r => r.item, placeholder: 'Search item',
        filters: [['all', 'All'], ['comm', 'Commissionable', r => r.commissionable === true], ['open', 'With unaccredited', r => tdNum(r.unaccredited) > 0]],
        empty: 'No ticket items on active subscriptions yet.',
        columns: [
          { id: 'item', label: 'Item', value: r => r.item, cell: r => el('span', { class: 'font-semibold' }, r.item) },
          { id: 'on', label: 'On subscriptions today', align: 'center', value: r => tdNum(r.on_subscriptions), cell: r => tdInt(r.on_subscriptions) },
          { id: 'un', label: 'Unaccredited today', align: 'center', value: r => tdNum(r.unaccredited), cell: r => (tdNum(r.unaccredited) ? tdPill(tdInt(r.unaccredited), 'bad') : '—') },
          { id: 'added', label: 'Added in ' + qLabel, align: 'center', value: r => tdNum(r.added_in_quarters), cell: r => tdInt(r.added_in_quarters) },
          { id: 'comm', label: 'Commissionable', align: 'center', value: r => (r.commissionable ? 1 : 0), cell: r => tdPill(r.commissionable ? 'Yes' : 'No', r.commissionable ? 'ok' : 'plain'),
            sub: r => (r.commissionable_set_by === 'setting' ? 'set by an admin' : 'by default') },
          { id: 'chart', label: 'Show in chart', align: 'center', cell: r => (r.commissionable
            ? el('button', { class: 'rounded-lg border px-2 py-0.5 text-[10px] font-semibold', style: hidden[r.item] ? { borderColor: 'var(--border-2)', color: 'var(--text-subtle)' } : { borderColor: 'var(--accent)', background: 'var(--accent)', color: 'var(--accent-text)' },
              onclick: (e) => { e.stopPropagation(); tdChartToggle(S, r.item); } }, hidden[r.item] ? 'Off' : 'On') : '—') }],
      }),
    dashpSub('Commissionable is set in the database for now and cannot be changed here. “Show in chart” is remembered in this browser only.'));
}
