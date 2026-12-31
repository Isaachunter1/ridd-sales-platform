// The DASHP sync's rules, with stand-ins for DASHP, RevHawk and the database.
// Run: node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sync = require('../netlify/lib/dashp-sync');

const CFG = { url: 'http://dashp.test', token: 't' };
const NULLS = { subscription_cancellation_reason: null, save_reason: null, save_called: null, first_paid_date: null, collected_since_sale: null, contract_signed_at: null, contract_state: null };
const dashpRow = (id, over) => Object.assign({ subscription_id: String(id), customer_id: String(1000 + id), first_name: 'A', subscription_status: 'Active', customer_flags: null,
  office_id: '3', sales_source: null, audit_status: null, feed_updated_at: '2026-12-30T20:00:00Z', deleted_at: null }, NULLS, over || {});
const rhRow = (id, over) => Object.assign({ subscription_id: String(id), customer_id: String(1000 + id), contract_state: 'signed', contract_signed_at: '2026-12-01', first_paid_date: '2026-12-02', collected_since_sale: 39 }, over || {});

// A stand-in world. feed = what DASHP holds, revhawk = what RevHawk holds, table = dashp_sales_feed.
function world(feed, revhawk) {
  const w = { feed, revhawk, table: new Map(), state: null, beats: [], upserts: 0, revhawkQueries: 0, dashpCalls: [], revhawkDown: false };
  w.io = {
    loadState: async () => (w.state ? JSON.parse(JSON.stringify(w.state)) : null),
    saveState: async (s) => { w.state = JSON.parse(JSON.stringify(s)); },
    heartbeat: async (o) => { w.beats.push(o); },
    upsert: async (rows) => {
      const keys = Object.keys(rows[0]).sort().join(',');
      for (const r of rows) {
        assert.equal(Object.keys(r).sort().join(','), keys, 'every row in one upsert has the same columns');
        assert.ok(r.customer_id, 'every write carries customer_id');
        w.table.set(r.subscription_id, Object.assign({}, w.table.get(r.subscription_id) || {}, r));   // only the columns sent change
      }
      w.upserts += 1;
    },
    queryRevhawk: async () => { w.revhawkQueries += 1; if (w.revhawkDown) throw new Error('BigQuery is down'); return w.revhawk; },
    fetch: async (url) => {
      const u = new URL(url); w.dashpCalls.push(u.pathname + u.search);
      let data;
      if (u.pathname === '/sales-feed/status') data = { feed_built_at: '2026-12-30T20:00:00Z', feed_stale: false };
      else {
        const since = u.searchParams.get('changed_since'), cursor = u.searchParams.get('cursor'), limit = Number(u.searchParams.get('limit'));
        let rows = w.feed.filter((r) => !since || r.feed_updated_at >= since).sort((a, b) => (a.subscription_id < b.subscription_id ? -1 : 1));
        if (cursor) rows = rows.filter((r) => r.subscription_id > cursor);
        const page = rows.slice(0, Math.min(limit, w.pageSize || limit));
        data = { rows: page, next_cursor: page.length < rows.length ? page[page.length - 1].subscription_id : null, feed_built_at: '2026-12-30T20:00:00Z', feed_stale: false };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, data }) };
    },
  };
  return w;
}
const run = (w, opts) => sync.runSync(CFG, w.io, Object.assign({ env: {} }, opts || {}));

test('DASHP sync: the first run pulls everything, fills the seven columns from RevHawk and stores one row per subscription', async () => {
  const w = world([dashpRow(1), dashpRow(2)], [rhRow(1), rhRow(2, { contract_state: 'sent', contract_signed_at: null })]);
  const r = await run(w, { now: '2026-12-30T20:05:00Z' });
  assert.equal(r.mode, 'full');
  assert.equal(w.table.size, 2);
  assert.equal(w.table.get('1').first_name, 'A');
  assert.equal(w.table.get('1').contract_state, 'signed');
  assert.equal(w.table.get('1').collected_since_sale, 39);
  assert.equal(w.table.get('2').contract_state, 'sent');
  assert.equal(w.table.get('1').revhawk_missing, false);
});

