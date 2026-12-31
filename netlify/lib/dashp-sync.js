// dashp-sync.js — the logic of the DASHP sync, shared by the four
// dashp-sync-* functions. Everything here is plain functions with what they
// need passed in, so the rules can be tested without Netlify, Supabase,
// BigQuery or the network.
//
// What the sync does, every run:
//   1. PULL    the subscription snapshot from DASHP (/sales-feed/subscriptions):
//              only rows changed since the last run, or everything on the first.
//   2. HYDRATE each row with the seven columns only RevHawk has today.
//   3. FLAG    rows RevHawk has no record of (revhawk_missing).
//   4. STORE   into public.dashp_sales_feed. Nothing else is written.
//
// THE NULL RULE. DASHP sends null for a column it cannot fill. A column is
// filled from RevHawk only where DASHP sent null. When DASHP starts sending a
// value, the DASHP value wins from the next run on, with no change here.
//
// WHAT THIS NEVER TOUCHES: sales, unlogged_sales, reporting_uploads, the
// snapshots/ files, the roster and list tables, indicators/sync-heartbeat.json,
// Slack. Its own two files live under dashp-sync/ in the reporting bucket.
'use strict';
const crypto = require('crypto');

const TABLE = 'dashp_sales_feed';
const BUCKET = 'reporting';
const HEARTBEAT_PATH = 'dashp-sync/heartbeat.json';   // NOT indicators/sync-heartbeat.json: that one gates the RevHawk scheduler
const STATE_PATH = 'dashp-sync/state.json.gz';

// The seven columns RevHawk fills, in a fixed order (the order is part of the hash).
const REVHAWK_COLUMNS = [
  'subscription_cancellation_reason', 'save_reason', 'save_called',
  'first_paid_date', 'collected_since_sale', 'contract_signed_at', 'contract_state',
];
// Columns DASHP's routes return that are not columns of dashp_sales_feed.
const NOT_STORED = [];
const PULL_LIMIT = 5000;
const PULL_OVERLAP_MS = 10 * 60000;     // look back this far before the last pull's start
const MAX_PAGES = 60;                   // 60 × 5,000 rows: far above the feed's size; stops a runaway loop
const WRITE_CHUNK = 500;
// A Netlify background function is stopped at 15 minutes. A run stops taking on
// new work well before that, saves where it got to, and the next run carries on.
const TIME_BUDGET_MS = 10 * 60000;
const BACKFILL_PAGE = 2000;             // rows per request during the first full load: small pieces, each stored before the next is fetched

const blank = (v) => v === null || v === undefined || v === '';

// ─── Config ──────────────────────────────────────────────────────────────────
// The DASHP API base URL and read token. The first name that is set wins, so
// the sync can share whatever the app's existing DASHP wrapper already uses.
function dashpConfig(env = process.env) {
  const url = env.DASHP_SALES_FEED_URL || env.DASHP_API_URL || env.DASHP_API_BASE_URL || env.DASHP_API_BASE || env.SALES_APP_API_URL || '';
  const token = env.DASHP_SALES_FEED_TOKEN || env.DASHP_API_TOKEN || env.DASHP_READ_TOKEN || env.SALES_APP_API_TOKEN || '';
  if (!url || !token) throw new Error('DASHP API not configured: set DASHP_API_URL and DASHP_API_TOKEN (the read token)');
  return { url: url.replace(/\/+$/, ''), token };
}
function revhawkEveryMs(env = process.env) {
  const n = Number(env.DASHP_SYNC_REVHAWK_EVERY_MIN);
  return (Number.isFinite(n) && n >= 0 ? n : 15) * 60000;
}

// ─── DASHP ───────────────────────────────────────────────────────────────────
async function dashpGet(cfg, path, params, fetchImpl = fetch) {
  const qs = Object.entries(params || {}).filter(([, v]) => !blank(v)).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const res = await fetchImpl(`${cfg.url}${path}${qs ? '?' + qs : ''}`, { headers: { 'X-API-Token': cfg.token } });
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || !body || body.ok !== true) {
    throw new Error(`DASHP ${path} returned HTTP ${res.status}${body && body.error ? ' ' + body.error : ''}${body && body.message ? ': ' + body.message : ''}`);
  }
  return body.data;
}

