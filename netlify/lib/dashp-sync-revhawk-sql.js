// dashp-sync-revhawk-sql.js — the RevHawk query that fills the seven snapshot
// columns DASHP does not carry yet.
//
// COPIED, NOT REWRITTEN. Every CTE and every column expression below is taken
// character for character from buildSQL() in
// netlify/functions/revhawk-sync-background.js (the copy of Dec 30 2026), so
// these seven columns mean exactly what they mean in the RevHawk snapshot:
//   sub                       lines 132-142   one row per subscription (newest copy)
//   cxlNotes … cxf, sv        lines 143-221   cancellation reason + the save entry
//   pay                       lines 261-271   successful payments per customer per day
//   sig, sigsub, sigcust      lines 272-295   e-sign documents
//   the seven SELECT columns  lines 326-328, 348, 352, 387-397
// If a rule for one of these columns changes in that file, change it here too.
// Only the SELECT list is shorter (the subscription id, the customer id and the
// seven columns) and the final WHERE keeps every subscription RevHawk has: this
// query is also how the sync learns which subscriptions RevHawk is missing.
'use strict';

// only: optional array of subscription ids, to check a few rows (dashp-sync-test).
function buildFillSQL(PROJECT, DATASET, only) {
  const ids = (only || []).map(String).filter((s) => /^\d+$/.test(s));
  const onlyClause = ids.length ? `\n  AND s.fieldRoutes_subscriptionID IN (${ids.map((s) => `'${s}'`).join(',')})` : '';
  return `
WITH
sub AS (
  -- Same dedupe for subscriptions: a transferred account carries two rows
  -- for ONE subscription id (old office + old seller, new office + new
  -- seller). Without this the snapshot double-counts the sub AND files a
  -- copy under the branch it left. 58 subs / 116 rows as of Sep 2026.
  SELECT * EXCEPT (rn) FROM (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY fieldRoutes_subscriptionID ORDER BY updatedAt DESC, createdAt DESC) AS rn
    FROM \`${PROJECT}.${DATASET}.FieldRoutesSubscription\`
    WHERE fieldRoutes_subscriptionID IS NOT NULL AND fieldRoutes_subscriptionID != ''
  ) WHERE rn = 1
),
-- Cancel reason = what FieldRoutes shows today (per Isaac, Sep 30):
--   · the most recently WRITTEN note wins (dateAdded), not the latest note
--     date — the 2025 re-tag of old cancels added new notes back-dated to the
--     cancel date, so "latest date" kept the retired label (Lost Job,
--     Financial, Bad Service, Out of Contract - …);
--   · a renamed reason (same ID, new label) shows its current label.
cxlNotes AS (
  SELECT fieldRoutesSubscriptionId AS sid, TRIM(fieldRoutes_cancellationReason) AS reason,
    NULLIF(fieldRoutes_cancellationReasonID, '') AS rid, fieldRoutes_date AS d,
    COALESCE(NULLIF(fieldRoutes_dateAdded, '0000-00-00 00:00:00'), fieldRoutes_date) AS written
  FROM \`${PROJECT}.${DATASET}.FieldRoutesCancellationNote\`
  WHERE fieldRoutes_cancellationReason IS NOT NULL AND fieldRoutes_cancellationReason != ''
),
cxlLabel AS (
  SELECT rid, reason FROM (
    SELECT rid, reason, ROW_NUMBER() OVER (PARTITION BY rid ORDER BY written DESC) rn FROM cxlNotes WHERE rid IS NOT NULL
  ) WHERE rn = 1
),
cxl AS (
  SELECT n.sid, COALESCE(l.reason, n.reason) AS reason FROM (
    SELECT sid, rid, reason, ROW_NUMBER() OVER (PARTITION BY sid ORDER BY written DESC, d DESC) rn FROM cxlNotes
  ) n LEFT JOIN cxlLabel l ON l.rid = n.rid WHERE n.rn = 1
),
-- Fallback reason (per Isaac, Oct 14): ~2,900 cancelled subs have no row in
-- FieldRoutesCancellationNote, but FieldRoutes still logged the cancel as a
-- "Subscription Cancel" note (type 16) carrying the reason — e.g. customer
-- 24543's Mosquito 12, cancelled 11/1/2021 as Combined Subscriptions, showed
-- blank. Candidates: notes naming the sub ("[Canceled: … Subscription - <id>]")
-- and notes on the same customer that name no other subscription; the one
-- written nearest the cancel date wins (see cxf).
n16 AS (
  SELECT fieldRoutes_customerID AS cid, TRIM(fieldRoutes_cancellationReason) AS reason,
    NULLIF(fieldRoutes_cancellationReasonID, '') AS rid, fieldRoutes_notes AS txt,
    SAFE.PARSE_DATETIME('%Y-%m-%d %H:%M:%S', fieldRoutes_dateAdded) AS written,
    -- the note's own date = the cancel it describes (a 2025 re-tag of a 2023 cancel is dated 2023)
    COALESCE(SAFE.PARSE_DATETIME('%Y-%m-%d %H:%M:%S', fieldRoutes_date), SAFE.PARSE_DATETIME('%Y-%m-%d %H:%M:%S', fieldRoutes_dateAdded)) AS dated
  FROM \`${PROJECT}.${DATASET}.FieldRoutesNote\`
  WHERE fieldRoutes_typeID = '16' AND fieldRoutes_cancellationReason IS NOT NULL AND TRIM(fieldRoutes_cancellationReason) != ''
),
cxfCand AS (
  SELECT s.id AS sid, COALESCE(l.reason, n.reason) AS reason, n.written, n.dated,
    REGEXP_CONTAINS(COALESCE(n.txt, ''), CONCAT(r'Subscription - ', s.fieldRoutes_subscriptionID, r'\]')) AS by_text,
    REGEXP_CONTAINS(COALESCE(n.txt, ''), r'Subscription - \d+\]') AS names_a_sub
  FROM sub s
  JOIN n16 n ON n.cid = s.fieldRoutes_customerID
  LEFT JOIN cxlLabel l ON l.rid = n.rid
  WHERE s.fieldRoutes_dateCancelled IS NOT NULL AND s.fieldRoutes_dateCancelled != '' AND s.fieldRoutes_dateCancelled NOT LIKE '0000%'
),
-- The latest RevHawk save entry on the subscription (per Isaac, Dec 15 2026: "lets utilize revhawk to track mis keyed
-- cancellation reasons"). A save entry is the Loyalty rep's own record of the cancel call and carries the reason the
-- customer gave. Auditing compares it with the reason keyed in FieldRoutes when the plan was closed. RevHawkSave keys
-- on FieldRoutes' own subscription ID. Same table netlify/lib/save-rates.js reads.
sv AS (
  SELECT * EXCEPT (rn) FROM (
    SELECT subscriptionId AS sid, NULLIF(TRIM(cancellationReason), '') AS reason, CAST(DATE(callDate) AS STRING) AS called,
      ROW_NUMBER() OVER (PARTITION BY subscriptionId ORDER BY callDate DESC) AS rn
    FROM \`${PROJECT}.${DATASET}.RevHawkSave\`
    WHERE subscriptionId IS NOT NULL AND subscriptionId != ''
  ) WHERE rn = 1
),
cxf AS (
  -- The reason in force (per Isaac, Oct 14): a note DATED at the cancel (-1 /
  -- +3 days) wins, and among those the most recently WRITTEN — FieldRoutes'
  -- 2025 re-tag of old cancels (e.g. #52154 "Paid Cancellation Fee" → Finances)
  -- adds new notes dated back to the cancel, same rule as the primary table.
  -- #40448 / #36303: a first-visit "Initial Appointment Canceled" note named
  -- the sub but was dated months earlier, so it loses to the real cancel. A
  -- note naming the sub but dated outside the window is used only when nothing
  -- is in it.
  SELECT sid, reason FROM (
    SELECT c.sid, c.reason,
      ROW_NUMBER() OVER (PARTITION BY c.sid ORDER BY
        IF(c.dated BETWEEN DATETIME_SUB(cx, INTERVAL 1 DAY) AND DATETIME_ADD(cx, INTERVAL 3 DAY), 0, 1),
        c.written DESC, IF(c.by_text, 0, 1)) AS rn
    FROM (SELECT c.*, SAFE.PARSE_DATETIME('%Y-%m-%d %H:%M:%S', LEFT(s.fieldRoutes_dateCancelled,19)) AS cx
          FROM cxfCand c JOIN sub s ON s.id = c.sid) c
    WHERE c.by_text OR (NOT c.names_a_sub AND c.dated BETWEEN DATETIME_SUB(cx, INTERVAL 1 DAY) AND DATETIME_ADD(cx, INTERVAL 3 DAY))
  ) WHERE rn = 1
),
pay AS (
  -- Successful payments (status 1, money actually applied) per customer —
  -- the commissionable-date rule (per Isaac) needs "first payment received
  -- on/after the sale". One row per customer per day.
  -- amt (per Isaac, Oct 15): the dollars applied that day, for Marketing's collected revenue.
  SELECT fieldRoutes_customerID AS cid, LEFT(fieldRoutes_date,10) AS paid_on, ROUND(SUM(SAFE_CAST(fieldRoutes_appliedAmount AS FLOAT64)), 2) AS amt
  FROM \`${PROJECT}.${DATASET}.FieldRoutesPayment\`
  WHERE fieldRoutes_status = '1' AND SAFE_CAST(fieldRoutes_appliedAmount AS FLOAT64) > 0
    AND fieldRoutes_date >= FORMAT_DATE('%Y-%m-%d', DATE_SUB(CURRENT_DATE(), INTERVAL 2 YEAR))
  GROUP BY 1, 2
),
sig AS (
  -- Signed agreement (per Isaac): FieldRoutesContract rows are the e-sign
  -- documents. documentState COMPLETED = signed (dateSigned real); WIP = sent
  -- but not signed yet. Only ~1/3 of contracts carry a subscriptionID, so we
  -- key by subscription first and fall back to the customer (a COMPLETED
  -- contract signed on/after the sub was added).
  SELECT fieldRoutes_subscriptionID AS sid, fieldRoutes_customerID AS cid,
         fieldRoutes_documentState AS doc_state,
         SAFE.PARSE_DATE('%Y-%m-%d', NULLIF(LEFT(fieldRoutes_dateSigned,10),'0000-00-00')) AS signed_on
  FROM \`${PROJECT}.${DATASET}.FieldRoutesContract\`
  WHERE fieldRoutes_documentState IN ('COMPLETED','WIP')
),
sigsub AS (
  SELECT sid,
         MAX(IF(doc_state='COMPLETED', signed_on, NULL)) AS signed_on,
         COUNTIF(doc_state='WIP') AS wip
  FROM sig WHERE sid IS NOT NULL AND sid NOT IN ('','0') GROUP BY 1
),
sigcust AS (
  SELECT cid,
         MAX(IF(doc_state='COMPLETED', signed_on, NULL)) AS signed_on,
         COUNTIF(doc_state='WIP') AS wip
  FROM sig WHERE cid IS NOT NULL AND cid != '' GROUP BY 1
)
SELECT
  s.fieldRoutes_subscriptionID AS subscription_id,
  s.fieldRoutes_customerID AS customer_id,
  IF(LOWER(COALESCE(s.fieldRoutes_activeText, '')) = 'active', NULL, COALESCE(cxl.reason, cxf.reason)) AS subscription_cancellation_reason,
  sv.reason AS save_reason,
  sv.called AS save_called,
  (SELECT MIN(p.paid_on) FROM pay p WHERE p.cid = s.fieldRoutes_customerID AND p.paid_on >= LEFT(s.fieldRoutes_dateAdded,10)) AS first_paid_date,
  (SELECT ROUND(SUM(p.amt), 2) FROM pay p WHERE p.cid = s.fieldRoutes_customerID AND p.paid_on >= LEFT(s.fieldRoutes_dateAdded,10)) AS collected_since_sale,
  CAST(COALESCE(sigsub.signed_on,
           IF(sigcust.signed_on >= DATE_SUB(SAFE.PARSE_DATE('%Y-%m-%d', NULLIF(LEFT(s.fieldRoutes_dateAdded,10),'0000-00-00')), INTERVAL 1 DAY),
              sigcust.signed_on, NULL),
           IF(LEFT(s.fieldRoutes_dateAdded,10) < '2026-01-01', SAFE.PARSE_DATE('%Y-%m-%d', NULLIF(LEFT(s.fieldRoutes_contractAdded,10),'0000-00-00')), NULL)) AS STRING) AS contract_signed_at,
  CASE
    WHEN sigsub.signed_on IS NOT NULL
      OR sigcust.signed_on >= DATE_SUB(SAFE.PARSE_DATE('%Y-%m-%d', NULLIF(LEFT(s.fieldRoutes_dateAdded,10),'0000-00-00')), INTERVAL 1 DAY)
      OR (LEFT(s.fieldRoutes_dateAdded,10) < '2026-01-01'
          AND SAFE.PARSE_DATE('%Y-%m-%d', NULLIF(LEFT(s.fieldRoutes_contractAdded,10),'0000-00-00')) IS NOT NULL) THEN 'signed'
    WHEN COALESCE(sigsub.wip,0) > 0 OR COALESCE(sigcust.wip,0) > 0 THEN 'sent'
    ELSE 'none' END AS contract_state
FROM sub s
LEFT JOIN cxl   ON cxl.sid   = s.id
LEFT JOIN cxf   ON cxf.sid   = s.id
LEFT JOIN sv    ON sv.sid    = s.fieldRoutes_subscriptionID
LEFT JOIN sigsub  ON sigsub.sid  = s.fieldRoutes_subscriptionID
LEFT JOIN sigcust ON sigcust.cid = s.fieldRoutes_customerID
WHERE s.fieldRoutes_customerID IS NOT NULL AND s.fieldRoutes_customerID != ''${onlyClause}`;
}

module.exports = { buildFillSQL };
