#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════════
// ATTRITION GOLDEN TESTS — locks the ONE revenue-attrition definition the
// rep leaderboard's "Attrition %" column and the player card's headline
// number share (P1-10 / P1-4 in AUDIT.md):
//
//   attrition = cancelled $ ÷ serviced $, contract value, with
//   3-day RORs and one-time services removed from BOTH sides, and a
//   "saved" account (status Active despite a logged cancel) counted as kept.
//
// Functions are EXTRACTED FROM app.js — if an edit changes their behaviour,
// this suite fails and ci-check blocks the deploy.
// ════════════════════════════════════════════════════════════════════════
'use strict';
const fs = require('fs');
const path = require('path');
const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function extractFn(name) {
  const start = appJs.indexOf('function ' + name + '(');
  if (start === -1) throw new Error('cannot find function ' + name + ' in app.js');
  let i = appJs.indexOf('{', start), depth = 0;
  for (; i < appJs.length; i++) {
    const ch = appJs[i];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return appJs.slice(start, i + 1); }
  }
  throw new Error('unbalanced braces extracting ' + name);
}
function extractRange(startMarker, endFnName) {
  const start = appJs.indexOf(startMarker);
  if (start === -1) throw new Error('cannot find ' + startMarker);
  const fn = extractFn(endFnName);
  const end = appJs.indexOf(fn, start) + fn.length;
  return appJs.slice(start, end);
}
function extractConst(name) {
  const m = appJs.match(new RegExp('const ' + name + ' += [^\\n]*;'));
  if (!m) throw new Error('cannot find const ' + name);
  return m[0];
}
const src = [
  extractRange('const CRM_VOCAB_DEFAULTS', 'setCrmVocab'),   // app/src/core/crm-vocab.js — the predicates read it
  extractConst('_ROR_REASON_RE'),
  extractFn('_rorReasonHit'),
  extractConst('_COMBINED_REASON_RE'),
  extractFn('_combinedReasonHit'),
  extractConst('_SNS_REASON_RE'),
  extractFn('_parseSlashDate'),
  extractFn('_isSoldNotStarted'),
  extractConst('_ONETIME_SUB_RE'),
  extractFn('_indIsOneTimeSale'),   // one-time = the service type (Nov 7); no lifecycle map in the test → the name decides
  extractFn('_rorSellerOkSale'),
  extractFn('_is3DayROR'),
  extractFn('_subAliveNow'),
  extractFn('_attrRevIsSvc'),
  extractFn('_attrRevIsAct'),
  extractFn('_attrRevIsOTS'),
  extractFn('attrFreezeDate'),
  'function _indicatorIsRenewal(s) { return /^renewal/i.test(String((s && s.source) || "")); }',
  extractFn('_attrRevParts'),
  extractFn('_attrRevPartsFrozen'),
  extractFn('_isRorReason'),
  extractFn('_landingAttritionPct'),
  'return { _attrRevParts, _is3DayROR, _isRorReason, _landingAttritionPct, attrFreezeDate, _attrRevPartsFrozen };',
].join('\n');
const state = { _indManualMode: false };
const { _attrRevParts, _is3DayROR, _isRorReason, _landingAttritionPct, attrFreezeDate, _attrRevPartsFrozen } = new Function('state', src)(state);

