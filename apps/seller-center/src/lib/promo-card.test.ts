import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  algiersDay,
  chipDays,
  datesProblem,
  draftFromPromotion,
  extendEnd,
  promoFigures,
  promoPhase,
  referencePrice,
  timeUntil,
} from './promo-card.ts';

test('referencePrice is the lower of the typed price and the offer reference', () => {
  // A raise in the last 30 days: the cut is measured from the price before it.
  const offer = { priceMinor: 260000, promotionReferenceMinor: 240000 };
  assert.equal(referencePrice(260000, offer), 240000);
  // A price lowered in the form is the new reference.
  assert.equal(referencePrice(230000, offer), 230000);
  // Older offers without the field, a new offer, a price being typed.
  assert.equal(referencePrice(250000, { priceMinor: 240000 }), 240000);
  assert.equal(referencePrice(250000, undefined), 250000);
  assert.equal(referencePrice(undefined, offer), 240000);
  assert.equal(referencePrice(undefined, undefined), undefined);
});

test('promoFigures gives the cut, the percent and the 5 % ceiling', () => {
  assert.deepEqual(promoFigures(240000, 192000), {
    referenceMinor: 240000,
    promoMinor: 192000,
    maxMinor: 228000,
    cutMinor: 48000,
    percent: 20,
    ok: true,
  });
  // 2 350 DA is not low enough under 2 400 DA; 2 280 DA is.
  assert.equal(promoFigures(240000, 235000).ok, false);
  assert.equal(promoFigures(240000, 228000).ok, true);
  // Never below 1 DA.
  assert.equal(promoFigures(240000, 0).ok, false);
});

test('promoPhase follows the real dates', () => {
  const promotion = { startsAt: '2026-12-20T10:00:00.000Z', endsAt: '2026-12-30T22:59:59.000Z' };
  assert.equal(promoPhase(null, Date.parse('2026-12-23T10:00:00Z')), 'none');
  assert.equal(promoPhase(promotion, Date.parse('2026-12-19T10:00:00Z')), 'scheduled');
  assert.equal(promoPhase(promotion, Date.parse('2026-12-23T10:00:00Z')), 'running');
  assert.equal(promoPhase(promotion, Date.parse('2026-12-31T10:00:00Z')), 'ended');
});

test('timeUntil counts whole days, hours and minutes, never below zero', () => {
  const now = Date.parse('2026-12-26T16:29:00Z');
  assert.deepEqual(timeUntil('2026-12-30T22:59:00Z', now), { days: 4, hours: 6, minutes: 30 });
  assert.deepEqual(timeUntil('2026-12-20T00:00:00Z', now), { days: 0, hours: 0, minutes: 0 });
});

test('days are counted in Algiers time', () => {
  assert.equal(algiersDay('2026-12-23T23:30:00Z'), '2026-12-24');
  assert.equal(algiersDay('2026-12-23T10:00:00Z'), '2026-12-23');
  assert.equal(addDays('2026-12-30', 7), '2027-01-06');
  // « 1 semaine » from Wednesday 23 December ends on Wednesday 30 at 23:59.
  assert.deepEqual(chipDays(7, Date.parse('2026-12-23T10:00:00Z')), {
    start: '2026-12-23',
    end: '2026-12-30',
  });
});

test('extendEnd adds a week, never past 90 days from the first day', () => {
  const now = Date.parse('2026-12-26T10:00:00Z');
  const week = { startsAt: '2026-12-22T23:00:00.000Z', endsAt: '2026-12-30T22:59:59.000Z' };
  assert.equal(extendEnd(week, now), '2027-01-06');
  // Started on 1 October: the last allowed day is 29 December.
  const long = { startsAt: '2026-09-30T23:00:00.000Z', endsAt: '2026-12-25T22:59:59.000Z' };
  assert.equal(extendEnd(long, now), '2026-12-29');
  // Already at the limit: nothing to extend.
  const full = { startsAt: '2026-09-30T23:00:00.000Z', endsAt: '2026-12-29T22:59:59.000Z' };
  assert.equal(extendEnd(full, now), null);
});

test('datesProblem explains chosen dates the API would refuse', () => {
  const today = '2026-12-23';
  assert.equal(datesProblem('', '2026-12-30', today), 'missing');
  assert.equal(datesProblem('2026-12-30', '2026-12-24', today), 'order');
  assert.equal(datesProblem('2026-12-01', '2026-12-20', today), 'past');
  assert.equal(datesProblem('2026-12-23', '2027-03-23', today), 'long');
  assert.equal(datesProblem('2026-12-23', '2027-03-22', today), null);
});

test('draftFromPromotion reopens a running promotion on its chip or its own price', () => {
  const promotion = (priceMinor: number) => ({
    priceMinor,
    startsAt: '2026-12-22T23:00:00.000Z',
    endsAt: '2026-12-30T22:59:59.000Z',
  });
  assert.deepEqual(draftFromPromotion(promotion(192000), 240000), {
    percent: 20,
    customMinor: null,
    start: '2026-12-23',
    end: '2026-12-30',
  });
  assert.deepEqual(draftFromPromotion(promotion(199000), 240000), {
    percent: null,
    customMinor: 199000,
    start: '2026-12-23',
    end: '2026-12-30',
  });
});
