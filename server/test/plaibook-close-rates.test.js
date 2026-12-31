// Plaibook payload parsers pinned on the shapes the MCP returned on Nov 7 2026. Run: npm test --workspace server
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSalesKpis, parseSalesKpisTable, parseRecords, recordCount, PlaibookMcp, parseAggregateKpis, parseAgentStatsRates, parseListCounts, parseSaleRows, replyRows, replyCut, figText } from '../services/pay/functions/plaibookMcp.js';
import { tvWindow, tvWindows, TV_RANGE_IDS } from '../services/pay/functions/tvWindows.js';
import { shapeCalls, shapeHours, shapeSpeed, shapeLeads, shapeLeadDays, shapeFunnel, rateOf, reportValue, callMonths, pullPlaibookCalls, pullGaps, shapeMissed, shapeLeadList, markCallbacks } from '../services/pay/functions/plaibookCalls.js';

const kpis = { metadata: { action: 'query_sales_kpis', metrics: {
  a: { label: 'close rate, Drew Sauer', text: '45.1% (390/865)' }, b: { label: 'revenue, Drew Sauer', text: '$268,092.92' }, c: { label: 'opportunities, Drew Sauer', text: '1,584' },
  d: { label: 'close rate, Pere Le Sueur', text: '36.8% (140/380)' }, e: { label: 'close rate, unattributed (no seated rep credited)', text: '57.0% (232/407)' }, f: { label: 'calls, Drew Sauer', text: '1,365' } } } };

test('parseSalesKpis: one row per rep, unattributed dropped', () => {
  const rows = parseSalesKpis(kpis);
  assert.equal(rows.length, 2);
  const drew = rows.find(r => r.name === 'Drew Sauer');
  assert.deepEqual({ rate: drew.rate, sold: drew.sold, qualified: drew.qualified, revenue: drew.revenue, opportunities: drew.opportunities }, { rate: 0.451, sold: 390, qualified: 865, revenue: 268092.92, opportunities: 1584 });
});

const recs = { metadata: { queryResult: { documentCount: 390, sample: [
  { _id: '1', customer: 'ERIK BAUTISTA', phone: '+19196237810', status: 'sold', serviceLine: 'general_pest', value: 631.57, closureReason: 'sale_completed' },
  { _id: '2', customer: 'Missed Call', unnamed: true, phone: '+18015550100', status: 'booked', closureReason: null, journeyBookedReason: 'waiting_on_autopay' },
  { _id: '3', customer: 'Chuck Bull', phone: '+18015550101', status: 'lost', closureReason: 'outside_service_area' } ] } } };

test('parseRecords: closed shows the FieldRoutes plan when the phone matches, else the service line', () => {
  const planOf = (x) => x.phone === '+19196237810' ? 'Pest 4' : null;
  const closed = parseRecords(recs, 'closed', planOf);
  assert.equal(closed[0].sub, 'Pest 4'); assert.equal(closed[0].name, 'ERIK BAUTISTA');
  assert.equal(closed[1].sub, 'Sale'); assert.match(closed[1].name, /Missed Call · 8015550100/);
  const q = parseRecords(recs, 'qualified_not_closed');
  assert.equal(q[1].sub, 'Booked · not sold yet · Waiting on autopay');
  const u = parseRecords(recs, 'unqualified');
  assert.equal(u[2].sub, 'Outside service area');
  assert.equal(recordCount(recs), 390);
});

test('PlaibookMcp: initialize then tools/call, plain JSON and SSE replies, session header kept', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    const body = JSON.parse(opts.body); calls.push({ url, auth: opts.headers.Authorization, sid: opts.headers['Mcp-Session-Id'], method: body.method });
    const headers = { get: (k) => k.toLowerCase() === 'mcp-session-id' ? 'sess-1' : k.toLowerCase() === 'content-type' ? (body.method === 'tools/call' ? 'text/event-stream' : 'application/json') : null };
    if (body.method === 'notifications/initialized') return { ok: true, status: 202, headers, text: async () => '' };
    if (body.method === 'initialize') return { ok: true, status: 200, headers, text: async () => JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } }) };
    return { ok: true, status: 200, headers, text: async () => 'event: message\ndata: ' + JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: JSON.stringify({ metadata: { metrics: {} } }) }] } }) + '\n\n' };
  };
  const c = new PlaibookMcp({ url: 'https://mcp.example/plaibook', token: 'tok', fetchImpl });
  const r = await c.call('query_sales_kpis', { groupBy: 'agent' });
  assert.deepEqual(r, { metadata: { metrics: {} } });
  assert.deepEqual(calls.map(x => x.method), ['initialize', 'notifications/initialized', 'tools/call']);
  assert.equal(calls[0].auth, 'Bearer tok'); assert.equal(calls[2].sid, 'sess-1');
});

