import assert from 'node:assert/strict';
import { test } from 'node:test';

import { filterProducts, groupProducts, orderOffers, type ShopOrderOffer } from './shop-order';
import type { CatalogEntry, SellerOffer } from './types';

const offer = (id: string, productId: string, extra: Partial<ShopOrderOffer> = {}) =>
  ({
    id,
    productId,
    title: 'T-shirt',
    variantLabel: null,
    priceMinor: 190000,
    packs: [],
    sellsUnit: true,
    stock: 5,
    imageUrl: null,
    category: null,
    variantKind: null,
    ...extra,
  }) satisfies ShopOrderOffer;

test('orderOffers carries the product photo, aisle and option kind for the picker', () => {
  const [one] = orderOffers(
    [
      {
        id: 'o1',
        productId: 'p1',
        status: 'APPROVED',
        priceMinor: 190000,
        availableQuantity: 4,
        variantLabel: 'Noir · M',
      } as unknown as SellerOffer,
    ],
    [
      {
        id: 'p1',
        title: { fr: 'T-shirt', ar: 'قميص' },
        imageUrl: '/media/abc.webp',
        category: { slug: 'mode', title: { fr: 'Mode', ar: 'موضة' } },
        variantKind: 'color_size',
      } as unknown as CatalogEntry,
    ],
    'fr',
  );
  assert.equal(one?.productId, 'p1');
  assert.equal(one?.imageUrl, '/media/abc.webp');
  assert.deepEqual(one?.category, { slug: 'mode', title: 'Mode' });
  assert.equal(one?.variantKind, 'color_size');
});

test('one product per line: options counted, stock summed, cheapest price, sold out last', () => {
  const groups = groupProducts([
    offer('a', 'p2', { title: 'Écouteurs', stock: 0 }),
    offer('b', 'p1', { variantLabel: 'Noir · M', priceMinor: 200000, stock: 3 }),
    offer('c', 'p1', { variantLabel: 'Noir · L', priceMinor: 190000, stock: 2 }),
    offer('d', 'p3', { title: 'Coque', stock: 1 }),
  ]);
  assert.deepEqual(
    groups.map((g) => [g.productId, g.options, g.stock, g.fromMinor]),
    [
      ['p3', 1, 1, 190000],
      ['p1', 2, 5, 190000],
      ['p2', 1, 0, 190000],
    ],
  );
});

test('search ignores accents and case; the aisle chip narrows the list', () => {
  const groups = groupProducts([
    offer('a', 'p1', {
      title: 'Écouteurs sans fil',
      category: { slug: 'tel', title: 'Téléphonie' },
    }),
    offer('b', 'p2', { title: 'T-shirt', category: { slug: 'mode', title: 'Mode' } }),
  ]);
  assert.deepEqual(
    filterProducts(groups, 'ecout', null).map((g) => g.productId),
    ['p1'],
  );
  assert.deepEqual(
    filterProducts(groups, '', 'mode').map((g) => g.productId),
    ['p2'],
  );
});
