-- Loyalty 90-day retention per rep (per Isaac, Dec 17 2026: Loyalty Indicators, "90 day retention rate from rev hawk").
-- Params: @start       ('YYYY-MM-DD') — how far back to read saves and notes to match a RevHawk user to an employee
--                                       (the same window fetchSaveRates.sql / fetchSaveDays.sql use, so all three agree on who is who);
--         @cohort_from ('YYYY-MM-DD') — the first save day to return.
--
-- A saved customer is RETAINED when the saved subscription was not cancelled within 90 days of the save call (a subscription still
-- active, or cancelled later, is kept). A subscription cancelled as part of a renewal (latest FieldRoutes cancellation note reason starts
-- "Renewal") is not a lost customer, so it counts as kept, the same rule the save rate uses. Only saves whose 90 days have fully passed
-- are returned, so a month's number never moves because the window was still open.
-- Returns one row per RevHawk user per save month: `saved` saves, `kept` of them retained, and the same `matched` / `all_saves`
-- strength-of-match columns as fetchSaveDays.sql (the job drops a weak match).
WITH saves AS (
  SELECT userId, id, customerId, subscriptionId, DATE(callDate, 'America/Denver') AS d
  FROM {{T:RevHawkSave}}
  WHERE status = 'qualified'
    AND DATE(callDate, 'America/Denver') >= DATE(@start)
    AND DATE(callDate, 'America/Denver') <= CURRENT_DATE('America/Denver')
),
notes AS (
  SELECT fieldRoutes_customerID AS cid, LEFT(fieldRoutes_date, 10) AS d,
         TRIM(REGEXP_REPLACE(fieldRoutes_employeeName, r'\s+', ' ')) AS emp
  FROM {{T:FieldRoutesNote}}
  WHERE LEFT(fieldRoutes_date, 10) >= @start AND IFNULL(fieldRoutes_employeeName, '') != ''
),
pairs AS (
  SELECT s.userId, n.emp, COUNT(DISTINCT s.id) AS c
  FROM saves s JOIN notes n ON n.cid = s.customerId AND n.d = CAST(s.d AS STRING)
  GROUP BY 1, 2
),
who AS (
  SELECT userId, emp, c FROM pairs WHERE TRUE
  QUALIFY ROW_NUMBER() OVER (PARTITION BY userId ORDER BY c DESC, emp) = 1
),
tot AS (SELECT userId, COUNT(*) AS all_saves FROM saves GROUP BY 1),
subs AS (
  SELECT CAST(fieldRoutes_subscriptionID AS STRING) AS sid, SAFE.PARSE_DATE('%Y-%m-%d', LEFT(fieldRoutes_dateCancelled, 10)) AS cd
  FROM {{T:FieldRoutesSubscription}} WHERE TRUE
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_subscriptionID ORDER BY updatedAt DESC) = 1
),
renew AS (
  SELECT CAST(fieldRoutes_referenceID AS STRING) AS sid
  FROM {{T:FieldRoutesCancellationNote}}
  WHERE IFNULL(CAST(fieldRoutes_referenceID AS STRING), '') NOT IN ('', '0')
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_referenceID ORDER BY fieldRoutes_dateUpdated DESC, fieldRoutes_date DESC) = 1
    AND STARTS_WITH(LOWER(TRIM(IFNULL(fieldRoutes_cancellationReason, ''))), 'renewal')
)
SELECT FORMAT_DATE('%Y-%m', s.d) AS ym, w.emp AS rep, ANY_VALUE(s.userId) AS user_id,
       COUNT(*) AS saved,
       COUNTIF(b.cd IS NULL OR b.cd > DATE_ADD(s.d, INTERVAL 90 DAY) OR r.sid IS NOT NULL) AS kept,
       MAX(w.c) AS matched, MAX(t.all_saves) AS all_saves
FROM saves s JOIN who w USING (userId) JOIN tot t USING (userId)
LEFT JOIN subs b ON b.sid = s.subscriptionId
LEFT JOIN renew r ON r.sid = s.subscriptionId
WHERE s.d >= DATE(@cohort_from) AND DATE_ADD(s.d, INTERVAL 90 DAY) <= CURRENT_DATE('America/Denver')
GROUP BY 1, 2
ORDER BY 1, 2