test('DASHP sync: a subscription RevHawk has no record of is flagged revhawk_missing, with the seven columns empty', async () => {
  const w = world([dashpRow(1), dashpRow(2)], [rhRow(1)]);
  const r = await run(w);
  assert.equal(r.revhawk_missing, 1);
  assert.equal(w.table.get('2').revhawk_missing, true);
  assert.equal(w.table.get('2').contract_state, null);
  assert.equal(w.table.get('1').revhawk_missing, false);
});

test('DASHP sync: a subscription only RevHawk knows about never gets a row', async () => {
  const w = world([dashpRow(1)], [rhRow(1), rhRow(99)]);
  const r = await run(w);
  assert.equal(w.table.has('99'), false);
  assert.equal(r.only_in_revhawk, 1);
});

test('DASHP sync: a DASHP change does not wipe the RevHawk values already on the row', async () => {
  const w = world([dashpRow(1)], [rhRow(1)]);
  await run(w, { now: '2026-12-30T20:05:00Z' });
  w.feed[0] = dashpRow(1, { subscription_status: 'Frozen', feed_updated_at: '2026-12-30T20:07:00Z' });
  const r = await run(w, { now: '2026-12-30T20:10:00Z', skipRevhawk: true });
  assert.equal(r.mode, 'changed');
  assert.equal(r.dashp_rows, 1);
  assert.equal(w.table.get('1').subscription_status, 'Frozen');
  assert.equal(w.table.get('1').contract_state, 'signed');
  assert.equal(w.table.get('1').first_paid_date, '2026-12-02');
});

test('DASHP sync: a RevHawk change is stored even when DASHP sent nothing new, and unchanged rows are not rewritten', async () => {
  const w = world([dashpRow(1), dashpRow(2)], [rhRow(1), rhRow(2)]);
  await run(w, { now: '2026-12-30T20:05:00Z' });
  w.feed = [];   // nothing changed in DASHP
  w.revhawk = [rhRow(1), rhRow(2, { collected_since_sale: 132.87 })];
  const r = await run(w, { now: '2026-12-30T20:25:00Z' });
  assert.equal(r.dashp_rows, 0);
  assert.equal(r.revhawk_rows_changed, 1);
  assert.equal(r.rows_written, 1);
  assert.equal(w.table.get('2').collected_since_sale, 132.87);
  assert.equal(w.table.get('2').first_name, 'A');
});

test('DASHP sync: the null rule. Once DASHP sends a value for a RevHawk column, the DASHP value wins and RevHawk no longer writes it', async () => {
  const w = world([dashpRow(1)], [rhRow(1, { contract_state: 'sent' })]);
  await run(w, { now: '2026-12-30T20:05:00Z' });
  assert.equal(w.table.get('1').contract_state, 'sent');             // from RevHawk
  w.feed[0] = dashpRow(1, { contract_state: 'signed', feed_updated_at: '2026-12-30T20:20:00Z' });   // DASHP now fills it
  await run(w, { now: '2026-12-30T20:25:00Z' });
  assert.equal(w.table.get('1').contract_state, 'signed');           // DASHP wins
  assert.equal(w.table.get('1').first_paid_date, '2026-12-02');      // the others still come from RevHawk
  w.feed = []; w.revhawk = [rhRow(1, { contract_state: 'none', first_paid_date: '2026-12-03' })];
  await run(w, { now: '2026-12-30T20:45:00Z' });
  assert.equal(w.table.get('1').contract_state, 'signed');           // RevHawk cannot overwrite it
  assert.equal(w.table.get('1').first_paid_date, '2026-12-03');
});

