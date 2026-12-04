// Service addresses for the customers on screen (per Isaac, Dec 4 2026) — the Loyalty cards show the address with a
// link that opens it in Google Maps. The screen asks only for the cards it is showing, in batches, and nothing is
// stored outside FieldRoutes' own mirror. shapeAddress / shapeAddresses are the parts a test can pin.
import { sql, getAccessToken, queryObjects } from '../../../config/bigquery.js';

const ADDRESS_SQL = sql(import.meta.url, 'fetchCustomerAddress');
export const ADDRESS_MAX_IDS = 300;

// → { street, city, state, zip, line } or null when FieldRoutes has no street on file (a ZIP alone is not an address).
export function shapeAddress(row) {
  if (!row) return null;
  const t = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const street = t(row.street), city = t(row.city), state = t(row.state), zip = t(row.zip);
  if (!street) return null;
  const tail = [city, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return { street, city, state, zip, line: tail ? street + ', ' + tail : street };
}
// Every id asked for comes back: an address, or null when there is none on file.
export function shapeAddresses(ids, rows) {
  const out = {}; for (const id of ids || []) out[id] = null;
  for (const r of rows || []) { if (r && r.customer_id != null && String(r.customer_id) in out) out[String(r.customer_id)] = shapeAddress(r); }
  return out;
}

export async function fetchCustomerAddresses(ids) {
  const clean = [...new Set((Array.isArray(ids) ? ids : [ids]).map(x => String(x == null ? '' : x).replace(/\D/g, '')).filter(Boolean))];
  if (!clean.length) throw Object.assign(new Error('customer_ids is required.'), { status: 400 });
  if (clean.length > ADDRESS_MAX_IDS) throw Object.assign(new Error('Up to ' + ADDRESS_MAX_IDS + ' customers per request (got ' + clean.length + ').'), { status: 400 });
  const token = await getAccessToken();
  const rows = await queryObjects(token, ADDRESS_SQL, { ids: clean.join(',') });
  return { addresses: shapeAddresses(clean, rows) };
}
