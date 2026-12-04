-- One customer's service address from FieldRoutes (per Isaac, Dec 4 2026): the Loyalty cards show it with a link
-- that opens the address in Google Maps. @id is one FieldRoutes customer id. The customer table can hold more than
-- one row per customer (one per sync split): the newest is used. Service address only, never the billing address.
SELECT fieldRoutes_customerID AS customer_id,
       TRIM(IFNULL(fieldRoutes_address, '')) AS street, TRIM(IFNULL(fieldRoutes_city, '')) AS city,
       TRIM(IFNULL(fieldRoutes_state, '')) AS state, TRIM(IFNULL(fieldRoutes_zip, '')) AS zip
FROM {{T:FieldRoutesCustomer}}
WHERE fieldRoutes_customerID = @id
QUALIFY ROW_NUMBER() OVER (PARTITION BY fieldRoutes_customerID ORDER BY updatedAt DESC) = 1
