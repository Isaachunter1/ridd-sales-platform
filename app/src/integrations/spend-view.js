// ┌─ src/integrations/spend-view.js ─────────────────────────────────────────
// │ Marketing → Spend (per Isaac, Nov 16 — "spend by channel and by market in
// │ the SIMPLEST way possible"). One year at a time, Jan–Dec across:
// │   1. Spend by channel — QuickBooks Advertising & Marketing dollars, each
// │      payee under its channel (a pick is remembered for every month).
// │   2. Spend by market  — the same dollars split across markets. Each channel
// │      splits one way: the platform's own spend by market (Google / Facebook
// │      through Windsor), GoHighLevel leads by market, evenly, or all to one
// │      market. Auto = platform → uploaded breakout → GHL leads → even.
// │   3. Wages — every Inside Sales rep by month, typed in from payroll.
// │   4. QuickBooks lines — folded away; fix one charge's channel there.
// │ The engine is spend-qbo.js (spqAllocMonth). Columns always add up to
// │ QuickBooks to the cent, so the By-market table IS the month-end entry.
// │ Part of the app.js bundle (app/src/bundle.order.js).
// └────────────────────────────────────────────────────────────────────────
function mktgSpendView() {
  if (typeof reportingLoadQboSpend === 'function') reportingLoadQboSpend();
  if (typeof ghlLoadLeads === 'function') ghlLoadLeads();
  const m = _spqStore();
  // The year bar at the top of Marketing drives this tab (per Isaac, Nov 16): the open year shows through the
  // current month; a past year shows all twelve. The QuickBooks lines card shows that month.
  const year = typeof _mktgYearSel === 'function' ? Number(_mktgYearSel()) : new Date().getFullYear();
  const _now = new Date(); const ym = year === _now.getFullYear() ? year + '-' + String(_now.getMonth() + 1).padStart(2, '0') : year + '-12';
  state._mktCtrlMonth = ym;
  if (typeof reportingLoadAdSpend === 'function') reportingLoadAdSpend(year);
  const admin = isAdminRole(state.profile?.role);
  const muted = { color: 'var(--text-muted)' };
  const usd = (v) => (v < 0 ? '−' : '') + '$' + Math.abs(Math.round((v || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const usd0 = (v) => (v < 0 ? '−' : '') + '$' + Math.abs(Math.round(v || 0)).toLocaleString('en-US');
  const selSt = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const th = (t, r, extra) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap align-bottom ' + (r ? 'text-right' : 'text-left'), style: Object.assign({ color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 }, extra || {}) }, t);
  const td = (t, st, r) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: st || {} }, t == null || t === '' ? '—' : t);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ymOf = (i) => year + '-' + String(i + 1).padStart(2, '0');
  const curMi = Number(ym.slice(5, 7)) - 1;
  const thM = (t, i) => th(t, true, i === curMi ? { color: 'var(--accent)' } : null);
  const stickyTd = (t, extra) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap font-semibold', style: Object.assign({ position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1 }, extra || {}) }, t);
  const totRow = (label, vals) => el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
    stickyTd(label, { fontWeight: '900', background: 'var(--card-2)' }), ...vals.map((v, i) => td(v ? usd0(v) : '—', { fontWeight: i === vals.length - 1 ? '900' : '700' }, true)));

  const P = state.reportingIsSpendPayee;
  const head = () => el('div', { class: 'card px-5 py-3 flex items-center gap-3 flex-wrap' },
    el('div', {}, el('h3', { class: 'text-base font-bold' }, 'Spend · ' + year), el('div', { class: 'text-[11px] mt-0.5', style: muted }, 'Wages by rep and incentives by month for the year — the month picked is highlighted. QuickBooks lines for that month sit at the bottom.')),
    el('span', { class: 'ml-auto' }));
  const authGone = state._authExpired ? el('div', { class: 'card p-4 flex items-center gap-3 flex-wrap', style: { borderColor: 'rgba(220,38,38,.5)' } },
    el('div', { class: 'text-sm' }, el('span', { class: 'font-bold', style: { color: '#DC2626' } }, 'Your sign-in has expired. '), 'QuickBooks and Windsor data can’t load until you sign in again.'),
    el('button', { class: 'ml-auto rounded-lg px-3 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: () => location.reload() }, 'Reload & sign in')) : null;
  if (!P) return el('div', { class: 'flex flex-col gap-4' }, head(), authGone, el('div', { class: 'card p-6 text-sm text-center', style: muted }, state._isSpendLoading ? 'Pulling QuickBooks…' : state._authExpired ? 'Reload the app to sign in again.' : 'QuickBooks isn’t connected or hasn’t been pulled yet — Settings → Connections.'));
  if (!P.lines) return el('div', { class: 'flex flex-col gap-4' }, head(), el('div', { class: 'card p-6 text-sm text-center', style: muted }, 'QuickBooks is connected, but the line-by-line detail hasn’t been pulled yet. It arrives with the next QuickBooks refresh.'));
  // Every month of the year, allocated (memoized in spqAllocMonth); null where QuickBooks has no lines.
  const AY = MON.map((_, i) => spqAllocMonth(ymOf(i)));
  const A = AY[curMi];
  const anyA = AY.some(Boolean);
  if (!anyA) return el('div', { class: 'flex flex-col gap-4' }, head(), el('div', { class: 'card p-6 text-sm text-center', style: muted }, 'No Advertising & Marketing lines in QuickBooks for ' + year + '.'));

  // ── 1. Spend by channel ──
  const chanAmt = (ch, i) => { const X = AY[i]; if (!X) return 0; return (X.byProv[ch] ? X.byProv[ch].amt : 0) + ((X.waiting || {})[ch] ? X.waiting[ch].amt : 0); };
  const channels = [...new Set(AY.flatMap(X => X ? [...Object.keys(X.byProv), ...Object.keys(X.waiting || {})] : []))].filter(c => c && c !== SPQ_SKIP);
  const chanYear = (ch) => MON.reduce((a, _, i) => a + chanAmt(ch, i), 0);
  channels.sort((a, b) => chanYear(b) - chanYear(a));
  const unTot = (i) => AY[i] ? AY[i].unassigned : 0;
  // Assigned spend only (per Isaac, Nov 30 — "under spend setup, only show assigned spend"): charges with no channel
  // yet are not in this table or its total; they are picked on the QuickBooks tab, and the header says how much waits there.
  const monthTotal = (i) => channels.reduce((a, c) => a + chanAmt(c, i), 0);
  const unYear = MON.reduce((a, _, i) => a + unTot(i), 0);
  // Payees with no channel yet, across the year — one pick per payee, remembered for every month.
  const chanOpts = typeof spqChannelOptions === 'function' ? spqChannelOptions() : [...new Set([...(m.channels || []), 'Google Ads', 'Google Local Services', 'Facebook'])].sort();
  // The note for the controller (per Isaac, Nov 24): the charges backed out of marketing, grouped by where they
  // belong, ready to paste into an email. `only` = one payee key (the pick just made); without it, the whole year.
  const reclassNote = (only) => {
    const by = {}; let n = 0, tot = 0;
    AY.forEach((X, i) => { if (!X) return; for (const L of X.lines) {
      if (L.prov !== SPQ_SKIP || /^Sellify/.test(String(L.how || ''))) continue;
      if (only && _spqKey(L.payee, L.memo) !== only) continue;
      const c = spqSkipWhy(ymOf(i), L); (by[c] || (by[c] = [])).push({ d: String(i + 1).padStart(2, '0') + '/' + String(L.day || '').padStart(2, '0') + '/' + year, L }); n++; tot += L.amt; } });
    if (!n) return '';
    const out = ['Subject: Reclass out of Advertising & Marketing (' + year + ')', '', 'Hi,', '',
      (n === 1 ? 'This charge is' : 'These ' + n + ' charges are') + ' booked to Advertising & Marketing in QuickBooks but ' + (n === 1 ? 'is' : 'are') + ' not marketing. Can you move ' + (n === 1 ? 'it' : 'them') + ' to the right account?', ''];
    for (const c of SPQ_SKIP_CATS) { if (!by[c]) continue;
      out.push(c === 'Other' ? 'Not marketing (you pick the account):' : 'Move to ' + (c === 'Wages & consulting' ? 'Wages' : c) + ':');
      for (const r of by[c].sort((a, b) => a.d.localeCompare(b.d))) out.push('  - ' + r.d + ' | ' + (r.L.payee || '(no name)') + ' | ' + usd(r.L.amt) + (r.L.memo ? ' | ' + String(r.L.memo).trim().slice(0, 80) : ''));
      out.push(''); }
    out.push('Total: ' + usd(tot), '', 'Thanks,', (state.profile && state.profile.full_name ? String(state.profile.full_name).split(' ')[0] : ''));
    return out.join('\n');
  };
  const copyReclass = (only) => { const t = reclassNote(only); if (!t) { toast('Nothing backed out to copy', 'info'); return; }
    try { navigator.clipboard.writeText(t).then(() => toast('Copied the note for the controller', 'success'), () => toast('Could not copy — use the Copy button on the table', 'error')); } catch (e) { toast('Could not copy — use the Copy button on the table', 'error'); } };
  const vendorPick = (lym, L, onlyThis) => el('select', { class: 'rounded-lg border px-2 py-0.5 text-[11px]', style: Object.assign({}, selSt, L.prov ? {} : { borderColor: '#DC2626' }),
    onchange: (e) => { let v = e.target.value; if (v === SPQ_AG_NEW) { const n = window.prompt('Agency name (e.g. ROR, Incline Marketing):'); if (!n || !n.trim()) { mountApp(); return; } spqSetAgency(lym, L, n, !!onlyThis); return; } if (v.indexOf(SPQ_AG) === 0) { spqSetAgency(lym, L, v.slice(SPQ_AG.length), !!onlyThis); return; } if (v.indexOf(SPQ_SKIP + ':') === 0) { state._spqCopyAfter = _spqKey(L.payee, L.memo); spqSetSkip(lym, L, v.slice(SPQ_SKIP.length + 1), !!onlyThis); return; } if (v === SPQ_NEW) { v = spqAskNewVendor(); if (!v) { mountApp(); return; } } spqSetRule(lym, L, v, !!onlyThis); } },
    el('option', { value: '', selected: !L.prov, disabled: true }, 'What is this charge?'),
    // Three segments of acquisition cost (per Isaac, Nov 25), then what is not acquisition cost at all.
    el('optgroup', { label: 'Marketing \u2014 which channel' }, ...chanOpts.map(c => el('option', { value: c, selected: L.prov === c }, c)), el('option', { value: SPQ_NEW }, '+ New channel…')),
    el('optgroup', { label: 'Marketing \u2014 agency (spread with the media)' },
      ...spqAgencies().map(a => el('option', { value: SPQ_AG + a, selected: L.prov === SPQ_TOOLS && spqAgencyOf(lym, L) === a }, a)),
      L.prov === SPQ_TOOLS && spqAgencyOf(lym, L) === SPQ_AG_NONE ? el('option', { value: SPQ_TOOLS, selected: true }, 'Agency \u2014 not named yet') : null,
      el('option', { value: SPQ_AG_NEW }, '+ New agency…')),
    el('optgroup', { label: 'Wages or incentives (still in CAC)' },
      el('option', { value: SPQ_SKIP + ':Wages & consulting', selected: L.prov === SPQ_SKIP && spqSkipWhy(lym, L) === 'Wages & consulting' }, 'Wages'),
      el('option', { value: SPQ_SKIP + ':Incentives', selected: L.prov === SPQ_SKIP && spqSkipWhy(lym, L) === 'Incentives' }, 'Incentives')),
    el('optgroup', { label: 'Not an acquisition cost (left out)' },
      el('option', { value: SPQ_SKIP + ':Technology', selected: L.prov === SPQ_SKIP && spqSkipWhy(lym, L) === 'Technology' }, 'Technology'),
      el('option', { value: SPQ_SKIP + ':Other', selected: L.prov === SPQ_SKIP && spqSkipWhy(lym, L) === 'Other' }, 'Other')));
  const unByPayee = new Map();
  AY.forEach((X, i) => { if (!X) return; for (const L of X.lines) { if (L.prov) continue; const k = _spqKey(L.payee, L.memo); const g = unByPayee.get(k) || unByPayee.set(k, { L, ym: ymOf(i), months: Array(12).fill(0) }).get(k); g.months[i] += L.amt; } });
  const unRows = [...unByPayee.values()].sort((a, b) => b.months.reduce((x, y) => x + y, 0) - a.months.reduce((x, y) => x + y, 0));
  const chRow = (ch) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    stickyTd(spqLabel(ch)), ...MON.map((_, i) => td(chanAmt(ch, i) ? usd0(chanAmt(ch, i)) : '—', chanAmt(ch, i) ? null : muted, true)), td(usd0(chanYear(ch)), { fontWeight: '700' }, true));
  const unRow = (g) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: 'rgba(220,38,38,.06)' } },
    stickyTd(el('div', { class: 'flex items-center gap-2' }, el('span', { style: { color: '#DC2626' } }, g.L.payee || '(no name)'), admin ? vendorPick(g.ym, g.L) : null), { background: 'transparent' }),
    ...g.months.map(v => td(v ? usd0(v) : '—', v ? { color: '#DC2626' } : muted, true)), td(usd0(g.months.reduce((x, y) => x + y, 0)), { fontWeight: '700', color: '#DC2626' }, true));
  const yearTotal = MON.reduce((a, _, i) => a + monthTotal(i), 0);
  // Agency, split by agency under the one Agency row (per Isaac, Nov 24). The Agency row is the batch total; these
  // rows only say who it went to, so they are not added to the table total again.
  const agBy = {};
  AY.forEach((X, i) => { if (!X) return; for (const L of X.lines) { if (L.prov !== SPQ_TOOLS) continue; const a = spqAgencyOf(ymOf(i), L); (agBy[a] || (agBy[a] = Array(12).fill(0)))[i] += L.amt; } });
  const agNames = Object.keys(agBy).sort((a, b) => agBy[b].reduce((x, y) => x + y, 0) - agBy[a].reduce((x, y) => x + y, 0));
  const agRow = (a) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    stickyTd(el('span', { style: Object.assign({ paddingLeft: '16px' }, a === SPQ_AG_NONE ? { color: '#A9441F' } : muted) }, '↳ ' + (a === SPQ_AG_NONE ? 'Not named yet — pick the agency on the QuickBooks tab' : a)), { fontWeight: '500' }),
    ...agBy[a].map(v => td(v ? usd0(v) : '—', muted, true)), td(usd0(agBy[a].reduce((x, y) => x + y, 0)), muted, true));
  const chRows = (ch) => ch === SPQ_TOOLS && (agNames.length > 1 || (agNames.length === 1 && agNames[0] !== SPQ_AG_NONE)) ? [chRow(ch), ...agNames.map(agRow)] : [chRow(ch)];
  // Backed out of marketing, by where it belongs — under the total, so the table still shows what QuickBooks holds
  // in the account and how much of it is not marketing.
  const outBy = {};
  AY.forEach((X, i) => { if (!X) return; for (const L of X.lines) { if (L.prov !== SPQ_SKIP) continue; const c = spqSkipWhy(ymOf(i), L); (outBy[c] || (outBy[c] = Array(12).fill(0)))[i] += L.amt; } });
  const outCats = SPQ_SKIP_CATS.filter(c => outBy[c] && outBy[c].some(v => Math.abs(v) > 0.5));
  const outYear = outCats.reduce((a, c) => a + outBy[c].reduce((x, y) => x + y, 0), 0);
  const outRow = (c) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    stickyTd(el('span', { style: muted }, (c === 'Wages & consulting' ? 'Moved to Wages' : c === 'Incentives' ? 'Moved to Incentives' : 'Left out · ' + c)), { fontWeight: '500' }),
    ...outBy[c].map(v => td(v ? usd0(v) : '—', muted, true)), td(usd0(outBy[c].reduce((x, y) => x + y, 0)), Object.assign({ fontWeight: '700' }, muted), true));
  // A pick just backed a payee out: copy that payee's note straight away (the pick is the click that allows it).
  if (state._spqCopyAfter) { const k = state._spqCopyAfter; state._spqCopyAfter = null; copyReclass(k); }
  const chanCard = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('div', {}, el('h3', { class: 'text-base font-bold' }, 'Marketing spend · ' + year),
        unRows.length ? el('div', { class: 'text-[11px] mt-0.5 font-semibold', style: { color: '#A9441F' } }, usd0(unYear) + ' from ' + unRows.length + (unRows.length === 1 ? ' payee is' : ' payees are') + ' not assigned yet and not shown here. ',
          admin ? el('button', { class: 'underline', style: { color: 'var(--accent)' }, onclick: () => { state._spl = Object.assign(state._spl || {}, { year: String(year), month: '', grp: 'none', label: '', q: '' }); state._mktSub = 'ledger'; mountApp(); } }, 'Assign on the QuickBooks tab →') : null) : null)),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Channel', false, { position: 'sticky', left: 0, zIndex: 2 }), ...MON.map(thM), th('Total', true))),
      el('tbody', {}, ...channels.flatMap(chRows), totRow('Total', [...MON.map((_, i) => monthTotal(i)), yearTotal]), ...outCats.map(outRow)))));

  // ── 2. Spend by market ──
  const markets = [...new Set(AY.flatMap(X => X ? X.branches : []))];
  const mktAmt = (b, i) => { const X = AY[i]; if (!X) return 0; let t = 0; for (const p in X.cells) t += (X.cells[p][b] || 0); return t; };
  const mktYear = (b) => MON.reduce((a, _, i) => a + mktAmt(b, i), 0);
  markets.sort((a, b) => mktYear(b) - mktYear(a));
  const placedMonth = (i) => markets.reduce((a, b) => a + mktAmt(b, i), 0);
  const notPlaced = (i) => Math.max(0, monthTotal(i) - placedMonth(i));
  const npYear = MON.reduce((a, _, i) => a + notPlaced(i), 0);
  // How each channel splits into markets — one pick per channel, the engine does the rest.
  const howOf = (ch) => { const set = m.qbAlloc[ch]; if (set && /^office:/.test(set)) return 'All to ' + _mktgTC(set.slice(7)); const L = { platform: 'Platform spend', upload: 'Uploaded breakout', leads: 'GHL leads', even: 'Even split' }; if (set && L[set]) return L[set]; const how = String(((A || AY.find(Boolean)).byProv[ch] || {}).how || ''); return 'Auto · ' + (/platform/i.test(how) ? 'platform spend' : /upload/i.test(how) ? 'uploaded breakout' : /leads/i.test(how) ? 'GHL leads' : /pro rata/i.test(how) ? 'with the media' : /even/i.test(how) ? 'even' : 'platform → leads → even'); };
  const howSel = (ch) => { const cur = m.qbAlloc[ch] || 'auto';
    return el('select', { class: 'rounded border px-1.5 py-0.5 text-[10px]', style: selSt, title: 'How ' + spqLabel(ch) + ' splits across markets',
      onchange: (e) => { const x = e.target.value; if (x === 'auto') delete m.qbAlloc[ch]; else m.qbAlloc[ch] = x; state._spqMemo = {}; state._mkpMemo = null; state._mklMemo = {}; _mktgSave(); mountApp(); } },
      el('option', { value: 'auto', selected: cur === 'auto' }, howOf(ch).startsWith('Auto') ? howOf(ch) : 'Auto'),
      ...SPQ_METHODS.filter(([x]) => x !== 'auto' && x !== 'upload').map(([x, l]) => el('option', { value: x, selected: cur === x }, l)),
      ...markets.map(b => el('option', { value: 'office:' + b, selected: cur === 'office:' + b }, 'All to ' + _mktgTC(b)))); };
  const splitChans = channels.filter(c => c !== SPQ_TOOLS);
  const howLine = el('div', { class: 'px-5 py-2 flex items-center gap-x-4 gap-y-1.5 flex-wrap text-[11px]', style: Object.assign({ borderTop: '1px solid var(--border)' }, muted) },
    el('span', { class: 'uppercase tracking-widest text-[9px] font-bold', style: { color: 'var(--text-subtle)' } }, 'How each channel splits'),
    ...splitChans.map(ch => el('span', { class: 'inline-flex items-center gap-1.5' }, el('span', { class: 'font-semibold', style: { color: 'var(--text)' } }, spqLabel(ch)), admin ? howSel(ch) : howOf(ch))),
    channels.includes(SPQ_TOOLS) ? el('span', { class: 'inline-flex items-center gap-1.5' }, el('span', { class: 'font-semibold', style: { color: 'var(--text)' } }, SPQ_TOOLS_LABEL), 'with the media') : null);
  const mkRow = (b) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    stickyTd(_mktgTC(b)), ...MON.map((_, i) => td(mktAmt(b, i) ? usd0(mktAmt(b, i)) : '—', mktAmt(b, i) ? null : muted, true)), td(usd0(mktYear(b)), { fontWeight: '700' }, true));
  const npRow = npYear > 0.5 ? el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: 'rgba(220,38,38,.06)' } },
    stickyTd(el('span', { style: { color: '#DC2626' } }, 'Not placed yet'), { background: 'transparent' }), ...MON.map((_, i) => td(notPlaced(i) > 0.5 ? usd0(notPlaced(i)) : '—', notPlaced(i) > 0.5 ? { color: '#DC2626' } : muted, true)), td(usd0(npYear), { fontWeight: '700', color: '#DC2626' }, true)) : null;
  const mktCard = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('div', {}, el('h3', { class: 'text-base font-bold' }, 'Spend by market · ' + year),
        el('div', { class: 'text-[11px] mt-0.5', style: muted }, 'The same QuickBooks dollars, split across markets by each channel’s rule below. Adds up to the channel table to the cent' + (npYear > 0.5 ? ' — except the red row: charges with no channel yet.' : '.'))),
      el('span', { class: 'ml-auto text-sm font-black tabular-nums' }, usd0(yearTotal))),
    howLine,
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Market', false, { position: 'sticky', left: 0, zIndex: 2 }), ...MON.map(thM), th('Total', true))),
      el('tbody', {}, ...markets.map(mkRow), npRow, totRow('Total', [...MON.map((_, i) => monthTotal(i)), yearTotal])))));

  // ── Wages (per Isaac, Nov 16): one Jan–Dec table of every Inside Sales rep, typed in by hand. Active reps on top;
  // inactive reps fold away under a bar at the bottom so an old month can still be filled in. Saved per rep per
  // month (m.repWages[ym][profileId]); the month's total is the wages line in CAC on Metrics. Replaces Nov 9's
  // by-branch Wages & incentives card.
  m.repWages = (m.repWages && typeof m.repWages === 'object') ? m.repWages : {};
  const IS_ROLES = ['rep_office', 'rep_office_lead'];
  // Inside Sales only (per Isaac, Nov 16 — "don't include other office roles"): Loyalty, D2D and anyone without an
  // Inside Sales login stay out of this table and out of CAC.
  const repsAll = (state.allProfiles || []).filter(p => p && p.id && IS_ROLES.includes(String(p.role || ''))).sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
  // Payroll names with no app login (per Isaac, Nov 16 — Conner Bryan's 2025 wages): keys in repWages that match
  // no profile show as rows of their own, named from m.repNames, folded with the inactive reps. Their months still
  // count in the total and in CAC (mktgWagesMonth sums every key).
  const _known = new Set(repsAll.map(p => p.id)), _extra = new Map();
  for (let i = 0; i < 12; i++) for (const k of Object.keys(m.repWages[ymOf(i)] || {})) if (!_known.has(k)) _extra.set(k, true);
  const repsExtra = [..._extra.keys()].map(k => ({ id: k, full_name: (m.repNames || {})[k] || ('Payroll · ' + k), is_active: false, noLogin: true })).sort((a, b) => a.full_name.localeCompare(b.full_name));
  const repsOn = repsAll.filter(p => p.is_active !== false), repsOff = repsAll.filter(p => p.is_active === false).concat(repsExtra);
  const wOf = (pid, i) => Number((m.repWages[ymOf(i)] || {})[pid]) || 0;
  const setRepW = (pid, i, n) => { const k = ymOf(i); const S = m.repWages[k] = m.repWages[k] || {}; if (n) S[pid] = Math.round(n * 100) / 100; else delete S[pid]; if (!Object.keys(S).length) delete m.repWages[k]; state._mkpMemo = null; state._mklMemo = {}; _mktgSave(); };
  const moneyIn = (val, onSave, fluid) => el('input', { type: 'text', inputmode: 'decimal', value: val ? String(Math.round(Number(val) * 100) / 100) : '', placeholder: '—', class: 'rounded border px-1.5 py-0.5 text-[11px] tabular-nums', style: Object.assign(fluid ? { width: '100%', minWidth: '0', boxSizing: 'border-box', textAlign: 'right', paddingLeft: '3px', paddingRight: '4px' } : { width: '78px', textAlign: 'right' }, selSt),
    onchange: (e) => { const n = parseFloat(String(e.target.value).replace(/[^0-9.-]/g, '')); onSave(isNaN(n) ? 0 : n, e.target); e.target.value = isNaN(n) || !n ? '' : String(Math.round(n * 100) / 100); } });
  const monTot = (i, list) => list.reduce((a, p) => a + wOf(p.id, i), 0);
  const repTot = (p) => MON.reduce((a, _, i) => a + wOf(p.id, i), 0);
  const repsSum = repsAll.concat(repsExtra);
  const yearTot = MON.reduce((a, _, i) => a + monTot(i, repsSum), 0);
  const wRow = (p) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    el('td', { class: 'px-3 py-1 whitespace-nowrap font-semibold', style: { position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1 } }, p.full_name || '—', p.is_active === false ? el('span', { class: 'ml-1.5 text-[9px] uppercase tracking-wider', style: muted }, p.noLogin ? 'payroll only' : 'inactive') : null),
    ...MON.map((_, i) => el('td', { class: 'px-1.5 py-1 text-right' }, admin ? moneyIn(wOf(p.id, i), (n, inp) => { setRepW(p.id, i, n); const row = inp.closest('tr'); const t = row && row.querySelector('[data-tot]'); if (t) t.textContent = usd0(repTot(p)); refreshFoot(); }, true) : usd0(wOf(p.id, i)))),
    el('td', { class: 'px-3 py-1 text-right tabular-nums font-bold', 'data-tot': '1' }, usd0(repTot(p))));
  // Totals update in place as numbers are typed (no full re-render per cell).
  // QuickBooks charges tagged Wages above count as wages too (per Isaac, Nov 25) — their own row, in the total.
  const qbW = (i) => typeof spqSegMonth === 'function' ? spqSegMonth(ymOf(i)).wages : 0, qbWYear = MON.reduce((a, _, i) => a + qbW(i), 0);
  const qbRow = (label, f, yr) => yr ? el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: 'px-3 py-1 whitespace-nowrap font-semibold', style: { position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1 } }, label, el('span', { class: 'ml-1.5 text-[9px] uppercase tracking-wider', style: muted }, 'from QuickBooks charges')), ...MON.map((_, i) => td(f(i) ? usd0(f(i)) : '—', f(i) ? null : muted, true)), td(usd0(yr), { fontWeight: '700' }, true)) : null;
  let footCells = [];
  const refreshFoot = () => { footCells.forEach((c, i) => { c.textContent = i < 12 ? usd0(monTot(i, repsSum) + qbW(i)) : usd0(MON.reduce((a, _, j) => a + monTot(j, repsSum), 0) + qbWYear); }); };
  const footRow = () => { footCells = MON.map((_, i) => td(usd0(monTot(i, repsSum) + qbW(i)), { fontWeight: '700' }, true)); const tot = td(usd0(yearTot + qbWYear), { fontWeight: '900' }, true); footCells.push(tot);
    return el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } }, el('td', { class: 'px-3 py-1.5 font-black', style: { position: 'sticky', left: 0, background: 'var(--card-2)', zIndex: 1 } }, 'Total'), ...footCells); };
  const rowOf = (p) => wRow(p);
  const offOpen = !!state._spendWagesOffOpen;
  const wagesCard = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('div', {}, el('h3', { class: 'text-base font-bold' }, 'Wages · ' + year)),
      el('span', { class: 'ml-auto text-[11px]', style: muted }, repsOn.length + ' active · ' + repsOff.length + ' inactive')),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } },
      // Fits the card without sliding sideways (per Isaac, Nov 30): fixed columns — the name and the total keep their
      // width, the twelve months share the rest, and each wage box fills its month. Below 1040px it still scrolls.
      el('style', {}, '.spw-tbl th:not(:first-child), .spw-tbl td:not(:first-child) { padding-left: 3px; padding-right: 3px; } .spw-tbl td:first-child { overflow: hidden; text-overflow: ellipsis; } .spw-tbl th:last-child, .spw-tbl td:last-child { padding-right: 12px; }'),
      el('table', { class: 'w-full text-xs spw-tbl', style: { borderCollapse: 'collapse', tableLayout: 'fixed', minWidth: '1040px' } },
        el('colgroup', {}, el('col', { style: { width: '170px' } }), ...MON.map(() => el('col', {})), el('col', { style: { width: '88px' } })),
        el('thead', {}, el('tr', {}, th('Rep', false, { position: 'sticky', left: 0, zIndex: 2 }), ...MON.map(thM), th('Total', true))),
        el('tbody', {}, ...repsOn.map(rowOf),
          repsOff.length ? el('tr', { class: 'border-t cursor-pointer', style: { borderColor: 'var(--border)', background: 'var(--card-2)' }, onclick: () => { state._spendWagesOffOpen = !offOpen; mountApp(); } },
            el('td', { class: 'px-3 py-1.5 text-[11px] font-semibold', colspan: 14, style: muted }, (offOpen ? '▴ ' : '▾ ') + repsOff.length + ' inactive rep' + (repsOff.length === 1 ? '' : 's') + (offOpen ? '' : ' — expand to add wages for a past month'))) : null,
          ...(offOpen ? repsOff.map(rowOf) : []),
          qbRow('Tagged Wages', qbW, qbWYear),
          footRow()))));

  // ── Incentives (per Isaac, Nov 16): one company number a month, typed in; spread to offices by share of the
  // month's new revenue (mktgIncentivesMonth) and part of CAC with wages. ──
  m.incentivesCo = (m.incentivesCo && typeof m.incentivesCo === 'object') ? m.incentivesCo : {};
  const incOf = (i) => Number(m.incentivesCo[ymOf(i)]) || 0;
  const setInc = (i, n) => { const k = ymOf(i); if (n) m.incentivesCo[k] = Math.round(n * 100) / 100; else delete m.incentivesCo[k]; state._mkpMemo = null; state._mklMemo = {}; _mktgSave(); };
  if (typeof rcEnsureLedger === 'function') rcEnsureLedger();
  const rcOf = (i) => typeof rcIncentivesMonth === 'function' ? rcIncentivesMonth(ymOf(i)).total : 0;
  const incYear = () => MON.reduce((a, _, i) => a + incOf(i), 0);
  const rcYear = () => MON.reduce((a, _, i) => a + rcOf(i), 0);
  const qbI = (i) => typeof spqSegMonth === 'function' ? spqSegMonth(ymOf(i)).incentives : 0, qbIYear = () => MON.reduce((a, _, i) => a + qbI(i), 0);
  let incTot, totCells = [];
  const refreshIncTot = () => { if (incTot) incTot.textContent = usd0(incYear()); totCells.forEach((c, i) => { c.textContent = i < 12 ? usd0(incOf(i) + rcOf(i) + qbI(i)) : usd0(incYear() + rcYear() + qbIYear()); }); };
  const incCard = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('div', {}, el('h3', { class: 'text-base font-bold' }, 'Incentives · ' + year)),
      el('span', { class: 'ml-auto text-sm font-black tabular-nums' }, usd0(incYear() + rcYear() + qbIYear()))),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('', false, { position: 'sticky', left: 0, zIndex: 2 }), ...MON.map(thM), th('Total', true))),
      el('tbody', {},
        el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'px-3 py-1 whitespace-nowrap font-semibold', style: { position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1 } }, 'RIDDCOIN', el('span', { class: 'ml-1.5 text-[9px] uppercase tracking-wider', style: muted }, 'auto · click a month for the log')),
          ...MON.map((_, i) => el('td', { class: 'px-1.5 py-1 text-right tabular-nums' + (rcOf(i) ? ' cursor-pointer hover:underline' : ''), title: rcOf(i) ? rcIncentivesMonth(ymOf(i)).n + ' add' + (rcIncentivesMonth(ymOf(i)).n === 1 ? '' : 's') + ' to office reps — click for the log' : '', onclick: rcOf(i) && typeof rcOpenIncentiveLog === 'function' ? () => rcOpenIncentiveLog(year, ymOf(i)) : null }, rcOf(i) ? usd0(rcOf(i)) : el('span', { style: muted }, '—'))),
          el('td', { class: 'px-3 py-1 text-right tabular-nums font-bold' + (rcYear() ? ' cursor-pointer hover:underline' : ''), title: rcYear() ? 'Every add this year — click for the log' : '', onclick: rcYear() && typeof rcOpenIncentiveLog === 'function' ? () => rcOpenIncentiveLog(year, null) : null }, usd0(rcYear()))),
        el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
          el('td', { class: 'px-3 py-1 whitespace-nowrap font-semibold', style: { position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1 } }, 'Other incentives', el('span', { class: 'ml-1.5 text-[9px] uppercase tracking-wider', style: muted }, 'typed')),
          ...MON.map((_, i) => el('td', { class: 'px-1.5 py-1 text-right' }, admin ? moneyIn(incOf(i), (n) => { setInc(i, n); refreshIncTot(); }) : usd0(incOf(i)))),
          (incTot = el('td', { class: 'px-3 py-1 text-right tabular-nums font-bold' }, usd0(incYear())))),
        qbRow('Tagged Incentives', qbI, qbIYear()),
        (() => { totCells = MON.map((_, i) => td(usd0(incOf(i) + rcOf(i) + qbI(i)), { fontWeight: '700' }, true)); const t = td(usd0(incYear() + rcYear() + qbIYear()), { fontWeight: '900' }, true); totCells.push(t);
          return el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } }, el('td', { class: 'px-3 py-1.5 font-black', style: { position: 'sticky', left: 0, background: 'var(--card-2)', zIndex: 1 } }, 'Total'), ...totCells); })()))));

  // ── 4. QuickBooks lines for the picked month — folded away; fix one charge's channel here. ──
  // Lines with no channel yet come first (per Isaac, Nov 19), then by date.
  const lines = A ? A.lines.slice().sort((a, b) => (!!a.prov - !!b.prov) || (Number(a.day) || 0) - (Number(b.day) || 0)) : [];
  const linesCard = A ? el('details', { class: 'card overflow-hidden' },
    el('summary', { class: 'px-5 py-3 text-sm font-bold cursor-pointer' }, 'QuickBooks lines · ' + reportingMonthLbl(ym) + ' · ' + lines.length + ' · ' + usd(A.total + A.skipped)),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)', maxHeight: '60vh', overflowY: 'auto' } }, el('table', { class: 'w-full text-[12px]', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Date'), th('Type'), th('Payee'), th('Memo'), th('Account'), th('Amount', true), th('Channel'))),
      el('tbody', {}, ...lines.map(L => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: L.prov ? '' : 'rgba(220,38,38,.06)' } },
        td(ym.slice(5, 7) + '/' + String(L.day || '').padStart(2, '0') + '/' + ym.slice(0, 4), { fontFamily: 'ui-monospace, monospace' }), td(L.journal ? 'Journal' : 'Expense', muted), td(L.payee, { fontWeight: '600' }),
        td(L.memo, Object.assign({}, muted, { maxWidth: '360px', overflow: 'hidden', textOverflow: 'ellipsis' })), td(L.acctLeaf || 'Advertising & Marketing', muted), td(usd(L.amt), L.amt < 0 ? { color: '#DC2626' } : {}, true),
        el('td', { class: 'px-3 py-1' }, admin ? vendorPick(ym, L, L.how === 'this charge only') : (spqLabel(L.prov) || '—'), L.how && !/^(your pick|payee|this charge only)$/.test(L.how) ? el('span', { class: 'ml-2 text-[10px]', style: muted }, L.how) : null))))))) : null;

  // Marketing spend leads the page, laid out like Wages and Incentives (per Isaac, Nov 19 — channels × months, payees with
  // no channel yet at the top in red with their picker); it is the same allocation (spqAllocMonth) the Dashboard tiles,
  // Metrics, Channels and CAC read. Spend by market stays parked (Nov 16). QuickBooks lines stay folded below for one-off fixes.
  void mktCard;
  void linesCard; void unRow;   // the line list and the unassigned payees moved to the QuickBooks tab (per Isaac, Nov 30)
  // ── Phone layout (per Isaac, Dec 12 2026, from the "Spend on a phone" mockups: "do a"). One month drives the tab:
  // a Showing card picks the month and each table keeps three columns (the name, that month, the year's total), so
  // nothing slides sideways. The tables are the desktop's own, with the other eleven month cells taken out, so the
  // wage and incentive boxes save exactly as they do there. Channels get a bar for their share of the month.
  const PH = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
  if (PH) { const pm = (() => { const v = Number(state._spPhMo); return state._spPhMo != null && v >= 0 && v < 12 ? v : curMi; })();
    const trim = (card, bars) => { const t = card && card.querySelector('table'); if (!t) return;
      t.style.minWidth = '0'; t.style.tableLayout = 'auto'; t.querySelectorAll('colgroup').forEach(c => c.remove());
      const live = [];
      t.querySelectorAll('tr').forEach(tr => { const c = [...tr.children];
        if (c.length !== 14) { c.forEach(x => { if (x.colSpan > 3) x.colSpan = 3; }); return; }
        c.forEach((x, k) => { if (k !== 0 && k !== pm + 1 && k !== 13) x.remove(); });
        c[0].style.position = 'static'; c[0].style.whiteSpace = 'normal'; c[0].style.paddingLeft = '14px'; c[pm + 1].style.width = '104px'; c[13].style.paddingRight = '14px';
        if (tr.parentElement && tr.parentElement.tagName === 'TBODY' && !c[0].style.fontWeight && !/220,\s*38,\s*38/.test(tr.style.background || '')) live.push([c[0], Number(String(c[pm + 1].textContent || '').replace(/[^0-9.-]/g, '')) || 0]); });
      if (bars) { const mx = Math.max(1, ...live.map(x => x[1])); live.forEach(([cell, v]) => cell.appendChild(el('div', { 'data-sp-bar': '1', style: { height: '5px', borderRadius: '999px', background: 'var(--card-2)', overflow: 'hidden', marginTop: '4px' } }, el('div', { style: { width: Math.round(v / mx * 100) + '%', height: '100%', borderRadius: '999px', background: '#5F6C5B' } })))); }
      card.setAttribute('data-sp-ph', String(pm)); };
    trim(chanCard, true); trim(wagesCard, false); trim(incCard, false);
    const show = el('div', { class: 'card', 'data-sp-showing': String(pm), style: { padding: '12px' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Showing'),
      el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: '6px', marginTop: '8px' } }, ...MON.map((mo, k) => { const on = k === pm;
        return el('button', { type: 'button', 'data-sp-mo': String(k), 'aria-pressed': on ? 'true' : 'false', style: { minHeight: '36px', minWidth: '0', padding: '0', borderRadius: 'var(--r-ctl)', border: '1px solid ' + (on ? 'var(--text)' : 'var(--border)'), background: on ? 'var(--text)' : 'var(--card)', color: on ? 'var(--bg, #fff)' : AY[k] ? 'var(--text)' : 'var(--text-subtle)', fontSize: '13px', fontWeight: '700' },
          onclick: () => { state._spPhMo = k; mountApp(); } }, mo); })));
    return el('div', { class: 'flex flex-col gap-4' }, show, chanCard, wagesCard, incCard); }
  return el('div', { class: 'flex flex-col gap-4' }, chanCard, wagesCard, incCard);
}
