// App-side checks for the numbers the Media Plan and the Office Staff competitions are built on (Dec 2 2026).
// The app is one bundle with no module exports, so these read the pure functions straight out of the source files.
// Run: node --test app/test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, 'source markers moved: ' + a); return s.slice(i, j); };

const planSrc = read('integrations/marketing-plan.js');
const P = new Function(between(planSrc, 'const MKP_DEFAULT_2027', '// The plan\'s dollars for one app channel') + ';return { mkpCalc, MKP_DEFAULT_2027, _mkpFixed, _mkpShortName, MKP_AGENCY_OFFICES_2027, _mkpOffices };')();
const K = new Function(between(planSrc, 'const MKP_COMPS', 'function mktgPlanView()') + ';return { mkpCompCost, MKP_COMPS, MKP_STIPEND_MONTH };')();
const O = new Function(between(read('competitions/competitions.js'), 'const OFFICE_BINGO', 'function officeCompsCalendar()') + ';return { OFFICE_COMPS, OFFICE_BINGO, OFFICE_COMP_ANNUAL, officeCompDates, officeCompFirstMonday };')();
const sum = (a) => a.reduce((x, y) => x + y, 0), near = (a, b, tol) => assert.ok(Math.abs(a - b) <= (tol == null ? 1 : tol), a + ' vs ' + b);
const plan = (over) => Object.assign(JSON.parse(JSON.stringify(P.MKP_DEFAULT_2027)), over || {});