// The live MCP server (Nov 11) answers as markdown text, not the metadata JSON above.
const kpiText = `Sales KPIs by rep for the team, 2026-08-13 → 2026-11-12.

| group | opportunities | calls | unique leads | qualified | booked | sold | qualification rate | close rate | new-customer close rate | booked rate | commit rate | revenue | avg sale | missed calls |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Drew Sauer | 1,729 | 1,363 | 1,706 | 857 | 472 | 398 | 49.6% (857/1729) | 46.4% (398/857) | 46.4% (398/857) | 55.1% (472/857) | 84.3% (398/472) | $267,254.59 from 375 sales | $712.68 | — |
| Pere Le Sueur | 525 | 503 | 522 | 341 | 160 | 127 | 65.0% (341/525) | 37.2% (127/341) | 37.2% (127/341) | 46.9% (160/341) | 79.4% (127/160) | $88,880.93 from 115 sales | $772.88 | — |
| unattributed (no seated rep credited) | 326 | 0 | 313 | 323 | 322 | 193 | 99.1% (323/326) | 59.8% (193/323) | 59.8% (193/323) | 99.7% (322/323) | 59.9% (193/322) | $30,335.73 from 38 sales | $798.31 | — |

Close rate is sold over qualified.`;

test('parseSalesKpis: the markdown table the live server sends', () => {
  const rows = parseSalesKpis(kpiText);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { name: 'Drew Sauer', rate: 0.464, sold: 398, qualified: 857, revenue: 267254.59, opportunities: 1729 });
  assert.equal(rows[1].name, 'Pere Le Sueur'); assert.equal(rows[1].qualified, 341);
  assert.deepEqual(parseSalesKpisTable('no table here'), []);
});

const recText = 'Sales records for Pere Le Sueur. All 21 matching sales below; the link opens every one.\n\n**Sample (all 21 rows):**\n```json\n' + JSON.stringify([
  { _id: '1', customer: 'A B', phone: '+19196237810', status: 'sold', serviceLine: 'general_pest', value: 631.57, closureReason: 'sale_completed' },
  { _id: '2', customer: 'C D', phone: '+18015550100', status: 'sold', serviceLine: 'bundle', value: 1071.57, closureReason: 'sale_completed' } ]) + '\n```\n';

test('parseRecords / recordCount: the prose + json-block shape', () => {
  const closed = parseRecords(recText, 'closed', () => null);
  assert.equal(closed.length, 2); assert.equal(closed[1].sub, 'Bundle · $1072');
  assert.equal(recordCount(recText), 21);
  assert.equal(recordCount('nothing'), 0);
});

// TV ranges on the board's Mountain calendar: 2026-11-11 05:46Z is still Tue Nov 10, 10:46 pm in Denver.
test('tvWindows: the board\'s ranges, on Mountain time, Sun–Sat weeks, whole past periods', () => {
  const now = new Date('2026-11-11T05:46:00Z');
  const w = Object.fromEntries(tvWindows(now).map(x => [x.id, x]));
  assert.deepEqual(TV_RANGE_IDS, Object.keys(w));
  assert.deepEqual([w.today.start, w.today.end, w.today.label], ['2026-11-10', '2026-11-10', 'Today']);
  assert.deepEqual([w.yesterday.start, w.yesterday.end], ['2026-11-09', '2026-11-09']);
  assert.deepEqual([w.this_week.start, w.this_week.end], ['2026-11-08', '2026-11-10']);     // Sunday Nov 8 → Tue Nov 10
  assert.deepEqual([w.last_week.start, w.last_week.end], ['2026-11-01', '2026-11-07']);
  assert.deepEqual([w.this_month.start, w.this_month.end, w.this_month.label], ['2026-11-01', '2026-11-10', 'November']);
  assert.deepEqual([w.last_month.start, w.last_month.end, w.last_month.label], ['2026-10-01', '2026-10-31', 'October']);
  assert.deepEqual([w.this_year.start, w.this_year.end, w.this_year.label], ['2026-01-01', '2026-11-10', '2026']);
  // January: last month rolls into the prior year.
  const j = tvWindow('last_month', new Date('2026-01-05T18:00:00Z'));
  assert.deepEqual([j.start, j.end, j.label], ['2025-12-01', '2025-12-31', 'December']);
});

