-- Proactive Outreach signals — outreach-signals (per Isaac, Dec 8 2026).
-- Params: @start ('YYYY-MM-DD') — the first day of the window (the job passes 12 months back).
--
-- One row per ACTIVE customer who has at least one of:
--   resched     = appointments in the window whose FieldRoutes status is Re-Scheduled (-2);
--   noshow      = appointments in the window whose status is No Show (2);
--   fail_months = calendar months in the window with an Unsuccessful (status 0) card or ACH payment.
-- Failed payments are counted by MONTH, not by row: FieldRoutes retries a declined card, so one missed bill
-- is several Unsuccessful rows (measured Dec 8: 13,124 active customers had any failure and 13,068 of them had
-- two or more rows). Two different months is two separate bills that did not go through.
-- FieldRoutes does not say who moved a Re-Scheduled appointment (rescheduleReasonID is empty on every row),
-- so this includes visits the office moved as well as ones the customer moved.
WITH act AS (
  SELECT DISTINCT fieldRoutes_customerID AS cid
  FROM {{T:FieldRoutesCustomer}}
  WHERE fieldRoutes_status = '1'
),
appt AS (
  SELECT fieldRoutes_customerID AS cid, fieldRoutes_status AS st
  FROM {{T:FieldRoutesAppointment}}
  WHERE LEFT(fieldRoutes_date, 10) >= @start AND LEFT(fieldRoutes_date, 10) <= CAST(CURRENT_DATE('America/Denver') AS STRING)
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_appointmentID ORDER BY updatedAt DESC) = 1
),
a AS (
  SELECT cid, COUNTIF(st = '-2') AS resched, COUNTIF(st = '2') AS noshow
  FROM appt WHERE st IN ('-2', '2') GROUP BY 1
),
pay AS (
  SELECT fieldRoutes_customerID AS cid, fieldRoutes_status AS st, fieldRoutes_paymentMethod AS pm, LEFT(fieldRoutes_date, 7) AS ym
  FROM {{T:FieldRoutesPayment}}
  WHERE LEFT(fieldRoutes_date, 10) >= @start
  QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_paymentID ORDER BY updatedAt DESC) = 1
),
f AS (
  SELECT cid, COUNT(DISTINCT ym) AS fail_months
  FROM pay WHERE st = '0' AND pm IN ('3', '4') GROUP BY 1
)
SELECT act.cid AS customer_id, IFNULL(a.resched, 0) AS resched, IFNULL(a.noshow, 0) AS noshow, IFNULL(f.fail_months, 0) AS fail_months
FROM act
LEFT JOIN a ON a.cid = act.cid
LEFT JOIN f ON f.cid = act.cid
WHERE IFNULL(a.resched, 0) + IFNULL(a.noshow, 0) > 0 OR IFNULL(f.fail_months, 0) > 0
