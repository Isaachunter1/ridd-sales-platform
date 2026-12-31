// Trigger for the DASHP sync. The schedule is set in netlify.toml:
//
//   [functions."dashp-sync-scheduled"]
//     schedule = "*/5 * * * *"
//
// It only fires the background worker (dashp-sync-background, 15-minute
// budget) and returns. Runs around the clock: the DASHP feed is built every 5
// minutes day and night, and RevHawk is read at most every 15 minutes.
//
// It reads and writes ONLY the DASHP sync's own heartbeat
// (dashp-sync/heartbeat.json). It never looks at /api/sync-status or
// indicators/sync-heartbeat.json, so it cannot make the RevHawk sync skip a run,
// and the RevHawk scheduler cannot make this one skip.
const io = require('../lib/dashp-sync-io');

const STILL_RUNNING_MS = 14 * 60000;   // same rule as the RevHawk scheduler: never stack a second worker

exports.handler = async () => {
  const base = process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.DEPLOY_URL;
  if (!base) return { statusCode: 500, body: 'no site URL available' };
  try {
    const hb = await io.readHeartbeat();
    if (hb && hb.stage && !/^(finished|failed)$/.test(String(hb.stage)) && hb.at && (Date.now() - Date.parse(hb.at)) < STILL_RUNNING_MS) {
      console.log('[dashp-sync-scheduled] previous run still going (' + hb.stage + ') — skipping this tick');
      return { statusCode: 200, body: 'previous run still in progress — skipped' };
    }
  } catch (e) { /* status unknown — kick anyway */ }
  try {
    const res = await fetch(base + '/.netlify/functions/dashp-sync-background', { method: 'POST', headers: { 'x-sync-secret': io.syncSecret() } });
    console.log('[dashp-sync-scheduled] kick -> HTTP', res.status);
    if (!res.ok && res.status !== 202) throw new Error('kick returned HTTP ' + res.status);
  } catch (e) {
    // Logged only. This sync feeds nothing live yet, so it does not page Slack.
    console.error('[dashp-sync-scheduled] trigger failed', e);
    return { statusCode: 500, body: 'dashp sync could not start: ' + String((e && e.message) || e) };
  }
  return { statusCode: 200, body: 'dashp sync triggered' };
};
