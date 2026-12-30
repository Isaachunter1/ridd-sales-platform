// ┌─ src/core/metric-defs.js ───────────────────────────────────────────────
// │ The ONE place the app's numbers are defined (per Isaac, Dec 29 2026: "I NEED to have the data and definitions
// │ outlined EVERYWHERE in the app and have them all be the same"). Every label, hover tip and the Definitions panel
// │ read from here, so a definition changes in one spot. The code that computes each number names its entry.
// │ Agreed with Isaac item by item, Dec 29 2026.
// └────────────────────────────────────────────────────────────────────────
const METRIC_DEFS = [
  { id: 'new_sale', name: 'New sale', group: 'Sales',
    def: 'A new subscription a rep sold. Add-ons / upsells count as new sales; one-time services count as sales. Renewals are their own bucket and are never a new sale.' },
  { id: 'renewal', name: 'Renewal', group: 'Sales',
    def: 'A subscription whose FieldRoutes source is a Renewal source (Renewal - Loyalty / Inbound / Outbound / Service Pro Upsell). Counted on its own, never as a new sale.' },
  { id: 'sale_date', name: 'Sale date', group: 'Sales',
    def: 'The FieldRoutes sold date decides which day, week or month a sale belongs to, everywhere (reports, scorecards, competitions).' },
  { id: 'revenue', name: 'Revenue', group: 'Sales',
    def: 'Contract value of the sales as FieldRoutes shows it today. Office or tech changes after the sale move it up or down. (Peak, the value as signed plus the service fee, is a separate, labelled option.)' },
  { id: 'new_revenue', name: 'New revenue', group: 'Sales',
    def: 'Revenue of new sales only (add-ons in, renewals out).' },
  { id: 'recurring_acv', name: 'Recurring ACV', group: 'Sales',
    def: 'Average contract value of recurring new plans: new revenue \u00f7 new sales, with one-time services, renewals and add-ons left out of both sides.' },
  { id: 'weighted_acv', name: 'Weighted ACV', group: 'Sales',
    def: 'Revenue \u00f7 sales, counting every sale on the page, one-time services included. Used where a page looks at all of its sales (marketing channels, reports, competitions).' },
  { id: 'avg_arr_account', name: 'Avg ARR / account', group: 'Sales',
    def: 'The active book, not sales: active annual recurring revenue \u00f7 active accounts. (Was labelled ACV on Overview.)' },
  { id: 'cancels', name: 'Cancels', group: 'Attrition',
    def: 'Serviced accounts on the rep\u2019s sales that cancelled, every reason counted. Never counted: sold-not-started accounts (cancelled before any service), one-time services, plans cancelled because they renewed onto a new plan, and two subscriptions combined into one. 3-day RORs follow the Count 3-Day RORs toggle (off by default).' },
  { id: 'multi_year', name: 'Multi-Year %', group: 'Sales',
    def: 'Plans of 18 months or more \u00f7 plans of 12 months or more, new sales only. One-time services, Sentricon and renewals are left out of both sides.' },
  { id: 'renewal_multi_year', name: 'Renewal Multi-Year %', group: 'Sales',
    def: 'The Multi-Year % rule on renewals only: renewals of 18+ months \u00f7 renewals of 12+ months.' },
  { id: 'close_pct', name: 'Close %', group: 'Sales',
    def: 'Plaibook\u2019s sold \u00f7 qualified leads for the rep (Inside Sales). The app shows Plaibook\u2019s number, it does not recount it.' },
  { id: 'attrition', name: 'Attrition (no 3-day ROR)', group: 'Attrition',
    def: 'Cancelled contract value \u00f7 serviced contract value, on the rep\u2019s new sales that received an initial service. Every cancel counts, whatever the reason. 3-day RORs and one-time services are left out of both sides. A plan that was cancelled because it renewed onto a new plan is not a cancel (the customer is still active). Counted as of today. This is the headline attrition.' },
  { id: 'attrition_overall', name: 'Overall Attrition', group: 'Attrition',
    def: 'The same as Attrition, with 3-day RORs counted: everything that received an initial service. One-time services stay out.' },
  { id: 'attrition_renewal', name: 'Renewal Attrition', group: 'Attrition',
    def: 'Attrition on renewals only: renewal plans that received a service and then cancelled \u00f7 serviced renewal plans. Kept apart so renewals do not pull the rep\u2019s new-sale attrition down.' },
  { id: 'attrition_book', name: 'Book attrition \u00b7 12 mo', group: 'Attrition',
    def: 'Company / office level, the headline on Retention and Overview: counted cancels in the last 365 days \u00f7 the subscriptions on the books a year ago. On Retention it follows the Attrition Steps in force, which by default leave out the cancel reasons marked "doesn\u2019t count as attrition" (the PE view); each step can be switched off, and Step 0 Initial service only turns them all off. Everywhere else every cancel reason counts.' },
];
const METRIC_DEF = Object.fromEntries(METRIC_DEFS.map(d => [d.id, d]));
// The hover text for a number: "Name — definition".
function metricDefTip(id) { const d = METRIC_DEF[id]; return d ? d.name + ' \u2014 ' + d.def : ''; }
// The Definitions panel: every entry, grouped. ids (optional) puts those first and marks them.
function openMetricDefinitions(ids) {
  const want = new Set(ids || []), overlay = el('div', { class: 'modal-overlay', 'data-metric-defs': '1' });
  const shut = () => { overlay.remove(); document.removeEventListener('keydown', onKey); }, onKey = (e) => { if (e.key === 'Escape') shut(); };
  overlay.addEventListener('click', (e) => { if (e.target === overlay) shut(); }); document.addEventListener('keydown', onKey);
  const groups = [...new Set(METRIC_DEFS.map(d => d.group))], muted = { color: 'var(--text-muted)' };
  overlay.append(el('div', { class: 'card w-full max-w-2xl my-8 overflow-y-auto', style: { maxHeight: 'calc(100vh - 64px)', padding: '18px 20px' } },
    el('div', { class: 'flex items-center gap-2 mb-3' }, el('h2', { class: 'text-lg font-bold flex-1' }, 'Definitions'),
      el('button', { type: 'button', class: 'text-2xl leading-none', style: muted, 'aria-label': 'Close', onclick: shut }, '\u00d7')),
    el('div', { class: 'text-[11px] mb-3', style: muted }, 'One definition per number, used everywhere in the app.'),
    ...groups.map(g => el('div', { class: 'mb-3' }, el('div', { class: 'text-[10px] uppercase tracking-widest font-semibold mb-1', style: muted }, g),
      ...METRIC_DEFS.filter(d => d.group === g).sort((a, b) => (want.has(b.id) ? 1 : 0) - (want.has(a.id) ? 1 : 0)).map(d => el('div', { 'data-metric-def': d.id, class: 'py-2', style: { borderTop: '1px solid var(--border)', background: want.has(d.id) ? 'var(--card-2)' : 'transparent', padding: '8px 6px' } },
        el('div', { class: 'text-[13px] font-bold' }, d.name), el('div', { class: 'text-[12px]', style: { lineHeight: '1.45' } }, d.def)))))));
  document.body.append(overlay);
}
