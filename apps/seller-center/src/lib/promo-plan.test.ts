import assert from 'node:assert/strict';
import test from 'node:test';
import { PROMO_DAYS, PROMO_PERCENTS, promoPrice, promoWindow } from './promo-plan.ts';

test('promoPrice takes the cut off and rounds down to the whole dinar', () => {
  assert.equal(promoPrice(399000, 20), 319200);
  assert.equal(promoPrice(59000, 15), 50100);
  assert.equal(promoPrice(12345, 10), 11100);
  // Never below 1 DA.
  assert.equal(promoPrice(150, 50), 100);
});

test('promoWindow starts now and ends at 23:59 in Algiers after the chosen days', () => {
  const now = Date.parse('2026-12-23T10:00:00Z');
  assert.deepEqual(promoWindow(7, now), {
    startsAt: '2026-12-23T10:00:00.000Z',
    endsAt: '2026-12-30T22:59:00.000Z',
  });
  // 23:30 in Algiers is already the next day there.
  const late = Date.parse('2026-12-23T23:30:00Z');
  assert.equal(promoWindow(3, late).endsAt, '2026-12-27T22:59:00.000Z');
});

test('the choices offered', () => {
  assert.deepEqual(PROMO_PERCENTS, [10, 15, 20, 30, 50]);
  assert.deepEqual(PROMO_DAYS, [3, 7, 14, 30]);
});
