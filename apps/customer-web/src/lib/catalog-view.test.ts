import assert from 'node:assert/strict';
import test from 'node:test';

import type { CatalogProduct } from '@atlas/contracts';

import {
  bestOffer,
  offerTotal,
  formatMoney,
  sortProducts,
  parsePriceBound,
  parsePriceRange,
  parseRefine,
  refineFilters,
  refineParams,
} from './catalog-view.ts';

const product = {
  id: '018f0c12-8c71-7a4b-9f2a-7f56a3e74519',
  slug: 'sample-product',
  title: { fr: 'Produit', ar: 'منتج' },
  description: { fr: 'Description', ar: 'الوصف' },
  category: { slug: 'kitchen', title: { fr: 'Cuisine', ar: 'المطبخ' } },
  imageUrl: '/assets/product-air-fryer.png',
  offers: [
    {
      id: '018f0c12-8c71-7a4b-9f2a-7f56a3e74520',
      seller: {
        id: '018f0c12-8c71-7a4b-9f2a-7f56a3e74521',
        slug: 'seller-one',
        name: 'Seller One',
      },
      priceMinor: 10_000,
      currency: 'DZD',
      availableQuantity: 0,
      handlingDays: 1,
      deliveryFeeMinor: 0,
    },
    {
      id: '018f0c12-8c71-7a4b-9f2a-7f56a3e74522',
      seller: {
        id: '018f0c12-8c71-7a4b-9f2a-7f56a3e74523',
        slug: 'seller-two',
        name: 'Seller Two',
      },
      priceMinor: 12_000,
      currency: 'DZD',
      availableQuantity: 4,
      handlingDays: 2,
      deliveryFeeMinor: 500,
    },
  ],
} satisfies CatalogProduct;

test('bestOffer favors an available offer over a cheaper unavailable offer', () => {
  assert.equal(bestOffer(product).seller.slug, 'seller-two');
});

test('packs-only catalogue prices and availability describe a purchasable pack', () => {
  const base = product.offers[1];
  assert.ok(base);
  const packed = {
    ...base,
    id: '018f0c12-8c71-7a4b-9f2a-7f56a3e74599',
    priceMinor: 1,
    sellsUnit: false,
    packs: [{ size: 6, priceMinor: 5000 }],
  };
  assert.equal(offerTotal(packed), 5000);
  assert.equal(bestOffer({ ...product, offers: [packed, base] }).id, base.id);
});

test('sortProducts uses item price without guessing destination shipping', () => {
  const availableOffer = product.offers[1];
  assert.ok(availableOffer);
  const cheaper = {
    ...product,
    id: '018f0c12-8c71-7a4b-9f2a-7f56a3e74524',
    slug: 'cheaper-product',
    offers: [{ ...availableOffer, priceMinor: 5_000, deliveryFeeMinor: 900_000 }],
  } satisfies CatalogProduct;
  assert.deepEqual(
    sortProducts([product, cheaper], 'price-asc').map((item) => item.slug),
    ['cheaper-product', 'sample-product'],
  );
});

test('formatMoney interprets contract values as minor DZD units', () => {
  assert.match(formatMoney(1_250_000, 'fr'), /12[\s\u202f]?500/);
  assert.match(formatMoney(450_050, 'fr'), /4[\s\u202f]?500,50/);
});

test('price bounds are whole dinars within the API range', () => {
  assert.equal(parsePriceBound('1500'), 1500);
  assert.equal(parsePriceBound(' 0 '), 0);
  assert.equal(parsePriceBound('20000000'), 20_000_000);
  for (const bad of [undefined, '', '-5', '12.5', '1e5', 'abc', '20000001', '999999999'])
    assert.equal(parsePriceBound(bad), undefined, String(bad));
});

test('a minimum above the maximum is swapped and reported', () => {
  assert.deepEqual(parsePriceRange('6000', '3000'), {
    minPrice: 3000,
    maxPrice: 6000,
    swapped: true,
  });
  assert.deepEqual(parsePriceRange('3000', undefined), { minPrice: 3000, swapped: false });
  assert.deepEqual(parsePriceRange(undefined, undefined), { swapped: false });
});

test('shop filters read from the address and sent to the API (owner, 2026-12-20)', () => {
  const params: Record<string, string> = {
    brand: 'Samsung, Xiaomi,,Samsung',
    fast: '1',
    promo: '1',
    stars: '4',
    free: '0',
  };
  const refine = parseRefine((key) => params[key]);
  assert.deepEqual(refine.brands, ['Samsung', 'Xiaomi']);
  assert.deepEqual(refineParams(refine), {
    brand: 'Samsung,Xiaomi',
    fast: '1',
    promo: '1',
    stars: '4',
  });
  assert.deepEqual(refineFilters(refine), {
    brands: ['Samsung', 'Xiaomi'],
    maxHandlingDays: 3,
    promo: true,
    minRating: 4,
  });
  assert.deepEqual(refineFilters(parseRefine(() => undefined)), {});
  assert.equal(parseRefine((key) => (key === 'stars' ? '5' : undefined)).stars, false);
});

test('« ✈️ Import sur commande » keeps only pre-order imports (owner, 2026-12-21)', () => {
  const refine = parseRefine((key) => (key === 'import' ? '1' : undefined));
  assert.equal(refine.imported, true);
  assert.deepEqual(refineParams(refine), { import: '1' });
  assert.deepEqual(refineFilters(refine), { importOnly: true });
});
