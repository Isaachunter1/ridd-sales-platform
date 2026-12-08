// ┌─ ticketDataClient ───────────────────────────────────────────────────────
// │ Read-only client for the ticket-data routes of the DASHP API (the copy of
// │ FieldRoutes: customers, employees, ticket items, who is credited, and every
// │ change of credit). Same service and same key as dashpClient; its routes
// │ live under /ticket-data/. This server is a PASS-THROUGH: it adds the API
// │ key, forwards an allowlisted GET, and hands back the API's own status and
// │ JSON envelope untouched ({ ok, data } / { ok:false, error, message }).
// │
// │ Why a cache per route: the overview routes read every ticket item and take
// │ a few seconds, so they are kept for minutes; a search or a customer page
// │ should feel current, so those are kept for one. Best-effort, in memory.
// │
// │ No imports from config/ on purpose: everything arrives as arguments, so
// │ this can be fixture-tested with a fake fetch, like dashpClient.
// └────────────────────────────────────────────────────────────────────────

const MINUTE = 60000;

// The only upstream routes this server will call → how long a good answer is kept.
export const ROUTES = new Map([
  ['overview', 5 * MINUTE],
  ['unaccredited-items', 5 * MINUTE],
  ['ticket-items', 5 * MINUTE],
  ['ticket-items-chart', 5 * MINUTE],
  ['employees', 5 * MINUTE],
  ['customers', MINUTE],
  ['customer', MINUTE],
  ['employee', MINUTE],
  ['credit-changes', MINUTE],
  ['status', MINUTE / 2],
]);

// The only query parameters forwarded → the longest value allowed. The API
// validates the values itself and answers 400 naming the parameter; that
// answer is passed on.
export const PARAMS = new Map([
  ['q', 100], ['limit', 5], ['customer_id', 50], ['employee_id', 50], ['quarters', 200],
  ['from', 10], ['to', 10], ['kind', 120], ['history_limit', 5], ['history_before', 40],
]);

// route + query → the upstream URL, or null for a route that is not allowed.
// baseUrl may carry a path (a Cloud Function URL does), so the route is
// resolved relative to it rather than to the host root.
export function upstreamUrl(baseUrl, route, query = {}) {
  if (!ROUTES.has(route)) return null;
  const u = new URL('ticket-data/' + route, baseUrl.endsWith('/') ? baseUrl : baseUrl + '/');
  for (const [k, max] of PARAMS) {
    const v = query[k];
    if (typeof v === 'string' && v !== '' && v.length <= max) u.searchParams.set(k, v);
  }
  return u;
}

const fail = (status, error, message) => ({ status, body: { ok: false, error, message }, retryAfter: null, cache: 'none' });

export function createTicketDataClient({ baseUrl, token, fetchImpl = fetch, maxEntries = 500, timeoutMs = 20000, now = Date.now } = {}) {
  const configured = !!baseUrl && !!token;
  const cache = new Map();   // upstream URL → { at, body }

  async function call(url, headers) {
    const res = await fetchImpl(url, { method: 'GET', headers, signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* not JSON — handled by the caller */ }
    return { res, body };
  }

  // One allowlisted read. Always resolves to { status, body, retryAfter, cache }.
  async function get(route, query) {
    if (!configured) return fail(503, 'ticket_data_not_configured', 'Ticket data is not connected yet: set DASHP_API_URL and DASHP_API_TOKEN on the server.');
    const url = upstreamUrl(baseUrl, route, query);
    if (!url) return fail(404, 'unknown_route', 'No such ticket-data route: ' + route + '. Valid: ' + [...ROUTES.keys()].join(', '));
    const key = url.toString();
    const hit = cache.get(key);
    if (hit && now() - hit.at < ROUTES.get(route)) return { status: 200, body: hit.body, retryAfter: null, cache: 'hit' };
    let out;
    try { out = await call(key, { 'X-API-Token': token, Accept: 'application/json' }); }
    catch (e) { return fail(502, 'ticket_data_unreachable', 'Ticket data did not answer: ' + String((e && e.message) || e).slice(0, 200)); }
    const { res, body } = out;
    if (!body || typeof body !== 'object') return fail(502, 'ticket_data_bad_response', 'Ticket data answered HTTP ' + res.status + ' without JSON.');
    if (res.status === 200 && body.ok === true) {
      cache.delete(key);                                                       // re-insert so "oldest" means oldest stored
      if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);   // oldest out
      cache.set(key, { at: now(), body });
    }
    return { status: res.status, body, retryAfter: res.headers.get('retry-after'), cache: 'miss' };
  }

  // "Is it wired up?" — one real, keyed read of the lightest route. Never cached.
  //   reachable  = the read came back as the API's own JSON envelope
  //   authorized = that read is a 200 (so the key is right and the API is v2)
  // A 404 unknown_route here means the deployed API is still v1 (no ticket-data routes).
  async function connection() {
    const out = { configured, reachable: false, authorized: false, upstream_status: null, message: '' };
    if (!configured) { out.message = 'Set DASHP_API_URL and DASHP_API_TOKEN on the server.'; return out; }
    try {
      const r = await call(upstreamUrl(baseUrl, 'status', {}).toString(), { 'X-API-Token': token, Accept: 'application/json' });
      out.upstream_status = r.res.status;
      const envelope = !!r.body && typeof r.body === 'object' && typeof r.body.ok === 'boolean';
      out.reachable = envelope;
      out.authorized = envelope && r.res.status === 200;
      out.message = out.authorized ? 'Connected.'
        : envelope && r.body.error === 'unknown_route' ? 'The API answered, but it has no ticket-data routes. Deploy sales-app-api v2.'
        : envelope ? (r.body.message || 'The API answered HTTP ' + r.res.status)
        : 'HTTP ' + r.res.status + ' from that URL, but not an API answer — check DASHP_API_URL.';
    } catch (e) { out.message = 'Ticket data did not answer: ' + String((e && e.message) || e).slice(0, 200); }
    return out;
  }

  return { configured, get, connection };
}
