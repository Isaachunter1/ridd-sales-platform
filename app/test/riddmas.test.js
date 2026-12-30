// RIDDMAS, Inside Sales: who hit each day (per Isaac, Dec 9 2026).
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'competitions', 'competitions.js'), 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, 'marker: ' + a); return s.slice(i, j); };
const P = new Function(between(src, 'function compPortalSaleKeys', 'function officeCompSales(') + ';return compPortalSaleKeys;')();
const R = new Function(between(src, 'const OFFICE_COMP_TRAIL_DAYS', 'function officeCompFirstMonday') + between(src, 'const RIDDMAS_IS_TARGETS', '// The live numbers for the page.')
  + between(src, 'const OFFICE_BINGO', 'const OFFICE_COMP_TRAIL_DAYS') + ';return { riddmasDays, riddmasDayLocked, riddmasOwed, riddmasScore, RIDDMAS_IS_TARGETS, OFFICE_COMPS, riddmasBuildTarget, riddmasDayDefaults, riddmasValue, riddmasLoyDefaults, riddmasLoyValue, riddmasLoyMet, riddmasLoyScore, riddtopiaTierDefaults, riddtopiaTiers, riddtopiaClimb, riddtopiaPrizeLines, riddtopiaGoalTiers, riddtopiaPctDefaults, officeCompExpectedRevenue };')();
const DAYS = R.riddmasDays(new Date(2026, 11, 7)), rc = (n) => n <= 5 ? 25000 : 50000;
const sale = (o) => Object.assign({ rep: 'a', day: DAYS[0], svc: 'Pest Control', months: 12, rev: 700, init: 99, ren: false, ots: false, pest: true, combo: false, serviced: true, addon: false }, o);
const run = (rows, today) => R.riddmasScore(rows, ['a'], DAYS, today || '2026-12-31', rc)[0];

