// ┌─ netlify/lib/save-rates.js ────────────────────────────────────────────────
// │ Loyalty save rates on Netlify's schedule (per Isaac, Dec 10 2026: "i dont want to have to manually run it. Can we
// │ just set it up so we can automatically pull it in?"). The Cloud Run job (server/services/pay/jobs/
// │ loyalty-save-rates.js) had never written app_settings.save_rates on live, so the same pull runs here, where the
// │ RevHawk BigQuery credentials already are (the RevHawk sync uses them every 5 minutes).
// │
// │ GENERATED from the server's files: the two queries and the shaping below are copies of
// │ server/services/pay/functions/{fetchSaveRates.sql, fetchSaveDays.sql, fetchSaveRetention.sql, saveRates.js}. Change those, then copy here;
// │ app/test/save-rates-parity.test.js fails if the two drift.
// └────────────────────────────────────────────────────────────────────────────
const crypto = require('crypto');

const SQL_RATES = "-- Loyalty save rates per rep per month — loyalty-save-rates (per Isaac, Dec 3 2026).\n-- Params: @start ('YYYY-MM-DD') — the first day of the earliest month wanted.\n--\n-- Save rate = saves ÷ (saves + cancels):\n--   saves   = RevHawk save records marked qualified, by the day of the call (Mountain time);\n--   cancels = FieldRoutes subscriptions that same rep cancelled in the month, renewals left out (see `renew`).\n--\n-- RevHawk names the rep by its own user id and this dataset has no RevHawk user table, so the id is matched\n-- to a FieldRoutes employee by who left notes on the saved customers the same day (`matched` of `all_saves`\n-- is how strong that match is — the job drops a weak one rather than credit the wrong person).\n-- An employee has one FieldRoutes id per office, so cancels are added up by name.\nWITH saves AS (\n  SELECT userId, id, customerId, DATE(callDate, 'America/Denver') AS d\n  FROM {{T:RevHawkSave}}\n  WHERE status = 'qualified'\n    AND DATE(callDate, 'America/Denver') >= DATE(@start)\n    AND DATE(callDate, 'America/Denver') <= CURRENT_DATE('America/Denver')\n),\nnotes AS (\n  SELECT fieldRoutes_customerID AS cid, LEFT(fieldRoutes_date, 10) AS d,\n         TRIM(REGEXP_REPLACE(fieldRoutes_employeeName, r'\\s+', ' ')) AS emp\n  FROM {{T:FieldRoutesNote}}\n  WHERE LEFT(fieldRoutes_date, 10) >= @start AND IFNULL(fieldRoutes_employeeName, '') != ''\n),\npairs AS (\n  SELECT s.userId, n.emp, COUNT(DISTINCT s.id) AS c\n  FROM saves s JOIN notes n ON n.cid = s.customerId AND n.d = CAST(s.d AS STRING)\n  GROUP BY 1, 2\n),\nwho AS (\n  SELECT userId, emp, c FROM pairs WHERE TRUE\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY userId ORDER BY c DESC, emp) = 1\n),\nsave_n AS (SELECT userId, FORMAT_DATE('%Y-%m', d) AS ym, COUNT(*) AS saves FROM saves GROUP BY 1, 2),\ntot AS (SELECT userId, COUNT(*) AS all_saves FROM saves GROUP BY 1),\nemps AS (\n  SELECT CAST(fieldRoutes_employeeID AS STRING) AS eid,\n         TRIM(REGEXP_REPLACE(CONCAT(IFNULL(fieldRoutes_fname, ''), ' ', IFNULL(fieldRoutes_lname, '')), r'\\s+', ' ')) AS emp\n  FROM {{T:FieldRoutesEmployee}} WHERE TRUE\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_employeeID ORDER BY updatedAt DESC) = 1\n),\nsubs AS (\n  SELECT fieldRoutes_subscriptionID AS sid, fieldRoutes_cancelledBy AS eid, LEFT(fieldRoutes_dateCancelled, 10) AS d\n  FROM {{T:FieldRoutesSubscription}}\n  WHERE LEFT(fieldRoutes_dateCancelled, 10) >= @start\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_subscriptionID ORDER BY updatedAt DESC) = 1\n),\n-- A subscription cancelled as part of a renewal is not a lost customer, so it is not a cancel (per Isaac, Dec 11 2026:\n-- \"renewals do NOT count against their save rate\"). It is one whose latest FieldRoutes cancellation note has a reason\n-- starting \"Renewal\" (\"Renewal - Outbound\", \"Renewal - Service Pro Upsell\", ...). From December 2026 on: earlier\n-- months keep the numbers their scorecards were written with.\nrenew AS (\n  SELECT CAST(fieldRoutes_referenceID AS STRING) AS sid\n  FROM {{T:FieldRoutesCancellationNote}}\n  WHERE IFNULL(CAST(fieldRoutes_referenceID AS STRING), '') NOT IN ('', '0')\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_referenceID ORDER BY fieldRoutes_dateUpdated DESC, fieldRoutes_date DESC) = 1\n    AND STARTS_WITH(LOWER(TRIM(IFNULL(fieldRoutes_cancellationReason, ''))), 'renewal')\n),\ncancels AS (\n  SELECT e.emp, LEFT(s.d, 7) AS ym, COUNT(*) AS cancels\n  FROM subs s JOIN emps e ON e.eid = s.eid\n  LEFT JOIN renew r ON r.sid = CAST(s.sid AS STRING)\n  WHERE NOT (r.sid IS NOT NULL AND s.d >= '2026-12-01')\n  GROUP BY 1, 2\n)\nSELECT n.ym, n.userId AS user_id, w.emp AS rep, n.saves, IFNULL(c.cancels, 0) AS cancels, w.c AS matched, t.all_saves\nFROM save_n n\nJOIN who w USING (userId)\nJOIN tot t USING (userId)\nLEFT JOIN cancels c ON c.emp = w.emp AND c.ym = n.ym\nORDER BY n.ym, n.saves DESC\n";

