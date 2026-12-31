// Run the DASHP sync on your own machine, without deploying anything.
// From the root of the sales app repo:
//
//   node scripts/dashp-sync-local.js test                 check connections; writes nothing
//   node scripts/dashp-sync-local.js test 195581          one subscription three ways; writes nothing
//   node scripts/dashp-sync-local.js dry                  a whole run that stores no rows
//   node scripts/dashp-sync-local.js run                  a real run (changes only; the first one is the full load)
//   node scripts/dashp-sync-local.js full                 a real run that reloads everything
//   node scripts/dashp-sync-local.js status               the last run's heartbeat
//   node scripts/dashp-sync-local.js revhawk-only         ids RevHawk has that the DASHP feed does not; writes nothing
//
// It calls the same code Netlify would, with no 15-minute limit. It needs these
// in a .env file in the repo root (or already set in your shell):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY     the SALES APP database
//   DASHP_API_URL, DASHP_API_TOKEN              the DASHP sales-app-api and its read token
//   GCP_SA_JSON  (or GCP_SA_EMAIL + GCP_SA_PRIVATE_KEY), REVHAWK_PROJECT_ID, REVHAWK_DATASET, GCP_JOB_PROJECT
//                                               only for the RevHawk fill; "test" and "dry" still work
//                                               without them and report RevHawk as skipped or failed
'use strict';
const fs = require('fs');
const path = require('path');

// Minimal .env loader; values already in the environment win.
for (const file of [path.join(process.cwd(), '.env'), path.join(process.cwd(), '.env.local')]) {
  let raw; try { raw = fs.readFileSync(file, 'utf8'); } catch { continue; }
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim(); if (!t || t[0] === '#') continue;
    const i = t.indexOf('='); if (i === -1) continue;
    const k = t.slice(0, i).trim(); let v = t.slice(i + 1).trim();
    if ((v[0] === '"' && v.endsWith('"')) || (v[0] === "'" && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[k]) process.env[k] = v;
  }
}

const fn = (name) => require(path.join(__dirname, '..', 'netlify', 'functions', name)).handler;
const secret = process.env.DASHP_SYNC_SECRET || process.env.REVHAWK_SYNC_SECRET || '';
const event = (method, query) => ({ httpMethod: method, headers: { 'x-sync-secret': secret }, queryStringParameters: query || {} });

(async () => {
  const [mode, arg] = process.argv.slice(2);
  const t0 = Date.now();
  let res;
  if (mode === 'test') res = await fn('dashp-sync-test')(event('GET', arg ? { subscription_id: arg } : {}));
  else if (mode === 'revhawk-only') {
    const io = require(path.join(__dirname, '..', 'netlify', 'lib', 'dashp-sync-io'));
    const state = await io.makeIo().loadState();
    if (!state || !state.subs) { console.error('No saved state yet. Do a real run first.'); process.exit(1); }
    const rows = await io.queryRevhawk();
    const ids = [...new Set(rows.map((r) => String(r.subscription_id)))].filter((id) => id && id !== 'null' && !state.subs[id]);
    ids.sort((a, b) => Number(b) - Number(a));
    const out = path.join(process.cwd(), 'revhawk-only-ids.txt');
    fs.writeFileSync(out, ids.join(',\n') + '\n');
    console.log(`RevHawk subscriptions: ${rows.length}`);
    console.log(`Only in RevHawk: ${ids.length}  (highest id ${ids[0]}, lowest ${ids[ids.length - 1]})`);
    console.log(`All of them written to ${out}`);
    console.log('\nNewest 40, ready to paste into SQL:\n' + ids.slice(0, 40).join(','));
    console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    process.exit(0);
  }
  else if (mode === 'status') res = await fn('dashp-sync-now')(event('GET'));
  else if (mode === 'dry') res = await fn('dashp-sync-background')(event('POST', { dry: '1' }));
  else if (mode === 'run') res = await fn('dashp-sync-background')(event('POST'));
  else if (mode === 'full') res = await fn('dashp-sync-background')(event('POST', { full: '1' }));
  else { console.error('usage: node scripts/dashp-sync-local.js <test [subscription_id] | dry | run | full | status | revhawk-only>'); process.exit(1); }
  let body = res.body; try { body = JSON.stringify(JSON.parse(res.body), null, 2); } catch { /* plain text */ }
  console.log(body);
  console.log(`\nHTTP ${res.statusCode} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  process.exit(res.statusCode >= 400 ? 1 : 0);
})().catch((e) => { console.error('Fatal:', e); process.exit(1); });