test('parseSalesKpis: the team-level table (no groupBy) keeps the "team" row', () => {
  const txt = '| group | opportunities | qualified | sold | close rate | revenue |\n|---|---|---|---|---|---|\n| team | 2,401 | 1,157 | 420 | 36.3% (420/1157) | $301,252.89 from 380 sales |\n';
  const rows = parseSalesKpis(txt);
  assert.equal(rows.length, 1); assert.equal(rows[0].name, 'team'); assert.deepEqual([rows[0].rate, rows[0].sold, rows[0].qualified, rows[0].opportunities], [0.363, 420, 1157, 2401]);
});


// ── Nov 30 2026: the `aggregate` / `list` tools that replaced query_sales_kpis / query_opportunities ──
// Shapes copied from the live replies (customer names and phones here are made up).
const aggText = 'Read every record at the company: 3 rows. Saved as r1: it names no sales. The sales these figures count are a sale list with where [{"fact":"onSalesPages"}], its figure\'s fact and window.on, and for one row its group\'s own condition.\n'
  + 'Each column\'s highest and lowest, every tie named: closeRate: highest No seated rep, lowest Drew Sauer.\n'
  + '[{"rep":"Drew Sauer","closeRate":"[53.8% (107/199)](metric:abc123)","opportunities":"[487](metric:d4)","qualified":"208","revenue":"[$79,881.32](metric:r9)","sold":"[116](metric:s1)"},'
  + '{"rep":"Pere Le Sueur","closeRate":"40.7% (24/59)","opportunities":"125","revenue":"$17,868.57","sold":"24"},'
  + '{"rep":"No seated rep","closeRate":"55.6% (25/45)","opportunities":"43","revenue":"$0.00","sold":"0"}]';

test('figText: the text out of a metric link, plain text untouched', () => {
  assert.equal(figText('[53.8% (107/199)](metric:abc123)'), '53.8% (107/199)');
  assert.equal(figText('$79,881.32'), '$79,881.32');
  assert.equal(figText('[39.5% (481/1217)'), '39.5% (481/1217)');
});

test('parseAggregateKpis: one row per rep from the close-rate fraction, links read, no-seat row dropped', () => {
  const rows = parseAggregateKpis(aggText);
  assert.equal(rows.length, 2);
  const drew = rows.find(r => r.name === 'Drew Sauer');
  assert.deepEqual({ rate: drew.rate, sold: drew.sold, qualified: drew.qualified, revenue: drew.revenue, opportunities: drew.opportunities, deals: drew.deals }, { rate: 0.538, sold: 107, qualified: 199, revenue: 79881.32, opportunities: 487, deals: 116 });
  assert.equal(rows.find(r => r.name === 'Pere Le Sueur').rate, 0.407);
});

test('parseAggregateKpis: an ungrouped read is one Team row', () => {
  const rows = parseAggregateKpis('Read every record at the company: 1 rows.\n[{"closeRate":"39.5% (481/1217)","opportunities":"2,580","revenue":"$320,076.13","sold":"481"}]');
  assert.deepEqual(rows, [{ name: 'Team', rate: 0.395, sold: 481, qualified: 1217, revenue: 320076.13, opportunities: 2580, deals: 481 }]);
});

