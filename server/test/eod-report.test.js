// The end-of-day rep report (per Isaac, Nov 18) pinned with a small fixture. Run: npm test --workspace server
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRepEod, renderEodBlocks, renderTeamBlocks, eodWindows, workDays, isWorkDay, goalFor, saleIso, indicatorStats, indicatorTone, INDICATOR_BANDS, signedRowsFor, buildLoyaltyEod, renderLoyaltyBlocks, saveRateTone } from '../services/slack/functions/eodReport.js';

// Wed Nov 18 2026, 6:05pm Mountain (01:05Z Nov 19).
const now = new Date('2026-11-19T01:05:00Z');
const prof = { id: 'p1', full_name: 'Drew Sauer', role: 'rep_office', fieldroutes_employee_id: '18330', annual_revenue_goal: 700000, year_goals: {} };
const roster = { employee_id: '18330', employee_ids: '18330,18335,18331' };
const sale = (o) => Object.assign({ rep: 'Drew Sauer', repId: '18335', repType: 'Office Staff', dateSold: '11/18/26 10:00', contract: 12, contractValue: 631.57, subscription: 'Pest 4', source: 'Facebook' }, o);
const rawSales = [
  sale({}),
  sale({ contract: 18, contractValue: 851.57, repId: '18331' }),
  sale({ dateSold: '11/16/26', contract: 24, contractValue: 771.57, subscription: 'Sentricon - Retreat' }),   // Sentricon: out of MY%
  sale({ dateSold: '11/17/26', contract: 12, contractValue: 406.44, source: 'Renewal - Outbound' }),         // renewal: out of ACV + MY%
  sale({ dateSold: '11/03/26', contract: 0, contractValue: 303.87, subscription: 'One Time Service' }),     // one-time: out of ACV
  sale({ dateSold: '11/18/26', repId: '99999', rep: 'Someone Else' }),                                      // not Drew
  sale({ dateSold: '11/18/26', repId: '', rep: 'Sauer, Drew' }),                                            // no id → name match
];
const closeTv = { pulled_at: '2026-11-18T23:17:00Z', windows: { this_month: { reps: { 'drew sauer': { rate: 0.45, sold: 47, qualified: 105 } } }, today: { reps: { 'drew sauer': { rate: 0.5, sold: 2, qualified: 4 } } } } };

test('windows run on the Mountain calendar, Sunday-start weeks', () => {
  const W = eodWindows(now);
  assert.equal(W.today.start, '2026-11-18');
  assert.equal(W.week.start, '2026-11-15');
  assert.equal(W.month.start, '2026-11-01');
  assert.equal(W.year.start, '2026-01-01');
  assert.equal(saleIso({ dateSold: '11/18/26 10:00' }), '2026-11-18');
});

test('work days: Mon–Fri, company holidays off (Thanksgiving + Black Friday 2026)', () => {
  assert.equal(isWorkDay('2026-11-26'), false);
  assert.equal(isWorkDay('2026-11-27'), false);
  assert.equal(isWorkDay('2026-11-21'), false);   // Saturday
  assert.equal(workDays('2026-11-16', '2026-11-20'), 5);
  assert.equal(workDays('2026-11-23', '2026-11-29'), 3);
});

test('goal share = annual ÷ work days in the selling window × work days in range', () => {
  const g = goalFor(prof, { start: '2026-11-16', end: '2026-11-20' }, '2026-11-18');
  const total = workDays('2026-01-01', '2026-12-31');
  assert.ok(Math.abs(g.goal - 700000 * 5 / total) < 0.01);
  assert.equal(g.done, 2); assert.equal(g.left, 3);
  assert.equal(goalFor({ annual_revenue_goal: 0 }, { start: '2026-11-16', end: '2026-11-20' }, '2026-11-18'), null);
});

test('rep metrics: branch ids + name fallback, ACV and MY% exclusions, pace and close rate', () => {
  const m = buildRepEod({ prof, rosterRow: roster, rawSales, closeTv, renewalSources: new Set(['Renewal - Outbound']), now, cfg: {} });
  const T = m.windows.today, M = m.windows.month;
  assert.equal(T.subs, 3);                                   // two by branch id + one by name; "Someone Else" out
  assert.ok(Math.abs(T.revenue - (631.57 * 2 + 851.57)) < 0.01);
  assert.equal(M.subs, 7 - 1);
  assert.equal(M.renewals, 1);
  assert.equal(M.acv_n, 4);                                  // renewal + one-time out
  assert.equal(M.my_n, 3);                                   // Sentricon + renewal out; the one-time is neither 12 nor 18+
  assert.equal(M.multi, 1);
  assert.equal(Math.round(M.my), 33);
  assert.equal(M.pace.left, workDays('2026-11-18', '2026-11-30'));   // days still to come in the month, not just to date
  assert.ok(['ahead', 'behind'].includes(T.pace.status));
  assert.ok(T.pace.goal > 0);
  assert.equal(M.close.sold, 47);
  assert.equal(T.close.sold, 2);
  assert.equal(m.close_stale, null);
});

