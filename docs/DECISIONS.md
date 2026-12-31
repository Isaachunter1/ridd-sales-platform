# DECISIONS.md

One dated paragraph per decision. Read before proposing to undo one. Add to the top.

**2026-10-28 · FieldRoutes call diet, edited in place in `netlify/` (Isaac's call).** We kept hitting FieldRoutes' rate limits; the app made ~15–18k calls a day. Isaac approved fixing the two big workers where they are instead of porting first, since the limit is hurting now. Changes: the live pull runs every 5 min (was 2) with a one-at-a-time lock; `subscription/search` uses `includeData=1` (a record missing any field the worker reads is still fetched with `get`); the add-ons sync reads plans changed since its last finished run (calendar day in Pacific time, 3-hour margin, marker never moves on a failed run) instead of the last 3 days, plus any plan whose sale row was logged since; the office list is cached a day in `app_settings.fr_office_cache`; a rate-limit response stops the run (no retries) and a stopped run never publishes the TV feeds; the nightly full sweep and reconcile run once (`minute < 5`), not three times. Expected: ~2–3k calls a day. The port to `server/` still happens on the normal schedule and carries these rules with it.

**2026-10-28 · Renewals are exempt from the audit flag.** A renewal's account still carries the Passed / Failed Audit flag from the original sale, so the flag says nothing about the renewal (per Isaac). Auto-approval (`server/services/sync/functions/stageRules.js`) no longer holds a renewal on a Failed Audit flag; it is approved on its next treatment (completed on/after the save) or its next paid bill, as before. The app hides the flag on renewals (Sales tab, Pay) and pay math already exempted them (`passedAuditExempt`). To pull it forward, `staging` was ported out of the sync worker ahead of the port order.

**2026-10-20 · The Tailwind rebuild is not part of the port.** `tailwind.css` as committed is stale: a rebuild over `app/src/**/*.js` adds 83 selectors and drops 40, and the app has been relying on hand-written gap-fill rules (now at the end of `app/src/styles/app.css`) for the missing ones. Swapping hand-written definitions for Tailwind's can move pixels, so it is its own commit after the port, verified on a deploy preview, with the gap-fill rules deleted one by one as Tailwind covers them. `npm run tailwind` and the repointed `app/tailwind.config.js` are ready for it.

**2026-10-20 · Images and `vendor-supabase.js` stay at the public root.** The architecture doc puts them in `app/public/img/` and `vendor/`; `app.js` names them by their root path (`'kobe-snake.png'`, `import './vendor-supabase.js'`). Moving them means editing code, which breaks the byte-identical check that the port rests on. They move in the ESM phase, when the import lines are rewritten anyway.

**2026-10-20 · The engine build writes two copies.** `packages/engine/dist/ridd-engine.js` is the package's `main` (what `smoke.js` and an `npm install` of the package load); `app/public/engine/dist/ridd-engine.js` + `latest.json` are what Netlify serves at the URLs Cam's server already uses. Two writes of the same bytes beat a redirect, which would have needed a publish-dir target anyway.

**2026-10-20 · `netlify.toml` stays at the repo root during the port.** Netlify resolves `netlify/functions` relative to the base directory, and the functions stay there until the last one ports. The file publishes `app/public` and runs the build from the root; it moves into `app/` when `netlify/` is deleted.

**2026-10-20 · One scope, explicit order.** The app bundle stays one concatenated module scope (no ESM yet); the concatenation order moved from filename numbers to `app/src/bundle.order.js`. Folders now say what a file is; the order file says when it runs. The bundler fails on a file that is on disk but unlisted, listed but missing, or listed twice.

**2026-10-20 · The health route is `/health`, not `/healthz`.** Google's front end in front of Cloud Run answers its own 404 for `/healthz`; the request never reaches the container (verified on the first deploy: `/` and `/api/sync-status` got through, `/healthz` did not). `/api/health` is the same handler so the Netlify `/api/*` redirect covers it.

**2026-10-20 · `GET /api/sync-status` stays open through the port.** The Netlify function had no auth and the app's health sheet calls it without an `Authorization` header. It returns timestamps only. Closing it is a two-sided change (caller + `requireRole()`), which is a behaviour change, so it waits until after the port and ships in one commit.

**2026-10-20 · Admin "Refresh now" goes to `POST /api/jobs/<name>`.** The server also answers `POST /jobs/<name>` (what Cloud Scheduler calls), but putting the admin kick under `/api/` means the app's single Netlify `/api/*` redirect covers it and the browser never needs the Cloud Run URL. Same handler; two paths.

**2026-10-20 · Cloud Scheduler schedules stay in UTC by default.** The Netlify crons were UTC and "schedules are carried over as-is". A job that needs a local wall-clock time sets `tz` on itself (the kill switch is `America/New_York`); `scripts/schedules.js` honours it. The 8am–11pm ET gating that some Netlify kickers did inside the function is preserved inside those jobs when they port, not moved into the cron.

**2026-10-20 · The lock is a partial unique index on `job_runs`.** One `running` row per job name, enforced by Postgres. A second kick inserts, gets 23505, answers 409. No advisory locks, no separate lock table, nothing to leak when a process dies; the 5 a.m. kill switch marks abandoned rows stale. Same table is the history and the health source.

**2026-10-20 · `DRY_RUN` means compute everything, write nothing, publish to disk.** `ctx.publish()` is the one path for published files; in a dry run it writes `server/dryrun/<path>`. That file is the port's proof: diffed against the Netlify output for the same window. Table writes check `ctx.dryRun` themselves. A dry run takes no lock, posts nothing to Slack, and writes no heartbeat.

**2026-10-20 · A missing env var does not crash the container.** `config/env.js` names the missing variables; `index.js` answers 503 on every route except `/health`, which lists them. Reason: in the Cloud Run console a revision has to exist before secrets can be attached to it, so the first deploy is always unconfigured. The doc's "exits with a one-line message" became "answers with a one-line message"; the information is the same.

**2026-10-20 · The old `x-sync-secret` gate's open-when-unset behaviour is gone.** `API_TOKEN` is required. A fresh environment without it answers 503, not "anyone may kick a job".

**2026-10-20 · SQL in `.sql` files with BigQuery named parameters.** Every query the Netlify worker built as a template literal becomes a file beside the function that runs it, with `{{T:Table}}` for the dataset prefix and `@start`/`@end` as parameters. Same query text, same plan; no string-built dates. Incident comments move with the SQL.

**2026-10-20 · One Express service on Cloud Run, Scheduler → HTTP.** Over Supabase Edge Functions (Deno, time limits, compute inside the system we least want to be bound to), over Cloud Run Jobs from day one (per-job switch later if any job passes an hour), over Cloud Run for the app too (Netlify previews are the human checkpoint). See `docs/ARCHITECTURE.md` → Considered and not chosen.

**2026-10-20 · Fixture test per pure function.** `rollupOfficeWeeks` has one; every `functions/*.js` that computes gets one when it ports. Ten rows in, known output out. The model makes tests pass reliably and notices silent breakage unreliably.

**2026-10-13 · (from the architecture doc)** No TypeScript on the app, no Kubernetes, no message queue, no GraphQL, no microservices, no ORM, no validation framework, no logging framework. None solves a problem this system has; each adds a layer the person running it day to day cannot see through.

**2026-11-16** — services/dashp: a pass-through, not a mirror. Technician and d2d commission results are computed on DASHP, a separate platform with its own database, and exposed through a read-only, rate-limited API (60 requests a minute, refreshed hourly). The server forwards five allowlisted GETs with the API key and returns DASHP's answer unchanged; admins only. This is an exception to "the server never proxies ordinary reads": the data is not in our Supabase, so there is no table to put a policy on, and the key is a secret. Nothing is stored or recalculated here. If the screens ever need to work while DASHP is down, the next step is an hourly job that copies the results into our own tables and lets the browser read them under RLS.

**2026-11-18 — services/slack: the end-of-day rep DM is a server job, not a browser feature.** The Notifications page was cleared down to the Slack connection and one thing that fires: `rep-eod`, an hourly job that sends each Inside Sales / Loyalty rep a DM once a day after the configured Mountain hour (revenue, subscriptions, pace for day/week/month/year, ACV vs $700, multi-year % vs 60%, Plaibook close rate). It reads the same published `indicators/latest.json.gz` the Revenue Pacer reads and copies the pacer's work-day arithmetic into `functions/eodReport.js` (pinned by `test/eod-report.test.js`) so the DM and the app agree. The bot token moves to the server as `SLACK_BOT_TOKEN`; the Netlify `slack-dm` function keeps its own copy until it ports. Send-time is a setting, so the wall-clock gate lives inside the job (DECISIONS 2026-10-20) and `app_settings.eod_report_state` makes a second kick in the same day a no-op. Sale Broadcast, First Blood and Pay Stub DMs lost their settings UI; their flags are forced off on the page’s next render so nothing fires from a switch nobody can see. Job kicks now carry the query string through as `ctx.params` (`?force=1`, `?preview=<profile id>` are the Settings buttons).

**2026-11-18 — services/marketing: LTV is a nightly cohort file; the browser models it.** `ltv-cohorts` runs one BigQuery query over every residential customer since 2021 (first recurring subscription = cohort month; collected payments and survivors by month since start; grouped all / office / Office Staff vs other / office×seller / FieldRoutes source) and publishes `marketing/ltv.json` (~45k rows → a few hundred KB). The projection — own curve while 150+ customers back a month, then the all-RIDD curve scaled to the population’s first months — lives in `app/src/integrations/marketing-ltv.js`, not the job, so the method can change without a Cloud Run deploy and the drill can show the choice. CAC stays the dashboard’s own month cell so LTV / CAC divides the same number the Cost-per-job tile shows. Not chosen: per-customer LTV in Supabase (nothing reads it per customer yet) and running the cohort math in the browser (payments are 1.9M rows — rule 2).

**2026-11-18 — POST /api/crm/customer-notes: the one on-demand BigQuery read.** The Sales export needs FieldRoutes general and cancellation notes, which the reporting snapshot never carried and which are too large and too sensitive to publish for every customer. The endpoint takes up to 400 customer ids the caller’s screen already shows and returns the newest five notes of each kind; system traffic (SMS, email, hook logs) is filtered in the SQL. It needs the BigQuery credential, so it is a server endpoint, not a browser read — the exception rule 1 allows. If exports grow past a few hundred accounts, the next step is a notes column in the snapshot, not a bigger endpoint.

**2026-11-23 — Office Staff backend goes monthly on 2027-01-01.** Isaac: backend locks at "4 invoices paid since the time the sale happens … new sale … add on … everything" (already the rule since Oct 14: `crm_paid_invoices` counted from each sale's own `sold_date`, initial invoice included), and "we are going to pay out backends every month on whatever is eligible from that month … instead of doing it quarterly", with "the close rate bonus will also move to monthly". Isaac runs one last manual quarterly backend, hands over every account still waiting, and monthly payouts start in February 2027. Rules: an account belongs to the month it locked (`audit_2_at`, the lock stamp); from `BACKEND_MONTHLY_FIRST_RUN` (2027-02-01) Run payroll's backend box carries every account decided (Lock / Chargeback) before the current month began — last month's plus stragglers — and those locked this month wait. Chargebacks settle on the same monthly run (confirmed by Isaac, Nov 23: "We can also chargeback any accounts that need to be charged back monthly as well"). The close-rate bonus rides the same run, on the rep's Plaibook close rate for the last full calendar month (`plaibook-close-rates` switches its window to `month` on 2027-01-01), × the subscription revenue of the accounts locked that month. Before the switch everything is unchanged (quarterly).

**2026-11-23 (final) — peak = as sold + the rep's own later changes + the service fee.** Isaac: "peak revenue definition as revenue when contract is sold + any additional revenue that the sales rep added to an account after the fact … then the downgrades and tech upsells and office upsells aren't even relevant" and "you need to also add the service fees to peak revenue too". Every money change in the changelog carries `employeeID`: a change by the selling rep (any of their branch IDs, from `fieldroutes_employees.employee_ids`) is kept, a +$4.87 recurring change is kept whoever made it, everything else is undone as a delta (new − old), so a rep's later upsell survives an earlier office cut. No timing cut-off any more. Reggie Grayek, P/S, sold 1/1–11/22: today $719,729 → peak $727,293 (34 accounts cut by others, +$10,632; 82 upsold by others, −$3,069). Supersedes the two entries below.

**2026-11-23 (later) — peak keeps the +$4.87 service fee.** Isaac: "the reduced after the sale is essentially just what we need to add BACK to whatever the revenue is today. But it should also net with the upsell amount. The service fee is revenue that should still count towards the sales reps." The office adds a flat +$4.87/mo to the recurring charge after the initial (292 of Reggie Grayek's 332 changed accounts); a recurring-charge change of exactly +$4.87 is never undone. Net effect per account: peak = today + saves − upsells. Reggie, P/S, sold 1/1–11/22: today $719,729 → peak $727,248 (104 accounts differ: saves added back, upsells taken off). When add-ons / ticket items carry who sold what, attribution moves there.

**2026-11-23 — services/indicators: peak value is the rep's contract just BEFORE the initial is completed.** Isaac (Nov 23): "contract values just PRIOR to appointments being completed" — "sum revenue AFTER the contract is signed from the sales reps". Same formula as Nov 19; the cut-off moves from the end of the completion day to the completion timestamp itself, so a tech's upsell on the initial visit (or any change logged at or after completion) is a modification and is undone. Edits between signing and completion stay — that is still the rep's contract. Supersedes the Nov 19 entry below. Changelog and appointment times are both FieldRoutes' own office-time strings, compared to the second.

**2026-11-19 — services/indicators: peak value is the value right after the initial, not the high-water mark.** Isaac's definition (Nov 19): "the revenue of a subscription immediately after the initial service was completed… before any technician or office rep changed or modified the subscription" — we adjust subscriptions up for upsells and down to save cancels, and peak is the value before either. Rule: `initial + recurring × 11` when billed monthly (billingFrequency 30), `initial + recurring × annualRecurringServices` when billed per service (0 / −1), with the parts as they stood at the END of the initial's completion day (a change that day is the tech selling on the visit, so it counts as the sale); untouched subscriptions are worth what they are today and are not published. The old Netlify build took the *highest* value after the initial and only published accounts below it — 16,951 of the 19,767 subscriptions changed after their 2026 initial were only adjusted UP, so under the new rule peak sits *below* today for those, and the app no longer clamps Peak to `max(current, peak)`. `peak-values` is the port of the frozen Netlify block (its `legacyPeaks` is pinned in the test for the diff) publishing `indicators/peak-values-v2.json`; the Netlify block still writes the old `peak-values.json` daily until the sync ports, which is why the path changed rather than the file.

## 2026-11-23 — Office Staff: pre-service cancel before payroll comes off
Per Isaac: an Office Staff sale with a paid initial is payable before the appointment (unchanged —
"charged upfront" approves it). If the customer cancels before the initial is serviced AND before the
payroll run, the auto-stage pass moves it Commissionable/Below Minimums → Cancelled. If payroll already
ran, it is not reopened — the existing lock pass marks it a chargeback for the next monthly run.
Code: server/services/sync/functions/stageRules.js decideStage + the same block in
netlify/functions/revhawk-sync-background.js (both, until the staging switch). Tests in stage-rules.test.js.

## 2026-11-23 — Unlinked sellers still turn Commissionable
Per Isaac: a sale whose FieldRoutes seller has no app account (rep_id null, e.g. McKay Hansen #19934) moves
through auto-approve like any other — the approval no longer requires rep_id. Payroll still holds those rows
("held" in openPayrollRun) until the account is linked; the live sync then attaches rep_id automatically.
Commissions → Office Staff lists each unlinked seller as its own row ("No app account", estimated at base rates).

## 2026-11-24 — Payable = the FieldRoutes Passed Audit flag
Per Isaac: the computed Passed Audit (7bc9e61) is reverted — every account is still checked by hand. A new
account becomes payable (auto-approve → Commissionable / Below Minimums) when the office puts the Passed Audit
flag on it in FieldRoutes; no waiting on the service or a payment. Office Staff only: Sales Reps and Technicians
are untouched (another developer owns them). Renewals keep their rule (next service or next paid bill). Add-ons and renewals stay out of the Passed Audit %. Pre-service cancels before payroll still come
off; after payroll they're a chargeback.

## 2026-11-24 — Add-ons count as new sales from Jan 1 2027 (NOT BUILT YET)
Per Isaac: add-ons in their new form (FieldRoutes ticket items — Office Staff is mostly on it already) count as new
sales for every rep type starting 2027-01-01. Nothing counts them yet: "new sales" on Overview (branch scorecard),
Marketing and the leaderboards still reads subscriptions only. Which screens and whether they count as a sale, as
revenue, or both is to be confirmed before any number changes.

## 2026-11-24 — Market Watch: RIDD P&L lines mapped to the public companies' categories
Per Isaac: COGS is tech wages, auto and fuel, and product; operating expenses are marketing, office and
sales-related costs (commissions included); adjusted EBITDA adds back every sales-related expense,
housing and door-to-door commissions included.
Market Watch uses the P&L tab's own QuickBooks grouping (putisClassify / putisDerive), last 12 closed months:
cost of services = QuickBooks COGS (merchant fees included, as QuickBooks books them);
selling & marketing = Advertising & Marketing + Selling Expenses + Incentive Costs + Housing;
"EBITDA before selling costs" = EBITDA + that selling & marketing total.
OPEN: the P&L tab's "Adjusted EBITDA" adds back commissions + marketing + incentives but NOT housing.
Not changed — waiting on Isaac. Admin only; a Developer sees "admin only", never sample or real numbers.

## 2026-11-24 — Market Watch simplified; Rollins is the benchmark
Per Isaac: lead with what moves the business, Rollins as the benchmark, plus its share price and next earnings date.
Page order: share price + next earnings, RIDD vs Rollins (first 9 months of 2026 vs RIDD's last 12 closed months),
What to act on (Rollins' own statements with a question for RIDD — suggestions, not findings), then the old tables folded away.
Share price comes from a new function, /api/market-quote (fixed symbol ROL, public data, no secrets). NOT TESTED against
the live sources from the build machine (network blocked) — if both sources fail the card shows a link instead of a number.
Next earnings date is not announced; the page says "Mid-February 2027" as expected from the last three Q4 calls. Set
MARKET_WATCH.nextEarnings.date when Rollins announces it.

## 2026-11-24 — Owner layout / admin settings no longer lost on a save conflict
Card and column orders "kept moving back": when another browser saved the shared config first, the conflict handler adopted
the server copy and replayed only tier tags and team renames. Admin rules set just before the conflict are now replayed too.

## 2026-11-24 — Auditing tasks: three sections, merged families, new checks
Per Isaac's review of the task list. Presentation: Affects pay / Affects billing or the customer / Affects reporting;
same-job tasks sit under one row (Wrong office, Renewals, Sold never serviced, Attribution, Below minimum). Every
member keeps its own key and accounts. Cancellation opens split by the rule broken. Marketing data diagnostics card removed.
New checks and their rules:
- Passed audit: Office Staff sale flagged Passed Audit, not yet paid, account not on autopay.
- Below minimum (Office Staff): unpaid sales the existing pricing check marked (sales.crm_below_min) — no new floor invented.
- Below minimum (Technician): a technician's sale this year of the customer's FIRST plan with a free initial. Isaac: technicians
  may give an add-on a free initial, not a normal service type; Sales Reps may sell a $1 initial (so no initial check for them).
  "Add-on" is read as "the customer already had a plan" — CONFIRM with Isaac.
- Autopay: active recurring plan not on autopay.
- Not serviced: active plan, no completed service in more than 2x its frequency; mosquito/seasonal and custom frequencies left out.
- Agreement: "sent" under 7 days old is no longer a task unless an initial is booked (7 days is our threshold, not Isaac's).
Not built: seller with no app account (Isaac: not needed here); recurring price vs the Price Sheet floor beyond the existing
pricing check; Sold By changed after the sale (the change log only records service and term changes — needs the sync extended).
Sales Rep Audit Report: Pending no longer counts anything never serviced that was sold 30+ days ago (Isaac: those are deleted
accounts). Team-colour row wash removed; red is the only cell colour, with a legend. Table scrolls one direction at a time.

## 2026-11-25 — Channel metrics (provider budgets) and the Source check audit task
Per Isaac: a provider that runs out of budget emails for more; he wants one glance on Marketing to decide. "Funnel by channel"
is replaced by Channel metrics (one row per source: budget, QuickBooks spend and run-out pace, Pest AI leads, bookings,
serviced, FieldRoutes revenue, CAC, return, share of sales confirmed by a Pest AI lead, and a Suggestion). Channel payback is
off. Budgets are typed by the owner and saved in adminRules.provBudgets.
The Suggestion is a written rule, ours not Isaac's — CONFIRM the thresholds: Raise = CAC at or under the all-provider CAC and
within 15% of the provider's own 3-month CAC; Cut = CAC at least 1.5x the all-provider CAC, or spend past two all-provider
CACs with no sale; needs 5 bookings or 30 leads. Spend is QuickBooks, so a provider that bills late reads low.
Auditing → Attribution → Source check: new sales of this month and last whose Pest AI opportunity source maps to a different
channel than the FieldRoutes source (or has none / is unmapped). Sales with nothing in Pest AI stay under No GHL lead.

## 2026-11-25 — Marketing → Budget tab
Per Isaac: his old "LP Spend Projections" sheet, in the app. Year grid of provider budgets by month (admins type them;
adminRules.provBudgetsYM), with QuickBooks spend under each cell, and a Plan vs actual table for one month.
"Expected at this budget" = the provider's own last three closed months (cost per lead, cost per booking, revenue per
booking) applied to the dollars — NOT typed targets. Isaac's sheet had an assumptions box (seasonal allocation, incentives %)
that was cut off in the screenshot: ask whether expectations should come from typed targets instead.
Read: bookings so far ÷ bookings the spend so far should have bought; Ahead >= 110%, Behind < 90%, needs 3 expected bookings
(our thresholds). Channel metrics' budget box now reads and writes the same month store.
Not built: the seasonal allocation row and the revenue-by-branch projection block of the sheet.

## 2026-11-25 — PestBooker is a sales rep, not a source
Per Isaac. Auditing → Attribution → PestBooker lists new sales (this month and last) with PestBooker as the FieldRoutes
source or as the Pest AI opportunity source: set Sold By to PestBooker and the source, in both, to the real channel.
Those sales are out of Source check (a PestBooker stamp proves nothing about the real source). Source check itself only
compares a Pest AI lead within 30 days before the sale with a real lead source.
NOT changed: Marketing still shows PestBooker as a channel row wherever a lead or sale carries it — it empties as the
sources are fixed. Decide with Isaac whether to hide it now.

## 2026-11-25 — Reporting shows the previous sync at once; one snapshot load at a time
A RevHawk snapshot lands every ~5 minutes with a new upload id, so the per-upload IndexedDB cache almost never hit on a
refresh: every reload re-downloaded 12 MB before any sales number showed (and each render started another download).
Now (1) concurrent callers share one load per upload, and (2) on a cold start the last snapshot this browser has in
IndexedDB is shown immediately and replaced when the newest finishes — the same hand-over that already happens when a
sync lands mid-session. Marketing says "from the previous sync" while that is the case.
Source check list: columns are FieldRoutes source / Pest AI source (last touch) / Pest AI first touch / Lead date.
Open: bare GoHighLevel source "Google" maps to Google Ads by rule; Isaac's Nov 25 example (a Reserve with Google booking)
carried it and should be Organic — he is having Pest AI stamp Organic. "Google | <office>" already maps to Organic.

## 2026-11-24 — Add-ons with no rep: only list ones with an appointment behind them
Isaac: "the only ones that really matter are ones where a appointment is scheduled after the add on" (#186193 was listed with no contract, payment or appointment).
An add-on is listed only when its plan has an initial booked (initial pending with an appointment date) or a service completed on or after the add-on date. The rest are counted in a "Not listed: N more" note, not dropped silently. The Commissions "Fix first" banner now loads the FieldRoutes snapshot itself so it can make the same check, and shows nothing until that is in.

## 2026-11-24 — Add-ons with no rep: a real customer lists even with no appointment
Isaac: "what if a rep forgets to schedule an appointment for the upsell WITH the add on?"
An add-on with no appointment behind it still lists when the plan is active and has a completed service, a signed agreement or autopay on — flagged "not serviced since the add-on, check a visit is booked". Only frozen/cancelled plans and plans that never started (none of the three, e.g. #186193) stay off, and are counted in the note. The snapshot has no future-appointment date for existing customers, so the flag says to check rather than claiming none is booked.

## 2026-11-24 — Add-ons task runs two checks: no rep, and no visit booked
Isaac: "is the add on assigned to a rep and did they also book the appointment FOR that add on?"
The task now covers every add-on, not only uncredited ones. No rep: as before. No visit: a real customer (active, with a completed service, signed agreement or autopay) with no initial booked, no service completed on or after the add-on date, and no next service on the plan's calendar (next_appt_date). One day's grace on the no-visit check. FieldRoutes books visits on the plan, not the add-on line, so "a visit for the add-on" means a visit on that plan on or after the add-on date. Each row is tagged No rep, No visit, or both.

## 2026-11-24 — Channel metrics: descriptions out, pacer in the Read column
Isaac: "get rid of the description and then on the read column get rid of the description and show like a pacer with revenue, spend, and projected".
The card's header and footer sentences are gone. Under the Read pill, the sentence is replaced by a small grid: spend and revenue so far, and each projected to month end at the current daily pace (so far ÷ days gone × days in the month). Projected spend turns red when it lands over the budget. A closed month shows finals only. The reasoning sentence stays as the cell's hover text.

## 2026-11-24 — Spend tab: every known lead vendor is a channel; "Not marketing" says where the charge belongs
Isaac: Yelp was missing from "Pick a channel"; and the Advertising & Marketing account holds charges that are not marketing (Ruth's Chris = incentive, Kixie = technology, Wave = consulting/wages).
The channel list now includes every vendor in the app's source list (Yelp, eLocal, Click-To-Buy…). "Not marketing" became four picks — Incentives, Technology, Wages & consulting, Other — all backed out of marketing spend exactly as before (rule stays SPQ_SKIP; the reason is kept in qbSkipWhy). The channel table shows the backed-out dollars by reason under the Total row. Nothing is moved into the incentives or wages tables automatically.

## 2026-11-24 — Spend tab: Agency is a batch of named agencies
Isaac: "I want them to be batched under agency but we have multiple agencies that can fall under that category too."
The Agency pick is now a group: each agency by name, plus "+ New agency…". The rule stays SPQ_TOOLS, so agency dollars are still spread across markets with the media and the Agency row total is unchanged; the agency's name is kept beside the rule (qbAgency, list in agencies). The channel table shows one Agency row with a sub-row per agency (not added to the total twice). Charges already under Agency show as "Not named yet" until an agency is picked.

## 2026-11-24 — Active ARR by branch: legend out, swatch in the Branch column
Isaac: hide the legend under the bar (the columns below carry the same numbers); keep the segments clickable; put each branch's colour beside its name in the table.

## 2026-11-24 — Channels × offices: performance only, the "no lead" red moved out
Isaac asked whether the table duplicates the Auditing tasks. The red "+N no lead" layer did (Auditing → Attribution has No GHL lead and Source check on the same lookup), so it is gone from the cells; the header count links to Auditing. The table stays because it is the only place that shows leads, booked and booking rate by channel BY OFFICE. Also: Channel metrics Read pacer became two thin bars.

## 2026-11-24 — Time to close: every row drills to its sales and leads
Isaac: "let me drill down into each of those and see the data for those leads so I can verify we are pulling in things correctly."
Clicking a channel (or All channels) opens the timed sales behind it, slowest first: customer, office, rep, FieldRoutes source, Pest AI source/channel/type/stage, lead-in and sold stamps (both on the Mountain clock), time to close, CSV export. Sales left out because the lead is stamped after the sale are listed at the bottom, marked not timed.

## 2026-11-24 — Marketing → Media plan: the 2027 media calendar as a model in the app
Isaac: use the "RIDD 2027 Media & Spend Calendar" sheet as budget projections across channels, adjustable, with plan, progress and what is excelling / lagging in one place.
New sub-tab (integrations/marketing-plan.js). Levers, seasonal curve, LSA plan by month and channel mix are the sheet's values (built Nov 19) and are editable by admins; saved in adminRules.mediaPlan[year]. Arithmetic is the sheet's: budget = target × ratio; pool = budget − fee × 12 − LSA; month = pool × curve; channel = month × mix share. Checked against the sheet for the $7M case (total $2,730,000, pool $1,814,566, every month and the Facebook row to the dollar).
The plan is each channel's monthly budget when nothing is typed on the Budget tab (mkbBudgetOf falls back to mkpBudgetFor), so Channel metrics reads it. Search and Performance Max are one "Google Ads" line for actuals because QuickBooks cannot split them.
Read on Progress is derived, not typed: a channel's spend ÷ new revenue against the plan's media ratio ((budget − agency fee) ÷ target, 34.2% at the defaults); Excelling ≤ 85% of it, Lagging ≥ 115%, needs 5 sales.
Not brought over: rep capacity & hiring, market flighting, the new-channels list, the 5–10M scenarios.
OPEN: the sheet's 2026 base is $5.20M of inside-sales new revenue (Jan 1–Nov 18); the Marketing tab's own New revenue for 2026 reads $3.32M. Progress uses the Marketing tab's number, so the $7M target and the actuals are not yet on the same basis.

## 2026-11-25 — Media plan: the 2026 base is $3.32M, not $5.20M
Isaac: "we are only at 3.32m so that was a typo in that google sheet." The Marketing tab's New revenue is the right basis, so Progress and the target are on the same footing and nothing needs reconciling. The sheet will be rebuilt later once Isaac has the full picture; the levers in the app stay as they are until then.

## 2026-11-25 — Geographic: the service area is the ZIPs with more than 3 active customers
Isaac: FieldRoutes' drawn service areas "aren't perfect either" (Beaufort has plenty of customers and is not drawn as serviceable) — "should we just do zipcodes with more than 3 active customers as the zipcode boundaries?"
The red outline is now each office's ZIPs with more than 3 active customers (distinct customers on recurring, active subscriptions — this tab's own rows), in place of the hand-kept RIDD_SERVICE_AREAS lists. The number is the admin rule svcAreaMin (default 3). The office banner counts the active customers and ZIPs that fall outside. RIDD_SERVICE_AREAS stays in the code, unused.

## 2026-11-25 — Geographic map: slim boundaries shipped with the app, canvas drawing, outline without the merge
Isaac: the map "still just loads so slow and is really glitchy."
Three causes, three fixes. (1) Each state's ZIP boundaries came from GitHub at full detail, 19–44 MB a state; the app now ships its own copies for the 14 states RIDD works in or beside (app/public/geo/zip/XX.json, 0.6–1.5 MB each, 15 MB in all), made with mapshaper from the same OpenDataDE files — simplified to 4% in one pass so neighbouring states still share their border, coordinates to 4 decimals, only the ZIP kept. Other states still fall back to GitHub. A full-size copy cached in a browser is replaced. (2) The ZIP shapes are drawn on one canvas, not as hundreds of SVG elements. (3) The red service-area outline is the edges that belong to exactly one service ZIP, found in one pass; it replaced a polygon-by-polygon turf.union that froze the page. The outline now also traces holes inside an area (ZIPs under the threshold surrounded by ZIPs over it).

## 2026-11-25 — Audit Report tables fit without a sideways scroll
Isaac: "any way we can get that all to fit without having to scroll horizontally?" Tighter cells, headers allowed onto two lines with four shortened (Svc'd %, Cancel Rev, Attr. Passed, Attr. Failed), and the five revenue columns shortened ($1.24M, $186k) with the full dollar figure on hover. All 20 columns kept. Fits down to about 1,100 px wide; narrower than that it scrolls as before. Applies to the Office, Team and Sales Reps tables.

## 2026-11-25 — Media plan: LSA row read-only; cost per lead by channel; ElectGen is per job
Isaac: the Google Local Services row should not be editable; "I need to put in the average CPL per channel to see how many leads we can estimate"; ElectGen is "a $250 cost per job model instead of cost per lead."
The LSA row shows Incline's forecast as given. Every channel (and LSA) has a cost box: per lead by default, or per job (click the unit to switch). New rows under the spend plan: leads the spend buys (spend ÷ cost per lead), new sales (leads × close rate + per-job channels), and that as a share of the subscriptions needed. Channels with no cost typed are listed as not counted. Defaults: DoLead $60 a lead (from the sheet), ElectGen $250 a job (per Isaac); the rest are blank — an empty box shows last year's actual cost per lead as a hint when QuickBooks spend is loaded, never as a filled-in value.

## 2026-11-25 — A refresh shows the page you were on at once (core/page-keep.js)
Isaac: "every time I refresh the app, it refreshes everything all over again. We should be able to hold older loaded tables and pages … Just on syncs."
Measured on Reporting with the snapshot already cached: 3 s of splash, 6 s to a built Overview, about 9 s for Marketing — on every refresh, because the totals are added up again from 110k rows each time. Now the page as it last stood is kept in this browser (IndexedDB, per user, per tab/sub-tab, newest 12, 3.5 MB cap) and put back on screen in about half a second, over the live app while it loads; it scrolls but does not click, and a small "Checking for new data…" pill shows. It lifts when the live page has finished building (no render for 0.9 s, no spinner, snapshot in for Reporting pages) or after 25 s. A refresh also returns to the same sub-tab and scroll position. Nothing is computed from the kept copy. Not kept: view-as sessions, the TV board, pages with a pop-up open, password boxes.
Not done: making the live page itself build faster (caching the computed totals per sync) — the copy covers the wait, it does not shorten it.

## 2026-11-25 — Marketing is three tabs: Dashboard, Media plan, Spend setup
Isaac's goal as CMO: "a pulse on new revenue, spend, acquisition costs, across our offices by channel … I don't want to convolute this." And: "there ARE some inputs I need to put in. Wages is a big one, and sometimes it's almost impossible to map charges to the proper segment of acquisition costs whether it's marketing, wages, or incentives."
- **Office × channel table** on the Dashboard (mkxOfficeChannelCard): offices across, channels down, one measure at a time — New revenue, Spend, CAC, New sales, Leads, Close rate, Return — for the month or the year to date; a cell opens its sales and leads. CAC = spend ÷ new sales. CAC and Return are blank under 5 sales, Close rate under 10 leads; Close rate counts only sales that trace to a lead. It replaced the Channels × offices grid (mktgDashGridCard stays in the code).
- **Budget tab folded into Media plan** ("Budgets by month", closed by default). A saved link to the Budget tab opens Media plan.
- **Spend → "Spend setup"**, moved last.
- **Plan vs actual in one place:** Channel metrics has a Month / Year to date switch; Year to date is the media plan's progress table (mkpProgressCard) when the year has a plan. Progress is no longer on the Media plan tab.
- **Charges are sorted into segments** on Spend setup: a marketing channel, an agency, Wages, Incentives, or not an acquisition cost (Technology, Other). A charge tagged Wages or Incentives leaves marketing spend and is ADDED to that month's wages or incentives (mktgWagesMonth / mktgIncentivesMonth), shown as its own "from QuickBooks charges" row in those tables — so it still counts in CAC, under the right heading. This changes CAC for any month with such a charge. Typing the same amount into the Wages or Incentives table as well would count it twice.

## 2026-11-25 — Moving between tabs: the kept copy goes up first, and tabs on a copy can be clicked
Isaac: "when I refresh, I want to be able to click from tab to tab quicker."
Two additions to core/page-keep.js. (1) Clicking to a tab that has a kept copy puts the copy up at once and builds the live page behind it (building ties the browser up for seconds; measured Retention: copy at 0.1 s, live at 3.8 s). Only for a move the user just clicked, only when a copy exists, and never held more than 0.4 s waiting for the copy. (2) A click on a TAB or the top bar inside a copy is passed to the same control on the live page as soon as it exists ("Opening Marketing…"), so you can leave a page without waiting for it; measured after a refresh: click at 0.3 s, Marketing's copy on screen at 1.5 s. Clicks elsewhere on a copy still do nothing.
A refresh keeps you on the tab and sub-tab you were on (same browser tab); a new browser tab opens on the default.

## 2026-11-25 — Media plan: a slider for the revenue goal
Isaac: "make that a slider and let me readjust and rebalance everything as I slide the revenue goal higher or lower."
A slider sits between the levers and the spend calendar ($1M to $15M, $50k steps). Dragging redraws the levers and the calendar live at that goal without saving; letting go saves it. Marketing spend follows as goal × ratio; the agency fee and the LSA plan are fixed, so the flexible pool (and every channel in it) takes up the change. Budgets by month and the Dashboard pick up the new goal on release.

## 2026-11-25 — Dashboard: the office-and-channel table and the month table share one card
Isaac: "combine that new table with the MoM table too. Just have a toggle there to swap between the two. Both should have clean title headers."
One card (arrange id mkt-tables) with a "By office & channel / By month" switch in its header; only the table showing is built. Titles: "<measure> by office and channel · <month>" and "<measure> by month · <year>", with MoM / YoY as a small tag beside the title.

## 2026-11-25 — Collections tab; payback and lifetime value back on the Marketing dashboard
- **Reporting → Collections** (reporting/collections.js): customers with a balance past due, in buckets 1–7, 8–14, 15–30, 31–60, 61–90, 91–120 and 120+ days. One row per customer (FieldRoutes holds balance and age on the customer). Tiles per bucket, a table by office (customers or balance), a switch for everyone / active plan / no active plan, and every number opens its customers. Isaac: collections is another department; this is visibility only.
- **Payback and lifetime value** (mkxPaybackCard) is back on the Dashboard under Channel metrics, now by channel or by office, with a "kept 12 months" column. It was taken off on Nov 24; Isaac asked for the cost-to-retention join on Nov 25 and it belongs on Marketing because it decides budget. It reads the nightly lifetime file (marketing/ltv.json from the ltv-cohorts job), which has not been published yet — the card says so and offers admins a "Build it now" button. CAC here is marketing spend ÷ serviced new sales (wages and incentives not in).

## 2026-11-25 · Leads drill-down: Tag, Placed by and Campaign replace Stage
Per Isaac: on the leads drill-down (office × channel table), drop Stage and show the agency tag on the contact
(ROR or Gravitate) so a Facebook lead shows who ran the ad. The contacts sync now writes that tag as column [12]
of the compact contacts file (whole-word match on "ror" / "gravitate" in any contact tag; blank otherwise). Also
shown: "Placed by" (the office tag or the ZIP that put the lead in its office — the source label never does) and
the campaign GoHighLevel recorded on the opportunity, so a lead whose source label names another office can be
checked. Display only: no lead count, channel or office changes. The Tag column is blank until the next contacts
sync after deploy.

## 2026-11-25 · A lead's office: source label first, then office tag, then ZIP
Per Isaac ("the source should be the main one"): a lead goes to the office named in its GoHighLevel source label
("Facebook | Atlanta", "FB | Charleston | RPC", "Google Local Services | Destin"). Campaigns and tracking numbers
are set up per office, so the label is the office that paid for the lead. Only when the label names no office does
the contact's office tag apply, then the contact's ZIP. Replaces "office tag first, ZIP second" (Nov 18); no
contact carried an office tag, so every lead had been placed by ZIP alone. The ZIP's office is kept: when it differs
from the label's, the drill-down's "Placed by" reads "source label · ZIP 29440 is Myrtle Beach".
Measured on November 2026 (2,457 leads): Facebook leads with no office fall from 393 to 51 (195 leads of all channels still have none); 31 leads move office because
the label and the ZIP disagree (25 Facebook, 4 Local Services, 2 Service Direct). Sales, spend and channels are
untouched; office lead counts, close rate and cost per lead by office change with it.

## 2026-11-25 · Opportunities whose source changes: every channel counts its lead, the sale goes to the last one
Per Isaac: Pest AI updates an opportunity when the same person comes back through another channel (Facebook, then
a Google Ads resubmission) instead of opening a new one. Rule he set: both channels count the lead ("we do have to
pay for them"; lead totals run slightly higher for it), and a sale books to the last touch on or before it.
Before: the sync kept one row per opportunity and overwrote its source, and only re-read opportunities created in
the last two days — so an older opportunity kept its old source in the app, a newer one lost its first source, and
a resubmission was never a lead.
Now: (1) the sync keeps each change of source with when it was seen; (2) with the time left in each run it re-reads
all opportunities, a stretch at a time, and starts over at the end; (3) the app turns each change into a touch of
its own on that date — counted as a lead for the new channel unless the same person already counted for that same
channel in the last 30 days; (4) everything that matches a sale to its latest opportunity now sees those touches.
A change to a tracking-number label (Local Presence) is not a touch. First-touch view ignores later touches.
Limits, stated plainly: history starts the day this deploys. A change Pest AI made earlier shows as one change dated
by GoHighLevel's last-updated stamp on the opportunity, which can be later than the real change. Going forward a
change is dated within one sync cycle. Channel on past sales moves wherever the stored source was stale.

## 2026-11-25 · Retention Insights: a pop-up, and a different office table
Per Isaac: Insights on Attrition Steps opens as a pop-up over the page instead of a card that pushes the page down,
and "that top table doesn't give me the best metrics". The office table now reads: book, accounts lost (click for
the list), yearly value lost (sum of annual recurring value on the lost plans), attrition, vs company, vs the year
before, vs its mix (attrition minus what the office's contract-length and channel mix predicts — the old "Expected"
column, shown as the gap), top cancel reason with its share of the book, share of lost accounts that left in their
first year, autopay, multi-year, past due 30+. The five "lost in N–N months" columns became one; the full timing
stays in the office comparison. Order in the pop-up: office table, the clicked office's comparison, then patterns,
insights and trends. No definition changed: same book and windows as before.

## 2026-11-25 · Retention Insights: patterns, insights and trends by office
Per Isaac: one row an office (company first), three columns. What's happening = everything that used to sit under
Act on now / Outliers / Patterns for that office. Trend = against the year before: the rate, the cancel reason that
grew most and the one that shrank most as a share of the book (1 pt or more), and whether losses are coming earlier
(first-year share of losses, 5 pts or more). Why, and what it costs = how much of the gap to the company is the
office's mix and how much is the office; the reason and the stretch of the customer's life where the gap sits;
the accounts and yearly value the gap is worth (gap × the office's book × the average yearly value of an account it
lost — marked "about"); and active accounts 30+ days past due with their yearly value.
Every line is arithmetic on the same book and windows as the office table. Trend needs an earlier year, so it shows
only in Trailing 12 months and calendar-year views; trailing 12 months is compared with the last full calendar year.

## 2026-11-25 · Renewal plans chain to the customer's original year by source, not only by the old plan's reason
Per Isaac: a renewal should sit in the customer's original cohort year, so 2026 should hold almost no renewal plans;
customers may renew two months before their plan goes month to month. Found: the chain only linked a renewal to an
old plan closed with a "Renewal" reason (or no reason). Since Nov 19 the CANCEL side already treats a plan as
renewed when the customer bought a Renewal-* plan around its close, whatever its reason — but the renewal plan was
never chained, so 173 renewal plans sat in the 2026 cohort as if new customers had started. 152 of the 2026 ones
were a plan closed with another reason within a day of the renewal sale (106 "Finances"; 130 sold by Loyalty).
Now a third pass chains a renewal-source plan to an earlier closed plan of the same customer when the renewal was
sold no later than 45 days after the close and was still running 7 days before it — the same test as the cancel
side, with no limit on how early it was sold. The old plan's reason is left as FieldRoutes has it.
Measured on Nov 25: 268 more renewals chained (167 sold in 2026); renewal plans in the 2026 cohort 173 → 18 (14 where
the old plan closed more than 45 days before the renewal — a win-back — and 4 whose old plan is already another
renewal's); 2026 cohort 22,057 → 21,902. Trailing-12 attrition 33.90% → 33.71% (cancels 8,543 → 8,550, book a year
ago 25,203 → 25,361): the chained plans now count in the opening book, and the few that later cancelled count as
cancels. 2026 year-to-date: cancels 7,648 → 7,655 on a Jan 1 book of 24,374 → 24,529.

## 2026-11-25 · Auditing tasks: "Reviewed by" — who signed each one off
Per Isaac: not a checkmark, a dropdown of admins and auditors on each Auditing task, so it shows WHO approved it.
The pick is a record only: the task stays on the list while it has rows (Nov 19 rule unchanged). Stored with it:
the date, how many rows the task had then (the row shows "was 12" when the count has moved since), and who entered
it when that was not the person named. Admins and auditors can set or clear it; everyone else sees it read-only.
Shared company-wide in app_settings 'audit_signoffs'. The per-account tick boxes inside a task's Review table are
separate and unchanged.

## 2026-11-25 · Retention by Start Month gains Channel rows and a start-year picker
Per Isaac: "a pulse of how our accounts are doing by channel over time… all the channels at a glance, then look at
them through time". The Retention by Start Month card now has Rows: Start month | Channel, and a "Started YYYY"
picker. Channel = the Marketing tab's channel for the plan's FieldRoutes source (same mapping as sales by channel).
A renewal plan counts under the channel of the customer's ORIGINAL plan — the chain now also carries the original
plan's source and seller (origin_source, origin_sold_by) — so renewal sources are not channels here. Channels with
under 25 subs pool into one "Other channels" row; a cell with under 25 eligible subs shows a dash, as before.
Month view is unchanged apart from the year picker. The Subs count opens the subscriptions.

## 2026-11-25 · Retired source name "Service Pro Upsell" reads as "Upsell - Service Pro"
Per Isaac: "that shouldn't even be a thing. I thought I had moved those all into Upsell - Service Pro". FieldRoutes
keeps the old source name on the plans sold under it: 99 plans, sold 2022 to Nov 2025, none active. The app now
reads that name as "Upsell - Service Pro" when the snapshot loads, so it is one source everywhere (the FieldRoutes
name stays on the row as subscription_source_crm). Nothing is changed in FieldRoutes. "Renewal - Service Pro
Upsell" (683 plans, live) is a separate source and is left alone.

## 2026-11-25 · Media plan: three tables, Seasonal curve, Left over, add a channel
Per Isaac ("split out the spend calendar a bit more… the most important table for 2027"):
- The one Spend calendar table is now three, with the month columns lined up: Spend plan by channel (first),
  Revenue plan, What the spend buys. In the spend plan, a channel's share of the pool and its cost per lead have
  columns of their own instead of sitting inside the channel's name.
- "Share of the year (curve)" is called Seasonal curve.
- The "Incline plan" label on Google Local Services is gone, and so are the last-year cost-per-lead hint in an empty
  cost box and its hover text.
- "New channels & tests" is gone as a line. Whatever share of the flexible pool the channels have not taken shows as
  Left over (green), by month and for the year; if the shares pass 100% it reads Over budget (red). The header reads
  "$X planned of $Y · $Z left over". Total planned spend is what is assigned (fee + Local Services + the channels),
  so it no longer always equals the budget. A plan saved with the old line is read without it; nothing is rewritten
  until the plan is next edited.
- "+ Add channel": pick one of the app's channels or type a new name; it joins at 0%. The × beside a channel removes
  it. Channels with spend that the plan does not name are read against Left over on the year-to-date view.

## 2026-11-25 · Media plan: expected revenue at a ROAS benchmark; "Budgets by month" removed
Per Isaac: the spend plan shows the revenue the planned spend should bring in. A new lever, ROAS benchmark (2.5x
unless changed, saved with the plan), times Total planned spend — agency fee included — gives "Expected revenue at
2.5x ROAS" by month and for the year, with "Of the revenue goal" under it (green at 100% or more).
"Budgets by month" is removed ("you can just get rid of it"). In a year that has a media plan, the plan is the
budget for every channel and month: a number typed into the old budgets table no longer overrides it, and a channel
the plan does not name has no budget. Years with no plan still read the older typed budgets.

## 2026-11-25 · Media calendar: Spend or Revenue by channel, with actuals and pace
Per Isaac: "Spend plan by channel" is renamed Media calendar, and he wants revenue by channel with "what we were
expecting to do and what we actually did and how we are pacing". One table, two switches:
- Spend | Revenue. Spend = the plan's dollars. Revenue = expected revenue, each line's planned spend × the ROAS
  benchmark (every line the same multiple; the agency fee is a line with no actual of its own, so the channels have
  to cover it). Revenue also ends with "All new revenue vs the goal": the goal against every Office Staff new sale,
  including channels with no spend.
- Plan + actual | Plan only (shown once the year has started). Under each planned number, the actual for that
  month: QuickBooks spend in Spend, FieldRoutes new revenue (last-touch source) in Revenue. The year column shows the
  actual to date and pace = actual ÷ the plan for the same stretch (closed months whole, the open month by days).
  Colour: Revenue green at or above pace, amber within 10% under, red below; Spend red more than 10% over, amber
  more than 10% under.
Two plan lines that read one app channel (Google Ads Search and P Max) share one set of actuals, shown on the first
and measured against both. Channels with spend that the plan does not name show against Left over (Spend) or as
"Channels not in the plan" (Revenue). Months that have not started show the plan alone.

## 2026-11-25 · Media calendar: no toggles — four lines per channel
Per Isaac: "I don't want toggles, I just want to see each channel with projected spend and revenue and then actual
spend and revenue." The Spend | Revenue and Plan + actual | Plan only switches are gone (same day they were added).
Every channel is a block of four lines by month: Projected spend, Projected revenue (projected spend × the ROAS
benchmark), Actual spend (QuickBooks), Actual revenue (FieldRoutes new revenue, last-touch source). Actual lines
are coloured by pace against the projected line for the same stretch, and the year column carries the actual to
date with "N% of pace". The actual lines appear only once the year has started, so a future year shows two lines per
channel. Agency fee has spend lines only (no channel of its own). Total has all four; its projected revenue is total
planned spend × the benchmark, fee included. "All new revenue" closes the table: goal, actual (every Office Staff
new sale, paid or not) and spend ÷ goal. Shared channels and channels outside the plan are handled as before.

## 2026-11-30 · Fix: the first run of source history invented ~7,800 "changes"
Found the day the Nov 25 change went live. The sync had stored each opportunity's source long ago; on its first
full re-read it compared that old stored source with today's and recorded every difference as a change, dated by
GoHighLevel's updatedAt. Pest AI renamed every source on Nov 19 ("FB" → "Facebook | Atlanta"), so 7,841 opportunities
got 7,846 "changes" (5,172 dated November, 2,674 October), and the app read them as extra opportunity rows — 3,280 of
the same-channel ones landed more than 30 days after the original and counted as new leads (Facebook 2,528). The
Nov 25 note said old changes would show "as one change dated when first noticed"; the size of the rename wave was
not foreseen.
Fix, three parts:
1. Sync: a row stored before history existed starts from the source it has now — no change is recorded for it.
2. Sync: one-time reset (opp.histV = 2) wipes the invented changes from the store; the leads file carries histV.
3. App: a file with histV < 2 is read with each opportunity's current source and no touches (as before history),
   so the numbers are right the moment the app deploys, before the sync has run. And a changed label that maps to
   the same channel is never a new touch, whatever the gap — it is Pest AI tidying its own label.
From the reset on, only changes seen between two sync runs are recorded, dated within one sync cycle.

## 2026-11-30 · Renewal Retention: renewal-type picker, one-line read removed
Per Isaac: the sentence under the title ("Renewed customers churn X% vs Y%…") is gone, and a picker reads all
renewals or one renewal type at a time (Inbound, Loyalty, Outbound, Service Pro Upsell — whatever renewal sources
the book holds). A customer belongs to the type of their first renewal, the same renewal the decision point is read
from. Only the renewed side narrows (Renewed, Renewed M2M, the Gap); in-contract and month-to-month customers stay
whole as the comparison. The Today mix describes every customer, so its column and legend are hidden while a type
is picked. No definition changed.

## 2026-11-30 · Renewal Retention: one simple table of customer counts
Per Isaac: "the churned column is confusing… I just want to see the numbers that are renewed, the ones that
aren't, and then the total amounts that have cancelled and then the ones that are still here." The four-stage
table (Customers by stage, Churned, Gap, Still here 12 mo on, Today) is replaced by one row per start year with
Customers, Renewed, Not renewed, Cancelled, Still here — all customer counts with their share, and under Cancelled
and Still here the split by renewed / not renewed with each group's own share. Customers = Renewed + Not renewed =
Cancelled + Still here. Renewed = bought a renewal; Cancelled = no active plan left. With a renewal type picked,
Renewed is that type (by first renewal) and customers who renewed another way are left out so the row adds up.
The stage definitions and the old row builder stay in the code, unused.

## 2026-11-30 · Marketing: QuickBooks lines tab; CAC $ and CAC % lead the office × channel table
Per Isaac: CAC % and CAC $ by channel are the numbers that matter most, and they are only right if spend is
allocated right — "we should probably have a QuickBooks line item tab under Marketing so I can look at spend".
- New tab, Marketing → QuickBooks lines (admins only): every charge in the Advertising & Marketing account, one row
  each — date, payee, memo, QuickBooks account, amount, what it is counted as (channel, agency, wages, incentives,
  left out, waiting on an office, not placed), why it landed there, and the offices that channel's dollars go to
  that month. Tiles total each bucket and filter the list; search, month, bucket and sort pickers; CSV. The rows are
  spqAllocMonth's own lines, so this page and CAC cannot disagree. Admins can change "Counted as" in place: the same
  payee + memo rule Spend setup saves, company-wide. Naming an agency still happens on Spend setup.
- Office × channel table: CAC is now "CAC $" (spend ÷ new sales) and "CAC %" is added (spend ÷ new revenue), both
  blank under 5 sales; they come first and CAC $ is the default measure.

## 2026-11-30 · Renewal Retention: like-for-like comparison, with tenure and estimated lifetime value
- Isaac: "are we accurately measuring the cohorts in the same way? We should be measuring the customers that have
  renewed and their LTV and tenure versus customers that don't renew… for the same year cohorts."
- The whole-cohort cut was not like for like: "not renewed" held customers still inside a first contract and ones who
  left before it ended, neither of whom faced the choice. The comparison is now only between customers from the same
  start year who reached the renewal point: Renewed (bought a renewal) vs Did not renew (reached the end of a first
  contract still a customer, never renewed — semReachedContractEnd). The rest of the cohort is counted under
  Customers and listed (still in first contract, left before it ended, never on a contract, renewed another way when
  a type is picked) but kept out of the comparison.
- Both sides read the same way: customers, still here, cancelled, average tenure, months stayed after the decision
  (renewal date / first contract end), estimated lifetime value. All from the existing semantic metrics.
- Estimated lifetime value = each plan's yearly price (annual_recurring_value) × the years it ran (first service to
  cancel date or today), summed per customer, averaged. It is plan price over time, NOT dollars collected: payments
  are not in this data. Labelled "Est." on screen. Swap for collected revenue if that is ever loaded.
- Known lean, not corrected: renewers renew up to two months before contract end, so "stayed after" starts a little
  earlier for them than for the other side.

## 2026-11-30 · PestBooker is never a lead channel; GBP is Organic; By rep is its own button
- Isaac: "Pestbooker should not count as a lead channel. Pestbooker should be a sales rep." Before, a PestBooker
  opportunity counted as a PestBooker lead (the row was only hidden). Now, in mkpAllLeads: a PestBooker stamp after
  another source is not a new touch; an opportunity that starts as PestBooker takes its contact's source when the
  contact was made in the 30 days before it, otherwise Organic (went straight to the website and booked). The lead
  keeps its "PestBooker | Office" label in the drill-down. Sales are untouched: they still go by the FieldRoutes
  source, and Auditing → Attribution → PestBooker still lists sales sourced PestBooker.
- Pest Booker is an Office Staff employee in FieldRoutes (one per office), so its sales already appear as a rep row
  in Marketing → By rep. The sales dashboard was not changed (rep / technician pages belong to someone else).
- "Gbp" / Google Business Profile labels map to Organic (per Isaac). "Premiere League" left unmapped: Isaac says it
  should not happen again.
- Marketing tables: By rep is a third button beside By office & channel / By month. It was only a dropdown inside
  By month, so it read as gone.
- Confirmed, no code change: leads are counted per opportunity (a resubmission through another channel counts for
  that channel, the sale goes to the newest); booked = initial appointment scheduled or completed in FieldRoutes,
  the one definition every Marketing table already uses.

## 2026-11-30 · Plaibook close rates: stale since Nov 13; the job now names the tools the key can see
- Found: app_settings.close_rates / close_rates_tv last pulled Nov 13 22:17 UTC; close_rates_dept never written. The
  old key was destroyed, the Cloud Scheduler entry was paused. Isaac added the new key (secret version 2), deployed a
  new Cloud Run revision and resumed the scheduler on Nov 30.
- The 18:17 UTC run then authenticated but failed: "MCP error -32602: Tool query_sales_kpis not found". The key works;
  the tool the job calls is not offered to it.
- plaibookMcp.call: when a tool is not found, the error now ends with the tool names the key can see (tools/list), so
  job_runs says what to call instead. No parsing or rate logic changed; the last saved rates stay in place.

## 2026-11-30 · Marketing: Payback and lifetime value table removed
- Isaac: "get rid of payback and lifetime value table on marketing". The card no longer renders on the Marketing
  dashboard; mkxPaybackCard stays in the code, unused.

## 2026-11-30 · Channel metrics: simpler table, CAC $ and CAC %, unplaced spend called out
- Isaac: "can we make this any better and simpler or does it also just require some inputs for me assigning spend
  to channels". Both. The table is now eight columns: Channel, Spend (share of budget under it), Leads (cost per
  lead), Bookings (close rate), Revenue (per booking), CAC $, CAC %, Read; plus a RIDD total row.
- Dropped from the grid: the Budget column (now the line under Spend), Serviced, Return (CAC % inverted), Confirmed,
  the "vs its 3-mo" arrows and the two pacer bars. The Read rule is unchanged.
- A strip above the table (admins only, monthly view) says how much of the month's QuickBooks marketing spend is not
  on any channel (spqAllocMonth.unassigned) and links to QuickBooks lines. That is the input CAC waits on.

## 2026-11-30 · Marketing tab "QuickBooks lines" renamed "QuickBooks"
- Per Isaac ("just rename that Quickbooks"). Label only: the tab, its page title and the link from Channel metrics.

## 2026-11-30 · Spend setup shows assigned spend only; the QuickBooks tab splits not assigned from assigned
- Isaac: "under spend setup, only show assigned spend, then under quickbooks lets make sure we separate out the
  differences there."
- Spend setup → Marketing spend: the red unassigned-payee rows are gone and the total is assigned channels only. A
  line under the title says how much is not assigned yet and links to the QuickBooks tab. The folded QuickBooks
  line list is gone from this page (it is the QuickBooks tab now). Wages, Incentives and the office split controls
  are unchanged.
- QuickBooks tab: two tables. "Not assigned yet" (no channel, or on a channel with no office split) on top in red,
  "Assigned" below, each with its own count and total. Search, month and bucket pickers narrow both.
- The Counted as picker on the QuickBooks tab now does everything Spend setup's did: + New channel, the named
  agencies, + New agency, wages, incentives, not an acquisition cost. Same saved rules (spqSetRule / spqSetSkip /
  spqSetAgency), company-wide.
- Not carried over: picking "left out" on Spend setup used to copy a reclass note for that payee straight away. The
  "Copy reclass note" button on Spend setup still copies the whole year's note.

## 2026-11-30 · Marketing tabs wired together (Dashboard, Media plan, Spend setup, QuickBooks)
- Isaac: "wire all those tabs up however we need to so they are all communicating properly". All four already read
  one allocation (spqAllocMonth) and one plan (mkpPlan). Three places where a change on one tab did not reach another:
  1. Moving a charge between two existing channels left the Dashboard's month cells stale: its cache key held the
     month total and channel names, not each channel's dollars. The key now holds the dollars and the unassigned
     amount, and every pick (spqSetRule / spqSetRules) clears that cache.
  2. A channel typed as a new name on Media plan had no app channel behind it, so no QuickBooks charge could be
     counted to it and it never got actuals. It is now registered as a channel (spqAddVendor) when added.
  3. Links between tabs now carry context: Channel metrics → QuickBooks opens that month on the unassigned charges;
     Spend setup → QuickBooks opens that year on the unassigned charges; QuickBooks → Spend setup when a channel is
     waiting on an office split.
- Not changed: plan rows saved earlier with a typed name and no channel behind them stay as they are (re-add them to
  link them); budgets, rules and splits already saved.

## 2026-11-30 · Spend setup → Marketing spend header trimmed
- Per Isaac: the grey description, the year total at top right and the Copy reclass note button are removed. The
  title and the "not assigned yet" line with its link to the QuickBooks tab stay. reclassNote / copyReclass stay in
  the code, unused.

## 2026-11-30 · Spend setup: Wages and Incentives descriptions removed
- Per Isaac. Titles and the right-hand figures stay.

## 2026-11-30 · Spend setup: Wages table fits its card
- Per Isaac ("shrink so I cant slide horizontally"). Fixed column layout: name 170px, total 88px, the twelve months
  share the rest and each wage box fills its month. It still scrolls sideways under 1040px of card width.

## 2026-11-30 · Incentives: empty because nothing has been added since the cut-over; inactive reps keep their history
- Checked live: riddcoin_ledger holds 11 rows; all 9 adds are dated before the Nov 18 17:30 UTC cut-over (the DashP
  carry-over), so none count and the Incentives table is rightly empty. No QuickBooks charge is tagged Incentives.
- rcIncentivesMonth counted only reps who are active today, so a rep going inactive would have removed their past
  adds from earlier months' CAC. It now goes by role, active or not. No number changes today.

## 2026-11-30 · Channel pick list reads FieldRoutes sources, not a fixed list
- Isaac: "how are you checking for new channels that we add to the marketing mix?" It was not: spqChannelOptions was
  a hand-written list (IS_SOURCES), so new FieldRoutes sources never appeared and retired ones always did.
- Now: every FieldRoutes source that is visible, active in the app, not a renewal, in the Office Staff department and
  a vendor we pay (not Organic, Referral, Door to Door, Miscellaneous, Win-Back, upsells, PestBooker…) — under its
  channel name — plus channels added by hand (QuickBooks tab or Media plan) and Google Ads / Google Local Services /
  Facebook. Used by the QuickBooks tab, Spend setup and Media plan's Add channel.
- Live sources on Nov 30 give: Angi, AppLovin, Baton, Bing, Click Thesis, DoLead, ElectGen, Facebook, FlowBridge,
  Google Ads, Google Local Services, Marchex, Service Direct, Skeduled, Yelp. Gone from the list: 6 Brothers,
  Click-To-Buy, eLocal, Pest Net, Sellify (hidden in FieldRoutes). A charge already counted to one of those keeps it.

## 2026-11-30 · Channels are automatic: no hand-added channels, payees matched to FieldRoutes sources
- Isaac: "I don't want to have to add channels by hand it should all be automatic."
- "+ New channel…" is gone from the QuickBooks tab's Counted as picker. Media plan's Add channel is a pick list of
  the app's channels, not a text box. Channels come from FieldRoutes sources (see the entry above); ones added by
  hand earlier stay.
- A QuickBooks charge no rule recognises now goes to a live channel when the PAYEE name contains that channel's name
  as whole words (_spqLiveMatch; names of 4+ letters; payee only, never the memo). Checked: "Skeduled LLC" → Skeduled,
  "CLICKTHESIS.COM" → Click Thesis, "Bing Ads" → Bing; "Bingham Printing", "Evangeline Co", "Kixie" match nothing.
  The row's "Why it landed there" reads "payee name matches the FieldRoutes source X". A pick on the row overrides it.
- Effect on numbers: any charge sitting in "Not assigned yet" whose payee matches moves onto that channel in every
  month, so channel spend and CAC rise by those dollars. Saved picks are not touched.
- "+ New agency…" stays: an agency has no FieldRoutes source to come from.

## 2026-11-30 · Plaibook close rates: job moved to Plaibook's new `aggregate` / `list` tools
- Plaibook replaced query_sales_kpis / query_opportunities (the hourly job failed with "Tool query_sales_kpis not
  found"). Plaibook's note to Isaac gave the two new calls; the reply shapes were read live through the Plaibook
  connector on Nov 30 and the parsers are pinned on them (server/test/plaibook-close-rates.test.js).
- Close rate by rep = aggregate { record sale, groupBy rep, figures close_rate / deals_won / total_revenue /
  total_opportunities }. rate, sold and qualified are still the close rate's own fraction ("53.8% (107/199)").
  A figure can arrive as a markdown link ([text](metric:ref)); the text is taken out first.
- The three TV lists = list { record sale } on the Sales pages for the credited rep: Closed = `sold` fact dated by
  the day it sold; Qualified, not closed = `qualifiedNotSold` and Unqualified = `unqualified`, both dated by the day
  the lead arrived. Plaibook's own definitions (its KPI glossary); nothing re-derived here.
- Each list holds at most 200 rows (Plaibook's limit; was 250, and unlimited for the pay window). The count beside it
  is the full number: the Sales card's count for Closed, Plaibook's count for the other two.
- Known difference, shown as Plaibook gives it: the Closed list counts every sale made in the window (116 for one
  rep in November) while the close rate's numerator leaves out leads Plaibook's close-rate rules exclude (107).
- Department close rate by month = the same figures, not grouped.
- Checked: unit tests (12) and a dry run of the whole job against a stand-in server. NOT yet run against Plaibook
  from Cloud Run with the service key.
- No pay rule changed: the close-rate bonus still reads the rate this job saves.

## 2026-11-30 · Geographic: the ZIP list exports as a workbook — ALL + a tab per office, 5+ beside the rest
- Isaac: "is that zip list I pull accurate and only showing zipcodes with 5 or more active customers? … keep
  everything else just keep it in separate columns … Include an ALL tab and then individual office tabs."
- The old pull was a CSV of EVERY ZIP in one list with a Yes / No target flag, and it followed the page's date range
  and office pick — a range other than All time undercounted active customers.
- Now (ZIP view): an .xlsx. Each tab has two blocks side by side: ZIPs with 5 or more active customers, then every
  other ZIP in its own columns. Columns: ZIP, Office, State, County, Active customers, Active subscriptions, All
  customers. Always read from every recurring subscription (scope.visible), whatever range or office is picked.
- Active customers = distinct customers with an active recurring subscription in the ZIP (the tab's own isActive).
  One office per ZIP = the office with the most active subscriptions there (Oct 9 rule), so each ZIP is on one
  office tab and the office tabs add up to ALL. Counts are the whole ZIP's across offices.
- The county view keeps its CSV.

## 2026-11-30 · Overview: Subscriptions Active counts every active recurring subscription
- Isaac: "how do we have more customers than subscriptions? these numbers I don't really trust" (40,066 subscriptions
  active beside 40,280 customers active).
- Cause: two populations. Subscriptions Active was the Sep 30 cohort — NEW recurring subscriptions that have had their
  initial service, renewal-source plans left out, still active. Customers Active is every customer with any active
  plan, including ones whose only active plan is a renewal or is sold and not yet serviced (826 such plans on the
  ARR card), and the 23 with only one-time services.
- Now the card's number and its drill are every active recurring subscription in scope (reportingFilters isRecurring
  + isActive — the same rule Active ARR and Customers Active use). The cohort figure moved to the line under it.
- Subscriptions Serviced is unchanged (still the new-serviced cohort).

## 2026-12-01 · Attribution audit: last REAL touch, and a task for no source / Door to Door on Office Staff sales
- Isaac: "do another audit … make sure it's as accurate as possible and backed by activity in Pest AI so I can go make
  changes. … accounts sourced as door to door with an office staff rep are wrong, and then anything sourced as N/A is
  wrong too."
- mkdPestAiLookup now picks the last REAL touch on or before the sale day: touches are read on the Eastern calendar
  day (Pest AI stamps UTC, so evening leads were being thrown out as "after the sale"), ordered by time within a day,
  and a touch that is not a source (Local Presence, Voice AI line, PestBooker, "not a lead", blank) is stepped over
  instead of ending the check. Returns oTime (the UTC stamp) and oReal as well.
- New Auditing task "No source, or Door to Door, on an Office Staff sale" (this month and last): blank, N/A, Door to
  Door, Miscellaneous or Unknown Source on a booked Office Staff sale is flagged whatever Pest AI holds. Each row says
  what to set: the Pest AI last touch within 30 days (label, time, stage); or "Organic unless you know otherwise"
  when there is none; or, for a customer who already held a plan, that it is an add-on sale and last touch does not
  apply. Shown ahead of the FieldRoutes vs Pest AI and PestBooker tasks.
- One-off file sent to Isaac (not in the repo): 111 Office Staff sales Oct 1 – Dec 1 — 12 no source, 9 Door to Door,
  11 not-a-source, 79 where FieldRoutes and Pest AI disagree (54 with the card in Sold). Of 1,432 sales checked, 808
  agree, 446 have no Pest AI lead with a source in the 30 days before, 67 are existing customers.
- Limits stated to Isaac: Pest AI keeps only a card's CURRENT source for anything before Nov 30 (source history starts
  then), so a source changed after the sale cannot be told apart; matching is by phone or email.

## 2026-12-01 · A new plan for an existing customer is Organic
- Isaac: "add ons would be organic but if they're not a new subscription it wouldn't matter. Add ons just get put
  under ticket items without a source cause they'll ALL be organic."
- Add-ons are ticket lines with no source, so there is nothing to fix on them. When an existing customer gets a NEW
  subscription, its source is Organic. The "No source, or Door to Door" task now says "set the source to Organic" on
  those rows instead of asking which source to use.
- Not built: flagging existing-customer subscriptions that carry a paid source (see the count given to Isaac).

## 2026-12-01 · Win-back and repeat customers keep their paid source
- Isaac: "WIN Back customers or repeat customers still should show their paid source."
- So an existing customer's new plan is Organic only when no lead brought them back. In the "No source, or Door to
  Door" task: existing customer + a Pest AI lead in the 30 days before → set the source to that lead's channel;
  existing customer + no lead → Organic. Existing-customer plans that already carry a paid source are left alone
  (the FieldRoutes vs Pest AI check still compares them like any other sale).

## 2026-12-01 · ChatGPT is its own channel
- Isaac: "chatgpt source SHOULD be ChatGPT i have a source for that in field routes now." Pest AI labels with
  ChatGPT now map to the ChatGPT channel instead of Organic, so they sit on the same row as FieldRoutes sales
  sourced ChatGPT. It is not a vendor we pay, so it stays off the QuickBooks channel pick list.

## 2026-12-01 · Account pop-up (drill list) fits without a sideways slider
- Isaac: "can we shrink this table down so there's no horizontal slider? The flag column seems to take up a lot of space."
- The flag is no longer a column: it is one red line under the row it belongs to (the column was narrow and wrapped
  to six lines, making every row tall). The CSV still has its Flag column.
- Columns that are empty for every row in the list are left out: Canceled + Cancel Reason when nothing is cancelled,
  Past Due + Balance when nobody owes. Cells sit closer together (7px side padding instead of 12px).
- Lost: sorting or filtering by the flag from a column header.

## 2026-12-01 · Reviewed by moves off the Auditing task rows and into the Review tables
- Isaac: "you can get rid of the reviewed by here. We just need it inside of the tables."
- The Reviewed-by pick is gone from each task row. In a task's Review table the "Fixed" tick box is now a
  "Reviewed by" pick of an admin or auditor (the signed-in one first). Picking a name checks the row off exactly as
  the box did (the row greys and the task drops it from its count) and records who and when; "Clear" brings it back.
  Others see the name, read-only. Stored beside the ticks: review_marks[task].who[account] = { id, n, at, setBy }.
- Rows ticked before this have no name and read "Reviewed". The task-level sign-offs saved since Nov 25
  (app_settings audit_signoffs) are left in place, no longer shown.

## 2026-12-01 · Auditing tasks only list customers who have had an initial service
- Isaac: "for all of the auditing tasks, only do it for customers who received an initial service. These top 3 here
  are deleted customers so lets just focus on fixing the ones that have 'become a customer'."
- auditBecameCustomer(r): the customer has at least one plan with an initial service (serviced date, initial
  Completed, or a completed service). Customer level, so a pending add-on for a serviced customer still shows.
- Applied to: CRM fixes (Location, Source, Cancellation — on Auditing and on Marketing's Needs attention, which is
  the same list), the Cancellation split, every auditSubTasks task except "Sold but never started", and the three
  source-check tasks (No source / Door to Door, FieldRoutes vs Pest AI, PestBooker).
- NOT applied, on purpose — flagged to Isaac: "Sold but never started" and "Possibly deleted customers" (they are
  about unserviced accounts by definition), the two pre-payroll checks (Passed Audit with no autopay; under the
  pricing minimum — Office Staff initials can be paid before the appointment), and the fee / add-on credit tasks
  (already tied to a visit or a ticket line).

## 2026-12-01 · Marketing tab "Spend setup" renamed "Spend"
- Per Isaac. Label only: the tab and the links that point to it.

## 2026-12-01 · Marketing Dashboard: Channel metrics sits directly under the tiles
- Per Isaac: Channel metrics first, the office-by-channel grid beneath it as the drill-down, then the spend vs
  revenue chart and the timing cards. Tiles unchanged (he keeps all fifteen: CAC $ is Cost per job, CAC % is
  acquisition cost). Timing cards stay on the Dashboard for now.
- Built-in order only: a card order the owner has dragged into place for this page still wins over it.

## 2026-12-01 · Loyalty lists: phone numbers copy instead of dialling
- Per Isaac: the number is plain text with a copy button beside it (reps paste it into the dialer by hand). It was a
  tel: link. The button copies the ten digits only. Applies to the four lists in reporting/view.js: Customer Health,
  the health queue, Next best and Renewals.

## 2026-12-01 · Renewals card: no signed-agreement warning; term end moves top right
- Per Isaac: the card showed "no signed agreement" on a customer who has one, so the warning is off the card and no
  longer nudges the sort (it read contract_state on one plan only). No autopay and days past due stay.
- The term-end line moved to the top right of the card, just left of the call-count chip once a call is logged.

## 2026-12-01 · Renewals board: reps by branch, lighter header, Stage and Log the call on one row
- Per Isaac: admins tick which active office / loyalty reps work out of which branch ("Assign reps" beside the office
  picker). One company-wide list in admin rules (`renewalBranchReps`, branch name → profile ids); a rep can be on more
  than one branch. The board shows the branch's reps and opens on the viewer's assigned branch (profile office is the fallback).
- The Loyalty tab header lost today's call count, the eligible / ARR line and Export board. Search and office picker stay.
- Open card: Stage picker on the left and "Log the call" on the right of the same row; the call form opens full width under it.

## 2026-12-01 · Reps by branch: team leads can assign, assigned reps see only their branches
- Per Isaac: admins and team leads (office lead, loyalty lead) assign reps to branches on the Loyalty tab, and an
  assigned rep can only pick their own branches on Renewals and Customer Health. Admins and leads see every branch.
- A rep with no branch yet still sees all branches, so nobody is locked out before the list is filled in.
- The list moved from admin rules to `renewal_worklog` rows keyed `b:<branch>` (notes = JSON list of profile ids),
  because leads cannot write admin rules or app_settings. Same sharing pattern as Customer Health's `h:` rows.
- This is an in-app limit on the office picker, not a database rule: the table itself is readable by any signed-in user.

## 2026-12-01 · Renewals board: 31+ days past due comes off
- Per Isaac: a customer 31 or more days past due (worst plan on the account) is left off the renewals board, since
  collections is already working them and a renewal is unlikely. They return on their own once paid. The app has days
  past due, not a count of unpaid invoices, so the rule is a day cutoff (`RENEWAL_PASTDUE_OFF`).
- Past due no longer raises call priority in Eligible; no autopay still does. Cards under 31 days still show the days.

## 2026-12-01 · Renewals board: Not Interested returns to Eligible after 12 months
- Per Isaac: a customer marked Not Interested (declined, or the 5th no answer) who is still an active customer 12
  months later goes back to Eligible as a fresh card, attempts starting over. The clock runs from the day they were
  marked (`last_attempt_at`, else the row's last update). The open card says when they declined.
- Follow-ups stay with the customer's card, so the next rep on the branch picks them up (already how it worked).

## 2026-12-01 · Renewals board: a rep's "Renewed" must show in FieldRoutes
- Per Isaac: Renewed is confirmed only by a Renewal-source subscription in FieldRoutes. A card a rep marked Renewed
  with none after 14 days (`RENEWAL_UNCONFIRMED_MS`, from the day it was marked) goes back to Eligible with a red flag
  and sits on top of the call order. Marking it Renewed again restarts the 14 days. The 14-day grace is our pick.

## 2026-12-01 · Leaderboard: office picker when the page is grouped by Office
- Per Isaac: with Filters → Group = Office, the picker beside the leaderboard search reads "All offices" and filters
  the board to one office; with Group = Teams it stays the team picker. Picking an office clears a team pick.
- This brings back the office filter retired Oct 28, but only on the leaderboard and only under Group = Office, where
  the picker itself is the way to undo it. It is still cleared when the page is grouped any other way.

## 2026-12-01 · Marketing Leads tile: a row opens the lead list
- Per Isaac: in the Leads pop-up, clicking an office or a channel opens the list of those leads (the existing lead
  list), not the every-metric pop-up. Other tiles are unchanged.

## 2026-12-01 · Media plan: "LSA for new locations / year" removed
- Per Isaac: the lever is not needed. The field is gone and the plan no longer adds it to the Google Local Services row
  (it was $0), so a saved amount cannot count without a field to see it.

## 2026-12-01 · Media plan reads like a P&L: fixed costs on top, variable media underneath
- Per Isaac: Fixed costs is its own section with one line per agency fee (name and flat $ per month, add or remove
  lines), so a second agency such as Gravitate can be added. Saved as `fixed: [{ n, amt }]`; `fee` is kept as their sum
  so older readers still work. A plan saved before this reads as one "Agency flat fee" line.
- Google Local Services moved under Variable costs · media. Its dollars are still the plan typed by month; the channels
  share what the media pool has left after it. No channel's dollars changed with the move.
- Media pool = budget less fixed costs. Adding a fixed cost takes it out of the pool, so every channel's dollars drop
  in proportion unless the budget ratio is raised.

## 2026-12-01 · Media plan: share by month, months typed for Local Services, totals moved
- Per Isaac ("adjust who is getting the budget and when", reallocating month over month on performance): a channel's
  share of the pool is one percent for the year, or — "by month" — a percent typed for each month (`mix[].sm`,
  twelve percents; dollars = that month's pool × the percent, so they still move with the goal). Google Local
  Services' monthly dollars can be typed too. Nothing changes until a channel is switched or a month is typed.
- "Left for the channels" row removed. Left over now also shows Pool used by month (over 100% = that month is over).
- Total spend and All new revenue moved into the Revenue plan table; New subscriptions needed and Leads needed moved
  into What the spend buys.

## 2026-12-01 · Dashboard By month / By rep: ruled, shaded cells like By office & channel
- Per Isaac ("I think I just like having the cells"): the By month and By rep tables use the same cell as By office &
  channel — one value, vertical rules, the same shading (bigger = darker; a cost is green / red against the
  year-to-date figure), YTD column and total row banded. The MoM / YoY change moved from a second line to the hover
  text. This reverses Nov 19's value-and-change-in-the-cell for these two tables.

## 2026-12-01 · Dashboard: Channel metrics folded into the table card; every option is a dropdown
- Per Isaac: one table card on the Marketing Dashboard. Its first dropdown picks the table: All measures (the old
  Channel metrics, now the default), By office & channel, By month, By rep. All measures has a Rows dropdown: channels
  (the Channel metrics table itself, with budget share, the read, plan vs actual and the unassigned-spend line),
  offices, months or reps, each with every measure side by side.
- The button rows on the card (table, measure, Month / Year to date) are dropdowns.
- In All measures, CAC $ and CAC % for offices and months are marketing spend only (as on the channel rows); reps show
  sales, revenue, wages, incentives and cost per job, since reps carry no spend or leads.

## 2026-12-01 · Dashboard: Time to close, Traffic by hour, Calls by day and hour removed
- Per Isaac: those three are being built inside GoHighLevel instead. The cards are no longer built on the Marketing
  Dashboard; their code stays.

## 2026-12-01 · Media plan: a fixed cost can be different by month
- Per Isaac: Gravitate is a retainer plus a percent of spend over a threshold, so it is not the same every month. Each
  fixed-cost line keeps its monthly amount, and any month can be typed on its own (`fixed[].m`, twelve values, blank =
  the monthly amount). Typing the monthly amount again resets every month. The app does not work out the percent of
  spend; the month's figure is typed.

## 2026-12-01 · Media plan: no "Projected revenue" on Total spend
- Per Isaac: the new-revenue goal is the projection. Total spend × the ROAS multiple read flat against a seasonal goal
  (the fixed fee is the same every month), so that line is gone from Total spend; paid-channel actual revenue stays
  there unpaced and is paced against the goal under All new revenue. Each channel keeps its own projected revenue line.

## 2026-12-01 · Marketing sub-tab "Media Plan" is now "Projections"; wages and incentives are projected too
- Per Isaac: the tab is Projections. A Wages & incentives table sits under the media tables: reps by month × pay per
  rep a month (plus an optional percent of the new-revenue goal), incentives by month, each with the actual from the
  Spend tab under it, and a Total acquisition cost line (marketing + wages + incentives) against the goal.
- Saved in the plan as `labor: { reps[12], wage, comm, inc[12] }`. All typed; nothing is derived from pay rules, and it
  does not touch the marketing ratio or the media pool. The table is built for admins only.

## 2026-12-01 · Projections: wages default to 15% of new revenue, incentives to 1%
- Per Isaac: wages project at 15% of each month's new-revenue goal and incentives at 1%. Both percents can be changed
  on the table (`labor.comm`, `labor.incPct`); a month's incentives can be typed over the percent, and a per-rep amount
  can be added on top of the wages percent (the Reps line appears once one is set).

## 2026-12-01 · Projections: Google Local Services is a percent of the month's media pool
- Per Isaac: the Local Services dollars by month were estimates too, so they are now percents. A month's media pool is
  (budget less fixed costs) × that month's share of the seasonal curve; Local Services takes `lsaPct[i]` of it and the
  channels share the rest. Saved plans holding the old dollars are read as the percents those dollars come to.
- Effect: Local Services dollars are unchanged until a percent or the goal changes, and they now move with the goal.
  Each channel's YEAR total is unchanged, but its month-by-month split shifted, because the channels now get the
  month's pool less that month's Local Services (before: the year's leftover spread by the curve).

## 2026-12-01 · Projections: Google Local Services is 24% of the media pool, every month
- Per Isaac: project Local Services at 24% of the month's media pool so it follows the same curve as the other
  channels. One percent for the year (`lsaS`, 24 unless changed), or a percent per month (`lsaSm`) via "by month", the
  same control the channels have. The dollars by month (`lsa`) and the percents backed out of them earlier today
  (`lsaPct`) are no longer read, in any year.
- Effect on a year that held the old dollars: Local Services drops to 24% of the pool and the channels' pool grows by
  the difference (2026: Local Services about $200K, was $579K; channels about $634K, was $255K).

## 2026-12-01 · The tab is "Media Plan" again, with a Projections | Actuals switch
- Per Isaac: renamed back from Projections. A switch in the Media Plan card flips the whole page between Projections
  (the plan's lines and everything typed) and Actuals (what happened: QuickBooks spend, Pest AI leads, FieldRoutes
  sales and revenue, Spend-tab wages and incentives), in the same layout. Projected and actual lines no longer sit
  mixed together. Actual figures are still coloured by pace against the projection.
- On Actuals: fixed costs are one line (QuickBooks does not split agency spend by agency here), Left over and the add
  rows are not shown, and the levers and goal slider are put away.

## 2026-12-01 · Media Plan: reps needed
- Per Isaac: the per-rep pay box is gone; in its place the Wages block shows Reps needed by month = sales needed ÷
  sales one rep closes in a month. That figure is typed (`labor.perRep`) or, blank, comes from actuals: the last three
  closed months, sales per rep among reps with 10+ sales that month. PestBooker, Sellify AI and RIDD Account are left
  out (sellers in FieldRoutes, not people). The year column is the peak month. Actuals shows reps with 10+ sales.

## 2026-12-01 · Media Plan: projected incentives come from the set competitions
- Per Isaac: the Office Staff competitions (Inside Sales and Loyalty sheets, corrected Dec 1) drive projected incentives
  by month (`MKP_COMPS`). 1,000 RC = $1. Fixed prize pools at face value per department (RIDD Madness $900, RIDDTOBER
  FEST $1,400, RIDDMANIA $2,200 Inside Sales Jun–Jul and $1,500 Loyalty Jul–Aug, booked in the last month); per-rep
  prizes (RIDDTOPIA $300, Las Riddas $640, RIDDMAS $375) × the active reps in the app in each department × a hit rate.
- Annual stipends ($300 a month, Golden Phone and Loyalty Royalty) are projected in the year they are PAID: a 2026
  winner is a 2027 cost. "Stipends paid" defaults to 2 (both won) and the hit rate to 100% (everyone maxes out), so the
  default is the most the competitions can cost; both are boxes on the table.
- The 1% of revenue figure stays as a budget line under the projection, not as the projection.

## 2026-12-01 · Competitions page: the Office Staff competition calendar
- Per Isaac: the year's set competitions for Inside Sales and Loyalty (RIDDTOPIA, RIDD Madness, Las Riddas, RIDDMANIA,
  RIDDTOBER FEST, 10 Days of RIDDMAS, plus Golden Phone / Loyalty Royalty) show on the Competitions page in the sheets'
  colours, with dates, rules, prizes and RIDDTOPIA's bingo cards (`OFFICE_COMPS` in competitions.js). Office and loyalty
  roles see their own department; admins can switch.
- Dates are worked out, not typed: each starts the first Monday of its month. RIDDMANIA is Jun–Jul for Inside Sales
  and Jul–Aug for Loyalty, with a seed round the week before and a bracket sized to the active reps in the app.
- Calendar, rules and prizes only: nothing is scored or paid from here yet. RIDDTOPIA's bingo will be ticked by hand
  (per Isaac), not read from FieldRoutes. The Media Plan's incentive projection uses the same schedule (`MKP_COMPS`).

## 2026-12-01 · Media Plan: hit rate per competition; the 1% budget row is gone
- Per Isaac: each competition has its own hit rate (`labor.hits[key]`, 100% unless set), typed in the month its cost is
  booked, and it applies to prize pools as well as per-rep prizes. The single hit-rate box and the "Budget at 1% of
  revenue" row and box are removed.

## 2026-12-01 · Media Plan: annual competitions are their own section
- Per Isaac: no "stipends paid" count. An Annual competitions block under Incentives shows Golden Phone and Loyalty
  Royalty as two lines, each a monthly amount (`labor.gp`, `labor.lr`; $300 unless changed, $0 for a year nobody
  earned it), paid in the year after the win. They add into wages & incentives and total acquisition cost.

## 2026-12-01 · Competitions landing, Office Staff: calendar competitions listed; "Admin competitions" is "Off-calendar competitions"
- Per Isaac: the Office Staff tab's "All competitions" picker lists the year's calendar competitions for the viewer's
  department (both for admins), and "Running now" shows one while it is live. Opening one shows that department's
  calendar of cards with the picked one outlined, in the sheets' colours (plain mode is off for that page only).
- The Inside Sales League is not a calendar competition, so it moved to the second group with the one-offs. That group
  was "Admin competitions"; it is now "Off-calendar competitions", and on the Office Staff tab reps can see it (the
  Sales Reps one-offs stay admin-only).

## 2026-12-02 · App-side tests for the Media Plan and competition math; worklog rules written, not yet run
- `app/test/media-plan.test.js` (run: `node --test app/test/media-plan.test.js`): 11 checks on the Media Plan
  arithmetic (budget, fixed costs, Local Services at 24%, shares and left over, by-month shares, wages, needs), the
  competition cost projection, and the competition calendar's dates. They read the pure functions out of the source
  files, since the app has no module exports. Not wired into the deploy build yet (that is `package.json` /
  `netlify.toml`, Isaac's to approve).
- `db/migrations/20261202_renewal_worklog_rules.sql`: worklog deletes become admin-only, and the reps-by-branch rows
  ('b:…') become writable only by admins and office / loyalty leads. Written for Isaac to review and run; NOT applied.
- Checked while writing it: QuickBooks spend is already gated on the server (`/api/qbo-spend` → admin, admin_rep only),
  so the Developer role's block on QuickBooks / P&L is not just a page filter.

## 2026-12-02 · Localhost is sandboxed by default
- Per Isaac: localhost is new code against the live database, so settings tried while testing saved company-wide. On
  localhost the existing Sandbox (every table write, RPC, storage write and non-GET API call is dropped client-side)
  is now ON unless "Save for real" is clicked, which lasts for that browser tab. A pill at the bottom always says which
  mode it is. The deployed site is unchanged. Changes still show on screen in test mode; a refresh discards them.

## 2026-12-02 · Media Plan tests join the deploy check; old build files removed
- `app/scripts/ci-check.js` step 12 runs `app/test/media-plan.test.js`, alongside the existing golden tests (pay gate,
  attrition, commission, upsells, add-ons, semantic layer). A broken plan formula or competition date now blocks a deploy.
- Removed from the project root with Isaac's OK: 200 `app-….immutable.js` files and maps from Oct 16–18 (an older build
  wrote them there), the Oct 18 `version.json`, and the tracked Oct 23 `app.js` that nothing read.

## 2026-12-02 · Overview: Subscriptions Active counts only plans that have had their initial service
- Per Isaac (checked against FieldRoutes' active list): Subscriptions Active = active recurring AND initial serviced,
  the same test Active ARR uses (step 8, on by default). Plans sold but not yet serviced are counted in the line under
  the number, not in it. Active ARR was already on this basis unless the "serviced only" switch has been turned off.

## Revenue Pacer: this week, day by day (Dec 2)

Isaac picked mockup C ("this week's number"). The pacer keeps its bar and year line and gains a strip of the current week's work days (Sunday-start week, same work-day rules as the goal: `goalIsWorkDay`).

- Each cell is one work day. A past day shows what came in, sage when it met that day's goal and red when it did not. Today is outlined. A day to come shows its goal.
- Day goal, department pacer: the month's allocation ÷ that month's work days (the same `dayGoal` the bar uses). Me / team pacer: each person's annual goal ÷ the work days in their own goal window, added up for a team.
- Revenue sold on a day with no goal (a Saturday for office staff, a day outside a rep's selling window) is not put in a cell; it is shown as "+$X on days off" so the week still ties to the sales.
- The strip shows only while the picked range sits inside the current week (Today, This Week). Wider ranges are unchanged.
- No goal or commission math changed; this is display only.

## Auditing source-check lists: a "Fixed" tick per row (Dec 2)

Isaac fixes a row in FieldRoutes or Pest AI and wants to mark it off before the sync catches up. The three source-check pop-ups (no source / Door to Door, FieldRoutes vs Pest AI, PestBooker as source) get a Fixed checkbox per row.

- Ticked: the row greys and reads "Marked fixed by <name> <date> · waiting on the sync"; it comes off the task's count. Unticking brings it back.
- The tick never hides a row for good. The row leaves only when the synced data no longer flags it. If it is still flagged 2 days after the tick (`RV_FIX_STALE_MS`), it counts as open again and says so.
- When every row in a task is ticked the task turns amber ("waiting on the next sync") instead of disappearing.
- Stored with the existing row review marks (`app_settings` `review_marks`, keys `fix:nosource`, `fix:srccheck`, `fix:pestbooker`), so admins and auditors can tick and everyone else reads. No new table.

## Auditing source-check pop-ups: condensed so "What to change" is always in view (Dec 2)

Per Isaac: no sideways slider. Customer number under the name, office under the rep, Pest AI first touch and lead date under the last-touch source, short dates, Status / stage shown only when a row has one. Cells wrap. The CSV export still has every column.

## Auditing tasks: counts in one column, and a checked-off look for a fully ticked task (Dec 2)

Every tag pill is the same width (136px) so the counts line up. A source-check task whose rows are all ticked Fixed shows a green pill and a green check in place of the number, reads "Checked off · all N sales marked fixed, waiting on the next sync", and adds 0 to its group total. It stays on the list (with Review) until the sync clears the rows.

## Source check: a Pest AI card with no source is not a disagreement (Dec 2)

Talia Collins (#178868) was on the FieldRoutes vs Pest AI list with FieldRoutes = Organic and the Pest AI card blank. FieldRoutes was right; the blank was Pest AI's. The task already says it compares only when the Pest AI lead has a real lead source, but a blank card slipped through. Now a sale is compared only when the last touch found is a real source (`x.oReal`). PestBooker-stamped cards keep their own task.

## Renewals board: a card another rep has open is dimmed and warns (Dec 3)

Several reps now share a branch. The board already showed a live "<name> on it" pill on a card another rep has open, and every save lands on every open board within a second. Added: that card is dimmed with an amber border on everyone else's board, and opening it anyway shows "<name> has this customer open right now" at the top. Nothing is locked; it is a warning, so a lead can still step in.

## Competitions landing: paper page, orange only as the accent (Dec 3)

Isaac did not like the full-orange landing and picked mockup A. The poster and the page behind it are now the paper colour (`--card-2`), the headline is ink with "records." in orange, the pickers are white with an ink border, the first Open button is solid ink and the off-calendar one is outlined. A competition that is running now is the one orange button. Colours come from the theme, so dark mode gets the dark version. Layout, copy and what each role sees are unchanged. Cam owns competition looks; this was at Isaac's direct request.

## Competitions landing, Office Staff: Inside Sales | Loyalty tabs (Dec 3)

Admins saw one "All competitions" list with every competition twice ("RIDDTOPIA · Inside Sales", "RIDDTOPIA · Loyalty"). The picker now has two tabs, Inside Sales and Loyalty, and lists that department's competitions by plain name. The "Running now" buttons follow the tab. Reps are unchanged: they only ever get their own department, so they see no tabs.

## Loyalty boards: Needs Follow Up is its own column again (Dec 3)

Per Isaac ("idk why we got rid of that"). On Nov 11 follow-ups were folded into Eligible (due ones on top, booked ones in a strip). They now have their own column on both boards.

- Renewals: Needs Follow Up sits between Eligible and No Contact. A card is there while it carries a follow-up day and time. Due ones on top by time, then booked ones by when they come due. Missed-follow-up rules are unchanged (re-book twice, then No Contact).
- Customer Health: Needs follow up sits after To call; cards with a Callback outcome used to sit in Contacting.
- Moving a card into the column (drag or stage menu) opens its call log on the follow-up outcome, because a follow-up needs a day and time. Nothing is saved until that is picked.
- No stored data changed: the column reads the same `Callback <date> <time>` result the boards already saved.

## Call audits: open a saved audit, and the audit sheet opens on top (Dec 3)

- Clicking a row in a scorecard's Call Audits list opens the full audit sheet filled in: every grade, date, outcome, phone / customer numbers, call type, notes and who audited it. Whoever can edit that scorecard can change it and save; anyone else, and a locked month, sees it view-only.
- Bug: "+ Audit a call" opened the sheet behind the scorecard pop-up (z-index 210 against the pop-up's 2000), so it only appeared after the scorecard was closed. It now opens on top.

## Scorecards always open on the current month (Dec 3)

The period picker was saved with the app's settings, so the tab reopened on whatever month was last looked at (September, in Isaac's case). The pick is no longer saved, and arriving on Scorecards from another tab resets it to the current month. Changing the month while on the tab still works and holds until the tab is left.

## Scorecard templates live in Settings → Scorecards (Dec 3)

The "Template" button sat on the Scorecards tab (one per department header). A template is set up once and changes what everyone is scored on, so it now lives in Settings → Pay & goals → Scorecards: one card per department with its metrics and weights and an Edit template button that opens the same editor. Admin-only, as before. The buttons on the Scorecards tab are gone.

## Scorecards board simplified (Dec 3)

Per Isaac ("clean up this screen and simplify it"), all seven changes he agreed to:

1. Rep rows are a table: Rep, Review (due the 10th), Coaching (due the 25th), Open items, Score. Due dates are in the header once.
2. A cell only shows when there is something to say: logged (check and date), late or missed (red), an open-item count, a score. A meeting still to come is a quiet "+ Log" for whoever can log it.
3. The row opens the scorecard. The Scorecard and History buttons are gone from the row; "1:1 history" is a button in the scorecard's header. The Review and Coaching cells still open the 1:1 log directly.
4. The four tiles are one strip: Reviews, Coaching, Past due, and Open items when there are any. "1:1s logged" was Reviews + Coaching added together.
5. Department header: the month's "N of M logged" and the six-month dots. The separate % is gone.
6. The line under each name shows only when the last 1:1 was more than 31 days ago. "No 1:1 ever logged" is gone.
7. The Scorecards title card is gone; the department and period pickers sit at the right end of the summary strip.

No scoring, due-date or status logic changed. `meetingMonthStatus` and `meetingCompletion` are untouched.

## Coaching session carries over from the performance review (Dec 3)

Per Isaac: the review decides what to improve, the coaching session follows up on it. A new coaching session now:

- starts with the review's focus areas already filled in (editable);
- shows a read-only "From the performance review" panel: date, lead, score at the time, focus areas agreed, what the numbers said, wins, and the review's action items with what is still open;
- keeps carrying open action items from the last meeting, as before.

"The review" is the same month's performance review if one is logged, else the latest review before the session. It is looked up when the form opens; no new field is stored and the meetings table is unchanged. The Review | Coaching switch inside the form is gone: the meeting is the one clicked on the board.

## Performance review is logged in steps (Dec 3)

Per Isaac. The review form has a bar per scorecard metric across the top, taken from the department's template (Inside Sales: Close %, Audit Score, Accuracy Score, then Attendance), and a last bar, Plan. Click a bar or use Back / Next.

- A metric step: that metric's 0 to 100 score and a note on what the number said and why. Attendance: the counts, the worked-out score and a note.
- Plan: wins, focus areas (these carry into the coaching session), action items, anything else. Log meeting is on this step.
- The per-metric notes are saved in the meeting's existing notes field as headed paragraphs ("Close %:" then the note). No new column; older reviews with free-form notes open with their text under "Anything else".
- The date box and the "Start of month" line are gone from both meeting forms. A meeting is dated the day it is logged (or the first of the month when logged from the board for another month). The form shows the date as text.
- Scores are saved to the scorecard as they are typed, exactly as before; the scoring math is untouched.

## Scorecards: close rate and save rate score by zone; close rate comes from Plaibook (Dec 3)

Isaac wants a perfect score to be objective. His zones for both close rate (Inside Sales) and save rate (Loyalty): under 40% Red, 40–50% Yellow, 50–60% Green, 60%+ Platinum.

- **Rate → score.** He picked "match the bands": 60%+ = 100, 50% = 90, 40% = 75, straight lines between and from 40% down to 0. So Platinum is a perfect score, Green is the scorecard's Strong band (90+), Yellow is Watch (75–89), Red is Intervene. `scorecardRateScore`, `scorecardRateZone`.
- **What the box holds.** For `close_pct` and `save_pct` the scorecard now holds the RATE, not a typed 0–100 score. This starts with December 2026 (`SCORECARD_RATE_FROM`); earlier months keep the score a lead typed, so no past score changes.
- **Inside Sales close rate is calculated.** It is Plaibook's sold ÷ qualified for the rep and the month (he chose qualified leads), the same number the pay stub and TV board use, read from the hourly pull's this-month and last-month windows. When it exists the lead cannot type over it, and opening the review writes it onto the card so the month keeps its number after Plaibook's window moves on (never onto a finalized card). No Plaibook rate (no seat, or an older month): the lead enters the rate.
- **Not yet as he asked:** he chose "sold, minus early cancels". Plaibook's sold figure does not take early cancels back out. Left as Plaibook's number so the scorecard, pay stub and TV board agree; flagged to him.
- **Loyalty save rate is typed for now.** He chose RevHawk's saves. RevHawk's saves table only lists saves (every row has the same status), so it gives the top number but not the cancel requests handled; the lead enters the rate until the bottom number is agreed. No split with renewals (his call).
- **Call audits:** 5 per rep per month (`SCORECARD_AUDITS_PER_MONTH`). The scorecard and the review step show "N of 5". Scores still average whatever has been audited; nothing is blocked below 5.
- Tests added to `app/test/media-plan.test.js` (zone math, cut-offs, start month).

## Scorecards: Loyalty save rate calculated from RevHawk and FieldRoutes; manual override on both rates (Dec 3)

- **Close rate source settled.** Isaac: "Plaibook's number is the number to use to be consistent." Early cancels are not taken out.
- **Save rate = saves ÷ (saves + cancels).** Saves are RevHawk's qualified save records by call date (Mountain time); cancels are the FieldRoutes subscriptions that same rep cancelled in the month. Isaac checked November (Liam Buckley 64.9%, Noah Gross 64.2%, Javier Baptista 62.9%, Jackson Brooks 59.5%, Dylan Kozian 58.9%, Isaac Weston 54.1%) and said they look correct.
- **Rep matching.** RevHawk names reps by its own user id and the dataset has no RevHawk user table. Each id is matched to the FieldRoutes employee who left same-day notes on the saved customers. A match under 50% of the user's saves is dropped and logged, never guessed (the weakest real one today is 69%).
- **New server job** `loyalty-save-rates` (every 3 hours): `server/services/pay/jobs/loyalty-save-rates.js`, SQL in `functions/fetchSaveRates.sql`, shape and tests in `functions/saveRates.js` / `server/test/loyalty-save-rates.test.js`. Writes `app_settings.save_rates` for this month and the two before; older months stay as written. Code-owner path: needs Isaac's review and a Cloud Run deploy. Until it runs, the scorecard has no calculated save rate and the lead types it.
- **Manual override** (Isaac: "just in case the numbers are off or aren't up to date"). On Close % and Save %, whoever can edit the scorecard can type a rate over the calculated one. It is stored beside the metric with who and when (`<metric>_override`, `<metric>_override_by`), shown as "Manual override by …, calculated is X%", and one click puts the calculated number back. An override wins until cleared.

## Review steps show what goes into each number; "Plan" is "Overview" (Dec 3)

Per Isaac, like the zone chips on close rate. Each step has a row of chips under the number:

- Audit Score: the audit sheet's sections with their weights (and the month's average per section once calls are audited); 5 calls, Yes on every line is a perfect score.
- Accuracy Score: the accuracy lines, each with its average across the audited calls.
- Attendance: each penalty and what one occurrence costs this month (a tardy costs one working day's share), red when there are any; none is a perfect score.
- Overview (was Plan): each metric's weight and current score, and how they add up.

Display only; all values are read from the template, the audit sheet and the existing calculations.

## Call Audits: renamed, and graded on RIDD's call process (Dec 3)

- "Audit Score (Calls)" is now "Call Audits" on both scorecards (also in a saved template still carrying the old default name; notes saved under the old heading still read back).
- Inside Sales calls are graded on the process Isaac gave: Introduction, Investigation, Agenda, Service, Pricing, Objection Handling, Compliance & Terms.
- **Draft, not confirmed:** Isaac gave the seven stage names only. The lines under each stage and the weights (5 / 20 / 5 / 20 / 15 / 20 / 15) are Claude's first draft, written as things you can hear on the call and using his own audit notes (state the original price, offer multi-year, offer recurring on a one-time). He needs to edit or approve them.
- Calls audited on the earlier sheet keep their grades: section ids and a `k` on moved lines keep the saved grade keys (`callAuditKey`). Their stored scores are not recalculated; a re-opened old audit shows a score worked out on the new weights, and saving it would store that.
- Loyalty's audit sheet is unchanged.

## Accuracy Score (Inside Sales): four account checks (Dec 3)

Per Isaac, Accuracy is graded on four lines: Subscription Setup, Autopay, Doc Signed, Initial Scheduled. They replace "call notes logged", "built right in FieldRoutes" and "follow-up scheduled". Subscription Setup keeps the old "built right" grade key, so earlier audits keep that grade; the two dropped lines no longer count when an old audit is re-opened. The short description after each name is Claude's wording. Loyalty's accuracy lines are unchanged. Still graded by the lead on the audited calls; all four can be read from FieldRoutes data later.

## Call Audits and Accuracy are separate sets of five (Dec 3)

Per Isaac: the five calls audited and the five accounts checked for accuracy may not be the same, because a call that never became an account has nothing to check.

- The Call Audits step and the Accuracy step each list five numbered rows (date, customer #, then call type / outcome or the four accuracy lines, and the score). A filled row opens its sheet; an empty row starts the next one. More than five are all listed.
- The audit sheet opens as a call sheet only or an account check only. An account check needs the FieldRoutes customer #.
- A row graded for one kind has no score for the other. The monthly averages count only rows that have that score. Before this, a missing score was read as 0 and dragged the average down. **This can change an existing average:** an earlier audit where no accuracy line was graded (it showed "Acc 0%", for example an unbooked call) used to count as a 0 and now does not count, so that rep's accuracy average for the month goes up. Not checked against the saved rows; flagged to Isaac. Scores already written into a scorecard's metric by "Apply to metrics" are not touched.
- The full scorecard has "+ Audit a call" and "+ Accuracy check", and its heading counts each ("Call Audits · 3 of 5 · Accuracy · 2 of 5").
- Earlier audits that were graded for both still count in both.

## The scorecard pop-up is one table (Dec 3)

Per Isaac ("a simpler way… cleaner"). The pop-up was a tinted score box, a metrics list, a separate attendance calculator, an audits list with an "Apply to metrics" box, notes and a footer. Now:

- The score and its band on one line.
- One table: a row per metric with what it is based on (Plaibook / RevHawk detail, "3 of 5 calls audited", the attendance counts), the number, its weight and the points it adds, then the total.
- Attendance counts (working days, tardies, call-outs, left early) open under the Attendance row with "Edit counts".
- "Apply to metrics" is gone: the audits' average is already used whenever the box is blank. A typed score still overrides it and the row says so.
- Call audits list, coaching notes and the footer buttons are unchanged.

No scoring changed. Numbers save when a box is left (on change), not on every keystroke.

## The scorecard is read-only; everything is entered in the review (Dec 3)

Isaac asked whether edits should be allowed on the scorecard, where audits should be viewed, and said coaching notes should come over from the review's tabs. Built as:

- **No inputs on the scorecard.** The table shows each metric's number, what it is based on, weight and points. Attendance counts open under their row, read-only.
- **One button**, "Edit in the review" (or "Start the review" when none is logged), closes the scorecard and opens the review's steps for that month. If a review is already logged for the month it opens THAT review for editing; it does not start a second one.
- **Call audits and accuracy checks are viewed and added only on their review steps.** The scorecard shows the counts ("3 of 5 calls audited", compliance flags) in the table.
- **Coaching notes come from the review:** focus areas, the per-metric overviews, wins and action items, read-only. Notes typed on a scorecard before this stay visible under their own heading; nothing was deleted.
- Working days can be typed on the review's Attendance step (it was only on the scorecard before).
- Finalize & Lock, Reviewed with agent, Clear Scorecard and Done stay on the scorecard.

## Loyalty "on it" presence: one key per browser tab, re-sent every 20 seconds (Dec 3)

Isaac had a customer open on the Loyalty tab and Jackson Brooks's board did not show it. Cause not confirmed from here. Two weaknesses fixed: (1) the presence key was the user id, so anyone signed in as, or viewing as, the same user was skipped as "me"; it is now one key per open tab. (2) the open card was announced once; it is now re-sent every 20 seconds while it stays open, so a dropped connection cannot leave other boards stale. Still a public Realtime channel (`renewal_claims`); if the project's Realtime ever stops allowing public channels it needs a private topic and a policy.

## Loyalty cards: follow-ups can be assigned, the outcomes replace "Log the call", tenure on the card (Dec 3)

- **Assign a follow-up.** Setting "Needs follow up" now takes a day, a time and who makes the call: the rep logging it by default, any rep assigned to the branch (or the whole Loyalty pool when the branch has nobody assigned), or "Anyone on the branch". On a card already in Needs Follow Up, "Follow-up assigned to" hands it to someone else without logging a call. The card shows the name; in the column a rep's own follow-ups sort ahead of other people's (due ones still first). A missed follow-up that re-books stays with the same person.
- Stored in the result text like the time and the misses (`Callback 2026-12-05 14:30 · to:<profile id>`). No table change. Assigning is not a restriction: anyone on the branch can still open and work the card.
- **"Log the call" and the Stage menu are gone from the open card** (Isaac asked whether both were needed). The four outcomes (No answer, Needs follow up, Renewed, Not interested) show as soon as a card is opened; picking one and saving is the stage move and counts the attempt, with the same rules as before (5th no answer, missed follow-ups, 14-day renewed check). "Back to Eligible" replaces the menu's undo. Dragging a card still moves it by hand.
- **Tenure on the cards** (Renewals and Customer Health): "Tenure: 18mo", whole months from the earliest plan the customer still has (its initial service, or sold date when it has none) to today. Cancelled plans do not count, so a customer who left and came back shows this stay; with no active plan on file it falls back to the earliest plan. (Isaac left the choice to Claude.) Follow-up assignment stays a label, not a lock, so a follow-up does not stall when its rep is out (also left to Claude).

## "Reviewed with rep" is a column on the Scorecards table (Dec 3)

Per Isaac: the "Reviewed with agent" button left the scorecard's footer. The board has a "Reviewed with rep" column with a tick box per rep. Ticking stamps the date of that month's review meeting when one is logged (today otherwise) and who ticked it, and shows as a checked date; clicking the date clears it. Same stored stamp as before. The scorecard shows it read-only.

## Scorecards table and review: reviewed per meeting, focus areas, one plan box (Dec 3)

- **"Reviewed with agent" is per meeting.** They meet twice a month, so the single column is gone. In the Review and Coaching columns a logged meeting shows a tick box and its date; ticking stamps "reviewed with agent" for that meeting (the meeting's date, who ticked). Stored on the month's scorecard: the review's stamp as before (`reviewed.on / by`), the coaching session's beside it (`reviewed.coaching`).
- **Open items column → Focus areas.** The table shows the focus areas the lead picked on the review's Overview step (first two, "+n" for more).
- **Focus areas and action items are one box** in the review's Overview step and the coaching form: each focus area is a heading with its action items under it. An action item remembers its focus area (`focus` on the item) and keeps it when it carries to the next meeting. Items with no focus area (older ones, or added loose) sit under "Other action items". The meeting still saves `focus` and `action_items`; no table change.
- "The story so far" is gone from the 1:1 pop-up.

## Each meeting is logged with its meeting date and a reviewed mark (Dec 3)

Per Isaac: the review and the coaching session each need a meeting date and a "reviewed" logged. Beside Log meeting (the last step of the review, the foot of the coaching form) there is a Meeting date (defaults to today, can be set to the day it happened — this reverses the earlier removal of the date box) and a "Reviewed with agent" box, ticked by default. Logging with it ticked stamps reviewed-with-agent for that meeting, with the meeting date, on the month's scorecard — the same stamp the tick on the Scorecards table sets, so the table shows the box ticked and the date as soon as the meeting is logged.

## 2026-12-03 — Scorecards: annual review, meeting dates on the table, a closed call counts for Accuracy

Per Isaac, Dec 3.

- **Annual performance review.** Scorecards has a Monthly | Annual switch. Annual shows, per rep, the twelve monthly
  scores, the year (the plain average of the months that have a saved score; a month with no scorecard is left out,
  not counted as 0) and the annual review meeting. The review is a `scorecard_meetings` row with kind `annual` and
  period `YYYY` (no table change): meeting date, attended by, strengths, areas to grow, goals for next year, notes,
  and the annual score at the time in `score_snapshot`. Months that are not finalized are drawn dashed and the review
  warns that the score can still move.
- **No raise rule is in the app.** Isaac said annual raises will be based on this meeting; no formula tying a score to
  a raise was given, so none was written, and no raise amount or recommendation is stored (a rep can read their own
  meeting rows). Open: the rule, and where the raise decision is recorded.
- **Meeting dates moved to the table.** "The TLs will do the reviews and not necessarily meet with them right after."
  The review / coaching form no longer asks for a meeting date or a Reviewed with agent tick. Each of the two columns
  on the table now has the write-up (+ Log, then Written) and a date box for the day the lead met with the rep. A date
  there is the "reviewed with agent" stamp (`reviewed.on` / `reviewed.coaching.on` on the month's scorecard, as
  before). Counts ("x of y logged", past due, the streak dots) still go by the write-up, not the meeting date. Open:
  whether they should go by the meeting date instead.
- **Focus areas are picked, not typed.** The "Type one" box is gone; anything else goes in Anything else.
- **A closed call can be the accuracy check too.** The call audit sheet has a box, "This call closed: also use it for
  Accuracy". Ticked, the four accuracy lines are graded on the same sheet and the one saved row carries both scores,
  so it fills a row in both lists of five. It needs the FieldRoutes customer #. Unticking clears the accuracy grades
  on that row. No scoring rule changed.

## 2026-12-03 — A 1:1 is done when it is written up and has its meeting date; annual view ranked

Per Isaac, Dec 3: "scorecards are done once the review is complete and the meeting date is complete."

- From December 2026 on, a review or coaching session counts as done ("x of y done", past due, the streak dots, the
  Reviews / Coaching counts) only when it is written up AND its meeting date is filled in on the table. Written but
  not met stays due, then late. Months before December 2026 had no meeting-date box and still go by the write-up, so
  no past month changes.
- The board loads the reviewed stamps for the six months the streak shows (`scorecard_cards.reviewed`).
- Annual view: reps are ranked within their department by the year score, top first; equal scores share a rank, a rep
  with no score has no rank. Dollar amounts are to be assigned later by Isaac; none are in the app.
- A stray "null" on the annual review pop-up is gone.

## 2026-12-03 — Annual review: each scorecard section averaged for the year, one talking point each

Per Isaac, Dec 3: "take the averages of all their scores and use each section as a talking point."

- The annual review lists each scorecard section (Close % or Save %, Call Audits, Accuracy, Attendance) with its
  average for the year, the twelve monthly values and a notes box. Notes are saved in the review's `notes` under the
  section's name.
- Each save of a monthly scorecard now also stores that month's section scores and the close / save rate behind them
  (`scorecard_cards.data.breakdown` / `.rates`, no table change), so a past month is read back as it was saved and is
  not re-derived from live Plaibook or RevHawk numbers.
- A month saved before this has no stored breakdown. It is rebuilt only from what was saved: the typed number, the
  attendance counts, and that month's audited calls. A section with nothing saved for a month is left out of its
  average, never counted as 0. For those older months the section averages may therefore not add up exactly to the
  month's saved final score.
- No monthly score, weight or scoring rule changed.

## 2026-12-03 — Renewals card: full name, tenure visible

Per Isaac: the term-end text was cutting the customer's name off and tenure could not be seen (it sat at the end of
a line that was being cut). The name now has the top line with the chips and wraps instead of cutting. The line under
it reads "#id · Office · Tenure: 18mo" on the left and the term end on the right. Tenure is unchanged: months since
the initial service date of the earliest plan the customer still has (earliest plan of any kind if none is active).

## 2026-12-03 — Renewals card: customer # top right, ACV bottom right

Per Isaac. The customer # moved from the second line to the top right of the card; the plan's annual value moved from
the service line to the bottom right, beside the phone number, labelled ACV. Same number as before (the plan's ARV),
only its place and label changed.

## 2026-12-03 — Renewals: Eligible ordered by term end, newest first

Per Isaac: "reach out to the customers that are the newest first and then roll into the older ones."

- Eligible order is now: follow-ups that are due; then customers whose term has not ended yet (they enter the board two
  months before the end), soonest end first; then customers past their term, most recently ended first.
- The earlier grouping (first contract ending, just out of contract, later contract ending, long-term) and the
  "no autopay first" tiebreak are no longer applied. Found while answering this: "first contract" was read as a
  customer life of 14 months or less, so an 18- or 24-month customer still inside their term ranked below customers
  already past theirs.
- Who is on the board did not change: contract plans from two months before the term ends onward, minus renewed
  customers and anyone 31+ days past due. The cool-down for cards tried in the last two days and the later-follow-up
  lane are unchanged.

## 2026-12-03 — Renewals: Eligible runs newest onto the board first

Per Isaac: "i want the newest meaning entered 2 month window. We want to proactively call people before we have jumps
in attrition." This replaces the order in the entry above for the not-yet-ended group.

- Eligible order: follow-ups that are due; then one line by term end, starting with the customer who just entered the
  two-month window (about two months of term left), through those closer to their end, then those already past it,
  most recently ended first. Oldest month-to-month customers are last.
- Who is on the board is unchanged (contract plans from two months before the term ends). Open: Isaac wants this based
  on the Customer Lifetime chart on the Retention tab; whether the two-month lead is the right one against that chart
  has not been checked against the numbers yet.

## 2026-12-04 — Inside Sales call audit lines are Isaac's

Isaac gave the lines for each step of the call; they replace the Dec 3 draft word for word:

- Introduction: gave their name and said they were with RIDD Pest Control; got the customer's name and was friendly
  and attentive from the beginning of the call.
- Investigation: asked for their address (zip code as a backup); identified their pest concerns.
- Agenda: asked for their time frame on getting serviced and confirmed with a soft close to commit to scheduling.
- Service: tied coverage to the customer's needs; coached the customer through features of the service and kept the
  customer engaged; transitioned into Pricing by confirming the service was what the customer was looking for.
- Pricing: stated the original price first, the monthly price, then the discount on the initial; offered a multi-year
  agreement before lowering to 12 months; asked for the sale with a hard close.
- Objection Handling (if necessary): gave at least 1 rebuttal for any objection.
- Compliance & Terms: stayed within pricing limits; reviewed pricing, contract length and cancellation fee clearly
  with no over-promises or commitments.

Weights are unchanged and still a draft (5/20/5/20/15/20/15): Isaac has not set them. Objection Handling is graded
N/A when there was no objection, which takes its 20% out of that call's score instead of counting against it.

Old audits: a line that means the same keeps its saved grade. Lines no longer asked are not shown. The score saved
with an old audit does not change on its own; if someone opens an old audit and saves it again, it is re-scored on
these lines.

## 2026-12-04 — Call audits: follow-up line under Objection Handling

Per Isaac, a second line under Objection Handling (If Necessary): "If there was no clear yes/no, did the rep commit to
a follow up?" Graded N/A when the call ended in a clear yes or no. Weights unchanged.

## 2026-12-04 — Loyalty call audit lines are Isaac's

Isaac gave the Loyalty script pieces; they replace the old sheet (Reason Discovery, Value Rebuild, Save Attempt,
Compliance) word for word:

- Introduction: introduced themselves with their name with RIDD Pest Control; asked who they are speaking with and
  addressed them by name.
- Investigation: listened & probed WHY they want to cancel and confirmed the real reason and not just a smokescreen
  cancel reason.
- Empathize: acknowledged the concern before pitching.
- Resolve: did the agent provide the proper resolutions? I.e., if the customer was dealing with financial issues, were
  credits used?
- Quality Assurance: no passive aggressive tone was used on the phone call; no false promises were made.

**Weights are a draft, not Isaac's: 5 / 25 / 15 / 40 / 15.** He gave the lines only. The old weights were 25/30/30/15.
A No on a Quality Assurance line flags the call, as Compliance did.

Old audits: the probe, acknowledge and no-false-promises lines keep their saved grades. The value-rebuild and
save-attempt lines and "followed the cancel / save process" are no longer shown. A saved score does not change unless
the audit is opened and saved again. Loyalty's accuracy lines are unchanged.

## 2026-12-04 — Loyalty accuracy lines are Isaac's

Loyalty's Accuracy check is now two lines, per Isaac: "Field Routes Account matches what was agreed upon on the
loyalty call" and "Revhawk Note reflects the call accurately". They replace cancellation reason coded / account notes
logged / save-back processed. The note line keeps the old notes grade; the other two old lines are no longer shown. A
saved accuracy score does not change unless the check is opened and saved again.

## 2026-12-04 — Scorecards table: TL line under the department name removed

Per Isaac. The "TL: name · n reps" line under each department header is gone. A department with no team lead assigned still says so.

## 2026-12-04 — Scorecards: reps who went inactive keep the months they were scored

Isaac: "some reps get performance reviews and coaching done but then they go inactive. how do we handle the scorecards
done for the reps in the months where they WERE active?" Nothing was ever deleted, but an inactive rep was dropped
from the roster, so their past months could not be seen.

- Monthly: a rep who is now inactive is listed at the foot of their department, marked Inactive, in any month where
  they have something saved (a scorecard, an audited call or a written 1:1). Their saved work opens as before. They
  are left out of every count (done, past due, the streak), an unwritten meeting shows a dash and not Missed, and a
  month with nothing saved for them does not list them.
- Annual: inactive reps with at least one scored month in the year are in their own "No longer active" block, not
  ranked.
- Not covered: a rep who is still active but moved to a role that has no scorecard (for example Inside Sales to door
  sales). Their old months are still saved but not shown. Open for Isaac.

## 2026-12-04 — Renewals: No Contact column removed; a no-answer stays in Eligible

Isaac: "My fear is once customers move to no contact, theyll just not get called again." Reverses the Nov 11 column.

- No answer adds a call attempt and the card stays in Eligible: bottom of the list for 2 days (the wait that was
  already there), then back in its place in the order so it is called again. The 5th no answer still moves the
  customer to Not Interested (back to Eligible after 12 months), as before.
- Cards that were sitting in No Contact are read as Eligible. Nothing stored was changed or migrated: the saved word
  is still "No Contact", so the column can be brought back by reading it again.
- The open card shows "Call attempts n of 5" with a minus and a plus to correct the count. A real call is still
  logged with No answer.
- A follow-up missed three times goes back into Eligible, where it used to go to No Contact.

## 2026-12-04 — Scorecards: an inactive rep shows until the month they were marked inactive

Isaac: "just stop displaying them from the current month they were marked as inactive."

- The app did not know WHEN someone went inactive. `db/migrations/20261204_profiles_inactive_at.sql` (code-owner
  path, Isaac to review and run) adds `profiles.inactive_at`, a trigger that stamps today's date when a user is
  deactivated and clears it on re-activation, and the column on the `profiles_roster` view for team leads.
- With a date on file: every month before the inactive month, the rep is on the Scorecards table like any other rep
  and is counted (they were active then), tagged Inactive. From the inactive month on they are not listed. One
  exception kept from the entry above: if something was already saved for them in that month (a scorecard, an audit
  or a written 1:1) they are listed at the foot, uncounted, so saved work is never hidden.
- With no date on file (everyone marked inactive before the migration runs): unchanged from the entry above, shown
  only in months where they have saved work. No date is guessed; one can be set by hand in Supabase.
- Annual view unchanged: inactive reps with scored months are in "No longer active", not ranked.

## 2026-12-04 — Renewals: Hard to Reach stage at 3 call attempts

Isaac: "as soon as a customer reaches like 3 contact attempts, we still add a new stage for like a dont bother too
much type stage. but i like the cadence of once a call happens it moves down ... and after 2 days we put them back."

- Attempts 1 and 2: unchanged from the entry above. The card stays in Eligible, bottom for 2 days, then back up.
- At 3 call attempts (`RENEWAL_HARD_AT`) with no follow-up booked, the card sits in a new Hard to Reach column
  instead of going back into Eligible. It can still be called from there: oldest attempt on top. The 5th no answer
  moves it to Not Interested, as before.
- The stage is read from the attempt count, so nothing new is stored. Taking an attempt off with the minus button
  puts a card back in Eligible. The name "Hard to Reach" is Claude's; Isaac did not name the stage.
- "Attempts" is the card's existing count, which goes up on every logged outcome, not only on no-answers.

## 2026-12-04 — Renewed cards: chip shows the rep only

Per Isaac, the chip on a confirmed Renewed card reads "✓ Drew" instead of "✓ FieldRoutes · Drew" ("✓ Confirmed" when no rep is on the row). The hover still says it is confirmed in FieldRoutes.

## 2026-12-04 — Renewals: Hard to Reach resets after 6 months

Per Isaac: "lets have it reset after 6 months if they are still active." A Hard to Reach card whose last try is six
months old (183 days) goes back to Eligible as a fresh card with its attempts at 0, the same way Not Interested does
after 12 months. The card says "Was hard to reach · last tried <date> · back after 6 months". The stored row is not
rewritten; the next logged call overwrites it.

"Still active" is not a separate check: the board is rebuilt from the synced subscriptions every time it opens, and a
card exists only while the customer has a plan that is active (status Active, no cancel date), recurring with ARR,
not one-time, not Sentricon, has a contract length, is within two months of its term end or past it, has never
renewed before, and is under 31 days past due. A customer who stops meeting any of these drops off every stage,
including Hard to Reach, Needs Follow Up and Not Interested.

## 2026-12-04 — Renewals: attempts minus / plus removed

Per Isaac: every outcome already logs the attempt, so the manual -1 / +1 on the open card is gone. The card still shows "Call attempts n of 5", read only. With no minus, a card leaves Hard to Reach only by an outcome (follow-up, renewed, not interested), the 5th no answer, or the 6-month reset.

## 2026-12-04 — Renewals: Hard to Reach returns after 3 months, not 6

Per Isaac: a Hard to Reach card stays there until 3 months (91 days) have passed since its last try, then goes back to Eligible with a clean attempt count. Replaces the 6 months set earlier the same day. Nothing else about the stage changed: it can still be opened and called, and the 5th no answer still moves it to Not Interested.

## 2026-12-04 — Renewals card: outcome buttons two by two, "Follow Up"

Per Isaac: the "Needs follow up" button is renamed "Follow Up" and sits to the right of No answer; Renewed and Not interested are the row under them. The Needs Follow Up column keeps its name.

## 2026-12-04 — Tenure counts from the first initial service on any plan

Renewed cards showed "Tenure: 0mo": tenure was counted from the earliest plan the customer still holds, and a renewal is a new plan. It now counts from the customer's first initial service on any plan (the origin plan's date where a renewal chain records one), which is what Isaac asked for: "how long they have been with us since their initial service date". A customer who cancelled and later came back is counted from their first-ever service.

## 2026-12-04 — Renewals card: two-sided layout

Isaac picked option C from the card mockups ("i really like option c but just make sure you give the copy option on
the phone number too"). Left side: name with its chips, then "#id · Office · plan", the autopay / past-due line, the
phone number with its copy button, and the follow-up or cool-off line. Right side: a fixed panel with Term ends (or
Term ended, with how long ago; Renewed with the date on a renewed card), Tenure and ACV, each labelled. Same facts as
before, only their place changed. The open card (outcomes, attempts, notes) is unchanged.

## 2026-12-04 — Proactive Outreach cards cleaned up to match Renewals

Per Isaac ("a similar cleanup for the proactive outreach tab"). Looks only; no rule about who is on the list, the
order, or what an outcome does was changed.

- Two-sided card: left is the name with its chips, "#id · plans", the reason line (reservice in the first 2 months,
  no autopay, single service, high-churn ZIP, or the follow-up day and time) and the phone with its copy button;
  right is a panel with Tenure, Services (completed services on file) and ACV.
- The open card shows the outcomes straight away, two across (the "Disposition" button is gone), then the attempt
  count and notes. "Callback" is renamed "Follow Up".
- The stage menu on each card is gone, as on Renewals; drag still moves a card. A card in a finished stage has
  "Back to To call". A card in Needs follow up can now have its outcome logged from the card (before, only To call
  and Contacting cards could).

## 2026-12-04 — Proactive Outreach: same stages and cadence as Renewals

Isaac approved four changes ("yeah all 4 are good").

1. **Contacting column removed.** A no-answer went there and nothing brought it back. It now stays in To call: one
   more call attempt, bottom of the list for 2 days, then back in priority order. At 3 attempts the card sits in a new
   Hard to Reach column until 3 months after its last try, then returns to To call with a clean count. The 5th no
   answer is still Unreachable, off for good (shown in Hard to Reach, marked, with no outcomes to log).
2. **Follow-ups can be assigned**, as on Renewals: who makes the call is picked with the day and time (default: the
   rep logging it), can be changed on the card, shows on the card, and a rep's own follow-ups sort first. Stored in
   the result text ("· to:<profile id>"), no table change.
3. **One Checked in column** replaces No concerns / Resolved concerns / Transferred to Loyalty; the outcome is a chip
   on the card. Six columns became four: To call, Needs follow up, Hard to Reach, Checked in.
4. **Cooling-off line** on a card tried in the last 2 days: "tried 3 h ago · back up in 2 d".

Nothing stored was changed or migrated: stages are read from the saved result and attempt count, and a no-answer is
still saved under the word "Contacting". Each outcome now also stamps `last_attempt_at`, which the 2-day wait and
the 3-month reset read (older rows fall back to the row's last change). Who is on the list is unchanged. Cards that
were in Contacting move to To call, or to Hard to Reach if they already have 3 or more attempts.

## 2026-12-04 — Proactive Outreach: description under the header removed

Per Isaac. The paragraph under the "Proactive Outreach" header is gone; the rules it described are unchanged.

## 2026-12-04 — Loyalty cards: customer address with a Google Maps link

Isaac asked for customers' FieldRoutes addresses on the Renewals and Proactive Outreach cards, opening in Google Maps
(option 1 of two: a link, not an embedded map, so no Google key).

- **Where it shows:** only on an OPEN card, one line above the outcomes: "📍 street, city, ST zip ↗". Clicking opens
  that address in Google Maps in a new tab. The closed card is untouched. No street on file, or the lookup not
  available: the line is not there and takes no room.
- **Where it comes from:** a new server endpoint, `POST /api/crm/customer-address` (code-owner path; needs Isaac's
  review and a Cloud Run deploy). It reads the service address (never the billing address) for ONE customer from the
  FieldRoutes mirror in BigQuery. The app asks only when a card is opened, keeps the answer for the session, and
  stores nothing: there is no address table in Supabase and no bulk pull.
- **Who can see it:** any signed-in, non-disabled user can call the endpoint, the same rule as the customer-notes
  endpoint. In the app it is only reachable from the Loyalty tab's cards.
- Until the server is deployed the cards simply show no address (the app stops asking after the first 404).

## 2026-12-04 — Renewed cards: the FieldRoutes seller instead of "CRM"

Per Isaac. A renewal that is in FieldRoutes but was never marked Renewed on the board used to show a "CRM" chip. It now shows the first name of the rep on the Renewal-source subscription (its Sold By in FieldRoutes); the hover gives the full name and says it was not logged on the board. "CRM" remains only when FieldRoutes names no seller. A renewal a rep did log still shows the rep who logged it.

## 2026-12-04 — Loyalty cards: address on the card itself, phone at the bottom

Per Isaac: "move the phone number with copy link down to bottom of card and then put address with the hyper link to
google maps under the id office and sub row". Replaces the open-card-only address from the entry above.

- Both boards: the address line ("📍 street, city, ST zip", a link that opens Google Maps in a new tab) sits under
  the "#id · office · plan" line on every card, open or closed. The phone number with its copy button is the last
  thing on the left side of the card.
- Because every card on screen now needs its address, the endpoint takes a list: `POST /api/crm/customer-address`
  with `{ customer_ids: [...] }`, up to 300 per request, returning `{ addresses: { id: {...} | null } }`. The app
  asks only for the cards it has drawn, in batches, fills each line in place, keeps answers for the session and
  stores nothing. Still code-owner path: needs Isaac's review and a Cloud Run deploy; until then no address shows.
- A card with no street on file shows no address line.

## 2026-12-04 — Audit a Call: call type pick list, phone # as the identifier, call reason

Per Isaac.

- **Call type** is a pick list on the Inside Sales sheet: New Customer, Existing Customer Upsell, Renewal. "An upsell
  has different processes then a new sale. A renewal has different processes too", so the sheet is built to show a
  different script per type (`callByType` on the department's rubric; `callAuditSections`). **No upsell or renewal
  script has been given yet, so all three types are graded on the New Customer script for now.** Loyalty's call type
  stays a free-text box (these three types are Inside Sales calls).
- **FieldRoutes customer # box removed.** The customer's phone # is the identifier, on both departments' sheets and in
  the Call Audits / Accuracy lists (column "Phone #"). A customer # saved on an older audit is kept on the row and
  shown where there is no phone. An accuracy check now needs the phone # where it needed the customer #.
- **Call reason** box added ("pest, rodent, german roach, etc."). Saved inside the audit's grades under `_reason`, so
  no table change; scoring reads only the script's own lines.
- An older audit whose call type was typed by hand keeps its text as an extra choice in the list.

## 2026-12-04 — Audit a Call: "Customer Identifier" box

Per Isaac, the phone box is now "Customer Identifier (Phone #, Customer ID, Plaibook URL, etc.)": one free box for however the lead found the customer. It takes the full width; call type and call reason share the row under it. The scorecard lists show it in a "Customer" column (a link is shown without its https://).

## 2026-12-04 — December's coaching meeting is the annual performance review; Annual switch removed

Isaac: "the coaching meeting in december and december only is the annual performance review ... just get rid of the
annual toggle and lets just make that coaching meeting in december and december only the annual performance review."

- The Monthly | Annual switch is gone. In a December, the Coaching column is headed "Annual review" and its button
  opens the annual performance review (the year score, the twelve months, each section's average with a talking
  point, strengths, areas to grow, goals) in place of the coaching form. Every other month is unchanged.
- December's coaching slot counts as done when the annual review is written AND the meeting date is filled in on the
  table, the same rule as every other meeting. The annual review no longer has its own meeting-date field.
- A coaching write-up already saved for a December is kept in the rep's 1:1 history, but it no longer fills that
  slot; the annual review does.
- The year table (twelve months, year score, rank within the department, "No longer active" block) shows under the
  board when December is the selected month, so the ranking Isaac asked for on Dec 3 is still reachable. Open: Isaac
  only asked for the switch to go; say if this table should go too.

## 2026-12-04 — Scorecards table: "Done", and a finished meeting opens the scorecard

Per Isaac. The pill on a written-up review or coaching session reads "Done" (was "Written"). Clicking it opens the rep's scorecard for that month, with everything on it, where it used to open the 1:1 history pop-up. The history pop-up is still reachable from the "1:1 history" button on the scorecard. December's annual review pill opens the annual review. The count ("x of y done") still also needs the meeting date.

## 2026-12-04 — Scorecard pop-up: no "Intervene" label for the rep

Per Isaac. A rep viewing their own scorecard no longer sees the "Intervene" label, beside the total or under a metric. Team leads and admins still see it. The score and its colour are unchanged, and "Strong" and "Watch" still show to everyone.

## 2026-12-04 — Review, close / save rate step: zone chip removed, current zone filled in

Per Isaac. The zone chip to the right of the rate is gone. In the row of zones under it, the zone the rep falls in is filled solid with white text and the other three are faded; before it was a thin outline that was cut off on two sides. No rate, zone or score rule changed.

## 2026-12-04 — Audit a Call: no score shown until a line is graded

Per Isaac. The "Call" label with a dash at the top right of an empty sheet is gone. The score (and its label) appears once at least one line is graded. Same for Accuracy, which now also shows on a call sheet when "also use it for Accuracy" is ticked and an accuracy line is graded.

## 2026-12-04 — Review, Call Audits step: no sideways slider on the step chips

Per Isaac. The chip reads "Objection Handling 20%" (the "(If Necessary)" stays on the Audit a Call sheet, where it tells the lead the section can be N/A). The chip rows no longer scroll sideways: they stay on one row when they fit and wrap to a second line when they do not.

## 2026-12-04 — Review, Attendance step: deductions beside each line; days worked covers time off and overtime

Per Isaac.

- The row of deduction boxes is gone. Each line now shows what one costs right of its name, beside the count
  ("−3.7 each"), and once there is a count, what it took off this month ("−7.4 this month").
- Isaac asked how days taken off and overtime days are accounted for. No new rule was written: the box that was
  "Working days this month" already let the lead type the month's real day count, and it is now labelled "Days worked
  this month" with the calendar's count (Mon–Sat) beside it, "lower it for days taken off, raise it for extra days
  worked", and a "Back to <calendar>" link when it has been changed.
- What the day count does, unchanged: a tardy costs one day's share of the month (100 ÷ days worked), so 27 days is
  −3.7 each and 25 days is −4.0 each. Same-day call-outs (−10) and left / late over an hour (−5) are flat and do not
  use it. Days off themselves are not a deduction.

## 2026-12-04 — Review: last month on the Overview step, one notes box, save goes to the scorecard

Per Isaac.

- **Last month's scores on the Overview step**, under "How the score adds up": each section's score last month with
  an arrow and the change against this month, plus the total. Read from what was saved for that month (the section
  breakdown saved with the card since Dec 3; for an older month, the typed number, the attendance counts and that
  month's audited calls). A section with nothing saved says "no score"; no month saved says so.
- **Action items list removed from the review.** Action items, advice and notes go in the one "Anything else" box
  (hint: "Action items, advice, notes, etc."). The focus-area pick stays as a row of chips, because the Scorecards
  table's Focus areas column and the coaching session read it. Action items saved on earlier reviews are kept.
- **"Full scorecard (audits, notes)" link removed.** Save review sits in its place, bottom right, on every step.
  Saving a review closes the form and opens that month's scorecard for a last look, where the lead uses Finalize &
  Lock. Saving coaching notes is unchanged.

## 2026-12-04 — Close / save rate zones apply from November 2026, not December

Isaac: "pere is looking at the november close rate and it looks like its still tracking the old way. December looks
correct." On Dec 3 the zone rule was started at December so that no past score would move. The leads are reviewing
November now and expect it scored the new way, so the start moved back one month (`SCORECARD_RATE_FROM = '2026-11'`).

**This re-scores November.** For every November scorecard, Close % (Inside Sales) and Save % (Loyalty) are now read
as a rate and scored by the zones (60%+ = 100, 50% = 90, 40% = 75) where before the number itself was the score.
Inside Sales uses Plaibook's November rate when it has one (a manual override beats it); otherwise the number the
lead typed is the rate. A rate under 60% scores higher than before (21.9% was 21.9, is 41.1; 50% was 50, is 90), so
November totals go up. This includes any November scorecard already finalized. October and earlier are untouched.

Two limits: Plaibook's November number is only available to the app while November is "last month" (through
December); a card opened in the review during December keeps it. And the saved total used by the year table updates
when a November card is next saved, so a November card nobody opens shows its old total there until then.

## 2026-12-04 — Review Overview: totals at the right of both score rows

Per Isaac. "How the score adds up" now ends with the month's total, right-justified. Last month's total moved to the same spot on its row (with its change arrow), so the two totals line up.

## 2026-12-04 — Review Overview: Focus Area Specifics and Rep Goals

Per Isaac. "Anything else" is renamed "Focus Area Specifics", hint "Contract Values, Multi Year Percentages, Quality Assurance, Tonality, etc." It is the same saved note as before, so earlier text shows there. A new "Rep Goals" box sits under it for specific goals; it is saved in the review's notes under a "Rep Goals:" heading (no table change) and shows on the scorecard with the rest of the review notes.

## 2026-12-04 — 1:1 pop-up: past meetings show the month's scores in place of Edit / Delete

Per Isaac. Each past meeting in the list now shows, on the right of its header, a box per scorecard metric with that
month's score (Close % or Save %, Call Audits, Accuracy, Attendance) and the Total (with the change against the
review before it). Edit and Delete are gone from the card: a lead opens a past meeting by clicking its card, and
Delete is a link beside Cancel on the form it opens. Scores come from the month's scorecard as loaded, or for a month
that is not loaded, from what was saved for it; a metric with nothing saved shows a dash.

## 2026-12-04 — Coaching session form: the review, read-only, and one touch-base box

Isaac: the coaching session is "just a touching base on those things so most of this pop up box should just pull over
from the review card".

- The top of the form is the performance review, read-only: the month's score per metric and the total, the focus
  areas, Focus Area Specifics, Rep Goals, each metric's overview note, the wins, and any action items an older review
  carries.
- Below it is one box, "Touch-base notes", then Save. "Wins since last time" and the focus-area / action-item list
  are gone from the coaching form. What an earlier coaching session saved in them is kept in its row and still shows
  in the meeting history; nothing was deleted.
- "What we worked on" is the same saved field as Touch-base notes, so earlier coaching notes open in it.

## 2026-12-04 — A month's review scores the month before; the annual score is January through November

Isaac confirmed both: "the reviews in the current month are from the prior month", and for annual reviews "It will
really be January through November since December is the month we will do the APRs".

**Reviews.** The month on the Scorecards table is the month the meetings are held in.
- From December 2026 on, that month's review (due the 10th) scores the month BEFORE. "+ Log" in December's Review
  column opens the review on November's numbers; the column is headed "Review of Nov", the Score column "Nov score",
  and a rep's row or a Done pill opens November's scorecard. The coaching session (due the 25th) follows up on that
  review. The "+ Performance review" button in the 1:1 pop-up does the same.
- Nothing about what is stored changed: a review row's `period` was always the month it scores. Only which table
  month it counts for changed (`reviewBoardMonth`): reviews of October 2026 and earlier stay in the month they
  scored; a review of November written in December or later is December's review; one written during November is
  November's.
- **Needs a look by the leads:** a review saved this week against DECEMBER's numbers (the form opened on December
  before this change) is a review of December, so it now belongs to January 2027 and December's Review cell is open
  again for that rep. Open it from January and delete it, or leave it and redo December's review on November.
- The table loads two months of scorecards now (the month shown and the one its review scores).

**Annual.** The year score, the section averages, the year table and the annual review use January through November
(11 months). December is not part of the year. Halves read Jan–Jun and Jul–Nov.

## 2026-12-04 — Annual review: facts row and "not finalized" warning removed

Per Isaac ("we dont need those"). Under the month strip, the row of facts (Built on, Finalized, Jan–Jun, Jul–Nov, Best month, Lowest month, 1:1s written up) and the amber "month is not finalized" box are gone. A month that is not finalized is still drawn with a dashed border in the strip.

## 2026-12-04 — Scorecards table: tick only, date boxes aligned, Rep goals column

Per Isaac. A written-up meeting shows a tick alone (no "Done"). The mark before each date box sits in a fixed-width slot, so the date boxes line up down the Review and Coaching columns whether the mark is a tick, "+ Log", "12d late" or "Missed". A Rep goals column sits between Focus areas and the score: the Rep Goals text from that month's review, two lines at most, the whole text on hover.

## 2026-12-04 — Scorecards: Meetings | Month over month switch

Isaac liked the month-by-month score tables and asked for a switch at the top that swaps the log tables for them,
instead of stacking them under December's board.

- A two-way switch sits with the department and month pickers: **Meetings** (the log tables: review, coaching, focus
  areas, rep goals, score) and **Month over month** (per rep: January through November scores, the year score, rank
  within the department, and the annual review). One shows at a time; the year is the year of the month picked.
- The year table no longer appears under December's board.
- This is not the Monthly | Annual switch coming back with its old meaning: the annual review itself is still logged
  from December's coaching column. The Month over month table also still opens it from a rep's row.

## 2026-12-04 — Scorecards switch reads Meetings | Scores

Per Isaac, "Month over month" is renamed "Scores". Same view.

## 2026-12-04 — Attendance: days worked defaults to the rep's days on the Calendar

Isaac: "fill in by default what we have on the calendar to show the amount of days worked ... so the TL's dont have
to go look for it".

- "Days worked this month" on the review's Attendance step now starts at the number of days the rep has a shift on
  the app's Calendar that month (one per calendar day; a company holiday counts only when the shift is marked to work
  it). The lead can still change it, and "Back to n" returns to the Calendar's number. When the Calendar has nothing
  for that rep and month, it falls back to the Mon-Sat count as before, and the box says which one it is using.
- Applies from November 2026 (`SCORECARD_CAL_DAYS_FROM`); October and earlier keep the Mon-Sat count they were scored
  with.
- **Effect on scores:** the day count only sets what a tardy costs (100 ÷ days). A rep scheduled 21 days pays 4.8 per
  tardy where the 25-day Mon-Sat count gave 4.0, so a November or December attendance score with tardies on it moves
  slightly, including on a card already finalized. A card where the lead typed the days is not touched.
- The Calendar holds scheduled days, not days actually worked: a day off that was never taken off the Calendar still
  counts until the lead lowers the number.

## 2026-12-04 — Attendance: a tardy is a flat −2

Isaac: "lets do -2 for a tardy". A tardy used to cost one day's share of the month (100 ÷ days worked: about −4 in a
full month, more for a rep scheduled fewer days). It is now a flat −2 for every rep, like same-day call-outs (−10)
and left / late over an hour (−5).

- Applies from November 2026 (`TARDY_FLAT_FROM`), the month under review. October and earlier keep the rule they were
  scored with. A November card with tardies on it scores higher than before, including one already finalized.
- The default templates carry the new rule, and a saved template still on the old default follows. A tardy rule an
  admin set by hand in Settings → Scorecards to anything else is left alone and applies to every month.
- "Days worked this month" (filled from the Calendar) stays on the Attendance step for the conversation. With all
  three deductions flat it no longer changes the score, and the step says so.

## 2026-12-04 — Scorecard pop-up: score top right, "1:1 history" button removed

Per Isaac. The month's score and its label moved to the top right of the scorecard pop-up, beside the close button, where the "1:1 history" button was. The button is gone; a rep's past meetings are still listed under the form when a review or coaching session is opened from the scorecard ("Edit in the review") or from the table ("+ Log"). A part-filled card still says how much of it is filled in.

## 2026-12-04 — Scorecards lock by themselves; the Finalize & Lock button is gone

Isaac: "just make it automatic but im fine if we can make post-edits".

- **No button.** A scorecard locks when the review's meeting date is entered on the Scorecards table (the scorecard
  that review scored, i.e. the month before). The lock is stamped with the date and who entered it.
- **Edits after the lock are allowed.** Anyone who can score the card (its team lead or an admin; it was admins only)
  sees "Unlock to edit" on a locked scorecard. It locks again when the pop-up is closed, as long as the meeting date
  is still on the table. Clearing the meeting date does not unlock a scorecard.
- A locked scorecard is still read-only until unlocked, and the calculated close / save rate is still not written
  over on a locked card.
- Saving a review now says the scorecard locks when the meeting date is entered.

## 2026-12-04 — Loyalty Audit a Call: call type pick list

Per Isaac, Loyalty's call type is a pick list: In Contract Call; Out of Contract Call (Includes Loyalty Renewal); Inbound Renewal Call (Includes Service Pro Upsell Renewal); Outbound Renewal Call; Current Customer Upsell. All five are graded on the Loyalty script for now; like Inside Sales, a type can be given its own script later. A call type typed by hand on an older audit stays as an extra choice.

## 2026-12-04 — Loyalty call types without the word "Call"

Per Isaac: In Contract; Out of Contract (Includes Loyalty Renewal); Inbound Renewal (Includes Service Pro Upsell Renewal); Outbound Renewal; Current Customer Upsell. An audit saved under one of the names with "Call" in it opens under the new name.

## 2026-12-04 — Loyalty Audit a Call: call reason hint

Per Isaac, the Call reason box on the Loyalty sheet hints "Renewal, Save, Upsell, etc." Inside Sales keeps "pest, rodent, german roach, etc."

## 2026-12-04 — Review, Save % step: overview hint

Per Isaac, the Overview box on the Save % step hints "Plaibook AI Overview", the same as Close %.

## 2026-12-04 — Proactive Outreach: "How this list is built", Hard to Reach at 2, voicemail tick

Per Isaac.

- **"How this list is built" button, top right.** Opens a sheet with who is put on the tab (first 12 months, at least
  one treatment after the initial, nothing past due, not in a renewal window, the branch picked), who gets called
  first, and what each outcome does.
- **The call order is a list of rules that can be rearranged** by a team lead or an admin (drag a rule, or its up /
  down arrows); everyone else reads it. Rules, in their starting order: reservice in the first 2 months, no autopay,
  single service, high-churn ZIP, newest customer first. They are applied top to bottom: the next rule only decides
  when two customers tie on the one above. Before this the middle three were added up as points (no autopay 2,
  single service 1, high-churn ZIP 1), so the starting order is close to the old one but not identical. The order is
  shared by everyone and saved as a worklog row, `b:_health_order` (no table change; the worklog rules migration
  limits `b:` rows to leads and admins once it is run).
- **Hard to Reach at 2 call attempts** on Proactive Outreach (`HEALTH_HARD_AT`); it was 3. Renewals stays at 3. Cards
  already at 2 attempts move to Hard to Reach.
- **Voicemail.** Picking No answer shows a highlighted "Left a voicemail" tick box. Ticked, "Voicemail left M/D" is
  added to the card's notes, where it shows on the card and in the export. It is not required to save.

## 2026-12-04 — Loyalty tab: Results boards; Resolved concerns take a FieldRoutes cancellation reason

Per Isaac ("lets do a results board and we can do that for loyalty too ... on resolved concerns lets map those to the
same cancellation reasons visible in field routes").

- **Results button** on Proactive Outreach and on Renewals. Each opens a sheet for a window (this month, last month,
  last 90 days, all time) and the branch on screen or all branches.
  - Proactive Outreach: customers called and call attempts, checked in, still with us (checked-in customers with an
    active plan today), not reached yet, follow-ups open; check-ins by outcome; resolved concerns by reason; by rep
    (called, checked in, voicemails).
  - Renewals: customers called and attempts, renewed (confirmed in FieldRoutes, and how many still awaiting), ARR
    renewed, not interested, win rate (renewed ÷ renewed + not interested), follow-ups open; by rep.
- **How it counts, and its limits (stated on the sheet):** the worklog holds each customer's latest state, not a
  history, so a customer is counted once, by their latest outcome, in the window they were last touched; "by rep" is
  whoever touched them last. There is **no called-versus-not-called comparison**: a customer has to still be here to
  be called, so the comparison would flatter the calls. A fair one needs a hold-out group. Renewals done in
  FieldRoutes and never logged on the board are not in the Renewals numbers.
- **Resolved concerns** now needs a reason before it saves. The list is the cancellation reasons present in the
  synced FieldRoutes subscriptions, most common first, so it follows FieldRoutes without a list kept in the app. It is
  saved in the outcome ("Resolved Concerns · <reason>"), shows on the card's chip, and is counted on the results board.
  Check-ins saved before this have no reason and count as "No reason picked".

## 2026-12-04 — Proactive Outreach: headline and heart removed

Per Isaac. The "Proactive Outreach" headline inside the tab is gone (the two buttons stay top right), and the heart is off the tab's label.

## 2026-12-04 — Loyalty sheets: line under the title removed

Per Isaac. "How this list is built" and the Results sheet no longer have a description line under their title.

## 2026-12-04 — New user role: Office Staff - Lifecycle Manager

Isaac: "a loyalty position we are calling lifecycle manager. I want to give them access to the retention tab under
reporting and then you can give them access to the sales tab too."

- **Role** `lifecycle_manager`, shown as "Office Staff - Lifecycle Manager" in Settings → Users, the "View the app
  as" menu and Settings → Permissions. It needs `db/migrations/20261204_lifecycle_manager_role.sql` (code-owner path,
  Isaac to review and run) before it can be given to anyone: the role list is an enum in the database.
- **What it opens by default:** the Sales tab (Office Staff world) and Reporting with ONLY the Retention tab. Nothing
  else: no Loyalty tab, Dashboard, Pay, Scorecards, Calendar, Competitions, Pricing or Settings. All of it can be
  switched on in Settings → Permissions.
- **Retention only** is a new permission, "Reporting · Retention only" (`rpt_retention`). The existing "Reporting
  tab" permission opens every read-only Reporting tab; this one shows the Reporting entry with just Retention, and any
  other Reporting tab asked for lands on Retention.
- **Sales tab reach** defaults to every sale: the role does not sell, so "own sales" would be an empty tab. Narrow it
  under Settings → Permissions → Reach if that is too wide.
- It is not a seller (no leaderboard row, no scorecard, no pay) and not an admin on the database.
- Not changed (code-owner paths, and not needed for the two tabs): the Slack DM function, the end-of-day Slack job and
  the "sync now" function do not list the new role, so it gets no Slack DMs and cannot trigger a manual sync.

## 2026-12-04 — Settings → Scorecards: description lines removed

Per Isaac. The line under "Scorecard templates" and the "n metrics · weights add to" line under Inside Sales and Loyalty are gone. A department only shows a red note when its weights do not add to 100%.

## 2026-12-04 — netlify.toml: /api/crm/* goes to the server (code-owner path, for Isaac's review)

Found while checking what the Loyalty cards' address line needs to go live: `netlify.toml` sends `/api/sync-status`,
`/api/jobs/*` and `/api/dashp/*` to the Cloud Run server, but had no rule for `/api/crm/*`. Calls to it fell through
to the catch-all and got `index.html` back, so the new address lookup could never return anything on the live site,
and neither could the customer-notes lookup the Sales export has used since Nov 18 (its two notes columns would have
come back empty). One rule added, same shape as the dashp rule. Not verified against the live site.

Also corrected: the server is deployed by Cloud Build when `main` is merged (the service in the redirect URLs,
`ridd-sales-platform` in us-west3). `server/scripts/deploy.sh` targets a different service name and region by default
and should not be run for this.

## 2026-12-04 — Loyalty boards: black outlines

Per Isaac ("i think it would look cooler"). On Renewals and Proactive Outreach, a 1.5px outline in the ink colour (black on the light theme) goes around the facts panel on each card (term end / tenure / ACV), around each customer card, and around each pipeline stage. A Renewals card another rep has open keeps its amber outline; an open Proactive Outreach card has a thicker one.

## 2026-12-04 — Loyalty cards: no pin icon on the address

Per Isaac. The address line is the underlined address alone, on Renewals and Proactive Outreach.

## 2026-12-04: Loyalty headers: office picker on the right
- Proactive Outreach: the "N to call, checked in, today" line is removed and the office picker moved to the right of the search row (per Isaac).
- Renewals: the office picker moved to the right, with the reps line and Assign reps directly to its left (per Isaac).
- Layout only. No change to who is on either list, the order, or anything saved.

## 2026-12-04 · Media Plan: an office layer
- Per Isaac ("build an office layer"), in the shape of the agency's 2027 channel plan. A plan can hold offices
  (`offices: [{ n, s, r, ph[12], br? }]`): `s` = share of the media pool, `r` = share of the new-revenue goal, `ph` = the
  flight picked for each month (Base, Setup, Pre, Peak, Always, Off).
- Arithmetic: office budget = media pool × share. A month's weight = flight weight × demand index; the office's month =
  budget × weight ÷ its twelve weights added up. A month's media pool = the offices added up, plus any share no office
  has taken (that part stays on the revenue curve). Local Services and the channels still take their percents of each
  month's pool, so every office has the same channel mix. Flight weights (`phaseW`) and the demand index (`demand`)
  default to the agency sheet's and can be typed over.
- Effect: with offices in a plan, SPEND by month follows the offices' calendars, not the revenue curve, so spend can
  ramp ahead of the season. The revenue goal, sales needed, reps needed and wages stay on the revenue curve. Year
  totals for the budget and the pool do not change; each channel's month-by-month dollars do.
- Nothing changes until offices are added: a plan with none reads exactly as before. The agency's split (9 markets,
  budget and revenue shares, launch waves) loads only from the "Start from the agency's office plan" button; it is a
  starting point, not a default. A test checks that split reproduces the agency sheet's monthly totals at its own
  $2.6M (Jan $25,680, Mar $175,511, Jul $373,342).
- New on the page: an Offices table (flight by month, projected spend, revenue goal; actual revenue and media spend on
  Actuals, read from the app's office of the same name, "/" joins two) and an Office × channel table for the year or
  one month. Fixed costs are not split by office. The channel budgets other tabs read (`mkpBudgetFor`) are company-wide
  as before.

## 2026-12-04 · Media Plan: the 15% lever is "Lead → service rate"
- Per Isaac: the 15% is leads that become a serviced customer, not a call close rate. The lever and the three lines that
  use it are relabelled. Wording only; no number changes.

## 2026-12-04 · Media Plan: cost rise as spend grows, reps to start, and what an office can start
- Per Isaac ("go ahead and make some changes"), from the review of the plan's assumptions. All three do nothing until a
  number is typed.
- **Cost rise per doubling** (lever, `creep`, 0% by default): the cost per lead typed for a channel is read as its cost
  at last year's spend. Each time the channel's planned spend doubles over last year's actual QuickBooks spend, the cost
  rises by that percent: cost × (1 + rise) ^ log2(planned ÷ last year). A channel at or under last year's spend, a
  channel with no spend last year, and per-job channels keep the cost as typed. It only changes "leads the spend buys"
  and "sales the spend buys"; no budget or channel dollar moves. The cost used shows under each channel's cost box.
- **Reps to start** (Wages block, `labor.ramp` in weeks, blank = none): reps who must start each month to be selling when
  the plan needs them, on top of the Inside Sales reps active in the app today. Ramp is rounded up to whole months;
  anything needed sooner than the ramp allows lands in January. Nobody is let go in the count.
- **Starts / mo** (Offices table, `offices[].cap`, blank = no ceiling): each office shows the new customers it needs by
  month (its revenue goal ÷ contract value); a month over the typed ceiling is red. The ceiling is typed, not read from
  FieldRoutes.

## 2026-12-04 · Media Plan: a channel's projected revenue comes from its cost, so ROAS is an output
- Per Isaac ("yeah do that"): the cost rise and the ROAS benchmark were two levers for the same thing and could
  disagree. A channel with a cost typed now projects revenue as leads bought (spend ÷ cost, after any cost rise) ×
  lead-to-service rate × contract value; a per-job channel as jobs × contract value. Its ROAS (revenue ÷ spend) shows
  under the cost box, green at or above the benchmark and amber below.
- A channel with no cost typed still projects spend × the ROAS benchmark, as before. The benchmark lever is now only
  that fallback and the bar the outputs are coloured against.
- Effect on the built-in 2027 plan: DoLead ($60 a lead, 15%, $800) projects 2.0x where it showed 2.5x; ElectGen ($250 a
  job) projects 3.2x. Every other channel is unchanged until a cost is typed. Actual revenue is paced against the new
  projected line. No spend number changes.

## 2026-12-04 · Media Plan: a Pulse strip on top, guardrails, and detail tables that fold
- Per Isaac ("do we have what matters most … fix what you need with that caution"): the page had grown to six tables.
- **Pulse** (top of the page, year to date): new revenue against the goal to date, marketing spend against the plan to
  date, cost per job and acquisition cost. Same definitions as the Dashboard: cost per job = (marketing spend + wages +
  incentives) ÷ new sales; acquisition cost = those dollars ÷ new revenue. Before the year starts it shows the plan's
  goal and spend.
- **Guardrails** (`capJob` dollars, `capPct` percent; typed on the two tiles, blank = none): the tile is green at or
  under, red over. No default is set; the agency's sheet uses $350 and 40%.
- **Off pace, biggest first**: a channel or office is listed when its spend is more than 10% over pace or its revenue
  more than 10% behind, by $1,000 or more; an office also when it is over a guardrail (all-in, with the wages and
  incentives allocated to it). Sorted by dollars, six shown. Channels are not held to the guardrails because wages and
  incentives are not split by channel.
- **Folding**: the Media calendar and Revenue plan are open by default; Offices, Office × channel, What the spend buys
  and Wages & incentives are closed until clicked. What is open is remembered per browser (`localStorage.mkpOpen`).

## 2026-12-06 · Revenue pacer: a weekend day shows that day, not its whole week
- Per Isaac: with RevHawk now refreshing on weekends, the Office Staff pacer showed "some random really high amount"
  on a Saturday or Sunday. Cause: the Oct 18 rule. A single day with no scheduled work (Today or Yesterday landing on a
  weekend or holiday) was swapped for that day's whole Sunday-to-Saturday week, with a small "this week" beside the
  name. Dec 5 (a Saturday) showed $50,350 new revenue: the week of Nov 29, not the day.
- Now a single non-work day shows its own revenue, on both the All / admin pacer and the Me / My Team pacer. The day
  carries no goal (Office Staff goals sit on work days only), so the card says "Not a work day, so there is no goal for
  it" where the hit / missed chip was. Work days, weeks, months and the year are unchanged. Goals are unchanged.
- Fixed with it: the Me pacer named an undefined variable when a range had no goal, which threw. It now says why
  (no goal set, not a work day, or no work days in the range).
- The sync itself was healthy when checked (Sunday Dec 6, 15:32 UTC): last run finished OK one minute earlier,
  110,285 rows, running every five minutes.

## 2026-12-06 · Scorecards table: "date met" dropped from the two column headers
- Per Isaac: the Review and Coaching / Annual review headers read "due the 10th" and "due the 25th". Wording only; the
  date boxes and what counts as done are unchanged.

## 2026-12-06 · Office Staff department pacer: the Calendar decides each day's share of the month's goal
- Per Isaac ("rely on the calendar to divvy out the weight … the amount of reps assigned to work the weekend helps
  dictate the daily goal"): full staff on weekdays, one or two reps on weekends, so neither "weekdays only" nor "seven
  equal days" is right.
- Rule (`OFFICE_GOAL_CAL_FROM = '2026-12'`, Revenue Pacer on the All / admin view only): a day's goal = the month's goal
  × reps on the Calendar that day ÷ every rep-day on the Calendar that month. New revenue reads the Inside Sales
  schedule, Renewal revenue the Loyalty schedule. A shift on a company holiday counts only when it was added on purpose.
- The month's and year's goals do not change. Only the split inside a month does: a Saturday with 2 reps of 12 carries
  one sixth of a full weekday, and weekdays give up that much. A day with nobody scheduled has no goal.
- A month with no schedule on the Calendar, and every month before December 2026, keeps Monday to Friday.
- Not changed: each rep's own pacer (Me / My Team), which still spreads a rep's goal over Monday to Friday, and the
  "per work day needed · days left" line, which still counts weekdays.

## 2026-12-06 · Me / My Team pacer: a rep's daily goal sits on the days that rep is on the Calendar
- Per Isaac ("do that the same way too"), the per-rep half of the Calendar rule. A rep's annual goal is still spread
  over the weekdays in their goal window, so each month carries the same dollars as before. Inside a month from
  December 2026, an Office Staff rep who has shifts on the Calendar that month carries the month's dollars on their own
  scheduled days, in equal parts: a Wednesday-to-Sunday rep has a goal on Saturday and Sunday and none on Monday or
  Tuesday. A shift on a company holiday counts only when it was added on purpose.
- A rep with nothing on the Calendar that month keeps Monday to Friday. Sales Reps and Technicians are unchanged.
- My Team adds its reps up, each on their own schedule. "Days left" and "per work day needed" now count the days that
  have a goal for that lens, the pace tick is the goal dollars that should be in by now, and the week strip shows a
  weekend day when someone in the lens is scheduled.
- Checked with a fake Wednesday-to-Sunday December schedule: the month's dollars equal the weekday rule's, the year
  still adds up to the annual goal, Saturday carries a goal and Monday does not, and November is untouched.

## 2026-12-06 · Renewals: the Renewed chip shows a first name either way; outlined when it was not logged on the board
- Per Isaac: a renewal found in FieldRoutes showed the seller as FieldRoutes writes it ("Borup, Jason" → "BORUP,").
  The chip now shows the first name for both ("✓ JASON").
- To keep the app's own production visible: a renewal a rep logged on the board keeps the filled green chip; one that
  was only found in FieldRoutes (never logged here) has an outlined chip. The hover says which. The Results board
  already counts only what was logged on the board.

## 2026-12-06 · Spend: what the platforms have spent that QuickBooks has not booked, how solid the office split is, rolling 3 months
- Per Isaac, to keep a pulse on spend. Three additions; none changes a QuickBooks total, an allocation, or CAC.
- **Not in QuickBooks yet** (`spqPlatformAhead`): Google Ads, Google Local Services and Facebook report their own spend
  daily. Their platform spend for the month and the month before, less what QuickBooks holds for them over the same two
  months (never below zero), shows as "to come" on the Spend tab, in the Dashboard's spend tile note for the open
  month, and on the Media Plan's Pulse spend tile. Two months together because a charge often posts the month after.
  Those three channels only (per Isaac: "we only have visibility across a few channels"); it is shown beside the
  QuickBooks figure and never added into it.
- **How solid is the split by office** (`spqSplitQuality`, Spend tab): each provider's dollars fall into exact (platform
  spend by office, an uploaded breakout, DoLead's leads since it bills per lead, or pinned to one office), estimated
  (another vendor's GoHighLevel leads by office, or an even split), agency (follows the media), waiting, or no vendor
  yet. A provider with any estimated part counts as estimated in full. The card lists what to tighten, biggest first.
- **Rolling 3 months** (Dashboard year grid, a dropdown beside the metric): each month's cell is that month plus the two
  before it, summed, so ratios come from the three months' dollars and sales. January and February reach into last
  year. YTD stays the plain year to date. Clicking a cell for its breakdown is off in this view, and only the
  month-on-month hover is kept, since a year-on-year compare would not be like for like.

## 2026-12-06 · Plaibook close-rate job: reads the new close-rate format, exact fraction from the leaderboard report
- The hourly `plaibook-close-rates` job had been failing ("Plaibook returned no per-rep close rates"), so the pay stub,
  scorecards, TV board and Marketing tile were holding the last rates saved. Cause, seen by running the job's own read
  through the Plaibook connector: `aggregate`'s close-rate figure now answers "49%" (a whole percent) or "1 of 1", where
  it answered "53.8% (107/199)". The reader required the fraction and found no rate.
- Fix (`server/`, code-owner path, Isaac to review): the reader takes all three shapes. The reps, revenue and
  opportunities still come from `aggregate` (the Sales role's reps). Each rep's exact close rate now comes from
  `read_report callAnalytics.getAgentStats` (the Rep Performance leaderboard), which returns the numerator and
  denominator. Checked on November: Drew Sauer 107/215 = 49.8% beside the card's "50%", and the seven Sales reps add up
  to 370/911 = 40.6% beside the team card's "41%". The team month is that sum; team revenue and opportunities are still
  the Sales cards' totals.
- If the report cannot be read with the job's key, the whole-percent rates are saved marked `rounded: true` (sold = the
  Sales card's count, qualified = Plaibook's qualified-leads figure) and the run's summary counts them
  (`roundedRates`), instead of the job failing. A rounded rate can sit up to half a point from the true one: do not run
  a backend payout on a run that reports rounded rates.
- Same definition of close rate as before (Plaibook's own); no pay rule, tier or threshold changed. Not run against
  the live key from here: it deploys with the server from `main`, and the next hourly run is the test.

## 2026-12-06 · Marketing → Calls, from Plaibook
- Per Isaac ("we can use Plaibook for the call data … they did the hard part syncing up with Five9"; "anything else
  like speed to lead, closed by source"): no Five9 connection. Plaibook already imports the Five9 and GoHighLevel calls.
- **Server** (`server/`, code-owner path): `functions/plaibookCalls.js` reads, per month for six months, inbound calls
  answered / missed by lead source and by Five9 queue, leads by source reached and timed (first response inside 5
  minutes / an hour), and Plaibook's lead-source table (leads, qualified, sold, close rate, revenue); plus inbound calls
  by hour for 28 days and the count of missed calls nobody returned. It rides the hourly `plaibook-close-rates` job as a
  last stage, after the close rates are saved and inside its own try, so it needs no new schedule and cannot fail the
  close rates. Closed months already held are not read again. Written to `app_settings.plaibook_calls`.
- **App**: a Calls tab under Marketing (`integrations/marketing-calls.js`). Tiles, calls by source or queue, missed
  calls by weekday and hour, speed to first response by source, Plaibook's lead-source table. A Lead lines / Every line
  switch leaves out the lines customers call in on (Existing Customer, Loyalty, Service Pro or Sales Rep): that list is
  Claude's reading of the queue names, to be corrected by Isaac.
- Not available: seconds to answer. Five9 does not pass Plaibook the pickup time, so it is answered or missed only.
- Plaibook's sold and revenue by source follow ITS Sale attribution setting, which was First Touch when checked. The
  app's rule is last touch, so that table is labelled as Plaibook's view and revenue by channel stays FieldRoutes.
- Nothing here feeds pay. The page is empty until the server change is live and the hourly job has run once.

## 2026-12-07 — Renewal Retention tables show one row per plan
- Per Isaac: a renewal and the subscription it replaced are "one plan", so they should not read as two rows.
- `drillMergeRenewalRows` (reporting/core.js) folds an earlier subscription into its renewal's row when BOTH are in the table (the loader's `renewed_into` link). The renewal's figures stand; completed services add up across the plan; the first sale date and source show as a second line. Header totals (contract, ARR) no longer count the plan twice.
- An earlier subscription whose renewal is not in the table keeps its own row. Opt-in per table (`mergeRenewals: true`); only the Renewal Retention customer tables use it so far. No metric or commission math changed.

## 2026-12-07 — "Inside Sale" source reads as Organic
- Isaac removed the "Inside Sale" source in FieldRoutes; those plans show Organic there. The plans' own updated date did not change, so the feed (RevHawk mirror) still carries "Inside Sale" on 626 subscriptions.
- Added to `RETIRED_SOURCE_NAMES` (snapshot-loaders.js): read as Organic everywhere; the fed name is kept as `subscription_source_crm`. Remove the entry once a full re-sync brings the new name through.

## 2026-12-07 — Cohort Waterfall: "Cohorts by Source" renamed "Cohorts by Channel"
- Per Isaac. The label lives on the semantic dimension (`SEM_DIMENSIONS.source.label`), so the picker, the first column header and the table titles all read Channel. The grouping itself is unchanged: the source on the subscription.

## 2026-12-07 — Channel metrics lead with Spend, New revenue, ROAS
- Per Isaac: "the first thing I should see is Spend, then New Revenue, and then ROAS. That is what matters most to me." Leads, bookings and the CAC columns follow.
- ROAS = new revenue (contract value of the bookings, FieldRoutes) ÷ spend (QuickBooks), shown as 1.25x; green at 1.00x or better, red under. It is CAC % turned over, so it was dropped on Nov 30 and is back at Isaac's request.
- Same order on Channel metrics Month, Year to date, and All measures by office / month.

## 2026-12-07 — Config wipe guard, second pass (teams lost again)
- Found Dec 7: Manage Teams held one team (RIDD) and no assignments in any year; partner "Teams led", team colors/types and Permissions overrides were empty too. That is why partners could not open their reps' player cards (reach is by team). Config history could not restore it: all 50 kept snapshots were from the same afternoon, already empty.
- Client guard (`_indicatorConfigUpsertNow`) and a new server migration (`db/migrations/20261207_indicator_config_wipe_guard_v2.sql`, to be reviewed and run by Isaac) now refuse a save that takes teams from several to one or none, or drops more than half of this year's assignments at once. The old test only caught exactly zero, and the app's auto-added RIDD team made the count one.
- History now also keeps the last snapshot of each day for 120 days and, permanently, the newest snapshot with more than one team.
- Not done here: the lost data is not restored (needs a Supabase backup, or the June 17 baseline in `db/scripts/20260617_assign-teams.sql`), and the path that produced the empty save is not yet identified.

## 2026-12-08 — A dragged card shows on the other reps' boards
- Per Isaac: "when a rep clicks and drags a card to new stage, it doesnt update for the other user", while the "on it" flag (a rep has the card open) does show. The flag rides a browser-to-browser presence channel; a stage change relied only on the database broadcast (`ridd:renewal_worklog`, 20261105_realtime_broadcast.sql), which needs a private-channel join and the trigger.
- Now every saved card (drag, disposition, undo; Renewals board and Health board) also pings the presence channel with the customer id. Each open board then reads that row from `renewal_worklog` itself and repaints, so nothing on screen is taken from another browser. The database broadcast stays as it was.
- Not established: why the database broadcast is not arriving in production (trigger missing after the Dec 7 database restore, or the private topic not joining). Worth checking, but boards no longer depend on it.

## 2026-12-08 — A logged call audit no longer disappears on refresh
- Reported by Jackson (Loyalty) through Isaac: logging a third audit seemed to overwrite an earlier one.
- Cause: "Save audit" added the row on screen and sent it to `call_audits` without waiting. The app's background resync drops the scorecard cache, and the reload then replaced the month's list with the server's copy. A reload that ran before the write landed removed the new audit from the screen; a write that failed did so for good, with only a console warning.
- Now: audits not yet on the server survive a reload and are sent again; one that is already there (same rep, day, grader, scores, grades) is not sent twice; a failed write shows the reason; an edit made while the first write is on its way is sent once the row has its id. No scoring or rubric change.
- Not verified against Jackson's account: whether any of his audits failed to write. If one did, he will now see the error text.

## 2026-12-08 — Kept pages work again, and Reporting keeps one per sub-tab
- Audit finding: the kept-page cache (nav-mount `_vc`, built Oct 13 so returning to a screen re-attaches it instead of rebuilding) had not matched once since the skeleton-first paint was added. That change stores the screen last painted in `state._lastPaintKey`, the cache fingerprint covers every primitive in `state`, so the fingerprint always differed on the way back. Measured on the live site before the fix: every return to Reporting rebuilt (0.8–1.4s frozen on a fast laptop), every Reporting sub-tab switch rebuilt (Overview 0.8–1.0s, Retention 0.9s, Marketing 0.5–0.9s, Geographic 0.65s).
- Fix: `_lastPaintKey` / `_deferPaint` are left out of the fingerprint; Reporting keeps one page per sub-tab (key `reporting|<sub-tab>`, Marketing also by its own sub-tab), up to 12 kept pages; a reused page records itself as the last paint so the next click on it does not flash the skeleton; a page still showing a skeleton is never kept.
- Same rules as before decide when a kept page may be used: nothing in `state` changed, no save since (`_riddMutRev`), same day and width, under 3 minutes old, and never for the same page clicked again. Data that changes in place now bumps `_riddMutRev` too: the renewal work log (load, save, another rep's change), scorecard cloud loads, and every cloud resync.
- Checked in demo mode with a headless browser, before and after: before, 0 of 4 returns reused a page; after, returns reuse it once the screen's state has settled, the same page clicked again rebuilds, a save elsewhere rebuilds, and controls on a reused page work. Demo mode has no reporting data, so the time saved is to be measured on the live site after deploy.
- Also: a scorecard that fails to save to the server, and a call audit that fails to delete, now say so (both were console-only).

## 2026-12-08 — Config pushes name what changed (diagnostic)
- The shared indicator config was saved about 50 times in three hours on Dec 7 by two admins with nobody editing teams, which is what rolled the last good snapshot out of the 50-row history. Cause not yet known.
- Each push now records, in this browser only (`localStorage.ridd_cfg_push_log`, newest 40), which part of the config differed from the copy last received from the server, how long after page load, and the view. Nothing is sent anywhere and no behaviour changes. To be read back after a day of use, then removed once the cause is fixed.

## 2026-12-08 — A Marketing Dashboard tile opens only its own figure, by office and by channel
- Per Isaac: "when I click on any of these cards, only show me the individual card statistics by channel and by branch." The pop-up kept its two tables but dropped the Spend / Leads / Sales / Revenue columns that sat beside every tile's figure.
- Tiles built on wages or incentives (Wages, Incentives, Total spend, Cost per job, CAC %) show the office table and say they are not split by channel, since those costs belong to an office. Before, the channel table showed them with the wages left out.
- Unchanged: how each figure is computed, the sort (largest first), the RIDD total row, and a row click opening every metric for that office or channel (the lead list on the Leads tile).

## 2026-12-08 — Media Plan shows its tables for a year with no saved plan
- Per Isaac: the "No media plan for 2026 yet" card is gone. A year with nothing saved shows the whole page on the built-in levers (the 2027 starting assumptions), with one line saying so. The first lever changed saves a plan for that year.
- Only the Media Plan page does this. Budgets and pace elsewhere still read a year as having no plan until one is saved, so no 2026 budget appears from assumptions.

## 2026-12-08 — Media Plan pulse: estimated ROAS, and CAC % with cost per job in one tile
- Per Isaac: the two right-hand pulse tiles were blank until the year starts. They now show what the levers work out to. Estimated ROAS = the year's revenue goal ÷ planned marketing spend (media + agency fee). Estimated CAC % = (planned marketing spend + projected wages and incentives) ÷ the goal; estimated cost per job = the same dollars ÷ the sales the goal implies at the plan's contract value. Wages and incentives come from the plan's own labor levers (15% and 1% of new revenue unless typed).
- CAC % and cost per job share one tile and keep both guardrails. Once the year has started the tiles show the year to date as before, with the plan's figure beside it; ROAS to date is FieldRoutes new revenue ÷ QuickBooks marketing spend.
- No lever, projection or actual is computed differently; these are ratios of figures the page already showed.

## 2026-12-08 — Media Plan: the cost of scaling is built in, not typed
- Per Isaac: "I don't even want a fixed number, I just want like as we slide every $1m in revenue, leads incrementally cost more." The "Cost rise per doubling" input is gone. The rule it drove stays and is always on: a channel's cost per lead is 15% higher each time its planned spend doubles over last year's actual spend (QuickBooks, by channel). 15% is a planning assumption chosen with Isaac, not a measured figure; he judged 2026 too unusual a year to derive one from.
- In its place the levers row shows the effect at the current goal: how much more a lead costs across the plan than at last year's spend levels, weighted by planned dollars. It moves as the goal slider moves. A channel at or under last year's spend is unaffected; per-job channels do not rise; with no prior-year spend loaded, costs stay flat and the page says so.
- Effect on a saved plan: one that had 0% typed now projects fewer leads and lower channel ROAS for any channel planned above last year's spend. Budgets, the goal and the spend calendar do not change.

## 2026-12-08 — ZIP list: a second export with ZIP and office only
- Per Isaac: the full workbook stays for people who can see everything. A second button ("ZIPs only") writes the same tabs (ALL and one per office) and the same two groups, 5 or more and under 5, with only the ZIP code and its office. No state, county, customer or subscription counts, and no totals in the group headings.
- Same rules as the full file: 5 or more active customers is the cutoff, one office per ZIP, every recurring subscription whatever the page's date range or office.

## 2026-12-08 — Loyalty card: long status chip no longer squeezes the customer name
- On a renewal board card, the name and its chips shared one line with no wrapping, so a long chip ("Awaiting FieldRoutes") left the name about one character wide.
- The name now keeps at least 96px and a chip that does not fit beside it drops to its own line. Layout only; no data or stage logic changed.

## 2026-12-08 — Marketing → Content Calendar (new sub-tab)
- Per Isaac: the content calendar from his Google Sheet lives in the sales app, under Marketing, with offers he can "plug and play" as the promotions over the months.
- New file `app/src/integrations/marketing-calendar.js`. Three parts on one page: the calendar (a focus per market per period, February split at the 15th), a Promotions row for Standard markets and one for Warm markets (pick an offer per period), and an Offers library (deal name, lead service, what is free on the first service, optional own price).
- The offer sentence writes itself in his wording: "Get pest control for $1 (regularly $199) and get a rodent treatment added to your first service free. Offer ends Feb 14." Months in a row on the same offer are one promotion and its deadline is the last day of its last period. The flipped version shows when both halves are a service.
- Saved with the shared config as admin rule `contentCalendar`, one entry per year, the same way the Media Plan is. No migration. A year with nothing saved shows the built-in calendar and stores nothing until something is changed.
- Built-in values are what he set on Dec 8: $1 offer price, $199 regular price, 11 markets with their satellites, Destin and Fort Myers warm (termite where the others run rodent). The app's below-minimum check ($39) is NOT changed by this; the calendar is content only.
- Editing follows the Media Plan: admins edit, and Marketing is already admin-only.
- Tests added to `app/test/media-plan.test.js` (offer wording, flipped wording, promotion runs and deadlines, saved-shape normalising).

## **Dec 8, 2026 — `services/ticket-data`
**A second pass-through to the DASHP API.** The DASHP API gained a second group of read-only routes under `/ticket-data/` (the copy of FieldRoutes: customers, employees, ticket items, who is credited, changes of credit). The app reads them through `/api/ticket-data/*`, a pass-through of the same shape as `services/dashp`, using the same `DASHP_API_URL` and `DASHP_API_TOKEN`, so no new env var. It is its own folder, not more routes in `services/dashp`, because its allowlist, parameter lengths and cache times differ (a search is kept one minute, the totals five). Like dashp it is an exception to "the server never proxies ordinary reads": the data sits behind an API key, not behind RLS. Admins and developers only.

## 2026-12-08 — Proactive Outreach: who is on the list is a set of groups that switch on and off
- Per Isaac: "just doing EVERYONE with a single service might be a lot to start ... have all of these listed, and in the who's in the list tab I can toggle on or off the people that get added from that group."
- "How this list is built" now has two parts under Who is on it. **Always**: active, at least one treatment after the initial, nothing past due, not in a renewal window, the branch picked. **Groups**, each with a switch: First 12 months (on, this is the list as it was), No autopay, Single service, High-churn ZIP, High-churn service type (all off to start, and all reach customers of any tenure). A customer is on the list when they pass the always rules and are in at least one group that is on. Nothing changes until a group is switched.
- Each group shows how many customers it holds in the branch being viewed and how many it would add that no other on-group already covers, so the size is known before switching it on.
- Saved for everyone as worklog row `b:_health_groups` (same kind of row as the call order; team leads and admins can change it, everyone else reads it). No table change.
- **High-churn service type is back as a flag** (retired from the old score on Sep 23): a service family with 100+ subscriptions that cancels more than 15% above RIDD's average. It is a group, a reason on the card, and a call-order rule. A call-order rule added later now lands just above "Newest customer first" instead of under it, where it could never decide.

## 2026-12-08 — Proactive Outreach: three more groups (last resort pricing, rescheduled or missed visit, failed payments)
- Per Isaac: "below a $39 initial service", "add rescheduled or missed appointments", "more than 1 failed or declined payment". All three are off to start, like the other added groups, and reach customers of any tenure. Each is also a reason on the card.
- **Last resort pricing**: the initial price on the customer's oldest active plan is under $39 (`HEALTH_LOW_INITIAL`), $0 included. Plans whose FieldRoutes source is a renewal or an upsell are not counted: a renewal's initial is $0 by rule and an upsell is a second service, neither is how the customer was won. From the reporting snapshot (`initial_price`); nothing new to sync.
- **Rescheduled or missed visit**: at least one appointment in the last 12 months with FieldRoutes status Re-Scheduled (-2) or No Show (2). FieldRoutes does not record who moved a rescheduled visit (the reschedule reason is empty on every row), so this includes visits the office moved. Measured Dec 8 across all active customers: 5,932 of about 41,000.
- **Failed payments**: an Unsuccessful card or ACH payment in 2 or more separate calendar months of the last 12. Counted by month, not by row, because FieldRoutes retries a declined card: 13,124 active customers had any failed payment and 13,068 of them had two or more rows, so "more than one row" would have meant "any". By month it is 7,144. Customers who are past due right now stay off the list whatever groups are on (collections has them).
- The last two are not in the snapshot. New server job **`outreach-signals`** (`server/services/crm/jobs/`, every 6 hours) reads both from the RevHawk mirror and writes customer ids only to `app_settings.outreach_signals`; the app reads that the way it reads `early_reservice`. Until the job has run once the two groups show 0 and say "no data yet". `server/` is a code-owner path: this needs Isaac's review and a server deploy (`server/scripts/deploy.sh`, then the scheduler script) before the two groups fill.
- Noticed while building: nothing in this repo writes `app_settings.early_reservice`, which the "Reservice in the first 2 months" call-order rule reads. If no job outside the repo fills it, that rule never fires. Not changed here.
- Also in this commit (per Isaac): the "Off pace, biggest first" list under the Media Plan pulse tiles is removed.

## 2026-12-08 — Proactive Outreach: reservices are inferred from visit timing; failed payments says "up to date"
- Per Isaac: "fieldroutes doesnt do reservices period we just reschedule full visits ... look at the scheduled appointment frequency and if there are appointments closer than 15 days or more in advance of their normal frequency, its probably a reservice." Confirmed in the data: no appointment carries a reservice reason.
- **Inferred reservice** (`server/services/crm/functions/fetchInferredReservices.sql`, part of the `outreach-signals` job): completed appointments on a recurring plan (frequency 30 days or more), in date order; a visit is a reservice when it came at least 15 days sooner after the visit before it than the plan expects. What the plan expects is its frequency, except right after the initial service, where it is the plan's `followupService` days when that is set. Measured Dec 8, last 12 months: 4,690 such visits across 3,832 active customers, 1,006 of them within 60 days of the plan's first service.
- The job now also writes `reservice` and `early_reservice` (within the first 60 days) into `app_settings.outreach_signals`. The "Reservice in the first 2 months" call-order rule reads `early_reservice` from there as well as from the old `app_settings.early_reservice` key (which nothing in the repo fills), so the rule works once the job runs. A new group, **Reservice** (off to start), adds anyone with an inferred reservice in the last 12 months.
- **Failed payments** group wording now says "and nothing past due now". That was already the behaviour (past-due customers are off the list whatever groups are on, because collections reaches out to them); per Isaac it matters, so it is stated on the group.

## 2026-12-08 — Inferred reservice: 20 days sooner, not 15
- Per Isaac ("lets raise it to 20 days, not 15"). `RESERVICE_EARLY_DAYS = 20` in `server/services/crm/functions/outreachSignals.js`; the wording on the Reservice group and the call-order rule follows.
- Measured Dec 8, last 12 months, active customers: 3,061 with an inferred reservice (3,832 at 15 days), 908 of them in the first 60 days of the plan (1,006 at 15).

## 2026-12-08 — Media calendar header: descriptions removed
- Per Isaac. The line beside "Media calendar · <year>" (how projected revenue is worked out) and the "Actual lines are coloured by pace against the projected line" note are gone, in both the Projections and Actuals views. Two notices stay because they explain a blank table: "QuickBooks spend isn't loaded" and "<year> has not started".

## 2026-12-08 — Content Calendar header: one row
- Per Isaac. The description beside the title and the four focus colour chips (Pest + Rodent, Pest + Mosquito, Pest, Pest + Termite) are removed. Offer price and Regular price moved to the right of the header, just left of Reset. The focus colours themselves stay on the grid cells.

## 2026-12-08 — Content Calendar: ad copy replaces the two tables; tighter grid; several satellites per market
- Per Isaac: "get rid of the promotions as they read table and the offers table ... I essentially just want promotional ad copy for the ideas that we have in a simple way based on the bundled offer we are running."
- **Promotions are bundles now, not entries from an offers list.** Each period on the Standard and Warm rows picks one of four: + free rodent, + free mosquito, + free termite (inspection), or Pest only. The lead is always pest control at the offer price in the header. The Offers table and its per-offer names and prices are gone.
- **Ad copy card** replaces "Promotions as they read". For each promotion (months in a row on one bundle) it writes up to six lines, each with Copy: Headline, Offer (his wording), Flipped, Deadline (loss-framed when there is a regular price), Guarantee, Plan vs one-time. The lines come from the offer ideas agreed that day and use only the header's two prices, the bundle and the deadline. The guarantee line rests on the "Free re-services between scheduled treatments" promise on ridd.com's plan cards.
- A promotion's name writes itself: season of the run's middle month (Holiday for Nov–Dec) + the bundle, e.g. "Winter Rodent Deal".
- A year saved against the earlier offers list is read into bundles from each old offer's free item, so nothing saved is lost.
- **Grid is tighter** ("shrink the calendar itself so the font fits"): 9px labels, no dropdown arrows, fixed columns, so all 13 periods fit on a 1400px screen with no sideways scroll and "Pest + Mosquito" is not clipped.
- **Several satellites per market**: one box each, a "+" beside the last opens another, clearing a box removes it. A year saved with the single satellite field keeps it.

## 2026-12-08 — Content Calendar: climate box matches the boxes beside it
- Per Isaac ("fix box sizes for standard/warm they seem a bit bigger"). The Standard / Warm dropdown was a plain browser select and came out taller and bolder than the market and satellite boxes. It is now the same 28px box with the same 11px type.

## 2026-12-08 — Content Calendar: ad copy is one table with a deal dropdown and one Copy
- Per Isaac ("condense ad copy down to a table with a dropdown of each offer we are doing. I don't need a copy button for each line item just one for the entire deal"). The two columns of cards are replaced by one small table: a dropdown lists every promotion on the calendar (name, dates, and Standard / Warm / All markets; a deal on the same dates in both climates is listed once), the table shows that deal's lines, and "Copy deal" copies the deal's name, dates and every line.

## 2026-12-08 — Content Calendar: $39 again, ad copy rewritten around the price paid, weather triggers
- **Offer price is $39** ("I'm not going to do $1, our lowest offer will be $39 again"). The built-in calendar starts at $39 with the $199 regular price. A year already saved keeps whatever price it holds; change it in the header.
- **Ad copy rewritten** to his brief ("high conversion, scientifically backed verbiage ... I like displaying $39 initial service versus Get $160 off (although I don't mind using them together). $160 off on its own would be a nebulous thing"). Rule, covered by a test: any line that names the saving also names the price paid. Lines per deal: Headline ("$39 pest control + free rodent treatment."), Price ("Your first service is $39, not $199. That's $160 off."), Offer (his wording), Flipped, Deadline ("$39 ends Feb 14. After that, the first service is $199."), Guarantee, Proof ("Rated 4.8 stars across 15,000+ reviews.", from ridd.com on Dec 7; a constant, `MCC_PROOF`, to update when the count moves), Plan vs one-time, Call to action. The principle behind each line is in the code comment above `mccAdCopy`.
- **Weather triggers** (new card between the calendar and the ad copy; "trigger on weather by market ... live weather data ... keep it simple but ... a template ... if we need to launch in certain markets sooner, we can"). For each market: the next 7 days' low and high, what the calendar has on now, and what the weather says. Two rules to start: Cold snap (2+ nights at or below 40°F) → Rodent; Warm stretch (4+ days at 70°F or warmer and no night at or below 40°F) → Mosquito. When the rule's bundle is not what the calendar is running, "Get copy" opens that bundle's ad copy (its next promotion on the calendar, or a no-deadline version if none is scheduled).
- Forecasts come from the U.S. National Weather Service (`api.weather.gov`: public, no key or account) straight from the browser, cached in that browser for 3 hours; nothing goes through the server and nothing is saved to the shared config. City-centre coordinates are built in for the 11 markets; a market added by hand shows "No forecast for this market" until it is added to `MCC_COORDS`. The thresholds are a starting template (constants `MCC_WX_COLD_F`, `MCC_WX_WARM_F`), not measured against RIDD's own lead data.
- Not verified against the live service: the sandbox could not reach api.weather.gov, so the card was tested with stand-in forecasts in the service's documented shape. A failed forecast shows "Forecast unavailable" for that market and retries after 10 minutes.

## 2026-12-08 — Content Calendar: ad copy can be edited; weather card shows Template beside Weather says
- **Editable ad copy** (per Isaac: "make the ad copy editable so I can change it if I'd like to"). Each line in the Ad copy table is a text box. A change is saved for that promotion only (its bundle and the periods it runs; a launch-early deal keeps its edits by bundle), with the rest of the year's calendar. An edited line shows Reset, which puts back the written line; clearing the box does the same. An edited line is kept exactly as typed: it no longer follows the header prices or the deadline, which is the point of typing it. "Copy deal" copies what is on screen.
- **Weather card columns** (per Isaac: "just have template says: pest + rodent and then have the weather column say weather says: Pest + Mosquito or whatever it would be"). The third column is "Template" and shows only the focus chip from the calendar; the bundle text beside it is gone. "Weather says" shows a focus chip the same way: Pest + Rodent on a cold snap, Pest + Mosquito on a warm stretch, Pest when neither. The rule behind a chip is in its hover text. Get copy shows when the weather is asking for rodent or mosquito and the template has something else.
- The live National Weather Service feed is confirmed working in production from Isaac's screenshot (forecasts loaded Dec 8).

## 2026-12-08 — Weather triggers: Why column
- Per Isaac. A fifth column says why the weather reads the way it does, in that market's own numbers for the week: "3 nights at or below 40°F this week. Rodents move indoors when nights turn cold.", "5 days at 70°F or warmer and no cold nights. Mosquitoes are active.", and for a market with no trigger, how close it is ("Only 1 night at or below 40°F. Not a cold snap yet.").

## 2026-12-08 — Weather triggers: Get copy button removed
- Per Isaac ("we don't need that on that column to show up"). The Weather says column is the focus chip alone. The matching ad copy is picked from the Ad copy dropdown below.

## 2026-12-08 — Weather triggers: temperatures coloured blue / yellow / orange / red
- Per Isaac. In the Next 7 days column the low and the high are each coloured by their own temperature: blue at 40°F or below, yellow (a dark gold, so it reads on white) from 41 to 69, orange from 70 to 84, red at 85 or above. The blue and orange steps sit on the two trigger lines (cold snap at 40, warm stretch at 70).

## 2026-12-08 — Ad copy: Save button per line
- Per Isaac ("add a save feature here too and not just a reset so I can save ad copy as I'd like to"). Typing in a line no longer saves it on its own. The words are held as a draft (they survive leaving the tab and coming back in the same session), the row shows a Save button, and Save or Enter keeps them for that promotion. Reset shows beside it and puts back the written line. Typing a line back to what it was hides Save again.

## 2026-12-08 — Content Calendar: lead demand and a suggestion beside the weather
- Per Isaac ("search interest is a good one ... keep it simple and comprehensive, doesn't need to be super in depth but just high level suggestions based on whatever you can find works"). The card is now "Weather and demand" with two more columns.
- **Leads · 14 days**: Pest AI leads for the market (and its satellites, matched by office name) over the last 14 days, with the change against the 14 days before and against the same 14 days last year (364 days back, so weekdays line up). A percentage needs a base of 10 or more leads; last year only shows when the lead history reaches that far. This is the demand RIDD can count today and it is already in the app. It is every lead, not split by pest. Search interest (Google Ads impressions by market, or Google Trends once its API leaves alpha) is not wired in yet.
- **Suggestion**: one line from three readings. Template against weather: "Weather backs the calendar: run X now", "Weather is ahead of the calendar: have Y ready to launch here", or "Stay on X". Then demand, only when leads moved 20% or more (last year if available, else the prior 2 weeks): up says demand is building, down says to lead with the deadline and the free add-on. The wording is a rule of thumb, not a measured effect.

## 2026-12-08 — Content Calendar leads: no year-over-year; each market is read against the company
- Per Isaac ("YoY will be difficult cause we are going to ramp our lead volume every year"). The same-14-days-last-year comparison is removed.
- A ramp in spend bends any raw trend, not only the yearly one, so the 14-days-against-the-prior-14 change is now shown with the whole company's change over the same days beside it, and the suggestion only speaks when the market moved 20 points more or less than the company did. A market up 25% while the company is up 25% says nothing.
- Still open: the lead count itself has not been audited for this use (duplicates, fake and out-of-area leads, and leads with no ZIP that match no office are known issues from the Dec 8 PestBooker match).

## 2026-12-08 — Weather and demand: Why column removed
- Per Isaac. The column is gone; the same sentence is the hover text on the Weather says chip.

## 2026-12-08 — Content Calendar grid: market, satellite and climate boxes match the month cells
- Per Isaac ("have the office, satellite, and climate boxes match the monthly promo boxes. It will give us a bit more room and also just look cleaner"). The three boxes are now the same box as the month cells: 21px tall, the same type size and weight. Their columns are narrower (124 / 108 / 66px), which gives the 13 month columns about 4px more each, and rows are shorter.

## 2026-12-08 — Content Calendar leads: the office named in the Pest AI source comes first
- Isaac asked whether the lead count was matched on the GoHighLevel source ("channel | Office"). It was not: a lead's office came only from its ZIP (the office with the most FieldRoutes customers in that ZIP), so a lead in a ZIP with no customers yet, common in new markets, belonged to no market.
- The Content Calendar's lead count now takes the office from the lead's source label when it names one (the text after the last "|", last attribution first, then the contact source), and falls back to the ZIP's office. Leads from before Pest AI's Nov 19 rename have no office in the label and still go by ZIP.
- Only the calendar reads the new `srcOffice` field. The Marketing dashboard, CAC and every other lead-by-office number still use the ZIP office, unchanged.

## 2026-12-08 — Content Calendar leads: "(company …)" removed from the column
- Per Isaac. The Leads column shows the count and the change against the prior 14 days only. The change keeps its colour from how the market moved against the company (green 20 points ahead, red 20 behind, grey otherwise); the company's own numbers are in the hover text and in the suggestion when it speaks.

## 2026-12-08 — Content Calendar: leads and bookings by market, each with a drill-down; "Ad copy" is "Promotions"
- Per Isaac: "make the leads a drilldown so I can see where the leads are coming from in that market. And then if you can link those leads up. You could also add bookings which is in FieldRoutes. Make both columns a drilldown."
- **Leads now use the Marketing dashboard's own lead list** (`mkpAllLeads`): Pest AI opportunities, one per person per 30 days, current customers and not-a-lead sources out, and the market read from the "Channel | Office" source label first, then the ZIP's office. That is the rule Isaac described, it already existed for the dashboard, and using it means a lead count here is the same count there. The `srcOffice` field added to the contact-level list earlier the same day is removed again.
- **Bookings · 14 days** (new column): the dashboard's new sales (`mklMonth`: Office Staff, initial booked or done, renewals and upsells out) by sold date and office, last 14 days against the 14 before, coloured against the company's change like leads.
- **Drill-down**: clicking either number opens one sheet for that market with Leads and Bookings tabs. Each tab: a by-source table (last 14, prior 14, change, and how many link) and every record from the last 14 days, newest first. A lead row says whether it booked (date and FieldRoutes customer number); a booking row shows its customer number, plan, source, rep and the lead it traces to, or "No lead found". The link is the dashboard's existing one: a sale's latest lead on its phone or email on or before the sold date, back 180 days. Phones and customer numbers only, no customer names.
- The card that was "Ad copy" is titled "Promotions" (per Isaac).
- Tested with stand-in leads and sales in the dashboard's shapes; not yet seen against production data.

## 2026-12-08 — Content Calendar: "+ Add promotion"
- Per Isaac ("yeah do add promotion"). The Promotions card has an "+ Add promotion" button for anything outside the four calendar bundles (a referral offer, a win-back, a founding-customer rate). A promotion added this way has a name, start and end dates, who it is for (All / Standard / Warm markets, or one market) and its own lines; it starts with five empty lines (Headline, Offer, Deadline, Guarantee, Call to action) whose labels can be renamed, removed or added to. It appears in the same dropdown as the calendar's deals, after them, and "Copy deal" copies its name, dates, audience and every line that has words.
- Saved with the year's calendar (`custom` on the `contentCalendar` rule). Fields on a hand-added promotion save as they are changed, like the grid; the per-line Save button is only on the written lines of calendar deals, where there is a written version to fall back to.
- Not on the grid: a hand-added promotion does not draw on the Promotions rows of the calendar and is not read by the weather card. It lives in the Promotions card.

## 2026-12-08 — Bookings drill-down: Add-ons column
- Per Isaac. Each booking row lists its add-ons by name, between Plan and Source. They come from the app's own sales row for that FieldRoutes subscription: every add-on ticket-item line the add-ons sync has written on it (`commission_split`, kind `addon`), whoever is credited; a row not split yet falls back to `addon_names`. A dash means the app has no add-on line for that subscription. It does not mean a service bundled into the plan name ("Pest Mole 4", "RIDD Package 4") is missing: those are still service types, not add-ons, until RIDD finishes moving to ticket items.

## 2026-12-08 — Bookings drill-down: Rep moved beside Sold
- Per Isaac. Column order is now Sold, Rep, Customer, Plan, Add-ons, Source, Lead it came from.

## 2026-12-08 — Weather and demand: one Bookings column, with the lead total beside it
- Per Isaac ("combine the leads and bookings columns. The leads column is less relevant but I still like seeing the total but bookings is more important"). One column, "Bookings · 14 days": the booking count and its change against the prior 14 days first, then the lead total for the same days, smaller. The booking number opens the drill-down on its Bookings tab and the lead total opens it on Leads.
- The Suggestion reads bookings when the market has enough to give a percentage (10 or more in the prior 14 days) and falls back to leads when it does not, and says which ("Bookings here are …" / "Leads here are …").

## 2026-12-08 — Promotions: hand-made ones go on the calendar; any promotion can be renamed
- Per Isaac: "I don't think we need a starts and ends cause once I make a promotion at the bottom it should just add to the promotions dropdowns. I also want to be able to edit the names of the promotions cause as we add promotions, I'll have like renditions of winter pest + rodent offers."
- **A hand-made promotion is now a name and its lines, nothing else.** Starts, Ends and For are gone. Once made, it is an option in every dropdown on the calendar's Promotions rows, next to the four bundles; the months it is picked on are its dates, and the row (Standard or Warm) is who it is for. Months in a row on it are one promotion, like a bundle. Until it is placed it is listed in the Promotions card as "not on the calendar yet", so its words can be written first. Deleting it also takes it off any calendar slots it is on (the confirmation says how many).
- **Any calendar promotion can be renamed.** The Promotions card has a Name box above the lines; the new name shows in the dropdown, in "Copy deal" and in the deal's own Deadline line when it uses the name. Clearing the box, or Reset name, puts back the name that writes itself. A rename belongs to that promotion as placed (its bundle and months), the same as an edited line, so moving its months starts it fresh.
- A year saved with the first version of hand-made promotions keeps their names and lines; their dates and audience are dropped.

## 2026-12-08 — Weather and demand: Template and Weather says chips are one size
- Per Isaac ("make sure these box sizes are the same too"). The Weather says chip sat inside a flex row and came out taller than the Template chip beside it. Both are now a fixed 104 x 22px box with the text centred, whatever they say.

## Content Calendar: the name box under Promotions is labelled "Rename"
The Promotions card has a dropdown that picks which promotion you are looking at and, under it, a box that changes that promotion's name. Both showed the same words, so the box read as a duplicate. The box is now labelled "Rename" instead of "Name". Nothing else changed.

## Content Calendar: the Promotions dropdown lists names only
Isaac found the dates in the Promotions dropdown confusing (Dec 9). Each entry is now the promotion's name alone. The dates and markets of the one that is picked show once, beside the dropdown. If two promotions share a name, those two keep their dates in the list so they can be told apart.

## Content Calendar: rename in place, today's column, one Save, weather chip opens the copy, Duplicate
Five changes Isaac approved on Dec 9.
- **Rename in place.** The name row under the Promotions dropdown is gone. A pencil beside the dropdown turns it into a box; Enter or clicking away keeps the name, Esc leaves it. A renamed calendar deal shows "Reset name" beside the pencil.
- **Today.** On this year's calendar the period running today has its column marked, and the Promotions card opens on the deal that is live now instead of the first of the year. Other years are unchanged.
- **One Save.** A calendar deal's lines no longer each have a Save. Typing any line shows one Save at the top of the card, which keeps every line typed (Enter does the same). A line that was changed still has its own Reset.
- **Weather chip.** When Weather says a bundle the calendar does not have for this period, that chip has an accent ring and is a button: it opens that bundle's words in the Promotions card as a "launch now" deal for that market, with no deadline line. Chips are still 104 by 22.
- **Duplicate.** Copies the promotion on screen, words as they read now, into a hand-made promotion named "<name> copy" with the name box open. Add promotion opens the name box too. Delete promotion moved to the foot of a hand-made promotion's lines.

## Content Calendar: no "plan vs one-time" line; hand-made promotions get the same Save
- Isaac, Dec 9: "get rid of the plan vs one time option I don't want to promote one times." The written copy for a calendar deal no longer has that line. A saved edit to it is ignored; a hand-made promotion that already holds the line keeps it until it is removed there.
- A hand-made promotion's lines and labels are now held as typed until Save, the same one Save at the top of the card a calendar deal has (Enter also saves). Before, they saved when you clicked away and the card had no Save. Adding or removing a line keeps what was typed.

## Weather and demand: bookings alone, change in its own column
Isaac, Dec 9: "hide the leads portion under the bookings column but I do like the % change just add it as its own column." The Bookings column is now the booking count only (it still opens the drill-down, which keeps its Leads tab). A new "vs prior 14" column holds the change, coloured the same way as before, and is blank when the earlier 14 days are too few to compare.

## Content Calendar: promotions by service, three shapes, and the whole saving
Isaac, Dec 9: the copy counted the $160 off pest but not the free second treatment ("there's a step there that we are missing"), and "maybe the easier way to do this is to have promotions by service type: Pest, Rodent, Mole, Mosquito, Termite. And then we offer the bundled rate discounts and or just the initial discount promo price." He picked: all three shapes selectable, the saving shown as a total value, regular prices from the pricing sheet.
- **A promotion is a service plus a shape.** Initial price only; initial price plus a second service's first treatment free; or two services at the bundled monthly rate. "+ Add promotion" opens a builder for these (with "Write my own" for a hand-typed one). A built promotion joins the calendar's Promotions dropdowns and stays until deleted. The four the calendar started with keep their codes and meaning, so saved years, renames and edited lines are untouched.
- **Regular price per service** replaces the single regular price, prefilled from the Standard sheet's one-time new-customer prices in `app/src/admin/pricing.js`: Pest $199, Rodent $249, Tick, Flea & Mosquito $199 (used for Mosquito), Termite Inspection $199. Mole has no one-time price on the sheet, so it starts empty. A year saved with the old single price keeps it as Pest's.
- **Total value.** With a free second service and both regular prices known, the "Price" line ($39, not $199, $160 off) is replaced by "Value": "Get $448 of service for $39: pest control ($199) plus a rodent treatment ($249), free." The price paid is always in the line. If either regular price is missing, the old Price line shows and no value is claimed for the free treatment.
- **Bundled monthly rate** uses the Standard sheet's quarterly prices: the first service at its own monthly price (Pest or Rodent $49, Mole or Tick, Flea & Mosquito $69) plus the second as an add-on (Pest or Rodent +$20, Mole or Tick, Flea & Mosquito +$40), against the two bought apart. These numbers are written into the calendar file, so a pricing sheet change needs the same change there. ASSUMPTIONS for Isaac to confirm: Mosquito means the Tick, Flea & Mosquito program (not the +$30 Seasonal add-on); the rate quoted is quarterly service; the first service on a bundle is still the offer price. Termite Defense is a separate subscription with no add-on rate, so it is not offered in a bundled rate.
- Also: the remove ✕ on a market row sits left of the name.

## Marketing → Calls: call and lead names read as FieldRoutes sources
Isaac, Dec 9: "we need to map all the sources to sources in FieldRoutes. Do your best and leave the ones you don't know for me to map." Plaibook names a call or lead whatever Five9 or GoHighLevel called it (about 300 spellings since September); a sale carries one of FieldRoutes' 27 visible sources.
- **Order a name is read in:** Isaac's pick on the new Source mapping card (admin rule `callSourceMap`), then the same name as a FieldRoutes source, then a short list of call rules, then the lead-label rules the Marketing dashboard already uses (`ghlSourceMap`, `GHL_AUTO_RULES`), kept only when the channel they give is a FieldRoutes source. Nothing else is guessed.
- **Not lead sources:** lines customers call in on (Existing Customer, Loyalty, Service Pro or Sales Rep, Customer Care, current customers), Local Presence (a callback number, per Isaac, Nov 18), the Voice AI line, CRM and test lines. "Lead lines" now leaves these out by the mapping, where it used a name pattern.
- **Left not mapped on purpose:** [Deleted], RIDD Pest Control, Sales, Salt Lake, Premiere League, Division 1, Technician lead, Pest Net, PestBooker (a rep, not a source, and not a FieldRoutes source), Click-To-Buy, Spanish - New Customer, Main Office Number, Messenger, Unknown, Skill: Sales, Upsell, Email, Outbound, Text Message, YouTube Ads, Aktify, Other, Third Party, Inside Sale, Termite Upsell. They keep their own row, tagged "not mapped", until picked.
- **The page:** the three source tables add up by FieldRoutes source ("As named" shows the raw names). A merged row has no Plaibook close rate, since the rate cannot be added across names. The Source mapping card lists the month's names with calls, leads, what each reads as and how (Picked, Same name, Rule); admins pick from the FieldRoutes sources or "Not a lead source". The FieldRoutes list is the 27 visible sources read from FieldRoutes on Dec 9, plus anything in the live sources table.

## Media Plan: no CAC guardrails
Isaac, Dec 9: "I don't think we need a CAC guardrail for either here." His targets on a $750 ACV (new sales, one-times in, renewals out): total acquisition 60% ($450 a job) = marketing 40% ($300) + wages 15% ($112.50) + incentives 1%, leaving 4% for overspend. The two guardrail boxes on the CAC tile are gone, and so are the "over the guardrail" lines under the pulse; a guardrail saved earlier is ignored. The tile still shows actual against plan.

## Media Plan: the seasonal curve sits under the Media Plan box; the box loses two things
Isaac, Dec 9.
- "Put the seasonal curve underneath the media plan box cause that kind of dictates everything below it." The curve is now its own card, straight under the Media Plan box and above the Media calendar, with the monthly goal it produces. It came out of the Revenue plan card, which keeps the goal row and its totals. Projections only, as before.
- "Get rid of the fixed costs/month spot on the media plan box and get rid of the little description to the right of the media plan header." Both are gone. Fixed costs and their total are still in the Media calendar.

## Media Plan: the empty Offices prompt is hidden for now
Isaac, Dec 9: "you can get rid of this offices table for now. I'll come back to this in a bit." A plan with no offices no longer shows the Offices card ("No offices in this plan yet…", Start from the agency's office plan, Add office). Nothing about the math changed: with no offices the media pool follows the seasonal curve, as it did. A plan that already has offices still shows its office table, since those offices drive its numbers. To bring the prompt back, restore `officeCard` in the `calendar` list in `mktgPlanView`.

## Media Plan: the Revenue plan card is folded into the Media calendar
Isaac, Dec 9: "get rid of the revenue plan table, we should have that in the media calendar table above. Add a total at the bottom of the media calendar table." The Media calendar now ends with a Totals section: Total spend (fixed plus variable), All new revenue against the goal, and spend ÷ goal, by month with the year at the right. These are the same rows the Revenue plan card held, so no number changed. The Revenue plan card is gone in both Projections and Actuals; the monthly goal is also on the Seasonal curve card.

## Media calendar: one row per channel, the year beside the share, frozen header, Actuals as plan / actual / difference
Isaac, Dec 9 ("this is the chunk and meat of my entire job right here and I want to make sure we nail this"); he approved all eight changes proposed. No plan number changed: only what is shown, and in what order.
- **One row per channel on Projections.** The per-channel "Projected revenue" row is gone: it was spend × the ROAS benchmark on every row. Projected revenue is not repeated as a total either, because the new-revenue goal is the projection (per Isaac, Dec 1).
- **Columns are Channel · Share · the year · Cost · Jan…Dec.** The year's dollars sit beside the share. The Line column and the year column at the far right are gone. A second line (a share typed by month; Actual, Difference, Actual revenue) is named in the Channel column, indented under its channel.
- **Share and cost on one line.** "by month" sits beside the share box; the cost box and its unit are one line. The ROAS a typed cost works out to still shows under the box.
- **Channels sort by their dollars for the year, largest first.** Google Local Services stays first (it takes its share of the pool before the others). Left over is one row; the "Pool used" row is gone.
- **No sentences in the table.** The notes beside Fixed costs and Variable costs, "Comes out of the media pool" and "Joins at 0%…" are removed.
- **Frozen header and channel column.** The table scrolls inside its card once it is taller than about three quarters of the screen, so the months and the channel names stay in view.
- **Actuals.** Each line is plan, Actual (QuickBooks spend), Difference (actual less the plan to date: closed months whole, the open month by days gone) and Actual revenue (FieldRoutes new revenue, last-touch source). Only the Difference is coloured, and only when the actual is more than 10% off the plan to date: red over, amber under. Actual revenue per channel is no longer coloured, since there is no per-channel projected revenue to pace it against; all new revenue is still paced against the goal in Totals. A plan line with no actuals of its own (the second Google Ads line) shows on Projections only; its plan dollars are inside the first line's plan on Actuals, as before.
- Wages & incentives and the Offices table keep the older row builder (`group`); the calendar has its own (`cgroup`, `cTable`).

## Media calendar: a Total variable costs row
Isaac, Dec 9: "can you add a total variable costs row too like you did with total fixed costs." The row sits under the channels and above Left over: Google Local Services plus every channel in the plan, which is total spend less fixed costs. On the built-in 2027 plan it is $2,121,084, so Total fixed costs ($336,000) + Total variable costs = Total spend ($2,457,084), and Total variable costs + Left over ($272,916) = the Media pool ($2,394,000). On Actuals it shows plan, Actual and Difference like the other lines.

## Media calendar: no Spend ÷ goal row
Isaac, Dec 9: "you can get rid of the spend / goal row." Totals on Projections is now Total spend and New-revenue goal. The marketing spend ÷ new revenue percent is still the lever at the top of the Media Plan box. Actuals keeps its Spend ÷ revenue row.

## What the spend buys: by channel, and every channel now has a cost
Isaac, Dec 9: "that's one thing we really need to drill down on too is the amount of leads we are buying cause if we know that, we can back out how much revenue we SHOULD produce", then "the what the spend buys table needs help ... make similar edits just like you did with the media plan table."
- **Every per-lead channel has a cost.** A channel with no cost typed is read at LAST year's actual cost per lead for that channel: QuickBooks spend ÷ Pest AI leads over the months that have both (`mkpCplBase`, passed to `mkpCalc` as its third argument). A typed cost always wins; per-job channels (ElectGen) never take a per-lead cost; a channel with neither is still named as not counted. Before this, only DoLead and ElectGen had a cost on the built-in plan, so the table read 1,037 of 8,750 sales. This brings last year's cost back as the working value, where the Nov 25 change had removed it as a hint. Spend, shares and the budget do not move; leads bought, sales bought, each channel's ROAS and the "cost of scaling" figure now cover every channel.
- **In the Media calendar** the cost box shows last year's figure in grey until a cost is typed. The ROAS and scaled-cost notes under the box moved to What the spend buys, so calendar rows stay one line.
- **The table** is in the calendar's shape (same builder): Channel · Cost · the year · ROAS · Jan…Dec. Leads bought, one row per channel, most leads first (a per-job channel shows jobs); Total leads bought, Leads needed, Short or over. Then Sales the spend buys against Sales needed. Then Revenue the spend should produce (sales × contract value) against the New-revenue goal, Short or over. Shortfalls are red. The card opens unfolded and its header reads "<leads bought> of <leads needed> leads needed".
- A cost marked "· 2026" is last year's actual; "/ lead" is typed. Close rate is still the one blended lead-to-service rate for every channel.

## Wages & incentives in the calendar's shape; two cost-per-lead rows on What the spend buys
Isaac, Dec 9.
- **Wages & incentives** ("take a look at the wages and incentives table and do a similar thing") uses the calendar's builder: Cost · its setting · the year · Jan…Dec, with no Line column and no sentences. Each setting sits on the row it drives: the percent of goal on Wages, sales per rep on Reps needed, ramp weeks on Reps to start, the monthly stipend on Golden Phone and Loyalty Royalty. Competitions and Hit rate are named under Incentives. Totals: Total wages & incentives (new row, the same figure as the card's header), Total acquisition cost, and acquisition cost ÷ goal. Actuals shows plan, Actual and Difference; Incentives' plan on Actuals is the competitions plus the annual stipends, which is what the actual was already read against. No number changed.
- **What the spend buys** gains two rows under the lead totals ("how many leads do we need to buy with the variable spend channels that we have and what does my cost per lead need to be"): "Cost per lead the plan needs" = variable spend ÷ leads needed; "Cost per lead you are buying at" = spend on the per-lead channels ÷ the leads they buy, red when it is above what the plan needs. Leads needed is still every lead the goal needs at the one blended lead-to-service rate; it is not reduced for leads that arrive unpaid (Organic).

## Media Plan reads history: Organic counted, each channel at its own close rate, one 12-month window
Isaac, Dec 9: "we do need to account for organic. Use historical data to project how much organic revenue will bring in so that will help increase our ability to spend additional money." He also agreed to a close rate per channel.
- **One window (`mkpHist`).** The 12 closed months before the plan year starts, or before this month when the plan year is still ahead: a 2027 plan opened in December 2026 reads Dec 2025 – Nov 2026, so a half-finished month is never in it. This replaces the calendar-year read added earlier the same day for cost per lead. Everything comes from the same month reads as the Dashboard (`mklMonth`).
- **Cost per lead** by channel: QuickBooks spend ÷ Pest AI leads over months that have both. Used only where no cost is typed; shown as "· actual".
- **Lead-to-service rate by channel:** new sales ÷ leads, used only with 50 or more leads in the window and a rate of 60% or less (`MKP_HIST_MIN_LEADS`, `MKP_HIST_MAX_CLOSE`: a channel whose leads are barely tracked would otherwise read as a miracle). A channel without one reads at the plan's blended rate. `mkpCalc` takes it as a fourth argument; each channel's projected revenue, ROAS and the sales it buys follow its own rate. Leads bought do not change. The rate a channel is read at is in the hover text of its ROAS.
- **Organic and unpaid:** new revenue from every channel that had revenue and NO spend in the window (Organic, referrals and the like; the names are in the row's hover text). Projected at that same amount, plus a growth percent typed on the row (0% unless changed, saved as `orgGrow`), spread by the plan's seasonal curve. ASSUMPTION for Isaac: flat at the last 12 months until he types a growth.
- **What it changes on What the spend buys:** "Leads needed" becomes "Leads to buy" = (goal − Organic) ÷ contract value ÷ the blended rate, so the cost per lead the plan can afford goes up. Sales shows what Organic brings beside what the spend buys. Revenue adds Organic and a Total projected revenue row; Short or over is now total projected against the goal. With no history loaded (QuickBooks spend not in), Organic shows a dash and nothing is taken off the goal.
- Not changed: the budget, shares and spend; the goal; the Media calendar; wages (reps still close Organic sales, so Reps needed stays on all sales).

## DECIDED, NOT BUILT YET: what counts as new revenue, ACV, and an upsell
Isaac, Dec 9, while reconciling the app's new revenue against FieldRoutes. Nothing in the app changed with this entry; it records the rules so the build follows them.
- **New revenue** is every sale by source except the renewal sources. Upsells count as new revenue ("upsells CAN count so ticket items and addons can count").
- **ACV does not include upsells** ("for acv, upsells don't count. for new revenue though, they do").
- **Package or upsell** is decided by when the add-on went on: added the SAME DAY as the sale = part of the sold package, counted toward that sale, its source and its ACV; added LATER = an upsell, counted as new revenue on its own line so it does not inflate the original sale's contract value or ACV.
- **What exists to build it from:** `add_ons` (one row per subscription and add-on, with `added_at`, `initial_amount`, `recurring_amount`, who was credited), loaded in the app as `state.addOns`; and the `sales` rows with `sale_kind = 'upsell'` that the add-ons sync writes.
- **To verify before building (do not assume):** whether FieldRoutes' subscription contract value, which the Marketing new-revenue figure sums today, already includes add-on lines on the recurring ticket, and whether it moves when an add-on is put on later. If it does, later upsells are already inside today's new revenue and ACV, and adding them again would double count.
- **Still open from the same reconciliation:** the app also limits new revenue to Office Staff sellers and to sales whose initial is booked or done. Isaac has not changed either; the reconciliation is to show how much each removes, by channel, before he decides.

## Confirmed: Office Staff is the only rep type whose sales are inside-sales new revenue
Isaac, Dec 9: "office staff is only rep type that contributes towards new revenue for inside sales." The Office Staff seller rule on Marketing new revenue stays as it is. In the reconciliation against FieldRoutes it is an expected difference, not something to fix. What is left to explain by channel is the "initial booked or done" rule, the sold-date against created-date difference, and anything that fits neither.

## Confirmed: a sale counts when its initial is pending or serviced
Isaac, Dec 9: "initial booked or completed is correct. Technically pending/serviced is the way FieldRoutes puts it but that's essentially the same thing." The rule on Marketing new revenue stays as it is; "booked or done" in the app's wording is FieldRoutes' pending or serviced. With the Office Staff rule also confirmed, both are expected differences in the reconciliation against FieldRoutes. What is left to explain by channel is sold date against created date, and anything that fits none of the three.

## Media Plan box: Wages % and Incentives % levers; cost of scaling is off
Isaac, Dec 9: "on the top of the media plan, we need a wages % box and an incentives % box. Get rid of the cost of scaling, I like this in theory but I don't think we have a good way to do it currently so I'll come back to this at some point."
- **Wages** and **Incentives** are levers in the Media Plan box, each a percent of new revenue with the year's dollars under it (15% and 1% unless changed; `labor.comm`, `labor.incPct`). Wages is the same setting as the box on the Wages row of Wages & incentives. Incentives % is the incentives budget inside the plan's CAC on the Pulse tile. The Incentives row of the Wages & incentives table is still built from the competitions themselves (prize pools, per-rep prizes, hit rates), as decided Dec 1, so that table does not move when the percent changes.
- **Cost of scaling is off.** The lever is gone and `MKP_SCALE_RISE` is 0 (it was 0.15: a channel's cost per lead read 15% higher each time its planned spend doubled over last year's). Every channel now reads at its cost as typed, or its actual, whatever it is planned to spend. On a plan where a channel is planned above last year's spend, leads bought and that channel's ROAS go up slightly compared with this morning. The code that applies a rise is left in place; set the constant back to bring it back.

## Seasonal curve card fits without a horizontal slider
Isaac, Dec 9: "can you fit the seasonal curve table so it doesn't have a horizontal slider." The card now uses the Media calendar's table: the year total is on the left, beside the row name, and the extra column at the far right is gone. It is exactly the calendar's width, so there is nothing to scroll, and its month columns sit directly above the calendar's. Same two rows (the curve to type, the goal it produces), same warning when the curve does not add to 100%.

## Media Plan: the goals sit under the seasonal curve
Isaac, Dec 9: "move the totals rows under media plan table under the seasonal curve table so we can see total new revenue goal, spend goal, wages goal, incentives goal there." On Projections the Seasonal curve card now reads: the curve, New-revenue goal, Marketing spend (fixed + variable, as planned in the calendar), Wages and Incentives (the percents in the Media Plan box, of each month's goal; admins only, like the wages table). The Totals section at the foot of the Media calendar is gone on Projections; the calendar ends at Total variable costs and Left over. Actuals has no curve card, so its Totals (plan, Actual, Difference) stay at the foot of the calendar.

## Media Plan tables: cost moves to What the spend buys; that table and Wages & incentives are trimmed
Isaac, Dec 9.
- **Cost column** ("under the media plan, get rid of the cost column. Move that to the what the spend buys table so it cleans up the media plan table a bit but then we can still use it"). The Media calendar is now Channel · Share · the year · Jan…Dec. Each channel's cost per lead (or per job) is typed in the Cost column of What the spend buys, where it is used; an empty box shows the channel's actual from the last 12 closed months in grey. A fixed cost's "/ mo" box, which sets every month at once, moved into the calendar's Share column. The calendar's rows are built four columns wide like the other tables and the fourth is taken out (`noCost`), with the three left sharing the same total width so months still line up across the tables.
- **What the spend buys** ("sales the spend buys can just be bookings. I'm also a little lost with a few of the tables here if you could simplify this down a bit more"). "Sales" is "Bookings" throughout. Under the channels there are ten rows instead of fourteen, with names that fit: Leads (Leads bought, Leads needed, Cost / lead needed, Cost / lead actual), Bookings (From spend, From organic, Needed), Revenue (Projected, Goal, Short or over). Removed: the leads "Short or over" row and the separate "Revenue the spend should produce" and organic revenue rows (both are in the hover text of Projected). No number changed.
- **Wages & incentives** ("this also still looks a bit messy"). The empty fourth column is gone, names have room to read in full, the dashes in empty cells are gone, and the WAGES / INCENTIVES / TOTALS heading rows are replaced by the shaded Wages, Incentives and total rows. Same rows and numbers.

## Media Plan: competition budgets window, acquisition totals under the curve, Pulse without descriptions
Isaac, Dec 9.
- **Competition budgets** ("click on the competitions here and make edits to the competition budgets from this view cause this is where we will know how much we have available to spend"). Each competition name in the Competitions row of Wages & incentives opens a window: the incentives budget (the Incentives percent of the goal), what is planned (competitions plus the annual stipends) and what is left, then one row per competition with its prize to type, who it is paid to (reps or departments), its hit rate to type, and its cost. A prize typed here is saved on that plan year only (`labor.comps`), replaces the sheet's figure in the projection, and can be reset; the competition calendar and its rules are not touched. A name whose prize was changed shows in the accent colour.
- **Acquisition totals** ("if these are relevant under the seasonal curve, move them there otherwise get rid of these under the wages and incentives table too"). Total acquisition cost and Acquisition cost ÷ goal moved under the seasonal curve, where they add the rows above them: marketing spend + wages + incentives at the percents in the Media Plan box, the same basis as the plan CAC on the Pulse tile (51.1% on the built-in plan). The three total rows are gone from the foot of Wages & incentives on Projections; its header still carries the wages and incentives total. NOTE: the curve card's Incentives is the percent of goal, while the Wages & incentives table costs incentives from the competitions themselves, so the two incentive figures differ by what is left to spend. Actuals keeps its totals in the wages table.
- **Pulse** ("you can get rid of the descriptions in these cards for now"). The line under each figure and the note beside the title are gone; each figure's line is its hover text.

## Media Plan box: Marketing spend ÷ new revenue moved two places right
Isaac, Dec 9: "bump marketing spend % over to the right 2." The levers now read: New-revenue target, ROAS benchmark, Average contract value, Marketing spend ÷ new revenue, Lead → service rate, Wages, Incentives. Order only.

## Seasonal curve card: the Acquisition cost ÷ goal row is off for now
Isaac, Dec 9: "get rid of that row then it shouldn't be there. I'll add it back later" (he picked the Acquisition cost ÷ goal row when asked which). It read 52.0% on his plan where the three percents in the Media Plan box add to 56%: Marketing spend in that card is what the channels are given ($2,519,344, 36% of the goal), not the whole 40% budget ($2,800,000); the $280,656 between them is the Media calendar's Left over. Total acquisition cost stays. When the row comes back, decide first whether it should be read against the assigned spend or the whole budget.

## Media Plan tables: the month header follows the page; the Seasonal curve card has two leading columns
Isaac, Dec 9.
- **Header** ("under media calendar can you have that header scroll through to variable costs too so I can still see the months"). The header row of each Media Plan table (Seasonal curve, Media calendar, What the spend buys, Wages & incentives) now stays under the bar pinned at the top of the page while you scroll down its table, and lets go at the table's last row. The cards clip their contents, so a CSS sticky header only sticks inside the card; `_mkpHeadFollow` moves the header row on page scroll instead (one listener, set up once; it finds the pinned bar by looking at what is at the top of the screen). The tables no longer scroll inside their cards.
- **Columns** ("can you clean these columns up"). The Seasonal curve card had two empty columns left over from the shared row builder. They are taken out (`dropCols`), leaving Line and the year, and their width goes to the names. The months still line up with the tables below.

## Office Staff Revenue Pacer: a week total box, the year beside the big number, fewer words
Isaac, Dec 10: "instead of having this week small above the cards, add a total card at the end for new revenue and renewal revenue. Get rid of the over today's $811 pace and the to today's $2,240 pace description and then move the year pacer to the right of the today."
- The small "This week $… of $… needed · … days left" line above the day boxes is gone. The row of days ends with a **Week** box holding the week's total, filled sage once the week's goal is in; its hover text has the goal, what is left and the days left.
- The words after the signed gap ("over today's $811 pace") are gone; the signed gap itself stays beside the big number.
- The **Year** line moved from the foot of each stream up beside the big number.
- Office Staff only (`office: true` on the department pacer card). The door-to-door, technician and team pacers draw exactly as before; no number or rule changed anywhere.

## DECIDED, NOT BUILT YET: scorecards — Accuracy folds into Call Audits, Indicators takes its place
Isaac, Dec 10: "we are going to make one last change to performance scores. We are going to move call audits and accuracy into the same thing. We are replacing accuracy with Indicators. I will provide the benchmarks for what reps SHOULD be doing but you can reference the tv display metrics and the conditional formatting there ... as a start for building it out for inside sales. I will do the same thing for loyalty too." Nothing in the app changed with this entry.
- **Weights (Isaac's):** Close % 35, Call Audits 30, Indicators 25, Attendance 10. (Today: 35 / 30 / Accuracy 20 / 15, in `SCORECARD_DEFAULT_TEMPLATE` and `SCORECARD_LOYALTY_DEFAULT_TEMPLATE`, `app/src/indicators/indicators.js`. A template saved in the app overrides the defaults, so the build has to handle saved templates too.)
- **Indicators to start from, Inside Sales** — the TV display's tiles and bands (`app/src/competitions/tv-board.js`, `band(value, redBelow, greenAt)`): Avg initial red under $80, green $100+; Avg recurring red under $60, green $70+ a month; ACV red under $600, green $700+; Multi-year % red under 50%, green 60%+; Rec mix red under 80%, green over 90%; Signed agreement green only at 100%; Auto Pay % green only at 100%. Isaac will send the real benchmarks; Loyalty's indicators are still to come from him.
- **ASSUMPTIONS, not yet confirmed by Isaac** (he gave the weights and left these three unanswered):
  1. *Scoring.* Each indicator slides like the close-rate zones: at or above its green line 100, at its red line 75, straight line between and below; the Indicators score is the plain average of the indicators that have data.
  2. *Accuracy lines.* All four manual checks (subscription setup, autopay, doc signed, initial scheduled) become an Accuracy section of the call audit, even though autopay and signed are also measured on every sale by Indicators. The section's weight inside the audit is not set.
  3. *Start month.* January 2027. December 2026 and earlier keep Call Audits and Accuracy exactly as reviewed; scorecards feed promotions, so no reviewed month moves.
- **What the build touches:** `getScorecardTemplate` (needs to know the period), `callAuditRollup` and the audit form and rubric (`SCORECARD_CALL_RUBRICS`), the review screens and the scorecard board (`app/src/admin/scorecards.js`, `scorecard-board.js`), a per-rep, per-month version of the TV display's indicator math, and anything that reads the Accuracy score for promotions.

## Live competitions show on the Office Staff dashboard
Isaac, Dec 10: "I just really want competitions to be like top of mind ... Once a competition is LIVE, those competitions make their way on to the sales dashboard so they are visible to the reps. So RIDDMAS would be visible right now." Competitions keeps its own tab; nothing moved.
- A competition is live from its start date through its end date on the Office Staff competition calendar (`OFFICE_COMPS`, `officeCompDates`). While it is, a card for it sits at the top of the Office Staff dashboard, above the Revenue Pacer: a LIVE tag in the competition's colour, its name, where it is (day, week or month of how many), when it ends, and for a day-by-day competition today's target and prize (10 Days of RIDDMAS: "Today: 1 new sale > $1,000 ACV · 25,000 RC"). On a weekend a day-by-day competition shows how many days are done and no target. Clicking the card opens that competition in the Competitions tab.
- A rep sees their own department's; an admin sees Inside Sales and Loyalty side by side. When nothing is live, nothing shows.
- Nothing is scored on the card: it reads the calendar only. Door-to-door and technician dashboards are unchanged.

## "10 Days of RIDDMAS" is now "RIDDMAS"
Isaac, Dec 10: "lets rename 10 days of riddmas to just RIDDMAS." The name changed on the competition calendar (`OFFICE_COMPS`), which is what the Competitions tab and the live card on the dashboard show, and on the Media Plan's competition list (`MKP_COMPS`). Its key, dates, daily targets, prizes and cost are unchanged; it still runs ten working days.

## Office Staff competitions page: no heading, a year dropdown, a trailing week, and finished competitions lock
Isaac, Dec 10: "get rid of the competitions and live progress on your active competitions section. Also the arrows, we should just change that to a dropdown that shows the year. Once a competition finalizes, we need to lock the information for that competition. I can set the rules for everything but everything is based on accounts that get serviced. We generally give a trailing week on everything from the competition ending to get accounts serviced to hit the metrics."
- **Heading.** The "Competitions / Live progress on your active competitions." block is gone for Office Staff roles and admins. Door-to-door and technician roles still see it (their pages are not being changed).
- **Year.** The two arrows are a dropdown: 2026, when the calendar began, through next year.
- **After a competition ends:** TRAILING WEEK for 7 days (`OFFICE_COMP_TRAIL_DAYS`), with the date it goes final beside its dates, then FINAL. "Done" is no longer used.
- **Lock.** When a competition goes final, its name, dates, rules and prizes for that year and department are saved as they stand (admin rule `officeCompFinal`), and its card is drawn from that copy from then on and reads "FINAL · LOCKED". A later rename, prize change or rule change never rewrites a finished year. The copy is written the first time an admin opens the page after it goes final. NOTE: the five 2026 competitions that ended before this was built are locked as they read on Dec 10 2026, not as they read while they ran.
- **Not built:** scoring. Nothing here knows which accounts were serviced, so the lock covers the competition's information, not results. When results exist they should be frozen at the same moment.

## Office Staff competitions page: a back button, and every card on one row
Isaac, Dec 10.
- **Back** ("i also need like a back button. so if they click on the competition they can click back to the sales dashboard"). Opening the page from a live competition card on the dashboard shows "← Dashboard" at the left of the page's header; it returns to the view they came from. It is not shown when the page is opened from the menu.
- **One row** ("make those cards small enough so they all fit on one row too and then you can just make them vertically taller"). The seven cards (six competitions and the annual prize) sit on one row at about 185px each on a full-width screen and are as tall as their text needs; on a narrower screen they wrap. In each card's coloured header the name is on its own line, whole words only, with the status tag under it.

## Office Staff competitions: a new colour palette and tighter wording
Isaac, Dec 10.
- **Colours** ("can you think of a better color palette for these competitions?"). The sheets' colours (Dec 1) included a grey-brown, two near-identical ambers and a pink too dark for the black lettering. Now one hue each, round the colour wheel in calendar order: RIDDTOPIA violet #A990E0, RIDD MADNESS blue #62A6EC, LAS RIDDAS teal #35BDB2, RIDDMANIA coral #F0705F (both departments), RIDDTOBER FEST orange #F2923C, RIDDMAS green #3DBA6C, Golden Phone gold #F2C230, Loyalty Royalty pink #E8679B. The black lettering has a contrast of at least 5.5 to 1 on every one. The LIVE tag on the dashboard card is black on the colour (it was white).
- **Wording** ("can you clean up the description where you can?"). Blurbs are one short line. Removed from the cards because the page already says them: the trailing-week lines (every competition now shows TRAILING WEEK and its final date), RIDDMANIA's seed-round and bracket-size lines (both are printed on its card), and lines that only restated the blurb ("Work together to beat the other team(s).", "Harder bets carry bigger multipliers."). The sentence beside the page title is gone. No scoring rule, limit or prize was changed. Competitions already locked as final keep the wording they were locked with.
- **RIDDTOPIA.** Isaac does not like the bingo cards and wants a different competition for January 2027; ideas were given in chat. Nothing about RIDDTOPIA's mechanics changed here.

## The competition cards are Office Staff's Competitions page
Isaac, Dec 10: "you still show the tabs at the top here with the competitions. I think the better way is to ACTUALLY take them to the competitions tab so don't show these. But this new view you just made should be the new competitions view for office staff and frankly for sales rep competitions too."
- **The live card on the dashboard now opens the Competitions tab itself** (view `nrla`), where it used to open the older page that lives under the Sales tabs. "← Dashboard" still takes them back.
- **For Office Staff, the Competitions tab IS the year of cards.** The poster landing with one button per competition is no longer in front of it. The page does not wait behind "Loading the competitions…" either, since the calendar needs none of the shared sales data.
- **Inside Sales League** is not on the calendar; it keeps its own page, opened from an "Inside Sales League" button on the cards page, and its "← Competitions" returns to the cards.
- **Sales Reps and Technicians are NOT changed.** Isaac's standing instruction is not to touch their pages while another developer works on them; he said the cards view should become the Sales Rep view too, and that is waiting on his go-ahead and on what the Sales Rep competitions and their calendar are.

## 2026-12-09 — Office Staff pacer: the Week box is the same light box on both pacers
Per Isaac ("i like how you have the renewal week in like a light green do the same thing for new revenue week card"): the Week / Total box no longer fills dark when the week's goal is in. It is the light box on New revenue and Renewal alike; a week that hit its goal keeps the sage outline.

## 2026-12-09 — Office Staff pacer: no "% of goal"; what is left to go sits in its place
Per Isaac ("just get rid of the % of goal and move the to go today numbers to the left of that"): the "27% of goal" text (it was the share of the selected range's goal, so today's goal on the Today view) is gone on the Office Staff pacers. The "$X to go today" / "$X / work day" text moved from the right end of the big-number row up to that spot, left of the verdict chip. Other pacers are unchanged.

## 2026-12-09 — Scorecards: Indicators replace Accuracy for Inside Sales, from January 2027
Per Isaac: "We are going to move call audits and accuracy into the same thing. We are replacing accuracy with Indicators." Weights he set: Close % 35, Call Audits 30, Indicators 25, Attendance 10. Benchmarks: the TV board's bands; "i see red and green, everything in between would be yellow. Signed agreement and auto pay % is the only one where its just red or green though cause its just 100%."

BUILT
- `scorecardTplFor(tpl, period)`: the template a month is scored with. Months before `SCORECARD_INDICATORS_FROM` ('2027-01') and Loyalty are returned untouched, so nothing already scored moves. From January 2027 the Inside Sales template (the one with Close %) has Indicators in place of Accuracy at 35 / 30 / 25 / 10. The saved template is not rewritten. Applied inside `computeScorecardScore`, the saved weights, the scorecard modal, the review steps, the per-meeting score boxes and the board's section rows.
- `SCORECARD_INDICATOR_BANDS`: Avg initial red under $80 / green at $100; Avg recurring $60 / $70; ACV $600 / $700; Multi-year % 50 / 60; Rec mix 80 / above 90; Signed agreement 100; Auto Pay % 100.
- `scorecardIndicatorStats(rep, month)`: the rep's numbers for the month by the TV board's rules (initial pending or serviced, by created day; cancelled / NSF / not payable / reschedule / rejected out; add-on sales and 6 Brothers out; one-time out of the plan averages; renewals out of ACV, Multi-year % and Rec mix; Signed and Auto Pay over every agent sale). It is a second copy of those rules kept beside the board's, not a shared function: a change to the board's rules has to be made here too. Returns nothing while the FieldRoutes sales set has not loaded, so a score is never saved from half the data.
- Review: an Indicators step (each indicator, its target, the month's number in green / yellow / red, its score). From January 2027 the Call Audits step lists the accuracy checks under the calls.

ASSUMED BY CLAUDE — NOT ISAAC'S WORDS, EACH ONE A CONSTANT, TO BE CONFIRMED BEFORE JANUARY IS REVIEWED
1. Start month January 2027 (`SCORECARD_INDICATORS_FROM`). December 2026 and earlier keep Accuracy at 20 and Attendance at 15.
2. Indicator score: 100 at green, 75 at the red line, a straight line between, and (value ÷ red line) × 75 below. A 100%-only indicator scores 100 at 100% and percent × 0.75 short of it (98% signed = 73.5).
3. The Indicators score is the plain average of the indicators that have sales behind them; all seven weigh the same.
4. Inside Call Audits the call audit is 60% and the accuracy check 40% (`SCORECARD_AUDIT_CALL_SHARE`), the 30 / 20 they were worth apart. With only one of the two logged, that one is the score.
5. All four accuracy lines stay as they are, now under Call Audits.
6. Loyalty is unchanged until Isaac sends Loyalty's indicators.

## 2026-12-09 — Scorecards: next month is on the month list
Per Isaac ("show the following month just incase a tl once to get ahead on performance scores cause they can technicially audit scores in january for december IN december"): the Scorecards month list now starts one month ahead of today. January's table scores December, so a team lead can open it in December and start on it. The page still opens on the current month; the next month's review and coaching read "upcoming", as a future month already did.

## 2026-12-09 — Office Staff competitions: colours follow what each competition is a homage to
Per Isaac ("i dont like that cdolor pallete it needs to be manly"), with what each one is: RIDDTOPIA = Travis Scott's Utopia; RIDD MADNESS = March Madness; LAS RIDDAS = Las Vegas / gambling; RIDDMANIA = WrestleMania; RIDDTOBER FEST = Oktoberfest; RIDDMAS = Christmas; Golden Phone is made up. The pastel set is replaced with deeper colours picked from those themes (the picks are Claude's): RIDDTOPIA Utopia brown #8B5E3C, RIDD MADNESS court blue #1D5FB8, LAS RIDDAS roulette red #B3202A, RIDDMANIA steel #566579, RIDDTOBER FEST amber #C47A14, RIDDMAS pine green #1E6B45, Golden Phone gold #B8922E, Loyalty Royalty royal purple #5B3F9E.

## 2026-12-09 — Office Staff competitions: live hero on top, poster tiles under it
Per Isaac, after three mockups ("i actually really like the poster tiles from A but then i like the live hero. Lets do that combination"). The competition that is live is one large card at the top: its colour, LIVE and where it is (day 3 of 10), the name, today's target, dates and prize, and for a day-by-day competition the list of daily targets with today marked. When nothing is live, the next one up this year takes that slot with "starts in N days". Every competition is a small poster in a row under it (status, name, dates, top prize, the most a rep can win); finished ones are faded, the live one is ringed. The rules, bingo cards, bracket size and prize table that filled each card open in a panel under the posters when a poster is clicked. Final / locked snapshots, the trailing week, the year dropdown, the department switch and the back button are unchanged. No standings yet: nothing is scored until Isaac sets the rules on serviced accounts.

## 2026-12-09 — RIDDMAS (Inside Sales): day-by-day leaderboard; Day 5 is now the Pest or Rodent + Mosquito plan
Per Isaac: "we need a way for RIDDMAS specifically to show what reps are actually hitting these metrics each day can you add a third table with the leaderboard for each day ... we need to change day 5 to be a sell a pest or rodent + Mosquito plan which would be a pest or rodent base with a mosquito ticket item add on. I think you should be able to capture everything else on riddmas."
- Day 5 (Inside Sales) reads "Sell a Pest or Rodent + Mosquito plan · 25,000 RC" (was "3 outbound renewals"). Loyalty's Day 5 is unchanged.
- A table under the big RIDDMAS card: one row per active Inside Sales rep, one column per day. ✓ = the day's target is met on accounts that have been serviced (his rule: "everything is based on accounts that get serviced"); ● = met on what was sold, waiting on service; a count (3/5) = not met; RC earned on the right, with pending RC under it.
- Sales are the rep's own by created day, initial pending or serviced, cancelled / NSF / not payable / reschedule / rejected out. `warRoomCrmSales` rows now carry `_crmServiced` (serviced date present, or initial status Completed).
HOW EACH DAY IS READ — CLAUDE'S READING OF THE CARD, TO BE CONFIRMED BY ISAAC (the list is the comment above `RIDDMAS_IS_TARGETS` in competitions.js): "sales" counts new, renewal and one-time sales but not add-on tickets; multi-year = 18 months or more; ACV = the sale's contract value; Day 4 only is restricted to new (non-renewal) sales; Day 5 needs a recurring plan named Pest or Rodent with a Mosquito add-on on the same customer dated the same day (a bundled "Pest Mosquito" service name does not count); "PCI initial" is read as a pest initial (a non-renewal sale outside the services left out of Avg Pest Initial); Day 10 revenue includes renewals and add-ons.
NOT BUILT: Loyalty's table (its days run on saves); locking the results when RIDDMAS goes final (the rules lock, the table keeps reading live data).

## 2026-12-09 — Office Staff competitions: a leaderboard on every Inside Sales competition, from the FieldRoutes sales
Per Isaac ("each card i should be able to click on too ... try to wire up a leaderboard for each competition as best as you can and ill take a look at each. Leave riddtopia for us to change"; "the leaderboard should just be wired right up with field routes stats"). Clicking a poster opens its leaderboard above its rules. All of them read the same FieldRoutes sales set the dashboards use (`officeCompSales`): the rep's own sales by created day, initial pending or serviced, cancelled / NSF / not payable / reschedule / rejected out. "New revenue" is contract value of non-renewal sales with add-ons in; the figure shown is what has been serviced, with sold-but-not-serviced under it as pending. Nothing here pays anyone.
WHAT EACH SHOWS (Claude's reading of each card, for Isaac to check):
- RIDD MADNESS: new revenue by week and in all, by rep. Teams of two and close % are NOT in it (teams are picked by hand; close rate is only kept for this month and last).
- LAS RIDDAS: each week's multiplier metrics, green when met on serviced accounts, amber when met on sold: ACV over $850 (mean contract value of new recurring plans), new revenue over $25,000, more than 10 outbound renewals (source "Renewal - Outbound"), more than 3 Sentricon + Pest bundles (customers sold both that week; "new customer" is not checked). Close % and the wagers are NOT in it.
- RIDDMANIA: new revenue in the seed week with the seed it gives, each month, and in all. No bracket or matchups.
- RIDDTOBER FEST: new revenue by week, 1st / 2nd / 3rd each week, and the RIDDCOIN that pays (200,000 / 100,000 / 50,000).
- GOLDEN PHONE: new revenue for the year against the $750,000 minimum.
- RIDDTOPIA: none (being replaced). Loyalty: none yet (its competitions run on saves).
Results are not frozen when a competition goes final: a finished competition's board still reads today's data.

## 2026-12-09 — Settings → Permissions: one row per tab, what is inside opens under it
Per Isaac ("get rid of the descriptions here. Can we simplfy this down? I think we should have the initial permissions to each dropdown tab from the logo icon. Then from there, if they DO have the permissions, I can drill down by type from there on who can see what"). The sentence under the heading is gone. The page is one row per tab on the logo menu: Sales, Loyalty, Competitions, Indicators, Reporting, Pricing, TV Display, Settings, then Reach. A row with more inside (Sales, Indicators, Reporting, Settings, Reach) has an arrow that opens it. Inside a tab, a user type that does not have the tab is greyed out ("no tab") and cannot be ticked there, and the count is out of the types that have the tab.
SCREEN ONLY: no permission id, default, saved override or access check changed. Sales has no switch of its own (there is no "Sales tab" permission); its row shows how many user types have any Sales tab. "Reporting · Retention only" sits under Reporting but is not tied to the Reporting tab, because it is a separate way in. Any permission not placed under a tab still lists at the bottom so none can go missing.

## 2026-12-09 — RIDDMAS table: every cell opens its sales; drawn check and x; the hero lists only the daily targets
Per Isaac: "make all of these drilldowns so we can see their contributions to each day. Instead of a dot do a checkmark and then the x looks a little janky"; and "on the riddmas daily targets you can get rid of the send accounts and dates description cause we are automating this. you can just get rid of that whole bottom section."
- Clicking a rep's day opens the sales behind it under the table: customer #, customer, service, contract value, initial, term, serviced or pending, and whether it counts toward that day's target (sales that do not count are faded). Days that have not happened are not clickable.
- A day met on sold accounts still waiting on service is an amber check (was a dot); met and serviced is a green check; the x and both checks are drawn shapes, not typed characters.
- The big RIDDMAS card's right side is the ten daily targets only. The "Send the accounts and dates…" line and the Days 1–5 / 6–10 prize table under them are gone (the RC is on every day; "up to $375 a rep" is on the left). That line is off Inside Sales' rules; Loyalty keeps it, because Loyalty's days are not read automatically yet.
- `RIDDMAS_IS_TARGETS` now carries a per-sale `hit` test (the same rules as before), so the table and the drilldown agree by construction.

## 2026-12-09 — Competitions: Sales Reps and Technicians get the Office Staff page; the poster's type carries over
Per Isaac: "lets get rid of the built to break records view. Lets follow the same template we have for office staff for sales reps. And then the top post can always either be the current competition or if there is none live, the next upcoming competition is displayed next"; "sames for technicians i just need to get the competitions from josh on these first"; then "i do like the font and the vibes of the built to break records though so lets try to incorporate that into all the departments". (This is his go-ahead to change the Sales Rep competitions LANDING page; the "dont touch anything for technicians and sales reps" rule still stands for everything else, and no sales-rep competition board, scoring or rule was touched.)
- The "Built to break records" poster, its dropdown and Open button are gone. Sales Reps now land on: one big card for the live competition (else the next one scheduled, with "starts in N days"; no big card when nothing is live or scheduled ahead), then a poster per competition (status, name, dates). A poster opens that competition's own page, exactly as Open did. Dates and live / upcoming / final come from Settings → Competitions (`compOccurrences`).
- Admins keep the ★ default (a star on each poster) and the off-calendar competitions (buttons under the posters).
- Technicians: the same page, reading "No competitions yet." until their list comes in.
- From the poster, on all three tabs: the display face set large and tight for names, numbered mono labels ("01 / Live now", "02 / All competitions"), mono dates and chips, square corners.
- Sales-rep posters take their colours from a fixed list in calendar order (they have no colours of their own).

## 2026-12-09 — Sales Rep competitions: the big card fast-forwards to next year; off-calendar ones are posters on their own row
Per Isaac ("the big card for sales reps should still fast forward to the next competition in 2027 then. Also the off calendar competitions you can still have has cards just on its own row").
- A competition whose dates have all passed, with nothing later set in Settings → Competitions, is shown at its last dates moved on 52 weeks (same weekday), marked "est." — so once the season is over the page shows next year's line-up and the big card is the first one coming (Genesis, May 3 2027 est.). The estimate goes away as soon as real dates are set. Nothing is written to the schedule.
- Off-calendar competitions (admins only, as before) are posters on a row of their own.
- The posters are in date order.
NOT BUILT YET: the timeline with dates above the cards. Isaac asked for mockups first.

## 2026-12-09 — Competitions: the posters sit on a timeline (dates on one rail)
Per Isaac, after three mockups: "i like the dates on a rail but just have one rail across the top is all we need." On all three tabs the row of posters has one rail across its top: each poster's start date above it and a dot on the rail in its colour. The rail is dark up to today and faint after; a finished or live competition has a filled dot, one still to come a hollow one; the live one's date reads "· now". The off-calendar row has no rail. On a narrow screen the posters wrap and the rail continues on each line.

## 2026-12-09 — Competitions: the annual prize sits on its own row, off the date rail
Per Isaac ("golden phone should be on the next row down cause thats not on the date rail its just an annual competition"; "same would go for loyalty royalty"): Golden Phone (Inside Sales) and Loyalty Royalty (Loyalty) are no longer the last card on the timeline. Each is a card on a row of its own under it, labelled "All year".

## 2026-12-09 — Competitions pages: one left edge, one corner style; the Office Staff title is gone
Per Isaac ("can you make sure everything from a design perspective lines up? Like on the office staff, i think we can get rid of the inside sales competitions header since we can see that on the right hand side that inside sales is toggled").
- The "Inside Sales competitions · 2026" title is removed. The first section's label ("01 / Live now") sits in its place on the row with the League button, the department switch and the year.
- Everything shares one left and right edge: the big card, the RIDDMAS table, the rail, the posters, the all-year card and an opened poster's panel (measured the same on the page). The posters were set in 5px to make room for the live ring; the ring is now drawn inside the card instead.
- Square corners throughout: the big card, the RIDDMAS table, the opened panel and the header buttons, to match the posters. The orange stripe across the top of the big card is gone (it came from the old card style).
- Sales Rep posters are the same height as Office Staff's.

## 2026-12-09 — RIDDMAS table: a rep's day opens in a pop-up box
Per Isaac ("instead of doign a table dropdown do a pop up box instead"): clicking a rep's day opens its sales in a pop-up over the page, not in a panel under the table. Same contents. It closes on the x, a click outside it, or Esc.

## 2026-12-09 — RIDDMAS: an upsell counts as a sale
Per Isaac ("on day 1 you have jason borup at 0/5. He had ONE upsell, 158225. Upsells count too for a sale"). Add-on tickets (the app's upsell rows) were left out of every count; they now count as sales, on any day whose target they meet (so on "5 sales" every one counts; on the others only if the upsell itself fits, e.g. contract value over $850). An add-on goes on an account that is already a customer, so it is treated as serviced (Claude's reading, not Isaac's words). Day 5 (the Pest or Rodent + Mosquito plan) and Day 8 (pest initial) still need a base plan, not an add-on alone.
NOT VERIFIED AGAINST LIVE DATA: that the upsell on #158225 now shows for Jason. It will only if that upsell is in the app's sales as his (credited to him by the add-ons sync or logged by him).

## 2026-12-09 — Competition pages take the landing page's look; teams that sit out are left off sales rep boards
Per Isaac ("can you look at all of these competitions now and follow the same vibe and display for what we just set up for the main competition screen?"; "the sales reps, office staff, and technician tabs at the top get a box when i click into one of these competitions which we need to fix"; and on King of the Hill: "spencer thompson was a termite tech. I think i just need to assign him to the termite tech team so we can exclude him. Termite techs dont belong in sales rep competitions although their rep type is sales rep still").
LOOK (style only; no board, score or rule changed)
- Every competition's own page (each Sales Rep competition, the off-calendar ones, the Inside Sales League) opens with the same band as the landing page's big card: the competition's colour, a status chip (Live · day N of M / Starts in N days / Final / Off-calendar), its name in the display face, its dates. `compPageHero`, styled by class in app.css so plain mode leaves it alone.
- The boards under it are still the plain tables (plain mode stays, per Isaac Sep 2026), now with square corners, mono table heads and titles in the display face.
- The Sales Reps / Office Staff / Technicians tabs no longer get boxes on a competition page (plain mode was styling them as buttons).
- Poster colours and "where a competition stands today" are now one shared pair of functions (`compPosterColor`, `compWindowToday`) used by the landing page and the bands.
TEAMS THAT SIT OUT
- A rep whose team is switched to "Sit out of the competition" in Settings → Teams is left off King of the Hill and off the plain revenue boards (Genesis, The Greatest Day in D2D, PR Week, UNKNWN, Team Week). King of the Hill had no team exclusion before. This is applied to what is shown: the frozen 2026 King of the Hill copy is not rewritten, so switching the team back restores the board exactly.
- The scored competitions (NRLA, Top Gun, Spring Cleaning, The Arena, Kobe Week) keep their own existing excluded-teams switch and were not changed.
- For Spencer Thompson to drop off, Isaac still has to put him on the termite team and have that team's "Sit out of the competition" switched on. Nothing was assigned or switched by Claude.

## 2026-12-09 — Competitions timeline: a star where today is
Per Isaac ("on the date rail, put a star of 'Where we are at today' in the year"). An orange star sits on the rail where today falls: in the stretch that starts at the last competition already begun, as far along as today is between that start and the next competition's start (for the last one, its own end). The rail is dark up to the star and faint after it. No star before the first competition of the row (Sales Reps today, whose cards are next year's estimated dates), or when another year is picked on Office Staff.

## 2026-12-09 — Sales Rep competitions: Genesis is renamed No Bad Days
Per Isaac ("we are changing the sales rep competition to No Bad Days"; asked which one, he picked Genesis). Display name only: the id stays `genesis`, so its dates in Settings → Competitions, its place first in the season and anything saved against it carry over. No dates, rules or scoring changed.

## 2026-12-09 — Kobe Week is automated: the rep's last full week of knocking (from 2027)
Per Isaac: "for kobe week, we are going to automate this competition too. the definition is it is their last FULL week of knocking ... we have the data to catch when a rep's last full, sunday-saturday knocking week was. If a rep sells the following week on like a monday or tuesday or wednesday, etc, you would just point to their last FULL week of knocking where they sold at least 4 of the 6 days."
- `kobeLastFullWeekCompute` (packages/engine/src/30-competitions.js): each rep's Kobe week is the latest Sunday–Saturday week of the year in which they sold on at least 4 (`KOBE_FULL_WEEK_DAYS`) of the six days Monday–Saturday. A later week with fewer selling days is ignored. The number to beat is their best week BEFORE that week, floored at $7K rookies / $10K vets as before. Earned when the Kobe week's revenue beats it. Same sales as before: D2D, Pending/Serviced, Last Resort out, Passed Audit (or the Serviced toggle).
- The page under this rule: the Kobe Week column shows the week it picked and how many days were sold; the separate "Last Full Week" second-chance column is gone (it is the competition now); no fixed dates on the masthead.
- WHEN: from the 2027 season (`KOBE_LAST_FULL_FROM`). 2026 keeps the fixed Aug 3–8 week it was run and frozen under; nothing about 2026 is recomputed or re-saved. Admins get a Rule switch on the 2026 page to SEE the new rule on this year's sales (a look only, nothing saved).
CLAUDE'S READING, TO BE CONFIRMED: a "selling day" is a day with any Pending/Serviced D2D sale, whatever its audit result or initial price (it shows they were out knocking), while revenue follows the audit basis; Sunday is not one of the six days; a week counts as soon as it has four selling days, without waiting for its Saturday.
NOT BUILT: freezing the final board under the new rule (the 2026 auto-freeze keys off the fixed week); the Best Weeks PDF still uses the fixed-week numbers.

## 2026-12-09 — Competitions timeline: the star shows before the season too
Per Isaac ("im not seeing the date rail star on sales reps tab"): when today is before the first card on the rail (Sales Reps out of season), the star sits at the very start of the rail and the first card's dot moves in beside it.

## 2026-12-09 — Sales Rep competitions: a year dropdown
Per Isaac ("on sales reps its not showing me the past year dropdown option to look at 2026"). The Sales Reps page (and Technicians, once it has competitions) has the same year dropdown as Office Staff, on the right of the first row. It opens on the season that is live or coming next (2027 now) and lists every year a competition has dates for. A past year shows the dates each competition really ran, as FINAL, with no big card; the posters still open each competition's page.

## 2026-12-09 — Competitions: an add-on bought through the PestBooker portal is not the rep's upsell
Per Isaac ("161462 was not sold by sean, this was an add on from the pest booker portal ... lets make sure we are only flagging upsells if they are assigned to the rep").
WHAT WAS FOUND (read-only, FieldRoutes mirror + the app's own rows): customer #161462 bought Rodent through the portal on Dec 7 2026 at 5:58am — FieldRoutes subscription #198765, sold by "Pest Booker" (employee 19917), added by the FieldRoutes API user. Sean Hernandez sold that customer's Pest 6 in June (#173095). The add-ons sync logged the add-on that went onto #173095 as an upsell row credited to Sean ($240, "Rodent Initial", pending audit, not paid).
THE FIX (Office Staff competition boards only — `officeCompSales`): an upsell row is left out when the same customer has a FieldRoutes sale by PestBooker or another system account (`FR_SYSTEM_NAME_RE`) within a day of it. Three upsell rows match today: #161462 (Sean Hernandez), #171433 and #148616 (Andrew Peterson). The other twelve portal add-ons were already credited to nobody.
NOT CHANGED, FOR ISAAC: those three rows are still in the reps' Sales / Pay as their upsells (none paid yet). The competition filter does not touch them. Why the add-ons sync credited them to a rep is not confirmed — either FieldRoutes sets the line's Commission To to the account's sales rep when PestBooker adds it, or the line has no Commission To and the sync fell back to the item's employee. The sync lives in netlify/ (Isaac's review path).

## 2026-12-09 — Sales Rep competitions: a poster opens its board under the posters, on the same page
Per Isaac ("the sales reps competitions when i click on a card opens like another page whereas with the office staff, it just shows the tables on the bottom of the main page. Lets follow the office staff template instead"). Clicking a Sales Rep poster (or Open on the big card) keeps the landing page where it is, outlines that poster, and shows the competition's board under the posters, with its name and an x. Clicking the same poster again, or the x, closes it; another poster swaps the board. The "← Competitions" button and the coloured band that the separate page had are not drawn there (the page above already has both). The Inside Sales League keeps its own page.
HOW: `viewNrlaPublic` now draws the old page twice (`_viewNrlaPublicPage`): once as the landing page, once as the board with `state._compsEmbed` set, and puts the board under the landing page. No board, score or rule changed.
NOT BUILT: the restyled boards. Isaac asked for mockups first (six styles sent: NRLA, the revenue boards, Spring Cleaning, The Arena, Kobe Week, King of the Hill).

## 2026-12-09 — Competition boards rebuilt on one board kit (Sales Reps and Office Staff)
Per Isaac, after six mockups ("yeah sure build this out i like this better than what we have currently"; then "follow a similar trend for office staff too").
THE KIT (`cb*` in nrla-and-comps.js): a podium for the top three, ranked rows on a grid, one stacked bar for passed / pending / failed revenue where there were three columns, numbered mono labels, square corners. It only draws: every board hands it the numbers it already had. It sits in a `.cb` box that the Competitions page's plain mode skips (each plain rule in app.css now ends `:not(.cb):not(.cb *)`).
REBUILT
- NRLA standings: podium for the top three seeds; Seed · Team · W–L · PRA · Revenue sold (bar) · Passed · ACV · Accts, and the RIDD total row. 13 columns became 8. Every drill-down is kept: the bar's segments open passed / pending / failed accounts, the line under it opens everything sold, Passed opens passed, the team name opens its reps. The Standings / By round switch and the round dropdown are in the section label row.
- NRLA rep leaderboard: the same row, bar scaled against the top rep; the team filter, round filter, team-total row and click-through to the team's reps are kept.
- The plain revenue boards (No Bad Days, The Greatest Day in D2D, PR Week, UNKNWN, Team Week): podium + ranked list. STILL RANKED ON EVERYTHING SOLD IN THE WINDOW, as before; the bar only shows how that revenue splits by audit.
- King of the Hill: the king at the top of each hill (name, day's passed revenue, date, accounts, See the accounts); chasers as bars against the king's day with the dollar gap. Lock / prize line kept; the long passed-audit explanation is its hover text.
- Kobe Week: one bar per rep with a notch at the number to beat; the week picked and days sold under it (new rule) or Kobe week and last full week (2026 rule). Sort, team scope and search kept. The To Beat and Pace/Day columns are folded into the row.
- Office Staff boards (RIDD Madness, Las Riddas, RIDDMANIA, RIDDTOBER Fest, Golden Phone / Loyalty Royalty when it has a board): podium + the same ranked rows. Same numbers as before.
NOT REBUILT YET: Spring Cleaning (the scorecard), The Arena (round by round), Top Gun, NRLA's By round view, prize table and bracket, Mystery Boxes, Avg Pest & Raffle, the Inside Sales League, and the RIDDMAS day table (already its own design). They still show as the plain tables.
NO SCORE, RANK OR RULE CHANGED. Checked in the demo with made-up D2D sales, not against live data.

## 2026-12-09 — Competitions remembers the tab across a refresh
Per Isaac ("every time i refresh competitions it defaults to sales reps can you have it stay on the tab i was on"). For admins (the only ones with the tabs), the Sales Reps / Office Staff / Technicians tab last clicked is kept in this browser and reopened after a refresh; so is Inside Sales / Loyalty on Office Staff. Kept per browser (localStorage), not synced. Reps are still pinned to their own type.

## 2026-12-09 — Sales Rep boards: Top Gun, Spring Cleaning, The Arena, NRLA order, Kobe sort, off-calendar card size

Per Isaac: "the top gun table looks like it didnt update", "same with spring cleaning", "last man standing competition
looks like it totally broke too", "kobe week should also be by closest to complete, not alphabetical by rep as the
default sort", NRLA "bottom tables are actually the most important too and should be at the top under 01 final seeds",
"the off calendar competitions should be the same size as the all competitions section".

- Top Gun, Spring Cleaning scorecard and The Arena are drawn with the board kit. Only the drawing changed:
  `topGunCompute`, `springCleaningCompute` and `lastManStandingCompute` are untouched, and every drill-down, the
  survivors poster and the pending-revenue button are still there.
- The Arena: one row per rep, one column per round (last six), figure = that round's qualified revenue (passed +
  pending), struck through on the round that took the rep out. Reps eliminated before the latest round are folded
  behind "Show all N eliminated"; search still finds them.
- NRLA order is now: seeds, final standings and prize pool, matchups, standings, rep leaderboard. The prize strip only
  shows before placements exist (the prize table says the same thing after).
- Kobe Week chase opens sorted by closest to complete.
- Off-calendar and all-year cards are the same width as the cards on the rail (`compRowCols`).
- Not rebuilt yet: Spring Cleaning's round-by-round section under the scorecard, NRLA "By round" view, Mystery Boxes,
  Avg Pest & Raffle, Inside Sales League.

## 2026-12-09 — Avg Pest & Raffle board redrawn

Per Isaac: "avg pest needs to be fixed too". The Avg Pest Initial and Raffle Tickets tables are drawn with the board
kit (podium of the top three averages, then the two tables side by side). Same rows, ranking, exports and spin; the
orange banner is gone. Nothing about who qualifies or how tickets are counted changed.

## 2026-12-09 — Sales Rep boards: no Comp Window bar, no x

Per Isaac: "we can get rid of the comp window and export and i bar on all the competitions. You can also get rid of
that x you have in the top right of the table too" / "do that across any comps that still have that".
The bar is hidden on every Sales Rep board opened from the Competitions page (`compHideWindowBars`), and the x is gone
(click the same poster again to close). The bars are hidden, not deleted, so bringing one control back is a small job.
What rode on those bars and is no longer on the page: the date window / round dates (still in Settings → Competitions),
Export and the rules ⓘ on each board, the NRLA season picker, rosters and payout tools on its bar, The Arena's comp-day
chips, pending-revenue and survivors-poster buttons, Spring Cleaning's transfer and export buttons, Kobe Week's year
picker. The Inside Sales League page is not opened this way and keeps its bar.

## 2026-12-09 — Avg Pest & Raffle, Mystery Boxes and KOTH: title-row controls

Per Isaac: Avg Pest "get rid of the exports. Move the spin to the same row as avg pest & raffle on the right side
justified and then we need a date range selector"; Mystery Boxes "we also need a selector ... We need a spin button too
and need to bring that back"; KOTH "put the see the accounts in the top right and then you can get rid of the lock date
august 22 description in the top boxes too".

- A board can put controls on its title row: anything marked `data-comp-title-ctl` is lifted there, right side.
- Avg Pest & Raffle: both Export buttons are off; Spin and a date range sit on the title row. The range is for looking
  only (`state._apRange`, this session); it does not change the competition's dates in Settings. Both dates must be set
  for it to apply; "All dates" clears it.
- Mystery Boxes: its date range, Spin and the incentive list (which Spin needs) are back, on the title row. Same state
  and actions as the old bar.
- KOTH: "See the accounts" is top right of each hill; the lock date / rules line is removed. The lock date itself is
  unchanged.

## 2026-12-09 — Cards under the rail match the rail's cards in height too

Per Isaac: "the bottom cards still need to match size of the top cards" / "on office staff, have the card sizes match
too". The off-calendar row (Sales Reps) and the all-year row (Office Staff) take the height of the rail's cards
(`compRowMatchHeight`), on top of the matching width from earlier today.

## 2026-12-09 — Golden Phone: pacer bar

Per Isaac: "on golden phone can you include a pacer bar?". Each rep's row shows a bar of serviced new revenue against
the $750,000 minimum, with a tick where an even pace through the year puts them today (minimum x share of the year
gone), and how far ahead or behind that tick they are. Even pace is Claude's reading, not a target Isaac set; a
seasonal pace would need his monthly weights. The revenue figure and ranking are unchanged.

## 2026-12-09 — Renewals out of every new-sales number; renewals get their own set

Isaac: "one thing with renewals is we want to strip that out from all metrics related to new revenue. They should have
their own metrics like acv, my %, etc". Asked which of the four numbers that still mixed them in should split, he
picked all four.

- TV board and scorecard indicators (Inside Sales): sales count, Avg recurring, Signed agreement and Auto Pay % are now
  new sales only, joining ACV, Multi-year %, Rec mix and Avg initial which already were. This REPLACES the Sep 24
  reading of Signed agreement as "every agent sale, renewals in". Renewals sit in each drill's Excluded column.
- Renewals' own numbers: count, revenue, Renewal ACV, Renewal multi-year % (`myBucketOfRenewal`), avg recurring,
  signed %, auto pay %. TV board: one small line beside the Renewal revenue figure. Scorecard review, Indicators step:
  a "Renewals · not scored" block. They are never scored.
- Scorecard effect: the Avg recurring, Signed and Auto Pay bands are scored on new sales only from the first Indicators
  month (Jan 2027). No saved scorecard changes; no commission math touched.
- NOT changed: the main Indicators table (all rep types share it; its Auto Pay % and sales count still read every
  sale), and RIDDMAS, where Isaac said renewals count on some days and not others ("its day specific").

## 2026-12-09 — RIDDMAS day targets are editable in Settings → Competitions (Inside Sales)

Isaac: "under competition settings can i edit the day metrics? i need a way to change these if we need to update them";
on renewals in RIDDMAS: "its day specific. some we include renewals, others we dont".

- The ten Inside Sales days are data now (`riddmasDayDefaults`), with an editor under Settings → Competitions: what the
  day is shown as, what it counts (sales / service sold / multi-year plans / pest or rodent + mosquito / pest initial
  over / revenue for the day), how many are needed, the detail (dollar floor, service name, months), whether renewals
  count that day, and the RIDDCOIN. Saved in the shared competition config (`_compExtras.riddmas_days`); "Reset to the
  original" removes the saved copy.
- The defaults score exactly as the card did before (tests unchanged and passing). Renewals default to counting on
  every day except Day 4 ("new sale") and Day 8 (pest initial), which is how they were read already.
- The card, the daily-target list, the day drill-down and the RIDDCOIN totals all read the saved days.
- The wording and the rule are separate fields: changing "Shown as" does not change what is counted.
- NOT done: results are still not frozen, so editing a day that has already passed re-scores it for everyone. Loyalty's
  days are still text only.

## 2026-12-09 — Scorecards: next month can be logged, not just looked at

Isaac: "did we fix the scorecards for january 2027 im still not seeing the option to log like the prior months". The
earlier change only added next month to the picker; every meeting cell in a future month was still drawn as a dash.
Next month's cells now read as due ("+ Log" and the meeting date box), never late. Months further out stay a dash.
No score or stored scorecard changed.

## 2026-12-09 — Scorecard: click a metric for what is behind it; the call process as a rail

Isaac: "when we are on this screen allow us to click into the options and see the details for each metric", and "a view
on call audits kind of like the date rail that shows the steps of the call process such as investigation,
introduction, etc, and conditional color format red to yellow to green the steps they did well and did poor on".

- On the scorecard pop-up every metric row opens in place: Close % / Save % (sold, qualified or saves, cancels, the
  calculated rate, any typed-over rate, the zone, the score and the zone table), Call Audits and Accuracy (each audit:
  date, call or account, score, notes; the name opens that audit read-only), Indicators (each indicator against its
  target), Attendance (the counts that were already there). Read-only; no score changed.
- The call process rail (`callAuditStepScores`, `callAuditRail`): one dot per step of the script, red at 0% through
  yellow to green at 100%, hollow when nothing on that step was graded. A step's % is points earned over points graded
  on that step (N/A lines left out, as in the call score). It is at the top of the Call Audit sheet, moving as lines
  are graded, and in the scorecard's Call Audits detail across the month's audited calls.

## 2026-12-09 — TV board: leaderboard on new revenue by default; the revenue card steps new → total → renewal

Isaac: "on the tv display can we have the default to be new revenue only? and then if they click on that top revenue
tab it changes to total revenue or renewal revenue".

- The leaderboard used to rank on everything a rep sold (new + renewal). It now ranks on NEW revenue by default, with
  the sale count and the rep's drill-down limited to the same sales. A rep with only renewals is not on the default list.
- Clicking the revenue card steps the headline and the leaderboard together: new → total → renewal → new
  (`state._tvRevMode`; back to new on every load). The two views not on show stay as small figures under the headline.
- The card's old click (new revenue by office) is now a small "By office" button on it.
- The goal bar always measures new revenue against the goal; the prior-period comparison shows on the new view only.

## 2026-12-09 — TV board: revenue by source, a third view in the revenue card's slot

Isaac: "Can we have a third table that populates here on click that shows the revenue by source?". In the card's slot:
"By office" opens new revenue by office (as before); a click on that opens revenue by source; a click on that goes back
to the revenue card. Each source row is every sale in the window under that source's own name (the app's source, else
the FieldRoutes subscription source), with its sale count; renewal sources are marked. Nothing is merged or renamed,
and no attribution rule changed.

## 2026-12-09 — TV board: By office and By source buttons, top right of the revenue card

Isaac: "move the by office in the top right underneath the sales breakdown and then add a second by source button there
too". Both buttons sit under the sales count; each opens its own table, and a click on either table goes back to the
revenue card (the office table no longer leads on to the source table).

## 2026-12-09 — TV board, by source: "No source" in red

Isaac: "flag no source as red here cause we shouldnt have any as no source". The No source row's name, figure and bar
are red. What is in it today (Dec 9, the app's own sales rows): mostly add-on tickets (upsell rows), which are logged
without a source, plus a couple of sales not yet given one. Nothing was re-sourced.

## 2026-12-09 — TV board: click a source or office for its sales; Back button; NO SOURCE in Latest sales

Isaac: "if we have the source pulled up, i need to be able to click in to these. Which means we cant click on the table
to toggle ... we need a back button instead", and "under latest sales we also need to flag no source here in red just
like we do when add ons arent assigned".

- A row on the by-source or by-office table opens the sales behind it (the same sales pop-up a rep's row opens),
  largest first. The table itself no longer goes back on a click; a "← Back" button, top right, does.
- Latest sales: a sale with no source reads NO SOURCE in red where the source goes (add-on tickets included, since
  they carry no source today).
- A rep's name in a drill-down now falls back to their profile when they are not on the leaderboard for the revenue
  view on show (it read "Rep").

## 2026-12-09 — Competitions are rounded like the rest of the app

Isaac: "on these competitions we still have some sharp edges instead of rounded off edges can you make sure we fix
those across the app? I think we should probably do that for the competition cards/posters too ... everything should
be rounded". The competitions pages were drawn square on purpose (the poster look, Dec 9 earlier). That is reversed:
posters, heroes and panels take the app's 12px, tables and podium cards 10px, buttons / inputs / toggles 8px, chips are
pills. Done by removing the square-corner rule for the plain boards, swapping the inline square corners in
competitions.js and nrla-and-comps.js for the app's radius variables, and a short block at the end of app.css.
The TV board keeps its own look (it was not asked about).

## 2026-12-09 — RIDDMAS, Loyalty: the day-by-day table, from RevHawk saves and FieldRoutes

Isaac: "lets take a look at the riddmas competition for loyalty and lets build the table out for that. We should be
able to pull in the metrics from either rev hawk or or field routes."

HIS RULINGS (asked the same day):
- A save is every RevHawk save marked qualified, on the day of the call ("every qualified save. I can raise the metrics
  if needed which i should be able to edit in settings for competitions").
- Save % is the scorecard's math for the one day: saves ÷ (saves + subscriptions that rep cancelled that day).
  Out-of-contract save % uses out-of-contract saves and out-of-contract cancels only.
- "1 upsell / inside sale" is renamed "1 upsell / new sale": an add-on or a new sale.
- Extend the existing save-rate server job rather than add a new one.

WHAT WAS BUILT
- SERVER (his review path, he deploys): `loyalty-save-rates` also runs `fetchSaveDays.sql` and writes
  `app_settings.save_rates.days` = per day, per rep: saves, saved ARR and cancels, in and out of contract, for the last
  21 days (62 kept). Same user-to-employee match and weak-match rule as the monthly rates. The query was run by hand
  against RevHawk for Dec 7–9 before it was written down.
- APP: Loyalty's RIDDMAS card shows a table, one row per Loyalty rep, one column per day, RIDDCOIN earned; a day opens
  the numbers behind it (saves / cancels in and out of contract, save %, saved ARR; or the day's sales). Until the job
  has written days, save days read "—" and a line says so; renewal and add-on days work from sales now.
- The ten Loyalty days are editable under Settings → Competitions (what is shown, what counts, the number needed, the
  renewal source to match, the RIDDCOIN), saved as `_compExtras.riddmas_days_loy`.
- "Send the accounts and dates for each day" came off the Loyalty card: the days are read automatically.

CLAUDE'S READINGS, TO BE CONFIRMED BY ISAAC
- "> 60%", "> 40%", "> $4,000", "> $2,000" are more than; the counts are at least.
- A cancel is in contract when the plan's term (date added + agreement length) had not ended on the cancel date; a plan
  with no term is out of contract. RevHawk's own flag decides it for a save.
- Saved ARR is the saved plan's annual recurring value in FieldRoutes, in and out of contract together.
- A renewal is found by its source name ("Renewal - Loyalty", "Renewal - Outbound"). A renewal or add-on counts when
  sold; a new sale once it is serviced.
- On raw numbers the save targets are easy: Dec 7–9, Loyalty reps logged 5 to 27 in-contract saves and $4,600 to
  $22,000 of saved ARR a day. Isaac will raise them in Settings if needed.

## 2026-12-09 — Loyalty's RIDDMAS table is drawn like the Inside Sales one

Isaac: "the loyalty table should look just like the inside sales table. Everything on inside sales and loyalty is
essentially the same vibe just different metrics". Same header and legend, a column per day with its short name, a
drawn check (green hit, amber waiting on service) or x, the progress while a day is open, RC earned on the right, and a
day opens its numbers in a pop-up. Scoring is unchanged from the entry above.

## 2026-12-09 — Pacer: days that have not happened yet read $0

Isaac: "im assuming the days that havent happened yet this week are showing last weeks numbers. just display those as
zero". They were not last week's numbers: a day to come showed its own day GOAL, in grey. It now shows $0; the goal is
still on the hover. Past days, today and the week total are unchanged.

## 2026-12-09 — Dashboard leaderboard, Office Staff: Close % column

Isaac: "on the leaderboard on the dashboard, for office staff, we should be able to include close rate as a metric
there". Added a Close % column (after Auto Pay %) on the Office Staff rep leaderboard: Plaibook's sold ÷ qualified, the
same number and name matching the TV board and scorecards use; sortable; hover shows sold of qualified.
Limit, on purpose: Plaibook is pulled for fixed windows only (today, yesterday, this / last week, this / last month,
this year). On any other date range the column shows a dash rather than a rate from a different window.
Not on the Sales Reps or Technicians leaderboards (no Plaibook close rate for them).

## 2026-12-09 — RIDDTOPIA becomes a team unlock from January 2027

Isaac, of five formats offered: "i like team unlock lets keep the name RIDDTOPIA and the team is working towards
utopia ... Can you look at historical trends to build some metrics in place for that? Saved % is what we should do for
loyalty and then new revenue for inside sales to kick off the new year".

THE FORMAT: one number for the whole department over the two weeks, a ladder of five tiers, and every tier the team
reaches pays every active rep the same, on top of the tiers under it. Inside Sales = team new revenue on serviced
accounts (sold and not yet serviced shows as pending). Loyalty = team save %: qualified RevHawk saves ÷ (saves + the
subscriptions those reps cancelled), read from the save job's days. The bingo cards are retired; a year before 2027
shows a note, it is not re-scored.

THE STARTING TIERS (Claude's proposal from history, Isaac's to change in Settings → Competitions; not his numbers yet):
- Inside Sales $100K / $115K / $130K / $145K / $165K. RevHawk, Office Staff sellers, non-renewal, initial pending or
  completed, by week: Jan 5–18 2026 = $33.7K for the two weeks (7 sellers); Oct 5 – Nov 22 2026 averaged $73.6K a week
  (7–13 sellers); Nov 30 = $45.9K; best two weeks back to back = $170K (Oct 12 + 19). The team is several times last
  January's size, so last January is not the baseline. Tier 1 is about two weeks at the December pace; Utopia is just
  under the best fortnight. That RevHawk figure leaves out add-on tickets, which the app's new revenue includes.
- Loyalty 60 / 62 / 64 / 66 / 68%. Team save % by week ran 58.6% to 66.2% over the ten weeks to Dec 6 2026, about 62%
  overall. January 2026 read about 44%, when fewer saves were logged in RevHawk; not used.
- RIDDCOIN 40K / 50K / 60K / 70K / 80K a rep = 300,000 RC ($300) for all five, the old cap, so the budget line holds.

BUILT: the card and prize lines (written from the tiers), a board (the team's number, the ladder, RIDDCOIN unlocked for
each rep, who brought what), shown under the hero while it is live or in its trailing week and when the poster is
clicked; both ladders editable in Settings. Loyalty needs the save job change deployed (see the RIDDMAS Loyalty entry).
OPEN: who is paid (now: every active rep on the team, whatever they brought in); whether a rep who joins mid-way counts.

## 2026-12-09 — Scorecards board: no score until the review is written up

Isaac: "dont post a score until the full performance score is reviewed". The score column on the Meetings board stays
blank for a rep until that month's review has been logged; before that the composite is part-filled and read as final.
The scorecard itself, the Scores tab and the year table are unchanged (a month there is already marked "not finalized").

## 2026-12-09 — RIDDTOPIA, Inside Sales: the goal is the expected revenue from the Media Plan (spend × ROAS)

Isaac: "for riddtopia, and for all other competitions that are like this where we can for office staff, this should
really just be based off of our ROAS. at a 2.5x roas, we can just multiply our spend by the roas to get our expected
amount of revenue. 2.5x should be the 100% of the goal, anything above that is great ... from the rep perspective and
for the competition, they dont need to see any of that, just the expected revenue is all they need to see".

- `officeCompExpectedRevenue(from, to)`: the Media Plan's planned media spend for each month, spread evenly over the
  month's days, × the plan's ROAS benchmark (2.5). Reusable by any Office Staff competition.
- RIDDTOPIA Inside Sales now climbs toward that number: tiers are shares of it (80 / 90 / 100 / 110 / 120%, rounded to
  the nearest $1,000), 100% marked as the goal. Reps see "$X of $Y expected" and the dollar tiers; spend and ROAS are
  shown only to an admin in Settings → Competitions, where the shares are edited. No Media Plan for the year = the
  dollar ladder from history (previous entry) is used.
- Loyalty is unchanged (team save %).

CLAUDE'S READINGS, TO CONFIRM
- "Spend" = the plan's media dollars (Local Services in, agency fee out), and PLANNED, not actual, so the goal is fixed
  on day one. The 80 / 90 / 110 / 120% tiers around the goal are mine.
- FLAGGED: on the built-in 2027 plan (January media $47.9K) the two-week goal comes to about $54K, while Inside Sales
  has been bringing in about $46K–$58K of new revenue a WEEK. Spend × ROAS only predicts revenue that ads drive, and
  the team's new revenue also has organic, referral and add-on sales in it. On those numbers the goal is reached in
  about a week. Isaac's saved plan may differ from the built-in one; the Settings card shows the live figure.
- NOT changed: the per-rep thresholds on other cards (Las Riddas $25,000 a week, Golden Phone $750,000 a year, RIDDMAS
  $4,000 day). Those are one rep's number, not the team's; turning them into a share of expected revenue needs a rule
  for splitting it across reps.

## 2026-12-09 — Media Plan: last year's actuals under each assumption box

Isaac: "on the projection assumptions, can you show the prior year actuals. so where all those small little
descriptions are, show the actuals from the prior year in small descriptions instead". Under each box the line now
reads "<last year> actual: …" (`mkpPriorActuals`); the old wording ("9,334 new subscriptions needed", "Budget …") moved
to the hover. Lead → service rate was also moved in front of Marketing spend ÷ new revenue (his ask, same day).
How each actual is read (the plan's own definitions; from mklMonth, the year before the plan's):
- New-revenue target → Office Staff new revenue (says "through <month>" when the year is not complete)
- ROAS benchmark → new revenue ÷ QuickBooks spend, over the months that have spend loaded
- Average contract value → new revenue ÷ new sales
- Lead → service rate → new sales ÷ Pest AI leads, over the months that have leads loaded
- Marketing spend ÷ new revenue → the inverse of the ROAS line
- Wages / Incentives → the Spend tab's wages and incentives ÷ new revenue, over the months that have them
A dash means that data is not loaded for last year. Nothing in the plan's math changed.

## 2026-12-09 — The Indicators scorecard starts with December 2026 (reviewed in January 2027)

Isaac: "january 2027's review for december works just so we can start the new year doing it the new way". So
`SCORECARD_INDICATORS_FROM` is '2026-12' (it was '2027-01', Claude's assumption). Inside Sales' December 2026 scorecard
is Close 35 / Call Audits 30 (call audit and accuracy check, 60 / 40) / Indicators 25 / Attendance 10. November 2026
and earlier are untouched; Loyalty is unchanged.
Effect now: a December scorecard already part-filled shows a different running number than it did this morning (the
accuracy checks logged in December count inside Call Audits, and Indicators comes in from December's sales). A
December scorecard that was already LOCKED keeps the score saved with it until it is re-opened.
Still Claude's assumptions, not yet confirmed: the 60 / 40 blend, 100 at green and 75 at the red line, and scoring
Signed agreement.

## 2026-12-10 — Competition settings: Office Staff editors under Office Staff only; one RIDDMAS table with a toggle

Isaac: "on the competition settings, i noticed office staff competitions show up under sales reps", "clean up this
table it isnt super aligned well", "turn that table into a toggle between inside sales and loyalty for RIDDMAS", and
"It is RIDDMAS now, not 10 days of riddmas if you could fix that everywhere in the app".

- The RIDDTOPIA tiers and the RIDDMAS day targets show only on the Office Staff tab of Settings → Competitions (they
  were appended under every tab).
- The two RIDDMAS tables are one card, "RIDDMAS · day targets", with an Inside Sales / Loyalty switch
  (`state._rmEditDept`). Same saved settings as before (`riddmas_days`, `riddmas_days_loy`); nothing was re-keyed.
- Alignment: every box fills its column at one height, every row has the same seven cells, a detail's label sits in a
  fixed slot before its box, and a cell with nothing to set is a dash.
- "10 Days of RIDDMAS" was only left in those two table titles (both written Dec 9); the card, the calendar and the
  Media Plan already said RIDDMAS. A competition someone NAMED "10 Days of RIDDMAS" in the schedule table would be
  saved data, which this does not touch.

## 2026-12-10 · Views by user type: the owner's edit mode replaces drag to rearrange
- Asked for by Isaac: "lets turn that into like up/down arrows instead cause the click and drag is glitchy. I also want a hide option so for that user type, its hidden for their view and then at the bottom, give me all the options for whats possible for reps to view on a page... I also want to be able to change the leaderboard views based on date ranges as defaults. maybe the best way to do this is have like an edit mode... and then I can save the view once im done."
- The drag grips are gone. Owner only: gear menu → "Edit this view" (also on the "Viewing as…" pill). Each card gets ↑ ↓ and Hide / Show; a panel at the bottom of the page lists every card on it, on or off; a bar picks whose view is being edited and the date range a dashboard opens on; nothing is saved until "Save view".
- Saved company-wide in adminRules.roleViews = { role | '*': { page: { order, hidden, range } } }. A user type's own view of a page replaces Everyone's for that page; the order saved by the old drag (adminRules.layout) still counts as Everyone's order.
- A block the page names itself (data-section) now keeps that name whatever is inside it, so hiding it sticks. A saved drag order for such a row is not carried over.
- Opening date range: applied once a session on a dashboard; a rep's own saved default still wins.
- Hiding is layout, not permission. What a user type may open is still set on the Permissions page.
- Not built: adding cards that a page does not already draw for that user type; leaderboard column choices per user type.

## 2026-12-10 · "View the app as" menu scrolls as one list
- Per Isaac: the people list had its own small scroller inside the menu. The whole menu now scrolls together (capped at 70% of the window height).

## 2026-12-10 · The FieldRoutes roster is read a page at a time (add-ons were coming in with no rep)
- Found from Jackson Brooks's Rodent add-on on customer 177728 (Dec 10): the add-on synced (add_ons 340, upsell sale logged) but with no rep, so it was on no board. FieldRoutes credited employee 18312 (his office-6 id); his profile holds 18304; the roster row that ties a person's branch ids together was never read.
- Cause: `fieldroutes_employees` passed 1,000 rows and Supabase returns at most 1,000 per request. The add-ons sync, the live sales sync, the end-of-day Slack job and the Settings roster all read it with one plain select and silently lost everyone after row 1,000. On Dec 10 the app held 74 add-ons across 38 employee ids with no rep matched (not all of them from this cause: some employees have no app login).
- Fix: all four read the roster in pages of 1,000 until a short page.
- Also: an add-on whose upsell row was logged with no rep gets the rep filled in once the employee matches. Only a row that still has no rep and has not been paid. Nothing already assigned or paid is touched.
- Code-owner paths (netlify/functions, server): for Isaac's review.

## 2026-12-10 · "Run the save job now" on Loyalty RIDDMAS (admins)
- The live app showed app_settings.save_rates empty: no months, no days, no pulled_at. The save job has never written, so it is not being run on the server (no scheduler entry, or the server predates the job).
- Admins get a button beside the "waiting on the save job" note that kicks POST /api/jobs/loyalty-save-rates and shows the server answer if it fails. It does not replace the 3-hour schedule, which still has to exist in Cloud Scheduler.

## 2026-12-10 · Manage Teams: a rep being edited stays put
- Per Isaac: "when i update the tier, they drop off before i can update the team too when i want to do both at the same time."
- The first touch of a rep's tier or team box notes the section the row is in. The row stays in that section (and passes the tier filter and team view) until the panel is opened again; a small "→ Team" tag shows where it will sit next time. Changes still save the moment they are picked.

## 2026-12-10 · Marketing tiles: Rank column in the 12-month hover table
- Per Isaac. Each month is placed among the 12 shown, 1 = best: lowest for cost tiles (cost per job, cost per lead), highest for the rest. Ties share a rank. The month in progress is ranked on its to-date value.

## 2026-12-10 · Channel metrics: the Read column came off
- Per Isaac. Both views (Month and Year to date). The numbers behind it are still computed (the Budget tab uses the same baseline); only the column is gone.

## 2026-12-10 · Channel metrics is the scoreboard (mockup A, with C's target line)
- Per Isaac, from the mockups: "i like the roas target line on C, and then yes I like A. just change cost per sale to cost per job and then its marketing spend / revenue."
- Month view (and a range): six columns. Channel (leads, close %, cost per lead under the name) · Spend (bar of the budget used) · New revenue (sales and revenue per sale under it) · ROAS as a bar on a 0 to 4x scale with the Media Plan's ROAS target drawn on it (green at or above, amber within 20%, red below) · Cost per job · Marketing spend ÷ revenue. Sorted best ROAS first; channels with no spend or no revenue after, by spend.
- The Leads and Bookings columns are folded into the lines under Channel and New revenue; no number was dropped. "CAC $" reads "Cost per job" and "CAC %" reads "Marketing spend ÷ revenue"; the math is unchanged. Year-to-date view: the two headers were renamed to match, nothing else.
- Unchanged and worth knowing: the RIDD total line adds every listed channel, so revenue from channels with no spend (Organic) lifts its ROAS.

## 2026-12-10 · Media Plan: the estimated ROAS and CAC read the whole marketing budget
- Asked by Isaac: "isnt marketing spend plus wages plus incentives equal to the estimated CAC?" Levers were 45% + 15% + 1% = 61%; the tile said 56.5%.
- Cause: the estimate divided by the dollars placed on channels (agency fee + Local Services + channel shares), about $2.43M, not the $2.7M budget the lever sets. The channel shares did not add up to the whole pool, so about $270K was in the budget and in no channel.
- Now the Estimated ROAS, Estimated CAC %, cost per job and the pre-year Marketing spend tile use goal × the Marketing spend ÷ new revenue lever. The unplaced (or over-placed) dollars are named on hover. Once the year has started, the "plan" figure beside the actuals uses the same budget.
- Not changed: channel budgets, the calendar, pace-to-date (still what is placed on channels by month).

## 2026-12-10 · Media Plan: "Reset to the spreadsheet" button removed
- Per Isaac. The built-in 2027 values are still in the code as the starting point for a plan nobody has saved; there is no longer a one-click way to throw a saved plan away.

## 2026-12-10 · Media calendar: by month, best channel first (mockup A)
- Per Isaac: "lets organize it too by best performing channels so lowest cost per job is the metric to sort by. I NEED to be able to see the media calendar by month"; then of the mockups: "yeah i like this mock up lets roll with this."
- Channels (Google Local Services ranked with them) are listed lowest cost per job first, with the rank in a dot. Cost per job = the channel's own last three closed months of QuickBooks spend ÷ new sales (mkbBaseline, the Budget tab's record). Green at or under the plan's own cost per job (contract value ÷ ROAS target), amber within 25% over, red beyond. A channel with no record yet shows a dash and is listed after the ranked ones, by size.
- The fourth column is back as Cost/job (it was taken out Dec 9 as "Cost"; this is a different figure).
- "Month's budget" is the top row (fixed costs + the media pool). "Placed" (every line) and "Left to place" (was "Left over", same dollars) close the table; the left-to-place percent is now of the whole budget, not of the pool.
- Under each channel's year dollars: its share of the whole marketing budget. A channel's heavier months are shaded darker.
- NOT changed: how a share is typed and stored. The Share box is still a percent of the media pool after Local Services. Moving every line onto one base (percent of the whole budget) changes the saved plan and the calculation other pages read, so it waits for Isaac's go-ahead. The one-month view (mockup B) is not built yet.

## 2026-12-10 · Media Plan on one base: percent of the whole budget, any month typed in dollars
- Asked by Isaac: "is this the best way to do this? Cause sometimes we shift the share month over month too"; then "go" on the proposal.
- A plan with `base: 'budget'` states every line as a percent of the WHOLE marketing budget for the year (`mix[].p`, `lsaP`). Its months follow the media curve until a month's dollars are typed (`mix[].d[i]`, `lsaD[i]`); a typed month keeps those dollars and is underlined; "back to curve" clears a line's typed months at the percent they add up to.
- Raising one line no longer moves another (Local Services used to come off the pool first, so raising it shrank every channel). It only takes from Left to place.
- Conversion: `mkpToBudgetBase` restates an older plan with exactly the dollars each line has in each month (a share that was set month by month comes across as twelve typed months). The Media Plan page shows and edits the restated plan; it is stored in the new form the next time anything on the plan is changed. Nothing is rewritten on load. Other pages read `mkpCalc`, which answers the same dollars for either form.
- Behaviour that is now different and worth knowing: a line's dollars scale with the whole budget (goal × the spend lever), not with the pool after fixed costs, so adding a fixed cost no longer shrinks the channels: it shows up in Left to place instead. Typed months do not move when the goal or the percent moves.
- The "by month" percent mode (`mix[].sm`, `lsaSm`) and the pool-share box (`mix[].s`, `lsaS`) are no longer written. `mkpCalc` still reads them for a plan nobody has touched since.
- Tests: app/test/media-plan-base.test.js (5). Not built: the one-month view (mockup B).

## 2026-12-10 · Media calendar: Year | Month toggle (mockup B)
- Per Isaac: "yes do part b as a toggle i like part b." Projections only; Actuals stays the year.
- Month view: a tab per month with that month's budget; one row per channel, lowest cost per job first, with the month before, this month's dollars as a box to type in, its share of the month's budget, the month after, and the jobs and new revenue those dollars buy (dollars ÷ the channel's own cost per job, × the plan's contract value). Fixed costs are one row; the foot says what is placed and what is left that month.
- Typing here writes the same typed month as the Year view (`mix[].d[i]`, `lsaD[i]`); the two views are one plan.
- Jobs and revenue are blank for a channel with no cost per job yet (no QuickBooks spend with sales in its last three closed months); the foot adds up only channels that have one.
- The header line now says "left to place" (was "left over").

## 2026-12-10 · What the spend buys: one row per channel, the grid on a toggle
- Per Isaac, from the mockups: "I like this same style with a showing and then b to see the year is the toggle. build it out."
- Channels (the default): four figures on top (leads bought of needed and the cost of a lead, the blended lead-to-service rate against the plan's, jobs bought + organic of needed, new revenue of the goal), then one row per channel reading budget ÷ cost per lead = leads, × the channel's lead-to-service rate = jobs, × the contract value = new revenue, with cost per job and a ROAS bar against the plan's target. Lowest cost per job first; a channel with no cost yet is listed after, by budget, and named under the table as not counted. Organic is its own row with its growth box.
- By month: the grid that was the whole card, with a Leads / Jobs / New revenue switch on the channel rows. The summary rows under it are unchanged.
- New: a lead-to-service rate can be typed per channel (`mix[].cr`, `lsaCr`, stored as fractions). Typed wins; otherwise the channel's own record over the last 12 closed months; otherwise the plan's lever. Clearing the box goes back. Every figure downstream (jobs, revenue, ROAS, the Bookings rows) reads it through mkpCalc as before.
- Budgets are not edited here: they come from the Media calendar.
- Checked on demo data, which has no lead history: only the two channels with a typed cost showed leads and jobs.

## 2026-12-10 · Office Staff dashboard: poster cards for live competitions, compact day boxes, no "Goal hit" line; steady header mark
- Per Isaac (phone screenshot): "we can utilize more of the poster feel for the competition on the sales dashboard, like we have the poster on the competition tab. Also, under the daily cards on the pacer, use decimals like 56.2k, 100.3k... get rid of the goal hit description and instead we will just use the hit box as that indicator." Then: "fix the spider so it doesnt pulse any more just have it steady as black instead of orange."
- Live competition cards on the dashboard are small posters: the competition's colour as the card, the name in the display face, a mono "LIVE · DAY 4 OF 10" pill, today's target, the end date, and a pip per day (white done, gold today). Same click through to Competitions.
- Office Staff pacer day and week boxes read $12.1k / $100.3k / $1.25M (one decimal of thousands; under $1,000 whole dollars). Door-to-door, technician and team pacers keep their boxes as they were.
- "Goal hit · anything from here is upside" is gone on every pacer; the HIT chip says it.
- The header spider no longer pulses and is drawn in the palette's ink (var(--text): near-black on light, light on dark so it still shows). The favicon stays orange.

## 2026-12-10 · Marketing dashboard: Year-to-date Channel metrics as the scoreboard; no totals without QuickBooks spend
- Per Isaac ("yeah you can do both your suggestions too"): Channel metrics → Year to date now has the same six columns as the Month view: Channel (leads, close %, cost a lead), Spend (bar of the plan to date used), New revenue (sales, each), ROAS on a bar with the Media Plan target line, Cost per job, Marketing spend ÷ revenue. Best ROAS first; channels outside the plan and the fixed costs close the list. The Total line keeps its basis (plan and spend are the lines above; leads, sales and revenue are every channel). The year's plan dollars moved to a hover on the spend figure.
- Found while reviewing the live Dashboard: with no QuickBooks marketing spend in for a month, Total spend, CAC % and Cost per job were computed from wages and incentives alone (December read $75, 0.1% and $1). They now show a dash and "waiting on QuickBooks spend" until the month has QuickBooks lines. Months with QuickBooks spend are unchanged. The per-rep and per-office "All measures" grid is not touched.
- Cleanup: the CSS for the old drag grips is gone (edit mode uses arrows), and the explanatory line above Settings → Competitions.
- Checked on demo data with made-up spend for the year-to-date table; the tiles showed dashes on the demo (it has no QuickBooks spend).

## 2026-12-10 · Marketing: new sales ÷ all leads is called "Lead → Booked" everywhere
- Per Isaac: "lead to serviced is included ALL leads and booked leads right? We should just call this Lead / Booked to be consistent". The figure is new sales (initial scheduled or done) ÷ all leads. It was "close", "Close rate" and "Lead → service" in different places.
- Renamed, no maths changed: under each channel on both Channel metrics views, the All measures grid and summary table, the Media Plan lever, and the What the spend buys column, tiles and hovers.
- The Dashboard's "Close rate" tile keeps its name: it is a different figure (Plaibook, sold ÷ qualified).
- Same day, from Isaac: "close rate is BOOKED leads / Booked + Qualified. Lead -> Booked is Booked / ALL Leads". The label is "Lead → Booked" (an arrow, not a slash, so it does not read as a division the wrong way up).

## 2026-12-10 · Card top bar in near-black across the app
- Per Isaac (dashboard screenshot and a colour swatch: "like this across the app"): the 3px bar on top of every card is #21221F (his swatch) instead of ember orange. One CSS variable, `--card-bar`. The dark theme has no value for it and falls back to its text colour, so the bar still shows on dark cards. Cards that set their own bar colour (sage, red, per-channel colours) keep it.

## 2026-12-10 · Loyalty save rates pulled automatically, on Netlify's schedule
- Per Isaac: "i dont want to have to manually run it. Can we just set it up so we can automatically pull it in?" The Cloud Run job had never written `app_settings.save_rates` on live, and "Run the save job now" answered "Invalid session" from the Cloud Run server.
- CODE-OWNER PATHS (his review): `netlify/lib/save-rates.js`, `netlify/functions/loyalty-save-rates-background.js`, `netlify/functions/loyalty-save-rates-scheduled.js`, and a schedule in `netlify.toml` (hourly at :41).
- The pull is the server job's, unchanged: the two queries and the shaping are copies of `server/services/pay/functions/{fetchSaveRates.sql, fetchSaveDays.sql, saveRates.js}`, same windows (this month and the two before; days for the last 21, 62 kept), same weak-match rule, same write. `app/test/save-rates-parity.test.js` fails if the copies drift from the server's files.
- Hourly, not every 3 hours: Loyalty's RIDDMAS board is scored by day, and it is two small queries.
- It uses the BigQuery service account already in the Netlify environment for the RevHawk sync (GCP_SA_JSON or GCP_SA_EMAIL + GCP_SA_PRIVATE_KEY) and the same sync secret gate as the other background workers. No new secrets.
- Checked with BigQuery and Supabase mocked (token, query with named parameters, paging, write). NOT run against the real warehouse from here; the first real run is the first :41 after the deploy. The Cloud Run job and the admin button are left as they are.

## 2026-12-10 · Competitions (Office Staff): Inside Sales League is a card beside Golden Phone
- Per Isaac: "inside sales league can just go next to golden phone its like a reccurring 2 week competition it doesnt need to be here" (it was a button in the header row beside the Inside Sales | Loyalty switch).
- The button is gone. In the "All year" row the League is a poster card next to Golden Phone (Inside Sales only), in the League's own blue, reading ALL YEAR and "Two-week rounds". Clicking it opens the League page, as the button did. No prize line on the card: none is stated for it.
- Checked on demo data: the card renders the same height as Golden Phone and opens the League page.

## 2026-12-10 · Inside Sales League: new page (strip rows), Divisions, one-time jobs and add-ons count, team leads locked in Premier
- Per Isaac, from the mockups ("yes i like T2"): the League page is a blue hero (BELIEVE in the league's yellow, the round, days left) and, per division, a coloured block with one slim row per rep: position, name, passed revenue with a bar on one shared scale, MY %, ACV, AutoPay, and where the rep is headed. Yellow = stays, green = going up, red = going down ("i dont mind showing who is getting relegated in red"). The swap is written between divisions. The generic poster above the page is gone.
- "priority 1 and priority 2 are division 1 and division 2": renamed on the page and in the rules.
- RULES (they decide Inside Sales call priority), from the live round forward; frozen rounds keep their saved tables:
  - "one time services count ... it is still revenue". AutoPay is still required ("a one time job SHOULD be on autopay because they need to be charged after the service is completed"). A one-time job has no 12/18/24-month agreement, so the agreement test no longer excludes it.
  - "Add ons also count as well ... look at the timing and also make sure theyre assigned to the right rep": an add-on counts in the round it was ADDED, for the employee FieldRoutes credits, at its yearly value (per-service charge x 12). Left out: fee-like lines, removed add-ons, ones credited to nobody or to someone outside Office Staff, and ones added within a day of a sale to the same customer (sold with the account, already in that sale). The customer's plan, where the app has it, supplies AutoPay and the failed-audit flag. Passed revenue = pending/serviced + upsells + add-ons − failed. ACV is unchanged (sales only).
  - "Pere is a TL so he is also locked in Premier League": a locked rep sits in Premier and never drops; the bottom UNLOCKED rep drops instead. `cfg.locked` holds the list. An admin's load adds each Inside Sales team lead (role rep_office_lead) once, and an admin can lock or unlock anyone from the row.
- A rep's login only holds their own add-ons with amounts, so the admin's add-on figures for the live round are kept on the league config (`cfg.ao`) and other logins read those. Until an admin has opened the League in a round, a rep sees add-ons for themselves only.
- Checked on demo data: the page renders, locking a rep from Division 1 moves them to Premier and the next rep becomes the one going down. NOT checked on live data: one-time and add-on amounts, and whether Pere's profile role is rep_office_lead (if not, lock him from his row).

## 2026-12-10 · Inside Sales League: locks are set by team leads, per rep (not by role)
- Per Isaac: "instead of doing it by role, allow for TLs to lock a position on a rep". The automatic "team leads are locked" rule from earlier the same day is gone. On each row a team lead (role rep_office_lead) or an admin gets "Lock here" (the rep stays in the division they are in) and, below Premier, "Lock in Premier" (the rep moves to Premier and stays). "Unlock" undoes it.
- A locked rep is never promoted or relegated: the top UNLOCKED rep of the division below goes up and the bottom UNLOCKED rep goes down, on the live table and at the freeze.
- CODE-OWNER PATH, HIS TO RUN: `db/migrations/20261210_isl_locks.sql`. Team leads cannot write the shared config, so locks live in `app_settings.isl_locks` and are written only through the new `isl_set_lock(rep_name, mode)` database function, which checks the caller is an admin or rep_office_lead. Until it is run, an admin's lock is kept on the league config instead and a team lead's lock is refused with a message.
- The background save added earlier today for add-on figures is limited to once every 30 minutes; no background save is made for locks.
- Checked on demo data: lock here, lock in Premier and unlock each change who goes up and down as expected. The database function has NOT been run anywhere.

## 2026-12-10 · New role: Admin - Director of Inside Sales (a sub-admin, everything but Reporting)
- Per Isaac: "we are also planning on hiring a director of inside sales role. For now dont give them access to reporting but other than that they can essentially have admin access to everything else", and "we need to have a sub admin level cause they shouldnt be able to promote themselves to admin".
- Role value `admin_director`. It passes every admin check in the app. What it does NOT get:
  - Reporting (and Marketing inside it): no tab, the address is bounced, and it is judged on the real signed-in profile, so "View the app as…" an admin does not open it.
  - The endpoints behind Reporting are not opened to it: QuickBooks spend and connect, marketing spend, ad spend, GoHighLevel leads, Ask the data. Integration keys (integrations-admin) are not opened either.
  - Admin accounts: it cannot create one, change one's role, change one's password or login email, invite one, or touch the owner flag. Only the Admin - Owner can make or unmake a director.
- CODE-OWNER PATHS (his review): `db/migrations/20261210_admin_director_role.sql` (HIS TO RUN, in two steps, before giving anyone the role), and the admin lists in eight Netlify functions (slack-dm, slack-paystub, revhawk-sync-now, commission-email, ghl-sync-now, crm-deleted-scan-now, addons-dryrun, admin-set-password with the admin-account guard).
- Known limits: (1) the sales and subscription data Reporting is built from is the same data the Sales, Commissions and Competitions tabs read, so the block is on the Reporting tab and the finance endpoints, not on that data. (2) Three database policies name admin / admin_rep directly and were left alone: the job-runs list, feedback attachments and renewal work-log rules stay full-admin only. (3) The Cloud Run server's admin list is unchanged, so a director cannot kick server jobs.
- Checked on demo data: an admin sees Reporting; a director does not, is bounced from its address, and still is when viewing the app as an admin. The migration has NOT been run anywhere and the Netlify guards were only syntax-checked.
- Same day: the role is shown as "Director of Inside Sales" (per Isaac: "it shouldnt be admin - director of inside sales"). The stored value is still `admin_director`.

## 2026-12-10 · Sales dashboard: one competition card per department with a picker; the League shows first
- Per Isaac: "This competition should be the default that almost always shows on the sales dashboard" and "we have a little dropdown on the compeition cards on the sales dashboard so reps can choose the competition they want to view".
- Office Staff dashboard: one poster card per department. Inside Sales opens on the Inside Sales League (round, days left, "You are 2nd in Division 1 · $X passed", going up / down / stays and who the swap is with; an admin sees the Premier leader and the first swap). The picker in the card's corner lists the League, whatever is live on the calendar (RIDDMAS now) and the annual prize; the pick is remembered on the device. Loyalty has no league: it opens on the live competition, as before, with the annual prize in its picker, and shows no card when nothing is live.
- The League card's standings come from `islLiveStandings()`, a read-only copy of the League page's rules for the live round. If the two ever disagree, the page is the reference.
- Clicking the League card opens the League page directly. The "← Dashboard" button on the Competitions page is rounded like the other buttons.
- Checked on demo data: the League card shows first, the picker switches to RIDDMAS and Golden Phone, and the card opens the League page. Not checked on live standings.

## 2026-12-10 · RIDDMAS: Day 6 is "2 add-ons" (Inside Sales); a rep on a different schedule gets their own ten days from the Calendar
- Day 6, per Isaac: "we need to change day 6, its essentially the same as day 5" → "you can do the 2 add ons for day 6". New day type "Add-ons sold": an add-on ticket credited to the rep that day (the PestBooker portal's are already left out). The default Day 6 is 2 add-ons for 50,000 RC, in place of "Sell a RIDD Package". If RIDDMAS days were saved in Settings → Competitions, the saved Day 6 stays until it is changed there (the new type is in the list).
- Schedules, per Isaac: "mckay hansen works saturdays and sundays instead of monday through friday ... Everyone deserves a shot" → "can you just use the calendar to decide their days based on their schedule?". When the Calendar has a rep on a Saturday or Sunday inside the competition's two weeks (its Monday through the second Sunday), that rep's Day N is the Nth day they are scheduled in those two weeks: the same ten targets, in order. Their cell on the board is scored on that date, the click-through shows that date's sales, and their dashboard card reads their own day number (no target on a day off; the card stays up through their last day).
- Everyone with no weekend shift keeps Monday to Friday exactly as before. That is deliberate: a weekday shift missing from the Calendar must not renumber a Monday-to-Friday rep's past days.
- A rep on their own days with fewer than ten scheduled gets that many days; the rest never open.
- Both departments (Inside Sales and Loyalty boards). This applies to the running competition, so an off-schedule rep's earlier days are renumbered from Dec 7.
- Checked: unit tests for the scoring (a Wed–Sun rep, a short schedule) and the days picked from Calendar shifts on demo data. NOT checked against the live Calendar or McKay's actual shifts.

## 2026-12-10 · Drew's pay tab against FieldRoutes, Dec 2–10, and four rules Isaac gave from it
Nothing in the app changed with this entry; it records what was found and the rules, so the Office Staff pay build follows them.
- One pull of "Drew S. Pay Tab" (SALES tab) against FieldRoutes subscriptions under Drew's employee IDs. Dec 2–10: 29 subscription sales on the sheet, all 29 in FieldRoutes. 7 in FieldRoutes and not on the sheet: 5 Sold Not Started, 1 cancelled before service with a card on file (#186391), 1 real sale not logged yet (#186472, added Dec 9). Nov 16–24 could not be judged: paid sales had been moved off the SALES tab.
- #186410 and #186452 (sheet lower than FieldRoutes), per Isaac: "the tech upsold it. This will change and be shown as a ticket item once we officially launch" / "Mole was upsold and this wont happen in our new way once we launch on 1/1". So until Jan 1 2027 a technician's upsell can sit inside the subscription the office rep sold, and FieldRoutes' value is then higher than what the rep sold. OPEN for the pay build: an account sold before Jan 1 must not pay the office rep on a technician's later upsell.
- #176220, per Isaac: "a rodent upsell". An add-on sold by the rep on its own: an upsell.
- #136501, per Isaac: "This is a renewal. All ticket items with renewals are paid out differently. Renewals get the flat amount upfront and then the % in the backend so these add ons arent upsells cause they were sold around the time of the renewal". RULE: an add-on sold around the time of a renewal is part of the renewal, not an upsell, and is paid as the renewal is (flat amount upfront, percent on the backend), not at the add-on rate. OPEN: how many days "around the time" is. Not built or checked yet.
- Same day, the open question answered. Isaac: "yes it should do the same for renewals as it does for a new sale". RULE: an add-on added within a day of a renewal (the same window used for a new sale) is part of that renewal and is paid as the renewal is; outside that window it is an upsell. Recorded only: no pay code was changed. To verify in the parallel payroll before the Jan 1 switch: that the app wraps these into the renewal and does not also pay them at the add-on rate.

## 2026-12-10 · Dashboard competition card: no "ALL YEAR" pill; the picker is the name with a small arrow
- Per Isaac (screenshot of the Golden Phone card): "you can get rid of the all year. Im also thinking instead of these white cards you can just have a little arrow with the names instead". The annual card has no pill; the picker in each card's corner is the shown competition's name and a small arrow in white, with no box, and its list reads Inside Sales League / RIDDMAS / Golden Phone without "· live" or "· all year". The device's own list still opens on a click.
- Checked on demo data: the picker switches cards and the League card still opens the League page.

## 2026-12-10 · Content Calendar: the promotion library and builder replace the Promotions card
- Per Isaac, on his library mockup: "This would almost replace our promotions table in the bottom is what I am trying to do"; on the in-app mockup: "we can get rid of the ad preview but i like it lets do it. Under lead service, have pest, rodent, mosquito, mole, termite".
- The Promotions card (one dropdown, one table of lines) is gone. In its place: a Promotion library (one card per promotion: Live now / Up next / Scheduled / Ended / Not scheduled, name, dates and markets from the calendar, what it is and its price) and a Builder for the card picked. Page order is calendar, library, builder, weather.
- Builder, left: lead service (Pest, Rodent, Mosquito, Mole, Termite), what is included on the first visit, free or bundled monthly rate where the pair has one, the promotion's own initial and regular price, the reason it is included, a goal, and the offer line, which writes itself in Isaac's wording ("A full … start-up: $X of service, $39 to start your plan. …"). Right: Hooks (three), Body (the problem paragraph and the assembled primary text), Headline (headline, description, button), More lines (the lines the calendar wrote before, with anything typed over them). No ad preview.
- Nothing saves until Save, the service included: changing a promotion's service on Save changes the calendar slots it sits on and carries its name, typed lines and fields with it.
- "$X of service" is the lead service's regular price plus the included treatment's (pest $199 + rodent $249 = $448), from the per-service regular prices already on the calendar. Isaac's mockup doubled the lead price ($398); the per-service prices are the real ones, so those are used. No value is claimed where a service has no regular price (Mole).
- Hooks, problem paragraphs, reasons and goals are the ones in Isaac's library, by what the promotion is about (rodent, termite, mosquito, pest). Mole has none and starts empty. Two departures from his text: the proof sentence uses the figure already in the app ("Rated 4.8 stars across 15,000+ reviews", read from ridd.com Dec 7) rather than his "17,000+ reviews", which has not been checked; and the third pest hook drops its hard-coded "$39" so it cannot disagree with the price field.
- Stored with the year as contentCalendar[year].deals = { '<deal id>': { price, reg, reason, goal, h0, h1, h2, problem } }, only what differs from the written version. Names, typed lines, built and hand-written promotions are untouched and still load.
- Not built: "Duplicate for next year" (Duplicate still makes a hand-written copy), and his evergreen "Bug-Free Guarantee" card, which is a promotion to add by hand.
- Checked on demo data: cards and builder render at desktop and phone width; typing a price rewrites the offer line; changing the lead service and saving moved Nov and Dec on the Standard row and left the Warm row alone; a hook typed and saved shows in the primary text; New promotion adds Mole. 64 app tests pass (one new), CI passes. Not checked on the live config.

## 2026-12-10 · Sales dashboard: League and Golden Phone cards show the rep's place and a pacer; revenue pacer rounded
- Per Isaac: "lets gamify the card on the sales dashboard for inside sales league and for golden phone a bit more. Keep it simple but reps should have a pacer there too showing how they are pacing for the comp." / "Also bump the Hit box a bit higher in the boxes" / "on the revenue pacer can you also round out those boxes and the bar".
- League card, for a rep: their place set big, division and revenue passed, the gap that decides their round (behind the promotion spot, behind the rep above when going down, behind 1st in the Premier League, or clear of the rep chasing them), who they would swap with, one bar (their revenue against the rep to catch; when holding a spot the bar is full and the tick is the chaser), and "on pace for $X this round" = passed so far ÷ days gone × days in the round. That projection is Claude's reading of "pacing", not a rule Isaac set.
- Golden Phone card, for a rep: their place on the year, serviced new revenue, the gap to the rep above (or below when first), and the same bar and pace tick as the Golden Phone board (revenue against the $750,000 minimum; tick = even pace through the year).
- For an admin both cards show the top three instead. Loyalty Royalty is unchanged (it has no board to read yet).
- Revenue pacer: the verdict chip (Hit, Ahead, …) sits 8px higher and is rounded; the day boxes, the week box and the bar are rounded; the pace tick still stands taller than the bar. Applies to every pacer card.
- Checked on demo data as an admin and as four reps (going up, going down, first in the Premier League, mid Division 1): places, gaps and bars matched the standings. Not checked on live data.

## 2026-12-11 · Dashboard competition cards one height; pacer titles
- Per Isaac: "when i select the dropdown between cards on the competitions, i want to make sure theyre the same size in height. Inside sales league is larger than RIDDMAS for example". Every card on the Sales dashboard is the League card's height (208px; 232px on a phone); a shorter card's last line sits at the foot. Checked on demo data: every pick in both departments measured the same, as an admin and as a rep, at desktop and phone width.
- Per Isaac: "on the pacers get rid of the little descriptions that say inside sales and loyalty" / "And the headers are New Revenue and Renewal Revenue". The department word beside each Office Staff pacer title is gone, and the titles are capitalised (New Revenue, Renewal Revenue; a rep's own card reads New Revenue or Total Revenue).

## 2026-12-11 · Me pacer matches the team's Revenue Pacer; TV board rounded; signed agreements are a day behind in RevHawk
- Per Isaac, on the "My pace" mockups: "yeah the Me pacer can match the team tab" (and "the Me pacer should be the same height as the one on the team tab"). For Office Staff the Me (and My Team) pacer now uses the same card layout as the Revenue Pacer: to-go beside the verdict, the year beside the big number, day boxes ending in a Week box, and no "Today" line under the card. Other departments are unchanged. Not seen on screen: the demo data has no Me card for an Office Staff login.
- Per Isaac: "we need to round the boxes on the tv display so it matches". Every box on the TV board has 12px corners and its bars are rounded. Checked on the demo board.
- Signed agreement on the TV board. Found Dec 10, 10:30pm MT, from RevHawk's own tables: FieldRoutesContract (FieldRoutes /contract/get) is complete for past days (Dec 1-9: a contract row for about 9 in 10 new subscriptions, every row since Dec 8 carrying its subscription ID) but it is loaded once a night (newest row loaded Dec 10 ~1:30am MT, newest FieldRoutes update in it Dec 9 6:39pm). FieldRoutesSubscription already had all 42 of Dec 10's subscriptions; none had a contract row. So the board, which shows today, cannot get today's signatures from RevHawk; it only has the app's own FieldRoutes pull (the "signed contract" note). Nothing changed in code for this. The ask for RevHawk: load FieldRoutesContract as often as subscriptions.

## 2026-12-11 · TV board revenue card trimmed (mockup A, goal on top)
- Per Isaac: "I really like most of it but the little descriptions i dont love and i think we could just make this a bit cleaner", then "do A but you can put the goal Above the big orange instead". The card is now: label, sales count and the By office / By source buttons on one row; the goal and its bar; the big number with the prior period, Renewal and Total in one row beside it. The small line of renewal figures (count, ACV, MY, $/mo, signed, auto pay) is gone from the card; the goal line reads "Goal $X" and "Goal hit" or "31% · $X to go". Clicking the card still cycles new / total / renewal.
- Checked on the demo board at 1920x1080 (This week). Not checked on the live board.
- Later the same day, per Isaac: "actually i take it back put the goal part back underneath again". The goal and its bar sit under the number, as in mockup A. Checked on the demo board at 1920x1080.

## 2026-12-11 · TV board: PestBooker's sales count in Rec mix
- Per Isaac: "pest booker as a sales rep should count toward recurring mix" / "on the tv display". The Rec mix tile and its drill now count sales whose seller is PestBooker (recurring over all, renewals and add-ons still out). Every other tile still leaves PestBooker out with the house account; 6 Brothers stays out of Rec mix whoever sold it. Not checked on live data: the demo data has no PestBooker seller.
- Close-rate drill, found the same night (nothing changed): the headline is Plaibook's own close rate, whose denominator leaves out qualified leads with no sales conversation, and the Qualified list is pulled by arrival day while Plaibook counts a lead on the day it books. So the lists need not add up to the headline (Andrew Peterson 1 of 7 with 1 + 5 listed; Jason Borup 1 of 2 with 1 + 3 listed, 4 qualified). Two fixes offered to Isaac, not built: reword the headline, and date the list by Plaibook's counting day (server job).
- Same day, per Isaac on the Rec mix drill's "Excluded · RIDD Account, 6 Brothers" column: "ridd acount is a sales rep and 6 brothers is a sales rep now but you can hide that, we turned them off they arent doing anything now". Rec mix now counts RIDD Account's sales as well as PestBooker's; its third column reads "Excluded · renewals". No drill column names 6 Brothers any more (a sale sourced 6 Brothers is still left out where it was). The other tiles still leave RIDD Account out; that was not asked. Not checked on live data.
- Same day, per Isaac: "pest booker shouldnt count towards acv on the tv display either". Found why it was counting: the system-name list has "pest booker", but FieldRoutes sends the seller as "Booker, Pest", so the list never matched it. ACV now leaves PestBooker out (matched on the two words in either order) and its drill lists those sales under Excluded; Rec mix uses the same match to count it. The other tiles (avg initial, avg recurring, multi-year, signed, auto pay) were not changed, so PestBooker still counts in them until Isaac says otherwise.
- Same day, per Isaac: "you can remove the descriptions of what is excluded on tv display". Every drill's third column reads "Excluded" with no list of what is in it.
- Not checked on live data (no PestBooker seller in the demo data).
- Later the same night, per Isaac: "pest booker should be excluded from all metrics except the large new revenue number and it should also show on latest sales and on the leaderboard and still under the by office and by source buttons". PestBooker is now out of every metric tile on the TV board (avg initial, avg recurring, ACV, multi-year, Rec mix, signed agreement, auto pay) and listed under Excluded in their drills. This replaces "should count toward recurring mix" from earlier the same night. The revenue number, Latest sales, the leaderboard and the By office / By source breakdowns are unchanged and keep it. RIDD Account still counts in Rec mix. Not checked on live data.

## 2026-12-11 · Poster look carried to page titles, Commissions (Office Staff), Scorecards scores and Marketing tiles
- Per Isaac: "im really like the vibe of what we have built with the sales dashboard and the competitions. Can you take a look at the entire app and see where we can incorporate the same themes"; on the mockups: "no commissions dont need to be ranked"; "on scorecards, i like the vibe. for the rep you can pull in their PFPs ... the main point of that view was to show the monthly scores at a glance and theyr annual average"; then "i like the poster look go ahead and do a simple scan through and make changes where you can and ill just fix thigns again if needed"; "i really like our tv display if that helps as a reference too".
- Page title (top left of every page): the display face. Its 'tracking-wider' class had been putting it in the mono face.
- Commissions, Office Staff, one pay period: the two small boxes and the five-box pipeline strip are a dark poster for the stage that pays (figure big in yellow, accounts, reps and sales under it, its bar) with the other stages as rounded tiles beside it. Same figures, same bars; no pay calculation touched; the rep table is not ranked. The "Live · the app's own pay engine…" and "Log a sale, the sales list…" lines are gone. Technicians and Sales Reps tabs untouched; the full-year view untouched.
- Scorecards, Scores view: month cells are rounded boxes in their zone colour (an empty month is a dashed box), months are named Jan–Nov, the year's average is big in the display face, each team's average sits in its card's corner, and the description under the team name is now the card's hover text. Profile pictures were already used there.
- Marketing dashboard tiles: every tile has the card's charcoal bar (they had orange, teal or black by group).
- Checked on demo data, where Commissions and Scores are empty: the layouts render with no errors. Not checked with real figures.
- Not done in this pass: Scorecards Meetings view, Wallet, Calendar, Queues, the other Reporting tabs, Pricing, TV drills.

## 2026-12-11 · Me pacer follows the page's date range; scorecard scores only when complete; score colours; Sales Mix bars
- Me pacer (Office Staff), per Isaac: "get rid of those 3 [Today / Week / Year] and have that pacer be tied to the date range at the top ... if someone selected this month, it could show the weeks theyve had in that month. If they select this year, the boxes on the bottom could show the months for the year." The buttons are gone. The boxes are days for Today / This week (as before), the Sunday-to-Saturday weeks for a range of up to about six weeks, and months for anything longer; the last box is the range's total (Week, Month, Year, Total). A box is green when its goal was met, red when a past one was missed, outlined for the current one. Each box's goal is the same goal arithmetic the bar uses, summed over its days. On a phone more than seven boxes wrap into two rows. The verdict chip and the words beside it are raised together, so they line up.
- "We need to make sure we account for mobile with ALL of this ... so much of this app will be utilized by reps on their phones." Checked at 390px wide on demo data: the Me pacer for Today, This week, This month and This year, with no sideways scroll. The other pages changed today were not all re-checked at phone width.
- Scorecards, Scores view, per Isaac (a team lead showing 44 from one metric): "we werent going to display a score until a scorecard was completed for the month fully and not just off of one metric". A month shows a score only when its scorecard is finalized or every metric on that month's scorecard has a score; otherwise the box is empty and the month is out of the year's average, the team average and the ranking. (Dec 9 had applied this to the Meetings board only.)
- Score colours everywhere a scorecard score is coloured, per Isaac: "Anything above a 90 is green. a 100 would be like a platinum. 80-90 is yellow. below 70 is red". 70 to 80 was not given; it is orange until he says. Labels: 100 Perfect, 90+ Strong, 70 to 90 Watch, under 70 Intervene (Intervene began under 75 before).
- Sales Mix table: the bar fills are rounded, per Isaac: "round these bars on the sales mix table".
- 64 app tests pass, CI passes. Scorecard changes not checked on live data (demo has no saved scorecards).
- Scorecards, Meetings view: the meeting-date boxes are pills like the "+ Log" beside them, per Isaac: "can you round off these boxes to match?". Not seen on screen.

## 2026-12-11 · Sales Rep competition colours; Open in the hero's corner; first pass of the app audit
- Per Isaac: "can you move the open box to the top right for the competitions and then for sales reps can we get another color palette?" with what each competition is about. Each Sales Rep competition has its own poster colour (COMP_POSTER in nrla-and-comps.js): No Bad Days smiley yellow with dark type; The Greatest Day in D2D navy; Top Gun sunset orange; Spring Cleaning teal; PR Week hot pink; UNKNWN indigo; Team Week green; Kobe Week Lakers purple with gold type; Last Man Standing wolf grey; NRLA black with gold type. The colours are Claude's picks from his one-line descriptions. A competition's boards use the same colour as their accent (No Bad Days a darker amber, so it reads on white). The hero's Open button is on the top row, right. Seen on demo data at desktop width; phone width has no sideways scroll.
- App audit, first pass (his brief of the same night). Checkpoint tag `audit-checkpoint-2026-12-11` (local). Measured on demo data in a headless browser: 6 roles (admin, rep_office, rep_loyalty, rep_office_lead, admin_director, auditor) x 14 pages x 8 widths (320 to 1440) = 672 page loads: no sideways page scroll on any, no script errors. Controls under 28px on a phone: Content Calendar 223 (the grid's dropdowns), Media Plan 20, League page 15, Pricing 9, Commissions 3. The shipped script is 7.3 MB before the build minifies it (2.0 MB gzipped unminified). Nothing in the backend, database, sign-in or live data was audited in this pass.
- Phone: a pacer total of $100k or more reads "$110k" in its box on a phone (it was cut off as "$109…").

## 2026-12-11 · Audit step 1: phone tap targets; Sales Rep and Technician logins looked at
- Per Isaac: "yes do all those steps. And yes you need to look from a sales rep too cause those are the reps using it on mobile a lot." Sales Rep (rep_sales, rep_team_lead, rep_partner) and Technician logins were loaded on demo data at 320 and 390px on every page they can reach (their dashboard, Competitions, Pricing, Wallet; team leads and partners also Settings): no sideways scroll, no script errors.
- Found and fixed, phones only (640px and under), nothing changes on desktop:
  - The standard control box (tabs, dropdowns, toggles, search boxes) was 28px tall on every page; it is 36px.
  - Price sheet: its pills and buttons were 23 to 25px tall, now 36px; text under 10px (46 to 55 pieces of fine print at 8 to 9px) is brought up to 10px.
  - League page: "Lock here" / "Lock in Premier" were 15px tall; same look, thumb-sized hit area.
  - A regression from earlier the same night: raising the verdict chip 8px made it run into the Today / Week / Year buttons on the Sales Rep "My pace" card on a phone. The raise now applies to the Office Staff layout only.
- Re-measured after the change: 204 page loads (admin, rep_office, rep_office_lead, rep_sales x 17 pages x 320 / 390 / 430px), no sideways scroll, no script errors. Still small on a phone: the League page's info and +/- buttons (22 to 26px), the Content Calendar grid and Media Plan fields (admin, desktop tools), the Calendar tab's checkboxes (12px).

## 2026-12-11 — Ended session showed the app with $0 instead of the login screen
Seen on the live site in Isaac's Chrome (admin): the token refresh was refused (400), after which every table answered with no rows and the dashboard stayed on screen with 0 sales and 0 competitions. Cause: the auth listener mounted the login screen but left the loaded profile in state, so the resume resync kept running, pulled empty rows, and painted the app back over the login screen.
- `boot.js`: session gone while a profile is loaded → clear the profile and reload (lands on login).
- `resyncFromCloud` and the dashboard freshness refresh skip when there is no session, so empty rows can't replace loaded data.
- `refreshSalesData`: overlapping calls share one request burst (resume fired it twice 270ms apart: sales, leaderboard, unlogged sales and add-ons each pulled twice).
Not reproduced in the demo build (no auth there); checked by build, CI and a demo smoke load only. Why the refresh was refused is not known.

## 2026-12-11 — Phone pass: stacked rows in place of sideways-scrolling tables
Per Isaac ("finish up the phone pass… whatever we need to do for views to be functional from table to table"). At 640px and under:
- Inside Sales League: each rep row is stacked (position, name, passed in full, bar, gap, MY/ACV/autopay, where they are headed, lock links). It was an 820px row in a side scroller and the passed number was cut off. Division header runs full width.
- Scorecards, Meetings: one block per rep (name, score, Review, Coaching/Annual, focus areas, goals). Was a 1040px table.
- Scorecards, Scores: name and the year's score on one line, the months six across under it. Was an 820px table.
- RIDDMAS day by day (both boards): the title no longer breaks one word per line; the rep column stays put while the days slide (`.stick-l`).
- Pay stub: the four figures are two across so "Tier pays" is not cut off.
- The word "null" beside the League round picker (everyone but admins, any screen size) is gone: `append(null)` wrote it.
Desktop layouts are the same code path as before. Checked on demo data at 390px (screenshots) and a 204-load sweep at 320/390/430: no sideways page scroll, no errors. Not checked on live data.
Left as is: NRLA board for Sales Reps (standings prize column scrolls sideways, time-zone line is cut), Calendar agent chips (a chip scroller), Users table in Settings, pay stub line table (9 columns, scrolls).

## 2026-12-11 — Office Staff Revenue Pacer: one stream at a time, picked from a dropdown
Per Isaac: "get rid of the 2811 to go and the ahead or behind and lets change that into a dropdown that shows the pacer between new, total, and renewal instead and then we dont have to display both… for office staff sales reps default to new revenue. for loyalty reps default to renewal rev."
- The team Revenue Pacer (the card that showed New and Renewal together) shows one stream; the stream's name is a dropdown: New Revenue, Total Revenue, Renewal Revenue. All screen sizes.
- Default: Renewal for Loyalty profiles (`_isLoyaltyProfile`), New for everyone else. The viewer's pick is kept on their device (`ridd_pacer_pick`).
- "$X to go today" and the Ahead / Behind / Hit box are gone from this card. The bar colour, the square and the signed gap still say ahead or behind.
- Total = New + Renewal added (`pacerTotalStream`): revenue, goal, year, and each day / week / month box by date; the pace tick is the two ticks weighted by their goals. No sale is counted differently.
- The "My pace" card (one stream) is unchanged and keeps its verdict box.
Checked on demo data at 390 and 1400: New −$52,333 and Renewal −$29,644 give Total −$81,977; Loyalty profile opens on Renewal. Not checked on live data.

## 2026-12-11 — Phone: no table scrolls sideways
Per Isaac: "go ahead and fix nrla board, pay stub line table, users table in settings, and wallet for sales reps. Yeah on mobile we shouldnt be able to scroll horizontally."
- `cbTable` (every competition board, 13 uses): on a phone a table with more than three columns is one block per row (rank and name on top, each other column under it with its heading, a bar column full width). Three columns or fewer just shrink to fit. Column sorting by tapping a heading is desktop only.
- Real tables marked `ph-stack` (pay stub lines; Settings → Users): one block per row, each cell beside its heading. Layout is CSS; `shell/app-shell.js` writes the heading onto each cell, on phones only.
- RIDDMAS day by day: one block per rep, ten days five across (`_ocDayGrid`). Replaces the sticky-column version from earlier today.
- Calendar agent chips wrap. NRLA time-zone chips wrap. Wallet has its top-bar title (`wallet` was missing from `TAB_TITLES`).
Checked on demo data at 390px: no side scrollers left on the dashboard, scorecards, calendar, wallet, competitions, League, pricing, commissions, Sales Rep dashboard or Settings → Users; 204-load sweep at 320/390/430 with no page overflow and no errors. Not looked at: Queues, Reporting tabs, Marketing tabs and the other Settings panels (admin desktop tools), and boards that have no rows in demo data.

## 2026-12-11 — Scorecard writers: correction and the director gap
My audit note earlier today said any signed-in user could write scorecards, call audits and meeting notes, and delete renewal worklog rows. That was wrong: I read the original table files and missed `20260920_scorecard_write_policies.sql` and `20261202_renewal_worklog_rules.sql`, which already limit them (if they were run in Supabase).
Real gap: `admin_director` (added Dec 10) is not in `is_lead_or_admin()` or `is_office_lead_or_admin()`, so a director cannot save a scorecard. `20261211_scorecard_writers_director.sql` adds it and removes nobody. Open: whether `rep_team_lead` and `rep_partner` should stay in the scorecard list. Not run; Isaac runs it.

## 2026-12-11 — Marketing moves to an admin-only row (`admin_config`)
Per Isaac: "pay settings and indicator config should be admin only", then "just fix what you need to".
Finding: the Marketing and Spend pages save into `indicator_config.competitions.extras.marketing`, and that row is readable by every signed-in user (opened in July so reps' competition boards work). So spend by channel and office, rep wages by person, QuickBooks rules and allocations, the media plan, the content calendar and goals were readable by any rep from the browser. `indicator_config_history` (a copy of the row per save) was readable by everyone too.
Not done as asked: `indicator_config` and `pay_settings` are not closed outright. Reps' competition boards read the first and their pay stubs are worked out in the browser from the second; closing them breaks both.
Done instead:
- App (`config-sync.js`, "Marketing vault"): Admin and Admin - Owner load marketing from `admin_config` and save it there (compare-and-swap on `rev`); it is left out of the shared-config payload once the vault holds it. In memory it is still `state._compExtras.marketing`, so no marketing page changed. Other roles never load or keep it. With no `admin_config` table the app behaves exactly as before.
- Migration `20261211_admin_config.sql` (not run; Isaac runs it AFTER this build is live): creates the table and its history, copies the live block and every stored snapshot's block, then removes them from `indicator_config` and its history, adds a trigger that keeps marketing out of the shared row, and limits config history to admins. Undo is at the bottom of the file.
- Who can read marketing after it: roles `admin`, `admin_rep`. Not the Director of Inside Sales, not Developer.
Checked: `app/test/marketing-vault.test.js` (table missing, after migration, save, conflict, unsaved change kept on resync, empty vault, first insert, rep/director/developer get nothing) against a stand-in for Supabase; build, CI, demo load. NOT checked against the real database: the SQL has not been run anywhere.
Open: `pay_settings` (company-wide pay rules) is still readable by every signed-in user.

## 2026-12-11 — FieldRoutes' clock is Pacific time with daylight saving (sale times were an hour early since Nov 1)
Found while checking why #186040 was not on the TV board (it was hidden because its source, Yelp, is set to not included in Reporting → Configurations → Sources; nothing wrong with the refresh: live pull 2 minutes old, dataset 6).
The app read FieldRoutes time stamps as "UTC−7 year-round" (checked Sep 18, in daylight time). They are US Pacific wall clock, so UTC−8 from the first Sunday of November. Evidence: #186040 dateAdded 07:42:47 → RevHawk row created 15:48 UTC; 43 auto-added sales land 60–67 minutes "late" on the old rule, 0–7 on the new one; `_TZ_RAW_OFFSET` already counts offices from Los Angeles = 0.
Per Isaac: "yeah make sure we account for daylight savings too."
- `core/crm-vocab.js`: `frClockOffsetHours`, `frClockToMs`, `frClockFromMs` (US rule: second Sunday of March to first Sunday of November).
- TV board (`CRM_TZ` and the dataset rows' sale time), the sales queue sort key, Marketing time-to-close and attribution's sale instant use them. Marketing's "Mountain" stamps are real Mountain time now (they were UTC−7 all year, an hour off in summer).
- Which DAY a sale belongs to is untouched: it is still the date on FieldRoutes' own clock.
`app/test/fr-clock.test.js` checks every hour of 2025–2027 against the runtime's America/Los_Angeles rules. Not yet seen on the live board.
Also noted, per Isaac: an add-on such as German Roach is a ticket item on a base plan, so the app naming the sale "Pest German Roach 4" where FieldRoutes says "Pest 4" is expected.

## 2026-12-11 — Pricing: build a package in three steps
Per Isaac, from the mockups ("Pricing: build a package" canvas): "i like B"; "step 1 should be a combo then of plan plus frequency"; add-ons second, "termite control can be an add on as well as also on the base plan stage"; "yes gray out plans so they arent selected twice"; "this will be for all rep types once we rebuild it".
- The price sheet's body is three steps, one open at a time: 1 Pick a plan (How often + the Home / Yard / RIDD Package / Termite Defense cards), 2 Add-ons (the extras, Termite Defense as a tile, and one-time services where the sheet has them), 3 Review & save (the lines, initial, monthly, per day, Save quote). A finished step folds to one line with what was picked and "Change". Next buttons move on; any step header opens that step.
- Termite Defense in step 2: greyed out as "In plan" when it was picked on its card in step 1 (`st.termiteVia`), otherwise a normal add-on tile.
- Every sheet (D2D, Standard, Loyalty) and every rep type: it is the same builder.
- No price, tier, floor, custom-price or quote rule changed: the cards, tiles and `pricingQuote` are the ones the sheet already used. The receipt beside it is unchanged; step 3's Save quote opens the receipt's name box.
Checked on demo data at 390 and 1400 as admin and as a Sales Rep: stepping 1 → 2 → 3 and back, adding and removing Termite in step 2 ($109 → $138/mo, initial $99 → $498 on Standard), no sideways scroll, no errors. Not checked on live data.
Also today: today's new-revenue sales in FieldRoutes (6) against the live TV board read at about 12:40 MT: five match to the dollar (#186684, #186245, #186679, #113314, #185760); the sixth, #186040, is the Yelp one hidden by the source setting.

## 2026-12-11 — Lead sources panel: say which sources are left out, and what that does
Per Isaac: "can you clean up the settings we have for the source logic? Im looking at it and not sure why it doesnt display." (Drew's #186040, sourced Yelp, was missing from the TV board: Yelp had been set to Excluded in this panel on June 17.)
- Top of the panel: "Left out of the app (N):" with each left-out source as a button that puts it back in one click, and a Find a source box.
- The column "Reporting" is now "Counts in the app"; its button reads "✓ Counts" / "✕ Left out". The hover text and the ⓘ text say what it does: the source's sales drop from the TV board, the Sales dashboard, Indicators and every Reporting tab, and are gated out of Sales Rep commission eligibility; the sale stays in the Sales Log.
- The three-line legend under the title is gone (the column groups are labelled on the table).
No rule changed: `reporting_source_config.included` is read exactly as before. Checked on demo data: leave a source out, it is named at the top; search narrows the rows; put back clears it. Not checked on live data.

## 2026-12-11 — Media calendar month cards
Per Isaac: "we need to clean these top media calendar cards up." The month buttons carried the app's 11px control class, which pins a button to 28px tall, so the budget line under each month was cut off (Jan's "$90K" was half hidden).
Now twelve equal cards across the full width (six across on a phone): month, budget in thousands, and a thin bar for its share of the biggest month. The picked month is dark. A red dot marks a month with more placed than its budget. Same click, same numbers (`budgetM`, `C.total`).
Checked on demo data at 1500 and 390: 12 cards, 55px tall, nothing clipped, clicking Jul opens July. Not checked on live data.

## 2026-12-11 — Wages & incentives: inputs in a strip, read-only table (Projections)
Per Isaac, from the "Wages & incentives redo" mockups: "i like option b table you built for now we can roll with that for now."
- Projections: one Inputs strip (wages % of goal, sales per rep, weeks to ramp, Golden Phone / mo, Loyalty Royalty / mo, and a Competition budgets link) above a read-only table: Wages, Reps needed, Reps to start, Incentives, Competitions (each competition's name under its month, one name per competition), Golden Phone, Loyalty Royalty, Total. Once the year has started, an Actual line sits under Wages and under Incentives, and Reps selling is shown.
- The Incentives row now includes the two annual stipends, so Wages + Incentives = Total (the header figure is unchanged).
- No longer on the table: typing one month's incentives by hand, and the per-month hit-rate boxes. Hit rate and prize per competition are in Competition budgets. Months already typed by hand still apply; the strip says how many and has a "clear" link.
- Actuals mode keeps the plan / Actual / Difference table as it was.
No number is computed differently. Checked on demo data: Incentives = Competitions + stipends and Total = Wages + Incentives in every month; Competition budgets opens. Not checked on the live plan.

## 2026-12-11 — Media calendar month view: one board, cheapest job first (allocation Option A)

Isaac picked mockup A from "Media plan: allocating by what the spend buys" ("lets go with Option A i like it").
The month view of the Media calendar is now one board:

- Four tiles: Budget (and the month's goal), Placed (left to place / over), It buys (jobs and new revenue), Blended
  cost per job against the target (contract value ÷ target return).
- Channels ranked by their own cost per job (last three closed months, the same figure the year view shows), with
  the month's dollars (typed, as before), share of the month, jobs (dollars ÷ cost per job), new revenue
  (jobs × the plan's contract value) and return (contract value ÷ cost per job). Channels with no cost per job
  yet sit at the bottom and show dashes; they are left out of "It buys" and the blended cost.
- New typed input per channel: "Most / mo", the most the channel can take in a month. Stored on the plan
  (`mix[j].cap`, `lsaCap`). Nothing fills it in; the app has no data that says where a channel saturates.
- "Fill the cheapest first" (`mkpFillCheapest`, pure, tested in app/test/media-fill.test.js): takes the month's
  budget less fixed costs, leaves every channel without a ceiling or without a cost per job at what it has, then
  fills the rest cheapest first up to each ceiling. It can lower a channel that sits above its ceiling. What does
  not fit stays "left to place". The button is off until at least one ceiling is typed, because without ceilings
  the only honest answer is "all of it in the cheapest channel". Only that month changes.
- "Back to the plan's shares" clears what was typed for that month.
- Removed from this view: the previous/next month columns, the "Placed in <month>" foot row and the goal note
  (the tiles carry those numbers).

The jobs and revenue are straight-line: they assume a channel's cost per job holds at any spend up to its ceiling.
Checked on demo data with stand-in costs per job; not checked on live data.

## 2026-12-11 — League: a locked rep sits at the top, out of the rank

Per Isaac ("put a locked rep at the top of the division and just pull them out of the rank"). On the Inside Sales
League page a locked rep is listed first in their division with a lock where the position number was, and the reps
who can move are numbered 1, 2, 3 below. Display only: who goes up and down, the saved divisions and the frozen
round snapshots are unchanged (locked reps were already skipped when picking who moves).

## 2026-12-11 — League roster list keeps its place

Clicking a rep in the League roster window redrew the list and sent it back to the top (Isaac). The list now keeps its scroll position across the redraw. Not run in a browser: the change is two lines that read and restore scrollTop.

## 2026-12-11 — Inside Sales League: a second format, swaps after Wednesday and Saturday on the last 14 days

Per Isaac: "we are still wanting to look at everything on a trailing 2 week period but we want to have the
relegations and promotions happen every 3 days. Wednesday after shift ends so it changes on Thursday and then
Satruday after shift ends so it changes for the top of the week. build this out but KEEP the 2 week comp option we
have right now. We are going to transition to this at some point though".

- The League has two formats, picked by an admin in the Comp Window bar. "2-week rounds" is the default and is
  unchanged. "Swaps Wed & Sat · last 14 days" (`cfg.mode = 'rolling'`, `cfg.rollStart`).
- One calendar function, `islSchedule(cfg, now)` (pure, tested in app/test/isl-schedule.test.js), is used by the
  League page and the dashboard's league card.
- In the new format the divisions swap after every Wednesday and every Saturday. A swap counts the 14 days ending on
  its day (Wednesday or Saturday inclusive). The live board counts the 14 days ending today. Stretches are
  Sunday–Wednesday and Thursday–Saturday.
- What counts, ties, locks, one up and one down per pair of divisions, division sizes: all unchanged.
- "After shift ends" is implemented as the end of that calendar day, the same way the 2-week rounds close at
  midnight. As before, the swap is applied the first time an admin opens the League page after that.
- Records: 2-week rounds stay in `cfg.history` by round number; the new swaps are kept in `cfg.historyR` by swap
  date. The divisions (`cfg.divs`) are one list and carry from one format to the other.
- Switching to the new format starts it that day: nothing swaps until the next Wednesday or Saturday, and the 2-week
  round in progress is not closed. Switching back sets `cfg.halfFrom`, so 2-week rounds that passed in the meantime
  are not swapped afterwards.
- Add-on figures kept for other logins (`cfg.ao`) are keyed by the counted dates in the new format, so they refresh
  each day an admin opens the page.
- The dashboard card shows "NEXT SWAP · N DAYS LEFT" and drops the pace projection in the new format (a moving
  14-day window does not fill up).

Assumptions to confirm with Isaac: the swap day's own sales count in that swap; one rep up and one down per swap.
Checked on demo data (format switch, a past swap applied, switch back without an extra swap). Not checked on live.

## 2026-12-11 — Loyalty save rate: a renewal is not a cancel

Javier Baptista asked why RevHawk showed him about 66% for Monday Dec 7 (RIDDMAS Day 1, "Save % > 60%") while the app
showed 57%. That day he had 12 qualified RevHawk saves and cancelled 9 subscriptions in FieldRoutes: 12 ÷ 21 = 57.1%.
Two of the nine were old plans closed because the customer renewed (cancellation reasons "Renewal - Outbound" and
"Renewal - Service Pro Upsell"). Isaac: "yeah that logic is correct renewals do NOT count against their save rate."

- A subscription whose latest FieldRoutes cancellation note has a reason starting "Renewal" is no longer counted as a
  cancel, in both the by-day figures (RIDDMAS) and the monthly Save % (scorecards).
  Files: server/services/pay/functions/fetchSaveDays.sql, fetchSaveRates.sql, and their copy in
  netlify/lib/save-rates.js (the parity test passes).
- Applies to cancels dated Dec 1 2026 or later. October and November keep the numbers their scorecards were written
  with (November would otherwise move: for example 17 of Javier's 98 November cancels were renewals). Isaac can ask
  for earlier months to be restated.
- "Expired Subscription" cancels still count. RevHawk's own 66.7% equals 12 ÷ 18, which is what leaving out the three
  expired ones gives, but RevHawk's formula is not documented and Isaac has ruled on renewals only.
- Checked against RevHawk's data for Dec 7: Javier 12 saves, 7 cancels = 63.2%. The numbers on the board change after
  this is merged and the hourly save-rate job next runs. Code-owner paths (server/, netlify/): Isaac's review.

## 2026-12-12 — From the Dec 12 build review (a second Claude session's patch, pasted in by Isaac)

Isaac pasted the six-commit patch from the review session. Read against the code before anything was taken:

Taken now:
- `db/migrations/20261212_profiles_self_update_guard.sql` (NOT RUN; Isaac pastes it). The claim holds: "profiles: self
  update" (20260429_schema.sql:540) lets a signed-in user update any column of their own row, and every direct
  profile write in the app is in an admin screen (admin/user-editor.js, settings-panels.js, admin.js) except the
  photo, which the guard allows. Goals and Slack ID go through definer functions. An UNDO block was added.
- `ymdYear()` (core/state.js) in Retention, team rosters and the scorecard one-service exemption: a bare
  'YYYY-MM-DD' was read as UTC midnight, so a Jan 1 sale counted in the year before. Test: app/test/ymd-year.test.js.
- The dashboard accounts table gets `ph-stack` (stacks on phones).

Held for Isaac's approval, because each changes how Office Staff pay is worked out ("Do not modify production
commission calculations until I approve the architecture"):
- Add-on price floors compared per service (stored value ÷ 12) — server/services/pay/functions/pricingFloors.js.
- Run payroll leaving out sales sold before Jan 1 2027, and one-time services going straight to History by name —
  app/src/sales/sales-queue.js. Note: this would also leave every December sale out of a parallel payroll run in the
  app before Jan 1.
- A manual Commissionable pick not being moved to Below Minimums by the sync — server/services/sync/functions/stageRules.js.

Also ruled by Isaac the same day: expired-subscription cancels DO count against save rate ("That is a audit task if we
have those we dont use that cancel reason so if there are some we need to fix those"); RIDDMAS counts a sale on its
sold date ("sold date is the day to count it he needed to fix that account").

## 2026-12-12 — Isaac's rulings on the held pay items from the Dec 12 review

- One-time services go straight to History when payroll is run, also when FieldRoutes gives no agreement length
  ("yeah one time services can just go straight to history"). Applied in confirmPayrollRun (sales-queue.js): a sale
  whose service name starts "One-Time" is treated as one-time even though the sync stored it as 12 months.
  Not built: charging a one-time service back when its only invoice is refunded ("we could charge it back if you
  are able to capture that"). That needs refunds read from FieldRoutes payments.
- Run payroll is NOT limited to sales sold from Jan 1 2027. Isaac runs payroll in the app on Monday Dec 14 and matches
  it against the Sheets for the same period, then swaps around Jan 1. The double-pay risk at the swap (app run paying
  an upfront the Sheets already paid) is still open and has to be settled before the first real app run.
- Backend pay is moving to a monthly payment; Isaac will send the accounts that are pending a backend. Not started.
- Add-on value is to become initial + recurring × 11, and recurring × 11 when nothing is charged on the initial
  (replaces "per-service charge × 12", Sep 29). NOT built yet: it changes the sync's account split and the app's
  add-on value, and one point is open (whether the add-on's initial charge comes out of the base plan's value so the
  account still adds up to the FieldRoutes contract value). The review's add-on floor fix (÷ 12) is dropped: floors
  will compare the stored per-service price once this is in.
- The manual Commissionable pick fix (stageRules.js) is still held: no ruling yet.

## 2026-12-12 — Pay sheets vs app, pilot (Sean Hernandez, sold Nov 11 – Dec 11) and the service fee on the initial

Isaac shared the Office Staff pay sheets (Drive folder "Pay Sheets": Inside Sales and Loyalty) to migrate onto the app.
Pilot on one rep's SALES tab, 45 rows, all found in the app: 8 pay on the same amount, 30 have the same contract value
but a different commissionable amount, 7 differ in contract value. The sheets value every sale and add-on as
initial + monthly × 11. Repeating causes:
- $4.87: the sheet pays on the service fee charged on the initial visit; the app pays the fee on the recurring
  services only (43 of 124 app sales in the window).
- $220 / $224.87: an add-on with no Commission To pays nobody in the app (Oct 6 ruling); the sheet pays the plan's rep.
- Upsells: $269 on the sheet ($49 initial + $20 × 11), $240 in the app ($20 × 12; the add-on's initial is never read).

Ruling (Isaac): "we pay the 4.87 currently IF the ticket items are added on the account. If they forget, they dont
get paid on it." So the fee on the initial visit is paid when the fee item is on the initial ticket, and not otherwise.
NOT built yet. The sync only knows the initial's extras as one number (contract value − initial − services × recurring),
which mixes the fee with add-on initial charges, so paying it from that number would be a guess. Both this and the
add-on formula (initial + recurring × 11) need the initial ticket's own lines read in the sync; to be built together.
Open: whether an add-on with no Commission To should pay the plan's rep as the sheet does.

## 2026-12-12 — Add-on with no Commission To: unchanged

Isaac: "when an add on has no commission to, they wont get paid that pay period. If we eventually fix it, youll need to
catch that that account has not already received a commission." The Oct 6 ruling stands; no code change. Read in
netlify/functions/fieldroutes-addons-sync-background.js (not re-tested on live): an add-on assigned later folds into
the base sale if that sale is still unpaid, otherwise it gets its own upsell row (`lateAssigned`); either way the
add_ons row carries one `sale_id`, so it is paid once. The pay-sheet match will list the sheet rows that paid a rep on
an add-on the app credits to nobody.

## 2026-12-12 — Add-on swaps must not pay twice (ruled, not built)

Isaac: "if a rep swaps an add on from one name to another, if commissions were already paid, can you catch that to make
sure we dont RE pay commission again?" Today it is NOT caught: an add-on is keyed by subscription + name, so a swap
reads as one removed and one brand-new add-on with its own upsell row and upfront.
Rulings: "yes a rep can be paid on the difference. lets say same day i guess for now and just see how this goes."
To build, with the initial-ticket work in the add-ons sync (netlify/, Isaac's review):
- A swap = an add-on comes off a subscription and a different one goes on the SAME DAY for the same credited rep.
- The new add-on does not pay a second upfront. If it is worth more than the old one, the rep is paid the difference
  only; if it is worth the same or less, nothing more is paid.
- The backend count carries over from the old add-on; the swap is listed in Auditing with both names and amounts.
- The same-day window is a first setting, to be reviewed once there is data.

## 2026-12-12 — Sales dashboard competition card: a live dated competition comes first; cards fit their content

Isaac, from his phone: "the comp cards look good but they take up the entire first screen. I think if theres a date
calendar comp, lets just have that supercede the annual or recurring comps like inside sales or golden phone but lets
still have the dropdown. if we do that, you can now have the cards fit to their individual sizes too."
- Order on the card's dropdown: the live dated competition (RIDDMAS …), then the Inside Sales League, then the annual
  prize. The first one is what shows. This replaces Dec 10's "the League is the default that almost always shows".
- A pick from the dropdown is remembered only for the dated competition it was made under, so an old pick of the
  League no longer hides RIDDMAS, and the next dated competition shows by itself when it starts.
- The fixed card height from Dec 11 is gone: a card is as tall as its content. Side by side they still match.

## 2026-12-12 — Phone dashboard fixes after the tap-target pass (Isaac, from his phone)

- Revenue Pacer: the New / Total / Renewal dropdown sits in the top right corner of the card ("the dropdown box needs
  to sit in the top right of the box"). The stream's own title row is gone when the dropdown is there.
- Me / All and the date button: their joined box was still 28px high while the buttons inside had grown to 36px on
  phones (Dec 11 tap targets), so the words sat low and the top-row boxes were different heights ("the me and all isnt
  justified right, and then the boxes at the top are like different sizes"). The box is 36px on phones and its
  contents are centred. Checked with a copy of those controls at 390px: all 36px, text centred.
- Header: solid on phones. It was frosted glass (see-through with a blur); Isaac saw "this weird fade thats happening
  at the top of the screen". Not reproduced here (no iPhone to test on); the solid header removes the only
  see-through layer at the top.
- Power Ranking is folded by default on the Office Staff dashboard for every role ("for office staff, lets hide the
  power ranking as a default across all rep types"): one line with a Show button, remembered on the device. Sales Rep
  and Technician dashboards are unchanged. NOT run in a browser: the demo harness does not load that part of the page.

## 2026-12-12 — Indicators table on phones: the office picker looks like a dropdown

Isaac, on his phone: "can you do a different or just larger font on the dropdown? its kind of hard to tell". The picker in the Indicators table heading was the column name in small heading text with a 9px arrow. It is now a bordered box, 14px bold, with a 12px arrow. Not run in a browser (the demo harness does not load that table).

## 2026-12-12 — More phone fixes from Isaac's walk-through (Trends controls, Me pacer, TV range)

- Trends on phones: Compare and the metric button share the first row at the same size (the metric was a 28px label
  beside a 36px button), and the rep search has the row below to itself ("move the compare and new revenue up and
  then make the search rep bar span the whole row below").
- Me pacer, Office Staff: the New / Total / Renewal dropdown, as on the department's pacer; the "N more at" words and
  the Behind chip are gone ("just match the all pacer with the dropdown so reps can see how they are doing across
  multiple revenue fronts"). A rep has one goal, and it stays on the revenue it is set against: New for Inside Sales,
  Total for Loyalty (Nov 6). That view keeps the goal bar and the year line and is what the card opens on; the other
  two show the dollars for the range with no goal. NOT decided by Isaac: whether the other views should be measured
  against a goal too. Checked on demo data as an Inside Sales and a Loyalty rep at 390px.
- TV Display opens on Today every time it is opened from the menu, whatever it was left on ("TV display should be
  independent and always default to today when its opened but it DOES have its own date range filter"). The board's
  range was already its own setting (state._tvRange, not the dashboard's); it kept the last range used in the session.

## 2026-12-12 — Loyalty tab on phones: stages swipe, header reordered

Isaac, from his phone: "on loyalty tab on mobile we need to turn the pipeline stages into a swipe left to right. We
also need to swap atlanta up above the search bar, have the search bar span the whole row, and then put the branch to
the right of assign reps button."
- The pipeline boards (class `renewal-board`: Renewals, and the other Loyalty board that shares it) lay their stages
  side by side on a phone and swipe left to right, one stage to a screen (88% wide, so the edge of the next stage
  shows), snapping to each stage. They were stacked. This is the one deliberate exception to "on mobile we shouldnt
  be able to scroll horizontally": the page itself still does not move sideways.
- Renewals header on a phone: first row "Reps: … · Assign reps · office picker", then the search across the full row.
Checked at 390px with a stand-in board (four stages: 329px each, snaps to the second stage, page does not overflow).
The real Renewals board was NOT rendered here: the demo has no renewals snapshot.

## 2026-12-12 — Proactive Outreach on phones

Isaac, from his phone: "proactive outreach needs some help. atlanta dropdown moves up, search bar takes up whole row,
fixe the card with the copy link button."
- Top row on a phone: How this list is built · Results · the office picker. The search has the row below to itself.
- The board swipes one stage to a screen, as Renewals does (it now carries the `renewal-board` class; its tablet
  layout is left as it was). Its stages were 230px wide on a phone, so the left side of a card was about 75px: the
  phone number and its copy button ran into the numbers panel. At 88% of the screen the left side has room.
- The tab's outer card has 10px padding on a phone (was 16px), so the cards get the width.
NOT rendered here: the demo has no Proactive Outreach snapshot. Check on the phone.

## 2026-12-12 — Daily Pulse on phones: the net growth numbers

Isaac: "on mobile daily pulse we need to fix those numbers above the graph." The header grid (a label column and
three windows) was wider than a phone, so the minus sign and the dollars broke onto two lines. On a phone it is now
three equal boxes (7 days, 30 days, 12 months): the net with its sign on one line, thousands shown as K, the % of the
book under it. Same numbers and the same click for the accounts; desktop unchanged. NOT rendered here: the demo has no
reporting snapshot. He also asked what the first numbers on this card should be; ideas sent, nothing else changed.

## 2026-12-12 — Marketing tabs on phones

Isaac: "top tabs here on marketing need to be fitted a bit better". Six tabs did not fit across a phone: "Media Plan" and "Content Calendar" wrapped onto two lines and were cut off. On a phone the six are one full-width dropdown, like the other tab bars there; desktop keeps the tabs. Checked at 390px on demo data: 348x36 dropdown with all six, switches to Media Plan, no sideways overflow.

## 2026-12-12 — Marketing dashboard on phones: no Revenue per lead tile

Isaac: "on mobile you can hide the revenue per lead card we dont need that one really". Hidden at phone width only (CSS); desktop keeps it. Mockups for a phone layout of the channel metrics table were sent the same day ("Channel metrics on a phone" canvas: A a card per channel, B one measure ranked, C three columns that fit with tap for the rest); nothing built from them yet.

## 2026-12-12 — Channel metrics on phones: one measure at a time, ranked (mockup B)

Isaac: "i like channel metrics option B just include CAC $ AND CAC % just with a / inbetween". On a phone the
All measures table (Marketing → Dashboard) is a ranked list: chips pick the measure (Spend, New revenue, ROAS, Leads,
Bookings, CAC $ / CAC %, Lead → Booked), rows are listed highest first (lowest first for a cost; months stay in
calendar order) with a bar, a tap opens a row's other measures, and the RIDD total sits at the foot. CAC is one chip
and one cell, "$ / %", ranked on the dollars. Opens on ROAS when QuickBooks spend is loaded, else New revenue.
- For channels a phone uses this list in place of the fuller Channel metrics table (budget share, plan vs actual,
  the unassigned-spend line), which stays on desktop.
- Bars are one colour. The mockup coloured them against a 2.50x target; no target is wired here, so none is implied.
- Same cells and arithmetic as the table. Checked at 390px on demo data for layout only (chips, rows, open row, no
  sideways scroll): the demo has no channel figures, so no numbers were checked.

## 2026-12-12 — Media Plan on a phone: one month drives the tab (mockup A)
Per Isaac ("media plan tab needs some major help for mobile ... lots of tables that slide horizontally", then "we can do plan a for media plan"). At phone width, on Projections, a Showing card picks a month or the whole year and every card reads it as a list: Media calendar (budget, left to place, channels cheapest job first with the month's dollars typed in place, ceilings and Fill the cheapest first behind a Ceilings button), What it buys (four figures, channels under "By channel"), Wages & incentives (one column), Seasonal curve (share of the year plus that month's goal, spend, wages, incentives). The levers fold to one line with Edit. Whole year is read only for the channel dollars. Same numbers and the same saves as the desktop; the desktop page is unchanged. Not done: Actuals, and the Offices tables, still slide on a phone.

## 2026-12-12 — Marketing → Calls counts sales calls only
Per Isaac ("this should be for sales only", then "premiere league and division 1 are the 2 that matter"). The hourly Plaibook pull now counts only inbound calls Five9 put in the Premiere League or Division 1 queue, for calls by source, by queue and by hour. Before, it pulled every inbound line and the page hid customer lines by name, which let customer and Loyalty calls that carried a marketing source through, and kept the test queues. Dec 1–11 2026 read from Plaibook: 4,867 inbound calls on every line, 516 in the two queues. Left out by this rule: calls with no queue (1,489, of which Plaibook marks 26 as sales calls) and Spanish - New Customer (3). Months saved before the rule are read again on the next run (each month now carries lines: 'sales'). Unchanged: "Missed, not returned" is Plaibook's own report and still covers every line; the lead tables (reached, first response, lead sources) count leads, not calls.

## 2026-12-12 — Content Calendar on a phone: pick a period, see every market (mockup A)
Per Isaac ("content calendar on mobile also needs a sweep", then "lets do option A"). At phone width a Showing card picks one of the calendar's 13 periods (it opens on the one running now) and the grid's column for that period becomes a list: each market with its focus dropdown; "Edit markets" opens the name, satellites, climate and Remove for each; "Running in <period>" holds the Standard and Warm promotion dropdowns, and the promotion's name opens it in the builder. Prices fold to one line with Edit. Weather and demand is one block per market instead of a table. Same fields and the same saves as the grid; the desktop page is unchanged. Not changed: the Promotion library and the builder.

## 2026-12-12 — Spend on a phone: one month drives the tab (mockup A)
Per Isaac ("spend tab also needs some mobile mockups", then "do a"). At phone width a Showing card picks the month, and Marketing spend, Wages and Incentives each keep three columns: the name, that month, the year's total. The tables are the desktop's own with the other eleven month cells removed, so wage and incentive boxes save exactly as before; channels get a bar for their share of the month. The mockup also drew Spend by market and the QuickBooks lines; those are not on this tab (by market is parked since Nov 16, the lines moved to the QuickBooks tab Nov 30), so they were not added. Desktop unchanged.

## 2026-12-12 — QuickBooks tab on a phone: each charge as a block (mockup A)
Per Isaac ("quickbooks lastly also needs new mockups on mobile", then "do a again"). At phone width each charge is a block: payee and amount, date · memo · account, the same Counted as picker full width, then why it landed there and its offices. Not assigned yet still comes first in red. The toolbar stacks: search on its own row, year and month, bucket and sort, CSV. The first 100 charges of each section show, with a button for the rest (up to the desktop's 500). Same picker and the same saved rules; desktop unchanged.

## 2026-12-12 — Player card on a phone, and cancellation reasons on the Retention view
Per Isaac (the headline-then-rows mockup, "I want to make sure we still bring in all the same data ... I dont want anything to be missing"; and "under retention with any of the attrition numbers ... a little table on the retention card showing their cancellation reason breakdown"). Phone width only: Sales shows revenue with its switch, Subscriptions and Audit % on top, then every other stat as a row; Retention shows Attrition (excl. 3-day ROR), Active of serviced and Cancelled on top, then every tile as a row in the same groups and order, each still opening its accounts. Records, the calendar and the charts are unchanged. All widths: a Cancellation reasons table on Retention, the Cancelled tile's own accounts (serviced, then cancelled) grouped by the FieldRoutes cancellation reason, so it adds up to that tile; an account with no reason reads "No reason given"; a row opens its accounts. The card is shared by every rep type, so Sales Reps and Technicians get the same change. No number is computed differently.

## 2026-12-12 — Daily Pulse on a phone: the book today and what moved it (mockup B)
Per Isaac ("do option b"). At phone width the three net-growth boxes become one headline, the book today, with the net for the window picked (7 days, 30 days, 12 months; opens on 30 days) and four lines under it: the book at the start of the window, plus new serviced, minus churned, equals the book today. Start, new serviced and churned are the same figures the boxes showed. The book today is new on the page: it is read exactly as the starting book is (serviced, annual recurring value above zero, not cancelled, as of today). When it differs from start + new − churned, the difference is its own line, "Other changes" (renewals, a changed annual value, cancels not counted as churn), so the lines always add up to the headline and nothing is folded in. New serviced and Churned open their accounts as before. Desktop unchanged.

## 2026-12-12 — Hand-typed colours brought onto the RIDD brand board
Per Isaac (he sent the RIDD Pest Solutions brand guide: sage #5F6C5B, cream #FBF4DA, charcoal #323230, orange #DF643A; "these are our colors, brand, etc so use these"). Colours typed by hand in the screens that are not on the board were swapped for the nearest board colour or the theme's own tokens: greens #15803D / #16A34A and teal #2F5D62 → sage #5F6C5B; ambers #B45309 / #D97706 → rust #A9441F (the theme's --warn, a darker orange); dark red #B91C1C → #DC2626 (the theme's --bad), with their tints. 412 places in admin, core, indicators, integrations, pay, reporting, sales, shell and styles. Where two series on one chart or legend would have become the same colour, the second takes light sage #8E9C8A (Daily Pulse serviced, Technician on the revenue-by-type chart, Agency on the spend legend, two categorical palettes) or the text colour ("On plan" chips). Not touched: competitions (their own poster looks, by design), dashp and ticketdata (another developer's screens), and the page grounds (#F4F2EC stays; the board's cream is #FBF4DA). Red stays for losses: the board has no red. No number changes.

## 2026-12-12 — Revenue pacer header: scoreboard (mockup A)
Per Isaac ("can you mockup this part of the revenue pacer i feel like it can look better. the tv display is a good reference", then "i like option a we can start with that"). Office Staff pacer on desktop only: the big number is in the display face at 60px; the signed gap to pace is a pill ("+$5,585 ahead of pace", "behind pace", "over goal", "to goal") in the verdict's colour; the year, which was one line of small type beside the number, is three labelled figures on the right (Year, Goal with % there and what is left to go, Tracking to / On track for with how far short or over) over a thin year bar whose tick is where the year lands at this pace. Same figures as before; "to go" and "short / over" are the goal less the year so far and less the projection. The range bar, the week strip, phones and the other rep types' pacers are unchanged.

## 2026-12-12 — Scorecards: board and scorecard restyled (mockups Board A and Scorecard A)
Per Isaac ("i like the process now though", then "i like scorecard a / I like table a but we need to keep the 2 date columns still cause those happen on different days as the logged part of the meeting"). Layout only; nothing about when a 1:1 counts, what locks, or how a score is computed changed.
Board: the write-up mark reads "✓ Done" on a sage tint or "+ Log" in a solid outline; the meeting-date box beside each stays exactly as it was (the meeting and its write-up happen on different days). The department header has its name in the display face and a progress bar beside "N of M done"; the six dots are a strip of month pills with the same three readings by colour and the selected month outlined; the score is large in the display face in its band colour; rows have a little more room.
Scorecard: the score is large in the display face; the lock is a quiet line, not an orange banner; four tiles sit above the table, one per metric (value, zone, a bar of points earned out of its weight, "23.4 of 35 points"), and a tile opens the same detail its row does. The table stays under the tiles because it carries the "based on" lines, the drill-downs and the boxes typed into when the card is unlocked.

## 2026-12-12 — RIDDMAS day-by-day table: Day 6 column said "RIDD Package"
Per Isaac ("daily targets and the days below dont match?"). Day 6 was changed to "2 add-ons" on Dec 10 in the rule and in the Daily targets list, but the short label over the day-by-day table's Day 6 column was missed and still read "RIDD Package". The label now reads "2 add-ons". Scoring was already on the add-ons rule; only the heading was wrong.

## 2026-12-12 — Pricing tab switched off
Per Isaac ("honestly just get rid of the pricing tab for now on the app we dont need it for now we have it built elsewhere"). The Pricing tab is off for every role through the app's own feature switch (RIDD_FEATURES_OFF in core/config.js). Its code, its permission row and any saved pricing settings are untouched; removing 'pricing' from that list brings the tab back exactly as it was.

## 2026-12-14 — Channel metrics: Projected spend column; RIDDMAS: targets hidden until the day, and kept per year

- **Channel metrics (Marketing dashboard, Month view).** Per Isaac: "lets add a projected column instead of the bar that says over. So Projected Spend, Actual Spend, New Revenue, ROAS, Cost Per Job, Marketing CAC %". The bar and the "523% of $4,465 · over" line under Spend are gone. Projected spend = the channel's budget for the month on the Media Plan (the figure the bar measured against). Actual spend is unchanged (QuickBooks spend placed on the channel) and turns red when it is past the projected figure. "Marketing spend ÷ revenue" is now headed "Marketing CAC %"; the maths is unchanged. The year-to-date view has no Projected column (a budget is monthly), as before.
- **RIDDMAS targets hidden until the day.** Per Isaac: "We want to hide the next days metric until the day of, just so reps dont sand bag to hit a day." For everyone but admins, a day's target reads "Revealed on the day" in Daily targets and "Hidden" over its column until that day starts (on the rep's own ten days when their schedule differs). The RIDDCOIN for the day still shows. Admins see all ten. Scoring is untouched. The targets are still in the app's shared settings, so this hides them on the page, not from someone reading the browser's data.
- **RIDDMAS targets per year.** Per Isaac: "in the settings, i want to be able to adjust metrics up or down OR edit so i can change them from year over year". Settings → Competitions → Office Staff now has a year picker on the day-targets table. A save goes to that year only (`riddmas_days_y` / `riddmas_days_loy_y`, keyed by year). A year with nothing saved runs on the last year before it that has saved days, then on the days saved before years existed, then the defaults, so editing next year never rewrites a finished year. Need has − and + beside the box (1 on a count, 5 on a percent, 250 on a dollar target).
- The Inside Sales column names over the day-by-day table are now built from each day as it is set (they were a fixed list).

## 2026-12-14 — Channel metrics: one dropdown picks the table

Per Isaac: "on the channel metrics table, i think we need to simplify the dropdowns. Its a bit confusing and theres a bunch of options in there it gets convoluted." The card had a table picker (All measures / By office & channel / By month / By rep) and a rows picker (Rows: channels / offices / months / reps) that overlapped. They are now one list: By channel, By office, By month, By rep, Office × channel, Trend by month. Month / Year to date stays beside it and is now one choice shared by every row kind. Titles read "Channel metrics", "Office metrics", "Month metrics", "Rep metrics". No table was removed and no figure changed.

## 2026-12-14 — Media Plan Pulse: projected on top, actual under it

Per Isaac: "for current year, I think the best thing here is to still display the projected numbers cause thats what the media plan is trying to do, but then just like we have in the media plan table, display actuals there too." Once a year had started the four Pulse tiles switched to year-to-date actuals and the plan moved to hover text. Now the big figure is always the plan for the whole year (new revenue goal, marketing budget, ROAS, CAC % · cost per job, the same figures shown before the year starts), and a started year adds an "Actual" line under each with the year to date, coloured by pace against the plan to date (hover gives the pace). No figure is computed differently.

## 2026-12-14 — One loading message at a time

Per Isaac (phone screenshot of Reporting): "it looks like theres 2 downloading pop ups for mobile. Which one is needed?" The "Downloading snapshot… 7%" bar is the real download progress. The dark "Checking for new data…" pill belongs to the saved copy of the page shown while the live page loads; on a phone the bar sat on top of it. The pill is now hidden while the download bar is up and returns if the bar goes away before the live page is ready. Both still exist; only one shows.

## 2026-12-14 — Channel metrics on a phone: the measure is a dropdown

Per Isaac: "on mobile on reporting, with the spend, new revenue, roas, leads, bookings buttons, lets turn that into a dropdown." The row of measure chips (Spend, New revenue, ROAS, Leads, Bookings, CAC $ / CAC %, Lead → Booked) is one full-width dropdown. Same measures, same ranked list under it.

## 2026-12-14 — Indicators table on phones: opens on a branch; the picker takes the heading's colour

Per Isaac: "Lets make this indicators table default to show another branch. I dont like that the dropdown is another color like the box. Lets just make that the same color as the branch color." On a phone the table shows one branch column beside RIDD. Admins opened on RIDD alone; everyone now opens on a branch (their own where they have one, otherwise the first branch in the table's order). Picking RIDD in the dropdown still shows RIDD alone. The picker was a white box on the coloured heading; it is now transparent with the heading's own text colour and a thin outline, so it reads as part of the branch heading. Not run in a browser (the demo harness does not load that table).

## 2026-12-14 — Scorecards on a phone: controls on top, rep type picker on the right, the whole year of months; Active ARR by branch: Total line

- Per Isaac (phone screenshot of Scorecards): "can you fit the dropdowns up at the top? Move office staff with the star to the right. Then why arent we showing the full year of months its just jul through dec showing."
  - The department / Meetings-Scores / month controls lead the strip on a phone, on one row, with the counts under them. Desktop is unchanged (controls at the right end of the strip).
  - The rep type picker (Office Staff ▾ ★) sits at the right of the tab dropdown's row on every Sales tab on a phone. It had a row of its own.
  - The month pills on each team's heading are January to December of the year picked (they were the six months ending at the month picked), on desktop too. On a phone the twelve fill one row.
- Per Isaac: "can you add a total column on this Active ARR table". A Total line closes the Active ARR by branch table: dollars and counts are the branches added up, Book growth is the summed net ÷ the summed book of 12 months ago, Attrition is blank (a rate does not add up; the company-wide figure is on the Retention tab).

## 2026-12-14 — Calendar on a phone: a day at a time, and a tidy toolbar; Daily Pulse headline trimmed

- Per Isaac (phone screenshot of Sales → Calendar): "any way we can get a better view here on calendar to fit better? Also we need to clean those dropdowns and tabs and buttons at the top to fit in line and in rows better that piece is messy."
  - Week view on a phone is a strip of the seven days (each with how many reps are on) and, under it, the day picked: one block per shift with its hours and every rep on it by full name, partial shifts with their own hours. A tap on a block opens the same shift box the grid opens; the day's heading opens the full day; admins get "+ Shift" for that day. The seven-column hour grid left each shift two letters wide. Desktop and the month view are unchanged.
  - The toolbar on a phone is three rows of two, every control the same height: Department | Week-Month, the arrows and Today | the dates, New shift | Settings.
- Per Isaac (Daily Pulse on a phone): "get rid of the descriptions next to the 38.41m ... Get rid of the book today description too and then just add an ARR to the right of the M." The headline is the figure and "ARR" (or "SUBS"). The net change beside it, the "net in the last …" line and the "The book today" label are gone; the lines below still show the start, new serviced, churned, other changes and today.

## 2026-12-14 — Player card on a phone: the range picker sits beside the name

Per Isaac: "can you have the year to date and date above and to the right of the name? We SHOULD have room there". On a phone the range picker (Year to date ▾) and its dates sit in the name's row at the right, one over the other, instead of on a row of their own under Sales | Retention. Retention's "as of" date keeps that row. Desktop is unchanged.

## 2026-12-14 — Settings → Users on a phone: the eye sits by the title, the search takes its row

Per Isaac: "bump the eye up to the right of users, have user take up the rest of the white space on that row, and then make search all take the full row". On a phone the view-as eye is at the right end of the Users title row and the search box spans its row. Desktop is unchanged. Not run in a browser.

## 2026-12-14 — Settings → Users on a phone: one line a person, tap to open (mockup B)

Per Isaac, from the "Users on a phone" mockups: "we can go with option B i like the condensed button options". On a phone each person is one line (photo, name, access profile, a dot for active); a tap opens ID, user name, phone, status, tier and the Edit (or + Add to app) button. Same people, order, paging and actions as the table, which stays on desktop. The "+ Add to app" pre-fill moved into one function both layouts call.

## 2026-12-14 — Run payroll as a pay-run page: reps condensed, Approve all, Run payroll, and Payments history

Per Isaac, from RevHawk's save-commission pay-run screen: "I want to incorporate a similar view for pay runs. You can essentially see all the sales commissionable by rep in a dropdown but it shows condensed initially. You can see the amount, etc. The only thing missing here is a mass approve button that checks off all commissions are being paid and then in the top right there is also a run payroll button that initials the commissions. We need to also keep a history of the pay runs that happen as well."

- The Run payroll screen (Sales → Run payroll, Office Staff) is now one page: a summary (To pay, Reps approved N of M, counts), tabs (All / Ready to pay / On hold / Not payable), and one line per rep with the number of commissions, the amount and an Approved box. A click on a rep opens that rep's stub (the same stub card as before, with Download PDF). It was one stub at a time from a dropdown.
- **Approve all** ticks every rep (and clears them again). **Run payroll**, top right, is the old Confirm payroll and does exactly what it did (stamps the accounts paid, saves the run, Slacks the stubs). New: it stays locked until every rep is approved. Approvals are a check on the screen for this pay period; they are not saved to the database.
- On hold = commissionable sales whose FieldRoutes seller has no app account (the existing held rule). Not payable = the accounts the run stamps as skipped (existing rule). Both tabs list the accounts.
- **Payments** under the run lists every stored pay run, newest first: day, period, upfront or backend, reps, commissions, who ran it, amount; a click shows the reps, CSV downloads every line. It reads the `pay_runs` rows the app has saved on every run since Sep 2026 (one per rep; grouped by day, period, kind and who ran it). Nothing new is stored and no migration is needed.
- No amount is computed differently: stubs are `payrollRunStub`, the run is `confirmPayrollRun`.

## 2026-12-14 — Office Staff backend lock: 2 paid invoices for renewals and for plans billed per service; 4 for everything else

Per Isaac: "lets move the renewal logic. For new accounts, including upsells, lets do 4 paid invoices. For pay per service accounts, its 2 paid invoices. For renewals, lets move the line to 2 paid invoices. Rework that logic for the commissions rules."

- Before: every Office Staff sale locked at 4 paid invoices on the plan since the sale (initial included), renewals too.
- Now (`officePaidNeeded` in `server/services/sync/functions/stageRules.js`): a renewal (subscription or lead source says Renewal) locks at 2; a plan FieldRoutes bills per service (`billingFrequency` 0 or -1) locks at 2; everything else, new accounts and add-ons / upsells, stays at 4. A renewal that is also billed per service is 2.
- How an invoice is counted is unchanged (paid, on the plan, dated on/after the sale, not voided, over $0). A cancelled account is still a chargeback. Sales Reps and Technicians are untouched. No commission amount changes: this only moves WHEN an account locks.
- Effect on accounts already waiting: on the first sync after this is deployed, renewals and per-service accounts sitting at 2 or 3 paid invoices will lock. Nothing already locked or paid is changed.
- The three counts are in Configurations → Commission Rules → Backend lock (two new rows, 2 unless changed). The pages that show "n / 4 paid" show the right number for the account (`backendLockInvoicesFor`); billed-per-service is read from the reporting snapshot, so a screen without it shows 4 for those accounts while the server still locks them at 2.
- Server tests: 5 added (100 pass). `server/` is a code-owner path: Isaac reviews before merge.

## 2026-12-14 — Paid-invoice count: a renewal's invoices since the sold date now count

Found while checking Dylan Kozian's pending backend: when a renewal is on the same service as the plan it replaced (Pest 4 renewed as Pest 4), the customer has that service on two subscriptions, so the counter (`server/services/sync/functions/invoiceMap.js`, rule 2) could not tell which plan a billing invoice belonged to and left it out. About ten of his renewals with 2 or 3 paid invoices read 0. Per Isaac: "with all renewals, you just need to look at the sold date and its paid invoices SINCE the sold date".

- Rule 3 (new): a billing invoice whose service is on more than one of the customer's subscriptions goes to the one that was live on the invoice date (added on or before it, not cancelled by it). The old plan is cancelled the day the renewal is sold, so every invoice since the sold date lands on the renewal.
- Rule 4 (new): a billing invoice whose service is on none of the customer's subscriptions today (the plan's service was changed after the invoice) goes to the only subscription live on the invoice date.
- Still left out, never guessed: two plans live on the date with the same service, or a service that fits nothing while two plans were live.
- The final select is DISTINCT, so a ticket cannot be counted twice when an old plan and its renewal are both in the batch.
- What counts as paid is unchanged, and `paidCountFrom` still counts from the sale date. Checked against FieldRoutes for the 41 subscriptions on Dylan's rows: the query returns the same paid-invoice dates as the sheet delivered that day. Effect: counts can only go up, for sales the old rule could not match; those accounts will reach their lock. `server/` is a code-owner path: Isaac reviews before merge.

## 2026-12-14 — One RIDDCOIN ledger: a write function for whyridd.com (migration written, not run)

Cam asked (via Isaac) for a narrow write path so `public.riddcoin_ledger` is the only ledger and whyridd.com stops keeping its own rows. `db/migrations/20261214_riddmade_grant.sql` adds two nullable columns (`source`, `source_key`), a unique index on them, `market_feed.riddmade_grant(rep, delta, reason, source_key)` (insert only, idempotent on the key), a `market_rw` login that can call only that function, and `source` / `source_key` at the end of the `market_feed.riddcoin_ledger` view. It follows Cam's draft except: the function is in `market_feed` (functions in `public` are callable through the app's API by default); the column is `user_id` and reps are `public.profiles`; `kind` is set from the key (`order:` spend, `refund:` refund, else grant / deduct) because the table only allows those four; an `order:` spend is refused when the balance in this ledger is short; a reason may not start with "Spin: " (sell-back keys off it). The login is created with no password; Isaac sets it in the SQL editor. Isaac runs the file; nothing was run by Claude. No app code changed: the app already reads every ledger row.

## 2026-12-14 — Office Staff - Office can add users and switch them active / inactive

Per Isaac: "for cam prymak, and maybe this is a user setting for office rep, cam needs the ability to add or inactivate users on the user settings tab". Granted to the user type (Office Staff - Office, `office_staff`), not to one person, as access always is.

- **What the type can do:** open Settings → Users; add a user; switch a user active or inactive. Nothing else in Settings.
- **What it cannot do:** edit an existing user (no Edit button); set or change a password or login email; create, activate or deactivate an admin, Director of Inside Sales, developer or auditor account; change its own account; set pay. A user it adds gets name, email, access profile, office, rep type, phone and the FieldRoutes link; commission rate, pay amounts and revenue goal stay at the defaults until an admin sets them. View-as is hidden for it.
- **Where the limits are enforced** (the screen only hides buttons):
  - Adding: `netlify/functions/admin-set-password.js` now accepts `office_staff` for `create` only, refuses those four kinds of account, refuses `update`, ignores the goal, and writes the three identity fields itself.
  - Active / inactive: `db/migrations/20261214_user_managers.sql` adds `user_manager_set_active(user, active)`, which holds the same rule. No row-level-security policy changed: the type still cannot read or write the profiles table directly.
- **Permissions:** the type's defaults now include Settings and Settings · Users, so it works without a toggle; turning either off in Settings → Permissions hides the screen again.
- Needs Isaac: review (`netlify/` and `db/migrations/` are code-owner paths), run the migration, merge. Until the migration is run, adding works but the active switch errors and says which file to run. Not tested against the live database.

## 2026-12-14 — Office Staff pay: items carried onto a renewal are not add-ons; paid in full is upfront only

Found by lining the Commission Calculator sheet up against the Commissions page for the Loyalty reps (36 accounts on both; 18 paid a different amount).

- **Ticket items on a renewal (per Isaac: "add ons ARENT add ons on a renewal ... we are redoing the subscription again so the ticket items get carried over").** A ticket item is part of the plan, and pays no add-on commission, when either:
  - the customer already had the same item on an earlier plan (the add-ons sync marks the split line `prior_plan`), whatever the source, or
  - the sale is a renewal and the item went on the day it was written or before (`added_at` on the split line).
  Only an item added on a later day that the earlier plan did not have is an upsell. The value stays in the row's revenue as plan revenue, so the renewal backend still counts it.
  - `netlify/lib/add-on-streak.js` `carriedOver(prior, addOn)`; `netlify/functions/fieldroutes-addons-sync-background.js` reads the customer's add-ons on record, stamps the two fields on the split lines, refreshes an unpaid row when the marks change, and no longer makes an upsell row for a carried-over item credited to somebody else.
  - `app/src/pay/commission-rates.js` `addonLineIsPlan(line, sale)`, used by `saleAddonSplit`.
  - Limits: the earlier plan has to be on record in `add_ons` (plans swept since Sep 2026). A customer with two plans running at once that both carry the same item reads as carried over on the second. Rows already paid are not touched. Upsell rows the sync already made for carried-over items are not removed.
- **Paid in full (per Isaac: "lets just pay full commission upfront with no backend").** Same as the sheet: base + the PIF modifier upfront, a PIF renewal pays the PIF amount whatever its term, no backend, no close-rate bonus, and the account goes straight to History after the upfront run. Before this the app paid a PIF renewal its term amount and gave PIF accounts the multi-year, renewal and close-rate backend.
- Tests: `app/test/office-pay-rules.test.js` (8), `app/test/addon-test.js` (+4).
- Needs Isaac: review (`netlify/` is a code-owner path) and merge. Not run against live data: the marks only appear after the add-ons sync runs with this code.

## 2026-12-14 — Office Staff pay: four rules brought in line with the Commission Calculator

From Isaac's answers on the sheet-vs-app differences.

- **Office Staff add-on value = initial + recurring × 11** ("add on values are initial + recurring *11"; × 11 alone when nothing was charged on the initial). Was per-service × 12. The add-ons sync works the initial part out of the contract value: what the initial carried beyond its own charge goes first to the service fee, then to the add-ons, each at most its per-service charge. Technician and Sales Rep add-ons keep × 12 (not asked for, and those roles are someone else's work).
- **Add-on rate rides the rep's own upfront rate** ("upsell rates are correct on the sheet": Upfront % + the upsell modifier). `office_rate` (10%) is the rate at the standard 7%; a rep on 8.5% earns 11.5%.
- **Service fee on the initial counts as revenue when it was added** ("the app's revenue should capture service fees IF they are added. They dont have to be assigned to a rep"). The paid fee is now per-service × services plus once more when the initial carried it. Checked by hand on one account: $99 initial quote, $103.87 recurring with a $4.87 fee, contract value $1,246.44 → revenue $1,246.44 (was $1,241.57), the sheet's figure.
- **One-time services pay the One Time rate and have no backend.** The sync writes a one-time service as a 12-month plan, so it paid the full 7% and counted toward the close-rate bonus. `isOneTimeSale` reads the term or the service name. The rate itself is unchanged (5%, the sheet's OTS modifier). OPEN: Isaac said "half of reps upfront commissions"; the sheet pays Upfront % − 2 points. Not changed until he picks one.
- No change needed: Below Minimums already pays half upfront and stays backend-eligible; renewals already pay 2% backend with no close-rate bonus; paid in full already reads the FieldRoutes Paid In Full box.
- Files: `netlify/functions/fieldroutes-addons-sync-background.js`, `app/src/pay/commission-rates.js`, `app/test/office-pay-rules.test.js` (+2).
- Needs Isaac: review (`netlify/`) and merge. Not run against live data; unpaid rows pick the new values up on the next add-ons sync.

## 2026-12-14 — Office Staff pay: one-time services pay half; an add-on sold with a new account is the sale

- **One-time service = half the rep's upfront %, no backend** (per Isaac: "i like doing reps upfront rate is half"). Same shape as commercial; `one_time_multiplier` (default 50). Replaces the upfront % less 2 points. The Commission Calculator's OTS modifier was changed to match on both pay tabs.
- **An add-on sold with a new account is part of the sale** (per Isaac: "an add on with a new account is upfront commission, not add on commission"). `addonLineIsPlan` no longer needs a renewal source: any item on the plan the day it was sold, or before, is plan revenue. It pays the rep's upfront rate and counts toward the backend with the rest of the sale, as a row on the sheet does. An item added on a later day pays the add-on rate. This replaces the Oct 2026 handling where add-ons sold with the account paid the add-on rate upfront only.
- Files: `app/src/pay/commission-rates.js`, `app/src/pay/pay.js` (the stub's OTS Modifier row), `app/test/office-pay-rules.test.js` (+1, one rewritten).

## 2026-12-14 — Loyalty reps: the backend bonus reads the save rate

Per Isaac: "for loyalty reps, lets pay out their backend on save rate instead of close rate. Same metrics. > 50% is 2%. 60% is 3%. Pull this automatically from revhawk".

- A Loyalty rep's bonus tier is picked by their RevHawk save rate (saves ÷ (saves + cancels), the scorecard's number, from `app_settings.save_rates`, which the save job already refreshes). Everyone else keeps the Plaibook close rate. A Loyalty rep never falls back to a close rate; nothing on record for the window means no rate and no bonus.
- Tiers are the existing close-rate tiers (50% → 2%, 60% → 3%), paid on the same revenue as before: the non-renewal subscription revenue of the accounts that locked. Renewals stay a flat 2%.
- Window: the months the backend run covers. This quarter to date until the backend goes monthly on Jan 1 2027, then the last full month. Saves and cancels are added across the months and then divided.
- ASSUMPTION to confirm: "> 50%" is read as the existing tier, which starts AT 50%.
- `app/src/pay/close-rates.js` (`repSaveRate`, `repBonusRate`; `repCloseRateValue`, which every pay path calls, now goes through it), labels in `pay-cards.js`, `pay-live.js`, `sales-queue.js`. Tests: `app/test/bonus-rate.test.js` (4).

## 2026-12-14 — A sale's source follows FieldRoutes until it is paid

Found reconciling the Commission Calculator against the Commissions page: renewals #115086, #118986 and #139126 were paying 7% in the app although FieldRoutes had them as "Renewal - Outbound". The office had corrected the source in FieldRoutes after the sale was first saved as "Door to Door"; the app wrote `sales.source_id` once, when the row was made, and never looked again.

- `netlify/functions/revhawk-sync-background.js`: in the pass that already follows the Paid In Full and Commercial boxes, the source now follows too. Only a row tied to that exact subscription (`crm_subscription_id`), only a source the app knows by name, and never a row payroll has paid.
- Not tested against live data (it needs the sync to run). No unit test: the pass is database reads and writes.
- Needs Isaac: review (`netlify/`) and merge.
- Still open: flagging a renewal that is NOT corrected in FieldRoutes. A RevHawk check (an old plan more than 60 days old cancelled within 14 days of a new, non-renewal plan sold by Office Staff) found 120225, 128348, 118968, 115413 and 138656 since 11/12. To be built as a hold on the Commissions page once Isaac agrees the rule.

## 2026-12-14 — Office Staff: payable on $39 paid, a renewal gate on the pay run, pay checks on the Commissions tab

- **Payable = at least $39 paid since the sale** (per Isaac: "lets release the audit flag actually. just do the $39 initial for now"; "we dont have to wait until appointments are scheduled ... if they cancel, theyll just charge back"). A new Office Staff account used to need the Passed Audit flag in FieldRoutes. Now it is Commissionable once FieldRoutes shows $39 or more paid since the sale, before or after the service. `AL2.office_min_paid` (default 39). Renewals, Sales Reps and Technicians are unchanged.
  - `server/services/sync/functions/stageRules.js` and the same rule in `netlify/functions/revhawk-sync-background.js`. The payment check now keeps the amount (`paidSum`) and re-reads a paid sale that is still waiting, because the row only stores paid yes/no.
  - Upfront tier: an account that has paid since the sale counts as passed (`upfrontCollectedPct`), so reps are not docked to 85% for flags that were never set. In effect the tier is 100% for accounts approved this way.
  - An Office Staff upsell row goes through the same line: it waits until $39 has been paid on the account since the add-on went on.
- **Renewal gate** (per Isaac: "lets add that gate so we make sure we are paying out renewals as renewals and not new accounts. Im okay to have this be a bit manual at first"). An Office Staff sale from the last 120 days under a non-Renewal source is flagged when the Renewals check already has it (old plan closed with a Renewal reason) or the customer had a plan more than 60 days old cancelled within 14 days of the new sale. Flagged sales are held out of the pay run (`openPayrollRun`), listed with the reason, and an admin can clear one as a real new sale (`adminRules.renewalOk`). The run stays locked until the FieldRoutes snapshot the check reads has loaded. Fixing the source in FieldRoutes releases it on the next sync (see the entry above).
- **Pay checks on the Commissions tab** (per Isaac: "pull those audit tasks over and just duplicate those on the commission tab for office staff ... This commissions tab is where the auditors will work out of"). `payAuditTasksCard()` shows Auditing's pay tasks on Commissions → Office Staff for admins and auditors: add-ons, the new renewal task, renewal source, seller type, service fees, passed audit, term. Same rows and Review tables as Auditing; `auditTasksCard` takes a filter and a title.
- Tests: `server/test/stage-rules.test.js` (rewritten for the $39 line), `app/test/renewal-gate.test.js` (6).
- NOT checked in a browser or against live data. Needs Isaac: review (`server/`, `netlify/`) and merge.

## 2026-12-14 — A sale's rep follows FieldRoutes' Sold By until it is paid

Customer #186263 (subscription 198510) is Mckay Hansen's in FieldRoutes (Sold By), added by Andrew Peterson. The app had it on Andrew's stub: the sale row took its rep when it was first read and never looked again, the same fault as the source (entry above). Per Isaac: "186263 was sold by mckay you can see he is the sales rep on the subscription".

- `netlify/functions/revhawk-sync-background.js`: in the same pass, an unpaid sale tied to that exact subscription moves to the FieldRoutes Sold By when that person has an app account (any of their per-office FieldRoutes ids). Upsell rows are left alone (their credit is the add-on's Commission To). A rep changed by hand in the app is overwritten by FieldRoutes on the next sync: FieldRoutes is the record.
- Not run against live data. Needs Isaac: review (`netlify/`) and merge.

## 2026-12-14 — Office Staff: a term longer than 24 months pays as 24 months

Per Isaac: "sales reps CAN do longer than 24 months, but anything longer than 24 months only receives 24 month pay". A 36-month renewal paid $0 upfront (no 36-month amount), no multi-year backend and no close-rate bonus. Now any term of 24 months or more uses the 24-month renewal amount, the 24-month backend rate and counts toward the close-rate bonus. `app/src/pay/commission-rates.js`, `app/src/pay/pay.js`; test added to `app/test/office-pay-rules.test.js`.

## 2026-12-14 — Renewal gate: Sentricon is never held

Per Isaac: "115413 is a sentricon account that should be payable". The gate flagged it because the customer's 2025 Sentricon and package plans were cancelled two weeks before a new Sentricon plan was sold under Organic. A new Sentricon plan is now left out of the gate whatever closed beside it (`renewalPaidAsNewRows`); it pays as a new account. This also releases the Sentricon plan on #138656. Test added to `app/test/renewal-gate.test.js`.

## 2026-12-14 — Office Staff upfront tier is worked out over the accounts being paid

Full reconciliation against the Commission Calculator, after the $39 rule went live: 63 of the 117 accounts both sides were paying differed only by the tier (57 at 85%, 6 at 95%; the sheet had every rep at 100%). The Passed Audit % pool was every account the rep SOLD in the pay period, so accounts sold in the last few days and not charged yet counted as "not passed". The pool is now the accounts on the stub (`passedAuditPool` returns nothing unless `adminRules.auditPoolBySold` is set, so callers use the stub's list; the Pay tab does the same when it has staged accounts). The sheet works the tier out the same way.

## 2026-12-14 — Media calendar holds fixed dollars by month, not a percent share

Per Isaac ("id rather do fixed dollar amounts month over month instead of the % share that we have in the second column"). Every line of the Media calendar (Google Local Services and each channel) now carries its twelve months as dollars (`fix: 'dollars'`, `mix[].d`, `lsaD`). The second column is "Per month": typing an amount sets every month to it; a month is still typed in its own cell; when the months differ the box is empty and shows their average. A saved plan is restated dollar for dollar when the page shows it (`mkpToDollars`) and stored that way on the next change, so no number moves on the switch. What changes afterwards: a channel's dollars no longer follow the goal, the spend ratio or the seasonal curve; raising the goal only raises what is left to place. "Back to curve" and "Back to the plan's shares" are gone, since there is no share to go back to. Plans not yet restated are read as before.

## 2026-12-14 — Agency lines under a channel, tile pop-up placement, curve rounding

- **ROR and Gravitate under Facebook.** Channel metrics lists each agency under its channel, from the Pest AI contact tag (`ROR` / `Gravitate`, already synced). Leads count for the agency on their contact; a sale counts for the agency on the Pest AI lead it links to (same phone or email, the existing link). What carries neither tag is shown as "No agency tag", so the lines add up to the channel. Spend, ROAS, cost per job and CAC % are blank on the agency lines: QuickBooks holds the channel's spend as one figure and nothing in the app says which agency a charge belongs to. Not split by guess.
- **Tile pop-up.** The 12-month table on a dashboard tile opens below the tile when there is no room above it.
- **Seasonal curve.** A curve within 0.2 points of 100% is read as exactly 100%, so the months add up to the goal ($6,000,000 was showing $5,997,180 on a curve adding to 99.95%). Each month moves by the same hair (about 0.05% on that plan). A curve further off is left as typed and flagged, as before.

## 2026-12-14 — CAC % row under the Seasonal curve

Per Isaac ("add a CAC % alongside Total Acquisition Cost"). A CAC % row sits under Total acquisition cost on the Seasonal curve card (and on the phone card): total acquisition cost (marketing spend as placed + wages + incentives) ÷ that month's new-revenue goal; the year is the year's cost ÷ the year's goal. Marketing spend here is what the channels are given, so with money left to place the year reads below the Pulse tile's plan CAC, which uses the whole budget.

## 2026-12-14 — Media calendar: own order, Round to $500, blank Google Ads names

- **Blank names.** "Google Ads — Search" and "Google Ads — P Max" showed as empty rows: the name and its × sat in one box that did not fit the Channel column, and a box that does not fit is hidden whole. The column is wider (190px) and the name now shortens with an ellipsis instead.
- **Own order** (per Isaac: "let me also bump these channels with an arrow up or down"). Each line has up and down arrows. Until one is used the lines stay lowest cost per job first. The first click keeps the order on screen and moves that line; from then on the order is saved on the plan (`manual`, mix order, `lsaPos` for Google Local Services) and the rank numbers are not shown to editors.
- **Round to $500** (per Isaac: "round these numbers off to the nearest $500 ... without going over budget ... we have LSA budget from that sheet i fed you so use that first"). A button on the Media calendar (`mkpRoundPlan`). Google Local Services is placed first: for 2027 it is set to the media sheet's dollars by month (`MKP_LSA_SHEET_2027`, the figures the plan was first built on, $579,434 for the year) and is not rounded; other years leave it as it is. Every channel month is then rounded to the nearest $500. A month whose channels come to more than its media pool less Local Services has $500 taken off the channels that were rounded up the most, in turn, until it fits. It changes nothing until the button is pressed.

## 2026-12-14 — The agency retainer is Organic's cost

Per Isaac: the agency (Incline/ROR, the plan's fixed cost) runs SEO, website hosting and review management on a flat retainer; RIDD no longer pays a percent of ad spend. So the retainer is the cost associated to Organic.
- **Channel metrics (actuals).** QuickBooks lines marked Agency on the Spend tab are shown as Organic's spend, and the Agency line is gone. Organic now has a ROAS, cost per job and Marketing CAC %. Its projected spend is the Media Plan's fixed costs for the month. Same dollars, same table total. Every line marked Agency moves, whichever agency it is named for.
- **Media Plan · What the spend buys.** The Organic row's budget is the year's fixed costs, with cost per job (fixed costs ÷ organic jobs) and return (organic revenue ÷ fixed costs). The All channels budget now includes fixed costs; its cost per job and return are still paid channels only.
- **Not changed.** The data underneath (`mklMonth` still keeps Agency as its own channel), the year grid by channel, the Media calendar's fixed-cost actuals, the Spend tab, and how agency dollars are spread to offices.

## 2026-12-14 — Channel metrics columns: New sales, New revenue, ACV, ROAS as a number

Per Isaac ("change ROAS back a column we dont need that bar. Bring sales out and do a New Sales Column and these are booked jobs. Also include ACV in a column"). Columns are now Channel, Projected spend, Actual spend, New sales (booked jobs), New revenue, ACV (revenue ÷ sales), ROAS (a number, coloured against the Media Plan target, no bar), Cost per job, Marketing CAC %. No figure changed. The agency lines (ROR, Gravitate, No agency tag) now show only under Facebook; a stray tag on another channel's lead no longer makes a line there.

## 2026-12-14 — Agency lines open their leads

Per Isaac ("make those all drilldowns with tables so i can see the leads associated to each agency"). On Channel metrics, clicking Gravitate, ROR or No agency tag under Facebook opens the existing lead and booked-sale drill for that slice: the Facebook leads carrying that tag (or neither), and the Facebook sales linked to one of them. A range (year to date, full year) now carries its lead rows too, so the drill works there. Facebook only.

## 2026-12-14 — Agency lines open straight to the leads, with phone and email

Per Isaac ("i just need leads so you can just immediately show it but i need the lead names in pest ai"). Clicking Gravitate, ROR or No agency tag under Facebook now opens the leads table directly (no summary step). That table shows the full phone number and the email so a lead can be searched in Pest AI; every other lead table keeps the phone masked to its last four. Contact names are not shown because the Pest AI sync does not store them (`ghl_contacts` has no name column). Adding them needs a column and a sync change, not done without approval.

## 2026-12-14 — Channel metrics: Close rate from Plaibook

Per Isaac ("pull in close rate across channels here from Plaibook as a column"). A Close rate column on Channel metrics: sold ÷ qualified leads from Plaibook's lead-source table, which the hourly job already stores for the Calls tab (`app_settings.plaibook_calls`, `months[ym].funnel`). No server change. Plaibook's source names are read as channels by the Calls tab's existing map (`mkcMerge`, including the picks made there); a name the map does not know is left out rather than guessed, so mapping more names on the Calls tab fills this in. It is Plaibook's own source and sale attribution (first touch there), not the app's last touch, and the hover says so. A range adds its months. The "Lead → Booked" figure under each channel name is unchanged.

## 2026-12-14 — Agencies stay under Facebook; each gets its spend from its Meta ad account

Isaac weighed sourcing leads as the agency instead of Facebook and decided against it: that would mean re-sourcing the CRM, and the sources are finally in a good spot. The FieldRoutes source stays Facebook and the agency is the Pest AI tag. Nothing about channels changed.
What was added: the Gravitate and ROR lines under Facebook on Channel metrics now carry spend, ROAS, cost per job and Marketing CAC %. An agency's spend = Facebook's QuickBooks spend for the month × that agency's share of the month's Meta spend by ad account (the ad-spend feed the app already loads from Windsor). Accounts, confirmed by Isaac: "RIDD Pest Control" (2264541470675485) = Gravitate, "ROR Main - RIDD Pest Control" (912204634967941) = ROR (`MKL_FB_AGENCY_ACCOUNTS`). QuickBooks stays the total; the ad accounts only decide the split. Meta spend in any other account shows on "No agency tag". Until the feed has the month, the agency lines show no spend rather than a guess.

## 2026-12-14 — Rep metrics: Cost per job out, Pay ÷ revenue and Share of revenue in

Per Isaac ("i dont think we need the cost per job column"). The By rep table on the Marketing dashboard drops Cost per job and adds Pay ÷ revenue (wages + incentives ÷ new revenue, blank where no wages are entered for the rep) and Share of revenue (the rep's new revenue ÷ everyone's on the table). Both come from figures already on the row.

## 2026-12-14 — Rep metrics: Close rate, Attrition, Multi year %, Recurring mix %

Per Isaac ("do close rate and drop pay / revenue; you can add attrition here; Multi Year %; Recurring Mix %"). The By rep table on the Marketing dashboard now reads New revenue, New sales, ACV, Wages, Incentives, Close rate, Attrition, Multi year %, Recurring mix %. Pay ÷ revenue and Share of revenue are gone.
- **Attrition** = of the rep's new sales in the period, the share cancelled since (a cancel date, or a cancelled status, in FieldRoutes). It is not time-boxed: an older month has had longer to cancel than this month.
- **Multi year %** = share of the rep's new sales on a term over 12 months (`agreement_length`).
- **Recurring mix %** = share with an annual recurring value above $0 (not one-time).
- **Close rate** = Plaibook sold ÷ qualified for the rep, added over the months in the period. The hourly Cloud Run job (`server/services/pay/jobs/plaibook-close-rates.js`) now keeps each rep's sold and qualified beside the month's team figure in `app_settings.close_rates_dept` (`months[ym].reps`); no extra Plaibook calls, the rows were already read for the team figure. The column is blank until that job is redeployed and has run. Only reps with an exact fraction are kept, as the team figure does.

## 2026-12-14 — Seasonal curve CAC % now matches the Pulse tile

The Seasonal curve card read 56.5% where the Pulse tile read 61.0% for the same 2027 plan. The card's marketing spend was only the dollars placed on Media calendar lines ($2,430,504); the Pulse uses the whole budget ($2,700,000). The $269,496 not yet placed was the 4.5 points. A "Left to place" row now sits under Marketing spend (shown only when there is something left, negative when a month is over budget), and Total acquisition cost and CAC % are the whole budget plus wages and incentives. Marketing spend itself is unchanged.

## 2026-12-14 — The Media Plan box drives the plan: ROAS follows the spend %, Fit to budget

Per Isaac ("i essentially want that media plan to be my input box that makes everything function"; "make it follow the Spend %"; "lets do 2 too").
- **ROAS is no longer typed.** `mkpRoasOf(P)` = 1 ÷ the Marketing spend ÷ new revenue lever (45% → 2.22x). The box shows it read-only. Every reader of the plan's ROAS uses it: the Media Plan's colours, cost-per-job target and benchmark revenue for channels with no cost typed, the Channel metrics ROAS target, and the office competitions' expected revenue (media spend × ROAS). A saved `roas` is ignored when the plan has a spend percent. For the 2027 plan as it stands that moves the figure from 2.5x to 2.22x everywhere it is read.
- **Fit to budget.** A button on the Media calendar (`mkpFitPlan`). Channel months are fixed dollars, so moving the goal or the spend percent only changed what is left to place. The button scales every channel's months so each month's channels take that month's media pool less Google Local Services, in the shares they have now, then rounds to $500 without going over. Google Local Services is left as it is. It places the whole budget: anything deliberately left unplaced is taken up. Nothing changes until it is pressed.

## 2026-12-14 — Media calendar: Per month column removed

Per Isaac ("lets just get rid of the per month column"). The Media calendar's columns are Channel, the year, Cost/job, then the months. Every line's dollars are typed month by month; the set-every-month box is gone for channels, Google Local Services and fixed costs alike (a fixed cost's months are still typed one at a time). The Channel column is wider (190px) with the room.

## 2026-12-14 — Fixed cost name no longer snaps back while typing

Isaac: renaming the agency's fixed cost to "ROR/Incline" "keeps changing back". The save path was read and is sound (the name is stored on the plan's `fixed` line and read back from it). The likely cause is a redraw while typing: the page redraws when data arrives in the background, which put the saved name back in the box before the change was committed, and in the add-a-fixed-cost row Enter in the name box did nothing. Now what is typed in a fixed cost's name or in the two add boxes is kept across a redraw (`state._mkpFxDraft`) until it is committed, and Enter in the add row's name box adds the line. Not reproduced in a browser, so this is the probable fix, not a confirmed one.

## 2026-12-14 — Media calendar: remove button after the name; Google Local Services can be removed

Per Isaac ("google local services can also have an x. I also dont love having this next to the arrow"). The × now sits after the line's name, at the far side of the cell from the move arrows. Google Local Services has one too: removing it sets `lsaOff` on the plan, which hides its line and counts it as $0 (its dollars go to Left to place). Its monthly dollars are kept, so picking Google Local Services in "Pick a channel" puts the line back as it was.

## 2026-12-14 — Pulse gains Booked jobs; the ROAS box leaves the Media Plan

Per Isaac ("Since we have ROAS up above you can get rid of ROAS in the media plan. On the Pulse, add the amount of booked jobs we should complete"). The Media Plan box no longer shows ROAS (the Pulse tile does; it still follows the spend percent). The Pulse has a Booked jobs tile after New revenue: the new-revenue goal ÷ the contract value for the year, and once the year has started the actual new sales under it, paced against the jobs needed to date.

## 2026-12-14 — Seasonal curve card: goal row not bold, rule under the curve, "CAC $"

Per Isaac. On the Seasonal curve card the New-revenue goal row is no longer bold, a heavy rule sits under the Seasonal curve row (the curve dictates every line below it), and "Total acquisition cost" is labelled "CAC $". The figure is unchanged: the year's marketing budget + wages + incentives. Note that "CAC $" on the Month metrics table means cost per booking, a different figure with the same label.

## 2026-12-14 — Media Plan labels: Total spend, Left to spend, Total CAC $

Per Isaac. Labels only, no figure changed. "Placed" → "Total spend" (Media calendar row, month tile, phone). The Seasonal curve card's "Marketing spend" row is the same figure and is now "Total spend" too. "Left to place" → "Left to spend" everywhere it shows. "Total acquisition cost" / "CAC $" → "Total CAC $" on the Seasonal curve card and the Wages & incentives table, so it is not confused with the per-booking "CAC $" on Month metrics.

## 2026-12-14 — Media calendar keeps itself in $500 steps; the two buttons are gone

Per Isaac ("i dont love the fit to budget and round to $500 ... i like just having even numbers ... I think I just want to round up on the app cause their estimates are just estimates"). "Fit to budget" and "Round to $500" are removed from the Media calendar. Instead (`mkpEven`, `mkpSnap`):
- the plan is restated once with every channel month at the nearest $500 and every Google Local Services month rounded UP to the next $500 (12,708 → 13,000), then marked `even` so it is not rounded again;
- from then on a dollar amount typed in any channel or Local Services month snaps to the nearest $500. Fixed costs are not snapped.
Nothing is fitted to the budget automatically: Left to spend shows what is over or under and Isaac moves the months himself. As with the other restatements, the page shows the even plan straight away and it is stored on the next change; until then other pages read the plan as last saved. `mkpRoundPlan` and `mkpFitPlan` stay in the code, unused.

## 2026-12-14 — Wages & incentives: no inputs row, incentives budget and what is left to allocate

Per Isaac (from the Dec 14 mockups: "i like option C i think but i like to see the projected budget competitions so i know how much i can allocate to those comps plus team activities"). On Projections the inputs strip is gone: the wages percent is typed in the Media Plan box, Golden Phone and Loyalty Royalty in the year column of their own rows, and sales per rep on the Reps needed row. (A phone showing a single month has no year column, so it keeps a short strip with those three boxes.) The "weeks to ramp" box is off the page; a ramp already saved still applies.
Rows: Wages · Incentives budget (the Incentives percent of each month's goal) · Competitions (names under their months; "budgets" opens Competition budgets) · Golden Phone · Loyalty Royalty · Left to allocate (budget less the three, red when a month is over) · Total (wages + incentives planned, unchanged) · then Reps needed in a row of its own, with "hire N" under the month a rep must start. "Reps to start" is no longer its own row. No figure is computed differently; Incentives budget and Left to allocate are new lines made from figures the page already had. Actuals view is unchanged.

## 2026-12-14 — Office Staff dashboard: one competition card for admins, with a department dropdown

Per Isaac ("for admins instead of displaying both departments for office staff, lets do a dropdown ... above the dropdown for the comp selector, a department selector"). An admin now sees one live-competition card instead of one per department. A department dropdown (Inside Sales / Loyalty) sits in the card's corner above the competition dropdown; the pick is remembered on the device (`ridd_dash_dept`). If the picked department has nothing running, the other department's card shows. The department name beside the LIVE pill is gone, since the dropdown says it. Reps are unchanged: their own department's card, no department dropdown.

## 2026-12-14 — TV board: an add-on with no source is not flagged

Per Isaac ("add ons dont need a source"). On the TV board's sales feed an add-on sale with no source no longer shows the red NO SOURCE tag (the cell is empty), and in the by-source list those add-ons sit under "Add-on" instead of the red "No source" line. New sales and renewals with no source are still flagged.

## 2026-12-14 — Competitions: one bar on the Inside Sales League, tabs without boxes

Per Isaac. On the Inside Sales League page the "Comp Window" label is gone; "← Competitions" now sits inside that bar on the left, and the round and format dropdowns sit on the right with the roster and rules buttons. The Sales Reps / Office Staff / Technicians tabs on Competitions were drawn as outlined boxes because the plain-mode button rule in `app.css` outranked the rule meant to keep them as tabs; the tab rules now carry the same `:not()` chain, so they read as tabs with an underline on the active one. Other competitions' "Comp Window" bars are unchanged.

## 2026-12-14 — Inside Sales League: only the Premier League and Division 1 swap

Per Isaac ("division 2 doesnt compete for premier league as of right now, only premier league and division 1 compete for premier league so division 1 doesnt relegate to division 2"). `ISL_SWAP_DIVS = 2`: only the top two divisions take part in promotion and relegation. The bottom unlocked rep of the Premier League and the top unlocked rep of Division 1 swap as before; nobody drops from Division 1 into Division 2 and nobody is promoted out of Division 2. It applies in the three places the swap is worked out: the round that is frozen and rolled forward, the League page ("Going up" / "Going down" and the swap line), and the live card on the dashboard. Rounds already locked keep their record. The rules window says so. Raising the constant brings Division 2 back in.

## 2026-12-14 — Annual review: the year in numbers on each section

Per Isaac ("we should be able to pull a synopsis of the rep's annual stats into these metrics here. We shouldnt have to fill them in"). Each section of the Annual Performance Review now carries a line of the rep's figures for January through November, read from the sources themselves and not from saved scorecards (`annualSynopsisOf`): Close % = Plaibook sold ÷ qualified added over the months (needs the hourly job change of today, `close_rates_dept` → `reps`, to be deployed); Save % (Loyalty) = RevHawk saves ÷ (saves + cancels); Call Audits = the audited calls and accuracy checks on file with their averages; Indicators = the rep's FieldRoutes new sales, revenue, ACV, multi-year %, recurring mix % and attrition. A source with nothing for the rep shows no line. Attendance has no line: the app holds no attendance outside a saved scorecard. The notes box under each section is optional.
Not changed: the month boxes at the top and each section's score. Those are monthly scorecard scores, and a month only shows one once its scorecard is complete (Isaac's rule of Dec 11). They are not rebuilt from the synopsis.

## 2026-12-14 — Annual review opened from the monthly table showed no scores

Isaac showed the Annual view with Andrew Peterson's Aug, Sep and Nov scores while his review window showed none. The year's scorecards were only loaded by the Annual view; a review opened from the monthly Scorecards table (December's column) drew before they were loaded and never drew again. The review now loads the year itself and redraws when it lands, keeping anything typed. My earlier note that no 2026 scorecards were saved was wrong.

## 2026-12-14 — "No 1:1 in N days" counts the met-on dates

Isaac: a rep marked Done with 12/04 in the date box still read "No 1:1 in 43 days". The count only looked at written-up meetings (`scorecard_meetings`); the date typed in the Done box is kept on the month's scorecard and was ignored. Days since the last 1:1 is now measured from the latest of the last written-up meeting and the month's met-on dates (review and coaching).

## 2026-12-14 — User managers need to read the FieldRoutes roster (migration written, not run)

Cameron Prymak (Office Staff - Office) saw 50 users on Settings → Users where an admin sees 196, with no ID, user name or phone and nobody under Technicians or Sales Reps. The 146 missing rows are FieldRoutes employees with no app account, the people a user manager is there to add; `fieldroutes_employees` is readable by admins and auditors only, and the limited `profiles_roster` view carries no CRM link. `db/migrations/20261214b_user_managers_roster.sql` adds a read-only policy on the roster for `is_user_manager()` and appends `fieldroutes_employee_id` to `profiles_roster`. This widens who can read employee contact details (to that one user type), so it waits on Isaac running it. No app code changed: the Users screen already loads the roster for whoever is allowed to read it. Parse-checked only.

## 2026-12-14 — Creative Director role; user management moves to it

Per Isaac ("create a creative director role and lets put him there then i guess and give him full access to add/revoke users etc"), after the roster migration would have opened employee contact details to every Office Staff - Office user. New role `creative_director` ("Creative Director"): in the app it is treated as Office Staff - Office everywhere (`isOfficeOfficeRole`), plus Settings → Users. The user-manager powers shipped earlier today (add a user, switch a user active / inactive) MOVE to it: `userManagerOnly`, the server function's `USER_MANAGER_ROLES` and `is_user_manager()` now name `creative_director`, and Office Staff - Office loses `view_settings` / `set_users` by default. A Creative Director cannot create or change an admin, Director of Inside Sales, developer, auditor or another Creative Director, cannot edit an existing user's details or pay, and cannot reset passwords: those stay with admins. Needs `20261214c_creative_director_role.sql` (two steps) and `20261214b_user_managers_roster.sql` run, the branch merged, then Cameron's user type changed by an admin. Neither migration run by Claude; parse-checked only.

## 2026-12-14 — User type names

Per Isaac. Names only; the role values, access and saved permissions are unchanged. "Office Staff - Lifecycle Manager" → "Lifecycle Manager". "Office Staff - Office" → "Office Rep". "Director of Inside Sales" → "Office Staff - Director of Inside Sales". The Permissions screen groups user types by the part of the name before " - ", so Lifecycle Manager and Office Rep now stand on their own there and the Director sits under Office Staff.

## 2026-12-15 — Sales Rep - App Only user type
Per Isaac: "name the new user type Sales Rep - App Only and when we link up a field routes ID, it changes automatically from App Only to Rep". For reps from Cam's onboarding game who have no FieldRoutes account yet.
- New role value `rep_app_only`, label "Sales Rep - App Only". Starts with the same access defaults as Sales Rep - Rep and has its own column in Permissions. Treated as D2D (not office staff). Not added to the seller lists (SELLER_ROLES, goals rep list, pricing, tier/team sections): no FieldRoutes ID means no sales to attribute.
- Auto-change to `rep_sales` when a FieldRoutes ID is linked: database trigger `profiles_app_only_promote` (`db/migrations/20261215_rep_app_only_role.sql`, two steps, NOT run by Claude), plus the Users-screen Link button and the user editor send `rep_sales` themselves. Unlinking does not turn a rep back into App Only.
- Until step 1 of the migration is run, saving a user as App Only fails (unknown enum value).
- Not tested in a browser or against the database.

## 2026-12-15 — Manager invite links
Per Isaac: "Each manager, like Grayson, gets their own sign-up link. Whoever signs up through it lands on that manager's team and is approved right away."
- Link = `/?join=<token>`, one per manager + team, made in Settings → Users → the manager → Teams led → Invite links (Create link / Copy link / On-Off). Tables `manager_invite_links`, `manager_invite_signups` (`db/migrations/20261215b_manager_invite_links.sql`, NOT run by Claude; needs the App Only migration first).
- Sign-up: `netlify/functions/team-join.js` (`/api/team-join`), the only self-service account creation in the app. The account is always Sales Rep - App Only (role fixed server-side, never read from the request), active right away, email NOT verified (Isaac's call: "approved right away"). A link stops at `max_signups` (default 100, a safety stop, changeable per row) and can be switched off.
- Team: the function records the sign-up; the next admin session places the rep on the team through the normal Manage Teams save (`applyTeamInviteSignups`), so the team config keeps one writer. A rep who already has a team is not moved. If the team no longer exists the sign-up stays pending.
- Not tested in a browser, against the database or on Netlify.

## 2026-12-15 — Managers see their own invite links
Per Isaac: "maybe we have the manager link inside the app for the managers to grab under the settings icon". Partners and team leads get a "Team invite links" card under Settings → Goals (the Settings page they already have): copy only, no on/off, no counts. Links are made automatically for every active partner / team lead and each team under "Teams led", by the first admin session that finds one missing (`ensureManagerInviteLinks`); existing links are never changed. No new SQL. Not tested in a browser.

## 2026-12-15 — Invite links are for partners only
Per Isaac: "the only rep type that needs a manager link are partner rep types". Links are made, shown (user editor and Settings → Goals) and accepted at sign-up only when the manager is Sales Rep - Partner. Team leads no longer get one; a link whose manager is not a partner is refused by `/api/team-join`.

## 2026-12-15 — Sign-up checks and whyridd.com invite URL (from Cam, relayed by Isaac)
- Sign-up now also refuses when the phone number (last 10 digits) is already on an app account, same as email: the person is sent to sign in / reset.
- `db/migrations/20261215c_market_feed_invite_links.sql` (NOT run by Claude): read-only view `market_feed.manager_invite_links` (manager_id, team, invite_url) for `market_ro`, active partner links only.
- NOT built, waiting on Isaac: creating the user straight from a matching FieldRoutes row at sign-up. Sign-up emails are not verified, so an automatic link would hand that rep's sales and pay screens to whoever typed their email, phone or name. Today such a sign-up comes in as App Only and appears in the existing "Link" suggestions on the Users screen (email or name match); one press links it and it becomes Sales Rep - Rep.
- App-only accounts have role `rep_app_only` and already appear in `market_feed.reps` with that role.

## 2026-12-15 — Manage Teams: partners, then team leads, then reps
Per Isaac: inside each team, Sales Rep - Partner accounts list first, then Sales Rep - Team Lead, then everyone else (by the app user type matched on name; a name with no app user counts as a rep). Applies on the default Name sort only; the Tier and Team column sorts are unchanged. Not tested in a browser.

## 2026-12-15 — Invite links follow the partner's assigned team
Per Isaac: "all of them in the app now have been reassigned to their teams that they manage. Links should just automatically be created". A partner's links now cover the team they are assigned to in Manage Teams, plus anything under "Teams led" (owners' RIDD team excluded). Still made automatically by the first admin session that finds one missing, and still shown on the partner's user in Settings → Users and to the partner under Settings → Goals. A link for a team the partner has since left is not switched off automatically. Not tested in a browser.

## 2026-12-15 — Users table: wider ID column
Per Isaac: the ID column was cutting off 6-digit FieldRoutes IDs. ID 5% → 7%, taken from Name (18 → 17) and Access Profile (19 → 18). Not checked in a browser.

## 2026-12-15 — Creative Director edits profiles
Per Isaac: "the creative director can have permission to edit profiles too" · "just not admins but they can edit anyone else".
- Edit button shows for a Creative Director on every user except admins (Admin, Admin + Sales, Director of Inside Sales) and their own account.
- Saves go through `admin-set-password` mode `profile` (service key; the role still cannot write the profiles table). Fields: name, initials, photo, phone, user type, rep type, office, FieldRoutes link. Not accepted: pay, goals, commission, close-rate target, login email, password. Active / inactive keeps its own path.
- They can edit a developer, auditor or another Creative Director, but cannot GIVE the admin, developer, auditor or Creative Director user type (unchanged from create): those types see more than a Creative Director does.
- Team and tier picks in the editor still save only for admins (team config has one writer).
- Not tested in a browser or on Netlify.

## 2026-12-15 — Invite sign-up: "Is this you?" on a repeated full name
Per Isaac: ask "is this you?" if the same full name is already on that partner's team. `/api/team-join` answers 409 `confirm_name` when the name (case, dots, commas and spacing ignored) matches an earlier link sign-up for that team or a rep on that team in Manage Teams (this year or next). The form then shows "Yes, that's me — sign in" (goes to login) and "No, I'm someone else" (resends with `confirm_new` and creates the account). Only the name and team are echoed back. Phone-number block was already in (`70365a5`). Not tested in a browser or on Netlify.

## 2026-12-15 — Manage Teams: active FieldRoutes reps first
Per Isaac: "display active reps in field routes first as part of the sorting". Inside each team, after the partner / team lead / rep grouping, reps with an active FieldRoutes login list before the rest. Matched on name against the FieldRoutes roster (nickname or first name + last name, word order ignored); any active login counts. Default Name sort only. This is the FieldRoutes active flag, not the app's Status filter (75 days without a sale). Not tested in a browser.

## 2026-12-15 — Calendar: shift templates removed from the screen
Per Isaac: "we can get rid of the shift templates on the calendar". The Shift templates section is gone from Settings → Calendar (and the rules panel), and the "Use shift" one-click buttons are gone from Edit schedule. Saved templates are not deleted from the stored settings; nothing reads them. Existing schedules and shifts are untouched. Not tested in a browser.

## 2026-12-15 — Commissions & payroll · Office Staff: the rulebook table
Per Isaac: "i like option a that you mocked up the best". The Office Staff tab now opens on one table with a row per kind of sale (new 12 / 18 / 24+, paid in full, commercial, one-time, below minimums, upsell / add-on, renewal, pay per service) and columns Upfront · Backend · Payable when · Backend locks after, plus two tier strips (Passed Audit tier; backend bonus by close rate / save rate).
- No pay calculation changed. Every box edits the setting the pay code already reads: `appSettings` (upfront %, PIF modifier, commercial %, `one_time_multiplier`, below-minimums %, 18 / 24-month and renewal backend, renewal flats, tiers), `adminRules.addonPay` (`office_rate`, `lock_invoices`) and `autolog` (`office_min_paid`, `backend.office.paid_invoices*`). A box that is focused and left unchanged saves nothing.
- Newly editable from the screen (the setting existed, with no box): the one-time service % and the $39 paid-initial line (`office_min_paid`).
- Upsell row edits "Add-on pay — Inside Sales" (`office_rate`), which is what add-on pay uses. The old "Upsell Modifier" and "OTS Modifier" rows only set the rate on the Upsell / One-time contract types; they are still under "All settings" and were not removed.
- With a rep picked, boxes that have a per-rep override edit that rep (orange = custom); the rest show as plain numbers.
- Folded shut by default: All settings (the previous table), Close rates by rep, Pay automation. The intro sentence is gone for Office Staff.
- Checked in demo mode in a headless browser: renders, no page errors, an edit lands in the same store the old table shows, an untouched box saves nothing. NOT checked: the per-rep view (demo has no office reps), saving the autolog boxes, live data.

## 2026-12-15 — Scorecard templates: weights shown as percents
The Scorecard templates list showed weights as stored (0.35%) instead of 35%. Display only: stored weights and scoring are unchanged. Not checked in a browser.

## 2026-12-15 — Scorecard templates: narrower cards
Per Isaac: the template cards "stretched the whole screen". Max width 880px → 520px. Not checked in a browser.

## 2026-12-15 — Settings → Competitions → Office Staff: calendar + rules tables
Per Isaac: "clean up the competitions tab for office staff ... the dates, first monday of the months ... wire that in here ... build out tables for all the competitions ... for loyalty and inside sales."
- New "Office Staff calendar" card (this year / next year): one row per calendar competition with its Inside Sales dates, Loyalty dates, length and the final date after the trailing week, from the same `officeCompDates` rule the Competitions page uses (first Monday of the month; RIDDMANIA Jun–Jul for Inside Sales, Jul–Aug for Loyalty). Golden Phone / Loyalty Royalty sit on an Annual prize row.
- Each row opens that competition's rules as tables, Inside Sales beside Loyalty: RIDDTOPIA tiers, RIDD MADNESS and RIDDTOBER FEST rules + prizes, LAS RIDDAS metrics and multipliers, RIDDMANIA rules, seed weeks and prizes, RIDDMAS days and pay. All read from `OFFICE_COMPS` and the saved RIDDTOPIA tiers / RIDDMAS days; no rule, prize or date was changed.
- The RIDDTOPIA tiers and RIDDMAS days editors moved from the bottom of the page into their rows ("Edit tiers" / "Edit days"). The month calendar now shows the calendar competitions too. The hand-scheduled table (Inside Sales League, custom competitions) is unchanged. Sales Reps and Technicians tabs untouched.
- Checked in demo mode in a headless browser: every row opens, both years, no page errors, no sideways scroll. Not checked on live data.

## 2026-12-15 — RIDDTOPIA, Inside Sales: a team close rate competition
Per Isaac: "lets swap riddtopia to a close rate competition just like loyalty is a save rate competition".
- Inside Sales is now scored on the TEAM's Plaibook close rate (sold ÷ qualified) over the two weeks, the same way Loyalty is scored on team save %. It was team new revenue against the Media Plan's expected revenue.
- Starting ladder (Isaac's to change under Settings → Competitions → Office Staff → RIDDTOPIA → Edit tiers): 46 / 48 / 50 / 52 / 54%, paying the same 40k / 50k / 60k / 70k / 80k RC each (300,000 RC a rep in all, unchanged). Basis: Plaibook's team close rate by week was 40.7% to 51.5% over the eight weeks Oct 18 – Dec 12 2026, about 47% overall (the two in-season weeks before that were about 65%). The numbers are Claude's proposal from that history, not Isaac's.
- Data: the close-rate job now also writes `close_rates_dept.comps.riddtopia` (team + per-rep sold / qualified for the first Monday of January + 13 days), from day one through the trailing week, then leaves it as it stands. NEEDS the Cloud Run job redeployed before Jan 4 2027; until it has written the window the board says it is waiting.
- Tiers save under a new key (`riddtopia_tiers.isClose`). Tiers saved for the revenue version (`is`, `isPct`) are left stored and are no longer read. The expected-revenue helpers stay for other competitions.
- Loyalty's side, the prizes and the dates are unchanged.
- Tests updated (app 109, server 101 pass). The Settings table and tier editor were checked in demo mode; the live competition board was NOT seen in a browser (demo mode cannot load it) and nothing has run against Plaibook.

## 2026-12-15 — The RIDDMADE surface: Level 1 everywhere, Level 2 on the Sales tab and Competitions
Per Isaac, after the mockups: "go ahead and make the changes for level 1 and then ... the sales tab and competitions to level 2". Goal: the app and whyridd.com read as one product.
- **Level 1 (every page, stylesheet only, end of `app.css`):** square corners (the radius tokens go to 0; `.rounded-full` avatars, dots and rank circles stay round), no card shadow, no thick card top bar, filled orange buttons and toggles become black plates (white in dark mode), tabs underline in ink, Sales sub-tabs in mono. This REVERSES two earlier calls of his, on his say: the Nov 24 rounded pass and the Dec 9 "everything should be rounded" for competitions.
- **Shared top bar (desktop, 1200px and wider):** the RIDDMADE wordmark, the app's tabs as a row of mono links (the open one in ink), then Balance / Wallet and Account. The link out to whyridd.com reads "Market" and opens whyridd.com/market. Phones keep the menu button and the page title. The balance shows only once the RIDDCOIN ledger has loaded.
- **Level 2 (`main[data-skin="l2"]`, the Inside Sales tab group and Competitions):** no boxes; each section sits under a heavy ink rule; card titles in Anton capitals; the live competition card, the competition hero and the competition tiles are black, with orange as the one accent. This REPLACES the per-competition colours he approved Dec 10 on those two pages (the colours are still in the data and still used elsewhere, e.g. Settings).
- Level 1 is global CSS, so it also restyles the Sales Rep and Technician pages someone else is working on (look only, no markup or logic touched). Their Sales tabs are NOT on Level 2.
- Checked: the CSS was added to the live Dashboard, Competitions and Reporting pages in the browser and looked at (desktop); the new header was run in demo mode at 1200 / 1280 / 1100 / 390px (no page errors, no sideways scroll, links switch tabs). NOT checked: Level 2 on Scorecards, Calendar, Wallet and the Sales queue; phones on live data; dark mode; the D2D and Technician pages.

## 2026-12-15 — Ticker under the live competition
Per Isaac ("lets add it and ill take things off if needed"): the sliding strip from whyridd.com's Competitions page, under the live competition card on the Sales dashboard and under the live hero on the Competitions page (`compTicker`). Items are the standings already on the page: Inside Sales League, every division's reps with passed revenue and ▲ / ▼; Golden Phone, reps with new revenue; RIDDMAS (Inside Sales), reps with RIDDCOIN earned and pending. No standings = no strip. Hidden from screen readers, pauses on hover, still for reduced-motion.
- Checked: the strip's look, motion and width at 1280 and 390px in demo mode with sample items. NOT checked: the real items on live data (demo mode has no standings to fill it).

## 2026-12-15 — Level 2: filled cards keep their padding (Wallet header)
Per Isaac: "wallet box needs to be fixed". Level 2 strips the side padding from cards so sections line up under their rule; the Wallet header is a dark filled card, so its text sat on the block edges. A card with its own fill now keeps its padding and gets no rule; the Wallet header is black. Checked in demo mode at 1280 and 390px (padding back, no sideways scroll).

## 2026-12-15 — Level 2: square pills (Scorecards); the ticker says its time period
- Per Isaac, on Scorecards: "it still has rounded edges here". On Level 2 pages every pill and tag is square (Done, + Log, days late, focus areas, the month chips, the progress bars); avatars stay round. Status colours are unchanged. Checked by adding the rules to the live Scorecards page in the browser: the only rounded things left were avatars.
- Per Isaac, on the ticker: "How can we tell what time period that is over though?" Each pass of the strip now opens with an orange label saying what the numbers are and the days they cover: League "Round N · start – end · passed revenue" (or "Last 14 days"), Golden Phone "Jan 1 – today, year · new revenue, serviced", RIDDMAS "Dec 7 – Dec 18 · RIDDCOIN earned". Not seen on live data yet.

## 2026-12-15 — Renewal pacer: Saturday and Sunday on the week strip
Per Isaac: "extend the renewal revenue pacer bar to include saturday and sunday as well theres nothing gatekeeping a rep from making a renewal on those days". On the Renewal Revenue pacer (and a Loyalty rep's own pacer), a day with no goal now gets a box on the week strip showing what came in, and that revenue counts in the Week box. Before, those days had no box and their revenue only showed in the Week box's hover as "on days off". The GOAL is unchanged: nothing is spread onto the weekend, so the week's goal, the pace tick and ahead / behind read as before. The New Revenue strip is unchanged. On Total Revenue the weekend boxes appear too, showing the renewal dollars (new revenue on a no-goal day stays in the hover). Not seen on live data.

## 2026-12-15 — RIDDMAS drill-downs: initial service date and status; orange square dashes; Sales Rep heroes in white
- Per Isaac, on a RIDDMAS day drill-down: "i also need to see initial service date and status". Both drill-downs (Loyalty and Inside Sales) now show Initial service (the day it was serviced, else the day it is booked) and Status (Completed, FieldRoutes' own appointment status, Scheduled, Not scheduled, or Add-on). Inside Sales' "Serviced / Pending" column became these two. No scoring rule changed.
- Per Isaac: today's dash on the RIDDMAS card is the brand orange, not yellow, and the dashes are square (dashboard card and Competitions hero).
- Per Isaac: on the Sales Rep competitions, No Bad Days (yellow, dark type) and Kobe Week (gold type) "dont match the rest" — on Level 2 every hero and tile is black with white lettering.
- Not seen on live data.

## 2026-12-15 — Section titles line up; Wallet sub-tab and Last Sync moved
- Per Isaac: Trends, Leaderboard, Indicators, Records and Sales Mix on the Sales dashboard were "not in line vertically". Measured live: the titles sat 0, 20, 12, 20 and 0px in from the rule and 23, 15, 11, 15 and 23px under it, and Indicators was not in capitals. On Level 2 every section title now starts at the rule's left edge, 20px under it, in capitals (CSS only). Re-measured on the live dashboard and the Wallet with the rules added in the browser: all 0 / 23.
- Reporting: "Daily Pulse" and "Active ARR by branch" used the display face at 16px while every other chart card title is 14px bold; they now match the others.
- Per Isaac: the Wallet sub-tab on the Sales tab is hidden on a desktop, where Wallet / Balance is on the top bar; it stays on a phone, which has no top-bar link.
- Per Isaac: Last Sync sits to the left of the Wallet / Balance link.
- Not seen after deploy: the Wallet sub-tab, Last Sync position and the Reporting titles (code only).

## 2026-12-15 — Revenue pacer counts add-ons; Department close rate on the TV Display
- Finding (live, Dec 14): TV Display new revenue $17,921 (30 sales) vs the Office Staff revenue pacer $15,561 (26 subscriptions). PestBooker was in both ($2,636, 3 sales). The $2,360 between them was exactly that day's 8 add-on sales, which the TV counted and the pacer did not.
- Per Isaac: "the pacer should count add on revenue". The Office Staff department pacer (range, year to date, tracking, the week boxes) now adds add-on sales (sales rows with sale_kind 'upsell'), by the TV board's rules: logged revenue, the day it was logged, the board's excluded audit statuses left out, renewal by source. The leaderboard, indicators and every other number on the dashboard are unchanged, so the pacer no longer equals the leaderboard's Total row by the add-on amount. The Me / My Team pacers and the Sales Rep / Technician pacers are unchanged. No pay calculation reads the pacer.
- Per Isaac (option B of the mock-ups): the TV leaderboard has a "Department" row pinned above rank 01: every Plaibook seat's sold added up ÷ every seat's qualified added up for the board's range (the same hourly pull the rep rows read; not an average of rates), coloured by the close-rate tiers, with the range's revenue and sale count. No row until the pull exists for the range. No server change.
- Not seen running: both are code only (bundle, CI check, app tests).

## 2026-12-15 — Channel metrics: Leads is a column
- Per Isaac: "make leads a column instead of a sub description under the channel name". Month and Year-to-date tables both have a Leads column right after Channel (agency lines under Facebook too); the line under the channel name is gone. Lead → Booked and the cost of a lead, which shared that line, are on the lead number's tooltip. No figure changed.
- Not seen running (bundle, CI check, app tests).

## 2026-12-15 — Media Plan: year totals on the right, months line up
- Per Isaac: "move the total columns here to the right side and have the months and total columns line up between these two tables". On the Seasonal curve and the Media calendar (Year view, Projections and Actuals) the year column now follows December, and both tables use the same leading width, so Jan to Dec and the total sit on the same lines. No figure changed. The other Media Plan tables are unchanged.
- Checked in demo mode: both tables' Jan–Dec and year columns start at the same x positions, no page errors.

## 2026-12-15 — Media Plan: Wages, Incentives and Reps needed are tables of their own; switch on the Pulse box
- Per Isaac: "lets break incentives out into its own table from wages. I want competitions to be like in their own month, and then i want to see the full budget for competitions and activities too so i know how much i have to work with", then "reps needed table can also be its own lets put that under the media plan above seasonal curve". On Projections the one Wages & incentives card is now three: Reps needed (under the Media Plan box, above the Seasonal curve), Wages, and Incentives.
- Incentives: the budget row, Actual, every competition on a row of its own with its cost in the month it is paid ("runs" in an earlier month of a two-month competition), Golden Phone, Loyalty Royalty, Planned, Left to allocate. The header reads budget · planned · left for the year.
- One figure reads differently: Left to allocate by month was that month's budget less that month's plan (red in any month a competition landed). It is now the YEAR's budget less everything planned through that month, a running balance; the year figure is unchanged (budget less planned). No input, cost or total changed. The Total (wages + incentives) row is gone from these tables; wages, incentives and Total CAC stay on the Seasonal curve.
- Actuals view: unchanged (still one Wages & incentives table).
- Per Isaac: the Projections | Actuals switch is at the top right of the Pulse box.
- Checked in demo mode: order of the cards, the three tables' rows, the stipend boxes still in their rows, the switch works both ways, no page errors.

## 2026-12-15 — Offices wear their CRM colours on Reporting; source suggestions read a renewal first
- Per Isaac: "match the colors up for the offices to match the indicators tab. These are the colors inside the crm so i want to follow this trend throughout the app". `officeColorOf(label)` returns an office's CRM colour (the Indicators colours, `BRANCH_COLORS`, or one set in Configurations) and nothing for a label that is not an office. Reporting's Active ARR by branch bar and its swatches, and every Reporting chart whose slices are offices (`colorFor`, the shared colour map), now use it; anything that is not an office keeps the chart's own palette. Lettering on a light office colour is dark (`inkOnColor`). Not checked in a browser. Marketing and the Media Plan's office tables were not changed.
- Per Isaac, on #135897 in "No source or Door to Door on an Office Staff sale": "You can look at the cancellation reason if there is an older subscription or you can look in the notes". When another plan of the same customer was closed or frozen with a Renewal reason from 45 days before to 60 days after the sale (the Renewals check's window), "What to change" now says it is a renewal and to set the FieldRoutes source to that reason, instead of what Pest AI holds. FieldRoutes notes are not in the app's data, so they are not read. `mkdRenewalBehind`; tests in `app/test/renewal-behind.test.js` (2). Not run against live data.

## 2026-12-15 — PestBooker task: FieldRoutes is read at the subscription, and a Pest AI-only stamp says so
- Per Isaac, on #184211 (FieldRoutes Organic, Pest AI opportunity PestBooker): "i dont have any accounts sourced as pestbooker anymore ... the subscription level is what matters the most". The app already reads only the subscription's source in FieldRoutes (`subscription_source`), never a customer-level one; the row was listed because the Pest AI opportunity is still stamped PestBooker. Its "What to change" was wrong: it said to set FieldRoutes to PestBooker. It now says FieldRoutes is right, and to change the Pest AI opportunity to the FieldRoutes source. The task's line now counts the two sides apart (PestBooker on the subscription in FieldRoutes / only on the Pest AI opportunity).
- Not seen running (bundle, CI check, app tests).

## 2026-12-15 — Reviewed by on every audit task table
- Per Isaac: "add this reviewed by column to every audit task i like having the name instead of just a checkbox". The three source lists that had a "Fixed" tick (Source check, PestBooker as source, No source or Door to Door) now have the Reviewed by pick instead: choosing a name marks the row exactly as the tick did (greyed, off the count, back after 2 days if the sync still lists it), and Clear brings it back. A row ticked before this shows the name of whoever ticked it. The To do cards' own account table (`auditTaskCard`) gets the column too, under the same key as the task list's Review table.
- Not changed: the add-ons and service-fee To do lists, which are plain lists inside the card rather than tables, and the task-level tick on the Auditing list.
- Not seen running (bundle, CI check, app tests).

## 2026-12-15 — Facebook sales by agency, as a file
- Isaac exported FieldRoutes' Facebook sales report for 2026 (1,129 rows) and asked for the ROR and Gravitate conversions on it and any not tagged in Pest AI. Read live on Channel metrics · 2026 YTD: Facebook 1,129 new sales (the same count as his report) = Gravitate 903, ROR 39, No agency tag 187. The page could not say which customer is which, so a "↓ Facebook sales by agency (CSV)" link now sits under the agency lines: one row per sale behind New sales, with customer ID, subscription ID, office, rep, sold date, contract value, the agency (the tag on the Pest AI lead the sale links to), whether it has a Pest AI lead at all, that lead's date, source and tag. IDs only; it joins onto the FieldRoutes report by customer ID. Month and range views.
- Not seen running (bundle, CI check, app tests).

## 2026-12-15 — An account sits on one source task, not two
- Per Isaac (#186518 was on two audit tasks): an Office Staff sale with no source or Door to Door, sold this month or last, was listed both on "CRM fixes · Source" and on "No source, or Door to Door, on an Office Staff sale". It now stays only on the second, which also says what Pest AI shows; the Source list and its count leave it out. Older sales, and Sales Rep or Technician source faults, stay on the Source list.
- Other tasks can still list the same account when it has a different fault (for example a wrong source and a missing signed agreement); those are not merged.
- Also delivered today, not an app change: "Facebook leads and sales by agency 2026.xlsx", read from Channel metrics month by month (sales 1,129 = Gravitate 904 + ROR 39 + no agency tag 186).
- Not seen running (bundle, CI check, app tests).

## 2026-12-15 — Lead flow is a table on the Marketing Dashboard, for every channel
- Per Isaac: "for lead flow, this isnt really an audit task but this should be a table on the marketing dashboard", then "make that a bit more comprehensive too for all channels". The Lead flow task is off the Auditing / to-do list. A "Lead flow · <year>" card sits on Marketing → Dashboard under the tables card: one row per channel with Platform says, In Pest AI, Difference, Captured (red under 80%, the task's line), New sales and Lead → Booked, and an All channels row. Only Facebook, Google Ads and Google Local Services report a platform count; the other channels say "no platform count" rather than a guess. The All channels capture is over the channels that have a platform count. Platform counts are rounded to whole leads (Google Ads reported 3,793.98).
- The capture numbers are computed as before (`mktgLeadFlowTask` is kept; `mktgLeadFlowCard` is the new table).
- Demo mode has no Pest AI leads, so the card was not seen rendered: checked only that the Dashboard loads with no errors. Not seen on live data.

## 2026-12-15 — Sellify task off the to-do list
- Per Isaac: "for this sellify ai step, you can get rid of it. We arent using sellify any longer". The "Sellify · set Sold By to Anna Williams" item is no longer raised. Nothing else about Sellify changed (the channel mapping and the spend rule stay).

## 2026-12-15 — An Active subscription has no cancel reason in force
- Per Isaac, on #108936 in "Sold, Not Started, but the initial was completed": "cancellation reasons need to be looked at at the subscription level". The reason already came from the subscription (its latest cancellation note), but a plan cancelled once and then reactivated keeps that note and its old cancel date. RevHawk, Dec 15: subscription 108985 is Active, with a "Sold Not Started (No Initial)" note dated Dec 4 2024; 491 Active subscriptions carry an old cancel date and note, and 290 of the Sold-Not-Started-with-a-service rows were these (36 are Frozen, the real ones to look at).
- `reportingSubHasCancel` (reporting/core.js): an Active subscription has no reason; `reportingCancelReasonOf` and the CRM checks use it. The snapshot query in `netlify/functions/revhawk-sync-background.js` blanks the reason for an Active subscription too. Tests: `app/test/cancel-reason-active.test.js` (2).
- Open: the same 491 Active subscriptions still carry their old cancel DATE in the data. Not changed; any count that treats a cancel date alone as a cancel would include them. To be checked before touching.
- Open (asked by Isaac, not built): using RevHawk's save entries and the cancellation notes to audit cancel reasons. Tables are there (`RevHawkSave`, `RevHawkRetentionQueueEntry`, `FieldRoutesCancellationNote`, `FieldRoutesNote`).

## 2026-12-15 — A sale's term follows FieldRoutes until it is paid
- Found in the Dec 15 payroll reconciliation: #186738 was 12 months on the sheet and on the signed contract, 18 months in the app. RevHawk has the subscription (198995) at agreement length 12, last edited 12/14; the app's sale row was written on 12/12 with 18 and never re-read. Same fault as the source and the rep (Dec 14). `netlify/functions/revhawk-sync-background.js`: an unpaid sale tied to that exact subscription now takes FieldRoutes' agreement length when both are real terms (12 months or more). Not run against live data. Needs Isaac: review (`netlify/`) and merge.

## 2026-12-15 — Mis-keyed cancel reasons, checked against RevHawk's save entries
- Per Isaac: "lets utilize revhawk to track mis keyed cancellation reasons". A save entry (`RevHawkSave`) is the Loyalty rep's own record of the cancel call, with the reason the customer gave; the plan is later closed in FieldRoutes with a reason keyed by hand.
- Measured in RevHawk first (Dec 15, cancels of the last 60 days whose save call was within 30 days before the cancel): 316 cancels; 171 carry the same reason on both, 76 differ, 18 are blank or Unspecified in FieldRoutes, 15 were closed as a Renewal, 37 save entries have no reason. Most common differences: save "Finances" against FieldRoutes "Delinquent Account (Collections)" or "Unspecified"; save "Product Not Working" against "Finances".
- Built: the snapshot query (`netlify/functions/revhawk-sync-background.js`) now carries each subscription's latest save entry (`save_reason`, `save_called`). Auditing → Cancellation has a new group, "Cancel reason differs from the RevHawk save entry": a plan cancelled in the last 120 days, save call from 30 days before the cancel to a day after, FieldRoutes reason blank, Unspecified or different. A plan closed as a Renewal and a save entry with no reason are not flagged. The row shows both reasons; neither is taken as the right one. The Cancellation list is now one row per subscription.
- Not built: reading the note text against the reason (free text; would need rules Isaac agrees to first).
- Not run against live data: the app has no save entries until the sync has run with the new query. Needs Isaac: review (`netlify/`) and merge.

## 2026-12-15 — Save-entry check leaves out Delinquent Account (Collections)
- Per Isaac: "delinquent accounts is a trigger rule inside of field routes so that one probably supercedes anything else". A plan whose FieldRoutes reason is "Delinquent Account (Collections)" is not flagged against its save entry: the trigger sets it, nobody keyed it. In the Dec 15 RevHawk count that was roughly 20 of the 76 differing cancels.

## 2026-12-15 — "Renewed, old plan still active" ignores a renewal that was deleted in FieldRoutes
- Per Isaac, on #129602: FieldRoutes shows one plan (134024). The task named a renewal, sub 169590. RevHawk still holds 169590 for that customer: Pest 4, added 6/12/2026, Active, "No Appointment", no completed service, no appointment on it, row not updated since 6/26/2026. It is a plan deleted in FieldRoutes that the feed never dropped.
- The task now skips a renewal sold 60 or more days ago with no completed service, no pending initial and no visit booked. A renewal that is real has a service or a visit by then.
- Not changed: the deleted plan is still in the data as Active, so it still counts wherever active subscriptions are counted. RevHawk does not remove a subscription deleted in FieldRoutes; how many there are has not been measured.

## 2026-12-15 — "Renewal · not renewed" no longer lists a customer who did renew
- Per Isaac, on #88893 ("This one WAS renewed by Noah with a signed contract"). RevHawk: plan 86314 (8 services) and plan 182578 (made and frozen the same day, no services) were both closed 7/28/2026 as "Renewal - Service Pro Upsell"; plan 182580 was sold the same day under that renewal source and is Active. One new plan links to one old plan, so the other close read as "closed as a renewal, customer never renewed".
- `core/exceptions.js`: a renewal-coded close is not listed when the customer has a renewal plan sold from 45 days before the close to 60 days after (the link's own window).
- `reporting/snapshot-loaders.js` (`linkRenewalChains`): when two renewal-coded closes are the same distance from the new plan, the renewal links to the one with more completed services, so it carries the real plan's start date and history. Before, the first in the file won. This can move a renewal's origin date in Retention for customers with two same-day closes; how many has not been counted.
- Not run against live data.

## 2026-12-15 — Auditing: the manage teams button is gone
- Per Isaac ("we can get rid of the manage teams icon under auditing"). The button on the Auditing filter row is removed; Manage Teams itself is unchanged.

## 2026-12-15 — Lead flow follows the Dashboard period
- Per Isaac ("lead flow table should follow the same date range filter on the top of the marketing table, not just default to ytd"). The Lead flow card reads the period picked at the top of Marketing → Dashboard: a single month, or the months of a range. Platform counts come by whole month, so a range cut off mid-month shows the platform's whole last month. Not seen on live data.

## 2026-12-15 — Sales changed by a rep after the sale, with no new signed agreement
- Per Isaac: "flag for commissions for manual audit on accounts ... if accounts are changed for the better or worse for commissions without a new assignment made ... reps with automated commissions might bump their acv's higher or change an add on pricing ... totally fine having a percentage of accounts that have to be manually audited".
- Source: FieldRoutes' own subscription change log in RevHawk (`FieldRoutesChangelog`, class 7), which records each edit, the old and new value, and the employee who made it. Sized Dec 15: of 719 Office Staff plans added since 11/12, 96 had the recurring charge, initial quote, term, service type or services a year changed more than an hour after the sale; 35 of those by the selling rep. Most of the rest are auditor edits (for example the $4.87 service fee).
- Built: the sync publishes those changes for plans added in the last 120 days to `auditing/sale-changes.json` every 6 hours (`netlify/functions/revhawk-sync-background.js`; the query was run in RevHawk: 7,374 change rows on 5,193 plans, about 4 GB scanned per run). The app lists a sale on a new task, "Changed by a rep after the sale, no new signed agreement" (Auditing, and the Pay checks card on Commissions → Office Staff): an unpaid Office Staff sale whose plan was changed by its seller or another commission-earning office rep, with no agreement signed on or after the day of the last such change. Each row says what changed, from what to what, who and when.
- ASSUMPTIONS made because Isaac did not answer the three questions asked (to confirm or change): (1) only reps' changes are listed, not an auditor's or an admin's; (2) the sale is LISTED, not held out of the pay run (holding changes what payroll pays, which needs his yes); (3) a signed agreement dated on or after the change clears the row with nobody reviewing it.
- Not covered: add-on (ticket item) price changes. RevHawk's copy of the change log has subscriptions, customers and payment profiles only; tickets would have to be turned on by RevHawk support. A change to who the plan is credited to (Sold By) is not listed either.
- Tests: `app/test/sale-change-flags.test.js` (3). Not run against live data. Needs Isaac: review (`netlify/`) and merge.

## 2026-12-15 — Altered after the agreement was signed: the rule, as Isaac set it
- Per Isaac: "a rep to rep change can be flagged and not ALL changes are bad so its just changes AFTER an agreement is signed and before commissions are paid. If there are alterations, flag for manual audit". This replaces the three assumptions of the entry above.
- The rule now: an unpaid Office Staff sale is listed when its plan's recurring charge, initial quote, term, service type, services a year or Sold By was changed AFTER a completed e-sign agreement, by anyone, and nothing has been signed since. The signature time comes from FieldRoutes' e-sign documents (to the second), on the plan, or on the customer when the document names no plan. The "more than an hour after the sale" cut is gone; the signature is the line.
- Measured in RevHawk (Office Staff plans added since 11/12, 719): 293 were altered after signing with nothing signed since. 260 of those are the recurring charge going up by exactly $4.87, the service fee, 194 of them within ten minutes of the signature and 217 by the seller. Leaving that step out, roughly 50 to 60 plans (about 8%) are left: other price moves (29 plans up by more than $10, 13 down), and term or service-type changes.
- ASSUMPTION, to confirm: adding exactly the service fee (the app's configured fee, $4.87) is not listed. If Isaac wants those audited too, it is one condition to remove, and about 4 in 10 sales would be listed.
- Still listed, not held out of the pay run: not answered yet.
- Sold By moves: listed when one happens; none since 11/12.
- Add-on price changes: Isaac has asked RevHawk to add ticket changes to the change log. Nothing built for them yet.
- Tests rewritten: `app/test/sale-change-flags.test.js` (3). The query was run in RevHawk; the app task has not run on live data.

## 2026-12-15 — Changed-after-sale sales are held out of the pay run until audited
Per Isaac: "they should be held out of pay runs until they are audited." This changes what a pay run pays, on his instruction.
- An unpaid Office Staff sale on the "Altered after the agreement was signed, not yet paid" task is left out of the Office Staff pay run (`openPayrollRun`) and listed there with the change, who made it and when the agreement was signed.
- Released when an admin or auditor puts their name on it (Reviewed by), on the Auditing task row or in the pay run. The name is stored in `review_marks.salechg` against plan id + time of the last alteration, so a later alteration holds the sale again. Clearing the name holds it again.
- The run is locked while the change log is loading or could not be read. If the sync has not published `auditing/sale-changes.json` yet, nothing can be held; the run says so in a banner rather than locking payroll.
- Not held: add-on rows on the same plan, the +service-fee step, sales already paid. No commission amount is changed; a held sale pays the same amount in the run after it is released.
- Found while wiring this: the renewal gate's note (and its "It is a new sale" button) was built but never placed on the one-page pay run, so a renewal hold or its loading lock showed no reason. It is now shown beside the new note. The renewal hold itself is unchanged.
- Checked: unit tests (`app/test/sale-change-hold.test.js`), and the pay run in demo mode with made-up sales (2 held of 3; picking a reviewer released one; loading and error lock, missing does not). Not run on live data.

## 2026-12-15 — Lead flow: export by Source | Office
Per Isaac: "give me a table export button. This is what im going to use to feed pest ai for fixing attribution issues. EVERYTHING should be Source | Office. If no Office is available or we cant tie anything to an office, we should do Source | Unknown."
- "↓ Export (CSV)" on the Lead flow card (Marketing Dashboard): one row per Source | Office for the period on the page, columns Platform says, In Pest AI, Difference, Captured, New sales, Lead to Booked.
- A lead's office is the one named in its Pest AI source label, then Pest AI's office tag, then its ZIP. None of those → Source | Unknown. A sale with no branch → Source | Unknown. Platform leads on a campaign not tied to an office → Source | Unknown.
- The export's "In Pest AI" is the Dashboard's lead count (opportunity level, one per person per 30 days), because that is the count that carries an office. The on-screen "In Pest AI" column is the older contact-level count, so a channel's export rows may not add up to the on-screen figure. Not reconciled; flagged to Isaac.
- Tests: `app/test/lead-flow-export.test.js` (4). Not run on live data.

## Dec 15, 2026 — Lead flow table shows Pest AI leads only, one row per Source | Office
Isaac: "lead flow here should follow the opportunity process we have with pest ai where all the leads should hypothetically all be Source | Office ... just pest ai data on leads coming in."
The Marketing Dashboard Lead flow table now lists Pest AI opportunities counted as leads (the Dashboard's own lead list, one per person per 30 days), one row per Source | Office, with Leads and Share and an All sources total. Office = source label, then Pest AI office tag, then ZIP; none = Unknown. Platform counts, difference, captured, new sales and Lead to Booked are no longer on the card. The CSV export is unchanged and now uses the same lead counts as the table. Not checked on live data or in a browser (the card does not render in demo mode); unit tests only.

## 2026-12-15 — Join link goes to whyridd.com/account; rep team in the whyridd.com feed (from Cam, relayed by Isaac)
- After sign-up through a join link, the app now sends the person to `https://whyridd.com/account` instead of reloading the sales app. Cam says the login is shared, so they land on the checklist signed in. Not tested end to end (needs a real sign-up and the shared session on whyridd.com).
- `db/migrations/20261215d_market_feed_reps_team.sql` (NOT run by Claude): `market_feed.reps` gains a last column `team` = the Manage Teams team for this year (then next year), matched on full name, else the team of the invite link they signed up through; null when neither. Existing columns unchanged. The view sits in `db/migrations`, which needs Isaac's review. Name matching is the same loose match Manage Teams uses, so a rep whose app name differs from their Manage Teams name shows no team.

## 2026-12-15 — whyridd.com follow-ups from Cam (relayed by Isaac)
- Redirect after join sign-up is now `https://whyridd.com/market/login?next=/account`: whyridd.com shares the credentials but not the session, so a straight `/account` hit shows its login. A one-time-token hand-off was Cam's other option; not built (it needs a session-exchange design on both sides).
- `20261215d_market_feed_reps_team.sql` (not run) now also fills `office` from the rep's FieldRoutes office (it was null on every row because `profiles.office_id` is never set). Team stays Manage Teams first (the backfill, and follows a rep who moves), then the team of the invite link they signed up through.
- NOT done: Cam asked for `GRANT EXECUTE ON market_feed.riddmade_grant(...) TO market_ro`. The migration deliberately gives EXECUTE only to the separate write login `market_rw` and keeps `market_ro` read-only, so a read login cannot create RIDDCOIN. Waiting on Isaac. `market_feed.my_rep` is not defined in this repo, so `team` was not added to it.

## 2026-12-16 — Renaming a team now carries into Teams led and invite links
Per Isaac: "we need to be able to let team names be dynamic in case they change names". `renameTeam` (Manage Teams) renamed the team in assignments, colours and exclusions but not in a partner's "Teams led" (so the team dropped out of that partner's reach and links) and not in `manager_invite_links.team` / `manager_invite_signups.team`, which keep the name as text. It now updates all three (database part: admin sessions only, best effort, skips a partner who already has a link under the new name). Troupe → Owners Department was renamed before this existed: its old link still says Troupe (SQL given to Isaac). Not tested in a browser or on live data.

## 2026-12-16 — market_feed.reps team match ignores "Last, First" order
First run of `20261215d_market_feed_reps_team.sql` gave 0 of 15 partners a team: Manage Teams keeps names as "Last, First", the app account is "First Last". The match now compares the words with commas, dots and order ignored. Run by Isaac in Supabase (second version).

## 2026-12-16 Seasonal curve card: "Total spend" renamed "Marketing spend"
Per Isaac. The row is the marketing placed in the Media calendar (fixed + variable); it excludes Left to spend, wages and incentives, which Total CAC $ adds. Label only (desktop and phone); no figures changed.

## 2026-12-16 Seasonal curve card: Total CAC $ row renamed Total spend
Per Isaac. Card order: Seasonal curve, New-revenue goal, Marketing spend, (Left to spend when not zero), Wages, Incentives, Total spend, CAC %. Total spend is the former Total CAC $ (marketing spend + left to spend + wages + incentives); CAC % is that over the goal. Labels only, desktop and phone; no figures changed.

## 2026-12-16 Seasonal curve card: Left to spend row removed
Per Isaac: Left to spend already sits under the variable costs table. The card's Total spend still counts it, so Total spend and CAC % are unchanged.

## 2026-12-16 — A November review logged in December from November's row stays on November's row
Jackson logged November reviews and their meeting dates from the November row in December, and the row still read not done: `reviewBoardMonth` filed any November-period review under December by the day it was typed in, while the date boxes sat on November's scorecards. It now goes by the review's own meeting date (November's row stamps November 1, December's row stamps today), so each row's write-up and date box belong to the same month. Nothing else about Done changed (write-up and meeting date both from December on; November and earlier by write-up alone).

## 2026-12-16 — Seasonal curve card: "New-revenue goal" row renamed "New revenue"
Label only, desktop and phone; the figures are unchanged.

## 2026-12-16 — Revenue per rep under Reps needed
New line on the Reps needed card (and the matching row in the labor table): the month's new revenue ÷ reps needed that month; the year column is the year's new revenue ÷ reps needed summed over the months (the average month). Display only, no plan figure changes.

## 2026-12-16 — Reps to staff and Overflow to Loyalty (Marketing Plan labor)
A steady Inside Sales headcount for the year (typed, or blank = the average month's need rounded up) and the sales above what those reps close each month, shown as Overflow to Loyalty. Reps to start no longer hires above the staffed level, so nobody is hired for one busy month. Reps needed and Revenue per rep are unchanged. No capacity figure for Loyalty is assumed.

## 2026-12-16 — Teams led is a dropdown, and a team made in Manage Teams shows there at once
The partner's Teams led is a dropdown of the teams not yet led, with the ones led as chips (click to remove). The list now includes teams in the Manage Teams registry, so a new team with no reps yet can be given to a partner straight away (before, only teams with a rep on them showed). Same save, same invite links.

## 2026-12-16 — An App Only account matching an already-linked FieldRoutes ID reads as a duplicate
On the Users table, an App Only account whose FieldRoutes match is already linked to another account (Brayden: App Only beside his Sales Rep - Partner account, same ID and phone) no longer says "confirm to link"; it says duplicate, same person as the linked account. Display only: nothing is merged, deactivated or deleted. Isaac deactivates the extra account.

## 2026-12-16 — Competitions freeze after their service window (design; app side not built)
Isaac: competition results must stop updating once the trailing period for accounts to be serviced has ended, because accounts change (cancel, upgrade, downgrade, upsell); snapshot ALL competitions and keep the record. Decided with him: each competition freezes at its end date plus its own service window, and the record goes in a new locked table. `db/migrations/20261216_competition_snapshots.sql` adds `competition_snapshots` (one current row per competition, insert only by an admin, update and delete blocked by a trigger, corrections as a new row with `supersedes`). Not run, and nothing in the app reads or writes it yet. Next: each competition type writes its snapshot once its window has passed and then reads the snapshot, never the live sales. The NRLA season already auto-archives to `app_settings` and is the first to move. Not decided: each competition's window in days.

## 2026-12-16 — Competitions freeze after their service window (app side)
Wired to `competition_snapshots`. Each scheduled competition run (Settings → Competitions dates, plus the board's own window when different) freezes once its end date plus its service window has passed (default 14 days, `COMP_SERVICE_DAYS`; a competition's schedule can set `serviceDays`). An admin session writes one insert per run: the sales inside the run, gzip + base64. The competitions page then reads those saved sales for that run in place of live ones, so a later cancel, upgrade, downgrade or upsell cannot move a result, and shows "Frozen <date>". Until the migration is run the table does not exist and every board stays live. Not covered: rosters, team assignments and rules are not in the record, so editing them can still change a board; the Inside Sales League keeps its own lock; Mystery Boxes, KOTH and anything with no dates in Settings → Competitions are not frozen. The 14-day default is mine, not Isaac's, and needs his number.

## 2026-12-16 — Media calendar: Rank column replaces Cost/job
Isaac: "add a rank column. I think we can drop the cost per job column here for now." In the Media calendar's variable-costs table the fourth column is now Rank (1 = lowest cost per job, from each channel's last three closed months of QuickBooks spend ÷ new sales, mkbBaseline). It holds whatever order the arrows put the lines in; the cost per job itself is only on hover; a channel with no record shows a dash. The rank dot beside the channel name is gone. Display only: no spend, plan or cost-per-job calculation changed.

## 2026-12-16 — Reps needed: Capacity used and Idle reps (from the call center staffing mockup)
Isaac approved building the staffing mockup. Two rows under Reps to staff, in the labor table and the Reps needed card: Capacity used = sales needed ÷ (reps to staff × sales per rep), red over 100% (that is the Overflow to Loyalty), amber under 60%; Idle reps = reps to staff − reps needed (never below 0). Year column: capacity of the whole year, and average idle reps a month. Derived from numbers already in the plan; no new input. Not built: pitches-per-rep-per-day and hour-by-hour coverage (need Plaibook/Five9 feeds), and the Plaibook figures (8.7 qualified pitches a rep a day, ~$52K a rep a month, Sep 1 to Dec 15) stay in the mockup, not in the app.

## 2026-12-16 — Golden Phone and Loyalty Royalty: every rep who reaches the minimum earns it
Isaac: "i want to swap it to not just one rep but multiple reps can hit it based on whoever does that amount of revenue threshold"; Loyalty Royalty minimum $1,000,000 → $1,200,000 saved ARR ("really 1-2 reps should be hitting that every year"; five cleared $1M this year). Golden Phone stays at $750,000 new revenue (not changed; Isaac named only Loyalty Royalty's number). Rules cards now say every rep who reaches the minimum earns the $300 a month stipend. Marketing Plan: each annual row has a winners box (default 1, 0 for a year nobody earned it) × the monthly stipend per winner; cost = winners × amount × 12, paid the year after it is won. Older plans without the box read as 1 winner, so no saved number changes. Not done: Loyalty Royalty has no board or pacer checking the $1,200,000 yet (the minimum is rules text only), and any place that crowns a single top rep (Hall of Fame) is unchanged.

## 2026-12-16 — Loyalty Royalty board (and the save job keeps the whole year)
Isaac: "loyalty royalty needs a board just like we have one for golden phone for the loyalty reps." Competitions → Loyalty → Annual prize now ranks every active Loyalty rep on saved ARR plus loyalty resign revenue for the calendar year against the $1,200,000 minimum, with the same pace bar and tick as Golden Phone and "Qualified" once passed; the Loyalty reps' dashboard card shows the same (rank, chase, bar). Each row says how it splits ("$X saved + $Y resigns").
Readings to confirm: (1) saved ARR = the saved subscription's annual recurring value, in and out of contract together (the same number RIDDMAS day "> $4,000 saved ARR" uses); (2) resigns = renewal sales whose source reads "Renewal - Loyalty", at their contract value, counted when sold; (3) a rep is matched to the save job's names the same way RIDDMAS does.
Server (code-owner path, needs Isaac's review and a Cloud Run redeploy of loyalty-save-rates): the job used to keep 62 days of save rows, so a year total did not exist. It now keeps 400 days, and its next run reads from Jan 1 once (marker save_rates.days_since) to backfill the year, then goes back to the last 21 days. Until that run, the board says "saves counted from <date>" on each row instead of showing a short total as the full one. Not tested against BigQuery from here: check the job's first run (counts.backfill = true, counts.days) and a rep's total against RevHawk. Nothing pays anyone; the budget's winners box is still typed.

## 2026-12-16 — Settings → Competitions → Office Staff: schedule table removed
Isaac ("do we even need this on competitions?" / "you can remove it"): the Office Staff tab no longer shows the Start / End / Repeats / Starts on table or its "+ Competition" button. Its only row was Inside Sales League, which runs on its own rounds; the calendar table above dates the other office competitions. Sales Reps and Technicians keep theirs. The Inside Sales League entry stays in the schedule list underneath, so nothing saved is deleted.
Follow-up, same day: Isaac ("or just throw it inside the office staff calendar section instead") — the Inside Sales League now has a row in the Office Staff calendar table (season start read from its own config, rounds, opens to a note pointing to its page) in place of the removed schedule table.

## 2026-12-16 — Configurations cleanup
- Settings → Configurations: the three exclusion lists (Excluded services, MY % exclusions, Pest initial exclusions) are one grid with a column each; each column still saves to its own list and matches names as before. "+ add service" adds to Every number.
- Deleted-account rules grouped under one heading; the never-started days box shows only while that rule is on.
- Definitions now sits behind the (i) next to the page title with How reporting works. The read-only Excluded teams line and the Nightly FieldRoutes deleted-customer card are off the page (nightly check stays off; code dormant; team exclusions still set in Settings → Teams).
- Nothing saved changes: same settings keys and values.

## 2026-12-16 — Slack: daily indicators DM at shift end
- The end-of-day rep report is now **Daily indicators**: each Inside Sales / Loyalty rep with a Slack ID gets the seven scorecard indicators (Avg initial, Avg recurring, ACV, Multi-year %, Rec mix, Signed agreement, Auto Pay %), today and month to date. Dots are the MONTH value against the scorecard's own bands (copied from `SCORECARD_INDICATOR_BANDS`, same strict Rec-mix rule).
- Send time = the end of the rep's shift on the Calendar (`calendar_store.data.shifts`, Mountain, latest shift end that day). No shift that day, or a company holiday not marked `holiday_ok` = no DM. The job still runs hourly, so a DM lands within the hour after shift end. Who was sent today is kept in `eod_report_state.sent_ids`.
- Retired settings: ACV target, Multi-year target, the six Include boxes, the Sends-at hour. Revenue, pace and close rate leave the DM (still on the Revenue Pacer and scorecard). Stored `eod_report` keys are ignored, not deleted.
- Numbers come from the indicators payload's `rawSales` (same pool as the TV board), with the scorecard's rules: renewals and 6 Brothers out of every number, one-time services out of the plan averages. **Known difference from the scorecard**: the scorecard works from the app's sales rows (and drops cancelled / NSF / rejected audit statuses and upsells), the DM from rawSales, so a rep's figure can differ slightly. Signed agreement is read from the `sales` table (`crm_contract_state`, by sold_date, same exclusions) and shows a dash if that read fails.
- Team roll-up posts once a day, after the last rep with a shift has been sent (or on a manual send to everyone).
- Not tested against live data (no Supabase/Slack access here); Preview is the check.

## 2026-12-16 — Slack: one switch and one DM per department
- Settings → Notifications → "Slack notifications by department": Inside Sales (`slack_types.office`) and Loyalty (`slack_types.loyalty`, new, default on) are separate switches, then D2D and Technicians. Loyalty used to ride on the office switch. `slackTypeOfProfile` and the `slack-dm` Netlify function treat `rep_loyalty` / `rep_loyalty_lead` as Loyalty, so audit and pay DMs follow the same switch.
- The daily DM is per department: Inside Sales gets the seven scorecard indicators; Loyalty gets save rate (colour = the scorecard save-rate zones: under 40 red, 40–50 yellow, 50–60 green, above 60 blue), saves, saved ARR and cancels, today and month, from `app_settings.save_rates` (months for the rate, days for the rest). The save job refreshes every 3 hours, so a Loyalty DM says when saves were pulled. The roll-up post has a Loyalty section.
- Loyalty metrics are the ones the save job already produces. The January 2027 Loyalty indicators (3-month retention, renewal revenue, repeat cancels) are not built, so they are not in the DM yet.
- `netlify/` and `server/` changes: need review.

## 2026-12-16 — Settings → Connections simplified
- The page is now a status line (All healthy, or which connection needs attention), one **Data feeds** table, and a collapsed **Diagnostics** section (Data integrity).
- Data feeds has one row each for FieldRoutes, RevHawk, QuickBooks (via Windsor), Google Ads / LSA / Facebook (via Windsor), GoHighLevel and Plaibook: status, last pull, rows, and the same Pull now / Sync now / Test connection buttons as before.
- FieldRoutes credentials (subdomain, domain, key, token, Save & test) sit behind Edit credentials; same fields, same save. RevHawk's last run and derive worker sit behind Run details. The RevHawk roadmap paragraph is gone.
- Retired: the Setup checklist (its ticks repeated the status pills). Moved: the Windsor ad-accounts table (already in Marketing & lead sources → Ad accounts) and Brand assets (now at the bottom of Marketing & lead sources, still collapsed).
- No integration, key, schedule or saved setting changes. Not checked in a browser here; open Settings → Connections once to confirm.

## 2026-12-16 — Settings → Usage: answers first
- Top of the page: active-users-by-day chart (weekends lighter) beside four tiles (Active today, Active 7 days, Active in the range, Sessions). The old Adoption card and the Page views tile are gone; one range switch drives everything.
- **Needs attention**, ranked from the period's own data with no thresholds: most frequent error, modal with the highest abandoned %, slowest page by median render (pages with at least 2 views), page with the fewest views.
- Tabs: Pages & features (Pages with search, sort and Show all; Feature adoption as bars; Searches collapsed), People (By role; new **Not seen in 7 days** from `usage_events` over the last 30 days plus active profiles), Workflows (Actions, Time to complete, Modals with an Abandoned % column, leakiest first), Problems (Errors, count badge on the tab). Feedback notes stay below, with a link to the existing 30-day drill.
- Adoption is shown as its own bars under Pages rather than a column, because feature names and page names do not match one to one.
- No new tracking and no database change. `usage_events` loads through the existing `adoptionCard` cache. Not checked in a browser here.

## 2026-12-16 — Data integrity and Data Hygiene folded into Auditing tasks
- Settings → Connections no longer has Data integrity (its Diagnostics section is gone), and the Data Hygiene panel inside it is deleted. Their checks now live in the Auditing tasks list, each opening its rows with Review →.
- Already covered by existing tasks, so not repeated: cancels with no reason (No reason), duplicate active subscriptions (Duplicates), quick cancels coded as something else and ROR coding (Cancellation), unspecified cancel reasons (No reason). Retired as not an error: reps selling in more than one office.
- New tasks: **Cancelled before the initial service** (Dates), **Active recurring plans with $0 ARV** (Zero ARV), **Agreement length not 12, 18 or 24** (Term length), **Cancel reasons spelled more than one way**, **Rep type guessed from lead source**, **Rep names with no CRM match**, **Same name, more than one CRM employee ID**, **Sales with a blank rep name**. Same rules and the same rows as before.
- One difference to check: the "Coded 3 Day ROR but cancelled late" hygiene card for Sales Rep sales has no exact twin in Cancellation (which re-codes the other direction and covers non-Sales-Rep ROR coding). It is not carried over; say if you want it as its own task.
- Not checked in a browser here; open Auditing once to confirm the new rows appear.

## 2026-12-16 — Settings → Scorecards: how a scorecard is scored
- New collapsed card **How scorecards are scored** under the templates: which weights a month uses, the Close % / Save % points table, the Indicators bands and scoring line, the Call Audits blend, attendance, and the score colours. Each section is tagged Settings, Audits or Code so it is clear where a change is made. Weights, bands, the call-audit share and the switch months are read from the same constants the scoring uses; only the rate-score table and score colours are written out by hand (keep in step with `scorecardRateScore` and `scorecardBand`).
- The Inside Sales card now says what it is scored with from December 2026 (Close 35, Call Audits 30, Indicators 25, Attendance 10). Before this the page showed Close 35 / Call Audits 30 / Accuracy 20 / Attendance 15 with nothing to say that Edit template no longer moves those months: from December 2026 the weights are `SCORECARD_INDICATOR_WEIGHTS` in code, and the editor changes earlier months and Loyalty only.
- No scoring change. Not checked in a browser here.

## 2026-12-16 — Settings → Scorecards: full-width layout
- The templates page is no longer capped at 520px: Inside Sales and Loyalty sit side by side (one column on a narrow screen) and "How scorecards are scored" spans the full width. Reverses the Dec 15 narrow cap, which was there so a metric sat next to its weight; each card is now half the page, so it still does.

## 2026-12-16 — Scorecards settings: the two template boxes match
- Removed the "Scored from December 2026 with…" line from the Inside Sales box so both boxes are the same size. The same fact is the first section of the "How scorecards are scored" card (Which weights a month uses).

## 2026-12-16 — Metric rules: Avg Recurring added
- Settings → Configurations → Indicators → Metric rules has an **Avg Recurring** row (the leaderboard's Recurring column). Default is unchanged: every recurring sale counts; one-time services and add-ons are fixed out. Turning renewals, 3-day RORs or not-serviced-yet off for a user type now recomputes that column from the remaining sales (recurring charge = annual recurring ÷ 12). Rec mix, Signed agreement, New revenue, Renewal revenue and Renewal subscriptions were NOT added: they have no leaderboard column (Rec mix and Signed live only in the scorecard indicators, where renewals are deliberately out), so a rule would change nothing visible.

## 2026-12-16 — Auditing: "Coded 3 Day ROR but cancelled late"
- New subscription task (tag "ROR late", Rep section): a cancelled subscription whose reason is 3 Day ROR but whose cancel date is outside the ROR window of its sold date. Carried over from the retired Data Hygiene panel; not covered by the Cancellation checks.

## 2026-12-16 — Hall of Fame code removed
- Deleted the unreachable Hall of Fame page (`viewHallOfFame`, its data builder and label map) and the `tab_hof` entry in Settings → Permissions. The page was retired Oct 13 and old links already redirect to the world dashboard; those redirects stay. `recordStat` stays (the player card's records use it). The `hall_of_fame` feature key in `RIDD_FEATURE_KEYS` stays so existing company configs still load.

## 2026-12-16 — Indicators: Production % (FieldRoutes' definition)
- New leaderboard column **Production %** (hidden by default; Columns menu) and Metric rules row: sales whose initial appointment is completed ÷ sales with an initial appointment scheduled, per FieldRoutes' Initial Service report (per RevHawk's FieldRoutes report reference). "Scheduled" = the sale has an initial status other than blank / No Appointment (so Pending, Completed, Cancelled and No Show all count); "completed" = status Completed, or a serviced date / completed service on the sale. Sales with no initial status on file are left out of both sides and the cell shows — when none have one.
- Serviced % is unchanged (completed initial ÷ all sales sold = FieldRoutes' Serviced Percent on the Sales Leaderboard); scorecards and the player card still read it. Not yet checked against FieldRoutes' own report on live data.

## 2026-12-16 — Inside Sales League: new revenue only
- Renewal sales (`metricIsRenewal`: renewal-class source, or a renewal by the source rules) no longer count toward Inside Sales League revenue, per Isaac ("it is new revenue only. Renewal revenue doesn't count… Add-ons DO count"). Add-ons are unchanged (`islAddOnRecs`). The rule sits in `islQualifies`, so the standings, the rep drill-down and the round results all use it. Rounds already locked keep their saved record; live and unlocked rounds recompute without renewals. The help modal says so.

## 2026-12-16 — RIDDMAS "PCI initial > $179": one-time services out
- One-time services (same test the rest of the card uses: contract types 4 and 5, or a CRM sale with no term that is not Sentricon) no longer hit the PCI initial > $179 day. They were passing because the day only excluded renewals, add-ons and the high-ticket services. Per Isaac. Other RIDDMAS days are unchanged.

## 2026-12-16 — Media Plan · Reps needed: cost per rep and plan vs actual
- Reps needed table gains **Wages per rep** (projected wages ÷ reps needed) and **Wages per sale** (projected wages ÷ sales needed), always. Once the year has started it also gets: **Sales vs plan** and **Revenue vs plan** (so far ÷ plan, the part month prorated by days; green ≥ 97%, red < 90%); **Sales per rep · actual** and **Revenue per rep · actual** (closed months, reps with 10+ sales, the same people "Reps selling" counts — PestBooker, Sellify, RIDD Account etc. left out); **Reps short / over** (reps needed − reps with 10+ sales); **Wages per rep · actual** and **Wages per sale · actual** (Spend → Wages). Nothing in the plan's own numbers changed; no inputs added.
- Caveats: per-rep actuals skip the current part month (10+ sales cannot be read mid-month); "Revenue per rep · actual" counts only the 10+ reps' sales while Revenue vs plan counts every channel, so the two are not the same base; sales are D.s from the month's actuals and have not been checked against the plan's "sales needed" definition on live data.

## 2026-12-16 — Media Plan: Reps needed table hidden
- The Reps needed card (including the plan-vs-actual rows added earlier today) is no longer shown on Projections, per Isaac ("get rid of the reps needed table for now"). Its code and the inputs it held (sales per rep, reps to staff, ramp) are untouched, so nothing saved is lost; one line in `marketing-plan.js` shows it again. The Wages and Incentives cards are unchanged. Anything that read "Reps needed" for pay or goals is not affected: the card only displayed figures.

## 2026-12-16 — Media calendar: the month header follows the page again
- The months header of each Media Plan table is moved down the page by however far the pinned bars at the top cover (`_mkpHeadFollow`). It read only the single topmost element at the top of the screen; with an empty element sitting there it found no pinned bars, measured 0, and the months slid up behind the title bar and tabs (checked on the live page: the bars end at 157px, the header was parked at 1px). It now reads the whole stack of elements at a few points, so the header lands just under the last pinned bar. Nothing else on the page changed.

## 2026-12-16 — What the spend buys: no Organic row
- The channel table on Media Plan → What the spend buys no longer has an Organic row, per Isaac ("this is mostly for lead providers"). The "All channels" footer now adds up only the channels listed: budget, jobs and revenue are the paid channels' (the fixed-costs figure that sat on the Organic row is not in the budget total). Organic is unchanged everywhere else: the Jobs tile still reads "bought + organic", New revenue and the by-month view still include it, and the growth box lives under "From organic" in the by-month view.

## 2026-12-16 — Media Plan · Wages card: projected by default, Actuals toggle
- The Wages card on Projections shows only the projected wages row by default (the plan's wages, month by month). Once the year has started a Projected | Actuals toggle sits in the card header; Actuals adds the Actual row (Spend → Wages) and a Difference row (actual less the projection to date, the part month prorated by days). The choice is per session. No wage figure changed.

## 2026-12-16 — Media calendar: month cells are no longer shaded by size
- The channel rows' month cells no longer get a darker green-gray the heavier the month is (the Dec 10 "heavier months read darker" shading). Per Isaac: not needed. A month typed over its curve still carries its accent underline. No numbers changed.

## 2026-12-16 — Deleted customers: read FieldRoutes' own delete log (RevHawk FieldRoutesCustomerDeletion)
- RevHawk added `FieldRoutesCustomerDeletion` (one row per customer FieldRoutes deleted; 6,028 customers Jan 5 – Dec 8 2026 at the time, 3,980 of them still in the warehouse customer table). The nightly `crm-deleted-scan-background` function now reads it first and saves the ids to `app_settings.crm_deleted_events` (an empty or sharply smaller answer never replaces a good list). It needs only BigQuery, so it runs even where FieldRoutes keys are not set. **`netlify/` change: needs Isaac's review and a deploy; the list fills at the next nightly run, or "Run check now".**
- App: the existing switch (Configurations → Advanced → "Use the nightly check", still OFF by default) now leaves out the delete-log customers when that list has loaded; before it loads it falls back to the old API check's list, as it was. Nothing changes until the switch is turned on. Turning it on removes ~6,000 customers from every number (sales, indicators, reporting): look at Pay and the leaderboards before flipping it.
- Checked by hand: of three recent ids in the log, one was gone from FieldRoutes and two still return from `customer/get` with office -1 and a negative bill-to account (both deleted within days of signup), which is likely why the API check could not be trusted. Not checked: whether the log lags (only 3 deletions in December, last Dec 8, against 294 in October), so ask RevHawk how often it refreshes.

## 2026-12-16 — Loyalty board keeps its place when a card is opened
Renewals and Proactive Outreach columns scroll on their own; opening a card repainted the board and every column snapped to the top, so reps had to scroll back down to disposition the call (Jackson). Each column body now remembers its scroll position (`_colKeep` in `app/src/reporting/view.js`) and puts it back after the repaint. View-only; no data or rules changed.

## 2026-12-16 — One home for the office team: Loyalty folded into the Sales nav entry (renamed "Home")
Per Isaac ("same tab in multiple places" — no): the separate Loyalty nav entry is gone. Renewals and Proactive Outreach now sit in the same sub-tab bar as Dashboard / Scorecards / Calendar / Wallet (`insideSalesTabsFor` in `app/src/shell/nav-mount.js`), shown to whoever `canOpenLoyalty()` allows, so Scorecards, Calendar and the leaderboard exist once. The nav entry for office staff and admins reads "Home" (auditors still see "Sales"; D2D reps and technicians keep "Sales"). View keys, hashes, permission keys (`tab_loyalty`) and redirects are unchanged, so old #loyalty links still land. Access was not changed: anyone who could open Loyalty before still can. If Loyalty should be limited to Loyalty reps only, that is a Permissions change at the user-type level, not code.

## 2026-12-16 — Spanish tag on the Loyalty boards (Renewals and Proactive Outreach)
Only some reps can take Spanish-speaking calls. A "Spanish" badge shows on a customer's card when (a) the plan name says Spanish (e.g. "Pest 4 - Spanish"), or (b) any Loyalty rep or admin marked them by hand ("Mark as Spanish-speaking" inside the open card; "Remove Spanish tag" undoes it, including over an auto tag). A "Spanish only" button next to the search filters both boards. The manual tag is stored in `renewal_worklog` under an `s:<customer id>` key (result `Spanish` / `Not Spanish`), the same way the `h:` and `b:` rows share that table, so no migration is needed and any signed-in rep can write it (existing policy). The call-history modal and today's scoreboard skip `s:` rows. Auto-detection reads only plan names, so a customer who speaks Spanish on a regular plan needs the manual tag.

## 2026-12-16 — Media calendar: Rank column removed
Per Isaac ("this is the rank column on the media calendar we can get rid of"): the Rank column and its header are gone from the Media calendar table (Projections and Actuals). The Seasonal curve and Media calendar leading width stays 260 so their months still line up. Channel order is unchanged: lowest cost per job first until a move arrow is used.

## 2026-12-16 — Wages card, Actuals view: reps listed, Difference row removed
Per Isaac: under Actuals the Wages card now lists each rep whose wages add up to the Actual line (from Spend → Wages, by rep and month), biggest first, plus a "Not tied to a rep" line only when some wages in a month are not on a named rep (PestBooker, Sellify AI, RIDD Account and similar), so the lines always add up to Actual. The Difference row is gone.

## 2026-12-16 — Deleted customers: a completed initial or a paid invoice is never treated as deleted
Per Isaac ("we should never delete a customer with a completed initial OR a paid invoice that never got a first service either"). The nightly worker (`netlify/functions/crm-deleted-scan-background.js`) now protects any customer in the RevHawk deletion log who has (a) a completed initial appointment, (b) successful payments netting above zero, or (c) a ticket with something paid on it, and leaves them out of both the delete-event list and the API-scan list, so they stay in every number. Against today's log that protects 169 of 6,028 (4 completed initials, 165 paid with no completed initial; the warehouse holds little history for deleted customers, so this can only protect what it can still see). If the protection lookup fails, the delete-event list is not republished that night; yesterday's list stays. Still behind the "Use the nightly check" switch (default OFF).

## 2026-12-16 — Wages card: total on the right, Actual last
Per Isaac: on the Wages table the year's total now sits after December (as in the Media calendar), and in the Actuals view the Actual line comes last, as the total the rep lines add up to. Incentives and Reps needed keep their year column on the left.

## 2026-12-16 — Media calendar: year only, bell-curve month picker, By office view
Per Isaac. (1) The Year | Month tab is gone on a desktop: the year table is the only view (phone layout unchanged). (2) The Month tab's four cards (Budget, Total spend, It buys, Blended cost / job) sit above the year table, with a small seasonal bell curve in place of the Jan–Dec cards: click a month to read the cards for it (defaults to the current month), or "Whole year". The Month tab's cheapest-first board and Fill button are not carried over. (3) A By channel | By office toggle: By office lists each office with its channels under it, month by month, from actual spend (QuickBooks spend with an office, `D.x[office][channel]`); plan dollars stay typed by channel, so the office view shows actuals only and months not yet closed read as a dash.

## 2026-12-16 — Media calendar header: "planned of … left to spend" line removed
Per Isaac. The Total spend card above the table already says what is placed and what is left; only the "QuickBooks spend isn't loaded" warning stays in the header.

## 2026-12-16 — Media calendar cards: Projected marketing spend and Actual spend
Per Isaac: the Budget card is now "Projected marketing spend" (what the plan places for the month or year, with what is left of the budget underneath), and Total spend is now "Actual spend": QuickBooks marketing spend booked for the months shown (media plus fixed costs), with the projection to date underneath, red when it runs more than 10% over. Reads a dash until the year has started or QuickBooks spend is loaded.

## 2026-12-16 — Media calendar By office: projections come from the plan's office layer
Per Isaac: on Projections the By office view splits the channel table across the plan's offices so the office amounts add up to the channel table's Media pool (and, with fixed costs, to the month's budget). An office's month is its share of the media pool on its flight calendar (the Offices card, existing); a channel's dollars in an office = the office's month × the channel's share of that month's pool, the same rule as the Office × channel card. Any share no office has taken shows as "No office yet"; Left over / Over budget is split the same way. A plan with no offices shows a button to start from the agency's 2027 office plan (the existing starting point; shares and flights are edited in the Offices card). Actuals mode still reads actual QuickBooks spend by office.

## 2026-12-16 — By office: fixed costs split equally across the offices
Per Isaac. In the projected By office view each office carries 1/N of every month's fixed costs (N = offices in the plan) as its own "Fixed costs, equal share" line, so an office's total is its media plus that share, and All offices adds up to the month's whole budget (media pool + fixed costs). Media no office has taken yet ("No office yet") carries no fixed share.

## 2026-12-16 — By office is the editable Office × channel table
Per Isaac ("i like the office x channel table the best but these should be editable ... they need to communicate with both ends so the numbers add up"). The projected By office view on the Media calendar is now the Office × channel table (it replaces the separate Office × channel card): offices down the side, channels across, then Left over, Fixed costs (equal share) and Total, with a Full year / month picker. Every channel's column adds up to that channel's dollars in the By channel table, and every office's row is the sum of its cells, so the offices add up to the Media pool and, with fixed costs, to the month's budget. In Full year a cell can be typed: that sets the office's share of the channel for the year and the channel's other offices give up or take the difference in proportion to what they have, so the column still adds up; changing a channel's dollars in By channel re-splits it by the same shares. Typed shares are saved in the plan as `ox` ({channel: {office: share}}); a channel with nothing typed follows each office's own share and flight calendar. "Back to the offices' own split" clears them. Typing does not change the office budget shares in the Offices card.

## 2026-12-16 — Total spend and CAC % rows under the seasonal curve no longer highlighted
Per Isaac: the two rows keep their bold text but lose the shaded band and heavy top border (`band` removed in `marketing-plan.js`). No numbers changed.

## 2026-12-16 — Media calendar tiles: Actual dark, Projected light; seasonal curve is a thin full-width strip
Per Isaac: the Actual spend tile is the dark one and Projected marketing spend is white. The seasonal curve is no longer a small card beside the tiles; it is a thin full-width bell curve above them with a month button row under it (selected month shaded; Whole year button kept). Display only.

## 2026-12-16 — "What the spend buys" renamed "Returns"; its By month year column moved right
Per Isaac: the card title is now "Returns · <year>" (both Channels and By month views), and in By month the year column sits after December like the Media calendar (`cTable(..., 2)`). Numbers unchanged.

## 2026-12-16 — Returns, By month: Bookings and Revenue sections removed
Per Isaac ("do we even need these 2 sections?"): the Bookings (From spend, From organic, Needed) and Revenue (Projected, Goal, Short or over) blocks are gone from the By month grid. The Channels view tiles still show jobs and new revenue against the goal. Display only; the plan maths is unchanged.

## 2026-12-16 — Seasonal curve: Whole year button removed
Per Isaac. The strip always reads the selected month (defaults to the current month).

## 2026-12-16 — Media calendar tiles: "It buys" replaced by Projected new revenue and Projected bookings
Per Isaac. Bookings = the plan's per-channel bookings from spend plus organic (last 12 months moved by the growth typed, spread by the seasonal curve) in the selected month; revenue = bookings from spend x contract value + organic. Sub-lines compare to the month's goal and bookings needed. Display only.

## 2026-12-16 — Commissions tab hidden from office reps for now
Per Isaac. The top-level Commissions tab (`dashp` module `canView`) no longer opens for Inside Sales / Loyalty reps; admins, developers and auditors are unchanged. One switch, `DASHP_OFFICE_REPS_SEE_COMMISSIONS` in `app/src/dashp/module.js`, brings it back. Sales Reps (D2D) and technicians never had this tab. No pay calculation touched. Note this is a code switch, not a Permissions toggle, because the tab has no permission key today.

## 2026-12-16 — Pulse box on the Media Plan tab folded into the Media calendar
Per Isaac (the Dashboard sub-tab stays; it was the Pulse box on the Media Plan tab he meant). On desktop the separate "Pulse" card is gone. Its figures now ride on the tiles above the calendar for the month picked on the seasonal curve: Projected new revenue and Projected bookings carry the actual under the plan, and ROAS and CAC % / cost per job (plan = goal and budget, actual = FieldRoutes revenue and sales over QuickBooks spend plus wages and incentives) replace Blended cost / job. Phones keep the Pulse card.

## 2026-12-16 — Media calendar tiles: projected revenue = spend x plan ROAS; bookings = revenue / ACV
Per Isaac. In the tiles above the calendar, Projected new revenue is the month's projected marketing spend times the plan's ROAS (1 / the Marketing spend lever, `mkpRoasOf`), Projected bookings is that revenue divided by the contract value, and the ROAS tile's plan figure is the same lever (it was goal / budget). Replaces the earlier per-channel bookings sum plus organic, which stays on the Returns card.

## 2026-12-17 — Deploy was failing CI on a missing Tailwind class
`sm:text-3xl` on the Usage tiles (`app/src/admin/admin.js`, from commit 46601ea) is not in `tailwind.css`, so `ci-check.js` step 4 failed and Netlify kept the previous version live. Dropped the `sm:` size (tiles stay `text-2xl`). No other CI step failed on a full local run of `app/scripts/ci-check.js`.

## 2026-12-17 — Phone fixes (Isaac's 7-point list)
- Indicators table opens on one column, RIDD (pick an office to add it beside RIDD); a vertical line separates the metric names from the numbers.
- Dropdown panels that use the card class (Filters, scope presets, Pick reps, competitions) get an opaque background; the l2 skin made `.card` transparent unless it had an inline background.
- Trends header on phones: Compare and the metric dropdown sit beside the title; the "Showing …" line is dropped; the rep search is the row below.
- Sales Reps Revenue Pacer uses the Office Staff layout (no "where it's coming from" list); the day strip appears once a Sales Rep goal is set in Settings → Goals. Technicians unchanged.
- Leaderboard: the stat dropdown (Peak Rev etc.) shares the row with Search rep on phones.
- Calendar on phones: Settings button hidden (it lives in Settings); month name moves to its own row below the controls.
- Touches Sales Rep views (`indicators.js` pacer); `app/src/dashp/` not touched this round.

## 2026-12-17 — Desktop matches the phone fixes where it can
Per Isaac ("identical where we can"): the Trends "Showing …" line and the Calendar ⚙ Settings button are gone on desktop too (calendar settings stay under Settings → Calendar). The Sales Rep pacer, divider line and opaque dropdown panels already applied on every screen. Left phone-only: the one-column RIDD default on Indicators (desktop is the office-by-office comparison), the leaderboard stat dropdown (desktop has the Columns checklist) and the calendar's two-row grid.

## 2026-12-17 — Sales Rep pacer: no stream title row, day strip without a goal
Isaac's desktop screenshot showed the Sales Rep pacer still carrying its "Sales Rep Revenue" title row and no Sun–Sat strip. The Office layout has no stream title (the picker is the title), so the Sales Reps card drops it; the "No goal set" hint now sits beside the big number. With no Sales Rep goal the card still draws the Sun–Sat day strip, dollars only (no hit/miss colouring). The Year/Goal/Tracking block and the black bar need a goal in Settings → Goals → Sales Rep.

## 2026-12-17 — Scorecards: month count strip removed
Per Isaac: the "Reviews 4 of 12 · Coaching 0 of 12 · Past due · Open items" line at the top of Scorecards is gone. The month/department controls stay (the card only renders when there are controls). Per-rep review status chips are unchanged.

## 2026-12-17 — Competitions moves inside Home (and the Sales / Technician bars)
Per Isaac. The top-level Competitions nav entry is gone; Competitions is a sub-tab in the Home bar (between Calendar/Renewals/Proactive Outreach and Wallet), and in the Sales Rep, Technician and All bars so no one loses it. Same visibility as before (feature switch, `view_comps`). The view key is still `nrla`, so `#nrla` links and the live-competition links keep working; it is deliberately not in the Inside Sales / D2D / Tech key sets, so no world-redirect guard changes. The page wears the bar you came from (`state._barKind`), else the one for your rep type. `app/src/shell/nav-mount.js` is shared nav code; flag it in the PR.

## 2026-12-17 — Commissions, Commission Credit and Market move inside Home
Per Isaac. Home's sub-tab bar (and the Sales Rep / Technician / All bars) now reads …, Competitions, Commissions, Commission Credit, Market ↗, Wallet. Commissions (`dashp`) and Commission Credit (`ticketdata`) are still the same registered modules with their own `canView` (nothing in `app/src/dashp/` or `app/src/ticketdata/` changed, and the office-reps-hidden switch still applies); they just no longer have top-level nav entries, and their pages now render under the bar you came from. Market keeps opening whyridd.com/market in a new tab (it is a link, not a page here). Other registered modules stay in the top nav. Only `app/src/shell/nav-mount.js` changed.

## 2026-12-17 — Home tab order
Per Isaac: Dashboard, Competitions, Commissions, Commission Credit, Scorecards, Renewals, Calendar, Market. Proactive Outreach sits after Renewals and Wallet stays last (phone-only on the bar; a desktop has it on the top bar). Applied to every sub-tab bar (`HOME_TAB_ORDER` in `nav-mount.js`).

## 2026-12-17 — Account button opens your own account
Per Isaac: the top-bar Account button used to open the admin Settings page for admins (and anyone with Settings access), which is not an account page. It now always opens My Settings, which gains a Profile block at the top: photo (Change photo / Add a photo, the same crop-and-save the admin user editor uses via `changeProfileAvatar`), name and email. Below it as before: time zone, Slack, goals, change password, sign out. No migration: `profiles.avatar_url` is already the one column the 20261212 self-update guard lets a user write. Admins reach Settings from the gear. The page-style account view (theme, sessions) is not built; add if wanted.

## 2026-12-17 — My Settings: the phone-install card sits beside the photo
Per Isaac. The "Get RIDD on your phone" card moves from a full-width banner to the right of the profile photo (photo and Change photo link on the left, the card filling the rest); the email sits on its own line under them. Once the app is installed the card is gone and the email takes its place beside the photo.

## 2026-12-17 — My Settings → Goals tidy
Per Isaac: the Goals block in My Settings no longer repeats its title ("Goals" then "Annual revenue goal"), puts the Save button on the goal's own row, and drops the "253 work days … per work day" line. The full My Goal card (Settings page) keeps its label, line and button. Same save path.

## 2026-12-17 — Slack notifications are no longer a user option
Per Isaac: reps do not choose Slack notifications (mandatory for them), and admins decide who gets Slacks. The Slack section is gone from My Settings. `netlify/functions/slack-dm.js` no longer requires `profiles.slack_notify` (a Slack Member ID on file is what counts; the per-rep-type switch in Settings → Configurations still applies), otherwise nobody who never opted in would be reached. NOT changed (needs Isaac's call + a Cloud Run redeploy): `server/services/slack/jobs/rep-eod.js` still skips anyone with `slack_notify = false`. Code-owner path `netlify/` changed: review before merge.

## 2026-12-17 — My Settings: email removed
Per Isaac, the email line under the photo is gone (the name and role are already in the header).

## 2026-12-17 — My Settings → Goals: date fields match the other fields
The Start / End date pickers were a bordered label box around a bordered input. In My Settings they are now plain single-border fields (label above), like the goal and password boxes. The full My Goal card is unchanged.

## 2026-12-17 — My Settings → Goals: Save matches the field's height
Per Isaac, the Save button beside the goal amount now stretches to the same height as the field (wider padding too).

## 2026-12-17 — My Settings: photo column matches the install card's height
Per Isaac: the photo + "Change photo" column and the "Get RIDD on your phone" card are the same height (photo at the top, the link at the bottom edge).

## 2026-12-17 — Reporting follows the Home look (Level 2 skin)
Per Isaac ("same trends … font, etc"). Reporting now gets `data-skin="l2"` (the Sales / Competitions surface: no boxed cards, a heavy ink rule on top of each section, uppercase display section titles, square pills) and its tab strip matches Home's: mono face, ink underline, no orange tint or rounded top. Nothing in any report's numbers or layout order changed. To undo: drop `|| state.view === 'reporting'` from the l2 line in `nav-mount.js`. Not checked in a browser here — look through each Reporting tab (tables with sticky headers, the filter bars and the P&L are the likeliest to need a nudge).

## 2026-12-17 — Commission Credit back on the top bar
Per Isaac: Commission Credit (admins and developers only; the FieldRoutes "Commission To" audit) sits on the top bar beside Home and Reporting instead of inside Home. Commissions stays in the Home bar. One constant in `nav-mount.js` (`HOME_MODULE_IDS`).

## 2026-12-17 — Office Staff Commissions: the current period is a pay run (RevHawk style)
Isaac, after the mockups: "lets do revhawk style". For the CURRENT pay period the Office Staff table is now a pay run: one row per rep that expands to the accounts behind the number (FieldRoutes IDs only, no customer names), a tick to approve each rep, Approve all, and Run payroll (top right) which pays only the approved reps. Run payroll calls the existing `processPayroll` (same confirm, same paid flag, same `pay_runs` snapshot, same Slack stubs) on the reps' existing ready lists, so no rate, rule or amount is new. Reps with no app account stay held. Past periods and the full-year view keep the old table. Not built yet (from the mockups): Backend progress view, run history screen, sheet-vs-app comparison. Touches `app/src/dashp/office.js` (Isaac asked for it; flag for the other developer).

## 2026-12-17 — Pay run account rows: customer, package, add-ons, dates, invoices
Isaac: "add more info like customer name, package, add ons included" and "date sold and date service and invoices paid". The expanded rep in the pay run now shows per account: FieldRoutes ID, customer name, package (FieldRoutes subscription, else the sale's service type) with term, add-ons (ticket-item add-ons on the sale; a later-added one is tagged "upsell"), sold date, serviced date, paid invoices, revenue, commission, check. Display only; no amount changes. Names show in the app to admins who already see them on the pay stub.

## 2026-12-17 — Office Staff Commissions: Pay run | Backend
Isaac: "build out backend tab too". Office Staff now has two views for admins/developers: Pay run (upfront) and Backend. Backend is a READ view over the lock status the sync already sets (4 paid invoices, 2 for renewals and pay-per-service) and the same engine figures payroll uses (`backendFigures`, `getBackendAmount`): per rep what pays this run, chargebacks (an estimate from today's rates; the run screen reads the stored upfront lines), what is still building toward the lock, and accounts with an open balance; each rep expands to its accounts (FR ID, customer, package, sold, invoices x/need, backend, status). From Feb 1 2027 the run is the month before (accounts decided before this month; later locks wait for next month), as the Sales tab run already does. "Run backend payroll" opens the existing payroll run screen (review, then confirm) with only the decided accounts. No lock rule, rate or amount changed. Chargebacks appear only here, never in the upfront pay run. Open for Isaac: Office Staff lock checks paid invoices only (no balance / days-past-due test, unlike technicians) — "up to date on payments" would be a server change in `stageRules.js`, not made.

## 2026-12-17 — Pays now poster is green
Isaac: "pays now can be green not yellow". The Office Staff "Pays now" poster (label pill, big figure, bar) uses green #6EDC8F instead of yellow. Colour only.

## 2026-12-17 — Commissions opens on each user's favorite rep type
Isaac: "default to the favorite that each user has selected (mine is Office Staff)". The Commissions tab's first landing uses the same star as the Sales dashboard (`getFavWorld`: Inside Sales → Office Staff, Sales Reps → Sales Reps, Technicians → Technicians). No star = the first tab as before; a tab picked this session is never overridden. Touches `app/src/dashp/module.js` (flag for the other developer).

## 2026-12-17 — Pays now poster uses the app's payroll green
Isaac: "the green for payroll can match the green we use though you made it a weird green". The Office Staff "Pays now" poster uses #15803D, the same green as the Pays now stage and the OK marks, instead of the one-off light green. Colour only.

## 2026-12-17 — Pay checks rebuilt; Pay run and Backend are tabs; only active app accounts
Isaac: "fix what you can i like these suggestions"; "put pay run and backend just as two tabs in the same row as sales reps, technicians, office staff"; "we only need to track commissions for reps that have active accounts in the app".
- Pay checks (Commissions, Office Staff, Auditing): "Passed Audit with no autopay" replaced (the flag stopped being the gate Dec 14) by Commissionable with no payment, Payment on file but not on autopay, Same service sold twice, Lock with an open balance, Term other than 12/18/24, Not Payable sales, Renewal with no earlier plan. Service fees demoted from red to amber (Dec 14: fees count in revenue and needn't be assigned to a rep) — Isaac to confirm. Flags only; no pay amount or lock rule changed. Not built (no data behind them in the app): add-on swapped after pay, value up after pay, upsell credited to the plan's rep, ticket items missing on initial vs recurring.
- Commissions bar: Technicians | Sales Reps | Office Staff | Pay run | Backend. Office Staff stays the rep summary; Pay run is the current period as an approve-and-run table; Backend is the monthly backend view.
- Only reps with an active app account are listed: FieldRoutes sellers with no app account are off the Office Staff list (flag `DASHP_OFFICE_SHOW_UNLINKED` in office.js brings them back) and off the Backend. Payroll itself is unchanged: sales with no linked rep are still never paid.

## 2026-12-17 — The Sales & audit queue's working parts move into Pay run and Backend
Isaac: "if that has things that are important how can we just incorporate that into what we have with the revhawk style". Pay run now has Ready | Held | Archived; Backend has This run | History. Held / Archived / History are flat account tables (FR ID, rep, customer, package, sold, status, reason; search; most recent 300). Each pay-run account row has the queue's own status dropdown (`statusSelect`) and each backend account row the queue's lock dropdown (`lockStatusSelect`) — admins and auditors only, manual changes flagged for audit exactly as before; a customer name opens the same commission breakdown card the queue opens. Only reps with active app accounts. Left in the old queue (still collapsed at the foot of the Office Staff tabs): logging a sale. Once reps are off the sheets and onto auto-logging, the queue can be retired.

## 2026-12-17 — Logging a sale is retired
Isaac: "get rid of logging a sale that shouldnt ever happen any longer". The New Sale button (office staff phone/desktop FAB) is gone, and the "Sales & audit queue" section no longer folds open under the Office Staff, Pay run and Backend tabs (its working parts moved into Pay run and Backend). Not removed: the auditor's own landing screen (still the queue), editing an existing sale, the claim-an-unlogged-CRM-sale flow reachable from it, and the `openNewSaleModal` code itself. Sales reach the app from FieldRoutes.

## 2026-12-17 — Backend holds locked accounts with a past-due balance
Isaac: chargebacks belong to backend payrolls only, and "we dont want to pay out to customers who have met the 4 invoices qualification but have a past due balance". In the Backend view, a locked account with crm_balance > 0 moves to a "Held · past-due balance, not paid" group and is left out of the monthly run and its totals; it stays locked and pays in the first run after the balance clears. Chargebacks are not held. App-side only: lock_status is still set by the server rule (paid-invoice count only), so the lock itself is unchanged; no stored amounts changed. Upfront pay run mockups no longer show chargebacks.

## 2026-12-17 — "Pay run" tab renamed "Upfront"
Isaac: the Commissions bar reads Office Staff | Upfront | Backend. Label change only.

## 2026-12-17 — Upfront and Backend stand on their own
Isaac: they are their own tabs, not part of Office Staff. The Office Staff "Pay checks" card no longer shows on the Backend tab (it stays on Office Staff and Upfront, where it gates the upfront run).

## 2026-12-17 — Upfront tab follows the life of an account; the "up to date on payments" rule is dropped
Isaac: the Upfront tab holds the account's whole path — Upfront (ready to pay) → Sold not started → Held → Pending backend → Chargebacks or Sales history. Once upfront is paid an account sits in Pending backend; it either pays 4 paid invoices and locks (Sales history) or does not and is charged back (Chargebacks). "Take away the up to date rule, it's literally just 4 invoices": the balance hold added earlier today in the Backend view is removed (restored to the paid-invoice test only) and so is the "Lock with an open balance" pay check. Sold not started = pending and no first service yet; Held = NSF, re-audit, not payable, or serviced and still waiting on a paid initial. Archived = cancelled, reschedule, skipped. No pay amounts or rules changed; this is a re-sort of the same sales.

## 2026-12-17 — The Upfront run is the Office Staff view
Isaac: clicking Office Staff should open the Upfront pay run (poster, tiles, Upfront | Sold not started | Held | Pending backend | Chargebacks | Sales history | Archived). The separate Upfront tab is gone; the bar reads Technicians | Sales Reps | Office Staff | Backend. Past periods and the Office-only (non-admin) view keep the rep summary table, since the run's approve/Run payroll controls are for admins.

## 2026-12-17 — Backend tab folded into Pending backend
Isaac: the commissions belong in the account tabs, so the top-level Backend tab is gone (Technicians | Sales Reps | Office Staff). The monthly backend run (tiles, rep rows, "Run backend payroll", the lock override) is now the "Pending backend" tab under Office Staff; paid locked accounts are in Sales history and chargebacks in Chargebacks. Same payout code as before (openPayrollRun / processBackendPayroll); the Backend History sub-tab is dropped because Sales history shows the same accounts.

## 2026-12-17 — Upfront account list: two-line rows grouped by check
Isaac liked mockup D's look and F's grouping. Inside an expanded rep on the Upfront tab, accounts are now grouped (Needs a fix, Below minimums, Commissionable, Renewals, One-time), each group with its count and subtotal, and each account is two lines: FR ID, customer, package and term, with add-ons, sold and serviced dates and paid invoices (x of 4) underneath, commission on the right and the status dropdown. Same sales and amounts as before; display only.

## 2026-12-17 — Tab order: Upfront, Archived, Pending backend, Chargebacks, Sales history
Isaac: the Upfront view's tabs are Upfront | Archived | Pending backend | Chargebacks | Sales history. Archived takes sold-not-started, not payable, cancelled, reschedule and skipped accounts. Held accounts (declined card, re-audit, serviced but waiting on a paid initial) stay on the Upfront tab as a "Held · needs audit" group under the rep table, with the status dropdown for manual audit.

## 2026-12-17 — Upfront cards follow the tabs; view tabs fill the row
Isaac: the two cards on the right were sitting at $0, and the Upfront/Archived/... tab bar left blank space. The cards on the current period are now Held · needs audit (count), Pays now, Waiting on the lock, Next backend run and Chargebacks (the stale "waiting on Passed Audit" card is gone). The tab bar stretches each tab across the row. Display only; no amounts or rules changed. Past periods keep their old cards.

## 2026-12-17 — Held accounts live inside each rep
Isaac: no separate Held table. Each rep's expanded row on the Upfront tab now ends with a "Held · needs audit" group (declined card, re-audit, serviced but waiting on a paid initial) with the reason and the status dropdown. Reps that only have held accounts still get a row. Display only.

## 2026-12-17 — Pay checks card removed from Office Staff
Isaac: with held accounts inside each rep, the "Pay checks · Office Staff" card is not needed on the tab; the audit tasks stay in Reporting > Auditing (the full task list there already includes every pay check). Auditors' own landing screen still shows the card. No checks were removed.

## 2026-12-17 — "Waiting on the lock" card renamed "Pending backend"
Isaac: matches the tab. Label only.

## 2026-12-17 — Past pay periods use the same run layout
Isaac: only the current period looked right; switching dates showed the old table. Any single pay period now opens the same view (rep rows that expand to grouped accounts, the same tabs). For a past period the Approve / Run payroll controls are replaced by "Paid in this run" and a Paid chip, and the held group is not shown (held accounts are open items, not part of a paid run). "Full year" still shows the rep summary table. Display only.

## 2026-12-17 — Archived, Pending backend, Chargebacks and Sales history follow the Upfront pattern
Isaac: the other tabs use the same layout as Upfront. Each is now rep rows that expand to grouped two-line accounts. Archived is grouped by why (sold not started, not payable, cancelled, parked for reschedule) with the status dropdown to move one back. Pending backend keeps its monthly run header, cards and Run backend payroll button, and its accounts are grouped by how they are looking: locked in this run, chargebacks in this run, locked and waiting for next run, one invoice from locking, open balance (watch), building. Chargebacks are grouped To take back / Taken back with the estimated upfront. Sales history is grouped by the month the backend was paid, status Locked. Display only: no rule, amount or payout code changed.

## 2026-12-17 — Phone Leaderboard header; Sales Reps team/My pace day boxes
- Phone Leaderboard: top row = title + All teams + stat dropdown; bottom row = Search rep + Pick (CSS only, `.lb-pick` class added).
- Sales Reps "My pace" / team pace card now uses the Office Staff layout (`office: isOffice || dept === 'd2d'`), so its day boxes, week total box and $K formatting match the Office Staff pacer. Technicians unchanged.

## 2026-12-17 — Pull-to-refresh no longer double-redraws
- The pull gesture called `mountApp()` after `refreshIndicatorsFromCloud`, which already schedules its own remount when new data lands, so every pull redrew twice (Trends flash, then back to Indicators). Now: no explicit redraw unless a rep's sales refresh ran with no new indicators data; scroll position is restored after the redraw.

## 2026-12-17 — Sales Mix total bars squared off
- The count bars in Sales Mix (track and fill) are square-cornered again (per Isaac), reversing the Dec 11 rounding.

## 2026-12-17 — One card-header style (the Revenue Pacer's, bigger and bolder)
- New `.card-h` (13px, weight 800, uppercase, tracked) replaces `text-base font-bold` on Indicators-page card titles (Indicators, Leaderboard, Records, Sales Mix, Trends…) and the Revenue Pacer title (was 10px bold); RIDDMAS "day by day" headers use the same look instead of the display font.

## 2026-12-17 — Phone tab dropdown: Market last, Wallet just above it
- `HOME_TAB_ORDER` now ends `…, calendar, wallet, __market`.
- (later, same day) `.card-h` now forces the Revenue Pacer's Archivo caps with !important: the global `h1,h2,h3` Anton rule was winning, so Indicators/Leaderboard titles still looked different from the pacer.

## 2026-12-17 — Records default (Office Staff)
- Records opens on New Revenue for Office Staff (was Total Revenue). Sales Reps / Technicians still open on Total Revenue; a choice made in the dropdown is kept.
- (later, same day) Sales Mix Total row bar squared off too (it was still `rounded-full`).
- (later, same day) `card-h` also applied to the Sales Mix, Trends and Metric Trends titles, which carried extra classes and were missed the first time.

## 2026-12-17 — Cards no longer swap places after a render (Trends / Indicators table / Leaderboard)
- Cause (reproduced live): the lazy cards draw as a "Loading…" placeholder that the page arranger (shell/arrange.js) cannot name, so the saved card order was only applied to the finished card ~600ms later: Trends drew above the Indicators table, then jumped below the Leaderboard on every re-render (date change, background refresh, pull to refresh).
- Fix: a placeholder now carries the arranger's name for its card once that card has been built once, and a finished lazy card asks for an arrange pass straight away instead of waiting for the 600ms timer. The very first load of a session can still move once; every later render keeps order.

## 2026-12-17 — Attrition freeze points (Sales Reps only), as a separate "Locked Attrition" tile
- Per Isaac: two freeze points a year. Aug 31 of year Y freezes sales sold Jan 1–Aug 31 of Y (provisional). Jan 31 of Y+1 freezes all of year Y's sales (official, replaces the August freeze). A sale sold after Aug 31 has no frozen number until Jan 31.
- Rule: once a sale's freeze point has passed, a cancel dated after it no longer counts against that sale (it still counts as serviced).
- Scope (Isaac, same day): freeze is for Sales Rep types only. Office Staff keep plain YTD attrition, and Sales Reps KEEP the live YTD Attrition % too. So `_attrRevParts` (the live definition behind the leaderboard, Indicators table, Sales Mix and the YTD tile) is unchanged; the frozen read is `_attrRevPartsFrozen` (`attrFreezeDate`), shown only as a "Locked Attrition" tile beside Attrition on the Sales Reps player/landing cards.
- Known limit: the dollar value is the subscription's value today. An upgrade/downgrade after the freeze is not rolled back; that needs a stored snapshot (a Supabase table, code-owner review). Not built.
- Not changed: the D2D Pay attrition adjustment (own Jan 31 lock, `pay/commission-engine.js`), and Reporting → Retention attrition.
- Acquisition-cost context from Isaac (not built): Sales Rep accounts are paid only after they lock on Jan 31 of the following year. Inside Sales always carries the marketing spend up front, but wages are paid only when accounts lock at 4 months.

## 2026-12-17 — Player card revenue tile: arrows instead of the button row
- The player card's revenue tile (New / Total / Renewal / Peak for Office Staff, Revenue / Peak for everyone else) now steps through those numbers with ‹ n/N › arrows; the tile's label already names the one on show. Same numbers, same rules; the wide button row that squeezed the figure is gone.

## 2026-12-17 — "Why accounts cancelled" on the rep player card (mockup option A)
- New block under the stat tiles on the player card: the rep's attrition split by cancellation reason, ranked, dollars and share of what was lost (top 6 + "Other reasons"). Same accounts and dollars as the live Attrition tile (`_attrRevParts`), the card's date scope applies, hidden when the rep has no cancels. Reasons are grouped by the existing `_normCancelReason`.
- Not built, awaiting Isaac: "Controllable" tags (which reasons are the rep's to fix), a Locked/frozen toggle, and whether the leaderboard row drill shows it (it does, since that opens this same card).
- (later) The block sits directly under Power Hour on the player card, not under the stat tiles (per Isaac).
- (later) No "Other reasons" bucket: the top six show, and a "N more reasons ›" button opens the rest in place (Show fewer closes it).
- Player card header: the Sales | Retention switch, the date-range menu and the date chip are all 28px tall with the same corner radius (per Isaac).

## 2026-12-17 — Rep player card: "Where you sit" benchmark under each cancel reason (Isaac, mockup option E)
- Under each reason bar on the Why accounts cancelled block: a dot strip showing the rep (dot) against the other reps of the SAME rep type (the page's department; hidden on the All view and on team/aggregate cards), the middle half of reps (shaded) and the type's average (black line), plus "worse than N% of reps" / "better than N% of reps".
- Compared number is a rate: dollars lost to that reason / the rep's serviced dollars, same live attrition definition and the card's date range. Average is pooled (sum lost / sum serviced), not an average of rates.
- Defaults (adjustable): peer must be active and have at least $10,000 serviced in the range; at least 5 peers or the strips are hidden; reps never see another rep's name or figures.
- Code: `cancelPeerStats` / `cancelPeerPos` in `app/src/sales/dashboard-and-rep-data.js`. No new data, no schema change.

## 2026-12-17 — Peak revenue = as signed + service fee only (rep's own later changes no longer count)
- Isaac: "Peak revenue should be the revenue immediately after contracts are signed with sales reps. Things happen to accounts after the fact so we are trying to just take all the variables out. Then the only thing is to also attribute service fee revenue too."
- Supersedes the Nov 23 rule that also kept the selling rep's own later changes. `computePeaks` now undoes every later change (office, tech and the rep's own), except a recurring-charge change of exactly +$4.87, which stays. Rep-ID matching (`sameRep`) is no longer used by the rule.
- Needs: server redeploy (code-owner path `server/`), then the `peak-values` job to run (daily 9:40 UTC) before the file changes. App text changed to match; the Pay > Accounts "Peak revenue" tile (pay-accounts.js) is a separate definition and was not touched.

## 2026-12-17 — Player card stat tiles: Revenue first on desktop too
- Isaac: swap Total Revenue and Subscriptions so revenue shows first. Phones already led with revenue; the desktop grid now does the same (revenue, then the rest in their usual order).

## 2026-12-17 — Cancel-reason benchmark: peers must have sold more than $20,000 (replaces the $10,000 serviced floor)
- Isaac: only compare against reps who have sold more than $20k of revenue, so reps who barely sell don't skew the average and the middle half. The floor is now revenue sold (contract value of the sales dated inside the card's range), same range as the rest of the card, instead of serviced dollars. A peer also still needs some serviced dollars (the rate divides by them). Still same rep type only, active reps only, at least 5 peers or the strips are hidden. `CXL_PEER_FLOOR` in `cancelPeerStats`.

## 2026-12-17 — Player card: Sales Mix and Sales tables on the same cream as the other blocks
- Isaac: match the shade of the other tables on the rep player card. The stat tiles, Trends, and Why accounts cancelled sit on `--card-2` (cream); the Sales Mix and Sales tables sat on `--card` (white). New `.pc-tint` class (app.css) re-points `--card` / `--card-2` inside those two blocks (light and dark), so the table, its sticky columns and Show more bar follow with no per-element edits. Player card only; the Indicators page is unchanged.

## 2026-12-17 — Cancel-reason benchmark: no silent disappearing
- Isaac didn't see the benchmark on Drew Sauer's card. Two ways it could vanish: the card was opened from a page whose department is "All" (the old code needed one department), or fewer than 5 peers cleared the $20k floor. Now the rep type comes from the page's department, or on All / anywhere else from the CRM seller type on the rep's own sales (Office Staff / Technician / Sales Rep) and peers are filtered to that type. When too few peers qualify, a one-line note says how many do ("needs 5 … · N so far") instead of showing nothing.

## 2026-12-17 — Cancel-reason benchmark hover box (Isaac, mockup option B)
- The strip's hover (and tap, on phones) box now reads: verdict heading ("Worse than 62% of Office Staff reps" / "Better than …"), then You, Average rep, Most reps (middle half) range, and a line saying the numbers are the share of serviced dollars lost to the reason. It uses the app's shared `attachExplainer` tooltip instead of the plain browser title.

## 2026-12-17 — Competitions: Sales Reps / Office Staff / Technicians tabs match the top tab font
- Isaac: the rep-type tabs under Competitions were Archivo bold while the tabs above (Dashboard, Competitions, Commissions…) are Plex Mono. They now share the Sales / Reporting sub-tab rule (`.sales-subtabs`, `.rpt-subtabs`): Plex Mono, regular weight, .1em letter spacing (`[data-comp-tabs] button` in app.css).

## 2026-12-17 — Commissions: the Competitions look for the tab row
- Isaac: Commissions should follow the Competitions tab format, with no box around the Technicians / Sales Reps / Office Staff tabs and no box around that row. The tabs are now plain Plex Mono text with the open one underlined (`dashpTabs(..., line)` in `app/src/dashp/ui.js`, same style as the Competitions rep-type tabs), and the row of tabs + Year + Period sits on a single line rule instead of inside a card. The Year / Period / Version selects keep their own outline. The red add-on warning above is unchanged. Touches `app/src/dashp/` (Isaac asked for Commissions changes directly; flag for the other developer working on technicians / sales-rep pay).

## 2026-12-17 — Scorecards: no black bar above the controls row
- Isaac: get rid of the top bar above the tabs; follow the same template as the other tabs. The black bar was the `.card` top border on the strip holding the department, Meetings | Scores and month pickers. The strip (Meetings board, Scores board, and the empty-roster state) is now a plain row on a thin line, like Competitions and Commissions. Pickers unchanged.

## 2026-12-17 — Annual review: pulls in every rep goal set at the year's monthly reviews
- Isaac: pull all of the goals set for the Rep Goals column on the Scorecards table into the annual performance review. A new read-only block, "Rep goals set this year", sits above the Attended by / Strengths / Areas to grow box in the annual review modal (`openAnnualReviewModal`). It lists, oldest first, the "Rep Goals" text saved on each of that rep's monthly review meetings (kind `review`) dated in the review's year, with the meeting date. Same source as the Rep goals column (the review's Overview-step box, parsed with the same labels); nothing is copied or stored, so editing a goal on its review updates the annual view. Months with no goal are left out; none at all shows a one-line note.

## 2026-12-17 — Annual review: "Goals for next year" is a checklist, shown on the monthly review cards
- Isaac: turn the Goals for next year box into a checkbox list where the lead sets goals, and carry it into the month-over-month review cards so they show there too.
- Annual review: each goal is a row with a checkbox, an editable line, and a remove ×; "+ Add goal" adds one. Saved in the same notes field and heading as before, one goal per line (`[ ] goal` / `[x] goal`; a plain line saved before this change reads as a goal not yet done), so no table change and older reviews open fine.
- Monthly review (Overview step): a new block "{year} goals · from the annual review" above Rep Goals lists the goals set at the previous year's annual review, with "N of M done". Leads tick a box there and it saves straight back onto the annual review, so both places always agree; reps who can't edit see it read-only. No annual review or no goals for the year shows nothing. The Rep goals column on the Scorecards table and the monthly Rep Goals box are unchanged.
- Replaces nothing from the earlier "Rep goals set this year" block (read-only monthly goals) on the annual review; both stay.

## 2026-12-17 — Call Audits card: the section pills become a thin timeline bar once calls are logged
- Isaac (mockup option A): one thin bar, a segment per call section in call order, equal widths, coloured by the section's average (90+ green, under 75 red, otherwise grey; same cut-offs the pills used; no score = empty). Hover a segment for its name, weight and score; "Start of call" / "End of call" and a one-line legend sit under it. Before any call is logged the old pills stay so the weights still show. Accuracy rows and the Jan 2027 merged accuracy pills are unchanged. `scorecards.js`, the review's Call Audits step.

## 2026-12-17 — Call Audits bar uses the app's score colours
- Isaac: use the proper colours for the bar. Segments now take `scorecardBand(score).color`, the same colours as the Score column and the scorecard (Dec 11 rule: 100 platinum, 90+ green, 80–89 yellow, 70–79 orange, under 70 red), and the legend lists those five. This replaces my own 90 / 75 cut-offs and grey.

## 2026-12-17 — View-as eye: the app's line icon instead of the colour emoji
- Isaac: keep just the eye icon, but use the mono line version. The Users page's View-as button (next to + User) and the "Viewing as …" pill at the top now draw the same thin outline eye as the app's other icons (`svg(...)`, `currentColor`), so it follows the theme. Same size, position, hover text and click behaviour.

## 2026-12-17 — Users: "match — confirm to link" opens a confirm box
- Isaac: the orange "↔ match — confirm to link" under a name on the Users table should be a clickable link that opens a pop-up with the details and a confirm. It is now a link; clicking opens "Link to FieldRoutes?" (`openFieldRoutesLinkConfirm`): the app user and the matched FieldRoutes employee side by side (name, email, phone, user name, ID, type, ticks where they agree), how it matched (same email / same name), what confirming does (saves the FieldRoutes ID; an App Only user also becomes Sales Rep - Rep, as `applyFieldRoutesLink` already does), and a warning if that ID is already on another account. Confirm calls the existing `applyFieldRoutesLink`; Cancel or Esc changes nothing. No new write path.

- Same day (Isaac): the "↔ FieldRoutes links to review" box that sat at the bottom of the Users tab now sits at the top. Its per-person button is "Review" and opens the same compare-and-confirm pop-up as the link under a name (it used to link straight away); "Link all" is unchanged. The pop-up also shows the FieldRoutes office.


## 2026-12-17 — Manage Teams tier filter: Rookie / Vet / N/A / Unassigned
Untagged and Unconfirmed merged into one **Unassigned** bucket = no tier at all, or only a guessed tier nobody confirmed. Rookie/Vet now count confirmed tiers only, N/A stays manual, so the counts add up to All. Old saved filter values `auto`/`untagged` map to Unassigned. UI only; no tier data changed.


## 2026-12-17 — Commissions: Year / Period selects on the right
In `app/src/dashp/module.js` the note spacer now sits before the Year and Period/Quarter/Version selects, so they sit at the right end of the row beside Refresh. Layout only.


## 2026-12-17 — Pay run table columns
Upfront table in `app/src/dashp/office.js` now reads: Pending accounts (was Held), Pending revenue (revenue on those held accounts, via the same payroll stub), Eligible accounts (was Accounts), Eligible revenue (the stub revenue), Below minimums pay, Sales pay (was Pays now, same figure), Pending backend (was Building backend), Eligible backend (locked accounts the next backend run pays, same `backendFigures` figure as the Backend tab). Past periods say Paid instead of Eligible. Display only; no pay figure changed.


## 2026-12-17 — Pay run: Eligible backend dropped, Pending backend redefined
Eligible backend column removed. Pending backend (Upfront table, `office.js`) is now the backend (`getBackendAmount`) of the accounts in this payroll run — what moves to the Pending backend tab once payroll runs, assuming every account becomes commissionable. Previously it showed backend on accounts already waiting on the lock. Display only.


## 2026-12-17 — Pending backend tab: tick reps, one combined payroll run
Pending backend tab (`dashpOfficeBackend`) gets a tick per rep + Approve all, like Upfront. Run backend payroll now runs only the ticked reps. Combining: ticks on both tabs persist (`S.prAppr`, `S.bkAppr`); whichever Run button is pressed sends the ticked upfront accounts and the ticked backend accounts through the existing `openPayrollRun(rows, { backend, includeBackend })` review screen together. Only-upfront ticked still uses `processPayroll` directly. No rate, rule or amount changed.


## 2026-12-17 — Commissions: no boxes on the selects, 'Pay period'
`dashpSelect` gets an optional `plain` flag (no border or fill); only the Commissions top row in `dashp/module.js` passes it (Year, Pay period, Quarter, Version). 'Period' is labelled 'Pay period'. `ticketdata` callers are untouched.


## 2026-12-17 — Pay poster green is the brand sage
The 'Pays now' / 'Paid' poster in `dashp/office.js` used a stock green (#15803D); it now uses brand sage #5F6C5B (pill, big figure, bar and stage colour). Colour only.


## 2026-12-17 — Pay run: Below minimums pay column dropped
Upfront table order is now Pending accounts, Eligible accounts, Pending revenue, Eligible revenue, Sales pay, Pending backend. Display only; below-minimum accounts are still paid inside Sales pay as before.


## 2026-12-17 — Pay run: account rows are one line each (option B)
Expanded rep in the Upfront table (`dashp/office.js`): each account is one row with a thin line between columns — Cust ID, Package, Contract, Source, Initial, Monthly, ACV, Sold, Service, Status (existing status dropdown). Cust ID opens the commission breakdown; per-account pay no longer shown on the row (group subtotals remain). Customer names dropped (IDs only). Held accounts use the same row. Display only.


## 2026-12-17 — Pay run: no 'Open full pay stub' link
Removed the link at the bottom of an expanded rep in the Upfront table (`dashp/office.js`); the expanded rep shows every account. The pay-stub view itself is untouched.


## 2026-12-17 — Commissions: selects keep the app-wide boxed look
The no-box select (`plain`) could not work: app.css forces a border on every select (`input, select, textarea { border: ... !important }`) and a chevron padding. The `plain` option is removed again; Year / Pay period / Quarter / Version use the normal boxed select like the rest of the app. 'Pay period' label stays.

Run payroll, Approve all / Clear approvals, and Run backend payroll buttons in `dashp/office.js` are square-cornered (radius 0).


## 2026-12-17 — Pay run: Amount column on each account row
One-line account rows (`dashp/office.js`) get an Amount column — the account's commission pay from the run (`l.amount`, the same figure the group subtotals add up). Held accounts show a dash (they are not in the run). Display only.


## 2026-12-17 — Pay run: every tab uses the one-line account table
Archived, Chargebacks, Sales history and Pending backend (`dashp/office.js`) now show their accounts with the same one-line, column-divided rows as Upfront (shared `dashpOfficeOneLine` / `dashpOfficeOneLineHead`): Cust ID, Package, Contract, Source, Initial, Monthly, ACV, Sold, Service, Amount, Status. The old note under each account (reason, paid-invoice count) is now the row's hover text. Amount is blank where a tab has none (Archived). Display only.


## 2026-12-17 — Pay run: pending accounts on Upfront; cancelled initials are cancelled
(1) An unpaid sale whose FieldRoutes initial status is cancelled (e.g. acct 186996) is shown as **Cancelled** on the Archived tab (group Cancelled, status chip 'Initial cancelled') instead of 'Sold not started'. Display only: the stored `audit_status` is still 'pending' — if the sync should set it to cancelled itself, that is a business-logic change for Isaac to approve.
(2) Upfront now lists sold-not-started accounts waiting on their first service ('Pending · waiting on initial service', FieldRoutes IDs) under each rep, above Held. The Pending accounts column = waiting + held; Pending revenue = sum of their contract revenue (`revenue_amount`). Archived still lists them too.


## 2026-12-17 — Pay run: NSF/re-audit with a cancelled initial is cancelled
`dashpOfficeCancelledBeforeService`: an unpaid sale whose FieldRoutes initial is cancelled and has no service yet is treated as Cancelled on the Pay run tabs even when its stored status is NSF or re-audit (acct 185996). It leaves Held and shows under Archived > Cancelled. Display only; stored `audit_status` is unchanged — changing it in the sync is a business-logic call for Isaac.


## 2026-12-17 — NSF means an overdue invoice (display now, sync rule needs approval)
Acct 186109 was NSF but had no overdue invoice: RevHawk shows one declined card attempt on Dec 11 followed by a reversal of the same amount the same day, and no open ticket balance. The sync's auto-NSF (`netlify/functions/revhawk-sync-background.js`, mirrored in `server/services/sync/functions/stageRules.js` `paidSinceDecision`) fires on ANY declined payment since the sale with no successful payment — it ignores reversals and invoices.
**Done (display only, `dashp/office.js`):** an auto-NSF sale with no `crm_balance` and no `crm_days_past_due` now shows as pending (Upfront 'waiting on initial service' / Archived 'Sold not started', chip 'Pending · no overdue invoice'). Hand-set NSFs are untouched; stored `audit_status` is unchanged.
**Proposed, NOT done (needs Isaac's approval, code-owner paths):** make the sync's NSF test look at invoices — NSF only when a ticket is past due with balance > 0 — and ignore declined attempts that have a matching reversal; then un-NSF existing auto-NSFs that fail the new test.

**Update (Isaac approved: 'yes thats the rule'):** the sync rule is now changed in both copies — `netlify/functions/revhawk-sync-background.js` and `server/services/sync/functions/stageRules.js` (+ `jobs/staging.js` select adds `crm_days_past_due, crm_balance`). A sale goes NSF only when a non-reversed declined payment exists, nothing was paid since, AND the customer's `crm_days_past_due > 0` or `crm_balance > 0`. A declined attempt with an equal opposite-sign payment is ignored. An existing **auto** NSF (note 'Auto: NSF') with a known zero balance and zero days past due flips back to Pending on the next sync ('Auto: no overdue invoice — back to Pending'); hand-set NSFs are never touched. Tests added in `server/test/stage-rules.test.js`. Takes effect after the sync deploys (Netlify + server redeploy). The Pay run display override stays as a safety net until then. Review: code-owner paths `netlify/`, `server/`.


## 2026-12-17 — Sales load reads every page (Pending backend count looked too low)
The Pending backend tab showed 235 accounts where the import plan has ~745 sold on/after Oct 12 (515 building + 230 locked) and chargebacks showed 14 vs 21. Cause found in the loader: `core/data-loaders.js` read `sales` with one `select('*').order(sold_date desc)` request, which returns at most the API row cap (1,000 by default). The Pending Backend import took the table past that, so the app held only the newest ~1,000 rows and everything older vanished from Pending backend, Chargebacks, Sales history and the pay screens. `_fetchAllSalesRows()` now reads 1,000-row pages in a stable order until a short page comes back, at both load sites. Not verified against the live database from here (cannot reach it) — Isaac to confirm the tab counts after loading.
Separate, by design: the Pay run screens only show sales sold on/after `SALES_FEED_START` (2026-10-12), so the ~1,565 imported accounts sold before that (999 locked, 448 pending, 118 chargebacks) are in the database but not on these tabs. If they should be, that window is a decision for Isaac.


## 2026-12-17 — Pay run: totals poster and tiles are admin-only
`dashpOfficeShowTotals()` (`dashp/office.js`): the Pays now poster + stage tiles (Office Staff) and the Backend tab's four tiles show only to admin roles (`isAdminRole`). Auditors and other roles see just the tables. Display only; the data they can load is unchanged.


## 2026-12-17 — Pay run cards: Eligible upfront, Pending upfront, Pending backend, Eligible backend, Chargebacks
Current-period cards in `dashp/office.js`: 'Held · needs audit' (a count) becomes **Pending upfront** (estimated commission on accounts waiting on first service or held for audit = figures' `pending` + `held` estimates; the sub line counts those accounts from the same lists the table uses). 'Pays now' → **Eligible upfront**, 'Next backend run' → **Eligible backend**; Pending backend and Chargebacks unchanged. The dollar figure and the account count come from the two existing computations, so they can differ slightly at the edges.

## 2026-12-17 — Outside audit fixes (Pay run)
- **Pre-window accounts on backend tabs (per Isaac: "they should show cause those accounts are still pending a backend lock").** `dashpOfficeInFeed(s)` = sold on/after `SALES_FEED_START` OR already paid upfront with the backend not run. Used by the Pay run buckets, Pending backend and decided-backend lists, and the per-rep Pending backend figure. Unpaid sales before the window stay out; paid-this-period and upfront figures are unchanged.
- **Double-pay guard (audit finding 1, per Isaac: "go ahead and fix your findings").** `confirmPayrollRun` re-reads the live `sales` rows and refuses the whole run if any account is already stamped; the stamp updates now carry `payroll_processed_at is null` / `backend_payroll_processed_at is null` and warn if fewer rows matched. A failed `pay_runs` snapshot now raises an error toast and an activity-log entry. No commission amount or rule changed.
- Still open (needs Isaac's approval): moving stamp + snapshot into one database function; sync writing cancelled/NSF to stored status; unique key on pay_runs.

## 2026-12-17 — Atomic payroll run (audit finding 1, per Isaac: "go ahead")
- New `db/migrations/20261217_confirm_payroll_run.sql`: `public.confirm_payroll_run(...)` (admin-only, security definer) stamps upfront/backend/one-time/skipped sales and writes every rep's `pay_runs` snapshot in ONE transaction; it raises (so nothing is written) if any account was already paid.
- `confirmPayrollRun` calls it first; if the function is not installed yet it falls back to the step-by-step path (which keeps the live re-check and guarded stamps from the earlier commit). Any other error aborts with nothing written.
- No unique key on `pay_runs(rep, period, kind)`: a rep can legitimately have more than one run in a period, so double-pay is prevented by the guarded stamp inside the function instead. Corrects the audit doc's earlier suggestion.
- No commission amount or rule changed. Isaac pastes the SQL into Supabase.

## 2026-12-17 — Why accounts cancelled: percents, not dollars (per Isaac)
- Each reason row now leads with the rep's RATE (cancelled dollars for that reason / serviced dollars, one decimal) with the dollar amount second; the share-of-cancellations percent moves to the hover title.
- The benchmark's "Average rep" is now the mean of the peer reps' rates instead of pooled dollars (a big rep no longer weights it). "Worse/better than X% of reps" was already a percentile of rates and is unchanged. Display only; no stored value or commission touched.

## 2026-12-17 — Call audit bar shows before any call is logged (per Isaac)
- Monthly review, Call Audits: the section pills (Introduction 5%, Investigation 20%, …) are gone; with no scored calls the same thin segmented bar shows empty grey, and each segment's hover gives its name and weight. Display only.

## 2026-12-17 — Call Audits: accuracy is 20% of each audit, N/A = the call alone (per Isaac)
- Rule (Isaac): from the Indicators months (December 2026's scorecard on, Inside Sales) each call audit is 80% call score + 20% accuracy; if there is no account to check, accuracy is N/A and the call score is the whole audit ("the call audit 80% just becomes 100% of that call's score"). N/A is NOT a free 100.
- `SCORECARD_AUDIT_CALL_SHARE` 0.6 → 0.8 (the 60/40 was my assumption). New `scorecardAuditRowScore(a)`; `callAuditRollup` returns `blend` = the average of the audits' own scores, which is what the Call Audits metric uses in those months. Earlier months are unchanged (call average only).
- Accuracy-only rows (an accuracy grade with no call) are not audits on their own and are left out of the blend (still counted in the "with the account checked" figure).
- Review screen: the audit rows show each audit's own score; the separate accuracy list and "accounts checked" counter are gone; in the audit sheet the tick box now reads "Grade the account too (accuracy, 20% of this audit) — no account? leave it unticked, N/A". Stored grades and past months are untouched.

## 2026-12-17 — Why accounts cancelled: the $20k peer floor is NEW revenue (per Isaac)
- The floor that decides which reps the benchmark compares against (`CXL_PEER_FLOOR`, $20,000 sold in the range) counted every sale's contract value, renewals included, so a Loyalty-style rep qualified on renewals. It now counts non-renewal revenue only (`_indicatorIsRenewal`), the same split the New revenue tile uses. The "N other reps" figure will drop accordingly; the footer now says "of new revenue". Display only.

## 2026-12-17 — Why accounts cancelled: the peer floor counts everything (per Isaac: "just count everything")
- Replaces the new-revenue floor from earlier today. A rep is a peer when their SERVICED revenue in the range is over $20,000 — the same dollars the attrition rate divides by (renewals included; one-time services and 3-day cancellations are already out of it). Footer text now says "of serviced revenue". Display only.
- Open: the Office Staff pool is not split into Inside Sales and Loyalty; renewals rarely cancel, so Loyalty reps may lower the average for Inside Sales reps. Not changed.

## 2026-12-17 — Player card: dark banner header (option C) and no emoji on the calendar toggle (per Isaac)
- Header is now a charcoal banner: photo, name + tier chip, Selling days and Last sale (both in the card's date window), and the close button. Sales | Retention and the date controls sit on their own bar underneath, on desktop and phone (the phone no longer moves the date picker into the name row). Team, office and rank are not shown: team/office were removed from here on purpose earlier, and rank has no agreed definition yet.
- Calendar / Time of day switch: the calendar and clock emoji are gone, text only. Display only.

## 2026-12-17 — Player card: "Last year" date option (per Isaac)
- Added `last_year` to the card's date dropdown: January 1 to December 31 of the previous calendar year, relative to the data's latest day. Display only.

## 2026-12-17 — Loading screen: shimmer (per Isaac: "do the shimmer")
- The boot splash in `app/public/index.html` and the in-app loading screen (`mountLoading` in `app/src/core/lifecycle.js`) now show the RIDDMADE wordmark faint with a light band sweeping across it, centered, instead of the wordmark plus spinner. Pure CSS (`#splash-css` in index.html), follows the light/dark theme, slows to 5s under reduced-motion. The 12-second watchdog (Retry / Sign out) is unchanged.

## 2026-12-17 — Why accounts cancelled hover: last line dropped (per Isaac)
- The hover box on a reason's strip shows only You / Average rep / Most reps (middle half); the "Percent of serviced dollars lost…" line is gone. Display only.

## 2026-12-17 — Player card header: option B (tabs on the bottom edge)
Per Isaac, replaces the dark charcoal band. Light header: photo, name + tier chip, one muted mono line (selling days · last sale). Sales | Retention are underlined tabs on the header's bottom border (orange underline when active); date scope dropdown + range chip top right on desktop, on the tab row on phones; Retention "as of" date sits on the tab row. Team/office/rank still not shown. Display only, no calculation changes.

## 2026-12-17 — Competition wording editable in Settings
Per Isaac ("maybe we have a spot in settings where we type out the descriptions"). Settings → Competitions → Office Staff: each competition row and the annual prizes get "Edit wording" (description, rules one per line per department, prizes as `Label | Prize`; annual: headline and prize line). Stored in `state._compExtras.comp_text` (synced) and laid over the built-in wording by `compTextApply()`, called by every competition page and the Settings table; Reset restores built-in text. RIDDTOPIA/RIDDMAS rules and prizes stay generated from their own editors (description only is typed). Finalized competitions still use their locked snapshot. Wording only: the Golden Phone / Loyalty Royalty scoring minimums, "up to $X a rep" and pool totals are not changed by typed text. The $300 annual strings on the cards now read from the annual prize line instead of being typed in four places.

## 2026-12-17 — Pending backend tab: add-ons shown apart from recurring accounts
Per Isaac ("break out on the pending backends the difference between add ons and recurring ... with add ons we are just making sure they stay active. With recurring accounts, we have a backend amount to payout"). `app/src/dashp/office.js` `dashpOfficeBackend`: a standalone add-on (sale_kind 'upsell' with an add_on_id) is shown in its own "Add-ons · stay active" group per rep with a Still on / Dropped state, no backend amount; recurring accounts keep the backend groups and amounts; the tiles, per-rep counts and "in this run" counts are recurring only (add-on count noted beside). Display only: the add-on rows stay in the lists the run stamps from, and getBackendAmount is unchanged (base plan only, $0 for add-ons). Flag for the dashp developer in the PR.

## 2026-12-17 — One-time services: the whole contract value is the initial, recurring is 0
Per Isaac (customer 130036, sub 199115, a one-time service: FieldRoutes shows Initial $203.87 with the $4.87 service fee on the INITIAL ticket, nothing recurring; the app showed Initial $199 + Recurring $0.44). Cause: the sync back-calculates Monthly as (contract value − initial) ÷ 11, which spreads the fee over 11 months when there is no recurring charge. Fix in `netlify/functions/revhawk-sync-background.js` (both the auto-add and the unlogged-sales paths) and `netlify/functions/fieldroutes-live-sync-background.js` (new rows and the 15-minute true-up): when the subscription has no recurring charge and a contract value, Initial = contract value and Monthly = 0. Subscriptions with a recurring charge are unchanged. Revenue (contract value) is unchanged, so commissionable revenue does not move; only the initial / monthly split. The true-up will correct existing unpaid and paid rows' initial/monthly display figures as it cycles; no commission is recalculated by this change. Netlify function paths need Isaac's review and a deploy.

## 2026-12-17 — Audit column on the Office Staff Pay run tabs
Per Isaac. `app/src/dashp/office.js`: a new "Audit" column on the one-line account rows (Upfront and the other Pay run tabs, via `dashpOfficeOneLine`): Passed audit / Failed audit / No audit (no flag on the FieldRoutes customer card yet), read from `crm_audit`. Add-ons, renewals and Sentricon accounts show a dash, using the same exemption the Passed Audit pay tier uses (`passedAuditExempt`). Display only; no pay or status logic changed. Flag for the dashp developer in the PR.

## 2026-12-17 — Upfront rep table: Pending backend column, "Backend addition" rename
Per Isaac. `app/src/dashp/office.js` rep summary table on the Upfront tab: a new "Pending backend" column to the left of Sales pay (the backend the rep's already-paid accounts are building toward lock, the same figure as the Pending backend tab), and the old "Pending backend" column (what this run's ready accounts would add) is renamed "Backend addition". Labels and one extra figure only; no calculation changed. Flag for the dashp developer in the PR.

## 2026-12-17 — Upfront rep table: the new column is "Pending pay", not "Pending backend"
Per Isaac ("pending backend should be pending pay. This is the amount they are accumulating on accounts that aren't payable this pay period but are still waiting to be cleared for upfront commission"). The column added left of Sales pay now shows the estimated upfront commission on the rep's pending accounts (the same estimate as the rep's pending figure, `est(pending, period)`), labelled "Pending pay". "Backend addition" is unchanged. Label and which existing figure it reads only.

## 2026-12-17 — Upfront rep table: Pending | Eligible, and Status waits on manual audits (dashp, flag for the other developer)
Per Isaac: columns are now Pending accounts, Pending revenue, Pending pay, a vertical line, then Eligible accounts, Eligible revenue, Sales pay, Backend pay ("Backend addition" renamed). A rep whose Held (needs audit) accounts are not all changed shows "Needs audit · N" instead of "Ready"; a ticked rep still shows Approved, and the tick/Run payroll are not blocked (no amount or payroll rule changed). Display only, in `app/src/dashp/office.js` (`dashpOfficePayRun`).
Finding, not changed: a hand-set status is stamped `status_set_by = 'manual'`, but only the pricing-floors job honours it; the RevHawk sync does not read it. Cases where the sync can still override a manual pick: a manual NSF flips back to Pending once the invoice is paid; a manual Commissionable / Below Minimums is taken back to Cancelled if FieldRoutes shows the initial cancelled before service and before payroll. Needs Isaac's decision before the sync is touched.

## 2026-12-17 — Upfront rep table: divider centered between Pending pay and Eligible accounts
Per Isaac. The vertical line sat tight against the right-aligned Pending pay figures; that column now has 36px of right padding so the line sits mid-way to the Eligible columns. Layout only (`dashpOfficePayRun`, dashp).

## 2026-12-17 — Market tab falls back to this tab when the new tab is blocked
Per Isaac: Drew Sauer's Market tab did nothing. Market is a link out to whyridd.com/market (a sign-in page, "reps get a login on their first day"). The tab used `window.open(..., 'noopener')`, which returns nothing whether it worked or was blocked, so a blocked new tab (popup blocker, installed phone app) looked like a dead button. New `openMarket()` tries a new tab and, if it is blocked, opens Market in the current tab. No change to what Market is or who sees it. Cause not confirmed: if Drew has no Market login the page would still land on its sign-in screen.

## 2026-12-17 — Menu: real RIDD logo; no menu when there is one place to go
Per Isaac. The brand block at the top of the phone menu showed the typed word "RIDD" in the display font; it now shows the real logo (`ridd-logo.png`, lightened with a CSS filter on the dark theme). When a user's menu has only one entry (a Sales Rep sees only Home), the mark in the top bar no longer opens a dropdown; tapping it goes Home and the menu is not built. Users with two or more entries (Reporting, Commission Credit, admins) are unchanged. Navigation only, no permission change.

## 2026-12-17 — Archived, Chargebacks and Sales history rows follow the Upfront table (dashp, flag for the other developer)
Per Isaac: "duplicate that across all the different tabs". `dashpOfficeRepList` now draws the Upfront look: header band, rep name over its team, right-aligned mono columns (Accounts, Revenue, a count per group on Archived and Chargebacks, the amount on Chargebacks and Sales history), a Status chip on Chargebacks ("N to take back" / "Settled") and Sales history ("Paid"), and a chevron; the expanded rep is unchanged (grouped one-line accounts). Pending backend already had that build (tick, rep, figures, status, chevron, one-line accounts) and is unchanged. Revenue is the sum of the accounts' contract revenue. No amount, status or rule changed; display only.

## 2026-12-17 — Renewals header: Spanish only beside Assign reps; search as wide as the Eligible column
Per Isaac. Desktop header order is now search, then (right side) reps line + Assign reps, Spanish only, the office picker. The search box is exactly one board column wide (`(100% - gaps) / columns`), so it lines up with the Eligible column. Phone layout unchanged. Layout only (`app/src/reporting/view.js`).

## 2026-12-17 — Renewals: no "no Renewal subscription" warning on a card FieldRoutes already confirms
Per Isaac (customer 115086): a card in the Renewed column showed "Marked renewed 2026-12-03 by Jason · no Renewal subscription in FieldRoutes" even though FieldRoutes has the renewal (subscription 198691, source "Renewal - Outbound", active, sold Dec 3). The card was the confirmed CRM card; the warning came from the rep's own mark in the worklog, which turns "unconfirmed" 14 days after it was made and does not know the CRM card exists. The warning now shows only on cards that are not CRM-confirmed. Display only; the 14-day send-back to Eligible for a mark with no Renewal subscription is unchanged (it never applied to this customer, who is off the Eligible list because the Renewal-source plan exists).

## 2026-12-17 — Proactive Outreach header: one row on a desktop
Per Isaac. The two buttons no longer sit on a row of their own above the office picker. On a desktop the header is one row: the search (exactly one board column wide, as wide as To call), then on the right How this list is built, Results, Spanish only and the office picker. Phone layout unchanged. Layout only (`app/src/reporting/view.js`).

## 2026-12-17 — Calendar: toolbar "+ New shift" button removed
Per Isaac ("do we need the new shift button on the calendar?"). Settings → Calendar holds the calendar's settings, not individual shifts, so shifts are still added on the calendar itself: click the day in the week view, the + on a day in the month view, or + Shift on a phone's day sheet (each opens the same New shift form). Only the redundant toolbar button is gone; nothing about who can add shifts changed.

## 2026-12-17 — Calendar toolbar order
Per Isaac. Left to right on a desktop: the month's (or week's) name, Today with its arrows, Week / Month, then the Department picker on the far right (it is the only dropdown in the bar). The phone keeps its rows (department | Week-Month, then the arrows, the name under them): explicit `order` rules in `app.css`. Layout only.

## 2026-12-17 — Calendar toolbar: controls on the right
Per Isaac. Only the month's (or week's) name stays on the left; Today with its arrows, Week / Month and the Department picker sit together on the right, department last. Layout only.

## 2026-12-17 — Calendar toolbar: the month's name moves right too
Per Isaac. The whole toolbar sits on the right: the month's (or week's) name, Today with its arrows, Week / Month, then the Department picker last. Layout only (phone unchanged).

## 2026-12-17 — Calendar: the month's name is centred
Per Isaac. On a desktop the month's (or week's) name sits in the middle of the toolbar; Today with its arrows, Week / Month and Department stay on the right. Phone unchanged. Layout only (`app.css`).

## 2026-12-17 — Sub-tab row stays in one spot on every tab
Per Isaac ("the whole screen slightly shifts" on Commissions). Commissions drew its bar without the pinned wrapper, so it sat 8px lower than the others; it now goes through the same wrapper. On the Dashboard the bar rides inside the Indicators filter bar and sat about 7px higher, so it gets a matching top pad on desktop. The page also reserves its scrollbar width on desktop so tabs with a scrollbar (Calendar) do not nudge the row sideways. Layout only.

## 2026-12-17 — Add-on rows: Package names the add-on, Contract says Add On
Per Isaac. On every Office Staff account row (`dashpOfficeOneLine`) an add-on sold on its own (`sale_kind = upsell`) shows the add-on's name under Package and "Add On" under Contract instead of the plan and a dash. Display only; pay math untouched. `dashp` change, flagged for the other developer.

## 2026-12-17 — Commissionable needs an audit flag first; Sold date filter on the Pay run tabs
Per Isaac (acct 186947: commissionable but no audit flag yet). On Commissions → Office Staff an account whose status is Commissionable or Below minimums but has no Passed / Failed Audit flag on the FieldRoutes customer card (`crm_audit`) is now held: it is out of Eligible, out of the payroll run and its estimate, and sits under "Held · needs audit" with the reason "Commissionable, waiting on the audit flag". Add-ons, renewals and Sentricon are exempt (`passedAuditExempt`), as in the Audit column. The stored status is NOT changed and the sync / `server/` auto-approval rules are untouched; the pay run reads the flag live, so the account moves to Eligible by itself when the flag appears. Other pay screens (the rep's own stub, Pay tab) still use the old rule until Isaac decides to move it into the engine. Also: a Sold From / To date range beside the tab row filters Archived, Chargebacks, Sales history, Pending backend (building accounts) and the Pending / Held groups on Upfront. Accounts payroll pays (Upfront eligible, Backend decided) are never hidden by it. `dashp` change, flagged for the other developer.

## 2026-12-17 — Loyalty scorecard: accuracy folded into Call Audits (December 2026 review on)
Per Isaac (Dylan Kozian's card still showed Save %, Call Audits, Accuracy, Attendance). From December 2026's scorecard, the same month Inside Sales moved, the Loyalty card has no separate Accuracy section: each call audit is 80% call and 20% accuracy (accuracy N/A = call alone), the audit modal's "grade the account too" box now shows for Loyalty, and the Call Audits detail lists both counts. SUPERSEDED the same day (Isaac: "for january 2027 indicators isnt even showing up"): Loyalty gets an Indicators section in Accuracy's place at the Inside Sales weights, Save % 35 / Call Audits 30 / Indicators 25 / Attendance 10. Loyalty's indicators and benchmarks are not set, so the section is not calculated: a typed score fills it, and until then it counts 0 and the card reads as partly filled. Fill `scorecardIndicators` for Loyalty when Isaac sets them. Cards saved before still score from the template stored with them for months before December 2026.

## 2026-12-17 — Scorecards header: Meetings | Scores, then Department, then Month, all 30px tall
Per Isaac. The department picker sits next to the month picker (after the Meetings / Scores switch), and the switch and both pickers share one height; the two pickers share one width. Layout only.

## 2026-12-17 — Loyalty Indicators built from RevHawk (first four)
Per Isaac: In-contract save % (green 70 and up), Out-of-contract save % (40), Save % (60), each with yellow the 10 points under green and red below that; 90-day retention (green 80, yellow 70 to 80, red under 70). Scored by the Inside Sales rule (100 at green, 75 at the red line, straight line between and below); the section is the average of the indicators with data. In / out of contract and Save % are read in the app from `app_settings.save_rates` (`days` and `months`, already written by `loyalty-save-rates`). 90-day retention is new: `server/services/pay/functions/fetchSaveRetention.sql` + `shapeSaveRetention`, written by the same job to `save_rates.retention` (needs `server/` review and deploy; the query was run against RevHawk first). Definitions I chose, to confirm: retention is the share of a save month's qualified saves whose subscription was not cancelled within 90 days of the save call (a renewal-reason cancel is not a loss; saves whose 90 days have not passed are not counted), and a scorecard month reads the save month three months earlier (December reads September). "Above 70" is green at 70 and up, like the close and save zones. Save % here is the same number as the Save % section, so it counts twice (35% + 25% x a quarter), as Isaac listed it. Renewal revenue per month, saved ARR and repeat cancel rate are not built yet. Existing cards are untouched until their month is scored. `server/` and `app/src/indicators/` change; `dashp` not touched.

## 2026-12-17 — Sub-tab row: fixed height, so it does not move a second after a tab opens
Per Isaac ("they move after a second or two"). The bar was 28px tall until the Inside / D2D toggle (42px) drew into it, which lowered the tab buttons by 7.5px. On desktop the bar now has a 43px minimum height, so the buttons sit on the same line from the first paint on every tab; the earlier top-pad on the Dashboard bar is removed. Layout only.

## 2026-12-17 — My Settings: goal Year picker, matching Save height, simpler install card
Per Isaac. Goals gets a Year picker (this year +/- 3). This year is the same goal and window as before, so the Revenue Pacer and everything reading `annual_revenue_goal` are untouched; any other year is stored in `profiles.year_goals.by_year` through a new RPC, `set_my_year_goal` (`db/migrations/20261217b_my_year_goal.sql`, own row only, Isaac runs it in Supabase; until then saving another year says so). Nothing reads other years yet except this picker. The goal field and its Save button are both 34px tall. The install card drops the phone icon and the description: it reads "Install RIDD Sales App on your phone" with the Install button; the iPhone / Android how-to is its hover text.

## 2026-12-17 — My Settings: current password first, and a Forgot password link
Per Isaac. Change Password now asks for the current password and checks it with the same sign-in the login screen uses before anything is changed; a wrong one stops the change ("Current password is incorrect"). The sign-out row also has Forgot password? at the right, which emails the user's own account the same reset link the login screen sends. Client-side check only: Supabase itself still lets a signed-in session change its password without the old one, so this stops a borrowed open screen, not someone calling the API (turning on "Secure password change" in Supabase Auth settings would enforce it server-side). Needs no migration.

## 2026-12-17 — Time zone is always automatic
Per Isaac. The Time Zone picker is gone from My Settings. `userTzPref()` now reads the device's own zone (Intl) and maps it to the five US zones the app's clocks use (Eastern, Central, Mountain, Arizona, Pacific); anything unrecognised falls back to the old role default. Any value saved earlier in the browser is ignored. No migration.

## 2026-12-17 — My Settings: one box size, year on the Goals row
Per Isaac. The goal year picker moved onto the Goals title row (the separate Year line is gone) and the goal box, Save, both date boxes, the year picker and the three password boxes are all 34px tall. Display only.

## 2026-12-17 — Reporting: Lead flow shows 15 rows at a time, card titles use the one header style
Per Isaac. The Lead flow table on the Marketing dashboard shows the top 15 Source | Office rows with a Show 15 more button (the All sources total stays at the bottom). Every card title in the Reporting tabs (and the Marketing pages under it) that used `text-base font-bold` now uses `.card-h`, the same 13px heavy uppercase header as the Home page cards. Display only; no numbers changed.

## 2026-12-17 — Channel metrics moves to the Media Plan tab; Sales Mix metric box fits on phones
Per Isaac. (1) A second Channel metrics table sits on the Media Plan tab under the calendar (`mkpChannelMetricsCard`): it is the Dashboard table (Leads, Projected and Actual spend, New sales, New revenue, ACV, Plaibook close rate, ROAS, Cost per job, Marketing CAC %, agency rows with the sales CSV, the QuickBooks strip for admins) with its own period picker (Year to date or any month so far). The Dashboard's table card no longer offers "By channel"; it opens on By office and keeps By office / month / rep / Office x channel / Trend. The Media Plan's existing plan-vs-actual calendar is untouched so the two can be compared. Nothing is recalculated: both use mklMonth / mklRange. (2) Sales Mix on a phone: the metric dropdown was capped at 92px and cut "Total Revenue" off; it now sizes to its longest option and the Subscriptions / Offices switch is a little tighter.

## 2026-12-17 — Lead flow: one row per source, offices folded under it, and a FieldRoutes tie column
Per Isaac ("Facebook would be the main tab, then Facebook | Detroit, Facebook | Atlanta ... do they tie to a source inside FieldRoutes"). The Marketing Dashboard's Lead flow table now has one row per Pest AI source (channel) with leads and share; click it to fold open its Source | Office rows. New columns: FieldRoutes source (the active FieldRoutes sources, from Configurations > FieldRoutes sources / frChannelOf, that land on this channel; amber "No FieldRoutes source" = those leads cannot tie to a booked sale, red "Not mapped to a channel" = a Pest AI source no channel claims) and FR new sales (the channel's new sales for the period, same figure as Channel metrics). Top 15 sources, Show more adds 15. The CSV export is unchanged. Display only.

## 2026-12-17 — Phone header says HOME
Per Isaac. The header title over the main tab reads HOME (not SALES) for admins, Office Staff and developers, matching the menu entry; Sales Reps, technicians and auditors still read SALES. Title text only.

## 2026-12-17 — Market Watch tab replaced by a news bar on the Marketing dashboard
Per Isaac ("a SUPER simple news bar at the top of the marketing dashboard ... I still want to see the Rollins share price"). The Market Watch tab is gone from Reporting; its benchmark tables (Rollins and Rentokil figures, the cost-structure comparison with RIDD's P&L) are no longer shown anywhere (the data stays in `MARKET_WATCH` in market-watch.js). `mkwNewsBar()` puts one line at the top of the Marketing dashboard: the latest of the five "what to act on" headlines (paraphrased, each with its source link), arrows to flip through them, "All" to open the list with the "For RIDD" notes and the next Rollins earnings date, and the ROL share price and day change from the existing `/api/market-quote` function. That function was never tested against the live sources from the build machine (see the Nov 24 entry): if both Yahoo and Stooq fail the chip is a plain "ROL" link to Google Finance, never a number we made up. Check it on the live site after deploy. No new function, key or migration.

## 2026-12-17 — Dashboard first paint no longer flashes the old colours
Pere saw the RIDDMAS card green for a second after a refresh, then black. The black comes from the Level 2 skin (`data-skin="l2"`), which was only put on the page for the named Sales views; the saved `#indicators` address renders the same dashboard for a moment before it is mapped to the user's home view, and in that moment there was no skin. `indicators` now gets the skin too. This is my reading of the code, not a reproduction: if the flash is still there after the deploy, tell me which address Pere was on (the part after the # in the URL) and what his role is.

## 2026-12-17 — Lead flow: contact list and contact export, with the reason for each source and office
Per Isaac, to check the attribution logic and fix misattributed leads in Pest AI. Every Source, Source | Office and All sources row on the Marketing dashboard's Lead flow has a Contacts link that opens a table of the Pest AI leads behind it (same filter as the row's count, so it adds up): lead date, phone, email, the raw Pest AI source label, the channel, WHY that channel, the office, WHY that office, campaign, stage and how it came in; searchable, with its own CSV. A new "Export contacts (CSV)" next to the existing aggregate export gives one row per lead for the whole period. Why-channel is recorded where the rule fires in `mkpAllLeads` (`provBy`: tracking-number label took the contact's source, first-touch view, PestBooker stamp, PestBooker booking counted as Organic, DoLead / ElectGen vendor rule; otherwise "Pest AI source X is mapped to Y"). Why-office is the existing `mktBy` (source label, office tag or ZIP, or none = Unknown). Only phone and email are kept in the app for a contact: there is no name or Pest AI contact id in the synced data, so phone and email are what to search in Pest AI. Display and export only; no attribution rule changed.

## 2026-12-17 — Lead flow: only the contacts export
Per Isaac. The per-row summary "Export (CSV)" button is gone from Lead flow; "Export contacts (CSV)" (one row per lead) is the only export. The summary builder (`mktgLeadFlowCsv`, `mktgLeadFlowExportRows`) stays in the code, unused.

## 2026-12-17 — Lead flow Pipeline view; Reconcile button off the Attrition Steps table
Per Isaac. (1) Lead flow has a Sources / Pipeline toggle. Pipeline: one row per channel with a stacked bar of where its Pest AI leads sit now (stages in pipeline order, click a segment for the contacts behind it), the count in a Sold stage, Lost and No contact (red when a channel's share is more than 15% above the all-channel average, 20+ leads), the channel's FieldRoutes new sales, and Lead to Booked (FieldRoutes new sales over Pest AI leads, same new-sales figure as Channel metrics; blank when no FieldRoutes source ties to the channel). Only each opportunity's CURRENT stage is kept (and the first stage the sync saw), so this shows where leads are now, not how far each got or when it was lost; a true drop-off funnel needs stage history from the GoHighLevel sync (a netlify/ change). (2) The "Reconcile" upload button is removed from the Attrition Steps header on Retention; the reconcile code stays.

## 2026-12-17 — LTV / CAC colours: one green-to-red scale, no orange
Per Isaac. LTV / CAC (the Marketing card, its Full breakdown popup, and the office and FieldRoutes-source tables in it) was three colour steps (green 3x+, orange 2-3x, red under 2x). It is now a smooth scale from red (1x or under) through a quiet grey at 2x to RIDD green (3x and up), and the table cells carry a light wash of the same colour. Colour only; the numbers and the thresholds' meaning are unchanged. If you meant a different table (the Retention LTV card is currently not shown), tell me which.

## 2026-12-17 — Pipeline view stage order
Per Isaac, the Lead flow Pipeline view orders stages as Pest AI does: New Lead - Calls, New Lead - Forms, Text Preferred, AI Calls, No Contact, Needs Follow Up, Sold, Lost, Current Customer. Any other stage name that appears in the data sorts after those (and shows in the legend), so a stage missing from this list is visible rather than dropped. I cannot see the live stage names from here: check the legend against Pest AI.

## 2026-12-17 — Pipeline view: Pest AI's board stages and colours
Per Isaac, from the Pest AI board: New Lead (Calls and Forms combined into one stage), AI Calls, Text Preferred, No Contact, Needs Follow Up, Sold, Lost, Current Customers, each in the board's column colour. Replaces the order I wrote from his typed list a moment earlier (that had AI Calls after Text Preferred; the board has it before). Other stage names sort after these and show in the legend. The contacts popup still shows the raw Pest AI stage name for each lead.

## 2026-12-17 — Lead flow header: view toggle top right, export as an arrow
The Sources | Pipeline toggle moved onto the Lead flow title row, right-aligned, with "Export contacts (CSV)" shrunk to a 28px download-arrow button to its right (tooltip keeps the description). No logic change.

## 2026-12-17 — Lead flow opens on Pipeline
The Lead flow card now defaults to the Pipeline view (toggle shows Pipeline selected); Sources is one click away. No logic change.

## 2026-12-17 — Lead flow Pipeline: "In a Sold stage" column renamed "Sold"
Header label only; tooltip now says the Sold stage in Pest AI.

## 2026-12-17 — Lead flow Pipeline: channel name opens the contacts
The Pipeline table's Contacts column is gone; the channel name on the left is the link that opens the same contacts popup (the Sources table keeps its Contacts column because clicking a source row expands its offices). No logic change.

## 2026-12-17 — Lead flow Pipeline: ACV and Revenue columns
Added ACV (sum of annual_recurring_value) and Revenue (sum of subscription_contract_value) of the FieldRoutes new sales booked on each channel (last touch, same sales behind "FR new sales"). `acv` is now summed on the per-channel cell in marketing-lean.js alongside the existing `cv`; no change to any existing figure.

## 2026-12-17 — Lead flow toggle: "Sources" renamed "Attribution"
Label only; the view and its internal key are unchanged.

## 2026-12-17 — Lead flow toggle order and size
Pipeline now sits left of Attribution, and both buttons are the same fixed width (88px) so the two boxes match.

## 2026-12-17 — Lead flow: "FR new sales" renamed Bookings; ACV = Revenue ÷ Bookings
Per Isaac: Bookings are FieldRoutes accounts whose initial is pending or serviced (the existing `booked()` rule, unchanged); Revenue is the contract value of those same bookings; ACV on the Pipeline table is Revenue ÷ Bookings, not annual recurring value. These can move slightly as pending accounts are serviced or cancel. Reverted the per-channel `acv` total I had added in marketing-lean.js; no figure changed.

## 2026-12-17 — Lead flow: Attribution tab folded into the Pipeline table
Per Isaac: the Pipeline | Attribution toggle is gone. Each channel row in Pipeline has a ▸ arrow that opens its office rows (Pest AI office tag, same grouping the Attribution table used): leads, stage bar, Sold, Lost, No contact, each clickable to the contacts popup. Office rows show "—" for Bookings, Lead → Booked, ACV and Revenue because FieldRoutes bookings are only tied to a channel, not to Pest AI's office tag. The FieldRoutes-tie check survives as a red/amber "⚠ No FieldRoutes source" / "Not mapped to a channel" tag next to any channel that cannot tie. Only the Export contacts arrow remains in the header.

## 2026-12-17 — Lead flow: bookings by office, and hidden FieldRoutes sources count
Office rows under each Pipeline channel now show Bookings, Lead → Booked, ACV and Revenue, from the same FieldRoutes bookings (initial pending or serviced, last-touch channel) split by FieldRoutes office and matched to the Pest AI office tag by name (case-insensitive); "Unknown" office stays "—", and an office whose name does not match a FieldRoutes office shows "—" rather than a guess. Per Isaac, Pest Net is a hidden source in FieldRoutes: the Lead flow tie check now includes hidden FieldRoutes sources (the shared `mkpFrSources()` is unchanged and still skips them), so Pest Net no longer reads "No FieldRoutes source" or loses its bookings.

## 2026-12-17 — Lead flow: current month only, plus a Total row
Per Isaac, the Lead flow card is pinned to the CURRENT month (leads, stage bars, bookings, revenue and the office split all come from `mklMonth(current ym)`), regardless of the dashboard period picker; the title shows the month. Added a "Total" row at the bottom of the Pipeline table: all leads, the all-channel stage bar, Sold / Lost / No contact, and Bookings, Lead → Booked, ACV and Revenue summed over the channels that tie to a FieldRoutes source (Lead → Booked uses those channels' leads, so it matches the rows above).

## 2026-12-17 — Lead flow: month picker and a cohort Lead → Booked rate
Per Isaac: a lead stays in the month it landed, so a booking in a later month raises that earlier month's rate (pending accounts that are serviced or cancel also move it). The Lead flow card now has a month picker (current month plus the 11 before, default current) and **Lead → Booked** is a cohort rate: of the leads that landed in the chosen month (same deduped leads as the table), the share matched by phone / email, via `semLeadConversions` and the Marketing dashboard's conversion window (`mkpFilters().win`, default 30 days), to an Office Staff-style FieldRoutes sale whose initial is pending or serviced. It shows "—" when the FieldRoutes subscriptions are not loaded. Bookings, ACV and Revenue are unchanged (sold in the month, last-touch channel, office split by name), so Lead → Booked will not equal Bookings ÷ Leads. Applies to channel, office and Total rows.

## 2026-12-17 — Office metrics moved off the Dashboard onto the Media Plan's Channel metrics card
Per Isaac: the Marketing Dashboard no longer shows the Office metrics card (By office / By month / By rep / Office × channel / Trend by month). The Media Plan's Channel metrics card now has one table dropdown, By channel (the existing card, default) / By office / By month / By rep / Office × channel / Trend by month, next to its existing period picker (Year to date or any month). The five new views are the same builders the Dashboard used (`mkxSummaryCard`, `mkxOfficeChannelCard`, `mklYearGrid`) fed this card's period, so no figure is computed differently; their own table switch and Month / Year to date toggle are removed in favour of the two dropdowns. Trend by month always shows the whole year. Nothing was deleted: the builders are intact, the Dashboard just does not call them. Verified in demo mode with injected sales: all six views render and the month picker applies.

## 2026-12-17 — Office Staff backend follows the contract term at the lock (downgrades)
Per Isaac: 12 months pays 0% backend (still 4 paid invoices before the upfront locks), 18 months 2%, 24 months 3%, and when an account locks the backend % must follow the term it has THEN. Before this, `contract_months` followed FieldRoutes only until the upfront was paid and then froze, so a 24-month sale that downgraded to 12 after its upfront still paid 3% at the lock.
- New column `sales.backend_months` (db/migrations/20261217c_sales_backend_months.sql). `contract_months` is untouched: it stays what the upfront was paid on and the "Paid as X mo, FieldRoutes now Y mo" audit still reads it.
- Cloud Run staging pass (`server/services/sync/functions/stageRules.js` `decideStage`): while an Office Staff, non-add-on, non-renewal account is paid upfront and still `lock_status = pending`, if FieldRoutes' `agreement_length` is a shorter real term than `contract_months` (both 12+ months) it writes `backend_months` = that term (and clears it again if the term goes back up). Because the pass only sees pending accounts, it freezes at the lock, so a change after the lock changes nothing, and it runs on the same pass that locks an account so the lock stamps the latest term. Nothing is written until the column exists (`'backend_months' in s`), and `staging.js` retries its select without the column if the migration has not been run.
- `getBackendAmount` (app/src/pay/commission-rates.js) uses `backend_months` when set, else `contract_months`, so the Pending backend tab, pay stubs, locks and chargebacks all read the same figure. PIF, one-time, add-ons and renewals are unchanged.
- Upgrades (e.g. sold 12, FieldRoutes now 24) are never paid automatically: `backend_months` stays empty and a note is added once, "FieldRoutes term is now X mo (sold as Y mo) — backend stays at the Y-month rate until audited" (the existing service-change audit item also lists it), in line with the rule to audit anything changed after the sale for better with no new addendum.
- Applies to every Office Staff account not yet locked, including the imported Pending Backend handover accounts (per Isaac). Accounts already locked or backend-paid are never touched, so no historical amount changes. The revenue the % applies to is not changed by this rule.
- Not changed: the legacy `netlify/functions/revhawk-sync-background.js` staging copy (it was not updated for the Dec 14 paid-invoice rules either), upfront commission, the 4-invoice lock.
Needs Isaac: run the migration, then deploy `server/`.

## 2026-12-17 — Lead flow follows the page's date range, with a Month | Year toggle
Per Isaac: the month picker and the "Dec 26" title label are gone. The Lead flow card follows the Marketing page's own date range, and a Month | Year toggle sits top right: Month = the page's month (the last month when the page is on a range), Year = January through that month (or the page's range itself when it already is one), so a channel's year to date is one click away. Leads, stage bars, bookings, revenue and the cohort Lead → Booked rate (leads that landed anywhere in the period, matched to sales within the conversion window) all use the chosen span. Default is Month.

## 2026-12-17 — Lead flow: hidden FieldRoutes sources, Referral tie, Click-To-Buy into Organic
- Lead flow's FieldRoutes tie list no longer requires `sources.is_active` (the RevHawk sync sets hidden FieldRoutes sources to is_active=false, which dropped Pest Net). Renewal sources are still excluded.
- A channel also ties to a FieldRoutes source whose name equals the channel name (ignoring case/punctuation), so Referral finds its source even though the auto rules send the name "referral" to Organic.
- Click-To-Buy now maps to Organic in the GHL/FR auto rules (per Isaac). An explicit Configurations mapping still wins.

## 2026-12-17 — Lead flow / leads CSV exports open correctly in Excel
- The CSV exports now start with a UTF-8 byte-order mark and declare charset=utf-8. Without it Excel read the file as Mac Roman and turned quotes, arrows and dashes into garbage (e.g. ,Äú). Contents unchanged.

## 2026-12-17 — Lead flow month over month (grid + months under each channel)
- Removed the Month | Year toggle: Lead flow follows the page date range (a month = one column; a range such as YTD = one column per month).
- New card "Lead flow · by month": channels down, months of the range across, a "vs prior mo" change and the range total on the right, with a metric switch (Leads, Bookings, Lead → Booked, ACV, Revenue) and an All channels row. Clicking a channel opens it in the pipeline table.
- Pipeline table: the ▸ arrow on a channel now shows "By month" rows (newest first, same columns, Leads with change vs the month before) above the existing "By office" rows. A single-month range keeps only the office rows and hides the grid.
- Definitions unchanged: leads stay in the month they landed (cohort Lead → Booked), Bookings/Revenue are the FieldRoutes month (initial pending or serviced, last-touch channel). Only channels with a FieldRoutes source show bookings, as before. The last month of a partial range is capped to the same day on leads and bookings.

## 2026-12-17 — Market bar: dates and source links
- Each Market bar item now shows the date of its main source (Rollins Q3 release Oct 21, call Oct 22, 10-K Feb 12, Rentokil H1 Jul 30 2026) in the one-line view and in the All list, plus a link to every document it rests on (items can list extra sources; the AI-search and insurance/fleet items also link the Q3 results release). Only links already in MARKET_WATCH.sources are used; no new URLs or figures were added.

## 2026-12-17 — Geographic: Office / State / ZIP / County breakdown headers use the card header style
- The four breakdown titles on the Geographic tab were h2s in the display font; they now use the same .card-h style as every other card header (Archivo, 13px, bold, uppercase).

## 2026-12-17 — Geographic: one ZIP export, and a "Best ZIP opportunities by office" table
- ZIP breakdown: the full Excel export button is removed; "ZIPs only" stays. Counties keep their CSV.
- New card under the ZIP table: for each office, its ZIPs with 10+ subscriptions and 5+ active, scored 0-100 by percentile within the office: retention 30%, active accounts 25%, LTV per customer 20%, ACV 15%, 2yr+ share 10%. Top 5 per office, "Show all" per office; rows open the same ZIP drill. The weights are a proposal for Isaac to adjust.
- We hold no household / market-size data, so this ranks where RIDD already performs and has a base; it does not estimate untapped households. It uses the same rows as the breakdown above (office picker and state drill apply).

## 2026-12-17 — Lead flow by-month grid: "vs prior mo" column removed
- Per Isaac. The Range column stays: totals for Leads, Bookings and Revenue; ACV = range revenue ÷ range bookings; Lead → Booked = leads in the range that booked ÷ leads in the range. The month rows under each channel keep their change-vs-last-month arrows.

## 2026-12-17 — Marketing tiles: MoM and YoY always on (footer layout)
- The "No change / MoM change / YoY change" dropdown is gone. Every Marketing tile now has a two-cell footer: vs the month before and vs the same month last year, each with the old figure and a coloured % (green/red by whether up is good for that tile). A range (YTD / full year) keeps one cell, vs the same stretch of last year, as it always compared.
- The month-by-month grid that followed the dropdown keeps its month-over-month default.

## 2026-12-17 — Seasonal curve card: heavy rule above Total spend
- Total spend adds the rows above it (marketing spend, wages, incentives), so it gets the same 2px rule the New revenue row has. Per Isaac.

## 2026-12-17 — Media calendar tiles: Actual spend before Projected marketing spend
- The two spend tiles swap places: Actual spend on the left, Projected marketing spend to its right. Per Isaac.

## 2026-12-17 — Content Calendar: promotions table, builder and weather table out; 7-day high/low beside each market (Isaac)
- Per Isaac: the grid's "Promotions" rows (Standard / Warm dropdowns), the Builder card and the "Weather and demand" table are removed. Markets are the FieldRoutes locations and are no longer added, renamed or removed on the page (✕, "+ Add a market" and the name boxes are gone; satellites and climate stay editable).
- New "Next 7 days" column right after Market: warmest day (H) and coldest night (L) from the same National Weather Service forecast the weather table used (cached 3 hours; colour steps unchanged). Phone shows it under the market name.
- Promotion library is now four seasonal boxes (Winter Nov–mid Feb, Spring mid Feb–Apr, Summer May–Aug, Fall Sep–Oct) and a Holiday box; the box for the current period is open by default. Each lists the promotions that can run in it with offer line, headline and primary text (Copy buttons). Prices come from the offer price and regular prices at the top; no new prices. The promotion sets per box and the holiday list are Claude's proposal for Isaac to edit.
- Not touched: saved calendar data (focus per period, saved promo rows, custom promotions) stays in the saved config, unused by the page for now; nothing is deleted.

## 2026-12-17 — Media calendar: offices inside the channel rows plus a Media by office card; Google Ads renamed (Isaac)
- Per Isaac ("get rid of the offices tab ... channel listed with a dropdown that shows the office locations and the allocation of the channel spend by office", "do a on top of b"): the By channel | By office toggle on the Media calendar is gone, and so is the old Office × channel matrix. Each channel row has a ▸ that opens one row per office with the channel's dollars by month. An office's month = the channel's month × that office's share of the media pool that month (its flight calendar). Typing an office's year dollars on a channel sets its share; the channel's other offices give up or take the difference, so a channel's offices add up to the channel and the channels add up to the Media pool. Saved as `ox` in the plan, as before (same keys: `lsa`, `c:<channel name>`).
- New "Media by office" card under the Media calendar: each office's media for the year as one bar split by channel (length = office size against the biggest), then year plan, plan to date, actual (QuickBooks allocated media, agency fees left out) and the difference. "Back to each office's share" clears typed splits. Office share and flight calendar are still set in the Offices card (unchanged).
- Actuals mode shows no office rows in the table; the card carries office actuals.
- Channel names: "Google Ads — Search" shows as "Google Ads - BOFU" and "Google Ads — P Max" / Performance Max as "Google Ads - TOFU" (display and new-plan defaults; the app channel behind them is still Google Ads). A plan row typed over to a different name keeps it. Saved office splits keyed by the old row name (`c:Google Ads — Search`) would not follow the rename; none were saved before this.

## 2026-12-17 — Media calendar: new fixed cost takes all twelve months (Isaac)
- Per Isaac: adding a fixed cost (an agency or tool) now shows a box under every month, lined up with the calendar, a running year total, a "Copy first month to all months" link (repeat one typed month across the year) and a + to add the line. Some agencies' fixed costs differ month to month but still belong in fixed costs.
- Saving: twelve equal months are stored as one monthly amount (as before); anything else is stored month by month. Months left blank in a varying line are saved as $0. Nothing about existing fixed-cost lines changed.

## 2026-12-17 — New fixed cost: "Copy amount" beside the name box (Isaac)
- The link that repeats the first typed month across the year now reads "Copy amount" and sits to the right of the new fixed cost's name box (was "Copy first month to all months" underneath). Behaviour unchanged.

## 2026-12-17 — Media calendar: plans with no offices show the Offices prompt (Isaac)
- The office split (channel rows opening to offices, Media by office table) only exists once a plan has offices, and the prompt that adds them was hidden, so a plan without offices showed nothing. The prompt (Start from the agency's office plan / Add office) now shows under the Media calendar when the plan has no offices and the person can edit.

## 2026-12-17 — Media calendar: channel up/down arrows removed (Isaac)
- The ▲▼ arrows beside each channel are gone; the lines always list lowest cost per job first (channels with no record last, by size), the default. A manual order saved earlier is ignored.
- "Pick a channel…" stays: its list is the FieldRoutes sources (visible, active, not renewals) that the sync writes to the app's `sources` table every 5 minutes, so a source added in FieldRoutes shows once the sync has it and the page has been reloaded. Not changed: auto-adding every active source as a 0% row (would add dozens of rows to every plan; left for Isaac to decide).

## 2026-12-17 — Media calendar: pick the plan's channels from every active FieldRoutes source (Isaac)
- Per Isaac ("bring them in, but then I just select the ones I want to add to the media pool and we hide the rest"): the "Pick a channel… + Add channel" row is replaced by "Channels in the plan · N of M sources". Opened, it lists every active FieldRoutes source (same list as before: visible, active, not renewals, plus Google Ads, Google Local Services and Facebook) with a tick box. Ticking adds the channel to the plan at 0%; unticking removes it (asked first when it has dollars in the plan, which are then released to Left to spend). Google Local Services uses its existing on/off. Unticked sources are not shown anywhere on the plan.

## 2026-12-17 — Media calendar: every channel opens to all locations; hide a location per channel; Offices prompt removed (Isaac)
- Per Isaac: the "No offices in this plan yet" prompt is gone. A channel's ▸ now opens to every FieldRoutes location (the app's active `offices`), whether or not the plan has its own office layer. With no plan offices the split is even until a location's year dollars are typed; the media pool is not changed by this (a plan that has offices keeps their shares and flight calendars as before).
- Each location row has Hide / Show: a hidden location is left out of that channel's spend (struck through, $0) and its dollars go to the channel's other locations in proportion, so the channel still adds up. Saved per channel as `oxOff` in the plan ({ channel: [location names] }); the last visible location cannot be hidden. "Back to even splits" clears typed splits and hidden locations.
- The Media by office card now exists for every plan: an office's plan is its dollars across the channels plus its share of Left to spend; plan to date and actual (QuickBooks allocated media) are by month.
- Open question for Isaac: should a hidden location also be dropped from the Media by office card's actuals? It currently is not.

## 2026-12-17 — Media calendar: type any month for a location on a channel (Isaac)
- Per Isaac: each location row under a channel now has its twelve months as boxes. Typing a month fixes that location's dollars for that channel-month (underlined in the accent colour); what is left of the channel's month is shared among its other locations, not hidden and not typed, in proportion to their usual shares, so the channel still adds up. Saved as `oxM` in the plan ({ channel: { location: [12 dollars or null] } }). Typing the year dollars for a location clears that channel's typed months; "Back to even splits" clears typed months, typed years and hidden locations. A hidden location ignores its typed months.

## 2026-12-18 — Media Plan: Channel metrics table removed; Returns became "Cost per lead"
Isaac: drop the Channel metrics table; the only thing needed from Returns is cost per lead across channels, automated if possible.
- Channel metrics card no longer rendered on the Media Plan page (`mkpChannelMetricsCard` left in code, unused).
- "Returns" (tiles, Budget, Lead→Booked, Jobs, Cost/job, New revenue, ROAS, By month) replaced by "Cost per lead · year": Channel, Cost / lead, Leads, All-channels blended row. Phone shows the same as a list.
- Automation unchanged: a channel with no typed cost uses the last 12 closed months of actual cost per lead (QuickBooks spend ÷ Pest AI leads); a typed cost overrides it (saved `cpl` still feeds the plan calc). Actuals-mode card ("What the spend bought") untouched. No commission or historical figures changed.

## 2026-12-18 — Reporting tabs: sub-tab bars match Competitions; Auditing moved after Collections
Isaac: Marketing's sub tabs (Dashboard, Media Plan, ...) and Auditing's (Audits, Account Integrity) should look like the other sub tabs (mono text, accent underline on the active one).
- Both bars now use the same underline tab style as the Competitions rep-type tabs (`data-comp-tabs`); the phone dropdown and the year / month controls are unchanged.
- Reporting tab order is now Overview · Marketing · Retention · Geographic · P&L · Collections · Auditing. Display only; no data or permission changes.

## 2026-12-18 — Geographic: Best ZIP opportunities shows one view with an office picker
Isaac: show one office at a time with a dropdown; RIDD (all offices) is the default; drop the description.
- The per-office stacked groups are replaced by one table and a dropdown: "RIDD (all offices)" (default, ZIPs scored against every qualifying ZIP, with an Office column) or one office (scored within that office). Top 10, "Show all N" toggle. Description text removed (the score weights stay in the Score column's hover).
- Scoring rules and qualifying ZIPs (10+ subs, 5+ active) unchanged. Display only.

## 2026-12-18 — One tab row on every page
Isaac: the tab row on other tabs sat on a different line than the Dashboard's; make it identical tab to tab.
- Desktop: the Home sub-tab row (Dashboard, Competitions, Commissions, ...) is a fixed 52px on every tab, whether or not a date filter or picker sits on the right. The tab buttons fill the row so the active underline lands on the line under it. Reporting's tab row uses the same height and position. Phones keep their dropdowns. CSS only (`app/src/styles/app.css`).

## 2026-12-18 — Rep type picker only where the page is the same for every rep type
Isaac: the Rep type dropdown and default star belong on the Dashboard, and can stay on Commissions and Competitions; drop it from tabs that are not visible to every rep type.
- The picker is drawn only on the Dashboards, Commissions and Competitions. Scorecards, Calendar, Wallet, Renewals and Proactive Outreach no longer show it. Display only; the saved default rep type is unchanged.

## 2026-12-18 — RIDDMAS settings: year picker no longer clipped; reset button removed
Isaac: the year was cut off in the RIDDMAS day-targets editor; drop the "Reset to the original" button.
- Year dropdown uses the standard control box (wider, same height as the other pickers). The reset button is removed; targets are edited in place as before. No targets or amounts changed.

## 2026-12-18 — Annual prize wording is kept per year
Isaac: the annual prize line changes for 2027, so the editor needs a year dropdown.
- Settings → Competitions → Office Staff → the annual prize's "Wording on the cards" editor has a Year dropdown (2026 to two years ahead). What is typed is saved for that year only (`comp_text.annualY[year]`), so 2026's cards keep their wording. Wording typed before this (`comp_text.annual`) still applies to every year until a year has its own. The cards show the wording for the year selected on the calendar. Reset wording clears only the selected year. Wording only: no prize amounts or rules that drive pay were changed.

## 2026-12-18 — RIDDMANIA: choose the competing reps; wording trimmed
Isaac: select the reps in each department who are competing; the bracket changes each year with how many compete. Remove "The prize is the trip. It cannot be swapped." and, under Loyalty, "Double elimination."
- Settings → Competitions → Office Staff → RIDDMANIA → "Choose competing reps": a Year dropdown, an Inside Sales / Loyalty toggle and a tick-list of the department's active reps, with Select all / Clear and a live "N competing → a X-rep bracket, R rounds, B byes" line. Saved per year and department in `_compExtras.riddmania_roster`. No roster saved = every active rep competes, as before.
- The RIDDMANIA card's bracket line and the Inside Sales leaderboard use the chosen reps only. Bracket size is the next power of two (unchanged rule). The two wording lines are removed from the built-in rules; the settings rule line now reads "Bracket sized to the competing reps."
- Display and roster only: no revenue, save % or payout calculation changed. A Loyalty RIDDMANIA leaderboard does not exist yet, so the Loyalty roster feeds the card's bracket size only.

## 2026-12-18 — Settings: one body font in every section
Isaac: the fonts differ inside the Settings pages (the Office Staff calendar mixed sans names with monospace dates and figures); match them across everything under Settings.
- Inside Settings, table cells, figures (`.tabular-nums`, `.font-mono`) and inputs/selects/textareas use the same sans as the text beside them. The small uppercase tracked captions keep the app's label style. Scoped to the Settings page (`data-settings-root`); no other page changes. CSS only.

## 2026-12-18 — Settings: section titles follow the dashboard
Isaac: the dashboard's fonts are the reference; Settings still looked different.
- Settings section titles (h2/h3/h4, display-font labels) now use the dashboard's section-title style: Archivo, 13px, extra bold, uppercase, tracked (like REVENUE PACER / INDICATORS), instead of the Anton poster face. Body text, figures and inputs were already matched (previous entry). The small uppercase captions and column headers keep the monospace label style, as on the dashboard. CSS only, scoped to Settings.

## 2026-12-18 — Settings → Competitions: year calendar on top, Sales Reps cleanup
Per Isaac: "put the calendars across the rep types at the top and instead of just showing the month just show the calendar schedule over the year" and "get rid of the + competition button on sales reps and the description right above the sales reps table".
- The calendar now sits above the schedule table and shows the whole year as twelve small months (year dropdown replaces the month arrows). Chips: All rep types (default) · Sales Reps · Office Staff · Technicians. Legend under it lists each competition with its rep type and dates. Same sources as before (the saved schedule plus the Office Staff calendar competitions on their first-Monday dates); no dates or rules changed.
- Sales Reps: the "+ Competition" button and the "Set each comp's first run…" line are removed (the line is gone from Technicians too). Technicians keeps its "+ Competition" button.
- UI only: `app/src/admin/settings-panels.js`. No commission, data or schema changes.

## 2026-12-18 — Settings → Competitions → Sales Reps in the Office Staff format
Per Isaac: turn the Sales Reps competitions into the same format as Office Staff so he can explain what each one is, then wire them to real data where that is not already built.
- One "Sales Rep calendar" table (name, dates, length, final after the service window, board status). Each row opens to: "What it is" (Isaac's own words, saved on that competition's schedule entry as `about`; seeded with his Dec 11 theme notes), "How it is scored today", a "See the full rules" button where a rules popup already exists (Top Gun, Spring Cleaning, The Arena, NRLA), and the dates controls (start, end, repeats, starts on, service days after).
- "Board" is read from what is built: Top Gun, Spring Cleaning, The Arena, NRLA, Kobe Week, KOTH, Mystery Boxes and Avg Pest & Raffle have scoring; No Bad Days, The Greatest Day in D2D, PR Week, UNKNWN and Team Week only have a plain revenue board for their dates until Isaac defines their rules.
- A competition with no saved dates shows its 2026 default window (marked "default"), the same window the boards already use. The year calendar includes those defaults.
- No scoring, commission or data logic changed. `app/src/admin/settings-panels.js` only.

## 2026-12-18 — Year calendar: no "All rep types" tab
Per Isaac: the "All rep types" tab on the Settings → Competitions year calendar is removed. The calendar opens on Sales Reps, with Office Staff and Technicians beside it. UI only, `app/src/admin/settings-panels.js`.

## 2026-12-18 — Year calendar: key removed
Per Isaac: the key (list of competitions and dates) under the Settings → Competitions year calendar is removed. The empty-year note stays. UI only, `app/src/admin/settings-panels.js`.

## 2026-12-18 — Settings → Competitions: one set of rep-type tabs
Per Isaac: Sales Reps / Office Staff / Technicians appeared twice. The tabs under the year calendar are removed; the tabs on the calendar now also choose which table shows below. UI only, `app/src/admin/settings-panels.js`.

## 2026-12-18 — Settings → Competitions: competition counts removed
Per Isaac: the "13" / "1" counts on the rep-type tabs (gone with the duplicate tabs) and the "N competitions" labels beside the table titles are removed. UI only, `app/src/admin/settings-panels.js`.

## 2026-12-18 — Settings → Competitions: Sales Rep table title
Per Isaac: the table title "Sales Rep calendar" is now "Sales Rep competitions". UI only, `app/src/admin/settings-panels.js`.

## 2026-12-18 — Settings → Competitions: Office Staff table title
Per Isaac: the table title "Office Staff calendar" is now "Office Staff competitions". UI only, `app/src/admin/settings-panels.js`.

## 2026-12-18 — Office Staff competitions table follows the calendar's year
Per Isaac: the 2026 / 2027 buttons on the Office Staff competitions table are removed; the table now follows the year dropdown on the calendar above it. UI only, `app/src/admin/settings-panels.js`.

## 2026-12-18 — Settings → Competitions → Office Staff: Live tags, names
Per Isaac: Inside Sales League and the annual prize row also carry the Live tag; "Inside Sales League" is written in capitals; the "ANNUAL PRIZE" row is renamed "YEAR-LONG CHAMPIONS" (it holds the Golden Phone and Loyalty Royalty). The league is Live once its season start has passed; the year-long row is Live for the current year. Only this Settings row is renamed; the Competitions page still says "ANNUAL PRIZE". UI only, `app/src/admin/settings-panels.js`.

## 2026-12-18 — Content Calendar: promotion library as concepts, 7 day forecast, Regular | Promotion toggle
Per Isaac:
- Promotion library: the five season boxes (Winter, Spring, Summer, Fall, Holiday) now fill the whole row and are larger. Under them each promotion is a concept: a title and one sentence built from the saved prices, for example "Pest Control for $39 — Pay $39 for your first Pest Service and we will throw in Rodent Control for free on initial visit ($249 value)". The free value is the regular price saved for that service on this page ($249 for rodent, $199 for termite inspection); it is not the $359 in Isaac's example. The ad copy (offer line, headline, primary text, with Copy buttons) is behind "Show ad copy" on each concept.
- The "Next 7 days" column is now "7 day forecast" and sits left of Market; both stay pinned when the months scroll.
- The Offer price box is removed from the header; the saved offer price ($39 by default) is unchanged and still feeds every offer. The regular prices stay. The Reset button is replaced by a Regular | Promotion toggle. Promotion lists what is running now (the promotion in each market's current period) with its regular value, the offer price, the dollars off and the percent off, and the lowest offer price. Nothing is written by the toggle. The Reset-to-built-in-calendar button is gone with it.
- UI only, `app/src/integrations/marketing-calendar.js`. No commission, attribution or data changes.

## 2026-12-18 — Content Calendar: promotion side of the price toggle
Per Isaac: the Promotion side is laid out like the Regular side — one box per service (Pest, Rodent, Mole, Mosquito, Termite) — but holds the promotion price, and under each box shows the dollars off and percent off against that service's regular price (blank when no regular price is set or the promotion is not lower). The running-promotions summary from the earlier version is removed.
- Promotion prices are saved with the year as `promoPrice` (per service). A promotion's first-service price is the promotion price of its lead service (Pest for "pest + free X" offers, the named service for "X only"); a service with no promotion price falls back to the saved offer price ($39), so nothing changes until a price is typed. Empty box = fall back.
- Offer lines, headlines, primary text and concepts all read the same price, so changing Pest's promotion price updates them. Per-promotion price overrides, where they exist, still win.
- UI and saved-calendar field only, `app/src/integrations/marketing-calendar.js`. No commission, attribution or data changes.

## 2026-12-18 — Marketing tabs: year arrows right-aligned
Per Isaac: the year arrows on the Content Calendar tab sit at the right end of the Marketing tab bar. The arrows are shared by the Marketing tabs that use a year, so they move together. UI only, `app/src/reporting/config-panels.js`.

## 2026-12-18 — Promotion library: plain list
Per Isaac ("do the plain list"): on desktop the promotions under the season boxes are one table, a row each: Promotion (type and title), What the customer gets, Regular → offer with dollars and percent off (a bundle shows its monthly rate and first-service price), Best for, and an Ad copy button that opens the offer line, headline and primary text under the row. Holiday shows the occasion in place of Best for. On a phone the cards stay (no sideways scrolling). Prices are the same saved prices as before. UI only, `app/src/integrations/marketing-calendar.js`.

## 2026-12-18: Content Calendar promotion library is editable
- Removed the season description line under the season boxes (cards already say it).
- Added "+ Promotion" under each season/holiday list and an Edit button per row (admin only, desktop only): shape, service, free/bundled service, Best for (Occasion for holidays), Remove.
- Edits are stored with the year's saved calendar as `lib[boxId]`; the first edit copies the built-in list so nothing else changes. Years never edited keep the built-in promotions. No commission or attribution logic touched.

## 2026-12-18: Promotion library: ad copy removed
- Per Isaac ("we dont need any of that"), removed the Ad copy / Hide copy button and the offer line, headline and primary text panel from every promotion row and phone card in the library. The generators stay for the calendar's own deal copy; no other behavior changes.

## 2026-12-18: Marketing "Spend" sub tab retired
- Per Isaac ("we have the quickbooks tab and we also have it all under media plan"), the Spend tab is removed from the Marketing sub tab bar. A saved or bookmarked Spend view opens the QuickBooks tab instead; the "Set office splits" and "Open the Spend tab" links now go to QuickBooks.
- Nothing is deleted: the Spend worksheet code and everything it saved stay in place and every number that reads it (CAC, Metrics, Media Plan actuals) is unchanged. Worth confirming that nothing is still typed only there (per-rep wages, a monthly incentives figure) before the code is removed.

## 2026-12-18: Dashboard tile footers show short figures
- Per Isaac, the old figure in each tile's "vs …" footer is shortened (208.9k, 1.1m) so it is no longer cut off in the narrow cells. Only dollar and count figures of 1,000 or more are shortened; percentages, ratios and small numbers are unchanged, and the hover title still shows the full figure. The big number on the tile and the % change are untouched.

## 2026-12-18: Pest AI source list (CSV export on Auditing)
Per Isaac: a list for Pest AI of every opportunity, what its source is, and what it should be. Auditing → Source check gains "Pest AI source list (CSV)" (admins, like the rest of Auditing). One row per Pest AI opportunity; phone and FieldRoutes customer ID only, no names or emails.
Rules applied (all Isaac's, none new): last touch (not last paid); the source freezes at the sale, so a touch after it does not count; it opens again only when the customer won, cancelled and won again (the newer sale freezes it); an active customer's source is never updated (Door to Door included once they have cancelled and re-signed); Local Presence, the Voice AI line, PestBooker and "not a lead" are not a source.
OUR READINGS, to confirm: (1) the freeze date is FieldRoutes' sold date matched by phone or email, because the app's Pest AI file does not keep the day a card entered Sold (adding it means a change to netlify/ghl-contacts-sync-background.js, code-owner review); (2) an opportunity with no sale yet is compared to its latest real touch; (3) Pest AI's source changes are only recorded from Nov 25 (reset Nov 30), so an opportunity created before Nov 30 is Medium confidence; Sold with no FieldRoutes sale found is Low ("Confirm"). A plan already active when the opportunity opened, with no newer sale, is "Leave".
Read only: nothing is written to Pest AI, FieldRoutes or Supabase. Tested on made-up cases only (normal, changed after sale, Local Presence last, won again after cancel, active customer, Sold with no sale, open); not run against live data.

## 2026-12-18: Pest AI source list: freeze = Sold move or initial completed, validated by FieldRoutes
Per Isaac: the source freezes on the day the opportunity moved to Sold OR the initial service was completed, and the FieldRoutes completed initial is the validation for the Sold move. The list now freezes on the earlier of FieldRoutes' sold date and its initial-completed date (the app does not store the day a card entered Sold, so the sold date stands in for it). A Sold card with no completed initial in FieldRoutes is "Confirm" (not validated); a plan with a sale but no completed initial yet is flagged and drops to Medium confidence. New column: Initial completed (FieldRoutes). Everything else as in the earlier entry; tested on made-up cases only.

## 2026-12-18: Pest AI source list moved under the Lead flow table
Per Isaac: the Pest AI source list download now sits under the Lead flow table on the Marketing Dashboard as "Lead flow · attribution check" (Download list (CSV)), and is removed from Auditing → Source check. Same file and rules as the earlier entries; only where the button lives changed.

## 2026-12-18: Best ZIP opportunities: most popular packages and add-ons
Per Isaac: under Best ZIP opportunities, show the most popular package and add-ons, built on ticket items because the CRM is being broken out into base plans plus ticket items over the next couple of months.
- Scope: the ZIPs shown in the table above (top 10, or all when "Show all" is on; follows the office picker). Active subscriptions only.
- Packages: the plan's service type as FieldRoutes holds it today (count, share of active subs, average ACV). Several are still combined service types, so it reads messy until the CRM split is done; nothing is guessed or split apart here.
- Add-ons: ticket items from the add_ons table on those active subscriptions that have not been removed (count, attach % of active subs, average recurring amount). It fills in as add-ons are entered in FieldRoutes; with none it says so.
- Read only; no scoring or other numbers change (the ZIP score is untouched). Tested on made-up subscriptions and add-ons in the demo.

## 2026-12-18: Best ZIP opportunities: top add-ons per ZIP (replaces the popular packages and add-ons tables)
Per Isaac: most popular add-ons BY ZIP, inside the Best ZIP opportunities table, and the separate Most popular packages / add-ons table is removed. New column "Top add-ons": up to three add-on ticket items (add_ons table, not removed) most common on that ZIP's active subscriptions, as "Name (count of subscriptions)". A ZIP with none shows a dash; it fills in as the CRM is broken out into ticket items. Packages are no longer shown. The ZIP score and every other number are unchanged. Tested on made-up data in the demo.

## 2026-12-18 — Media plan: daily budget under each Facebook month
- Isaac: Facebook runs on a per-day budget in Ads Manager (chose option B). Facebook's plan line and its office rows now show a small accent "$X/day" under each monthly box (month ÷ days in that month); the year column shows the average per day (year ÷ days in the plan year).
- Monthly stays what is typed and saved; daily is display only, so no stored data or calculations change. Add a channel to `DAILY_CH` in `marketing-plan.js` to give it the same view (e.g. Google Ads). Not shown on Actuals.

## 2026-12-18 — Scorecards: inactive reps only show in months with recorded work
- Isaac: a rep who has gone inactive (e.g. one marked inactive but still listed for January) should show in the months where scores/1:1s were recorded, and fall off in the months after.
- `scorecard-board.js`: a rep who is inactive now is listed in a month only if something is saved for them in it (scorecard, audited call or written 1:1). Before, any month earlier than their `inactive_at` month listed them even when empty. Months with saved work still show them (counted as active then); months from the inactive month on show them only if work exists, marked Inactive and uncounted. No data changed.

## 2026-12-18 — Media plan: Month's budget and Left to spend pinned under the month header
- Isaac: freeze the Month's budget row, move Left to spend directly below it, and freeze that too.
- `marketing-plan.js`: the Left to spend / Over budget row now sits right under Month's budget (it was after Total spend). Both rows are marked `data-mkp-pin` and follow the page down with the month header (`_mkpHeadFollow` moves them by the same amount as the header, so they stay stacked under it). Display only; no numbers changed.

## 2026-12-18 — Media plan: shading swapped on the pinned rows
- Isaac: Left to spend is shaded, Month's budget is not. Display only.

## 2026-12-18 — Media plan: no see-through gaps around the pinned rows
- Isaac: rows behind showed through gaps around Month's budget while pinned. Moved rows lose their collapsed table borders, so each pinned cell now paints its own colour 2px past its edges (the first row also reaches up to the month header), and the pinned rows draw their column lines as inset shadows instead of table borders. Display only.

## 2026-12-18 — Media plan: Cost per lead card shows actual spend, leads and cost per lead
- Isaac: automate cost per lead as spend ÷ leads from the Pest AI (GoHighLevel) integration, trailing 12 months by default, using whatever months exist when there are fewer than 12.
- `mkpCplActuals(per, year)` (marketing-plan.js): per channel, QuickBooks spend and app lead counts over a window: Trailing 12 months (default; closed months only), Year to date, the previous year, or one month. Spend counts from months with spend loaded, leads from months with leads, and the cost per lead only from months with BOTH, so a month missing one side cannot skew it. The card shows how many months had both.
- New columns on Cost per lead: Actual spend, Actual leads, Actual cost / lead (green at or under the plan's cost per lead, amber up to 25% over, red above). A "!" beside a channel flags months with spend but no leads, or leads but no spend. Channels that share an app channel (the two Google Ads lines) show the actuals on the first line. Per-job channels (ElectGen) show spend only. Phone shows the actual under the channel name.
- Leads are the app's lead count (one per paid touch, deduped 30 days per channel, last touch not applied), so a second channel's touch is a lead for that channel too; sales, revenue and close rate still go to the last touch. The plan's own cost-per-lead default is unchanged (it still uses mkpHist). No stored data or commission logic changes.

## 2026-12-18 — Pinned tab bars cover the side gutters
- Isaac: scrolling the Media Plan, the edges of the content showed beside the pinned tab bars on the left. The bars are fixed to the content column's width, so the few pixels of page margin (and cards that sit slightly wider than the bar) were uncovered. The pinned Reporting tab bars (core.js), the Executive P&L bar and the Retention frozen block now carry the page colour 48px past each side with a box-shadow, so the bars sit over everything. Display only.

## 2026-12-18 — Media plan: bold line above Left to spend
- Isaac: a bold line on top of the Left to spend row (the pinned rows draw it as an inset 2px shadow, since table borders do not travel with them). Display only.

## 2026-12-18 — Lead flow: Cost / lead, CAC $ and CAC % (by channel, month and office)
- Isaac: add cost per lead and CAC by channel to the Lead flow table, and break each channel down by office there; the Media Plan's Cost per lead table may then go. (The Channel metrics card is no longer on the Media Plan, removed earlier today, so the office breakdown lives here.)
- Lead flow · by month: three more metrics in the toggle: Cost / lead, CAC $, CAC %. Cost reads red when high. Range and All channels use only the months that have spend loaded.
- Lead flow · pipeline: four new columns on the channel rows, their By month rows and their By office rows: Spend, Cost / lead, CAC $, CAC %, plus the All total.
- Definitions: spend = QuickBooks spend as the Marketing tab allocates it (offices from the office split); cost per lead = spend ÷ leads shown in the same row; CAC $ = spend ÷ Bookings (new sales, last touch; the cost per job the old Channel metrics showed); CAC % = spend ÷ Revenue. CAC needs the channel tied to a FieldRoutes source, so Unmapped and untied channels show a dash. No stored data or commission logic changes.

## 2026-12-18 — Lead flow pipeline: simpler columns
- Isaac: drop the Sold, Lost and No contact columns (Lost / No contact are read from the pipeline bar: hover a segment for its count and share, click it for the contacts; the legend above the table lists every stage with its count). Bookings becomes "Pending / serviced" (FieldRoutes accounts whose initial is serviced or pending; hover a number for the serviced / pending split) and Lead → Booked becomes "Lead → Serviced" (same rate, which already counted pending accounts). The by-month grid buttons are renamed the same way.
- Column order is now: Channel, Leads, Where they are in the pipeline now, Pending / serviced, Lead → Serviced, ACV, Revenue, Spend, Cost / lead, CAC $, CAC %. The Sold stage still shows as a segment of the bar (it is a Pest AI stage); only the column is gone. No stored data or commission logic changes. CAC $ is still spend ÷ pending / serviced.

## 2026-12-18 — "Lead → Booked" renamed "Lead → Serviced" everywhere
- Isaac: anywhere the app says Lead → Booked it should say Lead → Serviced (the rate already counts a serviced or pending initial). Display text only: Media Plan lever and tooltips, Cost per lead card, Marketing Dashboard tables and metric lists, Lead flow (headers, buttons, CSV header "Lead to Serviced"). Internal keys such as the plan's `close` field are unchanged, so saved plans are untouched.

## 2026-12-18 — Lead → Serviced is Pending / serviced ÷ Leads everywhere
- Isaac: the calculation should be pending/serviced ÷ leads, matching the new name. The Media Plan, Marketing Dashboard and CSV rates already were new sales (initial pending or serviced) ÷ leads. The Lead flow pipeline table and by-month grid used a cohort rate (the leads that landed in a month and later booked, matched by phone / email). They now use the row's own two columns, Pending / serviced ÷ Leads, so each row reads straight across and ties to the rest of the app. The cohort calculation is no longer shown (its code is left in place, unused).
- Fix to my earlier hover text: the "serviced · pending" split on Pending / serviced was reading a counter that counts both. FieldRoutes cells now carry `sd` (sales whose initial is serviced), so the hover shows serviced = sd and pending = the rest.

## 2026-12-18 — Lead flow: attribution check is a button, not a table
- Isaac: drop the "Lead flow · attribution check" card; put an "Attribution check ↓" button beside the contacts export arrow on the Lead flow · pipeline header. Same CSV as before (auditPestAiSourceListExport).

## 2026-12-21 — GoHighLevel sync keeps stage moves; exact Sold dates; speed to lead
- Isaac: record the day an opportunity moved to Sold (exact attribution freeze) and get speed to lead.
- `netlify/functions/ghl-contacts-sync-background.js` (code-owner path, needs Isaac's review): each stored opportunity keeps its stage history `[when, stageId]` (oppRow [9]), dated by GoHighLevel's `lastStageChangeAt`, capped at 16 entries. On first sight the current stage is dated straight away, so every card sitting in Sold today gets its exact Sold date on the first run after deploy; stages in between are not known and are not invented. Two moves inside one hourly sync keep only the later. The leads file gains opp column [10] (`[date, HH:MM, stage index]`, UTC) and `movesFrom` (when tracking started). No GoHighLevel writes; file grows a little.
- Attribution check (auditing.js `psaBuildSourceList`): freeze date now uses the recorded move to Sold when there is one (the latest Sold entry between the opportunity opening, or the cancel before a re-won sale, and 14 days after the FieldRoutes sold date); otherwise the sold date still stands in. The completed initial still wins when earlier. CSV gains "Freeze date from" and "Moved to Sold (Pest AI)".
- Lead flow · pipeline: new "Speed to lead" column after the pipeline bar on channel, month, office and total rows: median minutes from a lead opening to its first stage move, for leads opened after `movesFrom` only (earlier leads are not timed). Hover: share worked within 5 min and an hour, share not worked after a day. Green ≤5 min, amber ≤1 h, red above. Shows a dash until the new sync is deployed.

## 2026-12-21 — QuickBooks: safer auto-assign, and projected spend from Pest AI leads
- Isaac: auto-assign QuickBooks lines where the app can get it right (he places the rest), and project spend for providers billed after the month from GoHighLevel leads × a cost per lead typed per provider (optionally per office), replaced by actuals once the charge is booked into the month.
- Auto-assign (`_spqClassify`, after every existing rule): the same vendor written another way as one already picked (letters only, LLC / Inc / .com dropped, must match exactly one provider), a memo that names a vendor (the payee map / auto rules), or a memo matching a FieldRoutes source. Each says "auto ·" in the How column so it can be checked and overridden with the existing picker.
- Projected spend (`spqProjCfg`, `spqProjectedMonth`): QuickBooks tab card "5 · Projected spend from Pest AI leads" (admins edit): provider, cost per lead, per-office rates, the month's leads, and the status: Projected $ (leads × rate) while QuickBooks has nothing for that provider in the month, or Actual (QuickBooks) with the difference against leads × rate once booked. Google Ads, Local Services and Facebook are not offered (they bill as they spend).
- Where it counts: `mklMonth` adds projected dollars to the provider's channel and office cells (marked `.proj`), so cost per lead, CAC and the Media Plan's actual-spend columns include it; Lead flow shows such spend in the accent colour with an asterisk and a note. The QuickBooks allocation table and the controller CSV are unchanged (still QuickBooks only, to the cent). Leads with no office add to the channel only. Projections apply only to months that have QuickBooks lines.

## 2026-12-21 — Lead flow: early cancels and LTV : CAC by channel and office
- Isaac: cancel rates by channel and office, and yes, LTV / CAC.
- `mklRetentionIdx` (marketing-lean.js): Office Staff new sales from the last 24 months (renewals, upsells and non-sale services out), whatever the initial's status, so a sale cancelled before its first service counts. Early cancel = cancelled within 90 days, of the sales at least 90 days old (shown once there are 10). Yearly cancel rate = cancels ÷ customer-years active; expected life = 1 ÷ that rate, capped at 5 years; LTV = average annual recurring value × life (revenue, not margin). A group needs 30 sales and 5 cancels for its own rate, otherwise it borrows its channel's (an office) or the company's (a channel) and the hover says so.
- Lead flow · pipeline: two new columns at the end, Early cancel and LTV : CAC (LTV ÷ the row's CAC $), on channel, month, office and total rows. Red when LTV : CAC is under 1x; no other threshold is set (no benchmark invented). Hover shows the full working. Nothing stored; no commission logic touched.

## 2026-12-21 — Lead flow: data health line, and cost per lead read against the plan
- Data health card at the top of Lead flow for the page's period: Spend placed (QuickBooks dollars with a provider, projections left out), the projected dollars if any, Leads on a channel (Pest AI leads not Unmapped), Sales with a source (FieldRoutes sales not Unspecified / Unmapped), and the day stage moves started. Green ≥95%, amber ≥85%, red below. Display only.
- Cost / lead in the pipeline table is coloured against the Media Plan's typed cost per lead for that channel (the page's year), same colours as the Media Plan's Cost per lead card (green at or under, amber up to 25% over, red above). Channels with no typed cost stay uncoloured.

## 2026-12-21 — Overview: Active ARR by branch bar squared off, white labels
- Isaac: square corners on the Active ARR by branch bar, and white percent labels on every segment (the light green and light blue ones were black). Display only.

## 2026-12-21 — Overview: Active ARR table colours only Attrition, Net and Book growth
- Isaac: every other column reads black. Attrition · 12 mo, Net · 12 mo and Book growth keep their green / red against the other branches; Active ARR, Share, Customers, New ARR and the sales columns are plain black. Display only.

## 2026-12-21 — Snapshot download resumes instead of hanging
- Isaac: "Downloading snapshot" gets stuck near the end on most refreshes. The download waited 45s on a stalled socket, then started the whole file over (3 tries) with the bar frozen.
- `_downloadSnapshotBlob` (snapshot-loaders.js): 45s for the first byte, then a 12s gap counts as stalled; up to 5 tries, each resuming from the bytes already received with an HTTP Range request (Storage answers 206; a full 200 starts over cleanly; resume is switched off if the browser is decoding gzip on the fly, since offsets would not line up). A stream that ends short of its length now retries instead of handing back a cut file. The bar shows "Reconnecting (n of 5)". Same data, same caching; the paged fallback is unchanged.

## 2026-12-21 — Market bar: industry news refreshed daily; speed to lead hidden until there is data
- Isaac: "can this refresh daily? ANYTHING related to pest control space that is relevant. M&A deals, quarterly earnings".
- New `netlify/functions/market-news.js` (code-owner path, needs Isaac's review) + `/api/market-news` redirect in `netlify.toml`: fixed public feeds only (Google News search RSS for pest-control M&A, Rollins / Orkin / Rentokil / Terminix earnings and results, the private players, the industry; Rollins' SEC filings from EDGAR). Headline, publisher, date and link only (no article text copied), last 45 days, relevance-filtered, de-duplicated, tagged M&A / Earnings / SEC filing / Industry by its headline. No input taken, no secrets, nothing stored. The CDN keeps an answer up to 12 hours, so it refreshes at least daily.
- Market bar (market-watch.js): "All" shows how many headlines arrived in the last 7 days; the open panel keeps the quarterly takeaways and adds "Industry news · Updated daily" with All / M&A / Earnings / SEC filings / Industry filters, each headline linking out.
- Lead flow · pipeline: the Speed to lead column is hidden until at least one lead has been timed (it appears on its own once the new GoHighLevel sync has recorded stage moves).

## 2026-12-21 — Providers billed the month after: charges counted in the month they pay for
- Isaac: Facebook charges through the month (QuickBooks is current-month spend), but DoLead bills at the start of a month for the month before, so December's DoLead charge is November's spend and has to be backed into November.
- Card 5 on the QuickBooks tab gets a "Billed the month after" switch per provider (on by default when a provider is added there). `spqAllocMonth`: for those providers, a charge dated in month M is counted in M−1: this month's charge moves out to last month, and next month's charge comes in (shown on the line: "charged Jan '27, counted here"). The month with no next-month charge yet (the current one) is projected by card 5 (leads × cost per lead) until that charge lands, then the actual replaces it. The tab header says how much moved in and out, so the total still traces to QuickBooks. A "this charge only" pick on a moved charge keeps its own month's key. Providers not marked are unchanged.

## 2026-12-21 — Lead flow: data health moves into the Lead flow header
- Isaac: drop the separate data health card; put its figures to the right of the Lead flow title. Same three figures (spend placed, leads on a channel, sales with a source) and the projected dollars when there are any; the "stage moves since" note is dropped.

## 2026-12-21 — Seasonal curve: no bold line above Total spend
- Isaac: drop the heavy rule above Total spend on the Seasonal curve table again; the row keeps its normal thin border. Display only.

## 2026-12-21 — Early cancel on serviced customers; LTV : CAC on one Office Staff baseline
- Isaac: early cancel should only count jobs that booked (initial service completed), and LTV is hard to judge per channel for new channels, so use the Office Staff LTV as one baseline against each channel's acquisition cost.
- `mklRetentionIdx`: the cohort is Office Staff new sales with the initial COMPLETED (initial done in the last 24 months); each customer's clock starts at the initial service (sold date if a completed initial has no service date). Early cancel = cancelled within 90 days of the initial, of those serviced 90+ days ago. Life and LTV use the same cohort.
- Lead flow: LTV : CAC = the all-Office-Staff LTV ÷ the row's CAC $, on every row (so it compares acquisition cost only). Early cancel stays each row's own. Hover text and headers updated.

## 2026-12-21 — LTV : CAC switches to a channel's own LTV once it has enough history
- Isaac: use the Office Staff baseline for now, but swap to each channel's actual LTV : CAC once there is enough data.
- `mklRetentionIdx` marks a group `ready` when it has its own cancel rate and at least MKL_OWN_MIN (100) serviced customers, MKL_OWN_CX (10) cancels and MKL_OWN_YRS (50) customer-years in the last 24 months. Lead flow uses the row's own LTV when ready, an office falls back to its channel's own when the channel is ready, otherwise the Office Staff baseline. Own figures carry a small "OWN" tag; the hover says which LTV was used and what it takes to switch. Thresholds are constants in marketing-lean.js.

## 2026-12-21 — QuickBooks tab: Assigned charges condensed by FieldRoutes source
- Isaac: instead of one long table of assigned charges, a condensed table by FieldRoutes source he can click into for the charges behind it.
- `spend-ledger.js`: the Assigned section is one row per channel or bucket (the "Counted as" label: each FieldRoutes source / channel, the Google pool, Agency, Wages, Incentives, Left out): charges, amount, share of the assigned dollars, the offices its dollars went to (top three) and the latest charge date, largest first. Click a row to open its charges in the same table as before (same pickers, same saved rules); Expand all / Collapse all. A search or a bucket filter opens every matching row. Phone shows the same groups as tap-to-open blocks. Not assigned yet stays a full charge list. Display only; nothing recomputed.

## 2026-12-21 — Spend pacing card on the Marketing Dashboard (option A)
- Isaac: December is far over plan; build option A of the pacing mockup.
- `mkpPacingCard` (marketing-plan.js), placed under the Market bar on the Dashboard. Always the CURRENT month. Per channel: plan (Media Plan via mkbBudgetOf), spent so far, a bar (spent / where today's pace lands / plan tick), lands at, vs plan, pace now, daily to land on plan, status (Cut now = lands >10% over plan, Watch = over, On plan, Under = >10% under). Header: plan, spent so far, lands at, and the all-channel daily that lands the paced channels on plan.
- Spent so far: Facebook / Google Ads / Local Services from the platforms' own spend this month (/api/ad-spend); providers billed after the month from Pest AI leads × cost per lead (QuickBooks card 5); everything else from QuickBooks charges so far (no pace projected for those, they bill as they go). Pace = spent so far ÷ the share of the month gone (calendar average). Agency fees are left out. Display only; QuickBooks still settles the month.

## 2026-12-21 — Calls tab redone around decisions
- Isaac: redo the Calls tab for high-level decision making (from the Calls mockup: A's scorecard with C's exceptions and hour grid).
- `mktgCallsView`: (1) Needs attention: the three sources costing the most, each with the step to fix and its dollars. (2) Calls by source: headline figures (revenue at risk, missed not returned, first response in 5 min, worst two-hour block) and one row per source joining Plaibook's calls, speed and lead-source reads: calls, answered %, missed, leads reached %, in 5 min %, close rate, revenue at risk, fix first; ranked by revenue at risk. (3) The missed-calls hour grid. (4) The old tables under a collapsed "Detail". (5) Source mapping unchanged.
- Revenue at risk = the larger of missed calls and unreached leads × the source's close rate (Plaibook's, else sold ÷ leads) × ACV (FieldRoutes new revenue ÷ new sales for the month, else Plaibook revenue ÷ sold). An estimate, labelled so. Fix first = whichever of answer rate and reach is below goal and loses more people; speed to lead when both are on goal. Goals in MKC_GOALS (answered 90%, reached 80%, 5-min response 50%) are placeholders until Isaac sets them. Nothing stored; nothing feeds pay.

## 2026-12-21 — Spend pacing: "Pacing for", header as cards
- Isaac: rename Lands at to Pacing for (header and column), drop the "To land on plan" header figure, make the header figures cards, and drop the description beside the title (it is now the title's hover). The per-channel "Daily to land on plan" column stays. Display only.

## 2026-12-21 — Media calendar: a channel's year total is typeable
- Isaac: the agency's PPC forecast is an annual number only, so the year column must take a typed total and re-spread the months.
- Each channel line's year cell in the Media calendar is an input (Projections, admins). Typing the year's dollars sets all twelve months in the line's current shape (the goal's shape if the line is empty), rounded to dollars with December taking the rounding, saved as typed months (underlined, so the seasonal curve no longer moves them; "back to curve" still resets). Office rows already had a typed year.
- Channels in the plan: ticking a source adds it as a line (checked in the demo). On localhost test mode nothing is saved, so a ticked channel drops off the next time the shared settings reload; on the live site the pick saves with the plan.

## 2026-12-21 — Media Plan: one Projections | Actuals switch for the whole page

- A single Projections | Actuals switch now sits next to the year arrows (top right) on the Media Plan tab and flips the entire page (`state._mkpMode`).
- Projections shows only projected figures: the Actual spend/revenue/bookings tiles that sat in the top cards are gone from that view.
- Actuals swaps the top cards to Actual spend, Actual new revenue, Actual bookings, ROAS and CAC % · cost per job (plan figures as the sub-line), and Wages shows its actual rows.
- Removed the separate Projected/Actuals switch inside the Wages card and the old switch in the Pulse box; the page-level switch replaces both. No calculation changed.

## 2026-12-21 — Calls tab rebuilt (the A + C mockup)

Per Isaac: "having a pulse on calls, answer rate, connection rate (of forms ...), In 5 min can just be speed to lead number. And then yeah close rate which is serviced initial appt in field routes."
- Top: five numbers with a 14-day trend under each. Calls in and Answer rate are Plaibook's inbound sales-queue calls (as before). Leads reached = of the leads that did not arrive as a phone call (forms, messages), the share Plaibook marks `contacted`. Speed to lead = of those Plaibook could time, the share answered inside 5 minutes. Close rate = FieldRoutes new Office Staff sales with the initial serviced ÷ Pest AI leads (mklMonth `sd` ÷ leads, the Lead flow table's numbers, last touch).
- Daily grid, last 14 days, the same five rows coloured against goal. A day's close rate = that day's serviced new sales ÷ that day's leads.
- One table with By source | By rep. By source groups by the Lead flow channels (call and lead names → FieldRoutes source → channel). By rep: calls answered, leads worked (Plaibook `workedBy`), speed to lead, close rate = the rep's serviced initials (FieldRoutes sold by) ÷ leads worked.
- Goals are typed on the tab by an admin (admin rule `callGoals`). Answer 90 / reached 80 / 5 min 50 stay as placeholders until typed; close rate has none, so it is uncoloured until a goal is set.
- Needs attention, revenue at risk, missed calls by hour and the old tables moved under Detail; Source mapping stays.
- Server (code owner): `plaibookCalls` adds `forms`, `reps` per month and `days` (last 28) from Plaibook; closed months already held get only these new reads once. `mklMonth` rep cells now carry `sd`.
- Open question for Isaac: Plaibook's `contacted` is "someone reached the customer", not strictly "an inbound text after the form or an inbound call". Plaibook has no inbound-text field on a lead, so this is the closest defensible read.

## 2026-12-21 — Media Plan: Media plan box hidden on Actuals; YTD in the top cards

- On Actuals the Media plan box (the levers, or the "What actually happened…" line that replaced them) is gone; it is the plan's input, so it shows on Projections only.
- A YTD button sits at the end of the month row under the seasonal curve (above the Media calendar). The cards then read year to date: plan figures are each month × the share of it that has passed (the same "plan to date" the Actual spend card already used), and actuals are the months so far. Clicking a month goes back to that month. Disabled before the year starts. No calculation changed.
- (same day) The YTD button moved to the top right of the seasonal curve, beside its label, so the month row lines up with the curve again (per Isaac: "bump the YTD option to the top right").

## 2026-12-21 — Media calendar totals (Actuals): Marketing spend % and CAC %

- "Spend ÷ revenue" renamed **Marketing spend %** (per Isaac): actual marketing spend (QuickBooks, media + fixed) ÷ actual new revenue, all channels. Same math as before.
- New **CAC %** row under it, all in: actual marketing spend + wages and incentives (Spend tab, mklMonth `labor`, as the CAC % card counts them) ÷ the same actual new revenue.

## 2026-12-21 — Dashboard lens button: "All"

- The dashboard's Me · My Team · All Sales Reps (All Office Staff, All Technicians) button now always reads **All** (per Isaac: "just change all sales reps to all"). Only the button text changed; card titles still name the department, and who can see what is unchanged. Shared indicators code, not `dashp`.

## 2026-12-21 — View the app as: a random real user per role

- Per Isaac: "randomly select a user every time i view rep as a random rep that HAS that role type so i can still see real data" and "we can get rid of the view as rep option".
- Each role in the View-as menu now opens the app as a random active user with that role (the person preview: their name, id, teams and data). A role nobody has falls back to the old role-only preview on your own account. The hover says how many users it picks from.
- The "View as a person…" list and search under the roles are gone.
- The View-as pill gets an **Another** button: a different random user with the same role; Back to Admin still returns to where you started.

## 2026-12-21 — Media Plan: seasonal curve $ | %, an Actuals seasonal curve, and the mode switch keeps your place

- Seasonal curve card gets a **$ | %** switch (per Isaac: "toggle between $ amounts and % amounts both on the projections table and the actuals table. Keep the projections table with the CAC % on there"). % = each line ÷ that month's new revenue (the goal on Projections, the actual on Actuals); New revenue in % is its share of the year. CAC % stays in both views.
- Actuals now has its own seasonal curve card: actual share of the year, new revenue (FieldRoutes, all channels), marketing spend (QuickBooks, media + fixed, the Media calendar's Actual line), wages and incentives (Spend tab), total spend and CAC %.
- The Projections | Actuals switch keeps your place: the card at the top of the screen (by its title) is put back at the same spot after the switch.

## 2026-12-21 — Loyalty RIDDCOIN out of acquisition cost

- Per Isaac: "loyalty commissions dont count at all towards wages here for acquisition costs." The Spend tab's wages table was already Inside Sales only; the RIDDCOIN line of incentives (rcIncentivesMonth) still counted adds to Loyalty reps' wallets. It now counts Inside Sales reps (rep_office, rep_office_lead) only, so Loyalty incentives no longer reach CAC, the Media Plan's actual wages & incentives, or By rep labor.
- Typed company incentives and QuickBooks charges tagged Incentives are one number each and are not split by department: type only acquisition incentives there.

## 2026-12-21 — Loyalty RIDDCOIN back in acquisition incentives (reverses the entry above)

- Per Isaac: "Loyalty incentive budgets are based off of inside sales so what I'm really doing is just reallocating some of the budget I can spend for the inside sales department and I'm giving it to the loyalty department." Loyalty reps' RIDDCOIN counts in acquisition incentives again (rcIncentivesMonth: every Office Staff pay role, as before).
- The rule now: Loyalty WAGES/commissions never count toward acquisition cost (Spend tab wages table, Inside Sales only); Loyalty INCENTIVES do, because they come out of the Inside Sales incentive budget.

## 2026-12-21 — Market bar: industry news only

- Per Isaac: "get rid of those and just show industry news with those tabs." The Market bar no longer shows the takeaway cards (Leads, Speed and price up front, Door-to-door, Price increases, Insurance and fleet). Closed, it steps through the latest industry headlines (‹ ›, each a link); open, it is the Industry news list with the All / M&A / Earnings / SEC filings / Industry tabs, plus the next Rollins earnings date. "All · N new" counts headlines from the last 7 days.
- Headlines that only match "Rollins" through sports (Ryan Rollins, NBA) are dropped from the list.

## 2026-12-22 — One CAC % on Actuals

- Per Isaac: the Actuals seasonal curve read CAC % 77.5% for 2026 while the CAC % card read 80.3%. The card uses each month's Marketing dashboard numbers (mklMonth: every QuickBooks marketing dollar, projected arrears bills and channels not in the plan included, ÷ Office Staff new revenue, renewals and upsells out); the table used the Media calendar's channel lines (QuickBooks spend of the plan's channels ÷ new revenue of every channel row).
- The Actuals seasonal curve (every line) and the Media calendar's Marketing spend % and CAC % rows now use the card's basis, so all three agree. The Media calendar's channel rows and Total spend lines are unchanged (they stay QuickBooks by channel).

## 2026-12-22 — Seasonal curve: "Total acquisition costs"

- Per Isaac: "Change Total Spend back to Total Acquisition Costs." The seasonal curve's sum of marketing spend + wages + incentives is named Total acquisition costs again (Projections, Actuals and the phone card). The Media calendar's Total spend (fixed + variable marketing) keeps its name.

## 2026-12-22 — What the spend bought (Actuals): "Lead → Serviced"

- Per Isaac: the "Close rate (sales ÷ leads)" line is Lead → Serviced. Renamed; same math (new sales with the initial pending or serviced ÷ Pest AI leads), the app's Lead → Serviced everywhere else.

## 2026-12-22 — Actuals: What the spend bought folded into the seasonal curve; Acquisition cost ÷ revenue row removed

- Per Isaac: "marketing spend per sale rename to marketing CAC then also add wages per sale and then ... add that into the seasonal curve table instead." On Actuals the What the spend bought card is gone; the seasonal curve table gains New sales, Leads, Lead → Serviced, Marketing CAC (marketing spend ÷ new sales) and Wages per sale (wages ÷ new sales, admins only), on the same basis as the CAC % card (each month's Marketing dashboard numbers). They read the same in $ and %.
- Per Isaac: "get rid of the acquisition cost / revenue row at the bottom of wages & incentives." Removed (CAC % is on the seasonal curve).

## 2026-12-22 — Media by office card removed (for now)

- Per Isaac: "just remove it for now, I don't need the visual." The Media by office card under the Media calendar is no longer shown. Office planning is unchanged: office dollars inside each channel's rows, and shares, demand index and flight weights on the Offices card. The card's code (offSplitCard) stays so it can be put back.

## 2026-12-22 — Media calendar totals: "Actual revenue · paid channels" removed

- Per Isaac. The Totals block keeps Total spend (plan, actual, difference), the New-revenue goal with its actual (all channels), Marketing spend % and CAC %.

## 2026-12-22 — Actuals seasonal curve reordered; ACV and CAC per sale; "Projected marketing spend"

- Per Isaac ("re order these to make this table cleaner ... add ACV as well"): four labelled sections. What came in (Leads, New sales, Lead → Serviced); What it was worth (New revenue, ACV = new revenue ÷ new sales, Share of the year); What it cost (Marketing spend, Wages, Incentives, Total acquisition costs); How efficient (Marketing CAC, Wages per sale, CAC per sale = total acquisition costs ÷ new sales, the card's cost per job, CAC %). Same basis as the CAC % card.
- Media calendar: the pinned "Month's budget" row is renamed "Projected marketing spend" (per Isaac). Same numbers.

## 2026-12-22 — Content Calendar: one Feb column, start days per cell
- Per Isaac: "get rid of the Feb 1-14 and Feb 15-28 breakout and just do Feb to be consistent" and a way to "get specific on days we want to start campaigns within the months". The grid is 12 months; any cell can carry a start day (dropdown → Starts: 1st / 8th / 15th / 22nd / Other day). The month before carries on until the day before; the cell shows the day in its corner and its colour splits at that day.
- Saved years with the 13-slot Feb split fold automatically: Feb takes the second half's focus from the 15th when the halves differed (so Jan 1 – Feb 14 / Feb 15 on read exactly as before). Built-in calendar: mosquito from Feb 15. Promotion library: February is winter to the 14th, spring from the 15th.

## 2026-12-22 — Calls tab: "Close rate" (serviced ÷ leads) renamed Lead → Serviced
- Per Isaac ("close rate here should be lead to serviced"): the pulse tile, goal input, daily grid row and the source/rep table columns that divide serviced initials by leads now read "Lead → Serviced". Plaibook's own close rate columns (sold ÷ qualified) keep the name.

## 2026-12-22 — Calls tab: cards line up and open their gap; Inbound vs outbound table
- Per Isaac: "make all these cards align and let me drill down into each of these ... i want to see the gaps for those specific metrics with the leads creating the gap". The five cards are equal width with the trend on the bottom edge; clicking one opens a panel under the strip: how far the month is from its goal ("short of goal by N"), where the shortfall comes from (by source with each source's total and gap rate; by rep / hour / wait), and the calls or leads behind it (phone numbers only, no names).
  - Calls in / Answer rate → missed sales-queue calls, with the time to our first call back (or "Not yet").
  - Leads reached → form and message leads Plaibook does not mark contacted.
  - Speed to lead → timed leads whose first response took over 5 minutes, with the wait.
  - Lead → Serviced → every Pest AI lead this month matched to Office Staff sales on the same phone sold on/after it: serviced, booked waiting on the initial, sold without an appointment, or not sold by Pest AI stage.
- Server (code-owner, plaibookCalls.js): new `gaps[ym]` lists for this month and last month (Plaibook `list`, split by date halves under the 200-row limit; call backs = first outbound call to the number after the miss, read up to a week past the month); `months[ym].outCalls` (outbound calls by source) and `months[ym].conv` (form/message leads on the Sales page by source: had an inbound sales conversation vs reached only by an outbound one, each with sold).
- Per Isaac ("calls out, calls in, and conversion by outbound calls and conversion by inbound calls ... higher conversion if we get THEM to call US back"): an "Inbound vs outbound" table under By source. Sep 1 – Dec 15 2026 (Plaibook, Sales page form leads): leads with an inbound sales conversation and no outbound one sold 34.5% (243 of 705); reached only by our outbound call 14.9% (256 of 1,716); both 37.7% (49 of 130). Caveat recorded: a lead who calls back is likely more ready to buy, so this is association, not proof outbound-to-callback causes the lift; and only calls Plaibook links to a lead are counted.

## 2026-12-22 — PR #170 (Content Calendar New | Current) merged into rep-game-plan with the one-Feb calendar
- #170 was built on the old Feb 1-14 / Feb 15-28 grid; merged on top of the month grid with start days. The Current calendar starts with no start days either (mccBlank clears `d` and `pd`), and a cell with no focus never shows a start day. engine/latest.json kept at main's (the PR only changed its build time).

## 2026-12-22 — Media Plan Actuals: seasonal curve table identical to Projections
- Per Isaac: "when i switch to actuals, the seasonal curve table should look identical to this one but instead of editable seasonal curve boxes it shows the actual amounts". Actuals now has the same seven rows in the same order (Seasonal curve, New revenue, Marketing spend, Wages, Incentives, Total acquisition costs, CAC %); the curve row is each month's actual share of the year's new revenue, read-only. $ | % works the same.
- The rows added on Dec 22 (Leads, New sales, Lead → Serviced, ACV, Marketing CAC, Wages per sale, CAC per sale) moved to a "What the spend bought · actuals" card in that card's usual spot, so nothing was lost.

## 2026-12-22 — Open PRs #154, #155, #156, #170 merged into rep-game-plan (Isaac merges the PR)
- #170 Content Calendar New | Current: merged; Current starts with no start days (see above).
- #155 Office pay, inactive reps stay while accounts are open: merged as is.
- #156 Office feed red flags / Chargebacks = settled only: merged onto main's newer one-line account rows (flags show as a red row with the reason across the row). Chargebacks shows only accounts taken back in a backend run; ones waiting still show in Pending backend (dashpOfficeBackend reads lock + chargeback). No flags on Chargebacks or Sales history.
- #154 Accounts tables pinned header, "Customer ID": merged onto main's phone card layout (ph-stack); on phones the inner scroll box is turned off so the page scrolls as usual. Still "Cust ID" (not in the PR's scope): Auditing sale columns, the office pay column header, and the CSV export (on purpose).

## 2026-12-22 — Media Plan: cost per lead month by month
- Per Isaac: "turn this into a month over month table just like we have up above and i can input the cost per lead for these channels, Default to using historical month over month data for those channels and also include all the same channels i have selected from the media calendar table."
- The Cost per lead card is now Channel | Year | Jan–Dec | Leads, one row per Media calendar line in its order, with Leads bought and Blended cost / lead under it.
- Each month reads, in order: the cost typed for that month (mix[].cplm[i], lsaCplm[i]); the cost typed in the Year box; that calendar month's actual cost per lead in the history window (QuickBooks spend ÷ Pest AI leads, shaded); the window's average. Per-job channels (ElectGen) read the same way per job. The cost rise on scaling applies on top as before.
- mkpCalc buys leads month by month (each month's spend ÷ that month's cost), so Leads bought, jobs, projected revenue and ROAS follow the monthly costs. The actual spend / leads / actual CPL columns and the period picker are gone from this card (the month figures replace them); the phone layout is unchanged.

## 2026-12-22 — Media calendar: fixed market budgets per channel, with Rebalance
Per Isaac: "I have fixed amounts for each market im wanting to put in so i understand this may be above or below 100%. what would be the best way to be okay with that and then have like a rebalance option".
- Typing a market's yearly dollars under a channel now fixes that market at those dollars (saved as `oxD[channel][market]`), spread over the months in the channel's own shape. No other market moves. Clearing the box un-fixes it. A month typed on its own still wins for that month.
- Markets not fixed share whatever is left of the channel (never below $0).
- When any market is fixed, a line under the channel shows "Markets $X of the channel's $Y", over/under by how much and %, and two buttons: "Rebalance markets to $Y" (keeps each market's share of what was typed, turns the split into shares, clears the fixed dollars) and "Set channel to $X" (budget-based plans only; scales the channel's months to the markets' total, the difference comes out of Left over).
- Old saved splits (`ox` shares) read the same as before.
- "Office -6" (and any "Office -N") is no longer offered as a market. It's a phantom FieldRoutes office with a negative ID (2 subs, both Charleston-area customers), the same kind as Office -1 / -7 already stripped elsewhere.

## 2026-12-22 — Media Plan: "Marketing budget" vs "Allocated marketing spend"
Per Isaac ("what is the difference between marketing spend at the top with seasonal curve table, and then projected marketing spend? Should that be allocated marketing spend?"). The two rows were two different numbers under near-identical names:
- Media calendar's top row (was "Projected marketing spend") is the BUDGET: new-revenue goal × the spend ÷ new revenue lever, fixed costs plus the media pool. Renamed "Marketing budget".
- Seasonal-curve table's "Marketing spend" row (and its phone row) is what the Media calendar actually places on channels (fixed + every line). Renamed "Allocated marketing spend".
- Over budget / Left to spend is still Marketing budget − Allocated. The "Projected marketing spend" tile (allocated vs the budget) and Actuals' QuickBooks "Marketing spend" keep their names. Labels only; no numbers change.

## 2026-12-22 — Media calendar: Google Local Services year box is typeable
Per Isaac: "google local services yearly amount is fixed and it shouldnt be it should be just like everything else". The LSA row's year cell was display-only while every channel's year box could be typed. It now takes a year amount the same way: spread over the months in LSA's current shape (the goal's shape when empty), last month takes the rounding, saved as typed months (lsaD).

## 2026-12-22 — Cost per lead: 2026 month-by-month history outranks the year box
Per Isaac: "for the cost per lead table, lets use 2026 data for the channels where we can where we can use the month over month cost per lead information instead of the yearly column". A month's cost per lead now reads: typed month > that calendar month's actual (QuickBooks spend ÷ Pest AI leads; for 2027 the window is Jan–Nov 2026 plus Dec 2025, the last closed December) > the year box > the window average. Before, a typed year box overrode the history months. Year boxes already typed stay saved and now fill only the months without history.

## 2026-12-22 — Fort Myers (FieldRoutes office 21) in the office baseline
Per Isaac: he added Fort Myers to the RevHawk integration and wants to allocate Media Plan budget to it. RevHawk has no Fort Myers rows yet (it replicates nightly), and the app's `offices` list only grows when a sync sees an office. Office 21 = Fort Myers is now in the sync's OFFICE_NAMES baseline (and the two server copies), so the next RevHawk sync after deploy (every 5 minutes) inserts it into `offices`, and the Media calendar offers it as a market right away. Its customers and revenue follow once RevHawk replicates the office.

## 2026-12-23 — Spend pacing table: % used, New revenue, ROAS
Per Isaac: "instead of the pace vs plan just do % used"; "the pace now lets get rid of that and the vs plan and add new revnue and then do a ROAS column"; "and get rid of the daily to land on plan". Columns are now Channel · Plan · Spent so far · % used (spent ÷ plan, bar to 100%, amber past 90%, red past 100%) · Pacing for · New revenue · ROAS · Status. New revenue = the Marketing dashboard's month (mklMonth: Office Staff, initial pending or serviced, renewals and upsells out) by last-touch channel; ROAS = new revenue ÷ spent so far.
Also per Isaac ("can you not see the difference in charges between google ads and google local services?"): the platform split is there (Dec MTD: Google Ads $29,802, Local Services $7,495 from /api/ad-spend), but when platform spend has not loaded yet the card silently fell back to QuickBooks, where Google is one charge (all of it landed on Google Ads, LSA $0). The card now says so in a line under the header while platform spend is loading or failed.

## 2026-12-23 — Media calendar: YTD on the title row, Actuals like Projections, one seasonal curve table
Per Isaac:
- "bump this YTD button in the same row where it says media calendar": YTD moved from the seasonal-curve strip to the Media calendar's title row.
- "have the actuals table just match the projections one but just show actual spend instead of projected spend ... have a button where i can click to see the differences for those months and offices inside of the channels too": Actuals now show one row per line with its actual spend in place of the plan (a line with no actuals of its own, as the Marketing budget, keeps its plan). A "Show differences" button on the title row brings back plan / Actual / Difference / Actual revenue and lets each channel open to its offices: each office's plan share, its actual spend (mklMonth office × channel cell, QuickBooks allocated by branch) and the difference to date.
- "I like that table just consolidated down to one table": the seasonal curve table carries the What the spend bought rows (Leads, New sales, Lead → Serviced, ACV, Marketing CAC, Wages per sale, CAC per sale) under a section heading, on Projections and on Actuals. The separate What the spend bought · actuals card is gone. Projections' rows: leads = calendar spend ÷ each line's cost per lead; new sales = those leads × each line's Lead → Serviced rate + Organic (last 12 closed months × growth, at the plan's contract value, spread by the curve).

## 2026-12-23 — Seasonal curve: Incentives per sale, CAC $, CAC % at the bottom
Per Isaac: "under what the spend buys, include incentives per sale and the CAC per sale can just be CAC $ and you can bump CAC % down under that table too." On Projections and Actuals: an Incentives per sale row (incentives ÷ new sales) after Wages per sale; "CAC per sale" renamed "CAC $" (same figure); CAC % moved from under Total acquisition costs to the last row, under CAC $ (same figure). No numbers change.

## 2026-12-23 — Seasonal curve: "Allocated marketing spend" back to "Marketing spend"
Per Isaac: "under seasonal curve ... change allocated marketing spend to Marketing spend." Label only (desktop row, phone row, Marketing CAC tip); same figure (what the Media calendar places on channels).

## 2026-12-23 — Best ZIP opportunities: 2yr+ column dropped, add-ons ranked 1–3
Per Isaac: "drop the 2yr+ column and then the top add ons just ranke them from 1-3 in that column." Display only: the 2yr+ % column is gone (2yr+ share still weighs 10% in the score, unchanged); Top add-ons lists the ZIP's three most common add-ons as 1., 2., 3. on their own lines, with the count of active subs moved to the hover.

## 2026-12-23 — P&L tab: open month by default, Metrics $ / % and By month / By office, Margins and bottom P&L Indicators folded in
Per Isaac:
- "for P&L you can default it to show the current month as open im fine with that": the Year / Month pickers offer the open month ("December · open") and default to it when QuickBooks has entries for it; the last closed month otherwise. YTD and Trailing 12 still count closed months only.
- "under metrics ... have a toggle between $ and % and then you could get rid of the margins table": the Metrics card has a $ / % toggle ($ default). $ shows M&S, auto/fuel, tech wages, merchant fees, COGS, gross profit, OPEX (new row), G&A, selling, marketing, EBITDA, adjusted EBITDA and net income in dollars; % shows each ÷ revenue. The separate Gross Profit % and Marketing % rows fold into the toggle. The Margins card is removed (its figures are the % view; its ÷ job rows were already in Metrics).
- "add a toggle at the top where we can look at MoM OR by office for the current month so we can consolidate that table down too": Metrics has By month / By office. By office is the P&L Indicators layout (office columns, full income statement, G&A lines) for the month or YTD picked at the top, with each office's % column on when % is chosen. The separate P&L Indicators card at the bottom is removed.
Display only; no figure is computed differently.

## 2026-12-23 — P&L Metrics: toggles right-justified
Per Isaac: "right justify the by month and by office and the $ and % toggles to the right hand side." By month / By office and $ / % sit at the right end of the Metrics header (after the month-view filters), in both views.

## 2026-12-23 — P&L Metrics: By office shows every office for the current month; All months dropdown dropped
Per Isaac: "the by office view should show all the offices for the current month" and "you can drop the all months dropdown in the metrics table." The Year / Month pickers always offer and default to the current month ("December · open"), even before QuickBooks has entries booked to it. By office lists every office with QuickBooks entries in the year (the full office list if none yet), not only offices booked in the picked month; an office with nothing booked shows $0. The Metrics card's All months / single-month dropdown is gone: desktop shows the 12 months; a phone shows the month picked at the top.

## 2026-12-23 — P&L tab: label column widened; Fort Myers as its own office
Per Isaac ("under unit economics youll see the left column is cut off, same on recurring book with ACV"): the label column of the office-column cards is 250px (was 200px) so "CAC (selling cost ÷ new account)" and "ACV (ARR ÷ active accounts)" fit.
Fort Myers added to the P&L office list. Before, its FieldRoutes book and any QuickBooks lines fell into the hidden Corporate column. Recurring Book and Unit Economics now list every office with a FieldRoutes book even before it has QuickBooks accounts, so its ARR stays in the RIDD column.
Open for Isaac (no change made): the Recurring Book counts every recurring sub sold and not cancelled by month end, serviced or not; Overview Active ARR counts status Active, no cancel date, initial serviced. That is the gap between the two ARR figures. See the Dec 23 audit notes in chat.

## 2026-12-23 — Recurring Book month-end ARR: serviced only (ties to Overview Active ARR)
Isaac picked "Serviced only" for the P&L Recurring Book. Before: every recurring sub sold and not cancelled by month end ($38.87M at Dec), so ~$1.0M of active subs whose initial isn't done (pending, no appointment, initial cancelled while the sub stays Active) counted. Now: a sub enters the book in the month FieldRoutes' initial_service date falls (the same "serviced" test as Overview Active ARR), leaves it in the month it is cancelled (any reason), and a sub that is no longer Active but has no cancel date is left out (as the Overview does). At the current month end the book equals Overview Active ARR (FieldRoutes check via RevHawk, Dec 23: Active + initial completed + no cancel date = $38.06M vs Overview $38.09M). Active accounts follows the same rule. Test: app/test/putis-book.test.js.
Also decided (no change needed): open month stays the default and shows as is — costs are partly booked, toggle back to the prior month for closed figures; negative CAC shows the raw number; Office sales = new sale with initial pending or completed, renewals out — the Overview already uses that rule (FieldRoutes' 5,911 Office Staff subs this year includes 611 one-time services and renewals of existing customers, which the Overview leaves out).

## 2026-12-23 — P&L cards keep their saved layout position through toggles and month changes
Per Isaac: "when i click on the by office tab, it moved the metrics table up to the top again ... no matter what happens with the toggles, they also save in the same positions." A saved layout knows a card by its title when it has no layout name; By office titled Metrics "Metrics · <month>", and Recurring Book / Unit Economics carry the month in their titles, so a toggle or a new month made them unknown cards that fell back to the built-in order. Each now has a fixed layout name: Metrics (both views) = "h:metrics" (the name the By month card already had, so a layout saved in By month still applies); Recurring Book = "h:recurring book"; Unit Economics = "h:unit economics" (new names, without the month: re-save the P&L layout once).

## 2026-12-23 — Overview Active ARR by branch: offices across, Unit Economics and Recurring Book rows folded in; both cards off the P&L tab
Per Isaac: "i like the unit economics table a lot. Can you take a look at the table we have on the overview tab and add whatever metrics we dont have there ... and then you can get rid of it on the P&L tab", "same thing with the recurring book", and "if you need to swap the offices to the column headers instead, you can so it all fits".
- The table is transposed: offices across (with their colour), a Total column, one metric per row. Click a metric to sort the offices by it; the owner admin drags a metric onto another to move it (same brScoreCols rule, now a row order).
- Added rows: Active accounts and ACV (today's serviced book, the rows behind Active ARR); New accounts, Renewals, Renewal ARR Δ, Churned ARR (FieldRoutes, P&L unit-economics rules); Revenue ÷ account, EBITDA ÷ account, CAC, Marketing ÷ new, LTV, LTV ÷ CAC, CAC payback (QuickBooks, P&L formulas). All period figures are the trailing 12 closed months. QuickBooks rows show only for roles that see the P&L tab (admins). Total = the company, Corporate costs included, as the P&L's RIDD column was.
- Not added, already there in another form: ARR (Active ARR), Net new ARR (Net · 12 mo), Churn / month (Attrition · 12 mo). Note New ARR · 12 mo counts ARR first serviced in the window; New accounts counts subs sold in it (the P&L's rule), so the two are not the same population.
- Recurring Book and Unit Economics cards are no longer drawn on the P&L tab (code kept).

## 2026-12-23 — Office Staff add-on upsells: no false "revenue mismatch", office filled in
Found tracing Sean's Interior Flea upsell on #186047 (sale 61231, captured 8:10 MT and on the TV board). Isaac: "yes fix any gaps you found there".
- revhawk-sync CRM auto-verify compared the add-on's own value ($220) with the whole plan's contract value ($1,785.44) and stamped revenue_mismatch, overwriting the add-ons sync's "verified at its own value". Now, for an Office Staff upsell (queue_type office) whose plan (parent_subscription_id) is on the customer: verified, contract value = the add-on's own value, lifecycle fields read from that plan. Technician and Sales Rep add-on rows are unchanged — tech pay reads crm_contract_value, and that work belongs to the other developer (open question for Isaac: tech add-on rows carry the PLAN's contract value after this check).
- fieldroutes-addons-sync: the embedded recurring ticket can lack officeID, so add-ons (and their upsell sales) got no office. The plan's officeID is used when the ticket has none, and an existing unpaid Office Staff upsell row with no office gets it filled on the next run.
Also seen: add-on #187242 (German Roach Control, $240) is credited to a FieldRoutes login with no app account — data, not code (link the user).

## 2026-12-23 — TV board names add-ons credited to logins with no app account (PestBooker)
Per Isaac: #187242's add-on is credited to PestBooker, RIDD's customer portal where customers add on to their plan ("this one is correct"), and "you can label it as pestbooker on the tv. If there isnt an active account in the app, as long as theres an account in field routes you can label it whatever field routes has as a backup too".
- fieldroutes-addons-sync: a credited login with no app account and no roster name (system logins are kept off the roster) gets its name from FieldRoutes (employee/get) for the upsell row's seller name; existing unpaid unlinked upsell rows with no name are filled on the next run.
- TV board: an app sale with no app account shows its FieldRoutes seller ("Last, First" flipped) instead of "Rep"; PestBooker reads "PestBooker". As a named PestBooker sale it now also stays out of the rate tiles like every other PestBooker sale.

## 2026-12-23 — P&L tab: "Metrics" card renamed "Profit & Loss"
Per Isaac. Both views (By month / By office). Its layout name stays "h:metrics", so the saved position holds.

## 2026-12-23 — Overview Active ARR by branch: cleaner layout (built from the approved mock-up)
Per Isaac ("theres just a ton of info there and i want to make it look a bit cleaner"; on the mock-up: "go ahead and build it for now"):
- Six total tiles under the ARR strip: Active ARR (customers), ACV, New ARR · 12 mo, Net ARR · 12 mo (book growth), CAC · LTV ÷ CAC (admins; others see New accounts · 12 mo), Sales · YTD (office / tech / D2D).
- One view at a time: Book (Active ARR, Share, Customers, Active accounts, ACV) · Growth (New ARR, Attrition, Net ARR, Book growth) · Economics (New accounts, Renewals, Renewal ARR Δ, Churned ARR, then the QuickBooks rows for admins) · Sales (Office, Tech, D2D). The period is said once in the view's subtitle; row labels drop "· 12 mo" / "· YTD". The last view picked is remembered on the device.
- Colour only on Attrition, Net ARR and Book growth; a thin ARR bar on each office's Active ARR. The total column reads RIDD. Sorting and the owner's row order work as before.
No figure is computed differently.

## 2026-12-23 — Overview: view toggle in the branch card's title row; headline cards over the charts removed
Per Isaac: "where it shows the 38 m in the top right, put the book, growth, economics, and sales tabs there" — the Book / Growth / Economics / Sales toggle replaces the ARR total in the Active ARR by branch title row (the Active ARR tile carries the total); the view's period line stays above the table. And "im cool getting rid of those cards above the circle graphs like the active arr, subscriptions serviced, subscriptions active, customers active, and subscriptions cancelled": the five headline cards are gone; their charts stay in the same five columns. On a phone the picker that chooses which column's charts show stays (labels only).

## 2026-12-23 — Overview branch table: Sales view folded into Book
Per Isaac: "get rid of the sales tab and just put it under book". Book now ends with Office / Tech / D2D sales · YTD (the "· YTD" kept on those rows since the rest of Book is today's book). Views: Book · Growth · Economics. A device that last picked Sales opens on Book.

## 2026-12-23 — Overview branch table: period line above the table removed
Per Isaac ("get rid of the book today description here"). Each view's period (Book: today's serviced book, sales YTD; Growth: last 12 months; Economics: last 12 closed months) is now the hover text on its tab; the sales rows keep "· YTD".
Also per Isaac ("under ARR get rid of the orange bars on the book tab ... we dont need that"): the thin bar under each office's Active ARR is gone.

## 2026-12-23 — Overview: date range defaults to This Year; the branch table follows it
Per Isaac: "that all time dropdown should default to Year to date. all metrics should follow that date range drop down", and (asked) book rows = "Whole book today".
- The Overview has its own range (state.reportingDateRangeOv, default This Year = Jan 1 to today); other Reporting tabs keep the shared range, All time by default, so Retention's Contract Length / Rep tables and the rest are not narrowed. The Pulse alert's "last 7 days" link sets the Overview's range.
- Active ARR by branch: Book rows (Active ARR, share, customers, accounts, ACV) are always the whole active book today (an unfiltered pass, cached). Everything over a period follows the range: New ARR (first serviced in it), Net ARR, Book growth (÷ the book the day before it began), sales by who sold (sold in it), and the Economics rows (the months it touches; QuickBooks months not booked add nothing). Attrition: Last 12 months keeps the Retention tab's Trailing 12; any other range = counted cancels in the range among the recurring subs on the books when it began ÷ those subs (50+ subs). All time = from the first sale (no book at the start, so attrition and growth read —). Tile and tooltip labels name the range.
The charts below already follow the range.

## 2026-12-23 — Media calendar: variable-cost lines can be reordered again; running "left after"
Per Isaac: "allow me to rearrange those ... google lsa will get its full budget, then from there ill arrange in order of priority and by the amount they can spend ... so by the time i get down the list i wont have anything left". Up/down arrows on each media line (Projections, editors only) bring back the Dec 14 manual order (removed Dec 17): until one is used the lines list lowest cost per job first; the first move keeps the on-screen order and saves the plan's own order (mix order, Google Local Services at lsaPos, manual: true). Under each line: what is left of the media pool for the year after it and every line above it (red "over the pool" once the lines add up to more). Order changes no dollars.

## 2026-12-23 — Seasonal curve: Total acquisition costs counts what the lines cost when they exceed the budget
Isaac asked whether the curve lines tie to the plan's assumptions (Marketing spend $3.39M for 2027, Marketing CAC $467 on a $750 ACV, the 44% lever). They do tie, except one bug: Total acquisition costs (and CAC % / CAC $ under it) = placed spend + budget left to place + wages + incentives, and when the lines add up to MORE than the budget, "left to place" is negative, so the row fell back to the budget ($2.64M = $6M × 44%, + $960K wages/incentives = $3.6M = 60%) while the lines cost $3.39M. Now an over-budget month counts the lines; a month under budget still counts the unplaced budget (it is still planned spend). Display only; no plan value changes.

## 2026-12-23 — Cost per lead: a 2026 month far off the channel's figure no longer drives the plan's leads
Per Isaac ("dont incorporate the mockup but fix any math related things and keep what we have up to now"). The month-by-month cost per lead (typed month > 2026 month > year typed > average, Dec 23) used every 2026 month as it came, and a few were data quirks: Angi July $1 a lead (~11,500 leads from $11,500), LSA April $1,776, DoLead June $1,061, Service Direct March $1,237. With them the 2027 plan read 59,059 leads; the typed costs buy ~42,000. Now a 2026 month is used only when it is within half to twice the channel's reference (the year typed, else the window's average); otherwise the month falls back to the year / average like a month with no history (shown as "year"/"avg", not shaded). A month Isaac types always wins. Test added (media-plan-base). Leads, new sales, Marketing CAC and the curve's "What the spend buys" rows follow.
The options mock-up (2027-media-plan-options.html) is not built into the app.

## 2026-12-23 — Media calendar: per-day budget under Gravitate and ROR too
Per Isaac: Facebook is being split in Pest AI into the two Meta agencies' sources (Gravitate, ROR) and the Facebook source retired; "the facebook cost/day breakdown i like but can you do this for gravitate and ROR as well". DAILY_CH = Facebook, Gravitate, ROR (name starts with one of them): each month's box carries month ÷ days in month, the year the average per day.
Open (not changed): platform ad spend still maps every Meta row to "Facebook" (adProviderOf), so Actuals for Gravitate / ROR lines need Meta split by ad account / campaign (ROR Main account vs "GRAVITATE |" campaigns).

## 2026-12-23 — Marketing › QuickBooks: New revenue and ROAS on the Assigned table
Per Isaac ("add a new revenue column and ROAS columns here for the same time periods selected"). Each channel row: FieldRoutes new revenue attributed to that channel for the months in view (the Marketing dashboard's rule, mklMonth → ch[channel].cv, summed over the selected month or the whole year), and ROAS = that revenue ÷ the row's QuickBooks charges. Google's pooled row reads Google Local Services + Google Ads. Agency, wages, incentives and left-out rows show —. Total: channel revenue ÷ every assigned charge in view. Phones show both in the row's subline.

## 2026-12-23 — Marketing › QuickBooks: bucket and sort dropdowns removed
Per Isaac ("you can get rid of the bucket and largest dropdowns"). Desktop and phone toolbars keep search, year, month and CSV. The view is no longer narrowed to one bucket or sorted largest-first by an earlier pick (newest first inside each source's charges).

## 2026-12-23 — QuickBooks charges: "only this" picks per charge; Google pool split shown
- Per Isaac ("i need a way to reassign individual charges too ... cameron prymak using one of our ad accounts for recruiting which isnt a marketing expense"): each charge's "Counted as" pick has an "only this" tick. Ticked, the pick is saved for that one charge (qbLineRules / the charge's own agency or left-out reason); unticked it applies to every charge from the payee as before. A charge with its own pick shows an orange border and offers "↩ Same as this payee's other charges" (spqClearLine), which drops its own pick.
- Per Isaac ("is there no way for you to distinguish the costs between the two"): QuickBooks' Google card lines don't say Local Services or PPC unless the memo carries the Ads account's last four. Pooled lines are split the same way the channel totals already are — Local Services takes its platform spend first (capped at what QuickBooks paid Google), Google Ads is the rest. The Assigned table now shows that split under the Google row: each half's dollars, new revenue and ROAS.

## 2026-12-23 — Marketing › QuickBooks: Controller list export
Per Isaac ("i can pass this on at month end before the books close to our controller and just have him go and fix all those charges"). A "↓ Controller list · N" button beside CSV (desktop and phone) downloads controller-reclass-<month|year>.csv for the months in view: every charge booked to marketing that the app counts as wages, incentives or not an acquisition cost, plus any charge with its own "only this" pick — Date, Payee, Memo, QuickBooks account now, Amount, Should be, Note (journal entries flagged). Greyed out when there is nothing to reclass.

## 2026-12-23 — Media calendar: month header and pinned rows hold their place through clicks
Per Isaac ("the channel, marketing budget, and left to spend rows are really glitchy and when i click sometimes it disappears"). The month header and the pinned Marketing budget / Left to spend rows follow the page by an offset set on scroll; every re-render (typing a box, a toggle, a save) rebuilt them at offset 0, so they snapped back to the top of the table until the next scroll. Each render now restores the offset on the next frame and again ~120 ms later; the scroll handler only writes when the offset changes. Checked in demo: scrolled into the table, re-rendered, the header stayed pinned.

## 2026-12-23 — Media calendar: "left after" line under each channel removed
Per Isaac ("we can get rid of the left after description with the channel column"). The move arrows stay.

## 2026-12-23 — Gravitate vs ROR Meta test scorecard (Marketing dashboard)
Per Isaac: "i want to run a fair test between now and march and honestly best performance wins." New card under spend pacing (`mkxMetaTestCard`, marketing-extras.js; layout id `mkt-metatest`). Test window Jan–Mar 2027; December 2026 shown as a baseline until it starts.
- Ad spend: Meta platform spend by ad account (MKL_FB_AGENCY_ACCOUNTS), recruiting/hiring campaigns excluded. Instant-form spend shown as its own row (test is web conversions only).
- Fee: Gravitate's Media Plan fixed-cost line for the month. ROR: none — ROR/Incline is paid the same whether or not it runs Meta (Isaac: "want our meta for no additional costs").
- Leads/bookings/revenue: the agency's own source ("Gravitate | Office", "ROR | Office") plus Facebook leads/sales tagged with the agency in Pest AI. Bookings = new sales, same as other channel rows.
- The call is on cost per booking from ad spend (carries to summer budgets, per Isaac "that retainer becomes more obsolete"); with-fee figure shown beside it. No leader marked until both have 5 bookings.
- Follow-up same day (per Isaac, "misattributed accounts from one source when it should be another will effect this"): Meta spend now goes by campaign name first — "GRAVITATE …" is Gravitate's in any account, else ROR's account is ROR; any other campaign in an agency account is shown as unassigned spend by name, not guessed. Added Meta-reported leads and Pest AI ÷ Meta leads rows. Added a source check: bookings whose FieldRoutes source and linked Pest AI lead disagree (or old Facebook source with no agency tag), with a CSV by customer ID. Verified Dec 1–22 Meta spend against Windsor directly (Gravitate $37,984, ROR $4,907). Test: app/test/meta-test-card.test.js.

## 2026-12-28 — Overview book cards read the whole book, like the branch table
Isaac: "why doesnt the active arr by service not add up to active arr shouldnt those be the same?" With This Year on, Active ARR by Service read $24,175,148 (active, serviced subs SOLD this year: 26,342 subs) while the branch table's Active ARR read $37,894,262 (the whole active book, his Dec 23 pick "Whole book today"). Now the point-in-time cards — Active ARR by Service / by Office, Subscriptions Active, Receivables, Sentricon Watch, Tenure · Active — take an undated pass over the same office filter (shares the branch table's `ov:brBook` cache for All Offices). Flow cards (Cancellation Reasons, Subscription Sources, Agreement mix, One-time, Tenure · Lifetime) still follow the date range. Compare mode unchanged.

## 2026-12-28 — Gravitate vs ROR card: click a number to see what's behind it
Per Isaac: "let me be able to click in and see the opportunties, leads, or bookings producing the numbers we are showing." Each agency's number opens its rows: Leads / Cost per lead / Pest AI ÷ Meta → the Pest AI leads (the existing leads drill-down, with contact); Bookings / Lead → booked / New revenue / Cost per booking → the bookings (the standard sales drill-down); Ad spend / Leads Meta reported / Instant-form spend → Meta's campaigns by month with spend and leads. The rows are the same mklMonth cells the counts come from (the agency's own channel, plus Facebook rows whose Pest AI lead carries the agency's tag). The source-check line gets "See them" beside its CSV.

## 2026-12-28 — Speed sweep, part 1 (Overview switches, kept rows, fewer redraws)
Per Isaac ("from table to table, tab to tab, we can improve performance slightly"; then "yes go ahead on start on those 3 steps"). Measured on the live site first (admin, warm cache, `?perf`): the Overview Book / Growth / Economics switch took ~0.75 s a click (branch table 400 ms, chart data 110 ms, pulse 110 ms, all rebuilt); first open of Marketing 3.3–4.5 s, of which 1.3 s was the Auditing task list (`auditTaskItems`) and 0.6 s its sub-tasks, rebuilt off-render and then redrawing the whole page; Retention 1.2 s a visit.
- `reportingFilters()` keeps `all` / `visible` / `recurring` while the snapshot, hidden service types (by name — Settings flips `is_hidden` in place), excluded sources (by name), branch exclusions/renames and the save counter are unchanged. Before, every call re-filtered 110k rows and the fresh arrays meant every cache keyed on them (Overview `ov:brBook`, the book cards) never hit.
- `reportingScope()` keeps the date-filtered rows while the visible set and range are unchanged.
- Overview: chart data is also kept by its rows + configs + save counter (the fingerprint changed on every on-tab toggle); the branch table's office numbers are kept (`ov:brRows`) keyed on the rows, range, P&L feeds, configs, retention rules key, save counter and day; each render gets copies so sorting never touches the kept ones.
- `deferredMemo` (Auditing tasks, Needs-attention feed) redraws the page only when its list changed (item names + counts), not after every rebuild; their time ceiling is 10 min (was 2) — any change to the data they read still rebuilds them right away. Known limit: a list whose items keep the same names and counts but different rows shows the new rows on the next redraw, not instantly.
- Not changed yet: Retention (memos are already layered; needs a finer live profile before touching), Marketing's own view build (~0.5 s), the Overview pulse card (~110 ms).
- Checked: unit tests, CI, demo smoke (Overview, switches, Marketing, Retention render with no errors). Not measured on live data yet — to measure after the push with `?perf`.

## 2026-12-28 — Gravitate and ROR are lead sources of their own; Pest AI's relabel read as a rename
Isaac: "gravitate has sent us much more than just the one lead. is this updating with the updates pest ai made?" Lead flow showed Facebook 1,182 / Gravitate 1. Cause: no source rule knew "Gravitate | Office" or "ROR | Office", so those labels mapped to no channel and were dropped as not-a-lead, while each card's original "Facebook | Office" source still counted. Also, Pest AI relabelled ~20,800 cards Dec 21–24 (20,505 on Dec 23); with source history on, each relabel would have read as a new lead dated the relabel day.
- GHL_AUTO_RULES: `gravitate` → Gravitate, `^ror` → ROR, ahead of the Facebook rule.
- `_ghlExpandOpps`: a change seen Dec 21–24 2026 from a Facebook/Meta-family label to Gravitate or ROR rewrites the card's original source (no new lead); any other change, and every change after Dec 24, stays a touch of its own (last touch). Test: app/test/ghl-agency-relabel.test.js.
- Not changed: QuickBooks spend still lands on the Facebook channel (the payee is Meta), so Gravitate / ROR rows in Lead flow show no spend; the Meta test card uses Meta's platform spend by ad account instead.

## 2026-12-28 — QuickBooks tab: Channels / Agency / Other, and "Copy for controller"
Isaac: "assign all charges that you can to channels, and then everything else can sit inside Other ... give me a copy link where I can copy those charges, send them to the controller just through email ... make sure marketing stays clean with JUST ad spend."
- The feed is every line booked under Advertising & Marketing and its sub-accounts (journal entries that only move dollars between those accounts are left out, as before). December so far: 151 charges, $168,168.
- One Other bucket replaces Wages / Incentives / Not placed / Left out on this tab; each row still says which kind (Wages, Incentives, Technology, Recruiting, Sellify, not recognised). Wages and incentives still count in CAC exactly as before — only the tab's grouping changed. A charge nothing recognises now sits in Other (was a red "Not placed" table).
- New default: a memo with "| Recruiting" (e.g. "Cameron Prymak | Facebook | Recruiting") is Other · Recruiting whatever the payee's pick; only a pick on that one charge overrides it.
- "Copy for controller" copies every Other charge in the month as an email-ready table (and tab-separated text): date, payee, memo, account now, amount, move to, total. The CSV Controller list now holds the same rows (charges with their own channel pick are no longer on it — they stay in marketing).
- Agency fees stay in marketing (their own tile), not on the controller list.

## 2026-12-28 — Seasonal curve: "Budget not placed yet" row
Isaac: "i just changed marketing spend to 50% but didnt see marketing spend under the seasonal curve update at all." The Marketing spend row is what the calendar places on channels (typed dollars, which stay as typed — "i dont want you to replace anything ill manually do it"); the higher budget showed only inside Total acquisition costs. The unplaced budget now has its own row under Marketing spend when any month has some.
- Same day, second pass (Isaac: "just unassigned at the top still, and then just an other row where thats where I can make sure all costs that shouldnt be in marketing are placed"): a charge nothing recognises stays in the Unassigned table on top again; every non-ad-spend pick (wages, incentives, technology, recruiting, Sellify, other) is one "Other" row in the Assigned table, with the kind on each charge. Copy for controller = the Other row.
- Other is always the last row of the Assigned table, below every attributed channel (per Isaac, Dec 28 2026).

## 2026-12-28 — P&L by office with %: compact dollars so it fits
Isaac: "can you make these decimals so it fits better please and get it all to be optimized." With every office carrying its % of revenue column, the full dollars overran the cells. In that view only (By office + %), dollars read compact ($3.54M, $249K, $8.1K, $650) with the exact figure on hover; each office's name spans its $ and % columns (no separate "% rev" header); the label column is 190px there (250px elsewhere). By month and the $ view are unchanged.

## 2026-12-28 — P&L "By year" view; QuickBooks ledger back to 2024
Isaac: the CEO "is wanting to see prior years too with the current year as like a fixed view", then "can you not go further back into 2024? im fine if you go back further our controller has fixed the books".
- `netlify/functions/qbo-spend-refresh-background.js` (code-owner path — Isaac's review): the P&L ledger and balance-sheet pulls start at 2024 (`QBO_LEDGER_FROM` in Netlify env moves it; never later than last year). The marketing line detail (one Windsor call per month) still starts last year. Earlier years appear after the next QuickBooks refresh.
- P&L Profit & Loss card gets By month / By office / **By year**. By year: the same lines as By month, one column per year with data; the current year pinned beside the labels and shaded, each prior year followed by "<current> vs <year>" (dollars, or points in % view; green/red by whether lower is better). "Same months" (default) sums every year over the months the current year has closed (Jan–Nov now); "Full years" uses each prior year's closed months. Ratios recomputed from each year's summed dollars. Office picker as By month. Point-in-time and drill rows (book counts) are left out.

## 2026-12-28 — P&L lines open into their QuickBooks accounts
Isaac: "can you add the sub tabs that include whats inside of that? IF relevant? For example, the selling expenses, i want to see what we added inside of that to fact check if we are putting the right line items in there."
- By month, By office and By year: every line made of QuickBooks accounts gets a ▸ caret (revenue, M&S, auto & fuel, tech wages, merchant fees, COGS, marketing, selling expense, G&A, OPEX / total expenses, commissions, incentives, housing, each G&A group, other G&A, interest). It opens one sub-line per account, summed over the same months and offices as the line; an office's copy of an account ("…:Atlanta Commissions") is grouped with the other offices' ("… : Commissions · by office"), and hovering a sub-line lists the exact accounts. In % view the sub-lines read ÷ that column's revenue. By office: the caret opens (a click on the name still sorts). Lines that are arithmetic on others (gross profit, EBITDA, net income, adjusted EBITDA) don't open.
- Selling expense = Advertising & Marketing + the "Selling Expenses" group (commissions, MD expenses, BayToast) + Incentive Costs (PUTIS_GROUP); the sub-lines show exactly which accounts land there.

## 2026-12-28 — Cost per completed job is its own card above the Profit & Loss
Isaac: "put the cost per completed job section above the profit and loss table and then the profit & loss is revenue down to net income." By month: a "Cost per completed job" card (completed jobs and every ÷ job row, same months, office picker and change toggle; layout id `h:cost per job`) sits above the Profit & Loss card, which now runs Revenue → COGS → Gross profit → Operating expense → EBITDA → Adjusted EBITDA → Net income. By year drops the job rows too. By office is unchanged.

## 2026-12-28 — P&L: OPEX row removed (By month, By year)
Isaac: "OPEX and G&A are the same thing so just combine those into G&A." The OPEX row is off; G&A (with its account breakdown), Selling Expense and Marketing stay. Note for the record: OPEX was G&A + selling expense (commissions, marketing, incentives) + housing, so its dollars were larger than G&A's. By office keeps its "Total expenses" line (the same figure).

## 2026-12-28 — Attrition Steps: "Initial service only" toggle + Insights at a glance
Isaac: "a toggle to basically turn off all the stipulations and the only thing that really counts is initial serviced … this is really how we look at it from a commission perspective." New button on the Attrition Steps bar switches every optional step OFF for the session (one-time and hidden types, excluded sources, RORs, never started, renewals, replaced, combined, $0, 1-service, take and pay, excluded cancel reasons, ROR churn), exactly as clicking each ON chip would; only "has a completed initial service" and the 🏢 office pick stay. Every cancel counts. Click again to go back to what was set before. The official rules (Configurations) are untouched; Insights follows the toggle and says so in its label.
Isaac: "mock up the insights tab into more digestible information and visuals." Insights now opens on: five tiles (attrition with change vs last year, accounts lost, yearly value lost, share lost in the first year, 30+ days past due at risk), up to four "What to act on" cards, an office bar chart against the company line with each office's mix-predicted tick, a "When they leave" column chart by customer age, and a "Why they leave" bar list of top reasons with change vs last year. Everything is drillable and computed from the same data as before; the old league table and the patterns table sit behind "Show the detail".

## 2026-12-28 — "Initial service only" moved to Step 0
Isaac: "could the initial service only instead be like a step 0 option thats turned off and we can turn it on?" The header button is gone; Step 0 sits at the top of the Attrition Steps list with an OFF/ON chip (OFF by default). Same behaviour as before. While it is on, a "Step 0 · Initial service only ✕" tag shows on the header so it's visible with the steps collapsed.

## 2026-12-28 — Admins see the Admin - Owner's views
Isaac: "have admin views default to showing the exact same views i have as admin - owner." Saved page views (card order, hidden cards, opening date range) for the two full-admin roles, Admin and Admin (also sells), now read and save one set: the one under the owner's own role, falling back to Everyone's as before. A view saved earlier under the other admin role stays stored but is no longer read. The exceptions feed on Reporting, owner-only until now, shows for every full admin too. Permissions are unchanged (admins already pass every permission check); edit rights (view edit mode, ownership, owner-only overrides) stay with the owner.

## 2026-12-28 — Annual review goals show in the rep's own Goals settings
Isaac: "lets add those goals that get added there as the same goals reps can see and set in their settings … Sean Hernandez for example we just set goals for 2027 on his december 2026 annual performance review so i want those to show up for him." My Settings → Goals (and Settings → Goals for admins/partners) now lists the goals written in "Goals for next year" on the rep's annual review: the goal year picked reads the review of the year before (the December 2026 review → 2027 goals), and with this year picked, next year's goals show too once that review exists. Read-only there, with the done ticks as saved on the review: the review stays where goals are set and ticked off (reps can read their own reviews; only leads/admins can write them, per scorecard_meetings policies). The revenue goal and pacer are unchanged.

## 2026-12-29 — RIDDMAS: days lock after their trailing week; admins apply locked RC to wallets
Isaac: "can you give me an option to automatically apply the ridd coin earned? Im just going to pay out on the pending accounts cause a week has passed. Thats how it works is once a trailing week passes the competitions lock".
- A RIDDMAS day (Inside Sales and Loyalty) locks `OFFICE_COMP_TRAIL_DAYS` (7) days after it happens (`riddmasDayLocked`). A day met on sold accounts that are still waiting on service becomes earned once it locks: its RC moves out of "+ pending" into RC earned and the check turns green (cell keeps `lockedPending: true`, tooltip says so).
- Admins get an "Apply RC to wallets" button on each RIDDMAS table once any day has locked (`riddmasApplyRc`). It reads the RIDDCOIN ledger for rows whose reason starts with `RIDDMAS <year> · <Inside Sales|Loyalty>`, pays each rep their locked RC minus what is already there (`riddmasOwed`), shows the list in a confirm first, and writes one `riddcoin_grant` per rep with the locked day numbers in the reason. Clicking again never pays a day twice; days still inside their week are never applied.
- Not automatic on page load on purpose: a ledger write should come from an admin's click, not from whoever opens the page.

## 2026-12-29 — Send Reset Link works for the Creative Director; no more silent email drop
Cam (Creative Director) could not send new reps a reset link: a user manager reads `profiles_roster`, which has no email or last login, so the Edit User box showed a blank email, Send Reset Link said "No email on file", and an email typed in was dropped on Save (the server never lets a user manager change a login email).
- `admin-set-password` gets `mode: 'reset'` (code-owner path, for Isaac's review): `{ user_id }` → the server reads the login email from Supabase Auth and sends Supabase's own recovery email. Only a masked address (`b***@domain`) is returned. A user manager or Director cannot send one to an admin account. Nothing on the account changes.
- Edit User, for a user manager: the Email box is a read-only note ("only shown to admins"), Last app login says "only an admin can see this" instead of a wrong "never", and Send Reset Link calls the server when the view has no email (also covers an admin looking at a profile whose email never copied).

## 2026-12-29 — One set of metric definitions (first pass): METRIC_DEFS, attrition rules, Recurring ACV
Agreed with Isaac item by item:
- **New sale** = new subscriptions, add-ons in, one-time services in, renewals their own bucket. **Revenue** = today's contract value (Peak stays a labelled option). **Sale date** = FieldRoutes sold date everywhere.
- **Recurring ACV** (renamed from ACV) = recurring new plans only. **Multi-Year %** = 18+ ÷ 12+ months, new sales, one-time / Sentricon / renewals out of both sides. **Close %** = Plaibook sold ÷ qualified.
- **Attrition** (headline) = cancelled $ ÷ serviced $ on new sales, 3-day RORs and one-time out, every cancel reason counts, as of today. **Overall Attrition** = the same with RORs in. **Renewal Attrition** = renewals only. A plan cancelled because it renewed onto a new plan is not a cancel. **Book Attrition** = rolling 12 months.
What changed in code:
- `core/metric-defs.js` (new): the definitions, `metricDefTip(id)` for hover text, `openMetricDefinitions(ids)` panel.
- `_attrRevParts(x, opts)`: renewal-replaced cancels kept; `kind` new (default) / renewal / all; `ror` for Overall (else the leaderboard's Count 3-Day RORs toggle, off by default); `isServiced` / `isActive` for the player card's As of. Every caller (leaderboard Attrition %, player card, landing cards, cancel reasons) now reads new sales only.
- Player card Retention tab: its own attrition sums are gone; Attrition (no 3-day ROR), Overall Attrition and Renewal Attrition all come from `_attrRevParts`.
- Annual review Indicators line: built from `indicatorSales()` with the player card's functions (was a separate count from the marketing month data with its own multi-year, ACV and count-based attrition).
- Labels: player card, leaderboard and indicator metric list say Recurring ACV.
Not done yet (next passes): cancel COUNTS still drop the admin's excluded cancel reasons; ACV on marketing, Overview and TV board means other things (new revenue ÷ bookings, Active ARR ÷ accounts) and needs its own name; Book Attrition surfaces not yet rewired.

## 2026-12-29 — Definitions, second pass: Weighted ACV, cancel counts, RORs out, book attrition headline
Isaac: sold-not-started "should never count towards attrition"; other ACVs "can just be Weighted ACV meaning it counts EVERYTHING include one time services"; book attrition headline swap "sure"; and "Same definitions everywhere in the app across rep types" (Sales Reps and Technicians included).
- **Weighted ACV** (new def) = revenue ÷ every sale on the page, one-time in. Every "ACV" label in the app now says Recurring ACV or Weighted ACV by what its math is (checked site by site); per-sale columns say Contract value; Overview's Active ARR ÷ active accounts says **Avg ARR / account**; the Media Plan's assumption says Plan ACV.
- **Cancels**: every reason counts. Never counted: sold-not-started, one-time, renewed onto a new plan, combined subscriptions. The admin's "not attrition" cancel reasons no longer remove rep cancels (Reporting's Attrition Steps keep their own toggles).
- **3-day RORs** are out of attrition and cancel counts by default. The saved `_indicatorRepIncludeRor` (forced on by the old `_repFiltersV2` migration, no switch on screen since Sep 24) no longer decides; `_metricRorIn()` (session, off) does. Overall Attrition shows the number with RORs in.
- **Retention / Overview**: Book attrition · 12 mo is the headline (first, larger); last year, YTD and projected follow.
- Settings → Configurations → Definitions now opens with the agreed sales, rep and attrition definitions (METRIC_DEFS), the same text as the hover tips.

## 2026-12-29 — Company attrition counts every reason; the Netlify derive worker is gone
- Isaac ("make the changes you suggest"): company / office attrition (Retention, Insights, Cohort Waterfall, Overview, Market Watch, intel) now counts every cancel reason, the same as the rep numbers. `_reportingCancelCountsByReason` only honours the saved "doesn't count as attrition" reasons while the Attrition Steps step "Don't count these cancel reasons" is switched ON for the session (official = OFF). Renewal-linked / combined plans and one-time services still never count. Pay (`commission-engine.js`) reads its own list and is not touched.
- Cam: indicator_sales got two sets of rows a few seconds apart every 5 minutes. Cause: two writers. Cloud Scheduler already runs the server job `indicators-derive` at 2-57/5, and the Netlify sync still kicked `derive-worker-background.js` after each run. MIGRATION.md's switch step was "delete the Netlify worker"; done. The sync's kick now gets a 404, which it catches and logs (it shows as `indicatorsError` in /api/sync-status until the frozen sync is ported).

## 2026-12-29 — Retention keeps "Don't count these cancel reasons" ON by default (PE view)
Isaac: PE groups take these steps into account ("lets do that"). On Retention (Attrition Steps, Insights, Cohort Waterfall) the step is ON by default again and can be switched off for the session. Every other page (rep numbers, Overview, Market Watch) counts every cancel reason. All other Attrition Steps (Take and Pay, renewals, merged plans, RORs, $0 pay, one service) are unchanged.

## 2026-12-29 — Media Plan "Channels in the plan" lists hidden FieldRoutes sources too
Isaac: "can you include both visible and hidden sources there? eLocal for example is hidden currently from the last sync but i just made it visible". `spqChannelOptions({ withHidden: true })` lets in sources hidden in FieldRoutes (the sync marks them `fr_visible = false` and `is_active = false`), skipping only renewals, PestBooker and sources gone from FieldRoutes. Hidden ones carry a small "hidden" tag in the picker. Every other caller (Spend assignment, channel tables) still leaves hidden sources out.

## 2026-12-29 — Seasonal curve card: fixed numbers from the assumptions
Per Isaac: "these should all just be FIXED numbers based on the assumptions. We can get in to the allocations on the media calendar table below."
The Seasonal curve card (Plan) now reads only the levers × the curve: Marketing spend = spend share × the month's new-revenue goal (mkpCalc `fxSp`); New sales = goal ÷ Plan ACV; Leads = new sales ÷ Lead → Serviced; Lead → Serviced and Plan ACV are the levers; CAC rows divide by those sales. "Budget not placed yet" is off this card. Before, spend was what the Media calendar placed (typed channel dollars, so Jan $100K vs Feb $83K against a 3%/4% curve) and leads were each line's dollars ÷ its month's 2026 cost per lead (Jan read 9,271 leads / 1,438 sales). Channel allocation, cost per lead and what each line buys stay in the Media calendar. Actuals (QuickBooks spend, Pest AI leads, FieldRoutes sales) are unchanged.

## 2026-12-29 — Marketing Dashboard: Lead funnel (leads → qualified → booked) by channel and market
Per Isaac: "leads, then qualified leads, then booked leads by channel and by market". New card under the tiles, By channel | By market, a row opens into the other.
- Leads = Pest AI opportunities in the period (mkpAllLeads), last-touch channel, the lead's market — the Dashboard's Leads.
- Qualified = of those leads, the ones Plaibook counts qualified (its `qualified` fact), matched by phone within the lead's arrival month. Plaibook's own source names are first-touch and about half carry no office, so they are not used for the split. Server: plaibookCalls writes `qual[ym] = { at, p: [phones] }` for six months (phones only).
- Booked = FieldRoutes new sales in the period (the Dashboard's New sales), last-touch channel and office.
- Qualified % = qualified ÷ leads; Booked % = booked ÷ qualified. Months older than Plaibook's six read no qualified and the card says so.

## 2026-12-29 — Media calendar: each month's budget = the Seasonal curve's fixed Marketing spend
Per Isaac: "under media calendar why is it showing 100k of marketing spend but up on the seasonal curve its showing 81k ... give me projections and fixed amounts and then under media calendar i can use those to build out my budgets."
A month's Marketing budget is now budget × that month's curve share (the Seasonal curve card's Marketing spend); fixed costs come out of it and the rest is the media pool. Before, the pool was (budget − a year of fixed costs) × the curve with the flat fixed costs added back, so low months read high (Jan ~$100K vs $81K) and peak months low. The year total is unchanged. Plans with offices still use the offices' flight calendars (unchanged). Channel dollars already typed don't move; a month whose lines now exceed its budget shows Over budget.

## 2026-12-30 — Paid in full pays as its contract term (no PIF extra)
Per Isaac: "i kind of want to get rid of paid in full commissions and not pay extra on them ... lets just pay normal commission based on contract lengths for paid in fulls."
A paid-in-full account now pays exactly like the same account without the box: the rep's upfront % for its term, the term's backend (12 mo 0% / 18 mo 2% / 24 mo+ 3%, renewals 2%), close-rate revenue, the term's flat renewal amount, and it waits for its backend lock like any account (no longer straight to History). The old PIF path (+5 points, no backend, the PIF renewal amount) is kept behind appSettings.pif_pays_extra === true (off). Rows already paid keep what they were paid. The Paid in Full flag still syncs and shows on the sale. Same change made on the Commission Calculator and the rep pay sheets (column M no longer read).

## 2026-12-30 — Annual review: YTD numbers, section notes behind a note icon
Per Isaac: "we can get rid of the little note boxes and turn them into a note icon on each section ... those numbers on the annual performance reviews should be YTD numbers as well."
The synopsis line under each section (close rate, save rate, audits, Indicators) now covers Jan 1 through today for the current year, and the whole year for a past year (was Jan–Nov). The monthly score boxes still run Jan–Nov, since December is the review month. Each section's notes box is replaced by a note icon at the right of the section; orange when the section has a note, click to open the box. Saved notes are unchanged (same headed paragraphs in the meeting's notes).

## 2026-12-30 — Annual review: Indicators as target bars (Option B)
Per Isaac, picking from three mockups: "i like option b lets roll with that."
The annual review's Indicators section shows one bar per scorecard indicator (Avg initial, Avg recurring, Recurring ACV, Multi-year %, Rec mix, Signed agreement, Auto Pay %): the red / yellow / green range from the scorecard's lines, a dark mark at the rep's YTD number and a dashed mark at the team average (the plain average of the department's active Inside Sales reps who have a number). YTD = Jan 1 through today, or the whole past year; same sales and rules as the monthly Indicators score (scorecardIndicatorStats now also takes a day range). Loyalty keeps its text line until its indicators are worked out. The sales / revenue / attrition line stays under the bars.

## 2026-12-31 — Calls › Lead sources: Plaibook's Lead Source Performance table, on our rules
Per Isaac: "use the data to follow OUR rules ... im open to making it better than what plaibook has if we can based off our rules and flows."
A new card on Marketing › Calls with three views. Lead source performance: channel rows that open into markets (or the reverse) with Leads (Pest AI, last touch), % of leads, Qualified (Plaibook, matched by phone in the arrival month), Qual %, Booked (these leads that became a FieldRoutes new sale, matched sale → latest lead by phone / email, sold that month or the two after, once per lead), Close rate (booked ÷ qualified), Lead → Booked (booked ÷ leads), New sales and Revenue (every FieldRoutes new sale in the month, last-touch channel and office — they tie to spend), Spend (Spend tab), Cost / lead, Cost / sale, ROAS, plus Download CSV. A rate whose bottom is under 5 reads "a of b". Trend: the last six months, one measure at a time, with a small trend line. Unqualified reasons: Plaibook's unqualified reason and its not-sold reason for qualified leads, matched to our leads by phone so each sits under our channel and market. The server's hourly Plaibook pull now also writes those reasons (plaibook_calls.reasons, [phone, reason] by arrival month). Plaibook's own lead-source table stays under Detail for comparison.

## 2026-12-31 — Cohort Waterfall: click a year cell for what drove that cohort-year's attrition

Per Isaac ("i would love if on those individual years, i could click into each of those and get information like that for each cohort", and "i still want to see the tables ... i still need the lists too").

- Clicking a cohort × year cell still opens the same drill modal with the full list of lost accounts (sortable, filterable, CSV). Nothing was removed.
- A summary now sits above the list. It uses the same book and the same Attrition Steps as the waterfall:
  - the cohort's loss rate at that age;
  - every other cohort's rate at the same age (complete years only, cohorts of 50+);
  - the gap in points.
- Breakdown tables, each against the other cohorts at the same age:
  - Cancel reason and Months since first service: share of the cohort lost to each.
  - Office, Rep type, Channel, Service type and Contract: share of the cohort, its loss rate, and the others' loss rate.
  - In year 0 only: first-service month.
- This is read-only and adds no new exclusion. The waterfall's own numbers don't change.

## 2026-12-31: Renewal Retention redrawn as Option A (one bar per start year)

Per Isaac: "lets roll with option a and then we might need to iterate on that".

The numbers are unchanged. Same customers, same comparison: renewed vs reached the end of a first contract and did not renew, from the same start year. Sentricon is still out.

What each row now shows:
- **One bar per start year.** It shows where every customer from that year ended up: still in first contract, left before it ended, never on a contract, reached renewal and renewed, or reached renewal and did not renew. Renewed another way also appears when a type is picked. Each segment is clickable to its customers.
- **A caption under the bar** with the counts, each clickable.
- **Headline reads on the right:**
  - renewal rate;
  - still-here lift (renewed still-here % minus did-not-renew still-here %);
  - extra tenure;
  - extra est. lifetime value.
- **Too few:** when either side has fewer than 30 customers, the reads say "too few".
- **Click the year** to open the full renewed vs did-not-renew numbers, each clickable to its customers: customers, still here, cancelled, avg tenure, stayed after, est. lifetime value. These are the old table's cells, kept for checking.

The layout wraps on mobile, with no horizontal scroll.
