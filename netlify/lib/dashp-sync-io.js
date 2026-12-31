// dashp-sync-io.js — the outside world for the DASHP sync: Supabase (the
// dashp_sales_feed table and two small files under dashp-sync/ in the
// reporting bucket) and RevHawk's BigQuery. Kept apart from dashp-sync.js so
// the rules there stay testable.
'use strict';
const zlib = require('zlib');
const { createClient } = require('@supabase/supabase-js');
const sync = require('./dashp-sync');
const { buildFillSQL } = require('./dashp-sync-revhawk-sql');

function supabase() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required');
  return createClient(url, key, { auth: { persistSession: false } });
}

async function readJsonFile(db, path, gz) {
  const { data, error } = await db.storage.from(sync.BUCKET).download(path);
  if (error || !data) return null;                       // not written yet
  const buf = Buffer.from(await data.arrayBuffer());
  return JSON.parse((gz ? zlib.gunzipSync(buf) : buf).toString('utf8'));
}
async function writeJsonFile(db, path, obj, gz) {
  const body = gz ? zlib.gzipSync(Buffer.from(JSON.stringify(obj))) : Buffer.from(JSON.stringify(obj));
  const { error } = await db.storage.from(sync.BUCKET).upload(path, body, { contentType: gz ? 'application/gzip' : 'application/json', upsert: true });
  if (error) throw new Error('could not write ' + path + ': ' + error.message);
}

// RevHawk's BigQuery, through the helpers revhawk-sync-background.js already
// exports for sibling workers (exports._bq). That file is only read, never changed.
async function queryRevhawk(onlyIds) {
  const bq = require('../functions/revhawk-sync-background')._bq;
  const token = await bq.getAccessToken();
  return bq.queryObjects(token, buildFillSQL(bq.PROJECT, bq.DATASET, onlyIds));
}

function makeIo() {
  const db = supabase();
  return {
    loadState: () => readJsonFile(db, sync.STATE_PATH, true),
    saveState: (state) => writeJsonFile(db, sync.STATE_PATH, state, true),
    // A heartbeat failure must never stop a run.
    heartbeat: async (obj) => {
      try { await writeJsonFile(db, sync.HEARTBEAT_PATH, Object.assign({ at: new Date().toISOString() }, obj), false); }
      catch (e) { console.warn('[dashp-sync] heartbeat write failed', e && e.message); }
    },
    upsert: async (rows) => {
      const { error } = await db.from(sync.TABLE).upsert(rows, { onConflict: 'subscription_id', returning: 'minimal' });
      if (error) throw new Error('dashp_sales_feed upsert failed: ' + error.message);
    },
    queryRevhawk: () => queryRevhawk(),
  };
}

const readHeartbeat = () => readJsonFile(supabase(), sync.HEARTBEAT_PATH, false);

// The shared-secret gate the RevHawk worker uses, for this sync's own triggers.
// DASHP_SYNC_SECRET if set, else REVHAWK_SYNC_SECRET; open when neither is set.
function syncSecret() { return process.env.DASHP_SYNC_SECRET || process.env.REVHAWK_SYNC_SECRET || ''; }
function authorized(event) {
  const need = syncSecret();
  if (!need) return true;
  const h = (event && event.headers) || {};
  return (h['x-sync-secret'] || h['X-Sync-Secret'] || '') === need;
}

module.exports = { supabase, makeIo, queryRevhawk, readHeartbeat, readJsonFile, syncSecret, authorized };
