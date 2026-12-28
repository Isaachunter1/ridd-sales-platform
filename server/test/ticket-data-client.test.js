// ticket-data client: the allowlist, the per-route cache, and pass-through of the API's own answers.
// Fixture-tested with a fake fetch, like dashp-client.test.js. Run: node --test server/test/ticket-data-client.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTicketDataClient, upstreamUrl, ROUTES, PARAMS } from '../services/ticket-data/functions/ticketDataClient.js';

const BASE = 'https://example.run.app/fn';
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });

test('upstreamUrl: allowlisted routes live under ticket-data/, relative to the base path', () => {
  assert.equal(upstreamUrl(BASE, 'customers', { q: 'smith' }).toString(), BASE + '/ticket-data/customers?q=smith');
  assert.equal(upstreamUrl(BASE + '/', 'status', {}).toString(), BASE + '/ticket-data/status');
  assert.equal(upstreamUrl(BASE, 'company-summary', {}), null);
  assert.equal(upstreamUrl(BASE, '../company-summary', {}), null);
});

test('upstreamUrl: only known parameters, each within its own length', () => {
  const u = upstreamUrl(BASE, 'customers', { q: 'a'.repeat(100), limit: '20', bogus: '1', employee_id: ['a', 'b'] });
  assert.equal(u.searchParams.get('q').length, 100);
  assert.equal(u.searchParams.get('limit'), '20');
  assert.equal(u.searchParams.has('bogus'), false);
  assert.equal(u.searchParams.has('employee_id'), false);            // a repeated parameter arrives as an array: dropped
  assert.equal(upstreamUrl(BASE, 'customers', { q: 'a'.repeat(101) }).searchParams.has('q'), false);
  assert.ok(PARAMS.get('quarters') > 50);                           // quarters lists run past the dashp client's 50
});

test('get: a good answer is cached for that route\'s time, then read again', async () => {
  let calls = 0; let now = 1000;
  const c = createTicketDataClient({ baseUrl: BASE, token: 'k', now: () => now, fetchImpl: async (url, init) => { calls += 1; assert.equal(init.headers['X-API-Token'], 'k'); return json(200, { ok: true, data: { url } }); } });
  const a = await c.get('customers', { q: 'smith' });
  const b = await c.get('customers', { q: 'smith' });
  assert.deepEqual([a.status, a.cache, b.cache, calls], [200, 'miss', 'hit', 1]);
  now += ROUTES.get('customers') + 1;
  assert.equal((await c.get('customers', { q: 'smith' })).cache, 'miss');
  assert.equal(calls, 2);
  assert.ok(ROUTES.get('overview') > ROUTES.get('customers'));      // the heavy reads are kept longer than a search
});

test('get: the API\'s own errors pass through untouched and are never cached', async () => {
  let calls = 0;
  const c = createTicketDataClient({ baseUrl: BASE, token: 'k', fetchImpl: async (url) => { calls += 1;
    return url.includes('customer_id=999') ? json(404, { ok: false, error: 'customer_not_found', message: 'x', customer_id: '999' }) : json(429, { ok: false, error: 'rate_limited', retry_after_seconds: 9 }, { 'retry-after': '9' }); } });
  const nf = await c.get('customer', { customer_id: '999' });
  assert.deepEqual([nf.status, nf.body.error, nf.body.customer_id], [404, 'customer_not_found', '999']);
  await c.get('customer', { customer_id: '999' });
  assert.equal(calls, 2);
  const rl = await c.get('status', {});
  assert.deepEqual([rl.status, rl.body.retry_after_seconds, rl.retryAfter], [429, 9, '9']);
});

test('get: this server\'s own three errors', async () => {
  assert.equal((await createTicketDataClient({}).get('status', {})).body.error, 'ticket_data_not_configured');
  const down = createTicketDataClient({ baseUrl: BASE, token: 'k', fetchImpl: async () => { throw new Error('boom'); } });
  assert.deepEqual([(await down.get('status', {})).status, (await down.get('status', {})).body.error], [502, 'ticket_data_unreachable']);
  const html = createTicketDataClient({ baseUrl: BASE, token: 'k', fetchImpl: async () => new Response('<html>', { status: 502 }) });
  assert.equal((await html.get('status', {})).body.error, 'ticket_data_bad_response');
  const good = createTicketDataClient({ baseUrl: BASE, token: 'k', fetchImpl: async () => json(200, { ok: true, data: {} }) });
  assert.equal((await good.get('nope', {})).body.error, 'unknown_route');
});

test('connection: tells a v1 API (no ticket-data routes) from a wrong key from a good link', async () => {
  const mk = (status, body) => createTicketDataClient({ baseUrl: BASE, token: 'k', fetchImpl: async () => json(status, body) });
  assert.deepEqual((({ reachable, authorized }) => [reachable, authorized])(await mk(200, { ok: true, data: {} }).connection()), [true, true]);
  const v1 = await mk(404, { ok: false, error: 'unknown_route', message: 'Unknown route' }).connection();
  assert.deepEqual([v1.reachable, v1.authorized, /v2/.test(v1.message)], [true, false, true]);
  const badKey = await mk(401, { ok: false, error: 'unauthorized', message: 'Invalid or missing API token' }).connection();
  assert.deepEqual([badKey.reachable, badKey.authorized], [true, false]);
  assert.equal((await createTicketDataClient({}).connection()).configured, false);
});