test('DASHP sync: a subscription deleted in FieldRoutes keeps its row and gets deleted_at', async () => {
  const w = world([dashpRow(1)], [rhRow(1)]);
  await run(w, { now: '2026-12-30T20:05:00Z' });
  w.feed[0] = dashpRow(1, { deleted_at: '2026-12-30T20:08:00Z', feed_updated_at: '2026-12-30T20:08:00Z' });
  await run(w, { now: '2026-12-30T20:10:00Z', skipRevhawk: true });
  assert.equal(w.table.get('1').deleted_at, '2026-12-30T20:08:00Z');
  assert.equal(w.table.get('1').contract_state, 'signed');
});

test('DASHP sync: RevHawk being down does not stop DASHP rows from landing, and the fill catches up on the next run', async () => {
  const w = world([dashpRow(1)], [rhRow(1)]);
  w.revhawkDown = true;
  const r = await run(w, { now: '2026-12-30T20:05:00Z' });
  assert.equal(r.ok, true);
  assert.match(r.revhawk_error, /BigQuery is down/);
  assert.equal(w.table.get('1').first_name, 'A');
  assert.equal(w.table.get('1').contract_state, undefined);
  assert.equal(w.table.get('1').revhawk_missing, undefined);          // not flagged missing: RevHawk was never asked
  w.revhawkDown = false; w.feed = [];
  await run(w, { now: '2026-12-30T20:10:00Z' });
  assert.equal(w.table.get('1').contract_state, 'signed');
});

test('DASHP sync: RevHawk is read at most every 15 minutes, not on every 5-minute run', async () => {
  const w = world([dashpRow(1)], [rhRow(1)]);
  await run(w, { now: '2026-12-30T20:00:00Z' });
  await run(w, { now: '2026-12-30T20:05:00Z' });
  await run(w, { now: '2026-12-30T20:10:00Z' });
  assert.equal(w.revhawkQueries, 1);
  await run(w, { now: '2026-12-30T20:15:00Z' });
  assert.equal(w.revhawkQueries, 2);
});

test('DASHP sync: a later run asks DASHP only for changes since the last run, with a 10 minute overlap', async () => {
  const w = world([dashpRow(1)], [rhRow(1)]);
  await run(w, { now: '2026-12-30T20:00:00Z' });
  w.dashpCalls.length = 0;
  await run(w, { now: '2026-12-30T20:05:00Z' });
  const pull = w.dashpCalls.find((c) => c.startsWith('/sales-feed/subscriptions'));
  assert.match(decodeURIComponent(pull), /changed_since=2026-12-30T19:50:00\.000Z/);
});

test('DASHP sync: a pull of many pages follows the cursor to the end and stores every row once', async () => {
  const feed = []; for (let i = 1; i <= 23; i++) feed.push(dashpRow(i));
  const w = world(feed, []); w.pageSize = 5;
  const r = await run(w, { skipRevhawk: true });
  assert.equal(r.dashp_rows, 23);
  assert.equal(w.table.size, 23);
});

test('DASHP sync: the first full load is stored page by page, and a run that runs out of time is carried on by the next', async () => {
  const feed = []; for (let i = 1; i <= 23; i++) feed.push(dashpRow(i));
  const w = world(feed, feed.map((r) => rhRow(Number(r.subscription_id))));
  let ticks = 0; const clock = () => (ticks += 1) * 1000;            // each look at the clock is a second later
  const first = await run(w, { now: '2026-12-30T20:00:00Z', backfillPage: 5, budgetMs: 2500, clock });
  assert.equal(first.complete, false);
  assert.equal(first.backfill_in_progress, true);
  assert.ok(w.table.size > 0 && w.table.size < 23, 'some pages landed, not all: ' + w.table.size);
  assert.equal(first.revhawk_read, false);                              // RevHawk waits until the DASHP load is complete
  const landed = w.table.size;
  let guard = 0, last = first;
  while (!last.complete && guard++ < 20) last = await run(w, { now: '2026-12-30T20:05:00Z', backfillPage: 5, budgetMs: 2500, clock: () => (ticks += 1) * 1000 });
  assert.equal(w.table.size, 23);
  assert.ok(w.table.size > landed);
  assert.equal(w.state.backfill, null);
  assert.equal(w.state.last_pull_started, '2026-12-30T20:00:00.000Z');  // changes are then pulled from when the load BEGAN, so nothing in between is missed
  for (const r of w.table.values()) assert.equal(r.contract_state, 'signed');
});

