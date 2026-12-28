// Scorecards: Indicators replace Accuracy for Inside Sales from January 2027 (per Isaac, Dec 9 2026).
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'indicators', 'indicators.js'), 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, 'marker: ' + a); return s.slice(i, j); };
const make = (pool, extra) => new Function('POOL', 'X', 'const state = Object.assign({ allSales: [], sources: [] }, X.state || {});'
  + 'function dashboardSales(){return POOL} function warRoomCrmSales(){return X.notLoaded ? [] : POOL.filter(s => s._crm)} function saleHasAppt(s){return s.appt !== false}'
  + 'function metricIsRenewal(s){return !!s.ren} function avgInitialEligible(s){return !(s._crm ? s._crmRenewal : s.ren)}'
  + 'function meanInitial(l){const x=l.filter(avgInitialEligible);return x.length?x.reduce((t,s)=>t+s.initial_amount,0)/x.length:0}'
  + 'function myBucketOf(s){return s._crmRenewal?null:s.contract_months>=18?"multi":s.contract_months===12?"twelve":null}'
  + between(src, 'const SCORECARD_INDICATORS_FROM', 'function computeScorecardScore')
  + ';return { scorecardTplFor, scorecardIndicatorScore, scorecardIndicatorStats, scorecardIndicators, scorecardAuditBlend, scorecardAuditRowScore, scorecardUsesIndicators, SCORECARD_INDICATORS_FROM };')(pool || [], extra || {});
const IS = { name: 'Inside Sales', metrics: [{ id: 'close_pct', label: 'Close %', weight: 0.35, source: 'manual' }, { id: 'audit', label: 'Call Audits', weight: 0.30, source: 'manual' },
  { id: 'accuracy', label: 'Accuracy', weight: 0.20, source: 'manual' }, { id: 'attendance', label: 'Attendance Score', weight: 0.15, source: 'attendance' }] };
const LOY = { name: 'Loyalty', metrics: IS.metrics.map(m => m.id === 'close_pct' ? { ...m, id: 'save_pct', label: 'Save %' } : m) };

