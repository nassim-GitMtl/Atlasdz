import assert from 'node:assert/strict';
import { test } from 'node:test';

import { promotionMaxPrice, promotionReferencePrice } from '../src/index.js';

const NOW = Date.parse('2026-12-23T10:00:00Z');
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

test('reference price: the lower of the price and the price before a raise in the last 30 days', () => {
  // No raise: the price itself.
  assert.equal(promotionReferencePrice(399000, null, NOW), 399000);
  // Raised 10 days ago from 300 000: the promotion is measured from 300 000.
  assert.equal(
    promotionReferencePrice(399000, { beforeRaiseMinor: 300000, raisedAt: daysAgo(10) }, NOW),
    300000,
  );
  // Raised 31 days ago: forgotten.
  assert.equal(
    promotionReferencePrice(399000, { beforeRaiseMinor: 300000, raisedAt: daysAgo(31) }, NOW),
    399000,
  );
  // Lowered since the raise: the current price is lower still.
  assert.equal(
    promotionReferencePrice(250000, { beforeRaiseMinor: 300000, raisedAt: daysAgo(5) }, NOW),
    250000,
  );
});

test('a promotion is at least 5 % below the reference price', () => {
  assert.equal(promotionMaxPrice(100000), 95000);
  assert.equal(promotionMaxPrice(59000), 56050);
  assert.equal(promotionMaxPrice(999), 949);
});