test('the ten days are two Monday-to-Friday weeks; the card says Day 5 is the pest or rodent + mosquito plan', () => {
  assert.deepEqual(DAYS, ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
  const is = R.OFFICE_COMPS.find(c => c.k === 'riddmas').rules.is;
  assert.equal(is.length, 10); assert.equal(is[4], 'Day 5 · Sell a Pest or Rodent + Mosquito plan · 25,000 RC'); assert.equal(R.RIDDMAS_IS_TARGETS.length, 10);
});
test('a day is hit once its accounts are serviced, pending while they are only sold, and pays that day\'s RIDDCOIN', () => {
  const five = (n, o) => Array.from({ length: n }, () => sale(o));
  let r = run(five(5, {})); assert.equal(r.cells[0].st, 'hit'); assert.equal(r.rc, 25000); assert.equal(r.hits, 1);
  r = run([...five(4, {}), sale({ serviced: false })], DAYS[4]); assert.equal(r.cells[0].st, 'pending'); assert.equal(r.rc, 0); assert.equal(r.rcPending, 25000); assert.equal(r.cells[0].v, 5); assert.equal(r.cells[0].vS, 4);
  r = run(five(4, {})); assert.equal(r.cells[0].st, 'miss');
  r = run(five(4, {}), DAYS[0]); assert.equal(r.cells[0].st, 'open'); assert.equal(r.cells[1].st, 'future');   // today is still open; tomorrow has not happened
  r = run([...five(4, {}), sale({ addon: true })]); assert.equal(r.cells[0].st, 'hit');                          // an upsell (add-on ticket) is a sale (per Isaac, Dec 9)
  r = run([sale({ addon: true, svc: 'Mosquito' })], DAYS[0]); assert.equal(r.cells[0].v, 1);
});
test('each day reads its own target', () => {
  const on = (i, rows) => run(rows.map(o => sale(Object.assign({ day: DAYS[i] }, o)))).cells[i].st;
  assert.equal(on(1, [{ svc: 'Sentricon - Install' }]), 'hit'); assert.equal(on(1, [{ svc: 'Pest Control' }]), 'miss');
  assert.equal(on(2, [{ months: 24 }, { months: 18 }]), 'hit'); assert.equal(on(2, [{ months: 24 }, { months: 12 }]), 'miss');
  assert.equal(on(3, [{ rev: 1001 }]), 'hit'); assert.equal(on(3, [{ rev: 1000 }]), 'miss'); assert.equal(on(3, [{ rev: 1500, ren: true }]), 'miss');   // a NEW sale
  assert.equal(on(4, [{ combo: true }]), 'hit'); assert.equal(on(4, [{ combo: false }]), 'miss');
  assert.equal(on(5, [{ addon: true }, { addon: true }]), 'hit'); assert.equal(on(5, [{ addon: true }, { svc: 'RIDD Package 6' }]), 'miss');   // Day 6 is 2 add-ons (per Isaac, Dec 10 2026; it was Sell a RIDD Package)
  assert.equal(on(6, [{ rev: 851 }, { rev: 900, ren: true }]), 'hit'); assert.equal(on(6, [{ rev: 851 }, { rev: 850 }]), 'miss');
  assert.equal(on(7, [{ init: 180 }]), 'hit'); assert.equal(on(7, [{ init: 179 }]), 'miss'); assert.equal(on(7, [{ init: 400, pest: false }]), 'miss');
  assert.equal(on(9, [{ rev: 3000 }, { rev: 600, ren: true }, { rev: 400, addon: true }]), 'hit'); assert.equal(on(9, [{ rev: 3999 }]), 'miss');           // total revenue: renewals and add-ons in
  const all = run(DAYS.flatMap((d, i) => i === 0 || i === 8 ? Array.from({ length: 5 }, () => sale({ day: d, svc: 'RIDD Package Sentricon', months: 24, rev: 1200, init: 200, combo: true })) : [sale({ day: d, svc: 'RIDD Package Sentricon', months: 24, rev: 4000, init: 200, combo: true }), sale({ day: d, months: 24, rev: 900 }), ...(i === 5 ? [sale({ day: d, addon: true }), sale({ day: d, addon: true })] : [])]));
  assert.equal(all.hits, 10); assert.equal(all.rc, 375000);   // 5 × 25,000 + 5 × 50,000 = the $375 a rep on the card
});
test('an add-on bought through the PestBooker portal is not the rep\'s upsell', () => {
  const sys = (n) => /pest booker|fr-system/i.test(n), iso = (v) => { const m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(v); return m ? m[3] + '-' + m[1] + '-' + m[2] : ''; };
  const keys = P([{ rep: 'Booker, Pest', customerId: 161462, dateSold: '12/07/2026 05:58:04' }, { rep: 'Hernandez, Sean', customerId: 161462, dateSold: '06/24/2026 09:41:23' }, { rep: 'Hernandez, Sean', customerId: 5, dateSold: '12/07/2026 10:00:00' }], sys, iso);
  assert.ok(keys.has('161462|2026-12-07') && keys.has('161462|2026-12-08') && keys.has('161462|2026-12-06'));   // the portal sale, a day either side
  assert.ok(!keys.has('161462|2026-06-24') && !keys.has('5|2026-12-07'));                                        // a rep's own sales mark nothing
});

test('a day edited in Settings: renewals in or out is per day, and the defaults read as the card always did', () => {
  const ren = sale({ ren: true, rev: 1200 }), nw = sale({ rev: 1200 }), all = [ren, nw];
  const B = R.riddmasBuildTarget, V = R.riddmasValue;
  assert.equal(V(B({ kind: 'sales', need: 2, renewals: true }), all), 2); assert.equal(V(B({ kind: 'sales', need: 2, renewals: false }), all), 1);
  assert.equal(V(B({ kind: 'sales', need: 1, over: 1500 }), all), 0); assert.equal(V(B({ kind: 'revenue', need: 2000, renewals: false }), all), 1200); assert.equal(V(B({ kind: 'revenue', need: 2000 }), all), 2400);
  assert.equal(V(B({ kind: 'service', match: 'ridd package', need: 1 }), [sale({ svc: 'RIDD  Package 4' }), sale({})]), 1); assert.equal(V(B({ kind: 'multiyear', months: 24, need: 1 }), [sale({ months: 18 }), sale({ months: 24 })]), 1);
  const D = R.riddmasDayDefaults(); assert.equal(D.length, 10); assert.deepEqual(D.map(d => d.rc), [25000, 25000, 25000, 25000, 25000, 50000, 50000, 50000, 50000, 50000]);
  assert.equal(D[3].renewals, false); assert.equal(R.RIDDMAS_IS_TARGETS[9].money, true); assert.equal(R.RIDDMAS_IS_TARGETS[0].need, 5);
});
test('Loyalty days: save % is saves over saves + cancels, out-of-contract on its own, renewals by source, strict where the card says more than', () => {
  const D = R.riddmasLoyDefaults(), V = R.riddmasLoyValue, rec = { si: 27, so: 1, ai: 22157.92, ao: 646.44, ci: 10, co: 9 };
  assert.equal(D.length, 10); assert.equal(D[3].label, '1 upsell / new sale');
  assert.equal(Math.round(V(D[0], rec).v * 10) / 10, 59.6);            // 28 / 47: not over 60
  assert.equal(R.riddmasLoyMet(D[0], V(D[0], rec).v), false); assert.equal(R.riddmasLoyMet(D[0], 60), false); assert.equal(R.riddmasLoyMet(D[0], 60.1), true);   // "> 60%" is more than
  assert.equal(V(D[1], rec).v, 27); assert.equal(R.riddmasLoyMet(D[1], 6), true);                                  // counts are at least
  assert.equal(V(D[5], rec).v, 10); assert.equal(V(D[5], { si: 0, so: 0, ai: 0, ao: 0, ci: 0, co: 0 }).v, null);   // 1 / 10; nothing to divide is no rate, never 0
  assert.equal(Math.round(V(D[6], rec).v), 22804); assert.equal(V(D[8], rec).v, 1);
  const s = (o) => Object.assign({ rep: 'a', day: DAYS[2], src: 'Renewal - Outbound', ren: true, addon: false, rev: 900, serviced: false }, o);
  const sales = [s({}), s({}), s({ src: 'Renewal - Loyalty' }), s({ ren: false, src: 'Facebook', rev: 700 }), s({ ren: false, addon: true, src: '', rev: 240 })];
  assert.equal(V(D[4], null, sales).v, 2); assert.equal(V(D[2], null, sales).v, 1); assert.equal(V(D[7], null, sales).v, 1800);
  assert.deepEqual(V(D[3], null, sales), { v: 2, vS: 1 });             // the add-on counts now, the new sale once serviced
  const by = { [DAYS[0]]: { a: rec } }, sb = new Map([['a|' + DAYS[2], sales]]);
  const row = R.riddmasLoyScore(D, ['a'], DAYS, DAYS[3], by, sb)[0];
  assert.deepEqual(row.cells.slice(0, 5).map(c => c.st), ['miss', 'miss', 'hit', 'open', 'future']); assert.equal(row.rc, 25000);
  assert.deepEqual(R.riddmasLoyScore(D, ['a'], DAYS, DAYS[3], null, sb)[0].cells.slice(0, 3).map(c => c.st), ['nodata', 'nodata', 'hit']);   // no save job yet: save days wait, they are not misses
});
test('RIDDTOPIA team unlock: every tier reached pays, on top of the ones under it; all five add up to the old $300 cap', () => {
  const D = R.riddtopiaTierDefaults();
  for (const k of ['is', 'loy']) { assert.equal(D[k].length, 5); assert.equal(D[k].reduce((n, t) => n + t.rc, 0), 300000); assert.deepEqual(D[k].map(t => t.need), D[k].map(t => t.need).slice().sort((a, b) => a - b)); }
  // Inside Sales is a team close rate ladder (per Isaac, Dec 15 2026): 46 / 48 / 50 / 52 / 54%.
  const T = R.riddtopiaTiers('is'), c = R.riddtopiaClimb(T, 50.4);
  assert.deepEqual(T.map(t => t.need), [46, 48, 50, 52, 54]);
  assert.deepEqual(c.tiers.map(t => t.hit), [true, true, true, false, false]); assert.equal(c.rc, 150000); assert.equal(c.next.need, 52);
  assert.equal(R.riddtopiaClimb(T, 45.9).rc, 0); assert.equal(R.riddtopiaClimb(T, 54).next, null); assert.equal(R.riddtopiaClimb(T, 54).rc, 300000);
  assert.equal(R.riddtopiaClimb(R.riddtopiaTiers('loy'), null).rc, 0);                    // no save % yet is nothing unlocked, not an error
  assert.equal(R.riddtopiaClimb(R.riddtopiaTiers('loy'), 62).rc, 90000);                  // reaching a tier is at or over it
  assert.deepEqual(R.riddtopiaPrizeLines('loy')[4], ['Utopia \u00b7 68% saved', '80,000 RC each']); assert.deepEqual(R.riddtopiaPrizeLines('is')[0], ['Tier 1 \u00b7 46% close rate', '40,000 RC each']);
  const rt = R.OFFICE_COMPS.find(c2 => c2.k === 'riddtopia'); assert.equal(rt.max, 300); assert.equal(rt.bingo, undefined);
});
test('RIDDTOPIA, Inside Sales: the ladder is shares of the expected revenue, 100% being the goal; no Media Plan falls back to dollars', () => {
  const T = R.riddtopiaGoalTiers(127400, R.riddtopiaPctDefaults());
  assert.deepEqual(T.map(t => t.need), [102000, 115000, 127000, 140000, 153000]);   // 80 / 90 / 100 / 110 / 120%, to the nearest $1,000
  assert.deepEqual(T.map(t => t.goal), [false, false, true, false, false]); assert.equal(T.reduce((n, t) => n + t.rc, 0), 300000);
  const c = R.riddtopiaClimb(T, 127000); assert.equal(c.rc, 150000); assert.equal(c.tiers[2].goal, true);
  assert.equal(R.officeCompExpectedRevenue('2027-01-04', '2027-01-17'), null);            // no Media Plan in reach here
  assert.equal(R.riddtopiaTiers('is', { from: '2027-01-04', to: '2027-01-17' })[0].need, 46);   // RIDDTOPIA itself no longer uses the expected revenue: it is a close rate ladder
});


test('a rep on their own schedule is scored on their own days: Day N is their Nth scheduled day', () => {
  // Wed to Sun, two weeks: the same ten targets in order, on these dates.
  const own = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
  const rows = [...Array.from({ length: 5 }, () => sale({ rep: 'w', day: '2026-12-09' })), sale({ rep: 'w', day: '2026-12-12', rev: 1200 }), ...Array.from({ length: 5 }, () => sale({ rep: 'a', day: '2026-12-09' }))];
  const out = R.riddmasScore(rows, ['w', 'a'], (id) => id === 'w' ? own : DAYS, '2026-12-13', rc);
  const w = out[0], a = out[1];
  assert.equal(w.cells[0].st, 'hit'); assert.equal(w.cells[0].day, '2026-12-09');            // Wednesday is this rep's Day 1: 5 sales
  assert.equal(w.cells[3].st, 'hit'); assert.equal(w.cells[3].day, '2026-12-12');            // Saturday is their Day 4: a new sale over $1,000
  assert.equal(w.cells[4].st, 'open'); assert.equal(w.cells[5].st, 'future');                // Sunday is today for them; Day 6 is next Wednesday
  assert.equal(a.cells[2].st, 'miss'); assert.equal(a.cells[0].st, 'miss');                  // the same Wednesday is Day 3 for a Monday-to-Friday rep
  const short = R.riddmasScore([], ['s'], () => ['2026-12-12', '2026-12-13'], '2026-12-31', rc)[0];
  assert.equal(short.cells.length, 10); assert.equal(short.cells[2].st, 'future'); assert.equal(short.cells[2].day, null);   // fewer than ten days scheduled: the rest never open
});

test('a day locks once its trailing week passes: sold counts as earned, and only locked days are applied to wallets', () => {
  assert.equal(R.riddmasDayLocked('2026-12-07', '2026-12-13'), false); assert.equal(R.riddmasDayLocked('2026-12-07', '2026-12-14'), true);
  const five = (n, o) => Array.from({ length: n }, () => sale(o));
  const rows = [...five(4, {}), sale({ serviced: false }), ...five(5, { day: DAYS[9], rev: 900 })]   /* Day 10 is $4,000 of revenue */;
  let r = run(rows, '2026-12-13');                                     // Day 1 still in its week: pending, nothing locked
  assert.equal(r.cells[0].st, 'pending'); assert.equal(r.rcPending, 25000); assert.equal(r.rcLocked, 0);
  r = run(rows, '2026-12-14');                                         // Day 1's week is over: it counts; Day 10 (Dec 18) is not locked yet
  assert.equal(r.cells[0].st, 'hit'); assert.equal(r.cells[0].lockedPending, true); assert.equal(r.rcPending, 0);
  assert.equal(r.rcLocked, 25000); assert.deepEqual(r.lockedDays, [1]);
  r = run(rows, '2026-12-25'); assert.equal(r.rc, 75000); assert.equal(r.rcLocked, 75000); assert.deepEqual(r.lockedDays, [1, 10]);
  const owed = R.riddmasOwed([Object.assign(r, { name: 'A' })], { a: 25000 });
  assert.equal(owed.length, 1); assert.equal(owed[0].owed, 50000);   // what RIDDMAS already granted is never paid twice
  assert.equal(R.riddmasOwed([Object.assign(r, { name: 'A' })], { a: 75000 }).length, 0);
});