test('daily indicators: the seven scorecard indicators, renewals / one-time / Sentricon rules, signed from the sales table', () => {
  const signedRows = [{ day: '2026-11-18', signed: true }, { day: '2026-11-18', signed: false }, { day: '2026-11-03', signed: true }];
  const m = buildRepEod({ prof, rosterRow: roster, rawSales, closeTv, renewalSources: new Set(['Renewal - Outbound']), now, cfg: {}, signedRows });
  const T = m.windows.today.ind, M = m.windows.month.ind;
  assert.equal(T.n, 3);                                      // today: 2 by branch id + 1 by name, all new
  assert.equal(M.n, 5);                                      // month: renewal out
  assert.ok(Math.abs(T.acv - (631.57 * 2 + 851.57) / 3) < 0.01);
  assert.equal(T.signedPct, 50);                             // 1 of 2 known today
  assert.equal(M.signedPct, (2 / 3) * 100);
  assert.equal(Math.round(M.recMix), 80);                    // 4 recurring of 5 new (the one-time is out of subs)
  assert.ok(Math.abs(T.multiPct - 100 / 3) < 0.001);   // 1 multi of 3 (12, 18, 12)
  assert.equal(indicatorStats([], null, []).acv, null);
});

test('indicator tone follows the scorecard bands (strict Rec mix, 100/100 lines)', () => {
  const B = (k) => INDICATOR_BANDS.find(b => b.key === k);
  assert.equal(indicatorTone(B('acv'), 700), 'green');
  assert.equal(indicatorTone(B('acv'), 650), 'yellow');
  assert.equal(indicatorTone(B('acv'), 599), 'red');
  assert.equal(indicatorTone(B('recMix'), 90), 'yellow');    // strict: must be above 90
  assert.equal(indicatorTone(B('recMix'), 91), 'green');
  assert.equal(indicatorTone(B('signedPct'), 100), 'green');
  assert.equal(indicatorTone(B('signedPct'), 99), 'red');
  assert.equal(indicatorTone(B('acv'), null), null);
});

test('signedRowsFor keeps new sales only and renders blocks', () => {
  const srcs = new Map([[1, 'Facebook'], [2, 'Renewal - Outbound'], [3, '6 Brothers']]);
  const rows = [
    { rep_id: 'p1', sold_date: '2026-11-18', crm_contract_state: 'signed', source_id: 1 },
    { rep_id: 'p1', sold_date: '2026-11-18', crm_contract_state: 'none', source_id: 1 },
    { rep_id: 'p1', sold_date: '2026-11-18', crm_contract_state: 'signed', source_id: 2 },   // renewal
    { rep_id: 'p1', sold_date: '2026-11-18', crm_contract_state: 'signed', source_id: 3 },   // 6 Brothers
    { rep_id: 'p1', sold_date: '2026-11-18', crm_contract_state: 'signed', source_id: 1, audit_status: 'cancelled' },
    { rep_id: 'p1', sold_date: '2026-11-18', crm_contract_state: 'signed', source_id: 1, sale_kind: 'upsell' },
    { rep_id: 'p2', sold_date: '2026-11-18', crm_contract_state: 'signed', source_id: 1 },
    { rep_id: 'p1', sold_date: '2026-11-18', crm_contract_state: null, source_id: 1 },
  ];
  assert.equal(signedRowsFor(rows, 'p1', srcs, new Set(['Renewal - Outbound'])).length, 2);
  const m = buildRepEod({ prof, rosterRow: roster, rawSales, closeTv, renewalSources: null, now, cfg: {}, signedRows: [] });
  const all = JSON.stringify(renderEodBlocks(m).blocks);
  for (const l of ['Avg initial', 'Avg recurring', 'ACV', 'Multi-year %', 'Rec mix', 'Signed agreement', 'Auto Pay %']) assert.ok(all.includes(l), l);
  assert.ok(!/Close rate|target \$/.test(all));
  assert.ok(/Drew Sauer/.test(JSON.stringify(renderTeamBlocks([m], '2026-11-18').blocks)));
});

test('loyalty DM: save rate zones, today and month sums from the save job rows', () => {
  const lp = { full_name: 'Jason Borup', role: 'rep_loyalty' };
  const saveRates = { pulled_at: '2026-11-18T23:00:00Z', months: { '2026-11': { reps: { 'jason borup': { saves: 40, cancels: 30, rate: 0.5714 } } } },
    days: { '2026-11-18': { 'jason borup': { si: 2, so: 1, ai: 300, ao: 120.5, ci: 1, co: 0 } }, '2026-11-17': { 'jason borup': { si: 4, so: 0, ai: 500, ao: 0, ci: 2, co: 1 } }, '2026-10-30': { 'jason borup': { si: 9, so: 9, ai: 1, ao: 1, ci: 9, co: 9 } } } };
  const m = buildLoyaltyEod({ prof: lp, saveRates, now });
  assert.equal(m.today.saves, 3); assert.equal(m.today.arr, 420.5); assert.equal(m.today.cancels, 1);
  assert.equal(m.month.saves, 7); assert.equal(m.month.cancels, 4);   // October row is out of the month
  assert.ok(Math.abs(m.month.rate - 57.14) < 0.01);
  assert.equal(saveRateTone(39.9), 'red'); assert.equal(saveRateTone(40), 'yellow'); assert.equal(saveRateTone(50), 'green'); assert.equal(saveRateTone(60), 'green'); assert.equal(saveRateTone(60.1), 'platinum');
  const all = JSON.stringify(renderLoyaltyBlocks(m).blocks);
  for (const l of ['Save rate', 'Saves', 'Saved ARR', 'Cancels']) assert.ok(all.includes(l), l);
  assert.ok(!/Avg initial|Multi-year/.test(all));
  assert.ok(/Loyalty/.test(JSON.stringify(renderTeamBlocks([], '2026-11-18', [m]).blocks)));
  assert.ok(/No saves or cancels matched/.test(JSON.stringify(renderLoyaltyBlocks(buildLoyaltyEod({ prof: { full_name: 'Nobody' }, saveRates, now })).blocks)));
});
