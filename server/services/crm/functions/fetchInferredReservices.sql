-- Inferred reservices — outreach-signals (per Isaac, Dec 8 2026).
-- Params: @start ('YYYY-MM-DD') first day of the window; @early_days (20) how many days sooner than normal counts;
--         @first_days (60) how long after a plan's first service counts as "the first 2 months".
--
-- RIDD does not use FieldRoutes reservices (no appointment carries a reservice reason): a customer who needs
-- someone back out gets a full visit scheduled on their plan. Isaac's rule for spotting one: "look at the
-- scheduled appointment frequency and if there are appointments closer than 15 days or more in advance of their
-- normal frequency, it's probably a reservice." Raised to 20 days the same day ("lets raise it to 20 days, not 15").
--
-- So: completed appointments on a recurring plan (frequency of 30 days or more), in date order. A visit is an
-- inferred reservice when it came at least @early_days sooner after the visit before it than the plan expects.
-- What the plan expects is its frequency, except right after the initial service, where FieldRoutes schedules the
-- first regular visit `followupService` days out when that is set.
-- One row per ACTIVE customer with at least one in the window:
--   visits = inferred reservices in the window;
--   early  = 1 when one of them fell within @first_days of that plan's first completed service.
WITH act AS (
  SELECT DISTINCT fieldRoutes_customerID AS cid
  FROM {{T:FieldRoutesCustomer}}
  WHERE fieldRoutes_status = '1'
),
sub AS (
  SELECT fieldRoutes_subscriptionID AS sid, fieldRoutes_customerID AS cid,
         SAFE_CAST(fieldRoutes_frequency AS INT64) AS freq, SAFE_CAST(fieldRoutes_followupService AS INT64) AS fu
  FROM {{T:FieldRoutesSubscription}} WHERE TRUE
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_subscriptionID ORDER BY updatedAt DESC) = 1
),
ap AS (
  SELECT fieldRoutes_appointmentID AS aid, fieldRoutes_subscriptionID AS sid, fieldRoutes_status AS st, fieldRoutes_isInitial AS ini,
         SAFE.PARSE_DATE('%F', LEFT(fieldRoutes_date, 10)) AS d
  FROM {{T:FieldRoutesAppointment}} WHERE TRUE
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_appointmentID ORDER BY updatedAt DESC) = 1
),
seq AS (
  SELECT sid, d,
         LAG(d) OVER (PARTITION BY sid ORDER BY d, aid) AS prev_d,
         LAG(ini) OVER (PARTITION BY sid ORDER BY d, aid) AS prev_ini,
         MIN(d) OVER (PARTITION BY sid) AS first_d
  FROM ap
  WHERE st = '1' AND sid NOT IN ('-1', '0', '') AND d IS NOT NULL
),
g AS (
  SELECT sub.cid, seq.d, seq.first_d, DATE_DIFF(seq.d, seq.prev_d, DAY) AS gap,
         CASE WHEN seq.prev_ini = '1' AND sub.fu > 0 THEN sub.fu ELSE sub.freq END AS expect
  FROM seq JOIN sub USING (sid)
  WHERE seq.prev_d IS NOT NULL AND sub.freq >= 30
)
SELECT g.cid AS customer_id, COUNT(*) AS visits,
       MAX(IF(DATE_DIFF(g.d, g.first_d, DAY) <= @first_days, 1, 0)) AS early
FROM g JOIN act ON act.cid = g.cid
WHERE g.d >= DATE(@start) AND g.gap >= 1 AND g.gap <= g.expect - @early_days
GROUP BY 1
