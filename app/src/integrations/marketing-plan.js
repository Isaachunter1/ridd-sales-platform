// ┌─ integrations/marketing-plan.js ──────────────────────────────────────────
// │ Marketing → Media plan (per Isaac, Nov 24 2026): the "RIDD 2027 Media &
// │ Spend Calendar" spreadsheet, as a model inside the app, so the plan, the
// │ progress against it and what is excelling or lagging sit on one screen.
// │   1. Levers — the sheet's Assumptions: new-revenue target, marketing spend
// │      as a share of it, the agency's flat fee, contract value, close rate.
// │   2. The calendar — the sheet's "2027 Calendar" tab, same arithmetic:
// │        budget         = target × ratio
// │        media pool     = budget − fixed costs × 12 (agency fees, one line each)
// │        for channels   = media pool − the LSA plan (Local Services sits in the pool, planned by month)
// │        a month's pool = pool × that month's share of the revenue curve
// │        a channel      = the month's pool × the channel's share of the mix
// │      The curve, the LSA plan by month and the mix are typed on the table.
// │   3. Progress — plan against actuals for the year so far, by channel.
// │ Nothing here is estimated by the app: every plan number is the levers ×
// │ the curve × the mix, and every actual is the Marketing tab's own cell
// │ (mklMonth: spend = QuickBooks, leads = Pest AI, sales and revenue =
// │ FieldRoutes, last-touch source). The 2027 defaults are the sheet's values
// │ as built Nov 19 2026.
// │ The plan is also each channel's monthly budget (mkpBudgetFor → mkbBudgetOf),
// │ so the Budget tab and Channel metrics read from it; a budget typed on the
// │ Budget tab for a month still wins for that month.
// │ Saved company-wide in adminRules.mediaPlan = { 'YYYY': plan }.
// └──────────────────────────────────────────────────────────────────────────
const MKP_DEFAULT_2027 = {
  target: 7000000, ratio: 0.39, fee: 28000, lsaExtra: 0, acv: 800, close: 0.15, roas: 2.5,   // roas = the return benchmark (per Isaac, Nov 25)
  // Share of the year's new revenue by month — the sheet's goal row ÷ the target (sums to 100).
  curve: [2.001, 3.002, 5.003, 9.006, 10.006, 12.008, 17.011, 14.009, 10.992, 10.006, 5.003, 1.953],
  // Google Local Services: 24% of each month's media pool (per Isaac, Dec 1). Incline's dollars by month are no longer used.
  lsaS: 24,
  // Share of the flexible pool. ch = the app's channel the actuals are read from ('' = everything not named here).
  mix: [
    { n: 'Facebook', ch: 'Facebook', s: 34 }, { n: 'DoLead', ch: 'DoLead', s: 18, cpl: 60 },
    { n: 'Google Ads - BOFU', ch: 'Google Ads', s: 8 }, { n: 'Google Ads - TOFU', ch: 'Google Ads', s: 4 },
    { n: 'Service Direct', ch: 'Service Direct', s: 8 }, { n: 'Angi', ch: 'Angi', s: 5 },
    { n: 'Baton', ch: 'Baton', s: 5 }, { n: 'ElectGen', ch: 'ElectGen', s: 3, cpl: 250, per: 'job' }],   // $250 a job, not per lead (per Isaac, Nov 25)
  // (No "New channels & tests" line — per Isaac, Nov 25: whatever the channels don't take is shown as Left over.)
};
const MKP_LSA_CH = 'Google Local Services';
function _mkpAgencyCh() { return typeof spqLabel === 'function' && typeof SPQ_TOOLS !== 'undefined' ? spqLabel(SPQ_TOOLS) : 'Agency'; }
// A plan saved before Nov 25 carries a "New channels & tests" line that soaked up the rest of the pool. That line is
// gone: the same plan is read without it (one object per saved plan, so the calendar's memo still holds), and the
// share it held shows as Left over until a channel is added for it.
const _mkpNormMemo = new WeakMap();
// Cost of scaling, built in (per Isaac, Dec 8: "I don't even want a fixed number... as we slide every $1m in revenue,
// leads incrementally cost more"). There is no lever to type. Each time a channel's planned spend doubles over last
// year's actual spend, its cost per lead is taken as 15% higher (a planning assumption, not a measured figure), so as
// the revenue goal slides up, the budget and every channel's spend rise with it and leads cost more on their own.
const MKP_SCALE_RISE = 0;   // OFF (per Isaac, Dec 9: "get rid of the cost of scaling, I like this in theory but I don't think we have a good way to do it currently so I'll come back to this"). It was 0.15. With 0, every channel reads at its cost as typed (or its actual), whatever it is planned to spend; the code that applies a rise is left in place for when it comes back.
function _mkpNorm(P) {
  if (!Array.isArray(P.mix) || !P.mix.some(r => r && !r.ch && /^new channels/i.test(String(r.n || '')))) return P;
  let N = _mkpNormMemo.get(P);
  if (!N) { N = Object.assign({}, P, { mix: P.mix.filter(r => !(r && !r.ch && /^new channels/i.test(String(r.n || '')))) }); _mkpNormMemo.set(P, N); }
  return N;
}
// Fixed costs (per Isaac, Dec 1): the plan reads like a P&L projection — fixed costs on top (each agency's flat
// monthly fee, any number of them), variable media underneath. A plan saved before this carries one number (fee),
// read as a single "Agency flat fee" line until a line is added or changed.
function _mkpFixed(P) {
  // A line is a monthly amount (amt); a month typed on its own (m[i]) wins for that month (per Isaac, Dec 1 — a
  // retainer that also takes a percent of spend over a threshold is not the same every month). mm = the twelve months.
  const row = (name, amt, m) => { const a = Number(amt) || 0, ov = Array.isArray(m) && m.length === 12 ? m.map(v => v == null || v === '' ? null : Number(v) || 0) : null;
    return { n: name, amt: a, m: ov, mm: Array.from({ length: 12 }, (_, i) => ov && ov[i] != null ? ov[i] : a) }; };
  if (P && Array.isArray(P.fixed)) return P.fixed.map(f => row(String((f && f.n) || 'Fixed cost'), f && f.amt, f && f.m));
  return [row('Agency flat fee', P && P.fee, null)];
}
// ── Offices (per Isaac, Dec 4 — "build an office layer", in the shape of the agency's 2027 channel plan) ──
// The media pool (budget − fixed costs) is split across offices, and each office spends its share on its own
// calendar instead of the company's revenue curve, so an office can ramp before its season:
//     an office's budget   = media pool × the office's share
//     a month's weight     = the flight picked for that month (its weight) × the demand index for that month
//     the office's month   = its budget × that month's weight ÷ the twelve weights added up
//     a month's media pool = every office's month added up (+ any share no office has taken, on the revenue curve)
// Local Services and the channels still take their percents of each month's pool, so a channel's dollars in an office
// in a month = the office's month × the channel's share of that month's pool (the same mix in every office).
// A plan with no offices is read exactly as before: the pool follows the revenue curve.
// r = the office's share of the new-revenue goal (its goal by month uses the company's revenue curve).
// br = the app's office names its actuals are read from; left out, the name is split on "/" ("Destin / Panama City").
const MKP_PHASES = [['BASE', 'Base', 0.20], ['SETUP', 'Setup', 0.08], ['PRE', 'Pre', 0.70], ['PEAK', 'Peak', 1.40], ['ALW', 'Always', 0.45], ['OFF', 'Off', 0]];
const MKP_DEMAND = [0.65, 0.75, 0.90, 1.05, 1.25, 1.35, 1.35, 1.25, 1.00, 0.85, 0.70, 0.65];
// The agency's suggested 2027 split, as sent Dec 4 2026 ("RIDD 2027 Channel Plan": Control Panel section 3 and the
// Media Calendar tab). Budget shares are each market's dollars ÷ the sheet's $2.6M; revenue shares are its 2027 Rev
// Share column. A starting point only (per Isaac: "suggestions from my agency"), loaded by a button, never by default.
const MKP_AGENCY_OFFICES_2027 = (() => { const f = (a, b, c) => ['BASE', a, b, c, 'PEAK', 'PEAK', 'PEAK', 'PEAK', 'PEAK', 'PEAK', 'ALW', 'ALW'];
  const W1 = f('PRE', 'PEAK', 'PEAK'), W2 = f('BASE', 'PRE', 'PEAK');
  return [
    { n: 'Atlanta', s: 18.846, r: 18.5, ph: W1 }, { n: 'Destin / Panama City', s: 15.577, r: 15, ph: W1 },
    { n: 'Myrtle Beach / Wilmington', s: 15, r: 14.5, ph: W1 }, { n: 'Charleston / Savannah', s: 10.192, r: 10, ph: W1 },
    { n: 'Virginia Beach / Richmond', s: 13.654, r: 13.5, ph: W2 }, { n: 'Raleigh', s: 11.154, r: 11, ph: W2 },
    { n: 'Detroit', s: 10.769, r: 11.5, ph: f('SETUP', 'SETUP', 'PRE') }, { n: 'Salt Lake City', s: 1.923, r: 3, ph: f('BASE', 'BASE', 'PRE') },
    { n: 'Bentonville / Joplin', s: 2.885, r: 3, ph: f('BASE', 'SETUP', 'SETUP') }].map(o => Object.assign({}, o, { ph: o.ph.slice() })); })();
function _mkpPhaseW(P) { const W = {}, O = (P && P.phaseW) || {}; MKP_PHASES.forEach(p => { const v = O[p[0]]; W[p[0]] = v != null && v !== '' && isFinite(Number(v)) ? Math.max(0, Number(v)) : p[2]; }); return W; }
function _mkpDemand(P) { const D = P && P.demand; return Array.from({ length: 12 }, (_, i) => Array.isArray(D) && D.length === 12 && D[i] != null && D[i] !== '' && isFinite(Number(D[i])) ? Math.max(0, Number(D[i])) : MKP_DEMAND[i]); }
function _mkpOffices(P) {
  if (!P || !Array.isArray(P.offices)) return [];
  return P.offices.filter(o => o && String(o.n || '').trim()).map(o => { const r = { n: String(o.n).trim(), s: Number(o.s) || 0, r: Number(o.r) || 0,
    ph: Array.from({ length: 12 }, (_, i) => { const c = String((o.ph || [])[i] || 'PEAK').toUpperCase(); return MKP_PHASES.some(p => p[0] === c) ? c : 'PEAK'; }) };
    if (Array.isArray(o.br) && o.br.length) r.br = o.br.map(String); if (Number(o.cap) > 0) r.cap = Number(o.cap); return r; });
}
// Channel names as shown (per Isaac, Dec 1 — "I know what they are"): no description in brackets after the name,
// "Facebook / Meta" is Facebook, "Angi / HomeAdvisor" is Angi. Display only; a saved plan keeps what it holds.
function _mkpShortName(n) {
  return String(n || '').replace(/^Google Ads\s*[\u2014\u2013-]\s*Search$/i, 'Google Ads - BOFU').replace(/^Google Ads\s*[\u2014\u2013-]\s*(P ?Max|Performance Max)$/i, 'Google Ads - TOFU').replace(/Performance Max/i, 'P Max').replace(/\s*\([^)]*\)\s*$/, '').replace(/^Facebook\s*\/\s*Meta$/i, 'Facebook').replace(/^Angi\s*\/\s*HomeAdvisor$/i, 'Angi').trim();
}
function mkpPlan(year) {
  const R = (typeof _adminRules === 'function' && _adminRules()) || {};
  const P = R.mediaPlan && R.mediaPlan[String(year)];
  if (P && typeof P === 'object') return _mkpNorm(P);
  return Number(year) === 2027 ? MKP_DEFAULT_2027 : null;
}
// Place a month's variable dollars cheapest job first (Media calendar, month view). items: [{ key, cpj, cur, cap }].
// A channel with a cost per job and a ceiling (cap > 0) is filled in order of cost per job, up to its ceiling, until
// the pool runs out. Every other channel keeps `cur`, and its dollars come out of the pool first. Returns
// { amounts: { key: dollars } for the channels it set, left: what is still unplaced (negative = the kept channels
// already exceed the pool) }. Pure: no plan, no state.
function mkpFillCheapest(items, pool) {
  const fill = (items || []).filter(x => x && x.cpj > 0 && x.cap > 0).sort((a, b) => a.cpj - b.cpj), keys = new Set(fill.map(x => x.key));
  let left = (Number(pool) || 0) - (items || []).filter(x => x && !keys.has(x.key)).reduce((a, x) => a + (Number(x.cur) || 0), 0);
  const amounts = {};
  for (const x of fill) { const give = Math.max(0, Math.min(Number(x.cap) || 0, left)); amounts[x.key] = give; left -= give; }
  return { amounts, left };
}
function mkpSavePlan(year, P) {
  const R = (typeof _adminRules === 'function' && _adminRules()) || {};
  const all = Object.assign({}, R.mediaPlan || {}); all[String(year)] = P;
  _setAdminRule('mediaPlan', all); mkpCalc._m = null;
  try { if (typeof saveIndicatorConfigToSupabase === 'function') saveIndicatorConfigToSupabase().catch(() => {}); } catch (e) { /* syncs on the next save */ }
}
// The whole calendar from the levers. Every array is Jan–Dec.
function mkpCalc(P, B, L, K, LM) {
  if (!P) return null;
  B = B || null; L = L || null; K = K || null; LM = LM || null; if (mkpCalc._m && mkpCalc._m.P === P && mkpCalc._m.B === B && mkpCalc._m.L === L && mkpCalc._m.K === K && mkpCalc._m.LM === LM) return mkpCalc._m.v;
  const n = (v) => Number(v) || 0, M = Array.from({ length: 12 }, (_, i) => i);
  // A curve within 0.2 points of 100% is read as 100% (per Isaac, Dec 14 2026: a $6M goal showed $5,997,180 because the
  // twelve shares, kept to a tenth of a point, added to 99.95%). Further off than that it is left as typed and the
  // Seasonal curve card says so.
  const curve0 = M.map(i => n((P.curve || [])[i]) / 100), curveSum0 = curve0.reduce((a, b) => a + b, 0), curveOk = curveSum0 > 0 && Math.abs(curveSum0 - 1) <= 0.002;
  const curve = curveOk ? curve0.map(v => v / curveSum0) : curve0, curveSum = curveOk ? 1 : curveSum0;
  // Google Local Services is a percent of each month's media pool (per Isaac, Dec 1 — "back the $ by month into a %";
  // the dollars were estimates too). The month's media pool = (budget − fixed costs) × that month's share of the curve;
  // Local Services takes lsaPct[i] of it and the channels share the rest. A plan that only holds the old dollars by
  // month (lsa) is read as the percents those dollars come to, so nothing moves until a percent is changed.
  const fixed = _mkpFixed(P), fee = M.map(i => fixed.reduce((a, f) => a + f.mm[i], 0));
  const feeYear = fee.reduce((a, b) => a + b, 0), feeMonth = feeYear / 12, feeVaries = fee.some(v => Math.abs(v - fee[0]) > 0.5);
  const budget = n(P.target) * n(P.ratio), media = budget - feeYear;
  // Offices (per Isaac, Dec 4): with offices in the plan, a month's media pool is what the offices spend that month on
  // their own flight calendars; any share no office has taken stays on the revenue curve. No offices = the curve, as before.
  const OFF = _mkpOffices(P), phW = _mkpPhaseW(P), dem = _mkpDemand(P);
  const offLeft = OFF.length ? 100 - OFF.reduce((a, o) => a + o.s, 0) : 100;
  const offices = OFF.map(o => { const raw = M.map(i => (phW[o.ph[i]] || 0) * dem[i]), rs = raw.reduce((a, b) => a + b, 0), w = raw.map(v => rs > 0 ? v / rs : 0), bud = media * o.s / 100;
    return Object.assign({}, o, { w, bud, m: w.map(v => bud * v), goal: M.map(i => n(P.target) * o.r / 100 * curve[i]) }); });
  const offRestM = M.map(i => OFF.length ? media * offLeft / 100 * curve[i] : 0);
  // A month's budget is FIXED by the assumptions (per Isaac, Dec 29 2026: "under media calendar why is it showing 100k of marketing
  // spend but up on the seasonal curve its showing 81k ... give me projections and fixed amounts and then under media calendar i can
  // use those to build out my budgets"): budget × that month's share of the curve, the Seasonal curve card's Marketing spend. Fixed
  // costs come out of it, and what is left is the month's media pool. Before, the pool was (budget − a year of fixed costs) × the
  // curve with the flat fixed costs added back, so a small month read high (Jan $100K against $81K) and a big month low.
  // With offices, the offices' own flight calendars still set the month (unchanged).
  const mediaM = OFF.length ? M.map(i => offices.reduce((a, o) => a + o.m[i], 0) + offRestM[i]) : M.map(i => budget * curve[i] - fee[i]);
  // 24% of every month's media pool unless the plan says otherwise (per Isaac, Dec 1 — "lets just project lsa taking 24%
  // of the budget month over month … then it follows the same trend as the other channels"). Like any channel it is one
  // percent for the year (lsaS) or a percent per month (lsaSm). The old dollars by month (lsa) and the percents backed
  // out of them (lsaPct) are no longer read.
  const lsaBm = Array.isArray(P.lsaSm) && P.lsaSm.length === 12, lsaS = P.lsaS != null && P.lsaS !== '' ? n(P.lsaS) : 24;
  // ONE BASE (per Isaac, Dec 10 2026: "sometimes we shift the share month over month too"; go). A plan with
  // base === 'budget' states every line as a percent of the WHOLE marketing budget for the year (mix[].p, lsaP). A
  // line's months follow the media curve (wM) until a month's dollars are typed over (mix[].d[i], lsaD[i]); a typed
  // month stays at those dollars whatever else changes. Raising one line never moves another: it only takes from
  // Left to place. A plan saved before this (no base) is read the old way below, so its dollars do not move until it
  // is restated (mkpToBudgetBase).
  // FIXED DOLLARS (per Isaac, Dec 14 2026: "id rather do fixed dollar amounts month over month instead of the % share").
  // A plan with fix === 'dollars' carries every line's twelve months as dollars (mix[].d, lsaD); nothing follows a percent
  // or the curve, so a line only moves when its dollars are typed. A month with no dollars is $0.
  const fx = P.base === 'budget' && P.fix === 'dollars';
  const nb = P.base === 'budget', mediaSum = mediaM.reduce((a, b) => a + b, 0), wM = M.map(i => mediaSum > 0 ? mediaM[i] / mediaSum : 0);
  const d12 = (d) => Array.isArray(d) && d.length === 12 ? d.map(v => v == null || v === '' ? null : n(v)) : null;
  const lsaP = n(P.lsaP), lsaD = nb ? d12(P.lsaD) : null;
  // Google Local Services can be taken off the plan like any channel (per Isaac, Dec 14 2026): lsaOff = no dollars, no line.
  const lsa0 = nb ? M.map(i => lsaD && lsaD[i] != null ? lsaD[i] : fx ? 0 : budget * lsaP / 100 * wM[i]) : M.map(i => mediaM[i] * (lsaBm ? n(P.lsaSm[i]) : lsaS) / 100), lsa = P.lsaOff === true ? M.map(() => 0) : lsa0, lsaYear = lsa.reduce((a, b) => a + b, 0);
  const lsaPct = nb ? M.map(i => mediaM[i] > 0 ? lsa[i] / mediaM[i] * 100 : 0) : (lsaBm ? P.lsaSm.map(n) : M.map(() => lsaS));
  const poolM = M.map(i => mediaM[i] - lsa[i]), pool = poolM.reduce((a, b) => a + b, 0);
  const mixSum = (P.mix || []).reduce((a, r) => a + (Array.isArray(r.sm) && r.sm.length === 12 ? 0 : n(r.s)), 0);
  // A channel's share of the pool is either ONE percent for the year (every month the same share, so its dollars follow
  // the seasonal curve) or a percent typed FOR EACH MONTH (per Isaac, Dec 1 — "I just need to adjust who is getting the
  // budget and when", reallocating month over month on performance). A by-month channel carries twelve percents in
  // mix[].sm; its dollars are still that month's pool × the percent, so they move with the goal like everything else.
  const rows = (P.mix || []).map(r => {
    if (nb) { const d = d12(r.d), m = M.map(i => d && d[i] != null ? d[i] : fx ? 0 : budget * n(r.p) / 100 * wM[i]), y = m.reduce((a, b) => a + b, 0);
      return { n: _mkpShortName(r.n), ch: r.ch || '', bm: false, sm: null, p: n(r.p), d, s: pool > 0 ? y / pool * 100 : 0, m }; }
    const bm = Array.isArray(r.sm) && r.sm.length === 12, sm = bm ? r.sm.map(n) : null;
    return { n: _mkpShortName(r.n), ch: r.ch || '',   // shown short (per Isaac, Nov 25 + Dec 1), whatever the saved plan calls it
      bm, sm, s: bm ? 0 : n(r.s), m: M.map(i => poolM[i] * (bm ? sm[i] : n(r.s)) / 100) }; });
  const goal = M.map(i => n(P.target) * curve[i]);
  const subs = goal.map(g => n(P.acv) > 0 ? g / n(P.acv) : 0), leads = subs.map(s => n(P.close) > 0 ? s / n(P.close) : 0);
  const total = M.map(i => fee[i] + lsa[i] + rows.reduce((a, r) => a + r.m[i], 0));
  // Left over (per Isaac, Nov 25): the part of the flexible pool no channel has taken. Negative = the channels add
  // up to more than the pool, i.e. over budget. total above is what is actually assigned.
  const left = M.map(i => poolM[i] - rows.reduce((a, r) => a + r.m[i], 0)), leftYear = left.reduce((a, b) => a + b, 0);
  // Share of each month's pool the channels have taken (100% = fully assigned; over 100% = over budget that month).
  const usedM = M.map(i => poolM[i] > 0 ? (poolM[i] - left[i]) / poolM[i] : null), usedYear = pool > 0 ? (pool - leftYear) / pool : null;
  // What the spend buys (per Isaac, Nov 25): each channel's dollars ÷ the cost typed for it. Most channels are paid
  // per LEAD, so they buy leads, and leads × the close rate are sales. A channel paid per JOB (ElectGen, $250 a job)
  // buys sales directly and no counted leads. A channel with no cost typed buys nothing here, and is named so the
  // totals are not read as complete.
  // A per-lead channel with no cost typed uses LAST year's actual cost per lead for that channel (L, by app channel:
  // QuickBooks spend ÷ Pest AI leads), so every channel buys leads and the totals are whole (per Isaac, Dec 9: "that's
  // one thing we really need to drill down on too is the amount of leads we are buying"). cplAuto marks those; a
  // typed cost always wins. No typed cost and no last-year figure = still not counted, and named in noCpl.
  const autoOf = (ch) => L && ch && L[ch] > 0 ? Number(L[ch]) : 0;
  (P.mix || []).forEach((r, j) => { const t = n(r.cpl), per = r.per === 'job' ? 'job' : 'lead', a = per === 'lead' ? autoOf(rows[j].ch) : 0; rows[j].cpl = t > 0 ? t : a; rows[j].cplAuto = !(t > 0) && a > 0; rows[j].per = per; });
  const lsaTyped = n(P.lsaCpl), lsaCplAuto = !(lsaTyped > 0) && autoOf(MKP_LSA_CH) > 0, lsaCpl = lsaTyped > 0 ? lsaTyped : autoOf(MKP_LSA_CH);
  // Cost rise (per Isaac, Dec 4 — spend does not scale in a straight line): the cost per lead typed for a channel is its
  // cost at LAST year's spend. Each time the channel's planned spend doubles over last year's actual spend (B, by app
  // channel, from QuickBooks) the cost goes up by P.creep percent: cost × (1 + creep) ^ log2(planned ÷ last year).
  // 0% (the default), no last-year spend, or a channel at or under last year's spend = the cost as typed. Per-job
  // channels are a fixed price a job, so they do not rise.
  const creep = MKP_SCALE_RISE, chYear = {};   // built in; an older plan's typed P.creep is no longer read
  rows.forEach(r => { if (r.ch) chYear[r.ch] = (chYear[r.ch] || 0) + r.m.reduce((a, b) => a + b, 0); });
  const multOf = (ch, yr) => B && ch && B[ch] > 0 && yr > 0 ? yr / B[ch] : null;
  const riseOf = (mult) => creep > 0 && mult > 1 ? Math.pow(1 + creep, Math.log2(mult)) : 1;
  rows.forEach(r => { r.mult = multOf(r.ch, chYear[r.ch]); r.cplEff = r.per === 'lead' ? r.cpl * riseOf(r.mult) : r.cpl; });
  const lsaMult = multOf(MKP_LSA_CH, lsaYear);
  // Cost per lead MONTH BY MONTH (per Isaac, Dec 22 2026: "turn this into a month over month table ... i can input the cost per
  // lead for these channels, default to using historical month over month data"). Each month of a channel reads, in order:
  // the cost typed for that month (mix[].cplm[i], lsaCplm[i]); that calendar month's actual cost per lead in the history
  // window (LM, QuickBooks spend ÷ Pest AI leads, per-lead channels; for a 2027 plan that is Jan–Nov 2026 and Dec 2025);
  // the cost typed for the whole year (mix[].cpl, lsaCpl); the history window's average (L). src says which. Per Isaac,
  // Dec 22 2026: "lets use 2026 data for the channels where we can ... month over month cost per lead information instead
  // of the yearly column", so a month with history outranks the year box, which now fills only the months history lacks.
  // The cost rise applies on top, as before.
  // A 2026 month's actual cost per lead is used only when it is within half to twice the channel's reference (the year typed,
  // else the window's average): a month far off is a data quirk, not a cost to plan on (per Isaac, Dec 23 2026: "fix any
  // math related things" — Angi's July read $1 a lead and bought ~11,500 leads on $11,500; LSA's April $1,776). Such a month
  // falls back to the year / average like a month with no history.
  const _histOk = (h, ref) => !(ref > 0) || (h >= ref / 2 && h <= ref * 2);
  const _cm = (typed, yearTyped, ch, per, avg, mult) => M.map(i => { const t = typed && typed[i] > 0 ? typed[i] : 0, h0 = per === 'lead' && LM && ch && LM[ch] && LM[ch][i] > 0 ? Number(LM[ch][i]) : 0, h = h0 > 0 && _histOk(h0, yearTyped > 0 ? yearTyped : (avg > 0 ? avg : (L && ch && L[ch] > 0 ? Number(L[ch]) : 0))) ? h0 : 0;
    const c = t > 0 ? t : h > 0 ? h : yearTyped > 0 ? yearTyped : avg; return { c, src: t > 0 ? 'month' : h > 0 ? 'hist' : yearTyped > 0 ? 'year' : avg > 0 ? 'avg' : '', eff: per === 'lead' ? c * riseOf(mult) : c }; });
  rows.forEach((r, j) => { const R = (P.mix || [])[j] || {}, yT = n(R.cpl); const cm = _cm(d12(R.cplm), yT, r.ch, r.per, yT > 0 || r.per !== 'lead' ? 0 : autoOf(r.ch), r.mult);
    r.cplM = cm.map(x => x.c); r.cplSrc = cm.map(x => x.src); r.cplEffM = cm.map(x => x.eff); });
  const _lsaCm = _cm(d12(P.lsaCplm), lsaTyped, MKP_LSA_CH, 'lead', lsaTyped > 0 ? 0 : autoOf(MKP_LSA_CH), lsaMult);
  const lsaCplM = _lsaCm.map(x => x.c), lsaCplSrc = _lsaCm.map(x => x.src), lsaCplEffM = _lsaCm.map(x => x.eff);
  // The year's cost per lead the rest of the page shows = the year's spend ÷ the year's leads at the monthly costs.
  const _yEff = (m, eff, fallback) => { let sp = 0, ld = 0; M.forEach(i => { if (eff[i] > 0) { sp += m[i]; ld += m[i] / eff[i]; } }); return ld > 0 ? sp / ld : fallback; };
  rows.forEach(r => { if (r.per === 'lead') r.cplEff = _yEff(r.m, r.cplEffM, r.cplEff); if (!(r.cpl > 0) && r.cplM.some(v => v > 0)) { r.cpl = r.cplEff; r.cplAuto = true; } });
  const lsaCplEff = _yEff(lsa, lsaCplEffM, lsaCpl * riseOf(lsaMult));
  // Lead-to-service rate by channel (per Isaac, Dec 9): a channel reads at its own actual rate (K, by app channel:
  // new sales ÷ leads) where there is one, and at the plan's blended rate otherwise. A $30 lead that closes at 8% costs
  // more a sale than a $60 lead that closes at 20%, so the ROAS and the sales a channel buys follow its own rate.
  const closeOf = (ch) => K && ch && K[ch] > 0 ? Number(K[ch]) : n(P.close);
  // A rate typed for a channel wins over both (per Isaac, Dec 10 2026, What the spend buys: mix[].cr, lsaCr, as fractions).
  rows.forEach((r, j) => { const t = n(((P.mix || [])[j] || {}).cr); r.closeTyped = t > 0; r.close = t > 0 ? t : closeOf(r.ch); r.closeAuto = !(t > 0) && !!(K && r.ch && K[r.ch] > 0); });
  const lsaCrT = n(P.lsaCr), lsaCloseTyped = lsaCrT > 0, lsaClose = lsaCloseTyped ? lsaCrT : closeOf(MKP_LSA_CH), lsaCloseAuto = !lsaCloseTyped && !!(K && K[MKP_LSA_CH] > 0);
  const buys = M.map(i => (lsaCplEffM[i] > 0 ? lsa[i] / lsaCplEffM[i] : 0) + rows.reduce((a, r) => a + (r.cplEffM[i] > 0 && r.per === 'lead' ? r.m[i] / r.cplEffM[i] : 0), 0));
  // Projected revenue from the cost typed (per Isaac, Dec 4 — one lever for diminishing returns, not two): a channel
  // with a cost buys leads (spend ÷ cost, after any cost rise) × the lead-to-service rate × the contract value, or for
  // a per-job channel jobs × the contract value. Its ROAS is then an output (revenue ÷ spend) and falls as the cost
  // rises. null = no cost typed: the page falls back to spend × the ROAS benchmark for that channel.
  const revFrom = (m, cost, per, cl) => cost.some(c => c > 0) ? m.map((v, i) => cost[i] > 0 ? v / cost[i] * (per === 'job' ? 1 : cl) * n(P.acv) : 0) : null;
  const roasFrom = (rev, m) => { if (!rev) return null; const sp = m.reduce((a, b) => a + b, 0); return sp > 0 ? rev.reduce((a, b) => a + b, 0) / sp : null; };
  rows.forEach(r => { r.rev = revFrom(r.m, r.cplEffM, r.per, r.close); r.roasOut = roasFrom(r.rev, r.m); r.leadsM = M.map(i => r.per === 'lead' && r.cplEffM[i] > 0 ? r.m[i] / r.cplEffM[i] : 0); });
  const lsaRev = revFrom(lsa, lsaCplEffM, 'lead', lsaClose), lsaRoas = roasFrom(lsaRev, lsa), lsaLeadsM = M.map(i => lsaCplEffM[i] > 0 ? lsa[i] / lsaCplEffM[i] : 0);
  const jobs = M.map(i => rows.reduce((a, r) => a + (r.cplM[i] > 0 && r.per === 'job' ? r.m[i] / r.cplM[i] : 0), 0));
  const buysSales = M.map(i => (lsaCplEffM[i] > 0 ? lsa[i] / lsaCplEffM[i] * lsaClose : 0) + rows.reduce((a, r) => a + (r.cplEffM[i] > 0 && r.per === 'lead' ? r.m[i] / r.cplEffM[i] * r.close : 0), 0) + jobs[i]);
  const noCpl = [...(lsaCplM.some(v => v > 0) ? [] : ['Google Local Services']), ...rows.filter(r => !r.cplM.some(v => v > 0) && r.s > 0).map(r => r.n)];
  // Wages and incentives (per Isaac, Dec 1 — projected beside the media, as their own table, outside the marketing
  // ratio). Everything is typed: reps by month × pay per rep a month, plus an optional percent of the month's new-revenue
  // goal, and incentives by month. Nothing here is a pay rule; it is a projection to set the actuals against.
  // Defaults (per Isaac, Dec 1): wages project at 15% of new revenue and incentives at 1%, by month off the goal.
  // A reps × pay figure can be added on top, and any month's incentives can be typed over the percent.
  const LB = P.labor || {}, reps = M.map(i => n((LB.reps || [])[i]));
  const comm = LB.comm != null && LB.comm !== '' ? n(LB.comm) : 15, incPct = LB.incPct != null && LB.incPct !== '' ? n(LB.incPct) : 1;
  const incTyped = M.map(i => { const x = (LB.inc || [])[i]; return x == null || x === '' ? null : n(x); });
  const incP = M.map(i => incTyped[i] != null ? incTyped[i] : goal[i] * incPct / 100);
  const wagesP = M.map(i => reps[i] * n(LB.wage) + goal[i] * comm / 100), laborP = M.map(i => wagesP[i] + incP[i]);
  const v = { lsaCplM, lsaCplSrc, lsaCplEffM, lsaLeadsM, lsaClose, lsaCloseAuto, lsaCloseTyped, lsaCplAuto, lsaRev, lsaRoas, creep, lsaCplEff, lsaMult, offices, offLeft, offRestM, phW, dem, lsaPct, lsaBm, lsaS, lab: { reps, wage: n(LB.wage), comm, incPct, incTyped, wagesP, incP, laborP }, usedM, usedYear, fixed, feeMonth, feeVaries, media, mediaM, curve, curveSum, lsa, lsaYear, nb, lsaP, lsaD, wM, budget, feeYear, pool, poolM, rows, mixSum, left, leftYear, goal, subs, leads, fee, total, buys, jobs, buysSales, noCpl, lsaCpl,
    fxSp: goal.map(g => g * n(P.ratio)),   // the month's marketing spend from the assumptions alone (spend share × the goal): the Seasonal curve card
    mediaRatio: n(P.target) > 0 ? (budget - feeYear) / n(P.target) : null };   // media (no agency fee) ÷ new revenue — the bar a channel is read against
  mkpCalc._m = { P, B, L, K, LM, v }; return v;
}
// Restate a plan on the one base: every line becomes a percent of the whole marketing budget, with EXACTLY the dollars
// it has today in every month. A line whose months already sit on the media curve keeps no typed months; one that does
// not (a share that was set month by month, or Local Services moving under it) carries its twelve months as typed
// dollars. Returns the same object when there is nothing to restate. Never saves: the Media Plan page restates what
// it shows, and the plan is stored in the new form the next time anything on it is changed.
const _mkpBaseMemo = new WeakMap();
function mkpToBudgetBase(P) {
  if (!P || P.base === 'budget') return P;
  if (_mkpBaseMemo.has(P)) return _mkpBaseMemo.get(P);
  const C = mkpCalc(P); if (!C || !(C.budget > 0)) return P;
  const tot = C.mediaM.reduce((a, b) => a + b, 0), w = C.mediaM.map(v => tot > 0 ? v / tot : 0), c2 = (v) => Math.round(v * 100) / 100;
  const restate = (m) => { const y = m.reduce((a, b) => a + b, 0), p = y / C.budget * 100; return { p, d: m.some((v, i) => Math.abs(v - C.budget * p / 100 * w[i]) > 0.5) ? m.map(c2) : null }; };
  const N = JSON.parse(JSON.stringify(P)), A = restate(C.lsa);
  N.lsaP = A.p; if (A.d) N.lsaD = A.d; else delete N.lsaD; delete N.lsaSm; delete N.lsaS;
  N.mix = (N.mix || []).map((r, j) => { const R = restate(C.rows[j].m), o = Object.assign({}, r, { p: R.p }); delete o.s; delete o.sm; if (R.d) o.d = R.d; else delete o.d; return o; });
  N.base = 'budget'; _mkpBaseMemo.set(P, N); return N;
}
// Restate a plan in fixed dollars: every line keeps EXACTLY the dollars it has today in every month, held as dollars
// instead of a percent of the budget. Returns the same object when it is already in dollars. Never saves: the Media
// Plan page restates what it shows, and the plan is stored this way the next time anything on it is changed.
const _mkpFixMemo = new WeakMap();
function mkpToDollars(P) {
  if (!P || P.fix === 'dollars') return P;
  if (_mkpFixMemo.has(P)) return _mkpFixMemo.get(P);
  const B = mkpToBudgetBase(P); if (!B || B.base !== 'budget') return P;
  const C = mkpCalc(B); if (!C) return P;
  const c2 = (v) => Math.round((Number(v) || 0) * 100) / 100, N = JSON.parse(JSON.stringify(B));
  N.lsaD = C.lsa.map(c2); N.mix = (N.mix || []).map((r, j) => Object.assign({}, r, { d: C.rows[j].m.map(c2) }));
  N.fix = 'dollars'; _mkpFixMemo.set(P, N); return N;
}
// Even numbers (per Isaac, Dec 14 2026: "i like just having even numbers ... I think I just want to round up on the app
// cause their estimates are just estimates"). The Media calendar works in $500 steps with no button to press: a plan in
// fixed dollars is restated once with every channel month at the nearest $500 and every Google Local Services month
// rounded UP to the next $500 (the agency's by-month figures are estimates), and from then on whatever is typed in a
// month snaps to the nearest $500. Returns the same object when it is already even. Never saves: stored on the next change.
const MKP_STEP = 500, _mkpEvenMemo = new WeakMap();
function mkpSnap(x) { return x == null || x === '' ? null : Math.round((Number(x) || 0) / MKP_STEP) * MKP_STEP; }
function mkpEven(P) {
  if (!P || P.fix !== 'dollars' || P.even === true) return P;
  if (_mkpEvenMemo.has(P)) return _mkpEvenMemo.get(P);
  const N = JSON.parse(JSON.stringify(P)), up = (v) => v == null || v === '' ? null : Math.ceil((Number(v) || 0) / MKP_STEP - 1e-9) * MKP_STEP;
  if (Array.isArray(N.lsaD)) N.lsaD = N.lsaD.map(up);
  N.mix = (N.mix || []).map(r => Array.isArray(r.d) ? Object.assign({}, r, { d: r.d.map(mkpSnap) }) : r);
  N.even = true; _mkpEvenMemo.set(P, N); return N;
}
// The plan's ROAS follows its spend percent (per Isaac, Dec 14 2026: "make it follow the Spend %"): new revenue \u00f7
// marketing spend = 1 \u00f7 the Marketing spend \u00f7 new revenue lever (45% is 2.22x). It is no longer typed, so the two
// cannot disagree. A plan with no spend percent falls back to the ROAS it has saved, then 2.5x.
function mkpRoasOf(P) { const r = Number(P && P.ratio); return r > 0 ? 1 / r : (Number(P && P.roas) > 0 ? Number(P.roas) : 2.5); }
// Fit to budget (per Isaac, Dec 14 2026): after the goal or the spend percent moves, scale every channel's months so
// each month's channels take exactly that month's media pool less Google Local Services (which is left as it is),
// then round to `step` without going over (mkpRoundPlan). Each channel keeps its share of the month. A month with
// nothing on any channel is left empty. Returns { lsaD, d }. Pure.
function mkpFitPlan(P, step) {
  const F = mkpToDollars(P), C = mkpCalc(F); if (!C) return null;
  const N = JSON.parse(JSON.stringify(F)), cur = Array.from({ length: 12 }, (_, i) => C.rows.reduce((a, r) => a + r.m[i], 0));
  (N.mix || []).forEach((t, j) => { t.d = C.rows[j].m.map((v, i) => { const cap = C.mediaM[i] - C.lsa[i]; return cap <= 0 ? 0 : cur[i] > 0 ? v * cap / cur[i] : v; }); });
  N.lsaD = C.lsa.slice(); N.fix = 'dollars';
  return mkpRoundPlan(N, step || 500, null);
}
// Google Local Services by month from the RIDD 2027 Media & Spend Calendar sheet (the dollars the plan was first built on).
const MKP_LSA_SHEET_2027 = [12708, 12263, 22565, 46428, 52655, 71550, 105217, 91744, 64054, 53375, 31625, 15250];
// Round every channel's months to the nearest `step` dollars without going over budget (per Isaac, Dec 14 2026: "round
// these numbers off to the nearest $500 ... without going over budget ... we have LSA budget from that sheet, use that
// first"). Google Local Services is placed first, at lsaM when given (else left as it is) and never rounded. Each
// channel month is then rounded to the nearest step. A month whose channels come to more than its media pool less
// Local Services is brought back under by taking one step off the channels that were rounded up the most, in turn.
// Returns { lsaD, d: [twelve months per mix line] }. Pure.
function mkpRoundPlan(P, step, lsaM) {
  const F = mkpToDollars(P), C = mkpCalc(F); if (!C) return null;
  step = Number(step) > 0 ? Number(step) : 500;
  const lsaD = Array.isArray(lsaM) && lsaM.length === 12 ? lsaM.map(v => Number(v) || 0) : C.lsa.slice();
  const d = C.rows.map(r => r.m.map(v => Math.round((v || 0) / step) * step));
  for (let i = 0; i < 12; i++) { const cap = C.mediaM[i] - lsaD[i];
    for (let g = 0; g < 500; g++) { const tot = d.reduce((a, r) => a + r[i], 0); if (tot <= cap + 0.5) break;
      const ord = d.map((r, j) => j).filter(j => d[j][i] >= step).sort((a, b) => (d[b][i] - C.rows[b].m[i]) - (d[a][i] - C.rows[a].m[i]) || d[b][i] - d[a][i]);
      if (!ord.length) break; let over = tot - cap;
      for (const j of ord) { if (over <= 0.5) break; d[j][i] -= step; over -= step; } } }
  return { lsaD, d };
}
// The plan's dollars for one app channel in one month — what mkbBudgetOf falls back to.
function mkpBudgetFor(ym, k) {
  const P = mkpPlan(String(ym).slice(0, 4)); if (!P) return null;
  const C = mkpCalc(P), i = Number(String(ym).slice(5, 7)) - 1; if (!C || !(i >= 0 && i < 12)) return null;
  let v = 0;
  if (k === MKP_LSA_CH) v = C.lsa[i]; else if (k === _mkpAgencyCh()) v = C.fee[i]; else for (const r of C.rows) if (r.ch && r.ch === k) v += r.m[i];
  return v > 0 ? Math.round(v) : null;
}
// Last year's actual spend by app channel (QuickBooks, as allocated on the Spend tab): the baseline the cost rise is
// measured against. null when QuickBooks spend is not loaded. The same object comes back while the figures are the same.
function mkpSpendBase(year) {
  if (typeof mklMonth !== 'function') return null;
  const out = {}; let any = false;
  for (let m = 1; m <= 12; m++) { let D = null; try { D = mklMonth((Number(year) - 1) + '-' + String(m).padStart(2, '0')); } catch (e) { D = null; }
    if (!D || !D.hasSpend || !D.ch) continue; any = true; for (const k in D.ch) out[k] = (out[k] || 0) + (D.ch[k].spend || 0); }
  if (!any) return null;
  const key = year + '|' + Object.keys(out).sort().map(k => k + ':' + Math.round(out[k])).join(',');
  if (mkpSpendBase._m && mkpSpendBase._m.key === key) return mkpSpendBase._m.v;
  mkpSpendBase._m = { key, v: out }; return out;
}
// What the plan reads from history (per Isaac, Dec 9: "use historical data to project how much organic revenue will
// bring in"). One window for all three: the 12 closed months before the plan year starts, or before this month if the
// plan year is still ahead (a plan for 2027 opened in December 2026 reads Dec 2025 – Nov 2026, so a half-finished
// month is never in it). By app channel, from the same month reads the Dashboard uses:
//   cpl    QuickBooks spend ÷ Pest AI leads, over the months that have both;
//   close  new sales ÷ leads, only with MKP_HIST_MIN_LEADS or more leads and a rate no higher than MKP_HIST_MAX_CLOSE
//          (a channel whose leads are barely tracked would otherwise read as a miracle);
//   org    new revenue and sales from the channels that had NO spend in the window: Organic, referrals and the rest.
// null when nothing is loaded. The same objects come back while the figures are the same (mkpCalc keys on them).
const MKP_HIST_MIN_LEADS = 50, MKP_HIST_MAX_CLOSE = 0.6;
function mkpHist(year, now) {
  if (typeof mklMonth !== 'function') return null;
  now = now || new Date(); const pad = (x) => String(x).padStart(2, '0');
  const cur = now.getFullYear() + '-' + pad(now.getMonth() + 1), jan = Number(year) + '-01', end = cur < jan ? cur : jan;
  const yms = []; { let y = Number(end.slice(0, 4)), m = Number(end.slice(5, 7)); for (let k = 0; k < 12; k++) { m--; if (m < 1) { m = 12; y--; } yms.unshift(y + '-' + pad(m)); } }
  const sp = {}, ld = {}, sl = {}, cv = {}, spB = {}, ldB = {}, cplM = {}; let nSpend = 0, nAny = 0;
  for (const ym of yms) { let D = null; try { D = mklMonth(ym); } catch (e) { D = null; } if (!D || !D.ch) continue; nAny++; if (D.hasSpend) nSpend++;
    for (const k in D.ch) { const c = D.ch[k]; sl[k] = (sl[k] || 0) + (c.s || 0); cv[k] = (cv[k] || 0) + (c.cv || 0);
      if (D.hasSpend) sp[k] = (sp[k] || 0) + (c.spend || 0); if (D.hasLeads) ld[k] = (ld[k] || 0) + (c.leads || 0);
      if (D.hasSpend && D.hasLeads) { spB[k] = (spB[k] || 0) + (c.spend || 0); ldB[k] = (ldB[k] || 0) + (c.leads || 0);
        // that calendar month's own cost per lead (the Cost per lead table's default for the month, per Isaac, Dec 22 2026)
        if ((c.spend || 0) >= 1 && c.leads > 0) (cplM[k] || (cplM[k] = Array(12).fill(null)))[Number(ym.slice(5, 7)) - 1] = c.spend / c.leads; } } }
  if (!nAny) return null;
  const cpl = {}, close = {}; let rev = 0, sales = 0; const names = [];
  for (const k in spB) if (spB[k] > 0 && ldB[k] > 0) cpl[k] = spB[k] / ldB[k];
  for (const k in ld) if (ld[k] >= MKP_HIST_MIN_LEADS && sl[k] > 0 && sl[k] / ld[k] <= MKP_HIST_MAX_CLOSE) close[k] = sl[k] / ld[k];
  if (nSpend) for (const k in cv) if (!((sp[k] || 0) >= 1) && cv[k] > 0) { rev += cv[k]; sales += sl[k] || 0; names.push(k); }
  const key = [year, yms[0], yms[11], JSON.stringify(cplM), Object.keys(cpl).sort().map(k => k + ':' + cpl[k].toFixed(2)).join(','), Object.keys(close).sort().map(k => k + ':' + close[k].toFixed(4)).join(','), Math.round(rev), sales, nSpend].join('|');
  if (mkpHist._m && mkpHist._m.key === key) return mkpHist._m.v;
  const v = { from: yms[0], to: yms[11], cplM: Object.keys(cplM).length ? cplM : null, cpl: Object.keys(cpl).length ? cpl : null, close: Object.keys(close).length ? close : null, org: nSpend ? { rev, sales, names: names.sort() } : null };
  mkpHist._m = { key, v }; return v;
}
// Actual cost per lead by channel over a chosen window (per Isaac, Dec 18 2026: spend ÷ leads from the Pest AI integration,
// trailing 12 months by default, "if we dont have 12 months of data, can we at least use what we DO have"). Only CLOSED months
// count (the running month is partial). per: 't12' = the last 12 closed months, 'ytd' = the plan year's closed months so far,
// 'py' = the year before the plan's, or 'YYYY-MM' = one month. Each month brings what it has: spend counts from months with
// spend loaded, leads from months with leads, and the cost per lead only from months with BOTH, so a month missing one side
// cannot skew it. Leads are the app's lead count (every paid touch, see mkpAllLeads), not opportunities.
// -> { label, months (closed months in the window), nSpend, nLeads, nBoth, from, to, ch: { channel: { spend, leads, cpl, spB, ldB, bad: [ym...] } } } or null.
function mkpCplActuals(per, year, now) {
  if (typeof mklMonth !== 'function') return null;
  now = now || new Date(); const pad = (x) => String(x).padStart(2, '0'), cur = now.getFullYear() + '-' + pad(now.getMonth() + 1);
  const shift = (ym, d) => { let y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) + d; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + pad(m); };
  let yms = [], label = '';
  if (/^\d{4}-\d{2}$/.test(per)) { yms = [per]; label = per; }
  else if (per === 'ytd') { for (let m = 1; m <= 12; m++) yms.push(Number(year) + '-' + pad(m)); label = 'Year to date'; }
  else if (per === 'py') { for (let m = 1; m <= 12; m++) yms.push((Number(year) - 1) + '-' + pad(m)); label = String(Number(year) - 1); }
  else { for (let k = 12; k >= 1; k--) yms.push(shift(cur, -k)); label = 'Trailing 12 months'; }
  yms = yms.filter(ym => ym < cur);
  const ch = {}; let nSpend = 0, nLeads = 0, nBoth = 0, from = '', to = '', months = 0;
  for (const ym of yms) { let D = null; try { D = mklMonth(ym); } catch (e) { D = null; } if (!D || !D.ch) continue; months++; if (!from) from = ym; to = ym;
    if (D.hasSpend) nSpend++; if (D.hasLeads) nLeads++; if (D.hasSpend && D.hasLeads) nBoth++;
    for (const k in D.ch) { const c = D.ch[k], o = ch[k] || (ch[k] = { spend: 0, leads: 0, spB: 0, ldB: 0, bad: [] });
      if (D.hasSpend) o.spend += c.spend || 0; if (D.hasLeads) o.leads += c.leads || 0;
      if (D.hasSpend && D.hasLeads) { o.spB += c.spend || 0; o.ldB += c.leads || 0; if ((c.spend || 0) >= 1 && !(c.leads > 0)) o.bad.push(ym + ':nolead'); else if (!((c.spend || 0) >= 1) && c.leads > 0 && k !== 'Organic') o.bad.push(ym + ':nospend'); } } }
  for (const k in ch) ch[k].cpl = ch[k].spB > 0 && ch[k].ldB > 0 ? ch[k].spB / ch[k].ldB : null;
  return { label, months, nSpend, nLeads, nBoth, from, to, ch };
}
// Last year's actuals for the Media Plan's assumption boxes (per Isaac, Dec 9: "on the projection assumptions, can you show
// the prior year actuals ... where all those small little descriptions are"). From mklMonth, month by month for the
// year before the plan's: new revenue and sales (Office Staff, as the dashboard counts them), Pest AI leads,
// QuickBooks spend, and the wages and incentives typed on the Spend tab. Each rate only uses the months that have both
// of its sides loaded, so a month with revenue and no spend yet cannot flatter a ratio.
// → { year, months, through, rev, roas, acv, close, ratio, wages, inc } (a field is null when its data is not in), or null.
function mkpPriorActuals(year, now) {
  if (typeof mklMonth !== 'function') return null;
  const py = Number(year) - 1; now = now || new Date(); const curYm = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  let rev = 0, sales = 0, months = 0, through = '', revS = 0, spend = 0, lead = 0, saleL = 0, revW = 0, wages = 0, inc = 0;
  for (let m = 1; m <= 12; m++) { const ym = py + '-' + String(m).padStart(2, '0'); if (ym > curYm) break; let D = null; try { D = mklMonth(ym); } catch (e) { D = null; }
    if (!D || !(D.s > 0 || D.cv > 0)) continue; months++; through = ym; rev += D.cv || 0; sales += D.s || 0;
    if (D.hasSpend && D.spend > 0) { revS += D.cv || 0; spend += D.spend; }
    if (D.hasLeads && D.leads > 0) { lead += D.leads; saleL += D.s || 0; }
    if (D.hasLabor) { revW += D.cv || 0; wages += D.wages || 0; inc += D.incentives || 0; } }
  if (!months) return null;
  return { year: py, months, through, rev, roas: spend > 0 ? revS / spend : null, acv: sales > 0 ? rev / sales : null, close: lead > 0 ? saleL / lead : null, ratio: revS > 0 && spend > 0 ? spend / revS : null,
    wages: revW > 0 && wages > 0 ? wages / revW : null, inc: revW > 0 && inc > 0 ? inc / revW : null };
}
function mkpPlanChannels(year) { const P = mkpPlan(year); if (!P) return []; return [...new Set([MKP_LSA_CH, _mkpAgencyCh(), ...(P.mix || []).map(r => r.ch).filter(Boolean)])]; }

// Plan against actuals for the year so far, by channel — shown on the Dashboard as Channel metrics → Year to date
// (per Isaac, Nov 25: plan vs actual in one place). Null when the year has no plan or has not started.
// Channel metrics on the Media Plan (per Isaac, Dec 17 2026: "make a SECOND table exactly how you would do it" so it can be compared
// with the calendar, after which the Dashboard's channel table was dropped). It is the table the Dashboard had: a period picker
// (Year to date, or any month so far), Leads, Projected and Actual spend, New sales, New revenue, ACV, Plaibook close rate, ROAS
// against the plan's target, Cost per job, Marketing CAC %, the agency rows under each channel (with the sales CSV) and, for admins,
// the QuickBooks reconciliation strip. Same cells as the Marketing tab (mklMonth / mklRange), so nothing is recalculated here.
function mkpChannelMetricsCard(year) {
  year = Number(year);
  if (typeof mkxProviderPulseCard !== 'function' || typeof mklMonth !== 'function') return null;
  const now = new Date(), cy = now.getFullYear(), last = year < cy ? 11 : year > cy ? -1 : now.getMonth();
  if (last < 0) return null;
  const ymOf = (i) => year + '-' + String(i + 1).padStart(2, '0');
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const per = String(state._mkpCmPer || 'ytd'), isMonth = /^\d{4}-\d{2}$/.test(per) && Number(per.slice(0, 4)) === year && Number(per.slice(5, 7)) - 1 <= last;
  // One table, one dropdown (per Isaac, Dec 17 2026: drop Office metrics from the Dashboard and move what the Media Plan did not
  // have onto this table): By channel is the original Channel metrics card; the other five are the Dashboard's old Office metrics
  // views, built by the same functions on this card's period, so no figure is computed differently.
  const VIEWS = [['ch', 'By channel'], ['br', 'By office'], ['month', 'By month'], ['rep', 'By rep'], ['oc', 'Office \u00d7 channel'], ['trend', 'Trend by month']];
  const view = VIEWS.some(v => v[0] === state._mkpCmView) ? state._mkpCmView : 'ch';
  const ymSel = isMonth ? per : ymOf(last), rangeLbl = 'Jan\u2013' + MON[last].slice(0, 3) + ' ' + year;
  let card = null;
  try {
    if (view === 'ch') {
      if (isMonth) card = mkxProviderPulseCard(per);
      else if (typeof mklRange === 'function') card = mkxProviderPulseCard(ymOf(last), mklRange(year, last, 0), rangeLbl);
    } else {
      const cur = isMonth ? mklMonth(per) : (typeof mklRange === 'function' ? mklRange(year, last, 0) : null), RNG = isMonth ? null : { label: rangeLbl, year, last, cap: 0, kind: 'ytd', through: ymOf(last) };
      if (cur) {
        if (state._mkxOC) state._mkxOC.span = 'month'; state._mkxPulseSpan = 'month';
        if (view === 'br' || view === 'month' || view === 'rep') { state._mkxSumBy = view; if (typeof mkxSummaryCard === 'function') card = mkxSummaryCard(ymSel, cur, RNG); }
        else if (view === 'oc') { if (typeof mkxOfficeChannelCard === 'function') card = mkxOfficeChannelCard(ymSel, cur, RNG && RNG.label); }
        else if (typeof mklYearGrid === 'function') card = mklYearGrid(ymSel);
        // The old card carried its own table switch and Month / Year to date toggle; this card's two dropdowns replace them.
        if (card && card.firstElementChild) for (const sl of [...card.firstElementChild.querySelectorAll('select')]) { const vs = [...sl.options].map(o => o.value); if (vs.includes('trend') || vs.includes('ytd')) sl.remove(); }
      }
    }
  } catch (e) { card = null; }
  if (!card) return null;
  const opts = [['ytd', 'Year to date']]; for (let i = last; i >= 0; i--) opts.push([ymOf(i), MON[i] + ' ' + year]);
  const sel = el('select', { 'data-mkp-cmper': '1', 'aria-label': 'Period', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', height: '30px', boxSizing: 'border-box' },
    onchange: (e) => { state._mkpCmPer = e.target.value; mountApp(); } }, ...opts.map(([k, l]) => el('option', { value: k, selected: (isMonth ? per : 'ytd') === k }, l)));
  const vsel = el('select', { 'data-mkp-cmview': '1', 'aria-label': 'Table', class: 'rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)', height: '30px', boxSizing: 'border-box' },
    onchange: (e) => { state._mkpCmView = e.target.value; mountApp(); } }, ...VIEWS.map(([k, l]) => el('option', { value: k, selected: view === k }, l)));
  try { const head = card.firstElementChild; head.classList.remove('items-baseline'); head.classList.add('flex', 'items-center', 'gap-3', 'flex-wrap'); if (view === 'ch' || !head.querySelector('.ml-auto')) head.append(el('span', { class: 'ml-auto' })); head.append(vsel, sel); } catch (e) { /* no picker */ }
  card.dataset.arrangeId = 'mkp-cm';
  return card;
}
function mkpProgressCard(year) {
  year = Number(year);
  const P = mkpPlan(year); if (!P || typeof mklMonth !== 'function') return null;
  const C = mkpCalc(P), muted = { color: 'var(--text-muted)' };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const usd = (v) => v == null || !isFinite(v) ? '\u2014' : fmt.usd0(v), int = (v) => v == null || !isFinite(v) ? '\u2014' : fmt.int(Math.round(v));
  const pct = (v, d) => v == null || !isFinite(v) ? '\u2014' : (v * 100).toFixed(d == null ? 1 : d) + '%';
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const th = (t, right, tip) => el('th', { class: 'px-2 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  // ── 3. Progress: plan against actuals for the year so far ──
  const today = new Date(), openYm = typeof _mklYm === 'function' ? _mklYm(today) : '';
  const yms = MON.map((_, i) => year + '-' + String(i + 1).padStart(2, '0'));
  const upto = yms.filter(ym => ym <= openYm);
  let progress;
  if (!upto.length) {
    progress = null;
  } else {
    // Share of each month that has gone by: closed months count whole, the open month by days.
    const part = yms.map(ym => { if (ym > openYm) return 0; if (ym < openYm) return 1; const dim = new Date(year, Number(ym.slice(5, 7)), 0).getDate(); return today.getDate() / dim; });
    const Ds = yms.map(ym => ym <= openYm ? mklMonth(ym) : null);
    const hasSpend = Ds.some(D => D && D.hasSpend);
    const planTo = (m) => m.reduce((a, v, i) => a + v * part[i], 0);
    const actOf = (keys) => { const t = { spend: 0, leads: 0, s: 0, cv: 0 }; for (const D of Ds) { if (!D || !D.ch) continue; for (const k of keys) { const c = D.ch[k]; if (c) { t.spend += c.spend || 0; t.leads += c.leads || 0; t.s += c.s || 0; t.cv += c.cv || 0; } } } return t; };
    const agencyCh = _mkpAgencyCh();
    // Plan rows that read the same app channel are one line here (Search and Performance Max are both "Google Ads" in QuickBooks).
    const groups = new Map();
    for (const r of C.rows) { const key = r.ch || '\u0001new'; const g = groups.get(key) || groups.set(key, { n: r.n, ch: r.ch, m: Array(12).fill(0), names: [] }).get(key); g.names.push(r.n); r.m.forEach((v, i) => { g.m[i] += v; }); }
    for (const g of groups.values()) if (g.names.length > 1 && g.ch) g.n = g.ch + ' (' + g.names.length + ' plan lines)';
    // Channels with spend that the plan does not name are read against what the plan left over.
    { const k0 = '\u0001new', g0 = groups.get(k0) || groups.set(k0, { n: '', ch: '', m: Array(12).fill(0), names: [] }).get(k0); g0.n = 'Channels not in the plan (against Left over)'; C.left.forEach((v, i) => { g0.m[i] += Math.max(0, v); }); }
    const named = new Set([MKP_LSA_CH, agencyCh, ...C.rows.map(r => r.ch).filter(Boolean)]);
    // "New channels & tests" = every channel with spend this year that the plan does not name.
    const otherKeys = [...new Set(Ds.flatMap(D => D && D.ch ? Object.keys(D.ch).filter(k => (D.ch[k].spend || 0) > 0) : []))].filter(k => !named.has(k) && (typeof _mkxShown !== 'function' || _mkxShown(k)));
    const rowsP = [
      { n: 'Google Local Services', m: C.lsa, keys: [MKP_LSA_CH] },
      ...[...groups.values()].map(g => ({ n: g.n, m: g.m, other: !g.ch, keys: g.ch ? [g.ch] : otherKeys, tip: g.ch ? '' : (otherKeys.length ? 'Actuals: ' + otherKeys.join(', ') : 'No spend on a channel outside the plan yet') })),
      { n: C.fixed.length > 1 ? 'Fixed costs (agency fees)' : C.fixed[0] ? C.fixed[0].n : 'Fixed costs', m: C.fee, keys: [agencyCh], fee: true }].map(r => { const a = actOf(r.keys), plan = planTo(r.m);
        const ratio = !r.fee && a.spend > 0 && a.cv > 0 ? a.spend / a.cv : null;
        // The read (derived from the levers, not typed): media ÷ new revenue against the plan's own media ratio.
        const read = r.fee ? null : !hasSpend || !a.spend ? ['No spend yet', 'var(--card-2)', 'var(--text-muted)'] : a.s < 5 ? ['Too little to read', 'var(--card-2)', 'var(--text-muted)']
          : ratio <= C.mediaRatio * 0.85 ? ['Excelling', 'rgba(95,108,91,.12)', '#5F6C5B'] : ratio >= C.mediaRatio * 1.15 ? ['Lagging', 'rgba(220,38,38,.12)', '#DC2626'] : ['On plan', 'var(--card-2)', 'var(--text)'];
        return Object.assign({}, r, { a, plan, ratio, read, used: plan > 0 && hasSpend ? a.spend / plan : null }); });
    const T = rowsP.reduce((t, r) => { t.plan += r.plan; t.spend += r.a.spend; return t; }, { plan: 0, spend: 0 });
    const all = Ds.reduce((t, D) => { if (D) { t.cv += D.cv || 0; t.s += D.s || 0; t.leads += D.leads || 0; } return t; }, { cv: 0, s: 0, leads: 0 });
    const goalTo = planTo(C.goal), subsTo = planTo(C.subs), leadsTo = planTo(C.leads);
    const tile = (label, big, sub2, good) => el('div', { class: 'card p-3 flex flex-col gap-0.5', style: { minWidth: '170px', flex: '1 1 170px' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label), el('div', { class: 'text-xl font-black tabular-nums' }, big),
      el('div', { class: 'text-[11px] tabular-nums', style: { color: good == null ? 'var(--text-muted)' : good ? '#5F6C5B' : '#DC2626', fontWeight: good == null ? '400' : '700' } }, sub2));
    const vsP = (act, plan) => plan > 0 ? Math.round(act / plan * 100) + '% of plan to date (' : '(';
    const through = MON[upto.length - 1] + ' ' + today.getDate();
    const tiles = el('div', { class: 'flex gap-3 flex-wrap' },
      tile('New revenue', usd(all.cv), vsP(all.cv, goalTo) + usd(goalTo) + ')', goalTo > 0 ? all.cv >= goalTo * 0.95 : null),
      tile('Marketing spend', hasSpend ? usd(T.spend) : '—', hasSpend ? vsP(T.spend, T.plan) + usd(T.plan) + ')' : 'QuickBooks has not loaded', null),
      tile('Spend ÷ new revenue', hasSpend && all.cv > 0 ? pct(T.spend / all.cv, 1) : '—', 'plan ' + pct(P.ratio, 1), hasSpend && all.cv > 0 ? T.spend / all.cv <= P.ratio * 1.05 : null),
      tile('New subscriptions', int(all.s), vsP(all.s, subsTo) + int(subsTo) + ' needed)', subsTo > 0 ? all.s >= subsTo * 0.95 : null),
      tile('Leads', int(all.leads), vsP(all.leads, leadsTo) + int(leadsTo) + ' needed)', leadsTo > 0 ? all.leads >= leadsTo * 0.95 : null));
    const tdp = (...kids) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap align-top', style: { borderLeft: '1px solid var(--border)' } }, ...kids);   // ruled cells (per Isaac, Dec 1)
    const small = (t, color) => t ? el('div', { class: 'text-[10px]', style: { color: color || 'var(--text-subtle)' } }, t) : null;
    const bar = (used) => used == null ? null : el('div', { style: { width: '110px', height: '6px', borderRadius: '999px', background: 'var(--card-2)', overflow: 'hidden', margin: '3px 0' } }, el('div', { style: { width: Math.min(100, used * 100) + '%', height: '100%', borderRadius: '999px', background: used > 1.1 ? '#DC2626' : used < 0.7 ? '#A9441F' : '#5F6C5B' } }));
    // The scoreboard, the same six columns as the Month view (per Isaac, Dec 10 2026: "yeah you can do both your suggestions
    // too"): Channel (leads, close % and cost a lead under the name), Spend (bar of the plan to date used), New revenue
    // (sales under it), ROAS on a bar with the plan's target drawn on it, Cost per job, Marketing spend ÷ revenue. Best
    // ROAS first; the channels outside the plan and the fixed costs close the list.
    const _tgt = mkpRoasOf(P), _SC = Math.max(4, _tgt * 1.6);
    const roasBar = (x, strong) => { if (x == null) return el('div', { class: 'font-black' }, '—');
      const w = Math.max(0, Math.min(100, x / _SC * 100)), tk = Math.min(100, _tgt / _SC * 100), col = x >= _tgt ? ['#5F6C5B', 'rgba(95,108,91,.22)'] : x >= _tgt * 0.8 ? ['#A9441F', 'rgba(169,68,31,.22)'] : ['#DC2626', 'rgba(220,38,38,.2)'];
      return el('div', { 'data-cm-roas': x.toFixed(2), class: 'flex items-center', title: x.toFixed(2) + 'x against the ' + _tgt.toFixed(2) + 'x target', style: { gap: '8px', minWidth: '210px' } },
        el('div', { style: { position: 'relative', height: '18px', flex: '1 1 auto', background: 'var(--card-2)', borderRadius: '6px' } },
          el('div', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: w + '%', background: col[1], borderRadius: '6px' } }),
          el('div', { style: { position: 'absolute', top: '-3px', bottom: '-3px', left: 'calc(' + tk + '% - 1px)', width: '2px', background: 'var(--text)' } })),
        el('span', { class: strong ? 'font-black' : 'font-bold', style: { color: col[0], fontSize: '12px', width: '46px', textAlign: 'right', flex: '0 0 auto' } }, x.toFixed(2) + 'x')); };
    const roasOf = (r) => !r.fee && hasSpend && r.a.spend > 0 && r.a.cv > 0 ? r.a.cv / r.a.spend : null;
    const rank = (r) => r.fee ? 2 : r.other ? 1 : 0;
    const ordered = rowsP.slice().sort((a, b) => (rank(a) - rank(b)) || ((roasOf(b) == null ? -1 : roasOf(b)) - (roasOf(a) == null ? -1 : roasOf(a))) || (b.plan - a.plan));
    const line = (name, a, plan, o) => { const used = plan > 0 && hasSpend ? a.spend / plan : null, strong = !!o.strong, fee = !!o.fee;
      const roas = !fee && hasSpend && a.spend > 0 && a.cv > 0 ? a.cv / a.spend : null;
      return el('tr', { class: 'border-t', style: strong ? { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } : { borderColor: 'var(--border)' } },
        el('td', { class: 'px-3 py-2 whitespace-nowrap align-top ' + (strong ? 'font-black' : 'font-semibold'), title: o.tip || '' }, name),
        // Leads in a column of its own (per Isaac, Dec 15 2026); Lead → Serviced and the cost of a lead are on its tooltip.
        tdp(el('div', { 'data-cm-leads': '1', class: 'font-semibold', title: !fee && a.leads > 0 ? (a.s / a.leads * 100).toFixed(0) + '% Lead → Serviced' + (!strong && hasSpend && a.spend > 0 ? ' · ' + usd(a.spend / a.leads) + ' a lead' : '') : '' }, fee ? '—' : int(a.leads || 0))),
        tdp(el('div', { class: 'font-semibold', title: o.year != null ? 'Whole year in the plan: ' + usd(o.year) : '' }, hasSpend && a.spend ? usd(a.spend) : '—'), bar(used),
          small(used != null ? Math.round(used * 100) + '% of ' + usd(plan) + ' plan to date' : 'plan to date ' + usd(plan), used > 1.1 ? '#DC2626' : used != null && used < 0.7 ? '#A9441F' : undefined)),
        tdp(el('div', { class: 'font-semibold' }, fee || !a.cv ? '—' : usd(a.cv)), fee ? null : small(int(a.s || 0) + ' sales' + (a.s && a.cv ? ' · ' + usd(a.cv / a.s) + ' each' : ''))),
        tdp(roasBar(roas, strong)),
        tdp(el('div', { class: 'font-black' }, !fee && hasSpend && a.s > 0 && a.spend > 0 ? usd(a.spend / a.s) : '—')),
        tdp(el('div', { class: 'font-black' }, !fee && hasSpend && a.spend > 0 && a.cv > 0 ? pct(a.spend / a.cv, 1) : '—'), strong ? small('plan ' + pct(P.ratio, 1)) : null)); };
    const table = el('div', { class: 'card overflow-hidden', 'data-arrange-id': 'mkt-provpulse' },
      el('div', { class: 'px-5 py-3 flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, 'Channel metrics · ' + year + ' through ' + through + ' · plan vs actual')),
      el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse', minWidth: '830px' } },
        el('thead', {}, el('tr', {}, th('Channel', false), th('Leads', false, 'Pest AI leads. Hover a number for new sales ÷ leads and spend ÷ leads'), th('Spend', false, 'QuickBooks spend booked this year, against the calendar’s dollars for the months gone by; the open month counts by days'),
          th('New revenue', false, 'Contract value of the new sales, from FieldRoutes by source (last touch)'),
          th('ROAS · line = ' + _tgt.toFixed(2) + 'x target', false, 'New revenue ÷ spend, on a 0 to ' + _SC.toFixed(0) + 'x scale. The line is the Media Plan target. Green = at or above it, amber = within 20% of it, red = below'),
          th('Cost per job', false, 'Marketing spend ÷ new sales'), th('Marketing spend ÷ revenue', false, 'Marketing spend ÷ new revenue. The plan’s media ratio is ' + pct(C.mediaRatio, 1)))),
        el('tbody', {}, ...ordered.map(r => line(r.n, r.a, r.plan, { fee: r.fee, tip: r.tip, year: sum(r.m) })),
          line('Total', { spend: T.spend, leads: all.leads, s: all.s, cv: all.cv }, T.plan, { strong: true, tip: 'Plan and spend are the lines above. Leads, new sales and new revenue are every channel, Organic and unsourced included — the same basis as the target.' })))));
    void tiles; progress = { _mkpTable: table };
  }
  return progress && progress._mkpTable ? progress._mkpTable : null;
}

// Everything on the Media Plan is left-justified (per Isaac, Dec 1): headers, values and the boxes you type in.
// The set Office Staff competitions (per Isaac, Dec 1 — the "Inside Sales Competitions" and "Loyalty Competitions"
// sheets, as corrected that day). Prizes are RIDDCOIN at 1,000 RC = $1. mo = the months it runs (0 = Jan); the cost is
// booked in the last of them. per = the most ONE rep can earn (every rep can earn it); pool = a fixed prize pool for
// the department, whatever the headcount. Each competition starts the first Monday of its first month.
//   RIDDTOPIA      Jan, two weeks of bingo: blackout 150,000 RC a week               → $300 a rep
//   RIDD Madness   Mar, teams of two: 300,000 RC each for 1st, 150,000 RC each for 2nd → $900 a department
//   Las Riddas     May, two weeks: 40,000 RC stake, best case 4x then 4x              → $640 a rep
//   RIDDMANIA      Inside Sales Jun–Jul (company trip, $2,200); Loyalty Jul–Aug (weekend getaway, $1,500)
//   RIDDTOBER FEST Oct, four weeks: 200,000 / 100,000 / 50,000 RC a week               → $1,400 a department
//   10 Days of RIDDMAS  Dec: five days at 25,000 RC and five at 50,000 RC              → $375 a rep
// The annual prizes (Golden Phone, Loyalty Royalty) are a $300 a month stipend paid over the FOLLOWING year, so a
// year's projection carries the stipends won the year before.
const MKP_COMPS = [
  { k: 'riddtopia', n: 'RIDDTOPIA', short: 'Riddtopia', team: 'both', mo: [0], per: 300 },
  { k: 'madness', n: 'RIDD Madness', short: 'Madness', team: 'both', mo: [2], pool: 900 },
  { k: 'lasriddas', n: 'Las Riddas', short: 'Las Riddas', team: 'both', mo: [4], per: 640 },
  { k: 'riddmania_is', n: 'RIDDMANIA (Inside Sales)', short: 'Riddmania', team: 'is', mo: [5, 6], pool: 2200 },
  { k: 'riddmania_loy', n: 'RIDDMANIA (Loyalty)', short: 'Riddmania', team: 'loy', mo: [6, 7], pool: 1500 },
  { k: 'riddtober', n: 'RIDDTOBER FEST', short: 'Riddtober', team: 'both', mo: [9], pool: 1400 },
  { k: 'riddmas', n: 'RIDDMAS', short: 'Riddmas', team: 'both', mo: [11], per: 375 },
];
const MKP_STIPEND_MONTH = 300;
// Projected competition cost by month. isN / loyN = active reps in each department; hits = { competition key: the
// share of its full payout expected, 0–100 } (per Isaac, Dec 1 — "some competitions we are guaranteed to payout 100%
// but others we only pay out 50% or so"; 100 when not set, and it applies to prize pools as well as per-rep prizes);
// stipends = how many annual winners are being paid this year (0–2). booked[i] = the competition whose cost lands in
// month i (one a month at most).
// amts = { competition key: its prize for THIS plan } (per Isaac, Dec 9: "click on the competitions here and make edits
// to the competition budgets from this view"): a per-rep prize or a department pool typed on the plan replaces the
// sheet's figure for that plan year only; the competition calendar and its rules are not touched. list = every
// competition as it is costed: the prize, what it is multiplied by, the hit rate and the cost.
function mkpCompCost(isN, loyN, hits, stipends, amts) {
  const m = Array(12).fill(0), names = Array.from({ length: 12 }, () => []), booked = Array(12).fill(null), H = hits && typeof hits === 'object' ? hits : {}, A = amts && typeof amts === 'object' ? amts : {}, list = [];
  const hitOf = (k) => H[k] != null && H[k] !== '' ? Math.max(0, Number(H[k]) || 0) : 100;
  for (const c of MKP_COMPS) {
    const depts = c.team === 'both' ? 2 : 1, reps = c.team === 'is' ? isN : c.team === 'loy' ? loyN : isN + loyN, last = c.mo[c.mo.length - 1];
    const pool = c.pool != null, base = pool ? c.pool : c.per, typed = A[c.k] != null && A[c.k] !== '' && isFinite(Number(A[c.k])), amt = typed ? Math.max(0, Number(A[c.k])) : base, mult = pool ? depts : reps, cost = amt * mult * hitOf(c.k) / 100;
    m[last] += cost; booked[last] = c.k; list.push({ k: c.k, n: c.n, short: c.short, mo: c.mo, pool, base, amt, typed, mult, hit: hitOf(c.k), cost });
    for (const i of c.mo) if (!names[i].includes(c.short)) names[i].push(c.short);
  }
  const st = Math.max(0, Number(stipends) || 0) * MKP_STIPEND_MONTH;
  return { m: m.map(v => v + st), names, booked, hitOf, stipendMonth: st, list };
}
// The month header of each Media Plan table follows the page down its table (per Isaac, Dec 9: "can you have that
// header scroll through to variable costs too so I can still see the months"). The tables sit in cards that clip
// their contents, so a CSS sticky header would only stick inside the card; instead the header row is moved down by
// however far its table has gone under the bar pinned at the top of the page, and let go at the table's last row.
// One listener for the page, set up once.
function _mkpHeadFollow() {
  if (typeof window === 'undefined') return;
  // Every re-render (a typed box, a toggle, a save) builds fresh rows with no offset, so the month header and the pinned
  // Marketing budget / Left to spend rows snapped back to the top of their table until the next scroll — they "disappeared"
  // or jumped on a click (per Isaac, Dec 23 2026: "really glitchy and when i click sometimes it disappears"). Each render
  // now puts them back in place on the next frame, and again once the page has settled.
  if (window._mkpHeadFollowOn) { if (window._mkpHeadRun) { cancelAnimationFrame(window._mkpHeadRaf || 0); window._mkpHeadRaf = requestAnimationFrame(() => { window._mkpHeadRun(); setTimeout(window._mkpHeadRun, 120); }); } return; }
  window._mkpHeadFollowOn = true;
  let off = 0, at = 0;
  const pinned = () => { const now = Date.now(); if (now - at < 1500) return off; at = now; let b = 0;
    // Walk down from the top of the screen: whatever sits there and is pinned (sticky or fixed) and starts where the last
    // one ended pushes the line down. Several points are tried at each step (Dec 16 2026): a zero-height wrapper sitting at
    // the very top used to answer for the first point, so the pinned bars were missed and the months slid under them.
    for (let k = 0; k < 6; k++) { let best = null;
      for (const dy of [3, 20, 46]) {
        for (const e0 of document.elementsFromPoint(window.innerWidth / 2, b + dy)) {   // the whole stack, so an empty overlay on top cannot hide the bars
          let cand = null;
          for (let n = e0; n && n !== document.body; n = n.parentElement) { if (n.hasAttribute('data-mkp-cal')) { cand = null; break; } const p = getComputedStyle(n).position; if (p === 'sticky' || p === 'fixed') cand = n; }
          if (!cand || cand.closest('.modal-overlay')) continue;
          const r = cand.getBoundingClientRect();
          if (r.top <= b + 6 && r.bottom > b + 1 && r.bottom <= window.innerHeight * 0.5 && (!best || r.bottom > best)) best = r.bottom; } }
      if (!best || best <= b + 1) break; b = best; }
    off = b; return off; };
  const run = () => { const top = pinned();
    document.querySelectorAll('[data-mkp-cal] table').forEach(t => { const h = t.tHead; if (!h) return; const pr = t.querySelectorAll('tbody > tr[data-mkp-pin]'), ph = Array.from(pr).reduce((a, x) => a + x.offsetHeight, 0), r = t.getBoundingClientRect(), d = top - r.top, room = r.height - h.offsetHeight - ph - 30;
      const tf = d > 0 && room > 0 ? 'translateY(' + Math.round(Math.min(d, room)) + 'px)' : '';
      if (h.style.transform !== tf) h.style.transform = tf; pr.forEach(x => { if (x.style.transform !== tf) x.style.transform = tf; }); }); };
  window._mkpHeadRun = run;
  window.addEventListener('scroll', run, { passive: true }); window.addEventListener('resize', () => { at = 0; run(); });
  requestAnimationFrame(run);
}
function mktgPlanView() {
  if (typeof mklMonth !== 'function') return el('div', { class: 'card p-6 text-sm' }, 'The Media Plan needs the Marketing metrics.');
  if (typeof reportingLoadQboSpend === 'function') reportingLoadQboSpend();
  if (typeof ghlLoadLeads === 'function' && state._ghl === undefined) ghlLoadLeads();
  const year = Number(typeof _mktgYearSel === 'function' ? _mktgYearSel() : new Date().getFullYear());
  const canEdit = typeof isAdminRole === 'function' && isAdminRole(state.profile && state.profile.role);
  const muted = { color: 'var(--text-muted)' }, subtle = { color: 'var(--text-subtle)' };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Projections | Actuals (per Isaac, Dec 1): the same page laid out the same way, showing either what was expected
  // (the plan's own lines, with everything you type) or what actually happened (QuickBooks spend, Pest AI leads,
  // FieldRoutes sales and revenue, Spend-tab wages and incentives), coloured by pace against the projection.
  const actMode = state._mkpMode === 'act';
  const PH = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
  const PHP = PH && !actMode, phYear = PHP && state._mkpPhoneYear === true;   // phone layout: see phShow
  // A year with no plan saved still shows the whole page, on the built-in levers (per Isaac, Dec 8: "don't show
  // this, still show all the tables... this media plan is just all assumptions"). Nothing is saved for that year
  // until a lever is changed, and the rest of the app (budgets, pace) still treats it as having no plan.
  const _saved = mkpPlan(year), _builtIn = !_saved;
  // Shown, and edited, on the one base (per Isaac, Dec 10 2026): an older plan is restated first, dollar for dollar.
  const P0 = mkpEven(mkpToDollars(_saved || MKP_DEFAULT_2027));   // fixed dollars by month (per Isaac, Dec 14 2026); an older plan is restated first, dollar for dollar   // the same object 2027 uses when nothing is saved (edits copy it before saving)
  // While the goal slider is being dragged the page shows the plan at that goal without saving it (state._mkpPreview);
  // letting go saves.
  const _pv = state._mkpPreview && state._mkpPreview.year === year ? Number(state._mkpPreview.target) : null;
  const P = P0 && _pv ? Object.assign({}, P0, { target: _pv }) : P0;
  const _base = mkpSpendBase(year);   // last year's spend by channel: what "scaling" is measured against
  const _hist = mkpHist(year);   // the last 12 closed months: cost per lead and close rate by channel, and unpaid revenue
  const _histLbl = _hist ? (typeof reportingMonthLbl === 'function' ? reportingMonthLbl(_hist.from) + ' \u2013 ' + reportingMonthLbl(_hist.to) : _hist.from + ' to ' + _hist.to) : '';
  const C = mkpCalc(P, _base, _hist && _hist.cpl, _hist && _hist.close, _hist && _hist.cplM);
  // How much more a lead costs across the plan at this goal than at last year's spend: each per-lead channel's rise,
  // weighted by its planned dollars. Null when no channel has a cost typed.
  const _scale = (() => { let sp = 0, ex = 0; const add = (m, cost, eff) => { const y = (m || []).reduce((a, b) => a + (b || 0), 0); if (!(cost > 0) || !(eff > 0) || !(y > 0)) return; sp += y; ex += y * (eff / cost); };
    (C.rows || []).forEach(r => { if (r.per === 'lead') add(r.m, r.cpl, r.cplEff); }); add(C.lsa, Number(P.lsaCpl) || 0, C.lsaCplEff); return sp > 0 ? ex / sp - 1 : null; })();
  const usd = (v) => v == null || !isFinite(v) ? '—' : fmt.usd0(v), int = (v) => v == null || !isFinite(v) ? '—' : fmt.int(Math.round(v));
  const pct = (v, d) => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(d == null ? 1 : d) + '%';
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  // A change saves the whole plan and redraws; focus goes back to wherever Tab or the click landed.
  const edit = (fn) => { const next = JSON.parse(JSON.stringify(P0)); fn(next); mkpSavePlan(year, next);
    setTimeout(() => { const a = document.activeElement, id = a && a.dataset ? a.dataset.mp : ''; mountApp(); if (id) { const t = document.querySelector('[data-mp="' + id + '"]'); if (t) { t.focus(); try { t.select(); } catch (e) { /* not a text field */ } } } }, 0); };
  const num = (s) => Number(String(s == null ? '' : s).replace(/[^0-9.\-]/g, '')) || 0;
  const inp = (id, val, onSet, w, tip) => canEdit
    ? el('input', { type: 'text', inputmode: 'decimal', value: val, 'data-mp': id, title: tip || '', class: 'rounded-md border px-1.5 py-1 text-[11px] tabular-nums text-left', style: { width: (w || 70) + 'px', borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' },
        onchange: (e) => onSet(num(e.target.value)), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } })
    : el('span', { class: 'text-[11px] tabular-nums font-semibold' }, val);

  // Return benchmark (per Isaac, Nov 25): new revenue expected per dollar of planned spend; 2.5x unless the plan says otherwise.
  const roas = mkpRoasOf(P);
  // ── 1. Levers ──
  // Under each box: last year's actual for that assumption. What used to be written there is on the hover.
  const PA = mkpPriorActuals(year), paYr = PA ? PA.year : year - 1, paPart = PA && PA.months < 12 ? ' \u00b7 through ' + new Date(Number(PA.through.slice(0, 4)), Number(PA.through.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short' }) : '';
  const pa = (v, f) => paYr + ' actual: ' + (PA && v != null && isFinite(v) ? f(v) : '\u2014');
  const pct1 = (v) => (v * 100).toFixed(1) + '%';
  const lever = (label, node, note, was) => el('div', { class: 'flex flex-col gap-1', style: { minWidth: '150px' }, title: was || '' },
    el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label), node, note ? el('div', { class: 'text-[10px] tabular-nums', 'data-mkp-prior': '1', style: subtle }, note) : null);
  const isDefault = !(((typeof _adminRules === 'function' && _adminRules()) || {}).mediaPlan || {})[String(year)];
  const levers = el('div', { class: 'card p-4 flex flex-col gap-3', 'data-arrange-id': 'mkp-levers' },
    el('div', { class: 'flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, 'Media Plan · ' + year),
      el('span', { class: 'flex-1' }),   // the line of text that sat here is gone (per Isaac, Dec 9)
      null),   // the "Reset to the spreadsheet" button is gone (per Isaac, Dec 10 2026)
    el('div', { class: 'flex gap-x-6 gap-y-3 flex-wrap', 'data-mkp-part': 'levers' },
      lever('New-revenue target', inp('target', fmt.usd0(P.target), (v) => edit(n => { n.target = v; }), 110), pa(PA && PA.rev, fmt.usd0) + paPart, 'Office Staff new sales, contract value'),
      // (Fixed costs / month removed per Isaac, Dec 9 — the fixed lines and their total are in the Media calendar.)
      // (The ROAS box is gone, per Isaac, Dec 14 2026: it is on the Pulse above. It still follows the spend percent: mkpRoasOf.)
      lever('Average contract value', inp('acv', fmt.usd0(P.acv), (v) => edit(n => { n.acv = v; }), 80), pa(PA && PA.acv, fmt.usd0), int(sum(C.subs)) + ' new subscriptions needed'),
      lever('Lead → Serviced', inp('close', (P.close * 100).toFixed(1) + '%', (v) => edit(n => { n.close = v / 100; }), 70), pa(PA && PA.close, pct1), int(sum(C.leads)) + ' leads needed'),
      lever('Marketing spend ÷ new revenue', inp('ratio', (P.ratio * 100).toFixed(1) + '%', (v) => edit(n => { n.ratio = v / 100; }), 70), pa(PA && PA.ratio, pct1), 'Fixed + variable. Budget ' + usd(C.budget)),
      // Wages and incentives as a percent of new revenue (per Isaac, Dec 9: "on the top of the media plan, we need a
      // wages % box and an incentives % box"). His targets: 15% and 1%. Wages is the same setting as the box on the
      // Wages row below. The Cost of scaling lever that sat here is gone with the feature (MKP_SCALE_RISE).
      lever('Wages', inp('lvComm', (Math.round(C.lab.comm * 10) / 10) + '%', (v) => edit(n => { n.labor = Object.assign({}, n.labor || {}, { comm: v }); }), 70, 'Wages as a percent of each month\u2019s new-revenue goal'), pa(PA && PA.wages, pct1), usd(sum(C.lab.wagesP)) + ' a year'),
      lever('Incentives', inp('lvInc', (Math.round(C.lab.incPct * 10) / 10) + '%', (v) => edit(n => { n.labor = Object.assign({}, n.labor || {}, { incPct: v }); }), 70, 'Incentives as a percent of each month\u2019s new-revenue goal: the incentives budget in the plan\u2019s CAC'), pa(PA && PA.inc, pct1), usd(sum(C.goal) * C.lab.incPct / 100) + ' a year')));   // (Media pool lever removed per Isaac, Dec 1 — the pool is the first line under Variable costs)

  // ── 2. The calendar ──
  const th = (t, right, tip) => el('th', { class: 'px-2 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-left' : 'text-left'), title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const first = (kids, st) => el('td', { class: 'px-3 py-1.5 whitespace-nowrap', style: Object.assign({ position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1 }, st || {}) }, ...[].concat(kids));
  // Ruled cells, like the Dashboard tables (per Isaac, Dec 1): a vertical line between every column.
  const RULE = { borderLeft: '1px solid var(--border)' };
  const cell = (t, st) => el('td', { class: 'px-2 py-1.5 text-left tabular-nums whitespace-nowrap', style: Object.assign({}, RULE, st || {}) }, t);
  const line = (label, vals, f, o) => { o = o || {}; const st = o.strong ? { fontWeight: '800' } : o.soft ? muted : {};
    return el('tr', { class: 'border-t', style: Object.assign({ borderColor: 'var(--border)' }, o.band ? { background: 'var(--card-2)', borderTop: '2px solid var(--border-2)' } : {}) },
      first(label, Object.assign({ fontWeight: o.strong ? '800' : '600' }, o.band ? { background: 'var(--card-2)' } : {}, o.soft ? muted : {})), ...vals.map(v => cell(f(v), st)), cell(o.noTotal ? '' : f(o.total != null ? o.total : sum(vals)), Object.assign({ fontWeight: '800' }, o.soft ? muted : {}))); };
  const head = (t) => el('tr', {}, el('td', { colspan: 14, class: 'px-3 pt-3 pb-1 text-[10px] uppercase tracking-widest font-bold', style: subtle }, t));
  const curveBad = Math.abs(C.curveSum - 1) > 0.002, over = C.leftYear < -0.5, leftShare = C.pool > 0 ? C.leftYear / C.pool * 100 : 0;
  // (The last-year cost-per-lead hint in the empty box and its hover text were removed per Isaac, Nov 25.)
  const cplBox = (id, val, hintCh, onSet, per, onPer, auto) => { const job = per === 'job'; auto = auto > 0 ? auto : 0;
    const tip = (job ? 'Cost per job \u2014 this channel is paid per sale, not per lead' : 'Average cost per lead') + (auto ? '. Empty, so the actual ' + fmt.usd0(auto) + ' a lead from ' + _histLbl + ' is used. Type a cost to use yours.' : '');
    const unit = onPer && canEdit
      ? el('button', { class: 'text-[10px] underline', style: muted, title: 'Paid per ' + (job ? 'job' : 'lead') + ' \u2014 click to switch to per ' + (job ? 'lead' : 'job'), onclick: () => onPer(job ? 'lead' : 'job') }, job ? '/ job' : '/ lead')
      : el('span', { class: 'text-[10px]', style: muted }, job ? '/ job' : '/ lead');
    if (!canEdit) return el('span', { class: 'inline-flex items-center gap-1 text-[10px] tabular-nums', style: muted, title: tip }, val > 0 ? fmt.usd0(val) : auto ? fmt.usd0(auto) : 'no cost', unit);
    const box = inp(id, val > 0 ? fmt.usd0(val) : '', onSet, 44, tip); box.placeholder = auto ? fmt.usd0(auto) : job ? 'cost' : 'CPL';
    return el('span', { class: 'inline-flex items-center gap-1' }, box, unit); };
  // Under a channel's cost box, once a cost rise is set: the cost the plan actually uses, and how many times last year's spend that is.
  const effNote = (cpl, eff, mult, per) => !(C.creep > 0) || !(cpl > 0) || per === 'job' ? null
    : el('div', { class: 'text-[10px] tabular-nums', style: muted, title: mult == null ? 'No ' + (year - 1) + ' spend on this channel to compare against, so the cost is used as typed' : 'Planned spend is ' + mult.toFixed(1) + '× ' + (year - 1) + '’s actual spend' },
        mult == null ? 'no ' + (year - 1) + ' spend' : mult > 1 ? fmt.usd0(eff) + ' at ' + mult.toFixed(1) + '×' : 'flat · ' + mult.toFixed(1) + '×');
  // The ROAS a channel's typed cost works out to (revenue the spend buys ÷ the spend), under its cost box.
  const roasNote = (r) => r == null || !isFinite(r) ? null : el('div', { class: 'text-[10px] tabular-nums font-semibold', title: 'Projected revenue ÷ projected spend, from the cost typed, the Lead → Serviced rate and the contract value', style: { color: r >= roas ? '#5F6C5B' : '#A9441F' } }, 'ROAS ' + r.toFixed(2).replace(/0$/, '') + 'x');
  // Three tables instead of one (per Isaac, Nov 25 — "split out the spend calendar a bit more, it's a little messy…
  // the most important table for 2027"): the revenue plan, the spend plan by channel, and what the spend buys. The
  // month columns line up down the page (same fixed widths in all three). In the spend plan the two things typed per
  // channel — its share of the flexible pool and its cost per lead — have columns of their own instead of sitting
  // inside the channel's name.
  const W_NAME = 150, W_SHARE = 72, W_COST = 112, W_LINE = 98, W_FIRST = W_NAME + W_SHARE + W_COST + W_LINE, W_MON = 76, W_YEAR = 104;
  const cols = (split) => el('colgroup', {}, ...(split ? [W_NAME, W_SHARE, W_COST, W_LINE] : [W_FIRST]).map(w => el('col', { style: { width: w + 'px' } })), ...MON.map(() => el('col', { style: { width: W_MON + 'px' } })), el('col', { style: { width: W_YEAR + 'px' } }));
  const tableOf = (split, headCells, rows) => el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } },
    el('table', { class: 'text-xs', style: { borderCollapse: 'collapse', tableLayout: 'fixed', width: (W_FIRST + 12 * W_MON + W_YEAR) + 'px', minWidth: '100%' } }, cols(split),
      el('thead', {}, el('tr', {}, ...headCells, ...MON.map(m => th(m, true)), th(String(year), true))), el('tbody', {}, ...rows.filter(Boolean))));
  const block = (title, sub, right, table) => el('div', { class: 'card overflow-hidden', 'data-mkp-sec': String(typeof title === 'string' ? title : '').split('\u00b7')[0].split('·')[0].trim().toLowerCase() },
    el('div', { class: 'px-5 py-3 flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, title), sub ? el('span', { class: 'text-[11px]', style: muted }, sub) : null, right ? el('span', { class: 'ml-auto text-sm font-black tabular-nums' }, right) : null), table);
  const dash = () => cell('—', subtle);
  // A spend-plan row: name · share of the pool · cost · 12 months · year.
  // ── Media calendar (per Isaac, Nov 25 — "I don't want toggles, I just want to see each channel with projected spend
  // and revenue and then actual spend and revenue"). Every channel is four lines, by month:
  //   Projected revenue  projected spend × the ROAS benchmark (every line the same multiple)
  //   Projected spend    the plan's dollars
  //   Actual revenue     FieldRoutes new revenue, last-touch source
  //   Actual spend       QuickBooks spend for the channel
  // The actual lines are coloured by pace against the projected line for the same stretch (closed months whole, the
  // open month by days gone), and the year column shows the actual to date with that pace. Spend: red more than 10%
  // over, amber more than 10% under. Revenue: green at or above, amber within 10% under, red below.
  // The actual lines only appear once the year has started. Two plan lines that read one app channel (Google Ads
  // Search and P Max) share one set of actuals: on the first, measured against both.
  const today = new Date(), pad2 = (n) => String(n).padStart(2, '0');
  const openYm = typeof _mklYm === 'function' ? _mklYm(today) : today.getFullYear() + '-' + pad2(today.getMonth() + 1);
  const yms = MON.map((_, i) => year + '-' + pad2(i + 1));
  const part = yms.map(ym => { if (ym > openYm) return 0; if (ym < openYm) return 1; const dim = new Date(year, Number(ym.slice(5, 7)), 0).getDate(); return today.getDate() / dim; });
  const started = part.some(v => v > 0);
  const Ds = started && typeof mklMonth === 'function' ? yms.map(ym => { if (ym > openYm) return null; try { return mklMonth(ym); } catch (e) { return null; } }) : yms.map(() => null);
  // Actuals for a set of app channels, Jan–Dec (null = month not started, or — for spend — QuickBooks not in yet).
  const actOf = (keys, rev) => Ds.map(D => { if (!D || !D.ch) return null; if (!rev && !D.hasSpend) return null; let t = 0; for (const k of keys) { const c = D.ch[k]; if (c) t += (rev ? c.cv : c.spend) || 0; } return t; });
  const xr = (m) => m.map(v => v * roas);
  const toneOf = (ratio, rev) => ratio == null || !isFinite(ratio) ? undefined : rev ? (ratio >= 1 ? '#5F6C5B' : ratio >= 0.9 ? '#A9441F' : '#DC2626') : (ratio > 1.1 ? '#DC2626' : ratio < 0.9 ? '#A9441F' : undefined);
  const inCell = (node, span) => el('td', { class: 'px-2 py-1 text-left whitespace-nowrap align-top', rowspan: span || 1, style: RULE }, node);
  const P_SPEND = 'Projected spend', P_REV = 'Projected revenue', A_SPEND = 'Actual spend', A_REV = 'Actual revenue';
  // One channel = a block of lines. lines: [{ label, vals, act?: true, rev?: true, cmp?: the projected line it paces against, f?, total? }]
  const group = (name, share, cost, lines, o) => { o = o || {}; lines = lines.filter(Boolean).filter(L => actMode ? !!L.act : !L.act); if (!lines.length) return [];
    if (actMode) { share = null; cost = null; o = Object.assign({}, o, { blank: true }); if (o.plain) name = o.plain; }   // nothing to type on Actuals
    const n = lines.length, bg = o.band ? 'var(--card-2)' : 'var(--card)'; if (share) share.rowSpan = n; if (cost) cost.rowSpan = n;
    return lines.map((L, k) => { const f = L.f || usd, isAct = !!L.act;
      const labelTd = el('td', { class: 'px-2 py-1 whitespace-nowrap text-[11px]', style: Object.assign({ color: isAct ? 'var(--text)' : 'var(--text-muted)', fontWeight: isAct ? '700' : '500' }, RULE) }, L.label);
      const mcell = (v, i) => { if (!isAct && L.edit && canEdit && (!L.edit.only || L.edit.only(i))) return el('td', { class: 'px-1 py-1 text-left', style: RULE }, inp(L.edit.id + '_' + i, (L.edit.fmt || fmt.usd0)(v || 0), (x) => L.edit.fn(i, x), 64, MON[i] + (L.edit.tip ? ' \u2014 ' + L.edit.tip : '')));
        if (!isAct) return cell(f(v), o.strong ? { fontWeight: '700' } : L.soft ? muted : {});
        if (v == null) return cell('—', subtle);
        const planTo = L.cmp ? (L.cmp[i] || 0) * part[i] : 0, r = planTo > 0 ? v / planTo : null;
        return el('td', { class: 'px-2 py-1.5 text-left tabular-nums whitespace-nowrap', title: L.cmp ? MON[i] + ': ' + usd(v) + ' actual' + (planTo > 0 ? ' · ' + pct(r, 0) + ' of ' + usd(planTo) + (part[i] < 1 ? ' projected to date' : ' projected') : '') : '', style: Object.assign({ fontWeight: '700', color: toneOf(r, L.rev) }, RULE) }, f(v)); };
      const ycell = () => { if (!isAct) return cell(f(L.total != null ? L.total : sum(L.vals)), { fontWeight: '800' });
        if (L.total !== undefined) return cell(L.total == null || !isFinite(L.total) ? '—' : f(L.total), { fontWeight: '800' });   // a ratio line brings its own year figure
        if (!L.vals.some(v => v != null)) return cell('—', subtle);
        const a = L.vals.reduce((t, v) => t + (v || 0), 0), pt = L.cmp ? L.cmp.reduce((t, v, i) => t + (v || 0) * part[i], 0) : 0, r = pt > 0 ? a / pt : null;
        return el('td', { class: 'px-2 py-1 text-left tabular-nums whitespace-nowrap', title: 'Year to date: ' + usd(a) + ' actual' + (pt > 0 ? ' against ' + usd(pt) + ' projected to date' : ''), style: Object.assign({ fontWeight: '800', color: toneOf(r, L.rev) }, RULE) },
          el('div', {}, usd(a)), r != null ? el('div', { class: 'text-[10px]', style: { lineHeight: '1.1' } }, pct(r, 0) + ' of pace') : null); };
      return el('tr', { style: Object.assign({ background: o.band ? bg : undefined }, k === 0 ? { borderTop: (o.band ? '2px' : '1px') + ' solid ' + (o.band || n > 1 ? 'var(--border-2)' : 'var(--border)') } : { borderTop: '1px dotted var(--border)' }) },
        ...(k === 0 ? [
          el('td', { rowspan: n, class: 'px-3 py-1.5 align-top', title: o.tip || (typeof name === 'string' ? name : ''), style: { position: 'sticky', left: 0, zIndex: 1, background: bg, fontWeight: o.strong ? '800' : '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingLeft: o.indent ? '14px' : undefined } }, name),
          share || el('td', { rowspan: n, class: 'px-2 py-1.5 text-left align-top', style: Object.assign({}, RULE, subtle) }, o.blank ? '' : '—'), cost || el('td', { rowspan: n, class: 'px-2 py-1.5 text-left align-top', style: Object.assign({}, RULE, subtle) }, o.blank ? '' : '—')] : []),
        labelTd, ...L.vals.map(mcell), ycell()); }); };
  // ── The Media calendar's own rows and table (per Isaac, Dec 9: "this is the chunk and meat of my entire job") ──
  // Columns: Channel · Share · the year · Cost · Jan…Dec. The year's dollars sit beside the share, where the decision
  // is made, and there is no Line column: a second line (share by month, Actual, Difference) is named in the Channel
  // column under its channel. Wages and Offices keep the older row builder (group).
  const cCell = (node) => el('td', { class: 'px-2 py-1 text-left whitespace-nowrap', style: RULE }, node);
  // Daily budgets (per Isaac, Dec 18 2026, option B): Facebook runs on a per-day budget in Ads Manager, so each monthly box
  // carries its daily figure beneath it (month \u00f7 days in that month; the year shows the average per day). Monthly stays
  // what is typed. Add a channel name here to give it the same view.
  // Gravitate and ROR too (per Isaac, Dec 23 2026: Facebook is being split into the two Meta agencies' own sources).
  const DAILY_CH = /^(facebook|gravitate|ror)\b/i, DIM = MON.map((_, k) => new Date(year, k + 1, 0).getDate()), DAYS_Y = DIM.reduce((t, d) => t + d, 0);
  const dayDiv = (v, d, avg) => el('div', { 'data-mkp-daily': '1', class: 'text-[10px] tabular-nums', style: { color: 'var(--accent)', fontWeight: '400', lineHeight: '1.1', marginTop: '2px', whiteSpace: 'nowrap' }, title: usd(v) + ' \u00f7 ' + d + ' days' }, usd(v / d) + (avg ? '/day avg' : '/day'));
  // tr cells: yI = the year td, m0 = the first month td; vals = the 12 monthly dollars.
  const addDaily = (tr, yI, m0, vals) => { if (!tr || !tr.cells) return tr;
    const yv = vals.reduce((t, v) => t + (v || 0), 0);
    if (tr.cells[yI]) tr.cells[yI].appendChild(dayDiv(yv, DAYS_Y, true));
    vals.forEach((v, k) => { const td = tr.cells[m0 + k]; if (td) td.appendChild(dayDiv(v || 0, DIM[k])); });
    return tr; };
  // Actuals as the Projections table (per Isaac, Dec 23 2026: "have the actuals table just match the projections one but just show
  // actual spend instead of projected spend ... have a button where i can click to see the differences"). Off: one row per line,
  // its actual spend in place of the plan (a line with no actuals of its own, as the budget, keeps its plan). On: plan, Actual,
  // Difference and Actual revenue, as before, and each channel opens to its offices.
  const ACTDIFF = actMode && state._mkpActDiff === true;
  const cgroup = (name, share, cost, lines, o) => { o = o || {}; lines = lines.filter(Boolean).filter(L => actMode ? !!(L.act || L.both) : !L.act);
    if (actMode && !ACTDIFF) { const a = lines.find(L => L.act && !L.diff && !L.rev); lines = a ? [Object.assign({}, a, { label: '', act: false, both: true })] : lines.filter(L => !L.act); }
    if (!lines.length) return [];
    if (actMode) { share = null; cost = null; o = Object.assign({}, o, { blank: true }); if (o.plain) name = o.plain; }   // nothing to type on Actuals
    const n = lines.length, bg = o.band ? 'var(--card-2)' : 'var(--card)', STK = { position: 'sticky', left: 0, zIndex: 1, background: bg };
    const blank = (t) => el('td', { class: 'px-2 py-1.5 text-left', style: Object.assign({}, RULE, subtle) }, t);
    const signed = (v) => (v >= 0 ? '+' : '\u2212') + usd(Math.abs(v));
    return lines.map((L, k) => { const f = L.f || usd, isAct = !!L.act;
      const mcell = (v, i) => { if (!isAct && !actMode && L.edit && canEdit && (!L.edit.only || L.edit.only(i))) { const mx = o.heat ? Math.max(...L.vals.map(x => x || 0)) : 0, typed = !!(L.edit.mark && L.edit.mark(i));
          // A month typed over its curve carries an accent line under it. (Heavier months no longer read darker: per Isaac, Dec 16 2026.)
          return el('td', { class: 'px-1 py-1 text-left', 'data-mkp-typed': typed ? '1' : '', style: Object.assign({}, RULE, typed ? { boxShadow: 'inset 0 -2px 0 var(--accent)' } : {}) },
            inp(L.edit.id + '_' + i, (L.edit.fmt || fmt.usd0)(v || 0), (x) => L.edit.fn(i, x), 72, MON[i] + (L.edit.tipFn ? ' \u2014 ' + L.edit.tipFn(i, v) : L.edit.tip ? ' \u2014 ' + L.edit.tip : ''))); }
        if (!isAct) { const st = o.strong ? { fontWeight: '700' } : k > 0 || actMode ? muted : {};
          return cell(f(v), st); }
        if (v == null) return cell('\u2014', subtle);
        // Difference: actual less the plan to date; coloured only when the actual is more than 10% off it.
        if (L.diff) { const pt = (L.diff[i] || 0) * part[i], r = pt > 0 ? (v + pt) / pt : null;
          return el('td', { class: 'px-2 py-1.5 text-left tabular-nums whitespace-nowrap', title: MON[i] + ': ' + usd(v + pt) + ' actual against ' + usd(pt) + (part[i] < 1 ? ' planned to date' : ' planned'), style: Object.assign({ color: toneOf(r, false) || 'var(--text-muted)', fontWeight: toneOf(r, false) ? '700' : '500' }, RULE) }, signed(v)); }
        const planTo = L.cmp ? (L.cmp[i] || 0) * part[i] : 0, r = planTo > 0 ? v / planTo : null;
        return el('td', { class: 'px-2 py-1.5 text-left tabular-nums whitespace-nowrap', title: L.cmp ? MON[i] + ': ' + usd(v) + ' actual' + (planTo > 0 ? ' \u00b7 ' + pct(r, 0) + ' of ' + usd(planTo) + (part[i] < 1 ? ' to date' : '') : '') : '', style: Object.assign({ fontWeight: '700', color: toneOf(r, L.rev) }, RULE) }, f(v)); };
      const ycell = () => { if (!isAct && o.yearNote && k === 0 && !actMode) return el('td', { class: 'px-2 py-1.5 text-left tabular-nums whitespace-nowrap', style: Object.assign({ fontWeight: '800' }, RULE) }, el('div', {}, f(L.total != null ? L.total : sum(L.vals))), el('div', { class: 'text-[10px]', style: Object.assign({ fontWeight: '400', lineHeight: '1.1' }, muted) }, o.yearNote));   // the year's dollars with its share of the whole budget under it
        // A typed year (per Isaac, Dec 21 2026: "a forecast for spend for PPC from my agency but it's just an annual spend plan"):
        // the year box takes the annual dollars and spreads them over the months in the line's current shape.
        if (!isAct && !actMode && k === 0 && L.yearEdit && canEdit) return el('td', { class: 'px-1 py-1 text-left', 'data-mkp-yearedit': '1', style: Object.assign({}, RULE) },
          inp(L.yearEdit.id, fmt.usd0(L.total != null ? L.total : sum(L.vals)), (x) => L.yearEdit.fn(x), 92, 'Type the year\u2019s dollars: the months are reset to it, in the same shape they have now (each month is then typed, so the seasonal curve no longer moves them)'));
        if (!isAct) return cell(f(L.total != null ? L.total : sum(L.vals)), { fontWeight: '800' });
        if (L.total !== undefined) return cell(L.total == null || !isFinite(L.total) ? '\u2014' : f(L.total), { fontWeight: '800' });   // a ratio line brings its own year figure
        if (!L.vals.some(v => v != null)) return cell('\u2014', subtle);
        const a = L.vals.reduce((t, v) => t + (v || 0), 0);
        if (L.diff) { const pt = L.diff.reduce((t, v, i) => t + (v || 0) * part[i], 0), r = pt > 0 ? (a + pt) / pt : null; return cell(signed(a), { fontWeight: '800', color: toneOf(r, false) }); }
        const pt = L.cmp ? L.cmp.reduce((t, v, i) => t + (v || 0) * part[i], 0) : 0, r = pt > 0 ? a / pt : null;
        return el('td', { class: 'px-2 py-1.5 text-left tabular-nums whitespace-nowrap', title: 'Year to date: ' + usd(a) + (pt > 0 ? ' against ' + usd(pt) + ' to date (' + pct(r, 0) + ')' : ''), style: Object.assign({ fontWeight: '800', color: toneOf(r, L.rev) }, RULE) }, usd(a)); };
      const nameTd = k === 0
        ? el('td', { class: 'px-3 py-1.5', title: o.tip || (typeof name === 'string' ? name : ''), style: Object.assign({ fontWeight: o.strong ? '800' : '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingLeft: o.indent ? '14px' : undefined }, STK) },
            name, L.label ? el('span', { class: 'text-[10px]', style: Object.assign({ marginLeft: '6px', fontWeight: '500' }, muted) }, L.label) : null)
        : el('td', { class: 'px-3 py-1 text-[11px] whitespace-nowrap', style: Object.assign({ paddingLeft: '28px', fontWeight: '500', color: isAct ? 'var(--text)' : 'var(--text-muted)' }, STK) }, L.label);
      return el('tr', { style: Object.assign({ background: o.band ? bg : undefined }, k === 0 ? { borderTop: (o.band ? '2px' : '1px') + ' solid ' + (o.band || n > 1 ? 'var(--border-2)' : 'var(--border)') } : { borderTop: '1px dotted var(--border)' }) },
        nameTd, k === 0 ? (share || blank(o.blank ? '' : '\u2014')) : blank(''), ycell(), k === 0 ? (cost || blank(o.blank ? '' : '\u2014')) : blank(''), ...L.vals.map(mcell)); }); };
  // Its table: the year column is on the left; the channel column stays put when the table scrolls sideways, and the
  // month header follows the page down the table (_mkpHeadFollow).
  const C_W = [190, 106, 90, 90];
  // yearAt (per Isaac, Dec 15 2026: "move the total columns here to the right side and have the months and total columns
  // line up between these two tables"): the index of the year column among the leading ones. Given, that column moves
  // to the far right, after December. The Seasonal curve and the Media calendar pass the same leading width (260) and
  // the same year width, so their months and totals sit on the same lines.
  const cTable = (headCells, rows, widths, yearAt) => { const W0 = widths || C_W, n0 = headCells.length + 12;
    if (yearAt != null) { rows.forEach(tr => { if (tr && tr.cells && tr.cells.length === n0) tr.appendChild(tr.cells[yearAt]); }); widths = [...W0.filter((_, k) => k !== yearAt)]; }
    const hs = yearAt != null ? [...headCells.filter((_, k) => k !== yearAt), ...MON.map(m => th(m, true)), headCells[yearAt]] : [...headCells, ...MON.map(m => th(m, true))];
    hs.forEach((h, k) => { h.style.position = 'sticky'; h.style.top = '0'; h.style.zIndex = k === 0 ? '4' : '3'; if (k === 0) h.style.left = '0'; });
    _mkpHeadFollow();
    return el('div', { class: 'scroll-x', 'data-mkp-cal': '1', style: { borderTop: '1px solid var(--border)' } },
      el('table', { class: 'text-xs', style: { borderCollapse: 'collapse', tableLayout: 'fixed', width: (W0.reduce((a, b) => a + b, 0) + 12 * W_MON) + 'px', minWidth: '100%' } },
        el('colgroup', {}, ...(widths || C_W).map(w => el('col', { style: { width: w + 'px' } })), ...MON.map(() => el('col', { style: { width: W_MON + 'px' } })), yearAt != null ? el('col', { style: { width: W0[yearAt] + 'px' } }) : null),
        el('thead', { style: { position: 'relative', zIndex: 5 } }, el('tr', {}, ...hs)), el('tbody', {}, ...rows.filter(Boolean)))); };
  // Which actuals belong to which plan row.
  const agencyCh = _mkpAgencyCh();
  const firstOf = new Map(); C.rows.forEach((r, j) => { if (r.ch && !firstOf.has(r.ch)) firstOf.set(r.ch, j); });
  const groupSpend = (ch) => MON.map((_, i) => C.rows.reduce((t, r) => t + (r.ch === ch ? r.m[i] : 0), 0));
  const named = new Set([MKP_LSA_CH, agencyCh, ...C.rows.map(r => r.ch).filter(Boolean)]);
  const otherKeys = [...new Set(Ds.flatMap(D => D && D.ch ? Object.keys(D.ch).filter(k => (D.ch[k].spend || 0) > 0) : []))].filter(k => !named.has(k) && (typeof _mkxShown !== 'function' || _mkxShown(k)));
  const allKeys = [...new Set(Ds.flatMap(D => D && D.ch ? Object.keys(D.ch) : []))];
  const paidKeys = [MKP_LSA_CH, ...firstOf.keys(), ...otherKeys];
  // The lines for one line of the plan (per Isaac, Dec 9). Projections: its spend, one row. Actuals: plan, actual
  // spend, the difference to date, then actual revenue. A plan line with no actuals of its own (the second Google Ads
  // line) shows on Projections only.
  const four = (spend, keys, cmpSpend, ed) => { const cs = cmpSpend || spend, a = started && keys ? actOf(keys, false) : null; return [
    { label: actMode ? 'plan' : '', vals: actMode ? cs : spend, both: !!keys, edit: ed || null },
    a ? { label: 'Actual', vals: a, act: true } : null,
    a ? { label: 'Difference', vals: a.map((v, k) => v == null ? null : v - (cs[k] || 0) * part[k]), act: true, diff: cs } : null,
    started && keys ? { label: 'Actual revenue', vals: actOf(keys, true), act: true, rev: true } : null]; };
  const revOf = (r) => r.rev || xr(r.m), groupRev = (ch) => MON.map((_, i) => C.rows.reduce((t, r) => t + (r.ch === ch ? revOf(r)[i] : 0), 0));
  // Cost per job, channel by channel (per Isaac, Dec 10 2026: "lets organize it too by best performing channels so lowest
  // cost per job is the metric to sort by"). A channel's cost per job is its own last three closed months of QuickBooks
  // spend ÷ new sales (mkbBaseline, the record the Budget tab reads). Green = at or under the plan's own cost per job
  // (contract value ÷ the ROAS target), amber = within 25% over it, red = beyond. No record yet = a dash, listed last.
  const _cpjTarget = (Number(P.acv) || 0) > 0 ? Number(P.acv) / mkpRoasOf(P) : null;
  const cpjOf = (ch) => { try { const b = ch && typeof mkbBaseline === 'function' ? mkbBaseline(openYm, ch) : null; return b && b.cac > 0 ? b.cac : null; } catch (e) { return null; } };
  const costCell = (ch, yearDollars) => { const v = cpjOf(ch), col = v == null || _cpjTarget == null ? undefined : v <= _cpjTarget ? '#5F6C5B' : v <= _cpjTarget * 1.25 ? '#A9441F' : '#DC2626';
    return cCell(el('div', { 'data-mkp-cpj': v == null ? '' : String(Math.round(v)), title: v == null ? 'No QuickBooks spend with new sales in its last three closed months yet' : 'Last three closed months: marketing spend \u00f7 new sales' + (_cpjTarget != null ? '. The plan\u2019s own cost per job is ' + usd(_cpjTarget) : '') },
      el('div', { style: { fontWeight: '800', color: col } }, v == null ? '\u2014' : usd(v)))); };
  const budNote = (yearDollars) => C.budget > 0 ? (yearDollars / C.budget * 100).toFixed(1) + '% of budget' : '';
  // One line's twelve months as boxes to type in. The hover says what share of that month's budget the cell is.
  const _budM = MON.map((_, i) => (C.fee[i] || 0) + (C.mediaM[i] || 0));
  const monthEd = (id, d, set) => ({ id, fmt: fmt.usd0, mark: () => false, fn: (i, x) => edit(n2 => set(n2, i, mkpSnap(x))),
    tipFn: (i, v) => (_budM[i] > 0 ? ((v || 0) / _budM[i] * 100).toFixed(1) + '% of ' + MON[i] + '\u2019s ' + usd(_budM[i]) + ' budget' : 'no budget this month') });
  // Second column (per Isaac, Dec 14 2026): a fixed dollar amount a month, in place of the percent share. Typing it sets
  // every month to that amount; a single month is still typed in its own cell. When the months differ the box is empty
  // and shows their average.
  const perMonthBox = (id, m, setAll) => { const flat = m.every(v => Math.abs((v || 0) - (m[0] || 0)) < 0.5), avg = sum(m.map(v => v || 0)) / 12;
    if (!canEdit) return el('span', { class: 'text-[11px] tabular-nums font-semibold' }, flat ? usd(m[0] || 0) : 'avg ' + usd(avg));
    return el('input', { type: 'text', inputmode: 'decimal', value: flat ? fmt.usd0(m[0] || 0) : '', placeholder: 'avg ' + fmt.usd0(avg), 'data-mp': id, 'data-mkp-permo': flat ? '1' : '0', title: flat ? 'Dollars a month. Type an amount to set every month to it' : 'The months differ; their average is ' + usd(avg) + '. Type an amount to set every month to it',
      class: 'rounded-md border px-1.5 py-1 text-[11px] tabular-nums text-left', style: { width: '88px', borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' },
      onchange: (e) => { if (String(e.target.value || '').trim() === '') return; const x = Math.max(0, num(e.target.value)); edit(n2 => setAll(n2, Array(12).fill(x))); }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } }); };
  // A line's name with its remove button after it, at the far side of the cell from the move arrows (per Isaac,
  // Dec 14 2026: "i dont love having this next to the arrow").
  const nameX = (label, onRemove) => el('span', { class: 'inline-flex items-center', style: { width: canEdit && !actMode ? 'calc(100% - 46px)' : 'calc(100% - 26px)', verticalAlign: 'middle', gap: '6px' } },   // room for the move arrows and the office toggle
    el('span', { style: { flex: '1 1 auto', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: '0' } }, label),
    el('button', { 'data-mkp-remove': label, class: 'text-[13px] leading-none', style: Object.assign({ flex: '0 0 auto', padding: '0 2px' }, subtle), title: 'Remove ' + label + ' from the plan', 'aria-label': 'Remove ' + label, onclick: onRemove }, '\u00d7'));
  const chanRows = C.rows.map((r, j) => { const lead = r.ch && firstOf.get(r.ch) === j, shared = r.ch && C.rows.filter(x => x.ch === r.ch).length > 1;
    const p1 = (v) => (Math.round(v * 10) / 10) + '%', yrPct = C.budget > 0 ? sum(r.m) / C.budget * 100 : 0, typed = !!(r.d && r.d.some(v => v != null));
    // Every month can be typed over in dollars (per Isaac, Dec 10 2026); a typed month keeps those dollars and is underlined.
    const lines = four(r.m, lead ? [r.ch] : null, lead && shared ? groupSpend(r.ch) : null, monthEd('cd' + j, r.d, (n2, i, x) => { const t = n2.mix[j], d = Array.isArray(t.d) && t.d.length === 12 ? t.d.slice() : Array(12).fill(null); d[i] = x; t.d = d; })), n = lines.filter(Boolean).length;
    // The year box is typeable too: the annual figure is spread over the months in the line's current shape (the goal's
    // shape when the line is empty), rounded to dollars with the last month taking the rounding, and saved as typed months.
    if (lines[0] && canEdit && !actMode) lines[0].yearEdit = { id: 'cy' + j, fn: (x) => edit(n2 => { const X = Math.max(0, Number(x) || 0), base = sum(r.m) > 0 ? r.m : (C.goal || []).map(v => v || 0), S0 = sum(base);
      const d = S0 > 0 ? base.map(v => Math.round(X * v / S0)) : Array(12).fill(Math.round(X / 12)); d[11] += X - sum(d); n2.mix[j].d = d; }) };
    // Share cell: the year's percent of the whole marketing budget. Once a month is typed the percent is what the months
    // add up to, and "back to curve" puts every month back on the curve at that percent.
    const shareNode = perMonthBox('mix' + j, r.m, (n2, d) => { n2.mix[j].d = d; });
    const _grp = (rs) => { if (DAILY_CH.test(r.n) && !actMode && rs[0]) addDaily(rs[0], 2, 4, r.m); return rs; };
    return { w: sum(r.m), cpj: cpjOf(r.ch), key: j, rows: _grp(cgroup(canEdit ? nameX(r.n, () => edit(n2 => { n2.mix.splice(j, 1); })) : r.n,
      cCell(shareNode, n),
      costCell(r.ch, sum(r.m)), lines,   // cost per job and the share of the whole budget
      { indent: true, heat: true, plain: r.n, tip: !r.ch ? r.n + ' — not one of the app’s channels, so it has no actuals' : shared ? (lead ? r.n + ' — actuals are all of ' + r.ch + ', paced against every ' + r.ch + ' line in the plan' : r.n + ' — actuals for ' + r.ch + ' are on its first line') : r.n })) }; });   // ranked with Google Local Services just below (rankedRows)
  const spendOff = started && !Ds.some(D => D && D.hasSpend);
  // Year | Month (per Isaac, Dec 10 2026: "do part b as a toggle"). Month = one month on its own, with the months either
  // side, to set that month's dollars channel by channel. Projections only; Actuals stays the year.
  const monthMode = !actMode && PH && !phYear;   // the desktop Month tab is gone (per Isaac, Dec 16 2026): the year is the only view there
  const calMonth = (() => { const v = Number(state._mkpCalMonth); if (v >= 0 && v < 12 && state._mkpCalMonth != null) return v; return year === today.getFullYear() ? today.getMonth() : 0; })();
  // ── Phone layout (per Isaac, Dec 12 2026, from the "Media Plan on a phone" mockups: "we can do plan a for media
  // plan"). One month drives the tab: a Showing card picks the month (or the whole year) and every card under it reads
  // that month as a list, so nothing slides sideways. Projections only; the desktop page is untouched.
  const phPk = (a) => phYear ? sum((a || []).map(v => v || 0)) : ((a || [])[calMonth] || 0);
  const phLbl = phYear ? String(year) : MON[calMonth];
  const phRow = (label, val, o) => { o = o || {}; return el('div', { 'data-mkp-prow': label, title: o.tip || '', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: (o.sub ? '7px' : '10px') + ' 0', paddingLeft: o.sub ? '14px' : '0', borderTop: o.total ? '2px solid var(--text)' : '1px solid var(--border)' } },
    el('span', { style: { fontSize: o.sub ? '12px' : '13px', fontWeight: o.sub ? '500' : '700', color: o.sub ? 'var(--text-muted)' : 'var(--text)', minWidth: '0' } }, label),
    el('span', { class: 'tabular-nums', style: { fontSize: o.sub ? '12px' : '13px', fontWeight: o.sub ? '500' : '800', textAlign: 'right', flexShrink: '0', color: o.color || undefined } }, ...[].concat(val))); };
  const phBody = (...kids) => el('div', { 'data-mkp-pbody': '1', style: { padding: '0 14px 10px', borderTop: '1px solid var(--border)' } }, ...kids.filter(Boolean));
  const phTile = (label, val, sub2, color) => el('div', { 'data-mkp-ptile': label, style: { minWidth: '0', borderRadius: 'var(--r-ctl)', padding: '10px 12px', border: '1px solid var(--border)', background: 'var(--card)' } },
    el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label),
    el('div', { class: 'tabular-nums font-black', style: { fontSize: '20px', lineHeight: '1.2', marginTop: '2px', color: color || 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, val),
    sub2 ? el('div', { class: 'text-[11px]', style: muted }, sub2) : null);
  const phTiles = (...t) => el('div', { 'data-mkp-ptiles': '1', style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px', padding: '10px 0' } }, ...t);
  const phBtn = (label, attrs, strong, off) => el('button', Object.assign({ type: 'button', class: 'rounded-lg px-3 text-[12px] font-bold', style: { minHeight: '36px', border: '1px solid ' + (strong && !off ? 'var(--accent)' : 'var(--border-2)'), background: strong ? (off ? 'var(--card-2)' : 'var(--accent)') : 'var(--card)', color: strong ? (off ? 'var(--text-muted)' : 'var(--accent-text)') : 'var(--text)' } }, attrs), label);
  const phShow = !PHP ? null : el('div', { class: 'card', 'data-mkp-showing': phYear ? 'year' : String(calMonth), style: { padding: '12px' } },
    el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Showing'),
    el('div', { 'data-mkp-months': '1', style: { display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: '6px', marginTop: '8px' } }, ...MON.map((m, k) => { const on = !phYear && k === calMonth;
      return el('button', { type: 'button', 'data-mkp-mo': String(k), 'aria-pressed': on ? 'true' : 'false', style: { minHeight: '36px', minWidth: '0', padding: '0', borderRadius: 'var(--r-ctl)', border: '1px solid ' + (on ? 'var(--text)' : 'var(--border)'), background: on ? 'var(--text)' : 'var(--card)', color: on ? 'var(--bg, #fff)' : 'var(--text)', fontSize: '13px', fontWeight: '700' },
        onclick: () => { state._mkpPhoneYear = false; state._mkpCalMonth = k; mountApp(); } }, m); })),
    el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginTop: '10px', fontSize: '12px' } },
      el('button', { type: 'button', 'data-mkp-wholeyear': '1', 'aria-pressed': phYear ? 'true' : 'false', style: Object.assign({ fontSize: '12px', fontWeight: '700', minHeight: '28px', padding: '0 10px', borderRadius: '999px', border: '1px solid ' + (phYear ? 'var(--text)' : 'var(--border-2)') }, phYear ? { background: 'var(--text)', color: 'var(--bg, #fff)' } : { background: 'var(--card)', color: 'var(--text)' }),
        onclick: () => { state._mkpPhoneYear = !phYear; mountApp(); } }, 'Whole year'),
      el('span', { class: 'tabular-nums', style: muted }, phYear ? 'All of ' + year : MON[calMonth] + ' is ' + pct(C.curveSum > 0 ? C.curve[calMonth] / C.curveSum : 0, 0) + ' of the year')));
  // (The By channel | By office toggle came off, Dec 17 2026, per Isaac: each channel opens to its offices instead, and the Offices card sits under this table.)
  const _ytdOn = started && state._mkpTopYear === true;
  const calHead = el('span', { class: 'inline-flex items-center gap-3 flex-wrap justify-end' },
    // YTD sits on the Media calendar's title row (per Isaac, Dec 23 2026: "bump this YTD button in the same row where it says media calendar").
    el('button', { type: 'button', 'data-mkp-ytd': '1', disabled: started ? null : true, title: started ? 'Year to date: the plan to date and what has happened so far' : year + ' has not started',
      class: 'text-[10px]', style: { flex: '0 0 auto', padding: '2px 10px', borderRadius: '4px', border: '1px solid ' + (_ytdOn ? '#DF643A' : 'var(--border-2)'), background: _ytdOn ? '#DF643A' : 'transparent', color: _ytdOn ? '#fff' : 'var(--text-muted)', fontWeight: '800', cursor: started ? 'pointer' : 'default', opacity: started ? '1' : '.5' },
      onclick: () => { state._mkpTopYear = !_ytdOn; mountApp(); } }, 'YTD'),
    actMode && started ? el('button', { type: 'button', 'data-mkp-actdiff': ACTDIFF ? '1' : '0', 'aria-pressed': String(ACTDIFF), title: ACTDIFF ? 'Back to actual spend only' : 'Show the plan and the difference for each month, and open each channel to its offices',
      class: 'text-[10px]', style: { flex: '0 0 auto', padding: '2px 10px', borderRadius: '4px', border: '1px solid ' + (ACTDIFF ? 'var(--text)' : 'var(--border-2)'), background: ACTDIFF ? 'var(--text)' : 'transparent', color: ACTDIFF ? 'var(--bg, #fff)' : 'var(--text-muted)', fontWeight: '800', cursor: 'pointer' },
      onclick: () => { state._mkpActDiff = !ACTDIFF; mountApp(); } }, ACTDIFF ? 'Hide differences' : 'Show differences') : null,
    // (Fit to budget and Round to $500 are gone, per Isaac, Dec 14 2026: the calendar keeps itself in $500 steps. mkpEven.)
    // Only the warning is left here (per Isaac, Dec 8): the "coloured by pace" note is gone.
    started && spendOff ? el('span', { class: 'text-[10px] font-normal', style: muted }, 'QuickBooks spend isn’t loaded, so actual spend is blank') : null,
    // (The "planned of … left to spend" line is gone, per Isaac, Dec 16 2026: the Total spend card says it.)
    null);
  const heads = actMode ? [th('Channel'), th(''), th(String(year), true), th('')] : [th('Channel'), th('Per month', true, 'A fixed dollar amount a month. Type a month\u2019s dollars on the right to move just that month'), th(String(year), true, 'The year\u2019s dollars'), th('Rank', true, 'Where each channel stands on cost per job, lowest first (its own last three closed months: marketing spend \u00f7 new sales). Hover a rank for the cost per job. Use the arrows to put the lines in your own order')];
  const pc1 = (v) => (Math.round(v * 10) / 10) + '%', lsaYearPct = C.media > 0 ? C.lsaYear / C.media * 100 : 0;
  const lsaTyped = !!(C.lsaD && C.lsaD.some(v => v != null)), lsaYrPct = C.budget > 0 ? C.lsaYear / C.budget * 100 : 0;
  const lsaLines = four(C.lsa, [MKP_LSA_CH], null, monthEd('lsad', C.lsaD, (n2, i, x) => { const d = Array.isArray(n2.lsaD) && n2.lsaD.length === 12 ? n2.lsaD.slice() : Array(12).fill(null); d[i] = x; n2.lsaD = d; })), lsaN = lsaLines.filter(Boolean).length;
  const lsaShareNode = perMonthBox('lsaP', C.lsa, (n2, d) => { n2.lsaD = d; });
  // The year box types like every other channel's (per Isaac, Dec 22 2026: "google local services yearly amount is fixed and
  // it shouldnt be it should be just like everything else"): the annual figure is spread over the months in the line's
  // current shape (the goal's shape when empty), last month taking the rounding, saved as typed months.
  if (lsaLines[0] && canEdit && !actMode) lsaLines[0].yearEdit = { id: 'lsay', fn: (x) => edit(n2 => { const X = Math.max(0, Number(x) || 0), base = sum(C.lsa) > 0 ? C.lsa : (C.goal || []).map(v => v || 0), S0 = sum(base);
    const d = S0 > 0 ? base.map(v => Math.round(X * v / S0)) : Array(12).fill(Math.round(X / 12)); d[11] += X - sum(d); n2.lsaD = d; }) };
  const otherTip = otherKeys.length ? 'Channels with spend that the plan does not name: ' + otherKeys.join(', ') : '';
  const leftF = (v) => el('span', { style: { color: v < -0.5 ? '#DC2626' : v > 0.5 ? '#5F6C5B' : 'var(--text-muted)', fontWeight: '700' } }, usd(v));
  // P&L layout (per Isaac, Dec 1): FIXED COSTS on top (one line per agency fee, flat by month), VARIABLE COSTS · MEDIA
  // underneath. Google Local Services sits inside the media pool; its dollars are still the plan typed by month, and
  // the channels below it share what the pool has left. No channel's dollars changed with the move.
  const sect = (t, note) => el('tr', {}, el('td', { colspan: 16, class: 'px-3 pt-4 pb-1', style: { borderTop: '2px solid var(--text)' } },
    el('span', { class: 'text-[11px] uppercase tracking-widest font-black' }, t), note ? el('span', { class: 'text-[10px] ml-2', style: subtle }, note) : null));
  const setFixed = (fn) => edit(n2 => { const F = _mkpFixed(n2).map(f => ({ n: f.n, amt: f.amt, m: f.m })); fn(F); n2.fixed = F.map(f => f.m && f.m.some(v => v != null) ? f : { n: f.n, amt: f.amt }); n2.fee = F.reduce((a, f) => a + (Number(f.amt) || 0), 0); });
  const perMo = (node) => el('span', { class: 'inline-flex items-center gap-1' }, node, el('span', { class: 'text-[10px]', style: muted }, '/ mo'));
  // What is being typed in a fixed cost's name, or in the add-a-fixed-cost boxes, is kept across a redraw (per Isaac,
  // Dec 14 2026: the name "keeps changing back"). The page redraws whenever data arrives in the background, and a
  // redraw used to put the saved name back in the box before the change was committed.
  const _fxDraft = state._mkpFxDraft || (state._mkpFxDraft = {});
  const fixedRows = C.fixed.flatMap((F, j) => cgroup(
    canEdit ? el('span', { class: 'inline-flex items-center gap-1.5' },
      C.fixed.length > 1 ? el('button', { class: 'text-[13px] leading-none', style: subtle, title: 'Remove ' + F.n, 'aria-label': 'Remove ' + F.n, onclick: () => setFixed(L => { L.splice(j, 1); }) }, '\u00d7') : null,
      el('input', { type: 'text', value: _fxDraft['n' + j] != null ? _fxDraft['n' + j] : F.n, 'data-mp': 'fxn' + j, title: 'Name of this fixed cost', oninput: (e) => { _fxDraft['n' + j] = e.target.value; }, class: 'rounded-md border px-1.5 py-0.5 text-[11px] font-semibold', style: { width: '112px', borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' },
        onchange: (e) => { const v = String(e.target.value || '').trim(); delete _fxDraft['n' + j]; if (v && v !== F.n) setFixed(L => { L[j].n = v; }); }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } })) : F.n,
    cCell(perMo(inp('fxa' + j, fmt.usd0(F.amt), (x) => setFixed(L => { L[j].amt = x; L[j].m = null; }), 66, F.m ? 'The usual monthly amount. Typing here sets every month to it and clears the months changed on their own.' : 'The monthly amount. Type any month on the right to change just that month.'))), null,
    // Each month can be typed on its own (per Isaac, Dec 1): a retainer plus a percent of spend over a threshold moves month to month.
    [{ label: '', vals: F.mm, edit: { id: 'fxm' + j, tip: 'this month only', fn: (i, x) => setFixed(L => { const m = Array.isArray(L[j].m) ? L[j].m.slice() : Array(12).fill(null); m[i] = x; L[j].m = m; }) } }], { indent: true, tip: F.n + (F.m ? ' \u2014 some months are typed on their own' : ' \u2014 the same every month until a month is typed') }));
  // New fixed cost (per Isaac, Dec 17 2026): every month has its own box, so a cost that changes month to month is typed as
  // it is. "Copy to all months" repeats the first month typed across the year; the + adds the line. A line whose twelve
  // months are equal is saved as one monthly amount, as before; otherwise each month is kept on its own.
  const addFixed = canEdit && !actMode ? (() => {
    const nm = el('input', { type: 'text', placeholder: 'New fixed cost (an agency, a tool\u2026)', 'data-mp': 'fxNewN', class: 'rounded-md border px-1.5 py-0.5 text-[11px] font-semibold', style: { width: '120px', flexShrink: '0', borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' } });
    const D12 = _fxDraft.newM = Array.isArray(_fxDraft.newM) && _fxDraft.newM.length === 12 ? _fxDraft.newM : Array(12).fill('');
    if (_fxDraft.newN != null) nm.value = _fxDraft.newN; nm.oninput = () => { _fxDraft.newN = nm.value; };
    const boxes = MON.map((m, i) => { const b = el('input', { type: 'text', inputmode: 'decimal', placeholder: '$', 'data-mp': 'fxNewM' + i, title: m + ' \u2014 this month\u2019s amount', class: 'rounded-md border px-1.5 py-0.5 text-[11px] tabular-nums text-left', style: { width: '72px', borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' } });
      b.value = D12[i] || ''; b.oninput = () => { D12[i] = b.value; recalc(); }; b.onkeydown = (e) => { if (e.key === 'Enter') go(); }; return b; });
    const yr = el('span', { class: 'tabular-nums font-bold text-[11px]' }, '');
    const recalc = () => { const t = D12.reduce((a, v) => a + num(v), 0); yr.textContent = t > 0 ? usd(t) : ''; }; recalc();
    const copyAll = () => { const k = D12.findIndex(v => String(v || '').trim() !== ''); if (k < 0) { boxes[0].focus(); return; } const v = D12[k]; for (let i = 0; i < 12; i++) { D12[i] = v; boxes[i].value = v; } recalc(); };
    const go = () => { const name = String(nm.value || '').trim(); if (!name) { nm.focus(); return; }
      const vals = D12.map(v => num(v)); if (!vals.some(v => v > 0)) { boxes[0].focus(); return; }
      delete _fxDraft.newN; delete _fxDraft.newM;
      const same = vals.every(v => v === vals[0]);
      setFixed(L => { L.push(same ? { n: name, amt: vals[0] } : { n: name, amt: vals.find(v => v > 0), m: vals.slice() }); }); };
    nm.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    const tdm = (kid) => el('td', { class: 'px-1 py-1', style: Object.assign({}, RULE) }, kid);
    const link = (t, f, tip) => el('button', { type: 'button', class: 'text-[10px] font-semibold underline', title: tip, style: { color: 'var(--accent)', textAlign: 'left', lineHeight: '1.15' }, onclick: f }, t);
    return el('tr', { class: 'border-t', 'data-mkp-fxnew': '1', style: { borderColor: 'var(--border)' } },
      el('td', { class: 'px-3 py-1.5', style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card)', paddingLeft: '14px' } }, el('div', { class: 'flex items-center', style: { gap: '6px' } }, nm,
        link('Copy amount', copyAll, 'Copy the first month typed to all months: type one month, then repeat it across the year'))),
      el('td', { class: 'px-2 py-1', style: RULE }),
      el('td', { class: 'px-2 py-1 text-left', style: RULE }, el('div', { class: 'flex flex-col', style: { gap: '4px' } }, yr,
        el('button', { type: 'button', 'data-mkp-fxadd': '1', title: 'Add this fixed cost', 'aria-label': 'Add fixed cost', class: 'rounded-md border text-[13px] font-bold', style: { width: '28px', height: '24px', lineHeight: '1', borderColor: 'var(--border-2)', color: 'var(--accent)' }, onclick: go }, '+'))),
      el('td', { class: 'px-2 py-1', style: RULE }), ...boxes.map(tdm)); })() : null;
  const lsaShare = C.media > 0 ? C.lsaYear / C.media : null;
  // Lowest cost per job first, Google Local Services ranked with the rest; a channel with no record yet goes last, by
  // size. The number in the dark dot is the rank.
  // Order (per Isaac, Dec 14 2026: "let me also bump these channels with an arrow up or down so i can sort the table
  // however id like"). Until an arrow is used the lines are listed lowest cost per job first, numbered by that rank. The
  // first arrow keeps the order on screen and moves the one line; from then on the order is the plan's own (mix order,
  // with Google Local Services at lsaPos) and the rank numbers are gone.
  // Arrows are back (per Isaac, Dec 23 2026: "allow me to rearrange those ... in order of importance like google lsa will get
  // its full budget, then from there ill arrange in order of priority and by the amount they can spend ... so by the time i
  // get down the list i wont have anything left"). Until an arrow is used the lines list lowest cost per job first; the
  // first arrow keeps the order on screen and moves the one line, and from then on the plan's own order holds (mix order,
  // with Google Local Services at lsaPos). Each line shows what is left of the media pool after it and the lines above it.
  const _manual = P.manual === true;
  const _entries = [{ key: 'lsa', w: C.lsaYear, cpj: cpjOf(MKP_LSA_CH), rows: P.lsaOff === true ? [] : cgroup(canEdit && !actMode ? nameX('Google Local Services', () => edit(n2 => { n2.lsaOff = true; })) : 'Google Local Services', cCell(lsaShareNode, lsaN), costCell(MKP_LSA_CH, C.lsaYear), lsaLines, { indent: true, heat: true, plain: 'Google Local Services', tip: 'Google Local Services' }) }, ...chanRows].filter(x => x.rows.length);
  const _ordered = _manual ? (() => { const ch = _entries.filter(x => x.key !== 'lsa'), l = _entries.find(x => x.key === 'lsa'); if (!l) return ch; const at = Math.max(0, Math.min(ch.length, Number(P.lsaPos) >= 0 ? Number(P.lsaPos) : 0)); return [...ch.slice(0, at), l, ...ch.slice(at)]; })()
    : _entries.slice().sort((a, b) => (a.cpj == null) - (b.cpj == null) || (a.cpj || 0) - (b.cpj || 0) || b.w - a.w);
  const _move = (i, dir) => { const keys = _ordered.map(x => x.key), k = i + dir; if (k < 0 || k >= keys.length) return; const t = keys[i]; keys[i] = keys[k]; keys[k] = t;
    edit(n2 => { const old = n2.mix || [], seen = new Set(keys.filter(x => x !== 'lsa')); n2.lsaPos = keys.includes('lsa') ? keys.filter((x, q) => x !== 'lsa' && q < keys.indexOf('lsa')).length : (n2.lsaPos || 0);
      n2.mix = [...keys.filter(x => x !== 'lsa').map(x => old[x]), ...old.filter((_, q) => !seen.has(q))].filter(Boolean); n2.manual = true; }); };
  const _arrow = (i, dir, off) => el('button', { type: 'button', 'data-mkp-move': (dir < 0 ? 'up' : 'down') + i, disabled: off ? true : null, title: dir < 0 ? 'Move up (higher priority)' : 'Move down (lower priority)', 'aria-label': dir < 0 ? 'Move up' : 'Move down',
    style: { fontSize: '9px', lineHeight: '1', padding: '1px 2px', color: off ? 'var(--text-subtle)' : 'var(--text)', opacity: off ? '.35' : '1', background: 'transparent', border: '0', cursor: off ? 'default' : 'pointer' }, onclick: off ? null : () => _move(i, dir) }, dir < 0 ? '\u25B2' : '\u25BC');
  // Running remainder of the media pool down the list, for the year.
  const _leftAfter = (() => { let run = C.media || 0; return _ordered.map(x => { run -= x.key === 'lsa' ? (C.lsaYear || 0) : sum(C.rows[x.key].m); return run; }); })();
  // (The Rank column came off again, Dec 16 2026. The lines still list lowest cost per job first until an arrow is used.)
  // ── Office split (per Isaac, Dec 17 2026: "channel listed with a dropdown that shows the office locations and the
  // allocation of the channel spend by office"; "a on top of b"). A: each channel opens to its offices by month, here in the
  // table. B: the Offices card under it. An office's month of a channel = the channel's month x that office's share of the
  // media pool that month (its flight calendar), unless a share was typed for the year (saved as `ox`). Typing an office's
  // year dollars sets its share; the channel's other offices give up or take the difference, so a channel's offices always add
  // up to the channel, and the channels add up to the Media pool.
  // With no offices in the plan, the split runs over the app's own locations (FieldRoutes offices, equal weights until a
  // split is typed) and leaves the media pool alone. A location can be left out of one channel (saved as `oxOff`,
  // { channel: [office names] }): its dollars go to the channel's other locations, so the channel still adds up.
  const OA = (() => {
    const realOff = C.offices.length > 0, names = realOff ? [] : [...new Set((state.offices || []).filter(o => o && String(o.name || '').trim() && o.is_active !== false && !/^office\s*-\s*\d/i.test(String(o.name).trim())).map(o => String(o.name).trim()))];   // "Office -6" and the like are phantom FieldRoutes offices (negative IDs), not markets
    if (!realOff && !names.length) return null;
    const OX = P.ox || {}, HID = P.oxOff || {}, OXM = P.oxM || {};   // oxM: { channel: { location: [12 dollars or null] } }, a month typed on its own
    // oxD: { channel: { location: dollars for the year } } — a market's FIXED budget for the year (per Isaac, Dec 22 2026: "I have fixed amounts for
    // each market im wanting to put in so i understand this may be above or below 100%"). A fixed market keeps its dollars, spread over the months
    // like the channel; it never moves when another market is typed. The markets can then add up to more or less than the channel: the channel row
    // says by how much, and Rebalance either scales the markets to the channel or sets the channel to the markets' total.
    const OXD = P.oxD || {};
    const parts = realOff ? [...C.offices.map(o => ({ n: o.n, m: o.m, off: true })), ...(C.offLeft > 0.05 ? [{ n: 'No office yet', m: C.offRestM, off: false }] : [])]
      : names.map(n => ({ n, m: C.mediaM.map(v => (v || 0) / names.length), off: true }));
    const hid = (ck, q) => (HID[ck] || []).includes(q.n);
    const flat = (ck) => { const o = OX[ck]; if (!o) return null; const raw = parts.map(q => hid(ck, q) ? 0 : Math.max(0, Number(o[q.n]) || 0)), S = raw.reduce((t, v) => t + v, 0); return S > 0 ? Object.fromEntries(parts.map((q, j) => [q.n, raw[j] / S])) : null; };
    const base = (q, ck, k) => { const f = flat(ck); return f ? f[q.n] : (C.mediaM[k] > 0 ? q.m[k] / C.mediaM[k] : 0); };
    const shareK = (q, ck, k) => { if (hid(ck, q)) return 0; const vis = parts.filter(x => !hid(ck, x)), den = vis.reduce((t, x) => t + base(x, ck, k), 0); return den > 0 ? base(q, ck, k) / den : (vis.length ? 1 / vis.length : 0); };
    // A month typed for a location keeps those dollars; what is left of the channel's month goes to its other (untyped,
    // not hidden) locations in proportion, so the channel still adds up.
    const typedK = (q, ck, k) => { if (hid(ck, q)) return null; const a = (OXM[ck] || {})[q.n]; return Array.isArray(a) && a[k] != null ? Number(a[k]) : null; };
    const fixedY = (q, ck) => { if (hid(ck, q)) return null; const v = (OXD[ck] || {})[q.n]; return v == null || v === '' || !isFinite(Number(v)) ? null : Math.max(0, Number(v)); };
    const chY = (m) => m.reduce((t, x) => t + (x || 0), 0);
    // A location's month when it is pinned: a month typed on its own, else its fixed year spread like the channel's months.
    const pinK = (q, ck, m, k) => { const t = typedK(q, ck, k); if (t != null) return t; const F = fixedY(q, ck); if (F == null) return null; const Y = chY(m); return Y > 0 ? F * (m[k] || 0) / Y : F / 12; };
    const monthV = (q, ck, m, k) => { if (hid(ck, q)) return 0; const T = m[k] || 0, own = pinK(q, ck, m, k); if (own != null) return own;
      const vis = parts.filter(x => !hid(ck, x)), pins = vis.map(x => pinK(x, ck, m, k)), tSum = pins.reduce((a, v) => a + (v || 0), 0), un = vis.filter((x, i) => pins[i] == null);
      if (!pins.some(v => v != null)) return T * shareK(q, ck, k); const den = un.reduce((a, x) => a + base(x, ck, k), 0), rest = Math.max(0, T - tSum);
      return den > 0 ? rest * base(q, ck, k) / den : (un.length ? rest / un.length : 0); };
    const yearV = (q, ck, m) => MON.reduce((t, _, k) => t + monthV(q, ck, m, k), 0);
    // Typing a market's year fixes it at those dollars (no other market moves). An empty box un-fixes it.
    const setYear = (q, ck, m, v, raw) => { if (hid(ck, q)) return; const clear = raw != null && String(raw).trim() === '';
      edit(n2 => { const D = Object.assign({}, (n2.oxD || {})[ck] || {}); if (clear) delete D[q.n]; else D[q.n] = Math.max(0, Number(v) || 0);
        n2.oxD = Object.assign({}, n2.oxD || {}); if (Object.keys(D).length) n2.oxD[ck] = D; else delete n2.oxD[ck]; if (!Object.keys(n2.oxD).length) delete n2.oxD;
        if (n2.oxM && n2.oxM[ck]) { const M1 = Object.assign({}, n2.oxM[ck]); delete M1[q.n]; if (Object.keys(M1).length) n2.oxM[ck] = M1; else delete n2.oxM[ck]; if (!Object.keys(n2.oxM).length) delete n2.oxM; } }); };
    const fixedN = (ck) => parts.filter(x => fixedY(x, ck) != null || MON.some((_, k) => typedK(x, ck, k) != null)).length;
    const mktY = (ck, m) => parts.reduce((t, x) => t + (hid(ck, x) ? 0 : yearV(x, ck, m)), 0);
    // Rebalance A: keep each market's share of what was typed and scale the markets to the channel (fixed dollars and typed months become shares).
    const fitToChannel = (ck, m) => { const tot = mktY(ck, m); if (!(tot > 0)) return; const vec = {}; parts.forEach(x => { vec[x.n] = hid(ck, x) ? 0 : yearV(x, ck, m) / tot; });
      edit(n2 => { n2.ox = Object.assign({}, n2.ox || {}); n2.ox[ck] = vec; ['oxD', 'oxM'].forEach(f => { if (n2[f]) { delete n2[f][ck]; if (!Object.keys(n2[f]).length) delete n2[f]; } }); }); };
    const setMonth = (q, ck, k, v) => edit(n2 => { n2.oxM = n2.oxM || {}; const C1 = Object.assign({}, n2.oxM[ck] || {}), a = Array.isArray(C1[q.n]) ? C1[q.n].slice() : Array(12).fill(null); a[k] = v == null ? null : Number(v); C1[q.n] = a; n2.oxM[ck] = C1; });
    const toggleHide = (ck, q) => edit(n2 => { const H = Object.assign({}, n2.oxOff || {}); let l = (H[ck] || []).slice();
      if (l.includes(q.n)) l = l.filter(x => x !== q.n); else if (parts.length - l.length > 1) l.push(q.n); else return;
      if (l.length) H[ck] = l; else delete H[ck]; if (Object.keys(H).length) n2.oxOff = H; else delete n2.oxOff; });
    return { parts, realOff, hid, monthV, yearV, setYear, setMonth, typedK, fixedY, fixedN, mktY, fitToChannel, toggleHide, typed: Object.keys(OX).length > 0 || Object.keys(HID).length > 0 || Object.keys(OXM).length > 0 || Object.keys(OXD).length > 0 }; })();
  const OPENC = state._mkpChOpen = state._mkpChOpen || {};
  // A channel's offices on Actuals with differences on (per Isaac, Dec 23 2026: "see the differences for those months and offices
  // inside of the channels too"): each office's plan (its share of the channel), its actual spend (the Marketing dashboard's
  // office x channel cell: QuickBooks allocated by branch) and the difference to date.
  const offActRows = (ck, name, m, keys) => { if (!OA) return [];
    const lc = (t) => String(t || '').trim().toLowerCase();
    return OA.parts.filter(q => !OA.hid(ck, q)).flatMap(q => { const plan = MON.map((_, k) => OA.monthV(q, ck, m, k));
      const act = keys ? Ds.map(D => { if (!D || !D.hasSpend || !D.x) return null; const bk = Object.keys(D.x).find(b => lc(b) === lc(q.n)); if (!bk) return 0; return keys.reduce((t, kk) => t + (((D.x[bk] || {})[kk] || {}).spend || 0), 0); }) : null;
      return cgroup(q.n, null, null, [{ label: 'plan', vals: plan, both: true }, act ? { label: 'Actual', vals: act, act: true } : null, act ? { label: 'Difference', vals: act.map((v, k) => v == null ? null : v - (plan[k] || 0) * part[k]), act: true, diff: plan } : null],
        { indent: true, plain: '\u2003' + q.n, tip: name + ' \u00b7 ' + q.n }); }); };
  const offRowsFor = (ck, name, m, keys) => { if (!OA) return []; if (actMode) return ACTDIFF ? offActRows(ck, name, m, keys) : [];
    const T = m.reduce((t, x) => t + (x || 0), 0), editable = canEdit && !PH;
    // The channel against its markets (per Isaac, Dec 22 2026): once a market is fixed, the markets can add up to more or less than the
    // channel. Rebalance: scale the markets to the channel, or set the channel to the markets' total.
    const sumRow = (() => { const nFix = OA.fixedN(ck); if (!nFix) return null; const tot = OA.mktY(ck, m), diff = tot - T, off0 = Math.abs(diff) < 1;
      const j = C.rows.findIndex(r => 'c:' + r.n === ck), canSet = P.base === 'budget' && (ck === 'lsa' || j >= 0);
      const setCh = () => edit(n2 => { const scl = (a) => { const o = a.map(v => T > 0 ? Math.round((v || 0) * tot / T) : Math.round(tot / 12)), d = Math.round(tot) - o.reduce((t, v) => t + v, 0), k = o.indexOf(Math.max(...o)); if (k >= 0) o[k] += d; return o; }; if (ck === 'lsa') n2.lsaD = scl(C.lsa); else n2.mix[j].d = scl(C.rows[j].m); });
      const B = (label, tip, fn, attr) => el('button', { type: 'button', [attr]: ck, class: 'rounded-md border px-2 py-0.5 text-[11px] font-bold', style: { borderColor: 'var(--border-2)', color: 'var(--accent)', marginLeft: '8px' }, title: tip, onclick: fn }, label);
      return el('tr', { 'data-mkp-oxsum': ck, style: { background: 'var(--card-2)', borderTop: '1px dotted var(--border)' } }, el('td', { colspan: 16, class: 'px-3 py-1.5 text-[11px]', style: { paddingLeft: '44px' } },
        el('b', {}, 'Markets ' + usd(tot)), ' of the channel\u2019s ' + usd(T) + ' \u00b7 ', off0 ? el('span', { style: { color: '#5F6C5B', fontWeight: '700' } }, 'balanced') : el('span', { style: { color: diff > 0 ? '#DC2626' : '#A9441F', fontWeight: '700' } }, usd(Math.abs(diff)) + (diff > 0 ? ' over' : ' under') + ' (' + (T > 0 ? Math.round(tot / T * 1000) / 10 : 0) + '%)'),
        el('span', { style: muted }, ' \u00b7 ' + nFix + ' fixed'),
        editable && !off0 ? B('Rebalance markets to ' + usd(T), 'Keep each market\u2019s share of what you typed and scale every market so they add up to the channel', () => OA.fitToChannel(ck, m), 'data-mkp-oxfit') : null,
        editable && !off0 && canSet ? B('Set channel to ' + usd(tot), 'Change ' + name + '\u2019s dollars to the markets\u2019 total, month by month in the same shape (it comes out of Left over)', setCh, 'data-mkp-oxsetch') : null)); })();
    return [sumRow].filter(Boolean).concat(OA.parts.map((q, qi) => { const yv = OA.yearV(q, ck, m), off = OA.hid(ck, q), BG = { background: 'var(--card-2)' };
      const _tr = el('tr', { 'data-mkp-offrow': q.n, 'data-mkp-offhid': off ? '1' : '', style: { borderTop: '1px dotted var(--border)', background: 'var(--card-2)', opacity: off ? '.55' : '1' } },
        el('td', { class: 'px-3 py-1 text-[11px] whitespace-nowrap', style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card-2)', paddingLeft: '44px', fontWeight: '500', color: q.off ? 'var(--text)' : 'var(--text-muted)' }, title: name + ' \u00b7 ' + q.n },
          el('span', { style: off ? { textDecoration: 'line-through' } : {} }, q.n), el('span', { class: 'text-[10px]', style: Object.assign({ marginLeft: '6px' }, muted) }, off ? 'left out' : T > 0 ? (Math.round(yv / T * 1000) / 10) + '%' : ''),
          canEdit ? el('button', { type: 'button', 'data-mkp-offhide': q.n, class: 'text-[10px] font-semibold underline', style: { marginLeft: '8px', color: 'var(--accent)' }, title: off ? 'Put ' + q.n + ' back in ' + name : 'Leave ' + q.n + ' out of ' + name + ': its spend goes to the other locations',
            onclick: () => OA.toggleHide(ck, q) }, off ? 'Show' : 'Hide') : null),
        el('td', { class: 'px-2 py-1', style: Object.assign({}, RULE, BG) }),
        el('td', { class: 'px-1 py-1 text-left tabular-nums whitespace-nowrap', style: Object.assign({ fontWeight: '700' }, BG, RULE) },
          editable && !off ? (() => { const fx = OA.fixedY(q, ck) != null, b = el('input', { type: 'text', inputmode: 'decimal', value: fmt.usd0(yv), 'data-mp': 'oy_' + ck + '_' + qi, 'data-mkp-oxfixed': fx ? '1' : '',
              title: name + ' \u00b7 ' + q.n + (fx ? '. Fixed at these dollars for the year. Clear the box to let it share the channel again.' : '. Type this market\u2019s dollars for the year to fix it; no other market moves.'),
              class: 'rounded-md border px-1.5 py-1 text-[11px] tabular-nums text-left', style: { width: '84px', borderColor: fx ? 'var(--text)' : 'var(--border)', background: 'var(--card)', color: 'var(--text)', fontWeight: fx ? '800' : '400' },
              onchange: (e) => OA.setYear(q, ck, m, num(e.target.value), e.target.value), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } }); return b; })() : usd(yv)),
        el('td', { class: 'px-2 py-1', style: Object.assign({}, RULE, BG) }),
        ...MON.map((_, k) => { const v = OA.monthV(q, ck, m, k);
          if (!editable || off) return cell(usd(v), { fontSize: '11px', color: 'var(--text-muted)', background: 'var(--card-2)' });
          const typed = OA.typedK(q, ck, k) != null;
          return el('td', { class: 'px-1 py-1 text-left', style: Object.assign({ background: 'var(--card-2)' }, RULE, typed ? { boxShadow: 'inset 0 -2px 0 var(--accent)' } : {}) },
            inp('om_' + ck + '_' + qi + '_' + k, fmt.usd0(v), (x) => OA.setMonth(q, ck, k, x), 72, MON[k] + ' \u00b7 ' + q.n + '. Type this location\u2019s dollars for the month; the channel\u2019s other locations share what is left of ' + usd(m[k] || 0))); }));
      return DAILY_CH.test(name) && !off ? addDaily(_tr, 2, 4, MON.map((_, k) => OA.monthV(q, ck, m, k))) : _tr; })); };
  const offToggle = (ck, name) => { if (!OA || (actMode && !ACTDIFF)) return null; const on = OPENC[ck] === true;
    return el('button', { type: 'button', 'data-mkp-offtog': ck, title: (on ? 'Hide' : 'Show') + ' ' + name + ' by office', 'aria-expanded': String(on), style: { fontSize: '10px', lineHeight: '1', marginRight: '6px', padding: '2px 3px', color: 'var(--text)', background: 'transparent', border: '0', cursor: 'pointer' },
      onclick: () => { OPENC[ck] = !on; mountApp(); } }, on ? '\u25BE' : '\u25B8'); };
  const rankedRows = _ordered.flatMap((x, i) => { const c0 = x.rows[0] && x.rows[0].cells[0]; if (!c0) return x.rows;
    // (The up/down arrows are gone, Dec 17 2026, per Isaac: the lines always list lowest cost per job first.)
    const _ck = x.key === 'lsa' ? 'lsa' : 'c:' + C.rows[x.key].n, _nm = x.key === 'lsa' ? 'Google Local Services' : C.rows[x.key].n, _mm = x.key === 'lsa' ? C.lsa : C.rows[x.key].m, _tg = offToggle(_ck, _nm);
    const _keys = x.key === 'lsa' ? [MKP_LSA_CH] : (C.rows[x.key].ch && firstOf.get(C.rows[x.key].ch) === x.key ? [C.rows[x.key].ch] : null);
    if (_tg) c0.prepend(_tg);
    if (canEdit && !actMode) {
      c0.prepend(el('span', { class: 'inline-flex flex-col', 'data-mkp-arrows': '1', style: { marginRight: '6px', verticalAlign: 'middle' } }, _arrow(i, -1, i === 0), _arrow(i, 1, i === _ordered.length - 1)));
      // (The "left after" line under each channel was taken off again per Isaac, Dec 23 2026.)
      const lft = _leftAfter[i]; if (false) c0.append(el('div', { 'data-mkp-leftafter': '1', class: 'text-[10px] tabular-nums', title: 'What is left of the media pool for the year after this line and every line above it',
        style: { marginLeft: '30px', marginTop: '1px', color: lft < -0.5 ? '#DC2626' : 'var(--text-muted)', fontWeight: lft < -0.5 ? '700' : '400' } }, lft < -0.5 ? usd(-lft) + ' over the pool' : usd(lft) + ' left after'));
    }
    return _tg && OPENC[_ck] === true ? [...x.rows, ...offRowsFor(_ck, _nm, _mm, _keys)] : x.rows; });
  const budgetM = MON.map((_, i) => (C.fee[i] || 0) + (C.mediaM[i] || 0));
  // Month's budget and Left to spend stay pinned under the month header while the page scrolls (per Isaac, Dec 18 2026:
  // "freeze months budget and then move the left to spend row below months budget and have that column freeze too").
  const _pin = (rs, first, topLine) => { rs.forEach((tr, ri) => { if (tr && tr.setAttribute) { tr.setAttribute('data-mkp-pin', '1'); tr.style.position = 'relative'; tr.style.zIndex = '4';
      // Collapsed table borders do not travel with a moved row, so rows behind showed through the gaps: each cell paints its own colour a little past its edges (the first row reaches up to the month header).
      Array.from(tr.cells).forEach(td => { const bgc = td.style.background || tr.style.background || 'var(--card)'; td.style.background = bgc; const ln = td.style.borderLeft ? 'inset 1px 0 0 var(--border), ' : '';
        td.style.borderLeft = '0'; td.style.borderTop = '0'; td.style.boxShadow = (topLine && ri === 0 ? 'inset 0 2px 0 var(--text), ' : '') + ln + '0 ' + (first && ri === 0 ? '-12px' : '0') + ' 0 2px ' + bgc; }); tr.style.borderTop = '0'; } }); return rs; };
  const _pin1 = (rs) => _pin(rs, true);
  const _leftRows = _pin(cgroup(over ? 'Over budget' : 'Left to spend', el('td', { class: 'px-2 py-1.5 text-left tabular-nums', title: 'Of the whole marketing budget', style: { fontWeight: '800', color: over ? '#DC2626' : '#5F6C5B' } }, (C.budget > 0 ? Math.abs(C.leftYear / C.budget * 100) : Math.abs(leftShare)).toFixed(1) + '%'), null, [{ label: '', vals: C.left, total: C.leftYear, f: leftF }], { indent: true, band: true, tip: 'What the channels have not taken, month by month' }), false, true);
  const calRows = [
      // The month's whole marketing budget on top (per Isaac, Dec 10 2026): what there is to place before any line takes it.
      ..._pin1(cgroup('Marketing budget', null, null, [{ label: actMode ? 'plan' : '', vals: budgetM, both: true }], { strong: true, blank: true, tip: 'What there is to spend: the new-revenue goal \u00d7 the Marketing spend \u00f7 new revenue lever, month by month (fixed costs plus the media pool). The channels below are what is allocated against it' })),
      ..._leftRows,
      sect('Fixed costs', ''),
      ...fixedRows, addFixed,
      ...cgroup('Total fixed costs', null, null, [{ label: actMode ? 'plan' : '', vals: C.fee, both: true }, ...(() => { const a = started ? actOf([agencyCh], false) : null; return a ? [{ label: 'Actual', vals: a, act: true }, { label: 'Difference', vals: a.map((v, k) => v == null ? null : v - (C.fee[k] || 0) * part[k]), act: true, diff: C.fee }] : []; })()],
        { strong: true, band: true, tip: 'Fixed costs have no channel of their own, so they have no revenue line. Actual spend is everything counted as ' + agencyCh + ' in QuickBooks.' }),
      sect('Variable costs \u00b7 media', ''),
      ...cgroup('Media pool', null, null, [{ label: actMode ? 'plan' : '', vals: C.mediaM, total: C.media, both: true }, ...(() => { const a = started ? actOf(paidKeys, false) : null; return a ? [{ label: 'Actual', vals: a, act: true }, { label: 'Difference', vals: a.map((v, k) => v == null ? null : v - (C.mediaM[k] || 0) * part[k]), act: true, diff: C.mediaM }] : []; })()],
        { strong: true, band: true, tip: 'Budget \u2212 fixed costs: Google Local Services plus the channels below' }),
      // ("Left for the channels" row removed per Isaac, Dec 1 — Local Services is one always-on channel among several;
      // what nobody has taken is the Left over line at the bottom.)
      ...rankedRows,
      // Add a channel (per Isaac, Nov 25): pick one of the app's channels or type a new name; it joins at 0% and takes
      // its share out of Left over.
      // Channels (per Isaac, Dec 17 2026: "bring them in, but then I just select the ones I want to add to the media pool and
      // we hide the rest"): every active FieldRoutes source is listed here; a ticked one is a line in the plan, the rest stay
      // out of sight. Ticking adds it at 0%; unticking takes it out (asked first when it has dollars in the plan).
      canEdit && !actMode ? (() => { const all = (typeof spqChannelOptions === 'function' ? spqChannelOptions({ withHidden: true }) : []), have = new Set(C.rows.map(r => r.ch).filter(Boolean)); if (P.lsaOff !== true) have.add(MKP_LSA_CH);
        const open = state._mkpChPick === true, nIn = all.filter(c => have.has(c)).length;
        // Which of these are hidden in FieldRoutes (as of the last sync): a channel is marked only when every source behind it is hidden.
        const hidFR = (() => { const vis = new Set(), hid = new Set(); for (const x of (state.sources || [])) { if (!x || !x.fr_source_id || (x.is_active === false && x.fr_visible !== false)) continue; const n = String(x.name || '').trim(); if (!n) continue; const ch = typeof frChannelOf === 'function' ? frChannelOf(n) : n; (x.fr_visible === false ? hid : vis).add(ch); } return new Set([...hid].filter(c => !vis.has(c))); })();
        const tog = (c, on) => { if (c === MKP_LSA_CH) { if (on) edit(n => { delete n.lsaOff; }); else if (!C.lsaYear || window.confirm('Take Google Local Services out of the plan? Its ' + usd(C.lsaYear) + ' is released.')) edit(n => { n.lsaOff = true; }); else mountApp(); return; }
          if (on) { edit(n => { n.mix = (n.mix || []).concat([{ n: c, ch: c, p: 0 }]); }); return; }
          const dollars = C.rows.filter(r => r.ch === c).reduce((t, r) => t + sum(r.m), 0);
          if (dollars > 0.5 && !window.confirm('Take ' + c + ' out of the plan? Its ' + usd(dollars) + ' is released.')) { mountApp(); return; }
          edit(n => { n.mix = (n.mix || []).filter(t => t && t.ch !== c); }); };
        return el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { colspan: 16, class: 'px-3 py-1.5', style: { paddingLeft: '14px' } },
          el('button', { type: 'button', 'data-mkp-chpick': '1', class: 'rounded-md border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)', color: 'var(--accent)' }, 'aria-expanded': String(open), onclick: () => { state._mkpChPick = !open; mountApp(); } },
            (open ? '\u25BE ' : '\u25B8 ') + 'Channels in the plan \u00b7 ' + nIn + ' of ' + all.length + ' sources'),
          open ? el('div', { 'data-mkp-chlist': '1', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '6px 16px', padding: '10px 2px 4px' } },
            ...all.map(c => { const on = have.has(c);
              return el('label', { class: 'inline-flex items-center text-[12px]', style: { gap: '7px', cursor: 'pointer', fontWeight: on ? '700' : '500', color: on ? 'var(--text)' : 'var(--text-muted)' } },
                el('input', { type: 'checkbox', checked: on, 'data-mkp-chk': c, onchange: (e) => tog(c, e.target.checked) }), c,
                hidFR.has(c) ? el('span', { class: 'text-[10px]', style: { color: 'var(--text-subtle)', fontWeight: '500' }, title: 'Hidden in FieldRoutes at the last sync' }, 'hidden') : null); })) : null)); })() : null,
      // Total variable costs (per Isaac, Dec 9: "like you did with total fixed costs"): what Google Local Services and
      // the channels take, i.e. total spend less fixed costs. The Media pool above is the money available; Left over
      // below is the pool less this row.
      ...(() => { const V = C.total.map((t, k) => t - (C.fee[k] || 0)), a = started ? actOf(paidKeys, false) : null;
        return cgroup('Total variable costs', null, null, [{ label: actMode ? 'plan' : '', vals: V, both: true }, ...(a ? [{ label: 'Actual', vals: a, act: true }, { label: 'Difference', vals: a.map((v, k) => v == null ? null : v - V[k] * part[k]), act: true, diff: V }] : [])],
          { strong: true, band: true, tip: 'Google Local Services plus every channel in the plan' }); })(),
      // Total spend (was "Placed" until Dec 14 2026, per Isaac) = every line above, fixed and variable; Left to place = the month's budget less that (per Isaac, Dec 10 2026).
      ...(actMode ? [] : cgroup('Total spend', null, null, [{ label: '', vals: C.total }], { strong: true, band: true, blank: true, tip: 'Fixed costs plus every channel, month by month' })),
      started && otherKeys.length ? cgroup('Not in the plan', null, null, [{ label: 'actual', vals: actOf(otherKeys, false), act: true }, { label: 'Actual revenue', vals: actOf(otherKeys, true), act: true, rev: true }], { indent: true, tip: otherTip }) : [],
      ].flat();
  // Total spend and All new revenue close the Media calendar itself (per Isaac, Dec 9: "get rid of the revenue plan
  // table, we should have that in the media calendar table above ... add a total at the bottom"). The separate
  // Revenue plan card is gone; the goal by month is also on the Seasonal curve card.
  // Projected revenue is not repeated per channel or as a total: the new-revenue goal IS the projection (per Isaac,
  // Dec 1), and spend × the ROAS benchmark is flat where the goal is seasonal.
  const _spA = started ? actOf([agencyCh, ...paidKeys], false) : null, _rvA = started ? actOf(allKeys, true) : null;
  const totalRows = [
      ...cgroup('Total spend', null, null, [{ label: actMode ? 'plan' : '', vals: C.total, both: true },
        _spA ? { label: 'Actual', vals: _spA, act: true } : null,
        _spA ? { label: 'Difference', vals: _spA.map((v, k) => v == null ? null : v - (C.total[k] || 0) * part[k]), act: true, diff: C.total } : null,
        /* Actual revenue · paid channels removed (per Isaac, Dec 22 2026) */], { strong: true, band: true, blank: true, tip: 'Spend, fixed + variable' }),
      // The whole goal, paid or not: every Office Staff new sale, including channels with no spend (Organic, referrals).
      ...cgroup('New-revenue goal', null, null, [{ label: actMode ? 'goal' : '', vals: C.goal, both: true }, _rvA ? { label: 'Actual \u00b7 all channels', vals: _rvA, act: true, rev: true, cmp: C.goal } : null], { strong: true, band: true, blank: true, tip: 'Every Office Staff new sale, including channels with no spend, against the new-revenue goal' }),
      ...cgroup(actMode ? 'Marketing spend %' : 'Spend \u00f7 goal', null, null, [
        // (The Spend ÷ goal row on Projections is gone per Isaac, Dec 9. Actuals keeps Spend ÷ revenue.)
        _spA && _rvA ? (() => { const sp0 = Ds.map(D => D && D.hasSpend ? (D.spend || 0) : null), rv0 = Ds.map(D => D ? (D.cv || 0) : null);
          const S = sp0.reduce((a, v) => a + (v || 0), 0), Rv = rv0.reduce((a, v) => a + (v || 0), 0);
          return { label: '', vals: sp0.map((v, k) => v != null && rv0[k] > 0 ? v / rv0[k] : null), act: true, f: (v) => pct(v, 1), total: Rv > 0 && S > 0 ? S / Rv : null }; })() : null], { strong: true, band: true, blank: true, tip: 'Every QuickBooks marketing dollar \u00f7 Office Staff new revenue: the CAC % card\u2019s basis' }),
      // CAC % (per Isaac, Dec 21 2026: "CAC % row would be all in costs"): marketing spend plus wages and incentives (the
      // Spend tab, as the CAC % card counts them) \u00f7 the same actual new revenue.
      ...(actMode && _spA && _rvA ? cgroup('CAC %', null, null, [(() => { const lab = Ds.map(D => D ? (D.labor || 0) : 0), sp0 = Ds.map(D => D && D.hasSpend ? (D.spend || 0) : null), rv0 = Ds.map(D => D ? (D.cv || 0) : null);
          const S = sp0.reduce((a, v, k) => a + (v == null ? 0 : v + lab[k]), 0), Rv = rv0.reduce((a, v) => a + (v || 0), 0);
          return { label: '', vals: sp0.map((v, k) => v != null && rv0[k] > 0 ? (v + lab[k]) / rv0[k] : null), act: true, f: (v) => pct(v, 1), total: Rv > 0 && S > 0 ? S / Rv : null }; })()],
        { strong: true, band: true, blank: true, tip: 'All-in: every QuickBooks marketing dollar + wages and incentives \u00f7 Office Staff new revenue, the CAC % card\u2019s basis' }) : [])].flat();
  // The Media calendar has no Cost column (per Isaac, Dec 9: "get rid of the cost column. Move that to the what the
  // spend buys table so it cleans up the media plan table a bit but then we can still use it"). Its rows are built
  // four columns wide like the other tables, then the fourth is taken out; the three left share the same total width,
  // so the months still line up with the tables above and below.
  const dropCols = (rows, idx) => { rows.forEach(tr => { if (!tr || !tr.cells) return; if (tr.cells.length === 16) idx.forEach(k => tr.deleteCell(k)); else if (tr.cells.length === 1 && tr.cells[0].colSpan === 16) tr.cells[0].colSpan = 16 - idx.length; }); return rows; };
  const noCost = (rows) => dropCols(rows, [3]);
  // ── One month at a time ──
  const monthBody = !monthMode || PHP ? null : (() => { const i = calMonth, pv = i > 0 ? i - 1 : null, nx = i < 11 ? i + 1 : null, bud = budgetM[i] || 0, acv = Number(P.acv) || 0;
    // ── One board for the month (per Isaac, Dec 11 2026, from the "allocating by what the spend buys" mockups:
    // "lets go with Option A i like it"). What the spend buys and the Media calendar in one place: four tiles (budget,
    // placed, what it buys, blended cost per job), then each channel cheapest job first with the dollars you type, its
    // share, the jobs and new revenue those dollars buy and the return. "Most / mo" is the most a channel can take in
    // a month before its cost per job stops holding; "Fill the cheapest first" places the month's variable dollars
    // down the list up to those ceilings (mkpFillCheapest). A channel with no ceiling typed, or no cost per job yet,
    // keeps what it has. Jobs = dollars ÷ the channel's own cost per job; revenue = jobs × the plan's contract value.
    const putD = (get, put) => (n2, x) => { const cur = get(n2), d = Array.isArray(cur) && cur.length === 12 ? cur.slice() : Array(12).fill(null); d[i] = mkpSnap(x); put(n2, d); };
    const items = [{ name: 'Google Local Services', ch: MKP_LSA_CH, m: C.lsa, d: C.lsaD, id: 'mlsa', cap: Number(P.lsaCap) || 0, put: putD(n2 => n2.lsaD, (n2, d) => { n2.lsaD = d; }), putCap: (n2, x) => { if (x > 0) n2.lsaCap = x; else delete n2.lsaCap; } },
      ...C.rows.map((r, j) => ({ name: r.n, ch: r.ch, m: r.m, d: r.d, id: 'mcd' + j, cap: Number(((P.mix || [])[j] || {}).cap) || 0, put: putD(n2 => n2.mix[j].d, (n2, d) => { n2.mix[j].d = d; }), putCap: (n2, x) => { if (x > 0) n2.mix[j].cap = x; else delete n2.mix[j].cap; } }))]
      .map(x => Object.assign(x, { cpj: cpjOf(x.ch), w: sum(x.m), set: (v) => edit(n2 => x.put(n2, v)) })).sort((a, b) => (a.cpj == null) - (b.cpj == null) || (a.cpj || 0) - (b.cpj || 0) || b.w - a.w);
    const placed = C.total[i] || 0, left = bud - placed, fee = C.fee[i] || 0;
    const mth = (t, tip, right) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
    const mtd = (kids, st, right) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap ' + (right ? 'text-right' : 'text-left'), style: Object.assign({}, st || {}) }, ...[].concat(kids));
    const maxV = Math.max(1, ...items.map(x => x.m[i] || 0));
    const shareBar = (v) => el('div', { class: 'flex items-center', style: { gap: '8px' } }, el('div', { style: { flex: '1 1 0', minWidth: '60px', height: '8px', borderRadius: '999px', background: 'var(--card-2)', overflow: 'hidden' } }, el('div', { style: { width: Math.round(v / maxV * 100) + '%', height: '100%', borderRadius: '999px', background: '#5F6C5B' } })),
      el('span', { class: 'tabular-nums', style: { width: '44px', textAlign: 'right', color: 'var(--text-muted)' } }, bud > 0 ? (v / bud * 100).toFixed(1) + '%' : '—'));
    const colOf = (cpj) => cpj == null || _cpjTarget == null ? undefined : cpj <= _cpjTarget ? '#5F6C5B' : cpj <= _cpjTarget * 1.25 ? '#A9441F' : '#DC2626';
    let jobsT = 0, revT = 0, known = 0;
    const rows = items.map((x, k) => { const v = x.m[i] || 0, jobs = x.cpj > 0 ? v / x.cpj : null, typed = false, col = colOf(x.cpj);
      if (jobs != null) { jobsT += jobs; revT += jobs * acv; known += v; }
      const capBox = inp(x.id + '_cap', x.cap > 0 ? fmt.usd0(x.cap) : '', (c) => edit(n2 => x.putCap(n2, c)), 84, 'The most ' + x.name + ' can take in a month. Used by “Fill the cheapest first”. Blank = leave this channel as it is.');
      if (capBox && capBox.tagName === 'INPUT') capBox.placeholder = 'no ceiling';
      return el('tr', { class: 'border-t', 'data-mkp-mrow': x.name, style: { borderColor: 'var(--border)' } },
        el('td', { class: 'px-3 py-2 font-semibold whitespace-nowrap' }, el('span', { style: { display: 'inline-block', width: '20px', height: '20px', lineHeight: '20px', textAlign: 'center', borderRadius: '999px', background: x.cpj != null ? 'var(--text)' : 'var(--card-2)', color: x.cpj != null ? 'var(--bg, #fff)' : 'var(--text-muted)', fontSize: '10px', fontWeight: '700', marginRight: '8px' } }, x.cpj != null ? String(k + 1) : '–'), x.name),
        mtd(x.cpj != null ? usd(x.cpj) : '—', { fontWeight: '800', color: col }),
        mtd(el('span', { style: typed ? { display: 'inline-block', boxShadow: '0 2px 0 var(--accent)' } : {} }, inp(x.id + '_' + i, fmt.usd0(v), x.set, 96, MON[i] + ' ' + year + '')), { fontWeight: '700' }),
        mtd(shareBar(v), { minWidth: '180px' }),
        mtd(capBox),
        mtd(jobs != null ? int(jobs) : '—', null, true), mtd(jobs != null ? usd(jobs * acv) : '—', { fontWeight: '600' }, true),
        mtd(x.cpj > 0 && acv > 0 ? (acv / x.cpj).toFixed(1) + 'x' : '—', { fontWeight: '700', color: col }, true)); });
    const feeRow = el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: 'px-3 py-2 font-semibold whitespace-nowrap', style: muted }, el('span', { style: { display: 'inline-block', width: '20px', marginRight: '8px' } }), 'Fixed costs'), mtd('—'), mtd(usd(fee), { fontWeight: '700' }), mtd(shareBar(fee)), mtd(''), mtd('—', null, true), mtd('—', null, true), mtd('—', null, true));
    const blended = jobsT > 0 ? known / jobsT : null;
    const tileB = (label, val, sub2, dark, color) => el('div', { 'data-mkp-tile': label, style: { flex: '1 1 140px', minWidth: '0', borderRadius: 'var(--r-ctl)', padding: '12px 14px', background: dark ? 'var(--text)' : 'var(--card)', color: dark ? 'var(--bg, #fff)' : 'var(--text)', border: '1px solid ' + (dark ? 'var(--text)' : 'var(--border)') } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { opacity: dark ? '.75' : '1', color: dark ? 'inherit' : 'var(--text-muted)' } }, label),
      el('div', { class: 'font-display tabular-nums', style: { fontSize: '28px', lineHeight: '1.1', marginTop: '2px', color: color || 'inherit' } }, val),
      el('div', { class: 'text-[11px]', style: { opacity: dark ? '.8' : '1', color: dark ? 'inherit' : 'var(--text-muted)' } }, sub2));
    const tiles = el('div', { 'data-mkp-tiles': '1', class: 'flex flex-wrap', style: { gap: '10px', padding: '2px 16px 12px' } },
      tileB('Budget', usd(bud), 'for ' + MON[i] + ' · goal ' + usd(C.goal[i]), true),
      tileB('Total spend', usd(placed), left < -0.5 ? usd(-left) + ' over budget' : usd(left) + ' left to spend', false, left < -0.5 ? '#DC2626' : undefined),
      tileB('It buys', jobsT > 0 ? int(jobsT) + ' jobs' : '—', jobsT > 0 ? usd(revT) + ' new revenue at ' + usd(acv) + ' a job' : 'fills in once the channels have a cost per job'),
      tileB('Blended cost / job', blended != null ? usd(blended) : '—', _cpjTarget != null ? 'target ' + usd(_cpjTarget) : '', false, colOf(blended)));
    // Fill and reset. One save each.
    const anyCap = items.some(x => x.cap > 0 && x.cpj > 0), anyTyped = false;   // fixed dollars: there are no shares to go back to
    const doFill = () => { const out = mkpFillCheapest(items.map(x => ({ key: x.id, cpj: x.cpj, cur: x.m[i] || 0, cap: x.cap })), bud - fee);
      edit(n2 => { for (const x of items) if (out.amounts[x.id] != null && Math.abs(out.amounts[x.id] - (x.m[i] || 0)) > 0.5) x.put(n2, Math.round(out.amounts[x.id])); }); };
    const doReset = () => edit(n2 => { for (const x of items) if (x.d && x.d[i] != null) x.put(n2, null); });
    const bar = canEdit ? el('div', { class: 'flex items-center flex-wrap', style: { gap: '8px', padding: '10px 16px', borderTop: '1px solid var(--border)' } },
      el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Cheapest job first'), el('span', { class: 'flex-1' }),
      anyTyped ? el('button', { type: 'button', 'data-mkp-resetmo': '1', class: 'rounded-lg border px-3 text-[12px] font-bold', title: 'Clear what was typed for ' + MON[i] + ' and go back to each channel’s share of the year', style: { minHeight: '32px', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onclick: doReset }, 'Back to the plan’s shares') : null,
      el('button', { type: 'button', 'data-mkp-fill': anyCap ? '1' : '0', disabled: anyCap ? null : true, class: 'rounded-lg px-3 text-[12px] font-bold', title: anyCap ? 'Place ' + MON[i] + '’s ' + usd(bud - fee) + ' down the list, cheapest job first, up to each channel’s Most / mo' : 'Type the most at least one channel can take a month (Most / mo) first',
        style: { minHeight: '32px', background: anyCap ? 'var(--accent)' : 'var(--card-2)', color: anyCap ? 'var(--accent-text)' : 'var(--text-muted)', cursor: anyCap ? 'pointer' : 'default' }, onclick: anyCap ? doFill : null }, 'Fill the cheapest first')) : null;
    // Month cards (per Isaac, Dec 11 2026: "we need to clean these top media calendar cards up"). They were 72px
    // buttons carrying the app's 11px control class, which pins a button to 28px tall, so the budget under the month
    // name was cut off. Now: twelve equal cards across the full width (six across on a phone), the month, its budget
    // in full thousands, and a thin bar for its share of the biggest month, so the year's shape reads at a glance.
    // A red dot marks a month with more placed than its budget.
    const _moMax = Math.max(1, ...budgetM.map(v => Number(v) || 0)), _moPhone = (() => { try { return window.matchMedia('(max-width: 640px)').matches; } catch (e) { return false; } })();
    const tabs = el('div', { 'data-mkp-months': '1', style: { display: 'grid', gridTemplateColumns: 'repeat(' + (_moPhone ? 6 : 12) + ', minmax(0, 1fr))', gap: '6px', padding: '10px 16px', borderTop: '1px solid var(--border)' } }, ...MON.map((m, k) => { const on = k === i, b = Number(budgetM[k]) || 0, over = (C.total[k] || 0) > b + 0.5;
      return el('button', { type: 'button', 'data-mkp-mo': String(k), 'aria-pressed': on ? 'true' : 'false', title: m + ' ' + year + ' \u00b7 budget ' + usd(b) + ' \u00b7 placed ' + usd(C.total[k] || 0) + (over ? ' (over)' : ''),
        style: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '3px', minWidth: '0', padding: '7px 8px 6px', textAlign: 'left', cursor: 'pointer', borderRadius: 'var(--r-ctl)', border: '1px solid ' + (on ? 'var(--text)' : 'var(--border)'), background: on ? 'var(--text)' : 'var(--card)', color: on ? 'var(--bg, #fff)' : 'var(--text)' },
        onclick: () => { state._mkpCalMonth = k; mountApp(); } },
        el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px', fontSize: '12px', fontWeight: '700', lineHeight: '1.2' } }, el('span', {}, m), over ? el('span', { 'aria-label': 'over budget', style: { width: '6px', height: '6px', borderRadius: '999px', background: '#DC2626', flexShrink: '0' } }) : null),
        el('div', { class: 'tabular-nums', style: { fontSize: '11px', lineHeight: '1.2', fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, monospace", opacity: on ? '.85' : '.7', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, '$' + Math.round(b / 1000).toLocaleString('en-US') + 'K'),
        el('div', { style: { height: '4px', borderRadius: '999px', background: on ? 'rgba(255,255,255,.25)' : 'var(--card-2)', overflow: 'hidden', marginTop: '2px' } }, el('div', { style: { width: Math.round(b / _moMax * 100) + '%', height: '100%', borderRadius: '999px', background: on ? 'var(--accent)' : '#5F6C5B' } }))); }));
    return el('div', { 'data-mkp-monthview': String(i) }, tabs, tiles, bar,
      el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse', minWidth: '940px' } },
        el('thead', {}, el('tr', {}, mth('Channel'), mth('Cost/job', 'Each channel\u2019s own last three closed months: marketing spend \u00f7 new sales'), mth(MON[i] + ' budget', 'Type this month\u2019s dollars. Only this month changes'), mth('Share of ' + MON[i], 'Of this month\u2019s whole marketing budget'),
          mth('Most / mo', 'The most this channel can take in a month. \u201cFill the cheapest first\u201d stops there'), mth('Jobs', 'This month\u2019s dollars \u00f7 the channel\u2019s cost per job', true), mth('New revenue', 'Jobs \u00d7 the plan\u2019s contract value', true), mth('Return', 'Contract value \u00f7 cost per job', true))),
        el('tbody', {}, ...rows, feeRow)))); })();
  // The Media calendar on a phone: the same month board as the desktop's Month view (cheapest job first, the dollars
  // typed per channel, ceilings and "Fill the cheapest first"), as a list. Whole year is the year's dollars, read only.
  const phCal = !PHP ? null : (() => { const i = phYear ? null : calMonth, acv = Number(P.acv) || 0;
    const putD = (get, put) => (n2, x) => { const cur = get(n2), d = Array.isArray(cur) && cur.length === 12 ? cur.slice() : Array(12).fill(null); d[i] = mkpSnap(x); put(n2, d); };
    const items = [{ name: 'Google Local Services', ch: MKP_LSA_CH, m: C.lsa, d: C.lsaD, id: 'mlsa', cap: Number(P.lsaCap) || 0, put: putD(n2 => n2.lsaD, (n2, d) => { n2.lsaD = d; }), putCap: (n2, x) => { if (x > 0) n2.lsaCap = x; else delete n2.lsaCap; } },
      ...C.rows.map((r, j) => ({ name: r.n, ch: r.ch, m: r.m, d: r.d, id: 'mcd' + j, cap: Number(((P.mix || [])[j] || {}).cap) || 0, put: putD(n2 => n2.mix[j].d, (n2, d) => { n2.mix[j].d = d; }), putCap: (n2, x) => { if (x > 0) n2.mix[j].cap = x; else delete n2.mix[j].cap; } }))]
      .map(x => Object.assign(x, { cpj: cpjOf(x.ch), w: sum(x.m), v: phPk(x.m), set: (v) => edit(n2 => x.put(n2, v)) })).sort((a, b) => (a.cpj == null) - (b.cpj == null) || (a.cpj || 0) - (b.cpj || 0) || b.w - a.w);
    const bud = phPk(budgetM), placed = phPk(C.total), left = bud - placed, fee = phPk(C.fee), maxV = Math.max(1, fee, ...items.map(x => x.v));
    const colOf = (cpj) => cpj == null || _cpjTarget == null ? undefined : cpj <= _cpjTarget ? '#5F6C5B' : cpj <= _cpjTarget * 1.25 ? '#A9441F' : '#DC2626';
    const capsOpen = canEdit && i != null && state._mkpPhCaps === true;
    const bar = (v) => el('div', { style: { height: '6px', borderRadius: '999px', background: 'var(--card-2)', overflow: 'hidden', marginTop: '6px' } }, el('div', { style: { width: Math.round(v / maxV * 100) + '%', height: '100%', borderRadius: '999px', background: '#5F6C5B' } }));
    const rows = items.map(x => { const typed = false;
      const capBox = capsOpen ? inp(x.id + '_cap', x.cap > 0 ? fmt.usd0(x.cap) : '', (c) => edit(n2 => x.putCap(n2, c)), 96, 'The most ' + x.name + ' can take in a month') : null;
      if (capBox && capBox.tagName === 'INPUT') capBox.placeholder = 'no ceiling';
      return el('div', { 'data-mkp-pch': x.name, style: { padding: '10px 0', borderTop: '1px solid var(--border)' } },
        el('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } },
          el('div', { style: { flex: '1 1 0', minWidth: '0' } },
            el('div', { style: { display: 'flex', alignItems: 'baseline', gap: '6px' } }, el('span', { class: 'font-bold', style: { fontSize: '13px', minWidth: '0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, x.name),
              x.cpj != null ? el('span', { class: 'tabular-nums', style: { fontSize: '11px', fontWeight: '700', flexShrink: '0', color: colOf(x.cpj) || 'var(--text-muted)' } }, usd(x.cpj) + ' / job') : null),
            bar(x.v)),
          i != null && canEdit ? el('span', { style: Object.assign({ flexShrink: '0' }, typed ? { boxShadow: '0 2px 0 var(--accent)' } : {}) }, inp(x.id + '_' + i, fmt.usd0(x.v), x.set, 96, MON[i] + ' ' + year + ''))
            : el('span', { class: 'tabular-nums font-black', style: { fontSize: '13px', flexShrink: '0' } }, usd(x.v))),
        capBox ? el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginTop: '6px', fontSize: '11px', color: 'var(--text-muted)' } }, 'Most a month', capBox) : null); });
    const anyCap = items.some(x => x.cap > 0 && x.cpj > 0), anyTyped = false;
    const doFill = () => { const out = mkpFillCheapest(items.map(x => ({ key: x.id, cpj: x.cpj, cur: x.m[i] || 0, cap: x.cap })), bud - fee);
      edit(n2 => { for (const x of items) if (out.amounts[x.id] != null && Math.abs(out.amounts[x.id] - (x.m[i] || 0)) > 0.5) x.put(n2, Math.round(out.amounts[x.id])); }); };
    const doReset = () => edit(n2 => { for (const x of items) if (x.d && x.d[i] != null) x.put(n2, null); });
    const btns = canEdit && i != null ? el('div', { 'data-mkp-pbar': '1', style: { display: 'flex', flexWrap: 'wrap', gap: '8px', paddingTop: '10px', borderTop: '1px solid var(--border)' } },
      phBtn(capsOpen ? 'Hide ceilings' : 'Ceilings', { 'data-mkp-capstog': '1', onclick: () => { state._mkpPhCaps = !capsOpen; mountApp(); } }),
      anyTyped ? phBtn('Back to the plan’s shares', { 'data-mkp-resetmo': '1', onclick: doReset }) : null,
      phBtn('Fill the cheapest first', { 'data-mkp-fill': anyCap ? '1' : '0', disabled: anyCap ? null : true, onclick: anyCap ? doFill : null }, true, !anyCap)) : null;
    return el('div', { 'data-mkp-phcal': i == null ? 'year' : String(i) }, phBody(
      phTiles(phTile('Budget', usd(bud), i != null ? 'goal ' + usd(C.goal[i]) : 'goal ' + usd(sum(C.goal))),
        phTile(left < -0.5 ? 'Over budget' : 'Left to spend', usd(Math.abs(left)), bud > 0 ? Math.round(Math.abs(left) / bud * 100) + '% ' + (left < -0.5 ? 'over' : 'unplaced') : '', left < -0.5 ? '#DC2626' : '#5F6C5B')),
      ...rows, phRow('Fixed costs', usd(fee)), phRow('Total spend \u00b7 ' + phLbl, usd(placed), { total: true }), btns)); })();

  // ── Above the year table (per Isaac, Dec 16 2026: keep the Month tab's four cards, and a small bell curve in place of the
  // Jan\u2013Dec cards). The curve is the seasonal shape; click a month to read the cards for it, or Whole year.
  const topCards = PH || PHP ? null : (() => {
    // YTD (per Isaac, Dec 21 2026: "a YTD button under the media calendar so i can see YTD stats in the cards"): the plan's
    // figures to date (each month × the share of it that has passed, as "plan to date" already reads) and the actuals so far.
    const wholeYear = started && state._mkpTopYear === true, i = calMonth, acv = Number(P.acv) || 0;
    const pick = (a) => wholeYear ? (a || []).reduce((t, v, k) => t + (Number(v) || 0) * (part[k] || 0), 0) : ((a || [])[i] || 0);
    const bud = pick(budgetM), placed = pick(C.total), left = bud - placed, goal = pick(C.goal);
    const items = [{ ch: MKP_LSA_CH, m: C.lsa }, ...C.rows.map(r => ({ ch: r.ch, m: r.m }))].map(x => ({ v: pick(x.m), cpj: cpjOf(x.ch) }));
    let jobsT = 0, revT = 0, known = 0; items.forEach(x => { if (x.cpj > 0) { const j = x.v / x.cpj; jobsT += j; revT += j * acv; known += x.v; } });
    const blended = jobsT > 0 ? known / jobsT : null, scope = wholeYear ? 'YTD ' + year : MON[i];
    // Projected bookings and new revenue (per Isaac, Dec 16 2026, in place of "It buys"): what the plan's spend buys at each
    // channel's Lead \u2192 Serviced rate and the contract value, plus organic (the last 12 months moved by the growth typed),
    // the same sums the Returns card used to show.
    const _o = _hist && _hist.org && _hist.org.rev > 0 ? _hist.org : null, _og = isFinite(Number(P.orgGrow)) ? Number(P.orgGrow) || 0 : 0;
    const _orgM = MON.map((_, k) => _o && C.curveSum > 0 ? _o.rev * (1 + _og / 100) * C.curve[k] / C.curveSum : 0);
    // Revenue = the month's marketing spend x the plan's ROAS (1 \u00f7 the Marketing spend lever); bookings = that revenue \u00f7 the contract value (per Isaac, Dec 16 2026).
    const planRoas = mkpRoasOf(P), projRev = placed * planRoas, projBk = acv > 0 ? projRev / acv : 0, needBk = pick(C.subs);
    // Actual spend (per Isaac, Dec 16 2026): what QuickBooks has booked as marketing for the months shown, media plus fixed costs.
    const _aM = actOf(paidKeys, false), _aF = actOf([agencyCh], false), _ks = wholeYear ? MON.map((_, k) => k).filter(k => part[k] > 0) : [i];
    const actHas = started && !spendOff && _ks.some(k => _aM[k] != null || _aF[k] != null);
    const actSpend = _ks.reduce((t, k) => t + (_aM[k] || 0) + (_aF[k] || 0), 0), planTo = _ks.reduce((t, k) => t + (C.total[k] || 0) * (part[k] || 0), 0);
    // The Pulse box's figures, now here (per Isaac, Dec 16 2026: the Pulse table folds into the media calendar): each tile's plan for the
    // months shown with the actual under it once the year has started.
    const _dA = (f) => _ks.reduce((t, k) => t + ((Ds[k] && Ds[k][f]) || 0), 0), actOn = started && _ks.some(k => Ds[k]);
    const aRev = _dA('cv'), aJobs = _dA('svc'), aLab = _dA('labor'), aSp = _ks.reduce((t, k) => t + (Ds[k] && Ds[k].hasSpend ? (Ds[k].spend || 0) : 0), 0), aSpOn = _ks.some(k => Ds[k] && Ds[k].hasSpend);
    const labP = C.lab && Array.isArray(C.lab.laborP) ? pick(C.lab.laborP) : 0;
    const roasP = planRoas > 0 ? planRoas : null, roasA = actOn && aSpOn && aSp > 0 && aRev > 0 ? aRev / aSp : null;
    const cacP = goal > 0 && bud + labP > 0 ? (bud + labP) / goal : null, cpjP = goal > 0 && acv > 0 && bud + labP > 0 ? (bud + labP) / (goal / acv) : null;
    const cacA = actOn && aRev > 0 && aSp + aLab > 0 ? (aSp + aLab) / aRev : null, cpjA = actOn && aJobs > 0 && aSp + aLab > 0 ? (aSp + aLab) / aJobs : null;
    const withA = (base, txt) => actOn ? (base ? base + ' \u00b7 ' : '') + 'Actual ' + txt : base;
    const noA = (base) => base;   // Projections tiles carry no actuals
    const colOf = (cpj) => cpj == null || _cpjTarget == null ? undefined : cpj <= _cpjTarget ? '#5F6C5B' : cpj <= _cpjTarget * 1.25 ? '#A9441F' : '#DC2626';
    const tileB = (label, val, sub2, dark, color) => el('div', { 'data-mkp-tile': label, style: { flex: '1 1 140px', minWidth: '0', borderRadius: 'var(--r-ctl)', padding: '12px 14px', background: dark ? 'var(--text)' : 'var(--card)', color: dark ? 'var(--bg, #fff)' : 'var(--text)', border: '1px solid ' + (dark ? 'var(--text)' : 'var(--border)') } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: { opacity: dark ? '.75' : '1', color: dark ? 'inherit' : 'var(--text-muted)' } }, label),
      el('div', { class: 'font-display tabular-nums', style: { fontSize: '28px', lineHeight: '1.1', marginTop: '2px', color: color || 'inherit' } }, val),
      el('div', { class: 'text-[11px]', style: { opacity: dark ? '.8' : '1', color: dark ? 'inherit' : 'var(--text-muted)' } }, sub2));
    // The bell curve (per Isaac, Dec 16 2026: "a super thin bell curve above the cards"): one full-width strip, the seasonal
    // curve drawn smooth with the selected month shaded, and a row of month buttons under it. Click a month to read the tiles for it.
    const cv = C.curve.map(v => Number(v) || 0), mx = Math.max(1e-9, ...cv), W = 1200, H = 34, px = (k) => (k + 0.5) * (W / 12), py = (v) => 3 + (H - 6) * (1 - v / mx);
    let d = 'M' + px(0).toFixed(1) + ' ' + py(cv[0]).toFixed(1); for (let k = 0; k < 11; k++) { const x0 = px(k), x1 = px(k + 1), mxp = (x0 + x1) / 2; d += ' C' + mxp.toFixed(1) + ' ' + py(cv[k]).toFixed(1) + ' ' + mxp.toFixed(1) + ' ' + py(cv[k + 1]).toFixed(1) + ' ' + x1.toFixed(1) + ' ' + py(cv[k + 1]).toFixed(1); }
    const NS = 'http://www.w3.org/2000/svg', mk = (tag, at) => { const n = document.createElementNS(NS, tag); Object.keys(at).forEach(k => n.setAttribute(k, at[k])); return n; };
    const svg = mk('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', width: '100%', height: String(H), role: 'img', 'aria-label': 'Seasonal curve by month', style: 'display:block;height:' + H + 'px' });
    { const n0 = wholeYear ? part.reduce((t, v) => t + (v || 0), 0) : 1; svg.appendChild(mk('rect', { x: wholeYear ? 0 : i * (W / 12), y: 0, width: n0 * (W / 12), height: H, fill: 'rgba(223,100,58,.14)' })); }
    svg.appendChild(mk('path', { d: d + ' L' + px(11).toFixed(1) + ' ' + H + ' L' + px(0).toFixed(1) + ' ' + H + ' Z', fill: 'rgba(95,108,91,.12)', stroke: 'none' }));
    svg.appendChild(mk('path', { d, fill: 'none', stroke: '#5F6C5B', 'stroke-width': '2', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
    const moRow = el('div', { style: { display: 'flex' } }, ...MON.map((m, k) => { const on = !wholeYear && k === i;
      return el('button', { type: 'button', 'data-mkp-mo': String(k), title: m + ' ' + year + ' \u00b7 ' + pct(C.curveSum > 0 ? cv[k] / C.curveSum : 0, 1) + ' of the year \u00b7 budget ' + usd(budgetM[k] || 0), class: 'text-[10px]', style: { flex: '1 1 0', minWidth: '0', padding: '2px 0', background: 'transparent', border: '0', cursor: 'pointer', color: on ? '#DF643A' : 'var(--text-muted)', fontWeight: on ? '800' : '500' }, onclick: () => { state._mkpTopYear = false; state._mkpCalMonth = k; mountApp(); } }, m.slice(0, 3)); }));
    const curveCard = el('div', { 'data-mkp-bell': '1', style: { flex: '1 1 100%', minWidth: '0' } },
      el('div', { class: 'flex items-center justify-between', style: { gap: '8px', marginBottom: '2px' } },
        el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Seasonal curve \u00b7 ' + scope)),
      svg, moRow);
    return el('div', { 'data-mkp-topcards': '1', class: 'flex flex-wrap', style: { gap: '10px', padding: '10px 16px 12px' } }, curveCard,
      // Fully projections OR fully actuals (per Isaac, Dec 21 2026: "I just want it to be FULLY projections or FULLY actuals"):
      // Projections shows only the plan's figures; Actuals shows only what happened, with the plan as the reference line.
      ...(!actMode ? [      tileB('Projected marketing spend', usd(placed), left < -0.5 ? usd(-left) + ' over the ' + usd(bud) + ' budget' : usd(left) + ' left of the ' + usd(bud) + ' budget', false, left < -0.5 ? '#DC2626' : undefined),
      tileB('Projected new revenue', projRev > 0 ? usd(projRev) : '\u2014', noA(goal > 0 ? (projRev >= goal ? usd(projRev - goal) + ' over the ' + usd(goal) + ' goal' : usd(goal - projRev) + ' short of the ' + usd(goal) + ' goal') : '', usd(aRev)), false, goal > 0 && projRev < goal - 0.5 ? '#DC2626' : undefined),
      tileB('Projected bookings', projBk > 0 ? int(projBk) : '\u2014', noA(needBk > 0 ? int(needBk) + ' needed for the goal' : '', int(aJobs)), false, needBk > 0 && projBk < needBk - 0.5 ? '#DC2626' : undefined),
      tileB('ROAS', roasP != null ? roasP.toFixed(2) + 'x' : '\u2014', noA('plan', roasA != null ? roasA.toFixed(2) + 'x' : '\u2014'), false, roasA != null && roasP != null && roasA < roasP ? '#A9441F' : undefined),
      tileB('CAC % \u00b7 cost per job', (cacP != null ? pct(cacP, 1) : '\u2014') + ' \u00b7 ' + (cpjP != null ? usd(cpjP) : '\u2014'), noA('marketing + wages & incentives', (cacA != null ? pct(cacA, 1) : '\u2014') + ' \u00b7 ' + (cpjA != null ? usd(cpjA) : '\u2014')), false, cacA != null && cacP != null && cacA > cacP ? '#A9441F' : undefined)] : [
      tileB('Actual spend', actHas ? usd(actSpend) : '\u2014', actHas ? 'plan to date ' + usd(planTo) : (started ? 'QuickBooks spend isn\u2019t loaded yet' : scope + ' has not started'), true, actHas && planTo > 0 && actSpend > planTo * 1.1 ? '#FFB4A2' : undefined),
      tileB('Actual new revenue', actOn ? usd(aRev) : '\u2014', goal > 0 ? 'goal ' + usd(goal) : '', false),
      tileB('Actual bookings', actOn ? int(aJobs) : '\u2014', needBk > 0 ? int(needBk) + ' needed for the goal' : '', false),
      tileB('ROAS', roasA != null ? roasA.toFixed(2) + 'x' : '\u2014', roasP != null ? 'plan ' + roasP.toFixed(2) + 'x' : '', false, roasA != null && roasP != null && roasA < roasP ? '#A9441F' : undefined),
      tileB('CAC % \u00b7 cost per job', (cacA != null ? pct(cacA, 1) : '\u2014') + ' \u00b7 ' + (cpjA != null ? usd(cpjA) : '\u2014'), 'plan ' + (cacP != null ? pct(cacP, 1) : '\u2014') + ' \u00b7 ' + (cpjP != null ? usd(cpjP) : '\u2014'), false, cacA != null && cacP != null && cacA > cacP ? '#A9441F' : undefined)])); })();
  const _calWrap = (tbl) => el('div', {}, topCards, tbl);
  const spendCard = block('Media calendar · ' + (monthMode ? MON[calMonth] + ' ' : '') + year + (actMode ? ' · actuals' : ''), actMode && !started ? year + ' has not started, so there are no actuals yet' : '', PHP && !phYear ? null : calHead,   /* the descriptions beside the title are gone (per Isaac, Dec 8) */ phCal || monthBody || _calWrap(cTable(heads.filter((_, k) => k !== 1 && k !== 3), dropCols([...calRows, ...(actMode && totalRows.filter(Boolean).length ? [sect('Totals', ''), ...totalRows] : [])].filter(Boolean), [3, 1]), [260, 104], 1)));   // the Rank column is gone too (per Isaac, Dec 16 2026: "this is the rank column on the media calendar we can get rid of"); the Per month column is gone (per Isaac, Dec 14 2026); every month is typed in its own cell   // the fourth column is back as Cost / job (per Isaac, Dec 10 2026)   // on Projections the totals sit under the seasonal curve (per Isaac, Dec 9)

  // 1 · Revenue plan
  const wide = (tr) => { if (tr && tr.firstChild) tr.firstChild.colSpan = 4; return tr; };   // the name cell spans the four leading columns
  const revenueCard = null;

  // The seasonal curve has its own card straight under the Media Plan box (per Isaac, Dec 9: "put the seasonal curve
  // underneath the media plan box cause that kind of dictates everything below it"), with the goal it spreads.
  // Same table as the Media calendar (per Isaac, Dec 9: "fit the seasonal curve table so it doesn't have a horizontal
  // slider"): the year sits on the left and there is no extra column at the far right, so it is the calendar's width
  // and its months line up with the calendar's.
  // $ | % (per Isaac, Dec 21 2026: "a way to toggle between $ amounts and % amounts both on the projections table and the
  // actuals table. Keep the projections table with the CAC % on there"). % = each line \u00f7 that month's new revenue (the goal on
  // Projections, the actual on Actuals); New revenue in % = its share of the year. CAC % stays as it is in both.
  const crvPct = state._mkpCurvePct === true;
  const crvTog = el('span', { class: 'inline-flex rounded-lg border overflow-hidden', 'data-mkp-curvepct': crvPct ? 'pct' : 'usd', style: { borderColor: 'var(--border-2)', fontWeight: '700' } },
    ...[[false, '$'], [true, '%']].map(([v, l]) => el('button', { type: 'button', class: 'px-2.5 py-0.5 text-[11px] font-bold', style: crvPct === v ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' },
      title: v ? 'Each line as a % of that month\u2019s new revenue' : 'Dollars', onclick: () => { if (crvPct === v) return; state._mkpCurvePct = v; mountApp(); } }, l)));
  const crvRight = (extra) => el('span', { class: 'inline-flex items-center', style: { gap: '10px' } }, crvTog, extra || null);
  // A $ line as the switch wants it: dollars, or each month \u00f7 base[k] with the year as total \u00f7 total base.
  const crvLine = (vals, base, o) => { o = o || {}; if (!crvPct) return Object.assign({ label: '', vals }, o);
    const sb = base.reduce((t, v) => t + (v || 0), 0), sv = vals.reduce((t, v) => t + (v || 0), 0);
    return Object.assign({}, o, { label: '', vals: vals.map((v, k) => v != null && base[k] > 0 ? v / base[k] : null), f: (v) => pct(v, 1), total: sb > 0 && vals.some(v => v != null) ? sv / sb : null }); };
  const crvShare = (vals) => { const t = vals.reduce((a, v) => a + (v || 0), 0); return vals.map(v => v != null && t > 0 ? v / t : null); };
  let _boughtAct = null;   // Actuals: the leads, sales and per-sale rows, in the What the spend bought spot
  const curveActCard = actMode && !PHP ? (() => {
    if (!started) return el('div', { 'data-arrange-id': 'mkp-curve' }, block('Seasonal curve \u00b7 ' + year + ' \u00b7 actuals', year + ' has not started, so there are no actuals yet', crvRight(), null));
    // One basis with the CAC % card above the Media calendar (per Isaac, Dec 22 2026: "shouldn't these CAC % ... and the CAC %
    // card be the same?"): each month's mklMonth, the Marketing dashboard's numbers. Spend = every QuickBooks marketing dollar
    // for the month (channels not in the plan and projected arrears bills included); revenue = Office Staff new revenue.
    const rv = Ds.map(D => D ? (D.cv || 0) : null), sp = Ds.map(D => D && D.hasSpend ? (D.spend || 0) : null);
    const wg = Ds.map(D => D ? (D.wages || 0) : null), ic = Ds.map(D => D ? (D.incentives || 0) : null);
    const all = MON.map((_, k) => sp[k] == null && Ds[k] == null ? null : (sp[k] || 0) + (wg[k] || 0) + (ic[k] || 0));
    const yRv = rv.reduce((t, v) => t + (v || 0), 0), yAll = all.reduce((t, v) => t + (v || 0), 0);
    // Identical to the Projections table (per Isaac, Dec 22 2026: "when i switch to actuals, the seasonal curve table should look
    // identical to this one but instead of editable seasonal curve boxes it shows the actual amounts"): the same seven rows in the
    // same order, the curve row read from each month's actual share of the year's new revenue. The leads, sales, ACV and per-sale
    // rows that sat here moved to their own card under it (What the spend bought, actuals).
    const sl = Ds.map(D => D ? (D.s || 0) : null), ld = Ds.map(D => D ? (D.leads || 0) : null);
    const tS = sl.reduce((t, v) => t + (v || 0), 0), tL = ld.reduce((t, v) => t + (v || 0), 0), tSp = sp.reduce((t, v) => t + (v || 0), 0), tW = wg.reduce((t, v) => t + (v || 0), 0);
    const per = (vals) => vals.map((v, k) => v != null && sl[k] > 0 ? v / sl[k] : null);
    const A = (vals, f, total) => ({ label: '', vals, f, total, act: true });
    const curve = el('div', { 'data-arrange-id': 'mkp-curve' }, block('Seasonal curve \u00b7 ' + year + ' \u00b7 actuals', '', crvRight(el('span', {}, yRv > 0 ? pct(1, 1) : '\u2014')),
      cTable([th('Line'), th(String(year), true)], dropCols([
        ...cgroup('Seasonal curve', null, null, [A(crvShare(rv), (v) => pct(v, 1), yRv > 0 ? 1 : null)], { blank: true, tip: 'Each month\u2019s actual share of the year\u2019s new revenue' }),
        ...(() => { const r = cgroup('New revenue', null, null, [crvPct ? A(crvShare(rv), (v) => pct(v, 1), yRv > 0 ? 1 : null) : { label: '', vals: rv, act: true, rev: true }], { blank: true, tip: 'FieldRoutes new revenue (Office Staff new sales, renewals and upsells out), the CAC % card\u2019s revenue' }); if (r[0]) r[0].style.borderTop = '2px solid var(--text)'; return r; })(),
        ...cgroup('Marketing spend', null, null, [crvLine(sp, rv, { act: true })], { blank: true, tip: 'Every QuickBooks marketing dollar for the month, the CAC % card\u2019s spend' }),
        ...(canEdit ? [
          ...cgroup('Wages', null, null, [crvLine(wg, rv, { act: true })], { blank: true, tip: 'Spend tab wages' }),
          ...cgroup('Incentives', null, null, [crvLine(ic, rv, { act: true })], { blank: true, tip: 'Spend tab incentives' }),
          ...cgroup('Total acquisition costs', null, null, [crvLine(all, rv, { act: true })], { strong: true, blank: true, tip: 'Marketing spend + wages + incentives' })] : []),
        // What the spend bought, in the same table (per Isaac, Dec 23 2026: "I like that table just consolidated down to one table").
        sect('What the spend bought', ''),
        ...cgroup('Leads', null, null, [A(ld, int, tL)], { blank: true, tip: 'Pest AI leads, every channel' }),
        ...cgroup('New sales', null, null, [A(sl, int, tS)], { blank: true, tip: 'FieldRoutes new Office Staff sales with the initial pending or serviced' }),
        ...cgroup('Lead \u2192 Serviced', null, null, [A(sl.map((v, k) => v != null && ld[k] > 0 ? v / ld[k] : null), (v) => pct(v, 1), tL > 0 ? tS / tL : null)], { blank: true, tip: 'New sales \u00f7 leads' }),
        ...cgroup('Weighted ACV', null, null, [A(per(rv), usd, tS > 0 ? yRv / tS : null)], { blank: true, tip: 'New revenue \u00f7 new sales, one-time services included' }),
        ...cgroup('Marketing CAC', null, null, [A(per(sp), usd, tS > 0 && tSp > 0 ? tSp / tS : null)], { blank: true, tip: 'Marketing spend \u00f7 new sales' }),
        ...(canEdit ? [
          ...cgroup('Wages per sale', null, null, [A(per(wg), usd, tS > 0 ? tW / tS : null)], { blank: true, tip: 'Wages \u00f7 new sales' }),
          ...cgroup('Incentives per sale', null, null, [A(per(ic), usd, tS > 0 ? ic.reduce((t, v) => t + (v || 0), 0) / tS : null)], { blank: true, tip: 'Incentives \u00f7 new sales' }),
          ...cgroup('CAC $', null, null, [A(per(all), usd, tS > 0 && yAll > 0 ? yAll / tS : null)], { strong: true, blank: true, tip: 'Total acquisition costs \u00f7 new sales (the card\u2019s cost per job)' }),
          // CAC % moved under the per-sale rows (per Isaac, Dec 23 2026).
          ...cgroup('CAC %', null, null, [A(all.map((v, k) => v != null && rv[k] > 0 ? v / rv[k] : null), (v) => pct(v, 1), yRv > 0 ? yAll / yRv : null)], { strong: true, blank: true, tip: 'Total acquisition costs \u00f7 new revenue' })] : [])].filter(Boolean), [3, 1]), [260, 104], 1)));
    return curve;
  })() : null;
  const curveCard = actMode ? curveActCard : PHP ? el('div', { 'data-arrange-id': 'mkp-curve' }, block('Seasonal curve · ' + phLbl, '', el('span', { style: { color: curveBad ? '#DC2626' : undefined } }, pct(C.curveSum, 1)), phBody(
    phRow('Share of the year', phYear ? pct(C.curveSum, 1) : inp('curve_' + calMonth, (C.curve[calMonth] * 100).toFixed(1) + '%', (x) => edit(n => { n.curve[calMonth] = x; }), 72, MON[calMonth] + ' — share of the year’s new revenue')),
    curveBad ? el('div', { class: 'text-[11px] font-bold', style: { color: '#DC2626', padding: '6px 0' } }, 'The seasonal curve adds up to ' + pct(C.curveSum, 1) + ' — it should be 100%.') : null,
    phRow('New revenue', usd(phPk(C.goal))), phRow('Marketing spend', usd(phPk(C.fxSp))),
    canEdit ? phRow('Wages', usd(phPk(C.lab.wagesP)), { sub: true }) : null, canEdit ? phRow('Incentives', usd(phPk(C.lab.incP)), { sub: true }) : null,
    canEdit ? phRow('Total acquisition costs', usd(phPk(C.fxSp) + phPk(C.lab.wagesP) + phPk(C.lab.incP)), { total: true }) : null,
    canEdit ? phRow('CAC %', phPk(C.goal) > 0 ? pct((phPk(C.fxSp) + phPk(C.lab.wagesP) + phPk(C.lab.incP)) / phPk(C.goal), 1) : '\u2014') : null))) : el('div', { 'data-arrange-id': 'mkp-curve' }, block('Seasonal curve \u00b7 ' + year, '', crvRight(el('span', { style: { color: curveBad ? '#DC2626' : undefined } }, pct(C.curveSum, 1))),
    // Two leading columns only, Line and the year (per Isaac, Dec 9: "can you clean these columns up"): the two empty
    // ones are taken out and their width goes to the names.
    cTable([th('Line'), th(String(year), true)], dropCols([
      ...cgroup('Seasonal curve', null, null, [{ label: '', vals: C.curve, f: (v) => pct(v, 1), total: C.curveSum, edit: { id: 'curve', fmt: (v) => (v * 100).toFixed(1) + '%', tip: 'share of the year\u2019s new revenue', fn: (i, x) => edit(n => { n.curve[i] = x; }) } }], { blank: true }),
      curveBad ? el('tr', {}, el('td', { colspan: 16, class: 'px-3 pb-2 text-[11px] font-bold', style: { color: '#DC2626' } }, 'The seasonal curve adds up to ' + pct(C.curveSum, 1) + ' \u2014 it should be 100%.')) : null,
      // The year's goals in one place (per Isaac, Dec 9: "move the totals rows ... under the seasonal curve table so we
      // can see total new revenue goal, spend goal, wages goal, incentives goal there"). Wages and incentives are the
      // percents typed in the Media Plan box, of each month's goal; they show to admins only, like the wages table.
      // Not bold, and a heavy rule above it (per Isaac, Dec 14 2026): the curve dictates every line under it.
      ...(() => { const r = cgroup('New revenue', null, null, [crvPct ? { label: '', vals: crvShare(C.goal), f: (v) => pct(v, 1), total: sum(C.goal) > 0 ? 1 : null } : { label: '', vals: C.goal }], { blank: true }); if (r[0]) r[0].style.borderTop = '2px solid var(--text)'; return r; })(),
      // FIXED from the assumptions (per Isaac, Dec 29 2026: "these should all just be FIXED numbers based on the assumptions. We
      // can get in to the allocations on the media calendar table below"). Every row here is a lever × the curve: marketing
      // spend = the spend share × the month's new-revenue goal; new sales = goal ÷ Plan ACV; leads = new sales ÷ Lead → Serviced.
      // What the calendar places on channels, what is left to place and what each line's cost per lead buys stay in the Media calendar.
      ...cgroup('Marketing spend', null, null, [crvLine(C.fxSp, C.goal)], { blank: true, tip: 'Marketing spend share (' + pct(Number(P.ratio) || 0, 1) + ') × the month’s new-revenue goal. Where it goes by channel is the Media calendar below' }),
      // Left to place (per Isaac, Dec 14 2026: this card's CAC % read 56.5% beside the Pulse tile's 61.0%). The gap was
      // the budget no channel has taken yet. It has its own row now, so the total is the whole budget plus wages and
      // incentives and the CAC % here is the Pulse tile's. Negative = the calendar is over budget that month.
      // The budget no channel has taken yet, as its own row again (per Isaac, Dec 28 2026: "i just changed marketing spend to 50%
      // but didnt see marketing spend under the seasonal curve update at all"). Raising the share raises the budget; the
      // channel lines are typed dollars and stay as they are until he places the extra, so it shows here and in Total.
      ...(false ? cgroup('Budget not placed yet', null, null, [crvLine(C.left.map(v => Math.max(0, v || 0)), C.goal)], { blank: true, tip: 'Marketing budget (spend share \u00d7 the month\u2019s new revenue) minus what the Media calendar places on channels. Counted in Total acquisition costs; place it on channels in the Media calendar' }) : []),
      ...(canEdit ? [
        ...cgroup('Wages', null, null, [crvLine(C.lab.wagesP, C.goal)], { blank: true, tip: (Math.round(C.lab.comm * 10) / 10) + '% of the new-revenue goal' }),
        ...cgroup('Incentives', null, null, [crvLine(C.lab.incP, C.goal)], { blank: true, tip: (Math.round(C.lab.incPct * 10) / 10) + '% of the new-revenue goal' }),
        // The two totals that sat at the foot of Wages & incentives (per Isaac, Dec 9: "if these are relevant under the
        // seasonal curve, move them there"). Here they add the rows above: marketing spend + wages + incentives, the
        // same basis as the plan CAC on the Pulse tile.
        // Placed spend + any budget still left to place + wages + incentives. A month whose lines add up to MORE than its
        // budget counts the lines (per Isaac, Dec 23 2026 — the plan was $754K over its 44% budget and this row showed the
        // budget instead, so Total acquisition costs and CAC % read 60% while the lines cost more).
        ...(() => { const all = MON.map((_, k) => C.fxSp[k] + C.lab.wagesP[k] + C.lab.incP[k]);
          // (The Acquisition cost ÷ goal row is off for now, per Isaac, Dec 9: "get rid of that row ... I'll add it back
          // later". It read 52% where the three percents in the box add to 56%, because marketing spend here is what
          // the channels are given, not the whole budget; the difference is the calendar's Left over.)
          // CAC % is back (per Isaac, Dec 14 2026: "add a CAC % alongside Total Acquisition Cost"): the row above \u00f7 that month's new-revenue goal.
          const gy = sum(C.goal);
          // A heavy rule above Total spend, since it adds the rows above it (per Isaac, Dec 17 2026).
          const _tot = cgroup('Total acquisition costs', null, null, [crvLine(all, C.goal)], { strong: true, blank: true, tip: 'Marketing spend + wages + incentives' });
          // (No heavy rule above Total spend: removed again per Isaac, Dec 21 2026.)
          return [..._tot]; })()] : []),
      // What the spend buys, in the same table and the same rows as Actuals (per Isaac, Dec 23 2026: "I like that table just
      // consolidated down to one table"). Leads = what the calendar's spend buys at each line's cost per lead; new sales =
      // those leads at each line's Lead → Serviced rate plus Organic (last 12 closed months, the growth typed, the curve).
      ...(() => { const acvP = Number(P.acv) || 0, clP = Number(P.close) || 0;
        const slP = C.goal.map(g => acvP > 0 ? g / acvP : 0), ldP = slP.map(v => clP > 0 ? v / clP : 0), tLp = sum(ldP), tSp2 = sum(slP);
        const allP = MON.map((_, k) => C.fxSp[k] + C.lab.wagesP[k] + C.lab.incP[k]);
        const perP = (vals) => vals.map((v, k) => slP[k] > 0 ? v / slP[k] : null), one = (name, vals, f, total, o) => cgroup(name, null, null, [{ label: '', vals, f, total }], Object.assign({ blank: true }, o || {}));
        return [sect('What the spend buys', ''),
          ...one('Leads', ldP, int, tLp, { tip: 'New sales \u00f7 the plan\u2019s Lead \u2192 Serviced rate (' + pct(clP, 1) + ')' }),
          ...one('New sales', slP, int, tSp2, { tip: 'New-revenue goal \u00f7 Plan ACV (' + usd(acvP) + ')' }),
          ...one('Lead \u2192 Serviced', MON.map(() => clP || null), (v) => pct(v, 1), clP || null, { tip: 'The plan\u2019s Lead \u2192 Serviced rate' }),
          ...one('Plan ACV', MON.map(() => acvP || null), usd, acvP || null, { tip: 'The plan\u2019s contract value' }),
          ...one('Marketing CAC', perP(C.fxSp), usd, tSp2 > 0 ? sum(C.fxSp) / tSp2 : null, { tip: 'Marketing spend \u00f7 new sales' }),
          ...(canEdit ? [...one('Wages per sale', perP(C.lab.wagesP), usd, tSp2 > 0 ? sum(C.lab.wagesP) / tSp2 : null, { tip: 'Wages \u00f7 new sales' }),
            ...one('Incentives per sale', perP(C.lab.incP), usd, tSp2 > 0 ? sum(C.lab.incP) / tSp2 : null, { tip: 'Incentives \u00f7 new sales' }),
            ...one('CAC $', perP(allP), usd, tSp2 > 0 ? sum(allP) / tSp2 : null, { strong: true, tip: 'Total acquisition costs \u00f7 new sales' }),
            ...one('CAC %', allP.map((v, k) => C.goal[k] > 0 ? v / C.goal[k] : null), (v) => pct(v, 1), sum(C.goal) > 0 ? sum(allP) / sum(C.goal) : null, { strong: true, tip: 'Total acquisition costs \u00f7 the new-revenue goal' })] : [])]; })()].filter(Boolean), [3, 1]), [260, 104], 1)));

  // 3 · What the spend buys
  const _aS = Ds.map(D => D ? (D.s || 0) : null), _aL = Ds.map(D => D ? (D.leads || 0) : null), _aSp = actOf([agencyCh, ...paidKeys], false);
  const _tS = sum(_aS.map(v => v || 0)), _tL = sum(_aL.map(v => v || 0)), _tSp = sum(_aSp.map(v => v || 0));
  const buysCard = actMode ? _boughtAct   // Actuals: built with the seasonal curve (same months and numbers)
  : (() => {
    // In the Media calendar's shape (per Isaac, Dec 9): one row per channel with the cost it is read at, the year's
    // leads beside it, and the ROAS that cost works out to; then what all of it adds up to against what the goal needs.
    const close = Number(P.close) || 0, acv = Number(P.acv) || 0, z12 = () => Array(12).fill(0);
    const costTxt = (cpl, eff, auto, per) => !(cpl > 0) ? el('span', { style: { color: '#A9441F' } }, 'no cost')
      : el('span', { class: 'tabular-nums', title: (auto ? 'Actual cost per lead, ' + _histLbl + ' (QuickBooks spend \u00f7 Pest AI leads). Type a cost in the Media calendar to use yours.' : 'The cost typed in the Media calendar') + (per === 'lead' && eff > cpl * 1.0005 ? ' Read at ' + fmt.usd0(eff) + ' after the cost of scaling.' : '') },
          fmt.usd0(per === 'lead' && eff > 0 ? eff : cpl), el('span', { class: 'text-[10px]', style: Object.assign({ marginLeft: '4px' }, muted) }, per === 'job' ? '/ job' : auto ? '\u00b7 actual' : '/ lead'));
    const roasTxt = (r, cl, clAuto, per) => r == null || !isFinite(r) ? null : el('td', { class: 'px-2 py-1.5 text-left tabular-nums font-semibold', title: 'Revenue this channel should produce \u00f7 its spend, from its cost, the contract value and ' + (per === 'job' ? 'a sale per job' : 'a Lead → Serviced rate of ' + pct(cl, 1) + (clAuto ? ' (this channel\u2019s own, ' + _histLbl + ')' : ' (the plan\u2019s blended rate)')), style: Object.assign({ color: r >= roas ? '#5F6C5B' : '#A9441F' }, RULE) }, r.toFixed(2).replace(/0$/, '') + 'x');
    // One entry per plan line: leads (per-lead channels) or jobs (per-job channels) by month.
    const ents = [{ n: 'Google Local Services', ch: MKP_LSA_CH, clT: C.lsaCloseTyped, crId: 'lsaCr', setCl: (x) => edit(n2 => { if (x > 0) n2.lsaCr = x / 100; else delete n2.lsaCr; }), box: () => cplBox('lsaCpl', C.lsaCplAuto ? 0 : C.lsaCpl, MKP_LSA_CH, (x) => edit(n => { n.lsaCpl = x; }), 'lead', null, C.lsaCplAuto ? C.lsaCpl : 0), cpl: C.lsaCpl, eff: C.lsaCplEff, auto: C.lsaCplAuto, per: 'lead', m: C.lsa, cm: C.lsaCplM, cs: C.lsaCplSrc, lm: C.lsaLeadsM, setM: (i, x) => edit(n2 => { const a = Array.isArray(n2.lsaCplm) && n2.lsaCplm.length === 12 ? n2.lsaCplm.slice() : Array(12).fill(null); a[i] = x > 0 ? x : null; n2.lsaCplm = a.some(v => v > 0) ? a : undefined; if (!n2.lsaCplm) delete n2.lsaCplm; }), roas: C.lsaRoas, cl: C.lsaClose, clA: C.lsaCloseAuto }]
      .concat(C.rows.map((r, j) => ({ n: r.n, ch: r.ch, clT: r.closeTyped, crId: 'cr' + j, setCl: (x) => edit(n2 => { if (x > 0) n2.mix[j].cr = x / 100; else delete n2.mix[j].cr; }), box: () => cplBox('cpl' + j, r.cplAuto ? 0 : r.cpl, r.ch, (x) => edit(n2 => { n2.mix[j].cpl = x; }), r.per, (v) => edit(n2 => { n2.mix[j].per = v; }), r.cplAuto ? r.cpl : 0), cpl: r.cpl, eff: r.cplEff, auto: r.cplAuto, per: r.per, m: r.m, cm: r.cplM, cs: r.cplSrc, lm: r.leadsM, setM: (i, x) => edit(n2 => { const R2 = n2.mix[j], a = Array.isArray(R2.cplm) && R2.cplm.length === 12 ? R2.cplm.slice() : Array(12).fill(null); a[i] = x > 0 ? x : null; if (a.some(v => v > 0)) R2.cplm = a; else delete R2.cplm; }), roas: r.roasOut, cl: r.close, clA: r.closeAuto })))
      .map(e => { const cm = e.cm || [], ok = cm.some(c => c > 0); return Object.assign(e, { q: ok ? e.m.map((v, i) => e.per === 'lead' ? (e.lm ? e.lm[i] : 0) : cm[i] > 0 ? v / cm[i] : 0) : null }); })
      .filter(e => sum(e.m) > 0 || canEdit).sort((a, b) => (b.q ? sum(b.q) : -1) - (a.q ? sum(a.q) : -1));
    // By month, a channel's row counts leads, jobs or new revenue (per Isaac, Dec 10 2026, from the mockup's switch).
    const bMetric = ['leads', 'jobs', 'rev'].includes(state._mkpBuysMetric) ? state._mkpBuysMetric : 'leads';
    ents.forEach(e => { e.jobsM = e.q ? e.q.map(v => e.per === 'job' ? v : v * (e.cl || 0)) : null; e.revM = e.jobsM ? e.jobsM.map(v => v * acv) : null; });
    const mVals = (e) => bMetric === 'rev' ? e.revM : bMetric === 'jobs' ? e.jobsM : e.q, mFmt = bMetric === 'rev' ? usd : int;
    const chRows = ents.flatMap(e => { const V = mVals(e); return cgroup(e.n, cCell(canEdit ? e.box() : costTxt(e.cpl, e.eff, e.auto, e.per)), roasTxt(e.roas, e.cl, e.clA, e.per), [{ label: bMetric === 'leads' && e.per === 'job' && e.q ? 'jobs' : '', vals: V || z12(), f: (v) => V ? mFmt(v) : '\u2014', total: V ? sum(V) : 0 }], { indent: true, blank: true }); });
    // Organic and the other unpaid channels (per Isaac, Dec 9: "we do need to account for organic ... that will help
    // increase our ability to spend additional money"): what they brought in over the last 12 closed months, moved by
    // the growth typed (0% unless changed) and spread by the plan's seasonal curve. The paid channels then only have
    // to buy the rest of the goal, so leads to buy and the cost per lead the plan can afford follow from that.
    const org = _hist && _hist.org && _hist.org.rev > 0 ? _hist.org : null, orgG = isFinite(Number(P.orgGrow)) ? Number(P.orgGrow) || 0 : 0;
    const orgM = MON.map((_, k) => org && C.curveSum > 0 ? org.rev * (1 + orgG / 100) * C.curve[k] / C.curveSum : 0);
    const paidGoal = C.goal.map((g, k) => Math.max(0, g - orgM[k])), subsBuy = paidGoal.map(v => acv > 0 ? v / acv : 0), leadsBuy = subsBuy.map(v => close > 0 ? v / close : 0);
    const leadGap = C.buys.map((b, k) => b - leadsBuy[k]), revBuys = C.buysSales.map(v => v * acv), revAll = revBuys.map((v, k) => v + orgM[k]), revGap = revAll.map((v, k) => v - C.goal[k]);
    const gapF = (v) => el('span', { style: { color: v < -0.5 ? '#DC2626' : '#5F6C5B', fontWeight: '700' } }, (v >= 0 ? '+' : '\u2212') + int(Math.abs(v)));
    const gapUsd = (v) => el('span', { style: { color: v < -0.5 ? '#DC2626' : '#5F6C5B', fontWeight: '700' } }, (v >= 0 ? '+' : '\u2212') + usd(Math.abs(v)));
    const one = (name, vals, f, o) => cgroup(name, null, null, [Object.assign({ label: '', vals, f }, o && o.total !== undefined ? { total: o.total } : {})], Object.assign({ blank: true }, o || {}));
    // Trimmed and renamed (per Isaac, Dec 9: "sales the spend buys can just be bookings. I'm also a little lost with a
    // few of the tables here if you could simplify this down a bit more"). Ten rows under the channels instead of
    // fourteen, names short enough to read in full: leads (bought, needed, the two costs), bookings (from spend, from
    // organic, needed), revenue (projected, goal, short or over). The two "short or over" rows on leads and the
    // split of projected revenue are gone; the split is in the hover text.
    const orgTip = org ? usd(org.rev) + ' of new revenue from channels with no spend over ' + _histLbl + (orgG ? ', ' + (orgG > 0 ? '+' : '') + orgG + '%' : '') + ', spread by the seasonal curve: ' + org.names.join(', ') : 'No history loaded, so nothing is counted for Organic';
    const rowsB = [
      sect(bMetric === 'rev' ? 'New revenue by channel' : bMetric === 'jobs' ? 'Jobs by channel' : 'Leads', ''), ...chRows,
      ...one('Leads bought', C.buys, int, { strong: true, band: true, tip: 'Spend \u00f7 cost per lead, every per-lead channel' }),
      ...one('Leads needed', leadsBuy, int, { tip: 'The bookings Organic does not bring \u00f7 the plan\u2019s Lead → Serviced rate (' + pct(close, 1) + ')' }),
      ...one('Cost / lead needed', C.total.map((t, k) => leadsBuy[k] > 0 ? (t - (C.fee[k] || 0)) / leadsBuy[k] : null), usd, { total: sum(leadsBuy) > 0 ? (sum(C.total) - C.feeYear) / sum(leadsBuy) : null, tip: 'Variable spend \u00f7 leads needed: what a lead has to cost, on average, for this budget to reach the goal' }),
      ...(() => { const sp = MON.map((_, k) => (C.lsaCplEff > 0 ? C.lsa[k] : 0) + C.rows.reduce((t, r) => t + (r.per === 'lead' && r.cplEff > 0 ? r.m[k] : 0), 0)), T = sum(sp), B2 = sum(C.buys), need = sum(leadsBuy) > 0 ? (sum(C.total) - C.feeYear) / sum(leadsBuy) : null, got = B2 > 0 ? T / B2 : null;
        return one('Cost / lead actual', sp.map((v, k) => C.buys[k] > 0 ? v / C.buys[k] : null), (v) => v == null ? '\u2014' : el('span', { style: { color: need != null && v > need * 1.005 ? '#DC2626' : '#5F6C5B', fontWeight: '700' } }, usd(v)), { total: got, tip: 'Spend on the per-lead channels \u00f7 the leads they buy. Red = above what the plan needs.' }); })(),
      C.noCpl.length ? el('tr', {}, el('td', { colspan: 16, class: 'px-3 py-2 text-[10px]', style: { color: '#A9441F' } }, 'Not counted, no cost: ' + C.noCpl.join(', '))) : null];
    // ── The card (per Isaac, Dec 10 2026, from the mockups: "I like this same style with a showing and then b to see the
    // year is the toggle"). Channels = one row per channel, the whole chain: budget ÷ cost per lead = leads, × the
    // channel's lead-to-service rate = jobs, × the contract value = new revenue, lowest cost per job first, with four
    // figures on top. By month = the grid that was here, in leads, jobs or new revenue.
    const bView = state._mkpBuysView === 'month' ? 'month' : 'chain';
    const seg = (opts, cur, set, attr) => el('span', { class: 'inline-flex rounded-lg border overflow-hidden', [attr]: '1', style: { borderColor: 'var(--border-2)' } }, ...opts.map(([k, l]) => el('button', { type: 'button', class: 'px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap', style: k === cur ? { background: 'var(--text)', color: 'var(--bg, #fff)' } : { color: 'var(--text-muted)' }, onclick: (ev) => { ev.stopPropagation(); set(k); mountApp(); } }, l)));
    // Actual spend ÷ leads for the window picked here (default: the last 12 closed months; a window with fewer months of data uses the ones it has).
    const _CP = ['t12', 'ytd', 'py'].includes(state._mkpCplPer) || /^\d{4}-\d{2}$/.test(state._mkpCplPer || '') ? state._mkpCplPer : 't12', AC = mkpCplActuals(_CP, year);
    const _MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], _ymL = (ym) => _MN[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(2, 4);
    const _perOpts = [['t12', 'Trailing 12 months'], ['ytd', 'Year to date \u00b7 ' + year], ['py', String(year - 1)], ...Array.from({ length: 12 }, (_, k) => { const d = new Date(); d.setMonth(d.getMonth() - 1 - k, 1); const ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); return [ym, _ymL(ym)]; })];
    const perSel = el('select', { 'data-mkp-cplper': '1', class: 'text-[11px] font-bold rounded-lg border px-2 py-1', style: { borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, onchange: (ev) => { state._mkpCplPer = ev.target.value; mountApp(); } },
      ...(_perOpts.some(o => o[0] === _CP) ? _perOpts : _perOpts.concat([[_CP, _CP]])).map(([k, l]) => el('option', { value: k, selected: k === _CP }, l)));
    const covNote = AC ? (AC.nBoth > 0 ? AC.nBoth + ' of ' + (_CP === 't12' ? 12 : AC.months) + ' months with spend and leads' + (AC.from ? ' (' + _ymL(AC.from) + ' \u2013 ' + _ymL(AC.to) + ')' : '') : 'no month in this window has both spend and leads yet') : '';
    const right = el('span', { class: 'inline-flex items-center flex-wrap', style: { gap: '10px', justifyContent: 'flex-end' } }, el('span', { class: 'text-[11px] font-normal', style: { color: 'var(--text-muted)' } }, 'Actual = QuickBooks spend \u00f7 Pest AI leads \u00b7 ' + covNote), perSel);
    const _seenCh = new Set(), actOf = (x) => { if (!AC || !x.ch) return null; if (_seenCh.has(x.ch)) return { shared: true }; _seenCh.add(x.ch); const a = AC.ch[x.ch]; return a ? Object.assign({ shared: false }, a) : { shared: false, spend: 0, leads: 0, cpl: null, bad: [] }; };
    const cpjT = acv > 0 && roas > 0 ? acv / roas : null, toneCpj = (v) => v == null || cpjT == null ? undefined : v <= cpjT ? '#5F6C5B' : v <= cpjT * 1.25 ? '#A9441F' : '#DC2626';
    const list = ents.map(e => { const bud = sum(e.m), leads = e.per === 'lead' && e.q ? sum(e.q) : null, jobs = e.jobsM ? sum(e.jobsM) : null;
      return Object.assign({}, e, { bud, leads, jobs, cpj: jobs > 0 ? bud / jobs : null, rev: jobs != null ? jobs * acv : null, rv: jobs > 0 && bud > 0 ? jobs * acv / bud : null }); })
      .sort((a, b) => (a.cpj == null) - (b.cpj == null) || (a.cpj || 0) - (b.cpj || 0) || b.bud - a.bud);
    const leadsT = sum(C.buys), leadsN = sum(leadsBuy), jobsPaid = sum(C.buysSales), orgJobs = org && acv > 0 ? sum(orgM) / acv : 0, jobsN = sum(C.subs), revT = sum(revAll), goalT = sum(C.goal);
    const leadSpend = list.reduce((t, x) => t + (x.leads != null ? x.bud : 0), 0), leadJobs = list.reduce((t, x) => t + (x.leads != null && x.jobs ? x.jobs : 0), 0), paidBud = list.reduce((t, x) => t + (x.jobs != null ? x.bud : 0), 0);
    const blend = leadsT > 0 ? leadJobs / leadsT : null, AMB = '#A9441F', RD = '#DC2626', GR = '#5F6C5B';
    const tileB = (label, big, sub2, tone) => el('div', { class: 'rounded-xl border px-3 py-2 flex flex-col', style: { gap: '2px', flex: '1 1 200px', minWidth: '200px', borderColor: 'var(--border)', background: 'var(--card)' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label), el('div', { class: 'text-lg font-black tabular-nums', style: { color: tone || 'var(--text)' } }, big), el('div', { class: 'text-[11px]', style: muted }, sub2));
    const tilesB = el('div', { class: 'flex gap-3 flex-wrap px-4 py-3', 'data-mkp-buystiles': '1', style: { borderTop: '1px solid var(--border)' } },
      tileB('Leads bought', int(leadsT), 'of ' + int(leadsN) + ' needed' + (leadsT > 0 ? ' · ' + usd(leadSpend / leadsT) + ' a lead' : ''), leadsN > 0 ? (leadsT >= leadsN ? GR : leadsT >= leadsN * 0.9 ? AMB : RD) : undefined),
      tileB('Lead → Serviced', blend != null ? pct(blend, 1) : '—', 'plan ' + pct(close, 1) + ' · the channels’ own rates, blended', blend != null && close > 0 ? (blend >= close ? GR : blend >= close * 0.9 ? AMB : RD) : undefined),
      tileB('Jobs', int(jobsPaid + orgJobs), int(jobsPaid) + ' bought + ' + int(orgJobs) + ' organic · ' + int(jobsN) + ' needed', jobsN > 0 ? (jobsPaid + orgJobs >= jobsN ? GR : jobsPaid + orgJobs >= jobsN * 0.9 ? AMB : RD) : undefined),
      tileB('New revenue', usd(revT), 'of the ' + usd(goalT) + ' goal · ' + (revT >= goalT ? usd(revT - goalT) + ' over' : usd(goalT - revT) + ' short'), goalT > 0 ? (revT >= goalT ? GR : revT >= goalT * 0.9 ? AMB : RD) : undefined));
    const bth = (t, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
    const btd = (kids, st) => el('td', { class: 'px-3 py-2 tabular-nums whitespace-nowrap text-left', style: Object.assign({}, RULE, st || {}) }, ...[].concat(kids));
    const rbar = (x, strong) => { if (x == null || !isFinite(x)) return '—'; const SC = Math.max(4, roas * 1.6), w = Math.max(0, Math.min(100, x / SC * 100)), tk = Math.min(100, roas / SC * 100), col = x >= roas ? [GR, 'rgba(95,108,91,.22)'] : x >= roas * 0.8 ? [AMB, 'rgba(169,68,31,.22)'] : [RD, 'rgba(220,38,38,.2)'];
      return el('div', { class: 'flex items-center', title: x.toFixed(2) + 'x against the ' + roas.toFixed(2) + 'x target', style: { gap: '8px', minWidth: '190px' } },
        el('div', { style: { position: 'relative', height: '16px', flex: '1 1 auto', background: 'var(--card-2)', borderRadius: '6px' } }, el('div', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: w + '%', background: col[1], borderRadius: '6px' } }), el('div', { style: { position: 'absolute', top: '-3px', bottom: '-3px', left: 'calc(' + tk + '% - 1px)', width: '2px', background: 'var(--text)' } })),
        el('span', { class: strong ? 'font-black' : 'font-bold', style: { color: col[0], fontSize: '12px', width: '44px', textAlign: 'right', flex: '0 0 auto' } }, x.toFixed(2) + 'x')); };
    const rateCell = (x) => { if (x.per === 'job') return '—'; const tag = x.clT ? 'typed' : x.clA ? 'actual' : 'plan', v = ((x.cl || 0) * 100);
      return el('span', { class: 'inline-flex items-center', style: { gap: '6px' } }, canEdit ? inp(x.crId, (Math.round(v * 10) / 10) + '%', x.setCl, 52, 'This channel’s Lead → Serviced rate. ' + (x.clT ? 'Typed here; clear it to go back to the channel’s own record.' : x.clA ? 'Its own record over ' + _histLbl + '. Type a rate to use yours.' : 'No record yet, so the plan’s ' + pct(close, 1) + '. Type a rate to use yours.')) : (Math.round(v * 10) / 10) + '%', el('span', { class: 'text-[10px]', style: muted }, tag)); };
    // On a phone (per Isaac, Dec 12 2026): the chosen month (or the year) as four figures, the channels under "By channel".
    if (PHP) { const pkB = (a) => a ? phPk(a) : null;
      const L2 = ents.map(e => { const bud = pkB(e.m) || 0, leads = e.per === 'lead' && e.q ? pkB(e.q) : null, jobs = e.jobsM ? pkB(e.jobsM) : null;
        return Object.assign({}, e, { bud, leads, jobs, cpj: jobs > 0 ? bud / jobs : null, rev: jobs != null ? jobs * acv : null }); })
        .sort((a, b) => (a.cpj == null) - (b.cpj == null) || (a.cpj || 0) - (b.cpj || 0) || b.bud - a.bud);
      const lT = phPk(C.buys), lN = phPk(leadsBuy), jP = phPk(C.buysSales), oJ = org && acv > 0 ? phPk(orgM) / acv : 0, jN = phPk(C.subs), rT = phPk(revAll), gT = phPk(C.goal);
      const lJobs = L2.reduce((t, x) => t + (x.leads != null && x.jobs ? x.jobs : 0), 0), bl = lT > 0 ? lJobs / lT : null;
      const tone3 = (a, b) => b > 0 ? (a >= b ? GR : a >= b * 0.9 ? AMB : RD) : undefined;
      const open = state._mkpPhBuys === true;
      const rowsP = !open ? [] : L2.map(x => el('div', { 'data-mkp-pbrow': x.n, style: { padding: '10px 0', borderTop: '1px solid var(--border)' } },
        el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'baseline' } }, el('span', { class: 'font-bold', style: { fontSize: '13px', minWidth: '0' } }, x.n), el('span', { class: 'tabular-nums font-black', style: { fontSize: '13px', flexShrink: '0' } }, x.rev != null ? usd(x.rev) : '—')),
        el('div', { class: 'tabular-nums', style: { fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' } }, usd(x.bud) + (x.leads != null ? ' · ' + int(x.leads) + ' leads' : '') + (x.jobs != null ? ' · ' + int(x.jobs) + ' jobs' : ''), x.cpj != null ? el('span', { style: { color: toneCpj(x.cpj) || 'inherit', fontWeight: '700' } }, ' · ' + usd(x.cpj) + ' / job') : null),
        canEdit ? el('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 14px', marginTop: '6px', fontSize: '11px', color: 'var(--text-muted)' } },
          el('span', { class: 'inline-flex items-center', style: { gap: '6px' } }, x.per === 'job' ? 'Cost / job' : 'Cost / lead', x.box()),
          x.per === 'job' ? null : el('span', { class: 'inline-flex items-center', style: { gap: '6px' } }, 'Booked', rateCell(x))) : null));
      const _pa = new Map(L2.map(x => [x, actOf(x)]));
      return block('Cost per lead \u00b7 ' + year, '', null, el('div', { 'data-mkp-phbuys': '1', style: { padding: '4px 16px 12px' } }, el('div', { style: { padding: '6px 0 2px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' } }, perSel, el('span', { class: 'text-[10px]', style: muted }, covNote)), ...L2.map(x => el('div', { 'data-mkp-pbrow': x.n, style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '8px 0', borderTop: '1px solid var(--border)' } },
        el('span', { style: { minWidth: '0' } }, el('span', { class: 'font-bold', style: { fontSize: '13px' } }, x.n), (() => { const a = _pa.get(x); return a && !a.shared && x.per !== 'job' && a.cpl != null ? el('div', { class: 'text-[10px] tabular-nums', style: muted }, 'Actual ' + usd(a.cpl) + ' / lead \u00b7 ' + int(a.leads) + ' leads') : null; })()), canEdit ? x.box() : costTxt(x.cpl, x.eff, x.auto, x.per))))); }
    // Month by month (per Isaac, Dec 22 2026: "turn this into a month over month table just like we have up above and i can
    // input the cost per lead for these channels. Default to using historical month over month data ... include all the same
    // channels i have selected from the media calendar table"). One row per Media calendar line, in its order. A month's box is
    // empty until a cost is typed for that month; its grey figure is what the month uses: the year's typed cost, else that
    // calendar month's actual cost per lead from the history window (shaded), else the window's average.
    const _ord = (e) => e.crId === 'lsaCr' ? -1 : Number(String(e.crId).slice(2));
    const grid = ents.slice().sort((a, b) => _ord(a) - _ord(b));
    const SRC = { month: 'typed for this month', year: 'the cost typed for the year', hist: 'this month\u2019s actual cost per lead, ' + _histLbl, avg: 'the average actual cost per lead, ' + _histLbl, '': 'no cost' };
    const mIn = (e, k) => { const src = (e.cs || [])[k] || '', v = (e.cm || [])[k] || 0, typed = src === 'month', job = e.per === 'job';
      const tip = MON[k] + ' \u00b7 ' + (v > 0 ? fmt.usd0(v) + (job ? ' a job' : ' a lead') + ' (' + SRC[src] + ')' : 'no cost') + (typed ? '. Clear it to go back to the default.' : '. Type a cost to use yours for this month.');
      if (!canEdit) return el('span', { class: 'tabular-nums', title: tip, style: typed ? { fontWeight: '700' } : muted }, v > 0 ? fmt.usd0(v) : '\u2014');
      const box = el('input', { type: 'text', inputmode: 'decimal', value: typed ? fmt.usd0(v) : '', placeholder: v > 0 ? fmt.usd0(v) : '\u2014', 'data-mp': 'cplm_' + e.crId + '_' + k, 'data-mkp-cplsrc': src, title: tip,
        class: 'rounded-md border px-1.5 py-1 text-[11px] tabular-nums text-left', style: { width: '58px', borderColor: typed ? 'var(--text)' : 'var(--border)', background: src === 'hist' ? 'var(--card-2)' : 'var(--card)', color: 'var(--text)', fontWeight: typed ? '700' : '400' },
        onchange: (ev) => e.setM(k, num(ev.target.value)), onkeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); } });
      return box; };
    const gth = (t, tip, left) => el('th', { class: 'px-2 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', title: tip || '', style: Object.assign({ color: 'var(--text-muted)', background: 'var(--card-2)' }, left ? { position: 'sticky', left: 0, zIndex: 2 } : {}) }, t);
    const gtd = (kids, st) => el('td', { class: 'px-1.5 py-1 tabular-nums whitespace-nowrap text-left', style: Object.assign({}, RULE, st || {}) }, ...[].concat(kids));
    const yLeads = (e) => e.q ? sum(e.q) : null;
    const gRows = grid.map(e => el('tr', { class: 'border-t', 'data-mkp-brow': e.n, style: { borderColor: 'var(--border)' } },
      el('td', { class: 'px-3 py-1.5 font-semibold whitespace-nowrap', style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card)' } }, e.n, e.per === 'job' ? el('span', { class: 'text-[10px] font-normal', style: Object.assign({ marginLeft: '6px' }, muted) }, 'per job') : null),
      gtd(canEdit ? e.box() : costTxt(e.cpl, e.eff, e.auto, e.per)),
      ...MON.map((_, k) => gtd(mIn(e, k))),
      gtd(yLeads(e) != null ? int(yLeads(e)) + (e.per === 'job' ? ' jobs' : '') : '\u2014', { fontWeight: '700' })));
    const leadM = MON.map((_, k) => grid.reduce((t, e) => t + (e.per === 'lead' && e.q ? e.q[k] || 0 : 0), 0));
    const spM = MON.map((_, k) => grid.reduce((t, e) => t + (e.per === 'lead' && e.q && e.q[k] > 0 ? e.m[k] || 0 : 0), 0));
    const foot = (label, vals, f, total) => el('tr', { style: { borderTop: '2px solid var(--text)', background: 'var(--card-2)' } }, el('td', { class: 'px-3 py-2 font-black whitespace-nowrap', style: { position: 'sticky', left: 0, zIndex: 1, background: 'var(--card-2)' } }, label), gtd(''), ...vals.map(v => gtd(f(v), { fontWeight: '800' })), gtd(f(total), { fontWeight: '800' }));
    const noCost = C.noCpl.length ? el('div', { class: 'px-4 py-2 text-[10px]', style: { color: '#A9441F', borderTop: '1px solid var(--border)' } }, 'Not counted, no cost: ' + C.noCpl.join(', ')) : null;
    const note = el('span', { class: 'text-[11px] font-normal', style: { color: 'var(--text-muted)' } }, 'Empty month = the year\u2019s cost, else that month\u2019s actual (shaded, ' + (_histLbl || 'no history loaded') + '), else the average. Type a month to use yours.');
    return block('Cost per lead \u00b7 ' + year, '', note, el('div', { 'data-mkp-buyschain': '1', 'data-mkp-cplgrid': '1' },
      el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse', minWidth: '1100px' } },
        el('thead', {}, el('tr', {}, gth('Channel', '', true), gth('Year', 'A cost typed here is used for every month with no cost of its own. Empty = each month\u2019s actual cost per lead'), ...MON.map(m => gth(m)), gth('Leads', 'Plan leads for the year: each month\u2019s spend \u00f7 that month\u2019s cost'))),
        el('tbody', {}, ...gRows, foot('Leads bought', leadM, int, sum(leadM)), foot('Blended cost / lead', MON.map((_, k) => leadM[k] > 0 ? spM[k] / leadM[k] : null), (v) => v == null ? '\u2014' : usd(v), sum(leadM) > 0 ? sum(spM) / sum(leadM) : null)))), noCost)); })();
  // 4 · Wages & incentives (per Isaac, Dec 1). Admins only: it carries pay.
  let _mkpRepsCard = null, _mkpWagesCard = null;   // set by laborCard on Projections: Wages and Reps needed are cards of their own
  const laborCard = canEdit ? (() => {
    const LB = C.lab, setLab = (fn) => edit(n2 => { const L = Object.assign({ wage: 0 }, n2.labor || {}); L.reps = Array.from({ length: 12 }, (_, i) => Number((L.reps || [])[i]) || 0); L.inc = Array.from({ length: 12 }, (_, i) => { const x = (L.inc || [])[i]; return x == null || x === '' ? null : Number(x) || 0; }); fn(L); n2.labor = L; });
    const actW = Ds.map(D => D ? (D.wages || 0) : null), actI = Ds.map(D => D ? (D.incentives || 0) : null);
    const actAll = Ds.map(D => D ? (D.hasSpend ? (D.spend || 0) : 0) + (D.labor || 0) : null);
    const plain = (v) => String(Math.round((v || 0) * 10) / 10);
    // Incentives are the set competitions (per Isaac, Dec 1): fixed prize pools at face value, per-rep prizes × the
    // active reps in the app in each department × the hit rate, plus last year's annual stipends. The percent of
    // revenue (1%) stays as the budget line to read them against. A month typed by hand still wins.
    const _roleN = (roles) => (state.allProfiles || []).filter(p2 => p2 && p2.is_active !== false && roles.includes(String(p2.role || ''))).length;
    const isN = _roleN(['rep_office', 'rep_office_lead']), loyN = _roleN(['rep_loyalty', 'rep_loyalty_lead']);
    const _lb = P.labor || {};
    const CC = mkpCompCost(isN, loyN, _lb.hits, 0, _lb.comps);
    const incProj = MON.map((_, i) => LB.incTyped[i] != null ? LB.incTyped[i] : CC.m[i]);
    // Annual competitions are their own section (per Isaac, Dec 1 — in place of a "stipends paid" count): Golden Phone
    // and Loyalty Royalty each pay last year's winner a monthly stipend this year. $300 a month each unless changed;
    // set one to $0 for a year nobody earned it.
    const amtOf = (v) => v != null && v !== '' ? Math.max(0, Number(v) || 0) : MKP_STIPEND_MONTH;
    // Winners (per Isaac, Dec 16): more than one rep can earn each award, anyone who reaches its revenue minimum (Golden
    // Phone $750,000 new revenue; Loyalty Royalty $1,200,000 saved ARR). The stipend is per winner, so a month costs
    // winners \u00d7 the monthly amount. 1 winner unless typed; 0 for a year nobody earned it.
    const nOf = (v) => v != null && v !== '' ? Math.max(0, Math.round(Number(v) || 0)) : 1;
    const gpAmt = amtOf(_lb.gp), lrAmt = amtOf(_lb.lr), gpN = nOf(_lb.gpN), lrN = nOf(_lb.lrN), gpTot = gpAmt * gpN, lrTot = lrAmt * lrN, annualP = MON.map(() => gpTot + lrTot);
    const winBox = (id, n, key, who) => { const b = inp(id, plain(n), (x) => setLab(L => { L[key] = Math.max(0, Math.round(x)); }), 34, 'Reps paid this stipend this year: everyone who reached ' + who + ' last year. 0 if nobody did.'); return b; };
    const laborP = MON.map((_, i) => LB.wagesP[i] + incProj[i] + annualP[i]);
    const allP = MON.map((_, i) => C.total[i] + laborP[i]);
    // Reps needed (per Isaac, Dec 1): the month's sales needed ÷ the sales one rep closes in a month. That figure is
    // typed, or — left blank — read from what reps actually did: the last three closed months, sales per rep among reps
    // with 10 or more sales that month. PestBooker, Sellify AI and RIDD Account sell in FieldRoutes but are not people,
    // so they are left out of the count.
    const NOT_A_PERSON = /pest\s*booker|sellify|ridd account|click.?to.?buy|^no rep$/i;
    const repStat = (D) => { let nR = 0, sR = 0; for (const k in ((D && D.rep) || {})) { const c = D.rep[k]; if (NOT_A_PERSON.test(k) || !((c.s || 0) >= 10)) continue; nR++; sR += c.s; } return { nR, sR }; };
    const perBase = (() => { if (typeof _mklShift !== 'function') return null; let nR = 0, sR = 0; for (let k = 1; k <= 3; k++) { let D = null; try { D = mklMonth(_mklShift(openYm, -k)); } catch (e) { D = null; } const st = repStat(D); nR += st.nR; sR += st.sR; } return nR > 0 ? sR / nR : null; })();
    const perTyped = Number((P.labor || {}).perRep) || 0, perRep = perTyped > 0 ? perTyped : perBase;
    const repsNeed = C.subs.map(v => perRep > 0 ? v / perRep : null), repsPeak = perRep > 0 ? Math.max(...repsNeed) : null;
    const repsAct = Ds.map(D => D ? repStat(D).nR : null);
    // Revenue per rep (per Isaac, Dec 16): the month's new revenue ÷ the reps needed that month. The year column is the
    // year's new revenue ÷ the reps needed summed over the months, i.e. the average month.
    const revPerRep = MON.map((_, i) => repsNeed[i] > 0 && C.goal[i] != null ? C.goal[i] / repsNeed[i] : null);
    const revPerRepY = perRep > 0 && sum(repsNeed) > 0 ? sum(C.goal) / sum(repsNeed) : null;
    const revPerRepTip = 'New revenue \u00f7 reps needed, month by month. The year column is the average month.';
    // Reps to start (per Isaac, Dec 4 — capacity as a hiring date): a rep hired the month they are needed is not selling
    // yet. With a ramp typed (weeks, rounded up to whole months), a month's hires are the reps who must START that month
    // to be selling when the plan needs them, on top of the Inside Sales reps active in the app today. Nobody is let go
    // in the count, and anything needed sooner than the ramp allows lands in January.
    const rampW = Math.max(0, Number((P.labor || {}).ramp) || 0), rampM = Math.ceil(rampW / 4.345);
    // Reps to staff (per Isaac, Dec 16: "we also cant just hire reps for 1 month"; busy months can overflow to Loyalty): a
    // steady Inside Sales headcount for the year. Typed, or left blank = the average month's need rounded up. Months that
    // need more than that are not hired for: the sales above what the staffed reps close are Overflow to Loyalty.
    const staffTyped = Number((P.labor || {}).staff) || 0;
    const staffAvg = perRep > 0 ? Math.ceil(sum(repsNeed) / repsNeed.length - 0.05) : null;
    const staff = staffTyped > 0 ? staffTyped : staffAvg;
    const overflow = MON.map((_, i) => perRep > 0 && staff > 0 ? Math.max(0, C.subs[i] - staff * perRep) : null);
    const overflowT = perRep > 0 && staff > 0 ? sum(overflow) : null;
    // Capacity used and Idle reps (per Isaac, Dec 16, from the call center staffing mockup): how much of what the staffed
    // reps can close the month's sales take (over 100% = the overflow above), and the staffed reps the month does not
    // need. The year column is the whole year's sales over the whole year's capacity, and the average idle reps a month.
    const capUsed = MON.map((_, i) => perRep > 0 && staff > 0 ? C.subs[i] / (staff * perRep) : null);
    const capUsedY = perRep > 0 && staff > 0 ? sum(C.subs) / (staff * perRep * 12) : null;
    const idleReps = MON.map((_, i) => perRep > 0 && staff > 0 ? Math.max(0, staff - repsNeed[i]) : null);
    const idleY = perRep > 0 && staff > 0 ? sum(idleReps) / 12 : null;
    const capTip = 'Sales needed \u00f7 what ' + (staff > 0 ? plain(staff) : '\u2014') + ' staffed reps close in a month. Over 100% means the extra goes to Loyalty. The year column is the whole year.';
    const idleTip = 'Staffed reps the month does not need (reps to staff \u2212 reps needed). The year column is the average month.';
    const capF = (v) => v == null || !isFinite(v) ? '\u2014' : el('span', { style: { color: v > 1.0005 ? '#DC2626' : v < 0.6 ? '#A9441F' : undefined, fontWeight: v > 1.0005 ? '800' : undefined } }, Math.round(v * 100) + '%');
    const idleF = (v) => v == null ? '\u2014' : v >= 0.05 ? plain(Math.round(v * 10) / 10) : '';
    const hires = (() => { if (!(perRep > 0)) return MON.map(() => null); let have = isN;
      return MON.map((_, k) => { let need = 0; for (let i = (k === 0 ? 0 : k + rampM); i <= Math.min(11, k + rampM); i++) need = Math.max(need, Math.min(Math.ceil(repsNeed[i] - 0.05), staff)); const h = Math.max(0, need - have); have += h; return h; }); })();
    const hiresTotal = hires.reduce((a, v) => a + (v || 0), 0);
    const perBox = inp('labPer', perTyped > 0 ? plain(perTyped) : '', (x) => setLab(L => { if (x > 0) L.perRep = x; else delete L.perRep; }), 66, 'Sales one rep closes in a month. Leave blank to use what reps actually did over the last three closed months' + (perBase ? ': ' + plain(perBase) + ' a rep (reps with 10+ sales; PestBooker, Sellify AI and RIDD Account left out)' : ''));
    perBox.placeholder = perBase ? plain(perBase) : 'sales';
    // In the Media calendar's shape (per Isaac, Dec 9: "take a look at the wages and incentives table and do a similar
    // thing"): Cost · its setting · the year · Jan…Dec, one row per thing, each setting on the row it drives. No
    // Line column; Actuals shows plan, Actual and Difference. No number changed.
    const setBox = (box, unit) => cCell(el('span', { class: 'inline-flex items-center gap-1' }, box, el('span', { class: 'text-[10px] whitespace-nowrap', style: muted }, unit)));
    const rampBox = (() => { const b = inp('labRamp', rampW > 0 ? plain(rampW) : '', (x) => setLab(L => { if (x > 0) L.ramp = x; else delete L.ramp; }), 44, 'Weeks from a rep\u2019s start date to selling at full pace. Moves \u201cReps to start\u201d that much earlier. Blank = no ramp.'); b.placeholder = '0'; return b; })();
    perBox.style.width = '44px';
    const staffBox = (() => { const b = inp('labStaff', staffTyped > 0 ? plain(staffTyped) : '', (x) => setLab(L => { if (x > 0) L.staff = x; else delete L.staff; }), 44, 'Reps to staff all year. Leave blank to staff the average month\u2019s need' + (staffAvg ? ' (' + plain(staffAvg) + ')' : '') + '. Months that need more are not hired for: those sales overflow to Loyalty.'); b.placeholder = staffAvg ? plain(staffAvg) : 'reps'; return b; })();
    const overTip = 'Sales above what ' + (staff > 0 ? plain(staff) : '\u2014') + ' staffed reps close in a month (' + (perRep > 0 ? plain(perRep) : '\u2014') + ' each). These calls go to the Loyalty department.';
    // plan, then (once the year has started) what was spent and the difference to date
    const pad = (plan, act, ed) => [{ label: actMode ? 'plan' : '', vals: plan, both: true, edit: ed || null },
      started && act ? { label: 'Actual', vals: act, act: true } : null,
      started && act ? { label: 'Difference', vals: act.map((v, k) => v == null ? null : v - (plan[k] || 0) * part[k]), act: true, diff: plan } : null];
    const incAll = MON.map((_, i) => incProj[i] + annualP[i]), actLab = Ds.map(D => D ? (D.labor || 0) : null);
    // Cleaned up again (per Isaac, Dec 9: "this also still looks a bit messy"): the empty fourth column is gone, the
    // names have room to read in full, and the WAGES / INCENTIVES / TOTALS heading rows are gone because the shaded
    // Wages, Incentives and total rows already mark the sections.
    const rows = !actMode ? null : [
      ...cgroup('Wages', setBox(inp('labComm', plain(LB.comm) + '%', (x) => setLab(L => { L.comm = x; }), 44, 'Wages as a percent of each month\u2019s new-revenue goal (15% unless changed)'), 'of goal'), null, pad(LB.wagesP, actW),
        { strong: true, band: true, blank: true, tip: 'Projected wages = ' + plain(LB.comm) + '% of the new-revenue goal. Actual wages = Spend \u2192 Wages.' }),
      ...cgroup('Reps needed', setBox(perBox, 'sales / rep'), null, [{ label: '', vals: repsNeed, f: (v) => v == null || !isFinite(v) ? '\u2014' : plain(v), total: repsPeak }],
        { indent: true, blank: true, tip: 'Sales needed \u00f7 ' + (perRep > 0 ? plain(perRep) : '\u2014') + ' sales a rep a month' + (perTyped > 0 ? '' : ' (last three closed months)') + '. The year column is the peak month.' }),
      ...cgroup('Revenue per rep', null, null, [{ label: '', vals: revPerRep, f: (v) => v == null || !isFinite(v) ? '\u2014' : usd(v), total: revPerRepY }], { indent: true, blank: true, tip: revPerRepTip }),
      ...cgroup('Reps to staff', setBox(staffBox, 'all year'), null, [{ label: '', vals: MON.map(() => staff > 0 ? staff : null), f: (v) => v == null ? '\u2014' : plain(v), total: staff > 0 ? staff : '\u2014' }], { indent: true, blank: true, tip: 'A steady headcount: nobody is hired for one busy month' }),
      ...cgroup('Capacity used', null, null, [{ label: '', vals: capUsed, f: capF, total: capUsedY != null ? Math.round(capUsedY * 100) + '%' : '\u2014' }], { indent: true, blank: true, tip: capTip }),
      ...cgroup('Idle reps', null, null, [{ label: '', vals: idleReps, f: idleF, total: idleY != null ? plain(Math.round(idleY * 10) / 10) : '\u2014' }], { indent: true, blank: true, tip: idleTip }),
      ...cgroup('Overflow to Loyalty', null, null, [{ label: 'sales', vals: overflow, f: (v) => v == null ? '\u2014' : v > 0.5 ? int(v) : '', total: overflowT != null ? int(overflowT) : '\u2014' }], { indent: true, blank: true, tip: overTip }),
      ...cgroup('Reps to start', setBox(rampBox, 'wk ramp'), null, [{ label: '', vals: hires, total: perRep > 0 ? '+' + hiresTotal : '\u2014',
          f: (v) => typeof v === 'string' ? v : v == null ? '\u2014' : v > 0 ? el('span', { title: 'Start ' + v + ' rep' + (v === 1 ? '' : 's') + ' this month' + (rampM ? ' to be selling ' + rampM + ' month' + (rampM === 1 ? '' : 's') + ' later' : '') + '. Counted on top of the ' + isN + ' Inside Sales reps active in the app today.', style: { fontWeight: '800', color: '#A9441F' } }, '+' + v) : '' }],
        { indent: true, blank: true, tip: 'Reps who must start that month to be selling when the plan needs them' }),
      started ? cgroup('Reps selling', null, null, [{ label: '10+ sales', vals: repsAct, act: true, f: plain, total: Math.max(0, ...repsAct.map(v => v || 0)) }], { indent: true }) : [],
      ...cgroup('Incentives', null, null, [
        ...pad(actMode ? incAll : incProj, actI, { id: 'labI', tip: 'type to set this month on its own', fn: (i, x) => setLab(L => { L.inc[i] = x; }) }),
        // Each name opens the competition budgets (per Isaac, Dec 9).
        { label: 'Competitions', vals: MON.map((_, i) => CC.list.filter(c => c.mo.includes(i))), total: '', f: (v) => !Array.isArray(v) || !v.length ? '' : el('span', { class: 'inline-flex flex-col', style: { gap: '1px' } },
            ...v.map(c => el('button', { class: 'text-[10px] underline text-left', 'data-mkp-comp': c.k, title: c.n + ': ' + usd(c.cost) + '. Click to change its budget.', style: { textDecorationColor: 'var(--border-2)', textUnderlineOffset: '2px', color: c.typed ? 'var(--accent)' : 'var(--text)' }, onclick: () => { state._mkpComps = c.k; mountApp(); } }, c.short))) },
        // Hit rate by competition (per Isaac, Dec 1): a box in the month each competition's cost is booked.
        { label: 'Hit rate', vals: CC.booked.map(k => k ? CC.hitOf(k) : null), total: '', f: (v) => v == null || v === '' ? '' : plain(v) + '%',
          edit: { id: 'labH', fmt: (v) => plain(v) + '%', only: (i) => !!CC.booked[i], tip: 'share of this competition\u2019s full payout you expect to pay (100% = all of it)', fn: (i, x) => setLab(L => { const h = Object.assign({}, L.hits || {}); h[CC.booked[i]] = x; L.hits = h; }) } }],
        { strong: true, band: true, blank: true, tip: 'The set competitions: prize pools at face value, per-rep prizes \u00d7 ' + isN + ' Inside Sales and ' + loyN + ' Loyalty reps active in the app \u00d7 each competition\u2019s hit rate. A month typed by hand wins. Actual = Spend \u2192 Incentives, read against these plus the annual stipends.' }),
      ...cgroup('Golden Phone', setBox(el('span', { class: 'inline-flex items-center gap-1' }, winBox('labGpN', gpN, 'gpN', '$750,000 in new revenue'), el('span', { class: 'text-[10px]', style: muted }, '\u00d7'), inp('labGp', fmt.usd0(gpAmt), (x) => setLab(L => { L.gp = x; }), 44, 'Monthly stipend for each rep who earned Golden Phone last year (Inside Sales, $750,000 in new revenue). $0 if nobody earned it.')), '/ mo'), null, [{ label: '', vals: MON.map(() => gpTot) }], { indent: true, blank: true }),
      ...cgroup('Loyalty Royalty', setBox(el('span', { class: 'inline-flex items-center gap-1' }, winBox('labLrN', lrN, 'lrN', '$1,200,000 in saved ARR'), el('span', { class: 'text-[10px]', style: muted }, '\u00d7'), inp('labLr', fmt.usd0(lrAmt), (x) => setLab(L => { L.lr = x; }), 44, 'Monthly stipend for each rep who earned Loyalty Royalty last year ($1,200,000 in saved ARR). $0 if nobody earned it.')), '/ mo'), null, [{ label: '', vals: MON.map(() => lrTot) }], { indent: true, blank: true }),
      // On Projections the totals are under the seasonal curve; the card's header already carries the wages and
      // incentives total. Actuals has no curve card, so its totals stay here.
      ...(!actMode ? [] : [
      ...cgroup('Total wages & incentives', null, null, pad(laborP, actLab), { strong: true, band: true, blank: true }),
      ...cgroup('Total CAC $', null, null, pad(allP, actAll), { strong: true, band: true, blank: true, tip: 'Marketing spend (fixed + variable) plus wages and incentives \u2014 the same basis as CAC $ and CAC % on the Dashboard tiles' })
      // (Acquisition cost \u00f7 revenue removed per Isaac, Dec 22 2026: CAC % lives on the seasonal curve.)
      ])].flat();
    // ── Competition budgets (per Isaac, Dec 9: "this is where we will know how much we have available to spend when we
    // can see the numbers behind it too"). A window over the plan: each competition's prize, what it is multiplied by,
    // its hit rate and its cost, against the incentives budget (the Incentives percent of the goal). Rebuilt with the
    // page while it is open, so a change shows at once.
    { const old = document.querySelector('[data-mkp-comps]'); if (old) old.remove(); }
    if (state._mkpComps && !actMode) { const overlay = el('div', { class: 'modal-overlay', 'data-mkp-comps': '1' }), close = () => { state._mkpComps = null; overlay.remove(); };
      overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
      const budget = sum(C.goal) * LB.incPct / 100, planned = sum(incProj) + sum(annualP), left = budget - planned, typedMonths = LB.incTyped.some(v => v != null);
      const stat = (label, val, color) => el('div', { class: 'flex flex-col', style: { gap: '1px' } }, el('span', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label), el('span', { class: 'text-base font-black tabular-nums', style: { color: color || 'var(--text)' } }, val));
      const TH2 = 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap text-left', TD2 = 'px-3 py-1.5 text-[12px] tabular-nums whitespace-nowrap';
      const monthsOf = (c) => c.mo.map(i => MON[i]).join(' \u2013 ');
      const row = (c) => el('tr', { class: 'border-t', style: Object.assign({ borderColor: 'var(--border)' }, c.k === state._mkpComps ? { background: 'var(--card-2)' } : {}) },
        el('td', { class: TD2, style: { fontWeight: '700' } }, c.n), el('td', { class: TD2, style: muted }, monthsOf(c)),
        el('td', { class: TD2 }, el('span', { class: 'inline-flex items-center gap-1.5' }, inp('cmpA_' + c.k, fmt.usd0(c.amt), (x) => setLab(L => { const o = Object.assign({}, L.comps || {}); if (x === c.base) delete o[c.k]; else o[c.k] = x; L.comps = o; }), 70, 'Sheet: ' + fmt.usd0(c.base) + (c.pool ? ' a department' : ' a rep')),
          el('span', { class: 'text-[10px]', style: muted }, c.pool ? '/ dept' : '/ rep'),
          c.typed ? el('button', { class: 'text-[10px] underline', style: muted, title: 'Back to ' + fmt.usd0(c.base), onclick: () => setLab(L => { const o = Object.assign({}, L.comps || {}); delete o[c.k]; L.comps = o; }) }, 'reset') : null)),
        el('td', { class: TD2 }, '\u00d7 ' + c.mult + (c.pool ? ' dept' + (c.mult === 1 ? '' : 's') : ' rep' + (c.mult === 1 ? '' : 's'))),
        el('td', { class: TD2 }, inp('cmpH_' + c.k, plain(c.hit) + '%', (x) => setLab(L => { const h = Object.assign({}, L.hits || {}); h[c.k] = x; L.hits = h; }), 56, 'Share of the full payout you expect to pay')),
        el('td', { class: TD2, style: { fontWeight: '800' } }, usd(c.cost)));
      const modal = el('div', { class: 'card w-full p-0 my-8 overflow-hidden flex flex-col', style: { maxWidth: '860px', maxHeight: 'calc(100vh - 64px)' } },
        el('div', { class: 'px-5 py-4 flex items-center gap-6 flex-wrap' }, el('h3', { class: 'card-h' }, 'Competition budgets \u00b7 ' + year), el('span', { class: 'flex-1' }),
          stat('Incentives budget \u00b7 ' + plain(LB.incPct) + '% of goal', usd(budget)), stat('Planned', usd(planned)), stat(left < 0 ? 'Over' : 'Left to spend', usd(Math.abs(left)), left < 0 ? '#DC2626' : '#5F6C5B'),
          el('button', { class: 'rounded-lg border px-2.5 py-1 text-[11px] font-semibold', style: { borderColor: 'var(--border-2)' }, onclick: close }, 'Done')),
        el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)', overflowY: 'auto' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
          el('thead', {}, el('tr', {}, ...['Competition', 'Runs', 'Prize', 'Paid to', 'Hit rate', 'Cost'].map(h => el('th', { class: TH2, style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, h)))),
          el('tbody', {}, ...CC.list.map(row),
            el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { class: TD2, style: { fontWeight: '700' } }, 'Golden Phone + Loyalty Royalty'), el('td', { class: TD2, style: muted }, 'Jan \u2013 Dec'), el('td', { class: TD2 }, usd(gpTot + lrTot) + ' / mo'), el('td', { class: TD2 }, '\u00d7 12 months'), el('td', { class: TD2 }, ''), el('td', { class: TD2, style: { fontWeight: '800' } }, usd(sum(annualP)))),
            el('tr', { style: { borderTop: '2px solid var(--border-2)', background: 'var(--card-2)' } }, el('td', { class: TD2, colspan: 5, style: { fontWeight: '800' } }, 'Planned'), el('td', { class: TD2, style: { fontWeight: '800' } }, usd(planned)))))),
        typedMonths ? el('div', { class: 'px-5 py-2 text-[11px]', style: { color: '#A9441F', borderTop: '1px solid var(--border)' } }, 'A month of Incentives typed by hand in the table overrides these for that month.') : null);
      overlay.append(modal); document.body.appendChild(overlay); }
    // ── Projections layout (per Isaac, Dec 11 2026, from the "Wages & incentives redo" mockups: "i like option b table
    // you built for now we can roll with that for now"). Every setting sits in one strip above the table and the table
    // is read-only: Wages, Reps needed, Reps to start, Incentives (the competitions plus the two annual stipends, so
    // the row adds up to what is spent), each competition's cost under its month, and a Total row. Each competition's
    // prize and hit rate are set in Competition budgets, opened from the strip or from a competition's name. Nothing
    // is computed differently. Actuals keeps the plan / Actual / Difference table below.
    if (!actMode) {
      const sbox = (box, unit) => el('span', { class: 'inline-flex items-center gap-1.5' }, box, el('span', { class: 'text-[11px] whitespace-nowrap', style: muted }, unit));
      const commBox = inp('labComm', plain(LB.comm) + '%', (x) => setLab(L => { L.comm = x; }), 52, 'Wages as a percent of each month’s new-revenue goal (15% unless changed)');
      const gpBox = el('span', { class: 'inline-flex items-center gap-1' }, winBox('labGpN', gpN, 'gpN', '$750,000 in new revenue'), '\u00d7', inp('labGp', fmt.usd0(gpAmt), (x) => setLab(L => { L.gp = x; }), 56, 'Monthly stipend for each rep who earned Golden Phone last year (Inside Sales, $750,000 in new revenue). $0 if nobody earned it.'));
      const lrBox = el('span', { class: 'inline-flex items-center gap-1' }, winBox('labLrN', lrN, 'lrN', '$1,200,000 in saved ARR'), '\u00d7', inp('labLr', fmt.usd0(lrAmt), (x) => setLab(L => { L.lr = x; }), 56, 'Monthly stipend for each rep who earned Loyalty Royalty last year ($1,200,000 in saved ARR). $0 if nobody earned it.'));
      perBox.style.width = '52px'; rampBox.style.width = '44px';
      const typedN = LB.incTyped.filter(v => v != null).length;
      // The inputs row is gone on the desktop (per Isaac, Dec 14 2026: "Do we even need inputs here? I dont think so"). The
      // wages percent is in the Media Plan box; Golden Phone, Loyalty Royalty and sales per rep are typed in the year
      // column of their own rows. A phone showing one month has no year column, so it keeps a short strip for them.
      const inRow = !(PHP && !phYear);
      const compsBtn = CC.list.length ? el('button', { type: 'button', 'data-mkp-compsbtn': '1', class: 'text-[11px] font-bold underline', style: { color: 'var(--accent)', textUnderlineOffset: '2px', marginLeft: '8px' }, onclick: () => { state._mkpComps = CC.list[0].k; mountApp(); } }, 'budgets') : null;
      const typedNote = typedN ? el('div', { class: 'px-4 py-2 text-[11px]', style: { color: '#A9441F', borderTop: '1px solid var(--border)' } }, typedN + ' month' + (typedN === 1 ? '' : 's') + ' of incentives typed by hand \u00b7 ',
        el('button', { type: 'button', class: 'underline', 'data-mkp-labclear': '1', title: 'Go back to the competitions\u2019 own cost in every month', onclick: () => setLab(L => { L.inc = Array(12).fill(null); }) }, 'clear')) : null;
      const strip = inRow ? null : el('div', { 'data-mkp-labstrip': '1', class: 'flex items-center flex-wrap px-4 py-2.5', style: { gap: '8px 20px', borderTop: '1px solid var(--border)' } },
        sbox(perBox, 'sales per rep a month'), sbox(gpBox, 'Golden Phone / mo'), sbox(lrBox, 'Loyalty Royalty / mo'));
      void commBox; void rampBox;
      const TH3 = 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap', TD3 = 'px-3 tabular-nums whitespace-nowrap text-right';
      const cellV = (v, f) => v == null || v === '' || (typeof v === 'number' && !isFinite(v)) ? el('span', { style: { color: 'var(--border-2)' } }, '·') : (f ? f(v) : usd(v));
      const trow = (label, yearV, vals, o) => { o = o || {};
        return el('tr', { 'data-mkp-labrow': o.key || (typeof label === 'string' ? label : ''), class: 'border-t', title: o.tip || '', style: Object.assign({ borderColor: 'var(--border)' }, o.total ? { background: 'var(--card-2)', borderTop: '2px solid var(--text)' } : o.gap ? { borderTop: '8px solid var(--bg, var(--card-2))' } : {}) },
          el('td', { class: 'px-4 whitespace-nowrap', style: { paddingTop: o.sub ? '6px' : '10px', paddingBottom: o.sub ? '6px' : '10px', paddingLeft: o.sub ? '30px' : '16px', fontSize: o.sub ? '12px' : '13px', fontWeight: o.sub ? '500' : '800', color: o.sub ? 'var(--text-muted)' : 'var(--text)' } }, label),
          PHP && !phYear ? null : el('td', { class: TD3, style: { textAlign: PHP ? 'right' : 'left', fontWeight: o.sub ? '500' : '800', fontSize: o.sub ? '12px' : '13px' } }, yearV),
          ...(PHP ? (phYear ? [] : [calMonth]) : vals.map((_, k) => k)).map((k) => { const v = vals[k]; return el('td', { class: TD3, style: { fontSize: '12px', fontWeight: o.sub ? '400' : '700', color: o.color && v ? o.color : undefined, verticalAlign: 'top', paddingTop: o.sub ? '6px' : '10px', paddingBottom: o.sub ? '6px' : '10px' } }, cellV(v, o.f), o.under ? o.under(k) : null); })); };
      const incBud = MON.map((_, k) => (C.goal[k] || 0) * LB.incPct / 100);
      const leftF2 = (v) => el('span', { style: { color: v < -0.5 ? '#DC2626' : '#5F6C5B', fontWeight: '700' } }, (v < -0.5 ? '\u2212' : '') + usd(Math.abs(v)));
      const compUnder = (k) => { const _seen = new Set(), cs = CC.list.filter(c => c.mo.includes(k)).filter(c => !_seen.has(c.short) && _seen.add(c.short)); if (!cs.length) return null;   // one name per competition a month (Riddmania runs for Inside Sales and Loyalty, and read twice)
        return el('div', { class: 'flex flex-col items-end', style: { gap: '1px', marginTop: '2px' } }, ...cs.map(c => el('button', { type: 'button', 'data-mkp-comp': c.k, class: 'underline', title: c.n + ': ' + usd(c.cost) + '. Click to change its prize or hit rate.',
          style: { fontSize: '10px', fontWeight: '400', textDecorationColor: 'var(--border-2)', textUnderlineOffset: '2px', color: c.typed ? 'var(--accent)' : 'var(--text-muted)' }, onclick: () => { state._mkpComps = c.k; mountApp(); } }, c.short))); };
      // Three tables where there was one (per Isaac, Dec 15 2026: "lets break incentives out into its own table from wages.
      // I want competitions to be like in their own month, and then i want to see the full budget for competitions and
      // activities too so i know how much i have to work with"; then "reps needed table can also be its own lets put that
      // under the media plan above seasonal curve"). Wages; Incentives (the year's budget, every competition on a row of
      // its own in the month it is paid, the two stipends, what is planned and what is left); Reps needed. The rows show
      // the same figures as before, with one change: Left to allocate by month is now what remains of the YEAR's budget
      // after that month (a running balance), so a competition is not read as "over" for landing in one month.
      const tbl = (key, rows, yearRight) => { const w = el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full', 'data-mkp-labtable': key, style: { borderCollapse: 'collapse', minWidth: PHP ? '0' : '1080px' } },
        el('thead', {}, el('tr', { style: { background: 'var(--card-2)' } }, el('th', { class: TH3 + ' text-left', style: { color: 'var(--text-muted)', paddingLeft: '16px' } }, ''), PHP && !phYear ? null : el('th', { class: TH3 + (PHP ? ' text-right' : ' text-left'), style: { color: 'var(--text-muted)' } }, String(year)),
          ...(PHP ? (phYear ? [] : [MON[calMonth]]) : MON).map(m => el('th', { class: TH3 + ' text-right', style: { color: 'var(--text-muted)' } }, m)))),
        el('tbody', {}, ...rows.filter(Boolean))));
        // yearRight (per Isaac, Dec 16 2026, on Wages): the year's total sits after December, as in the Media calendar.
        if (yearRight && !(PHP && !phYear)) w.querySelectorAll('tr').forEach(tr => { if (tr.cells.length > 2) { tr.appendChild(tr.cells[1]); tr.lastChild.style.textAlign = 'right'; } });
        return w; };
      const budY = sum(incBud), planY = sum(incAll), leftY = budY - planY;
      const runLeft = (() => { let t = budY; return incAll.map(v => { t -= v || 0; return t; }); })();
      const compRow = (c) => { const last = c.mo[c.mo.length - 1];
        return trow(el('button', { type: 'button', 'data-mkp-comp': c.k, class: 'underline', title: c.n + ': ' + usd(c.cost) + '. Click to change its prize or hit rate.', style: { textDecorationColor: 'var(--border-2)', textUnderlineOffset: '2px', color: c.typed ? 'var(--accent)' : 'inherit' }, onclick: () => { state._mkpComps = c.k; mountApp(); } }, c.n),
          usd(c.cost), MON.map((_, k) => k === last ? c.cost : c.mo.includes(k) ? 'runs' : null), { sub: true, key: 'comp:' + c.k, f: (v) => v === 'runs' ? el('span', { style: { fontSize: '10px', color: 'var(--text-muted)' } }, 'runs') : usd(v), tip: c.n + ' runs ' + c.mo.map(k => MON[k]).join(' – ') + ' and is paid in ' + MON[last] }); };
      const stripOf = (kids) => inRow ? null : el('div', { 'data-mkp-labstrip': '1', class: 'flex items-center flex-wrap px-4 py-2.5', style: { gap: '8px 20px', borderTop: '1px solid var(--border)' } }, ...kids());   // a function, so a box is only moved into the strip when there is one
      void strip;
      // Projected wages are the default (per Isaac, Dec 16 2026); Actuals is a toggle on the card, there once the year has started.
      const wAct = started && actMode;   // follows the page's Projections | Actuals switch (per Isaac, Dec 21 2026; its own switch is gone)
      const wagesT = tbl('wages', [
        trow('Wages', usd(sum(LB.wagesP)), LB.wagesP, { tip: 'Projected wages = ' + plain(LB.comm) + '% of the new-revenue goal' }),
        ...(wAct ? [...(() => {   // the reps whose wages add up to the Actual line (per Isaac, Dec 16 2026); the Difference row is gone
            const wOf = (D, n) => (D && D.rep && D.rep[n] && D.rep[n].wages) || 0;
            const names = [...new Set(Ds.flatMap(D => D && D.rep ? Object.keys(D.rep) : []))].filter(n => !NOT_A_PERSON.test(n) && Ds.some(D => wOf(D, n) > 0.5))
              .sort((x, y) => Ds.reduce((t, D) => t + wOf(D, y), 0) - Ds.reduce((t, D) => t + wOf(D, x), 0) || x.localeCompare(y));
            const rows = names.map(n => { const m = Ds.map(D => D ? wOf(D, n) : null); return trow(n, usd(sum(m.map(v => v || 0))), m.map(v => v ? v : null), { sub: true, tip: n + ' \u2014 wages in Spend \u2192 Wages' }); });
            const rest = Ds.map((D, k) => D ? Math.max(0, (D.wages || 0) - names.reduce((t, n) => t + wOf(D, n), 0)) : null);
            if (rest.some(v => v != null && v > 0.5)) rows.push(trow('Not tied to a rep', usd(sum(rest.map(v => v || 0))), rest.map(v => v > 0.5 ? v : null), { sub: true, tip: 'Wages in the month that are not on a named rep, so the reps above plus this line add up to Actual' }));
            rows.push(trow('Actual', usd(actW.reduce((a, v) => a + (v || 0), 0)), actW, { total: true, tip: 'Spend \u2192 Wages. The reps above add up to this' }));   // the total goes last (per Isaac, Dec 16 2026)
            return rows; })()] : [])], true);   // the year column on the right, after December
      const wagesTog = null;   // (the Wages card's own Projected | Actuals switch is gone: the page switch drives it)
      const incT = tbl('incentives', [
        trow('Incentives budget', usd(budY), incBud, { tip: plain(LB.incPct) + '% of each month’s new-revenue goal: what there is for competitions and team activities' }),
        started ? trow('Actual', usd(actI.reduce((a, v) => a + (v || 0), 0)), actI, { sub: true, tip: 'Spend → Incentives' }) : null,
        ...CC.list.map(compRow),
        trow('Golden Phone', inRow ? sbox(gpBox, '/ mo') : usd(gpTot * 12), MON.map(() => gpTot), { sub: true }),
        trow('Loyalty Royalty', inRow ? sbox(lrBox, '/ mo') : usd(lrTot * 12), MON.map(() => lrTot), { sub: true }),
        trow('Planned', usd(planY), incAll, { key: 'Planned', tip: 'The competitions and the two stipends' + (typedN ? '. A month typed by hand replaces that month’s competitions' : '') }),
        trow('Left to allocate', leftF2(leftY), runLeft, { total: true, f: leftF2, tip: 'The year’s incentives budget less everything planned through that month. The year column is what is left for the whole year' })]);
      // Plan against actuals (per Isaac, Dec 16 2026: "we should be able to get better data on it to know if we are in line with
      // our projections"). Wages per rep and per sale are plan figures (wages ÷ reps needed, wages ÷ sales needed); once the year has
      // started each gets an actual beside it. Per-rep actuals read CLOSED months only, from reps with 10+ sales (the same people
      // "Reps selling" counts), because a part month cannot show who has reached 10. Sales / revenue vs plan also read the part
      // month, against the plan prorated by days.
      const repAct = Ds.map((D, k) => { if (!D || !(part[k] >= 1)) return null; let nR = 0, sR = 0, cv = 0; for (const n in (D.rep || {})) { const c = D.rep[n]; if (NOT_A_PERSON.test(n) || !((c.s || 0) >= 10)) continue; nR++; sR += c.s || 0; cv += c.cv || 0; } return nR > 0 ? { nR, sR, cv } : null; });
      const aSum = (f) => repAct.reduce((t, x) => t + (x ? f(x) : 0), 0);
      const spRAct = repAct.map(x => x ? x.sR / x.nR : null), spRY = aSum(x => x.nR) > 0 ? aSum(x => x.sR) / aSum(x => x.nR) : null;
      const rvRAct = repAct.map(x => x ? x.cv / x.nR : null), rvRY = aSum(x => x.nR) > 0 ? aSum(x => x.cv) / aSum(x => x.nR) : null;
      const wRP = MON.map((_, i) => repsNeed[i] > 0 ? LB.wagesP[i] / repsNeed[i] : null), wRPY = sum(repsNeed) > 0 ? sum(LB.wagesP) / sum(repsNeed) : null;
      const wSP = MON.map((_, i) => C.subs[i] > 0 ? LB.wagesP[i] / C.subs[i] : null), wSPY = sum(C.subs) > 0 ? sum(LB.wagesP) / sum(C.subs) : null;
      const wRA = Ds.map((D, k) => repAct[k] && D && D.wages > 0 ? D.wages / repAct[k].nR : null), wRAY = (() => { let w = 0, n = 0; Ds.forEach((D, k) => { if (repAct[k] && D && D.wages > 0) { w += D.wages; n += repAct[k].nR; } }); return n > 0 ? w / n : null; })();
      const wSA = Ds.map(D => D && D.wages > 0 && D.s > 0 ? D.wages / D.s : null), wSAY = (() => { let w = 0, n = 0; for (const D of Ds) if (D && D.wages > 0 && D.s > 0) { w += D.wages; n += D.s; } return n > 0 ? w / n : null; })();
      const gapRep = repAct.map((x, k) => x ? repsNeed[k] - x.nR : null);
      const gapF = (v) => v == null || !isFinite(v) ? '\u2014' : Math.abs(v) < 0.5 ? el('span', { style: { color: '#5F6C5B', fontWeight: '700' } }, 'on plan') : el('span', { style: { color: v > 0 ? '#DC2626' : '#A9441F', fontWeight: '700' } }, (v > 0 ? 'short ' : 'over ') + plain(Math.abs(Math.round(v * 10) / 10)));
      const rvAct = started ? actOf(allKeys, true) : Ds.map(() => null);
      const salesVs = Ds.map((D, k) => D && part[k] > 0 && C.subs[k] > 0 ? (D.s || 0) / (C.subs[k] * part[k]) : null);
      const revVs = Ds.map((D, k) => D && part[k] > 0 && C.goal[k] > 0 && rvAct[k] != null ? rvAct[k] / (C.goal[k] * part[k]) : null);
      const vsY = (act, plan) => { let a = 0, b = 0; Ds.forEach((D, k) => { if (D && part[k] > 0 && act(D, k) != null) { a += act(D, k); b += plan[k] * part[k]; } }); return b > 0 ? a / b : null; };
      const vsF = (v) => v == null || !isFinite(v) ? '\u2014' : el('span', { style: { color: v >= 0.97 ? '#1E6B45' : v < 0.9 ? '#DC2626' : '#A9441F', fontWeight: '700' } }, Math.round(v * 100) + '%');
      const usdF = (v) => v == null || !isFinite(v) ? '\u2014' : usd(v);
      const spF = (v) => v == null || !isFinite(v) ? '\u2014' : plain(v);
      const planRows = [
        trow('Wages per rep', wRPY != null ? usd(wRPY) : '\u2014', wRP, { sub: true, f: usdF, tip: 'Projected wages \u00f7 reps needed, month by month' }),
        trow('Wages per sale', wSPY != null ? usd(wSPY) : '\u2014', wSP, { sub: true, f: usdF, tip: 'Projected wages \u00f7 sales needed: what the plan spends on wages for each sale' })];
      const actRows = !started ? [] : [
        trow('Sales vs plan', vsF(vsY((D) => D.s || 0, C.subs)), salesVs, { sub: true, f: vsF, tip: 'Sales so far \u00f7 sales needed, the part month prorated by days. Green is on plan, red is more than 10% behind' }),
        trow('Revenue vs plan', vsF(vsY((D, k) => rvAct[k], C.goal)), revVs, { sub: true, f: vsF, tip: 'New revenue so far \u00f7 the new-revenue goal, the part month prorated by days' }),
        trow('Sales per rep \u00b7 actual', spRY != null ? plain(spRY) : '\u2014', spRAct, { sub: true, f: spF, tip: 'Sales \u00f7 reps with 10+ sales, closed months. The plan assumes ' + (perRep > 0 ? plain(perRep) : '\u2014') + '. If this runs lower, the reps needed above are too few' }),
        trow('Revenue per rep \u00b7 actual', rvRY != null ? usd(rvRY) : '\u2014', rvRAct, { sub: true, f: usdF, tip: 'New revenue by reps with 10+ sales \u00f7 those reps, closed months. Read against Revenue per rep above' }),
        trow('Reps short / over', '', gapRep, { sub: true, f: gapF, tip: 'Reps needed minus reps with 10+ sales, closed months. Short = more reps needed than were selling' }),
        trow('Wages per rep \u00b7 actual', wRAY != null ? usd(wRAY) : '\u2014', wRA, { sub: true, f: usdF, tip: 'Actual wages (Spend \u2192 Wages) \u00f7 reps with 10+ sales, closed months' }),
        trow('Wages per sale \u00b7 actual', wSAY != null ? usd(wSAY) : '\u2014', wSA, { sub: true, f: usdF, tip: 'Actual wages \u00f7 sales that month' })];
      const repsT = tbl('reps', [
        trow('Reps needed', inRow ? el('span', { class: 'inline-flex items-center gap-2' }, sbox(perBox, 'sales / rep'), el('span', { class: 'text-[11px]', style: Object.assign({ fontWeight: '500' }, muted) }, (repsPeak != null ? plain(repsPeak) + ' peak' : '') + (perRep > 0 ? ' · +' + hiresTotal : ''))) : (repsPeak != null ? plain(repsPeak) + ' peak' : '—'),
          repsNeed, { f: (v) => plain(v), under: (k) => hires[k] > 0 ? el('div', { 'data-mkp-hire': String(hires[k]), style: { fontSize: '10px', fontWeight: '800', color: '#A9441F' } }, 'hire ' + hires[k]) : null,
            tip: 'Sales needed ÷ ' + (perRep > 0 ? plain(perRep) : '—') + ' sales a rep a month' + (perTyped > 0 ? '' : ' (last three closed months)') + '. “hire” = reps who must start that month, on top of the ' + isN + ' Inside Sales reps active in the app today' }),
        trow('Revenue per rep', revPerRepY != null ? usd(revPerRepY) : '\u2014', revPerRep, { sub: true, f: (v) => v == null || !isFinite(v) ? '\u2014' : usd(v), tip: revPerRepTip }),
        trow('Reps to staff', inRow ? sbox(staffBox, 'all year') : (staff > 0 ? plain(staff) : '\u2014'), MON.map(() => staff > 0 ? staff : null), { sub: true, f: (v) => v == null ? '\u2014' : plain(v), tip: 'A steady headcount for the year; nobody is hired for one busy month' }),
        trow('Capacity used', capUsedY != null ? Math.round(capUsedY * 100) + '%' : '\u2014', capUsed, { sub: true, f: capF, tip: capTip }),
        trow('Idle reps', idleY != null ? plain(Math.round(idleY * 10) / 10) + ' avg' : '\u2014', idleReps, { sub: true, f: idleF, tip: idleTip }),
        trow('Overflow to Loyalty', overflowT != null ? int(overflowT) + ' sales' : '\u2014', overflow, { sub: true, f: (v) => v == null ? '\u2014' : v > 0.5 ? int(v) : '', tip: overTip }),
        ...planRows,
        started ? trow('Reps selling', String(Math.max(0, ...repsAct.map(v => v || 0))), repsAct, { sub: true, f: (v) => plain(v), tip: 'Reps with 10 or more sales that month' }) : null,
        ...actRows]);
      void compUnder; void compsBtn;
      _mkpRepsCard = block('Reps needed · ' + (PHP ? phLbl : year), '', repsPeak != null ? plain(repsPeak) + ' peak' : '', el('div', {}, stripOf(() => [sbox(perBox, 'sales per rep a month'), sbox(staffBox, 'reps to staff')]), repsT));
      _mkpWagesCard = block('Wages · ' + (PHP ? phLbl : year), '', el('span', { class: 'inline-flex items-center gap-3 flex-wrap justify-end' }, wagesTog, el('span', {}, usd(PHP ? phPk(LB.wagesP) : sum(LB.wagesP)))), wagesT);
      return block('Incentives · ' + (PHP ? phLbl : year), '', el('span', {}, usd(budY) + ' budget · ' + usd(planY) + ' planned · ', el('span', { style: { color: leftY < -0.5 ? '#DC2626' : '#5F6C5B' } }, usd(Math.abs(leftY)) + (leftY < -0.5 ? ' over' : ' left'))),
        el('div', {}, stripOf(() => [sbox(gpBox, 'Golden Phone / mo'), sbox(lrBox, 'Loyalty Royalty / mo')]), incT, typedNote));
    }
    return block('Wages & incentives \u00b7 ' + year + (actMode ? ' \u00b7 actuals' : ''), '', actMode ? usd(Ds.reduce((a, D) => a + (D ? (D.labor || 0) : 0), 0) || null) : usd(sum(laborP)),
      cTable([th('Cost'), th(''), th(String(year), true)], noCost(rows.filter(Boolean)), [190, 136, 106]));
  })() : null;
  // ── Offices (per Isaac, Dec 4): the media pool split by office, each on its own flight calendar. See _mkpOffices. ──
  const PH_LABEL = {}; MKP_PHASES.forEach(p => { PH_LABEL[p[0]] = p[1]; });
  const setOff = (fn) => edit(n2 => { const L = _mkpOffices(n2).map(o => { const r = { n: o.n, s: o.s, r: o.r, ph: o.ph.slice() }; if (o.br) r.br = o.br; if (o.cap > 0) r.cap = o.cap; return r; }); fn(L, n2); n2.offices = L; });
  // Which of the app's offices an office line reads its actuals from: br if the plan names them, else its name split on "/".
  const offNames = (o) => (o.br && o.br.length ? o.br : String(o.n).split('/')).map(t => String(t).trim().toLowerCase()).filter(Boolean);
  // Actual revenue = the office's new revenue on every channel; actual spend = its allocated media (agency fees left out,
  // since the plan's fixed costs are not split by office).
  const actOff = (o, rev) => { const want = offNames(o); return Ds.map(D => { if (!D || !D.br) return null; if (!rev && !D.hasSpend) return null; let t = 0;
    for (const k in D.br) { if (!want.includes(String(k).toLowerCase())) continue;
      if (rev) t += D.br[k].cv || 0; else { const X = (D.x && D.x[k]) || {}; for (const c in X) if (c !== agencyCh) t += X[c].spend || 0; } }
    return t; }); };
  const phF = (j) => (v) => { if (!v || typeof v !== 'object') return '';
    if (!canEdit) return el('span', { class: 'text-[10px] font-semibold' }, PH_LABEL[v.c] || v.c);
    return el('select', { 'data-mp': 'oph' + j + '_' + v.i, title: MON[v.i] + ': how hard this office spends this month', class: 'rounded-md border text-[10px] font-semibold cursor-pointer',
      style: { width: '60px', padding: '2px 1px', borderColor: 'var(--border)', background: v.c === 'PEAK' ? 'var(--card-2)' : 'var(--card)', color: v.c === 'OFF' ? 'var(--text-subtle)' : 'var(--text)' },
      onchange: (e) => setOff(L => { L[j].ph[v.i] = e.target.value; }) }, ...MKP_PHASES.map(p => el('option', { value: p[0], selected: p[0] === v.c }, p[1]))); };
  // What an office can start (per Isaac, Dec 4 — capacity as a ceiling): new customers the office needs each month
  // (its revenue goal ÷ contract value) against the initial services it can take on in a month, typed per office.
  // A month over the ceiling is red: hire technicians there, or move that office's spend earlier or later.
  const acvN = Number(P.acv) || 0;
  const custF = (cap) => (v) => typeof v === 'string' ? v : cap > 0 && v > cap + 0.5 ? el('span', { title: 'More than the ' + cap + ' new customers a month this office can start', style: { color: '#DC2626', fontWeight: '800' } }, int(v)) : int(v);
  const offRows = C.offices.flatMap((o, j) => { const yg = sum(o.goal), cust = o.goal.map(g => acvN > 0 ? g / acvN : 0);
    const capBox = canEdit ? el('div', { class: 'flex items-center gap-1', style: { marginTop: '4px' } }, (() => { const b = inp('ofc' + j, o.cap > 0 ? String(o.cap) : '', (x) => setOff(L => { if (x > 0) L[j].cap = x; else delete L[j].cap; }), 44, 'New customers this office can start in a month (initial services its technicians can take on). Months that need more turn red. Blank = no ceiling.'); b.placeholder = 'max'; return b; })(), el('span', { class: 'text-[10px]', style: muted }, 'starts / mo')) : null;
    return group(canEdit ? el('span', { class: 'inline-flex items-center gap-1.5' },
        el('button', { class: 'text-[13px] leading-none', style: subtle, title: 'Remove ' + o.n, 'aria-label': 'Remove ' + o.n, onclick: () => setOff(L => { L.splice(j, 1); }) }, '×'),
        el('input', { type: 'text', value: o.n, 'data-mp': 'ofn' + j, title: 'Office name. Actuals are read from the app’s office of the same name; put a "/" between two offices to read both', class: 'rounded-md border px-1.5 py-0.5 text-[11px] font-semibold', style: { width: '112px', borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' },
          onchange: (e) => { const v = String(e.target.value || '').trim(); if (v && v !== o.n) setOff(L => { L[j].n = v; }); }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } })) : o.n,
      inCell(el('div', {}, inp('ofs' + j, pc1(o.s), (x) => setOff(L => { L[j].s = x; }), 50, 'This office’s share of the media pool (budget less fixed costs)'), el('div', { class: 'text-[10px] tabular-nums', style: muted }, usd(o.bud)))),
      inCell(el('div', {}, inp('ofr' + j, pc1(o.r), (x) => setOff(L => { L[j].r = x; }), 50, 'This office’s share of the new-revenue goal'), el('div', { class: 'text-[10px] tabular-nums', style: muted }, yg > 0 ? usd(yg) + ' · spend ' + pct(o.bud / yg, 0) : ''), capBox)),
      [{ label: 'Flight', vals: o.ph.map((c, i) => ({ c, i })), f: phF(j), total: '' },
        { label: P_SPEND, vals: o.m, total: o.bud },
        { label: 'Revenue goal', vals: o.goal, soft: true },
        { label: 'New customers', vals: cust, soft: true, total: int(sum(cust)), f: custF(o.cap) },
        started ? { label: A_REV, vals: actOff(o, true), act: true, rev: true, cmp: o.goal } : null,
        started ? { label: A_SPEND, vals: actOff(o, false), act: true, cmp: o.m } : null],
      { indent: true, plain: o.n, tip: o.n + ' — media only; fixed costs are not split by office. Actuals: ' + offNames(o).join(' + ') }); });
  const offBad = Math.abs(C.offLeft) > 0.05, offRevS = C.offices.reduce((a, o) => a + o.r, 0);
  const addOffice = () => { const nm = el('input', { type: 'text', placeholder: 'Office name', 'data-mp': 'ofNew', class: 'rounded-md border px-2 py-1 text-[11px]', style: { width: '170px', borderColor: 'var(--border)', background: 'var(--card)', color: 'var(--text)' } });
    const go = () => { const name = String(nm.value || '').trim(); if (!name) { nm.focus(); return; } setOff(L => { L.push({ n: name, s: 0, r: 0, ph: ['BASE', 'PRE', 'PEAK', 'PEAK', 'PEAK', 'PEAK', 'PEAK', 'PEAK', 'PEAK', 'PEAK', 'ALW', 'ALW'] }); }); };
    nm.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    return el('span', { class: 'inline-flex items-center gap-2' }, nm, el('button', { class: 'rounded-md border px-2.5 py-1 text-[11px] font-bold', style: { borderColor: 'var(--border-2)', color: 'var(--accent)' }, onclick: go }, '+ Add office')); };
  const agencyBtn = () => el('button', { class: 'rounded-lg px-3 py-1.5 text-[12px] font-bold', style: { background: 'var(--accent)', color: 'var(--accent-text)' }, title: 'Nine markets, their share of the budget and of the revenue goal, and the month each one ramps, from the agency’s 2027 channel plan. Everything can be changed after.',
    onclick: () => edit(n2 => { n2.offices = JSON.parse(JSON.stringify(MKP_AGENCY_OFFICES_2027)); }) }, 'Start from the agency’s office plan');
  const officeCard = !C.offices.length
    ? (canEdit && !actMode ? el('div', { class: 'card p-4 flex items-center gap-3 flex-wrap' },
        el('div', { class: 'text-sm flex-1', style: { minWidth: '260px' } }, el('b', {}, 'Offices. '), 'No offices in this plan yet, so the media pool follows the seasonal curve and the office split under the Media calendar has nothing to show. Add offices to give each one a share of the budget and its own months to ramp; each channel then opens to its offices and the Media by office table appears.'),
        agencyBtn(), addOffice()) : null)
    : block('Offices · ' + year + (actMode ? ' · actuals' : ''), actMode ? 'New revenue on every channel and allocated media spend, by office' : 'Each office’s share of the media pool, spent on its own calendar. The media pool by month above is these added up',
      offBad ? el('span', { style: { color: C.offLeft < 0 ? '#DC2626' : '#A9441F' } }, C.offLeft < 0 ? pc1(-C.offLeft) + ' over 100%' : pc1(C.offLeft) + ' unassigned') : usd(C.media),
      tableOf(true, actMode ? [th('Office'), th(''), th(''), th('Line')] : [th('Office'), th('Budget', true, 'Share of the media pool'), th('Revenue', true, 'Share of the new-revenue goal, and the office’s spend as a percent of its goal'), th('Line')], [
        ...offRows,
        offBad && C.offLeft > 0 ? group('Unassigned', el('td', { class: 'px-2 py-1.5 text-left tabular-nums', style: Object.assign({ fontWeight: '800', color: '#A9441F' }, RULE) }, pc1(C.offLeft)), null, [{ label: P_SPEND, vals: C.offRestM }], { indent: true, tip: 'The share of the media pool no office has taken. It follows the seasonal curve until an office takes it.' }) : [],
        group('All offices', el('td', { class: 'px-2 py-1.5 text-left tabular-nums', style: Object.assign({ fontWeight: '800', color: C.offLeft < -0.05 ? '#DC2626' : undefined }, RULE) }, pc1(100 - C.offLeft)), el('td', { class: 'px-2 py-1.5 text-left tabular-nums', style: Object.assign({ fontWeight: '800', color: Math.abs(offRevS - 100) > 0.05 ? '#A9441F' : undefined }, RULE) }, pc1(offRevS)),
          [{ label: P_SPEND, vals: C.mediaM, total: sum(C.mediaM) }, { label: 'Revenue goal', vals: C.goal, soft: true },
            started ? { label: A_REV, vals: actOf(allKeys, true), act: true, rev: true, cmp: C.goal } : null,
            started ? { label: A_SPEND, vals: actOf(paidKeys, false), act: true, cmp: C.mediaM } : null], { strong: true, band: true, tip: 'The media pool by month: every office added up' + (offBad && C.offLeft > 0 ? ', plus the unassigned share' : '') }),
        group('Demand index', null, null, [{ label: 'Index', vals: C.dem, f: (v) => v === '' || v == null ? '' : Number(v).toFixed(2), total: '',
          edit: { id: 'odem', fmt: (v) => Number(v).toFixed(2), tip: 'how strong pest demand is this month (1.00 = an average month)', fn: (i, x) => edit(n2 => { const d = C.dem.slice(); d[i] = x; n2.demand = d; }) } }], { blank: true, indent: true, tip: 'Shapes every office’s months: a month’s weight = its flight × this index' }),
        canEdit && !actMode ? el('tr', { class: 'border-t', style: { borderColor: 'var(--border)' } }, el('td', { colspan: 17, class: 'px-3 py-2', style: { paddingLeft: '14px' } }, el('div', { class: 'flex items-center gap-x-4 gap-y-2 flex-wrap' }, addOffice(),
          el('span', { class: 'inline-flex items-center gap-2 flex-wrap text-[10px]', style: muted }, el('b', {}, 'Flight weights'),
            ...MKP_PHASES.filter(p => p[0] !== 'OFF').map(p => el('span', { class: 'inline-flex items-center gap-1' }, p[1], inp('ophw' + p[0], String(C.phW[p[0]]), (x) => edit(n2 => { const w = Object.assign({}, n2.phaseW || {}); w[p[0]] = x; n2.phaseW = w; }), 44, 'How hard a “' + p[1] + '” month spends next to the others'))),
            el('span', {}, 'A month’s weight = its flight × the demand index; an office’s twelve months always add up to its budget'))))) : null].flat()));
  // B (Dec 17 2026): the Offices card under the media calendar. Each office's media for the year as one bar split by channel
  // (bar length = the office's size against the biggest), then the plan, the plan to date, the actual and the difference.
  const offSplitCard = !OA ? null : (() => {
    const PAL = ['#A9441F', '#0D9488', '#5F6C5B', '#7C3AED', '#CA8A04', '#2563EB', '#DC2626', '#64748B', '#9A3412', '#0F766E'];
    const chs = [...(P.lsaOff === true ? [] : [{ ck: 'lsa', n: 'Google Local Services', m: C.lsa }]), ...C.rows.map(r => ({ ck: 'c:' + r.n, n: r.n, m: r.m }))].map((c, k) => Object.assign(c, { col: PAL[k % PAL.length] }));
    const info = OA.parts.map(q => { const segs = chs.map(c => ({ c, v: OA.yearV(q, c.ck, c.m) })), segSum = segs.reduce((t, x) => t + x.v, 0);
      const planM = MON.map((_, k) => chs.reduce((t, c) => t + OA.monthV(q, c.ck, c.m, k), 0) + (C.mediaM[k] > 0 ? (C.left[k] || 0) * q.m[k] / C.mediaM[k] : 0)), plan = planM.reduce((t, v) => t + v, 0), planTo = planM.reduce((t, v, k) => t + v * part[k], 0);
      const o = OA.realOff ? C.offices.find(x => x.n === q.n) : { n: q.n }, a = o && started ? actOff(o, false) : null, act = a && a.some(v => v != null) ? a.reduce((t, v) => t + (v || 0), 0) : null;
      return { q, segs, plan, segSum, planTo, act }; });
    const big = Math.max(1, ...info.map(r => r.plan));
    const GR = 'minmax(110px, 1.1fr) minmax(160px, 3fr) repeat(4, minmax(76px, .8fr))';
    const hdr = (t, r) => el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: Object.assign({ color: 'var(--text-muted)' }, r ? { textAlign: 'right' } : {}) }, t);
    const num = (t, st) => el('div', { class: 'tabular-nums text-[12px]', style: Object.assign({ textAlign: 'right' }, st || {}) }, t);
    const rowOf = (r) => { const q = r.q, ratio = r.act != null && r.planTo > 0 ? r.act / r.planTo : null, diff = r.act != null ? r.act - r.planTo : null;
      return el('div', { 'data-mkp-offcard-row': q.n, style: { display: 'grid', gridTemplateColumns: GR, columnGap: '12px', alignItems: 'center', padding: '8px 16px', borderTop: '1px solid var(--border)' } },
        el('div', { class: 'text-[12px] font-bold', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: q.off ? 'var(--text)' : 'var(--text-muted)' } }, q.n),
        el('div', { style: { height: '14px', display: 'flex', width: (big > 0 ? Math.max(4, r.plan / big * 100) : 0) + '%', borderRadius: '3px', overflow: 'hidden', background: 'var(--card-2)' } },
          ...r.segs.filter(x => x.v > 0.5).map(x => el('span', { title: x.c.n + ': ' + usd(x.v) + (r.segSum > 0 ? ' (' + Math.round(x.v / r.segSum * 100) + '%)' : ''), style: { width: (r.segSum > 0 ? x.v / r.segSum * 100 : 0) + '%', background: x.c.col } }))),
        num(usd(r.plan), { fontWeight: '800' }), num(usd(r.planTo), { color: 'var(--text-muted)' }),
        num(r.act != null ? usd(r.act) : '\u2014', r.act == null ? { color: 'var(--text-subtle)' } : { fontWeight: '700' }),
        num(diff == null ? '\u2014' : (diff >= 0 ? '+' : '\u2212') + usd(Math.abs(diff)), diff == null ? { color: 'var(--text-subtle)' } : { fontWeight: '700', color: toneOf(ratio, false) || 'var(--text-muted)' })); };
    const tot = info.reduce((a, r) => ({ plan: a.plan + r.plan, planTo: a.planTo + r.planTo, act: r.act == null ? a.act : (a.act || 0) + r.act }), { plan: 0, planTo: 0, act: null });
    const totalRow = el('div', { style: { display: 'grid', gridTemplateColumns: GR, columnGap: '12px', alignItems: 'center', padding: '8px 16px', borderTop: '2px solid var(--border-2)', background: 'var(--card-2)' } },
      el('div', { class: 'text-[12px] font-black' }, 'All offices'), el('div', {}), num(usd(tot.plan), { fontWeight: '800' }), num(usd(tot.planTo), { color: 'var(--text-muted)' }), num(tot.act != null ? usd(tot.act) : '\u2014', { fontWeight: '800' }), num(''));
    const legend = el('div', { class: 'flex flex-wrap', style: { gap: '4px 14px', padding: '10px 16px' } }, ...chs.map(c => el('span', { class: 'inline-flex items-center text-[11px]', style: { gap: '5px', color: 'var(--text-muted)' } }, el('span', { style: { width: '9px', height: '9px', borderRadius: '2px', background: c.col, display: 'inline-block' } }), c.n)));
    const body = el('div', { 'data-mkp-offcard': '1' }, legend,
      el('div', { class: 'scroll-x' }, el('div', { style: { minWidth: '640px' } },
        el('div', { style: { display: 'grid', gridTemplateColumns: GR, columnGap: '12px', padding: '6px 16px', borderTop: '1px solid var(--border)' } }, hdr('Office'), hdr('Split by channel'), hdr(String(year) + ' plan', true), hdr('Plan to date', true), hdr('Actual', true), hdr('Vs plan', true)),
        ...info.map(rowOf), totalRow)));
    return block('Media by office \u00b7 ' + year, 'Each office\u2019s media, split by channel. Open a channel above to set the split', OA.typed && canEdit ? el('button', { type: 'button', 'data-mkp-oxreset': '1', class: 'rounded-lg border px-3 text-[11px] font-bold', style: { minHeight: '28px', borderColor: 'var(--border-2)', background: 'var(--card)', color: 'var(--text)' }, title: 'Clear the splits typed on the channels and the locations left out, and go back to the default split', onclick: () => edit(n2 => { delete n2.ox; delete n2.oxOff; delete n2.oxM; }) }, 'Back to even splits') : null, body); })();
  // Detail tables fold away (per Isaac, Dec 4 — the page was getting overwhelming): the media calendar and the revenue
  // plan open by default, the rest one click away. What is open is remembered on this browser.
  const OPEN = (() => { if (!state._mkpOpen) { let o = {}; try { o = JSON.parse(localStorage.getItem('mkpOpen') || '{}') || {}; } catch (e) { o = {}; } state._mkpOpen = o; } return state._mkpOpen; })();
  const fold = (card, key, def) => { if (!card || !card.firstChild || card.children.length < 2) return card;
    const open = OPEN[key] != null ? !!OPEN[key] : def, hd = card.firstChild, h3 = hd.querySelector('h3');
    const tog = () => { OPEN[key] = !open; try { localStorage.setItem('mkpOpen', JSON.stringify(OPEN)); } catch (e) { /* not remembered */ } mountApp(); };
    hd.insertBefore(el('button', { class: 'text-[12px] font-bold', style: muted, 'aria-expanded': String(open), title: open ? 'Hide this table' : 'Show this table', onclick: tog }, open ? '▾' : '▸'), hd.firstChild);
    if (h3) { h3.style.cursor = 'pointer'; h3.title = open ? 'Hide this table' : 'Show this table'; h3.onclick = tog; }
    if (!open) while (card.children.length > 1) card.removeChild(card.lastChild);
    return card; };
  const calendar = el('div', { class: 'flex flex-col gap-4', 'data-arrange-id': 'mkp-cal' }, ...[fold(spendCard, 'cal', true), /* Media by office removed for now (per Isaac, Dec 22 2026: "I don't need the visual"); offSplitCard is kept to put back */ (C.offices.length ? fold(officeCard, 'off', false) : null) /* the empty Offices prompt is hidden for now (per Isaac, Dec 9: "I'll come back to this in a bit"); a plan that has offices still shows its table */, fold(revenueCard, 'rev', true), fold(buysCard, 'buys', true), fold(_mkpWagesCard, 'wages', true), fold(laborCard, 'labor', true)].filter(Boolean));
  // ── Pulse (per Isaac, Dec 4): the ten-second read. Year to date: new revenue against the goal, marketing spend
  // against the plan, cost per job and acquisition cost against a guardrail typed here, then only what is off, worst
  // first. Cost per job = (marketing spend + wages + incentives) ÷ new sales; acquisition cost = the same dollars ÷ new
  // revenue: the Dashboard's definitions. A channel or office is "off" when its spend is more than 10% over pace or
  // its revenue more than 10% behind, by $1,000 or more; an office also when it is over a guardrail.
  const pulse = (() => {
    const toDate = (a) => a.reduce((t, v, i) => t + (v || 0) * part[i], 0), sumA = (a) => a.reduce((t, v) => t + (v || 0), 0);
    const hasS = Ds.some(D => D && D.hasSpend);
    const R = sumA(Ds.map(D => D ? D.cv : 0)), S = sumA(Ds.map(D => D && D.hasSpend ? D.spend : 0)), L = sumA(Ds.map(D => D ? D.labor : 0)), V = sumA(Ds.map(D => D ? D.svc : 0));
    const goalTD = toDate(C.goal), budTD = toDate(C.total), capJob = 0, capPct = 0;   // no CAC guardrails (per Isaac, Dec 9: the plan's own targets are the line — 40% marketing + 15% wages + 1% incentives of a $750 ACV); a guardrail saved earlier is ignored
    const cpj = V > 0 && S + L > 0 ? (S + L) / V : null, acq = R > 0 && S + L > 0 ? (S + L) / R : null;
    const G = '#5F6C5B', RD = '#DC2626', AM = '#A9441F';
    // The plan's own figures for the whole year: goal revenue, planned marketing spend (media + agency fee), projected
    // wages and incentives (the labor levers), and the sales the goal implies at the plan's contract value.
    // The estimate reads the WHOLE marketing budget (goal × the Marketing spend ÷ new revenue lever), so it is the levers
    // added up: 45% + 15% + 1% = 61% (per Isaac, Dec 10 2026). It used to read only the dollars placed on channels, which
    // is less whenever the channel shares do not add up to the whole pool. The unplaced part is named on hover.
    const eAssigned = sum(C.total), eBudget = (Number(P.target) || 0) * (Number(P.ratio) || 0), eLoose = eBudget - eAssigned;
    const eRev = sum(C.goal), eSpend = eBudget > 0 ? eBudget : eAssigned, eLab = C.lab && Array.isArray(C.lab.laborP) ? sum(C.lab.laborP) : 0, eSales = Number(P.acv) > 0 ? eRev / Number(P.acv) : 0;
    const roasE = eSpend > 0 && eRev > 0 ? eRev / eSpend : null, acqE = eRev > 0 && eSpend + eLab > 0 ? (eSpend + eLab) / eRev : null, cpjE = eSales > 0 && eSpend + eLab > 0 ? (eSpend + eLab) / eSales : null;
    const roasA = hasS && S > 0 && R > 0 ? R / S : null, xf = (v) => v.toFixed(2) + 'x';
    const tile = (label, big, sub, tone, extra) => el('div', { class: 'rounded-xl border px-3 py-2 flex flex-col', style: { gap: '2px', flex: '1 1 190px', minWidth: '190px', borderColor: 'var(--border)', background: 'var(--card)' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, label), el('div', { class: 'text-lg font-black tabular-nums', title: typeof sub === 'string' ? sub : '', style: { color: tone || 'var(--text)' } }, big),
      extra || null);   // the line under each figure is gone (per Isaac, Dec 9); it is the figure's hover text
    const PA = started && hasS && year === today.getFullYear() && typeof spqPlatformAhead === 'function' ? spqPlatformAhead(openYm) : null, aheadNote = PA && PA.ahead >= 1 ? ' \u00b7 + ' + usd(PA.ahead) + ' on Google / Facebook not in QuickBooks yet' : '';
    const labNote = L > 0 ? 'incl. ' + usd(L) + ' wages & incentives' : 'marketing only: no wages entered yet';
    // Projected on top, actual under it (per Isaac, Dec 14 2026: "for current year ... still display the projected numbers
    // cause thats what the media plan is trying to do, but then just like we have in the media plan table, display
    // actuals there too"). The big figure is the plan for the whole year, as it reads before the year starts; once the
    // year has started the line under it is the year to date, coloured by pace against the plan to date.
    const act = (text, tone, tip) => started ? el('div', { 'data-mkp-actual': '1', class: 'text-[11px] tabular-nums', title: tip || '', style: { color: 'var(--text-muted)' } }, 'Actual ', el('span', { class: 'font-bold', style: { color: tone || 'var(--text)' } }, text)) : null;
    const pre = started ? 'Projected ' : 'Estimated ';
    const tiles = el('div', { class: 'flex gap-3 flex-wrap' },
      tile(started ? 'Projected new revenue' : 'New revenue', usd(sum(C.goal)), 'the goal for ' + year, undefined,
        act(usd(R), goalTD > 0 ? toneOf(R / goalTD, true) : undefined, goalTD > 0 ? pct(R / goalTD, 0) + ' of pace · ' + usd(goalTD) + ' goal to date' : 'no goal to date')),
      // Booked jobs the goal needs (per Isaac, Dec 14 2026: "add the amount of booked jobs we should complete"): the
      // new-revenue goal \u00f7 the contract value. Actual = new sales (initial scheduled or done), paced against the goal to date.
      (() => { const jobsTD = toDate(C.subs); return tile(started ? 'Projected booked jobs' : 'Booked jobs', eSales > 0 ? int(eSales) : '\u2014', 'the goal ' + usd(eRev) + ' \u00f7 the ' + usd(Number(P.acv) || 0) + ' contract value', undefined,
        act(int(V), jobsTD > 0 ? toneOf(V / jobsTD, true) : undefined, jobsTD > 0 ? pct(V / jobsTD, 0) + ' of pace \u00b7 ' + int(jobsTD) + ' needed to date' : 'none needed to date')); })(),
      tile(started ? 'Projected marketing spend' : 'Marketing spend', usd(eSpend), 'planned for ' + year + (Math.abs(eLoose) >= 1 ? ' \u00b7 ' + usd(Math.abs(eLoose)) + (eLoose > 0 ? ' of it is not on a channel yet' : ' more than this is placed on channels') : ''), undefined,
        act(hasS ? usd(S) : '—', hasS && budTD > 0 ? toneOf(S / budTD, false) || G : undefined, hasS ? (budTD > 0 ? pct(S / budTD, 0) + ' of pace · ' + usd(budTD) + ' planned to date' + aheadNote : 'nothing planned to date') : 'QuickBooks spend isn’t loaded')),
      // ROAS = new revenue ÷ marketing spend. CAC % and cost per job share one tile: both are (marketing + wages +
      // incentives), over revenue and over sales.
      tile(pre + 'ROAS', roasE != null ? xf(roasE) : '—', 'goal ' + usd(eRev) + ' ÷ marketing budget ' + usd(eSpend) + (Math.abs(eLoose) >= 1 ? ' (' + usd(eAssigned) + ' placed on channels)' : ''), undefined,
        act(roasA != null ? xf(roasA) : '—', roasA != null && roasE != null ? (roasA >= roasE ? G : AM) : undefined, 'new revenue ÷ marketing spend, year to date')),
      tile(pre + 'CAC % · cost per job', (acqE != null ? pct(acqE, 1) : '—') + ' · ' + (cpjE != null ? usd(cpjE) : '—'),
        '(marketing ' + usd(eSpend) + ' + wages & incentives ' + usd(eLab) + ') ÷ revenue, and ÷ ' + int(eSales) + ' sales', undefined,
        act((acq != null ? pct(acq, 1) : '—') + ' · ' + (cpj != null ? usd(cpj) : '—'), acq != null && acqE != null ? (acq <= acqE ? G : AM) : undefined, labNote)));
    const items = [];
    const check = (name, aS, pS, aR, pR) => { const pSd = toDate(pS), pRd = toDate(pR), sp = sumA(aS), rv = sumA(aR);
      if (aS.some(v => v != null) && pSd > 0 && sp / pSd > 1.1 && sp - pSd >= 1000) items.push({ gap: sp - pSd, tone: RD, text: [el('b', {}, name), ' spend is ' + pct(sp / pSd, 0) + ' of pace, ' + usd(sp - pSd) + ' over'] });
      if (aR.some(v => v != null) && pRd > 0 && rv / pRd < 0.9 && pRd - rv >= 1000) items.push({ gap: pRd - rv, tone: AM, text: [el('b', {}, name), ' revenue is ' + pct(rv / pRd, 0) + ' of pace, ' + usd(pRd - rv) + ' behind'] }); };
    if (started) {
      check(MKP_LSA_CH, actOf([MKP_LSA_CH], false), C.lsa, actOf([MKP_LSA_CH], true), C.lsaRev || xr(C.lsa));
      for (const ch of firstOf.keys()) check(ch, actOf([ch], false), groupSpend(ch), actOf([ch], true), groupRev(ch));
      C.offices.forEach(o => { check(o.n, actOff(o, false), o.m, actOff(o, true), o.goal);
        if (!capJob && !capPct) return; const want = offNames(o); let sp = 0, lab = 0, svc = 0, cv = 0;
        Ds.forEach(D => { if (!D || !D.br) return; for (const k in D.br) { if (!want.includes(String(k).toLowerCase())) continue; const c = D.br[k]; sp += D.hasSpend ? (c.spend || 0) : 0; lab += c.labor || 0; svc += c.svc || 0; cv += c.cv || 0; } });
        const all = sp + lab; if (!(all > 0)) return;
        if (capJob && svc > 0 && all / svc > capJob) items.push({ gap: all - capJob * svc, tone: RD, text: [el('b', {}, o.n), ' cost per job is ' + usd(all / svc) + ', over the ' + usd(capJob) + ' guardrail'] });
        else if (capPct && cv > 0 && all / cv > capPct) items.push({ gap: all - capPct * cv, tone: RD, text: [el('b', {}, o.n), ' acquisition cost is ' + pct(all / cv, 0) + ' of its revenue, over the ' + pct(capPct, 0) + ' guardrail'] }); });
    }
    items.sort((a, b) => b.gap - a.gap);
    const SHOW = 6, list = !started ? null   /* the "has not started" line is gone (per Isaac, Dec 14 2026) */
      : !items.length ? el('div', { class: 'text-[12px] font-semibold', style: { color: G } }, 'Nothing is more than 10% off pace.')
      : el('div', { class: 'flex flex-col', style: { gap: '3px' } }, el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Off pace, biggest first'),
          ...items.slice(0, SHOW).map(it => el('div', { class: 'text-[12px] flex items-baseline gap-2' }, el('span', { style: { color: it.tone, fontWeight: '900' } }, '●'), el('span', {}, ...it.text))),
          items.length > SHOW ? el('div', { class: 'text-[11px]', style: muted }, '+ ' + (items.length - SHOW) + ' more, on the Actuals view') : null);
    return el('div', { class: 'card p-4 flex flex-col gap-3', 'data-arrange-id': 'mkp-pulse' },
      el('div', { class: 'flex items-baseline gap-3 flex-wrap' }, el('h3', { class: 'card-h' }, 'Pulse · ' + year)),
      // The "Off pace, biggest first" list under the tiles is gone (per Isaac, Dec 8); the Actuals view still shows pace line by line.
      tiles, started ? null : list);
  })();


  // Plan against actuals lives on the Dashboard now (Channel metrics → Year to date); see mkpProgressCard.
  // Budgets by month (the old Budget tab, per Isaac, Nov 25): the plan's dollars per channel per month, with anything
  // typed over them. Folded here so there is one place to plan.
  // "Budgets by month" removed (per Isaac, Nov 25): the spend plan shows every channel by month, and the plan is the
  // budget — see mkbBudgetOf. mktgBudgetView stays in the code.
  const budgets = null;
  // ── The goal slider (per Isaac, Nov 25): slide the new-revenue goal and every line follows — the budget, the pool,
  // each channel's months, the leads and sales needed. Dragging redraws the levers and the calendar in place without
  // saving; letting go saves the goal. The fee and the LSA plan do not move with it, so the pool takes up the change.
  const slider = (() => {
    if (!canEdit) return null;
    const min = 1000000, max = Math.max(15000000, Math.ceil(P0.target * 2 / 1e6) * 1e6), step = 50000;
    const num = (t) => el('b', { class: 'tabular-nums', style: { color: 'var(--text)' } }, t);
    const bGoal = num(fmt.usd0(P.target)), bSpend = num(usd(C.budget)), bPool = num(usd(C.media)), bSubs = num(int(sum(C.subs)));
    const swap = (fresh, id) => { try { const old = document.querySelector('#app [data-arrange-id="' + id + '"]'), nw = fresh.querySelector('[data-arrange-id="' + id + '"]'); if (old && nw) old.replaceWith(nw); } catch (e) { /* the release redraws everything */ } };
    const rng = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(P.target), 'data-mp': 'goalSlider', 'aria-label': 'New-revenue goal',
      style: { flex: '1 1 320px', minWidth: '220px', accentColor: 'var(--accent)', cursor: 'pointer' },
      oninput: (e) => { const v = Number(e.target.value); state._mkpPreview = { year, target: v };
        const CC = mkpCalc(Object.assign({}, P0, { target: v }));
        bGoal.textContent = fmt.usd0(v); bSpend.textContent = usd(CC.budget); bPool.textContent = usd(CC.media); bPool.style.color = CC.pool < 0 ? '#DC2626' : 'var(--text)'; bSubs.textContent = int(sum(CC.subs));
        let fresh = null; try { fresh = mktgPlanView(); } catch (err) { fresh = null; }
        if (fresh) { try { const old = document.querySelector('#app [data-mkp-part="levers"]'), nw = fresh.querySelector('[data-mkp-part="levers"]'); if (old && nw) old.replaceWith(nw); } catch (err2) { /* the release redraws everything */ } swap(fresh, 'mkp-cal'); } },
      onchange: (e) => { const v = Number(e.target.value); state._mkpPreview = null; if (v !== Number(P0.target)) edit(n => { n.target = v; }); else mountApp(); } });
    // Inside the Media plan card, under the levers (per Isaac, Dec 1). While dragging only the lever row and the calendar
    // are redrawn, never this row, so the drag is not interrupted.
    return el('div', { class: 'pt-3 flex items-center gap-x-4 gap-y-2 flex-wrap', style: { borderTop: '1px solid var(--border)' } },
      el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: muted }, 'Slide the revenue goal'),
      el('span', { class: 'text-[10px] tabular-nums', style: subtle }, '$' + (min / 1e6) + 'M'), rng, el('span', { class: 'text-[10px] tabular-nums', style: subtle }, '$' + (max / 1e6) + 'M'),
      el('div', { class: 'flex items-center gap-x-4 gap-y-1 flex-wrap text-[12px]', style: muted },
        el('span', {}, 'Goal ', bGoal), el('span', {}, 'Marketing spend ', bSpend), el('span', {}, 'Media pool ', bPool), el('span', {}, 'Subscriptions ', bSubs)));
  })();
  // The Projections | Actuals switch sits in the card's header. On Actuals the levers and the goal slider are put away
  // (they are the plan's inputs), and a line says where the numbers come from.
  try { const tog = el('div', { class: 'inline-flex rounded-lg border overflow-hidden', style: { borderColor: 'var(--border-2)' } }, ...[['proj', 'Projections'], ['act', 'Actuals']].map(([k, l]) => el('button', { class: 'px-3 py-1 text-[11px] font-bold whitespace-nowrap', style: (k === 'act') === actMode ? { background: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }, onclick: () => { if ((k === 'act') === actMode) return; state._mkpMode = k; mountApp(); } }, l)));
    // Top right of the Pulse box (per Isaac, Dec 15 2026); in the Media Plan box's header only if there is no Pulse box.
    void tog;   // the switch now sits next to the year arrows at the top right (per Isaac, Dec 21 2026; _mktgYearBar)
    if (actMode) { const lr = levers.querySelector('[data-mkp-part="levers"]'); if (lr) lr.replaceWith(el('div', { class: 'text-[12px]', style: muted }, started ? 'What actually happened in ' + year + ': spend from QuickBooks, leads from Pest AI, sales and revenue from FieldRoutes (last-touch source), wages and incentives from the Spend tab. Same layout as Projections.' : year + ' has not started yet, so there are no actuals. Switch back to Projections to see the plan.')); }
  } catch (e) { /* no switch */ }
  // On a phone the levers fold to one line with Edit (per Isaac, Dec 12 2026, mockup A).
  const phLevOpen = !PHP || state._mkpPhLevers === true;
  if (slider && !actMode && phLevOpen) levers.appendChild(slider);
  if (PHP) { try { const lr = levers.querySelector('[data-mkp-part="levers"]'), b = (t) => el('b', { class: 'tabular-nums', style: { color: 'var(--text)' } }, t);
    const line = el('div', { 'data-mkp-levline': '1', style: { display: 'flex', alignItems: 'baseline', gap: '10px' } },
      el('div', { class: 'text-[12px]', style: Object.assign({ flex: '1 1 0', minWidth: '0' }, muted) }, 'Goal ', b(fmt.usd0(P.target)), ' · spend ', b(pct(P.ratio, 0)), ' · contract ', b(fmt.usd0(P.acv)), ' · booked ', b(pct(P.close, 0))),
      canEdit ? el('button', { type: 'button', 'data-mkp-levedit': '1', 'aria-expanded': String(phLevOpen), style: { fontSize: '12px', fontWeight: '700', color: 'var(--accent)', flexShrink: '0', minHeight: '28px' }, onclick: () => { state._mkpPhLevers = !phLevOpen; mountApp(); } }, phLevOpen ? 'Done' : 'Edit ▸') : null);
    if (lr) { lr.parentNode.insertBefore(line, lr); if (!phLevOpen) lr.remove(); } } catch (e) { /* levers stay as they are */ } }
  const builtInNote = _builtIn ? el('div', { class: 'text-[11px] px-1', style: { color: 'var(--text-muted)' } }, 'No plan is saved for ' + year + ': this is the built-in set of levers (the 2027 starting assumptions).' + (canEdit ? ' Change any lever and ' + year + ' gets its own plan.' : '')) : null;
  const _safeCm = () => { try { return mkpChannelMetricsCard(year); } catch (e) { return null; } };
  return el('div', { class: 'flex flex-col gap-4' }, builtInNote, PH || PHP ? pulse : null /* desktop: the Pulse figures are the tiles above the calendar (per Isaac, Dec 16 2026) */, phShow, actMode ? null : levers /* the Media plan box (levers) is a projections input: gone on Actuals (per Isaac, Dec 21 2026) */, /* Reps needed card hidden for now (per Isaac, Dec 16 2026) — put fold(_mkpRepsCard, 'reps', true) back here to show it */ PHP ? null : curveCard, calendar, PHP ? curveCard : null, /* Channel metrics table removed (per Isaac, Dec 18 2026) */ budgets);

}

// ── Spend pacing (per Isaac, Dec 21 2026, option A of the mockup: "I have majorly overspent for the month of December") ──
// The current month, one row per channel: the plan (Media Plan, mkbBudgetOf), what is spent so far, where it lands at today's
// pace, and the daily budget that lands it on plan. Spent so far comes from the fastest honest source each channel has:
//   platform  Facebook, Google Ads, Local Services: the platforms' own spend this month (/api/ad-spend), current to the last pull;
//   leads     providers billed after the month (QuickBooks card 5): Pest AI leads × cost per lead (spqProjectedMonth);
//   charged   everyone else: QuickBooks charges booked to the month so far (they bill as they go, so no pace is projected).
// Pace = spent so far ÷ the share of the month gone (a calendar average, not last week's). QuickBooks still settles the month.
function mkpPacingCard() {
  const now = new Date(), y = now.getFullYear(), mi = now.getMonth(), ym = y + '-' + String(mi + 1).padStart(2, '0');
  const D = new Date(y, mi + 1, 0).getDate(), elapsed = Math.max(0.5, (now - new Date(y, mi, 1)) / 86400000), left = Math.max(0, D - elapsed);
  if (typeof reportingLoadAdSpend === 'function') reportingLoadAdSpend(y);
  const AS = (state._adSpend || {})[y] || {}, rows = AS.rows || [];
  let A = null; try { A = typeof spqAllocMonth === 'function' ? spqAllocMonth(ym) : null; } catch (e) { A = null; }
  let PJ = null; try { PJ = typeof spqProjectedMonth === 'function' ? spqProjectedMonth(ym, A, 0) : null; } catch (e) { PJ = null; }
  const ARR = typeof spqArrearsSet === 'function' ? spqArrearsSet() : new Set(), PLAT = ['Facebook', 'Google Ads', MKP_LSA_CH];
  const plat = {}; for (const r of rows) { if (r.ym !== ym || !(r.spend > 0)) continue; const p = typeof adProviderOf === 'function' ? adProviderOf(r) : ''; if (p) plat[p] = (plat[p] || 0) + r.spend; }
  const agency = typeof _mkpAgencyCh === 'function' ? _mkpAgencyCh() : '';
  const names = [...new Set([...(typeof mkpPlanChannels === 'function' ? mkpPlanChannels(String(y)) : []), ...Object.keys(plat), ...[...ARR]])].filter(k => k && k !== agency);
  const list = names.map(ch => {
    const plan = (typeof mkbBudgetOf === 'function' ? mkbBudgetOf(ym, ch) : null) || 0;
    let kind = 'charged', mtd = (A && A.byProv && A.byProv[ch] && A.byProv[ch].amt) || 0, extra = '';
    if (PLAT.includes(ch) && plat[ch] > 0) { kind = 'platform'; mtd = plat[ch]; }
    else if (ARR.has(ch)) { const q = PJ && PJ.byProv && PJ.byProv[ch]; if (q) { kind = 'leads'; mtd = q.amt; extra = (q.leads / elapsed).toFixed(1) + ' leads/day'; } }
    const paced = kind !== 'charged', pace = paced ? mtd / elapsed : null, lands = paced ? mtd + pace * left : mtd;
    return { ch, plan, kind, mtd, pace, lands, over: lands - plan, daily: paced && plan > 0 ? Math.max(0, plan - mtd) / Math.max(1, left) : null, extra };
  }).filter(x => x.plan > 0 || x.mtd > 0).sort((a, b) => b.over - a.over);
  if (!list.length) return null;
  // New revenue this month by last-touch channel (per Isaac, Dec 23 2026: "add new revenue and then do a ROAS column"): the
  // Marketing dashboard's month (mklMonth: Office Staff, initial pending or serviced, renewals and upsells out).
  let MD = null; try { MD = typeof mklMonth === 'function' ? mklMonth(ym) : null; } catch (e) { MD = null; }
  list.forEach(x => { const c = MD && MD.ch && MD.ch[x.ch]; x.rev = c ? c.cv || 0 : null; x.roas = x.rev != null && x.mtd > 0 ? x.rev / x.mtd : null; });
  const T = list.reduce((t, x) => { t.plan += x.plan; t.mtd += x.mtd; t.lands += x.lands; t.rev += x.rev || 0; return t; }, { plan: 0, mtd: 0, lands: 0, rev: 0 });
  // Platform spend not in yet (still loading or the pull failed): Google Ads and Local Services are then one QuickBooks
  // Google charge the app cannot split, and Facebook reads its QuickBooks charges. Said on the card, not hidden.
  const platWait = !rows.length ? (AS.loading ? 'Loading platform spend\u2026 until it arrives, Google Ads and Local Services are one QuickBooks Google charge.' : AS.error ? 'Platform spend did not load (' + AS.error + '). Google Ads and Local Services are one QuickBooks Google charge until it does.' : '') : '';
  const usd = (v) => fmt.usd0(v || 0), muted = { color: 'var(--text-muted)' }, RD = '#DC2626', AM = '#A9441F', GR = '#5F6C5B';
  const st = (x) => x.plan > 0 && x.lands > x.plan * 1.1 ? ['Cut now', RD] : x.plan > 0 && x.lands > x.plan ? ['Watch', AM] : x.plan > 0 && x.lands < x.plan * 0.9 ? ['Under', GR] : x.plan > 0 ? ['On plan', GR] : ['No plan', 'var(--text-muted)'];
  const chip = (t, c) => el('span', { style: { display: 'inline-block', fontSize: '10px', fontWeight: '800', letterSpacing: '.06em', textTransform: 'uppercase', padding: '3px 7px', color: '#fff', background: c } }, t);
  // % used (per Isaac, Dec 23 2026: "instead of the pace vs plan just do % used"): spent so far \u00f7 the month's plan, the bar filled to 100%.
  const used = (mtd, plan) => { if (!(plan > 0)) return el('span', { style: muted }, '\u2014'); const p = mtd / plan, c = p > 1 ? RD : p > 0.9 ? AM : 'var(--text)';
    return el('span', { class: 'inline-flex items-center', style: { gap: '8px' }, title: usd(mtd) + ' of ' + usd(plan) },
      el('span', { style: { position: 'relative', display: 'inline-block', height: '8px', width: '90px', background: 'var(--card-2)', border: '1px solid var(--border)' } }, el('span', { style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: Math.min(100, p * 100) + '%', background: c } })),
      el('span', { class: 'tabular-nums', style: { fontWeight: '800', color: c, minWidth: '44px', textAlign: 'right' } }, Math.round(p * 100) + '%')); };
  const roasF = (v) => v == null ? el('span', { style: muted }, '\u2014') : el('span', { style: { fontWeight: '800', color: v >= 1 ? GR : RD } }, v.toFixed(2) + 'x');
  const th = (t, r, tip) => el('th', { class: 'px-3 py-2 text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap ' + (r ? 'text-right' : 'text-left'), title: tip || '', style: { color: 'var(--text-muted)', background: 'var(--card-2)' } }, t);
  const td = (t, r, s) => el('td', { class: 'px-3 py-2 whitespace-nowrap' + (r ? ' text-right tabular-nums' : ''), style: Object.assign({ borderTop: '1px solid var(--border)' }, s || {}) }, t);
  const SRC = { platform: 'platform spend', leads: 'leads \u00d7 cost per lead', charged: 'QuickBooks, as charged' };
  // Header figures as cards (per Isaac, Dec 21 2026), the same tile the QuickBooks tab uses.
  const big = (l, v, s, c) => el('div', { class: 'card p-3 flex flex-col', style: { gap: '2px', borderTop: '3px solid ' + (c === RD ? RD : 'var(--border-2)') } }, el('div', { class: 'text-[10px] uppercase tracking-wider font-semibold', style: c === RD ? { color: RD } : muted }, l), el('div', { class: 'text-lg font-black tabular-nums', style: { color: c || 'var(--text)' } }, v), el('div', { class: 'text-[10px] tabular-nums', style: muted }, s));
  const gone = Math.round(elapsed / D * 100), mon = now.toLocaleDateString('en-US', { month: 'long' });
  const head = el('div', { class: 'px-5 py-3 grid gap-3', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', borderTop: '1px solid var(--border)' } },
    big(mon + ' plan', usd(T.plan), 'media, the channels below'),
    big('Spent so far', usd(T.mtd), (T.plan ? Math.round(T.mtd / T.plan * 100) + '% of plan \u00b7 ' : '') + gone + '% of the month gone', T.plan && T.mtd > T.plan ? RD : undefined),
    big('Pacing for', usd(T.lands), T.plan ? (T.lands > T.plan ? '+' + usd(T.lands - T.plan) + ' over plan at this pace' : usd(T.plan - T.lands) + ' under plan') : '', T.plan && T.lands > T.plan ? RD : GR));
  const trs = list.map(x => { const [s, c] = st(x);
    return el('tr', { 'data-mkp-pace': x.ch },
      td(el('span', {}, el('span', { class: 'font-semibold' }, x.ch), el('span', { class: 'text-[10px]', style: Object.assign({ marginLeft: '6px' }, muted) }, SRC[x.kind])), false),
      td(x.plan ? usd(x.plan) : '\u2014', true), td(usd(x.mtd), true, { fontWeight: '700' }), td(used(x.mtd, x.plan), false),
      td(x.pace != null ? usd(x.lands) : usd(x.mtd), true, { color: x.plan && x.lands > x.plan ? RD : x.plan ? GR : undefined, fontWeight: '700' }),
      td(x.rev == null ? el('span', { style: muted }, '\u2014') : usd(x.rev), true, { fontWeight: '700' }), td(roasF(x.roas), true),
      td(chip(s, c), false)); });
  const TB = { fontWeight: '800', borderTop: '2px solid var(--text)' };
  const totTr = el('tr', { style: { background: 'var(--card-2)' } }, ...[td('All channels', false, Object.assign({}, TB, { fontWeight: '900' })), td(usd(T.plan), true, TB), td(usd(T.mtd), true, TB), td(used(T.mtd, T.plan), false, TB),
    td(usd(T.lands), true, Object.assign({}, TB, { color: T.plan && T.lands > T.plan ? RD : undefined })), td(MD && list.some(x => x.rev != null) ? usd(T.rev) : '\u2014', true, TB), td(roasF(MD && list.some(x => x.rev != null) && T.mtd > 0 ? T.rev / T.mtd : null), true, TB), td('', false, TB)]);
  const pulled = AS.pulledAt ? new Date(AS.pulledAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  return el('div', { class: 'card overflow-hidden', 'data-mkp-pacing': '1' },
    el('div', { class: 'px-5 py-3 flex items-baseline gap-3 flex-wrap', title: 'Pacing for = spent so far + today\u2019s daily pace \u00d7 the days left' + (pulled ? ' \u00b7 platforms as of ' + pulled : '') }, el('h3', { class: 'card-h' }, 'Spend pacing \u00b7 ' + mon + ' ' + y)),
    head,
    platWait ? el('div', { 'data-mkp-pacewait': '1', class: 'px-5 py-2 text-[11px]', style: { color: AM, borderTop: '1px solid var(--border)' } }, platWait) : null,
    el('div', { class: 'scroll-x', style: { borderTop: '1px solid var(--border)' } }, el('table', { class: 'w-full text-xs', style: { borderCollapse: 'collapse' } },
      el('thead', {}, el('tr', {}, th('Channel'), th('Plan', true), th('Spent so far', true), th('% used', false, 'Spent so far \u00f7 the month\u2019s plan'), th('Pacing for', true, 'Spent so far + today\u2019s daily pace \u00d7 the days left (platform and lead-billed channels; QuickBooks-charged channels show what is charged)'), th('New revenue', true, 'FieldRoutes new revenue this month by last-touch source: Office Staff sales with the initial pending or serviced, renewals and upsells out'), th('ROAS', true, 'New revenue \u00f7 spent so far'), th('Status'))),
      el('tbody', {}, ...trs, totTr))));
}
