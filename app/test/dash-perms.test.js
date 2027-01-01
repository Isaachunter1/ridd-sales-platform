// Dashboard rules moved into Settings → Permissions (Jan 1 2027): the defaults must equal the old hard-coded rules,
// so moving them opens nothing for anyone.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'permissions.js'), 'utf8');
const load = (overrides) => new Function('state', src + ';return { userCan, PERM_ROLES, PERM_DEFS, isPartnerRole, isOfficeLeadRole };')({ _compExtras: { perms: overrides || {} } });

test('"All (company-wide) view" defaults to exactly the old rule: partners, D2D team leads, office / loyalty leads', () => {
  const P = load();
  for (const role of P.PERM_ROLES) {
    const old = P.isPartnerRole(role) || P.isOfficeLeadRole(role);
    assert.strictEqual(P.userCan('dash_company', { role }), old, role);
  }
  assert.strictEqual(P.userCan('dash_company', { role: 'admin' }), true);
});
test('the Sales Rep / Technician pacer stays admin-only by default', () => {
  const P = load();
  for (const role of P.PERM_ROLES) assert.strictEqual(P.userCan('dash_dept_pacer', { role }), false, role);
  assert.strictEqual(P.userCan('dash_dept_pacer', { role: 'admin' }), true);
});
test('both rows show on the Permissions page and an admin override still works', () => {
  const P = load({ rep_sales: { dash_company: 1 }, rep_partner: { dash_company: 0 } });
  assert.ok(P.PERM_DEFS.some(d => d.id === 'dash_company') && P.PERM_DEFS.some(d => d.id === 'dash_dept_pacer'));
  assert.strictEqual(P.userCan('dash_company', { role: 'rep_sales' }), true);
  assert.strictEqual(P.userCan('dash_company', { role: 'rep_partner' }), false);
});
