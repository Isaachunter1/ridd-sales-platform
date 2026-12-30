// ┌─ src/86-spend-qbo.js ────────────────────────────────────────────────────
// │ Marketing → Spend, rebuilt (per Isaac, Oct 12): QuickBooks is the money.
// │ Every Advertising & Marketing expense line for the month (card charges,
// │ vendor bills, the ROR invoice…) is read from QuickBooks and
// │   1. given a PROVIDER — from the payee / card descriptor. Google charges
// │      carry the last four of the Google Ads account, which says PPC vs
// │      Local Services; anything the app can't place is asked once and
// │      remembered;
// │   2. split across OFFICES by the best driver that provider has —
// │      the platform's own spend by office (Google per account, Facebook),
// │      an uploaded breakout (Angi, Baton, DoLead…), its GoHighLevel leads
// │      by office, an even split, or one office;
// │ so the Office × Provider table always adds up to QuickBooks to the cent.
// │ Journal entries count like any line (ROR accrual / reversal, postage…) so the
// │ total ties to QuickBooks (per Isaac, Oct 16) — except the allocation entry
// │ that nets to $0 across the marketing accounts (left out by the refresh).
// │ The month-end journal entry that moves Executive Marketing out to the
// │ branch accounts is NOT spend — it is the controller booking this table —
// │ and is only shown beside it as a check. CAC reads this allocation.
// │ Part of the app.js bundle (tools/bundle.js concatenates src/*.js in name order).
// └────────────────────────────────────────────────────────────────────────
const SPQ_TOOLS = 'Agency & tools';      // agency fees, software, creative — spread with the media they support
// What people see (per Isaac, Oct 16): "Agency". The stored value stays 'Agency & tools' so saved picks keep working.
const SPQ_TOOLS_LABEL = 'Agency';
function spqLabel(p) { return p === SPQ_TOOLS ? SPQ_TOOLS_LABEL : p; }
const SPQ_SKIP = '__skip';               // not marketing spend (booked to the wrong account)
const SPQ_METHODS = [['auto', 'Auto'], ['platform', 'Platform spend'], ['upload', 'Uploaded breakout'], ['leads', 'GHL leads'], ['even', 'Even split']];

function _spqStore() {
  const m = _mktgStore();
  m.qbRules = (m.qbRules && typeof m.qbRules === 'object') ? m.qbRules : {};   // { line key: provider | SPQ_TOOLS | SPQ_SKIP }
  m.qbAlloc = (m.qbAlloc && typeof m.qbAlloc === 'object') ? m.qbAlloc : {};   // { provider: method | 'office:BRANCH' }
  m.qbLineRules = (m.qbLineRules && typeof m.qbLineRules === 'object') ? m.qbLineRules : {};   // { one charge: provider } — beats the payee rule
  return m;
}
// The key a remembered pick is stored under: the payee, or (no payee) the memo with numbers / refs taken out.
function _spqKey(payee, memo) {
  const p = String(payee || '').trim();
  if (p && !/^\(no name\)/i.test(p)) return 'p:' + p.toLowerCase();
  return 'm:' + String(memo || '').toLowerCase().replace(/ref\s*#.*$/, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ');
}
// One charge's own key ("this charge only" picks): month, day, payee, memo, amount.
function _spqLineKey(ym, day, payee, memo, amt, txn) { if (txn) return ym + '|t' + txn; return [ym, String(day || ''), String(payee || '').trim(), String(memo || '').trim(), (Number(amt) || 0).toFixed(2)].join('|'); }
// Assign a QuickBooks line to a provider (Spend tab + Marketing Pulse). onlyThis = just this charge; otherwise the
// payee is remembered for every month (and any one-off pick on this charge is cleared).
function spqSetRule(ym, L, prov, onlyThis) {
  if (L && L.srcYm) ym = L.srcYm;   // a charge counted in the month before it is dated (billed the month after) keeps its own month's key
  const m = _spqStore(), lk = _spqLineKey(ym, L.day, L.payee, L.memo, L.amt, L.txn);
  if (onlyThis) m.qbLineRules[lk] = prov; else { m.qbRules[_spqKey(L.payee, L.memo)] = prov; delete m.qbLineRules[lk]; }
  // A journal entry and the entry that reverses it (same dollars, opposite sign, this month or the month either side —
  // accruals are often reversed into the next month or back into the prior one) are one cost: they follow each other.
  if (L.journal && typeof _spqJournalPartner === 'function') { const P = _spqJournalPartner(ym, L); if (P) m.qbLineRules[_spqLineKey(P.ym, P.line[0], P.line[1], P.line[2], P.line[3], P.line[5])] = prov; }
  // The Dashboard's month cells are cached too (per Isaac, Nov 30 — "wire all those tabs up"): moving a charge from one
  // channel to another left them stale, because the month total did not change.
  state._spqMemo = {}; state._mkpMemo = null; state._mklMemo = {}; _mktgSave(); mountApp();
}
// Undo a "this charge only" pick (per Isaac, Dec 23 2026): the charge goes back to its payee's rule. Clears the charge's own
// channel, agency and left-out reason.
function spqClearLine(ym, L) {
  if (L && L.srcYm) ym = L.srcYm;
  const m = _spqStore(), lk = _spqLineKey(ym, L.day, L.payee, L.memo, L.amt, L.txn);
  delete m.qbLineRules[lk]; if (m.qbAgency) delete m.qbAgency['l:' + lk]; if (m.qbSkipWhy) delete m.qbSkipWhy['l:' + lk];
  state._spqMemo = {}; state._mkpMemo = null; state._mklMemo = {}; _mktgSave(); mountApp();
}
// Bulk pick (per Isaac, Oct 17): many charges → one vendor in one save. items = [{ ym, L }].
function spqSetRules(items, prov, onlyThis) {
  const m = _spqStore();
  for (const { ym, L } of items) {
    const lk = _spqLineKey(ym, L.day, L.payee, L.memo, L.amt, L.txn);
    if (onlyThis) m.qbLineRules[lk] = prov; else { m.qbRules[_spqKey(L.payee, L.memo)] = prov; delete m.qbLineRules[lk]; }
    if (L.journal) { const P = _spqJournalPartner(ym, L); if (P) m.qbLineRules[_spqLineKey(P.ym, P.line[0], P.line[1], P.line[2], P.line[3], P.line[5])] = prov; }
  }
  // The Dashboard's month cells are cached too (per Isaac, Nov 30 — "wire all those tabs up"): moving a charge from one
  // channel to another left them stale, because the month total did not change.
  state._spqMemo = {}; state._mkpMemo = null; state._mklMemo = {}; _mktgSave(); mountApp();
}
function _spqJournalPartner(ym, L) {
  const lines = (state.reportingIsSpendPayee && state.reportingIsSpendPayee.lines) || {};
  const shift = (k) => { const d = new Date(ym + '-01T12:00'); d.setMonth(d.getMonth() + k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const amt = Math.round((Number(L.amt) || 0) * 100);
  for (const k of [0, 1, -1]) { const y = shift(k); for (const x of (lines[y] || [])) if (x[6] === 'J' && String(x[5] || '') !== String(L.txn || '') && Math.round((Number(x[3]) || 0) * 100) === -amt) return { ym: y, line: x }; }
  return null;
}
// A vendor that isn't in the list yet (per Isaac, Oct 16 — e.g. 6 Brothers, paid by Zelle): added to the marketing
// channel list, so it shows in every vendor pick, the Spend tab, the Pulse and the GoHighLevel source picks.
const SPQ_NEW = '__newvendor';
function spqAddVendor(name) {
  const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 60); if (!n) return '';
  const m = _spqStore(); m.channels = Array.isArray(m.channels) ? m.channels : [];
  const hit = [...m.channels, 'Google Ads', 'Google Local Services', 'Facebook'].find(c => c.toLowerCase() === n.toLowerCase());
  if (hit) return hit;
  m.channels = [...m.channels, n]; _mktgSave(); return n;
}
function spqAskNewVendor() { const n = window.prompt('New vendor / channel name (e.g. 6 Brothers):'); return n ? spqAddVendor(n) : ''; }
// Every lead vendor the app already knows as a source is a channel here too (per Isaac, Nov 24 — Yelp was missing):
// the FieldRoutes / Pest AI source list, less the ones that are not somebody we pay (Inside Sale, Referral, Website…).
// Nov 30 (per Isaac — "how are you checking for new channels that we add to the marketing mix?"): it was not checking;
// the list was a fixed set of names, so a source added in FieldRoutes (Skeduled, Click Thesis, AppLovin…) never showed
// and retired ones (Sellify, Click-To-Buy…) always did. Now the list is read from the FieldRoutes sources the RevHawk
// sync keeps (state.sources): every source that is visible in FieldRoutes, sits in the Office Staff department and is
// somebody we pay — under its channel name. Plus the channels added by hand here or on the Media plan, and the three
// ad platforms. The fixed list only stands in until the sources have loaded.
const SPQ_NOT_A_VENDOR = /^(organic|referral|unknown( source)?|unspecified|direct|door to door|current customer|pest ?booker|click-to-buy|gbp|google business( profile)?|main office( number)?|phone|website|inside sale|miscellaneous|win[- ]?back|chat ?gpt|agency)$|^renewal\b|\brenewal$|upsell/i;
// opts.withHidden (per Isaac, Dec 29 2026, for the Media Plan's "Channels in the plan"): sources hidden in FieldRoutes are
// listed too, so a source he just made visible (eLocal) can be planned before the next sync picks the change up.
function spqChannelOptions(opts) { const m = _spqStore(), withHidden = !!(opts && opts.withHidden);
  const live = (state.sources || []).filter(x => x && x.fr_source_id && String(x.name || '').trim());
  let known;
  if (live.length) {
    known = [];
    for (const x of live) { const hidFR = x.fr_visible === false;   // the sync also sets is_active = false on a hidden source, so a hidden one is let back in on both tests
      if ((hidFR && !withHidden) || (x.is_active === false && !(withHidden && hidFR)) || x.is_renewal) continue; const n = String(x.name).trim();
      const ch = typeof frChannelOf === 'function' ? frChannelOf(n) : n;
      if (!ch || SPQ_NOT_A_VENDOR.test(ch) || (typeof GHL_NOT_LEAD !== 'undefined' && ch === GHL_NOT_LEAD)) continue;
      if (typeof mktgChannelShown === 'function' && !mktgChannelShown(ch)) continue;
      if (withHidden ? /^pest\s*booker$/i.test(ch) : (typeof mktgChannelHidden === 'function' && mktgChannelHidden(ch))) continue;   // hidden-in-FieldRoutes channels stay in with withHidden; PestBooker never (a sales rep)
      known.push(ch); }
  } else known = typeof IS_SOURCES !== 'undefined' ? [...IS_SOURCES].filter(c => !/^(Inside Sale|Miscellaneous|Referral|Unknown Source|Website)$/.test(c)) : [];
  return [...new Set([...(m.channels || []), ...known, 'Google Ads', 'Google Local Services', 'Facebook'])].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())); }