test('DASHP sync: a RevHawk fill that runs out of time keeps what it wrote and finishes on the next run', async () => {
  const feed = []; for (let i = 1; i <= 12000; i++) feed.push(dashpRow(i));
  const w = world(feed, feed.map((r) => rhRow(Number(r.subscription_id))));
  await run(w, { now: '2026-12-30T20:00:00Z', skipRevhawk: true });
  let ticks = 0;
  const r1 = await run(w, { now: '2026-12-30T20:05:00Z', budgetMs: 3500, clock: () => (ticks += 1) * 1000 });
  assert.equal(r1.complete, false);
  assert.ok(r1.revhawk_rows_written > 0 && r1.revhawk_rows_written < 12000, String(r1.revhawk_rows_written));
  const r2 = await run(w, { now: '2026-12-30T20:10:00Z' });
  assert.equal(r2.complete, true);
  assert.equal(r1.revhawk_rows_written + r2.revhawk_rows_written, 12000);   // nothing written twice, nothing skipped
  assert.equal([...w.table.values()].filter((x) => x.contract_state === 'signed').length, 12000);
});

test('DASHP sync: a dry run writes nothing and remembers nothing', async () => {
  const w = world([dashpRow(1)], [rhRow(1)]);
  const r = await run(w, { dry: true });
  assert.equal(r.dry, true);
  assert.equal(r.dashp_rows, 1);
  assert.equal(w.table.size, 0);
  assert.equal(w.state, null);
});

test('DASHP sync: a full run rewrites every row, DASHP half and RevHawk half', async () => {
  const w = world([dashpRow(1), dashpRow(2)], [rhRow(1), rhRow(2)]);
  await run(w, { now: '2026-12-30T20:00:00Z' });
  w.table.clear();   // someone emptied the table
  const r = await run(w, { now: '2026-12-30T20:20:00Z', full: true });
  assert.equal(r.mode, 'full');
  assert.equal(w.table.size, 2);
  assert.equal(w.table.get('2').contract_state, 'signed');
});

test('DASHP sync: the heartbeat ends on finished with the counts, and never uses the RevHawk sync\'s heartbeat file', async () => {
  const w = world([dashpRow(1)], [rhRow(1)]);
  await run(w);
  const last = w.beats[w.beats.length - 1];
  assert.equal(last.stage, 'finished');
  assert.equal(last.rows_written, 2);
  assert.equal(last.complete, true);
  assert.notEqual(sync.HEARTBEAT_PATH, 'indicators/sync-heartbeat.json');
  assert.match(sync.HEARTBEAT_PATH, /^dashp-sync\//);
  assert.match(sync.STATE_PATH, /^dashp-sync\//);
});

test('DASHP sync: a failed DASHP call stops the run with a clear message and stores nothing', async () => {
  const w = world([dashpRow(1)], [rhRow(1)]);
  w.io.fetch = async () => ({ ok: false, status: 401, json: async () => ({ ok: false, error: 'unauthorized', message: 'Invalid or missing API token' }) });
  await assert.rejects(run(w), /DASHP \/sales-feed\/status returned HTTP 401 unauthorized/);
  assert.equal(w.table.size, 0);
});

test('DASHP sync: the RevHawk query is his own text, limited to the seven columns', () => {
  const { buildFillSQL } = require('../netlify/lib/dashp-sync-revhawk-sql');
  const sql = buildFillSQL('proj', 'ds');
  for (const c of sync.REVHAWK_COLUMNS) assert.match(sql, new RegExp('AS ' + c + '\\b'));
  assert.match(sql, /`proj\.ds\.FieldRoutesSubscription`/);
  assert.doesNotMatch(sql, /office_name|customer_flags/);
  assert.match(buildFillSQL('p', 'd', ['195581', "1' OR '1"]), /IN \('195581'\)/);   // only digits get through
});
