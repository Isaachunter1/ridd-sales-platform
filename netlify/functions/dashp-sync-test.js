// Check the DASHP sync's connections and one subscription, WITHOUT writing
// anything. Safe to call at any time.
//
//   GET /.netlify/functions/dashp-sync-test
//       → can it reach DASHP, how fresh is the feed, what did the last run do
//   GET /.netlify/functions/dashp-sync-test?subscription_id=195581
//       → that subscription three ways: what DASHP sends, what RevHawk would
//         fill, and what dashp_sales_feed holds now, with any differences named
//   Add &revhawk=0 to skip the RevHawk query (it is the slow part).
// Header: x-sync-secret (DASHP_SYNC_SECRET, else REVHAWK_SYNC_SECRET).
const sync = require('../lib/dashp-sync');
const io = require('../lib/dashp-sync-io');

exports.handler = async (event) => {
  if (!io.authorized(event)) return { statusCode: 401, body: 'unauthorized' };
  const q = (event && event.queryStringParameters) || {};
  const out = { ok: true, wrote: 'nothing', checks: {} };
  const check = async (name, fn) => {
    try { out.checks[name] = { ok: true, ...(await fn()) }; }
    catch (e) { out.ok = false; out.checks[name] = { ok: false, error: String((e && e.message) || e).slice(0, 300) }; }
  };

  let cfg = null;
  await check('dashp_config', async () => { cfg = sync.dashpConfig(); return { url: cfg.url }; });
  if (cfg) await check('dashp_status', async () => {
    const s = await sync.dashpGet(cfg, '/sales-feed/status');
    return { feed_built_at: s.feed_built_at, feed_stale: s.feed_stale, mirror_as_of: s.mirror_as_of, mirror_stale: s.mirror_stale, rows: s.rows };
  });
  await check('table', async () => {
    const db = io.supabase();
    const { count, error } = await db.from(sync.TABLE).select('subscription_id', { count: 'exact', head: true });
    if (error) throw new Error(error.message);
    const miss = await db.from(sync.TABLE).select('subscription_id', { count: 'exact', head: true }).eq('revhawk_missing', true);
    return { rows: count, revhawk_missing: miss.error ? null : miss.count };
  });
  await check('last_run', async () => ({ heartbeat: await io.readHeartbeat() }));

  const id = q.subscription_id && /^\d+$/.test(q.subscription_id) ? q.subscription_id : null;
  if (id && cfg) await check('subscription', async () => {
    const fromDashp = (await sync.dashpGet(cfg, '/sales-feed/subscription', { subscription_id: id })).subscription;
    let fromRevhawk = 'skipped';
    if (q.revhawk !== '0') { const rows = await io.queryRevhawk([id]); fromRevhawk = rows[0] || null; }
    const { data, error } = await io.supabase().from(sync.TABLE).select('*').eq('subscription_id', id).maybeSingle();
    if (error) throw new Error(error.message);
    // What the sync would store for this row, against what is stored.
    const wanted = Object.assign({}, fromDashp);
    if (fromRevhawk !== 'skipped') {
      const half = sync.revhawkRowToStore(id, fromDashp.customer_id, fromRevhawk, sync.dashpFilled(fromDashp), null);
      for (const k of sync.REVHAWK_COLUMNS) if (k in half) wanted[k] = half[k];
      wanted.revhawk_missing = half.revhawk_missing;
    }
    const differences = [];
    if (data) for (const k of Object.keys(wanted)) {
      if (fromRevhawk === 'skipped' && sync.REVHAWK_COLUMNS.includes(k)) continue;
      const a = wanted[k] == null ? null : String(wanted[k]), b = data[k] == null ? null : String(data[k]);
      if (k === 'feed_updated_at' || k === 'deleted_at') { if ((a && Date.parse(a)) !== (b && Date.parse(b))) differences.push({ column: k, would_store: wanted[k], stored: data[k] }); continue; }
      if (a !== b && Number(a) !== Number(b)) differences.push({ column: k, would_store: wanted[k], stored: data[k] });
    }
    return { from_dashp: fromDashp, from_revhawk: fromRevhawk, stored: data || null, in_table: !!data, differences };
  });

  return { statusCode: out.ok ? 200 : 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify(out, null, 2) };
};
