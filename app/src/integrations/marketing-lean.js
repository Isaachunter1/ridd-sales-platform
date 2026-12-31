// ┌─ src/integrations/marketing-lean.js ───────────────────────────────────
// │ Marketing → Metrics, cut down to what decides budget (per Isaac, Nov 9 —
// │ "QuickBooks and FieldRoutes new revenue are the most true numbers… GHL is
// │ also a good one… information overload"). One month at a time (opens on the current month):
// │   Spend        = QuickBooks Advertising & Marketing, allocated on the Spend
// │                  tab (spqAllocMonth) — the same dollars the controller books.
// │   New revenue  = FieldRoutes Office Staff new sales (initial booked or
// │                  done, renewals out): count + contract value.
// │   Leads        = GoHighLevel opportunities, deduped (mkpAllLeads).
// │ Derived: cost per lead, CAC (spend ÷ new sales), return (new revenue ÷
// │ spend), close rate (new sales ÷ leads). Two tables — by branch, by channel —
// │ and one chart (spend vs new revenue by month). Nothing is estimated: a
// │ vendor still waiting on its report shows its dollars at the channel level
// │ and sits out of the branch split until the report is uploaded.
// │ Part of the app.js bundle (app/src/bundle.order.js).
// └────────────────────────────────────────────────────────────────────────
const _mklYm = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const _mklShift = (ym, n) => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1); return _mklYm(d); };
const _mklLbl = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
// Month with a four-digit year — 'Nov 26' read as November 26th (per Isaac, Nov 25).
const _mklLblL = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
const _mklLblS = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
// Default month = the CURRENT month (per Isaac, Nov 16: GHL, QuickBooks and new revenue all land close to real time
// now). Replaces Nov 9's last-closed-month default.
function mklState() {
  const F = state._mkl || (state._mkl = {});
  if (!/^\d{4}-(\d{2}|ytd|yr)$/.test(F.ym || '')) F.ym = _mklYm(new Date());
  return F;
}
// Ranges in the month picker (per Isaac, Nov 19 — "a YTD option … and numbers from last year too"):
//   'YYYY-ytd' = Jan 1 through the same point in the year as today (this year: to date; a past year: Jan 1 → today's
//                month and day, so 2025 YTD lines up with 2026 YTD) · 'YYYY-yr' = the whole calendar year.
// Returns null for a plain month, else { year, last (0-based month index), cap (day cut on the last month, 0 = whole),
// through ('YYYY-MM', the last month — what the grid, the dash blocks and the sparklines key on), label }.
function mklRangeOf(v) {
  const m = /^(\d{4})-(ytd|yr)$/.exec(String(v || '')); if (!m) return null;
  const year = Number(m[1]), now = new Date(), cy = now.getFullYear();
  if (m[2] === 'yr') { const last = year === cy ? now.getMonth() : 11; return { year, last, cap: 0, through: year + '-' + String(last + 1).padStart(2, '0'), label: year + (year === cy ? ' to date' : ' full year'), kind: 'yr' }; }
  const last = now.getMonth(), cap = year === cy ? 0 : now.getDate();
  return { year, last, cap, through: year + '-' + String(last + 1).padStart(2, '0'), label: year + ' YTD' + (year === cy ? '' : ' (Jan 1–' + new Date(cy, last, now.getDate()).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ')'), kind: 'ytd' };
}
// The picked window as dates, for anything that filters by date (Unmapped GoHighLevel sources).
function mklWindow() {
  const v = mklState().ym, R = mklRangeOf(v);
  if (!R) return { from: v + '-01', to: v + '-31', label: new Date(v + '-15T00:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) };
  const to = R.through + '-' + (R.cap ? String(R.cap).padStart(2, '0') : '31');
  return { from: R.year + '-01-01', to, label: R.label };
}
// Several months summed into one month-shaped object, so every tile reads a range exactly as it reads a month.
function mklRange(year, last, cap) {
  const parts = []; for (let i = 0; i <= last; i++) parts.push(mklMonth(year + '-' + String(i + 1).padStart(2, '0'), i === last ? cap : 0));
  const z = () => ({ spend: 0, leads: 0, s: 0, svc: 0, sd: 0, cv: 0, waiting: 0 });
  const addCell = (t, c) => { t.spend += c.spend || 0; t.leads += c.leads || 0; t.s += c.s || 0; t.svc += c.svc || 0; t.sd += c.sd || 0; if (c.proj) t.proj = (t.proj || 0) + c.proj; t.cv += c.cv || 0; t.waiting += c.waiting || 0; if (c.linked) t.linked = (t.linked || 0) + c.linked; if (c.sales) t.sales = (t.sales || []).concat(c.sales); if (c.leadRows) t.leadRows = (t.leadRows || []).concat(c.leadRows); if (c.unlinked) t.unlinked = (t.unlinked || []).concat(c.unlinked); if (c.ag) { t.ag = t.ag || {}; for (const g in c.ag) { const a = t.ag[g] || (t.ag[g] = { leads: 0, s: 0, cv: 0, spend: 0 }); a.spend += c.ag[g].spend || 0; a.leads += c.ag[g].leads || 0; a.s += c.ag[g].s || 0; a.cv += c.ag[g].cv || 0; } } for (const f of ['labor', 'wages', 'inc']) if (c[f]) t[f] = (t[f] || 0) + c[f]; };
  const br = {}, ch = {}, x = {}, rep = {};
  const out = { ym: year + '-range', cap, A: null, spend: 0, spendWaiting: 0, spendUnassigned: 0, spendLines: 0, s: 0, svc: 0, cv: 0, sales: [], leads: 0, linked: 0, unlinked: [], br, ch, x, rep, labor: 0, wages: 0, incentives: 0, hasLabor: false, hasSpend: false, hasLeads: false, hasSubs: false, range: true };
  for (const D of parts) {
    out.spend += D.spend || 0; out.spendWaiting += D.spendWaiting || 0; out.spendUnassigned += D.spendUnassigned || 0; out.spendLines += D.spendLines || 0;
    out.s += D.s; out.svc += D.svc; out.cv += D.cv; out.sales = out.sales.concat(D.sales || []); out.leads += D.leads || 0; out.linked += D.linked || 0; out.unlinked = out.unlinked.concat(D.unlinked || []);
    out.labor += D.labor || 0; out.wages += D.wages || 0; out.incentives += D.incentives || 0; out.spendProj = (out.spendProj || 0) + (D.spendProj || 0);
    out.hasLabor = out.hasLabor || D.hasLabor; out.hasSpend = out.hasSpend || D.hasSpend; out.hasLeads = out.hasLeads || D.hasLeads; out.hasSubs = out.hasSubs || D.hasSubs;
    for (const k in D.br) addCell(br[k] || (br[k] = z()), D.br[k]);
    for (const k in D.ch) addCell(ch[k] || (ch[k] = z()), D.ch[k]);
    for (const k in (D.rep || {})) addCell(rep[k] || (rep[k] = z()), D.rep[k]);
    for (const b in D.x) { const o = x[b] || (x[b] = {}); for (const c in D.x[b]) addCell(o[c] || (o[c] = z()), D.x[b][c]); }
  }
  if (!out.hasSpend) out.spend = null; if (!out.hasLeads) { out.leads = null; out.linked = null; }
  return out;
}
// Picker options: this year's YTD, last year's YTD and full year, then the last 24 months.
function _mklPickerOptions(selected) {
  const cy = new Date().getFullYear();
  const months = []; for (let i = 0; i < 24; i++) months.push(_mklYm(new Date(cy, new Date().getMonth() - i, 1)));
  const opt = (v, l) => el('option', { value: v, selected: v === selected }, l);
  return [
    el('optgroup', { label: 'Ranges' }, opt(cy + '-ytd', cy + ' YTD'), opt((cy - 1) + '-ytd', (cy - 1) + ' YTD (same stretch)'), opt((cy - 1) + '-yr', (cy - 1) + ' full year')),
    el('optgroup', { label: 'Months' }, ...months.map(k => opt(k, _mklLblL(k) + (k === months[0] ? ' · open' : '')))),
  ];
}
const _mklUsd = (v) => v == null || !isFinite(v) ? '—' : fmt.usd0(v);
const _mklPct = (v) => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(1) + '%';
const _mklX = (v) => v == null || !isFinite(v) ? '—' : v.toFixed(2) + 'x';
const _mklNum = (v) => v == null ? '—' : fmt.int(v);
const _mklAgo = (iso) => { if (!iso) return ''; const h = (Date.now() - Date.parse(iso)) / 3600000; return !isFinite(h) ? '' : h < 1 ? Math.max(1, Math.round(h * 60)) + 'm ago' : h < 48 ? Math.round(h) + 'h ago' : Math.round(h / 24) + 'd ago'; };
// FieldRoutes source → the channel name the Spend tab and GoHighLevel use (same rules as GHL labels).
function _mklChannelOfSource(src) {
  if (typeof frChannelOf === 'function') return frChannelOf(src);   // Configurations → FieldRoutes sources → channel
  const s = String(src || '').trim(); if (!s) return 'Unspecified';
  const p = typeof ghlAutoProvider === 'function' ? ghlAutoProvider(s) : '';
  if (p === GHL_NOT_LEAD) return s;   // e.g. Door to Door on an office sale — shown as is, so the mis-source is visible
  return p || s;
}
// A sale's channel: its FieldRoutes source — except 6 Brothers, a marketing vendor that sells its own leads as a rep
// (per Isaac, Nov 19: "6 Brothers isn't a source, it is a sales rep"; Mark Christensen's seat). Its sales are re-sourced
// to their real last touch (mostly Organic), so the vendor's revenue is found by who sold it, not by the source.
function _mklSaleChannel(r) {
  if (/6 ?brothers|six brothers|christensen,?\s*mark|mark christensen/i.test(String(r.sold_by || ''))) return '6 Brothers';
  return _mklChannelOfSource(reportingSourceOf(r));
}
// One month's truth, by branch and by channel. Memoized per month + data identity.
// cap (optional, per Isaac, Nov 16): a day of the month — only count through that day, so a partial current month
// compares against the same stretch of the compare month (Nov 1–16 vs Oct 1–16). Sales by sold date, leads by lead
// date, QuickBooks spend by charge date; wages & incentives (a monthly figure) are prorated by days.
// Facebook's two agencies and the Meta ad account each one runs (per Isaac, Dec 14 2026: "ROR is ROR and RIDD Pest
// Control is Gravitate"). The FieldRoutes source stays Facebook; the agency is the Pest AI tag on the lead.
const MKL_FB_AGENCY_ACCOUNTS = { Gravitate: ['2264541470675485'], ROR: ['912204634967941'] };
// Each agency's share of the month's Meta spend, from the platform's own spend by ad account (Windsor, the ad-spend
// feed the app already loads). null until that feed has the month. Spend in any other Meta account has no agency.
function mklFbShares(ym) {
  const S = (state._adSpend || {})[Number(String(ym).slice(0, 4))]; if (!S || !Array.isArray(S.rows)) return null;
  const by = {}; let tot = 0;
  for (const r of S.rows) { if (r.platform !== 'facebook' || String(r.ym) !== ym) continue; const v = Number(r.spend) || 0; if (!(v > 0)) continue; tot += v;
    for (const g in MKL_FB_AGENCY_ACCOUNTS) if (MKL_FB_AGENCY_ACCOUNTS[g].includes(String(r.acct))) by[g] = (by[g] || 0) + v; }
  if (!(tot > 0)) return null; const out = {}; for (const g in by) out[g] = by[g] / tot; return out;
}
function mklMonth(ym, cap) {
  const _fbSh = mklFbShares(ym);
  cap = cap > 0 ? Math.min(31, Math.floor(cap)) : 0;
  const subs = state.reportingSubscriptions || [];
  const AL = typeof mkpAllLeads === 'function' ? mkpAllLeads() : null;
  const A = typeof spqAllocMonth === 'function' ? spqAllocMonth(ym) : null;
  const dayOf = (d) => Number(String(d || '').slice(8, 10)) || 0;
  const inCap = (d) => !cap || dayOf(d) <= cap;
  const sig = [ym, cap, subs.length, AL ? AL.leads.length : -1, JSON.stringify((typeof spqProjCfg === 'function' && spqProjCfg()) || {}), A ? A.total + '|' + Math.round(A.unassigned || 0) + '|' + Object.keys(A.waiting || {}).length + '|' + JSON.stringify(Object.keys(A.byProv).map(k => [k, Math.round((A.byProv[k] && A.byProv[k].amt) || 0)])) : 'noA', typeof frSourceMap === 'function' ? JSON.stringify(frSourceMap()) : '', JSON.stringify(_fbSh || 0)].join('§');
  const M = state._mklMemo || (state._mklMemo = {});
  const mk = cap ? ym + '@' + cap : ym;
  if (M[mk] && M[mk].sig === sig && M[mk].subs === subs && M[mk].al === AL) return M[mk].v;
  const br = {}, ch = {}, x = {}, rep = {};   // rep = Office Staff rep → cell (per Isaac, Nov 19 — By rep on the year grid); x = office → channel → cell (per Isaac, Nov 16: the grid's cell pop-up breaks an office down by channel and a channel by office)
  const xcell = (b, c) => { const o = x[b] || (x[b] = {}); return cell(o, c); };
  const cell = (o, k) => o[k] || (o[k] = { spend: 0, leads: 0, s: 0, svc: 0, sd: 0, cv: 0, waiting: 0 });   // sd = of the sales (s), how many have the initial SERVICED; the rest are pending (per Isaac, Dec 18 2026)
  // Agency inside a channel (per Isaac, Dec 14 2026): Pest AI tags a contact "ROR" or "Gravitate" (both run Facebook
  // campaigns). A lead counts for the agency on its contact; a sale counts for the agency on the Pest AI lead it links to.
  const agc = (c, t) => { const a = c.ag || (c.ag = {}); return a[t] || (a[t] = { leads: 0, s: 0, cv: 0, spend: 0 }); };
  const TC = (b) => typeof _mktgTC === 'function' ? _mktgTC(b) : String(b || '');
  // Spend (QuickBooks, allocated).
  let spend = null, spendWaiting = 0, spendUnassigned = 0, spendLines = 0;
  if (A) {
    // Capped: the share of the month's QuickBooks dollars charged through the cap day scales every allocation.
    const _capF = (() => { if (!cap) return 1; const L = A.lines.filter(L => L.prov !== SPQ_SKIP); const t = L.reduce((x, y) => x + y.amt, 0); return t > 0 ? L.filter(L => dayOf(L.day) <= cap).reduce((x, y) => x + y.amt, 0) / t : 0; })();
    spend = A.total * _capF; spendUnassigned = (A.unassigned || 0) * _capF; spendLines = A.lines.filter(L => L.prov !== SPQ_SKIP && inCap(L.day)).length;
    for (const p in A.cells) for (const b in A.cells[p]) { cell(br, TC(b)).spend += A.cells[p][b] * _capF; xcell(TC(b), typeof spqLabel === 'function' ? spqLabel(p) : p).spend += A.cells[p][b] * _capF; }
    for (const p in A.byProv) cell(ch, typeof spqLabel === 'function' ? spqLabel(p) : p).spend += A.byProv[p].amt * _capF;
    // An agency's spend = Facebook's QuickBooks dollars \u00d7 the agency's share of the month's Meta spend by ad account.
    if (_fbSh && ch.Facebook && ch.Facebook.spend > 0) for (const g in _fbSh) agc(ch.Facebook, g).spend = ch.Facebook.spend * _fbSh[g];
    for (const p in (A.waiting || {})) { const c = cell(ch, p); c.spend += A.waiting[p].amt * _capF; c.waiting += A.waiting[p].amt * _capF; spendWaiting += A.waiting[p].amt * _capF; }
  }
  // Projected spend (spqProjectedMonth): providers billed after the month count as their leads \u00d7 cost per lead until their
  // QuickBooks charge is booked into it. Marked .proj on every cell it lands in, so the tables can say so.
  let spendProj = 0;
  const PJ = A && typeof spqProjectedMonth === 'function' ? spqProjectedMonth(ym, A, cap) : null;
  if (PJ) for (const p in PJ.byProv) { const q = PJ.byProv[p], lb = typeof spqLabel === 'function' ? spqLabel(p) : p, c = cell(ch, lb); c.spend += q.amt; c.proj = (c.proj || 0) + q.amt; spendProj += q.amt;
    for (const b in q.cells) { const bc = cell(br, TC(b)), xc0 = xcell(TC(b), lb); bc.spend += q.cells[b]; bc.proj = (bc.proj || 0) + q.cells[b]; xc0.spend += q.cells[b]; xc0.proj = (xc0.proj || 0) + q.cells[b]; } }
  if (spendProj > 0) spend = (spend || 0) + spendProj;
  // New revenue (FieldRoutes): Office Staff, initial booked or done, renewals out, sold this month.
  // A new sale (per Isaac, Nov 16, second pass): a subscription whose initial is PENDING (on the calendar) or
  // SERVICED — the FieldRoutes leaderboard's pending/serviced rule — not a bare card with no appointment. New sales
  // and bookings are one and the same number; revenue is theirs; CAC divides by it.
  const servicedInit = (s) => !!s.initial_serviced_date || String(s.initial_status || '').trim().toLowerCase() === 'completed';
  const booked = (s) => servicedInit(s) || String(s.initial_status || '').trim().toLowerCase() === 'pending';
  const srcClass = (s) => typeof reportingSourceClass === 'function' ? reportingSourceClass(reportingSourceOf(s)) : '';
  const notRen = (s) => srcClass(s) !== 'renewal';
  // ACV = contract value at sale (per Isaac, Nov 16): upsell-sourced sales (add-ons to existing customers) are out.
  const notUpsell = (s) => srcClass(s) !== 'upsell';
  let s = 0, svc = 0, cv = 0; const sales = [];
  for (const r of subs) {
    if (String(r.sold_by_type || '').trim() !== 'Office Staff' || String(r.sold_date || '').slice(0, 7) !== ym || !inCap(r.sold_date) || !booked(r) || !notRen(r) || !notUpsell(r)) continue;
    if (typeof reportingNonSaleService === 'function' && reportingNonSaleService(r.subscription)) continue;
    const v = Number(r.subscription_contract_value) || 0, done = 1, sdn = servicedInit(r) ? 1 : 0; s++; svc += done; cv += v; sales.push(r);   // pending or serviced both count (per Isaac)
    const b = cell(br, TC(r.office_name || 'No branch')); b.s++; b.svc += done; b.sd += sdn; b.cv += v;
    const c = cell(ch, _mklSaleChannel(r)); c.s++; c.svc += done; c.sd += sdn; c.cv += v;
    const xc = xcell(TC(r.office_name || 'No branch'), _mklSaleChannel(r)); xc.s++; xc.svc += done; xc.sd += sdn; xc.cv += v; xc.sales = xc.sales || []; xc.sales.push(r);
    const rn = String(r.sold_by || '').trim() ? (typeof flipLastFirst === 'function' ? flipLastFirst(String(r.sold_by).trim()) : String(r.sold_by).trim()) : 'No rep';
    const rc = cell(rep, rn); rc.s++; rc.svc += done; rc.sd += sdn; rc.cv += v;
  }
  // Leads (GoHighLevel, deduped).
  let leads = null;
  if (AL) {
    leads = 0;
    for (const l of AL.leads) { if (String(l.d).slice(0, 7) !== ym || !inCap(l.d)) continue; leads++; cell(br, l.market || 'No branch').leads++; { const cc = cell(ch, l.prov === 'Unmapped' ? 'Unmapped GHL source' : l.prov); cc.leads++; if (l.tag) agc(cc, l.tag).leads++; } const xl = xcell(l.market || 'No branch', l.prov === 'Unmapped' ? 'Unmapped GHL source' : l.prov); xl.leads++; (xl.leadRows || (xl.leadRows = [])).push(l); }
  }
  // Wages (Spend tab → Wages, per rep per month; per Isaac, Nov 16 — part of CAC), spread to offices by their share
  // of the month's new revenue (mktgWagesMonth); Nov 9's by-office entries still count for months that only have those.
  let labor = 0, wages = 0, incentives = 0, hasLabor = false;
  const _dim = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate(), _laborF = cap ? Math.min(1, cap / _dim) : 1;
  try {
    const W = typeof mktgWagesMonth === 'function' ? mktgWagesMonth(ym) : { total: 0, by: {} };
    const I = typeof mktgIncentivesMonth === 'function' ? mktgIncentivesMonth(ym) : { total: 0, by: {} };
    wages = (W.total || 0) * _laborF; incentives = (I.total || 0) * _laborF;
    for (const b of new Set([...Object.keys(W.by), ...Object.keys(I.by)])) { const w = (Number(W.by[b]) || 0) * _laborF, inc = (Number(I.by[b]) || 0) * _laborF, v = w + inc; if (!v) continue; hasLabor = true; labor += v; const c = cell(br, TC(b)); c.labor = (c.labor || 0) + v; c.wages = (c.wages || 0) + w; c.inc = (c.inc || 0) + inc; }
  } catch (e) { /* no store yet */ }
  // Per-rep labor (per Isaac, Nov 19 — By rep keeps wages and incentives): Spend tab wages per profile, and RIDDCOIN
  // added to that rep's wallet (the typed company incentive has no rep, so it stays out of the rep view).
  try {
    const norm = (n) => String(n || '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
    const keyOf = new Map(Object.keys(rep).map(k => [norm(k), k]));
    const repCell = (name) => { const k = keyOf.get(norm(name)) || name; keyOf.set(norm(name), k); return cell(rep, k); };
    const prof = new Map((state.allProfiles || []).map(p => [String(p.id), p.full_name || '']));
    const RW = ((typeof _mktgStore === 'function' ? _mktgStore().repWages : null) || {})[ym] || {};
    for (const pid in RW) { const v = (Number(RW[pid]) || 0) * _laborF; if (!v) continue; const c = repCell(prof.get(String(pid)) || pid); c.wages = (c.wages || 0) + v; c.labor = (c.labor || 0) + v; }
    const RC = typeof rcIncentivesMonth === 'function' ? rcIncentivesMonth(ym) : null;
    for (const r of ((RC && RC.rows) || [])) { if (cap && Number(String(r.created_at || '').slice(8, 10)) > cap) continue; const v = typeof rcCoinsToUsd === 'function' ? rcCoinsToUsd(r.delta) : 0; if (!v) continue; const c = repCell(prof.get(String(r.user_id)) || 'Unknown rep'); c.inc = (c.inc || 0) + v; c.labor = (c.labor || 0) + v; }
  } catch (e) { /* per-rep labor is best effort */ }
  // Per-sale link to a GoHighLevel lead (per Isaac, Nov 18): the latest opportunity on the account's phone or email on
  // or before the sold date (back to 180 days). A sale with none is "booked without a lead" — a lead that booked under
  // another name / phone / email, or a sale with no opportunity at all. The grid's red reads from this, not from a
  // cell happening to have zero leads. Leads from any month count as the link; only the sale has to be in this month.
  let linked = 0; const unlinked = [];
  if (AL && sales.length) {
    const idx = _mklLeadIndex(AL);
    const p10 = (v) => (typeof _chPhone10 === 'function') ? _chPhone10(v) : String(v || '').replace(/\D/g, '').slice(-10);
    for (const r of sales) {
      const sold = String(r.sold_date || '').slice(0, 10), floor = _mklShiftDay(sold, -180), ceil = _mklShiftDay(sold, 1);
      const cands = [].concat(idx.p.get(p10(r.phone)) || [], idx.e.get(String(r.email || '').trim().toLowerCase()) || []);
      let best = null; for (const l of cands) if (l.d >= floor && l.d <= ceil && (!best || l.d > best.d)) best = l;
      r._mklLead = best || null;
      if (best) linked++; else unlinked.push(r);
      if (best && best.tag) { const a = agc(cell(ch, _mklSaleChannel(r)), best.tag); a.s++; a.cv += Number(r.subscription_contract_value) || 0; }
      const xc = xcell(TC(r.office_name || 'No branch'), _mklSaleChannel(r));
      if (best) xc.linked = (xc.linked || 0) + 1; else (xc.unlinked || (xc.unlinked = [])).push(r);
    }
  }
  const v = { ym, cap, A, spend, spendProj, spendWaiting, spendUnassigned, spendLines, s, svc, cv, sales, leads, linked: AL ? linked : null, unlinked, br, ch, x, rep, labor, wages, incentives, hasLabor, hasSpend: !!A, hasLeads: !!AL, hasSubs: subs.length > 0 };
  M[mk] = { sig, subs, al: AL, v };
  return v;
}

// Leads by phone / email (every month), built once per lead set.
function _mklLeadIndex(AL) {
  if (_mklLeadIndex._m && _mklLeadIndex._m.src === AL.leads) return _mklLeadIndex._m.idx;
  const p = new Map(), e = new Map();
  for (const l of AL.leads) { if (l.p) (p.get(l.p) || p.set(l.p, []).get(l.p)).push(l); if (l.e) (e.get(l.e) || e.set(l.e, []).get(l.e)).push(l); }
  _mklLeadIndex._m = { src: AL.leads, idx: { p, e } };
  return _mklLeadIndex._m.idx;
}
function _mklShiftDay(iso, days) { const d = new Date((iso || '1970-01-01') + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
// Spend vs new revenue, last 12 months ending at ym — totals only (cheap).
function mklSeries(ym) {
  const out = [];
  for (let i = 11; i >= 0; i--) { const m = _mklShift(ym, -i); const D = mklMonth(m); out.push({ ym: m, spend: D.hasSpend ? D.spend : null, cv: D.hasSubs ? D.cv : null, s: D.s }); }
  return out;
}

// ── Last-loaded page, shown at once (per Isaac, Nov 25 — "keep the prior sync data so I don't have to wait") ──
// A refresh used to show every tile blank for 20–30 seconds while FieldRoutes and Pest AI loaded. The page as it last
// rendered with everything loaded is kept in this browser (IndexedDB, one copy per month / compare pick) and shown
// straight away, greyed and marked with when it was saved, until the live numbers are ready — then the live page
// replaces it. It is a picture of the last page, so nothing on it clicks; nothing is computed from it.
const _MKL_SNAP = { key: null, html: null, at: 0, loading: null, saveT: 0 };
function _mklSnapKey() { const F = mklState(); return 'keep:mkl:' + [F.ym, F.cmp, state.profile && state.profile.id].join('|'); }
function _mklSnapReady() { return (state.reportingSubscriptions || []).length > 0 && !!state._ghl && Array.isArray(state._ghl.opps); }
function _mklSnapSave(node, key) {
  clearTimeout(_MKL_SNAP.saveT);
  _MKL_SNAP.saveT = setTimeout(() => {
    try {
      if (!node || !node.isConnected || !_mklSnapReady() || key !== _mklSnapKey()) return;
      const clone = node.cloneNode(true), src = node.querySelectorAll('canvas'), dst = clone.querySelectorAll('canvas');
      dst.forEach((c, i) => { try { const img = document.createElement('img'); img.src = src[i].toDataURL('image/png'); img.style.cssText = 'width:' + (src[i].clientWidth || 300) + 'px;height:' + (src[i].clientHeight || 150) + 'px;display:block'; c.replaceWith(img); } catch (e) { /* tainted or empty canvas: leave the gap */ } });
      clone.querySelectorAll('.arr-ctl, .spinner').forEach(n => n.remove());
      const html = clone.innerHTML; if (html.length > 4000000) return;
      _MKL_SNAP.key = key; _MKL_SNAP.html = html; _MKL_SNAP.at = Date.now();
      if (typeof reportingIdbPutKeep === 'function') reportingIdbPutKeep(key, { html, at: _MKL_SNAP.at });
    } catch (e) { /* best effort */ }
  }, 2500);
}
function mktgLeanView() {
  const key = _mklSnapKey(), ready = _mklSnapReady();
  const live = perfT('lean:view', () => _mktgLeanView());   // always built: it is also what starts the loads
  if (ready) { _mklSnapSave(live, key); return live; }
  if (_MKL_SNAP.key !== key && _MKL_SNAP.loading !== key && typeof reportingIdbGet === 'function') {
    _MKL_SNAP.loading = key;
    reportingIdbGet(key).then(v => { if (_MKL_SNAP.loading !== key) return; _MKL_SNAP.loading = null; if (v && v.html) { _MKL_SNAP.key = key; _MKL_SNAP.html = v.html; _MKL_SNAP.at = v.at || 0; if (!_mklSnapReady()) mountApp(); } else { _MKL_SNAP.key = key; _MKL_SNAP.html = null; } });
  }
  if (_MKL_SNAP.key !== key || !_MKL_SNAP.html) return live;
  const when = _MKL_SNAP.at ? new Date(_MKL_SNAP.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const body = el('div', { class: 'flex flex-col gap-4 no-arrange', style: { pointerEvents: 'none', opacity: '.78' } });
  body.innerHTML = _MKL_SNAP.html;   // this browser's own earlier render of this page
  return el('div', { class: 'flex flex-col gap-4 no-arrange' },
    el('div', { class: 'card px-4 py-2 text-[12px] flex items-center gap-2', style: { color: 'var(--text-muted)' } },
      el('span', { class: 'spinner', style: { width: '14px', height: '14px' } }), 'Showing the page as it last loaded' + (when ? ' (' + when + ')' : '') + '. The current numbers replace it as soon as they finish loading.'),
    body);
}
function _mktgLeanView() {
  if (typeof reportingLoadQboSpend === 'function') reportingLoadQboSpend();
  if (typeof ghlLoadLeads === 'function' && state._ghl === undefined) ghlLoadLeads();
  if (typeof rcEnsureLedger === 'function') rcEnsureLedger();   // RIDDCOIN adds are incentives (per Isaac, Nov 18)
  if (typeof refreshLtvFromCloud === 'function') refreshLtvFromCloud();   // LTV cohorts for the LTV / CAC tile (per Isaac, Nov 18)
  const F = mklState(); const RNG = mklRangeOf(F.ym); const ym = RNG ? RNG.through : F.ym;   // a range keys the grid / sparklines on its last month
  // Compare to (per Isaac, Nov 11 — the key-metrics tile look): the previous month, or the same month last year.
  // MoM and YoY always show together on every tile (per Isaac, Dec 17 2026): the change dropdown is gone.
  const pm = _mklShift(ym, -1), pmY = _mklShift(ym, -12);
  if (typeof reportingLoadAdSpend === 'function') { reportingLoadAdSpend(Number(ym.slice(0, 4))); if (pm.slice(0, 4) !== ym.slice(0, 4)) reportingLoadAdSpend(Number(pm.slice(0, 4))); reportingLoadAdSpend(Number(pmY.slice(0, 4))); const y0 = Number(_mklShift(ym, -11).slice(0, 4)); if (y0 !== Number(ym.slice(0, 4)) && y0 !== Number(pm.slice(0, 4))) reportingLoadAdSpend(y0); }   // the 12-month sparklines
  // Month to date (per Isaac, Nov 16): while the open month is showing, the compare month is cut at today's day of
  // the month — Nov 1–16 vs Oct 1–16 — so the arrows don't read low against a full month. A closed month compares whole.
  const _today = new Date(), _isOpen = ym === _mklYm(_today), _cap = _isOpen ? _today.getDate() : 0;
  // A range (YTD / full year) compares with the same stretch a year earlier, whichever change is picked (MoM has no
  // meaning for a year); the open month of the earlier year is cut at today's day, as month-to-date is.
  const _rCap = RNG ? (RNG.cap || (RNG.year === _today.getFullYear() ? _today.getDate() : 0)) : 0;
  const cur = RNG ? mklRange(RNG.year, RNG.last, RNG.cap) : mklMonth(ym), prev = RNG ? mklRange(RNG.year - 1, RNG.last, RNG.kind === 'yr' && RNG.year !== _today.getFullYear() ? 0 : _rCap) : mklMonth(pmY, _cap), prevM = RNG ? null : mklMonth(pm, _cap);
  const _mtdLbl = _cap ? ' 1\u2013' + _cap : '';
  const _lblOf = (q) => new Date(Number(q.slice(0, 4)), Number(q.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', q.slice(0, 4) === ym.slice(0, 4) ? { month: 'short' } : { month: 'short', year: 'numeric' }) + _mtdLbl;
  const _rngLbl = RNG ? String(RNG.year - 1) + (RNG.kind === 'yr' && RNG.year !== _today.getFullYear() ? ' full year' : ' same stretch') : '';
  const muted = { color: 'var(--text-muted)' };
  const selSt = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const months = []; for (let i = 0; i < 18; i++) months.push(_mklYm(new Date(new Date().getFullYear(), new Date().getMonth() - i, 1)));
  const monthSel = el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold', style: selSt, onchange: (e) => { F.ym = e.target.value; mountApp(); } }, ..._mklPickerOptions(F.ym));
  void months;
  const goSpend = () => { state._mktSub = 'ledger'; state._mktCtrlMonth = ym; mountApp(); };

  // ── Data line: where each number comes from and how fresh it is. ──
  const G = state._ghl, P = state.reportingIsSpendPayee;
  const dot = (ok, label) => el('span', { class: 'inline-flex items-center gap-1.5 text-[11px]', style: muted }, el('span', { class: 'inline-block rounded-full', style: { width: '7px', height: '7px', background: ok ? 'var(--ok)' : '#DC2626' } }), label);
  // ── Tiles: the three truths, then what they make. ──
  // ── Key metrics (per Isaac, Nov 11 — the dashboard-tile look): icon, label, the number, ↑/↓ vs the compare
  // month with its value, and a 12-month sparkline of the metric. Click a tile for its drill where there is one.
  // CAC / cost per job divide by BOOKINGS — initials completed in FieldRoutes (per Isaac, Nov 16), not by sold.
  const cac = (D) => D.hasSpend && D.spend && D.svc ? D.spend / D.svc : null, ret = (D) => D.hasSpend && D.spend ? D.cv / D.spend : null, cpl = (D) => D.hasSpend && D.spend && D.leads ? D.spend / D.leads : null;
  // CAC (per Isaac, Nov 16): (marketing spend + wages + incentives) ÷ new sales, with whatever of the three is in for the
  // month — the note says what's still missing rather than the tile going blank.
  const fcac = (D) => D.hasSpend && D.svc ? (D.spend + D.labor) / D.svc : null, avgC = (D) => D.s ? D.cv / D.s : null, svcOf = (D) => D.hasSubs ? D.svc : null;
  // Close rate = Plaibook's department number for the month (sold ÷ qualified, per Isaac, Nov 11), written hourly by
  // the Cloud Run job to app_settings.close_rates_dept; new sales ÷ GHL leads only until that exists for the month.
  const DEPT = typeof _closeRatesDeptStore === 'function' ? _closeRatesDeptStore() : null;
  const deptOf = (D) => DEPT && DEPT.months && DEPT.months[D.ym] ? DEPT.months[D.ym] : null;
  const close = (D) => { const m = deptOf(D); return m && Number.isFinite(Number(m.rate)) ? Number(m.rate) : D.leads ? D.s / D.leads : null; };
  const closeNote = (() => { const m = deptOf(cur); return m ? 'Plaibook · ' + fmt.int(m.sold) + ' sold of ' + fmt.int(m.qualified) + ' qualified' : DEPT === null || DEPT === undefined ? 'Plaibook loading…' : 'Plaibook has no ' + _mklLblS(ym) + ' yet — new sales ÷ GHL leads shown'; })();
  const spendOf = (D) => D.hasSpend ? D.spend : null, cvOf = (D) => D.hasSubs ? D.cv : null, leadsOf = (D) => D.hasLeads ? D.leads : null, salesOf = (D) => D.hasSubs ? D.s : null;
  const spendNote = !cur.hasSpend ? 'No QuickBooks lines for this month yet' : [cur.spendLines + ' charges', cur.spendUnassigned > 0 ? _mklUsd(cur.spendUnassigned) + ' need a vendor' : '', cur.spendWaiting > 0 ? _mklUsd(cur.spendWaiting) + ' waiting on vendor reports' : '', (() => { if (ym !== _mklYm(new Date()) || typeof spqPlatformAhead !== 'function') return ''; const PA = spqPlatformAhead(ym); return PA && PA.ahead >= 1 ? '+ ' + _mklUsd(PA.ahead) + ' on Google / Facebook not in QuickBooks yet' : ''; })()].filter(Boolean).join(' · ') + ' → Spend tab';
  const MONTHS12 = []; for (let i = 11; i >= 0; i--) MONTHS12.push(_mklShift(ym, -i));
  const series = (fn) => MONTHS12.map(m => { const v = fn(mklMonth(m)); return v == null || !isFinite(v) ? null : v; });
  const spark = (vals, color) => {
    const pts = vals.map((v, i) => [i, v]).filter(x => x[1] != null);
    if (pts.length < 2) return el('div', { style: { height: '34px' } });
    const W = 100, H = 34, min = Math.min(...pts.map(x => x[1])), max = Math.max(...pts.map(x => x[1])), span = max - min || 1;
    const X = (i) => (i / (vals.length - 1)) * W, Y = (v) => H - 3 - ((v - min) / span) * (H - 8);
    const d = pts.map((x, i) => (i ? 'L' : 'M') + X(x[0]).toFixed(1) + ' ' + Y(x[1]).toFixed(1)).join(' ');
    const area = d + ' L' + X(pts[pts.length - 1][0]).toFixed(1) + ' ' + H + ' L' + X(pts[0][0]).toFixed(1) + ' ' + H + ' Z';
    const last = pts[pts.length - 1];
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('preserveAspectRatio', 'none'); svg.style.cssText = 'width:100%;height:34px;display:block;overflow:visible';
    svg.innerHTML = '<path d="' + area + '" fill="' + color + '" fill-opacity=".12"/><path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>'
      + '<circle cx="' + X(last[0]).toFixed(1) + '" cy="' + Y(last[1]).toFixed(1) + '" r="2.2" fill="' + color + '" vector-effect="non-scaling-stroke"/>'
      + '<line x1="0" y1="' + (H - 0.5) + '" x2="' + W + '" y2="' + (H - 0.5) + '" stroke="var(--border-2)" stroke-width="1" vector-effect="non-scaling-stroke"/>';
    return svg;
  };
  // Hover table for a tile's sparkline (per Isaac, Nov 16): one line per month — value, MoM, YoY — instead of the
  // raw number dump. YoY needs the month a year earlier, so the series is read over 24 months.
  const MONTHS24 = []; for (let i = 23; i >= 0; i--) MONTHS24.push(_mklShift(ym, -i));
  const sparkPop = (o, node) => {
    const v24 = MONTHS24.map(m => { const v = o.get(mklMonth(m)); return v == null || !isFinite(v) ? null : v; });
    const pct = (a, b) => a == null || b == null || !b ? null : (a - b) / Math.abs(b);
    const pctEl = (p) => p == null ? el('span', { style: { color: 'var(--text-subtle)' } }, '—') : el('span', { style: { color: o.upGood == null ? 'inherit' : ((p >= 0) === o.upGood ? '#4ADE80' : '#F87171'), fontWeight: '600' } }, (p >= 0 ? '+' : '') + (p * 100).toFixed(1) + '%');
    // Total row (per Isaac, Nov 19): the 12 months summed into one month-shaped record and read through the tile's own
    // formula, so a ratio (ACV, close rate, CAC) is the 12-month ratio, not an average of months. YoY = the 12 before.
    const sumOf = (ms) => { const T = { spend: 0, leads: 0, s: 0, svc: 0, cv: 0, labor: 0, wages: 0, incentives: 0, linked: 0, sales: [], hasSpend: false, hasLeads: false, hasSubs: false, hasLabor: false };
      for (const m of ms) { const D = mklMonth(m); for (const f of ['spend', 'leads', 's', 'svc', 'cv', 'labor', 'wages', 'incentives', 'linked']) T[f] += Number(D[f]) || 0; T.hasSpend = T.hasSpend || D.hasSpend; T.hasLeads = T.hasLeads || D.hasLeads; T.hasSubs = T.hasSubs || D.hasSubs; T.hasLabor = T.hasLabor || D.hasLabor; }
      return T; };
    const tv = (ms) => { try { const v = o.get(sumOf(ms)); return v == null || !isFinite(v) ? null : v; } catch (e) { return null; } };
    const tot = tv(MONTHS24.slice(12)), ptot = tv(MONTHS24.slice(0, 12));
    // Rank (per Isaac, Dec 10 2026): each of the 12 months placed by how good it was, 1 = best. Best is the lowest
    // for a cost tile and the highest for the rest. Months with the same value share a rank; a month with no value has none.
    const _lowBest = o.upGood === false, _vals12 = v24.slice(12);
    const rankOf = (v) => v == null ? null : 1 + _vals12.filter(x => x != null && (_lowBest ? x < v : x > v)).length;
    const pop = el('div', { style: { position: 'absolute', left: '0', width: 'max-content', minWidth: '100%', bottom: '100%', marginBottom: '6px', zIndex: '30', background: '#323230', color: '#F4F4EE', borderRadius: '10px', padding: '10px 16px', boxShadow: 'var(--shadow-lg)', fontSize: '11px', display: 'none', pointerEvents: 'none' } },
      el('div', { class: 'font-bold mb-1', style: { fontSize: '10px', letterSpacing: '.06em', textTransform: 'uppercase', color: '#C9C9BE' } }, o.label + ' · last 12 months'),
      el('table', { style: { width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' } },
        el('thead', {}, el('tr', {}, ...['Month', '', 'MoM', 'YoY', 'Rank'].map((h, i) => el('th', { style: { textAlign: i ? 'right' : 'left', fontWeight: '600', color: '#C9C9BE', padding: '0 0 3px', fontSize: '9px', letterSpacing: '.06em', textTransform: 'uppercase' } }, h)))),
        el('tbody', {}, ...MONTHS12.map((m, i) => { const j = i + 12; const v = v24[j]; return el('tr', { style: { borderTop: '1px solid rgba(255,255,255,.08)' } },
          el('td', { style: { padding: '2px 0', color: m === ym ? '#FFFFFF' : '#C9C9BE', fontWeight: m === ym ? '700' : '400', whiteSpace: 'nowrap' } }, _mklLblS(m) + (m === ym && _cap ? ' · to date' : '')),
          el('td', { style: { padding: '2px 0 2px 14px', textAlign: 'right', fontWeight: '600' } }, v == null ? '—' : o.fmt(v)),
          el('td', { style: { padding: '2px 0 2px 14px', textAlign: 'right' } }, pctEl(pct(v, v24[j - 1]))),
          el('td', { style: { padding: '2px 0 2px 14px', textAlign: 'right' } }, pctEl(pct(v, v24[j - 12]))),
          (() => { const r = rankOf(v); return el('td', { 'data-mkl-rank': r == null ? '' : String(r), style: { padding: '2px 0 2px 14px', textAlign: 'right', fontWeight: r === 1 ? '800' : '600', color: r == null ? 'var(--text-subtle)' : r === 1 ? '#4ADE80' : r <= 3 ? '#FFFFFF' : '#C9C9BE' } }, r == null ? '\u2014' : '#' + r); })()); }),
          el('tr', { style: { borderTop: '1px solid rgba(255,255,255,.35)' } },
            el('td', { style: { padding: '4px 0 2px', fontWeight: '800', color: '#FFFFFF', whiteSpace: 'nowrap' } }, 'Total · 12 mo'),
            el('td', { style: { padding: '4px 0 2px 14px', textAlign: 'right', fontWeight: '800' } }, tot == null ? '—' : o.fmt(tot)),
            el('td', { style: { padding: '4px 0 2px 14px', textAlign: 'right' } }, el('span', { style: { color: 'var(--text-subtle)' } }, '')),
            el('td', { style: { padding: '4px 0 2px 14px', textAlign: 'right' } }, pctEl(pct(tot, ptot))),
            el('td', {})))));
    node.style.position = 'relative'; node.style.cursor = 'default';
    // Opens above the tile when there is room there, else below it (per Isaac, Dec 14 2026: on the top row the table was
    // cut off by the top of the page). 140px is kept clear for the bars pinned at the top.
    node.addEventListener('mouseenter', () => { pop.style.display = 'block';
      const nr = node.getBoundingClientRect(), h = pop.offsetHeight + 6, above = nr.top - 140, below = window.innerHeight - nr.bottom;
      const up = h <= above || (h > below && above >= below);
      pop.style.bottom = up ? '100%' : 'auto'; pop.style.top = up ? 'auto' : '100%'; pop.style.marginBottom = up ? '6px' : '0'; pop.style.marginTop = up ? '0' : '6px'; });
    node.addEventListener('mouseleave', () => { pop.style.display = 'none'; });
    node.append(pop);
    return node;
  };
  const ICON = {
    spend: '<rect x="2" y="6" width="20" height="13" rx="2"/><circle cx="12" cy="12.5" r="3"/><path d="M2 10h2M20 10h2M2 15h2M20 15h2"/>',
    revenue: '<path d="M12 2v20M17 6.5a4 4 0 0 0-4-2.5H11a3.5 3.5 0 0 0 0 7h2a3.5 3.5 0 0 1 0 7h-2a4 4 0 0 1-4-2.5"/>',
    sales: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    leads: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
    ret: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
    cac: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5h3.5a1.75 1.75 0 0 1 0 3.5h-2a1.75 1.75 0 0 0 0 3.5H15"/>',
    cpl: '<path d="M20 6H4l8 9z"/><path d="M12 15v6"/>',
    close: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    avg: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
    fcac: '<path d="M4 20h16M6 20V9l6-5 6 5v11"/><path d="M10 20v-5h4v5"/>',
    ltv: '<path d="M3 20h18"/><path d="M4 16c3-9 6-12 9-12 2 0 4 2 7 8"/><path d="M14 4h6v6"/>',
  };
  const icon = (k) => { const w = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); w.setAttribute('viewBox', '0 0 24 24'); w.setAttribute('fill', 'none'); w.setAttribute('stroke', 'currentColor'); w.setAttribute('stroke-width', '1.8'); w.setAttribute('stroke-linecap', 'round'); w.setAttribute('stroke-linejoin', 'round'); w.style.cssText = 'width:18px;height:18px;flex:none;color:var(--text-subtle)'; w.innerHTML = ICON[k] || ''; return w; };
  const tile = (o) => {
    const a = o.get(cur), vals = series(o.get);
    const delta = (D) => { const b = D ? o.get(D) : null; const dv = a != null && b != null && isFinite(a) && isFinite(b) && b !== 0 ? (a - b) / Math.abs(b) : null; return { b, dv, col: dv == null || o.upGood == null ? 'var(--text-muted)' : (dv >= 0) === o.upGood ? '#5F6C5B' : '#DC2626' }; };
    // Both changes sit in a two-cell footer (per Isaac, Dec 17 2026, option C): vs the month before and vs the same month a year ago,
    // each with the old figure. A range (YTD / full year) has no month-over-month, so its footer is one cell: vs last year's stretch.
    // The old figure in the footer is shortened (52.7k, 1.1m) so it never gets cut off (per Isaac, Dec 18 2026); the full figure stays in the hover title.
    const short = (v) => { const f = o.fmt(v), m = /^(-?\$?)([\d,]+)(\.\d+)?$/.exec(String(f)); if (!m) return f; const x = Math.abs(Number(String(m[2] + (m[3] || '')).replace(/,/g, ''))); if (!isFinite(x) || x < 1000) return f; return m[1] + (x >= 1e6 ? (x / 1e6).toFixed(1) + 'm' : (x / 1e3).toFixed(1) + 'k'); };
    const cell = (tag, D, st) => { const d = delta(D); return el('div', { class: 'min-w-0', style: Object.assign({ padding: '7px 12px 7px 0' }, st || {}) },
      el('div', { class: 'whitespace-nowrap truncate', style: { color: 'var(--text-subtle)', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '.05em' }, title: tag + (d.b == null || !isFinite(d.b) ? ' \u00b7 no data' : ' \u00b7 ' + o.fmt(d.b)) }, 'vs ' + tag + (d.b != null && isFinite(d.b) ? ' \u00b7 ' + short(d.b) : '')),
      el('div', { class: 'font-bold tabular-nums', style: { color: d.col, fontSize: '12px', fontFamily: 'ui-monospace, monospace' } }, d.dv == null ? '\u2014' : (d.dv >= 0 ? '\u2191 +' : '\u2193 ') + (d.dv * 100).toFixed(1) + '%')); };
    const foot = el('div', { 'data-tile-foot': '1', style: { display: 'grid', gridTemplateColumns: RNG ? '1fr' : '1fr 1fr', borderTop: '1px solid var(--border)', margin: 'auto 0 -16px' } },
      ...(RNG ? [cell(_rngLbl, prev)] : [cell(_lblOf(pm), prevM), cell(_lblOf(pmY), prev, { borderLeft: '1px solid var(--border)', padding: '7px 0 7px 14px' })]));
    return el('div', { class: 'card p-4 flex flex-col gap-2' + (o.onClick ? ' cursor-pointer' : ''), onclick: o.onClick || null },   /* every tile carries the card's own charcoal bar now, not a colour per group (per Isaac, Dec 11 2026: one look across the app) */   // no title on the card itself — the browser tooltip sat on top of the sparkline table (per Isaac, Nov 16); the ⓘ carries the tip
      el('div', { class: 'flex items-center justify-between gap-2' },
        el('div', { class: 'text-[12px] font-semibold', style: { color: 'var(--text-muted)' } }, o.label, o.tip ? el('span', { class: 'ml-1 text-[10px]', style: { color: 'var(--text-subtle)' }, title: o.tip }, 'ⓘ') : null),
        el('div', { class: 'flex items-center gap-2 shrink-0' }, icon(o.icon))),
      el('div', { class: 'leading-none font-black tabular-nums', style: { fontFamily: 'ui-monospace, monospace', fontSize: '28px' } }, a == null || !isFinite(a) ? '\u2014' : o.fmt(a),
        // * = a cost input isn't in for this month yet (per Isaac, Nov 16), so the number will move when it is.
        o.star ? el('span', { class: 'ml-1', style: { color: '#A9441F', fontSize: '18px', verticalAlign: 'top' }, title: o.star }, '*') : null),
      sparkPop(o, el('div', {}, spark(vals, o.color || 'var(--accent)'))),
      o.note ? el('div', { class: 'text-[10px] truncate', style: { color: 'var(--text-subtle)' }, title: o.note }, o.note) : null,
      foot);
  };
  // (The old Key metrics bar and Sources line are gone — folded into the header, per Isaac Nov 16.)
  const TEAL = '#2F7F86', EMBER = '#DF643A', INK = 'var(--text)';
  // Two rows of five, full width (per Isaac, Nov 11): what came in, then what it cost.
  // Every grid metric is a tile (per Isaac, Nov 16); click a tile for its drill-down — by office and by channel for
  // the month, each row opening the full cell pop-up. The CAC star / notes stay.
  const drill = (k) => () => mklMetricPop(k, cur, ym, _cap);
  // Share of total spend / of CAC % (per Isaac, Nov 16): on the three cost tiles, what slice of total spend this is
  // and how many points of CAC % it accounts for (its dollars ÷ new revenue).
  const _totSpend = (cur.hasSpend ? cur.spend : 0) + cur.labor;
  const shareNote = (v) => !v || !_totSpend ? '' : Math.round(v / _totSpend * 100) + '% of total spend' + (cur.cv ? ' · ' + (v / cur.cv * 100).toFixed(1) + ' pts of CAC %' : '');
  const TILE_DEFS = [
    ['spend', tile({ label: 'Marketing spend', icon: 'spend', get: spendOf, fmt: _mklUsd, upGood: null, color: INK, tip: 'QuickBooks marketing charges, allocated on the Spend tab', note: [shareNote(cur.hasSpend ? cur.spend : 0), spendNote].filter(Boolean).join(' · '), onClick: drill('spend') })],
    ['cv', tile({ label: 'New revenue', icon: 'revenue', get: cvOf, fmt: _mklUsd, upGood: true, color: EMBER, tip: 'FieldRoutes: Office Staff new sales sold this month with the initial pending or serviced (the leaderboard rule); renewals and upsells out — contract value at sale', note: cur.s + ' new sale' + (cur.s === 1 ? '' : 's') + ' · Office Staff', onClick: drill('cv') })],
    ['s', tile({ label: 'New sales', icon: 'sales', get: salesOf, fmt: _mklNum, upGood: true, color: EMBER, tip: 'New sales with the initial pending or serviced in FieldRoutes — a bare card with no appointment is not a sale', onClick: drill('s') })],
    ['avg', tile({ label: 'Weighted ACV', icon: 'avg', get: avgC, fmt: _mklUsd, upGood: true, color: EMBER, tip: 'New revenue ÷ new sales — contract value at sale, no add-ons or upsells', onClick: drill('avg') })],
    ['leads', tile({ label: 'Leads', icon: 'leads', get: leadsOf, fmt: _mklNum, upGood: true, color: TEAL, tip: 'GoHighLevel opportunities, one per person per 30 days', note: cur.hasLeads ? '' : 'GoHighLevel not loaded', onClick: drill('leads') })],
    ['ret', tile({ label: 'ROAS', icon: 'ret', get: ret, fmt: _mklX, upGood: true, color: TEAL, tip: 'New revenue ÷ marketing spend', onClick: drill('ret') })],
    ['mcac', tile({ label: 'Marketing CAC', icon: 'cac', get: cac, fmt: _mklUsd, upGood: false, color: INK, tip: 'Marketing spend ÷ new sales (initial pending or serviced)', onClick: drill('mcac') })],
    ['cac', tile({ label: 'Cost per job', icon: 'fcac', get: fcac, fmt: _mklUsd, upGood: false, color: INK, tip: '(Marketing spend + wages + incentives) ÷ new sales (initial pending or serviced)',
      star: !cur.hasSpend ? '' : !cur.wages && !cur.incentives ? '* wages and incentives not entered for ' + _mklLblS(ym) + ' yet — marketing spend only' : !cur.wages ? '* wages not entered for ' + _mklLblS(ym) + ' yet' : !cur.incentives ? '* incentives not entered for ' + _mklLblS(ym) + ' yet' : '',
      note: !cur.hasSpend ? 'waiting on QuickBooks spend' : (!cur.wages && !cur.incentives ? '* wages & incentives not in yet' : !cur.wages ? '* wages not in yet' : !cur.incentives ? '* incentives not in yet' : _mklUsd(cur.wages) + ' wages · ' + _mklUsd(cur.incentives) + ' incentives'), onClick: drill('cac') })],
    ['cpl', tile({ label: 'CPL', icon: 'cpl', get: cpl, fmt: _mklUsd, upGood: false, color: TEAL, tip: 'Marketing spend ÷ leads', onClick: drill('cpl') })],
    ['close', tile({ label: 'Close rate', icon: 'close', get: close, fmt: _mklPct, upGood: true, color: TEAL, tip: 'Plaibook — the Inside Sales department\u2019s sold ÷ qualified for the month', note: closeNote, onClick: drill('close') })],
    ['wages', tile({ label: 'Wages', icon: 'fcac', get: (D) => D.hasLabor || D.wages ? D.wages : null, fmt: _mklUsd, upGood: null, color: INK, tip: 'Spend tab → Wages (Inside Sales), spread to offices by share of the month’s new revenue', note: cur.wages ? shareNote(cur.wages) : 'enter on the Spend tab', onClick: drill('wages') })],
    ['inc', tile({ label: 'Incentives', icon: 'avg', get: (D) => D.hasLabor || D.incentives ? D.incentives : null, fmt: _mklUsd, upGood: null, color: INK, tip: 'Spend tab → Incentives, spread to offices by share of the month’s new revenue', note: cur.incentives ? shareNote(cur.incentives) : 'enter on the Spend tab', onClick: drill('inc') })],
    ['tot', tile({ label: 'Total spend', icon: 'spend', get: (D) => D.hasSpend ? D.spend + D.labor : null, fmt: _mklUsd, upGood: null, color: INK, tip: 'Marketing spend + wages + incentives', note: !cur.hasSpend ? 'waiting on QuickBooks spend' : cur.cv && _totSpend ? (_totSpend / cur.cv * 100).toFixed(1) + '% of new revenue = CAC %' : '', onClick: drill('tot') })],
    ['cacp', tile({ label: 'CAC %', icon: 'cac', get: (D) => D.cv && D.hasSpend ? (D.spend + D.labor) / D.cv : null, fmt: _mklPct, upGood: false, color: INK, tip: 'Total spend ÷ new revenue', onClick: drill('cacp') })],
    // LTV / CAC replaced Revenue per lead (per Isaac, Nov 18): lifetime value of an Inside Sales customer (marketing-ltv.js)
    // over the month's cost per job. Its drill is its own pop-up, not the office × channel grid.
    ['rpl', tile({ label: 'Revenue per lead', icon: 'leads', get: (D) => D.hasLeads && D.leads ? D.cv / D.leads : null, fmt: _mklUsd, upGood: true, color: TEAL, tip: 'New revenue ÷ leads — what a lead is worth before any cost; next to CPL it is the lead margin', onClick: drill('rpl') })]   // back from LTV / CAC (per Isaac, Nov 19 — LTV / CAC has its own section below)
  ];
  // Owner-only ordering (per Isaac, Nov 16): the Admin – Owner drags tiles into place; the order is saved in the
  // shared marketing config and is what every other admin sees. New tiles append at the end.
  const _m = _mktgStore(); const saved = Array.isArray(_m.tileOrder) ? _m.tileOrder : [];
  const order = [...saved.map(k => k === 'ltv' ? 'rpl' : k).filter(k => TILE_DEFS.some(d => d[0] === k)), ...TILE_DEFS.map(d => d[0]).filter(k => !saved.includes(k) && !(k === 'rpl' && saved.includes('ltv')))];   // 'ltv' went back to 'rpl' (Nov 19) — a saved order keeps its slot
  const owner = typeof isOwnerUser === 'function' && isOwnerUser();
  const tiles = el('div', { class: 'grid gap-3 mkl-tiles' });
  let dragKey = null;
  for (const k of order) {
    const node = TILE_DEFS.find(d => d[0] === k)[1];
    node.dataset.tile = k;
    if (owner) {
      node.draggable = true; node.style.cursor = 'grab';
      node.addEventListener('dragstart', (e) => { dragKey = k; node.style.opacity = '.5'; try { e.dataTransfer.setData('text/plain', k); e.dataTransfer.effectAllowed = 'move'; } catch (x) { /* ok */ } });
      node.addEventListener('dragend', () => { node.style.opacity = '1'; dragKey = null; });
      node.addEventListener('dragover', (e) => { if (dragKey && dragKey !== k) { e.preventDefault(); node.style.outline = '2px dashed var(--accent)'; } });
      node.addEventListener('dragleave', () => { node.style.outline = ''; });
      node.addEventListener('drop', (e) => { e.preventDefault(); node.style.outline = ''; if (!dragKey || dragKey === k) return;
        const next = order.filter(x => x !== dragKey); next.splice(next.indexOf(k), 0, dragKey);
        _m.tileOrder = next; _mktgSave(); mountApp(); });
    }
    tiles.append(node);
  }

  // ── Tables: by branch, by channel — the same seven columns. ──
  const th = (t, r, extra) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold ' + (r ? 'text-right' : 'text-left'), style: Object.assign({ color: 'var(--text-muted)', background: 'var(--card-2)', whiteSpace: 'nowrap' }, extra || {}) }, t);
  const td = (t, st, r) => el('td', { class: 'px-3 py-1.5 tabular-nums whitespace-nowrap ' + (r ? 'text-right' : ''), style: Object.assign({ fontFamily: 'ui-monospace, monospace' }, st || {}) }, t);
  const row = (name, c, bold, note) => { const _cac = c.s && c.spend ? c.spend / c.s : null, _ret = c.spend ? c.cv / c.spend : null, _cpl = c.leads && c.spend ? c.spend / c.leads : null, _close = c.leads ? c.s / c.leads : null, _lab = c.labor || 0, _fcac = c.s && (c.spend || _lab) ? (c.spend + _lab) / c.s : null;
    return el('tr', { class: 'border-t', style: Object.assign({ borderColor: 'var(--border)' }, bold ? { background: 'var(--card-2)', borderTop: '2px solid var(--text)' } : {}) },
      el('td', { class: 'px-3 py-1.5 whitespace-nowrap', style: { fontWeight: bold ? '800' : '700', fontFamily: 'inherit' } }, name, note ? el('span', { class: 'text-[10px] ml-2 font-normal', style: { color: '#A9441F' } }, note) : null),
      td(c.spend ? _mklUsd(c.spend) : '—', c.spend ? null : muted, true), td(c.leads ? _mklNum(c.leads) : '—', c.leads ? null : muted, true), td(c.s ? _mklNum(c.s) : '—', c.s ? null : muted, true), td(c.cv ? _mklUsd(c.cv) : '—', c.cv ? null : muted, true),
      td(_mklPct(_close), _close == null ? muted : null, true), td(_mklUsd(_cpl), _cpl == null ? muted : null, true), td(_mklUsd(_cac), _cac == null ? muted : null, true),
      ...(showLabor ? [td(_lab ? _mklUsd(_lab) : '—', _lab ? null : muted, true), td(_mklUsd(_fcac), _fcac == null ? muted : null, true)] : []),
      td(_mklX(_ret), _ret == null ? muted : { fontWeight: '700', color: _ret >= 1 ? '#3E5A3A' : '#DC2626' }, true)); };
  let showLabor = false;   // set per table: the branch table shows wages + fully-loaded CAC when any are entered
  const head = () => el('tr', {}, th('', false, { background: 'var(--card-2)' }), th('Spend', true), th('Leads', true), th('New sales', true), th('New revenue', true), th('Lead → Serviced', true), th('Cost / lead', true), th('Marketing CAC', true), ...(showLabor ? [th('Wages', true), th('CAC', true)] : []), th('Return', true));
  const sumOf = (o, keys) => keys.reduce((t, k) => { const c = o[k]; t.spend += c.spend; t.leads += c.leads; t.s += c.s; t.cv += c.cv; t.labor += c.labor || 0; return t; }, { spend: 0, leads: 0, s: 0, cv: 0, labor: 0 });
  const table = (title, sub, o, extraRows, noteOf, withLabor) => {
    showLabor = !!withLabor && Object.values(o).some(c => c.labor);
    const keys = Object.keys(o).filter(k => (o[k].spend || o[k].leads || o[k].s || o[k].labor) && (o !== cur.ch || typeof mktgChannelShown !== 'function' || /^(Unmapped GHL source|Unspecified)$/.test(k) || (mktgChannelShown(k) && !(typeof mktgChannelHidden === 'function' && mktgChannelHidden(k)))))
      // Channels read A→Z (per Isaac, Nov 24); offices keep the biggest-spend-first order.
      .sort((a, b) => o === cur.ch ? a.toLowerCase().localeCompare(b.toLowerCase()) : ((o[b].spend - o[a].spend) || (o[b].cv - o[a].cv) || (o[b].leads - o[a].leads)));
    const tot = sumOf(o, keys);
    return el('div', { class: 'card overflow-hidden' },
      el('div', { class: 'px-5 py-3' }, el('h3', { class: 'card-h' }, title), el('div', { class: 'text-[11px] mt-0.5', style: muted }, sub)),
      el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, head()),
        el('tbody', {}, ...keys.map(k => row(k, o[k], false, noteOf ? noteOf(k, o[k]) : null)), ...(extraRows || []), keys.length ? row('Total', tot, true) : null))),
      !keys.length ? el('div', { class: 'px-5 py-4 text-sm text-center', style: muted }, 'Nothing for ' + _mklLbl(ym) + ' yet.') : null);
  };
  // Branch: spend placed on the Spend tab; waiting vendors are out of this split until their report lands.
  const brTable = table('By branch · ' + _mklLblS(ym), 'Spend as allocated on the Spend tab' + (cur.spendWaiting > 0 ? ' — ' + _mklUsd(cur.spendWaiting) + ' of vendor spend is not in any branch yet (waiting on reports), so branch CAC runs low until it lands' : '') + '. Leads by the lead’s ZIP; new sales by the account’s office.' + (cur.hasLabor ? ' Wages & incentives from the Spend tab; CAC · loaded = (spend + wages) ÷ new sales.' : ''), cur.br, null, null, true);
  const chTable = table('By channel · ' + _mklLblS(ym), 'Spend by vendor from QuickBooks; leads by GoHighLevel source; new sales by the FieldRoutes source on the account (last touch). Close rate = new sales ÷ leads, so a channel whose GHL label and FieldRoutes source don\u2019t line up will read high or low — map them the same in Configurations.', cur.ch, null,
    (k, c) => c.waiting > 0 ? 'waiting on its report — not in branches yet' : k === 'Unmapped GHL source' ? 'map these in Configurations → GoHighLevel sources' : k === 'Unspecified' ? 'no source on the account — fix in FieldRoutes' : (c.s && !c.leads) ? 'sales but no leads — no GoHighLevel label maps here (Configurations → sources)' : (c.leads && !c.s && !c.spend) ? 'leads but no sales — no FieldRoutes source maps here' : null);

  // ── Chart: spend vs new revenue, last 12 months. ──
  // The chart follows the grid's year (per Isaac, Nov 16): Jan–Dec of the year shown; months after the picked one are
  // left empty rather than drawn as $0.
  const _gy = Number(ym.slice(0, 4));
  const S = (() => { const out = []; for (let i = 0; i < 12; i++) { const m = _gy + '-' + String(i + 1).padStart(2, '0'); if (m > ym) { out.push({ ym: m, spend: null, cv: null, s: 0 }); continue; } const D = mklMonth(m); out.push({ ym: m, spend: D.hasSpend ? D.spend : null, cv: D.hasSubs ? D.cv : null, s: D.s }); } return out; })(), idC = 'mklTrend';
  setTimeout(() => {
    if (typeof Chart === 'undefined') return; const c = document.getElementById(idC); if (!c) return;
    const reg = typeof _chartInstances !== 'undefined' ? _chartInstances : (window._mklCharts = window._mklCharts || {});
    if (reg[idC]) { reg[idC].destroy(); delete reg[idC]; }
    const ink = state.theme === 'dark' ? '#E6E6DC' : '#323230', txt = state.theme === 'dark' ? '#C9C9BE' : '#555', grid = state.theme === 'dark' ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)';
    reg[idC] = new Chart(c.getContext('2d'), { data: { labels: S.map(x => _mklLblS(x.ym)), datasets: [
        { type: 'bar', label: 'Marketing spend (QuickBooks)', data: S.map(x => x.spend), backgroundColor: ink, borderRadius: 2, order: 2 },
        { type: 'line', label: 'New revenue (FieldRoutes)', data: S.map(x => x.cv), borderColor: '#DF643A', backgroundColor: '#DF643A', borderWidth: 2.4, pointRadius: 3, tension: 0.3, spanGaps: true, order: 1 }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', labels: { color: txt, boxWidth: 10, font: { size: 10 } } }, tooltip: { callbacks: { label: (x) => ' ' + x.dataset.label + ': ' + (x.parsed.y == null ? '—' : fmt.usd0(x.parsed.y)), afterBody: (items) => { const x = S[items[0].dataIndex]; return x && x.spend && x.cv != null ? ['Return ' + (x.cv / x.spend).toFixed(2) + 'x · CAC ' + (x.s ? fmt.usd0(x.spend / x.s) : '—')] : []; } } } },
        scales: { x: { grid: { display: false }, ticks: { color: txt, font: { size: 10 }, maxRotation: 0 } }, y: { beginAtZero: true, grid: { color: grid }, ticks: { color: txt, font: { size: 10 }, callback: (v) => fmt.usd0(v) } } } } });
  }, 40);
  const chart = el('div', { class: 'card overflow-hidden' },
    el('div', { class: 'px-5 py-3' }, el('h3', { class: 'card-h', title: 'Bars are QuickBooks marketing spend by charge month; the line is Office Staff new-sale contract value by sale month. A month with no QuickBooks lines shows no bar, not $0.' }, 'Spend vs new revenue · ' + _gy)),
    el('div', { class: 'p-3', style: { height: '190px' } }, el('canvas', { id: idC })));

  // One header (per Isaac, Nov 16): title + compare note on the left; Previous month / Last year beside the month
  // picker on the right. The Sources line and the Key metrics bar are folded in here.
  const ownerHint = (typeof isOwnerUser === 'function' && isOwnerUser()) ? el('span', { class: 'text-[11px]', style: muted }, 'Drag tiles to reorder', Array.isArray(_mktgStore().tileOrder) && _mktgStore().tileOrder.length ? el('button', { class: 'ml-2 font-semibold underline', style: { color: 'var(--accent)' }, onclick: () => { delete _mktgStore().tileOrder; _mktgSave(); mountApp(); } }, 'Reset') : null) : null;
  const srcTip = 'Sources · QuickBooks marketing' + (P && P.pulledAt ? ' ' + _mklAgo(P.pulledAt) : cur.hasSpend ? '' : ' (no lines for ' + _mklLblS(ym) + ')') + ' · FieldRoutes new sales' + (state.reportingSubscriptions ? '' : ' (loading)') + ' · GoHighLevel leads' + (G && G.at ? ' ' + _mklAgo(G.at) : ' (loading)');
  // Header controls ride on the Marketing sub-tab bar (per Isaac, Nov 16) — see mklHeaderControls(); no header card here.
  void ownerHint; void monthSel; void srcTip;
  // ── The one grid (per Isaac, Nov 16): rows = offices (or channels), Jan–Dec + YTD, one metric at a time — the
  // old Marketing P&L table with every metric in its dropdown. Replaces the two single-month tables and the P&L tab.
  // One card, two tables (per Isaac, Nov 25): by office and channel, or by month — a switch in the header swaps them.
  // Only the one showing is built.
  const _tblView = state._mkxTblView === 'month' ? 'month' : state._mkxTblView === 'oc' ? 'oc' : 'sum';   // All measures (the old Channel metrics) opens first
  const grid = null;   // Office metrics (and its Office × channel / Trend views) moved to the Media Plan's Channel metrics card (Dec 17)
  void brTable; void chTable;
  // Channels × offices grid + traffic by hour (marketing-dash.js) sit between the tiles and the year grid (per Isaac, Nov 18).
  // Time to close, Traffic by hour and Calls by day and hour are off the Dashboard (per Isaac, Dec 1 — being built
  // inside GoHighLevel instead). mklTimeToCloseCard, mktgDashBlocks and mkxHeatCard stay in the code, not built.
  const dash = [], ttc = null;
  // Lead → opportunity monitor moved to the Auditing tab (per Isaac, Nov 23).
  // Nov 24 (per Isaac): funnel by channel, channel payback and the morning brief button (marketing-extras.js).
  const _safe = (name, fn) => { try { return fn(); } catch (e) { console.warn('[marketing] ' + name, e); return null; } };
  // (Funnel by channel became Channel metrics, and Channel payback is off for now — per Isaac, Nov 25. mkxFunnelCard / mkxPaybackCard are kept, not built.)
  // Channel metrics is folded into the table card as "All measures" (per Isaac, Dec 1) — one card, a dropdown to switch.
  const provPulse = null;
  const summary = null;
  // Office × channel (per Isaac, Nov 25) — the first table on the page; it replaced the Channels × offices grid lower down.
  const officeChannel = null;
  const tables = null;
  // Payback and lifetime value against CAC, by channel or office (back per Isaac, Nov 25 — the join between this tab and Retention).
  // Off again (per Isaac, Nov 30 — "get rid of payback and lifetime value table on marketing"). mkxPaybackCard is kept, not built.
  const payback = null;
  // Leads (Pest AI) arrive before the FieldRoutes snapshot does, and for that stretch every sales tile read "—" as if
  // there were no sales (per Isaac, Nov 25). Say what is happening instead.
  const subsWait = !(state.reportingSubscriptions || []).length ? el('div', { class: 'card px-4 py-2 text-[12px] flex items-center gap-2', style: { color: 'var(--text-muted)' } },
    el('span', { class: 'spinner', style: { width: '14px', height: '14px' } }), 'Sales are still loading from FieldRoutes. New sales, revenue, CAC and close rate fill in when it arrives (usually under a minute).') : null;
  const subsOld = !subsWait && typeof reportingSubsStale === 'function' && reportingSubsStale() ? el('div', { class: 'card px-4 py-2 text-[12px] flex items-center gap-2', style: { color: 'var(--text-muted)' } },
    el('span', { class: 'spinner', style: { width: '14px', height: '14px' } }), 'Sales numbers are from the previous sync. The newest sync is loading and will replace them.') : null;
  // Channel metrics leads, straight under the tiles, and the office-by-channel grid sits beneath it as the drill-down
  // (per Isaac, Dec 1 — the two tables answer the same question, so the simpler one comes first).
  return el('div', { class: 'flex flex-col gap-4' }, (typeof mkwNewsBar === 'function' ? _safe('newsBar', () => mkwNewsBar()) : null), (typeof mkpPacingCard === 'function' ? _safe('pacing', () => mkpPacingCard()) : null), (typeof mkxMetaTestCard === 'function' ? _safe('metaTest', () => mkxMetaTestCard()) : null) /* Gravitate vs ROR test (per Isaac, Dec 23 2026) */, subsWait, subsOld, tiles, _safe('leadFunnel', () => mklLeadFunnelCard(ym, RNG, cur)) /* Lead funnel (per Isaac, Dec 29 2026) */, provPulse, tables, (typeof mktgLeadFlowCard === 'function' ? _safe('leadFlow', () => mktgLeadFlowCard(ym, RNG, cur)) : null), payback, chart, ttc, ...dash);   // LTV / CAC section off for now (per Isaac, Nov 24) — mklLtvSection still built, just not shown   // tiles first, Spend vs new revenue under them (per Isaac, Nov 19); the header card is gone — its controls sit on the sub-tab bar (per Isaac, Nov 16)
}
// ── Lead funnel (per Isaac, Dec 29 2026: "one thing i really need to have a pulse on ... is leads, then qualified leads, then
// booked leads by channel and by market"). One table, By channel or By market, a row opens into the other one.
//   Leads     = GoHighLevel opportunities in the period (mkpAllLeads, the Dashboard's Leads): last-touch channel, the lead's market.
//   Qualified = of those leads, the ones Plaibook counts qualified (its Qualified definition, or booked) for the month the lead
//               arrived, matched by phone (app_settings.plaibook_calls.qual, written hourly). Plaibook holds six months; an older
//               month reads "—". A lead with no phone can't match, so it is never counted qualified.
//   Booked    = FieldRoutes new sales in the period (the Dashboard's New sales: Office Staff, initial pending or serviced, renewals
//               and upsells out), on the sale's last-touch channel and office. Sold in the period, so not only these leads.
// Rates: Qualified % = qualified ÷ leads; Booked % = booked ÷ qualified.
function mklLeadFunnelCard(ym, RNG, cur) {
  const AL = typeof mkpAllLeads === 'function' ? mkpAllLeads() : null;
  if (!AL || !cur || !cur.x) return null;
  const PB = typeof _plaibookCallsStore === 'function' ? _plaibookCallsStore() : null, Q = (PB && PB.qual) || {};
  const months = RNG ? Array.from({ length: RNG.last + 1 }, (_, i) => RNG.year + '-' + String(i + 1).padStart(2, '0')) : [ym];
  const capDay = RNG && RNG.cap ? RNG.cap : 0, lastYm = months[months.length - 1];
  const qSet = {}; for (const m of months) if (Q[m] && Array.isArray(Q[m].p)) qSet[m] = new Set(Q[m].p);
  const qAll = months.every(m => qSet[m]), qAny = months.some(m => qSet[m]);
  const chOf = (l) => l.prov === 'Unmapped' ? 'Unmapped GHL source' : (l.prov || 'Unknown'), mkOf = (l) => l.market || 'No branch';
  const shown = (c) => typeof _mkxShown !== 'function' || _mkxShown(c);
  const X = {};   // market -> channel -> { l, q, b }
  const at = (m, c) => { const o = X[m] || (X[m] = {}); return o[c] || (o[c] = { l: 0, q: 0, b: 0 }); };
  for (const l of AL.leads) {
    const lm = String(l.d || '').slice(0, 7); if (!months.includes(lm)) continue;
    if (capDay && lm === lastYm && Number(String(l.d).slice(8, 10)) > capDay) continue;
    const c = chOf(l); if (!shown(c)) continue;
    const z = at(mkOf(l), c); z.l++;
    const p = String(l.p || '').replace(/\D/g, '').slice(-10);
    if (p.length === 10 && qSet[lm] && qSet[lm].has(p)) z.q++;
  }
  for (const m in cur.x) for (const c in cur.x[m]) { const s = cur.x[m][c].s || 0; if (s && shown(c)) at(m, c).b += s; }
  const by = state._mklLfnBy === 'mk' ? 'mk' : 'ch';
  const add = (a, z) => { a.l += z.l; a.q += z.q; a.b += z.b; return a; }, Z = () => ({ l: 0, q: 0, b: 0 });
  const groups = new Map();   // key -> { tot, kids: Map }
  for (const m in X) for (const c in X[m]) { const [k, kid] = by === 'ch' ? [c, m] : [m, c];
    const g = groups.get(k) || groups.set(k, { tot: Z(), kids: new Map() }).get(k); add(g.tot, X[m][c]); g.kids.set(kid, add(g.kids.get(kid) || Z(), X[m][c])); }
  const rows = [...groups.entries()].filter(([, g]) => g.tot.l || g.tot.b).sort((a, b) => b[1].tot.l - a[1].tot.l || b[1].tot.b - a[1].tot.b || a[0].localeCompare(b[0]));
  if (!rows.length) return null;
  const T = rows.reduce((a, [, g]) => add(a, g.tot), Z());
  const muted = { color: 'var(--text-muted)' }, int = (v) => fmt.int(v), qTxt = (v) => qAny ? int(v) : '\u2014';
  const pc = (a, b) => b > 0 ? (a / b * 100).toFixed(1) + '%' : '\u2014';
  const nm = (k) => k === 'No branch' ? 'No market' : k === 'Unmapped GHL source' ? 'Unmapped Pest AI source' : k;
  const open = state._mklLfnOpen || (state._mklLfnOpen = new Set());
  const th = (t, tip, left) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (left ? 'text-left' : 'text-right'), title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (v, st, left) => el('td', { class: 'px-3 py-1.5 tabular-nums whitespace-nowrap ' + (left ? 'text-left' : 'text-right'), style: st || {} }, v);
  const line = (label, z, o) => { o = o || {}; const st = o.kid ? muted : o.total ? { fontWeight: '700' } : {};
    return el('tr', { class: 'border-t' + (o.click ? ' cursor-pointer' : ''), style: Object.assign({ borderColor: 'var(--border)' }, o.total ? { borderTop: '2px solid var(--text)' } : {}), onclick: o.click || null },
      td(o.kid ? el('span', { style: { paddingLeft: '18px' } }, label) : el('span', { class: 'font-semibold' }, (o.click ? (o.isOpen ? '\u25be ' : '\u25b8 ') : '') + label), st, true),
      td(int(z.l), st), td(qTxt(z.q), st), td(qAny ? pc(z.q, z.l) : '\u2014', st), td(int(z.b), st), td(qAny ? pc(z.b, z.q) : '\u2014', st)); };
  const body = [];
  for (const [k, g] of rows) { const isOpen = open.has(by + ':' + k);
    body.push(line(nm(k), g.tot, { isOpen, click: () => { const id = by + ':' + k; open.has(id) ? open.delete(id) : open.add(id); mountApp(); } }));
    if (isOpen) for (const [kk, z] of [...g.kids.entries()].filter(([, z]) => z.l || z.b).sort((a, b) => b[1].l - a[1].l || b[1].b - a[1].b)) body.push(line(nm(kk), z, { kid: true })); }
  body.push(line('All ' + (by === 'ch' ? 'channels' : 'markets'), T, { total: true }));
  const seg = (k, t) => el('button', { type: 'button', class: 'px-2.5 py-1 text-[11px] font-semibold', style: by === k ? { background: 'var(--text)', color: 'var(--bg)' } : { color: 'var(--text-muted)' }, onclick: () => { state._mklLfnBy = k; mountApp(); } }, t);
  const label = RNG ? (RNG.label || String(RNG.year)) : (typeof _mklLblS === 'function' ? _mklLblS(ym) : ym);
  const note = !qAny ? 'Plaibook\u2019s qualified leads are not in for this period yet (it holds the last six months, refreshed hourly).'
    : !qAll ? 'Plaibook holds the last six months: months before that count no qualified leads, so Qualified reads low for this range.' : null;
  return el('div', { class: 'card', 'data-arrange-id': 'mkl-lead-funnel' },
    el('div', { class: 'px-4 py-3 flex items-center gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, 'Lead funnel \u00b7 ' + label), el('span', { class: 'flex-1' }),
      el('div', { class: 'inline-flex border rounded', style: { borderColor: 'var(--border)' } }, seg('ch', 'By channel'), seg('mk', 'By market'))),
    el('div', { class: 'px-4 pb-2 text-[11px]', style: muted }, 'Leads = Pest AI opportunities (last touch). Qualified = those leads Plaibook counts qualified, matched by phone. Booked = FieldRoutes new sales in the period. Click a row to split it by ' + (by === 'ch' ? 'market' : 'channel') + '.'),
    note ? el('div', { class: 'px-4 pb-2 text-[11px] font-semibold', style: { color: '#A9441F' } }, note) : null,
    el('div', { class: 'scroll-x', style: { overflowX: 'auto' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th(by === 'ch' ? 'Channel' : 'Market', '', true), th('Leads', 'Pest AI opportunities in the period, on their last-touch channel'),
        th('Qualified', 'Of these leads, the ones Plaibook counts qualified (its Qualified definition, or booked), matched by phone'), th('Qualified %', 'Qualified \u00f7 leads'),
        th('Booked', 'FieldRoutes new sales in the period: Office Staff, initial pending or serviced, renewals and upsells out'), th('Booked %', 'Booked \u00f7 qualified'))),
      el('tbody', {}, ...body))));
}

// The month's new sales behind the New revenue tile (same rows the table counts).
function mklOpenSales(D, title) {
  if (typeof openReportingDrillModal !== 'function') return;
  openReportingDrillModal({ chartTitle: title, sliceLabel: D.s + ' new sale' + (D.s === 1 ? '' : 's') + ' · ' + fmt.usd0(D.cv) + ' contracted', rows: D.sales, formatValue: fmt.usd0 });
}


// ── Time to close by channel (per Isaac, Nov 19 — "see WHEN a lead comes through as well as WHEN it closes, just
// from the time stamps … average time to close by channel"). Each new sale in the period is already matched to the
// latest GoHighLevel lead on its phone / email (mklMonth → r._mklLead, up to 180 days back). Lead time = the
// opportunity's stamp (UTC); close time = FieldRoutes' sold_at (company clock, UTC−7). Channel = the lead's (last
// touch). A lead stamped after the sale (made by the sync, not by marketing) isn't timed.
function mklTimeToCloseCard(D, lbl) {
  const sales = (D && D.sales) || []; if (!sales.length) return null;
  const leadMs = (l) => { const d = l.dUtc || l.d; if (!d) return NaN; return Date.parse(d + 'T' + (/^\d{1,2}:\d{2}/.test(String(l.t || '')) ? String(l.t).padStart(5, '0').slice(0, 5) : '12:00') + ':00Z'); };
  const saleMs = (r) => { const a = String(r.sold_at || ''); if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(a)) { const w = new Date(Date.parse(a.slice(0, 10) + 'T' + a.slice(11, 19).padEnd(8, ':00').slice(0, 8) + 'Z')); return frClockToMs(w.getUTCFullYear(), w.getUTCMonth() + 1, w.getUTCDate(), w.getUTCHours(), w.getUTCMinutes(), w.getUTCSeconds()); } const d = String(r.sold_date || '').slice(0, 10); return d ? Date.parse(d + 'T19:00:00Z') : NaN; };
  const by = new Map(), det = new Map(), late = new Map(); let after = 0, noLead = 0;
  for (const r of sales) {
    const l = r._mklLead; if (!l) { noLead++; continue; }
    const ch = l.prov || 'Unknown'; if (typeof mktgChannelShown === 'function' && !mktgChannelShown(ch)) continue;
    const h = (saleMs(r) - leadMs(l)) / 3600000; if (!isFinite(h)) continue;
    if (h < 0) { after++; (late.get(ch) || late.set(ch, []).get(ch)).push({ r, l, h }); continue; }
    (by.get(ch) || by.set(ch, []).get(ch)).push(h);
    (det.get(ch) || det.set(ch, []).get(ch)).push({ r, l, h });
  }
  const all = [].concat(...by.values()); if (!all.length) return null;
  const med = (a) => { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  const dur = (h) => h == null ? '—' : h < 1 ? Math.round(h * 60) + ' min' : h < 24 ? h.toFixed(1) + ' h' : (h / 24).toFixed(1) + ' days';
  const pc = (a, f) => Math.round(a.filter(f).length / a.length * 100) + '%';
  const rows = [...by.entries()].sort((a, b) => b[1].length - a[1].length);
  // Everything left-aligned, the page's own font (per Isaac, Nov 24 — no monospace numbers, no description line).
  const th = (t, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (v, b) => el('td', { class: 'px-3 py-1.5 tabular-nums whitespace-nowrap text-left' + (b ? ' font-black' : '') }, v);
  // Drill-down (per Isaac, Nov 24 — "see the data for those leads so I can verify"): every timed sale behind a row,
  // with the Pest AI lead it was matched to and both time stamps on the company clock (Mountain, UTC−7), plus the
  // sales left out because their lead is stamped after the sale.
  const mt = (ms) => { if (!isFinite(ms)) return ''; try { return new Date(ms).toLocaleString('sv-SE', { timeZone: 'America/Denver' }).slice(0, 16); } catch (e) { return new Date(ms - 7 * 3600000).toISOString().slice(0, 16).replace('T', ' '); } };   // real Mountain time, daylight saving included
  const openRows = (title, list, lateList) => {
    const overlay = el('div', { class: 'modal-overlay' });
    const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (ev) => { if (ev.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey); overlay.addEventListener('click', (ev) => { if (ev.target === overlay) close(); });
    const data = list.slice().sort((a, b) => b.h - a.h).concat(lateList || []);
    const nm = (r) => [String(r.first_name || '').trim(), String(r.last_name || '').trim()].filter(Boolean).join(' ');
    const cols = [
      ['Customer', d => (nm(d.r) ? nm(d.r) + ' ' : '') + (d.r.customer_id ? '#' + d.r.customer_id : '')], ['Office', d => d.r.office_name], ['Rep', d => d.r.sold_by],
      ['FieldRoutes source', d => typeof reportingSourceOf === 'function' ? reportingSourceOf(d.r) : (d.r.subscription_source || '')],
      ['Pest AI source', d => d.l.label], ['Channel', d => d.l.prov], ['Lead type', d => d.l.type], ['Lead stage', d => d.l.stage],
      ['Lead in (MT)', d => mt(leadMs(d.l))], ['Sold (MT)', d => mt(saleMs(d.r)) + (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(String(d.r.sold_at || '')) ? '' : ' (date only)')],
      ['Time to close', d => d.h < 0 ? 'not timed — lead stamped ' + dur(-d.h) + ' after the sale' : dur(d.h)]];
    const csv = () => { const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const out = [cols.map(c => c[0]).join(',')]; for (const d of data) out.push(cols.map(c => esc(c[1](d))).join(','));
      const url = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/csv' })); const a = el('a', { href: url, download: 'ridd-time-to-close-' + title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.csv' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url); };
    const hth = (t) => el('th', { class: 'px-3 py-2 text-left text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', style: { color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 } }, t);
    overlay.append(el('div', { class: 'card', style: { width: 'min(1300px, 96vw)', maxHeight: '86vh', display: 'flex', flexDirection: 'column', margin: '6vh auto 0' }, onclick: (ev) => ev.stopPropagation() },
      el('div', { class: 'flex items-center gap-3 px-5 py-3 border-b', style: { borderColor: 'var(--border)' } },
        el('div', { class: 'flex-1 min-w-0' }, el('h3', { class: 'card-h' }, 'Time to close · ' + title),
          el('div', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, fmt.int(list.length) + ' timed sale' + (list.length === 1 ? '' : 's') + ', slowest first' + ((lateList || []).length ? ' · ' + lateList.length + ' not timed (lead stamped after the sale), at the bottom' : '') + ' · each sale is matched to the latest Pest AI lead on its phone or email')),
        el('button', { class: 'rounded-lg px-2.5 py-1 text-[11px] font-bold border', style: { borderColor: 'var(--border-2)' }, onclick: csv }, '↓ Export CSV'),
        el('button', { class: 'text-2xl leading-none px-1', style: { color: 'var(--text-muted)' }, 'aria-label': 'Close', onclick: close }, '×')),
      el('div', { style: { overflow: 'auto' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, ...cols.map(c => hth(c[0])))),
        el('tbody', {}, ...data.slice(0, 2000).map(d => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)', color: d.h < 0 ? 'var(--text-muted)' : undefined } },
          ...cols.map(c => el('td', { class: 'px-3 py-1.5 whitespace-nowrap tabular-nums' + (c[0] === 'Customer' || c[0] === 'Time to close' ? ' font-semibold' : '') }, (() => { const v = c[1](d); return v == null || v === '' ? '—' : String(v); })())))))))));
    document.body.append(overlay);
  };
  const flat = (m) => [].concat(...m.values());
  const line = (k, a, tot) => el('tr', { class: 'border-t cursor-pointer', title: 'Click for the sales and leads behind this row', onclick: () => tot ? openRows('All channels · ' + lbl, flat(det), flat(late)) : openRows(k + ' · ' + lbl, det.get(k) || [], late.get(k) || []), style: tot ? { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } : { borderColor: 'var(--border)' } },
    td(k, true), td(a.length.toLocaleString(), tot, true), td(dur(a.reduce((x, y) => x + y, 0) / a.length), true, true), td(dur(med(a)), tot, true),
    td(pc(a, h => h < 24), tot, true), td(pc(a, h => h < 168), tot, true), td(pc(a, h => h >= 720), tot, true));
  return el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-ttc' },
    el('div', { class: 'px-5 py-3' }, el('h3', { class: 'card-h' }, 'Time to close · ' + lbl),
      null),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Channel'), th('Sales', 'New sales timed', 1), th('Average', 'Mean time from lead to sale', 1), th('Median', 'Half close faster, half slower — not pulled by a few slow ones', 1), th('Same day', 'Closed within 24 hours of the lead', 1), th('Within 7 days', '', 1), th('30+ days', '', 1))),
      el('tbody', {}, ...rows.map(([k, a]) => line(k, a)), line('All channels', all, true)))));
}
// ── Year grid (per Isaac, Nov 16): offices (or channels) × Jan–Dec + YTD, metric picker. ──
// Cells read mklMonth(ym).br / .ch, so every number here is the same one the tiles and the Spend tab show; ratios
// in the YTD column are recomputed from the summed dollars, never averaged.
const MKL_GRID_METRICS = [
  { k: 'cv', in: 'br ch rep',    label: 'New revenue',     fmt: (v) => fmt.usd0(v),  get: (c) => c.cv,                                              tip: 'FieldRoutes Office Staff new sales — contract value, by sold month' },
  { k: 's', in: 'br ch rep',     label: 'New sales',       fmt: (v) => fmt.int(v),   get: (c) => c.s,                                               tip: 'New sales — initial pending or serviced in FieldRoutes, the leaderboard rule (the same thing as a booking)' },
  { k: 'avg', in: 'br ch rep',   label: 'Weighted ACV',           fmt: (v) => fmt.usd0(v),  get: (c) => c.s ? c.cv / c.s : null,                           tip: 'New revenue ÷ new sales — contract value at sale, no add-ons or upsells' },
  { k: 'leads', in: 'br ch', label: 'Leads',       fmt: (v) => fmt.int(v),   get: (c) => c.leads,                                           tip: 'GoHighLevel opportunities, one per person per 30 days' },
  { k: 'close', in: 'br ch', label: 'Lead → Serviced',   fmt: (v) => (v * 100).toFixed(1) + '%', get: (c) => c.leads ? c.s / c.leads : null,     tip: 'New sales ÷ new leads' },
  { k: 'spend', in: 'br ch', label: 'Marketing spend', fmt: (v) => fmt.usd0(v),  get: (c) => c.spend,                                           tip: 'QuickBooks Advertising & Marketing, as allocated on the Spend tab' },
  { k: 'wages', in: 'br rep', label: 'Wages',           fmt: (v) => fmt.usd0(v),  get: (c) => c.wages || 0,                                      tip: 'Spend tab → Wages, spread to offices by share of the month’s new revenue' },
  { k: 'inc', in: 'br rep',   label: 'Incentives',      fmt: (v) => fmt.usd0(v),  get: (c) => c.inc || 0,                                        tip: 'Spend tab → Incentives, spread to offices by share of the month’s new revenue' },
  { k: 'tot', in: 'br',   label: 'Total spend',     fmt: (v) => fmt.usd0(v),  get: (c) => c.spend + (c.labor || 0),                          tip: 'Marketing spend + wages + incentives' },
  { k: 'cpl', in: 'br ch',   label: 'CPL',             fmt: (v) => fmt.usd0(v),  get: (c) => c.leads && c.spend ? c.spend / c.leads : null,     tip: 'Marketing spend ÷ leads' },
  { k: 'mcac', in: 'br ch',  label: 'Marketing CAC',   fmt: (v) => fmt.usd0(v),  get: (c) => c.svc && c.spend ? c.spend / c.svc : null,         tip: 'Marketing spend ÷ new sales (initial pending or serviced)' },
  { k: 'cac', in: 'br rep',   label: 'Cost per job',    fmt: (v) => fmt.usd0(v),  get: (c) => c.svc && (c.spend || c.labor) ? (c.spend + (c.labor || 0)) / c.svc : null, tip: '(Marketing spend + wages + incentives) ÷ new sales (initial pending or serviced)' },
  { k: 'cacp', in: 'br',  label: 'CAC %',           fmt: (v) => (v * 100).toFixed(0) + '%', get: (c) => c.cv ? (c.spend + (c.labor || 0)) / c.cv : null, tip: 'Total spend ÷ new revenue' },
  { k: 'ret', in: 'br ch',   label: 'ROAS',            fmt: (v) => v.toFixed(2) + 'x', get: (c) => c.spend ? c.cv / c.spend : null,             tip: 'New revenue ÷ marketing spend' },
  { k: 'rpl', in: 'br ch',   label: 'Revenue per lead', fmt: (v) => fmt.usd0(v),  get: (c) => c.leads ? c.cv / c.leads : null,                 tip: 'New revenue ÷ leads — what a lead is worth before any cost' },
];
function mklYearGrid(ym) {
  const year = Number(ym.slice(0, 4)), curMi = Number(ym.slice(5, 7)) - 1;
  const by = ['ch', 'rep'].includes(state._mklGridBy) ? state._mklGridBy : 'br';
  // Only the metrics that mean something for the view (per Isaac, Nov 19): channels carry no wages / incentives,
  // reps carry no spend or leads — so By rep keeps revenue, sales, ACV, wages, incentives and cost per job.
  const METS = MKL_GRID_METRICS.filter(x => !x.in || x.in.split(' ').includes(by));
  const M = METS.find(x => x.k === state._mklGridMetric) || METS[0];
  const months = []; for (let i = 0; i < 12; i++) months.push(mklMonth(year + '-' + String(i + 1).padStart(2, '0')));
  // Change view (per Isaac, Nov 16): No change · MoM change · YoY change — the same cells as % against the month
  // before (Jan reads against last December) or the same month a year earlier; YTD compares year to date to the
  // same stretch of last year.
  // The grid follows the change dropdown on the Metrics/Spend bar (per Isaac, Nov 16) — one control for tiles and grid.
  const chg = 'mom';   // the change dropdown is gone (per Isaac, Dec 17 2026); the grid keeps its month-over-month default
  const prevMonths = chg === 'none' ? null : (() => { const o = []; for (let i = 0; i < 12; i++) o.push(mklMonth((year - 1) + '-' + String(i + 1).padStart(2, '0'))); return o; })();
  const zero = () => ({ spend: 0, leads: 0, s: 0, svc: 0, cv: 0, labor: 0, wages: 0, inc: 0 });
  const add = (t, c) => { t.spend += c.spend || 0; t.leads += c.leads || 0; t.s += c.s || 0; t.svc += c.svc || 0; t.cv += c.cv || 0; t.labor += c.labor || 0; t.wages += c.wages || 0; t.inc += c.inc || 0; return t; };
  // Channels: Office Staff departments only (per Isaac, Nov 19 — Settings → Configurations → FieldRoutes sources). The
  // RIDD total row still adds every channel, so it matches the By office view.
  const keys = [...new Set(months.flatMap(D => Object.keys(D[by] || {})))].filter(k => !/^(Unspecified|Unmapped GHL source|No branch)$/.test(k) && (by !== 'ch' || typeof mktgChannelShown !== 'function' || (mktgChannelShown(k) && !(typeof mktgChannelHidden === 'function' && mktgChannelHidden(k)))));
  const allKeys = [...new Set(months.flatMap(D => Object.keys(D[by] || {})))].filter(k => !/^(Unspecified|Unmapped GHL source|No branch)$/.test(k));
  // Rolling 3 months (per Isaac, Dec 6 — a single month is noisy: a vendor billed in arrears or prepaid makes one month
  // jump for reasons that are not performance). Each month's cell becomes that month plus the two before it, summed,
  // so a ratio (cost per job, ROAS, CPL) is the three months' dollars over the three months' sales, not an average of
  // three ratios. January and February reach back into last year. YTD stays the plain year to date.
  const SM = state._mklGridSmooth === '3';
  const _pm3 = SM ? (prevMonths || (() => { const o = []; for (let i = 0; i < 12; i++) o.push(mklMonth((year - 1) + '-' + String(i + 1).padStart(2, '0'))); return o; })()) : null;
  const rawOf = (k, i) => (months[i][by] || {})[k] || zero();
  const cellOf = (k, i) => { if (!SM) return rawOf(k, i); const t = zero(); for (let j = 0; j < 3; j++) { const x = i - j; add(t, x >= 0 ? rawOf(k, x) : ((_pm3[12 + x][by] || {})[k] || zero())); } return t; };
  const pcellOf = (k, i) => prevMonths ? ((prevMonths[i][by] || {})[k] || zero()) : zero();
  const ytdOf = (k) => { const t = zero(); for (let i = 0; i < 12; i++) if (months[i].ym <= ym) add(t, rawOf(k, i)); return t; };
  const pytdOf = (k) => { const t = zero(); for (let i = 0; i < 12; i++) if (months[i].ym <= ym) add(t, pcellOf(k, i)); return t; };
  // Channels A→Z (per Isaac, Nov 24); offices and reps keep biggest-revenue-first.
  keys.sort((a, b) => by === 'ch' ? a.toLowerCase().localeCompare(b.toLowerCase()) : ((ytdOf(b).cv - ytdOf(a).cv) || (ytdOf(b).spend - ytdOf(a).spend)));
  const totOf = (i) => allKeys.reduce((t, k) => add(t, cellOf(k, i)), zero());
  const ptotOf = (i) => allKeys.reduce((t, k) => add(t, pcellOf(k, i)), zero());
  const totYtd = () => { const t = zero(); for (let i = 0; i < 12; i++) if (months[i].ym <= ym) for (const k of allKeys) add(t, rawOf(k, i)); return t; };
  const ptotYtd = () => { const t = zero(); for (let i = 0; i < 12; i++) if (months[i].ym <= ym) add(t, ptotOf(i)); return t; };
  // The cell a change compares against: MoM = the month before (Jan → last Dec), YoY = same month last year.
  const baseOf = (getCur, getPrev, i) => SM ? (chg === 'mom' && i > 0 ? getCur(i - 1) : null) : chg === 'yoy' ? getPrev(i) : i > 0 ? getCur(i - 1) : getPrev(11);   // rolling: only month-on-month is like for like
  const UP_GOOD = { cv: true, s: true, avg: true, leads: true, close: true, spend: null, wages: null, inc: null, tot: null, cpl: false, mcac: false, cac: false, cacp: false, ret: true, rpl: true };
  const muted = { color: 'var(--text-muted)' };
  const th = (t, r, extra) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), style: Object.assign({ color: 'var(--text-muted)', background: 'var(--card-2)', position: 'sticky', top: 0 }, extra || {}) }, t);
  const show = (c) => { const v = M.get(c); return v == null || !isFinite(v) ? '—' : M.fmt(v); };
  const td = (c, bold, future, base, pop, band) => {
    const cellEl = _td(c, bold, future, base, band);
    if (pop && !future && pop.by !== 'rep' && !(SM && pop.ym)) { cellEl.classList.add('cursor-pointer', 'hover:underline'); cellEl.title = (cellEl.title ? cellEl.title + ' \u00b7 ' : '') + 'click for every metric here'; cellEl.onclick = (e) => { e.stopPropagation(); mklCellPop(pop); }; }
    return cellEl;
  };
  // Cells like the By office & channel table (per Isaac, Dec 1 — "I think I just like having the cells"): one value in
  // a ruled cell, shaded the same way — bigger = darker where more is the point, and for a cost green / red against the
  // year-to-date figure (25% either side). The MoM / YoY change is still there, on hover, instead of a second line.
  const _shadeMax = (() => { let mx = 0; for (const k of keys) for (let i = 0; i < 12; i++) { if (months[i].ym > ym) continue; const v = M.get(cellOf(k, i)); if (v != null && isFinite(v) && v > mx) mx = v; } return mx; })();
  const _shadeAll = M.get(totYtd());
  const _shade = (v, band, future) => { if (band) return { background: 'var(--card-2)' }; if (v == null || !isFinite(v) || future) return {};
    const up = UP_GOOD[M.k];
    if (up === false) return _shadeAll ? { color: v <= _shadeAll * 0.75 ? '#5F6C5B' : v >= _shadeAll * 1.25 ? '#DC2626' : 'var(--text)', fontWeight: v <= _shadeAll * 0.75 || v >= _shadeAll * 1.25 ? '800' : '500' } : {};
    if (up == null || !(_shadeMax > 0) || !(v > 0)) return {};
    const r = Math.min(1, v / _shadeMax); return { background: 'rgba(95,108,91,' + (0.06 + 0.6 * r).toFixed(2) + ')', color: r > 0.55 ? '#fff' : 'var(--text)' }; };
  const _td = (c, bold, future, base, band) => {
    const v = M.get(c), t = show(c); let tip = '';
    if (chg !== 'none') { const b = base ? M.get(base) : null;
      const p = v == null || b == null || !isFinite(v) || !isFinite(b) || !b || future ? null : (v - b) / Math.abs(b);
      if (p != null) tip = (p >= 0 ? '+' : '') + (p * 100).toFixed(1) + '% ' + (chg === 'yoy' ? 'against last year' : 'against the month before'); }
    return el('td', { class: 'px-2 py-1.5 text-right tabular-nums whitespace-nowrap', title: tip,
      style: Object.assign({ borderLeft: '1px solid var(--border)' }, t === '—' || future ? { color: 'var(--text-subtle)' } : {}, bold ? { fontWeight: '800' } : {}, _shade(v, band, future)) }, t); };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const sticky = (bg) => ({ position: 'sticky', left: 0, background: bg, zIndex: 1, boxShadow: '1px 0 0 var(--border)' });
  const rowOf = (k) => el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } },
    el('td', { class: 'px-3 py-1.5 whitespace-nowrap font-semibold', style: sticky('var(--card)') }, k),
    ...MON.map((_, i) => td(cellOf(k, i), i === curMi, months[i].ym > ym, baseOf((j) => cellOf(k, j), (j) => pcellOf(k, j), i), { by, key: k, ym: months[i].ym, cell: cellOf(k, i), D: months[i] })), td(ytdOf(k), true, false, chg === 'yoy' ? pytdOf(k) : null, { by, key: k, ym: null, cell: ytdOf(k), months: months.filter(D => D.ym <= ym) }, true));
  const totRow = el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } },
    el('td', { class: 'px-3 py-1.5 whitespace-nowrap font-black', style: sticky('var(--card-2)') }, 'RIDD'),
    ...MON.map((_, i) => td(totOf(i), true, months[i].ym > ym, baseOf(totOf, ptotOf, i), { by, key: null, ym: months[i].ym, cell: totOf(i), D: months[i] }, true)), td(totYtd(), true, false, chg === 'yoy' ? ptotYtd() : null, { by, key: null, ym: null, cell: totYtd(), months: months.filter(D => D.ym <= ym) }, true));
  const selSt = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const metricSel = el('select', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: selSt, onchange: (e) => { state._mklGridMetric = e.target.value; _swap(); } },
    ...METS.map(x => el('option', { value: x.k, selected: x.k === M.k }, by === 'rep' && x.k === 'cac' ? 'Cost per job (wages + incentives)' : x.label)));
  // One dropdown (per Isaac, Nov 19): By office · By channel · By rep (Office Staff reps — the only sales counted here).
  const bySel = el('select', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: selSt, onchange: (e) => { state._mklGridBy = e.target.value; _swap(); } },
    ...[['br', 'By office'], ['ch', 'By channel'], ['rep', 'By rep']].map(([v, l]) => el('option', { value: v, selected: by === v }, l)));
  const chgLbl = chg === 'mom' ? ' · MoM change' : chg === 'yoy' && !SM ? ' · YoY change' : '';
  const smSel = el('select', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold', style: selSt, title: 'Each month on its own, or each month with the two before it added in (steadier for costs)', onchange: (e) => { state._mklGridSmooth = e.target.value; _swap(); } },
    ...[['1', 'Each month'], ['3', 'Rolling 3 months']].map(([v, l]) => el('option', { value: v, selected: (SM ? '3' : '1') === v }, l)));
  // The grid's own dropdowns rebuild just this card in place (per Isaac, Nov 24 — the table jumped on the page when
  // the metric changed because the whole page re-rendered). Scroll position is held across the swap.
  const _swap = () => { const y = window.scrollY, next = mklYearGrid(ym); card.replaceWith(next); window.scrollTo(0, y); };
  const card = el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-tables' },
    el('div', { class: 'px-5 py-3 flex items-center gap-3 flex-wrap' },
      el('h3', { class: 'card-h', title: M.tip + '. YTD runs through ' + _mklLblS(ym) + '; ratios in YTD come from the summed dollars.' + (chg === 'mom' ? ' MoM: against the month before (Jan against last December); YTD has no MoM.' : chg === 'yoy' ? ' YoY: against the same month last year; YTD against the same stretch of last year.' : '') }, M.label + (SM ? ' · rolling 3 months · ' : ' by month · ') + year),
      chgLbl ? el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, chgLbl.replace(/^ · /, '') + ' on hover') : null,
      el('span', { class: 'ml-auto' }), typeof mkxTableSwitch === 'function' ? mkxTableSwitch('month') : null, smSel, bySel, metricSel),
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th(by === 'br' ? 'Office' : by === 'rep' ? 'Rep · Office Staff' : 'Channel', false, { position: 'sticky', left: 0, zIndex: 2 }), ...MON.map((m, i) => th(m, true, i === curMi ? { color: 'var(--accent)' } : null)), th('YTD', true))),
      el('tbody', {}, ...keys.map(rowOf), totRow))),
    !keys.length ? el('div', { class: 'px-5 py-4 text-sm text-center', style: muted }, 'Nothing for ' + year + ' yet.') : null);
  return card;
}