// ── Dec 6 2026: the close-rate figure lost its fraction ("49%", or "1 of 1" on a handful of leads) ──
test('parseAggregateKpis: a bare percent is read and marked rounded; "a of b" is its own fraction', () => {
  const rows = parseAggregateKpis('Read from every sale at the company: 3 rows.\n[{"rep":"Drew Sauer","closeRate":"[49%","opportunities":"1,990","qualified":"255","revenue":"$273,206.00","sold":"444"},{"rep":"Andrew Peterson","closeRate":"32%","opportunities":"1,772","revenue":"$168,892.93","sold":"255"},{"rep":"Elijah Gunderson","closeRate":"1 of 1","opportunities":"8","revenue":"$1,501.57","sold":"1"},{"rep":"No seated rep","closeRate":"69%","opportunities":"214","revenue":"$0.00","sold":"0"}]');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { name: 'Drew Sauer', rate: 0.49, sold: 444, qualified: 255, rounded: true, revenue: 273206, opportunities: 1990, deals: 444 });
  assert.deepEqual([rows[1].rate, rows[1].rounded, rows[1].qualified], [0.32, true, 0]);
  assert.deepEqual({ rate: rows[2].rate, sold: rows[2].sold, qualified: rows[2].qualified, rounded: rows[2].rounded }, { rate: 1, sold: 1, qualified: 1, rounded: undefined });
});
test('parseAgentStatsRates: the leaderboard report\'s own numerator and denominator, per rep', () => {
  const rep = { data: [{ agentName: 'Drew Sauer', closeRate: { numerator: 107, denominator: 215, rate: 0.49767441860465117 }, totalRevenue: 79482.32 }, { agentName: 'Isaac Weston', closeRate: { numerator: 0, denominator: 7, rate: 0 } }, { agentName: 'Nobody Yet', closeRate: { numerator: 0, denominator: 0, rate: 0 } }, { agentName: '', closeRate: { numerator: 3, denominator: 4 } }], team: { agent: { agentName: '__team__' } } };
  assert.deepEqual(parseAgentStatsRates(rep), { 'drew sauer': { rate: 0.498, sold: 107, qualified: 215 }, 'isaac weston': { rate: 0, sold: 0, qualified: 7 } });
  assert.deepEqual(parseAgentStatsRates(JSON.stringify(rep))['drew sauer'].qualified, 215);
  assert.deepEqual(parseAgentStatsRates('not json'), {});
  assert.deepEqual(parseAgentStatsRates(null), {});
});

test('replyRows: the where-clause in the prose is not mistaken for the rows', () => {
  assert.equal(replyRows(aggText).length, 3);
  assert.deepEqual(replyRows('Read every record: 0 rows.\n[]'), []);
});

test('parseListCounts + parseSaleRows + replyCut: the three drill lists', () => {
  assert.deepEqual(parseListCounts('x\n[{"rep":"Drew Sauer","qnc":123,"unq":275},{"rep":"AI receptionist","qnc":3,"unq":0}]')['drew sauer'], { qnc: 123, unq: 275 });
  const sold = 'Read every record at the company: 2 rows, the first of more that match: say the answer is partial.\n[{"id":"a1","rep":"Drew Sauer","status":"sold","customerPhone":"+15550100001","serviceLine":"general_pest","value":851.57,"customer":"Pat Example"},{"id":"a2","rep":"Drew Sauer","status":"sold","customerPhone":"+15550100002","serviceLine":"rodent_wildlife","value":631.57,"customer":"Unknown"}]';
  assert.equal(replyCut(sold), true);
  const planOf = (x) => x.phone === '+15550100001' ? 'Home Pest Plan' : null;
  assert.deepEqual(parseSaleRows(sold, 'closed', planOf), [{ name: 'Pat Example', sub: 'Home Pest Plan', phone: '+15550100001', id: 'a1' }, { name: 'Unnamed lead · 5550100002', sub: 'Rodent · $632', phone: '+15550100002', id: 'a2' }]);
  const qnc = 'x\n[{"id":"b1","status":"qualified, open","customerPhone":"+15550100003","notSoldReason":"obj:Wants to Shop Around","customer":"Unknown"},{"id":"b2","status":"booked, not yet sold","notSoldReason":"no_reason_recorded","customer":"Sam Example"},{"id":"b3","status":"qualified, open","notSoldReason":"obj:Unassigned","customer":"Lee Example"}]';
  assert.deepEqual(parseSaleRows(qnc, 'qualified_not_closed').map(r => r.sub), ['Still open · Wants to Shop Around', 'Booked · not sold yet', 'Still open']);
  const unq = 'x\n[{"id":"c1","status":"lost","unqualifiedReason":"out_of_area","closureReason":"disqualified","customer":"Kim Example"},{"id":"c2","status":"contacted, not qualified","unqualifiedReason":null,"closureReason":"unknown","customer":"Unknown"}]';
  assert.deepEqual(parseSaleRows(unq, 'unqualified').map(r => r.sub), ['Out of area', 'Unqualified']);
});


