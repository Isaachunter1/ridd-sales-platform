// Gravitate vs ROR Meta test card (per Isaac, Dec 23 2026): spend split by campaign name / account, Meta-reported leads,
// the agency fee from the Media Plan, and the source check between FieldRoutes and the linked Pest AI lead.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'integrations', 'marketing-extras.js'), 'utf8');
const i = src.indexOf('const MKX_META_TEST'), j = src.indexOf('function mkxMetaTestCard', i);
assert.ok(i > 0 && j > i, 'source markers moved');
const code = src.slice(i, j);
const run = (D, rows) => new Function('state', 'mklMonth', '_mklSaleChannel', 'MKL_FB_AGENCY_ACCOUNTS', 'reportingLoadAdSpend', 'mkpPlan', '_mkpFixed', 'fmt',
  code + ';return MKX_META_TEST.agencies.map(A => _mkxMetaAgencyMonth("2027-01", A));')(
  { _adSpend: { 2027: { rows } } }, () => D, (r) => r.src, { Gravitate: ['RIDD'], ROR: ['RORACC'] }, () => {},
  () => ({}), () => [{ n: 'ROR/Incline', mm: Array(12).fill(28000) }, { n: 'Gravitate', mm: [5000, 5000, 6500, 0, 0, 0, 0, 0, 0, 0, 0, 0] }], { usd0: (v) => '$' + Math.round(v) });
const F = (acct, campaign, spend, leads) => ({ platform: 'facebook', ym: '2027-01', acct, campaign, spend, leads });

test('spend by campaign name and account; recruiting out; unnamed campaign unassigned; fees', () => {
  const D = { ch: { Gravitate: { leads: 40, s: 6, cv: 4500 }, ROR: { leads: 20, s: 5, cv: 3800 }, Facebook: { leads: 9, s: 2, cv: 1500, ag: { Gravitate: { leads: 3, s: 1, cv: 700 } } } }, sales: [] };
  const [g, r] = run(D, [F('RIDD', 'GRAVITATE | ABO | VB', 6000, 200), F('RIDD', 'Recruiting techs', 900, 10), F('RIDD', 'ROR test in RIDD acct', 1000, 30),
    F('RORACC', 'prospecting_webconversions', 3500, 150), F('RORACC', 'prospecting_instantforms', 1400, 30), F('RORACC', 'GRAVITATE | moved', 200, 5)]);
  assert.deepEqual([g.spend, g.metaLeads, g.fee, g.unk, g.leads, g.s, g.cv], [6200, 205, 5000, 1000, 43, 7, 5200]);
  assert.deepEqual([r.spend, r.metaLeads, r.fee, r.ig, r.unk, r.leads, r.s], [4900, 180, 0, 1400, 0, 20, 5]);
});

test('source check flags FieldRoutes vs Pest AI disagreements', () => {
  const S = (id, src, L) => ({ customer_id: id, src, _mklLead: L });
  const D = { ch: {}, sales: [
    S(1, 'Gravitate', { prov: 'Gravitate' }),            // agree
    S(2, 'Gravitate', { prov: 'ROR' }),                  // FR Gravitate, lead ROR
    S(3, 'Google Ads', { prov: 'ROR' }),                 // lead ROR, booked under Google
    S(4, 'ROR', null),                                   // no lead
    S(5, 'Facebook', { prov: 'Facebook', tag: 'ROR' }),  // tagged: counted, fine
    S(6, 'Facebook', { prov: 'Facebook' }),              // neither
    S(7, 'Facebook', { prov: 'Gravitate' })] };          // lead Gravitate, booked under old Facebook
  const [g, r] = run(D, []);
  const ids = (x) => x.mis.map(m => m.r.customer_id + (m.ag ? ':' + m.ag : '')).sort();
  assert.deepEqual(ids(g), ['2', '6:Neither', '7']);
  assert.deepEqual(ids(r), ['3', '4']);   // 2 is listed once, under Gravitate
});

test('drill-down rows: agency channel rows plus tagged Facebook rows', () => {
  const D = { ch: {}, sales: [], x: { Atlanta: {
    'Gravitate': { leadRows: [{ id: 'g1' }, { id: 'g2' }], sales: [{ customer_id: 1 }] },
    'Facebook': { leadRows: [{ id: 'f1', tag: 'Gravitate' }, { id: 'f2', tag: 'ROR' }, { id: 'f3' }], sales: [{ customer_id: 2, _mklLead: { tag: 'ROR' } }, { customer_id: 3 }] },
    'Google Ads': { leadRows: [{ id: 'x' }], sales: [{ customer_id: 4 }] } } } };
  const [g, r] = run(D, [F('RIDD', 'GRAVITATE | VB', 100, 3)]);
  assert.deepEqual(g.leadRows.map(l => l.id), ['g1', 'g2', 'f1']);
  assert.deepEqual(g.saleRows.map(s => s.customer_id), [1]);
  assert.deepEqual(r.leadRows.map(l => l.id), ['f2']);
  assert.deepEqual(r.saleRows.map(s => s.customer_id), [2]);
  assert.equal(g.camps.length, 1);
});