const SQL_DAYS = "-- Loyalty saves and cancels per rep per DAY — loyalty-save-rates (per Isaac, Dec 9 2026, for Loyalty's 10 Days of\n-- RIDDMAS: \"we should be able to pull in the metrics from either rev hawk or field routes\").\n-- Params: @start     ('YYYY-MM-DD') — how far back to read saves and notes to match a RevHawk user to an employee\n--                                     (the same window fetchSaveRates.sql uses, so the two agree on who is who);\n--         @days_from ('YYYY-MM-DD') — the first day to return.\n--\n-- A save   = a RevHawk save record marked qualified, on the day of the call (Mountain time). RevHawk says whether the\n--            customer was in contract (`inContract`); no value reads as out of contract.\n-- Saved ARR = the annual recurring value on the FieldRoutes subscription that was saved.\n-- A cancel = a FieldRoutes subscription that employee cancelled that day. It is in contract when its agreement term\n--            (date added + agreement length in months) had not ended on the cancel date; a plan with no term is out.\n-- `matched` of `all_saves` is how strong the user-to-employee match is; the job drops a weak one, as for the months.\nWITH saves AS (\n  SELECT userId, id, customerId, subscriptionId, IFNULL(inContract, FALSE) AS inc, DATE(callDate, 'America/Denver') AS d\n  FROM {{T:RevHawkSave}}\n  WHERE status = 'qualified'\n    AND DATE(callDate, 'America/Denver') >= DATE(@start)\n    AND DATE(callDate, 'America/Denver') <= CURRENT_DATE('America/Denver')\n),\nnotes AS (\n  SELECT fieldRoutes_customerID AS cid, LEFT(fieldRoutes_date, 10) AS d,\n         TRIM(REGEXP_REPLACE(fieldRoutes_employeeName, r'\\s+', ' ')) AS emp\n  FROM {{T:FieldRoutesNote}}\n  WHERE LEFT(fieldRoutes_date, 10) >= @start AND IFNULL(fieldRoutes_employeeName, '') != ''\n),\npairs AS (\n  SELECT s.userId, n.emp, COUNT(DISTINCT s.id) AS c\n  FROM saves s JOIN notes n ON n.cid = s.customerId AND n.d = CAST(s.d AS STRING)\n  GROUP BY 1, 2\n),\nwho AS (\n  SELECT userId, emp, c FROM pairs WHERE TRUE\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY userId ORDER BY c DESC, emp) = 1\n),\ntot AS (SELECT userId, COUNT(*) AS all_saves FROM saves GROUP BY 1),\nemps AS (\n  SELECT CAST(fieldRoutes_employeeID AS STRING) AS eid,\n         TRIM(REGEXP_REPLACE(CONCAT(IFNULL(fieldRoutes_fname, ''), ' ', IFNULL(fieldRoutes_lname, '')), r'\\s+', ' ')) AS emp\n  FROM {{T:FieldRoutesEmployee}} WHERE TRUE\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_employeeID ORDER BY updatedAt DESC) = 1\n),\nsubs AS (\n  SELECT CAST(fieldRoutes_subscriptionID AS STRING) AS sid, CAST(fieldRoutes_cancelledBy AS STRING) AS eid,\n         LEFT(fieldRoutes_dateCancelled, 10) AS cd,\n         SAFE_CAST(fieldRoutes_annualRecurringValue AS FLOAT64) AS arr,\n         SAFE_CAST(fieldRoutes_agreementLength AS INT64) AS len,\n         SAFE.PARSE_DATE('%Y-%m-%d', LEFT(fieldRoutes_dateAdded, 10)) AS added\n  FROM {{T:FieldRoutesSubscription}} WHERE TRUE\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_subscriptionID ORDER BY updatedAt DESC) = 1\n),\n-- A subscription cancelled as part of a renewal is not a lost customer, so it is not a cancel (per Isaac, Dec 11 2026:\n-- \"renewals do NOT count against their save rate\"). It is one whose latest FieldRoutes cancellation note has a reason\n-- starting \"Renewal\" (\"Renewal - Outbound\", \"Renewal - Service Pro Upsell\", ...). From December 2026 on: earlier\n-- months keep the numbers their scorecards were written with.\nrenew AS (\n  SELECT CAST(fieldRoutes_referenceID AS STRING) AS sid\n  FROM {{T:FieldRoutesCancellationNote}}\n  WHERE IFNULL(CAST(fieldRoutes_referenceID AS STRING), '') NOT IN ('', '0')\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_referenceID ORDER BY fieldRoutes_dateUpdated DESC, fieldRoutes_date DESC) = 1\n    AND STARTS_WITH(LOWER(TRIM(IFNULL(fieldRoutes_cancellationReason, ''))), 'renewal')\n),\nsday AS (\n  SELECT w.emp, s.d, COUNTIF(s.inc) AS saves_in, COUNTIF(NOT s.inc) AS saves_out,\n         SUM(IF(s.inc, IFNULL(b.arr, 0), 0)) AS arr_in, SUM(IF(NOT s.inc, IFNULL(b.arr, 0), 0)) AS arr_out,\n         MAX(w.c) AS matched, MAX(t.all_saves) AS all_saves, ANY_VALUE(s.userId) AS user_id\n  FROM saves s JOIN who w USING (userId) JOIN tot t USING (userId)\n  LEFT JOIN subs b ON b.sid = s.subscriptionId\n  WHERE s.d >= DATE(@days_from)\n  GROUP BY 1, 2\n),\ncday AS (\n  SELECT e.emp, SAFE.PARSE_DATE('%Y-%m-%d', b.cd) AS d,\n         COUNTIF(b.added IS NOT NULL AND IFNULL(b.len, 0) > 0 AND DATE_ADD(b.added, INTERVAL b.len MONTH) > SAFE.PARSE_DATE('%Y-%m-%d', b.cd)) AS cancels_in,\n         COUNTIF(NOT (b.added IS NOT NULL AND IFNULL(b.len, 0) > 0 AND DATE_ADD(b.added, INTERVAL b.len MONTH) > SAFE.PARSE_DATE('%Y-%m-%d', b.cd))) AS cancels_out\n  FROM subs b JOIN emps e ON e.eid = b.eid\n  LEFT JOIN renew r ON r.sid = b.sid\n  WHERE b.cd >= @days_from AND b.cd <= CAST(CURRENT_DATE('America/Denver') AS STRING)\n    AND NOT (r.sid IS NOT NULL AND b.cd >= '2026-12-01')\n  GROUP BY 1, 2\n)\nSELECT CAST(COALESCE(s.d, c.d) AS STRING) AS d, COALESCE(s.emp, c.emp) AS rep, s.user_id,\n       IFNULL(s.saves_in, 0) AS saves_in, IFNULL(s.saves_out, 0) AS saves_out,\n       ROUND(IFNULL(s.arr_in, 0), 2) AS arr_in, ROUND(IFNULL(s.arr_out, 0), 2) AS arr_out,\n       IFNULL(c.cancels_in, 0) AS cancels_in, IFNULL(c.cancels_out, 0) AS cancels_out,\n       s.matched, s.all_saves\nFROM sday s FULL OUTER JOIN cday c ON c.emp = s.emp AND c.d = s.d\nWHERE COALESCE(s.d, c.d) IS NOT NULL\nORDER BY 1, 2\n";

