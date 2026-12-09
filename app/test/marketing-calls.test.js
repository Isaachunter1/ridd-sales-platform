// Marketing → Calls: a call or lead name read as a FieldRoutes source (per Isaac, Dec 9 2026).
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, 'marker: ' + a); return s.slice(i, j); };
const ghl = read('integrations/ghl-leads.js'), calls = read('integrations/marketing-calls.js');
const make = (picks, ghlPicks) => new Function('PICKS', 'GPICKS', between(ghl, 'const GHL_NOT_LEAD', 'function ghlSourceMap') + between(ghl, 'function ghlAutoProvider', '// → provider name')
  + 'function ghlSourceMap(){return GPICKS};const state={};function _adminRules(){return {callSourceMap:PICKS}};function _setAdminRule(){}'
  + between(calls, 'const MKC_NOT', '// Weekday × hour') + ';return { mkcSourceOf, mkcMerge, MKC_NOT, MKC_FR_SOURCES };')(picks || {}, ghlPicks || {});
test('calls: names read as FieldRoutes sources; customer lines are not lead sources; the rest is left not mapped', () => {
  const M = make(), fr = (n) => M.mkcSourceOf(n).fr;
  // the same name, in any case
  assert.deepEqual(M.mkcSourceOf('Door To Door'), { fr: 'Door to Door', how: 'name' }); assert.equal(fr('Flowbridge'), 'FlowBridge'); assert.equal(fr('Service Direct'), 'Service Direct');
  // "<Source> | <Office> | <Company>" and the other spellings the phone systems use
  for (const [n, to] of [['FB | Virginia Beach | RPC', 'Facebook'], ['Facebook | Detroit', 'Facebook'], ['Paid Social', 'Facebook'], ['FB - $39', 'Facebook'], ['Google LSA – Rodents', 'Google Local Services'],
    ['Google Local Services Message Leads', 'Google Local Services'], ['Google Ads | Joplin', 'Google Ads'], ['Angi Leads', 'Angi'], ['DoLeads', 'DoLead'], ['Baton -  Cockroaches', 'Baton'], ['Marchex | Raleigh', 'Marchex'],
    ['Organic | Atlanta', 'Organic'], ['Clicki', 'Referral'], ['Customer Referral', 'Referral'], ['Bing Ads', 'Bing'], ['Service Pro Upsell Renewal', 'Renewal - Service Pro Upsell'], ['Service Pro Upsell', 'Upsell - Service Pro']])
    assert.equal(fr(n), to, n);
  // customers calling in, the callback number, the AI line, test lines
  for (const n of ['Existing Customer', 'Loyalty', 'Spanish - Loyalty In Contract', 'Service Pro or Sales Rep', 'Local Presence | Charleston', 'Voice AI Line', 'Monopaly Test Inbound', 'GAW003: Current Customers', 'CRM Workflows'])
    assert.equal(fr(n), M.MKC_NOT, n);
  // not known: left for Isaac. PestBooker is a rep, not a source, and is not a FieldRoutes source either.
  for (const n of ['[Deleted]', 'RIDD Pest Control', 'Sales', 'Salt Lake', 'Premiere League', 'Technician lead', 'PestBooker', 'PestBooker Abandoned Cart', 'Pest Net', 'Messenger', 'Unknown', ''])
    assert.deepEqual(M.mkcSourceOf(n), { fr: '', how: '' }, n);
  // every rule lands on a real FieldRoutes source
  assert.ok(M.MKC_FR_SOURCES.includes('Renewal - Outbound') && M.MKC_FR_SOURCES.includes('Upsell - Service Pro'));
});
test('calls: a pick wins over everything, and rows under one source add up', () => {
  const M = make({ 'Salt Lake': 'Organic', 'Angi Leads': '__notlead' }, { 'Premiere League': 'Door to Door' });
  assert.deepEqual(M.mkcSourceOf('Salt Lake'), { fr: 'Organic', how: 'picked' }); assert.equal(M.mkcSourceOf('Angi Leads').fr, M.MKC_NOT);
  assert.equal(M.mkcSourceOf('Premiere League').fr, 'Door to Door');   // a pick already made for the lead labels on the dashboard carries over
  const rows = M.mkcMerge([{ name: 'FB | Atlanta', calls: 5, missed: 1, rate: 0.4 }, { name: 'Facebook', calls: 7, missed: 2, rate: 0.5 }, { name: 'Sales', calls: 20, missed: 0, rate: 0.1 }, { name: 'Organic', calls: 1, missed: 0 }, { name: 'Salt Lake', calls: 3, missed: 3 }], ['calls', 'missed']);
  assert.deepEqual(rows.map(r => [r.name, r.calls, r.missed, r._un]), [['Sales', 20, 0, true], ['Facebook', 12, 3, false], ['Organic', 4, 3, false]]);
  assert.equal(rows[1].rate, null); assert.equal(rows[0].rate, 0.1);   // a rate is kept only when one name stands behind the row
});
