import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addressKey,
  canReject,
  canReportFailure,
  categoryImage,
  currentSummaries,
  defaultVariant,
  dinarsText,
  nextSellerAction,
  offersFor,
  optionsValid,
  parseDinars,
  rememberViewed,
  saveAddress,
  sellerOrderFilter,
  sellerSummary,
  sortProducts,
  splitOptions,
  toggleFavorite,
  withVariant,
  type ProductSummary,
  type SavedAddress,
} from './collections';
import type { CatalogProduct, SellerOrder } from './types';

const item = (slug: string, priceMinor = 1000): ProductSummary => ({
  slug,
  title: { fr: slug, ar: slug },
  imageUrl: '/assets/product-placeholder.svg',
  priceMinor,
});

describe('favorites and recently viewed', () => {
  it('toggles a favorite on and off, newest first', () => {
    const one = toggleFavorite([], item('a'));
    const two = toggleFavorite(one, item('b'));
    assert.deepEqual(
      two.map((x) => x.slug),
      ['b', 'a'],
    );
    assert.deepEqual(
      toggleFavorite(two, item('a')).map((x) => x.slug),
      ['b'],
    );
  });
  it('keeps recently viewed unique, newest first and bounded', () => {
    let list: readonly ProductSummary[] = [];
    for (const slug of ['a', 'b', 'c', 'a']) list = rememberViewed(list, item(slug), 3);
    assert.deepEqual(
      list.map((x) => x.slug),
      ['a', 'c', 'b'],
    );
    list = rememberViewed(list, item('d'), 3);
    assert.deepEqual(
      list.map((x) => x.slug),
      ['d', 'a', 'c'],
    );
  });
  it('returns the same list when the product is already first (no write, no render loop)', () => {
    const list = rememberViewed([], item('a'));
    assert.equal(rememberViewed(list, item('a')), list);
    assert.notEqual(rememberViewed(list, item('a', 2000)), list);
  });
});

describe('saved addresses', () => {
  const address = (name: string, destinationId = 'd1'): SavedAddress => ({
    contact: { recipientName: name, phone: '0555123456', addressLine: '12 rue', city: 'Oran' },
    destinationId,
    destinationLabel: 'Commune',
    wilayaId: 'w1',
  });
  it('moves a reused address to the top instead of duplicating it', () => {
    const list = saveAddress(saveAddress([], address('Amina')), address('Karim'));
    const again = saveAddress(list, address(' amina '));
    assert.equal(again.length, 2);
    assert.equal(addressKey(again[0]), addressKey(address('Amina')));
  });
  it('keeps at most eight addresses', () => {
    let list: readonly SavedAddress[] = [];
    for (let i = 0; i < 10; i += 1) list = saveAddress(list, address(`N${i}`, `d${i}`));
    assert.equal(list.length, 8);
  });
});

describe('catalogue helpers', () => {
  const product = (slug: string, prices: number[]) =>
    ({ slug, offers: prices.map((priceMinor) => ({ priceMinor })) }) as unknown as CatalogProduct;
  it('sorts by lowest offer price', () => {
    const list = [product('a', [500, 300]), product('b', [100]), product('c', [900])];
    assert.deepEqual(
      sortProducts(list, 'priceAsc').map((p) => p.slug),
      ['b', 'a', 'c'],
    );
    assert.deepEqual(
      sortProducts(list, 'priceDesc').map((p) => p.slug),
      ['c', 'a', 'b'],
    );
    assert.deepEqual(
      sortProducts(list, 'relevance').map((p) => p.slug),
      ['a', 'b', 'c'],
    );
  });
  it('uses the website category pictures', () => {
    assert.equal(categoryImage('phones'), '/assets/category-phones.png');
    assert.equal(categoryImage('unknown'), '/assets/hero-mobile-bazaar.png');
  });
});

