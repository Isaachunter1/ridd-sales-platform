// ┌─ src/96-retention-insights.js ────────────────────────────────────────────
// │ Retention → Attrition Steps → Insights › (per Isaac, Oct 13)
// │ How one branch's attrition compares with the rest of the company, and WHY
// │ it differs: which cancel reasons carry the gap, when in the customer's
// │ life it happens, how much is the branch's mix (contract length, channel)
// │ versus how it performs on a like-for-like book, and the account traits
// │ (autopay, multi-year, past due, price) that travel with high attrition.
// │ Same book and same Trailing-12 definition as the headline tile, so every
// │ number here ties to the tiles above.
// └────────────────────────────────────────────────────────────────────────
const RI_LIFE = [
  { k: 'm0', lo: 0, hi: 3, label: 'Months 0–3', note: 'onboarding / first bills' },
  { k: 'm3', lo: 3, hi: 6, label: 'Months 3–6', note: 'collections cliff' },
  { k: 'm6', lo: 6, hi: 10, label: 'Months 6–10', note: 'mid-contract' },
  { k: 'm10', lo: 10, hi: 14, label: 'Months 10–14', note: 'first contract ending' },
  { k: 'm14', lo: 14, hi: 24, label: 'Months 14–24', note: 'second year' },
  { k: 'm24', lo: 24, hi: 1e9, label: 'Month 24+', note: 'long-term' },
];
const RI_MIN_BASE = 150;   // smaller branches are listed but kept out of rankings and correlations
const _riMemo = { book: null, key: '', out: null };
function _riAutopay(r) { const v = String(r.customer_auto_pay == null ? '' : r.customer_auto_pay).trim(); return !!v && !/^(no|0|false|none)$/i.test(v); }
function _riTerm(r) { const n = Number(r.agreement_length) || 0; return n >= 24 ? '24+' : n >= 18 ? '18' : n >= 12 ? '12' : 'other'; }
function _riChannel(r) { return /door\s*to\s*door/i.test(String(r.subscription_source || '')) ? 'D2D' : 'Inside'; }
function _riStats(base, counted) {
  const S = { base: base.length, cancels: counted.length, rate: base.length ? counted.length / base.length : null, reasons: {}, life: {}, cells: {}, ap: 0, multi: 0, d2d: 0, arv: 0, arvN: 0, activeNow: 0, pastDue: 0, cancelRows: counted, baseRows: base };
  RI_LIFE.forEach(b => { S.life[b.k] = 0; });
  S.band = [0, 0, 0, 0, 0];   // cancels by life month: 0–6, 6–12, 12–18, 18–24, 24+ (24+ per Isaac, Nov 19)
  const cset = new Set(counted);
  for (const r of base) {
    if (_riAutopay(r)) S.ap++;
    if ((Number(r.agreement_length) || 0) >= 18) S.multi++;
    if (_riChannel(r) === 'D2D') S.d2d++;
    const v = Number(r.annual_recurring_value) || 0; if (v > 0) { S.arv += v; S.arvN++; }
    const cell = _riTerm(r) + '|' + _riChannel(r); const c = S.cells[cell] || (S.cells[cell] = { base: 0, cancels: 0 }); c.base++; if (cset.has(r)) c.cancels++;
    if (!r._effCancel) { S.activeNow++; if ((Number(r.days_past_due) || 0) >= 30) S.pastDue++; }
  }
  for (const r of counted) {
    const k = String(reportingCancelReasonOf(r) || 'Unspecified').trim() || 'Unspecified';
    S.reasons[k] = (S.reasons[k] || 0) + 1;
    const life = semLifeMonths(r);
    const b = RI_LIFE.find(x => life != null && life >= x.lo && life < x.hi) || RI_LIFE[RI_LIFE.length - 1];
    S.life[b.k]++;
    if (life != null && life >= 0) S.band[Math.min(4, Math.floor(life / 6))]++;
  }
  const pct = (a, d) => d ? a / d : null;
  S.apPct = pct(S.ap, S.base); S.multiPct = pct(S.multi, S.base); S.d2dPct = pct(S.d2d, S.base); S.arvAvg = S.arvN ? S.arv / S.arvN : null; S.pastDuePct = pct(S.pastDue, S.activeNow);
  S.earlyPct = pct(S.life.m0 + S.life.m3, S.cancels);
  S.bandPct = S.band.map(v => pct(v, S.cancels));
  S.firstYrPct = pct(S.band[0] + S.band[1], S.cancels);
  S.arvLost = counted.reduce((t, r) => t + (Number(r.annual_recurring_value) || 0), 0);   // yearly value of the plans lost (per Isaac, Nov 25)
  { let k = null; for (const x in S.reasons) if (!k || S.reasons[x] > S.reasons[k]) k = x; S.topReason = k ? { k, n: S.reasons[k], pct: pct(S.reasons[k], S.base) } : null; }
  return S;
}
// Company + every branch, on the full retention book (all branches in), memoized on the book.
function retenBranchInsightsData() {
  if (typeof retenGroundZero !== 'function' || typeof semRetentionBook !== 'function') return null;
  const ground = retenGroundZero();
  const pop = retenScopeSteps(ground).out;
  const book = semRetentionBook(pop);
  // Window (per Isaac, Oct 13): 't12' = trailing 12 months · 'year:YYYY' = the book on Jan 1 followed through that year
  // · 'cohort:YYYY' = everything first serviced in that year, and how much of it has been lost to date.
  const mode = String(state._retenInsMode || 't12');
  const key = String(book.length) + '|' + new Date().toISOString().slice(0, 10) + '|' + mode;
  if (_riMemo.book === book && _riMemo.key === key) return _riMemo.out;
  let baseAll, countedAll, st, en, label;
  const mm = /^(year|cohort):(\d{4})$/.exec(mode);
  const bm = /^branchyr:(\d)$/.exec(mode);
  // Branch's own year N (per Isaac, Oct 13 — apples to apples): every branch's Nth FULL calendar year of selling (the
  // year after its first month of sales, unless that month was January), each measured the same way — lost within
  // the first 12 months of the customer's life, counting only customers at least 12 months old.
  const branchYear = {};
  if (bm) {
    const firstMo = {};
    for (const r of book) { const o = String(r.office_name || '—').trim(); const ym = String(r.initial_service || '').slice(0, 7); if (/^20\d\d-\d\d$/.test(ym) && (!firstMo[o] || ym < firstMo[o])) firstMo[o] = ym; }
    for (const o in firstMo) { const y = Number(firstMo[o].slice(0, 4)), m = Number(firstMo[o].slice(5, 7)); branchYear[o] = (m === 1 ? y : y + 1) + Number(bm[1]) - 1; }
  }
  if (mm && mm[1] === 'year') { const A = semMetric('annual_attrition')(book, Number(mm[2])); baseAll = A.rows.boy; countedAll = A.rows.counted; st = A.st; en = A.en; label = mm[2] + (Number(mm[2]) === new Date().getFullYear() ? ' to date' : '') + ' · book on Jan 1, lost during the year'; }
  else if (mm) { const y = mm[2]; baseAll = book.filter(r => String(r.initial_service || '').slice(0, 4) === y); countedAll = baseAll.filter(r => r._effCancel); st = y + '-01-01'; en = new Date().toISOString().slice(0, 10); label = y + ' cohort · first serviced in ' + y + ', lost to date'; }
  else if (bm) {
    const cut = new Date(); cut.setFullYear(cut.getFullYear() - 1); const cutIso = cut.toISOString().slice(0, 10);
    baseAll = book.filter(r => { const o = String(r.office_name || '—').trim(); return branchYear[o] && String(r.initial_service || '').slice(0, 4) === String(branchYear[o]) && String(r.initial_service) <= cutIso; });
    countedAll = baseAll.filter(r => { if (!r._effCancel) return false; const l = semLifeMonths(r); return l != null && l < 12; });
    st = ''; en = ''; label = 'Each office’s year ' + bm[1] + ' · lost in the first 12 months';
  }
  else { const T = semMetric('trailing12_attrition')(book); baseAll = T.rows.boy; countedAll = T.rows.counted; st = T.st; en = T.en; label = 'Trailing 12 months (' + st + ' → ' + en + ')'; }
  const years = [...new Set(book.map(r => String(r.initial_service || '').slice(0, 4)).filter(y => /^20\d\d$/.test(y)))].sort().reverse();
  const company = _riStats(baseAll, countedAll);
  const byB = new Map(), cByB = new Map();
  for (const r of baseAll) { const o = String(r.office_name || '—').trim(); (byB.get(o) || byB.set(o, []).get(o)).push(r); }
  for (const r of countedAll) { const o = String(r.office_name || '—').trim(); (cByB.get(o) || cByB.set(o, []).get(o)).push(r); }
  const branches = [...byB.entries()].map(([name, base]) => Object.assign(_riStats(base, cByB.get(name) || []), { name }))
    .sort((a, b) => (b.base >= RI_MIN_BASE) - (a.base >= RI_MIN_BASE) || (a.rate || 0) - (b.rate || 0));
  // Mix-adjusted expectation: each branch's own contract-length × channel mix at the COMPANY's rate for each cell.
  const cellRate = {}; for (const k in company.cells) { const c = company.cells[k]; cellRate[k] = c.base ? c.cancels / c.base : 0; }
  branches.forEach(b => { let e = 0; for (const k in b.cells) e += b.cells[k].base * (cellRate[k] != null ? cellRate[k] : (company.rate || 0)); b.expected = b.base ? e / b.base : null; });
  const ranked = branches.filter(b => b.base >= RI_MIN_BASE);
  ranked.forEach((b, i) => { b.rank = i + 1; });
  // Across-branch relationships (Pearson r) between a trait of the book and the branch's attrition.
  const corr = (f) => { const xs = ranked.map(f), ys = ranked.map(b => b.rate); const ok = xs.map((x, i) => x != null && ys[i] != null); const X = xs.filter((_, i) => ok[i]), Y = ys.filter((_, i) => ok[i]); const n = X.length; if (n < 5) return null;
    const mx = X.reduce((a, v) => a + v, 0) / n, my = Y.reduce((a, v) => a + v, 0) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (X[i] - mx) * (Y[i] - my); sxx += (X[i] - mx) ** 2; syy += (Y[i] - my) ** 2; } return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null; };
  const rels = [
    { k: 'ap', label: 'autopay share', f: b => b.apPct },
    { k: 'multi', label: 'multi-year (18–24 mo) share', f: b => b.multiPct },
    { k: 'd2d', label: 'door-to-door share', f: b => b.d2dPct },
    { k: 'arv', label: 'average annual price', f: b => b.arvAvg },
    { k: 'pd', label: 'share of active accounts 30+ days past due', f: b => b.pastDuePct },
  ].map(x => Object.assign(x, { r: corr(x.f) })).filter(x => x.r != null);
  branches.forEach(b => { b.cohortYear = branchYear[b.name] || null; });
  const notReady = bm ? Object.keys(branchYear).filter(o => !branches.some(b => b.name === o)).map(o => ({ name: o, year: branchYear[o] })) : [];
  // Trend (per Isaac, Nov 19 — "patterns, insights and trends"): each office's attrition the year before this window.
  let prior = null;
  try {
    const py = mm && mm[1] === 'year' ? Number(mm[2]) - 1 : (!mm && !bm ? new Date().getFullYear() - 1 : null);
    if (py) {
      const P = semMetric('annual_attrition')(book, py), pb = {}, pc = {};
      for (const r of P.rows.boy) { const o = String(r.office_name || '—').trim(); pb[o] = (pb[o] || 0) + 1; }
      for (const r of P.rows.counted) { const o = String(r.office_name || '—').trim(); pc[o] = (pc[o] || 0) + 1; }
      const by = {}; for (const o in pb) if (pb[o] >= RI_MIN_BASE) by[o] = (pc[o] || 0) / pb[o];
      // Full stats for the year before, company and each office (per Isaac, Nov 25 — trends by office): which
      // reasons grew or shrank and whether losses are coming earlier, on the same definitions as the current window.
      const gb = new Map(), gc = new Map();
      for (const r of P.rows.boy) { const o = String(r.office_name || '—').trim(); (gb.get(o) || gb.set(o, []).get(o)).push(r); }
      for (const r of P.rows.counted) { const o = String(r.office_name || '—').trim(); (gc.get(o) || gc.set(o, []).get(o)).push(r); }
      const S = {}; for (const o in by) S[o] = _riStats(gb.get(o) || [], gc.get(o) || []);
      prior = { year: py, company: P.rows.boy.length ? P.rows.counted.length / P.rows.boy.length : null, by, S, companyS: _riStats(P.rows.boy, P.rows.counted) };
    }
  } catch (e) { prior = null; }
  const out = { company, branches, ranked, rels, st, en, label, mode, years, isBranchYr: !!bm, notReady, prior };
  _riMemo.book = book; _riMemo.key = key; _riMemo.out = out;
  return out;
}
// The focus branch: exactly one branch left in the 🏢 picker, else the one clicked in the table here.
function _riFocusName(D) {
  const off = (typeof retenBranchesOff === 'function') ? retenBranchesOff() : new Set();
  const inB = D.branches.filter(b => !off.has(b.name));
  if (off.size && inB.length === 1) return inB[0].name;
  if (state._retenInsBranch && D.branches.some(b => b.name === state._retenInsBranch)) return state._retenInsBranch;
  return null;
}
// ── The at-a-glance view (per Isaac, Dec 28 2026: "mock up the insights tab into more digestible information and
// visuals"). Same D as the tables below, so every bar ties to them: headline tiles, the offices on one chart against
// the company, when customers leave, why they leave, and the few things worth acting on in plain sentences. The full
// tables stay underneath behind "Show the detail".
function _riSummary(D, h) {
  const { pct, pts, n, bad, good, tc, drill, B } = h;
  const C = D.company, PR = D.prior, PC = PR && PR.companyS;
  const reasonOf = (r) => String(reportingCancelReasonOf(r) || 'Unspecified').trim() || 'Unspecified';
  const muted = { color: 'var(--text-muted)' };
  const head = (t, sub) => el('div', {}, el('div', { class: 'text-[11px] uppercase tracking-widest font-bold' }, t), sub ? el('div', { class: 'text-[11px]', style: muted }, sub) : null);
  const panel = (...kids) => el('div', { class: 'rounded-xl border p-3 flex flex-col gap-2.5', style: { borderColor: 'var(--border)' } }, ...kids);
  const click = (fn) => fn ? { cursor: 'pointer' } : {};
  // Tiles
  const rateLbl = D.mode === 't12' ? 'Attrition · trailing 12' : /^cohort/.test(D.mode) ? 'Cohort lost to date' : D.isBranchYr ? 'Lost in first 12 months' : 'Attrition · ' + D.mode.slice(5);
  const dPrior = PR && PR.company != null && C.rate != null ? C.rate - PR.company : null;
  const pd = C.baseRows.filter(r => !r._effCancel && (Number(r.days_past_due) || 0) >= 30), pdArv = pd.reduce((t, r) => t + (Number(r.annual_recurring_value) || 0), 0);
  const tile = (label, big, sub, tone, fn) => el('div', { class: 'rounded-xl border px-3 py-2.5' + (fn ? ' hover:brightness-95' : ''), style: Object.assign({ borderColor: 'var(--border)', background: 'var(--card)' }, click(fn)), onclick: fn || null, title: fn ? 'Click for the accounts' : '' },
    el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label),
    el('div', { class: 'text-2xl font-black tabular-nums', style: { color: tone || 'var(--text)' } }, big),
    sub ? el('div', { class: 'text-[11px] tabular-nums', style: muted }, sub) : null);
  const tiles = el('div', { class: 'grid gap-2', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' } },
    tile(rateLbl, pct(C.rate), dPrior == null ? n(C.base) + ' accounts in the book' : (dPrior > 0 ? '▲ ' : '▼ ') + pts(dPrior).replace(/^[+−]/, '') + ' vs ' + PR.year + ' (' + pct(PR.company) + ')', dPrior == null ? null : dPrior > 0.005 ? bad : dPrior < -0.005 ? good : null),
    tile('Accounts lost', n(C.cancels), 'of ' + n(C.base) + ' in the book', null, drill('Company · lost', C.cancelRows)),
    tile('Yearly value lost', fmt.usd0(C.arvLost || 0), C.cancels ? fmt.usd0((C.arvLost || 0) / C.cancels) + ' a year per lost account' : null, bad),
    tile('Lost in their first year', pct(C.firstYrPct, 0), 'of the accounts lost', null, drill('Company · lost in the first 12 months', C.cancelRows.filter(r => { const l = semLifeMonths(r); return l != null && l < 12; }))),
    tile('At risk next', n(pd.length), '30+ days past due · ' + fmt.usd0(pdArv) + ' a year', pd.length ? '#A9441F' : null, drill('Company · 30+ days past due', pd)));
  // Offices on one chart: bar = attrition, line = the company, tick = what its mix predicts.
  const list = D.ranked.concat(D.branches.filter(b => b.base < RI_MIN_BASE && b.base >= 30)).slice().sort((a, b) => (b.rate || 0) - (a.rate || 0));
  const max = Math.max(0.05, C.rate || 0, ...list.map(b => b.rate || 0)) * 1.08;
  const X = (v) => Math.max(0, Math.min(100, (v || 0) / max * 100)) + '%';
  const offBar = (b) => { const d = (b.rate || 0) - (C.rate || 0), col = d > 0.01 ? bad : d < -0.01 ? good : '#8A8F87', was = PR && PR.by ? PR.by[b.name] : null, dw = was != null && b.rate != null ? b.rate - was : null, sel = B && B.name === b.name;
    return el('div', { class: 'flex items-center gap-2 text-[11px] cursor-pointer hover:brightness-95 rounded', style: { background: sel ? 'rgba(223,100,58,.08)' : '' }, onclick: () => { state._retenInsBranch = state._retenInsBranch === b.name ? null : b.name; _riRefresh(); }, title: tc(b.name) + ': ' + pct(b.rate) + ' of ' + n(b.base) + ' accounts · its mix predicts ' + pct(b.expected) + ' · click to compare it with the other offices' },
      el('span', { class: 'truncate font-semibold', style: { width: '120px', flexShrink: 0 } }, tc(b.name) + (b.base < RI_MIN_BASE ? ' ·' : '')),
      el('div', { style: { position: 'relative', flex: '1', height: '14px', background: 'var(--card-2)', borderRadius: '3px', minWidth: '140px' } },
        el('div', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: X(b.rate), background: col, opacity: b.base < RI_MIN_BASE ? 0.45 : 0.85, borderRadius: '3px' } }),
        b.expected != null ? el('div', { title: 'Its mix predicts ' + pct(b.expected), style: { position: 'absolute', left: X(b.expected), top: '-2px', bottom: '-2px', width: '2px', background: 'var(--text)' } }) : null,
        el('div', { style: { position: 'absolute', left: X(C.rate), top: '-4px', bottom: '-4px', width: '0', borderLeft: '1px dashed var(--text-muted)' } })),
      el('span', { class: 'tabular-nums font-bold', style: { width: '46px', textAlign: 'right' } }, pct(b.rate)),
      el('span', { class: 'tabular-nums', style: { width: '64px', textAlign: 'right', color: col } }, pts(d)),
      el('span', { class: 'tabular-nums', style: { width: '54px', textAlign: 'right', color: dw == null ? 'var(--text-subtle)' : dw > 0.005 ? bad : dw < -0.005 ? good : 'var(--text-muted)' }, title: dw == null ? '' : 'vs ' + PR.year + ': ' + pct(was) }, dw == null ? '' : (dw > 0 ? '▲' : '▼') + Math.abs(dw * 100).toFixed(1))); };
  const offices = panel(head('Where · attrition by office', 'Bar = office · dashed line = company ' + pct(C.rate) + ' · black tick = what its contract-length and channel mix predicts. Click an office to compare it.'),
    el('div', { class: 'flex items-center gap-2 text-[9px] uppercase tracking-wider', style: muted }, el('span', { style: { width: '120px' } }, 'Office'), el('span', { style: { flex: 1 } }, ''), el('span', { style: { width: '46px', textAlign: 'right' } }, 'Rate'), el('span', { style: { width: '64px', textAlign: 'right' } }, 'vs co.'), el('span', { style: { width: '54px', textAlign: 'right' } }, PR ? 'vs ' + PR.year : '')),
    ...list.map(offBar));
  // When: share of losses by customer age, as columns.
  const lifeMax = Math.max(0.01, ...RI_LIFE.map(L => (C.life[L.k] || 0) / (C.cancels || 1)));
  const when = panel(head('When they leave', 'Share of the accounts lost, by how long they had been a customer'),
    el('div', { class: 'flex items-end gap-2', style: { height: '150px' } }, ...RI_LIFE.map(L => { const v = (C.life[L.k] || 0) / (C.cancels || 1), pv = PC && PC.cancels ? (PC.life[L.k] || 0) / PC.cancels : null;
      const fn = drill('Company · ' + L.label, C.cancelRows.filter(r => { const l = semLifeMonths(r); return l != null && l >= L.lo && l < L.hi; }));
      return el('div', { class: 'flex-1 flex flex-col items-center justify-end gap-1 h-full' + (fn ? ' hover:brightness-95' : ''), style: click(fn), onclick: fn, title: L.label + ' (' + L.note + '): ' + n(C.life[L.k] || 0) + ' lost' + (pv != null ? ' · ' + pct(pv, 0) + ' in ' + PR.year : '') },
        el('div', { class: 'text-[11px] font-bold tabular-nums' }, pct(v, 0)),
        el('div', { style: { width: '100%', maxWidth: '56px', height: Math.max(2, v / lifeMax * 100) + 'px', background: L.lo < 6 ? bad : L.lo < 14 ? '#A9441F' : '#8A8F87', borderRadius: '4px 4px 0 0', opacity: 0.85 } })); })),
    el('div', { class: 'flex gap-2' }, ...RI_LIFE.map(L => el('div', { class: 'flex-1 text-center text-[10px] leading-tight', style: muted }, L.label.replace('Months ', '').replace('Month ', ''), el('br'), el('span', { style: { color: 'var(--text-subtle)' } }, L.note)))));
  // Why: the top reasons, share of the losses, and how they moved against the year before.
  const rs = Object.entries(C.reasons).sort((a, b) => b[1] - a[1]).slice(0, 7), rMax = rs.length ? rs[0][1] : 1;
  const why = panel(head('Why they leave', 'Top cancel reasons · share of the accounts lost' + (PC ? ' · change in share of the book vs ' + PR.year : '')),
    ...rs.map(([k, v]) => { const share = v / (C.cancels || 1), d = PC && PC.base ? v / C.base - (PC.reasons[k] || 0) / PC.base : null, fn = drill('Company · ' + k, C.cancelRows.filter(r => reasonOf(r) === k));
      return el('div', { class: 'flex items-center gap-2 text-[11px]' + (fn ? ' hover:brightness-95' : ''), style: click(fn), onclick: fn, title: n(v) + ' accounts · ' + pct(v / C.base) + ' of the book' },
        el('span', { class: 'truncate', style: { width: '170px', flexShrink: 0 } }, k),
        el('div', { style: { flex: 1, height: '12px', background: 'var(--card-2)', borderRadius: '3px', minWidth: '80px', position: 'relative' } }, el('div', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: (v / rMax * 100) + '%', background: 'var(--accent)', opacity: 0.8, borderRadius: '3px' } })),
        el('span', { class: 'tabular-nums font-bold', style: { width: '40px', textAlign: 'right' } }, pct(share, 0)),
        el('span', { class: 'tabular-nums', style: { width: '54px', textAlign: 'right', color: d == null ? 'var(--text-subtle)' : d > 0.003 ? bad : d < -0.003 ? good : 'var(--text-muted)' } }, d == null ? '' : (d > 0 ? '▲' : '▼') + Math.abs(d * 100).toFixed(1))); }));
  // What to act on: up to four plain sentences, each arithmetic on the same book.
  const acts = [];
  const RK = D.ranked;
  const worst = RK.filter(b => b.expected != null).map(b => ({ b, d: (b.rate || 0) - b.expected })).sort((a, b) => b.d - a.d)[0];
  if (worst && worst.d >= 0.02) { const extra = Math.round(((worst.b.rate || 0) - (C.rate || 0)) * worst.b.base);
    acts.push(['bad', tc(worst.b.name) + ' loses ' + pts(worst.d).replace('+', '') + ' more than its mix predicts', pct(worst.b.rate) + ' vs ' + pct(worst.b.expected) + ' expected' + (extra > 0 ? ' — about ' + n(extra) + ' accounts above the company rate' : '') + '.', drill(tc(worst.b.name) + ' · lost', worst.b.cancelRows)]); }
  const best = RK.filter(b => b.expected != null).map(b => ({ b, d: (b.rate || 0) - b.expected })).sort((a, b) => a.d - b.d)[0];
  if (best && best.d <= -0.02) acts.push(['good', tc(best.b.name) + ' beats its mix by ' + pts(best.d).replace('−', ''), pct(best.b.rate) + ' vs ' + pct(best.b.expected) + ' expected — worth copying.', null]);
  if (PC && PC.base) { const g = Object.keys(C.reasons).map(k => ({ k, d: (C.reasons[k] || 0) / C.base - (PC.reasons[k] || 0) / PC.base })).sort((a, b) => b.d - a.d)[0];
    if (g && g.d >= 0.005) acts.push(['bad', g.k + ' is growing', pts(g.d) + ' of the book vs ' + PR.year + ' (' + n(C.reasons[g.k]) + ' accounts).', drill('Company · ' + g.k, C.cancelRows.filter(r => reasonOf(r) === g.k))]); }
  const rel = D.rels.filter(x => Math.abs(x.r) >= 0.45).sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0];
  if (rel) acts.push(['warn', 'Offices with a higher ' + rel.label + ' lose ' + (rel.r < 0 ? 'fewer' : 'more') + ' customers', 'r = ' + rel.r.toFixed(2) + ' across ' + RK.length + ' offices — a pattern, not proof of the cause.', null]);
  if (pd.length >= 10) acts.push(['warn', n(pd.length) + ' active accounts are 30+ days past due', 'worth ' + fmt.usd0(pdArv) + ' a year — the next cancels if nothing changes.', drill('Company · 30+ days past due', pd)]);
  const dot = { bad, good, warn: '#A9441F' };
  const actBox = acts.length ? panel(head('What to act on'), el('div', { class: 'grid gap-2', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' } },
    ...acts.slice(0, 4).map(([t, h1, txt, fn]) => el('div', { class: 'rounded-lg p-2.5 text-[12px]' + (fn ? ' hover:brightness-95' : ''), style: Object.assign({ background: 'var(--card-2)', borderLeft: '3px solid ' + dot[t] }, click(fn)), onclick: fn, title: fn ? 'Click for the accounts' : '' },
      el('div', { class: 'font-bold' }, h1), el('div', { style: muted }, txt))))) : null;
  return el('div', { class: 'flex flex-col gap-3' }, tiles, actBox,
    el('div', { class: 'grid gap-3', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))' } }, offices, el('div', { class: 'flex flex-col gap-3' }, when, why)));
}
function retenInsightsCard() {
  let D; try { D = retenBranchInsightsData(); } catch (e) { console.warn('[insights]', e); D = null; }
  if (!D || !D.company.base) return null;
  const C = D.company;
  const pct = (v, d) => v == null ? '—' : (v * 100).toFixed(d == null ? 1 : d) + '%';
  const pts = (v) => v == null ? '—' : (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(1) + ' pts';
  const n = (v) => Number(v || 0).toLocaleString();
  const bad = '#DC2626', good = '#5F6C5B';
  const tc = (s) => (typeof _titleCaseWords === 'function' ? _titleCaseWords(s) : s);
  const focus = _riFocusName(D);
  const B = focus ? D.branches.find(b => b.name === focus) : null;
  const drill = (title, rows) => rows && rows.length ? () => openReportingDrillModal({ chartTitle: 'Insights · ' + title, sliceLabel: n(rows.length) + ' subscriptions', rows, formatValue: fmt.usd0 }) : null;
  const sec = (title, sub, ...kids) => el('div', { class: 'flex flex-col gap-2' },
    el('div', {}, el('div', { class: 'text-[11px] uppercase tracking-widest font-bold' }, title), sub ? el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, sub) : null), ...kids);
  // A diverging bar: the branch's points above (red) or below (green) the company.
  const gapBar = (label, d, extra, onClick) => {
    const w = Math.min(100, Math.abs(d || 0) / 0.10 * 100);   // 10 pts fills one side of the track
    return el('div', { class: 'flex items-center gap-2 text-[11px]' + (onClick ? ' cursor-pointer hover:brightness-95' : ''), onclick: onClick || null, title: onClick ? 'Click for the accounts' : '' },
      el('span', { class: 'truncate', style: { width: '210px', flexShrink: 0 } }, label),
      el('div', { style: { position: 'relative', flex: '1', height: '10px', background: 'var(--card-2)', borderRadius: '3px', minWidth: '120px' } },
        el('div', { style: { position: 'absolute', left: '50%', top: '-2px', bottom: '-2px', width: '1px', background: 'var(--border-2)' } }),
        el('div', { style: { position: 'absolute', top: '0', bottom: '0', borderRadius: '3px', background: d > 0 ? bad : good, left: d > 0 ? '50%' : (50 - w / 2) + '%', width: (w / 2) + '%' } })),
      el('span', { class: 'tabular-nums font-bold', style: { width: '74px', textAlign: 'right', color: d > 0 ? bad : good } }, pts(d)),
      extra ? el('span', { class: 'tabular-nums', style: { width: '170px', color: 'var(--text-muted)' } }, extra) : null);
  };

  // ── League table (always) ──
  // Life-month bands (share of the cancels): only the ones this window can reach —
  // a branch's year N is measured over 12 months, a cohort only as old as it is.
  // Columns (per Isaac, Nov 25 — "that top table doesn't give me the best metrics"): what was lost in accounts AND
  // dollars, the rate, which way it is heading, whether it is the office or its mix, the reason behind most of it,
  // how early customers leave, and the three levers an office controls (autopay, long agreements, past due).
  // Replaces five "lost in N–N months" columns with one; the full timing is in the office comparison below.
  const PRby = (D.prior && D.prior.by) || null;
  const baseLbl = /^cohort/.test(D.mode) || D.isBranchYr ? 'Cohort' : D.mode === 't12' ? 'Book a year ago' : 'Book on Jan 1';
  const rateLbl = D.mode === 't12' ? 'Attrition (T12)' : /^cohort/.test(D.mode) ? 'Lost to date' : D.isBranchYr ? 'Lost in 1st 12 mo' : 'Attrition';
  const earlyLbl = D.isBranchYr ? 'Left in first 6 mo' : 'Left in first year';
  const cols = [[D.isBranchYr ? 'Office · cohort year' : 'Office', 'left'], [baseLbl, 'right'], ['Lost', 'right'], ['Yearly value lost', 'right'], [rateLbl, 'right'], ['vs company', 'right'],
    ...(PRby ? [['vs ' + D.prior.year, 'right']] : []), ['vs its mix', 'right'], ['Top reason', 'left'], [earlyLbl, 'right'], ['Autopay', 'right'], ['Multi-year', 'right'], ['Past due 30+', 'right']];
  const _thTip = { 'Lost': 'Accounts counted as lost in this window — click for the list', 'Yearly value lost': 'Annual recurring value of the plans lost', 'vs company': 'Office attrition minus the company’s',
    'vs its mix': 'Office attrition minus what it would lose at the other offices’ rate for each contract length and channel it sells — above zero is the office, not what it sells',
    'Top reason': 'The cancel reason that took the largest share of the office’s book', 'Left in first year': 'Share of the office’s lost accounts that left inside 12 months of their first service', 'Left in first 6 mo': 'Share of the office’s lost accounts that left inside 6 months of their first service',
    'Autopay': 'Share of the book on autopay', 'Multi-year': 'Share of the book on 18–24 month agreements', 'Past due 30+': 'Share of active accounts 30+ days past due' };
  const th = (l, a) => el('th', { class: 'px-2 py-1.5 font-semibold', style: { textAlign: a, verticalAlign: 'bottom', lineHeight: '1.25', whiteSpace: l === 'Office' || l === 'Top reason' ? 'nowrap' : 'normal', minWidth: a === 'right' ? '58px' : '' }, title: _thTip[l] || (/^vs \d{4}$/.test(l) ? 'Attrition now minus the office’s attrition that year' : '') }, l);
  const td = (v, a, sty, onclick) => el('td', { class: 'px-2 py-1.5 tabular-nums whitespace-nowrap' + (onclick ? ' underline' : ''), style: Object.assign({ textAlign: a }, sty || {}), onclick: onclick ? (e) => { e.stopPropagation(); onclick(); } : null }, v);
  const tone = (d, eps) => d == null ? {} : { color: d > (eps || 0) ? bad : d < -(eps || 0) ? good : 'var(--text-muted)' };
  const row = (b, isCo) => { const nm = isCo ? (D.isBranchYr ? 'All offices' : 'Company') : tc(b.name);
    const was = isCo ? (D.prior && D.prior.company) : (PRby ? PRby[b.name] : null), dWas = was != null && b.rate != null ? b.rate - was : null;
    const dMix = !isCo && b.expected != null && b.rate != null ? b.rate - b.expected : null, T = b.topReason;
    const early = D.isBranchYr ? (b.bandPct || [])[0] : b.firstYrPct;
    return el('tr', { class: 'border-t' + (isCo ? '' : ' cursor-pointer hover:brightness-95'), style: { borderColor: 'var(--border)', background: B && b === B ? 'rgba(223,100,58,.08)' : isCo ? 'var(--card-2)' : '', fontWeight: isCo ? '700' : '' },
      onclick: isCo ? null : () => { state._retenInsBranch = state._retenInsBranch === b.name ? null : b.name; _riRefresh(); }, title: isCo ? '' : 'Click to compare this office with the others' },
    td((b.rank ? '#' + b.rank + ' ' : '') + nm + (!isCo && D.isBranchYr && b.cohortYear ? ' · ' + b.cohortYear : '') + (b.base < RI_MIN_BASE && !isCo ? ' (small)' : ''), 'left'),
    td(n(b.base), 'right'), td(n(b.cancels), 'right', null, drill(nm + ' · lost', b.cancelRows)),
    td(fmt.usd0(b.arvLost || 0), 'right'),
    td(pct(b.rate), 'right', { fontWeight: '700' }),
    td(isCo ? '—' : pts((b.rate || 0) - (C.rate || 0)), 'right', isCo ? {} : tone((b.rate || 0) - (C.rate || 0))),
    ...(PRby ? [td(dWas == null ? '—' : pts(dWas), 'right', tone(dWas, 0.005))] : []),
    td(dMix == null ? '—' : pts(dMix), 'right', tone(dMix, 0.005)),
    td(T ? T.k + ' · ' + pct(T.pct) : '—', 'left', { maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis' }, T ? drill(nm + ' · ' + T.k, b.cancelRows.filter(r => (String(reportingCancelReasonOf(r) || 'Unspecified').trim() || 'Unspecified') === T.k)) : null),
    td(pct(early, 0), 'right'), td(pct(b.apPct, 0), 'right'), td(pct(b.multiPct, 0), 'right'), td(pct(b.pastDuePct, 0), 'right')); };
  const league = el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-[11px]' },
    el('thead', { class: 'text-[9px] uppercase tracking-wider', style: { color: 'var(--text-muted)' } }, el('tr', {}, ...cols.map(([l, a]) => th(l, a)))),
    el('tbody', {}, row(C, true), ...D.branches.map(b => row(b, false)),
      ...(D.notReady || []).map(x => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', color: 'var(--text-subtle)' } },
        el('td', { class: 'px-2 py-1.5 whitespace-nowrap' }, tc(x.name) + ' · ' + x.year), el('td', { colspan: cols.length - 1, class: 'px-2 py-1.5 text-[11px]' }, 'Year ' + D.mode.slice(-1) + ' isn’t 12 months old yet — nothing to compare'))))));

  // ── Patterns across branches ──
  const relLines = D.rels.filter(x => Math.abs(x.r) >= 0.45).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).map(x =>
    el('div', { class: 'text-[11px]' }, '• Offices with a higher ', el('b', {}, x.label), x.r < 0 ? ' tend to have LOWER attrition' : ' tend to have HIGHER attrition', el('span', { style: { color: 'var(--text-muted)' } }, ' (r = ' + x.r.toFixed(2) + ' across ' + D.ranked.length + ' offices)')));

  // ── Patterns, insights & trends, BY OFFICE (per Isaac, Nov 25): one row an office, three columns —
  //   What's happening (everything that used to sit under Act on now / Outliers / Patterns),
  //   Trend (against the year before), and Why (what drives it, when it happens, what it costs).
  // Every line is arithmetic on the same book as the table above; nothing is a guess at a cause the data can't show.
  const insightsBlock = (() => {
    const RK = D.ranked; if (!RK.length) return null;
    const P = (v, d) => pct(v, d == null ? 1 : d);
    const dotOf = { bad, good, warn: '#A9441F', mute: 'var(--border-2)' };
    const item = (tone, head, text, rows, title) => el('div', { class: 'flex items-start gap-2 text-[12px]' + (rows && rows.length ? ' cursor-pointer hover:brightness-95' : ''), onclick: rows && rows.length ? drill(title || head, rows) : null, title: rows && rows.length ? 'Click for the accounts' : '' },
      el('span', { style: { width: '8px', height: '8px', borderRadius: '50%', marginTop: '5px', flexShrink: 0, background: dotOf[tone] || dotOf.warn } }),
      el('span', {}, head ? el('b', {}, head) : null, head ? ' ' : '', text));
    const reasonOf = (r) => String(reportingCancelReasonOf(r) || 'Unspecified').trim() || 'Unspecified';
    const PR = D.prior, PS = (PR && PR.S) || null;
    const rates = RK.map(b => b.rate || 0), mu = rates.reduce((a, v) => a + v, 0) / rates.length, sd = Math.sqrt(rates.reduce((a, v) => a + (v - mu) ** 2, 0) / rates.length) || 0;
    const early = (x) => x.firstYrPct || 0;
    const pdRowsOf = (b) => b.baseRows.filter(r => !r._effCancel && (Number(r.days_past_due) || 0) >= 30);
    const arvOf = (rows) => rows.reduce((t, r) => t + (Number(r.annual_recurring_value) || 0), 0);
    // Reasons as a share of the book: this window vs another set of stats (the company, or the same office a year before).
    const reasonGaps = (b, o) => [...new Set(Object.keys(b.reasons).concat(Object.keys(o.reasons)))].map(k => ({ k, b: (b.reasons[k] || 0) / b.base, c: o.base ? (o.reasons[k] || 0) / o.base : 0, n: b.reasons[k] || 0 })).map(x => Object.assign(x, { d: x.b - x.c }));

    const happening = (b) => { const out = [], nm = tc(b.name), small = b.base < RI_MIN_BASE;
      if (small) { out.push(item((b.rate || 0) >= (C.rate || 0) + 0.10 ? 'warn' : 'mute', 'Small office (' + n(b.base) + ' accounts):', P(b.rate) + ' vs ' + P(C.rate) + ' company — too small to rank' + ((b.rate || 0) >= (C.rate || 0) + 0.10 ? ', big enough to watch.' : '.'), b.cancelRows, nm + ' · lost')); return out; }
      const dMix = (b.rate || 0) - (b.expected || 0);
      if (dMix >= 0.02) out.push(item('bad', pts(dMix).replace('+', '') + ' worse than its mix predicts', '(' + P(b.rate) + ' lost vs ' + P(b.expected) + ' expected).', b.cancelRows, nm + ' · lost'));
      else if (dMix <= -0.02) out.push(item('good', pts(dMix).replace('−', '') + ' better than its mix predicts', '(' + P(b.rate) + ' lost vs ' + P(b.expected) + ' expected).'));
      if (sd > 0) { const z = ((b.rate || 0) - mu) / sd; if (Math.abs(z) >= 1.2) out.push(item(z > 0 ? 'bad' : 'good', z > 0 ? 'The high outlier:' : 'The low outlier:', P(b.rate) + ' vs a ' + P(mu) + ' office average.')); }
      const hot = reasonGaps(b, C).filter(x => x.d >= 0.015).sort((x, y) => y.d - x.d)[0];
      if (hot) out.push(item('bad', hot.k + ' is running hot:', P(hot.b) + ' of its book vs ' + P(hot.c) + ' company (' + n(hot.n) + ' accounts).', b.cancelRows.filter(r => reasonOf(r) === hot.k), nm + ' · ' + hot.k));
      if (b.pastDuePct != null && C.pastDuePct != null && b.pastDue >= 15 && b.pastDuePct >= C.pastDuePct * 1.4) out.push(item('bad', n(b.pastDue) + ' active accounts 30+ days past due', '(' + P(b.pastDuePct) + ' vs ' + P(C.pastDuePct) + ' company).', pdRowsOf(b), nm + ' · 30+ days past due'));
      if (early(b) - early(C) >= 0.08 && b.cancels >= 30) out.push(item('warn', P(early(b), 0) + ' of its losses are first-year customers', 'vs ' + P(early(C), 0) + ' company.', b.cancelRows.filter(r => { const l = semLifeMonths(r); return l != null && l < 12; }), nm + ' · lost in the first 12 months'));
      if (b.apPct != null && C.apPct != null && b.apPct <= C.apPct - 0.08) out.push(item('warn', 'Autopay ' + P(b.apPct, 0), 'vs ' + P(C.apPct, 0) + ' company.'));
      if (b.multiPct != null && C.multiPct != null && b.multiPct <= C.multiPct - 0.08) out.push(item('warn', 'Multi-year ' + P(b.multiPct, 0), 'vs ' + P(C.multiPct, 0) + ' company — fewer long agreements.'));
      if (!out.length) out.push(item('mute', '', 'In line with the company: ' + P(b.rate) + ' vs ' + P(C.rate) + ', nothing flagged.'));
      return out; };

    const trendOf = (b, was) => { const out = [];
      if (!was || was.rate == null || b.rate == null) { out.push(item('mute', '', PR ? 'No ' + PR.year + ' number to compare (too small or not open then).' : 'This view has no earlier year to compare — use Trailing 12 months or a calendar year.')); return out; }
      const d = b.rate - was.rate;
      out.push(item(d > 0.01 ? 'bad' : d < -0.01 ? 'good' : 'mute', d > 0.01 ? 'Getting worse:' : d < -0.01 ? 'Getting better:' : 'Flat:', P(b.rate) + ' now vs ' + P(was.rate) + ' in ' + PR.year + ' (' + pts(d) + ').'));
      const mv = reasonGaps(b, was).filter(x => Math.abs(x.d) >= 0.01).sort((x, y) => y.d - x.d);
      const up = mv[0] && mv[0].d > 0 ? mv[0] : null, dn = mv.length && mv[mv.length - 1].d < 0 ? mv[mv.length - 1] : null;
      if (up) out.push(item('bad', up.k + ' is growing:', P(up.b) + ' of the book vs ' + P(up.c) + ' in ' + PR.year + ' (' + pts(up.d) + ').', b.cancelRows.filter(r => reasonOf(r) === up.k), tc(b.name || 'Company') + ' · ' + up.k));
      if (dn) out.push(item('good', dn.k + ' is shrinking:', P(dn.b) + ' of the book vs ' + P(dn.c) + ' in ' + PR.year + ' (' + pts(dn.d) + ').'));
      const de = early(b) - early(was);
      if (Math.abs(de) >= 0.05 && b.cancels >= 30 && was.cancels >= 30) out.push(item(de > 0 ? 'bad' : 'good', de > 0 ? 'Losing customers earlier:' : 'Losing customers later:', P(early(b), 0) + ' of losses were first-year customers vs ' + P(early(was), 0) + ' in ' + PR.year + '.'));
      return out; };

    const whyOf = (b) => { const out = [], nm = tc(b.name);
      if (b.base < RI_MIN_BASE) { out.push(item('mute', '', 'Too few accounts for a reliable read on what drives it.')); return out; }
      const gap = (b.rate || 0) - (C.rate || 0), mixGap = (b.expected || 0) - (C.rate || 0), perf = (b.rate || 0) - (b.expected || 0);
      if (Math.abs(gap) >= 0.01) out.push(item('mute', 'Mix or the office:', 'of its ' + pts(gap) + ' against the company, ' + pts(mixGap) + ' is what it sells (contract lengths and channels) and ' + pts(perf) + ' is how the office performs on the same kind of account.'));
      const rg = reasonGaps(b, C).sort((x, y) => gap >= 0 ? y.d - x.d : x.d - y.d)[0];
      if (rg && Math.abs(rg.d) >= 0.005) out.push(item('mute', gap >= 0 ? 'Biggest driver:' : 'Where it does best:', rg.k + ' — ' + P(rg.b) + ' of the book vs ' + P(rg.c) + ' company (' + pts(rg.d) + ').', gap >= 0 ? b.cancelRows.filter(r => reasonOf(r) === rg.k) : null, nm + ' · ' + rg.k));
      const lf = RI_LIFE.map(L => ({ L, d: (b.life[L.k] || 0) / b.base - (C.life[L.k] || 0) / C.base, n: b.life[L.k] || 0 })).sort((x, y) => gap >= 0 ? y.d - x.d : x.d - y.d)[0];
      if (lf && Math.abs(lf.d) >= 0.005) out.push(item('mute', gap >= 0 ? 'When:' : 'Holds best in', (gap >= 0 ? 'the excess sits in ' : '') + lf.L.label.toLowerCase() + ' (' + lf.L.note + '), ' + pts(lf.d) + ' against the company.', gap >= 0 ? b.cancelRows.filter(r => { const l = semLifeMonths(r); return l != null && l >= lf.L.lo && l < lf.L.hi; }) : null, nm + ' · ' + lf.L.label));
      const extra = Math.round(gap * b.base), avg = b.cancels ? (b.arvLost || 0) / b.cancels : 0;
      if (extra >= 5) out.push(item('bad', 'What it costs:', 'at the company’s rate it would have kept about ' + n(extra) + ' more accounts, about ' + fmt.usd0(extra * avg) + ' a year.'));
      else if (extra <= -5) out.push(item('good', 'What it saves:', 'it kept about ' + n(-extra) + ' more accounts than the company’s rate would have, about ' + fmt.usd0(-extra * avg) + ' a year.'));
      const pd = pdRowsOf(b);
      if (pd.length >= 10) out.push(item('warn', 'At risk next:', n(pd.length) + ' active accounts are 30+ days past due, worth ' + fmt.usd0(arvOf(pd)) + ' a year.', pd, nm + ' · 30+ days past due'));
      return out; };

    // Company row: what holds across offices.
    const coHappen = D.rels.filter(x => Math.abs(x.r) >= 0.45).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).map(x => item('warn', 'Higher ' + x.label, (x.r < 0 ? 'goes with lower attrition' : 'goes with higher attrition') + ' across offices (r = ' + x.r.toFixed(2) + ', ' + RK.length + ' offices).'));
    { const over = RK.filter(b => (b.rate || 0) - (b.expected || 0) >= 0.02).length; coHappen.unshift(item(over ? 'warn' : 'mute', n(over) + ' of ' + RK.length + ' offices', 'lose more than their mix predicts.')); }
    const coWhy = [];
    if (C.topReason) coWhy.push(item('mute', 'Biggest driver:', C.topReason.k + ' — ' + P(C.topReason.pct) + ' of the book (' + n(C.topReason.n) + ' accounts).', C.cancelRows.filter(r => reasonOf(r) === C.topReason.k), 'Company · ' + C.topReason.k));
    coWhy.push(item('bad', 'What it costs:', n(C.cancels) + ' accounts lost, worth ' + fmt.usd0(C.arvLost || 0) + ' a year.', C.cancelRows, 'Company · lost'));
    { const pd = pdRowsOf(C); if (pd.length) coWhy.push(item('warn', 'At risk next:', n(pd.length) + ' active accounts are 30+ days past due, worth ' + fmt.usd0(arvOf(pd)) + ' a year.', pd, 'Company · 30+ days past due')); }

    const hd = (t, w) => el('th', { class: 'px-3 py-2 text-left text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)', background: 'var(--card-2)', width: w || '' } }, t);
    const cell = (list) => el('td', { class: 'px-3 py-2.5 align-top' }, el('div', { class: 'flex flex-col gap-1.5' }, ...list));
    const line = (name, sub, a, t, w, isCo) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', background: isCo ? 'var(--card-2)' : '' } },
      el('td', { class: 'px-3 py-2.5 align-top whitespace-nowrap' }, el('div', { class: 'text-[13px] font-black' }, name), el('div', { class: 'text-[11px] tabular-nums', style: { color: 'var(--text-muted)' } }, sub)),
      cell(a), cell(t), cell(w));
    const small = D.branches.filter(b => b.base < RI_MIN_BASE && b.base >= 30);
    const rowsEl = [line(D.isBranchYr ? 'All offices' : 'Company', P(C.rate) + ' lost', coHappen, trendOf(C, PR && PR.companyS), coWhy, true),
      ...RK.concat(small).map(b => line(tc(b.name), P(b.rate) + ' lost' + (b.rank ? ' · #' + b.rank + ' of ' + RK.length : ''), happening(b), trendOf(b, PS && PS[b.name]), whyOf(b)))];
    return sec('Patterns, insights & trends · by office', 'Click a line with accounts behind it to see them.',
      el('div', { class: 'scroll-x rounded-xl border', style: { borderColor: 'var(--border)' } }, el('table', { class: 'w-full', style: { borderCollapse: 'collapse', minWidth: '900px' } },
        el('thead', {}, el('tr', {}, hd('Office', '150px'), hd('What’s happening', '32%'), hd('Trend' + (PR ? ' · vs ' + PR.year : ''), '28%'), hd('Why, and what it costs'))),
        el('tbody', {}, ...rowsEl))));
  })();
  let focusBlock = null;
  const _nr = focus && !B && (D.notReady || []).find(x => x.name === focus);
  if (_nr) focusBlock = el('div', { class: 'rounded-xl p-3 text-[12px]', style: { background: 'var(--card-2)' } }, tc(_nr.name) + '\u2019s year ' + D.mode.slice(-1) + ' is ' + _nr.year + ' — those customers aren\u2019t 12 months old yet, so there\u2019s no like-for-like first-year number for it. Pick an earlier year or another window.');
  if (B) {
    // Compared with the OTHER branches (per Isaac: "how that branch is comparing to other branches"), not a company
    // total that includes the branch itself.
    const R = _riStats(C.baseRows.filter(r => String(r.office_name || '—').trim() !== B.name), C.cancelRows.filter(r => String(r.office_name || '—').trim() !== B.name));
    { const cr = {}; for (const k in R.cells) { const c = R.cells[k]; cr[k] = c.base ? c.cancels / c.base : 0; } let e = 0; for (const k in B.cells) e += B.cells[k].base * (cr[k] != null ? cr[k] : (R.rate || 0)); B.expectedVsRest = B.base ? e / B.base : null; }
    const gap = (B.rate || 0) - (R.rate || 0), mixGap = (B.expectedVsRest || 0) - (R.rate || 0), perfGap = (B.rate || 0) - (B.expectedVsRest || 0);
    // Reasons: each reason's share of the book lost, branch minus the other branches — the bars sum to the total gap.
    const keys = [...new Set(Object.keys(B.reasons).concat(Object.keys(R.reasons)))];
    const rs = keys.map(k => ({ k, b: (B.reasons[k] || 0) / B.base, c: (R.reasons[k] || 0) / R.base, n: B.reasons[k] || 0 })).map(x => Object.assign(x, { d: x.b - x.c })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    const topR = rs.slice(0, 8);
    const lifeRows = RI_LIFE.map(L => ({ L, b: (B.life[L.k] || 0) / B.base, c: (R.life[L.k] || 0) / R.base, n: B.life[L.k] || 0 })).map(x => Object.assign(x, { d: x.b - x.c }));
    const worstLife = lifeRows.slice().sort((a, b) => b.d - a.d)[0];
    const worstR = rs.filter(x => x.d > 0)[0], bestR = rs.filter(x => x.d < 0)[0];
    // Like-for-like: the branch vs the other branches inside each contract × channel cell.
    const cellRows = Object.keys(B.cells).map(k => { const b = B.cells[k], c = R.cells[k] || { base: 0, cancels: 0 }; return { k, base: b.base, b: b.base ? b.cancels / b.base : null, c: c.base ? c.cancels / c.base : null }; })
      .filter(x => x.base >= 40).sort((a, b) => b.base - a.base);
    const trait = (label, bv, cv, higherIsWorse, fmtv) => {
      const worse = bv != null && cv != null && (higherIsWorse ? bv > cv * 1.05 : bv < cv * 0.95);
      const better = bv != null && cv != null && (higherIsWorse ? bv < cv * 0.95 : bv > cv * 1.05);
      return el('div', { class: 'rounded-xl border px-3 py-2', style: { borderColor: worse ? 'rgba(220,38,38,.4)' : better ? 'rgba(95,108,91,.4)' : 'var(--border)' } },
        el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, label),
        el('div', { class: 'text-base font-black tabular-nums', style: { color: worse ? bad : better ? good : 'var(--text)' } }, fmtv(bv)),
        el('div', { class: 'text-[10px]', style: { color: 'var(--text-muted)' } }, 'other offices ' + fmtv(cv)));
    };
    // Plain-English read: the three things that explain most of this branch's difference.
    const say = [];
    if (D.isBranchYr) say.push(tc(B.name) + '\u2019s year ' + D.mode.slice(-1) + ' (' + (B.cohortYear || '—') + ', ' + n(B.base) + ' customers) lost ' + pct(B.rate) + ' in their first 12 months, versus ' + pct(R.rate) + ' for the other offices\u2019 own year ' + D.mode.slice(-1) + ' (' + n(R.base) + ' customers across ' + (D.branches.length - 1) + ' offices) — ' + pts(gap) + (B.rank ? ', #' + B.rank + ' of ' + D.ranked.length + '.' : '.'));
    else say.push(tc(B.name) + ' lost ' + pct(B.rate) + ' of its ' + n(B.base) + ' accounts (' + D.label.split(' · ')[0].replace(/ \(.*\)/, '') + ') versus ' + pct(R.rate) + ' of ' + n(R.base) + ' at the other offices (' + pts(gap) + ')' + (B.rank ? ', #' + B.rank + ' of ' + D.ranked.length + ' offices.' : '.'));
    if (Math.abs(mixGap) >= 0.01) say.push('Its mix accounts for ' + pts(mixGap) + ' (' + (mixGap > 0 ? 'more' : 'fewer') + ' of the contract lengths and channels that churn more at the other offices); the other ' + pts(perfGap) + ' is how the office performs on a like-for-like book.');
    else say.push('Its contract-length and channel mix is close to the other offices’, so the difference (' + pts(perfGap) + ') is performance on a like-for-like book.');
    if (worstR) say.push('The biggest driver is ' + worstR.k + ': ' + pct(worstR.b) + ' of the book lost to it vs ' + pct(worstR.c) + ' at the other offices (' + pts(worstR.d) + ').' + (bestR ? ' Best relative showing: ' + bestR.k + ' (' + pts(bestR.d) + ').' : ''));
    if (worstLife && worstLife.d > 0.005) say.push('By timing, the excess sits in ' + worstLife.L.label.toLowerCase() + ' (' + worstLife.L.note + '): ' + pts(worstLife.d) + ' above the other offices.');
    if (B.apPct != null && R.apPct != null && Math.abs(B.apPct - R.apPct) >= 0.05) say.push((B.apPct < R.apPct ? 'Autopay is lower' : 'Autopay is higher') + ' than the other offices (' + pct(B.apPct, 0) + ' vs ' + pct(R.apPct, 0) + ')' + (D.rels.find(x => x.k === 'ap' && x.r < -0.45) ? ' — and across offices, lower autopay goes with higher attrition.' : '.'));
    focusBlock = el('div', { class: 'flex flex-col gap-4' },
      el('div', { class: 'rounded-xl p-3 flex flex-col gap-1', style: { background: gap > 0 ? 'rgba(220,38,38,.06)' : 'rgba(95,108,91,.07)' } },
        el('div', { class: 'text-sm font-black' }, tc(B.name) + ' vs the other offices'),
        ...say.map(t => el('div', { class: 'text-[12px]' }, t))),
      el('div', { class: 'grid gap-2', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' } },
        trait(D.mode === 't12' ? 'Trailing-12 attrition' : /^cohort/.test(D.mode) ? 'Cohort lost to date' : D.isBranchYr ? 'Lost in first 12 months' : 'Attrition that year', B.rate, R.rate, true, v => pct(v)),
        // Size of what's being compared (per Isaac, Oct 13) — so a small cohort isn't read like a big one.
        el('div', { class: 'rounded-xl border px-3 py-2', style: { borderColor: 'var(--border)' } },
          el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { color: 'var(--text-muted)' } }, /^cohort/.test(D.mode) || D.isBranchYr ? 'Cohort size' : 'Accounts compared'),
          el('div', { class: 'text-base font-black tabular-nums' }, n(B.base) + (D.isBranchYr && B.cohortYear ? ' · ' + B.cohortYear : '')),
          el('div', { class: 'text-[10px]', style: { color: 'var(--text-muted)' } }, 'other offices ' + n(R.base))),
        trait('Expected', B.expectedVsRest, R.rate, true, v => pct(v)),
        trait('Autopay', B.apPct, R.apPct, false, v => pct(v, 0)),
        trait('Multi-year (18–24 mo)', B.multiPct, R.multiPct, false, v => pct(v, 0)),
        trait('Door-to-door share', B.d2dPct, R.d2dPct, true, v => pct(v, 0)),
        trait('Avg annual price', B.arvAvg, R.arvAvg, false, v => v == null ? '—' : fmt.usd0(v)),
        trait('Active 30+ days past due', B.pastDuePct, R.pastDuePct, true, v => pct(v, 1)),
        trait('Cancels in months 0–6', B.earlyPct, R.earlyPct, true, v => pct(v, 0))),
      sec('The gap by cancel reason', null,
        ...topR.map(x => gapBar(x.k, x.d, pct(x.b) + ' vs ' + pct(x.c) + ' · ' + n(x.n) + ' lost', drill(tc(B.name) + ' · ' + x.k, B.cancelRows.filter(r => (String(reportingCancelReasonOf(r) || 'Unspecified').trim() || 'Unspecified') === x.k))))),
      sec('When they leave', null,
        ...lifeRows.map(x => gapBar(x.L.label + ' · ' + x.L.note, x.d, pct(x.b) + ' vs ' + pct(x.c) + ' · ' + n(x.n) + ' lost', drill(tc(B.name) + ' · ' + x.L.label, B.cancelRows.filter(r => { const l = semLifeMonths(r); return l != null && l >= x.L.lo && l < x.L.hi; }))))),
      sec('Like for like — same contract length and channel', null,
        ...cellRows.map(x => gapBar(x.k.replace('|', ' mo · ').replace('other mo', 'Other term') + ' (' + n(x.base) + ' accts)', (x.b || 0) - (x.c || 0), pct(x.b) + ' vs ' + pct(x.c)))));
  }
  const offN = (typeof retenBranchesOff === 'function') ? retenBranchesOff().size : 0;
  return el('div', { class: 'card p-4 flex flex-col gap-4' },
    el('div', { class: 'flex items-start justify-between gap-3 flex-wrap' },
      el('div', {},
        el('h3', { class: 'card-h' }, 'Attrition insights · by office'),
        el('div', { class: 'flex items-center gap-2 flex-wrap mt-1' },
          el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'Which window the comparison reads',
            onchange: (e) => { state._retenInsMode = e.target.value; _riRefresh(); } },
            el('option', { value: 't12', selected: D.mode === 't12' }, 'Trailing 12 months'),
            el('optgroup', { label: 'Calendar year (book on Jan 1)' }, ...D.years.map(y => el('option', { value: 'year:' + y, selected: D.mode === 'year:' + y }, y))),
            el('optgroup', { label: 'Office’s own year (lost in first 12 months)' }, ...[1, 2, 3].map(n => el('option', { value: 'branchyr:' + n, selected: D.mode === 'branchyr:' + n }, 'Year ' + n + ' of each office'))),
            el('optgroup', { label: 'Start-year cohort (lost to date)' }, ...D.years.map(y => el('option', { value: 'cohort:' + y, selected: D.mode === 'cohort:' + y }, y + ' cohort'))))),
        el('div', { class: 'text-[11px] mt-1', style: { color: 'var(--text-muted)' } }, D.label + (typeof retenInitialOnlyOn === 'function' && retenInitialOnlyOn() ? ' · Initial service only (every other rule off)' : '') + (B ? '' : ' · click an office to compare it'))),
      el('button', { class: 'text-[11px] font-bold', style: { color: 'var(--text-muted)' }, onclick: () => _riClose() }, 'Close ✕')),
    _riSummary(D, { pct, pts, n, bad, good, tc, drill, B }),
    focusBlock,
    el('button', { class: 'self-start text-[11px] font-bold rounded-lg border px-2.5 py-1', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onclick: () => { state._retenInsDetail = !state._retenInsDetail; _riRefresh(); } }, (state._retenInsDetail ? '▾ Hide' : '▸ Show') + ' the detail · every office, every column'),
    state._retenInsDetail ? sec('All offices', null, league) : null,
    state._retenInsDetail ? insightsBlock : null);
}

