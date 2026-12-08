// ┌─ ticketdata/api ──────────────────────────────────────────────────────────
// │ COMMISSION CREDIT — the data half. Customers, employees, ticket items, who
// │ is credited and every change of credit come from the copy of FieldRoutes,
// │ read through this app's own server at /api/ticket-data/* (server/services/
// │ ticket-data — a pass-through that adds the API key; admins and developers).
// │
// │ This file is the ONLY place that fetches or knows the error codes:
// │   tdLoad(path)     fetch + cache one read, re-render the page when it lands
// │   tdGet(path)      the same read as a promise, for a part of the page that
// │                    redraws itself (the customer search box)
// │ The response shapes are documented in sales-app-api's README ("Ticket data:
// │ guide for frontend builders"). The screens read them as they come; the
// │ helpers at the foot of this file turn the repeated bits (a person, a line's
// │ credit, a timestamp) into text.
// │
// │ Nothing is calculated here: every count and amount is the API's own.
// └────────────────────────────────────────────────────────────────────────

const TD_CACHE_MS = 60 * 1000;                 // customer, employee, search, credit changes
const TD_CACHE_SLOW_MS = 5 * 60 * 1000;        // the overview reads (they total every ticket item)
const TD_RETRY_MS = 20 * 1000;                 // a failed read is retried on the next render after this
const TD_SLOW = /^(overview|unaccredited-items|ticket-items|ticket-items-chart|employees)(\?|$)/;

// Everything the Commission Credit screens remember lives here (never in top-level state keys).
function tdStore() {
  state.modules = state.modules || {};
  const S = state.modules.ticketdata = state.modules.ticketdata || {};
  S.cache = S.cache || {}; S.sort = S.sort || {}; S.search = S.search || {}; S.filter = S.filter || {}; S.open = S.open || {};
  return S;
}

// One read, as a promise that always resolves to a slot:
//   { status: 'ok' | 'empty' | 'error', data, error, code }
// 'empty' = the mirror does not hold that customer or employee yet (the API's 404) — an empty state, not an error.
function tdGet(path) {
  const S = tdStore();
  const cur = S.cache[path];
  const keep = TD_SLOW.test(path) ? TD_CACHE_SLOW_MS : TD_CACHE_MS;
  if (cur && (cur.status === 'loading' || Date.now() - cur.at < (cur.status === 'error' ? TD_RETRY_MS : keep))) return cur.promise;
  const slot = S.cache[path] = { status: 'loading', data: null, error: null, code: 0, at: Date.now(), promise: null };
  slot.promise = _apiAuthHeaders({ accept: 'application/json' })
    .then(h => fetch('/api/ticket-data/' + path, { headers: h }))
    .then(r => r.json().catch(() => null).then(j => ({ code: r.status, j })))
    .then(({ code, j }) => {
      slot.code = code;
      if (code === 200 && j && j.ok) { slot.status = 'ok'; slot.data = j.data; }
      else if (code === 404 && j && (j.error === 'customer_not_found' || j.error === 'employee_not_found')) slot.status = 'empty';
      else { slot.status = 'error'; slot.error = tdErrorText(code, j); }
    })
    .catch(e => { slot.status = 'error'; slot.error = 'Could not reach the server (' + String((e && e.message) || e) + ').'; })
    .then(() => { slot.at = Date.now(); return slot; });
  return slot.promise;
}

// The same read for a whole screen: returns the slot straight away ('loading' first) and re-renders when it lands.
function tdLoad(path) {
  const S = tdStore();
  const before = S.cache[path];
  const p = tdGet(path);
  const slot = S.cache[path];
  if (slot.status === 'loading' && slot !== before) p.then(() => { if (state.view === 'ticketdata') mountApp(); });
  return slot;
}

// The wording for each failure (sales-app-api README → "Errors").
function tdErrorText(code, j) {
  const err = j && j.error;
  if (code === 429) return 'Too many requests — try again in ' + ((j && j.retry_after_seconds) || 60) + ' seconds.';
  if (code === 401 && err !== 'unauthorized') return 'Your session expired — sign in again.';
  if (code === 403) return 'Your account can’t view commission credit (admins only).';
  if (err === 'ticket_data_not_configured' || err === 'auth_not_configured' || err === 'unauthorized') return 'Ticket data isn’t connected. Contact an admin.';
  if (err === 'ticket_data_unreachable' || err === 'ticket_data_bad_response') return 'Ticket data isn’t responding — try again in a minute.';
  if (err === 'unknown_route') return 'This screen needs a newer version of the ticket-data service (' + ((j && j.message) || 'unknown route') + ').';
  if (code >= 500) return 'Something went wrong loading this — try again.';
  return (j && (j.message || j.error)) || ('Ticket data is unavailable (HTTP ' + code + ').');
}

// Drop every cached read (the Refresh button). The server keeps its own short copy.
function tdRefresh() { tdStore().cache = {}; mountApp(); }

// ── Small coercions: a field the API left out reads as 0 / '' / [], never a crash ──
function tdNum(v) { const n = Number(v); return isFinite(n) ? n : 0; }
function tdStr(v) { return v == null ? '' : String(v); }
function tdObj(v) { return v && typeof v === 'object' ? v : {}; }
function tdArr(v) { return Array.isArray(v) ? v : []; }

// ── Text for the repeated bits ───────────────────────────────────────────────
// Dollars WITH cents: ticket items are small ($4.87 fees), so fmt.usd0 would round them away.
function tdUsd(n) { return tdNum(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' }); }
function tdInt(n) { return tdNum(n).toLocaleString('en-US'); }
// "Dec 1, 2:15 PM" in the viewer's own time zone; '' for nothing.
function tdWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d) ? tdStr(iso) : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function tdDay(iso) {
  if (!iso) return '';
  const d = new Date(String(iso).length === 10 ? iso + 'T12:00:00' : iso);
  return isNaN(d) ? tdStr(iso) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
// A person object from the API ({ person_id, name, department, active, third_party, known }) → their name, or the fallback.
function tdName(p, none) { return p && p.name ? p.name : (none || 'No one'); }
// "as of 2:15 PM" + whether to warn. Every ticket-data response carries as_of and stale.
function tdFreshness(data) {
  const d = tdObj(data);
  return { text: d.as_of ? 'FieldRoutes copy as of ' + tdWhen(d.as_of) : 'No successful sync recorded yet', stale: d.stale === true };
}
const TD_KINDS = { reassigned: 'Moved to another person', replaced: 'Removed and re-added', seller_changed: 'Seller changed', assigned: 'Credit given', removed: 'Credit removed', same_person: 'Same person, other ID' };
const TD_MOVED = { reassigned: 1, replaced: 1, seller_changed: 1 };
