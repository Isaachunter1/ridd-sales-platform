// ┌─ integrations/spend-ledger.js ────────────────────────────────────────────
// │ Marketing → QuickBooks lines (per Isaac, Nov 30 2026): "the spend being
// │ allocated properly is the most important… we should probably have a
// │ QuickBooks line item tab under Marketing as well so I can look at spend."
// │
// │ Every charge in QuickBooks' Advertising & Marketing account, one row
// │ each: when, who was paid, the memo, the account it was booked to, the
// │ dollars — and what the app counts it as (a channel, an agency, wages,
// │ incentives, left out, or not placed yet), why it landed there, and which
// │ offices that channel's dollars go to that month.
// │ Nothing is recomputed here: the rows are spqAllocMonth's own lines, the
// │ same ones Spend setup, Channel metrics and CAC read, so this page and the
// │ dashboard cannot disagree. A pick made here is the same rule Spend setup
// │ saves (every charge from that payee with that memo), company-wide.
// └──────────────────────────────────────────────────────────────────────────
function mktgSpendLedgerView() {
  const muted = { color: 'var(--text-muted)' }, subtle = { color: 'var(--text-subtle)' };
  // QuickBooks is for admins only — the Developer role must never see it.
  if (!isAdminRole(state.profile && state.profile.role)) return el('div', { class: 'card p-6 text-sm', style: muted }, 'QuickBooks lines are for admins.');
  const P = state.reportingIsSpendPayee;
  const allYms = P && P.lines ? Object.keys(P.lines).filter(k => /^\d{4}-\d{2}$/.test(k)).sort() : [];
  if (!allYms.length) return el('div', { class: 'card p-6 text-sm', style: muted }, 'No QuickBooks marketing charges are loaded. They load on the live site from the QuickBooks connection; this page fills as soon as they are in.');
  const S = state._spl || (state._spl = {});
  const years = [...new Set(allYms.map(k => k.slice(0, 4)))].sort().reverse();
  if (!years.includes(S.year)) S.year = years[0];
  const yms = allYms.filter(k => k.slice(0, 4) === S.year);
  if (S.month && !yms.includes(S.month)) S.month = '';
  if (S.month == null) S.month = yms[yms.length - 1];   // open on the latest month
  const scope = S.month ? [S.month] : yms;
  const usd = (v) => (v < 0 ? '−' : '') + '$' + Math.abs(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const usd0 = (v) => fmt.usd0(v || 0);
  const admin = isAdminRole(state.profile && state.profile.role);
  const tc = (o) => typeof _mktgTC === 'function' ? _mktgTC(o) : o;
  const mon = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short' });

  // One row per QuickBooks line, with the bucket it is counted in.
  const rows = [];
  for (const ym of scope) {
    let A = null; try { A = spqAllocMonth(ym); } catch (e) { A = null; }
    if (!A) continue;
    const share = (prov) => { const c = A.cells[prov]; if (!c) return null; const t = Object.values(c).reduce((a, v) => a + v, 0); if (!(t > 0)) return null; return Object.entries(c).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]).map(([b, v]) => [b, v / t]); };
    const gShare = (() => { const c = {}; for (const p of ['Google Ads', 'Google Local Services']) for (const b in (A.cells[p] || {})) c[b] = (c[b] || 0) + A.cells[p][b]; const t = Object.values(c).reduce((a, v) => a + v, 0); return t > 0 ? Object.entries(c).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]).map(([b, v]) => [b, v / t]) : null; })();
    for (const L of A.lines) {
      let grp, label, offices = null;
      if (!L.prov) { grp = 'none'; label = 'Not placed'; }
      else if (L.prov === SPQ_SKIP) { const why = /^Sellify/.test(String(L.how || '')) ? 'Sellify' : spqSkipWhy(ym, L);
        if (why === 'Wages & consulting') { grp = 'wages'; label = 'Wages'; } else if (why === 'Incentives') { grp = 'incent'; label = 'Incentives'; } else { grp = 'out'; label = 'Left out · ' + why; } }
      else if (L.prov === SPQ_TOOLS) { grp = 'agency'; const a = typeof spqAgencyOf === 'function' ? spqAgencyOf(ym, L) : ''; label = 'Agency' + (a && a !== SPQ_AG_NONE ? ' · ' + a : ''); offices = share(SPQ_TOOLS); }
      else if (L.gpool) { grp = 'ch'; label = 'Google (Local Services, then Ads)'; offices = gShare; }
      else { grp = 'ch'; label = L.prov; offices = share(L.prov); if (!offices && /waiting/.test(String(L.how || ''))) grp = 'wait'; }
      rows.push({ ym, L, grp, label, offices });
    }
  }
  const GROUPS = [['ch', 'Channels', 'Marketing spend placed on a channel'], ['agency', 'Agency', 'Agency fees, spread with the media'], ['wages', 'Wages', 'Booked to marketing, counted as wages (still in CAC)'], ['incent', 'Incentives', 'Booked to marketing, counted as incentives (still in CAC)'],
    ['wait', 'Waiting on an office', 'On a channel, but nothing says which offices yet'], ['none', 'Not placed', 'No channel picked yet — not in any channel’s spend'], ['out', 'Left out', 'Not an acquisition cost: technology, Sellify, other']];
  const sumOf = (a) => a.reduce((t, r) => t + r.L.amt, 0);
  const q = String(S.q || '').trim().toLowerCase();
  const pass = (r) => (!S.grp || r.grp === S.grp) && (!S.label || r.label === S.label) && (!q || (r.L.payee + ' ' + r.L.memo + ' ' + r.label + ' ' + r.L.acctLeaf).toLowerCase().includes(q));
  const shown = rows.filter(pass);
  const sortBy = S.sort === 'amt' ? (a, b) => Math.abs(b.L.amt) - Math.abs(a.L.amt) : (a, b) => (b.ym + String(b.L.day).padStart(2, '0')).localeCompare(a.ym + String(a.L.day).padStart(2, '0')) || Math.abs(b.L.amt) - Math.abs(a.L.amt);
  shown.sort(sortBy);

  const selSt = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const sel = (val, opts, set, tip) => el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: selSt, title: tip || '', onchange: (e) => { set(e.target.value); mountApp(); } }, ...opts.map(([v, l]) => el('option', { value: v, selected: String(val || '') === String(v) }, l)));
  const labels = [...new Set(rows.filter(r => !S.grp || r.grp === S.grp).map(r => r.label))].sort();

  // Summary tiles: where the month's (or year's) dollars sit. Click one to filter.
  const total = sumOf(rows);
  const tiles = el('div', { class: 'grid gap-3', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' } },
    ...GROUPS.map(([k, t, tip]) => { const a = rows.filter(r => r.grp === k), v = sumOf(a); if (!a.length && (k === 'wait' || k === 'none' || k === 'out' || k === 'wages' || k === 'incent')) return null;
      const bad = (k === 'none' || k === 'wait') && a.length, on = S.grp === k;
      return el('button', { class: 'card p-3 text-left flex flex-col gap-0.5', title: tip + ' — click to show only these', style: { borderTop: '3px solid ' + (bad ? '#DC2626' : on ? 'var(--accent)' : 'var(--border-2)'), outline: on ? '2px solid var(--accent)' : 'none' }, onclick: () => { S.grp = on ? '' : k; S.label = ''; mountApp(); } },
        el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: bad ? { color: '#DC2626' } : muted }, t),
        el('div', { class: 'text-lg font-black tabular-nums', style: bad ? { color: '#DC2626' } : {} }, usd0(v)),
        el('div', { class: 'text-[10px] tabular-nums', style: muted }, fmt.int(a.length) + ' charge' + (a.length === 1 ? '' : 's') + (total ? ' · ' + Math.round(v / total * 100) + '%' : ''))); }).filter(Boolean));

  // The pick, in place (admins): the same rule Spend setup saves.
  const chanOpts = typeof spqChannelOptions === 'function' ? spqChannelOptions() : [];
  const pick = (r) => { const L = r.L, ym = r.ym, why = L.prov === SPQ_SKIP ? spqSkipWhy(ym, L) : '';
    const cur = !L.prov ? '' : L.prov === SPQ_SKIP ? SPQ_SKIP + ':' + why : L.prov === SPQ_TOOLS ? SPQ_TOOLS : L.prov;
    return el('select', { class: 'rounded-md border px-1.5 py-0.5 text-[11px]', style: Object.assign({ maxWidth: '190px' }, selSt, L.prov ? {} : { borderColor: '#DC2626' }), title: 'Applies to every charge from this payee with this memo, in every month — the same rule as Spend setup',
      onchange: (e) => { const v = e.target.value; if (!v) return; if (v.indexOf(SPQ_SKIP + ':') === 0) { spqSetSkip(ym, L, v.slice(SPQ_SKIP.length + 1), false); return; } spqSetRule(ym, L, v, false); } },
      el('option', { value: '', selected: !cur, disabled: true }, 'What is this charge?'),
      el('optgroup', { label: 'Marketing — which channel' }, ...[...new Set(chanOpts.concat(L.prov && L.prov !== SPQ_SKIP && L.prov !== SPQ_TOOLS ? [L.prov] : []))].sort().map(c => el('option', { value: c, selected: cur === c }, c))),
      el('optgroup', { label: 'Marketing — agency' }, el('option', { value: SPQ_TOOLS, selected: cur === SPQ_TOOLS }, 'Agency (name it on Spend setup)')),
      el('optgroup', { label: 'Wages or incentives (still in CAC)' }, el('option', { value: SPQ_SKIP + ':Wages & consulting', selected: cur === SPQ_SKIP + ':Wages & consulting' }, 'Wages'), el('option', { value: SPQ_SKIP + ':Incentives', selected: cur === SPQ_SKIP + ':Incentives' }, 'Incentives')),
      el('optgroup', { label: 'Not an acquisition cost (left out)' }, el('option', { value: SPQ_SKIP + ':Technology', selected: cur === SPQ_SKIP + ':Technology' }, 'Technology'), el('option', { value: SPQ_SKIP + ':Other', selected: cur === SPQ_SKIP + ':Other' }, 'Other'))); };

  const th = (t, right, w) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0, width: w || '' } }, t);
  const tone = { ch: 'var(--text)', agency: 'var(--text)', wages: '#B45309', incent: '#B45309', wait: '#DC2626', none: '#DC2626', out: 'var(--text-muted)' };
  const offText = (o) => !o ? '' : o.slice(0, 3).map(([b, f]) => tc(b) + ' ' + Math.round(f * 100) + '%').join(' · ') + (o.length > 3 ? ' · +' + (o.length - 3) : '');
  const offTip = (r) => !r.offices ? '' : 'This channel’s dollars for ' + mon(r.ym) + ' go to: ' + r.offices.map(([b, f]) => tc(b) + ' ' + (f * 100).toFixed(1) + '% (' + usd0(r.L.amt * f) + ' of this charge)').join(', ');
  const MAX = 500;
  const csv = () => _reportingCsvDownload('quickbooks-marketing-lines-' + (S.month || S.year) + '.csv',
    ['Month', 'Day', 'Payee', 'Memo', 'QuickBooks account', 'Amount', 'Counted as', 'Why', 'Offices'],
    shown.map(r => [r.ym, r.L.day, r.L.payee, r.L.memo, r.L.acctLeaf, r.L.amt.toFixed(2), r.label, r.L.how || '', (r.offices || []).map(([b, f]) => tc(b) + ' ' + (f * 100).toFixed(1) + '%').join('; ')]));
  const table = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3 flex items-center gap-2 flex-wrap' },
      el('h3', { class: 'text-base font-bold' }, 'QuickBooks lines · ' + (S.month ? new Date(Number(S.month.slice(0, 4)), Number(S.month.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : S.year)),
      el('span', { class: 'text-[11px]', style: muted }, fmt.int(shown.length) + ' of ' + fmt.int(rows.length) + ' charges · ' + usd0(sumOf(shown))),
      el('span', { class: 'ml-auto' }),
      el('input', { type: 'search', placeholder: 'Search payee, memo, channel…', value: S.q || '', 'data-spl': 'q', class: 'rounded-lg border px-2 py-1 text-[11px]', style: Object.assign({ width: '210px' }, selSt),
        oninput: (e) => { S.q = e.target.value; clearTimeout(mktgSpendLedgerView._t); mktgSpendLedgerView._t = setTimeout(() => { mountApp(); const b = document.querySelector('[data-spl="q"]'); if (b) { b.focus(); try { b.setSelectionRange(b.value.length, b.value.length); } catch (err) { /* fine */ } } }, 250); } }),
      sel(S.year, years.map(y => [y, y]), (v) => { S.year = v; S.month = null; }),
      sel(S.month, [['', 'All of ' + S.year], ...yms.slice().reverse().map(k => [k, mon(k) + ' ' + k.slice(0, 4)])], (v) => { S.month = v; }),
      sel(S.label, [['', 'Every bucket'], ...labels.map(l => [l, l])], (v) => { S.label = v; }, 'Show one channel or bucket'),
      sel(S.sort || 'date', [['date', 'Newest first'], ['amt', 'Largest first']], (v) => { S.sort = v; }),
      el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)' }, onclick: csv }, '↓ CSV')),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)', maxHeight: '70vh', overflowY: 'auto' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Date'), th('Payee'), th('Memo'), th('QuickBooks account'), th('Amount', true), th('Counted as'), th('Why it landed there'), th('Offices'))),
      el('tbody', {},
        ...shown.slice(0, MAX).map(r => { const L = r.L;
          return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: r.grp === 'none' || r.grp === 'wait' ? 'rgba(220,38,38,.05)' : undefined } },
            el('td', { class: 'px-3 py-1.5 whitespace-nowrap tabular-nums', style: muted }, mon(r.ym) + ' ' + (L.day || '')),
            el('td', { class: 'px-3 py-1.5 font-semibold', style: { maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: L.payee }, L.payee || '—', L.journal ? el('span', { class: 'ml-1 text-[9px] uppercase', style: subtle, title: 'A journal entry, not a card or bill' }, 'journal') : null),
            el('td', { class: 'px-3 py-1.5', style: Object.assign({ maxWidth: '260px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, muted), title: L.memo }, L.memo || ''),
            el('td', { class: 'px-3 py-1.5 whitespace-nowrap', style: muted }, L.acctLeaf || ''),
            el('td', { class: 'px-3 py-1.5 text-right tabular-nums whitespace-nowrap font-semibold', style: { color: L.amt < 0 ? '#15803D' : undefined } }, usd(L.amt)),
            el('td', { class: 'px-3 py-1.5 whitespace-nowrap' }, admin ? pick(r) : el('span', { class: 'font-semibold', style: { color: tone[r.grp] } }, r.label), admin && r.L.gpool ? el('div', { class: 'text-[10px]', style: muted }, 'Google pool') : null),
            el('td', { class: 'px-3 py-1.5 text-[11px]', style: Object.assign({ maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, muted), title: L.how || '' }, L.how || (r.grp === 'none' ? 'Nothing recognised the payee' : '')),
            el('td', { class: 'px-3 py-1.5 text-[11px] whitespace-nowrap', style: muted, title: offTip(r) }, offText(r.offices) || (r.grp === 'ch' || r.grp === 'agency' ? '—' : ''))); }),
        shown.length ? el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
          el('td', { class: 'px-3 py-2 font-black', colspan: 4 }, 'Total shown'), el('td', { class: 'px-3 py-2 text-right tabular-nums font-black' }, usd(sumOf(shown))), el('td', { colspan: 3 })) : null))),
    shown.length > MAX ? el('div', { class: 'px-5 py-2 text-[10px] border-t', style: Object.assign({ borderColor: 'var(--border)' }, subtle) }, 'Showing the first ' + MAX + ' of ' + fmt.int(shown.length) + ' — narrow the month or the bucket, or use the CSV for all of them.') : null,
    !shown.length ? el('div', { class: 'px-5 py-6 text-center text-[11px]', style: muted }, 'No charges match.') : null);
  return el('div', { class: 'flex flex-col gap-4' }, tiles, table);
}