// ── Fixtures: one sale each, the way indicatorSales() rows look ──
const base = { subscription: 'Pest 4', contract: '12', contractValue: 1000, services: 2, status: 'Active', dateSold: '5/1/2026', cancelDate: '', cancelReason: '', active: 'Yes', repType: 'Sales Rep', source: 'Door to Door' };
const S = (o) => ({ ...base, ...o });
const cases = [
  ['office-staff cancel coded ROR is a REAL cancel (ROR is a Sales Rep right — Nov 7)', S({ repType: 'Office Staff', source: 'Facebook', status: 'Inactive', active: 'No', cancelDate: '5/2/2026', cancelReason: '3 Day ROR' }), { serv: 1000, cxl: 1000 }],
  ['office-staff cancel inside 3 days, no reason: still a real cancel', S({ repType: 'Office Staff', source: 'Facebook', status: 'Inactive', active: 'No', cancelDate: '5/3/2026', cancelReason: '' }), { serv: 1000, cxl: 1000 }],
  ['sales-rep cancel inside 3 days with another reason: ROR by date (re-code in CRM)', S({ status: 'Inactive', active: 'No', cancelDate: '5/3/2026', cancelReason: 'Moved' }), { serv: 0, cxl: 0 }],
  ['active serviced account: serviced $, no cancel',            S({}),                                                                { serv: 1000, cxl: 0 }],
  ['serviced then cancelled (real reason): both sides',        S({ status: 'Inactive', active: 'No', cancelDate: '8/1/2026', cancelReason: 'Moved' }), { serv: 1000, cxl: 1000 }],
  ['never serviced: counts nowhere',                            S({ services: 0, servicedDate: '' }),                                  { serv: 0, cxl: 0 }],
  ['3-day ROR by reason: removed from both sides',              S({ status: 'Inactive', active: 'No', cancelDate: '5/2/2026', cancelReason: '3 Day ROR' }), { serv: 0, cxl: 0 }],
  ['3-day ROR by timing (mistagged reason): removed',           S({ status: 'Inactive', active: 'No', cancelDate: '5/3/2026', cancelReason: 'Finances' }), { serv: 0, cxl: 0 }],
  ['cancel on day 4: NOT an ROR, counts as churn',              S({ status: 'Inactive', active: 'No', cancelDate: '5/5/2026', cancelReason: 'Finances' }), { serv: 1000, cxl: 1000 }],
  ['"Subscription Error" reason is NOT an ROR (no /ror/ substring bug)', S({ status: 'Inactive', active: 'No', cancelDate: '8/1/2026', cancelReason: 'Subscription Error' }), { serv: 1000, cxl: 1000 }],
  ['one-time service by name: removed from both sides',        S({ subscription: 'One Time Pest Control', contract: '' }),             { serv: 0, cxl: 0 }],
  ['one-time SERVICE TYPE: removed (Nov 7 — the type decides, not the contract months)', S({ subscription: 'One Time Pest', contract: '0' }), { serv: 0, cxl: 0 }],
  ['recurring plan with no contract months: still a serviced account (Nov 7)', S({ contract: '0' }), { serv: 1000, cxl: 0 }],
  ['Sentricon with blank contract: KEPT (annual program)',      S({ subscription: 'Sentricon South', contract: '' }),                   { serv: 1000, cxl: 0 }],
  ['saved account (Active + cancel date): kept, no churn',      S({ status: 'Active', active: 'Yes', cancelDate: '8/1/2026', cancelReason: 'Moved' }), { serv: 1000, cxl: 0 }],
  ['blank status + active No + cancel date: churn',             S({ status: '', active: 'No', cancelDate: '8/1/2026', cancelReason: 'Moved' }), { serv: 1000, cxl: 1000 }],
];
// Dec 29 2026 rules (Isaac): renewed-away plans are not cancels; renewals are their own number; Overall puts RORs back.
const cases2 = [
  ['plan cancelled because it RENEWED onto a new plan: kept, not churn', S({ status: 'Inactive', active: 'No', cancelDate: '8/1/2026', cancelReason: 'Renewal - Loyalty' }), {}, { serv: 1000, cxl: 0 }],
  ['a renewal sale is out of new-sale attrition', S({ source: 'Renewal - Outbound', status: 'Inactive', active: 'No', cancelDate: '8/1/2026', cancelReason: 'Moved' }), {}, { serv: 0, cxl: 0 }],
  ['...and in Renewal Attrition', S({ source: 'Renewal - Outbound', status: 'Inactive', active: 'No', cancelDate: '8/1/2026', cancelReason: 'Moved' }), { kind: 'renewal' }, { serv: 1000, cxl: 1000 }],
  ['Overall Attrition counts a serviced 3-day ROR', S({ status: 'Inactive', active: 'No', cancelDate: '5/2/2026', cancelReason: '3 Day ROR' }), { ror: true }, { serv: 1000, cxl: 1000 }],
  ['Overall still leaves one-time services out', S({ subscription: 'One Time Pest Control', contract: '', status: 'Inactive', active: 'No', cancelDate: '5/2/2026' }), { ror: true }, { serv: 0, cxl: 0 }],
];
let fail = 0;
// Freeze points, with an explicit "today" so these never drift: Aug 31 freezes Jan 1–Aug 31 sales; Jan 31 freezes the year.
const _iso = (d) => d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : null;
for (const [label, sold, today, want] of [
  ['freeze: June sale, after Aug 31 -> Aug 31', '2026-06-10', '2026-12-17', '2026-08-31'],
  ['freeze: October sale, before Jan 31 -> live', '2026-10-01', '2026-12-17', null],
  ['freeze: June sale, after Jan 31 -> Jan 31', '2026-06-10', '2027-02-01', '2027-01-31'],
  ['freeze: June sale, on Aug 31 itself -> still live', '2026-06-10', '2026-08-31', null],
  ['freeze: October sale, on Jan 31 itself -> still live', '2026-10-01', '2027-01-31', null],
  ['freeze: October sale, after Jan 31 -> Jan 31', '2026-10-01', '2027-02-01', '2027-01-31'],
  ['freeze: Aug 31 sale is inside the summer block', '2026-08-31', '2026-09-02', '2026-08-31'],
  ['freeze: Sep 1 sale is not', '2026-09-01', '2026-09-02', null],
]) { const [a, b, c] = sold.split('-').map(Number), [d, e, f] = today.split('-').map(Number); const got = _iso(attrFreezeDate(new Date(a, b - 1, c), new Date(d, e - 1, f))); if (got !== want) { fail++; console.error('  ✗ ' + label + '  got ' + got + ' want ' + want); } else console.log('  ✓ ' + label); }
// Frozen read of one sale (Sales Reps only; the live read above is unchanged).
const TODAY = new Date(2026, 11, 17);
for (const [label, row, want] of [
  ['frozen: spring sale cancelled after Aug 31: serviced, not counted as lost', S({ status: 'Inactive', active: 'No', cancelDate: '11/1/2026', cancelReason: 'Moved' }), { serv: 1000, cxl: 0, frozen: true }],
  ['frozen: spring sale cancelled before Aug 31: counted as lost', S({ status: 'Inactive', active: 'No', cancelDate: '8/1/2026', cancelReason: 'Moved' }), { serv: 1000, cxl: 1000, frozen: true }],
  ['frozen: fall sale has no freeze point yet (before Jan 31)', S({ dateSold: '10/1/2026' }), { serv: 0, cxl: 0, frozen: false }],
]) { const got = _attrRevPartsFrozen(row, TODAY); if (got.serv !== want.serv || got.cxl !== want.cxl || got.frozen !== want.frozen) { fail++; console.error('  \u2717 ' + label + '  got ' + JSON.stringify(got)); } else console.log('  \u2713 ' + label); }
for (const [label, row, o, want] of cases2) { const got = _attrRevParts(row, o); if (got.serv !== want.serv || got.cxl !== want.cxl) { fail++; console.error('  \u2717 ' + label + '  got ' + JSON.stringify(got)); } else console.log('  \u2713 ' + label); }
for (const [label, row, want] of cases) {
  const got = _attrRevParts(row);
  const ok = got.serv === want.serv && got.cxl === want.cxl;
  if (!ok) { fail++; console.error('  ✗ ' + label + '  got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)); }
  else console.log('  ✓ ' + label);
}
// Aggregate: the number a manager reads
const book = cases.map(c => c[1]);
const t = book.reduce((a, r) => { const p = _attrRevParts(r); a.serv += p.serv; a.cxl += p.cxl; return a; }, { serv: 0, cxl: 0 });
const pct = t.serv ? t.cxl / t.serv : 0;
const wantPct = 6 / 10;   // 6 churned of 10 serviced $1,000 rows in the fixture (Nov 7: two office-staff quick cancels count; a recurring plan with no contract months stays)
if (Math.abs(pct - wantPct) > 1e-9) { fail++; console.error('  ✗ fixture attrition % ' + pct + ' want ' + wantPct); }
else console.log('  ✓ fixture book attrition = ' + (pct * 100).toFixed(1) + '% (' + t.cxl + ' / ' + t.serv + ')');
// The Indicators landing "Attrition" tile must read the same book number.
const tilePct = _landingAttritionPct(book);
if (Math.abs(tilePct - wantPct) > 1e-9) { fail++; console.error('  ✗ landing tile attrition ' + tilePct + ' want ' + wantPct); }
else console.log('  ✓ landing tile attrition matches the leaderboard definition');
// Retention tab's reason test (same word-boundary rule, different surface)
for (const [reason, want] of [['3 Day ROR', true], ['ror', true], ['Right of Rescission', true], ['Subscription Error', false], ['Error - Duplicate', false], ['Moved', false]]) {
  const got = _isRorReason(reason.toLowerCase());
  if (got !== want) { fail++; console.error('  ✗ _isRorReason(' + JSON.stringify(reason) + ') = ' + got + ' want ' + want); }
  else console.log('  ✓ _isRorReason(' + JSON.stringify(reason) + ') = ' + got);
}
if (fail) { console.error('attrition golden tests: ' + fail + ' failure(s)'); process.exit(1); }
console.log('attrition golden tests: ' + cases.length + ' scenarios pass');
