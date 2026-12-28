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
  if (!isAdminRole(state.profile && state.profile.role)) return el('div', { class: 'card p-6 text-sm', style: muted }, 'QuickBooks is for admins.');
  const P = state.reportingIsSpendPayee;
  const allYms = P && P.lines ? Object.keys(P.lines).filter(k => /^\d{4}-\d{2}$/.test(k)).sort() : [];
  if (!allYms.length) return el('div', { class: 'card p-6 text-sm', style: muted }, 'No QuickBooks marketing charges are loaded. They load on the live site from the QuickBooks connection; this page fills as soon as they are in.');
  const S = state._spl || (state._spl = {}); S.label = ''; S.sort = 'date';   // bucket and sort pickers are gone (Dec 23 2026): nothing hidden keeps narrowing or re-sorting the view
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
      let grp, label, offices = null, r0why = '';
      // Everything that is not ad spend on a channel or an agency sits in one Other bucket (per Isaac, Dec 28 2026: "assign all
      // charges that you can to channels, and then everything else can sit inside Other ... I want to make sure marketing stays
      // clean with JUST ad spend"). The row keeps what kind of Other it is; wages and incentives still count in CAC as before.
      // (Dec 28 2026, second pass: "just unassigned at the top still, and then just an other row" — a charge nothing
      // recognises stays Unassigned on top until it is picked; every pick that is not ad spend is one Other row.)
      if (!L.prov) { grp = 'none'; label = 'Unassigned'; }
      else if (L.prov === SPQ_SKIP) { const why = /^Sellify/.test(String(L.how || '')) ? 'Sellify' : spqSkipWhy(ym, L);
        grp = 'out'; r0why = why; label = 'Other'; }
      else if (L.prov === SPQ_TOOLS) { grp = 'agency'; const a = typeof spqAgencyOf === 'function' ? spqAgencyOf(ym, L) : ''; label = 'Agency' + (a && a !== SPQ_AG_NONE ? ' · ' + a : ''); offices = share(SPQ_TOOLS); }
      else if (L.gpool) { grp = 'ch'; label = 'Google (Local Services, then Ads)'; offices = gShare; }
      else { grp = 'ch'; label = L.prov; offices = share(L.prov); if (!offices && /waiting/.test(String(L.how || ''))) grp = 'wait'; }
      rows.push({ ym, L, grp, label, offices, why: r0why });
    }
  }
  const GROUPS = [['ch', 'Channels', 'Ad spend placed on a channel'], ['agency', 'Agency', 'Agency fees, spread with the media'],
    ['wait', 'Waiting on an office', 'On a channel, but nothing says which offices yet'], ['none', 'Unassigned', 'Nothing recognised the charge yet — pick what it is'], ['out', 'Other', 'Booked to Advertising & Marketing but not ad spend: wages, incentives, technology, recruiting, anything not recognised. Copy the list for the controller to move it out']];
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
    const ag = L.prov === SPQ_TOOLS && typeof spqAgencyOf === 'function' ? spqAgencyOf(ym, L) : '';
    const cur = !L.prov ? '' : L.prov === SPQ_SKIP ? SPQ_SKIP + ':' + why : L.prov === SPQ_TOOLS ? (ag && ag !== SPQ_AG_NONE ? SPQ_AG + ag : SPQ_TOOLS) : L.prov;
    // The whole pick lives here now (per Isaac, Nov 30 — Spend setup only shows assigned spend): channels and a new
    // channel, the named agencies and a new one, wages, incentives, or not an acquisition cost. Same saved rules.
    // Just this charge (per Isaac, Dec 23 2026: "i need a way to reassign individual charges too" — a recruiting charge on a
    // Facebook ad account). A pick normally applies to every charge from the payee; ticking "only this" saves it for this one
    // charge, and a charge with its own pick offers the way back to the payee's.
    const lk = [r.ym, L.day, L.payee, L.memo, L.amt, L.txn].join('|'), own = /this charge only/.test(String(L.how || '')), OO = state._splOnly || (state._splOnly = {});
    const only = OO[lk] != null ? OO[lk] : own;
    const selEl = el('select', { class: 'rounded-md border px-1.5 py-0.5 text-[11px]', style: Object.assign({ maxWidth: '190px' }, selSt, L.prov ? {} : { borderColor: '#DC2626' }, own ? { borderColor: 'var(--accent)' } : {}), title: only ? 'Applies to this one charge only' : 'Applies to every charge from this payee, in every month — saved for everyone. Tick “only this” to change just this charge.',
      onchange: (e) => { let v = e.target.value; if (!v) return;
        if (v === '__clear') { delete OO[lk]; spqClearLine(ym, L); return; }
        if (v === SPQ_AG_NEW) { const n = window.prompt('Agency name (e.g. ROR, Incline Marketing):'); if (!n || !n.trim()) { mountApp(); return; } spqSetAgency(ym, L, n, only); return; }
        if (v.indexOf(SPQ_AG) === 0) { spqSetAgency(ym, L, v.slice(SPQ_AG.length), only); return; }
        if (v.indexOf(SPQ_SKIP + ':') === 0) { spqSetSkip(ym, L, v.slice(SPQ_SKIP.length + 1), only); return; }
        spqSetRule(ym, L, v, only); } },
      el('option', { value: '', selected: !cur, disabled: true }, 'What is this charge?'),
      own ? el('option', { value: '__clear' }, '\u21A9 Same as this payee\u2019s other charges') : null,
      el('optgroup', { label: 'Marketing — which channel' }, ...[...new Set(chanOpts.concat(L.prov && L.prov !== SPQ_SKIP && L.prov !== SPQ_TOOLS ? [L.prov] : []))].sort().map(c => el('option', { value: c, selected: cur === c }, c))),   // no "+ New channel" (per Isaac, Nov 30): channels come from FieldRoutes on their own
      el('optgroup', { label: 'Marketing — agency (spread with the media)' },
        ...(typeof spqAgencies === 'function' ? spqAgencies() : []).map(a => el('option', { value: SPQ_AG + a, selected: cur === SPQ_AG + a }, a)),
        cur === SPQ_TOOLS ? el('option', { value: SPQ_TOOLS, selected: true }, 'Agency — not named yet') : null,
        el('option', { value: SPQ_AG_NEW }, '+ New agency…')),
      el('optgroup', { label: 'Wages or incentives (still in CAC)' }, el('option', { value: SPQ_SKIP + ':Wages & consulting', selected: cur === SPQ_SKIP + ':Wages & consulting' }, 'Wages'), el('option', { value: SPQ_SKIP + ':Incentives', selected: cur === SPQ_SKIP + ':Incentives' }, 'Incentives')),
      el('optgroup', { label: 'Not an acquisition cost (left out)' }, el('option', { value: SPQ_SKIP + ':Technology', selected: cur === SPQ_SKIP + ':Technology' }, 'Technology'), el('option', { value: SPQ_SKIP + ':Other', selected: cur === SPQ_SKIP + ':Other' }, 'Other')));
    return el('span', { class: 'inline-flex items-center', 'data-spl-pick': '1', style: { gap: '6px' } }, selEl,
      el('label', { class: 'inline-flex items-center text-[10px] whitespace-nowrap', title: 'Change only this charge, not every charge from ' + (L.payee || 'this payee'), style: { gap: '3px', color: only ? 'var(--accent)' : 'var(--text-muted)', cursor: 'pointer' } },
        el('input', { type: 'checkbox', 'data-spl-only': '1', checked: only, onchange: (e) => { OO[lk] = e.target.checked; } }), 'only this')); };

  const th = (t, right, w) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0, width: w || '' } }, t);
  const tone = { ch: 'var(--text)', agency: 'var(--text)', wait: '#DC2626', out: '#A9441F' };
  const offText = (o) => !o ? '' : o.slice(0, 3).map(([b, f]) => tc(b) + ' ' + Math.round(f * 100) + '%').join(' · ') + (o.length > 3 ? ' · +' + (o.length - 3) : '');
  const offTip = (r) => !r.offices ? '' : 'This channel’s dollars for ' + mon(r.ym) + ' go to: ' + r.offices.map(([b, f]) => tc(b) + ' ' + (f * 100).toFixed(1) + '% (' + usd0(r.L.amt * f) + ' of this charge)').join(', ');
  const MAX = 500;
  const csv = () => _reportingCsvDownload('quickbooks-marketing-lines-' + (S.month || S.year) + '.csv',
    ['Month', 'Day', 'Payee', 'Memo', 'QuickBooks account', 'Amount', 'Counted as', 'Why', 'Offices'],
    shown.map(r => [r.ym, r.L.day, r.L.payee, r.L.memo, r.L.acctLeaf, r.L.amt.toFixed(2), r.label, r.L.how || '', (r.offices || []).map(([b, f]) => tc(b) + ' ' + (f * 100).toFixed(1) + '%').join('; ')]));
  // Controller list (per Isaac, Dec 23 2026: "i can pass this on at month end before the books close to our controller and just
  // have him go and fix all those charges"): the charges in view booked to marketing that the app counts as something else —
  // wages, incentives, not an acquisition cost — plus any charge given its own pick ("only this"), with what each should be.
  // Every Other charge (Dec 28 2026: the controller moves all of them out of Advertising & Marketing, so marketing is just ad spend).
  const ctlRows = rows.filter(r => r.grp === 'out');
  const shouldBe = (r) => ({ 'Wages & consulting': 'Wages / consulting', 'Incentives': 'Employee incentives', 'Technology': 'Software / technology', 'Recruiting': 'Recruiting', 'Sellify': 'Technician campaign (Sellify)' })[r.why] || 'Not ad spend \u2014 please classify';
  // Copy for the controller (per Isaac, Dec 28 2026: "give me a copy link where I can copy those charges, send them to the
  // controller just through email"): a table that pastes into an email as a table (and as tab-separated text anywhere else).
  const ctlCopy = async () => {
    const list = ctlRows.slice().sort((a, b) => (a.ym + String(a.L.day).padStart(2, '0')).localeCompare(b.ym + String(b.L.day).padStart(2, '0')));
    const per = S.month ? new Date(Number(S.month.slice(0, 4)), Number(S.month.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'All of ' + S.year;
    const head = ['Date', 'Payee', 'Memo', 'QuickBooks account now', 'Amount', 'Move to'];
    const cells = list.map(r => [r.ym.slice(5, 7) + '/' + String(r.L.day || '').padStart(2, '0') + '/' + r.ym.slice(0, 4), r.L.payee || '', r.L.memo || '', 'Advertising & Marketing' + (r.L.acctLeaf ? ':' + r.L.acctLeaf : ''), usd(r.L.amt), shouldBe(r)]);
    const intro = per + ': please move ' + (list.length === 1 ? 'this charge' : 'these ' + list.length + ' charges') + ' (' + usd(sumOf(list)) + ') out of Advertising & Marketing so it holds ad spend only.';
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const td = (t, right, b) => '<td style="border:1px solid #ccc;padding:4px 8px;' + (right ? 'text-align:right;' : '') + (b ? 'font-weight:bold;' : '') + '">' + esc(t) + '</td>';
    const html = '<p>' + esc(intro) + '</p><table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px"><tr>' + head.map(h => '<th style="border:1px solid #ccc;padding:4px 8px;background:#f2f2f2;text-align:left">' + esc(h) + '</th>').join('') + '</tr>'
      + cells.map(c => '<tr>' + c.map((v, k) => td(v, k === 4)).join('') + '</tr>').join('') + '<tr>' + td('Total', false, true) + td('') + td('') + td('') + td(usd(sumOf(list)), true, true) + td('') + '</tr></table>';
    const text = intro + '\n\n' + [head].concat(cells, [['Total', '', '', '', usd(sumOf(list)), '']]).map(c => c.join('\t')).join('\n');
    try {
      if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      else await navigator.clipboard.writeText(text);
      toast('Copied ' + list.length + ' charges (' + usd0(sumOf(list)) + ') \u2014 paste it into the email to the controller', 'success');
    } catch (e) { window.prompt('Copy the list for the controller', text); }
  };
  const ctlCsv = () => _reportingCsvDownload('controller-reclass-' + (S.month || S.year) + '.csv',
    ['Date', 'Payee', 'Memo', 'QuickBooks account now', 'Amount', 'Should be', 'Note'],
    ctlRows.slice().sort((a, b) => (a.ym + String(a.L.day).padStart(2, '0')).localeCompare(b.ym + String(b.L.day).padStart(2, '0'))).map(r => [r.ym + '-' + String(r.L.day || '').padStart(2, '0'), r.L.payee, r.L.memo, r.L.acctLeaf, r.L.amt.toFixed(2), shouldBe(r), r.L.journal ? 'journal entry' : '']));
  const ctlCopyBtn = () => el('button', { type: 'button', 'data-spl-ctlcopy': '1', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--accent)', color: 'var(--accent)', opacity: ctlRows.length ? '1' : '.5' }, disabled: ctlRows.length ? null : true,
    title: 'Copy the Other charges as a table to paste into an email to the controller', onclick: ctlCopy }, '\u29C9 Copy for controller' + (ctlRows.length ? ' \u00b7 ' + usd0(sumOf(ctlRows)) : ''));
  const ctlBtn = () => el('button', { type: 'button', 'data-spl-ctl': '1', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)', opacity: ctlRows.length ? '1' : '.5' }, disabled: ctlRows.length ? null : true,
    title: ctlRows.length ? ctlRows.length + ' charge' + (ctlRows.length === 1 ? '' : 's') + ' (' + usd0(sumOf(ctlRows)) + ') to reclass before the books close' : 'Nothing to reclass in this view', onclick: ctlCsv }, '\u2193 Controller list' + (ctlRows.length ? ' \u00b7 ' + ctlRows.length : ''));
  const rowOf = r => { const L = r.L;
          return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: r.grp === 'none' || r.grp === 'wait' ? 'rgba(220,38,38,.05)' : undefined } },
            el('td', { class: 'px-3 py-1.5 whitespace-nowrap tabular-nums', style: muted }, mon(r.ym) + ' ' + (L.day || '')),
            el('td', { class: 'px-3 py-1.5 font-semibold', style: { maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: L.payee }, L.payee || '—', L.journal ? el('span', { class: 'ml-1 text-[9px] uppercase', style: subtle, title: 'A journal entry, not a card or bill' }, 'journal') : null),
            el('td', { class: 'px-3 py-1.5', style: Object.assign({ maxWidth: '260px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, muted), title: L.memo }, L.memo || ''),
            el('td', { class: 'px-3 py-1.5 whitespace-nowrap', style: muted }, L.acctLeaf || ''),
            el('td', { class: 'px-3 py-1.5 text-right tabular-nums whitespace-nowrap font-semibold', style: { color: L.amt < 0 ? '#5F6C5B' : undefined } }, usd(L.amt)),
            el('td', { class: 'px-3 py-1.5 whitespace-nowrap' }, admin ? pick(r) : el('span', { class: 'font-semibold', style: { color: tone[r.grp] } }, r.label), admin && r.L.gpool ? el('div', { class: 'text-[10px]', style: muted }, 'Google pool') : null),
            el('td', { class: 'px-3 py-1.5 text-[11px]', style: Object.assign({ maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, muted), title: L.how || '' }, L.how || (r.grp === 'none' ? 'Nothing recognised the payee' : '')),
            el('td', { class: 'px-3 py-1.5 text-[11px] whitespace-nowrap', style: muted, title: offTip(r) }, offText(r.offices) || (r.grp === 'ch' || r.grp === 'agency' ? '—' : ''))); };
  // ── Phone layout (per Isaac, Dec 12 2026, from the "QuickBooks tab on a phone" mockups: "do a again"). Each charge
  // is a block instead of an eight-column row: payee and amount, date · memo · account, the same Counted as picker
  // full width, then why it landed there and its offices. Same picker, same saved rules; desktop is untouched.
  const PH = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
  const PH_MAX = 100;
  const phRow = r => { const L = r.L, open = r.grp === 'none' || r.grp === 'wait', why = L.how || (r.grp === 'none' ? 'Nothing recognised the payee' : ''), offs = offText(r.offices);
    const p = admin ? pick(r) : null; if (p) { p.style.maxWidth = 'none'; p.style.width = '100%'; }
    return el('div', { 'data-spl-row': r.grp, style: { padding: '10px 14px', borderTop: '1px solid var(--border)', background: open ? 'rgba(220,38,38,.05)' : undefined } },
      el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px' } },
        el('span', { style: { fontSize: '13px', fontWeight: '700', minWidth: '0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: open ? '#DC2626' : undefined }, title: L.payee }, L.payee || '—', L.journal ? el('span', { class: 'ml-1 text-[9px] uppercase', style: subtle }, 'journal') : null),
        el('span', { class: 'tabular-nums', style: { fontSize: '13px', fontWeight: '700', flexShrink: '0', color: L.amt < 0 ? '#5F6C5B' : undefined } }, usd(L.amt))),
      el('div', { style: Object.assign({ fontSize: '11px', margin: '2px 0 6px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, muted), title: L.memo || '' }, [mon(r.ym) + ' ' + (L.day || ''), L.memo, L.acctLeaf].filter(Boolean).join(' · ')),
      p || el('div', { class: 'font-semibold', style: { fontSize: '12px', color: tone[r.grp] } }, r.label),
      why || offs || (admin && L.gpool) ? el('div', { style: Object.assign({ fontSize: '10px', marginTop: '4px' }, muted), title: offTip(r) }, [admin && L.gpool ? 'Google pool' : '', why, offs].filter(Boolean).join(' · ')) : null); };
  // Two tables, not one (per Isaac, Nov 30 — "under quickbooks lets make sure we separate out the differences"): what
  // still needs a pick sits on top in red — no channel yet, or on a channel with nothing saying which offices — and
  // everything already counted somewhere sits below. Search and the pickers narrow both.
  const toolbar = el('div', { class: 'card' },
    el('div', { class: 'px-5 py-3 flex items-center gap-2 flex-wrap' },
      el('h3', { class: 'card-h' }, 'QuickBooks · ' + (S.month ? new Date(Number(S.month.slice(0, 4)), Number(S.month.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : S.year)),
      el('span', { class: 'text-[11px]', style: muted }, fmt.int(shown.length) + ' of ' + fmt.int(rows.length) + ' charges · ' + usd0(sumOf(shown))),
      el('span', { class: 'ml-auto' }),
      el('input', { type: 'search', placeholder: 'Search payee, memo, channel…', value: S.q || '', 'data-spl': 'q', class: 'rounded-lg border px-2 py-1 text-[11px]', style: Object.assign({ width: '210px' }, selSt),
        oninput: (e) => { S.q = e.target.value; clearTimeout(mktgSpendLedgerView._t); mktgSpendLedgerView._t = setTimeout(() => { mountApp(); const b = document.querySelector('[data-spl="q"]'); if (b) { b.focus(); try { b.setSelectionRange(b.value.length, b.value.length); } catch (err) { /* fine */ } } }, 250); } }),
      sel(S.year, years.map(y => [y, y]), (v) => { S.year = v; S.month = null; }),
      sel(S.month, [['', 'All of ' + S.year], ...yms.slice().reverse().map(k => [k, mon(k) + ' ' + k.slice(0, 4)])], (v) => { S.month = v; }),
      // (Bucket and sort pickers removed per Isaac, Dec 23 2026; the Assigned table groups by source and search still narrows.)
      el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)' }, onclick: csv }, '↓ CSV'), ctlCopyBtn(), ctlBtn()));
  const phToolbar = !PH ? null : (() => { const full = (n) => { n.style.width = '100%'; n.style.minWidth = '0'; return n; };
    return el('div', { class: 'card', 'data-spl-phtool': '1', style: { padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px' } },
      el('div', { class: 'flex items-baseline gap-2 flex-wrap' }, el('h3', { class: 'card-h' }, 'QuickBooks · ' + (S.month ? new Date(Number(S.month.slice(0, 4)), Number(S.month.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : S.year)),
        el('span', { class: 'text-[11px]', style: muted }, fmt.int(shown.length) + ' of ' + fmt.int(rows.length) + ' charges · ' + usd0(sumOf(shown)))),
      full(el('input', { type: 'search', placeholder: 'Search payee, memo, channel…', value: S.q || '', 'data-spl': 'q', class: 'rounded-lg border px-2 py-1 text-[11px]', style: Object.assign({}, selSt),
        oninput: (e) => { S.q = e.target.value; clearTimeout(mktgSpendLedgerView._t); mktgSpendLedgerView._t = setTimeout(() => { mountApp(); const b = document.querySelector('[data-spl="q"]'); if (b) { b.focus(); try { b.setSelectionRange(b.value.length, b.value.length); } catch (err) { /* fine */ } } }, 250); } })),
      el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' } },
        full(sel(S.year, years.map(y => [y, y]), (v) => { S.year = v; S.month = null; })),
        full(sel(S.month, [['', 'All of ' + S.year], ...yms.slice().reverse().map(k => [k, mon(k) + ' ' + k.slice(0, 4)])], (v) => { S.month = v; })),
        ),
      el('div', { class: 'flex gap-2' }, el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)' }, onclick: csv }, '↓ CSV'), ctlCopyBtn(), ctlBtn())); })();
  const section = (title, note, list, bad) => el('div', { class: 'card overflow-hidden', style: bad ? { borderTop: '3px solid #DC2626' } : {} },
    el('div', { class: 'px-5 py-3 flex items-baseline gap-3 flex-wrap' },
      el('h3', { class: 'text-sm font-bold', style: bad ? { color: '#DC2626' } : {} }, title),
      el('span', { class: 'text-[11px] font-semibold tabular-nums' }, fmt.int(list.length) + ' charge' + (list.length === 1 ? '' : 's') + ' · ' + usd0(sumOf(list))),
      el('span', { class: 'text-[11px]', style: muted }, note),
      bad && list.some(r => r.grp === 'wait') ? el('button', { class: 'text-[11px] underline font-semibold', style: { color: 'var(--accent)' }, onclick: () => { state._mktSub = 'ledger'; mountApp(); } }, 'Set office splits on QuickBooks →') : null),
    list.length && PH ? el('div', { 'data-spl-phlist': '1' }, ...list.slice(0, S.phAll ? MAX : PH_MAX).map(phRow),
        el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderTop: '2px solid var(--text)', background: 'var(--card-2)', fontWeight: '900', fontSize: '13px' } }, 'Total', el('span', { class: 'tabular-nums' }, usd(sumOf(list)))),
        list.length > PH_MAX && !S.phAll ? el('button', { type: 'button', 'data-spl-more': '1', style: { display: 'block', width: '100%', padding: '10px 14px', textAlign: 'left', fontSize: '12px', fontWeight: '700', color: 'var(--accent)', borderTop: '1px solid var(--border)' }, onclick: () => { S.phAll = true; mountApp(); } }, 'Show ' + fmt.int(Math.min(list.length, MAX) - PH_MAX) + ' more') : null)
    : list.length ? el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)', maxHeight: '60vh', overflowY: 'auto' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Date'), th('Payee'), th('Memo'), th('QuickBooks account'), th('Amount', true), th('Counted as'), th('Why it landed there'), th('Offices'))),
      el('tbody', {}, ...list.slice(0, MAX).map(rowOf),
        el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
          el('td', { class: 'px-3 py-2 font-black', colspan: 4 }, 'Total'), el('td', { class: 'px-3 py-2 text-right tabular-nums font-black' }, usd(sumOf(list))), el('td', { colspan: 3 })))))
      : el('div', { class: 'px-5 py-4 text-[11px]', style: Object.assign({ borderTop: '1px solid var(--border)' }, muted) }, 'No charges match.'),
    list.length > MAX ? el('div', { class: 'px-5 py-2 text-[10px] border-t', style: Object.assign({ borderColor: 'var(--border)' }, subtle) }, 'Showing the first ' + MAX + ' of ' + fmt.int(list.length) + ' — narrow the month or the bucket, or use the CSV for all of them.') : null);
  const isOpen = (r) => r.grp === 'none' || r.grp === 'wait';
  const need = shown.filter(isOpen), done = shown.filter(r => !isOpen(r));
  const anyOpen = rows.some(isOpen);
  const needCard = need.length || anyOpen ? section('Not assigned yet', 'Missing from channel spend and CAC until you pick what each one is — or, for a channel waiting on an office, until its split is set on the Spend tab', need, true)
    : el('div', { class: 'card px-5 py-3 text-[11px] font-semibold', style: { color: '#5F6C5B' } }, 'Every charge in this view is assigned.');
  // Assigned, condensed (per Isaac, Dec 21 2026: "turn those into condensed tables by FieldRoutes source and then I can click into
  // it and see an expanded table of the charges tied to that source"): one row per channel or bucket with its charges, dollars,
  // share and offices; click a row for its charges, with the same pickers. A search or a bucket filter opens every row it matches.
  const OPEN = state._splOpen || (state._splOpen = {}), auto = !!(q || S.label);
  const grouped = (list) => { const G = new Map();
    for (const r of list) { const g = G.get(r.label) || G.set(r.label, { label: r.label, grp: r.grp, rows: [], amt: 0, offs: {}, last: '' }).get(r.label); g.rows.push(r); g.amt += r.L.amt;
      for (const [b, f] of (r.offices || [])) g.offs[b] = (g.offs[b] || 0) + r.L.amt * f; const k = r.ym + '-' + String(r.L.day || '').padStart(2, '0'); if (k > g.last) g.last = k; }
    const gs = [...G.values()].sort((x, y) => ((x.grp === 'out') - (y.grp === 'out')) || (y.amt - x.amt)), T = sumOf(list) || 1;   // Other sits below every attributed channel (per Isaac, Dec 28 2026)
    // New revenue and ROAS for the same months (per Isaac, Dec 23 2026): FieldRoutes new revenue attributed to the channel,
    // the Marketing dashboard's rule (mklMonth → ch[channel].cv), summed over the months in view. Google's pool reads
    // Google Local Services + Google Ads. Agency, wages, incentives and left-out buckets have no revenue of their own.
    const _rev = (() => { const by = {}; for (const ym of scope) { let D = null; try { D = typeof mklMonth === 'function' ? mklMonth(ym) : null; } catch (e) { D = null; } if (!D || !D.ch) continue; for (const k in D.ch) by[k] = (by[k] || 0) + (Number(D.ch[k].cv) || 0); } return by; })();
    const revOf = (g) => g.grp !== 'ch' && g.grp !== 'wait' ? null : g.label === 'Google (Local Services, then Ads)' ? (_rev['Google Local Services'] || 0) + (_rev['Google Ads'] || 0) : (_rev[g.label] != null ? _rev[g.label] : 0);
    const roasTxt = (rv, amt) => rv == null || !(amt > 0) ? '\u2014' : (rv / amt).toFixed(2) + 'x';
    const _revT = gs.reduce((t, g) => t + (revOf(g) || 0), 0);
    // Google's pooled charges, split the way the channel totals are (per Isaac, Dec 23 2026: "is there no way for you to
    // distinguish the costs between the two"): QuickBooks' card lines don't say which, so Local Services takes its platform
    // spend first (capped at what QuickBooks paid Google) and Google Ads is the rest — the same split the Dashboard uses.
    const _gSplit = (() => { let lsa = 0, pool = 0; for (const ym of scope) { let A = null; try { A = spqAllocMonth(ym); } catch (e) { A = null; } if (!A) continue;
      const pl = A.lines.filter(L => L.gpool), pa = pl.reduce((t, L) => t + L.amt, 0); if (!(pa > 0)) continue;
      const own = A.lines.filter(L => !L.gpool && L.prov === 'Google Local Services').reduce((t, L) => t + L.amt, 0);
      pool += pa; lsa += Math.max(0, Math.min(pa, ((A.byProv['Google Local Services'] || {}).amt || 0) - own)); }
      return pool > 0 ? { lsa, ppc: pool - lsa } : null; })();
    const offTxt = (g) => { const e = Object.entries(g.offs).filter(([, v]) => v > 0.5).sort((x, y) => y[1] - x[1]), t = e.reduce((a, [, v]) => a + v, 0); return t > 0 ? e.slice(0, 3).map(([b, v]) => tc(b) + ' ' + Math.round(v / t * 100) + '%').join(' \u00b7 ') + (e.length > 3 ? ' \u00b7 +' + (e.length - 3) : '') : ''; };
    const lastTxt = (g) => g.last ? mon(g.last.slice(0, 7)) + ' ' + Number(g.last.slice(8, 10) || 0) : '';
    const tog = (g) => { OPEN[g.label] = !OPEN[g.label]; mountApp(); };
    const head = el('div', { class: 'px-5 py-3 flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'text-sm font-bold' }, 'Assigned'),
      el('span', { class: 'text-[11px] font-semibold tabular-nums' }, fmt.int(list.length) + ' charge' + (list.length === 1 ? '' : 's') + ' \u00b7 ' + usd0(sumOf(list)) + ' \u00b7 ' + gs.length + ' source' + (gs.length === 1 ? '' : 's')),
      PH ? null : el('span', { class: 'text-[11px]', style: muted }, 'By FieldRoutes source and bucket. Click one for its charges'),
      gs.length > 1 && !auto ? el('button', { type: 'button', class: 'ml-auto text-[11px] underline font-semibold', style: { color: 'var(--accent)' }, onclick: () => { const all = gs.every(g => OPEN[g.label]); gs.forEach(g => { OPEN[g.label] = !all; }); mountApp(); } }, gs.every(g => OPEN[g.label]) ? 'Collapse all' : 'Expand all') : null);
    if (!list.length) return el('div', { class: 'card overflow-hidden' }, head, el('div', { class: 'px-5 py-4 text-[11px]', style: Object.assign({ borderTop: '1px solid var(--border)' }, muted) }, 'No charges match.'));
    if (PH) return el('div', { class: 'card overflow-hidden', 'data-spl-groups': '1' }, head, ...gs.map(g => { const op = auto || !!OPEN[g.label];
      return el('div', { style: { borderTop: '1px solid var(--border)' } },
        el('button', { type: 'button', 'data-spl-group': g.label, style: { display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px', padding: '10px 14px', textAlign: 'left' }, onclick: () => tog(g) },
          el('span', { style: { minWidth: '0' } }, el('span', { style: { fontSize: '13px', fontWeight: '700', color: tone[g.grp] } }, (op ? '\u25BE ' : '\u25B8 ') + g.label), el('div', { style: Object.assign({ fontSize: '10px' }, muted) }, fmt.int(g.rows.length) + ' charge' + (g.rows.length === 1 ? '' : 's') + (revOf(g) != null ? ' \u00b7 ' + usd0(revOf(g)) + ' new rev \u00b7 ' + roasTxt(revOf(g), g.amt) : '') + (offTxt(g) ? ' \u00b7 ' + offTxt(g) : ''))),
          el('span', { class: 'tabular-nums', style: { fontSize: '13px', fontWeight: '800', flexShrink: '0' } }, usd(g.amt))),
        op ? el('div', { style: { background: 'var(--card-2)' } }, ...g.rows.slice(0, PH_MAX).map(phRow)) : null); }),
      el('div', { style: { display: 'flex', justifyContent: 'space-between', padding: '10px 14px', borderTop: '2px solid var(--text)', background: 'var(--card-2)', fontWeight: '900', fontSize: '13px' } }, 'Total', el('span', { class: 'tabular-nums' }, usd(sumOf(list)))));
    const gth = (t, r) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
    const body = gs.flatMap(g => { const op = auto || !!OPEN[g.label];
      const row = el('tr', { class: 'border-t cursor-pointer', 'data-spl-group': g.label, style: { borderColor: 'var(--border)', background: op ? 'var(--card-2)' : undefined }, onclick: () => tog(g) },
        el('td', { class: 'px-3 py-2 whitespace-nowrap font-bold', style: { color: tone[g.grp] } }, (op ? '\u25BE ' : '\u25B8 ') + g.label),
        el('td', { class: 'px-3 py-2 text-right tabular-nums' }, fmt.int(g.rows.length)),
        el('td', { class: 'px-3 py-2 text-right tabular-nums font-bold' }, usd(g.amt)),
        el('td', { class: 'px-3 py-2 text-right tabular-nums', style: muted }, Math.round(g.amt / T * 100) + '%'),
        (() => { const rv = revOf(g); return el('td', { class: 'px-3 py-2 text-right tabular-nums', 'data-spl-rev': g.label }, rv == null ? '\u2014' : usd0(rv)); })(),
        (() => { const rv = revOf(g), x = rv != null && g.amt > 0 ? rv / g.amt : null; return el('td', { class: 'px-3 py-2 text-right tabular-nums font-bold', style: { color: x == null ? 'var(--text-muted)' : x >= 1 ? '#5F6C5B' : '#DC2626' } }, roasTxt(rv, g.amt)); })(),
        el('td', { class: 'px-3 py-2 text-[11px] whitespace-nowrap', style: muted }, offTxt(g) || '\u2014'),
        el('td', { class: 'px-3 py-2 text-[11px] whitespace-nowrap tabular-nums', style: muted }, lastTxt(g)));
      const _gsub = g.label === 'Google (Local Services, then Ads)' && _gSplit ? [['Google Local Services', _gSplit.lsa, 'its platform spend, matched first'], ['Google Ads', _gSplit.ppc, 'the rest of what QuickBooks paid Google']].map(([nm, amt, how]) => { const rv = _rev[nm] || 0, x = amt > 0 ? rv / amt : null;
        return el('tr', { 'data-spl-gsplit': nm, style: { borderTop: '1px dotted var(--border)' } },
          el('td', { class: 'px-3 py-1.5 whitespace-nowrap text-[11px]', style: { paddingLeft: '30px' }, title: how }, nm, el('span', { class: 'ml-2 text-[10px]', style: muted }, how)),
          el('td', {}), el('td', { class: 'px-3 py-1.5 text-right tabular-nums text-[11px] font-semibold' }, usd(amt)), el('td', { class: 'px-3 py-1.5 text-right tabular-nums text-[11px]', style: muted }, Math.round(amt / T * 100) + '%'),
          el('td', { class: 'px-3 py-1.5 text-right tabular-nums text-[11px]' }, usd0(rv)),
          el('td', { class: 'px-3 py-1.5 text-right tabular-nums text-[11px] font-bold', style: { color: x == null ? 'var(--text-muted)' : x >= 1 ? '#5F6C5B' : '#DC2626' } }, x == null ? '\u2014' : x.toFixed(2) + 'x'), el('td', { colspan: 2 })); }) : [];
      if (!op) return [row, ..._gsub];
      const inner = el('tr', { 'data-spl-charges': g.label }, el('td', { colspan: 8, style: { padding: '0 0 8px 24px', background: 'var(--card-2)' } },
        el('div', { class: 'scroll-x', style: { maxHeight: '50vh', overflowY: 'auto', background: 'var(--card)', border: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
          el('thead', {}, el('tr', {}, th('Date'), th('Payee'), th('Memo'), th('QuickBooks account'), th('Amount', true), th('Counted as'), th('Why it landed there'), th('Offices'))),
          el('tbody', {}, ...g.rows.slice(0, MAX).map(rowOf))))));
      return [row, ..._gsub, inner]; });
    return el('div', { class: 'card overflow-hidden', 'data-spl-groups': '1' }, head,
      el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, gth('Source'), gth('Charges', true), gth('Amount', true), gth('Share', true), gth('New revenue', true), gth('ROAS', true), gth('Offices'), gth('Latest charge'))),
        el('tbody', {}, ...body, el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
          el('td', { class: 'px-3 py-2 font-black' }, 'Total'), el('td', { class: 'px-3 py-2 text-right tabular-nums font-black' }, fmt.int(list.length)), el('td', { class: 'px-3 py-2 text-right tabular-nums font-black' }, usd(sumOf(list))), el('td', {}),
          el('td', { class: 'px-3 py-2 text-right tabular-nums font-black' }, usd0(_revT)), el('td', { class: 'px-3 py-2 text-right tabular-nums font-black', title: 'Channel new revenue \u00f7 every assigned charge in view (agency and other buckets included)' }, roasTxt(_revT, sumOf(list))), el('td', { colspan: 2 }))))));
  };
  return el('div', { class: 'flex flex-col gap-4' }, tiles, phToolbar || toolbar, needCard, grouped(done));
}
