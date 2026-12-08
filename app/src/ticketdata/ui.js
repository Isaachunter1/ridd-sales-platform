// ┌─ ticketdata/ui ───────────────────────────────────────────────────────────
// │ COMMISSION CREDIT — the few pieces these screens need beyond the shared
// │ ones. The table, stat tile, line, tabs, select, notice and expandable card
// │ are the Commissions module's (dashp/ui.js: dashpTable, dashpStat,
// │ dashpStatRow, dashpLine, dashpTabs, dashpSelect, dashpNotice, dashpExpand,
// │ dashpCaption, dashpSub), so both modules look the same and restyling one
// │ restyles both. dashp/ui.js must therefore load before this folder.
// └────────────────────────────────────────────────────────────────────────

// A small coloured pill. tone: 'bad' (needs attention) | 'ok' | 'warn' | 'plain'.
function tdPill(text, tone) {
  const style = { bad: { background: 'rgba(220,38,38,.12)', color: '#DC2626' }, ok: { background: 'rgba(22,163,74,.12)', color: '#16A34A' },
    warn: { background: 'rgba(184,134,43,.16)', color: '#8A5F12' }, plain: { background: 'var(--card-2)', color: 'var(--text-subtle)' } }[tone || 'plain'];
  return el('span', { class: 'inline-flex items-center rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase whitespace-nowrap', style }, text);
}

// A person's name with the marks that matter: third-party seller, inactive, not copied yet.
function tdPerson(p) {
  if (!p) return el('span', { style: { color: 'var(--text-subtle)' } }, 'No one');
  return el('span', { class: 'inline-flex items-center gap-1.5 flex-wrap' }, el('span', {}, p.name || '—'),
    p.third_party ? tdPill('Third-party seller') : p.known === false ? tdPill('Not copied yet') : p.active === false ? tdPill('Inactive') : null);
}

// Who a ticket item is credited to, for a cell.
function tdCredit(line) {
  const l = tdObj(line);
  if (!l.credit) return l.commissionable ? tdPill('No one credited', 'bad') : el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)' } }, 'Not commissionable');
  return el('div', {}, tdPerson(l.credit),
    dashpSub(l.credit.reason === 'third_party_seller' ? 'Sold it; credit left blank' : (l.credit.department || '')));
}

// Label over value, for the details grid.
function tdField(label, value) {
  return el('div', {}, dashpCaption(label), el('div', { class: 'text-xs font-semibold mt-0.5' }, value == null || value === '' ? '—' : value));
}

// The strip under the top bar when the copy of FieldRoutes is old. null when it is fresh.
function tdStaleBanner(data) {
  const f = tdFreshness(data);
  if (!f.stale) return null;
  return el('div', { class: 'card p-3 text-xs font-semibold', style: { border: '1.5px solid #B45309', color: '#B45309' } }, 'Data may be out of date — ' + f.text.replace('FieldRoutes copy as of', 'last updated') + '.');
}

// A plain table with no sorting or search, for short fixed lists inside a card (a subscription's ticket items).
// head: [[label, align, width]], rows: [[cell, …]]; a row may carry { strong: true } as its last element.
// Give widths when two of these sit one above the other and their columns should line up.
function tdRows(head, rows) {
  const cls = (a) => (a === 'right' ? 'text-right' : 'text-left');
  return el('table', { class: 'w-full text-xs', style: head.some(h => h[2]) ? { tableLayout: 'fixed' } : {} },
    el('thead', {}, el('tr', { style: { borderBottom: '1px solid var(--border)' } }, ...head.map(([l, a, w]) => el('th', { class: 'text-[9px] uppercase tracking-widest font-semibold py-2 px-3 ' + cls(a), style: Object.assign({ color: 'var(--text-subtle)' }, w ? { width: w } : {}) }, l)))),
    el('tbody', {}, ...rows.map(r => {
      const strong = r[r.length - 1] && r[r.length - 1].strong === true;
      const cells = strong ? r.slice(0, -1) : r;
      return el('tr', { style: Object.assign({ borderBottom: '1px solid var(--border)' }, strong ? { background: 'var(--card-2)' } : {}) },
        ...cells.map((c, i) => el('td', { class: 'px-3 py-2 tabular-nums ' + cls(head[i] && head[i][1]) + (strong ? ' font-black' : '') }, c)));
    })));
}