// Charges in the Advertising & Marketing account that are not marketing (per Isaac, Nov 24 — Ruth's Chris is an
// incentive, Kixie is technology, Wave is consulting): backed out of marketing spend, with where they belong, so the
// list can go to the bookkeeper to reclass. The rule itself stays SPQ_SKIP; the reason is kept beside it.
// Agencies (per Isaac, Nov 24): several agencies are paid, all batched under Agency. The rule stays SPQ_TOOLS, so the
// dollars are spread with the media exactly as before; which agency it is is kept beside the rule (qbAgency).
const SPQ_AG = '__ag:', SPQ_AG_NEW = '__agnew', SPQ_AG_NONE = 'Unnamed agency';
function spqAgencies() { const m = _spqStore(); return (Array.isArray(m.agencies) ? m.agencies : []).slice().sort((a, b) => a.localeCompare(b)); }
function spqAddAgency(name) { const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 60); if (!n) return '';
  const m = _spqStore(); m.agencies = Array.isArray(m.agencies) ? m.agencies : [];
  const hit = m.agencies.find(c => c.toLowerCase() === n.toLowerCase()); if (hit) return hit;
  m.agencies = [...m.agencies, n]; return n; }
function spqAgencyOf(ym, L) { const m = _spqStore(), W = m.qbAgency || {};
  return W['l:' + _spqLineKey(ym, L.day, L.payee, L.memo, L.amt, L.txn)] || W[_spqKey(L.payee, L.memo)] || SPQ_AG_NONE; }
function spqSetAgency(ym, L, name, onlyThis) { const m = _spqStore(); m.qbAgency = (m.qbAgency && typeof m.qbAgency === 'object') ? m.qbAgency : {};
  const lk = 'l:' + _spqLineKey(ym, L.day, L.payee, L.memo, L.amt, L.txn), n = name ? spqAddAgency(name) : '';
  if (onlyThis) { if (n) m.qbAgency[lk] = n; else delete m.qbAgency[lk]; } else { if (n) m.qbAgency[_spqKey(L.payee, L.memo)] = n; else delete m.qbAgency[_spqKey(L.payee, L.memo)]; delete m.qbAgency[lk]; }
  spqSetRule(ym, L, SPQ_TOOLS, onlyThis); }
const SPQ_SKIP_CATS = ['Incentives', 'Technology', 'Wages & consulting', 'Recruiting', 'Other'];
// Acquisition cost has three segments — marketing, wages, incentives (per Isaac, Nov 25). A charge booked to
// Advertising & Marketing that is really a wage or an incentive is tagged as such on Spend setup: it leaves marketing
// spend and is ADDED to that month's wages or incentives (mktgWagesMonth / mktgIncentivesMonth), so it still counts in
// CAC under the right heading. Technology and Other leave acquisition cost altogether.
function spqSegMonth(ym) {
  const out = { wages: 0, incentives: 0, other: 0 };
  try { const A = spqAllocMonth(ym); if (!A) return out;
    for (const L of A.lines) { if (L.prov !== SPQ_SKIP || /^Sellify/.test(String(L.how || ''))) continue; const c = spqSkipWhy(ym, L);
      if (c === 'Wages & consulting') out.wages += L.amt; else if (c === 'Incentives') out.incentives += L.amt; else out.other += L.amt; } } catch (e) { /* QuickBooks not in */ }
  return out;
}
function spqSkipWhy(ym, L) { const m = _spqStore(), W = m.qbSkipWhy || {};
  return W['l:' + _spqLineKey(ym, L.day, L.payee, L.memo, L.amt, L.txn)] || L.skipWhy || W[_spqKey(L.payee, L.memo)] || 'Other'; }
function spqSetSkip(ym, L, cat, onlyThis) { const m = _spqStore(); m.qbSkipWhy = (m.qbSkipWhy && typeof m.qbSkipWhy === 'object') ? m.qbSkipWhy : {};
  const c = SPQ_SKIP_CATS.includes(cat) ? cat : 'Other';
  if (onlyThis) m.qbSkipWhy['l:' + _spqLineKey(ym, L.day, L.payee, L.memo, L.amt, L.txn)] = c; else { m.qbSkipWhy[_spqKey(L.payee, L.memo)] = c; delete m.qbSkipWhy['l:' + _spqLineKey(ym, L.day, L.payee, L.memo, L.amt, L.txn)]; }
  spqSetRule(ym, L, SPQ_SKIP, onlyThis); }