const SQL_RETENTION = "-- Loyalty 90-day retention per rep (per Isaac, Dec 17 2026: Loyalty Indicators, \"90 day retention rate from rev hawk\").\n-- Params: @start       ('YYYY-MM-DD') \u2014 how far back to read saves and notes to match a RevHawk user to an employee\n--                                       (the same window fetchSaveRates.sql / fetchSaveDays.sql use, so all three agree on who is who);\n--         @cohort_from ('YYYY-MM-DD') \u2014 the first save day to return.\n--\n-- A saved customer is RETAINED when the saved subscription was not cancelled within 90 days of the save call (a subscription still\n-- active, or cancelled later, is kept). A subscription cancelled as part of a renewal (latest FieldRoutes cancellation note reason starts\n-- \"Renewal\") is not a lost customer, so it counts as kept, the same rule the save rate uses. Only saves whose 90 days have fully passed\n-- are returned, so a month's number never moves because the window was still open.\n-- Returns one row per RevHawk user per save month: `saved` saves, `kept` of them retained, and the same `matched` / `all_saves`\n-- strength-of-match columns as fetchSaveDays.sql (the job drops a weak match).\nWITH saves AS (\n  SELECT userId, id, customerId, subscriptionId, DATE(callDate, 'America/Denver') AS d\n  FROM {{T:RevHawkSave}}\n  WHERE status = 'qualified'\n    AND DATE(callDate, 'America/Denver') >= DATE(@start)\n    AND DATE(callDate, 'America/Denver') <= CURRENT_DATE('America/Denver')\n),\nnotes AS (\n  SELECT fieldRoutes_customerID AS cid, LEFT(fieldRoutes_date, 10) AS d,\n         TRIM(REGEXP_REPLACE(fieldRoutes_employeeName, r'\\s+', ' ')) AS emp\n  FROM {{T:FieldRoutesNote}}\n  WHERE LEFT(fieldRoutes_date, 10) >= @start AND IFNULL(fieldRoutes_employeeName, '') != ''\n),\npairs AS (\n  SELECT s.userId, n.emp, COUNT(DISTINCT s.id) AS c\n  FROM saves s JOIN notes n ON n.cid = s.customerId AND n.d = CAST(s.d AS STRING)\n  GROUP BY 1, 2\n),\nwho AS (\n  SELECT userId, emp, c FROM pairs WHERE TRUE\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY userId ORDER BY c DESC, emp) = 1\n),\ntot AS (SELECT userId, COUNT(*) AS all_saves FROM saves GROUP BY 1),\nsubs AS (\n  SELECT CAST(fieldRoutes_subscriptionID AS STRING) AS sid, SAFE.PARSE_DATE('%Y-%m-%d', LEFT(fieldRoutes_dateCancelled, 10)) AS cd\n  FROM {{T:FieldRoutesSubscription}} WHERE TRUE\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_subscriptionID ORDER BY updatedAt DESC) = 1\n),\nrenew AS (\n  SELECT CAST(fieldRoutes_referenceID AS STRING) AS sid\n  FROM {{T:FieldRoutesCancellationNote}}\n  WHERE IFNULL(CAST(fieldRoutes_referenceID AS STRING), '') NOT IN ('', '0')\n  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_referenceID ORDER BY fieldRoutes_dateUpdated DESC, fieldRoutes_date DESC) = 1\n    AND STARTS_WITH(LOWER(TRIM(IFNULL(fieldRoutes_cancellationReason, ''))), 'renewal')\n)\nSELECT FORMAT_DATE('%Y-%m', s.d) AS ym, w.emp AS rep, ANY_VALUE(s.userId) AS user_id,\n       COUNT(*) AS saved,\n       COUNTIF(b.cd IS NULL OR b.cd > DATE_ADD(s.d, INTERVAL 90 DAY) OR r.sid IS NOT NULL) AS kept,\n       MAX(w.c) AS matched, MAX(t.all_saves) AS all_saves\nFROM saves s JOIN who w USING (userId) JOIN tot t USING (userId)\nLEFT JOIN subs b ON b.sid = s.subscriptionId\nLEFT JOIN renew r ON r.sid = s.subscriptionId\nWHERE s.d >= DATE(@cohort_from) AND DATE_ADD(s.d, INTERVAL 90 DAY) <= CURRENT_DATE('America/Denver')\nGROUP BY 1, 2\nORDER BY 1, 2\n";

