// ── Deleted-in-FieldRoutes scan (per Isaac, Sep 2026) ────────────────────────
// RevHawk's mirror is incremental: when an account is deleted inside
// FieldRoutes the mirror simply stops receiving updates for it and the row
// lives on forever — Luz María Alonso Partida (#175864), Corey Santos
// (#155572), Angie Sanchez (#154620) all showed as Active accounts in the
// app months after they were gone from the CRM. The orphan rule only
// catches subs whose CUSTOMER row vanished, which is rare.
//
// This worker asks FieldRoutes directly which customer ids still exist:
// every customer id in the mirror is sent through customer/search in
// batches, and any id FieldRoutes no longer returns is "deleted". The
// result goes to app_settings.crm_deleted so the app excludes them app-wide
// and shows them as their own step on the Retention tab.
//
// Cost: ~1 API call per 1,000 customers (≈90 calls nightly). Safety: a batch
// that errors or comes back empty is SKIPPED (never marked deleted) — the
// list only shrinks or grows from batches FieldRoutes answered cleanly.

const { createClient } = require('@supabase/supabase-js');
const { applyFieldRoutesEnv, fieldRoutesBase } = require('../lib/integrations.js');
const { requireSyncSecret } = require('../lib/sync-gate.js');
const { _bq } = require('./revhawk-sync-background.js');