// One cell's pop-up (per Isaac, Nov 16): every metric for that office (or channel) in that month or YTD, then the
// same office broken down by channel — or the channel by office. Click outside or Esc to close.
function mklCellPop(p) {
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const muted = { color: 'var(--text-muted)' };
  const who = p.key == null ? 'RIDD' : p.key, when = p.ym ? _mklLbl(p.ym) : 'YTD';
  const otherLbl = p.by === 'br' ? 'By channel' : 'By office';
  // Breakdown by the other dimension, summed over the months in play.
  const Ds = p.ym ? [p.D] : (p.months || []);
  const agg = {};
  const addTo = (k, c) => { const t = agg[k] || (agg[k] = { spend: 0, leads: 0, s: 0, cv: 0 }); t.spend += c.spend || 0; t.leads += c.leads || 0; t.s += c.s || 0; t.cv += c.cv || 0; };
  for (const D of Ds) {
    const X = D.x || {};
    if (p.by === 'br') { const offs = p.key == null ? Object.keys(X) : [p.key]; for (const o of offs) for (const c in (X[o] || {})) addTo(c, X[o][c]); }
    else { for (const o in X) { if (p.key == null) { for (const c in X[o]) addTo(o, X[o][c]); } else if (X[o][p.key]) addTo(o, X[o][p.key]); } }
  }
  const rows = Object.entries(agg).filter(([, c]) => c.spend || c.leads || c.s).sort((a, b) => (b[1].cv - a[1].cv) || (b[1].spend - a[1].spend));
  const th = (t, r) => el('th', { class: 'px-3 py-1.5 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), style: Object.assign({ background: 'var(--card-2)' }, muted) }, t);
  const td = (t, r, st) => el('td', { class: 'px-3 py-1 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: Object.assign({ fontFamily: r ? 'ui-monospace, monospace' : 'inherit' }, st || {}) }, t);
  const val = (M, c) => { const v = M.get(c); return v == null || !isFinite(v) ? '—' : M.fmt(v); };
  const metricsEl = el('div', { class: 'grid gap-x-6 gap-y-1', style: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } },
    ...MKL_GRID_METRICS.map(M => el('div', { class: 'flex items-baseline justify-between gap-3 border-b', style: { borderColor: 'var(--border)', padding: '3px 0' }, title: M.tip },
      el('span', { class: 'text-[11px]', style: muted }, M.label), el('span', { class: 'text-sm font-bold tabular-nums', style: { fontFamily: 'ui-monospace, monospace' } }, val(M, p.cell)))));
  const salesOf = (k) => { const out = []; for (const D of Ds) { const X = D.x || {}; if (p.by === 'br') { const offs = p.key == null ? Object.keys(X) : [p.key]; for (const o of offs) if (X[o] && X[o][k] && X[o][k].sales) out.push(...X[o][k].sales); } else { for (const o in X) { if (p.key == null) { for (const c in X[o]) if (o === k && X[o][c].sales) out.push(...X[o][c].sales); } else if (o === k && X[o][p.key] && X[o][p.key].sales) out.push(...X[o][p.key].sales); } } } return out; };
  const brk = rows.length ? el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
    el('thead', {}, el('tr', {}, th(otherLbl.replace('By ', '')), th('Spend', true), th('Leads', true), th('Sales', true), th('Revenue', true), th('CPL', true), th('Mkt CAC', true), th('ROAS', true))),
    el('tbody', {}, ...rows.map(([k, c]) => { const sl = salesOf(k); return el('tr', { class: 'border-t' + (sl.length ? ' cursor-pointer hover:brightness-95' : ''), style: { borderColor: 'var(--border)' }, title: sl.length ? 'Click for the accounts' : '', onclick: sl.length ? () => openReportingDrillModal({ chartTitle: who + ' · ' + k + ' · ' + when, sliceLabel: sl.length + ' new sale' + (sl.length === 1 ? '' : 's') + ' · ' + fmt.usd0(c.cv), rows: sl, formatValue: fmt.usd0 }) : null },
      td(k, false, { fontWeight: '700' }), td(c.spend ? fmt.usd0(c.spend) : '—', true), td(c.leads ? fmt.int(c.leads) : '—', true), td(c.s ? fmt.int(c.s) : '—', true), td(c.cv ? fmt.usd0(c.cv) : '—', true),
      td(c.spend && c.leads ? fmt.usd0(c.spend / c.leads) : '—', true), td(c.spend && c.s ? fmt.usd0(c.spend / c.s) : '—', true), td(c.spend ? (c.cv / c.spend).toFixed(2) + 'x' : '—', true, c.spend ? { fontWeight: '700', color: c.cv / c.spend >= 1 ? '#3E5A3A' : '#DC2626' } : {})); })))
    : el('div', { class: 'text-[11px] py-2', style: muted }, 'Nothing to break down here.');
  const card = el('div', { class: 'card', style: { width: 'min(820px, calc(100vw - 32px))', maxHeight: '86vh', overflow: 'auto', margin: '6vh auto 0' }, onclick: (e) => e.stopPropagation() },
    el('div', { class: 'px-5 py-3 border-b flex items-start gap-3', style: { borderColor: 'var(--border)' } },
      el('div', {}, el('h3', { class: 'card-h' }, who + ' · ' + when), el('div', { class: 'text-[11px] mt-0.5', style: muted }, p.key == null ? 'Every office' : (p.by === 'br' ? 'Office' : 'Channel') + ' · every metric, then ' + otherLbl.toLowerCase())),
      el('button', { class: 'ml-auto text-2xl leading-none', style: muted, 'aria-label': 'Close', onclick: close }, '×')),
    el('div', { class: 'px-5 py-3' }, metricsEl),
    el('div', { class: 'px-5 pt-2 pb-1 text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, otherLbl + (p.ym ? '' : ' · YTD')),
    el('div', { class: 'scroll-x px-2 pb-3' }, brk));
  overlay.append(card); document.body.append(overlay);
}

// A tile's drill-down (per Isaac, Nov 16): the metric for the month by office and by channel side by side; each row
// opens the cell pop-up (every metric + the other breakdown). Sales rows are one click further from there.
function mklMetricPop(k, D, ym, cap) {
  const M = MKL_GRID_METRICS.find(x => x.k === k) || MKL_GRID_METRICS[0];
  const overlay = el('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  const muted = { color: 'var(--text-muted)' };
  const when = _mklLbl(ym) + (cap ? ' to date' : '');
  const val = (c) => { const v = M.get(c); return v == null || !isFinite(v) ? '—' : M.fmt(v); };
  const th = (t, r) => el('th', { class: 'px-3 py-1.5 text-[9px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), style: Object.assign({ background: 'var(--card-2)' }, muted) }, t);
  const td = (t, r, st) => el('td', { class: 'px-3 py-1 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: Object.assign({ fontFamily: r ? 'ui-monospace, monospace' : 'inherit' }, st || {}) }, t);
  const leadList = k === 'leads' && typeof _mkdOpenLeads === 'function' && typeof _mkdLeadsOf === 'function';
  const tableOf = (by, o, label) => {
    const keys = Object.keys(o || {}).filter(x => !/^(Unspecified|Unmapped GHL source|No branch)$/.test(x) && (o[x].spend || o[x].leads || o[x].s || o[x].labor)).sort((a, b) => { const va = M.get(o[a]), vb = M.get(o[b]); return (vb == null ? -Infinity : vb) - (va == null ? -Infinity : va); });
    const tot = keys.reduce((t, x) => { const c = o[x]; t.spend += c.spend || 0; t.leads += c.leads || 0; t.s += c.s || 0; t.cv += c.cv || 0; t.labor += c.labor || 0; t.wages += c.wages || 0; t.inc += c.inc || 0; return t; }, { spend: 0, leads: 0, s: 0, cv: 0, labor: 0, wages: 0, inc: 0 });
    if (by === 'ch' && typeof mktgChannelShown === 'function') { const sh = keys.filter(mktgChannelShown); keys.length = 0; keys.push(...sh); }   // Office Staff channels only; the total above keeps everything (per Isaac, Nov 19)
    const row = (x, c, total) => el('tr', { class: 'border-t' + (total ? '' : ' cursor-pointer hover:brightness-95'), style: Object.assign({ borderColor: 'var(--border)' }, total ? { background: 'var(--card-2)', borderTop: '2px solid var(--text)', fontWeight: '800' } : {}), title: total ? '' : (leadList ? 'Click for the lead list for ' + x : 'Click for every metric for ' + x),
        // On the Leads tile a row opens the lead list itself (per Isaac, Dec 1), not the every-metric pop-up.
        onclick: total ? null : leadList ? () => _mkdOpenLeads(x + ' \u00b7 leads \u00b7 ' + when, _mkdLeadsOf(D, by === 'br' ? x : null, by === 'ch' ? x : null)) : () => mklCellPop({ by, key: x, ym, cell: c, D }) },
      // Only the tile's own figure (per Isaac, Dec 8): the Spend / Leads / Sales / Revenue columns are gone. A row still opens every metric for it.
      td(x, false, { fontWeight: total ? '800' : '700' }), td(val(c), true, { fontWeight: '700' }));
    return el('div', { class: 'min-w-0' },
      el('div', { class: 'px-1 pb-1 text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, label),
      keys.length ? el('div', { class: 'scroll-x' }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
        el('thead', {}, el('tr', {}, th(label.replace('By ', '')), th(M.label, true))),
        el('tbody', {}, ...keys.map(x => row(x, o[x], false)), row('RIDD', tot, true)))) : el('div', { class: 'text-[11px] py-2 px-1', style: muted }, 'Nothing for ' + when + '.'));
  };
  const big = (() => { const c = { spend: D.hasSpend ? D.spend : 0, leads: D.leads || 0, s: D.s, svc: D.svc, cv: D.cv, labor: D.labor, wages: D.wages, inc: D.incentives }; return val(c); })();
  // A figure the grid does not split by channel (wages, incentives, anything built on them) says so instead of
  // showing a channel table that would leave the wages out.
  const _splits = String(M.in || '').split(' ');
  const notByCh = el('div', { class: 'min-w-0' },
    el('div', { class: 'px-1 pb-1 text-[10px] uppercase tracking-widest font-bold', style: { color: 'var(--text-subtle)' } }, 'By channel'),
    el('div', { class: 'text-[11px] py-2 px-1', style: muted }, M.label + ' is not split by channel: wages and incentives belong to an office, not a channel.'));
  const card = el('div', { class: 'card', style: { width: 'min(760px, calc(100vw - 32px))', maxHeight: '86vh', overflow: 'auto', margin: '6vh auto 0' }, onclick: (e) => e.stopPropagation() },
    el('div', { class: 'px-5 py-3 border-b flex items-start gap-3', style: { borderColor: 'var(--border)' } },
      el('div', {}, el('h3', { class: 'card-h' }, M.label + ' · ' + when), el('div', { class: 'text-[11px] mt-0.5', style: muted }, M.tip)),
      el('div', { class: 'ml-auto text-2xl font-black tabular-nums', style: { fontFamily: 'ui-monospace, monospace' } }, big),
      el('button', { class: 'text-2xl leading-none', style: muted, 'aria-label': 'Close', onclick: close }, '×')),
    el('div', { class: 'p-4 grid gap-4', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'start' } }, tableOf('br', D.br, 'By office'), _splits.includes('ch') ? tableOf('ch', D.ch, 'By channel') : notByCh),
    /^(spend|wages|inc|tot)$/.test(k) ? el('div', { class: 'px-5 pb-3 text-[11px]' }, el('button', { class: 'font-semibold underline', style: { color: 'var(--accent)' }, onclick: () => { close(); state._mktSub = 'ledger'; state._mktCtrlMonth = ym; mountApp(); } }, 'Open the QuickBooks tab →')) : null);
  overlay.append(card); document.body.append(overlay);
}

// The Metrics controls for the Marketing sub-tab bar (per Isaac, Nov 16): owner's drag hint + Reset, the compare
// dropdown, the month picker.
function mklHeaderControls(monthOnly) {
  const F = mklState();
  const selSt = { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' };
  const monthSel = el('select', { class: 'rounded-lg border px-2 py-1 text-[11px] font-semibold', style: selSt, onchange: (e) => { F.ym = e.target.value; mountApp(); } }, ..._mklPickerOptions(F.ym));
  const m = _mktgStore();
  const ownerHint = (typeof isOwnerUser === 'function' && isOwnerUser()) ? el('span', { class: 'text-[11px]', style: { color: 'var(--text-muted)' } }, 'Drag tiles to reorder', Array.isArray(m.tileOrder) && m.tileOrder.length ? el('button', { class: 'ml-2 font-semibold underline', style: { color: 'var(--accent)' }, onclick: () => { delete m.tileOrder; _mktgSave(); mountApp(); } }, 'Reset') : null) : null;
  void ownerHint;   // the "Drag tiles to reorder · Reset" hint is gone (per Isaac, Nov 19) — the tiles still drag
  // Morning brief sits on this bar, left of the change picker (per Isaac, Nov 24).
  const briefBtn = null;   // Morning brief button removed (per Isaac, Nov 25); mkxOpenBrief stays in the code.
  return [briefBtn, monthSel].filter(Boolean);   // Dashboard shows just the month (per Isaac, Nov 18)
}

// Customer quality by channel and office (per Isaac, Dec 21 2026: early cancels and "LTV/CAC").
// Cohort (per Isaac, Dec 21 2026: "early cancel should only count jobs that book ... initial service completed"): Office Staff
// new sales (renewals, upsells and non-sale services out, the same rules as mklMonth) whose INITIAL SERVICE IS COMPLETED, with
// the initial done in the last 24 months. Each customer's clock starts at its initial service (the sold date if FieldRoutes
// has no service date on a completed initial).
//   early  = cancelled within 90 days of the initial service, of the customers serviced at least 90 days ago;
//   churn  = cancels per customer-year: cancels ÷ the years every sale was active (sold date to its cancel, or to today);
//   life   = 1 ÷ churn, capped at MKL_LIFE_CAP years (a channel with almost no cancels yet would otherwise read as forever);
//   ltv    = the average annual recurring value of the sales × life. Revenue, not margin: no cost of service is taken off.
// A group needs MKL_RET_MIN sales and MKL_RET_MIN_CX cancels for its own churn; with fewer it borrows its channel's (an office)
// or the company's (a channel), and says so (borrowed). Keys: channel, channel + '|' + office (lower case), '*' for all.
// ready = enough history for the group's OWN LTV to stand in Lead flow's LTV : CAC (per Isaac, Dec 21 2026: "once we have enough
// data, we SHOULD swap it to an actual LTV:CAC by channel"): MKL_OWN_MIN serviced customers, MKL_OWN_CX cancels and MKL_OWN_YRS
// customer-years of its own. Until then Lead flow uses the Office Staff baseline. Raise or lower these to taste.
const MKL_LIFE_CAP = 5, MKL_RET_MIN = 30, MKL_RET_MIN_CX = 5, MKL_OWN_MIN = 100, MKL_OWN_CX = 10, MKL_OWN_YRS = 50;
function mklRetentionIdx(now) {
  const subs = state.reportingSubscriptions || []; if (!subs.length) return null;
  const M = mklRetentionIdx._m; if (M && M.subs === subs) return M.v;
  now = now || new Date(); const T = now.getTime(), DAY = 86400000, from = T - 730 * DAY;
  const srcClass = (s) => typeof reportingSourceClass === 'function' ? reportingSourceClass(reportingSourceOf(s)) : '';
  const G = {}, g = (k) => G[k] || (G[k] = { n: 0, n90: 0, c90: 0, cx: 0, yrs: 0, arv: 0 });
  for (const r of subs) {
    if (String(r.sold_by_type || '').trim() !== 'Office Staff') continue;
    const done = !!r.initial_serviced_date || String(r.initial_status || '').trim().toLowerCase() === 'completed'; if (!done) continue;
    const sd = Date.parse(String(r.initial_serviced_date || r.sold_date || '').slice(0, 10) + 'T00:00:00Z'); if (!sd || sd < from || sd > T) continue;
    const cls = srcClass(r); if (cls === 'renewal' || cls === 'upsell') continue;
    if (typeof reportingNonSaleService === 'function' && reportingNonSaleService(r.subscription)) continue;
    const cd = Date.parse(String(r.subscription_date_canceled || '').slice(0, 10) + 'T00:00:00Z') || 0, cx = cd && cd <= T && cd >= sd;
    const ch = _mklSaleChannel(r), off = String(typeof _mktgTC === 'function' ? _mktgTC(r.office_name || '') : (r.office_name || '')).trim().toLowerCase();
    for (const k of ['*', ch, ch + '|' + off]) { const o = g(k); o.n++; o.arv += Number(r.annual_recurring_value) || 0; o.yrs += ((cx ? cd : T) - sd) / (365 * DAY); if (cx) o.cx++;
      if (T - sd >= 90 * DAY) { o.n90++; if (cx && cd - sd <= 90 * DAY) o.c90++; } }
  }
  const own = (o) => o && o.n >= MKL_RET_MIN && o.cx >= MKL_RET_MIN_CX && o.yrs > 0 ? o.cx / o.yrs : null;
  const v = {};
  for (const k in G) { const o = G[k], base = k === '*' ? null : k.includes('|') ? G[k.split('|')[0]] : G['*'];
    let churn = own(o), borrowed = '';
    if (churn == null && base) { churn = own(base); borrowed = k.includes('|') ? 'channel' : 'company'; if (churn == null && k.includes('|')) { churn = own(G['*']); borrowed = 'company'; } }
    const life = churn > 0 ? Math.min(MKL_LIFE_CAP, 1 / churn) : (churn === 0 ? MKL_LIFE_CAP : null), arv = o.n ? o.arv / o.n : 0;
    v[k] = { n: o.n, n90: o.n90, c90: o.c90, early: o.n90 >= 10 ? o.c90 / o.n90 : null, cx: o.cx, yrs: o.yrs, churn, life, arv, ltv: life != null && arv > 0 ? arv * life : null, borrowed, ready: !borrowed && o.n >= MKL_OWN_MIN && o.cx >= MKL_OWN_CX && o.yrs >= MKL_OWN_YRS }; }
  mklRetentionIdx._m = { subs, v }; return v;
}