describe('seller order rules', () => {
  it('walks the seller through accept → prepare → ship → delivered', () => {
    assert.equal(nextSellerAction('AWAITING_SELLER'), 'ACCEPT');
    assert.equal(nextSellerAction('ACCEPTED'), 'PREPARE');
    assert.equal(nextSellerAction('PREPARING'), 'SHIP');
    assert.equal(nextSellerAction('SHIPPED'), 'REPORT_DELIVERY');
    assert.equal(nextSellerAction('DELIVERED'), null);
    assert.ok(canReject('AWAITING_SELLER') && !canReject('ACCEPTED'));
    assert.ok(canReportFailure('SHIPPED') && !canReportFailure('PREPARING'));
  });
  it('groups orders and sums delivered sales', () => {
    const order = (status: SellerOrder['status'], totalMinor: number) =>
      ({ status, snapshot: { totalMinor } }) as SellerOrder;
    const orders = [
      order('AWAITING_SELLER', 100),
      order('PREPARING', 200),
      order('SHIPPED', 300),
      order('DELIVERED', 400),
      order('DELIVERED', 600),
      order('CANCELLED', 999),
    ];
    assert.deepEqual(sellerSummary(orders), {
      toAccept: 1,
      toPrepare: 0,
      toShip: 1,
      inDelivery: 1,
      deliveredMinor: 1000,
    });
    assert.equal(sellerOrderFilter('ACCEPTED'), 'active');
    assert.equal(sellerOrderFilter('DELIVERY_REPORTED'), 'shipping');
    assert.equal(sellerOrderFilter('EXPIRED'), 'done');
  });
});

describe('dinar amounts typed by sellers', () => {
  it('reads whole and decimal dinars, rejects the rest', () => {
    assert.equal(parseDinars('4500'), 450000);
    assert.equal(parseDinars('4 500,50'), 450050);
    assert.equal(parseDinars('12.5'), 1250);
    assert.equal(parseDinars('abc'), null);
    assert.equal(parseDinars('1.234'), null);
    assert.equal(dinarsText(450000), '4500');
    assert.equal(dinarsText(450050), '4500.50');
  });
});

describe('saved products with current prices', () => {
  const product = (slug: string, prices: number[]) =>
    ({
      slug,
      title: { fr: slug },
      imageUrl: `/assets/${slug}.webp`,
      offers: prices.map((priceMinor) => ({ priceMinor })),
    }) as unknown as CatalogProduct;
  const saved = (slug: string, priceMinor: number) => ({
    slug,
    title: { fr: slug },
    imageUrl: `/assets/${slug}.webp`,
    priceMinor,
  });
  it('shows today’s lowest price in the saved order and leaves out products off sale', () => {
    const list = currentSummaries(
      [saved('friteuse', 1_250_000), saved('valise', 980_000), saved('retire', 100_000)],
      [
        product('valise', [990_000, 1_000_000]),
        product('friteuse', [1_251_000]),
        product('vide', []),
      ],
    );
    assert.deepEqual(
      list.map((item) => [item.slug, item.priceMinor]),
      [
        ['friteuse', 1_251_000],
        ['valise', 990_000],
      ],
    );
  });
});

describe('product options', () => {
  const ids = [
    'a1b2c3d4-0000-4000-8000-000000000101',
    'a1b2c3d4-0000-4000-8000-000000000102',
    'a1b2c3d4-0000-4000-8000-000000000103',
  ];
  const offer = (variantId: string, availableQuantity: number) => ({
    variantId,
    availableQuantity,
  });
  const product = (
    offers: { variantId: string; availableQuantity: number }[],
    withOptions = true,
  ) =>
    ({
      offers,
      variants: withOptions ? ids.map((id, n) => ({ id, label: ['S', 'M', 'L'][n] })) : undefined,
    }) as unknown as CatalogProduct;
  it('starts on the asked option, else the first in stock, else the first', () => {
    const p = product([offer(ids[0] as string, 0), offer(ids[1] as string, 3)]);
    assert.equal(defaultVariant(p), ids[1]);
    assert.equal(defaultVariant(p, ids[2]), ids[2]);
    assert.equal(defaultVariant(product([offer(ids[0] as string, 0)])), ids[0]);
    assert.equal(defaultVariant(product([], false)), null);
  });
  it('lists the offers of the chosen option only', () => {
    const p = product([
      offer(ids[0] as string, 1),
      offer(ids[1] as string, 2),
      offer(ids[1] as string, 5),
    ]);
    assert.equal(offersFor(p, ids[1] as string).length, 2);
    assert.equal(offersFor(product([offer('x', 1)], false), null).length, 1);
    assert.equal(withVariant('T-shirt', 'M'), 'T-shirt — M');
    assert.equal(withVariant('T-shirt', null), 'T-shirt');
  });
});

describe('product options in the seller form', () => {
  it('splits values on commas and lines and checks them like the API', () => {
    assert.deepEqual(splitOptions(' S, M,\nL ,, '), ['S', 'M', 'L']);
    assert.equal(optionsValid(['S', 'M']), true);
    assert.equal(optionsValid(['S']), false);
    assert.equal(optionsValid(['M', 'm']), false);
    assert.equal(optionsValid(['x'.repeat(41), 'M']), false);
    assert.equal(optionsValid(Array.from({ length: 31 }, (_, n) => String(n))), false);
  });
});
