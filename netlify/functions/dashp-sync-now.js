// Run the DASHP sync right now, by hand. Fires the background worker and
// returns at once; the result shows up in the heartbeat (GET this function to
// read it).
//
//   GET  /.netlify/functions/dashp-sync-now            the last run's heartbeat
//   POST /.netlify/functions/dashp-sync-now            start a run (changes only)
//   POST /.netlify/functions/dashp-sync-now?full=1     start a run that pulls everything from DASHP
//   POST /.netlify/functions/dashp-sync-now?dry=1      start a run that writes nothing
// Header on every call: x-sync-secret (DASHP_SYNC_SECRET, else REVHAWK_SYNC_SECRET).
const io = require('../lib/dashp-sync-io');

exports.handler = async (event) => {
  if (!io.authorized(event)) return { statusCode: 401, body: 'unauthorized' };
  const json = (code, obj) => ({ statusCode: code, headers: { 'content-type': 'application/json' }, body: JSON.stringify(obj) });
  if (event.httpMethod === 'GET') return json(200, { heartbeat: await io.readHeartbeat() });
  if (event.httpMethod !== 'POST') return json(405, { error: 'use GET or POST' });

  const hb = await io.readHeartbeat().catch(() => null);
  if (hb && hb.stage && !/^(finished|failed)$/.test(String(hb.stage)) && hb.at && (Date.now() - Date.parse(hb.at)) < 14 * 60000) {
    return json(409, { error: 'a run is already in progress', heartbeat: hb });
  }
  const base = process.env.URL || process.env.DEPLOY_PRIME_URL || process.env.DEPLOY_URL;
  if (!base) return json(500, { error: 'no site URL available' });
  const q = event.queryStringParameters || {};
  const qs = ['full', 'dry'].filter((k) => q[k] === '1').map((k) => k + '=1').join('&');
  const res = await fetch(base + '/.netlify/functions/dashp-sync-background' + (qs ? '?' + qs : ''), { method: 'POST', headers: { 'x-sync-secret': io.syncSecret() } });
  return json(res.ok || res.status === 202 ? 202 : 502, { started: res.ok || res.status === 202, kick_status: res.status, options: qs || 'changes only', check: 'GET this function for the heartbeat' });
};
