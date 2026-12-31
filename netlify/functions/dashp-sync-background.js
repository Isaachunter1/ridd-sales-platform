// DASHP → dashp_sales_feed sync (BACKGROUND function, 15-minute budget).
//
// Pulls the subscription snapshot from DASHP, fills the seven columns only
// RevHawk has, flags subscriptions RevHawk is missing, and stores the result in
// public.dashp_sales_feed. That table is the ONLY thing it writes, apart from
// its own two files under dashp-sync/ in the reporting bucket.
//
// It runs BESIDE revhawk-sync-background.js and changes nothing that one does:
// no reporting_uploads row, no snapshot file, no write to sales or any other
// table, and its own heartbeat file (never indicators/sync-heartbeat.json,
// which gates the RevHawk scheduler).
//
// Fired by dashp-sync-scheduled.js every 5 minutes, or by dashp-sync-now.js.
// POST options (query string): ?full=1  pull everything from DASHP, not just changes
//                              ?dry=1   do everything except write
//
// ───────────────────────────── SETUP (one-time) ─────────────────────────────
// Netlify → Site settings → Environment variables:
//   DASHP_API_URL    = the DASHP sales-app-api base URL (no trailing slash)
//   DASHP_API_TOKEN  = its READ token
// Already present: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and the GCP_SA_* /
// REVHAWK_* variables revhawk-sync-background.js uses.
// Optional: DASHP_SYNC_SECRET (else REVHAWK_SYNC_SECRET is used as the gate),
//           DASHP_SYNC_REVHAWK_EVERY_MIN (how often RevHawk is read; default 15).
// The table comes from dashp_sales_feed.sql (already run).
const sync = require('../lib/dashp-sync');
const io = require('../lib/dashp-sync-io');

exports.handler = async (event) => {
  if (!io.authorized(event)) return { statusCode: 401, body: 'unauthorized' };
  const q = (event && event.queryStringParameters) || {};
  let world;
  try {
    world = io.makeIo();
    const summary = await sync.runSync(sync.dashpConfig(), world, { full: q.full === '1', dry: q.dry === '1' });
    console.log('[dashp-sync] finished', JSON.stringify(summary));
    return { statusCode: 200, body: JSON.stringify(summary) };
  } catch (e) {
    const message = String((e && e.message) || e);
    console.error('[dashp-sync] failed', e);
    if (world) await world.heartbeat({ stage: 'failed', ok: false, error: message.slice(0, 500) });
    return { statusCode: 500, body: message };
  }
};