// ── shaping (copy of server/services/pay/functions/saveRates.js) ──
const MIN_MATCH = 0.5;
const repKey = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

function shapeSaveRates(rows, pulledAt) {
  const months = {}, skipped = [];
  for (const r of rows || []) {
    const ym = String(r.ym || ''), name = String(r.rep || '').trim().replace(/\s+/g, ' ');
    const saves = Number(r.saves) || 0, cancels = Number(r.cancels) || 0, all = Number(r.all_saves) || 0, matched = Number(r.matched) || 0;
    if (!/^\d{4}-\d{2}$/.test(ym) || !name) continue;
    const match = all > 0 ? Math.min(1, matched / all) : 0;
    if (match < MIN_MATCH) { skipped.push({ ym, user_id: r.user_id || null, rep: name, saves, match: Math.round(match * 100) / 100 }); continue; }
    const M = months[ym] || (months[ym] = { reps: {} });
    const k = repKey(name), cur = M.reps[k];
    // Two RevHawk users matched to one employee in a month: add them up (one person, two logins).
    const S = (cur ? cur.saves : 0) + saves, C = cur ? cur.cancels : cancels;
    M.reps[k] = { name, saves: S, cancels: C, rate: S + C > 0 ? Math.round(S / (S + C) * 10000) / 10000 : null, user_id: r.user_id || null, match: Math.round(match * 100) / 100 };
  }
  return { source: 'revhawk', pulled_at: pulledAt, months, skipped };
}

