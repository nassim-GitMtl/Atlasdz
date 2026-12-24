import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  RequestPromotionInputSchema,
  AdTopupInputSchema,
  AdTopupDecisionSchema,
  ProBannerInputSchema,
} from '../src/billing.js';
const offerId = 'd5555555-5555-4555-8555-555555555555';
test('offline credit declarations are bounded and confirmation cannot be omitted', () => {
  const input = { amountMinor: 10000, method: 'CCP', reference: 'TEST-001' };
  assert.equal(AdTopupInputSchema.safeParse(input).success, true);
  for (const amountMinor of [0, -1, 1.2, 100000001])
    assert.equal(AdTopupInputSchema.safeParse({ ...input, amountMinor }).success, false);
  assert.equal(AdTopupInputSchema.safeParse({ ...input, sellerId: offerId }).success, false);
  assert.equal(AdTopupDecisionSchema.safeParse({ approved: true }).success, false);
  assert.equal(AdTopupDecisionSchema.safeParse({ approved: true, confirmed: true }).success, true);
  assert.equal(ProBannerInputSchema.safeParse({ text: '' }).success, true);
  assert.equal(ProBannerInputSchema.safeParse({ text: 'a'.repeat(161) }).success, false);
});
test('banner requires a bounded headline, an offer and whole weeks', () => {
  const input = {
    kind: 'BANNER',
    offerId,
    days: 7,
    startsOn: '2027-01-02',
    headline: 'Une sélection à découvrir',
  };
  assert.equal(RequestPromotionInputSchema.safeParse(input).success, true);
  for (const invalid of [
    { ...input, headline: '' },
    { ...input, headline: 'a'.repeat(81) },
    { ...input, days: 3 },
    { ...input, offerId: undefined },
    { ...input, kind: 'HOME' },
    // The start day is chosen, never left out (owner, 2026-12-24).
    { ...input, startsOn: undefined },
    { ...input, startsOn: '' },
  ]) {
    assert.equal(RequestPromotionInputSchema.safeParse(invalid).success, false);
  }
});
test('product and cart placements require an offer and reject banner copy', () => {
  const startsOn = '2027-01-02';
  for (const kind of ['PRODUCT', 'CART']) {
    assert.equal(
      RequestPromotionInputSchema.safeParse({ kind, offerId, days: 7, startsOn }).success,
      true,
    );
    assert.equal(RequestPromotionInputSchema.safeParse({ kind, days: 7, startsOn }).success, false);
    assert.equal(
      RequestPromotionInputSchema.safeParse({
        kind,
        offerId,
        days: 7,
        startsOn,
        headline: 'not a banner',
      }).success,
      false,
    );
  }
});
