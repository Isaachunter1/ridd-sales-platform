-- Loyalty save rates per rep per month — loyalty-save-rates (per Isaac, Dec 3 2026).
-- Params: @start ('YYYY-MM-DD') — the first day of the earliest month wanted.
--
-- Save rate = saves ÷ (saves + cancels):
--   saves   = RevHawk save records marked qualified, by the day of the call (Mountain time);
--   cancels = FieldRoutes subscriptions that same rep cancelled in the month, renewals left out (see `renew`).
--
-- RevHawk names the rep by its own user id and this dataset has no RevHawk user table, so the id is matched
-- to a FieldRoutes employee by who left notes on the saved customers the same day (`matched` of `all_saves`
-- is how strong that match is — the job drops a weak one rather than credit the wrong person).
-- An employee has one FieldRoutes id per office, so cancels are added up by name.
WITH saves AS (
  SELECT userId, id, customerId, DATE(callDate, 'America/Denver') AS d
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
save_n AS (SELECT userId, FORMAT_DATE('%Y-%m', d) AS ym, COUNT(*) AS saves FROM saves GROUP BY 1, 2),
tot AS (SELECT userId, COUNT(*) AS all_saves FROM saves GROUP BY 1),
emps AS (
  SELECT CAST(fieldRoutes_employeeID AS STRING) AS eid,
         TRIM(REGEXP_REPLACE(CONCAT(IFNULL(fieldRoutes_fname, ''), ' ', IFNULL(fieldRoutes_lname, '')), r'\s+', ' ')) AS emp
  FROM {{T:FieldRoutesEmployee}} WHERE TRUE
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_employeeID ORDER BY updatedAt DESC) = 1
),
subs AS (
  SELECT fieldRoutes_subscriptionID AS sid, fieldRoutes_cancelledBy AS eid, LEFT(fieldRoutes_dateCancelled, 10) AS d
  FROM {{T:FieldRoutesSubscription}}
  WHERE LEFT(fieldRoutes_dateCancelled, 10) >= @start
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
cancels AS (
  SELECT e.emp, LEFT(s.d, 7) AS ym, COUNT(*) AS cancels
  FROM subs s JOIN emps e ON e.eid = s.eid
  LEFT JOIN renew r ON r.sid = CAST(s.sid AS STRING)
  WHERE NOT (r.sid IS NOT NULL AND s.d >= '2026-12-01')
  GROUP BY 1, 2
)
SELECT n.ym, n.userId AS user_id, w.emp AS rep, n.saves, IFNULL(c.cancels, 0) AS cancels, w.c AS matched, t.all_saves
FROM save_n n
JOIN who w USING (userId)
JOIN tot t USING (userId)
LEFT JOIN cancels c ON c.emp = w.emp AND c.ym = n.ym
ORDER BY n.ym, n.saves DESC