test('budget, fixed costs and the media pool', () => {
  const C = P.mkpCalc(plan());
  near(C.budget, 7000000 * 0.39);
  assert.equal(C.feeYear, 28000 * 12);
  near(C.media, C.budget - C.feeYear);
  near(sum(C.mediaM), C.media * C.curveSum, 2);
});
test('Google Local Services is 24% of every month\'s media pool by default', () => {
  const C = P.mkpCalc(plan());
  C.lsa.forEach((v, i) => near(v, C.mediaM[i] * 0.24, 0.5));
  near(C.pool, C.media * C.curveSum - C.lsaYear, 2);
});
test('channels take their share of the pool and the rest is left over', () => {
  const C = P.mkpCalc(plan());
  near(sum(C.rows[0].m), C.pool * 0.34, 2);
  near(C.leftYear, C.pool * (100 - C.mixSum) / 100, 2);
  near(sum(C.total), C.feeYear + C.lsaYear + sum(C.rows.map(r => sum(r.m))), 2);
});
test('a channel\'s share can be set month by month without moving the others', () => {
  const base = P.mkpCalc(plan()), p2 = plan(); p2.mix[1].sm = Array(12).fill(18); p2.mix[1].sm[6] = 33;
  const C = P.mkpCalc(p2);
  near(sum(C.rows[0].m), sum(base.rows[0].m), 1);
  near(C.rows[1].m[6], C.poolM[6] * 0.33, 0.5);
  near(C.usedM[6], 1, 0.001);
});
test('fixed costs: several lines, and a month typed on its own', () => {
  const C = P.mkpCalc(plan({ fixed: [{ n: 'ROR/Incline', amt: 28000 }, { n: 'Gravitate', amt: 5000, m: [null, null, null, null, null, 9000, 12000, null, null, null, null, null] }] }));
  assert.equal(C.fee[0], 33000); assert.equal(C.fee[5], 37000); assert.equal(C.fee[6], 40000);
  assert.equal(C.feeYear, 33000 * 10 + 37000 + 40000);
  assert.equal(C.feeVaries, true);
  assert.deepEqual(P._mkpFixed({ fee: 28000 }).map(f => [f.n, f.amt]), [['Agency flat fee', 28000]]);
});
test('wages project at 15% of the goal; sales and leads needed follow the levers', () => {
  const C = P.mkpCalc(plan({ target: 3000000 }));
  near(sum(C.lab.wagesP), 3000000 * 0.15 * C.curveSum, 2);
  near(sum(C.subs), 3000000 / 800 * C.curveSum, 1);
  near(sum(C.leads), sum(C.subs) / 0.15, 1);
});
test('offices: the agency split reproduces the agency sheet\'s monthly spend curve', () => {
  // The sheet: $2.6M media, no fees. Its blended months: Jan $25,680, Mar $175,511, Jul $373,342.
  const C = P.mkpCalc(plan({ target: 5000000, ratio: 0.52, fee: 0, offices: JSON.parse(JSON.stringify(P.MKP_AGENCY_OFFICES_2027)) }));
  near(C.media, 2600000);
  near(sum(C.mediaM), 2600000, 30);
  near(C.mediaM[0], 25680, 60); near(C.mediaM[2], 175511, 150); near(C.mediaM[6], 373342, 200);
  near(sum(C.offices[0].m), C.offices[0].bud, 1);            // an office's months add up to its budget
  near(C.offices[0].bud, 490000, 10);                         // Atlanta
  near(C.offices[6].m[1], 1464, 5);                           // Detroit, February (Setup)
  C.mediaM.forEach((v, i) => near(C.lsa[i] + sum(C.rows.map(r => r.m[i])) + C.left[i], v, 1));   // channels still split each month's pool
});
test('offices: a share no office has taken stays on the revenue curve; no offices is the curve', () => {
  const base = P.mkpCalc(plan());
  // No offices: the month's budget is fixed at budget × the curve (Dec 29 2026), and its media pool is that less the month's fixed costs.
  base.mediaM.forEach((v, i) => near(v, base.budget * base.curve[i] - base.fee[i], 0.5));
  base.mediaM.forEach((v, i) => near(v + base.fee[i], base.fxSp[i], 0.5));
  near(sum(base.mediaM), base.media, 1);
  const C = P.mkpCalc(plan({ offices: [{ n: 'Atlanta', s: 40, r: 50, ph: Array(12).fill('PEAK') }] }));
  near(C.offLeft, 60, 0.001);
  near(C.offRestM[6], C.media * 0.6 * C.curve[6], 0.5);
  near(sum(C.mediaM), C.media * (0.4 + 0.6 * C.curveSum), 2);
  near(sum(C.offices[0].goal), 7000000 * 0.5 * C.curveSum, 2);
  assert.deepEqual(P._mkpOffices({ offices: [{ n: ' ', s: 5 }, { n: 'X', ph: ['nope'] }] }).map(o => [o.n, o.ph[0], o.ph[5]]), [['X', 'PEAK', 'PEAK']]);
});
test('cost of scaling is off (Dec 9): a channel planned at twice last year\'s spend still reads at its cost as typed', () => {
  const p0 = plan(); p0.mix[0].cpl = 100;
  const flat = P.mkpCalc(p0), fb = sum(flat.rows[0].m);
  const p1 = plan({ creep: 40 }); p1.mix[0].cpl = 100;                  // a typed rise on an older plan is no longer read
  const C = P.mkpCalc(p1, { Facebook: fb / 2, DoLead: 1e9 });
  near(C.rows[0].mult, 2, 0.001); near(C.rows[0].cplEff, 100, 0.001);   // was 115 while the 15% rise was on
  near(C.rows[1].cplEff, 60, 0.001);                                   // DoLead is under last year's spend: as typed
  near(C.rows[7].cplEff, 250, 0.001);                                  // per-job price does not rise
  near(sum(flat.buys) - sum(C.buys), 0, 0.5);
  const noBase = P.mkpCalc(plan());                                     // no last-year spend: nothing applied
  near(sum(noBase.buys), sum(P.mkpCalc(plan()).buys), 0.001);
});
test('projected revenue comes from the cost typed, so ROAS is an output and falls as the cost rises', () => {
  const C = P.mkpCalc(plan());                                         // DoLead $60 a lead, ElectGen $250 a job, 15%, $800
  assert.equal(C.rows[0].rev, null);                                   // Facebook: no cost typed, benchmark applies
  near(C.rows[1].roasOut, 0.15 * 800 / 60, 0.0001);                    // DoLead: 2.0x
  near(C.rows[7].roasOut, 800 / 250, 0.0001);                          // ElectGen: 3.2x
  near(sum(C.rows[1].rev), sum(C.rows[1].m) / 60 * 0.15 * 800, 1);
  const up = P.mkpCalc(plan(), { DoLead: sum(C.rows[1].m) / 2 });
  near(up.rows[1].roasOut, 0.15 * 800 / 60, 0.0001);                   // twice last year's spend: still $60 a lead (cost of scaling is off)
  assert.equal(C.lsaRev, null);
});
test('a channel with no cost typed is read at last year\u2019s actual cost per lead; a typed cost wins', () => {
  const plan = JSON.parse(JSON.stringify(P.MKP_DEFAULT_2027)), L = { Facebook: 40, DoLead: 99, 'Google Local Services': 120, ElectGen: 10 };
  const A = P.mkpCalc(plan), B = P.mkpCalc(plan, null, L), row = (C, n) => C.rows.find(r => r.n === n);
  // nothing known: only the costs typed count, and the rest are named
  assert.equal(row(A, 'Facebook').cpl, 0); assert.ok(A.noCpl.includes('Facebook')); assert.equal(A.lsaCplAuto, false);
  // last year's cost fills the gaps
  assert.equal(row(B, 'Facebook').cpl, 40); assert.equal(row(B, 'Facebook').cplAuto, true); assert.ok(!B.noCpl.includes('Facebook'));
  assert.equal(B.lsaCpl, 120); assert.equal(B.lsaCplAuto, true);
  // typed costs are untouched: DoLead stays $60 a lead, ElectGen stays $250 a job (a per-job channel never takes a per-lead cost)
  assert.equal(row(B, 'DoLead').cpl, 60); assert.equal(row(B, 'DoLead').cplAuto, false); assert.equal(row(B, 'ElectGen').cpl, 250); assert.equal(row(B, 'ElectGen').per, 'job');
  // leads bought rise by exactly the channels that gained a cost; spend does not move
  const sum = (a) => a.reduce((x, y) => x + y, 0), fb = row(B, 'Facebook');
  assert.ok(Math.abs(sum(B.buys) - sum(A.buys) - sum(fb.m) / 40 - sum(B.lsa) / 120) < 1e-6);
  assert.deepEqual(B.total, A.total); assert.ok(B.noCpl.includes('Service Direct'));   // no typed cost and no last-year figure: still named
});
test('a channel reads at its own lead-to-service rate where there is one; the plan\u2019s rate otherwise', () => {
  const plan = JSON.parse(JSON.stringify(P.MKP_DEFAULT_2027)), sum = (a) => a.reduce((x, y) => x + y, 0);
  const A = P.mkpCalc(plan), B = P.mkpCalc(plan, null, null, { DoLead: 0.05 }), row = (C, n) => C.rows.find(r => r.n === n);
  assert.equal(row(A, 'DoLead').close, 0.15); assert.equal(row(A, 'DoLead').closeAuto, false);
  assert.equal(row(B, 'DoLead').close, 0.05); assert.equal(row(B, 'DoLead').closeAuto, true);
  // a third of the rate: a third of the revenue and ROAS from the same leads; leads bought do not move
  assert.ok(Math.abs(row(B, 'DoLead').roasOut - row(A, 'DoLead').roasOut / 3) < 1e-9); assert.deepEqual(B.buys, A.buys);
  assert.ok(Math.abs(sum(A.buysSales) - sum(B.buysSales) - sum(row(A, 'DoLead').m) / 60 * 0.10) < 1e-6);
  assert.equal(row(B, 'ElectGen').roasOut, row(A, 'ElectGen').roasOut);   // paid per job: a job is a sale
});
test('history is the 12 closed months before the plan year (or before this month), read once for cost, close rate and unpaid revenue', () => {
  const months = {}, mk = (ym, ch, hasSpend) => { months[ym] = { ch, hasSpend: hasSpend !== false, hasLeads: true }; };
  for (let m = 1; m <= 11; m++) mk('2026-' + String(m).padStart(2, '0'), { Facebook: { spend: 1000, leads: 25, s: 5, cv: 4000 }, Organic: { spend: 0, leads: 10, s: 4, cv: 3000 }, Tiny: { spend: 0, leads: 1, s: 1, cv: 500 } });
  mk('2025-12', { Facebook: { spend: 1000, leads: 25, s: 5, cv: 4000 }, Organic: { spend: 0, leads: 10, s: 4, cv: 3000 } });
  mk('2026-12', { Facebook: { spend: 9e9, leads: 1, s: 0, cv: 0 } });   // the open month: never read
  const H = new Function('mklMonth', between(planSrc, 'const MKP_HIST_MIN_LEADS', 'function mkpPlanChannels') + ';return mkpHist;')((ym) => months[ym] || null);
  const h = H(2027, new Date(2026, 11, 9));
  assert.equal(h.from, '2025-12'); assert.equal(h.to, '2026-11');
  assert.equal(h.cpl.Facebook, 40); assert.equal(h.close.Facebook, 0.2); assert.equal(h.cpl.Organic, undefined);
  assert.ok(Math.abs(h.close.Organic - 0.4) < 1e-9); assert.equal(h.close.Tiny, undefined);   // 11 leads in the window: too few to trust a rate
  // unpaid = had new revenue and no spend
  assert.deepEqual(h.org, { rev: 12 * 3000 + 11 * 500, sales: 12 * 4 + 11, names: ['Organic', 'Tiny'] });
  assert.equal(H(2027, new Date(2026, 11, 9)), h);   // same figures, same object
  // a plan for a year already under way reads the calendar year before it
  assert.equal(H(2026, new Date(2026, 11, 9)).from, '2025-01');
  assert.equal(new Function('mklMonth', between(planSrc, 'const MKP_HIST_MIN_LEADS', 'function mkpPlanChannels') + ';return mkpHist;')(() => null)(2027, new Date(2026, 11, 9)), null);
});
test('channel names are shown short', () => {
  assert.deepEqual(['Facebook / Meta', 'DoLead (pay per lead)', 'Angi / HomeAdvisor', 'Baton (referral network)', 'Google Ads — Performance Max'].map(P._mkpShortName), ['Facebook', 'DoLead', 'Angi', 'Baton', 'Google Ads - TOFU']);
  assert.deepEqual(['Google Ads — Search', 'Google Ads - Search', 'Google Ads — P Max'].map(P._mkpShortName), ['Google Ads - BOFU', 'Google Ads - BOFU', 'Google Ads - TOFU']);
});

