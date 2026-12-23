import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  cartSavings,
  endsInLabel,
  listPromotions,
  promoPercent,
  splitPromotions,
} from './promotions.ts';

const NOW = Date.parse('2026-12-23T10:00:00Z');
const hours = (h: number) => new Date(NOW + h * 3_600_000).toISOString();

type Offer = {
  priceMinor: number;
  regularPriceMinor?: number | null;
  promotionEndsAt?: string | null;
  autoDiscount?: { percentOff: number; minSubtotalMinor: number; endsAt: string | null } | null;
  seller: { id: string; name: string; slug: string };
};
const shop = (id: string) => ({ id, name: `Shop ${id}`, slug: `shop-${id}` });
const product = (slug: string, offers: Offer[]) => ({ slug, offers });

test('promoPercent is the real cut from the regular price, else null', () => {
  assert.equal(promoPercent({ priceMinor: 299000, regularPriceMinor: 399000 }), 25);
  assert.equal(promoPercent({ priceMinor: 399000, regularPriceMinor: 399000 }), null);
  assert.equal(promoPercent({ priceMinor: 399000, regularPriceMinor: null }), null);
});

test('endsInLabel counts down to the real end, in days and hours or hours and minutes', () => {
  assert.equal(endsInLabel(hours(5.2), 'fr', NOW), '5 h 12 min');
  assert.equal(endsInLabel(hours(27), 'fr', NOW), '1 j 3 h');
  assert.equal(endsInLabel(hours(0.5), 'en', NOW), '30 min');
  assert.equal(endsInLabel(hours(-1), 'fr', NOW), null);
  assert.equal(endsInLabel(null, 'fr', NOW), null);
});

test('splitPromotions: soonest end first, biggest cut first, shops with an automatic discount', () => {
  const a = product('a', [
    { priceMinor: 900, regularPriceMinor: 1000, promotionEndsAt: hours(30), seller: shop('1') },
  ]);
  const b = product('b', [
    { priceMinor: 500, regularPriceMinor: 1000, promotionEndsAt: hours(3), seller: shop('2') },
  ]);
  const c = product('c', [
    {
      priceMinor: 800,
      seller: shop('3'),
      autoDiscount: { percentOff: 10, minSubtotalMinor: 0, endsAt: null },
    },
  ]);
  const ended = product('d', [
    { priceMinor: 500, regularPriceMinor: 1000, promotionEndsAt: hours(-2), seller: shop('4') },
  ]);
  const split = splitPromotions([a, b, c, ended, b], NOW);
  assert.deepEqual(
    split.ending.map((p) => p.slug),
    ['b', 'a'],
  );
  assert.deepEqual(
    split.reduced.map((p) => p.slug),
    ['b', 'a'],
  );
  assert.deepEqual(
    split.shops.map((s) => [s.shop.id, s.discount.percentOff, s.product.slug]),
    [['3', 10, 'c']],
  );
});

test('listPromotions filters by real cut and end, and sorts four ways', () => {
  const p = (slug: string, price: number, regular: number, endH: number) =>
    product(slug, [
      {
        priceMinor: price,
        regularPriceMinor: regular,
        promotionEndsAt: hours(endH),
        seller: shop(slug),
      },
    ]);
  const items = [
    p('small', 900, 1000, 100), // −10 %, saves 100, ends in 100 h
    p('half', 5000, 10000, 30), // −50 %, saves 5000
    p('quarter', 3000, 4000, 5), // −25 %, saves 1000, ends today
    product('none', [{ priceMinor: 700, seller: shop('x') }]),
  ];
  const slugs = (opts: Parameters<typeof listPromotions>[1]) =>
    listPromotions(items, opts, NOW).map((x) => x.slug);
  assert.deepEqual(slugs({ sort: 'ending' }), ['quarter', 'half', 'small']);
  assert.deepEqual(slugs({ sort: 'percent' }), ['half', 'quarter', 'small']);
  assert.deepEqual(slugs({ sort: 'saving' }), ['half', 'quarter', 'small']);
  assert.deepEqual(slugs({ sort: 'price' }), ['small', 'quarter', 'half']);
  assert.deepEqual(slugs({ sort: 'ending', minPercent: 25 }), ['quarter', 'half']);
  assert.deepEqual(slugs({ sort: 'ending', endsWithinHours: 24 }), ['quarter']);
});

test('cartSavings adds the real promotion savings of available single-piece lines', () => {
  const line = (
    quantity: number,
    item: number,
    regular: number | null,
    extra: { packSize?: number; state?: string } = {},
  ) => ({
    quantity,
    packSize: extra.packSize ?? 1,
    itemPriceMinor: item,
    state: extra.state ?? 'AVAILABLE',
    offer: { priceMinor: item, regularPriceMinor: regular },
  });
  assert.equal(
    cartSavings([
      line(2, 299000, 399000), // 2 × 1 000 DA
      line(1, 120000, null), // no promotion
      line(1, 50000, 40000), // regular below the price: never a saving
      line(3, 90000, 100000, { packSize: 3 }), // packs have their own price
      line(1, 90000, 100000, { state: 'UNAVAILABLE' }),
    ]),
    200000,
  );
});
