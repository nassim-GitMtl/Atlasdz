import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cartItemPrice,
  packChoices,
  parsePacks,
  perPieceMinor,
  purchasableOffers,
  startingChoice,
} from './packs';

const toMinor = (text: string) => (/^\d+$/.test(text) ? Number(text) * 100 : null);
const offer = {
  priceMinor: 40000,
  packs: [
    { size: 3, priceMinor: 100000 },
    { size: 6, priceMinor: 180000 },
  ],
} as unknown as Parameters<typeof cartItemPrice>[0];

test('the starting price uses a pack that fits the available piece count', () => {
  const choice = startingChoice({
    ...offer,
    sellsUnit: false,
    availableQuantity: 5,
    packs: [
      { size: 3, priceMinor: 30000 },
      { size: 6, priceMinor: 20000 },
    ],
  });
  assert.deepEqual(choice, { size: 3, priceMinor: 30000 });
  const available = { ...offer, availableQuantity: 3 };
  assert.deepEqual(purchasableOffers([{ ...offer, availableQuantity: 0 }, available]), [available]);
});

test('prices single pieces and packs, and lists the choices', () => {
  assert.equal(cartItemPrice(offer, 1), 40000);
  assert.equal(cartItemPrice(offer, 3), 100000);
  assert.equal(cartItemPrice(offer, 4), null);
  assert.equal(cartItemPrice({ ...offer, sellsUnit: false }, 1), null);
  assert.deepEqual(
    packChoices(offer).map((choice) => choice.size),
    [1, 3, 6],
  );
  assert.equal(perPieceMinor(100000, 3), 33333);
});

test('reads the seller pack rows', () => {
  assert.deepEqual(parsePacks(true, [{ size: '999', price: '12000' }], false, toMinor), {
    packs: [{ size: 999, priceMinor: 1200000 }],
    sellsUnit: false,
  });
  assert.equal(parsePacks(true, [{ size: '1000', price: '12000' }], false, toMinor), 'invalid');
  assert.deepEqual(parsePacks(false, [], false, toMinor), { packs: [], sellsUnit: true });
  assert.equal(parsePacks(true, [{ size: '', price: '' }], false, toMinor), 'invalid');
  assert.deepEqual(
    parsePacks(
      true,
      [
        { size: '3', price: '1000' },
        { size: '', price: '' },
      ],
      false,
      toMinor,
    ),
    { packs: [{ size: 3, priceMinor: 100000 }], sellsUnit: false },
  );
  assert.equal(parsePacks(true, [{ size: '3', price: '' }], true, toMinor), 'invalid');
  assert.equal(parsePacks(true, [{ size: '1', price: '400' }], true, toMinor), 'invalid');
  assert.equal(
    parsePacks(
      true,
      [
        { size: '3', price: '1000' },
        { size: '3', price: '900' },
      ],
      true,
      toMinor,
    ),
    'invalid',
  );
});