test('competition cost: pools per department, per-rep prizes by headcount, hit rate per competition', () => {
  const r = K.mkpCompCost(7, 5, {}, 0);
  assert.deepEqual(r.m, [3600, 0, 1800, 0, 7680, 0, 2200, 1500, 0, 2800, 0, 4500]);
  assert.deepEqual(r.booked, ['riddtopia', null, 'madness', null, 'lasriddas', null, 'riddmania_is', 'riddmania_loy', null, 'riddtober', null, 'riddmas']);
  assert.equal(K.mkpCompCost(7, 5, { lasriddas: 50, madness: 0 }, 0).m[4], 3840);
  assert.equal(K.mkpCompCost(7, 5, { madness: 0 }, 0).m[2], 0);
  assert.equal(K.mkpCompCost(0, 0, {}, 2).m[1], 2 * K.MKP_STIPEND_MONTH);
  // a prize typed on the plan replaces the sheet's for that plan only; everything else is as it was
  const base = K.mkpCompCost(7, 5, {}, 0), ed = K.mkpCompCost(7, 5, { madness: 50 }, 0, { riddtopia: 200, madness: 1200, bogus: 9 });
  assert.equal(ed.m[0], 200 * 12); assert.equal(base.m[0], 300 * 12); assert.equal(ed.m[2], 1200 * 2 * 0.5); assert.equal(ed.m[4], base.m[4]);
  assert.deepEqual(ed.list.find(c => c.k === 'madness'), Object.assign({}, base.list.find(c => c.k === 'madness'), { amt: 1200, typed: true, hit: 50, cost: 1200 }));
  assert.equal(base.list.reduce((t, c) => t + c.cost, 0), base.m.reduce((a, b) => a + b, 0)); assert.equal(base.list.every(c => !c.typed), true);
});

test('every competition starts the first Monday of its month (2027)', () => {
  const start = (k, d) => { const c = O.OFFICE_COMPS.find(x => x.k === k), D = O.officeCompDates(c, d, 2027); return [D.start.getMonth() + 1, D.start.getDate(), D.start.getDay()]; };
  assert.deepEqual(start('riddtopia', 'is'), [1, 4, 1]);
  assert.deepEqual(start('madness', 'loy'), [3, 1, 1]);
  assert.deepEqual(start('lasriddas', 'is'), [5, 3, 1]);
  assert.deepEqual(start('riddmania', 'is'), [6, 7, 1]);    // Inside Sales: June–July
  assert.deepEqual(start('riddmania', 'loy'), [7, 5, 1]);   // Loyalty: July–August
  assert.deepEqual(start('riddtober', 'is'), [10, 4, 1]);
  assert.deepEqual(start('riddmas', 'loy'), [12, 6, 1]);
});
test('RIDDMANIA runs two months with a seed round the week before; RIDDMAS is ten working days', () => {
  const m = O.OFFICE_COMPS.find(x => x.k === 'riddmania'), a = O.officeCompDates(m, 'is', 2027), b = O.officeCompDates(m, 'loy', 2027);
  assert.deepEqual([a.end.getMonth() + 1, a.end.getDate()], [7, 31]);
  assert.deepEqual([b.end.getMonth() + 1, b.end.getDate()], [8, 31]);
  assert.deepEqual([a.seed.getMonth() + 1, a.seed.getDate()], [5, 31]);
  const x = O.officeCompDates(O.OFFICE_COMPS.find(c => c.k === 'riddmas'), 'is', 2027);
  assert.deepEqual([x.end.getDate(), x.end.getDay()], [17, 5]);
});
test('the calendar and the Media Plan describe the same competitions', () => {
  assert.equal(O.OFFICE_COMPS.length, 6);
  for (const d of ['is', 'loy']) for (const card of O.OFFICE_BINGO[d]) { assert.equal(card.length, 25); assert.equal(card[12], 'FREE'); }
  const cost = (k) => K.MKP_COMPS.find(c => c.k === k), cal = (k) => O.OFFICE_COMPS.find(c => c.k === k);
  assert.equal(cost('riddtopia').per, cal('riddtopia').max);
  assert.equal(cost('lasriddas').per, cal('lasriddas').max);
  assert.equal(cost('riddmas').per, cal('riddmas').max);
  assert.equal(cost('madness').pool, cal('madness').pool);
  assert.equal(cost('riddtober').pool, cal('riddtober').pool);
  assert.equal(cost('riddmania_is').pool, cal('riddmania').max.is);
  assert.equal(cost('riddmania_loy').pool, cal('riddmania').max.loy);
  assert.deepEqual(cost('riddmania_is').mo, [5, 6]); assert.deepEqual(cost('riddmania_loy').mo, [6, 7]);
});

// ── Scorecard: close rate / save rate → score by zone (Dec 3 2026) ──
const Z = new Function(between(read('indicators/indicators.js'), 'const SCORECARD_RATE_FROM', 'function scorecardPlaibookRate') + ';return { scorecardRateScore, scorecardRateZone, scorecardIsRateMetric, SCORECARD_AUDITS_PER_MONTH };')();
test('scorecard zones: 60%+ is a perfect score, 50% is 90, 40% is 75', () => {
  assert.equal(Z.scorecardRateScore(60), 100); assert.equal(Z.scorecardRateScore(85), 100);
  assert.equal(Z.scorecardRateScore(50), 90); assert.equal(Z.scorecardRateScore(40), 75); assert.equal(Z.scorecardRateScore(0), 0);
  assert.equal(Z.scorecardRateScore(55), 95); assert.equal(Z.scorecardRateScore(45), 82.5); assert.equal(Z.scorecardRateScore(20), 37.5);
  assert.equal(Z.scorecardRateScore(''), 0); assert.equal(Z.scorecardRateScore('x'), null);
});
test('scorecard zones: names follow Isaac\'s cut-offs and line up with the Strong / Watch / Intervene bands', () => {
  assert.equal(Z.scorecardRateZone(39.9).label, 'Red'); assert.equal(Z.scorecardRateZone(40).label, 'Yellow');
  assert.equal(Z.scorecardRateZone(50).label, 'Green'); assert.equal(Z.scorecardRateZone(60).label, 'Platinum');
  assert.ok(Z.scorecardRateScore(39.9) < 75); assert.ok(Z.scorecardRateScore(49.9) < 90 && Z.scorecardRateScore(49.9) >= 75);
});
test('scorecard zones apply to close and save rate from December 2026 only', () => {
  assert.equal(Z.scorecardIsRateMetric('close_pct', '2026-10'), false); assert.equal(Z.scorecardIsRateMetric('close_pct', '2026-11'), true); assert.equal(Z.scorecardIsRateMetric('close_pct', '2026-12'), true);
  assert.equal(Z.scorecardIsRateMetric('save_pct', '2027-03'), true); assert.equal(Z.scorecardIsRateMetric('audit', '2027-03'), false);
  assert.equal(Z.SCORECARD_AUDITS_PER_MONTH, 5);
});