// Google Ads accounts the platform feed knows: last four → { acct, name, lsa }.
function _spqGoogleAccts(year) {
  const S = (state._adSpend || {})[year] || {};
  const out = {};
  for (const r of S.rows || []) {
    if (r.platform !== 'google') continue;
    const d = String(r.acct || '').replace(/\D/g, ''); if (d.length < 4) continue;
    const k = d.slice(-4);
    const x = out[k] || (out[k] = { acct: r.acct, name: r.acctName || '', lsa: false });
    if (/\blsa\b|local services/i.test(r.acctName || '') || adProviderOf(r) === 'Google Local Services') x.lsa = true;
  }
  return out;
}
// Automatic channel for a payee no rule knows (per Isaac, Nov 30 — "I don't want to have to add channels by hand it
// should all be automatic"): when the payee's name contains a live channel's name as whole words ("Skeduled LLC" →
// Skeduled; "Bingham Print" does not hit Bing), the charge goes to that channel. The row says so under "Why it landed
// there", and a pick on the row still overrides it. Names under 4 letters are not matched.
function _spqLiveMatch(payee) {
  const p = String(payee || '').toLowerCase(); if (!p) return '';
  let M = _spqLiveMatch._m;
  if (!M || M.src !== state.sources) { const list = (typeof spqChannelOptions === 'function' ? spqChannelOptions() : []).filter(c => c.replace(/[^a-z0-9]/gi, '').length >= 4)
      .sort((a, b) => b.length - a.length).map(c => [c, new RegExp('(^|[^a-z0-9])' + c.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').join('[^a-z0-9]*') + '([^a-z0-9]|$)')]);
    M = _spqLiveMatch._m = { src: state.sources, list }; }
  const hit = M.list.find(([, rx]) => rx.test(p));
  return hit ? hit[0] : '';
}
// One QuickBooks line → { prov, how, acct? }.
function _spqClassify(line, m, gAccts, ym) {
  const [, payee, memo] = line;
  const one = ym ? m.qbLineRules[_spqLineKey(ym, line[0], payee, memo, line[3], line[5])] : null;
  if (one) return { prov: one, how: 'this charge only' };
  if (line[6] === 'J' && ym && !m.qbRules[_spqKey(payee, memo)]) { const P = _spqJournalPartner(ym, { amt: line[3], txn: line[5] });
    if (P) { const pr = m.qbLineRules[_spqLineKey(P.ym, P.line[0], P.line[1], P.line[2], P.line[3], P.line[5])] || m.qbRules[_spqKey(P.line[1], P.line[2])]; if (pr) return { prov: pr, how: 'follows ' + P.line[1] + ' (' + P.ym + ') — it reverses it' }; } }
  // A charge whose memo says it is for recruiting ("Cameron Prymak | Facebook | Recruiting") is not marketing, whatever the
  // payee's pick (per Isaac, Dec 23 2026: "a few of these are cameron prymak using one of our ad accounts for recruting which
  // isnt a marketing expense", and Dec 28: "assign all charges that you can"). Only a pick on that one charge overrides it.
  if (/\|\s*recruit/i.test(String(memo || ''))) return { prov: SPQ_SKIP, how: 'the memo says Recruiting — not a marketing expense', skipWhy: 'Recruiting' };
  const rule = m.qbRules[_spqKey(payee, memo)];
  if (rule) return { prov: rule, how: 'your pick' };
  const txt = (payee + ' ' + memo);
  // Google: the card descriptor names the Ads account ("GOOGLE *ADSXXXXX2490") — that account decides PPC vs LSA.
  const g = /google/i.test(txt) ? /ADS[X\d]*?(\d{4})(?:CC|\b)/i.exec(memo) : null;
  if (g) { const a = gAccts[g[1]]; return a ? { prov: a.lsa ? 'Google Local Services' : 'Google Ads', how: 'Google account ' + a.acct + (a.name ? ' · ' + a.name : ''), acct: a.acct } : { prov: 'Google Ads', how: 'Google account ····' + g[1] + ' (not in the ad feed)' }; }
  if (/google\s*ads|google\s*\*?ads/i.test(txt)) return { prov: 'Google Ads', how: 'payee' };
  if (/facebk|facebook|\bmeta\b/i.test(txt)) return { prov: 'Facebook', how: 'payee' };
  if (/\brorr?\b/i.test(txt)) return { prov: 'Facebook', how: line[6] === 'J' ? 'ROR accrual / reversal (Facebook agency)' : 'ROR invoice (Facebook agency)' };
  const pv = typeof qboPayeeProvider === 'function' ? qboPayeeProvider(payee) : '';
  // Sellify (per Isaac, Nov 9): a technician campaign, not inside-sales marketing — the controller pulls it out, so it
  // is $0 here unless a vendor is picked for it above.
  if (pv === 'Sellify') return { prov: SPQ_SKIP, how: 'Sellify is a technician campaign — left out of marketing (per Isaac, Nov 9)' };
  if (pv) return { prov: pv, how: 'payee' };
  const lv = _spqLiveMatch(payee);
  if (lv) return { prov: lv, how: 'payee name matches the FieldRoutes source ' + lv };
  // Auto-assign, only where it is clear (per Isaac, Dec 21 2026: "auto assign where you think you can get it right"):
  // the same vendor written another way as one you already picked ("DOLEAD LLC" vs "DoLead"), or a memo that names a vendor.
  const nk = (t) => String(t || '').toLowerCase().replace(/\b(llc|inc|co|corp|ltd|com|www|the)\b/g, ' ').replace(/[^a-z]/g, '');
  const pk = nk(payee);
  if (pk.length >= 4) { const hits = new Set(); let who = '';
    for (const k in m.qbRules) { if (!/^p:/.test(k) || nk(k.slice(2)) !== pk) continue; const v = m.qbRules[k]; if (v) { hits.add(v); who = k.slice(2); } }
    if (hits.size === 1) return { prov: [...hits][0], how: 'auto \u00b7 same vendor as your pick for \u201c' + who + '\u201d' }; }
  const pm = typeof qboPayeeProvider === 'function' ? qboPayeeProvider(memo) : '';
  if (pm && pm !== 'Sellify' && (typeof QBO_PAYEE_SKIP === 'undefined' || pm !== QBO_PAYEE_SKIP)) return { prov: pm, how: 'auto \u00b7 the memo names ' + pm };
  const lm = _spqLiveMatch(memo);
  if (lm) return { prov: lm, how: 'auto \u00b7 the memo matches the FieldRoutes source ' + lm };
  return { prov: '', how: '' };
}
// Shares {BRANCH: weight} for a provider in a month, and how they were found.
function _spqShares(prov, ym, branches, ctx, acct) {
  const m = ctx.m, set = m.qbAlloc[prov] || 'auto';
  const norm = (o) => { const t = Object.values(o).reduce((a, v) => a + (v > 0 ? v : 0), 0); if (!(t > 0)) return null; const r = {}; for (const b in o) if (o[b] > 0) r[b] = o[b] / t; return r; };
  if (/^office:/.test(set)) { const b = set.slice(7); return { w: { [b]: 1 }, how: 'all to ' + _mktgTC(b) }; }
  const platform = () => {
    if (acct) { const w = norm(ctx.acctCells(acct)); if (w) return { w, how: 'platform spend · account ' + acct }; }
    const C = (ctx.AD.cells || {})[prov] || {}, w = norm(C); if (!w) return null;
    // Campaigns with no office yet don't steer the split — say how much of the platform is still unplaced.
    const placed = Object.values(C).reduce((a, v) => a + v, 0), open = (ctx.AD.open || []).filter(x => x.prov === prov).reduce((a, x) => a + x.spend, 0);
    return { w, how: 'platform spend by office' + (open > 0 ? ' · ⚠ ' + Math.round(open / (open + placed) * 100) + '% of the platform spend has no office yet (step 3)' : '') };
  };
  const upload = () => { const w = norm(((m.spend || {})[ym] || {})[prov] || {}); return w ? { w, how: 'uploaded breakout' } : null; };
  const leads = () => { const c = ctx.leads[prov]; const w = c ? norm(c) : null; return w && Object.values(c).reduce((a, v) => a + v, 0) >= 5 ? { w, how: 'GoHighLevel leads by office' } : null; };
  const even = () => { const bs = (m.spendEvenBranches && m.spendEvenBranches[prov] && m.spendEvenBranches[prov].length) ? m.spendEvenBranches[prov] : branches; return { w: Object.fromEntries(bs.map(b => [b, 1 / bs.length])), how: 'even across ' + bs.length + ' offices' }; };
  if (set === 'platform') return platform() || even();
  if (set === 'upload') return upload() || even();
  if (set === 'leads') return leads() || even();
  if (set === 'even') return even();
  // Auto (per Isaac, Nov 16 — the simplest Spend tab): platform spend → uploaded breakout → GoHighLevel leads → even.
  // Nothing waits; a channel's rule can be pinned on the Spend tab's "How each channel splits" line.
  // (Nov 9 had it stop at upload and hold the dollars as "waiting on a report".)
  // DoLead bills per lead (per Isaac, Nov 10 — $60 each), so its GoHighLevel leads by office ARE the split: leads first.
  if (/^do ?lead/i.test(prov)) return leads() || upload() || even();
  return (/^(Google Ads|Google Local Services|Facebook)$/.test(prov) ? platform() : null) || upload() || leads() || even();
}
// The month, allocated. { lines:[{…line, prov, how}], byProv:{prov:{amt, n, how, cells}}, cells:{prov:{B:$}}, total, open, booked, … }
const usdShort = (v) => '$' + Math.round(v || 0).toLocaleString('en-US');
function spqAllocMonth(ym) {
  const P = state.reportingIsSpendPayee;
  // Billed the month after (per Isaac, Dec 21 2026: "DoLead charges monthly at beginning of month for prior month ... that spend
  // you're seeing in december is actually for november and we need to back that in to november"). A provider marked so on card
  // 5 has its charges counted in the month BEFORE the one QuickBooks dates them: this month's charge leaves this month and
  // next month's charge comes in. Until next month's charge exists, card 5's leads × cost per lead projects it.
  const _arr = spqArrearsSet(), nxYm = _spqShiftYm(ym, 1);
  const raw = (P && P.lines && P.lines[ym]) || [], rawNx = _arr.size ? ((P && P.lines && P.lines[nxYm]) || []) : [];
  if (!raw.length && !rawNx.length) return null;
  const m = _spqStore(), y = Number(ym.slice(0, 4));
  const BL = _mktgBranchList(y), branches = BL.all;
  const sig = [ym, raw.length, rawNx.length, [..._arr].sort().join(','), (state.sources || []).length, JSON.stringify(m.qbRules), JSON.stringify(m.qbLineRules), JSON.stringify(m.qbAlloc), JSON.stringify((m.spend || {})[ym] || {}), JSON.stringify(m.spendEvenBranches || {}), (state._adSpend && state._adSpend[y] && state._adSpend[y].pulledAt) || '', JSON.stringify(typeof adCampaignOfficeMap === 'function' ? adCampaignOfficeMap() : {}), JSON.stringify(typeof adMetroMap === 'function' ? adMetroMap() : {}), branches.join('|')].join('§');
  state._spqMemo = state._spqMemo || {};
  if (state._spqMemo[ym] && state._spqMemo[ym].sig === sig) return state._spqMemo[ym].v;
  const gAccts = _spqGoogleAccts(y);
  const AD = _mktgAdSpendMonth(ym, branches);
  // Platform spend by office for ONE Google account (each card charge follows its own account's campaigns).
  const S = (state._adSpend || {})[y] || {};
  const acctCells = (acct) => { const c = {}; for (const r of S.rows || []) { if (r.acct !== acct || r.ym !== ym || !(r.spend > 0)) continue;
    const offs = adOfficesOf(r, branches).filter(b => branches.includes(b));
    if (offs.length) { for (const b of offs) c[b] = (c[b] || 0) + r.spend / offs.length; continue; }
    const G = typeof adGeoSplit === 'function' ? adGeoSplit(r, branches) : null; if (G) for (const b in G.by) c[b] = (c[b] || 0) + G.by[b]; }
    return c; };
  const leads = {};
  const GL = typeof ghlLeads === 'function' ? ghlLeads() : null;
  if (GL) for (const l of GL.leads) { if (String(l.d).slice(0, 7) !== ym || !l.office || !branches.includes(l.office)) continue; const c = leads[l.prov] || (leads[l.prov] = {}); c[l.office] = (c[l.office] || 0) + 1; }
  const ctx = { m, AD, acctCells, leads };
  const mk = (L, y0) => Object.assign({ day: L[0], payee: L[1], memo: L[2], amt: Number(L[3]) || 0, acctLeaf: L[4] || '', txn: L[5] || '', journal: L[6] === 'J' }, _spqClassify(L, m, y0 === ym ? gAccts : _spqGoogleAccts(Number(y0.slice(0, 4))), y0));
  const own = raw.map(L => mk(L, ym)), deferredLines = own.filter(L => _arr.has(L.prov));
  const moved = rawNx.map(L => mk(L, nxYm)).filter(L => _arr.has(L.prov)).map(L => Object.assign(L, { srcYm: nxYm, how: (L.how ? L.how + ' \u00b7 ' : '') + 'charged ' + (typeof reportingMonthLbl === 'function' ? reportingMonthLbl(nxYm) : nxYm) + ', counted here (billed the month after)' }));
  const lines = own.filter(L => !_arr.has(L.prov)).concat(moved);
  const deferred = { amt: deferredLines.reduce((a, L) => a + L.amt, 0), n: deferredLines.length, provs: [...new Set(deferredLines.map(L => L.prov))] }, movedIn = { amt: moved.reduce((a, L) => a + L.amt, 0), n: moved.length };
  // QuickBooks can't tell a Local Services charge from a PPC charge (per Isaac, Nov 9 — the card lines just say
  // "GOOGLE ADS"), so Google is matched separately: every Google charge that wasn't hand-picked goes into one pool;
  // Local Services takes the month's LSA platform spend out of it, account by account (each account to its offices
  // by Google's metro report), and Google Ads is the rest, by PPC platform spend by office.
  const gLsaAccts = {}; let gLsa = 0;
  for (const r of S.rows || []) { if (r.platform !== 'google' || r.ym !== ym || !(r.spend > 0) || adProviderOf(r) !== 'Google Local Services') continue; gLsaAccts[r.acct] = (gLsaAccts[r.acct] || 0) + r.spend; gLsa += r.spend; }
  const gPool = lines.filter(L => /^(Google Ads|Google Local Services)$/.test(L.prov) && /^(payee|Google account)/.test(L.how));
  const gPoolAmt = gPool.reduce((a, L) => a + L.amt, 0);
  if (gLsa > 0 && gPoolAmt > 0) for (const L of gPool) L.gpool = true;
  const cells = {}, byProv = {}, waiting = {}; let total = 0, unassigned = 0, skipped = 0;
  const add = (prov, b, v) => { const c = cells[prov] || (cells[prov] = {}); c[b] = (c[b] || 0) + v; };
  const tools = [];
  for (const L of lines) {
    if (L.prov === SPQ_SKIP) { skipped += L.amt; continue; }
    total += L.amt;
    if (!L.prov) { unassigned += L.amt; continue; }
    if (L.gpool) continue;   // Google: matched below, Local Services first
    if (L.prov === SPQ_TOOLS) { const bp = byProv[L.prov] || (byProv[L.prov] = { amt: 0, n: 0, hows: new Set() }); bp.amt += L.amt; bp.n++; tools.push(L); continue; }
    const sh = _spqShares(L.prov, ym, branches, ctx, L.acct);
    if (!sh) { const plat = /^(Google Ads|Google Local Services|Facebook)$/.test(L.prov); const w = waiting[L.prov] || (waiting[L.prov] = { amt: 0, n: 0, why: plat ? 'campaigns' : 'report' }); w.amt += L.amt; w.n++; L.how = (L.how ? L.how + ' · ' : '') + (plat ? 'waiting — its campaigns have no branch yet' : 'waiting on a report to place'); continue; }
    const bp = byProv[L.prov] || (byProv[L.prov] = { amt: 0, n: 0, hows: new Set() }); bp.amt += L.amt; bp.n++; bp.hows.add(sh.how);
    for (const b in sh.w) add(L.prov, b, L.amt * sh.w[b]);
  }
  // Google, matched separately (see above): LSA = platform spend by account (capped at what QuickBooks paid Google
  // this month, if the charges are still catching up), Google Ads = the rest.
  if (gPool.some(L => L.gpool)) {
    const lsaAmt = Math.min(gPoolAmt, gLsa), f = lsaAmt / gLsa, nAcct = Object.keys(gLsaAccts).length;
    const LS = byProv['Google Local Services'] = Object.assign(byProv['Google Local Services'] || { amt: 0, n: 0, hows: new Set() }, {});
    LS.amt += lsaAmt; LS.n += nAcct;   // one 'line' per LSA account — the charges themselves are counted under Google Ads
    LS.hows.add('Local Services platform spend ' + usdShort(gLsa) + ' across ' + nAcct + ' account' + (nAcct === 1 ? '' : 's') + ', each to its offices by Google\u2019s metro report' + (lsaAmt < gLsa ? ' \u00b7 capped at the ' + usdShort(gPoolAmt) + ' QuickBooks paid Google' : ''));
    let placed = 0;
    for (const acct in gLsaAccts) { const c = acctCells(acct); const t = Object.values(c).reduce((a, v) => a + v, 0); if (!(t > 0)) continue; const amt = gLsaAccts[acct] * f; placed += amt; for (const b in c) add('Google Local Services', b, amt * c[b] / t); }
    if (lsaAmt - placed > 0.005) { const sh = _spqShares('Google Local Services', ym, branches, ctx, null); if (sh) for (const b in sh.w) add('Google Local Services', b, (lsaAmt - placed) * sh.w[b]); else { const big = Object.keys(cells['Google Local Services'] || {}).sort((a, b) => cells['Google Local Services'][b] - cells['Google Local Services'][a])[0] || branches[0]; if (big) add('Google Local Services', big, lsaAmt - placed); } }
    const ppcAmt = gPoolAmt - lsaAmt;
    const GA = byProv['Google Ads'] = Object.assign(byProv['Google Ads'] || { amt: 0, n: 0, hows: new Set() }, {});
    GA.amt += ppcAmt; GA.n += gPool.length;
    if (ppcAmt > 0) { const sh = _spqShares('Google Ads', ym, branches, ctx, null) || { w: Object.fromEntries(branches.map(b => [b, 1 / branches.length])), how: 'even across offices (no PPC platform spend this month)' }; GA.hows.add('QuickBooks Google ' + usdShort(gPoolAmt) + ' minus Local Services, by PPC ' + sh.how); for (const b in sh.w) add('Google Ads', b, ppcAmt * sh.w[b]); }
    else GA.hows.add('QuickBooks paid Google ' + usdShort(gPoolAmt) + ' \u2014 all of it matched to Local Services this month');
    for (const L of gPool) L.how = 'Google \u00b7 Local Services matched to platform spend first, the rest PPC';
  }
  // Agency & tools follow the media they support: pro rata to every other provider's dollars by office.
  if (tools.length) {
    const base = {}; for (const p in cells) for (const b in cells[p]) base[b] = (base[b] || 0) + cells[p][b];
    const bt = Object.values(base).reduce((a, v) => a + v, 0);
    for (const L of tools) { if (bt > 0) for (const b in base) add(SPQ_TOOLS, b, L.amt * base[b] / bt); else { const w = 1 / branches.length; for (const b of branches) add(SPQ_TOOLS, b, L.amt * w); } }
    byProv[SPQ_TOOLS].hows.add('pro rata to the media spend by office');
  }
  // Round to cents, keeping every provider's column equal to its QuickBooks dollars.
  for (const p in cells) { const C = cells[p]; let s = 0, big = null; for (const b in C) { C[b] = Math.round(C[b] * 100) / 100; s += C[b]; if (!big || C[b] > C[big]) big = b; } if (big && byProv[p]) C[big] = Math.round((C[big] + byProv[p].amt - s) * 100) / 100; }
  for (const p in byProv) byProv[p].how = [...byProv[p].hows].join(' · ');
  // What the controller has booked to the branch accounts this month (the month-end journal entry), for the check.
  const booked = {}; const SP = (state.reportingIsSpend || {})[ym] || {};
  for (const acct in SP) { const off = typeof _mktgQboOffice === 'function' ? _mktgQboOffice(acct) : null; if (off) booked[off] = (booked[off] || 0) + (Number(SP[acct]) || 0); }
  const v = { ym, lines, cells, byProv, waiting, total: Math.round(total * 100) / 100, unassigned, skipped, booked, AD, branches, gAccts, deferred, movedIn };
  state._spqMemo[ym] = { sig, v };
  return v;
}
// Projected spend from Pest AI leads (per Isaac, Dec 21 2026): "I can hard code the cost/lead/provider or / office ... some
// providers I only pay at the beginning of each month for the prior month so once we back charges into the current months we
// can get actuals". m.projCpl = { provider: { cpl, off: { BRANCH: cpl } } }. For a month where that provider has NO QuickBooks
// dollars yet, its spend is projected as its GoHighLevel leads in the month \u00d7 the cost per lead (the office's own when set).
// The moment a charge for it is booked into the month, the QuickBooks actual replaces the projection. cap = only leads through
// that day (a part month). -> { byProv: { prov: { amt, leads, cells: {BRANCH: $}, noOffice } }, total } or null.
function _spqShiftYm(ym, d) { let y = Number(ym.slice(0, 4)), mo = Number(ym.slice(5, 7)) + d; while (mo > 12) { mo -= 12; y++; } while (mo < 1) { mo += 12; y--; } return y + '-' + String(mo).padStart(2, '0'); }
function spqArrearsSet() { const c = spqProjCfg(); return new Set(Object.keys(c).filter(p => c[p] && c[p].arrears)); }
function spqProjCfg() { const m = _spqStore(); m.projCpl = (m.projCpl && typeof m.projCpl === 'object') ? m.projCpl : {}; return m.projCpl; }
function spqProjectedMonth(ym, A, cap) {
  const cfg = spqProjCfg(), provs = Object.keys(cfg).filter(p => cfg[p] && (Number(cfg[p].cpl) > 0 || Object.values(cfg[p].off || {}).some(v => Number(v) > 0)));
  if (!provs.length) return null;
  const GL = typeof ghlLeads === 'function' ? ghlLeads() : null; if (!GL || !GL.leads) return null;
  const has = (p) => { const b = A && A.byProv && A.byProv[p]; const w = A && A.waiting && A.waiting[p]; return (b && b.amt > 0) || (w && w.amt > 0); };
  const want = provs.filter(p => !has(p)); if (!want.length) return null;
  const set = new Set(want), byProv = {}; let total = 0;
  for (const l of GL.leads) { if (String(l.d || '').slice(0, 7) !== ym || !set.has(l.prov)) continue; if (cap && Number(String(l.d).slice(8, 10)) > cap) continue;
    const c = cfg[l.prov], off = l.office || '', rate = Number((c.off || {})[off]) > 0 ? Number(c.off[off]) : Number(c.cpl) || 0; if (!(rate > 0)) continue;
    const o = byProv[l.prov] || (byProv[l.prov] = { amt: 0, leads: 0, cells: {}, noOffice: 0 }); o.amt += rate; o.leads++; total += rate;
    if (off) o.cells[off] = (o.cells[off] || 0) + rate; else o.noOffice += rate; }
  return total > 0 ? { byProv, total } : null;
}
// Office totals for a month (CAC): { BRANCH: $ } — null when QuickBooks has no lines for it.
function spqOfficeTotals(ym) {
  const A = spqAllocMonth(ym); if (!A) return null;
  const o = {}; for (const p in A.cells) for (const b in A.cells[p]) o[b] = (o[b] || 0) + A.cells[p][b];
  return o;
}

// How much of a month's branch split rests on real data (per Isaac, Dec 6 — "we have to be able to get that split
// accurate"). Every provider's QuickBooks dollars land in one bucket, by how they were split across offices:
//   exact      the platform's own spend by office, an uploaded vendor breakout, DoLead's leads (it bills per lead),
//              or a provider pinned to one office
//   estimated  a stand-in: another vendor's GoHighLevel leads by office, or an even split
//   agency     agency fees and tools, spread in proportion to the media they support (no branch of their own)
//   waiting    held until a report or a campaign's office is in;  unassigned = charges with no vendor yet
// A provider with any estimated part counts as estimated in full, so the exact share is never overstated.
// The buckets add up to the month's QuickBooks total.
function spqSplitQuality(ym) {
  const A = spqAllocMonth(ym); if (!A) return null;
  const out = { total: A.total, exact: 0, estimated: 0, agency: 0, waiting: 0, unassigned: A.unassigned || 0, rows: [] };
  for (const p in A.byProv) { const bp = A.byProv[p], how = String(bp.how || '');
    const kind = p === SPQ_TOOLS ? 'agency' : /even across/i.test(how) || (/GoHighLevel leads/i.test(how) && !/^do ?lead/i.test(p)) ? 'estimated' : 'exact';
    out[kind] += bp.amt; out.rows.push({ prov: spqLabel(p), amt: bp.amt, kind, how }); }
  for (const p in (A.waiting || {})) { out.waiting += A.waiting[p].amt; out.rows.push({ prov: spqLabel(p), amt: A.waiting[p].amt, kind: 'waiting', how: A.waiting[p].why === 'campaigns' ? 'its campaigns have no office yet' : 'waiting on a vendor report' }); }
  if (out.unassigned > 0.005) out.rows.push({ prov: 'No vendor yet', amt: out.unassigned, kind: 'unassigned', how: 'charges nobody has given a vendor' });
  out.rows.sort((a, b) => b.amt - a.amt);
  return out;
}
// Spent on the ad platforms but not yet in QuickBooks (per Isaac, Dec 6 — QuickBooks runs behind, and the open month
// reads low until the card charges post). Google Ads, Google Local Services and Facebook report their own spend
// daily; nobody else does, so this covers those three only. Counted over the given month AND the month before
// together, because a charge often posts the month after the spend: platform spend less what QuickBooks has for that
// provider across both months, never below zero. It is shown beside the QuickBooks figure, never added into it.
const SPQ_PLATFORMS = ['Google Ads', 'Google Local Services', 'Facebook'];
function spqPlatformAhead(ym) {
  const prev = (() => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 2, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); })();
  const plat = {}, qbo = {}; let any = false;
  for (const m of [prev, ym]) { const y = Number(m.slice(0, 4));
    if (typeof reportingLoadAdSpend === 'function') reportingLoadAdSpend(y);
    const S = (state._adSpend || {})[y] || {};
    for (const r of S.rows || []) { if (String(r.ym) !== m || !(Number(r.spend) > 0)) continue; any = true; const pv = adProviderOf(r); plat[pv] = (plat[pv] || 0) + Number(r.spend); }
    const A = spqAllocMonth(m);
    if (A) for (const pv of SPQ_PLATFORMS) qbo[pv] = (qbo[pv] || 0) + ((A.byProv[pv] && A.byProv[pv].amt) || 0) + ((A.waiting && A.waiting[pv] && A.waiting[pv].amt) || 0); }
  if (!any) return null;
  const rows = SPQ_PLATFORMS.map(pv => ({ prov: pv, plat: plat[pv] || 0, qbo: qbo[pv] || 0, ahead: Math.max(0, (plat[pv] || 0) - (qbo[pv] || 0)) })).filter(r => r.plat > 0 || r.qbo > 0);
  return { ym, prev, rows, ahead: rows.reduce((a, r) => a + r.ahead, 0) };
}

// ── The tab ────────────────────────────────────────────────────────────────
function mktgSpendQboView() {
  if (typeof reportingLoadQboSpend === 'function') reportingLoadQboSpend();
  if (typeof ghlLoadLeads === 'function') ghlLoadLeads();
  const m = _spqStore();
  const { ym, yms } = _mktgCtrlMonth();
  if (typeof reportingLoadAdSpend === 'function') reportingLoadAdSpend(Number(ym.slice(0, 4)));
  const muted = { color: 'var(--text-muted)' };
  const usd = (v) => '$' + (Math.round((v || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const admin = isAdminRole(state.profile?.role);
  const selSt = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const monthSel = el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold', style: selSt, onchange: (e) => { state._mktCtrlMonth = e.target.value; mountApp(); } },
    ...yms.map(k => el('option', { value: k, selected: k === ym }, reportingMonthLbl(k))));
  const P = state.reportingIsSpendPayee;
  const head = (sub) => el('div', { class: 'card px-5 py-3 flex items-center gap-3 flex-wrap' },
    el('div', {}, el('h3', { class: 'card-h' }, 'Spend · QuickBooks'), el('div', { class: 'text-[11px] mt-0.5', style: muted }, sub)),
    el('span', { class: 'ml-auto' }), monthSel);
  if (!P) return el('div', { class: 'flex flex-col gap-4' }, head(state._isSpendLoading ? 'Pulling QuickBooks…' : 'QuickBooks isn’t connected or hasn’t been pulled yet.'));
  if (!P.lines) return el('div', { class: 'flex flex-col gap-4' }, head('QuickBooks is connected, but the line-by-line marketing detail hasn’t been pulled yet. It arrives with the next QuickBooks refresh after this update is deployed.'));
  const A = spqAllocMonth(ym);
  if (!A) return el('div', { class: 'flex flex-col gap-4' }, head('No Advertising & Marketing expense lines in QuickBooks for ' + reportingMonthLbl(ym) + ' yet.'));
  const provs = Object.keys(A.byProv).sort((a, b) => A.byProv[b].amt - A.byProv[a].amt);
  const chanOpts = [...new Set([...(m.channels || []), 'Google Ads', 'Google Local Services', 'Facebook'])].sort();
  const th = (t, r) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 } }, t);
  const td = (t, st, r) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: st || {} }, t == null || t === '' ? '—' : t);
  const setRule = (L, v) => { if (v === SPQ_NEW) { v = spqAskNewVendor(); if (!v) { mountApp(); return; } } m.qbRules[_spqKey(L.payee, L.memo)] = v; _mktgSave(); mountApp(); };
  const provPick = (L) => el('select', { class: 'rounded-lg border px-2 py-0.5 text-[11px]', style: Object.assign({}, selSt, L.prov ? {} : { borderColor: '#DC2626' }), onchange: (e) => setRule(L, e.target.value) },
    el('option', { value: '', selected: !L.prov, disabled: true }, 'Pick a provider…'),
    ...chanOpts.map(c => el('option', { value: c, selected: L.prov === c }, c)),
    el('option', { value: SPQ_TOOLS, selected: L.prov === SPQ_TOOLS }, SPQ_TOOLS_LABEL),
    el('option', { value: SPQ_SKIP, selected: L.prov === SPQ_SKIP }, 'Not marketing'),
    el('option', { value: SPQ_NEW }, '+ New vendor…'));

  // 1 · QuickBooks lines by provider.
  const open = state._spqOpen || {};
  const unl = A.lines.filter(L => !L.prov);
  const provRows = [...provs, ...(unl.length ? [''] : [])].map(p => {
    const ls = A.lines.filter(L => (L.prov || '') === p && L.prov !== SPQ_SKIP);
    const amt = ls.reduce((a, L) => a + L.amt, 0), isOpen = !p || open[p];
    return [el('tr', { class: 'border-t cursor-pointer', style: { borderColor: 'var(--border)', background: p ? '' : 'rgba(220,38,38,.06)' }, onclick: () => { state._spqOpen = Object.assign({}, open, { [p]: !open[p] }); mountApp(); } },
      td((isOpen ? '▾ ' : '▸ ') + (spqLabel(p) || 'Needs a provider'), { fontWeight: '700', color: p ? undefined : '#DC2626' }), td(fmt.int(ls.length) + ' line' + (ls.length === 1 ? '' : 's'), muted), td(usd(amt), { fontWeight: '700' }, true), td(p ? (A.byProv[p] || {}).how : 'Pick once — remembered for every month', muted)),
      ...(isOpen ? ls.sort((a, b) => b.amt - a.amt).map(L => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', fontSize: '11px' } },
        td('    ' + ym.slice(5) + '/' + L.day + ' · ' + (L.payee || '—'), { paddingLeft: '28px' }), td(L.memo, Object.assign({}, muted, { maxWidth: '360px', overflow: 'hidden', textOverflow: 'ellipsis' })), td(usd(L.amt), null, true),
        el('td', { class: 'px-3 py-1' }, admin ? provPick(L) : (spqLabel(L.prov) || '—'), L.how && L.how !== 'your pick' ? el('span', { class: 'ml-2 text-[10px]', style: muted }, L.how) : null))) : [])];
  }).flat();
  const linesCard = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('div', {}, el('h3', { class: 'card-h' }, '1 · QuickBooks lines → provider'),
        el('div', { class: 'text-[11px] mt-0.5', style: muted }, fmt.int(A.lines.length) + ' Advertising & Marketing expense lines · ' + usd(A.total) + (A.skipped ? ' · ' + usd(A.skipped) + ' left out as not marketing' : '') + '. Google charges are matched to their Ads account by the card’s last four, which separates PPC from Local Services.')),
      unl.length ? el('span', { class: 'ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold', style: { background: 'rgba(220,38,38,.10)', color: '#DC2626' } }, unl.length + ' to place · ' + usd(A.unassigned)) : el('span', { class: 'ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold', style: { background: 'rgba(95,108,91,.16)', color: '#5F6C5B' } }, '✓ every line has a provider')),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Provider'), th('Lines'), th('QuickBooks', true), th('How'))), el('tbody', {}, ...provRows))));

  // 2 · Office × provider.
  const offices = A.branches.filter(b => provs.some(p => (A.cells[p] || {})[b]));
  const offTot = (b) => provs.reduce((a, p) => a + ((A.cells[p] || {})[b] || 0), 0);
  offices.sort((a, b) => offTot(b) - offTot(a));
  const methodSel = (p) => { const cur = m.qbAlloc[p] || 'auto';
    return el('select', { class: 'rounded border px-1 py-0.5 text-[10px] font-normal normal-case tracking-normal', style: Object.assign({ maxWidth: '120px' }, selSt), title: 'How ' + p + ' is split across offices', onchange: (e) => { const v = e.target.value; if (v === 'auto') delete m.qbAlloc[p]; else m.qbAlloc[p] = v; _mktgSave(); mountApp(); } },
      ...SPQ_METHODS.map(([v, l]) => el('option', { value: v, selected: cur === v }, l)), ...A.branches.map(b => el('option', { value: 'office:' + b, selected: cur === 'office:' + b }, 'All to ' + _mktgTC(b)))); };
  const bookedTot = Object.values(A.booked).reduce((a, v) => a + v, 0);
  const allocTot = provs.reduce((a, p) => a + Object.values(A.cells[p] || {}).reduce((x, v) => x + v, 0), 0);
  const csv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const L = [['Month', 'Office', 'Provider', 'Amount'].join(',')];
    for (const b of offices) for (const p of provs) { const v = (A.cells[p] || {})[b]; if (v) L.push([ym, _mktgTC(b), p, v.toFixed(2)].map(esc).join(',')); }
    const url = URL.createObjectURL(new Blob([L.join('\n')], { type: 'text/csv' })); const a = el('a', { href: url, download: 'ridd-marketing-allocation-' + ym + '.csv' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url); };
  const tableCard = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('div', {}, el('h3', { class: 'card-h' }, '2 · Allocation · office × provider · ' + reportingMonthLbl(ym)),
        el('div', { class: 'text-[11px] mt-0.5', style: muted }, 'Each provider’s QuickBooks dollars split by its driver (pick one in the column header). Columns add up to QuickBooks to the cent. This is what the month-end journal entry should book.')),
      el('button', { class: 'ml-auto rounded-lg px-3 py-1 text-[11px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, onclick: csv }, '⬇ CSV for the controller')),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Office'), ...provs.map(p => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold text-right align-top', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, el('div', {}, spqLabel(p)), admin && p !== SPQ_TOOLS ? el('div', { class: 'mt-1' }, methodSel(p)) : el('div', { class: 'mt-1 text-[9px] normal-case tracking-normal' }, p === SPQ_TOOLS ? 'pro rata to media' : ''))), th('Total', true), bookedTot ? th('Booked in QBO', true) : null)),
      el('tbody', {}, ...offices.map(b => { const t = offTot(b), bk = A.booked[b] || 0;
        return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, td(_mktgTC(b), { fontWeight: '700' }), ...provs.map(p => td((A.cells[p] || {})[b] ? usd(A.cells[p][b]) : '—', null, true)), td(usd(t), { fontWeight: '700' }, true),
          bookedTot ? td(usd(bk), Math.abs(bk - t) > 1 ? { color: '#A9441F', fontWeight: '600' } : muted, true) : null); }),
        el('tr', { style: { borderTop: '2px solid var(--text)' } }, td('Total', { fontWeight: '700' }), ...provs.map(p => td(usd(A.byProv[p].amt), { fontWeight: '700' }, true)), td(usd(allocTot), { fontWeight: '800' }, true), bookedTot ? td(usd(bookedTot), { fontWeight: '700' }, true) : null)))),
    A.unassigned ? el('div', { class: 'px-5 py-2 text-[11px] border-t', style: { borderColor: 'var(--border)', color: '#DC2626', fontWeight: '600' } }, usd(A.unassigned) + ' of QuickBooks lines have no provider yet, so they aren’t in the table — place them in step 1.') : null,
    bookedTot && Math.abs(bookedTot - allocTot) > 1 ? el('div', { class: 'px-5 py-2 text-[11px] border-t', style: { borderColor: 'var(--border)', color: '#A9441F' } }, 'Booked to the office accounts: ' + usd(bookedTot) + ' vs ' + usd(allocTot) + ' allocated here. Orange offices differ by more than $1 — the journal entry should match this table.') : null);

  // 3 · Platform campaigns with no office (they can't help split their provider's dollars until they have one).
  const openCamps = (A.AD.open || []).filter(x => provs.includes(x.prov));
  const campCard = openCamps.length ? el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3' }, el('h3', { class: 'card-h', style: { color: '#DC2626' } }, '3 · Platform campaigns with no office · ' + usd(openCamps.reduce((a, x) => a + x.spend, 0))),
      el('div', { class: 'text-[11px] mt-0.5', style: muted }, 'These campaigns’ platform spend is left out of the split above until they have an office (remembered for every month). Google campaigns that span offices split themselves by the searchers’ metro.')),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Provider'), th('Account'), th('Campaign'), th('Platform spend', true), th('Office'))),
      el('tbody', {}, ...openCamps.map(x => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, td(x.prov), td((x.r.acctName ? x.r.acctName + ' · ' : '') + x.r.acct, muted), td(x.r.campaign), td(usd(x.spend), null, true),
        el('td', { class: 'px-3 py-1' }, admin ? spuBranchPicker(A.branches, [], (picked) => { setAdCampaignOffice(x.k, picked.length === 1 ? picked[0] : picked); mountApp(); }, { empty: 'Pick offices…', save: 'Save · split evenly' }) : '—'))))))) : null;

  // 4 · Vendor breakouts (uploads) — the driver for providers that send a report by location.
  const up = (typeof mktgSpendUploadCard === 'function') ? el('details', { class: 'card overflow-hidden', open: !!(state._spendPending && state._spendPending.length) },
    el('summary', { class: 'px-5 py-3 text-sm font-bold cursor-pointer' }, '4 · Vendor breakouts (uploads) — optional driver for Angi, Baton, DoLead…'),
    mktgSpendUploadCard(_mktgBranchList(Number(ym.slice(0, 4))), Number(ym.slice(0, 4)))) : null;

  // How much of the branch split is real (per Isaac, Dec 6), and what the platforms say was spent that QuickBooks
  // does not have yet. Both sit right under the header.
  const Q = spqSplitQuality(ym), usd0 = (v) => '$' + Math.round(v || 0).toLocaleString('en-US');
  const qualityCard = Q && Q.total > 0 ? (() => {
    const KIND = [['exact', 'Split by real data', '#5F6C5B'], ['estimated', 'Estimated split', '#A9441F'], ['agency', 'Agency, follows the media', '#8E9C8A'], ['waiting', 'Waiting on a report', '#DC2626'], ['unassigned', 'No vendor yet', '#DC2626']];
    const pc = (v) => Math.round(v / Q.total * 100) + '%';
    const fix = Q.rows.filter(r => r.kind !== 'exact' && r.kind !== 'agency');
    return el('div', { class: 'card px-5 py-3 flex flex-col gap-2' },
      el('div', { class: 'flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'text-sm font-bold' }, 'How solid is the split by office?'),
        el('span', { class: 'text-[11px]', style: muted }, pc(Q.exact) + ' of ' + reportingMonthLbl(ym) + '’s spend is split by real data')),
      el('div', { class: 'flex rounded-md overflow-hidden', style: { height: '10px', background: 'var(--card-2)' } }, ...KIND.filter(k => Q[k[0]] > 0).map(k => el('div', { title: k[1] + ': ' + usd0(Q[k[0]]) + ' (' + pc(Q[k[0]]) + ')', style: { width: (Q[k[0]] / Q.total * 100) + '%', background: k[2] } }))),
      el('div', { class: 'flex gap-x-4 gap-y-1 flex-wrap text-[11px] tabular-nums' }, ...KIND.filter(k => Q[k[0]] > 0).map(k => el('span', {}, el('span', { style: { color: k[2], fontWeight: '900' } }, '● '), k[1] + ' ', el('b', {}, pc(Q[k[0]])), ' · ' + usd0(Q[k[0]])))),
      fix.length ? el('div', { class: 'flex flex-col text-[11px]', style: { gap: '2px' } }, el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'To tighten it, biggest first'),
        ...fix.slice(0, 8).map(r => el('div', {}, el('b', {}, r.prov), ' · ' + usd0(r.amt) + ' · ', el('span', { style: muted }, r.kind === 'estimated' ? r.how + '. Upload its breakout by office below, or pin how it splits' : r.how)))) : el('div', { class: 'text-[11px] font-semibold', style: { color: '#5F6C5B' } }, 'Every channel is split by real data this month.'));
  })() : null;
  const PA = spqPlatformAhead(ym);
  const aheadCard = PA && PA.ahead >= 1 ? el('div', { class: 'card px-5 py-3 flex flex-col gap-1' },
    el('div', { class: 'flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'text-sm font-bold' }, 'Spent on the platforms, not in QuickBooks yet'), el('span', { class: 'text-sm font-black tabular-nums' }, usd0(PA.ahead)),
      el('span', { class: 'text-[11px]', style: muted }, 'Google and Facebook only: no other channel reports its own spend. ' + reportingMonthLbl(PA.prev) + ' and ' + reportingMonthLbl(PA.ym) + ' together, since a charge often posts the month after. Not added into any total.')),
    el('div', { class: 'flex flex-wrap text-[11px] tabular-nums', style: { columnGap: '20px', rowGap: '4px' } }, ...PA.rows.map(r => el('span', {}, el('b', {}, r.prov), ' platform ' + usd0(r.plat) + ' · QuickBooks ' + usd0(r.qbo) + (r.ahead >= 1 ? ' · ' : ''), r.ahead >= 1 ? el('b', { style: { color: '#A9441F' } }, usd0(r.ahead) + ' to come') : null)))) : null;
  // 5 · Projected spend from Pest AI leads (per Isaac, Dec 21 2026): providers billed after the month (DoLead and the like) get
  // leads \u00d7 cost per lead until their charge is booked into the month; then QuickBooks takes over. Admins type the rates.
  const projCard = (() => { const cfg = spqProjCfg(), names = Object.keys(cfg).sort(), PJ = spqProjectedMonth(ym, A, 0) || { byProv: {} };
    const GL = typeof ghlLeads === 'function' ? ghlLeads() : null, leadsOf = (p) => GL && GL.leads ? GL.leads.filter(l => l.prov === p && String(l.d || '').slice(0, 7) === ym) : [];
    const save = (fn) => { fn(cfg); _spqStore().projCpl = cfg; state._spqMemo = {}; state._mkpMemo = null; state._mklMemo = {}; _mktgSave(); mountApp(); };
    const num = (v, on, w, tip) => el('input', { type: 'number', min: '0', step: '0.01', value: v > 0 ? String(v) : '', placeholder: '$', title: tip || '', disabled: !admin, class: 'rounded border px-1.5 py-0.5 text-[11px] tabular-nums', style: Object.assign({ width: (w || 70) + 'px' }, selSt), onchange: (e) => on(Number(e.target.value) || 0) });
    const rows = names.map(p => { const c = cfg[p] || {}, ls = leadsOf(p), qb = A.byProv[p] ? A.byProv[p].amt : 0, pj = PJ.byProv[p];
      const calc = ls.reduce((t, l) => t + (Number((c.off || {})[l.office]) > 0 ? Number(c.off[l.office]) : Number(c.cpl) || 0), 0);
      const st = qb > 0 ? el('span', { title: 'QuickBooks has ' + usd(qb) + ' for ' + p + ' in ' + reportingMonthLbl(ym) + '; leads \u00d7 cost per lead would be ' + usd(calc) }, 'Actual (QuickBooks) ' + usd(qb) + (calc > 0 ? ' \u00b7 ' + (qb >= calc ? '+' : '\u2212') + usd(Math.abs(qb - calc)) + ' vs leads \u00d7 rate' : ''))
        : pj ? el('span', { style: { color: 'var(--accent)', fontWeight: '700' } }, 'Projected ' + usd(pj.amt) + ' (' + fmt.int(pj.leads) + ' leads)') : el('span', { style: muted }, 'No leads this month');
      const offs = A.branches;
      return [el('tr', { class: 'border-t', 'data-spq-proj': p, style: { borderColor: 'var(--border)' } }, td(spqLabel(p), { fontWeight: '700' }), el('td', { class: 'px-3 py-1.5' }, num(Number(c.cpl) || 0, (v) => save(o => { o[p] = Object.assign({}, o[p], { cpl: v }); }), 70, 'Cost per lead, all offices')),
        td(fmt.int(ls.length), null, true), el('td', { class: 'px-3 py-1.5 text-[11px]' }, st,
          el('label', { class: 'inline-flex items-center ml-3', style: Object.assign({ gap: '4px' }, muted), title: 'On: its charges count in the month BEFORE QuickBooks dates them (a charge on Jan 3 is December\u2019s spend). Off: counted in the month charged.' },
            el('input', { type: 'checkbox', checked: !!c.arrears, disabled: !admin, 'data-spq-arrears': p, onchange: (e) => save(o => { o[p] = Object.assign({}, o[p], { arrears: e.target.checked }); }) }), 'Billed the month after')),
        el('td', { class: 'px-3 py-1.5 text-[11px]' }, admin ? el('button', { type: 'button', class: 'underline', style: { color: 'var(--accent)' }, onclick: () => { state._spqProjOpen = state._spqProjOpen === p ? null : p; mountApp(); } }, state._spqProjOpen === p ? 'Hide offices' : 'By office') : null,
          admin ? el('button', { type: 'button', class: 'underline ml-3', style: { color: 'var(--text-muted)' }, onclick: () => save(o => { delete o[p]; }) }, 'Remove') : null)),
        state._spqProjOpen === p ? el('tr', { style: { background: 'var(--card-2)' } }, el('td', { colspan: '5', class: 'px-3 py-2' }, el('div', { class: 'flex flex-wrap', style: { gap: '8px 16px' } },
          ...offs.map(b => el('label', { class: 'inline-flex items-center text-[11px]', style: { gap: '6px' } }, _mktgTC(b), num(Number((c.off || {})[b]) || 0, (v) => save(o => { const q = Object.assign({}, o[p]); q.off = Object.assign({}, q.off); if (v > 0) q.off[b] = v; else delete q.off[b]; o[p] = q; }), 64, _mktgTC(b) + ': cost per lead (blank = the all-offices rate)')))))) : null]; }).flat().filter(Boolean);
    const addSel = admin ? el('select', { class: 'rounded-lg border px-2 py-1 text-[11px]', style: selSt, onchange: (e) => { const v = e.target.value; if (v) save(o => { o[v] = o[v] || { cpl: 0, arrears: true }; }); } },
      el('option', { value: '' }, '+ Add a provider billed after the month\u2026'), ...chanOpts.filter(c => !cfg[c] && !/^(Google Ads|Google Local Services|Facebook)$/.test(c)).map(c => el('option', { value: c }, c))) : null;
    if (!names.length && !admin) return null;
    return el('div', { class: 'card overflow-hidden', 'data-spq-projcard': '1' },
      el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' }, el('div', {}, el('h3', { class: 'card-h' }, '5 \u00b7 Projected spend from Pest AI leads \u00b7 ' + reportingMonthLbl(ym)),
        el('div', { class: 'text-[11px] mt-0.5', style: muted }, 'For providers billed after the month: leads \u00d7 cost per lead until their charge is booked into the month, then QuickBooks.')), el('span', { class: 'ml-auto' }), addSel),
      names.length ? el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, th('Provider'), th('Cost / lead'), th('Leads', true), th(reportingMonthLbl(ym)), th(''))), el('tbody', {}, ...rows))) : null); })();
  return el('div', { class: 'flex flex-col gap-4' },
    head(usd(A.total) + ' of Advertising & Marketing for ' + reportingMonthLbl(ym) + ' · ' + provs.length + ' providers · ' + offices.length + ' offices'
      + (A.movedIn && A.movedIn.amt ? ' · includes ' + usd(A.movedIn.amt) + ' charged in ' + reportingMonthLbl(_spqShiftYm(ym, 1)) + ' for this month' : '')
      + (A.deferred && A.deferred.amt ? ' · ' + usd(A.deferred.amt) + ' charged this month moved to ' + reportingMonthLbl(_spqShiftYm(ym, -1)) + ' (' + A.deferred.provs.map(spqLabel).join(', ') + ', billed the month after)' : '')),
    ...[aheadCard, qualityCard, linesCard, tableCard, campCard, up, projCard].filter(Boolean));
}
