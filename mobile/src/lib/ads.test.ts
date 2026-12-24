import assert from 'node:assert/strict';
import { test } from 'node:test';

import { adQuote, adRequest, freePlaces, type AdTerms } from './ads';

const place = (kind: string, effectiveMinor: number, allowed = true) => ({
  kind,
  effectiveMinor,
  allowed,
});
const terms = {
  terms: {
    places: [
      place('SEARCH', 10000),
      place('CATEGORY', 8000),
      place('HOME', 20000),
      place('SHOP', 70000),
      place('BANNER', 140000, false),
    ],
  },
  settings: { packDiscountBps: 2000 },
  freePromotionAvailable: false,
  capacity: { SEARCH: null, CATEGORY: 2, HOME: 3, SHOP: 4, PRODUCT: null, CART: null, BANNER: 1 },
  taken: [
    { kind: 'CATEGORY', categorySlug: 'sport', count: 2 },
    { kind: 'HOME', categorySlug: null, count: 1 },
  ],
} as unknown as AdTerms;

test('a place costs its price per day, a shop its price per week', () => {
  assert.equal(adQuote(terms, 'HOME', 7).totalMinor, 140000);
  assert.equal(adQuote(terms, 'SHOP', 14).totalMinor, 140000);
});

test('the pack is the three places together, less its discount', () => {
  assert.equal(adQuote(terms, 'PACK', 1).totalMinor, 30400);
});

test('the free week of Pro never covers a pack, a shop or more than 7 days', () => {
  const pro = { ...terms, freePromotionAvailable: true } as AdTerms;
  assert.deepEqual(adQuote(pro, 'HOME', 7), { totalMinor: 0, free: true });
  assert.equal(adQuote(pro, 'HOME', 14).free, false);
  assert.equal(adQuote(pro, 'PACK', 7).free, false);
  assert.equal(adQuote(pro, 'SHOP', 7).free, false);
});

test('places left are counted in the product’s own category', () => {
  assert.equal(freePlaces(terms, 'CATEGORY', 'sport'), 0);
  assert.equal(freePlaces(terms, 'CATEGORY', 'maison'), 2);
  assert.equal(freePlaces(terms, 'HOME', 'sport'), 2);
  assert.equal(freePlaces(terms, 'SEARCH', 'sport'), null);
  // The pack needs its category and the home page.
  assert.equal(freePlaces(terms, 'PACK', 'sport'), 0);
});

test('the request says only what the API takes for that place', () => {
  const draft = {
    offerId: 'o1',
    days: 7,
    startsOn: '2027-01-02',
    autoRenew: false,
    headline: ' Soldes ',
  };
  assert.deepEqual(adRequest('SHOP', draft), {
    kind: 'SHOP',
    days: 7,
    startsOn: '2027-01-02',
    autoRenew: false,
  });
  // The start day is chosen, never left out (owner, 2026-12-24).
  assert.equal(adRequest('SHOP', { ...draft, startsOn: '' }), null);
  assert.deepEqual(adRequest('HOME', draft), {
    kind: 'HOME',
    days: 7,
    offerId: 'o1',
    startsOn: '2027-01-02',
    autoRenew: false,
  });
  assert.equal(adRequest('BANNER', draft)?.headline, 'Soldes');
  assert.equal(adRequest('BANNER', { ...draft, headline: 'ab' }), null);
  assert.equal(adRequest('HOME', { ...draft, offerId: null }), null);
});