// 90-day retention per rep per SAVE month (fetchSaveRetention.sql), for Loyalty's Indicators (per Isaac, Dec 17 2026).
//   retention: { 'YYYY-MM': { '<name, lower-case>': { name, saved, kept } } } — saves made in that month whose 90 days have fully passed,
//   and how many of those subscriptions were not cancelled within 90 days of the save (a renewal-cancel is not a loss).
// The same weak-match rule as the months: a RevHawk user who cannot be tied to an employee with confidence is left out, never guessed.
// `prev` = what is already stored; a month pulled now replaces what was stored for it, older months stay.
function shapeSaveRetention(rows, prev) {
  const out = {}, skipped = [];
  for (const r of rows || []) {
    const ym = String(r.ym || ''), name = String(r.rep || '').trim().replace(/\s+/g, ' ');
    const saved = Number(r.saved) || 0, kept = Math.min(saved, Number(r.kept) || 0), all = Number(r.all_saves) || 0, matched = Number(r.matched) || 0;
    if (!/^\d{4}-\d{2}$/.test(ym) || !name || saved <= 0) continue;
    if ((all > 0 ? Math.min(1, matched / all) : 0) < MIN_MATCH) { skipped.push({ ym, user_id: r.user_id || null, rep: name, saved }); continue; }
    const M = out[ym] || (out[ym] = {}), k = repKey(name), cur = M[k];
    M[k] = { name, saved: (cur ? cur.saved : 0) + saved, kept: (cur ? cur.kept : 0) + kept };   // two logins, one person: add up
  }
  return { retention: Object.assign({}, prev || {}, out), skipped };
}

