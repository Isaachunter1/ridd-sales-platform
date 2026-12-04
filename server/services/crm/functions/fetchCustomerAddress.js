// One customer's service address (per Isaac, Dec 4 2026) — the Loyalty cards show it with a link that opens it in
// Google Maps. One customer per request on purpose: the screen asks only for the card a rep has open, so the
// address book is never pulled in bulk and nothing is stored outside FieldRoutes' own mirror. shapeAddress is the
// part a test can pin.
import { sql, getAccessToken, queryObjects } from '../../../config/bigquery.js';

const ADDRESS_SQL = sql(import.meta.url, 'fetchCustomerAddress');

// → { street, city, state, zip, line } or null when FieldRoutes has no street on file (a ZIP alone is not an address).
export function shapeAddress(row) {
  if (!row) return null;
  const t = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const street = t(row.street), city = t(row.city), state = t(row.state), zip = t(row.zip);
  if (!street) return null;
  const tail = [city, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return { street, city, state, zip, line: tail ? street + ', ' + tail : street };
}

export async function fetchCustomerAddress(id) {
  const clean = String(id == null ? '' : id).replace(/\D/g, '');
  if (!clean) throw Object.assign(new Error('customer_id is required.'), { status: 400 });
  const token = await getAccessToken();
  const rows = await queryObjects(token, ADDRESS_SQL, { id: clean });
  return { customer_id: clean, address: shapeAddress(rows && rows[0]) };
}
