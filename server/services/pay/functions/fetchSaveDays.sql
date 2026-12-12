-- Loyalty saves and cancels per rep per DAY — loyalty-save-rates (per Isaac, Dec 9 2026, for Loyalty's 10 Days of
-- RIDDMAS: "we should be able to pull in the metrics from either rev hawk or field routes").
-- Params: @start     ('YYYY-MM-DD') — how far back to read saves and notes to match a RevHawk user to an employee
--                                     (the same window fetchSaveRates.sql uses, so the two agree on who is who);
--         @days_from ('YYYY-MM-DD') — the first day to return.
--
-- A save   = a RevHawk save record marked qualified, on the day of the call (Mountain time). RevHawk says whether the
--            customer was in contract (`inContract`); no value reads as out of contract.
-- Saved ARR = the annual recurring value on the FieldRoutes subscription that was saved.
-- A cancel = a FieldRoutes subscription that employee cancelled that day. It is in contract when its agreement term
--            (date added + agreement length in months) had not ended on the cancel date; a plan with no term is out.
-- `matched` of `all_saves` is how strong the user-to-employee match is; the job drops a weak one, as for the months.
WITH saves AS (
  SELECT userId, id, customerId, subscriptionId, IFNULL(inContract, FALSE) AS inc, DATE(callDate, 'America/Denver') AS d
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
emps AS (
  SELECT CAST(fieldRoutes_employeeID AS STRING) AS eid,
         TRIM(REGEXP_REPLACE(CONCAT(IFNULL(fieldRoutes_fname, ''), ' ', IFNULL(fieldRoutes_lname, '')), r'\s+', ' ')) AS emp
  FROM {{T:FieldRoutesEmployee}} WHERE TRUE
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_employeeID ORDER BY updatedAt DESC) = 1
),
subs AS (
  SELECT CAST(fieldRoutes_subscriptionID AS STRING) AS sid, CAST(fieldRoutes_cancelledBy AS STRING) AS eid,
         LEFT(fieldRoutes_dateCancelled, 10) AS cd,
         SAFE_CAST(fieldRoutes_annualRecurringValue AS FLOAT64) AS arr,
         SAFE_CAST(fieldRoutes_agreementLength AS INT64) AS len,
         SAFE.PARSE_DATE('%Y-%m-%d', LEFT(fieldRoutes_dateAdded, 10)) AS added
  FROM {{T:FieldRoutesSubscription}} WHERE TRUE
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_subscriptionID ORDER BY updatedAt DESC) = 1
),
-- A subscription cancelled as part of a renewal is not a lost customer, so it is not a cancel (per Isaac, Dec 11 2026:
-- "renewals do NOT count against their save rate"). It is one whose latest FieldRoutes cancellation note has a reason
-- starting "Renewal" ("Renewal - Outbound", "Renewal - Service Pro Upsell", ...). From December 2026 on: earlier
-- months keep the numbers their scorecards were written with.
renew AS (
  SELECT CAST(fieldRoutes_referenceID AS STRING) AS sid
  FROM {{T:FieldRoutesCancellationNote}}
  WHERE IFNULL(CAST(fieldRoutes_referenceID AS STRING), '') NOT IN ('', '0')
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_referenceID ORDER BY fieldRoutes_dateUpdated DESC, fieldRoutes_date DESC) = 1
    AND STARTS_WITH(LOWER(TRIM(IFNULL(fieldRoutes_cancellationReason, ''))), 'renewal')
),
sday AS (
  SELECT w.emp, s.d, COUNTIF(s.inc) AS saves_in, COUNTIF(NOT s.inc) AS saves_out,
         SUM(IF(s.inc, IFNULL(b.arr, 0), 0)) AS arr_in, SUM(IF(NOT s.inc, IFNULL(b.arr, 0), 0)) AS arr_out,
         MAX(w.c) AS matched, MAX(t.all_saves) AS all_saves, ANY_VALUE(s.userId) AS user_id
  FROM saves s JOIN who w USING (userId) JOIN tot t USING (userId)
  LEFT JOIN subs b ON b.sid = s.subscriptionId
  WHERE s.d >= DATE(@days_from)
  GROUP BY 1, 2
),
cday AS (
  SELECT e.emp, SAFE.PARSE_DATE('%Y-%m-%d', b.cd) AS d,
         COUNTIF(b.added IS NOT NULL AND IFNULL(b.len, 0) > 0 AND DATE_ADD(b.added, INTERVAL b.len MONTH) > SAFE.PARSE_DATE('%Y-%m-%d', b.cd)) AS cancels_in,
         COUNTIF(NOT (b.added IS NOT NULL AND IFNULL(b.len, 0) > 0 AND DATE_ADD(b.added, INTERVAL b.len MONTH) > SAFE.PARSE_DATE('%Y-%m-%d', b.cd))) AS cancels_out
  FROM subs b JOIN emps e ON e.eid = b.eid
  LEFT JOIN renew r ON r.sid = b.sid
  WHERE b.cd >= @days_from AND b.cd <= CAST(CURRENT_DATE('America/Denver') AS STRING)
    AND NOT (r.sid IS NOT NULL AND b.cd >= '2026-12-01')
  GROUP BY 1, 2
)
SELECT CAST(COALESCE(s.d, c.d) AS STRING) AS d, COALESCE(s.emp, c.emp) AS rep, s.user_id,
       IFNULL(s.saves_in, 0) AS saves_in, IFNULL(s.saves_out, 0) AS saves_out,
       ROUND(IFNULL(s.arr_in, 0), 2) AS arr_in, ROUND(IFNULL(s.arr_out, 0), 2) AS arr_out,
       IFNULL(c.cancels_in, 0) AS cancels_in, IFNULL(c.cancels_out, 0) AS cancels_out,
       s.matched, s.all_saves
FROM sday s FULL OUTER JOIN cday c ON c.emp = s.emp AND c.d = s.d
WHERE COALESCE(s.d, c.d) IS NOT NULL
ORDER BY 1, 2