// Saves and cancels by DAY (fetchSaveDays.sql), for Loyalty's 10 Days of RIDDMAS (per Isaac, Dec 9 2026).
//   days: { 'YYYY-MM-DD': { '<name, lower-case>': { name, si, so, ai, ao, ci, co } } }
//     si / so = qualified saves in / out of contract · ai / ao = their saved ARR · ci / co = cancels in / out of contract.
// The same weak-match rule as the months: a RevHawk user who cannot be tied to an employee with confidence has their
// saves left out (never credited to a guess). A row with cancels and no saves has no match to judge and is kept.
// keep = the oldest day to hold on to; older days already stored are dropped so the setting does not grow forever.
function shapeSaveDays(rows, prev, keep) {
  const days = {}, skipped = [];
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  for (const r of rows || []) {
    const d = String(r.d || ''), name = String(r.rep || '').trim().replace(/\s+/g, ' ');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !name) continue;
    let si = num(r.saves_in), so = num(r.saves_out), ai = num(r.arr_in), ao = num(r.arr_out);
    const ci = num(r.cancels_in), co = num(r.cancels_out), all = num(r.all_saves), matched = num(r.matched);
    if (si + so > 0 && (all > 0 ? Math.min(1, matched / all) : 0) < MIN_MATCH) { skipped.push({ d, user_id: r.user_id || null, rep: name, saves: si + so }); si = so = ai = ao = 0; }
    if (si + so + ci + co === 0) continue;
    const D = days[d] || (days[d] = {}), k = repKey(name), cur = D[k];
    // Two RevHawk users matched to one employee on a day: add the saves up (one person, two logins); cancels are per employee already.
    D[k] = { name, si: (cur ? cur.si : 0) + si, so: (cur ? cur.so : 0) + so, ai: Math.round(((cur ? cur.ai : 0) + ai) * 100) / 100, ao: Math.round(((cur ? cur.ao : 0) + ao) * 100) / 100, ci: cur ? cur.ci : ci, co: cur ? cur.co : co };
  }
  const out = {};
  for (const [d, v] of Object.entries(prev || {})) if (!keep || d >= keep) out[d] = v;
  for (const [d, v] of Object.entries(days)) out[d] = v;   // a day pulled now replaces what was stored for it
  return { days: out, skipped };
}
// ── BigQuery (the same service account and projects the RevHawk sync uses) ──
const PROJECT = process.env.REVHAWK_PROJECT_ID || 'revhawkdataconnect';
const DATASET = process.env.REVHAWK_DATASET || 'org_ridd_pest_control_3f4149';
const JOB_PROJECT = process.env.GCP_JOB_PROJECT || PROJECT;
const expand = (text) => text.replace(/\{\{T:([A-Za-z0-9_]+)\}\}/g, (_, t) => '`' + PROJECT + '.' + DATASET + '.' + t + '`');
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function getCreds() {
  const raw = process.env.GCP_SA_JSON;
  if (raw && raw.trim()) { const o = JSON.parse(raw); return { email: o.client_email, key: o.private_key }; }
  return { email: process.env.GCP_SA_EMAIL, key: (process.env.GCP_SA_PRIVATE_KEY || '').replace(/^["']|["']$/g, '').replace(/\\n/g, '\n') };
}
async function getAccessToken() {
  const { email, key } = getCreds();
  if (!email || !key) throw new Error('Set GCP_SA_JSON (whole key file) OR GCP_SA_EMAIL + GCP_SA_PRIVATE_KEY');
  const now = Math.floor(Date.now() / 1000);
  const input = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64url(JSON.stringify({ iss: email, scope: 'https://www.googleapis.com/auth/bigquery.readonly', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const assertion = input + '.' + b64url(crypto.createSign('RSA-SHA256').update(input).sign(key));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + assertion });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error('token exchange failed: ' + JSON.stringify(j).slice(0, 300));
  return j.access_token;
}
// Named string parameters only (dates travel as 'YYYY-MM-DD'), every page read, numbers coerced like the server does.
async function queryObjects(token, sqlText, params) {
  const base = 'https://bigquery.googleapis.com/bigquery/v2/projects/' + JOB_PROJECT, auth = { Authorization: 'Bearer ' + token };
  const body = { query: expand(sqlText), useLegacySql: false, maxResults: 20000, timeoutMs: 60000, parameterMode: 'NAMED',
    queryParameters: Object.entries(params || {}).map(([name, value]) => ({ name, parameterType: { type: 'STRING' }, parameterValue: { value: String(value) } })) };
  let res = await fetch(base + '/queries', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth), body: JSON.stringify(body) });
  let j = await res.json();
  if (!res.ok) throw new Error('BigQuery query failed: ' + JSON.stringify(j.error || j).slice(0, 400));
  const jobId = j.jobReference.jobId, location = j.jobReference.location || '', started = Date.now();
  while (!j.jobComplete) {
    if (Date.now() - started > 8 * 60000) throw new Error('BigQuery job ' + jobId + ' still not complete after 8 min');
    await new Promise((r) => setTimeout(r, 1000));
    res = await fetch(base + '/queries/' + jobId + '?location=' + location + '&maxResults=20000', { headers: auth }); j = await res.json();
    if (!res.ok) throw new Error('BigQuery getResults failed: ' + JSON.stringify(j.error || j).slice(0, 400));
  }
  const schema = (j.schema && j.schema.fields) || [], numeric = schema.map((f) => f.type === 'INTEGER' || f.type === 'FLOAT' || f.type === 'NUMERIC');
  const toObjects = (rows) => (rows || []).map((row) => { const o = {}, cells = row.f || []; for (let i = 0; i < schema.length; i++) { const v = cells[i] ? cells[i].v : null; if (v != null && v !== '') o[schema[i].name] = numeric[i] ? Number(v) : v; } return o; });
  let out = toObjects(j.rows), pageToken = j.pageToken;
  while (pageToken) {
    res = await fetch(base + '/queries/' + jobId + '?location=' + location + '&maxResults=20000&pageToken=' + encodeURIComponent(pageToken), { headers: auth });
    const pj = await res.json();
    if (!res.ok) throw new Error('BigQuery paging failed: ' + JSON.stringify(pj.error || pj).slice(0, 400));
    out = out.concat(toObjects(pj.rows)); pageToken = pj.pageToken;
  }
  return out;
}

// The job itself: the same steps, windows and write as the server job. Months older than the three pulled stay as
// they were last written; days older than 62 are dropped.
async function runSaveRates(supabase, nowDate) {
  const now = nowDate || new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1)).toISOString().slice(0, 10);
  const iso = (d) => d.toISOString().slice(0, 10);
  const daysFrom = iso(new Date(now.getTime() - 21 * 864e5)), keepFrom = iso(new Date(now.getTime() - 62 * 864e5));
  const token = await getAccessToken();
  const rows = await queryObjects(token, SQL_RATES, { start });
  const value = shapeSaveRates(rows, now.toISOString());
  const dayRows = await queryObjects(token, SQL_DAYS, { start, days_from: daysFrom });
  // 90-day retention of saves (Loyalty Indicators, Dec 17 2026): saves from the last five months whose 90 days have passed; a scorecard reads the save month three months back.
  const retRows = await queryObjects(token, SQL_RETENTION, { start: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 8, 1))), cohort_from: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1))) });
  const counts = { months: Object.keys(value.months).length, reps: Object.values(value.months).reduce((n, m) => n + Object.keys(m.reps).length, 0), skipped: value.skipped.length, start };
  const { data: cur, error: readErr } = await supabase.from('app_settings').select('value').eq('key', 'save_rates').maybeSingle();
  if (readErr) throw new Error('app_settings.save_rates read failed: ' + readErr.message);
  value.months = Object.assign({}, (cur && cur.value && cur.value.months) || {}, value.months);
  const DY = shapeSaveDays(dayRows, (cur && cur.value && cur.value.days) || {}, keepFrom);
  value.days = DY.days; counts.days = Object.keys(DY.days).length; counts.daySkipped = DY.skipped.length;
  const RT = shapeSaveRetention(retRows, (cur && cur.value && cur.value.retention) || {}); value.retention = RT.retention; counts.retention = Object.keys(RT.retention).length; counts.retentionSkipped = RT.skipped.length;
  const { error } = await supabase.from('app_settings').upsert({ key: 'save_rates', value }, { onConflict: 'key' });
  if (error) throw new Error('app_settings.save_rates write failed: ' + error.message);
  return counts;
}

module.exports = { SQL_RATES, SQL_DAYS, SQL_RETENTION, MIN_MATCH, repKey, shapeSaveRates, shapeSaveDays, shapeSaveRetention, runSaveRates };