function frBase() { return fieldRoutesBase(); }
async function fr(endpoint, params) {
  const q = new URLSearchParams({
    authenticationKey: process.env.FIELDROUTES_AUTH_KEY || '',
    authenticationToken: process.env.FIELDROUTES_AUTH_TOKEN || '',
  });
  for (const [k, v] of Object.entries(params || {})) q.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  if (Array.isArray(fr.officeIDs) && fr.officeIDs.length && !(params && 'officeIDs' in params) && !/^office\//.test(endpoint)) q.set('officeIDs', JSON.stringify(fr.officeIDs));
  let res, txt;
  for (let attempt = 0; ; attempt++) {
    res = await fetch(frBase() + endpoint + '?' + q.toString());
    txt = await res.text();
    const limited = res.status === 429 || /too many requests|rate limit/i.test(txt.slice(0, 300));
    if (!limited || attempt >= 2) break;
    fr.rateLimited = (fr.rateLimited || 0) + 1;
    await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
  }
  let json; try { json = JSON.parse(txt); } catch (e) { throw new Error(endpoint + ': non-JSON response (' + res.status + '): ' + txt.slice(0, 120)); }
  if (json.success === false || (json.errorMessage && json.errorMessage !== '')) throw new Error(endpoint + ': ' + (json.errorMessage || 'request failed'));
  return json;
}
fr.rateLimited = 0;
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

exports.handler = async (event) => {
  const started = Date.now();
  const _gate = requireSyncSecret(event); if (_gate) return _gate;
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !SERVICE_ROLE) return { statusCode: 500, body: 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required' };
  try { await applyFieldRoutesEnv(createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })); } catch (e) { /* env fallback */ }
  // FieldRoutes' own delete events (per Isaac, Dec 16 2026): RevHawk now publishes FieldRoutesCustomerDeletion, one row per customer
  // FieldRoutes deleted. That is the record itself, not a guess from "the API no longer returns it", so it is read first and kept
  // under its own key; the app uses it ahead of the API check below. Needs only BigQuery, so it runs even without FieldRoutes keys.
  // Never treat a customer as deleted when the money or the work says they were real (per Isaac, Dec 16 2026: "we should
  // never delete a customer with a completed initial OR a paid invoice that never got a first service either"). Protected:
  // a completed initial appointment, or successful payments that net above zero, or a ticket with something paid on it.
  // Applies to both lists below. If this lookup fails, the delete-event list is not published tonight (yesterday's stays).
  let protectIds = new Set(), protectOk = false;
  try {
    const tokenP = await _bq.getAccessToken();
    const TP = (n) => '`' + _bq.PROJECT + '.' + _bq.DATASET + '.' + n + '`';
    const pr = await _bq.queryObjects(tokenP, 'WITH d AS (SELECT DISTINCT CAST(fieldRoutes_customerID AS STRING) cid FROM ' + TP('FieldRoutesCustomerDeletion') + ' WHERE fieldRoutes_customerID IS NOT NULL) '
      + 'SELECT cid FROM d WHERE cid IN (SELECT CAST(fieldRoutes_customerID AS STRING) FROM ' + TP('FieldRoutesAppointment') + " WHERE fieldRoutes_isInitial = '1' AND fieldRoutes_status = '1') "
      + 'OR cid IN (SELECT CAST(fieldRoutes_customerID AS STRING) FROM ' + TP('FieldRoutesPayment') + " WHERE fieldRoutes_status = '1' GROUP BY 1 HAVING SUM(SAFE_CAST(fieldRoutes_amount AS FLOAT64)) > 0) "
      + 'OR cid IN (SELECT CAST(fieldRoutes_customerID AS STRING) FROM ' + TP('FieldRoutesTicket') + " WHERE fieldRoutes_active = '1' AND SAFE_CAST(fieldRoutes_total AS FLOAT64) > 0 AND SAFE_CAST(fieldRoutes_balance AS FLOAT64) < SAFE_CAST(fieldRoutes_total AS FLOAT64))");
    protectIds = new Set(pr.map(r => String(r.cid || '').trim()).filter(Boolean)); protectOk = true;
    console.log('[crm-deleted] protected from deletion (completed initial or paid):', protectIds.size);
  } catch (e) { console.warn('[crm-deleted] protection lookup failed:', String(e && e.message || e).slice(0, 160)); }
  try {
    if (!protectOk) throw new Error('protection lookup failed, delete events not published tonight');
    const supabaseEv = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const tokenEv = await _bq.getAccessToken();
    const evRows = await _bq.queryObjects(tokenEv, 'SELECT CAST(fieldRoutes_customerID AS STRING) AS id, MIN(deletedAt) AS at FROM `' + _bq.PROJECT + '.' + _bq.DATASET + '.FieldRoutesCustomerDeletion` WHERE fieldRoutes_customerID IS NOT NULL GROUP BY id');
    const evIds = [...new Set(evRows.map(r => String(r.id || '').trim()).filter(x => /^\d+$/.test(x) && !protectIds.has(x)))].sort((a, b) => Number(a) - Number(b));
    const evAt = evRows.map(r => { const v = r.at && (r.at.value || r.at); const t = v ? Date.parse(String(v)) : NaN; return Number.isFinite(t) ? t : 0; });
    // Safety: an empty or collapsed answer never replaces a good list (a broken view must not un-delete anyone).
    const { data: prevEv } = await supabaseEv.from('app_settings').select('value').eq('key', 'crm_deleted_events').maybeSingle();
    const prevN = prevEv && prevEv.value && Array.isArray(prevEv.value.ids) ? prevEv.value.ids.length : 0;
    if (evIds.length && evIds.length >= prevN * 0.9) {
      const { error: evErr } = await supabaseEv.from('app_settings').upsert({ key: 'crm_deleted_events', value: { ids: evIds, built_at: new Date().toISOString(), last_deleted: evAt.length ? new Date(Math.max(...evAt)).toISOString() : null, source: 'RevHawk FieldRoutesCustomerDeletion' } }, { onConflict: 'key' });
      if (evErr) console.warn('[crm-deleted] events save failed:', evErr.message); else console.log('[crm-deleted] delete events saved:', evIds.length);
    } else console.warn('[crm-deleted] delete events not saved: got', evIds.length, 'had', prevN);
  } catch (e) { console.warn('[crm-deleted] delete events skipped:', String(e && e.message || e).slice(0, 160)); }
  if (frBase() && process.env.FIELDROUTES_AUTH_KEY) { fr.officeIDs = await require('../lib/integrations.js').frOfficeIds(fr); console.log('[fieldroutes] offices visible:', fr.officeIDs.length); }
  if (!frBase() || !process.env.FIELDROUTES_AUTH_KEY || !process.env.FIELDROUTES_AUTH_TOKEN) {
    console.log('[crm-deleted] FieldRoutes API env not set — skipping');
    return { statusCode: 200, body: 'fieldroutes env not set — skipped' };
  }
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
  try {
    // 1. Every customer id the mirror knows about.
    const token = await _bq.getAccessToken();
    const T = (n) => '`' + _bq.PROJECT + '.' + _bq.DATASET + '.' + n + '`';
    const rows = await _bq.queryObjects(token, `SELECT fieldRoutes_customerID AS id, MAX(GREATEST(IFNULL(updatedAt, TIMESTAMP '2000-01-01'), IFNULL(SAFE.PARSE_TIMESTAMP('%Y-%m-%d %H:%M:%S', fieldRoutes_dateUpdated), TIMESTAMP '2000-01-01'))) AS upd FROM ${T('FieldRoutesCustomer')} WHERE fieldRoutes_customerID IS NOT NULL AND SAFE_CAST(fieldRoutes_customerID AS INT64) > 0 GROUP BY 1`);
    const mirrorIds = rows.map(r => String(r.id)).filter(Boolean);
    // Guard (Sep 29): skip customers the mirror saw updated in the last 14
    // days — an earlier scan wrongly flagged 2,355 live customers (Ethan lost
    // 59 sales). Kept short because truly deleted accounts (e.g. Ethan's
    // #179903, last touched 9/12) stop updating right after signup.
    // Shortened to 3 days (Oct 13): the 2,355 false flags came from the active-only search above, now fixed, and the
    // >10%-missing batch guard still stops a bad answer. A customer deleted this week (#181422, deleted Oct 12) should
    // leave the book within days, not two weeks.
    const RECENT_MS = 3 * 86400000;
    const recent = new Set(rows.filter(r => { const v = r.upd && (r.upd.value || r.upd); const t = v ? Date.parse(String(v).replace(' ', 'T')) || (Number(v) * 1000) : 0; return t && (Date.now() - t) < RECENT_MS; }).map(r => String(r.id)));
    console.log('[crm-deleted] mirror customers:', mirrorIds.length);

    // 2. Ask FieldRoutes which of them still exist. customer/search with an
    //    IN filter returns the ids it found; anything missing is gone.
    const alive = new Set();
    const checked = new Set();
    let calls = 0, skipped = 0, confirmed = 0, lastError = null;
    // 250 ids per call keeps the GET URL well under server limits (1,000
    // ids made ~10k-char URLs — the likely reason every batch failed).
    for (const part of chunk(mirrorIds, 250)) {
      try {
        // status IN [0,1] (Oct 13): without it customer/search only returns ACTIVE customers, so every batch with
        // inactive (cancelled) customers came back >10% "missing" and was skipped — 376 of 377 batches on Oct 13,
        // 750 of 94,534 ids actually checked. Deleted customers are the only ones it should not return.
        const got = await fr('customer/search', { customerIDs: { operator: 'IN', value: part.map(Number) }, status: { operator: 'IN', value: [0, 1] }, includeData: 0 });
        calls++;
        const found = Array.isArray(got.customerIDs) ? got.customerIDs.map(String)
          : (got.customerIDs && typeof got.customerIDs === 'object') ? Object.keys(got.customerIDs) : null;
        // A whole batch of 1,000 real customers can't all be gone — treat an
        // empty / malformed answer as an API hiccup and leave those ids alone.
        if (!found || (!found.length && part.length > 25)) { skipped++; continue; }
        // Sanity: if more than 10% of a batch is "missing" the answer is
        // suspect (truncated / filtered search), not a wave of deletions.
        const foundSet = new Set(found);
        const missing = part.filter(id => !foundSet.has(id));
        // >10% missing used to skip the whole batch — 61 of 379 batches on
        // Oct 14, ~15k customers never checked, and those are exactly the
        // batches where deletions cluster. Now the missing ids get a second,
        // independent check (customer/get, which returns every status): any
        // id it DOES return is alive; an id neither endpoint returns is gone.
        // If the confirm call errors or comes back empty, the batch is still
        // skipped, so one bad answer can never mark live customers deleted.
        if (missing.length > Math.max(5, part.length * 0.1)) {
          const back = new Set();
          let ok = true;
          for (const mp of chunk(missing, 100)) {
            try {
              const g = await fr('customer/get', { customerIDs: mp.map(Number) });
              calls++;
              const list = Array.isArray(g.customers) ? g.customers : Object.values(g.customers || {});
              list.forEach(c => back.add(String(c.customerID)));
            } catch (e) { ok = false; lastError = 'confirm failed: ' + String(e && e.message || e).slice(0, 160); break; }
          }
          // customer/get returned none of a large missing set: treat as an API problem, not a wave of deletions.
          if (!ok || (!back.size && missing.length > part.length * 0.5)) { skipped++; if (ok) lastError = 'batch with >50% missing and no confirm hits skipped'; continue; }
          back.forEach(id => alive.add(id));
          confirmed++;
        }
        found.forEach(id => alive.add(id));
        part.forEach(id => checked.add(id));
      } catch (e) {
        skipped++;
        lastError = String(e && e.message || e).slice(0, 200);
        console.warn('[crm-deleted] batch failed:', String(e && e.message || e).slice(0, 160));
      }
    }
    const deleted = mirrorIds.filter(id => checked.has(id) && !alive.has(id) && !recent.has(id));
    console.log('[crm-deleted] calls', calls, 'rate-limited retries', fr.rateLimited, 'skipped batches', skipped, 'confirmed batches', confirmed, 'checked', checked.size, 'deleted', deleted.length);

    // 3. Merge with what we knew: ids from batches that were skipped tonight
    //    keep yesterday's verdict, so one flaky call never un-deletes anyone.
    const { data: prevRow } = await supabase.from('app_settings').select('value').eq('key', 'crm_deleted').maybeSingle();
    const prev = (prevRow && prevRow.value && Array.isArray(prevRow.value.ids)) ? prevRow.value.ids.map(String) : [];
    const keep = prev.filter(id => !checked.has(id) && !recent.has(id));
    const ids = [...new Set([...deleted, ...keep])].filter(id => !protectIds.has(String(id))).sort((a, b) => Number(a) - Number(b));
    const value = { ids, scanned_at: new Date().toISOString(), mirror: mirrorIds.length, checked: checked.size, skipped_batches: skipped, confirmed_batches: confirmed, calls, last_error: lastError, guarded_recent: recent.size };
    const { error } = await supabase.from('app_settings').upsert({ key: 'crm_deleted', value }, { onConflict: 'key' });
    if (error) throw error;
    return { statusCode: 200, body: JSON.stringify({ ok: true, deleted: ids.length, checked: checked.size, calls, skipped, ms: Date.now() - started }) };
  } catch (e) {
    console.error('[crm-deleted] failed:', e);
    return { statusCode: 500, body: 'crm-deleted scan failed: ' + String(e && e.message || e) };
  }
};