test('template: months before December 2026 are untouched; Loyalty folds Accuracy into Call Audits; Inside Sales gets Indicators at 35 / 30 / 25 / 10', () => {
  const M = make();
  assert.equal(M.SCORECARD_INDICATORS_FROM, '2026-12');   // December 2026's scorecard, reviewed in January 2027, is the first on the new template
  assert.strictEqual(M.scorecardTplFor(IS, '2026-11'), IS); assert.strictEqual(M.scorecardTplFor(IS, '2026-10'), IS); assert.notStrictEqual(M.scorecardTplFor(IS, '2026-12'), IS); assert.strictEqual(M.scorecardTplFor(LOY, '2026-11'), LOY);
  // Loyalty from December 2026 (per Isaac, Dec 17 2026): Accuracy folded into Call Audits; Indicators take its place at the Inside Sales weights (not calculated until Loyalty has benchmarks)
  const lt = M.scorecardTplFor(LOY, '2027-03'); assert.deepEqual(lt.metrics.map(m => [m.id, Math.round(m.weight * 100)]), [['save_pct', 35], ['audit', 30], ['indicators', 25], ['attendance', 10]]); assert.equal(LOY.metrics.length, 4);
  const t = M.scorecardTplFor(IS, '2027-01');
  assert.deepEqual(t.metrics.map(m => [m.id, m.weight]), [['close_pct', 0.35], ['audit', 0.30], ['indicators', 0.25], ['attendance', 0.10]]);
  assert.equal(t.metrics[2].source, 'indicators'); assert.equal(Math.round(t.metrics.reduce((a, m) => a + m.weight, 0) * 100), 100);
  assert.equal(IS.metrics[2].id, 'accuracy');   // the saved template itself is not changed
  assert.strictEqual(M.scorecardTplFor(t, '2027-02'), t);
});
test('indicator scores: green 100, red line 75, straight line between and below; 100%-only ones are red short of 100', () => {
  const M = make(), by = (st) => Object.fromEntries(M.scorecardIndicatorScore(st).items.map(x => [x.key, x]));
  const g = by({ avgInitial: 100, avgMonthly: 75, acv: 700, multiPct: 60, recMix: 95, signedPct: 100, autoPayPct: 100 });
  for (const k of Object.keys(g)) { assert.equal(g[k].tone, 'green', k); assert.equal(g[k].score, 100, k); }
  const y = by({ avgInitial: 90, avgMonthly: 60, acv: 650, multiPct: 55, recMix: 90, signedPct: 98, autoPayPct: 80 });
  assert.equal(y.avgInitial.tone, 'yellow'); assert.equal(y.avgInitial.score, 87.5); assert.equal(y.avgMonthly.tone, 'yellow'); assert.equal(y.avgMonthly.score, 75);
  assert.equal(y.acv.score, 87.5); assert.equal(y.multiPct.score, 87.5);
  assert.equal(y.recMix.tone, 'yellow');   // the board's Rec mix is green only ABOVE 90
  assert.equal(y.signedPct.tone, 'red'); assert.equal(y.signedPct.score, 73.5); assert.equal(y.autoPayPct.tone, 'red'); assert.equal(y.autoPayPct.score, 60);
  const r = by({ avgInitial: 40, acv: 599 });
  assert.equal(r.avgInitial.tone, 'red'); assert.equal(r.avgInitial.score, 37.5); assert.equal(r.acv.tone, 'red');
  assert.equal(r.multiPct.score, null); assert.equal(r.multiPct.tone, '');
  // the Indicators score is the average of the ones with data; nothing to score is null, never 0
  assert.equal(M.scorecardIndicatorScore({ avgInitial: 100, acv: 650 }).score, 93.8); assert.equal(M.scorecardIndicatorScore(null).score, null);
});
test('a rep month, by the TV board rules', () => {
  const crm = (o) => Object.assign({ _crm: true, rep_id: 'a', audit_status: 'serviced', created_at: '2027-01-10T12:00:00', sold_date: '2027-01-10', contract_months: 12, initial_amount: 100, monthly_amount: 60, revenue_amount: 760, _crmAutoPay: true, _crmService: 'Pest', crm_contract_state: 'signed' }, o);
  const pool = [crm({}), crm({ contract_months: 24, initial_amount: 60, monthly_amount: 80, revenue_amount: 940, _crmAutoPay: false }),
    crm({ contract_months: 1, initial_amount: 200, monthly_amount: 0, revenue_amount: 200, crm_contract_state: 'none' }),   // one-time
    crm({ _crmRenewal: true, initial_amount: 0, monthly_amount: 50, revenue_amount: 600 }),                              // renewal
    crm({ sale_kind: 'upsell', revenue_amount: 5000 }), crm({ audit_status: 'cancelled' }), crm({ appt: false }), crm({ rep_id: 'b' }), crm({ created_at: '2026-12-31T12:00:00' })];
  const M = make(pool), s = M.scorecardIndicatorStats('a', '2027-01');
  assert.equal(s.n, 3);                       // new sales only: the renewal is counted on its own
  assert.equal(s.avgInitial, 120);            // 100, 60, 200: new sales, one-time in, renewal out
  assert.equal(s.avgMonthly, 70);             // the two new plans, renewal out
  assert.equal(s.acv, 850);                   // the two new plans
  assert.equal(s.multiPct, 50); assert.equal(Math.round(s.recMix * 10) / 10, 66.7);
  assert.equal(Math.round(s.signedPct * 10) / 10, 66.7); assert.equal(Math.round(s.autoPayPct * 10) / 10, 66.7);   // new sales, one-time in, renewal out
  assert.deepEqual([s.renewal.n, s.renewal.revenue, s.renewal.acv, s.renewal.avgMonthly, s.renewal.signedPct, s.renewal.autoPayPct], [1, 600, 600, 50, 100, 100]);   // renewals: their own numbers
  const I = M.scorecardIndicators('a', '2027-01'); assert.ok(I.loaded && I.score > 0 && I.score < 100);
  assert.equal(M.scorecardIndicators('a', '2026-11'), null);                       // not an Indicators month
  assert.equal(M.scorecardIndicators('nobody', '2027-01').score, null);            // no sales: nothing to score
  const N = make(pool, { notLoaded: true }).scorecardIndicators('a', '2027-01'); assert.equal(N.loaded, false); assert.equal(N.score, null);   // never scored from half the data
});
test('Call Audits in an Indicators month: the call audit and the accuracy check together, each audit 80 / 20, N/A accuracy = the call alone', () => {
  const M = make();
  assert.equal(M.scorecardAuditBlend(90, 100), 92); assert.equal(M.scorecardAuditBlend(90, null), 90); assert.equal(M.scorecardAuditBlend(null, 80), 80); assert.equal(M.scorecardAuditBlend(null, null), null);
  // Per audit (Dec 17 2026): 80% call + 20% accuracy; no account (accuracy N/A) = the call score alone, never a free 100.
  const R = M.scorecardAuditRowScore;
  assert.equal(R({ call_score: 90, accuracy_score: 100 }), 92); assert.equal(R({ call_score: 90, accuracy_score: null }), 90); assert.equal(R({ call_score: 80 }), 80);
  assert.ok(Math.abs(R({ call_score: 0, accuracy_score: 100 }) - 20) < 1e-9); assert.equal(R({ call_score: null, accuracy_score: 100 }), null); assert.equal(R(null), null);
});

