import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBulkDelivery } from './delivery-bulk.ts';

const id = '11111111-1111-4111-8111-111111111111';
function form() {
  const value = new FormData();
  Object.entries({
    targets: JSON.stringify([{ id, version: 0 }]),
    mode: 'enable',
    fee: '450,50',
    collector: 'SELLER',
    confirm: 'yes',
  }).forEach(([key, item]) => value.set(key, item));
  return value;
}
test('bulk activation requires explicit valid targets, fee and confirmation', () => {
  assert.equal(parseBulkDelivery(form())?.input.shippingFeeMinor, 45050);
  for (const key of ['targets', 'fee', 'collector', 'confirm']) {
    const value = form();
    value.delete(key);
    assert.equal(parseBulkDelivery(value), null, key);
  }
  for (const targets of [
    '[]',
    'broken',
    JSON.stringify([{ id, version: -1 }]),
    JSON.stringify([
      { id, version: 0 },
      { id, version: 0 },
    ]),
  ]) {
    const value = form();
    value.set('targets', targets);
    assert.equal(parseBulkDelivery(value), null);
  }
});
test('explicit free delivery is valid; blank optional times stay unchanged', () => {
  const value = form();
  value.set('fee', '0');
  const parsed = parseBulkDelivery(value);
  assert.equal(parsed?.input.shippingFeeMinor, 0);
  assert.equal(parsed?.input.useWilayaRate, false);
  assert.ok(parsed);
  assert.equal(Object.hasOwn(parsed.input, 'deliveryDays'), false);
  value.set('minDays', '2');
  assert.equal(parseBulkDelivery(value), null);
  value.set('maxDays', '1');
  assert.equal(parseBulkDelivery(value), null);
  value.set('maxDays', '4');
  assert.deepEqual(parseBulkDelivery(value)?.input.deliveryDays, { min: 2, max: 4 });
});
test('disable explicitly overrides inherited coverage without a fee', () => {
  const value = form();
  value.set('mode', 'disable');
  value.delete('fee');
  value.delete('collector');
  const parsed = parseBulkDelivery(value);
  assert.equal(parsed?.input.enabled, false);
  assert.equal(parsed?.input.useWilayaRate, false);
  assert.equal(parsed?.input.shippingFeeMinor, 0);
});
