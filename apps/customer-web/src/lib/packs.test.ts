import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packLabel, perPieceMinor, purchasableOffers, startingChoice } from './packs.ts';

test('labels packs and computes the per-piece price without inventing a discount', () => {
  assert.equal(packLabel(3, 'fr'), 'Pack de 3');
  assert.equal(packLabel(6, 'en'), 'Pack of 6');
  assert.equal(perPieceMinor(100000, 3), 33333);
  assert.equal(perPieceMinor(180000, 6), 30000);
});

test('the starting price skips a cheaper pack without enough stock', () => {
  const offer = {
    priceMinor: 40000,
    sellsUnit: false,
    availableQuantity: 5,
    packs: [
      { size: 3, priceMinor: 30000 },
      { size: 6, priceMinor: 20000 },
    ],
  };
  assert.equal(startingChoice(offer).size, 3);
  assert.equal(startingChoice({ ...offer, sellsUnit: true, availableQuantity: 2 }).size, 1);
  assert.equal(startingChoice({ ...offer, availableQuantity: 0 }).size, 6);
  const soldOut = { ...offer, availableQuantity: 0 };
  assert.deepEqual(purchasableOffers([soldOut, offer]), [offer]);
  assert.deepEqual(purchasableOffers([soldOut]), [soldOut]);
});
