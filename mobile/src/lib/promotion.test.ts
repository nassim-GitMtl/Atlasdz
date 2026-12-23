import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  algiersDay,
  byEndingSoon,
  discountPercent,
  endsInLabel,
  parsePromotion,
  percentPrice,
  planPromotion,
  promoWindow,
  promotionMaxPrice,
} from './promotion';

describe('seller promotions', () => {
  it('covers whole Algiers days below the regular price', () => {
    assert.deepEqual(parsePromotion(true, '9900', '2026-12-01', '2026-12-15', 1_200_000), {
      priceMinor: 990_000,
      startsAt: '2026-12-01T00:00:00+01:00',
      endsAt: '2026-12-15T23:59:59+01:00',
    });
    assert.equal(parsePromotion(false, '', '', '', 1_200_000), null);
  });
  it('rejects a price not below the regular one, bad dates and windows over 90 days', () => {
    assert.equal(parsePromotion(true, '12000', '2026-12-01', '2026-12-15', 1_200_000), 'invalid');
    assert.equal(parsePromotion(true, '9900', '2026-12-15', '2026-12-01', 1_200_000), 'invalid');
    assert.equal(parsePromotion(true, '9900', '2026-12-01', '2027-06-01', 1_200_000), 'invalid');
    assert.equal(parsePromotion(true, '9900', '01/12/2026', '2026-12-15', 1_200_000), 'invalid');
  });
  it('formats days and discounts', () => {
    assert.equal(algiersDay('2026-11-30T23:30:00.000Z'), '2026-12-01');
    assert.equal(discountPercent(990_000, 1_200_000), 18);
  });
});

it('endsInLabel counts down to the real end (owner, 2026-12-23)', () => {
  const now = Date.parse('2026-12-23T10:00:00Z');
  const at = (h: number) => new Date(now + h * 3_600_000).toISOString();
  assert.equal(endsInLabel(at(5.2), 'fr', now), '5 h 12 min');
  assert.equal(endsInLabel(at(27), 'fr', now), '1 j 3 h');
  assert.equal(endsInLabel(at(0.5), 'en', now), '30 min');
  assert.equal(endsInLabel(at(-1), 'fr', now), null);
  assert.equal(endsInLabel(null, 'fr', now), null);
});

it('byEndingSoon puts the soonest running promotion first', () => {
  const now = Date.parse('2026-12-23T10:00:00Z');
  const at = (h: number) => new Date(now + h * 3_600_000).toISOString();
  const p = (slug: string, h: number) => ({
    slug,
    offers: [{ priceMinor: 500, regularPriceMinor: 1000, promotionEndsAt: at(h) }],
  });
  assert.deepEqual(
    byEndingSoon([p('a', 30), p('b', 3), p('c', -1)], now).map((x) => x.slug),
    ['b', 'a'],
  );
});

describe('promotion shortcuts', () => {
  it('percentPrice takes a whole percent off, rounded down to the dinar, as on the Seller Center', () => {
    assert.equal(percentPrice(400_000, 15), 340_000);
    assert.equal(percentPrice(59_000, 15), 50_100);
    assert.equal(percentPrice(null, 10), null);
  });

  it('promoWindow: today in Algiers until the last day, `days` days later', () => {
    // 23:30 UTC on Dec 31 is already Jan 1 in Algiers.
    assert.deepEqual(promoWindow(new Date('2026-12-31T23:30:00Z'), 7), {
      start: '2027-01-01',
      end: '2027-01-08',
    });
    assert.deepEqual(promoWindow(new Date('2026-12-23T10:00:00Z'), 7), {
      start: '2026-12-23',
      end: '2026-12-30',
    });
  });

  it('a 30-day window is a valid promotion', () => {
    const w = promoWindow(new Date('2026-12-23T10:00:00Z'), 30);
    assert.notEqual(parsePromotion(true, '3400', w.start, w.end, 400_000), 'invalid');
  });

  it('promotionMaxPrice: at least 5 % below the reference', () => {
    assert.equal(promotionMaxPrice(240_000), 228_000);
  });

  it('planPromotion: one cut for a chosen offer, or why it cannot take it', () => {
    const now = new Date('2026-12-23T10:00:00Z');
    assert.deepEqual(planPromotion({ priceMinor: 240_000 }, 20, 7, now), {
      priceMinor: 192_000,
      startsAt: '2026-12-23T00:00:00+01:00',
      endsAt: '2026-12-30T23:59:59+01:00',
    });
    assert.equal(planPromotion({ priceMinor: 240_000, sellsUnit: false }, 20, 7, now), 'packsOnly');
    // Raised from 2 000 DA this month: −10 % (2 160 DA) is not 5 % under 2 000 DA.
    assert.equal(
      planPromotion({ priceMinor: 240_000, promotionReferenceMinor: 200_000 }, 10, 7, now),
      'tooSmall',
    );
  });
});