// ── Dec 6 2026: Marketing → Calls, from Plaibook. Shapes copied from the live replies. ──
const callsBySource = 'Read from every call at the company: 3 rows.\n[{"marketingSource":"Existing Customer","answered":3938,"calls":4483,"notAnswered":544},{"marketingSource":null,"answered":11,"calls":929,"notAnswered":918},{"marketingSource":"Angi Leads","answered":435,"calls":727,"notAnswered":287}]';
test('shapeCalls / shapeHours: inbound calls by source and by hour', () => {
  assert.deepEqual(shapeCalls(callsBySource, 'marketingSource'), [{ name: 'Existing Customer', calls: 4483, answered: 3938, missed: 544 }, { name: '', calls: 929, answered: 11, missed: 918 }, { name: 'Angi Leads', calls: 727, answered: 435, missed: 287 }]);
  assert.deepEqual(shapeHours('x\n[{"when_hour":"2026-12-04T08:00","answered":55,"calls":75,"notAnswered":20},{"when_hour":"2026-12-04T07:00","answered":48,"calls":58,"notAnswered":10},{"when_hour":"bad","calls":3}]'),
    [{ h: '2026-12-04T07:00', calls: 58, answered: 48, missed: 10 }, { h: '2026-12-04T08:00', calls: 75, answered: 55, missed: 20 }]);
});
test('shapeSpeed / shapeFunnel / rateOf / reportValue', () => {
  assert.deepEqual(shapeSpeed('x\n[{"leadSource":"Facebook Ads","contacted":1023,"leads":1916,"timed":695,"within5":51,"within60":117}]'), [{ name: 'Facebook Ads', leads: 1916, contacted: 1023, timed: 695, within5: 51, within60: 117 }]);
  // The live reply's row line can lose its opening bracket; the rows are still read.
  const f = shapeFunnel('Sold jobs and revenue by source are credited by First Touch.\n{"source":"Angi","closeRate":"[41%","leads":"209","qualified":"46","revenue":"$9,963.74","sold":"15"},{"source":"ElectGen","closeRate":"1 of 3","leads":"36","qualified":"7","revenue":"$636.44","sold":"1"},{"source":"GRAVITATE","closeRate":"—","leads":"0","qualified":"0","revenue":"$0.00","sold":"0"}]');
  assert.deepEqual(f.map(r => [r.name, r.leads, r.qualified, r.sold, r.revenue, r.rate]), [['Angi', 209, 46, 15, 9963.74, 0.41], ['ElectGen', 36, 7, 1, 636.44, 0.333]]);
  assert.deepEqual([rateOf('53.8% (107/199)'), rateOf('—'), rateOf('0 of 1')], [0.538, null, 0]);
  assert.equal(reportValue('{"value":646,"measure":{"kind":"count"}}'), 646);
  assert.equal(reportValue({ value: 12 }), 12); assert.equal(reportValue('nope'), null);
});
test('callMonths + pullPlaibookCalls: six months, closed months already held are not read again, a failed read is named', async () => {
  const now = new Date('2026-12-07T05:00:00Z');   // still Dec 6 on the board's clock
  assert.deepEqual(callMonths(now).map(M => M.ym), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(callMonths(now)[4], { ym: '2026-11', start: '2026-11-01', end: '2026-11-30' });
  const seen = [];
  const mcp = { call: async (tool, args) => { seen.push(tool + ':' + (args.report || (args.record + '/' + JSON.stringify(args.groupBy))) + ':' + ((args.window || args.input || {}).start || args.input.startDate) + (/outbound|onSalesPages/.test(JSON.stringify(args.where || '')) ? ':conv' : ''));
    if (tool === 'read_report') return '{"value":646}';
    if (args.record === 'call' && args.groupBy[0] === 'queue') throw new Error('boom');
    if (args.record === 'call' && typeof args.groupBy[0] === 'object') return 'x\n[{"when_hour":"2026-12-04T08:00","answered":55,"calls":75,"notAnswered":20}]';
    if (args.record === 'call') return callsBySource;
    return 'x\n[]'; } };
  const prev = { months: { '2026-07': { lines: 'sales', sources: [{ name: 'Old', calls: 1, answered: 1, missed: 0 }] }, '2026-11': { sources: [{ name: 'Stale', calls: 9, answered: 9, missed: 0 }] } } };
  const v = await pullPlaibookCalls(mcp, now, prev, null);
  assert.equal(v.months['2026-07'].sources[0].name, 'Old');                 // closed and held: kept, not read
  assert.equal(seen.some(x => /:2026-07-01(:conv)?$/.test(x) && !/^list:/.test(x) && !/countsAsLead|\["workedBy"\]|\["leadSource"\]|\["rep"\]|:conv$/.test(x)), false);
  assert.equal(v.months['2026-11'].sources[0].name, 'Existing Customer');   // last month is read again
  assert.equal(v.months['2026-12'].sources.length, 3);
  assert.equal(v.hours.length, 2);
  assert.deepEqual(v.unreturned.week, { start: '2026-11-30', end: '2026-12-06', value: 646 });
  assert.equal(v.errors.filter(e => /calls by queue: boom/.test(e)).length, 5);   // Aug–Dec; July was held
  // Sales queues only (per Isaac, Dec 12 2026): every call read names the two queues, and a month held from before the rule is read again.
  const callReads = []; const mcp2 = { call: async (tool, args) => { if (args.record === 'call') callReads.push(args.where); if (tool === 'read_report') return '{"value":1}'; return args.record === 'call' && typeof args.groupBy[0] !== 'object' ? callsBySource : 'x\n[]'; } };
  const v2 = await pullPlaibookCalls(mcp2, now, { months: { '2026-07': { sources: [{ name: 'Before the rule', calls: 1, answered: 1, missed: 0 }] } } }, null);
  assert.ok(callReads.length >= 14 && callReads.filter(w => w.some(c => c.field === 'direction' && c.is === 'inbound')).every(w => w.some(c => c.field === 'queue' && c.in.join('|') === 'Premiere League|Division 1')));   // outbound calls (Dec 22) have no queue
  assert.equal(v2.months['2026-07'].lines, 'sales'); assert.notEqual(v2.months['2026-07'].sources[0].name, 'Before the rule');
  assert.deepEqual(v2.queues, ['Premiere League', 'Division 1']);
});

// RIDDTOPIA's close-rate window (per Isaac, Dec 15 2026): the first Monday of January and the 13 days after it.
import { riddtopiaWindow, addDaysIso } from '../services/pay/functions/tvWindows.js';
test('riddtopiaWindow: first Monday of January, two weeks, matching the dates the app shows', () => {
  assert.deepEqual(riddtopiaWindow(2026), { start: '2026-01-05', end: '2026-01-18' });
  assert.deepEqual(riddtopiaWindow(2027), { start: '2027-01-04', end: '2027-01-17' });
  assert.deepEqual(riddtopiaWindow(2029), { start: '2029-01-01', end: '2029-01-14' });   // Jan 1 is a Monday
  assert.equal(new Date(riddtopiaWindow(2028).start + 'T12:00:00Z').getUTCDay(), 1);
  assert.equal(addDaysIso('2027-01-17', 7), '2027-01-24');
});

test('shapeLeads / shapeLeadDays: form leads reached and timed, by source, rep and day', () => {
  const by = [{ workedBy: 'Rep A', leads: 10, forms: 6, reached: 5, timed: 4, within5: 1 }, { workedBy: null, leads: 3, forms: 3, reached: 0, timed: 0, within5: 0 }, { workedBy: 'Rep B', leads: 0, forms: 0 }];
  assert.deepEqual(shapeLeads(by, 'workedBy'), [{ name: 'Rep A', leads: 10, forms: 6, reached: 5, timed: 4, within5: 1 }, { name: '', leads: 3, forms: 3, reached: 0, timed: 0, within5: 0 }]);
  assert.deepEqual(shapeLeadDays([{ arrived_day: '2026-12-19', leads: 67, forms: 64, reached: 30, timed: 20, within5: 3 }, { arrived_day: '2026-12-18', leads: 123, forms: 89 }, { arrived_day: 'x', leads: 1 }]),
    [{ d: '2026-12-18', leads: 123, forms: 89, reached: 0, timed: 0, within5: 0 }, { d: '2026-12-19', leads: 67, forms: 64, reached: 30, timed: 20, within5: 3 }]);
});

// Gap lists (per Isaac, Dec 22 2026: drill into each Calls card and see the leads creating the gap).
test('pullGaps: missed calls with their call back, unreached and slow leads, a list over the limit read in halves', async () => {
  const reads = [];
  const lead = (a, p, extra) => Object.assign({ arrived: a, customerPhone: '+1' + p, leadSource: ['Facebook Ads'], workedBy: 'Rep A', status: 'qualified, open' }, extra || {});
  const mcp = { call: async (tool, args) => { reads.push([tool, args.record, args.window.start, args.window.end, JSON.stringify(args.where)]); assert.equal(args._name, undefined); assert.equal(tool, 'list');
    const w = JSON.stringify(args.where);
    if (args.record === 'call' && /not_connected/.test(w)) return 'x\n' + JSON.stringify([{ when: '2026-12-03T15:00:00Z', customerPhone: '+18015550001', dialedNumber: '+18553045154', marketingSource: 'Google Ads', rep: null }, { when: '2026-12-04T15:00:00Z', customerPhone: '+18015550002', dialedNumber: '+18553045154', marketingSource: 'Facebook', rep: null }]);
    if (args.record === 'call') return 'x\n' + JSON.stringify([{ when: '2026-12-03T14:00:00Z', customerPhone: '+18015550001' }, { when: '2026-12-03T15:20:00Z', customerPhone: '+18015550001' }]);
    if (/"is":false/.test(w)) { // over the limit for the whole month: answered in halves
      if (args.window.start === '2026-12-01' && args.window.end === '2026-12-31') return 'Read ... 200 rows, the first of more that match\n' + JSON.stringify(Array.from({ length: 200 }, (_, i) => lead('2026-12-02T10:00:00Z', '80155' + String(i).padStart(5, '0'))));
      return 'x\n' + JSON.stringify([lead(args.window.start + 'T10:00:00Z', '8015559999')]); }
    return 'x\n' + JSON.stringify([lead('2026-12-05T10:00:00Z', '8015550003', { speedToLeadSeconds: 912.4 })]); } };
  const warns = []; const g = await pullGaps(mcp, { ym: '2026-12', start: '2026-12-01', end: '2026-12-31' }, (w, e) => warns.push(w + ' ' + e));
  assert.deepEqual(warns, []);
  assert.deepEqual(g.missed.map(m => [m.p, m.line, m.src, m.cb]), [['8015550002', '8553045154', 'Facebook', null], ['8015550001', '8553045154', 'Google Ads', 1200]]);   // newest first; a call before the miss is not a call back
  assert.ok(reads.some(r => r[1] === 'call' && /outbound/.test(r[4]) && r[3] === '2027-01-07'));   // call backs are read a week past the month
  assert.deepEqual(g.unreached.map(r => r.a.slice(0, 10)), ['2026-12-17', '2026-12-01']);   // split into Dec 1-16 and 17-31
  assert.deepEqual(g.unreached[0], { a: '2026-12-17T10:00:00Z', p: '8015559999', src: 'Facebook Ads', rep: 'Rep A', st: 'qualified, open' });
  assert.deepEqual(g.slow.map(r => [r.p, r.s]), [['8015550003', 912.4]]);
  assert.deepEqual(g.cut, []);
  assert.equal(markCallbacks([{ w: '2026-12-01T00:00:00Z', p: '1', cb: null }], [{ when: '2026-12-01T00:00:30Z', customerPhone: '1' }])[0].cb, 30);
  assert.deepEqual(shapeMissed([{ when: '' }]), []); assert.deepEqual(shapeLeadList([{ arrived: null }]), []);
});

// Lead funnel (per Isaac, Dec 29 2026): qualified lead phones by arrival month; closed months held once read after they close.
test('pullPlaibookCalls: qualified lead phones by arrival month', async () => {
  const now = new Date('2026-12-07T05:00:00Z'), lists = [];
  const mcp = { call: async (tool, args) => { if (tool === 'read_report') return '{"value":1}';
    if (tool === 'list' && args.fields[0] !== 'customerPhone') return 'x\n[]';
    if (tool === 'list') { lists.push(args); assert.deepEqual(args.where, [{ fact: 'countsAsLead' }, { fact: 'qualified' }]); assert.equal(args.window.on, 'arrived');
      return args.fields[0] === 'customerPhone' ? 'x\n[{"customerPhone":"+1 (757) 555-0101"},{"customerPhone":"+17575550101"},{"customerPhone":"+18015550102"},{"customerPhone":""}]' : 'x\n[]'; }
    return 'x\n[]'; } };
  const prev = { qual: { '2026-07': { at: '2026-08-02T00:00:00Z', p: ['1111111111'] }, '2026-11': { at: '2026-11-20T00:00:00Z', p: ['2222222222'] } } };
  const v = await pullPlaibookCalls(mcp, now, prev, null);
  assert.deepEqual(v.qual['2026-07'].p, ['1111111111']);                      // closed, read after it closed: held
  assert.deepEqual(v.qual['2026-11'].p, ['7575550101', '8015550102']);        // last month read before it closed: read again
  assert.deepEqual(v.qual['2026-12'].p, ['7575550101', '8015550102']);        // deduped, 10 digits, blanks out
  assert.equal(lists.filter(a => a.fields[0] === 'customerPhone').length, 5);  // Aug–Dec
});

// Lead sources reasons (per Isaac, Dec 31 2026): [phone, reason] pairs by arrival month, for unqualified and qualified-not-sold leads.
test('pullPlaibookCalls: unqualified and not-sold reasons by phone and arrival month', async () => {
  const now = new Date('2026-12-07T05:00:00Z'), seenW = [];
  const mcp = { call: async (tool, args) => { if (tool === 'read_report') return '{"value":1}';
    if (tool === 'list' && args.fields[0] === 'unqualifiedReason') { seenW.push(args.where[1].fact); assert.equal(args.window.on, 'arrived');
      return 'x\n[{"customerPhone":"+1 (757) 555-0101","unqualifiedReason":"outside_service_area"},{"customerPhone":"8015550102","unqualifiedReason":""},{"customerPhone":"12"}]'; }
    if (tool === 'list' && args.fields[0] === 'notSoldReason') { seenW.push(args.where[1].fact); return 'x\n[{"customerPhone":"7575550199","notSoldReason":"obj:price"}]'; }
    return 'x\n[]'; } };
  const prev = { reasons: { '2026-07': { at: '2026-08-02T00:00:00Z', u: [['1111111111', 'held']], ns: [] } } };
  const v = await pullPlaibookCalls(mcp, now, prev, null);
  assert.deepEqual(v.reasons['2026-07'].u, [['1111111111', 'held']]);                  // closed, read after it closed: held
  assert.deepEqual(v.reasons['2026-12'].u, [['7575550101', 'outside_service_area'], ['8015550102', 'no_reason_recorded']]);
  assert.deepEqual(v.reasons['2026-12'].ns, [['7575550199', 'obj:price']]);
  assert.equal(seenW.filter(x => x === 'unqualified').length, 5); assert.equal(seenW.filter(x => x === 'qualifiedNotSold').length, 5);
});