// One page of the snapshot: rows changed since `changedSince` (null = everything),
// after `cursor`. Returns { rows, next_cursor, feed_built_at, feed_stale }.
function pullPage(cfg, changedSince, cursor, limit, fetchImpl = fetch) {
  return dashpGet(cfg, '/sales-feed/subscriptions', { changed_since: changedSince, cursor, limit }, fetchImpl);
}

// ─── The null rule ───────────────────────────────────────────────────────────
// A DASHP row, ready to store. A RevHawk column DASHP sent as null is LEFT OUT,
// so storing the row does not wipe the RevHawk value already there. A RevHawk
// column DASHP sent a value for is kept: DASHP wins.
function dashpRowToStore(row, syncedAt) {
  const out = {};
  for (const k of Object.keys(row)) {
    if (NOT_STORED.includes(k)) continue;
    if (REVHAWK_COLUMNS.includes(k) && blank(row[k])) continue;
    out[k] = row[k];
  }
  out.synced_at = syncedAt;
  return out;
}
// Which RevHawk columns DASHP filled on this row (none, today).
function dashpFilled(row) {
  return REVHAWK_COLUMNS.filter((k) => !blank(row[k]));
}

// The RevHawk half of a row. rh is RevHawk's row for the subscription, or
// null when RevHawk has no record of it. Columns DASHP filled are left out.
// customer_id rides along only because the table requires it on every write.
function revhawkRowToStore(subscriptionId, customerId, rh, filledByDashp, checkedAt) {
  const out = { subscription_id: String(subscriptionId), customer_id: String(customerId) };
  for (const k of REVHAWK_COLUMNS) {
    if (filledByDashp && filledByDashp.includes(k)) continue;
    out[k] = rh && !blank(rh[k]) ? rh[k] : null;
  }
  out.revhawk_missing = !rh;
  out.revhawk_checked_at = checkedAt;
  return out;
}
// Same RevHawk values → same hash, so a row is only written again when
// something RevHawk says about it changed. 'missing' when RevHawk has no row.
function revhawkHash(rh) {
  if (!rh) return 'missing';
  return crypto.createHash('sha1').update(JSON.stringify(REVHAWK_COLUMNS.map((k) => (blank(rh[k]) ? null : rh[k])))).digest('base64').slice(0, 12);
}

// ─── State ───────────────────────────────────────────────────────────────────
// What the sync remembers between runs, one small gzipped file:
//   last_pull_started   the next pull asks DASHP for changes since this (minus an overlap)
//   last_revhawk_at     when RevHawk was last read
//   subs                { subscription_id: [customer_id, revhawk hash or null, [columns DASHP filled]] }
//   backfill            { started_at, cursor, rows } while the first full load is still in progress
function emptyState() { return { version: 1, last_pull_started: null, last_revhawk_at: null, backfill: null, subs: {} }; }

// Fold a DASHP pull into the state. Returns the rows to store.
function applyPull(state, rows, syncedAt) {
  const toStore = [];
  for (const r of rows) {
    const id = String(r.subscription_id);
    const prev = state.subs[id];
    const filled = dashpFilled(r);
    // If DASHP has started filling a column, forget the RevHawk hash so the
    // RevHawk half is rewritten without that column.
    const filledChanged = prev && JSON.stringify(prev[2] || []) !== JSON.stringify(filled);
    state.subs[id] = [String(r.customer_id), prev && !filledChanged ? prev[1] : null, filled.length ? filled : undefined];
    toStore.push(dashpRowToStore(r, syncedAt));
  }
  return toStore;
}

