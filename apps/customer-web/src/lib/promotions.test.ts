import assert from 'node:assert/strict';
import { test } from 'node:test';

import { endsInLabel, promoPercent, splitPromotions } from './promotions.ts';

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
