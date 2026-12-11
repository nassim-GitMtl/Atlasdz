import test from 'node:test';
import assert from 'node:assert/strict';
import { orderNextStep } from './order-next-step.ts';
test('only seller-processable states offer a next action', () => {
  assert.equal(orderNextStep('AWAITING_SELLER'), 'ACCEPT');
  assert.equal(orderNextStep('ACCEPTED'), 'SHIP');
  assert.equal(orderNextStep('PREPARING'), 'SHIP');
  assert.equal(orderNextStep('SHIPPED'), 'REPORT_DELIVERY');
  assert.equal(orderNextStep('DELIVERY_REPORTED'), 'CONFIRM_DELIVERY');
  assert.equal(orderNextStep('DELIVERED'), 'DONE');
  for (const status of ['CANCELLED', 'REJECTED', 'EXPIRED', 'DELIVERY_FAILED'] as const)
    assert.equal(orderNextStep(status), 'CLOSED');
});