// Loyalty Indicators (per Isaac, Dec 17 2026): in / out of contract save %, Save %, 90-day retention, from the stored RevHawk numbers.
test('Loyalty indicators: scored by the Inside Sales rule against Isaac\'s bands; retention reads the save month three months back', () => {
  const store = { months: {}, days: { '2027-01-05': { 'dylan kozian': { name: 'Dylan Kozian', si: 7, so: 3, ci: 3, co: 6 } }, '2027-01-20': { 'dylan kozian': { name: 'Dylan Kozian', si: 7, so: 1, ci: 3, co: 0 } } },
    retention: { '2026-10': { 'dylan kozian': { name: 'Dylan Kozian', saved: 200, kept: 150 } } } };
  const M = new Function('S', 'const state = { allProfiles: [{ id: "p1", full_name: "Dylan Kozian" }] };'
    + 'function _saveRatesStore(){return S} function _crMatchKey(map, o, name){const k=String(name).toLowerCase();return map[k]?k:null}'
    + 'function scorecardRevhawkSaveRate(){return { pct: 62.5, saves: 25, cancels: 15 }}'
    + between(src, 'function scorecardIndicatorTone', 'const _scIndCache') + between(src, 'const SCORECARD_LOYALTY_INDICATOR_BANDS', 'function scorecardUsesIndicators')
    + ';return { scorecardLoyaltyStats, scorecardIndicatorScore, SCORECARD_LOYALTY_INDICATOR_BANDS };')(store);
  const st = M.scorecardLoyaltyStats('p1', '2027-01');
  assert.equal(st.inSave, 70);        // 14 saves, 6 cancels in contract
  assert.equal(st.outSave, 4 / 10 * 100);   // 4 saves, 6 cancels out of contract
  assert.equal(st.savePct, 62.5); assert.equal(st.ret90, 75); assert.equal(st.ret90Cohort, '2026-10');
  const sc = M.scorecardIndicatorScore(st, M.SCORECARD_LOYALTY_INDICATOR_BANDS), by = Object.fromEntries(sc.items.map(x => [x.key, x]));
  assert.equal(by.inSave.tone, 'green'); assert.equal(by.inSave.score, 100); assert.equal(by.outSave.tone, 'green');
  assert.equal(by.savePct.tone, 'green'); assert.equal(by.ret90.tone, 'yellow'); assert.equal(by.ret90.score, 87.5);   // 75 is halfway between red 70 and green 80
  const lo = M.scorecardIndicatorScore({ inSave: 55, outSave: 25, savePct: 45, ret90: 65 }, M.SCORECARD_LOYALTY_INDICATOR_BANDS);
  assert.ok(lo.items.every(x => x.tone === 'red'));
  assert.equal(M.scorecardLoyaltyStats('p1', '2027-02').ret90, null);   // no cohort stored for November: not scored, never 0
});
