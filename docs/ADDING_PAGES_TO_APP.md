# Adding a page to the app

How a new top-level page gets into the sales app, written from adding Commission Credit (`app/src/ticketdata/`, December 2026). `CLAUDE.md` says where each kind of file lives; this is the order to do it in. Read `MIGRATION.md` first, as always.

## Before you start: does it need the server?

A page that reads Supabase under RLS needs no server code (rule 1). A page needs a server endpoint only when the read needs a secret. Commission Credit and Commissions both read a separate API with a key, so each has a pass-through under `server/services/`. If yours does too, do steps 1 and 2; otherwise start at step 3.

## 1. The server pass-through (only if a secret is involved)

`server/services/<domain>/`:

- `functions/<name>Client.js` — pure: an allowlist of upstream routes, an allowlist of query parameters, a cache, and `{ status, body }` handed back untouched. No imports from `config/`; everything arrives as arguments so it can be tested with a fake fetch.
- `index.js` — `router.get('/<domain>/:route', requireRole([...]), …)`. It adds the key and nothing else.
- `server/test/<name>-client.test.js` — the fixture test.

Nothing registers the folder: `server/index.js` reads `services/` at start-up and mounts every folder whose `index.js` exports `router` (and `jobs`, an empty array if there are none) under `/api`. The folder name is only a label; the paths come from the router.

A new domain folder needs a dated paragraph in `docs/DECISIONS.md`. A new secret needs a row in `server/config/env.js` and a line in `server/.env.example`. Reusing an existing key (as ticket-data reuses DASHP's) needs neither.

Check it: `npm test --workspace server`, then open `/api/<domain>/connection` (or the equivalent) on the deploy.

## 2. Decide who can see it

The roles on `requireRole([...])` in the server and `canView` in the page's `module.js` must name the same people. Widen one, widen the other.

## 3. The page: one folder in `app/src/`

| File | Holds |
|---|---|
| `api.js` | The only place that fetches. A store under `state.modules.<id>`, one cached read, the error wording |
| `ui.js` | Small pieces this page needs. Reuse `dashp/ui.js` for the table, tiles, tabs, select, notice and expandable card so pages look alike |
| one file per screen | Each returns an element built with `el()` from what `api.js` gives it |
| `module.js` | The top bar, which screen shows, and `registerRiddModule({ id, label, title, icon, canView, render })` |

Things that have bitten:

- **State.** Keep everything in `state.modules.<id>`. Never add top-level keys to `state`.
- **Re-rendering.** `mountApp()` rebuilds the page. Anything the person is typing into must redraw only its own results (as `dashpTable` and the customer search do), or the cursor is lost.
- **`replaceChildren(a, null)`** prints the word "null". Filter out nulls first. `el()` skips null children; the DOM does not.
- **Rule 2.** The browser renders; it does not compute. Counts and totals come from the server. Regrouping rows the server already counted, for a chart, is the limit.
- **Classes.** `app/public/tailwind.css` is prebuilt and stale. Use classes that already appear in `app/src/`, or inline `style`. A class that is not in the sheet silently does nothing.
- **Money.** `fmt.usd0` rounds to dollars. Small amounts need their own formatter.

## 4. Add the files to the bundle

Every new file gets a line in `app/src/bundle.order.js`, or the bundle refuses. Put them where they should run:

- after anything whose top-level `const` they read when they load;
- after `dashp/ui.js` if they reuse its pieces (functions are hoisted, so this is for tidiness more than need);
- `module.js` last in the folder, because it calls `registerRiddModule` as it loads.

## 5. Routing, the nav and `netlify.toml`

**Routing and the nav:** nothing to do. `registerRiddModule` puts the page in the nav, and `boot()` already maps `#<id>` to it for every registered module. `TAB_TITLES` and `HASH_MAP` in `shell/app-shell.js` are for the older built-in tabs; leave them alone.

**`netlify.toml`: one rule per server path.** Until the port is finished there is no blanket `/api/*` rule; each path that lives on the server has its own. A new `/api/<domain>/...` needs this block, in the Cloud Run section, above the final `/*` catch-all:

```toml
[[redirects]]
  from = "/api/<domain>/*"
  to   = "https://ridd-sales-platform-69617826151.us-west3.run.app/api/<domain>/:splat"
  status = 200
  force = true
```

Without it the call falls through to the catch-all and gets `index.html` back with status 200. The page then shows "unavailable (HTTP 200)", and opening the `/api/...` address in a tab shows the app's loading screen. This has happened twice: `/api/crm/*` (Dec 4, 2026) and `/api/ticket-data/*` (Dec 8, 2026).

## 6. Check and hand over

1. `npm run bundle`, then `npm run check` (the CI gate).
2. Open the deploy preview on a phone and a desktop. Load every tab, open a detail, search, and force one error (sign out in another tab, or point at a route that does not exist).
3. If the page reuses pieces from another module, open that module too.
4. Open the PR, point at the preview, stop. You never merge.

## Changing a page that already exists

**The app (anything under `app/src/`)**

1. Edit the file in `app/src/<feature>/`. Never edit `app/public/app.js`; it is generated.
2. A new file needs its line in `app/src/bundle.order.js`. An edited file needs nothing.
3. `npm run bundle`, then `npm run check`.
4. Push. Netlify builds a preview for the branch; a failed check keeps the previous version live.
5. Open the PR and point at the preview. On merge to `main`, Netlify publishes it. Nothing by hand.

**The server (anything under `server/`)**

1. Edit the file in `server/services/<domain>/`. Keep the logic in `functions/`, the routes in `index.js`.
2. Update or add the fixture test in `server/test/`; `npm test --workspace server`.
3. A new secret: `server/config/env.js`, `server/.env.example`, and the value in Cloud Run → Variables & Secrets before the merge.
4. Open the PR. A merge to `main` that touches `server/**` builds and deploys through the Cloud Build trigger. Nothing by hand.
5. Only if a job's `schedule` changed: `npm run schedules -- --apply`.

**When a change needs both**

Merge the server first, then the app. A page that calls a route the server does not have yet shows an error; a route nothing calls yet harms no one. The same goes one step further back: if the route reads a separate API (as Commissions and Commission Credit do), deploy that API before either.

## Where to look for a worked example

`app/src/dashp/` (Commissions) and `app/src/ticketdata/` (Commission Credit) follow this layout file for file. Their header comments say what each file is for.