// Compare RevHawk's rows with what was last stored. Returns the RevHawk halves
// to store, and counts. Only subscriptions the DASHP feed has are considered:
// a subscription only RevHawk knows about never gets a row here.
// Nothing is remembered here: a row's new hash (in `hashes`) is recorded by the
// caller only once that row has actually been written.
function applyRevhawk(state, revhawkRows, checkedAt) {
  const bySub = new Map();
  for (const r of revhawkRows) if (!blank(r.subscription_id)) bySub.set(String(r.subscription_id), r);
  const toStore = [], hashes = new Map();
  let missing = 0;
  for (const id of Object.keys(state.subs)) {
    const s = state.subs[id];
    const rh = bySub.get(id) || null;
    if (!rh) missing++;
    const h = revhawkHash(rh);
    if (s[1] === h) continue;
    toStore.push(revhawkRowToStore(id, s[0], rh, s[2], checkedAt));
    hashes.set(id, h);
  }
  return { toStore, hashes, missing, revhawk_rows: bySub.size, only_in_revhawk: [...bySub.keys()].filter((id) => !state.subs[id]).length };
}

// A bulk upsert needs every row in one request to have the same columns.
function groupByColumns(rows) {
  const groups = new Map();
  for (const r of rows) {
    const sig = Object.keys(r).sort().join(',');
    if (!groups.has(sig)) groups.set(sig, []);
    groups.get(sig).push(r);
  }
  return [...groups.values()];
}

