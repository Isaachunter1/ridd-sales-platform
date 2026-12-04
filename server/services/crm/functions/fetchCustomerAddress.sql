-- Service addresses from FieldRoutes for the customers on screen (per Isaac, Dec 4 2026): the Loyalty cards show the
-- address with a link that opens it in Google Maps. @ids is a comma-joined list of FieldRoutes customer ids (the
-- cards the board is showing, capped by the caller). The customer table can hold more than one row per customer
-- (one per sync split): the newest is used. Service address only, never the billing address.
WITH want AS (SELECT TRIM(id) AS cid FROM UNNEST(SPLIT(@ids, ',')) id WHERE TRIM(id) != '')
SELECT c.fieldRoutes_customerID AS customer_id,
       TRIM(IFNULL(c.fieldRoutes_address, '')) AS street, TRIM(IFNULL(c.fieldRoutes_city, '')) AS city,
       TRIM(IFNULL(c.fieldRoutes_state, '')) AS state, TRIM(IFNULL(c.fieldRoutes_zip, '')) AS zip
FROM {{T:FieldRoutesCustomer}} c JOIN want w ON w.cid = c.fieldRoutes_customerID
QUALIFY ROW_NUMBER() OVER (PARTITION BY c.fieldRoutes_customerID ORDER BY c.updatedAt DESC) = 1
