import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CatalogProduct } from '@atlas/contracts';
import { favouriteCategory, homeSlides, quickOffer } from './home-feed.ts';

const offer = (id: string, priceMinor: number, more = {}) => ({
  id,
  priceMinor,
  availableQuantity: 3,
  ...more,
});
const product = (slug: string, offers: unknown[], more = {}) =>
  ({ slug, offers, category: { slug: 'maison' }, ...more }) as unknown as CatalogProduct;

test('« + » adds the cheapest offer in stock', () => {
  const item = product('a', [
    offer('1', 500),
    offer('2', 300),
    offer('3', 100, { availableQuantity: 0 }),
  ]);
  assert.equal(quickOffer(item)?.id, '2');
});

test('« + » opens the product when something is to be chosen', () => {
  assert.equal(quickOffer(product('a', [offer('1', 500)], { variants: [{ id: 'v' }] })), null);
  assert.equal(
    quickOffer(product('a', [offer('1', 500, { packs: [{ size: 3, priceMinor: 900 }] })])),
    null,
  );
  assert.equal(quickOffer(product('a', [offer('1', 500, { preorder: { minDays: 5 } })])), null);
  assert.equal(quickOffer(product('a', [offer('1', 500, { availableQuantity: 0 })])), null);
});

test('three paid ads at the top, the others below, never a sold-out one', () => {
  const ads = ['a', 'b', 'c', 'd'].map((id) => ({
    promotionId: id,
    product: product(id, [offer(id, 1)]),
  }));
  const out = {
    promotionId: 'x',
    product: product('x', [offer('x', 1, { availableQuantity: 0 })]),
  };
  const { slides, rest } = homeSlides([out, ...ads]);
  assert.deepEqual(
    slides.map((s) => s.promotionId),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(
    rest.map((s) => s.promotionId),
    ['d'],
  );
});

test('« Pour vous » takes the category seen most, the latest on a tie', () => {
  const seen = (slug: string) => product(slug, [], { category: { slug } });
  assert.equal(favouriteCategory([seen('mode'), seen('maison'), seen('maison')])?.slug, 'maison');
  assert.equal(favouriteCategory([seen('mode'), seen('maison')])?.slug, 'mode');
  assert.equal(favouriteCategory([]), null);
});