// ─── The run ─────────────────────────────────────────────────────────────────
// io is everything that touches the outside world, so a test can stand in for it:
//   io.loadState() → state or null          io.saveState(state)
//   io.heartbeat(obj)                        io.upsert(rows)   (same columns in every row)
//   io.queryRevhawk() → rows                 io.fetch          (optional)
// opts: { full, dry, skipRevhawk, now, clock, budgetMs, backfillPage }
//
// Built to be stopped at any moment. Every page from DASHP is stored before the
// next is fetched, and the place it reached is saved after each one. The first
// full load is done in small pages and simply carries on in the next run if
// this one runs out of time. Rows are upserts, so storing one twice is harmless.
async function runSync(cfg, io, opts = {}) {
  const startedAt = new Date(opts.now || Date.now()).toISOString();
  const clock = opts.clock || Date.now;
  const t0 = clock();
  const budget = opts.budgetMs == null ? TIME_BUDGET_MS : opts.budgetMs;
  const outOfTime = () => clock() - t0 >= budget;
  const stage = (name, extra) => io.heartbeat(Object.assign({ stage: name, started_at: startedAt }, extra || {}));
  await stage('started');

  let state = (await io.loadState()) || emptyState();
  // A full run starts from nothing: every DASHP row and every RevHawk half is written again.
  if (opts.full) state = emptyState();
  const backfilling = !state.last_pull_started;
  if (backfilling && !state.backfill) state.backfill = { started_at: startedAt, cursor: null, rows: 0 };
  const since = backfilling ? null : new Date(Date.parse(state.last_pull_started) - PULL_OVERLAP_MS).toISOString();
  const pageSize = backfilling ? (opts.backfillPage || BACKFILL_PAGE) : PULL_LIMIT;

  const store = async (rows) => {
    let n = 0;
    for (const group of groupByColumns(rows)) {
      for (let i = 0; i < group.length; i += WRITE_CHUNK) { const part = group.slice(i, i + WRITE_CHUNK); await io.upsert(part); n += part.length; }
    }
    return n;
  };

  // 1. Pull from DASHP, one page at a time. Each page is stored, then dropped.
  const status = await dashpGet(cfg, '/sales-feed/status', null, io.fetch);
  if (status.feed_stale) console.warn('[dashp-sync] DASHP reports the feed as stale (last built ' + status.feed_built_at + '); pulling anyway');
  let cursor = backfilling ? state.backfill.cursor : null;
  let dashpCount = 0, written = 0, pages = 0, pullDone = false;
  while (!pullDone) {
    if (pages >= MAX_PAGES * 3) throw new Error('DASHP pull did not finish in ' + pages + ' pages');
    const d = await pullPage(cfg, since, cursor, pageSize, io.fetch);
    pages += 1;
    const rows = applyPull(state, d.rows, startedAt);
    dashpCount += rows.length;
    cursor = d.next_cursor;
    pullDone = !cursor;
    if (!opts.dry) {
      written += await store(rows);
      if (backfilling) { state.backfill.cursor = cursor; state.backfill.rows += rows.length; }
      // A changes-only pull is remembered only when it finishes; a backfill remembers every page.
      if (backfilling || pullDone) {
        if (pullDone) { state.last_pull_started = backfilling ? state.backfill.started_at : startedAt; state.backfill = null; }
        await io.saveState(state);
      }
    }
    await stage(backfilling ? 'backfilling' : 'pulling', { page: pages, rows: backfilling && state.backfill ? state.backfill.rows : dashpCount });
    if (!pullDone && outOfTime()) break;
  }

  // 2 and 3. Hydrate from RevHawk and flag what it is missing. Only once the
  // DASHP side is complete, and only if there is time left. RevHawk is read at
  // most every DASHP_SYNC_REVHAWK_EVERY_MIN minutes (default 15).
  const revhawkWanted = pullDone && !opts.skipRevhawk && (!state.last_revhawk_at
    || Date.parse(startedAt) - Date.parse(state.last_revhawk_at) >= revhawkEveryMs(opts.env));
  const revhawkDue = revhawkWanted && !outOfTime();
  let rh = { toStore: [], hashes: new Map(), missing: null, revhawk_rows: null, only_in_revhawk: null };
  let revhawkError = null, revhawkWritten = 0, revhawkDone = false;
  if (revhawkDue) {
    try {
      await stage('revhawk-query');
      rh = applyRevhawk(state, await io.queryRevhawk(), startedAt);
      await stage('revhawk-writing', { revhawk_rows: rh.revhawk_rows, missing: rh.missing, to_write: rh.toStore.length });
      revhawkDone = true;
      if (!opts.dry) {
        // In pieces: each piece's rows are remembered as written only after they are.
        const PIECE = WRITE_CHUNK * 10;
        for (let i = 0; i < rh.toStore.length; i += PIECE) {
          if (i > 0 && outOfTime()) { revhawkDone = false; break; }
          const piece = rh.toStore.slice(i, i + PIECE);
          revhawkWritten += await store(piece);
          for (const r of piece) state.subs[r.subscription_id][1] = rh.hashes.get(r.subscription_id);
          await io.saveState(state);
        }
        // Only a complete pass counts as "RevHawk was read"; an unfinished one is picked up next run.
        if (revhawkDone) { state.last_revhawk_at = startedAt; await io.saveState(state); }
      }
    } catch (e) {
      // RevHawk being down must not stop DASHP's rows from landing. The
      // RevHawk columns simply keep their last values until it is back.
      revhawkDone = false;
      revhawkError = String((e && e.message) || e).slice(0, 300);
      console.warn('[dashp-sync] RevHawk fill skipped this run:', revhawkError);
    }
  }

  const summary = {
    stage: 'finished', ok: true, dry: !!opts.dry, started_at: startedAt, finished_at: new Date().toISOString(),
    seconds: Math.round((clock() - t0) / 100) / 10,
    mode: backfilling ? 'full' : 'changed', since,
    // complete: false means this run ran out of time and the next one carries on from where it stopped.
    complete: pullDone && (!revhawkWanted || revhawkDone || !!revhawkError),
    backfill_in_progress: !!state.backfill, backfill_rows_so_far: state.backfill ? state.backfill.rows : null,
    dashp_rows: dashpCount, dashp_pages: pages, dashp_feed_built_at: status.feed_built_at, dashp_feed_stale: !!status.feed_stale,
    revhawk_read: revhawkDue && !revhawkError, revhawk_error: revhawkError,
    revhawk_rows_changed: rh.toStore.length, revhawk_rows_written: revhawkWritten, revhawk_missing: rh.missing, only_in_revhawk: rh.only_in_revhawk,
    rows_written: written + revhawkWritten, subscriptions_known: Object.keys(state.subs).length,
  };
  await io.heartbeat(summary);
  return summary;
}

module.exports = {
  TABLE, BUCKET, HEARTBEAT_PATH, STATE_PATH, REVHAWK_COLUMNS,
  dashpConfig, dashpGet, pullPage, dashpRowToStore, dashpFilled, revhawkRowToStore, revhawkHash,
  emptyState, applyPull, applyRevhawk, groupByColumns, runSync,
};
