import assert from 'node:assert/strict';
import { test } from 'node:test';

import { wayFeeMinor } from './cart-delivery';

const fee = (modes: 'BOTH' | 'HOME' | 'DESK', homeFeeMinor?: number) => ({
  sellerId: 's1',
  available: true,
  shippingFeeMinor: 60000,
  stopDeskFeeMinor: 40000,
  freeShipping: {
    minSubtotalMinor: 500000,
    modes,
    ...(homeFeeMinor === undefined ? {} : { homeFeeMinor }),
  },
});

test('free at the office: home costs only the difference', () => {
  assert.equal(wayFeeMinor(fee('DESK', 20000), 500000, 'STOP_DESK'), 0);
  assert.equal(wayFeeMinor(fee('DESK', 20000), 500000, 'HOME'), 20000);
  // The amount not reached, or a server that does not say the difference: the usual prices.
  assert.equal(wayFeeMinor(fee('DESK', 20000), 499999, 'HOME'), 60000);
  assert.equal(wayFeeMinor(fee('DESK'), 500000, 'HOME'), 60000);
});

test('free both ways, or at home only', () => {
  assert.equal(wayFeeMinor(fee('BOTH'), 500000, 'HOME'), 0);
  assert.equal(wayFeeMinor(fee('BOTH'), 500000, 'STOP_DESK'), 0);
  assert.equal(wayFeeMinor(fee('HOME'), 500000, 'HOME'), 0);
  assert.equal(wayFeeMinor(fee('HOME'), 500000, 'STOP_DESK'), 40000);
  assert.equal(wayFeeMinor(undefined, 500000, 'HOME'), null);
});