// ── Content Calendar (Dec 8 2026): the bundle sentence, deadlines, deal names, ad copy and the weather triggers ──
const calSrc = read('integrations/marketing-calendar.js');
const CAL = new Function('state', between(calSrc, 'const MCC_PERIODS', 'const MCC_WX_TTL') + ';return { MCC_DEFAULT, MCC_PERIODS, _mccNorm, mccBundle, mccSpec, mccCode, mccPromoLabel, mccService, mccOfferText, mccOfferFlip, mccRuns, mccRunDates, mccPeriod, mccDealName, _mccFold, MCC_DAYS, mccAdCopy, mccWxSummary, mccWxTriggers, mccWxWhy, mccWxTempColor, mccLeadTrend, mccSuggest, mccBySource, mccWindows, mccCustomText, MCC_CUSTOM_LINES, mccSaleAddons, mccPeriodNow, MCC_COORDS, mccDealFields, mccDealCal, mccDealValue, mccOfferLine, mccHeadLine, mccDescLine, mccPrimaryText, mccDealState };')({});
test('content calendar: a bundle reads the way it is advertised, at $39', () => {
  const C = CAL._mccNorm(CAL.MCC_DEFAULT), o = CAL.mccBundle('rodent');
  assert.equal(C.price, 39); assert.equal(C.regular, 199);
  assert.equal(CAL.mccOfferText(C, o, 'Feb 14'), 'Get pest control for $39 (regularly $199) and get a rodent treatment added to your first service free. Offer ends Feb 14.');
  assert.equal(CAL.mccOfferFlip(C, o, 'Feb 14'), 'Get rodent control for $39 and get a pest treatment added to your first service free. Offer ends Feb 14.');
  assert.equal(CAL.mccOfferText(C, CAL.mccBundle('pest'), ''), 'Get pest control for $39 (regularly $199).');
  assert.equal(CAL.mccOfferFlip(C, CAL.mccBundle('termite'), ''), '');   // an inspection is not a plan to lead with
  assert.equal(CAL.mccOfferText(Object.assign({}, C, { regular: 0 }), o, ''), 'Get pest control for $39 and get a rodent treatment added to your first service free.');
});
test('content calendar: months in a row on one bundle are one promotion ending on its last day, named by season', () => {
  const C = CAL._mccNorm(CAL.MCC_DEFAULT), runs = CAL.mccRuns(C.promo.std, C.pd.std);
  assert.deepEqual(runs.map(r => [CAL.mccDealName(r.id, r.from, r.to), ...CAL.mccRunDates(r, 2027)]),
    [['Winter Rodent Deal', 'Jan 1', 'Feb 14'], ['Spring Mosquito Deal', 'Feb 15', 'Apr 30'], ['Summer Pest Deal', 'May 1', 'Oct 31'], ['Holiday Rodent Deal', 'Nov 1', 'Dec 31']]);
  assert.deepEqual(CAL.mccRuns(['a', '', 'a', 'a', 'b']).map(r => [r.id, r.from, r.to]), [['a', 0, 0], ['a', 2, 3], ['b', 4, 4]]);
  assert.equal(CAL.mccPeriod(1, 2028)[2], 'Feb 29'); assert.equal(CAL.MCC_PERIODS.length, 12);
  assert.equal(CAL.mccDealName('termite', 8, 9), 'Fall Termite Deal');   // Sep–Oct
  // a start day mid-month: the run before carries on to the day before; the same value on both sides is one run
  assert.deepEqual(CAL.mccRuns(['a', 'b', 'b'], [0, 8, 0]).map(r => CAL.mccRunDates(r, 2027)), [['Jan 1', 'Feb 7'], ['Feb 8', 'Mar 31']]);
  assert.deepEqual(CAL.mccRuns(['a', 'a'], [0, 15]).map(r => CAL.mccRunDates(r, 2027)), [['Jan 1', 'Feb 28']]);
  assert.deepEqual(CAL.mccRuns(['', 'b'], [0, 15]).map(r => CAL.mccRunDates(r, 2027)), [['Feb 15', 'Feb 28']]);
});
test('content calendar: ad copy always says the price they pay; the saving only rides beside it', () => {
  const C = CAL._mccNorm(CAL.MCC_DEFAULT), L = CAL.mccAdCopy(C, 'rodent', 'Feb 14', 'Winter Rodent Deal'), by = Object.fromEntries(L.map(l => [l.k, l.text]));
  assert.deepEqual(L.map(l => l.k), ['head', 'value', 'offer', 'flip', 'deadline', 'guarantee', 'proof', 'cta']);
  assert.equal(by.head, '$39 pest control + free rodent treatment.');
  // the whole saving: both services at their own price, against the one price paid
  assert.equal(by.value, 'Get $448 of service for $39: pest control ($199) plus a rodent treatment ($249), free.');
  assert.equal(by.deadline, '$39 ends Feb 14. After that, the first service is $199.');
  assert.equal(by.guarantee, 'If pests come back between visits, so do we. Free.');
  assert.equal(by.plan, undefined);   // no plan vs one-time line: one-times are not promoted
  // every line that names the saving also names the price paid
  L.filter(l => /\$448|\$160/.test(l.text)).forEach(l => assert.ok(/\$39/.test(l.text), l.k));
  // Pest only: no free add-on, so no flipped line. No regular price: nothing claims a saving or an "after" price.
  const N = CAL.mccAdCopy(Object.assign({}, C, { reg: Object.assign({}, C.reg, { pest: 0 }) }), 'pest', 'Oct 31', 'Summer Pest Deal');
  assert.deepEqual(N.map(l => l.k), ['head', 'offer', 'deadline', 'guarantee', 'proof', 'cta']);
  assert.equal(N[0].text, '$39 pest control.'); assert.equal(N[2].text, 'Summer Pest Deal ends Oct 31.');
  // launched early from the weather card: no deadline line
  assert.ok(!CAL.mccAdCopy(C, 'rodent', '', 'Rodent Deal').some(l => l.k === 'deadline'));
  assert.deepEqual(CAL.mccAdCopy(C, 'nope', 'x', 'y'), []);
});
test('content calendar: a promotion is a service plus a shape (initial price, free second service, bundled rate)', () => {
  const C = CAL._mccNorm(CAL.MCC_DEFAULT), by = (code, ends) => Object.fromEntries(CAL.mccAdCopy(C, code, ends || '', 'X').map(l => [l.k, l.text]));
  assert.deepEqual(C.reg, { pest: 199, rodent: 249, mole: null, mosquito: 199, termite: 199 });   // Standard sheet one-time prices; Mole has none
  // the four starting codes keep their meaning, and building the same promotion gives the same code
  assert.deepEqual(CAL.mccSpec('rodent'), { code: 'rodent', type: 'free', lead: 'pest', second: 'rodent' });
  assert.equal(CAL.mccCode('free', 'pest', 'rodent'), 'rodent'); assert.equal(CAL.mccCode('price', 'pest', ''), 'pest');
  assert.equal(CAL.mccCode('price', 'rodent', 'x'), 'price:rodent'); assert.equal(CAL.mccCode('free', 'rodent', 'mole'), 'free:rodent:mole');
  assert.equal(CAL.mccCode('free', 'rodent', 'rodent'), ''); assert.equal(CAL.mccCode('bundle', 'pest', 'termite'), '');   // termite has no bundled rate
  assert.equal(CAL.mccSpec('bundle:termite:pest'), null); assert.equal(CAL.mccSpec('c:abc'), null);
  // initial price only, on another service: its own regular price
  const r = by('price:rodent', 'Feb 14');
  assert.equal(r.head, '$39 rodent control.'); assert.equal(r.price, 'Your first service is $39, not $249. That\u2019s $210 off.');
  assert.equal(r.offer, 'Get rodent control for $39 (regularly $249). Offer ends Feb 14.'); assert.equal(r.value, undefined);
  assert.equal(by('price:termite').offer, 'Get a termite inspection for $39 (regularly $199).');
  // no regular price for mole: the free mole treatment is not given a value, and mole alone claims no saving
  const m = by('free:pest:mole');
  assert.equal(m.value, undefined); assert.equal(m.price, 'Your first service is $39, not $199. That\u2019s $160 off.');
  assert.equal(by('price:mole').price, undefined); assert.equal(by('price:mole').offer, 'Get mole control for $39.');
  // bundled rate: first service's monthly price plus the second as an add-on, against the two apart
  const b = by('bundle:pest:rodent', 'Apr 30');
  assert.equal(b.head, 'Pest + rodent control for $69 a month.');
  assert.equal(b.monthly, 'Apart they\u2019re $98 a month. Together they\u2019re $69. That\u2019s $29 less every month.');
  assert.equal(b.offer, 'Bundle pest control and rodent control for $69 a month (regularly $98) and your first service is $39 (regularly $199). Offer ends Apr 30.');
  assert.equal(by('bundle:pest:mole').monthly, 'Apart they\u2019re $118 a month. Together they\u2019re $89. That\u2019s $29 less every month.');
  // names
  assert.equal(CAL.mccDealName('price:rodent', 0, 1), 'Winter Rodent Deal'); assert.equal(CAL.mccDealName('free:rodent:mole', 5, 7), 'Summer Rodent + Mole Deal');
  assert.equal(CAL.mccDealName('bundle:pest:rodent', 3, 4), 'Spring Pest + Rodent Bundle');
  assert.equal(CAL.mccPromoLabel('rodent'), '+ Free rodent'); assert.equal(CAL.mccPromoLabel('price:mole'), 'Mole only'); assert.equal(CAL.mccPromoLabel('bundle:pest:mosquito'), 'Pest + mosquito bundle');
  // saved: built promotions and their slots are kept, junk is dropped, the old single regular price is pest's
  const S = CAL._mccNorm({ regular: 150, built: ['price:rodent', 'price:rodent', 'nope', 'bundle:pest:termite'], promo: { std: ['price:rodent', 'bundle:pest:rodent', 'free:x:y'] } });
  assert.deepEqual(S.built, ['price:rodent']); assert.deepEqual(S.promo.std.slice(0, 3), ['price:rodent', 'bundle:pest:rodent', '']); assert.equal(S.reg.pest, 150); assert.equal(S.regular, 150);
  assert.equal(CAL._mccNorm({ reg: { pest: 0, mole: 180 } }).reg.mole, 180);
});
test('content calendar: a saved year keeps its shape; a year saved against the old offers list maps to bundles', () => {
  const C = CAL._mccNorm({ price: 1, markets: [{ n: 'Destin', warm: true }], promo: { std: ['rodent', 'gone'] } });
  assert.equal(C.price, 1); assert.equal(C.regular, 199);
  assert.equal(C.markets[0].f[0], 'PT'); assert.equal(C.markets[0].f.length, CAL.MCC_PERIODS.length);
  assert.deepEqual(CAL._mccNorm({ markets: [{ n: 'A', sat: 'Savannah, Beaufort' }, { n: 'B', sats: ['X', ' ', 'Y'] }, { n: 'C' }] }).markets.map(m => m.sats), [['Savannah', 'Beaufort'], ['X', 'Y'], []]);
  assert.deepEqual(C.promo.std.slice(0, 3), ['rodent', '', '']); assert.equal(C.promo.warm.length, CAL.MCC_PERIODS.length);
  const O = CAL._mccNorm({ offers: [{ id: 'rodent-w', free: 'mouse treatment' }, { id: 'x1', free: 'termite inspection' }, { id: 'p', free: '' }], promo: { std: ['rodent-w', 'x1', 'p', 'unknown'] } });
  assert.deepEqual(O.promo.std.slice(0, 4), ['rodent', 'termite', 'pest', '']); assert.equal(O.offers, undefined);
  // hand-edited ad copy lines are kept as typed; blanks and junk are dropped
  assert.deepEqual(CAL._mccNorm({ copy: { 'rodent:0:1': { head: '  Mice? $39.  ', price: '' }, 'x': null, 'y': {} } }).copy, { 'rodent:0:1': { head: 'Mice? $39.' } });
  assert.deepEqual(C.copy, {});
});
test('content calendar: the forecast is read into a week and the two weather rules', () => {
  const P = (temps) => temps.flatMap(([hi, lo]) => [{ isDaytime: true, temperature: hi, temperatureUnit: 'F' }, { isDaytime: false, temperature: lo, temperatureUnit: 'F' }]);
  const cold = CAL.mccWxSummary(P([[52, 41], [48, 38], [45, 30], [50, 36], [55, 42], [58, 44], [60, 45]]));
  assert.deepEqual([cold.hi, cold.lo, cold.coldNights, cold.warmDays], [60, 30, 3, 0]);
  assert.deepEqual(CAL.mccWxTriggers(cold).map(r => [r.id, r.bundle]), [['cold', 'rodent']]);
  const warm = CAL.mccWxSummary(P([[72, 55], [75, 58], [69, 52], [71, 54], [78, 60], [66, 50], [70, 53]]));
  assert.equal(warm.warmDays, 5); assert.deepEqual(CAL.mccWxTriggers(warm).map(r => r.bundle), ['mosquito']);
  // one cold night is not a snap; warm days with a cold night are not mosquito weather yet; a mild week triggers nothing
  assert.deepEqual(CAL.mccWxTriggers(CAL.mccWxSummary(P([[72, 40], [75, 58], [71, 52], [71, 54], [78, 60], [66, 50], [70, 53]]))), []);
  assert.deepEqual(CAL.mccWxTriggers(CAL.mccWxSummary(P([[60, 45], [62, 47], [58, 44], [61, 46], [63, 48], [59, 45], [60, 46]]))), []);
  // the Why column speaks in the week's own numbers
  assert.equal(CAL.mccWxWhy(cold), '3 nights at or below 40\u00b0F this week. Rodents move indoors when nights turn cold.');
  assert.equal(CAL.mccWxWhy(warm), '5 days at 70\u00b0F or warmer and no cold nights. Mosquitoes are active.');
  assert.equal(CAL.mccWxWhy(CAL.mccWxSummary(P([[72, 40], [75, 58], [71, 52], [71, 54], [78, 60], [66, 50], [70, 53]]))), 'Only 1 night at or below 40\u00b0F. Not a cold snap yet.');
  assert.equal(CAL.mccWxWhy(CAL.mccWxSummary(P([[60, 45], [62, 47], [58, 44], [61, 46], [63, 48], [59, 45], [60, 46]]))), 'No cold nights and no 70\u00b0F days this week. Nothing seasonal to lead with.');
  assert.equal(CAL.mccWxWhy(null), '');
  // temperature colours: blue at cold-snap cold, gold, orange from warm-stretch warm, red when hot
  assert.deepEqual([28, 40, 41, 69, 70, 84, 85, 101].map(CAL.mccWxTempColor), ['#2563EB', '#2563EB', '#CA8A04', '#CA8A04', '#EA580C', '#EA580C', '#DC2626', '#DC2626']);
  assert.equal(CAL.mccWxTempColor(null), '');
  // junk in, nothing out: no numbers are invented
  assert.equal(CAL.mccWxSummary([{ isDaytime: true, temperature: 20, temperatureUnit: 'C' }, { name: 'x' }]), null);
  assert.equal(CAL.mccWxSummary(null), null); assert.deepEqual(CAL.mccWxTriggers(null), []);
  // every built-in market has a place to ask the forecast for
  CAL._mccNorm(CAL.MCC_DEFAULT).markets.forEach(m => assert.ok(CAL.MCC_COORDS[m.n.toLowerCase()], m.n));
});
test('content calendar: today lands in its month; a year saved with February split folds into one Feb with a start day', () => {
  const at = (m, d) => CAL.mccPeriodNow(new Date(2027, m, d));
  assert.deepEqual([at(0, 31), at(1, 14), at(1, 15), at(2, 1), at(11, 25)], [0, 1, 1, 2, 11]);
  const old = ['PR', 'PR', 'PM', 'PM', 'PM', 'P', 'P', 'P', 'P', 'P', 'P', 'PR', 'PR'];
  const M = CAL._mccNorm({ markets: [{ n: 'A', f: old }, { n: 'B', f: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'] }, { n: 'C', f: ['P', '', 'PM', 'PM', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'] }, { n: 'D' }] }).markets;
  assert.deepEqual(M[0].f.slice(0, 3), ['PR', 'PM', 'PM']); assert.deepEqual(M[0].d.slice(0, 3), [0, 15, 0]); assert.equal(M[0].f.length, 12);
  assert.deepEqual([M[1].f[1], M[1].d[1]], ['P', 0]);   // halves the same: no start day
  assert.deepEqual([M[2].f[1], M[2].d[1]], ['PM', 0]);   // nothing before the 15th: the month is the second half's
  assert.deepEqual(M[3].d, CAL.MCC_DAYS);   // a market with nothing saved: the built-in days (mosquito from Feb 15)
  assert.deepEqual(CAL._mccNorm({ markets: [{ n: 'E', f: M[0].f, d: [0, 22, 'x', 40] }] }).markets[0].d.slice(0, 4), [0, 22, 0, 0]);
  assert.equal(CAL._mccFold(['a']), null);
});
test('content calendar: lead demand is the last 14 days against the 14 before, read against the whole company', () => {
  const today = new Date(2026, 11, 8), iso = (off) => { const d = new Date(2026, 11, 8 - off); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const mk = (office, cur, prev) => [...Array.from({ length: cur }, (_, i) => ({ d: iso(i % 14), office })), ...Array.from({ length: prev }, (_, i) => ({ d: iso(14 + (i % 14)), office }))];
  const leads = [...mk('Raleigh', 30, 20), ...mk('Atlanta', 100, 100), ...mk('Savannah', 2, 0), ...mk('Charleston', 1, 0), { d: iso(400), office: 'Raleigh' }, { d: '', office: 'Raleigh' }, null];
  const R = CAL.mccLeadTrend(leads, ['Raleigh'], today);
  assert.deepEqual([R.cur, R.prev, R.allCur, R.allPrev], [30, 20, 133, 120]); assert.equal(R.pctPrev, 0.5);
  assert.ok(Math.abs(R.pctAll - 13 / 120) < 1e-9); assert.ok(Math.abs(R.rel - (0.5 - 13 / 120)) < 1e-9);
  assert.equal(R.ly, undefined);   // no year-over-year
  // satellites count with their market; a small base gives a count and no percentage
  const C = CAL.mccLeadTrend(leads, ['Charleston', 'Savannah'], today); assert.equal(C.cur, 3); assert.equal(C.pctPrev, null); assert.equal(C.rel, null);
  assert.equal(CAL.mccLeadTrend(leads, ['Joplin'], today).any, false);
  // a row's own market (the dashboard's lead list, a booking's office) is what is matched; `office` is the older field
  const mkt = [{ d: iso(1), market: 'Fort Myers' }, { d: iso(2), market: 'FORT MYERS' }, { d: iso(3), office: 'Fort Myers' }, { d: iso(3), market: 'Raleigh', office: 'Fort Myers' }];
  assert.equal(CAL.mccLeadTrend(mkt, ['Fort Myers'], today).cur, 3);
  assert.equal(CAL.mccLeadTrend(null, ['Raleigh'], today), null);
});
test('content calendar: the suggestion reads the template, the weather and the leads together', () => {
  const P = (hi, lo) => CAL.mccWxSummary(Array.from({ length: 7 }).flatMap(() => [{ isDaytime: true, temperature: hi, temperatureUnit: 'F' }, { isDaytime: false, temperature: lo, temperatureUnit: 'F' }]));
  assert.equal(CAL.mccSuggest('PR', P(45, 30), null), 'Weather backs the calendar: run Pest + Rodent now.');
  assert.equal(CAL.mccSuggest('PT', P(76, 60), null), 'Weather is ahead of the calendar: have Pest + Mosquito ready to launch here.');
  assert.equal(CAL.mccSuggest('PR', P(60, 46), null), 'Stay on Pest + Rodent.');
  assert.equal(CAL.mccSuggest('P', null, null), 'Stay on Pest.');
  assert.equal(CAL.mccSuggest('PR', P(60, 46), { pctPrev: 0.5, pctAll: 0.1, rel: 0.4 }), 'Stay on Pest + Rodent. Leads here are up 50% while the company is up 10%: demand is building in this market.');
  assert.equal(CAL.mccSuggest('PR', P(60, 46), { pctPrev: -0.05, pctAll: 0.25, rel: -0.3 }), 'Stay on Pest + Rodent. Leads here are down 5% while the company is up 25%: this market is lagging, so lead with the deadline and the free add-on.');
  // up 25% when the whole company is up 25% is the ramp, not this market: nothing said
  assert.equal(CAL.mccSuggest('PR', P(60, 46), { pctPrev: 0.25, pctAll: 0.25, rel: 0 }), 'Stay on Pest + Rodent.');
  assert.equal(CAL.mccSuggest('PR', P(60, 46), { pctPrev: null, pctAll: 0.25, rel: null }), 'Stay on Pest + Rodent.');
  assert.equal(CAL.mccSuggest('PR', P(60, 46), { pctPrev: 0.5, pctAll: 0.1, rel: 0.4 }, 'Bookings'), 'Stay on Pest + Rodent. Bookings here are up 50% while the company is up 10%: demand is building in this market.');
});
test('content calendar: the drill-down splits one market by source, this fortnight against the last', () => {
  const today = new Date(2026, 11, 8), iso = (off) => { const d = new Date(2026, 11, 8 - off); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  assert.deepEqual(CAL.mccWindows(today), { cur: ['2026-11-25', '2026-12-08'], prev: ['2026-11-11', '2026-11-24'] });
  const rows = [{ d: iso(0), market: 'Raleigh', src: 'Facebook', hit: true }, { d: iso(3), market: 'Raleigh', src: 'Facebook' }, { d: iso(13), market: 'Raleigh', src: 'Google Ads', hit: true },
    { d: iso(14), market: 'Raleigh', src: 'Facebook', hit: true }, { d: iso(27), market: 'Raleigh', src: 'DoLead' }, { d: iso(28), market: 'Raleigh', src: 'Facebook' },   // 28 days back is outside both
    { d: iso(1), market: 'Atlanta', src: 'Facebook' }, { d: iso(2), market: 'Raleigh' }, null];
  const D = CAL.mccBySource(rows, ['Raleigh'], today);
  assert.deepEqual(D.src.map(r => [r.src, r.cur, r.prev, r.hit]), [['Facebook', 2, 1, 1], ['Google Ads', 1, 0, 1], ['Unknown', 1, 0, 0], ['DoLead', 0, 1, 0]]);
  assert.deepEqual([D.cur, D.prev, D.hit], [4, 2, 2]);
  assert.deepEqual(D.list.map(r => r.d), [iso(0), iso(2), iso(3), iso(13)]);   // this fortnight only, newest first
  assert.deepEqual(CAL.mccBySource(rows, ['Joplin'], today).src, []);
});
test('content calendar: a promotion made by hand is a name and lines, and can sit on the calendar like a bundle', () => {
  const C = CAL._mccNorm({ custom: [{ id: 'p1', name: ' Refer a neighbor ', start: '2027-03-01', who: 'Raleigh', lines: [{ label: 'Headline', text: 'Give $39, get a free month.' }, { label: 'Offer', text: '  ' }, null, { text: 'No label here.' }] },
    { id: 'p2' }, { name: 'no id' }, null], promo: { std: ['c:p1', 'c:p1', 'rodent', 'c:gone', 'nonsense'] }, names: { 'rodent:2:2': ' Winter Rodent, round 2 ', 'x': '', 'y': null } });
  assert.deepEqual(C.custom.map(x => x.id), ['p1', 'p2']);
  assert.equal(C.custom[0].name, 'Refer a neighbor'); assert.equal(C.custom[0].lines.length, 3);
  assert.deepEqual(Object.keys(C.custom[0]).sort(), ['id', 'lines', 'name']);   // no dates or audience of its own: the calendar slot gives those
  assert.deepEqual(C.promo.std.slice(0, 5), ['c:p1', 'c:p1', 'rodent', '', '']);   // a slot pointing at a promotion that no longer exists is emptied
  assert.deepEqual(CAL.mccRuns(C.promo.std).map(r => [r.id, r.from, r.to]), [['c:p1', 0, 1], ['rodent', 2, 2]]);
  assert.deepEqual(C.names, { 'rodent:2:2': 'Winter Rodent, round 2' });
  assert.equal(CAL.mccCustomText(C.custom[0], C.custom[0].name, 'Jan 1 \u2013 Feb 14', 'Standard markets'), 'Refer a neighbor (Jan 1 \u2013 Feb 14, Standard markets)\nHeadline: Give $39, get a free month.\nNo label here.');   // empty lines are left out
  assert.equal(CAL.mccCustomText(C.custom[1], '', '', ''), 'Promotion\n');
  assert.deepEqual(CAL._mccNorm(CAL.MCC_DEFAULT).custom, []); assert.deepEqual(CAL._mccNorm(CAL.MCC_DEFAULT).names, {}); assert.ok(CAL.MCC_CUSTOM_LINES.includes('Headline'));
});
test('content calendar: the promotion library writes the offer line, primary text and headline from a promotion’s fields', () => {
  const C = CAL._mccNorm(CAL.MCC_DEFAULT), f = CAL.mccDealFields(C, 'rodent:11:12', 'rodent');
  assert.equal(f.price, 39); assert.equal(f.reg, 199); assert.equal(f.reason, 'It is rodent season'); assert.equal(f.goal, 'recurring plans'); assert.equal(f.hooks.length, 3);
  assert.equal(CAL.mccDealValue(C, 'rodent', f), 448);   // pest $199 + a rodent treatment $249, the pricing sheet's one-time prices
  assert.equal(CAL.mccOfferLine(C, 'rodent', f, 'Dec 31'), 'A full pest control and rodent treatment start-up: $448 of service, $39 to start your plan. It is rodent season: your rodent treatment is included on your first visit. Offer ends Dec 31.');
  assert.equal(CAL.mccHeadLine(C, 'rodent', f), 'Pest + Rodent Start-Up: $39'); assert.equal(CAL.mccDescLine(C, 'rodent', f, 'Dec 31'), '$448 of service. Ends Dec 31.');
  const body = CAL.mccPrimaryText(C, 'rodent', f, 'Dec 31').split('\n\n');
  assert.equal(body.length, 5); assert.equal(body[0], f.hooks[0]); assert.equal(body[2], 'That is $448 of service. You start your plan for $39.'); assert.equal(body[4], 'Offer ends Dec 31. Tap Get Offer.');
  // nothing included: no reason sentence; no regular price: no value claimed
  const p = CAL.mccDealFields(C, 'x', 'pest');
  assert.equal(CAL.mccOfferLine(C, 'pest', p, ''), 'A full pest control start-up: $199 of service, $39 to start your plan.'); assert.equal(CAL.mccHeadLine(C, 'pest', p), 'Pest Control Start-Up: $39');
  const m = CAL.mccDealFields(C, 'x', 'price:mole');
  assert.equal(CAL.mccOfferLine(C, 'price:mole', m, ''), 'A full mole control start-up: $39 to start your plan.'); assert.deepEqual(m.hooks, ['', '', '']);   // Mole has no written hooks yet
  assert.equal(CAL.mccDescLine(C, 'price:mole', m, ''), ''); assert.equal(CAL.mccHeadLine(C, 'price:termite', CAL.mccDealFields(C, 'x', 'price:termite')), 'Termite Inspection Start-Up: $39');
  // what was saved for the promotion wins over what writes itself; what is being typed wins over both
  const S = CAL._mccNorm({ deals: { 'rodent:11:12': { price: 49, reg: '', reason: '', h0: 'Mice?', junk: 1 }, bad: null, empty: {} } });
  assert.deepEqual(S.deals, { 'rodent:11:12': { price: 49, reason: '', h0: 'Mice?' } });
  const g = CAL.mccDealFields(S, 'rodent:11:12', 'rodent');
  assert.equal(g.price, 49); assert.equal(g.reg, 199); assert.equal(g.reason, ''); assert.equal(g.hooks[0], 'Mice?'); assert.equal(g.dflt.h0, f.hooks[0]);
  assert.equal(CAL.mccOfferLine(S, 'rodent', g, ''), 'A full pest control and rodent treatment start-up: $448 of service, $49 to start your plan. Your rodent treatment is included on your first visit.');
  const d = CAL.mccDealFields(S, 'rodent:11:12', 'rodent', { price: '29', reg: '150', reason: 'Cold snap.' });
  assert.equal(d.price, 29); assert.equal(CAL.mccDealValue(S, 'rodent', d), 399); assert.ok(CAL.mccOfferLine(S, 'rodent', d, '').includes('Cold snap: your rodent treatment'));
  assert.equal(CAL.mccDealFields(S, 'rodent:11:12', 'rodent', { price: '' }).price, 39);   // a cleared price goes back to the calendar's
  // the promotion's own prices reach the lines the calendar already wrote
  assert.ok(CAL.mccAdCopy(CAL.mccDealCal(S, 'rodent', d), 'rodent', '', 'X').find(l => l.k === 'head').text.startsWith('$29 '));
  // a bundled monthly rate keeps its own sentence
  const b = CAL.mccDealFields(C, 'x', 'bundle:pest:rodent');
  assert.equal(CAL.mccOfferLine(C, 'bundle:pest:rodent', b, ''), CAL.mccAdCopy(C, 'bundle:pest:rodent', '', '').find(l => l.k === 'offer').text); assert.equal(CAL.mccDealValue(C, 'bundle:pest:rodent', b), 0);
  // where a promotion sits in time
  const st = (d, now, yd, nx) => CAL.mccDealState(d, now, yd, nx)[0];
  assert.equal(st({ from: 11, to: 12 }, 12, 0, Infinity), 'Live now'); assert.equal(st({ from: 0, to: 1 }, 12, 0, Infinity), 'Ended'); assert.equal(st({ from: 5, to: 10 }, 2, 0, 5), 'Up next');
  assert.equal(st({ from: 11, to: 12 }, 2, 0, 5), 'Scheduled'); assert.equal(st({ from: 0, to: 1 }, -1, 1, 0), 'Scheduled'); assert.equal(st({ from: 0, to: 1 }, -1, -1, 0), 'Ended');
  assert.equal(st({ loose: true }, 3, 0, 5), 'Not scheduled'); assert.equal(st({ adhoc: true }, 3, 0, 5), 'Launch now');
});
test('content calendar: the add-ons on a booking are the ticket-item lines on its sale', () => {
  assert.deepEqual(CAL.mccSaleAddons({ commission_split: [{ kind: 'base', name: 'Pest 4' }, { kind: 'addon', name: 'Rodent' }, { kind: 'fee', name: 'Service fee' }, { kind: 'addon', name: ' Mosquito ' }, { kind: 'addon', name: 'Rodent' }, { kind: 'addon', name: '' }, null], addon_names: 'ignored' }), ['Rodent', 'Mosquito']);
  assert.deepEqual(CAL.mccSaleAddons({ addon_names: 'Rodent + Carpenter Bee' }), ['Rodent', 'Carpenter Bee']);   // not split yet
  assert.deepEqual(CAL.mccSaleAddons({ commission_split: [{ kind: 'base', name: 'Pest 4' }] }), []);
  assert.deepEqual(CAL.mccSaleAddons(null), []);
});

// ── Live competitions on the Office Staff dashboard (Dec 10 2026) ──
test('a competition is live from its start to its end, and a day-by-day one names today\'s target', () => {
  const src = read('competitions/competitions.js');
  const live = new Function(between(src, 'const OFFICE_BINGO', 'function officeCompsCalendar()') + between(src, 'function officeCompsLive(', 'function officeCompsLiveCard()') + ';return officeCompsLive;')();
  const names = (d) => live(['is', 'loy'], d).map(x => x.dept + ':' + x.c.k + ' ' + x.at);
  // 10 Days of RIDDMAS 2026: Monday Dec 7 through Friday Dec 18
  assert.deepEqual(names(new Date(2026, 11, 6)), []);
  assert.deepEqual(names(new Date(2026, 11, 7)), ['is:riddmas Day 1 of 10', 'loy:riddmas Day 1 of 10']);
  const thu = live(['is'], new Date(2026, 11, 10, 15, 30))[0];
  assert.equal(thu.at, 'Day 4 of 10'); assert.equal(thu.line, '1 new sale > $1,000 ACV · 25,000 RC'); assert.equal(thu.end.getDate(), 18);
  assert.equal(live(['loy'], new Date(2026, 11, 10))[0].line, '1 upsell / new sale · 25,000 RC');
  const sat = live(['is'], new Date(2026, 11, 12))[0]; assert.equal(sat.at, '5 of 10 days done'); assert.equal(sat.line, '');   // a weekend has no target
  assert.equal(live(['is'], new Date(2026, 11, 18))[0].at, 'Day 10 of 10'); assert.deepEqual(names(new Date(2026, 11, 19)), []);
  // weeks and months: RIDDTOPIA is two weeks from the first Monday of January; RIDDMANIA runs a month apart by department
  assert.deepEqual(names(new Date(2027, 0, 12)), ['is:riddtopia Week 2 of 2', 'loy:riddtopia Week 2 of 2']);
  assert.deepEqual(names(new Date(2027, 6, 20)), ['is:riddmania Month 2 of 2', 'loy:riddmania Month 1 of 2']);
});
