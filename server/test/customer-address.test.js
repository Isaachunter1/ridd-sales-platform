// Customer address for the Loyalty cards (Dec 4 2026): the shape the app reads.
// Run: npm test --workspace server
import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeAddress } from '../services/crm/functions/fetchCustomerAddress.js';

test('street, city, state and zip become one line', () => {
  const a = shapeAddress({ street: ' 12  Example  Ln ', city: 'Atlanta', state: 'GA', zip: '30301' });
  assert.equal(a.line, '12 Example Ln, Atlanta, GA 30301');
  assert.equal(a.street, '12 Example Ln');
});
test('missing parts are left out, not padded', () => {
  assert.equal(shapeAddress({ street: '12 Example Ln', city: '', state: 'GA', zip: '' }).line, '12 Example Ln, GA');
  assert.equal(shapeAddress({ street: '12 Example Ln' }).line, '12 Example Ln');
});
test('no street on file is no address (a ZIP alone is not shown)', () => {
  assert.equal(shapeAddress({ street: '', city: 'Atlanta', state: 'GA', zip: '30301' }), null);
  assert.equal(shapeAddress(null), null);
});
test('every id asked for comes back, null when there is no address', async () => {
  const { shapeAddresses } = await import('../services/crm/functions/fetchCustomerAddress.js');
  const out = shapeAddresses(['1', '2', '3'], [{ customer_id: '1', street: '12 Example Ln', city: 'Atlanta', state: 'GA', zip: '30301' }, { customer_id: '2', street: '' }, { customer_id: '9', street: 'x' }]);
  assert.equal(out['1'].line, '12 Example Ln, Atlanta, GA 30301');
  assert.equal(out['2'], null); assert.equal(out['3'], null);
  assert.equal('9' in out, false);   // a row nobody asked for is not returned
});
