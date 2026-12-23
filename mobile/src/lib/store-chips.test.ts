import assert from 'node:assert/strict';
import { test } from 'node:test';

import { storeChips } from './store-chips';

const labels = (chips: ReturnType<typeof storeChips>) =>
  chips.map((chip) => chip.label.replace(/[  ]/g, ' '));

test('a shop with everything shows each real figure once', () => {
  const chips = storeChips(
    {
      products: 2,
      shopRating: { average: 5, count: 1 },
      itemRating: { average: 4.64, count: 8 },
      deliveryWilayas: 58,
      followers: 12,
    },
    'fr',
  );
  assert.deepEqual(labels(chips), [
    '2 produits',
    '★ 5,0 boutique (1 avis)',
    '★ 4,6 articles (8)',
    'Livre dans 58 wilayas',
    '12 abonnés',
  ]);
  assert.deepEqual(
    chips.map((chip) => chip.star === true),
    [false, true, true, false, false],
  );
});

test('no rating, no followers, no rates: those chips are left out', () => {
  const chips = storeChips(
    {
      products: 14,
      shopRating: { average: null, count: 0 },
      itemRating: null,
      deliveryWilayas: 0,
      followers: 0,
    },
    'fr',
  );
  assert.deepEqual(labels(chips), ['14 produits']);
});

test('singulars and the other languages', () => {
  assert.deepEqual(labels(storeChips({ products: 1, deliveryWilayas: 1, followers: 1 }, 'fr')), [
    '1 produit',
    'Livre dans 1 wilaya',
    '1 abonné',
  ]);
  assert.deepEqual(labels(storeChips({ products: 3, deliveryWilayas: 2, followers: 5 }, 'en')), [
    '3 products',
    'Delivers to 2 wilayas',
    '5 followers',
  ]);
  assert.deepEqual(labels(storeChips({ products: 3, deliveryWilayas: 2, followers: 5 }, 'ar')), [
    '3 منتجات',
    'يوصل إلى 2 ولاية',
    '5 متابع',
  ]);
});
