import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductSubmission } from '@atlas/contracts';
import { productListing, normalizeProductSearch, type ProductListOffer } from './product-list.ts';

const submission = { status: 'APPROVED', productId: 'product' } as ProductSubmission;
const offer = (status: ProductListOffer['status'], stock = 4, id = 'one'): ProductListOffer => ({
  id,
  productId: 'product',
  status,
  availableQuantity: stock,
  priceMinor: 10000,
  rowVersion: 1,
});
test('only approved offers with available stock count as on sale', () => {
  for (const [status, state] of [
    ['PENDING_REVIEW', 'offerReview'],
    ['SUSPENDED', 'paused'],
    ['REJECTED', 'offerRejected'],
  ] as const) {
    assert.equal(productListing(submission, [offer(status)]).state, state);
  }
  assert.equal(productListing(submission, [offer('APPROVED', 0)]).state, 'outOfStock');
  assert.equal(productListing(submission, [offer('APPROVED')]).view, 'selling');
  assert.equal(productListing(submission, []).view, 'sell');
});
test('variants aggregate stock and prices and link to an actionable offer', () => {
  const result = productListing(submission, [
    offer('SUSPENDED', 2),
    { ...offer('APPROVED', 3, 'live'), priceMinor: 25000 },
    { ...offer('APPROVED'), productId: 'other' },
  ]);
  assert.equal(result.primary?.id, 'live');
  assert.equal(result.stock, 5);
  assert.equal(result.minPrice, 10000);
  assert.equal(result.maxPrice, 25000);
  assert.equal(result.attached.length, 2);
});
test('submission moderation takes precedence and absent product IDs never attach offers', () => {
  assert.equal(
    productListing({ ...submission, status: 'REJECTED' }, [offer('APPROVED')]).view,
    'refused',
  );
  assert.equal(
    productListing({ ...submission, status: 'PENDING_REVIEW', productId: null }, [
      offer('APPROVED'),
    ]).state,
    'review',
  );
  assert.equal(
    productListing({ ...submission, productId: null }, [offer('APPROVED')]).attached.length,
    0,
  );
});
test('search ignores accents, case and surrounding spaces', () => {
  assert.equal(normalizeProductSearch('  ÉCOUTEURS  '), 'ecouteurs');
});

test('an offer the shop hid shows the product as hidden, to put back on sale', () => {
  const listing = productListing(submission, [offer('PAUSED')]);
  assert.equal(listing.state, 'hidden');
  assert.equal(listing.view, 'attention');
});
