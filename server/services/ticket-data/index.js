// ticket-data — read-only pass-through to the ticket-data routes of the DASHP
// API: the copy of FieldRoutes (customers, employees, ticket items, who is
// credited, and every change of credit), refreshed every few minutes.
//
//   GET /api/ticket-data/connection            is it connected? (admin)
//   GET /api/ticket-data/overview
//   GET /api/ticket-data/unaccredited-items    ?limit=
//   GET /api/ticket-data/ticket-items          ?quarters=
//   GET /api/ticket-data/ticket-items-chart    ?quarters=
//   GET /api/ticket-data/customers             ?q=&limit=
//   GET /api/ticket-data/customer              ?customer_id=&history_limit=&history_before=
//   GET /api/ticket-data/employees             ?q=&limit=
//   GET /api/ticket-data/employee              ?employee_id=
//   GET /api/ticket-data/credit-changes        ?from=&to=&kind=&employee_id=&limit=
//   GET /api/ticket-data/status                the mirror's health (passed through, like the rest)
//
// Same API and same key as services/dashp; these routes simply live under
// /ticket-data/ there. It is on the server because the key is a secret.
// Admins only. The answer is the API's own status and JSON envelope,
// unchanged, so the app's screens are written against its documented shapes
// (README.md in sales-app-api). No jobs: nothing is stored here.
import { Router } from 'express';
import env from '../../config/env.js';
import { requireRole, ADMIN_ROLES } from '../../middleware/auth.js';
import { createTicketDataClient } from './functions/ticketDataClient.js';

const client = createTicketDataClient({ baseUrl: env.DASHP_API_URL, token: env.DASHP_API_TOKEN });

export const router = Router();
export const jobs = [];
const TICKET_DATA_ROLES = [...ADMIN_ROLES, 'developer'];

router.get('/ticket-data/connection', requireRole(TICKET_DATA_ROLES), async (_req, res, next) => {
  try {
    res.set('cache-control', 'no-store');
    res.json(await client.connection());
  } catch (e) { next(e); }
});

router.get('/ticket-data/:route', requireRole(TICKET_DATA_ROLES), async (req, res, next) => {
  try {
    const r = await client.get(req.params.route, req.query);
    res.set('cache-control', 'no-store');          // customer and credit data: never cached by a browser or proxy
    res.set('x-ticket-data-cache', r.cache);
    if (r.retryAfter) res.set('retry-after', r.retryAfter);
    res.status(r.status).json(r.body);
  } catch (e) { next(e); }
});