// Insights opens as a pop-up over the page (per Isaac, Nov 25 2026) instead of a card that pushes the page down.
// The pop-up owns its own redraw: picking a window or an office rebuilds what is inside it, the page underneath
// is left alone. Account lists opened from it stack on top; Esc closes the top one only.
const _RI = { ov: null };
function _riClose() { if (_RI.ov) { try { _RI.ov.remove(); } catch (e) { /* gone */ } _RI.ov = null; } document.removeEventListener('keydown', _riEsc); }
function _riEsc(e) { if (e.key !== 'Escape' || !_RI.ov) return; const all = document.querySelectorAll('.modal-overlay'); if (all[all.length - 1] === _RI.ov) _riClose(); }
function _riRefresh() {
  if (!_RI.ov) return;
  const y = _RI.ov.firstElementChild ? _RI.ov.firstElementChild.scrollTop : 0;
  let card = null; try { card = retenInsightsCard(); } catch (e) { console.warn('[insights]', e); }
  if (!card) card = el('div', { class: 'card p-6 text-sm', style: { color: 'var(--text-muted)' } }, 'Nothing to compare yet — the retention book is still loading.');
  card.style.width = 'min(1280px, 96vw)'; card.style.maxHeight = '90vh'; card.style.overflow = 'auto'; card.style.margin = '4vh auto 0';
  card.addEventListener('click', (e) => e.stopPropagation());
  _RI.ov.replaceChildren(card);
  card.scrollTop = y;
}
function openRetenInsights() {
  _riClose();
  const ov = el('div', { class: 'modal-overlay' });
  ov.addEventListener('click', (e) => { if (e.target === ov) _riClose(); });
  document.addEventListener('keydown', _riEsc);
  document.body.append(ov); _RI.ov = ov;
  _riRefresh();
}
